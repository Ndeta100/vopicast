// The part of Vopicast that keeps a stream alive when its window cannot. It runs as a program of its
// own from the start of a stream and knows the current scene, but opens no screen, camera or microphone
// until it is told to go on air.
//   broadcaster.exe --cards          lists graphics cards with their maker and driver
//   broadcaster.exe --probe <n>      really encodes a second of video on card n (or "cpu")
//   broadcaster.exe [high,low]       waits for instructions, preferring that card
// Instructions come in lines on its input and it ends when that closes. The stream leaves through its
// output as FLV. Events are lines on its error output: ready, live, stats, note, failed.
#include "camera.h"
#include "picture.h"
#include "screen.h"
#include "sound.h"
#include <fcntl.h>
#include <io.h>
#include <sstream>

static const wchar_t* const processorName = L"cpu";

// Everything is closed and written by now. Unloading graphics drivers the normal way can crash inside
// them, which would look like a fault of the stream.
[[noreturn]] static void leave(UINT code) {
    fflush(stdout);
    TerminateProcess(GetCurrentProcess(), code);
    for (;;) Sleep(1000);
}

struct Session {
    Format format;
    Screen screen;
    Camera camera;
    Mixer mixer;
    Picture picture;
    Encoder encoder;
    Flv flv;
    ComPtr<ID3D11Device> device;
    Card card;
    bool useProcessor = false;
    std::string prefer;
    std::mutex gate;
    Bytes colours, hole, nextColours, nextHole;
    bool changed = false;
    std::atomic<bool> closing{false}, onAir{false};
    std::thread worker;

    // The first card that really opens an encoder. Being listed by Windows is not enough.
    bool choose(Encoder& with, const Format& wanted) {
        auto all = cards();
        std::stable_sort(all.begin(), all.end(), [&](const Card& a, const Card& b) { return luid(a) == prefer && luid(b) != prefer; });
        for (auto& one : all) {
            try {
                auto opened = openCard(one.adapter.Get());
                if (!with.start(&one, opened.Get(), wanted)) continue;
                device = opened;
                card = one;
                useProcessor = false;
                return true;
            } catch (const std::exception& e) {
                say(std::string("note ") + e.what());
            }
        }
        if (all.empty()) return false;
        device = openCard(all[0].adapter.Get());
        card = all[0];
        useProcessor = true;
        return with.start(nullptr, device.Get(), wanted);
    }
    static std::string luid(const Card& c) {
        return std::to_string(c.about.AdapterLuid.HighPart) + "," + std::to_string(c.about.AdapterLuid.LowPart);
    }
    void air() {
        const double asked = now();
        encoder.packet = [this](double at, const uint8_t* data, size_t size) { flv.video(static_cast<uint32_t>(at * 1000 + 0.5), data, size); };
        encoder.header = [this](const uint8_t* data, size_t size) { flv.parameters(data, size); };
        if (!choose(encoder, format)) throw Fault("No video encoder");
        picture.start(device.Get(), format);
        screen.start(device.Get());
        camera.start(device.Get());
        flv.start();
        // Usually a few hundredths of a second. Without it viewers see one dark picture first.
        for (const double patience = now() + 0.4; screen.wanted() && !screen.latest() && now() < patience && !closing;) Sleep(2);
        const double began = now();
        mixer.start(flv, began);
        HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, 2, TIMER_ALL_ACCESS); // 2 = high resolution
        if (!timer) timer = CreateWaitableTimerW(nullptr, FALSE, nullptr);
        int64_t n = 0, sent = 0, missed = 0, countedSent = 0;
        double report = began + 1, eased = began;
        int kbps = format.kbps;
        say("live " + encoder.name + " after " + std::to_string(static_cast<int>((began - asked) * 1000)) + " ms");
        while (!closing) {
            const double due = began + static_cast<double>(n) / format.fps, wait = due - now();
            if (wait > 0) {
                LARGE_INTEGER t;
                t.QuadPart = -std::max<LONGLONG>(1, static_cast<LONGLONG>(wait * 1e7));
                SetWaitableTimer(timer, &t, 0, nullptr, nullptr, FALSE);
                WaitForSingleObject(timer, 200);
                if (now() < due - 0.0005) continue;
            }
            {
                std::lock_guard<std::mutex> hold(gate);
                if (changed) picture.scene(colours, hole), changed = false;
            }
            auto* shown = screen.latest();
            picture.hdr = screen.hdr;
            picture.white = screen.white;
            if (encoder.encode(picture.draw(shown, camera.latest()), static_cast<double>(n) / format.fps)) ++sent;
            else ++missed;
            // Late pictures are left out, so the stream never runs behind the sound.
            const int64_t place = static_cast<int64_t>((now() - began) * format.fps);
            if (place > n + 1) missed += place - n - 1;
            n = std::max(n + 1, place);
            if (encoder.failed || mixer.failed || flv.broken) throw Fault("The encoder or connection stopped");
            check(device->GetDeviceRemovedReason(), "Graphics card");
            const double at = now();
            if (at < report) continue;
            const uint32_t lag = flv.lag();
            if (lag > 800 && kbps > 1000 && at - eased > 3) encoder.rate(kbps = std::max(1000, kbps * 7 / 10)), eased = at;
            else if (lag < 300 && kbps < format.kbps && at - eased > 20) encoder.rate(kbps = std::min(format.kbps, kbps * 6 / 5)), eased = at;
            say("stats " + std::to_string(static_cast<int>(static_cast<double>(sent - countedSent) / (at - report + 1) + 0.5)) + " " + std::to_string(missed) + " " + std::to_string(kbps) + " " + std::to_string(lag));
            countedSent = sent;
            report = at + 1;
        }
        CloseHandle(timer);
    }
    void go() {
        if (onAir.exchange(true)) return;
        worker = std::thread([this] {
            // Windows 7 style "multithreaded" is what screen capture and Media Foundation both accept.
            RoInitialize(RO_INIT_MULTITHREADED);
            SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
            try {
                air();
            } catch (const std::exception& e) {
                say(std::string("failed ") + e.what());
                Sleep(50);
                leave(1);
            }
        });
    }
    void stop() {
        closing = true;
        if (worker.joinable()) worker.join();
        if (!onAir) return;
        camera.stop();
        mixer.stop();
        encoder.stop();
        flv.finish();
    }
};

