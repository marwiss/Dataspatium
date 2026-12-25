# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
<#
.SYNOPSIS
Takes a screenshot of a Dataspatium page with headless Edge/Chrome after the app has had time to initialise.

.DESCRIPTION
Chromium's own --screenshot flag fires right after the load event, before IndexedDB and other asynchronous
initialisation finish. This script instead starts the browser with the DevTools protocol enabled, waits a real
number of milliseconds and then asks for Page.captureScreenshot. Optionally emulates light or dark colour scheme.

Each run has its own profile folder and its own port, and stops only its own browser. -Lock waits for the machine as run-tests.ps1 does.
-Steps takes many pictures in one run: a JSON file with a list of steps, each an object with one of
  {"wait": ms}, {"size": [width, height]}, {"theme": "light"}, {"eval": "js"}, {"evalFile": "path"},
  {"until": "js", "timeout": seconds}, {"click": "css selector"} (a real pointer press),
  {"press": "js that gives [[x, y], ...]"} (a press, or a drag through the points), {"key": "text to type"},
  {"shot": "name.png"} (in the folder -Out).
A step that fails is written out and the next one runs.

.EXAMPLE
powershell -File tools/screenshot.ps1 -Lock -Url "index.html" -Steps steps.json -Out shots
powershell -File tools/screenshot.ps1 -Url "index.html#/inhamta" -Out shots/inhamta.png -Theme light
#>
param(
  [Parameter(Mandatory = $true)][string]$Url,
  [Parameter(Mandatory = $true)][string]$Out,
  [int]$WaitMs = 4000,
  [int]$Width = 1440,
  [int]$Height = 900,
  [ValidateSet("", "light", "dark")][string]$Theme = "",
  [string]$Eval = "",
  [string]$EvalFile = "",
  [int]$WaitAfterEvalMs = 1500,
  [int]$Port = 0,
  [string]$Steps = "",
  [switch]$Lock,
  [int]$LockWaitSec = 7200
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

function Resolve-PageUrl([string]$u) {
  if ($u -match '^[a-z]+://') { return $u }
  $hash = ""
  if ($u.Contains('#')) { $hashParts = $u.Split('#', 2); $u = $hashParts[0]; $hash = "#" + $hashParts[1] }
  $parts = $u.Split('?', 2)
  $abs = (Resolve-Path (Join-Path $root $parts[0])).Path -replace '\\', '/'
  $result = "file:///" + $abs
  if ($parts.Length -gt 1) { $result += "?" + $parts[1] }
  return $result + $hash
}

$exe = @("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "C:\Program Files\Microsoft\Edge\Application\msedge.exe", "C:\Program Files\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $exe) { Write-Error "No Chromium browser found"; exit 2 }
$pageUrl = Resolve-PageUrl $Url
$profileDir = Join-Path $env:TEMP ("dataspatium-shot-" + [guid]::NewGuid().ToString("N"))
if (-not $Port) { $free = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0); $free.Start(); $Port = $free.LocalEndpoint.Port; $free.Stop() }
$outPath = if ([IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path (Get-Location) $Out }
New-Item -ItemType Directory -Force $(if ($Steps) { $outPath } else { Split-Path -Parent $outPath }) | Out-Null

. (Join-Path $PSScriptRoot "machine-lock.ps1")
if ($Lock -and -not (Enter-Lock)) { exit 2 }
$proc = $null
try {
# As a guest: a new profile of Edge signs in to the Windows account by itself, starts to sync and shows a page about it.
$proc = Start-Process -FilePath $exe -ArgumentList @('--headless', '--guest', '--disable-sync', '--disable-features=msImplicitSignin', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', "--window-size=$Width,$Height", "--remote-debugging-port=$Port", "--user-data-dir=$profileDir", $pageUrl) -PassThru
  $targets = $null
  for ($i = 0; $i -lt 50 -and -not $targets; $i++) {
    Start-Sleep -Milliseconds 200
    try { $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json" -TimeoutSec 2 } catch { $targets = $null }
  }
  if (-not $targets) { throw "DevTools endpoint did not answer on port $Port" }
  # Only the page asked for: never the browser's own, where a press could change the user's settings.
  $page = $targets | Where-Object { $_.type -eq 'page' -and $_.url -notmatch '^(edge|chrome|about|devtools):' } | Select-Object -First 1
  if (-not $page) { throw ("the page did not open: " + (($targets | ForEach-Object { $_.url }) -join ', ')) }
  Start-Sleep -Milliseconds $WaitMs

  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
  $seq = 0
  function Send-Cdp([string]$method, $params) {
    $script:seq++
    $msg = @{ id = $script:seq; method = $method; params = $params } | ConvertTo-Json -Compress -Depth 8
    $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
    $ws.SendAsync([ArraySegment[byte]]::new($bytes), [Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).Wait()
    $wanted = $script:seq
    $buffer = New-Object byte[] 1048576
    while ($true) {
      $ms = New-Object IO.MemoryStream
      do {
        $segment = [ArraySegment[byte]]::new($buffer)
        $result = $ws.ReceiveAsync($segment, [Threading.CancellationToken]::None).Result
        $ms.Write($buffer, 0, $result.Count)
      } while (-not $result.EndOfMessage)
      $text = [Text.Encoding]::UTF8.GetString($ms.ToArray())
      $obj = $text | ConvertFrom-Json
      if ($obj.id -eq $wanted) { return $obj }
    }
  }
  function Set-Theme([string]$name) { Send-Cdp 'Emulation.setEmulatedMedia' @{ features = @(@{ name = 'prefers-color-scheme'; value = $name }) } | Out-Null; Start-Sleep -Milliseconds 300 }
  function Invoke-Js([string]$js) {
    $r = Send-Cdp 'Runtime.evaluate' @{ expression = $js; awaitPromise = $true; returnByValue = $true }
    if ($r.result.exceptionDetails) { throw ("Eval failed: " + ($r.result.exceptionDetails | ConvertTo-Json -Compress -Depth 6)) }
    return $r.result.result.value
  }
  function Save-Shot([string]$to) {
    $shot = Send-Cdp 'Page.captureScreenshot' @{ format = 'png' }
    [IO.File]::WriteAllBytes($to, [Convert]::FromBase64String($shot.result.data))
    Write-Output "saved $to ($((Get-Item $to).Length) bytes)"
  }
  # A real press at the first point, moved through the others and let go at the last.
  function Send-Press($points) {
    $mouse = { param($type, $p, $down) Send-Cdp 'Input.dispatchMouseEvent' @{ type = $type; x = $p[0]; y = $p[1]; button = $(if ($type -eq 'mouseMoved' -and -not $down) { 'none' } else { 'left' }); buttons = $down; clickCount = $(if ($type -eq 'mouseMoved') { 0 } else { 1 }) } | Out-Null }
    & $mouse 'mouseMoved' $points[0] 0
    & $mouse 'mousePressed' $points[0] 1
    for ($i = 1; $i -lt $points.Count; $i++) { & $mouse 'mouseMoved' $points[$i] 1; Start-Sleep -Milliseconds 60 }
    & $mouse 'mouseReleased' $points[$points.Count - 1] 0
    Start-Sleep -Milliseconds 250
  }
  function Invoke-Step($s) {
    if ($s.wait) { Start-Sleep -Milliseconds $s.wait }
    if ($s.size) { Send-Cdp 'Emulation.setDeviceMetricsOverride' @{ width = $s.size[0]; height = $s.size[1]; deviceScaleFactor = 1; mobile = $false } | Out-Null; Start-Sleep -Milliseconds 400 }
    if ($s.theme) { Set-Theme $s.theme }
    if ($s.evalFile) { $s | Add-Member -Force eval (Get-Content -Raw -Encoding UTF8 $s.evalFile) }
    if ($s.eval) { $v = Invoke-Js $s.eval; if ($null -ne $v) { Write-Output ("eval: " + ($v | ConvertTo-Json -Compress -Depth 8)) } }
    if ($s.until) {
      $end = (Get-Date).AddSeconds($(if ($s.timeout) { $s.timeout } else { 60 }))
      while ((Invoke-Js "!!($($s.until))") -ne $true) { if ((Get-Date) -gt $end) { throw "never true: $($s.until)" }; Start-Sleep -Milliseconds 150 }
    }
    if ($s.click) {
      $sel = $s.click | ConvertTo-Json
      $at = Invoke-Js "(() => { const e = document.querySelector($sel); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()"
      if (-not $at) { throw "nothing to click: $($s.click)" }
      Send-Press (,$at)
    }
    if ($s.press) {
      $at = @(Invoke-Js $s.press)
      if ($at.Count -lt 1 -or $null -eq $at[0]) { throw "no point: $($s.press)" }
      Send-Press $at
    }
    if ($s.key) { Send-Cdp 'Input.insertText' @{ text = $s.key } | Out-Null }
    if ($s.shot) { Save-Shot (Join-Path $outPath $s.shot) }
  }
  if ($Theme) { Set-Theme $Theme }
  if ($EvalFile) { $Eval = Get-Content -Raw -Encoding UTF8 $EvalFile }
  if ($Eval) {
    # Run a JavaScript expression in the page (for example to click a button) before capturing.
    $evalResult = Send-Cdp 'Runtime.evaluate' @{ expression = $Eval; awaitPromise = $true; returnByValue = $true }
    if ($evalResult.result.exceptionDetails) { Write-Warning ("Eval failed: " + ($evalResult.result.exceptionDetails | ConvertTo-Json -Compress)) }
    elseif ($null -ne $evalResult.result.result.value) { Write-Output ("eval: " + ($evalResult.result.result.value | ConvertTo-Json -Compress -Depth 6)) }
    Start-Sleep -Milliseconds $WaitAfterEvalMs
  }
  if ($Steps) {
    # Assigned first: Windows PowerShell hands a JSON list on as one object.
    $list = Get-Content -Raw -Encoding UTF8 $Steps | ConvertFrom-Json
    foreach ($step in $list) { try { Invoke-Step $step } catch { Write-Output ("step failed: " + ($_.Exception.Message -replace '\s+', ' ')) } }
  } else { Save-Shot $outPath }
  $ws.Dispose()
} finally {
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -Confirm:$false }
  # The browser's own children only: the folder's name is this run's alone.
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*$profileDir*" } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -Confirm:$false -ErrorAction Stop } catch {} }
  for ($i = 0; $i -lt 20 -and (Test-Path $profileDir); $i++) { Start-Sleep -Milliseconds 300; Remove-Item -Recurse -Force $profileDir -ErrorAction SilentlyContinue }
  if ($Lock) { Exit-Lock }
}
