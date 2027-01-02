# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Compare the ways into the app (B-404): the register of commands (src/data/command-register.js), the app's own lists of functions,
the command line and MCP (tools/dataspatium.py), Python and R in the app, the core's catalogue (python/ifc-model-ops/model-ops.json)
and the server's tools. It fails when

  a  a command lacks its Swedish or English text, its example, its answer or its tier;
  b  the page written from the register is not current (tools/commands.py --check);
  c  a function in one of the app's lists has neither a command (`covers` in the register) nor a line in tools/ways.json;
  d  an example does not fit the command's arguments;
  e  a name breaks the rule: English snake_case, a verb first, `cde_` before the verb for the server;
  f  a modelling operation cannot be reached as `model.<operation>`, or the app's copy of the catalogue is another;
  g  a shared command (presets/shared-commands.json) differs from the register, or is not there and not in the exceptions;
  h  a module that is not the interface's writes, no command comes to it, and tools/ways.json does not say why (as `module:<name>`, see writers).

tools/ways.json holds what has no command: `gaps`, each with its task and at most `most` functions, a number that only goes down (a
gap that has got its command is taken away and `most` lowered in the same change), and `by_hand`, what stays a matter for the
person, with the reason. A line for a function that no longer exists fails too, so the file cannot rot.

Usage, from the repository's root:

    python -I tools/check_ways.py                     a table of the ways and what each lacks
    python -I tools/check_ways.py --check             only what is wrong; exit 1 when something is
    python -I tools/check_ways.py --server <folder>   read the server's tools anew from its checkout and keep them in ways.json
