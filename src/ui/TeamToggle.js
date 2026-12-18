/**
 * The Agent-teamwork toggle for the composer toolbar.
 *
 * The shipped model menu carried one line for Agent teamwork. This picker
 * replaces that menu, and the line cannot be recovered as a slot contribution
 * (child declarations are exclusive per slot key — see AGENTS.md), so the switch
 * is drawn here instead — from the same projection, written through the same
 * service.
 *
 * It lives in the composer's own tool row rather than inside the model panel:
 * the toggle is a mode of the conversation, not a property of the current model,
 * and it should be reachable without opening the picker. The slot it occupies
 * (conversation.input.left) sits after the composer's mode chips, so the icon
 * lands just to the right of the permission control.
 *
 * The control is one icon button: a plain on/off toggle. Pressing it flips the
 * mode immediately in both directions and writes the change through the shipped
 * service. The state is shown by the icon itself — dim when off, accent-coloured
 * when on — with no confirmation step in between.
 *
 * The icon is drawn here rather than taken from the host's primitive set: the
 * factory only receives react, and a self-drawn glyph keeps the dependency
 * surface to exactly that. It reads currentColor, so the two states are one
 * colour rule apart.
 *
 * @param React - the React runtime.
 * @returns the slot component.
 */
import { createUseLocale } from './observe.js'

export function createTeamToggle(React) {
  const h = React.createElement
  const { useCallback, useState } = React
  const useLocale = createUseLocale(React)

  return function TeamToggle(props) {
    /**
     * The Team mode, read through the slot's standard props.
     *
     * useProjection, useSession and useSessions are part of the standard
     * props every occupant of a session-scoped composer slot receives, so reading
     * them needs no registration change. They are still probed with typeof:
     * they are absent in environments that render this component without the
     * host's kit, and a missing reader must render nothing rather than throw on
     * the first frame (a throw there retires the whole entry).
     *
     * A missing reader is replaced by a CONSTANT fallback and called anyway. An
     * optional call (`typeof … === 'function' && useX()`) would let the hook
     * COUNT depend on props: if the host ever filled the kit in a later frame,
     * React would throw "Rendered more hooks than during the previous render".
     *
     * undefined is the shipped convention for "the Team plugin is not
     * mounted" — never "off". The toggle is hidden in that case, exactly as the
     * shipped menu hides its line.
     */
    const useProjection = typeof props.useProjection === 'function'
      ? props.useProjection
      : () => undefined
    const teamMode = useProjection('agentTeam')

    /**
     * Child conversations never offer the toggle.
     *
     * A subagent runs inside a Team it cannot renegotiate, so the shipped menu
     * hides the switch twice over: an ADDRESSED child (session.subagent set)
     * and a LISTED child (sessions.byId[id].origin === 'subagent') both count.
     */
    const useSession = typeof props.useSession === 'function'
      ? props.useSession
      : () => null
    const addressedChild = useSession((snapshot) => snapshot?.subagent ?? null) !== null
    const useSessions = typeof props.useSessions === 'function'
      ? props.useSessions
      : () => undefined
    const listedChild = useSessions((state) => state?.byId?.[props.sessionId]?.origin) === 'subagent'

    const { t } = useLocale(props)

    /**
     * The toggle's own state.
     *
     * teamPending covers the round trip and blocks a second press. The mode
     * itself is NOT kept here: it comes from the projection, which the Host
     * updates when the write settles, so a local copy could claim a mode the
     * Host rejected.
     */
    const [teamPending, setTeamPending] = useState(false)
    const [failure, setFailure] = useState(null)

    const teamEnabled = teamMode?.enabled === true
    /**
     * Three gates decide whether the toggle exists at all: the projection
     * (absent capability), a child session, and the write service itself. A Host
     * can carry the projection without the client namespace ever being
     * reachable, and then there is nothing to write.
     */
    const show = teamMode !== undefined &&
      !addressedChild && !listedChild &&
      props.agentTeam !== undefined

    /**
     * Write the Team mode through the shipped service.
     *
     * One request is allowed at a time. The result envelope is passed through
     * unchanged; the mode itself is left to the projection.
     */
    const changeTeamMode = useCallback(async (enabled) => {
      const service = props.agentTeam
      if (service === undefined || typeof service.setEnabled !== 'function') return
      setTeamPending(true)
      try {
        const result = await service.setEnabled(enabled)
        if (result?.ok === true) {
          setFailure(null)
          return
        }
        setFailure(t.teamFailed)
      } catch {
        setFailure(t.teamFailed)
      } finally {
        setTeamPending(false)
      }
    }, [props.agentTeam, t.teamFailed])

    // Every hook above runs on EVERY render — including the fallbacks for a
    // missing kit — so this gate only changes the output, never the hook
    // sequence.
    if (!show) return null

    const tip = teamEnabled ? t.teamHeading + ' · ' + t.teamOn : t.teamSwitchLabel

    /**
     * The icon button.
     *
     * aria-pressed carries the state, so the control is one accessible name
     * with a clear pressed value. It deliberately carries neither
     * aria-haspopup nor a menu role: the composer advertises exactly two menu
     * triggers, and this is a toggle, not a third one.
     */
    const toggle = h('button', {
      type: 'button',
      className: 'dmp-team-toggle',
      'data-dmp-team': '',
      'data-on': teamEnabled ? '' : undefined,
      'aria-pressed': teamEnabled,
      'aria-label': tip,
      title: tip,
      'aria-busy': teamPending || undefined,
      disabled: teamPending || props.locked === true,
      onClick: () => {
        if (teamPending || props.locked === true) return
        setFailure(null)
        void changeTeamMode(!teamEnabled)
      }
    },
      h('span', { className: 'dmp-team-icon', 'aria-hidden': 'true' },
        h('svg', {
          viewBox: '0 0 24 24', width: 16, height: 16, focusable: 'false',
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
          strokeLinecap: 'round', strokeLinejoin: 'round'
        },
          // A standard "users" outline, the same visual family as the host's
          // own icon set. The figure fills the frame so it reads as a proper
          // team glyph even when the mode is off, instead of a lone tiny
          // person that could be mistaken for an account button.
          h('circle', { cx: 9, cy: 7, r: 4 }),
          h('path', { d: 'M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2' }),
          // The second member stays visible in both states; the on state just
          // brings it to full strength and recolours the whole icon.
          h('g', { className: 'dmp-team-second' },
            h('path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }),
            h('path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' })))))

    /**
     * A refused write, shown under the button until the next action.
     *
     * Kept out of the toolbar's flow: it is an overlay, so it never squeezes the
     * row's neighbours, and it disappears as soon as a write succeeds or the user
     * acts again.
     */
    const failureNode = failure === null
      ? null
      : h('div', { className: 'dmp-team-fail', role: 'status' }, failure)

    return h('span', { className: 'dmp-team-wrap', 'data-dmp-team-wrap': '' },
      toggle,
      failureNode)
  }
}
