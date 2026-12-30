// A slow upload must lower the quality and keep the stream alive.
const assert = require('node:assert/strict')
const net = require('node:net')
const { start, run, click, goLive, receive, state, waitFor, delay, tmp } = require('./studio.cjs')(
  'congestion',
  90000,
)
let allowance = Infinity
const proxy = net.createServer({ highWaterMark: 16384 }, (from) => {
  const to = net.connect(19482, '127.0.0.1')
  to.pipe(from)
  from.on('error', () => {})
  to.on('error', () => {})
  from.on('data', (data) => {
    to.write(data)
    if (allowance === Infinity) return
    from.pause()
    setTimeout(() => from.resume(), (data.length * 8) / allowance)
  })
  from.on('close', () => to.end())
})
start(async () => {
  console.log(tmp)
  await new Promise((resolve) => proxy.listen(19481, '127.0.0.1', resolve))
  receive('rtmp://127.0.0.1:19482/live/test', 'slow.flv')
  // Soft moving detail uses the full bitrate but can still be compressed further.
  await run(`{
    const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d')
    const n=document.createElement('canvas');n.width=480;n.height=270;const y=n.getContext('2d'),p=y.createImageData(480,270)
    for(let i=0;i<p.data.length;i++)p.data[i]=i%4===3?255:Math.random()*255
    y.putImageData(p,0,0)
    let i=0;setInterval(()=>{i++;x.drawImage(n,-(i*4%600),-(i*2%400),1930,1130)},33)
    navigator.mediaDevices.getUserMedia=async()=>c.captureStream(30);0
  }`)
  await click('Camera · Off')
  await goLive('rtmp://127.0.0.1:19481/live')
  await waitFor('Sending')
  await delay(5000)
  const rate = async () =>
    Number(
      (await run("document.querySelector('footer small').innerText")).match(/([\d.]+) Mbps/)?.[1],
    )
  // The encoder takes some seconds to reach its full rate.
  for (let i = 0; i < 15 && !((await rate()) > 4); i++) await delay(1000)
  const before = await rate()
  allowance = 2500 // kilobits per second, equal to bits per millisecond
  const seen = new Set()
  let lowest = Infinity
  for (let i = 0; i < 28; i++) {
    await delay(1000)
    assert((await state()).includes('Sending'), 'Stream stopped: ' + (await state()))
    lowest = Math.min(lowest, (await rate()) || Infinity)
    seen.add(await run("document.querySelector('footer').className"))
  }
  console.log({ before, lowest, seen: [...seen] })
  assert(before > 4, 'Fixture did not use the full bitrate')
  assert(lowest < 2.5, 'Bitrate did not adapt')
  assert(seen.has('eased') || seen.has('slow') || seen.has('bad'), 'No warning shown')
})
