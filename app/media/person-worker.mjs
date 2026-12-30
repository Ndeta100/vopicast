// Finds the person in a small copy of the camera picture. Runs beside the window, so a slow moment
// here never holds up the stream. Nothing leaves this PC: the model and its program are in the app.
import * as ort from 'onnxruntime-web/wasm'

const W = 256
const H = 256
let session, sheet, steady, before
const input = new Float32Array(3 * W * H)

async function find(picture, turn) {
  if (turn !== before) steady = null
  before = turn
  sheet ??= new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })
  sheet.drawImage(picture, 0, 0, W, H)
  picture.close()
  const { data } = sheet.getImageData(0, 0, W, H)
  for (let i = 0, n = W * H; i < n; i++)
    for (let c = 0; c < 3; c++) input[c * n + i] = data[i * 4 + c] / 255
  const tensor = new ort.Tensor('float32', input, [1, 3, H, W])
  const [found] = Object.values(await session.run({ [session.inputNames[0]]: tensor }))
  const mask = new Uint8Array(W * H)
  steady ??= Float32Array.from(found.data)
  for (let i = 0; i < mask.length; i++) {
    // Small changes are noise at the edge of the hair. Large ones are movement.
    const change = found.data[i] - steady[i]
    steady[i] += change * (Math.abs(change) > 0.3 ? 0.95 : 0.5)
    mask[i] = steady[i] * 255
  }
  // Whether anyone is in the picture at all. The person hears about it if not.
  let sure = 0
  for (const value of mask) if (value > 216) sure++
  return { mask, share: sure / mask.length }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.model) {
      ort.env.wasm.numThreads = 1
      ort.env.wasm.wasmBinary = data.wasm
      session = await ort.InferenceSession.create(new Uint8Array(data.model), {
        executionProviders: ['wasm'],
      })
      return self.postMessage({ ready: true })
    }
    const began = performance.now()
    const { mask, share } = await find(data.picture, data.turn)
    const { turn, part } = data
    self.postMessage({ mask, share, turn, part, took: performance.now() - began }, [mask.buffer])
  } catch (error) {
    self.postMessage({ error: String(error?.message || error) })
  }
}
