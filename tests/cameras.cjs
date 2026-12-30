// Cameras that are blocked, busy, missing, silent, frozen, covered or unplugged, and cameras and
// screens of every usual shape. All of them are drawn; no real device is opened.
const assert = require('node:assert/strict')
const { desktopCapturer } = require('electron')
desktopCapturer.getSources = async () => [
  { id: 'screen:1:0', name: 'Generated', thumbnail: null, display_id: '1' },
]
const { start, run, click, delay, waitFor } = require('./studio.cjs')('cameras', 115000)
const text = () => run('document.body.innerText')
async function says(pattern, seconds = 6) {
  for (let i = 0; i < seconds * 5; i++) {
    if (pattern.test(await text())) return
    await delay(200)
  }
  throw Error('Not said: ' + pattern)
}
const state = () =>
  run(`document.querySelector('[aria-label^="Camera ·"]').getAttribute('aria-label')`)
const pick = (label, value) =>
  run(`{const el=document.querySelector('[aria-label=${JSON.stringify(label)}]')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,${JSON.stringify(value)})
    el.dispatchEvent(new Event('change',{bubbles:true}));0}`)
// Average color of the picture's four edges and its middle.
const spots = () =>
  run(`(()=>{const from=document.querySelector('.stage canvas'),x=new OffscreenCanvas(100,100).getContext('2d',{willReadFrequently:true})
    x.drawImage(from,0,0,100,100);const at=(a,b)=>[...x.getImageData(a,b,1,1).data.slice(0,3)]
    return {left:at(2,50),right:at(97,50),top:at(50,3),bottom:at(50,96),middle:at(50,50)}})()`)
const green = ([r, g, b]) => g > 120 && r < 110 && b < 110

start(async () => {
  await run(`(()=>{
    window.mode='ok';window.opened=[];window.size=[1280,720];window.screenSize=[1920,1080]
    const list=[['Integrated IR Camera','ir'],['OBS Virtual Camera','obs'],['Webcam One','one'],['Webcam Two','two']]
    window.plugged=new Set(list.map(l=>l[1]))
    navigator.mediaDevices.enumerateDevices=async()=>list.filter(l=>plugged.has(l[1])).map(([label,deviceId])=>({kind:'videoinput',label,deviceId,groupId:deviceId}))
    const noise=(x,w,h)=>{for(let i=0;i<60;i++){x.fillStyle=i%2?'#ffffff30':'#00000030';x.fillRect(Math.random()*w,Math.random()*h,9,9)}}
    window.make=(w,h,color,id)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d')
      const draw=()=>{if(window.mode==='frozen'&&id)return;x.fillStyle=window.mode==='black'&&id?'#000':color;x.fillRect(0,0,w,h);if(window.mode!=='black'||!id)noise(x,w,h)}
      const t=setInterval(draw,33);draw();const s=c.captureStream(30),[track]=s.getVideoTracks()
      const settings=track.getSettings.bind(track);track.getSettings=()=>({...settings(),...(id?{deviceId:id,frameRate:30}:{displaySurface:'monitor'})})
      const stop=track.stop.bind(track);track.stop=()=>{clearInterval(t);stop()};window.track=id?track:window.track;return s}
    navigator.mediaDevices.getUserMedia=async({video})=>{
      const id=video.deviceId?.exact??list.find(l=>plugged.has(l[1]))?.[1];opened.push(id)
      if(mode==='frozen')mode='ok'
      if(!plugged.has(id))throw new DOMException('','OverconstrainedError')
      const names={blocked:'NotAllowedError',busy:'NotReadableError',none:'NotFoundError'}
      if(names[window.mode])throw new DOMException('',names[window.mode])
      if(window.mode==='silent')return new MediaStream([new MediaStreamTrackGenerator({kind:'video'})])
      return make(...window.size,id==='two'?'#c02020':'#20a040',id)}
    navigator.mediaDevices.getDisplayMedia=async()=>make(...window.screenSize,'#20a040',null)
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));return true})()`)
  await delay(300)
  for (const [mode, words] of [
    ['blocked', /Windows blocks the camera/],
    ['busy', /Close other apps that may use it/],
    ['none', /No camera found/],
    ['silent', /sends no picture/],
  ]) {
    await run(`window.mode='${mode}';0`)
    await click('Camera · Off')
    await says(words, 12)
    assert.equal(await state(), 'Camera · Off')
    console.log(mode, 'is explained')
  }
  await run(`window.mode='ok';window.opened=[];0`)
  await click('Try again')
  await delay(900)
  assert.equal(await state(), 'Camera · On')
  assert.deepEqual(await run('opened'), ['one'], 'Not the infrared or the virtual camera')

  await pick('Which camera', 'two')
  await delay(900)
  const { middle } = await spots()
  assert(middle[0] > 120 && middle[1] < 90, 'The other camera should show')
  console.log('Changed to another camera while on')

  await click('Record')
  await waitFor('Recording')
  await delay(500)
  await run(`plugged.delete('two');track.stop();track.dispatchEvent(new Event('ended'));0`)
  await says(/Camera disconnected/)
  await delay(1500)
  assert.equal(await state(), 'Camera · Off', 'Never another camera by itself')
  await run(`plugged.add('two');0`)
  await says(/Your camera is back/)
  assert.equal(await state(), 'Camera · On')
  console.log('Came back by itself while recording')
  await click('■ Stop recording')
  await waitFor('Preview')

  await run(`window.opened=[];window.mode='frozen';0`)
  await says(/stood still, so it was started again/, 14)
  assert.deepEqual(await run('opened'), ['two'])
  console.log('A frozen camera was started again')
  await run(`window.mode='black';0`)
  await says(/only sees black/, 12)
  console.log('A covered camera is noticed')
  await run(`window.mode='ok';0`)
  await click('Camera · On')
  await click('Gameplay').catch(() => {})

  // Every shape fills the picture, without bars or gaps.
  await run(`plugged.delete('two');0`)
  await click('Camera · Off')
  await says(/not connected/)
  await click('Use Webcam One')
  await delay(700)
  await run("document.querySelector('[data-scene=camera]').click();0")
  await delay(500)
  for (const [w, h] of [
    [640, 480],
    [1280, 960],
    [720, 1280],
    [320, 240],
    [3840, 2160],
  ]) {
    await click('Camera · On')
    await run(`window.size=[${w},${h}];0`)
    await click('Camera · Off')
    await delay(700)
    await run("document.querySelector('[data-scene=camera]').click();0")
    await delay(400)
    for (const [side, color] of Object.entries(await spots()))
      assert(green(color), `${side} of a ${w} × ${h} camera: ${color}`)
  }
  console.log('Cameras of five shapes fill the picture')
  await click('Camera · On')
  for (const [w, h, full] of [
    [1920, 1200, true],
    [2560, 1600, true],
    [3440, 1440, true],
    [5120, 1440, true],
    [1366, 768, true],
    [1080, 1920, false],
  ]) {
    await run(`window.screenSize=[${w},${h}];0`)
    await click('Screen · Off')
    await click('Generated')
    await delay(700)
    await run("document.querySelector('[data-scene=mix]').click();0")
    await delay(400)
    const { left, right, top, bottom, middle } = await spots()
    assert(green(middle))
    const filled = [left, right, top, bottom].every(green)
    assert.equal(filled, full, `${w} × ${h} filled: ${filled}`)
    await click('Screen · On')
  }
  console.log('Screens of six shapes are shown well')
  console.log('Cameras passed')
})
