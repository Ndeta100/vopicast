import { micSettings, nativeName } from './devices.mjs'
import { load } from './program-sound.mjs'

const worklets = new WeakMap()
async function denoiser(ctx) {
  const { processor, wasm } = window.vopicastNoise
  if (!worklets.has(ctx)) {
    const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
    worklets.set(
      ctx,
      ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url)),
    )
  }
  await worklets.get(ctx)
  const wasmBinary = Uint8Array.from(atob(wasm), (c) => c.charCodeAt(0)).buffer
  if (!WebAssembly.validate(wasmBinary) || ctx.sampleRate !== 48000)
    throw Error('Unsupported audio format')
  return new AudioWorkletNode(ctx, '@sapphi-red/web-noise-suppressor/rnnoise', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
    processorOptions: { maxChannels: 1, wasmBinary },
  })
}

// Both the device test and the live mixer use this exact signal path.
export async function openMic(ctx, options, desktop, signal) {
  const native = options.nativeMic === true
  const ai = options.voice && options.aiNoise
  const cleanup = []
  let closed = false,
    output,
    raw,
    lost = false
  function stop() {
    if (closed) return
    closed = true
    signal?.removeEventListener('abort', stop)
    for (const fn of cleanup.reverse()) fn()
  }
  function ended() {
    lost = true
    const track = output?.getAudioTracks()[0]
    if (track && !closed) {
      track.stop()
      track.dispatchEvent(new Event('ended'))
    }
    stop()
  }
  const check = () => {
    if (closed || signal?.aborted || lost) throw new DOMException('Mic stopped', 'AbortError')
  }
  signal?.addEventListener('abort', stop)
  try {
    check()
    const filter = ai
      ? await denoiser(ctx).catch(() => {
          throw new DOMException('Noise processor failed', 'NoiseProcessorError')
        })
      : null
    if (filter) {
      filter.onprocessorerror = ended
      const dispose = () => {
        filter.port.postMessage('destroy')
        filter.disconnect()
      }
      if (closed) dispose()
      else cleanup.push(dispose)
    }
    check()
    let source
    if (native) {
      if (!desktop?.micStart) throw new DOMException('WASAPI unavailable', 'NotReadableError')
      const known = options.micId ? await navigator.mediaDevices.enumerateDevices() : []
      const name = nativeName(options.micId, known)
      if (name === null) throw new DOMException('Mic not listed', 'NotFoundError')
      await load(ctx)
      check()
      const id = crypto.randomUUID()
      source = new AudioWorkletNode(ctx, 'program-sound', {
        numberOfInputs: 0,
        processorOptions: { microphone: true },
        outputChannelCount: [2],
      })
      source.onprocessorerror = ended
      cleanup.push(
        desktop.onMic(({ id: token, bytes }) => {
          if (token !== id) return
          const samples = new Float32Array(bytes.slice().buffer)
          source.port.postMessage(samples, [samples.buffer])
          desktop.micAck(id)
        }),
        desktop.onMicLost((token) => {
          if (token === id) ended()
        }),
        () => {
          desktop.micStop(id)
          source.disconnect()
          source.port.close()
        },
      )
      const error = await desktop.micStart(id, name)
      if (error) throw new DOMException('WASAPI', error)
    } else {
      raw = await navigator.mediaDevices.getUserMedia({ audio: micSettings(options) })
      if (closed) raw.getTracks().forEach((track) => track.stop())
      check()
      cleanup.push(() => raw.getTracks().forEach((track) => track.stop()))
      if (!ai) return { stream: raw, raw, stop }
      raw.getAudioTracks()[0].addEventListener('ended', ended, { once: true })
      source = ctx.createMediaStreamSource(raw)
      cleanup.push(() => source.disconnect())
    }
    check()
    const target = ctx.createMediaStreamDestination()
    if (filter) source.connect(filter).connect(target)
    else source.connect(target)
    output = target.stream
    cleanup.push(() => output.getTracks().forEach((track) => track.stop()))
    return { stream: output, raw, stop }
  } catch (error) {
    stop()
    throw error
  }
}
