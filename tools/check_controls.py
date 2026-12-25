#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks that the control table (docs/sv/sakerhet.md and docs/en/sakerhet.md) names tests and files that exist.

The last column of a row names its tests as `file.test.js` or `prefix`, followed by the titles in italics: *title*, *title*.
A prefix is what a title begins with before its first colon (test('components: ...')). This fails when:
  - a title is no test of the file or prefix before it (a part of the title in whole words will do, and an … stands for any text);
  - a file is named that is not in the repository;
  - the two languages do not have the same rows with the same tests.
Run from the repo root: python -I tools/check_controls.py (exit code 0 when everything holds; -v lists the rows without a test).
"""
from __future__ import annotations

import difflib
import re
import subprocess
import sys
from pathlib import Path

LANGUAGES = ('sv', 'en')
# The title of a test: the first argument of test(...), in any of the three quotes.
TITLE = re.compile(r"(?<![\w$.])test\(\s*('(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\"|`(?:[^`\\]|\\.)*`)", re.S)
# A name in `code`, or a title in *italics* (which may hold `code` of its own).
TOKEN = re.compile(r"`([^`]+)`|\*((?:`[^`]*`|[^*`])+)\*")
FILE = re.compile(r"[\w./-]+\.(?:js|py|ps1|md|yml|json|html)$")
# Tests that lie outside the repository: those of the core, ifc-model-ops, whose wheel the app carries.
OUTSIDE = {'test_core.py'}


def titles(root: Path) -> list[tuple[str, str]]:
    """(file name, title) of every test; a ${...} in a template literal becomes an …."""
    out = []
    for path in sorted((root / 'tests').glob('*.test.js')):
        for m in TITLE.finditer(path.read_text(encoding='utf-8')):
            title = re.sub(r'\\u([0-9a-fA-F]{4})', lambda x: chr(int(x.group(1), 16)), m.group(1)[1:-1])
            out.append((path.name, re.sub(r'\$\{[^}]*\}', '…', re.sub(r'\\(.)', r'\1', title))))
    return out


def fits(wanted: str, title: str) -> bool:
    """Whether the table's title is the test's or a part of it in whole words; an … on either side stands for any text."""
    def pattern(text: str) -> str:
        return '.+'.join(re.escape(p.strip()) for p in text.split('…'))
    if re.search(r'(?<!\w)' + pattern(wanted) + r'(?!\w)', title, re.S):
        return True
    return '…' in title and re.fullmatch(pattern(title.split(': ', 1)[-1]), wanted, re.S) is not None


def rows(path: Path) -> list[tuple[int, str]]:
    """(line number, last cell) of each row of the first table, the control table, without its head."""
    out = []
    for no, line in enumerate(path.read_text(encoding='utf-8').split('\n'), 1):
        if line.startswith('|'):
            out.append((no, line.strip().strip('|').rsplit('|', 1)[-1].strip()))
        elif out:
            break
    return out[2:]


def references(cell: str) -> list[tuple[str, str]]:
    """What a cell names, as (file or prefix, title); the title is '' for a file named without one."""
    out = []
    source = ''
    for m in TOKEN.finditer(cell):
        if m.group(2) is not None:
            if out and out[-1] == (source, ''):
                out.pop()
            out.append((source, m.group(2)))
        else:
            source = m.group(1)
            out.append((source, ''))
    return out


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    root = Path('.').resolve()
    tracked = set(subprocess.run(['git', 'ls-files'], cwd=root, capture_output=True, text=True, encoding='utf-8', check=True).stdout.split('\n'))
    known = titles(root)
    errors = []
    tables = {}
    checked = 0
    for lang in LANGUAGES:
        rel = 'docs/%s/sakerhet.md' % lang
        tables[lang] = []
        for no, cell in rows(root / rel):
            refs = references(cell)
            tables[lang].append((no, [r for r in refs if r[1]]))
            if '-v' in argv and not any(title for _source, title in refs):
                print('%s:%d names no test: %s' % (rel, no, cell[:120]))
            for source, title in refs:
                if source in OUTSIDE:
                    continue
                if not title:
                    if FILE.match(source) and source not in tracked and 'tests/' + source not in tracked:
                        errors.append('%s:%d names the file %s, which is not in the repository' % (rel, no, source))
                    continue
                checked += 1
                of = [t for f, t in known if f in (source, source + '.test.js') or t.startswith(source + ': ')]
                if not any(fits(title, t) for t in of):
                    near = difflib.get_close_matches(title, of or [t for _f, t in known], 1, 0.3)
                    errors.append('%s:%d no test of `%s` is called *%s*%s' % (rel, no, source, title, '; the nearest: ' + near[0] if near else ''))
    sv, en = (tables[lang] for lang in LANGUAGES)
    if len(sv) != len(en):
        errors.append('the table has %d rows in Swedish and %d in English' % (len(sv), len(en)))
    else:
        for (a, left), (b, right) in zip(sv, en):
            if left != right:
                errors.append('docs/sv/sakerhet.md:%d and docs/en/sakerhet.md:%d name different tests: %s'
                              % (a, b, '; '.join('%s: %s' % r for r in sorted(set(left) ^ set(right))) or 'in another order'))
    for e in errors:
        print('ERROR ' + e)
    print('check_controls: %d rows, %d names of tests, %s' % (len(sv), checked, 'ok' if not errors else '%d error(s)' % len(errors)))
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
