/**
 * Which provider cards are folded, and where that survives a restart.
 *
 * A client plugin's Cordis config is read-only at runtime — there is no write
 * path back into it from the browser — so the durable store available here is
 * the one the shipped client plugins use for their own UI state (sidebar width,
 * composer drafts, shortcuts): `localStorage`, keyed by name. The GUI is served
 * from the loopback origin the desktop shell always binds, so the key survives a
 * DSH restart and the next start opens with the same cards folded.
 *
 * Only the FOLDED ids are stored: a provider missing from the list is open,
 * which is also what a catalogue the user has never touched should do. That
 * makes the value self-healing when a provider disappears and comes back.
 *
 * The rules used to be four private functions inside the picker, tangled into
 * its render: JSON parsing, the junk fallback, the 64-entry cap, the toggle and
 * the "searching forces every card open" rule. They are one small module now so
 * a broken storage entry cannot reach the render path, and so each rule can be
 * tested against a fake storage instead of a browser.
 */

/** The localStorage key the fold set lives under. */
export const FOLDED_STORAGE_KEY = 'dsh-model-picker.collapsed-cards'

/**
 * A guard against a corrupted value growing without bound.
 *
 * When the set is over the cap the OLDEST entries go, not the newest: the cap is
 * reached by folding more cards, and a toggle that silently drops the card the
 * user just clicked reads as a broken button. Trimming here (instead of only on
 * read) is what makes the newest click win.
 */
const MAX_FOLDED = 64

/**
 * The storage to use: an explicit one, else the page's `localStorage`.
 *
 * Both arguments and the global can be absent (unit tests, a locked-down
 * browser). Callers treat `undefined` as "persistence unavailable", never as an
 * error: folding is a convenience, not a precondition.
 */
function storageOrUndefined(storage) {
  if (storage !== undefined) return storage
  return typeof localStorage === 'undefined' ? undefined : localStorage
}

/** Normalise anything read or written into the persisted set. */
function normalize(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  for (const id of value) {
    if (typeof id !== 'string' || id.length === 0) continue
    seen.add(id)
  }
  // `slice` after the whole pass, so the last MAX_FOLDED distinct ids survive:
  // dedupe must not decide which end of the list is "old".
  return [...seen].slice(-MAX_FOLDED)
}

/**
 * Read the persisted fold set.
 *
 * Storage can be absent and it can hold junk (a half-written value, an older
 * shape, a value another tab corrupted). Both degrade to "everything open"
 * rather than throwing from inside render.
 *
 * @param storage - optional storage implementation (for tests).
 * @returns the card keys that were folded last time, at most 64.
 */
export function readFolded(storage) {
  try {
    const backend = storageOrUndefined(storage)
    if (backend === undefined) return []
    const raw = backend.getItem(FOLDED_STORAGE_KEY)
    if (raw === null) return []
    return normalize(JSON.parse(raw))
  } catch {
    return []
  }
}

/**
 * Persist the fold set.
 *
 * A rejected write (quota, private mode) only costs the memory: the card still
 * folds for this session, it just comes back open on the next start.
 *
 * @param ids - the card keys that are folded now.
 * @param storage - optional storage implementation (for tests).
 */
export function persistFolded(ids, storage) {
  try {
    const backend = storageOrUndefined(storage)
    if (backend === undefined) return
    backend.setItem(FOLDED_STORAGE_KEY, JSON.stringify(normalize(ids)))
  } catch {
    // ignore: persistence is a convenience, never a precondition
  }
}

/**
 * The set after clicking one card's fold control.
 *
 * Pure, so the toggle is testable without rendering: folding appends, unfolding
 * removes, and the result is normalised like anything else.
 */
export function foldAfterToggle(ids, key) {
  const current = normalize(ids)
  return current.includes(key)
    ? current.filter((id) => id !== key)
    : normalize([...current, key])
}

/**
 * Whether one card is folded right now.
 *
 * A search FORCES every card open: a folded card must not swallow the very rows
 * the query matched. The saved fold is left untouched, so clearing the query
 * restores it.
 */
export function isFolded(ids, key, searching) {
  if (searching) return false
  return normalize(ids).includes(key)
}

/**
 * The fold set as one object, bound to a storage.
 *
 * `read()` is seeded once when the picker mounts; `toggle(ids, key)` returns the
 * next set AND persists it, so the component never has to remember to write.
 *
 * @param storage - optional storage implementation; defaults to localStorage.
 */
export function createFoldStore(storage) {
  return {
    read: () => readFolded(storage),
    toggle(ids, key) {
      const next = foldAfterToggle(ids, key)
      persistFolded(next, storage)
      return next
    }
  }
}
