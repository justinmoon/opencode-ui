/* @refresh reload */
import { render } from "solid-js/web"
import "./index.css"
import App from "./App.tsx"
import { OpencodeProvider } from "./state/opencode"

const root = document.getElementById("root")

render(
  () => (
    <OpencodeProvider>
      <App />
    </OpencodeProvider>
  ),
  root!,
)
