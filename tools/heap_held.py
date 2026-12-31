#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""What the page holds in memory once a large thing has been closed and removed, and by what (P-3177, P-3161), and which process and which
part of the page the memory goes to while a large model is opened (P-3220).

Edge runs headless on a server of the caller's own (tools/measure-app.ps1 -Part heap) and is driven over its debugging port. tests/perf-app.html
stops at each point (stop=1) until it is let on; at the points named here a heap snapshot is taken, which tools/heap_held.mjs reads with node.
Between the points the private bytes of each of the browser's processes are read ten times a second, and the heap of the page and of each worker
as often as they answer. Meant for GitHub's machines, never for a person's own computer. Only the standard library and node are used.

    python -I tools/heap_held.py --port 8138 --query "parts=map&again=2" --snap "tom app" "borttagen" [--least 2]

Exit code: 0 the page came to its end, 1 it did not or a step failed.
"""
from __future__ import annotations

import argparse
import ctypes
import json
import os
import pathlib
import queue
import shutil
import subprocess
import sys
import tempfile
import threading
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from take_pictures import BROWSERS, Browser  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent


class Counters(ctypes.Structure):
    _fields_ = [("cb", ctypes.c_uint32), ("faults", ctypes.c_uint32)] + [
        (n, ctypes.c_size_t) for n in ("peak_set", "set", "peak_paged", "paged", "peak_other", "other", "commit", "peak_commit", "private")]


def private_of(pid: int) -> int:
    """The private bytes of a process, 0 when it is gone."""
    kernel = ctypes.windll.kernel32
    kernel.OpenProcess.restype = ctypes.c_void_p
    handle = kernel.OpenProcess(0x1010, False, pid)
    if not handle:
        return 0
    got = Counters()
    got.cb = ctypes.sizeof(got)
    ok = kernel.K32GetProcessMemoryInfo(ctypes.c_void_p(handle), ctypes.byref(got), got.cb)
    kernel.CloseHandle(ctypes.c_void_p(handle))
    return got.private if ok else 0


class Line:
    """The browser's debugging port with a thread that reads: many questions can be on their way at once."""

    def __init__(self, socket):
        self.socket = socket
        self.sent = 0
        self.lock = threading.Lock()
        self.waiting: dict[int, queue.Queue] = {}
        self.workers: dict[str, str] = {}
        self.events: queue.Queue = queue.Queue()
        self.out = None
        self.gone = False
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        while True:
            try:
                text = self.socket.receive(1)
            except OSError:
                self.gone = True
                for q in list(self.waiting.values()):
                    q.put({"error": {"message": "the browser is gone"}})
                return
            if text is None:
                continue
            got = json.loads(text)
            if "id" in got:
                q = self.waiting.pop(got["id"], None)
                if q:
                    q.put(got)
            elif got["method"] == "HeapProfiler.addHeapSnapshotChunk":
                if self.out:
                    self.out.write(got["params"]["chunk"])
            elif got["method"] == "Target.attachedToTarget":
                info = got["params"]["targetInfo"]
                if info["type"] == "worker":
                    self.workers[got["params"]["sessionId"]] = info.get("title") or info["url"][-20:]
                    sample(self, got["params"]["sessionId"])
            elif got["method"] == "Target.detachedFromTarget":
                self.workers.pop(got["params"]["sessionId"], None)
            else:
                self.events.put(got)

    def ask(self, method: str, params: dict | None = None, session: str | None = None) -> queue.Queue:
        q: queue.Queue = queue.Queue()
        with self.lock:
            self.sent += 1
            self.waiting[self.sent] = q
            self.socket.send(json.dumps({"id": self.sent, "method": method, "params": params or {}, **({"sessionId": session} if session else {})}))
        return q

    def call(self, method: str, params: dict | None = None, session: str | None = None, timeout: float = 600) -> dict:
        got = self.ask(method, params, session).get(timeout=timeout)
        if "error" in got:
            raise RuntimeError(f"{method}: {got['error'].get('message')}")
        return got["result"]


SAMPLES = {"samplingInterval": 262144, "includeObjectsCollectedByMajorGC": True, "includeObjectsCollectedByMinorGC": True}


def sample(line: Line, session: str):
    """Begins to note who makes what: all of it, also what is let go of at once, for that is what a peak is made of."""
    line.ask("HeapProfiler.enable", session=session)
    line.ask("HeapProfiler.startSampling", SAMPLES, session)


