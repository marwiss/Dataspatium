#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks that what is kept of a model's file is not named by the time of the last save alone.

An approved change waits a second or two to be saved, and the model has the time of the version before it meanwhile. What was read of the
file and kept under that time is then given as if it were of the changed file: a quantity, an export, or an approval an AI must not touch.
`datasets.waits(id)` beside the time gives the name an end of its own until the change is saved. Here the code is read: in every file of
src/ that reads a model's file, each `updatedAt` that goes into a name or is compared must have `waits(` beside it, or the file stands in
EXCEPT below with how many such places it has and why. One more or one less than it says is wrong, so a new one is looked at.

    python -I tools/check_kept.py        (from the repo root; exit code 1 when something is wrong)
    python -I tools/check_kept.py --test (tries the check itself on made-up lines)
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
# What reads a model's file, its shapes, or what the worker reads of it.
READS = re.compile(r"\boriginal\(|\bmeshesOf\(|\bsourceOf\(|\bplacesOf\(|data/ifc-step'|\bmodel\.forPython\(")
# The time of the last save in a name ('id:' + x.updatedAt, `${x.updatedAt}`, [id, x.updatedAt].join) or compared.
NAMED = re.compile(r"(?:\+\s*\(*|\$\{[^{}]*?|\[[\w.$]+,\s*\(*)(?:\(*[\w.$]+\s*(?:&&|\?)\s*)?[\w.$()]*\bupdatedAt\b|\bupdatedAt\b\)*\s*[!=]==|[!=]==\s*\(*[\w.$]*\bupdatedAt\b")
NEAR = 90
SHOWN = "only shown, and shown anew when the change has been saved, a second or two later"
EXCEPT: dict[str, tuple[int, str]] = {
    "src/ui/bearbeta/log-section.js": (1, "the log's own rows, " + SHOWN),
    "src/ui/bearbeta/map-view.js": (1, "the row that was chosen, by its number"),
    "src/ui/bearbeta/model-graph.js": (1, "the linked files' parts of the graph, " + SHOWN),
    "src/ui/bearbeta/model-view.js": (27, SHOWN + "; what a step is made of (the form, the types, a line and the analysis model) has waits"),
    "src/ui/share/cde-send.js": (2, "what differs from the server's version, asked for anew when the change has been saved; the file that is sent is read as it is"),
    "src/viz/model-draw.js": (1, "the meshes' own name: `waits` stands beside it in the same record and is compared where they are given out"),
}


def places(text: str) -> list[tuple[int, str]]:
    """The places of a file that name by the time of the last save alone: their line, and what stands there."""
    out = []
    for n, line in enumerate(text.splitlines(), 1):
        if re.match(r"\s*(?:\*|//|/\*)", line):
            continue
        for m in NAMED.finditer(line):
            if "waits(" not in line[m.end():m.end() + NEAR]:
                out.append((n, line[max(0, m.start() - 30):m.end() + 40].strip()))
    return out


def tried() -> int:
    """The check on lines made up here."""
    wrong = ["const key = id + ':' + ((ds && ds.updatedAt) || '');", "const key = `${id}:x:${ds ? ds.updatedAt : ''}`;", "const key = [id, ds.updatedAt, all].join('|');", "if (held.at === ds.updatedAt) return held;",
             "const key = id + ':' + (handle.meta.updatedAt || '');", "if (cache.updatedAt !== meta.updatedAt) read();"]
    right = ["const key = id + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(id);", "const key = `${id}:x:${ds ? ds.updatedAt : ''}${datasets.waits(id)}`;", "const key = [id, ds.updatedAt + datasets.waits(id), all].join('|');",
             "meta.updatedAt = new Date().toISOString();", "// id + ':' + ds.updatedAt", "return { name: ds.name, updatedAt: ds.updatedAt };"]
    bad = [x for x in wrong if len(places(x)) != 1] + [x for x in right if places(x)]
    print("\n".join(bad + [f"check_kept --test: {len(wrong) + len(right)} lines, " + (f"{len(bad)} taken wrong" if bad else "ok")]))
    return 1 if bad else 0


def main() -> int:
    if "--test" in sys.argv:
        return tried()
    wrong: list[str] = []
    files = 0
    seen: set[str] = set()
    for path in sorted((ROOT / "src").rglob("*.js")):
        rel = path.relative_to(ROOT).as_posix()
        text = path.read_text(encoding="utf-8")
        if not READS.search(text):
            continue
        files += 1
        found = places(text)
        known = EXCEPT.get(rel, (0, ""))[0]
        if found:
            seen.add(rel)
        if len(found) != known:
            wrong.append(f"{rel}: {len(found)} places name what is read of a model by the time of the last save alone, {known} are known: put datasets.waits(id) beside the time, or say in EXCEPT why not")
            wrong += [f"  {n}: {what}" for n, what in found]
    wrong += [f"{rel}: in EXCEPT and has no such place" for rel in EXCEPT if rel not in seen]
    print("\n".join(wrong + [f"check_kept: {files} files read, " + ("wrong" if wrong else "ok")]))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
