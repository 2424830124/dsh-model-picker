/**
 * Client entry: the module-loader registration and the plugin object.
 *
 * This plugin replaces ONLY the composer's model-selection UI. Everything behind
 * it — the per-session directory, the catalogue cache, the invalidation events,
 * the selection RPC — is the shipped `ui-model-selection` implementation, reached
 * through its `modelDirectories` service.
 *
 * That split works because the shipped plugin keeps its slot registration and its
 * component apart: the registration's `inject` hands the component a plain props
 * bundle (`available`, a `directory` store, `load`, `select`), and the component
 * may render however it likes. This entry registers the same slot with the same
 * `inject` contract and substitutes its own component.
 *
 * Why not copy the shipped bundle instead: a copy registers a second
 * `ModelDirectoryResolver` under the same service name, the two fight over it,
 * and the shipped plugin parks in `loading` — which fails the whole renderer
 * boot. Reusing the service avoids that, and keeps tracking upstream fixes.
 */
import { createModelPicker, PROVIDER_CARD_SLOT } from './ui/ModelPicker.js'
import { createTeamToggle } from './ui/TeamToggle.js'
import { initialLocaleId, localeSourceOf } from './ui/observe.js'
import { sanitizeDiagnostic } from '../shared/diagnostics.js'

const PLUGIN = 'dsh-model-picker'
const SLOT = 'conversation.input.model'
/**
 * The composer tool row's left-hand slot.
 *
 * The Agent-teamwork toggle lives here rather than in the model panel: it is a
 * mode of the conversation, not a property of the current model, and it should
 * be reachable without opening the picker. The slot sits after the composer's
 * mode chips, so the icon lands just to the right of the permission control.
 */
const LEFT_SLOT = 'conversation.input.left'
/** The service the shipped picker exposes for per-session model directories. */
const MODEL_DIRECTORIES = 'modelDirectories'
/**
 * The shipped Team service, as seen from this entry.
 *
 * The toggle this picker hosts in the composer tool row (see LEFT_SLOT) is the
 * shipped Team plugin's own switch, re-drawn: the value comes from the
 * `agentTeam` session projection and the write goes through
 * `remote.agentTeams.setEnabled(sessionId, enabled)`.
 *
 * Unlike a provider's state service this one is NOT optional-by-absence at the
 * property level: the shipped Team plugin registers the namespace under
 * `'remote.' + namespace` (`remoteServiceKey`), and Cordis gates *property*
 * access on the fiber's `inject` table — so `remote.agentTeams` is declared on the
 * plugin object. The lookup below still goes through `scope.get()`, which is the
 * one door that does not require a declaration, so a build without the Team
 * plugin degrades to "no switch" instead of a throw.
 *
 * `sessionId` is bound here rather than passed by the component: the seat is
 * registered per session, and one session's switch can only ever address that
 * session, so letting the view name one would only create a way to get it wrong.
 *
 * @param scope - the ctx that owns the registration.
 * @param sessionId - the root session whose Team mode this seat controls.
 * @returns an object containing only `setEnabled`, safe to call when the namespace is absent.
 */
function createAgentTeamSource(scope, sessionId) {
  const resolve = () => {
    try {
      return scope.get('remote.agentTeams')
    } catch {
      return undefined
    }
  }
  return {
    /**
     * Ask the Host to turn the Team on or off for this session.
     *
     * Resolves to the service's own `{ ok, value }` / `{ ok, error }` envelope,
     * unchanged — the component reads `ok` to decide whether to report a failure.
     *
     * @param enabled - the requested mode.
     * @returns the RPC result, or a failed envelope when the service is absent.
     */
    setEnabled: (enabled) => {
      const service = resolve()
      if (service === undefined) {
        return Promise.resolve({ ok: false, error: { message: 'agent team service is unavailable' } })
      }
      return service.setEnabled(sessionId, enabled)
    }
  }
}

/** Resolve the shared locale adapter after each seat's own dependencies arrive. */
function registerSeat(ctx, dependencies, onReady) {
  return ctx.inject(dependencies, (scope) => {
    const localeSource = localeSourceOf(scope)
    const localeId = initialLocaleId(localeSource)
    onReady(scope, { localeSource, localeId })
  })
}

/**
 * BELOW the shipped occupant's `priority: 0`.
 *
 * For a `single` slot the LOWEST priority renders — the registry says so in its
 * own error text ("register at a different priority to shadow it (lowest
 * renders)"). A larger number would lose to the shipped picker instead of
 * shadowing it.
 */
const SHADOW_PRIORITY = -1

