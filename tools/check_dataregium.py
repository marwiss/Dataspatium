#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Tries the app against a real Dataregium, started in containers for the run and removed afterwards.

The server is the released image in tier 2 (bim-gis, its own default) with PostgreSQL (PostGIS) alone beside it, named by their digest and
reached on 127.0.0.1 only. With --graph it is a server of tier 3 with Neo4j too, and only what needs its graph is tried (P-2274). Every password is made in the run, goes to the containers through their environment and is cut out of every line that is written
(the helpers are those of tools/check_databases.py). The people are the server's own seed with a password of the run. The app is served
from the repository on this computer and runs in Chrome: tests/opencde-tasks-live.test.js with several people at once, whose first
sign-in goes through the browser's own popup, which this script fills in as a person would, the geodata part of
tests/opencde-geo-live.test.js, and with a second server under a name that is not this computer's a model with a copy on each
(tests/opencde-homes-live.test.js, P-2333; the name has to lead to 127.0.0.1, which the hosts file of the machine says). Proposals with names of persons run by themselves with the app's Python (P-1923). Logga in igen in the
administration is tried in Firefox, which blocks a window nobody pressed for (P-1432, tests/opencde-again-live.test.js). Never point it at a server that others use: it takes no address.

  python tools/check_dataregium.py                 every part (Docker, Chrome, httpx and websocket-client)
  python tools/check_dataregium.py --only tasks    one of them: tasks, clash, geo, homes, names, runs, bcf21, again, patch, history, signin
  python tools/check_dataregium.py --large 300     only a model of 300 MB, changed and checked on the server (P-2108)
  python tools/check_dataregium.py --graph         instead what belongs to tier 3, with Neo4j

