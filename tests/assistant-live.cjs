// While live, the assistant must ask before it ends the stream, and respect both answers.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow, safeStorage } = require('electron')
const { start, run, state, click, waitFor, delay, receive, goLive, tmp } =
  require('./studio.cjs')('assistant-live')
const ADDRESS = 'rtmp://127.0.0.1:19485/live'

start(async () => {
  const createSafe = require('../desktop/accounts/safe.cjs')
  const file = path.join(app.getPath('userData'), 'assistant.bin')
  await createSafe(file, safeStorage).write({ provider: 'openai', key: 'sk-test' })
  const results = []
  require('../build/assistant.cjs').createConversation = () => ({
    async ask(text, act) {
      results.push(await act('control_output', { action: 'end_stream' }))
      return results.at(-1).ok ? 'Your stream has ended.' : 'Okay, you are still live.'
    },
  })
  await BrowserWindow.getAllWindows()[0].webContents.reload()
  await delay(2000)
  receive(ADDRESS + '/test', 'live.flv')
  await goLive(ADDRESS)
  await waitFor('Sending')
  await click('Assistant')
  const ask = async () => {
    await run(
      `{const el=document.querySelector('[aria-label="Ask the assistant"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Stop the stream');el.dispatchEvent(new Event('input',{bubbles:true}));0}`,
    )
    await click('Send')
    await delay(300)
    assert.match(await run(`document.querySelector('.question').innerText`), /End your stream now/)
  }
  await ask()
  const picture = await BrowserWindow.getAllWindows()[0].webContents.capturePage()
  fs.writeFileSync(path.join(tmp, 'question.png'), picture.toPNG())
  await click('No')
  await delay(500)
  assert.equal(await state(), 'Sending')
  await ask()
  await click('Yes')
  await waitFor('Preview')
  assert.deepEqual(
    results.map((result) => result.ok),
    [false, true],
  )
  console.log('Asked before ending the stream', tmp)
})
