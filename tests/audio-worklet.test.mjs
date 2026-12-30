import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { load, RATE } from '../app/media/program-sound.mjs'

async function worklet() {
  let Processor
  await load({
    audioWorklet: {
      async addModule(url) {
        const code = await (await fetch(url)).text()
        vm.runInNewContext(code, {
          AudioWorkletProcessor: class {
            port = {}
          },
          registerProcessor(name, implementation) {
            assert.equal(name, 'program-sound')
            Processor = implementation
          },
        })
      },
    },
  })
  return Processor
}

test('Microphone recovers from late packets with a bounded reserve, leaving game timing alone', async () => {
  const Processor = await worklet()
  for (const microphone of [true, false]) {
    const node = new Processor({ processorOptions: { microphone } })
    const block = () => {
      const out = [new Float32Array(128), new Float32Array(128)]
      assert(node.process([], [out]))
      return out[0][0]
    }
    assert.equal(block(), 0)
    assert.equal(node.target, RATE * (microphone ? 0.045 : 0.06))
    for (let drop = 1; drop <= 8; drop++) {
      node.port.onmessage({ data: new Float32Array(7000).fill(0.5) })
      assert.equal(block(), 0.5)
      for (let i = 0; i < 30; i++) block()
      assert.equal(block(), 0)
      assert.equal(node.target, microphone ? 48 * Math.min(65, 45 + drop * 10) : 2880)
    }
  }
})
