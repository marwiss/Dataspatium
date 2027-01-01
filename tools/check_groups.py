#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks the start list and the groups of scripts in src/boot.js against every file's Dataspatium.define.

The app loads the start list (`full`, with the language files) at start and each group of `GROUPS` the first time it is used
(Dataspatium.loadGroup / Dataspatium.ensure). This fails when:
  - a file is in no list, in two lists, or listed but missing; a group is named twice or needs a group that is not earlier;
  - a module depends (define's list) on a module that is neither in the start list nor in its own group or a group it needs;
  - a module requires one at run time (D.require, D.has, and the module names that data/workspace and io/url-import look up)
    that is not loaded with it, unless its file awaits the very group that module is in (D.ensure([...]) or D.loadGroup('...')
    naming it anywhere in the file), or the group is surely loaded where it is required: inside D.ensure([...], then) or a
    .then(...) on it, or later in the same function than an awaited D.ensure or a ready('<group>') guard (which returns until
    the group is loaded), each with the groups that group needs; a function whose every call is such a place counts too, and
    awaiting a function of the file that itself always awaits or returns the load (`const family = () => D.ensure([...])`) is awaiting the group,
    also as one of those in Promise.all; one that returns nothing when it loads nothing counts past `if (!x) return` on what it gave; what
    is given to a function that hands it on as the load's `then` (`const ready = (fn) => D.ensure([...], fn)`) runs with the group; and `if (!sourcesReady()) return` is a guard where that function is one. The
    places are found by matching brackets with comments, strings and regular expressions blanked, a heuristic. A D.has('...') is
    itself the question whether the module is there, so it is never wrong, and a D.require that follows a D.has of the same
    module within GUARD characters does without it when it is not loaded;
  - a module is required after an await that only a condition reaches (`if (x) await D.ensure([...])`, `x && await ...`): past the branch
    the group counts as not loaded, also when the same condition is asked for again, since nothing keeps the two alike;
  - modules depend (define's lists) on each other in a ring, which the registry refuses when the first of them is required; a
    D.require inside a function that runs later is the way out of one, and is not counted;
  - the start list has a file that FORBIDDEN names (what the start must never load);
  - a module of the mobile page (MOBILE) depends on a module that is not in MOBILE.
The requires whose file awaits the group somewhere, but not where they stand, are counted apart and listed with -v: each rests on a
load in another function (a button drawn only once the group has come, a list filled through it), which a person has to check.
Run from the repo root: python tools/check_groups.py (exit code 0 when everything holds; -v lists the awaited requires too).
"""
from __future__ import annotations

import glob
import io
import os
import re
import sys

BOOT = 'src/boot.js'
# Page scripts that the pages load themselves, not through the boot loader's lists.
PAGE_SCRIPTS = {'src/boot.js', 'src/start.js', 'src/mobile/start.js', 'src/mobile/profile.js'}
# What may take engines/ifc itself: the module round it, the 3D view, and what only asks which engine is chosen or chooses it.
RAW_ENGINE = {'src/engines/ifc/ifc-engine.js', 'src/engines/ifc/ifc-said.js', 'src/viz/model-draw.js', 'src/viz/model-sheets.js', 'src/ui/settings/network-card.js'}
# What the start list must never have (a folder ends in /): the modes of the groups and the folders only groups use. It grows as
# parts of the start move to groups (PLAN 4).
FORBIDDEN = [
    'src/ui/modes/soka.js', 'src/ui/modes/bearbeta.js', 'src/ui/modes/rita.js', 'src/ui/modes/dataset-host.js', 'src/ui/modes/kontrollera.js', 'src/ui/modes/analysera.js',
    'src/ui/modes/visualisera.js', 'src/ui/modes/exportera.js', 'src/ui/modes/dela.js',
    'src/ui/analysis/', 'src/ui/assistant/', 'src/ui/docs/', 'src/ui/viz/', 'src/mobile/',
    # The families of the sources and what fetches through them (the group families, PLAN 4 step 5), and the guides (sources).
    'src/api/families/', 'src/api/runner.js', 'src/api/parsers.js', 'src/api/pagination.js',
    'src/data/model-server.js', 'src/engines/gltf.js', 'src/ui/api/merge-dialog.js', 'src/ui/bearbeta/model-issues.js', 'src/ui/guides/',
    # The importers and what reads through them (the groups plan and import, PLAN 4 step 6); io/import stays at start.
    'src/io/importers/', 'src/io/import-pipeline.js', 'src/io/sniff.js', 'src/io/datapackage.js', 'src/io/file-sense.js',
    'src/api/jsonstat.js', 'src/api/sdmx.js', 'src/data/plan-delivery.js', 'src/data/plan-new.js',
    # What the start loads only on first use (F138 a, PLAN 4): the handbook; the issues, a dataset's cards, a new model and OCR.
    'src/ui/help/', 'src/platform/updates.js',
    'src/ai/', 'src/ui/bearbeta/', 'src/engines/ocr/', 'src/data/bcf-xml.js', 'src/data/issues.js', 'src/data/ifc-validation.js', 'src/data/ids-lint.js',
    'src/ui/kinds/insight-cards.js', 'src/ui/kinds/dataset-picture.js', 'src/ui/kinds/federated-card.js', 'src/ui/kinds/check-list.js', 'src/ui/kinds/health-card.js', 'src/ui/kinds/design-card.js', 'src/ui/kinds/cloud-card.js', 'src/ui/kinds/drawing-diff-card.js', 'src/ui/kinds/rooms-card.js', 'src/ui/kinds/network-card.js', 'src/ui/kinds/network-mends.js', 'src/analysis/network-mends.js', 'src/ui/share/defect-send.js', 'src/ui/kinds/defects-card.js', 'src/ui/kinds/comment-block.js',
    'src/ui/kinds/provenance-view.js', 'src/ui/kinds/ocr-dialog.js', 'src/data/provenance.js', 'src/data/kind-health.js',
    'src/analysis/federated.js', 'src/analysis/model-health.js', 'src/analysis/design-core.js', 'src/analysis/cloud-core.js', 'src/analysis/cloud-checks.js', 'src/analysis/drawing-diff.js', 'src/analysis/design-checks.js', 'src/analysis/rule-geometry.js', 'src/analysis/room-checks.js', 'src/analysis/network-checks.js', 'src/analysis/run-measures.js', 'src/analysis/flow-balance.js', 'src/analysis/air-flow.js', 'src/analysis/pressure-core.js', 'src/analysis/pressure-drop.js', 'src/analysis/defects.js', 'src/analysis/defect-issues.js', 'src/analysis/clash.js', 'src/analysis/clash-triage.js', 'src/analysis/clash-matrix.js', 'src/data/ifc-new.js', 'src/data/ocr.js',
    # The exports that follow what a dataset is.
    'src/io/export-kinds.js', 'src/io/exporters/', 'src/docgen/quality.js',
    # What draws (draw), the documents and notebooks (docgen), and the flows with the commands (flows).
    'src/viz/vega-builder.js', 'src/viz/vega-render.js', 'src/viz/d3-templates.js', 'src/viz/graph-draw.js', 'src/viz/model-draw.js',
    'src/viz/render.js', 'src/viz/plotly.js', 'src/viz/code-charts.js', 'src/viz/batch.js', 'src/viz/pptx.js', 'src/viz/dashboards.js',
    'src/viz/suggest.js', 'src/engines/ifc/', 'src/analysis/clash-core.js', 'src/analysis/model.js', 'src/docgen/template.js',
    'src/docgen/builders.js', 'src/docgen/builders-office.js', 'src/docgen/findings.js', 'src/docgen/generate.js',
    'src/analysis/notebooks.js', 'src/analysis/climate.js', 'src/analysis/starters.js', 'src/data/flows.js', 'src/data/conditions.js',
    'src/data/commands.js', 'src/ui/flows/',
    # A model's files (model), a plan (plan), the operations and recipes (recipes), the field (field), the review (share), the library.
    'src/data/ifc-step.js', 'src/data/ifc-step-client.js', 'src/data/body-mouths.js', 'src/data/ifc-shape.js', 'src/data/ifc-surfaces.js', 'src/data/dxf.js', 'src/data/dxf-client.js', 'src/data/dxf-more.js', 'src/data/dxf-file.js', 'src/data/model-size.js', 'src/data/model.js', 'src/data/model-surfaces.js', 'src/data/ifc-merge.js', 'src/data/ifc-merge-client.js', 'src/data/ifc-edit.js', 'src/data/plan.js', 'src/data/plan-nordic.js', 'src/data/plan-catalog.js',
    'src/data/plan-links.js', 'src/viz/plan-map.js', 'src/data/regex-syntax.js', 'src/analysis/regex.js', 'src/data/operations.js',
    'src/data/operations-extra.js', 'src/data/operations-regex.js', 'src/data/operations-timeseries.js', 'src/data/operations-kinds.js',
    'src/data/code-steps.js', 'src/data/ifc-ops.js', 'src/data/models.js', 'src/data/plan-edit.js', 'src/data/recipes.js', 'src/data/undo-keep.js', 'src/data/derive.js',
    'src/data/profile.js', 'src/data/rules.js', 'src/data/field-collect.js', 'src/data/layer-new.js', 'src/ui/field/', 'src/data/share-scan.js',
    'src/ui/share/review.js', 'src/data/library.js', 'src/ui/library/',
    # The R and Python engines with their bridges (engines).
    'src/engines/r/', 'src/engines/python/', 'src/data/r-bridge.js', 'src/data/python-bridge.js',
    # The maps (maps).
    'src/viz/leaflet.js', 'src/viz/orthophotos.js', 'src/data/facets.js', 'src/data/spatial-search.js', 'src/data/protected-columns.js',
    # The sources' requests, sign-in, files and heights (api), and the code lists and DCAT of a dataset's page (cards).
    'src/api/http.js', 'src/api/auth.js', 'src/api/file-host.js', 'src/api/files.js', 'src/api/heights.js', 'src/api/graph-source.js', 'src/ui/api/auth-panel.js',
    'src/data/codelists.js', 'src/data/dcat.js',
    # A graph's nodes, edges and exchange formats (graph).
    'src/data/graph.js',
]
PATH = re.compile(r"'((?:src|vendor|presets|tests)/[^']+\.js)'")
DEFINE = re.compile(r"(?<![\w$])(?:D|Dataspatium|globalThis\.Dataspatium)\.define\(\s*'([^']+)'\s*,\s*(\[[^\]]*\])?", re.S)
REQUIRE = re.compile(r"(?<![\w$.])(?:D|Dataspatium|globalThis\.Dataspatium)\.(require|has)\(\s*'([^']+)'\s*\)")
# Module names looked up through a helper or a table (data/workspace's optional() and importKind(), io/url-import's FORMAT_MODULES).
LOOKUP = re.compile(r"(?:\boptional\(\s*'([^']+)'\s*\)|\bimportKind\([^,]+,\s*'([^']+)'|\bmodule:\s*'([^']+)')")
ENSURE = re.compile(r"(?<![\w$])(?:D|Dataspatium)\.(?:ensure|loadGroup)\(\s*(\[[^\]]*\]|'[^']*')")
# A look at whether the group is loaded (platform/registry's groups.loaded), before the require in the same function.
LOADED = re.compile(r"(?<![\w$])(?:D|Dataspatium)\.groups\.loaded\(\s*'([^']+)'\s*\)")
# A guard that returns until the group is loaded and draws again once it is (ui/datasets/new-dataset's ready('<group>')).
READY = re.compile(r"(?<![\w$.])ready\(\s*'([^']+)'\s*\)")
GROUP = re.compile(r"\{\s*name:\s*'([^']+)',\s*needs:\s*\[([^\]]*)\],\s*scripts:\s*\[([^\]]*)\]\s*\}", re.S)
# Words after which a / starts a regular expression, and before a ( that make the next { a statement's block, not a function's.
REGEX_AFTER = {'return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw', 'else', 'do', 'yield', 'await', 'instanceof', 'new'}
CONTROL = {'if', 'for', 'while', 'switch', 'catch', 'with', 'return', 'typeof', 'await', 'in', 'of', 'new', 'void'}
# The same guard with what loads the group given to it (ui/modes/inhamta's groupReady('<group>', load)), and one inside a function of its own.
GROUP_READY = re.compile(r"(?<![\w$.])groupReady\(\s*'([^']+)'")
LEAVES = re.compile(r"(?<![\w$.])return(?![\w$])")
# How many callers deep a require in a helper is credited with the groups awaited where the helper is called.
CALLER_DEPTH = 3
# How far after a D.has('x') a D.require('x') counts as guarded by it.
GUARD = 700


def read(path: str) -> str:
    return io.open(path, encoding='utf-8').read()


def mask(text: str) -> str:
    """The text with the insides of comments, strings, template text and regular expressions blanked (same length, newlines kept),
    so that brackets can be matched; the code inside a template's ${...} is kept."""
    out = list(text)
    n = len(text)
    i = 0
    braces = [0]  # open { per level; a new level starts in each ${ of a template
    last = ''  # the last significant code character, or the last word

    def blank(a: int, b: int) -> None:
        for k in range(a, b):
            if out[k] != '\n':
                out[k] = ' '

    def template(i: int) -> int:
        """Blank template text from i (after the backtick) to the closing backtick or a ${; returns where code resumes."""
        start = i
        while i < n:
            c = text[i]
            if c == '\\':
                i += 2
                continue
            if c == '`':
                blank(start, i)
                return i + 1
            if c == '$' and i + 1 < n and text[i + 1] == '{':
                blank(start, i)
                braces.append(0)
                return i + 2
            i += 1
        blank(start, n)
        return n

    while i < n:
        c = text[i]
        if c in ' \t\r\n':
            i += 1
            continue
        if text.startswith('//', i):
            j = text.find('\n', i)
            j = n if j < 0 else j
            blank(i, j)
            i = j
            continue
        if text.startswith('/*', i):
            j = text.find('*/', i + 2)
            j = n if j < 0 else j + 2
            blank(i, j)
            i = j
            continue
        if c in '\'"':
            j = i + 1
            while j < n and text[j] != c and text[j] != '\n':
                j += 2 if text[j] == '\\' else 1
            blank(i + 1, min(j, n))
            i = j + 1
            last = c
            continue
        if c == '`':
            i = template(i + 1)
            last = '`'
            continue
        if c == '/' and (last == '' or last in '(,=:[!&|?{};+-*%<>~^' or last in REGEX_AFTER):
            j = i + 1
            klass = False
            while j < n and text[j] != '\n':
                if text[j] == '\\':
                    j += 2
                    continue
                if text[j] == '[':
                    klass = True
                elif text[j] == ']':
                    klass = False
                elif text[j] == '/' and not klass:
                    break
                j += 1
            if j < n and text[j] == '/':
                blank(i + 1, j)
                i = j + 1
                last = '/'
                continue
        if c == '{':
            braces[-1] += 1
        elif c == '}':
            if braces[-1] == 0 and len(braces) > 1:
                braces.pop()
                i = template(i + 1)
                last = '`'
                continue
            braces[-1] -= 1
        m = re.match(r'[\w$]+', text[i:i + 64])
        if m:
            last = m.group(0)
            i += len(last)
            continue
        last = c
        i += 1
    return ''.join(out)


class Shape:
    """Where a file's brackets open and close, and which { blocks are function bodies (a heuristic on the masked text)."""

    def __init__(self, text: str):
        self.text = text
        self.code = mask(text)
        self.close: dict[int, int] = {}  # an opening ( [ { at i -> its closing bracket
        self.open: dict[int, int] = {}  # and back
        stack = []
        for i, c in enumerate(self.code):
            if c in '([{':
                stack.append(i)
            elif c in ')]}' and stack:
                o = stack.pop()
                self.close[o] = i
                self.open[i] = o
        self.sometimes = []  # (from, to, groups): where a group is loaded only when a condition held (branch_end)
        self.functions = []  # (start, end, name) of each function body
        for a, b in self.close.items():
            if self.code[a] == '{':
                name = self.function_name(a)
                if name is not None:
                    self.functions.append((a, b, name))
        self.functions.sort()

    def function_name(self, a: int) -> str | None:
        """The name of the function whose body opens at a ('' when it has none); None when the block is not a function's body."""
        before = self.code[max(0, a - 400):a].rstrip()
        if before.endswith('=>'):
            m = re.search(r'(?:([\w$]+)\s*[=:]\s*)?(?:async\s*)?(?:\([^()]*\)|[\w$]+)\s*=>$', before)
            return (m.group(1) or '') if m else ''
        if not before.endswith(')'):
            return None
        opening = self.open.get(a - (len(self.code[max(0, a - 400):a]) - len(before)) - 1)
        if opening is None:
            return None
        m = re.search(r'(function\s*\*?\s*)?([\w$]*)\s*$', self.code[max(0, opening - 200):opening])
        word = m.group(2)
        if word in CONTROL:
            return None
        if m.group(1):
            return word
        if not word:
            return None
        return word  # a method: name(...) {

    def function_at(self, pos: int) -> tuple[int, int, str] | None:
        """The innermost function body around pos."""
        found = None
        for f in self.functions:
            if f[0] > pos:
                break
            if f[1] > pos:
                found = f
        return found


def left_without(code: str, said: str, end: int) -> bool:
    """Whether what `said` begins to keep (`const x = ... await f(...)`, its call closing at end) is asked for next, and left when there is none."""
    name = re.match(r'\s*(?:const|let)\s+([\w$]+)\s*=', said)
    return bool(name) and bool(re.match(r'\s*;\s*if\s*\(\s*!%s(?:\s*\|\|[^{};]*)?\)\s*\{?\s*(?:return|continue|throw)(?![\w$])' % re.escape(name.group(1)), code[end + 1:end + 200]))


def branch_end(shape: Shape, pos: int, end: int, groups: set[str], closure: dict[str, set[str]]) -> int | None:
    """How far what is awaited at pos (its call ends at end) is surely loaded, when it is awaited only sometimes: the end of the innermost
    branch it stands in (an if, else, loop, case or catch, with braces or without, or what follows && || ?? and ?); None when nothing
    decides about it. An if that asks whether the group, or a module, is there already (D.groups.loaded, D.has) decides nothing: past it the
    group is loaded either way. A try is no branch: its await fails or loads."""
    code, text = shape.code, shape.text
    f = shape.function_at(pos)
    low = f[0] if f else 0

    def asks(opening: int) -> bool:
        said = text[opening:shape.close.get(opening, opening) + 1]
        m = re.fullmatch(r"\(\s*!\s*D\.(has|groups\.loaded)\(\s*'([^']+)'\s*\)\s*\)", said)
        return bool(m) and (m.group(1) == 'has' or groups <= closure.get(m.group(2), set()))

    def headed(at: int) -> bool:
        """Whether what begins at `at` is a branch: it follows else, or the brackets of an if or a loop that does not ask for the group."""
        before = code[low:at].rstrip()
        if re.search(r'(?<![\w$.])(?:else|do)$', before):
            return True
        if not before.endswith(')'):
            return False
        opening = shape.open.get(low + len(before) - 1)
        if opening is None:
            return False
        word = re.search(r'(?<![\w$.])(if|for|while|switch|catch)\s*(?:await\s*)?$', code[max(0, opening - 20):opening])
        return bool(word) and not (word.group(1) == 'if' and asks(opening))

    # The statement that awaits: back to the ; { or } before it, over closed brackets.
    i = pos - 1
    ends = []
    while i > low:
        c = code[i]
        if c in ')]}' and i in shape.open:
            after = re.search(r'\S{1,20}', code[i + 1:pos + 20])  # what follows the block, past comments
            if c == '}' and after and re.match(r'[\w$({\[]', after.group(0)) and not re.match(r'(?:instanceof|in)\b', after.group(0)):
                break
            i = shape.open[i] - 1
            continue
        if c in ';{':
            break
        i -= 1
    begin = i + 1
    said = code[begin:pos]
    stop = end + 1
    while stop < len(code) and code[stop] not in ';}\n':
        stop = shape.close.get(stop, stop) + 1
    head = re.match(r'\s*(?:else\s+)?(?:if|for|while)\s*(?=\()|\s*else\b', said)
    if head:
        o = begin + head.end()
        inside = code[o:o + 1] == '(' and shape.close.get(o, 0) > pos  # the await stands in the condition itself
        if not inside and not (code[o:o + 1] == '(' and asks(o) and 'else' not in head.group(0)):
            ends.append(stop)
    # `const c = at && await signedIn(at); if (!c) return;` goes on only when it was awaited.
    if re.search(r'&&|\|\||\?\?|\?(?!\.)', re.sub(r'\([^()]*\)', '', said)) and not (re.search(r'&&\s*(?:await\s*)?$', said) and '||' not in said and left_without(code, said, end)):
        ends.append(end + 1)
    # The blocks around it, out to the function.
    around = sorted((a, b) for a, b in shape.close.items() if code[a] == '{' and low < a < pos < b)
    for a, b in around:
        if headed(a):
            ends.append(b)
    return min(ends) if ends else None


def awaited(shape: Shape, pos: int, end: int) -> tuple[int, int] | None:
    """Where the call at pos (its bracket closes at end) is awaited: itself, or the `await Promise.all([...])` it is one of; None when it is not."""
    code = shape.code
    if re.search(r'(?<![\w$])await\s*$', code[max(0, pos - 40):pos]):
        return pos, end
    around = max((a for a, b in shape.close.items() if a < pos and b > end), default=None)
    if around is None or code[around] != '[':
        return None
    m = re.search(r'(?<![\w$])await\s+(Promise\.all\()\s*$', code[max(0, around - 60):around])
    # Only what is one of the list as it stands: `x ? D.ensure(...) : null` may load nothing.
    before, after = code[around + 1:pos].rstrip(), code[end + 1:shape.close[around]].lstrip()
    if not m or not (before == '' or before.endswith(',')) or not (after == '' or after.startswith((',', '.'))):
        return None
    start = max(0, around - 60) + m.start(1)
    return start, shape.close.get(start + len('Promise.all'), shape.close[around])


def loaders(shape: Shape, closure: dict[str, set[str]]) -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    """The functions of the file that load groups and are done when they are loaded, with the groups: an arrow that is D.ensure([...]) or
    another such function, and a body that awaits or returns it whatever happens, with no return before it. A name given to two functions
    in the file is left out, since a call does not say which of them it means. The second are those with returns of nothing before the load."""
    text, code = shape.text, shape.code
    out: dict[str, set[str]] = {}
    nothing: dict[str, set[str]] = {}

    def once(name: str) -> bool:
        return len(re.findall(r'(?:function\s*\*?\s*|(?:const|let|var)\s+)%s(?![\w$])' % re.escape(name), code)) == 1

    def loads(at: int) -> set[str]:
        """The groups that the call standing at `at` loads."""
        m = ENSURE.match(text, at)
        if m:
            return set().union(*(closure.get(g, set()) for g in re.findall(r"'([^']+)'", m.group(1))))
        m = re.match(r'([\w$]+)\(', code[at:at + 60])
        return out.get(m.group(1), set()) if m else set()

    calls = re.compile(r'(?<![\w$.])(?:(?:D|Dataspatium)\.(?:ensure|loadGroup)|[\w$]+)\(')
    for _ in range(3):  # a loader that rests on another
        for m in re.finditer(r'(?<![\w$.])(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^()]*\)|[\w$]+)\s*=>\s*(?=[\w$])', code):
            if once(m.group(1)) and calls.match(code, m.end()):
                got = loads(m.end())
                end = shape.close.get(code.index('(', m.end()), 0)
                if got and re.match(r'\s*[;,)\n]', code[end + 1:end + 20]):
                    out[m.group(1)] = got
        for a, b, name in shape.functions:
            if not name or not once(name):
                continue
            got: set[str] = set()
            some: set[str] = set()
            for m in calls.finditer(code, a, b):
                here = loads(m.start())
                if not here or shape.function_at(m.start()) != (a, b, name):
                    continue
                end = shape.close.get(m.end() - 1, b)
                given = re.search(r'(?<![\w$])return\s*$', code[a:m.start()])
                where = (m.start(), end) if given else awaited(shape, m.start(), end)
                first = m.start() - len(given.group(0)) if given else m.start()
                early = [r.end() for r in LEAVES.finditer(code, a, first) if shape.function_at(r.start()) == (a, b, name)]
                if where and branch_end(shape, where[0], where[1], here, closure) is None:
                    if not early:
                        got |= here
                    elif all(re.match(r'\s*(?:null|undefined|false)?\s*[;}]', code[r:r + 20]) for r in early):
                        some |= here
            if got:
                out[name] = got
            if some - got:
                nothing[name] = some
    return out, nothing


def handed(shape: Shape, closure: dict[str, set[str]]) -> dict[str, set[str]]:
    """The functions of the file that give a parameter of theirs to a load as its `then`, with the groups: D.ensure([...], fn), or
    another such function given it. A name given to two functions is left out."""
    text, code = shape.text, shape.code
    heads = []  # (name, parameters, from, to)
    for m in re.finditer(r'(?<![\w$.])(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?\(([^()]*)\)\s*=>\s*|(?<![\w$.])function\s+([\w$]+)\s*\(([^()]*)\)\s*', code):
        a = m.end()
        b = shape.close.get(a) if code[a:a + 1] == '{' else code.find(';', a)
        heads.append((m.group(1) or m.group(3), re.findall(r'[\w$]+', m.group(2) if m.group(1) else m.group(4)), a, b if b and b > 0 else a))
    names = [h[0] for h in heads]
    out: dict[str, set[str]] = {}
    for _ in range(3):
        for name, params, a, b in heads:
            if names.count(name) > 1 or name in out:
                continue
            for m in ENSURE.finditer(text, a, b):
                then = re.match(r'\s*,\s*([\w$]+)\s*\)', code[m.end():m.end() + 60])
                if then and then.group(1) in params:
                    out[name] = set().union(*(closure.get(g, set()) for g in re.findall(r"'([^']+)'", m.group(1))))
            for m in re.finditer(r'(?<![\w$.])([\w$]+)\(\s*([\w$]+)\s*\)', code[a:b]):
                if m.group(1) in out and m.group(2) in params:
                    out[name] = out[m.group(1)]
    return out


def awaited_spans(shape: Shape, closure: dict[str, set[str]]) -> list[tuple[int, int, set[str]]]:
    """The spans of a file where groups are surely loaded, with the groups (each with the groups it needs): the arguments of
    D.ensure([...], then) and a .then(...) on it; after an awaited D.ensure or a ready('<group>') guard, the rest of the function."""
    text, code = shape.text, shape.code
    spans = []
    known, nothing = loaders(shape, closure)
    found = []  # (where the call stands, its groups, whether it is a guard)
    for m in list(ENSURE.finditer(text)) + list(READY.finditer(text)) + list(GROUP_READY.finditer(text)):
        if code[m.start()] == ' ' or code[m.end() - 1] == ' ':
            continue  # in a comment or a string
        groups = set()
        for g in re.findall(r"'([^']+)'", m.group(0)) if m.re is ENSURE else [m.group(1)]:
            groups |= closure.get(g, set())
        if m.re is not GROUP_READY:
            found.append((m.start(), groups, m.re is READY))
            continue
        f = shape.function_at(m.start())
        if re.search(r'if\s*\(!$', code[max(0, m.start() - 8):m.start()]):
            found.append((m.start(), groups, True))
        elif f and f[2] and re.fullmatch(r'\{\s*return\s+', code[f[0]:m.start()]):
            found += [(c.end() - len(f[2]) - 1, groups, True) for c in re.finditer(r'if\s*\(!%s\(' % re.escape(f[2]), code)]
    for name, groups in known.items():
        found += [(m.start(), groups, False) for m in re.finditer(r'(?<![\w$.])%s\(' % re.escape(name), code) if not re.search(r'function\s*\*?\s*$', code[max(0, m.start() - 20):m.start()])]
    for name, groups in nothing.items():
        for m in re.finditer(r'(?<![\w$.])%s\(' % re.escape(name), code):
            end, f = shape.close.get(m.end() - 1), shape.function_at(m.start())
            begin = max(code.rfind(c, 0, m.start()) for c in ';{}') + 1
            if end and f and code[max(0, m.start() - 6):m.start()] == 'await ' and left_without(code, code[begin:m.start()], end):
                spans.append((end, f[1], groups))
    for name, groups in handed(shape, closure).items():
        spans += [(m.end() - 1, shape.close[m.end() - 1], groups) for m in re.finditer(r'(?<![\w$.])%s\(' % re.escape(name), code) if m.end() - 1 in shape.close]
    for start, groups, guard in found:
        if not groups:
            continue
        opening = text.index('(', start)
        end = shape.close.get(opening)
        if end is None:
            continue
        spans.append((opening, end, groups))
        then = re.match(r'\s*\.\s*then\s*\(', code[end + 1:])
        if then:
            o = end + then.end()
            if o in shape.close:
                spans.append((o, shape.close[o], groups))
        where = (start, end) if guard else awaited(shape, start, end)
        if where:
            f = shape.function_at(start)
            if f:
                until = None if guard else branch_end(shape, where[0], where[1], groups, closure)
                end = where[1]
                spans.append((end, f[1] if until is None else until, groups))
                if until is not None and until < f[1]:
                    shape.sometimes.append((until, f[1], groups))
    return spans


def awaited_at(shape: Shape, spans: list, pos: int, depth: int = CALLER_DEPTH) -> set[str]:
    """The groups surely loaded at pos: the spans around it, else what every call of its named function has (a few callers deep)."""
    here = set()
    for a, b, groups in spans:
        if a < pos < b:
            here |= groups
    if depth == 0:
        return here
    f = shape.function_at(pos)
    if not f or not f[2]:
        return here
    calls = []
    for c in re.finditer(r'(?<![\w$.])%s\s*\(' % re.escape(f[2]), shape.code):
        end = shape.close.get(c.end() - 1, -1)
        if re.search(r'function\s*\*?\s*$', shape.code[max(0, c.start() - 40):c.start()]) or re.match(r'\s*\{', shape.code[end + 1:]):
            continue  # the definition, not a call
        if not f[0] < c.start() < f[1]:  # recursive calls say nothing
            calls.append(c.start())
    if not calls:
        return here
    common = None
    for c in calls:
        got = awaited_at(shape, spans, c, depth - 1)
        common = got if common is None else common & got
    return here | (common or set())


def looked_at(shape: Shape, group: str, closure: dict[str, set[str]], pos: int) -> bool:
    """Whether the function around pos asks D.groups.loaded of a group that brings this one before pos."""
    f = shape.function_at(pos)
    return bool(f) and any(group in closure.get(m.group(1), set()) for m in LOADED.finditer(shape.text, f[0], pos))


def between(text: str, start: str, end: str) -> str:
    a = text.index(start)
    return text[a:text.index(end, a)]


def parse_boot() -> tuple[list[str], list[str], list[dict]]:
    """The start list (with the language files), the MOBILE list and the groups, as in src/boot.js."""
    text = read(BOOT)
    langs = re.findall(r"'([a-z]{2})'", between(text, 'const LANGUAGES = [', ']'))
    lang_files = ['src/ui/i18n/%s.js' % code for code in langs]
    lang_files.append('src/ui/i18n/languages.js')  # the chooser's words, in place of all of them at the first start (f51-lang)
    lang_files.append('src/ui/i18n/en-missing.js')  # the English texts German lacks, in place of all of en.js with them
    lang_files += ['src/ui/i18n/start-%s.js' % code for code in langs]  # the texts the start uses, until the whole dictionary has come
    mobile = PATH.findall(between(text, 'const MOBILE = [', ']);')) + lang_files
    start = PATH.findall(between(text, 'const full = [', ']);')) + lang_files
    groups = []
    for m in GROUP.finditer(between(text, 'const GROUPS = [', '\n  ];')):
        groups.append({'name': m.group(1), 'needs': re.findall(r"'([^']+)'", m.group(2)), 'scripts': PATH.findall(m.group(3))})
    return start, mobile, groups


def parse_file(path: str) -> dict:
    text = read(path)
    defines = [(name, re.findall(r"'([^']+)'", deps or '')) for name, deps in DEFINE.findall(text)]
    lines = text.split('\n')
    uses = []  # (line, kind, module, offset in the text)
    offset = 0
    for no, line in enumerate(lines, 1):
        for m in REQUIRE.finditer(line):
            uses.append((no, m.group(1), m.group(2), offset + m.start()))
        for m in LOOKUP.finditer(line):
            uses.append((no, 'lookup', next(x for x in m.groups() if x), offset + m.start()))
        offset += len(line) + 1
    ensured = set()
    for arg in ENSURE.findall(text):
        ensured.update(re.findall(r"'([^']+)'", arg))
    return {'defines': defines, 'uses': uses, 'ensured': ensured, 'text': text, 'size': os.path.getsize(path)}


def rings(deps: dict[str, list[str]]) -> list[list[str]]:
    """The rings among the modules' dependencies, each once and from its first name in order: the way back that a walk in depth
    meets, so a knot of several rings gives at least one of them."""
    found: dict[tuple[str, ...], list[str]] = {}
    done: set[str] = set()
    for first in sorted(deps):
        if first in done:
            continue
        way, at = [first], {first: 0}
        left = [iter(deps[first])]
        while way:
            d = next(left[-1], None)
            if d is None:
                left.pop()
                last = way.pop()
                del at[last]
                done.add(last)
            elif d in at:
                ring = way[at[d]:]
                k = ring.index(min(ring))
                ring = ring[k:] + ring[:k]
                found.setdefault(tuple(ring), ring)
            elif d in deps and d not in done:
                at[d] = len(way)
                way.append(d)
                left.append(iter(deps[d]))
    return sorted(found.values())


def main(argv: list[str]) -> int:
    verbose = '-v' in argv
    errors: list[str] = []
    start, mobile, groups = parse_boot()
    names = [g['name'] for g in groups]
    # Which list each file is in.
    where: dict[str, str] = {}
    for label, paths in [('start', start)] + [(g['name'], g['scripts']) for g in groups]:
        for p in paths:
            if p in where:
                errors.append('%s is in two lists: %s and %s' % (p, where[p], label))
            where.setdefault(p, label)
    for p in list(where) + mobile:
        if not os.path.exists(p):
            errors.append('%s is listed but does not exist' % p)
    for p in mobile:
        if p not in where:
            errors.append('%s is in MOBILE but in no list of the app' % p)
    for p in sorted(set(f.replace(os.sep, '/') for f in glob.glob('src/**/*.js', recursive=True)) - PAGE_SCRIPTS - set(where)):
        errors.append('%s is in no list of src/boot.js' % p)
    def forbidden(f: str, p: str) -> bool:
        return p == f or (f.endswith('/') and p.startswith(f))
    for f in FORBIDDEN:
        if not any(forbidden(f, p) for p in where):
            errors.append('FORBIDDEN names %s, which no listed file is' % f)
        for p in start:
            if forbidden(f, p):
                errors.append('%s is in the start list, which must never load it (FORBIDDEN %s)' % (p, f))
    # Each group's needs: earlier groups, and the closure of them.
    closure: dict[str, set[str]] = {'start': {'start'}}
    for i, g in enumerate(groups):
        if g['name'] in names[:i]:
            errors.append('group %s is defined twice' % g['name'])
        own = {g['name']}
        for n in g['needs']:
            if n not in names[:i]:
                errors.append('group %s needs %s, which is not an earlier group' % (g['name'], n))
                continue
            own |= closure[n]
        closure[g['name']] = own | {'start'}
    info = {p: parse_file(p) for p in where if os.path.exists(p)}
    module_list: dict[str, str] = {}
    module_file: dict[str, str] = {}
    for p, f in info.items():
        for name, _deps in f['defines']:
            if name in module_file:
                errors.append('module %s is defined in %s and %s' % (name, module_file[name], p))
            module_list[name] = where[p]
            module_file[name] = p
    for ring in rings({name: deps for f in info.values() for name, deps in f['defines']}):
        errors.append('modules depend on each other in a ring: %s (require one of them where it is used instead)' % ' -> '.join(ring + ring[:1]))
    awaited = []
    elsewhere = []
    guarded = []
    for p, f in sorted(info.items()):
        label = where[p]
        allowed = closure.get(label, {'start'})
        for name, deps in f['defines']:
            for d in deps:
                if d not in module_list:
                    errors.append('%s (%s) depends on %s, which no listed file defines' % (name, p, d))
                elif module_list[d] not in allowed:
                    errors.append('%s (%s, %s) depends on %s (%s): not in the start list, its own group or a group it needs'
                                  % (name, p, label, d, module_list[d]))
        lazy = set(allowed)
        for g in f['ensured']:
            if g not in closure:
                errors.append('%s awaits the group %s, which src/boot.js does not have' % (p, g))
                continue
            lazy |= {g}
        spans = None
        asked: dict[str, int] = {}
        for no, kind, target, pos in f['uses']:
            if target not in module_list:
                if kind == 'require' and not target.startswith('tests/'):
                    errors.append('%s:%d requires %s, which no listed file defines' % (p, no, target))
                continue
            group = module_list[target]
            if group in allowed:
                continue
            if kind == 'has':
                asked[target] = pos
                guarded.append('%s:%d %s (%s)' % (p, no, target, group))
                continue
            if kind == 'require' and target in asked and 0 <= pos - asked[target] <= GUARD:
                continue
            if spans is None:
                shape = Shape(f['text'])
                spans = awaited_spans(shape, closure)
            maybe = group in awaited_at(shape, shape.sometimes, pos)
            if group in awaited_at(shape, spans, pos) or (looked_at(shape, group, closure, pos) and not maybe):
                awaited.append('%s:%d %s %s (%s)' % (p, no, kind, target, group))
                continue
            if maybe:
                errors.append('%s:%d requires %s (%s), which is awaited only when a condition holds: await the group where the module is used'
                              % (p, no, target, group))
                continue
            if group in lazy:
                elsewhere.append('%s:%d %s %s (%s)' % (p, no, kind, target, group))
                continue
            errors.append('%s:%d (%s) %s %s, which is in the group %s: await it with D.ensure([\'%s\'], ...) in the file, or move it'
                          % (p, no, label, 'requires' if kind == 'require' else 'looks up', target, group, group))
    # An engine's own words reach nobody: what reads a model's shapes goes by engines/ifc-said (P-3284).
    for p, f in sorted(info.items()):
        if p not in RAW_ENGINE and re.search(r"'engines/ifc'", f['text']):
            errors.append("%s takes engines/ifc itself: take engines/ifc-said, whose errors are in the app's words" % p)
    # The mobile page loads only its own list.
    mobile_modules = {name for p in mobile if p in info for name, _deps in info[p]['defines']}
    for p in mobile:
        for name, deps in (info[p]['defines'] if p in info else []):
            for d in deps:
                if d not in mobile_modules and not d.startswith('i18n/'):
                    errors.append('%s (%s) on the mobile page depends on %s, which MOBILE does not load' % (name, p, d))
    # Summary: files and bytes per list (the language files counted once, Swedish, as after the first choice).
    def size(paths: list[str]) -> int:
        return sum(info[p]['size'] for p in paths if p in info and not (p.startswith('src/ui/i18n/') and p != 'src/ui/i18n/start-sv.js' and not p.endswith('i18n.js')))
    one_lang = [p for p in start if not p.startswith('src/ui/i18n/') or p.endswith(('/start-sv.js', '/i18n.js'))]
    print('%-12s %5s %10s  %s' % ('list', 'files', 'bytes', 'needs'))
    print('%-12s %5d %10d' % ('start', len(one_lang), size(one_lang)))
    for g in groups:
        print('%-12s %5d %10d  %s' % (g['name'], len(g['scripts']), size(g['scripts']), ', '.join(g['needs'])))
    lazy_files = [p for g in groups for p in g['scripts']]
    print('%-12s %5d %10d' % ('groups', len(lazy_files), size(lazy_files)))
    print('%-12s %5d %10d  (mobile page)' % ('MOBILE', len([p for p in mobile if not p.startswith('src/ui/i18n/') or p.endswith(('/start-sv.js', '/i18n.js'))]), size(mobile)))
    if verbose:
        print('awaited requires:')
        for a in awaited:
            print('  ' + a)
        print('requires that rest on a load in another function:')
        for a in elsewhere:
            print('  ' + a)
        print('modules asked for with D.has, done without when not loaded:')
        for a in guarded:
            print('  ' + a)
    else:
        print('%d requires of a later group awaited where they stand, %d in a file that awaits it elsewhere (-v lists them)' % (len(awaited), len(elsewhere)))
    # A test file in the list that is not there stops the whole suite.
    listed = open('tests/start.js', encoding='utf-8').read().split('var files = [', 1)[1].split('];', 1)[0]
    for name in re.findall(r"'([^']+[.]js)'", listed):
        if not os.path.exists('tests/' + name):
            errors.append('tests/start.js lists %s, which does not exist' % name)
    for e in errors:
        print('ERROR ' + e)
    print('check_groups: %s' % ('ok' if not errors else '%d error(s)' % len(errors)))
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
