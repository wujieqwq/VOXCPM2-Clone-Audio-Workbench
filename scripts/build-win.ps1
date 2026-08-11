# Voice Studio - Windows build script
# -------------------------------------------------------------
# Prerequisites (already in place on this machine):
#   - node_modules\electron\dist\electron.exe  (pulled via npmmirror)
# Usage (PowerShell):
#   cd D:\ai-space\blank\TTStemplate
#   .\scripts\build-win.ps1
# Output: release\win-unpacked\ (app .exe named via package.json productName)
# -------------------------------------------------------------
$ErrorActionPreference = "Stop"

# Resolve project root: this script lives in scripts/, so root is its parent
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root      = Split-Path -Parent $ScriptDir
if (-not (Test-Path "$Root\config.yaml")) { $Root = $ScriptDir }
Write-Host "Project root: $Root"
Set-Location $Root

# Force electron-builder to use the LOCAL electron binary (no GitHub download)
$env:ELECTRON_OVERRIDE_DIST_PATH = "$Root\node_modules\electron\dist"
$env:ELECTRON_MIRROR            = "https://registry.npmmirror.com/-/binary/electron/"
$env:ELECTRON_CACHE            = "$Root\.electron-cache"

# Clean previous unpacked output (avoid stale backend.exe / models leftover)
if (Test-Path "$Root\release\win-unpacked") {
    Write-Host "==> Cleaning previous release\win-unpacked ..."
    Remove-Item -Recurse -Force "$Root\release\win-unpacked"
}

# 0) Build frontend (only needed if src/ changed; skip if dist/ is current)
Write-Host "==> [0/3] Building frontend (npm run build) ..."
npm run build
if ($LASTEXITCODE -ne 0) { Write-Error "Frontend build failed"; exit 1 }

# 1) PyInstaller rebuild backend exe (fixes frozen static path)
Write-Host "==> [1/3] PyInstaller packaging backend ..."
.venv\Scripts\pyinstaller.exe backend\build_backend.spec --noconfirm --distpath build --workpath build\.pyiwork
if ($LASTEXITCODE -ne 0) { Write-Error "Backend packaging failed"; exit 1 }

# 2) Assemble Electron app (--dir = unpacked dir, easy to verify)
Write-Host "==> [2/3] electron-builder assembling app ..."
node_modules\.bin\electron-builder.cmd --dir
if ($LASTEXITCODE -ne 0) { Write-Error "Electron assembly failed"; exit 1 }

Write-Host ""
Write-Host "DONE. Output: release\win-unpacked\ (the app .exe, name from package.json productName)"
Write-Host "Verify: double-click the exe; backend should auto-start and the UI opens. Model library panel lets you switch versions."
