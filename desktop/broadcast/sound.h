// The microphone and the sound of the game, mixed on one clock and turned into AAC.
#pragma once
#include "../capture/ring.h"
#include "flv.h"
#include <audioclient.h>
#include <avrt.h>
#include <cmath>
#include <mfapi.h>
#include <mferror.h>
#include <mftransform.h>
#include <mmdeviceapi.h>
#include <initguid.h> // Last, because it changes what the next header does.
#include <functiondiscoverykeys_devpkey.h>

const int RATE = 48000;

// How Windows hands over the sound of one program. Written out for the same reason as the capture calls.
namespace loopback {
const GUID completionId = {0x41d949ab, 0x9862, 0x444a, {0x80, 0xf6, 0xc2, 0x61, 0x33, 0x4d, 0xa5, 0xeb}};
const GUID agileId = {0x94ea2b94, 0xe9cc, 0x49e0, {0xc0, 0xff, 0xee, 0x64, 0xca, 0x8f, 0x5b, 0x90}};
struct Operation : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE GetActivateResult(HRESULT*, IUnknown**) = 0;
};
struct Completion : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE ActivateCompleted(Operation*) = 0;
};
using Activate = HRESULT(WINAPI*)(LPCWSTR, REFIID, PROPVARIANT*, Completion*, Operation**);
} // namespace loopback

// One source of sound with a small store in front, which evens out late pieces.
class Input {
    Ring ring{static_cast<size_t>(RATE)}; // Half a second in stereo
    std::thread worker;
    std::atomic<bool> closing{false};
    bool ready = false;
    double usual = 0;

