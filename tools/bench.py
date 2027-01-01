#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""The benchmarks (P-3241): which there are, what measures each, and one part of them run and reckoned on a machine at GitHub.

They run only when it has been decided (B-452), by a commit on prov/<branch> whose message has one of these; never on prov/samlad or at a tag:

    [bench=core]          the short list           [bench=large]   the others          [bench=all]   both
    [bench=DS-02,DS-05]   only these               [firefox] beside it: in Firefox too
    [before=<full hash>]  that commit and this one in turn on the same machine, five pairs; without it only this one, and nothing is judged
    [pairs=1]             another number of pairs than five, for a quick look; fewer than five are never judged

What needs an AI is in none of the lists: it is named, and then told to be run by hand. A time or an amount of memory is better or worse only
when the medians differ by 20 % or more and every pair says the same; a count that is the same each time when it differs at all.
The figures come from the pages there already are (tools/measure-app.ps1, tests/task-cost.test.js, tests/change-facit.test.js, tests/perf-large.js).
Standard library only.

    python -I tools/bench.py run "<part> DS-01+DS-02[&before=<hash>]&pairs=5" <edge|firefox>
    python -I tools/bench.py --check        the reckoning on lines as the pages write them; exit code 1 when it is wrong
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent.parent
CORE = [f"DS-{i:02}" for i in (1, 2, 3, 4, 5, 6, 7, 9)]
AI = [f"DS-{i:02}" for i in (8, 10, 17, 18, 19)]
# No page measures these yet; the reason is told when one is asked for.
NOT_YET = {"DS-11": "needs people", "DS-15": "no page counts it yet", "DS-22": "no page counts it yet", "DS-23": "no page counts it yet", "DS-24": "no page counts it yet",
           "DS-25": "no page counts it yet", "DS-27": "no page counts it yet", "DS-28": "no page counts it yet", "DS-29": "read from the whole suite's runs, not measured here",
           "DS-32": "needs people", "GE-01": "needs the server's part too"}


def column(n: int) -> str:
    """The nth figure of a row in the table of tests/task-cost.test.js. The rows with + are the same tasks in the shortest way and are left out."""
    return r"MATT \| \| [^|+]+ \|" + r"[^|]*\|" * n + r" ([\d.]+) \|"


