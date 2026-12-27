#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Dataspatium database bridge (Python 3, standard library; its drivers are used when they are installed).

The same service as tools/db-bridge.ps1, for macOS, Linux and Windows without PowerShell: a small local HTTP
service that Dataspatium opens from Inhämta -> "Databas via bryggan". It serves SQLite files directly, connects itself to
MySQL and MariaDB with PyMySQL (MIT), to PostgreSQL (and PostGIS, TimescaleDB, CockroachDB ...) with pg8000 (BSD-3-Clause),
to Oracle with python-oracledb in thin mode (Apache-2.0 or UPL-1.0) and to MongoDB with PyMongo (Apache-2.0), and with pyodbc to
every ODBC data source on the computer (SQL Server, Access ...). None of the drivers ships with the app;
`pip install pymysql pg8000 oracledb pymongo` installs them, and the bridge says so when one is missing. A password stays in this
process: it is never written to the log, and an error that repeats it is answered without it.
Nothing leaves the computer: it listens on 127.0.0.1 only, requires the token printed at start, answers CORS only
for the app's origins (a page opened from a folder sends Origin "null") and is read-only unless --allow-write is
given; even then every write needs the user's approval in the app (approved: true). Ctrl+C or POST /stop stops it.

As a go-between (POST /fetch) it fetches an https address for the app when the service does not let the browser read
its answer (no CORS), but only from the hosts the user names with --allow-host; the page can never add one. It refuses
addresses that resolve to this computer or the local network, connects to the address it checked, sends only a few
headers (no cookies), follows at most three redirects to allowed hosts and stops at --max-fetch-mb.

With --allow-edit it opens a model from the app in FreeCAD (the BIM workbench, NativeIFC) or in Blender with Bonsai, or a
plan or map layers as a GeoPackage in QGIS, on this computer (POST /edit): the file is written into the bridge's own work
folder under a cleaned name, the program is started without a shell with the file (QGIS with OGR_SQLITE_JOURNAL=DELETE and a
startup script that adds every layer of the GeoPackage), and the app follows the edit (GET /edit/<id>: open or closed, saved
n times) and fetches each saved version (GET /edit/<id>/file). Only these three programs, found in their usual places or given
with --freecad, --blender and --qgis; the page never names a program, a command or a path.

With --dwg-converter "COMMAND" it turns a DWG drawing from the app into DXF with a converter that the user has installed (POST
/convert). The command is the user's own, written when the bridge starts: a program and its arguments, where {in} is the DWG file,
{out} the DXF file, {infolder} and {outfolder} their folders; without any of them the two files are put last. It runs without a
shell (never a batch file), in a folder of its own that is removed afterwards. The page sends only the drawing's bytes.

With --chat (what tools/start-bridge.sh and .command give) an AI chat on this computer reaches the app: --allow-commands, and the app
opens in the browser with a link whose code is given for the token once, within two minutes (POST /pair {code} -> {token}), so that the
token never stands in an address. An AI program connects over MCP (Streamable HTTP, POST /mcp) with a key of its own that opens
nothing else (GET /chat -> {url, key, clients}, for the app); /mcp refuses every request that has an Origin, so no page reaches it.
What it may do is what the app's commands may: what changes something is approved by the person in the app.

Usage:
  python tools/db_bridge.py
  python tools/db_bridge.py --port 8765 --chat
  python tools/db_bridge.py --port 8731 --allow-write
  python tools/db_bridge.py --allow-edit
  python tools/db_bridge.py --dwg-converter "dwg2dxf -y -o {out} {in}"
  python tools/db_bridge.py --dwg-converter "\"C:\\Program Files\\ODA\\ODAFileConverter\\ODAFileConverter.exe\" {infolder} {outfolder} ACAD2018 DXF 0 1"
