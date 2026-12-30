// Looks, hidden rooms, borders and things on screen, in the real window. The camera is a photo of a
// person (NASA, public domain) in front of a pink wall, so any of the room that shows is easy to count.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow, desktopCapturer } = require('electron')
desktopCapturer.getSources = async () => [{ id: 'window:1:0', name: 'Generated', thumbnail: null }]
const { start, run, click, delay, waitFor, decode, tmp } = require('./studio.cjs')('camera', 115000)
const person = fs.readFileSync(path.join(__dirname, 'person.jpg')).toString('base64')

const shot = async (name) => {
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}
// Shares of the stream picture: pink wall, green cloth, and the middle color of the face.
const look = () =>
  run(`(()=>{
    const from=document.querySelector('.stage canvas')
    const c=new OffscreenCanvas(320,180),x=c.getContext('2d',{willReadFrequently:true})
    x.drawImage(from,0,0,320,180)
    const d=x.getImageData(0,0,320,180).data
    let pink=0,green=0,sum=[0,0,0]
    for(let i=0;i<d.length;i+=4){
      const [r,g,b]=[d[i],d[i+1],d[i+2]]
      if(r>200&&b>200&&g<90)pink++
      if(g>120&&r<80&&b<100)green++
      sum=[sum[0]+r,sum[1]+g,sum[2]+b]
    }
    return {pink:pink/57600,green:green/57600,mean:sum.map(n=>Math.round(n/57600))}
  })()`)
const slide = (id, value) =>
  run(`{const z=document.getElementById(${JSON.stringify(id)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(z,'${value}')
    z.dispatchEvent(new Event('input',{bubbles:true}));true}`)