# id, what, unit, part, the line (its first group is the figure), how several in one round become one, the factor, count or not, and whether it is
# extra: told when its part runs anyway, but no reason to run that part. "edge": only that browser says it.
MEASURES = [
    ("DS-01", "a change is seen", "s", "house", r"huset: nästa ändring: syns efter (\d+) ms", median, .001, ""),
    # Two waits of different kinds, never one median: before the second, Python has the model of before the first approval.
    ("DS-02", "the first approval, from the change", "s", "house", r"huset: första godkännandet: godkänd efter (\d+) ms", median, .001, ""),
    ("DS-02", "the first approval, from Godkänn", "s", "house", r"huset: första godkännandet: godkänd efter .* från Godkänn (\d+) ms", median, .001, ""),
    ("DS-02", "the change after an approval, from the change", "s", "house", r"huset: nästa godkännande: godkänd efter (\d+) ms", median, .001, ""),
    ("DS-02", "the change after an approval, from Godkänn", "s", "house", r"huset: nästa godkännande: godkänd efter .* från Godkänn (\d+) ms", median, .001, ""),
    ("DS-03", "a model of 26 MB is open", "s", "house", r"huset: från fil till ritad (\d+) ms", median, .001, ""),
    ("DS-04", "start, file, first time", "s", "start", r"fil första \d+: .*first render (\d+) ms", median, .001, ""),
    ("DS-04", "start, file, again", "s", "start", r"fil igen \d+: .*first render (\d+) ms", median, .001, ""),
    ("DS-04", "start, web, first time, with the reload", "s", "start", r"webb första \d+: .*ready (\d+) ms after it", median, .001, "extra"),
    ("DS-05", "memory, the page and its workers", "MB", "house", r"minnespunkt huset, ändrat .*egen räkning (\d+) MB", median, 1, "edge"),
    ("DS-05", "memory, the whole browser", "MB", "house", r"minnespunkt huset, ändrat .*processerna (\d+) MB", median, 1, ""),
    ("DS-06", "the longest the page is held, the house", "ms", "house", r"huset: längsta uppgiften (\d+) ms", max, 1, "edge"),
    ("DS-06", "the longest the page is held, a CSV of 36 MB", "ms", "memory", r"tabell med 300000 rader: läs in .*längst (\d+) ms", max, 1, "extra edge"),
    ("DS-07", "changes of 20 with a fault", "of 20", "facit", r"facit: ändringar med fel (\d+) av 20", max, 1, "count"),
    ("DS-09", "presses, all tasks", "presses", "cost", column(0), sum, 1, "count"),
    ("DS-12", "words to read, all tasks", "words", "cost", column(10), sum, 1, "count"),
    ("DS-13", "the longest box", "windows", "cost", column(8), max, 1, "count"),
    ("DS-14", "the first change, Python started and the model unread", "s", "house", r"huset: första ändringen: syns efter (\d+) ms", median, .001, ""),
    ("DS-14", "Python's start with its download", "s", "house", r"huset: Python startar: (\d+) ms", median, .001, "extra"),
    ("DS-16", "memory left after a model of 75 MB is removed", "MB", "memory", r"minnespunkt modell med 100000 väggar, borttagen .*egen räkning (\d+) MB", median, 1, "edge"),
    ("DS-20", "the slowest mode, first time", "ms", "modes", r"läget \w+, första gången: (\d+) ms", max, 1, ""),
    ("DS-20", "the slowest mode, afterwards", "ms", "modes", r"läget \w+, (?:andra|tredje|fjärde) gången: (\d+) ms", max, 1, ""),
    ("DS-21", "changes of 20 not the same after undo or redo", "of 20", "facit", r"facit: ångra eller gör om med fel (\d+) av 20", max, 1, "count"),
    ("DS-30", "processor time, open and six changes", "s", "house", r"huset: processortid (\d+) ms till vilan", median, .001, ""),
    ("DS-30", "processor time, one minute at rest", "s", "house", r"ms till vilan, (\d+) ms i vilan", median, .001, ""),
    ("DS-31", "a table of 300 000 rows is read", "s", "memory", r"tabell med 300000 rader: läs in [\d.]+ MB: (\d+) ms", median, .001, ""),
    ("DS-31", "a search in it", "s", "memory", r"tabell med 300000 rader: sök i tabellen: (\d+) ms", median, .001, ""),
]
# DS-26 is whether each step of a model of that size gives an answer: the page as it is, a machine for each size, read by hand.
LARGE = {"DS-26": ("mb=290", "mb=740")}
ORDER = ("house", "start", "facit", "cost", "memory", "modes")
ALL = sorted({m[0] for m in MEASURES} | set(LARGE))


def choose(word: str) -> tuple[list[str], list[str]]:
    """The ids a word asks for that something measures, and what is to be told of the others."""
    if word in ("all", "core", "large"):
        return [i for i in ALL if word == "all" or (i in CORE) == (word == "core")], []
    ids, told = [], []
    for i in dict.fromkeys(word.split(",")):
        if i in ALL:
            ids.append(i)
        elif i in AI:
            told.append(f"{i} needs an AI and is not run here: it is run by hand in a session.")
        else:
            told.append(f"{i} is not measured: {NOT_YET.get(i, 'there is no such benchmark')}.")
    return ids, told


