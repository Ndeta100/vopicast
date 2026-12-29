// The camera the person was using, found by its Windows name. The broken window may need a moment to
// let go of it, so this keeps trying.
#pragma once
#include "common.h"
#include <d3d11.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <thread>

class Camera {
    std::wstring name;
    ComPtr<ID3D11Device> device;
    ComPtr<ID3D11DeviceContext> context;
    ComPtr<ID3D11Texture2D> texture;
    ComPtr<ID3D11ShaderResourceView> view;
    std::thread reader;
    std::atomic<bool> closing{false};
    std::mutex gate;
    std::vector<uint8_t> pixels;
    UINT32 width = 0, height = 0;
    bool fresh = false;

    ComPtr<IMFMediaSource> find() {
        ComPtr<IMFAttributes> which;
        check(MFCreateAttributes(which.GetAddressOf(), 1), "Camera");
        which->SetGUID(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE, MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_GUID);
        IMFActivate** list = nullptr;
        UINT32 count = 0;
        check(MFEnumDeviceSources(which.Get(), &list, &count), "Camera list");
        ComPtr<IMFActivate> chosen;
        int matches = 0;
        for (UINT32 i = 0; i < count; ++i) {
            ComPtr<IMFActivate> one;
            one.Attach(list[i]);
            wchar_t* title = nullptr;
            UINT32 length = 0;
            if (SUCCEEDED(one->GetAllocatedString(MF_DEVSOURCE_ATTRIBUTE_FRIENDLY_NAME, &title, &length)) && name == title) chosen = one, ++matches;
            CoTaskMemFree(title);
        }
        CoTaskMemFree(list);
        // Two cameras with one name: neither, because the wrong one could show something private.
        if (matches != 1) throw Fault("Camera not found");
        ComPtr<IMFMediaSource> source;
        check(chosen->ActivateObject(__uuidof(IMFMediaSource), reinterpret_cast<void**>(source.GetAddressOf())), "Camera in use");
        return source;
    }
    void read() {
        auto source = find();
        struct Off {
            IMFMediaSource* source;
            ~Off() { source->Shutdown(); }
        } off{source.Get()};
        ComPtr<IMFAttributes> how;
        MFCreateAttributes(how.GetAddressOf(), 1);
        how->SetUINT32(MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE);
        ComPtr<IMFSourceReader> input;
        check(MFCreateSourceReaderFromMediaSource(source.Get(), how.Get(), input.GetAddressOf()), "Camera");
        const DWORD stream = static_cast<DWORD>(MF_SOURCE_READER_FIRST_VIDEO_STREAM);
        // The sharpest picture up to 1080p that is still smooth.
        ComPtr<IMFMediaType> best;
        double score = -1;
        for (DWORD i = 0;; ++i) {
            ComPtr<IMFMediaType> type;
            if (FAILED(input->GetNativeMediaType(stream, i, type.GetAddressOf()))) break;
            UINT32 w = 0, h = 0, top = 0, bottom = 1;
            MFGetAttributeSize(type.Get(), MF_MT_FRAME_SIZE, &w, &h);
            MFGetAttributeRatio(type.Get(), MF_MT_FRAME_RATE, &top, &bottom);
            const double fps = bottom ? static_cast<double>(top) / bottom : 0;
            const double value = (h <= 1080 ? h : 1.0) * (fps >= 24 ? 1 : 0.1) + std::min(fps, 30.0) / 100;
            if (value > score) score = value, best = type;
        }
        if (best) input->SetCurrentMediaType(stream, nullptr, best.Get());
        ComPtr<IMFMediaType> plain;
        MFCreateMediaType(plain.GetAddressOf());
        plain->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
        plain->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
        check(input->SetCurrentMediaType(stream, nullptr, plain.Get()), "Camera format");
        ComPtr<IMFMediaType> actual;
        check(input->GetCurrentMediaType(stream, actual.GetAddressOf()), "Camera format");
        UINT32 w = 0, h = 0;
        check(MFGetAttributeSize(actual.Get(), MF_MT_FRAME_SIZE, &w, &h), "Camera format");
        const LONG usual = static_cast<LONG>(MFGetAttributeUINT32(actual.Get(), MF_MT_DEFAULT_STRIDE, w * 4));
        while (!closing) {
            DWORD index, flags = 0;
            LONGLONG time;
            ComPtr<IMFSample> sample;
            check(input->ReadSample(stream, 0, &index, &flags, &time, sample.GetAddressOf()), "Camera picture");
            if (flags & (MF_SOURCE_READERF_ERROR | MF_SOURCE_READERF_ENDOFSTREAM)) throw Fault("Camera stopped");
            if (!sample) continue;
            ComPtr<IMFMediaBuffer> buffer;
            check(sample->ConvertToContiguousBuffer(buffer.GetAddressOf()), "Camera picture");
            BYTE* data = nullptr;
            DWORD size = 0;
            check(buffer->Lock(&data, nullptr, &size), "Camera picture");
            if (size >= w * h * 4) {
                std::lock_guard<std::mutex> hold(gate);
                pixels.resize(static_cast<size_t>(w) * h * 4);
                // Some cameras deliver the lowest line first.
                for (UINT32 y = 0; y < h; ++y) memcpy(&pixels[static_cast<size_t>(y) * w * 4], data + static_cast<size_t>(usual < 0 ? h - 1 - y : y) * w * 4, w * 4);
                width = w;
                height = h;
                if (!fresh && !told) say("note Camera on"), told = true;
                fresh = true;
            }
            buffer->Unlock();
        }
    }
    bool told = false;

public:
    void aim(const std::string& wanted) { name = widen(wanted); }
    void start(ID3D11Device* on) {
        if (name.empty()) return;
        device = on;
        device->GetImmediateContext(context.ReleaseAndGetAddressOf());
        reader = std::thread([this] {
            CoInitializeEx(nullptr, COINIT_MULTITHREADED);
            std::string last;
            while (!closing) {
                try {
                    read();
                } catch (const std::exception& e) {
                    if (last != e.what()) say(std::string("note ") + (last = e.what()));
                }
                for (int i = 0; i < 5 && !closing; ++i) Sleep(100);
            }
            CoUninitialize();
        });
    }
    ID3D11ShaderResourceView* latest() {
        std::lock_guard<std::mutex> hold(gate);
        if (!fresh) return view.Get();
        fresh = false;
        D3D11_TEXTURE2D_DESC has{};
        if (texture) texture->GetDesc(&has);
        if (has.Width != width || has.Height != height) {
            has = {};
            has.Width = width;
            has.Height = height;
            has.MipLevels = has.ArraySize = has.SampleDesc.Count = 1;
            has.Format = DXGI_FORMAT_B8G8R8X8_UNORM;
            has.BindFlags = D3D11_BIND_SHADER_RESOURCE;
            check(device->CreateTexture2D(&has, nullptr, texture.ReleaseAndGetAddressOf()), "Camera picture");
            check(device->CreateShaderResourceView(texture.Get(), nullptr, view.ReleaseAndGetAddressOf()), "Camera picture");
        }
        context->UpdateSubresource(texture.Get(), 0, nullptr, pixels.data(), width * 4, 0);
        return view.Get();
    }
    void stop() {
        closing = true;
        if (reader.joinable()) reader.join();
    }
    ~Camera() { stop(); }
};
