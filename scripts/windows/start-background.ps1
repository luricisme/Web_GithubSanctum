<#
  Starts GithubSanctum in the background at Windows sign-in (contract: specs/003-github-connection-inbox/
  contracts/background-service.md, "Sign-in start"). No window opens. Safe to run twice: a second copy
  finds the app already listening and exits. With -OpenBrowser the inbox is also opened once in the
  default browser.
  Every external command is run with an argument list. Nothing from .env is printed or logged.
#>
param([switch]$OpenBrowser)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$port = if ($env:PORT) { [int]$env:PORT } else { 3000 }
$appUrl = if ($env:SANCTUM_URL) { $env:SANCTUM_URL.TrimEnd('/') + '/' } else { "http://127.0.0.1:$port/" }

$logDir = Join-Path $env:LOCALAPPDATA 'GithubSanctum\logs'
$log = Join-Path $logDir 'background.log'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

# Rotate at 5 MB, keeping three older files.
if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
  foreach ($n in 3, 2, 1) {
    $from = if ($n -eq 1) { $log } else { "$log.$($n - 1)" }
    if (Test-Path $from) { Move-Item -Force $from "$log.$n" }
  }
}

function Write-Log([string]$message) {
  $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content -Path $log -Value "$stamp $message"
}

function Test-Port([int]$p) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $p)
    return $true
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Wait-Port([int]$p, [int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Port $p) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

# Runs a program with an argument list and logs its output; returns the exit code.
function Invoke-Tool([string]$file, [string[]]$arguments) {
  # A native command that writes to stderr (podman does, even on success) must not stop the script.
  $ErrorActionPreference = 'Continue'
  & $file @arguments 2>&1 | ForEach-Object { Write-Log ([string]$_) }
  return $LASTEXITCODE
}

function Open-Inbox {
  if (-not (Wait-Port $port 60)) {
    Write-Log "The app did not answer within 60 seconds, so the browser was not opened."
    return
  }
  Start-Process $appUrl
  Write-Log 'Opened the inbox in the default browser.'
}

try {
  Write-Log 'Start requested.'

  # 1. One copy only.
  if (Test-Port $port) {
    Write-Log "Already listening on 127.0.0.1:$port; nothing to start."
    if ($OpenBrowser) { Open-Inbox }
    exit 0
  }

  Set-Location $root

  # 2. The container machine and the database.
  Invoke-Tool 'podman' @('machine', 'start') | Out-Null   # "already running" is fine
  $code = Invoke-Tool 'podman' @('compose', 'up', '-d')
  if ($code -ne 0) { throw "podman compose up failed with exit code $code" }

  # 3. Wait for the database port named in .env (the value itself is never logged).
  $dbPort = 5432
  $envFile = Join-Path $root '.env'
  if (Test-Path $envFile) {
    $line = Get-Content $envFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
    if ($line -match '@[^:/]+:(\d+)/') { $dbPort = [int]$Matches[1] }
  }
  if (-not (Wait-Port $dbPort 90)) { throw "The database did not answer on port $dbPort within 90 seconds." }

  # 4. Build when there is no build, or the checkout moved since the last one: old code must not run on a
  #    newer schema.
  $head = (& git rev-parse HEAD 2>$null)
  $marker = Join-Path $root '.next\SANCTUM_COMMIT'
  $built = if (Test-Path $marker) { (Get-Content $marker -TotalCount 1) } else { '' }
  if (-not (Test-Path (Join-Path $root '.next\BUILD_ID')) -or $built -ne $head) {
    $code = Invoke-Tool 'npm.cmd' @('run', 'build')
    if ($code -ne 0) { throw "build failed with exit code $code" }
    Set-Content -Path $marker -Value $head
  }

  # 5. A backup, then bring the schema up to date. Without a backup nothing is migrated.
  $code = Invoke-Tool 'npm.cmd' @('run', 'db:backup')
  if ($code -ne 0) { throw "db:backup failed with exit code $code" }
  $code = Invoke-Tool 'npm.cmd' @('run', 'db:migrate')
  if ($code -ne 0) { throw "db:migrate failed with exit code $code" }

  # 6. The app, hidden, its output appended to the log.
  Start-Process -FilePath 'cmd.exe' `
    -ArgumentList @('/c', "npm.cmd run start >> `"$log`" 2>&1") `
    -WorkingDirectory $root -WindowStyle Hidden
  Write-Log 'App started.'

  # 7. The browser, only when asked.
  if ($OpenBrowser) { Open-Inbox }
  exit 0
} catch {
  Write-Log "Start failed: $($_.Exception.Message)"
  exit 1
}
