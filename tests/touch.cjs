// A dark camera whose pictures arrive unfinished, things dragged with the mouse, and tall pictures
// without empty space. The camera is a photo of a person (NASA, public domain) on a pink wall.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow, desktopCapturer } = require('electron')
desktopCapturer.getSources = async () => [{ id: 'window:1:0', name: 'Generated', thumbnail: null }]
const { start, run, click, delay, tmp } = require('./studio.cjs')('touch', 80000)
const person = fs.readFileSync(path.join(__dirname, 'person.jpg')).toString('base64')
const page = () => BrowserWindow.getAllWindows()[0].webContents
const shot = async (name) =>
  fs.writeFileSync(path.join(tmp, name + '.png'), (await page().capturePage()).toPNG())
const box = (selector) =>
  run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect()
    return r&&{x:r.x,y:r.y,w:r.width,h:r.height}})()`)
async function drag(from, to) {
  const send = (type, { x, y }, more) =>
    page().sendInputEvent({ type, x: Math.round(x), y: Math.round(y), ...more })
  send('mouseMove', from)
  send('mouseDown', from, { button: 'left', clickCount: 1 })
  for (let i = 1; i <= 8; i++) {
    const at = (key) => from[key] + ((to[key] - from[key]) * i) / 8
    send('mouseMove', { x: at('x'), y: at('y') }, { modifiers: ['leftButtonDown', 'alt'] })
    await delay(25)
  }
  send('mouseUp', to, { button: 'left', clickCount: 1 })
  await delay(300)
}
const middle = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 })
// Share of rows at the bottom of the stream picture that only repeat the last one.
const seen = () =>
  run(`(()=>{const from=document.querySelector('.stage canvas'),h=from.height
    const x=new OffscreenCanvas(64,h).getContext('2d',{willReadFrequently:true})
    x.drawImage(from,0,0,64,h);const d=x.getImageData(0,0,64,h).data
    let y=h-1;const same=(a,b)=>{for(let i=0;i<256;i++)if(Math.abs(d[a*256+i]-d[b*256+i])>2)return false;return true}
    while(y>0&&same(h-1,y-1))y--
    let pink=0;for(let i=0;i<d.length;i+=4)if(d[i]>70&&d[i+2]>70&&d[i+1]<45)pink++
    return {stripes:(h-y)/h,pink:pink/(64*h)}})()`)

start(async () => {
  console.log(tmp)
  await run(`(async()=>{
    const img=new Image();img.src='data:image/jpeg;base64,${person}';await img.decode()
    window.asked=[]
    const make=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h
      const x=c.getContext('2d');const t=setInterval(()=>draw(x,w,h),33);draw(x,w,h);const s=c.captureStream(30)
      const [track]=s.getVideoTracks();const stop=track.stop.bind(track);track.stop=()=>{clearInterval(t);stop()}
      return s}
    navigator.mediaDevices.getUserMedia=async({video})=>{
      const h=video.height.ideal,w=Math.round(h*16/9);window.asked.push(h)
      return make(w,h,(x)=>{
        const k=h/720;x.save();x.scale(k,k);x.filter='none'
        x.fillStyle='#ff30ff';x.fillRect(0,0,1280,720);x.save();x.beginPath()
        x.ellipse(560,300,215,300,0,0,7);x.rect(380,430,520,290);x.clip();x.drawImage(img,280,0,720,720);x.restore()
        // A dark room, with the grain of a cheap camera.
        x.fillStyle='#000000a8';x.fillRect(0,0,1280,720)
        for(let i=0;i<900;i++){x.fillStyle=i%2?'#ffffff18':'#00000030';x.fillRect(Math.random()*1280,Math.random()*720,6,3)}
        x.restore()
        // Above 720p the picture arrives unfinished, a little different each time.
        if(h>720){const y=Math.round(h*(.74+Math.random()*.12));x.drawImage(x.canvas,0,y,w,1,0,y,w,h-y)}
      })}
    navigator.mediaDevices.getDisplayMedia=async()=>make(1280,720,x=>{
      x.fillStyle='#204080';x.fillRect(0,0,1280,720);x.fillStyle='#ffd23f'
      for(let i=0;i<8;i++)x.fillRect(i*160+20,(i*83+performance.now()/20)%600,90,90)})
    true})()`)
  await click('Camera · Off')
  await run("document.querySelector('[data-scene=intro]').click();true")
  // A slow computer draws this camera only once or twice a second.
  for (let i = 0; i < 100 && (await run('window.asked.length')) < 2; i++) await delay(250)
  await delay(1500)
  const scene = await run("document.querySelector('[data-scene][aria-pressed=true]').dataset.scene")
  assert.equal(scene, 'intro', 'The repair changed the scene')
  const note = await run('document.body.innerText.match(/Your camera sent[^\\n]*/)?.[0]')
  await run("document.querySelector('[data-scene=mix]').click();true")
  await delay(500)
  const asked = await run('window.asked')
  const calm = await seen()
  console.log('Asked the camera for', asked, calm, note)
  assert.deepEqual(asked, [1080, 720])
  assert(calm.stripes < 0.02 && /720p/.test(note))

  await click('Background')
  await click('Remove')
  await delay(2500)
  const cut = await seen()
  const alert = await run("document.querySelector('.cameraPanel [role=alert]')?.innerText??''")
  await shot('1-removed')
  console.log('Dark room removed', cut, alert)
  assert.equal(alert, '')
  assert(cut.pink < 0.02)
  // The person is really there, not only the backdrop.
  await click('Blur')
  await delay(900)
  await shot('2-blurred')
  await click('As it is')

  await click('Countdown · Off')
  await click('Start')
  await click('Goal · Off')
  await delay(500)
  const stage = await box('.stage')
  for (const [id, x, y] of [
    ['timer', 0.3, 0.6],
    ['goal', 0.7, 0.3],
  ]) {
    const to = { x: stage.x + stage.w * x, y: stage.y + stage.h * y }
    await drag(middle(await box(`[data-item=${id}]`)), to)
    const now = middle(await box(`[data-item=${id}]`))
    console.log(id, 'wanted', to, 'is at', now)
    assert(Math.hypot(now.x - to.x, now.y - to.y) < 6, id + ' did not follow the mouse')
  }
  const before = await box('[data-item=timer]')
  const corner = { x: before.x + before.w, y: before.y + before.h }
  await drag(corner, { x: corner.x + before.w * 0.6, y: corner.y + before.h * 0.6 })
  const after = await box('[data-item=timer]')
  console.log('Resized', (after.w / before.w).toFixed(2))
  assert(after.w / before.w > 1.4)
  await shot('3-moved')
  await run(
    `document.querySelector('[data-item=timer]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));true`,
  )
  await delay(300)
  const back = await box('[data-item=timer]')
  assert(back.y < stage.y + stage.h * 0.2, 'Double-click puts it back')

  await click('Screen · Off')
  await click('Generated')
  await delay(700)
  const small = await box('.drag.camera')
  const spot = { x: stage.x + stage.w * 0.5, y: stage.y + stage.h * 0.5 }
  await drag(middle(small), spot)
  const there = middle(await box('.drag.camera'))
  assert(Math.hypot(there.x - spot.x, there.y - spot.y) < 6, 'The camera did not follow')

  await click('Tall picture')
  await delay(900)
  const rows = () =>
    run(`(()=>{const from=document.querySelector('.stage canvas')
      const x=new OffscreenCanvas(72,128).getContext('2d',{willReadFrequently:true});x.drawImage(from,0,0,72,128)
      const d=x.getImageData(0,96,72,32).data;let game=0
      for(let i=0;i<d.length;i+=4)if((d[i+2]>110&&d[i]<60)||(d[i]>200&&d[i+1]>160))game++
      return game/(72*32)})()`)
  const lowest = await rows()
  console.log('Game in the lowest quarter', lowest)
  assert(lowest > 0.9, 'Empty space at the bottom')
  await click('Phone view')
  await shot('4-tall')
  await click('Phone view')
  await click('Frame')
  const split = middle(await box('.drag.split'))
  await drag(split, { x: split.x, y: split.y + 60 })
  assert((await box('.drag.split')).y > split.y + 40, 'The line did not follow')
  await click('Show whole screen')
  await delay(500)
  await shot('5-whole')
  await click('Over the game')
  await delay(500)
  await shot('6-over')
  await click('Go live')
  await click('Kick')
  await delay(400)
  await shot('7-kick')
  console.log('Touch passed')
})
