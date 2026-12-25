#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""List the Swedish and English texts where a count is followed by a plural with no singular form, as a report: it never fails.

"{n} rader" reads wrong for one. A text with the one count n takes a key of its own, `<key>.one`; a text with several counts, or a
count with another name, takes the inline form `{n} {n|rad|rader}` (ui/i18n). Found are the counts followed by a plural that the
dictionaries themselves inflect somewhere, so a word is known from its first inline form. Left out are texts of all of a kind
("Alla {n} rader"), limits (max, min, limit, most) and the keys shared with Dataregium (presets/shared-keys.txt), whose files know
no inline form. A count that is never one is left as it is, so the list is not meant to become empty.

Usage: python -I tools/check_counts.py [repository root]
"""
import re
import sys
from pathlib import Path

ENTRY = re.compile(r"(?m)^\s*'([\w.-]+)':\s*'((?:[^'\\]|\\.)*)'")
INLINE = re.compile(r"\{\w+\|([^{}|]+)\|([^{}|]+)\}")
COUNT = re.compile(r"(?<!\w )\{(\w+)\} |\b(\w+) \{(\w+)\} ")
VERBS = re.compile(r"were|are|have|do not|don.t")
LIMITS = {"max", "min", "limit", "most"}
ALL = {"alla", "all", "första", "first", "de", "the", "högst", "most", "minst", "least"}


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    shared = {line.strip() for line in (root / "presets/shared-keys.txt").read_text(encoding="utf-8").splitlines()}
    lines = []
    for lang in ("sv", "en"):
        entries = dict(ENTRY.findall((root / f"src/ui/i18n/{lang}.js").read_text(encoding="utf-8")))
        plurals = {many for text in entries.values() for one, many in INLINE.findall(text) if one != many and not VERBS.fullmatch(many)}
        for key, text in entries.items():
            if key in shared or key.endswith(".one"):
                continue
            for m in COUNT.finditer(text):
                name, before = m.group(1) or m.group(3), (m.group(2) or "").lower()
                if name in LIMITS or before in ALL or name == "n" and key + ".one" in entries:
                    continue
                words = re.match(r"[\w-]+(?: [\w-]+)?", text[m.end():])
                found = words and next((w for w in (words.group(0), words.group(0).split(" ")[0]) if w in plurals), None)
                if found:
                    lines.append(f"{lang} {key}: {{{name}}} {found}")
    print("\n".join(lines))
    print(f"counts: {len(lines)} followed by a plural with no singular form")
    return 0


if __name__ == "__main__":
    sys.exit(main())
