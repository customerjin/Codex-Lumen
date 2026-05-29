#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CODEX_BIN="${CODEX_BIN:-/Applications/Codex.app/Contents/Resources/codex}"
if [[ ! -x "$CODEX_BIN" ]]; then
  CODEX_BIN="$(command -v codex || true)"
fi

export HAPPYCODEX_AGENT_PROVIDER="${HAPPYCODEX_AGENT_PROVIDER:-codex}"
export HAPPYCODEX_UNATTENDED="${HAPPYCODEX_UNATTENDED:-true}"
export CODEX_HOME="${CODEX_HOME:-$ROOT_DIR/data/codex-home/owner}"
export HAPPYCODEX_WORKSPACE_ROOT="${HAPPYCODEX_WORKSPACE_ROOT:-$ROOT_DIR/data/groups}"

echo "HappyCodex doctor"
echo "root: $ROOT_DIR"
echo "CODEX_HOME: $CODEX_HOME"
echo "workspace root: $HAPPYCODEX_WORKSPACE_ROOT"
echo
mkdir -p "$CODEX_HOME" "$HAPPYCODEX_WORKSPACE_ROOT" "$ROOT_DIR/data/db"

if [[ -z "$CODEX_BIN" || ! -x "$CODEX_BIN" ]]; then
  echo "codex: NOT FOUND"
  exit 1
fi

echo "codex: $CODEX_BIN"
"$CODEX_BIN" --version || true
echo

echo "codex login status:"
"$CODEX_BIN" login status || true
echo

echo "node:"
node --version
echo

echo "npm:"
"$ROOT_DIR/scripts/npm-shim.sh" --version
echo

if [[ -f "$ROOT_DIR/dist/index.js" ]]; then
  echo "backend build: ok"
else
  echo "backend build: missing dist/index.js"
fi

if [[ -d "$ROOT_DIR/web/dist" ]]; then
  echo "web build: ok"
else
  echo "web build: missing web/dist"
fi

echo
echo "unattended flags:"
echo "  CODEX_APPROVAL_MODE=${CODEX_APPROVAL_MODE:-never}"
echo "  CODEX_SANDBOX=${CODEX_SANDBOX:-danger-full-access}"
echo "  HAPPYCODEX_UNATTENDED=$HAPPYCODEX_UNATTENDED"
