// Goes live with a microphone that hears the stream again three seconds later, like speakers
// playing the stream page. The mic has to go quiet by itself, and must not without an echo.
const assert = require('node:assert/strict')
const { BrowserWindow } = require('electron')
const { start, run, click, waitFor, delay, receive, goLive } = require('./studio.cjs')(
  'echo',
  140000,
)
const ADDRESS = 'rtmp://127.0.0.1:19488/live'
const toast = () => run(`document.querySelector('.toast')?.innerText||''`)

start(async () => {
  // Nothing in this test should be heard in the room.
  BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true)
  await run(`{
    const make=AudioContext.prototype.createMediaStreamDestination
    let program;const a=new AudioContext({sampleRate:48000}),mic=make.call(a),back=a.createGain(),wait=a.createDelay(10)
    AudioContext.prototype.createMediaStreamDestination=function(){const d=make.call(this);program??=d.stream;return d}
    const o=a.createOscillator(),voice=a.createGain();o.type='sawtooth';o.frequency.value=180;voice.gain.value=0;const mouth=a.createBiquadFilter();mouth.type='bandpass';mouth.Q.value=2;o.connect(mouth).connect(voice).connect(mic);o.start()
    const talk=()=>{voice.gain.setTargetAtTime(Math.random()<.3?0:.2+Math.random()*.8,a.currentTime,.01);mouth.frequency.value=250*2**(Math.random()*4);o.frequency.value=110+Math.random()*120;setTimeout(talk,60+Math.random()*350)};talk()
    wait.delayTime.value=3;back.gain.value=0;wait.connect(back).connect(mic)
    window.echo=level=>{if(!window.linked){a.createMediaStreamSource(program).connect(wait);window.linked=true}back.gain.value=level}
    const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');setInterval(()=>{x.fillStyle='#357';x.fillRect(0,0,640,360)},33)
    navigator.mediaDevices.getUserMedia=async q=>{if(q.video)return c.captureStream();window.asked=q.audio;return mic.stream};0
  }`)
  await click('Mic · Off')
  assert.deepEqual(await run('window.asked.echoCancellation'), { ideal: 'all' })
  // Title cards silence the mic, so use a scene where it is on.
  await click('Camera · Off')
  await delay(1000)
  await click('Just chatting')
  receive(ADDRESS + '/test', 'live.flv')
  await goLive(ADDRESS)
  await waitFor('Sending')
  await delay(20000)
  assert(!(await toast()).includes('muted'), 'Muted without an echo')
  const muted = () => run(`!!document.querySelector('[aria-label="Unmute Microphone"]')`)
  async function until(words, limit) {
    const began = Date.now()
    while (!(await toast()).includes(words)) {
      assert(Date.now() - began < limit, 'Never said: ' + words)
      await delay(200)
    }
    return ((Date.now() - began) / 1000).toFixed(1) + ' s'
  }
  await run('echo(1);0')
  console.log('Paused after', await until('back in 15 seconds', 25000))
  assert(await muted())
  // Nobody has to notice: it comes back alone. The page is still loud, so it then stays off.
  console.log('Back after', await until('Your mic is back on', 17000))
  assert(!(await muted()))
  console.log('Off for good after', await until('stays off', 25000))
  await delay(17000)
  assert(await muted(), 'A returning echo must stay off')
  await run('echo(0);0')
  await click('Turn mic back on')
  await delay(1500)
  assert.equal(await toast(), '')
  assert(!(await muted()))
  await click('■ End stream')
  await waitFor('Preview')
  console.log('Echo passed')
})