Exit code: 0 all passed, 1 something failed, 2 no Docker.
"""
from __future__ import annotations

import argparse
import base64
import functools
import hashlib
import http.server
import importlib.util
import json
import os
import pathlib
import re
import shutil
import socket
import socketserver
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
spec = importlib.util.spec_from_file_location("check_databases", HERE / "check_databases.py")
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

NET = "dataspatium-dataregium"
SERVER = "ghcr.io/marwiss/dataregium@sha256:e168caca21ce0d5a1f5ef7e59794ba5086dbad5b281b5a6ef1ce5fbbbf8b0873"  # 0.5.11
STORE = "postgis/postgis@sha256:894f570c0cf0664ed5576a8fd5d5bfb8fb1b19d592885b686c3a88c8bd90c41f"  # 17-3.5-alpine, as the server's own compose file
GRAPH = base.IMAGES["neo4j"][0]
CDE = "http://127.0.0.1:8000"
APP = "http://127.0.0.1:8080"
HELPER = "http://127.0.0.1:8094"
# The same page to the server on 127.0.0.1 from another site, as a browser counts sites.
ELSEWHERE = "http://localhost:8080"
DEBUG = 9333
BIDI = 9334
# The second server, which the app is to take for one on the net: over TLS, as the app's own policy asks of every server that is not this
# computer's, with a certificate made for the run, which only this run's Chrome and helper are told of.
NET_CDE = "https://delad.test:8443"
NET_PORT = 8001
NET_HELPER = "http://127.0.0.1:8095"
NAMES = ("dm-cde", "dm-store", "dm-graph", "dm-net")


def run(name, image, env, *args, command=()):
    """A container on the run's network; the values of its environment go through docker's own environment."""
    base.docker("run", "-d", "--name", name, "--network", NET, *[x for k in env for x in ("-e", k)], *args, image, *command, env=env, timeout=1200)


def up(graph=False, more={}):
    """The server with its database, and in tier 3 with the graph's too, seeded; gives the password of its people and the app's client id."""
    base.docker("network", "create", NET)
    store, people = base.secret(), base.secret()
    run("dm-store", STORE, {"POSTGRES_USER": "opencde", "POSTGRES_DB": "opencde", "POSTGRES_PASSWORD": store}, "--network-alias", "store")
    # Tier 2 has the BIM functions without IFC-DB; tier 3 has them with it. The switch of the clash check has IFC-DB's name in both.
    level = {"DATAREGIUM_TIER": "bim-gis", "DATAREGIUM_BIM_ENABLED": "true", "DATAREGIUM_IFC_RUNS_ENABLED": "true", **more}
    if graph:
        word = base.secret()
        run("dm-graph", GRAPH, {"NEO4J_AUTH": "neo4j/" + word, "NEO4J_dbms_security_auth__minimum__password__length": "16", "NEO4J_server_memory_heap_initial__size": "512m",
                                "NEO4J_server_memory_heap_max__size": "1g", "NEO4J_server_memory_pagecache_size": "256m"}, "--network-alias", "graph", "-p", "127.0.0.1:27475:7474")
        level = {"DATAREGIUM_TIER": "experimental", "DATAREGIUM_IFC_DB_ENABLED": "true",
                 "DATAREGIUM_GRAPH_DIALECT": "neo4j", "DATAREGIUM_GRAPH_URI": "bolt://graph:7687", "DATAREGIUM_GRAPH_USER": "neo4j", "DATAREGIUM_GRAPH_PASSWORD": word}
    base.wait("the store", lambda: base.docker("exec", "dm-store", "pg_isready", "-h", "127.0.0.1", "-U", "opencde", ok=False)[0] == 0)
    if graph:
        base.wait("the graph", lambda: base.ask("GET", "http://127.0.0.1:27475/", timeout=5)[0] == 200)
    return people, serve("dm-cde", CDE, 8000, "opencde", store, people, level), store, level


def serve(name, address, port, database, store, people, level):
    """A server in a container of its own, on its own database at the store, seeded with the people; gives the app's client id there."""
    run(name, SERVER, {
        **level, "DATAREGIUM_ENVIRONMENT": "development", "DATAREGIUM_PUBLIC_URL": address, "DATAREGIUM_SECRET_KEY": base.secret() + base.secret(),
        "DATAREGIUM_STORE_URL": "postgresql://opencde@store:5432/" + database, "DATAREGIUM_STORE_PASSWORD": store,
        "DATAREGIUM_IFC_DB_CLASH_ENABLED": "true", "DATAREGIUM_CORS_ORIGINS": '["*"]', "DATAREGIUM_TRUSTED_PROXIES": '["127.0.0.1"]',
        "DATAREGIUM_ALLOW_LOCALHOST_REDIRECTS": "true", "DATAREGIUM_DYNAMIC_CLIENT_REGISTRATION": "true", "DATAREGIUM_TWO_STEP_FOR_ALL": "false", "DATAREGIUM_TWO_STEP_FOR_ADMINS": "false",
        "DATAREGIUM_GIT_ENABLED": "true", "DATAREGIUM_GIT_REMOTES_ENABLED": "true", "DATAREGIUM_GIT_REMOTE_HOSTS": '["example.com"]', "DATAREGIUM_REQUEST_LOG_ENABLED": "true", "DATAREGIUM_RATE_LIMITS_ENABLED": "false", "DATAREGIUM_MODULES": '["cde","geo"]',
        "DATAREGIUM_LOG_JSON": "false", "DATAREGIUM_DATA_DIR": "/data",
    }, "-p", "127.0.0.1:%d:8000" % port, "-v", "/data", command=("serve", "--host", "0.0.0.0", "--port", "8000"))
    base.wait("the server " + name, lambda: base.ask("GET", "http://127.0.0.1:%d/readyz" % port, timeout=5)[0] == 200)
    # The seed prints the people it made: its output is not written.
    base.docker("exec", "-e", "SEED", name, "sh", "-c", 'dataregium seed --password "$SEED"', env={"SEED": people})
    made = base.docker("exec", name, "dataregium", "client", "create", "Dataspatium", "--public", "--redirect-uri", APP + "/oauth-callback.html")[1]
    found = re.search(r"client_id (\S+)", made)
    if not found:
        raise RuntimeError("the client was not made: " + made[-300:])
    return found.group(1)


