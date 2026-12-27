# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Excerpts of the dictionaries src/ui/i18n/<lang>.js, so the app's own translations are the source:

- the shared glossary, the words Dataspatium and Dataregium have in common, as presets/i18n-shared.json. The keys are listed in
  presets/shared-keys.txt (one per line, # comments), and Dataregium compares its files against the JSON;
- the first-start chooser's words in every language (CHOOSER_KEYS), as src/ui/i18n/languages.js. The very first start loads that
  small file and the browser language's dictionary instead of all of them (src/boot.js);
- the English texts of the keys that one of the other languages lacks, with the singular (`.one`) of each, as
  src/ui/i18n/en-missing.js. The start loads it with those languages in place of all of en.js (src/boot.js), so run the tool
  after adding keys;
- the texts that the start itself uses, in each language, as src/ui/i18n/start-<lang>.js. The start and the mobile page read that file
  (a tenth of the dictionary), and the whole dictionary comes once the page has drawn and before any group of scripts (src/boot.js
  loadTexts). Which keys the start uses is read out of its scripts (start_keys), so run the tool after changing one of them too.

New texts are written in Swedish and English only (F49 a): those two must have every key, and a key another language lacks
takes the English text there, as the app shows it (ui/i18n).

Run from the repo root; --check fails when a file on disk differs from what the i18n files give (CI, tests and every release).
Both fail when a dictionary has a key twice (LD-197)."""
from __future__ import annotations

import bisect
import io
import json
import re
import sys

# Danish, Norwegian (bokmål, nynorsk), Finnish and Icelandic were taken out after 0.2.0 (B-411). Their dictionaries src/ui/i18n/{da,nb,nn,
# fi,is}.js and their help presets/help/{da,nb,nn,fi,is}/ are kept in the tag v0.2.0: `git checkout v0.2.0 -- <file>` brings one back, and
# then the code goes back in here, in HELP_LANGS (tools/wrap_local.py), in src/boot.js and in src/ui/i18n/i18n.js.
LANGS = ['sv', 'en', 'de']
KEYS_FILE = 'presets/shared-keys.txt'
OUT = 'presets/i18n-shared.json'
LINE = re.compile(r"^\s*'([^']+)':\s*'((?:[^'\\]|\\.)*)',?\s*$", re.M)
# The first-start chooser (chooseLanguage in src/ui/shell/shell.js): its title, hint, keep button and the list's name.
CHOOSER_LANGS = ['sv', 'de', 'en']
CHOOSER_KEYS = ['lang.title', 'lang.first.title', 'lang.first.hint', 'lang.first.keep']
CHOOSER_OUT = 'src/ui/i18n/languages.js'
# The languages that must have every key; the others fall back to English (FALLBACK).
COMPLETE = ['sv', 'en']
FALLBACK = 'en'
# The English texts the other languages lack (src/boot.js FALLBACK_EN loads it with them).
MISSING_OUT = 'src/ui/i18n/en-missing.js'
# The texts the start uses itself (src/boot.js languageScripts).
START_OUT = 'src/ui/i18n/start-%s.js'
# A key put together in the code: `head${x}tail`, 'head' + x + 'tail', or a quoted 'head.' that something is added to elsewhere.
PUT_TOGETHER = re.compile(r"""(?<![\w.$-])([A-Za-z][\w-]*\.[\w.-]*)(?:\$\{[^{}`]*\}([\w.-]*)(?=(.))|\$\{|['"]\s*\+\s*(?:[\w.]+\s*\+\s*['"]([\w.-]+)(?=(.)))?)"""
                          r"""|['"`]([A-Za-z][\w-]*(?:\.[\w-]+)*\.)['"`]""")


def raw_lang(lang: str) -> dict[str, str]:
    """Each key's string literal as written in the dictionary (between the single quotes, escapes kept)."""
    text = io.open(f'src/ui/i18n/{lang}.js', encoding='utf-8').read()
    double = re.findall(r"""^\s*'([^']+)':\s*"[^"]*",?\s*$""", text, re.M)
    if double:
        raise SystemExit(f'{lang}.js: write the text in single quotes: ' + ', '.join(double[:20]))
    return {m.group(1): m.group(2) for m in LINE.finditer(text)}


def load_lang(lang: str) -> dict[str, str]:
    return {k: v.replace("\\'", "'").replace('\\\\', '\\') for k, v in raw_lang(lang).items()}


def with_fallback(langs: dict[str, dict[str, str]], wanted: list[str]) -> dict[str, dict[str, str]]:
    """Every wanted key in every language: Swedish and English must have it, the others take English where they lack it."""
    missing = [(lang, k) for lang in COMPLETE for k in wanted if k not in langs[lang]]
    if missing:
        raise SystemExit('missing in i18n files: ' + ', '.join(f'{l}:{k}' for l, k in missing[:20]))
    return {lang: {k: d[k] if k in d else langs[FALLBACK][k] for k in wanted} for lang, d in langs.items()}


def keys() -> list[str]:
    lines = io.open(KEYS_FILE, encoding='utf-8').read().splitlines()
    return [l.strip() for l in lines if l.strip() and not l.strip().startswith('#')]


def build() -> dict:
    wanted = keys()
    langs = with_fallback({lang: load_lang(lang) for lang in LANGS}, wanted)
    return {
        'name': 'Dataspatium and Dataregium shared glossary',
        'version': 1,
        'source': 'Dataspatium src/ui/i18n/<lang>.js, chosen by presets/shared-keys.txt; regenerate with python tools/shared_glossary.py',
        'languages': LANGS,
        'keys': {k: {lang: langs[lang][k] for lang in LANGS} for k in wanted},
    }


def build_chooser() -> str:
    """src/ui/i18n/languages.js: the module i18n/languages, {code: {key: text}} for the chooser's keys."""
    raw = with_fallback({lang: raw_lang(lang) for lang in CHOOSER_LANGS}, CHOOSER_KEYS)
    lines = [
        '// @ts-check',
        '// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0',
        '// Generated by tools/shared_glossary.py from src/ui/i18n/<lang>.js. Do not edit; edit the dictionaries and run the tool.',
        '/**',
        " * The first-start language chooser's words in each of the languages. The very first start loads this file and the",
        " * browser language's dictionary, not all of them (src/boot.js), and the chooser shows each language in itself (ui/i18n tIn).",
        ' */',
        '(function () {',
        "  'use strict';",
        '  const D = globalThis.Dataspatium;',
        "  D.define('i18n/languages', [], () => ({",
    ]
    for lang in CHOOSER_LANGS:
        lines.append(f"    '{lang}': {{")
        lines.extend(f"      '{k}': '{raw[lang][k]}'," for k in CHOOSER_KEYS)
        lines.append('    },')
    lines += ['  }));', '})();', '']
    return '\n'.join(lines)


def build_missing() -> tuple[str, int]:
    """src/ui/i18n/en-missing.js: the module i18n/en-missing, {key: text} in en.js's order for the keys of English that one of
    the languages outside COMPLETE lacks, each with its singular `.one` when English has one; and the number of keys."""
    en = raw_lang(FALLBACK)
    others = [raw_lang(lang) for lang in LANGS if lang not in COMPLETE]
    lacked = {k for d in others for k in en if k not in d}
    lacked |= {k + '.one' for k in lacked if k + '.one' in en}
    keys = [k for k in en if k in lacked]
    lines = [
        '// @ts-check',
        '// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0',
        '// Generated by tools/shared_glossary.py from src/ui/i18n/<lang>.js. Do not edit; edit the dictionaries and run the tool.',
        '/**',
        " * The English texts of the keys that German lacks (new texts are written",
        " * in Swedish and English only, F49 a). The start loads this file with it in place of all of en.js (src/boot.js),",
        " * ui/i18n shows these texts where the translation lacks one, and a key missing here too loads en.js.",
        ' */',
        '(function () {',
        "  'use strict';",
        '  const D = globalThis.Dataspatium;',
        "  D.define('i18n/en-missing', [], () => ({",
    ]
    lines.extend(f"    '{k}': '{en[k]}'," for k in keys)
    lines += ['  }));', '})();', '']
    return '\n'.join(lines), len(keys)


def start_files() -> list[str]:
    """The scripts of the start and of the mobile page (src/boot.js), with the two that start them."""
    boot = io.open('src/boot.js', encoding='utf-8').read()
    files = {'src/boot.js', 'src/start.js', 'src/mobile/start.js'}
    for start in ('const MOBILE = [', 'const full = ['):
        at = boot.index(start)
        files |= set(re.findall(r"'((?:src|presets)/[^']+\.js)'", boot[at:boot.index(']);', at)]))
    return sorted(files)


def start_keys(all_keys: list[str]) -> set[str]:
    """The keys that the start's scripts may ask for, rather too many than one too few: every key named in them; for a key put together
    (`a.${x}.b`, 'a.' + x, a quoted 'a.') all that begin and end so; and for an ending added to a key ('.hint') that key too."""
    base = lambda k: re.sub(r'\.(?:one|two|zero|many)$', '', k)
    family: dict[str, list[str]] = {}
    for k in all_keys:
        family.setdefault(base(k), []).append(k)
        family.setdefault(k, [k])
    names = sorted(family)
    want: set[str] = set()
    endings: set[str] = set()
    for path in start_files():
        text = io.open(path, encoding='utf-8').read()
        want |= {w for w in re.findall(r'[A-Za-z][\w-]*(?:\.[\w-]+)+', text) if w in family}
        want |= {w for w in re.findall(r"""['"`]([A-Za-z][\w-]*)['"`]""", text) if w in family}
        for m in PUT_TOGETHER.finditer(text):
            head, tail, end = m.group(1) or m.group(6), m.group(2) or m.group(4) or '', m.group(3) or m.group(5) or ''
            fits = re.compile(re.escape(head) + '.*' + re.escape(tail) + ('$' if tail and end in '\'"`' else ''))
            want |= {n for n in names[bisect.bisect_left(names, head):bisect.bisect_left(names, head + '\uffff')] if fits.match(n)}
        endings |= set(re.findall(r"""['"`}](\.[a-z][\w.-]*)['"`]""", text))
    while True:
        more = {w + e for w in want for e in endings if w + e in family} - want
        if not more:
            return {k for w in want for k in family[w]} | {k for w in want for k in family[base(w)]}
        want |= more


def build_start(lang: str, wanted: set[str]) -> tuple[str, int]:
    """src/ui/i18n/start-<lang>.js: the module i18n/start-<lang>, the dictionary's texts under the wanted keys; and their number."""
    own = {k: v for k, v in raw_lang(lang).items() if k in wanted}
    lines = [
        '// @ts-check',
        '// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0',
        '// Generated by tools/shared_glossary.py from src/ui/i18n/<lang>.js. Do not edit; edit the dictionaries and run the tool.',
        '/** The texts that the start and the mobile page use themselves, until the whole dictionary has come (src/boot.js loadTexts). */',
        '(function () {',
        "  'use strict';",
        '  const D = globalThis.Dataspatium;',
        f"  D.define('i18n/start-{lang}', [], () => ({{",
    ]
    lines.extend(f"    '{k}': '{v}'," for k, v in own.items())
    lines += ['  }));', '})();', '']
    return '\n'.join(lines), len(own)


def duplicates() -> list[str]:
    """Keys written twice in one dictionary: in a JS object the last wins, so the first text is silently lost (LD-197)."""
    out = []
    for lang in LANGS:
        seen = set()
        for m in LINE.finditer(io.open(f'src/ui/i18n/{lang}.js', encoding='utf-8').read()):
            if m.group(1) in seen:
                out.append(f'{lang}:{m.group(1)}')
            seen.add(m.group(1))
    return out


def main(argv: list[str]) -> int:
    twice = duplicates()
    if twice:
        print('keys written twice: ' + ', '.join(twice[:20]))
        return 1
    data = build()
    missing, missing_keys = build_missing()
    outputs = [
        (OUT, json.dumps(data, ensure_ascii=False, indent=1) + '\n', f'{len(data["keys"])} keys in {len(LANGS)} languages'),
        (CHOOSER_OUT, build_chooser(), f'{len(CHOOSER_KEYS)} keys in {len(CHOOSER_LANGS)} languages'),
        (MISSING_OUT, missing, f'{missing_keys} English keys that {", ".join(l for l in LANGS if l not in COMPLETE)} lack'),
    ]
    wanted = start_keys(list(raw_lang(LANGS[0])))
    for lang in LANGS:
        text, count = build_start(lang, wanted)
        outputs.append((START_OUT % lang, text, f'{count} keys that the start uses'))
    if '--check' in argv:
        stale = 0
        for path, text, what in outputs:
            try:
                current = io.open(path, encoding='utf-8').read()
            except OSError:
                current = ''
            if current != text:
                print(f'{path} differs from the i18n files; run python tools/shared_glossary.py')
                stale += 1
            else:
                print(f'{path} is current ({what})')
        return 1 if stale else 0
    for path, text, what in outputs:
        io.open(path, 'w', encoding='utf-8', newline='\n').write(text)
        print(f'wrote {path}: {what}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
