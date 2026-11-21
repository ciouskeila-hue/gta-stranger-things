#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# WSL-side driver for the re3 -> WebAssembly (WebGL2) build.
#
# Why WSL: re3 + librw + the GTA3-WASM tree assume a case-sensitive POSIX host
# (the build walks DATA/ TEXT/ etc. with slash-separated paths). Driving emcmake
# from Windows/cmd works for configure but breaks on path casing during the
# engine's own code generation. WSL gives us the POSIX host emscripten expects.
#
# Usage (inside WSL):
#   bash /mnt/c/Users/pc/gta-web/build_wasi.sh
# ---------------------------------------------------------------------------
set -uo pipefail

GTAWEB=/mnt/c/Users/pc/gta-web
ENGINE=$GTAWEB/engine
EMSDK=$GTAWEB/toolchain/emsdk
BUILD=$ENGINE/build-wasm

export EMSDK_QUIET=1
# shellcheck disable=SC1091
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1 || {
  echo "FATAL: could not source $EMSDK/emsdk_env.sh"; exit 1; }

echo "=== emcc ==="; emcc --version | head -1

mkdir -p "$BUILD"
cd "$BUILD" || exit 1

echo "=== configure (emcmake) ==="
emcmake cmake "$ENGINE" \
  -DCMAKE_BUILD_TYPE=Release \
  -G Ninja 2>&1 | tail -40
rc=${PIPESTATUS[0]}
echo "configure exit=$rc"
[ "$rc" -ne 0 ] && { echo "CONFIGURE FAILED"; exit $rc; }

echo "=== build re3_wasm ==="
cmake --build . --target re3_wasm --parallel 4 2>&1 | tail -80
rc=${PIPESTATUS[0]}
echo "build exit=$rc"

echo "=== artifacts ==="
ls -la "$BUILD/src/re3_wasm.js" "$BUILD/src/re3_wasm.wasm" 2>/dev/null
ls -la "$ENGINE/web/build/" 2>/dev/null
exit $rc
