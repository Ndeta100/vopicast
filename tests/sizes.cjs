// The studio on every usual screen: nothing hangs over an edge, is cut off or covers a neighbor.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { BrowserWindow, desktopCapturer } = require('electron')
desktopCapturer.getSources = async () => [{ id: 'window:1:0', name: 'Generated', thumbnail: null }]
const { start, run, click, delay, tmp } = require('./studio.cjs')('sizes', 100000)
// Width and height that the window has left, and the scale Windows uses there.
const SIZES = [
  [800, 520, 1], // the smallest window
  [1024, 640, 1.5],
  [1093, 574, 1.25], // 1366 x 768 at 125%
  [1280, 672, 1.5], // 1920 x 1080 at 150%
  [1366, 728, 1],
  [1463, 874, 1.75], // 2560 x 1600 at 175%
  [1536, 816, 1.25],
  [1920, 1040, 1],
  [2560, 1392, 1],
  [3440, 1392, 1],
  [3840, 2112, 1],
]
const problems = `(()=>{
  const found=[],W=innerWidth,H=innerHeight,root=document.querySelector('dialog[open]')??document.querySelector('main')
  if(document.documentElement.scrollWidth>W+1)found.push('scrolls sideways')
  const name=e=>(e.getAttribute('aria-label')||e.innerText||e.className).trim().slice(0,30)
  const seen=[...root.querySelectorAll('button,select,input:not([type=checkbox]),h2')].filter(e=>e.checkVisibility()&&!e.closest('.drag')&&!e.closest('.stage'))
  const boxes=[]
  for(const e of seen){const r=e.getBoundingClientRect();if(!r.width)continue
    if(r.right>W+1||r.left<-1)found.push('over the edge: '+name(e))
    const own=e.closest('.program,.sceneShelf')&&!e.closest('.scenes')&&W>790
    if(own&&r.right>document.querySelector('article').getBoundingClientRect().right+2)found.push('under the panel: '+name(e))
    // A scene button has a ring around its picture, which is wider on purpose.
    if(e.tagName==='BUTTON'&&!e.closest('.scenes')&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).textOverflow!=='ellipsis')found.push('cut off: '+name(e))
    if(e.closest('header,.program,.sceneShelf')&&e.tagName!=='H2')boxes.push([e,r])}
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const [a,p]=boxes[i],[b,q]=boxes[j];if(a.contains(b)||b.contains(a))continue
    const w=Math.min(p.right,q.right)-Math.max(p.left,q.left),h=Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)
    if(w>3&&h>3)found.push(name(a)+' covers '+name(b))}
  const s=document.querySelector('.stage').getBoundingClientRect();if(s.width<(W>800?140:100)||s.height<100)found.push('picture only '+Math.round(s.width)+' x '+Math.round(s.height))
  const f=document.querySelector('footer')?.getBoundingClientRect();if(W>790&&f&&f.bottom>H+1)found.push('footer below the window')
  return [...new Set(found)]})()`

start(async () => {
  console.log(tmp)
  await run(`(()=>{const make=(w,h,c)=>{const k=document.createElement('canvas');k.width=w;k.height=h;const x=k.getContext('2d');let n=0;const d=()=>{x.fillStyle=c;x.fillRect(0,0,w,h);x.fillStyle='#fff';x.fillRect(n++*7%w,h/3,60,60)};setInterval(d,33);d();return k.captureStream(30)}
    navigator.mediaDevices.getUserMedia=async()=>make(1280,720,'#c0602a');navigator.mediaDevices.getDisplayMedia=async()=>make(1920,1080,'#204080');return true})()`)
  await click('Camera · Off')
  await click('Screen · Off')
  await click('Generated')
  const { webContents } = BrowserWindow.getAllWindows()[0]
  const bad = []
  // The real window, because only that has the buttons of Windows in its corner.
  const win = BrowserWindow.getAllWindows()[0]
  for (const width of [800, 900, 1024, 1280]) {
    win.setSize(width, 600)
    await delay(500)
    const [right, room] = await run(`(()=>{const o=navigator.windowControlsOverlay
      const all=[...document.querySelectorAll('header button,header select')].filter(e=>e.checkVisibility())
      return [Math.max(...all.map(e=>e.getBoundingClientRect().right)),o?.visible?o.getTitlebarAreaRect().right:innerWidth]})()`)
    console.log(`Header at ${width}: ends at ${Math.round(right)} of ${Math.round(room)}`)
    if (right > room) bad.push(`${width}: the header is under the buttons of Windows`)
  }
  for (const [width, height, scale] of SIZES) {
    webContents.enableDeviceEmulation({
      ...{ screenPosition: 'desktop', screenSize: { width, height }, viewSize: { width, height } },
      ...{ viewPosition: { x: 0, y: 0 }, deviceScaleFactor: scale, scale: 1 },
    })
    for (const view of ['wide', 'tall', 'live']) {
      if (view === 'tall') await click('Tall picture')
      if (view === 'live') await click('Go live')
      await delay(350)
      const list = await run(problems)
      for (const item of list) bad.push(`${width} x ${height} ${view}: ${item}`)
      if (process.env.SHOTS) {
        const { data } = await webContents.debugger
          .sendCommand('Page.captureScreenshot')
          .catch(() => {
            webContents.debugger.attach()
            return webContents.debugger.sendCommand('Page.captureScreenshot')
          })
        fs.writeFileSync(path.join(tmp, `${width}-${view}.png`), Buffer.from(data, 'base64'))
      }
      if (view === 'live') await run("document.querySelector('dialog[open]').close();0")
    }
    await click('Tall picture')
  }
  console.log(bad.join('\n'))
  assert.equal(bad.length, 0, 'The window does not fit everywhere')
  console.log('Sizes passed')
})
