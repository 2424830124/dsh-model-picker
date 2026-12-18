/**
 * Direct checks for the popover geometry (`src/ui/anchor.js`).
 *
 * Both rules that used to break in the host are arithmetic: centring on the
 * trigger, and staying inside the scrolling ancestor so no horizontal scrollbar
 * appears. They are exported so they can be asserted here, without a DOM.
 */

import assert from 'node:assert/strict'
import { anchorLeft, panelWidthFor, createAnchoredPanel } from '../../src/ui/anchor.js'

const WIDE = { triggerLeft: 500, triggerWidth: 100, panelWidth: 200, viewport: 1200 }

// ---------------------------------------------------------------------------
// Centring: the panel's centre lands on the trigger's centre.
// ---------------------------------------------------------------------------
{
  assert.equal(anchorLeft(WIDE), 450, '(500 + 50) - 100')
  assert.equal(anchorLeft({ ...WIDE, origin: 700 }), -250, 'measured from the containing block')
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 500.4 }), 450, 'the result is a whole pixel')
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 501 }), 451)
}

// ---------------------------------------------------------------------------
// Viewport clamping: a margin on each side, never a panel hanging off an edge.
// ---------------------------------------------------------------------------
{
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 10 }), 8, 'left edge keeps the margin')
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 1150 }), 992, 'right edge: 1200 - 200 - 8')
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 1180, margin: 16 }), 984, 'the margin is configurable')

  // A panel wider than its room pins to the floor instead of collapsing.
  const narrow = { triggerLeft: 0, triggerWidth: 10, panelWidth: 268, viewport: 100 }
  assert.equal(anchorLeft(narrow), 8)
}

// ---------------------------------------------------------------------------
// The scrolling ancestor: a narrower bound wins over the viewport.
// ---------------------------------------------------------------------------
{
  const bounds = { left: 100, right: 600 }
  // Centred is 350, comfortably inside the scroller, so the scroller changes nothing.
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 400, bounds }), 350)
  // Pushed right: 580 - 50 - 100 = 430 > 600 - 200 - 8 = 392.
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 580, bounds }), 392)
  // Pushed left: 120 - 50 - 100 = -30 < 100 + 8 = 108.
  assert.equal(anchorLeft({ ...WIDE, triggerLeft: 120, bounds }), 108)

  // A scroller narrower than the panel keeps the panel at its left margin.
  assert.equal(
    anchorLeft({ ...WIDE, panelWidth: 600, bounds: { left: 700, right: 900 } }),
    708
  )
}

// ---------------------------------------------------------------------------
// Width: measured when known, capped fallback before the first measurement.
// ---------------------------------------------------------------------------
{
  assert.equal(panelWidthFor(322, 280, 1200), 322, 'the measured width wins')
  assert.equal(panelWidthFor(0, 280, 1200), 280)
  assert.equal(panelWidthFor(0, 280, 300), 268, 'never wider than the window minus 32')
  assert.equal(panelWidthFor(0, 280, 100), 68)
  assert.equal(panelWidthFor(0, 280, 20), 1, 'never zero or negative')
}


// An open panel must react to its own size, without section-count dependencies.
{
  const globals = ['window', 'ResizeObserver', 'getComputedStyle']
  const saved = globals.map((key) => Object.getOwnPropertyDescriptor(globalThis, key))
  const cells = []
  let at = 0
  let commits = []
  const listeners = new Map()
  const observers = []
  let triggerLeft = 900
  let triggerWidth = 34
  let panelWidth = 280
  let scrollerRight = 1000
  const scroller = { clientHeight: 500, parentElement: null, getBoundingClientRect: () => ({ left: 0, right: scrollerRight }) }
  const trigger = { parentElement: scroller, getBoundingClientRect: () => ({ left: triggerLeft, width: triggerWidth }) }
  const panel = { getBoundingClientRect: () => ({ width: panelWidth }), offsetParent: { getBoundingClientRect: () => ({ left: triggerLeft }) } }
  const commitEffect = (fn, deps) => {
    const index = at++
    const old = cells[index]
    if (!old || deps.some((value, i) => !Object.is(value, old.deps[i]))) {
      cells[index] = { deps, cleanup: null }
      commits.push(() => { old?.cleanup?.(); cells[index].cleanup = fn() })
    }
  }
  const React = {
    useState: (initial) => {
      const index = at++
      if (!(index in cells)) cells[index] = initial
      return [cells[index], (next) => { cells[index] = typeof next === "function" ? next(cells[index]) : next }]
    },
    useRef: (initial) => { const index = at++; return cells[index] ??= { current: initial } },
    useEffect: commitEffect,
    useLayoutEffect: commitEffect
  }
  const render = (open) => {
    at = 0
    const view = createAnchoredPanel(React, { open })
    view.ref.current = trigger
    view.panelRef.current = open ? panel : null
    return view
  }
  const flush = () => { const pending = commits; commits = []; for (const run of pending) run() }
  try {
    globalThis.window = { innerWidth: 1000, addEventListener: (event, fn) => listeners.set(event, fn), removeEventListener: (event) => listeners.delete(event) }
    globalThis.getComputedStyle = () => ({ overflowY: "auto" })
    globalThis.ResizeObserver = class {
      constructor(notify) { this.notify = notify; this.targets = []; this.disconnected = false; observers.push(this) }
      observe(node) { this.targets.push(node) }
      disconnect() { this.disconnected = true }
    }
    assert.equal(render(false).style.left, "-9999px")
    flush()
    render(true)
    flush()
    assert.equal(render(true).style.left, "-188px")
    assert.equal(observers.length, 1, "an open panel owns one size observer")
    assert.ok(observers[0].targets.includes(panel))
    assert.ok(observers[0].targets.includes(trigger))
    panelWidth = 480
    observers[0].notify()
    assert.equal(render(true).style.left, "-388px", "content growth reclamps immediately")
    panelWidth = 280
    observers[0].notify()
    assert.equal(render(true).style.left, "-188px", "content shrink restores its correct anchor")
    scrollerRight = 980
    observers[0].notify()
    assert.equal(render(true).style.left, "-208px", "scroll-container bounds still win")
    triggerLeft = 400
    observers[0].notify()
    assert.equal(render(true).style.left, "-123px")
    triggerWidth = 160
    observers[0].notify()
    assert.equal(render(true).style.left, "-60px", "host compact changes are remeasured too")
    render(false)
    flush()
    assert.equal(render(false).style.visibility, "hidden")
    assert.equal(observers[0].disconnected, true)
    assert.equal(listeners.size, 0, "closing removes the resize listener")
    observers[0].notify()
    assert.equal(render(false).style.left, "-9999px", "late callbacks cannot revive a closed panel")
    render(true)
    flush()
    assert.equal(observers.length, 2)
    render(false)
    flush()
    assert.equal(observers[1].disconnected, true)
  } finally {
    globals.forEach((key, index) => { if (saved[index]) Object.defineProperty(globalThis, key, saved[index]); else delete globalThis[key] })
  }
}

console.log('[model-picker] anchor.mjs: OK — geometry, live panel resizing and disposal')
