<#
.SYNOPSIS
  Installs Vivamus Attendance Central Server as a persistent Windows startup service/task
  and opens the Windows Firewall LAN TCP port.

.DESCRIPTION
  Run as Administrator on the Windows Central Server host (e.g. D:\vivamus).
  1. Verifies server bundle dist-server\server.mjs (builds it if missing).
  2. Opens inbound Windows Firewall TCP rule for the configured PORT (default 3000).
  3. Registers a persistent Service (via NSSM if installed, or Windows Scheduled Task running under SYSTEM).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\install-windows-service.ps1 -AppDir "D:\vivamus" -Port 3000
#>

param(
  [string]$AppDir = "D:\vivamus",
  [int]$Port = 3000,
  [string]$ServiceName = "VivamusAttendanceServer"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $AppDir)) {
  throw "Application directory not found: $AppDir"
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw "Node.js 22+ is required in PATH."
}
$nodeExe = $nodeCmd.Source

Push-Location $AppDir
try {
  $serverBundle = Join-Path $AppDir "dist-server\server.mjs"
  $frontendDist = Join-Path $AppDir "dist\index.html"
  if (-not (Test-Path $serverBundle) -or -not (Test-Path $frontendDist)) {
    Write-Host "[1/3] Building production web and server bundles..." -ForegroundColor Cyan
    npm run build
    npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/server.mjs
  } else {
    Write-Host "[1/3] Production bundles verified." -ForegroundColor Green
  }

  Write-Host "[2/3] Configuring Windows Firewall TCP port $Port..." -ForegroundColor Cyan
  $ruleName = "Vivamus Attendance LAN ($Port)"
  $existingRule = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
  if ($existingRule) {
    Remove-NetFirewallRule -DisplayName $ruleName
  }
  New-NetFirewallRule `
    -DisplayName $ruleName `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $Port `
    -Profile Private,Domain | Out-Null

  Write-Host "[3/3] Registering auto-start Windows Service ($ServiceName)..." -ForegroundColor Cyan
  $nssmCmd = Get-Command nssm -ErrorAction SilentlyContinue
  if ($nssmCmd) {
    $existingSvc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if ($existingSvc) {
      & nssm stop $ServiceName | Out-Null
      & nssm remove $ServiceName confirm | Out-Null
    }
    New-Item -ItemType Directory -Force -Path (Join-Path $AppDir "logs") | Out-Null
    & nssm install $ServiceName $nodeExe "dist-server\server.mjs"
    & nssm set $ServiceName AppDirectory $AppDir
    & nssm set $ServiceName AppEnvironmentExtra "NODE_ENV=production"
    & nssm set $ServiceName AppStdout (Join-Path $AppDir "logs\service-stdout.log")
    & nssm set $ServiceName AppStderr (Join-Path $AppDir "logs\service-stderr.log")
    & nssm set $ServiceName Start SERVICE_AUTO_START
    & nssm start $ServiceName
    Write-Host "NSSM service '$ServiceName' installed and started." -ForegroundColor Green
  } else {
    $action = New-ScheduledTaskAction `
      -Execute "cmd.exe" `
      -Argument "/c set NODE_ENV=production && `"$nodeExe`" dist-server\server.mjs" `
      -WorkingDirectory $AppDir
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $settings = New-ScheduledTaskSettingsSet `
      -AllowStartIfOnBatteries `
      -DontStopIfGoingOnBatteries `
      -RestartCount 5 `
      -RestartInterval (New-TimeSpan -Minutes 1) `
      -ExecutionTimeLimit (New-TimeSpan -Days 3650)
    $principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest

    Register-ScheduledTask `
      -TaskName $ServiceName `
      -Action $action `
      -Trigger $trigger `
      -Settings $settings `
      -Principal $principal `
      -Force | Out-Null

    Start-ScheduledTask -TaskName $ServiceName
    Write-Host "Scheduled Task '$ServiceName' registered for boot auto-start and started." -ForegroundColor Green
  }
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "Verify server health at http://127.0.0.1:$Port/api/health (or https:// if TLS enabled)."
