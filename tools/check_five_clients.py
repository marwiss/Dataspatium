#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Five windows of the app at once, one house, one Dataregium of the machine's own (P-3003): the versions' three-way merge tried with
clients that work at the same time. For GitHub's Windows machines, started by [fem-klienter] in a commit on a prov/ branch.

    python tools/check_five_clients.py --out FOLDER [--runs tools/five-clients/runs.json] [--rounds 1]

No AI takes part. The commands of the five roles are read from the runs file and played again, each in its own window with its own
account, through the app's register of commands as a program from outside runs them. THE APPROVALS ARE ANSWERED BY THIS SCRIPT: it says
yes to the very commands of the runs file and no to anything else. That is a test on an invented house on a machine that is thrown
away; nobody's model is approved here. Says so in its output too.

1. The server is installed with its own start file (its SHA-256 is known here), with merging of uploads on, in a folder of its own on
   127.0.0.1. Accounts and passwords are made in the run and never printed.
2. Round 1: all five fetch the house, change it at the same time and send at the same time, in three orders, each to a document of its
   own. What the server refuses is merged in the app: every conflict is settled by the choices of the runs file (who wins what both have
   changed), the rooms that both drew in are worked out anew, and the version is sent again. A conflict without a rule is a fault.
3. Every version is held to base, ours and theirs by tools/check_merge.py, outside the app and the server: nothing may be lost, and what
   both changed must have been asked about and have the side that was chosen, but for the quantities of what both reshaped, which are measured anew.
4. The rooms are worked out once more in the last version, as the app offers after a merge. All orders must then give the same model,
   and Brister must find in it just what the runs file says.
5. Round 2 goes on from there with what the roles did next.
Prints what each version merged, the conflicts and choices, the seconds each window took and the most memory it used.
"""
import argparse
import base64
import concurrent.futures
import ctypes
import ctypes.wintypes as w
import functools
import hashlib
import http.server
import json
import os
import pathlib
import re
import secrets
import subprocess
import sys
import threading
import time
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import take_pictures as cdp  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[1]
RELEASE = "https://github.com/marwiss/Dataregium/releases/download/v0.5.2/dataregium.cmd"
RELEASE_SHA256 = "22b63a0ee9165df91d1df8d91c297eabca8c9d084958563b17dca264cfba07f9"
SERVER, APP = "http://127.0.0.1:8000", "http://127.0.0.1:8080"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
PROJECT = "Provhuset"
MANAGER = "M"
ORDER = "AKRVL"
bad = []


def say(text):
    print(text, flush=True)


#: What happened, in order, for the timeline of how the five worked together (out/events.json).
events, events_lock = [], threading.Lock()


def happened(kind, **more):
    with events_lock:
        events.append({"time": time.strftime("%H:%M:%S", time.gmtime()), "kind": kind, **more})


def fault(text):
    bad.append(text)
    say("  FAIL " + text)


# ----------------------------------------------------------------------------------------------------------------- memory
class Entry(ctypes.Structure):
    _fields_ = [("size", w.DWORD), ("a", w.DWORD), ("pid", w.DWORD), ("b", ctypes.c_size_t), ("c", w.DWORD), ("d", w.DWORD), ("parent", w.DWORD), ("e", w.LONG), ("f", w.DWORD), ("name", ctypes.c_char * 260)]


class Counters(ctypes.Structure):
    _fields_ = [("cb", w.DWORD), ("faults", w.DWORD)] + [(x, ctypes.c_size_t) for x in ("peak", "working", "a", "b", "c", "d", "e", "f", "private")]


class Status(ctypes.Structure):
    _fields_ = [("n", w.DWORD), ("load", w.DWORD)] + [(x, ctypes.c_ulonglong) for x in ("total", "free", "page_total", "page_free", "c", "d", "e")]


class Memory(threading.Thread):
    """The private memory of each window (the browser with all its processes) and the machine's free memory, twice a second."""

    def __init__(self):
        super().__init__(daemon=True)
        self.k = ctypes.WinDLL("kernel32")
        self.k.OpenProcess.restype = self.k.CreateToolhelp32Snapshot.restype = w.HANDLE
        self.windows, self.most, self.least_free, self.least_commit, self.most_together = {}, {}, 1e9, 1e9, 0

    def machine(self):
        s = Status()
        s.n = ctypes.sizeof(s)
        self.k.GlobalMemoryStatusEx(ctypes.byref(s))
        return s

    def private(self, pid):
        h = self.k.OpenProcess(0x1010, False, pid)
        if not h:
            return 0
        c = Counters()
        c.cb = ctypes.sizeof(c)
        self.k.K32GetProcessMemoryInfo(w.HANDLE(h), ctypes.byref(c), c.cb)
        self.k.CloseHandle(w.HANDLE(h))
        return c.private

    def tree(self, pid):
        """A browser's processes with the private memory of each, in GB."""
        h = self.k.CreateToolhelp32Snapshot(2, 0)
        e = Entry()
        e.size = ctypes.sizeof(e)
        children = {}
        more = self.k.Process32First(w.HANDLE(h), ctypes.byref(e))
        while more:
            children.setdefault(e.parent, []).append(e.pid)
            more = self.k.Process32Next(w.HANDLE(h), ctypes.byref(e))
        self.k.CloseHandle(w.HANDLE(h))
        seen, queue = set(), [pid]
        while queue:
            p = queue.pop()
            if p not in seen:
                seen.add(p)
                queue += children.get(p, [])
        return {p: self.private(p) / 2**30 for p in seen}

    def look(self):
        total = 0
        for role, pid in list(self.windows.items()):
            used = sum(self.tree(pid).values())
            total += used
            self.most[role] = max(self.most.get(role, 0), used)
        s = self.machine()
        self.most_together = max(self.most_together, total)
        self.least_free, self.least_commit = min(self.least_free, s.free / 2**30), min(self.least_commit, s.page_free / 2**30)

    def run(self):
        while True:
            self.look()
            time.sleep(0.5)