def makers(line: Line, session: str, name: str):
    """The functions that have made most since the last time, buffers not counted."""
    try:
        head = line.call("HeapProfiler.stopSampling", session=session, timeout=60)["profile"]["head"]
    except (RuntimeError, queue.Empty) as err:
        print(f"perf:   {name}: no samples: {err}")
        return
    sums: dict[str, int] = {}
    todo = [(head, "")]
    while todo:
        node, above = todo.pop()
        f = node["callFrame"]
        mine = f"{f['functionName'] or '(no name)'} {f['url'].rsplit('/', 1)[-1][:40]}:{f['lineNumber'] + 1}"
        if node["selfSize"]:
            sums[f"{mine} < {above}"] = sums.get(f"{mine} < {above}", 0) + node["selfSize"]
        todo += [(c, mine) for c in node["children"]]
    whole = sum(sums.values())
    if whole > 20e6:
        print(f"perf:   {name} har gjort {whole / 1e6:.0f} MB objekt sedan sist: " + "; ".join(f"{n / 1e6:.0f} {k}" for k, n in sorted(sums.items(), key=lambda x: -x[1])[:12]))
    sample(line, session)


class Watch:
    """The browser's processes and the heaps, read while the page works."""

    def __init__(self, line: Line, page: str):
        self.line, self.page = line, page
        self.rows: list[tuple[float, dict[str, int]]] = []
        self.heaps: dict[str, list] = {}
        self.kinds: dict[int, str] = {}
        self.on = True
        self.lock = threading.Lock()
        threading.Thread(target=self._processes, daemon=True).start()
        threading.Thread(target=self._heaps, daemon=True).start()

    def _processes(self):
        asked, due = None, 0.0
        while self.on:
            now = time.time()
            if asked is None and now > due:
                asked, due = self.line.ask("SystemInfo.getProcessInfo"), now + 1
            if asked is not None:
                try:
                    got = asked.get_nowait()
                    asked = None
                    for p in got.get("result", {}).get("processInfo", []):
                        self.kinds[p["id"]] = p["type"]
                except queue.Empty:
                    pass
            row: dict[str, int] = {}
            for pid, kind in list(self.kinds.items()):
                n = private_of(pid)
                if n:
                    row[kind] = row.get(kind, 0) + n
            with self.lock:
                self.rows.append((now, row))
            time.sleep(0.1)

    def _heaps(self):
        out: dict[str, queue.Queue] = {}
        while self.on:
            for session, name in [(self.page, "page")] + list(self.line.workers.items()):
                q = out.get(session)
                if q is not None:
                    try:
                        got = q.get_nowait()
                    except queue.Empty:
                        continue
                    if "result" in got:
                        with self.lock:
                            self.heaps.setdefault(f"{name} {session[-4:]}", []).append((time.time(), got["result"]))
                out[session] = self.line.ask("Runtime.getHeapUsage", session=session)
            time.sleep(0.15)

    def since(self, start: float, what: str):
        """What was most since then: the processes together, each kind, and the heaps told of nearest that moment."""
        with self.lock:
            rows = [r for r in self.rows if r[0] >= start]
            heaps = {k: list(v) for k, v in self.heaps.items()}
        if not rows:
            return
        mb = lambda n: round(n / 1e6)  # noqa: E731
        at, row = max(rows, key=lambda r: sum(r[1].values()))
        last = rows[-1][1]
        print(f"perf: processerna {what}: som mest {mb(sum(row.values()))} MB efter {at - start:.1f} s ({', '.join(f'{k} {mb(n)}' for k, n in row.items())}), "
              f"till sist {mb(sum(last.values()))} MB ({', '.join(f'{k} {mb(n)}' for k, n in last.items())})")
        steps = rows[:: max(1, len(rows) // 24)]
        print("perf:   sidans process över tiden: " + " ".join(f"{t - start:.1f}s:{mb(r.get('renderer', 0))}" for t, r in steps))
        for name, told in heaps.items():
            mine = [x for x in told if x[0] >= start]
            if not mine:
                continue
            total = lambda h: h["usedSize"] + h.get("backingStorageSize", 0)  # noqa: E731
            top = max(mine, key=lambda x: total(x[1]))
            end = mine[-1][1]
            most = max(total(top[1]), total(end))
            if most > 5e6:
                print(f"perf:   {name}: som mest {mb(top[1]['usedSize'])} MB heap + {mb(top[1].get('backingStorageSize', 0))} MB buffertar efter {top[0] - start:.1f} s "
                      f"(heapen tog {mb(top[1]['totalSize'])}), till sist {mb(end['usedSize'])} + {mb(end.get('backingStorageSize', 0))} (tog {mb(end['totalSize'])}), {len(mine)} svar")
        sys.stdout.flush()


def snapshot(line: Line, session: str, file: pathlib.Path):
    line.call("HeapProfiler.enable", session=session)
    line.ask("HeapProfiler.stopSampling", session=session)
    line.call("HeapProfiler.collectGarbage", session=session)
    line.call("HeapProfiler.collectGarbage", session=session)
    with open(file, "w", encoding="utf-8", errors="surrogatepass", newline="") as out:
        line.out = out
        line.call("HeapProfiler.takeHeapSnapshot", {"reportProgress": False, "captureNumericValue": False}, session, timeout=900)
        line.out = None
    sample(line, session)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--query", default="")
    ap.add_argument("--snap", nargs="*", default=[], help="a snapshot at each point whose name has one of these")
    ap.add_argument("--workers", action="store_true", help="the workers' heaps in the snapshots too")
    ap.add_argument("--least", default="2")
    ap.add_argument("--holding", default="filePreviews,markChosen", help="names of the state of the model view and the map view: what holds each is told")
    ap.add_argument("--seconds", type=int, default=1500)
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    exe = next((x for x in BROWSERS if os.path.exists(x)), None)
    if not exe:
        print("no Edge")
        return 2
    folder = pathlib.Path(tempfile.mkdtemp(prefix="heap-"))
    browser = Browser(exe)
    line = Line(browser.socket)
    code = 1
    try:
        context = line.call("Target.createBrowserContext")["browserContextId"]
        target = line.call("Target.createTarget", {"url": "about:blank", "browserContextId": context, "width": 1400, "height": 1000})
        page = line.call("Target.attachToTarget", {"targetId": target["targetId"], "flatten": True})["sessionId"]
        line.call("Runtime.enable", session=page)
        line.call("Page.enable", session=page)
        line.call("Target.setAutoAttach", {"autoAttach": True, "waitForDebuggerOnStart": False, "flatten": True}, page)
        line.call("Emulation.setFocusEmulationEnabled", {"enabled": True}, page)
        line.call("Emulation.setDeviceMetricsOverride", {"width": 1400, "height": 1000, "deviceScaleFactor": 1, "mobile": False}, page)
        sample(line, page)
        watch = Watch(line, page)
        line.call("Page.navigate", {"url": f"http://127.0.0.1:{a.port}/tests/perf-app.html?step=memory&stop=1&{a.query}"}, page)
        start, end, n = time.time(), time.time() + a.seconds, 0
        taken: dict[str, pathlib.Path] = {}
        last_at = ""
        while time.time() < end and not line.gone:
            try:
                event = line.events.get(timeout=0.2)
            except queue.Empty:
                event = None
            if event is None or event["method"] not in ("Runtime.consoleAPICalled", "Runtime.exceptionThrown", "Inspector.targetCrashed"):
                continue
            if event["method"] != "Runtime.consoleAPICalled":
                print(event["method"], json.dumps(event["params"])[:600])
                if event["method"] == "Inspector.targetCrashed":
                    break
                continue
            text = " ".join(str(x.get("value", "")) for x in event["params"]["args"])
            if text.startswith("DATASPATIUM-TESTS:"):
                print(text)
                code = 0 if text.endswith("fail=0") else 1
                break
            if "perf: " not in text:
                continue
            print(text.replace("DATASPATIUM-LOG: ", ""), flush=True)
            if "perf: STOPP " not in text:
                if "minnespunkt" not in text:
                    watch.since(start, "under steget")
                    for session, name in [(page, "sidan")] + list(line.workers.items()):
                        makers(line, session, name)
                    start = time.time()
                continue
            label = text.split("perf: STOPP ", 1)[1]
            if any(x in label for x in a.snap):
                n += 1
                for session, name in [(page, "sidan")] + (list(line.workers.items()) if a.workers else []):
                    file = folder / f"{n:02d}-{name if session == page else name + '-' + session[-4:]}.heapsnapshot"
                    try:
                        snapshot(line, session, file)
                    except (RuntimeError, queue.Empty) as err:
                        print(f"no snapshot of {name}: {err}")
                        line.out = None
                        continue
                    print(f"== minnesbild {file.name} vid {label}: {file.stat().st_size / 1e6:.0f} MB fil", flush=True)
                    # The page is held against the empty app, and against the time before that it stood at the same point.
                    old = [next(iter(taken.values()), None), taken.get(label)] if session == page else [None]
                    for was in [x for i, x in enumerate(old) if i == 0 or x]:
                        subprocess.run(["node", "--max-old-space-size=12000", str(HERE / "heap_held.mjs"), str(file), *([str(was)] if was else []), "--least", a.least, "--holding", a.holding], check=False)
                    if session != page:
                        file.unlink()
                        continue
                    if taken.get(label):
                        taken[label].unlink()
                    taken[label] = file
            start = time.time()
            line.call("Runtime.evaluate", {"expression": "globalThis.perfStop = ''"}, page)
            last_at = label
        else:
            print(f"the page did not come to its end; the last point: {last_at}")
        watch.on = False
        time.sleep(0.5)
    finally:
        try:
            line.ask("Browser.close")
            browser.process.wait(20)
        except (OSError, subprocess.TimeoutExpired):
            browser.process.kill()
        browser.socket = None
        browser.close()
        shutil.rmtree(folder, ignore_errors=True)
    return code


if __name__ == "__main__":
    sys.exit(main())
