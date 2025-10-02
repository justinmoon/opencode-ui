import { Show, createSignal } from "solid-js"
import { SessionSidebar } from "./components/SessionSidebar"
import { ChatPane } from "./components/ChatPane"
import { useOpencode } from "./state/opencode"
import "./App.css"

function App() {
  const { state, actions } = useOpencode()
  const [drawerOpen, setDrawerOpen] = createSignal(false)

  const handleRefreshAll = async () => {
    try {
      await Promise.all([actions.refreshInstances(), actions.refreshSessions()])
    } catch (error) {
      console.error("Failed to refresh", error)
    }
  }

  const toggleDrawer = () => setDrawerOpen((prev) => !prev)

  const handleCreateSession = async () => {
    await actions.createSession()
    setDrawerOpen(false)
  }

  return (
    <div class="app-frame">
      <header class="top-bar">
        <button class="icon-button" aria-label="Toggle sessions" onClick={toggleDrawer}>
          <span class="icon-lines" />
        </button>
        <div class="top-session">
          <div class="top-session-title">{state.sessions[state.selectedSessionId ?? ""]?.title ?? "No session"}</div>
          <div class="top-session-meta">{state.sessions[state.selectedSessionId ?? ""]?.directory ?? state.config?.baseUrl}</div>
        </div>
        <Show when={state.connection.status !== "connected"}>
          <div class="top-status" data-status={state.connection.status}>
            <span>{state.connection.status}</span>
            <span class="top-url">{state.config?.baseUrl ?? "waiting"}</span>
          </div>
        </Show>
        <button
          class="icon-button"
          aria-label="New session"
          onClick={handleCreateSession}
          disabled={!state.selectedInstanceId}
        >
          <span class="icon-plus" />
        </button>
      </header>
      <ChatPane />
      <SessionSidebar
        open={drawerOpen()}
        onRefresh={handleRefreshAll}
        onClose={() => setDrawerOpen(false)}
        onNewSession={handleCreateSession}
      />
      <button
        class="drawer-scrim"
        classList={{ open: drawerOpen() }}
        aria-hidden={!drawerOpen()}
        onClick={() => setDrawerOpen(false)}
      />
    </div>
  )
}

export default App