"""
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WAYS = ROOT / "tools" / "ways.json"
SHARED = ROOT / "presets" / "shared-commands.json"
VERBS = {"add", "apply", "change", "check", "compare", "compute", "copy", "create", "delete", "describe", "export", "fetch", "find", "generate", "import", "list", "merge",
         "query", "read", "refresh", "render", "replay", "restore", "run", "search", "send", "start", "summarize", "suspect", "undo", "update"}
TIERS = {"documents", "bim-gis", "experimental"}


# What the wheel adds to the answer of a core read until the core gives it itself, by its name; the rest must be the core's own. Nothing since 1.164.0 (P-3042).
ADDED = {}
# The same of the rows of an answer's list, as (list, fields).
ADDED_ROWS = {}


def source(path):
    return (ROOT / path).read_text(encoding="utf-8")


def between(path, start, end):
    text = source(path)
    at = text.find(start)
    if at < 0:
        raise SystemExit(f"tools/check_ways.py: {path} no longer has {start!r}: tell the tool where the list is now")
    return text[at + len(start):text.index(end, at + len(start))]


def ids(text):
    return re.findall(r"\{ id: '([^']+)',", text)


def words(text):
    return re.findall(r"'([a-z][\w-]*)'", text)


def tool_names(path):
    return sorted(set(re.findall(r"\{\s*name: '([a-z_]+)', description:", source(path))))


def checks():
    text = between("src/ui/modes/kontrollera.js", "const entries = [", "].filter(")
    lands = re.search(r"\.\.\.\[([^\]]+)\]\.map\(\(c\) => \(\{ id: 'floor-area-' \+ c", text)
    return ids(text) + ["floor-area-" + c for c in (words(lands.group(1)) if lands else [])]


def internal_operations():
    found = []
    for path in sorted((ROOT / "src" / "data").glob("*.js")):
        text = path.read_text(encoding="utf-8")
        for m in re.finditer(r"id: (?:'(\w+)'|OP), group: '\w+',[^\n]*internal: true", text):
            found.append(m.group(1) or re.search(r"const OP = '(\w+)'", text).group(1))
    return found


def ai_tools(register):
    reads = set(register["model_reads"])
    names = {f.stem + "." + n for f in sorted((ROOT / "src" / "ai").glob("*-tools.js")) if f.stem != "write-tools" for n in tool_names(f"src/ai/{f.name}")}
    return sorted(n for n in names if not (n.startswith("model-tools.") and n.split(".")[1] in reads))


def functions(register):
    """The app's own lists of what a person can do, by the name of the list."""
    model = "src/ui/analysis/model-tools.js"
    return {
        "export": ids(between("src/io/export.js", "const FORMATS = [", "\n    ];")),
        "check": checks(),
        "kind-check": re.findall(r"\{ id: '(\w+)', title: 'kindcheck\.(\w+)", source("src/data/kind-checks.js")),
        "analysis-model": words(between(model, "const IFC_TOOLS = [", "]")),
        "ways": words(between("src/ui/bearbeta/ways-panel.js", "basic.select(t('ways.mode'), [", "]")),
        "energy-difference": re.findall(r"'(\w+)'", between("src/analysis/energy-difference.js", "const ENERGY = [", "]")),
        "analysis-drawing": words(between(model, "const DXF_TOOLS = [", "]")),
        "analysis-stats": words(between("src/analysis/stats.js", "const TOOLS = [", "]")),
        "analysis-geo": words(between("src/ui/analysis/geo-panel.js", "const TOOLS = [", "]")),
        "analysis-graph": words(between("src/ui/analysis/graph-panel.js", "const TOOLS = [", "]")),
        "analysis-images": words(between("src/ui/analysis/images-panel.js", "const TOOLS = [", "]")),
        "analysis-plan": words(between("src/ui/analysis/plan-panel.js", "const TOOLS = [", "]")),
        "analysis-text": words(between("src/ui/analysis/text-panel.js", "const TOOLS = [", "]")),
        "source": re.findall(r"\{ id: '(\w+)', icon:", between("src/ui/modes/inhamta.js", "const GROUPS = [", "\n    ];")),
        "new": ids(between("src/ui/datasets/new-dataset.js", "const ITEMS = [", "\n    ];")),
        "search": words(between("src/ui/modes/soka.js", "const TABS = [", "]")),
        "share": words(between("src/ui/modes/dela.js", "const TABS = [", "]")),
        "flow": re.findall(r"^        ([a-z]+): \{", between("src/data/flows.js", "const STEPS = {", "\n      };"), re.M),
        "draw": words(between("src/ui/bearbeta/model-tools.js", "const TOOLS = [", "...")),
        "sheet": sheet_settings(),
        "module": writers(),
        # What the person alone does with the log of an AI and while it works (P-2839, P-2840).
        "ai-work": [x for f in ("ai-work", "ai-log-view") for x in re.findall(r"'data-ai-([a-z-]+)': ''(?:, onClick| \}\))", source(f"src/ui/ai/{f}.js"))],
        "server": at_server(),
        # What opens the browser's own window for printing.
        "print": re.findall(r"'data-([a-z]+)-print': ''", source("src/ui/modes/visualisera.js")),
        "internal": internal_operations(),
        "ai": ai_tools(register),
    }


# What the interface does at a shared server, or at an outside viewing service, and no other list has, by the words in its code that do it.
AT_SERVER = {
    "compare": ("src/ui/bearbeta/model-compare.js", "opencde.versionDiff("),
    "trash": ("src/ui/datasets/server-trash.js", "trashContainer("),
    "reject": ("src/ui/bearbeta/proposals-card.js", "opencde.rejectProposal("),
    "approve": ("src/ui/bearbeta/proposals-card.js", "approveProposal("),
    "teams": ("src/ui/datasets/server-send.js", "containerTeams("),
    "large-model": ("src/ui/bearbeta/model-view.js", "geometry === 'server'"),
    "tiles": ("src/ui/viz/tiles-dialog.js", "via: state.via"),
    "national-interest": ("src/ui/kinds/site-sources-view.js", "interests.picture("),
}


def at_server():
    return [name for name, (path, words_of) in AT_SERVER.items() if words_of in source(path)]


FOLDERS = ("data", "analysis", "api", "docgen", "io", "viz")


