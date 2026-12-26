import { failureOf } from './selection.js'

/**
 * Bind selection submission to a picker state adapter.
 *
 * The Host owns the directory and returns its result unchanged. This flow owns
 * the UI rules around that call: mark selection vs load, keep the panels open,
 * preserve an optimistic effort on success, and restore it on failure.
 *
 * `update` receives one patch per UI transition: `{ lastAction }`, `{ failure }`,
 * `{ failure, noticeOpen }`, or `{ draftEffort }`. The picker adapter applies
 * those fields to its ref/state setters.
 */
export function createSelectionFlow({
  submit, load, update, t,
  canSubmit = () => true,
  isPending = () => false,
  isCurrent = () => false
}) {
  // Model picks share one Host round trip: while it is in flight, another
  // pick would start a second RPC (the directory only keeps the latest response,
  // it does not cancel the request). Ignore repeats until this one settles.
  let modelInFlight = false
  const showFailure = (result) => {
    update({ failure: failureOf(result, t), noticeOpen: false })
  }

  const select = async (group, model, reasoningEffort) => {
    if (!canSubmit() || typeof submit !== 'function') return undefined
    update({ lastAction: 'select' })
    const effort = reasoningEffort ?? model?.reasoning?.defaultEffort
    return submit({
      provider: group.id,
      model: model.id,
      ...effort === undefined ? {} : { reasoningEffort: effort }
    })
  }

  return {
    load() {
      update({ lastAction: 'load' })
      if (typeof load === 'function') load()
    },
    async chooseModel(group, model, reasoningEffort) {
      if (!canSubmit() || modelInFlight) return undefined
      if (isPending()) return undefined
      // The current row is already the selection: no RPC is needed.
      if (isCurrent(group, model)) return undefined
      modelInFlight = true
      try {
        const result = await select(group, model, reasoningEffort)
        if (result?.ok === true) {
          update({ failure: null })
          return result
        }
        showFailure(result)
        return result
      } finally {
        modelInFlight = false
      }
    },
    async chooseEffort(group, model, effortId) {
      if (group == null || model == null || !canSubmit()) return undefined
      update({ draftEffort: effortId })
      const result = await select(group, model, effortId)
      if (result?.ok === true) {
        update({ failure: null })
        return result
      }
      update({ draftEffort: null })
      showFailure(result)
      return result
    }
  }
}
