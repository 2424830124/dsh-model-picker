/**
 * Shared observation hooks.
 *
 * Two things are derived from a service on every render of more than one
 * component: the current snapshot of a `{ getSnapshot, subscribe }` source, and
 * the active locale turned into a dictionary. Both used to be copied into every
 * component that needed them (`ModelPicker` and `TeamToggle` had the identical
 * `useSnapshot`; the locale fallback chain appeared four times across two
 * files), which meant a fix to the fallback order had to be made in four
 * places and only one of them was tested.
 *
 * The rules live here so they read the same wherever they are used:
 *
 *  - a missing source is not an error, it is "no snapshot yet";
 *  - the locale id is the live snapshot's `active`, else the value resolved when
 *    the seat was registered (it only bridges the first frame), else `zh-CN`;
 *  - the vector-art caption is Chinese-only because the outlines are CJK.
 */
import { dictionaryFor } from './dict.js'

/**
 * Build a hook that subscribes to any `{ getSnapshot, subscribe }` source.
 *
 * The source is read live rather than resolved once: an inject result is cached
 * per session binding, so a string captured at registration would never follow a
 * language switch (or a directory refresh) made while the composer is on screen.
 *
 * @param React - the React runtime, supplied by the factory that builds the UI.
 * @returns `useSnapshot(source)`; the source may be undefined while unresolved.
 */
export function createUseSnapshot(React) {
  const { useEffect, useState } = React
  return function useSnapshot(source) {
    const [value, setValue] = useState(() => source?.getSnapshot?.())
    useEffect(() => {
      if (source === undefined || source === null) return undefined
      const update = () => setValue(source.getSnapshot())
      // Read once on subscribe: a source that already settled must not show a
      // stale first frame until its next change.
      update()
      // Always hand React a cleanup that is a function: some sources return a
      // boolean (e.g. `Set#delete`) from their unsubscribe, and an effect's
      // return value must be undefined or a function.
      if (typeof source.subscribe !== 'function') return undefined
      const unsubscribe = source.subscribe(update)
      // `typeof`, not `?.`: a boolean is not callable, and `?.` would happily try.
      return typeof unsubscribe === 'function' ? unsubscribe : undefined
    }, [source])
    return value
  }
}

/**
 * The active locale id from a locale snapshot.
 *
 * The locale service's snapshot is `{ active, locales, revision }` — NOT
 * `{ locale }`. Reading the wrong field made every string fall back to Chinese
 * regardless of the shell's language.
 *
 * @param snapshot - the locale snapshot, possibly undefined on the first frame.
 * @param fallback - the id resolved at registration; a bridge, not the truth.
 * @returns a non-empty locale id, defaulting to `zh-CN`.
 */
export function localeIdOf(snapshot, fallback) {
  if (typeof snapshot?.active === 'string' && snapshot.active.length > 0) return snapshot.active
  if (typeof fallback === 'string' && fallback.length > 0) return fallback
  return 'zh-CN'
}

/** What the UI needs from one locale id: the dictionary and the caption switch. */
export function localeView(localeId) {
  return {
    localeId,
    t: dictionaryFor(localeId),
    // The panel heading is vector art drawn from CJK outlines, so it only reads
    // as words in Chinese; every other language prints the plain string.
    glyphCaption: String(localeId).toLowerCase().startsWith('zh')
  }
}

/**
 * Build `useLocale(props)`: the live locale, dictionary and caption flag.
 *
 * Components receive two props from their registration: `localeSource` (the
 * service itself) and `localeId` (the value resolved when the seat was
 * registered). Both are read here so every caller resolves them the same way.
 */
export function createUseLocale(React) {
  const useSnapshot = createUseSnapshot(React)
  return function useLocale(props) {
    return localeView(localeIdOf(useSnapshot(props.localeSource), props.localeId))
  }
}

/**
 * The locale service out of a Cordis scope, if it is usable as a source.
 *
 * Registration code needs the SERVICE, not a string: the snapshot is followed
 * live by the component. A half-installed or mocked service (no `subscribe`) is
 * treated as absent so the component falls back to the registration-time id.
 */
export function localeSourceOf(scope) {
  const locale = scope.get('locale')
  return locale !== undefined &&
    typeof locale.getSnapshot === 'function' &&
    typeof locale.subscribe === 'function'
    ? locale
    : undefined
}

/** The locale id to hand a fresh registration: the source's current value. */
export function initialLocaleId(source) {
  return localeIdOf(source?.getSnapshot?.(), undefined)
}
