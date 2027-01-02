#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Embed Dataspatium's own files that are not modules of the page (R and Python helpers, IfcMerge's script for its worker, example
data, the handbook) as asset wrappers.

Pages opened via file:// cannot fetch() local files, so text files the app needs at runtime are
wrapped as JavaScript next to the original and declared in presets/local-assets.js. The user
documentation is bundled per language as presets/help/<lang>.js for the help panel (ui/help); the
asset names are docs/<lang>/<name>.md for every language, Swedish included. Swedish and English must have every
document; the other languages may lack new ones (F49 a), and the help panel shows those in English.

Usage:
    python tools/wrap_local.py            write the wrappers, the handbook's bundles and presets/local-assets.js
    python tools/wrap_local.py --check    write nothing; exit 1 and name each file that is not what its originals give (LD-149, LD-171)
"""
import base64
import gzip
import json
import pathlib
import sys
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOCAL_FILES = [
    "r/dataspatium.R",
    "python/dataspatium.py",
    # ifc-model-ops's core, copied unchanged from its repository (python/ifc-model-ops/LICENSE); data/python-bridge writes it beside
    # dataspatium.py, which imports it.
    "python/ifc-model-ops/ifc_model_ops.py",
    # Its first conformance case, Provhuset, the reference house, which the tests hold the write tools and the wheel to.
    "python/ifc-model-ops/conformance/provhuset.json",
    # Its second case: the schedule, the costs and the basis of a small work (catalogue 1.49.0), for the same tests.
    "python/ifc-model-ops/conformance/planering.json",
    # Its catalogue of the operations, from which tools/model_ops.py writes src/ai/model-ops.js; the tests compare the two.
    "python/ifc-model-ops/model-ops.json",
    # Provhuset as a script with dm_changeset, a snippet of Analysera's Python console (presets pythonSnippets).
    "python/examples/provhuset.py",
    # IFC Three-Way Merge (formerly IfcMerge), copied unchanged from its repository (presets/ifc3way/LICENSE); data/ifc-merge runs it in
    # a worker.
    "presets/ifc3way/ifc3way.js",
    "presets/exempeldata/befolkning-kommuner-2024.csv",
    "presets/i18n-shared.json",
]
LOCAL_GLOBS = [
    "presets/geo/*.geojson",
    "presets/api/*.api.json",
    "presets/geodata/*.json",
    "presets/ids/*.ids",
    "presets/kontrollplan/*.json",
    # What the app and the server both try find_clashes on (P-2918); only the tests load it.
    "presets/shared-clash-cases.json",
]
# Larger text files travel gzip+base64 (platform/assets gunzips them with DecompressionStream): the plan catalogue and the
# examples other than the table (tools/build_examples.py).
LOCAL_GZIP_GLOBS = [
    "presets/exempeldata/*.geojson",
    "presets/exempeldata/*.ifc",
    "presets/exempeldata/*.json",
    "presets/exempeldata/*.cypher",
    "presets/plan/*.json",
    "presets/bibliotek/*.json",
    "presets/kodlistor/*.json",
    "presets/energi/*.json",
]
# The handbook shown by ui/help: user documents in reading order (same list as DOCS in src/ui/help/help-panel.js).
# A guide lies in presets/help/<lang>/; the licences and the security, which the repository shows too, in docs/<lang>/.
HELP_DOCS = [
    "kom-igang", "testa", "ifc-klasser", "fraga-modellen", "ai-chatt", "ofullstandigt-underlag", "anvandarguide", "lagen", "kallor", "format", "soka", "bearbeta", "analysera",
    "visualisera", "grafer", "dokument", "floden", "insamling", "kartor", "planer", "cad-bim", "modellera", "kontrollera", "mangder", "ai", "arenden",
    "dela", "server", "faq", "kommandon", "modelloperationer", "licenser", "sakerhet",
]
# The help in Danish, Norwegian, Finnish and Icelandic is kept in the tag v0.2.0 (B-411; tools/shared_glossary.py tells how one comes back).
HELP_LANGS = ["sv", "de", "en"]
# The languages that must have every document; the others fall back to English, then Swedish (ui/help).
HELP_COMPLETE = ["sv", "en"]
MANIFEST = ROOT / "presets" / "local-assets.js"
# The licence above each embedded file, for who reads it on the web (F896 a). Some of the files hold data by others, so it names both.
NOTICE = ("// Dataspatium's own parts: © Dataspatium, PolyForm Strict License 1.0.0, https://github.com/marwiss/Dataspatium/blob/main/LICENSE\n"
          "// Data and parts by others keep their own licences: https://github.com/marwiss/Dataspatium/blob/main/docs/en/licenser.md\n")


def register_line(name, text):
    return f"Dataspatium.assets.register({json.dumps(name)},\"text\",{json.dumps(text, ensure_ascii=False)});\n"


def register_gzip_line(name, data):
    payload = base64.b64encode(gzip.compress(data, compresslevel=9, mtime=0)).decode("ascii")
    return f"Dataspatium.assets.register({json.dumps(name)},\"gzip+base64\",\"{payload}\");\n"


def on_disk(path):
    """A file's text as it is, line ends and all; None when it is missing or no UTF-8."""
    try:
        return path.read_bytes().decode("utf-8")
    except (OSError, UnicodeDecodeError):
        return None


