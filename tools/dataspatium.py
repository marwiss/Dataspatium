#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Dataspatium from the command line, and as an MCP server, through the database bridge.

The app runs in the browser and cannot listen, so a program on the computer reaches it through the bridge
(tools/db_bridge.py or tools/db-bridge.ps1, started with --allow-commands / -AllowCommands): the program queues a command,
the app picks it up when Styrning utifrån is on (Hantera -> Internetåtkomst), runs it under its own rules (a command that
changes something is approved by the person in the app) and answers back. The commands are the app's own (data/commands):
`list` prints them with their JSON Schemas, and `run <command> --help` tells of one from the app's own register, without the app or
the bridge. An operation is a command too, by its address: `table.rename_column`, `model.create_wall`.

Usage:
    python tools/dataspatium.py list
    python tools/dataspatium.py run <command> [--args '{"dataset": "Befolkning"}'] [--timeout 300]
    python tools/dataspatium.py run <command> --help
    python tools/dataspatium.py run import_file --file kommuner.csv
    python tools/dataspatium.py run fetch_file --args '{"file": "Kommuner.xlsx"}' --out Kommuner.xlsx
    python tools/dataspatium.py run render_section --args '{"dataset": "Huset", "kind": "plan", "storey": "Plan 1"}' --out plan.png
    python tools/dataspatium.py plan <flow.json> [--name "Månadsrapport"]
    python tools/dataspatium.py mcp
    python tools/dataspatium.py open [--profile DIR] [--browser edge|chrome]
    python tools/dataspatium.py headless [--profile DIR] [--browser edge|chrome] [--wait 1800]
    python tools/dataspatium.py schedule [--profile DIR] [--at 06:00]

The bridge's address and token come from --bridge and --token, else from DATASPATIUM_BRIDGE and DATASPATIUM_TOKEN
(the bridge prints both when it starts). A program that runs several commands says what it is called with --as NAME (or
DATASPATIUM_AS), before the command: the app shows the name, and a yes to give it pictures holds for all its runs. Answers are JSON on stdout; the exit code is 1 when a command fails.
`--file` sends a file of this computer as import_file's content, and `--out` writes the file that fetch_file answers with, never over
one that is there; the person approves both in the app, and reviews the personal data in what goes out. `--out` also writes the picture
that a command draws (render_section and the like). A picture is never printed: without `--out` the answer has its measures, and says how it is
fetched.
`mcp` speaks the Model Context Protocol over stdio (newline-delimited JSON-RPC), so that an AI tool on the computer
sees the app's commands as its tools. Standard library only.

