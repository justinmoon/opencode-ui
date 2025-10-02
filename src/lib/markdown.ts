import MarkdownIt from "markdown-it"
import hljs from "highlight.js"

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  highlight(code: string, lang: string) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="code"><code class="hljs">${hljs.highlight(code, { language: lang }).value}</code></pre>`
      } catch {
        // ignore highlight failure
      }
    }
    return `<pre class="code"><code class="hljs">${escapeHtml(code)}</code></pre>`
  },
})

export function renderMarkdown(source: string) {
  return md.render(source)
}
