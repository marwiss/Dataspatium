# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Every change set of ifc-model-ops's own tests done by the app's wheel too (P-3179, P-3199), as a plugin for pytest in a checkout of the core:

    PYTHONPATH=<app>/tools/core-changes CORE_CHANGES=<folder> python -m pytest -p suite tests/test_walls.py

The core's tests go on as they are. Beside each change set on a model of at most 3 MB the wheel makes the same one in the model's file, and
  - what it tells of the rows it reached is laid on the tables in the app's own scripts (page.cjs), which must then be those of the whole file, and be taken back and made again to the byte;
  - what the 3D view draws of the few elements that the change reached is laid on the meshes before, which must then be those of the whole file (P-3178);
  - the model is opened lazily too, which must give the same file and the same report, or refuse with the same words.
The folder then holds a text for each process: BAD where something differed, and a line TALLY with what was done by the rows and what was not, and why.
`python suite.py <folder>` adds them up and fails when anything was bad. The core must be the commit that the app holds (tools/take_core.py)."""
import atexit
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import types

HERE = os.path.dirname(os.path.abspath(__file__))
WHERE = re.compile(rb"FILE_NAME\([^\n]*")
SAID = re.compile(r"FILE_NAME\([^\n]*?\\n|\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\S{0,6}")


def add_up(folder):
    total, bad, lines = {}, 0, []
    for name in sorted(os.listdir(folder)):
        if not name.endswith(".txt"):
            continue
        for line in open(os.path.join(folder, name), encoding="utf-8"):
            if line.startswith("TALLY "):
                for k, v in json.loads(line[6:]).items():
                    total[k] = total.get(k, 0) + v
            elif line.startswith("BAD"):
                bad += 1
                lines.append(line.rstrip()[:700])
            elif line.startswith(("by rows: ", "drawn: ")):
                what = "rows " if line[0] == "b" else "drawn "
                for k, v in re.findall(r"(\w+) (\d+)", line.split(": ", 1)[1]):
                    total[what + k] = total.get(what + k, 0) + int(v)
    print("\n".join(lines[:60]))
    for k, v in sorted(total.items()):
        print("%6d  %s" % (v, k))
    print("bad %d" % bad)
    return 1 if bad or not total.get("rows alike") or not total.get("drawn alike") else 0


if __name__ == "__main__":
    sys.exit(add_up(sys.argv[1]))

APP = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [os.getcwd(), os.path.join(APP, "python")]
import ifc_model_ops as core  # noqa: E402
import dataspatium as wheel  # noqa: E402

OUT = os.environ["CORE_CHANGES"]
os.makedirs(OUT, exist_ok=True)
MOST = 3000000
log = open(os.path.join(OUT, "said-%d.txt" % os.getpid()), "w", encoding="utf-8")
seen, tally, count = set(), {}, [0]


def page(out):
    return subprocess.Popen(["node", "--max-old-space-size=400", os.path.join(HERE, "page.cjs")], stdin=subprocess.PIPE, stdout=out, stderr=log, text=True, encoding="utf-8")


def tell(k):
    tally[k] = tally.get(k, 0) + 1


rows, asked = page(subprocess.DEVNULL), page(subprocess.PIPE)


@atexit.register
def end():
    for p in (rows, asked):
        p.stdin.close()
        p.wait()
    log.write("TALLY " + json.dumps(tally) + "\n")
    log.close()


def rows_of(path, known=False):
    asked.stdin.write(json.dumps({"path": path}) + "\n")
    asked.stdin.flush()
    return int(asked.stdout.readline())


JS = types.ModuleType("js")
JS.dataspatiumRows = rows_of
LAZY = hasattr(wheel, "_ifc_open_lazily")
Plain = core.ChangeSet


def change(before, after, ops, lazy, n):
    """(the report, None) or (None, the words it was refused with), of the wheel's change set; the clock stands still."""
    clock, stands = time.time, 1700000000.0
    core.ChangeSet, time.time = Plain, lambda: stands
    sys.modules.pop("js", None)
    if lazy:
        sys.modules["js"] = JS
    try:
        return json.loads(wheel._ifc_changeset(before, json.dumps(ops), after, json.dumps({"changeset_id": "p%d" % n, "part": True, "shape": True}))), None
    except core.ModelOpsError as err:
        return None, str(err)
    finally:
        core.ChangeSet, time.time = Told, clock
        sys.modules.pop("js", None)
        wheel._ifc_let_go()