def project(name):
    """A project for one person at the server, who manages it; gives its name."""
    made = base.docker("exec", "dm-cde", "dataregium", "project", "create", name)[1]
    found = re.search(r"([0-9a-f]{8}-[0-9a-f-]{27})", made)
    if not found:
        raise RuntimeError("the project was not made: " + made[-300:])
    base.docker("exec", "dm-cde", "dataregium", "user", "grant", "officer", found.group(1), "manager")
    return name


def second(people, store, level):
    """The server that the app takes for one on the net; gives the app's client id there."""
    host = urllib.parse.urlsplit(NET_CDE).hostname
    if socket.gethostbyname(host) != "127.0.0.1":
        raise RuntimeError("the hosts file does not lead %s to this computer" % host)
    base.docker("exec", "-e", "PGPASSWORD", "dm-store", "createdb", "-h", "127.0.0.1", "-U", "opencde", "-T", "template_postgis", "delad", env={"PGPASSWORD": store})
    return serve("dm-net", NET_CDE, NET_PORT, "delad", store, people, level)


def certificate(folder):
    """A certificate for the second server's name, for this run alone: its file, its key's and the mark of its key that Chrome takes."""
    cert, key = os.path.join(folder, "cert.pem"), os.path.join(folder, "key.pem")
    host = urllib.parse.urlsplit(NET_CDE).hostname
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=" + host, "-addext", "subjectAltName=DNS:" + host, "-keyout", key, "-out", cert], check=True, capture_output=True)
    public = subprocess.run(["openssl", "x509", "-in", cert, "-noout", "-pubkey"], check=True, capture_output=True).stdout
    der = subprocess.run(["openssl", "pkey", "-pubin", "-outform", "der"], input=public, check=True, capture_output=True).stdout
    return cert, key, base64.b64encode(hashlib.sha256(der).digest()).decode("ascii")


class Tls(socketserver.ThreadingTCPServer):
    """What stands before the second server and speaks TLS with the browser: every byte goes on as it is."""

    allow_reuse_address, daemon_threads = True, True

    def __init__(self, cert, key):
        self.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.context.load_cert_chain(cert, key)
        super().__init__(("127.0.0.1", urllib.parse.urlsplit(NET_CDE).port), Through)
        threading.Thread(target=self.serve_forever, daemon=True).start()


class Through(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with self.server.context.wrap_socket(self.request, server_side=True) as here, socket.create_connection(("127.0.0.1", NET_PORT)) as there:
                back = threading.Thread(target=self.carry, args=(there, here), daemon=True)
                back.start()
                self.carry(here, there)
                back.join(60)
        except OSError:
            pass  # the browser let the connection go

    @staticmethod
    def carry(a, b):
        try:
            while True:
                data = a.recv(65536)
                if not data:
                    break
                b.sendall(data)
            b.shutdown(socket.SHUT_WR)
        except OSError:
            pass


def down():
    for name in NAMES:
        base.docker("rm", "-f", "-v", name, ok=False)
    base.docker("network", "rm", NET, ok=False)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class Popup(threading.Thread):
    """The person at the sign-in window: finds the server's page among Chrome's and writes the name and the password in it."""

    def __init__(self, user, password):
        super().__init__(daemon=True)
        self.user, self.password, self.stopped, self.filled, self.last = user, password, False, 0, ""

    def run(self):
        while not self.stopped:
            try:
                self.look()
            except Exception as err:  # noqa: BLE001 - no browser yet, or the page went away
                self.last = "%s: %s" % (type(err).__name__, str(err)[:200])
            time.sleep(0.5)

    def look(self):
        import websocket  # type: ignore
        pages = json.loads(base.good("GET", "http://127.0.0.1:%d/json/list" % DEBUG, timeout=5))
        for page in pages:
            if page.get("type") != "page" or not str(page.get("url", "")).startswith(CDE + "/"):
                continue
            ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=10, suppress_origin=True)
            try:
                ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"returnByValue": True, "expression": FILL % (json.dumps(self.user), json.dumps(self.password))}}))
                while True:
                    got = json.loads(ws.recv())
                    if got.get("id") == 1:
                        break
                value = ((got.get("result") or {}).get("result") or {}).get("value")
                if value == "sent":
                    self.filled += 1
                else:
                    self.last = "the page said %r" % value
            finally:
                ws.close()


