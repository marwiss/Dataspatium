# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# The lock of the whole machine's browser runs (the matrix holds it too), for run-tests.ps1 and screenshot.ps1 with -Lock: dot-source it.
# Created atomically, so two runs never both take it; a lock left by a run whose process is gone is taken over.
$lockFile = Join-Path $env:TEMP "dm-matrix.lock"
$lockText = ""
function Test-Busy {
  $b = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='firefox.exe'" | Where-Object { $_.CommandLine -match 'headless' }).Count
  $c = 0
  # Through cmd, so that podman's complaint when its machine is stopped stays out of PowerShell's error stream: with the output
  # redirected (*>) Windows PowerShell made it a terminating error and the run ended before it began.
  if (Get-Command podman -ErrorAction SilentlyContinue) { $c = @(cmd /c "podman ps -q --filter label=org.testcontainers=true 2>nul" | Where-Object { $_ }).Count }
  if ($b -gt 0 -or $c -gt 0) { return "browsers=$b testcontainers=$c" }
  return ""
}
function Enter-Lock {
  $since = Get-Date; $told = $since
  while ($true) {
    if (Test-Path $lockFile) {
      $held = "$(Get-Content $lockFile -ErrorAction SilentlyContinue)"
      if ($held -match '^run-tests pid (\d+) ' -and -not (Get-Process -Id ([int]$Matches[1]) -ErrorAction SilentlyContinue)) { Remove-Item -Force $lockFile -ErrorAction SilentlyContinue }
      $busy = "lock: $held"
    } else { $busy = Test-Busy }
    if (-not $busy) {
      try {
        $fs = [System.IO.File]::Open($lockFile, 'CreateNew', 'Write', 'None')
        $script:lockText = "run-tests pid $PID $(Get-Date -Format s) $root"
        $bytes = [Text.Encoding]::UTF8.GetBytes($lockText); $fs.Write($bytes, 0, $bytes.Length); $fs.Dispose()
        return $true
      } catch { $busy = "lock taken" }
    }
    if (((Get-Date) - $since).TotalSeconds -gt $LockWaitSec) { Write-Output "===== no free machine within $LockWaitSec s ($busy)"; return $false }
    if (((Get-Date) - $told).TotalMinutes -ge 5) { Write-Output "waiting $([int]((Get-Date) - $since).TotalMinutes) min: $busy"; $told = Get-Date }
    Start-Sleep -Seconds 10
  }
}
function Exit-Lock {
  if ((Test-Path $lockFile) -and "$(Get-Content $lockFile -ErrorAction SilentlyContinue)" -eq $lockText) { Remove-Item -Force $lockFile }
}
