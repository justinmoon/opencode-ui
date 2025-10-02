export type ConnectionConfig = {
  baseUrl: string
  directory?: string
  authToken?: string
}

const STORAGE_KEY = "opencode-ui:connection"

export function loadConnectionConfig(): ConnectionConfig | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return null
    if (typeof parsed.baseUrl !== "string") return null
    return {
      baseUrl: parsed.baseUrl,
      directory: typeof parsed.directory === "string" && parsed.directory.length ? parsed.directory : undefined,
      authToken: typeof parsed.authToken === "string" && parsed.authToken.length ? parsed.authToken : undefined,
    }
  } catch (error) {
    console.warn("Failed to load connection config", error)
    return null
  }
}

export function saveConnectionConfig(config: ConnectionConfig | null) {
  if (typeof window === "undefined") return
  try {
    if (!config) {
      window.localStorage.removeItem(STORAGE_KEY)
      return
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch (error) {
    console.warn("Failed to persist connection config", error)
  }
}
