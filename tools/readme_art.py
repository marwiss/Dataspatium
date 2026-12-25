#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Draws the pictures of the READMEs of all repositories about IFC (B-403), in the app's own mark and colours (src/ui/design), and writes
the row of buttons between them. REPOS is the one list: a new repository or a new name is a row there.

    python -I tools/readme_art.py                    this repository: docs/images/banner-<lang>-<theme>.svg, docs/images/repos/ and the
                                                     row in README.md and docs/<lang>/README.md; then run tools/wrap_local.py
    python -I tools/readme_art.py <repo> <folder>    the same for another repository, in a folder with its README.md
    ... --png                                        also docs/images/social-preview.png (1280 x 640) of a library, through Edge

The banner of this app says what it joins: a table, a plan and a building model, sheets on each other as in the mark. The text is real
text in the reader's own sans serif. Dataregium draws its own banner; it gets the buttons and the row from here.
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import sys
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1280, 420
MARK = (
    "M10.33 2.18a2 2 0 0 0-1.66 0L5.23 3.75 Q4.5 4.08 4.5 4.88 L4.5 9.12 Q4.5 9.92 5.23 10.25 L8.68 11.82a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z",
    "M4.5 13.12 L4.5 14.12 Q4.5 14.92 5.23 15.25 L8.68 16.82 a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 19.5 12",
    "M4.5 18.12 L4.5 19.12 Q4.5 19.92 5.23 20.25 L8.68 21.82 a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 19.5 17",
)
THEMES = {
    "light": dict(bg="#f7f6f2", edge="#d9d6ce", text="#1f252e", muted="#545c69", accent="#2b6cb0", sheet="#ffffff", line="#c6c2b9", soft="#cfe0f3", roofside="#1f4f82", home="#ffe58a", homeside="#e3c45c", park="#b9dfae", water="#a9d3ee",
                  road="#dedbd3", wall1="#f1ede4", wall2="#d8d2c4", roof1="#c8553d", roof2="#a5412c", glass="#6aa5d8", tree="#5f9e58", trunk="#8a6a4a", ink="#4b5563"),
    "dark": dict(bg="#0d1117", edge="#30363d", text="#e6e9ee", muted="#a9b1bd", accent="#63a4ff", sheet="#161c25", line="#3a4452", soft="#1f3d63", roofside="#3a73bd", home="#8a7526", homeside="#66561b", park="#2f6137", water="#245a80",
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


def box(x0, x1, y0, y1, z, h, c, fills=("wall1", "wall2", "sheet"), floors=0):
    """A box on the ground with a flat roof, with a row of windows per floor."""
    out = [shape([(x0, y1, z), (x1, y1, z), (x1, y1, z + h), (x0, y1, z + h)], c[fills[0]]), shape([(x1, y1, z), (x1, y0, z), (x1, y0, z + h), (x1, y1, z + h)], c[fills[1]])]
    out += [shape([(x0, y0, z + h), (x1, y0, z + h), (x1, y1, z + h), (x0, y1, z + h)], c[fills[2]], stroke=c["line"], width=1)]
    for n in range(floors):
        low, high = z + (n + 0.35) * h / floors, z + (n + 0.75) * h / floors
        out += [shape([(x, y1, low), (x + 0.9, y1, low), (x + 0.9, y1, high), (x, y1, high)], c["glass"]) for x in (x0 + 0.5 + 1.5 * k for k in range(int((x1 - x0 - 0.8) / 1.5 + 0.4)))]
        out += [shape([(x1, y, low), (x1, y + 0.9, low), (x1, y + 0.9, high), (x1, y, high)], c["glass"]) for y in (y0 + 0.5 + 1.5 * k for k in range(int((y1 - y0 - 0.8) / 1.5 + 0.4)))]
    return out


def ground(c):
    return sheet(0, c) + [flat(0.8, 0.8, 11.2, 11.2, 0, c["park"])]


def terrace(c):
    """Three houses in a row, each lower than the one behind it."""
    out, y0, y1 = ground(c) + [tree(1.9, 2.0, 0, 1.9, c)], 3.8, 8.0
    m = (y0 + y1) / 2
    for x0, e, roof in ((1.4, 3.6, ("roof1", "roof2")), (4.5, 3.0, ("accent", "roofside")), (7.6, 2.4, ("roof1", "roof2"))):
        x1, r = x0 + 3.1, e + 2.2
        out += [shape([(x1, y1, 0), (x1, y0, 0), (x1, y0, e), (x1, m, r), (x1, y1, e)], c["wall2"]), shape([(x0, y1, 0), (x1, y1, 0), (x1, y1, e), (x0, y1, e)], c["wall1"])]
        out += [shape([(x0 + 0.4, y1, 0), (x0 + 1.2, y1, 0), (x0 + 1.2, y1, 1.8), (x0 + 0.4, y1, 1.8)], c["roof2"]), shape([(x0 + 1.7, y1, 0.8), (x0 + 2.7, y1, 0.8), (x0 + 2.7, y1, 1.8), (x0 + 1.7, y1, 1.8)], c["glass"])]
        out += [shape([(x0, y1 + 0.4, e - 0.3), (x1, y1 + 0.4, e - 0.3), (x1, m, r + 0.1), (x0, m, r + 0.1)], c[roof[0]])]
        out += [shape([(x1, m, r + 0.1), (x1, y0 - 0.4, e - 0.3), (x1, y0 - 0.4, e - 0.65), (x1, m, r - 0.3), (x1, y1 + 0.4, e - 0.65), (x1, y1 + 0.4, e - 0.3)], c[roof[1]])]
    return out + [tree(5.0, 10.4, 0, 1.5, c), tree(10.0, 10.2, 0, 1.5, c)]


def placed(scale, cx, cy, draw):
    """What draw() returns, drawn at another size and place."""
    global SCALE, CX, CY
    was, (SCALE, CX, CY) = (SCALE, CX, CY), (scale, cx, cy)
    try:
        return draw()
    finally:
        SCALE, CX, CY = was


def dots(x1, y1, x2, y2, c):
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{c["accent"]}" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 13"/>'


def arrow(path, head, c):
    return f'<path d="{path}" fill="none" stroke="{c["accent"]}" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 13"/><path d="{head}" fill="none" stroke="{c["accent"]}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'


def merge_art(c):
    """Three versions of a house on the left, one with a blue roof and one with an annex, and the merged one with both on the right."""
    blue = ("accent", "roofside")
    out = placed(6.4, 838, 90, lambda: house(0, c, roof=blue)) + placed(6.4, 838, 218, lambda: house(0, c)) + placed(6.4, 838, 346, lambda: house(0, c, annex=True))
    out += [dots(916, 116, 1000, 172, c), dots(926, 218, 988, 218, c), dots(916, 330, 1000, 270, c)]
    return out + placed(11.6, 1126, 240, lambda: house(0, c, roof=blue, annex=True))


def graph(c):
    """The model as a graph: nodes with their relationships, above a sheet."""
    nodes = [(0, -98, 15, "accent"), (-60, -54, 12, "roof1"), (60, -54, 12, "tree"), (0, -30, 13, "home"), (-34, 10, 10, "glass"), (36, 12, 10, "glass")]
    out = sheet(0, c) + [flat(0.8, 0.8, 11.2, 11.2, 0, c["soft"])]
    out += [f'<line x1="{CX + nodes[a][0]}" y1="{CY + nodes[a][1]}" x2="{CX + nodes[b][0]}" y2="{CY + nodes[b][1]}" stroke="{c["ink"]}" stroke-width="3"/>' for a, b in ((0, 1), (0, 2), (0, 3), (1, 4), (3, 4), (3, 5), (2, 5))]
    return out + [f'<circle cx="{CX + x}" cy="{CY + y}" r="{radius}" fill="{c[fill]}" stroke="{c["sheet"]}" stroke-width="3"/>' for x, y, radius, fill in nodes]


def db_art(c):
    out = placed(9.8, 862, 226, lambda: house(0, c)) + placed(9.8, 1142, 226, lambda: graph(c))
    return out + [arrow("M932 100 Q1000 44 1062 90", "M1052 97 L1070 96 L1066 78", c), arrow("M1072 322 Q1004 378 942 332", "M952 325 L934 326 L938 344", c)]


def examples_art(c):
    office = lambda: ground(c) + [tree(2.0, 2.0, 0, 1.9, c)] + box(1.6, 5.4, 3.0, 9.8, 0, 6.2, c, floors=4) + box(5.4, 10.6, 3.0, 6.4, 0, 3.4, c, floors=2) + [tree(8.6, 9.4, 0, 1.7, c)]
    hall = lambda: ground(c) + box(1.6, 10.4, 2.4, 8.6, 0, 2.8, c, ("wall1", "wall2", "accent"), floors=1) + [tree(3.2, 10.4, 0, 1.4, c), tree(9.6, 10.3, 0, 1.4, c)]
    return placed(8.6, 878, 126, office) + placed(8.6, 1138, 126, lambda: house(0, c)) + placed(8.6, 878, 314, lambda: terrace(c)) + placed(8.6, 1138, 314, hall)


def ops_art(c):
    """Four steps up: the slab, the walls, the openings, the roof."""
    out = []
    for n in range(4):
        x, y = 822 + n * 120, 326 - n * 69
        out += placed(6.7, x, y, lambda: house(0, c, step=n + 1))
        out += [f'<circle cx="{x - 34}" cy="{y + 48}" r="15" fill="{c["accent"]}"/>',
                f'<text x="{x - 34}" y="{y + 54}" font-family="{FONT}" font-size="17" font-weight="700" text-anchor="middle" fill="{c["bg"]}">{n + 1}</text>']
    return out


def schema_art(c):
    """A piece of the schema's inheritance (IFC4X3), with one entity chosen."""
    nodes = {"IfcProduct": (1024, 66), "IfcAnnotation": (868, 158), "IfcElement": (1024, 158), "IfcSpatialElement": (1180, 158), "IfcBuiltElement": (1024, 250), "IfcSlab": (868, 346), "IfcWall": (1024, 346), "IfcRoof": (1180, 346)}
    above = {"IfcAnnotation": "IfcProduct", "IfcElement": "IfcProduct", "IfcSpatialElement": "IfcProduct", "IfcBuiltElement": "IfcElement", "IfcSlab": "IfcBuiltElement", "IfcWall": "IfcBuiltElement", "IfcRoof": "IfcBuiltElement"}
    out = [f'<path d="M{nodes[a][0]} {nodes[a][1]}V{nodes[b][1] + 46}H{nodes[b][0]}V{nodes[b][1]}" fill="none" stroke="{c["ink"]}" stroke-width="2.5" stroke-linejoin="round"/>' for a, b in above.items()]
    for name, (x, y) in nodes.items():
        chosen, leaf = name == "IfcBuiltElement", y == 346
        out.append(f'<rect x="{x - 73}" y="{y - 23}" width="146" height="46" rx="10" fill="{c["accent"] if chosen else c["soft"] if leaf else c["sheet"]}" stroke="{c["accent"] if chosen or leaf else c["line"]}" stroke-width="2"/>')
        out.append(f'<text x="{x}" y="{y + 5.5}" font-family="{FONT}" font-size="16" font-weight="600" text-anchor="middle" fill="{c["bg"] if chosen else c["text"]}">{name}</text>')
    return out


def house(z, c, step=4, roof=("roof1", "roof2"), annex=False):
    """A house with a gable towards the reader's right and its long side towards the left; step 1 is its slab, 2 its walls, 3 its openings, 4 its roof."""
    out = sheet(z, c) + [flat(0.8, 0.8, 11.2, 11.2, z, c["park"])]
    out += [tree(2.2, 2.0, z, 2.2, c), tree(10.3, 2.4, z, 1.9, c)]
    x0, x1, y0, y1, e, r = 2.4, 9.6, 3.6, 8.8, 3.0, 5.6
    m = (y0 + y1) / 2
    if step == 1:
        out += [flat(x0, y0, x1, y1, z + 0.5, c["wall1"]), shape([(x0, y1, z), (x1, y1, z), (x1, y1, z + 0.5), (x0, y1, z + 0.5)], c["line"]), shape([(x1, y0, z), (x1, y1, z), (x1, y1, z + 0.5), (x1, y0, z + 0.5)], c["line"])]
        return out + [tree(10.3, 10.2, z, 1.7, c)]
    if step < 4:
        out += [flat(x0, y0, x1, y1, z, c["road"]), shape([(x0, y0, z), (x1, y0, z), (x1, y0, z + e), (x0, y0, z + e)], c["wall2"]), shape([(x0, y1, z), (x0, y0, z), (x0, y0, z + e), (x0, m, z + r), (x0, y1, z + e)], c["wall1"])]
    out += [shape([(x1, y1, z), (x1, y0, z), (x1, y0, z + e), (x1, m, z + r), (x1, y1, z + e)], c["wall2"])]
    out += [shape([(x0, y1, z), (x1, y1, z), (x1, y1, z + e), (x0, y1, z + e)], c["wall1"])]
    if step > 2:
        out += [shape([(x, y1, z + 1.1), (x + 1.2, y1, z + 1.1), (x + 1.2, y1, z + 2.3), (x, y1, z + 2.3)], c["glass"]) for x in (3.1, 7.6)]
        out += [shape([(5.4, y1, z), (6.6, y1, z), (6.6, y1, z + 2.3), (5.4, y1, z + 2.3)], c["roof2"])]
        out += [shape([(x1, m - 0.75, z + 1.2), (x1, m + 0.75, z + 1.2), (x1, m + 0.75, z + 2.6), (x1, m - 0.75, z + 2.6)], c["glass"])]
    if step < 4:
        return out + [tree(10.3, 10.2, z, 1.7, c)]
    out += [shape([(x0 - 0.4, y1 + 0.5, z + e - 0.35), (x1 + 0.4, y1 + 0.5, z + e - 0.35), (x1 + 0.4, m, z + r + 0.15), (x0 - 0.4, m, z + r + 0.15)], c[roof[0]])]
    out += [shape([(x1 + 0.4, m, z + r + 0.15), (x1 + 0.4, y0 - 0.5, z + e - 0.35), (x1 + 0.4, y0 - 0.5, z + e - 0.75), (x1 + 0.4, m, z + r - 0.3), (x1 + 0.4, y1 + 0.5, z + e - 0.75), (x1 + 0.4, y1 + 0.5, z + e - 0.35)], c[roof[1]])]
    if annex:
        out += box(1.9, 4.9, y1, 11.0, z, 2.1, c, ("home", "homeside", "home"))
    return out + [tree(10.3, 10.2, z, 1.7, c)]


def layers(c):
    low, mid, high = 0.0, 6.2, 12.4
    posts = lambda a, b: [line((x, y, a), (x, y, b), c["accent"], 1.5, ' stroke-dasharray="1 6"') for x, y in ((0, 12), (12, 12), (12, 0))]
    return table(low, c) + posts(low, mid) + plan(mid, c) + posts(mid, high) + house(high, c)


AGPL, LUCIDE = "AGPL-3.0-or-later", "; the mark builds on Lucide (ISC)"
#: Every repository about IFC, in the order of the row. mark: white lines in a box of 24 or 32; words and art: a library's banner, in English.
REPOS = {
    "Dataregium": dict(licence=AGPL, box=32, mark='<path d="M14.26 13.67 17.74 11.11M14.26 18.33 17.74 20.89"/><circle cx="11.1" cy="16" r="2.6"/><circle cx="20.9" cy="8.78" r="2.6"/><circle cx="20.9" cy="23.22" r="2.6"/>'),
    "Dataspatium": dict(licence="LicenseRef-PolyForm-Strict-1.0.0", more=LUCIDE, mark="".join(f'<path d="{d}"/>' for d in MARK)),
    "IFC-3Way-Merge": dict(licence=AGPL, mark='<path d="M12 16.9v-9M4.5 16.9c0-5.5 7.5-4 7.5-9M19.5 16.9c0-5.5-7.5-4-7.5-9"/><circle cx="4.5" cy="19.3" r="2.2"/><circle cx="12" cy="19.3" r="2.2"/><circle cx="19.5" cy="19.3" r="2.2"/><circle cx="12" cy="5.1" r="2.7"/>', art=merge_art, words=dict(
        label="IFC-3Way-Merge. Git-like three-way merge of IFC STEP data. Three versions of a house become one, with the changes of both.",
        first="Git-like three-way merge", second="of IFC STEP data", small="In JavaScript and Python, with conflicts reported.")),
    "IFC-DB": dict(licence=AGPL, mark='<ellipse cx="12" cy="5.6" rx="7.5" ry="3"/><path d="M4.5 5.6v12.8c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V5.6M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>', art=db_art, words=dict(
        label="IFC-DB. IFC models into a graph database and back out again, without loss. A house becomes a graph, and the graph a house.",
        first="IFC models into a graph database", second="and back out, without loss", small="Python library for Neo4j and Memgraph.")),
    "IFC-Examples": dict(licence="", mark='<path d="M3 20.5V11l5.5-4.5L14 11v9.5M2 20.5h20M14 14h6.500v6.500M8.5 20.500V16"/><path d="M14 11V3.500h6.500V14"/>', art=examples_art, words=dict(
        label="IFC-Examples. Openly licensed IFC models, just as they were published. Four example buildings.",
        first="Openly licensed IFC models", second="just as they were published", small="Sample models for the browser app Dataspatium.")),
    "IFC-Model-Ops": dict(licence=AGPL, mark='<path d="M2.5 20.500h5v-5h5v-5h5v-5h4"/><path d="M4.5 11 11 4.500M7 4.500h4v4"/>', art=ops_art, words=dict(
        label="IFC-Model-Ops. Build and change IFC models by listing the steps. A house grows in four steps: slab, walls, openings and roof.",
        first="Build and change IFC models", second="by listing the steps", small="From Python, the command line or an AI agent.")),
    "IFC-Schema-Viewer": dict(licence=AGPL, mark='<rect x="8.5" y="2.5" width="7" height="6" rx="1.5"/><rect x="2.5" y="15.5" width="7" height="6" rx="1.5"/><rect x="14.5" y="15.5" width="7" height="6" rx="1.5"/><path d="M12 8.500V12M6 15.500V12h12v3.5"/>', art=schema_art, words=dict(
        label="IFC-Schema-Viewer. IFC schemas as a graph you can navigate, in the browser. A piece of the schema as a tree, from IfcProduct to IfcWall.",
        first="IFC schemas as a graph", second="you can navigate, in the browser", small="IFC2X3, IFC4, IFC4X3 and IFC5, with links to the standards.")),
}
MORE = {"sv": "Fler repon om IFC", "da": "Flere repositories om IFC", "de": "Weitere Repositorys zu IFC", "en": "More repositories about IFC", "fi": "Lisää IFC-repositorioita", "fo": "Fleiri goymslur um IFC",
        "is": "Fleiri kóðasöfn um IFC", "kl": "Repositoryt allat IFC pillugu", "nb": "Flere repoer om IFC", "nn": "Fleire repo om IFC"}
#: The widths of the letters in Segoe UI Semibold, in em; textLength keeps the name inside its button in every other font.
LETTERS = {"I": .28, "F": .51, "C": .62, "D": .72, "B": .60, "W": .94, "M": .92, "E": .52, "S": .55, "O": .77, "V": .65, "-": .41, "a": .54, "c": .47, "e": .54, "g": .60, "h": .59, "i": .27, "l": .27, "m": .89, "o": .61, "p": .61, "r": .38, "s": .44, "t": .36, "u": .59, "w": .78, "x": .53, "y": .52}


def note(own, repo=None):
    r = REPOS[repo or own]
    spdx = f"SPDX-License-Identifier: {REPOS[own]['licence']}. " if REPOS[own]["licence"] else ""
    return f"<!-- {spdx}Drawn by tools/readme_art.py{'' if own == 'Dataspatium' else ' in Dataspatium'}{r.get('more', '')}. -->"


def mark(repo):
    """The repository's mark in white lines, in a box of 32."""
    r = REPOS[repo]
    side = (32 - r.get("box", 24)) / 2 * 2.375
    return f'<g transform="{f"translate({side:g} {side:g}) " if side else ""}scale(2.375)" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">{r["mark"]}</g>'


def banner(repo, w, art, theme, height=H):
    """The banner, or with a height of 640 the picture for a link's preview: the same, without its frame."""
    c, down = THEMES[theme], (height - H) // 2
    body = [
        f'  <g transform="translate(72 88)"><rect width="76" height="76" rx="17" fill="#2b6cb0"/>{mark(repo)}</g>',
        f'  <g font-family="{FONT}">',
        f'    <text x="172" y="147" font-size="62" font-weight="700" fill="{c["text"]}">{repo}</text>',
        f'    <text x="72" y="232" font-size="36" font-weight="600" fill="{c["text"]}">{w["first"]}</text>',
        f'    <text x="72" y="278" font-size="36" font-weight="600" fill="{c["accent"]}">{w["second"]}</text>',
        f'    <text x="72" y="330" font-size="23" fill="{c["muted"]}">{w["small"]}</text>',
        "  </g>",
        *("  " + a for a in art(c)),
    ]
    frame = f'  <rect width="{W}" height="{height}" fill="{c["bg"]}"/>' if down else f'  <rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="20" fill="{c["bg"]}" stroke="{c["edge"]}" stroke-width="2"/>'
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {height}" width="{W}" height="{height}" role="img" aria-label="{w["label"]}">',
        "  " + note(repo),
        frame,
        *([f'  <g transform="translate(0 {down})">', *body, "  </g>"] if down else body),
        "</svg>",
        "",
    ])


