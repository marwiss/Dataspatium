#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Find a button that signs in on a server without ui/sign-in (P-1388), so that its window opens after something was awaited and Firefox
blocks it.

1. Nothing under src/ui signs in (`.login(`) or opens the window (`openLoginWindow(`) itself but ui/sign-in and the files in OWN, which
   have the source at hand and open the window before anything is awaited.
2. A function that signs in (`ensure` of ui/sign-in, or a call of one in the same file that does) is not called from a button's or a
   list's handler but through `onPress` or `press`, or a wrapper of a file's own that is made of them.
3. A file that signs in for other files' buttons is in FOR, with the file that has the button, which must use `onPress` or `press`.

The functions are found by the code's indentation, so the check reads one file at a time and needs nothing installed.
Usage: python -I tools/check_signin.py [repository root]
"""
import re
import sys
from pathlib import Path

HELPER = "src/ui/sign-in.js"
#: Files that open the window themselves, with the source at hand in the press.
OWN = {
    "src/ui/api/opencde-view.js", "src/ui/datasets/server-place.js", "src/ui/bearbeta/model-issues.js",
    "src/ui/share/cde-send.js", "src/ui/kinds/photo-place.js", "src/ui/api/admin-panel.js",
    "src/ui/settings/relay-part.js",
}
#: Files whose sign-in belongs to a button of another file.
FOR = {
    "src/ui/kinds/permit-decision.js": "src/ui/kinds/permit-review-card.js",
    "src/ui/share/change-proposal.js": "src/ui/bearbeta/ai-panel.js",
}
ENSURE = re.compile(r"\b(?:signIn|signing)\.ensure\(|ui/sign-in'\)\.ensure\(")
PRESS = re.compile(r"\b(?:signIn|signing)\.(?:onPress|press)\(|ui/sign-in'\)\.(?:onPress|press)\(")
STARTS = re.compile(r"^(\s*)(?:const|let|async function|function)\s+(\w+)\s*(?:=\s*(?:async\s*)?(?:\([^=]*\)|\w+)\s*=>|=\s*\(|\()")
HANDLER = re.compile(r"\bonClick:\s*(?:async\s*)?(?:\([^)]*\)\s*=>\s*(?:\{\s*)?(?:void\s+|await\s+)?)?(\w+)\b(?!\.)")


def functions(lines):
    """{name: its text} of the functions of a file, each to the first line that ends its block at its own indentation."""
    out = {}
    for i, line in enumerate(lines):
        m = STARTS.match(line)
        if not m:
            continue
        end = i
        if not line.rstrip().endswith(";") and not re.search(r"\}\s*$", line):
            while end + 1 < len(lines):
                end += 1
                if re.match(re.escape(m[1]) + r"[\]})]", lines[end]):
                    break
        out[m[2]] = out.get(m[2], "") + "\n".join(lines[i:end + 1])
    return out


def find(path, text):
    """What is wrong in one file, as lines to read."""
    faults = []
    lines = text.replace("\r\n", "\n").split("\n")
    if path != HELPER and path not in OWN:
        faults += [f"{path}:{i}: signs in on its own; use ui/sign-in" for i, x in enumerate(lines, 1)
                   if re.search(r"\.login\(|openLoginWindow\(", x) and not x.lstrip().startswith(("*", "//", "/*"))]
    if path == HELPER or not ENSURE.search(text):
        return faults
    if not PRESS.search(text) and path not in FOR:
        faults.append(f"{path}: signs in, and no button of it uses onPress; use it, or name the file with the button in FOR")
    made = functions(lines)
    signs = {n for n, body in made.items() if ENSURE.search(body) and not PRESS.search(body)}
    # A function that holds others is the component: it signs in only by what it calls itself.
    signs = {n for n in signs if not any(o != n and o in signs and made[o] in made[n] and not ENSURE.search(made[n].replace(made[o], "")) for o in made)}
    grew = True
    while grew:
        grew = False
        for n, body in made.items():
            if n in signs or PRESS.search(body) or len(body) > 6000:
                continue
            if any(re.search(r"(?<![\w.])" + s + r"\(", body) for s in signs):
                signs.add(n)
                grew = True
    for i, line in enumerate(lines, 1):
        for m in HANDLER.finditer(line):
            if m[1] in signs:
                faults.append(f"{path}:{i}: the button's {m[1]} signs in after something is awaited; use signIn.onPress")
    return faults


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    faults = []
    for p in sorted((root / "src/ui").rglob("*.js")):
        faults += find(p.relative_to(root).as_posix(), p.read_text(encoding="utf-8"))
    for f, button in FOR.items():
        if not PRESS.search((root / button).read_text(encoding="utf-8")):
            faults.append(f"{button}: has the button for {f} and does not use onPress")
    # The check itself: a button as they were before is found.
    old = "    const load = () => step(async () => {\n      await signIn.ensure(id);\n    });\n    ui.button({ onClick: load });\n    ui.button({ onClick: signIn.onPress(id, load) });\n"
    if len(find("src/ui/x.js", old)) != 1 or len(find("src/ui/x.js", "await opencde.login(c);")) != 1:
        faults.append("tools/check_signin.py: does not find what it is made to find")
    print("\n".join(faults))
    print("check_signin: " + (f"{len(faults)} wrong" if faults else "ok"))
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