Options: --port N (0 = random), --token T (default random), --allow-write, --max-rows N (default 100000),
  --allow-origin O (repeatable; default "null" and https://marwiss.github.io; localhost origins are always allowed),
  --allow-host H (repeatable; the hosts /fetch may reach, none by default), --max-fetch-mb N (default 50),
  --allow-edit, --freecad PATH, --blender PATH, --qgis PATH, --folder PATH, --max-folder-mb N (default 512),
  --dwg-converter COMMAND, --allow-commands, --chat, --app ADDRESS (the app --chat opens), --no-browser (only print the link),
  --mcp-wait SECONDS (how long a call over /mcp waits before it gets the number of its run; read_run and stop_run take it from there).

Protocol (JSON): GET / (info), GET /sources, POST /tables {source}, POST /columns {source, table},
  POST /rows {source, table, limit, filter, projection}, POST /query {source, sql, limit, approved}, GET /log, GET or POST /stop,
  POST /fetch {url, method, headers, body (base64)} -> {status, statusText, headers, body (base64)}.
  With --allow-edit: POST /edit {app: freecad|bonsai|qgis, name, bytes (base64), styles (qgis only: [{layer, qml}])} -> the
  edit's state, GET /edit/<id> -> {id, app, name, path, state: open|closed, closedBy, saves, mtime, size}, GET /edit/<id>/file
  -> {name, saves, mtime, size, wal, bytes (base64)}, POST /edit/<id>/close. Without the flag these answer 403.
  With --dwg-converter: POST /convert {bytes (base64)} -> {bytes (base64), size, code (the converter's own exit code)}. Without the
  flag it answers 403.
  With --folder PATH (a storage place for the app's datasets): POST /folder/list {trash}, /folder/read {name, trash},
  /folder/write {name, bytes (base64)}, /folder/trash {name}, /folder/restore {name}, /folder/purge {name} (only from the
  trash). A name is a file name in the folder, never a path. Without the flag these answer 403.
A source is {kind: sqlite|dsn|odbc|access|excel, ...} with path, dsn, user, password or connectionString, or
{kind: mysql|mariadb|postgres|oracle, host, port, database, user, password} with tls (mysql, mariadb: disabled, preferred,
required, verify_ca, verify_identity; oracle: disabled, verify_identity) or sslmode (postgres: disable, prefer, require,
verify-ca, verify-full), or {kind: mongodb, uri, database, user, password}. For MongoDB the collections are the tables, /rows
takes an optional JSON filter and projection (MongoDB's own, never JavaScript), and the "sql" of /query is a JSON command,
{"find": collection, "filter", "projection", "sort", "skip", "limit"} or {"aggregate": collection, "pipeline"}.
GET / tells which drivers are installed (drivers: {kind: {name, ok, version, via, package}}).
"""
import argparse
import atexit
import base64
import datetime
import decimal
import glob
import hmac
import importlib
import io
import json
import math
import os
import pathlib
import re
import secrets
import shutil
import socket
import sqlite3
import ssl
import struct
import subprocess
import sys
import tempfile
import threading
import time
import http.client
import ipaddress
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import pyodbc  # type: ignore
    pyodbc.pooling = False  # each question has a connection of its own: none takes over a session that another made read-only
except ImportError:  # pragma: no cover - optional
    pyodbc = None

VERSION = "2.17.0"


def parse_args():
    p = argparse.ArgumentParser(description="Dataspatium database bridge")
    p.add_argument("--port", type=int, default=0)
    p.add_argument("--token", default="")
    p.add_argument("--allow-write", action="store_true")
    p.add_argument("--max-rows", type=int, default=100000)
    p.add_argument("--allow-origin", action="append", default=None)
    p.add_argument("--allow-host", action="append", default=None)
    p.add_argument("--max-fetch-mb", type=int, default=50)
    p.add_argument("--allow-commands", action="store_true", help="let programs on this computer run the app's commands through the bridge")
    p.add_argument("--chat", action="store_true", help="for an AI chat: --allow-commands, and the app opens in the browser with a link that connects it once")
    p.add_argument("--app", default="", help="the app's address for --chat; by default index.html beside this folder, otherwise the app on the web")
    p.add_argument("--mcp-wait", type=float, default=0, help="how many seconds a call from an AI program waits before it gets the number of its run (default 50)")
    p.add_argument("--no-browser", action="store_true", help="with --chat: print the link and open nothing")
    p.add_argument("--allow-edit", action="store_true", help="let the app open a model in FreeCAD or Blender with Bonsai, or a plan or map layers in QGIS, on this computer")
    p.add_argument("--freecad", default="", help="FreeCAD's program file, when it is not in its usual place")
    p.add_argument("--blender", default="", help="Blender's program file (with Bonsai), when it is not in its usual place")
    p.add_argument("--qgis", default="", help="QGIS's program file (qgis-bin.exe on Windows), when it is not in its usual place")
    p.add_argument("--folder", default="", help="a folder on this computer (on Windows on one of its drives, no \\\\server address) where the app may keep datasets (a storage place); the page never names a path")
    p.add_argument("--max-folder-mb", type=int, default=512, help="the largest file the app may write to the folder")
    p.add_argument("--dwg-converter", default="", help="the command that turns a DWG file into DXF, e.g. \"dwg2dxf -y -o {out} {in}\"; the page never names it")
    return p.parse_args()


# ---- the go-between (POST /fetch) ----
# Headers the app may pass on; a key header of a preset (Ocp-Apim-Subscription-Key, X-Api-Key ...) is allowed by its name.
FETCH_HEADERS = {"accept", "accept-language", "authorization", "content-type", "range", "if-none-match", "if-modified-since"}
NEVER_HEADERS = {"cookie", "cookie2", "host", "origin", "referer", "connection", "content-length", "transfer-encoding", "te", "upgrade", "expect", "keep-alive", "via", "forwarded"}
KEY_HEADER = re.compile(r"^[A-Za-z0-9-]{1,64}$")
RETURN_HEADERS = ("content-type", "content-range", "etag", "last-modified", "link", "x-total-count", "retry-after")
MAX_REDIRECTS = 3


class RelayError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def header_allowed(name):
    n = str(name).lower()
    if n in NEVER_HEADERS or n.startswith("proxy-") or n.startswith("sec-") or not KEY_HEADER.match(str(name)):
        return False
    return n in FETCH_HEADERS or bool(re.search(r"key|token|subscription", n))


def public_address(host, port):
    """The address to connect to, after checking that every address of the name is on the internet."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as err:
        raise RelayError(502, "Kunde inte slå upp %s: %s" % (host, err))
    first = None
    for _fam, _t, _p, _c, sa in infos:
        ip = ipaddress.ip_address(sa[0].split("%")[0])
        if ip.version == 6 and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if not ip.is_global or ip.is_multicast:
            raise RelayError(403, "%s pekar på den egna datorn eller det lokala nätet; bryggan hämtar inte därifrån" % host)
        first = first or sa[0]
    if not first:
        raise RelayError(502, "Ingen adress för %s" % host)
    return first


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    """HTTPS to the address that was checked, with the host name for SNI and the certificate, so a second lookup cannot
    lead somewhere else."""

    def __init__(self, host, address, port, timeout):
        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())
        self._address = address

    def connect(self):
        sock = socket.create_connection((self._address, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def relay(allow_hosts, max_bytes, request, timeout=60):
    """Fetch one address for the app. Returns the answer as {status, statusText, headers, body (base64)}."""
    url = str(request.get("url") or "")
    method = str(request.get("method") or "GET").upper()
    if method not in ("GET", "POST"):
        raise RelayError(400, "Bara GET och POST")
    headers = {str(k): str(v) for k, v in (request.get("headers") or {}).items() if header_allowed(k)}
    body = base64.b64decode(request["body"]) if request.get("body") else None
    if body is not None and len(body) > 10 * 1024 * 1024:
        raise RelayError(413, "Begärans kropp är större än 10 MB")
    sent_to = None
    for _hop in range(MAX_REDIRECTS + 1):
        u = urllib.parse.urlsplit(url)
        host = (u.hostname or "").lower()
        if u.scheme != "https" or not host:
            raise RelayError(400, "Bryggan hämtar bara https-adresser")
        if host not in allow_hosts:
            raise RelayError(403, "Värden %s är inte tillåten. Starta bryggan med --allow-host %s om du vill hämta från den." % (host, host))
        port = u.port or 443
        if sent_to and sent_to != (host, port):
            # A redirect to another host: the key was meant for the first one, and does not come back with a later redirect either.
            headers = {k: v for k, v in headers.items() if k.lower() in FETCH_HEADERS and k.lower() != "authorization"}
        sent_to = (host, port)
        conn = PinnedHTTPSConnection(host, public_address(host, port), port, timeout)
        try:
            conn.request(method, (u.path or "/") + ("?" + u.query if u.query else ""), body=body, headers=headers)
            res = conn.getresponse()
            location = res.getheader("location")
            if res.status in (301, 302, 303, 307, 308) and location:
                url = urllib.parse.urljoin(url, location)
                if res.status == 303 or (res.status in (301, 302) and method == "POST"):
                    method, body = "GET", None
                continue
            data = res.read(max_bytes + 1)
            if len(data) > max_bytes:
                raise RelayError(413, "Svaret är större än %d MB (--max-fetch-mb)" % (max_bytes // (1024 * 1024)))
            out = {k: res.getheader(k) for k in RETURN_HEADERS if res.getheader(k)}
            return {"status": res.status, "statusText": res.reason, "headers": out, "body": base64.b64encode(data).decode("ascii"), "host": host, "path": u.path}
        except (OSError, http.client.HTTPException) as err:
            raise RelayError(502, "Kunde inte hämta från %s: %s" % (host, err))
        finally:
            conn.close()
    raise RelayError(508, "För många omdirigeringar")


# Words that make a statement that starts with SELECT or WITH write after all: a data-modifying WITH, SELECT ... INTO a new table
# or a file on the server (INTO OUTFILE), SELECT ... FOR UPDATE. SQL Server needs no semicolon between two statements, so what ends
# the transaction of a read or is not taken back with it counts too. Text in quotes is left out before the words are looked for.
WRITE_WORDS = re.compile(r"\b(insert|update|delete|merge|upsert|truncate|drop|alter|create|grant|revoke|into|exec|execute|shutdown|commit|rollback|deny|dbcc|reconfigure)\b", re.I)
# Text in quotes and comments, read from the left, so that a comment sign inside a string and a quote inside a comment count as neither.
QUOTED = re.compile(r"'(?:[^']|'')*'|\"(?:[^\"]|\"\")*\"|`(?:[^`]|``)*`|/\*[\s\S]*?\*/|--[^\r\n]*")
# What the databases read differently: a backslash in a string, # and --x (a comment or not), $$ strings, [names] and nested comments.
DIALECTAL = re.compile(r"\\|#|\$\w*\$|--(?=[^\s-])|\[[^\]]*['\"`][^\]]*\]|/\*(?:(?!\*/)[\s\S])*/\*")


def read_only(sql):
    """Whether a statement only reads. Where the databases would not agree on what is text, nothing is left out before the words
    and a second statement are looked for: rather a refused SELECT than a write that hides in a string or a comment."""
    if re.search(r"/\*M?!", sql):
        return False  # MySQL and MariaDB run what stands in such a comment
    bare = QUOTED.sub(lambda m: "''" if m.group(0)[0] in "'\"`" else " ", sql)
    unclosed = re.search(r"['\"`]|/\*", bare.replace("''", ""))
    text = sql if unclosed or DIALECTAL.search(sql) else bare
    if ";" in text.strip().rstrip("; \t\r\n"):
        return False
    first = (re.split(r"[\s(]+", bare.strip()) or [""])[0].upper()
    return first in ("SELECT", "WITH", "VALUES", "PRAGMA", "EXPLAIN") and not WRITE_WORDS.search(text)


# Functions known to work outside the transaction of the query that calls them: with a connection of their own, in the server's files,
# on another session, or with a step that is never taken back (a sequence). A database's own functions may do the same under any name;
# only an account that may not change anything holds against them.
OUTSIDE = re.compile(r"\b(%s)\b" % "|".join((
    r"dblink\w*|lo_import|lo_export|pg_file_\w+|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile\w*|pg_switch_wal|pg_promote",
    r"pg_(?:create|drop)_\w*replication_slot|pg_logical_emit_message|pg_logical_slot_get\w*|pg_background_\w+|http_(?:post|put|patch|delete)|nextval",
    r"openrowset|openquery|opendatasource|utl_(?:file|http|tcp|smtp|mail)|dbms_(?:scheduler|job|pipe|alert)|httpuritype",
    r"spider_\w*direct_sql|spider_copy_tables|sys_exec|sys_eval|load_extension")), re.I)
# SQL Server's step of a sequence; with comments in the statement, whatever stands between the three words.
NEXT_VALUE = re.compile(r"\bnext\s+value\s+for\b", re.I)
NEXT_VALUE_COMMENTS = re.compile(r"\bnext\b[\s\S]*?\bvalue\b[\s\S]*?\bfor\b", re.I)


def calls_out(sql):
    """Whether a statement that reads may change something that its transaction does not cover. The names are looked for in quotes too,
    where a function's name may stand; PostgreSQL's names written with character codes are not read, so they count."""
    return bool(OUTSIDE.search(sql) or re.search(r"\bu&['\"]", sql, re.I) or (NEXT_VALUE_COMMENTS if re.search(r"/\*|--", sql) else NEXT_VALUE).search(sql))


def error_text(err):
    """A driver's error in its own words: pg8000 gives PostgreSQL's fields as a dict, PyMySQL a number and a text."""
    args = getattr(err, "args", ())
    if args and isinstance(args[0], dict) and args[0].get("M"):
        return " ".join(str(args[0][k]) for k in ("M", "D", "H") if args[0].get(k))
    if len(args) == 2 and isinstance(args[0], int) and isinstance(args[1], str) and not isinstance(err, OSError):
        return "%s (%d)" % (args[1], args[0])
    return str(err)


def scrub(text, source):
    """A message without the source's password: a driver may repeat what it was given, and nothing the bridge answers or logs
    carries it (values shorter than four characters are left, as in the app's api/secrets)."""
    out = str(text)
    src = source if isinstance(source, dict) else {}
    values = [str(src.get("password") or "")]
    # Any part whose name says that it is a secret (Jet OLEDB:Database Password), as written and without its quotes, as the app has it (api/bridge).
    for v in re.findall(r"""(?i)(?:^|;)[^=;]*(?:pwd|passw|passphrase|pass phrase|secret|token|access ?key|account ?key|private ?key|authmechanismproperties)[^=;]*=\s*((?:\{(?:[^}]|\}\})*\}|"(?:[^"]|"")*"|'(?:[^']|'')*')[^;]*|[^;]*)""", str(src.get("connectionString") or "")):
        v = v.strip()
        values.append(v)
        end = {"{": "}", '"': '"', "'": "'"}.get(v[:1])
        if end and len(v) > 1 and v.endswith(end):
            values += [v[1:-1], v[1:-1].replace(end * 2, end)]
    # A MongoDB address's password, as written (percent-encoded) and as a driver may repeat it.
    m = re.match(r"(?i)^[a-z][a-z0-9+.-]*://[^:@/?#]*:([^@/?#]*)@", str(src.get("uri") or ""))
    if m:
        values += [m.group(1), urllib.parse.unquote(m.group(1))]
    # So are the options whose name says a secret (tlsCertificateKeyFilePassword); one that holds several is a list of name:value.
    for v in re.findall(r"(?i)[?&;][^=&;]*(?:pwd|passw|passphrase|secret|token|access ?key|account ?key|private ?key|authmechanismproperties)[^=&;]*=([^&;]*)", str(src.get("uri") or "")):
        parts = [v, *(p.partition(":")[2] for p in urllib.parse.unquote(v).split(","))]
        values += [*parts, *(urllib.parse.unquote(p) for p in parts)]
    for v in values:
        v = v.strip()
        if len(v) >= 4:
            out = out.replace(v, "***")
    return out


def odbc_value(value):
    """A value for an ODBC connection string: in braces when it holds a character that would end or change the attribute."""
    v = str(value or "")
    return "{" + v.replace("}", "}}") + "}" if re.search(r"[;{}]", v) or v != v.strip() else v


# Microsoft's ODBC drivers for SQL Server that know Encrypt; the one that came with Windows ("SQL Server") does not.
SQL_SERVER_ODBC = re.compile(r"(?:ODBC Driver \d+ for SQL Server|SQL Server Native Client [\d.]+)", re.I)


def own_computer(server):
    """Whether an address of SQL Server names this computer: (local), ., localhost, LocalDB, 127.x or the computer's own name."""
    text = re.sub(r"^(?:tcp|np|admin):", "", str(server or "").strip().lower())
    if text.startswith("lpc:"):
        return True  # shared memory
    host = (text[2:].split("\\")[0] if text.startswith("\\\\") else re.split(r"[\\,]", text)[0]).strip()
    return host in ("", ".", "(local)", "(localdb)", "localhost", "::1", "[::1]", socket.gethostname().lower()) or bool(re.fullmatch(r"127(?:\.\d{1,3}){3}", host))


def encrypted_odbc(text):
    """A connection string of one's own to SQL Server on another computer that says nothing of encryption: encrypted, with the server's
    certificate checked. What the string says itself stands, and so does a string that names another driver, or a DSN."""
    parts = [(k.strip().lower(), v.strip().strip("{}").strip()) for k, v in re.findall(r"([^=;]+)=\s*(\{(?:[^}]|\}\})*\}|[^;]*)", text)]
    named = dict(reversed(parts))
    if not SQL_SERVER_ODBC.fullmatch(named.get("driver", "")) or "encrypt" in named:
        return text
    return text if all(own_computer(v) for k, v in parts if k in ("server", "addr", "address", "network address")) else "Encrypt=yes;" + text


def type_name(value):
    """Python value -> the .NET-like type names the app maps (Int64, Double, String, DateTime, Boolean ...)."""
    if isinstance(value, bool):
        return "Boolean"
    if isinstance(value, int):
        return "Int64"
    if isinstance(value, float):
        return "Double"
    if isinstance(value, decimal.Decimal):
        return "Decimal"
    if isinstance(value, datetime.datetime):
        return "DateTime"
    if isinstance(value, datetime.date):
        return "Date"
    if isinstance(value, (bytes, bytearray, memoryview)):
        return "Byte[]"
    return "String"


# The largest whole number the app's numbers hold exactly (JavaScript's Number.MAX_SAFE_INTEGER).
SAFE_INTEGER = 2 ** 53 - 1


def keep_digits(result):
    """A column with a whole number the app cannot hold exactly (a 64-bit id, a long NUMERIC) goes as text, every digit kept."""
    for i, col in enumerate(result["columns"]):
        if any(isinstance(r[i], int) and abs(r[i]) > SAFE_INTEGER for r in result["rows"]):
            col["type"] = "String"
            for r in result["rows"]:
                r[i] = None if r[i] is None else str(r[i])
    return result


WKB_NAMES = {1: "POINT", 2: "LINESTRING", 3: "POLYGON", 4: "MULTIPOINT", 5: "MULTILINESTRING", 6: "MULTIPOLYGON", 7: "GEOMETRYCOLLECTION"}


def wkb_text(data, srid=0):
    """A geometry in WKB (OGC's and PostGIS's EWKB) as PostGIS writes it with ST_AsEWKT, SRID=3006;POINT(674032 6580821); None when
    the bytes are something else or a kind the app does not draw (curves, surfaces)."""
    pos = [0]

    def take(fmt):
        out = struct.unpack_from(fmt, data, pos[0])
        pos[0] += struct.calcsize(fmt)
        return out

    def body(outer):
        end = "<" if take("B")[0] == 1 else ">"
        code = take(end + "I")[0]
        kind, dims = code & 0x0FFFFFFF, 2
        z, m = bool(code & 0x80000000) or kind // 1000 in (1, 3), bool(code & 0x40000000) or kind // 1000 in (2, 3)
        dims += z + m
        if code & 0x20000000:
            pos.append(take(end + "I")[0])
        name = WKB_NAMES[kind % 1000]
        point = lambda: " ".join("%.15g" % v for v in take(end + "%dd" % dims))  # noqa: E731
        ring = lambda: "(" + ",".join(point() for _ in range(take(end + "I")[0])) + ")"  # noqa: E731
        if name == "POINT":
            text = "(" + point() + ")"
            text = "" if "nan" in text else text
        elif name == "LINESTRING":
            text = ring()
        else:
            n = take(end + "I")[0]
            parts = [ring() if name == "POLYGON" else body(name) for _ in range(n)]
            text = "(" + ",".join(parts) + ")" if parts else ""
        if outer.startswith("MULTI"):
            return text
        return (name + ("M" if m and not z else "") + text) if text and text != "()" else name + " EMPTY"

    try:
        text = body("")
    except (struct.error, KeyError, RecursionError):
        return None
    if pos[0] != len(data):
        return None
    srid = pos[1] if len(pos) > 1 else srid
    return ("SRID=%d;" % srid if srid else "") + text


def convert(value):
    """A driver's value -> JSON: times as ISO text (in UTC when the value knows its zone), bytes as base64, JSON and arrays as
    JSON text, and whatever else a driver gives (UUID, interval, address, range) as its text."""
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, datetime.datetime):
        if value.tzinfo is not None:
            value = value.astimezone(datetime.timezone.utc).replace(tzinfo=None)
        return value.isoformat(timespec="seconds")
    if isinstance(value, datetime.timedelta):
        # A TIME of MySQL and an interval: hours, minutes and seconds, also past a day and below zero.
        total = int(abs(value).total_seconds())
        return "%s%02d:%02d:%02d" % ("-" if value.days < 0 else "", total // 3600, total // 60 % 60, total % 60)
    if isinstance(value, (datetime.date, datetime.time)):
        return value.isoformat()
    if isinstance(value, decimal.Decimal):
        if not value.is_finite():
            return None
        return int(value) if abs(value) > SAFE_INTEGER and value == value.to_integral_value() else float(value)
    if isinstance(value, (bytes, bytearray, memoryview)):
        return base64.b64encode(bytes(value)).decode("ascii")
    if isinstance(value, (dict, list, tuple)):
        return json.dumps(value, ensure_ascii=False, default=str)
    return str(value)


# ---- the bridge's own drivers: MySQL and MariaDB, PostgreSQL, Oracle ----
# Each is imported only when it is installed (pip install pymysql pg8000 oracledb); without it the bridge says how to install it.
# None ships with the app. Licences: PyMySQL MIT, pg8000 BSD-3-Clause, python-oracledb Apache-2.0 or UPL-1.0.

def tls_context(mode):
    """An ssl context for an encryption mode (MySQL's ssl-mode or libpq's sslmode names), or None for no TLS."""
    m = str(mode or "").lower().replace("-", "_")
    if m in ("disabled", "disable"):
        return None
    if m not in ("preferred", "prefer", "required", "require", "verify_ca", "verify_identity", "verify_full"):
        raise ValueError("Okänt läge för kryptering: %s" % mode)
    ctx = ssl.create_default_context()
    if m in ("verify_identity", "verify_full"):
        return ctx
    ctx.check_hostname = False
    if m != "verify_ca":
        ctx.verify_mode = ssl.CERT_NONE
    return ctx


class Refused(Exception):
    """What the bridge never runs, answered with a status of its own (403) rather than as a failure."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Driver:
    """A driver the bridge imports only when it is installed: its module, the package that installs it and how GET / describes it."""

    kinds, module, package, title, label = (), "", "", "", ""

    def __init__(self):
        self.mod, self.tried = None, False

    def load(self):
        """The driver's module, or None when it is not installed (tried once)."""
        if not self.tried:
            self.tried = True
            try:
                self.mod = importlib.import_module(self.module)
            except ImportError:
                self.mod = None
        return self.mod

    def require(self):
        if self.load() is None:
            raise ValueError("%s kräver drivrutinen %s, som inte är installerad: pip install %s (och starta om bryggan)" % (self.label, self.title, self.package))
        return self.mod

    def describe(self):
        mod = self.load()
        root = (sys.modules.get(self.module.split(".")[0]) or mod) if mod is not None else None
        return {"name": self.title, "ok": mod is not None, "version": str(getattr(root, "VERSION_STRING", "") or getattr(root, "__version__", "") or ""), "via": "python", "package": self.package}


class SqlDriver(Driver):
    """A database the bridge connects to itself with a DB-API 2.0 driver (PEP 249). A subclass names the driver and says how
    to connect, list the tables, quote a name and limit a table; reading, writing and the answers are the same as for ODBC.
    A read runs in a read-only transaction where the database has one, and is rolled back."""

    port = 0
    QUOTE = '"'
    TYPES = {}
    TABLES = ""
    READ_ONLY = ""

    @staticmethod
    def endpoint(source, port):
        host = str(source.get("host") or "").strip()
        if not host:
            raise ValueError("Ange värden (host).")
        try:
            return host, int(source.get("port") or port)
        except (TypeError, ValueError):
            raise ValueError("Porten måste vara ett tal.")

    @staticmethod
    def split(name):
        """schema.table as the table list writes it -> [schema, table]; a plain name -> [name]."""
        schema, dot, table = str(name).partition(".")
        return [schema, table] if dot and schema and table else [str(name)]

    def quote(self, name):
        q = self.QUOTE
        return ".".join(q + part.replace(q, q + q) + q for part in self.split(name))

    def read_only(self, cn):
        """How the reads on this connection are kept from writing: "session" when the database has made them read-only, "rollback"
        when only the transaction that is rolled back does."""
        try:
            cur = cn.cursor()
            cur.execute(self.READ_ONLY)
            cur.close()
            return "session"
        except Exception:  # noqa: BLE001 - a server without it (TiDB): the keyword check and the rollback remain
            return "rollback"

    def finish(self, cn):
        try:
            cn.rollback()
        except Exception:  # noqa: BLE001 - nothing to roll back
            pass

    def listed(self, schema, name, source):
        return name

    def tables(self, cn, source):
        cur = cn.cursor()
        cur.execute(self.TABLES)
        out = []
        for schema, name, ttype in cur.fetchall():
            shown = self.listed(str(schema or ""), str(name), source)
            t = str(ttype or "").upper()
            if shown and t in ("BASE TABLE", "TABLE", "VIEW", "FOREIGN", "FOREIGN TABLE", "SYSTEM VERSIONED"):
                out.append({"name": shown, "type": "TABLE" if t in ("BASE TABLE", "SYSTEM VERSIONED") else t})
        return out

    def coltype(self, d):
        return self.TYPES.get(d[1], "String")

    def converter(self, d):
        """How a column's values become JSON when `convert` does not do it, or None."""
        return None

    def execute(self, cn, sql, limit):
        """Own SQL, from which the bridge reads at most one row more than the limit."""
        cur = cn.cursor()
        cur.execute(sql)
        return cur

    def leave(self, cn, cur):
        """The bridge has read what it wants of an answer."""

    def select_all(self, cn, source, table, n):
        return "SELECT * FROM %s LIMIT %d" % (self.quote(table), n)


def postgres_heeds(cn):
    """Whether PostgreSQL says that the next transaction is read-only."""
    try:
        cur = cn.cursor()
        cur.execute("SHOW transaction_read_only")
        row = cur.fetchone()
        cur.close()
        return bool(row) and str(row[0]).lower() == "on"
    except Exception:  # noqa: BLE001 - it does not know the setting
        return False


# ODBC sources that are files: a dot in a table's name is a part of it.
FILES = re.compile("text|excel|access|dbase|foxpro|paradox|sqlite", re.I)

# What a database calls itself through ODBC -> the statement that makes the session's transactions read-only.
ODBC_READ_ONLY = ((re.compile("postgres|enterprisedb|greenplum", re.I), "SET default_transaction_read_only = on"), (re.compile("mysql|mariadb|percona", re.I), "SET SESSION TRANSACTION READ ONLY"))


def guard_odbc(cn, kind):
    """Makes the reads on an ODBC connection harmless, whatever the words of a SELECT hide (a function that writes, a view that calls
    one): the driver is told that they only read, the database is asked for a read-only session where it has one, and everything
    runs in a transaction that is rolled back. Returns "session", "rollback", "file" (Access and Excel, where a question can call
    nothing that writes) or "none", when neither can be had and only the check of the words is left."""
    try:
        cn.set_attr(101, 1)  # SQL_ATTR_ACCESS_MODE, SQL_MODE_READ_ONLY: a hint that few drivers heed
    except Exception:  # noqa: BLE001 - the driver has no such mode
        pass
    try:
        product = str(cn.getinfo(17) or "")  # SQL_DBMS_NAME
    except Exception:  # noqa: BLE001
        product = ""
    guard = ""
    for names, statement in ODBC_READ_ONLY:
        if names.search(product):
            try:
                cur = cn.cursor()
                cur.execute(statement)
                cur.close()
                guard = "session" if "default_transaction" not in statement or postgres_heeds(cn) else ""
            except Exception:  # noqa: BLE001 - the transaction below remains
                pass
    try:
        cn.autocommit = False
        if cn.getinfo(46) == 0:  # SQL_TXN_CAPABLE: the driver has no transactions
            cn.autocommit = True
            raise ValueError("no transactions")
        if "oracle" in product.lower():
            cur = cn.cursor()
            cur.execute("SET TRANSACTION READ ONLY")
            cur.close()
        return guard or "rollback"
    except Exception:  # noqa: BLE001
        return guard or ("file" if kind in ("access", "excel") else "none")


class MySql(SqlDriver):
    kinds, module, package, title, label, port = ("mysql", "mariadb"), "pymysql", "pymysql", "PyMySQL", "MySQL och MariaDB", 3306
    QUOTE = "`"
    TYPES = {0: "Decimal", 246: "Decimal", 1: "Int64", 2: "Int64", 3: "Int64", 8: "Int64", 9: "Int64", 13: "Int64", 4: "Double", 5: "Double",
             10: "Date", 14: "Date", 7: "DateTime", 12: "DateTime"}
    TABLES = "SELECT table_schema, table_name, table_type FROM information_schema.tables ORDER BY table_schema, table_name"
    READ_ONLY = "SET SESSION TRANSACTION READ ONLY"
    SYSTEM = {"mysql", "information_schema", "performance_schema", "sys"}

    def connect(self, source):
        mod = self.require()
        host, port = self.endpoint(source, self.port)
        mode = str(source.get("tls") or "preferred").lower()
        # An unbuffered cursor, so that a large answer is read row by row and stops at the limit.
        try:
            cn = mod.connect(host=host, port=port, user=str(source.get("user") or ""), password=str(source.get("password") or ""),
                             database=source.get("database") or None, ssl=tls_context(mode), connect_timeout=15, charset="utf8mb4",
                             cursorclass=mod.cursors.SSCursor)
        except RuntimeError as err:
            if "cryptography" not in str(err):
                raise
            raise ValueError("Servern tar emot lösenordet bara över en krypterad anslutning: välj kryptering (tls), eller installera pip install pymysql[rsa] och starta om bryggan.")
        if mode not in ("preferred", "disabled"):
            # PyMySQL goes on without TLS when the server offers none; a mode that requires it checks the session.
            cur = cn.cursor()
            cur.execute("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
            row = cur.fetchone()
            cur.close()
            if not row or not row[1]:
                cn.close()
                raise ValueError("Servern krypterar inte anslutningen (tls: %s), så bryggan avbröt den." % mode)
        return cn

    def finish(self, cn):
        pass  # the connection closes without reading what is left of an answer; the server rolls back

    def coltype(self, d):
        # BIT(1) is a truth value, a longer one a number.
        return ("Boolean" if d[3] == 1 else "Int64") if d[1] == 16 else super().coltype(d)

    def converter(self, d):
        if d[1] == 255:  # GEOMETRY: the SRID in four bytes, then WKB
            return lambda v: (wkb_text(v[4:], int.from_bytes(v[:4], "little")) or convert(v)) if isinstance(v, bytes) else convert(v)
        if d[1] == 16:  # BIT
            return lambda v: (v != b"\x00" if d[3] == 1 else int.from_bytes(v, "big")) if isinstance(v, bytes) else convert(v)
        return None

    def execute(self, cn, sql, limit):
        cur = cn.cursor()
        cur.execute("SET SESSION sql_select_limit = %d" % (limit + 1))
        cur.close()
        return super().execute(cn, sql, limit)

    def leave(self, cn, cur):
        # PyMySQL reads the rest of an unbuffered answer when its cursor goes; the connection is closed instead.
        cur.connection = None
        if getattr(cn, "_result", None) is not None:
            cn._result.unbuffered_active = False

    def listed(self, schema, name, source):
        if schema.lower() in self.SYSTEM:
            return None
        db = str(source.get("database") or "")
        if db:
            # A dot in the name is no schema: written with its schema, the first dot is the one between them.
            return (schema + "." + name if "." in name else name) if schema.lower() == db.lower() else None
        return schema + "." + name


class Postgres(SqlDriver):
    kinds, module, package, title, label, port = ("postgres",), "pg8000.dbapi", "pg8000", "pg8000", "PostgreSQL", 5432
    TYPES = {16: "Boolean", 20: "Int64", 21: "Int64", 23: "Int64", 700: "Double", 701: "Double", 1700: "Decimal", 1082: "Date",
             1114: "DateTime", 1184: "DateTime", 17: "Byte[]"}
    TABLES = "SELECT table_schema, table_name, table_type FROM information_schema.tables ORDER BY table_schema, table_name"
    READ_ONLY = "SET default_transaction_read_only = on"
    SYSTEM = re.compile(r"^(pg_|information_schema$|crdb_internal$|_timescaledb|timescaledb_)")
    # What an extension brought (PostGIS's spatial_ref_sys, its geocoder's and topology's tables) is no data of the user's.
    EXTENSIONS = ("SELECT n.nspname, c.relname FROM pg_depend d JOIN pg_class c ON c.oid = d.objid JOIN pg_namespace n ON n.oid = c.relnamespace"
                  " WHERE d.classid = 'pg_class'::regclass AND d.deptype = 'e'")

    def connect(self, source):
        mod = self.require()
        host, port = self.endpoint(source, self.port)
        mode = str(source.get("sslmode") or "prefer").lower()
        kw = {"user": str(source.get("user") or ""), "password": str(source.get("password") or ""), "host": host, "port": port,
              "database": source.get("database") or None, "timeout": 120, "application_name": "Dataspatium-brygga"}
        try:
            return mod.connect(ssl_context=tls_context(mode), **kw)
        except mod.InterfaceError as err:
            if mode != "prefer" or "SSL" not in str(err):
                raise
            return mod.connect(ssl_context=None, **kw)  # prefer: plain when the server refuses TLS

    def read_only(self, cn):
        # Outside a transaction, so that the next one (the read) starts read-only.
        cn.autocommit = True
        try:
            super().read_only(cn)
            # A server that only speaks PostgreSQL's protocol (CrateDB, QuestDB) may take the setting without heeding it, and has no
            # transactions either.
            return "session" if postgres_heeds(cn) else "none"
        finally:
            cn.autocommit = False

    def listed(self, schema, name, source):
        if self.SYSTEM.match(schema):
            return None
        return name if schema == "public" and "." not in name else schema + "." + name

    def tables(self, cn, source):
        """information_schema leaves the materialized views out; a server that speaks PostgreSQL's protocol may have none."""
        def names(sql):
            try:
                cur = cn.cursor()
                cur.execute(sql)
                return [self.listed(str(s), str(n), source) for s, n in cur.fetchall()]
            except Exception:  # noqa: BLE001 - no such list
                cn.rollback()
                return []

        out = super().tables(cn, source) + [{"name": n, "type": "VIEW"} for n in names("SELECT schemaname, matviewname FROM pg_matviews ORDER BY 1, 2") if n]
        brought = set(names(self.EXTENSIONS))
        return [t for t in out if t["name"] not in brought]

    def converter(self, d):
        # A type of an extension: PostGIS's geometry in an own query comes as EWKB in hex.
        if d[1] is None or not isinstance(d[1], int) or d[1] < 16384:
            return None
        return lambda v: (re.fullmatch(r"0[01][0-9A-Fa-f]{16,}", v) and len(v) % 2 == 0 and wkb_text(bytes.fromhex(v)) or v) if isinstance(v, str) else convert(v)

    def execute(self, cn, sql, limit):
        """Through a cursor in the database: pg8000 reads a whole answer into memory before it gives the first row."""
        cur = cn.cursor()
        try:
            cur.execute("DECLARE dataspatium_answer NO SCROLL CURSOR FOR " + sql.strip().rstrip(";"))
        except Exception:  # noqa: BLE001 - EXPLAIN, a server without cursors, or an error that the statement itself gives again
            cn.rollback()
            return super().execute(cn, sql, limit)
        cur.execute("FETCH FORWARD %d FROM dataspatium_answer" % (limit + 1))
        return cur

    def select_all(self, cn, source, table, n):
        """PostGIS: geometry and geography columns come as WKT with their SRID (ST_AsEWKT), which the app draws on a map."""
        parts = self.split(table)
        schema, name = (parts[0], parts[1]) if len(parts) == 2 else ("public", parts[0])
        cur = cn.cursor()
        cur.execute("SELECT column_name, udt_name FROM information_schema.columns WHERE table_schema = %s AND table_name = %s ORDER BY ordinal_position", (schema, name))
        cols = cur.fetchall()
        cur.close()
        q = lambda c: '"' + str(c).replace('"', '""') + '"'  # noqa: E731
        spatial = [str(u) in ("geometry", "geography") for _c, u in cols]
        listing = ", ".join("ST_AsEWKT(%s) AS %s" % (q(c), q(c)) if s else q(c) for (c, _u), s in zip(cols, spatial)) if any(spatial) else "*"
        return "SELECT %s FROM %s LIMIT %d" % (listing, self.quote(table), n)


class Oracle(SqlDriver):
    kinds, module, package, title, label, port = ("oracle",), "oracledb", "oracledb", "python-oracledb", "Oracle", 1521
    TABLES = "SELECT NULL, table_name, 'TABLE' FROM user_tables UNION ALL SELECT NULL, view_name, 'VIEW' FROM user_views ORDER BY 2"
    READ_ONLY = "SET TRANSACTION READ ONLY"

    def load(self):
        mod = super().load()
        if mod is not None and getattr(mod, "defaults", None) is not None:
            mod.defaults.fetch_lobs = False  # CLOB as text and BLOB as bytes, not LOB objects
        return mod

    def connect(self, source):
        mod = self.require()
        host, port = self.endpoint(source, self.port)
        if not source.get("database"):
            raise ValueError("Ange tjänstnamnet (service name).")
        mode = str(source.get("tls") or "disabled").lower()
        if mode not in ("disabled", "verify_identity"):
            raise ValueError("Okänt läge för kryptering: %s" % mode)
        kw = {"user": str(source.get("user") or ""), "password": str(source.get("password") or ""), "host": host, "port": port,
              "service_name": str(source["database"]), "tcp_connect_timeout": 15}
        if mode == "verify_identity":
            kw["protocol"] = "tcps"
        return mod.connect(**kw)

    def coltype(self, d):
        code = str(getattr(d[1], "name", d[1]) or "").upper()
        if "NUMBER" in code:
            return "Int64" if len(d) > 5 and d[4] and d[5] == 0 else "Double"
        if "BINARY_FLOAT" in code or "BINARY_DOUBLE" in code:
            return "Double"
        if "DATE" in code or "TIMESTAMP" in code:
            return "DateTime"
        if "BOOLEAN" in code:
            return "Boolean"
        if "RAW" in code or "BLOB" in code:
            return "Byte[]"
        return "String"

    def select_all(self, cn, source, table, n):
        return "SELECT * FROM %s FETCH FIRST %d ROWS ONLY" % (self.quote(table), n)


DRIVERS = [MySql(), Postgres(), Oracle()]
DRIVER_OF = {k: d for d in DRIVERS for k in d.kinds}


class Mongo(Driver):
    """MongoDB with PyMongo (Apache-2.0) when it is installed: the collections are the tables, and a document is a row with its
    top-level fields as columns, nested values as JSON and ObjectId and dates as text. It reads with find (a limit, a JSON filter,
    projection and sort) or an aggregation pipeline, never anything else. JavaScript ($where, $function, $accumulator, code
    values) and change streams are refused always; a pipeline that writes ($out, $merge) is a write, refused while the bridge is
    read-only and approved one by one when it is not. Filters may use Extended JSON ({"$oid": ...}, {"$date": ...}) when PyMongo's
    bson.json_util is there."""

    kinds, module, package, title, label = ("mongodb",), "pymongo", "pymongo", "PyMongo", "MongoDB"
    REFUSED = {"$where", "$function", "$accumulator", "$changeStream"}
    WRITES = {"$out", "$merge"}
    SAMPLE = 100
    MAX_TIME_MS = 60000

    def __init__(self):
        super().__init__()
        self.json_util = None

    def load(self):
        if not self.tried and super().load() is not None:
            try:
                self.json_util = importlib.import_module("bson.json_util")
            except ImportError:
                self.json_util = None
        return self.mod

    def connect(self, source):
        """(client, database): the database named, or the one in the address. The client is closed by the caller."""
        mod = self.require()
        uri = str(source.get("uri") or "").strip()
        if not re.match(r"(?i)^mongodb(\+srv)?://", uri):
            raise ValueError("Ange adressen till MongoDB (mongodb:// eller mongodb+srv://).")
        kw = {"serverSelectionTimeoutMS": 15000, "connectTimeoutMS": 15000, "appname": "Dataspatium-brygga"}
        if source.get("user"):
            kw.update(username=str(source["user"]), password=str(source.get("password") or ""))
        client = mod.MongoClient(uri, **kw)
        name = str(source.get("database") or "").strip()
        if name:
            return client, client[name]
        try:
            return client, client.get_default_database()
        except Exception:  # noqa: BLE001 - no database in the address either
            client.close()
            raise ValueError("Ange databasen, i fältet eller i adressen.")

    def refuse(self, node):
        if isinstance(node, dict):
            for k, v in node.items():
                if str(k) in self.REFUSED:
                    raise Refused(403, "Bryggan kör aldrig JavaScript ($where, $function, $accumulator) eller ändringsströmmar ($changeStream) i MongoDB.")
                self.refuse(v)
        elif isinstance(node, (list, tuple)):
            for v in node:
                self.refuse(v)
        elif type(node).__name__ in ("Code", "CodeWithScope"):
            raise Refused(403, "Bryggan kör aldrig JavaScript ($where, $function, $accumulator) eller ändringsströmmar ($changeStream) i MongoDB.")

    def writes(self, node):
        if isinstance(node, dict):
            return any(str(k) in self.WRITES or self.writes(v) for k, v in node.items())
        if isinstance(node, (list, tuple)):
            return any(self.writes(v) for v in node)
        return False

    def parse(self, value, what, kind=dict):
        """JSON text, or an object from the app, as MongoDB's own (Extended JSON when bson is there), checked for JavaScript."""
        if value is None or value == "":
            return None
        try:
            if self.json_util is not None:
                value = self.json_util.loads(value if isinstance(value, str) else json.dumps(value))
            elif isinstance(value, str):
                value = json.loads(value)
        except Exception as err:  # noqa: BLE001 - JSON or Extended JSON that does not parse
            raise ValueError("%s är inte giltig JSON: %s" % (what, err))
        if not isinstance(value, kind):
            raise ValueError("%s ska vara %s i JSON." % (what, "ett objekt" if kind is dict else "en lista"))
        self.refuse(value)
        return value

    def command(self, text):
        """("find" or "aggregate", the command) of a query in MongoDB's own JSON command form."""
        cmd = self.parse(text, "Frågan")
        if cmd and cmd.get("find"):
            return "find", cmd
        if cmd and cmd.get("aggregate"):
            if not isinstance(cmd.get("pipeline"), list):
                raise ValueError("aggregate behöver en pipeline, en lista med steg.")
            return "aggregate", cmd
        raise ValueError('En fråga till MongoDB är ett JSON-kommando: {"find": "samling", "filter": {...}} eller {"aggregate": "samling", "pipeline": [...]}.')

    def is_write(self, text):
        kind, cmd = self.command(text)
        return kind == "aggregate" and self.writes(cmd["pipeline"])

    @staticmethod
    def plain(v):
        """A value that is not JSON (ObjectId, dates, Decimal128, bytes) as the bridge answers it."""
        return convert(v.to_decimal()) if hasattr(v, "to_decimal") else convert(v)

    @staticmethod
    def value(v):
        return json.dumps(v, ensure_ascii=False, default=Mongo.plain) if isinstance(v, (dict, list, tuple)) else Mongo.plain(v)

    @staticmethod
    def type_of(v):
        if hasattr(v, "to_decimal"):
            return "Decimal"
        return "String" if isinstance(v, (dict, list, tuple)) else type_name(v)

    def table(self, docs, limit):
        """Documents -> {columns, rows, truncated}: the fields in the order first seen, a column's type from its first value."""
        names, seen, samples, rows, truncated = [], set(), {}, [], False
        for d in docs:
            if len(rows) >= limit:
                truncated = True
                break
            row = {}
            for k, v in (d if isinstance(d, dict) else {"value": d}).items():
                k = str(k)
                if k not in seen:
                    seen.add(k)
                    names.append(k)
                if k not in samples and v is not None:
                    samples[k] = v
                row[k] = self.value(v)
            rows.append(row)
        return keep_digits({"columns": [{"name": k, "type": self.type_of(samples[k]) if k in samples else "String"} for k in names], "rows": [[r.get(k) for k in names] for r in rows], "truncated": truncated})

    def tables(self, source):
        client, db = self.connect(source)
        try:
            kinds_of = {"view": "VIEW", "timeseries": "TIMESERIES"}
            out = [{"name": str(c.get("name")), "type": kinds_of.get(str(c.get("type") or ""), "TABLE")} for c in db.list_collections() if not str(c.get("name") or "").startswith("system.")]
            return sorted(out, key=lambda t: t["name"])
        finally:
            client.close()

    def columns(self, source, table):
        """The fields of the first documents (SAMPLE), as a collection has no columns of its own."""
        client, db = self.connect(source)
        try:
            sample = self.table(db[str(table)].find({}, None, limit=self.SAMPLE, max_time_ms=self.MAX_TIME_MS), self.SAMPLE)
        finally:
            client.close()
        return [dict(c, nullable=True) for c in sample["columns"]]

    def find(self, source, table, limit, flt=None, projection=None, sort=None, skip=0):
        """find with one document more than the limit, so that a large collection is not read whole."""
        client, db = self.connect(source)
        try:
            kw = {"limit": limit + 1, "max_time_ms": self.MAX_TIME_MS}
            if sort:
                kw["sort"] = list(sort.items())
            if skip:
                kw["skip"] = max(0, int(skip))
            return self.table(db[str(table)].find(flt or {}, projection or None, **kw), limit)
        finally:
            client.close()

    def rows(self, source, table, limit, flt=None, projection=None):
        return self.find(source, table, limit, self.parse(flt, "Filtret"), self.parse(projection, "Projektionen"))

    def query(self, source, text, limit, write=False):
        kind, cmd = self.command(text)
        coll = str(cmd.get(kind))
        if kind == "find":
            n = max(1, min(limit, int(cmd["limit"]))) if cmd.get("limit") else limit
            for part in ("filter", "projection", "sort"):
                if cmd.get(part) is not None and not isinstance(cmd.get(part), dict):
                    raise ValueError("%s ska vara ett objekt i JSON." % part)
            return self.find(source, coll, n, cmd.get("filter"), cmd.get("projection"), cmd.get("sort"), cmd.get("skip") or 0)
        pipeline = list(cmd["pipeline"])
        client, db = self.connect(source)
        try:
            if write:
                # $out and $merge write where the pipeline says and give no count back.
                for _doc in db[coll].aggregate(pipeline, maxTimeMS=self.MAX_TIME_MS):
                    pass
                return {"affected": -1}
            return self.table(db[coll].aggregate(pipeline + [{"$limit": limit + 1}], maxTimeMS=self.MAX_TIME_MS), limit)
        finally:
            client.close()


MONGO = Mongo()


def kinds():
    """The kinds of source this bridge can open now."""
    return ["sqlite"] + (["dsn", "odbc", "access", "excel"] if pyodbc else []) + [k for d in DRIVERS + [MONGO] if d.load() is not None for k in d.kinds]


def client_of(info):
    """{name, version, session} of a program, by what it says itself (session: one connection of it, no secret): without control characters, and short."""
    info = info if isinstance(info, dict) else {}
    clean = lambda x: "".join(c for c in str(x or "") if c.isprintable()).strip()
    named = clean(info.get("title") or info.get("name"))
    if len(named) > 100:  # between two words, as the app does it
        named = (named[:100].rpartition(" ")[0].rstrip(" ,;:(") or named[:99]) + "\u2026"
    return {"name": named, "version": clean(info.get("version"))[:60], "session": clean(info.get("session"))[:60]}


class Commands:
    """POST /commands from a program on this computer (the CLI tools/dataspatium.py, an MCP client), picked up by the app that has
    Styrning utifrån on (GET /commands/next), run there under the app's own rules (a writing command is approved by the person)
    and answered back (POST /commands/<id>/result). The app registers its commands first (POST /commands/catalog); without an app
    that polled within PAGE_TIMEOUT seconds a command is refused. POST /commands/<id>/cancel takes a queued command out of the queue
    and marks a running one cancelling, which the app sees in GET /commands/<id> and stops at its next check. Everything is behind
    the token, on 127.0.0.1 only."""

    MAX_QUEUE = 100
    MAX_WAIT = 60.0
    TTL = 1800.0
    MAX_DONE = 100
    MAX_AGE = 6 * 3600.0
    PAGE_TIMEOUT = 90.0

    def __init__(self):
        self.lock = threading.Condition()
        self.items = {}
        self.queue = []
        self.catalog = None
        self.seen = 0.0
        self.seq = 0
        self.mcp = None

    def connected(self):
        return self.catalog is not None and time.time() - self.seen < self.PAGE_TIMEOUT

    def register(self, commands):
        with self.lock:
            self.catalog = [c for c in (commands or []) if isinstance(c, dict) and c.get("name")]
            self.seen = time.time()
            self.lock.notify_all()
        return {"registered": len(self.catalog)}

    def shown(self):
        with self.lock:
            self._expire()
            return {"connected": self.connected(), "commands": list(self.catalog or []), "queued": len(self.queue)}

    def submit(self, body, client=None):
        """Queue a command; `client` is the program that asks, {name, version}, as it says itself."""
        client = client or client_of(body.get("client"))
        with self.lock:
            self._expire()
            if not self.connected():
                return 409, {"error": "Ingen app är ansluten: öppna Dataspatium, anslut bryggan och slå på Styrning utifrån under Hantera → Internetåtkomst"}
            if len(self.queue) >= self.MAX_QUEUE:
                return 429, {"error": "Kön är full"}
            name = str(body.get("name") or "").strip()
            if not name:
                return 400, {"error": "Ange name"}
            args = body.get("args")
            self.seq += 1
            cid = "c%d-%s" % (self.seq, secrets.token_hex(4))
            self.items[cid] = {"id": cid, "name": name, "args": args if isinstance(args, dict) else {}, "client": client, "state": "queued", "at": time.time()}
            self.queue.append(cid)
            self.lock.notify_all()
            return 202, {"id": cid, "state": "queued"}

    def next(self, wait):
        """The next queued command for the app, or {} after `wait` seconds."""
        with self.lock:
            end = time.time() + wait
            # The app runs one command at a time and answers before it asks for the next: one still running was lost with its page.
            for it in self.items.values():
                if it["state"] in ("running", "cancelling"):
                    it.update({"state": "done", "ok": False, "error": MCP_LOST, "lost": True, "done_at": time.time()})
            self.lock.notify_all()
            while True:
                self.seen = time.time()
                self._expire()
                if self.queue:
                    cid = self.queue.pop(0)
                    it = self.items[cid]
                    it["state"] = "running"
                    it["started"] = time.time()
                    return {"id": cid, "name": it["name"], "args": it["args"], "client": it["client"], "clients": self.clients()}
                left = end - time.time()
                if left <= 0:
                    return {"clients": self.clients()}
                self.lock.wait(min(left, 5.0))

    def clients(self):
        """The names of the AI programs that have connected over /mcp."""
        return self.mcp.clients() if self.mcp else []

    def finish(self, cid, body):
        with self.lock:
            it = self.items.get(cid)
            if not it:
                return 404, {"error": "Okänt kommando " + cid}
            it.update({"state": "done", "lost": False, "cancelled": it["state"] == "cancelling", "ok": bool(body.get("ok")), "result": body.get("result"), "error": body.get("error"), "done_at": time.time()})
            self.seen = time.time()
            self.lock.notify_all()
            return 200, {"id": cid, "state": "done"}

    def status(self, cid, wait):
        """A command's state, waited for up to `wait` seconds when it is not done."""
        with self.lock:
            end = time.time() + wait
            while True:
                it = self.items.get(cid)
                if not it:
                    return 404, {"error": "Okänt kommando " + cid}
                if it["state"] in ("done", "cancelled", "cancelling") or time.time() >= end:
                    return 200, {k: it.get(k) for k in ("id", "name", "state", "ok", "result", "error", "cancelled")}
                self.lock.wait(min(end - time.time(), 5.0))

    def alive(self):
        """The app asked about the command it runs: it is there, however long that takes."""
        with self.lock:
            self.seen = time.time()

    def cancel(self, cid):
        """A queued command is cancelled at once; a running one is marked, and the app stops it at its next check."""
        with self.lock:
            it = self.items.get(cid)
            if not it:
                return 404, {"error": "Okänt kommando " + cid}
            if it["state"] == "queued":
                self.queue.remove(cid)
                it.update({"state": "cancelled", "cancelled": True, "ok": False, "error": "Avbrutet", "done_at": time.time()})
                self.lock.notify_all()
                return 200, {"id": cid, "state": "cancelled"}
            if it["state"] in ("running", "cancelling"):
                it["state"] = "cancelling"
                self.lock.notify_all()
                return 202, {"id": cid, "state": "cancelling"}
            return 409, {"error": "Kommandot är redan klart", "id": cid, "state": it["state"]}

    def _expire(self):
        """What is done goes after a while, and the oldest first when they are many; what waits or runs stays while the app is there."""
        now = time.time()
        done = sorted((it["done_at"], cid) for cid, it in self.items.items() if it.get("done_at"))
        gone = {cid for at, cid in done if now - at > self.TTL} | {cid for _at, cid in done[:-self.MAX_DONE]}
        for cid, it in self.items.items():
            age = now - it["at"]
            if not it.get("done_at") and (age > self.MAX_AGE or (age > 600 and not self.connected())):
                gone.add(cid)
        for cid in gone:
            self.items.pop(cid, None)
            if cid in self.queue:
                self.queue.remove(cid)



# ---- a model opened in FreeCAD or Blender with Bonsai, a GeoPackage in QGIS (--allow-edit) ----
# The three programs and where they usually are; the app names one of them ("freecad", "bonsai" or "qgis"), never a program or a
# command. `ext` is the file's ending; QGIS on Windows is its qgis-bin.exe (qgis-ltr-bin.exe for the long-term release), which
# reads its own .env beside it, never a qgis*.bat launcher (a batch file runs in cmd.exe, a shell).
PROGRAMS = {
    "freecad": {"label": "FreeCAD", "flag": "--freecad", "ext": ".ifc", "commands": ("FreeCAD", "freecad"),
                "places": (r"%ProgramFiles%\FreeCAD*\bin\FreeCAD.exe", r"%LOCALAPPDATA%\Programs\FreeCAD*\bin\FreeCAD.exe",
                           "/Applications/FreeCAD.app/Contents/MacOS/FreeCAD", "~/Applications/FreeCAD.app/Contents/MacOS/FreeCAD")},
    "bonsai": {"label": "Blender", "flag": "--blender", "ext": ".ifc", "commands": ("blender",),
               "places": (r"%ProgramFiles%\Blender Foundation\Blender*\blender.exe",
                          "/Applications/Blender.app/Contents/MacOS/Blender", "~/Applications/Blender.app/Contents/MacOS/Blender")},
    "qgis": {"label": "QGIS", "flag": "--qgis", "ext": ".gpkg", "commands": ("qgis-bin", "qgis"),
             "places": (r"%ProgramFiles%\QGIS*\bin\qgis*-bin.exe", r"C:\OSGeo4W\bin\qgis*-bin.exe",
                        "/Applications/QGIS*.app/Contents/MacOS/QGIS", "~/Applications/QGIS*.app/Contents/MacOS/QGIS")},
}
# FreeCAD runs a macro file given on its command line: it opens the model with the BIM workbench's NativeIFC (FreeCAD 1.x).
FREECAD_MACRO = """# Dataspatium: opens the model with the BIM workbench (NativeIFC) of FreeCAD 1.x.
import os
import subprocess
import sys
import FreeCAD
import FreeCADGui
PATH = %s
# Packages FreeCAD's own IfcOpenShell may lack (FreeCAD 1.0.1: typing_extensions), which the macro offers to install.
MISSING_OK = ("typing_extensions",)
try:
    FreeCADGui.activateWorkbench("BIMWorkbench")
except Exception as err:
    FreeCAD.Console.PrintWarning("Dataspatium: BIM-bänken startade inte: " + str(err) + "\\n")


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
    FreeCAD.Console.PrintWarning("Dataspatium: NativeIFC startade inte: " + str(err) + "\\n")
    from PySide import QtGui
    missing = getattr(err, "name", None) or ""
    try:
        if missing in MISSING_OK:
            ask = QtGui.QMessageBox.question(None, "Dataspatium", "FreeCAD:s egen IfcOpenShell saknar paketet " + missing + ", som NativeIFC behöver för att öppna modellen.\\n\\nSka det installeras från PyPI i FreeCAD:s användarmapp (den som Addon Manager använder)? Det påverkar inget annat på datorn.", QtGui.QMessageBox.Yes | QtGui.QMessageBox.No)
            if ask != QtGui.QMessageBox.Yes:
                raise RuntimeError("inte installerat")
            dm_install(missing)
        else:
            QtGui.QMessageBox.warning(None, "Dataspatium", "FreeCAD kunde inte öppna modellen med NativeIFC: " + str(err) + "\\n\\nFreeCAD:s egen uppdatering av IfcOpenShell kommer nu.")
            FreeCADGui.runCommand("IFC_UpdateIOS")
        dm_forget()
        dm_open()
    except Exception as again:
        QtGui.QMessageBox.warning(None, "Dataspatium", "Modellen öppnades inte: " + str(again) + "\\n\\nÖppna den för hand med Arkiv > Öppna: " + PATH)
"""
# Blender runs one Python line at start: Bonsai loads the model as its IFC project once the window is up.
BLENDER_EXPR = "import bpy; bpy.app.timers.register(lambda: bpy.ops.bim.load_project(filepath=%s) and None, first_interval=1.0)"
# QGIS runs a script file at start (--code): every layer of the GeoPackage, its tables without geometry too, in a group named
# after the file, polygons at the bottom and points on top, with a style the app sent for a layer (a QML file beside it), and
# the map on the layers. QGIS 3.x and 4.x (qgis.PyQt is PyQt5 or PyQt6).
QGIS_SCRIPT = """# Dataspatium: adds every layer of the GeoPackage to the project (QGIS 3.x and 4.x).
import os
from osgeo import ogr
from qgis.core import QgsProject, QgsVectorLayer, QgsWkbTypes
from qgis.PyQt.QtCore import QTimer
from qgis.utils import iface
PATH = %s
STYLES = %s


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
"""
# A style the app may send per layer for QGIS: at most this many, each at most this large.
MAX_STYLES = 64
MAX_STYLE_BYTES = 2 * 1024 * 1024
RESERVED = re.compile(r"(?i)^(con|prn|aux|nul|com\d|lpt\d)$")


def natural(path):
    """A sort key that orders "Blender 4.10" after "Blender 4.9"."""
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", path)]


def has_bonsai(exe):
    """Whether the Blender at exe has Bonsai among its extensions or add-ons, by its version's user folder (Windows, macOS, Linux);
    None when the version cannot be told from the path."""
    m = re.search(r"(\d+\.\d+)", os.path.dirname(exe))
    if not m:
        return None
    v = m.group(1)
    roots = [os.path.join(os.environ.get("APPDATA", ""), "Blender Foundation", "Blender", v),
             os.path.expanduser("~/Library/Application Support/Blender/" + v), os.path.expanduser("~/.config/blender/" + v)]
    for root in roots:
        if glob.glob(os.path.join(root, "extensions", "*", "bonsai")) or os.path.isdir(os.path.join(root, "scripts", "addons", "bonsai")):
            return True
    return False


BATCH = re.compile(r"(?i)\.(bat|cmd)$")


def find_program(app, given=""):
    """The program's file: the one given at start (when it is a file; a QGIS launcher qgis*.bat is its qgis*-bin.exe beside it),
    else the newest in a usual place (for Bonsai the newest Blender that has it, as a newer Blender may not), else on the PATH.
    A batch file is never the program: it would run in cmd.exe."""
    if given:
        if BATCH.search(given):
            given = BATCH.sub("-bin.exe", given)
        return os.path.abspath(given) if os.path.isfile(given) else None
    spec = PROGRAMS[app]
    for place in spec["places"]:
        hits = [h for h in sorted(glob.glob(os.path.expanduser(os.path.expandvars(place))), key=natural, reverse=True) if "%" not in h]
        if app == "bonsai" and len(hits) > 1:
            hits = [h for h in hits if has_bonsai(h)] or hits
        if hits:
            return hits[0]
    for name in spec["commands"]:
        hit = shutil.which(name)
        if hit and not BATCH.search(hit):
            return hit
    return None


def py_literal(text):
    """A Python string literal of text, in single quotes (the same form as the PowerShell bridge writes)."""
    return "'" + str(text).replace("\\", "\\\\").replace("'", "\\'") + "'"


def safe_name(name, ext=".ifc"):
    """The file name to write: the last part of the name, letters, digits, space, dot, dash and underscore, at most 80 characters
    before the ending (.ifc, or .gpkg for QGIS), never a name Windows keeps for a device."""
    base = re.split(r"[\\/]", str(name or ""))[-1]
    base = re.sub(r"(?i)" + re.escape(ext) + "$", "", base)
    base = re.sub(r"[^\w .-]+", "_", base)
    base = re.sub(r"\s+", " ", base).strip(" .")[:80].strip(" .")
    if not base or RESERVED.match(base.split(".")[0]):
        base = "modell" if ext == ".ifc" else "karta"
    return base + ext


def start_program(argv, cwd, env=None):
    """Start the program without a shell, its window on its own, with `env` added to this process's environment; the bridge
    never waits for it."""
    return subprocess.Popen(argv, cwd=cwd, env=dict(os.environ, **env) if env else None, shell=False, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)


class Edits:
    """POST /edit writes the app's model or GeoPackage into a folder of its own under the bridge's work folder and starts FreeCAD,
    Blender or QGIS with it; GET /edit/<id> tells whether the program is still open and how many times the file has been saved (a change of its time or
    size that has settled for SETTLE seconds is one save), GET /edit/<id>/file gives the file as saved and POST /edit/<id>/close
    ends the edit, removing its folder once the program has ended (or when the bridge stops). The program is never ended by the
    bridge. `launch(argv, cwd, env)` starts it (tools/check_bridge.py puts a stand-in there)."""

    SETTLE = 1.0
    MAX_MB = 1024
    ID = re.compile(r"^e\d+-[0-9a-f]{8}$")

    def __init__(self, given=None, root=None, launch=None):
        given = given or {}
        self.programs = {app: find_program(app, given.get(app) or "") for app in PROGRAMS}
        self.root = os.path.realpath(root or tempfile.mkdtemp(prefix="dataspatium-edit-"))
        self.launch = launch or start_program
        self.items = {}
        self.lock = threading.Lock()
        self.seq = 0

    def shown(self):
        return {app: bool(path) for app, path in self.programs.items()}

    def command(self, app, exe, path, folder, styles=None):
        """The program's command line and the environment it gets besides this process's."""
        if app == "freecad":
            macro = os.path.join(folder, "oppna.FCMacro")
            with open(macro, "w", encoding="utf-8") as fh:
                fh.write(FREECAD_MACRO % py_literal(path))
            return [exe, macro], None
        if app == "qgis":
            # A save writes the whole GeoPackage (no -wal file beside it), so that the file the bridge hands back is all of it.
            script = os.path.join(folder, "oppna-qgis.py")
            shown = "{" + ", ".join("%s: %s" % (py_literal(k), py_literal(v)) for k, v in sorted((styles or {}).items())) + "}"
            with open(script, "w", encoding="utf-8") as fh:
                fh.write(QGIS_SCRIPT % (py_literal(path), shown))
            return [exe, "--code", script], {"OGR_SQLITE_JOURNAL": "DELETE"}
        return [exe, "--python-expr", BLENDER_EXPR % py_literal(path)], None

    @staticmethod
    def styles_of(body):
        """The styles the app sent for QGIS: [{layer, qml}] -> {layer: qml}, or an error. A layer is named as in the GeoPackage."""
        given = body.get("styles") or []
        if not isinstance(given, list) or len(given) > MAX_STYLES:
            return None, "Högst %d stilar" % MAX_STYLES
        out = {}
        for item in given:
            layer = str((item or {}).get("layer") or "") if isinstance(item, dict) else ""
            qml = (item or {}).get("qml") if isinstance(item, dict) else None
            if not re.match(r"^[\w .-]{1,80}$", layer) or not isinstance(qml, str) or not qml.lstrip().startswith("<") or len(qml.encode("utf-8")) > MAX_STYLE_BYTES:
                return None, "En stil ska ha ett lagernamn och en QML-text"
            out[layer] = qml
        return out, None

    def start(self, body):
        app = str(body.get("app") or "")
        if app not in PROGRAMS:
            return 400, {"error": "Okänt program: bryggan öppnar bara freecad, bonsai eller qgis"}
        exe = self.programs.get(app)
        spec = PROGRAMS[app]
        if not exe:
            return 409, {"error": "%s hittades inte på datorn. Starta bryggan med %s och sökvägen till programmet." % (spec["label"], spec["flag"])}
        try:
            data = base64.b64decode(str(body.get("bytes") or ""), validate=True)
        except (ValueError, TypeError):
            return 400, {"error": "Filen ska vara base64"}
        if not data:
            return 400, {"error": "Filen är tom"}
        styles, bad = self.styles_of(body) if app == "qgis" else ({}, None)
        if bad:
            return 400, {"error": bad}
        if app == "qgis" and not data.startswith(b"SQLite format 3\x00"):
            return 400, {"error": "QGIS öppnar här bara en GeoPackage"}
        with self.lock:
            self.seq += 1
            eid = "e%d-%s" % (self.seq, secrets.token_hex(4))
        folder = os.path.join(self.root, eid)
        path = os.path.join(folder, safe_name(body.get("name"), spec["ext"]))
        if os.path.commonpath([os.path.realpath(path), self.root]) != self.root or os.path.dirname(os.path.realpath(path)) != os.path.realpath(folder):
            return 400, {"error": "Filnamnet går inte att använda"}
        os.makedirs(folder)
        with open(path, "wb") as fh:
            fh.write(data)
        qml = {}
        for i, (layer, text) in enumerate(sorted(styles.items())):
            qml[layer] = os.path.join(folder, "stil-%d.qml" % (i + 1))
            with open(qml[layer], "w", encoding="utf-8") as fh:
                fh.write(text)
        st = os.stat(path)
        try:
            argv, env = self.command(app, exe, path, folder, qml)
            proc = self.launch(argv, folder, env)
        except OSError as err:
            shutil.rmtree(folder, ignore_errors=True)
            return 500, {"error": "Kunde inte starta %s: %s" % (spec["label"], err)}
        it = {"id": eid, "app": app, "name": os.path.basename(path), "path": path, "folder": folder, "proc": proc, "seen": (st.st_mtime_ns, st.st_size),
              "saves": 0, "mtime": None, "size": st.st_size, "closedBy": None, "started": datetime.datetime.now().isoformat(timespec="seconds")}
        with self.lock:
            self.items[eid] = it
        return 201, self.shown_item(it)

    def refresh(self, it):
        """The program's state and the saves since the last look; a write still in progress is counted when it has settled."""
        if it["closedBy"] is None and it["proc"] is not None and it["proc"].poll() is not None:
            it["closedBy"] = "program"
        if it["closedBy"] == "app":
            return
        try:
            st = os.stat(it["path"])
        except OSError:
            return
        sig = (st.st_mtime_ns, st.st_size)
        if sig != it["seen"] and time.time() - st.st_mtime >= self.SETTLE:
            it["seen"] = sig
            it["saves"] += 1
            it["mtime"] = datetime.datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds")
            it["size"] = st.st_size

    @staticmethod
    def shown_item(it):
        return {"id": it["id"], "app": it["app"], "name": it["name"], "path": it["path"], "state": "open" if it["closedBy"] is None else "closed",
                "closedBy": it["closedBy"], "saves": it["saves"], "mtime": it["mtime"], "size": it["size"], "started": it["started"]}

    def item(self, eid):
        return self.items.get(eid) if self.ID.match(str(eid or "")) else None

    def state(self, eid):
        with self.lock:
            it = self.item(eid)
            if not it:
                return 404, {"error": "Okänd redigering " + str(eid)}
            self.refresh(it)
            return 200, self.shown_item(it)

    def file(self, eid):
        with self.lock:
            it = self.item(eid)
            if not it:
                return 404, {"error": "Okänd redigering " + str(eid)}
            self.refresh(it)
            if it["closedBy"] == "app":
                return 410, {"error": "Redigeringen är avslutad"}
            saves, mtime, path = it["saves"], it["mtime"], it["path"]
        with open(path, "rb") as fh:
            data = fh.read()
        # A GeoPackage's changes still in a -wal file beside it are not in the file (QGIS started elsewhere, or a copy open).
        try:
            wal = os.path.getsize(path + "-wal")
        except OSError:
            wal = 0
        return 200, {"name": os.path.basename(path), "saves": saves, "mtime": mtime, "size": len(data), "wal": wal, "bytes": base64.b64encode(data).decode("ascii")}

    def close(self, eid):
        with self.lock:
            it = self.item(eid)
            if not it:
                return 404, {"error": "Okänd redigering " + str(eid)}
            self.refresh(it)
            ended = it["proc"] is None or it["proc"].poll() is not None
            it["closedBy"] = "app"
            if ended:
                shutil.rmtree(it["folder"], ignore_errors=True)
            return 200, dict(self.shown_item(it), removed=ended)

    def cleanup(self):
        """At stop: the folders of edits whose program has ended; a program still open keeps its file."""
        with self.lock:
            for it in self.items.values():
                if it["proc"] is None or it["proc"].poll() is not None:
                    shutil.rmtree(it["folder"], ignore_errors=True)
        try:
            os.rmdir(self.root)
        except OSError:
            pass


# ---- a folder on this computer as a storage place for the app (--folder) ----
class Folder:
    """The folder given with --folder: the app lists, reads and writes its datasets' files at its top level, moves them into its own
    trash (the subfolder Papperskorg) and back, and removes them for good only from there. A name is a file name only (letters,
    digits, space, . _ - ( )), never a path; nothing outside the folder is reached, and a file is written whole or not at all."""
    TRASH = "Papperskorg"
    NAME = re.compile(r"\A[\w .()\-]{1,160}\Z")
    # What Windows reads as a device wherever the name stands (CON, NUL.txt).
    DEVICE = re.compile(r"(?i)\A(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]) *(\.|\Z)")

    def __init__(self, root, max_mb):
        # On Windows only a folder on a drive of this computer (no \\server\share, no \\?\ or \\.\ path), refused before the address
        # is asked for anything; a drive letter the person has given a share is theirs to choose, as in the PowerShell bridge.
        given = str(root)
        if os.name == "nt" and (re.match(r"[\\/]{2}", given) or not re.match(r"[A-Za-z]:\\", os.path.abspath(given))):
            raise SystemExit("--folder: mappen finns inte på datorn: " + given)
        self.root = os.path.realpath(os.path.abspath(given))
        if not os.path.isdir(self.root):
            raise SystemExit("--folder: mappen finns inte: " + given)
        self.max_bytes = max(1, int(max_mb or 512)) * 1024 * 1024
        self.lock = threading.Lock()

    def shown(self):
        return {"name": os.path.basename(self.root.rstrip("\\/")) or self.root, "trash": self.TRASH, "maxMb": self.max_bytes // (1024 * 1024)}

    def path(self, name, trash=False):
        name = str(name or "")
        if not self.NAME.match(name) or name.startswith(".") or name.endswith((".", " ")) or self.DEVICE.match(name) or name.casefold() == self.TRASH.casefold():
            raise Refused(400, "Ogiltigt filnamn: bara ett namn i mappen, ingen sökväg")
        base = self.base(trash)
        full = os.path.realpath(os.path.join(base, name))
        if os.path.dirname(full) != os.path.realpath(base):
            raise Refused(400, "Filen ligger utanför mappen")
        return full

    def base(self, trash):
        """The folder, or its trash; a trash that is a link would lead out of the folder and is refused."""
        if not trash:
            return self.root
        bin_ = os.path.join(self.root, self.TRASH)
        if os.path.lexists(bin_) and os.path.normcase(os.path.realpath(bin_)) != os.path.normcase(bin_):
            raise Refused(400, "Papperskorgen är en länk ut ur mappen och används inte")
        return bin_

    def list(self, trash=False):
        base = self.base(trash)
        out = []
        if os.path.isdir(base):
            for name in sorted(os.listdir(base)):
                full = os.path.join(base, name)
                if os.path.isfile(full) and not os.path.islink(full) and self.NAME.match(name) and not name.startswith("."):
                    st = os.stat(full)
                    out.append({"name": name, "size": st.st_size, "mtime": int(st.st_mtime * 1000)})
        return 200, {"files": out}

    def read(self, name, trash=False):
        full = self.path(name, trash)
        if not os.path.isfile(full):
            return 404, {"error": "Filen finns inte: " + name}
        if os.path.getsize(full) > self.max_bytes:
            return 413, {"error": "Filen är större än %d MB" % (self.max_bytes // (1024 * 1024))}
        with open(full, "rb") as fh:
            return 200, {"name": name, "bytes": base64.b64encode(fh.read()).decode("ascii")}

    def write(self, name, data):
        full = self.path(name)
        raw = base64.b64decode(str(data or ""), validate=True)
        if len(raw) > self.max_bytes:
            return 413, {"error": "Filen är större än %d MB" % (self.max_bytes // (1024 * 1024))}
        # Into a new file beside it (never one that is there, which could be a link), then in its place.
        tmp = os.path.join(self.root, "." + secrets.token_hex(16) + ".skrivs")
        with self.lock:
            try:
                with open(tmp, "xb") as fh:
                    fh.write(raw)
                os.replace(tmp, full)
            finally:
                if os.path.exists(tmp):
                    os.remove(tmp)
        return 200, {"name": name, "size": len(raw)}

    def move(self, name, to_trash):
        src = self.path(name, not to_trash)
        dst = self.path(name, to_trash)
        if not os.path.isfile(src):
            return 404, {"error": "Filen finns inte: " + name}
        with self.lock:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            os.replace(src, dst)
        return 200, {"name": name, "trash": to_trash}

    def purge(self, name):
        full = self.path(name, True)
        if not os.path.isfile(full):
            return 404, {"error": "Filen finns inte i papperskorgen: " + name}
        os.remove(full)
        return 200, {"name": name, "purged": True}


class Converter:
    """POST /convert: a DWG drawing from the app through the converter the user named with --dwg-converter. The command is split
    once, when the bridge starts, at spaces outside double quotes; the page's bytes are written as ritning.dwg in a folder of the
    call's own, the command is run there without a shell and what it leaves as DXF is answered. One drawing at a time, ended after
    TIMEOUT seconds. `run(argv, cwd, timeout)` runs it and gives the exit code (tools/check_bridge.py puts a stand-in there)."""

    MAX_MB = 256
    MAX_OUT_MB = 512
    TIMEOUT = 300
    MARKS = ("{in}", "{out}", "{infolder}", "{outfolder}")

    def __init__(self, command, run=None):
        words = [w.replace('"', "") for w in re.findall(r'(?:[^\s"]|"[^"]*")+', command)]
        program = shutil.which(words[0]) if words else None
        if not program or not os.path.isfile(program):
            raise ValueError("--dwg-converter: programmet hittades inte: " + (words[0] if words else ""))
        if re.search(r"(?i)\.(bat|cmd|ps1|vbs|js|wsf)$", program):
            raise ValueError("--dwg-converter: ange programmet självt, inte en skriptfil: " + program)
        self.argv = [os.path.abspath(program)] + words[1:]
        if not any(m in w for w in words[1:] for m in self.MARKS):
            self.argv += ["{in}", "{out}"]
        self.run = run or self.start
        self.lock = threading.Lock()

    @staticmethod
    def start(argv, cwd, timeout):
        return subprocess.run(argv, cwd=cwd, shell=False, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=timeout, check=False).returncode

    def convert(self, text):
        try:
            data = base64.b64decode(text if isinstance(text, str) else "", validate=True)
        except ValueError:
            return 400, {"error": "Filen ska vara base64"}
        if not re.match(rb"AC10\d\d", data[:6]):
            return 400, {"error": "Filen är ingen DWG-ritning"}
        if not self.lock.acquire(blocking=False):
            return 409, {"error": "Bryggan omvandlar redan en ritning"}
        root = None
        try:
            root = os.path.realpath(tempfile.mkdtemp(prefix="dataspatium-dwg-"))
            where = {"{infolder}": os.path.join(root, "in"), "{outfolder}": os.path.join(root, "ut")}
            for folder in list(where.values()):
                os.mkdir(folder)
            where["{in}"] = os.path.join(where["{infolder}"], "ritning.dwg")
            where["{out}"] = os.path.join(where["{outfolder}"], "ritning.dxf")
            with open(where["{in}"], "wb") as f:
                f.write(data)
            argv = [self.argv[0]] + [re.sub(r"\{(?:in|out|infolder|outfolder)\}", lambda m: where[m.group(0)], w) for w in self.argv[1:]]
            try:
                code = self.run(argv, root, self.TIMEOUT)
            except subprocess.TimeoutExpired:
                return 504, {"error": "Omvandlaren blev inte klar på %d sekunder och avbröts" % self.TIMEOUT}
            except OSError as err:
                return 500, {"error": "Omvandlaren kunde inte startas: " + str(err)}
            made = [where["{out}"]] + sorted(glob.glob(os.path.join(glob.escape(where["{outfolder}"]), "*.[dD][xX][fF]")))
            path = next((p for p in made if os.path.isfile(p) and not os.path.islink(p) and os.path.getsize(p)), None)
            if not path:
                return 422, {"error": "Omvandlaren lämnade ingen DXF-fil (slutkod %s)" % code}
            size = os.path.getsize(path)
            if size > self.MAX_OUT_MB * 1024 * 1024:
                return 413, {"error": "DXF-filen är större än %d MB" % self.MAX_OUT_MB}
            with open(path, "rb") as f:
                return 200, {"bytes": base64.b64encode(f.read()).decode("ascii"), "size": size, "code": code}
        finally:
            # What a stopped converter had started ends a moment after it, and Windows keeps the folder it stands in until then.
            for _ in range(40):
                if not root or not os.path.isdir(root):
                    break
                shutil.rmtree(root, ignore_errors=True)
                if os.path.isdir(root):
                    time.sleep(0.05)
            self.lock.release()


# ---- an AI chat (--chat) ----
WEB_APP = "https://marwiss.github.io/Dataspatium/"
MCP_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
MCP_WORDS = ("The tools are the commands of the Dataspatium app open on this computer. Read with list_datasets, describe_dataset, read_rows and run_sql before "
             "changing anything; a tool that changes something waits until the person has approved it in the app. A tool that takes long answers with "
             "the number of its run: read_run gives its answer later, and stop_run stops it.")
MCP_RUNNING = "The command still runs, or waits for the person's answer in the app. Call read_run with this number for its answer, or stop_run to stop it."
MCP_LOST = "The app was closed, loaded anew or disconnected while the command ran, so its answer is gone. Look at the data to see whether it was done."
MCP_SILENT = "The app has not been heard from for a while: it may be closed, or busy with the command. " + MCP_RUNNING
MCP_NO_RUN = "This connection has no run with that number"
MCP_RUN = {"type": "string", "description": "the number of the run, as the command's answer gave it"}
MCP_RUN_TOOLS = [
    {"name": "read_run", "description": "The answer of a command that took long, by the number of its run. It waits a while for the answer, and says so when the command still runs.",
     "inputSchema": {"type": "object", "properties": {"run": MCP_RUN}, "required": ["run"]}, "annotations": {"readOnlyHint": True}},
    {"name": "stop_run", "description": "Stops a command that still runs or waits, by the number of its run. A change is made whole or not at all; the steps of a plan or a flow that were done stay, and the answer names them.",
     "inputSchema": {"type": "object", "properties": {"run": MCP_RUN}, "required": ["run"]}, "annotations": {"readOnlyHint": False, "destructiveHint": False}},
]
# The most base64 characters of a picture in an answer, and how each kind of picture begins.
MAX_PICTURE = 1000000
PICTURES = {"image/png": "iVBORw0KGgo", "image/jpeg": "/9j/", "image/webp": "UklGR"}


def mcp_content(ok, result, error):
    """The answer of a command as MCP content: a picture ({image: {mime_type, base64, …}}) is a picture and the rest text."""
    image = result.get("image") if ok and isinstance(result, dict) else None
    if isinstance(image, dict) and "base64" in image:
        data, kind = str(image.get("base64") or ""), str(image.get("mime_type") or "")
        if len(data) > MAX_PICTURE:
            ok, error = False, "The picture is too large for an answer: %d characters in base64, and at most %d fit. Ask for a smaller one." % (len(data), MAX_PICTURE)
        elif kind not in PICTURES or not data.startswith(PICTURES[kind]) or len(data) % 4 or not re.fullmatch(r"[A-Za-z0-9+/]+={0,2}", data):
            ok, error = False, "The app's answer has a picture that cannot be read"
        else:
            rest = dict(result, image={k: v for k, v in image.items() if k != "base64"})
            return {"content": [{"type": "image", "data": data, "mimeType": kind}, {"type": "text", "text": json.dumps(rest, ensure_ascii=False)}], "isError": False}
    return {"content": [{"type": "text", "text": json.dumps(result if ok else {"error": error}, ensure_ascii=False)}], "isError": not ok}


class Pairing:
    """The one-time code of the link that opens the app: it is given for the token once, within TTL seconds, so that the token itself
    never stands in an address or in the browser's history. The code is never logged, and an answer never repeats it."""

    TTL = 120.0

    def __init__(self):
        self.lock = threading.Lock()
        self.code = ""
        self.until = 0.0

    def fresh(self):
        with self.lock:
            self.code = new_secret(24)
            self.until = time.monotonic() + self.TTL
            return self.code

    def take(self, code):
        """Whether this is the code, which is then used up; a wrong one leaves it."""
        with self.lock:
            ok = bool(self.code) and time.monotonic() < self.until and hmac.compare_digest(self.code.encode(), str(code or "").encode())
            if ok:
                self.code = ""
            return ok


def new_secret(size):
    """A secret that can be written after an option on a command line: never one that begins with a dash, which is read as another option."""
    while True:
        text = secrets.token_urlsafe(size)
        if not text.startswith("-"):
            return text


class Mcp:
    """The app's commands as the tools of a Model Context Protocol server over HTTP (POST /mcp, one JSON answer each). It has a key of
    its own, which opens nothing else in the bridge: the AI program that keeps the key never holds the app's token."""

    WAIT = 50.0
    STOP_WAIT = 10.0
    MAX_SESSIONS = 50
    MAX_BODY = 16 * 1024 * 1024

    def __init__(self, commands, wait=0):
        """`wait`: how long a call waits for its answer before it gets the number of the run; an AI program gives up after a minute or more."""
        self.commands = commands
        self.wait = float(wait or self.WAIT)
        self.runs = {}
        self.key = new_secret(24)
        self.lock = threading.Lock()
        self.sessions = {}
        self.calls = {}
        commands.mcp = self

    def clients(self):
        with self.lock:
            return sorted({s["name"] for s in self.sessions.values()})

    def open(self, info):
        """A session of a program, by the name it says it has."""
        client = client_of(info)
        client["name"] = client["name"] or "MCP"
        # Tells this connection from another of the same name in the app; it opens nothing.
        client["session"] = secrets.token_hex(8)
        sid = new_secret(18)
        with self.lock:
            many = list(self.sessions)[:max(0, len(self.sessions) - self.MAX_SESSIONS + 1)]
        for old in many:
            self.close(old)
        with self.lock:
            self.sessions[sid] = client
        return sid

    def close(self, sid):
        """The connection ends, and with it what it started: nobody could read the answer or stop it any more."""
        with self.lock:
            known = self.sessions.pop(sid, None) is not None
            runs = self.runs.pop(sid, set())
        for cid in runs:
            self.commands.cancel(cid)
        return known

    def known(self, sid):
        with self.lock:
            return sid in self.sessions

    def tools(self):
        out = []
        for c in self.commands.shown()["commands"]:
            if c["name"] in ("read_run", "stop_run"):
                continue
            words = str(c.get("description") or "") + (" Changes the app: the person approves it in the app before it runs." if c.get("writes") else "")
            out.append({"name": c["name"], "description": words, "inputSchema": c.get("parameters") or {"type": "object", "properties": {}}, "annotations": {"readOnlyHint": not c.get("writes")}})
        return out + MCP_RUN_TOOLS

    def call(self, params, sid, mid):
        name, args = params.get("name"), params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
        if name in ("read_run", "stop_run"):
            cid = str(args.get("run") or "")
            with self.lock:
                mine = cid in self.runs.get(sid, ())
            if not mine:
                return mcp_content(False, None, MCP_NO_RUN)
            return self.stop(cid) if name == "stop_run" else self.answer(cid, sid, None)
        with self.lock:
            client = self.sessions.get(sid) or {"name": "MCP", "version": "", "session": ""}
        status, out = self.commands.submit({"name": name, "args": args}, client)
        if status != 202:
            return mcp_content(False, None, out.get("error"))
        with self.lock:
            self.runs.setdefault(sid, set()).add(out["id"])
        return self.answer(out["id"], sid, mid)

    def settled(self, cid, wait):
        """The state of a run, waited for until it is done or `wait` seconds have gone."""
        end = time.time() + wait
        while True:
            status, out = self.commands.status(cid, max(0.0, min(30.0, end - time.time())))
            if status != 200:
                return {"state": "done", "ok": False, "error": MCP_NO_RUN}
            if out["state"] in ("done", "cancelled") or time.time() >= end:
                return out
            if out["state"] == "cancelling":
                time.sleep(0.3)

    def answer(self, cid, sid, mid):
        """What the command answered, or the number of its run when that takes longer than a program waits. `mid` is the request that a
        cancel from the program names; one that only reads the run stops nothing when it is taken back."""
        slot = (sid, json.dumps(mid))
        if mid is not None:
            with self.lock:
                self.calls[slot] = cid
        try:
            out = self.settled(cid, self.wait)
        finally:
            if mid is not None:
                with self.lock:
                    self.calls.pop(slot, None)
        if out["state"] in ("done", "cancelled"):
            return mcp_content(bool(out.get("ok")), out.get("result"), out.get("error"))
        return mcp_content(True, {"run": cid, "state": "stopping" if out["state"] == "cancelling" else out["state"], "message": MCP_RUNNING if self.commands.connected() else MCP_SILENT}, None)

    def stop(self, cid):
        self.commands.cancel(cid)
        out = self.settled(cid, self.STOP_WAIT)
        if out["state"] not in ("done", "cancelled"):
            said = {"state": "stopping", "message": "The app stops it as soon as what it is doing is whole. Call read_run to see how it ended."}
        elif out.get("ok"):
            said = {"state": "finished", "message": "The command was done before it could be stopped. Call read_run for its answer."}
        else:
            said = {"state": "stopped", "message": str(out.get("error") or "")}
        return mcp_content(True, dict({"run": cid}, **said), None)

    def handle(self, msg, sid):
        """(HTTP status, answer or None, the session opened or "")."""
        if not isinstance(msg, dict):
            return 400, {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "One JSON-RPC message per request"}}, ""
        method, mid = str(msg.get("method") or ""), msg.get("id")
        params = msg.get("params") if isinstance(msg.get("params"), dict) else {}
        if method == "initialize" and mid is not None:
            wanted = str(params.get("protocolVersion") or "")
            result = {"protocolVersion": wanted if wanted in MCP_VERSIONS else MCP_VERSIONS[0], "capabilities": {"tools": {"listChanged": False}},
                      "serverInfo": {"name": "dataspatium", "version": VERSION}, "instructions": MCP_WORDS}
            return 200, {"jsonrpc": "2.0", "id": mid, "result": result}, self.open(params.get("clientInfo") if isinstance(params.get("clientInfo"), dict) else {})
        if not self.known(sid):
            # The bridge was started again: 404 makes the program begin a new session (MCP, Streamable HTTP).
            return (404 if sid else 400), {"jsonrpc": "2.0", "id": mid, "error": {"code": -32001, "message": "Unknown session: initialize first"}}, ""
        if mid is None:
            if method == "notifications/cancelled":
                with self.lock:
                    cid = self.calls.get((sid, json.dumps(params.get("requestId"))))
                if cid:
                    self.commands.cancel(cid)
            return 202, None, ""
        if method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": self.tools()}
        elif method == "tools/call":
            result = self.call(params, sid, mid)
        else:
            return 200, {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "Method not found: " + method}}, ""
        return 200, {"jsonrpc": "2.0", "id": mid, "result": result}, ""


def app_address(given=""):
    """The app that --chat opens: the address given, index.html of the folder the bridge lies in, or the app on the web."""
    if given:
        return given.split("#")[0]
    root = pathlib.Path(__file__).resolve().parent.parent
    return (root / "index.html").as_uri() if (root / "src" / "boot.js").is_file() else WEB_APP


def open_link(link):
    """Open the link in the person's browser. A system that is handed a file's address drops what stands after #, so a page of one line
    goes there; it is removed when the code in it no longer holds. Safari lets a page in a folder go only to pages of the same folder, so
    on a Mac it is put beside the app's own page when it may be, and otherwise in a folder of its own."""
    if not link.lower().startswith("file:"):
        return webbrowser.open(link)
    app = None
    if sys.platform == "darwin":
        # Without symbolic links in its path (as /var is one): Safari compares the folders as they really are.
        app = pathlib.Path(urllib.parse.unquote(urllib.parse.urlsplit(link).path)).resolve()
        link = app.as_uri() + "#" + link.partition("#")[2]
    text = '<!DOCTYPE html><meta charset="utf-8"><title>Dataspatium</title><script>location.replace(%s)</script>' % json.dumps(link).replace("<", "\\u003c")

    def write(file):
        with os.fdopen(os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as out:
            out.write(text)

    page = None
    if app:
        beside = app.parent / ("dataspatium-%s.html" % secrets.token_hex(6))
        try:
            for old in app.parent.glob("dataspatium-*.html"):
                # Left by a bridge that was ended without a chance to tidy.
                if re.fullmatch(r"dataspatium-[0-9a-f]{12}\.html", old.name) and time.time() - old.stat().st_mtime > Pairing.TTL:
                    old.unlink(missing_ok=True)
            write(beside)
            page = beside
        except OSError:
            pass  # a folder nobody may write in
    folder = None
    if not page:
        folder = tempfile.mkdtemp(prefix="dataspatium-")
        page = pathlib.Path(folder, "dataspatium.html")
        write(page)

    def remove():
        if folder:
            shutil.rmtree(folder, ignore_errors=True)
        else:
            page.unlink(missing_ok=True)

    timer = threading.Timer(Pairing.TTL, remove)
    timer.daemon = True
    timer.start()
    atexit.register(remove)
    return webbrowser.open(page.as_uri())


class Bridge:
    def __init__(self, args):
        self.allow_write = args.allow_write
        self.max_rows = args.max_rows
        self.allow_hosts = sorted({h.strip().lower() for h in (getattr(args, "allow_host", None) or []) if h.strip()})
        self.max_fetch = max(1, int(getattr(args, "max_fetch_mb", 50) or 50)) * 1024 * 1024
        self.commands = Commands() if getattr(args, "allow_commands", False) or getattr(args, "chat", False) else None
        self.mcp = Mcp(self.commands, getattr(args, "mcp_wait", 0)) if self.commands else None
        self.pairing = Pairing()
        self.edits = Edits({"freecad": getattr(args, "freecad", ""), "bonsai": getattr(args, "blender", ""), "qgis": getattr(args, "qgis", "")}) if getattr(args, "allow_edit", False) else None
        self.folder = Folder(args.folder, getattr(args, "max_folder_mb", 512)) if getattr(args, "folder", "") else None
        self.converter = Converter(args.dwg_converter) if getattr(args, "dwg_converter", "") else None
        self.log = []
        self.lock = threading.Lock()

    # ---- connections ----
    def connect(self, source, write=False):
        """(engine, connection, protection): engine is "sqlite", "odbc" or the SqlDriver, protection how a read is kept from writing
        (guard_odbc). Only a write that the bridge allows opens for writing."""
        kind = (source or {}).get("kind")
        driver = DRIVER_OF.get(kind)
        if driver:
            cn = driver.connect(source)
            return driver, cn, "" if write else driver.read_only(cn)
        if kind == "sqlite":
            path = source.get("path")
            if not path:
                raise ValueError("Ange sökvägen till SQLite-filen.")
            uri = "file:" + urllib.parse.quote(path.replace("\\", "/"), safe="/:") + ("" if self.allow_write and write else "?mode=ro")
            cn = sqlite3.connect(uri, uri=True, timeout=10)
            return "sqlite", cn, "" if write else "session"
        if not pyodbc:
            raise ValueError("Källtypen %s kräver pyodbc (pip install pyodbc)." % kind)
        if kind == "dsn":
            if not source.get("dsn"):
                raise ValueError("Ange DSN.")
            cs = "DSN=%s;" % odbc_value(source["dsn"])
            if source.get("user"):
                cs += "UID=%s;PWD=%s;" % (odbc_value(source["user"]), odbc_value(source.get("password", "")))
        elif kind == "odbc":
            cs = source.get("connectionString") or ""
            if not cs:
                raise ValueError("Ange anslutningssträngen.")
            cs = encrypted_odbc(cs)
        elif kind == "access":
            if not source.get("path"):
                raise ValueError("Ange sökvägen till Access-filen.")
            cs = "Driver={Microsoft Access Driver (*.mdb, *.accdb)};DBQ=%s;" % odbc_value(source["path"])
            if source.get("password"):
                cs += "PWD=%s;" % odbc_value(source["password"])
        elif kind == "excel":
            if not source.get("path"):
                raise ValueError("Ange sökvägen till Excel-filen.")
            cs = "Driver={Microsoft Excel Driver (*.xls, *.xlsx, *.xlsm, *.xlsb)};DBQ=%s;ReadOnly=1;" % odbc_value(source["path"])
        else:
            raise ValueError("Okänd källtyp: %s" % kind)
        # A driver without transactions (Excel, text files) refuses a connection that begins one, so that is asked for afterwards.
        try:
            cn = pyodbc.connect(cs, timeout=15, autocommit=True)
        except Exception as err:
            if kind == "odbc" and re.search("sql ?server", cs, re.I) and re.search("certif|SSL Provider", str(err), re.I):
                raise ValueError("Serverns certifikat kunde inte prövas, så bryggan anslöt inte. Litar du ändå på servern, skriv TrustServerCertificate=yes i anslutningssträngen: då krypteras anslutningen, men ingen prövar att det är rätt server. (%s)" % err) from None
            raise
        if not write:
            return "odbc", cn, guard_odbc(cn, kind)
        try:
            cn.autocommit = False
        except Exception:  # noqa: BLE001 - every statement stands by itself
            pass
        return "odbc", cn, ""

    @staticmethod
    def close(engine, cn):
        """A read is rolled back (a write has been committed before); the connection is closed."""
        try:
            if isinstance(engine, SqlDriver):
                engine.finish(cn)
            elif engine == "odbc" and not cn.autocommit:
                try:
                    cn.rollback()
                except Exception:  # noqa: BLE001 - the connection is gone, and with it what it had begun
                    pass
        finally:
            cn.close()

    @staticmethod
    def quote(kind, source, name, cn=None):
        if isinstance(kind, SqlDriver):
            return kind.quote(name)
        if kind == "odbc" and (source or {}).get("kind") in ("access", "excel"):
            return "[" + str(name).replace("]", "]]") + "]"
        if kind == "odbc":
            # The driver's own quotes (a blank for none); schema.table part by part, but not where the source is files (their names have dots).
            try:
                q, files = str(cn.getinfo(29) or " ").strip(), FILES.search(str(cn.getinfo(17) or ""))  # SQL_IDENTIFIER_QUOTE_CHAR, SQL_DBMS_NAME
            except Exception:  # noqa: BLE001
                q, files = '"', True
            return ".".join(q + part.replace(q, q + q) + q if q else part for part in ([str(name)] if files else SqlDriver.split(name)))
        return '"' + str(name).replace('"', '""') + '"'

    @classmethod
    def table_sql(cls, kind, cn, source, table, limit=0):
        """What is read of a table through sqlite and ODBC. SQL Server's geometry, geography and hierarchyid have no ODBC type that
        pyodbc knows, so there they are asked for as text."""
        name = cls.quote(kind, source, table, cn)
        if kind != "odbc" or "sql server" not in str(cn.getinfo(17) or "").lower():
            return "SELECT * FROM %s" % name
        cur = cn.cursor()
        cur.execute("SELECT c.name, t.name FROM sys.columns c JOIN sys.types t ON t.user_type_id = c.user_type_id"
                    " WHERE c.object_id = OBJECT_ID(N'%s') ORDER BY c.column_id" % name.replace("'", "''"))
        parts, special = [], False
        for column, ctype in cur.fetchall():
            c = "[" + column.replace("]", "]]") + "]"
            if ctype in ("geometry", "geography"):
                special, c = True, "CASE WHEN %s IS NOT NULL THEN CONCAT('SRID=', %s.STSrid, ';', %s.STAsText()) END AS %s" % (c, c, c, c)
            elif ctype == "hierarchyid":
                special, c = True, "%s.ToString() AS %s" % (c, c)
            parts.append(c)
        cur.close()
        return "SELECT %s%s FROM %s" % ("TOP (%d) " % limit if limit else "", ", ".join(parts) if special else "*", name)

    # ---- endpoints ----
    def info(self):
        return {"name": "Dataspatium-databasbrygga", "version": VERSION, "platform": sys.platform, "allowWrite": self.allow_write, "kinds": kinds(), "maxRows": self.max_rows, "pyodbc": bool(pyodbc),
                "drivers": {k: d.describe() for d in DRIVERS + [MONGO] for k in d.kinds}, "commands": bool(self.commands), "fetch": True, "allowHosts": self.allow_hosts,
                "edit": self.edits.shown() if self.edits else False, "folder": self.folder.shown() if self.folder else False, "convert": bool(self.converter)}

    def fetch(self, request):
        """POST /fetch: the go-between. The log has the host and the path, never the query, headers or body."""
        try:
            result = relay(set(self.allow_hosts), self.max_fetch, request)
            status = result["status"]
        except RelayError as err:
            result, status = None, err.status
            self.note_fetch(request, status)
            return status, {"error": str(err)}
        self.note_fetch(request, status, result.pop("host"), result.pop("path"))
        return 200, result

    def note_fetch(self, request, status, host=None, path=None):
        if host is None:
            u = urllib.parse.urlsplit(str(request.get("url") or ""))
            host, path = (u.hostname or ""), u.path
        with self.lock:
            self.log.append({"at": datetime.datetime.now().isoformat(timespec="seconds"), "kind": "fetch", "host": host, "path": (path or "")[:120], "status": status})
            del self.log[:-200]

    def sources(self):
        out = {"dsns": [], "drivers": [], "providers": []}
        if pyodbc:
            try:
                out["dsns"] = [{"name": n, "driver": d} for n, d in pyodbc.dataSources().items()]
            except Exception:  # pragma: no cover
                pass
            try:
                out["drivers"] = list(pyodbc.drivers())
            except Exception:  # pragma: no cover
                pass
        return out

    @staticmethod
    def mongo(source):
        return (source or {}).get("kind") == "mongodb"

    def tables(self, source):
        """(tables, protection)."""
        if self.mongo(source):
            return MONGO.tables(source), "session"
        kind, cn, guard = self.connect(source)
        try:
            if isinstance(kind, SqlDriver):
                return kind.tables(cn, source), guard
            if kind == "sqlite":
                cur = cn.execute("select name, type from sqlite_master where type in ('table', 'view') and name not like 'sqlite_%' order by name")
                return [{"name": r[0], "type": r[1].upper()} for r in cur.fetchall()], guard
            cur = cn.cursor()
            rows = cur.tables(tableType="TABLE,VIEW").fetchall()
            out = []
            for r in rows:
                # A name outside the usual schema, or with a dot, is written with its schema (MySQL's is its catalog; a file's is a path).
                name = r.table_name
                if (r.table_schem or "").lower() in ("sys", "information_schema"):  # the server's own, which some drivers list as views
                    continue
                space = r.table_schem or (r.table_cat if "." in name and not re.search(r"[\\/]", r.table_cat or "") else "")
                if space and (space not in ("dbo", "public", "main") or "." in name):
                    name = "%s.%s" % (space, name)
                out.append({"name": name, "type": r.table_type})
            return out, guard
        finally:
            self.close(kind, cn)

    def columns(self, source, table):
        if self.mongo(source):
            return MONGO.columns(source, table)
        kind, cn, guard = self.connect(source)
        try:
            cur = cn.cursor()
            cur.execute(("SELECT * FROM %s" % self.quote(kind, source, table) if isinstance(kind, SqlDriver) else self.table_sql(kind, cn, source, table)) + " WHERE 1 = 0")
            cols = []
            declared = {}
            if kind == "sqlite":
                for r in cn.execute('PRAGMA table_info("%s")' % str(table).replace('"', '""')).fetchall():
                    declared[r[1]] = (r[2] or "").upper()
            for d in cur.description or []:
                name = d[0]
                t = "String"
                if isinstance(kind, SqlDriver):
                    t = kind.coltype(d)
                elif kind == "sqlite":
                    decl = declared.get(name, "")
                    t = "Int64" if "INT" in decl else "Double" if any(k in decl for k in ("REAL", "FLOA", "DOUB", "NUM", "DEC")) else "Boolean" if "BOOL" in decl else "DateTime" if "TIME" in decl else "Date" if "DATE" in decl else "String"
                elif d[1] is not None:
                    t = {int: "Int64", float: "Double", bool: "Boolean", decimal.Decimal: "Decimal", datetime.datetime: "DateTime", datetime.date: "Date", bytes: "Byte[]", bytearray: "Byte[]"}.get(d[1], "String")
                cols.append({"name": name, "type": t, "nullable": d[6] if len(d) > 6 and d[6] is not None else True})
            cur.close()
            return cols
        finally:
            self.close(kind, cn)

    def read(self, kind, cn, sql, limit, own=False):
        driver = kind if isinstance(kind, SqlDriver) else None
        if driver and own:
            cur = driver.execute(cn, sql, limit)
        else:
            cur = cn.cursor()
            cur.execute(sql)
        desc = list(cur.description or [])
        names = [d[0] for d in desc]
        special = [driver.converter(d) if driver else None for d in desc]
        rows = []
        samples = [None] * len(names)
        truncated = False
        for r in cur:
            if len(rows) >= limit:
                truncated = True
                break
            row = [v if v is None else special[i](v) if special[i] else convert(v) for i, v in enumerate(r)]
            for i, v in enumerate(r):
                if samples[i] is None and v is not None:
                    samples[i] = row[i] if special[i] else v
            rows.append(row)
        if driver:
            driver.leave(cn, cur)
        # The type of the first value that is not null, before it is converted; a column without values takes the driver's.
        types = []
        for i, name in enumerate(names):
            t = type_name(samples[i]) if samples[i] is not None else (kind.coltype(desc[i]) if isinstance(kind, SqlDriver) else "String")
            types.append({"name": name, "type": t})
        return keep_digits({"columns": types, "rows": rows, "truncated": truncated})

    def rows(self, source, table, limit, flt=None, projection=None):
        """A table's first rows; a MongoDB collection's with an optional filter and projection."""
        if self.mongo(source):
            return MONGO.rows(source, table, limit, flt, projection)
        kind, cn, guard = self.connect(source)
        try:
            # The bridge's own drivers ask for one row more than the limit, so that a large table is not read whole.
            sql = kind.select_all(cn, source, table, limit + 1) if isinstance(kind, SqlDriver) else self.table_sql(kind, cn, source, table, limit + 1)
            return dict(self.read(kind, cn, sql, limit), protection=guard)
        finally:
            self.close(kind, cn)

    def query(self, source, sql, limit, approved):
        """Own SQL, or for MongoDB a JSON command; a write is refused while read-only and runs only when approved."""
        mongo = self.mongo(source)
        write = MONGO.is_write(sql) if mongo else not read_only(sql)
        # What a read calls outside its transaction is asked for as a write is, and then read with its rows as any other.
        asked = write or not mongo and calls_out(sql)
        if asked and not self.allow_write:
            return 403, {"error": "Bryggan är skrivskyddad; starta med --allow-write för att tillåta ändringar"}
        if asked and not approved:
            return 428, {"error": "Skrivning kräver användarens godkännande (approved: true)", "sql": sql}
        if mongo:
            result = MONGO.query(source, sql, limit, write)
        else:
            kind, cn, guard = self.connect(source, write)
            try:
                if write:
                    cur = cn.cursor()
                    cur.execute(sql)
                    n = cur.rowcount
                    cn.commit()
                    result = {"affected": n}
                else:
                    result = dict(self.read(kind, cn, sql, limit, own=True), protection=guard)
            finally:
                self.close(kind, cn)
        with self.lock:
            # The kind and the start of the statement; never the source's address, user or password, also when the statement has them.
            self.log.append({"at": datetime.datetime.now().isoformat(timespec="seconds"), "kind": (source or {}).get("kind"), "sql": scrub(sql, source)[:120], "write": asked})
            del self.log[:-200]
        return 200, result


def make_handler(bridge, token, allow_origins, server_box):
    class Handler(BaseHTTPRequestHandler):
        server_version = "Dataspatium-bridge/" + VERSION

        def log_message(self, fmt, *args):  # quiet
            pass

        def origin_ok(self, origin):
            return origin in allow_origins or bool(re.match(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$", origin))

        def send_json(self, status, obj, headers=None):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                for k, v in (headers or {}).items():
                    self.send_header(k, v)
                self.cors()
                self.end_headers()
                self.wfile.write(data)
            except ConnectionError:  # the app went before the answer came: nobody is there to tell
                self._headers_buffer = []
                self.wfile = io.BytesIO()
                self.close_connection = True

        def cors(self):
            origin = self.headers.get("Origin")
            if origin and self.origin_ok(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Max-Age", "600")
                if self.headers.get("Access-Control-Request-Private-Network") == "true":
                    self.send_header("Access-Control-Allow-Private-Network", "true")

        def do_OPTIONS(self):
            origin = self.headers.get("Origin")
            if origin and not self.origin_ok(origin):
                self.send_json(403, {"error": "Ursprunget tillåts inte: " + origin})
                return
            self.send_response(204)
            self.cors()
            self.end_headers()

        def local(self):
            """From a page the bridge knows, or no page at all, and to this computer by its own name (against DNS rebinding)."""
            origin = self.headers.get("Origin")
            if origin and not self.origin_ok(origin):
                self.send_json(403, {"error": "Ursprunget tillåts inte: " + origin})
                return False
            host = (self.headers.get("Host") or "").split(":")[0]
            if host not in ("127.0.0.1", "localhost"):
                self.send_json(403, {"error": "Bara 127.0.0.1"})
                return False
            return True

        def guard(self):
            if not self.local():
                return False
            if self.headers.get("Authorization") != "Bearer " + token:
                self.send_json(401, {"error": "Fel eller saknad token"})
                return False
            return True

        def small(self, limit):
            """The body when it is JSON of at most `limit` bytes, otherwise None and the refusal sent."""
            try:
                n = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                n = -1
            if n < 0 or n > limit:
                self.send_json(413, {"error": "Begäran är för stor"})
                return None
            try:
                got = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
            except ValueError:
                self.send_json(400, {"error": "Begäran är inte JSON"})
                return None
            return got if got is not None else {}

        def pair(self):
            """POST /pair {code}: the token, for the one-time code of the link that the bridge opened the app with."""
            if not self.local():
                return
            b = self.small(1024)
            if b is None:
                return
            if isinstance(b, dict) and bridge.pairing.take(b.get("code")):
                self.send_json(200, {"token": token})
            else:
                self.send_json(403, {"error": "Länken har redan använts eller gått ut. Tryck Enter i bryggans fönster för en ny."})

        def mcp(self):
            """/mcp: an AI program on this computer, never a page: a browser says its Origin and is refused whatever it is."""
            if self.headers.get("Origin") is not None:
                self.send_json(403, {"error": "/mcp är för program på datorn, inte för webbsidor"})
                return
            if not self.local():
                return
            if not bridge.mcp:
                self.send_json(403, {"error": "Bryggan startades utan --chat eller --allow-commands"})
                return
            if not hmac.compare_digest((self.headers.get("Authorization") or "").encode(), ("Bearer " + bridge.mcp.key).encode()):
                self.send_json(401, {"error": "Fel eller saknad nyckel"}, {"WWW-Authenticate": "Bearer"})
                return
            sid = self.headers.get("Mcp-Session-Id") or ""
            if self.command == "DELETE":
                self.send_json(200 if bridge.mcp.close(sid) else 404, {})
                return
            if self.command != "POST":
                self.send_json(405, {"error": "Bara POST"}, {"Allow": "POST, DELETE"})
                return
            b = self.small(Mcp.MAX_BODY)
            if b is None:
                return
            status, out, opened = bridge.mcp.handle(b, sid)
            if out is None:
                self.send_response(status)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self.send_json(status, out, {"Mcp-Session-Id": opened} if opened else None)

        def do_DELETE(self):
            if self.path == "/mcp":
                self.mcp()
            elif self.guard():
                self.send_json(404, {"error": "Okänd sökväg " + self.path})

        def body(self):
            n = int(self.headers.get("Content-Length") or 0)
            if not n:
                return {}
            return json.loads(self.rfile.read(n).decode("utf-8") or "{}")

        def wait_of(self, query):
            try:
                return max(0.0, min(float(urllib.parse.parse_qs(query).get("wait", ["0"])[0] or 0), Commands.MAX_WAIT))
            except ValueError:
                return 0.0

        def commands_allowed(self):
            if bridge.commands:
                return True
            self.send_json(403, {"error": "Bryggan startades utan --allow-commands"})
            return False

        def edits_allowed(self):
            if bridge.edits:
                return True
            self.send_json(403, {"error": "Bryggan startades utan --allow-edit: den öppnar inga filer i andra program"})
            return False

        def do_GET(self):
            if self.path == "/mcp":
                self.mcp()
                return
            if not self.guard():
                return
            path, _, query = self.path.partition("?")
            try:
                if path == "/edit" or path.startswith("/edit/"):
                    if self.edits_allowed():
                        rest = path[len("/edit/"):]
                        if rest.endswith("/file"):
                            self.send_json(*bridge.edits.file(rest[:-len("/file")]))
                        else:
                            self.send_json(*bridge.edits.state(rest))
                elif path == "/commands/catalog":
                    if self.commands_allowed():
                        self.send_json(200, bridge.commands.shown())
                elif path == "/commands/next":
                    if self.commands_allowed():
                        self.send_json(200, bridge.commands.next(self.wait_of(query)))
                elif path.startswith("/commands/"):
                    if self.commands_allowed():
                        if self.headers.get("Origin"):
                            bridge.commands.alive()  # the app, about the command it runs
                        status, result = bridge.commands.status(path[len("/commands/"):], self.wait_of(query))
                        self.send_json(status, result)
                elif self.path == "/":
                    self.send_json(200, bridge.info())
                elif self.path == "/chat":
                    # What the app puts in the text for an AI program: the address and the key that opens /mcp and nothing else.
                    if self.commands_allowed():
                        self.send_json(200, {"url": "http://127.0.0.1:%d/mcp" % server_box[0].server_address[1], "key": bridge.mcp.key, "clients": bridge.mcp.clients()})
                elif self.path == "/sources":
                    self.send_json(200, bridge.sources())
                elif self.path == "/log":
                    self.send_json(200, {"entries": bridge.log})
                elif self.path == "/stop":
                    self.send_json(200, {"stopping": True})
                    threading.Thread(target=server_box[0].shutdown, daemon=True).start()
                else:
                    self.send_json(404, {"error": "Okänd sökväg " + self.path})
            except Exception as err:  # noqa: BLE001 - reported to the app
                self.send_json(500, {"error": str(err)})

        def do_POST(self):
            if self.path == "/mcp":
                self.mcp()
                return
            if self.path == "/pair":
                self.pair()
                return
            if not self.guard():
                return
            b = {}
            try:
                if self.path == "/edit" or self.path.startswith("/edit/"):
                    if not self.edits_allowed():
                        return
                    if int(self.headers.get("Content-Length") or 0) > Edits.MAX_MB * 1024 * 1024 * 4 // 3 + 1024:
                        self.send_json(413, {"error": "Filen är större än %d MB" % Edits.MAX_MB})
                        return
                if self.path == "/convert":
                    if not bridge.converter:
                        self.send_json(403, {"error": "Bryggan startades utan --dwg-converter: den har inget program som läser DWG"})
                        return
                    if int(self.headers.get("Content-Length") or 0) > Converter.MAX_MB * 1024 * 1024 * 4 // 3 + 1024:
                        self.send_json(413, {"error": "Filen är större än %d MB" % Converter.MAX_MB})
                        return
                    self.send_json(*bridge.converter.convert(self.body().get("bytes")))
                    return
                if self.path.startswith("/folder/"):
                    if not bridge.folder:
                        self.send_json(403, {"error": "Bryggan startades utan --folder: den har ingen mapp för appen"})
                        return
                    if int(self.headers.get("Content-Length") or 0) > bridge.folder.max_bytes * 4 // 3 + 4096:
                        self.send_json(413, {"error": "Filen är större än %d MB" % (bridge.folder.max_bytes // (1024 * 1024))})
                        return
                    b = self.body()
                    action = self.path[len("/folder/"):]
                    f = bridge.folder
                    if action == "list":
                        self.send_json(*f.list(bool(b.get("trash"))))
                    elif action == "read":
                        self.send_json(*f.read(b.get("name"), bool(b.get("trash"))))
                    elif action == "write":
                        self.send_json(*f.write(b.get("name"), b.get("bytes")))
                    elif action == "trash":
                        self.send_json(*f.move(b.get("name"), True))
                    elif action == "restore":
                        self.send_json(*f.move(b.get("name"), False))
                    elif action == "purge":
                        self.send_json(*f.purge(b.get("name")))
                    else:
                        self.send_json(404, {"error": "Okänd sökväg " + self.path})
                    return
                b = self.body()
                limit = min(int(b.get("limit") or bridge.max_rows), bridge.max_rows)
                if self.path == "/edit":
                    self.send_json(*bridge.edits.start(b))
                elif self.path.startswith("/edit/") and self.path.endswith("/close"):
                    self.send_json(*bridge.edits.close(self.path[len("/edit/"):-len("/close")]))
                elif self.path == "/tables":
                    t, guard = bridge.tables(b.get("source"))
                    self.send_json(200, {"tables": t, "count": len(t), "protection": guard})
                elif self.path == "/columns":
                    self.send_json(200, {"columns": bridge.columns(b.get("source"), b.get("table"))})
                elif self.path == "/rows":
                    self.send_json(200, bridge.rows(b.get("source"), b.get("table"), limit, b.get("filter"), b.get("projection")))
                elif self.path == "/query":
                    sql = str(b.get("sql") or "")
                    if not sql.strip():
                        self.send_json(400, {"error": "Tom fråga"})
                        return
                    status, result = bridge.query(b.get("source"), sql, limit, bool(b.get("approved")))
                    self.send_json(status, result)
                elif self.path == "/fetch":
                    status, result = bridge.fetch(b)
                    self.send_json(status, result)
                elif self.path == "/commands":
                    if self.commands_allowed():
                        status, result = bridge.commands.submit(b)
                        self.send_json(status, result)
                elif self.path == "/commands/catalog":
                    if self.commands_allowed():
                        self.send_json(200, bridge.commands.register(b.get("commands")))
                elif self.path.startswith("/commands/") and self.path.endswith("/result"):
                    if self.commands_allowed():
                        status, result = bridge.commands.finish(self.path[len("/commands/"):-len("/result")], b)
                        self.send_json(status, result)
                elif self.path.startswith("/commands/") and self.path.endswith("/cancel"):
                    if self.commands_allowed():
                        status, result = bridge.commands.cancel(self.path[len("/commands/"):-len("/cancel")])
                        self.send_json(status, result)
                elif self.path == "/stop":
                    self.send_json(200, {"stopping": True})
                    threading.Thread(target=server_box[0].shutdown, daemon=True).start()
                else:
                    self.send_json(404, {"error": "Okänd sökväg " + self.path})
            except Refused as err:
                self.send_json(err.status, {"error": str(err)})
            except Exception as err:  # noqa: BLE001 - reported to the app, without the source's password
                self.send_json(500, {"error": scrub(error_text(err), b.get("source") if isinstance(b, dict) else None)})

    return Handler


class BridgeServer(ThreadingHTTPServer):
    # On Windows the option would let a second bridge take the port of the first.
    allow_reuse_address = os.name != "nt"


def start_chat(bridge, args, port):
    """The app opened with a one-time link, and a new link each time the person presses Enter in the window."""
    app = app_address(args.app)

    def link():
        url = "%s#/hantera/bryggan?port=%d&kod=%s" % (app, port, bridge.pairing.fresh())
        if args.no_browser or not open_link(url):
            print("Öppna länken i webbläsaren där du har appen (gäller en gång, i två minuter):")
        else:
            print("Appen öppnas i din webbläsare. Har du den i en annan webbläsare, öppna länken där i stället (gäller en gång, i två minuter):")
        print(url)
        print("Tryck Enter här för en ny länk, till exempel när appen har laddats om. Ctrl+C stoppar bryggan.")
        sys.stdout.flush()

    def keys():
        for _ in sys.stdin:
            link()

    link()
    if sys.stdin and sys.stdin.isatty():
        threading.Thread(target=keys, daemon=True).start()


def main():
    args = parse_args()
    token = args.token or new_secret(18)
    allow_origins = set(args.allow_origin or ["null", "https://marwiss.github.io"])
    port = args.port
    if port == 0:
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
    try:
        bridge = Bridge(args)
    except ValueError as err:
        sys.exit(str(err))
    box = [None]
    try:
        server = BridgeServer(("127.0.0.1", port), make_handler(bridge, token, allow_origins, box))
    except OSError as err:
        sys.exit("Kunde inte lyssna på port %d (%s). Bryggan kanske redan är igång i ett annat fönster; annars prova --port med ett annat nummer." % (port, err.strerror or err))
    box[0] = server
    print("Dataspatium-databasbrygga %s lyssnar på http://127.0.0.1:%d/" % (VERSION, port))
    print("Token: " + token)
    print("Klistra in adressen och token i appen under Inhämta -> Databas via bryggan. Ctrl+C stoppar.")
    print("Skrivning TILLÅTEN (--allow-write); varje skrivning kräver ändå godkännande i appen." if args.allow_write else "Skrivskyddad: bara SELECT.")
    if bridge.allow_hosts:
        print("Hämtar via bryggan från: " + ", ".join(bridge.allow_hosts))
    if bridge.commands:
        print("Kommandon TILLÅTNA (--allow-commands): program på datorn kan köra appens kommandon när Styrning utifrån är på i appen.")
    if bridge.edits:
        found = ", ".join("%s: %s" % (PROGRAMS[app]["label"], path or "hittades inte (%s)" % PROGRAMS[app]["flag"]) for app, path in bridge.edits.programs.items())
        print("Redigering TILLÅTEN (--allow-edit): appen kan öppna en modell i FreeCAD eller Blender med Bonsai, och en plan eller kartlager i QGIS. " + found)
        print("Arbetsmapp: " + bridge.edits.root)
    if bridge.folder:
        print("Lagringsplats (--folder): appen kan spara datamängder i " + bridge.folder.root + " och flytta dem till dess undermapp " + Folder.TRASH + ".")
    if bridge.converter:
        print("DWG till DXF (--dwg-converter): appen kan skicka en ritning till " + " ".join(bridge.converter.argv))
    if not pyodbc:
        print("pyodbc saknas: ODBC-källor kräver det (pip install pyodbc).")
    missing = [d for d in DRIVERS + [MONGO] if d.load() is None]
    if missing:
        print("Drivrutiner som saknas: %s. Installera dem med: pip install %s" % (", ".join("%s (%s)" % (d.title, d.label) for d in missing), " ".join(d.package for d in missing)))
    sys.stdout.flush()
    if args.chat:
        start_chat(bridge, args, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    if bridge.edits:
        bridge.edits.cleanup()
    print("Bryggan har stoppats.")


if __name__ == "__main__":
    main()
