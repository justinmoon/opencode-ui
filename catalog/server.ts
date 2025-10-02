import { serve } from "bun"

const REGISTRY_HOST = process.env.REGISTRY_HOST ?? "127.0.0.1"
const REGISTRY_PORT = Number.parseInt(process.env.REGISTRY_PORT ?? "4310", 10)
const HEARTBEAT_TTL = Number.parseInt(process.env.REGISTRY_TTL ?? "30000", 10)

interface RegistryInstance {
  id: string
  label?: string
  baseUrl: string
  hostname: string
  port: number
  directory?: string
  projectId?: string
  metadata?: Record<string, unknown>
  lastSeen: number
  startedAt: number
}

const instances = new Map<string, RegistryInstance>()

function prune(now = Date.now()) {
  for (const [id, instance] of instances) {
    if (now - instance.lastSeen > HEARTBEAT_TTL) {
      instances.delete(id)
    }
  }
}

function json(data: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(data), {
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type,authorization",
      "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
      ...init.headers,
    },
    status: init.status,
  })
}

function empty(status = 204) {
  return json({}, { status })
}

function notFound() {
  return json({ error: "not_found" }, { status: 404 })
}

function badRequest(message: string) {
  return json({ error: "bad_request", message }, { status: 400 })
}

serve({
  hostname: REGISTRY_HOST,
  port: REGISTRY_PORT,
  fetch: async (req) => {
    const url = new URL(req.url)
    prune()

    if (req.method === "OPTIONS") {
      return empty(204)
    }

    if (req.method === "GET" && url.pathname === "/instances") {
      const now = Date.now()
      prune(now)
      const data = Array.from(instances.values())
        .filter((item) => now - item.lastSeen <= HEARTBEAT_TTL)
        .sort((a, b) => b.lastSeen - a.lastSeen)
      return json({ instances: data })
    }

    if (req.method === "POST" && url.pathname === "/instances") {
      let body: any
      try {
        body = await req.json()
      } catch {
        return badRequest("Invalid JSON body")
      }
      const id = (body?.id as string) ?? crypto.randomUUID()
      const baseUrl = body?.baseUrl as string | undefined
      const hostname = body?.hostname as string | undefined
      const port = Number.parseInt(String(body?.port ?? ""), 10)
      if (!baseUrl || !hostname || Number.isNaN(port)) {
        return badRequest("Missing baseUrl, hostname, or port")
      }
      const now = Date.now()
      const entry: RegistryInstance = {
        id,
        baseUrl,
        hostname,
        port,
        directory: body?.directory ?? undefined,
        projectId: body?.projectId ?? undefined,
        label: body?.label ?? body?.directory ?? baseUrl,
        metadata: body?.metadata ?? undefined,
        lastSeen: now,
        startedAt: now,
      }
      instances.set(id, entry)
      return json({ id })
    }

    const instanceIdMatch = url.pathname.match(/^\/instances\/(.+)$/)
    if (instanceIdMatch) {
      const id = decodeURIComponent(instanceIdMatch[1])
      const exists = instances.get(id)
      if (!exists) {
        return notFound()
      }
      if (req.method === "POST") {
        exists.lastSeen = Date.now()
        if (exists.metadata && req.headers.get("content-type")?.includes("application/json")) {
          try {
            const body = await req.json()
            if (body && typeof body === "object") {
              exists.metadata = {
                ...exists.metadata,
                ...body,
              }
            }
          } catch {
            // ignore malformed heartbeat payloads
          }
        }
        return empty()
      }
      if (req.method === "DELETE") {
        instances.delete(id)
        return empty()
      }
    }

    return notFound()
  },
})

console.log(`opencode registry listening on http://${REGISTRY_HOST}:${REGISTRY_PORT}`)
