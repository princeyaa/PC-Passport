import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guided, startGuided } from '../src/ui/guided.js'

// Small event harness for the dialog contract. No screen, media devices or
// permissions are needed in CI. This does not assess hardware or visual quality.
class Control extends EventTarget {
  children = []
  dataset = {}
  classList = { add() {}, remove() {} }
  append(...nodes) { this.children.push(...nodes) }
  focus() {}
  setAttribute() {}
  showModal() { this.open = true }
  close() {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
  remove() { this.removed = true }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')) }
}

function openCheck(id, lang = 'en') {
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), {
    body: new Control(),
    createElement: () => new Control()
  })
  globalThis.cancelAnimationFrame = () => {}
  const results = []
  startGuided(id, lang, result => results.push(result))
  const [dialog] = document.body.children
  const [head, panel, status, actions] = dialog.children
  const [skip, issue, pass] = actions.children
  return { results, panel, status, skip, issue, pass, dialog, cancel: head.children[1] }
}

test('all guided checks require participation, distinguish skipping from cancellation and offer advice', () => {
  assert.equal(new Set(guided.map(check => check.id)).size, guided.length)
  for (const { id, title, description } of guided) {
    assert.ok(title.length === 2 && title.every(Boolean))
    assert.ok(description.length === 2 && description.every(Boolean))
    const session = openCheck(id)
    assert.equal(session.pass.disabled, true, id)
    session.cancel.click()
    assert.deepEqual(session.results, [])
    assert.ok(session.dialog.removed)
    const skipped = openCheck(id, 'fr')
    skipped.skip.click()
    assert.equal(skipped.results[0].status, 'unknown')
    const failed = openCheck(id)
    failed.issue.click()
    assert.equal(failed.results[0].status, 'issue')
    assert.ok(failed.results[0].recommendation.every(Boolean))
  }
})

test('keyboard report counts distinct positions without exposing the input', () => {
  const { panel, pass, results } = openCheck('keyboard')
  const pad = panel.children[1]
  for (const code of ['KeyA', 'KeyB', 'KeyA']) {
    pad.dispatchEvent(Object.assign(new Event('keydown'), { code, key: 'sensitive' }))
  }
  pass.click()
  assert.equal(results[0].status, 'pass')
  for (const entry of results[0].detail) assert.match(entry, /2$/)
  assert.doesNotMatch(JSON.stringify(results), /KeyA|KeyB|sensitive/)
})

test('display requires all five manual advances', () => {
  const { panel, pass, results } = openCheck('screen')
  panel.children.at(-1).click()
  const surface = document.body.children.at(-1).children[0]
  for (let i = 0; i < 5; i++) {
    assert.equal(pass.disabled, true)
    surface.click()
  }
  pass.click()
  assert.equal(results[0].status, 'pass')
})

test('late camera and microphone permission grants release tracks after cancellation', async () => {
  for (const id of ['camera', 'microphone']) {
    let constraints, resolve, stopped = false
    const mediaDevices = {
      getUserMedia(options) {
        constraints = options
        return new Promise(done => { resolve = done })
      }
    }
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices } })
    const session = openCheck(id)
    assert.equal(constraints, undefined)
    session.panel.children.at(-1).click()
    assert.deepEqual(constraints, { audio: id === 'microphone', video: id === 'camera' })
    session.cancel.click()
    resolve({ getTracks: () => [{ stop() { stopped = true } }] })
    await Promise.resolve()
    assert.ok(stopped)
    assert.deepEqual(session.results, [])
  }
})

test('an unavailable camera remains unverified and can be retried without leaking a stream', async () => {
  const track = new EventTarget()
  let stopped = false
  track.stop = () => { stopped = true }
  let attempts = 0
  const mediaDevices = {
    async getUserMedia() {
      if (++attempts === 1) throw new Error('private device label')
      return { getTracks: () => [track] }
    }
  }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices } })
  const { panel, status, pass, results } = openCheck('camera')
  const [, video, activate] = panel.children
  video.play = async () => {}
  activate.click()
  await Promise.resolve()
  assert.ok(pass.disabled)
  assert.doesNotMatch(status.textContent, /private device label/)
  assert.deepEqual(results, [])
  activate.click()
  await Promise.resolve()
  await Promise.resolve()
  pass.click()
  assert.ok(stopped)
  assert.equal(video.srcObject, null)
  assert.equal(results[0].status, 'pass')
})
