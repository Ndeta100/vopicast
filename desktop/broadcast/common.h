// Shared by the parts of broadcaster.exe. Every fault becomes one short line for the log.
#pragma once
#define NOMINMAX
#include <windows.h>
#include <wrl/client.h>
#include <atomic>
#include <cstdint>
#include <cstdio>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;

struct Fault : std::runtime_error {
    using std::runtime_error::runtime_error;
};
inline void check(HRESULT hr, const char* what) {
    if (SUCCEEDED(hr)) return;
    char text[160];
    std::snprintf(text, sizeof text, "%s 0x%08lx", what, static_cast<unsigned long>(hr));
    throw Fault(text);
}
// Lines go to stderr, because stdout carries the stream itself.
inline void say(const std::string& line) {
    static std::mutex one;
    std::lock_guard<std::mutex> hold(one);
    std::string whole = line + "\n";
    DWORD written;
    WriteFile(GetStdHandle(STD_ERROR_HANDLE), whole.data(), static_cast<DWORD>(whole.size()), &written, nullptr);
}
inline std::string narrow(const wchar_t* value) {
    int length = value ? WideCharToMultiByte(CP_UTF8, 0, value, -1, nullptr, 0, nullptr, nullptr) : 0;
    if (length <= 1) return {};
    std::string text(static_cast<size_t>(length), '\0');
    WideCharToMultiByte(CP_UTF8, 0, value, -1, &text[0], length, nullptr, nullptr);
    text.pop_back();
    for (char& ch : text)
        if (static_cast<unsigned char>(ch) < 32) ch = ' ';
    return text;
}
inline std::wstring widen(const std::string& text) {
    int length = MultiByteToWideChar(CP_UTF8, 0, text.c_str(), -1, nullptr, 0);
    if (length <= 1) return {};
    std::wstring value(static_cast<size_t>(length), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, text.c_str(), -1, &value[0], length);
    value.pop_back();
    return value;
}
// Seconds on the one clock that picture and sound share.
inline double now() {
    static const double rate = [] {
        LARGE_INTEGER f;
        QueryPerformanceFrequency(&f);
        return static_cast<double>(f.QuadPart);
    }();
    LARGE_INTEGER t;
    QueryPerformanceCounter(&t);
    return static_cast<double>(t.QuadPart) / rate;
}

struct Format {
    int width = 1920, height = 1080, fps = 30, kbps = 5500;
};
