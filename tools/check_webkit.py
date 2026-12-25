#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Tell whether the whole suite has passed in Safari on a Mac for a commit: it informs a release and does not stop it (P-588).

The run is the job "webkit" of .github/workflows/tests.yml, in parts named "webkit safari shard=i/n". It is asked of GitHub with gh.
A release is known by its version (Dataspatium.version in src/platform/registry.js) having no tag yet: the workflow then adds the run
to prov/samlad by itself, and a pushed tag v* starts the parts that have not passed for its commit.

    python3 -I tools/check_webkit.py [commit]   writes "Safari: passed", "Safari: failed" or "Safari: not run" with the parts;
                                                exit code 0 when every part has passed, 1 otherwise, 2 without an answer
                                                "passed with the software canvas" when a part has passed only so: the Mac's Safari gave no
                                                canvas on the graphics card (P-1673), which says less than a real Safari does
    python3 -I tools/check_webkit.py --due      writes due=true or due=false: whether this run of the workflow is to have the parts,
                                                and left=[...]: which of them, ["1/6", ...]
    python3 -I tools/check_webkit.py --green checks   writes green=true when the job has passed for this commit already, in any run,
                                                else green=false, also without an answer: then it is run (P-1427)
    python3 -I tools/check_webkit.py --unmet    writes left=[...]: the parts of this run (GITHUB_RUN_ID) that GitHub never found a Mac for in
                                                any of its tries, which are tried again (P-2696); one that a Mac has run is none of them, whatever it said
    python3 -I tools/check_webkit.py --check    tries the reckoning on answers as GitHub gives them
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTS = 6
NAME = "webkit safari "
PART = re.compile(r"^webkit safari shard=(\d+)/(\d+)$")
# The step a part has run when its Mac gave a canvas only in memory (P-1673).
SOFTWARE = "only the software canvas"


def said(*command: str) -> str:
    return subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True, encoding="utf-8").stdout.strip()


def no_mac(job: dict) -> bool:
    """Whether the job was given up before any Mac took it: GitHub then calls it cancelled, without a runner."""
    return job["conclusion"] == "cancelled" and not job.get("runner_id")


def unmet(jobs: list[dict]) -> list[str]:
    """What the parts of one run are to have that no Mac has begun on, in the order they were asked for."""
    tries: dict[str, list[dict]] = {}
    for job in jobs:
        # A job that was never made carries its name unread, with ${{ in it.
        if job["name"].startswith(NAME) and "${{" not in job["name"]:
            tries.setdefault(job["name"][len(NAME):], []).append(job)
    return [query for query, those in tries.items() if all(no_mac(job) for job in those)]


def state(jobs: list[dict]) -> tuple[bool, str]:
    """Whether all the parts have passed, in one run or several, and that in words."""
    parts: dict[tuple[int, int], set[str]] = {}
    real: set[tuple[int, int]] = set()
    for job in jobs:
        m = PART.match(job["name"])
        if m:
            part = (int(m[2]), int(m[1]))
            parts.setdefault(part, set()).add("no Mac" if no_mac(job) else job["conclusion"] or job["status"])
            if job["conclusion"] == "success" and not any(s["name"] == SOFTWARE and s["conclusion"] == "success" for s in job.get("steps") or []):
                real.add(part)
    if not parts:
        return False, "not run"
    told = []
    for n in sorted({n for n, _ in parts}):
        left = [f"{i}/{n} {', '.join(sorted(parts.get((n, i), {'missing'})))}" for i in range(1, n + 1) if "success" not in parts.get((n, i), set())]
        if not left:
            memory = [f"{i}/{n}" for i in range(1, n + 1) if (n, i) not in real]
            return True, f"passed with the software canvas ({', '.join(memory)}), {n} parts" if memory else f"passed, {n} parts"
        told += left
    failed = any(c & {"failure", "timed_out"} for c in parts.values())
    return False, ("failed: " if failed else "not run to the end: ") + "; ".join(told)


def left(jobs: list[dict]) -> list[str]:
    """The parts a tag has still to try: none when all have passed, however many they were."""
    if state(jobs)[0]:
        return []
    passed = {(int(m[1]), int(m[2])) for job in jobs if job["conclusion"] == "success" and (m := PART.match(job["name"]))}
    return [f"{i}/{PARTS}" for i in range(1, PARTS + 1) if (i, PARTS) not in passed]


def green(jobs: list[dict], name: str) -> bool:
    return any(job["name"] == name and job["conclusion"] == "success" for job in jobs)


