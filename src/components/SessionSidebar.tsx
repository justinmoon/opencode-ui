import type { Component } from "solid-js"
import { For, Show, createMemo } from "solid-js"
import clsx from "clsx"
import { dayjs } from "../lib/dayjs"
import { useOpencode } from "../state/opencode"

interface SessionSidebarProps {
  open: boolean
  onRefresh: () => void
  onClose: () => void
  onNewSession: () => void
}

export const SessionSidebar: Component<SessionSidebarProps> = (props) => {
  const { state, actions } = useOpencode()

  const instances = createMemo(() => state.registry.instances)
  const selectedInstanceId = createMemo(() => state.selectedInstanceId)

  const handleInstanceSelect = (instanceId: string) => {
    void actions.selectInstance(instanceId)
    props.onClose()
  }

  const handleSelect = (sessionId: string) => {
    actions.selectSession(sessionId)
    void actions.loadMessages(sessionId)
    props.onClose()
  }

  return (
    <aside classList={{ drawer: true, open: props.open }}>
      <header class="drawer-header">
        <span class="drawer-title">Sessions</span>
        <div class="drawer-actions">
          <button
            class="ghost-button"
            onClick={props.onRefresh}
            disabled={state.isFetchingSessions || state.registry.isLoading}
          >
            Refresh
          </button>
          <button class="icon-button" aria-label="Close" onClick={props.onClose}>
            <span class="icon-close" />
          </button>
        </div>
      </header>

      <Show when={instances().length > 1}>
        <section class="drawer-section">
          <div class="panel-title">Instances</div>
          <div class="instance-list scrollbar-dark">
            <For each={instances()}>
              {(instance) => {
                const isActive = () => selectedInstanceId() === instance.id
                const descriptor = instance.directory ?? instance.baseUrl
                return (
                  <button
                    class={clsx("instance-item", { active: isActive() })}
                    onClick={() => handleInstanceSelect(instance.id)}
                  >
                    <div class="instance-title ellipsis">{descriptor}</div>
                    <div class="instance-meta">{instance.baseUrl}</div>
                  </button>
                )
              }}
            </For>
          </div>
        </section>
      </Show>

      <section class="drawer-section">
        <div class="panel-title">Sessions</div>
        <div class="session-list scrollbar-dark">
          <Show when={state.sessionIds.length > 0} fallback={<div class="session-empty">No sessions yet.</div>}>
            <For each={state.sessionIds}>
              {(sessionId) => {
                const session = () => state.sessions[sessionId]
                if (!session()) return null
                const updated = createMemo(() => dayjs(session().time.updated).fromNow())
                const isActive = () => state.selectedSessionId === sessionId
                return (
                  <button
                    onClick={() => handleSelect(sessionId)}
                    class={clsx("session-item", { active: isActive() })}
                  >
                    <div class="session-title ellipsis">{session().title}</div>
                    <div class="session-meta">
                      <span>{updated()}</span>
                      <div class="session-flags">
                        <Show when={state.busySessions[sessionId]}>
                          <span class="session-flag">busy</span>
                        </Show>
                        <Show when={session().share}>
                          <span class="session-flag">shared</span>
                        </Show>
                      </div>
                    </div>
                  </button>
                )
              }}
            </For>
          </Show>
        </div>
      </section>

      <button class="primary-button drawer-action" onClick={props.onNewSession} disabled={!state.selectedInstanceId}>
        New Session
      </button>
    </aside>
  )
}
