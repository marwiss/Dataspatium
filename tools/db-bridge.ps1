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
  -AllowHosts (the hosts /fetch may reach, none by default), -MaxFetchMb (default 50), -Folder and -MaxFolderMb (below).

Protocol (JSON): GET / (info), GET /sources (DSNs, ODBC drivers, OLE DB providers), POST /tables {source},
  POST /columns {source, table}, POST /rows {source, table, limit}, POST /query {source, sql, limit, approved},
  GET /log, GET or POST /stop, POST /fetch {url, method, headers, body (base64)} -> {status, statusText, headers, body}.
  With -AllowCommands: POST /commands {name, args} -> {id, state} from a program on this computer, GET /commands/<id> its state
  and answer, GET /commands/catalog the app's commands; the app registers them (POST /commands/catalog {commands}), picks
  commands up (GET /commands/next) and answers (POST /commands/<id>/result {ok, result, error}). POST /commands/<id>/cancel takes a queued command out of
  the queue and marks a running one cancelling, which the app stops at its next check. One thread: a poll answers at once.
  A source is {kind: access|excel|sqlserver|dsn|odbc|oledb, ...} with path, password,
  server, database, user, dsn or connectionString depending on the kind, or {kind: mysql|mariadb|postgres, host, port, database,
  user, password} with tls (mysql, mariadb) or sslmode (postgres). sqlserver takes tls too: auto (the default: another computer is
  reached encrypted, with the server's certificate checked, and this computer as it stands) or trust (encrypted, and the certificate
  taken as it is). A connectionString for Microsoft's ODBC driver that says nothing of Encrypt gets the same default. This bridge reaches those through an installed ODBC driver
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
  With -Folder PATH (as --folder in the Python bridge: a storage place for the app's datasets, for a browser that cannot open a
  folder itself): POST /folder/list {trash}, /folder/read {name, trash}, /folder/write {name, bytes (base64)}, /folder/trash {name},
  /folder/restore {name}, /folder/purge {name} (only from the trash, the subfolder Papperskorg), files up to -MaxFolderMb (default
  512). Only the folder named at the start, on a drive of this computer: a name is a file name in it, never a path, a device's name
  or a link, and the page is told the folder's name but not where it lies. Without the parameter these answer 403.
  With -Chat (what tools\start-bridge.cmd gives) an AI chat on this computer reaches the app: -AllowCommands, and the app opens in the
  browser with a link whose code is given for the token once, within two minutes (POST /pair {code} -> {token}). An AI program connects
  over MCP (Streamable HTTP, POST /mcp) with a key of its own that opens nothing else (GET /chat -> {url, key, clients}, for the app);
  /mcp refuses every request that has an Origin, so no page reaches it. -App ADDRESS names the app, -NoBrowser only prints the link.
  A call that takes longer than -McpWait seconds (50) gets the number of its run, and read_run and stop_run take it from there.
  With -DwgConverter "COMMAND" (as --dwg-converter in the Python bridge): POST /convert {bytes (base64)} -> {bytes (base64), size,
  code} turns a DWG drawing into DXF with a converter that the user has installed. The command is the user's own: a program and its
  arguments, where {in} is the DWG file, {out} the DXF file, {infolder} and {outfolder} their folders; without any of them the two
  files are put last. It runs without a shell (never a batch file) in a folder of its own that is removed afterwards; the page sends
  only the drawing's bytes. Without the parameter it answers 403. While it runs (at most five minutes) the bridge answers nothing else.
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
  [string]$QGIS = "",
  [string]$Folder = "",
  [int]$MaxFolderMb = 512,
  [string]$DwgConverter = "",
  [switch]$Chat,
  [string]$App = "",
  [switch]$NoBrowser,
  [double]$McpWait = 50
)
$ErrorActionPreference = "Stop"
if ($Chat) { $AllowCommands = [switch]$true }
$Version = "2.17.0"
# ---- the user's own DWG converter (-DwgConverter) ----
# The command is split once, at spaces outside double quotes, and its program is found before the bridge starts.
$Converter = $null
if ($DwgConverter -ne "") {
  $words = @([regex]::Matches($DwgConverter, '(?:[^\s"]|"[^"]*")+') | ForEach-Object { $_.Value.Replace('"', '') })
  $exe = $null
  if ($words.Count -gt 0 -and $words[0] -ne "") {
    if (Test-Path -LiteralPath $words[0] -PathType Leaf) { $exe = (Resolve-Path -LiteralPath $words[0]).ProviderPath }
    else { $cmd = @(Get-Command $words[0] -CommandType Application -ErrorAction SilentlyContinue); if ($cmd.Count -gt 0) { $exe = $cmd[0].Path } }
  }
  if (-not $exe) { Write-Output ("-DwgConverter: programmet hittades inte: " + $(if ($words.Count -gt 0) { $words[0] } else { "" })); exit 1 }
  if ($exe -notmatch '(?i)\.(exe|com)$') { Write-Output ("-DwgConverter: ange programmet självt, inte en skriptfil: " + $exe); exit 1 }
  $rest = @($words | Select-Object -Skip 1)
  if (@($rest | Where-Object { $_ -cmatch '\{(in|out|infolder|outfolder)\}' }).Count -eq 0) { $rest += @("{in}", "{out}") }
  $Converter = @{ Exe = $exe; Rest = $rest; MaxBytes = 256MB; MaxOut = 512MB; Seconds = 300 }
}
# ---- the folder for the app's datasets (-Folder) ----
# Checked before the bridge starts: a folder that exists, on a drive of this computer (no \\server\share, no \\?\ or \\.\ path).
$Store = $null
if ($Folder -ne "") {
  $given = $null
  if ($Folder -notmatch '^[\\/]{2}') { try { $given = Get-Item -LiteralPath $Folder -Force } catch { } }
  if ($null -eq $given -or $given -isnot [IO.DirectoryInfo] -or $given.FullName -notmatch '^[A-Za-z]:\\') { Write-Output ("-Folder: mappen finns inte på datorn: " + $Folder); exit 1 }
  $Store = @{ Root = $given.FullName; Name = $given.Name; Trash = "Papperskorg"; MaxBytes = [long][Math]::Min([Math]::Max(1, $MaxFolderMb), 1024) * 1MB }
}
# MySQL, MariaDB and PostgreSQL go through the ODBC driver installed for this process's bitness, when there is one.
$OdbcNames = @()
try { $OdbcNames = @(Get-OdbcDriver -Platform $(if ([Environment]::Is64BitProcess) { "64-bit" } else { "32-bit" }) | ForEach-Object { [string]$_.Name }) } catch { }
# PowerShell on Linux and macOS has no Get-OdbcDriver: unixODBC lists its drivers, [name] by [name].
if ($OdbcNames.Count -eq 0 -and (Get-Command odbcinst -CommandType Application -ErrorAction SilentlyContinue)) { $OdbcNames = @(odbcinst -q -d | ForEach-Object { ([string]$_).Trim().Trim("[", "]") } | Where-Object { $_ -ne "" }) }
function Find-Driver([string[]]$patterns) {
  foreach ($p in $patterns) { $hit = @($OdbcNames | Where-Object { $_ -match $p } | Sort-Object -Descending); if ($hit.Count -gt 0) { return $hit[0] } }
  return $null
}
$OdbcFor = @{
  mysql = Find-Driver @('^MySQL ODBC .*Unicode', '^MySQL ODBC', '^MariaDB')
  mariadb = Find-Driver @('^MariaDB', '^MySQL ODBC .*Unicode', '^MySQL ODBC')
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
function New-Secret([int]$size) {
  # Never one that begins with a dash: after an option on a command line it is read as another option.
  do {
    $bytes = New-Object byte[] $size
    (New-Object System.Security.Cryptography.RNGCryptoServiceProvider).GetBytes($bytes)
    $text = [Convert]::ToBase64String($bytes).Replace("+", "-").Replace("/", "_").TrimEnd("=")
  } while ($text.StartsWith("-"))
  return $text
}
if ($Token -eq "") { $Token = New-Secret 18 }
$listener = New-Object System.Net.HttpListener
$prefix = "http://127.0.0.1:$Port/"
$listener.Prefixes.Add($prefix)
try { $listener.Start() } catch { Write-Output ("Kunde inte lyssna på " + $prefix + " (" + $_.Exception.Message + "). Bryggan kanske redan är igång i ett annat fönster; annars prova en annan port med -Port."); exit 1 }
Write-Output ("Dataspatium-databasbrygga " + $Version + " lyssnar på " + $prefix)
Write-Output ("Token: " + $Token)
Write-Output "Klistra in adressen och token i appen under Inhämta -> Databas via bryggan. Stäng fönstret för att stoppa."
if ($AllowHosts.Count -gt 0) { Write-Output ("Hämtar via bryggan från: " + ($AllowHosts -join ", ")) }
if ($AllowWrite) { Write-Output "Skrivning TILLÅTEN (-AllowWrite); varje skrivning kräver ändå godkännande i appen." } else { Write-Output "Skrivskyddad: bara SELECT." }
if ($Store) { Write-Output ("Lagringsplats (-Folder): appen kan spara datamängder i " + $Store.Root + " och flytta dem till dess undermapp " + $Store.Trash + ".") }
if ($Converter) { Write-Output ("DWG till DXF (-DwgConverter): appen kan skicka en ritning till " + $Converter.Exe + " " + ($Converter.Rest -join " ")) }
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
# An argument as a Windows program reads it: quoted, with the backslashes before a quote doubled.
function ConvertTo-Argument([string]$s) { return '"' + [regex]::Replace($s, '(\\+)$', '$1$1') + '"' }
# One drawing through the user's own converter (-DwgConverter): only its bytes come from the page.
# Gives the answer, sent once the folder of the call is gone.
function Convert-Drawing([string]$fileBytes) {
  $data = $null
  try { $data = [Convert]::FromBase64String($fileBytes) } catch { return @{ status = 400; result = @{ error = "Filen ska vara base64" } } }
  if ($data.Length -lt 6 -or [Text.Encoding]::ASCII.GetString($data, 0, 6) -cnotmatch '^AC10[0-9][0-9]$') { return @{ status = 400; result = @{ error = "Filen är ingen DWG-ritning" } } }
  $root = Join-Path ([IO.Path]::GetTempPath()) ("dataspatium-dwg-" + [Guid]::NewGuid().ToString("N"))
  try {
    [void](New-Item -ItemType Directory -Path $root)
    $root = (Resolve-Path -LiteralPath $root).ProviderPath
    $where = @{ infolder = (Join-Path $root "in"); outfolder = (Join-Path $root "ut") }
    [void](New-Item -ItemType Directory -Path $where.infolder); [void](New-Item -ItemType Directory -Path $where.outfolder)
    $where["in"] = Join-Path $where.infolder "ritning.dwg"; $where["out"] = Join-Path $where.outfolder "ritning.dxf"
    [IO.File]::WriteAllBytes($where["in"], $data)
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $Converter.Exe; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.WorkingDirectory = $root
    $psi.Arguments = @($Converter.Rest | ForEach-Object { ConvertTo-Argument ([regex]::Replace($_, '\{(in|out|infolder|outfolder)\}', { param($m) $where[$m.Groups[1].Value] })) }) -join " "
    try { $proc = [System.Diagnostics.Process]::Start($psi) } catch { return @{ status = 500; result = @{ error = ("Omvandlaren kunde inte startas: " + $_.Exception.Message) } } }
    if (-not $proc.WaitForExit($Converter.Seconds * 1000)) {
      try { $proc.Kill(); [void]$proc.WaitForExit(5000) } catch { }
      return @{ status = 504; result = @{ error = ("Omvandlaren blev inte klar på " + $Converter.Seconds + " sekunder och avbröts") } }
    }
    $made = @(@($where["out"]) + @(Get-ChildItem -LiteralPath $where.outfolder -File -Force | Where-Object { $_.Extension -ieq ".dxf" } | Sort-Object Name | ForEach-Object { $_.FullName }) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | ForEach-Object { Get-Item -LiteralPath $_ -Force } | Where-Object { $_.Length -gt 0 -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) })
    if ($made.Count -eq 0) { return @{ status = 422; result = @{ error = ("Omvandlaren lämnade ingen DXF-fil (slutkod " + $proc.ExitCode + ")") } } }
    if ($made[0].Length -gt $Converter.MaxOut) { return @{ status = 413; result = @{ error = "DXF-filen är större än 512 MB" } } }
    return @{ status = 200; result = @{ bytes = [Convert]::ToBase64String([IO.File]::ReadAllBytes($made[0].FullName)); size = $made[0].Length; code = $proc.ExitCode } }
  } finally {
    # What a stopped converter had started ends a moment after it, and Windows keeps the folder it stands in until then.
    for ($i = 0; $i -lt 40 -and (Test-Path -LiteralPath $root); $i++) {
      Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
      if (Test-Path -LiteralPath $root) { Start-Sleep -Milliseconds 50 }
    }
  }
}
function Invoke-Convert($ctx, [string]$fileBytes) { $r = Convert-Drawing $fileBytes; Send-Json $ctx $r.status $r.result }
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