def writers():
    """The modules that write to a dataset or to the app's own store and that no command comes to: those of src/data by their name, those
    of the other folders that hold functions (FOLDERS) with the folder before it (`viz/profile`). What a command comes to is
    every module that its own names, or that one of those names, the interface (src/ui) left out; a module that defines operations of
    Bearbeta is come to through apply_operation. A module that is come to may still do more than its command: this finds only what is
    wholly without."""
    modules = {}
    for path in (ROOT / "src").rglob("*.js"):
        code = re.sub(r"(?m)^\s*//.*$", "", re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S))
        name = re.search(r"\bD\.define\('([^']+)'", code)
        if name:
            modules[name.group(1)] = code
    reached = {n for n in modules if n.startswith("data/commands")}
    todo = list(reached)
    while todo:
        for name in re.findall(r"'([a-z][\w-]*(?:/[\w-]+)+)'", modules[todo.pop()]):
            if name in modules and name not in reached and not name.startswith("ui/"):
                reached.add(name)
                todo.append(name)
    data = r"\b(?:datasets|dsFiles)\.(create|createEmpty|createDataset|save|updateMeta|appendRows|replaceBytes|rebuild|snapshot|restoreVersion|remove|trash|importBytes)\(|\bengine\.(run|execMany|insertRows)\("
    writes = {"data": re.compile(data + r"|\bidb\.(set|put|save|delete)\w*\("), "": re.compile(data)}
    return sorted(n.removeprefix("data/") for n, code in modules.items() if n.split("/")[0] in FOLDERS and n not in reached
                  and writes["data" if n.startswith("data/") else ""].search(code) and "ops.define(" not in code)


def sheet_settings():
    """What a model's sheet and its title block can say: every setting the app reads of a drawing (data/model-drawings), and the block's fields."""
    drawing = between("src/data/model-drawings.js", "function drawingOf(d) {", "\n    }\n")
    return sorted(set(re.findall(r"\bd\.(\w+)", drawing))) + words(between("src/data/title-block.js", "const FIELDS = [", "]")) + ["logo"]


def flat(lists):
    return [f"{name}:{x if isinstance(x, str) else x[1] + '-' + x[0]}" for name, xs in lists.items() for x in xs]


def fits(schema, value, at="", loose=()):
    """What is wrong with a value, in the part of JSON Schema the commands use (as `check` in data/commands)."""
    kinds = schema.get("type") or []
    kinds = [kinds] if isinstance(kinds, str) else kinds
    got = "null" if value is None else "boolean" if isinstance(value, bool) else "integer" if isinstance(value, int) else "number" if isinstance(value, float) else "string" if isinstance(value, str) else "array" if isinstance(value, list) else "object"
    if kinds and got not in kinds and not (got == "integer" and "number" in kinds):
        return [] if at in loose and got in ("array", "object") else [f"{at or 'the arguments'} is {got}, not {' or '.join(kinds)}"]
    if schema.get("enum") and value is not None and value not in schema["enum"]:
        return [f"{at}: {value} is none of the values"]
    out = []
    if got == "object" and "properties" in schema:
        for name in schema.get("required", []):
            sub = schema["properties"][name].get("type") or []
            if name not in value and "null" not in sub:
                out.append(f"{at + '.' if at else ''}{name} is missing")
        for name, v in value.items():
            if name in schema["properties"]:
                out += fits(schema["properties"][name], v, (at + "." if at else "") + name, loose)
            elif schema.get("additionalProperties") is False:
                out.append(f"{at + '.' if at else ''}{name} is unknown")
    if got == "array" and "items" in schema:
        for i, v in enumerate(value):
            out += fits(schema["items"], v, f"{at}[{i}]", loose)
    return out


def named(name):
    parts = name.split("_")
    verb = parts[1] if parts[0] == "cde" and len(parts) > 1 else parts[0]
    return bool(re.fullmatch(r"[a-z][a-z0-9]*(_[a-z0-9]+)*", name)) and verb in VERBS