`open`, `headless` and `schedule` need no bridge (IB-13). The app keeps its datasets and flows in the browser profile, so a run
without a window needs a profile of its own that the person also opens the app in: `open` starts Edge or Chrome with that profile
(by default Dataspatium/profil under LOCALAPPDATA), `headless` opens the same profile without a window with `?korning=1`, where
the app runs the flows marked to run at start and, when chosen, checks the watches, exactly as at any start and without asking
anything, prints `DATASPATIUM-RUN: ...` and is closed; the counts are printed as JSON (exit 1 when a flow failed, 2 when the run
did not finish). `schedule` prints the command that makes the computer's scheduler run `headless` every day; it changes nothing
itself. Close the app's window with that profile before a run: a browser holds its profile.
"""
import argparse
import base64
import hashlib
import json
import math
import os
import pathlib
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

VERSION = "1.0.0"
MCP_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")


class BridgeError(Exception):
    pass


class Client:
    """The bridge as a program sees it: submit a command and wait for the app's answer."""

    def __init__(self, bridge, token, timeout=300.0):
        self.bridge = bridge.rstrip("/")
        self.token = token
        self.timeout = timeout
        self.client = {"name": "dataspatium.py", "version": VERSION, "session": secrets.token_hex(8)}

    def named(self, name):
        """A single run of the command line is a program of its own, so a yes in the app to give it pictures would end with it: without a
        name none is asked for more than the one picture. A program that runs several names itself (--as), and its runs are then one."""
        name = "".join(c for c in name if c.isprintable()).strip()
        if len(name) > 80:
            # Between two words, as the bridge and the app do it.
            cut = name[:80].rpartition(" ")[0].rstrip(" ,;:(") or name[:79]
            name = cut + "\u2026"
        self.client["session"] = hashlib.sha256(("%s\n%s" % (self.token, name)).encode("utf-8")).hexdigest()[:16] if name else ""
        if name:
            self.client["name"] = "%s (dataspatium.py)" % name

    def call(self, method, path, body=None, timeout=70):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(self.bridge + path, data=data, method=method)
        req.add_header("Authorization", "Bearer " + self.token)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return json.loads(res.read().decode("utf-8") or "{}")
        except urllib.error.HTTPError as err:
            try:
                detail = json.loads(err.read().decode("utf-8")).get("error") or ""
            except Exception:  # noqa: BLE001 - the status is enough then
                detail = ""
            raise BridgeError("%s %s: %s" % (err.code, err.reason, detail or path)) from None
        except urllib.error.URLError as err:
            raise BridgeError("Bryggan svarar inte på %s (%s). Starta tools/db_bridge.py med --allow-commands." % (self.bridge, err.reason)) from None

    def catalog(self):
        return self.call("GET", "/commands/catalog")

    def cancel(self, cid):
        """Cancels a queued command at once; a running one is stopped by the app at its next check."""
        return self.call("POST", "/commands/%s/cancel" % cid, {})

    def run(self, name, args, timeout=None):
        """Queues the command and waits for the answer: {ok, result, error}. Ctrl+C cancels it on the bridge and waits for the app's
        last word, briefly."""
        started = self.call("POST", "/commands", {"client": self.client, "name": name, "args": args or {}})
        cid = started["id"]
        try:
            return self.wait(cid, timeout or self.timeout)
        except KeyboardInterrupt:
            try:
                self.cancel(cid)
                out = self.wait(cid, 10)
            except (BridgeError, KeyboardInterrupt):
                out = {}
            if out.get("state") == "done":
                return out
            return {"ok": False, "error": "Avbrutet", "cancelled": True, "id": cid}

    def wait(self, cid, timeout):
        end = time.time() + timeout
        while True:
            left = end - time.time()
            if left <= 0:
                return {"ok": False, "error": "Inget svar inom %d s; kommandot kan vänta på ett godkännande i appen" % timeout, "id": cid}
            status = self.call("GET", "/commands/%s?wait=%d" % (cid, max(1, min(30, int(left)))))
            if status.get("state") in ("done", "cancelled"):
                return {"ok": bool(status.get("ok")), "result": status.get("result"), "error": status.get("error"), "cancelled": bool(status.get("cancelled")), "state": "done"}
            time.sleep(0.5 if status.get("state") == "cancelling" else 0.2)


def flow_steps(path):
    """The steps of a flow file (dataspatium-flow/1) or of a bare list of steps."""
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict) and isinstance(data.get("steps"), list):
        return data.get("name") or "", data["steps"]
    if isinstance(data, list):
        return "", data
    raise SystemExit("The file holds neither a flow nor a list of steps: " + path)


MAX_FILE = 64 * 1024 * 1024


