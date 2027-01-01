#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Check that every note the pinned core can give has words of the app's own in src/ai/core-words.js (NOTES), in Swedish and English.

The core (python/ifc-model-ops/ifc_model_ops.py) writes its notes in English, as texts with Python's %s, %r, %d and %g. They are read
out of its syntax tree, not run: what is appended to its notes, given to note_once or put in a plan's note, a text that has two
endings as two notes. Each is filled with sample values and must match a pattern of NOTES, the first in order being its own when its
text stands there as `of`. A text of NOTES that the core no longer writes is an error too, and so is a note whose text this cannot
read, unless READ or FORMS below names it. After a new core (tools/take_core.py) this says which notes need words.

Usage: python -I tools/check_core_notes.py [repository root]
"""
import ast
import re
import sys
from pathlib import Path

ENTRY = re.compile(r"(?m)^ {6}\{ (?:re: /(?P<re>(?:[^/\\\n]|\\.)+)/s?|of: '(?P<of>(?:[^'\\]|\\.)*)'), key: '(?P<key>[\w.-]+)', names: \[(?P<names>[^\]]*)\] \},")
SLOT = re.compile(r"%%|%(?:\.\d+)?[a-z]")
# What may be added at the end of a note, the second of two %s in a row (ADDED in core-words.js).
ADDED = r"; .*|: .*|, where it stands| and moved \S+ m.*| and is contained in .*"
REST = ("%s #%d %r: %s; volume %.6g m³ before and %.6g after%s",)
# Notes put together elsewhere: the texts they can be, or none where their parts are read on their own lines.
READ = {"plan['note']": (), "text": (), "notes": (), "str(exc)": (), "note": (), "[]": (), "([], [])": (), "None": (), "got": (), "list(self.notes)": (),
        "'; '.join(notes) or None": (), "saved['notes']": (), "(saved['changed'], saved['notes'], saved['refs'], saved['n_created'])": (), "self.edit_refusal(e, kind, ['pitch'])": ()}
# What a form is told about an element before anything is changed, never a note of a report.
FORMS = ("edit_element changes only the name of a",)
# Where the core's text has a word the pattern knows by itself: the start of the text, and the values that fill it.
FILL = {"the project's origin is now where": ("1.0", "2.0", "3.0", "4", "", "the map conversion took it up and is now"),
        "type %s %s, so its shape says where it stands": ("Aa1", "gives no lining depth (IfcDoorLiningProperties or IfcWindowLiningProperties)", "flush with the wall's face"),
        "type %r is drawn by %s now, and": ("'Bb 2'", "2 solids", "its 3 elements with it"), "type %r is drawn by %s now": ("'Bb 2'", "1 solid", "", ""),
        "%s of type %r with a form of their own": ("2 elements", "'Bb 2'"), "type %r has %s beside its body": ("'Bb 2'", "Plan", "is"),
        "the material of type %s does not say what %s": ("Aa1", "its leaf 1 and glass are of", "those parts have")}
# A text another one covers, its last part left out.
COVERED = {"%s left %s": "%s left %s%s"}


def texts(node, names):
    """The texts an expression can be, %-forms unfilled; None when it is no text that stands in the code."""
    if isinstance(node, ast.Constant):
        return [node.value] if isinstance(node.value, str) else [] if node.value is None else None
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mod):
        return texts(node.left, names)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        left, right = texts(node.left, names), texts(node.right, names)
        return None if left is None or right is None else [a + b for a in left for b in right]
    if isinstance(node, ast.IfExp):
        body, other = texts(node.body, names), texts(node.orelse, names)
        return None if body is None or other is None else body + other
    if isinstance(node, ast.Name):
        return names.get(node.id)
    return None


def notes_of(tree):
    """[(line, text)] of the notes, and [(line, source)] of those whose text cannot be read."""
    found, unread = [], []
    for fn in [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]:
        names, given = {}, []
        for n in ast.walk(fn):
            if isinstance(n, ast.Assign) and len(n.targets) == 1:
                target = ast.unparse(n.targets[0])
                if isinstance(n.targets[0], ast.Name) and texts(n.value, {}):
                    names.setdefault(target, []).extend(texts(n.value, {}))
                if target.endswith("['note']") or target == "note":
                    given.append((n.lineno, n.value))
            elif isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.args:
                if n.func.attr == "note_once" or n.func.attr in ("append", "extend") and re.search(r"\bnotes$", ast.unparse(n.func.value)):
                    given.append((n.lineno, n.args[0]))
        for line, value in given:
            got = texts(value, names)
            if got is None:
                source = ast.unparse(value)
                got = REST if source.startswith("'; '.join(['%s #%d %r: %s'") else READ.get(source)
            if got is None:
                unread.append((line, ast.unparse(value)[:160]))
            found += [(line, text) for text in got or () if not text.startswith(FORMS)]
    return sorted(set(found)), sorted(set(unread))


def filled(text):
    """A note as the core could write it: a word for each %s, none for one that ends a word (a plural's s) or follows such a one."""
    given = next((list(v) for k, v in FILL.items() if text.startswith(k)), [])
    out, at, bare = "", 0, True
    for m in SLOT.finditer(text):
        between = text[at:m.start()]
        out += between
        kind = m.group()[-1]
        ends = kind == "s" and (bool(re.search(r"[\w)\]]$", between)) or not between and out != "")
        out += "%" if kind == "%" else given.pop(0) if given else "" if ends else {"s": "Aa1", "r": "'Bb 2'", "d": "3"}.get(kind, "4.5")
        at = m.end()
    return out + text[at:]


def pattern_of(text):
    """The pattern core-words.js makes of a text (patternOf)."""
    out, at = "", 0
    for m in re.finditer("%s%s|" + SLOT.pattern, text):
        out += re.escape(text[at:m.start()])
        out += "(.*?)(" + ADDED + "|)" if m.group() == "%s%s" else {"%": "%", "s": "(.*?)", "r": "(?:['\"](.*?)['\"]|None)", "d": r"(-?\d+)"}.get(m.group()[-1], r"([-+\d.e]+)")
        at = m.end()
    return re.compile(out + re.escape(text[at:]) + r"\Z", re.S)


def unquoted(text):
    return re.sub(r"\\(.)", r"\1", text)


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    found, unread = notes_of(ast.parse((root / "python/ifc-model-ops/ifc_model_ops.py").read_text(encoding="utf-8")))
    code = (root / "src/ai/core-words.js").read_text(encoding="utf-8")
    known = [{"re": re.compile(m["re"], re.S) if m["re"] else pattern_of(unquoted(m["of"])), "of": unquoted(m["of"]) if m["of"] else None, "key": m["key"], "names": len(re.findall(r"'", m["names"])) // 2}
             for m in ENTRY.finditer(code[code.index("const NOTES = ["):])]
    known = [p for p in known if p["key"].startswith("core.note.")]
    errors = ["ifc_model_ops.py:%d: a note whose text cannot be read: %s" % row for row in unread]
    own = {p["of"] for p in known if p["of"]}
    for line, text in found:
        sample = filled(text)
        hit = next((p for p in known if p["re"].search(sample)), None)
        if hit is None or (text in own or hit["of"]) and hit["of"] != COVERED.get(text, text):
            errors.append("ifc_model_ops.py:%d: %s: %s" % (line, "no words in core-words.js" if hit is None else "taken for " + hit["key"], text))
    for text in sorted(own - {text for _, text in found}):
        errors.append("core-words.js: the core does not write this note: " + text)
    for p in known:
        if p["re"].groups < p["names"]:
            errors.append("core-words.js: %s names %d values and its pattern has %d" % (p["key"], p["names"], p["re"].groups))
    for lang in ("sv", "en"):
        words = dict(re.findall(r"(?m)^\s*'(core\.(?:note|part)\.[\w.-]+)':\s*'((?:[^'\\]|\\.)*)'", (root / f"src/ui/i18n/{lang}.js").read_text(encoding="utf-8")))
        errors += ["%s.js: no text for %s" % (lang, key) for key in sorted({p["key"] for p in known} | set(re.findall(r"'(core\.part\.[\w.-]+)'", code))) if key not in words]
    print("\n".join(errors) if errors else "Every one of the core's %d notes has words." % len(found))
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
