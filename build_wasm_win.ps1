# ---------------------------------------------------------------------------
# Windows driver for the re3 -> WebAssembly (WebGL2) build.
# Puts the portable emsdk / cmake / ninja toolchain on PATH, then runs
# emcmake configure + build of the re3_wasm target.
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'Continue'

$Root    = 'C:\Users\pc\gta-web'
$Engine  = "$Root\engine"
$Emsdk   = "$Root\toolchain\emsdk"
$CMakeB  = "$Root\toolchain\cmake-3.31.6-windows-x86_64\bin"
$NinjaB  = "$Root\toolchain\bin"
$Build   = "$Engine\build-wasm"

$env:PATH = "$Emsdk;$Emsdk\upstream\emscripten;$Emsdk\python\3.13.3_64bit;$Emsdk\node\24.19.0_64bit;$CMakeB;$NinjaB;$env:PATH"
$env:EMSDK = "$Emsdk"
$env:EM_CONFIG = "$Emsdk\.emscripten"
$env:EMSDK_NODE = "$Emsdk\node\24.19.0_64bit\node.exe"
$env:EMSDK_PYTHON = "$Emsdk\python\3.13.3_64bit\python.exe"

Write-Output "=== emcc ==="
& emcc --version 2>&1 | Select-Object -First 1
Write-Output "=== cmake ==="
& cmake --version 2>&1 | Select-Object -First 1
Write-Output "=== ninja ==="
& ninja --version 2>&1

New-Item -ItemType Directory -Force $Build | Out-Null
Push-Location $Build

Write-Output "=== configure (emcmake) ==="
& emcmake cmake $Engine -DCMAKE_BUILD_TYPE=Release -G Ninja 2>&1 | Select-Object -Last 40
Write-Output "configure exit=$LASTEXITCODE"

if ($LASTEXITCODE -eq 0) {
    Write-Output "=== build re3_wasm ==="
    & cmake --build . --target re3_wasm --parallel 4 2>&1 | Select-Object -Last 80
    Write-Output "build exit=$LASTEXITCODE"
}

Write-Output "=== artifacts ==="
Get-ChildItem "$Build\src\re3_wasm.js","$Build\src\re3_wasm.wasm" -ErrorAction SilentlyContinue |
    Select-Object FullName,Length | Format-Table -AutoSize
Get-ChildItem "$Engine\web\build" -ErrorAction SilentlyContinue |
    Select-Object Name,Length | Format-Table -AutoSize

Pop-Location