def with_file(args, path):
    """import_file's arguments with a file of this computer as its content, under its own name unless one is given."""
    if os.path.getsize(path) > MAX_FILE:
        raise SystemExit("%s is larger than %d MB, the most a command takes in" % (path, MAX_FILE // 1024 // 1024))
    with open(path, "rb") as f:
        return dict({"name": os.path.basename(path)}, **dict(args, content_base64=base64.b64encode(f.read()).decode("ascii")))


def save_file(out, path):
    """Writes the file that fetch_file answered with to `path`, and gives the answer without its content."""
    result = dict(out["result"])
    content = result.pop("content")
    data = base64.b64decode(content) if result.get("encoding") == "base64" else content.encode("utf-8")
    with open(path, "xb") as f:
        f.write(data)
    return dict(out, result=dict(result, saved=os.path.abspath(path)))


def draws(name):
    """Whether a command answers with a picture, by the app's register; None where the register is not beside this script."""
    try:
        return any("image" in (c["returns"].get("properties") or {}) for c in register()["commands"] if name == c["name"] or name in c.get("replaces", []))
    except (OSError, IndexError, ValueError):
        return None


def picture_bytes(image):
    """The picture of an answer, or None when it is none that this script knows."""
    data, kind = str(image.get("base64") or ""), str(image.get("mime_type") or "")
    if kind not in PICTURES or not data.startswith(PICTURES[kind]) or len(data) % 4 or not re.fullmatch(r"[A-Za-z0-9+/]+={0,2}", data):
        return None
    return base64.b64decode(data)


def save_picture(out, path):
    """Writes the picture of a command's answer to `path`; an answer without one says so, and that nothing was written."""
    image = out["result"].get("image") if isinstance(out.get("result"), dict) else None
    data = picture_bytes(image) if isinstance(image, dict) else None
    if data is None:
        return dict(out, ok=False, error="The answer has no picture to write: the person may have said no to handing it out, or it was drawn in another format. Nothing was written; fetch_file hands out the file.")
    with open(path, "xb") as f:
        f.write(data)
    return dict(out, result=dict(out["result"], image=dict({k: v for k, v in image.items() if k != "base64"}, saved=os.path.abspath(path))))


def without_pictures(value):
    """An answer to print: each picture in it, also in the steps of a plan, as its measures and how it is fetched, never as base64."""
    if isinstance(value, list):
        return [without_pictures(x) for x in value]
    if not isinstance(value, dict):
        return value
    out = {k: without_pictures(v) for k, v in value.items()}
    image = value.get("image")
    if isinstance(image, dict) and "base64" in image:
        name = value.get("file") if isinstance(value.get("file"), str) else next((x for x in value.get("files") or [] if isinstance(x, str)), None)
        out["image"] = {k: v for k, v in image.items() if k != "base64"}
        out["image"]["fetch"] = ("run fetch_file --args '%s' --out FILE, or the command again with --out FILE" % json.dumps({"file": name}, ensure_ascii=False)) if name else "the command again with --out FILE"
    if str(value.get("type") or "").startswith("image/") and value.get("encoding") == "base64" and "content" in value:
        out.pop("content")
        out["fetch"] = "the command again with --out FILE"
    return out


# ---------------------------------------------------------------------------- MCP over stdio
# The words, the two tools and the picture are the bridge's own for /mcp (tools/db_bridge.py), which is not imported: this file stands alone.
MCP_RUNNING = "The command still runs, or waits for the person's answer in the app. Call read_run with this number for its answer, or stop_run to stop it."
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


class Mcp:
    """A Model Context Protocol server: the app's commands as tools, every call relayed through the bridge."""

    # A call waits this long for its answer before it gets the number of the run: an AI program gives up after a minute or more.
    WAIT = 50.0
    STOP_WAIT = 10.0

    def __init__(self, client, wait=0):
        self.client = client
        self.wait = float(wait or self.WAIT)
        self.lock = threading.Lock()
        self.runs = set()
        self.calls = {}

    def tools(self):
        cat = self.client.catalog()
        out = []
        for c in cat.get("commands") or []:
            if c["name"] in ("read_run", "stop_run"):
                continue
            schema = c.get("parameters") or {"type": "object", "properties": {}}
            desc = str(c.get("description") or "")
            if c.get("writes"):
                desc += " Changes the app: the person approves it in the app before it runs."
            out.append({"name": c["name"], "description": desc, "inputSchema": schema, "annotations": {"readOnlyHint": not c.get("writes")}})
        if not cat.get("connected"):
            sys.stderr.write("dataspatium mcp: no app is connected to the bridge yet\n")
        return out + MCP_RUN_TOOLS

    def call(self, name, args, mid):
        """A tool call: the command's answer, or the number of its run when that takes long; read_run and stop_run take it from there.
        Only the runs that this connection started are known here."""
        if name in ("read_run", "stop_run"):
            cid = str(args.get("run") or "")
            with self.lock:
                mine = cid in self.runs
            if not mine:
                return mcp_content(False, None, MCP_NO_RUN)
            return self.stop(cid) if name == "stop_run" else self.answer(cid)
        cid = self.client.call("POST", "/commands", {"client": self.client.client, "name": name, "args": args})["id"]
        with self.lock:
            self.runs.add(cid)
            self.calls[json.dumps(mid)] = cid
        try:
            return self.answer(cid)
        finally:
            with self.lock:
                self.calls.pop(json.dumps(mid), None)

    def settled(self, cid, wait):
        end = time.time() + wait
        while True:
            out = self.client.call("GET", "/commands/%s?wait=%d" % (cid, max(0, min(30, math.ceil(end - time.time())))))
            if out.get("state") in ("done", "cancelled") or time.time() >= end:
                return out
            time.sleep(0.3)

    def answer(self, cid):
        out = self.settled(cid, self.wait)
        if out.get("state") in ("done", "cancelled"):
            return mcp_content(bool(out.get("ok")), out.get("result"), out.get("error"))
        words = MCP_RUNNING if self.client.catalog().get("connected") else MCP_SILENT
        return mcp_content(True, {"run": cid, "state": "stopping" if out.get("state") == "cancelling" else out.get("state"), "message": words}, None)

    def cancel(self, cid):
        try:
            self.client.cancel(cid)
        except BridgeError:  # done already, or gone
            pass

    def stop(self, cid):
        self.cancel(cid)
        out = self.settled(cid, self.STOP_WAIT)
        if out.get("state") not in ("done", "cancelled"):
            said = {"state": "stopping", "message": "The app stops it as soon as what it is doing is whole. Call read_run to see how it ended."}
        elif out.get("ok"):
            said = {"state": "finished", "message": "The command was done before it could be stopped. Call read_run for its answer."}
        else:
            said = {"state": "stopped", "message": str(out.get("error") or "")}
        return mcp_content(True, dict({"run": cid}, **said), None)

    def handle(self, msg):
        method = msg.get("method")
        mid = msg.get("id")
        params = msg.get("params") or {}
        if method == "initialize":
            wanted = str(params.get("protocolVersion") or "")
            if isinstance(params.get("clientInfo"), dict):
                self.client.client = dict(params["clientInfo"], session=self.client.client.get("session"))
            version = wanted if wanted in MCP_VERSIONS else MCP_VERSIONS[-1]
            return {"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": version, "capabilities": {"tools": {"listChanged": False}}, "serverInfo": {"name": "dataspatium", "version": VERSION},
                                                            "instructions": "The tools are the commands of the Dataspatium app open on this computer. Read with list_datasets, describe_dataset, read_rows and run_sql before changing anything; a tool that changes something runs only after the person approves it in the app. For a building model (IFC), list_operations with group model lists the modelling operations and describe_operation gives one's arguments, query_model reads the model, check_model_changes tries steps without changing anything, and change_model applies them as one undoable change set."}}
        if method == "notifications/cancelled":
            with self.lock:
                cid = self.calls.get(json.dumps(params.get("requestId")))
            if cid:
                self.cancel(cid)
            return None
        if method == "notifications/initialized" or (method or "").startswith("notifications/"):
            return None
        if method == "ping":
            return {"jsonrpc": "2.0", "id": mid, "result": {}}
        if method == "tools/list":
            try:
                return {"jsonrpc": "2.0", "id": mid, "result": {"tools": self.tools()}}
            except BridgeError as err:
                return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32000, "message": str(err)}}
        if method == "tools/call":
            name = str(params.get("name") or "")
            args = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
            try:
                result = self.call(name, args, mid)
            except BridgeError as err:
                result = mcp_content(False, None, str(err))
            return {"jsonrpc": "2.0", "id": mid, "result": result}
        if mid is None:
            return None
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "Method not found: " + str(method)}}

    def serve(self, stdin=sys.stdin, stdout=sys.stdout):
        """One message a line. A tool call has a thread of its own, so that a run can be stopped, and others asked, while it waits."""
        said = threading.Lock()

        def say(answer):
            if answer is not None:
                with said:
                    stdout.write(json.dumps(answer, ensure_ascii=False) + "\n")
                    stdout.flush()

        waiting = []
        for line in stdin:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except ValueError:
                say({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}})
                continue
            for m in msg if isinstance(msg, list) else [msg]:
                if not isinstance(m, dict):
                    continue
                if m.get("method") == "tools/call":
                    one = threading.Thread(target=lambda m=m: say(self.handle(m)), daemon=True)
                    one.start()
                    waiting = [x for x in waiting if x.is_alive()] + [one]
                else:
                    say(self.handle(m))
        for one in waiting:
            one.join(self.wait + 30)
        # The program is gone, and with it the only one who could read an answer or stop what still runs.
        for cid in list(self.runs):
            self.cancel(cid)


