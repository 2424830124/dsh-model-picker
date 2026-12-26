/**
 * Offline checks for the model-picker client half.
 *
 * This plugin is a UI replacement only: the data layer is the shipped
 * `ui-model-selection` implementation, reached through its `modelDirectories`
 * service. The contract to verify is therefore narrow and specific:
 *
 *  - it registers the composer seat BELOW the shipped priority (lowest renders),
 *  - it does NOT declare the `conversation.input.model.label` child: that child
 *    is already declared by the shipped occupant, and a second declaration
 *    throws, which takes the whole picker down,
 *  - it hands its component the SAME props bundle the shipped registration does,
 *  - it never registers a second directory service of its own,
 *  - the component renders from that bundle and submits selections through it.
 *
 * The sources live in `src/` and are concatenated into `client.js` by
 * `scripts/build.mjs`; this test imports the BUILT bundle, because that is what
 * the module loader serves.
 */

import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import vm from 'node:vm'

const root = new URL('../../', import.meta.url)

// ---------------------------------------------------------------------------
// No shipped text file may start with a UTF-8 BOM.
// ---------------------------------------------------------------------------
// Checked BEFORE the manifest is parsed below, on purpose: a BOM makes
// `JSON.parse` fail with "Unexpected token '\uFEFF'", and the installer rejects
// the package and rolls the install back after the dependency was already
// resolved.
{
  const shipped = [
    'package.json', 'index.js', 'client.js', 'cordis.patch.yml',
    'README.md', 'AGENTS.md', 'icon.svg', 'LICENSE',
    'shared/diagnostics.js',
    'locale/en.json', 'locale/zh.json', 'scripts/build.mjs', 'test/unit/client.mjs'
  ]
  const walkSources = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir)
      if (entry.isDirectory()) walkSources(full)
      else shipped.push(decodeURIComponent(full.pathname.replace(/^.*\/dsh-model-picker\//, '')))
    }
  }
  walkSources(new URL('src/', root))
  for (const file of shipped) {
    const bytes = readFileSync(new URL(file, root))
    assert.ok(
      !(bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF),
      `${file} starts with a UTF-8 BOM — the installer's JSON.parse rejects package.json and rolls the install back`
    )
  }
}

const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))

// The bundle must be built from the current sources: every source module carries
// a marker in the output, and no source may be newer than the bundle.
{
  const bundlePath = new URL('client.js', root)
  const bundle = readFileSync(bundlePath, 'utf8')
  const bundleTime = statSync(bundlePath).mtimeMs
  const sources = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.js')) sources.push(full)
    }
  }
  walk(new URL('src/', root))
  walk(new URL('shared/', root))
  assert.ok(sources.length >= 5, 'the source tree keeps its modules')
  for (const source of sources) {
    const name = decodeURIComponent(source.pathname.replace(/^.*\/dsh-model-picker\//, ''))
    assert.ok(bundle.includes(`//# module: ${name}`),
      `the bundle carries ${name} — run \`node scripts/build.mjs\` if this fails`)
    assert.ok(statSync(source).mtimeMs <= bundleTime + 1,
      `${name} is newer than client.js — rebuild the bundle`)
  }
}

// ---------------------------------------------------------------------------
// The bundle must be safe to execute as a CLASSIC script, twice in one page.
// ---------------------------------------------------------------------------
// The loader serves client.js as a classic script, so every top-level binding is
// a page-global lexical binding. Two failures follow from that, and neither is
// visible through the `import()` below — ESM gives the file module scope and
// caches the URL, which hides both:
//
//  - a second plugin bundle declaring one of these names would fail to parse,
//  - executing this bundle twice in one page throws
//    `Identifier '…' has already been declared` before any of it runs.
//
// The generated wrapper (`(() => { … })()`) keeps the scope private, so a second
// execution parses. It is NOT a no-op: the loader still rejects a duplicate
// `load()` for the same id — deliberately, see its own message, "bundle executed
// twice without invalidate?" — so this checks the PARSE, not registration.
{
  const bundle = readFileSync(new URL('client.js', root), 'utf8')
  let registrations = 0
  const sandbox = {
    window: {
      __ModuleLoader__: { load: () => { registrations += 1 } },
      addEventListener: () => {}
    },
    console: { error: () => {} },
    fetch: () => Promise.resolve()
  }
  sandbox.globalThis = sandbox
  const context = vm.createContext(sandbox)

  vm.runInContext(bundle, context, { filename: 'client.js' })
  assert.equal(registrations, 1, 'one execution registers the factory once')

  // The regression this guards: before the wrapper, this second call threw
  // `SyntaxError: Identifier 'CAPTION_VIEWBOX' has already been declared`, which
  // is what the host log showed on every page that re-ran the entry.
  assert.doesNotThrow(
    () => vm.runInContext(bundle, context, { filename: 'client.js' }),
    'executing the bundle twice in one realm must not be a redeclaration error'
  )
}

// ---------------------------------------------------------------------------

// Loading or reloading the bundle must not install page-wide error probes.
// Detailed stage reporting is opt-in and cannot prevent factory registration.
{
  const bundle = readFileSync(new URL('client.js', root), 'utf8')
  const checkDiagnostics = (localStorage) => {
    const events = []
    const stages = []
    const info = []
    let registrations = 0
    const sandbox = {
      window: {
        __ModuleLoader__: { load: () => { registrations += 1 } },
        addEventListener: (...args) => events.push(args)
      },
      localStorage,
      console: { info: (line) => info.push(line), error: () => assert.fail("normal startup is not an error") },
      fetch: (_path, options) => { stages.push(JSON.parse(options.body).stage); return Promise.resolve() }
    }
    const context = vm.createContext(sandbox)
    vm.runInContext(bundle, context, { filename: 'client.js' })
    vm.runInContext(bundle, context, { filename: 'client.js' })
    assert.equal(registrations, 2)
    assert.equal(events.length, 0, "reloading installs no permanent page listeners")
    return { stages, info }
  }
  assert.equal(checkDiagnostics(undefined).stages.length, 0)
  assert.equal(checkDiagnostics({ getItem: () => { throw new Error('blocked storage') } }).stages.length, 0)
  const enabled = checkDiagnostics({ getItem: (key) => key === 'dsh-model-picker.debug' ? '1' : null })
  assert.equal(enabled.stages.length, 2)
  assert.equal(enabled.info.length, 2)
}

// A React small enough to run the component, in order, twice.
// ---------------------------------------------------------------------------
const hookState = []
let hookIndex = 0

const React = {
  createElement: (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat().filter((child) => child !== null && child !== undefined && child !== false)
  }),
  // Real React keeps the key OUT of props; cloning one card onto a new key is
  // what keeps a shrinking card list from reusing the previous card's element.
  cloneElement: (element, overrides = {}) => {
    const { key, ...rest } = overrides
    return {
      ...element,
      props: { ...element.props, ...rest },
      ...(key === undefined ? {} : { key })
    }
  },
  useState: (init) => {
    const at = hookIndex++
    if (!(at in hookState)) hookState[at] = typeof init === 'function' ? init() : init
    return [hookState[at], (next) => { hookState[at] = typeof next === 'function' ? next(hookState[at]) : next }]
  },
  useEffect: (fn) => { hookIndex += 1; fn() },
  useRef: (init) => {
    const at = hookIndex++
    if (!(at in hookState)) hookState[at] = { current: init }
    return hookState[at]
  },
  useMemo: (factory) => { hookIndex += 1; return factory() },
  useCallback: (fn) => { hookIndex += 1; return fn }
}

/** The catalogue a session directory hands its component. */
const catalog = {
  groups: [
    { id: 'workbuddy-cn', name: 'WorkBuddy (Mainland)', models: [
      { id: 'hy3', name: 'Hy3', reasoning: { efforts: [{ id: 'low', name: '快速' }, { id: 'high', name: '深思' }], defaultEffort: 'low' } },
      { id: 'glm-5.3', name: 'GLM-5.3' }
    ] },
    { id: 'deepseek-account', name: 'DeepSeek', models: [{ id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' }] }
  ]
}

/** A session directory shaped exactly like the shipped one. */
function createDirectory(initial) {
  let state = {
    current: initial?.current ?? null,
    routable: true,
    groups: catalog.groups,
    failures: [],
    status: 'ready',
    pending: null,
    error: null
  }
  const listeners = new Set()
  const publish = () => { for (const fn of [...listeners]) fn() }
  return {
    store: {
      getSnapshot: () => state,
      subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } }
    },
    load: async () => {},
    select: async (selection) => {
      state = { ...state, current: selection, status: 'ready', pending: null }
      publish()
      return { ok: true, value: undefined }
    },
    // Test-only: let a scenario move the directory without going through select.
    __set: (next) => { state = { ...state, ...next }; publish() }
  }
}

const sessions = {
  subagentAddress: (id) => String(id).startsWith('sub-') ? 'addr' : undefined
}

globalThis.document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  querySelector: () => null,
  createElement: () => ({ dataset: {}, style: {}, textContent: '', appendChild: () => {} }),
  head: { appendChild: () => {} },
  body: { appendChild: () => {} }
}
globalThis.window = { __ModuleLoader__: { load: (definition) => { globalThis.__picker = definition } } }

