#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""The optional extension for Claude Desktop, dataspatium.mcpb: made of extension/ and tried (P-2834, F830 a).

An .mcpb file is a ZIP with a manifest.json and a local MCP server (github.com/modelcontextprotocol/mcpb). Ours holds server.js, which uses
nothing but Node.js's own modules, the app's icon and its licence; the version is the app's. The same files give the same bytes. The app
never needs the file: it lies beside the release's ZIP on GitHub under a name without a version, so that its address stays the same.

    python -I tools/build_extension.py make <folder>   writes dataspatium.mcpb there
    python -I tools/build_extension.py --check         the file's parts, then the server out of the packed file with Node.js and this script
                                                       as the app and as the AI program; without Node.js only the parts
Standard library only.
"""
from __future__ import annotations

import http.client
import importlib.util
import itertools
import json
import os
import pathlib
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
NAME = "dataspatium.mcpb"
NODE = r'const m = require("./server.js"); m.main({ callMs: 4000, openAddress: async (x) => { process.stderr.write("LINK " + x + "\n"); } });'


def parts() -> dict[str, bytes]:
    version = re.search(r"^\s*Dataspatium\.version = '(\d+\.\d+\.\d+)';", (ROOT / "src/platform/registry.js").read_text(encoding="utf-8"), re.M)
    if not version:
        raise SystemExit("build_extension: no version in src/platform/registry.js")
    manifest = json.loads((ROOT / "extension/manifest.json").read_text(encoding="utf-8"))
    manifest["version"] = version[1]
    return {"manifest.json": (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
            "server.js": (ROOT / "extension/server.js").read_bytes().replace(b"\r\n", b"\n"),
            "icon.png": (ROOT / "src/ui/design/icon-512.png").read_bytes(),
            "LICENSE": (ROOT / "LICENSE").read_bytes().replace(b"\r\n", b"\n")}


def make(folder: pathlib.Path) -> pathlib.Path:
    folder.mkdir(parents=True, exist_ok=True)
    out = folder / NAME
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in parts().items():
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, data)
    return out


def check_parts() -> dict:
    got = parts()
    m = json.loads(got["manifest.json"])
    code = got["server.js"].decode("utf-8")
    assert {"manifest_version", "name", "version", "description", "author", "server"} <= set(m), sorted(m)
    assert m["server"]["entry_point"] in got and m["icon"] in got and m["server"]["type"] == "node"
    assert set(re.findall(r"require\('([^']+)'\)", code)) <= {"./manifest.json"} | {"node:" + x for x in ("http", "crypto", "child_process", "fs", "os", "path", "url")}, "only Node.js's own modules"
    assert not re.search(r"\bfetch\(|https?\.request|\beval\(|new Function|shell: *true|console\.", code), "no call to the net, no code from text, no shell, no log"
    return m


class Chat:
    """The AI program: one JSON-RPC message a line over the server's streams."""

    def __init__(self, folder, node, app):
        self.proc = subprocess.Popen([node, "-e", NODE], cwd=folder, env=dict(os.environ, DATASPATIUM_APP=app), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.answers, self.errors = {}, queue.Queue()
        self.lines, self.said, self.lock = [], [], threading.Condition()
        threading.Thread(target=self.read, daemon=True).start()
        threading.Thread(target=lambda: [self.err(x.decode("utf-8", "replace")) for x in self.proc.stderr], daemon=True).start()

    def err(self, line):
        self.said.append(line)
        self.errors.put(line)

    def read(self):
        for line in self.proc.stdout:
            self.lines.append(line.decode("utf-8"))
            msg = json.loads(line)
            with self.lock:
                self.answers[msg.get("id")] = msg
                self.lock.notify_all()

    def send(self, mid, method, params=None):
        msg = {"jsonrpc": "2.0", "method": method, "params": params or {}}
        if mid is not None:
            msg["id"] = mid
        self.proc.stdin.write((json.dumps(msg) + "\n").encode("utf-8"))
        self.proc.stdin.flush()

    def answer(self, mid, timeout=20):
        with self.lock:
            assert self.lock.wait_for(lambda: mid in self.answers, timeout), "no answer to %s: %s" % (mid, self.said)
            return self.answers[mid]

    def tool(self, mid, name, arguments=None):
        self.send(mid, "tools/call", {"name": name, "arguments": arguments or {}})

    def result(self, mid):
        out = self.answer(mid)["result"]
        return out["isError"], out["content"][0]["text"]

    def link(self):
        line = self.errors.get(timeout=20)
        assert line.startswith("LINK "), line
        return line[5:].strip()


def check_server(folder, node, version) -> None:
    app = "https://app.example/x/"
    chat = Chat(folder, node, app)
    port = 0

    def call(method, path, body=None, token="", origin="https://app.example", host=""):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=40)
        headers = {k: v for k, v in (("Origin", origin), ("Host", host or "127.0.0.1:%d" % port), ("Authorization", "Bearer " + token if token else "")) if v}
        c.request(method, path, body=json.dumps(body).encode() if body is not None else None, headers=headers)
        res = c.getresponse()
        text = res.read().decode("utf-8")
        c.close()
        return res.status, json.loads(text) if text else None

    def picked(token):
        for _ in range(100):
            got = call("GET", "/commands/next?wait=1", token=token)[1]
            if got.get("id"):
                return got
        raise AssertionError("nothing in the queue")

    try:
        chat.send(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "prov\u0007klient", "version": "3"}})
        hello = chat.answer(1)["result"]
        assert hello["serverInfo"]["version"] == version and hello["protocolVersion"] == "2025-06-18", hello
        chat.send(None, "notifications/initialized")
        chat.send(2, "tools/list")
        assert [t["name"] for t in chat.answer(2)["result"]["tools"]] == ["open_app", "list_commands", "run_command", "read_run", "stop_run"]
        chat.tool(3, "run_command", {"command": "list_datasets"})
        assert chat.result(3)[0] is True and "open_app" in chat.result(3)[1]
        chat.tool(4, "open_app")
        link = chat.link()
        m = re.match(r"^https://app\.example/x/#/hantera/bryggan\?port=(\d+)&kod=([\w-]{32})$", link)
        assert m, link
        port, code = int(m[1]), m[2]
        # Another page, a caller without a page, and a name that is not this computer's get nothing and leave the code.
        for origin, host in (("https://evil.example", ""), ("null", ""), ("", ""), ("http://localhost", ""), ("https://app.example.evil.example", ""), ("https://app.example", "evil.example:%d" % port), ("https://app.example", "127.0.0.1.evil.example")):
            assert call("POST", "/pair", {"code": code}, origin=origin, host=host)[0] == 403, (origin, host)
        assert call("POST", "/pair", {"code": "x" * 32})[0] == 403 and call("POST", "/pair", {"code": "x" * 5000})[0] == 413 and call("GET", "/")[0] == 401
        status, out = call("POST", "/pair", {"code": code})
        token = out["token"]
        assert status == 200 and call("POST", "/pair", {"code": code})[0] == 403, "the code gives a token once"
        assert call("GET", "/", token="x" * 32)[0] == 401 and call("GET", "/", token=token, origin="null")[0] == 403
        info = call("GET", "/", token=token)[1]
        assert info["commands"] is True and info["kinds"] == [] and call("GET", "/chat", token=token)[1] == {"url": "", "key": "", "clients": ["provklient"]}, info
        for method, path in (("POST", "/commands"), ("POST", "/query"), ("POST", "/fetch"), ("POST", "/mcp"), ("POST", "/stop")):
            assert call(method, path, {}, token=token)[0] == 404, path
        catalog = [{"name": "list_datasets", "writes": False, "description": "The datasets. More.", "parameters": {"type": "object"}}, {"name": "run_plan", "writes": True, "description": "Runs a plan.", "parameters": {"type": "object", "properties": {"name": {"type": "string"}}}}]
        call("POST", "/commands/catalog", {"commands": catalog}, token=token)
        assert chat.result(4) == (False, "The app is open and connected, with 2 commands. Call list_commands to see them."), chat.result(4)
        chat.tool(5, "list_commands")
        assert chat.result(5)[1] == "list_datasets: The datasets.\nrun_plan (changes something: approved by the person): Runs a plan.", chat.result(5)
        chat.tool(6, "list_commands", {"names": ["run_plan"]})
        assert json.loads(chat.result(6)[1]) == [catalog[1]]
        args = {"text": "Åäö \u2013 <b>", "n": [1, 2.5]}
        chat.tool(7, "run_command", {"command": "list_datasets", "arguments": args})
        nxt = picked(token)
        assert nxt["name"] == "list_datasets" and nxt["args"] == args and {k: nxt["client"][k] for k in ("name", "version")} == {"name": "provklient", "version": "3"} and re.fullmatch(r"[0-9a-f]{16}", nxt["client"]["session"]) and nxt["clients"] == ["provklient"], nxt
        chat.send(8, "ping")
        assert chat.answer(8)["result"] == {}, "another message is answered while the call waits"
        call("POST", "/commands/%s/result" % nxt["id"], {"ok": True, "result": {"name": "Blå"}}, token=token)
        assert chat.result(7) == (False, '{"name":"Blå"}'), chat.result(7)
        chat.tool(9, "run_command", {"command": "run_plan"})
        nxt = picked(token)
        call("POST", "/commands/%s/result" % nxt["id"], {"ok": False, "error": "Nej"}, token=token)
        assert chat.result(9) == (True, '{"error":"Nej"}'), chat.result(9)
        # What the chat takes back is stopped in the app.
        chat.tool(10, "run_command", {"command": "run_plan"})
        nxt = picked(token)
        chat.send(None, "notifications/cancelled", {"requestId": 10})
        time.sleep(0.5)
        assert call("GET", "/commands/" + nxt["id"], token=token)[1]["state"] == "cancelling" and 10 not in chat.answers
        call("POST", "/commands/%s/result" % nxt["id"], {"ok": False, "error": "Stopped"}, token=token)
        # Pictures and long runs, as over the bridges.
        spec = importlib.util.spec_from_file_location("mcp_runs", ROOT / "tools/mcp_runs.py")
        runs = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(runs)
        ids = itertools.count(100)

        class Way:
            def start(self, name, arguments):
                mid = next(ids)
                if name in ("read_run", "stop_run"):
                    chat.tool(mid, name, arguments)
                else:
                    chat.tool(mid, "run_command", {"command": name, "arguments": arguments})
                return lambda: chat.answer(mid)["result"]

            def tool(self, name, arguments):
                return self.start(name, arguments)()

            def picked(self):
                return picked(token)

            def post(self, cid, body):
                assert call("POST", "/commands/%s/result" % cid, body, token=token)[0] == 200

            def state(self, cid):
                return call("GET", "/commands/" + cid, token=token)[1]["state"]

        runs.check(Way())
        # The page goes: a new link, and the old token opens nothing more.
        s = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        s.request("GET", "/commands/next?wait=20", headers={"Origin": "https://app.example", "Authorization": "Bearer " + token})
        time.sleep(0.5)
        s.sock.close()
        time.sleep(0.5)
        chat.tool(12, "open_app")
        again = chat.link()
        assert again != link and call("GET", "/", token=token)[0] == 401
        said = "".join(chat.lines) + "".join(x for x in chat.said if not x.startswith("LINK "))
        assert not [x for x in (code, token, again.split("kod=")[1]) if x in said], "neither code nor token reaches the chat or a log"
    finally:
        chat.proc.stdin.close()
        assert chat.proc.wait(timeout=10) == 0, "it ends with the chat"

    # The app in a folder: the browser gets a page of one line, which is gone when the code has been used.
    chat = Chat(folder, node, str(ROOT / "index.html"))
    try:
        chat.send(1, "initialize", {})
        chat.tool(2, "open_app")
        page = pathlib.Path(urllib_path(chat.link()))
        m = re.search(r'location\.replace\("(file:[^"]+index\.html)#/hantera/bryggan\?port=(\d+)&kod=([\w-]+)"\)', page.read_text(encoding="utf-8"))
        assert m, page.read_text(encoding="utf-8")
        port = int(m[2])
        assert call("POST", "/pair", {"code": m[3]})[0] == 403 and call("POST", "/pair", {"code": m[3]}, origin="null")[0] == 200
        assert not page.exists() and (page.parent == ROOT.resolve() or not page.parent.exists()), "no page left"
    finally:
        chat.proc.stdin.close()
        chat.proc.wait(timeout=10)


def urllib_path(address: str) -> str:
    from urllib.request import url2pathname
    return url2pathname(address[len("file:"):] if os.name != "nt" else address[len("file:///"):])


def main(args: list[str]) -> int:
    if len(args) == 2 and args[0] == "make":
        check_parts()
        out = make(pathlib.Path(args[1]))
        print("%s, %d bytes" % (out, out.stat().st_size))
        return 0
    if args == ["--check"]:
        m = check_parts()
        node = shutil.which("node")
        with tempfile.TemporaryDirectory() as tmp:
            one = make(pathlib.Path(tmp, "a"))
            assert one.read_bytes() == make(pathlib.Path(tmp, "b")).read_bytes(), "the same files give the same bytes"
            if node:
                with zipfile.ZipFile(one) as z:
                    z.extractall(pathlib.Path(tmp, "c"))
                check_server(pathlib.Path(tmp, "c"), node, m["version"])
        print("build_extension: ok" if node else "build_extension: the parts are ok; the server is not tried without Node.js")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
