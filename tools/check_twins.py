#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Check that no scope of a script declares two functions with the same name.

JavaScript takes the last one without a word: every call in the scope then runs it, also those written for the first (P-1092 lost
all drawing sheets that way). Read are src/, tests/, m/ and the root's scripts, with the tokens of check_push.py. A scope is what
one pair of braces holds; the same name in two scopes is no fault, nor is a function that is a value (= function name() {}), a
method, or a const, which a browser refuses to see declared twice. Exit code 0 when there are none.

Usage: python -I tools/check_twins.py [repository root]
"""
import importlib.util
import re
import sys
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("check_push", Path(__file__).resolve().parent / "check_push.py")
PUSH = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PUSH)
NAMED = re.compile(r"\bfunction\b[\s*]*([\w$]+)")


def tokens(text: str):
    """The script's tokens as (kind, text, position), without spaces and comments; ${ opens a brace and } closes it."""
    pos, stack, kind, last = 0, [], "none", ""
    while pos < len(text):
        c = text[pos]
        value = kind == "value" or kind == "word" and last not in PUSH.BEFORE_VALUE
        found = None
        if c == "`" or c == "}" and stack and stack[-1] == "${":
            if c == "}":
                stack.pop()
                yield "punct", "}", pos
            m = PUSH.TEMPLATE.match(text, pos + 1)
            if not m:
                return
            if m.group(1) == "${":
                stack.append("${")
                yield "punct", "${", pos
                kind, last = "op", "${"
            else:
                kind, last = "value", "`"
                yield "value", "`", pos
            pos = m.end()
            continue
        if c == "/" and text[pos + 1:pos + 2] not in ("/", "*") and not value:
            found = PUSH.REGEX.match(text, pos)
        m = found or PUSH.TOKEN.match(text, pos)
        what, token = ("value", "/") if found else (m.lastgroup, m.group())
        start, pos = pos, m.end()
        if what in ("space", "comment"):
            continue
        if what == "punct" and token == "(":
            stack.append("(head" if kind == "word" and last in ("if", "while", "for", "with") else "(")
        elif what == "punct" and token in "[{":
            stack.append(token)
        head = what == "punct" and token in ")]}" and bool(stack) and stack.pop() == "(head"
        if what in ("string", "number", "value"):
            kind = "value"
        elif what == "word":
            kind = "value" if last in (".", "?.") and kind == "op" else "word"
        elif what == "punct":
            kind = "value" if token in ")]" and not head else "op"
        elif not value:
            kind = "op"
        last = token
        yield what, token, start


def twins(text: str) -> list[tuple[int, str, int]]:
    """The functions declared again in their scope: (line, name, line of the one before)."""
    names = NAMED.findall(text)
    if len(names) == len(set(names)):
        return []
    line = lambda at: text.count("\n", 0, at) + 1
    out, scopes = [], [{}]
    # The two tokens before the present one, and whether a declaration's name comes next.
    before, async_before, waiting = ("none", "", 0), None, False
    for what, token, at in tokens(text):
        if waiting and what == "word":
            if token in scopes[-1]:
                out.append((line(at), token, line(scopes[-1][token])))
            scopes[-1][token] = at
        waiting = waiting and token == "*"
        if what == "word" and token == "function":
            kind, word, place = async_before if before[1] == "async" and async_before else before
            # A statement begins after these, or on a new line after a value (no semicolon written).
            waiting = kind == "none" or word in (";", "{", "}", ")") or kind in ("string", "number", "value") and "\n" in text[place:at]
        if token in ("{", "${"):
            scopes.append({})
        elif token == "}" and len(scopes) > 1:
            scopes.pop()
        async_before, before = before, (what, token, at)
    return out


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    count = faults = 0
    for path in sorted([*root.glob("*.js"), *(p for d in ("src", "tests", "m") for p in (root / d).rglob("*.js"))]):
        name = path.relative_to(root).as_posix()
        if not PUSH.SCRIPT.search(name) or PUSH.WRAPPER.search(name):
            continue
        count += 1
        for line, twin, first in twins(path.read_text(encoding="utf-8")):
            faults += 1
            print(f"{name}:{line}: function {twin} is declared again in the scope (first at line {first}); only the last one is used")
    print(f"{count} scripts read, {faults} functions declared twice")
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
