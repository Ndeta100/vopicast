// A fixed queue of samples between one thread that fills it and one that empties it. Neither ever
// waits for the other. When it is full, new samples are left out instead of adding delay.
#pragma once
#include <algorithm>
#include <atomic>
#include <cstddef>
#include <vector>

class Ring {
    std::vector<float> data;
    std::atomic<size_t> filled{0}, taken{0};

public:
    explicit Ring(size_t size) : data(size) {}
    bool push(const float* from, size_t count) {
        const size_t at = filled.load(std::memory_order_relaxed);
        if (count > data.size() - (at - taken.load(std::memory_order_acquire))) return false;
        for (size_t i = 0; i < count; ++i) data[(at + i) % data.size()] = from[i];
        filled.store(at + count, std::memory_order_release);
        return true;
    }
    size_t pop(float* to, size_t most) {
        const size_t at = taken.load(std::memory_order_relaxed);
        const size_t count = std::min(most, filled.load(std::memory_order_acquire) - at);
        for (size_t i = 0; i < count; ++i) to[i] = data[(at + i) % data.size()];
        taken.store(at + count, std::memory_order_release);
        return count;
    }
};
