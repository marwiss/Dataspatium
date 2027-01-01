#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""What a run on GitHub holds, read out of the branch and the commit's message: the job "plan" in .github/workflows/tests.yml, whose
first lines say what each word in brackets asks for.

[webkit] alone runs the suite in Safari and nothing else. Together with [firefox], [768], [touch] or [python] the parts these ask for
run too, in Edge and Firefox. A word that has no effect in the run is told in plain words, on the run's page and in the log.
Standard library only; nothing of the message is run.

    MESSAGE=... python -I tools/plan_run.py      the parts, webkit and pictures, for GITHUB_OUTPUT
    python -I tools/plan_run.py --check          the examples below still give what they gave; exit code 1 when not
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bench  # noqa: E402

BOTH = ("edge", "firefox")


def plan(message: str, ref: str = "prov/x", tag: bool = False, by_hand: bool = False, safari: bool = False, left=(), lazy_changed: bool = False) -> dict:
    """{parts, webkit, pictures, told}. `safari`: started by hand with the box for Safari ticked; `left`: the shards a release lacks there;
    `lazy_changed`: tests/lazy.html or its tests are not as on main, so they run beside the files asked for."""
    has = lambda word: f"[{word}]" in message  # noqa: E731
    gate = ref == "prov/samlad"
    whole = gate or by_hand
    told = []
    parts = [("1400", "edge", f"{i}/3") for i in (1, 2, 3)] + [("lazy", "edge", "")]
    if whole:
        parts += [("1400", "firefox", f"{i}/3") for i in (1, 2, 3)]
        parts += [("768", b, f"{i}/3") for b in BOTH for i in (1, 2, 3)] + [("lazy", "firefox", "")]
        parts += [("localhost", "edge", f"{i}/3") for i in (1, 2, 3)] + [("python", "edge", f"{i}/3") for i in (1, 2, 3)]
    # Python from a web server, where the page is isolated; beside the files asked for, [localhost-python] adds it.
    if whole or has("localhost-python"):
        parts += [("localhost-python", "edge", "python")]
    if has("perf"):
        parts += [("perf", "edge", "")]
    model = [("perf-model", "edge", "")] if has("perf-model") else []
    if has("perf-services"):
        model += [("perf-services", "edge", "")]
    if has("perf-road"):
        model += [("perf-road", "edge", f"km={km}") for km in (10, 30)]
    if has("perf-compare"):
        model += [("perf-compare", "edge", "")]
    # [perf-app] measures the app itself in both browsers (tools/measure-app.ps1): the start, the modes and the memory, a machine for each;
    # [perf-app=memory] one of them.
    if has("perf-app"):
        model += [("perf-app", b, part) for b in BOTH for part in ("start", "modes", "memory")]
    one_part = re.search(r"\[perf-app=(start|modes|memory|heap)\]", message)
    if one_part:
        # What holds the memory is read over Edge's debugging port (tools/heap_held.py): no other browser gives a heap snapshot that way.
        model += [("perf-app", b, one_part[1]) for b in (BOTH if one_part[1] != "heap" else ("edge",))]
    # [perf-app=sessions] a second Python and R beside the first (tests/perf-sessions.js), a machine for each part, [perf-app=sessions-time] one of them.
    sessions = re.search(r"\[perf-app=sessions(?:-(python-empty|python-table|r-empty|r-table|house|time))?\]", message)
    if sessions:
        model += [("perf-app", b, f"sessions&of={part}") for b in BOTH for part in ([sessions[1]] if sessions[1] else ["python-empty", "python-table", "r-empty", "r-table", "house", "time"])]
    # [perf-large] measures every size, [perf-large=change-300,mb-400] only these; +trace after a size ([perf-large=linked-150+trace])
    # follows the opening of the linked models and says what held the page. [perf-large=linked=150] is read too.
    # work-100, compare-350, upgrade-40, house-10 and block-10 are tests/perf-work.js, direct-10 tests/perf-direct.js. mb-75+open opens a model of walls without Python. change-400+jobs, +rest, +checks, +schema, +dense and +text choose the changes and the file (tests/perf-large.js).
    one = r"(?:linked|mb|change|read|work|compare|upgrade|house|block|direct)[-=]\d{1,4}(?:\+(?:trace|jobs|rest|checks|schema|open|dense|text))*"
    if has("perf-large"):
        model += [("perf-large", "edge", size) for size in ("linked=40", "linked=150", "mb=290", "mb=400", "mb=740", "mb=990", "change=300", "change=400", "read=400")]
    for sizes in re.findall(r"\[perf-large=(" + one + "(?:," + one + r")*)\]", message):
        model += [("perf-large", b, re.sub(r"\+(dense|text)", r"&file=\1", re.sub(r"\+(jobs|rest|checks|schema|open)", r"&do=\1", size.replace("-", "=").replace("+trace", "&trace=1")))) for size in sizes.split(",") for b in (BOTH if has("firefox") else ("edge",))]
    # [before=<full hash>] measures each of the large and the app's at that commit too, in turn on the same machine; not what is held after
    # a removal, which has ceilings that an earlier commit may not meet.
    before = re.search(r"\[before=([0-9a-f]{40})\]", message)
    if before:
        model = [(p, b, f"{s}&before={before[1]}" if p in ("perf-large", "perf-app") and s != "heap" else s) for p, b, s in model]
    since = re.search(r"\[start=([0-9a-f]{40})\]", message)
    start = [("start", "edge", since[1])] if since else []
    only = None if gate else re.search(r"\[files=([a-z0-9][a-z0-9,-]*)\]", message)
    # tests/lazy.test.js has a page of its own (tests/lazy.html), which [files=...] would find nothing for on the test page.
    lazy = bool(only) and (lazy_changed or "lazy" in only[1].split(","))
    files = ",".join(f for f in only[1].split(",") if f and f != "lazy") if only else ""
    if only:
        parts = [("files-python" if has("python") else "files", "edge", files)] if files else []
        # The other browser too, for what is drawn or measured there.
        if has("firefox"):
            parts += [("files-python" if has("python") else "files", "firefox", files)] if files else []
        # A tablet's width too, for what the narrow layouts change.
        if has("768"):
            parts += [("files-768", "edge", files)] if files else []
        if has("localhost-python"):
            parts += [("localhost-python", "edge", "python")]
        if lazy:
            parts += [("lazy", b, "") for b in (BOTH if has("firefox") else ("edge",))]
    # The journeys with a finger, a tablet's and a phone's: a coarse pointer, which the other parts do not have.
    if whole or has("touch"):
        parts += [(p, b, "journey-touch,journey-mobile") for p in ("touch", "touch-600") for b in BOTH]
        # The row for the finger at a phone's, a tablet's and a wide tablet's width.
        parts += [(p, b, "finger-row,finger-ways") for p in ("touch-390", "touch-768", "touch-1200") for b in BOTH]
        # A wide window with a touch screen: the targets that grow for the finger and not for the width.
        parts += [("touch-wide", "edge", "pane-heads")]
    if has("ocr") and not gate:
        parts += [("ocr", b, "") for b in (BOTH if has("firefox") else ("edge",))]
    earlier = re.search(r"\[perf=([0-9a-f]{40})\]", message)
    parts += start + model + ([("perf-since", "edge", earlier[1])] if earlier else [])
    webkit = [f"shard={part}" for part in left]
    if tag:
        parts = []
    elif safari or has("webkit") and not gate:
        webkit = ([f"files={files}"] if files else []) if only else [f"shard={i}/6" for i in range(1, 7)]
        if files and has("python"):  # the tests that need the real Python fetch it there too
            webkit = [q + "&python=1" for q in webkit]
        if lazy:
            told.append("Safari does not run tests/lazy.html; prov/samlad runs it in Edge and Firefox.")
        # What is asked for beside Safari runs beside it; Safari alone is Safari alone.
        others = [] if safari else [w for w in ("firefox", "768", "touch", "python") if has(w)]
        if not others and (files or not only):
            parts = []
            if not safari:
                told.append("Only Safari runs: [webkit] stands alone. With [firefox], [768], [touch] or [python] the parts these ask for run too.")
        if files:
            told.append("Safari runs only the test files of [files=...], not the whole suite.")
    elif has("webkit") and gate:
        told.append("[webkit] does nothing on prov/samlad, which has Safari only while the app's version has no tag yet.")
    # The release's ZIP, unpacked and tried from file:// in both browsers (tools/release_zip.py); without [files=...] in the suite's stead.
    if has("zip") and not tag:
        if parts and not whole and not only:
            told.append("[zip] runs the suite out of the release's ZIP instead of the repository; with [files=...] those files run too.")
            parts = []
        parts += [("zip", b, s) for b in BOTH for s in ("1/3", "2/3", "3/3", "lazy")]
    pictures = []
    scenes = re.search(r"\[bilder(?:-([a-z]{2}))?(?:=([a-z0-9][a-z0-9,-]*))?\]", message)
    if scenes and not tag and not gate:
        if any(p != "zip" for p, _b, _s in parts) and not only:
            told.append("[bilder] takes pictures instead of the suite in Edge and Firefox; with [files=...] those files run too.")
            parts = [r for r in parts if r[0] == "zip"]
        pictures = [dict(scenes=scenes[2] or "", lang=scenes[1] or "", shard=f"{i}/{n}") for n in [1 if scenes[2] and scenes[2].count(",") < 20 else 4] for i in range(1, n + 1)]
    # The benchmarks run when it has been decided, never as a part of the gate or of a release (tools/bench.py).
    asked = bench.parts(message)
    if asked and (gate or tag):
        told.append("[bench=...] does nothing on prov/samlad or at a tag: the benchmarks run only on a branch of their own.")
    elif asked:
        if not only and not pictures and not has("zip"):
            parts, webkit = [], []
        parts += asked[0]
        told += asked[1]
    if not whole and not tag and not only and not asked:
        for word in ("firefox", "768", "python"):
            if has(word) and not (word == "firefox" and has("ocr")):
                told.append(f"[{word}] was dropped: it needs [files=...], the test files to run that way.")
    # [datum=2027-03-01] lets the test pages' clock say that day (tests/setup.js), to find what a rule's change of date breaks before it comes.
    day = re.search(r"\[datum=(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))\]", message)
    if day and (gate or tag):
        told.append("[datum=...] does nothing on prov/samlad or at a tag, which are tried as of today.")
    elif day:
        told.append(f"The clock of tests/index.html and tests/lazy.html says {day[1]}.")
    return dict(day=day[1] if day and not gate and not tag else "", parts=[dict(part=p, browser=b, shard=s) for p, b, s in parts], webkit=webkit, pictures=pictures, told=told)