def parts(message: str) -> tuple[list[tuple[str, str, str]], list[str]] | None:
    """The rows (part, browser, shard) for the workflow and what is told; None when the message has no [bench=...]."""
    asked = re.search(r"\[bench=([^\]]*)\]", message)
    if not asked:
        return None
    ids, told = choose(asked[1])
    before = re.search(r"\[before=([0-9a-f]{40})\]", message)
    pairs = re.search(r"\[pairs=([1-9])\]", message)
    n = int(pairs[1]) if pairs else 5
    browsers = ("edge", "firefox") if "[firefox]" in message else ("edge",)
    rows = []
    for part in ORDER:
        mine = [i for i in ids if any(m[0] == i and m[3] == part and "extra" not in m[7] for m in MEASURES)]
        if mine:
            rows += [("bench", b, f"{part} {'+'.join(mine)}{'&before=' + before[1] if before else ''}&pairs={n}") for b in browsers]
    rows += [("perf-large", b, size) for i in ids for size in LARGE.get(i, ()) for b in browsers]
    if rows and not before:
        told.append("Only this commit is measured, so nothing is said to be better or worse; [before=<full hash>] has an older one beside it.")
    elif rows and n < 5:
        told.append(f"{n} pairs are a look, not a judgement: that takes five.")
    return rows, told


def figures(lines: list[str], part: str) -> dict:
    """{(id, what): {tree: {round: figure}}} out of lines such as "now 2: DATASPATIUM-LOG: perf: ..." and "now fil första 2: ..."."""
    out: dict = {}
    for id_, what, _unit, own, pattern, together, factor, _flags in MEASURES:
        if own != part:
            continue
        line_of = re.compile(re.sub(r"[^\x00-\x7f]", r"\\S{1,3}", pattern))  # a console may have spoiled what is not ASCII
        found: dict = {}
        for line in lines:
            head = re.match(r"(before|now) [^:]*?(\d+):", line)
            hit = head and line_of.search(line)
            if hit:
                found.setdefault(head[1], {}).setdefault(int(head[2]), []).append(float(hit[1]))
        out[(id_, what)] = {tree: {r: round(together(v) * factor, 3) for r, v in by.items()} for tree, by in found.items()}
    return out


def verdict(before: dict, now: dict, count: bool) -> str:
    """better, worse, same, unsure or not judged. Less is better in all of them."""
    both = sorted(set(before) & set(now))
    if not both:
        return "not judged"
    a, b = median(before[r] for r in both), median(now[r] for r in both)
    if count:
        return "same" if a == b else "better" if b < a else "worse"
    if len(both) < 5:
        return "not judged"
    if abs(b - a) < .2 * a or a == b:
        return "same"
    if all(now[r] < before[r] for r in both):
        return "better"
    return "worse" if all(now[r] > before[r] for r in both) else "unsure"


def report(lines: list[str], part: str, asked: list[str], browser: str, before: str) -> tuple[list[str], list[str]]:
    """The table with one JSON line for each figure, and the figures that were asked for and did not come."""
    got = figures(lines, part)
    rules = {t: m[1] for t in ("before", "now") for line in lines if line.startswith(t) for m in [re.search(r"MATT \| regler (\d+)", line)] if m}
    table, said, lacks = ["| id | what | before | now | in each round | |", "|---|---|---|---|---|---|"], [], []
    for id_, what, unit, own, _p, _t, _f, flags in MEASURES:
        if own != part or id_ not in asked and "extra" not in flags:
            continue
        trees = got[(id_, what)]
        now, was = trees.get("now", {}), trees.get("before", {})
        if not now:
            if "extra" not in flags and not ("edge" in flags and browser != "edge"):
                lacks.append(f"{id_} {what}")
            continue
        same_rules = part != "cost" or rules.get("before") == rules.get("now")
        word = verdict(was, now, "count" in flags) if was and same_rules else "not judged"
        show = lambda by: f"{median(by.values()):g} {unit}" if by else "-"  # noqa: E731
        each = lambda by: " ".join(f"{by[r]:g}" for r in sorted(by))  # noqa: E731
        table.append(f"| {id_} | {what} | {show(was)} | {show(now)} | {each(was) + ' -> ' if was else ''}{each(now)} | {word} |")
        said.append("BENCH " + json.dumps(dict(id=id_, what=what, unit=unit, browser=browser, before=[was[r] for r in sorted(was)], now=[now[r] for r in sorted(now)],
                                               verdict=word, commit=os.environ.get("GITHUB_SHA", ""), against=before)))
    return table + [""] + said, lacks


