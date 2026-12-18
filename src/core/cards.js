/**
 * The cards the model list is drawn from.
 *
 * A card is "the thing the user thinks of as one product": providers registered
 * by the same plugin share a package prefix (`@huai_xin/dsh-workbuddy/cn` vs
 * `/intl`), and those are exactly the two deployments a user compares side by
 * side. Everything about that mapping lives here — grouping, title, section
 * captions, ordering, search and name sorting — so the component only has to
 * render what this module returns.
 *
 * Nothing here touches React, the catalogue service or the DOM: `cardsFor` is a
 * pure function of `(groups, query)`, which makes the six rules below testable
 * without mounting a picker.
 */
import { rankByName } from './rank.js'
import { orderByProvider } from './order.js'


/**
 * The card a provider belongs to.
 *
 * Providers registered by the SAME plugin share a package prefix in their id
 * (`@huai_xin/dsh-workbuddy/cn` vs `/intl`), and that is exactly the pair a user
 * thinks of as one thing: two deployments of one product, listed side by side.
 * Grouping by that prefix rather than by a hard-coded id means any provider
 * plugin that registers several routes gets one card, and this file never has
 * to know the plugin's name.
 *
 * An id without a slash is its own card, which is the ordinary case.
 *
 * @param providerId - the catalogue's provider id.
 * @returns the grouping key: the package prefix, or the id itself.
 */
export function cardKeyOf(providerId) {
  const at = String(providerId ?? '').lastIndexOf('/')
  return at > 0 ? providerId.slice(0, at) : providerId
}

/** Longest common prefix of two strings, used to name a merged card. */
function commonPrefix(left, right) {
  const limit = Math.min(left.length, right.length)
  let at = 0
  while (at < limit && left.charAt(at) === right.charAt(at)) at += 1
  return left.slice(0, at)
}

/** Trim separators and brackets from both ends of a label fragment. */
function trimFragment(text) {
  return String(text ?? '')
    .replace(/^[\s([{（【·:：\-—]+/u, '')
    .replace(/[\s)\]}）】([{（【·:：\-—]+$/u, '')
}

/** The name a provider is drawn with: its display name, else its id. */
function nameOf(group) {
  return group?.name ?? group?.id
}

/**
 * Order model rows by the name they are drawn with.
 *
 * The catalogue's order is whatever the provider registered, and two
 * deployments of one product register theirs independently: the same model sat
 * at a different height in each tab, which reads as "these are different lists"
 * rather than as one list with different availability. Sorting happens per
 * section, so the two tabs line up row for row.
 *
 * `numeric` keeps V3.9 before V3.10 instead of after it; `base` stops the order
 * from depending on capitalisation. A search result keeps its relevance order —
 * this is only for the unsearched list.
 */
function sortByModelName(models) {
  const textOf = (model) => String(model?.name ?? model?.label ?? model?.id ?? '')
  return [...models].sort((left, right) => textOf(left).localeCompare(textOf(right), undefined,
    { numeric: true, sensitivity: 'base' }))
}

/**
 * The title of one card.
 *
 * A single-provider card is simply that provider's name. A merged card shows
 * what its deployments have in common (`WorkBuddy`, for `WorkBuddy (Mainland)`
 * and `WorkBuddy (Overseas)`), because the differing half of each name is the
 * section caption. If the names share nothing usable, the first deployment's
 * name — else the package prefix — stands in, so a card always has a heading.
 */
function titleOf(key, sections) {
  if (sections.length === 1) return nameOf(sections[0].group)
  const shared = sections
    .map((section) => nameOf(section.group))
    .reduce((left, right) => commonPrefix(String(left ?? ''), String(right ?? '')))
  const trimmed = trimFragment(shared)
  return trimmed.length > 0 ? trimmed : nameOf(sections[0].group) ?? key
}

/**
 * The caption on one section of a merged card.
 *
 * The part of the provider's own display name the shared title does not already
 * say — "Mainland" under a "WorkBuddy" header. It is derived from the names the
 * catalogue supplies, so this module still knows no provider by name; a
 * provider that wants a better caption (a translated deployment name, say)
 * contributes its own card.
 */
function labelOf(section, title) {
  const full = nameOf(section.group)
  const rest = trimFragment(String(full ?? '').startsWith(title) ? String(full).slice(title.length) : full)
  return rest.length > 0 ? rest : section.group.id
}

/** Rank and sort one provider's models for the current query. */
function rowsFor(group, query) {
  const ranked = rankByName(
    (group.models ?? []).map((model) => ({
      ...model,
      label: typeof model.label === 'string' ? model.label : model.id
    })),
    query
  )
  // Without a query the rows are listed by NAME, not by catalogue order: two
  // deployments of one product register their catalogues independently, so the
  // same model used to sit at a different height depending on which tab was
  // open — which reads as "these are different lists".
  return query.length > 0 ? ranked : sortByModelName(ranked)
}

/**
 * Build the model list's view model.
 *
 * @param groups - the catalogue groups, in catalogue order.
 * @param rawQuery - the search box's text, trimmed here so callers cannot
 *   forget; an empty query means "list everything, sorted by name".
 * @returns cards in provider order, each `{ key, title, sections }`, where a
 *   section is `{ group, label, models }`. Cards and sections with no models are
 *   omitted: an empty card would be a heading over nothing. Fold state and the
 *   active deployment are view state and live in the component.
 */
export function cardsFor(groups, rawQuery = '') {
  const query = String(rawQuery ?? '').trim()
  const byKey = new Map()
  const cards = []
  for (const group of groups ?? []) {
    const models = rowsFor(group, query)
    if (models.length === 0) continue
    const key = cardKeyOf(group.id)
    let card = byKey.get(key)
    if (card === undefined) {
      card = { key, sections: [] }
      byKey.set(key, card)
      cards.push(card)
    }
    card.sections.push({ group, models })
  }
  // Provider order, not catalogue order — and it holds while searching too, so
  // a card does not jump around as the query narrows the list to it.
  return orderByProvider(cards, (card) => card.key).map((card) => {
    const title = titleOf(card.key, card.sections)
    return {
      key: card.key,
      title,
      sections: card.sections.map((section) => ({
        group: section.group,
        label: labelOf(section, title),
        models: section.models
      }))
    }
  })
}