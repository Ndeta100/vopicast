// Captures one Windows microphone per process and writes interleaved stereo float32 at 48 kHz.
//   wasapi.exe                  the Windows default when it starts
//   wasapi.exe --mic <name>     the microphone with exactly this Windows name
//   wasapi.exe --find <name>    only checks that this microphone exists, without opening it
// It never changes to another device while broadcasting.
// Exit codes: 1 failed, 2 not allowed, 3 no such microphone.
#define NOMINMAX
#include <windows.h>
#include <audioclient.h>
#include <avrt.h>
#include <mmdeviceapi.h>
#include <shellapi.h>
#include <wrl/client.h>
#include <initguid.h>
#include <functiondiscoverykeys_devpkey.h>
#include <algorithm>
#include <atomic>
#include <string>
#include <thread>
#include <vector>
#include "ring.h"

using Microsoft::WRL::ComPtr;

static void check(HRESULT result) {
    if (FAILED(result)) throw result;
}

static ComPtr<IMMDevice> choose(const std::wstring& wanted) {
    ComPtr<IMMDeviceEnumerator> devices;
    check(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_INPROC_SERVER,
                           IID_PPV_ARGS(devices.GetAddressOf())));
    ComPtr<IMMDevice> mic;
    if (wanted.empty()) {
        check(devices->GetDefaultAudioEndpoint(eCapture, eConsole, mic.GetAddressOf()));
        return mic;
    }
    ComPtr<IMMDeviceCollection> list;
    check(devices->EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE, list.GetAddressOf()));
    UINT count = 0, matches = 0;
    check(list->GetCount(&count));
    for (UINT i = 0; i < count; ++i) {
        ComPtr<IMMDevice> device;
        ComPtr<IPropertyStore> props;
        PROPVARIANT label{};
        if (SUCCEEDED(list->Item(i, device.GetAddressOf())) &&
            SUCCEEDED(device->OpenPropertyStore(STGM_READ, props.GetAddressOf())) &&
            SUCCEEDED(props->GetValue(PKEY_Device_FriendlyName, &label)) &&
            label.vt == VT_LPWSTR && label.pwszVal && wanted == label.pwszVal) {
            mic = device;
            ++matches;
        }
        PropVariantClear(&label);
    }
    // Two microphones with one name: refuse, because guessing could put the wrong one on air.
    if (matches != 1) throw HRESULT_FROM_WIN32(ERROR_NOT_FOUND);
    return mic;
}

// Writing waits whenever Vopicast is busy. On its own thread, that never delays the microphone.
struct Writer {
    Ring ring{12000}; // A quarter of a second
    HANDLE filled = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    std::atomic<bool> closed{false};

    void run(HANDLE ready) {
        HANDLE output = GetStdHandle(STD_OUTPUT_HANDLE);
        float mono[480], stereo[960];
        while (WaitForSingleObject(filled, INFINITE) == WAIT_OBJECT_0) {
            while (size_t count = ring.pop(mono, 480)) {
                for (size_t i = 0; i < count; ++i) stereo[2 * i] = stereo[2 * i + 1] = mono[i];
                DWORD written = 0, length = static_cast<DWORD>(count * 8);
                if (!WriteFile(output, stereo, length, &written, nullptr) || written != length) {
                    // Vopicast closed the pipe. Wake the microphone loop so it can stop.
                    closed = true;
                    SetEvent(ready);
                    return;
                }
            }
        }
    }
};

static void capture(const std::wstring& wanted) {
    ComPtr<IMMDevice> mic = choose(wanted);
    ComPtr<IAudioClient> client;
    check(mic->Activate(__uuidof(IAudioClient), CLSCTX_INPROC_SERVER, nullptr,
                        reinterpret_cast<void**>(client.GetAddressOf())));
    constexpr DWORD convert = 0x80000000u | 0x08000000u; // AUTOCONVERTPCM, SRC_DEFAULT_QUALITY
    WAVEFORMATEX format{WAVE_FORMAT_IEEE_FLOAT, 1, 48000, 192000, 4, 32, 0};
    check(client->Initialize(AUDCLNT_SHAREMODE_SHARED, convert | AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
                             300000, 0, &format, nullptr));
    HANDLE ready = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    // Never freed: the process ends with the capture, and the writer may still be waiting.
    Writer* writer = new Writer;
    if (!ready || !writer->filled) throw E_OUTOFMEMORY;
    check(client->SetEventHandle(ready));
    ComPtr<IAudioCaptureClient> input;
    check(client->GetService(IID_PPV_ARGS(input.GetAddressOf())));
    UINT32 maximum = 0;
    check(client->GetBufferSize(&maximum));
    std::vector<float> clean(maximum);
    std::thread([=] { writer->run(ready); }).detach();
    // Windows then runs this thread on time, also while a game uses every core.
    DWORD task = 0;
    AvSetMmThreadCharacteristicsW(L"Pro Audio", &task);
    check(client->Start());
    for (;;) {
        if (WaitForSingleObject(ready, 3000) != WAIT_OBJECT_0) throw HRESULT_FROM_WIN32(ERROR_TIMEOUT);
        if (writer->closed) break;
        for (;;) {
            UINT32 count = 0;
            check(input->GetNextPacketSize(&count));
            if (!count) break;
            BYTE* bytes = nullptr;
            DWORD flags = 0;
            HRESULT hr = input->GetBuffer(&bytes, &count, &flags, nullptr, nullptr);
            if (hr == AUDCLNT_S_BUFFER_EMPTY) break;
            check(hr);
            if (count > maximum) throw E_UNEXPECTED;
            const float* samples = reinterpret_cast<const float*>(bytes);
            const bool silent = flags & AUDCLNT_BUFFERFLAGS_SILENT;
            for (UINT32 i = 0; i < count; ++i)
                clean[i] = silent ? 0.f : std::clamp(samples[i], -1.f, 1.f);
            check(input->ReleaseBuffer(count));
            writer->ring.push(clean.data(), count);
            SetEvent(writer->filled);
        }
    }
    client->Stop();
}

int main() {
    int count = 0;
    wchar_t** words = CommandLineToArgvW(GetCommandLineW(), &count);
    const std::wstring mode = words && count > 1 ? words[1] : L"";
    const std::wstring name = words && count > 2 ? words[2] : L"";
    if (!mode.empty() && ((mode != L"--mic" && mode != L"--find") || name.empty())) return 1;
    if (FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 1;
    UINT result = 0;
    try {
        if (mode == L"--find") choose(name);
        else capture(name);
    } catch (HRESULT hr) {
        result = hr == E_ACCESSDENIED ? 2 : hr == HRESULT_FROM_WIN32(ERROR_NOT_FOUND) ? 3 : 1;
    }
    // Ends the writer too, even while it waits for the pipe.
    ExitProcess(result);
}
