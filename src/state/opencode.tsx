import { createContext, useContext, type ParentComponent } from "solid-js"
import { createSignal, onCleanup, onMount } from "solid-js"
import { createStore, produce } from "solid-js/store"

import {
  type Event,
  type Message,
  type Part,
  type Permission,
  type RegistryInstance,
  type Session,
} from "../types/opencode"

import { OpencodeApi, type EventSubscription } from "../lib/opencodeApi"
import {
  loadConnectionConfig,
  saveConnectionConfig,
  type ConnectionConfig,
} from "../lib/config"

const REGISTRY_URL = (import.meta.env.VITE_REGISTRY_URL ?? "http://127.0.0.1:4310").replace(/\/$/, "")

const compareSessions = (a: Session, b: Session) => b.time.updated - a.time.updated

const sortMessageParts = (parts: Part[]) =>
  parts.slice().sort((lhs, rhs) => (lhs.id > rhs.id ? 1 : -1))

const toErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  try {
    return JSON.stringify(error)
  } catch {
    return "Unknown error"
  }
}

export type MessageEntry = {
  info?: Message
  parts: Part[]
}

interface OpencodeState {
  config: ConnectionConfig | null
  connection: {
    status: "idle" | "connecting" | "connected" | "error"
    lastError?: string
    lastConnectedAt?: number
    lastEventAt?: number
  }
  sessions: Record<string, Session>
  sessionIds: string[]
  selectedSessionId?: string
  selectedInstanceId?: string
  isFetchingSessions: boolean
  messages: Record<string, Record<string, MessageEntry>>
  messageOrder: Record<string, string[]>
  isFetchingMessages: Record<string, boolean>
  busySessions: Record<string, boolean>
  permissions: Record<string, Permission>
  registry: {
    instances: RegistryInstance[]
    isLoading: boolean
    lastFetched?: number
  }
}

interface OpencodeActions {
  setConfig(config: ConnectionConfig): Promise<void>
  clearConfig(): void
  connect(): Promise<void>
  disconnect(): void
  refreshSessions(): Promise<void>
  selectSession(sessionId: string): void
  loadMessages(sessionId: string): Promise<void>
  refreshInstances(): Promise<void>
  selectInstance(instanceId: string): Promise<void>
  createSession(title?: string): Promise<Session | undefined>
  deleteSession(sessionId: string): Promise<void>
  renameSession(sessionId: string, title: string): Promise<void>
  shareSession(sessionId: string): Promise<void>
  unshareSession(sessionId: string): Promise<void>
  sendPrompt(sessionId: string, text: string): Promise<void>
  respondPermission(sessionId: string, permissionId: string, response: string): Promise<void>
}

interface OpencodeContextValue {
  state: OpencodeState
  actions: OpencodeActions
}

const OpencodeContext = createContext<OpencodeContextValue>()

type EventHandler = (event: Event) => void

function buildInitialState(): OpencodeState {
  const config = loadConnectionConfig()
  return {
    config,
    connection: {
      status: config ? "connecting" : "idle",
    },
    sessions: {},
    sessionIds: [],
    selectedSessionId: undefined,
    selectedInstanceId: undefined,
    isFetchingSessions: false,
    messages: {},
    messageOrder: {},
    isFetchingMessages: {},
    busySessions: {},
    permissions: {},
    registry: {
      instances: [],
      isLoading: false,
      lastFetched: undefined,
    },
  }
}

