/**
 * Direct checks for the shared observation hooks (`src/ui/observe.js`).
 *
 * Both components used to carry their own copy of `useSnapshot`, and the locale
 * fallback chain existed four times (twice in the components, twice in the
 * entry's registrations). These checks pin the shared rules: a missing source is
 * "no snapshot yet", a live change re-renders, the cleanup unsubscribes, and the
 * locale id prefers the snapshot over the registration-time value.
 *
 * The hook runtime is a tiny synchronous fake — just `useState` cells and an
 * `useEffect` that runs after the render — enough to observe subscription
 * behaviour without a DOM or a React install.
 */

import assert from 'node:assert/strict'
import { createUseLocale, createUseSnapshot, initialLocaleId, localeIdOf, localeView, localeSourceOf } from '../../src/ui/observe.js'

/** A React-shaped runtime with persistent hook cells across renders. */
function createFakeReact() {
  const cells = []
  let cursor = 0
  let effects = []
  const React = {
    useState(initial) {
      const at = cursor
      cursor += 1
      if (!(at in cells)) cells[at] = typeof initial === 'function' ? initial() : initial
      return [cells[at], (next) => { cells[at] = typeof next === 'function' ? next(cells[at]) : next }]
    },
    useEffect(run) { effects.push(run) }
  }
  return {
    React,
    /** Render `component(props)`; returns its effect cleanups. */
    render(component, props) {
      cursor = 0
      effects = []
      component(props)
      const cleanups = effects.map((run) => run())
      return () => cleanups.forEach((cleanup) => typeof cleanup === 'function' && cleanup())
    }
  }
}

// ---------------------------------------------------------------------------
// localeIdOf: live snapshot first, registration-time value as bridge, zh-CN last.
// ---------------------------------------------------------------------------
{
  assert.equal(localeIdOf({ active: 'en-US' }, 'zh-CN'), 'en-US')
  assert.equal(localeIdOf({ active: '' }, 'ja-JP'), 'ja-JP')
  assert.equal(localeIdOf(undefined, 'ja-JP'), 'ja-JP')
  assert.equal(localeIdOf(undefined, undefined), 'zh-CN')
  assert.equal(localeIdOf({ locale: 'en-US' }, undefined), 'zh-CN', 'the wrong field must not leak through')
}

// localeView: dictionary + the Chinese-only vector caption.
{
  const zh = localeView('zh-CN')
  const en = localeView('en-US')
  assert.equal(zh.glyphCaption, true)
  assert.equal(en.glyphCaption, false)
  assert.equal(typeof zh.t.switchFailed, 'string')
  assert.notEqual(zh.t.switchFailed, en.t.switchFailed)
}

// initialLocaleId reads the service once, for the registration-time bridge.
{
  assert.equal(initialLocaleId({ getSnapshot: () => ({ active: 'ja-JP' }) }), 'ja-JP')
  assert.equal(initialLocaleId({ getSnapshot: () => ({ active: '' }) }), 'zh-CN')
  assert.equal(initialLocaleId(undefined), 'zh-CN')
}

// localeSourceOf: a service without subscribe is not a source.
{
  const good = { getSnapshot() {}, subscribe() {} }
  assert.equal(localeSourceOf({ get: () => good }), good)
  assert.equal(localeSourceOf({ get: () => ({ getSnapshot() {} }) }), undefined)
  assert.equal(localeSourceOf({ get: () => undefined }), undefined)
}

// ---------------------------------------------------------------------------
// useSnapshot: subscribes, follows a change, and unsubscribes on cleanup.
// ---------------------------------------------------------------------------
{
  const { React, render } = createFakeReact()
  const useSnapshot = createUseSnapshot(React)
  const listeners = new Set()
  let snapshot = { value: 1 }
  const source = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
  }
  let seen
  const Probe = (props) => { seen = useSnapshot(props.source); return null }

  const cleanup = render(Probe, { source })
  assert.deepEqual(seen, { value: 1 })
  assert.equal(listeners.size, 1)

  snapshot = { value: 2 }
  for (const listener of listeners) listener()
  const cleanupAgain = render(Probe, { source })
  assert.deepEqual(seen, { value: 2 })

  cleanup()
  cleanupAgain()
  assert.equal(listeners.size, 0, 'cleanup must release every subscription')

  // A missing source on first mount renders as undefined instead of throwing.
  const fresh = createFakeReact()
  const useFreshSnapshot = createUseSnapshot(fresh.React)
  const FreshProbe = (props) => { seen = useFreshSnapshot(props.source); return null }
  fresh.render(FreshProbe, { source: undefined })
  assert.equal(seen, undefined)
}

// A source whose unsubscribe returns a boolean (Set#delete): the effect must
// treat a non-function as "nothing to clean up" instead of calling it.
{
  const { React, render } = createFakeReact()
  const useSnapshot = createUseSnapshot(React)
  const listeners = new Set()
  let reads = 0
  const source = {
    getSnapshot: () => { reads += 1; return { reads } },
    // The shape that used to crash: unsubscribe is a BOOLEAN, not a function.
    subscribe: (listener) => { listeners.add(listener); return true }
  }
  const Probe = (props) => useSnapshot(props.source)
  const cleanup = render(Probe, { source })
  assert.equal(reads, 2, 'the mount reads once for the first value and once on subscribe')
  assert.equal(listeners.size, 1)
  assert.doesNotThrow(cleanup, 'a boolean return value is not called as a cleanup')
  assert.equal(listeners.size, 1, 'a boolean unsubscribe is dropped, and nothing throws')
}

// A source that has a snapshot but no subscribe: one read per render, no throw.
{
  const { React, render } = createFakeReact()
  const useSnapshot = createUseSnapshot(React)
  let reads = 0
  const source = { getSnapshot: () => { reads += 1; return reads } }
  const Probe = (props) => useSnapshot(props.source)
  assert.doesNotThrow(() => render(Probe, { source }))
  assert.equal(reads, 2, 'still read on subscribe, so a settled source is not a stale frame')
}

// ---------------------------------------------------------------------------
// useLocale: one call yields the live id, dictionary and caption flag.
// ---------------------------------------------------------------------------
{
  const { React, render } = createFakeReact()
  const useLocale = createUseLocale(React)
  let locale = { active: 'en-US' }
  const listeners = new Set()
  const localeSource = {
    getSnapshot: () => locale,
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
  }
  let seen
  const Probe = (props) => { seen = useLocale(props); return null }

  render(Probe, { localeSource, localeId: 'zh-CN' })
  assert.equal(seen.localeId, 'en-US')
  assert.equal(seen.glyphCaption, false)

  // The subscription is what re-renders after a language switch.
  locale = { active: 'zh-CN' }
  for (const listener of listeners) listener()
  render(Probe, { localeSource, localeId: 'zh-CN' })
  assert.equal(seen.localeId, 'zh-CN')
  assert.equal(seen.glyphCaption, true)

  // Before the first snapshot arrives the registration-time id bridges the frame.
  const fresh = createFakeReact()
  const useFreshLocale = createUseLocale(fresh.React)
  const FreshProbe = (props) => { seen = useFreshLocale(props); return null }
  fresh.render(FreshProbe, { localeId: 'ja-JP' })
  assert.equal(seen.localeId, 'ja-JP')
}

console.log('[model-picker] observe.mjs: OK — 订阅与 locale 回退规则已校验')