    struct Waiting : loopback::Completion {
        std::atomic<long> count{1};
        HANDLE done = CreateEventW(nullptr, TRUE, FALSE, nullptr);
        HRESULT STDMETHODCALLTYPE QueryInterface(REFIID wanted, void** out) override {
            // Windows only talks to objects that say any thread may call them.
            if (wanted != __uuidof(IUnknown) && wanted != loopback::completionId && wanted != loopback::agileId)
                return *out = nullptr, E_NOINTERFACE;
            *out = static_cast<loopback::Completion*>(this);
            AddRef();
            return S_OK;
        }
        ULONG STDMETHODCALLTYPE AddRef() override { return static_cast<ULONG>(++count); }
        ULONG STDMETHODCALLTYPE Release() override {
            const long left = --count;
            if (!left) delete this;
            return static_cast<ULONG>(left);
        }
        HRESULT STDMETHODCALLTYPE ActivateCompleted(loopback::Operation*) override {
            SetEvent(done);
            return S_OK;
        }
        virtual ~Waiting() { CloseHandle(done); }
    };
    ComPtr<IAudioClient> ofProgram(DWORD process) {
        struct { INT32 kind; DWORD process; INT32 mode; } which{1, process, 0}; // One program and what it started
        PROPVARIANT value{};
        value.vt = VT_BLOB;
        value.blob.cbSize = sizeof which;
        value.blob.pBlobData = reinterpret_cast<BYTE*>(&which);
        ComPtr<Waiting> waiting;
        waiting.Attach(new Waiting);
        ComPtr<loopback::Operation> operation;
        static const auto activate = reinterpret_cast<loopback::Activate>(reinterpret_cast<void*>(GetProcAddress(LoadLibraryW(L"mmdevapi.dll"), "ActivateAudioInterfaceAsync")));
        if (!activate) throw Fault("Game sound is not available");
        check(activate(L"VAD\\Process_Loopback", __uuidof(IAudioClient), &value, waiting.Get(), operation.GetAddressOf()), "Game sound");
        if (WaitForSingleObject(waiting->done, 5000) != WAIT_OBJECT_0) throw Fault("Game sound did not answer");
        HRESULT result = E_FAIL;
        ComPtr<IUnknown> made;
        check(operation->GetActivateResult(&result, made.GetAddressOf()), "Game sound");
        check(result, "Game sound");
        ComPtr<IAudioClient> client;
        check(made->QueryInterface(__uuidof(IAudioClient), reinterpret_cast<void**>(client.GetAddressOf())), "Game sound");
        return client;
    }
    ComPtr<IAudioClient> ofDevice() {
        ComPtr<IMMDeviceEnumerator> devices;
        check(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_INPROC_SERVER, __uuidof(IMMDeviceEnumerator), reinterpret_cast<void**>(devices.GetAddressOf())), "Sound devices");
        ComPtr<IMMDevice> chosen;
        if (kind == All) check(devices->GetDefaultAudioEndpoint(eRender, eConsole, chosen.GetAddressOf()), "Speakers");
        else if (name.empty()) check(devices->GetDefaultAudioEndpoint(eCapture, eConsole, chosen.GetAddressOf()), "Microphone");
        else {
            ComPtr<IMMDeviceCollection> list;
            check(devices->EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE, list.GetAddressOf()), "Microphones");
            UINT count = 0;
            int matches = 0;
            list->GetCount(&count);
            for (UINT i = 0; i < count; ++i) {
                ComPtr<IMMDevice> one;
                ComPtr<IPropertyStore> about;
                PROPVARIANT label{};
                if (SUCCEEDED(list->Item(i, one.GetAddressOf())) && SUCCEEDED(one->OpenPropertyStore(STGM_READ, about.GetAddressOf())) &&
                    SUCCEEDED(about->GetValue(PKEY_Device_FriendlyName, &label)) && label.vt == VT_LPWSTR && label.pwszVal && name == label.pwszVal)
                    chosen = one, ++matches;
                PropVariantClear(&label);
            }
            // Never a microphone the person did not choose.
            if (matches != 1) throw Fault("Microphone not found");
        }
        ComPtr<IAudioClient> client;
        check(chosen->Activate(__uuidof(IAudioClient), CLSCTX_INPROC_SERVER, nullptr, reinterpret_cast<void**>(client.GetAddressOf())), "Sound device");
        return client;
    }
    void listen() {
        ComPtr<IAudioClient> client = kind == Program ? ofProgram(process) : ofDevice();
        const WORD channels = kind == Mic ? 1 : 2;
        WAVEFORMATEX format{WAVE_FORMAT_IEEE_FLOAT, channels, RATE, static_cast<DWORD>(RATE * 4 * channels), static_cast<WORD>(4 * channels), 32, 0};
        const DWORD flags = 0x88000000u | (kind == Mic ? 0 : AUDCLNT_STREAMFLAGS_LOOPBACK); // Windows converts
        check(client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 1000000, 0, &format, nullptr), "Sound capture");
        ComPtr<IAudioCaptureClient> input;
        check(client->GetService(__uuidof(IAudioCaptureClient), reinterpret_cast<void**>(input.GetAddressOf())), "Sound capture");
        check(client->Start(), "Sound capture");
        say(std::string("note ") + (kind == Mic ? "Microphone on" : "Game sound on"));
        std::vector<float> both;
        while (!closing) {
            Sleep(5);
            UINT32 waiting = 0;
            check(input->GetNextPacketSize(&waiting), "Sound capture");
            while (waiting) {
                BYTE* bytes = nullptr;
                UINT32 count = 0;
                DWORD state = 0;
                const HRESULT hr = input->GetBuffer(&bytes, &count, &state, nullptr, nullptr);
                check(hr, "Sound capture");
                if (hr == AUDCLNT_S_BUFFER_EMPTY) break;
                both.assign(static_cast<size_t>(count) * 2, 0.0f);
                const float* from = reinterpret_cast<const float*>(bytes);
                if (!(state & AUDCLNT_BUFFERFLAGS_SILENT))
                    for (size_t i = 0; i < both.size(); ++i) both[i] = std::clamp(from[channels == 1 ? i / 2 : i], -1.0f, 1.0f);
                input->ReleaseBuffer(count);
                ring.push(both.data(), both.size());
                stored += static_cast<long>(both.size());
                check(input->GetNextPacketSize(&waiting), "Sound capture");
            }
        }
        client->Stop();
    }
    std::atomic<long> stored{0};