# ---- the folder for the app's datasets (-Folder), with the same calls and rules as the Python bridge's --folder ----
# Whether what lies at a path is a link to somewhere else. A cloud drive's files are reparse points too, but no links.
function Test-Link([string]$path) {
  $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
  return ($null -ne $item -and (@("SymbolicLink", "Junction") -contains [string]$item.LinkType))
}
# The full path of a file name in the folder or its trash, or $null: only letters, digits, space, . _ - ( ), never a path, a hidden
# name, the trash itself, a name Windows would change (ending in a dot or a space) or one it reads as a device (CON, NUL.txt).
function Get-StorePath([string]$name, [bool]$trash) {
  if ($name -notmatch '\A[\w .()\-]{1,160}\z' -or $name -match '\A\.|[. ]\z' -or $name -eq $Store.Trash) { return $null }
  if ($name -match '(?i)\A(con|prn|aux|nul|conin\$|conout\$|com[0-9\u00B9\u00B2\u00B3]|lpt[0-9\u00B9\u00B2\u00B3]) *(\.|\z)') { return $null }
  $base = Get-StoreFolder $trash
  $full = [IO.Path]::GetFullPath([IO.Path]::Combine($base, $name))
  if ([IO.Path]::GetFileName($full) -cne $name -or [IO.Path]::GetDirectoryName($full).TrimEnd('\') -ne $base.TrimEnd('\')) { return $null }
  if ((Test-Link $full) -or (Test-Path -LiteralPath $full -PathType Container)) { return $null }
  return $full
}
# The folder, or its trash; a trash that is a link would lead out of the folder and is refused.
function Get-StoreFolder([bool]$trash) {
  if (-not $trash) { return $Store.Root }
  $bin = [IO.Path]::Combine($Store.Root, $Store.Trash)
  if (Test-Link $bin) { throw "Papperskorgen är en länk ut ur mappen och används inte" }
  return $bin
}
function Move-StoreFile([string]$from, [string]$to) {
  if ([IO.File]::Exists($to)) { [IO.File]::Replace($from, $to, [NullString]::Value) } else { [IO.File]::Move($from, $to) }
}
function Invoke-StoreRoute($ctx, $method, $path, $body, [string]$fileBytes) {
  $action = if ($method -eq "POST") { $path.Substring(8) } else { "" }
  if (@("list", "read", "write", "trash", "restore", "purge") -cnotcontains $action) { Send-Json $ctx 404 @{ error = "Okänd sökväg " + $path }; return }
  $tooLarge = "Filen är större än " + [string]($Store.MaxBytes / 1MB) + " MB"
  $name = [string]$body.name
  $wantTrash = ($body.trash -eq $true)
  if ($action -eq "list") {
    $files = New-Object System.Collections.ArrayList
    $dir = Get-StoreFolder $wantTrash
    if ([IO.Directory]::Exists($dir)) {
      foreach ($f in @(Get-ChildItem -LiteralPath $dir -File -Force | Sort-Object Name)) {
        if ($null -eq (Get-StorePath $f.Name $wantTrash)) { continue }
        [void]$files.Add(@{ name = $f.Name; size = $f.Length; mtime = [long]($f.LastWriteTimeUtc - [DateTime]"1970-01-01").TotalMilliseconds })
      }
    }
    Send-Json $ctx 200 @{ files = $files.ToArray() }; return
  }
  $from = Get-StorePath $name ($action -eq "restore" -or $action -eq "purge" -or ($action -eq "read" -and $wantTrash))
  if ($null -eq $from) { Send-Json $ctx 400 @{ error = "Ogiltigt filnamn: bara ett namn i mappen, ingen sökväg" }; return }
  if ($action -eq "write") {
    $data = $null
    # Bytes that were base64 have been taken out of the body before this (an empty text is left there).
    if ($body.bytes -isnot [string] -or $body.bytes -ne "") { Send-Json $ctx 400 @{ error = "Filen ska vara base64" }; return }
    try { $data = [Convert]::FromBase64String($fileBytes) } catch { Send-Json $ctx 400 @{ error = "Filen ska vara base64" }; return }
    if ($data.Length -gt $Store.MaxBytes) { Send-Json $ctx 413 @{ error = $tooLarge }; return }
    # Whole or not at all: into a new file beside it (never one that is there, which could be a link), then in its place.
    $tmp = [IO.Path]::Combine($Store.Root, "." + [Guid]::NewGuid().ToString("N") + ".skrivs")
    try {
      $fs = New-Object IO.FileStream($tmp, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
      try { $fs.Write($data, 0, $data.Length) } finally { $fs.Close() }
      Move-StoreFile $tmp $from
    } finally { if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) } }
    Send-Json $ctx 200 @{ name = $name; size = $data.Length }; return
  }
  if (-not [IO.File]::Exists($from)) { Send-Json $ctx 404 @{ error = $(if ($action -eq "purge") { "Filen finns inte i papperskorgen: " } else { "Filen finns inte: " }) + $name }; return }
  if ($action -eq "read") {
    if ((New-Object IO.FileInfo($from)).Length -gt $Store.MaxBytes) { Send-Json $ctx 413 @{ error = $tooLarge }; return }
    Send-Text $ctx 200 ('{"name":' + (ConvertTo-Json $name -Compress) + ',"bytes":"' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($from)) + '"}'); return
  }
  if ($action -eq "purge") { [IO.File]::Delete($from); Send-Json $ctx 200 @{ name = $name; purged = $true }; return }
  $toTrash = ($action -eq "trash")
  $to = Get-StorePath $name $toTrash
  if ($null -eq $to) { Send-Json $ctx 400 @{ error = "Ogiltigt filnamn: bara ett namn i mappen, ingen sökväg" }; return }
  if ($toTrash) { [void][IO.Directory]::CreateDirectory((Get-StoreFolder $true)) }
  Move-StoreFile $from $to
  Send-Json $ctx 200 @{ name = $name; trash = $toTrash }
}

