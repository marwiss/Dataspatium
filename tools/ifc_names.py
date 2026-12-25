#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write the names of IFC's classes in src/data/ifc-names.js from the schema tables the app carries (vendor/ifc-lite-validate: IFC2X3, IFC4
and IFC 4.3). Run it when those tables are upgraded; --check only says whether the names are those of the tables.

    python -I tools/ifc_names.py [--check]
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TABLES = ROOT / "vendor/ifc-lite-validate/validate.js.js"
OUT = ROOT / "src/data/ifc-names.js"
RELEASES = ("ifc2x3", "ifc4", "ifc4x3")


def names() -> list[str]:
    text = TABLES.read_text(encoding="utf-8")
    text = json.loads(text[text.index('"text",') + 7:text.rindex(")")])
    found: dict[str, str] = {}
    for release in RELEASES:
        at = text.index(f'__defs["node_modules/@ifc-lite/validate/dist/generated/{release}/schema.js"]')
        part = text[at:text.find("\n__defs[", at + 1)]
        own = re.findall(r'"name": "Ifc(\w+)",\s*"abstract"', part)
        if len(own) < 600:
            sys.exit(f"ifc_names: only {len(own)} classes found in {release}")
        for name in own:
            if found.setdefault(name.upper(), name) != name:
                sys.exit(f"ifc_names: Ifc{name} is written in two ways")
    return sorted(found.values())


def lines(all_names: list[str]) -> str:
    out, row = [], ""
    for name in all_names:
        if len(row) + len(name) > 120:
            out.append(row)
            row = ""
        row += name + " "
    out.append(row.rstrip())
    return "    var NAMES = " + "\n      + ".join(f"'{x}'" for x in out) + ";\n"


text = OUT.read_text(encoding="utf-8")
now = re.sub(r"(// <names>\n).*?( *// </names>)", lambda m: m[1] + lines(names()) + m[2], text, flags=re.S)
if "--check" in sys.argv:
    print("ifc_names: ok" if now == text else "ifc_names: the names are not those of the tables; run python -I tools/ifc_names.py")
    sys.exit(now != text)
OUT.write_text(now, encoding="utf-8", newline="\n")
print("ifc_names: written")
