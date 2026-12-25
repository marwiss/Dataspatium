#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Fail when a text asked for by name is in neither dictionary: every key written out in a call of t(), D.t() or i18n.t() in src/
must be in both src/ui/i18n/sv.js and en.js, else the person reads the key itself.

A key put together from parts (t('a.' + b), t(`a.${b}`)) is read only as far as it is written: some key must begin so. Both keys of
a choice (t(x ? 'a' : 'b')) are read. A key that only a condition on i18n.has guards may be missing: such a call stands on a line
with has('<the key>'). The words that Lämna förslag gives the form on GitHub must be the form's own.

Usage: python -I tools/check_texts.py [repository root]
"""
import re
import sys
from pathlib import Path

KEY = re.compile(r"(?m)^\s*(?:'((?:[^'\\]|\\.)+)'|\"([^\"]+)\"|([A-Za-z_]\w*)):\s*['\"`]")
CALL = re.compile(r"(?<![\w$.])(?:(?:D|Dataspatium|i18n|base)\.)?t\(")
WORD = re.compile(r"'([^'\\\n]*)'|\"([^\"\\\n]*)\"|`([^`\\$]*)(`|\$\{)")


def keys(path: Path) -> set:
    return {next(x for x in m.groups() if x) for m in KEY.finditer(path.read_text(encoding="utf-8"))}


def first(text: str, i: int) -> str:
    """The first argument of the call whose parenthesis opens just before i."""
    start, depth, quote = i, 0, ""
    while i < len(text):
        c = text[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "'\"`":
            quote = c
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            if not depth:
                break
            depth -= 1
        elif c == "," and not depth:
            break
        i += 1
    return text[start:i]


def split(text: str, marks: tuple) -> list:
    """The text cut at the marks that stand outside quotes and brackets, the marks between the parts."""
    out, start, depth, quote, i = [], 0, 0, "", 0
    while i < len(text):
        c = text[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "'\"`":
            quote = c
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
        elif not depth:
            mark = next((m for m in marks if text.startswith(m, i)), "")
            if mark in ("?.", "??"):
                i += 1
            elif mark:
                out += [text[start:i], mark]
                i += len(mark) - 1
                start = i + 1
        i += 1
    return out + [text[start:]]


def asked(argument: str) -> list:
    """(key, whole) of each key the argument can be, as far as it is written out."""
    x = argument.strip()
    while x.startswith("(") and len(first(x, 1)) == len(x) - 2:
        x = x[1:-1].strip()
    parts = split(x, ("?.", "??", "?", ":"))
    if len(parts) > 1:
        # cond ? a : b, where a or b may be a choice again: what stands after a ? or a : and is not itself a condition.
        return [k for i in range(2, len(parts), 2) if i + 1 == len(parts) or parts[i + 1] == ":" for k in asked(parts[i])]
    parts = split(x, ("||",))
    if len(parts) > 1:
        return [k for part in parts[::2] for k in asked(part)]
    head = split(x, ("+",))
    m = WORD.match(head[0].strip())
    if not m or m.group(4) != "${" and m.end() != len(head[0].strip()):
        return []
    key = next(g for g in m.groups()[:3] if g is not None)
    return [(key, len(head) == 1 and m.group(4) != "${")] if key else []


def form(root: Path) -> list:
    """What Lämna förslag (src/ui/help/feedback.js) fills in that the form on GitHub does not know: it says nothing of a wrong name."""
    page = root / ".github/ISSUE_TEMPLATE/feedback.yml"
    if not page.exists():
        return []
    yml = page.read_text(encoding="utf-8")
    code = (root / "src/ui/help/feedback.js").read_text(encoding="utf-8")
    ids = set(re.findall(r"(?m)^\s+id: (\w+)\s*$", yml))
    choices = re.findall(r"(?m)^\s+- (.+?)\s*$", yml[yml.index("id: kind"):].split("validations:")[0])
    kinds = re.findall(r"'([^']+)'", re.search(r"KINDS = \{(.*?)\}", code).group(1))
    bad = [] if kinds == choices else [f"feedback.js KINDS {kinds} are not the choices of feedback.yml {choices}"]
    return bad + [f"feedback.yml has no field {x}" for x in ("kind", "version", "description") if x not in ids]


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    words = {lang: keys(root / f"src/ui/i18n/{lang}.js") for lang in ("sv", "en")}
    calls, bad = 0, form(root)
    for path in sorted((root / "src").rglob("*.js")):
        if "i18n" in path.parts and path.name != "i18n.js":
            continue
        text = path.read_text(encoding="utf-8")
        for m in CALL.finditer(text):
            line = text[text.rfind("\n", 0, m.start()) + 1: (text.find("\n", m.end()) + 1 or len(text) + 1) - 1]
            if line.lstrip().startswith(("*", "//", "/*")):
                continue
            for key, whole in asked(first(text, m.end())):
                calls += 1
                if whole and re.search(r"has\(\s*'" + re.escape(key) + "'", line):
                    continue
                lacks = [lang for lang, known in words.items() if not (key in known if whole else any(k.startswith(key) for k in known))]
                if lacks:
                    bad.append(f"{path.relative_to(root).as_posix()}:{text.count(chr(10), 0, m.start()) + 1}  {key}{'' if whole else '…'}  not in {' or '.join(x + '.js' for x in lacks)}")
    sys.stdout.reconfigure(encoding="utf-8")
    print("\n".join(bad + [f"check_texts: {calls} keys written in calls of t(), " + (f"{len(bad)} missing" if bad else "ok")]))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