def text_problems(cmd, tier=True):
    out = [f"no {what}" for what, there in (("Swedish text", (cmd.get("summary") or {}).get("sv")), ("English text", (cmd.get("summary") or {}).get("en")), ("German text", not tier or (cmd.get("summary") or {}).get("de")),
                                           ("description", cmd.get("description")), ("answer (returns)", (cmd.get("returns") or {}).get("type")), ("example", isinstance(cmd.get("example"), dict))) if not there]
    if tier and cmd.get("tier") not in TIERS:
        out.append("no tier")
    if cmd.get("sends") and not (cmd.get("writes") and cmd.get("attended")):
        out.append("sends, so it must be writing and attended")
    return out


OWN = {"dataset", "check", "analysis", "arguments", "args", "tool", "limit"}


def address_problems(e):
    """What is missing in the post of a check or an analysis (src/data/check-register.js)."""
    out = [f"no {lang} summary" for lang in ("sv", "en", "de") if not (e["summary"].get(lang) or "").strip()]
    if not e["for"] or not e["covers"]:
        out.append("it says no kind it is for, or covers nothing")
    if set(e["needs"]) - {"net", "file", "python"}:
        out.append("needs is net, file or python")
    p = e["parameters"]
    if p.get("additionalProperties") is not False or p["required"] != list(p["properties"]):
        out.append("its arguments are not a strict schema")
    out += [f"the argument {n} lacks its words" for n, s in p["properties"].items() if not s.get("description") or not e["arguments_sv"].get(n)]
    return out


