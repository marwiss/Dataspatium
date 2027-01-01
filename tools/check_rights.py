#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks that one job alone may write anything on GitHub: "zip" of .github/workflows/release-zip.yml, which puts the ZIP in a release's draft.

Every workflow must say at its top what its key may do, for without that the repository's setting decides. The check fails when:
  - any other workflow or job has a right to write, or one written in a form that is not read here (write-all, a map on one line, an alias);
  - a workflow uses a key of its own (secrets.…) besides the one GitHub gives the run;
  - the job that may write has company in its file, starts by anything but hand, no longer asks for the sum of the tested files or for a
    draft, or uses gh for more than to look at a release and upload to it.
Its own faults are tried first, on made-up changes of the files as they are.

    python -I tools/check_rights.py        (from the repo root; exit code 1 when something is wrong)
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FOLDER = ".github/workflows"
WRITER, JOB, RIGHT = "release-zip.yml", "zip", "contents"
RIGHTS = re.compile(r"( *)permissions:(?: (\{\}))?$")
ONE = re.compile(r" +([a-z-]+): (read|write|none)$")
# What the job that writes must still do, as it stands in its file.
KEEPS = {
    "the sum of the tested files is asked for": re.compile(r"^      contents:\n(?:        .*\n)*?        required: true$", re.M),
    "the files are compared with that sum": re.compile(r'grep -qx "contents  \$CONTENTS" .*exit 1'),
    "the release must be a draft": re.compile(r"--json isDraft .*= true \] \|\| \{.*exit 1"),
}


def indent(line: str) -> int:
    return len(line) - len(line.lstrip(" "))


def rights(name: str, text: str) -> list[str]:
    """What is wrong with the rights of one workflow."""
    lines = [re.sub(r"(^|\s+)#.*$", "", line).rstrip() for line in text.splitlines()]
    wrong, job, top, inside = [], "", False, False
    for no, line in enumerate(lines):
        if line and not line.startswith(" "):
            inside = line == "jobs:"
        if inside and re.match(r"  \S", line):
            job = line.strip().rstrip(":")
        if "secrets" in line:
            wrong.append(f"{name}:{no + 1} uses a key of its own: {line.strip()}")
        if not re.search(r"\bpermissions\b", line):
            continue
        at = RIGHTS.match(line)
        if not at:
            wrong.append(f"{name}:{no + 1} gives rights in a form that is not read here: {line.strip()}")
            continue
        top = top or not at[1]
        for n in range(no + 1, len(lines)):
            if at[2] or lines[n] and indent(lines[n]) <= len(at[1]):
                break
            one = ONE.match(lines[n])
            if lines[n] and not one:
                wrong.append(f"{name}:{n + 1} gives rights in a form that is not read here: {lines[n].strip()}")
            elif one and one[2] == "write" and not (at[1] and (name, job, one[1]) == (WRITER, JOB, RIGHT)):
                wrong.append(f"{name}:{n + 1} may write ({one[1]}) in {job or 'every job'}: only {JOB} in {WRITER} may")
    if not top:
        wrong.append(f"{name} does not say at its top what its key may do")
    return wrong


def writer(text: str) -> list[str]:
    """What is wrong with the workflow whose job may write."""
    wrong = [f"{WRITER}: no longer so that {what}" for what, how in KEEPS.items() if not how.search(text)]
    code = "\n".join(line for line in text.splitlines() if not line.lstrip().startswith("#"))
    starts = re.search(r"^on:\n((?: .*\n|\n)*)", code, re.M)
    if not starts or re.findall(r"^  (\S+)", starts[1], re.M) != ["workflow_dispatch:"]:
        wrong.append(f"{WRITER}: starts by something else than by hand")
    jobs = re.search(r"^jobs:\n((?: .*\n|\n)*)", code + "\n", re.M)
    if not jobs or re.findall(r"^  (\S.*)", jobs[1], re.M) != [JOB + ":"]:
        wrong.append(f"{WRITER}: has another job than {JOB}")
    used = set(re.findall(r"\bgh +(\S+ +\S+)", code))
    if used != {"release view", "release upload"} or re.search(r"\bcurl\b|\bgit +push\b|api\.github\.com", code):
        wrong.append(f"{WRITER}: does more on GitHub than look at a release and upload to it")
    return wrong


def wrongs(files: dict[str, str]) -> list[str]:
    out = [w for name, text in sorted(files.items()) for w in rights(name, text)]
    return out + (writer(files[WRITER]) if WRITER in files else [f"{WRITER} is gone"])


def tried(files: dict[str, str]) -> list[str]:
    """The made-up faults that are not found."""
    def put(name: str, old: str, new: str) -> dict[str, str]:
        assert old in files[name], old
        return {**files, name: files[name].replace(old, new, 1)}
    plain = "on: push\npermissions: {}\njobs:\n  a:\n    runs-on: x\n"
    zip_job = f"\n  {JOB}:\n"
    faults = {
        "a job that may write": {**files, "x.yml": plain + "    permissions:\n      contents: write\n"},
        "a job of the same name elsewhere": {**files, "x.yml": plain.replace("  a:", f"  {JOB}:") + "    permissions:\n      contents: write\n"},
        "another right": {**files, "x.yml": plain + "    permissions:\n      actions: read\n\n      packages: write # why\n"},
        "every right": {**files, "x.yml": plain + "    permissions: write-all\n"},
        "a map on one line": {**files, "x.yml": plain + "    permissions: {contents: write}\n"},
        "a name in quotes": {**files, "x.yml": plain + '    "permissions":\n      contents: write\n'},
        "a whole workflow": put("tests.yml", "permissions:\n  contents: read", "permissions:\n  contents: write"),
        "nothing said": {**files, "x.yaml": plain.replace("permissions: {}\n", "")},
        "a key of its own": {**files, "x.yml": plain + "    env:\n      GH_TOKEN: ${{ secrets.KEY }}\n"},
        "the writer's whole file": put(WRITER, "permissions: {}", "permissions:\n  contents: write"),
        "one more right for the writer": put(WRITER, "      contents: write", "      contents: write\n      actions: write"),
        "company for the writer": put(WRITER, zip_job, f"\n  b:\n    runs-on: x{zip_job}"),
        "a start by a push": put(WRITER, "  workflow_dispatch:", "  push:\n  workflow_dispatch:"),
        "no sum": put(WRITER, "grep -qx", "grep -c"),
        "no draft": put(WRITER, "--json isDraft", "--json isPrerelease"),
        "a release put out": put(WRITER, "gh release upload", "gh release edit \"$TAG\" --draft=false; gh release upload"),
    }
    return [name for name, changed in faults.items() if not wrongs(changed)]


def main() -> int:
    files = {p.name: p.read_text(encoding="utf-8") for p in sorted((ROOT / FOLDER).iterdir()) if p.suffix in (".yml", ".yaml")}
    wrong = wrongs(files)
    if not wrong:
        wrong = ["this check does not find: " + name for name in tried(files)]
    for w in wrong:
        print("ERROR " + w)
    print(f"check_rights: {len(files)} workflows, " + ("only the release's ZIP may be written" if not wrong else f"{len(wrong)} error(s)"))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
