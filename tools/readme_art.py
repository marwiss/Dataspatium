#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Draws the README's banner: docs/images/banner-<sv|en>-<light|dark>.svg, from the app's own mark and colours (src/ui/design).

The picture says what the app joins: a table, a plan and a building model, sheets on each other as in the mark. The text is real text in
the reader's own sans serif. Run after a change here: python tools/readme_art.py
"""
from __future__ import annotations

import pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "images"
W, H = 1280, 420
MARK = (
    "M10.33 2.18a2 2 0 0 0-1.66 0L5.23 3.75 Q4.5 4.08 4.5 4.88 L4.5 9.12 Q4.5 9.92 5.23 10.25 L8.68 11.82a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z",
    "M4.5 13.12 L4.5 14.12 Q4.5 14.92 5.23 15.25 L8.68 16.82 a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 19.5 12",
    "M4.5 18.12 L4.5 19.12 Q4.5 19.92 5.23 20.25 L8.68 21.82 a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 19.5 17",
)
THEMES = {
    "light": dict(bg="#f7f6f2", edge="#d9d6ce", text="#1f252e", muted="#545c69", accent="#2b6cb0", sheet="#ffffff", line="#c6c2b9", soft="#cfe0f3", home="#ffe58a", park="#b9dfae", water="#a9d3ee",
                  road="#dedbd3", wall1="#f1ede4", wall2="#d8d2c4", roof1="#c8553d", roof2="#a5412c", glass="#6aa5d8", tree="#5f9e58", trunk="#8a6a4a", ink="#4b5563"),
    "dark": dict(bg="#0d1117", edge="#30363d", text="#e6e9ee", muted="#a9b1bd", accent="#63a4ff", sheet="#161c25", line="#3a4452", soft="#1f3d63", home="#8a7526", park="#2f6137", water="#245a80",
                 road="#39414d", wall1="#d9d5cb", wall2="#aaa596", roof1="#cf5f46", roof2="#9c3f2b", glass="#3f79ad", tree="#4f8f4a", trunk="#7b5d40", ink="#a9b1bd"),
}
WORDS = {
    "sv": dict(label="Dataspatium. Data, planer och byggnadsmodeller i webbläsaren. En tabell, en plankarta och ett hus ligger som tre ark ovanpå varandra.",
               first="Data, planer och byggnadsmodeller", second="i din webbläsare", small="Ingen installation. Anslut till en server om du vill samarbeta."),
    "en": dict(label="Dataspatium. Data, plans and building models in the browser. A table, a plan map and a house lie as three sheets on each other.",
               first="Data, plans and building models", second="in your web browser", small="No installation. Connect to a server if you want to collaborate."),
    "da": dict(label="Dataspatium. Data, planer og bygningsmodeller i browseren. En tabel, et plankort og et hus ligger som tre ark oven på hinanden.",
               first="Data, planer og bygningsmodeller", second="i din webbrowser", small="Ingen installation. Forbind til en server, hvis du vil samarbejde."),
    "nb": dict(label="Dataspatium. Data, planer og bygningsmodeller i nettleseren. En tabell, et plankart og et hus ligger som tre ark oppå hverandre.",
               first="Data, planer og bygningsmodeller", second="i nettleseren din", small="Ingen installasjon. Koble til en server hvis du vil samarbeide."),
    "nn": dict(label="Dataspatium. Data, planar og bygningsmodellar i nettlesaren. Ein tabell, eit plankart og eit hus ligg som tre ark oppå kvarandre.",
               first="Data, planar og bygningsmodellar", second="i nettlesaren din", small="Ingen installasjon. Kople til ein server om du vil samarbeide."),
    "fi": dict(label="Dataspatium. Aineistot, kaavat ja rakennusmallit selaimessa. Taulukko, kaavakartta ja talo ovat kolmena arkkina päällekkäin.",
               first="Aineistot, kaavat ja rakennusmallit", second="selaimessasi", small="Ei asennusta. Yhdistä palvelimeen, jos haluat tehdä yhteistyötä."),
    "is": dict(label="Dataspatium. Gögn, skipulag og byggingarlíkön í vafranum. Tafla, skipulagsuppdráttur og hús liggja sem þrjú blöð hvert ofan á öðru.",
               first="Gögn, skipulag og byggingarlíkön", second="í vafranum þínum", small="Engin uppsetning. Tengstu netþjóni ef þú vilt vinna með öðrum."),
    "fo": dict(label="Dataspatium. Dátur, ætlanir og bygningsmodell í kaganum. Ein talva, eitt ætlanarkort og eitt hús liggja sum trý ørk oman á hvørjum øðrum.",
               first="Dátur, ætlanir og bygningsmodell", second="í kaganum hjá tær", small="Eingin innlegging. Bind í ein ambætara, um tú vilt samstarva."),
    "kl": dict(label="Dataspatium. Paasissutissat, pilersaarutit illullu ilusiliaat browserimi.",
               first="Paasissutissat, pilersaarutit", second="illullu ilusiliaat browserinni", small="Ikkussisoqassanngilaq. Suleqateqarusukkuit serverimut atassusiigit."),
    "de": dict(label="Dataspatium. Daten, Pläne und Gebäudemodelle im Browser. Eine Tabelle, eine Plankarte und ein Haus liegen als drei Blätter übereinander.",
               first="Daten, Pläne und Gebäudemodelle", second="in Ihrem Webbrowser", small="Keine Installation. Mit einem Server verbinden, um zusammenzuarbeiten."),
}
FONT = "Inter, 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Arial, sans-serif"
SCALE, CX, CY = 14.2, 1040, 312


def at(x, y, z=0.0):
    """A point of the sheets (0..12 along each side, z up) on the picture."""
    return f"{CX + (x - y) * 0.866 * SCALE:.1f},{CY + (x + y - 12) * 0.5 * SCALE - z * SCALE:.1f}"


def shape(points, fill, stroke="none", width=1.0, more=""):
    return f'<polygon points="{" ".join(at(*p) for p in points)}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round"{more}/>'


def flat(x0, y0, x1, y1, z, fill, **o):
    return shape([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], fill, **o)


def line(a, b, stroke, width=1.0, more=""):
    (x1, y1), (x2, y2) = at(*a).split(","), at(*b).split(",")
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{width}" stroke-linecap="round"{more}/>'


def sheet(z, c):
    return [flat(0, 0, 12, 12, z - 0.35, c["line"], stroke=c["line"], width=6), flat(0, 0, 12, 12, z, c["sheet"], stroke=c["line"], width=1.5)]


def table(z, c):
    out = sheet(z, c) + [flat(0, 0, 12, 2, z, c["accent"])]
    out += [flat(0, y, 3, y + 2, z, c["soft"]) for y in (2, 4, 6, 8, 10)]
    out += [line((0, y, z), (12, y, z), c["line"]) for y in (4, 6, 8, 10)] + [line((x, 0, z), (x, 12, z), c["line"]) for x in (3, 6, 9)]
    return out


def plan(z, c):
    out = sheet(z, c) + [flat(0, 0, 12, 12, z, c["road"])]
    out += [flat(0, 0, 5, 5, z, c["home"]), flat(6.2, 0, 12, 5, z, c["home"]), flat(0, 6.2, 5, 12, z, c["park"])]
    out += [shape([(6.2, 6.2, z), (12, 6.2, z), (12, 8.4, z), (8.2, 12, z), (6.2, 12, z)], c["home"]), shape([(12, 8.4, z), (12, 12, z), (8.2, 12, z)], c["water"])]
    return out + [flat(0, 0, 12, 12, z, "none", stroke=c["ink"], width=2, more=' stroke-dasharray="14 4 2 4"')]


def tree(x, y, z, size, c):
    px, py = at(x, y, z).split(",")
    _, top = at(x, y, z + size).split(",")
    return f'<line x1="{px}" y1="{py}" x2="{px}" y2="{top}" stroke="{c["trunk"]}" stroke-width="3"/><circle cx="{px}" cy="{top}" r="{size * 7:.1f}" fill="{c["tree"]}"/>'


def house(z, c):
    """A house with a gable towards the reader's left and its long side towards the right."""
    out = sheet(z, c) + [flat(0.8, 0.8, 11.2, 11.2, z, c["park"])]
    out += [tree(2.2, 2.0, z, 2.2, c), tree(10.3, 2.4, z, 1.9, c)]
    x0, x1, y0, y1, e, r = 2.4, 9.6, 3.6, 8.8, 3.0, 5.6
    m = (y0 + y1) / 2
    out += [shape([(x1, y1, z), (x1, y0, z), (x1, y0, z + e), (x1, m, z + r), (x1, y1, z + e)], c["wall2"])]
    out += [shape([(x0, y1, z), (x1, y1, z), (x1, y1, z + e), (x0, y1, z + e)], c["wall1"])]
    out += [shape([(x, y1, z + 1.1), (x + 1.2, y1, z + 1.1), (x + 1.2, y1, z + 2.3), (x, y1, z + 2.3)], c["glass"]) for x in (3.1, 7.6)]
    out += [shape([(5.4, y1, z), (6.6, y1, z), (6.6, y1, z + 2.3), (5.4, y1, z + 2.3)], c["roof2"])]
    out += [shape([(x1, m - 0.75, z + 1.2), (x1, m + 0.75, z + 1.2), (x1, m + 0.75, z + 2.6), (x1, m - 0.75, z + 2.6)], c["glass"])]
    out += [shape([(x0 - 0.4, y1 + 0.5, z + e - 0.35), (x1 + 0.4, y1 + 0.5, z + e - 0.35), (x1 + 0.4, m, z + r + 0.15), (x0 - 0.4, m, z + r + 0.15)], c["roof1"])]
    out += [shape([(x1 + 0.4, m, z + r + 0.15), (x1 + 0.4, y0 - 0.5, z + e - 0.35), (x1 + 0.4, y0 - 0.5, z + e - 0.75), (x1 + 0.4, m, z + r - 0.3), (x1 + 0.4, y1 + 0.5, z + e - 0.75), (x1 + 0.4, y1 + 0.5, z + e - 0.35)], c["roof2"])]
    return out + [tree(10.3, 10.2, z, 1.7, c)]