static bool readAll(void* to, size_t size) {
    size_t at = 0;
    while (at < size) {
        const size_t got = fread(static_cast<char*>(to) + at, 1, size - at, stdin);
        if (!got) return false;
        at += got;
    }
    return true;
}
static bool readLine(std::string& line) {
    line.clear();
    for (int ch; (ch = getchar()) != EOF;) {
        if (ch == '\n') return true;
        if (ch != '\r' && line.size() < 4096) line.push_back(static_cast<char>(ch));
    }
    return false;
}

static int serve(const std::string& prefer) {
    static Session session; // Never destroyed: the program ends first.
    session.prefer = prefer;
    std::string line;
    while (readLine(line)) {
        std::istringstream words(line);
        std::string what, kind;
        words >> what;
        auto rest = [&] {
            std::string text;
            std::getline(words >> std::ws, text);
            return text;
        };
        if (what == "layers") {
            size_t first = 0, second = 0;
            words >> first >> second;
            if (first > 64u << 20 || second > 16u << 20) return 1;
            Bytes a(first), b(second);
            if (!readAll(a.data(), first) || !readAll(b.data(), second)) return 1;
            std::lock_guard<std::mutex> hold(session.gate);
            session.colours.swap(a);
            session.hole.swap(b);
            session.changed = true;
        } else if (what == "stop") {
            session.stop();
            leave(0);
        } else if (session.onAir) {
            continue; // Everything below describes what to open, so it only counts beforehand.
        } else if (what == "format") {
            Format f;
            words >> f.width >> f.height >> f.fps >> f.kbps;
            const bool fine = f.width >= 256 && f.width <= 3840 && f.height >= 256 && f.height <= 3840 && !(f.width % 2) && !(f.height % 2) && (f.fps == 30 || f.fps == 60) && f.kbps >= 300 && f.kbps <= 50000;
            if (!fine) return 1;
            session.format = f;
        } else if (what == "test") {
            // Find out now, not when it is needed, whether this PC can take over.
            Encoder trial;
            if (session.choose(trial, session.format)) say(std::string("ready ") + (session.useProcessor ? "cpu " : "gpu ") + trial.name);
            else say("unable");
            trial.stop();
            session.device.Reset();
        } else if (what == "screen") {
            words >> kind;
            long long a = 0, b = 0;
            words >> a >> b;
            if (kind == "window") session.screen.aim(reinterpret_cast<HWND>(static_cast<intptr_t>(a)));
            else if (kind == "screen") session.screen.aim(static_cast<int>(a), static_cast<int>(b));
            else session.screen.aim(static_cast<HWND>(nullptr));
        } else if (what == "camera") {
            session.camera.aim(rest());
        } else if (what == "place") {
            Place p;
            words >> kind >> p.x >> p.y >> p.w >> p.h;
            if (!words || !p.w || !p.h) continue;
            if (kind == "screen") session.picture.screenAt = p;
            else {
                session.picture.cameraAt = p;
                auto& look = session.picture.look;
                words >> session.picture.light >> look.contrast >> look.colour >> look.warmth >> look.tint;
            }
        } else if (what == "mic") {
            float gain = 0;
            words >> gain;
            session.mixer.mic.kind = gain > 0 ? Input::Mic : Input::None;
            session.mixer.mic.gain = gain;
            session.mixer.mic.name = widen(rest());
        } else if (what == "sound") {
            float gain = 0;
            DWORD process = 0;
            words >> gain >> process;
            session.mixer.game.kind = gain <= 0 ? Input::None : process ? Input::Program : Input::All;
            session.mixer.game.gain = gain;
            session.mixer.game.process = process;
        } else if (what == "duck") {
            session.mixer.duck = rest() == "1";
        } else if (what == "go") {
            session.go();
        }
    }
    // Vopicast is gone.
    session.stop();
    leave(0);
}

