// Exercise real shader and neural processor with generated sources. No camera, microphone or network.
const assert = require('node:assert/strict')
require('electron').desktopCapturer.getSources = async () => [
  { id: 'window:1:0', name: 'Generated', thumbnail: null },
]
const { start, run, click, delay } = require('./studio.cjs')('media-paths')
start(async () => {
  await run(`{
    const audio = new AudioContext({sampleRate:48000})
    const dest = audio.createMediaStreamDestination(), tone = audio.createOscillator()
    tone.connect(dest); tone.start()
    const source = color => {
      const c=document.createElement('canvas');c.width=1280;c.height=720
      const x=c.getContext('2d')
      setInterval(()=>{x.fillStyle=color;x.fillRect(0,0,c.width,c.height)},30)
      return c.captureStream(30)
    }
    navigator.mediaDevices.getUserMedia = async q => q.video ? source('#00ff00') : dest.stream.clone()
    navigator.mediaDevices.getDisplayMedia = async () => source('#ff0000')
    true
  }`)
  await click('Settings')
  await run(`{
    for (const label of document.querySelectorAll('.settings label'))
      if (/Direct3D 11|AI noise suppression/.test(label.innerText)) label.querySelector('input').click()
    true
  }`)
  await click('Test mic only')
  await delay(4000)
  const result = await run("document.querySelector('.settings').innerText")
  assert.match(result, /Mic detected/)
  await run("document.querySelector('.settings').close();true")
  await click('Camera · Off')
  await click('Screen · Off')
  await delay(500)
  await click('Generated')
  await delay(1200)
  const pixels = await run(`(()=>{
    const canvas = document.querySelector('canvas[data-compositor=d3d11]')
    if(!canvas) return document.querySelector('dialog[open]')?.innerText || 'Standard compositor'
    const ctx = canvas.getContext('2d')
    const data=ctx.getImageData(0,0,canvas.width,canvas.height).data
    let red=0,green=0
    for(let i=0;i<data.length;i+=40){if(data[i]>200 && data[i+1]<50)red++; if(data[i+1]>200 && data[i]<50)green++}
    return {red,green}
  })()`)
  console.log('RNNoise signal and D3D11 pixels', pixels)
  assert(pixels.red > 1000 && pixels.green > 100)
})
