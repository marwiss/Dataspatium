<#
Dataspatium database bridge for Windows (PowerShell 5.1 or later). SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0

A small local HTTP service that Dataspatium opens from Inhämta -> "Databas via bryggan". It lists the ODBC data
sources on this computer, the tables and columns of a database, and runs queries through ODBC, OLE DB or
SqlClient, so that Access, Excel, SQL Server and every ODBC source reachable from this computer can be imported
into the app. Nothing is installed and nothing leaves the computer: the service listens on 127.0.0.1 only,
requires the token printed at start, answers CORS only for the app's origins (a page opened from a folder sends
Origin "null") and is read-only unless -AllowWrite is given; even then every write needs the user's approval in
the app (the request carries approved: true). Close the window, press Ctrl+C or POST /stop to stop it.

As a go-between (POST /fetch) it fetches an https address for the app when the service does not let the browser read its
answer (no CORS), but only from the hosts named with -AllowHosts; the page can never add one. It refuses addresses on this
computer or the local network, sends only a few headers (no cookies), follows at most three redirects to allowed hosts and
stops at -MaxFetchMb.

Usage:
  powershell -ExecutionPolicy Bypass -File tools\db-bridge.ps1
  powershell -ExecutionPolicy Bypass -File tools\db-bridge.ps1 -Port 8731 -AllowWrite
Parameters: -Port (0 = random), -Token (default random), -AllowWrite, -MaxRows (default 100000),
  -AllowOrigins (default "null" and https://marwiss.github.io; http://localhost and http://127.0.0.1 are always allowed),
  -AllowHosts (the hosts /fetch may reach, none by default), -MaxFetchMb (default 50).

Protocol (JSON): GET / (info), GET /sources (DSNs, ODBC drivers, OLE DB providers), POST /tables {source},
  POST /columns {source, table}, POST /rows {source, table, limit}, POST /query {source, sql, limit, approved},
  GET /log, GET or POST /stop, POST /fetch {url, method, headers, body (base64)} -> {status, statusText, headers, body}.
  With -AllowCommands: POST /commands {name, args} -> {id, state} from a program on this computer, GET /commands/<id> its state
  and answer, GET /commands/catalog the app's commands; the app registers them (POST /commands/catalog {commands}), picks
  commands up (GET /commands/next) and answers (POST /commands/<id>/result {ok, result, error}). POST /commands/<id>/cancel takes a queued command out of
  the queue and marks a running one cancelling, which the app stops at its next check. One thread: a poll answers at once.
  A source is {kind: access|excel|sqlserver|dsn|odbc|oledb, ...} with path, password,
  server, database, user, dsn or connectionString depending on the kind, or {kind: mysql|mariadb|postgres, host, port, database,
  user, password} with tls (mysql, mariadb) or sslmode (postgres). This bridge reaches those through an installed ODBC driver
  (MySQL Connector/ODBC, MariaDB Connector/ODBC, psqlODBC); the Python bridge connects itself with PyMySQL and pg8000. GET / tells
  which drivers it found (drivers: {kind: {name, ok, version, via, package}}). A password is never logged, and an error that
  repeats it is answered without it. MongoDB (kind mongodb) needs the Python bridge with PyMongo; this bridge says so in
  drivers (needs: python) and when a MongoDB source is opened.
  With -AllowEdit (as --allow-edit in the Python bridge): POST /edit {app: freecad|bonsai|qgis, name, bytes (base64), styles
  (qgis only: [{layer, qml}])} writes the model or GeoPackage into the bridge's own work folder under a cleaned name and starts
  FreeCAD (the BIM workbench, NativeIFC), Blender with Bonsai or QGIS (with OGR_SQLITE_JOURNAL=DELETE and a startup script that
  adds every layer) with it, without a shell; GET /edit/<id> -> {id, app, name, path, state: open|closed, closedBy, saves,
  mtime, size}, GET /edit/<id>/file -> {name, saves, mtime, size, wal, bytes (base64)}, POST /edit/<id>/close. Only these three
  programs, found in their usual places or given with -FreeCAD, -Blender and -QGIS; the page never names a program, a command
  or a path. Without the switch these answer 403.
#>
param(
  [int]$Port = 0,
  [string]$Token = "",
  [switch]$AllowWrite,
  [string[]]$AllowOrigins = @("null", "https://marwiss.github.io"),
  [int]$MaxRows = 100000,
  [string[]]$AllowHosts = @(),
  [int]$MaxFetchMb = 50,
  [switch]$AllowCommands,
  [switch]$AllowEdit,
  [string]$FreeCAD = "",
  [string]$Blender = "",
  [string]$QGIS = ""
)
$ErrorActionPreference = "Stop"
$Version = "2.10.0"
# MySQL, MariaDB and PostgreSQL go through the ODBC driver installed for this process's bitness, when there is one.
$OdbcNames = @()
try { $OdbcNames = @(Get-OdbcDriver -Platform $(if ([Environment]::Is64BitProcess) { "64-bit" } else { "32-bit" }) | ForEach-Object { [string]$_.Name }) } catch { }
function Find-Driver([string[]]$patterns) {
  foreach ($p in $patterns) { $hit = @($OdbcNames | Where-Object { $_ -match $p } | Sort-Object -Descending); if ($hit.Count -gt 0) { return $hit[0] } }
  return $null
}
$OdbcFor = @{
  mysql = Find-Driver @('^MySQL ODBC .*Unicode', '^MySQL ODBC', '^MariaDB ODBC')
  mariadb = Find-Driver @('^MariaDB ODBC', '^MySQL ODBC .*Unicode', '^MySQL ODBC')
  postgres = Find-Driver @('^PostgreSQL Unicode', '^PostgreSQL')
}
$DriverInfo = @{}
foreach ($k in @("mysql", "mariadb", "postgres")) {
  $name = @{ mysql = "MySQL Connector/ODBC"; mariadb = "MariaDB Connector/ODBC"; postgres = "psqlODBC" }[$k]
  $DriverInfo[$k] = @{ name = $name; ok = [bool]$OdbcFor[$k]; version = $(if ($OdbcFor[$k]) { $OdbcFor[$k] } else { "" }); via = "odbc"; package = $(if ($k -eq "postgres") { "pg8000" } else { "pymysql" }) }
}
# MongoDB has no ODBC driver to lean on: only the Python bridge reaches it, with PyMongo, and the form says so.
$DriverInfo["mongodb"] = @{ name = "PyMongo"; ok = $false; version = ""; via = "python"; package = "pymongo"; needs = "python" }
$Kinds = @("access", "excel", "sqlserver", "dsn", "odbc", "oledb") + @(@("mysql", "mariadb", "postgres") | Where-Object { $OdbcFor[$_] })
if ($Port -eq 0) { $Port = Get-Random -Minimum 49152 -Maximum 65535 }
if ($Token -eq "") {
  $bytes = New-Object byte[] 18
  (New-Object System.Security.Cryptography.RNGCryptoServiceProvider).GetBytes($bytes)
  $Token = [Convert]::ToBase64String($bytes).Replace("+", "-").Replace("/", "_").TrimEnd("=")
}
$listener = New-Object System.Net.HttpListener
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)
try { $listener.Start() } catch { Write-Output ("Kunde inte lyssna på " + $prefix + " (" + $_.Exception.Message + "). Prova en annan port med -Port."); exit 1 }
Write-Output ("Dataspatium-databasbrygga " + $Version + " lyssnar på " + $prefix)
Write-Output ("Token: " + $Token)
Write-Output "Klistra in adressen och token i appen under Inhämta -> Databas via bryggan. Stäng fönstret för att stoppa."
if ($AllowHosts.Count -gt 0) { Write-Output ("Hämtar via bryggan från: " + ($AllowHosts -join ", ")) }
if ($AllowWrite) { Write-Output "Skrivning TILLÅTEN (-AllowWrite); varje skrivning kräver ändå godkännande i appen." } else { Write-Output "Skrivskyddad: bara SELECT." }
if ($AllowCommands) { Write-Output "Kommandon TILLÅTNA (-AllowCommands): program på datorn kan köra appens kommandon när Styrning utifrån är på i appen." }

