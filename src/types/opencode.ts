export type Session = {
  id: string
  projectID: string
  directory: string
  parentID?: string
  share?: {
    url: string
  }
  title: string
  version: string
  time: {
    created: number
    updated: number
    compacting?: number
  }
  revert?: {
    messageID: string
    partID?: string
    snapshot?: string
    diff?: string
  }
}

export type MessageBase = {
  id: string
  sessionID: string
  time: {
    created: number
  }
}

export type UserMessage = MessageBase & {
  role: "user"
}

export type AssistantMessage = MessageBase & {
  role: "assistant"
  time: {
    created: number
    completed?: number
  }
  error?: {
    name: string
    message?: string
    [key: string]: unknown
  }
  system: string[]
  modelID: string
  providerID: string
  mode: string
  path: {
    cwd: string
    root: string
  }
  summary?: boolean
  cost: number
  tokens: {
    input: number
    output: number
    reasoning: number
    cache: {
      read: number
      write: number
    }
  }
}

export type Message = UserMessage | AssistantMessage

export type ToolStatePending = {
  status: "pending"
}

export type ToolStateRunning = {
  status: "running"
  input: unknown
  title?: string
  metadata?: Record<string, unknown>
  time: {
    start: number
  }
}

export type ToolStateCompleted = {
  status: "completed"
  input: Record<string, unknown>
  output: string
  title: string
  metadata: Record<string, unknown>
  time: {
    start: number
    end: number
    compacted?: number
  }
}

export type ToolStateError = {
  status: "error"
  input: Record<string, unknown>
  error: string
  metadata?: Record<string, unknown>
  time: {
    start: number
    end: number
  }
}

export type ToolState = ToolStatePending | ToolStateRunning | ToolStateCompleted | ToolStateError

export type TextPart = {
  id: string
  sessionID: string
  messageID: string
  type: "text"
  text: string
  synthetic?: boolean
  time?: {
    start: number
    end?: number
  }
  metadata?: Record<string, unknown>
}

export type ReasoningPart = {
  id: string
  sessionID: string
  messageID: string
  type: "reasoning"
  text: string
  metadata?: Record<string, unknown>
  time: {
    start: number
    end?: number
  }
}

export type FilePartSource =
  | {
      type: "file"
      path: string
      text: {
        value: string
        start: number
        end: number
      }
    }
  | {
      type: "symbol"
      path: string
      name: string
      kind: number
      range: {
        start: { line: number; character: number }
        end: { line: number; character: number }
      }
      text: {
        value: string
        start: number
        end: number
      }
    }

export type FilePart = {
  id: string
  sessionID: string
  messageID: string
  type: "file"
  mime: string
  filename?: string
  url: string
  source?: FilePartSource
}

export type ToolPart = {
  id: string
  sessionID: string
  messageID: string
  type: "tool"
  callID: string
  tool: string
  state: ToolState
  metadata?: Record<string, unknown>
}

export type SnapshotPart = {
  id: string
  sessionID: string
  messageID: string
  type: "snapshot"
  snapshot: string
}

export type PatchPart = {
  id: string
  sessionID: string
  messageID: string
  type: "patch"
  hash: string
  files: string[]
}

export type AgentPart = {
  id: string
  sessionID: string
  messageID: string
  type: "agent"
  name: string
  source?: {
    value: string
    start: number
    end: number
  }
}

export type StepStartPart = {
  id: string
  sessionID: string
  messageID: string
  type: "step-start"
}

export type StepFinishPart = {
  id: string
  sessionID: string
  messageID: string
  type: "step-finish"
  cost: number
  tokens: {
    input: number
    output: number
    reasoning: number
    cache: {
      read: number
      write: number
    }
  }
}

export type Part =
  | TextPart
  | ReasoningPart
  | FilePart
  | ToolPart
  | SnapshotPart
  | PatchPart
  | AgentPart
  | StepStartPart
  | StepFinishPart

export type MessageWithParts = {
  info: Message
  parts: Part[]
}

export type Permission = {
  id: string
  type: string
  pattern?: string | string[]
  sessionID: string
  messageID: string
  callID?: string
  title: string
  metadata: Record<string, unknown>
  time: {
    created: number
  }
}

export type Event =
  | { type: "server.connected"; properties: Record<string, unknown> }
  | { type: "session.updated"; properties: { info: Session } }
  | { type: "session.deleted"; properties: { info: Session } }
  | { type: "session.idle"; properties: { sessionID: string } }
  | {
      type: "session.error"
      properties: {
        sessionID?: string
        error?: { name: string; message?: string; [key: string]: unknown }
      }
    }
  | { type: "message.updated"; properties: { info: Message } }
  | { type: "message.removed"; properties: { sessionID: string; messageID: string } }
  | { type: "message.part.updated"; properties: { part: Part } }
  | { type: "message.part.removed"; properties: { sessionID: string; messageID: string; partID: string } }
  | { type: "permission.updated"; properties: Permission }
  | {
      type: "permission.replied"
      properties: { sessionID: string; permissionID: string; response: string }
    }

export type PromptTextPart = {
  type: "text"
  text: string
}

export type PromptPartInput = PromptTextPart

export type PromptRequest = {
  agent?: string
  model?: {
    providerID: string
    modelID: string
  }
  system?: string
  parts: PromptPartInput[]
}

export type RegistryInstance = {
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
