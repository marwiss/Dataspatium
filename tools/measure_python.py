#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""What the app's Python with IfcOpenShell takes of the computer's memory, step by step, in Edge on Windows (P-2985).

    python tools/measure_python.py --out FOLDER

One window at a time, with the app from this folder and tools/five-clients/base.ifc. For each way of starting the browser: the private memory of
every process twice a second, the moment each wheel was asked for, and the size of Python's own memory; first as a first visit, then
once more with everything kept, and after a rest. Prints the most and what is left when it rests. The wheels come from their pinned
addresses, so this is for a machine of GitHub's and no test.
"""
import argparse
import base64
import json
import os
import pathlib
import threading
import time

import check_five_clients as five

WAYS = {"as it is": [], "without the optimising compiler": ["--js-flags=--liftoff-only"], "one compiling thread": ["--js-flags=--wasm-num-compilation-tasks=1"]}
PREPARE = """(async () => { const D = Dataspatium; await D.ensure(['import', 'model', 'flows', 'engines'], () => null); globalThis.steps = []; const mark = (x) => steps.push([Date.now(), x]);
  const b = Uint8Array.from(atob(%s), (c) => c.charCodeAt(0)); mark('import'); globalThis.house = (await D.require('io/import').run(new File([b], 'house.ifc'), { format: 'model' }, null, 'house')).id; mark('imported');
  const bridge = D.require('data/python-bridge').bridge; globalThis.py = bridge;
  globalThis.heap = async () => { try { return Math.round(await bridge.engine.evalJson('__import__("pyodide_js")._module.HEAPU8.length') / 1048576) + ' MB'; } catch (err) { return String(err).slice(0, 200); } };
  const wrap = () => { const e = bridge.engine; if (!e || e.told) return; e.told = true; const old = e.request.bind(e);
    e.request = async (m, ...rest) => { const n = m.type + ' ' + String(m.names || m.packages || m.op || (m.code || '').slice(0, 60)).split('/').pop(); mark('> ' + n); try { return await old(m, ...rest); } finally { mark('< ' + n); } }; };
  wrap(); globalThis.wrapping = setInterval(wrap, 20); mark('Python starts'); await bridge.start(); mark('Python is ready'); return heap(); })()"""
TRY = """(async () => { steps.push([Date.now(), 'try']); const r = await Dataspatium.require('data/commands').run('check_model_changes', { dataset: house, steps: %s, preview: true }, { approve: async () => true });
  steps.push([Date.now(), 'tried']); return { ok: r.ok, error: r.error || null, errors: r.result && r.result.preview && r.result.preview.errors, heap: await heap() }; })()"""


def kinds(window):
    """The browser's processes by what they do."""
    try:
        return {p["id"]: p["type"] for p in window.browser.call("SystemInfo.getProcessInfo")["processInfo"]}
    except (RuntimeError, OSError):
        return {}


class Watch(threading.Thread):
    """Every process under one browser, four times a second."""

    def __init__(self, memory, pid):
        super().__init__(daemon=True)
        self.memory, self.pid, self.rows, self.go = memory, pid, [], True

    def run(self):
        while self.go:
            self.rows.append((time.time() * 1000, self.memory.tree(self.pid)))
            time.sleep(0.25)


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--out", required=True)
    a = p.parse_args()
    out = pathlib.Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    five.serve()
    base = base64.b64encode((five.ROOT / "tools" / "five-clients" / "base.ifc").read_bytes()).decode()
    change = json.loads((five.ROOT / "tools" / "five-clients" / "runs.json").read_text(encoding="utf-8"))["roles"]["R"]["clean"][0]["args"]["steps"]
    memory = five.Memory()
    told = {}
    for i, (way, flags) in enumerate(WAYS.items()):
        for visit in ("first visit", "second visit"):
            name = f"{way}, {visit}"
            five.say(f"== {name}")
            folder = out.parent / f"measured-{i}"
            folder.mkdir(exist_ok=True)
            window = None
            try:
                window = five.Window("A", folder, None, memory, flags)
                watch = Watch(memory, window.process.pid)
                watch.start()
                five.say(f"  Python's own memory when it is ready: {window.run(PREPARE % json.dumps(base), timeout=300)}")
                first = window.run(TRY % json.dumps(json.dumps(change)), timeout=900)
                time.sleep(45)
                rested = watch.rows[-1]
                again = window.run(TRY % json.dumps(json.dumps(change)), timeout=900)
                time.sleep(20)
                kind, steps = kinds(window), window.run("steps")
                watch.go = False
                most = max(watch.rows, key=lambda r: sum(r[1].values()))
                show = lambda row: f"{sum(row[1].values()):.2f} GB (" + ", ".join(f"{kind.get(pid, '?')} {gb:.2f}" for pid, gb in sorted(row[1].items(), key=lambda x: -x[1])[:4]) + ")"
                five.say(f"  the change was tried: {json.dumps(first)}; again: {json.dumps(again)}")
                five.say(f"  most {show(most)}; after 45 s of rest {show(rested)}; at the end {show(watch.rows[-1])}")
                start = steps[0][0]
                for (at, what), (until, _next) in zip(steps, steps[1:] + [[watch.rows[-1][0], ""]]):
                    during = [sum(r[1].values()) for r in watch.rows if at - 125 <= r[0] <= until + 125]
                    if during and (max(during) - during[0] > 0.04 or until - at > 1500):
                        five.say(f"    {(at - start) / 1000:6.1f} s  {what[:90]:90}  {during[0]:.2f} -> most {max(during):.2f} -> {during[-1]:.2f}")
                told[name] = {"steps": steps, "kinds": kind, "rows": [[t, {str(k): round(v, 3) for k, v in r.items()}] for t, r in watch.rows]}
            except (SystemExit, RuntimeError, OSError, TimeoutError) as err:
                five.say(f"  FAIL {str(err)[:600]}")
            finally:
                if window:
                    window.close()
                    time.sleep(5)
    (out / "measured.json").write_text(json.dumps(told), encoding="utf-8")
    return 0


if __name__ == "__main__":
    code = main()
    os._exit(code)
