#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OPENCODE_DIR="${OPENCODE_DIR:-${ROOT_DIR}/../opencode}"
SERVER_PORT="${OPENCODE_PORT:-3020}"
SERVER_HOST="${OPENCODE_HOST:-127.0.0.1}"
UI_PORT="${UI_PORT:-4311}"
REGISTRY_HOST="${REGISTRY_HOST:-127.0.0.1}"
REGISTRY_PORT="${REGISTRY_PORT:-4310}"

PLUGIN_TARGET="${XDG_CONFIG_HOME:-${HOME}/.config}/opencode/plugin/catalog-plugin.js"
if [ ! -f "${PLUGIN_TARGET}" ]; then
  echo "[run-all] catalog plugin not found at ${PLUGIN_TARGET}" >&2
  echo "         run ./scripts/install-plugin.sh before using run-all" >&2
fi

if [ ! -d "${OPENCODE_DIR}" ]; then
  echo "[run-all] opencode checkout not found at ${OPENCODE_DIR}" >&2
  echo "           override OPENCODE_DIR to point at your opencode repo" >&2
  exit 1
fi

cleanup() {
  if [ -n "${SERVER_PID-}" ] && kill -0 "${SERVER_PID}" 2>/dev/null; then
    echo "[run-all] stopping opencode server (pid ${SERVER_PID})"
    kill "${SERVER_PID}" 2>/dev/null || true
    wait "${SERVER_PID}" 2>/dev/null || true
  fi
  if [ -n "${REGISTRY_PID-}" ] && kill -0 "${REGISTRY_PID}" 2>/dev/null; then
    echo "[run-all] stopping registry (pid ${REGISTRY_PID})"
    kill "${REGISTRY_PID}" 2>/dev/null || true
    wait "${REGISTRY_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

cd "${ROOT_DIR}"
echo "[run-all] starting registry on http://${REGISTRY_HOST}:${REGISTRY_PORT}"
REGISTRY_HOST="${REGISTRY_HOST}" REGISTRY_PORT="${REGISTRY_PORT}" bun run catalog/server.ts &
REGISTRY_PID=$!

sleep 1

cd "${OPENCODE_DIR}"
echo "[run-all] starting opencode server on http://${SERVER_HOST}:${SERVER_PORT}"
OPENCODE_DATA_DIR="${OPENCODE_DATA_DIR:-${OPENCODE_DIR}}" \
  OPENCODE_REGISTRY_URL="http://${REGISTRY_HOST}:${REGISTRY_PORT}" \
  bun run packages/opencode/src/index.ts serve --hostname "${SERVER_HOST}" --port "${SERVER_PORT}" &
SERVER_PID=$!

sleep 2

cd "${ROOT_DIR}"
echo "[run-all] starting UI dev server on http://localhost:${UI_PORT}"
VITE_REGISTRY_URL="http://${REGISTRY_HOST}:${REGISTRY_PORT}" npm run dev -- --host --port "${UI_PORT}"
