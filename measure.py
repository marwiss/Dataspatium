# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Time and memory of IfcOpenShell in a browser, with the wheels of two builds in turn. Windows, only on GitHub's machines.

    python -I measure.py edge|firefox <folder with wheels-before and wheels-after> [--rounds 5]

Each run has a new profile. The private bytes of the browser and of all processes it started are added up twenty times a second.
"""
import argparse
import ctypes
import hashlib
import http.server
import json
import os
import pathlib
import statistics
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from ctypes import wintypes

HERE = pathlib.Path(__file__).resolve().parent
PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/"
RUNTIME = {
    "pyodide.js": "7f832a350240263d9946a9c3c877f7bcdab6c37d6dc65f72cd3be5905dca62dd",
    "pyodide.asm.js": "356c42f69e1695397e9d8670bd3c2e678248cde76e18bdae1731e848537b47d7",
    "pyodide.asm.wasm": "54309a5a2cfd757b1f0fdbc9093c92503f7b341500110329d932487183912718",
    "python_stdlib.zip": "831fd1e535084b972f87c6a35275de3d236efd5166f5e77ce89497710635e73c",
    "pyodide-lock.json": "14d2c2dba101277999e17135e653d8f15389ad1437f53eae213bf0c3cdff723d",
}
PURE = {
    "lark-1.3.1-py3-none-any.whl": ("https://files.pythonhosted.org/packages/82/3d/14ce75ef66813643812f3093ab17e46d3a206942ce7376d31ec2d36229e7/lark-1.3.1-py3-none-any.whl", "c629b661023a014c37da873b4ff58a817398d12635d3bbb2c5a03be7fe5d1e12"),
    "isodate-0.7.2-py3-none-any.whl": ("https://files.pythonhosted.org/packages/15/aa/0aca39a37d3c7eb941ba736ede56d689e7be91cab5d9ca846bde3999eba6/isodate-0.7.2-py3-none-any.whl", "28009937d8031054830160fce6d409ed342816b543597cece116d966c6d99e15"),
}
PACKAGES = ["numpy", "shapely", "python-dateutil", "pyparsing", "typing-extensions"]
WHEELS = ["ifcopenshell", "ifcopenshell_parse_schema_ifc2x3", "ifcopenshell_geometry_mapping_ifc2x3", "ifcopenshell_parse_schema_ifc4",
          "ifcopenshell_geometry_mapping_ifc4", "ifcopenshell_parse_schema_ifc4x3_add2", "ifcopenshell_geometry_mapping_ifc4x3_add2",
          "ifcopenshell_pure_python", "ifcopenshell_geometry_kernel_opencascade"]
#: What is measured: the wheels' side, and whether the app's own way round the large function (wasm-locals.js) is on.
CASES = [("before", "before", "0", ""), ("before, slimmed by the app", "before", "1", ""), ("after", "after", "0", "1")]
STEPS = ["python", "wheels", "import", "open", "change", "shape", "other", "large"]


class Counters(ctypes.Structure):
    _fields_ = [("cb", ctypes.c_uint32), ("faults", ctypes.c_uint32)] + [
        (n, ctypes.c_size_t) for n in ("peak_set", "set", "peak_paged", "paged", "peak_other", "other", "commit", "peak_commit", "private")]


class Entry(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("usage", wintypes.DWORD), ("pid", wintypes.DWORD), ("heap", ctypes.c_size_t), ("module", wintypes.DWORD),
                ("threads", wintypes.DWORD), ("parent", wintypes.DWORD), ("base", ctypes.c_long), ("flags", wintypes.DWORD), ("exe", ctypes.c_wchar * 260)]


kernel = ctypes.WinDLL("kernel32")
kernel.OpenProcess.restype = kernel.CreateToolhelp32Snapshot.restype = ctypes.c_void_p


def private_of(pid):
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return 0
    got = Counters()
    got.cb = ctypes.sizeof(got)
    ok = kernel.K32GetProcessMemoryInfo(ctypes.c_void_p(handle), ctypes.byref(got), got.cb)
    kernel.CloseHandle(ctypes.c_void_p(handle))
    return got.private if ok else 0


def family(root):
    """The process and all that it or its children started."""
    shot = kernel.CreateToolhelp32Snapshot(2, 0)
    entry = Entry()
    entry.size = ctypes.sizeof(entry)
    parents = {}
    more = kernel.Process32FirstW(ctypes.c_void_p(shot), ctypes.byref(entry))
    while more:
        parents[entry.pid] = entry.parent
        more = kernel.Process32NextW(ctypes.c_void_p(shot), ctypes.byref(entry))
    kernel.CloseHandle(ctypes.c_void_p(shot))
    found, grew = {root}, True
    while grew:
        more = {p for p, q in parents.items() if q in found} - found
        grew = bool(more)
        found |= more
    return found


def fetch(folder, name, url, digest):
    data = urllib.request.urlopen(url, timeout=120).read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise SystemExit("another file than expected: " + name)
    (folder / name).write_bytes(data)


def model(schema, count=2000):
    """An invented model: walls in rows, each a rectangle raised three metres."""
    letters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"

    def guid(n):
        out = ""
        for _ in range(20):
            out = letters[n % 64] + out
            n //= 64
        return "'1h" + out + "'"
    rows = ["#1=IFCPERSON($,$,'Test',$,$,$,$,$);", "#2=IFCDIRECTION((0.,0.,1.));", "#3=IFCDIRECTION((1.,0.,0.));", "#4=IFCCARTESIANPOINT((0.,0.,0.));",
            "#5=IFCAXIS2PLACEMENT3D(#4,#2,#3);", "#6=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);", "#7=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);",
            "#8=IFCUNITASSIGNMENT((#7));", "#9=IFCPROJECT(" + guid(1) + ",$,'Test',$,$,$,$,(#6),#8);", "#10=IFCLOCALPLACEMENT($,#5);",
            "#11=IFCBUILDINGSTOREY(" + guid(2) + ",$,'Storey',$,$,#10,$,$,.ELEMENT.,0.);", "#12=IFCRELAGGREGATES(" + guid(3) + ",$,$,$,#9,(#11));",
            "#13=IFCCARTESIANPOINT((0.,0.));", "#14=IFCAXIS2PLACEMENT2D(#13,$);"]
    n, walls = 20, []
    for i in range(count):
        rows += ["#%d=IFCCARTESIANPOINT((%d.,%d.,0.));" % (n, i % 50 * 6, i // 50 * 4), "#%d=IFCAXIS2PLACEMENT3D(#%d,#2,#3);" % (n + 1, n),
                 "#%d=IFCLOCALPLACEMENT(#10,#%d);" % (n + 2, n + 1), "#%d=IFCRECTANGLEPROFILEDEF(.AREA.,$,#14,%d.%d,0.2);" % (n + 3, 3 + i % 3, i % 10),
                 "#%d=IFCEXTRUDEDAREASOLID(#%d,#5,#2,3.);" % (n + 4, n + 3), "#%d=IFCSHAPEREPRESENTATION(#6,'Body','SweptSolid',(#%d));" % (n + 5, n + 4),
                 "#%d=IFCPRODUCTDEFINITIONSHAPE($,$,(#%d));" % (n + 6, n + 5), "#%d=IFCWALL(%s,$,'Wall %d',$,$,#%d,#%d,$,.STANDARD.);" % (n + 7, guid(100 + i), i, n + 2, n + 6)]
        walls.append("#%d" % (n + 7))
        n += 8
    rows.append("#%d=IFCRELCONTAINEDINSPATIALSTRUCTURE(%s,$,$,$,(%s),#11);" % (n, guid(4), ",".join(walls)))
    head = ("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');\nFILE_NAME('test.ifc','2026-01-01T00:00:00',(''),(''),'','','');\n"
            "FILE_SCHEMA(('%s'));\nENDSEC;\nDATA;\n" % schema)
    return (head + "\n".join(rows) + "\nENDSEC;\nEND-ISO-10303-21;\n").encode()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("browser", choices=["edge", "firefox"])
    ap.add_argument("wheels", type=pathlib.Path)
    ap.add_argument("--rounds", type=int, default=5)
    args = ap.parse_args()
    folder = pathlib.Path(tempfile.mkdtemp(prefix="py-"))
    for name, digest in RUNTIME.items():
        fetch(folder, name, PYODIDE + name, digest)
    lock = json.loads((folder / "pyodide-lock.json").read_text("utf-8"))["packages"]
    todo, seen = list(PACKAGES), set()
    while todo:
        name = todo.pop()
        if name in seen:
            continue
        seen.add(name)
        fetch(folder, lock[name]["file_name"], PYODIDE + lock[name]["file_name"], lock[name]["sha256"])
        todo += lock[name]["depends"]
    for name, (url, digest) in PURE.items():
        fetch(folder, name, url, digest)
    models = {s: model(s) for s in ("IFC4", "IFC4X3_ADD2")}
    models["LARGE"] = model("IFC4", 50000)
    print("models: " + ", ".join("%s %d bytes" % (s, len(b)) for s, b in models.items()))
    events, turn = [], threading.Condition()

    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def answer(self, data, kind="application/octet-stream", code=200):
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            url = urllib.parse.urlsplit(self.path)
            path = urllib.parse.unquote(url.path)
            if path == "/":
                return self.answer(b"<!doctype html><title>measure</title><script>new Worker('/worker.js' + location.search)</script>", "text/html")
            if path in ("/worker.js", "/wasm-locals.js"):
                return self.answer((HERE / path[1:]).read_bytes(), "text/javascript")
            if path == "/set.json":
                side = urllib.parse.parse_qs(url.query)["side"][0]
                names = [next((args.wheels / ("wheels-" + side) / "dist-modular").glob(w + "-*.whl")).name for w in WHEELS]
                return self.answer(json.dumps({"packages": PACKAGES, "pure": list(PURE), "wheels": ["/w/%s/%s" % (side, n) for n in names]}).encode(), "application/json")
            if path.startswith("/model/") and path[7:] in models:
                return self.answer(models[path[7:]])
            parts = path.strip("/").split("/")
            file = None
            if len(parts) == 2 and parts[0] == "py":
                file = folder / parts[1]
            elif len(parts) == 3 and parts[0] == "w" and parts[1] in ("before", "after"):
                file = args.wheels / ("wheels-" + parts[1]) / "dist-modular" / parts[2]
            if file and file.is_file():
                kind = {".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json"}.get(file.suffix, "application/octet-stream")
                return self.answer(file.read_bytes(), kind)
            self.answer(b"", code=404)

        def do_POST(self):
            got = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            got["t"] = time.monotonic()
            with turn:
                events.append(got)
                turn.notify_all()
            self.answer(b"{}")

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    runs = []
    # First the proposal's wheel as it was built, once and not measured; then the cases in turn.
    turns = [(0, ("after, as built", "after", "0", "0"))] + [(r, CASES[(i + r) % len(CASES)]) for r in range(args.rounds) for i in range(len(CASES))]
    for r, (label, side, slim, place) in turns:
        if label:
            events.clear()
            url = "http://127.0.0.1:%d/?side=%s&slim=%s&place=%s" % (server.server_port, side, slim, place)
            profile = tempfile.mkdtemp(prefix="profile-")
            if args.browser == "edge":
                exe = next(p for p in (os.environ[v] + r"\Microsoft\Edge\Application\msedge.exe" for v in ("ProgramFiles(x86)", "ProgramFiles")) if os.path.exists(p))
                line = [exe, "--headless=new", "--user-data-dir=" + profile, "--no-first-run", "--disable-extensions", "--disable-component-update", url]
            else:
                pathlib.Path(profile, "user.js").write_text("\n".join('user_pref("%s", %s);' % p for p in (
                    ("browser.aboutwelcome.enabled", "false"), ("datareporting.policy.dataSubmissionEnabled", "false"), ("app.update.enabled", "false"),
                    ("browser.shell.checkDefaultBrowser", "false"), ("toolkit.telemetry.reportingpolicy.firstRun", "false"))), "utf-8")
                line = [os.environ["ProgramFiles"] + r"\Mozilla Firefox\firefox.exe", "-headless", "-no-remote", "-profile", profile, url]
            process = subprocess.Popen(line, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            samples, on = [], True

            def watch():
                while on:
                    each = [private_of(p) for p in family(process.pid)]
                    samples.append((time.monotonic(), sum(each) / 1e6, max(each, default=0) / 1e6))
                    time.sleep(0.05)
            watcher = threading.Thread(target=watch)
            watcher.start()
            with turn:
                turn.wait_for(lambda: any(e["at"] == "done" for e in events), timeout=300)
            on = False
            watcher.join()
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)], capture_output=True)
            run = {"case": label, "round": r, "steps": {}, "ended": next((e for e in events if e["at"] == "done"), {"failed": "no end within 300 s"}).get("failed")}
            for e in list(events):
                if e["at"] == "start":
                    run["steps"][e["name"]] = {"start": e["t"]}
                elif e["at"] == "end":
                    run["steps"][e["name"]].update(ms=e["ms"], wasm=e["wasm"] / 1e6, said=e["said"], failed=e["failed"])
                elif e["at"] == "rest":
                    s = run["steps"][e["name"]]
                    began = s.pop("start")
                    within = [x for x in samples if began <= x[0] <= e["t"]]
                    late = [x for x in within if x[0] > e["t"] - 1]
                    if late:
                        s.update(peak=max(x[1] for x in within), one=max(x[2] for x in within), after=statistics.median(x[1] for x in late))
            runs.append(run)
            print("round %d, %s: %s%s" % (r + 1, label, "; ".join("%s %s ms, peak %.0f, after %.0f MB%s" % (
                n, s.get("ms"), s.get("peak", 0), s.get("after", 0), ", FAILED " + s["failed"] if s.get("failed") else "") for n, s in run["steps"].items()),
                ", ENDED " + run["ended"] if run["ended"] else ""), flush=True)
            if r == 0:
                print("  said: " + " || ".join("%s: %s" % (n, s.get("said")) for n, s in run["steps"].items()), flush=True)
            time.sleep(3)
    pathlib.Path("figures.json").write_text(json.dumps(runs, indent=1), "utf-8")
    print("\n%s, medians of %d rounds (least to most)" % (args.browser, args.rounds))
    for name in STEPS:
        for label, *_ in CASES:
            got = [x["steps"][name] for x in runs if x["case"] == label and x["steps"].get(name, {}).get("after") is not None and not x["steps"][name].get("failed")]
            if not got:
                print("%-7s | %-27s | no figures" % (name, label))
                continue

            def mid(key):
                values = [s[key] for s in got]
                return "%6.0f (%.0f to %.0f)" % (statistics.median(values), min(values), max(values))
            print("%-7s | %-27s | %s ms | peak %s MB | one process at most %s MB | after %s MB | Python's memory %s MB | %d runs" % (
                name, label, mid("ms"), mid("peak"), mid("one"), mid("after"), mid("wasm"), len(got)))
    bad = [x for x in runs if x["ended"] or any(s.get("failed") for s in x["steps"].values())]
    print("%d of %d runs had a fault" % (len(bad), len(runs)))
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
