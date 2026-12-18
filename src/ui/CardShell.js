/**
 * The card frame every model card wears.
 *
 * A card used to be an all-or-nothing handoff: the picker either drew the whole
 * thing or the provider's plugin did, including the card edge, the fold button
 * and the chevron. Every contributed card therefore re-implemented that chrome,
 * and each re-implementation drifted a little (a text triangle instead of the
 * shared chevron, a second `dmp-card-body`, a different aria label).
 *
 * This module is the one frame: root, header, fold button, chevron, optional
 * header accessory (a renewal button and the like) and the body shell. The body
 * is a NODE, so the picker's generic rows and a contribution's richer body use
 * the same frame. Fold state stays with the picker: a folded card does not
 * render its body at all, so a contribution never sees `folded`.
 *
 * Pure by design — no hooks, no state — so `test/unit/cardshell.mjs` can assert
 * the element tree directly and both bodies can be swapped in one place.
 */

import { Chevron } from './Chevron.js'

/**
 * One card frame.
 *
 * @param opts.h - the React createElement of the runtime building this tree.
 * @param opts.card - `{ key, title }`; the key is the card's identity.
 * @param opts.folded - whether the body is hidden.
 * @param opts.searching - a search forces the card open and disables folding.
 * @param opts.headAccessory - optional node placed between the fold button and
 *   the chevron (a renewal control, a status dot).
 * @param opts.body - the body node, or an array of section nodes.
 * @param opts.t - `{ expand, collapse }` labels for the fold button.
 * @param opts.renderChevron - `(open) => node`; the shared chevron.
 * @param opts.onToggle - folds or unfolds this card.
 * @returns the card element.
 */
export function renderCardFrame({ h, card, folded, searching, headAccessory, body, t, renderChevron, onToggle }) {
  const title = card.title
  const head = [h('span', { key: 'name', className: 'dmp-card-head-text' }, title)]
  // Searching keeps every card open; the fold control becomes a plain header
  // rather than a button that looks interactive and does nothing.
  const headToggle = searching
    ? h('div', { className: 'dmp-card-head-toggle' }, head)
    : h('button', {
      type: 'button',
      className: 'dmp-card-head-toggle',
      'aria-expanded': !folded,
      title: folded ? t.expand : t.collapse,
      onClick: onToggle
    }, head)
  // The chevron repeats the toggle's action, so it is hidden from assistive tech
  // and skipped by tab: the titled toggle above already carries `aria-expanded`.
  const chevron = searching
    ? h('span', { className: 'dmp-card-chevron' }, renderChevron(!folded))
    : h('button', {
      type: 'button',
      className: 'dmp-card-chevron',
      'aria-hidden': 'true',
      tabIndex: -1,
      onClick: onToggle
    }, renderChevron(!folded))
  return h('div', {
    key: card.key,
    className: `dmp-card${folded ? ' dmp-card-folded' : ''}`,
    role: 'group',
    'aria-label': title
  },
    h('div', { className: 'dmp-card-head' }, headToggle, headAccessory ?? null, chevron),
    folded ? null : h('div', { className: 'dmp-card-body' }, body))
}

/**
 * One section inside a card body.
 *
 * The picker's generic body and a contribution's body both use this, so a
 * section label, the empty-state line and the spacing are identical whether or
 * not the provider contributed anything.
 *
 * @param opts.h - the React createElement of the runtime building this tree.
 * @param opts.section - `{ group, label }`; `group.id` keys the node.
 * @param opts.label - the caption to show, or null for none.
 * @param opts.showEmpty - draw the empty line when there are no children.
 * @param opts.emptyText - the empty line's text (the contribution decides).
 * @param opts.children - the rows to place under the caption.
 * @returns the section element.
 */
export function renderSectionBlock({ h, section, label, showEmpty = false, emptyText = '', children }) {
  const rows = children ?? []
  return h('div', { key: section.group.id, className: 'dmp-card-section' },
    label === null || label === undefined
      ? null
      : h('div', { className: 'dmp-card-section-label' }, label),
    showEmpty && rows.length === 0
      ? h('div', { className: 'dmp-card-empty' }, emptyText)
      : null,
    rows)
}
