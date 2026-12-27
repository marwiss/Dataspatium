#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Tries the database bridges and the app's own readers against real databases in containers (P-328).

The databases run in Docker on the machine this runs on, from official images named by their digest, listen on 127.0.0.1 only and
are removed afterwards. Passwords are made in the run, go to the containers through their environment and are cut out of every line
that is written. tools/check_bridge.py tries the same bridges against stand-ins, without Docker.

  python tools/check_databases.py                 everything (Docker, PyMySQL, pg8000 and PyMongo; pwsh with unixODBC when it is there)
  python tools/check_databases.py --no-page       only the bridges
  python tools/check_databases.py --only postgres,couchdb

  python tools/check_databases.py --sqlserver     SQL Server in the LocalDB that the Windows computer already has, without Docker

Oracle and SQL Server are not among the containers: their images ask for terms to be accepted. Elasticsearch is stood in for by OpenSearch, which
answers the same calls and is Apache-2.0. The page part is tests/databases-live.test.js, in Chromium from a folder.
Exit code: 0 all passed, 1 something failed, 2 no Docker.
"""
from __future__ import annotations

import argparse
import base64
import concurrent.futures
import contextlib
import http.server
import json
import os
import pathlib
import re
import secrets
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
NET = "dataspatium-databases"
# name: (image by digest, port in the container, port here). The digests are those of the tags on 2026-12-23.
IMAGES = {
    "postgres": ("postgis/postgis@sha256:01a6a70e41e6c4467c8f55f6063555ed72db2d6662cd0d571040d42eadaeb6f6", 5432, 25432),  # 17-3.5
    "mysql": ("mysql@sha256:40cbe63f35f4ebcf8261d4bf3eceabce8a7d0043fef38b36315206a0c91a60ea", 3306, 23306),  # 8.4
    "mariadb": ("mariadb@sha256:2b25eed044d8a905fc485627cd479a424b44561ae5f5a39b63cc3e89edbb20d8", 3306, 23307),  # 11.8
    "mongodb": ("mongo@sha256:409c6c0c62512e19f2b24460e17d5114ed147d555ef4b782d72c902cb816c81c", 27017, 27117),  # 8.0
    "neo4j": ("neo4j@sha256:1d8d184679210c332c1ce719bc6b4d17dbed03ee80c419d0c10296fe6ecf3fd5", 7687, 27687),  # 5-community
    "memgraph": ("memgraph/memgraph@sha256:ef5353310857d9f3b7d706b5648dc52dd11d9bd8f0864304ba6ce9e533166ac7", 7687, 27688),  # 3.15.0
    "postgraphile": ("graphile/postgraphile@sha256:3f3a77a53f98c60c1a12fdf286f71a4f5990a0b2b84e62bc8cad335bd2bda400", 5000, 25500),  # 4.14.1
    "odata": ("", 0, 25080),  # no container: ODATA below, built with the computer's own .NET
    "postgrest": ("postgrest/postgrest@sha256:0a46780309a604cdc8b56c776c6e5e15788ce58174d709e40459ab5a2d44d228", 3000, 23000),  # v13.0.7
    "clickhouse": ("clickhouse@sha256:2bb169cb018653dea238beca6de182bbce696972543019f1f0843a5e24228897", 8123, 28123),  # 25.8
    "couchdb": ("couchdb@sha256:5f8a06dd9abc87a90bebd86aee882d402314d68ebc3149b916f82677d63ade8e", 5984, 25984),  # 3.5
    "opensearch": ("opensearchproject/opensearch@sha256:a18d1ba5245830372a50c159074e35caefbd9bf8300a3183815a5b6bae181b43", 9200, 29200),  # 2
    "influxdb": ("influxdb@sha256:31744e294887be53884d2f1dc4b933d652c6be0517f3334171ca3be2d945b065", 8086, 28086),  # 2
    "arangodb": ("arangodb@sha256:e83f37055170f647ebca1a09dd65ec850a578d8d4c9b90904de3359b909c1f16", 8529, 28529),  # 3.11, the last under Apache-2.0
    "surrealdb": ("surrealdb/surrealdb@sha256:e5d7387e3727bbe2f7cd6d869e48cd34777272258572ead37c9656b25f745723", 8000, 28000),  # v2
    "oxigraph": ("oxigraph/oxigraph@sha256:85b1102114e7d6d234fe893adad291c6dfa2fb0967fe95c4761bf9d54b430f19", 7878, 27878),
}
HTTP_ONLY = ("memgraph", "postgraphile", "odata", "postgrest", "clickhouse", "couchdb", "opensearch", "influxdb", "arangodb", "surrealdb", "oxigraph")

# ---- what every line passes before it is written ----
SECRETS: list[str] = []


def secret(extra=""):
    """A throwaway password; GitHub is told to mask it, and `say` cuts it out."""
    value = secrets.token_urlsafe(18).replace("-", "x") + extra
    SECRETS.append(value)
    if os.environ.get("GITHUB_ACTIONS"):
        print("::add-mask::" + value, flush=True)
    return value


def clean(text):
    text = str(text)
    for v in SECRETS:
        for form in (v, urllib.parse.quote(v, safe=""), v.replace("}", "}}")):
            text = text.replace(form, "***")
    return text


def say(*parts):
    print(clean(" ".join(str(p) for p in parts)), flush=True)


RESULT = {"pass": 0, "fail": 0}


def check(name, fn):
    """One check: its failure is told and the rest go on."""
    t0 = time.time()
    try:
        note = fn()
        RESULT["pass"] += 1
        say("  ok   %s (%.1f s)%s" % (name, time.time() - t0, " :: " + str(note) if note else ""))
    except Exception as err:  # noqa: BLE001 - told below
        RESULT["fail"] += 1
        say("  FAIL %s :: %s: %s" % (name, type(err).__name__, str(err)[:900]))


def equal(got, want, what=""):
    if got != want:
        raise AssertionError("%s got %r, expected %r" % (what, got, want))


def ask(method, url, body=None, headers=None, user=None, timeout=60):
    """(status, text); a text or JSON body. No proxy: everything is on this computer."""
    h = dict(headers or {})
    data = None
    if body is not None:
        data = body.encode("utf-8") if isinstance(body, str) else json.dumps(body).encode("utf-8")
        h.setdefault("Content-Type", "application/json")
    if user:
        h["Authorization"] = "Basic " + base64.b64encode(("%s:%s" % user).encode("utf-8")).decode("ascii")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(urllib.request.Request(url, data=data, headers=h, method=method), timeout=timeout) as res:
            return res.status, res.read().decode("utf-8")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8", "replace")


def good(method, url, body=None, **kw):
    status, text = ask(method, url, body, **kw)
    if status >= 300:
        raise RuntimeError("%s %s answers %d: %s" % (method, url.split("?")[0], status, text[:300]))
    return text


# ---- the containers ----
def docker(*args, stdin=None, env=None, ok=True, timeout=600):
    done = subprocess.run(["docker", *args], input=None if stdin is None else stdin.encode("utf-8"), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=dict(os.environ, **(env or {})), timeout=timeout)
    text = done.stdout.decode("utf-8", "replace")
    if ok and done.returncode:
        raise RuntimeError("docker %s: %s" % (args[0], text[-600:]))
    return done.returncode, text


def start(name, env=None, args=()):
    """Start a container; the values of its environment go through docker's own environment, never its command line."""
    image, inner, outer = IMAGES[name]
    env = env or {}
    docker("run", "-d", "--name", "dm-" + name, "--network", NET, "-p", "127.0.0.1:%d:%d" % (outer, inner), *[x for k in env for x in ("-e", k)], *START.get(name, ()), image, *args, env=env, timeout=1200)


START = {"neo4j": ("-p", "127.0.0.1:27474:7474")}


def wait(name, ready, seconds=240):
    t0 = time.time()
    last = ""
    while time.time() - t0 < seconds:
        try:
            if ready():
                return
        except Exception as err:  # noqa: BLE001 - not up yet
            last = str(err)
        time.sleep(1.5)
    raise RuntimeError("%s did not start in %d s: %s" % (name, seconds, last[:300]))


def url(name, path=""):
    return "http://127.0.0.1:%d%s" % (IMAGES[name][2], path)


BIG = 9007199254740993  # 2^53 + 1: the first whole number that JavaScript's numbers round
LONG = 123456789012345678901234
NAME = "Åsa Öberg i Älvdalen"
KOMMUNER = [("0180", "Stockholm", 984748), ("1280", "Malmö", 362133), ("2580", "Luleå", 79000)]

