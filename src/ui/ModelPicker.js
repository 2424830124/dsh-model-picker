import { cardsFor } from '../core/cards.js'
import { createFoldStore, isFolded } from './fold.js'
import { Chevron } from './Chevron.js'
import { createAnchoredPanel } from './anchor.js'
import { tierFor } from '../core/effort.js'
import { effortLabelOf, isCurrentModel, isSwappingModel, resolveEffort } from '../core/selection.js'
import { createSelectionFlow } from '../core/submission.js'
import { createEffortSlider } from './EffortSlider.js'
import { CSS } from './styles.js'
import { createUseLocale, createUseSnapshot } from './observe.js'
import { renderCardFrame, renderSectionBlock } from './CardShell.js'


/**
 * The child slot a provider plugin contributes a model card into.
 *
 * The picker declares this child on its own `conversation.input.model`
 * registration and renders it per card with `renderSlot`, passing the card's
 * prepared data and callbacks as the owner props. A provider plugin (today
 * WorkBuddy) registers a contribution against this key and renders its own
 * card; a card with no matching contribution falls back to the generic card
 * this file draws.
 *
 * The key is deliberately NOT one of the children the shipped occupant
 * declares (`label` / `options` / `pane`): a child declaration is exclusive
 * per key, and reusing an existing one throws and stops the whole picker.
 */
export const PROVIDER_CARD_SLOT = 'conversation.input.model.provider-card'


function ModelGlyph({ h }) {
  return h('svg', {
    className: 'dmp-trigger-icon',
    viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': true,
    focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  },
    h('path', { d: 'M10 2.5 16.5 6.25v7.5L10 17.5l-6.5-3.75v-7.5L10 2.5Z' }),
    h('path', { d: 'M3.5 6.25 10 10l6.5-3.75M10 10v7.5' }))
}

function EffortGlyph({ h }) {
  return h('svg', {
    className: 'dmp-trigger-icon',
    viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': true,
    focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  },
    h('path', { d: 'M3 5h2m4 0h8M3 10h7m4 0h3M3 15h2m4 0h8' }),
    h('circle', { cx: 7, cy: 5, r: 2 }),
    h('circle', { cx: 12, cy: 10, r: 2 }),
    h('circle', { cx: 7, cy: 15, r: 2 }))
}





/**
 * The composer's model seat: a searchable, provider-grouped picker plus a
 * separate reasoning-level control.
 *
 * Every value comes from the session's directory rather than the raw catalogue:
 * `current` (the effective selection, projection or default), `routable`
 * (whether the Host would still accept it), `pending` (the selection being
 * settled), `failures` (provider groups that failed to load) and `error`.
 *
 * @param React - the React runtime.
 * @returns the slot component.
 */
