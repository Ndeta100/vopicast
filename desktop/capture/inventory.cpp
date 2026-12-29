// One local snapshot. No capture sessions, persistent identifiers or encoder claims.
#include <windows.h>
#include <dxgi.h>
#include <mmdeviceapi.h>
#include <wrl/client.h>
#include <initguid.h>
#include <functiondiscoverykeys_devpkey.h>
#include <cstdio>
#include <string>

using Microsoft::WRL::ComPtr;

// One UTF-8 name per line. A success marker distinguishes empty lists from API errors.
void name(const char* type, const wchar_t* value) {
    int length = WideCharToMultiByte(CP_UTF8, 0, value, -1, nullptr, 0, nullptr, nullptr);
    if (length <= 1) return;
    std::string text(length, '\0');
    WideCharToMultiByte(CP_UTF8, 0, value, -1, text.data(), length, nullptr, nullptr);
    text.pop_back();
    for (char& ch : text)
        if (static_cast<unsigned char>(ch) < 32) ch = ' ';
    std::printf("%s %s\n", type, text.c_str());
}

void graphics() {
    ComPtr<IDXGIFactory1> factory;
    if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(factory.GetAddressOf())))) return;
    for (UINT i = 0; ; ++i) {
        ComPtr<IDXGIAdapter1> adapter;
        HRESULT hr = factory->EnumAdapters1(i, adapter.GetAddressOf());
        if (hr == DXGI_ERROR_NOT_FOUND) break;
        DXGI_ADAPTER_DESC1 desc{};
        if (FAILED(hr) || FAILED(adapter->GetDesc1(&desc))) return;
        if (!(desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE)) name("gpu", desc.Description);
    }
    std::puts("graphics-ok");
}

void inputs() {
    ComPtr<IMMDeviceEnumerator> devices;
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_INPROC_SERVER,
                                IID_PPV_ARGS(devices.GetAddressOf())))) return;
    ComPtr<IMMDeviceCollection> list;
    if (FAILED(devices->EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE, list.GetAddressOf()))) return;
    UINT count = 0;
    if (FAILED(list->GetCount(&count))) return;
    for (UINT i = 0; i < count; ++i) {
        ComPtr<IMMDevice> device;
        ComPtr<IPropertyStore> props;
        PROPVARIANT label{};
        if (SUCCEEDED(list->Item(i, device.GetAddressOf())) &&
            SUCCEEDED(device->OpenPropertyStore(STGM_READ, props.GetAddressOf())) &&
            SUCCEEDED(props->GetValue(PKEY_Device_FriendlyName, &label)) &&
            label.vt == VT_LPWSTR && label.pwszVal && *label.pwszVal)
            name("input", label.pwszVal);
        else
            std::puts("input Unnamed input");
        PropVariantClear(&label);
    }
    std::puts("inputs-ok");
}

int main() {
    graphics();
    if (SUCCEEDED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) {
        inputs();
        CoUninitialize();
    }
}
