// Turns an HDR picture (linear light, 1.0 = 80 nits) into the ordinary picture viewers see.
Texture2D<float4> source : register(t0);
SamplerState smooth : register(s0);
cbuffer Settings : register(b0) {
  float white;  // How bright normal white is on this screen, in units of 80 nits.
  float peak;   // The brightest highlight that still keeps detail, compared with normal white.
  float amount; // 0 leaves ordinary pictures exactly as they are, 1 is the full HDR conversion.
  float spare;
};
struct Point { float4 position : SV_Position; float2 uv : TEXCOORD0; };

Point corner(uint id : SV_VertexID) {
  Point p;
  p.uv = float2((id << 1) & 2, id & 2);
  p.position = float4(p.uv * float2(2, -2) + float2(-1, 1), 0, 1);
  return p;
}
// Dark and middle tones stay exactly as the game made them. Only what is brighter than the knee
// is squeezed, on a curve that starts with the same slope, so no edge shows.
float squeeze(float x) {
  const float knee = 0.55;
  if (x <= knee) return x;
  float room = 1 - knee, over = (x - knee) / room, most = (peak - knee) / room;
  return knee + room * saturate(over * (1 + over / (most * most)) / (1 + over));
}
float3 encode(float3 c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(abs(c), 1 / 2.4) - 0.055;
}
float4 convert(Point p) : SV_Target {
  float3 c = max(source.Sample(smooth, p.uv).rgb / white, 0);
  float top = max(c.r, max(c.g, c.b));
  // All three colours shrink together, so a bright orange stays orange instead of turning white.
  float3 mapped = c * (squeeze(top) / max(top, 0.0001));
  return float4(encode(saturate(lerp(c, mapped, amount))), 1);
}
// A tiny picture that is white wherever the original is brighter than normal white.
float4 measure(Point p) : SV_Target {
  float3 c = source.Sample(smooth, p.uv).rgb / white;
  return max(c.r, max(c.g, c.b)) > 1.04 ? 1 : 0;
}
