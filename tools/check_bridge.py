#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks the bridge without a browser: this script plays the app.

First the bridge's own drivers (MySQL and MariaDB, PostgreSQL, Oracle) against fake drivers in this process: the source's form,
tables, columns and rows in the same answers as ODBC, read-only transactions, writes only with --allow-write and approval, TLS
modes, PostGIS geometry as WKT, and the password that reaches the driver but never the log or an error. Then MongoDB against a
fake of PyMongo's interface: collections, sampled fields, find with a filter and a projection, JSON commands, JavaScript refused,
a pipeline that writes refused or approved, nested values as JSON and the address's password kept out of answers and the log.
No database is started.
Then the edits of a model in FreeCAD or Blender with Bonsai and of a GeoPackage in QGIS (--allow-edit) in this process, with the
program's start stubbed so that no program runs: 403 without the flag, the cleaned file name inside the work folder, the commands
the three programs get (QGIS with OGR_SQLITE_JOURNAL=DELETE and its startup script), the saves counted once they have settled,
the saved file, the program's end and the close. The DWG converter (--dwg-converter) is tried in this process too, with this
Python in the converter's place and requests handed to the bridge's handler in memory.
Then it starts a bridge with --allow-commands and --allow-edit, registers a small catalog as the app would, answers the commands
it is handed, and drives tools/dataspatium.py (list, run, cancel, plan and mcp) against it; its edits start this Python in
place of FreeCAD, Blender and QGIS, which ends at once without doing anything, and the check saves the file itself. Standard library
only.

Usage:
    python tools/check_bridge.py            # the Python bridge (tools/db_bridge.py), with the drivers
    python tools/check_bridge.py ps         # the PowerShell bridge (tools/db-bridge.ps1), on Windows
    python tools/check_bridge.py drivers    # only the drivers
    python tools/check_bridge.py edits      # only the edits, with the program's start stubbed
    python tools/check_bridge.py convert    # only the DWG converter (--dwg-converter), without a port
    python tools/check_bridge.py folder     # only the folder for the app's datasets (--folder)
    python tools/check_bridge.py folder-ps  # the same against the PowerShell bridge (-Folder), on Windows
    python tools/check_bridge.py chat       # only the AI chat (--chat): the one-time link and MCP over HTTP
    python tools/check_bridge.py pictures   # the pictures that tools/dataspatium.py writes and never prints, without a bridge
    python tools/check_bridge.py chat-ps    # the same against the PowerShell bridge (-Chat), on Windows
    python tools/check_bridge.py start      # the start file of this system and the extension for Claude Desktop open the person's own browser
                                            # (it does open one: made for GitHub's machines)
    python tools/check_bridge.py convert-ps # the converter against the PowerShell bridge (-DwgConverter), on Windows
"""
import argparse
import ast
import base64
import contextlib
import datetime
import decimal
import http.client
import http.server
import io
import importlib.util
import itertools
import json
import os
import pathlib
import queue
import re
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
import types
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parents[1]


def free_port():
    """A port nobody listens on, so that the check never meets a bridge someone has started."""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


PORT, TOKEN = free_port(), "check-token"
BRIDGE = "http://127.0.0.1:%d" % PORT
KIND = sys.argv[1] if len(sys.argv) > 1 else "py"
SECRET = "pw-Hemlig-4711"


def call_at(base, method, path, body=None, timeout=40):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


class FakeServer:
    """One database as a fake driver sees it: tables with columns and rows, whether it offers TLS, and what was run."""

    def __init__(self, tls=True):
        self.tls = tls
        self.heeds = True  # a server that only speaks PostgreSQL's protocol takes the setting without heeding it
        self.executed, self.connects, self.events = [], [], []
        utc1 = datetime.timezone(datetime.timedelta(hours=1))
        self.tables = [("public", "kommuner", "BASE TABLE"), ("public", "lan", "VIEW"), ("plan", "omraden", "BASE TABLE"), ("pg_catalog", "pg_class", "BASE TABLE"),
                       ("information_schema", "columns", "VIEW"), ("register", "kommuner", "BASE TABLE"), ("mysql", "user", "BASE TABLE"), ("sys", "x", "VIEW")]
        self.columns = [("kod", "text", 25), ("namn", "text", 25), ("folkmangd", "int8", 20), ("andel", "numeric", 1700), ("datum", "timestamptz", 1184), ("geom", "geometry", 99999)]
        self.rows = [("0180", "Stockholm", 984748, decimal.Decimal("0.094"), datetime.datetime(2024, 12, 31, 1, 0, tzinfo=utc1), "0101000020BE0B0000"),
                     ("1280", "Malmö", 362133, decimal.Decimal("0.035"), datetime.datetime(2024, 12, 31, 1, 0, tzinfo=utc1), "0101000020BE0B0001"),
                     ("2580", "Luleå", 79000, None, None, None)]


def fake_driver(server, name, error):
    """A module with the DB-API that tools/db_bridge.py uses from PyMySQL or pg8000.dbapi, against `server`."""
    mod = types.ModuleType(name)
    mod.__version__ = "0.0-fake"
    mod.Error = error
    mod.InterfaceError = type("InterfaceError", (error,), {})
    mod.cursors = types.SimpleNamespace(SSCursor=object)

    class Cursor:
        def __init__(self, cn):
            self.cn, self.description, self.result, self.rowcount = cn, None, [], -1

        def execute(self, sql, params=None):
            server.executed.append(sql)
            s = " ".join(sql.split())
            low = s.lower()
            self.description, self.result = None, []
            m = re.match(r"declare (\w+) no scroll cursor for ([\s\S]+)$", sql, re.I)
            if m:
                self.execute(m.group(2))
                self.cn.declared, self.description, self.result = (self.description, self.result), None, []
                return
            m = re.match(r"fetch forward (\d+) from \w+$", low)
            if m:
                self.description, self.result = self.cn.declared[0], self.cn.declared[1][:int(m.group(1))]
                return
            if "from pg_depend" in low:
                self.result = [("public", "spatial_ref_sys"), ("sys", "x")]
                return
            if "from pg_matviews" in low:
                self.result = [("public", "folkmangd_per_lan")]
                return
            if low.startswith("set "):
                if "read only" in low or "read_only" in low:
                    self.cn.read_only = True
                return
            if low == "show transaction_read_only":
                self.result = [("on" if self.cn.read_only and server.heeds else "off",)]
                return
            if low.startswith("show session status like 'ssl_cipher'"):
                self.result = [("Ssl_cipher", "TLS_AES_256_GCM_SHA384" if self.cn.tls else "")]
                return
            if "from information_schema.tables" in low:
                self.result = list(server.tables)
                return
            if "from information_schema.columns" in low:
                self.result = [(c, u) for c, u, _o in server.columns] if params == ("public", "kommuner") else []
                return
            if low.startswith("select") and "fail" in low:
                raise mod.Error("syntax error near fail for user u with password %s" % self.cn.password)
            if re.match(r"(update|delete|insert)\b", low):
                if self.cn.read_only:
                    raise mod.Error("cannot execute %s in a read-only transaction" % low.split()[0].upper())
                self.rowcount = len(server.rows)
                return
            m = re.match(r'select (.+?) from [`"]?([a-z_.`"]+?)[`"]?(?: where 1 = 0| limit (\d+))?$', low)
            if not m:
                raise mod.Error("unknown statement " + s)
            self.description = [(c, o, None, None, None, None, None) for c, _u, o in server.columns]
            if " where 1 = 0" in low:
                return
            n = int(m.group(3)) if m.group(3) else len(server.rows)
            ewkt = 'st_asewkt("geom")' in low
            self.result = [r[:5] + (("SRID=3006;POINT(%d 6580821)" % (674032 + i)) if ewkt and r[5] else r[5],) for i, r in enumerate(server.rows[:n])]

        def __iter__(self):
            return iter(self.result)

        def fetchall(self):
            return list(self.result)

        def fetchone(self):
            return self.result[0] if self.result else None

        def close(self):
            pass

    class Connection:
        def __init__(self, kw):
            self.kw, self.password, self.read_only, self.autocommit = kw, kw.get("password"), False, False
            ctx = kw.get("ssl", kw.get("ssl_context"))
            self.tls = bool(ctx) and server.tls

        def cursor(self):
            return Cursor(self)

        def commit(self):
            server.events.append("commit")

        def rollback(self):
            server.events.append("rollback")

        def close(self):
            server.events.append("close")

    def connect(**kw):
        server.connects.append(kw)
        if kw.get("host") == "fel.example":
            raise mod.InterfaceError("could not connect to fel.example as user %s with password %s" % (kw.get("user"), kw.get("password")))
        if kw.get("ssl_context") and not server.tls:
            raise mod.InterfaceError("Server refuses SSL")
        return Connection(kw)

    mod.connect = connect
    return mod


class FakeObjectId:
    """An ObjectId as PyMongo's bson gives it: its text is its hex."""

    def __init__(self, hexid):
        self.hexid = hexid

    def __str__(self):
        return self.hexid


class FakeDecimal128:
    def __init__(self, text):
        self.text = text

    def to_decimal(self):
        return decimal.Decimal(self.text)


class Code(str):
    """A JavaScript value as bson's Code (a str by that name)."""


def fake_pymongo(mongo):
    """A module with the part of PyMongo's interface that tools/db_bridge.py uses, against `mongo` (collections of documents)."""
    mod = types.ModuleType("pymongo")
    mod.__version__ = "0.0-fake"
    match = lambda d, flt: all(d.get(k) == v for k, v in (flt or {}).items())  # noqa: E731

    class Collection:
        def __init__(self, name):
            self.name = name

        def find(self, flt=None, projection=None, skip=0, limit=0, sort=None, max_time_ms=None):
            mongo["calls"].append(("find", self.name, flt, projection, skip, limit, sort, max_time_ms))
            docs = [d for d in mongo["collections"].get(self.name, []) if match(d, flt)]
            for key, direction in reversed(sort or []):
                docs.sort(key=lambda d: d.get(key), reverse=direction < 0)
            docs = docs[skip:][:limit] if limit else docs[skip:]
            if projection:
                docs = [{k: v for k, v in d.items() if k == "_id" or projection.get(k)} for d in docs]
            return iter(docs)

        def aggregate(self, pipeline, maxTimeMS=None):
            mongo["calls"].append(("aggregate", self.name, pipeline, maxTimeMS))
            docs = list(mongo["collections"].get(self.name, []))
            for stage in pipeline:
                if "$match" in stage:
                    docs = [d for d in docs if match(d, stage["$match"])]
                elif "$limit" in stage:
                    docs = docs[:stage["$limit"]]
                elif "$out" in stage:
                    mongo["collections"][stage["$out"]], docs = docs, []
            return iter(docs)

    class Database:
        def list_collections(self):
            return [{"name": n, "type": "view" if n.endswith("_vy") else "collection"} for n in mongo["collections"]]

        def __getitem__(self, name):
            return Collection(name)

    class MongoClient:
        def __init__(self, uri, **kw):
            mongo["connects"].append((uri, kw))
            if "fel.example" in uri:
                raise RuntimeError("Authentication failed: %s as %s with %s" % (uri, kw.get("username"), urllib.parse.unquote(uri.split(":")[2].split("@")[0])))
            self.uri = uri

        def __getitem__(self, name):
            mongo["db"] = name
            return Database()

        def get_default_database(self):
            name = (self.uri.split("/", 3)[3] if self.uri.count("/") >= 3 else "").split("?")[0]
            if not name:
                raise RuntimeError("No default database name defined or provided.")
            return self[name]

        def close(self):
            mongo["closed"] += 1

    mod.MongoClient = MongoClient
    return mod


