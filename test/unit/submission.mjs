import assert from 'node:assert/strict'
import { createSelectionFlow } from '../../src/core/submission.js'

const events = []
const lastActionRef = { current: 'load' }
const success = { ok: true, value: 'host-result' }
const failure = { ok: false, error: { code: 'E_DENIED', message: 'blocked' } }
let nextResult = success
let submitted
const update = (patch) => {
  events.push(['state', patch])
  if ('lastAction' in patch) lastActionRef.current = patch.lastAction
}
const flow = createSelectionFlow({
  submit: async (selection) => { submitted = selection; events.push(['submit', selection]); return nextResult },
  load: () => events.push(['load']),
  update,
  t: { switchFailed: 'Could not switch' }
})

flow.load()
assert.equal(lastActionRef.current, 'load')
assert.deepEqual(events, [['state', { lastAction: 'load' }], ['load']])

const group = { id: 'provider' }
const model = { id: 'model', reasoning: { defaultEffort: 'high' } }
assert.equal(await flow.chooseModel(group, model), success)
assert.deepEqual(submitted, { provider: 'provider', model: 'model', reasoningEffort: 'high' })
assert.equal(lastActionRef.current, 'select')
assert.deepEqual(events.slice(-3), [
  ['state', { lastAction: 'select' }],
  ['submit', { provider: 'provider', model: 'model', reasoningEffort: 'high' }],
  ['state', { failure: null }]
])

nextResult = failure
assert.equal(await flow.chooseModel(group, model, 'low'), failure)
assert.deepEqual(submitted, { provider: 'provider', model: 'model', reasoningEffort: 'low' })
assert.deepEqual(events.slice(-1), [['state', { failure: { summary: 'Could not switch', detail: 'E_DENIED: blocked' }, noticeOpen: false }]])

events.length = 0
nextResult = success
let allowed = true
const guarded = createSelectionFlow({
  submit: async (selection) => { submitted = selection; return nextResult },
  load: () => {},
  update,
  t: { switchFailed: 'Could not switch' },
  canSubmit: () => allowed
})
allowed = false
assert.equal(await guarded.chooseModel(group, model), undefined)
assert.equal(await guarded.chooseEffort(group, model, 'low'), undefined)
assert.deepEqual(events, [])
allowed = true

assert.equal(await flow.chooseEffort(group, model, 'low'), success)
assert.deepEqual(events, [
  ['state', { draftEffort: 'low' }],
  ['state', { lastAction: 'select' }],
  ['submit', { provider: 'provider', model: 'model', reasoningEffort: 'low' }],
  ['state', { failure: null }]
])

events.length = 0
nextResult = failure
await flow.chooseEffort(group, model, 'top')
assert.deepEqual(events, [
  ['state', { draftEffort: 'top' }],
  ['state', { lastAction: 'select' }],
  ['submit', { provider: 'provider', model: 'model', reasoningEffort: 'top' }],
  ['state', { draftEffort: null }],
  ['state', { failure: { summary: 'Could not switch', detail: 'E_DENIED: blocked' }, noticeOpen: false }]
])

events.length = 0
assert.equal(await flow.chooseEffort(null, model, 'low'), undefined)
assert.deepEqual(events, [])

console.log('submission.mjs OK — adapter updates, load/select classification, unchanged Host result, and effort rollback')