/**
 * Opt-in load-stage report. Enable with localStorage dsh-model-picker.debug = 1.
 * No page-wide listeners are installed; normal startup stays quiet.
 *
 * The packaged desktop app has no devtools, so a client half that fails to
 * register is indistinguishable from one that never loaded. Each stage is posted
 * to the Host half, which logs it beside its own line: the pair tells the two
 * cases apart immediately.
 *
 * @param stage - a short description of the load stage reached.
 */
const report = (stage) => {
  try {
    if (globalThis.localStorage?.getItem('dsh-model-picker.debug') !== '1') return
  } catch {
    return
  }
  const safeStage = sanitizeDiagnostic(stage)
  try {
    console.info(`[model-picker] ${safeStage}`)
  } catch {
    // no console in some hosts
  }
  try {
    void fetch('/model-picker/client-log', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stage: safeStage }),
      keepalive: true
    }).catch(() => {})
  } catch {
    // diagnostics must never break the picker
  }
}

report('client.js 已执行，开始注册 factory')

window.__ModuleLoader__.load({
  id: '@huai_xin/dsh-model-picker',
  factory(require) {
    report('factory 已运行，正在装配插件对象')
    const React = require('react')
    const ModelPicker = createModelPicker(React)
    const TeamToggle = createTeamToggle(React)

    return {
      name: PLUGIN,
      /**
       * The services this half reads, PLUS the ones the shipped directory service
       * reads on its own behalf.
       *
       * `remote` and `remote.session` look unused here — this file never mentions
       * them — but `models.directoryFor(sessionId)` calls into the shipped
       * resolver, and that call runs in THIS entry's fiber. Cordis only exposes a
       * service to a fiber that declares it, so dropping them makes every
       * `directoryFor` throw
       *
       *   cannot get property "remote.session" without inject
       *
       * from inside `inject`. The renderer catches that, retires the entry and
       * silently paints the shipped picker — the plugin "just disappears".
       * Declaring what the callee needs is part of calling it, so they stay.
       *
       * `remote.agentTeams` is here for the same reason, from the other direction:
       * the model menu's Team switch calls `setEnabled` on that namespace, and a
       * service reached through `scope.remote` is only visible to a fiber that
       * declared it. It must NOT join the `ctx.inject` wait-list below — that one
       * blocks registration until every name appears, and a build without the Team
       * plugin would then never register the seat at all.
       */
      inject: ['locale', 'sessions', 'slots', 'remote', 'remote.session', 'remote.agentTeams'],
      apply(ctx) {
        report(`apply 已调用（slots=${ctx.get('slots') === undefined ? '尚未就绪' : '就绪'}）`)

        /**
         * Register the seat through the shipped directory service.
         *
         * `ctx.inject` runs this callback once the named services are visible, so
         * the registration lands at the same point the shipped one would. It is
         * also re-run if a service goes away and returns, which is what keeps the
         * seat from binding to `undefined` across a reconnect.
         */
        // `remote` / `remote.session` are declared here as well as on the plugin:
        // this callback runs in the fiber that `ctx.inject` creates, and the
        // directory resolver uses those two services through that context.
        registerSeat(ctx, ['slots', MODEL_DIRECTORIES, 'remote', 'remote.session'], (scope, { localeSource, localeId }) => {
          const slots = scope.get('slots')
          const sessions = scope.get('sessions')
          /**
           * The locale SERVICE, handed to the component as an observable source.
           *
           * Its snapshot is `{ active, locales, revision }` — NOT `{ locale }`.
           * Reading the wrong field made every UI string fall back to Chinese no
           * matter which language the shell was set to.
           *
           * It is passed through as a `{ getSnapshot, subscribe }` pair rather
           * than resolved to a string here: `inject` is cached per session
           * binding, so a string captured now would never follow a language
           * switch made while the composer is on screen.
           */
          if (slots === undefined) {
            report('槽位未注册：slots 缺失')
            return
          }

          /**
           * Register the seat.
           *
           * Two details matter:
           *
           *  - The ONE child this seat declares is `conversation.input.model.provider-card`,
           *    a keyed slot a provider plugin contributes a model card into. A child
           *    declaration is EXCLUSIVE per slot key: reusing a child the shipped
           *    occupant already declares (`label` / `options` / `pane`) throws
           *    `slot "…" is already declared (by …)` the moment a second entry offers
           *    it, the throw escapes the slot callback, and the picker stops
           *    rendering. A brand-new key is safe, and it is what lets this picker
           *    hand a card's rendering to the plugin that owns the provider while
           *    still drawing a generic card when no contribution matches.
           *
           *  - The service lookup happens INSIDE the callback. `models` may not be
           *    visible yet when `apply` runs; reading it here means the registration
           *    waits for it instead of binding to undefined.
           *
           * The cost of not declaring `conversation.input.model.label` is that
           * provider badges mounted there no longer render here. That is the same
           * trade the reference plugin makes, and it is what makes the registration
           * survive.
           */
          let disposeCurrent = null
          slots.inject(SLOT, () => {
            const models = scope.get(MODEL_DIRECTORIES)
            if (models === undefined) {
              report('modelDirectories 缺失，暂不注册')
              return () => {}
            }
            // The callback can fire more than once (a service re-appearing re-runs
            // it). Registering twice at the same priority throws
            // `single slot "…" already has a registration`, so the previous one is
            // released first. Without a children table this is safe — the child
            // declaration is what cannot be released.
            if (disposeCurrent !== null) {
              try {
                disposeCurrent()
              } catch {
                // Already gone.
              }
              disposeCurrent = null
            }
            report('槽位回调已运行，准备注册 occupant')
            disposeCurrent = slots.register({
              name: SLOT,
              priority: SHADOW_PRIORITY,
              // The card-contribution child. Declaring it is what puts
              // `renderSlot` on the component's standard kit, so the picker can
              // hand each card's rendering to the provider plugin that owns it.
              // A keyed slot needs no `id`; the contribution names its own key.
              children: {
                [PROVIDER_CARD_SLOT]: { kind: 'keyed', scope: 'session' }
              },
              inject: (sessionId) => {
                const directory = models.directoryFor(sessionId)
                const available = typeof sessions?.subagentAddress === 'function'
                  ? sessions.subagentAddress(sessionId) === undefined
                  : true
                return {
                  localeId,
                  localeSource,
                  available,
                  // The shipped registration hands over the STORE, not the
                  // controller; the component subscribes to it directly.
                  directory: directory.store,
                  load: () => {
                    if (available) directory.load().catch(() => {})
                  },
                  /**
                   * Submit one triple.
                   *
                   * The RESULT IS PASSED THROUGH UNCHANGED. `ModelDirectory.select`
                   * resolves to `{ ok: true, value }` or `{ ok: false, error }`,
                   * and the component — like the shipped one — reads `ok` to
                   * decide whether to close the panel and which failure to show.
                   * Mapping it to a boolean here made every successful pick look
                   * like a failure: the model switched but the list stayed open,
                   * and a settled effort level dropped its optimistic draft.
                   */
                  select: (selection) => available
                    ? directory.select(selection)
                    : Promise.resolve(undefined)
                }
              }
            }, ModelPicker)
            return () => {
              if (disposeCurrent !== null) {
                try { disposeCurrent() } catch { /* already gone */ }
                disposeCurrent = null
              }
            }
          })
        })

        /**
         * Register the Agent-teamwork toggle in the composer's tool row.
         *
         * A separate wait-list from the model seat on purpose: this control
         * depends on the slot registry and the locale service, NOT on the shipped
         * model-directory service. Waiting for modelDirectories here would mean a
         * build without the shipped picker never gets its Team toggle either,
         * when the two have nothing to do with each other.
         *
         * remote.agentTeams is deliberately absent from this list: it is read
         * through scope.get, which does not require a declaration, and listing it
         * would block the seat on a service a build without the Team plugin never
         * provides. It stays on the plugin's inject array, where the property
         * access it gates actually lives.
         */
        registerSeat(ctx, ['slots', 'locale'], (scope, { localeSource, localeId }) => {
          const slots = scope.get('slots')
          if (slots === undefined) {
            report('团队开关未注册：slots 缺失')
            return
          }
          let disposeToggle = null
          slots.inject(LEFT_SLOT, () => {
            // The callback can fire more than once (a service re-appearing
            // re-runs it). Releasing the previous registration first keeps a
            // repeat from throwing on a duplicate entry.
            if (disposeToggle !== null) {
              try { disposeToggle() } catch { /* already gone */ }
              disposeToggle = null
            }
            report('团队开关槽位回调已运行，准备注册')
            disposeToggle = slots.register({
              name: LEFT_SLOT,
              // A list slot requires an explicit id — without it SlotCore
              // throws `list slot "..." requires options.id` and the whole
              // registration is lost. The id is unique within the slot.
              id: 'dsh-model-picker.team-toggle',
              // List slots order their rows by order; the third-party
              // controls in this row use 20, so the default 0 puts the toggle
              // first, immediately after the composer's mode chips.
              order: 0,
              inject: (sessionId) => ({
                localeId,
                localeSource,
                // The shipped Team switch, late-bound through scope.get so an
                // installation without the Team plugin renders no toggle.
                agentTeam: createAgentTeamSource(scope, sessionId)
              })
            }, TeamToggle)
            return () => {
              if (disposeToggle !== null) {
                try { disposeToggle() } catch { /* already gone */ }
                disposeToggle = null
              }
            }
          })
        })
      }
    }
  }
})