def check_mongo(bridge_mod, bridge, call):
    """MongoDB through the bridge against the fake PyMongo, through the same HTTP handler."""
    utc = datetime.datetime(2024, 12, 31, 0, 0)
    oid = FakeObjectId("65a1b2c3d4e5f60718293a4b")
    mongo = {"calls": [], "connects": [], "closed": 0, "db": None, "collections": {
        "kommuner": [{"_id": oid, "kod": "0180", "namn": "Stockholm", "lan": "Stockholm", "folkmangd": 984748, "andel": FakeDecimal128("0.094"), "grundad": utc, "plats": {"lat": 59.33, "lon": 18.07, "uppdaterad": utc, "kalla": oid}, "taggar": ["huvudstad"]},
                     {"_id": FakeObjectId("65a1b2c3d4e5f60718293a4c"), "kod": "2580", "namn": "Luleå", "lan": "Norrbotten", "folkmangd": 79000, "andel": None, "grundad": None, "plats": None},
                     {"_id": FakeObjectId("65a1b2c3d4e5f60718293a4d"), "kod": "2584", "namn": "Kiruna", "lan": "Norrbotten", "folkmangd": 22000, "ny": True}],
        "lan_vy": [{"_id": "x", "lan": "Norrbotten"}], "system.views": [{"_id": "y"}]}}
    bridge_mod.MONGO.mod, bridge_mod.MONGO.tried, bridge_mod.MONGO.json_util = fake_pymongo(mongo), True, None
    try:
        status, info = call("GET", "/")
        assert "mongodb" in info["kinds"] and info["drivers"]["mongodb"] == {"name": "PyMongo", "ok": True, "version": "0.0-fake", "via": "python", "package": "pymongo"}, info
        # The database from the address, the collections as tables (system ones left out, views marked).
        source = {"kind": "mongodb", "uri": "mongodb://läsare:%s@db.example:27017/kommun?authSource=admin" % SECRET}
        status, out = call("POST", "/tables", {"source": source})
        assert status == 200 and out["tables"] == [{"name": "kommuner", "type": "TABLE"}, {"name": "lan_vy", "type": "VIEW"}], out
        assert mongo["db"] == "kommun" and mongo["connects"][-1][0] == source["uri"] and mongo["closed"] == 1, mongo
        assert mongo["connects"][-1][1]["serverSelectionTimeoutMS"] == 15000 and "password" not in mongo["connects"][-1][1], mongo["connects"][-1]
        # The user name and password in fields of their own, and the database in its field.
        fields = {"kind": "mongodb", "uri": "mongodb+srv://cluster0.example.net", "database": "register", "user": "läsare", "password": SECRET}
        status, out = call("POST", "/tables", {"source": fields})
        assert status == 200 and mongo["db"] == "register" and mongo["connects"][-1][1]["username"] == "läsare" and mongo["connects"][-1][1]["password"] == SECRET, mongo["connects"][-1]
        # Fields sampled from the first documents, typed by their first value.
        status, out = call("POST", "/columns", {"source": source, "table": "kommuner"})
        assert [c["name"] + ":" + c["type"] for c in out["columns"]] == ["_id:String", "kod:String", "namn:String", "lan:String", "folkmangd:Int64", "andel:Decimal", "grundad:DateTime", "plats:String", "taggar:String", "ny:Boolean"], out
        assert mongo["calls"][-1][5] == bridge_mod.Mongo.SAMPLE, mongo["calls"][-1]
        # Rows: one document more than the limit is asked for; nested values as JSON, ObjectId and dates as text.
        status, out = call("POST", "/rows", {"source": source, "table": "kommuner", "limit": 2})
        assert status == 200 and out["truncated"] is True and len(out["rows"]) == 2 and mongo["calls"][-1][5] == 3, (out, mongo["calls"][-1])
        first = dict(zip([c["name"] for c in out["columns"]], out["rows"][0]))
        assert first["_id"] == "65a1b2c3d4e5f60718293a4b" and first["andel"] == 0.094 and first["grundad"] == "2024-12-31T00:00:00", first
        assert json.loads(first["plats"]) == {"lat": 59.33, "lon": 18.07, "uppdaterad": "2024-12-31T00:00:00", "kalla": "65a1b2c3d4e5f60718293a4b"} and first["taggar"] == '["huvudstad"]', first
        # A filter and a projection, as JSON text.
        status, out = call("POST", "/rows", {"source": source, "table": "kommuner", "limit": 10, "filter": '{"lan": "Norrbotten"}', "projection": '{"namn": 1}'})
        assert status == 200 and out["rows"] == [["65a1b2c3d4e5f60718293a4c", "Luleå"], ["65a1b2c3d4e5f60718293a4d", "Kiruna"]] and mongo["calls"][-1][2:4] == ({"lan": "Norrbotten"}, {"namn": 1}), (out, mongo["calls"][-1])
        # JavaScript is never run, and nothing is asked of the database for it.
        before = len(mongo["connects"])
        for body in ({"filter": '{"$where": "this.folkmangd > 1"}'}, {"filter": {"$expr": {"$function": {"body": "function() { return true }", "args": [], "lang": "js"}}}}):
            status, out = call("POST", "/rows", dict({"source": source, "table": "kommuner"}, **body))
            assert status == 403 and "JavaScript" in out["error"], (body, status, out)
        assert len(mongo["connects"]) == before, "refused before connecting"
        try:
            bridge_mod.MONGO.refuse({"namn": Code("function() {}")})
            raise AssertionError("a code value is refused")
        except bridge_mod.Refused as err:
            assert err.status == 403
        # A JSON command: find with sort and a limit of its own, aggregate with the bridge's limit added at the end.
        status, out = call("POST", "/query", {"source": source, "sql": '{"find": "kommuner", "filter": {"lan": "Norrbotten"}, "sort": {"folkmangd": 1}, "limit": 1}', "limit": 100})
        assert status == 200 and len(out["rows"]) == 1 and out["rows"][0][2] == "Kiruna" and mongo["calls"][-1][5] == 2 and mongo["calls"][-1][6] == [("folkmangd", 1)], (out, mongo["calls"][-1])
        status, out = call("POST", "/query", {"source": source, "sql": '{"aggregate": "kommuner", "pipeline": [{"$match": {"lan": "Norrbotten"}}]}', "limit": 100})
        assert status == 200 and len(out["rows"]) == 2 and mongo["calls"][-1][2] == [{"$match": {"lan": "Norrbotten"}}, {"$limit": 101}], (out, mongo["calls"][-1])
        for sql, word in (('{"find": "kommuner", "filter": {"$where": "1"}}', "JavaScript"), ('{"aggregate": "kommuner", "pipeline": [{"$changeStream": {}}]}', "ändringsströmmar")):
            status, out = call("POST", "/query", {"source": source, "sql": sql})
            assert status == 403 and word in out["error"], (sql, status, out)
        status, out = call("POST", "/query", {"source": source, "sql": "SELECT * FROM kommuner"})
        assert status == 500 and "giltig JSON" in out["error"], out
        status, out = call("POST", "/query", {"source": source, "sql": '{"filter": {}}'})
        assert status == 500 and "JSON-kommando" in out["error"], out
        # A pipeline that writes ($out) is a write: refused while read-only, then approved one by one.
        out_sql = '{"aggregate": "kommuner", "pipeline": [{"$match": {"lan": "Norrbotten"}}, {"$out": "kopia"}]}'
        status, out = call("POST", "/query", {"source": source, "sql": out_sql, "approved": True})
        assert status == 403 and "kopia" not in mongo["collections"], (status, out)
        bridge.allow_write = True
        status, out = call("POST", "/query", {"source": source, "sql": out_sql})
        assert status == 428 and "kopia" not in mongo["collections"], (status, out)
        status, out = call("POST", "/query", {"source": source, "sql": out_sql, "approved": True})
        assert status == 200 and out == {"affected": -1} and len(mongo["collections"]["kopia"]) == 2, (status, out)
        bridge.allow_write = False
        # The address's password: in the driver's hands only, cut out of an error (also when the driver decodes it) and never logged.
        status, out = call("POST", "/tables", {"source": dict(source, uri="mongodb://läsare:%s%%21@fel.example/kommun" % SECRET)})
        assert status == 500 and SECRET not in out["error"] and "***" in out["error"], out
        status, out = call("POST", "/tables", {"source": {"kind": "mongodb", "uri": "http://db.example"}})
        assert status == 500 and "mongodb://" in out["error"], out
        status, out = call("POST", "/tables", {"source": {"kind": "mongodb", "uri": "mongodb://db.example"}})
        assert status == 500 and "databasen" in out["error"], out
        status, out = call("GET", "/log")
        logged = json.dumps(out)
        assert SECRET not in logged and "db.example" not in logged and any(e.get("kind") == "mongodb" for e in out["entries"]), logged
        return len(mongo["calls"])
    finally:
        bridge_mod.MONGO.mod, bridge_mod.MONGO.tried = None, False


def check_values(b):
    """What the drivers' values become, and which statements count as reading only, without a database."""
    reads = ["SELECT 1", "SELECT 'update' a, \"delete\" FROM t;", "/* update */ SELECT 1 -- drop\n", "SELECT a % 2, '--', '/*', '#1', 'C:\\x' FROM t", "WITH a AS (SELECT 1) SELECT * FROM a", "SELECT(1)", "SELECT 'a;b' ;  "]
    # A write that hides behind a comment sign in a string, or in what only one of the databases takes for a string or a comment.
    writes = ["SELECT '--' INTO OUTFILE '/x'", "SELECT '--'; DELETE FROM t", "SELECT '/*' INTO OUTFILE 'x' /* */", "SELECT 1 /*!50000 INTO OUTFILE '/x' */", "SELECT '\\'' INTO OUTFILE '/x'",
              "SELECT $$'$$; DELETE FROM t; --'", "SELECT 1 # '\n INTO OUTFILE 'x'", "SELECT 5--1 INTO OUTFILE 'x'", "SELECT 1 /* /* */ ' */ ; DELETE FROM t --'", "SELECT [a'b]; DROP TABLE t --'",
              "SELECT 1 EXEC sp_x", "SELECT 1; SELECT 2", "DELETE FROM t", ""]
    assert all(b.read_only(q) for q in reads), [q for q in reads if not b.read_only(q)]
    assert not any(b.read_only(q) for q in writes), [q for q in writes if b.read_only(q)]
    point = lambda x, y, srid=0: struct.pack("<BI", 1, 1 | (0x20000000 if srid else 0)) + (struct.pack("<I", srid) if srid else b"") + struct.pack("<dd", x, y)  # noqa: E731
    polygon = struct.pack("<BIII8d", 1, 3, 1, 4, 0, 0, 1, 0, 1, 1, 0, 0)
    for data, srid, text in [(point(674032, 6580821.25, 3006), 0, "SRID=3006;POINT(674032 6580821.25)"), (polygon, 4326, "SRID=4326;POLYGON((0 0,1 0,1 1,0 0))"),
                             (struct.pack("<BII", 1, 6, 2) + polygon * 2, 0, "MULTIPOLYGON(((0 0,1 0,1 1,0 0)),((0 0,1 0,1 1,0 0)))"), (struct.pack("<BII", 1, 7, 2) + point(1, 2) + polygon, 0, "GEOMETRYCOLLECTION(POINT(1 2),POLYGON((0 0,1 0,1 1,0 0)))"),
                             (struct.pack(">BIddd", 0, 1001, 1, 2, 3), 0, "POINT(1 2 3)"), (point(float("nan"), float("nan")), 0, "POINT EMPTY"), (point(1, 2) + b"x", 0, None), (b"hej", 0, None)]:
        assert b.wkb_text(data, srid) == text, (b.wkb_text(data, srid), text)
    dec = decimal.Decimal
    assert [b.convert(v) for v in (datetime.datetime(5, 1, 2), datetime.timedelta(hours=8, minutes=5), datetime.timedelta(hours=-30), dec("0.0940"), dec("123456789012345678901234"), dec("NaN"))] == ["0005-01-02T00:00:00", "08:05:00", "-30:00:00", 0.094, 123456789012345678901234, None]
    kept = b.keep_digits({"columns": [{"name": "id", "type": "Int64"}, {"name": "n", "type": "Int64"}], "rows": [[2 ** 53 + 1, 1], [None, 2], [7, 2 ** 53 - 1]]})
    assert kept == {"columns": [{"name": "id", "type": "String"}, {"name": "n", "type": "Int64"}], "rows": [["9007199254740993", 1], [None, 2], ["7", 2 ** 53 - 1]]}, kept
    # MySQL's columns: a geometry is the SRID and WKB, a BIT one truth value or a number.
    column = lambda code, length=0: b.DRIVER_OF["mysql"].converter(("x", code, None, length, length, 0, True))  # noqa: E731
    assert column(255)(struct.pack("<I", 4326) + point(18.07, 59.33)) == "SRID=4326;POINT(18.07 59.33)" and column(16, 1)(b"\x01") is True and column(16, 9)(b"\x01\x00") == 256 and column(3) is None
    assert b.DRIVER_OF["postgres"].converter(("g", 20000))(point(1, 2, 3006).hex().upper()) == "SRID=3006;POINT(1 2)" and b.DRIVER_OF["postgres"].converter(("g", 20000))("grön") == "grön"
    # A dot in a table's name is not taken for its schema.
    assert b.DRIVER_OF["postgres"].listed("public", "a.b", {}) == "public.a.b" and b.DRIVER_OF["postgres"].quote("public.a.b") == '"public"."a.b"' 
    # An error in the driver's own words, and an integer of a class of its own (bson's Int64).
    assert b.error_text(Exception({"S": "ERROR", "C": "42P01", "M": "finns inte", "F": "x.c"})) == "finns inte" and b.error_text(Exception(1146, "saknas")) == "saknas (1146)" and b.error_text(ValueError("x")) == "x"
    int64 = type("Int64", (int,), {})
    assert b.keep_digits({"columns": [{"name": "id", "type": "Int64"}], "rows": [[int64(2 ** 53 + 1)]]})["rows"] == [["9007199254740993"]]