FILL = """(() => {
  const name = document.querySelector('input[name="username"]'), word = document.querySelector('input[name="password"]');
  const allow = document.querySelector('button[name="decision"][value="allow"]');
  if (!name || !word || !allow || document.readyState === 'loading') return 'waiting';
  if (allow.dataset.pressed) return 'pressed';
  name.value = %s; word.value = %s; allow.dataset.pressed = '1'; allow.click();
  return 'sent';
})()"""


class Visitor(Popup):
    """A person whose browser is not signed in at the server: signs in at its own page too, saves on the upload page what is chosen there, and remembers where it was."""

    def __init__(self, user, password):
        super().__init__(user, password)
        self.did = []

    def look(self):
        import websocket  # type: ignore
        for page in json.loads(base.good("GET", "http://127.0.0.1:%d/json/list" % DEBUG, timeout=5)):
            if page.get("type") != "page" or not str(page.get("url", "")).startswith(CDE + "/"):
                continue
            ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=10, suppress_origin=True)
            try:
                ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"returnByValue": True, "expression": VISIT % (json.dumps(self.user), json.dumps(self.password))}}))
                while True:
                    got = json.loads(ws.recv())
                    if got.get("id") == 1:
                        break
                value = ((got.get("result") or {}).get("result") or {}).get("value") or "nothing"
            finally:
                ws.close()
            self.last = "the page %s said %r" % (urllib.parse.urlsplit(page["url"]).path[:40], value)
            if not value.startswith("waiting"):
                self.did.append(value)
                self.filled += 1


VISIT = r"""(() => {
  const q = (x) => document.querySelector(x), name = q('input[name="username"]'), word = q('input[name="password"]'), allow = q('button[name="decision"][value="allow"]'), save = q('button[name="action"][value="save"]');
  const press = allow || save || (word && word.form.querySelector('button')), at = location.pathname;
  if (!press && /^\/projects\/./.test(at) && document.body && !document.body.dataset.seen) { document.body.dataset.seen = '1'; return 'at the project ' + document.querySelector('h1').textContent.trim(); }
  if (!press || document.readyState === 'loading' || press.dataset.pressed) return 'waiting at ' + at;
  if (name && word) { name.value = %s; word.value = %s; }
  press.dataset.pressed = '1'; const project = q('#project_id'), said = allow ? 'allowed' : save ? 'saved in ' + (project ? project.selectedOptions[0].textContent.trim() : '-') : at === '/signin' ? 'signed in' + (new URLSearchParams(location.search).get('own') === 'true' ? ' after the page that asks once more' : ' at once') : 'pressed at ' + at;
  press.click(); return said;
})()"""


# What Firefox gets beside the runner's own settings: no settings for the sake of the remote control, which would let every window open.
FIREFOX_PREFS = """user_pref("remote.prefs.recommended", false);
user_pref("dom.disable_open_during_load", true);"""
OLD = "".join("UPDATE %s SET auth_time = to_char((now() - interval '20 minutes') AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'); " % x for x in ("access_tokens", "refresh_tokens"))


