#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist-package"
PKG_NAME="HappyCodex-macos-arm64.tar.gz"

cd "$ROOT_DIR"
"$ROOT_DIR/scripts/npm-shim.sh" install
"$ROOT_DIR/scripts/npm-shim.sh" --prefix web install
"$ROOT_DIR/scripts/npm-shim.sh" run build
"$ROOT_DIR/scripts/npm-shim.sh" --prefix web run build

mkdir -p "$OUT_DIR"
tar \
  --exclude='./node_modules' \
  --exclude='./web/node_modules' \
  --exclude='./data' \
  --exclude='./.tools' \
  --exclude='./dist-package' \
  --exclude='./.git' \
  -czf "$OUT_DIR/$PKG_NAME" .

echo "$OUT_DIR/$PKG_NAME"