# ---- the command queue (-AllowCommands): programs on this computer -> the app that has Styrning utifrån on ----
$Commands = @{ Catalog = $null; Seen = [DateTime]::MinValue; Queue = New-Object System.Collections.ArrayList; Items = @{}; Seq = 0; Swept = [DateTime]::UtcNow }
function Test-CommandsConnected() { return (($null -ne $Commands.Catalog) -and (((Get-Date) - $Commands.Seen).TotalSeconds -lt 90)) }
# {name, version, session} of a program, by what it says itself (session: one connection of it, no secret): without control characters, and short.
function Get-Client($info) {
  $clean = { param($x) $x = ([string]$x -replace '[\p{C}]', '').Trim(); if ($x.Length -gt 60) { $x.Substring(0, 60) } else { $x } }
  $name = & $clean $info.title; if ($name -eq "") { $name = & $clean $info.name }
  return @{ name = $name; version = (& $clean $info.version); session = (& $clean $info.session) }
}
function Add-Command($name, $commandArgs, $client) {
  if (-not (Test-CommandsConnected)) { return @{ status = 409; error = "Ingen app är ansluten: öppna Dataspatium, anslut bryggan och slå på Styrning utifrån under Hantera -> Internetåtkomst" } }
  if ($Commands.Queue.Count -ge 100) { return @{ status = 429; error = "Kön är full" } }
  $name = ([string]$name).Trim()
  if ($name -eq "") { return @{ status = 400; error = "Ange name" } }
  $Commands.Seq++
  $id = "c" + $Commands.Seq + "-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
  if ($null -eq $commandArgs) { $commandArgs = @{} }
  $Commands.Items[$id] = @{ id = $id; name = $name; args = $commandArgs; client = $client; state = "queued"; ok = $null; result = $null; error = $null; cancelled = $false; at = [DateTime]::UtcNow; done = $null; owner = "" }
  [void]$Commands.Queue.Add($id)
  return @{ status = 202; id = $id }
}
function Stop-Command($it) {
  if ($it.state -eq "queued") { $Commands.Queue.Remove($it.id); $it.state = "cancelled"; $it.cancelled = $true; $it.ok = $false; $it.error = "Avbrutet"; $it.done = [DateTime]::UtcNow; Complete-Mcp $it }
  elseif ($it.state -eq "running") { $it.state = "cancelling" }
}
function Invoke-CommandRoute($ctx, $method, $path, $body) {
  if ($method -eq "GET" -and $path -eq "/commands/catalog") { Send-Json $ctx 200 @{ connected = (Test-CommandsConnected); commands = $(if ($null -eq $Commands.Catalog) { @() } else { @($Commands.Catalog) }); queued = $Commands.Queue.Count }; return }
  if ($method -eq "GET" -and $path -eq "/commands/next") {
    $Commands.Seen = Get-Date
    # The app runs one command at a time and answers before it asks for the next: one still running was lost with its page.
    foreach ($it in @($Commands.Items.Values)) { if ($it.state -eq "running" -or $it.state -eq "cancelling") { $it.state = "done"; $it.ok = $false; $it.error = $McpSays.Lost; $it.done = [DateTime]::UtcNow; Complete-Mcp $it } }
    if ($Commands.Queue.Count -gt 0) {
      $id = [string]$Commands.Queue[0]; $Commands.Queue.RemoveAt(0)
      $it = $Commands.Items[$id]; $it.state = "running"
      Send-Json $ctx 200 @{ id = $id; name = $it.name; args = $it.args; client = $it.client; clients = @(Get-McpClients) } 30
    } else { Send-Json $ctx 200 @{ clients = @(Get-McpClients) } }
    return
  }
  if ($method -eq "POST" -and $path -eq "/commands/catalog") { $Commands.Catalog = @($body.commands); $Commands.Seen = Get-Date; Send-Json $ctx 200 @{ registered = $Commands.Catalog.Count }; return }
  if ($method -eq "POST" -and $path -eq "/commands") {
    $added = Add-Command $body.name $body.args (Get-Client $body.client)
    if ($added.error) { Send-Json $ctx $added.status @{ error = $added.error } } else { Send-Json $ctx 202 @{ id = $added.id; state = "queued" } }
    return
  }
  if ($method -eq "POST" -and $path -like "/commands/*/result") {
    $id = $path.Substring(10); $id = $id.Substring(0, $id.Length - 7)
    $it = $Commands.Items[$id]
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänt kommando " + $id }; return }
    $it.cancelled = ($it.state -eq "cancelling")
    $it.state = "done"; $it.ok = [bool]$body.ok; $it.result = $body.result; $it.error = $body.error; $it.done = [DateTime]::UtcNow; $Commands.Seen = Get-Date
    Complete-Mcp $it
    Send-Json $ctx 200 @{ id = $id; state = "done" }
    return
  }
  if ($method -eq "POST" -and $path -like "/commands/*/cancel") {
    $id = $path.Substring(10); $id = $id.Substring(0, $id.Length - 7)
    $it = $Commands.Items[$id]
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänt kommando " + $id }; return }
    if ($it.state -eq "queued") { Stop-Command $it; Send-Json $ctx 200 @{ id = $id; state = "cancelled" }; return }
    if ($it.state -eq "running" -or $it.state -eq "cancelling") { $it.state = "cancelling"; Send-Json $ctx 202 @{ id = $id; state = "cancelling" }; return }
    Send-Json $ctx 409 @{ error = "Kommandot är redan klart"; id = $id; state = $it.state }
    return
  }
  if ($method -eq "GET" -and $path -like "/commands/*") {
    $id = $path.Substring(10)
    $it = $Commands.Items[$id]
    if ($null -eq $it) { Send-Json $ctx 404 @{ error = "Okänt kommando " + $id }; return }
    if ($ctx.Request.Headers["Origin"]) { $Commands.Seen = Get-Date } # the app, about the command it runs: it is there, however long that takes
    Send-Json $ctx 200 @{ id = $it.id; name = $it.name; state = $it.state; ok = $it.ok; result = $it.result; error = $it.error; cancelled = [bool]$it.cancelled }
    return
  }
  Send-Json $ctx 404 @{ error = "Okänd sökväg " + $path }
}

