import test from 'node:test'
import assert from 'node:assert/strict'
import { advise, chooseQuality, voiceAdvice } from '../app/studio/advice.mjs'
import { restore, defaults } from '../app/studio/options.mjs'
import graphics from '../desktop/graphics.cjs'
import hardware from '../desktop/output/hardware.cjs'
import readiness from '../desktop/readiness.cjs'
import broadcaster from '../desktop/output/broadcaster.cjs'

const GB = 1024 ** 3
const t500 = {
  index: 0,
  name: 'NVIDIA T500',
  maker: 'NVIDIA',
  luid: '0,1',
  without: true,
  probe: null,
}
const iris = {
  index: 1,
  name: 'Intel(R) Iris(R) Xe Graphics',
  maker: 'Intel',
  luid: '0,2',
  probe: { height: 1080, fps: 60, speed: 180, encoder: 'Intel Quick Sync' },
}
const system = (cards, more) => ({
  cards,
  cores: 8,
  busy: 0.1,
  battery: false,
  memory: { free: 30 * GB, total: 48 * GB },
  disk: 400 * GB,
  encoders: [],
  ...more,
})
const fast = { '720p30': 400, '1080p30': 220, '1080p60': 200 }
const none = { '720p30': null, '1080p30': null, '1080p60': null }
const about = (result, id) => result.rows.find((row) => row.id === id)

