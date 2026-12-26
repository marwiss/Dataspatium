#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Runs the app's commands from the command line, all the way: tools/dataspatium.py, a real bridge (tools/db_bridge.py or, with `ps`,
tools/db-bridge.ps1) and the app in Edge without a window, with a table that is open to an AI and one that is not.

The page is tests/index.html with tests/command-line-live.test.js, in a profile of its own that is removed. Made-up data, nothing leaves
the computer. Made for GitHub's machines. Standard library only.

Usage:
    python -I tools/check_command_line.py [ps]
"""
import importlib.util
import json
import os
import pathlib
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
CLI = ROOT / "tools/dataspatium.py"
SECRET = re.compile("zirkon|obsidian|kryptonit|vanadin", re.I)


def main():
    kind = "ps" if sys.argv[1:] == ["ps"] else "py"
    spec = importlib.util.spec_from_file_location("dataspatium_cli", CLI)
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    exe = cli.find_browser("edge") or cli.find_browser("chrome")
    if not exe:
        sys.exit("No Edge or Chrome on this computer.")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    token = secrets.token_hex(24)
    root = "http://127.0.0.1:%d" % port
    if kind == "ps":
        cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ROOT / "tools/db-bridge.ps1"), "-Port", str(port), "-Token", token, "-AllowCommands"]
    else:
        cmd = [sys.executable, "-I", str(ROOT / "tools/db_bridge.py"), "--port", str(port), "--token", token, "--allow-commands"]
    profile = tempfile.mkdtemp(prefix="dataspatium-cli-")
    said = []
    bridge = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    threading.Thread(target=lambda: [said.append(x.decode("utf-8", "replace").strip()) for x in bridge.stdout], daemon=True).start()
    page, lines = None, []

    def ask(path):
        req = urllib.request.Request(root + path, headers={"Authorization": "Bearer " + token})
        with urllib.request.urlopen(req, timeout=10) as res:
            return res.read().decode("utf-8")

    outs = []

    def run(*args, given=None):
        """What dataspatium.py printed and how it ended."""
        done = subprocess.run([sys.executable, "-I", str(CLI), "--bridge", root, "--token", token, *args], input=given, capture_output=True, timeout=120, check=False)
        text = done.stdout.decode("utf-8")
        outs.append(text + done.stderr.decode("utf-8", "replace"))
        return done.returncode, text

    def command(name, args):
        code, text = run("run", name, "--args", json.dumps(args, ensure_ascii=False))
        out = json.loads(text)
        assert code == (0 if out["ok"] else 1), (name, code, out)
        return out

    try:
        for _ in range(150):
            try:
                ask("/")
                break
            except OSError:
                time.sleep(0.2)
        else:
            raise AssertionError("the bridge never came")
        url = (ROOT / "tests/index.html").as_uri() + "?" + urllib.parse.urlencode({"files": "command-line-live", "commandbridge": root, "commandtoken": token})
        # A page of the check's own; Ubuntu lets no program outside its own list make the sandbox.
        loose = ["--no-sandbox"] if sys.platform.startswith("linux") else []
        page = subprocess.Popen([exe, *loose, "--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--enable-logging=stderr", "--v=0", "--user-data-dir=" + profile, url],
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        threading.Thread(target=lambda: [lines.append(x.decode("utf-8", "replace").strip()) for x in page.stderr], daemon=True).start()
        for _ in range(240):
            if json.loads(ask("/commands/catalog")).get("connected"):
                break
            time.sleep(0.5)
        else:
            raise AssertionError("the app never came")

        code, text = run("list")
        assert code == 0 and "read_rows" in text and "render_map" in text, text[:300]
        listed = command("list_datasets", {})
        assert listed["ok"] and [x["name"] for x in listed["result"]["datasets"]] == ["Granlistan"] and listed["result"].get("withheld"), listed
        rows = command("read_rows", {"dataset": "Granlistan", "columns": ["kommun"], "order_by": "kommun"})
        assert rows["result"]["rows"] == [["Ale"], ["Bor\u00e5s"]], rows
        # A name that is held back and one that is of nothing have the same answer, whatever is asked, and neither is approved.
        for name, args in (("read_rows", {}), ("describe_dataset", {}), ("run_sql", {"sql": "select * from data"}), ("export_dataset", {"format": "csv"}), ("render_map", {}),
                           ("apply_operation", {"operation": "rename_column", "params": json.dumps({"column": "antal", "name": "n"})})):
            shut, none = (command(name, dict(args, dataset=x)) for x in ("Zirkonvalvet", "Finnsinte"))
            assert shut["ok"] is False and dict(shut, id=0) == dict(none, id=0), (name, shut, none)
        changed = command("apply_operation", {"dataset": "Granlistan", "operation": "rename_column", "params": json.dumps({"column": "antal", "name": "n"})})
        assert changed["ok"], changed
        assert command("read_rows", {"dataset": "Granlistan", "columns": ["n"]})["result"]["columns"] == ["n"]
        # The same over MCP on standard input.
        calls = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "prov", "version": "1"}}}, {"jsonrpc": "2.0", "method": "notifications/initialized"}]
        calls += [{"jsonrpc": "2.0", "id": i, "method": "tools/call", "params": {"name": "describe_dataset", "arguments": {"dataset": x}}} for i, x in ((2, "Granlistan"), (3, "Zirkonvalvet"), (4, "Finnsinte"))]
        code, text = run("mcp", given=("".join(json.dumps(x) + "\n" for x in calls)).encode("utf-8"))
        got = {x["id"]: x["result"] for x in map(json.loads, text.splitlines()) if "result" in x}
        assert code == 0 and not got[2]["isError"] and got[3]["isError"] and got[3]["content"] == got[4]["content"], text[:1200]
        log = command("list_ai_log", {"limit": 100})
        assert log["ok"] and len(log["result"]["entries"]) > 15, log
        assert command("create_dataset", {"kind": "table", "name": "Provet klart", "values": {"columns": [{"name": "a", "type": "text"}]}})["ok"]
        for _ in range(100):
            done = next((x for x in lines if "DATASPATIUM-TESTS:" in x), "")
            if done:
                break
            time.sleep(0.2)
        assert re.search(r"pass=[1-9]\d* fail=0", done), [x for x in lines if "DATASPATIUM" in x or "FAIL" in x][-8:]
        for what, text in (("a program", "\n".join(outs)), ("the bridge's log", ask("/log")), ("the bridge's window", "\n".join(said))):
            at = SECRET.search(text)
            assert not at, "%s was told: %s" % (what, text[max(0, at.start() - 100):at.end() + 60])
    except Exception:
        print("\n".join(x[:400].replace(token, "...") for x in said[-12:] + lines[:6] + [y for y in lines if "DATASPATIUM" in y or "FAIL" in y][-12:]))
        raise
    finally:
        for proc in (page, bridge):
            if proc and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(10)
                except subprocess.TimeoutExpired:
                    proc.kill()
        shutil.rmtree(profile, ignore_errors=True)
    print("check_command_line (%s): ok, %d runs" % (kind, len(outs)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