# ---- running the app without a window (IB-13) -------------------------------------------------------------------------------
ROOT = pathlib.Path(__file__).resolve().parent.parent
RUN_LINE = re.compile(r"DATASPATIUM-RUN: ((?:\w+=\d+ ?)+)")


def default_profile():
    """The app's own browser profile: one the person opens the app in, so that a run without a window sees the same data."""
    if os.name == "nt":
        return os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Dataspatium", "profil")
    return os.path.join(os.environ.get("XDG_DATA_HOME", os.path.expanduser("~/.local/share")), "dataspatium", "profil")


def find_browser(name):
    """Edge or Chrome on this computer, or None."""
    names = {"edge": ["msedge", "microsoft-edge", "microsoft-edge-stable"],
             "chrome": ["chrome", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]}[name]
    places = []
    if os.name == "nt":
        sub = {"edge": r"Microsoft\Edge\Application\msedge.exe", "chrome": r"Google\Chrome\Application\chrome.exe"}[name]
        for env in ("PROGRAMFILES(X86)", "PROGRAMFILES", "LOCALAPPDATA"):
            if os.environ.get(env):
                places.append(os.path.join(os.environ[env], sub))
    elif sys.platform == "darwin":
        places.append({"edge": "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                       "chrome": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}[name])
    for p in places:
        if os.path.isfile(p):
            return p
    for n in names:
        found = shutil.which(n)
        if found:
            return found
    return None


def page_url(page, query=""):
    return pathlib.Path(page).resolve().as_uri() + query


def parse_run_line(text):
    """The counts of a `DATASPATIUM-RUN:` line in the browser's log, or None."""
    m = RUN_LINE.search(text)
    if not m:
        return None
    return {k: int(v) for k, v in (part.split("=") for part in m.group(1).split())}


def headless(exe, profile, page, wait):
    """Open the app without a window in its profile with ?korning=1 and wait for its line; the counts, or None when it never came."""
    os.makedirs(profile, exist_ok=True)
    cmd = [exe, "--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--enable-logging=stderr", "--v=0",
           "--user-data-dir=" + profile, page_url(page, "?korning=1")]
    proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                            text=True, encoding="utf-8", errors="replace")
    found = {}

    def read():
        for line in proc.stderr:
            counts = parse_run_line(line)
            if counts is not None:
                found["counts"] = counts
                return

    reader = threading.Thread(target=read, daemon=True)
    reader.start()
    reader.join(wait)
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
    return found.get("counts")


def schedule_command(profile, at, browser):
    """The command that makes the computer's scheduler run `headless` every day at `at` (printed, never run here)."""
    run = [sys.executable, str(pathlib.Path(__file__).resolve()), "headless", "--profile", profile, "--browser", browser]
    if os.name == "nt":
        tr = " ".join('\\"%s\\"' % x if " " in x else x for x in run)
        return 'schtasks /Create /TN "Dataspatium" /SC DAILY /ST %s /TR "%s"' % (at, tr)
    hh, mm = at.split(":")
    return "(crontab -l 2>/dev/null; echo '%d %d * * * %s') | crontab -" % (int(mm), int(hh), " ".join(run))


def local(a):
    """open, headless and schedule: no bridge."""
    profile = os.path.abspath(a.profile)
    if a.what == "schedule":
        if not re.match(r"^([01]\d|2[0-3]):[0-5]\d$", a.at):
            sys.exit("--at is a time of day as HH:MM")
        print(schedule_command(profile, a.at, a.browser))
        return 0
    exe = find_browser(a.browser)
    if not exe:
        sys.exit("No %s found on this computer; try --browser %s." % (a.browser, "chrome" if a.browser == "edge" else "edge"))
    if a.what == "open":
        os.makedirs(profile, exist_ok=True)
        subprocess.Popen([exe, "--no-first-run", "--no-default-browser-check", "--user-data-dir=" + profile, page_url(a.page)])
        return 0
    counts = headless(exe, profile, a.page, a.wait)
    if counts is None:
        sys.stderr.write("The run did not finish within %d s. Is the app open with this profile? Close it and try again.\n" % a.wait)
        return 2
    print(json.dumps(counts, ensure_ascii=False))
    return 1 if counts.get("failed") or counts.get("errors") else 0


# ---------------------------------------------------------------------------- help without the app
def register():
    """The app's register of commands (src/data/command-register.js): the JSON between its marker lines."""
    text = (ROOT / "src" / "data" / "command-register.js").read_text(encoding="utf-8")
    return json.loads(text.split("// register:begin\n", 1)[1].split("// register:end", 1)[0])


def help_lines(schema):
    out = []
    for name, s in (schema.get("properties") or {}).items():
        kinds = s.get("type") or []
        kinds = [kinds] if isinstance(kinds, str) else kinds
        may = " (may be left out)" if "null" in kinds or name not in (schema.get("required") or []) else ""
        values = " One of: %s." % ", ".join(str(v) for v in s["enum"]) if s.get("enum") else ""
        out.append("  %s  %s%s\n      %s%s" % (name, " or ".join(k for k in kinds if k != "null") or "any", may, s.get("description") or "", values))
    return out


def command_help(name):
    """What a command or a modelling operation is, as text; None when there is no such one. `table.` operations are told of by the app."""
    reg = register()
    for c in reg["commands"]:
        if name == c["name"] or name in c.get("replaces", []):
            head = [c["name"] + (" (%s is its old name)" % name if name != c["name"] else ""), "", c["description"], ""]
            head.append("Changes the app: the person approves it there first." if c["writes"] else "Only reads.")
            args = help_lines(c["parameters"])
            fields = ", ".join((c["returns"].get("properties") or {}).keys())
            given = " --args '%s'" % json.dumps(c["example"], ensure_ascii=False) if c["example"] else ""
            return "\n".join(head + ["", "Arguments:" if args else "No arguments."] + args + (["", "Answer: " + fields] if fields else []) + ["", "Example:", "  run %s%s" % (c["name"], given)])
    if name.startswith("model."):
        for op in json.loads((ROOT / "python" / "ifc-model-ops" / "model-ops.json").read_text(encoding="utf-8"))["operations"]:
            if op["name"] == name[len("model."):]:
                tool = op.get("tool") or {}
                schema = tool.get("parameters") or tool
                return "\n".join([name, "", op.get("description") or op.get("summary") or "", "", "Changes the model: the person approves it in the app first.", "", "Arguments:", "  dataset  string\n      dataset id or exact name, from list_datasets"] + help_lines(schema))
    if re.match(r"(table|check|analysis)\.", name):
        return "%s\n\nAn operation of Bearbeta, or a check or an analysis. With the app open: run describe_operation --args '{\"operation\": \"%s\"}'" % (name, name)
    return None


# ---------------------------------------------------------------------------- the command line
def main(argv=None):
    # Pipes get UTF-8, which programs expect (the MCP client, a shell script); a console keeps its own code page.
    for stream in (sys.stdout, sys.stderr):
        try:
            if not stream.isatty():
                stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    given = list(sys.argv[1:] if argv is None else argv)
    if "run" in given and given[-1] in ("--help", "-h") and not given[given.index("run") + 1].startswith("-"):
        name = given[given.index("run") + 1]
        text = command_help(name)
        if text is None:
            sys.exit("There is no command %s; `list` gives them all." % name)
        print(text)
        return 0
    p = argparse.ArgumentParser(description="Dataspatium through the database bridge: list, run, cancel, plan or serve MCP; or open the app, run it without a window and schedule that")
    p.add_argument("--bridge", default=os.environ.get("DATASPATIUM_BRIDGE", "http://127.0.0.1:8765"))
    p.add_argument("--token", default=os.environ.get("DATASPATIUM_TOKEN", ""))
    p.add_argument("--timeout", type=float, default=300.0, help="seconds to wait for the app's answer")
    p.add_argument("--as", dest="called", default=os.environ.get("DATASPATIUM_AS", ""), help="what the program that runs the commands is called; the app shows it, and a yes to give it pictures then holds for all its runs")
    sub = p.add_subparsers(dest="what", required=True)
    sub.add_parser("list", help="the app's commands with their schemas")
    r = sub.add_parser("run", help="run one command")
    r.add_argument("command")
    r.add_argument("--args", default="{}", help="the arguments as a JSON object")
    r.add_argument("--file", help="a file of this computer that import_file reads into the app")
    r.add_argument("--out", help="where the file that fetch_file hands out, or the picture that a command draws, is written; it must not exist")
    c = sub.add_parser("cancel", help="cancel a queued or running command by its id")
    c.add_argument("id")
    pl = sub.add_parser("plan", help="run a flow file as a plan (the person approves it once in the app)")
    pl.add_argument("file")
    pl.add_argument("--name", default="")
    m = sub.add_parser("mcp", help="serve the commands as MCP tools over stdio")
    m.add_argument("--wait", type=float, default=0, help="how many seconds a call waits before it gets the number of its run (default 50)")
    for name, text in (("open", "open the app in its own browser profile"),
                       ("headless", "run the flows at start without a window, in that profile"),
                       ("schedule", "print the command that runs `headless` every day (changes nothing itself)")):
        x = sub.add_parser(name, help=text)
        x.add_argument("--profile", default=default_profile(), help="the browser profile the app keeps its data in")
        x.add_argument("--browser", choices=("edge", "chrome"), default="edge")
        x.add_argument("--page", default=str(ROOT / "index.html"), help="the app's index.html")
        if name == "headless":
            x.add_argument("--wait", type=float, default=1800.0, help="seconds to wait for the run")
        if name == "schedule":
            x.add_argument("--at", default="06:00", help="the time of day, HH:MM")
    a = p.parse_args(argv)
    if a.what in ("open", "headless", "schedule"):
        return local(a)
    if not a.token:
        sys.exit("Give the bridge's token with --token or DATASPATIUM_TOKEN (the bridge prints it when it starts).")
    client = Client(a.bridge, a.token, a.timeout)
    if a.what != "mcp":
        client.named(a.called)
    try:
        if a.what == "list":
            print(json.dumps(client.catalog(), ensure_ascii=False, indent=2))
            return 0
        if a.what == "mcp":
            Mcp(client, a.wait).serve()
            return 0
        if a.what == "cancel":
            print(json.dumps(client.cancel(a.id), ensure_ascii=False, indent=2))
            return 0
        if a.what == "run":
            try:
                args = json.loads(a.args)
            except ValueError:
                sys.exit("--args must be a JSON object")
            if a.file and a.command != "import_file" or a.out and a.command != "fetch_file" and draws(a.command) is False:
                sys.exit("--file belongs to import_file, and --out to fetch_file and the commands that draw a picture")
            if a.out and os.path.exists(a.out):
                sys.exit("%s exists already" % a.out)
            out = client.run(a.command, with_file(args, a.file) if a.file else args)
            if a.out and out.get("ok"):
                out = save_file(out, a.out) if a.command == "fetch_file" else save_picture(out, a.out)
        else:
            name, steps = flow_steps(a.file)
            out = client.run("run_plan", {"name": a.name or name or os.path.basename(a.file), "steps": json.dumps(steps, ensure_ascii=False)})
        print(json.dumps(without_pictures(out), ensure_ascii=False, indent=2))
        return 0 if out.get("ok") else 1
    except BridgeError as err:
        sys.stderr.write(str(err) + "\n")
        return 2


if __name__ == "__main__":
    sys.exit(main())
