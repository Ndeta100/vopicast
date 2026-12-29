// Logo, music, chat, alerts and the assistant, checked in the window and in a finished recording.
const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const http = require('node:http')
const path = require('node:path')
const fs = require('node:fs')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('extras')

// Answers as the company would, with a fixed list of replies.
const replies = []
const asked = []
const service = http.createServer((req, res) => {
  let body = ''
  req.on('data', (data) => (body += data))
  req.on('end', () => {
    if (body) asked.push(JSON.parse(body))
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(req.method === 'GET' ? { id: 'model' } : replies.shift()))
  })
})
const reply = (stop_reason, block) =>
  replies.push({ type: 'message', role: 'assistant', stop_reason, content: [block] })
const wants = (name, input) => reply('tool_use', { type: 'tool_use', id: name, name, input })
const says = (text) => reply('end_turn', { type: 'text', text })

const type = (label, value) =>
  run(
    `{const el=document.querySelector('[aria-label=${JSON.stringify(label)}]');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
  )
const text = (selector) => run(`document.querySelector(${JSON.stringify(selector)}).innerText`)
async function until(what, check) {
  for (let i = 0; i < 50; i++) {
    if (await check()) return
    await delay(150)
  }
  throw Error('Timed out waiting for ' + what)
}
async function ask(question, done) {
  await type('Ask the assistant', question)
  await click('Send')
  await until('the answer ' + done, async () => (await text('#panel-assistant')).includes(done))
}

const RATE = 48000
// Measured in short pieces, because the tone changes phase where the clip starts again.
const strength = (samples, from, to, pitch) => {
  const piece = RATE / 20
  const levels = []
  for (
    let at = Math.round(from * RATE);
    at + piece <= Math.min(samples.length, to * RATE);
    at += piece
  ) {
    let a = 0,
      b = 0
    for (let i = at; i < at + piece; i++) {
      a += samples[i] * Math.cos((2 * Math.PI * pitch * i) / RATE)
      b += samples[i] * Math.sin((2 * Math.PI * pitch * i) / RATE)
    }
    levels.push((2 * Math.hypot(a, b)) / piece)
  }
  return levels.reduce((sum, level) => sum + level, 0) / levels.length
}

start(async () => {
  await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve))
  const assistant = require('../build/assistant.cjs')
  const { createConversation } = assistant
  const baseURL = 'http://127.0.0.1:' + service.address().port
  assistant.createConversation = (id, key) => createConversation(id, key, { baseURL })

  await run(`{
    window.WebSocket=class{readyState=1;constructor(){window.chat=this;setTimeout(()=>this.onopen())}
      send(){} close(){this.readyState=3;this.onclose?.()} say(line){this.onmessage({data:line+'\\r\\n'})}}
    window.pick=(label,file)=>{const box=new DataTransfer();box.items.add(file);
      const el=document.querySelector('[aria-label="'+label+'"]');el.files=box.files;el.dispatchEvent(new Event('change',{bubbles:true}))};0}`)
  // A pure magenta logo and a 440 Hz song are easy to find in the recording.
  await run(`new Promise(done=>{const c=document.createElement('canvas');c.width=c.height=1600;const g=c.getContext('2d');
    g.fillStyle='#ff00ff';g.fillRect(0,0,1600,1600);c.toBlob(b=>{pick('Choose logo',new File([b],'logo.png',{type:'image/png'}));done(1)})})`)
  await run(`{const n=48000*2,d=new DataView(new ArrayBuffer(44+n*2)),s=(at,t)=>[...t].forEach((c,i)=>d.setUint8(at+i,c.charCodeAt(0)));
    s(0,'RIFF');d.setUint32(4,36+n*2,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);
    d.setUint32(24,48000,true);d.setUint32(28,96000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,n*2,true);
    for(let i=0;i<n;i++)d.setInt16(44+i*2,Math.sin(2*Math.PI*440*i/48000)*9000,true);
    pick('Choose music',new File([d],'My song.wav',{type:'audio/wav'}));0}`)
  await until('the logo', () => run(`!!document.querySelector('[aria-label="Logo · On"]')`))
  await until('the song', () => run(`!!document.querySelector('[aria-label="Music · On"]')`))
  assert.match(await text('#panel-controls'), /My song/)

  // The files must survive a restart of the window.
  await delay(500)
  await run('localStorage.length')
  console.log('Logo and music chosen')

  await click('Assistant')
  await click('Use an API key instead')
  await type('Claude key', 'sk-ant-test-key-that-is-long-enough')
  await click('Connect')
  await until('the assistant', () =>
    run(`!!document.querySelector('[aria-label="Ask the assistant"]')`),
  )
  const stored = fs.readFileSync(path.join(tmp, 'assistant.bin'))
  assert(!stored.includes('sk-ant-test'), 'The key must be encrypted on disk')
  wants('change_setting', { setting: 'opening_title', value: 'Game night' })
  says('Your title is now Game night.')
  await ask('call it game night', 'is now Game night')
  const saved = JSON.parse(await run(`localStorage.getItem('camera')`))
  assert.equal(saved.title, 'Game night')
  assert.match(asked[1].messages[2].content[0].content, /Changed to Game night/)
  wants('set_source', { source: 'camera', on: true })
  says('Your camera is on.')
  await ask('camera on', 'camera is on.')
  assert(await run(`!!document.querySelector('[aria-label="Camera · On"]')`))
  console.log('Assistant changed the title and turned on the camera')
  wants('save_scene', {
    ...{ name: 'Interview', replaces: '', background: 'Ember' },
    pieces: [
      { kind: 'camera', x: 3, y: 5, w: 60, h: 90, shape: 'Rounded', text: '', color: '#ffffff' },
      { kind: 'chat', x: 66, y: 5, w: 31, h: 90, shape: 'Rounded', text: '', color: '#ffffff' },
    ],
  })
  says('Your Interview scene is ready.')
  await ask('me big on the left and chat on the right', 'scene is ready')
  assert.equal(
    await run("document.querySelector('.scenes [aria-pressed=true]').getAttribute('aria-label')"),
    'Interview',
  )
  console.log('Assistant made a scene')

  await click('Chat')
  await type('Twitch channel', 'https://twitch.tv/Vopicast')
  await click('Show chat')
  await run(`chat.say('@room-id=1 :tmi.twitch.tv ROOMSTATE #vopicast');0`)
  await run(`document.querySelector('#panel-chat label input').click();0`)
  await click('Starting soon')
  await click('Record')
  await waitFor('Recording')
  await run(
    `chat.say('@id=1;display-name=Ann;color=#00FF00 :ann!a@a PRIVMSG #vopicast :Hello from chat');0`,
  )
  await delay(400)
  assert.match(await text('#panel-chat'), /Ann Hello from chat/)
  await delay(2600)
  await click('Just chatting')
  await delay(3000)
  await run(
    `chat.say('@display-name=Ann;login=ann;msg-id=sub :tmi.twitch.tv USERNOTICE #vopicast');0`,
  )
  await run(`chat.say('@target-msg-id=1 :tmi.twitch.tv CLEARMSG #vopicast :Hello from chat');0`)
  await delay(1500)
  assert.doesNotMatch(await text('#panel-chat'), /Hello from chat/)
  assert.match(await text('#panel-chat'), /Ann just subscribed/)
  await delay(1000)
  await click('■ Stop recording')
  await waitFor('Preview')

  const file = path.join(tmp, 'sample.mp4')
  const raw = await decode(file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le')
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2)
  const length = samples.length / RATE
  const during = strength(samples, 1, 2.5, 440)
  const after = strength(samples, length - 2.5, length - 0.2, 440)
  console.log(
    'Seconds',
    length.toFixed(1),
    'music',
    during.toFixed(4),
    'after the scene',
    after.toFixed(4),
  )
  assert(during > 0.1, 'Music is missing from the opening screen')
  assert(after < during / 50, 'Music kept playing after the scene changed')

  const [W, H] = [320, 180]
  const frames = await decode(
    file,
    '-an',
    '-vf',
    `fps=2,scale=${W}:${H}`,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
  )
  const size = W * H * 3
  const count = Math.floor(frames.length / size)
  const pixel = (frame, x, y) => [0, 1, 2].map((i) => frames[frame * size + (y * W + x) * 3 + i])
  for (const frame of [1, count - 2]) {
    const [r, g, b] = pixel(frame, 300, 20)
    assert(r > 200 && g < 70 && b > 200, `Logo missing in frame ${frame}: ${[r, g, b]}`)
  }
  // The name is pure green, and sits only in the chat corner.
  const green = (frame) => {
    let n = 0
    for (let y = 100; y < H; y++)
      for (let x = 215; x < W; x++) {
        const [r, g, b] = pixel(frame, x, y)
        if (g > 120 && g > r + 50 && g > b + 50) n++
      }
    return n
  }
  const early = Math.max(...[3, 4, 5].map(green))
  console.log('Chat pixels', early)
  assert(early > 5, 'Chat is missing from the recording')
  const card = pixel(count - 2, 160, 12)
  assert(Math.max(...card) < 70, 'Alert is missing from the recording: ' + card)

  await BrowserWindow.getAllWindows()[0].webContents.reload()
  await delay(2500)
  assert(await run(`!!document.querySelector('[aria-label="Logo · On"]')`), 'Logo was forgotten')
  assert(await run(`!!document.querySelector('[aria-label="Music · On"]')`), 'Music was forgotten')
  assert.match(await text('.songs'), /My song/)
  assert(await run(`!!document.querySelector('[aria-label="Ask the assistant"]')`))
  service.close()
  console.log('Extras passed')
})