start(async () => {
  console.log(tmp)
  await run(`(async()=>{
    const img=new Image();img.src='data:image/jpeg;base64,${person}';await img.decode()
    window.wall='#ff30ff'
    const make=(draw)=>{
      const c=document.createElement('canvas');c.width=1280;c.height=720
      const x=c.getContext('2d');setInterval(()=>draw(x),16);draw(x);return c.captureStream(60)
    }
    // Cut to an oval, so the photo's own background does not count as part of the person.
    const cam=x=>{
      x.fillStyle=window.wall;x.fillRect(0,0,1280,720);x.save();x.beginPath()
      x.ellipse(560,300,215,300,0,0,7);x.rect(380,430,520,290);x.clip()
      x.drawImage(img,280,0,720,720);x.restore()
      if(window.flash){x.fillStyle=['#000','#404040','#808080','#c0c0c0','#fff'][window.n=((window.n|0)+1)%5];x.fillRect(0,0,1280,90)}
    }
    navigator.mediaDevices.getUserMedia=async()=>make(cam)
    navigator.mediaDevices.getDisplayMedia=async()=>make(x=>{
      x.fillStyle='#204080';x.fillRect(0,0,1280,720);x.fillStyle='#ffd23f'
      x.fillRect(100+Math.sin(performance.now()/500)*80,500,120,120)
    })
    true
  })()`)
  await click('Camera · Off')
  await delay(1200)
  const plain = await look()
  console.log('As it is', plain)
  assert(plain.pink > 0.4, 'The wall has to show at first')
  await shot('1-plain')

  await click('Black & white')
  await delay(400)
  const grey = await look()
  console.log('Black and white', grey)
  assert(Math.max(...grey.mean) - Math.min(...grey.mean) < 4)
  await click('Warm')
  await delay(400)
  const warm = await look()
  console.log('Warm', warm)
  assert(warm.mean[0] - warm.mean[2] > plain.mean[0] - plain.mean[2] + 8)
  await click('Natural')
  await delay(300)
  const again = await look()
  assert(
    again.mean.every((n, i) => Math.abs(n - plain.mean[i]) < 3),
    'Natural changes nothing',
  )

  // The room must be gone from the first moment, also while the detector is still starting.
  await click('Background')
  const worst = run(`new Promise(done=>{
    let most=0,n=0,on=false
    const from=document.querySelector('.stage canvas')
    const x=new OffscreenCanvas(64,36).getContext('2d',{willReadFrequently:true})
    const t=setInterval(()=>{
      const cut=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Remove')
      if(cut.getAttribute('aria-pressed')!=='true')return
      if(!on){on=performance.now();return}
      if(performance.now()-on<120)return
      x.drawImage(from,0,0,64,36);const d=x.getImageData(0,0,64,36).data
      let pink=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+2]>200&&d[i+1]<90)pink++
      most=Math.max(most,pink/2304);n++
      if(performance.now()-on>3500){clearInterval(t);done({most,n})}
    },16)
  })`)
  await click('Remove')
  const seen = await worst
  console.log('Most of the wall seen while starting', seen)
  assert(seen.n > 30 && seen.most < 0.03, 'The room showed')
  const cut = await look()
  console.log('Removed', cut)
  assert(cut.pink < 0.02)
  assert.equal(
    await run("document.querySelector('.cameraPanel [role=alert]')?.innerText ?? ''"),
    '',
  )
  await shot('2-removed')
  await click('Blur')
  await delay(900)
  await shot('3-blurred')

  await run("window.wall='#10b040';true")
  await click('Green screen')
  await click('Match my cloth')
  await delay(700)
  const cloth = await look()
  console.log('Green screen', cloth)
  assert(cloth.green < 0.01, 'Cloth is left')
  await run("window.wall='#ff30ff';true")

  await click('Screen · Off')
  await click('Generated')
  await delay(900)
  await click('Remove')
  await delay(1200)
  const over = await look()
  console.log('In front of the screen', over)
  assert(over.pink < 0.01)
  await shot('4-over-screen')
  await click('As it is')
  await click('Frame')
  await click('Red')
  await slide('size', 400)
  await delay(500)
  await shot('5-border')

  await click('Goal · Off')
  await click('Countdown · Off')
  await click('Start')
  await click('Latest supporter · Off')
  await run(`{const z=document.querySelector('[aria-label=Name]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(z,'Alex');
    z.dispatchEvent(new Event('input',{bubbles:true}));true}`)
  await delay(700)
  await shot('6-on-screen')
  await run('document.querySelector(\'[aria-label="Goal · On"]\').scrollIntoView();true')
  await shot('7-panel')
  // The lens part has to say so when a camera offers nothing.
  await click('Lens')
  assert.match(await run("document.querySelector('.cameraPanel').innerText"), /does not let other/)

  // The small scene pictures follow too. They rest while someone has the window minimized.
  const small = await run(`(()=>{const c=document.querySelectorAll('.scenes canvas')[3]
    const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data
    let pink=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+2]>200&&d[i+1]<90)pink++
    return pink/(d.length/4)})()`)
  if (!BrowserWindow.getAllWindows()[0].isMinimized())
    assert(small > 0.3, 'Scene pictures are out of date: ' + small)

  // Cost of the heaviest choice, in a real recording.
  await click('Background')
  await click('Blur')
  await delay(1500)
  await click('Record')
  await waitFor('Recording')
  await delay(1500)
  const lag = await run(`new Promise(done=>{
    const c=new MessageChannel();let last=performance.now(),worst=0,over=0
    const until=last+8000
    c.port1.onmessage=()=>{const now=performance.now(),gap=now-last;last=now
      worst=Math.max(worst,gap);if(gap>33)over++
      now<until?c.port2.postMessage(0):done({worst:Math.round(worst),over})}
    c.port2.postMessage(0)
  })`)
  await run(
    "[...document.querySelectorAll('header button')].find(b=>/Stop|Finish/.test(b.innerText)).click();true",
  )
  await delay(2500)
  const times = (
    await decode(
      path.join(tmp, 'sample.mp4'),
      '-map',
      '0:v',
      '-fps_mode',
      'passthrough',
      '-f',
      'framemd5',
    )
  )
    .toString()
    .split('\n')
    .filter((line) => /^0,/.test(line))
  console.log('Pauses of the window while blurring', lag, 'pictures', times.length)
  assert(times.length > 9 * 25, 'The recording lost pictures')
  // Minimized, as during most games: with a look, the camera has to go on as smoothly as without.
  // The camera is faster than the recording and has five shades, so no two pictures should match.
  const file = path.join(tmp, 'sample.mp4')
  const win = BrowserWindow.getAllWindows()[0]
  await run('window.flash=true;true')
  await click('As it is')
  await click('Look')
  await run("document.querySelector('[data-scene=camera]').click();true")
  async function movement(name) {
    win.restore()
    await delay(500)
    await click(name)
    await delay(300)
    fs.rmSync(file, { force: true })
    await click('Record')
    await waitFor('Recording')
    win.minimize()
    await delay(4000)
    await run(
      "[...document.querySelectorAll('header button')].find(b=>/Stop|Finish/.test(b.innerText)).click();true",
    )
    await delay(2500)
    const corner = await decode(
      file,
      ...['-map', '0:v', '-vf', 'crop=60:60:20:20,scale=1:1:flags=area'],
      ...['-fps_mode', 'passthrough', '-pix_fmt', 'gray', '-f', 'rawvideo'],
    )
    let changes = 0
    for (let i = 1; i < corner.length; i++) if (Math.abs(corner[i] - corner[i - 1]) > 20) changes++
    console.log('Minimized,', name, 'pictures', corner.length, 'camera changes', changes)
    return changes / corner.length
  }
  const usual = await movement('Natural')
  const dressed = await movement('Vivid')
  assert(usual > 0.85 && dressed > 0.85, 'The camera stutters while the window is minimized')
  console.log('Camera passed')
})