# ----------------------------------------------------------------------------------------------------------------- the server
class Server:
    """Dataregium as its own start file installs it, in a folder of this run."""

    def __init__(self, folder):
        self.folder = folder
        folder.mkdir(parents=True)
        start = folder.parent / "dataregium.cmd"
        with urllib.request.urlopen(RELEASE, timeout=120) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != RELEASE_SHA256:
            raise SystemExit("the start file is not the one known here")
        start.write_bytes(data)
        self.env = {**os.environ, "DATAREGIUM_HOME": str(folder), "DATAREGIUM_NO_PAUSE": "1", "DATAREGIUM_GIT_ENABLED": "true", "PYTHONUTF8": "1", "NO_COLOR": "1", "COLUMNS": "200",
                    "DATAREGIUM_ENV_FILE": str(folder / ".env"), "DATAREGIUM_DATA_DIR": str(folder / "files")}
        # What it writes names the first administrator's password: kept in a file, never shown.
        self.log = open(folder.parent / "server.log", "wb")
        subprocess.Popen(["cmd", "/c", str(start), "--no-browser"], env=self.env, stdin=subprocess.DEVNULL, stdout=self.log, stderr=self.log)
        end = time.time() + 900
        while not self.answers():
            if time.time() > end:
                raise SystemExit("the server did not start")
            time.sleep(2)
        time.sleep(8)  # the first administrator is made after the first answer
        self.python = next(folder.glob("app-*/venv/Scripts/python.exe"))
        said = self.run("doctor")
        for line in said.splitlines():
            if re.search(r"Version:|Merge of uploads", line):
                say("  " + line.strip()[:160])
        if "Merge of uploads" not in said:
            raise SystemExit("the server does not merge uploads")

    def answers(self):
        try:
            with urllib.request.urlopen(SERVER + "/healthz", timeout=3) as r:
                return r.status == 200
        except OSError:
            return False

    def run(self, *words, secret=False):
        r = subprocess.run([str(self.python.with_name("dataregium.exe")), *words], env=self.env, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode:
            raise SystemExit(f"dataregium {words[0]} failed" + ("" if secret else ": " + (r.stdout + r.stderr)[-500:]))
        return r.stdout

    def people(self, roles):
        self.project = re.search(r"[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{32}", self.run("project", "create", PROJECT)).group(0)
        self.accounts = {}
        for role, name in roles.items():
            self.accounts[role] = (name, secrets.token_urlsafe(18))
            self.run("user", "create", name, "--password", self.accounts[role][1], secret=True)
            self.run("user", "grant", name, self.project, "manager" if role == MANAGER else "editor")
        self.client = re.search(r"client[_ ]id\W+(\S+)", self.run("client", "create", "Dataspatium", "--public", "--redirect-uri", APP + "/oauth-callback.html"), re.I).group(1)


# ----------------------------------------------------------------------------------------------------------------- a window
READY = "!!document.querySelector('.dm-shell') && !!globalThis.Dataspatium && Dataspatium.has('ui/i18n')"
#: The page's own helpers. The approver says yes to the commands that are played and to nothing else.
HELPERS = """(async () => { const D = Dataspatium; await D.ensure(['families', 'cde', 'sources', 'model', 'import', 'flows'], () => null); const oc = D.require('api/families/opencde');
  const c = (await D.require('api/connectors').list()).find((x) => String(x.baseUrl).startsWith(%(server)s)); const u = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
  const b = (d) => { const a = new Uint8Array(d); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
  const file = (d) => new File([d], 'Provhuset.ifc', { type: 'application/octet-stream' }); const project = %(project)s;
  const told = (err) => ({ error: String((err && err.message) || err).slice(0, 500), status: err && err.status, code: err && err.code, details: err && err.conflictDetails ? err.conflictDetails : null, commit: (err && err.conflictCommit) || null, conflicts: err && err.conflicts ? err.conflicts : null });
  globalThis.five = {
    run: async (name, args) => { let asked = 0;
      const out = await D.require('data/commands').run(name, args, { ai: true, by: { way: 'bridge', name: 'check_five_clients.py', version: '1' }, approve: async (cmd, a) => { asked++; return cmd.name === name && Object.keys(args).every((k) => String(a[k]) === String(args[k])); } }); return { ok: out.ok, error: out.error || null, result: out.result, asked }; },
    make: async (bytes) => { const m = await oc.createContainer(c, project, { title: 'Provhuset', path: '/' }, file(u(bytes)), {}); return String((m.container && m.container.document_id) || (m.version && m.version.document_id)); },
    // What the server itself answered on the way is told too: the app asks again without a word when only the moment was wrong (P-3110).
    send: async (doc, bytes, base, message, resolves) => { const log = D.require('api/cde-log'); const before = new Set(log.list().map((e) => e.id)); const raw = () => log.list().filter((e) => !before.has(e.id) && e.status >= 400).map((e) => `${e.operation} ${e.status}`);
      try { const v = await oc.containerVersion(c, project, doc, file(u(bytes)), { baseVersionIndex: base, message, resolvesConflict: resolves || null }); return { version: Number(v && v.version_index) || null, raw: raw() }; } catch (err) { return { ...told(err), raw: raw() }; } },
    bytes: async (doc, version) => b((await oc.baseBytesOf(c, doc, version)).bytes),
    model: async (id) => b((await D.require('data/model').original(id)).bytes),
    conflicts: async (base, ours, theirs) => { const r = await D.require('data/ifc-merge').merge(u(base), u(ours), u(theirs), { quantities: true }); const l = D.require('data/ifc-merge').details(r.conflicts || [], { versionIndex: 2 });
      return { ok: r.ok, list: l.map((x, i) => ({ key: x.key, entity: x.entity, attribute: x.attribute, elements: ((r.conflicts[i] || {}).elements || []).map((e) => e.name) })) }; },
    // The own copy becomes the merge, as a step in its history, and the rooms both drew in are worked out anew: what Dela does with a merge.
    settle: async (id, base, theirs, choices, version) => { const m = D.require('data/ifc-merge'); const r = await m.mergeModel(id, u(base), u(theirs), { choices });
      if (!r.ok) return { ok: false, chosen: (r.chosen || []).length, left: (r.conflicts || []).length };
      await m.adopt(id, r, { version }); await D.ensure(['share', 'dela'], () => null); const rooms = await D.ensure(['share'], () => D.require('data/merge-rooms')); const left = await rooms.gather(id, r, await rooms.due(id)); if (left) await rooms.recompute(id, left, null);
      return { ok: true, chosen: (r.chosen || []).length, left: 0, rooms: left ? { state: left.state, names: left.rooms.map((x) => x.name), guids: left.rooms.map((x) => x.guid), measured: left.rooms.filter((x) => x.measure).map((x) => x.guid), detail: left.detail || '' } : null, bytes: await globalThis.five.model(id) }; },
    copy: async (bytes, name) => (await D.require('io/import').run(new File([u(bytes)], name + '.ifc'), { format: 'model' }, null, name)).id,
    defects: async (id) => { const design = await D.ensure(['draw', 'kontrollera'], () => D.require('analysis/design-checks')); const r = await design.run(id); const checks = {};
      for (const c of r.checks) if (['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D11', 'D12', 'D13'].includes(c.id) && c.found.length) checks[c.id] = c.found.map((x) => [x.namn.replace(/, [^,]*$/, ''), x.detail].filter(Boolean).join(' ')).sort();
      const hard = (await D.require('analysis/clash').run({ a: { datasetId: id }, b: { datasetId: id }, mode: 'intersection', tolerance: 0.002 })).clashes.filter((c) => c.kind !== 'space').map((c) => [c.a.namn, c.b.namn].sort().join(' \u00d7 '));
      const all = await D.require('analysis/defects').gather(id); return { checks, clashes: hard, failed: all.failed, grave: all.defects.filter((d) => /^(critical|major)$/.test(d.severity)).map((d) => d.key + ' ' + d.count).sort() }; },
    policy: async () => oc.api(c, '/manage/1.0/projects/' + project, { method: 'PUT', json: { ai_policy: 'cloud' } }) };
  return !!c; })()"""


class Window(cdp.Page):
    """One role's app, in a browser and a profile of its own."""

    def __init__(self, role, folder, server, memory, flags=()):
        self.role, self.server = role, server
        profile = folder / f"profile-{role}"
        self.process = subprocess.Popen([EDGE, "--headless=new", "--disable-gpu", "--enable-unsafe-swiftshader", "--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-background-networking", "--disable-component-update",
                                         "--disable-features=msImplicitSignin", "--lang=sv-SE", "--disable-popup-blocking", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
                                         "--window-size=1400,1000", *flags, f"--user-data-dir={profile}", "--remote-debugging-port=0", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        told, end, words = profile / "DevToolsActivePort", time.time() + 90, []
        while len(words) < 2:
            if time.time() > end:
                raise SystemExit(f"{role}: the browser did not start")
            time.sleep(0.3)
            try:
                words = told.read_text().split()
            except OSError:
                pass
        b = cdp.Browser.__new__(cdp.Browser)
        b.socket, b.sent, b.events = cdp.Socket(int(words[0]), words[1]), 0, []
        self.browser = b
        # Edge may hand over to a process of its own: the one that answers is the window's.
        self.pid = next((x["id"] for x in b.call("SystemInfo.getProcessInfo")["processInfo"] if x["type"] == "browser"), self.process.pid)
        memory.windows[role] = self.pid
        page = next(x for x in b.call("Target.getTargets")["targetInfos"] if x["type"] == "page")
        self.attach(page["targetId"])
        self.call("Page.enable")
        self.call("Page.addScriptToEvaluateOnNewDocument", {"source": "try { if (location.origin === '%s') { localStorage.setItem('dataspatium.lang', 'sv'); localStorage.setItem('dataspatium.theme', 'light'); localStorage.setItem('dataspatium.consent', 'granted'); } } catch (e) {}" % APP})
        self.call("Page.navigate", {"url": APP + "/index.html"})
        self.wait(READY, 120)
        time.sleep(4)  # over http the page loads itself once more for its service worker
        self.wait(READY, 120)
        if not server:  # a window by itself (tools/measure_python.py)
            return
        self.sign_in()
        if not self.run(HELPERS % {"server": json.dumps(SERVER), "project": json.dumps(server.project)}):
            raise SystemExit(f"{role}: the server is no source of the app")

    def attach(self, target):
        self.target = target
        self.session = self.browser.call("Target.attachToTarget", {"targetId": target, "flatten": True})["sessionId"]

    def wait(self, script, seconds):
        end = time.time() + seconds
        while True:
            try:
                if self.run(script):
                    return
            except RuntimeError:
                pass
            if time.time() > end:
                raise SystemExit(f"{self.role}: waited {seconds} s for {script[:80]}")
            time.sleep(0.5)

    def sign_in(self):
        name, password = self.server.accounts[self.role]
        self.call("Runtime.evaluate", {"userGesture": True, "awaitPromise": True, "expression": """(async () => { const D = Dataspatium; await D.ensure(['families', 'cde', 'sources'], () => null); const oc = D.require('api/families/opencde');
          const r = await D.require('api/families/databases').createConnector('opencde', { baseUrl: %s, name: 'Provservern', clientId: %s, clientSecret: '' });
          (%s ? D.require('api/families/opencde-manage').signIn(r.connector, 'project') : oc.login(r.connector)).then(() => { globalThis.signed = 'ok'; }, (e) => { globalThis.signed = String(e && e.message); }); return true; })()"""
                                       % (json.dumps(SERVER), json.dumps(self.server.client), json.dumps(self.role == MANAGER))})
        app, end = (self.target, self.session), time.time() + 120
        while time.time() < end:
            self.target, self.session = app
            said = self.run("globalThis.signed || ''")
            if said == "ok":
                return
            if said:
                raise SystemExit(f"{self.role}: the sign-in: {said[:300]}")
            for x in self.browser.call("Target.getTargets")["targetInfos"]:
                if x["type"] == "page" and x["targetId"] != app[0] and "/foundation/oauth2/auth" in x["url"]:
                    self.attach(x["targetId"])
                    try:
                        self.run("""((n, p) => { const put = (k, v) => { const e = document.querySelector(`input[name="${k}"]`); if (e) e.value = v; }; put('username', n); put('password', p);
                          const b = document.querySelector('button[name="decision"][value="allow"]'); if (b && !b.dataset.done) { b.dataset.done = '1'; b.click(); } })(%s, %s)""" % (json.dumps(name), json.dumps(password)))
                    except (RuntimeError, OSError):
                        pass
            self.target, self.session = app
            time.sleep(1)
        raise SystemExit(f"{self.role}: the sign-in did not end")

    def five(self, name, *args, timeout=900):
        return self.run(f"five.{name}({', '.join(json.dumps(a) for a in args)})", timeout=timeout)

    def close(self):
        try:
            self.browser.call("Browser.close", timeout=10)
            time.sleep(3)
        except (OSError, RuntimeError, TimeoutError):
            pass
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(self.pid)], capture_output=True, check=False)


# ----------------------------------------------------------------------------------------------------------------- the runs
def play(window, commands, model, made, round_):
    """Plays a role's commands. A GlobalId that a command of the record made is, in the later ones, the one made here."""
    for i, c in enumerate(commands):
        text = json.dumps(c["args"], ensure_ascii=False).replace("$MODEL", model)
        for was, now in made.items():
            text = text.replace(was, now)
        args = json.loads(text)
        if isinstance(args.get("steps"), list):
            args["steps"] = json.dumps(args["steps"], ensure_ascii=False)
        began = time.time()
        out = window.five("run", c["command"], args)
        result = out.get("result") or {}
        ok = out["ok"] and not (isinstance(result, dict) and result.get("done") is False)
        say(f"  {'ok  ' if ok else 'FAIL'} {window.role} {c['command']} {i + 1}/{len(commands)}: {time.time() - began:.0f} s" + ("" if ok else " " + json.dumps(out, ensure_ascii=False)[:600]))
        if not ok:
            bad.append(f"{window.role} {c['command']} {i + 1}")
        steps = (result.get("steps") if isinstance(result, dict) else None) or []
        happened("command", role=window.role, number=i + 1, round=round_, ok=ok, seconds=round(time.time() - began), text=[x.get("description") or x.get("tool") for x in steps] or [c["command"]],
                 error=str(out.get("error") or next((x["error"] for x in steps if x.get("error")), "") or ("" if ok else json.dumps((result or {}).get("preview") or result, ensure_ascii=False)[:600])))
        ids = [x.get("guid") or x.get("global_id") or x.get("GlobalId") for x in (result.get("created") or []) if isinstance(x, dict)] if isinstance(result, dict) else []
        made.update({a: b for a, b in zip(c.get("created") or [], ids) if a and b})


def name_of(text):
    """A name as a STEP file writes it, read."""
    return re.sub(r"\\X2\\([0-9A-F]+)\\X0\\", lambda m: bytes.fromhex(m[1]).decode("utf-16-be"), str(text))


b64 = lambda data: base64.b64encode(data).decode()


class Trial:
    def __init__(self, out, server, windows, times):
        self.out, self.server, self.windows, self.times = out, server, windows, times
        self.rows, self.orders = [], []
        self.refusals = self.unseen = 0

    def took(self, role, what, began):
        self.times.setdefault(role, {}).setdefault(what, []).append(round(time.time() - began, 1))

    def outside(self, *words):
        return subprocess.run([str(self.server.python), "-X", "utf8", str(ROOT / "tools" / "check_merge.py"), *map(str, words)], capture_output=True, text=True, encoding="utf-8")

    def check(self, name, base, ours, theirs, result, role, there, asked, worked, measured):
        """Holds one version to its three sides with check_merge.py, in the server's Python, which has IfcOpenShell."""
        folder = self.out / "merges" / name
        folder.mkdir(parents=True, exist_ok=True)
        for n, data in (("base", base), ("ours", ours), ("theirs", theirs), ("result", result)):
            (folder / f"{n}.ifc").write_bytes(data)
        r = self.outside(*(folder / f"{n}.ifc" for n in ("base", "ours", "theirs", "result")), "--out", folder / "answer.json")
        if not (folder / "answer.json").exists():
            fault(f"{name}: the checker stopped: {r.stderr[-400:]}")
            return
        a = json.loads((folder / "answer.json").read_text(encoding="utf-8"))
        real = [c for c in a["conflicts"] if not c["derived"]]
        names = sorted({c["name"].split(": ", 1)[-1] for c in real})
        kinds = {}
        for f in a["faults"]:
            kinds[f["kind"]] = kinds.get(f["kind"], 0) + 1
        say(f"  {name}: {a['count']}; both changed: {names or 'nothing'} ({len(a['conflicts']) - len(real)} only in what is worked out again); to explain: {kinds or 'nothing'}")
        self.rows.append({"version": name, "counts": a["count"], "conflicts": names, "faults": kinds, "asked": asked})
        # The boundaries of a room that both drew in are one side's until the rooms are worked out anew, which is tried at the end; a room that was asked about
        # follows the wall that was chosen, whole; one that the app worked out anew in this very merge (worked, its GlobalId) has an owner history of that step;
        # so has an element whose quantities were measured anew on the merged form, whose set has values of no side (P-3108; what they are to be is in the
        # runs file, `measures`); and a line that nothing uses says nothing. Whatever else is not as it should be was lost or made up.
        def room(f):
            anew = bool(f.get("of")) and set(f["of"]) <= set(measured)
            return anew or f["kind"] == "an owner history of no side" and f.get("where") in worked or str(f.get("name", "")).startswith("IfcSpace") and f["name"].split(": ", 1)[-1] in asked
        lost = [f for f in a["faults"] if f["kind"] not in ("a loose line that no side has", "used by nothing") and "IfcRelSpaceBoundary" not in str(f.get("name", "")) + str(f.get("where", ""))
                and not room(f)]
        if lost:
            fault(f"{name}: lost or wrong: " + json.dumps(lost[:8], ensure_ascii=False)[:1500])
        if real and not asked:
            fault(f"{name}: both had changed {names}, and nobody was asked")
        for c in real:
            rule = next((x for x in self.choices if c["name"].split(": ", 1)[-1] in x["things"]), None)
            if not rule:
                fault(f"{name}: both changed {c['name']} {c['path']}, which has no choice in the runs file")
            elif c["chosen"] and c["chosen"] != ("ours" if rule["winner"] == role else "theirs"):
                fault(f"{name}: {c['name']} {c['path']} has {c['chosen']}, and {rule['winner']} was to win")

    def settle(self, title, role, document, start, own, latest, there):
        """What a person does with a refusal: a copy of the own model, the conflicts read, a side for each, the merge, the rooms worked out anew."""
        w = self.windows[role]
        theirs = base64.b64decode(w.five("bytes", document, latest))
        found = w.five("conflicts", b64(start), b64(own), b64(theirs))
        choices, asked = {}, {}
        for c in found["list"]:
            names = [name_of(n) for n in c["elements"]]
            rule = next((x for x in self.choices if any(n in x["things"] for n in names)), None)
            if not rule:
                fault(f"{title}: {role} is asked about {c['key']} {names}, which has no choice in the runs file")
                continue
            if rule["winner"] not in there + role:
                fault(f"{title}: {role} is asked about {names} before {rule['winner']}, who is to win it, has sent anything")
            choices[c["key"]] = "ours" if rule["winner"] == role else "theirs"
            for n in names:
                asked[n] = choices[c["key"]]
        say(f"      {role} is asked about {len(found['list'])} conflicts: " + (", ".join(f"{n}: {v}" for n, v in asked.items()) or "none"))
        happened("conflicts", order=title, role=role, count=len(found["list"]), latest=latest)
        copy = w.five("copy", b64(own), f"{title} {role}")
        m = w.five("settle", copy, b64(start), b64(theirs), choices, latest)
        say(f"      merged in the app: {'done' if m['ok'] else 'NOT DONE'}, {m['chosen']} chosen, {m['left']} left; rooms worked out anew: {json.dumps(m.get('rooms'), ensure_ascii=False)}")
        happened("choice", order=title, role=role, count=m["chosen"], sides=asked, who="script", why="the choices of the runs file")
        if not m["ok"] or m["left"] or (found["list"] and not m["chosen"]):
            fault(f"{title}: {role}: the merge with every conflict chosen was not done")
            return None, asked, [], []
        if (m.get("rooms") or {}).get("state") not in (None, "done"):
            fault(f"{title}: {role}: the rooms were not worked out: {m['rooms']}")
        return base64.b64decode(m["bytes"]), asked, (m.get("rooms") or {}).get("guids") or [], (m.get("rooms") or {}).get("measured") or []

    def answered(self, title, role, got):
        """The server's own refusals of one sending; those beyond the one that a person is asked about were asked again by the app, unseen."""
        raw = got.get("raw") or []
        seen = 1 if got.get("details") or got.get("conflicts") else 0
        self.unseen += max(0, len(raw) - seen)
        self.refusals += seen
        if raw:
            say(f"  {title}: {role}: the server refused {len(raw)} times: {', '.join(raw)}; {seen} with conflicts")

    def deliver(self, title, document, start, files, order, messages):
        """The five files sent on version 1 at the same time, begun in the order; what is refused is settled in the app and sent on the latest."""
        gate = time.time() + 1.5

        def send(at):
            i, role = at
            time.sleep(max(0, gate + 0.15 * i - time.time()))
            began = time.time()
            got = self.windows[role].five("send", document, b64(files[role]), 1, messages[role])
            self.took(role, "send", began)
            return role, got, began, time.time()

        with concurrent.futures.ThreadPoolExecutor(len(order)) as pool:
            answers = list(pool.map(send, enumerate(order)))
        overlap = max(a[2] for a in answers) < min(a[3] for a in answers)
        say(f"  {title}: all five sent within {max(a[2] for a in answers) - min(a[2] for a in answers):.1f} s; " + ("the last had begun before the first had an answer" if overlap else "some had an answer before the last began"))
        stored, asked_of, worked_of, measured_of = {1: ""}, {}, {}, {}
        for role, got, _b, _e in answers:
            self.answered(title, role, got)

        def became(role, version):
            stored[version] = role
            happened("version", order=title, role=role, version=version)
            say(f"  {title}: {role} became version {version}")

        for role, got, _b, _e in sorted(answers, key=lambda x: x[1].get("version") or 99):
            if got.get("version"):
                became(role, got["version"])
        for role, got, _b, _e in sorted(answers, key=lambda x: x[3]):
            own, on = files[role], 1
            for _attempt in range(8):
                if got.get("version"):
                    break
                say(f"  {title}: {role} refused ({got.get('status')} {got.get('code')}): {str(got.get('error', ''))[:160]}")
                happened("refused", order=title, role=role, code=f"{got.get('status')} {got.get('code')}", said=str(got.get("error", "")))
                resolves = None
                if got.get("details") or got.get("conflicts"):
                    held = got.get("details") or got["conflicts"]
                    say(f"      the server left {len(held)} to a person: " + json.dumps([x.get("key", x) if isinstance(x, dict) else x for x in list(held)[:3]], ensure_ascii=False)[:300])
                    latest, began, resolves = max(stored), time.time(), got.get("commit")
                    own, asked_of[role], worked_of[role], measured_of[role] = self.settle(title, role, document, start, files[role], latest, "".join(stored.values()))
                    self.took(role, "merge", began)
                    if own is None:
                        break
                    on = latest
                else:  # the document had moved on between the look and the sending
                    time.sleep(1)
                got = self.windows[role].five("send", document, b64(own), on, messages[role], resolves)
                self.answered(title, role, got)
                if got.get("version"):
                    became(role, got["version"])
            if not got.get("version"):
                fault(f"{title}: {role} never became a version: {json.dumps(got, ensure_ascii=False)[:400]}")
        came = "".join(stored[v] for v in sorted(stored))
        self.orders.append(came)
        say(f"  {title}: the versions came in the order {came}")
        there, before = "", start
        for version in sorted(stored)[1:]:
            role = stored[version]
            result = base64.b64decode(self.windows[order[0]].five("bytes", document, version))
            self.check(f"{title}-v{version}-{there or 'start'}+{role}", start, files[role], before, result, role, there, asked_of.get(role, {}), worked_of.get(role, []), measured_of.get(role, []))
            there, before = there + role, result
        return before

    def rooms(self, role, title, data):
        """Every room worked out once more in the last version, as an approved command; the model's bytes and its dataset."""
        w, began = self.windows[role], time.time()
        model = w.five("copy", b64(data), title)
        rooms = [(g, name_of(n)) for g, n in re.findall(r"=\s*IFCSPACE\('([^']{22})',[^,]*,'((?:[^']|'')*)'", data.decode("latin-1"), re.I)]
        steps = [{"tool": "edit_element", "id": g, "name": n} for g, n in rooms]
        out = w.five("run", "change_model", {"dataset": model, "steps": json.dumps(steps, ensure_ascii=False), "note": "The rooms are worked out anew after the merges."})
        self.took(role, "rooms", began)
        if not out["ok"] or (out.get("result") or {}).get("done") is False:
            fault(f"{title}: the rooms were not worked out anew: {json.dumps(out, ensure_ascii=False)[:500]}")
        return base64.b64decode(w.five("model", model)), model

    def measures(self, title, data, wanted):
        """What the last version says of the elements that several reshaped, against the form's own measures (P-3108)."""
        text = data.decode("latin-1")
        lines = dict(re.findall(r"#(\d+)\s*=\s*((?:[^;']|'(?:[^']|'')*')*);", text))
        for x in wanted:
            said = []
            for i, line in lines.items():
                if not re.match(r"IFC\w+\('[^']{22}',[^,]*,'((?:[^']|'')*)'", line) or name_of(re.match(r"IFC\w+\('[^']{22}',[^,]*,'((?:[^']|'')*)'", line)[1]) != x["name"]:
                    continue
                for rel in lines.values():
                    m = re.match(r"IFCRELDEFINESBYPROPERTIES\(.*\(([#\d,\s]*)\)\s*,\s*#(\d+)\)$", rel, re.S)
                    if m and i in re.findall(r"\d+", m[1]) and lines.get(m[2], "").startswith("IFCELEMENTQUANTITY"):
                        for q in re.findall(r"#(\d+)", lines[m[2]]):
                            v = re.match(r"IFCQUANTITY\w+\('%s',[^,]*,[^,]*,([-\d.Ee+]+)" % x["quantity"], lines.get(q, ""))
                            said += [float(v[1])] if v else []
            right = len(said) == 1 and abs(said[0] - x["value"]) < 1e-3
            say(f"  {title}: {x['name']}, {x['quantity']}: {said}, and the form gives {x['value']}: {'ok' if right else 'WRONG'}")
            if not right:
                fault(f"{title}: {x['name']} says {x['quantity']} {said}, and it is {x['value']}")

    def defects(self, role, title, model, wanted):
        """Brister on the last version against what the runs file says."""
        began = time.time()
        got = self.windows[role].five("defects", model)
        self.took(role, "defects", began)
        say(f"  {title}: Brister: {json.dumps(got, ensure_ascii=False)[:900]}")
        for k in ("checks", "clashes", "grave"):
            if wanted[k] is not None and got[k] != wanted[k]:
                fault(f"{title}: Brister, {k}: {json.dumps(got[k], ensure_ascii=False)}, and the facit says {json.dumps(wanted[k], ensure_ascii=False)}")
        if got["failed"]:
            fault(f"{title}: Brister could not try all: {got['failed']}")


def pictures(window, model, to):
    """The model from the same place every time, as the app's 3D view draws it."""
    script = """(async () => { const r = await Dataspatium.require('viz/model-draw').picture(%s, { viewpoint: { perspective_camera: { camera_view_point: { x: -9, y: -13, z: 12 }, camera_direction: { x: 0.62, y: 0.68, z: -0.39 }, camera_up_vector: { x: 0.24, y: 0.27, z: 0.93 }, field_of_view: 45 } } }, { width: 1200, height: 800, type: 'image/png' }); return r.url; })()"""
    to.write_bytes(base64.b64decode(window.run(script % json.dumps(model), timeout=300).split(",", 1)[1]))


def serve():
    """The app from this folder, on 127.0.0.1:8080."""
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

    class Many(http.server.ThreadingHTTPServer):
        request_queue_size = 256  # five windows ask for their scripts at once; the five of the standard refuse some

    threading.Thread(target=Many(("127.0.0.1", 8080), functools.partial(Quiet, directory=str(ROOT))).serve_forever, daemon=True).start()


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--out", required=True)
    p.add_argument("--runs", default=str(ROOT / "tools" / "five-clients" / "runs.json"))
    p.add_argument("--rounds", type=int, default=2)
    a = p.parse_args()
    out = pathlib.Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    runs = json.loads(pathlib.Path(a.runs).read_text(encoding="utf-8"))
    base = (pathlib.Path(a.runs).parent / "base.ifc").read_bytes()
    (out / "base.ifc").write_bytes(base)
    (out / "runs.json").write_text(json.dumps(runs, ensure_ascii=False), encoding="utf-8")
    say("No AI takes part in this run, and this script answers the approvals: yes to the commands of the runs file, no to anything else. The conflicts are settled by the choices of the runs file.")
    memory = Memory()
    say(f"The machine: {memory.machine().total / 2**30:.1f} GB memory, {memory.machine().free / 2**30:.1f} free, {os.cpu_count()} processors")
    work = pathlib.Path(os.environ.get("RUNNER_TEMP") or out, "five-clients")
    work.mkdir(parents=True, exist_ok=True)
    server = Server(work / "server")
    server.people({**runs["roles"], MANAGER: "manager"})

    serve()
    memory.start()
    manager = Window(MANAGER, work, server, memory)
    say("  the project's AI policy: " + str(manager.five("policy").get("ai_policy")))
    manager.close()
    memory.windows.pop(MANAGER)
    windows, times = {}, {}
    trial = Trial(out, server, windows, times)
    try:
        for role in ORDER:
            began = time.time()
            windows[role] = Window(role, work, server, memory)
            trial.took(role, "open", began)
            say(f"  {role}: open and signed in; {memory.machine().free / 2**30:.1f} GB free")
        start, made = base, {}
        for round_ in runs["rounds"][:a.rounds]:
            n = round_["round"]
            trial.choices, trial.orders = round_["choices"], []
            say(f"== round {n}")
            document = windows["A"].five("make", b64(start))
            happened("round", number=n)

            def change(role):
                w, began = windows[role], time.time()
                got = w.five("run", "cde_fetch_file", {"source": "Provservern", "project": PROJECT, "file": document})
                if not got["ok"]:
                    raise SystemExit(f"{role}: version 1 was not fetched: {got['error']}")
                trial.took(role, "fetch", began)
                began, own = time.time(), dict(made)
                play(w, round_["roles"][role]["commands"], got["result"]["id"], own, n)
                trial.took(role, "change", began)
                return base64.b64decode(w.five("model", got["result"]["id"])), own

            began = time.time()
            with concurrent.futures.ThreadPoolExecutor(5) as pool:
                done = dict(zip(ORDER, pool.map(change, ORDER)))
            say(f"  the five have fetched and changed their models at the same time, in {time.time() - began:.0f} s")
            files = {r: x[0] for r, x in done.items()}
            for r, x in done.items():
                made.update(x[1])
                (out / f"round-{n}-{r}.ifc").write_bytes(files[r])
            messages = {r: x["message"] for r, x in round_["roles"].items()}
            first = None
            for i, order in enumerate(round_["orders"]):
                title = f"r{n}-{order}"
                try:
                    own = document if i == 0 else windows["A"].five("make", b64(start))
                    last = trial.deliver(title, own, start, files, order, messages)
                    role = order[-1]  # another window each time
                    trial.measures(title, last, round_.get("measures") or [])
                    last, model = trial.rooms(role, title, last)
                    path = out / f"{title}.ifc"
                    path.write_bytes(last)
                    trial.defects(role, title, model, round_["defects"])
                    if first is None:
                        first = path
                        pictures(windows[role], model, out / f"round-{n}.png")
                        continue
                    r = trial.outside("--alike", first, path, "--out", out / f"{title}-alike.json")
                    say(f"  {title} against {first.stem}: " + " ".join(r.stdout.split())[:1200])
                    if r.returncode:
                        fault(f"{title} is not the same model as {first.stem} {r.stderr[-300:]}")
                except (RuntimeError, TimeoutError) as err:  # the other orders are tried all the same
                    fault(f"{title} stopped: {str(err)[:900]}")
            say(f"  the orders of round {n}: {', '.join(trial.orders)}")
            if len(set(trial.orders)) < 3:
                fault(f"round {n}: the versions came in {len(set(trial.orders))} orders, and three are wanted")
            if first is None:
                fault(f"round {n}: no order came to its end, and the next round has nothing to begin with")
                break
            start = first.read_bytes()
        (out / "events.json").write_text(json.dumps({"about": "recorded commands, no AI", "events": events}, ensure_ascii=False, indent=1), encoding="utf-8")
        (out / "result.json").write_text(json.dumps({"versions": trial.rows, "seconds": times, "faults": bad}, ensure_ascii=False, indent=1), encoding="utf-8")
    finally:
        say("Memory, the most each window took (private, GB): " + ", ".join(f"{r} {v:.2f}" for r, v in memory.most.items()))
        say(f"  all windows together at most {memory.most_together:.1f} GB; least free {memory.least_free:.1f} GB, least left with the page file {memory.least_commit:.1f} GB")
        for role, x in times.items():
            say(f"Seconds, {role}: " + "; ".join(f"{k} {', '.join(map(str, v))}" for k, v in x.items()))
        for x in windows.values():
            x.close()
    say(f"The server refused {trial.refusals} sendings with conflicts, and {trial.unseen} without, which were sent again")
    say(f"===== five clients: {len(bad)} wrong")
    return 1 if bad else 0


if __name__ == "__main__":
    # The start file's server and its database outlive this process only until the machine is thrown away.
    code = main()
    sys.stdout.flush()
    os._exit(code)