test('A laptop whose NVIDIA chip cannot encode moves to its Intel chip', () => {
  assert.equal(graphics.choose([t500, iris]).name, iris.name)
  assert.equal(
    graphics.choose([
      { ...iris, index: 0 },
      { ...t500, index: 1 },
    ]),
    null,
  )
  assert.equal(graphics.choose([t500]), null)
  const before = advise({
    system: system([{ ...t500, used: true }, iris]),
    window: none,
    wanted: '1080p60',
  })
  assert.match(about(before, 'graphics').text, /Iris.*can/)
  assert.equal(before.quality, '720p30')
  const after = advise({ system: system([t500, { ...iris, used: true }]), window: fast })
  assert.equal(about(after, 'graphics').state, 'good')
  assert.match(about(after, 'graphics').text, /Iris/)
  assert.equal(after.quality, '1080p60')
})
test('NVIDIA problems are told apart: an old driver, and a card without an encoder', () => {
  const { reasonFor } = hardware
  const old = 'Driver does not support the required nvenc API version. Required: 12.1 Found: 11.1'
  assert.equal(reasonFor('h264_nvenc', old), 'driver')
  assert.equal(reasonFor('h264_nvenc', 'OpenEncodeSessionEx failed: unsupported device'), 'none')
  assert.equal(reasonFor('h264_nvenc', 'Cannot load nvcuda.dll'), 'missing')
  assert.equal(reasonFor('h264_qsv', 'Error creating a MFX session: -9.'), 'missing')
  const rtx = {
    index: 0,
    name: 'NVIDIA GeForce RTX 3060',
    maker: 'NVIDIA',
    used: true,
    probe: null,
  }
  const encoders = [{ codec: 'h264_nvenc', ok: false, reason: 'driver' }]
  const driver = advise({ system: system([rtx], { encoders }), window: none })
  assert.match(about(driver, 'graphics').text, /driver is too old/)
  assert.equal(driver.state, 'bad')
  const alone = advise({ system: system([{ ...t500, used: true }]), window: none })
  assert.match(about(alone, 'graphics').text, /has no video encoder.*BIOS/)
  for (const name of ['NVIDIA T500', 'NVIDIA GeForce MX450', 'NVIDIA GeForce GT 1030'])
    assert(hardware.WITHOUT_ENCODER.test(name), name)
  for (const name of [
    'GeForce GTX 1050',
    'GeForce RTX 4070',
    'NVIDIA T600',
    'Quadro P5000',
    'NVIDIA RTX 500 Ada',
  ])
    assert(!hardware.WITHOUT_ENCODER.test(name), name)
})
test('Encoders are tried in a sensible order on every kind of PC', () => {
  const first = (...names) => hardware.candidates('auto', names)[0]
  assert.equal(first('NVIDIA GeForce RTX 3060'), 'h264_nvenc')
  assert.equal(first('NVIDIA T500', 'Intel(R) Iris(R) Xe Graphics'), 'h264_qsv')
  assert.equal(
    first('Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 3050 Laptop GPU').startsWith('h264_'),
    true,
  )
  assert.equal(first('AMD Radeon RX 7800 XT'), 'h264_amf')
  assert.equal(first('Qualcomm Adreno'), 'h264_mf')
  // Without a likely encoder of its own, Windows is asked before the makers' libraries.
  assert.equal(first('NVIDIA T500'), 'h264_mf')
  assert.equal(new Set(hardware.candidates('auto', [])).size, 4)
})
test('Intel and the Windows route get the pixel format they accept', () => {
  const format = (codec) => {
    const words = hardware.flags(codec, '1080p30')
    return words[words.indexOf('-pix_fmt') + 1]
  }
  assert.deepEqual(['h264_qsv', 'h264_mf', 'libx264'].map(format), ['nv12', 'nv12', 'yuv420p'])
})
test('Quality follows speed, upload and the processor', () => {
  assert.equal(chooseQuality({ window: { ...fast, '1080p60': 90 } }), '1080p30')
  assert.equal(chooseQuality({ window: fast, upload: 9 }), '1080p30')
  assert.equal(chooseQuality({ window: fast, upload: 2 }), '720p30')
  assert.equal(chooseQuality({ window: fast, upload: 40 }), '1080p60')
  assert.equal(chooseQuality({ window: none, system: system([]) }), '720p30')
  const slow = advise({ window: fast, upload: 3, wanted: '1080p30' })
  assert.equal(about(slow, 'upload').state, 'bad')
  assert.deepEqual(slow.changes, { quality: '720p30' })
})
test('The microphone advice hears silence, noise, clipping and a good voice', () => {
  assert.equal(voiceAdvice({ noise: -90, speech: -88 }).state, 'bad')
  assert.deepEqual(voiceAdvice({ noise: -38, speech: -22 }).fix, { aiNoise: true, voice: true })
  assert.equal(voiceAdvice({ noise: -70, speech: -1 }).state, 'warn')
  assert.equal(voiceAdvice({ noise: -75, speech: -50 }).state, 'warn')
  assert.equal(voiceAdvice({ noise: -65, speech: -24 }).state, 'good')
})
test('Low disk space, memory, battery and a busy processor are mentioned', () => {
  const result = advise({
    system: system([], { disk: GB, battery: true, busy: 0.8, memory: { free: GB, total: 8 * GB } }),
    window: fast,
  })
  for (const id of ['disk', 'power', 'processor', 'memory'])
    assert.notEqual(about(result, id).state, 'good', id)
})
test('The answers of the broadcaster are read, and broken ones are not trusted', () => {
  const text =
    'card 0|0,84535|10de|32.0.15.6094|4096|0|NVIDIA T500\r\ncard 1|0,929|8086|31.0.101|128|1|Intel(R) Iris(R) Xe Graphics\r\ncards-ok\r\n'
  const cards = graphics.parseCards(text)
  assert.deepEqual(
    cards.map(({ maker, luid, screen }) => [maker, luid, screen]),
    [
      ['NVIDIA', '0,84535', false],
      ['Intel', '0,929', true],
    ],
  )
  assert.equal(graphics.parseCards('card 0|0,1|10de|1|1|1|X'), null)
  assert.equal(graphics.parseProbe('works 1080 60 149|AMDh264Encoder\r\n').speed, 149)
  assert.equal(graphics.parseProbe('none\r\n'), null)
})
test('Only what was on air is handed to the broadcaster, and nothing can slip into its lines', () => {
  const { instructions } = broadcaster
  const place = { screen: { x: 0, y: 0, w: 1, h: 1 }, camera: { x: 1, y: 0, w: -0.2, h: 0.3 } }
  const facts = {
    place,
    screen: true,
    camera: 'Cam',
    light: 0.5,
    look: { contrast: 1.1, colour: 0, warmth: -0.4, tint: 'x' },
    mic: { gain: 0.9, name: 'Mic (USB)' },
    sound: { gain: 0.5, all: false },
    duck: true,
  }
  const shared = { picture: ['window', '42'], program: 77 }
  assert.deepEqual(instructions(facts, shared), [
    'screen window 42',
    'place screen 0.000000 0.000000 1.000000 1.000000',
    'camera Cam',
    'place camera 1.000000 0.000000 -0.200000 0.300000 0.500 1.100 0.000 -0.400 0.000',
    'mic 0.900 Mic (USB)',
    'sound 0.300 77',
    'duck 1',
  ])
  // Muted, on a title card, or without a known program: that source stays closed.
  const quiet = instructions(
    { ...facts, screen: false, camera: '', mic: { gain: 0, name: 'Mic' }, duck: false },
    { ...shared, program: 0 },
  )
  assert(!quiet.some((line) => /^(mic|sound|camera|screen window)/.test(line)), quiet.join())
  const bad = instructions({ mic: { gain: 1, name: 'Mic\ngo' }, camera: 'x\rgo', place }, shared)
  assert(!bad.some((line) => /[\r\n]|^mic|^camera/.test(line)))
  // An unknown name must not turn into the Windows default.
  assert(!instructions({ mic: { gain: 1 } }, shared).some((line) => line.startsWith('mic')))
})
test('The upload test reports speed, and nothing when there is no answer', async () => {
  const ok = async () => {
    await new Promise((resolve) => setTimeout(resolve, 1100))
    return { ok: true, arrayBuffer: async () => {} }
  }
  const speed = await readiness.uploadSpeed(ok)
  assert(speed > 1 && speed < 3, String(speed))
  assert.equal(await readiness.uploadSpeed(() => Promise.reject(Error('offline'))), null)
})
test('Older settings get the protection, and a later choice against it stays', () => {
  const saved = { ...defaults, continuity: false, since: 4 }
  assert.equal(restore(saved).continuity, true)
  assert.equal(restore({ ...saved, since: 5 }).continuity, false)
})
