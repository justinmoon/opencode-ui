import type { Component } from "solid-js"
import { createEffect, createSignal, Show } from "solid-js"
import { useOpencode } from "../state/opencode"

interface SettingsModalProps {
  open: boolean
  onClose: () => void
}

export const SettingsModal: Component<SettingsModalProps> = (props) => {
  const { state, actions } = useOpencode()
  const [baseUrl, setBaseUrl] = createSignal("")
  const [directory, setDirectory] = createSignal("")
  const [authToken, setAuthToken] = createSignal("")
  const [error, setError] = createSignal<string | undefined>()
  const [isSubmitting, setSubmitting] = createSignal(false)

  createEffect(() => {
    if (!props.open) return
    const config = state.config
    setBaseUrl(config?.baseUrl ?? "")
    setDirectory(config?.directory ?? "")
    setAuthToken(config?.authToken ?? "")
    setError(undefined)
  })

  const handleSubmit = async (event: Event) => {
    event.preventDefault()
    setError(undefined)
    const base = baseUrl().trim()
    if (!base) {
      setError("Base URL is required")
      return
    }

    try {
      setSubmitting(true)
      await actions.setConfig({
        baseUrl: base,
        directory: directory().trim() || undefined,
        authToken: authToken().trim() || undefined,
      })
      props.onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleClear = () => {
    actions.clearConfig()
    props.onClose()
  }

  return (
    <Show when={props.open}>
      <div class="modal-backdrop" onClick={props.onClose}>
        <div class="modal" onClick={(event) => event.stopPropagation()}>
          <header class="modal-header">
            <h2>Server Settings</h2>
          </header>
          <form class="modal-body" onSubmit={handleSubmit}>
            <div class="text-subtle">
              Instances started on this machine register automatically. Use these fields only to override detection.
            </div>
            <label class="modal-field">
              <span>Base URL *</span>
              <input
                type="url"
                value={baseUrl()}
                placeholder="https://your-server:3020"
                onInput={(event) => setBaseUrl(event.currentTarget.value)}
                required
              />
            </label>
            <label class="modal-field">
              <span>Directory</span>
              <input
                type="text"
                value={directory()}
                placeholder="/home/user/project"
                onInput={(event) => setDirectory(event.currentTarget.value)}
              />
              <div class="text-subtle">
                Optional. Overrides the `directory` query parameter.
              </div>
            </label>
            <label class="modal-field">
              <span>Authorization Header</span>
              <input
                type="text"
                value={authToken()}
                placeholder="Bearer sk-..."
                onInput={(event) => setAuthToken(event.currentTarget.value)}
              />
              <div class="text-subtle">Optional. Sent as the Authorization header.</div>
            </label>
            <Show when={error()}>
              {(err) => <div class="modal-error">{err()}</div>}
            </Show>
            <footer class="modal-footer">
              <button type="button" class="ghost-button" onClick={handleClear}>
                Clear
              </button>
              <button type="submit" class="primary-button" disabled={isSubmitting()}>
                {isSubmitting() ? "Saving…" : "Save"}
              </button>
            </footer>
          </form>
        </div>
      </div>
    </Show>
  )
}