def rows(out: dict) -> str:
    """A plan in short, for the examples."""
    return " ".join([f"{r['part']}/{r['browser']}" for r in out["parts"]] + [f"safari:{q}" for q in out["webkit"]] + [f"pictures:{len(out['pictures'])}"] * bool(out["pictures"]))


def examples() -> list[str]:
    """What is wrong in the examples; none when all is well."""
    edge = "1400/edge 1400/edge 1400/edge lazy/edge"
    touch = "touch/edge touch/firefox touch-600/edge touch-600/firefox touch-390/edge touch-390/firefox touch-768/edge touch-768/firefox touch-1200/edge touch-1200/firefox touch-wide/edge"
    safari = " ".join(f"safari:shard={i}/6" for i in range(1, 7))
    zipped = "zip/edge " * 4 + "zip/firefox " * 3 + "zip/firefox"
    wrong = []
    for message, more, want, told in (
        ("Mend", {}, edge, 0),
        ("Mend [files=a,b] [firefox] [768]", {}, "files/edge files/firefox files-768/edge", 0),
        ("Mend [files=a] [python]", {}, "files-python/edge", 0),
        ("Mend [files=a] [python] [firefox]", {}, "files-python/edge files-python/firefox", 0),
        ("Mend [files=a] [localhost-python]", {}, "files/edge localhost-python/edge", 0),
        ("Measure [perf-compare] [files=a]", {}, "files/edge perf-compare/edge", 0),
        ("Measure [perf-road] [files=a]", {}, "files/edge" + " perf-road/edge" * 2, 0),
        ("Measure [perf-app] [files=a]", {}, "files/edge" + " perf-app/edge" * 3 + " perf-app/firefox" * 3, 0),
        ("Measure [perf-app=memory] [files=a]", {}, "files/edge perf-app/edge perf-app/firefox", 0),
        ("Measure [perf-app=sessions] [files=a]", {}, "files/edge" + " perf-app/edge" * 6 + " perf-app/firefox" * 6, 0),
        ("Measure [perf-app=heap] [files=a]", {}, "files/edge perf-app/edge", 0),
        ("Measure [perf-large] [files=a]", {}, "files/edge" + " perf-large/edge" * 9, 0),
        ("Measure [perf-large=change-300,mb-400] [files=a]", {}, "files/edge" + " perf-large/edge" * 2, 0),
        ("Measure [perf-large=change-300+jobs,change-400+checks+dense] [files=a]", {}, "files/edge perf-large/edge perf-large/edge", 0),
        ("Measure [perf-large=mb-75+open] [before=" + "a" * 40 + "] [files=a]", {}, "files/edge perf-large/edge", 0),
        ("Measure [perf-large=work-100,compare-350] [files=a] [firefox]", {}, "files/edge files/firefox perf-large/edge perf-large/firefox perf-large/edge perf-large/firefox", 0),
        ("Measure [perf-large=linked=150] [perf-large=linked=150+trace] [files=a]", {}, "files/edge perf-large/edge perf-large/edge", 0),
        ("Measure [perf-large=block-10] [before=" + "a" * 40 + "] [files=a]", {}, "files/edge perf-large/edge", 0),
        ("Mend [files=lazy]", {}, "lazy/edge", 0),
        ("Try [datum=2027-03-01]", {}, edge, 1),
        ("Try [datum=2027-13-01] [files=a]", {}, "files/edge", 0),
        ("Mend [files=a,lazy] [firefox] [768]", {}, "files/edge files/firefox files-768/edge lazy/edge lazy/firefox", 0),
        ("Mend [files=a]", {"lazy_changed": True}, "files/edge lazy/edge", 0),
        ("Mend", {"lazy_changed": True}, edge, 0),
        ("Mend [webkit] [files=lazy]", {}, "lazy/edge", 1),
        ("Mend [webkit]", {}, safari, 1),
        ("Mend [webkit] [files=a]", {}, "safari:files=a", 2),
        ("Mend [webkit] [firefox] [768] [touch] [files=a]", {}, f"files/edge files/firefox files-768/edge {touch} safari:files=a", 1),
        ("Mend [webkit] [touch]", {}, f"{edge} {touch} {safari}", 0),
        ("Mend [webkit] [python] [files=a]", {}, "files-python/edge safari:files=a&python=1", 1),
        ("Mend [firefox] [768]", {}, edge, 2),
        ("Read [ocr] [firefox]", {}, f"{edge} ocr/edge ocr/firefox", 0),
        ("Look [bilder=a]", {}, "pictures:1", 1),
        ("Look [bilder-de=a,b-c]", {}, "pictures:1", 1),
        ("Look [bilder] [files=a]", {}, "files/edge pictures:4", 0),
        ("Release [zip]", {}, zipped, 1),
        ("Release [zip] [files=a]", {}, f"files/edge {zipped}", 0),
        ("Release [zip] [bilder=a]", {}, f"{zipped} pictures:1", 1),
        ("Tag [zip]", {"tag": True, "ref": "v1.0.0"}, "", 0),
        ("Tag [webkit]", {"tag": True, "ref": "v1.0.0", "left": ["2/6"]}, "safari:shard=2/6", 0),
        ("Measure [bench=DS-09]", {}, "bench/edge", 1),
        ("Measure [bench=core] [firefox]", {}, " ".join(["bench/edge bench/firefox"] * 4), 1),
        ("Measure [bench=all] [before=" + "a" * 40 + "]", {}, "bench/edge " * 6 + "perf-large/edge perf-large/edge", 0),
        ("Measure [bench=DS-04,DS-08] [files=a] [python]", {}, "files-python/edge bench/edge", 2),
        ("Merge [bench=core]", {"tag": True, "ref": "v1.0.0"}, "", 1),
        ("By hand", {"by_hand": True, "safari": True, "ref": "main"}, safari, 0),
    ):
        out = plan(message, **more)
        if rows(out) != want or len(out["told"]) != told:
            wrong.append(f"{message}: {rows(out)} and {len(out['told'])} told, not {want} and {told}")
    whole = plan("Merge [webkit] [files=a]", ref="prov/samlad", left=["1/6"])
    if len(whole["parts"]) != 32 or whole["webkit"] != ["shard=1/6"] or len(whole["told"]) != 1:
        wrong.append(f"prov/samlad: {len(whole['parts'])} parts, {rows(whole)}")
    if len(plan("Merge [bench=all]", ref="prov/samlad")["parts"]) != 32:
        wrong.append("prov/samlad runs the benchmarks")
    if len(plan("Merge [zip]", ref="prov/samlad")["parts"]) != 40:
        wrong.append("prov/samlad with [zip] does not run every part and the ZIP")
    days = [plan("Try [datum=2027-03-01]", ref=ref)["day"] for ref in ("prov/x", "prov/samlad")]
    if days != ["2027-03-01", ""]:
        wrong.append(f"[datum=...]: {days}")
    return wrong


def main() -> int:
    if sys.argv[1:] == ["--check"]:
        wrong = examples()
        print("\n".join(wrong) or "plan_run: the examples give what they should")
        return 1 if wrong else 0
    env = os.environ
    out = plan(env.get("MESSAGE", ""), env["GITHUB_REF_NAME"], env.get("GITHUB_REF_TYPE") == "tag", env.get("GITHUB_EVENT_NAME") == "workflow_dispatch",
               env.get("WEBKIT") == "true", json.loads(env.get("LEFT") or "[]"), bool(env.get("LAZY")))
    with open(env["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
        for key in ("parts", "webkit", "pictures"):
            f.write(f"{key}={json.dumps(out[key])}\n")
        f.write(f"day={out['day']}\n")
    said = [f"This run: {rows(out) or 'no part of the suite'}"] + out["told"]
    with open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
        f.write("".join(f"- {line}\n" for line in said))
    print(said[0])
    for line in out["told"]:
        print("::notice title=What this run leaves out::" + line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
