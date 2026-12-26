#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Five windows of the app at once, one house, one Dataregium of the machine's own (P-2985): the versions' three-way merge tried with
clients that work at the same time. For GitHub's Windows machines, started by [fem-klienter] in a commit on a prov/ branch.

    python tools/check_five_clients.py --out FOLDER [--runs tools/five-clients/runs.json] [--clean-only]

No AI takes part. The commands of the five roles are read from the runs file and played again, each in its own window with its own
account, through the app's register of commands as a program from outside runs them. THE APPROVALS ARE ANSWERED BY THIS SCRIPT: it says
yes to the very commands of the runs file and no to anything else. That is a test on an invented house on a machine that is thrown
away; nobody's model is approved here. Says so in its output too.

1. The server is installed with its own start file (its SHA-256 is known here), with merging of uploads on, in a folder of its own on
   127.0.0.1. Accounts and passwords are made in the run and never printed.
2. The architect's window sends the house as version 1; all five fetch it, change it at the same time and send at the same time.
3. The same five files are sent again in other orders, each to a document of its own, and last the pairs that clash on purpose; what
   the server refuses is merged in the app with the server's side kept, as a person would, and sent again.
4. Every version is held to base, ours and theirs by tools/check_merge.py, outside the app and the server.
Prints what each version merged, the conflicts, what was lost, and the most memory each window took.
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
RELEASE = "https://github.com/marwiss/Dataregium/releases/download/v0.4.0/dataregium.cmd"
RELEASE_SHA256 = "36646493be3b067ceb82d6e8c75f567b173bbe38d863ec04aa6d679b6742ee86"
SERVER, APP = "http://127.0.0.1:8000", "http://127.0.0.1:8080"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
PROJECT = "Provhuset"
MANAGER = "M"
ORDER = "AKRVL"
bad = []


