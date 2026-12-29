// The shared window or screen, through Windows Graphics Capture. On an HDR screen the full picture
// is taken, and the drawing code brings it down to what viewers can see.
#pragma once
#include "common.h"
#include <d3d11.h>
#include <dxgi1_6.h>
#include <inspectable.h>
#include <roapi.h>
#include <winstring.h>

// Only the few calls this needs. The full headers differ between compilers.
namespace capture {
struct Size {
    INT32 width, height;
};
const GUID itemInterop = {0x3628e81b, 0x3cac, 0x4c60, {0xb7, 0xf4, 0x23, 0xce, 0x0e, 0x0c, 0x33, 0x56}};
const GUID itemId = {0x79c3f95b, 0x31f7, 0x4ec2, {0xa4, 0x64, 0x63, 0x2e, 0xf5, 0xd3, 0x07, 0x60}};
const GUID poolStatics = {0x589b103f, 0x6bbc, 0x5df5, {0xa9, 0x91, 0x02, 0xe2, 0x8b, 0x3b, 0x66, 0xd5}};
const GUID sessionBorder = {0xf2cdd966, 0x22ae, 0x5ea1, {0x95, 0x96, 0x3a, 0x28, 0x93, 0x44, 0xc3, 0xbe}};
const GUID dxgiAccess = {0xa9b3d012, 0x3df2, 0x4ee3, {0xb8, 0xd1, 0x86, 0x95, 0xf4, 0x57, 0xd3, 0xc1}};
const GUID closable = {0x30d5a829, 0x7fa4, 0x4026, {0x83, 0xbb, 0xd7, 0x5b, 0xae, 0x4e, 0xa9, 0x9e}};

struct Item : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_DisplayName(HSTRING*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Size(Size*) = 0;
};
struct ItemInterop : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE CreateForWindow(HWND, REFIID, void**) = 0;
    virtual HRESULT STDMETHODCALLTYPE CreateForMonitor(HMONITOR, REFIID, void**) = 0;
};
struct Frame : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_Surface(IInspectable**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_SystemRelativeTime(INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_ContentSize(Size*) = 0;
};
struct Session : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE StartCapture() = 0;
};
struct SessionBorder : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_IsBorderRequired(boolean*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsBorderRequired(boolean) = 0;
};
struct Pool : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE Recreate(IInspectable*, INT32, INT32, Size) = 0;
    virtual HRESULT STDMETHODCALLTYPE TryGetNextFrame(Frame**) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_FrameArrived(void*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_FrameArrived(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE CreateCaptureSession(Item*, Session**) = 0;
};
struct PoolStatics : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE CreateFreeThreaded(IInspectable*, INT32, INT32, Size, Pool**) = 0;
};
struct DxgiAccess : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE GetInterface(REFIID, void**) = 0;
};
struct Closable : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE Close() = 0;
};
inline void close(IUnknown* thing) {
    ComPtr<Closable> end;
    if (thing && SUCCEEDED(thing->QueryInterface(closable, reinterpret_cast<void**>(end.GetAddressOf())))) end->Close();
}
template <class T> ComPtr<T> factory(const wchar_t* name, const GUID& kind) {
    HSTRING text = nullptr;
    WindowsCreateString(name, static_cast<UINT32>(wcslen(name)), &text);
    ComPtr<T> found;
    const HRESULT hr = RoGetActivationFactory(text, kind, reinterpret_cast<void**>(found.GetAddressOf()));
    WindowsDeleteString(text);
    check(hr, "Screen capture");
    return found;
}
} // namespace capture

extern "C" HRESULT WINAPI CreateDirect3D11DeviceFromDXGIDevice(IDXGIDevice*, IInspectable**);

class Screen {
    HWND window = nullptr;
    HMONITOR monitor = nullptr;
    ComPtr<ID3D11Device> device;
    ComPtr<ID3D11DeviceContext> context;
    ComPtr<IInspectable> graphics;
    ComPtr<capture::Item> item;
    ComPtr<capture::Pool> pool;
    ComPtr<capture::Session> session;
    ComPtr<ID3D11Texture2D> kept;
    ComPtr<ID3D11ShaderResourceView> view;
    capture::Size size{0, 0};
    double nextLook = 0, nextTry = 0;
    INT32 kind = 87;