def gzip_wrapper(path, name, data):
    """A gzip wrapper's text. The compressed bytes differ between Python's zlib versions, so a wrapper on disk that is in this form
    and unpacks to the original's bytes is current and kept as it is."""
    head = f"// Generated by tools/wrap_local.py from {name} (gzip+base64). Do not edit; edit the original.\n" + NOTICE
    start = head + f"Dataspatium.assets.register({json.dumps(name)},\"gzip+base64\",\""
    end = "\");\n"
    current = on_disk(path)
    if current and current.startswith(start) and current.endswith(end):
        try:
            if gzip.decompress(base64.b64decode(current[len(start):-len(end)], validate=True)) == data:
                return current
        except (ValueError, OSError, EOFError, zlib.error):
            pass
    return head + register_gzip_line(name, data)


def outputs():
    """Every written file with its text and a note for the log: {path: (text, note)}, the manifest last."""
    entries = {}
    files = {}
    texts = list(LOCAL_FILES) + sorted(p.relative_to(ROOT).as_posix() for g in LOCAL_GLOBS for p in ROOT.glob(g))
    for rel in texts:
        src = ROOT / rel
        text = src.read_text(encoding="utf-8")
        wrapper = src.with_name(src.name + ".js")
        files[wrapper] = (f"// Generated by tools/wrap_local.py from {rel}. Do not edit; edit the original.\n" + NOTICE + register_line(rel, text), "")
        entries[rel] = {"file": wrapper.relative_to(ROOT).as_posix(), "encoding": "text", "size": len(text.encode("utf-8")), "library": "dataspatium"}
    for rel in sorted(p.relative_to(ROOT).as_posix() for g in LOCAL_GZIP_GLOBS for p in ROOT.glob(g)):
        src = ROOT / rel
        data = src.read_bytes()
        wrapper = src.with_name(src.name + ".js")
        files[wrapper] = (gzip_wrapper(wrapper, rel, data), f" ({len(data)} bytes, gzip)")
        entries[rel] = {"file": wrapper.relative_to(ROOT).as_posix(), "encoding": "gzip+base64", "size": len(data), "library": "dataspatium"}
    help_dir = ROOT / "presets" / "help"
    lies = lambda lang, doc: next((p for p in (help_dir / lang / f"{doc}.md", ROOT / "docs" / lang / f"{doc}.md") if p.is_file()), None)
    for lang in HELP_LANGS:
        folder = f"presets/help/{lang}/"
        lines = [f"// Generated by tools/wrap_local.py from {folder}*.md and docs/{lang}/. Do not edit; edit the originals.\n" + NOTICE]
        present = [doc for doc in HELP_DOCS if lies(lang, doc)]
        missing = [doc for doc in HELP_DOCS if doc not in present]
        if missing and lang in HELP_COMPLETE:
            raise SystemExit(f"{folder} lacks {', '.join(missing)}: Swedish and English must have every help document")
        for doc in present:
            text = lies(lang, doc).read_text(encoding="utf-8")
            name = f"docs/{lang}/{doc}.md"
            lines.append(register_line(name, text))
            entries[name] = {"file": f"presets/help/{lang}.js", "encoding": "text", "size": len(text.encode("utf-8")), "library": "dataspatium"}
        note = f"; shown in English: {', '.join(missing)}" if missing else ""
        files[help_dir / f"{lang}.js"] = ("".join(lines), f" ({len(present)} documents{note})")
    # The Swedish README for the test that follows it as a new user would (tests/readme.test.js); the app never loads it.
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    head = "// Generated by tools/wrap_local.py from README.md. Do not edit; edit the original.\n" + NOTICE
    files[help_dir / "readme.js"] = (head + register_line("README.md", readme), "")
    entries["README.md"] = {"file": "presets/help/readme.js", "encoding": "text", "size": len(readme.encode("utf-8")), "library": "dataspatium"}
    # The wrapper file's bytes as served: what a download over http counts (platform/assets), a help file's for each document in it.
    for entry in entries.values():
        entry["fileSize"] = len(files[ROOT / entry["file"]][0].encode("utf-8"))
    files[MANIFEST] = (
        "// Generated by tools/wrap_local.py. Declares Dataspatium's own embedded text assets.\n" + NOTICE +
        "Dataspatium.assets.addEntries(" + json.dumps(entries, indent=1, ensure_ascii=False) + ");\n", f" ({len(entries)} assets)")
    return files


def main(argv):
    files = outputs()
    if "--check" in argv:
        stale = [path for path, (text, _note) in files.items() if on_disk(path) != text]
        for path in stale:
            print(f"{path.relative_to(ROOT).as_posix()} is not what its originals give; run python -I tools/wrap_local.py")
        if not stale:
            print(f"the {len(files)} files of tools/wrap_local.py are current")
        return 1 if stale else 0
    for path, (text, note) in files.items():
        path.parent.mkdir(exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")
        print(f"  wrote {path.relative_to(ROOT).as_posix()}{note}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