def button(repo, own, theme):
    """The repository's button; in its own README it is filled, and not a link."""
    c, here = THEMES[theme], repo == own
    long = round(sum(LETTERS.get(x, .57) for x in repo) * 15)
    wide = long + 50
    return "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {wide} 36" width="{wide}" height="36" role="img" aria-label="{repo}">',
        "  " + note(own, repo),
        f'  <rect x="1" y="1" width="{wide - 2}" height="34" rx="9" fill="{c["soft"] if here else c["bg"]}" stroke="{c["accent"] if here else c["edge"]}" stroke-width="{2 if here else 1.5}"/>',
        f'  <g transform="translate(7 7) scale(.2895)"><rect width="76" height="76" rx="17" fill="#2b6cb0"/>{mark(repo)}</g>',
        f'  <text x="37" y="23.5" font-family="{FONT}" font-size="15" font-weight="600" textLength="{long}" lengthAdjust="spacingAndGlyphs" fill="{c["text"]}">{repo}</text>',
        "</svg>",
        "",
    ])


def picture(name, alt, folder, size):
    return f'<picture><source media="(prefers-color-scheme: dark)" srcset="{folder}{name}-dark.svg"><img src="{folder}{name}-light.svg"{size} alt="{alt}"></picture>'


def row(own, lang, folder):
    lines = []
    for repo in REPOS:
        shown = picture("repos/" + repo.lower(), repo, folder, ' height="36"')
        lines.append("  " + (shown if repo == own else f'<a href="https://github.com/marwiss/{repo}">{shown}</a>'))
    half = (len(lines) + 1) // 2  # two even lines on a wide page; on a phone each half breaks further
    lines[half - 1] += "<br>"
    return "\n".join(['<p align="center">', f"  {MORE[lang]}:<br>", *lines, "</p>\n"])


