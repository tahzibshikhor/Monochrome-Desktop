#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
echo "==> Monochrome Desktop 0.2.31 — Apple Silicon (arm64) Builder"
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "ERROR: Run this script on macOS (Apple Silicon)."
  exit 1
fi
for cmd in curl tar cargo node npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing: $cmd"
    exit 1
  fi
done
WORK="$ROOT/.build-src"
rm -rf "$WORK"
mkdir -p "$WORK"
curl -fsSL "https://github.com/monochrome-music/mobile/archive/refs/tags/v0.2.18.tar.gz" | tar -xz -C "$WORK"
CORE_DIR="$(find "$WORK" -maxdepth 2 -type d -name core | head -n 1)"
cp "$ROOT/rust-bridge/lib.rs" "$CORE_DIR/src/lib.rs"
mkdir -p "$CORE_DIR/src/bin"
cp "$ROOT/rust-bridge/mono-desktop-bridge.rs" "$CORE_DIR/src/bin/mono-desktop-bridge.rs"
rustup target add aarch64-apple-darwin >/dev/null 2>&1 || true
(cd "$CORE_DIR" && cargo build --release --bin mono-desktop-bridge --target aarch64-apple-darwin)
mkdir -p "$ROOT/desktop/bin"
cp "$CORE_DIR/target/aarch64-apple-darwin/release/mono-desktop-bridge" "$ROOT/desktop/bin/mono-desktop-bridge"
chmod +x "$ROOT/desktop/bin/mono-desktop-bridge"
(cd "$ROOT/desktop" && npm install && npm run build:mac)
echo "DONE! Output files in: $ROOT/desktop/dist/"
ls -lh "$ROOT/desktop/dist/"
