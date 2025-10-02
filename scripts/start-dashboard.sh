#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REGISTRY_HOST="${REGISTRY_HOST:-127.0.0.1}"
REGISTRY_PORT="${REGISTRY_PORT:-4310}"
UI_PORT="${UI_PORT:-4311}"

PLUGIN_TARGET="${XDG_CONFIG_HOME:-${HOME}/.config}/opencode/plugin/catalog-plugin.js"
if [ ! -f "${PLUGIN_TARGET}" ]; then
  echo "[dashboard] catalog plugin not found at ${PLUGIN_TARGET}" >&2
  echo "            run ./scripts/install-plugin.sh once so opencode instances auto-register" >&2
fi

cleanup() {
  if [ -n "${REGISTRY_PID-}" ] && kill -0 "${REGISTRY_PID}" 2>/dev/null; then
    echo "[dashboard] stopping registry (pid ${REGISTRY_PID})"
    kill "${REGISTRY_PID}" 2>/dev/null || true
    wait "${REGISTRY_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

cd "${ROOT_DIR}"
echo "[dashboard] starting registry on http://${REGISTRY_HOST}:${REGISTRY_PORT}"
REGISTRY_HOST="${REGISTRY_HOST}" REGISTRY_PORT="${REGISTRY_PORT}" bun run catalog/server.ts &
REGISTRY_PID=$!

sleep 1

cd "${ROOT_DIR}"
echo "[dashboard] starting UI on http://localhost:${UI_PORT}"
VITE_REGISTRY_URL="http://${REGISTRY_HOST}:${REGISTRY_PORT}" npm run dev -- --host --port "${UI_PORT}"
