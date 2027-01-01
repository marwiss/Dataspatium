# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
<#
.SYNOPSIS
Measures the app's start, its modes or its memory in one browser (P-3146). Meant for GitHub's machines: a commit on prov/<branch>
whose message has [perf-app] or [bench=…] (.github/workflows/tests.yml, tools/bench.py).

.DESCRIPTION
-Part start: the start profile (?profil=start) from file:// and from a web server, with a new browser profile and again with the same one,
in turn, -Rounds times. The first start with the profile that is kept is not counted.
-Part modes: each mode the first time and again (tests/perf-app.js), from file://, -Rounds times with a page of its own.
-Part memory: models, a map and a table opened, left and removed, over http, with what the browser's processes hold at each point.
-Part heap: what the page holds after a map and a large model have been removed, and by what, by heap snapshots (tools/heap_held.py; Edge only).
-Part house: the benchmarks' house of 26 MB opened, changed and approved, over http, with the browser's memory and processor time beside.
-Query <text>: more for the page's address, such as laps=0&walls=100000.
-Part trace: what holds the page in its long tasks, and then what its process holds in memory, step by step for a map and a large model
(tools/trace_layout.mjs; Edge only, P-3160 and P-3220). A trace slows the page: its times are not those of the other parts.
-Before <full hash>: the same at that commit, in turn on the same machine, with this commit's page for the measuring.
The figures are told and never judged: exit code 1 only when a page did not end or a step failed.
#>
param(
  [Parameter(Mandatory)][ValidateSet('start', 'modes', 'memory', 'heap', 'house', 'trace')][string]$Part,
  [ValidateSet('edge', 'firefox')][string]$Browser = 'edge',
  [string]$Before = '',
  [int]$Rounds = 0,
  [string]$Query = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$trees = [ordered]@{}
if ($Before) {
  $old = Join-Path (Split-Path -Parent $root) 'before'
  git -C $root fetch -q --depth 1 origin $Before
  if ($LASTEXITCODE) { exit 1 }
  git -C $root worktree add -q --detach $old $Before
  if ($LASTEXITCODE) { exit 1 }
  Copy-Item (Join-Path $root 'tests/perf-app.*'), (Join-Path $root 'tests/perf-work.js') (Join-Path $old 'tests') -Force
  $trees['before'] = $old
}
$trees['now'] = $root
$ports = @{ before = 8137; now = 8138 }
$servers = @()
if ($Part -ne 'modes') {
  foreach ($tree in $trees.Keys) { $servers += Start-Process python -ArgumentList '-m', 'http.server', $ports[$tree], '--bind', '127.0.0.1' -WorkingDirectory $trees[$tree] -WindowStyle Hidden -PassThru }
  Start-Sleep 3
}
$script:code = 0
# One page, and its lines that match, each with what was measured in front.
function Read-Page([string]$tree, [string]$word, [string]$url, [string]$match, [switch]$Keep, [int]$Seconds = 180) {
  $out = @(& (Join-Path $trees[$tree] 'tools/run-tests.ps1') -Url $url -Browsers $Browser -TimeoutSec $Seconds -SoftwareGl -KeepProfile:$Keep)
  if ($LASTEXITCODE) { $script:code = 1; $out | Select-Object -Last 25 | ForEach-Object { "$tree ${word}: $_" } }
  $out | Select-String -Pattern $match | ForEach-Object { "$tree ${word}: $($_.Line.Trim())" }
}
try {
  if ($Part -eq 'start') {
    if (-not $Rounds) { $Rounds = 7 }
    $said = 'profil (start|error|isolation|paint|bytes|group|largest|unused:|after ready|long tasks:|retry|presets)'
    foreach ($tree in $trees.Keys) {
      $ways = [ordered]@{ fil = 'index.html?'; webb = "http://127.0.0.1:$($ports[$tree])/index.html?" }
      foreach ($way in $ways.Keys) { Read-Page $tree "$way uppvärmning" "$($ways[$way])lang=sv&profil=start&profil-exit=1" 'profil error' -Keep }
    }
    foreach ($i in 1..$Rounds) {
      foreach ($tree in $trees.Keys) {
        $ways = [ordered]@{ fil = 'index.html?'; webb = "http://127.0.0.1:$($ports[$tree])/index.html?" }
        foreach ($way in $ways.Keys) {
          $what = if ($i -eq 1) { $said + '|profil (slowest|unused file|late file|long task)' } else { $said }
          Read-Page $tree "$way första $i" "$($ways[$way])lang=sv&profil=start&profil-exit=1" $what
          Read-Page $tree "$way igen $i" "$($ways[$way])lang=sv&profil=start&profil-exit=1" $said -Keep
        }
      }
    }
    foreach ($lang in 'en', 'de') { foreach ($i in 1..3) { Read-Page 'now' "fil $lang $i" "index.html?lang=$lang&profil=start&profil-exit=1" 'profil start|profil group: src/ui/i18n' } }
  }
  if ($Part -eq 'modes') {
    if (-not $Rounds) { $Rounds = 3 }
    foreach ($i in 1..$Rounds) {
      foreach ($mode in 'inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela') {
        foreach ($tree in $trees.Keys) { Read-Page $tree "$i" "tests/perf-app.html?step=modes&mode=$mode" 'perf:' }
      }
    }
  }
  if ($Part -eq 'heap') {
    foreach ($tree in $trees.Keys) {
      foreach ($what in @('parts=map&again=2', 'parts=models&walls=100000&again=2')) {
        "${tree}: $what"
        python -I tools/heap_held.py --port $ports[$tree] --query $what --snap 'tom app' 'öppen' 'borttagen'
        if ($LASTEXITCODE) { $script:code = 1 }
      }
    }
  }
  if ($Part -eq 'trace') {
    foreach ($tree in $trees.Keys) {
      foreach ($what in 'parts=map&again=2', 'parts=models&walls=100000', 'memory') {
        $query = if ($what -eq 'memory') { 'parts=models&walls=100000' } else { $what }; $told = Join-Path ([IO.Path]::GetTempPath()) 'app-trace.txt'
        $words = @('--max-old-space-size=12000', (Join-Path $root 'tools/trace_layout.mjs'), '9333'); if ($what -eq 'memory') { $words += '--memory' }
        $node = Start-Process node -ArgumentList $words -WindowStyle Hidden -RedirectStandardOutput $told -RedirectStandardError "$told.err" -PassThru
        $out = @(& (Join-Path $trees[$tree] 'tools/run-tests.ps1') -Url "http://127.0.0.1:$($ports[$tree])/tests/perf-app.html?step=memory&trace=1&$query" -Browsers edge -TimeoutSec 1500 -SoftwareGl -DebugPort 9333)
        if ($LASTEXITCODE) { $script:code = 1; $out | Select-Object -Last 25 }
        $null = $node.WaitForExit(20000); if (-not $node.HasExited) { Stop-Process -Id $node.Id -Force }
        "${tree}: $what"; $out | Select-String -Pattern 'perf:' | ForEach-Object { $_.Line.Trim() }; Get-Content $told, "$told.err" -Encoding utf8
      }
    }
  }
  if ($Part -in 'memory', 'house') {
    if (-not $Rounds) { $Rounds = 3 }
    if ($Query) { $Query = '&' + $Query }
    foreach ($i in 1..$Rounds) {
      foreach ($tree in $trees.Keys) {
        # What the browser's processes hold together, every second, to be set beside the page's own points.
        # And the processor time they have used, those that have ended too, as whole milliseconds.
        $watch = Start-Job { $used = @{}; while ($true) { $all = @(Get-Process msedge, firefox -ErrorAction SilentlyContinue); foreach ($p in $all) { if ($p.CPU) { $used[$p.Id] = [double]$p.CPU } }; "{0:HH:mm:ss} {1:0} {2:0}" -f (Get-Date).ToUniversalTime(), (($all | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB), (($used.Values | Measure-Object -Sum).Sum * 1000); Start-Sleep 1 } }
        $lines = @(Read-Page $tree "$i" "http://127.0.0.1:$($ports[$tree])/tests/perf-app.html?step=$Part$Query" 'perf:' -Seconds 1500)
        Stop-Job $watch
        $held = @{}; $cpu = @{}; $most = 0; $past = ''; $rest = $null; $busy = 0
        foreach ($row in (Receive-Job $watch)) { $at, $n, $ms = $row -split ' '; $n = [int]$n; $held[$at] = $n; $cpu[$at] = [double]$ms; $busy = [Math]::Max($busy, [double]$ms); $most = [Math]::Max($most, $n) }
        Remove-Job $watch
        foreach ($line in $lines) {
          if ($line -match 'UTC (\d\d:\d\d:\d\d)') {
            $t = [datetime]::ParseExact($Matches[1], 'HH:mm:ss', $null); $near = foreach ($s in 0, 1, -1, 2) { $k = $t.AddSeconds($s).ToString('HH:mm:ss'); if ($held.ContainsKey($k)) { $held[$k]; break } }
            # The clock's text sorts as the time does, but for a run over midnight.
            $peak = ($held.Keys | Where-Object { $_ -gt $past -and $_ -le $Matches[1] } | ForEach-Object { $held[$_] } | Measure-Object -Maximum).Maximum; $past = $Matches[1]
            $line += ", processerna $near MB, som mest sedan förra punkten $peak MB"
          }
          $line
          if ($line -match 'vilan (b\S+jar|slutar) UTC (\d\d:\d\d:\d\d)') {
            $t = [datetime]::ParseExact($Matches[2], 'HH:mm:ss', $null); $began = $Matches[1] -ne 'slutar'; $now = foreach ($s in 0, 1, -1, 2, -2) { $k = $t.AddSeconds($s).ToString('HH:mm:ss'); if ($cpu.ContainsKey($k)) { $cpu[$k]; break } }
            if ($began) { $rest = $now } elseif ($null -ne $rest -and $null -ne $now) { "$tree ${i}: perf: huset: processortid $([Math]::Round($rest)) ms till vilan, $([Math]::Round($now - $rest)) ms i vilan" }
          }
        }
        "$tree ${i}: perf: processerna som mest $most MB"
      }
    }
  }
} finally { foreach ($p in $servers) { Stop-Process -Id $p.Id -Force -Confirm:$false -ErrorAction SilentlyContinue } }
exit $script:code
