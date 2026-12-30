// Electron's ANGLE backend compiles this WebGL 2 pass for D3D11. Only use it when
// the backend identifies itself. The 2D compositor stays available on every frame.
const vertex = `#version 300 es
out vec2 point;
void main(){
  vec2 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  point=uv*vec2(1280.,720.);
  gl_Position=vec4(uv*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 point;
uniform sampler2D screenImage, cameraImage;
uniform vec4 screenRect, cameraRect, box;
uniform float radius, light, line;
uniform vec3 border;
out vec4 color;
void main(){
  vec3 base=texture(screenImage,(point-screenRect.xy)/screenRect.zw).rgb;
  vec2 q=abs(point-box.xy-box.zw*.5)-box.zw*.5+radius;
  float edge=length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
  if(edge < line*.5+.5){
    vec3 cam=texture(cameraImage,(point-cameraRect.xy)/cameraRect.zw).rgb;
    vec3 lifted=1.-(1.-cam)*(1.-cam*min(1.,light))*(1.-cam*max(0.,light-1.));
    base=mix(lifted,base,smoothstep(-.5,.5,edge));
    if(line>0.)base=mix(border,base,smoothstep(line*.5-.5,line*.5+.5,abs(edge)));
  }
  color=vec4(base,1.);
}`

function make(width, height) {
  const surface = new OffscreenCanvas(width, height)
  const gl = surface.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
  })
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  if (!info || !/Direct3D11|D3D11/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) return null
  const program = gl.createProgram()
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const loc = (name) => gl.getUniformLocation(program, name)
  const uniforms = Object.fromEntries(
    ['screenRect', 'cameraRect', 'box', 'radius', 'light', 'line', 'border'].map((name) => [
      name,
      loc(name),
    ]),
  )
  const textures = ['screenImage', 'cameraImage'].map((name, i) => {
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(loc(name), i)
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    return texture
  })
  return (ctx, screen, camera, rect, crop, box, radius, light, tint, line) => {
    if (gl.isContextLost()) return false
    for (const [i, video] of [screen, camera].entries()) {
      if (video.readyState < 2) return false
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, textures[i])
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
    }
    gl.uniform4f(uniforms.screenRect, rect.x, rect.y, rect.w, rect.h)
    gl.uniform4fv(uniforms.cameraRect, crop)
    gl.uniform4fv(uniforms.box, box)
    gl.uniform1f(uniforms.radius, radius)
    gl.uniform1f(uniforms.light, light)
    gl.uniform1f(uniforms.line, line)
    gl.uniform3fv(
      uniforms.border,
      tint
        .slice(1)
        .match(/../g)
        .map((hex) => parseInt(hex, 16) / 255),
    )
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (gl.getError() !== gl.NO_ERROR) return false
    ctx.drawImage(surface, 0, 0, 1280, 720)
    return true
  }
}

const passes = new WeakMap()
export function composite(ctx, ...args) {
  const canvas = ctx.canvas
  try {
    let entry = passes.get(canvas)
    if (!entry || entry.width !== canvas.width || entry.height !== canvas.height) {
      entry = {
        width: canvas.width,
        height: canvas.height,
        draw: make(canvas.width, canvas.height),
      }
      passes.set(canvas, entry)
    }
    return !!entry.draw?.(ctx, ...args)
  } catch {
    passes.set(canvas, { width: canvas.width, height: canvas.height, draw: null })
    return false
  }
}
