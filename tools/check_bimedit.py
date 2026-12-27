#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Whether another benchmark's judge takes files that are right (P-3238, B-453), on GitHub's Linux machine and without any AI.

    python -I tools/check_bimedit.py --work <folder>

The benchmark is BIM-Edit-Verified (github.com/petrtym/brec: code MIT, tasks CC BY 4.0) on the made-up houses of BIM-Edit (Hugging Face, CC BY 4.0).
Ten of its tasks are looked at. Its code is taken at a pinned commit, without its recorded answers, and the houses at a pinned revision, each compared with
its git sum. Nothing of it is in the repository or the app, and the judge has no way out to the network.

  reference   the judge's own answer: it must be solved
  input       the house unchanged: it must not be solved, and the judge must see no change in it
  saved       both, opened and written again by our core without a step: the judge must say the same
  ours        the task done by our core with steps written by hand (STEPS): what the judge says is told, and never fails the run. It is no result of
              the benchmark, since a person who had seen the answers wrote the steps; it says which right answers would be refused.

Exit code 1 when one of the first three is not as it must be.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CODE, COMMIT = "https://github.com/petrtym/brec", "8dcdd4c970e6e509db4d2c35b8a93b7dd605960f"
DATA = "https://huggingface.co/datasets/BIM-Edit/BIM-Edit/resolve/0ae510bd21865def4e2c6145c1244f01a1e3bcb9/simple/"
# git's sum of each file at that revision.
FILES = {
    "03_gt.ifc": "cde3fc32f0c71b62e2b3523f69912e7c7208cd1e", "03_input.ifc": "960e3536b7b0052a6924738b345bde14bd4ee8cf",
    "05_gt.ifc": "72d1b4340e99ccb61298ccfc49fcf37c7c27ede2", "05_input.ifc": "7fbef2e2fce60ed065808c9a05eece857a78e67e",
    "11_gt.ifc": "b8edc90affcff1b1ac43fd29b507a15c7e74b756", "11_input.ifc": "67c210d34212d2cd334f916881ea6612a8a753dd",
    "19_gt.ifc": "fefc660697607574ded05e80850d4685073c3ebd", "19_input.ifc": "279b8a5e8da93118f3ebe300964eae1eaeaeb717",
    "21_gt.ifc": "6bbb316da6036e232791d4e975bdde931516186b", "21_input.ifc": "3597cb03714225df74e1807377c5fed9dbf9f376",
    "25_gt.ifc": "707619b3a7268599ad0df5cd7e6e9d0f457ccb47", "25_input.ifc": "e9dc48e949299655350e6e3382975c680995f52c",
    "task003-create-ground-truth.ifc": "edfad16ac05db31b553ecead8e6523c14344d745", "task003-update-ground-truth.ifc": "3ec85cdccc48bd700127a9ec432703b467250718",
    "task006-update-input.ifc": "a55196bf5f2b8bcadca4348a2475960aa25fbed1", "task006-update-ground-truth.ifc": "abfef0c72dfdc7dee8e8816849e89950b979ea0e",
    "task007-create-input.ifc": "ec7ac566a0705a9f2a24bec696a696e70ccda67a", "task007-create-ground-truth.ifc": "325a3bb32bf745c2f3cd9e0b48af2836bc73cc42",
    "task008-create-input.ifc": "d4ed75da68fa6602962a69b45be8d1ae4d8f7c22", "task008-create-ground-truth.ifc": "3ec5798c4b3775f4ad1402ec4d3a0ccd4d89390e",
}
DOOR, DOOR_HOLE, DOOR_TYPE = "2th65gsmv1afVKLdYW9kz9", "2mrn$QHPNdhdPKmSv_zxmD", "M_Door-Passage-Single-Flush:900 x 2100mm"
SLAB, WINDOW = "0okaGdY4n1xulccRQajp6C", ["1BXMVsL3b4YOpeNFnqRnHk", "1BXMVsL3b4YOpeNFnqRnHp", "1BXMVsL3b4YOpeNFnqRnHo", "1BXMVsL3b4YOpeNFnqRnHr"]
ROOM = {"at": [7, 2], "index": None, "name": "136", "long_name": None}
# "$type of X" stands for the type of the element X. Two ways where a person could mean either.
STEPS = {
    "COL-UPD-TOP-A-002": {"": [{"tool": "transform_elements", "ids": ["2$e8udr$D3w9y2FOxedsKA"], "dx": 0, "dy": 1.125, "dz": 0}]},
    "DOR-CRE-TOP-A-003": {"": [{"tool": "create_opening", "wall_id": "11SRQIzdrB1udepYzYtLjB", "offset": 1.25, "width": None, "height": None, "sill": 0, "fill": "door", "type": "$type of " + DOOR, "side": "right", "name": DOOR_TYPE},
                               {"tool": "set_attributes", "items": [{"id": "new-1", "object_type": DOOR_TYPE}]},
                               {"tool": "set_properties", "ids": ["new-1"], "pset": "Pset_DoorCommon", "properties": {"Reference": "900 x 2100mm"}}]},
    "DOR-DEL-TOP-A-002": {"the door alone": [{"tool": "delete_elements", "ids": [DOOR], "confirm": True}], "the hole too": [{"tool": "delete_elements", "ids": [DOOR, DOOR_HOLE], "confirm": True}]},
    "ROM-CRE-TOP-A-004": {"": [{"tool": "create_spaces", "storey": "L1", "rooms": [ROOM], "height": 2.4}]},
    "SLB-CRE-SPA-A-002": {"copied to the storey above": [{"tool": "copy_elements", "ids": [SLAB], "dx": 0, "dy": 0, "dz": 3.6}, {"tool": "assign", "ids": ["new-1"], "storey": "L2", "material": None}],
                          "copied within the storey": [{"tool": "copy_elements", "ids": [SLAB], "dx": 0, "dy": 0, "dz": 3.6}]},
    "SLB-UPD-SPA-A-001": {"": [{"tool": "edit_element", "id": SLAB, "outline": [[2.8, -.175], [10.2, -.175], [10.2, 10.2], [2.8, 10.2]]}]},
    "WAL-UPD-DIR-A-002": {"": [{"tool": "rotate_elements", "ids": ["0JseLab3T6bx_3inDW04pz"], "angle": 90, "about": [24.279, 3.516]}]},
    "WAL-DEL-SPA-A-003": {"": [{"tool": "delete_elements", "ids": ["000irGlVjApOlI2apOJp9x"], "confirm": True}]},
    "WIN-CRE-SPA-A-001": {"the window alone": [{"tool": "copy_elements", "ids": WINDOW[:1], "dx": 0, "dy": 8.9, "dz": 0}], "with its frames": [{"tool": "copy_elements", "ids": WINDOW, "dx": 0, "dy": 8.9, "dz": 0}]},
    "WIN-UPD-DIR-A-003": {"": [{"tool": "swap_fill", "id": "00Q96FYDLC7A$JCmG1v0oW", "fill": "window", "width": 2.5}]},
}
# Run where there is no network: the judge as its authors wrote it, asked for its own figures too.
JUDGE = """import json, sys
sys.path.insert(0, sys.argv[1])
import bimeval
from bimeval.evaluate import evaluate
from bimeval.paths import local_path
from bimeval import references
references.build("task007-create-ground-truth-verified.ifc")
tasks = bimeval.load_tasks("verified")
out = []
for job in json.load(open(sys.argv[2], encoding="utf-8")):
    t = tasks[job["task"]]
    path = job["path"] or str(local_path(t["ground_truth_ifc" if job["kind"] == "reference" else "input_ifc"]))
    try:
        r = evaluate(local_path(t["input_ifc"]), local_path(t["ground_truth_ifc"]), path, t["operation"], t["target"]["entity_type"], verified=True, prompt=t["prompt"])
        assert r["strict"] == bimeval.score(t, path)["strict"]
    except Exception as err:
        r = {"error": type(err).__name__ + ": " + str(err)[:300]}
    out.append({**job, "path": path, "result": r})
json.dump(out, open(sys.argv[3], "w", encoding="utf-8"))
"""


