import { type ConnectionConfig } from "./config"
import type { Event, MessageWithParts, PromptRequest, Session } from "../types/opencode"

const SLEEP = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type EventSubscription = {
  close: () => void
}

export class OpencodeApi {
  private readonly config: ConnectionConfig

  constructor(config: ConnectionConfig) {
    this.config = config
  }

  private buildUrl(path: string, query?: Record<string, string | undefined>) {
    const url = new URL(path, this.config.baseUrl.replace(/\/$/, "") + "/")
    const params = new URLSearchParams()
    const effectiveQuery = { directory: this.config.directory, ...query }
    for (const [key, value] of Object.entries(effectiveQuery ?? {})) {
      if (value !== undefined && value !== "") {
        params.set(key, value)
      }
    }
    const search = params.toString()
    if (search) url.search = search
    return url
  }

  private headers(isJson = true) {
    const headers: Record<string, string> = {}
    if (isJson) headers["Content-Type"] = "application/json"
    if (this.config.authToken) headers["Authorization"] = this.config.authToken
    return headers
  }

  private async request<T>(input: {
    path: string
    method?: string
    query?: Record<string, string | undefined>
    body?: unknown
  }): Promise<T> {
    const url = this.buildUrl(input.path, input.query)
    const response = await fetch(url, {
      method: input.method ?? "GET",
      headers: this.headers(input.body !== undefined),
      body: input.body !== undefined ? JSON.stringify(input.body) : undefined,
    })

    if (!response.ok) {
      const text = await response.text()
      throw new Error(`Request failed (${response.status}): ${text}`)
    }

    if (response.status === 204) {
      return undefined as T
    }

    const contentType = response.headers.get("content-type") ?? ""
    if (contentType.includes("application/json")) {
      return (await response.json()) as T
    }

    return (await response.text()) as unknown as T
  }

  listSessions(): Promise<Session[]> {
    return this.request<Session[]>({ path: "session" })
  }

  createSession(payload: { parentID?: string; title?: string } = {}) {
    return this.request<Session>({
      path: "session",
      method: "POST",
      body: payload,
    })
  }

  deleteSession(id: string) {
    return this.request<boolean>({
      path: `session/${encodeURIComponent(id)}`,
      method: "DELETE",
    })
  }

  updateSession(id: string, payload: { title?: string }) {
    return this.request<Session>({
      path: `session/${encodeURIComponent(id)}`,
      method: "PATCH",
      body: payload,
    })
  }

  shareSession(id: string) {
    return this.request<Session>({
      path: `session/${encodeURIComponent(id)}/share`,
      method: "POST",
    })
  }

  unshareSession(id: string) {
    return this.request<Session>({
      path: `session/${encodeURIComponent(id)}/share`,
      method: "DELETE",
    })
  }

  getMessages(sessionId: string) {
    return this.request<MessageWithParts[]>({
      path: `session/${encodeURIComponent(sessionId)}/message`,
    })
  }

  sendPrompt(sessionId: string, payload: PromptRequest) {
    return this.request<MessageWithParts>({
      path: `session/${encodeURIComponent(sessionId)}/message`,
      method: "POST",
      body: payload,
    })
  }

  respondPermission(sessionId: string, permissionId: string, response: string) {
    return this.request<boolean>({
      path: `session/${encodeURIComponent(sessionId)}/permissions/${encodeURIComponent(permissionId)}`,
      method: "POST",
      body: { response },
    })
  }

  summarizeSession(sessionId: string, payload: { providerID: string; modelID: string }) {
    return this.request<boolean>({
      path: `session/${encodeURIComponent(sessionId)}/summarize`,
      method: "POST",
      body: payload,
    })
  }

  subscribeEvents(handlers: { onEvent: (event: Event) => void; onError?: (error: unknown) => void }) {
    const controller = new AbortController()
    const url = this.buildUrl("event")
    const headers = this.headers(false)
    let retry = 3000

    const connect = async () => {
      while (!controller.signal.aborted) {
        try {
          const response = await fetch(url, {
            headers,
            signal: controller.signal,
          })
          if (!response.ok) throw new Error(`SSE failed: ${response.status}`)
          if (!response.body) throw new Error("No SSE body")

          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
          let buffer = ""

          try {
            while (!controller.signal.aborted) {
              const { value, done } = await reader.read()
              if (done) break
              buffer += value

              const chunks = buffer.split("\n\n")
              buffer = chunks.pop() ?? ""

              for (const chunk of chunks) {
                const lines = chunk.split("\n")
                const dataLines: string[] = []
                for (const line of lines) {
                  if (line.startsWith("data:")) {
                    dataLines.push(line.replace(/^data:\s*/, ""))
                  }
                }
                if (!dataLines.length) continue
                const raw = dataLines.join("\n")
                try {
                  const parsed = JSON.parse(raw) as Event
                  handlers.onEvent(parsed)
                } catch (error) {
                  handlers.onError?.(error)
                }
              }
            }
          } finally {
            reader.releaseLock()
          }

          retry = 3000
        } catch (error) {
          if (controller.signal.aborted) break
          handlers.onError?.(error)
          await SLEEP(retry)
          retry = Math.min(retry * 2, 30000)
        }
      }
    }

    void connect()

    const close = () => controller.abort()
    return { close }
  }
}
