/**
 * Direct checks for the model list's view model (`src/core/cards.js`).
 *
 * These rules used to live inside the picker component, where the only way to
 * observe them was to render a panel and read the DOM: grouping by package
 * prefix, the merged card's title and section captions, provider order, name
 * sorting and search all ran in `useMemo`s. `cardsFor` is a pure function of
 * `(groups, query)`, so each rule is asserted here on its own — no React, no
 * DOM, no catalogue service.
 */

import assert from 'node:assert/strict'
import { cardsFor, cardKeyOf } from '../../src/core/cards.js'

/** A catalogue group; `models` are given as [id, name] pairs. */
function group(id, name, models = []) {
  return { id, name, models: models.map(([modelId, modelName]) => ({ id: modelId, name: modelName })) }
}

// ---------------------------------------------------------------------------
// A provider's card is its package prefix.
// ---------------------------------------------------------------------------
{
  assert.equal(cardKeyOf('@huai_xin/dsh-workbuddy/cn'), '@huai_xin/dsh-workbuddy')
  assert.equal(cardKeyOf('@huai_xin/dsh-workbuddy/intl'), '@huai_xin/dsh-workbuddy')
  assert.equal(cardKeyOf('deepseek-official'), 'deepseek-official')
  assert.equal(cardKeyOf(''), '')
  assert.equal(cardKeyOf(undefined), undefined)
}

// ---------------------------------------------------------------------------
// Two deployments of one product are one card: shared title, caption per tab.
// ---------------------------------------------------------------------------
{
  const cards = cardsFor([
    group('@huai_xin/dsh-workbuddy/cn', 'WorkBuddy (Mainland)', [['m1', 'M1']]),
    group('@huai_xin/dsh-workbuddy/intl', 'WorkBuddy (Overseas)', [['m2', 'M2']])
  ])
  assert.equal(cards.length, 1)
  assert.equal(cards[0].key, '@huai_xin/dsh-workbuddy')
  assert.equal(cards[0].title, 'WorkBuddy')
  assert.deepEqual(cards[0].sections.map((section) => section.label), ['Mainland', 'Overseas'])
  assert.deepEqual(cards[0].sections.map((section) => section.models.length), [1, 1])
}

// A single provider's card is just its name; there is no caption to show.
{
  const [card] = cardsFor([group('deepseek-official', 'DeepSeek', [['v4', 'V4']])])
  assert.equal(card.title, 'DeepSeek')
  assert.equal(card.sections.length, 1)
}

// Names that share nothing usable still leave a heading (first name, else key).
{
  const [card] = cardsFor([
    group('pkg/a', 'Alpha', [['a1', 'A1']]),
    group('pkg/b', 'Beta', [['b1', 'B1']])
  ])
  assert.equal(card.title, 'Alpha')
  // With no shared prefix the title IS the first name, so its own caption has
  // nothing left to say and falls back to the provider id (same as before the
  // move: sectionLabel's empty-fragment fallback).
  assert.deepEqual(card.sections.map((section) => section.label), ['pkg/a', 'Beta'])
}

// ---------------------------------------------------------------------------
// Card order: pinned WorkBuddy, then the shipped two, then catalogue order.
// ---------------------------------------------------------------------------
{
  const cards = cardsFor([
    group('zeta', 'Zeta', [['z1', 'Z']]),
    group('deepseek-official', 'DeepSeek', [['o1', 'O']]),
    group('@huai_xin/dsh-workbuddy/cn', 'WorkBuddy', [['w1', 'W']]),
    group('deepseek-account', 'DeepSeek Account', [['a1', 'A']]),
    group('alpha', 'Alpha', [['x1', 'X']])
  ])
  assert.deepEqual(cards.map((card) => card.key), [
    '@huai_xin/dsh-workbuddy', 'deepseek-account', 'deepseek-official', 'zeta', 'alpha'
  ])
}

// The order also holds while searching (cards must not jump as the query narrows).
{
  const cards = cardsFor([
    group('zeta', 'Zeta', [['z1', 'Zeta Flash']]),
    group('@huai_xin/dsh-workbuddy/cn', 'WorkBuddy', [['w1', 'WorkBuddy Flash']])
  ], 'flash')
  assert.deepEqual(cards.map((card) => card.key), ['@huai_xin/dsh-workbuddy', 'zeta'])
}

// ---------------------------------------------------------------------------
// Rows: sorted by name without a query, relevance order with one.
// ---------------------------------------------------------------------------
{
  const [card] = cardsFor([group('g', 'G', [
    ['v310', 'V3.10'], ['v39', 'V3.9'], ['banana', 'Banana'], ['apple', 'Apple']
  ])])
  assert.deepEqual(card.sections[0].models.map((model) => model.id),
    ['apple', 'banana', 'v39', 'v310'])
}

{
  const cards = cardsFor([
    group('deepseek', 'DeepSeek', [['d1', 'V4.1-Flash'], ['d2', 'V4.1-Pro']]),
    group('other', 'Other', [['o1', 'GPT-6.1-Sol']])
  ], 'gpt61')
  assert.deepEqual(cards.map((card) => card.key), ['other'])
  assert.equal(cards[0].sections[0].models[0].id, 'o1')
}

// The query is trimmed here, so a stray space is not an empty search either.
{
  const trimmed = cardsFor([group('g', 'G', [['a', 'Alpha'], ['b', 'Beta']])], '  beta  ')
  assert.deepEqual(trimmed[0].sections[0].models.map((model) => model.id), ['b'])
}

// ---------------------------------------------------------------------------
// Empty groups carry no card and no section: a heading over nothing is noise.
// ---------------------------------------------------------------------------
{
  assert.deepEqual(cardsFor([group('empty', 'Empty', [])]), [])
  const cards = cardsFor([
    group('a', 'A', [['a1', 'A1']]),
    group('b', 'B', [])
  ])
  assert.deepEqual(cards.map((card) => card.key), ['a'])
}

// A section's shape is the picker's contract: the raw catalogue group (for the
// callbacks that submit a selection) plus the rows it should draw.
{
  const [card] = cardsFor([group('g', 'G', [['m', 'Model']])])
  assert.deepEqual(Object.keys(card.sections[0]).sort(), ['group', 'label', 'models'])
  assert.equal(card.sections[0].group.id, 'g')
  assert.equal(card.sections[0].models[0].name, 'Model')
  // `label` is the ranking key rankByName reads; it defaults to the id.
  assert.equal(card.sections[0].models[0].label, 'm')
}

// No empty section ever reaches a card, and the catalogue is never mutated:
// rows are copied before sorting, so a caller re-reading its groups sees the
// service's order, not the view's.
{
  const catalogue = [
    group('pack-one', 'Pack One', [['b', 'Bee'], ['a', 'Ay']]),
    group('pack-two', 'Pack Two', [])
  ]
  const before = JSON.parse(JSON.stringify(catalogue))
  const cards = cardsFor(catalogue)
  assert.equal(cards.length, 1, 'the model-less group contributes no card')
  for (const card of cards) {
    for (const section of card.sections) {
      assert.ok(section.models.length > 0, 'no card carries an empty section')
    }
  }
  assert.deepEqual(catalogue, before, 'cardsFor leaves the catalogue untouched')
}

console.log('[model-picker] cards.mjs: OK — 卡片分组/标题/排序/搜索规则已校验')
