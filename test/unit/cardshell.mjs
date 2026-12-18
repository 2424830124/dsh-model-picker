// The card frame and section block: the two pieces of chrome every card wears,
// local or contributed. They are pure functions of their inputs, so the element
// tree can be asserted directly — no React, no DOM.
import assert from 'node:assert/strict'
import { renderCardFrame, renderSectionBlock } from '../../src/ui/CardShell.js'

const h = (type, props, ...children) => ({
  type,
  key: props?.key,
  props: { ...(props ?? {}), children: children.flat(Infinity) }
})

const classOf = (node) => String(node.props.className ?? '')
const hasClass = (node, name) => classOf(node).split(' ').includes(name)
const find = (node, name) => {
  if (node === null || typeof node !== 'object') return null
  if (hasClass(node, name)) return node
  for (const child of node.props.children ?? []) {
    const hit = find(child, name)
    if (hit) return hit
  }
  return null
}
const childrenOf = (node) => (node.props.children ?? []).filter((child) => child && typeof child === 'object')
const renderChevron = (open) => ({ type: 'svg', props: { 'data-open': open } })
const t = { expand: '展开', collapse: '收起' }

// ---- frame -----------------------------------------------------------------
{
  const card = renderCardFrame({
    h,
    card: { key: 'pkg/a', title: 'Alpha' },
    folded: false,
    searching: false,
    headAccessory: null,
    body: h('div', { 'data-body': '' }),
    t,
    renderChevron,
    onToggle: () => {}
  })
  assert.equal(card.key, 'pkg/a', 'the frame carries the card key, so list reconciliation stays per card')
  assert.equal(card.props.role, 'group')
  assert.equal(card.props['aria-label'], 'Alpha')
  assert.ok(hasClass(card, 'dmp-card'))
  assert.equal(hasClass(card, 'dmp-card-folded'), false)

  const head = find(card, 'dmp-card-head')
  assert.ok(head, 'the header is part of the frame')
  // A null accessory is dropped rather than rendered as an empty cell.
  assert.equal(childrenOf(head).length, 2, 'toggle and chevron, with no accessory slot')
  assert.equal(childrenOf(head)[1].props.className, 'dmp-card-chevron', 'the chevron closes the row')
  const toggle = find(card, 'dmp-card-head-toggle')
  assert.equal(toggle.type, 'button', 'an open card folds by clicking its header')
  assert.equal(toggle.props['aria-expanded'], true)
  assert.ok(find(card, 'dmp-card-body'), 'an open card renders its body')
  assert.ok(find(card, 'dmp-card-chevron').props.children[0].props['data-open'], 'the chevron points at the open state')
}

{
  const card = renderCardFrame({
    h,
    card: { key: 'a', title: 'A' },
    folded: true,
    searching: false,
    headAccessory: null,
    body: h('div', { 'data-body': '' }),
    t,
    renderChevron,
    onToggle: () => {}
  })
  assert.ok(hasClass(card, 'dmp-card-folded'))
  assert.equal(find(card, 'dmp-card-body'), null, 'a folded card does not render the body at all')
  assert.equal(find(card, 'dmp-card-head-toggle').props['aria-expanded'], false)
  assert.equal(find(card, 'dmp-card-chevron').props.children[0].props['data-open'], false)
}

{
  const card = renderCardFrame({
    h,
    card: { key: 'a', title: 'A' },
    folded: false,
    searching: true,
    headAccessory: h('button', { 'data-accessory': '' }),
    body: h('div', { 'data-body': '' }),
    t,
    renderChevron,
    onToggle: () => {}
  })
  const head = find(card, 'dmp-card-head')
  assert.equal(find(card, 'dmp-card-head-toggle').type, 'div',
    'searching forces every card open, so the header is not a fold control')
  assert.equal(find(card, 'dmp-card-chevron').type, 'span',
    'and the chevron is not a button that would do nothing')
  const parts = childrenOf(head)
  assert.ok(parts.some((child) => String(child.props['data-accessory'] ?? '') === ''),
    'the header accessory sits in the header')
  assert.equal(parts[parts.length - 1].props.className, 'dmp-card-chevron', 'the chevron always closes the row')
}

// ---- section ---------------------------------------------------------------
{
  const section = renderSectionBlock({
    h,
    section: { group: { id: 'g1' }, label: 'Mainland' },
    label: 'Mainland',
    showEmpty: false,
    emptyText: '暂无可用模型',
    children: [h('button', { 'data-row': 'y' })]
  })
  assert.equal(section.key, 'g1', 'the section is keyed by provider id')
  assert.ok(hasClass(section, 'dmp-card-section'))
  assert.equal(find(section, 'dmp-card-section-label').props.children[0], 'Mainland')
  assert.equal(find(section, 'dmp-card-empty'), null, 'no empty line when rows exist')
  assert.ok(section.props.children.some((c) => c?.props?.['data-row'] === 'y'))
}

{
  const section = renderSectionBlock({
    h,
    section: { group: { id: 'g2' }, label: 'Overseas' },
    label: null,
    showEmpty: true,
    emptyText: '暂无可用模型',
    children: []
  })
  assert.equal(find(section, 'dmp-card-section-label'), null, 'no caption when this is the only section')
  const empty = find(section, 'dmp-card-empty')
  assert.equal(empty.props.children[0], '暂无可用模型', 'a contribution can ask for the empty line')
}

{
  const section = renderSectionBlock({
    h,
    section: { group: { id: 'g3' }, label: 'X' },
    label: 'X',
    showEmpty: false,
    emptyText: '暂无可用模型',
    children: []
  })
  assert.equal(find(section, 'dmp-card-empty'), null,
    'the generic path never draws an empty line: cardsFor drops empty groups first')
}

console.log('cardshell.mjs OK')
