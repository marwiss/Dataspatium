#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Check that every icon the app names is one it has: in vendor/lucide/icons.bundle.js, or a glyph of its own in ui/icons.

An icon the bundle lacks draws nothing, and only a line in the console says so. Read are the literals after `icon:` and
`iconOpen:`, in `icon(...)`, in the name of a dm-icon, in an icon attribute of markup, and the values of a constant named
...ICON or ...ICONS, and what is handed by position to a function of the file's own whose parameter becomes an icon. A name built
out of parts, or handed to another file's function by position, is not seen. Exit code 0 when none is missing.

Usage: python -I tools/check_icons.py [repository root]
"""
import re
import sys
from pathlib import Path

COMMENT = re.compile(r"(?m)(?:^|(?<=[\s;,{(]))//[^\n]*|/\*.*?\*/", re.S)
START = re.compile(r"(?<![\w$.'-])(?:'icon'|icon|iconOpen)\s*:\s*|(?<![\w$'-])(?<!function )icon\(|(?<=['\"]dm-icon['\"], \{ )name:\s*"
                   r"|(?<![\w$.])\w*ICONS?\s*=(?!=)\s*(?:/\*\*.*?\*/\s*)?", re.S)
OWN_HELPER = re.compile(r"(?:const|let)\s+icon\s*=\s*(?:async\s*)?\(|function\s+icon\(")
MARKUP = re.compile(r"<dm-icon[^>]*?\sname=\"([a-z0-9-]+)\"|<dm-[a-z-]+[^>]*?\sicon=\"([a-z0-9-]+)\"")
# A function of the file's own: `const name = (…) =>`, `const name = function (…)` and `function name(…)`.
FUNCTION = re.compile(r"(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:function\s*)?(\()|function\s+(\w+)(\()")
NAME = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*\Z")


def literals(text: str, i: int, table: bool):
    """The string literals an icon expression at i can give, with their places: to the comma or closing bracket that ends it."""
    depth = 0
    while i < len(text):
        c = text[i]
        if c in "'\"`":
            j = i + 1
            while j < len(text) and text[j] != c:
                j += 2 if text[j] == "\\" else 1
            before, after = text[max(0, i - 4):i].rstrip(), text[j + 1:j + 5].lstrip()
            compared = before.endswith("==") or after.startswith(("==", "!="))
            if not compared and (depth == 0 or table and before.endswith((":", "?", "||"))) and not (table and after.startswith(":") and before.endswith(("{", ","))):
                yield i, text[i + 1:j]
            i = j
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth < 0:
                return
        elif depth == 0 and c in ",;":
            return
        i += 1


def parts(text: str, i: int):
    """The places where the arguments (or parameters) after the opening bracket at i begin, and where the closing bracket is."""
    depth, begins = 0, [i + 1]
    while i < len(text):
        c = text[i]
        if c in "'\"`":
            i += 1
            while i < len(text) and text[i] != c:
                i += 2 if text[i] == "\\" else 1
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth == 0:
                return begins, i
        elif c == "," and depth == 1:
            begins.append(i + 1)
        i += 1
    return begins, len(text)


def body(text: str, i: int) -> str:
    """What a function does, from the end of its parameters: to its closing brace, or for an arrow's expression to the end of it."""
    m = re.compile(r"\s*(?:=>\s*)?").match(text, i)
    i = start = m.end() if m else i
    if i < len(text) and text[i] == "{":
        return text[start:parts(text, i)[1]]
    depth = 0
    while i < len(text) and not (depth == 0 and text[i] in ",;)"):
        depth += (text[i] in "([{") - (text[i] in ")]}")
        i += 1
    return text[start:i]


def helpers(text: str):
    """The file's own functions that take an icon by position: (name, which argument, where it is defined)."""
    for m in FUNCTION.finditer(text):
        begins, end = parts(text, m.start(2) if m[2] else m.start(4))
        inside = body(text, end + 1)
        for n, at in enumerate(begins):
            p = re.match(r"\s*(\w+)", text[at:end])
            if p and re.search(r"(?<![\w$.'-])(?:icon|iconOpen)\s*:\s*" + p[1] + r"\b(?!\s*(?:[.(\[?]|[=!]=))|(?<![\w$'-])icon\(" + p[1] + r"\b(?!\s*(?:[.(\[?]|[=!]=))|['\"]dm-icon['\"], \{ name:\s*" + p[1] + r"\b(?!\s*(?:[.(\[?]|[=!]=))"
                               + (r"|[{,]\s*icon\s*[,}]" if p[1] == "icon" else ""), inside):
                yield m[1] or m[3], n, m.start()


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    have = set(re.findall(r'register\("lucide/icons/([a-z0-9-]+)\.svg"', (root / "vendor/lucide/icons.bundle.js").read_text(encoding="utf-8")))
    own = re.search(r"const OWN = \{(.*?)\n    \};", (root / "src/ui/design/icons.js").read_text(encoding="utf-8"), re.S)
    have |= set(re.findall(r"(?m)^\s*'?([a-z0-9-]+)'?:\s*'<svg", own.group(1) if own else ""))
    missing, used = [], set()
    for path in sorted(root.glob("src/**/*.js")):
        if "/i18n/" in path.as_posix() or path.name.endswith((".json.js", ".R.js", ".py.js")):
            continue
        raw = path.read_text(encoding="utf-8")
        text = COMMENT.sub(lambda m: re.sub(r"[^\n]", " ", m.group()), raw)
        helper = OWN_HELPER.search(text)
        found = [(m.start(), m[1] or m[2]) for m in MARKUP.finditer(text)]
        for m in START.finditer(text):
            if m.group().startswith("icon(") and helper:
                continue
            found += literals(text, m.end(), bool(re.match(r"\w*ICONS?\s*=", m.group())))
        for fn, n, _at in set(helpers(text)):
            for m in re.finditer(r"(?<![\w$.'-])" + fn + r"\(", text):
                if text[:m.start()].rstrip().endswith("function"):
                    continue
                begins, _end = parts(text, m.end() - 1)
                if n < len(begins):
                    found += literals(text, begins[n], False)
        for at, name in found:
            if NAME.match(name):
                used.add(name)
                if name not in have:
                    missing.append(f"{path.relative_to(root).as_posix()}:{text.count(chr(10), 0, at) + 1}: {name}")
    for line in sorted(set(missing)):
        print(line)
    print(f"icons: {len(used)} named, {len(have)} in the app, {len(set(missing))} missing")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
