import type { Component, JSX } from "solid-js"
import { createSignal, onCleanup, onMount } from "solid-js"

interface ComposerProps {
  onSubmit: (value: string) => Promise<void> | void
  disabled?: boolean
  busy?: boolean
  placeholder?: string
}

export const Composer: Component<ComposerProps> = (props) => {
  const [value, setValue] = createSignal("")
  const [isSubmitting, setSubmitting] = createSignal(false)
  let textarea: HTMLTextAreaElement | undefined

  const resize = () => {
    if (!textarea) return
    textarea.style.height = "auto"
    textarea.style.height = Math.min(textarea.scrollHeight, 240) + "px"
  }

  const reset = () => setValue("")

  const handleSubmit = async () => {
    const text = value().trim()
    if (!text || props.disabled || props.busy) return
    try {
      setSubmitting(true)
      await props.onSubmit(text)
      reset()
    } finally {
      setSubmitting(false)
    }
  }

  const handleKeyDown: JSX.EventHandlerUnion<HTMLTextAreaElement, KeyboardEvent> = (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault()
      void handleSubmit()
    }
  }

  onMount(() => {
    resize()
  })

  onCleanup(() => {
    textarea = undefined
  })

  return (
    <div class="composer">
      <textarea
        class="composer-input scrollbar-dark"
        rows={1}
        value={value()}
        disabled={props.disabled || props.busy || isSubmitting()}
        placeholder={props.placeholder ?? "Ask opencode to work on something"}
        onInput={(event) => {
          setValue(event.currentTarget.value)
          resize()
        }}
        onKeyDown={handleKeyDown}
        ref={(el) => {
          textarea = el
          resize()
        }}
      />
      <div class="composer-footer">
        <div class="text-subtle">Press CTRL/⌘ + Enter to send</div>
        <button
          class="primary-button"
          onClick={() => void handleSubmit()}
          disabled={props.disabled || props.busy || isSubmitting() || !value().trim()}
        >
          {isSubmitting() ? "Sending…" : "Send"}
        </button>
      </div>
    </div>
  )
}
