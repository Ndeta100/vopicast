// Packs H.264 and AAC the way streaming servers expect, and queues it, so a slow connection can
// never hold up the picture or the sound.
#pragma once
#include "common.h"
#include <condition_variable>
#include <deque>
#include <thread>

using Bytes = std::vector<uint8_t>;

class Flv {
    struct Item {
        uint32_t ms;
        bool key, config;
        Bytes data;
    };
    std::mutex gate;
    std::condition_variable wake;
    std::deque<Item> queue;
    std::thread writer;
    bool ending = false, waiting = true;
    Bytes sps, pps;
    uint32_t newest = 0;

    void put(uint8_t type, uint32_t ms, const uint8_t* head, size_t headSize, const uint8_t* body,
             size_t bodySize, bool key, bool config) {
        const uint32_t size = static_cast<uint32_t>(headSize + bodySize);
        Bytes out;
        out.reserve(15 + size);
        auto three = [&](uint32_t v) {
            out.push_back(static_cast<uint8_t>(v >> 16));
            out.push_back(static_cast<uint8_t>(v >> 8));
            out.push_back(static_cast<uint8_t>(v));
        };
        out.push_back(type);
        three(size);
        three(ms & 0xffffff);
        out.push_back(static_cast<uint8_t>(ms >> 24));
        three(0);
        out.insert(out.end(), head, head + headSize);
        out.insert(out.end(), body, body + bodySize);
        out.push_back(static_cast<uint8_t>((11 + size) >> 24));
        three((11 + size) & 0xffffff);

        std::lock_guard<std::mutex> hold(gate);
        newest = std::max(newest, ms);
        // Far behind: jump back to the present, and start again on a whole picture.
        if (!config && !queue.empty() && newest - queue.front().ms > 5000 && newest > queue.front().ms) {
            std::deque<Item> kept;
            for (auto& item : queue)
                if (item.config) kept.push_back(std::move(item));
            queue.swap(kept);
            waiting = true;
        }
        if (waiting && type == 9 && key) waiting = false;
        if (waiting && !config) return;
        queue.push_back({ms, key, config, std::move(out)});
        wake.notify_one();
    }

public:
    std::atomic<bool> broken{false};
    void start() {
        writer = std::thread([this] {
            const HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
            const uint8_t header[] = {'F', 'L', 'V', 1, 5, 0, 0, 0, 9, 0, 0, 0, 0};
            DWORD written;
            bool fine = WriteFile(out, header, sizeof header, &written, nullptr);
            while (fine) {
                Item item;
                {
                    std::unique_lock<std::mutex> hold(gate);
                    wake.wait(hold, [this] { return ending || !queue.empty(); });
                    if (queue.empty()) return;
                    item = std::move(queue.front());
                    queue.pop_front();
                }
                size_t at = 0;
                while (fine && at < item.data.size()) {
                    fine = WriteFile(out, item.data.data() + at, static_cast<DWORD>(item.data.size() - at), &written, nullptr);
                    at += written;
                }
            }
            broken = true;
        });
    }
    void finish() {
        {
            std::lock_guard<std::mutex> hold(gate);
            ending = true;
        }
        wake.notify_one();
        if (writer.joinable()) writer.join();
    }
    // How much time is waiting to be sent, in milliseconds.
    uint32_t lag() {
        std::lock_guard<std::mutex> hold(gate);
        return queue.empty() || newest < queue.front().ms ? 0 : newest - queue.front().ms;
    }
    // Encoders separate the parts of a picture with 00 00 01. FLV wants each length in front.
    void video(uint32_t ms, const uint8_t* data, size_t size) {
        Bytes body;
        bool key = false, changed = false;
        size_t at = 0;
        auto next = [&](size_t from) {
            for (size_t i = from; i + 3 <= size; ++i)
                if (!data[i] && !data[i + 1] && data[i + 2] == 1) return i;
            return size;
        };
        for (at = next(0); at < size;) {
            const size_t begin = at + 3, after = next(begin);
            size_t end = after;
            while (end > begin && !data[end - 1]) --end;
            at = after;
            if (end <= begin) continue;
            const Bytes part(data + begin, data + end);
            const int kind = part[0] & 31;
            if (kind == 7 && part != sps) sps = part, changed = true;
            if (kind == 8 && part != pps) pps = part, changed = true;
            if (kind == 5) key = true;
            if (kind < 1 || kind > 5) continue;
            const uint32_t n = static_cast<uint32_t>(part.size());
            for (int shift = 24; shift >= 0; shift -= 8) body.push_back(static_cast<uint8_t>(n >> shift));
            body.insert(body.end(), part.begin(), part.end());
        }
        if (changed) configure(ms);
        if (body.empty() || sps.empty() || pps.empty()) return;
        const uint8_t head[] = {static_cast<uint8_t>(key ? 0x17 : 0x27), 1, 0, 0, 0};
        put(9, ms, head, sizeof head, body.data(), body.size(), key, false);
    }
    void parameters(const uint8_t* data, size_t size) { video(0, data, size); }
    void configure(uint32_t ms) {
        if (sps.size() < 4 || pps.empty()) return;
        Bytes body{1, sps[1], sps[2], sps[3], 0xff, 0xe1};
        auto part = [&](const Bytes& p) {
            body.push_back(static_cast<uint8_t>(p.size() >> 8));
            body.push_back(static_cast<uint8_t>(p.size()));
            body.insert(body.end(), p.begin(), p.end());
        };
        part(sps);
        body.push_back(1);
        part(pps);
        if (sps[1] == 100) {
            const uint8_t high[] = {0xfd, 0xf8, 0xf8, 0};
            body.insert(body.end(), high, high + 4);
        }
        const uint8_t head[] = {0x17, 0, 0, 0, 0};
        put(9, ms, head, sizeof head, body.data(), body.size(), true, true);
    }
    void audioConfig() {
        const uint8_t head[] = {0xaf, 0}, body[] = {0x11, 0x90}; // AAC-LC, 48 kHz, stereo
        put(8, 0, head, 2, body, 2, false, true);
    }
    void audio(uint32_t ms, const uint8_t* data, size_t size) {
        const uint8_t head[] = {0xaf, 1};
        put(8, ms, head, 2, data, size, false, false);
    }
};
