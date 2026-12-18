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
export function createSelectionFlow({ submit, load, update, t, canSubmit = () => true }) {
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
      if (!canSubmit()) return undefined
      const result = await select(group, model, reasoningEffort)
      if (result?.ok === true) {
        update({ failure: null })
        return result
      }
      showFailure(result)
      return result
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