def check_drivers():
    """The bridge's own drivers against fake ones, in this process, through the bridge's HTTP handler."""
    spec = importlib.util.spec_from_file_location("db_bridge_under_check", str(ROOT / "tools/db_bridge.py"))
    bridge_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bridge_mod)
    check_values(bridge_mod)
    # SQL Server on another computer is reached encrypted when one's own connection string says nothing of it.
    mine, there = "Driver={ODBC Driver 17 for SQL Server};Server=%s;Pwd={a;Encrypt=no};", "Encrypt=yes;Driver={ODBC Driver 17 for SQL Server};Server=%s;Pwd={a;Encrypt=no};"
    for at in ("db.example", "tcp:db.example,1433", "10.0.0.7\\SQL", "np:\\\\db.example\\pipe\\sql\\query", "localhost.example", "127.0.0.1.example"):
        assert bridge_mod.encrypted_odbc(mine % at) == there % at, at
    for at in ("localhost\\SQLEXPRESS", ".", "(local)", "(localdb)\\prov", "tcp:127.0.0.1,1433", "lpc:x", socket.gethostname()):
        assert bridge_mod.encrypted_odbc(mine % at) == mine % at, at
    for text in ("Driver={ODBC Driver 17 for SQL Server};Server=db.example;encrypt = no;", "Driver={psqlODBC};Server=db.example;", "DSN=x;Server=db.example;"):
        assert bridge_mod.encrypted_odbc(text) == text, text
    # A secret that begins with a dash cannot be written after --token: the program reads it as another option.
    made, real = iter(["-abc", "-", "a-bc"]), bridge_mod.secrets.token_urlsafe
    bridge_mod.secrets.token_urlsafe = lambda size: next(made)
    try:
        assert bridge_mod.new_secret(18) == "a-bc"
    finally:
        bridge_mod.secrets.token_urlsafe = real
    error = type("Error", (Exception,), {})
    pg, my = FakeServer(tls=False), FakeServer(tls=False)
    bridge_mod.DRIVER_OF["postgres"].mod, bridge_mod.DRIVER_OF["postgres"].tried = fake_driver(pg, "pg8000.dbapi", error), True
    bridge_mod.DRIVER_OF["mysql"].mod, bridge_mod.DRIVER_OF["mysql"].tried = fake_driver(my, "pymysql", error), True
    bridge_mod.DRIVER_OF["oracle"].mod, bridge_mod.DRIVER_OF["oracle"].tried = None, True  # not installed
    args = argparse.Namespace(allow_write=False, max_rows=1000, allow_host=None, max_fetch_mb=50, allow_commands=False)
    bridge = bridge_mod.Bridge(args)
    box = [None]
    server = ThreadingHTTPServer(("127.0.0.1", 0), bridge_mod.make_handler(bridge, TOKEN, {"null"}, box))
    box[0] = server
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % server.server_address[1]
    call = lambda method, path, body=None: call_at(base, method, path, body)  # noqa: E731
    try:
        status, info = call("GET", "/")
        assert status == 200 and info["version"] == bridge_mod.VERSION, info
        assert {"mysql", "mariadb", "postgres"} <= set(info["kinds"]) and "oracle" not in info["kinds"], info["kinds"]
        assert info["drivers"]["postgres"] == {"name": "pg8000", "ok": True, "version": "0.0-fake", "via": "python", "package": "pg8000"}, info["drivers"]
        assert info["drivers"]["mariadb"]["name"] == "PyMySQL" and info["drivers"]["oracle"] == {"name": "python-oracledb", "ok": False, "version": "", "via": "python", "package": "oracledb"}, info["drivers"]
        # A driver that is not installed is named with the way to install it.
        status, out = call("POST", "/tables", {"source": {"kind": "oracle", "host": "db", "database": "ORCL", "user": "u", "password": SECRET}})
        assert status == 500 and "pip install oracledb" in out["error"] and SECRET not in out["error"], out

        # PostgreSQL: the source's form reaches the driver; sslmode prefer falls back when the server refuses TLS.
        source = {"kind": "postgres", "host": "db.example", "port": "6543", "database": "kommun", "user": "läsare", "password": SECRET, "sslmode": "prefer"}
        status, out = call("POST", "/tables", {"source": source})
        assert status == 200, out
        names = [t["name"] for t in out["tables"]]
        assert names == ["kommuner", "lan", "plan.omraden", "register.kommuner", "mysql.user", "folkmangd_per_lan"], names
        assert {"name": "lan", "type": "VIEW"} in out["tables"] and {"name": "kommuner", "type": "TABLE"} in out["tables"], out["tables"]
        first, second = pg.connects[0], pg.connects[1]
        assert isinstance(first["ssl_context"], ssl.SSLContext) and second["ssl_context"] is None, "prefer: TLS first, then plain"
        assert second["host"] == "db.example" and second["port"] == 6543 and second["database"] == "kommun" and second["user"] == "läsare" and second["password"] == SECRET
        assert "SET default_transaction_read_only = on" in pg.executed, "a read runs read-only"
        assert pg.events[-2:] == ["rollback", "close"], pg.events
        assert out["protection"] == "session", out
        pg.heeds = False
        status, out = call("POST", "/tables", {"source": source})
        assert status == 200 and out["protection"] == "none", ("a server that takes the setting without heeding it", out)
        pg.heeds = True
        # require does not fall back.
        status, out = call("POST", "/tables", {"source": dict(source, sslmode="require")})
        assert status == 500 and "SSL" in out["error"], out
        # verify-full checks the certificate and the host name.
        pg.tls = True
        status, out = call("POST", "/columns", {"source": dict(source, sslmode="verify-full"), "table": "kommuner"})
        ctx = pg.connects[-1]["ssl_context"]
        assert status == 200 and ctx.check_hostname and ctx.verify_mode == ssl.CERT_REQUIRED, (status, out)
        assert [c["name"] + ":" + c["type"] for c in out["columns"]] == ["kod:String", "namn:String", "folkmangd:Int64", "andel:Decimal", "datum:DateTime", "geom:String"], out
        assert pg.executed[-1] == 'SELECT * FROM "kommuner" WHERE 1 = 0', pg.executed[-1]
        # Rows: one more than the limit is asked for, PostGIS geometry comes as WKT, times in UTC, numbers as numbers.
        status, out = call("POST", "/rows", {"source": source, "table": "kommuner", "limit": 2})
        assert status == 200 and out["truncated"] is True and len(out["rows"]) == 2, out
        assert pg.executed[-1] == 'SELECT "kod", "namn", "folkmangd", "andel", "datum", ST_AsEWKT("geom") AS "geom" FROM "kommuner" LIMIT 3', pg.executed[-1]
        assert out["rows"][0] == ["0180", "Stockholm", 984748, 0.094, "2024-12-31T00:00:00", "SRID=3006;POINT(674032 6580821)"], out["rows"][0]
        assert [c["type"] for c in out["columns"]] == ["String", "String", "Int64", "Decimal", "DateTime", "String"], out["columns"]
        status, out = call("POST", "/rows", {"source": source, "table": "plan.omraden", "limit": 5})
        assert pg.executed[-1] == 'SELECT * FROM "plan"."omraden" LIMIT 6', pg.executed[-1]
        # Own SQL: read-only, and the same answer as ODBC.
        status, out = call("POST", "/query", {"source": source, "sql": "SELECT * FROM kommuner", "limit": 10})
        assert status == 200 and len(out["rows"]) == 3 and out["truncated"] is False and out["columns"][0] == {"name": "kod", "type": "String"}, out
        assert out["columns"][3]["type"] == "Decimal" and out["rows"][2][3] is None, out
        # At most one row past the limit is fetched, through a cursor in the database.
        status, out = call("POST", "/query", {"source": source, "sql": "SELECT * FROM kommuner;", "limit": 1})
        assert status == 200 and out["truncated"] is True and len(out["rows"]) == 1 and pg.executed[-1] == "FETCH FORWARD 2 FROM dataspatium_answer", (out, pg.executed[-3:])
        # Writes: refused while read-only, also when hidden behind SELECT or WITH; then approved one by one.
        for sql in ("UPDATE kommuner SET namn = 'x'", "WITH d AS (DELETE FROM kommuner RETURNING *) SELECT * FROM d", "SELECT * INTO kopia FROM kommuner", "SELECT * FROM kommuner FOR UPDATE"):
            status, out = call("POST", "/query", {"source": source, "sql": sql, "approved": True})
            assert status == 403, (sql, status, out)
        status, out = call("POST", "/query", {"source": source, "sql": "SELECT 'update' AS ord, \"delete\" FROM kommuner"})
        assert status != 403, ("quoted words are no write", status, out)
        bridge.allow_write = True
        status, out = call("POST", "/query", {"source": source, "sql": "UPDATE kommuner SET namn = 'x'"})
        assert status == 428, (status, out)
        before = len(pg.executed)
        status, out = call("POST", "/query", {"source": source, "sql": "UPDATE kommuner SET namn = 'x'", "approved": True})
        assert status == 200 and out == {"affected": 3}, (status, out)
        assert "SET default_transaction_read_only = on" not in pg.executed[before:] and "commit" in pg.events[-3:], (pg.executed[before:], pg.events[-3:])
        bridge.allow_write = False
        # The password: in the driver's hands only. An error that repeats it is answered without it, and the log never has it.
        status, out = call("POST", "/tables", {"source": dict(source, host="fel.example")})
        assert status == 500 and SECRET not in out["error"] and "***" in out["error"], out
        status, out = call("POST", "/query", {"source": source, "sql": "SELECT fail"})
        assert status == 500 and SECRET not in json.dumps(out) and "***" in out["error"], out
        status, out = call("GET", "/log")
        logged = json.dumps(out)
        assert SECRET not in logged and "db.example" not in logged and "läsare" not in logged and out["entries"], logged

        # MySQL and MariaDB: backticks, the schema chosen by the database, TLS modes (required checks the session).
        msrc = {"kind": "mariadb", "host": "127.0.0.1", "database": "register", "user": "u", "password": SECRET}
        status, out = call("POST", "/tables", {"source": msrc})
        assert status == 200 and [t["name"] for t in out["tables"]] == ["kommuner"], out
        kw = my.connects[-1]
        assert kw["port"] == 3306 and kw["charset"] == "utf8mb4" and kw["password"] == SECRET and kw["ssl"].verify_mode == ssl.CERT_NONE, kw
        assert "SET SESSION TRANSACTION READ ONLY" in my.executed and "rollback" not in my.events and my.events[-1] == "close", (my.executed, my.events)
        status, out = call("POST", "/tables", {"source": dict(msrc, database="", kind="mysql")})
        assert [t["name"] for t in out["tables"]] == ["public.kommuner", "public.lan", "plan.omraden", "pg_catalog.pg_class", "register.kommuner"], out
        status, out = call("POST", "/rows", {"source": msrc, "table": "kommuner", "limit": 100})
        assert status == 200 and my.executed[-1] == "SELECT * FROM `kommuner` LIMIT 101" and len(out["rows"]) == 3, (my.executed[-1], out)
        status, out = call("POST", "/rows", {"source": dict(msrc, database=""), "table": "register.kommuner", "limit": 1})
        assert my.executed[-1] == "SELECT * FROM `register`.`kommuner` LIMIT 2", my.executed[-1]
        status, out = call("POST", "/tables", {"source": dict(msrc, tls="required")})
        assert status == 500 and "krypterar inte" in out["error"] and my.events[-1] == "close", out
        my.tls = True
        status, out = call("POST", "/tables", {"source": dict(msrc, tls="verify_identity")})
        assert status == 200 and my.connects[-1]["ssl"].check_hostname, out
        status, out = call("POST", "/tables", {"source": dict(msrc, tls="disabled")})
        assert status == 200 and my.connects[-1]["ssl"] is None, out
        status, out = call("POST", "/tables", {"source": dict(msrc, tls="nej")})
        assert status == 500 and "kryptering" in out["error"], out
        status, out = call("POST", "/tables", {"source": dict(msrc, host="")})
        assert status == 500 and "host" in out["error"], out
        # The same quoting in ODBC strings: a password with ; stays one value.
        assert bridge_mod.odbc_value("a;b}c") == "{a;b}}c}" and bridge_mod.odbc_value("C:\\Mina data\\x.accdb") == "C:\\Mina data\\x.accdb"
        assert bridge_mod.scrub("Pwd={a;b}}c} failed", {"connectionString": "Driver={X};Pwd={a;b}}c};"}) == "Pwd=*** failed"
        for cs in ("Provider=X;Jet OLEDB:Database Password=abcd;Access Token=hemligt1", 'Password="abcd;hemligt1"', "Pwd={abcd;hemligt1}"):
            assert "hemligt1" not in bridge_mod.scrub("login failed: abcd;hemligt1", {"connectionString": cs}), cs
        # So are the secrets among the options of an address (P-3205).
        for uri in ("mongodb://a.example/k?tls=true&tlsCertificateKeyFilePassword=hemligt%201", "mongodb://a.example/?authMechanismProperties=AWS_SESSION_TOKEN:hemligt%201", "mongodb://u:hemligt%201@a.example/k"):
            told = bridge_mod.scrub("failed: %s (hemligt 1)" % uri, {"uri": uri})
            assert "hemligt" not in told, told
        # A read that could change something its own transaction does not cover is asked about, however its name is written (P-3203).
        for sql in ("SELECT dblink_exec('x', 'y')", 'SELECT "dblink_exec"(\'x\', \'y\')', "SELECT * FROM OPENQUERY(a, 'x')", "SELECT NEXT VALUE FOR n", "SELECT NEXT/**/VALUE FOR n", "SELECT s.nextval FROM dual", "SELECT lo_export(1, 'x')", "SELECT U&\"dblin\\006b\"('x')"):
            assert bridge_mod.read_only(sql) is False or bridge_mod.calls_out(sql), sql
        for sql in ("SELECT 1 COMMIT", "SELECT 1 ROLLBACK", "SELECT 1 DBCC USEROPTIONS"):
            assert bridge_mod.read_only(sql) is False, sql
        for sql in ('SELECT "commit" FROM t', "SELECT next, value FROM t", "SELECT committed FROM t", "SELECT 'nästa' AS value"):
            assert bridge_mod.read_only(sql) and not bridge_mod.calls_out(sql), sql
        mongo_calls = check_mongo(bridge_mod, bridge, call)
        print("check_bridge drivers: ok (%d statements against PostgreSQL, %d against MySQL, %d calls to MongoDB)" % (len(pg.executed), len(my.executed), mongo_calls))
        return 0
    finally:
        server.shutdown()
        server.server_close()


IFC = b"ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('0Dataspatium000000001',$,'Hus',$,$,$,$,$,$);\nENDSEC;\nEND-ISO-10303-21;\n"


def saved(path, data, age=5.0):
    """The file as a program saves it, its time set back so that the save has settled."""
    with open(path, "wb") as fh:
        fh.write(data)
    past = time.time() - age
    os.utime(path, (past, past))


def b64(data):
    return base64.b64encode(data).decode("ascii")


# The head of a GeoPackage (an SQLite file): QGIS is handed nothing else.
GPKG = b"SQLite format 3\x00" + bytes(84) + b"Dataspatium plan"


def check_odbc():
    """Any ODBC source (a DSN, a connection string) against a stand-in for pyodbc: what a SELECT's words hide is never kept, by a
    read-only session where the database has one and otherwise by the transaction that is rolled back; where it has neither, said."""
    spec = importlib.util.spec_from_file_location("db_bridge_odbc_under_check", str(ROOT / "tools/db_bridge.py"))
    b = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(b)
    state: dict = {}

    class Cursor:
        description = [("n", int, None, None, None, None, None)]
        rowcount = 1

        def __init__(self, cn):
            self.cn, self.result = cn, []

        def execute(self, sql):
            state["ran"].append(sql)
            if sql.startswith("SET "):
                if state["product"] == "TiDB as MySQL":
                    raise RuntimeError("function READ ONLY has only noop implementation")
                self.cn.read_only = True
            elif sql.startswith("SHOW "):
                self.result = [("on" if self.cn.read_only else "off",)]
            elif "skriv()" in sql or sql.startswith("UPDATE"):
                if self.cn.read_only:
                    raise RuntimeError("cannot execute INSERT in a read-only transaction")
                self.cn.pending += 1
                if self.cn.autocommit:
                    self.cn.commit()
                self.result = [(1,)]
            return self

        def __iter__(self):
            return iter(self.result)

        def fetchone(self):
            return self.result[0] if self.result else None

        def close(self):
            pass

    class Connection:
        def __init__(self, autocommit):
            self.read_only, self.pending, self._auto = False, 0, True
            self.autocommit = autocommit

        @property
        def autocommit(self):
            return self._auto

        @autocommit.setter
        def autocommit(self, on):
            if not on and state["transactions"] is False:
                raise RuntimeError("[HYC00] Optional feature not implemented (SQLSetConnectAttr(SQL_ATTR_AUTOCOMMIT))")
            self._auto = on

        def set_attr(self, *_args):
            raise RuntimeError("[HYC00] no such mode")

        def getinfo(self, what):
            return {17: state["product"], 46: 0 if state["transactions"] == "told" else 2}[what]

        def cursor(self):
            return Cursor(self)

        def commit(self):
            state["written"] += self.pending
            self.pending = 0

        def rollback(self):
            self.pending = 0

        def close(self):
            self.pending = 0

    b.pyodbc = types.SimpleNamespace(connect=lambda cs, timeout=0, autocommit=False: Connection(autocommit))
    source = {"kind": "odbc", "connectionString": "Driver={X};Pwd=" + SECRET}
    wants = (("PostgreSQL", True, "session", 0), ("MariaDB", True, "session", 0), ("TiDB as MySQL", True, "rollback", 0), ("Microsoft SQL Server", True, "rollback", 0),
             ("Text", False, "none", 1), ("Text", "told", "none", 1))
    for product, transactions, want, written in wants:
        state.update(product=product, transactions=transactions, ran=[], written=0)
        bridge = b.Bridge(types.SimpleNamespace(allow_write=False, max_rows=100))
        for question in ("SELECT 1 AS n", "SELECT skriv() AS n"):
            try:
                status, out = bridge.query(source, question, 10, False)
                assert status == 200 and out["protection"] == want, (product, out)
            except RuntimeError as err:
                assert want == "session" and "skriv()" in question and "read-only" in str(err), (product, question, err)
        assert state["written"] == written, (product, state)
        # An approved write is kept, also by a driver without transactions.
        bridge = b.Bridge(types.SimpleNamespace(allow_write=True, max_rows=100))
        before = state["written"]
        assert bridge.query(source, "UPDATE t SET a = 1", 10, True) == (200, {"affected": 1}) and state["written"] == before + 1, (product, state)
    state.update(product="EXCEL", transactions=False)
    assert b.Bridge(types.SimpleNamespace(allow_write=False, max_rows=100)).connect({"kind": "excel", "path": "C:/x.xlsx"})[2] == "file"
    print("check_bridge odbc: ok (%d kinds of database)" % len(wants))
    return 0