def jobs_of(commit: str) -> list[dict]:
    runs = json.loads(said("gh", "api", f"repos/{{owner}}/{{repo}}/actions/workflows/tests.yml/runs?head_sha={commit}&per_page=100"))["workflow_runs"]
    return [job for run in runs for job in json.loads(said("gh", "api", f"repos/{{owner}}/{{repo}}/actions/runs/{run['id']}/jobs?filter=all&per_page=100"))["jobs"]]


def version() -> str:
    found = re.search(r"Dataspatium\.version = '([\d.]+)'", (ROOT / "src/platform/registry.js").read_text(encoding="utf-8"))
    if not found:
        raise SystemExit("check_webkit: no version in src/platform/registry.js")
    return found[1]


def due() -> list[str]:
    """The parts this run is to have."""
    if os.environ.get("GITHUB_REF_TYPE") == "tag":
        return left(jobs_of(said("git", "rev-parse", "HEAD"))) if os.environ.get("GITHUB_REF_NAME", "").startswith("v") else []
    release = os.environ.get("GITHUB_REF_NAME") == "prov/samlad" and not said("git", "ls-remote", "--tags", "origin", "refs/tags/v" + version())
    return left([]) if release else []


def check() -> int:
    def job(query: str, conclusion: str, runner: int | None = 7) -> dict:
        return dict(name=NAME + query, conclusion=conclusion, status="completed", runner_id=runner)

    first = [job("shard=1/6", "cancelled", 0), job("shard=2/6", "cancelled", None), job("shard=3/6", "failure"), job("shard=4/6", "success"), job("shard=5/6", "cancelled"), job("shard=6/6", "success")]
    second = first + [job("shard=1/6", "success"), job("shard=2/6", "cancelled", 0)]
    cases = [
        (unmet(first), ["shard=1/6", "shard=2/6"]), (unmet(second), ["shard=2/6"]), (unmet(second + [job("shard=2/6", "failure")]), []),
        (unmet([job("files=a&python=1", "cancelled", 0)]), ["files=a&python=1"]), (unmet([job("${{ matrix.query }}", "cancelled", None)]), []), (unmet([dict(job("x", "cancelled", 0), name="checks")]), []),
        (state(first), (False, "failed: 1/6 no Mac; 2/6 no Mac; 3/6 failure; 5/6 cancelled")),
        (state(first + [job(f"shard={i}/6", "success") for i in (1, 2, 5)]), (False, "failed: 3/6 failure")),
        (state([job(f"shard={i}/6", "success") for i in range(2, 7)] + [job("shard=1/6", "cancelled", 0)]), (False, "not run to the end: 1/6 no Mac")),
        (state([job("shard=1/6", "cancelled", 0)] + [job(f"shard={i}/6", "success") for i in range(1, 7)]), (True, "passed, 6 parts")),
    ]
    wrong = [f"check_webkit: got {got}, expected {want}" for got, want in cases if got != want]
    print("\n".join(wrong + [f"check_webkit: {len(cases)} cases, {len(wrong)} wrong"]))
    return 1 if wrong else 0


def main() -> int:
    if sys.argv[1:] == ["--check"]:
        return check()
    if sys.argv[1:] == ["--unmet"]:
        answer = json.loads(said("gh", "api", f"repos/{{owner}}/{{repo}}/actions/runs/{os.environ['GITHUB_RUN_ID']}/jobs?filter=latest&per_page=100"))
        print("left=" + json.dumps(unmet(answer["jobs"])))
        return 0
    if sys.argv[1:] == ["--due"]:
        parts = due()
        print("due=" + ("true" if parts else "false"))
        print("left=" + json.dumps(parts))
        return 0
    if sys.argv[1:2] == ["--green"] and len(sys.argv) == 3:
        try:
            passed = green(jobs_of(said("git", "rev-parse", "HEAD")), sys.argv[2])
        except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as err:
            print("check_webkit: no answer:", str(getattr(err, "stderr", "") or err).strip(), file=sys.stderr)
            passed = False
        print("green=" + ("true" if passed else "false"))
        return 0
    try:
        commit = said("git", "rev-parse", (sys.argv[1] if len(sys.argv) > 1 else "HEAD") + "^{commit}")
        ok, words = state(jobs_of(commit))
    except (OSError, subprocess.CalledProcessError) as err:
        print("Safari: not known, no answer:", str(getattr(err, "stderr", "") or err).strip())
        return 2
    print(f"Safari: {words} ({commit[:8]})")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
