<#
.SYNOPSIS
  Build Vivamus Attendance Windows x64 Installer (.exe) and Portable (.exe)
  Requires Node.js >= 22.14.0 on Windows 10 or Windows 11.
#>

$ErrorActionPreference = "Stop"

# Route temporary build/cache directories onto project drive (e.g. D:\) to prevent C: disk exhaustion
$projectRoot = (Get-Location).Path
$driveRoot = [System.IO.Path]::GetPathRoot($projectRoot)
if ($driveRoot -and $driveRoot.TrimEnd('\').ToUpper() -ne "C:") {
  $buildTmp = Join-Path $driveRoot "vivamus-build-tmp"
  $electronCache = Join-Path $driveRoot "vivamus-electron-cache"
  New-Item -ItemType Directory -Force -Path $buildTmp, $electronCache | Out-Null
  $env:TEMP = $buildTmp
  $env:TMP = $buildTmp
  $env:ELECTRON_CACHE = $electronCache
  $env:ELECTRON_BUILDER_CACHE = $electronCache
  Write-Host "==> Using $buildTmp for TEMP/TMP and $electronCache for Electron cache" -ForegroundColor Gray
}

function Invoke-Step {
  param(
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][scriptblock]$Action
  )
  Write-Host "==> $Label..." -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) {
    throw "Step failed ($Label) with exit code $LASTEXITCODE"
  }
}

Write-Host "==> Checking Node.js version..." -ForegroundColor Cyan
$nodeVer = (node -v).TrimStart('v')
$parts = $nodeVer.Split('.')
$major = [int]$parts[0]
$minor = [int]$parts[1]
if ($major -lt 22 -or ($major -eq 22 -and $minor -lt 14)) {
  throw "Node.js 22.14+ is required for built-in SQLite standalone mode. Current: v$nodeVer"
}
Write-Host "    Using Node.js v$nodeVer" -ForegroundColor Gray

Invoke-Step "Installing project dependencies" {
  npm install --no-audit --no-fund
}

Invoke-Step "Installing Electron 38 & electron-builder 26 tooling" {
  npm install --no-save --no-audit --no-fund electron@38.8.6 electron-builder@26.18.0
}

$electronPkgPath = Join-Path (Get-Location) "node_modules\electron\package.json"
if (-not (Test-Path $electronPkgPath)) {
  throw "Electron package.json not found at $electronPkgPath"
}
$electronVersion = (Get-Content $electronPkgPath -Raw | ConvertFrom-Json).version
Write-Host "    Bundling with Electron v$electronVersion" -ForegroundColor Gray

Write-Host "==> Cleaning previous build outputs..." -ForegroundColor Cyan
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue dist, electron-dist, release
New-Item -ItemType Directory -Force -Path electron-dist | Out-Null

Invoke-Step "Building Vite frontend bundle (dist/)" {
  npm run build
}

Invoke-Step "Bundling Express + SQLite standalone server (electron-dist/server.mjs)" {
  npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=electron-dist/server.mjs
}

Invoke-Step "Bundling Electron main process (electron-dist/main.mjs)" {
  npx esbuild electron/main.ts --bundle --platform=node --format=esm --packages=external --outfile=electron-dist/main.mjs
}

Invoke-Step "Bundling Electron preload bridge (electron-dist/preload.cjs)" {
  npx esbuild electron/preload.ts --bundle --platform=node --format=cjs --packages=external --outfile=electron-dist/preload.cjs
}

Invoke-Step "Packaging Windows x64 NSIS Installer & Portable EXE" {
  npx electron-builder --win --x64 --config electron-builder.yml "-c.electronVersion=$electronVersion"
}

$expectedArtifacts = @(
  "release\Vivamus-Attendance-Setup-1.0.0-x64.exe",
  "release\Vivamus-Attendance-Portable-1.0.0-x64.exe"
)

foreach ($artifact in $expectedArtifacts) {
  if (-not (Test-Path $artifact)) {
    throw "Expected Windows executable was not generated: $artifact"
  }
}

Write-Host ""
Write-Host "Build completed successfully! Output files:" -ForegroundColor Green
Get-ChildItem -Path release -Filter "*.exe" | ForEach-Object {
  Write-Host (" - " + $_.FullName + " (" + [math]::Round($_.Length / 1MB, 2) + " MB)")
}
