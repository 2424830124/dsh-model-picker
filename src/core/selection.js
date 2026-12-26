/**
 * Which selection is in effect, and which reasoning level it should show.
 *
 * Both answers used to be computed inline in the picker, next to the render tree,
 * where they are hard to test and easy to break: the level rule in particular is a
 * chain of three fallbacks plus a "this level belongs to another model" case that
 * only shows up after a model switch. They are pure functions of the directory
 * snapshot, so they live here and `test/unit/selection.mjs` asserts them.
 */

/**
 * A stable identity for a `{ provider, model }` pair.
 *
 * `null` means "no selection"; a missing field becomes an empty string so two
 * malformed selections still compare equal instead of both looking like `undefined`.
 *
 * @param value - `{ provider, model }` or null/undefined.
 * @returns a string key, or null.
 */
export function modelKeyOf(value) {
  if (value === null || value === undefined) return null
  return `${value.provider ?? ''}:${value.model ?? ''}`
}

/**
 * Whether a pending selection is a MODEL change rather than a level change.
 *
 * The directory reports one `selecting` status for both, and `pending` holds
 * whichever triple is in flight. They are not the same event to the user: a level
 * change is a dial, dragged back and forth, and each stop submits. Only a pending
 * selection that names a DIFFERENT model should make the model trigger look busy.
 *
 * @param pending - the in-flight selection, or null.
 * @param selection - the selection currently in effect, or null.
 * @returns true when the panel's model trigger should read as busy.
 */
export function isSwappingModel(pending, selection) {
  if (pending === null || pending === undefined) return false
  return modelKeyOf(pending) !== modelKeyOf(selection)
}

/**
 * Whether a catalogue row names the model already in effect.
 *
 * `chooseModel` uses this to turn the current row into a no-op: selecting the
 * model that is already current must not send another `session/selectModel`
 * RPC (the Host can take seconds to answer a switch, so a second request only
 * queues behind the first and makes the picker look unresponsive).
 *
 * @param selection - the selection currently in effect, or null/undefined.
 * @param group - the provider group holding the row, or null/undefined.
 * @param model - the model entry of the row, or null/undefined.
 * @returns true when both provider and model id match the current selection.
 */
export function isCurrentModel(selection, group, model) {
  if (selection === null || selection === undefined) return false
  if (group === null || group === undefined || model === null || model === undefined) return false
  return selection.provider === group.id && selection.model === model.id
}

/**
 * Resolve the reasoning level the effort control should show.
 *
 * `selection.reasoningEffort` belongs to the SESSION, not to the model, so it is
 * only meaningful for a model that has already been used here. On a model switch
 * the adapter's declared default takes over; if a provider declares levels without
 * a default, the first declared level is what an unspecified request uses. A
 * non-null `draftEffort` is the optimistic stop of a drag and wins while it is
 * still a declared level — once the Host confirms it the caller clears it, so the
 * directory becomes the source of truth again.
 *
 * @param input - `{ efforts, selection, model, previousModelKey, draftEffort }`;
 *   `model` is the catalogue entry for the selection (null when it is missing).
 * @returns `{ modelKey, switchedModel, confirmedId, activeId, active }`.
 */
export function resolveEffort({
  efforts = [],
  selection = null,
  model = null,
  previousModelKey = null,
  draftEffort = null
}) {
  const declares = (id) => id !== undefined && id !== null && efforts.some((effort) => effort.id === id)
  const modelKey = model === null || model === undefined ? null : modelKeyOf(selection)
  const switchedModel = previousModelKey !== null && previousModelKey !== undefined && previousModelKey !== modelKey
  const inheritedEffortId = switchedModel ? undefined : selection?.reasoningEffort
  const defaultEffortId = model?.reasoning?.defaultEffort
  const confirmedId = declares(inheritedEffortId)
    ? inheritedEffortId
    : declares(defaultEffortId)
      ? defaultEffortId
      : efforts[0]?.id
  const activeId = draftEffort !== null && declares(draftEffort) ? draftEffort : confirmedId
  const active = efforts.find((effort) => effort.id === activeId) ?? null
  return { modelKey, switchedModel, confirmedId, activeId, active }
}

/**
 * The trigger's text for the level in effect.
 *
 * A level entry normally has a display name; the id is the fallback for one that
 * does not, and an empty string is the last resort so the tag never prints
 * `undefined`.
 *
 * @param active - the resolved effort entry, or null.
 * @param activeId - the resolved id, or undefined.
 * @returns the string to render.
 */
export function effortLabelOf(active, activeId) {
  return active?.name ?? active?.id ?? String(activeId ?? '')
}

/**
 * Turn a failed `select` result into the two strings the notice shows.
 *
 * `ModelDirectory.select` resolves to `{ ok: false, error: { code, message } }`
 * on a rejected selection. The summary is the short, always-visible line; the
 * detail is what expanding the notice reveals, and it is the only place the
 * provider's raw error text appears — the panels themselves stay free of it.
 *
 * @param result - the value `select` resolved to, possibly undefined.
 * @param t - the active dictionary (only `switchFailed` is read).
 * @param summary - the collapsed line's text; defaults to the model-switch wording.
 * @returns `{ summary, detail }`.
 */
export function failureOf(result, t, summary) {
  const line = summary ?? t.switchFailed
  const error = result?.error
  if (error === undefined || error === null) return { summary: line, detail: '' }
  const code = typeof error.code === 'string' ? error.code : ''
  const message = typeof error.message === 'string' ? error.message : String(error)
  return { summary: line, detail: code.length > 0 ? `${code}: ${message}` : message }
}
