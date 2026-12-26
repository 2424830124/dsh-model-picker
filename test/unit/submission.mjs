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


// ---------------------------------------------------------------------------
// One model pick at a time, and NEVER re-submit the model already current.
// ---------------------------------------------------------------------------
// The Host's `session/selectModel` can take seconds when a provider refreshes
// its remote catalogue. Repeated clicks used to start overlapping RPCs, and
// clicking the row that is already selected still sent a switch. Both looked
// like a dead picker.
{
  let resolveFirst
  const first = new Promise((resolve) => { resolveFirst = resolve })
  let calls = 0
  let updateCalls = 0
  const slow = createSelectionFlow({
    submit: async () => { calls += 1; return first },
    load: () => {},
    update: () => { updateCalls += 1 },
    t: { switchFailed: 'Could not switch' }
  })
  const pending = slow.chooseModel(group, model)
  assert.equal(calls, 1, 'the first pick starts one Host request')
  const blocked = await slow.chooseModel(group, model, 'low')
  assert.equal(blocked, undefined, 'a second pick while the first is in flight is ignored')
  assert.equal(calls, 1, 'no overlapping Host request is started')
  assert.equal(updateCalls, 1, 'the blocked pick does not touch UI state')
  resolveFirst(success)
  assert.equal(await pending, success, 'the original result still settles normally')

  // Once settled, the next pick is allowed again (but still not the current row).
  assert.equal(await slow.chooseModel(group, model, 'low'), success)
  assert.equal(calls, 2, 'a later pick after the first settles submits again')

  // A pending selection reported by the directory also blocks even before this
  // flow's own flag is set (for example a pick made from another entry).
  calls = 0
  const directoryBusy = createSelectionFlow({
    submit: async () => { calls += 1; return success },
    load: () => {},
    update: () => {},
    t: { switchFailed: 'Could not switch' },
    isPending: () => true
  })
  assert.equal(await directoryBusy.chooseModel(group, model), undefined,
    'a directory reporting a pending selection prevents another model RPC')
  assert.equal(calls, 0, 'nothing is submitted while the directory is selecting')

  // Clicking the row that is already current does not send a request.
  calls = 0
  const currentOnSameModel = createSelectionFlow({
    submit: async () => { calls += 1; return success },
    load: () => {},
    update: () => {},
    t: { switchFailed: 'Could not switch' },
    isCurrent: () => true
  })
  assert.equal(await currentOnSameModel.chooseModel(group, model), undefined,
    'the currently selected model is a no-op')
  assert.equal(calls, 0, 'selecting the current model sends no Host request')

  // A failed pick releases the in-flight slot so the user can retry.
  calls = 0
  const retrying = createSelectionFlow({
    submit: async () => { calls += 1; return failure },
    load: () => {},
    update: () => {},
    t: { switchFailed: 'Could not switch' }
  })
  await retrying.chooseModel(group, model)
  await retrying.chooseModel(group, model)
  assert.equal(calls, 2, 'a failed model pick can be retried')
}
console.log('submission.mjs OK — adapter updates, load/select classification, unchanged Host result, and effort rollback')