def told(report):
    report = {k: v for k, v in report.items() if k not in ("times", "kept")}
    return SAID.sub("", json.dumps(report, sort_keys=True))


def apart(a, b):
    """Two texts from a little before where they part."""
    at = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
    return "%r / %r" % (a[max(0, at - 90):at + 130], b[max(0, at - 90):at + 130])


class Told(Plain):
    def __init__(self, model, *args, **kwargs):
        super().__init__(model, *args, **kwargs)
        self._libraries = kwargs.get("libraries")

    def apply(self, ops):
        if type(self) is Told and isinstance(ops, list) and ops and self.known is None and all(isinstance(o, dict) for o in ops):
            try:
                self._beside(ops)
            except Exception as err:
                tell("not tried: %s" % type(err).__name__)
        return super().apply(ops)

    def _beside(self, ops):
        text = self.m.to_string()
        key = hashlib.sha1((text + json.dumps(ops, sort_keys=True)).encode()).hexdigest()
        if key in seen:
            return
        seen.add(key)
        if len(text) > MOST:
            return tell("not tried: a larger model")
        if self._libraries:
            return tell("not tried: a library")
        count[0] += 1
        n, base = count[0], os.path.join(OUT, "%d-%d" % (os.getpid(), count[0]))
        before, after, other = base + "b.ifc", base + "a.ifc", base + "l.ifc"
        with open(before, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        name, tools = os.environ.get("PYTEST_CURRENT_TEST", "")[:90], sorted({str(o.get("tool")) for o in ops})
        report, why = change(before, after, ops, False, n)
        if LAZY:
            again, refused = change(before, other, ops, True, n)
            if why != refused:
                log.write("BAD lazy %s %s: %s / %s\n" % (name, tools, why, refused))
            elif report is not None:
                both = [[WHERE.sub(b"", open(p, "rb").read()).decode("latin-1"), told(r)] for p, r in ((after, report), (other, again))]
                wrong = ["%s: %s" % (w, apart(x, y)) for w, x, y in zip(("file", "report"), *both) if x != y]
                tell("lazy alike") if not wrong else log.write("BAD lazy %s %s: the %s\n" % (name, tools, " and the ".join(wrong)))
            else:
                tell("lazy refused alike")
            if os.path.exists(other):
                os.remove(other)
        if report is None:
            tell("refused")
            return os.remove(before)
        part = report.get("part")
        how = "whole: rows: %s" % report["wrote"].get("whole") if part is None else "whole: %s" % part["whole"] if "whole" in part else "by its rows"
        tell(how)
        for t in tools:
            tell("op %s: %s" % (t, how))
        shape = report["shape"]
        tell("drawn whole: %s" % shape["whole"] if "whole" in shape else "drawn by its parts")
        if how == "by its rows" or "ids" in shape:
            rows.stdin.write(json.dumps(dict({"name": name, "tools": tools, "before": before, "after": after}, **({"part": part} if how == "by its rows" else {}), **({"shape": shape} if "ids" in shape else {}))) + "\n")
            rows.stdin.flush()
        else:
            for p in (before, after):
                if os.path.exists(p):
                    os.remove(p)


core.ChangeSet = Told

#: Tests of the core's own names, and one that counts what its steps do: with another class beside its own, and the steps done twice, they would tell of this file and not of the core.
PLAINLY = ("CatalogueTest::test_public_names", "NamesTest::test_no_part_hides_another", "DerivedGlobalIdTest::test_only_the_applying_thread")
#: The core's word for that every change set is made several times over, so that no time is held.
OVER = "FOLLOW_KNOWN"


def pytest_runtest_setup(item):
    core.ChangeSet = Plain if item.nodeid.endswith(PLAINLY) else Told
    os.environ[OVER] = OUT


def pytest_runtest_teardown(item):
    core.ChangeSet = Told
    os.environ.pop(OVER, None)


def _off(*_args, **_kwargs):
    raise RuntimeError("not compared here")


# The checks of the changed model cost far more than the change, and say nothing of the rows.
wheel._ifc_rules_judge = wheel._ifc_near_judge = wheel._ifc_integrity_judge = _off