static void listCards() {
    int n = 0;
    for (auto& card : cards()) {
        LARGE_INTEGER driver{};
        // Officially for Direct3D 10. It is still how the version of any graphics driver is read.
        card.adapter->CheckInterfaceSupport(__uuidof(IDXGIDevice), &driver);
        ComPtr<IDXGIOutput> output;
        const bool screen = SUCCEEDED(card.adapter->EnumOutputs(0, output.GetAddressOf()));
        std::printf("card %d|%s|%04x|%u.%u.%u.%u|%llu|%d|%s\n", n++, Session::luid(card).c_str(), card.about.VendorId, HIWORD(driver.HighPart), LOWORD(driver.HighPart),
                    HIWORD(driver.LowPart), LOWORD(driver.LowPart), static_cast<unsigned long long>(card.about.DedicatedVideoMemory >> 20), screen, narrow(card.about.Description).c_str());
    }
    std::puts("cards-ok");
}
static int probe(const std::wstring& which) {
    const bool processor = which == processorName;
    auto all = cards();
    const size_t n = processor ? 0 : static_cast<size_t>(_wtoi(which.c_str()));
    if (n >= all.size()) return 1;
    auto device = openCard(all[n].adapter.Get());
    for (const Format format : {Format{1920, 1080, 60, 8000}, Format{1280, 720, 30, 3500}}) {
        std::atomic<int> packets{0};
        Encoder encoder;
        encoder.packet = [&](double, const uint8_t*, size_t) { ++packets; };
        if (!encoder.start(processor ? nullptr : &all[n], device.Get(), format)) continue;
        try {
            Picture picture;
            picture.start(device.Get(), format);
            const int frames = 90;
            const double began = now();
            for (int i = 0; i < frames; ++i) {
                // Changing content, because an encoder can always keep up with nothing.
                const Bytes noise = [&] {
                    Bytes b(static_cast<size_t>(format.width) * static_cast<size_t>(format.height) * 4);
                    for (size_t p = 0; p < b.size(); p += 4) b[p] = static_cast<uint8_t>(p / 64 + static_cast<size_t>(i) * 9), b[p + 1] = static_cast<uint8_t>(p / 7680), b[p + 2] = 90, b[p + 3] = 0;
                    return b;
                }();
                if (i % 10 == 0) picture.scene(noise, {});
                auto* drawn = picture.draw(nullptr, nullptr);
                while (!encoder.encode(drawn, static_cast<double>(i) / format.fps)) {
                    if (encoder.failed || now() - began > 6) throw Fault("Too slow");
                    Sleep(1);
                }
            }
            while (packets < frames - 4 && now() - began < 6 && !encoder.failed) Sleep(1);
            const double took = now() - began;
            encoder.stop();
            if (packets < frames - 8) continue;
            std::printf("works %d %d %d|%s\n", format.height, format.fps, static_cast<int>(packets / took), encoder.name.c_str());
            return 0;
        } catch (const std::exception& e) {
            say(std::string("note ") + e.what());
        }
    }
    std::puts("none");
    return 0;
}

int wmain(int count, wchar_t** words) {
    _setmode(_fileno(stdin), _O_BINARY);
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if (FAILED(RoInitialize(RO_INIT_MULTITHREADED)) || FAILED(MFStartup(MF_VERSION, MFSTARTUP_LITE))) return 1;
    const std::wstring mode = count > 1 ? words[1] : L"";
    int result = 0;
    try {
        if (mode == L"--cards") listCards();
        else if (mode == L"--probe" && count > 2) result = probe(words[2]);
        else result = serve(narrow(mode.c_str()));
    } catch (const std::exception& e) {
        say(std::string("failed ") + e.what());
        result = 1;
    }
    leave(static_cast<UINT>(result));
}
