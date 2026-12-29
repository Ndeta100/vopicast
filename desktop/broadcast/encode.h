// H.264 on whichever graphics card can really do it, through Media Foundation. AMD, Intel, NVIDIA and
// Qualcomm all supply an encoder for it with their driver. Windows has one for the processor.
#pragma once
#include "common.h"
#include <codecapi.h>
#include <d3d11_1.h>
#include <d3d11_4.h>
#include <dxgi1_6.h>
#include <functional>
#include <mfapi.h>
#include <mferror.h>
#include <mfidl.h>
#include <mftransform.h>
#include <strmif.h>
#include <thread>

namespace id {
// Written out, because compilers disagree on which header or library has them.
const GUID adapterLuid = {0x1d39518c, 0xe220, 0x4da8, {0xa0, 0x7f, 0xba, 0x17, 0x25, 0x52, 0xd6, 0xb1}};
const GUID friendlyName = {0x314ffbae, 0x5b41, 0x4c95, {0x9c, 0x19, 0x4e, 0x7d, 0x58, 0x6f, 0xac, 0xe3}};
const GUID vendorId = {0x3aecb0cc, 0x035b, 0x4bcc, {0x81, 0x85, 0x2b, 0x8d, 0x55, 0x1e, 0xf3, 0xaf}};
const GUID asyncUnlock = {0xe5666d6b, 0x3422, 0x4eb6, {0xa4, 0x21, 0xda, 0x7d, 0xb1, 0xf8, 0xe2, 0x07}};
const GUID lowLatency = {0x9c27891a, 0xed7a, 0x40e1, {0x88, 0xe8, 0xb2, 0x27, 0x27, 0xa0, 0x24, 0xee}};
const GUID rateControl = {0x1c0608e9, 0x370c, 0x4710, {0x8a, 0x58, 0xcb, 0x61, 0x81, 0xc4, 0x24, 0x23}};
const GUID meanBitRate = {0xf7222374, 0x2144, 0x4815, {0xb5, 0x50, 0xa3, 0x7f, 0x8e, 0x12, 0xee, 0x52}};
const GUID gopSize = {0x95f31b26, 0x95a4, 0x41aa, {0x93, 0x03, 0x24, 0x6a, 0x7f, 0xc6, 0xee, 0xf1}};
const GUID betweenFrames = {0x8d390aac, 0xdc5c, 0x4200, {0xb5, 0x7f, 0x81, 0x4d, 0x04, 0xba, 0xba, 0xb2}};
const GUID codecApi = {0x901db4c7, 0x31ce, 0x41a2, {0x85, 0xdc, 0x8f, 0xa0, 0xbf, 0x41, 0xb8, 0xda}};
const GUID shutdown = {0x97ec2ea4, 0x0e42, 0x4937, {0x97, 0xac, 0x9d, 0x6d, 0x32, 0x88, 0x24, 0xe1}};
struct Shutdown : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE Close() = 0;
};
} // namespace id

struct Card {
    ComPtr<IDXGIAdapter1> adapter;
    DXGI_ADAPTER_DESC1 about{};
};
inline std::vector<Card> cards() {
    ComPtr<IDXGIFactory1> factory;
    check(CreateDXGIFactory1(__uuidof(IDXGIFactory1), reinterpret_cast<void**>(factory.GetAddressOf())), "Graphics list");
    std::vector<Card> found;
    for (UINT i = 0;; ++i) {
        Card card;
        if (FAILED(factory->EnumAdapters1(i, card.adapter.GetAddressOf()))) break;
        if (FAILED(card.adapter->GetDesc1(&card.about)) || (card.about.Flags & DXGI_ADAPTER_FLAG_SOFTWARE)) continue;
        found.push_back(card);
    }
    return found;
}
inline ComPtr<ID3D11Device> openCard(IDXGIAdapter1* adapter) {
    ComPtr<ID3D11Device> device;
    const D3D_FEATURE_LEVEL levels[] = {D3D_FEATURE_LEVEL_11_1, D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_10_1};
    const UINT flags = D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT;
    HRESULT hr = D3D11CreateDevice(adapter, D3D_DRIVER_TYPE_UNKNOWN, nullptr, flags, levels, 3, D3D11_SDK_VERSION,
                                   device.GetAddressOf(), nullptr, nullptr);
    if (FAILED(hr))
        hr = D3D11CreateDevice(adapter, D3D_DRIVER_TYPE_UNKNOWN, nullptr, D3D11_CREATE_DEVICE_BGRA_SUPPORT, levels, 3,
                               D3D11_SDK_VERSION, device.GetAddressOf(), nullptr, nullptr);
    check(hr, "Graphics card");
    // Capture, drawing and encoding share the card from several threads.
    ComPtr<ID3D10Multithread> threads;
    if (SUCCEEDED(device->QueryInterface(__uuidof(ID3D10Multithread), reinterpret_cast<void**>(threads.GetAddressOf()))))
        threads->SetMultithreadProtected(TRUE);
    return device;
}