export function createModelPicker(React) {
  const h = React.createElement
  const EffortSlider = createEffortSlider(React)
  const { useCallback, useEffect, useMemo, useRef, useState } = React

  const useSnapshot = createUseSnapshot(React)
  const useLocale = createUseLocale(React)

  return function ModelPicker(props) {
    /**
     * The props bundle the shipped registration hands its own component.
     *
     * `directory` is the session directory's STORE (already subscribed-ready),
     * `load` asks it to refresh, `select` submits a triple, and `available` says
     * whether this session may change models at all. Nothing here reaches behind
     * that bundle: the data layer is the shipped one, this file is the view.
     */
    const { locked, directory, available, load, select: submit } = props
    const lockedRef = useRef(locked === true)
    lockedRef.current = locked === true

    /**
     * The active language, followed live.
     *
     * `localeSource` is the locale service itself (`getSnapshot` / `subscribe`),
     * so a language switch made while the composer is on screen re-renders with
     * the new dictionary. `localeId` is the value resolved when the seat was
     * registered, used only until the first snapshot arrives.
     */
    const { t, glyphCaption } = useLocale(props)

    // One panel at a time: the model list and the effort list are separate
    // controls, and opening either closes the other.
    const [panel, setPanel] = useState(null)
    const [query, setQuery] = useState('')
    // The level the thumb should sit on right now, before the Host confirms.
    // Null means "follow the directory".
    const [draftEffort, setDraftEffort] = useState(null)
    // A rejected selection. Kept out of the panels on purpose: the notice above
    // them is collapsed until the user asks for the raw error.
    const [failure, setFailure] = useState(null)
    const [noticeOpen, setNoticeOpen] = useState(false)
    const [noticeLift, setNoticeLift] = useState(0)
    /**
     * Which provider cards are folded.
     *
     * Seeded from the persisted set on every mount — the value is a user
     * preference, not session state, so it must not depend on the panel having
     * been opened before.
     */
    const foldStore = useMemo(() => createFoldStore(), [])
    const [collapsedCards, setCollapsedCards] = useState(() => foldStore.read())
    /**
     * The deployment tab each merged card is showing, keyed by card key.
     *
     * Session-only on purpose: it is a view state, and remembering it across
     * restarts would mean a card silently opening on the deployment the user
     * picked weeks ago rather than the first one the catalogue lists.
     */
    const [activeSection, setActiveSection] = useState({})
    const toggleCard = useCallback((providerId) => {
      setCollapsedCards((current) => foldStore.toggle(current, providerId))
    }, [foldStore])
    const rootRef = useRef(null)
    const noticeRef = useRef(null)
    // Whether the most recent action was a load or a selection. `state.error`
    // carries both, and only a LOAD failure belongs inside the model panel.
    const lastActionRef = useRef('load')

    // Keep imperative classification and React-owned UI state behind one small
    // adapter. The submission flow describes transitions; this component alone
    // knows how each patch maps to a ref or setter.
    const updateSubmissionState = useCallback((patch) => {
      if (Object.prototype.hasOwnProperty.call(patch, 'lastAction')) lastActionRef.current = patch.lastAction
      if (Object.prototype.hasOwnProperty.call(patch, 'failure')) setFailure(patch.failure)
      if (Object.prototype.hasOwnProperty.call(patch, 'noticeOpen')) setNoticeOpen(patch.noticeOpen)
      if (Object.prototype.hasOwnProperty.call(patch, 'draftEffort')) setDraftEffort(patch.draftEffort)
    }, [])

    const state = useSnapshot(directory) ?? {}
    const groups = Array.isArray(state.groups) ? state.groups : []
    const failures = Array.isArray(state.failures) ? state.failures : []
    const selection = state.current ?? null
    const pending = state.pending ?? null
    /**
     * Distinguish a MODEL change from a LEVEL change.
     *
     * The directory reports one `selecting` status for both, and `pending` holds
     * whichever triple is in flight. They are not the same event to the user: a
     * level change is a dial, dragged back and forth, and each stop submits. So a
     * pending selection is treated as a model change ONLY when it names a
     * different model than the one in effect — otherwise every slider stop made
     * the model trigger print "Switching…" and go dim, which read as the model
     * button flickering on its own.
     */
    const swappingModel = isSwappingModel(pending, selection)
    const busy = swappingModel

    // Read the live directory state through refs so the flow (and its in-flight
    // model guard) keeps the same identity while a pick settles. Rebuilding the
    // flow on every `selecting` transition would throw away that guard.
    const pendingRef = useRef(false)
    pendingRef.current = state.status === 'selecting' || pending !== null
    const selectionRef = useRef(null)
    selectionRef.current = selection
    const selectionFlow = useMemo(() => createSelectionFlow({
      submit, load, update: updateSubmissionState, t,
      canSubmit: () => lockedRef.current === false,
      // Wait while a selection is on the wire: the directory reports `pending`
      // before the RPC starts. The trigger itself stays enabled (see the busy
      // comment below), only a second pick is ignored.
      isPending: () => pendingRef.current,
      isCurrent: (group, model) => isCurrentModel(selectionRef.current, group, model)
    }), [submit, load, updateSubmissionState, t])

    useEffect(() => {
      selectionFlow.load()
      return undefined
    }, [load])

    useEffect(() => {
      if (panel === null) return undefined
      const onKey = (event) => { if (event.key === 'Escape') setPanel(null) }
      const onClick = (event) => {
        if (rootRef.current !== null && !rootRef.current.contains(event.target)) setPanel(null)
      }
      document.addEventListener('keydown', onKey)
      document.addEventListener('mousedown', onClick)
      return () => {
        document.removeEventListener('keydown', onKey)
        document.removeEventListener('mousedown', onClick)
      }
    }, [panel])

    // A panel can outlive the permission state that opened it. Close it as soon
    // as the Host marks the composer read-only; the flow also checks the ref so
    // an event queued from the old DOM cannot submit after that transition.
    useEffect(() => {
      if (locked === true) setPanel(null)
    }, [locked])

    // Closing a panel also clears the transient state it carried: the search
    // text (so reopening shows the full list) and the failure notice.
    useEffect(() => {
      if (panel !== null) return
      setQuery('')
      setFailure(null)
      setNoticeOpen(false)
    }, [panel])

    /**
     * Choosing a MODEL keeps the panel open.
     *
     * A pick is not a commit that dismisses the list: users compare models, and
     * the shipped picker reopens on the next click anyway. The row that was just
     * taken is marked (`.dmp-item-current`) so the panel still shows where the
     * selection went. A rejected selection raises the notice as before.
     */
    const chooseModel = selectionFlow.chooseModel

    const queryText = query.trim()
    /**
     * The cards the list is drawn from.
     *
     * Grouping, titles, section captions, provider order and row ordering are
     * all rules of `cardsFor` (src/core/cards.js): one pure function of the
     * catalogue and the query, unit-tested without mounting a picker. Only the
     * catalogue is read here; anything a provider wants to ADD to its card — a
     * balance, a sign-in button, per-model load, a deployment tab strip —
     * belongs to the plugin that owns the provider, which contributes the card
     * through `PROVIDER_CARD_SLOT`.
     */
    const cards = useMemo(() => cardsFor(groups, queryText), [groups, queryText])
    const currentGroup = selection === null ? null : groups.find((group) => group.id === selection.provider) ?? null
    const current = currentGroup?.models?.find((model) => model.id === selection?.model) ?? null

    /**
     * A level change keeps the panel open, and moves the thumb IMMEDIATELY.
     *
     * Two things were wrong before:
     *
     *  - Closing the panel on success made it vanish mid-drag, so the animation
     *    never played — a level is a dial, not a commitment.
     *  - The thumb was positioned from the directory's `current`, which only
     *    updates after the Host answers. During a drag that means the thumb is
     *    dragged back to the old stop on every render — it looks stuck to the
     *    start and refuses to follow the pointer.
     *
     * `draftEffort` is the optimistic stop: set it on every move so the thumb
     * tracks the pointer, and clear it once the Host confirms so the directory
     * becomes the source of truth again. If the RPC fails the draft is dropped,
     * the thumb springs back to the real value, and the notice says why.
     */
    const chooseEffort = useCallback((effortId) =>
      selectionFlow.chooseEffort(currentGroup, current, effortId), [selectionFlow, currentGroup, current])

    /**
     * What the trigger says, in the shipped picker's precedence.
     *
     * While the directory is still loading and nothing is known yet, it says
     * "loading" rather than naming a model it has not read or claiming there is
     * none. A selection whose model left the catalogue still names the model,
     * because the selection is what the Host will use until it is changed.
     */
    // Only wait for a catalogue when there is nothing to show yet. A refresh
    // keeps the previous `groups` while its status is `loading` (see the
    // shipped `syncInputs`), so checking status alone prints the loading copy
    // even though the picker already lists models.
    const waiting = selection === null && state.status === 'loading' && groups.length === 0
    const currentLabel = waiting
      ? t.loading
      : current?.name ?? selection?.model ?? t.selectModel

    /**
     * Reasoning levels of the selected model.
     *
     * The catalogue entry carries `reasoning: { efforts, defaultEffort }`. An
     * explicit choice wins; otherwise the adapter's default is what the next call
     * will use, so that is what the control shows rather than a blank.
     */
    const efforts = Array.isArray(current?.reasoning?.efforts) ? current.reasoning.efforts : []
    /**
     * The level to show, and why it is NOT simply `selection.reasoningEffort`.
     *
     * `selection.reasoningEffort` belongs to the SESSION, not to the model. When
     * the user switches to a model they have never used, that field still carries
     * the previous model's level — `xhigh` while the new model only declares
     * `low/high`, or `high` for both, where inheriting it silently starts the new
     * model at a level the user never chose for it.
     *
     * The rule is therefore: a level is only "current" for a model that has
     * already been used in this session. On a model switch the adapter's declared
     * default takes over, which is what the Host would use anyway. `modelKey`
     * tracks which model the level belongs to, so a switch is detectable.
     */
    const seenModelRef = useRef(null)
    /**
     * The level in effect, resolved through three fallbacks.
     *
     * A provider may declare `reasoningEfforts` without a default — the
     * `openai-responses` models in this profile do exactly that (five levels, no
     * default). Taking `defaultEffort` verbatim then left the tag with an empty
     * label even though the slider had five stops. The first declared level is
     * the right fallback: it is what an unspecified request uses.
     *
     * The whole chain — including "does this level belong to the previous model" —
     * is `resolveEffort` (src/core/selection.js), unit-tested without a component.
     */
    const resolved = resolveEffort({
      efforts,
      selection,
      model: current,
      previousModelKey: seenModelRef.current,
      draftEffort
    })
    const { modelKey, confirmedId: confirmedEffortId } = resolved
    const activeEffortId = resolved.activeId
    const activeEffort = resolved.active
    useEffect(() => { seenModelRef.current = modelKey }, [modelKey])

    /**
     * What the trigger prints for the current level.
     *
     * The trigger is only rendered when the model declares levels, so a resolved
     * name always exists by then; the id is a fallback for a level whose entry has
     * no display name, and an empty string is the last resort.
     */
    const effortLabel = effortLabelOf(activeEffort, activeEffortId)

    /**
     * Drop the draft once the Host agrees with it.
     *
     * Until the directory catches up the draft IS the truth, so it must not be
     * cleared earlier or the thumb would jump back for one frame. When the
     * confirmed value finally matches, the draft has done its job.
     */
    useEffect(() => {
      if (draftEffort !== null && confirmedEffortId === draftEffort) setDraftEffort(null)
    }, [draftEffort, confirmedEffortId])

    /**
     * The label, in the shipped picker's addressable wrapper.
     *
     * The `data-provider-id` / `data-model-id` span is kept because host CSS that
     * targets one model by id still works. It is deliberately plain text: this entry
     * does not declare the `conversation.input.model.label` child, so the renderer
     * hands it no `renderSlot` and provider badges cannot mount here (see AGENTS.md,
     * invariant 2 — declaring that child breaks the whole registration).
     */
    const renderLabel = (group, model) => h('span', {
      'data-provider-id': group?.id,
      'data-model-id': model?.id
    }, model?.name)

    /**
     * One model row: the model's name, marked when it is the current pick.
     *
     * `decoration` is what a contribution appends — a load dot before the name, a
     * price or an availability chip after it. The row itself (role, selection
     * state, the click that submits the model) stays the picker's, so a
     * contributed row behaves like every other row and keeps its focus ring.
     */
    const renderRow = (group, model, decoration = {}) => {
      const isCurrent = selection !== null &&
        selection.provider === group.id && selection.model === model.id
      const leading = decoration?.leading ?? null
      const trailing = decoration?.trailing ?? null
      // One pick at a time. `aria-busy` marks the pending row without changing
      // the trigger's fixed size or label; a second click while a switch is
      // settling is ignored by the selection flow instead of starting another
      // Host RPC. The current row gets no busy state.
      const rowBusy = !isCurrent && pending !== null &&
        pending.provider === group.id && pending.model === model.id
      return h('button', {
        key: `${group.id}:${model.id}`,
        type: 'button',
        role: 'option',
        'aria-selected': isCurrent,
        'aria-busy': rowBusy || undefined,
        className: `dmp-item${isCurrent ? ' dmp-item-current' : ''}`,
        onClick: () => void chooseModel(group, model)
      },
        leading,
        h('span', { className: 'dmp-item-name' }, renderLabel(group, model)),
        trailing)
    }
    /** The plain row: no decoration, which is what every other provider gets. */
    const renderItem = (group, model) => renderRow(group, model)
    /**
     * One card, foldable from its header, holding one section per provider.
     *
     * A flat list with a thin caption per group reads as one undifferentiated
     * column as soon as two providers offer models with the same name — which is
     * exactly what the official catalogue does (a model appears under both the
     * official and the account provider). The card edge is what says "these
     * belong to DeepSeek, those to DeepSeek Account". The header doubles as the
     * fold control and keeps the provider name for a one-model group.
     *
     * Sections appear when a provider plugin registers several providers under
     * one package (see `cardKeyOf`): one card, one header, one fold, and a small
     * label per deployment inside. The label is the part of the display name the
     * shared title does not already say — "WorkBuddy (Mainland)" under a
     * "WorkBuddy" header reads "Mainland".
     *
     * A search FORCES every card open: a folded group must not swallow the very
     * rows the query matched. The saved fold is left untouched, so clearing the
     * query restores it, and the header is deliberately not a button while
     * searching — a control that looks fusable and does nothing is worse than no
     * control.
     */
    const searching = queryText.length > 0
    /**
     * The fold chevron, offered to a contribution.
     *
     * A card drawn by a provider still folds with the picker's state, so it has to
     * wear the picker's arrow: the same stroke, the same size, the same quarter
     * turn between open and folded as every plain card. A contribution that draws
     * its own glyph makes one card in the list look like it belongs to a different
     * picker, which is exactly what a shared chevron prevents.
     */
    const renderChevron = (open) => h(Chevron, { h, open })

    /** Which deployment a merged card shows first; single-section cards have none. */
    const activeGroupFor = (card) => card.sections.length > 1
      ? (card.sections.some((section) => section.group.id === activeSection[card.key])
        ? activeSection[card.key]
        : card.sections[0].group.id)
      : undefined

    /** Dispatch one keyed body entry and let the Host choose its fallback. */
    const renderContribution = (entryKey, owner, fallback) => {
      const renderSlot = props.renderSlot
      if (typeof renderSlot !== 'function') return fallback
      try {
        // The returned element is an unevaluated outlet. Its children do not tell us
        // whether the keyed entry matched until the renderer evaluates it later.
        return renderSlot(PROVIDER_CARD_SLOT, owner, { entryKey, fallback }) ?? fallback
      } catch {
        return fallback
      }
    }

    /**
     * One section, offered to a contribution.
     *
     * The label, the empty line and the spacing belong to the picker; only the
     * rows do not. `options.children` is the contribution's content, so it can
     * put an account line above the model rows without rebuilding the section.
     */
    const renderSection = (section, options = {}) => renderSectionBlock({
      h,
      section,
      label: options.label ?? null,
      showEmpty: options.showEmpty === true,
      emptyText: t.noModels,
      children: options.children
    })

    /**
     * The body this plugin draws itself.
     *
     * Plain on purpose: one section per provider, the section caption only when
     * a card holds more than one deployment, and the model rows. This is the
     * fallback a card without a contribution falls back to.
     */
    const renderGenericBody = (card) => {
      const showSectionLabels = card.sections.length > 1
      return card.sections.map((section) => renderSectionBlock({
        h,
        section,
        label: showSectionLabels ? section.label : null,
        showEmpty: false,
        emptyText: t.noModels,
        children: section.models.map((model) => renderItem(section.group, model))
      }))
    }
    /**
     * Render one card.
     *
     * A v2 body (`<key>#body`) supplies only card content; the picker always
     * draws the frame and may add a header accessory from `<key>#head`. If no
     * body contributes, the generic body goes into that same frame.
     *
     * The picker owns the DATA (which providers are in the card, in what order,
     * fold state, the current model). A v2 contribution owns the body's content
     * and gets the section/row helpers, so account lines and dots stay its own
     * business while the chrome stays one implementation.
     */
    const renderCard = (card) => {
      const folded = isFolded(collapsedCards, card.key, searching)
      const activeGroupId = activeGroupFor(card)
      const genericBody = renderGenericBody(card)
      let body = genericBody
      let headAccessory = null
      if (typeof props.renderSlot === 'function') {
        const onSelectSection = (groupId) => setActiveSection((current) => ({ ...current, [card.key]: groupId }))
        body = renderContribution(`${card.key}#body`, {
          version: 2,
          cardKey: card.key,
          sections: card.sections,
          activeGroupId,
          searching,
          selection,
          onSelectSection,
          onSelectModel: (group, model) => { void chooseModel(group, model) },
          renderLabel,
          renderSection,
          renderItem,
          renderRow
        }, genericBody)
        // A missing head entry becomes an empty display-contents anchor. It is
        // safe to keep it in the head while the renderer resolves the keyed miss.
        headAccessory = renderContribution(`${card.key}#head`, { version: 2, cardKey: card.key }, null)
      }
      return renderCardFrame({
        h,
        card,
        folded,
        searching,
        headAccessory,
        body,
        t,
        renderChevron,
        onToggle: () => toggleCard(card.key)
      })
    }

    const notes = []
    /**
     * Catalogue problems only.
     *
     * A selection failure is reported by the notice above the panels instead: it
     * belongs to this session, and the raw `code: message` text is not worth
     * pushing into the list. `lastActionRef` keeps a selection error from
     * appearing here as if it were a load failure.
     */
    const loadError = state.status === 'error' && lastActionRef.current === 'load' &&
      typeof state.error === 'string' && state.error.length > 0 ? state.error : ''
    if (state.status === 'loading' && groups.length === 0) {
      notes.push(h('div', { key: 'loading', className: 'dmp-note' }, t.loading))
    }
    if (loadError.length > 0) {
      notes.push(h('div', { key: 'error', className: 'dmp-note dmp-note-error' },
        loadError,
        h('div', null, h('button', {
          type: 'button', className: 'dmp-retry', onClick: doLoad
        }, t.retry))))
    }
    // A provider group whose catalogue failed: say so, instead of leaving a
    // provider the user knows about silently missing from the list.
    if (failures.length > 0) {
      notes.push(h('div', { key: 'failures', className: 'dmp-note dmp-note-error' },
        failures.map((failure) => h('div', { key: String(failure?.provider ?? failure?.id ?? failure) },
          String(failure?.message ?? failure?.provider ?? failure)))))
    }
    if (state.status === 'ready' && cards.length === 0) {
      notes.push(h('div', { key: 'empty', className: 'dmp-note' }, t.empty))
    }

    const hasEfforts = efforts.length > 0

    /**
     * Where each popover sits.
     *
     * Both panels are wider than their trigger and open above it, so a fixed side
     * anchor drifts away from the button and runs off the window near an edge.
     * The shared hook centres each panel on its trigger and clamps the result to
      * the viewport. The hook observes actual panel size, including search results,
      * translated labels and provider content, instead of guessing from item counts.
     */
    const effortAnchor = createAnchoredPanel(React, {
      open: panel === 'effort',
      fallbackWidth: 280
    })
    const modelAnchor = createAnchoredPanel(React, {
      open: panel === 'model',
      fallbackWidth: 320
    })

    /**
     * Measure the notice so the open panel can sit above it instead of under it.
     *
     * The panel's `bottom` adds `--dmp-notice-lift`, so this only has to report
     * the notice's rendered height.
     */
    useEffect(() => {
      const node = noticeRef.current
      if (failure === null || node === null || typeof node.getBoundingClientRect !== 'function') {
        setNoticeLift(0)
        return
      }
      const height = node.getBoundingClientRect().height
      setNoticeLift(Number.isFinite(height) && height > 0 ? height + 6 : 0)
    }, [failure, noticeOpen])

    const notice = failure === null
      ? null
      : h('div', { className: 'dmp-notice', ref: noticeRef, role: 'status' },
        h('button', {
          type: 'button',
          className: 'dmp-notice-toggle',
          'aria-expanded': noticeOpen,
          title: failure.detail,
          onClick: () => setNoticeOpen((value) => !value)
        },
          h('span', { className: 'dmp-notice-text' }, failure.summary),
          h(Chevron, { h, open: noticeOpen })),
        noticeOpen && failure.detail.length > 0
          ? h('div', { className: 'dmp-notice-detail' }, failure.detail)
          : null)

    const effortButton = current === null || currentGroup === null || !hasEfforts
      ? null
      : h('button', {
        type: 'button',
        ref: effortAnchor.ref,
        className: 'dmp-trigger dmp-trigger-effort',
        // The two highest levels name themselves in their accent colour here, so the
        // tag in the composer row carries the same colour as the bar in the panel it
        // opens. The slider computes the value for its own subtree; this component has
        // to compute it again because the tag is NOT a descendant of the slider.
        'data-tier': tierFor(efforts.findIndex((effort) => effort.id === activeEffortId), efforts.length),
        // Only a locked composer disables the level tag. Its own commits flip the
        // directory to `selecting`, and disabling here killed the drag after the
        // first stop — the same reason the slider's range input stays enabled.
        disabled: locked === true,
        'data-tooltip': t.effortTitle(effortLabel),
        'aria-haspopup': 'dialog',
        'aria-expanded': panel === 'effort',
        onClick: () => setPanel((value) => (value === 'effort' ? null : 'effort'))
      },
        h(EffortGlyph, { h }),
        h('span', { className: 'dmp-trigger-text dmp-trigger-effort-text' }, effortLabel),
        h(Chevron, { h, open: panel === 'effort' }))

    const effortPanel = panel === 'effort' && effortButton !== null
      ? h('div', {
        className: 'dmp-panel dmp-panel-slider',
        role: 'dialog',
        'aria-label': t.effortHeading,
        // The host lifts the composer's stacking context when one of its own menus
        // is open: `.composerSeat:has([data-trigger-menu]) { z-index: 9 }`. Without
        // it the seat stays at z-index 7, and the chat's "jump to latest" button
        // (z-index 8, a sibling of the seat) paints over this panel no matter what
        // z-index the panel itself asks for — a child cannot escape its parent's
        // stacking context. Marking the panel is the supported way to ask for the
        // same lift.
        'data-trigger-menu': '',
        ref: effortAnchor.panelRef,
        style: effortAnchor.style
      },
        h(EffortSlider, {
          efforts,
          activeId: activeEffortId,
          /**
           * Deliberately NOT disabled while a change is settling.
           *
           * `busy` tracks the directory's `status === 'selecting'`, and every stop
           * the slider passes submits a selection — so the first stop flipped
           * `busy`, disabled the input mid-gesture, and the drag died. The user
           * then had to press again for each further stop. A level is a dial: it
           * stays live, and the draft value keeps the thumb honest while the Host
           * catches up.
           */
          disabled: locked === true,
          caption: glyphCaption ? undefined : t.effortHeading,
          t,
          onChange: (effortId) => { void chooseEffort(effortId) }
        }))
      : null

    const modelPanel = panel === 'model'
      ? h('div', {
        className: 'dmp-panel',
        // A popover that borrowed the listbox role: it also carries the search
        // field. Kept because the trigger advertises `aria-haspopup: listbox`
        // and the two must agree.
        role: 'listbox',
        // Same stacking lift as the effort panel: see the comment there.
        'data-trigger-menu': '',
        ref: modelAnchor.panelRef,
        style: modelAnchor.style
      },
        h('div', { className: 'dmp-search' },
          h('input', {
            type: 'search',
            value: query,
            placeholder: t.placeholder,
            'aria-label': t.placeholder,
            autoFocus: true,
            onChange: (event) => setQuery(event.target.value)
          })),
        notes,
        h('div', { className: 'dmp-list' }, cards.map(renderCard)))
      : null

    /**
     * An addressed subagent session cannot change its model — the Host rejects
     * the RPC. The shipped picker renders nothing in that case rather than
     * offering a control whose every click fails, so this one does the same.
     * `available` is computed once per session, in `inject`.
     */
    if (available === false) return null

    return h('div', {
      className: 'dmp-root',
      ref: rootRef,
      style: noticeLift > 0 ? { '--dmp-notice-lift': `${noticeLift}px` } : undefined
    },
      h('style', null, CSS),
      // The model control and the reasoning-level control are deliberately two
      // buttons: they are two independent choices, and a model change must not
      // silently drag the level along with it.
      h('div', { className: 'dmp-control' },
        h('button', {
          type: 'button',
          ref: modelAnchor.ref,
          className: 'dmp-trigger',
          // Only the read-only session disables this button. A switch in flight
          // used to disable it and swap the label for "switching…"; with the panel
          // staying open after a pick, that meant the button shrank, dimmed and
          // grew again on EVERY selection — a visible flash right where the user
          // is still reading. `aria-busy` says the same thing without moving a
          // pixel, and the host already dedupes a repeated triple.
          disabled: locked === true,
          'aria-busy': busy || undefined,
          'data-tooltip': t.trigger(currentLabel),
          'aria-haspopup': 'listbox',
          'aria-expanded': panel === 'model',
          onClick: () => setPanel((value) => (value === 'model' ? null : 'model'))
        },
          h(ModelGlyph, { h }),
          h('span', { className: 'dmp-trigger-text' },
            current === null || currentGroup === null
              ? currentLabel
              : renderLabel(currentGroup, current)),
          h(Chevron, { h, open: panel === 'model' })),
        modelPanel),
      effortButton === null ? null : h('div', { className: 'dmp-control' }, effortButton, effortPanel),
      notice)
  }
}
