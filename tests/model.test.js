import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, compare, escapeText } from '../src/ui/model.js'

const parts = [{id:'storage',capacityGB:500}, {id:'memory',capacityGB:14.4}]
test('listing compares decimal disk and binary memory with separate tolerances', () => {
  assert.deepEqual(compare(parts,{memory:16,storage:512}).map(c=>c.status), ['pass','issue'])
  assert.deepEqual(compare(parts,{memory:32,storage:500}).map(c=>c.status), ['issue','pass'])
})
test('empty claims are ignored and missing measurements stay unverified', () => {
  assert.deepEqual(compare(parts, {storage:0,memory:NaN}), [])
  assert.equal(compare([], {storage:256})[0].status, 'unknown')
})
test('counts include all pending checks and distinguish anomalies', () => {
  assert.deepEqual(summarize([{}, {status:'issue'}, {status:'pass'}, {status:'unknown'}]), {unknown:2,issue:1,pass:1})
})
test('device and firmware strings cannot inject markup', () => {
  assert.equal(escapeText('<b title="A&B">'), '&lt;b title=&quot;A&amp;B&quot;&gt;')
})