ROW = re.compile(r'<p align="center">\n(?:(?!</p>).)*marwiss/IFC-(?:3Way-Merge|DB)"(?:(?!</p>).)*</p>\n', re.S)
HEAD = re.compile(r'(?m)^(?:# [^\n]*\n\n\*\*Repositories about IFC:\*\*[^\n]*\n|<p align="center">\n  <picture>.*?</p>\n\n<p align="center">\n.*?</p>\n)', re.S)


def put_row(own, folder):
    """Writes the row (and in a library the banner above it, in place of the title) into the READMEs under folder."""
    for path in [folder / "README.md", *sorted((folder / "docs").glob("*/README.md"))]:
        with open(path, encoding="utf-8", newline="") as f:
            text = f.read()
        breaks = "\r\n" if "\r\n" in text else "\n"
        inner = path.parent != folder
        lang = path.parent.name if inner else "en" if "words" in REPOS[own] else "sv"
        new, find = row(own, lang, "../images/" if inner else "docs/images/"), ROW
        if "words" in REPOS[own]:
            w = REPOS[own]["words"]
            alt = f"{own}. {w['first']} {w['second']}. {w['small']}"
            top = picture("banner", alt, "docs/images/", ' width="100%"').replace("<picture><source", "<picture>\n    <source").replace("><img", ">\n    <img").replace("></picture>", ">\n  </picture>")
            new, find = f'<p align="center">\n  {top}\n</p>\n\n{new}', HEAD
        text, found = find.subn(lambda m: new, text.replace("\r\n", "\n"), count=1)
        if not found:
            sys.exit(f"{path}: found no row to replace")
        with open(path, "w", encoding="utf-8", newline="") as f:
            f.write(text.replace("\n", breaks))
        print(path)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def wait_for_memory(least=3 << 30):
    """Waits until the computer has 3 GB of free memory: a browser started with less may bring other work down."""
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [("size", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in ("total", "free", "page_total", "page_free", "virtual_total", "virtual_free", "extended")]

    while True:
        now = Status(size=ctypes.sizeof(Status))
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(now))
        if now.free >= least:
            return
        print(f"{now.free / (1 << 30):.1f} GB free, waiting for 3 GB", flush=True)
        time.sleep(10)


