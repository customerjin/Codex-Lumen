#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE_ID="com.happycodex.server"
PLIST="$HOME/Library/LaunchAgents/$SERVICE_ID.plist"
WEB_PORT="${WEB_PORT:-3000}"
CODEX_BIN="${CODEX_BIN:-/Applications/Codex.app/Contents/Resources/codex}"
if [[ ! -x "$CODEX_BIN" ]]; then
  CODEX_BIN="$(command -v codex || true)"
fi

if [[ -z "$CODEX_BIN" || ! -x "$CODEX_BIN" ]]; then
  echo "Codex CLI not found. Install Codex.app first or set CODEX_BIN."
  exit 1
fi

NPM_SHIM="$ROOT_DIR/scripts/npm-shim.sh"

export HAPPYCODEX_AGENT_PROVIDER="${HAPPYCODEX_AGENT_PROVIDER:-codex}"
export HAPPYCODEX_UNATTENDED="${HAPPYCODEX_UNATTENDED:-true}"
export CODEX_HOME="${CODEX_HOME:-$ROOT_DIR/data/codex-home/owner}"
export HAPPYCODEX_WORKSPACE_ROOT="${HAPPYCODEX_WORKSPACE_ROOT:-$HOME/HappyCodex/workspaces}"

mkdir -p "$CODEX_HOME" "$HAPPYCODEX_WORKSPACE_ROOT" "$ROOT_DIR/data/logs" "$HOME/Library/LaunchAgents"

if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  "$NPM_SHIM" --prefix "$ROOT_DIR" install
fi
if [[ ! -d "$ROOT_DIR/web/node_modules" ]]; then
  "$NPM_SHIM" --prefix "$ROOT_DIR/web" install
fi

"$NPM_SHIM" --prefix "$ROOT_DIR" run build
"$NPM_SHIM" --prefix "$ROOT_DIR/web" run build

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$SERVICE_ID</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>WorkingDirectory</key>
  <string>$ROOT_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>ASSISTANT_NAME</key>
    <string>HappyCodex</string>
    <key>CODEX_BIN</key>
    <string>$CODEX_BIN</string>
    <key>CODEX_HOME</key>
    <string>$CODEX_HOME</string>
    <key>HAPPYCODEX_WORKSPACE_ROOT</key>
    <string>$HAPPYCODEX_WORKSPACE_ROOT</string>
    <key>HAPPYCODEX_AGENT_PROVIDER</key>
    <string>codex</string>
    <key>HAPPYCODEX_UNATTENDED</key>
    <string>true</string>
    <key>CODEX_APPROVAL_MODE</key>
    <string>never</string>
    <key>CODEX_SANDBOX</key>
    <string>danger-full-access</string>
    <key>WEB_PORT</key>
    <string>$WEB_PORT</string>
  </dict>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string>
    <string>-dimsu</string>
    <string>$NPM_SHIM</string>
    <string>start</string>
  </array>
  <key>StandardOutPath</key>
  <string>$ROOT_DIR/data/logs/launchd.out.log</string>
  <key>StandardErrorPath</key>
  <string>$ROOT_DIR/data/logs/launchd.err.log</string>
</dict>
</plist>
PLIST

launchctl unload "$PLIST" >/dev/null 2>&1 || true
launchctl load "$PLIST"

echo "HappyCodex installed."
echo "URL: http://localhost:$WEB_PORT"
echo "LaunchAgent: $PLIST"
echo
echo "Run Codex login for the dedicated host profile if needed:"
echo "  CODEX_HOME=\"$CODEX_HOME\" \"$CODEX_BIN\" login --device-auth"
