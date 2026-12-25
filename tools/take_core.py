#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Take in a commit of ifc-model-ops, the modelling core, in one step, or check that everything that names it agrees.

The copy in python/ifc-model-ops/ is named in several places, and the gate failed each time one was forgotten (LD-152, LD-222).
This tool reads the files out of the commit itself (git show, never the checkout's working files) and writes
  - python/ifc-model-ops/: ifc_model_ops.py, model-ops.json and the two cases of conformance/, byte for byte, and the pins in LICENSE;
  - CORE (commit, SHA-256, version) in src/data/python-bridge.js, the case's SHA-256 in tests/conformance.test.js and the commit
    in tests/python.test.js;
  - the core's row in docs/sv/licenser.md and docs/en/licenser.md: version, commit, tag, SHA-256 and catalogue;
and then runs tools/model_ops.py, tools/wrap_local.py and tools/bump_cache.py. Nothing is written unless every place is found and the
commit agrees with itself (the conformance case was made with its version). Last it lists what a person must still do: the
Swedish summary (tools/model_ops.py SV), the check and the words of each new operation, and the test with Pyodide. A new operation
without a Swedish summary stops the generators; write it and run the same command again.

The licences name the tag v<version> before it exists, since the core is tagged only when its Python test in the app is green
(LD-224); a tag of that name on another commit is refused.

Usage, from the repository's root:
    python -I tools/take_core.py <commit or tag> [--repo PATH]   take it in (the repository beside this one unless --repo says)
    python -I tools/take_core.py --check                         exit 1 when a pin differs from the files, naming each; needs no
                                                                 checkout of ifc-model-ops, so it does not see whether the files
                                                                 are the commit's
    python -I tools/take_core.py --check --repo PATH             and compare the files with that repository's commit too
"""
import argparse
import hashlib
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOLDER = "python/ifc-model-ops/"
CORE, CATALOGUE, CASE, PLANNING = "ifc_model_ops.py", "model-ops.json", "conformance/provhuset.json", "conformance/planering.json"
VERSION = re.compile(rb'^__version__ = "([^"]+)"', re.M)
HEX = r"[0-9a-f]{40}"
SHA = r"[0-9a-f]{64}"
# Every pin: the file, the pattern whose groups 1 and 3 surround the value, and the value's name. Each stands exactly once.
PINS = [
    ("src/data/python-bridge.js", rf"(const CORE = Object\.freeze\(\{{[^}}]*?commit: ')({HEX})(')", "commit"),
    ("src/data/python-bridge.js", rf"(const CORE = Object\.freeze\(\{{[^}}]*?sha256: ')({SHA})(')", "core"),
    ("src/data/python-bridge.js", r"(const CORE = Object\.freeze\(\{[^}]*?version: ')([^']+)(')", "version"),
    ("tests/conformance.test.js", rf"(join\(''\), ')({SHA})(', 'the SHA-256 of the copied file'\))", "case"),
    ("tests/python.test.js", rf"(assert\.equal\(CORE\.commit, ')({HEX})('\))", "commit"),
    (FOLDER + "LICENSE", rf"(  commit   )({HEX})( \()", "commit"),
    (FOLDER + "LICENSE", rf"(  commit   {HEX} \()([^)]+)(\))", "tag"),
    (FOLDER + "LICENSE", r"(  version  )(\S+)( \(__version__\))", "version"),
    (FOLDER + "LICENSE", r"(the catalogue model-ops\.json )(\d[\d.]*\d)(\n)", "catalogue"),
    (FOLDER + "LICENSE", rf"(  SHA-256  )({SHA})(\n)", "core"),
    (FOLDER + "LICENSE", rf"(\(SHA-256\n)({SHA})(\): Provhuset)", "case"),
    (FOLDER + "LICENSE", rf"(\(SHA-256\n)({SHA})(\): the time, the costs)", "planning"),
    (FOLDER + "LICENSE", r"(\(catalogue )(\d[\d.]*\d)(; SHA-256)", "catalogue"),
    (FOLDER + "LICENSE", rf"(\(catalogue [\d.]+; SHA-256 )({SHA})(\))", "catalogue_sum"),
]
for _lang, _tagged in (("sv", "taggad"), ("en", "tagged")):
    _row = f"docs/{_lang}/licenser.md"
    PINS += [
        (_row, r"(\| ifc-model-ops )(\d[\d.]*\d)( \()", "version"),
        (_row, rf"(\| ifc-model-ops [^|]*? commit )({HEX})( )", "commit"),
        (_row, rf"(\| ifc-model-ops [^|]*?\({_tagged} v)([^)]+)(\))", "version"),
        (_row, rf"(\| ifc-model-ops [^|]*?SHA-256 )({SHA})(,)", "core"),
        (_row, r"(\| ifc-model-ops [^|]*?`model-ops\.json` )(\d[\d.]*\d)( )", "catalogue"),
    ]


class Refused(Exception):
    """The core cannot be taken in, or a place that names it is not as the tool knows it."""


def values(files, commit):
    """What the pins should say for these files (their bytes by name)."""
    version = VERSION.search(files[CORE])
    if not version:
        raise Refused(f"{CORE} has no __version__")
    version = version.group(1).decode()
    return {"commit": commit, "version": version, "tag": f"tagged v{version}", "catalogue": json.loads(files[CATALOGUE])["catalogue"],
            "core": hashlib.sha256(files[CORE]).hexdigest(), "case": hashlib.sha256(files[CASE]).hexdigest(),
            "planning": hashlib.sha256(files[PLANNING]).hexdigest(), "catalogue_sum": hashlib.sha256(files[CATALOGUE]).hexdigest()}


def disagreements(files, wanted):
    """What the files say against each other."""
    made = {name: json.loads(files[name]).get("made_with", {}).get("core") for name in (CASE, PLANNING)}
    return [f"{name} was made with the core {core}, not {wanted['version']}: write it again in ifc-model-ops (tools/conformance.py --write)"
            for name, core in made.items() if core != wanted["version"]]


def read(rel):
    return (ROOT / rel).read_bytes().decode("utf-8")


def line_of(text, at):
    return text.count("\n", 0, at) + 1


def find(text, rel, pattern, what):
    found = list(re.finditer(pattern, text))
    if len(found) != 1:
        raise Refused(f"{rel}: the core's {what} is found {len(found)} times, not once; has the text changed? (PINS in tools/take_core.py)")
    return found[0]


def git(repo, *args):
    run = subprocess.run(["git", "-C", str(repo), *args], capture_output=True)
    if run.returncode:
        raise Refused(f"git {args[0]} in {repo}: {run.stderr.decode('utf-8', 'replace').strip()}")
    return run.stdout


def beside():
    """ifc-model-ops beside this repository, also when this is a worktree inside it."""
    common = Path(git(ROOT, "rev-parse", "--path-format=absolute", "--git-common-dir").decode("utf-8").strip())
    return common.parent.parent / "ifc-model-ops"


def files_of(repo, commit):
    return {name: git(repo, "show", f"{commit}:{name}") for name in (CORE, CATALOGUE, CASE, PLANNING)}


def check(repo):
    files = {name: (ROOT / FOLDER / name).read_bytes() for name in (CORE, CATALOGUE, CASE, PLANNING)}
    bridge = "src/data/python-bridge.js"
    commit = find(read(bridge), bridge, PINS[0][1], "commit").group(2)
    wanted = values(files, commit)
    wrong = disagreements(files, wanted)
    for rel, pattern, name in PINS:
        text = read(rel)
        m = find(text, rel, pattern, name)
        if m.group(2) != wanted[name]:
            wrong.append(f"{rel}:{line_of(text, m.start(2))}: the {name} is {m.group(2)}, not {wanted[name]}")
    if repo:
        for name, data in files_of(repo, commit).items():
            if data != files[name]:
                wrong.append(f"{FOLDER}{name} is not the file of {commit[:8]} in {repo}")
    for line in wrong:
        print(line)
    if not wrong:
        print(f"the pins of ifc-model-ops {wanted['version']} ({commit[:8]}) agree" + (", and the files are the commit's" if repo else ""))
    return 1 if wrong else 0


def swedish():
    """The summaries of tools/model_ops.py."""
    spec = importlib.util.spec_from_file_location("model_ops", ROOT / "tools" / "model_ops.py")
    module = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(module)
    return module.SV


def operations(raw):
    cat = json.loads(raw)
    return {op["name"]: op for op in cat["operations"] + cat.get("tools", [])}


def take(repo, rev):
    commit = git(repo, "rev-parse", "--verify", rev + "^{commit}").decode().strip()
    files = files_of(repo, commit)
    if any(b"\r\n" in data for data in files.values()):
        raise Refused("a file of the commit has CRLF line ends; this repository stores LF, so the copy would differ")
    wanted = values(files, commit)
    wrong = disagreements(files, wanted)
    if wrong:
        raise Refused("; ".join(wrong))
    tag = "v" + wanted["version"]
    tagged = subprocess.run(["git", "-C", str(repo), "rev-parse", "-q", "--verify", f"refs/tags/{tag}^{{commit}}"], capture_output=True).stdout.decode().strip()
    if tagged and tagged != commit:
        raise Refused(f"{tag} is already the tag of {tagged[:8]}, not of {commit[:8]}: the core needs a new version")
    before = operations((ROOT / FOLDER / CATALOGUE).read_bytes())
    new_core = files[CORE] != (ROOT / FOLDER / CORE).read_bytes()
    texts = {}
    for rel, pattern, name in PINS:
        text = texts.get(rel) or read(rel)
        m = find(text, rel, pattern, name)
        texts[rel] = text[:m.start(2)] + wanted[name] + text[m.end(2):]
    for name, data in files.items():
        (ROOT / FOLDER / name).write_bytes(data)
    for rel, text in texts.items():
        (ROOT / rel).write_bytes(text.encode("utf-8"))
    print(f"took in ifc-model-ops {wanted['version']}, catalogue {wanted['catalogue']}, from {commit[:8]}: {len(files)} files and {len(PINS)} pins in {len(texts)} files")

    after = operations(files[CATALOGUE])
    unsaid = sorted(set(after) - set(swedish()))
    if not unsaid:
        for tool in ("model_ops.py", "wrap_local.py", "bump_cache.py"):
            run = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / tool)], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
            if run.returncode:
                raise Refused(f"tools/{tool} failed: {(run.stdout + run.stderr).strip()}")
            print(f"ran tools/{tool}")

    todo = [f"tools/model_ops.py: a Swedish summary (SV) for {name}; then run this command again" for name in unsaid]
    checks = sorted((ROOT / "src/ai").glob("write-*.js"))
    checked = "".join(path.read_text(encoding="utf-8") for path in checks)
    words = {lang: read(f"src/ui/i18n/{lang}.js") for lang in ("sv", "en")}
    catalogue = {op["name"] for op in json.loads(files[CATALOGUE])["operations"]}
    for name in sorted(catalogue):
        # An operation is a case of ai/write-tools, or a function by its name in one of the modules beside it.
        if not re.search(rf"'{name}'|^ +{name}\(", checked, re.M):
            todo.append(f"src/ai/write-*.js: check and describe the operation {name}, with a test")
        lacking = [lang for lang, text in words.items() if f"'ai.change.{name}" not in text]
        if lacking:
            todo.append(f"src/ui/i18n/{', '.join(lacking)}.js: the words ai.change.{name}, then tools/shared_glossary.py")
    todo += [f"the operation {name} is gone: what still uses it?" for name in sorted(set(before) - set(after))]
    altered = [name for name in after if name in before and after[name].get("tool") != before[name].get("tool")]
    if altered:
        todo.append("changed arguments, to follow in src/ai/write-*.js: " + ", ".join(sorted(altered)))
    if new_core:
        todo.append("src/ai/core-words.js: the core's new errors a person may meet, in Swedish and English")
    todo.append('powershell -File tools/run-tests.ps1 -Lock -Browsers edge -Url "tests/index.html?python=1&files=python,ifcopenshell,conformance,federation"')
    if not tagged:
        todo.append(f"when that is green, and not before: tag {commit[:8]} as {tag} in ifc-model-ops (the licences name the tag already)")
    print("left for a person:")
    for line in todo:
        print("  - " + line)
    return 1 if unsaid else 0


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Take in a commit of ifc-model-ops, or check its pins.")
    parser.add_argument("commit", nargs="?")
    parser.add_argument("--repo", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check == bool(args.commit):
        parser.error("give a commit or tag, or --check")
    try:
        return check(args.repo) if args.check else take(args.repo or beside(), args.commit)
    except Refused as err:
        print(f"take_core: {err}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