def screenshot(svg, png, width, height):
    """The drawing as a PNG, through Edge without a window, once there is memory for it."""
    wait_for_memory()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        page = pathlib.Path(tmp) / "page.html"
        page.write_text(f"<!DOCTYPE html><meta charset=utf-8><style>body{{margin:0}}svg{{display:block}}</style>{svg}", encoding="utf-8")
        subprocess.run([r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "--headless", "--disable-gpu", "--no-first-run", f"--user-data-dir={tmp}/profile", "--hide-scrollbars",
                        f"--window-size={width},{height}", f"--screenshot={png}", page.as_uri()], check=True, capture_output=True, timeout=60)


def main(args):
    png = "--png" in args
    args = [a for a in args if a != "--png"]
    own, folder = (args[0], pathlib.Path(args[1]).resolve()) if args else ("Dataspatium", ROOT)
    images = folder / "docs" / "images"
    for theme in THEMES:
        for repo in REPOS:
            write(images / "repos" / f"{repo.lower()}-{theme}.svg", button(repo, own, theme))
        if own == "Dataspatium":
            for lang, words in WORDS.items():
                write(images / f"banner-{lang}-{theme}.svg", banner(own, words, layers, theme))
        elif "words" in REPOS[own]:
            write(images / f"banner-{theme}.svg", banner(own, REPOS[own]["words"], REPOS[own]["art"], theme))
    if png and "words" in REPOS[own]:
        screenshot(banner(own, REPOS[own]["words"], REPOS[own]["art"], "light", 640), images / "social-preview.png", W, 640)
    put_row(own, folder)


if __name__ == "__main__":
    main(sys.argv[1:])
