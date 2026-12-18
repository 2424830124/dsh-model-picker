/**
 * Direct checks for the reasoning control's rules (`src/core/effort.js`) and its
 * exhaust tables (`src/ui/exhaust.js`).
 *
 * Every rule here used to be computed inside the component, where a wrong number
 * is a silent visual bug. Exported, they can be asserted without rendering.
 */

import assert from 'node:assert/strict'
import { exhaustFor, hasTrail, particleCount, positionOf, tierFor } from '../../src/core/effort.js'
import { EMIT, TRAIL } from '../../src/ui/exhaust.js'

// ---------------------------------------------------------------------------
// tierFor: only the highest two levels get their own colour.
// ---------------------------------------------------------------------------
{
  assert.equal(tierFor(0, 1), undefined, 'a single level has no ‘above normal’')
  assert.equal(tierFor(0, 2), 'high')
  assert.equal(tierFor(1, 2), 'top')
  assert.equal(tierFor(0, 5), undefined)
  assert.equal(tierFor(2, 5), undefined)
  assert.equal(tierFor(3, 5), 'high')
  assert.equal(tierFor(4, 5), 'top')
}

// ---------------------------------------------------------------------------
// exhaustFor: the ends are far apart, and the top level uses the whole table.
// ---------------------------------------------------------------------------
{
  assert.deepEqual(exhaustFor(0, 1), { share: 0.5, reach: 0.5 })
  const low = exhaustFor(0, 5)
  assert.equal(low.share, 0.08, 'the floor: a few squares, barely past the knob')
  assert.equal(low.reach, 0.22)
  assert.deepEqual(exhaustFor(4, 5), { share: 1, reach: 1 }, 'the top uses the table unshortened')

  let previous = { share: 0, reach: 0 }
  for (let index = 0; index < 5; index += 1) {
    const next = exhaustFor(index, 5)
    assert.ok(next.share > previous.share, 'share rises with the level')
    assert.ok(next.reach > previous.reach, 'reach rises with the level')
    previous = next
  }
  assert.ok(exhaustFor(3, 5).share < 0.75, 'the eased curve holds the middle levels back until the top')
}

// ---------------------------------------------------------------------------
// positionOf: the stops span the track; a single stop sits in the middle.
// ---------------------------------------------------------------------------
{
  assert.equal(positionOf(0, 1), '50%')
  assert.equal(positionOf(0, 5), '0%')
  assert.equal(positionOf(2, 5), '50%')
  assert.equal(positionOf(4, 5), '100%')
  assert.ok(positionOf(1, 4).startsWith('33.3'), 'fractional positions keep their precision')
}

// ---------------------------------------------------------------------------
// particleCount: a slice of the table, never empty.
// ---------------------------------------------------------------------------
{
  assert.equal(particleCount(1, EMIT.length), EMIT.length)
  assert.equal(particleCount(0.5, 56), 28)
  assert.equal(particleCount(0.08, 56), 4)
  assert.equal(particleCount(0, 56), 2, 'the lowest level still draws a couple')
}

// ---------------------------------------------------------------------------
// hasTrail: the ceiling of the scale, and only the last stop of a real range.
// ---------------------------------------------------------------------------
{
  assert.equal(hasTrail(0, 1), false)
  assert.equal(hasTrail(0, 2), false)
  assert.equal(hasTrail(1, 2), true)
  assert.equal(hasTrail(3, 5), false)
  assert.equal(hasTrail(4, 5), true)
}

// ---------------------------------------------------------------------------
// The tables' own invariants: the first entries already cover the cross-section,
// so slicing them for a low level never stacks every square on the centre line.
// ---------------------------------------------------------------------------
{
  assert.ok(EMIT.length >= 18, 'enough entries for the top level to read as a plume')
  const firstSix = EMIT.slice(0, 6)
  assert.ok(firstSix.some((particle) => particle.dy0 > 0), 'spawns below the centre line')
  assert.ok(firstSix.some((particle) => particle.dy0 < 0), 'and above it')
  for (const particle of EMIT) {
    assert.ok(Number.isFinite(particle.dy0) && Math.abs(particle.dy0) <= 12, 'dy0 stays inside the knob')
    assert.ok(particle.dx < 0, 'the exhaust leaves to the left')
    assert.ok([3, 4].includes(particle.sz), 'squares are one of two sizes')
    assert.ok([0, 45, 90].includes(particle.rot), 'rotations are quarter turns')
  }

  assert.equal(TRAIL.length, 9)
  assert.equal(TRAIL[4].off, 0)
  assert.equal(TRAIL[0].off, -TRAIL[8].off, 'the sheet of streaks is symmetric')
  for (let at = 1; at < TRAIL.length; at += 1) {
    assert.ok(TRAIL[at].off > TRAIL[at - 1].off, 'evenly spaced top to bottom')
  }
}

console.log('[model-picker] effort.mjs: OK — 档位配色、排气、位置、粒子数与表格不变量已校验')