public:
    enum Kind { None, Mic, Program, All } kind = None;
    std::wstring name;
    DWORD process = 0;
    float gain = 1;

    void start() {
        if (kind == None) return;
        worker = std::thread([this] {
            CoInitializeEx(nullptr, COINIT_MULTITHREADED);
            DWORD task = 0;
            AvSetMmThreadCharacteristicsW(L"Pro Audio", &task);
            std::string last;
            while (!closing) {
                try {
                    listen();
                } catch (const std::exception& e) {
                    if (last != e.what()) say(std::string("note ") + (last = e.what()));
                }
                for (int i = 0; i < 5 && !closing; ++i) Sleep(100);
            }
            CoUninitialize();
        });
    }
    // Always gives the number of samples asked for, with silence where nothing came.
    void pull(float* to, size_t frames) {
        std::fill(to, to + frames * 2, 0.0f);
        const double target = RATE * 0.04;
        double have = stored / 2.0;
        if (!ready) {
            if (have < target) return;
            // A backlog from starting up would stay as delay, so begin at the present.
            for (; have > target + 512; have -= 256) stored -= static_cast<long>(ring.pop(to, 512));
            ready = true;
            usual = have;
        }
        const size_t got = ring.pop(to, frames * 2);
        stored -= static_cast<long>(got);
        std::fill(to + got, to + frames * 2, 0.0f);
        if (got < frames * 2) ready = false;
        // Two sound cards never run at quite the same speed. Now and then one sample more is dropped.
        usual += (have - usual) * 0.01;
        if (usual > target + RATE * 0.02) {
            float spare[2];
            stored -= static_cast<long>(ring.pop(spare, 2));
        }
    }
    void stop() {
        closing = true;
        if (worker.joinable()) worker.join();
    }
    ~Input() { stop(); }
};

class Aac {
    ComPtr<IMFTransform> transform;

public:
    void start() {
        const GUID maker = {0x93af0c51, 0x2275, 0x45d2, {0xa3, 0x5b, 0xf2, 0xba, 0x21, 0xca, 0xed, 0x00}};
        check(CoCreateInstance(maker, nullptr, CLSCTX_INPROC_SERVER, __uuidof(IMFTransform), reinterpret_cast<void**>(transform.GetAddressOf())), "Sound encoder");
        ComPtr<IMFMediaType> in, out;
        MFCreateMediaType(in.GetAddressOf());
        MFCreateMediaType(out.GetAddressOf());
        for (auto& type : {in, out}) {
            type->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
            type->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16);
            type->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, RATE);
            type->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, 2);
        }
        in->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM);
        out->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_AAC);
        out->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 24000);
        check(transform->SetInputType(0, in.Get(), 0), "Sound encoder");
        check(transform->SetOutputType(0, out.Get(), 0), "Sound encoder");
        transform->ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0);
        transform->ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0);
    }
    template <class Fn> void encode(const int16_t* samples, size_t frames, double seconds, Fn done) {
        ComPtr<IMFMediaBuffer> buffer;
        ComPtr<IMFSample> sample;
        const DWORD size = static_cast<DWORD>(frames * 4);
        check(MFCreateMemoryBuffer(size, buffer.GetAddressOf()), "Sound encoder");
        BYTE* to = nullptr;
        buffer->Lock(&to, nullptr, nullptr);
        memcpy(to, samples, size);
        buffer->Unlock();
        buffer->SetCurrentLength(size);
        MFCreateSample(sample.GetAddressOf());
        sample->AddBuffer(buffer.Get());
        sample->SetSampleTime(static_cast<LONGLONG>(seconds * 1e7));
        sample->SetSampleDuration(static_cast<LONGLONG>(frames) * 10000000 / RATE);
        check(transform->ProcessInput(0, sample.Get(), 0), "Sound encoder");
        for (;;) {
            ComPtr<IMFMediaBuffer> space;
            ComPtr<IMFSample> made;
            MFCreateMemoryBuffer(8192, space.GetAddressOf());
            MFCreateSample(made.GetAddressOf());
            made->AddBuffer(space.Get());
            MFT_OUTPUT_DATA_BUFFER out{};
            out.pSample = made.Get();
            DWORD state = 0;
            const HRESULT hr = transform->ProcessOutput(0, 1, &out, &state);
            if (out.pEvents) out.pEvents->Release();
            if (hr == MF_E_TRANSFORM_NEED_MORE_INPUT) return;
            check(hr, "Sound encoder");
            LONGLONG time = 0;
            made->GetSampleTime(&time);
            BYTE* data = nullptr;
            DWORD length = 0;
            if (SUCCEEDED(space->Lock(&data, nullptr, &length))) {
                if (length) done(static_cast<double>(time) / 1e7, data, static_cast<size_t>(length));
                space->Unlock();
            }
        }
    }
};

