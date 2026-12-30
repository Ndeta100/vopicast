// Draws the program: the finished scene from the window, with the live screen and camera in the places
// it left open for them.
#pragma once
#include "encode.h"
#include "flv.h"
#include <d3dcompiler.h>

const char* const shaders = R"(
Texture2D<float4> base : register(t0);
Texture2D<float> hole : register(t1);
Texture2D<float4> screenImage : register(t2);
Texture2D<float4> cameraImage : register(t3);
SamplerState smooth : register(s0);
cbuffer Settings : register(b0) {
  float4 screenAt, cameraAt; // Left, top, width and height, where 1 is the whole picture.
  float white, peak, hdr, light;
  float hasScreen, hasCamera, spareA, spareB;
  float contrast, colour, warmth, tint; // The same numbers as in app/media/look.mjs.
};
struct Point { float4 position : SV_Position; float2 uv : TEXCOORD0; };
Point corner(uint id : SV_VertexID) {
  Point p;
  p.uv = float2((id << 1) & 2, id & 2);
  p.position = float4(p.uv * float2(2, -2) + float2(-1, 1), 0, 1);
  return p;
}
float squeeze(float x) {
  const float knee = 0.55;
  if (x <= knee) return x;
  float room = 1 - knee, over = (x - knee) / room, most = (peak - knee) / room;
  return knee + room * saturate(over * (1 + over / (most * most)) / (1 + over));
}
float3 encode(float3 c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(abs(c), 1 / 2.4) - 0.055; }
// Four looks at each point, so small text stays readable when a large screen is made smaller.
float3 look(Texture2D<float4> image, float2 uv, float2 dx, float2 dy) {
  return (image.SampleLevel(smooth, uv + dx + dy, 0).rgb + image.SampleLevel(smooth, uv + dx - dy, 0).rgb +
          image.SampleLevel(smooth, uv - dx + dy, 0).rgb + image.SampleLevel(smooth, uv - dx - dy, 0).rgb) / 4;
}
float4 program(Point p) : SV_Target {
  float4 made = base.SampleLevel(smooth, p.uv, 0);
  float opening = hole.SampleLevel(smooth, p.uv, 0);
  float2 dx = ddx(p.uv) / 4, dy = ddy(p.uv) / 4;
  float3 s = float3(0.063, 0.071, 0.086), c = s;
  if (hasScreen > 0) {
    s = look(screenImage, (p.uv - screenAt.xy) / screenAt.zw, dx / screenAt.zw, dy / screenAt.zw);
    if (hdr > 0) {
      s = max(s / white, 0);
      float top = max(s.r, max(s.g, s.b));
      s = encode(saturate(s * (squeeze(top) / max(top, 0.0001))));
    }
  }
  if (hasCamera > 0) {
    c = look(cameraImage, (p.uv - cameraAt.xy) / cameraAt.zw, dx / cameraAt.zw, dy / cameraAt.zw);
    c = 1 - (1 - c) * (1 - c * min(1, light)) * (1 - c * max(0, light - 1));
    c *= float3(1 + 0.16 * warmth + 0.06 * tint, 1 - 0.1 * tint, 1 - 0.16 * warmth + 0.06 * tint);
    c = (c - 0.5) * contrast + 0.5;
    float grey = dot(c, float3(0.2126, 0.7152, 0.0722));
    c = saturate(lerp(float3(grey, grey, grey), c, colour));
  }
  return float4(saturate(made.rgb + s * made.a + c * opening), 1);
}
)";

struct Place {
    float x = 0, y = 0, w = 1, h = 1;
};
struct Look {
    float contrast = 1, colour = 1, warmth = 0, tint = 0;
};

class Picture {
    struct Settings {
        Place screen, camera;
        float white, peak, hdr, light, hasScreen, hasCamera, spare[2];
        Look look;
    };
    ComPtr<ID3D11Device> device;
    ComPtr<ID3D11DeviceContext> context;
    ComPtr<ID3D11VertexShader> vertex;
    ComPtr<ID3D11PixelShader> pixel;
    ComPtr<ID3D11SamplerState> sampler;
    ComPtr<ID3D11Buffer> constants;
    ComPtr<ID3D11Texture2D> canvas;
    ComPtr<ID3D11RenderTargetView> target;
    ComPtr<ID3D11ShaderResourceView> base, hole;
    ComPtr<ID3D11VideoDevice> video;
    ComPtr<ID3D11VideoContext> videoContext;
    ComPtr<ID3D11VideoProcessorEnumerator> converters;
    ComPtr<ID3D11VideoProcessor> converter;
    ComPtr<ID3D11VideoProcessorInputView> from;
    std::vector<ComPtr<ID3D11Texture2D>> ready;
    std::vector<ComPtr<ID3D11VideoProcessorOutputView>> to;
    size_t at = 0;
    Format format;

