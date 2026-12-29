import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import logging from '../desktop/log.cjs'
import moveSettings from '../desktop/window/move.cjs'
import updates from '../desktop/window/updates.cjs'

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vopicast-release-'))

test('Settings of the old name move along once', () => {
  const roaming = folder()
  const now = path.join(roaming, 'vopicast')
  assert.equal(moveSettings(roaming, now), now, 'Nothing to move')
  fs.mkdirSync(path.join(roaming, 'easycast-studio'))
  fs.writeFileSync(path.join(roaming, 'easycast-studio', 'Local State'), 'mine')
  assert.equal(moveSettings(roaming, path.join(roaming, 'test')), path.join(roaming, 'test'))
  assert.equal(moveSettings(roaming, now), now)
  assert.equal(fs.readFileSync(path.join(now, 'Local State'), 'utf8'), 'mine')
  // A second old folder never replaces settings that are in use.
  fs.mkdirSync(path.join(roaming, 'easycast-studio'))
  assert.equal(moveSettings(roaming, now), now)
  assert.equal(fs.readFileSync(path.join(now, 'Local State'), 'utf8'), 'mine')
})

test('The problem log keeps keys and names out and stays small', () => {
  const place = folder()
  const log = logging.createLog(place)
  const key = 'abcd-1234-efgh-5678-ijkl'
  log.write('Output failed', `rtmps://a.rtmps.youtube.com/live2/${key} key=short ${key}`)
  log.write('Fault', path.join(os.homedir(), 'app.js') + ' line 3')
  for (let i = 0; i < 1000; i++) log.write('Fault', 'again')
  const text = fs.readFileSync(log.file, 'utf8')
  assert(!text.includes('abcd') && !text.includes('short') && !text.includes(os.homedir()))
  assert(text.includes('line 3'))
  assert(text.split('\n').length <= 301)
})

test('Only a newer version is offered, and no answer is not a problem', async () => {
  const { newer, findUpdate } = updates
  assert(newer('v0.10.0', '0.9.2') && newer('v1.0.0', '0.9.9'))
  assert(!newer('v0.2.0', '0.2.0') && !newer('v0.1.9', '0.2.0') && !newer('nonsense', '0.2.0'))
  const answer = (tag) => async () => ({ ok: true, json: async () => ({ tag_name: tag }) })
  assert.equal(await findUpdate('0.2.0', answer('v0.3.0')), '0.3.0')
  assert.equal(await findUpdate('0.2.0', answer('v0.2.0')), null)
  const offline = () => Promise.reject(Error('offline'))
  assert.equal(await findUpdate('0.2.0', offline), null)
})