export const OpencodeProvider: ParentComponent = (props) => {
  const [state, setState] = createStore<OpencodeState>(buildInitialState())
  const [api, setApi] = createSignal(state.config ? new OpencodeApi(state.config) : null)

  let eventSubscription: EventSubscription | null = null

  const stopEventStream = () => {
    eventSubscription?.close()
    eventSubscription = null
  }

  const autoSelectInstance = async (instances: RegistryInstance[]) => {
    if (!instances.length) {
      setState("selectedInstanceId", undefined)
      return
    }

    const currentBaseUrl = state.config?.baseUrl
    const matched = currentBaseUrl
      ? instances.find((instance) => instance.baseUrl === currentBaseUrl)
      : undefined

    if (matched) {
      setState("selectedInstanceId", matched.id)
      return
    }

    const first = instances[0]
    await setConfig({
      baseUrl: first.baseUrl,
      directory: first.directory,
    })
    setState("selectedInstanceId", first.id)
  }

  const refreshInstances = async () => {
    setState("registry", "isLoading", true)
    try {
      const response = await fetch(`${REGISTRY_URL}/instances`, {
        headers: {
          "accept": "application/json",
        },
      })
      if (!response.ok) {
        throw new Error(`Registry request failed (${response.status})`)
      }
      const data = (await response.json()) as { instances?: RegistryInstance[] }
      const list = (() => {
        const map = new Map<string, RegistryInstance>()
        for (const item of data.instances ?? []) {
          const key = item.baseUrl
          const current = map.get(key)
          if (!current || (item.lastSeen ?? 0) > (current.lastSeen ?? 0)) {
            map.set(key, item)
          }
        }
        return Array.from(map.values()).sort((lhs, rhs) => (rhs.lastSeen ?? 0) - (lhs.lastSeen ?? 0))
      })()
      setState("registry", {
        instances: list,
        isLoading: false,
        lastFetched: Date.now(),
      })
      await autoSelectInstance(list)
    } catch (error) {
      setState("registry", "isLoading", false)
      console.warn("registry refresh failed", error)
    }
  }

  const handleEvent: EventHandler = (event) => {
    setState("connection", "lastEventAt", Date.now())

    switch (event.type) {
      case "server.connected": {
        setState("connection", (conn) => ({
          ...conn,
          status: "connected",
          lastConnectedAt: Date.now(),
          lastError: undefined,
        }))
        break
      }
      case "session.updated": {
        const info = event.properties.info
        setState(
          produce((draft: OpencodeState) => {
            draft.sessions[info.id] = info
            if (!draft.sessionIds.includes(info.id)) {
              draft.sessionIds.push(info.id)
            }
            draft.sessionIds.sort((lhs, rhs) =>
              compareSessions(draft.sessions[lhs], draft.sessions[rhs]),
            )
            if (!draft.selectedSessionId) {
              draft.selectedSessionId = draft.sessionIds[0]
            }
          }),
        )
        break
      }
      case "session.deleted": {
        const id = event.properties.info.id
        setState(
          produce((draft: OpencodeState) => {
            delete draft.sessions[id]
            draft.sessionIds = draft.sessionIds.filter((sessionId) => sessionId !== id)
            delete draft.messages[id]
            delete draft.messageOrder[id]
            delete draft.busySessions[id]
            if (draft.selectedSessionId === id) {
              draft.selectedSessionId = draft.sessionIds[0]
            }
          }),
        )
        break
      }
      case "session.idle": {
        const { sessionID } = event.properties
        setState("busySessions", sessionID, false)
        break
      }
      case "session.error": {
        const message = event.properties.error
          ? toErrorMessage(event.properties.error)
          : "Session error"
        setState("connection", (conn) => ({
          ...conn,
          lastError: message,
          status: "error",
        }))
        if (event.properties.sessionID) {
          setState("busySessions", event.properties.sessionID, false)
        }
        break
      }
      case "message.updated": {
        const info = event.properties.info
        const sessionID = info.sessionID
        setState(
          produce((draft: OpencodeState) => {
            const sessionMessages = (draft.messages[sessionID] = draft.messages[sessionID] ?? {})
            const entry = (sessionMessages[info.id] = sessionMessages[info.id] ?? { parts: [] })
            entry.info = info

            const order = (draft.messageOrder[sessionID] = draft.messageOrder[sessionID] ?? [])
            if (!order.includes(info.id)) order.push(info.id)
            order.sort((lhs, rhs) => {
              const l = sessionMessages[lhs]?.info?.time.created ?? 0
              const r = sessionMessages[rhs]?.info?.time.created ?? 0
              return l - r
            })

            if (info.role === "assistant" && info.time.completed) {
              draft.busySessions[sessionID] = false
            }
          }),
        )
        break
      }
      case "message.removed": {
        const { sessionID, messageID } = event.properties
        setState(
          produce((draft: OpencodeState) => {
            delete draft.messages[sessionID]?.[messageID]
            const order = draft.messageOrder[sessionID]
            if (order) {
              draft.messageOrder[sessionID] = order.filter((id) => id !== messageID)
            }
          }),
        )
        break
      }
      case "message.part.updated": {
        const { part } = event.properties
        const sessionID = part.sessionID
        setState(
          produce((draft: OpencodeState) => {
            const sessionMessages = (draft.messages[sessionID] = draft.messages[sessionID] ?? {})
            const entry = (sessionMessages[part.messageID] = sessionMessages[part.messageID] ?? { parts: [] })
            const idx = entry.parts.findIndex((existing) => existing.id === part.id)
            if (idx >= 0) {
              entry.parts[idx] = part
            } else {
              entry.parts.push(part)
              entry.parts = sortMessageParts(entry.parts)
            }
          }),
        )
        break
      }
      case "message.part.removed": {
        const { sessionID, messageID, partID } = event.properties
        setState(
          produce((draft: OpencodeState) => {
            const entry = draft.messages[sessionID]?.[messageID]
            if (!entry) return
            entry.parts = entry.parts.filter((part) => part.id !== partID)
          }),
        )
        break
      }
      case "permission.updated": {
        const permission = event.properties
        setState("permissions", permission.id, permission)
        setState("busySessions", permission.sessionID, true)
        break
      }
      case "permission.replied": {
        const { permissionID, sessionID } = event.properties
        setState(
          produce((draft: OpencodeState) => {
            delete draft.permissions[permissionID]
            draft.busySessions[sessionID] = false
          }),
        )
        break
      }
      default:
        break
    }
  }

  const startEventStream = () => {
    stopEventStream()
    const instance = api()
    if (!state.config || !instance) return

    eventSubscription = instance.subscribeEvents({
      onEvent: handleEvent,
      onError: (error) => {
        setState("connection", (conn) => ({
          ...conn,
          status: conn.status === "connected" ? "connecting" : conn.status,
          lastError: toErrorMessage(error),
        }))
      },
    })
  }

  const refreshSessions = async () => {
    const instance = api()
    if (!state.config || !instance) return

    setState("isFetchingSessions", true)
    try {
      const sessions = await instance.listSessions()
      const ordered = [...sessions].sort(compareSessions)
      setState(
        produce((draft: OpencodeState) => {
          draft.sessions = Object.fromEntries(ordered.map((session) => [session.id, session]))
          draft.sessionIds = ordered.map((session) => session.id)
          if (!draft.selectedSessionId || !draft.sessions[draft.selectedSessionId]) {
            draft.selectedSessionId = draft.sessionIds[0]
          }
        }),
      )
      setState("connection", (conn) => ({
        ...conn,
        status: "connected",
        lastError: undefined,
        lastConnectedAt: Date.now(),
      }))
      return
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    } finally {
      setState("isFetchingSessions", false)
    }
  }

  const loadMessages = async (sessionId: string) => {
    const instance = api()
    if (!state.config || !instance) return
    if (state.isFetchingMessages[sessionId]) return

    setState("isFetchingMessages", sessionId, true)
    try {
      const result = await instance.getMessages(sessionId)
      setState(
        produce((draft: OpencodeState) => {
          const messages: Record<string, MessageEntry> = {}
          const order: string[] = []
          for (const item of result) {
            messages[item.info.id] = {
              info: item.info,
              parts: sortMessageParts(item.parts),
            }
            order.push(item.info.id)
          }
          draft.messages[sessionId] = messages
          draft.messageOrder[sessionId] = order.sort((lhs, rhs) => {
            const l = messages[lhs]?.info?.time.created ?? 0
            const r = messages[rhs]?.info?.time.created ?? 0
            return l - r
          })
        }),
      )
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
    } finally {
      setState("isFetchingMessages", sessionId, false)
    }
  }

  const createSessionAction = async (title?: string) => {
    const instance = api()
    if (!state.config || !instance) return undefined
    try {
      const session = await instance.createSession(title ? { title } : {})
      setState(
        produce((draft: OpencodeState) => {
          draft.sessions[session.id] = session
          draft.sessionIds = Array.from(new Set([session.id, ...draft.sessionIds]))
          draft.sessionIds.sort((lhs, rhs) =>
            compareSessions(draft.sessions[lhs], draft.sessions[rhs]),
          )
          draft.selectedSessionId = session.id
          draft.busySessions[session.id] = false
        }),
      )
      await loadMessages(session.id)
      return session
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const deleteSessionAction = async (sessionId: string) => {
    const instance = api()
    if (!state.config || !instance) return
    try {
      await instance.deleteSession(sessionId)
      setState(
        produce((draft: OpencodeState) => {
          delete draft.sessions[sessionId]
          draft.sessionIds = draft.sessionIds.filter((id) => id !== sessionId)
          delete draft.messages[sessionId]
          delete draft.messageOrder[sessionId]
          delete draft.busySessions[sessionId]
          if (draft.selectedSessionId === sessionId) {
            draft.selectedSessionId = draft.sessionIds[0]
          }
        }),
      )
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const renameSessionAction = async (sessionId: string, title: string) => {
    const instance = api()
    if (!state.config || !instance) return
    try {
      const session = await instance.updateSession(sessionId, { title })
      setState("sessions", sessionId, session)
      setState(
        produce((draft: OpencodeState) => {
          draft.sessionIds.sort((lhs, rhs) => compareSessions(draft.sessions[lhs], draft.sessions[rhs]))
        }),
      )
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const shareSessionAction = async (sessionId: string) => {
    const instance = api()
    if (!state.config || !instance) return
    try {
      const session = await instance.shareSession(sessionId)
      setState("sessions", sessionId, session)
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const unshareSessionAction = async (sessionId: string) => {
    const instance = api()
    if (!state.config || !instance) return
    try {
      const session = await instance.unshareSession(sessionId)
      setState("sessions", sessionId, session)
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const sendPromptAction = async (sessionId: string, text: string) => {
    const instance = api()
    if (!state.config || !instance) return
    setState("busySessions", sessionId, true)
    try {
      await instance.sendPrompt(sessionId, {
        parts: [{ type: "text", text }],
      })
    } catch (error) {
      setState("busySessions", sessionId, false)
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const respondPermissionAction = async (sessionId: string, permissionId: string, response: string) => {
    const instance = api()
    if (!state.config || !instance) return
    try {
      await instance.respondPermission(sessionId, permissionId, response)
      setState(
        produce((draft: OpencodeState) => {
          delete draft.permissions[permissionId]
          draft.busySessions[sessionId] = false
        }),
      )
    } catch (error) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: toErrorMessage(error),
      }))
      throw error
    }
  }

  const connect = async () => {
    const cfg = state.config
    const instance = api()
    if (!cfg || !instance) {
      setState("connection", (conn) => ({
        ...conn,
        status: "error",
        lastError: "Connection details missing",
      }))
      return
    }

    setState("connection", (conn) => ({ ...conn, status: "connecting", lastError: undefined }))
    try {
      await refreshSessions()
    } catch {
      return
    }
    startEventStream()
  }

  const setConfig = async (config: ConnectionConfig) => {
    const previousBase = state.config?.baseUrl
    const changed = !previousBase || previousBase !== config.baseUrl

    if (changed) {
      stopEventStream()
      setState(
        produce((draft: OpencodeState) => {
          draft.sessions = {}
          draft.sessionIds = []
          draft.selectedSessionId = undefined
          draft.messages = {}
          draft.messageOrder = {}
          draft.isFetchingMessages = {}
          draft.busySessions = {}
          draft.permissions = {}
        }),
      )
    }

    saveConnectionConfig(config)
    setState("config", config)

    const matchedInstance = state.registry.instances.find((instance) => instance.baseUrl === config.baseUrl)
    setState("selectedInstanceId", matchedInstance?.id)

    setApi(new OpencodeApi(config))
    await connect()
  }

  const clearConfig = () => {
    saveConnectionConfig(null)
    stopEventStream()
    setApi(null)
    setState(
      produce((draft: OpencodeState) => {
        draft.config = null
        draft.connection = {
          status: "idle",
        }
        draft.sessions = {}
        draft.sessionIds = []
        draft.selectedSessionId = undefined
        draft.selectedInstanceId = undefined
        draft.messages = {}
        draft.messageOrder = {}
        draft.busySessions = {}
        draft.permissions = {}
      }),
    )
  }

  const disconnect = () => {
    stopEventStream()
    setState("connection", (conn) => ({
      ...conn,
      status: "idle",
    }))
  }

  const selectSession = (sessionId: string) => {
    setState("selectedSessionId", sessionId)
  }

  const selectInstance = async (instanceId: string) => {
    const instance = state.registry.instances.find((item) => item.id === instanceId)
    if (!instance) return
    await setConfig({
      baseUrl: instance.baseUrl,
      directory: instance.directory,
    })
    setState("selectedInstanceId", instanceId)
  }

  let registryPoll: number | undefined

  onCleanup(() => {
    stopEventStream()
    if (registryPoll) clearInterval(registryPoll)
  })

  onMount(() => {
    void refreshInstances().then(() => {
      if (state.config) {
        void connect()
      }
    })
    registryPoll = window.setInterval(() => {
      void refreshInstances()
    }, 5000)
  })

  const value: OpencodeContextValue = {
    state,
    actions: {
      setConfig,
      clearConfig,
      connect,
      disconnect,
      refreshSessions,
      selectSession,
      loadMessages,
      refreshInstances,
      selectInstance,
      createSession: createSessionAction,
      deleteSession: deleteSessionAction,
      renameSession: renameSessionAction,
      shareSession: shareSessionAction,
      unshareSession: unshareSessionAction,
      sendPrompt: sendPromptAction,
      respondPermission: respondPermissionAction,
    },
  }

  return <OpencodeContext.Provider value={value}>{props.children}</OpencodeContext.Provider>
}

export const useOpencode = () => {
  const ctx = useContext(OpencodeContext)
  if (!ctx) throw new Error("useOpencode must be used within OpencodeProvider")
  return ctx
}
