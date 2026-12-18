/**
 * The slider's exhaust tables.
 *
 * Pure data, kept out of the component so the render tree reads as geometry and
 * the numbers stay in one place. `EMIT` is hand-written, never generated: its
 * `dy0` alternates up/down so that taking the FIRST N entries always covers the
 * knob's whole cross-section, and the levels only ever slice the table.
 */
/**
 * The exhaust table.
 *
 * Fixed numbers, never `Math.random()`: a render has to be pure, and the stream
 * must look identical every time the panel opens.
 *
 * `dy0` is what makes the particles leave the knob's whole CROSS-SECTION rather
 * than one point in its centre — it spreads the spawn points down the knob's
 * height. `dx` / `dy` / `sz` / `rot` stop the squares from marching in step, and
 * the per-particle `--i` turns one keyframe into a continuous stream (see the
 * negative `animation-delay` in the stylesheet).
 *
 * The entries are ordered so that taking the FIRST N of them always gives a spread
 * across the whole cross-section: the level only ever slices this table, it never
 * reorders it. `dy0` therefore alternates up/down rather than counting from -11 to
 * 11, which would leave a low level emitting only from the top edge.
 */
export const EMIT = [
  { dy0: 0, dx: -143, dy: 1, sz: 3, rot: 0 },
  { dy0: -8, dx: -118, dy: -4, sz: 4, rot: 45 },
  { dy0: 8, dx: -124, dy: 5, sz: 3, rot: 90 },
  { dy0: -4, dx: -98, dy: -2, sz: 4, rot: 0 },
  { dy0: 4, dx: -108, dy: 3, sz: 4, rot: 45 },
  { dy0: -11, dx: -130, dy: -6, sz: 3, rot: 90 },
  { dy0: 11, dx: -136, dy: 7, sz: 3, rot: 0 },
  { dy0: -2, dx: -88, dy: -1, sz: 3, rot: 45 },
  { dy0: 2, dx: -95, dy: 2, sz: 4, rot: 0 },
  { dy0: -6, dx: -150, dy: -3, sz: 3, rot: 90 },
  { dy0: 6, dx: -114, dy: 4, sz: 4, rot: 45 },
  { dy0: -9, dx: -104, dy: -5, sz: 3, rot: 0 },
  { dy0: 9, dx: -128, dy: 6, sz: 3, rot: 90 },
  { dy0: -1, dx: -91, dy: 0, sz: 4, rot: 45 },
  { dy0: 1, dx: -101, dy: 1, sz: 3, rot: 0 },
  { dy0: -5, dx: -110, dy: -2, sz: 4, rot: 90 },
  { dy0: 5, dx: -121, dy: 3, sz: 3, rot: 0 },
  { dy0: -3, dx: -85, dy: -1, sz: 3, rot: 45 },
  // A second pass over the same cross-section, offset in time by the per-particle
  // delay: it doubles the density without making the stream look striped, and gives
  // the high levels enough material to read as a real plume.
  { dy0: -10, dx: -108, dy: -5, sz: 3, rot: 0 },
  { dy0: 10, dx: -104, dy: 5, sz: 3, rot: 45 },
  { dy0: -7, dx: -140, dy: -3, sz: 4, rot: 90 },
  { dy0: 7, dx: -134, dy: 4, sz: 4, rot: 0 },
  { dy0: -5, dx: -95, dy: -2, sz: 3, rot: 45 },
  { dy0: 5, dx: -91, dy: 2, sz: 3, rot: 90 },
  { dy0: -12, dx: -128, dy: -6, sz: 3, rot: 0 },
  { dy0: 12, dx: -121, dy: 6, sz: 3, rot: 45 },
  { dy0: -3, dx: -146, dy: -1, sz: 4, rot: 90 },
  { dy0: 3, dx: -143, dy: 1, sz: 4, rot: 0 },
  { dy0: -1, dx: -101, dy: 0, sz: 3, rot: 45 },
  { dy0: 1, dx: -98, dy: 0, sz: 3, rot: 0 },
  // A third pass. The high levels need enough material to read as a dense plume
  // rather than a sparse spray, and because only a slice of this table is rendered
  // the extra entries cost the low levels nothing. The timing stagger in the
  // stylesheet spreads every pass out, so density rises without banding.
  { dy0: -9, dx: -114, dy: -4, sz: 4, rot: 0 },
  { dy0: 9, dx: -110, dy: 4, sz: 3, rot: 45 },
  { dy0: -4, dx: -136, dy: -2, sz: 3, rot: 90 },
  { dy0: 4, dx: -130, dy: 2, sz: 4, rot: 0 },
  { dy0: -11, dx: -124, dy: -5, sz: 3, rot: 45 },
  { dy0: 11, dx: -118, dy: 5, sz: 3, rot: 90 },
  { dy0: -6, dx: -95, dy: -3, sz: 4, rot: 0 },
  { dy0: 6, dx: -91, dy: 3, sz: 3, rot: 45 },
  { dy0: -2, dx: -140, dy: -1, sz: 3, rot: 90 },
  { dy0: 2, dx: -134, dy: 1, sz: 4, rot: 0 },
  { dy0: -8, dx: -104, dy: -4, sz: 3, rot: 45 },
  { dy0: 8, dx: -101, dy: 4, sz: 3, rot: 90 },
  // A fourth pass, different seam. Each pass re-covers the same cross-section at a
  // different spacing so the stream stays dense instead of clumping into bands; the
  // per-particle delay in the stylesheet then interleaves all four.
  { dy0: -10, dx: -121, dy: -5, sz: 3, rot: 0 },
  { dy0: 10, dx: -114, dy: 5, sz: 4, rot: 45 },
  { dy0: -5, dx: -143, dy: -2, sz: 3, rot: 90 },
  { dy0: 5, dx: -136, dy: 2, sz: 3, rot: 0 },
  { dy0: -12, dx: -108, dy: -6, sz: 3, rot: 45 },
  { dy0: 12, dx: -104, dy: 6, sz: 3, rot: 90 },
  { dy0: -7, dx: -128, dy: -3, sz: 4, rot: 0 },
  { dy0: 7, dx: -124, dy: 3, sz: 3, rot: 45 },
  { dy0: -1, dx: -88, dy: 0, sz: 4, rot: 90 },
  { dy0: 1, dx: -91, dy: 0, sz: 3, rot: 0 },
  { dy0: -9, dx: -134, dy: -4, sz: 3, rot: 45 },
  { dy0: 9, dx: -130, dy: 4, sz: 4, rot: 90 },
  { dy0: -4, dx: -98, dy: -2, sz: 3, rot: 0 },
  { dy0: 4, dx: -95, dy: 2, sz: 3, rot: 45 },
  { dy0: -11, dx: -118, dy: -5, sz: 4, rot: 90 },
  { dy0: 11, dx: -110, dy: 5, sz: 3, rot: 0 },
  { dy0: -3, dx: -150, dy: -1, sz: 3, rot: 45 },
  { dy0: 3, dx: -140, dy: 1, sz: 4, rot: 90 }
]

/**
 * The streaks left behind the squares.
 *
 * These read as a SHEET of parallel lines, not as a wedge: every streak is the same
 * length and the same opacity, and they are evenly spaced down the knob's full
 * height. An earlier version tapered them (long in the middle, short at the edges)
 * so the silhouette converged on the knob like a flame, which is not what the bar
 * should look like — the exhaust leaves the whole cross-section at once.
 *
 * The trail is reserved for the TOP level only (see `withTrail` below): it marks the
 * ceiling of the scale, and drawing it at every level left nothing to escalate to.
 *
 * `off` is a PIXEL offset from the knob's centre line, not a percentage: the emitter
 * is a zero-height box, so a percentage resolves against zero and stacks every
 * streak on the centre. The spread covers the knob's diameter (28px) edge to edge.
 */
export const TRAIL = [
  { off: -12 }, { off: -9 }, { off: -6 }, { off: -3 },
  { off: 0 },
  { off: 3 }, { off: 6 }, { off: 9 }, { off: 12 }
]