def say(text):
    print(text, flush=True)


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
  const told = (err) => ({ error: String((err && err.message) || err).slice(0, 500), status: err && err.status, code: err && err.code, details: err && err.conflictDetails ? err.conflictDetails : null, conflicts: err && err.conflicts ? err.conflicts : null });
  globalThis.five = {
    run: async (name, args) => { let asked = 0;
      const out = await D.require('data/commands').run(name, args, { ai: true, by: { way: 'bridge', name: 'check_five_clients.py', version: '1' }, approve: async (cmd, a) => { asked++; return cmd.name === name && Object.keys(args).every((k) => String(a[k]) === String(args[k])); } }); return { ok: out.ok, error: out.error || null, result: out.result, asked }; },
    make: async (bytes) => { const m = await oc.createContainer(c, project, { title: 'Provhuset', path: '/' }, file(u(bytes)), {}); return String((m.container && m.container.document_id) || (m.version && m.version.document_id)); },
    send: async (doc, bytes, base, message) => { try { const v = await oc.containerVersion(c, project, doc, file(u(bytes)), { baseVersionIndex: base, message }); return { version: Number(v && v.version_index) || null }; } catch (err) { return told(err); } },
    bytes: async (doc, version) => b((await oc.baseBytesOf(c, doc, version)).bytes),
    model: async (id) => b((await D.require('data/model').original(id)).bytes),
    merge: async (base, ours, theirs) => { const r = await D.require('data/ifc-merge').merge(u(base), u(ours), u(theirs), { choices: { '*': 'theirs' } }); return { ok: r.ok, chosen: (r.chosen || []).length, left: (r.conflicts || []).length, bytes: r.ok ? b(r.bytes) : '' }; },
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
def play(window, commands, model, made, pictures=None, turn=""):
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
        elif pictures:
            tools = ", ".join(dict.fromkeys(str(x.get("tool")) for x in c["args"].get("steps") or [])) or c["command"]
            pictures.take(window, model, f"{turn}{window.role}-{i + 1}", f"{i + 1}. {tools}")
        ids = [x.get("guid") or x.get("global_id") or x.get("GlobalId") for x in (result.get("created") or []) if isinstance(x, dict)] if isinstance(result, dict) else []
        made.update({a: b for a, b in zip(c.get("created") or [], ids) if a and b})


class Trial:
    def __init__(self, out, server, windows, expected, pictures, names):
        self.out, self.server, self.windows, self.expected = out, server, windows, expected
        self.rows, self.pictures, self.names = [], pictures, names

    def check(self, name, base, ours, theirs, result, wanted):
        """Holds one version to its three sides with check_merge.py, in the server's Python, which has IfcOpenShell."""
        folder = self.out / "merges" / name
        folder.mkdir(parents=True, exist_ok=True)
        for n, data in (("base", base), ("ours", ours), ("theirs", theirs), ("result", result)):
            (folder / f"{n}.ifc").write_bytes(data)
        r = subprocess.run([str(self.server.python), "-X", "utf8", str(ROOT / "tools" / "check_merge.py"), *(str(folder / f"{n}.ifc") for n in ("base", "ours", "theirs", "result")), "--out", str(folder / "answer.json")], capture_output=True, text=True, encoding="utf-8")
        if not (folder / "answer.json").exists():
            fault(f"{name}: the checker stopped: {r.stderr[-400:]}")
            return
        a = json.loads((folder / "answer.json").read_text(encoding="utf-8"))
        real = sorted({c["name"].split(": ", 1)[-1] for c in a["conflicts"] if not c["derived"]})
        kinds = {}
        for f in a["faults"]:
            kinds[f["kind"]] = kinds.get(f["kind"], 0) + 1
        say(f"  {name}: {a['count']}; conflicts: {real or 'none'} ({sum(c['derived'] for c in a['conflicts'])} only in what is worked out again); lost or wrong: {kinds or 'nothing'}")
        for f in a["faults"][:8]:
            say("      " + json.dumps(f, ensure_ascii=False)[:300])
        self.rows.append({"version": name, "counts": a["count"], "conflicts": real, "faults": kinds})
        # A room follows the wall that was chosen, whole; the checker wants both walls' changes in it. Printed above, no fault of the merge.
        real_faults = [f["kind"] for f in a["faults"] if not (real and str(f.get("name", "")).startswith("IfcSpace"))]
        lost = {k: real_faults.count(k) for k in dict.fromkeys(real_faults) if k not in ("a loose line that no side has", "used by nothing")}
        if lost:
            fault(f"{name}: {lost}")
        strange = [x for x in real if not any(w in x for w in wanted)]
        if strange:
            fault(f"{name}: conflicts that were not expected: {strange}")

    def wanted(self, there, role):
        return [t for x in self.expected if role in x["roles"] and set(x["roles"]) - {role} <= set(there) for t in x["things"]]

    def deliver(self, title, document, base, files, order, together):
        """The files sent on version 1, at once or one after another; what is refused is merged in the app, the server's side kept."""
        b64 = lambda d: base64.b64encode(d).decode()
        send = lambda role: (role, self.windows[role].five("send", document, b64(files[role]), 1, f"{title} {role}"), time.time())
        if together:
            with concurrent.futures.ThreadPoolExecutor(len(order)) as pool:
                answers = list(pool.map(send, order))
        else:
            answers = [send(r) for r in order]
        stored = {1: ("", base, base)}
        for role, got, _at in answers:
            if got.get("version"):
                stored[got["version"]] = (role, files[role], None)
                say(f"  {title}: {role} became version {got['version']}")
        for role, got, _at in answers:
            for attempt in range(6):
                if got.get("version"):
                    break
                say(f"  {title}: {role} refused ({got.get('status')} {got.get('code')}): {got.get('error', '')[:240]}")
                latest = max(stored)
                theirs = base64.b64decode(self.windows[role].five("bytes", document, latest))
                ours = files[role]
                if got.get("details") or got.get("conflicts"):
                    say(f"      told of {len(got.get('details') or got.get('conflicts'))} conflicts: " + json.dumps(got.get("details") or got.get("conflicts"), ensure_ascii=False)[:500])
                    m = self.windows[role].five("merge", b64(base), b64(ours), b64(theirs))
                    say(f"      merged in the app, the server's side kept: {'done' if m['ok'] else 'not done'}, {m['chosen']} chosen, {m['left']} left")
                    if not m["ok"]:
                        break
                    ours = base64.b64decode(m["bytes"])
                    got = self.windows[role].five("send", document, b64(ours), latest, f"{title} {role}, after a choice")
                else:  # the document had moved on between the look and the sending
                    time.sleep(1 + attempt)
                    got = self.windows[role].five("send", document, b64(ours), 1, f"{title} {role}")
                if got.get("version"):
                    stored[got["version"]] = (role, files[role], None)
                    say(f"  {title}: {role} became version {got['version']} after {attempt + 1} more")
            if not got.get("version"):
                fault(f"{title}: {role} never became a version")
        there, before, last = "", base, base
        any_window = self.windows[order[0]]
        for version in sorted(stored):
            if version == 1:
                continue
            role, ours, _ = stored[version]
            result = base64.b64decode(any_window.five("bytes", document, version))
            self.check(f"{title}-v{version}-{there or 'base'}+{role}", base, ours, before, result, self.wanted(there, role))
            there, before, last = there + role, result, result
            order_told = "All five sent at once" if title == "together" else "A pair that clashes on purpose, " + " and ".join(title[5:]) if title.startswith("clash") else "Sent in the order " + " ".join(title)
            shown = any_window.run("(async () => { const b = Uint8Array.from(atob(%s), (c) => c.charCodeAt(0)); return (await Dataspatium.require('io/import').run(new File([b], 'version.ifc'), { format: 'model' }, null, 'version')).id; })()" % json.dumps(b64(result)), timeout=300)
            self.pictures.take(any_window, shown, f"{title}-v{version}", f"{order_told}. Version {version}: {self.names[role]} joined in", False)
        return last


CAMERA = {"perspective_camera": {"camera_view_point": {"x": -9, "y": -13, "z": 12}, "camera_direction": {"x": 0.62, "y": 0.68, "z": -0.39}, "camera_up_vector": {"x": 0.24, "y": 0.27, "z": 0.93}, "field_of_view": 45}}


class Pictures:
    """The house from the same place every time, as each window's own 3D view draws it, and the film made of them. Only the model is
    drawn, never the page, so no form, name or key can be in a frame."""

    def __init__(self, out):
        self.out, self.steps, self.versions, self.seconds, self.lock = out / "pictures", [], [], [], threading.Lock()
        self.out.mkdir(parents=True, exist_ok=True)

    def take(self, window, model, name, caption, steps=True):
        began = time.time()
        try:
            url = window.run("""(async () => (await Dataspatium.require('viz/model-draw').picture(%s, { viewpoint: %s }, { width: 1200, height: 800, type: 'image/jpeg' })).url)()""" % (json.dumps(model), json.dumps(CAMERA)), timeout=300)
        except (RuntimeError, OSError, TimeoutError) as err:  # a picture that is missing says so and stops nothing
            say(f"  no picture {name}: {str(err)[:200]}")
            return
        (self.out / f"{name}.{'png' if url.startswith('data:image/png') else 'jpg'}").write_bytes(base64.b64decode(url.split(",", 1)[1]))
        with self.lock:
            self.seconds.append(time.time() - began)
            (self.steps if steps else self.versions).append((window.role, caption, url))

    def film(self, window, names, to):
        """Made in the browser itself (MediaRecorder): the five windows beside each other, then the house version by version."""
        if not self.steps or not self.versions:
            return
        window.run("globalThis.film = { steps: [], versions: [] }; true")
        for kind, rows in (("steps", self.steps), ("versions", self.versions)):
            for role, caption, url in rows:
                window.run(f"film.{kind}.push({json.dumps([role, caption, url])}); true")
        got = window.run(FILM % json.dumps({"names": names, "order": ORDER}), timeout=600)
        (to.with_suffix("." + got["type"])).write_bytes(base64.b64decode(got["film"]))
        say(f"  film: {got['seconds']:.0f} s, {len(got['film']) * 3 // 4 / 1e6:.1f} MB, {got['type']}; {len(self.steps) + len(self.versions)} pictures of {sum(self.seconds) / len(self.seconds):.1f} s each, {max(self.seconds):.1f} s at the most")


FILM = """(async () => { const told = %s; const W = 1600; const H = 900; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const load = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('a picture could not be read')); i.src = url; });
  for (const k of ['steps', 'versions']) for (const x of film[k]) x[2] = await load(x[2]);
  const text = (s, x, y, size, colour, width) => { g.font = size + 'px "Segoe UI", sans-serif'; g.fillStyle = colour; let t = s; while (t.length > 4 && g.measureText(t).width > width) t = t.slice(0, -2); g.fillText(t === s ? s : t + ' …', x, y); };
  const fit = (i, x, y, w, h) => { const k = Math.min(w / i.width, h / i.height); g.drawImage(i, x + (w - i.width * k) / 2, y + (h - i.height * k) / 2, i.width * k, i.height * k); };
  const clear = () => { g.fillStyle = '#1f2933'; g.fillRect(0, 0, W, H); }; const cells = {};
  const five = (now) => { clear(); [...told.order].forEach((r, n) => { const x = (n %% 3) * 533; const y = Math.floor(n / 3) * 450; const v = cells[r];
      if (v) fit(v[2], x + 6, y + 48, 521, 346); text(told.names[r], x + 14, y + 34, 22, r === now ? '#ffd166' : '#ffffff', 505); if (v) text(v[1], x + 14, y + 424, 18, '#cbd5e1', 505); });
    text('Five windows, one house, the same first version', 1080, 510, 22, '#ffffff', 500); ['Each window changes its own copy at the same time.', 'No AI takes part in this run: the commands are', 'played again from a list, and a script answers', 'the approvals.'].forEach((s, n) => text(s, 1080, 556 + n * 30, 18, '#cbd5e1', 500)); };
  const whole = (v) => { clear(); fit(v[2], 0, 0, W, 830); text(v[1], 30, 874, 28, '#ffffff', W - 60); };
  const type = ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm'].find((x) => MediaRecorder.isTypeSupported(x)); five(''); const rec = new MediaRecorder(c.captureStream(10), { mimeType: type, videoBitsPerSecond: 4000000 }); const parts = [];
  rec.ondataavailable = (e) => parts.push(e.data); const over = new Promise((ok) => { rec.onstop = ok; }); rec.start(1000); const began = Date.now();
  const show = async (draw, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { draw(); await new Promise((r) => setTimeout(r, 100)); } };
  await show(() => five(''), 1500); for (const v of film.steps) { cells[v[0]] = v; await show(() => five(v[0]), 1500); } await show(() => five(''), 1500); for (const v of film.versions) await show(() => whole(v), 2200);
  rec.stop(); await over; const b = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return { film: btoa(s), type: type.includes('mp4') ? 'mp4' : 'webm', seconds: (Date.now() - began) / 1000 }; })()"""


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
    p.add_argument("--clean-only", action="store_true")
    a = p.parse_args()
    out = pathlib.Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    runs = json.loads(pathlib.Path(a.runs).read_text(encoding="utf-8"))
    base = (pathlib.Path(a.runs).parent / "base.ifc").read_bytes()
    say("No AI takes part in this run, and this script answers the approvals: yes to the commands of the runs file, no to anything else.")
    memory = Memory()
    say(f"The machine: {memory.machine().total / 2**30:.1f} GB memory, {memory.machine().free / 2**30:.1f} free, {os.cpu_count()} processors")
    work = pathlib.Path(os.environ.get("RUNNER_TEMP") or out, "five-clients")
    work.mkdir(parents=True, exist_ok=True)
    server = Server(work / "server")
    server.people({**{r: x["name"] for r, x in runs["roles"].items()}, MANAGER: "manager"})

    serve()
    memory.start()
    manager = Window(MANAGER, work, server, memory)
    say("  the project's AI policy: " + str(manager.five("policy").get("ai_policy")))
    manager.close()
    memory.windows.pop(MANAGER)
    windows, models = {}, {}
    try:
        for role in ORDER:
            windows[role] = Window(role, work, server, memory)
            say(f"  {role}: open and signed in; {memory.machine().free / 2**30:.1f} GB free")
        document = windows["A"].five("make", base64.b64encode(base).decode())
        say("  version 1 is on the server")
        for role in ORDER:
            got = windows[role].five("run", "cde_fetch_file", {"source": "Provservern", "project": PROJECT, "file": document})
            if not got["ok"]:
                raise SystemExit(f"{role}: version 1 was not fetched: {got['error']}")
            models[role] = got["result"]["id"]
        pictures = Pictures(out)
        names = {r: x["name"].replace("-", " ") for r, x in runs["roles"].items()}
        for role in ORDER:
            pictures.take(windows[role], models[role], f"0{role}-version-1", "version 1")
        made = {r: {} for r in ORDER}
        began = time.time()
        with concurrent.futures.ThreadPoolExecutor(5) as pool:
            list(pool.map(lambda r: play(windows[r], runs["roles"][r]["clean"], models[r], made[r], pictures), ORDER))
        say(f"  the five have changed their models at the same time, in {time.time() - began:.0f} s")
        files = {r: base64.b64decode(windows[r].five("model", models[r])) for r in ORDER}
        trial = Trial(out, server, windows, runs["expected_conflicts"], pictures, names)
        last = trial.deliver("together", document, base, files, ORDER, True)
        (out / "merged.ifc").write_bytes(last)
        for order in [] if a.clean_only else runs["orders"]:
            again = windows[order[0]].five("make", base64.b64encode(base).decode())
            trial.deliver(order, again, base, files, order, False)
        if not a.clean_only:
            pairs = runs["clash_pairs"]
            both = {}
            for role in dict.fromkeys(r for pair in pairs for r in pair):
                play(windows[role], runs["roles"][role]["clash"], models[role], made[role], pictures, "clash-")
                both[role] = base64.b64decode(windows[role].five("model", models[role]))
            for pair in pairs:
                again = windows[pair[0]].five("make", base64.b64encode(base).decode())
                trial.deliver("clash" + "".join(pair), again, base, both, "".join(pair), False)
        for role in ORDER[1:]:  # the film is made by one window, with the memory of the others given back
            windows.pop(role).close()
        try:
            pictures.film(windows["A"], names, out / "five-clients")
        except (RuntimeError, OSError, TimeoutError) as err:
            fault(f"the film was not made: {str(err)[:300]}")
        (out / "result.json").write_text(json.dumps({"versions": trial.rows, "faults": bad}, ensure_ascii=False, indent=1), encoding="utf-8")
    finally:
        say("Memory, the most each window took (private, GB): " + ", ".join(f"{r} {v:.2f}" for r, v in memory.most.items()))
        say(f"  all windows together at most {memory.most_together:.1f} GB; least free {memory.least_free:.1f} GB, least left with the page file {memory.least_commit:.1f} GB")
        for x in windows.values():
            x.close()
    say(f"===== five clients: {len(bad)} wrong")
    return 1 if bad else 0


if __name__ == "__main__":
    # The start file's server and its database outlive this process only until the machine is thrown away.
    code = main()
    sys.stdout.flush()
    os._exit(code)
