/**
 * Direct checks for the selection rules (`src/core/selection.js`).
 *
 * The busy trigger and the reasoning level in effect are both derived from the
 * directory snapshot, and both were inline in the component before. Asserted here
 * without mounting anything.
 */

import assert from 'node:assert/strict'
import { effortLabelOf, isCurrentModel, isSwappingModel, modelKeyOf, resolveEffort } from '../../src/core/selection.js'

const EFFORTS = [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }]
const MODEL = { id: 'm', reasoning: { efforts: EFFORTS, defaultEffort: 'low' } }
const SELECTED = { provider: 'p', model: 'm', reasoningEffort: 'high' }

// ---------------------------------------------------------------------------
// modelKeyOf / isSwappingModel: only a different MODEL counts as a switch.
// ---------------------------------------------------------------------------
{
  assert.equal(modelKeyOf(null), null)
  assert.equal(modelKeyOf(undefined), null, 'a directory with no snapshot at all is "no selection"')
  assert.equal(modelKeyOf({ provider: 'p', model: 'm' }), 'p:m')
  assert.equal(modelKeyOf({}), ':', 'two malformed selections still compare equal')

  assert.equal(isSwappingModel(null, SELECTED), false)
  assert.equal(isSwappingModel(undefined, SELECTED), false, 'no pending field is not a switch')
  assert.equal(isSwappingModel(SELECTED, SELECTED), false)
  assert.equal(isSwappingModel({ ...SELECTED, reasoningEffort: 'low' }, SELECTED), false,
    'a level change is not a model change')
  assert.equal(isSwappingModel({ ...SELECTED, model: 'other' }, SELECTED), true)
  assert.equal(isSwappingModel({ provider: 'q', model: 'm' }, SELECTED), true)
}

// ---------------------------------------------------------------------------
// isCurrentModel: the row that is already selected must not submit again.
// ---------------------------------------------------------------------------
{
  const group = { id: 'p' }
  const model = { id: 'm' }
  assert.equal(isCurrentModel(null, group, model), false)
  assert.equal(isCurrentModel(undefined, group, model), false, 'no selection means no current row')
  assert.equal(isCurrentModel(SELECTED, group, model), true, 'same provider and model is the current row')
  assert.equal(isCurrentModel(SELECTED, { id: 'q' }, model), false, 'a different provider is not current')
  assert.equal(isCurrentModel(SELECTED, group, { id: 'other' }), false, 'a different model is not current')
  assert.equal(isCurrentModel(SELECTED, null, model), false, 'a missing group is never current')
}

// ---------------------------------------------------------------------------
// resolveEffort: a level is only inherited by a model already used in session.
// ---------------------------------------------------------------------------
{
  const first = resolveEffort({ efforts: EFFORTS, selection: SELECTED, model: MODEL, previousModelKey: null })
  assert.equal(first.modelKey, 'p:m')
  assert.equal(first.switchedModel, false, 'first render of this model is not a switch')
  assert.equal(first.confirmedId, 'high', 'the session level is inherited')
  assert.equal(first.activeId, 'high')
  assert.equal(first.active.name, 'High')

  const switched = resolveEffort({ efforts: EFFORTS, selection: SELECTED, model: MODEL, previousModelKey: 'p:other' })
  assert.equal(switched.switchedModel, true)
  assert.equal(switched.confirmedId, 'low', 'a fresh model starts at its declared default')

  // A model that declares levels without a default (openai-responses in this profile).
  const noDefault = { id: 'm', reasoning: { efforts: EFFORTS } }
  assert.equal(
    resolveEffort({ efforts: EFFORTS, selection: { ...SELECTED, reasoningEffort: 'ultra' }, model: noDefault }).confirmedId,
    'low',
    'an undeclared inherited level falls through to the first declared level'
  )

  assert.equal(
    resolveEffort({ efforts: [], selection: null, model: null }).confirmedId,
    undefined,
    'no catalogue means no level'
  )
}

// ---------------------------------------------------------------------------
// resolveEffort: a draft owns the thumb until the Host confirms it.
// ---------------------------------------------------------------------------
{
  const dragging = resolveEffort({ efforts: EFFORTS, selection: SELECTED, model: MODEL, previousModelKey: 'p:m', draftEffort: 'low' })
  assert.equal(dragging.activeId, 'low', 'the optimistic stop wins')
  assert.equal(dragging.confirmedId, 'high', 'the confirmed level is still reported')

  const stale = resolveEffort({ efforts: EFFORTS, selection: SELECTED, model: MODEL, previousModelKey: 'p:m', draftEffort: 'ultra' })
  assert.equal(stale.activeId, 'high', 'a draft the model does not declare is ignored')

  const empty = resolveEffort({ efforts: [], selection: null, model: null, draftEffort: 'high' })
  assert.equal(empty.activeId, undefined)
  assert.equal(empty.active, null)
}

// ---------------------------------------------------------------------------
// effortLabelOf: display name, then id, never the string "undefined".
// ---------------------------------------------------------------------------
{
  assert.equal(effortLabelOf({ id: 'high', name: 'High' }, 'high'), 'High')
  assert.equal(effortLabelOf({ id: 'high' }, 'high'), 'high')
  assert.equal(effortLabelOf(null, undefined), '')
}

console.log('[model-picker] selection.mjs: OK — 模型键、忙碌判定、档位继承与兜底、乐观档位已校验')