def check_odbc():
    """Any ODBC source (a DSN, a connection string) against a stand-in for pyodbc: what a SELECT's words hide is never kept, by a
    read-only session where the database has one and otherwise by the transaction that is rolled back; where it has neither, said."""
    spec = importlib.util.spec_from_file_location("db_bridge_odbc_under_check", str(ROOT / "tools/db_bridge.py"))
    b = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(b)
    state: dict = {}

    class Cursor:
        description = [("n", int, None, None, None, None, None)]
        rowcount = 1

        def __init__(self, cn):
            self.cn, self.result = cn, []

        def execute(self, sql):
            state["ran"].append(sql)
            if sql.startswith("SET "):
                if state["product"] == "TiDB as MySQL":
                    raise RuntimeError("function READ ONLY has only noop implementation")
                self.cn.read_only = True
            elif sql.startswith("SHOW "):
                self.result = [("on" if self.cn.read_only else "off",)]
            elif "skriv()" in sql or sql.startswith("UPDATE"):
                if self.cn.read_only:
                    raise RuntimeError("cannot execute INSERT in a read-only transaction")
                self.cn.pending += 1
                if self.cn.autocommit:
                    self.cn.commit()
                self.result = [(1,)]
            return self

        def __iter__(self):
            return iter(self.result)

        def fetchone(self):
            return self.result[0] if self.result else None

        def close(self):
            pass

    class Connection:
        def __init__(self, autocommit):
            self.read_only, self.pending, self._auto = False, 0, True
            self.autocommit = autocommit

        @property
        def autocommit(self):
            return self._auto

        @autocommit.setter
        def autocommit(self, on):
            if not on and state["transactions"] is False:
                raise RuntimeError("[HYC00] Optional feature not implemented (SQLSetConnectAttr(SQL_ATTR_AUTOCOMMIT))")
            self._auto = on

        def set_attr(self, *_args):
            raise RuntimeError("[HYC00] no such mode")

        def getinfo(self, what):
            return {17: state["product"], 29: "`" if "MariaDB" in state["product"] else '"', 46: 0 if state["transactions"] == "told" else 2}[what]

        def cursor(self):
            return Cursor(self)

        def commit(self):
            state["written"] += self.pending
            self.pending = 0

        def rollback(self):
            self.pending = 0

        def close(self):
            self.pending = 0

    b.pyodbc = types.SimpleNamespace(connect=lambda cs, timeout=0, autocommit=False: Connection(autocommit))
    source = {"kind": "odbc", "connectionString": "Driver={X};Pwd=" + SECRET}
    wants = (("PostgreSQL", True, "session", 0), ("MariaDB", True, "session", 0), ("TiDB as MySQL", True, "rollback", 0), ("Microsoft SQL Server", True, "rollback", 0),
             ("Text", False, "none", 1), ("Text", "told", "none", 1))
    for product, transactions, want, written in wants:
        state.update(product=product, transactions=transactions, ran=[], written=0)
        bridge = b.Bridge(types.SimpleNamespace(allow_write=False, max_rows=100))
        for question in ("SELECT 1 AS n", "SELECT skriv() AS n"):
            try:
                status, out = bridge.query(source, question, 10, False)
                assert status == 200 and out["protection"] == want, (product, out)
            except RuntimeError as err:
                assert want == "session" and "skriv()" in question and "read-only" in str(err), (product, question, err)
        assert state["written"] == written, (product, state)
        # An approved write is kept, also by a driver without transactions.
        bridge = b.Bridge(types.SimpleNamespace(allow_write=True, max_rows=100))
        before = state["written"]
        assert bridge.query(source, "UPDATE t SET a = 1", 10, True) == (200, {"affected": 1}) and state["written"] == before + 1, (product, state)
    # The driver's own quotes, and a schema's name apart from the table's, but not where the source is files.
    for product, name, want in (("PostgreSQL", "plan.område", '"plan"."område"'), ("MariaDB", "kommun.a.b`", "`kommun`.`a.b```"), ("Text", "fil.csv", '"fil.csv"')):
        state.update(product=product, transactions=True)
        assert b.Bridge.quote("odbc", source, name, Connection(True)) == want, (product, name)
    state.update(product="EXCEL", transactions=False)
    assert b.Bridge(types.SimpleNamespace(allow_write=False, max_rows=100)).connect({"kind": "excel", "path": "C:/x.xlsx"})[2] == "file"
    print("check_bridge odbc: ok (%d kinds of database)" % len(wants))
    return 0


def check_reach():
    """What reaches further than asked: a key follows no redirect to another host, and a path to a SQLite file is a path only."""
    spec = importlib.util.spec_from_file_location("db_bridge_reach_under_check", str(ROOT / "tools/db_bridge.py"))
    b = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(b)
    sent = []

    class Answer:
        reason = "OK"

        def __init__(self, location):
            self.status, self.location = (302 if location else 200), location

        def getheader(self, name):
            return self.location if name.lower() == "location" else None

        def read(self, _n):
            return b"x"

    hops = {"a.example/1": "/2", "a.example/2": "https://b.example/3", "b.example/3": "https://a.example/4", "a.example/4": None}

    class Connection:
        def __init__(self, host, *_rest):
            self.host = host

        def request(self, _method, path, body=None, headers=None):
            self.at = self.host + path
            sent.append((self.at, dict(headers or {})))

        def getresponse(self):
            return Answer(hops[self.at])

        def close(self):
            pass

    b.PinnedHTTPSConnection, b.public_address = Connection, lambda _host, _port: "203.0.113.1"
    keys = {"Authorization": "Bearer prov", "X-Api-Key": "prov", "Ocp-Apim-Subscription-Key": "prov"}
    out = b.relay({"a.example", "b.example"}, 100, {"url": "https://a.example/1", "headers": dict(keys, Accept="text/csv")})
    assert out["status"] == 200 and [at for at, _ in sent] == ["a.example/1", "a.example/2", "b.example/3", "a.example/4"], sent
    assert all(h == dict(keys, Accept="text/csv") for _, h in sent[:2]), "the key goes to its own host, also after a redirect there"
    assert all(h == {"Accept": "text/csv"} for _, h in sent[2:]), ("a key went to another host", sent[2:])
    with tempfile.TemporaryDirectory() as folder:
        bridge = b.Bridge(argparse.Namespace(allow_write=False, max_rows=10, allow_host=None, max_fetch_mb=50, allow_commands=False))
        odd = os.path.join(folder, "50%25 #1.sqlite")
        cn = sqlite3.connect(odd)
        cn.execute("create table t (a)")
        cn.commit()
        cn.close()
        made = os.path.join(folder, "ny.sqlite")
        try:
            bridge.query({"kind": "sqlite", "path": made + "?mode=rwc&x="}, "PRAGMA user_version = 7", 10, False)
        except sqlite3.Error:
            pass
        assert not os.path.exists(made), "a path chose the mode, and the read-only bridge made a file"
        assert [t["name"] for t in bridge.tables({"kind": "sqlite", "path": odd})[0]] == ["t"], "a name with % and # is opened"
    print("check_bridge reach: ok")


def check_edits():
    """The edits in this process, through the bridge's HTTP handler, with the program's start stubbed: nothing is run."""
    spec = importlib.util.spec_from_file_location("db_bridge_edits_under_check", str(ROOT / "tools/db_bridge.py"))
    bridge_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bridge_mod)
    launched = []
    # Two Blenders, the newer without Bonsai: the one with Bonsai is found (a newer Blender often lacks it, F156 a).
    with tempfile.TemporaryDirectory() as tree:
        saved_env = {k: os.environ.get(k) for k in ("ProgramFiles", "APPDATA")}
        try:
            os.environ["ProgramFiles"] = os.path.join(tree, "pf"); os.environ["APPDATA"] = os.path.join(tree, "ad")
            for v in ("4.5", "5.3"):
                os.makedirs(os.path.join(tree, "pf", "Blender Foundation", "Blender " + v))
                open(os.path.join(tree, "pf", "Blender Foundation", "Blender " + v, "blender.exe"), "wb").close()
            os.makedirs(os.path.join(tree, "ad", "Blender Foundation", "Blender", "4.5", "extensions", "blender_org", "bonsai"))
            # Two QGIS: the long-term release 3.44 and 4.2; the newest is found, and a launcher given is its program beside it.
            for v, exe in (("3.44.15", "qgis-ltr-bin.exe"), ("4.2.3", "qgis-bin.exe")):
                os.makedirs(os.path.join(tree, "pf", "QGIS " + v, "bin"))
                for name in (exe, exe.replace("-bin.exe", ".bat"), "qgis_process-qgis.bat"):
                    open(os.path.join(tree, "pf", "QGIS " + v, "bin", name), "wb").close()
            ltr = os.path.join(tree, "pf", "QGIS 3.44.15", "bin")
            assert bridge_mod.find_program("qgis", os.path.join(ltr, "qgis-ltr.bat")) == os.path.join(ltr, "qgis-ltr-bin.exe"), "the launcher's program"
            assert bridge_mod.find_program("qgis", os.path.join(ltr, "qgis_process-qgis.bat")) is None, "never a batch file"
            if os.name == "nt":
                found = bridge_mod.find_program("qgis")
                assert found and found.endswith(os.path.join("QGIS 4.2.3", "bin", "qgis-bin.exe")), ("the newest QGIS", found)
                found = bridge_mod.find_program("bonsai")
                assert found and os.path.basename(os.path.dirname(found)) == "Blender 4.5", found
                os.rename(os.path.join(tree, "ad", "Blender Foundation", "Blender", "4.5"), os.path.join(tree, "ad", "Blender Foundation", "Blender", "4.4"))
                found = bridge_mod.find_program("bonsai")
                assert found and os.path.basename(os.path.dirname(found)) == "Blender 5.3", ("none with Bonsai: the newest", found)
        finally:
            for k, v in saved_env.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v

    class FakeProgram:
        """A started program: running until the check ends it."""

        def __init__(self):
            self.code = None

        def poll(self):
            return self.code

    def launch(argv, cwd, env=None):
        if launched and launched[-1] == "fail":
            launched.pop()
            raise OSError("stand-in refused")
        p = FakeProgram()
        launched.append((argv, cwd, p, env))
        return p

    programs = tempfile.mkdtemp(prefix="check-edit-programs-")
    fake = {}
    for app, file_name in (("freecad", "FreeCAD.exe"), ("blender", "blender"), ("qgis", "qgis-bin.exe")):
        fake[app] = os.path.join(programs, file_name)
        with open(fake[app], "wb") as fh:
            fh.write(b"not a program")
    servers, bridges = [], []

    def serve(**kw):
        args = argparse.Namespace(allow_write=False, max_rows=1000, allow_host=None, max_fetch_mb=50, allow_commands=False, allow_edit=False, freecad="", blender="", qgis="")
        for k, v in kw.items():
            setattr(args, k, v)
        bridge = bridge_mod.Bridge(args)
        if bridge.edits:
            bridge.edits.launch = launch
        box = [None]
        server = ThreadingHTTPServer(("127.0.0.1", 0), bridge_mod.make_handler(bridge, TOKEN, {"null"}, box))
        box[0] = server
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
        bridges.append(bridge)
        base = "http://127.0.0.1:%d" % server.server_address[1]
        return bridge, (lambda method, path, body=None: call_at(base, method, path, body)), base

    try:
        # Without --allow-edit every route of /edit answers 403 with the reason, and the description says no.
        _bridge, call, _base = serve()
        status, info = call("GET", "/")
        assert info["edit"] is False, info
        for method, path, body in (("POST", "/edit", {"app": "freecad", "name": "Hus", "bytes": b64(IFC)}), ("GET", "/edit/e1-00000000", None), ("GET", "/edit/e1-00000000/file", None), ("POST", "/edit/e1-00000000/close", {})):
            status, out = call(method, path, body)
            assert status == 403 and "--allow-edit" in out["error"], (path, status, out)
        assert not launched, "nothing started"

        bridge, call, base = serve(allow_edit=True, freecad=fake["freecad"], blender=fake["blender"], qgis=fake["qgis"])
        root = bridge.edits.root
        status, info = call("GET", "/")
        assert info["edit"] == {"freecad": True, "bonsai": True, "qgis": True}, info
        # The wrong token, an unknown program, a file that is not base64 or empty: refused, nothing started.
        try:
            urllib.request.urlopen(urllib.request.Request(base + "/edit/e1-00000000", headers={"Authorization": "Bearer nej"}), timeout=5)
            raise AssertionError("no 401")
        except urllib.error.HTTPError as e:
            assert e.code == 401
        for body, want in (({"app": "notepad", "bytes": b64(IFC)}, "freecad, bonsai eller qgis"), ({"app": "freecad", "bytes": "inte base64!"}, "base64"), ({"app": "freecad", "bytes": ""}, "tom"),
                           ({"app": "qgis", "bytes": b64(IFC)}, "GeoPackage"), ({"app": "qgis", "bytes": b64(GPKG), "styles": [{"layer": "../x", "qml": "<qgis/>"}]}, "stil"),
                           ({"app": "qgis", "bytes": b64(GPKG), "styles": [{"layer": "yta", "qml": "inte xml"}]}, "stil"), ({"app": "qgis", "bytes": b64(GPKG), "styles": "<qgis/>"}, "stilar")):
            status, out = call("POST", "/edit", body)
            assert status == 400 and want in out["error"], (body, status, out)
        assert not launched, "nothing started"
        # FreeCAD: the file in a folder of its own in the work folder, under its cleaned name, and FreeCAD with the macro that
        # opens it with NativeIFC.
        status, st = call("POST", "/edit", {"app": "freecad", "name": "..\\..\\x/../Hus 1<>.IFC", "bytes": b64(IFC)})
        assert status == 201 and st["state"] == "open" and st["saves"] == 0 and st["name"] == "Hus 1_.ifc" and st["closedBy"] is None, (status, st)
        path = st["path"]
        assert os.path.commonpath([os.path.realpath(path), root]) == root and os.path.dirname(os.path.dirname(path)) == root, (path, root)
        with open(path, "rb") as fh:
            assert fh.read() == IFC
        argv, cwd, program, env = launched[-1]
        assert argv[0] == os.path.abspath(fake["freecad"]) and len(argv) == 2 and argv[1].endswith("oppna.FCMacro") and cwd == os.path.dirname(path) and env is None, launched[-1]
        with open(argv[1], encoding="utf-8") as fh:
            macro = fh.read()
        assert 'activateWorkbench("BIMWorkbench")' in macro and "from nativeifc import ifc_import" in macro, macro
        compile(macro, "oppna.FCMacro", "exec")
        opened = re.search(r"^PATH = (.+)$", macro, re.M).group(1)
        assert ast.literal_eval(opened) == path, (opened, path)
        # When NativeIFC cannot start (FreeCAD 1.0.1's IfcOpenShell lacks typing_extensions), the macro asks, installs that one package
        # with FreeCAD's own pip into the Addon Manager's folder (no shell), and opens again; another lack gets FreeCAD's own update.
        assert "ifc_import.open(PATH)" in macro and 'runCommand("IFC_UpdateIOS")' in macro and "except ImportError" in macro, macro
        assert 'MISSING_OK = ("typing_extensions",)' in macro and "get_pip_target_directory()" in macro and "shell=True" not in macro, macro
        eid = st["id"]
        for name, want in (("CON", "modell.ifc"), ("", "modell.ifc"), ("lpt1.backup", "modell.ifc"), ("Ändrad modell.ifc", "Ändrad modell.ifc")):
            assert bridge_mod.safe_name(name) == want, (name, bridge_mod.safe_name(name))
        # A save is counted once it has settled; one still being written waits for the next look.
        status, st = call("GET", "/edit/" + eid)
        assert status == 200 and st["saves"] == 0 and st["state"] == "open", st
        one = IFC.replace(b"'Hus'", b"'Hus A'")
        saved(path, one)
        status, st = call("GET", "/edit/" + eid)
        assert st["saves"] == 1 and st["size"] == len(one) and st["mtime"], st
        with open(path, "wb") as fh:
            fh.write(IFC.replace(b"'Hus'", b"'Hus B'"))
        status, st = call("GET", "/edit/" + eid)
        assert st["saves"] == 1, ("not settled yet", st)
        two = IFC.replace(b"'Hus'", b"'Hus BB'")
        saved(path, two)
        status, st = call("GET", "/edit/" + eid)
        assert st["saves"] == 2, st
        status, out = call("GET", "/edit/%s/file" % eid)
        assert status == 200 and base64.b64decode(out["bytes"]) == two and out["saves"] == 2 and out["size"] == len(two) and out["name"] == "Hus 1_.ifc", out
        # The program ends: the edit is closed by it, and a save after that (another window of the program) still counts.
        program.code = 0
        status, st = call("GET", "/edit/" + eid)
        assert st["state"] == "closed" and st["closedBy"] == "program", st
        saved(path, one)
        status, st = call("GET", "/edit/" + eid)
        assert st["saves"] == 3, st
        # The app closes it: the folder goes, since the program has ended, and the file is gone from the bridge.
        status, st = call("POST", "/edit/%s/close" % eid, {})
        assert status == 200 and st["closedBy"] == "app" and st["removed"] is True and not os.path.exists(os.path.dirname(path)), st
        status, out = call("GET", "/edit/%s/file" % eid)
        assert status == 410, (status, out)
        for bad in ("e99-00000000", "..%2F..", "e1-zzzzzzzz"):
            status, out = call("GET", "/edit/" + bad)
            assert status == 404, (bad, status, out)
        # Blender with Bonsai: one Python line that loads the file as Bonsai's project.
        status, st = call("POST", "/edit", {"app": "bonsai", "name": "Hus's modell", "bytes": b64(IFC)})
        assert status == 201 and st["name"] == "Hus_s modell.ifc", st
        argv, _cwd, program, env = launched[-1]
        assert argv[0] == os.path.abspath(fake["blender"]) and argv[1] == "--python-expr" and len(argv) == 3 and env is None, argv
        compile(argv[2], "expr", "exec")
        m = re.search(r"bpy\.ops\.bim\.load_project\(filepath=('(?:[^'\\]|\\.)*')\)", argv[2])
        assert m and ast.literal_eval(m.group(1)) == st["path"] and "bpy.app.timers.register" in argv[2], argv[2]
        # Closed while the program is open: the file stays for the program until it ends, then the stop removes it.
        status, out = call("POST", "/edit/%s/close" % st["id"], {})
        assert status == 200 and out["removed"] is False and os.path.exists(st["path"]), out
        # QGIS: the GeoPackage under its cleaned name, QGIS started with OGR_SQLITE_JOURNAL=DELETE (a save writes the whole file, no
        # -wal) and --code with a startup script that adds every layer, and a style the app sent for a layer as a QML file beside it.
        qml = '<!DOCTYPE qgis><qgis version="3.44"><renderer-v2 type="singleSymbol"/></qgis>'
        status, gq = call("POST", "/edit", {"app": "qgis", "name": "Plan <1>.GPKG", "bytes": b64(GPKG), "styles": [{"layer": "anvandning_yta", "qml": qml}]})
        assert status == 201 and gq["name"] == "Plan _1_.gpkg" and gq["app"] == "qgis", (status, gq)
        argv, cwd, qprogram, env = launched[-1]
        assert argv[0] == os.path.abspath(fake["qgis"]) and argv[1] == "--code" and len(argv) == 3 and argv[2].endswith("oppna-qgis.py") and cwd == os.path.dirname(gq["path"]), argv
        assert env == {"OGR_SQLITE_JOURNAL": "DELETE"}, env
        with open(argv[2], encoding="utf-8") as fh:
            script = fh.read()
        compile(script, "oppna-qgis.py", "exec")
        assert ast.literal_eval(re.search(r"^PATH = (.+)$", script, re.M).group(1)) == gq["path"], script
        styles = ast.literal_eval(re.search(r"^STYLES = (.+)$", script, re.M).group(1))
        assert list(styles) == ["anvandning_yta"] and os.path.dirname(styles["anvandning_yta"]) == cwd, styles
        with open(styles["anvandning_yta"], encoding="utf-8") as fh:
            assert fh.read() == qml
        assert "ogr.Open(PATH)" in script and '"|layername=" + name' in script and "loadNamedStyle(qml)" in script and "QTimer.singleShot" in script, script
        with open(gq["path"], "rb") as fh:
            assert fh.read() == GPKG
        # A save of the GeoPackage comes back whole; changes still in a -wal file beside it are told (wal: its size).
        saved(gq["path"], GPKG + b" sparad")
        status, out = call("GET", "/edit/%s/file" % gq["id"])
        assert status == 200 and out["saves"] == 1 and base64.b64decode(out["bytes"]) == GPKG + b" sparad" and out["wal"] == 0, out
        with open(gq["path"] + "-wal", "wb") as fh:
            fh.write(b"x" * 32)
        status, out = call("GET", "/edit/%s/file" % gq["id"])
        assert status == 200 and out["wal"] == 32, out
        qprogram.code = 0
        status, out = call("POST", "/edit/%s/close" % gq["id"], {})
        assert status == 200 and out["removed"] is True and not os.path.exists(cwd), out
        for name, want in (("CON.gpkg", "karta.gpkg"), ("", "karta.gpkg"), ("Kv Väktaren.gpkg", "Kv Väktaren.gpkg")):
            assert bridge_mod.safe_name(name, ".gpkg") == want, (name, bridge_mod.safe_name(name, ".gpkg"))
        program.code = 0
        bridge.edits.cleanup()
        assert not os.path.exists(st["path"]), "removed at the stop"
        # A program that does not start leaves no folder behind.
        launched.append("fail")
        status, out = call("POST", "/edit", {"app": "freecad", "name": "Hus", "bytes": b64(IFC)})
        assert status == 500 and "FreeCAD" in out["error"] and not os.listdir(root), (status, out, os.listdir(root))
        # A program that is not on the computer is named with the flag that gives it.
        _b, call2, _ = serve(allow_edit=True, freecad=os.path.join(programs, "saknas.exe"), blender=fake["blender"], qgis=os.path.join(programs, "saknas-qgis.exe"))
        status, info = call2("GET", "/")
        assert info["edit"] == {"freecad": False, "bonsai": True, "qgis": False}, info
        status, out = call2("POST", "/edit", {"app": "qgis", "name": "Plan", "bytes": b64(GPKG)})
        assert status == 409 and "--qgis" in out["error"], (status, out)
        status, out = call2("POST", "/edit", {"app": "freecad", "name": "Hus", "bytes": b64(IFC)})
        assert status == 409 and "--freecad" in out["error"], (status, out)
        _b.edits.cleanup()
        print("check_bridge edits: ok (%d programs stubbed)" % sum(1 for x in launched if x != "fail"))
        return 0
    finally:
        for s in servers:
            s.shutdown()
            s.server_close()
        for b in bridges:
            if b.edits:
                b.edits.cleanup()
        for p in list(fake.values()):
            os.remove(p)
        os.rmdir(programs)