// Load whatever `exports["./client"]` points at: that is what the installer serves.
const clientEntry = pkg.exports['./client'].replace(/^\.\//, '')
await import(new URL(clientEntry, root).href)

const loaded = globalThis.__picker
assert.ok(loaded, 'the client half registers itself with the module loader')
assert.equal(loaded.id, pkg.name, 'the factory id is the package name')

const plugin = loaded.factory((name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
})

// The seat declares the services it reads — plus the ones the directory resolver
// reads on our behalf.
//
// `remote` / `remote.session` are not referenced anywhere in src/. They still have to
// be declared: `models.directoryFor()` runs inside this entry's fiber, and Cordis only
// hands a fiber the services it declared. Dropping them made every call throw
// `cannot get property "remote.session" without inject`; the renderer then retired
// the entry and painted the shipped picker, so the plugin appeared to vanish.
//
// `remote.agentTeams` is the same rule from the other side: the Team switch in the
// model menu calls `setEnabled` on that namespace, and a service read through
// `scope.remote` is only reachable from a fiber that declared it.
assert.ok(Array.isArray(plugin.inject), 'the client half declares its service dependencies')
for (const service of ['locale', 'sessions', 'slots', 'remote', 'remote.session', 'remote.agentTeams']) {
  assert.ok(plugin.inject.includes(service), `it waits for "${service}"`)
}
assert.ok(!plugin.inject.includes('commandUi'),
  'it does not wait for "commandUi": this plugin contributes no /model command')

/**
 * The locale service, shaped like the shipped one.
 *
 * `getSnapshot()` returns `{ active, locales, revision }` — there is no `locale`
 * field. An earlier mock returned `{ locale }`, which is why a broken field read
 * here went unnoticed: the fake agreed with the bug.
 */
const makeLocaleService = (locale) => ({
  getSnapshot: () => ({ active: locale, locales: [], revision: 0 }),
  subscribe: () => () => {}
})

/**
 * A plugin context stub.
 *
 * Only `get` and `inject` are exercised. `plugin` and `provide` are tripwires:
 * the plugin must never mount a second directory resolver nor provide the
 * `modelDirectories` name, because both would fight the shipped one.
 */
function makeContext({ slots, models, locale = 'zh-CN', services = {} }) {
  const provided = []
  const localeService = makeLocaleService(locale)
  const ctx = {
    get: (name) => name === 'locale' ? localeService
      : name === 'sessions' ? sessions
      : name === 'slots' ? slots
      : name === 'modelDirectories' ? models
      : services[name],
    inject: (deps, callback) => {
      assert.ok(deps.includes('slots'), 'the registration waits for the slot registry')
      // Two wait-lists: the model seat waits for the shipped directory service,
      // the team toggle waits for the slot registry and the locale service only.
      if (deps.includes('modelDirectories')) {
        assert.ok(deps.includes('remote') && deps.includes('remote.session'),
          'the model seat also waits for the services the directory resolver needs')
      } else {
        assert.ok(deps.includes('locale'), 'the team toggle waits for the locale service')
        assert.ok(!deps.includes('remote.agentTeams'),
          'the team toggle must never wait for remote.agentTeams: a build without the Team plugin would never register it')
      }
      callback(ctx)
      return () => {}
    },
    plugin: () => { throw new Error('this plugin must not mount a directory service of its own') },
    provide: (name) => { provided.push(name); return () => {} }
  }
  return { ctx, provided }
}

/**
 * Mount the plugin against a directory service and return its slot registration.
 *
 * `directoryFor` is the shipped service's entry point; the mock mirrors the
 * surface the registration actually uses.
 */
function mount({ directory, locale = 'zh-CN', services } = {}) {
  const registrations = []
  const slots = {
    register: (options, component) => { registrations.push({ options, component }); return () => {} },
    inject: (slot, callback) => {
      assert.ok(slot === 'conversation.input.model' || slot === 'conversation.input.left',
        'only the model seat and the composer left tool row are targeted')
      callback()
      return () => {}
    }
  }
  const models = {
    directoryFor: (sessionId) => (directory ?? createDirectory({ current: { provider: 'workbuddy-cn', model: 'hy3' } }))
  }
  const { ctx, provided } = makeContext({ slots, models, locale, services })
  plugin.apply(ctx)
  assert.deepEqual(provided, [],
    'no service is provided: a second modelDirectories would fight the shipped one')
  assert.equal(registrations.length, 2, 'the composer seat and the team toggle are each registered exactly once')
  const modelSeat = registrations.find((entry) => entry.options.name === 'conversation.input.model')
  const toggleSeat = registrations.find((entry) => entry.options.name === 'conversation.input.left')
  // Attached to the model seat's options, which is what the top-level
  // `const { options, component } = mount()` destructure exposes.
  modelSeat.options.toggleSeat = toggleSeat
  return modelSeat
}

const { options, component } = mount()

// ---------------------------------------------------------------------------
// A second slot callback must not throw.
// ---------------------------------------------------------------------------
// `slots.inject` re-runs its callback when the slot's declaration changes. If that
// happens (for example after a composition reload), the previous registration must
// be released first: registering twice at the same priority throws
// `single slot "…" already has a registration`.
{
  const registrations = []
  const slotCallbacks = {}
  const slots = {
    register: (opts) => { registrations.push(opts); return () => {} },
    inject: (slot, callback) => { slotCallbacks[slot] = callback; callback(); return () => {} }
  }
  const models = { directoryFor: () => ({ store: createDirectory(), load: async () => {}, select: async () => ({}) }) }
  const { ctx } = makeContext({ slots, models })
  plugin.apply(ctx)
  assert.equal(registrations.length, 2, 'the model seat and the team toggle are each registered')

  // The registry fires either callback again: this must not throw, and must not
  // accumulate a second live registration.
  for (const slot of ['conversation.input.model', 'conversation.input.left']) {
    assert.doesNotThrow(() => slotCallbacks[slot](), 'a repeat slot callback does not throw')
  }
  assert.ok(registrations.length <= 4, 'a repeat callback does not pile up registrations')
}

// ---------------------------------------------------------------------------
// The locale snapshot is read through the right field.
// ---------------------------------------------------------------------------
// `LocaleRuntime.getLocale()` returns `{ active, locales, revision }`. The
// component used to read `snapshot.locale`, which does not exist, so every
// string fell back to Chinese no matter which language the shell used.
{
  const english = mount({ locale: 'en-US' })
  const injected = english.options.inject('session-1')
  assert.equal(injected.localeId, 'en-US',
    'the active locale is read from the snapshot\'s "active" field')
  assert.equal(typeof injected.localeSource?.getSnapshot, 'function',
    'the locale service is handed over as a live source, so a language switch is followed')
}

// ---------------------------------------------------------------------------
// The registration contract.
// ---------------------------------------------------------------------------
// LOWEST priority renders, so shadowing the shipped occupant (priority 0) means
// registering below it.
assert.ok(options.priority < 0, 'a priority below the shipped occupant is what shadows it')
assert.equal(options.name, 'conversation.input.model', 'it registers the composer model seat')

// The seat declares exactly one child: the card-contribution slot.
//
// The shipped occupant already declares `conversation.input.model.label` /
// `options` / `pane`, and a child declaration is EXCLUSIVE per slot key: a
// second entry offering the same child throws `slot "…" is already declared`,
// the throw escapes the slot callback, and the picker stops rendering altogether.
// The registry never clears a child declaration on dispose, so releasing and
// re-registering cannot avoid it either. The reference thinking-slider plugin
// registers without any children table for the same reason.
//
// `conversation.input.model.provider-card` is a brand-new key, so declaring it
// is safe, and it is what puts `renderSlot` on the component's standard kit so
// a provider plugin can contribute a model card.
assert.deepEqual(options.children, {
  'conversation.input.model.provider-card': { kind: 'keyed', scope: 'session' }
}, 'the seat declares the provider-card child and nothing else')
assert.equal(options.children['conversation.input.model.label'], undefined,
  'the label child stays undeclared: re-declaring it would re-fire the slot callback and throw')
assert.equal(options.children['conversation.input.model.options'], undefined,
  'the options child stays undeclared')
assert.equal(options.children['conversation.input.model.pane'], undefined,
  'the pane child stays undeclared')

// The props bundle must be the one the shipped registration produces.
{
  const injected = options.inject('session-1')
  assert.equal(injected.available, true, 'a normal session is offered the control')
  assert.ok(injected.directory, 'the seat receives the directory store')
  assert.equal(typeof injected.directory.getSnapshot, 'function', 'the store is a snapshot source')
  assert.equal(typeof injected.directory.subscribe, 'function', 'the store is subscribable')
  assert.equal(typeof injected.load, 'function', 'the seat can ask the directory to load')
  assert.equal(typeof injected.select, 'function', 'the seat can submit a selection')
  assert.equal(injected.agentTeam, undefined, 'the model seat no longer constructs a Team adapter')

  const state = injected.directory.getSnapshot()
  for (const field of ['current', 'routable', 'groups', 'failures', 'status', 'pending', 'error']) {
    assert.ok(Object.hasOwn(state, field), `the directory store carries "${field}"`)
  }

  assert.equal(options.inject('sub-1').available, false,
    'an addressed subagent session cannot change its model and is not offered the control')
}

// The Team service is reached late, by name, and only ever for one session.
//
// Both halves of that matter. Late, because the shipped Team plugin may apply
// before or after this one and an installation without it must still register
// this seat; by name for one session, because the seat belongs to a session and
// letting the view name one would only create a way to turn off someone else's
// Team. `scope.get` is the door that needs no inject declaration — which is also
// why the fake context here is the same one the plugin uses everywhere else.
{
  const received = []
  const teamService = {
    setEnabled: (sessionId, enabled) => {
      received.push([sessionId, enabled])
      return Promise.resolve({ ok: true, value: undefined })
    }
  }
  const mounted = mount({ services: { 'remote.agentTeams': teamService } })
  const injected = mounted.options.toggleSeat.options.inject('session-1')

  const result = await injected.agentTeam.setEnabled(false)
  assert.deepEqual(result, { ok: true, value: undefined }, 'the RPC envelope is passed through unchanged')
  assert.deepEqual(received, [['session-1', false]],
    'the write names the session this seat belongs to, not one the view picked')

  // A Host without the Team plugin: the seat still registers, and the switch
  // reports the absence instead of throwing on the first press.
  const bare = mount({ services: {} }).options.toggleSeat.options.inject('session-1')
  const refused = await bare.agentTeam.setEnabled(true)
  assert.equal(refused.ok, false, 'a write with no service resolves to a failed envelope')
  assert.equal(refused.error.message, 'agent team service is unavailable',
    'the failure says why, so the notice above the panel is not blank')
}

// ---------------------------------------------------------------------------
// `select` passes the directory's result through unchanged.
// ---------------------------------------------------------------------------
// `ModelDirectory.select` resolves to `{ ok: true, value }` or
// `{ ok: false, error }`. The registration used to map that to a boolean, so the
// component's `result?.ok === true` test never held: the model switched, but the
// panel stayed open and a settled effort level dropped its draft.
{
  const okDirectory = createDirectory({ current: null })
  const okMount = mount({ directory: okDirectory })
  const okInject = okMount.options.inject('session-1')
  const okResult = await okInject.select({ provider: 'workbuddy-cn', model: 'hy3' })
  assert.equal(okResult?.ok, true, 'a successful selection keeps its { ok: true } shape')

  const failing = {
    ...createDirectory({ current: null }),
    select: async () => ({ ok: false, error: { code: 'session/writer-held', message: 'held' } })
  }
  const failMount = mount({ directory: failing })
  const failResult = await failMount.options.inject('session-1')
    .select({ provider: 'workbuddy-cn', model: 'hy3' })
  assert.equal(failResult?.ok, false, 'a rejected selection keeps its { ok: false } shape')
  assert.equal(failResult?.error?.code, 'session/writer-held', 'the failure detail survives, for the notice to show')
}

// ---------------------------------------------------------------------------
// The component: rendering and selection.
// ---------------------------------------------------------------------------
const props = {
  locked: false,
  ...options.inject('session-1')
}

/**
 * Flatten a tree, expanding any element whose `type` is a function component.
 *
 * The miniature React never runs function components on its own — it only stores
 * them as `type` — so a tree containing `h(EffortSlider, …)` would hide the slider
 * inside an unexpanded node. Expanding here keeps the assertions about what the
 * user actually sees.
 */
const expand = (node, depth = 0) => {
  if (Array.isArray(node)) return node.map((child) => expand(child, depth))
  if (node === null || typeof node !== 'object') return node
  if (typeof node.type === 'function' && depth < 8) {
    const rendered = node.type({ ...node.props, children: node.children })
    return expand(rendered, depth + 1)
  }
  return { ...node, children: (node.children ?? []).map((child) => expand(child, depth)) }
}

const collect = (node, out = []) => {
  const tree = expand(node)
  const walk = (current) => {
    if (Array.isArray(current)) { for (const child of current) walk(child); return }
    if (current === null || typeof current !== 'object') return
    out.push(current)
    for (const child of current.children ?? []) walk(child)
  }
  walk(tree)
  return out
}
/** Every string a tree renders, at any depth (children may be bare strings). */
const texts = (node) => {
  const tree = expand(node)
  if (typeof tree === 'string') return [tree]
  if (tree === null || typeof tree !== 'object') return []
  const kids = Array.isArray(tree) ? tree : (tree.children ?? [])
  return kids.flatMap((child) => texts(child))
}

// Retained selections keep a readable label even after a catalogue entry disappears.
{
  const missing = createDirectory({ current: { provider: 'workbuddy-cn', model: 'removed-model' } })
  const mounted = mount({ directory: missing })
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  const label = () => {
    hookIndex = 0
    return collect(mounted.component(viewProps)).find((node) => node.props.className === 'dmp-trigger-text')
  }
  hookState.length = 0
  assert.equal(texts(label()).join(''), 'removed-model', 'a missing model falls back to its retained ID')
  missing.__set({ groups: catalog.groups.map((group) => group.id === "workbuddy-cn"
    ? { ...group, models: [{ id: "removed-model", name: "Restored model" }] }
    : group) })
  assert.equal(texts(label()).join(''), 'Restored model', 'the catalogue name returns when the entry is restored')
}

// The trigger names the current model.
hookState.length = 0
hookIndex = 0
const tree = component(props)
assert.ok(texts(tree).some((text) => text.includes('Hy3')), 'the trigger names the current model')

// Two independent controls: the model list and the reasoning level. The model
// control opens a listbox; the level control opens a slider dialog.
const isTrigger = (node) => node.type === 'button' &&
  (node.props['aria-haspopup'] === 'listbox' || node.props['aria-haspopup'] === 'dialog')
const triggers = collect(tree).filter(isTrigger)
assert.equal(triggers.length, 2, 'the model and the reasoning level are two separate controls')

// Both visual modes keep their complete labels in the DOM: the host must be
// able to restore and measure the full row without waiting for a React render.
{
  const nodes = collect(tree)
  assert.equal(tree.props.className, 'dmp-root')
  assert.equal(tree.props['data-compact'], undefined, 'compact belongs to the composer row')
  assert.equal(nodes.filter((node) => node.props.className === 'dmp-trigger-icon').length, 2)
  assert.equal(nodes.filter((node) => String(node.props.className).split(' ').includes('dmp-trigger-text')).length, 2)
  assert.equal(nodes.some((node) => String(node.props.className).includes('dmp-fit-measure')), false)
  for (const trigger of triggers) {
    assert.ok(trigger.props['data-tooltip'].length > 0, 'each visual mode retains the current value tooltip')
    assert.equal(trigger.props.title, undefined, 'only one tooltip is shown')
  }
}

// Opening the model panel offers every model, grouped by provider.
triggers[0].props.onClick()
hookIndex = 0
const openTree = component(props)
const optionButtons = collect(openTree).filter((node) => node.type === 'button' && node.props.role === 'option')
assert.equal(optionButtons.length, 3, 'every model of every group is offered')
assert.ok(texts(openTree).includes('WorkBuddy (Mainland)'), 'groups are labelled by provider')

// One card per provider, not one caption line in a flat column.
//
// Two providers routinely expose the same model names (the official catalogue
// lists a Flash under both DeepSeek and DeepSeek Account), and a flat list makes
// the boundary invisible. The card is the boundary, so it must exist per group,
// name its provider for the assistive tree, and own the group's option buttons.
{
  const cards = collect(openTree).filter((node) => node.props.role === 'group')
  assert.equal(cards.length, catalog.groups.length, 'every provider gets its own card')
  for (const card of cards) {
    assert.ok(typeof card.props['aria-label'] === 'string' && card.props['aria-label'].length > 0,
      'a card names the provider it groups')
    const options = collect(card).filter((node) => node.props.role === 'option')
    assert.equal(options.length, catalog.groups.find((group) => group.name === card.props['aria-label']).models.length,
      'a card holds exactly its own provider models')
  }
}
// ---------------------------------------------------------------------------
// Cards follow the SHIPPED provider order.
// ---------------------------------------------------------------------------
// The shipped picker does not list providers in catalogue order: it lifts
// `deepseek-account` and `deepseek-official` to the top and leaves everything else
// in registration order (`orderModelProviders`). Reproducing that here keeps the
// two lists agreeing — a user who learned the order in `/model` sees it again.
//
// There is no local exception: this picker knows no provider by name, so a
// provider cannot be pinned here. A provider that wants a different card (with a
// balance, a sign-in entry, deployment tabs) contributes one through
// `conversation.input.model.provider-card`; where it sits stays the shipped
// rule's business.
{
  const pkg = '@huai_xin/dsh-workbuddy'
  const orderDirectory = createDirectory({ current: { provider: `${pkg}/cn`, model: 'hy3' } })
  // Registered in an order that differs from the expected result in every way, so
  // a test that passed by accident (catalogue order, alphabetical order) fails.
  orderDirectory.__set({ groups: [
    { id: 'zeta-labs', name: 'Zeta Labs', models: [{ id: 'z1', name: 'Zeta One' }] },
    { id: 'deepseek-official', name: 'DeepSeek Official', models: [{ id: 'ds-off', name: 'DS Off' }] },
    { id: `${pkg}/intl`, name: 'WorkBuddy (Overseas)', models: [{ id: 'hy3', name: 'Hy3' }] },
    { id: 'alpha-co', name: 'Alpha Co', models: [{ id: 'a1', name: 'Alpha One' }] },
    { id: 'deepseek-account', name: 'DeepSeek', models: [{ id: 'ds-acc', name: 'DS Acc' }] },
    { id: `${pkg}/cn`, name: 'WorkBuddy (Mainland)', models: [{ id: 'hy3', name: 'Hy3' }] }
  ] })
  const orderMount = mount({ directory: orderDirectory })
  const orderProps = { ...props, ...orderMount.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  collect(orderMount.component(orderProps)).filter(isTrigger)[0].props.onClick()
  hookIndex = 0

  // Every read starts the hook cursor over: the mini React replays hooks by index,
  // so a render that begins mid-sequence reads another hook's slot and the tree
  // silently comes back in the wrong state.
  const render = () => {
    hookIndex = 0
    return orderMount.component(orderProps)
  }
  const cardTitles = () => collect(render())
    .filter((node) => node.props.role === 'group')
    .map((node) => node.props['aria-label'])

  assert.deepEqual(cardTitles(), [
    'WorkBuddy',
    'DeepSeek',
    'DeepSeek Official',
    'Zeta Labs',
    'Alpha Co'
  ], 'the WorkBuddy card is pinned, then the shipped two, then catalogue order — merged cards keep one slot')

  // One package, two routes: both providers land in ONE card, and the generic card
  // names each section with the part of its display name the shared title does not
  // already say.
  const merged = collect(render()).filter((node) => node.props.role === 'group')
    .find((node) => node.props['aria-label'] === 'WorkBuddy')
  assert.deepEqual(collect(merged)
    .filter((node) => String(node.props.className ?? '').split(' ').includes('dmp-card-section-label'))
    .map((node) => node.children[0]),
  ['Overseas', 'Mainland'],
  'a merged card captions each deployment with the remainder of its own name')

  // A search narrows the list but must not reshuffle it: the surviving card keeps
  // its place instead of jumping to the top as the only result.
  collect(render()).find((node) => node.type === 'input')
    .props.onChange({ target: { value: 'alpha' } })
  assert.deepEqual(cardTitles(), ['Alpha Co'],
    'a single match still reports its provider, so the ordering rule stays observable')
  collect(render()).find((node) => node.type === 'input')
    .props.onChange({ target: { value: '' } })
  assert.deepEqual(cardTitles(), [
    'WorkBuddy',
    'DeepSeek',
    'DeepSeek Official',
    'Zeta Labs',
    'Alpha Co'
  ], 'clearing the query restores the provider order, pin included')
}

// ---------------------------------------------------------------------------
// Card contributions. The picker draws the FRAME and a contribution draws the
// BODY (v2, keys "<cardKey>#body" / "<cardKey>#head"); without a body
// contribution the picker draws its generic card. The v1 whole-card form is
// intentionally no longer probed.
// ---------------------------------------------------------------------------
{
  const PROVIDER_CARD_SLOT = 'conversation.input.model.provider-card'
  const pkg = '@huai_xin/dsh-workbuddy'

  /**
   * Match boundRenderSlot: return a function element WITHOUT children first.
   * Only when React evaluates the outlet does it read the live registry and
   * select the contribution or fallback inside a display-contents anchor.
   */
  const slotWith = (entries) => {
    const calls = []
    const SlotOutlet = ({ owner, opts }) => {
      const contribution = entries[opts.entryKey]
      return React.createElement('div', { 'data-slot-entry': opts.entryKey, style: { display: 'contents' } },
        contribution === undefined ? opts.fallback : contribution(owner))
    }
    const renderSlot = (key, owner, opts) => {
      calls.push({ key, owner, opts })
      return React.createElement(SlotOutlet, { owner, opts })
    }
    return { calls, renderSlot }
  }

  const openWith = (renderSlot) => {
    const slotProps = { ...props, renderSlot }
    hookState.length = 0
    hookIndex = 0
    collect(component(slotProps)).filter(isTrigger)[0].props.onClick()
    hookIndex = 0
    return component(slotProps)
  }
  const groupOf = (tree, title) => collect(tree)
    .find((node) => node.props.role === 'group' && node.props['aria-label'] === title)

  // v2: the contributed body replaces the rows, the picker keeps the frame, and
  // the optional header accessory lands INSIDE the picker's head.
  {
    // This fixture's WorkBuddy card holds a single provider, so its card key is
    // the provider id itself.
    const provider = 'workbuddy-cn'
    const { calls, renderSlot } = slotWith({
      [provider + '#body']: (owner) => React.createElement('div', { 'data-body': owner.cardKey }),
      [provider + '#head']: () => React.createElement('button', { 'data-head-accessory': '' })
    })
    const tree = openWith(renderSlot)
    assert.equal(collect(tree).filter((node) => node.props.role === 'group').length,
      catalog.groups.length,
      'the frame stays local for every card; a v2 contribution replaces only the body')

    const card = groupOf(tree, 'WorkBuddy (Mainland)')
    assert.ok(card, 'the WorkBuddy card is still drawn by the picker')
    assert.ok(collect(card).some((node) => node.props['data-body'] !== undefined),
      'the contributed body is inside the picker frame')
    assert.equal(collect(card)
      .filter((node) => String(node.props.className ?? '').split(' ').includes('dmp-item')).length,
    0, 'the contributed body replaces the generic model rows')
    const head = collect(card).find((node) => String(node.props.className ?? '').split(' ').includes('dmp-card-head'))
    const headParts = head.children.filter((child) => child && typeof child === 'object')
    // The host wraps the accessory in its own anchor, so look inside each head child.
    const accessoryAt = headParts.findIndex((child) =>
      collect(child).some((node) => node.props['data-head-accessory'] !== undefined))
    assert.ok(accessoryAt >= 0, 'the header accessory is placed in the card head')
    assert.ok(accessoryAt < headParts.length - 1, 'and before the chevron, which always closes the row')

    const bodyCall = calls.find((call) => call.opts.entryKey === provider + '#body')
    assert.equal(bodyCall.key, PROVIDER_CARD_SLOT, 'the provider-card child is the slot rendered')
    assert.equal(bodyCall.owner.version, 2, 'a body contribution is told which contract it got')
    assert.equal(bodyCall.owner.cardKey, provider, 'the card key is the entry key prefix')
    assert.ok(Array.isArray(bodyCall.owner.sections), 'the ordered sections reach the body')
    assert.equal(typeof bodyCall.owner.renderSection, 'function', 'the section frame is offered')
    assert.equal(typeof bodyCall.owner.renderItem, 'function', 'the model rows are offered')
    assert.equal(typeof bodyCall.owner.renderRow, 'function',
      'and a row with room for the provider\'s own decoration')
    assert.equal(typeof bodyCall.owner.onSelectModel, 'function', 'the body can submit a model without rebuilding the row')
    assert.ok(bodyCall.owner.selection !== undefined, 'the current selection reaches the body')
    assert.equal(typeof bodyCall.owner.renderLabel, 'function', 'the label helper reaches the body')
    assert.equal(typeof bodyCall.owner.onSelectSection, 'function', 'the body can switch the deployment')
    const leading = React.createElement('i', { 'data-leading': '' })
    const trailing = React.createElement('b', { 'data-trailing': '' })
    const decoratedRow = bodyCall.owner.renderRow(catalog.groups[0], catalog.groups[0].models[0], { leading, trailing })
    assert.equal(decoratedRow.children[0].props['data-leading'], '', 'row renders leading decoration before the name')
    assert.equal(decoratedRow.children[2].props['data-trailing'], '', 'row renders trailing decoration after the name')
    assert.equal(decoratedRow.children[1].props.className, 'dmp-item-name', 'row keeps the model name in the middle')
    assert.equal(bodyCall.owner.folded, undefined,
      'fold state stays with the picker: a folded card does not render its body at all')
    assert.equal(calls.filter((call) => call.opts.entryKey === provider + '#head').length, 1,
      'the header accessory is dispatched separately with an empty fallback')
    assert.equal(calls.some((call) => call.opts.entryKey === provider), false,
      'the removed v1 whole-card entry is never probed')
  }

  // A real Host returns an unevaluated outlet with no children at this call site.
  // The picker must pass its generic body as fallback instead of treating that
  // empty-looking React element as a miss.
  {
    const delayed = (key, owner, opts) => React.createElement('div', { 'data-delayed-entry': opts.entryKey })
    const tree = openWith(delayed)
    const card = groupOf(tree, 'WorkBuddy (Mainland)')
    assert.ok(card, 'the delayed outlet still leaves the card frame in place')
    assert.equal(collect(card).filter((node) => String(node.props.className ?? '').split(' ').includes('dmp-item')).length,
      0, 'an unevaluated body outlet is not mistaken for a generic fallback')
  }

  // A miss renders the fallback INSIDE the anchor: the picker must keep its own
  // frame and rows, or a composition without the provider plugin loses the card.
  {
    const { renderSlot } = slotWith({})
    const tree = openWith(renderSlot)
    assert.equal(collect(tree).filter((node) => node.props.role === 'group').length,
      catalog.groups.length,
      'a contribution that declines leaves the generic card in place')
    assert.ok(collect(groupOf(tree, 'WorkBuddy (Mainland)'))
      .some((node) => String(node.props.className ?? '').split(' ').includes('dmp-item')),
    'and the generic model rows are still drawn')
  }
}

// A client plugin has no writable Cordis config, so the durable store is the same
// localStorage the shipped client plugins use for their own UI state (sidebar
// width, composer drafts). A mount reads the set once; a toggle writes it back.
{
  const cells = new Map()
  globalThis.localStorage = {
    getItem: (key) => (cells.has(key) ? cells.get(key) : null),
    setItem: (key, value) => { cells.set(key, String(value)) },
    removeItem: (key) => { cells.delete(key) }
  }
  try {
    const foldMount = mount()
    const foldProps = { ...props, ...foldMount.options.inject('session-1') }
    hookState.length = 0
    hookIndex = 0
    collect(foldMount.component(foldProps)).filter(isTrigger)[0].props.onClick()
    hookIndex = 0
    const foldTree = foldMount.component(foldProps)
    const card = collect(foldTree).find((node) => node.props.role === 'group')
    // The shipped order, not the catalogue's: `deepseek-account` leads here
    // because this fixture's other provider is not under a pinned package. The
    // ordering rule itself is pinned in its own block below.
    assert.equal(card.props['aria-label'], 'DeepSeek', 'the first card follows the provider order')

    const toggle = collect(card).find((node) => node.type === 'button' && node.props['aria-expanded'] === true)
    assert.ok(toggle, 'an open card exposes a fold control')
    assert.equal(toggle.props.title, '收起', 'the control is labelled in the active language')

    toggle.props.onClick()
    hookIndex = 0
    const foldedTree = foldMount.component(foldProps)
    const foldedCard = collect(foldedTree).find((node) => node.props.role === 'group')
    assert.equal(collect(foldedCard).filter((node) => node.props.role === 'option').length, 0,
      'a folded card renders no model rows')
    assert.equal(cells.size, 1, 'the fold is written to storage')

    // The next start: a fresh mount reads the set back before any interaction.
    const nextMount = mount()
    const nextProps = { ...props, ...nextMount.options.inject('session-1') }
    hookState.length = 0
    hookIndex = 0
    collect(nextMount.component(nextProps)).filter(isTrigger)[0].props.onClick()
    hookIndex = 0
    const restored = nextMount.component(nextProps)
    const restoredCard = collect(restored).find((node) => node.props.role === 'group')
    assert.equal(collect(restoredCard).filter((node) => node.props.role === 'option').length, 0,
      'the fold survives a remount')

    // Searching opens every card for the duration of the query without discarding
    // the saved fold.
    hookIndex = 0
    const type = (text) => {
      hookIndex = 0
      const box = collect(nextMount.component(nextProps)).find((node) => node.type === 'input')
      box.props.onChange({ target: { value: text } })
      hookIndex = 0
      return nextMount.component(nextProps)
    }
    const searching = type('hy3')
    assert.ok(collect(searching).some((node) => node.props.role === 'option'),
      'a search shows matches even inside a folded card')
    const cleared = type('')
    assert.equal(collect(cleared).find((node) => node.props.role === 'group')
      .props.className.includes('dmp-card-folded'), true,
      'clearing the query restores the saved fold')

    // A fold control is not offered while a search forces the cards open.
    assert.ok(!collect(searching).some((node) => node.type === 'button'
      && String(node.props.className ?? '').includes('dmp-card-head')),
      'the header is not a fold control while searching')
  } finally {
    delete globalThis.localStorage
  }
}

// ---------------------------------------------------------------------------
// Providers registered under one package share a card.
// ---------------------------------------------------------------------------
// One plugin may register several routes (two deployments of one product). Two
// cards would mean two headers saying almost the same thing and no way to compare
// the rows; the package prefix in the id is what groups them, so this file never
// learns the plugin name. The generic card captions each section with the part of
// its display name the shared title does not already say.
{
  const pkg = '@huai_xin/dsh-workbuddy'
  const directory = createDirectory({ current: { provider: `${pkg}/cn`, model: 'hy3' } })
  directory.__set({ groups: [
    { id: `${pkg}/cn`, name: 'WorkBuddy (Mainland)', models: [
      { id: 'hy3', name: 'Hy3' },
      { id: 'pro', name: 'DeepSeek-V4-Pro' }
    ] },
    { id: `${pkg}/intl`, name: 'WorkBuddy (Overseas)', models: [
      { id: 'hy3', name: 'Hy3' }
    ] }
  ] })
  const mergedMount = mount({ directory })
  const mergedProps = { ...props, ...mergedMount.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  collect(mergedMount.component(mergedProps)).filter(isTrigger)[0].props.onClick()
  hookIndex = 0
  const mergedTree = mergedMount.component(mergedProps)
  const cards = collect(mergedTree).filter((node) => node.props.role === 'group')
  assert.equal(cards.length, 1, 'two deployments of one package share one card')
  assert.equal(cards[0].props['aria-label'], 'WorkBuddy', 'the card is named by the shared prefix')
  assert.ok(!texts(cards[0]).includes(`${pkg}/cn`),
    'the header names the provider, it does not print the provider id')

  // Both sections are listed at once: the generic card has no tab strip (that is
  // a provider-plugin contribution), so a caption is what says which deployment a
  // row belongs to.
  assert.deepEqual(collect(cards[0])
    .filter((node) => String(node.props.className ?? '').split(' ').includes('dmp-card-section-label'))
    .map((node) => node.children[0]),
  ['Mainland', 'Overseas'],
  'each section is captioned with the remainder of its own display name')

  const mergedOptions = collect(cards[0]).filter((node) => node.props.role === 'option')
  assert.equal(mergedOptions.length, 3, 'every deployment lists its rows')
  assert.deepEqual(mergedOptions.map((node) => node.props.key),
    [`${pkg}/cn:pro`, `${pkg}/cn:hy3`, `${pkg}/intl:hy3`],
    'a pick still carries the exact provider id it came from')
  assert.deepEqual(mergedOptions.map((node) => texts(node).join(' ').match(/DeepSeek-V4-Pro|Hy3/)?.[0]),
    ['DeepSeek-V4-Pro', 'Hy3', 'Hy3'],
    'rows are listed by name, whatever order the provider registered them in')

  // A row carries only its name here. Load dots, prices and availability chips are
  // drawn by the plugin that owns the provider, inside its contributed card.
  assert.ok(!collect(cards[0]).some((node) =>
    String(node.props.className ?? '').includes('dmp-item-dot')),
    'the generic row carries no provider-specific decoration')
}

const searchBox = collect(openTree).find((node) => node.type === 'input')
assert.equal(searchBox?.props.placeholder, '搜索模型', 'the search box is localised')

// Selecting submits the full triple through the injected `select`, which is the
// shipped directory's own entry point. The component is never handed the Host
// remote, so there is no second path it could take — the pass-through contract is
// asserted separately where the registration is exercised.
await optionButtons[1].props.onClick()
await new Promise((resolve) => setTimeout(resolve, 0))

// A successful pick KEEPS the list open: picking is a comparison, not a commit.
{
  hookIndex = 0
  const afterPick = component(props)
  const stillOpen = collect(afterPick).find((node) => node.props.role === 'listbox')
  assert.ok(stillOpen !== undefined, 'choosing a model leaves the list open')
}

// ---------------------------------------------------------------------------
// Search ranks like the shipped menus, not by plain substring.
// ---------------------------------------------------------------------------
// `gpt61` cannot be a substring of `GPT-6.1-Sol`, but it IS an ordered
// subsequence — which is exactly what the host's own `/` menu accepts. The
// ranking is vendored from `rankByName` so the results match it step for step.
{
  const directory = createDirectory({ current: { provider: 'test', model: 'gpt61' } })
  directory.__set({ groups: [{ id: 'test', name: 'Test', models: [
    { id: 'gpt61', name: 'GPT-6.1-Sol' },
    { id: 'hy3', name: 'Hy3' },
    { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro' }
  ] }] })
  const searchMount = mount({ directory })
  const searchProps = { ...props, ...searchMount.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  collect(searchMount.component(searchProps)).filter(isTrigger)[0].props.onClick()

  const type = (text) => {
    hookIndex = 0
    const box = collect(searchMount.component(searchProps)).find((node) => node.type === 'input')
    box.props.onChange({ target: { value: text } })
    hookIndex = 0
    return collect(searchMount.component(searchProps))
      .filter((node) => node.props.role === 'option')
      .map((node) => texts(node).join(''))
  }

  assert.deepEqual(type('gpt61'), ['GPT-6.1-Sol'],
    'a query that only matches as a subsequence still finds the model')
  assert.deepEqual(type('dsp'), ['DeepSeek V4 Pro'],
    'the model id is a second search key beside the display name')
  assert.deepEqual(type('  '), ['DeepSeek V4 Pro', 'GPT-6.1-Sol', 'Hy3'],
    'a blank query restores the full list, sorted by name')
  assert.deepEqual(type('zzz'), [], 'a query that matches nothing yields no rows')
}

// The level control shows the level in effect, and opening it reveals a slider
// over the model's declared levels. A fresh mount is used because the click above
// moved the directory's current selection to a model with no reasoning metadata.
{
  const levelMount = mount()
  const levelProps = { ...props, ...levelMount.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  const levelTree = levelMount.component(levelProps)
  const levelTrigger = collect(levelTree).filter(isTrigger)[1]
  assert.ok(texts(levelTree).some((text) => text.includes('快速')),
    'the level control shows the level in effect (the adapter default)')

  levelTrigger.props.onClick()
  hookIndex = 0
  const levelPanel = levelMount.component(levelProps)
  // The slider is a real range input; its max is the last level index.
  const range = collect(levelPanel).find((node) => node.type === 'input' && node.props.type === 'range')
  assert.ok(range, 'the level control is a slider')
  assert.equal(range.props.max, 1, 'the slider spans the two levels the model declares')
  assert.equal(range.props.defaultValue, 0, 'the slider sits on the level in effect')
  assert.equal(range.props['aria-label'], '思考强度', 'the slider has a localised accessible name')
  assert.equal(range.props['aria-valuetext'], '快速', 'screen readers receive the current level name')
  // The input is a native range, so arrow keys / Home / End work without extra
  // handlers; what matters is that it is enabled and reports every stop.
  assert.equal(range.props.disabled, false, 'a normal session can adjust the level')
  assert.equal(typeof range.props.onInput, 'function', 'every stop the pointer passes is reported')
  const ticks = collect(levelPanel).filter((node) => node.props.className?.includes('dmp-slider-tick'))
  assert.equal(ticks.length, 2, 'each declared effort remains a clickable label')
  assert.equal(ticks[0].props['aria-pressed'], true, 'the active level is addressable')
  assert.equal(ticks[1].props['aria-pressed'], false, 'inactive levels are not announced as selected')
  assert.ok(texts(levelPanel).includes('更高的强度通常需要更多思考时间。'), 'the effort hint is localised')
  assert.ok(texts(levelPanel).some((text) => text.includes('深思')),
    'every declared level is labelled under the rail')

  // Dragging the slider submits ONCE, on release, and must NOT close the panel.
  // Two earlier bugs are pinned here: closing on the first stop made the popover
  // vanish before the animation played, and committing on every `input` event
  // queued a Host request per stop while the directory flipped to `selecting`.
  let submitted
  const recording = {
    ...levelProps,
    select: async (selection) => { submitted = selection; return { ok: true, value: undefined } }
  }
  hookIndex = 0
  const dragging = levelMount.component(recording)
  const dragRange = collect(dragging).find((node) => node.type === 'input' && node.props.type === 'range')

  // Moving the pointer reports the stop for the visuals, without a Host call.
  dragRange.props.onInput({ target: { value: '1' } })
  assert.equal(submitted, undefined, 'a drag in progress does not submit anything')

  // Releasing commits exactly once.
  await dragRange.props.onChange({ target: { value: '1' } })
  assert.deepEqual(submitted, { provider: 'workbuddy-cn', model: 'hy3', reasoningEffort: 'high' },
    'releasing the slider submits the level it landed on, with the current model')

  // The panel is still open: the slider is still in the tree after the change.
  hookIndex = 0
  const afterDrag = levelMount.component(recording)
  assert.ok(collect(afterDrag).some((node) => node.type === 'input' && node.props.type === 'range'),
    'the level popover stays open after a level change')
}

// The thumb tracks the pointer DURING a drag, before any Host round trip.
//
// This is the "slider does not follow the mouse" regression: the painted thumb
// used to be positioned from the confirmed selection, which only changes after the
// Host answers, so it snapped back on every render. The slider now owns a drag
// position of its own; `onInput` must move it without submitting anything.
{
  const liveMount = mount()
  const liveProps = { ...props, ...liveMount.options.inject('session-1') }
  let submitted
  const recording = {
    ...liveProps,
    select: async (selection) => { submitted = selection; return { ok: true, value: undefined } }
  }
  hookState.length = 0
  hookIndex = 0
  // Open the level popover.
  collect(liveMount.component(recording)).filter(isTrigger)[1].props.onClick()

  hookIndex = 0
  const open = liveMount.component(recording)
  const range = collect(open).find((node) => node.type === 'input' && node.props.type === 'range')
  assert.equal(range.props.defaultValue, 0, 'the slider starts on the confirmed level')

  // Move the pointer to the last stop: visuals must follow, Host must not be called.
  hookIndex = 0
  const beforeMove = liveMount.component(recording)
  const liveRange = collect(beforeMove).find((node) => node.type === 'input' && node.props.type === 'range')
  liveRange.props.onInput({ target: { value: '1' } })
  assert.equal(submitted, undefined, 'a drag in progress does not submit anything')

  hookIndex = 0
  const moved = liveMount.component(recording)
  const slider = collect(moved).find((node) => typeof node.props.className === 'string'
    && node.props.className.split(' ').includes('dmp-slider'))
  assert.equal(slider?.props.style['--dmp-effort-at'], '100%',
    'the thumb follows the pointer before the Host confirms')
  assert.ok(String(slider?.props.className).includes('dmp-slider-dragging'),
    'a drag is flagged so the knob, fill and emitter snap instead of easing')
}

// Switching models starts the new model at ITS default level.
//
// `selection.reasoningEffort` belongs to the SESSION, not the model. After a
// switch it still carries the previous model's level, and two things go wrong if
// that value is inherited:
//
//  - the new model may not declare it at all, so the tag rendered blank and
//    looked like the control had disappeared;
//  - even when both models declare it, inheriting silently starts the new model
//    at a level the user never chose for it.
//
// Both cases are covered here: `xhigh` (not declared by the target) and `high`
// (declared by both, still must not be inherited).
{
  const switchTo = (previousLevel) => {
    const directory = createDirectory({ current: { provider: 'test', model: 'reasoner', reasoningEffort: previousLevel } })
    directory.__set({ groups: [{ id: 'test', models: [{ id: 'reasoner', name: 'Reasoner',
      reasoning: {
        efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
        defaultEffort: 'low'
      } }] }] })
    const mounted = mount({ directory })
    const viewProps = { ...props, ...mounted.options.inject('session-1') }
    // First render teaches the component which model it is showing.
    hookState.length = 0
    hookIndex = 0
    mounted.component(viewProps)
    // The session moves to a DIFFERENT model; its level set has a default of low.
    directory.__set({ current: { provider: 'test', model: 'other', reasoningEffort: previousLevel } })
    directory.__set({ groups: [{ id: 'test', models: [{
      id: 'other',
      name: 'Other',
      reasoning: {
        efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
        defaultEffort: 'low'
      }
    }] }] })
    hookIndex = 0
    return collect(mounted.component(viewProps))
  }

  const afterUndeclared = switchTo('xhigh')
  const tagA = afterUndeclared.filter(isTrigger)[1]
  assert.ok(tagA, 'the level tag is present for a model that declares levels')
  assert.equal(texts(tagA).join(''), 'Low',
    'a level the new model does not declare falls back to its default instead of rendering blank')

  const afterShared = switchTo('high')
  const tagB = afterShared.filter(isTrigger)[1]
  assert.equal(texts(tagB).join(''), 'Low',
    'a level the new model DOES declare is still not inherited across a model switch')
}

// A model that declares levels but NO default still shows one.
//
// `reasoningEfforts` can list stops without naming a default — the
// `openai-responses` models in a real profile do exactly that (five levels, no
// default). Reading `defaultEffort` verbatim left the id undefined, so the tag
// rendered with an empty label even though the slider had five stops. The first
// declared level is the fallback, because that is what an unspecified request uses.
{
  const directory = createDirectory({ current: { provider: 'test', model: 'sol', reasoningEffort: undefined } })
  directory.__set({ groups: [{ id: 'test', models: [{
    id: 'sol',
    name: 'GPT-6.1-Sol',
    reasoning: {
      // No `defaultEffort` at all — this is the shape that broke.
      efforts: [
        { id: 'low', name: 'Low' },
        { id: 'medium', name: 'Medium' },
        { id: 'high', name: 'High' },
        { id: 'xhigh', name: 'X-High' },
        { id: 'max', name: 'Max' }
      ]
    }
  }] }] })
  const mounted = mount({ directory })
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  const tree = mounted.component(viewProps)
  const tag = collect(tree).filter(isTrigger)[1]
  assert.ok(tag, 'the level tag is present when levels are declared without a default')
  assert.equal(texts(tag).join(''), 'Low',
    'a missing default falls back to the first declared level instead of rendering blank')
}

// The effort view also handles a lone stop, many stops, and a locked composer.
{
  const effortView = (efforts, activeId, locked = false, locale = 'zh-CN') => {
    const directory = createDirectory({ current: {
      provider: 'test', model: 'reasoner', reasoningEffort: activeId
    } })
    directory.__set({ groups: [{ id: 'test', models: [{ id: 'reasoner', name: 'Reasoner',
      reasoning: { efforts, defaultEffort: efforts[0]?.id } }] }] })
    const mounted = mount({ directory, locale })
    const viewProps = { ...props, ...mounted.options.inject('session-1'), locked }
    hookState.length = 0
    hookIndex = 0
    const trigger = collect(mounted.component(viewProps)).filter(isTrigger)[1]
    // Test setup opens the view even when the trigger is disabled, so the panel's
    // own disabled state is checked as well as the trigger's.
    trigger.props.onClick()
    hookIndex = 0
    return { trigger, nodes: collect(mounted.component(viewProps)), viewProps, mounted }
  }
  const one = effortView([{ id: 'high', name: 'High' }], 'high')
  const loneSlider = one.nodes.find((node) => node.props.className === 'dmp-slider')
  assert.equal(loneSlider.props.style['--dmp-effort-at'], '50%', 'a lone stop is centred')
  assert.equal(one.nodes.find((node) => node.props.type === 'range').props.disabled, true,
    'a lone effort has no draggable range')

  const levels = ['off', 'minimal', 'low', 'medium', 'high', 'max'].map((id) => ({ id, name: id }))
  const many = effortView(levels, 'max', true, 'en-US')
  const manyRange = many.nodes.find((node) => node.props.type === 'range')
  assert.equal(manyRange.props.max, 5, 'all six provider-declared levels remain available')
  assert.equal(manyRange.props.defaultValue, 5, 'the last level maps to the rail endpoint')
  assert.equal(manyRange.props['aria-label'], 'Reasoning effort', 'English effort copy is wired')
  assert.equal(many.trigger.props.disabled, true, 'the effort trigger respects a locked composer')
  assert.equal(manyRange.props.disabled, true, 'the range respects a locked composer')
  assert.ok(many.nodes.filter((node) => node.props.className?.includes('dmp-slider-tick'))
    .every((node) => node.props.disabled === true), 'all jump targets respect a locked composer')

  // The WHOLE stylesheet, not a slice: splitting on a comment marker used to hide
  // every literal above it and would turn into a TypeError the moment that comment
  // was renamed.
  const css = readFileSync(new URL('src/ui/styles.js', root), 'utf8')
  assert.ok(css.includes('export const CSS'), 'the stylesheet source was read, not some stray file')
  // Theme tokens everywhere, with two deliberate exceptions:
  //
  // 1. Pure black and pure white. Those read the same in both themes (an outline must
  //    look like an outline, a knob must look raised), so a token would only make them
  //    less predictable.
  // 2. The two tier accents. These are not this plugin's invention — they are the
  //    dark-background hues Codex's own TUI uses for its Ultra (violet) and Max
  //    (amber) tiers, adopted so the two highest levels match that convention. The
  //    host exposes no token for them, and inventing one via color-mix would drift
  //    from the source values.
  //
  // A contributing plugin's own identity colour is NOT in this sheet: it lives in the
  // contributor's stylesheet and reaches the shell through var(--dmp-accent). If a hex
  // ever shows up here again, it has to be argued for in this list.
  //
  // Any other mid-tone literal is rejected — anywhere in the sheet, not just below
  // the slider.
  const TIER_ACCENTS = ['ba82ff', 'f7c473']
  const literals = [...css.matchAll(/(#[0-9a-f]{3,8}\b|rgba?\([^)]*\))/gi)].map((m) => m[0])
  const forbidden = literals.filter((value) => {
    const hex = /^#([0-9a-f]{3,8})$/i.exec(value)
    if (hex === null) return true
    const digits = hex[1].length === 3
      ? hex[1].split('').map((digit) => digit + digit).join('')
      : hex[1].slice(0, 6)
    const lower = digits.toLowerCase()
    return !['000000', 'ffffff'].includes(lower) && !TIER_ACCENTS.includes(lower)
  })
  assert.deepEqual(forbidden, [],
    'effort styles use theme tokens, never mid-tone literal colours')
  // The tier colours must actually be wired to the two top stops, not merely allowed
  // by the filter above. Each hex is traced back to the rule that DECLARES it (the
  // selector between the previous '}' and this '{'), so a rule that loses its colour
  // fails even if the value still appears somewhere else in the sheet — and a rule
  // that merely reads var(--dmp-accent) cannot satisfy the check by accident.
  const flat = css.replace(/\s+/g, ' ')
  const declaringSelector = (hex) => {
    const at = flat.indexOf(hex)
    if (at < 0) return ''
    const open = flat.lastIndexOf('{', at)
    const close = flat.lastIndexOf('}', at)
    return open < 0 ? '' : flat.slice(close + 1, open)
  }
  assert.match(declaringSelector("ba82ff"), /\[data-tier="top"\]/,
    'the top level takes the violet tier accent')
  assert.match(declaringSelector("f7c473"), /\[data-tier="high"\]/,
    'the second-highest level takes the amber tier accent')
  assert.ok(css.includes('prefers-reduced-motion'), 'the effort view respects reduced motion')
}

// Every panel asks the host to lift the composer's stacking context.
//
// The chat's "jump to latest" button is a SIBLING of the composer seat and paints at
// z-index 8, while the seat sits at z-index 7. A panel is a descendant of the seat, so
// no z-index of its own can paint over that button — a child cannot escape its
// parent's stacking context. The host exposes one supported hook: the seat is raised
// to z-index 9 when it CONTAINS `[data-trigger-menu]`, so each panel carries it.
for (const [label, className, index] of [
  ['model', 'dmp-panel', 0],
  ['effort', 'dmp-panel dmp-panel-slider', 1]
]) {
  // A fresh mount per panel: the shared fixture's catalogue carries no reasoning
  // levels, so the level trigger only exists on a mount whose model declares them.
  const mounted = mount()
  const viewProps = { ...props, ...mounted.options.inject('session-1') }

  hookState.length = 0
  hookIndex = 0
  const trigger = collect(mounted.component(viewProps)).filter(isTrigger)[index]
  assert.ok(trigger, `the ${label} trigger renders`)

  trigger.props.onClick()
  hookIndex = 0
  const panel = collect(mounted.component(viewProps))
    .find((node) => node.props.className === className)
  assert.ok(panel, `the ${label} panel opens`)
  assert.equal(panel.props['data-trigger-menu'], '',
    `the ${label} panel asks the host to raise the composer above the jump-to-latest button`)
}
// Reset the panel state for the tests that follow.
hookState.length = 0
hookIndex = 0

// ---------------------------------------------------------------------------
// The slider's DOM value follows a level chosen WITHOUT a drag.
// ---------------------------------------------------------------------------
// The range input is uncontrolled, so its internal value is written once on
// mount. Clicking a label under the rail (or a level arriving from /model)
// changes `activeId` without a gesture, and the next key press would otherwise
// start from the stale stop. A drag must NOT be written to — that is what keeps
// the thumb glued to the pointer.
{
  const directory = createDirectory({ current: { provider: 'test', model: 'reasoner', reasoningEffort: 'low' } })
  directory.__set({ groups: [{ id: 'test', models: [{ id: 'reasoner', name: 'Reasoner',
    reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'low' } }] }] })
  const mounted = mount({ directory })
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  collect(mounted.component(viewProps)).filter(isTrigger)[1].props.onClick()

  // Stand in for the DOM node React would attach: the sync effect writes `value`.
  const node = { value: '0' }
  const findRange = (tree) => collect(tree).find((candidate) =>
    candidate.type === 'input' && candidate.props.type === 'range')

  hookIndex = 0
  const opened = mounted.component(viewProps)
  // `collect` expands the function components, which is what runs their hooks —
  // reading the tree without it would never execute the slider's sync effect.
  const range = findRange(opened)
  assert.ok(range, 'the slider renders inside the open level panel')
  // The ref is attached by React in the real runtime; here it is wired by hand,
  // then the component re-renders so the sync effect can run against it.
  range.props.ref.current = node

  // Click the second label: the level changes, no drag happened.
  hookIndex = 0
  const ticks = collect(mounted.component(viewProps))
    .filter((candidate) => candidate.props.className?.includes('dmp-slider-tick'))
  ticks[1].props.onClick()
  // A render pass is what runs the slider's effects; `collect` expands into the
  // slider component, `component` alone would only build the outer tree.
  hookIndex = 0
  collect(mounted.component(viewProps))
  assert.equal(node.value, '1',
    'a level chosen by clicking its label is written back to the range input')
}

// ---------------------------------------------------------------------------
// Settling a LEVEL must not disturb the MODEL trigger.
// ---------------------------------------------------------------------------
// The directory reports one `selecting` status for both kinds of selection, and
// `pending` carries the triple. Treating them alike made every slider stop flip
// the model button to "Switching…" and dim it, so dragging the level back and
// forth made the model name flash on each commit — even though the model never
// changed.
{
  const directory = createDirectory({
    current: { provider: 'workbuddy-cn', model: 'hy3', reasoningEffort: 'low' }
  })
  const mounted = mount({ directory })
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  mounted.component(viewProps)

  const renderTriggers = () => {
    hookIndex = 0
    const nodes = collect(mounted.component(viewProps))
    return nodes.filter(isTrigger)
  }

  // The same model, a different level: `pending` names the model already in effect.
  directory.__set({
    status: 'selecting',
    pending: { provider: 'workbuddy-cn', model: 'hy3', reasoningEffort: 'high' }
  })
  const [modelTrig, effortTrig] = renderTriggers()
  assert.equal(modelTrig.props.disabled, false,
    'settling a level does not disable the model trigger')
  assert.ok(!texts(modelTrig).some((text) => text.includes('切换中')),
    'settling a level does not flip the model trigger to "switching"')
  assert.ok(texts(modelTrig).some((text) => text.includes('Hy3')),
    'the model trigger keeps naming the model while a level settles')
  assert.equal(effortTrig.props.disabled, false,
    'the level trigger stays live while its own change settles, so a drag is not cut short')

  // A different model is a genuine switch, and the trigger says so without moving:
  // it stays enabled, keeps naming the model, and raises `aria-busy`. Swapping the
  // label to "switching…" resized and dimmed the button on every pick, which with
  // the panel staying open read as a flicker.
  directory.__set({
    status: 'selecting',
    pending: { provider: 'deepseek-account', model: 'deepseek-v4-pro' }
  })
  const [switchingTrig] = renderTriggers()
  assert.equal(switchingTrig.props.disabled, false,
    'a model switch does not disable the trigger, so the composer does not blink')
  assert.equal(switchingTrig.props['aria-busy'], true,
    'a model switch is announced to assistive tech instead')
  assert.ok(!texts(switchingTrig).some((text) => text.includes('切换中')),
    'the trigger keeps naming the model while the switch settles')
}

// ---------------------------------------------------------------------------
// A rejected selection raises a collapsed notice above the panels.
// ---------------------------------------------------------------------------
// The notice is the ONLY surface for a failure: the panels carry catalogue
// errors, never a raw `code: message` from a rejected switch. Toggling it shows
// the detail, and it also must not leave the model list open as if it succeeded.
{
  const mounted = mount()
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  const rejecting = {
    ...viewProps,
    select: async () => ({ ok: false, error: { code: 'session/writer-held', message: 'another writer holds this session' } })
  }
  hookState.length = 0
  hookIndex = 0
  collect(mounted.component(rejecting)).filter(isTrigger)[0].props.onClick()

  hookIndex = 0
  const withOptions = collect(mounted.component(rejecting))
  const rows = withOptions.filter((candidate) => candidate.props.role === 'option')
  await rows[0].props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))

  hookIndex = 0
  const failed = collect(mounted.component(rejecting))
  const notice = failed.find((candidate) => candidate.props.className === 'dmp-notice')
  assert.ok(notice, 'a rejected switch raises a notice')
  assert.ok(failed.some((candidate) => candidate.props.role === 'listbox'),
    'the list stays open after a rejection, so another model can be picked without reopening it')
  assert.equal(texts(notice).join(''), '切换失败', 'the notice is collapsed to its summary by default')
  assert.ok(!texts(notice).some((text) => text.includes('writer-held')),
    'the raw provider error is not shown until the notice is expanded')

  const toggle = collect(notice).find((candidate) => candidate.type === 'button')
  assert.equal(toggle.props['aria-expanded'], false, 'the notice starts collapsed')
  toggle.props.onClick()
  hookIndex = 0
  const expanded = collect(mounted.component(rejecting))
    .find((candidate) => candidate.props.className === 'dmp-notice')
  assert.ok(texts(expanded).some((text) => text.includes('session/writer-held: another writer holds this session')),
    'expanding the notice reveals the raw error')

  // The failure belongs to the notice, not to the panels: none of the model
  // panel's own notes may repeat it.
  assert.ok(!failed.some((candidate) => candidate.props.className?.includes('dmp-note-error')),
    'a selection failure is not rendered as a panel note')
}

// An unavailable session renders nothing at all.
hookState.length = 0
hookIndex = 0
assert.equal(component({ ...props, available: false }), null,
  'an addressed subagent session renders no picker control')

// The other locale is wired too.
{
  const english = mount({ locale: 'en-US' })
  hookState.length = 0
  hookIndex = 0
  const englishProps = { ...props, ...english.options.inject('session-1') }
  const englishTrigger = collect(english.component(englishProps)).find(isTrigger)
  englishTrigger.props.onClick()
  hookIndex = 0
  const englishBox = collect(english.component(englishProps)).find((node) => node.type === 'input')
  assert.equal(englishBox?.props.placeholder, 'Search models',
    'the English dictionary is used for an English locale')
}

// ---------------------------------------------------------------------------
// Both popovers centre on their trigger instead of hugging a fixed side.
// ---------------------------------------------------------------------------
// A fixed side anchor drifts away from the button the user pressed, and near a
// screen edge it pushes the panel out of the window. The shared hook measures the
// trigger, centres the panel on it, then clamps the result.
{
  const panelStyle = (tree, className) => {
    const node = collect(tree).find((candidate) => candidate.props.className === className)
    return node?.props.style
  }

  const mounted = mount()
  const viewProps = { ...props, ...mounted.options.inject('session-1') }

  // The model list.
  hookState.length = 0
  hookIndex = 0
  collect(mounted.component(viewProps)).filter(isTrigger)[0].props.onClick()
  hookIndex = 0
  const modelStyle = panelStyle(mounted.component(viewProps), 'dmp-panel')
  assert.ok(modelStyle, 'the model panel renders')
  // This harness has no layout engine, so the trigger measures 0x0 and the hook
  // never commits an anchor: the panel must stay parked off-screen and hidden
  // rather than fall back to `left: 0` (that fallback is what used to make the
  // chat jump). The arithmetic is covered by `anchor.mjs`.
  assert.equal(modelStyle.left, '-9999px', 'parked until measured, not anchored at 0')
  assert.equal(modelStyle.visibility, 'hidden', 'and invisible until measured')
  assert.equal(modelStyle.transform, undefined, 'no centring transform is left to fight the anchor')

  // The level slider.
  hookState.length = 0
  hookIndex = 0
  const levelMount = mount()
  const levelProps = { ...props, ...levelMount.options.inject('session-1') }
  collect(levelMount.component(levelProps)).filter(isTrigger)[1].props.onClick()
  hookIndex = 0
  const sliderStyle = panelStyle(levelMount.component(levelProps), 'dmp-panel dmp-panel-slider')
  assert.ok(sliderStyle, 'the slider panel renders')
  assert.equal(sliderStyle.left, '-9999px', 'the slider panel parks the same way')
  assert.equal(sliderStyle.visibility, 'hidden')
}

// ---------------------------------------------------------------------------
// The heading: vector art in Chinese, plain text everywhere else.
// ---------------------------------------------------------------------------
// The four glyphs in `caption-glyphs.js` are CJK outlines, so they read as words
// only in Chinese. Every other language prints the dictionary string instead —
// the mark is decoration, and decoration that spells the wrong thing is worse
// than plain text.
{
  const openHeading = (locale) => {
    const mounted = mount({ locale })
    const viewProps = { ...props, ...mounted.options.inject('session-1') }
    hookState.length = 0
    hookIndex = 0
    collect(mounted.component(viewProps)).filter(isTrigger)[1].props.onClick()
    hookIndex = 0
    return collect(mounted.component(viewProps))
  }

  const zhNodes = openHeading('zh-CN')
  // `collect` expands function components, so the mark is identified by what it
  // renders (the SVG class) rather than by the component reference.
  assert.ok(zhNodes.some((node) => node.props.className === 'dmp-caption-mark'),
    'the Chinese heading keeps the vector mark')
  assert.ok(!zhNodes.some((node) => node.props.className === 'dmp-caption-text'),
    'the Chinese heading does not also print the string')

  const enNodes = openHeading('en-US')
  assert.ok(!enNodes.some((node) => node.props.className === 'dmp-caption-mark'),
    'an English heading is not drawn from CJK outlines')
  const caption = enNodes.find((node) => node.props.className === 'dmp-caption-text')
  assert.ok(caption, 'an English heading prints the localised string')
  assert.deepEqual(texts(caption), ['Reasoning effort'], 'the English heading is the English string')
}

// ---------------------------------------------------------------------------
// Agent teamwork: a toolbar icon toggle, not a row in the model panel.
// ---------------------------------------------------------------------------
// The shipped model menu carried one line for the Team mode. The line is the
// shipped Team plugin's contribution to the model-menu slots, which this picker
// cannot host (child declarations are exclusive per slot key — see AGENTS.md),
// so the switch is drawn here from the same projection and written through the
// same service — but it lives in the composer's own tool row now, as one icon
// button to the right of the mode chips.
//
// The conditions are what these cases pin down: no projection means no
// capability and no button (the shipped menu does the same), a child session
// cannot renegotiate its Team, turning the mode off must ask before it writes,
// and a refused write is reported in the Team setting's own words.
{
  assert.ok(options.toggleSeat, 'the toggle is registered in the composer tool row')
  assert.equal(options.toggleSeat.options.name, 'conversation.input.left',
    'the toggle registers in the composer left slot')
  assert.equal(options.toggleSeat.options.priority, undefined,
    'a list slot does not need a shadowing priority')
  assert.equal(options.toggleSeat.options.children, undefined,
    'the toggle declares no child slots')
  assert.equal(options.toggleSeat.options.id, 'dsh-model-picker.team-toggle',
    'a list slot requires an explicit id: without it SlotCore throws and the toggle is lost')
  assert.equal(options.toggleSeat.options.order, 0,
    'it sorts before the third-party controls that use order 20')
  assert.equal(options.toggleSeat.options.inject('session-1').localeId, 'zh-CN',
    'the toggle seat carries the active locale')
  assert.equal(typeof options.toggleSeat.options.inject('session-1').agentTeam.setEnabled, 'function',
    'the toggle seat carries the late-bound Team service')

  /** Render the toggle with the standard props the host supplies. */
  const toggleWith = (opts = {}) => {
    const calls = []
    const mounted = mount({ locale: opts.locale ?? 'zh-CN' })
    const seat = mounted.options.toggleSeat.options
    const projected = Object.hasOwn(opts, 'projection') ? opts.projection : { enabled: false, tasks: [] }
    const base = seat.inject('session-1')
    const viewProps = {
      ...base,
      // Standard props the host supplies alongside the registration's inject:
      // the component's own message keys the session list by this id.
      sessionId: 'session-1',
      useProjection: (key) => (key === 'agentTeam' ? projected : undefined),
      // Both readers take a selector, like the shipped ones do; a fake that
      // ignored it would hand the component the store instead of the field and
      // make every child reading look true.
      useSession: (select) => select(opts.addressedChild === true ? { subagent: 'child-1' } : null),
      // The two child readings are independent: a listed child is known from its
      // row in the session list even when this session is not addressed as one.
      useSessions: (select) => select({
        byId: { 'session-1': { origin: opts.listedChild === true ? 'subagent' : 'root' } }
      }),
      ...(opts.overrides ?? {})
    }
    if (opts.noService === true) viewProps.agentTeam = undefined
    else if (opts.deferred === true) {
      viewProps.agentTeam = {
        setEnabled: (next) => {
          calls.push(next)
          return new Promise((resolve) => { opts.holds.push(resolve) })
        }
      }
    } else {
      viewProps.agentTeam = {
        setEnabled: (next) => {
          calls.push(next)
          return Promise.resolve(opts.result ?? { ok: true, value: undefined })
        }
      }
    }
    hookState.length = 0
    hookIndex = 0
    const Toggle = mounted.options.toggleSeat.component
    const render = () => {
      hookIndex = 0
      return collect(Toggle(viewProps))
    }
    return { calls, render }
  }

  // No projection: the capability is absent, so the toggle is too. This is the
  // shipped convention — undefined is "not mounted", never "off".
  {
    const { render } = toggleWith({ projection: undefined })
    assert.ok(!render().some((node) => node.props['data-dmp-team'] !== undefined),
      'without an agentTeam projection the toggle button is not drawn at all')
  }

  // The button is an icon toggle: off is dark, ARIA says unpressed, and turning
  // it ON writes immediately without a confirmation.
  {
    const { calls, render } = toggleWith({ projection: { enabled: false, tasks: [] } })
    const nodes = render()
    const toggle = nodes.find((node) => node.props.className === 'dmp-team-toggle')
    assert.ok(toggle, 'an agentTeam projection earns an icon button in the tool row')
    assert.equal(toggle.type, 'button', 'the toggle is a button')
    assert.equal(toggle.props['aria-pressed'], false, 'a disabled Team reads as unpressed')
    assert.ok(toggle.props['aria-label'].length > 0, 'the toggle has an accessible name of its own')
    assert.equal(toggle.props['data-on'], undefined, 'the off state carries no data-on marker')
    assert.equal(toggle.props['aria-haspopup'], undefined, 'the toggle is not a menu trigger')
    assert.ok(!nodes.some((node) => node.props.role === 'switch'),
      'the toggle is not the old switch widget any more')
    assert.ok(!nodes.some((node) => node.props.className === 'dmp-team'),
      'the toggle no longer lives inside the model panel as a row')

    // Because the toggle is not a menu trigger, it is invisible to the
    // composer's trigger count: the two aria-haspopup controls remain.
    assert.equal(nodes.filter((node) => node.props['aria-haspopup'] !== undefined).length, 0,
      'the bare toggle component exposes no aria-haspopup control')

    toggle.props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(calls, [true], 'turning the mode on needs no confirmation')
  }

  // Turning it OFF flips it immediately — no confirmation step, by request.
  {
    const { calls, render } = toggleWith({ projection: { enabled: true, tasks: [] } })
    const nodes = render()
    const toggle = nodes.find((node) => node.props.className === 'dmp-team-toggle')
    assert.equal(toggle.props['aria-pressed'], true, 'an enabled Team reads as pressed')
    assert.equal(toggle.props['data-on'], '', 'the on state carries the data-on marker')
    assert.ok(texts(toggle).length === 0, 'the on state is shown by the icon, not by text')

    toggle.props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.deepEqual(calls, [false], 'turning the mode off writes immediately through the shipped service')
    assert.ok(!render().some((node) => node.props.className === 'dmp-team-panel'),
      'no confirmation dialog is rendered')
  }

  // A refused write lands in the toggle's own notice, worded as the Team
  // setting — never as "switch failed", which would read as the model not
  // changing.
  {
    const { render } = toggleWith({
      projection: { enabled: false, tasks: [] },
      result: { ok: false, error: { code: 'session/writer-held', message: 'held' } }
    })
    render().find((node) => node.props.className === 'dmp-team-toggle').props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const fail = render().find((node) => node.props.className === 'dmp-team-fail')
    assert.ok(fail, 'a refused Team write shows a notice')
    assert.equal(texts(fail).join(''), '无法确认智能体团队协作设置已保存，请重试',
      'the notice says which setting failed to save')
  }

  // One request at a time: while the write is in flight the button is disabled
  // and announces itself busy, so a second press cannot double-submit.
  {
    const holds = []
    const { calls, render } = toggleWith({ projection: { enabled: false, tasks: [] }, deferred: true, holds })
    render().find((node) => node.props.className === 'dmp-team-toggle').props.onClick()
    assert.deepEqual(calls, [true], 'the first press starts the write')
    const pending = render().find((node) => node.props.className === 'dmp-team-toggle')
    assert.equal(pending.props.disabled, true, 'the button is disabled while a write is in flight')
    assert.equal(pending.props['aria-busy'], true, 'it also announces itself busy')
    holds[0]({ ok: true, value: undefined })
    await new Promise((resolve) => setTimeout(resolve, 0))
    const settled = render().find((node) => node.props.className === 'dmp-team-toggle')
    assert.equal(settled.props.disabled, false, 'the button re-enables once the write settles')
  }

  // A child conversation is inside a Team it cannot renegotiate. The shipped
  // menu hides the row for BOTH readings of "child", and they come from
  // different places, so each one gets its own case.
  {
    const { render } = toggleWith({ projection: { enabled: true, tasks: [] }, addressedChild: true })
    assert.ok(!render().some((node) => node.props.className === 'dmp-team-toggle'),
      'an addressed subagent session is not offered the toggle')
  }
  {
    const { render } = toggleWith({ projection: { enabled: true, tasks: [] }, listedChild: true })
    assert.ok(!render().some((node) => node.props.className === 'dmp-team-toggle'),
      'a session the session list marks as a subagent is not offered the toggle either')
  }

  // The service decides too: no service, no button. A Host can carry the
  // projection without this client namespace ever being reachable.
  {
    const { render } = toggleWith({ projection: { enabled: false, tasks: [] }, noService: true })
    assert.ok(!render().some((node) => node.props.className === 'dmp-team-toggle'),
      'without the service there is nothing to write, so the toggle is withheld')
  }

  // The English dictionary names the toggle too.
  {
    const { render } = toggleWith({ locale: 'en-US', projection: { enabled: false, tasks: [] } })
    const toggle = render().find((node) => node.props.className === 'dmp-team-toggle')
    assert.equal(toggle.props['aria-label'], 'Enable agent teamwork', 'the English toggle is named')
    const on = toggleWith({ locale: 'en-US', projection: { enabled: true, tasks: [] } }).render()
      .find((node) => node.props.className === 'dmp-team-toggle')
    assert.ok(on.props['aria-label'].includes('Agent teamwork') && on.props['aria-label'].includes('On'),
      'the English on-state label names the mode and its state')
  }
}

// ---------------------------------------------------------------------------
// A refresh keeps the old model list, so it is NOT a blank loading state.
// ---------------------------------------------------------------------------
// The shipped directory's syncInputs keeps the last good `groups` while the
// shared catalogue reloads (`status: 'loading'`). The trigger used to print
// "正在读取模型列表…" whenever there was no selection yet, even with the list
// already on screen. The panel already only shows its loading note for an
// empty catalogue; the trigger now agrees.
{
  const directory = createDirectory({ current: null })
  directory.__set({ status: 'loading' }) // groups are still the full catalogue
  const mounted = mount({ directory })
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  const nodes = collect(mounted.component(viewProps))
  const trigger = nodes.find(isTrigger)
  const triggerText = texts(trigger).join('')
  assert.ok(!triggerText.includes('正在读取模型列表'), 'a refresh with known groups does not claim there is nothing loaded')
  assert.ok(triggerText.includes('选择模型'), 'it prompts for a model instead')
  assert.equal(trigger.props.title, undefined, 'the picker never duplicates the host tooltip')

  // Opening the panel must show the models, not a loading note.
  trigger.props.onClick()
  hookIndex = 0
  const open = collect(mounted.component(viewProps))
  assert.ok(open.filter((node) => node.props.role === 'option').length === 3,
    'the known list stays visible while the catalogue refreshes')
  assert.ok(!open.some((node) => node.props.className === 'dmp-note' && texts(node).join('').includes('正在读取模型列表')),
    'no loading note while groups are present')

  // With a genuinely empty catalogue and loading in progress, the loading copy stays.
  const emptyDir = createDirectory({ current: null })
  emptyDir.__set({ groups: [], status: 'loading' })
  const emptyMount = mount({ directory: emptyDir })
  const emptyProps = { ...props, ...emptyMount.options.inject('session-1') }
  hookState.length = 0
  hookIndex = 0
  const emptyTrigger = collect(emptyMount.component(emptyProps)).find(isTrigger)
  assert.ok(texts(emptyTrigger).join('').includes('正在读取模型列表'),
    'an empty catalogue that is still loading keeps the loading copy')
}

// ---------------------------------------------------------------------------
// While a model switch is settling, extra row clicks do not start another RPC.
// ---------------------------------------------------------------------------
// Rows stay present (the picker keeps the list open), but an already-pending
// switch makes a second pick a no-op. The trigger itself stays enabled and
// keeps its label, per the no-flicker rule above.
{
  let calls = 0
  let release
  const hold = new Promise((resolve) => { release = resolve })
  const directory = createDirectory({ current: { provider: 'workbuddy-cn', model: 'glm-5.3' } })
  const mounted = mount({ directory })
  const viewProps = { ...props, ...mounted.options.inject('session-1') }
  const slowProps = {
    ...viewProps,
    select: async (selection) => { calls += 1; return hold.then(() => ({ ok: true, value: selection })) }
  }
  hookState.length = 0
  hookIndex = 0
  collect(mounted.component(slowProps)).filter(isTrigger)[0].props.onClick()
  hookIndex = 0
  const rows = collect(mounted.component(slowProps)).filter((node) => node.props.role === 'option')
  assert.equal(rows.length, 3, 'the model rows are shown')
  const other = rows.find((node) => !texts(node).join('').includes('GLM-5.3'))
  assert.ok(other, 'there is a non-current row to pick')
  const pickedModel = collect(other).find((node) => node.props['data-model-id'] !== undefined)?.props['data-model-id']
  const pickedProvider = collect(other).find((node) => node.props['data-provider-id'] !== undefined)?.props['data-provider-id']
  assert.ok(pickedModel && pickedProvider, 'the picked row carries its ids')
  const first = other.props.onClick()
  // The directory flips to selecting before the first RPC resolves.
  directory.__set({ status: 'selecting', pending: { provider: pickedProvider, model: pickedModel } })
  hookIndex = 0
  const busyRows = collect(mounted.component(slowProps)).filter((node) => node.props.role === 'option')
  const busyOther = busyRows.find((node) => collect(node).some((child) => child.props['data-model-id'] === pickedModel && child.props['data-provider-id'] === pickedProvider))
  assert.equal(busyOther.props['aria-busy'], true, 'the pending row is marked busy')
  const second = busyOther.props.onClick()
  await Promise.resolve()
  assert.equal(calls, 1, 'a second click while a switch is settling starts no second RPC')
  assert.equal(busyOther.props.disabled, undefined, 'rows are not hard-disabled, only guarded')
  release()
  await first
  await second

  // Clicking the row already selected is a no-op too.
  calls = 0
  const currentDir = createDirectory({ current: { provider: 'workbuddy-cn', model: 'hy3' } })
  const currentMount = mount({ directory: currentDir })
  const currentProps = {
    ...props,
    ...currentMount.options.inject('session-1'),
    select: async () => { calls += 1; return { ok: true, value: undefined } }
  }
  hookState.length = 0
  hookIndex = 0
  collect(currentMount.component(currentProps)).filter(isTrigger)[0].props.onClick()
  hookIndex = 0
  const currentRow = collect(currentMount.component(currentProps))
    .find((node) => node.props.role === 'option' && node.props['aria-selected'] === true)
  await currentRow.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls, 0, 'clicking the current model sends no Host request')
}

// ---------------------------------------------------------------------------
// Manifest and display resources, per the bundle checklist.
// ---------------------------------------------------------------------------
assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(pkg.dsh.client.platform, 'web')
// The client-module scanner locates a package with
// `createRequire(...).resolve('<name>/package.json')` and silently skips the entry
// when that throws, so a missing self-export means the client half is never served.
assert.equal(pkg.exports['./package.json'], './package.json', 'the manifest must export itself for the client-module scanner')
assert.ok(pkg.exports['./client'], 'the client entry must stay exported')
assert.ok(existsSync(new URL(pkg.exports['./client'], root)), 'the client entry file exists')
assert.ok(pkg.files.includes('client.js') && pkg.files.includes('icon.svg'), 'every runtime file and asset ships')
assert.ok(pkg.files.includes('locale/*.json'))
assert.ok(pkg.files.includes('shared/*.js'), 'the Host redaction dependency ships with the package')
assert.ok(existsSync(new URL('cordis.patch.yml', root)), 'the patch exists')
assert.ok(existsSync(new URL('icon.svg', root)), 'the icon exists')
assert.ok(readFileSync(new URL('icon.svg', root), 'utf8').trimStart().startsWith('<svg'), 'the icon is an SVG image')
for (const file of ['en', 'zh']) {
  const meta = JSON.parse(readFileSync(new URL(`locale/${file}.json`, root), 'utf8')).meta
  assert.ok(meta.title.length > 0 && meta.description.length > 0, `${file} carries the display metadata`)
}

console.log('client.mjs: OK — 槽位注册、子槽位声明、目录契约、选择与双语均已校验')