def fetch(work: Path) -> tuple[Path, Path]:
    """The judge's code and the houses, each as pinned."""
    code, data = work / "brec", work / "BIM-Edit"
    for args in (["init", "-q", str(code)], ["-C", str(code), "remote", "add", "origin", CODE], ["-C", str(code), "sparse-checkout", "set", "bimeval", "data"],
                 ["-C", str(code), "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", COMMIT], ["-C", str(code), "checkout", "-q", "--detach", COMMIT]):
        subprocess.run(["git", *args], check=True)
    (data / "simple").mkdir(parents=True)
    for name, want in FILES.items():
        with urllib.request.urlopen(DATA + name, timeout=120) as r:
            body = r.read()
        if hashlib.sha1(b"blob %d\0" % len(body) + body).hexdigest() != want:
            raise SystemExit(f"{name} is not the file that was read")
        (data / "simple" / name).write_bytes(body)
    return code, data


def opened(path: Path):
    """The model; IfcOpenShell refuses the schema name IFC4X3 without _ADD2, which half of the houses have, so it is given."""
    import ifcopenshell
    text = path.read_text(encoding="latin-1").replace("FILE_SCHEMA(('IFC4X3'))", "FILE_SCHEMA(('IFC4X3_ADD2'))", 1)
    return ifcopenshell.file.from_string(text)