def check_convert():
    """--dwg-converter through the bridge's HTTP handler, fed in memory: this Python stands in for the converter."""
    spec = importlib.util.spec_from_file_location("db_bridge_convert_under_check", str(ROOT / "tools/db_bridge.py"))
    bridge_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bridge_mod)
    dwg = b"AC1032" + bytes(range(256))
    script = "import sys,os; d=open(sys.argv[1],'rb').read(); open(sys.argv[2],'wb').write(b'0' + d[:6] + b'|'.join(a.encode() for a in sys.argv[3:]))"

    def bridge_for(command=""):
        return bridge_mod.Bridge(argparse.Namespace(allow_write=False, max_rows=10, dwg_converter=command))

    def call_mem(bridge, method, path, body=None, token=TOKEN, length=None):
        data = json.dumps(body).encode() if body is not None else b""
        handler = bridge_mod.make_handler(bridge, TOKEN, {"null"}, [None])
        h = handler.__new__(handler)
        h.client_address, h.command, h.path, h.request_version, h.requestline = ("127.0.0.1", 1), method, path, "HTTP/1.1", method + " " + path
        h.headers = {"Host": "127.0.0.1", "Authorization": "Bearer " + token, "Content-Length": str(len(data) if length is None else length)}
        h.rfile, h.wfile = io.BytesIO(data), io.BytesIO()
        getattr(h, "do_" + method)()
        head, _, answer = h.wfile.getvalue().partition(b"\r\n\r\n")
        return int(head.split()[1]), json.loads(answer)

    def left():
        return sorted(p.name for p in pathlib.Path(tempfile.gettempdir()).glob("dataspatium-dwg-*"))

    before = left()
    # Without the flag: 403 with the reason, and the description says no.
    plain = bridge_for()
    assert call_mem(plain, "GET", "/")[1]["convert"] is False
    status, out = call_mem(plain, "POST", "/convert", {"bytes": b64(dwg)})
    assert status == 403 and "--dwg-converter" in out["error"], (status, out)
    # A program that is not there, or a script file, stops the bridge at its start.
    with tempfile.TemporaryDirectory() as tree:
        bat = pathlib.Path(tree) / "omvandla.bat"
        bat.write_text("@echo off")
        bat.chmod(0o755)
        for command, want in (("finns-inte-alls {in}", "hittades inte"), ('"%s" {in} {out}' % bat, "skriptfil"), ("   ", "hittades inte")):
            try:
                bridge_mod.Converter(command)
                raise AssertionError("taken: " + command)
            except ValueError as err:
                assert want in str(err), err
    # The command as the user wrote it, with the four places filled in; the page's name, command and path are never read.
    command = '"%s" -I -c "%s" {in} "{outfolder}/med blank.DXF" "två ord" {infolder}' % (sys.executable, script)
    bridge = bridge_for(command)
    info = call_mem(bridge, "GET", "/")[1]
    assert info["convert"] is True and sys.executable not in json.dumps(info), info
    status, out = call_mem(bridge, "POST", "/convert", {"bytes": b64(dwg), "name": "..\\..\\x.dwg", "command": "calc", "path": "C:/"})
    text = base64.b64decode(out.get("bytes") or "").decode()
    assert status == 200 and out["code"] == 0 and text.startswith("0AC1032två ord|") and text.endswith("in") and "dataspatium-dwg-" in text, (status, out, text)
    assert left() == before, "the folder is removed"
    # Nothing but a DWG, nothing without the token, nothing too large; one at a time.
    for body, want in (({"bytes": "inte base64!"}, "base64"), ({"bytes": b64(b"0\nSECTION")}, "ingen DWG"), ({}, "ingen DWG"), ({"bytes": 7}, "ingen DWG")):
        status, out = call_mem(bridge, "POST", "/convert", body)
        assert status == 400 and want in out["error"], (body, status, out)
    assert call_mem(bridge, "POST", "/convert", {"bytes": b64(dwg)}, token="nej")[0] == 401
    assert call_mem(bridge, "POST", "/convert", {}, length=10 ** 9)[0] == 413
    with bridge.converter.lock:
        assert call_mem(bridge, "POST", "/convert", {"bytes": b64(dwg)})[0] == 409
    # A converter that leaves nothing, or does not finish, is told as such; the two files come last when no place is named.
    nothing = bridge_for('"%s" -I -c "import sys; sys.exit(4)"' % sys.executable)
    assert nothing.converter.argv[-2:] == ["{in}", "{out}"]
    status, out = call_mem(nothing, "POST", "/convert", {"bytes": b64(dwg)})
    assert status == 422 and "slutkod 4" in out["error"], (status, out)
    slow = bridge_for('"%s" -I -c "import time; time.sleep(30)"' % sys.executable)
    slow.converter.TIMEOUT = 1
    assert call_mem(slow, "POST", "/convert", {"bytes": b64(dwg)})[0] == 504
    assert left() == before, "the folders are removed"
    print("check_bridge convert: ok")
    return 0


def check_convert_ps():
    """The same against the PowerShell bridge started with -DwgConverter, and what -DwgConverter refuses at the start."""
    ps = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "tools/db-bridge.ps1"), "-Token", TOKEN]
    dwg = b"AC1032" + bytes(range(256))
    script = "import sys; d=open(sys.argv[1],'rb').read(); open(sys.argv[2],'wb').write(b'0' + d[:6] + d[-4:] + b'|'.join(a.encode() for a in sys.argv[3:]))"
    procs = []

    def serve(*extra):
        port = free_port()
        procs.append((port, subprocess.Popen(ps + ["-Port", str(port), *extra], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)))
        for _ in range(150):
            try:
                return "http://127.0.0.1:%d" % port, call_at("http://127.0.0.1:%d" % port, "GET", "/")[1]
            except Exception:  # noqa: BLE001 - not up yet
                time.sleep(0.2)
        raise AssertionError("the bridge did not start")

    def left():
        return sorted(p.name for p in pathlib.Path(tempfile.gettempdir()).glob("dataspatium-dwg-*"))

    before = left()
    try:
        with tempfile.TemporaryDirectory() as tree:
            bat = pathlib.Path(tree) / "omvandla.bat"
            bat.write_text("@echo off")
            for command, want in (("finns-inte-alls {in}", b"-DwgConverter: programmet"), ('"%s" {in} {out}' % bat, b"skriptfil"), ("   ", b"-DwgConverter: programmet")):
                out = subprocess.run(ps + ["-Port", str(free_port()), "-DwgConverter", command], capture_output=True, timeout=60)
                assert out.returncode == 1 and want in out.stdout, (command, out.returncode, out.stdout)
        plain, info = serve()
        assert info["convert"] is False, info
        status, out = call_at(plain, "POST", "/convert", {"bytes": b64(dwg)})
        assert status == 403 and "-DwgConverter" in out["error"], (status, out)
        bridge, info = serve("-DwgConverter", '"%s" -I -c "%s" {in} "{outfolder}/med blank.DXF" "två ord" {infolder}' % (sys.executable, script))
        assert info["convert"] is True and sys.executable not in json.dumps(info), info
        status, out = call_at(bridge, "POST", "/convert", {"bytes": b64(dwg), "name": "..\\..\\x.dwg", "command": "calc", "path": "C:/"})
        got = base64.b64decode(out.get("bytes") or "")
        assert status == 200 and out["code"] == 0 and out["size"] == len(got), (status, out)
        assert got.startswith(b"0AC1032" + dwg[-4:] + "två ord|".encode()) and got.endswith(b"in") and b"dataspatium-dwg-" in got, got
        assert left() == before, "the folder is removed"
        for body, want in (({"bytes": "inte base64!"}, "Filen"), ({"bytes": b64(b"0\nSECTION")}, "ingen DWG"), ({}, "ingen DWG"), ({"bytes": 7}, "ingen DWG")):
            status, out = call_at(bridge, "POST", "/convert", body)
            assert status == 400 and want in out["error"], (body, status, out)
        request = urllib.request.Request(bridge + "/convert", data=b"{}", method="POST", headers={"Authorization": "Bearer nej"})
        try:
            urllib.request.urlopen(request, timeout=40).close()
            raise AssertionError("taken without the token")
        except urllib.error.HTTPError as err:
            assert err.code == 401, err
        # Only the length is told, never the bytes: the answer comes before the body is read.
        with socket.create_connection(("127.0.0.1", int(bridge.rsplit(":", 1)[1])), timeout=40) as s:
            s.sendall(("POST /convert HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer %s\r\nContent-Length: %d\r\n\r\n" % (TOKEN, 10 ** 9)).encode())
            assert b" 413 " in s.recv(200).split(b"\r\n")[0]
        nothing, _ = serve("-DwgConverter", '"%s" -I -c "import sys; sys.exit(4 if len(sys.argv) == 3 else 5)"' % sys.executable)
        status, out = call_at(nothing, "POST", "/convert", {"bytes": b64(dwg)})
        assert status == 422 and "slutkod 4" in out["error"], (status, out)
        assert left() == before, "the folders are removed"
    finally:
        for port, proc in procs:
            try:
                call_at("http://127.0.0.1:%d" % port, "POST", "/stop", {})
            except Exception:  # noqa: BLE001 - already gone
                pass
            proc.wait(timeout=20)
    print("check_bridge convert-ps: ok")