# ---- an AI chat (-Chat): MCP over HTTP with a key of its own, and the one-time code of the link that opens the app ----
$Mcp = @{ Key = (New-Secret 18); Sessions = [ordered]@{}; Waits = (New-Object System.Collections.ArrayList); Seconds = $McpWait; StopSeconds = 10; MaxBytes = 16MB; Versions = @("2025-06-18", "2025-03-26", "2024-11-05") }
$McpWords = "The tools are the commands of the Dataspatium app open on this computer. Read with list_datasets, describe_dataset, read_rows and run_sql before changing anything; a tool that changes something waits until the person has approved it in the app. A tool that takes long answers with the number of its run: read_run gives its answer later, and stop_run stops it."
$McpSays = @{
  Running = "The command still runs, or waits for the person's answer in the app. Call read_run with this number for its answer, or stop_run to stop it."
  Silent = "The app has not been heard from for a while: it may be closed, or busy with the command. "
  Lost = "The app was closed, loaded anew or disconnected while the command ran, so its answer is gone. Look at the data to see whether it was done."
  NoRun = "This connection has no run with that number"
}
$McpRunTools = @(
  @{ name = "read_run"; description = "The answer of a command that took long, by the number of its run. It waits a while for the answer, and says so when the command still runs."; readOnly = $true },
  @{ name = "stop_run"; description = "Stops a command that still runs or waits, by the number of its run. A change is made whole or not at all; the steps of a plan or a flow that were done stay, and the answer names them."; readOnly = $false }
)
# The most base64 characters of a picture in an answer, and how each kind of picture begins.
$MaxPicture = 1000000
$Pictures = @{ "image/png" = "iVBORw0KGgo"; "image/jpeg" = "/9j/"; "image/webp" = "UklGR" }
$Pairing = @{ Code = ""; Until = [DateTime]::MinValue; Page = "" }
# Every character is compared, so that the time says nothing of how far a guess was right.
function Test-Same([string]$a, [string]$b) {
  if ($a.Length -ne $b.Length) { return $false }
  $d = 0; for ($i = 0; $i -lt $a.Length; $i++) { $d = $d -bor ([int]$a[$i] -bxor [int]$b[$i]) }
  return ($d -eq 0)
}
function Remove-LinkPage() { if ($Pairing.Page -ne "") { Remove-Item -LiteralPath $Pairing.Page -Recurse -Force -ErrorAction SilentlyContinue; $Pairing.Page = "" } }
# The app opened with a new one-time link. Windows drops what stands after # in a file's address, so a page of one line goes there; it is removed when its code no longer holds.
function Open-App() {
  Remove-LinkPage
  $Pairing.Code = New-Secret 18; $Pairing.Until = [DateTime]::UtcNow.AddSeconds(120)
  $address = $App
  if ($address -eq "") {
    $root = Split-Path -Parent $PSScriptRoot
    $address = $(if ($root -and (Test-Path -LiteralPath (Join-Path $root "src\boot.js"))) { ([Uri](Join-Path $root "index.html")).AbsoluteUri } else { "https://marwiss.github.io/Dataspatium/" })
  }
  $link = $address.Split("#")[0] + "#/hantera/bryggan?port=" + $Port + "&kod=" + $Pairing.Code
  $opened = $false
  if (-not $NoBrowser) {
    try {
      $target = $link
      if ($link -like "file:*") {
        $dir = Join-Path ([IO.Path]::GetTempPath()) ("dataspatium-" + [Guid]::NewGuid().ToString("N"))
        [void][IO.Directory]::CreateDirectory($dir); $Pairing.Page = $dir
        $target = Join-Path $dir "dataspatium.html"
        $quoted = ($link | ConvertTo-Json -Compress).Replace("<", "\u003c")
        [IO.File]::WriteAllText($target, '<!DOCTYPE html><meta charset="utf-8"><title>Dataspatium</title><script>location.replace(' + $quoted + ')</script>', (New-Object Text.UTF8Encoding $false))
      }
      Start-Process $target; $opened = $true
    } catch { }
  }
  if ($opened) { Write-Host "Appen öppnas i din webbläsare. Har du den i en annan webbläsare, öppna länken där i stället (gäller en gång, i två minuter):" }
  else { Write-Host "Öppna länken i webbläsaren där du har appen (gäller en gång, i två minuter):" }
  Write-Host $link
  Write-Host "Tryck Enter här för en ny länk, till exempel när appen har laddats om. Stäng fönstret för att stoppa bryggan."
}
# Between two requests: Enter in the window gives a new link, an old link's page goes, and a call nobody answered in time is given up.
function Invoke-Idle() {
  if ($Chat) {
    try { while ([Console]::KeyAvailable) { if ([Console]::ReadKey($true).Key -eq "Enter") { Open-App } } } catch { }
    if ([DateTime]::UtcNow -gt $Pairing.Until) { Remove-LinkPage }
  }
  $now = [DateTime]::UtcNow
  foreach ($w in @($Mcp.Waits)) {
    if ($now -le $w.until) { continue }
    $it = $w.it; $Mcp.Waits.Remove($w)
    # Longer than a program waits: it gets the number of the run, and asks for the answer with read_run.
    $state = $(if ($w.kind -eq "stop" -or $it.state -eq "cancelling") { "stopping" } else { $it.state })
    $words = $(if ($w.kind -eq "stop") { "The app stops it as soon as what it is doing is whole. Call read_run to see how it ended." } elseif (Test-CommandsConnected) { $McpSays.Running } else { $McpSays.Silent + $McpSays.Running })
    Send-McpContent $w.ctx $w.id $true @{ run = $it.id; state = $state; message = $words } $null
  }
  # What is done goes after a while, and the oldest first when they are many; what waits or runs stays while the app is there.
  if (($now - $Commands.Swept).TotalSeconds -lt 30) { return }
  $Commands.Swept = $now
  $done = @($Commands.Items.Values | Where-Object { $null -ne $_.done } | Sort-Object { $_.done } -Descending)
  for ($i = 0; $i -lt $done.Count; $i++) { if ($i -ge 100 -or ($now - $done[$i].done).TotalSeconds -gt 1800) { $Commands.Items.Remove($done[$i].id) } }
  foreach ($it in @($Commands.Items.Values)) {
    $age = ($now - $it.at).TotalSeconds
    if ($null -eq $it.done -and ($age -gt 21600 -or ($age -gt 600 -and -not (Test-CommandsConnected)))) { $Commands.Queue.Remove($it.id); $Commands.Items.Remove($it.id) }
  }
}
function Get-McpClients() { return @($Mcp.Sessions.Values | ForEach-Object { $_.name } | Sort-Object -Unique) }
function Send-Mcp($ctx, $id, $result) { Send-Json $ctx 200 @{ jsonrpc = "2.0"; id = $id; result = $result } 40 }
function Send-McpError($ctx, $status, $id, [int]$code, $message) { Send-Json $ctx $status @{ jsonrpc = "2.0"; id = $id; error = @{ code = $code; message = $message } } }
# The answer of a command as MCP content: a picture ({image: {mime_type, base64, ...}}) is a picture and the rest text.
function Send-McpContent($ctx, $id, $ok, $result, $fault) {
  $content = @(); $image = $(if ($ok -and $null -ne $result -and $result -isnot [string] -and $result -isnot [array]) { $result.image } else { $null })
  if ($null -ne $image -and $image -isnot [string] -and $null -ne $image.base64) {
    $data = [string]$image.base64; $kind = [string]$image.mime_type
    if ($data.Length -gt $MaxPicture) { $ok = $false; $fault = "The picture is too large for an answer: " + $data.Length + " characters in base64, and at most " + $MaxPicture + " fit. Ask for a smaller one." }
    elseif (-not $Pictures.ContainsKey($kind) -or -not $data.StartsWith($Pictures[$kind], [StringComparison]::Ordinal) -or $data.Length % 4 -ne 0 -or $data -cnotmatch '\A[A-Za-z0-9+/]+={0,2}\z') { $ok = $false; $fault = "The app's answer has a picture that cannot be read" }
    else {
      $content += @{ type = "image"; data = $data; mimeType = $kind }
      $image.PSObject.Properties.Remove("base64")
      # The item keeps its picture, so that read_run can give it again.
      $text = ConvertTo-Json -InputObject $result -Depth 40 -Compress
      $image | Add-Member -NotePropertyName base64 -NotePropertyValue $data
    }
  }
  if ($content.Count -eq 0) { $value = $(if ($ok) { $result } else { @{ error = $fault } }); $text = $(if ($null -eq $value) { "null" } else { ConvertTo-Json -InputObject $value -Depth 40 -Compress }) }
  $content += @{ type = "text"; text = $text }
  try { Send-Mcp $ctx $id @{ content = @($content); isError = (-not $ok) } } catch { }
}
# The answers to the calls that wait for a command: this bridge has one thread, so a call is kept open and answered when the app has.
function Complete-Mcp($it) {
  foreach ($w in @($Mcp.Waits)) {
    if (-not [object]::ReferenceEquals($w.it, $it)) { continue }
    $Mcp.Waits.Remove($w)
    if ($w.kind -ne "stop") { Send-McpContent $w.ctx $w.id ([bool]$it.ok) $it.result $it.error }
    elseif ($it.ok) { Send-McpContent $w.ctx $w.id $true @{ run = $it.id; state = "finished"; message = "The command was done before it could be stopped. Call read_run for its answer." } $null }
    else { Send-McpContent $w.ctx $w.id $true @{ run = $it.id; state = "stopped"; message = [string]$it.error } $null }
  }
}
# A call that waits for a command: "call" the request that started it, which a cancel from the program names; "read" and "stop" stop nothing when taken back.
function Add-McpWait($ctx, $id, $it, $kind, $sid) {
  $slot = $(if ($kind -eq "call") { $sid + " " + (ConvertTo-Json -InputObject $id -Compress) } else { "" })
  [void]$Mcp.Waits.Add(@{ ctx = $ctx; id = $id; it = $it; kind = $kind; slot = $slot; until = [DateTime]::UtcNow.AddSeconds($(if ($kind -eq "stop") { $Mcp.StopSeconds } else { $Mcp.Seconds })) })
  if ($it.state -eq "done" -or $it.state -eq "cancelled") { Complete-Mcp $it }
}
# The connection ends, and with it what it started: nobody could read the answer or stop it any more.
function Close-McpSession($sid) {
  $Mcp.Sessions.Remove($sid)
  foreach ($it in @($Commands.Items.Values)) { if ($it.owner -ceq $sid) { Stop-Command $it } }
}
function Invoke-Mcp($ctx) {
  $req = $ctx.Request
  if (-not $AllowCommands) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -Chat eller -AllowCommands" }; return }
  if (-not (Test-Same ([string]$req.Headers["Authorization"]) ("Bearer " + $Mcp.Key))) { $ctx.Response.AddHeader("WWW-Authenticate", "Bearer"); Send-Json $ctx 401 @{ error = "Fel eller saknad nyckel" }; return }
  $sid = [string]$req.Headers["Mcp-Session-Id"]
  $known = ($sid -ne "" -and $Mcp.Sessions.Contains($sid))
  if ($req.HttpMethod -eq "DELETE") { if ($known) { Close-McpSession $sid }; Send-Json $ctx $(if ($known) { 200 } else { 404 }) @{}; return }
  if ($req.HttpMethod -ne "POST") { $ctx.Response.Headers.Add("Allow", "POST, DELETE"); Send-Json $ctx 405 @{ error = "Bara POST" }; return }
  if ($req.ContentLength64 -lt 0 -or $req.ContentLength64 -gt $Mcp.MaxBytes) { Send-Json $ctx 413 @{ error = "Begäran är för stor" }; return }
  $sr = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8); $text = $sr.ReadToEnd(); $sr.Close()
  $msg = $null; try { $msg = $text | ConvertFrom-Json } catch { Send-McpError $ctx 400 $null -32700 "Parse error"; return }
  if ($text.TrimStart() -notlike "{*") { Send-McpError $ctx 400 $null -32600 "One JSON-RPC message per request"; return }
  $id = $msg.id; $method = [string]$msg.method
  if ($method -eq "initialize" -and $null -ne $id) {
    $wanted = [string]$msg.params.protocolVersion
    $who = Get-Client $msg.params.clientInfo; if ($who.name -eq "") { $who.name = "MCP" }
    while ($Mcp.Sessions.Count -ge 50) { Close-McpSession (@($Mcp.Sessions.Keys)[0]) }
    $who.session = [Guid]::NewGuid().ToString("N").Substring(0, 16) # tells this connection from another of the same name in the app; it opens nothing
    $sid = New-Secret 18; $Mcp.Sessions[$sid] = $who
    $ctx.Response.Headers.Add("Mcp-Session-Id", $sid)
    Send-Mcp $ctx $id @{ protocolVersion = $(if ($Mcp.Versions -ccontains $wanted) { $wanted } else { $Mcp.Versions[0] }); capabilities = @{ tools = @{ listChanged = $false } }; serverInfo = @{ name = "dataspatium"; version = $Version }; instructions = $McpWords }
    return
  }
  # The bridge was started again: 404 makes the program begin a new session (MCP, Streamable HTTP).
  if (-not $known) { Send-McpError $ctx $(if ($sid -eq "") { 400 } else { 404 }) $id -32001 "Unknown session: initialize first"; return }
  if ($null -eq $id) {
    if ($method -eq "notifications/cancelled") {
      $slot = $sid + " " + (ConvertTo-Json -InputObject $msg.params.requestId -Compress)
      foreach ($w in @($Mcp.Waits)) { if ($w.slot -ceq $slot) { Stop-Command $w.it } }
    }
    $ctx.Response.StatusCode = 202; $ctx.Response.ContentLength64 = 0; $ctx.Response.OutputStream.Close(); return
  }
  if ($method -eq "ping") { Send-Mcp $ctx $id @{}; return }
  if ($method -eq "tools/list") {
    $tools = @(foreach ($c in @($Commands.Catalog)) {
      if ($null -eq $c -or $c.name -eq "read_run" -or $c.name -eq "stop_run") { continue }
      @{ name = $c.name; description = [string]$c.description + $(if ($c.writes) { " Changes the app: the person approves it in the app before it runs." } else { "" }); inputSchema = $(if ($c.parameters) { $c.parameters } else { @{ type = "object"; properties = @{} } }); annotations = @{ readOnlyHint = (-not $c.writes) } }
    }) + @(foreach ($c in $McpRunTools) {
      @{ name = $c.name; description = $c.description; inputSchema = @{ type = "object"; properties = @{ run = @{ type = "string"; description = "the number of the run, as the command's answer gave it" } }; required = @("run") }; annotations = $(if ($c.readOnly) { @{ readOnlyHint = $true } } else { @{ readOnlyHint = $false; destructiveHint = $false } }) }
    })
    Send-Mcp $ctx $id @{ tools = $tools }
    return
  }
  if ($method -eq "tools/call") {
    $name = [string]$msg.params.name
    if ($name -ceq "read_run" -or $name -ceq "stop_run") {
      $it = $Commands.Items[[string]$msg.params.arguments.run]
      if ($null -eq $it -or $it.owner -cne $sid) { Send-McpContent $ctx $id $false $null $McpSays.NoRun; return }
      if ($name -ceq "stop_run") { Stop-Command $it; Add-McpWait $ctx $id $it "stop" $sid } else { Add-McpWait $ctx $id $it "read" $sid }
      return
    }
    $added = Add-Command $name $msg.params.arguments $Mcp.Sessions[$sid]
    if ($added.error) { Send-McpContent $ctx $id $false $null $added.error; return }
    $it = $Commands.Items[$added.id]; $it.owner = $sid
    Add-McpWait $ctx $id $it "call" $sid
    return
  }
  Send-McpError $ctx 200 $id -32601 ("Method not found: " + $method)
}
function Invoke-Pair($ctx) {
  $req = $ctx.Request
  if ($req.HttpMethod -ne "POST") { Send-Json $ctx 405 @{ error = "Bara POST" }; return }
  if ($req.ContentLength64 -lt 0 -or $req.ContentLength64 -gt 1024) { Send-Json $ctx 413 @{ error = "Begäran är för stor" }; return }
  $sr = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8); $text = $sr.ReadToEnd(); $sr.Close()
  $code = ""; try { $code = [string]($text | ConvertFrom-Json).code } catch { }
  if ($Pairing.Code -ne "" -and [DateTime]::UtcNow -lt $Pairing.Until -and (Test-Same $Pairing.Code $code)) { $Pairing.Code = ""; Send-Json $ctx 200 @{ token = $Token } }
  else { Send-Json $ctx 403 @{ error = "Länken har redan använts eller gått ut. Tryck Enter i bryggans fönster för en ny." } }
}

