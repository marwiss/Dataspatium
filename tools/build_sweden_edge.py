#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write src/data/sweden-edge.js: Sweden's land border as its neighbours' authorities have it (P-2232).

The border towards Norway comes from Kartverket's N1000 Kartdata and the one towards Finland from Statistikcentralen's municipal
division 1:1 000 000, both CC BY 4.0. They follow it more closely than the boundaries for thematic maps in presets/geo. It runs from
the Iddefjord to Treriksröset and down to the mouth of the Torne älv, simplified to TOLERANCE_KM (Douglas-Peucker), with four
decimals, as steps from one point to the next. The sea on both sides is data/measure's own.

Usage: python -I tools/build_sweden_edge.py --cache FOLDER   (the downloads are kept there: no-n1000.zip and fi-kunta1000k.json)
"""
import argparse
import io
import json
import math
import sys
import urllib.request
import zipfile
from pathlib import Path

THREE = (20.5484, 69.0600)   # Treriksröset
SOUTH = (11.17, 59.09)       # the mouth of the Iddefjord
EAST = (24.15, 65.80)        # the mouth of the Torne älv
NEAR_KM = 4
TOLERANCE_KM = 0.1
NO = "https://nedlasting.geonorge.no/geonorge/Basisdata/N1000Kartdata/GML/Basisdata_0000_Norge_4258_N1000Kartdata_GML.zip"
FI = ("https://geo.stat.fi/geoserver/tilastointialueet/wfs?service=WFS&version=2.0.0&request=GetFeature"
      "&typeName=tilastointialueet:kunta1000k_2026&outputFormat=application/json&srsName=EPSG:4326")
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_nordic_boundaries as nordic  # noqa: E402


def fetch(url, path):
    if not path.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "boundary-build"}), timeout=600) as res:
            path.write_bytes(res.read())
    return path.read_bytes()


def degrees(polygons):
    """The rings of polygons in nordic's whole numbers, closed, in degrees."""
    for polygon in polygons:
        for ring in polygon:
            points = [(x / nordic.Q, y / nordic.Q) for x, y in ring]
            yield points + points[:1]


def norway(cache):
    archive = zipfile.ZipFile(io.BytesIO(fetch(NO, cache / "no-n1000.zip")))
    member = next(n for n in archive.namelist() if n.endswith("AdministrativeOmrader_GML.gml"))
    return degrees([p for _name, el in nordic.gml_features(archive.read(member), {"Kommune"}) for p in nordic.gml_polygons(el)])


def finland(cache):
    return degrees([p for f in json.loads(fetch(FI, cache / "fi-kunta1000k.json"))["features"] for p in nordic.geojson_polygons(f["geometry"])])


def rings(path):
    for feature in json.loads(path.read_text(encoding="utf-8"))["features"]:
        g = feature["geometry"]
        for polygon in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            for ring in polygon:
                yield [tuple(p) for p in ring]


def outer(areas):
    """The largest ring round all the areas: the edges that two areas do not share, one after the other."""
    edges = {}
    for ring in areas:
        for a, b in zip(ring, ring[1:]):
            key = frozenset((a, b))
            edges[key] = None if key in edges else (a, b)
    after = {}
    for edge in edges.values():
        if edge:
            after.setdefault(edge[0], []).append(edge[1])
    best = []
    while after:
        run = [next(iter(after))]
        while run[-1] in after:
            here = run[-1]
            run.append(after[here].pop())
            if not after[here]:
                del after[here]
        best = max(best, run, key=len)
    return best


def km(p, a, b=None):
    b = b or a
    k = math.cos(math.radians(p[1]))
    x, y, u, v = (p[0] - a[0]) * k, p[1] - a[1], (b[0] - a[0]) * k, b[1] - a[1]
    size = u * u + v * v
    t = max(0, min(1, (x * u + y * v) / size)) if size else 0
    return math.hypot(x - t * u, y - t * v) * 111.2


def between(ring, start, end, sweden):
    """The part of a ring from the point nearest `start` to the one nearest `end` that goes along Sweden."""
    ring = ring[:-1] if ring[0] == ring[-1] else ring
    i, j = (min(range(len(ring)), key=lambda n: km(ring[n], p)) for p in (start, end))
    n = len(ring)
    one = [ring[(i + k) % n] for k in range((j - i) % n + 1)]
    two = [ring[(i - k) % n] for k in range((i - j) % n + 1)]

    def off(part):
        return max(min(km(p, a, b) for a, b in zip(sweden, sweden[1:]) if abs(a[1] - p[1]) < 0.5) if 55 < p[1] < 69.3 else 99 for p in part[::5])
    part = min((one, two), key=off)
    if off(part) > NEAR_KM:
        raise SystemExit("the border does not follow Sweden: %.1f km off" % off(part))
    return part


def simpler(line):
    """Douglas-Peucker."""
    keep, todo = {0, len(line) - 1}, [(0, len(line) - 1)]
    while todo:
        i, j = todo.pop()
        far = max(((km(line[n], line[i], line[j]), n) for n in range(i + 1, j)), default=(0, 0))
        if far[0] > TOLERANCE_KM:
            keep.add(far[1])
            todo += [(i, far[1]), (far[1], j)]
    return [line[n] for n in sorted(keep)]


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--cache", required=True)
    cache = Path(parser.parse_args(argv[1:]).cache)
    cache.mkdir(parents=True, exist_ok=True)
    sweden = outer(rings(ROOT / "presets/geo/lan.geojson"))
    line = simpler(between(outer(norway(cache)), SOUTH, THREE, sweden)) + simpler(between(outer(finland(cache)), THREE, EAST, sweden))
    whole = [(round(x * 1e4), round(y * 1e4)) for x, y in line]
    whole = [p for i, p in enumerate(whole) if not i or p != whole[i - 1]]
    steps = [n for i, p in enumerate(whole) for n in (p if not i else (p[0] - whole[i - 1][0], p[1] - whole[i - 1][1]))]
    rows, row = [], ""
    for n in steps:
        if len(row) > 150:
            rows.append(row)
            row = ""
        row += "%d," % n
    rows.append(row.rstrip(","))
    out = "\n".join([
        "// @ts-check", "// SPDX-License-Identifier: CC-BY-4.0",
        "// Written by tools/build_sweden_edge.py from open boundaries; do not edit, run the tool.",
        "// © Kartverket (N1000 Kartdata) and Tilastokeskus / Statistikcentralen (kunta1000k_2026), CC BY 4.0; joined, simplified to 100 m and rounded.",
        "/** Sweden's land border, from the Iddefjord by Treriksröset to the mouth of the Torne älv: [longitude, latitude] in ten-thousandths of a degree, the first whole and then each step. */",
        "(function () {", "  'use strict';", "  globalThis.Dataspatium.define('data/sweden-edge', [], () => ["] + ["    " + r for r in rows] + ["  ]);", "})();", ""])
    (ROOT / "src/data/sweden-edge.js").write_text(out, encoding="utf-8", newline="\n")
    print("wrote src/data/sweden-edge.js: %d points, %d bytes" % (len(whole), len(out.encode())))


if __name__ == "__main__":
    main(sys.argv)