class Person(threading.Thread):
    """The person before Firefox, over WebDriver BiDi: presses where the test's page asks, makes the sign-in old, and writes in the server's window."""

    def __init__(self, user, password):
        super().__init__(daemon=True)
        self.user, self.password, self.stopped, self.filled, self.last, self.ws, self.n, self.did = user, password, False, 0, "", None, 0, set()

    def run(self):
        while not self.stopped:
            try:
                self.look()
            except Exception as err:  # noqa: BLE001 - no browser yet, or the page went away
                self.last = "%s: %s" % (type(err).__name__, str(err)[:200])
                if "BiDi" not in str(err):
                    self.ws = None
            time.sleep(0.5)

    def say(self, method, params):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        while True:
            got = json.loads(self.ws.recv())
            if got.get("id") == self.n:
                if got.get("type") == "error":
                    raise RuntimeError("BiDi %s: %s %s" % (method, got.get("error"), str(got.get("message"))[:200]))
                return got["result"]

    def value(self, context, expression):
        got = self.say("script.evaluate", {"expression": expression, "target": {"context": context}, "awaitPromise": False})
        return (got.get("result") or {}).get("value") if got.get("type") == "success" else "error"

    def look(self):
        import websocket  # type: ignore
        if not self.ws:
            self.ws = websocket.create_connection("ws://127.0.0.1:%d/session" % BIDI, timeout=20, suppress_origin=True)
            self.say("session.new", {"capabilities": {}})
        for page in self.say("browsingContext.getTree", {"maxDepth": 0})["contexts"]:
            if page["url"].startswith(CDE + "/"):
                value = self.value(page["context"], FILL % (json.dumps(self.user), json.dumps(self.password)))
                self.filled += value == "sent"
                self.last = "the page said %r" % value
            elif page["url"].startswith(APP + "/tests/"):
                wants = json.loads(self.value(page["context"], "JSON.stringify((globalThis.dmLive || {}).wants || {})") or "{}")
                if wants.get("id") and wants["id"] not in self.did:
                    self.did.add(wants["id"])
                    self.value(page["context"], "void (globalThis.dmLive.done = %s)" % json.dumps(self.do(page["context"], wants)))

    def do(self, context, wants):
        if wants["what"] == "old":
            code, out = base.docker("exec", "dm-store", "psql", "-U", "opencde", "-d", "opencde", "-v", "ON_ERROR_STOP=1", "-c", OLD, ok=False)[:2]
            return "ok" if code == 0 else out[-300:]
        actions = [{"type": "pointerMove", "x": int(wants["x"]), "y": int(wants["y"])}, {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0}]
        self.say("input.performActions", {"context": context, "actions": [{"type": "pointer", "id": "mouse", "parameters": {"pointerType": "mouse"}, "actions": actions}]})
        return "ok"


def signin(people):
    """The windows the app opens from another site, in a browser with no session at the server; gives what the person did in them."""
    project("Aktuellt prov")
    chosen = project("Det valda provet")
    made = base.docker("exec", "dm-cde", "dataregium", "client", "create", "Dataspatium annanstans", "--public", "--redirect-uri", ELSEWHERE + "/oauth-callback.html")[1]
    found = re.search(r"client_id (\S+)", made)
    if not found:
        raise RuntimeError("the client was not made: " + made[-300:])
    status, text = base.ask("GET", CDE + "/signin?next=/projects", headers={"Sec-Fetch-Site": "cross-site"})
    if status != 200 or "own=true" not in text or 'name="password"' in text:
        raise AssertionError("the first answer to a visitor from another site is not the page that asks once more: %d" % status)
    person = Visitor("officer", people)
    said = page("files=opencde-signin-live&cdesignin=1", found.group(1), 2, person, origin=ELSEWHERE, chosen=chosen)
    want = ["allowed", "signed in after the page that asks once more", "saved in " + chosen, "saved in " + chosen, "at the project " + chosen]
    if person.did != want:
        raise AssertionError("the person did %r, not %r" % (person.did, want))
    return said + ": " + ", ".join(person.did)


