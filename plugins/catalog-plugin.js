const DEFAULT_REGISTRY_URL = process.env.OPENCODE_REGISTRY_URL ?? "http://127.0.0.1:4310"
const HEARTBEAT_INTERVAL = Number.parseInt(process.env.OPENCODE_REGISTRY_HEARTBEAT ?? "5000", 10)

async function post(url, body, method = "POST") {
  await fetch(url, {
    method,
    headers: {
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  })
}

export async function catalog(input) {
  if (!DEFAULT_REGISTRY_URL) {
    return {}
  }

  const uuid = () => {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
    return `oc-${Math.random().toString(16).slice(2)}-${Date.now()}`
  }

  let id = uuid()
  const base = DEFAULT_REGISTRY_URL.replace(/\/$/, "")

  const resolved = (() => {
    const fallbackHost = process.env.OPENCODE_HOST ?? "127.0.0.1"
    const fallbackPort = Number.parseInt(process.env.OPENCODE_PORT ?? "3020", 10)
    const fallbackUrl = `http://${fallbackHost}:${fallbackPort}`
    const serverUrl = process.env.OPENCODE_SERVER
    if (!serverUrl) {
      return {
        baseUrl: fallbackUrl,
        hostname: fallbackHost,
        port: fallbackPort,
      }
    }
    try {
      const parsed = new URL(serverUrl)
      return {
        baseUrl: parsed.toString().replace(/\/$/, ""),
        hostname: parsed.hostname,
        port: Number.parseInt(parsed.port || "80", 10),
      }
    } catch {
      return {
        baseUrl: serverUrl,
        hostname: fallbackHost,
        port: fallbackPort,
      }
    }
  })()

  const instance = {
    id,
    baseUrl: resolved.baseUrl,
    hostname: resolved.hostname,
    port: resolved.port,
    directory: input.directory,
    projectId: input.project.id,
    label: `${input.project.id} (${input.directory})`,
    metadata: {
      pid: process.pid,
      startedAt: Date.now(),
    },
  }

  const register = async () => {
    try {
      await post(`${base}/instances`, instance)
    } catch (error) {
      console.error("catalog plugin failed to register", error)
    }
  }

  await register()

  const timer = setInterval(async () => {
    try {
      await post(`${base}/instances/${id}`)
    } catch (error) {
      console.warn("catalog plugin heartbeat failed", error)
    }
  }, HEARTBEAT_INTERVAL)

  const shutdown = async () => {
    clearInterval(timer)
    try {
      await post(`${base}/instances/${id}`, undefined, "DELETE")
    } catch (error) {
      console.warn("catalog plugin failed to deregister", error)
    }
  }

  process.on("exit", () => {
    shutdown().catch(() => {})
  })
  process.on("SIGINT", () => {
    shutdown().catch(() => {})
  })
  process.on("SIGTERM", () => {
    shutdown().catch(() => {})
  })

  return {}
}
