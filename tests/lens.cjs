// The Lens tab against Chromium's own test camera, which has a real exposure time and focus distance.
const assert = require('node:assert/strict')
const { app } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, delay } = require('./studio.cjs')('lens', 40000)
const reads = () =>
  run(
    '(()=>{const s=window.cam.getSettings();return {time:s.exposureTime,focus:s.focusDistance,mode:window.sent.at(-1)}})()',
  )
const slide = (id, value) =>
  run(`{const z=document.getElementById('${id}');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(z,'${value}')
    z.dispatchEvent(new Event('input',{bubbles:true}));true}`)
start(async () => {
  await run(`{
    window.sent=[]
    const set=MediaStreamTrack.prototype.applyConstraints
    MediaStreamTrack.prototype.applyConstraints=function(c){
      window.sent.push(c.advanced?.[0]);return set.call(this,c)}
    const open=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia=async q=>{
      const s=await open(q);window.cam=s.getVideoTracks()[0];return s}
    true}`)
  await click('Camera · Off')
  await delay(1500)
  await click('Lens')
  await slide('exposureTime', 80)
  await slide('focusDistance', 20)
  await delay(600)
  console.log('Set', await reads())
  let now = await reads()
  assert.deepEqual([now.time, now.focus], [80, 20])
  // Changed behind our back, as by another program. Opening the camera again brings it back.
  await click('Camera · On')
  await click('Camera · Off')
  await delay(1500)
  now = await reads()
  console.log('Opened again', now)
  assert.deepEqual([now.time, now.focus], [80, 20])
  await run("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Lens').click()")
  await click('Back to automatic')
  await delay(500)
  const sent = await run('window.sent.slice(-2)')
  console.log('Automatic', sent)
  assert.deepEqual(sent, [{ exposureMode: 'continuous' }, { focusMode: 'continuous' }])
  // From automatic back to a fixed value with only the switch and the slider.
  await run("document.querySelector('.lens input[type=checkbox]').click()")
  await delay(200)
  await slide('exposureTime', 35)
  await delay(500)
  now = await reads()
  assert.equal(now.time, 35)
  console.log('Lens passed')
})
