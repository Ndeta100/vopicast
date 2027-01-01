import assert from 'node:assert/strict'
import test from 'node:test'
import freeze from '../desktop/output/freeze.cjs'
const { describeFreeze, remember } = freeze

test('A freeze is described by what the window did last', () => {
  const said = { scene: 'break', picture: 12, sound: 8, queue: 0, dropped: 3, hidden: true }
  let doing = remember(null, { ...said, scene: 'mix' }, 1000)
  doing = remember(doing, said, 5000)
  doing = remember(doing, said, 7000)
  const metrics = [
    { type: 'Tab', memory: { workingSetSize: 512000 }, cpu: { percentCPUUsage: 99.6 } },
    { type: 'Browser', memory: { workingSetSize: 1 }, cpu: { percentCPUUsage: 1 } },
  ]
  const text = describeFreeze({ now: 12500, wrote: 7400, doing, metrics })
  assert.match(
    text,
    /nothing sent for 5.1 s; window last answered 5.5 s ago; scene break for 7.5 s/,
  )
  assert.match(text, /last picture 12 ms and sound 8 ms/)
  assert.match(text, /0 pictures waiting, 3 skipped; window hidden; window 500 MB, 100% processor$/)
})
test('Names people chose, and anything odd, stay out of the log', () => {
  const doing = remember(null, { scene: 'my secret scene', picture: 'x', queue: {} }, 0)
  const text = describeFreeze({ now: 6000, wrote: 1000, doing })
  assert(!text.includes('secret'))
  assert.match(text, /scene own.*last picture \? ms/)
  assert.equal(remember(doing, 'text', 1), doing)
  assert.match(describeFreeze({ now: 6000, wrote: 1000, doing: null }), /never said/)
})