# ---- a model opened in FreeCAD or Blender with Bonsai, a GeoPackage in QGIS (-AllowEdit) ----
# The app names one of the three ("freecad", "bonsai" or "qgis"), never a program, a command or a path. QGIS is its
# qgis-bin.exe (qgis-ltr-bin.exe), which reads its own .env beside it, never a qgis*.bat launcher (that would run in cmd.exe).
function Get-NaturalKey([string]$s) { return [regex]::Replace($s.ToLowerInvariant(), '\d+', { param($m) $m.Value.PadLeft(10, '0') }) }
# Whether the Blender at a path has Bonsai among its extensions or add-ons, by its version's user folder; a newer Blender may not.
function Test-Bonsai([string]$exe) {
  $m = [regex]::Match((Split-Path -Parent $exe), '(\d+\.\d+)'); if (-not $m.Success) { return $false }
  $root = Join-Path ([Environment]::GetFolderPath('ApplicationData')) ('Blender Foundation\Blender\' + $m.Groups[1].Value)
  return [bool](@(Get-ChildItem -Path (Join-Path $root 'extensions\*\bonsai') -Directory -ErrorAction SilentlyContinue).Count -or (Test-Path -LiteralPath (Join-Path $root 'scripts\addons\bonsai')))
}
function Find-Program([string]$given, [string[]]$places, [string[]]$commands, [switch]$Bonsai) {
  if ($given) {
    $given = $given -replace '(?i)\.(bat|cmd)$', '-bin.exe'
    if (Test-Path -LiteralPath $given -PathType Leaf) { return (Resolve-Path -LiteralPath $given).Path }; return $null
  }
  foreach ($p in $places) {
    $hit = @(Get-ChildItem -Path $p -ErrorAction SilentlyContinue | Sort-Object { Get-NaturalKey $_.FullName } -Descending)
    if ($Bonsai -and $hit.Count -gt 1) { $with = @($hit | Where-Object { Test-Bonsai $_.FullName }); if ($with.Count -gt 0) { $hit = $with } }
    if ($hit.Count -gt 0) { return $hit[0].FullName }
  }
  foreach ($c in $commands) { $cmd = @(Get-Command $c -CommandType Application -ErrorAction SilentlyContinue | Where-Object { $_.Path -notmatch '(?i)\.(bat|cmd)$' }); if ($cmd.Count -gt 0) { return $cmd[0].Path } }
  return $null
}
$EditApps = @{
  freecad = @{ label = "FreeCAD"; flag = "-FreeCAD"; ext = ".ifc"; path = $null }
  bonsai = @{ label = "Blender"; flag = "-Blender"; ext = ".ifc"; path = $null }
  qgis = @{ label = "QGIS"; flag = "-QGIS"; ext = ".gpkg"; path = $null }
}
$Edits = @{ Root = $null; Items = @{}; Seq = 0 }
if ($AllowEdit) {
  $pf = [Environment]::GetFolderPath("ProgramFiles"); $la = [Environment]::GetFolderPath("LocalApplicationData")
  $EditApps.freecad.path = Find-Program $FreeCAD @((Join-Path $pf "FreeCAD*\bin\FreeCAD.exe"), (Join-Path $la "Programs\FreeCAD*\bin\FreeCAD.exe")) @("FreeCAD.exe", "freecad")
  $EditApps.bonsai.path = Find-Program $Blender @((Join-Path $pf "Blender Foundation\Blender*\blender.exe")) @("blender.exe", "blender") -Bonsai
  $EditApps.qgis.path = Find-Program $QGIS @((Join-Path $pf "QGIS*\bin\qgis*-bin.exe"), "C:\OSGeo4W\bin\qgis*-bin.exe") @("qgis-bin.exe", "qgis.exe")
  $Edits.Root = Join-Path ([IO.Path]::GetTempPath()) ("dataspatium-edit-" + [Guid]::NewGuid().ToString("N").Substring(0, 10))
  [void](New-Item -ItemType Directory -Path $Edits.Root)
  $Edits.Root = (Resolve-Path -LiteralPath $Edits.Root).Path
  $found = @("freecad", "bonsai", "qgis" | ForEach-Object { $a = $EditApps[$_]; $a.label + ": " + $(if ($a.path) { $a.path } else { "hittades inte (" + $a.flag + ")" }) }) -join ", "
  Write-Output ("Redigering TILLÅTEN (-AllowEdit): appen kan öppna en modell i FreeCAD eller Blender med Bonsai, och en plan eller kartlager i QGIS. " + $found)
  Write-Output ("Arbetsmapp: " + $Edits.Root)
}
$FreeCadMacro = @'
# Dataspatium: opens the model with the BIM workbench (NativeIFC) of FreeCAD 1.x.
import os
import subprocess
import sys
import FreeCAD
import FreeCADGui
PATH = {0}
# Packages FreeCAD's own IfcOpenShell may lack (FreeCAD 1.0.1: typing_extensions), which the macro offers to install.
MISSING_OK = ("typing_extensions",)
try:
    FreeCADGui.activateWorkbench("BIMWorkbench")
except Exception as err:
    FreeCAD.Console.PrintWarning("Dataspatium: BIM-bänken startade inte: " + str(err) + "\n")


def dm_open():
    from nativeifc import ifc_import
    ifc_import.open(PATH)


def dm_forget():
    for name in [n for n in list(sys.modules) if n in ("ifcopenshell", "nativeifc") or n.startswith(("ifcopenshell.", "nativeifc."))]:
        del sys.modules[name]


def dm_install(package):
    # With FreeCAD's own Python and pip, into the folder its Addon Manager uses; no shell.
    import addonmanager_utilities as utils
    import freecad.utils
    target = os.path.normpath(utils.get_pip_target_directory())
    os.makedirs(target, exist_ok=True)
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    run = subprocess.run([freecad.utils.get_python_exe(), "-m", "pip", "install", "--disable-pip-version-check", "--target", target, package],
                         capture_output=True, text=True, timeout=600, creationflags=flags)
    if run.returncode != 0:
        raise RuntimeError((run.stderr or run.stdout or "pip").strip()[-600:])
    if target not in sys.path:
        sys.path.append(target)


try:
    dm_open()
except ImportError as err:
    FreeCAD.Console.PrintWarning("Dataspatium: NativeIFC startade inte: " + str(err) + "\n")
    from PySide import QtGui
    missing = getattr(err, "name", None) or ""
    try:
        if missing in MISSING_OK:
            ask = QtGui.QMessageBox.question(None, "Dataspatium", "FreeCAD:s egen IfcOpenShell saknar paketet " + missing + ", som NativeIFC behöver för att öppna modellen.\n\nSka det installeras från PyPI i FreeCAD:s användarmapp (den som Addon Manager använder)? Det påverkar inget annat på datorn.", QtGui.QMessageBox.Yes | QtGui.QMessageBox.No)
            if ask != QtGui.QMessageBox.Yes:
                raise RuntimeError("inte installerat")
            dm_install(missing)
        else:
            QtGui.QMessageBox.warning(None, "Dataspatium", "FreeCAD kunde inte öppna modellen med NativeIFC: " + str(err) + "\n\nFreeCAD:s egen uppdatering av IfcOpenShell kommer nu.")
            FreeCADGui.runCommand("IFC_UpdateIOS")
        dm_forget()
        dm_open()
    except Exception as again:
        QtGui.QMessageBox.warning(None, "Dataspatium", "Modellen öppnades inte: " + str(again) + "\n\nÖppna den för hand med Arkiv > Öppna: " + PATH)
'@
$BlenderExpr = "import bpy; bpy.app.timers.register(lambda: bpy.ops.bim.load_project(filepath={0}) and None, first_interval=1.0)"
# QGIS runs this script at start (--code), as the Python bridge writes it: every layer of the GeoPackage in a group named after
# the file, with a style the app sent for a layer.
$QgisScript = @'
# Dataspatium: adds every layer of the GeoPackage to the project (QGIS 3.x and 4.x).
import os
from osgeo import ogr
from qgis.core import QgsProject, QgsVectorLayer, QgsWkbTypes
from qgis.PyQt.QtCore import QTimer
from qgis.utils import iface
PATH = {0}
STYLES = {1}


def dm_layers():
    ds = ogr.Open(PATH)
    names = [ds.GetLayer(i).GetName() for i in range(ds.GetLayerCount())] if ds else []
    ds = None
    made = []
    for name in names:
        layer = QgsVectorLayer(PATH + "|layername=" + name, name, "ogr")
        if layer.isValid():
            made.append(layer)
    made.sort(key=dm_rank)
    return made


def dm_rank(layer):
    kind = QgsWkbTypes.displayString(layer.wkbType()) if layer.isSpatial() else ""
    return 0 if ("Polygon" in kind or "Surface" in kind) else 1 if ("Line" in kind or "Curve" in kind) else 2 if "Point" in kind else 3


def dm_open():
    project = QgsProject.instance()
    made = dm_layers()
    group = project.layerTreeRoot().insertGroup(0, os.path.splitext(os.path.basename(PATH))[0])
    for layer in made:
        qml = STYLES.get(layer.name())
        if qml and os.path.isfile(qml):
            layer.loadNamedStyle(qml)
        project.addMapLayer(layer, False)
        group.insertLayer(0, layer)
    spatial = [l for l in made if l.isSpatial()]
    if spatial:
        project.setCrs(spatial[0].crs())
        iface.mapCanvas().setExtent(iface.mapCanvas().fullExtent())
        iface.mapCanvas().refresh()
    if not made:
        iface.messageBar().pushWarning("Dataspatium", "Inga lager i " + PATH)


QTimer.singleShot(0, dm_open)
'@
# A Python string literal in single quotes, as the Python bridge writes it.
function ConvertTo-PyLiteral([string]$s) { return "'" + $s.Replace('\', '\\').Replace("'", "\'") + "'" }
function Get-SafeName([string]$name, [string]$ext = '.ifc') {
  $base = (([string]$name) -split '[\\/]')[-1]
  $base = $base -replace ('(?i)' + [regex]::Escape($ext) + '$'), ''
  $base = $base -replace '[^\w .-]+', '_'
  $base = ($base -replace '\s+', ' ').Trim(' ', '.')
  if ($base.Length -gt 80) { $base = $base.Substring(0, 80).Trim(' ', '.') }
  if ($base -eq '' -or ($base.Split('.')[0] -match '^(?i)(con|prn|aux|nul|com\d|lpt\d)$')) { $base = $(if ($ext -eq '.ifc') { 'modell' } else { 'karta' }) }
  return $base + $ext
}
function Get-EditItem([string]$id) { if ($id -notmatch '^e\d+-[0-9a-f]{8}$') { return $null }; return $Edits.Items[$id] }
# The program's state and the saves since the last look; a change of the file's time or size that has settled for a second is one save.
function Update-EditItem($it) {
  if ($null -eq $it.closedBy -and $it.proc.HasExited) { $it.closedBy = "program" }
  if ($it.closedBy -eq "app") { return }
  $f = Get-Item -LiteralPath $it.path -ErrorAction SilentlyContinue
  if ($null -eq $f) { return }
  $sig = [string]$f.LastWriteTimeUtc.Ticks + ":" + [string]$f.Length
  if ($sig -ne $it.seen -and ((Get-Date).ToUniversalTime() - $f.LastWriteTimeUtc).TotalSeconds -ge 1) {
    $it.seen = $sig; $it.saves++; $it.mtime = $f.LastWriteTime.ToString("s"); $it.size = $f.Length
  }
}
function Get-EditState($it) {
  return @{ id = $it.id; app = $it.app; name = $it.name; path = $it.path; state = $(if ($null -eq $it.closedBy) { "open" } else { "closed" }); closedBy = $it.closedBy; saves = $it.saves; mtime = $it.mtime; size = $it.size; started = $it.started }
}
function Start-Edit($ctx, $body, [string]$fileBytes) {
  $app = [string]$body.app
  if (@("freecad", "bonsai", "qgis") -cnotcontains $app) { Send-Json $ctx 400 @{ error = "Okänt program: bryggan öppnar bara freecad, bonsai eller qgis" }; return }
  $spec = $EditApps[$app]
  if (-not $spec.path) { Send-Json $ctx 409 @{ error = ($spec.label + " hittades inte på datorn. Starta bryggan med " + $spec.flag + " och sökvägen till programmet.") }; return }
  $data = $null
  try { $data = [Convert]::FromBase64String($fileBytes) } catch { Send-Json $ctx 400 @{ error = "Filen ska vara base64" }; return }
  if ($data.Length -eq 0) { Send-Json $ctx 400 @{ error = "Filen är tom" }; return }
  # The styles the app sent for QGIS: [{layer, qml}], a layer named as in the GeoPackage.
  $styles = @()
  if ($app -eq "qgis") {
    $styles = @($body.styles | Where-Object { $null -ne $_ })
    if ($styles.Count -gt 64) { Send-Json $ctx 400 @{ error = "Högst 64 stilar" }; return }
    foreach ($st in $styles) {
      if (-not ([string]$st.layer -match '^[\w .-]{1,80}$') -or -not ($st.qml -is [string]) -or -not ([string]$st.qml).TrimStart().StartsWith("<") -or [Text.Encoding]::UTF8.GetByteCount([string]$st.qml) -gt 2MB) { Send-Json $ctx 400 @{ error = "En stil ska ha ett lagernamn och en QML-text" }; return }
    }
    if ($data.Length -lt 16 -or [Text.Encoding]::ASCII.GetString($data, 0, 16) -ne "SQLite format 3`0") { Send-Json $ctx 400 @{ error = "QGIS öppnar här bara en GeoPackage" }; return }
  }
  $Edits.Seq++
  $id = "e" + $Edits.Seq + "-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
  $folder = Join-Path $Edits.Root $id
  $path = Join-Path $folder (Get-SafeName ([string]$body.name) $spec.ext)
  if ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($path)) -ne [IO.Path]::GetFullPath($folder)) { Send-Json $ctx 400 @{ error = "Filnamnet går inte att använda" }; return }
  [void](New-Item -ItemType Directory -Path $folder)
  [IO.File]::WriteAllBytes($path, $data)
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $spec.path; $psi.UseShellExecute = $false; $psi.WorkingDirectory = $folder
  if ($app -eq "freecad") {
    $macro = Join-Path $folder "oppna.FCMacro"
    [IO.File]::WriteAllText($macro, $FreeCadMacro.Replace("{0}", (ConvertTo-PyLiteral $path)), (New-Object Text.UTF8Encoding $false))
    $psi.Arguments = '"' + $macro + '"'
  } elseif ($app -eq "qgis") {
    $shown = @(); $i = 0
    foreach ($st in @($styles | Sort-Object { [string]$_.layer })) {
      $i++; $qml = Join-Path $folder ("stil-" + $i + ".qml")
      [IO.File]::WriteAllText($qml, [string]$st.qml, (New-Object Text.UTF8Encoding $false))
      $shown += (ConvertTo-PyLiteral ([string]$st.layer)) + ": " + (ConvertTo-PyLiteral $qml)
    }
    $script = Join-Path $folder "oppna-qgis.py"
    [IO.File]::WriteAllText($script, $QgisScript.Replace("{0}", (ConvertTo-PyLiteral $path)).Replace("{1}", "{" + ($shown -join ", ") + "}"), (New-Object Text.UTF8Encoding $false))
    # A save writes the whole GeoPackage (no -wal file beside it), so that the file handed back is all of it.
    $psi.EnvironmentVariables["OGR_SQLITE_JOURNAL"] = "DELETE"
    $psi.Arguments = '--code "' + $script + '"'
  } else {
    $psi.Arguments = '--python-expr "' + $BlenderExpr.Replace("{0}", (ConvertTo-PyLiteral $path)) + '"'
  }
  try { $proc = [System.Diagnostics.Process]::Start($psi) } catch {
    Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
    Send-Json $ctx 500 @{ error = ("Kunde inte starta " + $spec.label + ": " + $_.Exception.Message) }; return
  }
  $f = Get-Item -LiteralPath $path
  $it = @{ id = $id; app = $app; name = [IO.Path]::GetFileName($path); path = $path; folder = $folder; proc = $proc; seen = ([string]$f.LastWriteTimeUtc.Ticks + ":" + [string]$f.Length); saves = 0; mtime = $null; size = $f.Length; closedBy = $null; started = (Get-Date).ToString("s") }
  $Edits.Items[$id] = $it
  Send-Json $ctx 201 (Get-EditState $it)
}
function Invoke-EditRoute($ctx, $method, $path, $body, [string]$fileBytes) {
  if ($method -eq "POST" -and $path -eq "/edit") { Start-Edit $ctx $body $fileBytes; return }
  $rest = if ($path.Length -gt 6) { $path.Substring(6) } else { "" }
  if ($method -eq "POST" -and $rest -like "*/close") {
    $it = Get-EditItem ($rest.Substring(0, $rest.Length - 6))
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänd redigering " + $rest }; return }
    Update-EditItem $it
    $ended = $it.proc.HasExited
    $it.closedBy = "app"
    if ($ended) { Remove-Item -LiteralPath $it.folder -Recurse -Force -ErrorAction SilentlyContinue }
    $out = Get-EditState $it; $out.removed = [bool]$ended
    Send-Json $ctx 200 $out; return
  }
  if ($method -eq "GET" -and $rest -like "*/file") {
    $it = Get-EditItem ($rest.Substring(0, $rest.Length - 5))
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänd redigering " + $rest }; return }
    Update-EditItem $it
    if ($it.closedBy -eq "app") { Send-Json $ctx 410 @{ error = "Redigeringen är avslutad" }; return }
    $data = [IO.File]::ReadAllBytes($it.path)
    # A GeoPackage's changes still in a -wal file beside it are not in the file.
    $walFile = Get-Item -LiteralPath ($it.path + "-wal") -ErrorAction SilentlyContinue
    $wal = if ($walFile) { $walFile.Length } else { 0 }
    # Written by hand: a large model's base64 is one string, which ConvertTo-Json would only slow down.
    $mtime = if ($it.mtime) { '"' + $it.mtime + '"' } else { "null" }
    $json = '{"name":' + (ConvertTo-Json ([string]$it.name) -Compress) + ',"saves":' + $it.saves + ',"mtime":' + $mtime + ',"size":' + $data.Length + ',"wal":' + $wal + ',"bytes":"' + [Convert]::ToBase64String($data) + '"}'
    Send-Text $ctx 200 $json; return
  }
  if ($method -eq "GET") {
    $it = Get-EditItem $rest
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänd redigering " + $rest }; return }
    Update-EditItem $it
    Send-Json $ctx 200 (Get-EditState $it); return
  }
  Send-Json $ctx 404 @{ error = "Okänd sökväg " + $path }
}

# ---- the command queue (-AllowCommands): programs on this computer -> the app that has Styrning utifrån on ----
$Commands = @{ Catalog = $null; Seen = [DateTime]::MinValue; Queue = New-Object System.Collections.ArrayList; Items = @{}; Seq = 0 }
function Test-CommandsConnected() { return (($null -ne $Commands.Catalog) -and (((Get-Date) - $Commands.Seen).TotalSeconds -lt 90)) }
function Invoke-CommandRoute($ctx, $method, $path, $body) {
  if ($method -eq "GET" -and $path -eq "/commands/catalog") { Send-Json $ctx 200 @{ connected = (Test-CommandsConnected); commands = $(if ($null -eq $Commands.Catalog) { @() } else { @($Commands.Catalog) }); queued = $Commands.Queue.Count }; return }
  if ($method -eq "GET" -and $path -eq "/commands/next") {
    $Commands.Seen = Get-Date
    if ($Commands.Queue.Count -gt 0) {
      $id = [string]$Commands.Queue[0]; $Commands.Queue.RemoveAt(0)
      $it = $Commands.Items[$id]; $it.state = "running"
      Send-Json $ctx 200 @{ id = $id; name = $it.name; args = $it.args }
    } else { Send-Json $ctx 200 @{} }
    return
  }
  if ($method -eq "POST" -and $path -eq "/commands/catalog") { $Commands.Catalog = @($body.commands); $Commands.Seen = Get-Date; Send-Json $ctx 200 @{ registered = $Commands.Catalog.Count }; return }
  if ($method -eq "POST" -and $path -eq "/commands") {
    if (-not (Test-CommandsConnected)) { Send-Json $ctx 409 @{ error = "Ingen app är ansluten: öppna Dataspatium, anslut bryggan och slå på Styrning utifrån under Hantera -> Internetåtkomst" }; return }
    if ($Commands.Queue.Count -ge 100) { Send-Json $ctx 429 @{ error = "Kön är full" }; return }
    $name = [string]$body.name
    if ($name.Trim() -eq "") { Send-Json $ctx 400 @{ error = "Ange name" }; return }
    $Commands.Seq++
    $id = "c" + $Commands.Seq + "-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
    $Commands.Items[$id] = @{ id = $id; name = $name.Trim(); args = $body.args; state = "queued"; ok = $null; result = $null; error = $null; cancelled = $false }
    [void]$Commands.Queue.Add($id)
    Send-Json $ctx 202 @{ id = $id; state = "queued" }
    return
  }
  if ($method -eq "POST" -and $path -like "/commands/*/result") {
    $id = $path.Substring(10); $id = $id.Substring(0, $id.Length - 7)
    $it = $Commands.Items[$id]
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänt kommando " + $id }; return }
    $it.cancelled = ($it.state -eq "cancelling")
    $it.state = "done"; $it.ok = [bool]$body.ok; $it.result = $body.result; $it.error = $body.error; $Commands.Seen = Get-Date
    Send-Json $ctx 200 @{ id = $id; state = "done" }
    return
  }
  if ($method -eq "POST" -and $path -like "/commands/*/cancel") {
    $id = $path.Substring(10); $id = $id.Substring(0, $id.Length - 7)
    $it = $Commands.Items[$id]
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänt kommando " + $id }; return }
    if ($it.state -eq "queued") { $Commands.Queue.Remove($id); $it.state = "cancelled"; $it.cancelled = $true; $it.ok = $false; $it.error = "Avbrutet"; Send-Json $ctx 200 @{ id = $id; state = "cancelled" }; return }
    if ($it.state -eq "running" -or $it.state -eq "cancelling") { $it.state = "cancelling"; Send-Json $ctx 202 @{ id = $id; state = "cancelling" }; return }
    Send-Json $ctx 409 @{ error = "Kommandot är redan klart"; id = $id; state = $it.state }
    return
  }
  if ($method -eq "GET" -and $path -like "/commands/*") {
    $id = $path.Substring(10)
    $it = $Commands.Items[$id]
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänt kommando " + $id }; return }
    Send-Json $ctx 200 @{ id = $it.id; name = $it.name; state = $it.state; ok = $it.ok; result = $it.result; error = $it.error; cancelled = [bool]$it.cancelled }
    return
  }
  Send-Json $ctx 404 @{ error = "Okänd sökväg " + $path }
}

function Send-Json($ctx, $status, $obj) {
  $json = $obj | ConvertTo-Json -Depth 8 -Compress
  $buf = [Text.Encoding]::UTF8.GetBytes($json)
  $ctx.Response.StatusCode = $status
  $ctx.Response.ContentType = "application/json; charset=utf-8"
  $ctx.Response.ContentLength64 = $buf.Length
  $ctx.Response.OutputStream.Write($buf, 0, $buf.Length)
  $ctx.Response.OutputStream.Close()
}
function Send-Text($ctx, $status, [string]$json) {
  $buf = [Text.Encoding]::UTF8.GetBytes($json)
  $ctx.Response.StatusCode = $status
  $ctx.Response.ContentType = "application/json; charset=utf-8"
  $ctx.Response.ContentLength64 = $buf.Length
  $ctx.Response.OutputStream.Write($buf, 0, $buf.Length)
  $ctx.Response.OutputStream.Close()
}

function Get-ConnectionInfo($source) {
  if ($null -eq $source -or -not $source.kind) { throw "Källan saknar kind." }
  switch ($source.kind) {
    "access" {
      if (-not $source.path) { throw "Ange sökvägen till Access-filen." }
      $cs = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" + $source.path + ";"
      if ($source.password) { $cs += "Jet OLEDB:Database Password=" + $source.password + ";" }
      return @{ provider = "oledb"; cs = $cs }
    }
    "excel" {
      if (-not $source.path) { throw "Ange sökvägen till Excel-filen." }
      return @{ provider = "oledb"; cs = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" + $source.path + ";Extended Properties=""Excel 12.0 Xml;HDR=YES;IMEX=1"";" }
    }
    "sqlserver" {
      if (-not $source.server) { throw "Ange servern." }
      $cs = "Server=" + $source.server + ";"
      if ($source.database) { $cs += "Database=" + $source.database + ";" }
      if ($source.user) { $cs += "User Id=" + $source.user + ";Password=" + $source.password + ";" } else { $cs += "Integrated Security=SSPI;" }
      $cs += "Encrypt=False;Connect Timeout=15;"
      return @{ provider = "sqlclient"; cs = $cs }
    }
    "dsn" {
      if (-not $source.dsn) { throw "Ange DSN." }
      $cs = "DSN=" + $source.dsn + ";"
      if ($source.user) { $cs += "Uid=" + $source.user + ";Pwd=" + $source.password + ";" }
      return @{ provider = "odbc"; cs = $cs }
    }
    "odbc" { if (-not $source.connectionString) { throw "Ange anslutningssträngen." }; return @{ provider = "odbc"; cs = $source.connectionString } }
    "oledb" { if (-not $source.connectionString) { throw "Ange anslutningssträngen." }; return @{ provider = "oledb"; cs = $source.connectionString } }
    { $_ -eq "mysql" -or $_ -eq "mariadb" -or $_ -eq "postgres" } { return (Get-DriverConnectionInfo $source) }
    "mongodb" { throw "MongoDB nås bara genom Python-bryggan: installera drivrutinen med pip install pymongo och starta python tools/db_bridge.py." }
    default { throw ("Okänd källtyp: " + $source.kind) }
  }
}

# A value in an ODBC connection string: in braces when it holds a character that would end or change the attribute.
function Format-OdbcValue($value) {
  $v = [string]$value
  if ($v -match '[;{}]' -or $v -ne $v.Trim()) { return "{" + $v.Replace("}", "}}") + "}" }
  return $v
}

# MySQL, MariaDB and PostgreSQL through the installed ODBC driver, with the same fields as the Python bridge's own drivers.
function Get-DriverConnectionInfo($source) {
  $kind = [string]$source.kind
  $isPg = $kind -eq "postgres"
  $driver = $OdbcFor[$kind]
  if (-not $driver) {
    if ($isPg) { throw "Ingen ODBC-drivrutin för PostgreSQL hittades. Installera psqlODBC (64-bitars), eller kör Python-bryggan efter pip install pg8000." }
    throw "Ingen ODBC-drivrutin för MySQL eller MariaDB hittades. Installera MySQL Connector/ODBC eller MariaDB Connector/ODBC (64-bitars), eller kör Python-bryggan efter pip install pymysql."
  }
  if (-not $source.host) { throw "Ange värden (host)." }
  $port = if ($source.port) { [string][int]$source.port } elseif ($isPg) { "5432" } else { "3306" }
  $cs = "Driver={" + $driver + "};Server=" + (Format-OdbcValue $source.host) + ";Port=" + $port + ";"
  if ($source.database) { $cs += "Database=" + (Format-OdbcValue $source.database) + ";" }
  if ($source.user) { $cs += "Uid=" + (Format-OdbcValue $source.user) + ";Pwd=" + (Format-OdbcValue $source.password) + ";" }
  if ($isPg) {
    $mode = if ($source.sslmode) { ([string]$source.sslmode).ToLowerInvariant() } else { "prefer" }
    if (@("disable", "prefer", "require", "verify-ca", "verify-full") -notcontains $mode) { throw ("Okänt läge för kryptering: " + $mode) }
    $cs += "SSLmode=" + $mode + ";"
  } else {
    $mode = if ($source.tls) { ([string]$source.tls).ToLowerInvariant() } else { "preferred" }
    if (@("disabled", "preferred", "required", "verify_ca", "verify_identity") -notcontains $mode) { throw ("Okänt läge för kryptering: " + $mode) }
    if ($driver -match '^MariaDB') {
      if ($mode -eq "required") { $cs += "FORCETLS=1;" } elseif ($mode -like "verify_*") { $cs += "FORCETLS=1;SSLVERIFY=1;" }
    } else { $cs += "SSLMODE=" + $mode.ToUpperInvariant() + ";CHARSET=utf8mb4;" }
  }
  return @{ provider = "odbc"; cs = $cs }
}

function Get-Dialect($source) {
  if ($null -eq $source) { return "" }
  if ($source.kind -eq "mysql" -or $source.kind -eq "mariadb") { return "mysql" }
  if ($source.kind -eq "postgres") { return "postgres" }
  return ""
}

# A read runs read-only in MySQL, MariaDB and PostgreSQL; a server without the setting keeps the keyword check.
function Open-Connection($source, $write = $false) {
  $info = Get-ConnectionInfo $source
  switch ($info.provider) {
    "oledb" { $cn = New-Object System.Data.OleDb.OleDbConnection($info.cs) }
    "odbc" { $cn = New-Object System.Data.Odbc.OdbcConnection($info.cs) }
    "sqlclient" { $cn = New-Object System.Data.SqlClient.SqlConnection($info.cs) }
  }
  $cn.Open()
  $dialect = Get-Dialect $source
  if ($dialect -and -not $write) {
    try { $cmd = $cn.CreateCommand(); $cmd.CommandText = $(if ($dialect -eq "mysql") { "SET SESSION TRANSACTION READ ONLY" } else { "SET default_transaction_read_only = on" }); [void]$cmd.ExecuteNonQuery() } catch { }
  }
  return $cn
}

# Identifier quoting per provider: [name] for OLE DB (Access, Excel) and SQL Server, "name" for ODBC, `name` for MySQL and
# MariaDB; schema.table from the table list is quoted part by part for MySQL, MariaDB and PostgreSQL.
function Quote-Name($cn, $name, $source = $null) {
  $dialect = Get-Dialect $source
  if ($dialect) {
    $q = $(if ($dialect -eq "mysql") { '`' } else { '"' })
    $n = [string]$name; $i = $n.IndexOf(".")
    $parts = if ($i -gt 0 -and $i -lt $n.Length - 1) { @($n.Substring(0, $i), $n.Substring($i + 1)) } else { @($n) }
    return (($parts | ForEach-Object { $q + $_.Replace($q, $q + $q) + $q }) -join ".")
  }
  if ($cn -is [System.Data.Odbc.OdbcConnection]) { return '"' + ([string]$name).Replace('"', '""') + '"' }
  return "[" + ([string]$name).Replace("]", "]]") + "]"
}

# A statement that starts with SELECT or WITH but writes after all (a data-modifying WITH, SELECT ... INTO, FOR UPDATE) is a write;
# text in quotes is left out before the words are looked for.
function Test-ReadOnly($sql) {
  $s = ($sql -replace "/\*[\s\S]*?\*/", " " -replace "--[^\r\n]*", " ").Trim()
  if ($s.TrimEnd(";").Contains(";")) { return $false }
  $first = ($s -split "\s+")[0].ToUpperInvariant()
  $bare = $s -replace "'(?:[^']|'')*'|""(?:[^""]|"""")*""|``(?:[^``]|````)*``", "''"
  if ($bare -match '\b(insert|update|delete|merge|upsert|truncate|drop|alter|create|grant|revoke|into)\b') { return $false }
  return ($first -eq "SELECT" -or $first -eq "WITH" -or $first -eq "VALUES")
}

# A message without the source's password (and the Pwd of a connection string): a driver may repeat what it was given.
function Remove-Secret([string]$text, $source) {
  if ($null -eq $source) { return $text }
  $values = @([string]$source.password)
  foreach ($m in [regex]::Matches([string]$source.connectionString, '(?i)(?:^|;)\s*(?:pwd|password)\s*=\s*(\{(?:[^}]|\}\})*\}|[^;]*)')) { $values += $m.Groups[1].Value }
  foreach ($v in $values) { $v = $v.Trim(); if ($v.Length -ge 4) { $text = $text.Replace($v, "***") } }
  return $text
}

# Tables of MySQL, MariaDB and PostgreSQL from information_schema, named as the Python bridge names them.
function Get-DialectTables($cn, $source) {
  $dialect = Get-Dialect $source
  $r = Read-Table $cn "SELECT table_schema, table_name, table_type FROM information_schema.tables ORDER BY table_schema, table_name" 1000000
  $out = @()
  foreach ($row in $r.rows) {
    $schema = [string]$row[0]; $name = [string]$row[1]; $type = ([string]$row[2]).ToUpperInvariant()
    if ($type -eq "BASE TABLE") { $type = "TABLE" }
    if ($type -ne "TABLE" -and $type -ne "VIEW") { continue }
    if ($dialect -eq "postgres") {
      if ($schema -match '^(pg_|information_schema$|crdb_internal$|_timescaledb|timescaledb_)') { continue }
      if ($schema -ne "public") { $name = $schema + "." + $name }
    } else {
      if (@("mysql", "information_schema", "performance_schema", "sys") -contains $schema.ToLowerInvariant()) { continue }
      if ($source.database) { if ($schema -ne [string]$source.database) { continue } } else { $name = $schema + "." + $name }
    }
    $out += @{ name = $name; type = $type }
  }
  return $out
}

function Convert-Value($v) {
  if ($null -eq $v -or $v -is [DBNull]) { return $null }
  if ($v -is [DateTime]) { return $v.ToString("yyyy-MM-ddTHH:mm:ss") }
  if ($v -is [DateTimeOffset]) { return $v.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss") }
  if ($v -is [byte[]]) { return [Convert]::ToBase64String($v) }
  if ($v -is [Guid] -or $v -is [TimeSpan] -or $v -is [char]) { return $v.ToString() }
  return $v
}

function Read-Table($cn, $sql, $limit) {
  $cmd = $cn.CreateCommand()
  $cmd.CommandText = $sql
  $cmd.CommandTimeout = 120
  $rd = $cmd.ExecuteReader()
  $cols = @()
  for ($i = 0; $i -lt $rd.FieldCount; $i++) { $cols += @{ name = $rd.GetName($i); type = $rd.GetFieldType($i).Name } }
  $rows = New-Object System.Collections.ArrayList
  $truncated = $false
  while ($rd.Read()) {
    if ($rows.Count -ge $limit) { $truncated = $true; break }
    $row = New-Object object[] $rd.FieldCount
    for ($i = 0; $i -lt $rd.FieldCount; $i++) { if ($rd.IsDBNull($i)) { $row[$i] = $null } else { $row[$i] = Convert-Value $rd.GetValue($i) } }
    [void]$rows.Add($row)
  }
  $rd.Close()
  return @{ columns = $cols; rows = $rows; truncated = $truncated }
}

function Get-Columns($cn, $table, $source = $null) {
  $cmd = $cn.CreateCommand()
  $cmd.CommandText = "SELECT * FROM " + (Quote-Name $cn $table $source) + " WHERE 1 = 0"
  $rd = $cmd.ExecuteReader([System.Data.CommandBehavior]::SchemaOnly)
  $schema = $rd.GetSchemaTable()
  $out = @()
  foreach ($r in $schema.Rows) {
    $nullable = $true
    if ($schema.Columns.Contains("AllowDBNull") -and -not ($r["AllowDBNull"] -is [DBNull])) { $nullable = [bool]$r["AllowDBNull"] }
    $out += @{ name = [string]$r["ColumnName"]; type = ([Type]$r["DataType"]).Name; nullable = $nullable }
  }
  $rd.Close()
  return $out
}

function Get-Tables($cn) {
  $out = @()
  if ($cn -is [System.Data.OleDb.OleDbConnection]) {
    $schema = $cn.GetOleDbSchemaTable([System.Data.OleDb.OleDbSchemaGuid]::Tables, @($null, $null, $null, $null))
    foreach ($r in $schema.Rows) {
      $type = [string]$r["TABLE_TYPE"]
      if ($type -eq "TABLE" -or $type -eq "VIEW") { $out += @{ name = [string]$r["TABLE_NAME"]; type = $type } }
    }
  } else {
    $schema = $cn.GetSchema("Tables")
    foreach ($r in $schema.Rows) {
      $type = ""
      if ($schema.Columns.Contains("TABLE_TYPE")) { $type = [string]$r["TABLE_TYPE"] }
      if ($type -eq "" -or $type -eq "TABLE" -or $type -eq "VIEW" -or $type -eq "BASE TABLE") {
        $name = [string]$r["TABLE_NAME"]
        if ($schema.Columns.Contains("TABLE_SCHEMA") -and -not ($r["TABLE_SCHEMA"] -is [DBNull]) -and [string]$r["TABLE_SCHEMA"] -ne "" -and [string]$r["TABLE_SCHEMA"] -ne "dbo") { $name = [string]$r["TABLE_SCHEMA"] + "." + $name }
        if ($type -eq "BASE TABLE") { $type = "TABLE" }
        $out += @{ name = $name; type = $type }
      }
    }
  }
  return $out
}

function Get-Sources() {
  $dsns = @(); $drivers = @(); $providers = @()
  try { foreach ($d in (Get-OdbcDsn)) { $dsns += @{ name = $d.Name; driver = $d.DriverName; platform = $d.Platform; scope = $d.DsnType } } } catch { }
  try { foreach ($d in (Get-OdbcDriver -Platform 64-bit)) { $drivers += $d.Name } } catch { }
  try {
    $en = [System.Data.OleDb.OleDbEnumerator]::GetRootEnumerator()
    while ($en.Read()) { $providers += [string]$en["SOURCES_NAME"] }
    $en.Close()
  } catch { }
  return @{ dsns = $dsns; drivers = $drivers; providers = $providers }
}

$log = New-Object System.Collections.ArrayList
# ---- the go-between (POST /fetch) ----
# Only https to the hosts named with -AllowHosts (none by default; the page can never add one), never to this computer or
# the local network, a few headers and no cookies, at most three redirects to allowed hosts and -MaxFetchMb. The address
# is checked just before the request; .NET then looks the name up from its own cache, so the window for a name that changes
# in between is small (the Python bridge connects to the checked address itself).
$FetchHeaders = @("accept", "accept-language", "authorization", "content-type", "range", "if-none-match", "if-modified-since")
$NeverHeaders = @("cookie", "cookie2", "host", "origin", "referer", "connection", "content-length", "transfer-encoding", "te", "upgrade", "expect", "keep-alive", "via", "forwarded")
$ReturnHeaders = @("Content-Type", "Content-Range", "ETag", "Last-Modified", "Link", "X-Total-Count", "Retry-After")
$AllowHosts = @($AllowHosts | ForEach-Object { ([string]$_).Trim().ToLowerInvariant() } | Where-Object { $_ -ne "" })
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Test-HeaderAllowed([string]$name) {
  $n = $name.ToLowerInvariant()
  if (($NeverHeaders -contains $n) -or $n.StartsWith("proxy-") -or $n.StartsWith("sec-") -or ($name -notmatch '^[A-Za-z0-9-]{1,64}$')) { return $false }
  return ($FetchHeaders -contains $n) -or ($n -match 'key|token|subscription')
}

function Test-PublicHost([string]$hostName) {
  $addresses = @([System.Net.Dns]::GetHostAddresses($hostName))
  if ($addresses.Count -eq 0) { return $false }
  foreach ($a in $addresses) {
    if ($a.IsIPv4MappedToIPv6) { $a = $a.MapToIPv4() }
    $b = $a.GetAddressBytes()
    if ([System.Net.IPAddress]::IsLoopback($a) -or $a.IsIPv6LinkLocal -or $a.IsIPv6SiteLocal -or $a.IsIPv6Multicast) { return $false }
    if ($a.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
      if ($b[0] -eq 0 -or $b[0] -eq 10 -or $b[0] -eq 127 -or $b[0] -ge 224 -or ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) -or ($b[0] -eq 192 -and $b[1] -eq 168) -or ($b[0] -eq 169 -and $b[1] -eq 254) -or ($b[0] -eq 100 -and $b[1] -ge 64 -and $b[1] -le 127)) { return $false }
    } elseif ((($b[0] -band 0xfe) -eq 0xfc) -or $a.Equals([System.Net.IPAddress]::IPv6Any)) { return $false }
  }
  return $true
}

function Invoke-Relay($b) {
  $url = [string]$b.url
  $method = ([string]$b.method).ToUpperInvariant()
  if ($method -eq "") { $method = "GET" }
  if ($method -ne "GET" -and $method -ne "POST") { return @{ status = 400; result = @{ error = "Bara GET och POST" } } }
  $payload = $null
  if ($b.body) { $payload = [Convert]::FromBase64String([string]$b.body); if ($payload.Length -gt 10MB) { return @{ status = 413; result = @{ error = "Begärans kropp är större än 10 MB" } } } }
  for ($hop = 0; $hop -le 3; $hop++) {
    $u = $null
    if (-not [Uri]::TryCreate($url, [UriKind]::Absolute, [ref]$u) -or $u.Scheme -ne "https") { return @{ status = 400; result = @{ error = "Bryggan hämtar bara https-adresser" } } }
    $h = $u.Host.ToLowerInvariant()
    if ($AllowHosts -notcontains $h) { return @{ status = 403; result = @{ error = "Värden $h är inte tillåten. Starta bryggan med -AllowHosts $h om du vill hämta från den." } } }
    if (-not (Test-PublicHost $h)) { return @{ status = 403; result = @{ error = "$h pekar på den egna datorn eller det lokala nätet; bryggan hämtar inte därifrån" } } }
    $wr = [System.Net.HttpWebRequest]::Create($u)
    $wr.Method = $method; $wr.AllowAutoRedirect = $false; $wr.Timeout = 60000; $wr.ReadWriteTimeout = 60000
    if ($b.headers) {
      foreach ($p in $b.headers.PSObject.Properties) {
        if (-not (Test-HeaderAllowed $p.Name)) { continue }
        $v = [string]$p.Value
        switch ($p.Name.ToLowerInvariant()) {
          "accept" { $wr.Accept = $v }
          "content-type" { $wr.ContentType = $v }
          "if-modified-since" { $wr.IfModifiedSince = [DateTime]::Parse($v) }
          "range" { if ($v -match '^bytes=(\d+)-(\d*)$') { if ($Matches[2] -ne "") { $wr.AddRange([long]$Matches[1], [long]$Matches[2]) } else { $wr.AddRange([long]$Matches[1]) } } }
          default { $wr.Headers[$p.Name] = $v }
        }
      }
    }
    if ($payload -and $method -eq "POST") { $wr.ContentLength = $payload.Length; $s = $wr.GetRequestStream(); $s.Write($payload, 0, $payload.Length); $s.Close() }
    try { $res = $wr.GetResponse() } catch [System.Net.WebException] {
      if ($_.Exception.Response) { $res = $_.Exception.Response } else { return @{ status = 502; result = @{ error = "Kunde inte hämta från ${h}: " + $_.Exception.Message } } }
    }
    $code = [int]$res.StatusCode
    $location = $res.Headers["Location"]
    if ((@(301, 302, 303, 307, 308) -contains $code) -and $location) {
      $url = (New-Object Uri($u, $location)).AbsoluteUri
      if ($code -eq 303 -or (($code -eq 301 -or $code -eq 302) -and $method -eq "POST")) { $method = "GET"; $payload = $null }
      $res.Close(); continue
    }
    $ms = New-Object IO.MemoryStream
    $rs = $res.GetResponseStream()
    $buf = New-Object byte[] 65536
    while (($read = $rs.Read($buf, 0, $buf.Length)) -gt 0) {
      $ms.Write($buf, 0, $read)
      if ($ms.Length -gt ($MaxFetchMb * 1MB)) { $res.Close(); return @{ status = 413; result = @{ error = "Svaret är större än $MaxFetchMb MB (-MaxFetchMb)" } } }
    }
    $headers = @{}
    foreach ($k in $ReturnHeaders) { if ($res.Headers[$k]) { $headers[$k.ToLowerInvariant()] = $res.Headers[$k] } }
    $text = [string]$res.StatusDescription
    $res.Close()
    return @{ status = 200; result = @{ status = $code; statusText = $text; headers = $headers; body = [Convert]::ToBase64String($ms.ToArray()) } }
  }
  return @{ status = 508; result = @{ error = "För många omdirigeringar" } }
}

function Add-Log($entry) { [void]$log.Add($entry); if ($log.Count -gt 200) { $log.RemoveAt(0) } }

while ($listener.IsListening) {
  try { $ctx = $listener.GetContext() } catch { break }
  $req = $ctx.Request
  $origin = $req.Headers["Origin"]
  $originOk = $true
  if ($origin) {
    $originOk = ($AllowOrigins -contains $origin) -or ($origin -like "http://localhost:*") -or ($origin -like "http://127.0.0.1:*") -or ($origin -eq "http://localhost") -or ($origin -eq "http://127.0.0.1")
    if ($originOk) {
      $ctx.Response.Headers.Add("Access-Control-Allow-Origin", $origin)
      $ctx.Response.Headers.Add("Vary", "Origin")
      $ctx.Response.Headers.Add("Access-Control-Allow-Headers", "Authorization, Content-Type")
      $ctx.Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
      $ctx.Response.Headers.Add("Access-Control-Max-Age", "600")
      if ($req.Headers["Access-Control-Request-Private-Network"] -eq "true") { $ctx.Response.Headers.Add("Access-Control-Allow-Private-Network", "true") }
    }
  }
  try {
    if (-not $originOk) { Send-Json $ctx 403 @{ error = "Ursprunget tillåts inte: " + $origin }; continue }
    if ($req.HttpMethod -eq "OPTIONS") { $ctx.Response.StatusCode = 204; $ctx.Response.OutputStream.Close(); continue }
    $hostName = [string]$req.UserHostName
    if (-not ($hostName -like "127.0.0.1*" -or $hostName -like "localhost*")) { Send-Json $ctx 403 @{ error = "Bara 127.0.0.1" }; continue }
    $auth = $req.Headers["Authorization"]
    if ($auth -ne ("Bearer " + $Token)) { Send-Json $ctx 401 @{ error = "Fel eller saknad token" }; continue }
    $path = $req.Url.AbsolutePath
    $isEdit = ($path -eq "/edit" -or $path -like "/edit/*")
    if ($isEdit -and -not $AllowEdit) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -AllowEdit: den öppnar inga filer i andra program" }; continue }
    if ($isEdit -and $req.ContentLength64 -gt (1024MB * 4 / 3 + 1024)) { Send-Json $ctx 413 @{ error = "Filen är större än 1024 MB" }; continue }
    $body = $null
    $fileBytes = ""
    if ($req.HasEntityBody) {
      $sr = New-Object IO.StreamReader($req.InputStream, $req.ContentEncoding); $text = $sr.ReadToEnd(); $sr.Close()
      # A model's base64 is taken out before the rest is read as JSON, so that ConvertFrom-Json only meets the small fields.
      if ($isEdit) { $m = [regex]::Match($text, '"bytes"\s*:\s*"([A-Za-z0-9+/=]*)"'); if ($m.Success) { $fileBytes = $m.Groups[1].Value; $text = $text.Remove($m.Index, $m.Length).Insert($m.Index, '"bytes":""') } }
      if ($text.Trim() -ne "") { $body = $text | ConvertFrom-Json }
    }
    if ($isEdit) { Invoke-EditRoute $ctx $req.HttpMethod $path $body $fileBytes; continue }
    if ($path -eq "/commands" -or $path -like "/commands/*") {
      if (-not $AllowCommands) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -AllowCommands" }; continue }
      Invoke-CommandRoute $ctx $req.HttpMethod $path $body
      continue
    }
    switch ($path) {
      "/" { Send-Json $ctx 200 @{ name = "Dataspatium-databasbrygga"; version = $Version; platform = "windows"; allowWrite = [bool]$AllowWrite; kinds = $Kinds; drivers = $DriverInfo; maxRows = $MaxRows; fetch = $true; commands = [bool]$AllowCommands; allowHosts = $AllowHosts; edit = $(if ($AllowEdit) { @{ freecad = [bool]$EditApps.freecad.path; bonsai = [bool]$EditApps.bonsai.path; qgis = [bool]$EditApps.qgis.path } } else { $false }) } }
      "/sources" { Send-Json $ctx 200 (Get-Sources) }
      "/tables" { $cn = Open-Connection $body.source; try { $t = @(if (Get-Dialect $body.source) { Get-DialectTables $cn $body.source } else { Get-Tables $cn }); Send-Json $ctx 200 @{ tables = $t; count = $t.Count } } finally { $cn.Close() } }
      "/columns" { $cn = Open-Connection $body.source; try { $c = @(Get-Columns $cn ([string]$body.table) $body.source); Send-Json $ctx 200 @{ columns = $c } } finally { $cn.Close() } }
      "/rows" {
        $limit = $MaxRows; if ($body.limit) { $limit = [Math]::Min([int]$body.limit, $MaxRows) }
        $cn = Open-Connection $body.source
        # MySQL, MariaDB and PostgreSQL are asked for one row more than the limit, so that a large table is not read whole.
        $sql = "SELECT * FROM " + (Quote-Name $cn ([string]$body.table) $body.source)
        if (Get-Dialect $body.source) { $sql += " LIMIT " + ($limit + 1) }
        try { Send-Json $ctx 200 (Read-Table $cn $sql $limit) } finally { $cn.Close() }
        Add-Log @{ at = (Get-Date).ToString("s"); kind = [string]$body.source.kind; table = [string]$body.table; write = $false }
      }
      "/query" {
        $sql = [string]$body.sql
        if ($sql.Trim() -eq "") { Send-Json $ctx 400 @{ error = "Tom fråga" }; continue }
        $write = -not (Test-ReadOnly $sql)
        if ($write -and -not $AllowWrite) { Send-Json $ctx 403 @{ error = "Bryggan är skrivskyddad; starta med -AllowWrite för att tillåta ändringar" }; continue }
        if ($write -and -not $body.approved) { Send-Json $ctx 428 @{ error = "Skrivning kräver användarens godkännande (approved: true)"; sql = $sql }; continue }
        $limit = $MaxRows; if ($body.limit) { $limit = [Math]::Min([int]$body.limit, $MaxRows) }
        $cn = Open-Connection $body.source $write
        try {
          if ($write) { $cmd = $cn.CreateCommand(); $cmd.CommandText = $sql; $cmd.CommandTimeout = 120; $n = $cmd.ExecuteNonQuery(); Send-Json $ctx 200 @{ affected = $n } }
          else { Send-Json $ctx 200 (Read-Table $cn $sql $limit) }
        } finally { $cn.Close() }
        Add-Log @{ at = (Get-Date).ToString("s"); kind = [string]$body.source.kind; sql = $sql.Substring(0, [Math]::Min(120, $sql.Length)); write = $write }
      }
      "/fetch" {
        $r = Invoke-Relay $body
        $where = $null; [void][Uri]::TryCreate([string]$body.url, [UriKind]::Absolute, [ref]$where)
        $logged = if ($r.result.status) { $r.result.status } else { $r.status }
        Add-Log @{ at = (Get-Date).ToString("s"); kind = "fetch"; host = $(if ($where) { $where.Host } else { "" }); path = $(if ($where) { $where.AbsolutePath } else { "" }); status = $logged }
        Send-Json $ctx $r.status $r.result
      }
      "/log" { Send-Json $ctx 200 @{ entries = $log } }
      "/stop" { Send-Json $ctx 200 @{ stopping = $true }; $listener.Stop() }
      default { Send-Json $ctx 404 @{ error = "Okänd sökväg " + $path } }
    }
  } catch {
    $message = $_.Exception.Message
    if ($_.Exception.InnerException) { $message = $message + " " + $_.Exception.InnerException.Message }
    $src = $null; if ($body) { $src = $body.source }
    try { Send-Json $ctx 500 @{ error = (Remove-Secret $message $src) } } catch { }
  }
}
# The folders of edits whose program has ended; a program still open keeps its file.
if ($AllowEdit) {
  foreach ($it in $Edits.Items.Values) { if ($it.proc.HasExited) { Remove-Item -LiteralPath $it.folder -Recurse -Force -ErrorAction SilentlyContinue } }
  if (@(Get-ChildItem -LiteralPath $Edits.Root -Force -ErrorAction SilentlyContinue).Count -eq 0) { Remove-Item -LiteralPath $Edits.Root -Force -ErrorAction SilentlyContinue }
}
Write-Output "Bryggan har stoppats."
