#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST_DIR="${XDG_CONFIG_HOME:-${HOME}/.config}/opencode/plugin"
PLUGIN_SRC="${ROOT_DIR}/plugins/catalog-plugin.js"
PLUGIN_DEST="${DEST_DIR}/catalog-plugin.js"

mkdir -p "${DEST_DIR}"
cp "${PLUGIN_SRC}" "${PLUGIN_DEST}"

echo "Installed catalog plugin to ${PLUGIN_DEST}" >&2
