#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks that every question whose yes hands something out, or lets an AI or a program on, is in the list of src/ui/components/careful.js.

A dialog in that list starts on its no and is opened by tests/careful.test.js. Here the code is read: a name used in src/ must be in the
list, each of the list must be asked somewhere, the test must open each that has a body of its own, and a dialog (dialog.open or
dialog.confirm) with a text key that sends, shares, proposes, approves or lets in must either be in the list or stand in EXCEPT below, by its
file and that key, with the reason.

    python -I tools/check_careful.py        (from the repo root; exit code 1 when something is wrong)
"""
from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIST = ROOT / "src/ui/components/careful.js"
TEST = ROOT / "tests/careful.test.js"
SAYS = re.compile(r"(^|[._])(send|sends|share|publish|push|propose|proposal|approve|allow|accept|upload|offer|invite|pair|connect|deliver|grant)([._]|$)")
FORM = "a form the person came to fill in: it starts in its first field, and only its own button sends"
EXCEPT: dict[tuple[str, str], str] = {
    ("src/ui/datasets/server-send.js", "cde.container.new.send"): FORM + ", after the review",
    ("src/ui/kinds/approve-dialog.js", "approve.do"): FORM,
    ("src/ui/kinds/approve-dialog.js", "approve.title"): FORM,
    ("src/ui/kinds/loin-approve.js", "loin.approve.go"): FORM + ", and nothing leaves the app",
    ("src/ui/kinds/loin-approve.js", "loin.approve.title"): FORM,
    ("src/ui/kinds/site-checklist.js", "elstatus.send"): FORM,
    ("src/ui/kinds/site-checklist.js", "sitecheck.status.send"): FORM,
    ("src/ui/share/cde-send.js", "cde.merge.lost.send"): "the main button chooses anew and sends nothing",
    ("src/ui/share/cde-send.js", "cde.send.window"): "opens the sign-in, and nothing is sent by it",
    ("src/ui/share/cde-send.js", "cde.send.window.open"): "opens the sign-in, and nothing is sent by it",
    ("src/ui/share/change-proposal.js", "ai.change.propose.send"): FORM,
    ("src/ui/share/change-proposal.js", "ai.change.propose.title"): FORM,
    ("src/ui/share/github-card.js", "github.push"): FORM + ", after the review",
    ("src/ui/share/github-propose.js", "github.propose.dialog.title"): FORM,
    ("src/ui/share/github-propose.js", "github.propose.send"): FORM,
    ("src/ui/share/library-send.js", "library.send.go"): FORM,
    ("src/ui/share/library-send.js", "library.send.title"): FORM,
    ("src/ui/share/upload-lock.js", "cde.lock.upload.anyway"): "the main button stops the upload",
    ("src/ui/share/upload-lock.js", "cde.lock.upload.stop"): "the main button stops the upload",
    ("src/ui/share/upload-lock.js", "cde.lock.upload.title"): "the main button stops the upload",
}


def call(text: str, start: int) -> str:
    """The text of a call's arguments, from its opening parenthesis; strings are stepped over."""
    depth, i, quote = 0, start, ""
    while i < len(text):
        c = text[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "'`\"":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if not depth:
                return text[start:i + 1]
        i += 1
    return text[start:start + 2000]


def main() -> int:
    wrong: list[str] = []
    source = LIST.read_text(encoding="utf-8")
    block = source[source.index("const QUESTIONS = {"):source.index("const has")]
    names = {m[1] or m[2]: m[3] for m in re.finditer(r"^\s{6}(?:'([\w.]+)'|(\w+)): \{(.*)\},$", block, re.M)}
    if len(names) < 10:
        raise SystemExit("tools/check_careful.py: the list in ui/careful is written otherwise now: tell the tool how")
    used: set[str] = set()
    seen: set[tuple[str, str]] = set()
    dialogs = 0
    for path in sorted((ROOT / "src").rglob("*.js")):
        rel = path.relative_to(ROOT).as_posix()
        if path == LIST or "/i18n/" in rel:
            continue
        text = path.read_text(encoding="utf-8")
        for m in re.finditer(r"careful: ('([^']*)'|\w+)|\bcareful'\)\.of\('([^']*)'", text):
            name = m[2] or m[3]
            if name:
                used.add(name)
                if name not in names:
                    wrong.append(f"{rel}: {name} is not in the list of ui/careful")
            elif rel != "src/ui/components/overlays.js":
                wrong.append(f"{rel}: careful takes the name of a question in ui/careful, not {m[1]}")
        for m in re.finditer(r"\b[dD]ialog\.(?:open|confirm)\(", text):
            dialogs += 1
            what = call(text, m.end() - 1)
            if "careful" in what:
                continue
            # What the dialog asks: its buttons and, of a confirmation, its text; not every text of a long body.
            asked = what if "confirm(" in m[0] else " ".join(re.findall(r"actions: .*", what, re.S)) + " " + " ".join(re.findall(r"\btitle: [^,]*", what)[:1])
            for key in sorted(set(re.findall(r"\bt\((?:\w+ \? )?'([\w.]+)'", asked))):
                if not SAYS.search(key):
                    continue
                seen.add((rel, key))
                if (rel, key) not in EXCEPT:
                    line = text.count("\n", 0, m.start()) + 1
                    wrong.append(f"{rel}:{line}: a dialog says {key} and is not in ui/careful: put it there, or in EXCEPT of this tool with the reason")
    wrong += [f"ui/careful: nothing asks {name}" for name in names if name not in used]
    wrong += [f"EXCEPT: {rel} says {key} in no dialog any more" for rel, key in EXCEPT if (rel, key) not in seen]
    test = TEST.read_text(encoding="utf-8") if TEST.exists() else ""
    wrong += [f"tests/careful.test.js does not open {name}" for name, how in names.items() if "at:" in how and not re.search(rf"^\s+'?{re.escape(name)}'?: ", test, re.M)]
    modules = {d for p in (ROOT / "src").rglob("*.js") if "/i18n/" not in p.as_posix() for d in re.findall(r"\bD\.define\('([^']+)'", p.read_text(encoding="utf-8"))}
    wrong += [f"ui/careful: {name} is said to be in {at[1]}, which is no module" for name, how in names.items() if (at := re.search(r"at: '([^']+)'", how)) and at[1] not in modules]
    print("\n".join(wrong + [f"check_careful: {len(names)} questions, {dialogs} dialogs read, " + (f"{len(wrong)} wrong" if wrong else "ok")]))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
