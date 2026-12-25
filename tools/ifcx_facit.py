#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write tests/fixtures/ifcx-facit.js: small sets of IFCX files, and what IFC-DB (ifc_db/ifcx.py) composes of each.

The files are written here, for the app's tests; none is anyone else's. IFC-DB is only imported, never changed. Run it with the Python of
IFC-DB's own environment, and with no byte code written there:

    PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=../IFC-DB ../IFC-DB/.venv/Scripts/python.exe tools/ifcx_facit.py <commit of IFC-DB>
"""
import json
import sys
from pathlib import Path

from ifc_db import ifcx

HEAD = '"header": {"id": "%s", "ifcxVersion": "ifcx_alpha"}'


def layer(name: str, data: str, imports: str = "[]", schemas: str = "{}") -> tuple[str, str]:
    return f"{name}.ifcx", "{" + HEAD % name + f', "imports": {imports}, "schemas": {schemas}, "data": [{data}]}}'


# The files as text, since how a number is written matters (1 or 1.0).
CASES = {
    "a later value wins, and the layers disagree": [
        layer("a", '{"path": "w", "attributes": {"fire": "EI30", "bsi::ifc::class": {"code": "IfcWall"}}}'),
        layer("b", '{"path": "w", "attributes": {"fire": "EI60"}}'),
        layer("c", '{"path": "w", "attributes": {"fire": "EI60"}}'),
    ],
    "null takes away an attribute, a child and what is inherited": [
        layer("a", '{"path": "w", "children": {"Body": "b", "Hole": "h"}, "inherits": {"type": "t"}, "attributes": {"x": 1, "y": 2}}, {"path": "b"}, {"path": "t"}'),
        layer("b", '{"path": "w", "children": {"Hole": null}, "inherits": {"type": null}, "attributes": {"x": null, "never": null}}'),
    ],
    "a value taken away and said again": [
        layer("a", '{"path": "w", "attributes": {"x": 1}}'),
        layer("b", '{"path": "w", "attributes": {"x": null}}'),
        layer("c", '{"path": "w", "attributes": {"x": 3}}'),
    ],
    "null inside an attribute is a value": [
        layer("a", '{"path": "w", "attributes": {"set": {"in": 1, "out": null}, "list": [1, null]}}'),
        layer("b", '{"path": "w", "attributes": {"set": {"in": null}}}'),
    ],
    "the same path several times in one file": [
        layer("a", '{"path": "w", "attributes": {"x": 1}}, {"path": "w", "children": {"Body": "b"}}, {"path": "w", "attributes": {"x": 2, "y": 1}}, {"path": "w", "attributes": {"y": null}}'),
    ],
    "a file comes after those it imports, by id, by file name and by the end of an address": [
        layer("top", '{"path": "w", "attributes": {"x": "top"}}', '[{"uri": "https://example.org/v1/middle.ifcx"}]'),
        layer("middle", '{"path": "w", "attributes": {"x": "middle"}}', '[{"uri": "base"}]'),
        layer("base", '{"path": "w", "attributes": {"x": "base"}}'),
    ],
    "an import that is not there is told of once": [
        layer("a", '{"path": "w"}', '[{"uri": "https://example.org/schema@v1.ifcx"}, {"uri": "gone", "integrity": "x"}]'),
        layer("b", '{"path": "w"}', '[{"uri": "https://example.org/schema@v1.ifcx"}, {"uri": "gone"}, {"uri": "a"}]'),
    ],
    "files that import each other": [
        layer("a", '{"path": "w"}', '[{"uri": "b"}]'),
        layer("b", '{"path": "w"}', '[{"uri": "a"}]'),
    ],
    "1 and 1.0 are not the same, 1.50 and 1.5 are": [
        layer("a", '{"path": "w", "attributes": {"whole": 1, "same": 1, "half": 1.5, "deep": {"n": [1, 2.0]}, "power": 1e3, "deepsame": {"n": [1, 2.0]}}}'),
        layer("b", '{"path": "w", "attributes": {"whole": 1.0, "same": 1, "half": 1.50, "deep": {"n": [1.0, 2.0]}, "power": 1000.0, "deepsame": {"n": [1, 2.00]}}}'),
    ],
    "long integers and signed zeros": [
        layer("a", '{"path": "w", "attributes": {"long": 9007199254740993, "zero": 0.0, "whole": 0, "text": "1"}}'),
        layer("b", '{"path": "w", "attributes": {"long": 9007199254740992, "zero": -0.0, "whole": -0, "text": 1}}'),
    ],
    "the order of the members does not matter, that of a list does": [
        layer("a", '{"path": "w", "attributes": {"o": {"a": 1, "b": 2}, "l": [1, 2]}}'),
        layer("b", '{"path": "w", "attributes": {"o": {"b": 2, "a": 1}, "l": [2, 1]}}'),
    ],
    "schemas said otherwise": [
        layer("a", '{"path": "w"}', schemas='{"s": {"value": 1}, "t": {"value": 1}}'),
        layer("b", '{"path": "w"}', schemas='{"s": {"value": 2}, "t": {"value": 1}}'),
    ],
    "references, nested ones and ones that lead nowhere": [
        layer("a", '{"path": "w", "attributes": {"to": {"ref": "d"}, "many": [{"ref": "d"}, {"in": {"ref": "w"}}], "gone": {"ref": "nowhere"}, "more": {"ref": "d", "x": 1}}}, {"path": "d"}'),
    ],
    "nodes that are only named, and classes that are no labels": [
        layer("a", '{"path": "w", "children": {"Body": "b", "Å": "ö"}, "inherits": {"type": "t"}, "attributes": {"bsi::ifc::class": {"code": "Vägg 1"}}}, {"path": "v", "attributes": {"bsi::ifc::class": "IfcWall"}}'),
    ],
    "names that are special in a program": [
        layer("a", '{"path": "__proto__", "attributes": {"__proto__": {"x": 1}, "constructor": 1, "10": "b", "9": "a"}}, {"path": "constructor", "children": {"toString": "__proto__"}}'),
        layer("b", '{"path": "__proto__", "attributes": {"__proto__": {"x": 2}}}'),
    ],
    "a file without a list of data": [("a.ifcx", '{"header": {}}')],
    "children that are no paths": [layer("a", '{"path": "w", "children": {"Body": 1}}')],
    "nested too deep": [layer("a", '{"path": "w", "attributes": {"x": ' + "[" * 30 + "]" * 30 + "}}")],
    "nested as deep as is read": [layer("a", '{"path": "w", "attributes": {"x": ' + "[" * 28 + "]" * 28 + "}}")],
}


def expected(files: list[tuple[str, str]]) -> dict:
    try:
        composed = ifcx.compose([(name, ifcx.read_layer(text.encode())) for name, text in files])
    except ifcx.IfcxError as exc:
        return {"error": str(exc)}
    records = list(ifcx.records(composed))
    nodes = [r for r in records if r["t"] == "n"]
    return {
        "layers": composed.layers,
        "warnings": composed.warnings,
        "conflicts": [[c["path"], c["part"], c["name"], c["layer"]] for c in composed.conflicts],
        "nodes": [[n["path"], (n["labels"] or [None])[0], None if n["props"].get("#stub") else json.dumps(composed.objects[n["path"]]["attributes"], ensure_ascii=False)] for n in nodes],
        "edges": [[r["a"], r["type"], r["name"], r["b"]] for r in records if r["t"] == "e"],
    }


def main() -> None:
    commit = sys.argv[1]
    cases = [{"name": name, "files": [{"name": n, "text": t} for n, t in files], "expect": expected(files)} for name, files in CASES.items()]
    body = ",\n".join("    " + json.dumps(case, ensure_ascii=False) for case in cases)
    text = f"""// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
// Generated by tools/ifcx_facit.py with IFC-DB's ifc_db/ifcx.py, commit {commit}. Do not edit; change the cases there and run it.
/**
 * Small sets of IFCX files and what IFC-DB composes of each (P-800): the layers in their order, the warnings, where they disagree,
 * the nodes with their class and attributes (as JSON text; null for one that is only named) and the edges, or the error.
 */
(function () {{
  'use strict';
  globalThis.Dataspatium.define('tests/fixtures/ifcx-facit', [], () => [
{body},
  ]);
}})();
"""
    Path(__file__).resolve().parent.parent.joinpath("tests/fixtures/ifcx-facit.js").write_text(text, encoding="utf-8", newline="\n")
    print(len(cases), "cases")


if __name__ == "__main__":
    main()
