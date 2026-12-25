# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks the handbook in the app's help (presets/help/sv and en) against the app.

    python -I tools/check_help.py

- What stands in *italics* in a page written by hand is a text of the app, in the page's language (src/ui/i18n).
- Every link to another page or a heading leads to one, also from the licences and the security in docs/sv and docs/en.
- Both languages have the same headings and as many of the app's texts.
- Every `help: 'page#heading'` in src, and every other 'page#heading' that names a page, leads to a heading in the Swedish page.
"""
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGS = ("sv", "en")
# Written by tools from the registers, and the two that lie in docs/: their words are not the app's labels.
OTHERS = {"kommandon", "modelloperationer", "licenser", "sakerhet"}


def help_docs():
    text = (ROOT / "tools" / "wrap_local.py").read_text(encoding="utf-8")
    return ast.literal_eval(re.search(r"^HELP_DOCS = (\[.*?\n\])", text, re.M | re.S)[1])


def page(lang, doc):
    for folder in (ROOT / "presets" / "help" / lang, ROOT / "docs" / lang):
        if (folder / f"{doc}.md").is_file():
            return (folder / f"{doc}.md").read_text(encoding="utf-8")
    return None


def slug(title):
    """As ui/help slug."""
    title = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", title)
    kept = "".join(c for c in title.lower() if c.isalnum() or c.isspace() or c == "-")
    return re.sub(r"\s+", "-", kept.strip())


def without_code(text):
    return re.sub(r"^```.*?^```", "", text.replace("\r", ""), flags=re.M | re.S)


def headings(text):
    out = []
    for m in re.finditer(r"^#{1,6} (.+)$", without_code(text), re.M):
        s, n = slug(m[1]), 2
        while s in out:
            s, n = f"{slug(m[1])}-{n}", n + 1
        out.append(s)
    return out


def app_texts(lang):
    code = (ROOT / "src" / "ui" / "i18n" / f"{lang}.js").read_text(encoding="utf-8")
    return {re.sub(r"\\(.)", r"\1", m[1]) for m in re.finditer(r"^\s*'[^']+': '((?:[^'\\]|\\.)*)'", code, re.M)}


def said(text):
    plain = re.sub(r"\*\*[^*]+\*\*", "", re.sub(r"`[^`]*`", "", without_code(text)))
    return [" ".join(x.split()) for x in re.findall(r"\*([^*]+)\*", plain)]


def main():
    wrong = []
    docs = help_docs()
    pages = {lang: {d: page(lang, d) for d in docs} for lang in LANGS}
    for lang in LANGS:
        wrong += [f"{lang}/{d}: there is no such page" for d in docs if pages[lang][d] is None]
    if wrong:
        print("\n".join(wrong))
        return 1
    heads = {lang: {d: headings(t) for d, t in pages[lang].items()} for lang in LANGS}
    for lang in LANGS:
        texts = app_texts(lang)
        varied = [re.compile("^" + ".+".join(re.escape(p) for p in re.split(r"\{[^{}]*\}", v)) + "$") for v in texts
                  if re.search(r"\{\w+\}", v) and len(re.sub(r"\{[^{}]*\}", "", v).strip()) > 5]
        for d, text in pages[lang].items():
            if d not in OTHERS:
                wrong += [f"{lang}/{d}: *{s}* is no text of the app" for s in said(text)
                          if not all(x in texts or any(r.match(x) for r in varied) for x in s.split(" > "))]
            for href in re.findall(r"\]\(([^)\s]+)\)", without_code(text)):
                m = re.fullmatch(r"(?:([a-z0-9-]+)\.md)?(?:#(.+))?", href)
                if m and (m[1] in docs or not m[1]):
                    if m[2] and m[2] not in heads[lang][m[1] or d]:
                        wrong.append(f"{lang}/{d}: the link {href} leads to no heading")
                elif m:
                    wrong.append(f"{lang}/{d}: the link {href} leads to no page")
    for d in docs:
        if d in OTHERS:
            continue
        a, b = (len(heads[x][d]) for x in LANGS)
        if a != b:
            wrong.append(f"{d}: {a} headings in Swedish and {b} in English")
        a, b = (len(said(pages[x][d])) for x in LANGS)
        if a != b:
            wrong.append(f"{d}: {a} of the app's texts in Swedish and {b} in English")
    count = 0
    names = "|".join(re.escape(d) for d in docs)
    for file in sorted((ROOT / "src").rglob("*.js")):
        if "i18n" in file.parts:
            continue
        code = file.read_text(encoding="utf-8")
        where = file.relative_to(ROOT).as_posix()
        refs = set(re.findall(r"\bhelp: ?'([a-z0-9-]+(?:#[^']+)?)'", code)) | set(re.findall(rf"'((?:{names})#[^']+)'", code))
        for ref in refs:
            doc, _, section = ref.partition("#")
            if doc == "doc":  # an example in a comment
                continue
            count += 1
            if doc not in docs:
                wrong.append(f"{where}: help '{ref}' names no page")
            elif section and section not in heads["sv"][doc]:
                wrong.append(f"{where}: help '{ref}' names no heading")
    print("\n".join(wrong + [f"check_help: {len(docs)} pages, {count} ways in from src, " + (f"{len(wrong)} wrong" if wrong else "ok")]))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