function Send-Json($ctx, $status, $obj, $depth = 8) {
  $json = $obj | ConvertTo-Json -Depth $depth -Compress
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
      $cs = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" + (Format-OleDbValue $source.path) + ";"
      if ($source.password) { $cs += "Jet OLEDB:Database Password=" + (Format-OleDbValue $source.password) + ";" }
      return @{ provider = "oledb"; cs = $cs }
    }
    "excel" {
      if (-not $source.path) { throw "Ange sökvägen till Excel-filen." }
      return @{ provider = "oledb"; cs = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" + (Format-OleDbValue $source.path) + ";Extended Properties=""Excel 12.0 Xml;HDR=YES;IMEX=1"";" }
    }
    "sqlserver" {
      if (-not $source.server) { throw "Ange servern." }
      # The builder quotes what would end or change a value.
      $b = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
      $mode = if ($source.tls) { ([string]$source.tls).ToLowerInvariant() } else { "auto" }
      if (@("auto", "trust") -notcontains $mode) { throw ("Okänt läge för kryptering: " + $mode) }
      $b["Server"] = [string]$source.server; $b["Connect Timeout"] = 15
      $b["Encrypt"] = ($mode -eq "trust") -or -not (Test-OwnComputer $source.server); $b["TrustServerCertificate"] = $mode -eq "trust"
      if ($source.database) { $b["Database"] = [string]$source.database }
      if ($source.user) { $b["User ID"] = [string]$source.user; $b["Password"] = [string]$source.password } else { $b["Integrated Security"] = $true }
      return @{ provider = "sqlclient"; cs = $b.ConnectionString }
    }
    "dsn" {
      if (-not $source.dsn) { throw "Ange DSN." }
      $cs = "DSN=" + (Format-OdbcValue $source.dsn) + ";"
      if ($source.user) { $cs += "Uid=" + (Format-OdbcValue $source.user) + ";Pwd=" + (Format-OdbcValue $source.password) + ";" }
      return @{ provider = "odbc"; cs = $cs }
    }
    "odbc" { if (-not $source.connectionString) { throw "Ange anslutningssträngen." }; return @{ provider = "odbc"; cs = (Get-EncryptedOdbc ([string]$source.connectionString)) } }
    "oledb" { if (-not $source.connectionString) { throw "Ange anslutningssträngen." }; return @{ provider = "oledb"; cs = $source.connectionString } }
    { $_ -eq "mysql" -or $_ -eq "mariadb" -or $_ -eq "postgres" } { return (Get-DriverConnectionInfo $source) }
    "mongodb" { throw "MongoDB nås bara genom Python-bryggan: installera drivrutinen med pip install pymongo och starta python tools/db_bridge.py." }
    default { throw ("Okänd källtyp: " + $source.kind) }
  }
}

