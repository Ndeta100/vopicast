// A very wide game that keeps a button at its far left. Viewers have to see it, although the
// picture is filled. The game is drawn; no real screen is opened.
const assert = require('node:assert/strict')
const { desktopCapturer } = require('electron')
desktopCapturer.getSources = async () => [
  { id: 'screen:1:0', name: 'Generated', thumbnail: null, display_id: '1' },
]
const { start, run, click, delay } = require('./studio.cjs')('edges', 100000)

// How far the button's plate reaches, and how high the bands above and below the game are.
const look = () =>
  run(`(()=>{const from=document.querySelector('.stage canvas'),x=new OffscreenCanvas(640,360).getContext('2d',{willReadFrequently:true})
    x.drawImage(from,0,0,640,360);const d=x.getImageData(0,0,640,360).data
    let left=640,right=-1,count=0
    for(let i=0;i<d.length;i+=4)if(d[i]>170&&d[i+1]<90&&d[i+2]>170){const at=i/4%640;left=Math.min(left,at);right=Math.max(right,at);count++}
    let band=0;for(;band<180;band++){const i=(band*640+320)*4;if(d[i+1]>95)break}
    return {left,right,count,band}})()`)
async function until(what, seconds, words) {
  let seen
  for (let i = 0; i < seconds * 5; i++) {
    seen = await look()
    if (what(seen)) return seen
    await delay(200)
  }
  throw Error(words + ' ' + JSON.stringify(seen))
}
const whole = ({ count, left, right }) => count > 60 && left >= 1 && right - left > 30
const gone = ({ count, band }) => count === 0 && band === 0
const slide = (value) =>
  run(`{const el=document.querySelector('#screenSides')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'${value}')
    el.dispatchEvent(new Event('input',{bubbles:true}));0}`)

start(async () => {
  await run(`(()=>{
    window.button=false;window.moves=true;window.spent=0;window.looks=0;window.shape=[3440,1440]
    const read=OffscreenCanvasRenderingContext2D.prototype.getImageData
    OffscreenCanvasRenderingContext2D.prototype.getImageData=function(...a){const t=performance.now(),d=read.apply(this,a);if(a[3]===480){spent+=performance.now()-t;looks++};return d}
    navigator.mediaDevices.getDisplayMedia=async()=>{
      const [w,h]=shape,c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d')
      const tile=new OffscreenCanvas(400,400),t=tile.getContext('2d')
      for(let a=0;a<400;a+=20)for(let b=0;b<400;b+=20){t.fillStyle='hsl(120 45% '+(38+Math.random()*30)+'%)';t.fillRect(a,b,20,20)}
      let n=0;const draw=()=>{if(moves)n+=9;for(let a=-400;a<w;a+=400)for(let b=-400;b<h;b+=400)x.drawImage(tile,a+n%400,b+n*.6%400)
        if(button){x.fillStyle='#e000e0';x.fillRect(60,120,330,70);x.fillStyle='#fff';x.font='700 34px Segoe UI';x.fillText('BE THE COACH',90,167)}}
      const timer=setInterval(draw,33);draw();const s=c.captureStream(30),[track]=s.getVideoTracks()
      const settings=track.getSettings.bind(track);track.getSettings=()=>({...settings(),displaySurface:'monitor'})
      const stop=track.stop.bind(track);track.stop=()=>{clearInterval(timer);stop()};return s}
    return true})()`)
  await click('Screen · Off')
  await click('Generated')
  await delay(700)
  await run("document.querySelector('[data-scene=mix]').click();0")
  await delay(3500)
  assert(
    gone(await look()),
    'Filled while nothing stands at the edge: ' + JSON.stringify(await look()),
  )

  await run('button=true;0')
  const began = Date.now()
  await until(({ count }) => count > 0, 8, 'The button never came into view')
  const seen = await until(whole, 3, 'The button is cut')
  console.log(
    `Button in view after ${((Date.now() - began) / 1000).toFixed(1)} s`,
    JSON.stringify(seen),
  )
  assert(seen.band < 48, 'No larger bands than needed')
  assert(/shows something at the edge/.test(await run('document.body.innerText')))
  await run('button=false;0')
  await delay(3000)
  assert((await look()).band > 10, 'Does not close at once')

  await run('button=true;0')
  await click('Keep it filled')
  await delay(3000)
  assert.equal((await look()).band, 0, 'The choice of the person counts')
  await slide(100)
  await until((now) => whole(now) && now.band > 40, 3, 'All of the screen')
  await slide(50)
  await delay(400)
  const half = await look()
  assert(half.band > 15 && half.band < 35, 'Half way: ' + half.band)
  await run(
    `document.querySelector('#screenSides').closest('.cameraZoom').querySelector('button').click();0`,
  )
  await until(whole, 6, 'Automatic again')
  await click('Show whole screen')
  await until((now) => whole(now) && now.band > 40, 3, 'Show whole screen')
  await click('Fill the picture')
  await until(whole, 6, 'Filled again, with the button')
  const cost = await run('spent/looks')
  console.log('Reading one strip takes', cost.toFixed(2), 'ms, five a second')
  assert(cost < 12)
  console.log('Edges passed')
})