def write(work: Path, data: Path, tasks: dict) -> tuple[list[dict], list[str]]:
    """The files our core writes, as jobs for the judge, and what is told of those it does not."""
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(ROOT / "python" / "ifc-model-ops"))
    import ifc_model_ops as core
    import ifcopenshell.util.element as element
    out, told = work / "ours", []
    out.mkdir()
    simple = lambda name: data / "simple" / Path(name).name  # noqa: E731
    jobs = [dict(task=t, kind=k, word="", path="") for t in STEPS for k in ("reference", "input")]
    for tid, ways in STEPS.items():
        task = tasks[tid]
        for kind, name in (("reference", task["ground_truth_ifc"]), ("input", task["input_ifc"])):
            if name.startswith("references/"):
                told.append(f"{tid}: the corrected reference is not saved again, only judged as it is")
                continue
            path = out / f"{tid}-{kind}.ifc"
            opened(simple(name)).write(str(path))
            jobs.append(dict(task=tid, kind="saved " + kind, word="", path=str(path)))
        for n, (word, steps) in enumerate(ways.items()):
            model = opened(simple(task["input_ifc"]))
            said = json.loads(json.dumps(steps))
            for step in said:
                if str(step.get("type", "")).startswith("$type of "):
                    step["type"] = element.get_type(model.by_guid(step["type"][9:])).GlobalId
            path = out / f"{tid}-{n}.ifc"
            try:
                core.ChangeSet(model, "prov-1").apply(said)
                model.write(str(path))
            except Exception as err:  # noqa: BLE001 - a refusal is an answer here
                told.append(f"{tid} {word}: our core says no: {str(err)[:260]}")
                continue
            jobs.append(dict(task=tid, kind="ours", word=word, path=str(path)))
    return jobs, told


def verdict(job: dict) -> str:
    """"" when the judge says what it must, else what is wrong; of our own answers nothing is asked."""
    r = job["result"]
    if job["kind"] == "ours":
        return ""
    if "error" in r:
        return "the judge gave up: " + r["error"]
    if job["kind"].endswith("reference"):
        return "" if r["strict"] else "a right file is refused"
    if r["strict"]:
        return "an unchanged house is called solved"
    return "" if not r["pred_nodes"] and not r["pred_edges"] else f"{r['pred_nodes']} changed elements and {r['pred_edges']} relations seen in an unchanged house"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--work", required=True)
    work = Path(ap.parse_args().work).resolve() / "bimedit"
    work.mkdir(parents=True)
    code, data = fetch(work)
    tasks = {t["task_id"]: t for t in map(json.loads, (code / "data/BIM-Edit-Verified_tasks.jsonl").read_text(encoding="utf-8").splitlines())}
    jobs, told = write(work, data, tasks)
    (work / "jobs.json").write_text(json.dumps(jobs), encoding="utf-8")
    (work / "judge.py").write_text(JUDGE, encoding="utf-8")
    user = subprocess.run(["id", "-un"], capture_output=True, text=True, check=True).stdout.strip()
    subprocess.run(["sudo", "-n", "unshare", "-n", "--", "sudo", "-n", "-u", user, "env", "-i", "PATH=/usr/bin:/bin", "HOME=" + str(work), f"BIM_EDIT_DATA={data}", f"BIM_EDIT_REFERENCES={work / 'references'}",
                    sys.executable, "-I", str(work / "judge.py"), str(code), str(work / "jobs.json"), str(work / "said.json")], check=True)
    failed = 0
    for job in json.loads((work / "said.json").read_text(encoding="utf-8")):
        r, wrong = job["result"], verdict(job)
        failed += bool(wrong)
        size = os.path.getsize(job["path"]) if os.path.exists(job["path"]) else 0
        figures = r.get("error") or (f"{'solved' if r['strict'] else 'not solved'}; geometry {r['geometry']}, semantics {r['semantics']}, topology {r['topology']}, box {r['bounds_mm']} mm, "
                                     f"elements {r['pred_nodes']} of {r['gt_nodes']}, relations {r['pred_edges']} of {r['gt_edges']}{', ' + json.dumps(r['opening_issues']) if r['opening_issues'] else ''}")
        print(f"  {'FAIL' if wrong else 'told' if job['kind'] == 'ours' else 'ok'} {job['task']} {job['kind']}{' (' + job['word'] + ')' if job['word'] else ''}: {wrong + ': ' if wrong else ''}{figures} ({size} bytes)")
    for line in told:
        print("  told " + line)
    print(f"DATASPATIUM-BIMEDIT: fail={failed}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