def banner(lang, theme):
    c, w = THEMES[theme], WORDS[lang]
    low, mid, high = 0.0, 6.2, 12.4
    art = table(low, c)
    posts = lambda a, b: [line((x, y, a), (x, y, b), c["accent"], 1.5, ' stroke-dasharray="1 6"') for x, y in ((0, 12), (12, 12), (12, 0))]
    art += posts(low, mid) + plan(mid, c) + posts(mid, high) + house(high, c)
    mark = "".join(f'<path d="{d}"/>' for d in MARK)
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{w["label"]}">',
        "  <!-- SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0. Drawn by tools/readme_art.py; the mark builds on Lucide (ISC). -->",
        f'  <rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="20" fill="{c["bg"]}" stroke="{c["edge"]}" stroke-width="2"/>',
        f'  <g transform="translate(72 88)"><rect width="76" height="76" rx="17" fill="#2b6cb0"/><g transform="translate(9.5 9.5) scale(2.375)" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">{mark}</g></g>',
        f'  <g font-family="{FONT}">',
        f'    <text x="172" y="147" font-size="62" font-weight="700" fill="{c["text"]}">Dataspatium</text>',
        f'    <text x="72" y="232" font-size="36" font-weight="600" fill="{c["text"]}">{w["first"]}</text>',
        f'    <text x="72" y="278" font-size="36" font-weight="600" fill="{c["accent"]}">{w["second"]}</text>',
        f'    <text x="72" y="330" font-size="23" fill="{c["muted"]}">{w["small"]}</text>',
        "  </g>",
        *("  " + a for a in art),
        "</svg>",
        "",
    ])


def main():
    for lang in WORDS:
        for theme in THEMES:
            path = OUT / f"banner-{lang}-{theme}.svg"
            path.write_text(banner(lang, theme), encoding="utf-8", newline="\n")
            print(path.name, path.stat().st_size)


if __name__ == "__main__":
    main()
