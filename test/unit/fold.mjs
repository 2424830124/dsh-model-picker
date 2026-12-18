/**
 * Direct checks for the fold set (`src/ui/fold.js`).
 *
 * The rules were four private functions inside the picker's render path: parse
 * localStorage, tolerate junk, cap the set, toggle, and let a search force every
 * card open. They are now one module, so each rule is asserted against a fake
 * storage — no browser, no React, no rendering.
 */

import assert from 'node:assert/strict'
import {
  FOLDED_STORAGE_KEY, createFoldStore, foldAfterToggle, isFolded, persistFolded, readFolded
} from '../../src/ui/fold.js'

/** A localStorage-shaped store backed by a Map. */
function memoryStorage(initial) {
  const map = new Map(Object.entries(initial ?? {}))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    has: (key) => map.has(key),
    read: (key) => map.get(key)
  }
}

// ---------------------------------------------------------------------------
// Reading: absent storage, junk and older shapes all mean "everything open".
// ---------------------------------------------------------------------------
{
  assert.deepEqual(readFolded(), [], 'no localStorage in this runtime')
  assert.deepEqual(readFolded(memoryStorage()), [])

  const junk = memoryStorage({ [FOLDED_STORAGE_KEY]: '{not json' })
  assert.deepEqual(readFolded(junk), [])

  const object = memoryStorage({ [FOLDED_STORAGE_KEY]: '{"a":1}' })
  assert.deepEqual(readFolded(object), [], 'a non-array is junk')

  const mixed = memoryStorage({ [FOLDED_STORAGE_KEY]: JSON.stringify(['a', 7, null, '', 'b', 'a']) })
  assert.deepEqual(readFolded(mixed), ['a', 'b'], 'only non-empty strings, deduplicated')
}

// A corrupted value cannot grow without bound: the set is capped at 64.
{
  const many = Array.from({ length: 100 }, (_, index) => `p${index}`)
  const storage = memoryStorage({ [FOLDED_STORAGE_KEY]: JSON.stringify(many) })
  const capped = readFolded(storage)
  assert.equal(capped.length, 64)
  assert.equal(capped[0], 'p36', 'the OLDEST entries are dropped, not the newest')
  assert.equal(capped[capped.length - 1], 'p99')
}

// ---------------------------------------------------------------------------
// Toggling: appends when open, removes when folded; normalises either way.
// ---------------------------------------------------------------------------
{
  assert.deepEqual(foldAfterToggle([], 'a'), ['a'])
  assert.deepEqual(foldAfterToggle(['a'], 'a'), [])
  assert.deepEqual(foldAfterToggle(['a'], 'b'), ['a', 'b'])
  assert.deepEqual(foldAfterToggle(undefined, 'a'), ['a'])
  assert.deepEqual(foldAfterToggle(['a', 'a'], 'b'), ['a', 'b'], 'duplicates are collapsed')
}

// ---------------------------------------------------------------------------
// Persistence: the toggle writes, and a failing write is swallowed.
// ---------------------------------------------------------------------------
{
  const storage = memoryStorage()
  const next = foldAfterToggle([], 'card')
  persistFolded(next, storage)
  assert.deepEqual(JSON.parse(storage.read(FOLDED_STORAGE_KEY)), ['card'])

  const broken = {
    getItem: () => { throw new Error('denied') },
    setItem: () => { throw new Error('quota') }
  }
  assert.deepEqual(readFolded(broken), [])
  assert.doesNotThrow(() => persistFolded(['x'], broken))
}

// ---------------------------------------------------------------------------
// isFolded: a search forces every card open without touching the saved set.
// ---------------------------------------------------------------------------
{
  assert.equal(isFolded(['a'], 'a', false), true)
  assert.equal(isFolded(['a'], 'a', true), false)
  assert.equal(isFolded(['a'], 'b', false), false)
  assert.equal(isFolded(undefined, 'a', false), false)
}

// ---------------------------------------------------------------------------
// createFoldStore: read seeds the component, toggle persists as it returns.
// ---------------------------------------------------------------------------
{
  const storage = memoryStorage({ [FOLDED_STORAGE_KEY]: JSON.stringify(['kept']) })
  const store = createFoldStore(storage)
  assert.deepEqual(store.read(), ['kept'])

  const folded = store.toggle(['kept'], 'fresh')
  assert.deepEqual(folded, ['kept', 'fresh'])
  assert.deepEqual(JSON.parse(storage.read(FOLDED_STORAGE_KEY)), ['kept', 'fresh'])

  const reopened = store.toggle(folded, 'kept')
  assert.deepEqual(reopened, ['fresh'])
  assert.deepEqual(JSON.parse(storage.read(FOLDED_STORAGE_KEY)), ['fresh'])

  // With no storage at all the store still works in memory.
  const memoryOnly = createFoldStore()
  assert.deepEqual(memoryOnly.read(), [])
  assert.deepEqual(memoryOnly.toggle([], 'a'), ['a'])
}

// The cap drops the OLDEST entry: a toggle at the cap must still fold the card
// the user just clicked (it used to normalize before appending, so the new key
// was thrown away and the click read as a dead button).
{
  const full = Array.from({ length: 64 }, (_, index) => `p${index}`)
  const next = foldAfterToggle(full, 'fresh')
  assert.equal(next.length, 64, 'the set stays at the cap')
  assert.ok(next.includes('fresh'), 'the card just clicked is folded')
  assert.ok(!next.includes('p0'), 'the oldest entry is the one dropped')
  assert.equal(next[next.length - 1], 'fresh', 'the newest entry keeps its place')

  const storage = memoryStorage({ [FOLDED_STORAGE_KEY]: JSON.stringify(full) })
  const store = createFoldStore(storage)
  const persisted = store.toggle(store.read(), 'fresh')
  assert.ok(persisted.includes('fresh'), 'the write path keeps the newest click too')
  assert.deepEqual(JSON.parse(storage.read(FOLDED_STORAGE_KEY)).slice(-1), ['fresh'])
}

console.log('[model-picker] fold.mjs: OK — 折叠集合的读取/容忍/持久化/搜索展开已校验')
