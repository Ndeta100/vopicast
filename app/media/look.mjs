import { cameraLight } from './light.mjs'
import { hidesRoom, isPlain, cutsOut, keyRange, strengths } from './looks.mjs'
import { MASK, personIn } from './person.mjs'

// Turns the camera picture into the one viewers see: light, colors, sharpness, skin and background.
// It is done once for each new picture on the graphics card. Scenes, clips and previews share it.
const MOST_WIDTH = 1920
const SOFT = { width: 320, height: 180 }

const corner = `#version 300 es
uniform float turned;
out vec2 at;
void main(){
  vec2 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  at=uv;
  gl_Position=vec4((uv*2.-1.)*vec2(1.,turned),0.,1.);
}`
// The room without the person, so their colors do not glow around them once it is blurred.
const room = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D image, mask;
uniform float known, part;
out vec4 color;
void main(){
  float wall=1.-known*smoothstep(.1,.5,texture(mask,vec2(at.x,at.y/part)).r);
  wall=max(wall,.004);
  color=vec4(texture(image,at).rgb*wall,wall);
}`
const spread = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D image;
uniform vec2 way;
out vec4 color;
void main(){
  vec4 sum=vec4(0.);float all=0.;
  for(int i=-8;i<=8;i++){
    float w=exp(-float(i*i)/32.);
    sum+=texture(image,at+way*float(i))*w;all+=w;
  }
  color=sum/all;
}`
const finish = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D image, mask, soft;
uniform vec2 dot_;
uniform float known, part, light, contrast, colour, warmth, tint, sharp, smoothing, range;
uniform int background;
uniform vec3 key;
out vec4 color;
const vec3 seen=vec3(.2126,.7152,.0722);
vec2 chroma(vec3 c){return vec2(-.1146*c.r-.3854*c.g+.5*c.b,.5*c.r-.4542*c.g-.0458*c.b);}
vec3 toned(vec3 c){
  c=1.-(1.-c)*(1.-c*min(1.,light))*(1.-c*max(0.,light-1.));
  c*=vec3(1.+.16*warmth+.06*tint,1.-.1*tint,1.-.16*warmth+.06*tint);
  c=(c-.5)*contrast+.5;
  return clamp(mix(vec3(dot(c,seen)),c,colour),0.,1.);
}
// The outline is small, so it is fitted to the picture: neighbors that look alike decide together.
float person(vec3 c){
  float sum=0.,all=0.;
  for(int i=0;i<16;i++){
    float turn=float(i)*2.399963,far=sqrt(float(i)+.3)*.0021;
    vec2 to=at+vec2(cos(turn),sin(turn))*far*vec2(1.,1.5);
    vec3 d=texture(image,to).rgb-c;
    float w=exp(-dot(d,d)*90.-float(i)*.06)+.002;
    sum+=texture(mask,vec2(to.x,to.y/part)).r*w;all+=w;
  }
  return sum/all;
}
void main(){
  vec3 c=texture(image,at).rgb;
  float whole=1.;
  if(background==3){
    vec2 k=chroma(key),p=chroma(c);
    float away=length(p-k);
    whole=smoothstep(range,range+.09,away);
    // Takes the reflection of the cloth out of hair and shoulders.
    float spill=1.-smoothstep(range,range+.3,away);
    if(key.g>key.b)c.g=min(c.g,mix(c.g,max(c.r,c.b),spill));
    else c.b=min(c.b,mix(c.b,max(c.r,c.g),spill));
  }else if(background>0)whole=known*smoothstep(background==1?.35:.45,background==1?.75:.8,person(c));
  if(whole>0.){
    if(smoothing>0.){
      // Evens out small differences and keeps edges, only where the colors are those of skin.
      vec2 t=chroma(c);
      float skin=smoothstep(.0,.02,t.y)*(1.-smoothstep(-.02,.02,t.x))*(1.-smoothstep(.2,.28,t.y));
      vec3 sum=c;float all=1.;
      for(int i=0;i<16;i++){
        float turn=float(i)*2.399963,far=sqrt(float(i)+.5)*1.15;
        vec3 near=texture(image,at+vec2(cos(turn),sin(turn))*far*dot_*2.2).rgb;
        vec3 d=near-c;float w=exp(-dot(d,d)*130.);
        sum+=near*w;all+=w;
      }
      c=mix(c,sum/all,skin*smoothing);
    }
    if(sharp>0.){
      vec3 around=(texture(image,at+vec2(dot_.x,0.)).rgb+texture(image,at-vec2(dot_.x,0.)).rgb
        +texture(image,at+vec2(0.,dot_.y)).rgb+texture(image,at-vec2(0.,dot_.y)).rgb)/4.;
      // Only the brightness, so that the grain of a cheap camera stays without color.
      float edge=dot(texture(image,at).rgb-around,seen);
      c+=clamp(edge*sharp*2.2,-.12,.12);
    }
  }
  c=toned(c);
  if(background==1){
    vec4 s=texture(soft,at);
    c=mix(toned(s.rgb/s.a),c,whole);
    whole=1.;
  }
  color=vec4(c*whole,whole);
}`

function build(gl, code) {
  const program = gl.createProgram()
  for (const [type, text] of [
    [gl.VERTEX_SHADER, corner],
    [gl.FRAGMENT_SHADER, code],
  ]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error('Camera look: ' + gl.getProgramInfoLog(program))
  const places = new Map()
  return {
    use: () => gl.useProgram(program),
    at(name) {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name))
      return places.get(name)
    },
  }
}
function sheet(gl, size) {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
  for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, way, gl.LINEAR)
  if (!size) return { texture }
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    size.width,
    size.height,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  )
  const frame = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  return { texture, frame, ...size }
}

function createPainter() {
  const canvas = new OffscreenCanvas(16, 9)
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    // The same picture is used again until the camera has a new one.
    preserveDrawingBuffer: true,
  })
  if (!gl) throw Error('No WebGL')
  const programs = { room: build(gl, room), spread: build(gl, spread), finish: build(gl, finish) }
  const image = sheet(gl),
    mask = sheet(gl),
    first = sheet(gl, SOFT),
    second = sheet(gl, SOFT)
  let shown = 0
  function pass(program, to, textures, values) {
    program.use()
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null)
    gl.viewport(0, 0, to?.width ?? canvas.width, to?.height ?? canvas.height)
    Object.entries(textures).forEach(([name, { texture }], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.uniform1i(program.at(name), i)
    })
    gl.uniform1f(program.at('turned'), to ? 1 : -1)
    for (const [name, value] of Object.entries(values))
      if (Array.isArray(value)) gl['uniform' + value.length + 'fv'](program.at(name), value)
      else if (name === 'background') gl.uniform1i(program.at(name), value)
      else gl.uniform1f(program.at(name), value)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return {
    canvas,
    lost: () => gl.isContextLost(),
    draw(camera, options, light, person) {
      const shrink = Math.min(1, MOST_WIDTH / camera.videoWidth)
      const width = Math.round(camera.videoWidth * shrink),
        height = Math.round(camera.videoHeight * shrink)
      if (canvas.width !== width || canvas.height !== height)
        Object.assign(canvas, { width, height, videoWidth: width, videoHeight: height })
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, image.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, camera)
      if (person && person.version !== shown) {
        shown = person.version
        gl.bindTexture(gl.TEXTURE_2D, mask.texture)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
        const { width: w, height: h } = MASK
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, person.mask)
      }
      const known = person ? 1 : 0
      const part = person?.part ?? 1
      const background = ['none', 'blur', 'remove', 'green'].indexOf(options.camBackground)
      if (background === 1) {
        pass(programs.room, first, { image, mask }, { known, part })
        // Even the lowest setting has to look like a choice.
        const step = 1.1 + options.camBlur / 62
        for (const reach of [step, step * 0.6]) {
          pass(programs.spread, second, { image: first }, { way: [reach / SOFT.width, 0] })
          pass(programs.spread, first, { image: second }, { way: [0, reach / SOFT.height] })
        }
      }
      const key = (options.camKey ?? '#00c040').match(/[0-9a-f]{2}/gi)
      pass(
        programs.finish,
        null,
        { image, mask, soft: first },
        {
          ...strengths(options),
          known,
          part,
          light,
          background: Math.max(0, background),
          range: keyRange(options.camKeyRange),
          key: key.map((part) => parseInt(part, 16) / 255),
          dot_: [1 / width, 1 / height],
        },
      )
      if (gl.getError() !== gl.NO_ERROR) throw Error('Camera look could not be drawn')
      return canvas
    },
  }
}

const cameras = new WeakMap()
let broken = 0
// One painter for all cameras, so turning a camera off and on takes no more graphics memory.
let painter = null
let painted = { camera: null, key: '' }

// Which picture this is. Drawing the same one twice would only cost time.
const QUIET = 60
function pictureOf(camera, now) {
  let state = cameras.get(camera)
  if (!state)
    cameras.set(camera, (state = { count: 0, waiting: false, at: -Infinity, steady: false }))
  if (!state.waiting) {
    state.waiting = true
    camera.requestVideoFrameCallback(() => {
      state.waiting = false
      state.count++
      const last = state.at
      state.at = performance.now()
      state.steady = state.at - last < QUIET
    })
  }
  // A minimized or covered window hears about new pictures only once a second. The camera goes on,
  // so then every drawing takes whatever it shows now.
  return state.steady && now - state.at < QUIET ? state.count : 'now' + now
}

// Returns what to draw as the camera. Null means it must not be shown: someone hides their room, and
// this PC cannot do it at the moment. Drawings that stand in for a camera are left as they are.
export function dress(camera, options) {
  if (!camera?.videoWidth || !camera.requestVideoFrameCallback || isPlain(options)) return camera
  const now = performance.now()
  const person = ['blur', 'remove'].includes(options.camBackground) ? personIn(camera, now) : null
  const light = Math.round(cameraLight(camera, options, now) * 2) / 100
  const { camBackground, camBlur, camKey, camKeyRange } = options
  const key = JSON.stringify([
    ...[pictureOf(camera, now), person?.version ?? 0, light, strengths(options)],
    ...[camBackground, camBlur, camKey, camKeyRange],
  ])
  if (painter?.lost()) painter = null
  if (painter && painted.camera === camera && painted.key === key)
    return Object.assign(painter.canvas, { cut: camera.cut })
  if (now < broken) return hidesRoom(options) ? null : camera
  try {
    painter ??= createPainter()
    painted = { camera: null, key: '' }
    const canvas = painter.draw(camera, options, light, person)
    canvas.dressed = true
    canvas.cut = camera.cut
    canvas.clear = cutsOut(options)
    painted = { camera, key }
    return canvas
  } catch (error) {
    console.warn(error)
    painter = null
    broken = now + 5000
    return hidesRoom(options) ? null : camera
  }
}