def check_edits_live():
    """The started bridge's edits, with this Python in place of FreeCAD, Blender and QGIS: it starts, finds nothing to run and
    ends; the check then saves the file as the program would, and fetches and closes it."""
    status, info = call("GET", "/")
    assert info.get("edit") == {"freecad": True, "bonsai": True, "qgis": True}, info
    status, out = call("POST", "/edit", {"app": "FreeCAD", "name": "Hus", "bytes": b64(IFC)})
    assert status == 400 and "freecad, bonsai eller qgis" in out["error"], ("the app's names exactly", status, out)
    status, out = call("POST", "/edit", {"app": "qgis", "name": "Hus", "bytes": b64(IFC)})
    assert status == 400 and "GeoPackage" in out["error"], ("QGIS gets a GeoPackage only", status, out)
    seen = 0
    for app in ("freecad", "bonsai", "qgis"):
        data = GPKG if app == "qgis" else IFC
        ext = ".gpkg" if app == "qgis" else ".ifc"
        status, st = call("POST", "/edit", {"app": app, "name": "Hus <%s>" % app, "bytes": b64(data), "styles": [{"layer": "yta", "qml": "<qgis/>"}] if app == "qgis" else None})
        assert status == 201 and st["state"] == "open" and st["name"] == "Hus _%s_%s" % (app, ext) and os.path.isfile(st["path"]), (status, st)
        if app == "qgis":
            folder = os.path.dirname(st["path"])
            assert os.path.isfile(os.path.join(folder, "oppna-qgis.py")) and os.path.isfile(os.path.join(folder, "stil-1.qml")), os.listdir(folder)
        for _ in range(150):
            _, st = call("GET", "/edit/" + st["id"])
            if st["state"] == "closed":
                break
            time.sleep(0.1)
        assert st["state"] == "closed" and st["closedBy"] == "program" and st["saves"] == 0, st
        one = data + app.encode() if app == "qgis" else IFC.replace(b"'Hus'", ("'Hus %s'" % app).encode())
        saved(st["path"], one)
        _, st = call("GET", "/edit/" + st["id"])
        assert st["saves"] == 1 and st["size"] == len(one), st
        status, out = call("GET", "/edit/%s/file" % st["id"])
        assert status == 200 and base64.b64decode(out["bytes"]) == one and out["saves"] == 1, out
        status, out = call("POST", "/edit/%s/close" % st["id"], {})
        assert status == 200 and out["removed"] is True and not os.path.exists(st["path"]), out
        seen += 1
    return seen


def call(method, path, body=None, timeout=40):
    return call_at(BRIDGE, method, path, body, timeout)


def folder_contract(base, bare, root, outside, flag):
    """The calls and refusals of the bridge's folder, the same for both bridges: `base` serves the folder `root` (1 MB at most),
    `bare` is a bridge without it, `outside` a file beside the folder that must never be read or changed."""
    status, data = call_at(bare, "POST", "/folder/list", {})
    assert status == 403 and flag in data["error"], (status, data)
    status, info = call_at(base, "GET", "/")
    assert status == 200 and info["folder"]["name"] == "Mina data" and info["folder"]["trash"] == "Papperskorg" and info["folder"]["maxMb"] == 1, info
    assert str(pathlib.Path(root).parent) not in json.dumps(info, ensure_ascii=False).replace("\\\\", "\\"), "the page is not told where the folder lies"
    name = "Prov (1)__ds_abc.sqlite"
    status, data = call_at(base, "POST", "/folder/write", {"name": name, "bytes": b64(b"SQLite format 3\x00prov")})
    assert status == 200 and data["size"] == 20, (status, data)
    status, data = call_at(base, "POST", "/folder/write", {"name": name, "bytes": b64(b"SQLite format 3\x00prov igen")})
    assert status == 200 and data["size"] == 25, (status, data)
    assert not [f for f in os.listdir(root) if f.startswith(".")], "no temporary file left"
    status, data = call_at(base, "POST", "/folder/list", {})
    assert [(f["name"], f["size"]) for f in data["files"]] == [(name, 25)] and abs(data["files"][0]["mtime"] - time.time() * 1000) < 60000, data
    status, data = call_at(base, "POST", "/folder/read", {"name": name})
    assert status == 200 and base64.b64decode(data["bytes"]).endswith(b"prov igen"), data
    # Never a path: a traversal, a subfolder, an absolute path, a share, a stream, a hidden name, a device, a name Windows would
    # change and the trash itself are refused, in every call.
    bad_names = ("../hemligt.txt", "..\\hemligt.txt", "a/b.sqlite", "a\\b.sqlite", outside, "C:hemligt.txt", "\\\\localhost\\C$\\hemligt.txt", "//localhost/c$/hemligt.txt",
                 "\\\\?\\" + outside, "\\\\.\\NUL", name + ":dold", ".dold", "Papperskorg", "papperskorg", "Papperskorg.", "Papperskorg ", ".", "..", "", " ", name + ".", name + " ", name + "\n", name + "\x00",
                 "CON", "nul", "NUL.sqlite", "com1.txt", "LPT9", "COM\u00b9.x", "aux .txt", "PAPPER~1", "a" * 161)
    for bad in bad_names:
        for action, body in (("read", {}), ("read", {"trash": True}), ("write", {"bytes": b64(b"x")}), ("trash", {}), ("restore", {}), ("purge", {})):
            status, data = call_at(base, "POST", "/folder/" + action, dict(body, name=bad))
            assert status == 400, (action, bad, status, data)
    with open(outside, "rb") as fh:
        assert fh.read() == b"utanfor", "the file outside is untouched"
    assert os.listdir(root) == [name], os.listdir(root)
    # Only POST and only the calls there are; what is not base64 and what is over the limit (1 MB here).
    assert call_at(base, "GET", "/folder/list")[0] == 404 and call_at(base, "POST", "/folder/delete", {"name": name})[0] == 404
    assert call_at(base, "POST", "/folder/write", {"name": "fel.sqlite", "bytes": "inte base64!"})[0] >= 400 and not os.path.exists(os.path.join(root, "fel.sqlite"))
    status, data = call_at(base, "POST", "/folder/write", {"name": "stor.sqlite", "bytes": b64(b"x" * (1024 * 1024 + 1))})
    assert status == 413 and not os.path.exists(os.path.join(root, "stor.sqlite")), (status, data)
    # The trash: purge refuses what is not in it; trash, list it there, restore, trash again and purge.
    status, data = call_at(base, "POST", "/folder/purge", {"name": name})
    assert status == 404 and os.path.isfile(os.path.join(root, name)), (status, data)
    status, data = call_at(base, "POST", "/folder/trash", {"name": name})
    assert status == 200 and os.path.isfile(os.path.join(root, "Papperskorg", name)) and not os.path.exists(os.path.join(root, name)), data
    status, data = call_at(base, "POST", "/folder/list", {"trash": True})
    assert [f["name"] for f in data["files"]] == [name], data
    status, data = call_at(base, "POST", "/folder/restore", {"name": name})
    assert status == 200 and os.path.isfile(os.path.join(root, name)), data
    call_at(base, "POST", "/folder/trash", {"name": name})
    status, data = call_at(base, "POST", "/folder/purge", {"name": name})
    assert status == 200 and not os.path.exists(os.path.join(root, "Papperskorg", name)), data
    # Links: one to the file outside is neither listed, read nor written through, and a trash that leads out is not used.
    links = 0
    try:
        os.symlink(outside, os.path.join(root, "lank.txt"))
        links += 1
    except OSError:
        pass  # Windows without the right to make symbolic links; the junction below needs none.
    if links:
        for action, body in (("read", {}), ("write", {"bytes": b64(b"x")}), ("trash", {})):
            status, data = call_at(base, "POST", "/folder/" + action, dict(body, name="lank.txt"))
            assert status == 400, (action, status, data)
        status, data = call_at(base, "POST", "/folder/list", {})
        assert data["files"] == [], data
        os.remove(os.path.join(root, "lank.txt"))
    elsewhere = os.path.join(os.path.dirname(root), "annanstans")
    os.makedirs(elsewhere)
    with open(os.path.join(elsewhere, "gammal.sqlite"), "wb") as fh:
        fh.write(b"kvar")
    bin_ = os.path.join(root, "Papperskorg")
    os.rmdir(bin_)
    if os.name == "nt":
        subprocess.run(["cmd", "/c", "mklink", "/J", bin_, elsewhere], check=True, stdout=subprocess.DEVNULL)
    else:
        os.symlink(elsewhere, bin_)
    try:
        call_at(base, "POST", "/folder/write", {"name": name, "bytes": b64(b"x")})
        for action, body in (("list", {"trash": True}), ("trash", {"name": name}), ("read", {"name": "gammal.sqlite", "trash": True}), ("restore", {"name": "gammal.sqlite"}), ("purge", {"name": "gammal.sqlite"})):
            status, data = call_at(base, "POST", "/folder/" + action, body)
            assert status in (400, 500) and "länk" in data["error"], (action, status, data)
        assert os.listdir(elsewhere) == ["gammal.sqlite"] and os.path.isfile(os.path.join(root, name)), "nothing went through the link"
    finally:
        os.rmdir(bin_) if os.name == "nt" else os.remove(bin_)
    # The token (as written, not in other case) and the origin are required as for every call.
    for headers, want in (({}, 401), ({"Authorization": "Bearer " + TOKEN.upper()}, 401), ({"Authorization": "Bearer " + TOKEN, "Origin": "https://elak.example"}, 403)):
        req = urllib.request.Request(base + "/folder/list", data=b"{}", method="POST", headers=dict(headers, **{"Content-Type": "application/json"}))
        try:
            urllib.request.urlopen(req, timeout=10)
            raise AssertionError("answered without the token or from another origin")
        except urllib.error.HTTPError as err:
            assert err.code == want, (headers, err.code)
    return links


def folder_tree(tree):
    root = os.path.join(tree, "Mina data")
    os.makedirs(root)
    outside = os.path.join(tree, "hemligt.txt")
    with open(outside, "wb") as fh:
        fh.write(b"utanfor")
    return root, outside


def check_folder():
    """The Python bridge's folder for the app's datasets (--folder) in this process, through its HTTP handler."""
    spec = importlib.util.spec_from_file_location("db_bridge_folder_under_check", str(ROOT / "tools/db_bridge.py"))
    bridge_mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bridge_mod)
    with tempfile.TemporaryDirectory() as tree:
        root, outside = folder_tree(os.path.realpath(tree))
        servers = []

        def serve(**kw):
            args = argparse.Namespace(allow_write=False, max_rows=1000, allow_host=None, max_fetch_mb=50, allow_commands=False, allow_edit=False, freecad="", blender="", qgis="", folder="", max_folder_mb=1)
            for k, v in kw.items():
                setattr(args, k, v)
            bridge = bridge_mod.Bridge(args)
            server = ThreadingHTTPServer(("127.0.0.1", 0), bridge_mod.make_handler(bridge, TOKEN, {"null"}, [None]))
            threading.Thread(target=server.serve_forever, daemon=True).start()
            servers.append(server)
            return "http://127.0.0.1:%d" % server.server_address[1]

        # What --folder refuses at the start: a folder that is not there, a file, and on Windows any address of a network or a device.
        network = ("\\\\localhost\\C$", "//localhost/C$", "\\\\?\\" + root, "\\\\.\\" + root) if os.name == "nt" else ()
        for wrong in (os.path.join(tree, "finns inte"), outside) + network:
            try:
                bridge_mod.Folder(wrong, 1)
            except SystemExit as err:
                assert "--folder" in str(err), (wrong, err)
            else:
                raise AssertionError("--folder took " + wrong)
        try:
            links = folder_contract(serve(folder=root), serve(), root, outside, "--folder")
        finally:
            for server in servers:
                server.shutdown()
                server.server_close()
    print("check_bridge folder: ok (symbolic links %s)" % ("tried" if links else "not allowed here"))


def check_folder_ps():
    """The same against the PowerShell bridge started with -Folder, and what -Folder refuses at the start."""
    ps = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "tools/db-bridge.ps1"), "-Token", TOKEN]
    procs = []
    with tempfile.TemporaryDirectory() as tree:
        root, outside = folder_tree(os.path.realpath(tree))

        def serve(*extra):
            port = free_port()
            procs.append((port, subprocess.Popen(ps + ["-Port", str(port), *extra], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)))
            for _ in range(150):
                try:
                    call_at("http://127.0.0.1:%d" % port, "GET", "/")
                    return "http://127.0.0.1:%d" % port
                except Exception:  # noqa: BLE001 - not up yet
                    time.sleep(0.2)
            raise AssertionError("the bridge did not start")

        try:
            for wrong in (os.path.join(tree, "finns inte"), outside, "\\\\localhost\\C$", "\\\\?\\" + root, "HKCU:\\Software"):
                out = subprocess.run(ps + ["-Port", str(free_port()), "-Folder", wrong], capture_output=True, timeout=60)
                assert out.returncode == 1 and b"-Folder" in out.stdout, (wrong, out.returncode, out.stdout)
            links = folder_contract(serve("-Folder", root, "-MaxFolderMb", "1"), serve(), root, outside, "-Folder")
        finally:
            for port, proc in procs:
                try:
                    call_at("http://127.0.0.1:%d" % port, "POST", "/stop", {})
                except Exception:  # noqa: BLE001 - already gone
                    pass
                proc.wait(timeout=20)
    print("check_bridge folder-ps: ok (symbolic links %s)" % ("tried" if links else "not allowed here"))