class Mixer {
    std::thread worker;
    std::atomic<bool> closing{false};
    // Removes rumble below speech from the microphone.
    float lastIn = 0, lastOut = 0;

public:
    Input mic, game;
    bool duck = true;
    std::atomic<bool> failed{false};

    void start(Flv& out, double began) {
        mic.start();
        game.start();
        worker = std::thread([this, &out, began] {
            CoInitializeEx(nullptr, COINIT_MULTITHREADED);
            DWORD task = 0;
            AvSetMmThreadCharacteristicsW(L"Pro Audio", &task);
            try {
                run(out, began);
            } catch (const std::exception& e) {
                say(std::string("note ") + e.what());
                failed = true;
            }
            CoUninitialize();
        });
    }
    void run(Flv& out, double began) {
        Aac aac;
        aac.start();
        out.audioConfig();
        const size_t block = 1024;
        float voice[block * 2], play[block * 2];
        int16_t mixed[block * 2];
        uint64_t frames = 0;
        double quietAt = 0;
        float level = 1;
        while (!closing) {
            const double due = began + static_cast<double>(frames + block) / RATE, wait = due - now();
            if (wait > 0.001) {
                Sleep(static_cast<DWORD>(wait * 1000));
                continue;
            }
            // The PC slept. Do not make up for hours of silence.
            if (wait < -2) frames += static_cast<uint64_t>((-wait) * RATE) / block * block;
            mic.pull(voice, block);
            game.pull(play, block);
            float loud = 0;
            for (size_t i = 0; i < block; ++i) {
                const float in = voice[i * 2], clear = 0.98953f * (lastOut + in - lastIn);
                lastIn = in;
                lastOut = clear;
                voice[i * 2] = voice[i * 2 + 1] = clear;
                loud = std::max(loud, std::fabs(clear));
            }
            if (loud > 0.032f && mic.gain > 0.01f) quietAt = due + 0.36;
            const float wanted = duck && due < quietAt ? 0.35f : 1.0f;
            for (size_t i = 0; i < block * 2; ++i) {
                level += (wanted - level) * (wanted < level ? 0.0004f : 0.00006f);
                float sum = voice[i] * mic.gain + play[i] * game.gain * level;
                // Loud moments bend instead of cracking.
                const float over = std::fabs(sum) - 0.75f;
                if (over > 0) sum = std::copysign(0.75f + 0.24f * std::tanh(over / 0.24f), sum);
                mixed[i] = static_cast<int16_t>(std::lrint(sum * 32767));
            }
            aac.encode(mixed, block, static_cast<double>(frames) / RATE, [&](double at, const uint8_t* data, size_t size) {
                out.audio(static_cast<uint32_t>(std::max(0.0, at * 1000)), data, size);
            });
            frames += block;
        }
    }
    void stop() {
        closing = true;
        if (worker.joinable()) worker.join();
        mic.stop();
        game.stop();
    }
};
