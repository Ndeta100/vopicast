// Someone plugs in a headset while their webcam's microphone is on. Vopicast says which one viewers
// hear and offers the new one, but only a click may switch. All devices are pretended.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow } = require('electron')
const { start, run, click, delay, tmp } = require('./studio.cjs')('mics', 60000)
const mixer = () => run("document.querySelector('.mixer').innerText")
const toast = () => run('document.body.innerText')
const shot = async (name) => {
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}
start(async () => {
  console.log(tmp)
  await run(`{
    const device=(kind,deviceId,label,groupId)=>({kind,deviceId,label,groupId})
    const cam=device('videoinput','cam','Rapax','rapax')
    const web=device('audioinput','web','Microphone (Rapax microphone)','rapax')
    const head=device('audioinput','head','Microphone (Test Headset)','head')
    const byDefault=device('audioinput','default','Default - Microphone (Rapax microphone)','rapax')
    window.known=[byDefault,web,cam];window.opened=[]
    navigator.mediaDevices.enumerateDevices=async()=>window.known
    navigator.mediaDevices.getUserMedia=async q=>{
      if(q.video){const c=document.createElement('canvas'),x=c.getContext('2d');setInterval(()=>x.fillRect(0,0,9,9),50);return c.captureStream(30)}
      const id=q.audio.deviceId?.exact||'default'
      window.opened.push(id)
      if(!window.known.some(d=>d.deviceId===id))throw new DOMException('gone','OverconstrainedError')
      const a=new AudioContext(),d=a.createMediaStreamDestination(),t=d.stream.getAudioTracks()[0]
      const real=window.known.find(d=>d.deviceId===id)
      t.getSettings=()=>({deviceId:id,groupId:real.groupId})
      Object.defineProperty(t,'label',{value:real.label})
      return d.stream}
    window.plug=()=>{window.known=[byDefault,web,head,cam];navigator.mediaDevices.dispatchEvent(new Event('devicechange'))}
    window.unplug=()=>{window.known=[byDefault,web,cam];navigator.mediaDevices.dispatchEvent(new Event('devicechange'))};0
  }`)
  await run("navigator.mediaDevices.dispatchEvent(new Event('devicechange'));0")
  await delay(300)
  assert(!(await mixer()).includes('webcam'), 'Nothing is in use yet')
  await click('Mic · Off')
  await delay(500)
  assert.match(await mixer(), /Rapax microphone[\s\S]*in your webcam/)
  assert(!(await mixer()).includes('Use '), 'There is nothing better yet')
  await shot('1-webcam')

  await run('plug();0')
  await delay(500)
  assert.match(await toast(), /Test Headset is connected. Viewers still hear Rapax microphone/)
  assert.deepEqual(await run('opened'), ['default'], 'It switched by itself')
  assert.match(await mixer(), /Use Test Headset/)
  // Until the buttons have faded in.
  await delay(1200)
  await shot('2-plugged')
  await click('Use the new one')
  await delay(500)
  assert.deepEqual(await run('opened'), ['default', 'head'])
  assert.match(await mixer(), /Test Headset/)
  assert(!(await mixer()).includes('webcam'))

  // The chosen one is gone the next time. One click goes back to the Windows default.
  await click('Mic · On')
  await run('unplug();0')
  await delay(300)
  await click('Mic · Off')
  await delay(300)
  await click('Use the Windows default')
  await delay(500)
  assert.match(await mixer(), /Rapax microphone/)
  await click('Mic · On')

  // The list works while the microphone is off and while it is on, and never unmutes anyone.
  const list = (sheet) => `document.querySelector('${sheet} [aria-label="Which microphone"]')`
  const choose = async (sheet, id) => {
    await run(`{const s=${list(sheet)};if(s.disabled)throw Error('The list is locked')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'${id}')
      s.dispatchEvent(new Event('change',{bubbles:true}))};0`)
    await delay(500)
  }
  await run('plug();0')
  await delay(300)
  const before = await run('opened.length')
  await choose('.mixer', 'head')
  assert.equal(await run('opened.length'), before, 'Choosing turned the microphone on')
  await click('Mic · Off')
  await delay(300)
  // Starting soon sends no sound, so its mute button is locked. This scene turns the camera on.
  await run("document.querySelector('[data-scene=camera]').click();0")
  await delay(1500)
  await click('Mute Microphone')
  await choose('.mixer', 'web')
  assert.deepEqual(await run(`opened.slice(${before})`), ['head', 'web'])
  assert(await run(`!!document.querySelector('[aria-label="Unmute Microphone"]')`), 'Unmuted')
  await choose('.settings', 'head')
  assert.equal(await run(`${list('.mixer')}.value`), 'head')
  assert.equal(await run('opened.at(-1)'), 'head')
  await shot('3-chosen')
  await click('Mic · On')

  // AI noise suppression belongs to voice cleanup and never looks on without it.
  const box = (name) =>
    `[...document.querySelectorAll('label')].find(l=>l.innerText.includes('${name}')||l.textContent.includes('${name}')).querySelector('input')`
  const states = () =>
    run(`[${box('Voice cleanup')}.checked,${box('AI noise suppression')}.checked]`)
  await click('Settings')
  await run(`${box('AI noise suppression')}.click();0`)
  assert.deepEqual(await states(), [true, true])
  await run(`${box('Voice cleanup')}.click();0`)
  assert.deepEqual(await states(), [false, false])
  await run(`${box('AI noise suppression')}.click();0`)
  assert.deepEqual(await states(), [true, true])
  console.log('Mics passed')
})