def check_pictures():
    """tools/dataspatium.py run (P-3039): a picture is written with --out, never over a file, and is never printed as base64."""
    spec = importlib.util.spec_from_file_location("dataspatium_cli", ROOT / "tools/dataspatium.py")
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    png = b"\x89PNG\r\n\x1a\n" + bytes(range(256)) * 40
    text = b64(png)
    drawn = {"files": ["Huset plan.png"], "shows": "Plan 1", "count": 1, "image": {"mime_type": "image/png", "base64": text, "width": 1024, "height": 768}}
    given = {}

    def run(answer, *args):
        cli.Client.run = lambda self, name, a, timeout=None: given.update(name=name, args=a) or json.loads(json.dumps(answer))
        said = io.StringIO()
        with contextlib.redirect_stdout(said):
            try:
                code = cli.main(["--token", "x", "run", *args])
            except SystemExit as stop:
                return stop.code, None, said.getvalue()
        assert text not in said.getvalue(), "a picture as text"
        return code, json.loads(said.getvalue()), said.getvalue()

    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "plan.png")
        code, out, _ = run({"ok": True, "result": drawn}, "render_section")
        assert code == 0 and out["result"]["image"]["width"] == 1024 and "base64" not in out["result"]["image"] and '"Huset plan.png"' in out["result"]["image"]["fetch"] and "--out" in out["result"]["image"]["fetch"], out
        for name in ("render_section", "render_view", "render_sheet", "render_page", "render_map", "render_chart"):
            code, out, _ = run({"ok": True, "result": drawn}, name, "--out", path)
            assert code == 0 and out["result"]["image"]["saved"] == os.path.abspath(path) and pathlib.Path(path).read_bytes() == png, (name, out)
            code, out, _ = run({"ok": True, "result": drawn}, name, "--out", path)
            assert "exists already" in str(code), code
            os.remove(path)
        # A person who said no, and what is no picture: nothing is written, and the answer says so.
        for image in (None, dict(drawn["image"], base64="inget"), dict(drawn["image"], mime_type="text/html")):
            code, out, _ = run({"ok": True, "result": dict(drawn, image=image)}, "render_section", "--out", path)
            assert code == 1 and out["ok"] is False and "fetch_file" in out["error"] and not os.path.exists(path), out
        code, _, _ = run({"ok": True, "result": {}}, "list_datasets", "--out", path)
        assert "--out to fetch_file and the commands that draw a picture" in str(code), code
        # The steps of a plan, and a picture that fetch_file hands out.
        code, out, _ = run({"ok": True, "result": {"ok": True, "steps": [{"result": drawn}], "files": [], "stopped": None}}, "run_plan")
        assert code == 0 and out["result"]["steps"][0]["result"]["image"]["height"] == 768, out
        handed = {"name": "Huset plan.png", "type": "image/png", "size": len(png), "encoding": "base64", "content": text}
        code, out, _ = run({"ok": True, "result": handed}, "fetch_file")
        assert code == 0 and "content" not in out["result"] and "--out" in out["result"]["fetch"], out
        code, out, _ = run({"ok": True, "result": handed}, "fetch_file", "--out", path)
        assert code == 0 and pathlib.Path(path).read_bytes() == png and out["result"]["saved"] == os.path.abspath(path), out
    print("check_bridge pictures: ok")
    return 0


def check_chat(kind):
    """--chat: the link's code gives the token once and never from a strange page; /mcp has a key of its own that opens nothing else,
    refuses a page and a strange host, and hands the app's commands to a program that waits for the person."""
    port = free_port()
    root = "http://127.0.0.1:%d" % port
    cmd = (["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "tools/db-bridge.ps1"), "-Port", str(port), "-Chat", "-NoBrowser", "-McpWait", "3", "-App", "https://app.example/x/"] if kind == "ps"
           else [sys.executable, "-I", str(ROOT / "tools/db_bridge.py"), "--port", str(port), "--chat", "--no-browser", "--mcp-wait", "3", "--app", "https://app.example/x/"])
    proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    lines = []
    threading.Thread(target=lambda: [lines.append(x.decode("utf-8", "replace").strip()) for x in proc.stdout], daemon=True).start()

    def send(method, path, body=None, key="", raw=None, **headers):
        """(status, answer, headers), with the headers given: Host and Origin too."""
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
        data = raw if raw is not None else (json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None)
        h = {k.replace("_", "-"): v for k, v in headers.items()}
        if key:
            h["Authorization"] = "Bearer " + key
        if data is not None:
            h["Content-Type"] = "application/json"
        c.request(method, path, body=data, headers=h)
        res = c.getresponse()
        text = res.read().decode("utf-8")
        got = dict((k.lower(), v) for k, v in res.getheaders())
        c.close()
        return res.status, json.loads(text) if text.strip().startswith(("{", "[")) else None, got

    def rpc(mid, method, params=None, **kw):
        return send("POST", "/mcp", dict({"jsonrpc": "2.0", "method": method}, **({"id": mid} if mid is not None else {}), **({"params": params} if params is not None else {})), **kw)

    token = ""
    try:
        for _ in range(200):
            link = next((x for x in lines if "#/hantera/bryggan?" in x), "")
            if link:
                break
            time.sleep(0.1)
        m = re.match(r"^https://app\.example/x/#/hantera/bryggan\?port=(\d+)&kod=([\w-]{24,})$", link)
        assert m and m[1] == str(port), lines
        code = m[2]
        # A page the bridge does not know, a name that only looks like this computer and another host get nothing, and leave the code.
        for headers in ({"Origin": "https://evil.example"}, {"Origin": "http://localhost.evil.example"}, {"Origin": "http://127.0.0.1.evil.example"}, {"Host": "evil.example"}, {"Host": "127.0.0.1.evil.example"}):
            status, out, _ = send("POST", "/pair", {"code": code}, **headers)
            assert status in (400, 403) and "token" not in (out or {}), (headers, status, out)
        assert send("POST", "/pair", {"code": "fel"})[0] == 403 and send("POST", "/pair", raw=b"x" * 5000)[0] == 413 and send("GET", "/pair")[0] in (401, 405)
        status, out, headers = send("POST", "/pair", {"code": code}, Origin="null")
        assert status == 200 and headers["access-control-allow-origin"] == "null", (status, out)
        token = out["token"]
        status, out, _ = send("POST", "/pair", {"code": code}, Origin="null")
        assert status == 403 and "token" not in out, "the code gives the token once"
        status, out, _ = send("GET", "/log", key=token)
        assert status == 200 and code not in json.dumps(out) and token not in json.dumps(out), out
        status, chat, _ = send("GET", "/chat", key=token, Origin="null")
        assert status == 200 and chat["url"] == root + "/mcp" and chat["clients"] == [] and chat["key"] != token, chat
        key = chat["key"]
        assert not any(x.startswith("-") for x in (token, code, key)), "a secret can stand after an option"
        # The key opens /mcp and nothing else; the token does not open /mcp, and no page does, whatever it holds.
        for path in ("/", "/chat", "/log", "/commands/catalog", "/commands/next", "/sources"):
            assert send("GET", path, key=key)[0] == 401, path
        hello = {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "prov\u0007klient", "version": "1"}}
        for wrong in ("", token, key[:-1]):
            status, out, headers = rpc(1, "initialize", hello, key=wrong)
            assert status == 401 and headers.get("www-authenticate") == "Bearer", (status, out)
        for headers in ({"Origin": "null"}, {"Origin": "http://localhost:3000"}, {"Origin": "https://marwiss.github.io"}, {"Origin": "https://evil.example"}, {"Host": "evil.example:%d" % port}):
            assert rpc(1, "initialize", hello, key=key, **headers)[0] in (400, 403), headers
        assert send("GET", "/mcp", key=key)[0] == 405
        status, out, headers = rpc(1, "initialize", hello, key=key)
        sid = headers.get("mcp-session-id")
        assert status == 200 and sid and out["result"]["protocolVersion"] == "2025-06-18" and out["result"]["serverInfo"]["name"] == "dataspatium", out
        mine = {"key": key, "Mcp_Session_Id": sid}
        assert rpc(None, "notifications/initialized", **mine)[0] == 202
        assert rpc(2, "ping", **mine)[1]["result"] == {} and rpc(3, "nope", **mine)[1]["error"]["code"] == -32601
        assert rpc(4, "tools/list", key=key)[0] == 400 and rpc(4, "tools/list", key=key, Mcp_Session_Id="gammal")[0] == 404, "a session of its own"
        assert send("GET", "/chat", key=token)[1]["clients"] == ["provklient"], "the app sees who has connected"
        # No app that steers: the call says so.
        out = rpc(5, "tools/call", {"name": "list_datasets", "arguments": {}}, **mine)[1]["result"]
        assert out["isError"] is True and "Styrning" in out["content"][0]["text"], out
        deep = {"type": "object", "properties": {"steps": {"type": "array", "items": {"type": "object", "properties": {"params": {"type": "object", "properties": {"point": {"type": "array", "items": {"type": "number", "minimum": 0}}}}}}}}, "required": ["steps"]}
        catalog = [{"name": "list_datasets", "writes": False, "description": "The datasets.", "parameters": {"type": "object", "properties": {}, "required": []}}, {"name": "run_plan", "writes": True, "description": "Runs a plan.", "parameters": deep}]
        assert send("POST", "/commands/catalog", {"commands": catalog}, key=token)[0] == 200
        tools = rpc(6, "tools/list", **mine)[1]["result"]["tools"]
        assert [x["name"] for x in tools] == ["list_datasets", "run_plan", "read_run", "stop_run"] and tools[1]["inputSchema"] == deep and tools[1]["annotations"]["readOnlyHint"] is False, tools
        assert "approves" in tools[1]["description"] and "approves" not in tools[0]["description"]
        # The program waits while the app answers: the app is told who asks, and other requests are answered meanwhile.
        got = {}
        args = {"steps": [{"params": {"point": [1, 2.5]}}], "text": "Åäö \u2013 \"x\""}

        def ask(slot, name, arguments):
            got[slot] = rpc(slot, "tools/call", {"name": name, "arguments": arguments}, **mine)

        def picked():
            for _ in range(100):
                nxt = send("GET", "/commands/next?wait=1", key=token)[1]
                if nxt.get("id"):
                    return nxt
                time.sleep(0.05)
            raise AssertionError("nothing in the queue")
        a = threading.Thread(target=ask, args=(7, "list_datasets", args))
        a.start()
        nxt = picked()
        assert nxt["name"] == "list_datasets" and nxt["args"] == args and {k: nxt["client"][k] for k in ("name", "version")} == {"name": "provklient", "version": "1"} and re.fullmatch(r"[0-9a-f]{16}", nxt["client"]["session"]) and nxt["client"]["session"] not in sid and nxt["clients"] == ["provklient"], nxt
        assert rpc(8, "ping", **mine)[0] == 200, "another request is answered while the call waits"
        assert send("POST", "/commands/%s/result" % nxt["id"], {"ok": True, "result": {"datasets": [{"id": "d1", "name": "Blå <b>"}]}}, key=token)[0] == 200
        a.join(20)
        res = got[7][1]["result"]
        assert res["isError"] is False and json.loads(res["content"][0]["text"]) == {"datasets": [{"id": "d1", "name": "Blå <b>"}]}, res
        # What the person refuses comes back as an error, and what the program takes back is stopped in the app.
        a = threading.Thread(target=ask, args=(9, "run_plan", {}))
        a.start()
        nxt = picked()
        send("POST", "/commands/%s/result" % nxt["id"], {"ok": False, "error": "Nej"}, key=token)
        a.join(20)
        assert got[9][1]["result"]["isError"] is True and "Nej" in got[9][1]["result"]["content"][0]["text"], got[9]
        a = threading.Thread(target=ask, args=(10, "run_plan", {}))
        a.start()
        nxt = picked()
        assert rpc(None, "notifications/cancelled", {"requestId": 10}, **mine)[0] == 202
        assert send("GET", "/commands/" + nxt["id"], key=token)[1]["state"] == "cancelling"
        send("POST", "/commands/%s/result" % nxt["id"], {"ok": False, "error": "Avbrutet"}, key=token)
        a.join(20)
        # Pictures and long runs, over /mcp and through tools/dataspatium.py mcp at the same bridge.
        spec = importlib.util.spec_from_file_location("mcp_runs", ROOT / "tools/mcp_runs.py")
        runs = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(runs)
        ids = itertools.count(100)

        class Http:
            def start(self, name, arguments, who=mine):
                box = {}
                one = threading.Thread(target=lambda: box.update(out=rpc(next(ids), "tools/call", {"name": name, "arguments": arguments}, **who)[1]["result"]), daemon=True)
                one.start()

                def wait():
                    one.join(30)
                    return box["out"]
                return wait

            def tool(self, name, arguments):
                return self.start(name, arguments)()

            def picked(self):
                return picked()

            def post(self, cid, body):
                assert send("POST", "/commands/%s/result" % cid, body, key=token)[0] == 200

            def state(self, cid):
                return send("GET", "/commands/" + cid, key=token)[1]["state"]

        class Stdio(Http):
            def __init__(self):
                self.proc = subprocess.Popen([sys.executable, "-I", str(ROOT / "tools/dataspatium.py"), "--bridge", root, "--token", token, "mcp", "--wait", "3"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
                self.got, self.come = {}, threading.Condition()
                threading.Thread(target=self.read, daemon=True).start()

            def read(self):
                for line in self.proc.stdout:
                    with self.come:
                        msg = json.loads(line)
                        self.got[msg["id"]] = msg
                        self.come.notify_all()

            def start(self, name, arguments):
                mid = next(ids)
                self.proc.stdin.write((json.dumps({"jsonrpc": "2.0", "id": mid, "method": "tools/call", "params": {"name": name, "arguments": arguments}}) + "\n").encode())
                self.proc.stdin.flush()

                def wait():
                    with self.come:
                        assert self.come.wait_for(lambda: mid in self.got, 30), "no answer"
                        return self.got[mid]["result"]
                return wait

        run = runs.check(Http())
        out = Http().start("read_run", {"run": run}, who=dict(mine, Mcp_Session_Id=rpc(90, "initialize", hello, key=key)[2]["mcp-session-id"]))()
        assert out["isError"] is True and "no run" in out["content"][0]["text"], "another connection does not reach the run"
        other = Stdio()
        try:
            run = runs.check(other)
            assert "no run" in Http().tool("read_run", {"run": run})["content"][0]["text"]
            # The program ends: what it started and nobody can read any more is stopped.
            run = runs.text_of(other.tool("run_plan", {}))["run"]
        finally:
            other.proc.stdin.close()
            assert other.proc.wait(timeout=20) == 0
        assert Http().state(run) == "cancelled"
        run = runs.text_of(Http().tool("run_plan", {}))["run"]
        assert send("DELETE", "/mcp", key=key, Mcp_Session_Id=sid)[0] == 200 and Http().state(run) == "cancelled" and rpc(11, "ping", **mine)[0] == 404
        assert send("GET", "/chat", key=token)[1]["clients"] == ["provklient"], "the other connection is still there"
        assert not [x for x in lines if key in x], "the window never shows the key"
    finally:
        try:
            send("POST", "/stop", {}, key=token)
            proc.wait(timeout=10)
        except Exception:  # noqa: BLE001 - never started, or gone
            proc.kill()
            proc.wait(timeout=10)
    print("check_bridge chat (%s): ok" % kind)
    return 0


def check_start():
    """The start file of this system, as a person starts it, and the extension: the computer's own browser gets the link with its code,
    to an app on the web and to one in a folder. The page is a stand-in that says what stands after # in its address."""
    hits = queue.Queue()

    class Page(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path.startswith("/hit?"):
                hits.put(urllib.parse.unquote(self.path[5:]))
            data = page.encode() if self.path == "/app/" else b""
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *a):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Page)
    here = "http://127.0.0.1:%d" % server.server_address[1]
    page = "<!DOCTYPE html><title>x</title><script>new Image().src = '%s/hit?' + encodeURIComponent(location.hash);</script>" % here
    threading.Thread(target=server.serve_forever, daemon=True).start()
    folder = pathlib.Path(tempfile.mkdtemp())
    local = folder / "in dex.html"
    local.write_text(page, encoding="utf-8")
    failed = 0
    for what, app in (("web", here + "/app/"), ("folder", local.as_uri())):
        if os.name == "nt":
            ways = [("start-bridge.cmd", ["cmd", "/c", str(ROOT / "tools/start-bridge.cmd"), "-App", app], {})]
        else:
            ways = [(n, [str(ROOT / "tools" / n), "--app", app], {}) for n in ("start-bridge.sh", "start-bridge.command")]
        ways.append(("extension", ["node", str(ROOT / "extension/server.js")], {"DATASPATIUM_APP": app}))
        for name, cmd, env in ways:
            proc = subprocess.Popen(cmd, env=dict(os.environ, **env), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            lines = []
            threading.Thread(target=lambda out=proc.stdout, to=lines: [to.append(x.decode("utf-8", "replace").rstrip()) for x in out], daemon=True).start()
            if name == "extension":
                proc.stdin.write((json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "open_app", "arguments": {}}}) + "\n").encode())
                proc.stdin.flush()
            t0 = time.time()
            token = ""
            try:
                got = hits.get(timeout=90)
                m = re.match(r"^#/hantera/bryggan\?port=(\d+)&kod=([\w-]{24,})$", got)
                assert m, "the browser got " + repr(got)
                body = json.dumps({"code": m[2]}).encode()
                origin = "null" if what == "folder" else here
                req = urllib.request.Request("http://127.0.0.1:%s/pair" % m[1], data=body, headers={"Origin": origin, "Content-Type": "application/json"})
                token = json.loads(urllib.request.urlopen(req, timeout=10).read())["token"]
                port = m[1]
                print("  ok   %s, %s: the browser came with the code after %.0f s" % (name, what, time.time() - t0))
            except Exception as err:  # noqa: BLE001 - told, and the next one tried
                failed += 1
                print("  FAIL %s, %s: %s %s" % (name, what, type(err).__name__, err))
                print("       " + " / ".join(re.sub(r"kod=.*|Token: .*", "...", x) for x in lines)[:900])
            if token and name != "extension":
                urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:%s/stop" % port, data=b"{}", headers={"Authorization": "Bearer " + token}), timeout=10)
            try:
                proc.stdin.close()
                proc.wait(timeout=15)
            except (OSError, subprocess.TimeoutExpired):
                proc.kill()
    left = [x.name for x in folder.iterdir() if x != local]
    if left:
        failed += 1
        print("  FAIL left in the app's folder: %s" % left)
    shutil.rmtree(folder, ignore_errors=True)
    print("check_bridge start: %s" % ("%d failed" % failed if failed else "ok"))
    return 1 if failed else 0