POSTGRES = '''
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE "mätvärden" (id int PRIMARY KEY, namn text, antal int, stort bigint, summa numeric(24,0), andel numeric(10,4), dag date, tid timestamptz, klocka time, ja boolean, tomt text,
  geom geometry(Point, 3006), nyckel uuid, lista int[], uppgift jsonb, bytes bytea, period interval);
INSERT INTO "mätvärden" VALUES
 (1, 'NAME', 42, 9007199254740993, 123456789012345678901234, 0.0940, '2024-02-29', '2024-02-29 13:00:00+01', '08:05:00', true, NULL, ST_GeomFromText('POINT(674032 6580821.25)', 3006), '7d444840-9dc0-11d1-b245-5ffdce74fad2', '{1,2}', '{"å": "ö"}', '\\x0102', '1 day 2 hours'),
 (2, '日本 – "€"', -1, 7, 8, -12.5, '1700-01-01', '1999-12-31 23:59:59+00', '23:59:59', false, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
 (3, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
CREATE TABLE "konstigt.namn; ""x""" (a int); INSERT INTO "konstigt.namn; ""x""" VALUES (5);
CREATE TABLE serie AS SELECT g AS id, 'rad ' || g AS text FROM generate_series(1, 2500) g; ALTER TABLE serie ADD PRIMARY KEY (id);
CREATE VIEW vy AS SELECT id, namn FROM "mätvärden"; CREATE MATERIALIZED VIEW matvy AS SELECT id, geom FROM "mätvärden";
CREATE SCHEMA plan; CREATE TABLE plan."områden" AS SELECT 1 AS id, ST_Buffer(ST_GeomFromText('POINT(18 59)', 4326), 0.01) AS geom;
CREATE FUNCTION skriv() RETURNS int LANGUAGE plpgsql VOLATILE AS $$ BEGIN INSERT INTO serie VALUES (999999, 'skrev'); RETURN 1; END $$;
CREATE FUNCTION skriv_om() RETURNS int LANGUAGE plpgsql VOLATILE AS $$ BEGIN PERFORM set_config('transaction_read_only', 'off', false); INSERT INTO serie VALUES (999998, 'skrev'); RETURN 1; END $$;
CREATE EXTENSION dblink;
CREATE FUNCTION skriv_eget(vart text) RETURNS text LANGUAGE sql VOLATILE AS $$ SELECT dblink_exec(vart, 'INSERT INTO serie VALUES (999997, ''eget'')') $$;
REVOKE EXECUTE ON FUNCTION skriv_eget(text) FROM PUBLIC;
CREATE ROLE bara_las LOGIN PASSWORD :'only'; GRANT SELECT ON ALL TABLES IN SCHEMA public TO bara_las;
CREATE ROLE lasare LOGIN PASSWORD :'reader'; GRANT EXECUTE ON FUNCTION skriv_eget(text) TO lasare; GRANT USAGE ON SCHEMA plan TO lasare;
GRANT ALL ON ALL TABLES IN SCHEMA public, plan TO lasare;
CREATE SCHEMA graf; CREATE TABLE graf.kommuner (id int PRIMARY KEY, namn text, stort bigint, dag date, andel numeric(10,4), tomt text);
INSERT INTO graf.kommuner VALUES (1, 'NAME', 9007199254740993, '2024-02-29', 0.0940, NULL), (2, '日本', 7, '1999-12-31', -12.5, NULL);
CREATE ROLE webbanon NOLOGIN; GRANT USAGE ON SCHEMA graf TO webbanon; GRANT SELECT ON graf.kommuner TO webbanon; GRANT USAGE ON SCHEMA public TO webbanon; GRANT SELECT ON "mätvärden", serie TO webbanon;
CREATE ROLE webb LOGIN NOINHERIT PASSWORD :'web'; GRANT webbanon TO webb;
'''.replace("NAME", NAME)

MYSQL = """
CREATE TABLE `mätvärden` (id int PRIMARY KEY, namn text, antal int, stort bigint unsigned, summa decimal(24,0), andel decimal(10,4), dag date, tid datetime, klocka time, ja bit(1), tomt text,
  geom geometry, uppgift json, bytes varbinary(10)) CHARACTER SET utf8mb4;
INSERT INTO `mätvärden` VALUES
 (1, 'NAME', 42, 9007199254740993, 123456789012345678901234, 0.0940, '2024-02-29', '2024-02-29 12:00:00', '08:05:00', b'1', NULL, ST_GeomFromText('POINT(@XY@)', 4326), '{"å": "ö"}', x'0102'),
 (2, '日本 – "€"', -1, 7, 8, -12.5, '1700-01-01', '1999-12-31 23:59:59', '23:59:59', b'0', NULL, NULL, NULL, NULL),
 (3, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
CREATE TABLE `konstigt.namn; "x"` (a int); INSERT INTO `konstigt.namn; "x"` VALUES (5);
CREATE TABLE serie (id int PRIMARY KEY, text varchar(20));
INSERT INTO serie SELECT * FROM (WITH RECURSIVE g(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM g WHERE n < 900) SELECT n, concat('rad ', n) FROM g) x;
INSERT INTO serie SELECT id + 900, concat('rad ', id + 900) FROM serie; INSERT INTO serie SELECT id + 1800, concat('rad ', id + 1800) FROM serie WHERE id <= 700;
CREATE VIEW vy AS SELECT id, namn FROM `mätvärden`;
DELIMITER //
CREATE FUNCTION skriv() RETURNS int DETERMINISTIC MODIFIES SQL DATA BEGIN INSERT INTO serie VALUES (999999, 'skrev'); RETURN 1; END//
CREATE FUNCTION skriv_om() RETURNS int DETERMINISTIC MODIFIES SQL DATA BEGIN SET SESSION transaction_read_only = 0; INSERT INTO serie VALUES (999998, 'skrev'); RETURN 1; END//
DELIMITER ;
CREATE USER 'lasare'@'%' IDENTIFIED BY '@READER@'; GRANT ALL ON kommun.* TO 'lasare'@'%';
CREATE USER 'bara_las'@'%' IDENTIFIED BY '@ONLY@'; GRANT SELECT ON kommun.* TO 'bara_las'@'%';
""".replace("NAME", NAME)


# An OData service of Microsoft's own library (MIT): two entity sets, one of them in pages, behind a password.
ODATA = {"prov.csproj": """<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup><TargetFramework>net8.0</TargetFramework><Nullable>enable</Nullable><ImplicitUsings>enable</ImplicitUsings></PropertyGroup>
  <ItemGroup><PackageReference Include="Microsoft.AspNetCore.OData" Version="9.4.1" /></ItemGroup>
</Project>
""", "Program.cs": """using Microsoft.AspNetCore.OData;
using Microsoft.AspNetCore.OData.Query;
using Microsoft.AspNetCore.OData.Routing.Controllers;
using Microsoft.OData.ModelBuilder;

var builder = WebApplication.CreateBuilder(args);
var model = new ODataConventionModelBuilder();
model.EntitySet<Kommun>("kommuner");
model.EntitySet<Rad>("serie");
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddControllers().AddOData(o => o.Select().Filter().OrderBy().Count().SetMaxTop(null).AddRouteComponents("odata", model.GetEdmModel()));
var app = builder.Build();
var key = "Basic " + Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes("lasare:" + Environment.GetEnvironmentVariable("PROV_PASSWORD")));
app.UseRouting();
app.UseCors();
app.Use(async (context, next) => {
    if (context.Request.Headers.Authorization == key) await next(); else context.Response.StatusCode = 401;
});
app.MapControllers();
app.Run();

public class Kommun { public int id { get; set; } public string? namn { get; set; } public long stort { get; set; } public decimal andel { get; set; } public DateTimeOffset tid { get; set; } public string? tomt { get; set; } }
public class Rad { public int id { get; set; } public string? text { get; set; } }

public class kommunerController : ODataController {
    [EnableQuery]
    public IQueryable<Kommun> Get() => new[] {
        new Kommun { id = 1, namn = "NAME", stort = 9007199254740993, andel = 0.0940m, tid = DateTimeOffset.Parse("2024-02-29T13:00:00+01:00") },
        new Kommun { id = 2, namn = "Malmö", stort = 7, andel = -12.5m, tid = DateTimeOffset.Parse("1999-12-31T23:59:59Z") } }.AsQueryable();
}
public class serieController : ODataController {
    [EnableQuery(PageSize = 1000)]
    public IQueryable<Rad> Get() => Enumerable.Range(1, 2500).Select(i => new Rad { id = i, text = "rad " + i }).AsQueryable();
}
""".replace("NAME", NAME)}


# The password of `bara_las` in each database: an account that may only read, and call no function that writes.
ONLY: dict = {}


