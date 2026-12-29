// The assistant's conversation: live text, a card for each action, state, scrolling and what it costs.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { app, shell, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
app.commandLine.appendSwitch('disable-features', 'MediaFoundationD3D11VideoCapture')
const { start, run, click, delay, tmp } = require('./studio.cjs')('talk', 80000)
const standIn = require('./openai-stand-in.cjs')
const panel = () => run(`document.querySelector('#panel-assistant').innerText`)
async function until(what, check) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return
    await delay(100)
  }
  throw Error('Timed out waiting for ' + what + '\n' + (await panel()))
}
async function shot(name) {
  const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, name + '.png'), image.toPNG())
}
const type = (value) =>
  run(
    `{const el=document.querySelector('[aria-label="Ask the assistant"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
  )

start(async () => {
  console.log(tmp)
  const openai = await standIn()
  const service = require('../build/assistant.cjs')
  const { signIn, createSession, createConversation } = service
  service.signIn = (options) => signIn({ ...options, auth: openai.url })
  service.createSession = (account, options) =>
    createSession(account, { ...options, auth: openai.url })
  service.createConversation = (id, key) => createConversation(id, key, { baseURL: openai.url })
  shell.openExternal = async (url) => url.includes('/authorize') && openai.browser()(url)
  const { answer, call, say } = openai

  await click('Assistant')
  await click('Continue with ChatGPT')
  await until('the notice', async () => (await panel()).includes('using your ChatGPT plan'))
  await click('Got it')
  await until('ideas', async () => (await panel()).includes('What should we set up?'))
  assert.match(await panel(), /Not live[\s\S]*Starting soon/)
  await shot('empty')

  // Several actions: each gets a card, one of them fails, and the answer appears while it is written.
  openai.pace = 45
  openai.replies = [
    answer(
      say('Setting that up now.'),
      call('set_source', { source: 'camera', on: true }),
      call('set_source', { source: 'microphone', on: true }),
      call('save_scene', {
        name: 'Interview',
        replaces: '',
        background: 'Iris',
        pieces: [
          { kind: 'camera', x: 3, y: 5, w: 60, h: 90, shape: 'Rounded', text: '', color: '' },
          { kind: 'chat', x: 66, y: 5, w: 31, h: 90, shape: 'Rounded', text: '', color: '' },
        ],
      }),
      call('set_volume', { channel: 'microphone', level: 80 }),
      call('change_setting', { setting: 'opening_title', value: 'Friday football' }),
      call('change_scene', { scene: 'screen_only', name: '' }),
    ),
    answer(
      say(
        'Your camera and mic are on, and Interview is showing with you on the left and chat on the right. Screen only needs a screen first, so press Screen under Sources when you want it.',
      ),
    ),
  ]
  await type('Set me up for an interview with chat beside me')
  await click('Send')
  await until('the first words', async () => (await panel()).includes('Your camera'))
  assert(!(await panel()).includes('when you want it.'), 'Text should appear while it is written')
  await shot('writing')
  await until('the whole answer', async () => (await panel()).includes('when you want it.'))
  await delay(700)
  await shot('cards')
  await run(`document.documentElement.dataset.appearance='day';0`)
  await delay(300)
  await shot('cards-day')
  await run(`document.documentElement.dataset.appearance='night';0`)
  const states = await run(
    `[...document.querySelectorAll('.action')].map((el)=>el.dataset.state+' '+el.innerText.replaceAll('\\n',' | '))`,
  )
  console.log(states.join('\n'))
  assert.equal(states.length, 6)
  assert.equal(states.filter((text) => text.startsWith('done')).length, 5)
  assert.match(states[5], /^failed .*needs the screen on/)
  assert(
    await run(`[...document.querySelectorAll('.action canvas')].every(c=>c.matches('.drawn'))`),
  )
  const order = await run(
    `[...document.querySelectorAll('[aria-label=Conversation]>li')].map(li=>li.className).join()`,
  )
  assert.match(order, /^me,assistant,(action,){6}assistant$/)

  // Writing a long answer must not redraw the studio around it, and must glide instead of jump.
  await run(`{
    window.elsewhere = 0
    new MutationObserver((l) => (elsewhere += l.length)).observe(document.querySelector('article'), { subtree: true, childList: true, attributes: true, characterData: true })
    window.tops = []
    window.late = []
    const list = document.querySelector('[aria-label=Conversation]')
    let before = performance.now()
    const step = (now) => { tops.push(list.scrollTop); late.push(now - before); before = now; window.measuring = requestAnimationFrame(step) }
    window.measuring = requestAnimationFrame(step); 0 }`)
  const long = Array.from({ length: 12 }, (_, i) => `Step ${i + 1}: this is one more line of help that is long enough to wrap.`).join('\n') // prettier-ignore
  openai.pace = 12
  openai.replies = [answer(say(long))]
  await type('Explain everything')
  await click('Send')
  await until('the long answer', async () => (await panel()).includes('Step 12: this is one more line of help that is long enough to wrap.')) // prettier-ignore
  await delay(800)
  const seen = await run(
    `(cancelAnimationFrame(measuring), { elsewhere, tops, late: late.slice(1).sort((a,b)=>a-b), end: (l=>l.scrollHeight-l.scrollTop-l.clientHeight)(document.querySelector('[aria-label=Conversation]')) })`,
  )
  const steps = seen.tops.slice(1).map((top, i) => Math.abs(top - seen.tops[i]))
  console.log(
    `frames ${steps.length}, moved in ${steps.filter(Boolean).length}, biggest step ${Math.max(...steps).toFixed(1)}px, middle frame ${seen.late[seen.late.length >> 1].toFixed(1)}ms, slowest ${seen.late.at(-1).toFixed(1)}ms, changes outside ${seen.elsewhere}`,
  )
  assert(Math.max(...steps) < 30, 'The list should glide, not jump')
  assert(seen.end < 3, 'The newest line should be in view')
  assert.equal(seen.elsewhere, 0, 'The studio must not redraw while text arrives')
  await shot('long')

  // Reading earlier lines is left alone, with a way back.
  await run(`document.querySelector('[aria-label=Conversation]').scrollTop=0;0`)
  await delay(200)
  openai.replies = [answer(say('One more.'))]
  await type('And now?')
  await click('Send')
  await until('the way back', () => run(`!!document.querySelector('.latest')`))
  assert.equal(await run(`document.querySelector('[aria-label=Conversation]').scrollTop`), 0)
  await click('Go to the newest')
  await delay(500)
  assert(!(await run(`!!document.querySelector('.latest')`)))

  // Stopping keeps what was written.
  openai.pace = 80
  openai.replies = [answer(say(long))]
  await type('Again')
  await click('Send')
  await delay(900)
  await click('Stop answering')
  await until('stopped', async () => (await panel()).includes('Stopped.'))

  await type('Line one\nLine two\nLine three')
  const tall = await run(`document.querySelector('.composer textarea').offsetHeight`)
  assert(tall > 60, 'The box should grow with the text')
  await run(`document.querySelector('#assistantMenu').showPopover();0`)
  await delay(300)
  await shot('menu')
  await click('New conversation')
  await until('a fresh start', async () => (await panel()).includes('What should we set up?'))
  openai.close()
  console.log('Talk passed')
})