def page(query, client, need, popup=None, flags=(), seconds=2400, browser="chromium", origin=APP, chosen="Building permit"):
    """A part of the tests in Chrome, served over http; `need` is how many have to pass, so that a part left out is no pass."""
    env = dict(os.environ, DATASPATIUM_CDE_URL=CDE, DATASPATIUM_CDE_HELPER=HELPER, DATASPATIUM_CDE_CLIENT=client, DATASPATIUM_CDE_USER="officer", DATASPATIUM_CDE_PROJECT=chosen)
    if flags:
        env["DATASPATIUM_CHROME_FLAGS"] = " ".join([env.get("DATASPATIUM_CHROME_FLAGS", ""), *flags]).strip()
    if popup and browser == "firefox":
        env.update(DATASPATIUM_FIREFOX_FLAGS="--remote-debugging-port=%d" % BIDI, DATASPATIUM_FIREFOX_PREFS=FIREFOX_PREFS)
        popup.start()
    elif popup:
        env["DATASPATIUM_CHROME_FLAGS"] = " ".join([env.get("DATASPATIUM_CHROME_FLAGS", ""), "--remote-debugging-port=%d" % DEBUG, "--disable-popup-blocking"]).strip()
        popup.start()
    before = time.time()
    try:
        done = subprocess.run(["bash", "tools/run-tests.sh", "--browsers", browser, "--timeout", str(seconds), "--url", origin + "/tests/index.html?" + query], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    finally:
        if popup:
            popup.stopped = True
    text = done.stdout.decode("utf-8", "replace")
    base.say(text)
    if popup:
        base.say("  the popup was filled in %d times%s" % (popup.filled, "" if popup.filled else " (" + popup.last + ")"))
    if done.returncode:
        for log in sorted(pathlib.Path(tempfile.gettempdir()).glob("dm-tests-*/*/chromium/chromium.log")):
            if log.stat().st_mtime >= before:
                base.say("===== the end of the browser's log\n" + log.read_text(encoding="utf-8", errors="replace")[-2500:])
        raise AssertionError("the part ended with code %d" % done.returncode)
    passed = re.findall(r"DATASPATIUM-TESTS: pass=(\d+) fail=0", text)
    if not passed or int(passed[-1]) < need or re.search(r"live: skipped", text):
        raise AssertionError("the part tried too little: %s passed of at least %d" % (passed[-1] if passed else 0, need))
    return "%s passed" % passed[-1]


def played(server, address, people, cert=None):
    """The helper that plays the people at a server's own pages (tools/cde-helper.py)."""
    env = dict(os.environ, CDE_BASE=server, CDE_USER="officer", CDE_PASSWORD=people, CDE_HELPER_PORT=str(urllib.parse.urlsplit(address).port))
    if cert:
        env["SSL_CERT_FILE"] = cert
    helper = subprocess.Popen([sys.executable, "-I", "tools/cde-helper.py"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base.wait("the helper", lambda: base.ask("GET", address + "/health", timeout=5)[0] == 200, 30)
    return helper


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--only", choices=("tasks", "clash", "geo", "homes", "names", "runs", "bcf21", "again", "patch", "history", "signin"))
    p.add_argument("--large", type=int, metavar="MB", help="only the measurement of a model of that size, changed and checked on the server (P-2108)")
    p.add_argument("--graph", action="store_true", help="a server of tier 3 with Neo4j, and only what needs its graph")
    args = p.parse_args()
    if not shutil.which("docker"):
        print("Docker is needed for this check.")
        return 2
    # The largest file the server takes is an eighth of a worker's memory; the measurement gives it the time it needs, to see how long that is.
    more = {"DATAREGIUM_IFC_DB_MEMORY_MB": str(max(4096, args.large * 9)), "DATAREGIUM_IFC_DB_TIMEOUT_SECONDS": "3000"} if args.large else {}
    down()
    helpers, app, made, tls, folder = [], None, [], None, tempfile.mkdtemp(prefix="dm-cert-")
    try:
        base.check("the server starts in tier %d and is seeded" % (3 if args.graph else 2), lambda: made.extend(up(args.graph, more)) or json.loads(base.good("GET", CDE + "/.well-known/dataregium"))["server"].get("version", ""))
        if made:
            people, client, store, level = made
            app = http.server.ThreadingHTTPServer(("127.0.0.1", 8080), functools.partial(Quiet, directory=str(ROOT)))
            threading.Thread(target=app.serve_forever, daemon=True).start()
            helpers.append(played(CDE, HELPER, people))
            if args.large:
                base.check("a model of %d MB changed and checked on the server" % args.large, lambda: page("files=opencde-tasks-live&cdetasks=1&python=1&cderuns=%d" % args.large, client, 4, Popup("officer", people), seconds=9000))
                base.say("  cdetasks %d MB: serverns behållare använde som mest %s byte minne" % (args.large, base.docker("exec", "dm-cde", "cat", "/sys/fs/cgroup/memory.peak", ok=False)[1].strip()))
                args.only = "none"
            if args.graph:
                base.check("what needs the server's graph", lambda: page("files=opencde-tasks-live&cdetasks=1&cdegraph=1", client, 9, Popup("officer", people)))
            if not args.graph and args.only in (None, "clash"):
                for browser in ("chromium", "firefox"):
                    base.check("a conflict's values in Dela, the receipt and the version's message, in " + browser, lambda: page("files=opencde-clash-live&cdeclash=1", client, 1, browser=browser))
            if not args.graph and args.only in (None, "tasks"):
                base.check("several people at the server", lambda: page("files=opencde-tasks-live&cdetasks=1", client, 55, Popup("officer", people)))
            if not args.graph and args.only in (None, "names"):
                base.check("change proposals with names of persons, which stay in the app", lambda: page("files=opencde-tasks-live&cdetasks=1&cdenames=1&python=1", client, 7, Popup("officer", people)))
            if not args.graph and args.only in (None, "runs"):
                base.check("steps and checks run on the server, tried, stopped and proposed", lambda: page("files=opencde-tasks-live&cdetasks=1&cderuns=1&python=1", client, 6, Popup("officer", people)))
            if not args.graph and args.only in (None, "bcf21"):
                base.check("the BCF API of version 2.1, one person at the server", lambda: page("files=opencde-live&cdebcf=2.1&cdeuser=officer&cdeproject=" + urllib.parse.quote(project("Dataspatium-prov")), client, 25))
            if not args.graph and args.only in (None, "geo"):
                base.check("the project's geodata, a GeoPackage among it", lambda: page("files=opencde-geo-live&cdegeo=1", client, 5))
            if not args.graph and args.only in (None, "signin"):
                base.check("the server's own sign-in page before the page the app opened, from another site", lambda: signin(people))
            if not args.graph and args.only in (None, "again"):
                base.check("an old sign-in asked for anew in the administration, in Firefox", lambda: page("files=opencde-again-live&cdeagain=1", client, 1, Person("admin", people), browser="firefox"))
            if not args.graph and args.only in (None, "patch"):
                for browser in ("chromium", "firefox"):
                    base.check("versions and a proposal as what differs, and the check after them, in " + browser, lambda: page("files=opencde-patch-live&cdepatch=1", client, 1, browser=browser))
            if not args.graph and args.only in (None, "homes"):
                other = []
                base.check("a second server, under a name on the net", lambda: other.append(second(people, store, level)) or NET_CDE)
                if other:
                    cert, key, mark = certificate(folder)
                    tls = Tls(cert, key)
                    helpers.append(played(NET_CDE, NET_HELPER, people, cert))
                    more = urllib.parse.urlencode({"cdeshared": NET_CDE, "cdesharedclient": other[0], "cdesharedhelper": NET_HELPER})
                    base.check("a model with a copy on each of two servers", lambda: page("files=opencde-homes-live&cdehomes=1&python=1&" + more, client, 5, flags=["--ignore-certificate-errors-spki-list=" + mark]))
            if not args.graph and args.only in (None, "history"):
                # Last: it leaves the server a hundred files to check.
                base.check("a document's history, for its team, for others and for nobody", lambda: page("files=opencde-history-live&cdehistory=1", client, 6))
    finally:
        for helper in helpers:
            helper.terminate()
        if tls:
            tls.shutdown()
        shutil.rmtree(folder, ignore_errors=True)
        if app:
            app.shutdown()
        if base.RESULT["fail"]:
            for name in [x for x in NAMES if args.graph or x != "dm-graph"]:
                base.say("===== the end of %s's log\n%s" % (name, base.docker("logs", "--tail", "120" if name in ("dm-cde", "dm-net") else "12", name, ok=False)[1][-9000:]))
        down()
    base.say("===== dataregium: pass=%d fail=%d" % (base.RESULT["pass"], base.RESULT["fail"]))
    return 1 if base.RESULT["fail"] else 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