    // Whether that screen shows HDR now, and how bright its normal white is.
    static bool readHdr(HMONITOR on, float& white) {
        white = 1;
        MONITORINFOEXW info{};
        info.cbSize = sizeof info;
        if (!GetMonitorInfoW(on, &info)) return false;
        UINT32 paths = 0, modes = 0;
        if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &paths, &modes)) return false;
        std::vector<DISPLAYCONFIG_PATH_INFO> path(paths);
        std::vector<DISPLAYCONFIG_MODE_INFO> mode(modes);
        if (QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &paths, path.data(), &modes, mode.data(), nullptr)) return false;
        for (UINT32 i = 0; i < paths; ++i) {
            DISPLAYCONFIG_SOURCE_DEVICE_NAME name{};
            name.header = {DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, sizeof name, path[i].sourceInfo.adapterId, path[i].sourceInfo.id};
            if (DisplayConfigGetDeviceInfo(&name.header) || wcscmp(name.viewGdiDeviceName, info.szDevice)) continue;
            // Numbers 9 and 11: advanced colour, and the level of white. Older headers lack them.
            struct { DISPLAYCONFIG_DEVICE_INFO_HEADER header; UINT32 value, encoding, bits; } colour{};
            struct { DISPLAYCONFIG_DEVICE_INFO_HEADER header; ULONG level; } bright{};
            colour.header = {static_cast<DISPLAYCONFIG_DEVICE_INFO_TYPE>(9), sizeof colour, path[i].targetInfo.adapterId, path[i].targetInfo.id};
            bright.header = {static_cast<DISPLAYCONFIG_DEVICE_INFO_TYPE>(11), sizeof bright, path[i].targetInfo.adapterId, path[i].targetInfo.id};
            const bool on2 = !DisplayConfigGetDeviceInfo(&colour.header) && (colour.value & 2);
            if (on2 && !DisplayConfigGetDeviceInfo(&bright.header) && bright.level) white = static_cast<float>(bright.level) / 1000;
            return on2;
        }
        return false;
    }
    void close() {
        capture::close(session.Get());
        capture::close(pool.Get());
        session.Reset();
        pool.Reset();
        item.Reset();
    }
    void open() {
        close();
        hdr = readHdr(window ? MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST) : monitor, white);
        kind = hdr ? 10 : 87; // 16-bit light, or ordinary colours
        auto maker = capture::factory<capture::ItemInterop>(L"Windows.Graphics.Capture.GraphicsCaptureItem", capture::itemInterop);
        void** out = reinterpret_cast<void**>(item.ReleaseAndGetAddressOf());
        check(window ? maker->CreateForWindow(window, capture::itemId, out) : maker->CreateForMonitor(monitor, capture::itemId, out), "Screen capture");
        check(item->get_Size(&size), "Screen capture");
        auto pools = capture::factory<capture::PoolStatics>(L"Windows.Graphics.Capture.Direct3D11CaptureFramePool", capture::poolStatics);
        check(pools->CreateFreeThreaded(graphics.Get(), kind, 2, size, pool.ReleaseAndGetAddressOf()), "Screen capture");
        check(pool->CreateCaptureSession(item.Get(), session.ReleaseAndGetAddressOf()), "Screen capture");
        ComPtr<capture::SessionBorder> border;
        if (SUCCEEDED(session->QueryInterface(capture::sessionBorder, reinterpret_cast<void**>(border.GetAddressOf())))) border->put_IsBorderRequired(false);
        check(session->StartCapture(), "Screen capture");
    }

public:
    float white = 1;
    bool hdr = false, lost = false;

    void aim(HWND at) { window = at, monitor = nullptr; }
    void aim(int x, int y) { window = nullptr, monitor = MonitorFromPoint({x, y}, MONITOR_DEFAULTTONEAREST); }
    bool wanted() const { return window || monitor; }
    void start(ID3D11Device* on) {
        device = on;
        device->GetImmediateContext(context.ReleaseAndGetAddressOf());
        ComPtr<IDXGIDevice> dxgi;
        check(device->QueryInterface(__uuidof(IDXGIDevice), reinterpret_cast<void**>(dxgi.GetAddressOf())), "Screen capture");
        check(CreateDirect3D11DeviceFromDXGIDevice(dxgi.Get(), graphics.ReleaseAndGetAddressOf()), "Screen capture");
    }
    // The newest picture, or the last one while nothing on the screen moves.
    ID3D11ShaderResourceView* latest() {
        if (!wanted()) return nullptr;
        const double at = now();
        if (window && !IsWindow(window)) {
            // Never the desktop behind a closed window. The last picture stays instead.
            if (!lost) say("note The shared window closed");
            lost = true;
            close();
            return view.Get();
        }
        try {
            if (!pool) {
                if (at < nextTry) return view.Get();
                nextTry = at + 1;
                open();
            }
            if (at > nextLook) {
                nextLook = at + 1;
                float level;
                const bool now2 = readHdr(window ? MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST) : monitor, level);
                if (now2 != hdr) {
                    kept.Reset();
                    view.Reset();
                    open();
                }
                white = level;
            }
            ComPtr<capture::Frame> newest;
            for (;;) {
                ComPtr<capture::Frame> next;
                if (FAILED(pool->TryGetNextFrame(next.GetAddressOf())) || !next) break;
                capture::close(newest.Get());
                newest = next;
            }
            if (!newest) return view.Get();
            capture::Size size2{};
            newest->get_ContentSize(&size2);
            if (size2.width < 2 || size2.height < 2) return view.Get();
            if (size2.width != size.width || size2.height != size.height) {
                size = size2;
                capture::close(newest.Get());
                pool->Recreate(graphics.Get(), kind, 2, size);
                return view.Get();
            }
            ComPtr<IInspectable> surface;
            ComPtr<capture::DxgiAccess> access;
            ComPtr<ID3D11Texture2D> picture;
            check(newest->get_Surface(surface.GetAddressOf()), "Screen picture");
            check(surface->QueryInterface(capture::dxgiAccess, reinterpret_cast<void**>(access.GetAddressOf())), "Screen picture");
            check(access->GetInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(picture.GetAddressOf())), "Screen picture");
            D3D11_TEXTURE2D_DESC from, has{};
            picture->GetDesc(&from);
            if (kept) kept->GetDesc(&has);
            if (!kept || has.Width != from.Width || has.Height != from.Height || has.Format != from.Format) {
                from.BindFlags = D3D11_BIND_SHADER_RESOURCE;
                from.MiscFlags = from.CPUAccessFlags = 0;
                from.Usage = D3D11_USAGE_DEFAULT;
                check(device->CreateTexture2D(&from, nullptr, kept.ReleaseAndGetAddressOf()), "Screen picture");
                check(device->CreateShaderResourceView(kept.Get(), nullptr, view.ReleaseAndGetAddressOf()), "Screen picture");
            }
            context->CopyResource(kept.Get(), picture.Get());
            capture::close(newest.Get());
        } catch (const std::exception& e) {
            say(std::string("note ") + e.what());
            close();
            nextTry = at + 1;
        }
        return view.Get();
    }
    ~Screen() { close(); }
};
