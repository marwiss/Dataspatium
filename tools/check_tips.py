#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Refuse a button in src/ui without a tip (P-1039), and list those there are with their Swedish labels.

A tip says what the label does not: where the result goes, what is kept or lost, what is asked next; repeating the label helps no
one. The common ones (tip.cancel.form, tip.copy, tip.goto.import ...) are shared. An icon-only button shows its label as its tip
(ui/basic) and is counted apart. A tip that comes from elsewhere (title: a.title) counts as one. Read are the calls `.button({ ... })` with their options in
place; options spread in from elsewhere are not seen and count as having a tip.

Exit code 0 when every button has a tip, 1 when one has none.

Usage: python -I tools/check_tips.py [repository root]
"""
import re
import sys
from pathlib import Path

CALL = re.compile(r"\.button\(\{")
TEXT = re.compile(r"(?m)^\s*'([\w.-]+)':\s*'((?:[^'\\]|\\.)*)'")


def options(text: str, i: int) -> str:
    """The object literal's text from just after its opening brace at i to its closing one."""
    start, depth, quote = i, 1, ""
    while depth and i < len(text):
        c = text[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "'\"`":
            quote = c
        elif c in "{}":
            depth += 1 if c == "{" else -1
        i += 1
    return text[start:i]


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    words = dict(TEXT.findall((root / "src/ui/i18n/sv.js").read_text(encoding="utf-8")))
    total = tipped = icons = 0
    lines = []
    for path in sorted((root / "src/ui").rglob("*.js")):
        text = path.read_text(encoding="utf-8")
        for m in CALL.finditer(text):
            opts = options(text, m.end())
            total += 1
            if re.search(r"\btitle\b|\btip\b|\.\.\.", opts):
                tipped += 1
            elif re.search(r"'icon-only': (?:true|'')", opts):
                icons += 1
            else:
                keys = re.findall(r"\bt\('([\w.-]+)'", re.split(r"\bonClick\b", opts)[0])
                label = " / ".join(words.get(k, k) for k in keys[:2]) or "(label from a variable)"
                lines.append(f"{path.relative_to(root).as_posix()}:{text.count(chr(10), 0, m.start()) + 1}  {label}")
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n".join(lines))
    print(f"tips: {total} buttons, {tipped} with a tip, {icons} icon-only with their label as the tip, {len(lines)} without")
    return 1 if lines else 0


if __name__ == "__main__":
    sys.exit(main())
