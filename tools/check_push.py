#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Check the commits a push would publish, before they are published: the parts of the gate that need no browser.

What is checked, over the commits <base>..HEAD (origin/main..HEAD unless --base says otherwise):
  secrets    every line a commit adds, also one that a later commit takes away again, and the commit messages: the forms of
             known keys and tokens, private keys, a password in an address, and password/secret/token/API key set to a literal.
             A finding never shows the secret, only its kind, first characters and length
  identity   every commit's author and committer are the project's (IDENTITY)
  names      the names of a list kept outside the repository, as whole words in any case, in added lines and messages; and mail
             addresses other than made-up and role ones, in the same places. A finding gives the name's place in the list, not the name
  conflicts  merge-conflict markers in the changed files as they are at HEAD
  syntax     the JavaScript of the changed files in src/, tests/, m/ and the root at HEAD: strings, templates, comments and regular
             expressions that never end, brackets that do not match, and a string or a number with a word or another value right
             after it, which is what an unescaped apostrophe leaves in a dictionary. It is no parser: a wrong keyword, a missing
             operator between two names and everything found only at run time pass, and the browser suite catches them. A function
             declared twice in one scope is told by tools/check_twins.py, and a name defined nowhere by tools/check_names.py: every
             parser lets both through. With node on the PATH its parser reads the files as well; node is never required
  tests      every tests/*.test.js at HEAD is in the list of tests/start.js, and every one listed is there: a file outside the list
             never runs, and the suite is green without it. tests/lazy.test.js has a page of its own (OWN_PAGE)
  generated  the files that tools/wrap_local.py, shared_glossary.py and model_ops.py write are current, and tools/take_core.py's
             pins agree. These read the working files, so commit first

The names: one per line in the file that --names or DATASPATIUM_NAMES_FILE gives (# begins a comment), or separated by semicolons
in DATASPATIUM_NAMES. The list must never be in the repository: a file inside it that git does not ignore is refused. Without a list
the names are skipped, with a line that says so; --require-names makes that an error, for the gate.

With --tree the files of the checkout are read in place of the added lines, and only HEAD's own identity and message: for a shallow
checkout, where the base is missing (.github/workflows/tests.yml).

What it cannot see: a secret in a form it does not know, one in a binary file or a compressed wrapper, one that says it is made up
(MADE_UP) in tests/ or tools/, and a name that is not in the list. A made-up secret in a test says so in itself: 'test-token-1'.

Usage: python -I tools/check_push.py [--base REF] [--head REF] [--tree] [--names FILE] [--require-names] [--skip PART[,PART]]
Exit code: 0 nothing found, 1 findings (each as file:line), 2 the check could not run.
"""
import argparse
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PARTS = ("secrets", "identity", "names", "conflicts", "syntax", "tests", "generated")
IDENTITY = ("Dataspatium", "dataspatium@noreply.local")

# Texts of others (licences, vendored libraries) and open data full of place names: no names or mail addresses are looked for there.
OTHERS = re.compile(r"^vendor/|(^|/)(LICENSE|THIRD_PARTY_LICENSES\.md)$|^presets/(geo|plan|kodlistor|exempeldata)/|^tests/fixtures/bcf-schemas/")
DICTIONARY = re.compile(r"^src/ui/i18n/")

# The known forms, long enough that the made-up ones of the tests (sk-ant-dialog-5678) are not taken for real. Each with the letters
# that a line must have before its pattern is tried, which keeps the megabyte lines of vendor/ quick.
KEYS = [
    ("an Anthropic key", ("sk-ant-",), re.compile(r"(?<![\w-])sk-ant-[\w-]{20,}")),
    ("an OpenAI key", ("sk-",), re.compile(r"(?<![\w-])sk-(?!ant-)(?:proj-|svcacct-)?(?=[\w-]*\d)[\w-]{24,}")),
    ("an AWS key id", ("AKIA", "ASIA",), re.compile(r"(?<![A-Za-z0-9/+=])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Za-z0-9/+=])")),
    ("a GitHub token", ("ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_",), re.compile(r"(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,})")),
    ("a GitLab token", ("glpat-",), re.compile(r"(?<![\w-])glpat-[\w-]{20,}")),
    ("a Google key", ("AIza",), re.compile(r"(?<![\w/+=-])AIza[\w-]{35}(?![\w/+=-])")),
    ("a Slack token", ("xox",), re.compile(r"(?<![\w-])xox[abeoprs]-[\w-]{20,}")),
    ("a Hugging Face token", ("hf_",), re.compile(r"(?<![\w/+=-])hf_[A-Za-z]{30,}(?![\w/+=-])")),
    ("an npm or PyPI token", ("npm_", "pypi-",), re.compile(r"(?<![\w/+=-])(?:npm_[A-Za-z0-9]{36}|pypi-[\w-]{50,})")),
    ("a signed token (JWT)", ("eyJ",), re.compile(r"(?<![\w.-])eyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{20,}")),
    ("a private key", ("PRIVATE KEY",), re.compile(r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----")),
]
SECRET_WORDS = ("passw", "passphrase", "secret", "token", "key", "lösen")
ASSIGNED = re.compile(r"""(?:password|passwd|passphrase|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|lösenord|lösenfras)["']?\s*[:=]\s*(["'`])([^"'`\s]{8,})\1""", re.I)
IN_ADDRESS = re.compile(r"(?<=\w)://[^\s/:@'\"`<>]{1,200}:([^\s/@'\"`<>]{4,200})@")
# What a made-up secret says of itself, in tests/ and tools/; and what is no value but a place for one, anywhere.
MADE_UP = re.compile(r"test|prov|fake|mock|demo|exemp|example|dummy|hemlig|h&mlig|secret|token|nyckel|key|lösen|losen|passw|wrong|fel-|abc123|roterad|refresh|tok-|^access-", re.I)
PLACEHOLDER = re.compile(r"[$%#]\{|\{\{|%s|\*\*\*|<[^>]*>|^\.+$|^x+$|^(?:password|secret|token|lösenord)$", re.I)

MAIL_DOMAIN = re.compile(r"@((?:[\w-]{1,63}\.){1,8}[^\W\d_]{2,})(?![\w-])")
MAIL_USER = re.compile(r"[\w.%+-]{1,64}$")
# Made-up domains (RFC 2606 and the like), addresses that take no mail, one-letter ones (a@b.se) and the versions of IFCX files (@v1.0.0.ifcx).
MAIL_FREE = re.compile(r"(^|\.)(example(\.\w+)*|exempel\.\w+|invalid|test|local|localhost|v\d\w*(\.\d+)*\.ifcx)$|^users\.noreply\.github\.com$|^\w\.\w+$", re.I)
# Published role addresses of authorities, and the author line of a library that the app credits.
# The last one is no address: a decorator in a comment of commit ccd255582, which stays in the history that every push reads.
MAIL_KNOWN = {"noreply@anthropic.com", "noreply@github.com", "information@scb.se", "info@stockholm.se", "dla@dst.dk", "git@github.com",
              "n@functools.wraps"}

SCRIPT = re.compile(r"^(?:src|tests|m)/.*\.js$|^[^/]+\.js$")
# The tests that a page of their own runs, and not tests/index.html.
OWN_PAGE = {"lazy.test.js"}
WRAPPER = re.compile(r"\.(?:json|R|py|csv|geojson|ids|ifc|cypher)\.js$|^presets/help/")


def git(*args, text=True):
    run = subprocess.run(["git", "-c", "core.quotepath=off", "-C", str(ROOT), *args], capture_output=True)
    if run.returncode:
        raise CannotRun(f"git {args[0]}: {run.stderr.decode('utf-8', 'replace').strip()}")
    return run.stdout.decode("utf-8", "replace") if text else run.stdout


def related(base, head):
    """Stops when base and head share no commit: base..head is then all of the history, which takes the computer's memory (P-2619)."""
    run = subprocess.run(["git", "-C", str(ROOT), "merge-base", base, head], capture_output=True)
    if run.returncode == 1:
        raise CannotRun(f"{base} and {head} share no history: give a --base that {head} comes from, or read the files with --tree")
    if run.returncode:
        raise CannotRun(f"git merge-base: {run.stderr.decode('utf-8', 'replace').strip()}")


class CannotRun(Exception):
    """The check could not run."""


def mask(secret):
    return f"{secret[:4]}… ({len(secret)} characters)"


class Findings:
    def __init__(self):
        self.lines = []

    def add(self, part, where, what):
        line = f"{where}: {part}: {what}"
        if line not in self.lines:
            self.lines.append(line)


# ---- The names ---------------------------------------------------------------------------------------------------------------------

def read_names(option):
    """The list's names as (its line or place, its first word in lower case, the pattern), or None when there is no list."""
    path = option or os.environ.get("DATASPATIUM_NAMES_FILE")
    if path:
        file = Path(path).resolve()
        if not file.is_file():
            raise CannotRun("the names' file is not there")
        if file.is_relative_to(ROOT) and subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", str(file)]).returncode:
            raise CannotRun("the names' file is inside the repository and not ignored; keep it outside")
        lines = file.read_text(encoding="utf-8-sig").split("\n")
    elif os.environ.get("DATASPATIUM_NAMES"):
        lines = os.environ["DATASPATIUM_NAMES"].split(";")
    else:
        return None
    names = [(i, line.split("#")[0].strip()) for i, line in enumerate(lines, 1)]
    # Whole words; a genitive s counts as the name too, in either language.
    return [(i, name.split()[0].lower(), re.compile(r"(?<!\w)" + r"\s+".join(map(re.escape, name.split())) + r"(?:'?s)?(?!\w)", re.I)) for i, name in names if name]


# ---- The lines ---------------------------------------------------------------------------------------------------------------------

def check_line(found, path, where, line, names, parts):
    low = line.lower()
    if "secrets" in parts:
        for kind, letters, pattern in KEYS:
            for m in pattern.finditer(line) if any(l in line for l in letters) else ():
                found.add("secrets", where, f"{kind}, {'the block begins here' if 'private key' in kind else mask(m.group())}")
        made = path.startswith(("tests/", "tools/"))
        if not path.startswith("vendor/"):
            literals = []
            if not DICTIONARY.search(path) and any(w in low for w in SECRET_WORDS):
                literals += [("a literal password, secret or token", m.group(2)) for m in ASSIGNED.finditer(line)]
            literals += [("a password in an address", m.group(1)) for m in IN_ADDRESS.finditer(line)]
            for kind, value in literals:
                if PLACEHOLDER.search(value) or (made and (MADE_UP.search(value) or re.fullmatch(r"[\d-]+", value))):
                    continue
                found.add("secrets", where, f"{kind} ({len(value)} characters)")
    if "names" in parts and not OTHERS.search(path):
        for place, word, pattern in names or []:
            if word in low and pattern.search(line):
                found.add("names", where, f"the name on line {place} of the list")
        for m in MAIL_DOMAIN.finditer(line):
            domain, before = m.group(1), line[max(0, m.start() - 300):m.start()]
            user = MAIL_USER.search(before)
            # user:password@host in an address is no mail address, nor is a decorator after a line break written as an escape.
            if not user or MAIL_FREE.search(domain) or f"{user.group()}@{domain}".lower() in MAIL_KNOWN or re.search(r"://[^\s/]*$|(?<!\\)\\[nrt]$", before):
                continue
            found.add("names", where, f"a mail address, {user.group()[:1]}…@{domain}")


def added_lines(base, head):
    """Every line that a commit of base..head adds, as (commit, path, line number, text); a merge's own lines are those that none of
    its parents has. Each commit's message comes with the path ''."""
    log = git("log", "--reverse", "--topo-order", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "-U0", "-c", "-p",
              "--src-prefix=a/", "--dst-prefix=b/", "--format=%x00%h", f"{base}..{head}")
    commit = path = ""
    parents = 0
    number = 0
    in_hunk = False
    # Within a hunk every line begins with a space, + or -, so the other beginnings are git's own.
    for line in log.split("\n"):
        if line.startswith("\0"):
            commit, in_hunk, path = line[1:], False, ""
        elif line.startswith("diff "):
            in_hunk = False
        elif line.startswith("@@"):
            parents = len(line) - len(line.lstrip("@")) - 1
            number = int(re.search(r" \+(\d+)", line).group(1))
            in_hunk = True
        elif not in_hunk:
            if line.startswith("+++ "):
                path = line[6:].rstrip("\t") if line[4:6] == "b/" else ""
        elif line and line[0] in " +-":
            marks = line[:parents]
            if "-" in marks:
                continue
            if path and marks == "+" * parents:
                yield commit, path, number, line[parents:].rstrip("\r")
            number += 1


def commits(rev):
    """(short hash, author, author's mail, committer, committer's mail, message) of each commit."""
    out = git("log", "--format=%x00%h%x01%an%x01%ae%x01%cn%x01%ce%x01%B", *rev)
    return [part.split("\x01", 5) for part in out.split("\0")[1:]]


# ---- JavaScript --------------------------------------------------------------------------------------------------------------------

TOKEN = re.compile(r"""
    (?P<space>[^\S\n]+|\n)
  | (?P<comment>//[^\n]*|/\*.*?\*/)
  | (?P<string>'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")
  | (?P<number>(?:0[xXbBoO][\da-fA-F_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?)
  | (?P<word>[#]?(?:[^\W\d]|[$]|\\u[\da-fA-F{])(?:\w|[$‌‍]|\\u[\da-fA-F{}]+)*)
  | (?P<step>\+\+|--)
  | (?P<punct>=>|\?\.(?!\d)|[^\s])
""", re.X | re.S)
REGEX = re.compile(r"/(?![*/])(?:[^\\/\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+/[a-z]*")
TEMPLATE = re.compile(r"(?:[^`\\$]|\\.|\$(?!\{))*(`|\$\{)", re.S)
# After these words a value begins: a / opens a regular expression and a string may stand.
BEFORE_VALUE = {"return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await",
                "default", "extends"}
BEFORE_STRING = BEFORE_VALUE | {"get", "set", "static", "async", "import", "from", "export"}
AFTER_VALUE = {"in", "of", "instanceof", "as", "from"}
CLOSES = {")": "(", "]": "[", "}": "{"}


def light_check(text):
    """The first fault of a script as (line, what), or None. A tokenizer with a stack of brackets, no parser."""
    pos, stack = 0, []
    # The last token: its kind (value, word, op, none), text and end; head: a ( opened after if, while, for or with.
    kind, last, last_end = "none", "", 0

    def line_at(at):
        return text.count("\n", 0, at) + 1

    def template(at, start):
        """Reads a template from `at` to its end or its next ${; returns the new position, or None when it never ends."""
        nonlocal kind, last, last_end
        m = TEMPLATE.match(text, at)
        if not m:
            return None
        if m.group(1) == "${":
            stack.append(("${", start, False))
            kind, last = "op", "${"
        else:
            kind, last, last_end = "value", "`", m.end()
        return m.end()

    if text.startswith("#!"):
        pos = text.find("\n")
    while pos < len(text):
        c = text[pos]
        if c == "/" and text[pos + 1:pos + 2] not in ("/", "*") and not (kind == "value" or (kind == "word" and last not in BEFORE_VALUE)):
            m = REGEX.match(text, pos)
            if not m:
                return line_at(pos), "a regular expression that does not end on its line"
            pos, kind, last, last_end = m.end(), "value", "/", m.end()
            continue
        if c == "`":
            start = pos
            if kind == "value" and last in ("'", "0") and "\n" not in text[last_end:pos]:
                return line_at(pos), "a template right after a value, with no operator between"
            pos = template(pos + 1, start)
            if pos is None:
                return line_at(start), "a template (`) that never ends"
            continue
        m = TOKEN.match(text, pos)
        what, token = m.lastgroup, m.group()
        same_line = "\n" not in text[last_end:pos]
        if what in ("space", "comment"):
            pos = m.end()
            continue
        literal = kind == "value" and last in ("'", "0", "`", "/")
        if what in ("string", "number"):
            if same_line and (literal or (kind == "word" and last not in BEFORE_STRING)):
                return line_at(pos), f"a {what} right after a value, with no operator between (an unescaped quote?)"
            kind, last = "value", "'" if what == "string" else "0"
        elif what == "word":
            if literal and same_line and token not in AFTER_VALUE:
                return line_at(pos), f"the word {token[:20]} right after a literal, with no operator between (an unescaped quote?)"
            # A property may have a keyword's name: a.in / 2.
            kind, last = ("value", ".word") if last in (".", "?.") and kind == "op" else ("word", token)
        elif what == "step":
            # After a value it belongs to it (i++ / 2), otherwise it goes before one.
            if not (kind == "value" or (kind == "word" and last not in BEFORE_VALUE)):
                kind, last = "op", token
        elif token in "'\"":
            return line_at(pos), "a string that does not end on its line"
        elif token == "/" and text[pos + 1:pos + 2] == "*":
            return line_at(pos), "a comment (/*) that never ends"
        elif token in "([{":
            stack.append((token, pos, token == "(" and kind == "word" and last in ("if", "while", "for", "with")))
            kind, last = "op", token
        elif token in ")]}":
            if not stack:
                return line_at(pos), f"a {token} that closes nothing"
            opened, start, head = stack.pop()
            if opened == "${" and token == "}":
                pos = template(pos + 1, start)
                if pos is None:
                    return line_at(start), "a template (`) that never ends"
                continue
            if opened != CLOSES[token]:
                return line_at(pos), f"a {token} that meets the {opened} of line {line_at(start)}"
            # After the head of an if a value begins, after other parentheses an operator; a } mostly ends a block.
            kind, last = ("op", token) if token == "}" or head else ("value", token)
        else:
            kind, last = "op", token
        pos = last_end = m.end()
    if stack:
        opened, start, _head = stack[-1]
        return line_at(start), f"a {opened} that nothing closes"
    return None


NODE = """const vm=require('vm');let s='';process.stdin.setEncoding('utf8').on('data',d=>s+=d).on('end',()=>{const out=[];
for(const [path,text] of JSON.parse(s)){try{new vm.Script(text,{filename:'checked.js'})}catch(e){const m=/checked\\.js:(\\d+)/.exec(e.stack);
out.push([path,m?+m[1]:1,e.message])}}console.log(JSON.stringify(out))})"""


def part(name):
    """Another of the checks in tools/, as a module."""
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def check_syntax(found, scripts):
    faults = {}
    for path, text in scripts:
        fault = light_check(text)
        if fault:
            faults[path] = fault
    node = shutil.which("node")
    note = "the light check only (no node on the PATH)"
    if node and scripts:
        run = subprocess.run([node, "-e", NODE], input=json.dumps(scripts).encode("utf-8"), capture_output=True)
        if run.returncode == 0:
            note = "the light check and node's parser"
            faults = {path: (line, message) for path, line, message in json.loads(run.stdout)} | faults
        else:
            note = "the light check only (node did not run)"
    for path, (line, what) in faults.items():
        found.add("syntax", f"{path}:{line}", what)
    # What no parser says: a second function with the same name in the scope, and a name that nothing around it defines.
    twins, names = part("check_twins"), part("check_names")
    for path, text in scripts:
        for line, name, first in twins.twins(text):
            found.add("syntax", f"{path}:{line}", f"function {name} is declared again in the scope (first at line {first})")
        # A script that a fault cuts short has lost its declarations too: the fault is told alone.
        for line, what in names.faults(text) if names.read(path) and path not in faults else ():
            found.add("syntax", f"{path}:{line}", what)
    return note


# ---- The rest ----------------------------------------------------------------------------------------------------------------------

def list_faults(files, start):
    """What does not agree between the test files and the list in tests/start.js: (line, what), line 0 for a file outside the list."""
    listed = re.search(r"\bvar files = \[(.*?)\]", start, re.S)
    if not listed:
        return [(1, "the list of tests (var files = [...]) is not found")]
    line = start[:listed.start()].count("\n") + 1
    names = set(re.findall(r"['\"]([^'\"]+\.test\.js)['\"]", listed[1]))
    return [(0, f"{name} is not in the list of tests/start.js, so it never runs: add it there") for name in sorted(files - names - OWN_PAGE)] + \
        [(line, f"{name} is in the list, but there is no such file in tests/") for name in sorted(names - files)]


def check_tests(found, head):
    files = {p[len("tests/"):] for p in git("ls-tree", "--name-only", "-z", head, "tests/").split("\0") if p.endswith(".test.js")}
    for line, what in list_faults(files, git("show", f"{head}:tests/start.js")):
        found.add("tests", f"tests/start.js:{line}" if line else f"tests/{what.split(' ')[0]}:1", what)


def check_generated(found):
    for tool in ("shared_glossary.py", "model_ops.py", "check_ways.py", "wrap_local.py", "take_core.py"):
        if not (ROOT / "tools" / tool).is_file():
            continue
        run = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / tool), "--check"], cwd=ROOT, capture_output=True,
                             env=dict(os.environ, PYTHONIOENCODING="utf-8"))
        if run.returncode:
            out = (run.stdout + run.stderr).decode("utf-8", "replace").strip().split("\n")
            for line in [l for l in out if "current" not in l and " hold" not in l and not re.search(r"^ways: \d+ commands", l)] or ["--check failed"]:
                found.add("generated", f"tools/{tool}", line.strip())


def conflict_lines(text):
    """The lines with conflict markers. A row of ======= alone may be a heading's underline, so it takes one of the others."""
    return [i for i, line in enumerate(text.split("\n"), 1) if re.match(r"(?:<{7}|>{7}|\|{7})(?: |\r?$)", line)]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Check the commits a push would publish.")
    parser.add_argument("--base", default="origin/main")
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--tree", action="store_true", help="read the checkout's files, not the added lines (a shallow checkout)")
    parser.add_argument("--names", help="the list of names, a file outside the repository")
    parser.add_argument("--require-names", action="store_true", help="fail when there is no list of names")
    parser.add_argument("--skip", default="", help="parts to leave out: " + ", ".join(PARTS))
    args = parser.parse_args()
    skipped = {p.strip() for p in args.skip.split(",") if p.strip()}
    if skipped - set(PARTS):
        parser.error("no such part: " + ", ".join(sorted(skipped - set(PARTS))))
    parts = [p for p in PARTS if p not in skipped]

    names = read_names(args.names) if "names" in parts else None
    if "names" in parts and not names:
        if args.require_names:
            raise CannotRun("no list of names (--names, DATASPATIUM_NAMES_FILE or DATASPATIUM_NAMES)")
        print("names: no list of names, only the mail addresses are checked")
    if git("status", "--porcelain", "--untracked-files=no").strip():
        print("note: changes that are not committed; the generated files are read as they are on disk, the rest from the commits")

    found = Findings()
    if args.tree:
        history = commits(["-1", args.head])
        files = {}
        for path in git("ls-files", "-z").split("\0"):
            if path and (ROOT / path).is_file():
                data = (ROOT / path).read_bytes()
                if b"\0" in data[:8000]:
                    continue
                text = data.decode("utf-8", "replace")
                for i, line in enumerate(text.split("\n"), 1):
                    check_line(found, path, f"{path}:{i}", line, names, parts)
                if "conflicts" in parts:
                    for i in conflict_lines(text):
                        found.add("conflicts", f"{path}:{i}", "a merge-conflict marker")
                # Only the scripts whose syntax is checked stay in memory: the wrapped libraries are most of the checkout.
                files[path] = text if SCRIPT.search(path) and not WRAPPER.search(path) else ""
    else:
        related(args.base, args.head)
        history = commits([f"{args.base}..{args.head}"])
        if not history:
            print(f"no commits in {args.base}..{args.head}")
        for commit, path, number, line in added_lines(args.base, args.head):
            check_line(found, path, f"{path}:{number} ({commit})", line, names, parts)
        changed = [p for p in git("diff", "--name-only", "--no-renames", "--diff-filter=d", "-z", f"{args.base}...{args.head}").split("\0") if p]
        files = {}
        for path in changed:
            data = git("show", f"{args.head}:{path}", text=False)
            if b"\0" not in data[:8000]:
                files[path] = data.decode("utf-8", "replace")

    for commit, author, author_mail, committer, committer_mail, message in history:
        if "identity" in parts:
            for role, who in (("author", (author, author_mail)), ("committer", (committer, committer_mail))):
                if who != IDENTITY:
                    found.add("identity", f"commit {commit}", f"the {role} is not {IDENTITY[0]} <{IDENTITY[1]}>")
        for i, line in enumerate(message.rstrip("\n").split("\n"), 1):
            check_line(found, "", f"commit {commit}, message line {i}", line, names, parts)
    if "conflicts" in parts:
        for path, text in files.items():
            for i in conflict_lines(text):
                found.add("conflicts", f"{path}:{i}", "a merge-conflict marker")
    note = ""
    if "syntax" in parts:
        scripts = [(path, text) for path, text in files.items() if SCRIPT.search(path) and not WRAPPER.search(path)]
        note = f"; {len(scripts)} scripts read with {check_syntax(found, scripts)}"
    if "tests" in parts:
        check_tests(found, args.head)
    if "generated" in parts:
        check_generated(found)

    for line in found.lines:
        print(line)
    print(f"push: {len(history)} commits, {len(files)} files, {len(found.lines)} findings ({', '.join(parts)}){note}")
    return 1 if found.lines else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except CannotRun as err:
        print(f"push: the check could not run: {err}")
        sys.exit(2)
