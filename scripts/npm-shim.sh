#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if command -v npm >/dev/null 2>&1; then
  exec npm "$@"
fi

NODE_BIN="${NODE_BIN:-}"
if [[ -z "$NODE_BIN" ]]; then
  if [[ -x "$ROOT_DIR/.tools/node/bin/node" ]]; then
    NODE_BIN="$ROOT_DIR/.tools/node/bin/node"
  elif [[ ! -x "$ROOT_DIR/.tools/node/bin/node" ]]; then
    mkdir -p "$ROOT_DIR/.tools/node"
    curl -fsSL https://nodejs.org/dist/v24.15.0/node-v24.15.0-darwin-arm64.tar.xz \
      | tar -xJ -C "$ROOT_DIR/.tools/node" --strip-components=1
    NODE_BIN="$ROOT_DIR/.tools/node/bin/node"
  elif command -v node >/dev/null 2>&1; then
    NODE_BIN="$(command -v node)"
  elif [[ -x "/Applications/Codex.app/Contents/Resources/node" ]]; then
    NODE_BIN="/Applications/Codex.app/Contents/Resources/node"
  else
    echo "Node.js not found. Install Node 20+ or Codex.app first." >&2
    exit 1
  fi
fi

NPM_CLI="$ROOT_DIR/.tools/npm/bin/npm-cli.js"
if [[ ! -f "$NPM_CLI" ]]; then
  mkdir -p "$ROOT_DIR/.tools/npm"
  curl -fsSL https://registry.npmjs.org/npm/-/npm-10.9.2.tgz \
    | tar -xz -C "$ROOT_DIR/.tools/npm" --strip-components=1
fi

export PATH="$(dirname "$NODE_BIN"):$PATH"
exec "$NODE_BIN" "$NPM_CLI" "$@"