    ComPtr<ID3DBlob> compile(const char* entry, const char* kind) {
        ComPtr<ID3DBlob> code, errors;
        const HRESULT hr = D3DCompile(shaders, strlen(shaders), nullptr, nullptr, nullptr, entry, kind, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, code.GetAddressOf(), errors.GetAddressOf());
        if (FAILED(hr) && errors) say(std::string("note ") + static_cast<char*>(errors->GetBufferPointer()));
        check(hr, "Drawing code");
        return code;
    }

public:
    Place screenAt, cameraAt;
    float white = 1, light = 0;
    Look look;
    bool hdr = false;

    ComPtr<ID3D11ShaderResourceView> texture(const void* data, int w, int h, DXGI_FORMAT kind, UINT pixelBytes) {
        D3D11_TEXTURE2D_DESC desc{};
        desc.Width = static_cast<UINT>(w);
        desc.Height = static_cast<UINT>(h);
        desc.MipLevels = desc.ArraySize = desc.SampleDesc.Count = 1;
        desc.Format = kind;
        desc.BindFlags = D3D11_BIND_SHADER_RESOURCE;
        D3D11_SUBRESOURCE_DATA first{data, desc.Width * pixelBytes, 0};
        ComPtr<ID3D11Texture2D> made;
        ComPtr<ID3D11ShaderResourceView> view;
        check(device->CreateTexture2D(&desc, &first, made.GetAddressOf()), "Scene picture");
        check(device->CreateShaderResourceView(made.Get(), nullptr, view.GetAddressOf()), "Scene picture");
        return view;
    }
    void start(ID3D11Device* on, const Format& wanted) {
        device = on;
        device->GetImmediateContext(context.ReleaseAndGetAddressOf());
        format = wanted;
        auto code = compile("corner", "vs_4_0");
        check(device->CreateVertexShader(code->GetBufferPointer(), code->GetBufferSize(), nullptr, vertex.ReleaseAndGetAddressOf()), "Drawing code");
        code = compile("program", "ps_4_0");
        check(device->CreatePixelShader(code->GetBufferPointer(), code->GetBufferSize(), nullptr, pixel.ReleaseAndGetAddressOf()), "Drawing code");
        D3D11_SAMPLER_DESC smooth{};
        smooth.Filter = D3D11_FILTER_MIN_MAG_LINEAR_MIP_POINT;
        smooth.AddressU = smooth.AddressV = smooth.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
        smooth.ComparisonFunc = D3D11_COMPARISON_NEVER;
        smooth.MaxLOD = D3D11_FLOAT32_MAX;
        check(device->CreateSamplerState(&smooth, sampler.ReleaseAndGetAddressOf()), "Drawing");
        D3D11_BUFFER_DESC room{};
        room.ByteWidth = sizeof(Settings);
        room.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
        check(device->CreateBuffer(&room, nullptr, constants.ReleaseAndGetAddressOf()), "Drawing");

        const UINT w = static_cast<UINT>(format.width), h = static_cast<UINT>(format.height);
        D3D11_TEXTURE2D_DESC desc{};
        desc.Width = w;
        desc.Height = h;
        desc.MipLevels = desc.ArraySize = desc.SampleDesc.Count = 1;
        desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
        desc.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
        check(device->CreateTexture2D(&desc, nullptr, canvas.ReleaseAndGetAddressOf()), "Canvas");
        check(device->CreateRenderTargetView(canvas.Get(), nullptr, target.ReleaseAndGetAddressOf()), "Canvas");

        check(device->QueryInterface(__uuidof(ID3D11VideoDevice), reinterpret_cast<void**>(video.ReleaseAndGetAddressOf())), "Colour conversion");
        check(context->QueryInterface(__uuidof(ID3D11VideoContext), reinterpret_cast<void**>(videoContext.ReleaseAndGetAddressOf())), "Colour conversion");
        D3D11_VIDEO_PROCESSOR_CONTENT_DESC content{};
        content.InputFrameFormat = D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE;
        content.InputFrameRate = content.OutputFrameRate = {static_cast<UINT>(format.fps), 1};
        content.InputWidth = content.OutputWidth = w;
        content.InputHeight = content.OutputHeight = h;
        content.Usage = D3D11_VIDEO_USAGE_OPTIMAL_SPEED;
        check(video->CreateVideoProcessorEnumerator(&content, converters.ReleaseAndGetAddressOf()), "Colour conversion");
        check(video->CreateVideoProcessor(converters.Get(), 0, converter.ReleaseAndGetAddressOf()), "Colour conversion");
        D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC input{};
        input.ViewDimension = D3D11_VPIV_DIMENSION_TEXTURE2D;
        check(video->CreateVideoProcessorInputView(canvas.Get(), converters.Get(), &input, from.ReleaseAndGetAddressOf()), "Colour conversion");
        // Full-range RGB in, broadcast-range BT.709 out.
        D3D11_VIDEO_PROCESSOR_COLOR_SPACE full{}, tv{};
        full.RGB_Range = 0;
        full.YCbCr_Matrix = 1;
        tv.YCbCr_Matrix = 1;
        tv.Nominal_Range = D3D11_VIDEO_PROCESSOR_NOMINAL_RANGE_16_235;
        videoContext->VideoProcessorSetStreamColorSpace(converter.Get(), 0, &full);
        videoContext->VideoProcessorSetOutputColorSpace(converter.Get(), &tv);
        videoContext->VideoProcessorSetStreamAutoProcessingMode(converter.Get(), 0, FALSE);
        videoContext->VideoProcessorSetStreamFrameFormat(converter.Get(), 0, D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE);
        desc.Format = DXGI_FORMAT_NV12;
        desc.BindFlags = D3D11_BIND_RENDER_TARGET;
        ready.assign(10, nullptr);
        to.assign(10, nullptr);
        D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC output{};
        output.ViewDimension = D3D11_VPOV_DIMENSION_TEXTURE2D;
        for (size_t i = 0; i < ready.size(); ++i) {
            check(device->CreateTexture2D(&desc, nullptr, ready[i].GetAddressOf()), "Encoder picture");
            check(video->CreateVideoProcessorOutputView(ready[i].Get(), converters.Get(), &output, to[i].GetAddressOf()), "Encoder picture");
        }
        const uint32_t plain = 0xff161210u;
        const uint8_t closed = 0;
        base = texture(&plain, 1, 1, DXGI_FORMAT_R8G8B8A8_UNORM, 4);
        hole = texture(&closed, 1, 1, DXGI_FORMAT_R8_UNORM, 1);
    }
    // The scene, where alpha says how much of the live screen shows. The second one is for the camera.
    void scene(const Bytes& colours, const Bytes& camera) {
        const size_t size = static_cast<size_t>(format.width) * static_cast<size_t>(format.height);
        if (colours.size() == size * 4) base = texture(colours.data(), format.width, format.height, DXGI_FORMAT_R8G8B8A8_UNORM, 4);
        if (camera.size() == size) hole = texture(camera.data(), format.width, format.height, DXGI_FORMAT_R8_UNORM, 1);
    }
    ID3D11Texture2D* draw(ID3D11ShaderResourceView* screen, ID3D11ShaderResourceView* camera) {
        const Settings values{screenAt, cameraAt, white, std::max(2.0f, 12.5f / white), hdr ? 1.0f : 0.0f, light,
                              screen ? 1.0f : 0.0f, camera ? 1.0f : 0.0f, {0, 0}, look};
        context->UpdateSubresource(constants.Get(), 0, nullptr, &values, 0, 0);
        const D3D11_VIEWPORT area{0, 0, static_cast<float>(format.width), static_cast<float>(format.height), 0, 1};
        ID3D11ShaderResourceView* views[] = {base.Get(), hole.Get(), screen, camera};
        ID3D11ShaderResourceView* none[4] = {};
        ID3D11RenderTargetView* nowhere = nullptr;
        context->RSSetViewports(1, &area);
        context->OMSetRenderTargets(1, target.GetAddressOf(), nullptr);
        context->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        context->VSSetShader(vertex.Get(), nullptr, 0);
        context->PSSetShader(pixel.Get(), nullptr, 0);
        context->PSSetShaderResources(0, 4, views);
        context->PSSetSamplers(0, 1, sampler.GetAddressOf());
        context->PSSetConstantBuffers(0, 1, constants.GetAddressOf());
        context->Draw(3, 0);
        context->PSSetShaderResources(0, 4, none);
        context->OMSetRenderTargets(1, &nowhere, nullptr);
        at = (at + 1) % ready.size();
        D3D11_VIDEO_PROCESSOR_STREAM stream{};
        stream.Enable = TRUE;
        stream.pInputSurface = from.Get();
        check(videoContext->VideoProcessorBlt(converter.Get(), to[at].Get(), 0, 1, &stream), "Colour conversion");
        return ready[at].Get();
    }
};
