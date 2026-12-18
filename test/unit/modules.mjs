/**
 * The sources must also load and render as plain ES modules.
 *
 * The shipped bundle concatenates every module into one IIFE scope, so a module
 * can USE a name it never imported and still work: that is how
 * `src/ui/EffortSlider.js` once called `tierFor` while importing only the other
 * four helpers of `core/effort.js`. Every test above runs the bundle, so the
 * whole suite stayed green while the source tree could not be loaded on its
 * own — and the next split, or a different loader, would have crashed on it.
 *
 * Two checks, both on `src/` directly:
 *
 *  1. import every module (a module importing a name its dependency does not
 *     export fails at link time),
 *  2. render the effort slider from that module with a fake React (a missing
 *     import on the render path throws ReferenceError).
 */

import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'

const root = new URL('../../src/', import.meta.url)

const files = []
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir)
    if (entry.isDirectory()) walk(full)
    else if (entry.name.endsWith('.js')) files.push(full)
  }
}
walk(root)
assert.ok(files.length >= 10, 'the source tree keeps its modules')

for (const file of files) {
  const name = decodeURIComponent(file.pathname.replace(/^.*\/src\//, 'src/'))
  // The entry module registers itself against `window.__ModuleLoader__` at load
  // time; it is exercised by client.mjs (inside a vm with a fake window), not here.
  if (name === 'src/client.js') continue
  await assert.doesNotReject(
    () => import(file.href),
    `${name} must load as an ES module (missing imports only show outside the bundle)`
  )
}

// ---------------------------------------------------------------------------
// Render the slider from its SOURCE module.
// ---------------------------------------------------------------------------
const { createEffortSlider } = await import(new URL('ui/EffortSlider.js', root).href)

const hookState = []
let hookIndex = 0
const React = {
  createElement: (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat().filter((child) => child !== null && child !== undefined && child !== false)
  }),
  useState: (init) => {
    const at = hookIndex++
    if (!(at in hookState)) hookState[at] = typeof init === 'function' ? init() : init
    const set = (value) => {
      hookState[at] = typeof value === 'function' ? value(hookState[at]) : value
    }
    return [hookState[at], set]
  },
  // The slider's effects write the DOM input; there is no DOM here.
  useEffect: () => {},
  useRef: (init) => ({ current: init })
}

const Slider = createEffortSlider(React)
const efforts = [
  { id: 'low', name: 'Low' },
  { id: 'mid', name: 'Mid' },
  { id: 'high', name: 'High' }
]

const render = (activeId) => {
  hookIndex = 0
  return Slider({
    efforts,
    activeId,
    onChange: () => {},
    t: { effortHeading: 'Reasoning', effortHint: 'one stop per level' },
    caption: 'Reasoning'
  })
}

const collect = (node, out = []) => {
  if (node === null || typeof node !== 'object') return out
  out.push(node)
  for (const child of node.children ?? []) collect(child, out)
  return out
}

const tierOf = (activeId) => {
  const node = collect(render(activeId)).find((entry) => 'data-tier' in entry.props)
  assert.ok(node !== undefined, 'the ' + activeId + ' level renders a rail')
  return node.props['data-tier']
}

assert.equal(tierOf('high'), 'top', 'the last level is the top tier')
assert.equal(tierOf('mid'), 'high', 'the second-to-last level is the high tier')
assert.equal(tierOf('low'), undefined, 'every other level leaves the accent alone')

const tree = render('high')
const ticks = collect(tree).filter((node) => node.type === 'button' && node.props['aria-pressed'] !== undefined)
assert.equal(ticks.length, efforts.length, 'one legend stop per declared level')

const rail = collect(tree).find((node) => String(node.props.className ?? '').split(' ').includes('dmp-slider'))
assert.ok(rail !== undefined, 'the slider root renders')
assert.equal(rail.props.style['--dmp-effort-at'], '100%', 'the root carries the thumb position')

console.log('modules ok')
