import type { Component } from "solid-js"
import { For, Show, createEffect, createMemo } from "solid-js"
import clsx from "clsx"

import { useOpencode, type MessageEntry } from "../state/opencode"
import { dayjs } from "../lib/dayjs"
import type { AssistantMessage, Part } from "../types/opencode"
import { Composer } from "./Composer"
import { Markdown } from "./Markdown"

export const ChatPane: Component = () => {
  const { state, actions } = useOpencode()

  const selectedSession = createMemo(() => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return undefined
    return state.sessions[sessionId]
  })

  createEffect(() => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    if (!state.messages[sessionId]) {
      void actions.loadMessages(sessionId)
    }
  })

  const orderedMessages = createMemo(() => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return [] as Array<{ id: string; entry: MessageEntry }>
    const order = state.messageOrder[sessionId] ?? []
    const map = state.messages[sessionId] ?? {}
    return order
      .map((id) => ({ id, entry: map[id] }))
      .filter((item): item is { id: string; entry: MessageEntry } => Boolean(item.entry))
  })

  const handleSend = async (text: string) => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    await actions.sendPrompt(sessionId, text)
  }

  const isBusy = createMemo(() => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return false
    return Boolean(state.busySessions[sessionId])
  })

  const pendingPermissions = createMemo(() => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return []
    return Object.values(state.permissions).filter((permission) => permission.sessionID === sessionId)
  })

  const handleRename = async () => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    const session = state.sessions[sessionId]
    if (!session) return
    const next = window.prompt("Rename session", session.title)?.trim()
    if (!next || next === session.title) return
    await actions.renameSession(sessionId, next)
  }

  const handleShareToggle = async () => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    const session = state.sessions[sessionId]
    if (!session) return
    if (session.share) {
      await actions.unshareSession(sessionId)
    } else {
      await actions.shareSession(sessionId)
    }
  }

  const handleCopyShare = async () => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    const shareUrl = state.sessions[sessionId]?.share?.url
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
    } catch (error) {
      console.error("Failed to copy share URL", error)
    }
  }

  const handleDelete = async () => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    const session = state.sessions[sessionId]
    if (!session) return
    if (!window.confirm(`Delete session "${session.title}"?`)) return
    await actions.deleteSession(sessionId)
  }

  const handlePermissionResponse = async (permissionId: string, response: "once" | "always" | "reject") => {
    const sessionId = state.selectedSessionId
    if (!sessionId) return
    await actions.respondPermission(sessionId, permissionId, response)
  }

  return (
    <section class="chat-pane">
      <header class="chat-header">
        <div class="chat-header-left">
          <Show when={selectedSession()}>
            {(session) => (
              <div class="chat-meta">
                <span>{dayjs(session().time.updated).fromNow()}</span>
                <span>{session().directory}</span>
              </div>
            )}
          </Show>
        </div>
        <div class="chat-header-actions">
          <button class="ghost-button" onClick={handleRename} disabled={!selectedSession()}>
            Rename
          </button>
          <button class="ghost-button" onClick={handleCopyShare} disabled={!selectedSession()?.share}>
            Copy
          </button>
          <button class="ghost-button" onClick={handleShareToggle} disabled={!selectedSession()}>
            {selectedSession()?.share ? "Unshare" : "Share"}
          </button>
          <button class="ghost-button danger" onClick={handleDelete} disabled={!selectedSession()}>
            Delete
          </button>
        </div>
      </header>

      <Show when={state.connection.status !== "connected"}>
        <div class="connection-banner">DISCONNECTED — waiting for agent heartbeat…</div>
      </Show>

      <section class="chat-timeline scrollbar-dark">
        <Show when={selectedSession()} fallback={<EmptyState />}> 
          <Show
            when={orderedMessages().length > 0}
            fallback={<div class="chat-empty">No messages yet. Ask opencode for help.</div>}
          >
            <For each={orderedMessages()}>{(item) => <MessageCard entry={item.entry} />}</For>
          </Show>
        </Show>
      </section>

      <Show when={pendingPermissions().length > 0}>
        <div class="permission-panel">
          <For each={pendingPermissions()}>
            {(permission) => (
              <div class="permission-card">
                <div class="permission-header">
                  <span class="panel-title">Permission</span>
                  <span>{permission.title}</span>
                </div>
                <pre class="permission-meta scrollbar-dark">{JSON.stringify(permission.metadata, null, 2)}</pre>
                <div class="permission-actions">
                  <button class="ghost-button" onClick={() => void handlePermissionResponse(permission.id, "once")}>
                    Allow Once
                  </button>
                  <button class="ghost-button" onClick={() => void handlePermissionResponse(permission.id, "always")}>
                    Always Allow
                  </button>
                  <button class="ghost-button danger" onClick={() => void handlePermissionResponse(permission.id, "reject")}>
                    Reject
                  </button>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>

      <footer class="chat-composer">
        <Composer
          disabled={!selectedSession() || state.connection.status !== "connected"}
          busy={isBusy()}
          onSubmit={handleSend}
        />
      </footer>
    </section>
  )
}

const EmptyState: Component = () => (
  <div class="chat-empty">Start an opencode agent to begin a session.</div>
)

interface MessageCardProps {
  entry: MessageEntry
}

const MessageCard: Component<MessageCardProps> = (props) => {
  const info = () => props.entry.info
  const role = () => info()?.role ?? "assistant"
  const created = () => (info()?.time.created ? dayjs(info()!.time.created).format("HH:mm:ss") : "—")
  const headerLabel = () => (role() === "assistant" ? "Assistant" : "You")
  const assistantInfo = createMemo<AssistantMessage | undefined>(() => {
    const value = info()
    return value && value.role === "assistant" ? value : undefined
  })

  return (
    <article class={clsx("message", role())}>
      <header class="message-header">
        <span class="message-role">{headerLabel()}</span>
        <div class="message-meta">
          <Show when={assistantInfo()}>{(assistant) => <span>{assistant().modelID}</span>}</Show>
          <span>{created()}</span>
        </div>
      </header>
      <div class="message-body">
        <Show when={props.entry.parts.length > 0} fallback={<div class="message-placeholder">…</div>}>
          <For each={props.entry.parts}>{(part) => <MessagePart part={part} />}</For>
        </Show>
      </div>
    </article>
  )
}

interface MessagePartProps {
  part: Part
}

const MessagePart: Component<MessagePartProps> = (props) => {
  const { part } = props

  switch (part.type) {
    case "text":
      return <Markdown class="message-markdown" text={part.text} />
    case "reasoning":
      return (
        <div class="message-reasoning">
          <Markdown text={part.text} />
        </div>
      )
    case "tool":
      const state = part.state
      return (
        <div class="message-tool" data-status={state.status}>
          <div class="tool-title">{part.tool}</div>
          {(state.status === "running" || state.status === "pending") && (
            <div class="tool-progress">{state.status === "pending" ? "Awaiting" : "Running"}</div>
          )}
          {state.status === "completed" && (
            <pre class="tool-output scrollbar-dark">{state.output}</pre>
          )}
          {state.status === "error" && (
            <pre class="tool-output error scrollbar-dark">{state.error}</pre>
          )}
        </div>
      )
    case "file":
      return (
        <a class="message-file" href={part.url} target="_blank" rel="noreferrer">
          {part.filename ?? part.url}
        </a>
      )
    case "patch":
      return (
        <div class="message-patch">
          <div class="patch-title">Patch {part.hash.slice(0, 6)}</div>
          <ul>
            <For each={part.files}>{(file) => <li>{file}</li>}</For>
          </ul>
        </div>
      )
    case "snapshot":
      return <pre class="message-snapshot scrollbar-dark">{part.snapshot}</pre>
    case "agent":
      return (
        <div class="message-agent">
          {part.name}
          <Show when={part.source}>
            {(source) => (
              <span class="agent-source">
                [{source().start} – {source().end}]
              </span>
            )}
          </Show>
        </div>
      )
    case "step-start":
      return <div class="message-step">Step started</div>
    case "step-finish":
      return (
        <div class="message-step">
          Step finished · {part.tokens.input + part.tokens.output} tokens
        </div>
      )
    default:
      return <pre class="message-raw scrollbar-dark">{JSON.stringify(part, null, 2)}</pre>
  }
}