def main():
    if KIND == "start":
        return check_start()
    if KIND == "pictures":
        return check_pictures()
    if KIND in ("chat", "chat-ps"):
        check_pictures()
        return check_chat("ps" if KIND == "chat-ps" else "py")
    if KIND == "drivers":
        return check_drivers() or check_odbc()
    if KIND == "edits":
        return check_edits()
    if KIND == "reach":
        return check_reach()
    if KIND == "convert":
        return check_convert()
    if KIND == "folder":
        return check_folder()
    if KIND == "folder-ps":
        return check_folder_ps()
    if KIND == "convert-ps":
        return check_convert_ps()
    if KIND == "py":
        check_drivers()
        check_odbc()
        check_reach()
        check_edits()
        check_convert()
        check_folder()
        check_pictures()
        check_chat("py")
    env = dict(os.environ, DATASPATIUM_BRIDGE=BRIDGE, DATASPATIUM_TOKEN=TOKEN, PYTHONIOENCODING="utf-8")
    ps = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "tools/db-bridge.ps1"), "-Token", TOKEN]
    if KIND == "ps":
        check_folder_ps()
        check_convert_ps()
        check_chat("ps")
        # Without -AllowEdit the PowerShell bridge refuses /edit, as the Python bridge does in check_edits.
        bare = free_port()
        plain = subprocess.Popen(ps + ["-Port", str(bare), "-AllowHosts", "198.18.0.1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(150):
                try:
                    status, out = call_at("http://127.0.0.1:%d" % bare, "POST", "/edit", {"app": "freecad", "name": "Hus", "bytes": b64(IFC)})
                    break
                except Exception:  # noqa: BLE001 - not up yet
                    time.sleep(0.2)
            assert status == 403 and "-AllowEdit" in out["error"], (status, out)
            # A path is read as a path only: it can name no other provider of the connection. The same for a network of tests, which is no host on the internet.
            for kind in ("access", "excel"):
                status, out = call_at("http://127.0.0.1:%d" % bare, "POST", "/tables", {"source": {"kind": kind, "path": "C:\\finns-inte.accdb;Provider=Finns.Inte.1"}})
                assert status == 500 and "'Finns.Inte.1'" not in out["error"], (status, out)
            status, out = call_at("http://127.0.0.1:%d" % bare, "POST", "/fetch", {"url": "https://198.18.0.1/"})
            assert status == 403, (status, out)
            _, info = call_at("http://127.0.0.1:%d" % bare, "GET", "/")
            assert info["edit"] is False and info["version"] == "2.17.0", info
        finally:
            try:
                call_at("http://127.0.0.1:%d" % bare, "POST", "/stop", {})
            except Exception:  # noqa: BLE001 - already gone
                pass
            plain.wait(timeout=10)
    # This Python stands in for FreeCAD, Blender and QGIS: it starts, finds nothing to run and ends.
    cmd = (ps + ["-Port", str(PORT), "-AllowCommands", "-AllowEdit", "-FreeCAD", sys.executable, "-Blender", sys.executable, "-QGIS", sys.executable] if KIND == "ps"
           else [sys.executable, "-I", str(ROOT / "tools/db_bridge.py"), "--port", str(PORT), "--token", TOKEN, "--allow-commands", "--allow-edit", "--freecad", sys.executable, "--blender", sys.executable, "--qgis", sys.executable])
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
    seen = []
    try:
        info = None
        for _ in range(150):
            try:
                _, info = call("GET", "/")
                break
            except Exception:  # noqa: BLE001 - not up yet
                time.sleep(0.2)
        assert info and info["commands"] is True, info
        # The started bridge describes a driver for each kind of the app's form, and an attempt that fails (no driver, or nothing
        # listening on the port) is answered without the password.
        assert {"mysql", "mariadb", "postgres"} <= set(info.get("drivers") or {}), info
        for kind in ("mysql", "postgres"):
            status, out = call("POST", "/tables", {"source": {"kind": kind, "host": "127.0.0.1", "port": 9, "user": "u", "password": SECRET}})
            assert status == 500 and out.get("error") and SECRET not in json.dumps(out), (kind, status, out)
        # MongoDB: the PowerShell bridge says it needs the Python bridge; the Python bridge without PyMongo says how to install it.
        mongo = (info.get("drivers") or {}).get("mongodb") or {}
        assert mongo.get("name") == "PyMongo" and mongo.get("package") == "pymongo" and (KIND != "ps" or mongo.get("needs") == "python"), info.get("drivers")
        if KIND == "ps" or not mongo.get("ok"):
            status, out = call("POST", "/tables", {"source": {"kind": "mongodb", "uri": "mongodb://u:%s@127.0.0.1:9/x" % SECRET}})
            want = "Python-bryggan" if KIND == "ps" else "pip install pymongo"
            assert status == 500 and want in out.get("error", "") and SECRET not in json.dumps(out), (status, out)
        # Nobody is connected: a command is refused with the reason.
        status, out = call("POST", "/commands", {"name": "list_datasets", "args": {}})
        assert status == 409 and "Styrning" in out["error"], (status, out)
        # The app registers its commands and starts polling; this thread answers as the app would.
        catalog = [{"name": "list_datasets", "writes": False, "description": "The datasets.", "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": False}},
                   {"name": "run_plan", "writes": True, "description": "Runs a plan.", "parameters": {"type": "object", "properties": {"name": {"type": "string"}, "steps": {"type": "string"}}, "required": ["name", "steps"], "additionalProperties": False}}]
        status, out = call("POST", "/commands/catalog", {"commands": catalog})
        assert status == 200 and out["registered"] == 2, out
        # A queued command is cancelled at once and never reaches the app.
        status, out = call("POST", "/commands", {"name": "list_datasets", "args": {}})
        assert status == 202, (status, out)
        queued = out["id"]
        status, out = call("POST", "/commands/%s/cancel" % queued, {})
        assert status == 200 and out["state"] == "cancelled", (status, out)
        status, out = call("GET", "/commands/%s" % queued)
        assert out["state"] == "cancelled" and out["ok"] is False and out["cancelled"] is True, out

        def page():
            deadline = time.time() + 60
            while time.time() < deadline and len(seen) < 8:
                try:
                    _, nxt = call("GET", "/commands/next?wait=5")
                except Exception:  # noqa: BLE001 - the bridge is gone
                    break
                if nxt.get("id"):
                    seen.append(nxt)
                    if nxt["name"] == "run_plan" and (nxt.get("args") or {}).get("name") == "Långsam":
                        time.sleep(1.5)
                    result = {"ok": True, "result": {"datasets": [{"id": "d1", "name": "Befolkning"}]}} if nxt["name"] == "list_datasets" else {"ok": False, "error": "not approved"}
                    call("POST", "/commands/%s/result" % nxt["id"], result)
                else:
                    time.sleep(0.2)
        th = threading.Thread(target=page, daemon=True)
        th.start()
        # A running command is marked cancelling; the app's answer closes it, and the bridge remembers the cancel.
        status, out = call("POST", "/commands", {"name": "run_plan", "args": {"name": "Långsam", "steps": "[]"}})
        slow = out["id"]
        st = {}
        for _ in range(100):
            _, st = call("GET", "/commands/%s" % slow)
            if st["state"] == "running":
                break
            time.sleep(0.1)
        assert st["state"] == "running", st
        status, out = call("POST", "/commands/%s/cancel" % slow, {})
        assert status == 202 and out["state"] == "cancelling", (status, out)
        for _ in range(100):
            _, st = call("GET", "/commands/%s?wait=1" % slow)
            if st["state"] == "done":
                break
            time.sleep(0.1)
        assert st["state"] == "done" and st["cancelled"] is True, st
        status, out = call("POST", "/commands/%s/cancel" % slow, {})
        assert status == 409, (status, out)
        cli = [sys.executable, "-I", str(ROOT / "tools/dataspatium.py")]
        out = subprocess.run(cli + ["list"], capture_output=True, text=True, encoding="utf-8", env=env)
        assert out.returncode == 0 and '"connected": true' in out.stdout and "run_plan" in out.stdout, out.stdout + out.stderr
        out = subprocess.run(cli + ["run", "list_datasets"], capture_output=True, text=True, encoding="utf-8", env=env)
        assert out.returncode == 0 and "Befolkning" in out.stdout, out.stdout + out.stderr
        # A run without a name is no program that a yes to pictures can hold for; one that says its name is the same in every run (P-3044).
        assert seen[-1]["client"]["session"] == "", seen[-1]["client"]
        named = []
        for who in ("Huset", "Huset", "Vagen"):
            out = subprocess.run(cli + ["--as", who, "run", "list_datasets"], capture_output=True, text=True, encoding="utf-8", env=env)
            assert out.returncode == 0, out.stdout + out.stderr
            named.append(seen[-1]["client"])
        assert named[0] == named[1] and named[0]["session"] and named[0]["name"].startswith("Huset") and named[2]["session"] != named[0]["session"], named
        plan = ROOT / "check-plan.json"
        plan.write_text(json.dumps({"format": "dataspatium-flow/1", "name": "Check", "steps": [{"type": "command", "params": {"command": "list_datasets", "args": {}}}]}), encoding="utf-8")
        try:
            out = subprocess.run(cli + ["plan", str(plan)], capture_output=True, text=True, encoding="utf-8", env=env)
        finally:
            plan.unlink()
        assert out.returncode == 1 and "not approved" in out.stdout, out.stdout + out.stderr
        assert seen[-1]["name"] == "run_plan" and json.loads(seen[-1]["args"]["steps"])[0]["type"] == "command", seen[-1]
        # MCP over stdio: initialize, tools/list, tools/call, an unknown method.
        lines = [json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "check", "version": "0"}}}),
                 json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
                 json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
                 json.dumps({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_datasets", "arguments": {}}}),
                 json.dumps({"jsonrpc": "2.0", "id": 4, "method": "nope"})]
        out = subprocess.run(cli + ["mcp"], input="\n".join(lines) + "\n", capture_output=True, text=True, encoding="utf-8", env=env)
        answers = sorted((json.loads(line) for line in out.stdout.splitlines() if line.strip()), key=lambda a: a["id"])
        assert [a["id"] for a in answers] == [1, 2, 3, 4], out.stdout + out.stderr
        assert answers[0]["result"]["protocolVersion"] == "2025-06-18"
        assert [tl["name"] for tl in answers[1]["result"]["tools"]] == ["list_datasets", "run_plan", "read_run", "stop_run"] and "inputSchema" in answers[1]["result"]["tools"][0]
        assert answers[2]["result"]["isError"] is False and "Befolkning" in answers[2]["result"]["content"][0]["text"]
        assert answers[3]["error"]["code"] == -32601
        th.join(timeout=15)
        # The wrong token is refused.
        try:
            urllib.request.urlopen(urllib.request.Request(BRIDGE + "/commands/catalog", headers={"Authorization": "Bearer nej"}), timeout=5)
            raise AssertionError("no 401")
        except urllib.error.HTTPError as e:
            assert e.code == 401
        # The CLI cancels by id: what is done is refused with the bridge's reason.
        out = subprocess.run(cli + ["cancel", slow], capture_output=True, text=True, encoding="utf-8", env=env)
        assert out.returncode == 2 and "redan klart" in out.stderr, out.stdout + out.stderr
        edits = check_edits_live()
        print("check_bridge %s: ok (%d commands served, %d edits)" % (KIND, len(seen), edits))
        return 0
    finally:
        try:
            call("POST", "/stop", {})
        except Exception:  # noqa: BLE001 - already gone
            pass
        proc.wait(timeout=10)


if __name__ == "__main__":
    sys.exit(main())
