/**
 * The reasoning control's rules, as pure functions.
 *
 * The component used to compute all of this inline: which accent a level takes,
 * how much exhaust it gets, where its stop sits, how many particles are drawn.
 * None of that needs React or the DOM, and getting any of it wrong is a silent
 * visual bug — so the rules live here and `test/unit/effort.mjs` asserts them.
 */

/**
 * Which accent a reasoning level uses, as a string the stylesheet matches on.
 *
 * The two highest stops are the only ones that differ: `top` (the last) takes the
 * violet, `high` (the one before) the amber. Every other level — and the single-level
 * case — returns undefined, which is what leaves the default blue in place and makes
 * the two marked stops read as "above normal" rather than as two arbitrary colours in
 * a five-colour ramp.
 *
 * It lives at module scope because it is shared: the slider marks itself with it, and
 * so does the composer trigger, which renders outside this component's subtree.
 *
 * @param index - the level's position, 0-based.
 * @param count - how many levels the model declares.
 * @returns 'top' | 'high' | undefined
 */
export function tierFor(index, count) {
  if (count <= 1) return undefined
  if (index === count - 1) return 'top'
  if (index === count - 2) return 'high'
  return undefined
}

/**
 * How much of the exhaust a level gets.
 *
 * The amount of work a level asks for is the one thing the control is saying, so
 * the exhaust scales with it and the spread between the ends is deliberately wide:
 * the lowest level emits a handful of squares barely past the knob, the highest
 * emits the whole table and throws them roughly three times as far. A narrow range
 * (the first version went 0.28..1.00) made every level look the same at a glance.
 *
 * @param index - the level's position, 0-based.
 * @param count - how many levels the model declares.
 * @returns `{ share, reach }`, both 0..1.
 */
export const exhaustFor = (index, count) => {
  if (count <= 1) return { share: 0.5, reach: 0.5 }
  const at = index / (count - 1)
  // The curve is EASED rather than linear so the ends separate visually, and the
  // floor is low enough that the lowest level is a scatter of a few squares rather
  // than a plume. The reach tops out at 1.0 (the table's own distances) so the
  // furthest level still lands inside the rail rather than being clipped by it.
  const eased = at * at
  return { share: 0.08 + eased * 0.92, reach: 0.22 + at * 0.78 }
}

/**
 * Where a stop sits along the rail, as a CSS percentage.
 *
 * A single-level model keeps its only stop in the middle: pinning it to 0% put
 * the knob against the left cap, which reads as "this control is at its lowest"
 * even though there is nothing to be lower than.
 *
 * @param at - the stop's position, 0-based.
 * @param count - how many stops the model declares.
 * @returns a percentage string for `left`.
 */
export function positionOf(at, count) {
  if (count <= 1) return '50%'
  return `${(at / (count - 1)) * 100}%`
}

/**
 * How many of the exhaust table's entries a level renders.
 *
 * The floor of two keeps even the lowest level's emitter from being empty: an
 * emitter with no children is invisible, and the exhaust is the one thing that
 * says "this level does some work".
 *
 * @param share - 0..1, from `exhaustFor`.
 * @param total - entries in the table.
 * @returns a count in `2..total`.
 */
export function particleCount(share, total) {
  return Math.max(2, Math.round(total * share))
}

/**
 * Whether the level is the top stop, the only one that draws the trail.
 *
 * The trail marks the ceiling of the scale. Drawing it everywhere (the first
 * version) left nothing for the top level to escalate to.
 *
 * @param index - the level's position, 0-based.
 * @param count - how many levels the model declares.
 * @returns true for the last stop of a multi-level scale.
 */
export function hasTrail(index, count) {
  return count > 1 && index === count - 1
}