def powershell(command: str, cwd: Path = ROOT) -> tuple[int, list[str]]:
    """A script of ours run, its lines shown as they come."""
    run = subprocess.Popen(["powershell", "-NoProfile", "-Command", "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); " + command + "; exit $LASTEXITCODE"],
                           cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    lines = []
    for line in run.stdout:
        lines.append(line.rstrip())
        print(lines[-1], flush=True)
    return run.wait(), lines


def lend_facit(old: Path) -> None:
    """The facit's files put in an older commit's tree, and named in its page's list."""
    for name in ("tests/change-facit.test.js", "tests/fixtures/change-facit.js", "tests/fixtures/ifc-same.js"):
        shutil.copyfile(ROOT / name, old / name)
    page = old / "tests/start.js"
    text = page.read_bytes().decode("utf-8")
    if "'change-facit.test.js'" not in text:
        for after, names in (("'fixtures/conformance-fixture.js', ", "'fixtures/ifc-same.js', 'fixtures/change-facit.js', "), ("'conformance.test.js', ", "'change-facit.test.js', ")):
            if text.count(after) != 1:
                raise SystemExit(f"bench: {after} was not found once in the older commit's tests/start.js")
            text = text.replace(after, after + names)
        page.write_bytes(text.encode("utf-8"))


def run(shard: str, browser: str) -> int:
    asked = re.fullmatch(r"(\w+) ((?:DS-\d\d\+?)+)(?:&before=([0-9a-f]{40}))?&pairs=([1-9])", shard)
    if not asked or browser not in ("edge", "firefox"):
        print(f"bench: {shard} in {browser} is not understood")
        return 1
    part, ids, before, pairs = asked[1], asked[2].split("+"), asked[3] or "", asked[4]
    if part in ("cost", "facit"):
        trees = {"now": ROOT}
        # Each commit's own page is asked once: it is the same each time. An older commit without the facit gets this one's.
        if before:
            old = ROOT.parent / "before"
            subprocess.run(["git", "fetch", "-q", "--depth", "1", "origin", before], cwd=ROOT, check=True)
            subprocess.run(["git", "worktree", "add", "-q", "--detach", str(old), before], cwd=ROOT, check=True)
            if part == "facit":
                lend_facit(old)
            if part == "facit" or (old / "tests/task-cost.test.js").exists():
                trees = {"before": old, "now": ROOT}
            else:
                print("bench: the older commit has no tests/task-cost.test.js, so only this one is counted")
        code, lines = 0, []
        page = "tests/index.html?python=1&files=" + ("task-cost" if part == "cost" else "change-facit")
        for tree, folder in trees.items():
            c, out = powershell(f"& tools/run-tests.ps1 -Url '{page}' -Browsers {browser} -TimeoutSec 3600 -SoftwareGl -Width 1400 -Height 1000", folder)
            code = code or (c if tree == "now" else 0)  # the faults of the older commit are its figure, and no failure of this run
            lines += [f"{tree} 1: {line}" for line in out]
    else:
        more = " -Query 'laps=0&walls=100000'" if part == "memory" else ""
        code, lines = powershell(f"& tools/measure-app.ps1 -Part {part} -Browser {browser} -Rounds {pairs}{more}" + (f" -Before {before}" if before else ""))
    said, lacks = report(lines, part, ids, browser, before)
    said += [f"No figure came: {x}" for x in lacks] + ["A page or a step failed; the log above says which."] * bool(code)
    print("\n" + "\n".join(said))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n".join(line for line in said if not line.startswith("BENCH")) + "\n")
    return 1 if code or lacks else 0


def examples() -> list[str]:
    """What is wrong in the reckoning; none when all is well."""
    wrong = []

    def same(what: str, got, want) -> None:
        if got != want:
            wrong.append(f"{what}: {got}, not {want}")

    five = lambda *v: dict(enumerate(v, 1))  # noqa: E731
    same("better", verdict(five(10, 10, 11, 10, 10), five(7, 7, 8, 7, 7), False), "better")
    same("worse", verdict(five(7, 7, 8, 7, 7), five(10, 10, 11, 10, 10), False), "worse")
    same("too small", verdict(five(10, 10, 10, 10, 10), five(9, 9, 9, 9, 9), False), "same")
    same("one pair against", verdict(five(10, 10, 10, 10, 7), five(7, 7, 7, 7, 8), False), "unsure")
    same("four pairs", verdict(five(10, 10, 10, 10), five(5, 5, 5, 5), False), "not judged")
    same("from nothing", verdict(five(0, 0, 0, 0, 0), five(5, 5, 5, 5, 5), False), "worse")
    same("a count", [verdict({1: 116}, {1: n}, True) for n in (116, 115, 117)], ["same", "better", "worse"])
    log = "DATASPATIUM-LOG: perf: huset: "
    house = [f"before 1: {log}nästa ändring: syns efter {n} ms" for n in (1000, 3000, 2000)] + [f"now 1: {log}n\ufffd\ufffdsta \ufffd\ufffdndring: syns efter 900 ms",
             f"now 1: {log}första godkännandet: godkänd efter 6100 ms, från Godkänn 4000 ms", f"now 1: {log}nästa godkännande: godkänd efter 9100 ms, från Godkänn 4100 ms", "now 1: perf: huset: processortid 71000 ms till vilan, 400 ms i vilan",
             "now 1: DATASPATIUM-LOG: perf: minnespunkt huset, ändrat UTC 10:00:00: sidans heap 90 MB, webbläsarens egen räkning 512 MB (sidan 100, arbetare 412), element 9, processerna 1900 MB, som mest"]
    got = figures(house, "house")
    same("the middle of a round", got[("DS-01", "a change is seen")], {"before": {1: 2.0}, "now": {1: .9}})
    same("both halves", [got[k]["now"][1] for k in got if k[0] in ("DS-02", "DS-05", "DS-30")], [6.1, 4.0, 9.1, 4.1, 512, 1900, 71.0, .4])
    row = "now 1: DATASPATIUM-LOG: MATT | | {} | {} | 4 | 0 | 1 | 0 | 0 | 2 | 1.5 | {} | 0 | {} | 80 | 90 | 10 | 0 | 100 | 90 | x 5 |"
    cost = figures([row.format("uppgift", "klick", "ruta", "ord"), row.format("bredd", 5, 6.4, 100), row.format("rum", 3, 1.2, 50), row.format("rum+", 9, 9.9, 900)], "cost")
    same("the table of tasks", [v["now"][1] for v in cost.values()], [8, 150, 6.4])
    start = figures(["now fil första 2: x profil start: index page, ready 877 ms, first render 1049 ms", "now fil igen 2: x profil start: first render 700 ms"], "start")
    same("the start", [v.get("now") for v in start.values()], [{2: 1.049}, {2: .7}, None])
    same("what did not come", report(house, "house", ["DS-01", "DS-06"], "edge", "")[1], ["DS-06 the longest the page is held, the house"])
    same("what Firefox never says", report(house, "house", ["DS-01", "DS-06"], "firefox", "")[1], [])
    same("the lists", (choose("core")[0], sorted(choose("core")[0] + choose("large")[0]) == choose("all")[0], [i for i in AI if i in choose("all")[0]]), (CORE, True, []))
    same("one id", parts("Look [bench=DS-05] [pairs=1] [before=" + "a" * 40 + "]"), ([("bench", "edge", f"house DS-05&before={'a' * 40}&pairs=1")], ["1 pairs are a look, not a judgement: that takes five."]))
    same("what is told", len(parts("Look [bench=DS-08,DS-15,DS-99]")[1]), 3)
    same("no word", parts("Look"), None)
    return wrong


def main() -> int:
    if sys.argv[1:] == ["--check"]:
        wrong = examples()
        print("\n".join(wrong) or "bench: the reckoning gives what it should")
        return 1 if wrong else 0
    if len(sys.argv) == 4 and sys.argv[1] == "run":
        return run(sys.argv[2], sys.argv[3])
    print(__doc__)
    return 1


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    sys.exit(main())