class Encoder {
    ComPtr<IMFTransform> transform;
    ComPtr<IMFMediaEventGenerator> events;
    ComPtr<ICodecAPI> settings;
    ComPtr<IMFDXGIDeviceManager> manager;
    ComPtr<ID3D11Device> device;
    ComPtr<ID3D11DeviceContext> context;
    ComPtr<ID3D11Texture2D> readable;
    Format format;
    std::thread listener;
    std::atomic<int> room{0};
    std::atomic<bool> closing{false};
    bool async = false;
    DWORD inputId = 0, outputId = 0;

    void set(const GUID& key, ULONG value) {
        VARIANT v{};
        v.vt = VT_UI4;
        v.ulVal = value;
        if (settings) settings->SetValue(&key, &v);
    }
    static std::vector<ComPtr<IMFActivate>> choices(const Card* card) {
        MFT_REGISTER_TYPE_INFO input{MFMediaType_Video, MFVideoFormat_NV12}, output{MFMediaType_Video, MFVideoFormat_H264};
        IMFActivate** list = nullptr;
        UINT32 count = 0;
        const UINT32 flags = card ? MFT_ENUM_FLAG_HARDWARE | MFT_ENUM_FLAG_SORTANDFILTER
                                  : MFT_ENUM_FLAG_SYNCMFT | MFT_ENUM_FLAG_SORTANDFILTER;
        // Newer Windows can say which encoders belong to one card. Older ones only name the maker.
        using Enum2 = HRESULT(WINAPI*)(GUID, UINT32, const MFT_REGISTER_TYPE_INFO*, const MFT_REGISTER_TYPE_INFO*,
                                       IMFAttributes*, IMFActivate***, UINT32*);
        auto enum2 = reinterpret_cast<Enum2>(reinterpret_cast<void*>(GetProcAddress(GetModuleHandleW(L"mfplat.dll"), "MFTEnum2")));
        HRESULT hr = E_FAIL;
        bool exact = false;
        if (card && enum2) {
            ComPtr<IMFAttributes> which;
            if (SUCCEEDED(MFCreateAttributes(which.GetAddressOf(), 1)) &&
                SUCCEEDED(which->SetBlob(id::adapterLuid, reinterpret_cast<const UINT8*>(&card->about.AdapterLuid), sizeof(LUID))))
                hr = enum2(MFT_CATEGORY_VIDEO_ENCODER, flags, &input, &output, which.Get(), &list, &count);
            exact = SUCCEEDED(hr);
        }
        if (FAILED(hr)) hr = MFTEnumEx(MFT_CATEGORY_VIDEO_ENCODER, flags, &input, &output, &list, &count);
        std::vector<ComPtr<IMFActivate>> found;
        if (FAILED(hr)) return found;
        for (UINT32 i = 0; i < count; ++i) {
            ComPtr<IMFActivate> one;
            one.Attach(list[i]);
            wchar_t maker[32] = L"", wanted[16];
            one->GetString(id::vendorId, maker, 32, nullptr);
            if (card) swprintf(wanted, 16, L"VEN_%04X", card->about.VendorId);
            if (card && !exact && *maker && _wcsnicmp(maker, wanted, 8)) continue;
            found.push_back(one);
        }
        CoTaskMemFree(list);
        return found;
    }
    void configure() {
        ComPtr<IMFMediaType> out, in;
        check(MFCreateMediaType(out.GetAddressOf()), "Encoder type");
        out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
        out->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
        out->SetUINT32(MF_MT_AVG_BITRATE, static_cast<UINT32>(format.kbps) * 1000);
        MFSetAttributeSize(out.Get(), MF_MT_FRAME_SIZE, static_cast<UINT32>(format.width), static_cast<UINT32>(format.height));
        MFSetAttributeRatio(out.Get(), MF_MT_FRAME_RATE, static_cast<UINT32>(format.fps), 1);
        MFSetAttributeRatio(out.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
        out->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
        out->SetUINT32(MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235);
        out->SetUINT32(MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709);
        out->SetUINT32(MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709);
        out->SetUINT32(MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709);
        transform->QueryInterface(id::codecApi, reinterpret_cast<void**>(settings.ReleaseAndGetAddressOf()));
        set(id::rateControl, 0); // Steady, which is what every platform asks for.
        set(id::meanBitRate, static_cast<ULONG>(format.kbps) * 1000);
        set(id::betweenFrames, 0);
        set(id::gopSize, static_cast<ULONG>(format.fps) * 2);
        VARIANT yes{};
        yes.vt = VT_BOOL;
        yes.boolVal = VARIANT_TRUE;
        if (settings) settings->SetValue(&id::lowLatency, &yes);
        HRESULT hr = E_FAIL;
        for (UINT32 profile : {100u, 77u, 66u}) {
            out->SetUINT32(MF_MT_MPEG2_PROFILE, profile);
            if (SUCCEEDED(hr = transform->SetOutputType(outputId, out.Get(), 0))) break;
        }
        check(hr, "Encoder output");
        check(MFCreateMediaType(in.GetAddressOf()), "Encoder type");
        in->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
        in->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_NV12);
        MFSetAttributeSize(in.Get(), MF_MT_FRAME_SIZE, static_cast<UINT32>(format.width), static_cast<UINT32>(format.height));
        MFSetAttributeRatio(in.Get(), MF_MT_FRAME_RATE, static_cast<UINT32>(format.fps), 1);
        MFSetAttributeRatio(in.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
        in->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
        in->SetUINT32(MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235);
        in->SetUINT32(MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709);
        check(transform->SetInputType(inputId, in.Get(), 0), "Encoder input");
    }
    void open(IMFActivate* choice, bool hardware) {
        check(choice->ActivateObject(__uuidof(IMFTransform), reinterpret_cast<void**>(transform.ReleaseAndGetAddressOf())), "Encoder");
        ComPtr<IMFAttributes> traits;
        if (SUCCEEDED(transform->GetAttributes(traits.GetAddressOf()))) traits->SetUINT32(id::asyncUnlock, TRUE);
        async = SUCCEEDED(transform->QueryInterface(__uuidof(IMFMediaEventGenerator), reinterpret_cast<void**>(events.ReleaseAndGetAddressOf()))) && hardware;
        if (hardware) {
            UINT token = 0;
            check(MFCreateDXGIDeviceManager(&token, manager.ReleaseAndGetAddressOf()), "Encoder device");
            check(manager->ResetDevice(device.Get(), token), "Encoder device");
            check(transform->ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER, reinterpret_cast<ULONG_PTR>(manager.Get())), "Encoder device");
        }
        const HRESULT ids = transform->GetStreamIDs(1, &inputId, 1, &outputId);
        if (ids == E_NOTIMPL) inputId = outputId = 0;
        configure();
        UINT32 length = 0;
        wchar_t* title = nullptr;
        if (SUCCEEDED(choice->GetAllocatedString(id::friendlyName, &title, &length))) name = narrow(title);
        CoTaskMemFree(title);
        room = 0;
        check(transform->ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0), "Encoder start");
        check(transform->ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0), "Encoder start");
    }
    bool take() {
        MFT_OUTPUT_STREAM_INFO info{};
        transform->GetOutputStreamInfo(outputId, &info);
        MFT_OUTPUT_DATA_BUFFER out{};
        out.dwStreamID = outputId;
        ComPtr<IMFSample> mine;
        if (!(info.dwFlags & (MFT_OUTPUT_STREAM_PROVIDES_SAMPLES | MFT_OUTPUT_STREAM_CAN_PROVIDE_SAMPLES))) {
            ComPtr<IMFMediaBuffer> space;
            MFCreateSample(mine.GetAddressOf());
            MFCreateMemoryBuffer(std::max<DWORD>(info.cbSize, static_cast<DWORD>(format.width * format.height * 2)), space.GetAddressOf());
            mine->AddBuffer(space.Get());
            out.pSample = mine.Get();
        }
        DWORD state = 0;
        const HRESULT hr = transform->ProcessOutput(0, 1, &out, &state);
        if (out.pEvents) out.pEvents->Release();
        if (hr == MF_E_TRANSFORM_STREAM_CHANGE) {
            ComPtr<IMFMediaType> type;
            if (SUCCEEDED(transform->GetOutputAvailableType(outputId, 0, type.GetAddressOf())))
                transform->SetOutputType(outputId, type.Get(), 0);
            return true;
        }
        if (hr == MF_E_TRANSFORM_NEED_MORE_INPUT) return false;
        check(hr, "Encoder result");
        ComPtr<IMFSample> sample;
        if (mine) sample = mine;
        else sample.Attach(out.pSample);
        ComPtr<IMFMediaBuffer> buffer;
        LONGLONG time = 0;
        sample->GetSampleTime(&time);
        BYTE* data = nullptr;
        DWORD size = 0;
        if (SUCCEEDED(sample->ConvertToContiguousBuffer(buffer.GetAddressOf())) && SUCCEEDED(buffer->Lock(&data, nullptr, &size))) {
            if (!told) {
                // Some encoders only mention the picture format here.
                ComPtr<IMFMediaType> type;
                UINT8 head[512];
                UINT32 length = 0;
                if (SUCCEEDED(transform->GetOutputCurrentType(outputId, type.GetAddressOf())) &&
                    SUCCEEDED(type->GetBlob(MF_MT_MPEG_SEQUENCE_HEADER, head, sizeof head, &length)) && length && header)
                    header(head, length);
                told = true;
            }
            if (packet) packet(static_cast<double>(time) / 1e7, data, size);
            buffer->Unlock();
        }
        return true;
    }
    void listen() {
        try {
            while (!closing) {
                ComPtr<IMFMediaEvent> event;
                const HRESULT hr = events->GetEvent(0, event.GetAddressOf());
                if (hr == static_cast<HRESULT>(0xC00D3E85)) return; // Shut down
                check(hr, "Encoder event");
                MediaEventType kind = MEUnknown;
                event->GetType(&kind);
                if (kind == METransformNeedInput) ++room;
                else if (kind == METransformHaveOutput) take();
                else if (kind == METransformDrainComplete) return;
                else if (kind == MEError) throw Fault("Encoder stopped");
            }
        } catch (const std::exception& e) {
            if (!closing) say(std::string("note ") + e.what());
            failed = true;
        }
    }