def server_tools(folder):
    """The names of the server's tools, read from its checkout; nothing in it is run or changed."""
    found = set()
    for path in sorted((Path(folder) / "opencde" / "mcp").glob("*.py")):
        text = path.read_text(encoding="utf-8", errors="replace")
        found |= set(re.findall(r"Tool\(\s*name=\"([a-z_]+)\"", text))
        if path.name == "write_tools.py":
            found |= set(re.findall(r"^        \"name\": \"([a-z_]+)\"", text, re.M)) - {"manage_changeset"}
        if path.name == "ifcmcp_tools.py":
            found |= set(re.findall(r"\"(ifc_[a-z_]+)\"", text))
    head = subprocess.run(["git", "-C", str(folder), "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    core = re.search(r'ifc-model-ops = \{[^}]*rev = "([^"]+)"', (Path(folder) / "pyproject.toml").read_text(encoding="utf-8"))
    return {"commit": head, "core": core.group(1) if core else "", "tools": sorted(found)}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    spec = importlib.util.spec_from_file_location("commands", ROOT / "tools" / "commands.py")
    pages = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pages)
    register = pages.read_register()
    commands = {c["name"]: c for c in register["commands"]}
    checks_of = pages.read_register(pages.CHECKS)["entries"]
    ways = json.loads(WAYS.read_text(encoding="utf-8"))
    if "--server" in sys.argv[1:]:
        ways["server"] = server_tools(sys.argv[sys.argv.index("--server") + 1])
        WAYS.write_text(json.dumps(ways, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    wrong = []

    # a, d, e: the texts, the examples and the names
    old = [o for c in commands.values() for o in c.get("replaces", [])]
    said = {lang: source(f"src/ui/i18n/{lang}.js") for lang in ("sv", "en", "de")}
    for name, c in commands.items():
        wrong += [f"a: {name}: {p}" for p in text_problems(c)]
        wrong += [f"a: {name}: no sentence for the approval (commands.do.{name}) in {lang}" for lang, text in said.items() if name != "apply_operation" and f"'commands.do.{name}'" not in text]
        wrong += [f"d: the example of {name}: {p}" for p in fits(c["parameters"], c.get("example") or {}, loose=c.get("json", []))]
        if not named(name):
            wrong.append(f"e: {name} breaks the rule for names (snake_case, a verb first; the verbs are in tools/check_ways.py)")
        if name in old:
            wrong.append(f"e: {name} is both a command and an old name")
    if len(commands) != len(register["commands"]) or len(set(old)) != len(old):
        wrong.append("e: a name stands twice in the register")

    # b: the page
    run = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "commands.py"), "--check"], capture_output=True)
    if run.returncode:
        wrong.append("b: " + (run.stdout + run.stderr).decode("utf-8", "replace").strip())

    # c: every function has a command or a line that says why not
    have = flat(functions(register))
    empty = [n for n, xs in functions(register).items() if not xs]
    wrong += [f"c: the list {n} reads empty: tell the tool where it is now" for n in empty]
    covered = {}
    for name, c in commands.items():
        for f in c.get("covers", []):
            covered[f] = name
            if f not in have:
                wrong.append(f"c: {name} covers {f}, which the app no longer has")
    # A sheet's settings are told by a table of their own, so that a program learns how each is written.
    table = between("src/data/sheet-settings.js", "const SETTINGS = {", "\n    };")
    told = {m for m in re.findall(r"(?:^\s*|\], )(\w+): \[", table, re.M)}
    own = set(words(between("src/data/sheet-settings.js", "const OWN = [", "]")))
    read = set(sheet_settings()) - set(words(between("src/data/title-block.js", "const FIELDS = [", "]"))) - {"logo"}
    wrong += [f"c: src/data/sheet-settings.js lacks the sheet's setting {x}" for x in sorted(read - told - own)] + [f"c: src/data/sheet-settings.js has {x}, which no sheet has" for x in sorted(told - read)]
    # The checks and analyses are commands by their addresses: their texts, arguments and examples are held to the same rules.
    seen = set()
    for e in checks_of:
        name = e["address"]
        if not re.fullmatch(r"(check|analysis)\.[a-z][a-z0-9_]*", name) or name in seen:
            wrong.append(f"e: {name} is no address of a check or an analysis, or stands twice")
        seen.add(name)
        args = e["parameters"]["properties"]
        wrong += [f"a: {name}: {p}" for p in address_problems(e)]
        wrong += [f"d: the example of {name}: {p}" for p in fits(e["parameters"], e.get("example") or {})]
        if set(args) & (OWN | {"note"}):
            wrong.append(f"e: {name} has an argument with a name the address uses: {', '.join(sorted(set(args) & (OWN | {'note'})))}")
        for f in e["covers"]:
            if f in covered:
                wrong.append(f"c: {f} is covered by both {covered[f]} and {name}")
            covered[f] = name
            if f not in have:
                wrong.append(f"c: {name} covers {f}, which the app no longer has")
    said = {}
    for part in ("gaps", "by_hand"):
        for g in ways[part]:
            if not g.get("reason") or (part == "gaps" and not re.fullmatch(r"P-\d+", g.get("task", ""))):
                wrong.append(f"c: a line in {part} has no reason or no task: {str(g)[:80]}")
            for f in g["functions"]:
                if f in said:
                    wrong.append(f"c: {f} stands twice in tools/ways.json")
                said[f] = part
                if f not in have and not f.startswith("shared:"):
                    wrong.append(f"c: {f} in tools/ways.json is not in the app any more: take the line away")
                if f in covered:
                    wrong.append(f"c: {f} has got the command {covered[f]}: take it out of tools/ways.json and lower most")
            if part == "gaps" and len(g["functions"]) != g["most"]:
                wrong.append(f"c: {g['task']} has {len(g['functions'])} functions without a command and most is {g['most']}: " + ("give the new function its command" if len(g["functions"]) > g["most"] else "lower most"))
    # What waits only shrinks: raising `most` in the change that adds a function does not let it through. A list the tool did not
    # read on main (a wider look) may bring its own; a shallow checkout, which has no main to compare with, skips this.
    main = subprocess.run(["git", "-C", str(ROOT), "show", "origin/main:tools/ways.json"], capture_output=True)
    if main.returncode == 0:
        before = json.loads(main.stdout.decode("utf-8"))
        known = {f for part in ("gaps", "by_hand") for g in before[part] for f in g["functions"]}
        lists = {f.split(":")[0] for f in known}
        wrong += [f"c: {f} is new and waits in tools/ways.json: a new function has its command from the start (B-404)" for f, part in said.items()
                  if part == "gaps" and f not in known and f.split(":")[0] in lists]
    for f in have:
        if f not in covered and f not in said:
            wrong.append(f"c: {f} has no command: give it one in src/data/command-register.js (covers), or a line with the reason in tools/ways.json")

    # f: the core's catalogue
    raw = json.loads(source("python/ifc-model-ops/model-ops.json"))
    core = [o["name"] for o in raw["operations"]]
    app = source("src/ai/model-ops.js")
    mine = re.search(r'const VERSION = "([^"]+)"', app)
    if not mine or mine.group(1) != raw["catalogue"]:
        wrong.append("f: src/ai/model-ops.js is of another catalogue than python/ifc-model-ops: run python -I tools/model_ops.py")
    taken = {"dataset", "note", "tool", "arguments", "args"}
    # Approving and signing are the person's: an operation that does either stands in ai/person-only, so that no AI reaches it.
    persons = re.search(r"const OPERATIONS = \[([^\]]*)\]", source("src/ai/person-only.js"))
    persons = set(re.findall(r"'([a-z_]+)'", persons.group(1))) if persons else set()
    for o in raw["operations"]:
        first = re.split(r"(?<=[.!?:])\s", o.get("description") or (o.get("tool") or {}).get("description") or "")[0]
        if o["name"] not in persons and re.search(r"[Aa]pprov|\b[Ss]ign(?:s|ed|ing|ature|atures|-off)?\b", o["name"].replace("_", " ") + " " + first):
            wrong.append(f"f: model.{o['name']} approves or signs: put it in OPERATIONS in src/ai/person-only.js, so that no AI reaches it")
    wrong += [f"f: {name} in src/ai/person-only.js is no operation of the core" for name in persons - {o["name"] for o in raw["operations"]}]
    for o in raw["operations"]:
        tool = (o.get("tool") or {}).get("name") or o["name"]
        if not re.search(r'"name": "%s"' % re.escape(tool), app):
            wrong.append(f"f: model.{o['name']} is not among the app's write tools")
        clash = taken & set((o.get("tool") or {}).get("properties") or {})
        if clash:
            wrong.append(f"f: model.{o['name']} has an argument with a name the address uses: {', '.join(sorted(clash))}")
    # The core's reads are commands by their own names, with a dataset for the model and the core's own answer.
    for r in raw.get("reads", []):
        got = commands.get(r["name"])
        if not got:
            wrong.append(f"f: the core reads {r['name']}, and the register has no such command")
            continue
        want = {} if r["takes"] == "versions" else {"dataset": {}}
        # read_flat_sources: the core takes the files by path; the app finds them itself among the workspace's models, by the names the steps gave (P-3340).
        want.update({k: v for k, v in r["tool"]["properties"].items() if (r["name"], k) != ("read_flat_sources", "libraries")})
        plain = lambda props: {k: {x: y for x, y in v.items() if x != "description"} for k, v in props.items() if k != "dataset"}
        if set(want) != set(got["parameters"]["properties"]) or plain(want) != plain(got["parameters"]["properties"]):
            wrong.append(f"f: {r['name']} does not take the core's arguments")
        more = ADDED.get(r["name"], set())
        answer = got["returns"]
        if r["name"] in ADDED_ROWS:
            rows, extra = ADDED_ROWS[r["name"]]
            answer = json.loads(json.dumps(answer))
            row = answer["properties"][rows]["items"]
            if extra & set(r["returns"]["properties"][rows]["items"]["properties"]) or extra - set(row["properties"]):
                wrong.append(f"f: {', '.join(sorted(extra))} in the {rows} of {r['name']}: the core has it itself now, or the register lacks it")
            row["properties"] = {k: v for k, v in row["properties"].items() if k not in extra}
            row["required"] = [k for k in row["required"] if k not in extra]
        own, asked = answer.get("properties") or {}, answer.get("required") or []
        core_has = more & set(r["returns"].get("properties") or {})
        if core_has:
            wrong.append(f"f: the core answers {', '.join(sorted(core_has))} in {r['name']} itself now: take it out of ADDED")
        if more - set(own) or dict(answer, properties={k: v for k, v in own.items() if k not in more}, required=[k for k in asked if k not in more]) != r["returns"]:
            wrong.append(f"f: the answer of {r['name']} is not the core's")
    both = set(core) & set(register["model_reads"])
    if both:
        wrong.append("f: both an operation and a read tool: " + ", ".join(sorted(both)))

    # g: what the app and the server share
    shared = json.loads(SHARED.read_text(encoding="utf-8"))
    for c in shared["commands"]:
        wrong += [f"g: {c['name']}: {p}" for p in text_problems(c, tier=False)]
        if not named(c["name"]):
            wrong.append(f"g: {c['name']} breaks the rule for names")
        got = commands.get(c["name"])
        if not got:
            if "shared:" + c["name"] not in said:
                wrong.append(f"g: {c['name']} of presets/shared-commands.json is not in the register")
            continue
        if "shared:" + c["name"] in said:
            wrong.append(f"g: {c['name']} is in the register: take shared:{c['name']} out of tools/ways.json and lower most")
        want = dict(c["where"]["app"]["properties"], **c["parameters"]["properties"])
        if set(want) != set(got["parameters"]["properties"]):
            wrong.append(f"g: {c['name']} takes {', '.join(sorted(got['parameters']['properties']))}, and the shared file says {', '.join(sorted(want))}")
        if json.dumps(c["returns"], sort_keys=True) != json.dumps(got["returns"], sort_keys=True):
            wrong.append(f"g: the answer of {c['name']} is not the shared file's")

    # the languages in the app: dm_run is one way to every command, so it is there or it is a gap
    for way, path in (("Python", "python/dataspatium.py"), ("R", "r/dataspatium.R")):
        there = re.search(r"^(?:async def dm_run|def dm_run|dm_run <- function)", source(path), re.M)
        if not there and way not in ways["without_dm_run"]:
            wrong.append(f"h: {way} has no dm_run")
        if there and way in ways["without_dm_run"]:
            wrong.append(f"h: {way} has dm_run: take it out of without_dm_run in tools/ways.json")

    for line in wrong:
        print("ways: " + line)
    gaps = sum(len(g["functions"]) for g in ways["gaps"])
    if "--check" not in sys.argv[1:]:
        server = set(ways["server"]["tools"])
        print(f"The register: {len(commands)} commands ({sum(c['writes'] for c in commands.values())} write, {sum(bool(c.get('sends')) for c in commands.values())} send), {len(old)} old names understood")
        print("The command line and MCP: all of them, from the register")
        for way in ("Python", "R"):
            print(f"{way} in the app: " + ("no dm_run yet (P-2764)" if way in ways["without_dm_run"] else "all of them, by dm_run"))
        print(f"The core {raw['catalogue']}: {len(core)} operations, each as model.<operation>, and {len(register['model_reads'])} read tools")
        version = re.search(r'^__version__ = "([^"]+)"', source("python/ifc-model-ops/ifc_model_ops.py"), re.M)
        print(f"The server ({ways['server']['commit']}): the core's operations from its catalogue at {ways['server']['core']} (the app's copy is v{version.group(1) if version else '?'}), and {len(server - set(core))} tools of its own, {len(server & set(commands))} of them named as a command here")
        print("Shared: " + ", ".join(f"{c['name']} (app {'yes' if c['name'] in commands else 'no'}, server {'yes' if c['name'] in server else 'no'})" for c in shared["commands"]))
        print(f"The app's own functions: {len(have)}, {len([f for f in have if f in covered])} with a command, {gaps} waiting, {sum(len(g['functions']) for g in ways['by_hand'])} by hand")
        for g in ways["gaps"]:
            print(f"  {g['task']}: {len(g['functions'])} ({g['reason']})")
    print(f"ways: {len(commands)} commands, {len(have)} functions, {gaps} without a command, {len(wrong)} wrong")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
