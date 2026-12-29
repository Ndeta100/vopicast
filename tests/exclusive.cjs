// Records a game that takes the whole screen for itself, shared as a window and as a screen.
const assert = require('node:assert/strict')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { desktopCapturer } = require('electron')
const { start, run, click, waitFor, delay, decode, tmp } = require('./studio.cjs')('exclusive')
const whole = process.env.EXCLUSIVE_SOURCE === 'screen'
// Some people start the game first and share afterwards.
const gameFirst = process.env.EXCLUSIVE_FIRST === '1'
const NAME = 'Vopicast exclusive test'

start(async () => {
  const script = path.join(__dirname, 'exclusive-game.ps1')
  const game = spawn('powershell.exe', [
    ...['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script],
    ...(gameFirst ? ['-WindowedMs', '1500'] : ['-WindowedMs', '9000']),
    ...['-FullscreenMs', gameFirst ? '18000' : '11000'],
  ])
  let said = ''
  game.stdout.on('data', (data) => (said += data))
  game.stderr.on('data', (data) => console.error(data.toString()))
  for (let i = 0; i < 40; i++) {
    const open = await desktopCapturer.getSources({ types: ['window'] })
    if (open.some((source) => source.name === NAME)) break
    await delay(200)
  }
  const [display] = await desktopCapturer.getSources({ types: ['screen'] })
  const takeover = async () => {
    for (let i = 0; i < 60 && !said.includes('exclusive 1'); i++) await delay(200)
    console.log(said.trim().split('\n').at(-1))
    assert.match(said, /exclusive 1/, 'The game never had the screen to itself')
  }
  if (gameFirst) await takeover()
  await click('Screen · Off')
  await delay(700)
  await click(whole ? display.name : NAME)
  await delay(800)
  await click('Gameplay')
  if (!gameFirst) await takeover()
  await delay(800)
  await click('Record')
  await waitFor('Recording')
  await delay(5000)
  await click('■ Stop recording')
  await waitFor('Preview')
  const raw = ['-vf', 'fps=20,scale=1:1:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo']
  const pixels = await decode(path.join(tmp, 'sample.mp4'), ...raw)
  let lit = 0,
    changes = 0,
    last
  for (let i = 0; i < pixels.length; i += 3) {
    const rgb = [...pixels.subarray(i, i + 3)]
    if (Math.max(...rgb) > 40) lit++
    const main = rgb.indexOf(Math.max(...rgb))
    if (last !== undefined && main !== last) changes++
    last = main
  }
  const share = lit / (pixels.length / 3)
  console.log(
    whole ? 'Whole screen' : 'Window',
    Math.round(share * 100) + '% lit,',
    changes,
    'changes',
  )
  console.log('Message', await run(`document.querySelector('.toast')?.innerText||'none'`))
  // The colour changes every 0.4 s, so about twelve times in five seconds.
  assert(share > 0.95 && changes >= 9, 'The game was black or frozen')
})
