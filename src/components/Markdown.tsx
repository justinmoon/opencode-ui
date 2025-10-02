import type { Component } from "solid-js"
import { createMemo } from "solid-js"
import { renderMarkdown } from "../lib/markdown"

interface MarkdownProps {
  text: string
  class?: string
}

export const Markdown: Component<MarkdownProps> = (props) => {
  const html = createMemo(() => renderMarkdown(props.text))
  return <div class={props.class} innerHTML={html()} />
}