public:
    std::string name;
    std::atomic<bool> failed{false};
    bool hardware = false, told = false;
    std::function<void(double, const uint8_t*, size_t)> packet;
    std::function<void(const uint8_t*, size_t)> header;

    // Tries every encoder of this card. A driver may list one that does not work.
    bool start(const Card* card, ID3D11Device* on, const Format& wanted) {
        device = on;
        device->GetImmediateContext(context.ReleaseAndGetAddressOf());
        format = wanted;
        hardware = !!card;
        for (auto& choice : choices(card)) {
            try {
                told = failed = closing = false;
                open(choice.Get(), hardware);
                if (async) listener = std::thread([this] {
                    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
                    listen();
                    CoUninitialize();
                });
                return true;
            } catch (const std::exception& e) {
                say(std::string("note ") + e.what());
                choice->ShutdownObject();
                transform.Reset();
            }
        }
        return false;
    }
    // False when the encoder has no room, so a busy card skips a picture instead of falling behind.
    bool encode(ID3D11Texture2D* picture, double seconds) {
        if (async && room <= 0) return false;
        ComPtr<IMFMediaBuffer> buffer;
        ComPtr<IMFSample> sample;
        if (hardware) check(MFCreateDXGISurfaceBuffer(__uuidof(ID3D11Texture2D), picture, 0, FALSE, buffer.GetAddressOf()), "Encoder picture");
        else copyOut(picture, buffer);
        if (hardware) {
            ComPtr<IMF2DBuffer> flat;
            DWORD size = 0;
            if (SUCCEEDED(buffer->QueryInterface(__uuidof(IMF2DBuffer), reinterpret_cast<void**>(flat.GetAddressOf()))) && SUCCEEDED(flat->GetContiguousLength(&size)))
                buffer->SetCurrentLength(size);
        }
        check(MFCreateSample(sample.GetAddressOf()), "Encoder picture");
        sample->AddBuffer(buffer.Get());
        sample->SetSampleTime(static_cast<LONGLONG>(seconds * 1e7));
        sample->SetSampleDuration(10000000LL / format.fps);
        const HRESULT hr = transform->ProcessInput(inputId, sample.Get(), 0);
        if (hr == MF_E_NOTACCEPTING) return false;
        check(hr, "Encoder input");
        if (async) --room;
        else while (take()) {}
        return true;
    }
    void copyOut(ID3D11Texture2D* picture, ComPtr<IMFMediaBuffer>& buffer) {
        if (!readable) {
            D3D11_TEXTURE2D_DESC desc;
            picture->GetDesc(&desc);
            desc.BindFlags = desc.MiscFlags = 0;
            desc.Usage = D3D11_USAGE_STAGING;
            desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
            check(device->CreateTexture2D(&desc, nullptr, readable.GetAddressOf()), "Picture copy");
        }
        context->CopyResource(readable.Get(), picture);
        const size_t w = static_cast<size_t>(format.width), h = static_cast<size_t>(format.height);
        check(MFCreateMemoryBuffer(static_cast<DWORD>(w * h * 3 / 2), buffer.GetAddressOf()), "Picture copy");
        D3D11_MAPPED_SUBRESOURCE map;
        check(context->Map(readable.Get(), 0, D3D11_MAP_READ, 0, &map), "Picture copy");
        BYTE* to = nullptr;
        if (SUCCEEDED(buffer->Lock(&to, nullptr, nullptr))) {
            for (size_t y = 0; y < h * 3 / 2; ++y) memcpy(to + y * w, static_cast<BYTE*>(map.pData) + y * map.RowPitch, w);
            buffer->Unlock();
        }
        context->Unmap(readable.Get(), 0);
        buffer->SetCurrentLength(static_cast<DWORD>(w * h * 3 / 2));
    }
    void rate(int kbps) { set(id::meanBitRate, static_cast<ULONG>(kbps) * 1000); }
    void stop() {
        if (!transform) return;
        closing = true;
        transform->ProcessMessage(MFT_MESSAGE_NOTIFY_END_OF_STREAM, 0);
        transform->ProcessMessage(MFT_MESSAGE_COMMAND_FLUSH, 0);
        ComPtr<id::Shutdown> down;
        if (SUCCEEDED(transform->QueryInterface(id::shutdown, reinterpret_cast<void**>(down.GetAddressOf())))) down->Close();
        if (listener.joinable()) listener.join();
        events.Reset();
        settings.Reset();
        transform.Reset();
        manager.Reset();
        readable.Reset();
    }
    ~Encoder() { stop(); }
};
