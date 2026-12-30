// Feed the Windows PCM transport from a generated signal without opening a device.
// Verify signal level, attenuation and helper shutdown through the full Settings UI.
const assert = require('node:assert/strict')
const processes = require('node:child_process')
const spawn = processes.spawn
let active = 0,
  signal = 'sine=frequency=440:sample_rate=48000'
processes.spawn = (executable, args, options) => {
  if (!executable.endsWith('wasapi.exe')) return spawn(executable, args, options)
  const child = spawn(
    require('ffmpeg-static'),
    [
      '-nostdin',
      '-v',
      'error',
      '-re',
      ...(signal ? ['-f', 'lavfi', '-i', signal] : ['-i', process.env.SPEECH_WAV]),
      '-ar',
      '48000',
      '-ac',
      '2',
      '-f',
      'f32le',
      'pipe:1',
    ],
    options,
  )
  active++
  child.once('close', () => active--)
  return child
}
const { start, run, click, delay } = require('./studio.cjs')('mic-pipeline')
start(async () => {
  await click('Settings')
  const toggle = (text) =>
    run(
      `[...document.querySelectorAll('.settings label')].find(l=>l.innerText.includes('${text}')).querySelector('input').click();true`,
    )
  await toggle('Native Windows mic')
  const read = async () => {
    await click('Test mic only')
    await delay(4000)
    const result = await run("document.querySelector('.settings').innerText")
    assert.equal(active, 0)
    const rms = result.match(/RMS (-?\d+) dBFS/)

    assert(rms, result.slice(0, 1200))
    return Number(rms[1])
  }
  const tone = await read()
  assert(tone > -30 && tone < -10)
  signal = 'anoisesrc=color=white:amplitude=0.1:sample_rate=48000:seed=42'
  const before = await read()
  await toggle('AI noise suppression')
  const after = await read()
  console.log('Tone, white noise and processed white noise RMS in dBFS', tone, before, after)
  assert(after < before - 3)
  if (process.env.SPEECH_WAV) {
    signal = null
    const cleaned = await read()
    await toggle('AI noise suppression')
    const original = await read()
    console.log('Original and processed speech RMS in dBFS', original, cleaned)
    assert(cleaned > -50 && cleaned > original - 10, 'Speech attenuated too much')
  }
})