class Databases:
    """The containers of a run, what they hold and how the bridge and the app reach them."""

    def __init__(self, names):
        self.names = names
        self.sources: dict = {}
        self.http: dict = {}
        self.ready = threading.Event()
        self.odata = None

    def up(self):
        docker("network", "create", NET)
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            jobs = {pool.submit(getattr(self, "up_" + n)): n for n in self.names}
            for job in concurrent.futures.as_completed(jobs):
                check("start and fill " + jobs[job], job.result)

    def down(self):
        if self.odata:
            self.odata[0].kill()
            self.odata[0].wait(20)
            shutil.rmtree(self.odata[1], ignore_errors=True)
            self.odata = None
        for n in self.names:
            docker("rm", "-f", "-v", "dm-" + n, ok=False)
        docker("network", "rm", NET, ok=False)

    def up_postgres(self):
        self.web = secret()
        reader = secret(";}")
        try:
            start("postgres", {"POSTGRES_PASSWORD": secret(), "POSTGRES_DB": "kommun"})
            psql = ("exec", "-i", "dm-postgres", "psql", "-U", "postgres", "-d", "kommun", "-q", "-v", "ON_ERROR_STOP=1")
            # During its first start the server listens on its socket only.
            wait("postgres", lambda: docker("exec", "dm-postgres", "pg_isready", "-h", "127.0.0.1", "-d", "kommun", ok=False)[0] == 0)
            ONLY["postgres"] = secret()
            docker(*psql, stdin="\\set reader '%s'\n\\set web '%s'\n\\set only '%s'\n%s" % (reader, self.web, ONLY["postgres"], POSTGRES))
            self.sources["postgres"] = {"kind": "postgres", "host": "127.0.0.1", "port": str(IMAGES["postgres"][2]), "database": "kommun", "user": "lasare", "password": reader}
        finally:
            self.ready.set()

    def _mysql(self, name, client, var, xy, more=""):
        root, reader, ONLY[name] = secret(), secret(";}"), secret()
        start(name, {var: root, "MYSQL_DATABASE": "kommun"})
        run = ("exec", "-i", "-e", "MYSQL_PWD", "dm-" + name, client, "-uroot", "--default-character-set=utf8mb4")
        env = {"MYSQL_PWD": root}
        wait(name, lambda: docker(*run, "-h127.0.0.1", "--protocol=tcp", "-e", "SELECT 1", env=env, ok=False)[0] == 0)
        docker(*run, "kommun", env=env, stdin=MYSQL.replace("@XY@", xy).replace("@READER@", reader).replace("@ONLY@", ONLY[name]) + more)
        self.sources[name] = {"kind": name, "host": "127.0.0.1", "port": str(IMAGES[name][2]), "database": "kommun", "user": "lasare", "password": reader}

    def up_mysql(self):
        self._mysql("mysql", "mysql", "MYSQL_ROOT_PASSWORD", "59.33 18.07")  # MySQL reads EPSG:4326 as latitude, longitude

    def up_mariadb(self):
        self._mysql("mariadb", "mariadb", "MARIADB_ROOT_PASSWORD", "18.07 59.33", "CREATE SEQUENCE nummer;\n")

    def up_mongodb(self):
        import datetime

        import pymongo  # type: ignore
        from bson.decimal128 import Decimal128  # type: ignore
        pw = secret()
        start("mongodb", {"MONGO_INITDB_ROOT_USERNAME": "lasare", "MONGO_INITDB_ROOT_PASSWORD": pw})
        uri = "mongodb://lasare:%s@127.0.0.1:%d/kommun?authSource=admin" % (pw, IMAGES["mongodb"][2])
        client = pymongo.MongoClient(uri, serverSelectionTimeoutMS=2000)
        wait("mongodb", lambda: client.admin.command("ping"))
        db = client["kommun"]
        utc = datetime.timezone.utc
        db["mätvärden"].insert_many([{"_id": 1, "namn": NAME, "antal": 42, "stort": BIG, "andel": Decimal128("0.0940"), "tid": datetime.datetime(2024, 2, 29, 12, tzinfo=utc), "ja": True, "tomt": None, "plats": {"typ": "Point", "stort": BIG}, "lista": [1, 2]},
                                     {"_id": 2, "namn": "日本", "antal": -1, "stort": 7, "ja": False}])
        db["serie"].insert_many([{"_id": i, "text": "rad %d" % i} for i in range(1, 2501)])
        self.sources["mongodb"] = {"kind": "mongodb", "uri": uri}

    def up_neo4j(self):
        pw = secret()
        start("neo4j", {"NEO4J_AUTH": "neo4j/" + pw, "NEO4J_server_memory_heap_max__size": "512m", "NEO4J_server_memory_pagecache_size": "128m"})
        run = lambda text: good("POST", "http://127.0.0.1:27474/db/neo4j/tx/commit", {"statements": [{"statement": text}]}, user=("neo4j", pw))  # noqa: E731
        wait("neo4j", lambda: run("RETURN 1"))
        out = run("CREATE (a:Kommun {namn: '%s', stort: %d, andel: 0.094, dag: date('2024-02-29'), tid: datetime('2024-02-29T13:00:00+01:00'), plats: point({latitude: 59.33, longitude: 18.07}), lista: [1, 2]})-[:GRANSAR_TILL {sedan: 1971}]->(b:Kommun {namn: 'Malmö'})" % (NAME, BIG))
        equal(json.loads(out)["errors"], [], "neo4j")
        self.http["neo4j"] = {"family": "neo4j", "values": {"baseUrl": "bolt://127.0.0.1:%d" % IMAGES["neo4j"][2], "username": "neo4j", "password": pw}}

    def up_memgraph(self):
        pw = secret()
        start("memgraph", {"MEMGRAPH_USER": "lasare", "MEMGRAPH_PASSWORD": pw}, ("--telemetry-enabled=false",))
        # The password stays in the container's own environment.
        run = lambda text: docker("exec", "-i", "dm-memgraph", "sh", "-c", 'mgconsole --username "$MEMGRAPH_USER" --password "$MEMGRAPH_PASSWORD"', stdin=text + "\n")  # noqa: E731
        wait("memgraph", lambda: run("RETURN 1;"))
        run("CREATE (a:Kommun {namn: '%s', stort: %d, andel: 0.094, dag: date('2024-02-29'), plats: point({latitude: 59.33, longitude: 18.07}), lista: [1, 2]})-[:GRANSAR_TILL {sedan: 1971}]->(b:Kommun {namn: 'Malmö'});" % (NAME, BIG))
        self.http["memgraph"] = {"family": "neo4j", "values": {"baseUrl": "bolt://127.0.0.1:%d" % IMAGES["memgraph"][2], "username": "lasare", "password": pw}}

    def up_postgraphile(self):
        self.ready.wait(400)
        start("postgraphile", {"PGHOST": "dm-postgres", "PGPORT": "5432", "PGDATABASE": "kommun", "PGUSER": "webb", "PGPASSWORD": self.web},
              ("--schema", "graf", "--default-role", "webbanon", "--host", "0.0.0.0", "--port", "5000", "--cors", "--disable-graphiql"))
        wait("postgraphile", lambda: ask("POST", url("postgraphile", "/graphql"), {"query": "{ __typename }"})[0] == 200)
        self.http["postgraphile"] = {"family": "graphql", "values": {"baseUrl": url("postgraphile", "/graphql")}}

    def up_odata(self):
        if not shutil.which("dotnet"):
            say("  the OData service is left out: .NET is not here")
            return
        folder = tempfile.mkdtemp(prefix="dm-odata-")
        for name, text in ODATA.items():
            pathlib.Path(folder, name).write_text(text, encoding="utf-8")
        env = dict(os.environ, DOTNET_CLI_TELEMETRY_OPTOUT="1", DOTNET_NOLOGO="1", DOTNET_ROLL_FORWARD="LatestMajor")
        done = subprocess.run(["dotnet", "build", "-c", "Release", "-o", "ut", "-v", "q"], cwd=folder, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=400)
        if done.returncode:
            raise RuntimeError(done.stdout.decode("utf-8", "replace")[-800:])
        pw = secret()
        run = subprocess.Popen(["dotnet", "ut/prov.dll", "--urls", url("odata")], cwd=folder, env=dict(env, PROV_PASSWORD=pw), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.odata = (run, folder)
        wait("odata", lambda: ask("GET", url("odata", "/odata/kommuner"), user=("lasare", pw))[0] == 200, 60)
        self.http["odata"] = {"family": "odata", "values": {"baseUrl": url("odata", "/odata"), "username": "lasare", "password": pw}, "table": "kommuner", "serie": "serie"}

    def up_postgrest(self):
        self.ready.wait(400)
        start("postgrest", {"PGRST_DB_URI": "postgres://webb:%s@dm-postgres:5432/kommun" % self.web, "PGRST_DB_SCHEMAS": "public", "PGRST_DB_ANON_ROLE": "webbanon"})
        wait("postgrest", lambda: ask("GET", url("postgrest", "/serie?limit=1"))[0] == 200)
        self.http["postgrest"] = {"family": "postgrest", "values": {"baseUrl": url("postgrest")}, "table": "mätvärden", "serie": "serie"}

    def up_clickhouse(self):
        pw = secret()
        start("clickhouse", {"CLICKHOUSE_USER": "lasare", "CLICKHOUSE_PASSWORD": pw, "CLICKHOUSE_DB": "kommun"})
        # A browser asks before it sends a password (OPTIONS), and ClickHouse answers that only when its configuration says how.
        cors = "<clickhouse><http_options_response>" + "".join("<header><name>Access-Control-%s</name><value>%s</value></header>" % kv for kv in (("Allow-Origin", "*"), ("Allow-Headers", "authorization, accept, content-type"), ("Allow-Methods", "GET, POST, OPTIONS"), ("Max-Age", "600"))) + "</http_options_response></clickhouse>"
        docker("exec", "-i", "dm-clickhouse", "sh", "-c", "cat > /etc/clickhouse-server/config.d/cors.xml", stdin=cors)
        docker("restart", "dm-clickhouse")
        run = lambda sql: good("POST", url("clickhouse", "/"), sql, user=("lasare", pw), headers={"Content-Type": "text/plain"})  # noqa: E731
        wait("clickhouse", lambda: run("SELECT 1"))
        run("CREATE TABLE default.`mätvärden` (id Int32, namn Nullable(String), stort Int64, andel Decimal(10,4), dag Date, tid DateTime('UTC'), tomt Nullable(String)) ENGINE = MergeTree ORDER BY id")
        run("INSERT INTO default.`mätvärden` VALUES (1, '%s', %d, 0.094, '2024-02-29', '2024-02-29 12:00:00', NULL), (2, '日本', 7, -12.5, '1999-12-31', '1999-12-31 23:59:59', NULL)" % (NAME, BIG))
        self.http["clickhouse"] = {"family": "clickhouse", "values": {"baseUrl": url("clickhouse"), "username": "lasare", "password": pw}, "table": "mätvärden"}

    def up_couchdb(self):
        pw = secret()
        start("couchdb", {"COUCHDB_USER": "lasare", "COUCHDB_PASSWORD": pw})
        call = lambda method, path, body=None: good(method, url("couchdb", path), body, user=("lasare", pw))  # noqa: E731
        wait("couchdb", lambda: call("GET", "/_up"))
        for path, value in (("chttpd/enable_cors", "true"), ("cors/origins", "*"), ("cors/headers", "accept, authorization, content-type"), ("cors/methods", "GET, POST, OPTIONS"), ("cors/credentials", "false")):
            call("PUT", "/_node/_local/_config/" + path, json.dumps(value))
        call("PUT", "/kommuner")
        docs = [{"_id": k, "namn": n, "folkmangd": f} for k, n, f in KOMMUNER] + [{"_id": "x", "namn": NAME, "stort": BIG, "tomt": None}, {"_id": "_design/vyer", "views": {}}]
        call("POST", "/kommuner/_bulk_docs", {"docs": docs})
        call("PUT", "/serie")
        call("POST", "/serie/_bulk_docs", {"docs": [{"_id": "%05d" % i, "text": "rad %d" % i} for i in range(1, 2501)]})
        self.http["couchdb"] = {"family": "couchdb", "values": {"baseUrl": url("couchdb"), "username": "lasare", "password": pw}, "table": "kommuner", "serie": "serie"}

    def up_opensearch(self):
        pw = secret("Aa1!")  # its rules want one of each sort
        start("opensearch", {"discovery.type": "single-node", "OPENSEARCH_INITIAL_ADMIN_PASSWORD": pw, "plugins.security.ssl.http.enabled": "false", "OPENSEARCH_JAVA_OPTS": "-Xms512m -Xmx512m",
                             "http.cors.enabled": "true", "http.cors.allow-origin": "*", "http.cors.allow-headers": "accept, authorization, content-type"})
        wait("opensearch", lambda: ask("GET", url("opensearch", "/_cluster/health?wait_for_status=yellow&timeout=2s"), user=("admin", pw))[0] == 200)
        docs = [{"kod": k, "namn": n, "folkmangd": f} for k, n, f in KOMMUNER] + [{"kod": "x", "namn": NAME, "stort": BIG, "tomt": None}]
        lines = [x for i, d in enumerate(docs) for x in ({"index": {"_index": "kommuner", "_id": str(i)}}, d)] + [x for i in range(1, 2501) for x in ({"index": {"_index": "serie", "_id": str(i)}}, {"text": "rad %d" % i})]
        out = good("POST", url("opensearch", "/_bulk?refresh=true"), "\n".join(json.dumps(x, ensure_ascii=False) for x in lines) + "\n", headers={"Content-Type": "application/x-ndjson"}, user=("admin", pw))
        equal(json.loads(out)["errors"], False, "opensearch")
        self.http["opensearch"] = {"family": "elasticsearch", "values": {"baseUrl": url("opensearch"), "username": "admin", "password": pw}, "table": "kommuner", "serie": "serie"}

    def up_influxdb(self):
        token = secret()
        start("influxdb", {"DOCKER_INFLUXDB_INIT_MODE": "setup", "DOCKER_INFLUXDB_INIT_USERNAME": "lasare", "DOCKER_INFLUXDB_INIT_PASSWORD": secret(), "DOCKER_INFLUXDB_INIT_ORG": "kommun", "DOCKER_INFLUXDB_INIT_BUCKET": "matning", "DOCKER_INFLUXDB_INIT_ADMIN_TOKEN": token})
        auth = {"Authorization": "Token " + token, "Content-Type": "text/plain; charset=utf-8"}
        wait("influxdb", lambda: ask("GET", url("influxdb", "/api/v2/buckets?org=kommun"), headers=auth)[0] == 200)
        good("POST", url("influxdb", "/api/v2/write?org=kommun&bucket=matning&precision=s"), "luft,plats=Älvdalen temp=1.5,antal=%di 1709208000\nluft,plats=Malmö temp=-2 1709208060\n" % BIG, headers=auth)
        self.http["influxdb"] = {"family": "influxdb", "values": {"baseUrl": url("influxdb"), "org": "kommun", "token": token}}

    def up_arangodb(self):
        pw = secret()
        start("arangodb", {"ARANGO_ROOT_PASSWORD": pw})
        call = lambda method, path, body=None: good(method, url("arangodb", path), body, user=("root", pw))  # noqa: E731
        wait("arangodb", lambda: call("GET", "/_api/version"))
        call("POST", "/_api/database", {"name": "kommun"})
        call("POST", "/_db/kommun/_api/collection", {"name": "kommuner"})
        call("POST", "/_db/kommun/_api/document/kommuner", [{"_key": k, "namn": n, "folkmangd": f} for k, n, f in KOMMUNER] + [{"_key": "x", "namn": NAME, "stort": BIG, "tomt": None}])
        call("POST", "/_db/kommun/_api/collection", {"name": "serie"})
        call("POST", "/_db/kommun/_api/document/serie?silent=true", [{"_key": str(i), "text": "rad %d" % i} for i in range(1, 2501)])
        self.http["arangodb"] = {"family": "arangodb", "values": {"baseUrl": url("arangodb"), "database": "kommun", "username": "root", "password": pw}, "table": "kommuner", "serie": "serie"}

    def up_surrealdb(self):
        pw = secret()
        start("surrealdb", {"SURREAL_USER": "root", "SURREAL_PASS": pw}, ("start", "memory"))
        run = lambda text: good("POST", url("surrealdb", "/sql"), text, user=("root", pw), headers={"surreal-ns": "prov", "surreal-db": "kommun", "Accept": "application/json", "Content-Type": "text/plain"})  # noqa: E731
        wait("surrealdb", lambda: run("RETURN 1;"))
        out = json.loads(run("DEFINE NAMESPACE IF NOT EXISTS prov; USE NS prov; DEFINE DATABASE IF NOT EXISTS kommun; USE DB kommun; CREATE kommuner:1 CONTENT {namn: '%s', stort: %d, dag: d'2024-02-29T12:00:00Z', andel: 0.0940dec, tomt: NULL}; CREATE kommuner:2 CONTENT {namn: 'Malmö', stort: 7};" % (NAME, BIG)))
        equal([r["result"] for r in out if r["status"] != "OK"], [], "surrealdb")
        self.http["surrealdb"] = {"family": "surrealdb", "values": {"baseUrl": url("surrealdb"), "namespace": "prov", "database": "kommun", "username": "root", "password": pw}, "table": "kommuner"}

    def up_oxigraph(self):
        start("oxigraph", None, ("serve", "--bind", "0.0.0.0:7878", "--cors"))
        wait("oxigraph", lambda: ask("GET", url("oxigraph", "/query?query=ASK%20%7B%7D"))[0] == 200)
        good("POST", url("oxigraph", "/update"), 'INSERT DATA { <urn:a> <urn:namn> "%s"@sv ; <urn:stort> %d . <urn:b> <urn:namn> "Malmö" }' % (NAME, BIG), headers={"Content-Type": "application/sparql-update"})
        self.http["oxigraph"] = {"family": "sparql", "values": {"baseUrl": url("oxigraph", "/query")}}


# ---- a bridge and what it must answer ----
class Bridge:
    def __init__(self, name, argv, write=False):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.port = s.getsockname()[1]
        self.name, self.token, self.base = name, secret(), "http://127.0.0.1:%d" % self.port
        flags = {"python": ("--port", "--token", "--allow-write"), "powershell": ("-Port", "-Token", "-AllowWrite")}[name]
        fd, self.printed_to = tempfile.mkstemp(prefix="dm-bridge-")
        self.log = os.fdopen(fd, "wb")
        self.proc = subprocess.Popen([*argv, flags[0], str(self.port), flags[1], self.token, *([flags[2]] if write else [])], stdin=subprocess.DEVNULL, stdout=self.log, stderr=subprocess.STDOUT)
        wait(name + " bridge", lambda: self.call("/")[0] == 200, 60)

    def call(self, path, body=None, token=None, timeout=150):
        status, text = ask("GET" if body is None else "POST", self.base + path, body, headers={"Authorization": "Bearer " + (token or self.token)}, timeout=timeout)
        return status, json.loads(text)

    def ok(self, path, body=None):
        status, out = self.call(path, body)
        if status != 200:
            raise AssertionError("%s answers %d: %s" % (path, status, out.get("error")))
        return out

    def printed(self):
        # Read by its name: the program writes on at its own place in the file.
        return pathlib.Path(self.printed_to).read_text(encoding="utf-8", errors="replace")

    def memory(self):
        """The most memory the process has held, in MB (Linux)."""
        text = pathlib.Path("/proc/%d/status" % self.proc.pid).read_text()
        return int(text.split("VmHWM:")[1].split()[0]) // 1024

    def stop(self):
        try:
            self.call("/stop", {}, timeout=10)
            self.proc.wait(15)
        except Exception:  # noqa: BLE001 - stopped the hard way
            self.proc.kill()


MANY = "SELECT a.id, b.text FROM serie a, serie b, serie c"  # 15 625 million rows: only a bridge that stops ever answers


def check_sql(bridge, writer, kind, source):
    """MySQL, MariaDB or PostgreSQL through one of the bridges."""
    ps, pg = bridge.name == "powershell", kind == "postgres"
    name = "%s, %s: " % (bridge.name, kind)
    q = '"' if pg else "`"
    odd = ("public." if pg else "kommun.") + 'konstigt.namn; "x"'
    count = lambda: int(bridge.ok("/query", {"source": source, "sql": "SELECT count(*) AS n FROM serie"})["rows"][0][0])  # noqa: E731

    def tables():
        got = {t["name"]: t["type"] for t in bridge.ok("/tables", {"source": source})["tables"]}
        want = {"mätvärden": "TABLE", "serie": "TABLE", "vy": "VIEW", odd: "TABLE"}
        if pg:
            want.update({"matvy": "VIEW", "plan.områden": "TABLE"})
        equal(got, want, "tables")
        equal(bridge.ok("/rows", {"source": source, "table": odd, "limit": 5})["rows"], [[5]], "the table with a dot, a semicolon and quotes in its name")

    def values(out):
        cols = [c["name"] for c in out["columns"]]
        row = dict(zip(cols, out["rows"][0]))
        types = {c["name"]: c["type"] for c in out["columns"]}
        equal(row["namn"], NAME, "namn")
        equal([row["antal"], row["stort"], types["stort"], row["summa"], types["summa"]], [42, str(BIG), "String", str(LONG), "String"], "whole numbers")
        equal([row["andel"], row["tomt"], str(row["dag"])[:10], row["tid"], row["klocka"]], [0.094, None, "2024-02-29", "2024-02-29T12:00:00", "08:05:00"], "values")
        equal(row["ja"] in (True, 1), True, "ja (%r)" % row["ja"])
        equal(row["geom"], "SRID=3006;POINT(674032 6580821.25)" if pg else "SRID=4326;POINT(18.07 59.33)", "geom")
        equal(json.loads(row["uppgift"]), {"å": "ö"}, "uppgift")
        if pg and not ps:
            equal([row["nyckel"], row["lista"], row["bytes"], row["period"]], ["7d444840-9dc0-11d1-b245-5ffdce74fad2", "[1, 2]", "AQI=", "26:00:00"], "PostgreSQL's own")
        second = dict(zip(cols, out["rows"][1]))
        equal([second["namn"], second["antal"], second["stort"], second["andel"], str(second["dag"])[:10], second["geom"]], ['日本 – "€"', -1, "7", -12.5, "1700-01-01", None], "the second row")
        equal(set(out["rows"][2][1:]), {None}, "the row of nulls")
        return " ".join(c["name"] + ":" + c["type"] for c in out["columns"])

    def area():
        got = bridge.ok("/rows", {"source": source, "table": "plan.områden", "limit": 5})["rows"][0][1]
        assert got.startswith("SRID=4326;POLYGON((18.01 59,") and got.endswith("))") and got.count(",") == 32, got[:200]

    def limits():
        out = bridge.ok("/rows", {"source": source, "table": "serie", "limit": 1000})
        equal([len(out["rows"]), out["truncated"]], [1000, True], "limit")
        out = bridge.ok("/rows", {"source": source, "table": "serie", "limit": 5000})
        equal([len(out["rows"]), out["truncated"]], [2500, False], "the whole table")
        t0 = time.time()
        out = bridge.ok("/query", {"source": source, "sql": MANY + ";", "limit": 10})
        equal([len(out["rows"]), out["truncated"]], [10, True], "own SQL")
        took = time.time() - t0
        assert took < 20, "ten rows of an endless answer took %.0f s" % took
        assert bridge.memory() < 700, "the bridge holds %d MB" % bridge.memory()
        return "%d MB at most" % bridge.memory()

    def percent():
        equal(bridge.ok("/query", {"source": source, "sql": "SELECT 7 %% 4 AS rest FROM serie WHERE text LIKE '%rad 1%' LIMIT 1".replace("%%", "%")})["rows"], [[3]], "a percent sign")

    def wrong():
        bad = secret()
        status, out = bridge.call("/tables", {"source": dict(source, password=bad)})
        equal(status, 500, "status")
        assert bad not in out["error"] and source["password"] not in out["error"], "the password is in the error"
        assert "lasare" in out["error"] or "password" in out["error"].lower(), out["error"][:300]
        status, out = bridge.call("/rows", {"source": source, "table": "finns inte", "limit": 1})
        equal(status, 500, "a table that is not there")
        text = json.dumps(bridge.ok("/log")) + bridge.printed()
        assert bad not in text and source["password"] not in text, "a password is in the bridge's log"
        assert "Traceback" not in text, "a Python error is in the bridge's window"
        status, _out = bridge.call("/tables", {"source": source}, token="fel")
        equal(status, 401, "a wrong token")
        return out["error"][:160]

    def readonly():
        n = count()
        for sql in ("INSERT INTO serie VALUES (999998, 'x')", "WITH d AS (SELECT 1) DELETE FROM serie", "SELECT '--'; DELETE FROM serie", "SELECT * FROM serie FOR UPDATE", "SELECT '\\''; DELETE FROM serie; --'"):
            equal(bridge.call("/query", {"source": source, "sql": sql, "approved": True})[0], 403, sql)
        # What no word gives away is stopped by the read-only session.
        status, out = bridge.call("/query", {"source": source, "sql": "SELECT skriv() AS n"})
        equal(status, 500, "a function that writes (%s)" % out)
        assert "read" in out["error"].lower(), out["error"][:300]
        equal(count(), n, "rows after what was refused")

    # What a read may call that its own read-only transaction does not cover, one kind at a time (P-3203).
    where = "host=dm-postgres port=5432 dbname=kommun user=%s password=''%s''"

    def session():
        n = count()
        for b in (bridge, writer):
            status, out = b.call("/query", {"source": source, "sql": "SELECT skriv_om() AS n"})
            equal([status, count()], [500, n], "a function that asks for a session that may write (%s)" % str(out)[:300])

    def outside():
        n = count()
        ask_for = {"source": source, "sql": "SELECT dblink_exec('%s', 'INSERT INTO serie VALUES (999996, ''x'')')" % (where % (source["user"], source["password"]))}
        named = dict(ask_for, sql=ask_for["sql"].replace("dblink_exec", '"dblink_exec"'))
        got = [bridge.call("/query", dict(q, approved=True))[0] for q in (ask_for, named)] + [writer.call("/query", q)[0] for q in (ask_for, named)]
        equal([got, count()], [[403, 403, 428, 428], n], "a query with a connection of its own")
        # Approved, it reads as before, rows and all.
        rows = {"source": source, "approved": True, "sql": "SELECT * FROM dblink('%s', 'SELECT id FROM serie WHERE id = 7') AS t(id int)" % (where % (source["user"], source["password"]))}
        equal(writer.ok("/query", rows)["rows"], [[7]], "an approved read from another database")

    def account():
        # The limit of what a bridge can see: a function of the database's own that opens a connection. An account that may only read holds.
        n = count()
        only = dict(source, user="bara_las", password=ONLY[kind])
        equal(int(bridge.ok("/query", {"source": only, "sql": "SELECT count(*) AS n FROM serie"})["rows"][0][0]), n, "the account reads")
        tries = ["SELECT skriv() AS n", "SELECT skriv_om() AS n"]
        if pg:
            own = "SELECT skriv_eget('%s') AS n"
            tries += [own % (where % (source["user"], source["password"]))]
        for b in (bridge, writer):
            for sql in tries:
                equal([b.call("/query", {"source": only, "sql": sql})[0], count()], [500, n], "an account that may only read")
        equal(writer.call("/query", {"source": only, "sql": "UPDATE serie SET text = 'x' WHERE id = 3", "approved": True})[0], 500, "a write that is approved")
        if pg:
            bridge.ok("/query", {"source": source, "sql": tries[-1]})
            equal(count(), n + 1, "what an account that may write lets such a function do")
            writer.ok("/query", {"source": source, "sql": "DELETE FROM serie WHERE id = 999997", "approved": True})

    def sequence():
        at = lambda: bridge.ok("/query", {"source": source, "sql": "SELECT next_not_cached_value AS n FROM nummer"})["rows"]  # noqa: E731
        before = at()
        got = [bridge.call("/query", {"source": source, "sql": "SELECT NEXTVAL(nummer) AS n"})[0] for _ in range(2)]
        equal([got, at()], [[403, 403], before], "a sequence, whose steps are never taken back")

    def write():
        body = {"source": source, "sql": "UPDATE serie SET text = 'ändrad' WHERE id = 1"}
        equal(writer.call("/query", body)[0], 428, "without approval")
        equal(writer.ok("/query", dict(body, approved=True)), {"affected": 1}, "with approval")
        equal(bridge.ok("/query", {"source": source, "sql": "SELECT text FROM serie WHERE id = 1"})["rows"], [["ändrad"]], "the row read again")
        writer.ok("/query", dict(body, sql="UPDATE serie SET text = 'rad 1' WHERE id = 1", approved=True))

    def leaves():
        """The app goes while the database works: the bridge answers the next question at once."""
        slow = "SELECT pg_sleep(8)" if pg else "SELECT sleep(8)"
        try:
            bridge.call("/query", {"source": source, "sql": slow}, timeout=1)
            raise AssertionError("the slow question answered at once")
        except (TimeoutError, OSError):
            pass
        t0 = time.time()
        bridge.ok("/")
        equal(count(), 2500, "the next question")
        assert time.time() - t0 < 4, "the next answer took %.1f s" % (time.time() - t0)
        time.sleep(9)
        assert "Traceback" not in bridge.printed(), "the answer that nobody waits for writes an error in the bridge's window"

    def encryption():
        mode = "sslmode" if pg else "tls"
        if pg:
            status, out = bridge.call("/tables", {"source": dict(source, sslmode="require")})
            equal(status, 500, "a server without TLS and sslmode require")
            assert "ssl" in out["error"].lower(), out["error"][:300]
        else:
            bridge.ok("/tables", {"source": dict(source, tls="required")})
            status, out = bridge.call("/tables", {"source": dict(source, tls="verify_ca")})
            equal(status, 500, "a certificate that nobody has signed")
        return mode + ": " + out["error"][:200]

    check(name + "tables, with a dot, a view and åäö", tables)
    check(name + "columns", lambda: " ".join(c["name"] + ":" + c["type"] for c in bridge.ok("/columns", {"source": source, "table": "mätvärden"})["columns"]))
    check(name + "values of a table", lambda: values(bridge.ok("/rows", {"source": source, "table": "mätvärden", "limit": 10})))
    check(name + "the same through own SQL", lambda: values(bridge.ok("/query", {"source": source, "sql": "SELECT * FROM %smätvärden%s ORDER BY id" % (q, q), "limit": 10})))
    if pg:
        check(name + "an area as WKT", area)
    check(name + "limits, and an endless answer stopped", limits)
    check(name + "a percent sign in own SQL", percent)
    check(name + "wrong password, table and token", wrong)
    check(name + "write protection", readonly)
    check(name + "a function that turns the read-only session off", session)
    if pg:
        check(name + "a query with a connection of its own", outside)
    if kind == "mariadb":
        check(name + "a sequence", sequence)
    check(name + "an account that may only read", account)
    check(name + "an approved write", write)
    check(name + "encryption", encryption)
    if not ps:
        check(name + "the app leaves midway", leaves)


# What each database is reached with as any ODBC source: a connection string, or a DSN in a file that the run writes.
ODBC_DRIVERS = {"postgres": "PostgreSQL Unicode", "mariadb": "MariaDB Unicode"}


def odbc_sources(sources, folder):
    """{name: (source, password)} for the bridges' kinds odbc and dsn, against the same databases; the DSN holds no password."""
    out, ini = {}, ""
    for kind, driver in ODBC_DRIVERS.items():
        s = sources.get(kind)
        if not s:
            continue
        where = "Server=%s;Port=%s;Database=%s;" % (s["host"], s["port"], s["database"])
        out[kind + " by connection string"] = ({"kind": "odbc", "connectionString": "Driver={%s};%sUid=%s;Pwd={%s};" % (driver, where, s["user"], s["password"].replace("}", "}}"))}, s["password"])
        ini += "[prov-%s]\nDriver=%s\n%s\n" % (kind, driver, where.replace(";", "\n"))
        out[kind + " by DSN"] = ({"kind": "dsn", "dsn": "prov-" + kind, "user": s["user"], "password": s["password"]}, s["password"])
    path = pathlib.Path(folder) / "odbc.ini"
    path.write_text(ini, encoding="utf-8")
    os.environ["ODBCINI"] = str(path)
    return out


def check_any_odbc(bridge, writer, name, source, password):
    """A database through the kinds odbc and dsn, where the bridge does not know beforehand which database it is."""
    label = "%s, %s: " % (bridge.name, name)
    count = lambda: int(bridge.ok("/query", {"source": source, "sql": "SELECT count(*) AS n FROM serie"})["rows"][0][0])  # noqa: E731

    def protection():
        equal(bridge.ok("/tables", {"source": source})["protection"], "session", "tables")
        n = count()
        for b in (bridge, writer):
            status, out = b.call("/query", {"source": source, "sql": "SELECT skriv() AS n"})
            equal(status, 500, "a function that writes (%s)" % out)
            assert "read" in out["error"].lower(), out["error"][:300]
        equal(count(), n, "rows after what was refused")
        # A write that is approved gets no session that a read has left read-only.
        body = {"source": source, "sql": "UPDATE serie SET text = 'ändrad' WHERE id = 2", "approved": True}
        equal(bridge.call("/query", body)[0], 403, "a write in a read-only bridge")
        equal(writer.ok("/query", body), {"affected": 1}, "an approved write")
        equal(bridge.ok("/query", {"source": source, "sql": "SELECT text FROM serie WHERE id = 2"})["rows"], [["ändrad"]], "the row read again")
        writer.ok("/query", dict(body, sql="UPDATE serie SET text = 'rad 2' WHERE id = 2"))

    def hidden():
        bad = secret(";}")
        wrong = dict(source, connectionString=source["connectionString"].replace(password.replace("}", "}}"), bad.replace("}", "}}"))) if source["kind"] == "odbc" else dict(source, password=bad)
        status, out = bridge.call("/tables", {"source": wrong})
        equal(status, 500, "a wrong password")
        text = json.dumps(out) + json.dumps(bridge.ok("/log")) + bridge.printed()
        assert bad not in text and password not in text and "Traceback" not in text, "a password or a trace is told"
        return out["error"][:160]

    check(label + "a function that writes is stopped, an approved write is kept", protection)
    check(label + "a wrong password", hidden)


# What each database is reached with as any ODBC source: a connection string, or a DSN in a file that the run writes.
ODBC_DRIVERS = {"postgres": "PostgreSQL Unicode", "mariadb": "MariaDB Unicode"}


def odbc_sources(sources, folder):
    """{name: (source, password)} for the bridges' kinds odbc and dsn, against the same databases; the DSN holds no password."""
    out, ini = {}, ""
    for kind, driver in ODBC_DRIVERS.items():
        s = sources.get(kind)
        if not s:
            continue
        where = "Server=%s;Port=%s;Database=%s;" % (s["host"], s["port"], s["database"])
        out[kind + " by connection string"] = ({"kind": "odbc", "connectionString": "Driver={%s};%sUid=%s;Pwd={%s};" % (driver, where, s["user"], s["password"].replace("}", "}}"))}, s["password"])
        ini += "[prov-%s]\nDriver=%s\n%s\n" % (kind, driver, where.replace(";", "\n").replace("Server=", "Servername=" if kind == "postgres" else "Server="))
        out[kind + " by DSN"] = ({"kind": "dsn", "dsn": "prov-" + kind, "user": s["user"], "password": s["password"]}, s["password"])
    path = pathlib.Path(folder) / "odbc.ini"
    path.write_text(ini, encoding="utf-8")
    os.environ["ODBCINI"] = str(path)
    return out


def check_any_odbc(bridge, writer, name, source, password):
    """A database through the kinds odbc and dsn, where the bridge does not know beforehand which database it is."""
    label = "%s, %s: " % (bridge.name, name)
    count = lambda: int(bridge.ok("/query", {"source": source, "sql": "SELECT count(*) AS n FROM serie"})["rows"][0][0])  # noqa: E731

    def protection():
        equal(bridge.ok("/tables", {"source": source})["protection"], "session", "tables")
        n = count()
        for b in (bridge, writer):
            status, out = b.call("/query", {"source": source, "sql": "SELECT skriv() AS n"})
            equal(status, 500, "a function that writes (%s)" % out)
            assert "read" in out["error"].lower(), out["error"][:300]
        equal(count(), n, "rows after what was refused")
        # A write that is approved gets no session that a read has left read-only.
        body = {"source": source, "sql": "UPDATE serie SET text = 'ändrad' WHERE id = 2", "approved": True}
        equal(bridge.call("/query", body)[0], 403, "a write in a read-only bridge")
        equal(writer.ok("/query", body), {"affected": 1}, "an approved write")
        equal(bridge.ok("/query", {"source": source, "sql": "SELECT text FROM serie WHERE id = 2"})["rows"], [["ändrad"]], "the row read again")
        writer.ok("/query", dict(body, sql="UPDATE serie SET text = 'rad 2' WHERE id = 2"))

    def hidden():
        bad = secret(";}")
        wrong = dict(source, connectionString=source["connectionString"].replace(password.replace("}", "}}"), bad.replace("}", "}}"))) if source["kind"] == "odbc" else dict(source, password=bad)
        status, out = bridge.call("/tables", {"source": wrong})
        equal(status, 500, "a wrong password")
        text = json.dumps(out) + json.dumps(bridge.ok("/log")) + bridge.printed()
        assert bad not in text and password not in text and "Traceback" not in text, "a password or a trace is told"
        return out["error"][:160]

    def read():
        pg = "postgres" in name
        q = '"' if pg else "`"
        got = {t["name"]: t["type"] for t in bridge.ok("/tables", {"source": source})["tables"]}
        odd = ("public." if pg else "kommun.") + 'konstigt.namn; "x"'
        want = {"mätvärden": "TABLE", "serie": "TABLE", "vy": "VIEW", odd: "TABLE", **({"plan.områden": "TABLE"} if pg else {})}
        equal({k: got.get(k) for k in want}, want, "tables among %s" % got)
        equal(bridge.ok("/rows", {"source": source, "table": odd, "limit": 5})["rows"], [[5]], "the table with a dot, a semicolon and quotes in its name")
        if pg:
            equal(bridge.ok("/rows", {"source": source, "table": "plan.områden", "limit": 5})["rows"][0][0], 1, "a table in another schema")
        out = bridge.ok("/rows", {"source": source, "table": "serie", "limit": 1000})
        equal([len(out["rows"]), out["truncated"], out["protection"]], [1000, True, "session"], "a limit")
        kinds = {c["name"]: c["type"] for c in bridge.ok("/columns", {"source": source, "table": "serie"})["columns"]}
        equal(set(kinds), {"id", "text"}, "columns")
        out = bridge.ok("/query", {"source": source, "sql": "SELECT id, namn, antal, stort, andel, dag, tomt FROM %smätvärden%s ORDER BY id" % (q, q)})
        row = out["rows"][0]
        equal([row[1], row[2], row[3], float(row[4]), str(row[5])[:10], row[6]], [NAME, 42, str(BIG), 0.094, "2024-02-29", None], "values")
        equal(out["rows"][1][1], '日本 – "€"', "the second row")
        return " ".join(c["name"] + ":" + c["type"] for c in out["columns"])

    check(label + "tables, quotes, a limit and values", read)
    check(label + "a function that writes is stopped, an approved write is kept", protection)
    check(label + "a wrong password", hidden)


def check_sqlite_odbc(bridge, path):
    """SQLite's ODBC driver: a database without read-only sessions, whose reads run in a transaction that is rolled back."""
    source = {"kind": "odbc", "connectionString": "Driver={SQLite3};Database=%s;" % path}
    if not os.path.exists(path):
        with contextlib.closing(sqlite3.connect(path)) as cn:
            cn.execute("CREATE TABLE kommuner (kod TEXT, namn TEXT, folkmangd INTEGER)")
            cn.executemany("INSERT INTO kommuner VALUES (?, ?, ?)", KOMMUNER)
            cn.commit()

    def read():
        out = bridge.ok("/tables", {"source": source})
        equal([[t["name"] for t in out["tables"]], out["protection"]], [["kommuner"], "rollback"], "tables")
        out = bridge.ok("/rows", {"source": source, "table": "kommuner", "limit": 10})
        equal([out["rows"], out["protection"]], [[list(k) for k in KOMMUNER], "rollback"], "rows")

    check(bridge.name + ", sqlite by connection string: read in a transaction that is rolled back", read)


def check_mongo(bridge, writer, source):
    def read():
        equal([t["name"] for t in bridge.ok("/tables", {"source": source})["tables"]], ["mätvärden", "serie"], "collections")
        out = bridge.ok("/rows", {"source": source, "table": "mätvärden", "limit": 10})
        row = dict(zip([c["name"] for c in out["columns"]], out["rows"][0]))
        equal([row["namn"], row["antal"], row["stort"], row["andel"], row["tid"], row["ja"], row["tomt"], row["lista"]], [NAME, 42, str(BIG), 0.094, "2024-02-29T12:00:00", True, None, "[1, 2]"], "values")
        equal(json.loads(row["plats"]), {"typ": "Point", "stort": BIG}, "nested")

    def limits():
        out = bridge.ok("/rows", {"source": source, "table": "serie", "limit": 100, "filter": '{"_id": {"$gt": 2000}}'})
        equal([len(out["rows"]), out["truncated"], out["rows"][0][0]], [100, True, 2001], "find with a filter")
        out = bridge.ok("/query", {"source": source, "sql": '{"aggregate": "serie", "pipeline": [{"$group": {"_id": null, "n": {"$sum": 1}}}]}'})
        equal(out["rows"], [[None, 2500]], "aggregate")

    def protection():
        copy = {"source": source, "sql": '{"aggregate": "serie", "pipeline": [{"$limit": 2}, {"$out": "kopia"}]}', "approved": True}
        equal(bridge.call("/query", copy)[0], 403, "$out in a read-only bridge")
        equal(bridge.call("/query", {"source": source, "sql": '{"find": "serie", "filter": {"$where": "true"}}'})[0], 403, "JavaScript")
        writer.ok("/query", copy)
        equal(len(bridge.ok("/rows", {"source": source, "table": "kopia", "limit": 5})["rows"]), 2, "the copy")
        bad = secret()
        wrong = source["uri"].replace(source["uri"].split(":")[2].split("@")[0], bad)
        status, out = bridge.call("/tables", {"source": {"kind": "mongodb", "uri": wrong}})
        equal(status, 500, "a wrong password")
        assert bad not in out["error"] and "uthentication" in out["error"], out["error"][:300]

    check("python, mongodb: collections and values", read)
    check("python, mongodb: a filter, a limit and a pipeline", limits)
    check("python, mongodb: write protection, JavaScript and a wrong password", protection)


# ---- SQL Server ----
SQLSERVER = ["CREATE DATABASE kommun", """CREATE TABLE [mätvärden] (id int PRIMARY KEY, namn nvarchar(50), antal int, stort bigint, andel decimal(10,4), dag date, tid datetime2(0), klocka time(0), ja bit, tomt nvarchar(5),
  geom geometry, plats geography, gren hierarchyid, nyckel uniqueidentifier, bytes varbinary(10))""",
             """INSERT INTO [mätvärden] VALUES (1, N'%s', 42, %d, 0.0940, '2024-02-29', '2024-02-29T12:00:00', '08:05:00', 1, NULL, geometry::STGeomFromText('POINT(674032 6580821.25)', 3006),
  geography::STGeomFromText('POINT(18.07 59.33)', 4326), '/1/2/', '7d444840-9dc0-11d1-b245-5ffdce74fad2', 0x0102), (2, N'日本 – "€"', -1, 7, -12.5, '1700-01-01', '1999-12-31T23:59:59', '23:59:59', 0, NULL, NULL, NULL, NULL, NULL, NULL)""" % (NAME, BIG),
             "CREATE TABLE [konstigt.namn; ]]x] (a int)", "INSERT INTO [konstigt.namn; ]]x] VALUES (5)", "CREATE SCHEMA [plan]", "CREATE TABLE [plan].[områden] (id int)", "INSERT INTO [plan].[områden] VALUES (1)",
             "CREATE TABLE serie (id int PRIMARY KEY, text varchar(20))", "INSERT INTO serie SELECT TOP 2500 row_number() OVER (ORDER BY (SELECT NULL)), 'rad' FROM sys.all_columns a CROSS JOIN sys.all_columns b",
             "CREATE VIEW vy AS SELECT id, namn FROM [mätvärden]", "CREATE SEQUENCE nummer AS int START WITH 1"]


def check_sqlserver(bridge, writer, how, source):
    label = "%s, sqlserver %s: " % (bridge.name, how)

    def read():
        out = bridge.ok("/tables", {"source": source})
        got = {t["name"]: t["type"] for t in out["tables"]}
        want = {"mätvärden": "TABLE", "serie": "TABLE", "vy": "VIEW", "plan.områden": "TABLE", "dbo.konstigt.namn; ]x": "TABLE"}
        equal({k: got.get(k) for k in want}, want, "tables among %s" % str(got)[:400])
        equal([n for n in got if re.match(r"(sys|INFORMATION_SCHEMA)\.", n)], [], "the server's own views are left out")
        equal(out["protection"], "rollback", "protection")
        for table, first in (("dbo.konstigt.namn; ]x", 5), ("plan.områden", 1)):
            equal(bridge.ok("/rows", {"source": source, "table": table, "limit": 5})["rows"], [[first]], table)
        out = bridge.ok("/rows", {"source": source, "table": "serie", "limit": 1000})
        equal([len(out["rows"]), out["truncated"], out["protection"]], [1000, True, "rollback"], "a limit")
        return "%d tables and views" % len(got)

    def values():
        out = bridge.ok("/rows", {"source": source, "table": "mätvärden", "limit": 10})
        row = dict(zip([c["name"] for c in out["columns"]], out["rows"][0]))
        equal([row["namn"], row["antal"], row["stort"], float(row["andel"]), str(row["dag"])[:10], row["tid"], row["klocka"], row["ja"], row["tomt"]], [NAME, 42, str(BIG), 0.094, "2024-02-29", "2024-02-29T12:00:00", "08:05:00", True, None], "values")
        equal([row["geom"], row["plats"], row["gren"], str(row["nyckel"]).lower(), row["bytes"]], ["SRID=3006;POINT (674032 6580821.25)", "SRID=4326;POINT (18.07 59.33)", "/1/2/", "7d444840-9dc0-11d1-b245-5ffdce74fad2", "AQI="], "SQL Server's own")
        equal([out["rows"][1][1], out["rows"][1][3], out["rows"][1][10]], ['日本 – "€"', "7", None], "the second row")
        columns = bridge.ok("/columns", {"source": source, "table": "mätvärden"})["columns"]
        equal([c["name"] for c in columns], list(row), "columns")
        return " ".join("%s:%s" % (c["name"], c["type"]) for c in columns)

    def writes():
        body = {"source": source, "sql": "UPDATE serie SET text = 'ändrad' WHERE id = 1"}
        equal(bridge.call("/query", dict(body, approved=True))[0], 403, "a read-only bridge")
        for sql in ("SELECT * INTO kopia FROM serie", "SELECT 1; DELETE FROM serie", "EXEC sp_who"):
            equal(bridge.call("/query", {"source": source, "sql": sql, "approved": True})[0], 403, sql)
        equal(writer.call("/query", body)[0], 428, "without approval")
        equal(writer.ok("/query", dict(body, approved=True)), {"affected": 1}, "with approval")
        equal(bridge.ok("/query", {"source": source, "sql": "SELECT text, 7 % 4 AS rest FROM serie WHERE id = 1"})["rows"], [["ändrad", 3]], "read again")

    # What the transaction that is rolled back does not cover (P-3203).
    def ended():
        denied = lambda: bridge.ok("/query", {"source": source, "sql": "SELECT count(*) AS n FROM sys.database_permissions WHERE state = 'D'"})["rows"]  # noqa: E731
        before = denied()
        tries = ("SELECT 1 AS n COMMIT DENY SELECT ON vy TO public", "SELECT 1 AS n COMMIT", "SELECT 1 AS n ROLLBACK", "SELECT 1 AS n DBCC USEROPTIONS")
        got = [bridge.call("/query", {"source": source, "sql": sql, "approved": True})[0] for sql in tries] + [writer.call("/query", {"source": source, "sql": tries[0]})[0]]
        equal([got, denied()], [[403] * 4 + [428], before], "a query that ends its transaction")

    def sequence():
        at = lambda: bridge.ok("/query", {"source": source, "sql": "SELECT CAST(current_value AS int) AS n FROM sys.sequences WHERE name = 'nummer'"})["rows"]  # noqa: E731
        before = at()
        got = [bridge.call("/query", {"source": source, "sql": sql, "approved": True})[0] for sql in ("SELECT NEXT VALUE FOR nummer AS n", "SELECT NEXT /* x */ VALUE FOR nummer AS n")]
        equal([got, at()], [[403, 403], before], "a sequence, whose steps are never taken back")
        equal(len(writer.ok("/query", {"source": source, "sql": "SELECT NEXT VALUE FOR nummer AS n", "approved": True})["rows"]), 1, "an approved step gives its number")

    def outside():
        tries = ("SELECT * FROM OPENQUERY(annan, 'SELECT 1 AS n')", "SELECT * FROM OPENROWSET('MSOLEDBSQL', 'Server=annan;', 'SELECT 1 AS n') AS t", "SELECT * FROM OPENDATASOURCE('MSOLEDBSQL', 'Server=annan;').kommun.dbo.serie")
        equal([bridge.call("/query", {"source": source, "sql": sql, "approved": True})[0] for sql in tries] + [writer.call("/query", {"source": source, "sql": sql})[0] for sql in tries], [403] * 3 + [428] * 3, "a query with a connection of its own")

    check(label + "a query that ends its transaction", ended)
    check(label + "a sequence", sequence)
    check(label + "a query with a connection of its own", outside)
    check(label + "tables, schemas and a limit", read)
    check(label + "values, geometry and columns", values)
    check(label + "write protection and an approved write", writes)


class Doorway:
    """The first steps of SQL Server's protocol (MS-TDS: PRELOGIN and TLS) at an address of the network, with a certificate that nobody has
    signed, up to the login: LocalDB answers this computer only. `seen` holds how each login came, "plain" or "encrypted"."""

    def __init__(self, folder):
        cert, key = pathlib.Path(folder, "cert.pem"), pathlib.Path(folder, "key.pem")
        tool = shutil.which("openssl") or str(pathlib.Path(os.environ.get("ProgramFiles", "C:/Program Files"), "Git/usr/bin/openssl.exe"))
        subprocess.run([tool, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=prov.example", "-keyout", str(key), "-out", str(cert)], check=True, capture_output=True, timeout=120)
        self.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.context.maximum_version = ssl.TLSVersion.TLSv1_2
        self.context.load_cert_chain(cert, key)
        self.seen, self.sock = [], socket.socket()
        host = socket.gethostbyname(socket.gethostname())
        self.sock.bind((host, 0))
        self.sock.listen(8)
        self.server = "tcp:%s,%d" % (host, self.sock.getsockname()[1])
        threading.Thread(target=self.serve, daemon=True).start()

    def serve(self):
        while True:
            try:
                client = self.sock.accept()[0]
            except OSError:
                return
            threading.Thread(target=self.meet, args=(client,), daemon=True).start()

    @staticmethod
    def message(stream):
        """A message of one or more packets: (type, content)."""
        kind, content = 0, b""
        while True:
            head = stream.read(8)
            if len(head) < 8:
                raise ConnectionError("closed")
            kind = head[0]
            content += stream.read(int.from_bytes(head[2:4], "big") - 8)
            if head[1] & 1:
                return kind, content

    @staticmethod
    def packets(kind, content):
        parts = [content[i:i + 4000] for i in range(0, len(content), 4000)]
        return b"".join(bytes([kind, 1 if n == len(parts) - 1 else 0]) + (len(part) + 8).to_bytes(2, "big") + bytes([0, 0, n + 1, 0]) + part for n, part in enumerate(parts))

    def meet(self, client):
        try:
            with client, client.makefile("rb") as stream:
                client.settimeout(30)
                _, asked = self.message(stream)
                options, at = {}, 0
                while asked[at] != 255:
                    start, size = int.from_bytes(asked[at + 1:at + 3], "big"), int.from_bytes(asked[at + 3:at + 5], "big")
                    options[asked[at]] = asked[start:start + size]
                    at += 5
                wants = options.get(1, b"\x02")[0] in (1, 3)  # ENCRYPT_ON or ENCRYPT_REQ
                parts = [(0, bytes([15, 0, 8, 0, 0, 0])), (1, b"\x01" if wants else b"\x02"), (2, b"\0"), (3, b""), (4, b"\0")]
                head, body, start = b"", b"", 5 * len(parts) + 1
                for token, value in parts:
                    head += bytes([token]) + (start + len(body)).to_bytes(2, "big") + len(value).to_bytes(2, "big")
                    body += value
                client.sendall(self.packets(4, head + b"\xff" + body))
                if not wants:
                    if self.message(stream)[0] == 16:
                        self.seen.append("plain")
                    return
                come, go = ssl.MemoryBIO(), ssl.MemoryBIO()
                tls = self.context.wrap_bio(come, go, server_side=True)
                while True:
                    try:
                        tls.do_handshake()
                        done = True
                    except ssl.SSLWantReadError:
                        done = False
                    if go.pending:
                        client.sendall(self.packets(18, go.read()))
                    if done:
                        break
                    come.write(self.message(stream)[1])
                # From here the packets lie within TLS, and not the other way round.
                while True:
                    try:
                        first = tls.read(1)
                        break
                    except ssl.SSLWantReadError:
                        more = stream.read1(65536)
                        if not more:
                            return
                        come.write(more)
                if first == b"\x10":
                    self.seen.append("encrypted")
        except (OSError, ConnectionError, IndexError):
            pass  # the bridge went away, as it does from a certificate it cannot check

    def stop(self):
        self.sock.close()


def check_encryption(bridge, how, door, other, trusting):
    """`other`: a server on another computer as the form or a string of one's own gives it; `trusting`: with the choice to trust its certificate."""
    label = "%s, sqlserver %s: " % (bridge.name, how)

    def refused():
        del door.seen[:]
        status, out = bridge.call("/tables", {"source": other})
        equal([status, door.seen, bool(re.search("certifikat kunde inte", str(out.get("error"))))], [500, [], True], "a certificate that nobody has signed, on another computer: %s" % str(out)[:600])
        return out["error"][-250:]

    def trusted():
        del door.seen[:]
        status, out = bridge.call("/tables", {"source": trusting})
        equal([status, sorted(set(door.seen))], [500, ["encrypted"]], "the login comes encrypted when the certificate is trusted by choice: %s" % str(out)[:600])

    check(label + "a certificate that cannot be checked is refused before the login", refused)
    check(label + "the choice to trust it still encrypts", trusted)


def sqlserver():
    """SQL Server Express LocalDB where the computer already has it, as GitHub's Windows machines do: nothing is fetched or installed.
    Windows PowerShell's SqlClient, and Microsoft's ODBC driver when it is there, through both bridges."""
    found = sorted(pathlib.Path(os.environ.get("ProgramFiles", "C:/Program Files"), "Microsoft SQL Server").glob("*/Tools/Binn/SqlLocalDB.exe"), key=lambda p: int(p.parts[-4]))
    if not found:
        say("  skipped: LocalDB is not on this computer")
        return 0
    tool, name = str(found[-1]), "dataspatium-prov"
    run = lambda *a: subprocess.run([tool, *a], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=300)  # noqa: E731
    bridges = []
    try:
        made = [run("create", name), run("start", name)]
        say("  %s: %s" % (tool, " ".join(m.stdout.decode("utf-8", "replace").strip() for m in made)))
        ps = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "tools/db-bridge.ps1")]
        for argv, kind in ((ps, "powershell"), ([sys.executable, "-I", str(ROOT / "tools/db_bridge.py")], "python")):
            check(kind + " bridge starts", lambda: bridges.append((Bridge(kind, argv), Bridge(kind, argv, write=True))))
        server = "(localdb)\\" + name
        source = {"kind": "sqlserver", "server": server, "database": "kommun"}
        powershell = next(p for p in bridges if p[0].name == "powershell")

        def fill():
            for i, sql in enumerate(SQLSERVER):
                powershell[1].ok("/query", {"source": source if i else {"kind": "sqlserver", "server": server}, "sql": sql, "approved": True})

        check("start and fill sqlserver", fill)
        check_sqlserver(*powershell, "through SqlClient", source)

        def wrong():
            bad = secret(";}")
            status, out = powershell[0].call("/tables", {"source": dict(source, user="lasare", password=bad)})
            equal(status, 500, "a wrong password")
            assert bad not in json.dumps(out) + powershell[0].printed() and "lasare" in out["error"], out["error"][:300]

        def scrubbed():
            # The server repeats the user's name: a name that is also a secret of the source's address shows what the bridge cuts out (P-3205).
            key, pw = secret(), secret()
            for uri in ("mongodb://a.example/kommun?tls=true&tlsCertificateKeyFilePassword=" + key, "mongodb://lasare:%s@a.example/kommun" % key, "mongodb://a.example/?authMechanismProperties=AWS_SESSION_TOKEN:" + key):
                status, out = powershell[0].call("/tables", {"source": dict(source, user=key, password=pw, uri=uri)})
                equal([status, key in json.dumps(out) + powershell[0].printed(), "***" in out["error"]], [500, False, True], uri.split("?")[0])

        check("powershell, sqlserver through SqlClient: a wrong password", wrong)
        check("powershell: the secrets of an address are cut out", scrubbed)
        try:
            import pyodbc  # type: ignore
            drivers = sorted(d for d in pyodbc.drivers() if d.startswith("ODBC Driver"))
        except ImportError:
            drivers = []
        if not drivers:
            say("  skipped: no ODBC driver for SQL Server that knows LocalDB, or no pyodbc")
        for reader, writer in bridges if drivers else ():
            check_sqlserver(reader, writer, "through " + drivers[-1], {"kind": "odbc", "connectionString": "Driver={%s};Server=%s;Database=kommun;Trusted_Connection=yes;" % (drivers[-1], server)})
        with tempfile.TemporaryDirectory() as folder:
            door = Doorway(folder)
            at = {"kind": "sqlserver", "server": door.server, "database": "kommun", "user": "lasare", "password": secret()}
            check_encryption(powershell[0], "through SqlClient", door, at, dict(at, tls="trust"))
            for reader, _ in bridges if drivers else ():
                text = "Driver={%s};Server=%s;Database=kommun;Uid=lasare;Pwd=%s;" % (drivers[-1], door.server, secret())
                check_encryption(reader, "through " + drivers[-1], door, {"kind": "odbc", "connectionString": text}, {"kind": "odbc", "connectionString": text + "TrustServerCertificate=yes;"})
            door.stop()
    finally:
        for pair in bridges:
            for b in pair:
                b.stop()
                if RESULT["fail"]:
                    say("===== %s bridge\n%s" % (b.name, b.printed()[-1500:]))
        run("stop", name, "-k")
        run("delete", name)
    say("===== sqlserver: pass=%d fail=%d" % (RESULT["pass"], RESULT["fail"]))
    return 1 if RESULT["fail"] else 0


# ---- the page ----
def page(config):
    """tests/databases-live.test.js in Chromium from a folder; it reads what it needs from an address that only this computer has."""
    body = json.dumps(config).encode("utf-8")
    key = "/" + secrets.token_urlsafe(12)

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            self.send_response(200 if self.path == key else 404)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body if self.path == key else b"{}")

        def log_message(self, *_args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    where = urllib.parse.quote("http://127.0.0.1:%d%s" % (server.server_address[1], key), safe="")
    run = subprocess.run(["bash", "tools/run-tests.sh", "--browsers", "chromium", "--timeout", "900", "--url", "tests/index.html?files=databases-live&databases=" + where], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    server.shutdown()
    say(run.stdout.decode("utf-8", "replace"))
    if run.returncode:
        for log in sorted(pathlib.Path(tempfile.gettempdir()).glob("dm-tests-*/*/chromium/chromium.log")):
            say("===== the end of the browser's log\n" + log.read_text(encoding="utf-8", errors="replace")[-2500:])
        raise AssertionError("the page part ended with code %d" % run.returncode)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--only", default="", help="names of databases, with commas between them: " + ", ".join(IMAGES))
    p.add_argument("--no-page", action="store_true")
    p.add_argument("--sqlserver", action="store_true", help="only SQL Server, in the LocalDB that a Windows computer already has (no Docker)")
    args = p.parse_args()
    if args.sqlserver:
        return sqlserver()
    if not shutil.which("docker"):
        print("Docker is needed for this check.")
        return 2
    names = [n for n in IMAGES if not args.only or n in args.only.split(",")]
    if args.no_page:
        names = [n for n in names if n not in HTTP_ONLY and n != "neo4j"]
    if ("postgrest" in names or "postgraphile" in names) and "postgres" not in names:
        names.append("postgres")
    dbs, bridges = Databases(names), []
    dbs.down()
    try:
        dbs.up()
        kinds = {"python": [sys.executable, "-I", "tools/db_bridge.py"]}
        if shutil.which("pwsh") and shutil.which("odbcinst"):
            kinds["powershell"] = ["pwsh", "-NoProfile", "-File", "tools/db-bridge.ps1"]
        else:
            say("  the PowerShell bridge is left out: pwsh or unixODBC is not here")
        os.chdir(ROOT)
        folder = tempfile.TemporaryDirectory()
        odbc = odbc_sources(dbs.sources, folder.name) if shutil.which("odbcinst") else {}
        config = {"bridges": [], "sources": dbs.sources, "http": dbs.http, "name": NAME, "big": str(BIG), "long": str(LONG)}
        for name, argv in kinds.items():
            pair = []

            def begin():
                pair.extend([Bridge(name, argv), Bridge(name, argv, write=True)])
                bridges.extend(pair)
                info = pair[0].ok("/")
                return "version %s, %s" % (info["version"], {k: v["version"] for k, v in info["drivers"].items() if v["ok"]})

            check(name + " bridge starts", begin)
            if len(pair) < 2:
                continue
            for kind in ("postgres", "mysql", "mariadb"):
                if kind in dbs.sources:
                    source = dict(dbs.sources[kind])
                    if name == "powershell" and kind == "mysql":
                        source["tls"] = "required"  # the runner has only MariaDB's ODBC driver, which signs in to MySQL 8 over TLS alone
                    check_sql(pair[0], pair[1], kind, source)
            for title, (source, password) in odbc.items():
                check_any_odbc(pair[0], pair[1], title, source, password)
            for title, (source, password) in odbc.items():
                check_any_odbc(pair[0], pair[1], title, source, password)
            if odbc:
                check_sqlite_odbc(pair[0], os.path.join(folder.name, "kommuner.sqlite"))
            if name == "python" and "mongodb" in dbs.sources:
                check_mongo(pair[0], pair[1], dbs.sources["mongodb"])
            config["bridges"].append({"name": name, "url": pair[0].base, "token": pair[0].token})
        if not args.no_page:
            check("the app's own modules in Chromium", lambda: page(config))
    finally:
        for b in bridges:
            b.stop()
        if RESULT["fail"]:
            for n in (x for x in names if IMAGES[x][0]):
                say("===== the end of %s's log\n%s" % (n, docker("logs", "--tail", "12", "dm-" + n, ok=False)[1][-2500:]))
            for b in bridges:
                say("===== %s bridge\n%s" % (b.name, b.printed()[-2500:]))
        dbs.down()
    say("===== databases: pass=%d fail=%d" % (RESULT["pass"], RESULT["fail"]))
    return 1 if RESULT["fail"] else 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