# Whether an address of SQL Server names this computer: (local), ., localhost, LocalDB, 127.x or the computer's own name.
function Test-OwnComputer($server) {
  $text = ([string]$server).Trim().ToLowerInvariant() -replace '^(tcp|np|admin):', ''
  if ($text.StartsWith("lpc:")) { return $true } # shared memory
  $at = if ($text.StartsWith("\\")) { $text.Substring(2).Split("\")[0] } else { ($text -split '[\\,]')[0] }
  $at = $at.Trim()
  return (@("", ".", "(local)", "(localdb)", "localhost", "::1", "[::1]", [Environment]::MachineName.ToLowerInvariant()) -contains $at) -or $at -match '^127(\.\d{1,3}){3}$'
}

# A connection string of one's own to SQL Server on another computer that says nothing of encryption: encrypted, with the server's
# certificate checked. What the string says itself stands, and so does a string that names another driver, or a DSN.
function Get-EncryptedOdbc([string]$text) {
  $driver = $null; $other = $false
  foreach ($m in [regex]::Matches($text, '([^=;]+)=\s*(\{(?:[^}]|\}\})*\}|[^;]*)')) {
    $key = $m.Groups[1].Value.Trim().ToLowerInvariant(); $value = $m.Groups[2].Value.Trim().Trim("{", "}").Trim()
    if ($key -eq "encrypt") { return $text }
    if ($key -eq "driver" -and $null -eq $driver) { $driver = $value }
    if (@("server", "addr", "address", "network address") -contains $key -and -not (Test-OwnComputer $value)) { $other = $true }
  }
  if ($other -and $driver -match '^(ODBC Driver \d+ for SQL Server|SQL Server Native Client [\d.]+)$') { return "Encrypt=yes;" + $text }
  return $text
}

# A value in an OLE DB connection string: in quotes, so that a path is read as a path only and a password whole.
function Format-OleDbValue($value) { return '"' + ([string]$value).Replace('"', '""') + '"' }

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
    # The answer is fetched in pieces from a cursor in the database, not whole into this process.
    $cs += "SSLmode=" + $mode + ";UseDeclareFetch=1;Fetch=1000;BoolsAsChar=0;"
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

function Open-Connection($source, $write = $false) {
  $info = Get-ConnectionInfo $source
  $script:ReadTransaction = $null
  switch ($info.provider) {
    "oledb" { $cn = New-Object System.Data.OleDb.OleDbConnection($info.cs) }
    "odbc" {
      # Not a connection that a read has left behind for reuse: its session may still be read-only.
      if ($write) { [System.Data.Odbc.OdbcConnection]::ReleaseObjectPool() }
      $cn = New-Object System.Data.Odbc.OdbcConnection($info.cs)
    }
    "sqlclient" { $cn = New-Object System.Data.SqlClient.SqlConnection($info.cs) }
  }
  try { $cn.Open() } catch {
    $why = $_.Exception.Message
    $toSql = $info.provider -eq "sqlclient" -or ($info.provider -eq "odbc" -and $info.cs -match 'sql ?server')
    if (-not $toSql -or $why -notmatch 'certif|zertif|SSL Provider') { throw }
    $how = if ($info.provider -eq "sqlclient") { "välj under Kryptering att lita på certifikatet utan att pröva det" } else { "skriv TrustServerCertificate=yes i anslutningssträngen" }
    throw ("Serverns certifikat kunde inte prövas, så bryggan anslöt inte. Litar du ändå på servern, " + $how + ": då krypteras anslutningen, men ingen prövar att det är rätt server. (" + $why + ")")
  }
  return $cn
}

# A command on the connection, in the transaction of its read when there is one.
$ReadTransaction = $null
function New-Command($cn, [string]$sql) {
  $cmd = $cn.CreateCommand()
  $cmd.CommandText = $sql
  if ($null -ne $script:ReadTransaction) { $cmd.Transaction = $script:ReadTransaction }
  return $cmd
}

# What the database calls itself, also through ODBC and OLE DB.
function Get-Product($cn, $source) {
  $dialect = Get-Dialect $source
  if ($dialect) { return $dialect }
  try { return [string]$cn.GetSchema("DataSourceInformation").Rows[0]["DataSourceProductName"] } catch { return "" }
}

# Makes the reads on a connection harmless, whatever the words of a SELECT hide (a function that writes, a view that calls one): a
# read-only session where the database has one, otherwise a transaction that Close-Connection always rolls back. Returns how:
# "session", "rollback", "file" (Access and Excel, where a question can call nothing that writes) or "none", when neither can be had
# and only the check of the words is left.
function Protect-Read($cn, $source) {
  $product = Get-Product $cn $source
  if ($product -match 'mysql|mariadb|percona') {
    try { [void](New-Command $cn "SET SESSION TRANSACTION READ ONLY").ExecuteNonQuery(); return "session" } catch { }
  } elseif ($product -match 'postgres|enterprisedb|greenplum') {
    # A server that only speaks PostgreSQL's protocol may take the setting without heeding it.
    try {
      [void](New-Command $cn "SET default_transaction_read_only = on").ExecuteNonQuery()
      if ([string](New-Command $cn "SHOW transaction_read_only").ExecuteScalar() -eq "on") { return "session" }
    } catch { }
  }
  try { $script:ReadTransaction = $cn.BeginTransaction() } catch { return $(if (@("access", "excel") -contains $source.kind) { "file" } else { "none" }) }
  if ($product -match 'oracle') { try { [void](New-Command $cn "SET TRANSACTION READ ONLY").ExecuteNonQuery() } catch { } }
  return "rollback"
}

function Close-Connection($cn) {
  if ($null -ne $script:ReadTransaction) { try { $script:ReadTransaction.Rollback() } catch { }; $script:ReadTransaction = $null }
  $cn.Close()
}

# Identifier quoting per provider: [name] for OLE DB (Access, Excel) and SQL Server, `name` for MySQL and MariaDB, "name" for
# PostgreSQL and the driver's own quotes for other ODBC sources. schema.table from the table list is quoted part by part, but not in
# sources that are files, where a dot belongs to the name.
function Split-Name([string]$n) {
  $i = $n.IndexOf(".")
  if ($i -gt 0 -and $i -lt $n.Length - 1) { return @($n.Substring(0, $i), $n.Substring($i + 1)) }
  return @($n)
}
function Quote-Name($cn, $name, $source = $null) {
  $dialect = Get-Dialect $source
  if ($dialect) {
    $q = $(if ($dialect -eq "mysql") { '`' } else { '"' })
    return ((Split-Name $name | ForEach-Object { $q + $_.Replace($q, $q + $q) + $q }) -join ".")
  }
  if ($cn -is [System.Data.Odbc.OdbcConnection]) {
    $parts = $(if ((Get-Product $cn $source) -match 'text|excel|access|dbase|foxpro|paradox|sqlite') { @([string]$name) } else { Split-Name $name })
    $builder = New-Object System.Data.Odbc.OdbcCommandBuilder
    return (($parts | ForEach-Object { $builder.QuoteIdentifier($_, $cn) }) -join ".")
  }
  if ($cn -is [System.Data.SqlClient.SqlConnection]) { return ((Split-Name $name | ForEach-Object { "[" + $_.Replace("]", "]]") + "]" }) -join ".") }
  return "[" + ([string]$name).Replace("]", "]]") + "]"
}

# A statement that starts with SELECT or WITH but writes after all (a data-modifying WITH, SELECT ... INTO, FOR UPDATE) is a write;
# text in quotes is left out before the words are looked for.
# Quotes and comments are read from the left. Where the databases would not agree on what is text (a backslash in a string, # and
# --x, $$ strings, [names], nested comments, a quote that never ends) nothing is left out: rather a refused SELECT than a hidden write.
function Test-ReadOnly($sql) {
  $sql = [string]$sql
  if ($sql -match '/\*M?!') { return $false }
  $bare = [regex]::Replace($sql, "'(?:[^']|'')*'|""(?:[^""]|"""")*""|``(?:[^``]|````)*``|/\*[\s\S]*?\*/|--[^\r\n]*", { param($m) if ("'""``".Contains($m.Value.Substring(0, 1))) { "''" } else { " " } })
  $dialectal = "\\|#|\$\w*\$|--(?=[^\s-])|\[[^\]]*['""``][^\]]*\]|/\*(?:(?!\*/)[\s\S])*/\*"
  $text = $(if ($sql -match $dialectal -or $bare.Replace("''", "") -match "['""``]|/\*") { $sql } else { $bare })
  if ($text.Trim().TrimEnd(";", " ", "`t", "`r", "`n").Contains(";")) { return $false }
  $first = ($bare.Trim() -split "[\s(]+")[0].ToUpperInvariant()
  if ($text -match '\b(insert|update|delete|merge|upsert|truncate|drop|alter|create|grant|revoke|into|exec|execute|shutdown|commit|rollback|deny|dbcc|reconfigure)\b') { return $false }
  return ($first -eq "SELECT" -or $first -eq "WITH" -or $first -eq "VALUES")
}

# Whether a statement that reads may change something that its transaction does not cover: with a connection of its own, in the server's
# files, on another session, or with a step that is never taken back (a sequence). The names are looked for in quotes too, where a
# function's name may stand; PostgreSQL's names written with character codes are not read, so they count. The list is the Python
# bridge's (OUTSIDE). A database's own functions may do the same under any name; only an account that may not change anything holds.
$Outside = '\b(dblink\w*|lo_import|lo_export|pg_file_\w+|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile\w*|pg_switch_wal|pg_promote|pg_(?:create|drop)_\w*replication_slot|pg_logical_emit_message|pg_logical_slot_get\w*|pg_background_\w+|http_(?:post|put|patch|delete)|nextval|openrowset|openquery|opendatasource|utl_(?:file|http|tcp|smtp|mail)|dbms_(?:scheduler|job|pipe|alert)|httpuritype|spider_\w*direct_sql|spider_copy_tables|sys_exec|sys_eval|load_extension)\b|\bu&[''"]'
function Test-CallsOut($sql) {
  $sql = [string]$sql
  # SQL Server's step of a sequence; with comments in the statement, whatever stands between the three words.
  $next = $(if ($sql -match '/\*|--') { '\bnext\b[\s\S]*?\bvalue\b[\s\S]*?\bfor\b' } else { '\bnext\s+value\s+for\b' })
  return ($sql -match $Outside -or $sql -match $next)
}

# A message without the source's password and the secrets of a connection string or an address, with and without their quotes: a driver may repeat what it was given.
function Remove-Secret([string]$text, $source) {
  if ($null -eq $source) { return $text }
  $values = @([string]$source.password)
  $part = '(?i)(?:^|;)[^=;]*(?:pwd|passw|passphrase|pass phrase|secret|token|access ?key|account ?key|private ?key|authmechanismproperties)[^=;]*=\s*((?:\{(?:[^}]|\}\})*\}|"(?:[^"]|"")*"|''(?:[^'']|'''')*'')[^;]*|[^;]*)'
  foreach ($m in [regex]::Matches([string]$source.connectionString, $part)) {
    $v = $m.Groups[1].Value.Trim(); $values += $v
    if ($v -match '^(?:\{.*\}|".+"|''.+'')$') { $end = $v.Substring($v.Length - 1); $in = $v.Substring(1, $v.Length - 2); $values += $in; $values += $in.Replace($end + $end, $end) }
  }
  # An address (MongoDB, which only the Python bridge opens): its password and the options whose name says a secret, as written and decoded.
  $uri = [string]$source.uri
  $m = [regex]::Match($uri, '(?i)^[a-z][a-z0-9+.-]*://[^:@/?#]*:([^@/?#]*)@')
  if ($m.Success) { $values += $m.Groups[1].Value }
  foreach ($m in [regex]::Matches($uri, '(?i)[?&;][^=&;]*(?:pwd|passw|passphrase|secret|token|access ?key|account ?key|private ?key|authmechanismproperties)[^=&;]*=([^&;]*)')) {
    $values += $m.Groups[1].Value
    foreach ($p in [Uri]::UnescapeDataString($m.Groups[1].Value).Split(",")) { if ($p.Contains(":")) { $values += $p.Substring($p.IndexOf(":") + 1) } }
  }
  if ($uri) { $values += @($values | ForEach-Object { [Uri]::UnescapeDataString([string]$_) }) }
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
    if ($type -eq "BASE TABLE" -or $type -eq "SYSTEM VERSIONED") { $type = "TABLE" }
    if ($type -ne "TABLE" -and $type -ne "VIEW") { continue }
    if ($dialect -eq "postgres") {
      if ($schema -match '^(pg_|information_schema$|crdb_internal$|_timescaledb|timescaledb_)') { continue }
      # A dot in the name is no schema: written with its schema, the first dot is the one between them.
      if ($schema -ne "public" -or $name.Contains(".")) { $name = $schema + "." + $name }
    } else {
      if (@("mysql", "information_schema", "performance_schema", "sys") -contains $schema.ToLowerInvariant()) { continue }
      if ($source.database) { if ($schema -ne [string]$source.database) { continue }; if ($name.Contains(".")) { $name = $schema + "." + $name } } else { $name = $schema + "." + $name }
    }
    $out += @{ name = $name; type = $type }
  }
  if ($dialect -eq "postgres") {
    # information_schema leaves the materialized views out; a server that speaks PostgreSQL's protocol may have none.
    try { foreach ($row in (Read-Table $cn "SELECT schemaname, matviewname FROM pg_matviews ORDER BY 1, 2" 1000000).rows) { $out += @{ name = $(if ([string]$row[0] -eq "public" -and -not ([string]$row[1]).Contains(".")) { [string]$row[1] } else { [string]$row[0] + "." + [string]$row[1] }); type = "VIEW" } } } catch { }
    # What an extension brought (PostGIS's spatial_ref_sys, its geocoder's and topology's tables) is no data of the user's.
    try {
      $sql = "SELECT n.nspname, c.relname FROM pg_depend d JOIN pg_class c ON c.oid = d.objid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE d.classid = 'pg_class'::regclass AND d.deptype = 'e'"
      $brought = @((Read-Table $cn $sql 1000000).rows | ForEach-Object { if ([string]$_[0] -eq "public" -and -not ([string]$_[1]).Contains(".")) { [string]$_[1] } else { [string]$_[0] + "." + [string]$_[1] } })
      $out = @($out | Where-Object { $brought -cnotcontains $_.name })
    } catch { }
  }
  return $out
}

# A geometry in WKB (OGC's and PostGIS's EWKB) as PostGIS writes it with ST_AsEWKT, SRID=3006;POINT(674032 6580821); $null when the
# bytes are something else or a kind the app does not draw. The same as wkb_text in tools/db_bridge.py.
function Read-WkbNumber($s, [int]$size, [bool]$little) {
  $b = New-Object byte[] $size
  if ($s.at + $size -gt $s.data.Length) { throw "wkb" }
  [Array]::Copy($s.data, $s.at, $b, 0, $size); $s.at += $size
  if ($little -ne [BitConverter]::IsLittleEndian) { [Array]::Reverse($b) }
  if ($size -eq 4) { return [BitConverter]::ToUInt32($b, 0) }
  return [BitConverter]::ToDouble($b, 0)
}
function Read-WkbPoint($s, $little, $dims) {
  return ((1..$dims | ForEach-Object { (Read-WkbNumber $s 8 $little).ToString("G15", [Globalization.CultureInfo]::InvariantCulture) }) -join " ")
}
function Read-WkbRing($s, $little, $dims) {
  $n = Read-WkbNumber $s 4 $little
  if ($n -gt $s.data.Length) { throw "wkb" }
  $points = @(for ($i = 0; $i -lt $n; $i++) { Read-WkbPoint $s $little $dims })
  return "(" + ($points -join ",") + ")"
}
function Read-WkbBody($s, [string]$outer) {
  if ($s.at -ge $s.data.Length -or $s.data[$s.at] -gt 1) { throw "wkb" }
  $little = $s.data[$s.at] -eq 1; $s.at++
  [long]$code = Read-WkbNumber $s 4 $little
  $flags = [Math]::Floor($code / 268435456); $kind = $code % 268435456; $thousand = [Math]::Floor($kind / 1000)
  $z = ($flags -band 8) -ne 0 -or $thousand -eq 1 -or $thousand -eq 3
  $m = ($flags -band 4) -ne 0 -or $thousand -eq 2 -or $thousand -eq 3
  if (($flags -band 2) -ne 0) { $srid = Read-WkbNumber $s 4 $little; if (-not $s.srid) { $s.srid = $srid } }
  $name = @{ 1 = "POINT"; 2 = "LINESTRING"; 3 = "POLYGON"; 4 = "MULTIPOINT"; 5 = "MULTILINESTRING"; 6 = "MULTIPOLYGON"; 7 = "GEOMETRYCOLLECTION" }[[int]($kind % 1000)]
  if (-not $name) { throw "wkb" }
  $dims = 2 + [int]$z + [int]$m
  if ($name -eq "POINT") { $text = "(" + (Read-WkbPoint $s $little $dims) + ")"; if ($text -match "NaN") { $text = "" } }
  elseif ($name -eq "LINESTRING") { $text = Read-WkbRing $s $little $dims }
  else {
    $n = Read-WkbNumber $s 4 $little
    if ($n -gt $s.data.Length) { throw "wkb" }
    $parts = @(for ($i = 0; $i -lt $n; $i++) { if ($name -eq "POLYGON") { Read-WkbRing $s $little $dims } else { Read-WkbBody $s $name } })
    $text = $(if ($parts.Count) { "(" + ($parts -join ",") + ")" } else { "" })
  }
  if ($outer -like "MULTI*") { return $text }
  if ($text -eq "" -or $text -eq "()") { return $name + " EMPTY" }
  return $name + $(if ($m -and -not $z) { "M" } else { "" }) + $text
}
function ConvertFrom-Wkb([byte[]]$data, [int]$at = 0) {
  $s = @{ data = $data; at = $at; srid = $(if ($at -eq 4 -and $data.Length -gt 4) { [BitConverter]::ToUInt32($data, 0) } else { 0 }) }
  try { $text = Read-WkbBody $s "" } catch { return $null }
  if ($s.at -ne $data.Length) { return $null }
  return $(if ($s.srid) { "SRID=" + $s.srid + ";" } else { "" }) + $text
}
# MySQL gives a geometry as the SRID in four bytes and WKB, PostGIS as EWKB in hex; anything else is $null.
function Convert-Geometry($v, [string]$dialect) {
  if ($dialect -eq "mysql" -and $v -is [byte[]] -and $v.Length -ge 13 -and $v[4] -le 1) { return ConvertFrom-Wkb $v 4 }
  if ($dialect -eq "postgres" -and $v -is [string] -and $v.Length % 2 -eq 0 -and $v -match '^0[01][0-9A-Fa-f]{16,}$') {
    $b = New-Object byte[] ($v.Length / 2)
    for ($i = 0; $i -lt $b.Length; $i++) { $b[$i] = [Convert]::ToByte($v.Substring(2 * $i, 2), 16) }
    return ConvertFrom-Wkb $b
  }
  return $null
}

function Convert-Value($v) {
  if ($null -eq $v -or $v -is [DBNull]) { return $null }
  if ($v -is [DateTime]) { return $v.ToString("yyyy-MM-ddTHH:mm:ss") }
  if ($v -is [DateTimeOffset]) { return $v.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss") }
  if ($v -is [byte[]]) { return [Convert]::ToBase64String($v) }
  if ($v -is [TimeSpan]) { $d = $v.Duration(); return $(if ($v.Ticks -lt 0) { "-" } else { "" }) + ("{0:00}:{1:00}:{2:00}" -f [Math]::Floor($d.TotalHours), $d.Minutes, $d.Seconds) }
  if ($v -is [Guid] -or $v -is [char]) { return $v.ToString() }
  if (Test-Unsafe $v) { return $v.ToString([Globalization.CultureInfo]::InvariantCulture) }
  return $v
}
# A whole number that the app's numbers do not hold exactly (JavaScript's Number.MAX_SAFE_INTEGER is the largest that they do).
function Test-Unsafe($v) {
  if ($v -is [long]) { return ($v -gt 9007199254740991 -or $v -lt -9007199254740991) }
  if ($v -is [uint64]) { return $v -gt 9007199254740991 }
  if ($v -is [decimal]) { return ([Math]::Abs($v) -gt 9007199254740991 -and [decimal]::Truncate($v) -eq $v) }
  return $false
}

# The .NET type of a column, or "" when System.Data.Odbc does not know the type that the driver names (MariaDB's driver and MySQL's
# JSON): then only the value as text can be read.
function Get-FieldType($rd, [int]$i) { try { return $rd.GetFieldType($i).Name } catch { return "" } }
function Read-Text($rd, [int]$i) {
  try { return $rd.GetString($i) } catch { if ($_.Exception.GetBaseException() -is [InvalidCastException]) { return $null }; throw }
}

function Read-Table($cn, $sql, $limit, [string]$dialect = "") {
  $cmd = New-Command $cn $sql
  $cmd.CommandTimeout = 120
  $rd = $cmd.ExecuteReader()
  $cols = @()
  $untyped = @{}
  for ($i = 0; $i -lt $rd.FieldCount; $i++) { $type = Get-FieldType $rd $i; $cols += @{ name = $rd.GetName($i); type = $(if ($type) { $type } else { "String" }) }; if (-not $type) { $untyped[$i] = $true } }
  $rows = New-Object System.Collections.ArrayList
  $truncated = $false
  $big = @{}
  while ($rd.Read()) {
    if ($rows.Count -ge $limit) { $truncated = $true; break }
    $row = New-Object object[] $rd.FieldCount
    for ($i = 0; $i -lt $rd.FieldCount; $i++) {
      if ($untyped[$i]) { $row[$i] = Read-Text $rd $i; continue }
      if ($rd.IsDBNull($i)) { $row[$i] = $null; continue }
      $v = $rd.GetValue($i)
      if (Test-Unsafe $v) { $big[$i] = $true }
      $shape = $(if ($dialect) { Convert-Geometry $v $dialect } else { $null })
      if ($null -ne $shape) { $cols[$i].type = "String"; $row[$i] = $shape } else { $row[$i] = Convert-Value $v }
    }
    [void]$rows.Add($row)
  }
  # A column with a whole number the app cannot hold exactly goes as text, every digit kept.
  foreach ($i in $big.Keys) { $cols[$i].type = "String"; foreach ($row in $rows) { if ($null -ne $row[$i]) { $row[$i] = [Convert]::ToString($row[$i], [Globalization.CultureInfo]::InvariantCulture) } } }
  if ($truncated) { try { $cmd.Cancel() } catch { } }
  $rd.Close()
  return @{ columns = $cols; rows = $rows; truncated = $truncated }
}

# What is read of a table: * and one row more than the limit is all a driver needs, but SQL Server's geometry, geography and
# hierarchyid come as .NET objects that this computer seldom has the library for, so there they are asked for as text.
function Get-TableSql($cn, $table, $source, [int]$limit = 0) {
  $name = Quote-Name $cn $table $source
  if ((Get-Product $cn $source) -notmatch 'SQL Server') { return "SELECT * FROM " + $name + $(if ($limit -and (Get-Dialect $source)) { " LIMIT " + $limit } else { "" }) }
  $sql = "SELECT c.name, t.name FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id WHERE c.object_id = OBJECT_ID(N'" + $name.Replace("'", "''") + "') ORDER BY c.column_id"
  $special = $false; $parts = @()
  $rd = (New-Command $cn $sql).ExecuteReader()
  try {
    while ($rd.Read()) {
      $c = "[" + $rd.GetString(0).Replace("]", "]]") + "]"; $type = $rd.GetString(1)
      if ($type -eq "geometry" -or $type -eq "geography") { $special = $true; $c = "CASE WHEN " + $c + " IS NOT NULL THEN CONCAT('SRID=', " + $c + ".STSrid, ';', " + $c + ".STAsText()) END AS " + $c }
      elseif ($type -eq "hierarchyid") { $special = $true; $c = $c + ".ToString() AS " + $c }
      $parts += $c
    }
  } finally { $rd.Close() }
  return "SELECT " + $(if ($limit) { "TOP (" + $limit + ") " } else { "" }) + $(if ($special) { $parts -join ", " } else { "*" }) + " FROM " + $name
}

function Get-Columns($cn, $table, $source = $null) {
  $cmd = New-Command $cn ((Get-TableSql $cn $table $source) + " WHERE 1 = 0")
  $rd = $cmd.ExecuteReader([System.Data.CommandBehavior]::SchemaOnly)
  $out = @()
  try { $schema = $rd.GetSchemaTable() } catch {
    # A type that System.Data.Odbc does not know: the names, and the types that it does know.
    for ($i = 0; $i -lt $rd.FieldCount; $i++) { $type = Get-FieldType $rd $i; $out += @{ name = $rd.GetName($i); type = $(if ($type) { $type } else { "String" }); nullable = $true } }
    $rd.Close()
    return $out
  }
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
    # ODBC keeps the views in a list of their own and names the columns as ODBC does; a name outside the usual schema, or with a dot,
    # is written with its schema.
    $isOdbc = $cn -is [System.Data.Odbc.OdbcConnection]
    foreach ($list in $(if ($isOdbc) { @("Tables", "Views") } else { @("Tables") })) {
      $schema = $cn.GetSchema($list)
      $of = { param($r, $names) foreach ($n in $names) { if ($schema.Columns.Contains($n) -and -not ($r[$n] -is [DBNull]) -and [string]$r[$n] -ne "") { return [string]$r[$n] } }; return "" }
      foreach ($r in $schema.Rows) {
        $type = & $of $r @("TABLE_TYPE")
        if (@("", "TABLE", "VIEW", "BASE TABLE") -notcontains $type) { continue }
        $name = [string]$r["TABLE_NAME"]
        $space = & $of $r @("TABLE_SCHEMA", "TABLE_SCHEM")
        if (@("sys", "information_schema") -contains $space) { continue }  # the server's own, which some drivers list as views
        if ($space -and @("dbo", "public", "main") -notcontains $space) { $name = $space + "." + $name }
        elseif ($name.Contains(".")) { $of1 = $(if ($space) { $space } elseif ($isOdbc) { & $of $r @("TABLE_CAT") } else { "" }); if ($of1 -and $of1 -notmatch '[\\/]') { $name = $of1 + "." + $name } }
        $out += @{ name = $name; type = $(if ($type -eq "VIEW" -or $list -eq "Views") { "VIEW" } else { "TABLE" }) }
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

# $crossed: a redirect has led to another host; the key was meant for the first one, and does not come back with a later redirect either.
function Test-HeaderAllowed([string]$name, [bool]$crossed = $false) {
  $n = $name.ToLowerInvariant()
  if (($NeverHeaders -contains $n) -or $n.StartsWith("proxy-") -or $n.StartsWith("sec-") -or ($name -notmatch '^[A-Za-z0-9-]{1,64}$')) { return $false }
  if ($crossed) { return ($FetchHeaders -contains $n) -and ($n -ne "authorization") }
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
      if ($b[0] -eq 0 -or $b[0] -eq 10 -or $b[0] -eq 127 -or $b[0] -ge 224 -or ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) -or ($b[0] -eq 192 -and $b[1] -eq 168) -or ($b[0] -eq 169 -and $b[1] -eq 254) -or ($b[0] -eq 100 -and $b[1] -ge 64 -and $b[1] -le 127) -or ($b[0] -eq 192 -and $b[1] -eq 0 -and $b[2] -eq 0) -or ($b[0] -eq 198 -and ($b[1] -band 0xfe) -eq 18)) { return $false }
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
  $sentTo = ""; $crossed = $false
  for ($hop = 0; $hop -le 3; $hop++) {
    $u = $null
    if (-not [Uri]::TryCreate($url, [UriKind]::Absolute, [ref]$u) -or $u.Scheme -ne "https") { return @{ status = 400; result = @{ error = "Bryggan hämtar bara https-adresser" } } }
    $h = $u.Host.ToLowerInvariant()
    if ($AllowHosts -notcontains $h) { return @{ status = 403; result = @{ error = "Värden $h är inte tillåten. Starta bryggan med -AllowHosts $h om du vill hämta från den." } } }
    if (-not (Test-PublicHost $h)) { return @{ status = 403; result = @{ error = "$h pekar på den egna datorn eller det lokala nätet; bryggan hämtar inte därifrån" } } }
    if ($sentTo -and $sentTo -ne "${h}:$($u.Port)") { $crossed = $true }
    $sentTo = "${h}:$($u.Port)"
    $wr = [System.Net.HttpWebRequest]::Create($u)
    $wr.Method = $method; $wr.AllowAutoRedirect = $false; $wr.Timeout = 60000; $wr.ReadWriteTimeout = 60000
    if ($b.headers) {
      foreach ($p in $b.headers.PSObject.Properties) {
        if (-not (Test-HeaderAllowed $p.Name $crossed)) { continue }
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

if ($Chat) { Open-App }
while ($listener.IsListening) {
  try {
    $next = $listener.GetContextAsync()
    while (-not $next.AsyncWaitHandle.WaitOne(500)) { Invoke-Idle }
    $ctx = $next.GetAwaiter().GetResult()
  } catch { break }
  Invoke-Idle
  $req = $ctx.Request
  $origin = $req.Headers["Origin"]
  $originOk = $true
  if ($origin) {
    $originOk = ($AllowOrigins -contains $origin) -or ($origin -match '^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$')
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
    # An AI program on this computer, never a page: a browser says its Origin and is refused whatever it is.
    if ($req.Url.AbsolutePath -ceq "/mcp" -and $null -ne $origin) { Send-Json $ctx 403 @{ error = "/mcp är för program på datorn, inte för webbsidor" }; continue }
    if (-not $originOk) { Send-Json $ctx 403 @{ error = "Ursprunget tillåts inte: " + $origin }; continue }
    if ($req.HttpMethod -eq "OPTIONS") { $ctx.Response.StatusCode = 204; $ctx.Response.OutputStream.Close(); continue }
    $hostName = [string]$req.UserHostName
    if ($hostName -notmatch '^(127\.0\.0\.1|localhost)(:\d{1,5})?$') { Send-Json $ctx 403 @{ error = "Bara 127.0.0.1" }; continue }
    if ($req.Url.AbsolutePath -ceq "/mcp") { Invoke-Mcp $ctx; continue }
    if ($req.Url.AbsolutePath -ceq "/pair") { Invoke-Pair $ctx; continue }
    $auth = $req.Headers["Authorization"]
    if ($auth -cne ("Bearer " + $Token)) { Send-Json $ctx 401 @{ error = "Fel eller saknad token" }; continue }
    $path = $req.Url.AbsolutePath
    $isEdit = ($path -eq "/edit" -or $path -like "/edit/*")
    if ($isEdit -and -not $AllowEdit) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -AllowEdit: den öppnar inga filer i andra program" }; continue }
    if ($isEdit -and $req.ContentLength64 -gt (1024MB * 4 / 3 + 1024)) { Send-Json $ctx 413 @{ error = "Filen är större än 1024 MB" }; continue }
    $isStore = ($path -like "/folder/*")
    if ($isStore -and -not $Store) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -Folder: den har ingen mapp för appen" }; continue }
    if ($isStore -and $req.ContentLength64 -gt ($Store.MaxBytes * 4 / 3 + 4096)) { Send-Json $ctx 413 @{ error = "Filen är större än " + [string]($Store.MaxBytes / 1MB) + " MB" }; continue }
    if ($isStore -and $req.HasEntityBody -and $req.ContentLength64 -lt 0) { Send-Json $ctx 411 @{ error = "Begäran saknar längd" }; continue }
    $isConvert = ($path -ceq "/convert" -and $req.HttpMethod -eq "POST")
    if ($isConvert -and -not $Converter) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -DwgConverter: den har inget program som läser DWG" }; continue }
    if ($isConvert -and $req.ContentLength64 -gt ($Converter.MaxBytes * 4 / 3 + 1024)) { Send-Json $ctx 413 @{ error = "Filen är större än 256 MB" }; continue }
    if ($isConvert -and $req.HasEntityBody -and $req.ContentLength64 -lt 0) { Send-Json $ctx 411 @{ error = "Begäran saknar längd" }; continue }
    $body = $null
    $fileBytes = ""
    if ($req.HasEntityBody) {
      # JSON is UTF-8 whatever the header leaves unsaid; ContentEncoding would then be the computer's own code page.
      $sr = New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8); $text = $sr.ReadToEnd(); $sr.Close()
      # A model's base64 is taken out before the rest is read as JSON, so that ConvertFrom-Json only meets the small fields.
      if ($isEdit -or $isStore -or $isConvert) { $m = [regex]::Match($text, '"bytes"\s*:\s*"([A-Za-z0-9+/=]*)"'); if ($m.Success) { $fileBytes = $m.Groups[1].Value; $text = $text.Remove($m.Index, $m.Length).Insert($m.Index, '"bytes":""') } }
      if ($text.Trim() -ne "") { $body = $text | ConvertFrom-Json }
    }
    if ($isEdit) { Invoke-EditRoute $ctx $req.HttpMethod $path $body $fileBytes; continue }
    if ($isConvert) { Invoke-Convert $ctx $fileBytes; continue }
    if ($isStore) { Invoke-StoreRoute $ctx $req.HttpMethod $path $body $fileBytes; continue }
    if ($path -eq "/commands" -or $path -like "/commands/*") {
      if (-not $AllowCommands) { Send-Json $ctx 403 @{ error = "Bryggan startades utan -AllowCommands" }; continue }
      Invoke-CommandRoute $ctx $req.HttpMethod $path $body
      continue
    }
    switch ($path) {
      "/" { Send-Json $ctx 200 @{ name = "Dataspatium-databasbrygga"; version = $Version; platform = "windows"; allowWrite = [bool]$AllowWrite; kinds = $Kinds; drivers = $DriverInfo; maxRows = $MaxRows; fetch = $true; commands = [bool]$AllowCommands; allowHosts = $AllowHosts; edit = $(if ($AllowEdit) { @{ freecad = [bool]$EditApps.freecad.path; bonsai = [bool]$EditApps.bonsai.path; qgis = [bool]$EditApps.qgis.path } } else { $false }); folder = $(if ($Store) { @{ name = $Store.Name; trash = $Store.Trash; maxMb = [int]($Store.MaxBytes / 1MB) } } else { $false }); convert = [bool]$Converter } }
      "/sources" { Send-Json $ctx 200 (Get-Sources) }
      "/tables" { $cn = Open-Connection $body.source; try { $t = @(if (Get-Dialect $body.source) { Get-DialectTables $cn $body.source } else { Get-Tables $cn }); Send-Json $ctx 200 @{ tables = $t; count = $t.Count; protection = (Protect-Read $cn $body.source) } } finally { Close-Connection $cn } }
      "/columns" { $cn = Open-Connection $body.source; try { [void](Protect-Read $cn $body.source); $c = @(Get-Columns $cn ([string]$body.table) $body.source); Send-Json $ctx 200 @{ columns = $c } } finally { Close-Connection $cn } }
      "/rows" {
        $limit = $MaxRows; if ($body.limit) { $limit = [Math]::Min([int]$body.limit, $MaxRows) }
        $cn = Open-Connection $body.source
        # MySQL, MariaDB, PostgreSQL and SQL Server are asked for one row more than the limit, so that a large table is not read whole.
        try { $guard = Protect-Read $cn $body.source; $r = Read-Table $cn (Get-TableSql $cn ([string]$body.table) $body.source ($limit + 1)) $limit (Get-Dialect $body.source); $r.protection = $guard; Send-Json $ctx 200 $r } finally { Close-Connection $cn }
        Add-Log @{ at = (Get-Date).ToString("s"); kind = [string]$body.source.kind; table = [string]$body.table; write = $false }
      }
      "/query" {
        $sql = [string]$body.sql
        if ($sql.Trim() -eq "") { Send-Json $ctx 400 @{ error = "Tom fråga" }; continue }
        $write = -not (Test-ReadOnly $sql)
        # What a read calls outside its transaction is asked for as a write is, and then read with its rows as any other.
        $asked = $write -or (Test-CallsOut $sql)
        if ($asked -and -not $AllowWrite) { Send-Json $ctx 403 @{ error = "Bryggan är skrivskyddad; starta med -AllowWrite för att tillåta ändringar" }; continue }
        if ($asked -and -not $body.approved) { Send-Json $ctx 428 @{ error = "Skrivning kräver användarens godkännande (approved: true)"; sql = $sql }; continue }
        $limit = $MaxRows; if ($body.limit) { $limit = [Math]::Min([int]$body.limit, $MaxRows) }
        $cn = Open-Connection $body.source $write
        try {
          if ($write) { $cmd = $cn.CreateCommand(); $cmd.CommandText = $sql; $cmd.CommandTimeout = 120; $n = $cmd.ExecuteNonQuery(); Send-Json $ctx 200 @{ affected = $n } }
          else {
            $dialect = Get-Dialect $body.source
            $guard = Protect-Read $cn $body.source
            # MySQL's and MariaDB's drivers read a whole answer before the first row: the server is told to stop one row past the limit.
            if ($dialect -eq "mysql") { [void](New-Command $cn ("SET SESSION sql_select_limit = " + ($limit + 1))).ExecuteNonQuery() }
            $r = Read-Table $cn $sql $limit $dialect; $r.protection = $guard
            Send-Json $ctx 200 $r
          }
        } finally { Close-Connection $cn }
        $told = [string](Remove-Secret $sql $body.source)
        Add-Log @{ at = (Get-Date).ToString("s"); kind = [string]$body.source.kind; sql = $told.Substring(0, [Math]::Min(120, $told.Length)); write = [bool]$asked }
      }
      "/fetch" {
        $r = Invoke-Relay $body
        $where = $null; [void][Uri]::TryCreate([string]$body.url, [UriKind]::Absolute, [ref]$where)
        $logged = if ($r.result.status) { $r.result.status } else { $r.status }
        Add-Log @{ at = (Get-Date).ToString("s"); kind = "fetch"; host = $(if ($where) { $where.Host } else { "" }); path = $(if ($where) { $where.AbsolutePath } else { "" }); status = $logged }
        Send-Json $ctx $r.status $r.result
      }
      # What the app puts in the text for an AI program: the address and the key that opens /mcp and nothing else.
      "/chat" { if ($AllowCommands) { Send-Json $ctx 200 @{ url = $prefix + "mcp"; key = $Mcp.Key; clients = @(Get-McpClients) } } else { Send-Json $ctx 403 @{ error = "Bryggan startades utan -AllowCommands" } } }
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
Remove-LinkPage
Write-Output "Bryggan har stoppats."
