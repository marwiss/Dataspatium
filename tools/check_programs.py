#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Tries the app's files in other programs (P-456, P-303, P-216), on Linux: the job "programs" in .github/workflows/tests.yml.

  python tools/check_programs.py                      everything: the page makes the files, the programs open them
  python tools/check_programs.py --only dxf,gltf      some of them: ifc, dxf, ogr, librecad, gltf, cityjson, freecad, bonsai, edits, bcf, bridge
  python tools/check_programs.py --again 100          and Blender started so many times on the file one wall of which once had no volume (P-3098)
  python tools/check_programs.py --files FOLDER       files made earlier, without the page (and without the merge of what was saved)

tests/program-files.test.js makes the files in Chrome and writes them to its log. FreeCAD, LibreCAD, Blender with Bonsai, cjval and
Khronos' glTF validator (and GDAL from Ubuntu's packages) are fetched from their makers at pinned versions, compared with their SHA-256 before they are used, and only
run: nothing of them is in the repository or the app. Their own words are in the log. No keys and no course files.

"freecad" and "bonsai" also compare each wall's volume with the one reckoned by hand, in the copies after the model views too, and with a
large model (P-1707); "edits" has Bonsai change walls and compares what they are then (P-1458); "bcf" has it answer an issue (P-1665).

A line "ok" or "FAIL" is a check; a line "told" is what a program said that is no fault of the file, or is known and decided.
Exit code: 0 all passed, 1 something failed, 2 the files could not be made.
"""
from __future__ import annotations

import argparse
import base64
import collections
import contextlib
import functools
import glob
import hashlib
import http.server
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
GITHUB = "https://github.com/"
# name: (address, SHA-256). The sums are the makers' own (GitHub's digest of the release's file, Blender's .sha256), but for the glTF
# validator, whose release has none: that one was reckoned from the file on 2026-12-23.
PINS = {
    "freecad": (GITHUB + "FreeCAD/FreeCAD/releases/download/26.3/FreeCAD_26.3-Linux-x86_64.AppImage", "e2028091b1e4168ce75f62f49e9a6694932f7865911a712efed1368ee96c39b2"),
    "librecad": (GITHUB + "LibreCAD/LibreCAD/releases/download/v2.2.1.6/LibreCAD-v2.2.1.6-x86_64.AppImage", "f2d86e6a40ec684b758c821eff3496a7d36e69f17519cde0b508a66d72c5754c"),
    "blender": ("https://download.blender.org/release/Blender4.5/blender-4.5.18-linux-x64.tar.xz", "1109ac2261edee8d1074283ddefc6f150a7590e1d6c73ac00144ce64cc81ffad"),
    "bonsai": (GITHUB + "IfcOpenShell/IfcOpenShell/releases/download/bonsai-0.9.0post1/bonsai_py311-0.9.0-post1-py311-linux-x64.zip", "c6e486d096a05584c18fa03ae92ac7799998a4bb6d975161c698d02aa5bb79e2"),
    "gltf": (GITHUB + "KhronosGroup/glTF-Validator/releases/download/2.0.0-dev.3.10/gltf_validator-2.0.0-dev.3.10-linux64.tar.xz", "168eba887964125abe17ae97899b38d0b3cfd73c266c78424c194929ddcbc522"),
}
RESULT = {"pass": 0, "fail": 0}


def say(*parts):
    print(" ".join(str(p) for p in parts), flush=True)


def told(who, what):
    say("  told %s :: %s" % (who, str(what).replace("\n", " | ")[:1200]))


def check(name, fn):
    """One check: its failure is told and the rest go on."""
    t0 = time.time()
    try:
        note = fn()
        RESULT["pass"] += 1
        say("  ok   %s (%.1f s)%s" % (name, time.time() - t0, " :: " + str(note) if note else ""))
        return True
    except Exception as err:  # noqa: BLE001 - told here
        RESULT["fail"] += 1
        say("  FAIL %s :: %s: %s" % (name, type(err).__name__, str(err).replace("\n", " | ")[:1500]))
        return False


def need(value, what):
    if not value:
        raise AssertionError(what)


def run(argv, timeout=600, env=None, cwd=None):
    """(exit code, stdout and stderr together); a program that hangs is stopped, and that is a failure with what it said."""
    proc = subprocess.Popen([str(a) for a in argv], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=dict(os.environ, **(env or {})), cwd=cwd, start_new_session=os.name != "nt")
    try:
        out, _ = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        end(proc)
        out, _ = proc.communicate()
        raise RuntimeError("no answer in %d s: %s" % (timeout, out.decode("utf-8", "replace")[-1200:]))
    return proc.returncode, out.decode("utf-8", "replace")


def end(proc):
    """Stop a program this script started, with what it started itself (its own process group)."""
    try:
        if os.name == "nt":
            proc.kill()
        else:
            os.killpg(proc.pid, 9)
    except OSError:
        pass


def complaints(text, most=12):
    """The lines of a program's words that complain, each once."""
    seen = collections.Counter(l.strip()[:300] for l in text.splitlines() if re.search(r"(?i)error|warning|exception|traceback|failed|not supported|unsupported|assert", l))
    return ["%s%s" % (l, " (x%d)" % n if n > 1 else "") for l, n in seen.most_common(most)]


def key():
    """The name of the archives in GitHub's cache: another when a pin changes."""
    return "programs-" + hashlib.sha256(json.dumps(PINS, sort_keys=True).encode()).hexdigest()[:16]


def gather(work):
    """Every pinned archive, from the folder when it is there already (GitHub's cache) or from its maker. A refusal is told and stops
    nothing here; whether all are there is said to the workflow, which keeps only a whole set."""
    whole = True
    for name, (url, _) in PINS.items():
        had = (work / "fetched" / name / url.rsplit("/", 1)[1]).exists()
        try:
            path = fetch(name, work)
            say("- %s: %s, %d MB, its sum is right" % (name, "kept from an earlier run" if had else "fetched", path.stat().st_size >> 20))
        except Exception as err:  # noqa: BLE001 - told, and the others go on
            whole = False
            say("- %s: not there: %s" % (name, str(err).replace("\n", " ")[:300]))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as fh:
            fh.write("whole=%s\n" % ("true" if whole else "false"))
    return 0


def fetch(name, work):
    """A pinned file, whole and compared with its sum before anything opens it; one that lies there with another sum is fetched anew."""
    url, want = PINS[name]
    path = work / "fetched" / name / url.rsplit("/", 1)[1]
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        with open(path, "rb") as fh:
            right = hashlib.file_digest(fh, "sha256").hexdigest() == want
        if not right:
            path.unlink()
    if not path.exists():
        digest = hashlib.sha256()
        part = path.with_suffix(".part")
        try:
            with urllib.request.urlopen(url, timeout=120) as res, open(part, "wb") as fh:
                for block in iter(lambda: res.read(1 << 20), b""):
                    digest.update(block)
                    fh.write(block)
        except urllib.error.HTTPError as err:  # a refusal is told with who refused and is not tried another way
            raise RuntimeError("%s: %s answered %d %s (server %s, rate limit left %s): %s" % (name, url, err.code, err.reason, err.headers.get("server"), err.headers.get("x-ratelimit-remaining"), err.read()[:300].decode("utf-8", "replace"))) from None
        if digest.hexdigest() != want:
            part.unlink()
            raise RuntimeError("%s: SHA-256 %s is not the pinned one" % (name, digest.hexdigest()))
        part.rename(path)
    return path


def appimage(name, work):
    """An AppImage unpacked (no FUSE is needed), and its start file."""
    path = fetch(name, work)
    root = path.parent / "squashfs-root"
    if not root.exists():
        path.chmod(0o755)
        code, out = run([path, "--appimage-extract"], cwd=path.parent)
        need(code == 0 and (root / "AppRun").exists(), "not unpacked: " + out[-400:])
    return root / "AppRun"


# ---- the files the app makes ----
def page(query, work, env=None, limit=1800):
    """tests/program-files.test.js in Chrome; (exit code, what it said, the log's text)."""
    tmp = work / ("page-%d" % time.time_ns())
    tmp.mkdir(parents=True)
    code, out = run(["bash", ROOT / "tools" / "run-tests.sh", "--url", "tests/index.html?files=program-files&program=1&" + query, "--browsers", "chromium", "--timeout", str(limit)],
                    timeout=limit + 200, env=dict(env or {}, TMPDIR=str(tmp)), cwd=ROOT)
    logs = "".join(open(p, encoding="utf-8", errors="replace").read() for p in glob.glob(str(tmp / "**" / "chromium.log"), recursive=True))
    say("\n".join(l for l in out.splitlines() if "DATASPATIUM-FILE" not in l)[-6000:])
    return code, out, logs


def unpack(log, folder):
    """The files out of the page's log."""
    files = {}
    for name, part, parts, data in re.findall(r"DATASPATIUM-FILE: ([a-z0-9.-]+) (\d+)/(\d+) ([A-Za-z0-9+/=]+)", log):
        if part == "1":  # a file written again takes the place of the earlier one
            files[name] = (int(parts), {})
        files.setdefault(name, (int(parts), {}))[1][int(part)] = data
    folder.mkdir(parents=True, exist_ok=True)
    for name, (parts, got) in files.items():
        if len(got) != parts:
            raise RuntimeError("%s has %d of %d parts in the log" % (name, len(got), parts))
        (folder / name).write_bytes(base64.b64decode("".join(got[i] for i in range(1, parts + 1))))
    return sorted(files)


# ---- IFC, as IfcOpenShell reads it: what the programs are compared with ----
def known(files):
    """What the page says the files are to hold: the volumes of the walls, and the issues of the BCF file."""
    path = files / "kanda.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def volumes(files, name, walls, others):
    """The walls' volumes ({GlobalId: [name, m3]}) as a program made them, against those known by hand (by the wall's name), or against
    the same program's of the file it is a copy of; within 2 dm3 or half a per cent. The words of it, or a failure."""
    import ifcopenshell  # type: ignore
    want = known(files).get(name)
    if want is None:
        return ""
    if isinstance(want, str):
        want = {g: v[1] for g, v in others[want]["walls"].items()}
        need(sorted(want) == sorted(walls), "walls %s, but %s" % (sorted(walls), sorted(want)))
        pairs = [(walls[g][0], walls[g][1], v) for g, v in want.items()]
    else:
        # The names out of the file: FreeCAD gives two of the same name one each.
        model = ifcopenshell.open(str(files / name))
        names = {w.GlobalId: w.Name for w in model.by_type("IfcWall")}
        need(sorted(names) == sorted(walls), "%d walls of %d" % (len(walls), len(names)))
        pairs = [(names[g], v[1], want[names[g]]) for g, v in walls.items()]
    off = sorted({"%s %.3f, not %.3f" % (n, got, v) for n, got, v in pairs if abs(got - v) > max(0.002, 0.005 * v)})
    need(pairs and not off, "volumes of %d walls; wrong: %s" % (len(pairs), off[:12]))
    return "%d walls of the volumes known, " % len(pairs)


def measured(path):
    """The volumes of the walls as IfcOpenShell makes them."""
    import ifcopenshell  # type: ignore
    import ifcopenshell.geom  # type: ignore
    import ifcopenshell.util.shape  # type: ignore
    settings = ifcopenshell.geom.settings()
    model = ifcopenshell.open(str(path))  # kept by name: its shapes need it as long as they are made
    return {w.GlobalId: [w.Name, ifcopenshell.util.shape.get_volume(ifcopenshell.geom.create_shape(settings, w).geometry)] for w in model.by_type("IfcWall") if w.Representation}


def ordered(paths):
    """The files to open in one go: the ordinary ones, and the large model with its copies by themselves."""
    big = [p for p in paths if p.name.startswith("stor")]
    return [("the files", [p for p in paths if p not in big])] + ([("the large model and its copies", big)] if big else [])


def facts(path):
    """What the file holds: products by class with a body, those of them that are no part of another element (a drawing's view volume is
    none), its drawings, and how deep (mm) the view volumes with a body are."""
    import ifcopenshell  # type: ignore
    import ifcopenshell.util.unit  # type: ignore
    m = ifcopenshell.open(str(path))
    bodies, wholes, depths = collections.Counter(), collections.Counter(), []
    for e in m.by_type("IfcProduct"):
        shape = getattr(e, "Representation", None)
        if shape and any(r.RepresentationIdentifier == "Body" for r in shape.Representations) and not e.is_a("IfcOpeningElement"):
            bodies[e.is_a()] += 1
            if e.is_a("IfcAnnotation") and e.ObjectType == "DRAWING":
                depths += [round(i.TreeRootExpression.ZLength * ifcopenshell.util.unit.calculate_unit_scale(m) * 1000) for r in shape.Representations for i in r.Items if i.is_a("IfcCsgSolid")]
                continue
            wholes[e.is_a()] += not any(r.is_a("IfcRelAggregates") and r.RelatingObject.is_a("IfcElement") for r in getattr(e, "Decomposes", ()))
    return {"schema": m.schema, "bodies": dict(bodies), "wholes": dict(wholes), "depths": sorted(depths), "drawings": [d.Name for d in m.by_type("IfcAnnotation") if d.ObjectType == "DRAWING"],
            "symbols": sum(1 for r in m.by_type("IfcShapeRepresentation") if r.RepresentationIdentifier == "Annotation" and r.ContextOfItems.ContextType == "Plan")}


def check_ifc(files):
    import ifcopenshell  # type: ignore
    import ifcopenshell.validate  # type: ignore
    for path in sorted(files.glob("*.ifc")):
        def one(path=path):
            log = ifcopenshell.validate.json_logger()
            ifcopenshell.validate.validate(ifcopenshell.open(str(path)), log, express_rules=True)
            need(not log.statements, "%d findings: %s" % (len(log.statements), ["%s %s %s" % (str(s.get("message"))[:200], s.get("attribute") or "", str(s.get("instance"))[:200]) for s in log.statements[:5]]))
            return json.dumps(facts(path), ensure_ascii=False)
        check("IFC %s: the schema and its rules" % path.name, one)
    seen = {}
    for name in [n for n in known(files) if (files / n).exists()]:
        def two(name=name):
            for n in {name, known(files)[name]} if isinstance(known(files)[name], str) else {name}:
                seen.setdefault(n, {"walls": measured(files / n)})
            return volumes(files, name, seen[name]["walls"], seen)
        check("IfcOpenShell %s: the walls' volumes" % name, two)


# ---- DXF ----
def check_dxf(files):
    import ezdxf  # type: ignore
    from ezdxf import bbox, recover  # type: ignore
    for path in sorted(files.glob("*.dxf")):
        def one(path=path):
            doc = ezdxf.readfile(path)  # the strict reader; recover below tells what it would mend
            auditor = doc.audit()
            _, mended = recover.readfile(path)
            need(not auditor.errors and not mended.errors, "errors: %s" % [str(e.message)[:200] for e in (auditor.errors + mended.errors)[:5]])
            if auditor.fixes:
                told("ezdxf " + path.name, "%d mended: %s" % (len(auditor.fixes), sorted({str(f.message)[:160] for f in auditor.fixes})[:5]))
            kinds = collections.Counter(e.dxftype() for e in doc.modelspace())
            need(sum(kinds.values()), "nothing in the model space")
            box = bbox.extents(doc.modelspace(), fast=True)
            return "%s, unit %s, %d layers, %s, %s to %s" % (doc.dxfversion, doc.header.get("$INSUNITS"), len(doc.layers), dict(kinds), [round(v, 1) for v in box.extmin], [round(v, 1) for v in box.extmax])
        check("ezdxf %s: read strictly and audited without errors" % path.name, one)


def words_of(doc):
    """The texts of the model space, as a person reads them."""
    return collections.Counter(e.dxf.text.strip() for e in doc.modelspace().query("TEXT"))


def check_house_dxf(files):
    """KIT's FZK-Haus: what its drawings say holds against what is drawn, as ezdxf reads it."""
    import ezdxf  # type: ignore
    from ezdxf.math import area  # type: ignore
    for path in sorted(files.glob("fzk*.dxf")):
        doc = ezdxf.readfile(path)
        space, mm = doc.modelspace(), {4: 1.0, 6: 1000.0}[doc.header.get("$INSUNITS")]

        def measures(doc=doc, space=space):
            # A program writes the text itself from the points and the style's factor; the block has what the app drew.
            numbers = []
            for d in space.query("DIMENSION"):
                drawn = "".join(t.dxf.text for t in doc.blocks.get(d.dxf.geometry).query("TEXT"))
                numbers.append((int(re.sub(r"\s", "", d.dxf.text or drawn)), d.get_measurement() * doc.dimstyles.get(d.dxf.dimstyle).dxf.dimlfac))
            off = [(t, round(v, 1)) for t, v in numbers if abs(t - v) > 1.0]
            need(len(numbers) > 50 and not off, "%d measures; wrong: %s" % (len(numbers), off[:5]))
            return "%d measures say their length" % len(numbers)

        def rooms(space=space, mm=mm):
            drawn = sorted(abs(area([v.dxf.location for v in p.vertices])) * mm * mm / 1e6 for p in space.query("POLYLINE[layer=='ROOMS']") if p.is_closed)
            said = sorted(float(m[1].replace(",", ".")) for m in (re.match(r"([\d.,]+)\s*m\u00b2$", e.dxf.text.strip()) for e in space.query("TEXT[layer=='ROOMS']")) if m)
            need(len(drawn) == 7 and len(said) == 7 and all(abs(a - b) <= 0.06 for a, b in zip(drawn, said)), "%s against %s" % (drawn, said))
            return "7 rooms of the areas they say"

        def hatches(space=space):
            got = [[v for tag, v in i.get_xdata("DATASPATIUM") if tag == 1000] if i.has_xdata("DATASPATIUM") else [] for i in space.query("INSERT[layer=='HATCH']")]
            need(len(got) > 20 and all(g and g[0].startswith("Hatch: ") for g in got), "%d hatches: %s" % (len(got), got[:3]))
            return "%d hatches say %s" % (len(got), sorted({g[0] for g in got}))
        check("ezdxf %s: every measure is as long as it says" % path.name, measures)
        check("ezdxf %s: every room is closed and as large as it says" % path.name, rooms)
        check("ezdxf %s: every hatching says its material and pattern" % path.name, hatches)


def check_ogr(files):
    """GDAL's reader (MIT), which QGIS too can read DXF with: the same layers and the same words as ezdxf finds, å, ü and ² among them."""
    import ezdxf  # type: ignore
    for path in sorted(files.glob("*.dxf")):
        def one(path=path):
            out = path.with_suffix(".ogr.geojson")
            code, text = run(["ogr2ogr", "-f", "GeoJSON", out, path], timeout=300)
            for line in complaints(text):
                told("GDAL " + path.name, line)
            need(code == 0 and out.exists(), "exit %s: %s" % (code, text[-600:]))
            seen = [f["properties"] for f in json.loads(out.read_text(encoding="utf-8"))["features"]]
            doc = ezdxf.readfile(path)
            # The layer 0 is what the lines within a block have, and a dimension's own texts are of its block.
            layers = [{e.dxf.layer for e in doc.modelspace()} - {"0"}, {f["Layer"] for f in seen} - {"0"}]
            need(layers[0] <= layers[1], "layers that GDAL does not find: %s" % sorted(layers[0] - layers[1]))
            words = words_of(doc) - collections.Counter(str(f.get("Text") or "").strip() for f in seen)
            need(not words, "texts that GDAL does not find: %s" % list(words)[:8])
            return "%d objects on %d layers, %d texts" % (len(seen), len(layers[1]), sum(words_of(doc).values()))
        check("GDAL %s: the same layers and texts" % path.name, one)


def drawn_in(pdf):
    """How many lines, curves and texts are drawn in a PDF (its page streams unpacked)."""
    count = 0
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", pdf, re.S):
        try:
            text = zlib.decompress(m.group(1))
        except zlib.error:
            continue
        count += len(re.findall(rb"[\d.] (?:l|c|re)\b", text)) + len(re.findall(rb"\bT[jJ]\b", text))
    return count


def check_librecad(files, work):
    app = appimage("librecad", work)
    for path in sorted(files.glob("*.dxf")):
        def one(path=path):
            out = work / "librecad" / (path.stem + ".pdf")
            out.parent.mkdir(exist_ok=True)
            code, text = run(["xvfb-run", "-a", app, "dxf2pdf", "-a", "-p", "420x297", "-o", out, path], timeout=300)
            for line in complaints(text):
                told("LibreCAD " + path.name, line)
            need(code == 0 and out.exists(), "exit %s: %s" % (code, text[-600:]))
            n = drawn_in(out.read_bytes())
            need(n >= 5, "only %d lines in the PDF it printed" % n)
            return "%d lines and texts printed" % n
        check("LibreCAD %s: opened and printed" % path.name, one)


# ---- glTF and CityJSON ----
def check_gltf(files, work):
    pack = fetch("gltf", work)
    tool = pack.parent / "gltf_validator"
    if not tool.exists():
        shutil.unpack_archive(pack, pack.parent, filter="data")
        tool = next(p for p in pack.parent.rglob("gltf_validator") if p.is_file())
        tool.chmod(0o755)
    for path in sorted(files.glob("*.glb")):
        def one(path=path):
            _, text = run([tool, "-o", path], timeout=300)
            report = json.loads(text[text.index("{"):text.rindex("}") + 1])
            issues = report["issues"]
            words = sorted({"%s %s" % (m["code"], m["message"][:160]) for m in issues.get("messages", [])})[:8]
            need(issues["numErrors"] == 0, "%d errors: %s" % (issues["numErrors"], words))
            if words:
                told("glTF validator " + path.name, "%d warnings, %d infos, %d hints: %s" % (issues["numWarnings"], issues["numInfos"], issues["numHints"], words))
            info = report["info"]
            need(info["totalTriangleCount"] > 0, "no triangles")
            return "%d draw calls, %d triangles, %d materials" % (info["drawCallCount"], info["totalTriangleCount"], info["materialCount"])
        check("glTF validator %s: without errors" % path.name, one)


def check_cityjson(files):
    for path in sorted(files.glob("*.city.json")):
        def schema(path=path):
            code, text = run([shutil.which("cjval") or "cjval", "--report", path])
            need(code == 0, text[-600:])
            report = json.loads(text[text.index("{"):text.rindex("}") + 1])
            code, line = run([shutil.which("cjval") or "cjval", "--summary", path])
            for bad in complaints(line):
                told("cjval " + path.name, bad)
            need(report["valid"] is True, json.dumps(report, ensure_ascii=False)[:1200])
            return line.strip()[-200:]
        check("cjval %s: the schema and its extra checks" % path.name, schema)

        def info(path=path):
            code, text = run([pathlib.Path(sys.executable).parent / "cjio", path, "info"])
            need(code == 0 and "Building" in text, text[-600:])
            return re.sub(r"\s+", " ", text)[-300:]
        check("cjio %s: read" % path.name, info)


# ---- FreeCAD ----
# Both scripts take what to open from the environment and write what they saw as JSON: the programs' own output is for the log.
FREECAD_READS = """
import json, os, time, traceback
import FreeCAD
out = {}
def wall_volume(o, by_step):
    # A wall's shape there (nativeifc's get_decomposition) is a compound that also holds the doors and windows that fill its openings,
    # which stand in the tree beside the wall and not under it. Those solids, and only those that are found in it, are no part of the wall.
    from nativeifc import ifc_tools
    wall = ifc_tools.get_ifcfile(o)[o.StepId]
    held = [f.RelatedBuildingElement.id() for v in wall.HasOpenings for f in getattr(v.RelatedOpeningElement, "HasFillings", None) or []]
    solids = list(o.Shape.Solids); volume = o.Shape.Volume
    for i in held:
        shape = getattr(by_step.get(i), "Shape", None)
        for s in shape.Solids if shape is not None and not shape.isNull() else []:
            same = next((x for x in solids if abs(x.Volume - s.Volume) < 1e-6 * abs(s.Volume) and abs(x.Area - s.Area) < 1e-6 * s.Area), None)
            if same is not None: solids.remove(same); volume -= same.Volume
    return volume / 1e9
for path in json.loads(os.environ["DM_FILES"]):
    name = os.path.basename(path); seen = out[name] = {}; begun = time.time()
    try:
        if path.endswith(".ifc"):
            from nativeifc import ifc_import
            doc = FreeCAD.newDocument("m%d" % len(out))
            ifc_import.insert(path, doc.Name, strategy=2, shapemode=0, switchwb=False, silent=True, singledoc=True)
        else:
            import importDXF
            doc = importDXF.open(path)
        doc.recompute(); seen["objects"] = {}; seen["shapes"] = {}; seen["volume"] = 0.0; seen["walls"] = {}
        by_step = {o.StepId: o for o in doc.Objects if hasattr(o, "StepId")}
        for o in doc.Objects:
            kind = str(getattr(o, "IfcClass", "") or getattr(o, "Class", "") or o.TypeId)
            seen["objects"][kind] = seen["objects"].get(kind, 0) + 1
            if kind == "IfcAnnotation" and hasattr(o, "Depth") and o.Depth.Value > 0: seen.setdefault("depths", []).append(round(o.Depth.Value))
            shape = getattr(o, "Shape", None)
            if shape is not None and not shape.isNull():
                seen["shapes"][kind] = seen["shapes"].get(kind, 0) + 1
                if path.endswith(".ifc"): seen["volume"] += shape.Volume / 1e9
                if kind.startswith("IfcWall"): seen["walls"][str(getattr(o, "GlobalId", "") or o.Name)] = [o.Label, wall_volume(o, by_step)]
                box = shape.BoundBox; b = seen.setdefault("box", [box.XMin, box.YMin, box.XMax, box.YMax]); seen["box"] = [min(b[0], box.XMin), min(b[1], box.YMin), max(b[2], box.XMax), max(b[3], box.YMax)]
    except Exception:
        seen["error"] = traceback.format_exc()
    seen["seconds"] = round(time.time() - begun, 1)
with open(os.environ["DM_OUT"], "w") as fh: json.dump(out, fh)
os._exit(0)
"""


def check_freecad(files, work):
    app = appimage("freecad", work)
    script, out = work / "freecad-reads.py", work / "freecad.json"
    script.write_text(FREECAD_READS, encoding="utf-8")
    paths = sorted(files.glob("*.ifc")) + sorted(files.glob("*.dxf"))
    seen = {}

    def opens(paths):
        out.unlink(missing_ok=True)
        env = {"DM_FILES": json.dumps([str(p) for p in paths]), "DM_OUT": str(out), "HOME": str(home(work, "freecad"))}
        _, text = run([app, "freecadcmd", script], timeout=1200, env=env)
        if not out.exists():  # an AppRun that does not take the program's name
            text += run([app.parent / "usr" / "bin" / "freecadcmd", script], timeout=1200, env=env)[1]
        for line in complaints(text):
            told("FreeCAD", line)
        need(out.exists(), text[-1500:])
        seen.update(json.loads(out.read_text()))
    for what, some in ordered(paths):
        check("FreeCAD starts without a window and reads " + what, functools.partial(opens, some))
    for path in [p for p in paths if p.name in seen]:
        def one(path=path):
            got = seen[path.name]
            need("error" not in got, got.get("error", "")[-1200:])
            if path.suffix == ".ifc":
                held = facts(path)
                want = held["wholes"]
                # A space is there but has no shape in FreeCAD's tree unless asked for, and a roof is one object with its slabs' shapes.
                lacks = {k: n for k, n in want.items() if k != "IfcSpace" and got["shapes"].get(k, 0) < n}
                need(not lacks, "without a shape: %s of %s" % (lacks, got))
                # A drawing's camera never has a shape there: FreeCAD (nativeifc's get_sectionplane) makes it a section plane, as deep as its body.
                need(sorted(got.get("depths", [])) == held["depths"], "section planes %s of the drawings' %s" % (got.get("depths"), held["depths"]))
                return "%s%s s, %s" % (volumes(files, path.name, got["walls"], seen), got["seconds"], json.dumps({k: v for k, v in got.items() if k != "walls"})[:600])
            else:
                need(sum(got["shapes"].values()) > 0, "no shapes: %s" % got)
            return json.dumps({k: v for k, v in got.items() if k != "walls"})[:700]
        check("FreeCAD %s" % path.name, one)


def home(work, name):
    """A home folder of its own for a program, so that nothing it keeps is anybody's."""
    path = work / "home" / name
    path.mkdir(parents=True, exist_ok=True)
    return path


# ---- Blender with Bonsai ----
# A wall as it stands in Blender: how much its mesh holds, in m3.
BONSAI_WALLS = """
import collections, json, os, time, traceback
import bpy, bmesh
def dm_walls(tool):
    out = {}
    for o in bpy.data.objects:
        e = tool.Ifc.get_entity(o)
        if not e or not e.is_a("IfcWall") or o.type != "MESH" or not len(o.data.vertices): continue
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        out[e.GlobalId] = [e.Name, abs(bm.calc_volume(signed=True))]; bm.free()
    return out
"""
BONSAI_READS = BONSAI_WALLS + """
def dm_shapes(tool):
    # What a wall's volume was reckoned from, for the day it is wrong: its mesh as it stands and with its corners put together.
    out = {}
    for o in bpy.data.objects:
        e = tool.Ifc.get_entity(o)
        if not e or not e.is_a("IfcWall") or o.type != "MESH": continue
        told = {"object": o.name, "corners": len(o.data.vertices), "faces": len(o.data.polygons), "sides": [round(max(c) - min(c), 4) for c in zip(*[v.co[:] for v in o.data.vertices])]}
        bm = bmesh.new(); bm.from_mesh(o.data); told["volume as it stands"] = round(bm.calc_volume(signed=True), 4)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); told["corners put together"] = len(bm.verts); told["open edges"] = sum(1 for x in bm.edges if len(x.link_faces) != 2)
        told["volume then"] = round(bm.calc_volume(signed=True), 4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); told["volume with the faces turned"] = round(bm.calc_volume(signed=True), 4); bm.free()
        out.setdefault(e.GlobalId, []).append(told)
    return out
out = {}
def drawing(tool, d):
    # In the background Bonsai's Activate Drawing wants a window, so what it calls is called here, and its panel's data is read, before the drawing is made.
    import bonsai.core.drawing as core
    from bonsai.bim.module.drawing.data import DrawingsData
    core.activate_drawing_view(tool.Ifc, tool.Blender, tool.Drawing, drawing=d)
    if tool.Drawing.is_camera_orthographic(): core.sync_references(tool.Ifc, tool.Collector, tool.Drawing, drawing=d)
    DrawingsData.load()
    bpy.ops.bim.create_drawing()
for path in json.loads(os.environ["DM_FILES"]):
    seen = out[os.path.basename(path)] = {}
    try:
        begun = time.time(); bpy.ops.bim.load_project(filepath=path); seen["seconds"] = round(time.time() - begun, 1)
        import bonsai.tool as tool
        objects = collections.Counter(); meshes = collections.Counter()
        for o in bpy.data.objects:
            e = tool.Ifc.get_entity(o)
            if not e: continue
            objects[e.is_a()] += 1
            if o.type == "MESH" and len(o.data.vertices): meshes[e.is_a()] += 1
        seen.update(objects=objects, meshes=meshes, drawings={}, walls=dm_walls(tool), shapes=dm_shapes(tool))
        bpy.ops.bim.load_drawings()
        folder = os.path.join(os.path.dirname(path), "drawings")
        for d in [a for a in tool.Ifc.get().by_type("IfcAnnotation") if a.ObjectType == "DRAWING"]:
            name = d.Name; before = set(os.listdir(folder)) if os.path.isdir(folder) else set()
            told = {"view": tool.Drawing.get_drawing_target_view(d)}
            try:
                drawing(tool, d)
                made = sorted((set(os.listdir(folder)) if os.path.isdir(folder) else set()) - before); told["made"] = {f: os.path.getsize(os.path.join(folder, f)) for f in made}
                told["paths"] = sum(open(os.path.join(folder, f), encoding="utf-8").read().count("<path") for f in made if f.endswith(".svg"))
            except Exception: told["error"] = traceback.format_exc()[-900:]
            seen["drawings"][name] = told
    except Exception: seen["error"] = traceback.format_exc()
with open(os.environ["DM_OUT"], "w") as fh: json.dump(out, fh)
"""


def blender(work):
    """Blender with Bonsai as its extension, in a home of its own; (the program, its environment)."""
    pack = fetch("blender", work)
    exe = pack.parent / pack.name.replace(".tar.xz", "") / "blender"
    env = {"HOME": str(home(work, "blender"))}
    if not exe.exists():
        code, out = run(["tar", "-xf", pack, "-C", pack.parent])
        need(code == 0, out[-400:])
        code, out = run([exe, "--command", "extension", "install-file", "-r", "user_default", "-e", fetch("bonsai", work)], env=env)
        for line in complaints(out):
            told("Blender installs Bonsai", line)
        need(code == 0, out[-1200:])
    return exe, env


def check_bonsai(files, work, again=0):
    exe, env = blender(work)
    script, out = work / "bonsai-reads.py", work / "bonsai.json"
    script.write_text(BONSAI_READS, encoding="utf-8")
    paths = []
    for path in sorted(files.glob("*.ifc")):  # copies: Bonsai puts its drawings beside the file
        copy = work / "bonsai" / path.stem / path.name
        copy.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(path, copy)
        paths.append(copy)
    seen = {}

    def reads(paths, quiet=False):
        """What a Blender of its own makes of the files, by their names."""
        out.unlink(missing_ok=True)
        _, text = run([exe, "--background", "--python", script], timeout=1500, env=dict(env, DM_FILES=json.dumps([str(p) for p in paths]), DM_OUT=str(out)))
        for line in [] if quiet else complaints(text):
            told("Bonsai", line)
        need(out.exists(), text[-1500:])
        return json.loads(out.read_text())

    def opens(paths):
        seen.update(reads(paths))

    def volumes_of(path):
        """The walls' volumes held against those known. One that is wrong is read once more, in a Blender started anew, and both readings are told: Bonsai
        gave a wall no volume in 1 run of 14 of the very same file (P-3098). A file that is wrong both times is wrong."""
        try:
            return volumes(files, path.name, seen[path.name]["walls"], seen)
        except AssertionError as err:
            base = known(files).get(path.name)  # a copy's volumes are held against those of the file it is made from, which may be the wrong ones
            more = reads([path] + [p for p in paths if p.name == base])
            for name, got in more.items():
                for g in [g for g, v in got.get("walls", {}).items() if abs(v[1] - seen[name].get("walls", {}).get(g, v)[1]) > 0.0005]:
                    told("Bonsai %s read twice" % name, "%s: %.4f and then %.4f m3; first %s, then %s" % (got["walls"][g][0], seen[name]["walls"][g][1], got["walls"][g][1], seen[name]["shapes"].get(g), got["shapes"].get(g)))
            told("Bonsai %s read twice" % path.name, "the first time: %s" % err)
            need(all("error" not in got for got in more.values()), str([got.get("error") for got in more.values()])[-1200:])
            return "read twice, right the second time: " + volumes(files, path.name, more[path.name]["walls"], dict(seen, **more))
    for what, some in ordered(paths):
        check("Blender starts without a window and Bonsai reads " + what, functools.partial(opens, some))
    for path in [p for p in paths if p.name in seen]:
        # The app's own copy for Bonsai (P-864): each of its drawings opens there and is made, with lines on it.
        own = path.stem.endswith("-bonsai")

        def one(path=path, own=own):
            got = seen[path.name]
            need("error" not in got, got.get("error", "")[-1200:])
            want = facts(path)
            lacks = {k: n for k, n in want["bodies"].items() if got["meshes"].get(k, 0) < n and not (own and k == "IfcAnnotation")}
            need(not lacks, "without a mesh: %s of %s" % (lacks, got["meshes"]))
            need(sorted(got["drawings"]) == sorted(want["drawings"]), "drawings %s of %s" % (sorted(got["drawings"]), want["drawings"]))
            for name, d in got["drawings"].items():
                told("Bonsai %s, drawing %s" % (path.name, name), "listed under %s; %s" % (d["view"], "made %s with %s paths" % (d["made"], d.get("paths")) if d.get("made") else "not drawn: " + (d.get("error") or "nothing written")))
            need(not own or got["drawings"] and all(d.get("made") and d.get("paths") for d in got["drawings"].values()), "not all drawings were made")
            return "%s%s s, %s, %d drawings listed, %d drawn" % (volumes_of(path), got["seconds"], got["meshes"], len(got["drawings"]), sum(1 for d in got["drawings"].values() if d.get("made")))
        check("Bonsai " + path.name, one)
    if again:
        often(reads, [p for p in paths if p.name in ("andras.ifc", "halforslag.ifc")], again)


def often(reads, paths, times):
    """How often Bonsai measures the same walls otherwise: Blender started so many times on the same files, and what was measured told, not judged."""
    count, odd, t0 = collections.Counter(), {}, time.time()
    for _ in range(times):
        for name, got in reads(paths, quiet=True).items():
            for g, (wall, volume) in got.get("walls", {}).items():
                count[(name, wall, round(volume, 3))] += 1
                odd.setdefault((name, wall, round(volume, 3)), got["shapes"].get(g))
    for what, n in sorted(count.items()):
        told("Bonsai started %d times" % times, "%s, %s: %.3f m3 %d times; %s" % (*what, n, odd[what]))
    told("Bonsai started %d times" % times, "%.0f s" % (time.time() - t0))


# ---- Bonsai changes walls, and answers an issue ----
# Each edit by the operator its button has; what the walls hold is written down after each. Written against 0.9.0's operators.
BONSAI_EDITS = BONSAI_WALLS + """
out = {"steps": []}
def step(name, fn):
    told = {"name": name}
    try: told["did"] = str(fn())
    except Exception: told["error"] = traceback.format_exc()[-900:]
    try: told["walls"] = dm_walls(tool)
    except Exception: told["error"] = told.get("error", "") + traceback.format_exc()[-900:]
    out["steps"].append(told)
    with open(os.environ["DM_OUT"], "w") as fh: json.dump(out, fh)
def pick(name, cls="IfcWall"):
    bpy.ops.object.select_all(action="DESELECT")
    o = next(tool.Ifc.get_object(e) for e in tool.Ifc.get().by_type(cls) if e.Name == name)
    o.select_set(True); bpy.context.view_layer.objects.active = o
    return o
def longer(): pick("Vagg-A"); return bpy.ops.bim.change_layer_length(length=8)
def split():
    o = pick("Vagg-B"); bpy.context.scene.cursor.location = (2, 5, 0); return bpy.ops.bim.split_wall()
def higher(): pick("Vagg-C"); return bpy.ops.bim.change_extrusion_depth(depth=3)
def move():
    o = pick("F4", "IfcWindow"); o.location.x += 1; bpy.context.view_layer.update(); return bpy.ops.bim.recalculate_fill()
import bonsai.tool as tool
bpy.ops.bim.load_project(filepath=os.environ["DM_FILES"])
step("opened", lambda: "")
step("a wall made longer", longer); step("a wall split", split); step("a wall made higher", higher); step("a window moved", move)
step("saved", lambda: bpy.ops.bim.save_project(filepath=os.environ["DM_SAVED"], should_save_as=True))
"""
# After each edit: which wall, and the volumes of the walls of that name then, by hand: 6 to 8 m, cut at 2 m, 2.7 to 3 m high, and the same with its window 1 m on.
EDITED = {"a wall made longer": ("Vagg-A", [6.048]), "a wall split": ("Vagg-B", [1.62, 3.24]), "a wall made higher": ("Vagg-C", [3.168]), "a window moved": ("Vagg-D", [4.428])}


def check_edits(files, work):
    exe, env = blender(work)
    script, out, own, saved = work / "bonsai-edits.py", work / "bonsai-edits.json", work / "edits" / "andras.ifc", work / "edits" / "andrad.ifc"
    script.write_text(BONSAI_EDITS, encoding="utf-8")
    own.parent.mkdir(exist_ok=True)
    shutil.copy(files / "andras.ifc", own)
    steps = {}

    def edits():
        _, text = run([exe, "--background", "--python", script], timeout=900, env=dict(env, DM_FILES=str(own), DM_OUT=str(out), DM_SAVED=str(saved)))
        for line in complaints(text):
            told("Bonsai edits", line)
        need(out.exists(), text[-1500:])
        steps.update((s["name"], s) for s in json.loads(out.read_text())["steps"])
        volumes(files, "andras.ifc", steps["opened"]["walls"], {})
        need(saved.exists(), "nothing saved: %s" % steps.get("saved"))
    if not check("Bonsai opens the walls, changes them and saves", edits) and not steps:
        return
    kept = measured(saved) if saved.exists() else {}
    first = {n: [v] for n, v in steps["opened"]["walls"].values()}

    def right(walls, name, want):
        # The other half of a wall that was split has a name Bonsai gives it.
        got = sorted(v for n, v in walls.values() if n == name or (name == "Vagg-B" and n not in first))
        need(len(got) == len(want) and all(abs(a - b) <= 0.005 for a, b in zip(got, want)), "%s is %s m3, not %s" % (name, [round(v, 3) for v in got], want))

    for what, (name, want) in EDITED.items():
        def one(what=what, name=name, want=want):
            did = steps[what]
            need("error" not in did, did.get("error"))
            right(did["walls"], name, want)
            right(kept, name, want)
            return "%s m3, in the saved file too" % want
        if what != "a window moved":
            check("Bonsai: %s, and its volume is right" % what, one)
            continue
        try:  # Bonsai's own fault, known (P-938, B3): told, and told too when it is mended
            told("Bonsai: " + what, "the wall keeps its hole: " + one())
        except Exception as err:  # noqa: BLE001 - told here
            told("Bonsai: " + what, "%s: %s" % (type(err).__name__, err))

    def valid():
        import ifcopenshell  # type: ignore
        import ifcopenshell.validate  # type: ignore
        log = ifcopenshell.validate.json_logger()
        before, m = ifcopenshell.open(str(own)), ifcopenshell.open(str(saved))
        ifcopenshell.validate.validate(m, log, express_rules=True)
        for words, n in collections.Counter(str(s.get("message"))[:200] for s in log.statements).most_common(5):
            told("IfcOpenShell on what Bonsai saved", "%s (x%d)" % (words, n))
        gone = {r.GlobalId for r in before.by_type("IfcProduct")} - {r.GlobalId for r in m.by_type("IfcProduct")}
        need(not gone, "products that are gone: %s" % sorted(gone))
        return "every product is there still, %d findings" % len(log.statements)
    check("Bonsai: the file it saved", valid)


BONSAI_BCF = """
import json, os, traceback
import bpy
import bonsai.tool as tool
from bonsai.bim.module.bcf import bcfstore
out = {"topics": []}
def write():
    with open(os.environ["DM_OUT"], "w") as fh: json.dump(out, fh)
try:
    bpy.ops.bim.load_project(filepath=os.environ["DM_FILES"])
    bpy.ops.bim.load_bcf_project(filepath=os.environ["DM_BCF"])
    props = tool.Bcf.get_bcf_props(); book = bcfstore.BcfStore.get_bcfxml(); out["version"] = book.version.version_id
    for i, x in enumerate(props.topics):
        views = book.topics[x.name].viewpoints
        out["topics"].append({"guid": x.name, "title": x.title, "type": x.type, "status": x.status, "description": x.description, "views": list(views), "selection": sorted({g for v in views.values() for g in (v.get_selected_guids() or [])})})
    write()
    props.author = "Konstruktören"
    for i, x in enumerate(props.topics):
        yes = x.title.endswith("D1"); props.active_topic_index = i
        x.status = "Godkänt" if yes else "Avslaget"; out.setdefault("did", []).append(str(bpy.ops.bim.edit_bcf_topic()))
        props.comment = "Tätas mot brand" if yes else "Balk i vägen"; out["did"].append(str(bpy.ops.bim.add_bcf_comment()))
    bpy.ops.bim.save_bcf_project(filepath=os.environ["DM_SAVED"])
    write()
    for i, x in enumerate(props.topics):  # last: it wants a window's 3D view, which the background may lack
        props.active_topic_index = i
        try:
            bpy.ops.bim.activate_bcf_viewpoint(); c = bpy.data.objects["Viewpoint"]
            out["topics"][i].update(seen=sorted(tool.Ifc.get_entity(o).GlobalId for o in bpy.context.selected_objects if tool.Ifc.get_entity(o)), camera=[round(v, 3) for v in c.matrix_world.translation])
        except Exception: out["topics"][i]["seen"] = traceback.format_exc()[-600:]
except Exception: out["error"] = traceback.format_exc()[-1500:]
write()
"""


def check_bcf(files, work, made_here):
    exe, env = blender(work)
    folder = work / "bcf"
    folder.mkdir(exist_ok=True)
    script, out, saved = work / "bonsai-bcf.py", work / "bonsai-bcf.json", folder / "halforslag-svar.bcf"
    script.write_text(BONSAI_BCF, encoding="utf-8")
    for name in ("halforslag.ifc", "halforslag.bcf"):
        shutil.copy(files / name, folder / name)
    got = {}

    def reads():
        _, text = run([exe, "--background", "--python", script], timeout=600, env=dict(env, DM_FILES=str(folder / "halforslag.ifc"), DM_BCF=str(folder / "halforslag.bcf"), DM_OUT=str(out), DM_SAVED=str(saved)))
        for line in complaints(text):
            told("Bonsai and BCF", line)
        need(out.exists(), text[-1500:])
        got.update(json.loads(out.read_text()))
        by = {t["guid"]: t for t in got["topics"]}
        for x in known(files)["bcf"]:
            there = by.get(x["guid"])
            need(there, "no topic %s among %s" % (x["guid"], sorted(by)))
            off = {k: [there[k], x[k]] for k in ("title", "type", "status", "description") if there[k] != x[k]}
            need(not off and there["selection"] == sorted(set(x["selection"])) and len(there["views"]) == 1, "%s: %s, shows %s, not %s" % (x["title"], off, there["selection"], x["selection"]))
        need(len(by) == len(known(files)["bcf"]), "%d topics" % len(by))
        return "BCF %s, %d topics with title, type, status, description, viewpoint and what it shows" % (got["version"], len(by))
    check("Bonsai reads the provisions' BCF file as the app wrote it", reads)
    for t in got.get("topics", []):
        told("Bonsai shows " + t["title"], "the camera at %s, chosen: all it names" % t["camera"] if t.get("seen") == t["selection"] else t.get("seen"))

    def answers():
        need("error" not in got and saved.exists(), got.get("error", "nothing saved"))
        return got["did"]
    if check("Bonsai answers the issues and saves", answers) and made_here:
        with served(folder) as address:
            check("the app reads Bonsai's answers", lambda: need(page("saved=%s&bcf=1" % address, work, limit=600)[0] == 0, "the page's tests failed (above)"))


@contextlib.contextmanager
def served(folder):
    """The folder's files on this computer only, while the page reads them; its address, quoted, or run-tests.sh takes the page for an address."""
    class Served(http.server.SimpleHTTPRequestHandler):
        def end_headers(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            super().end_headers()

        def log_message(self, *args):
            pass
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Served, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield urllib.parse.quote("http://127.0.0.1:%d/" % server.server_port, safe="")
    finally:
        server.shutdown()


# ---- the bridge's Öppna i FreeCAD and Öppna i Bonsai, the whole way with a save ----
# What a person would do in the program once the bridge has opened the model: rename the storey, save, close.
FREECAD_BEFORE = """
import FreeCAD
p = FreeCAD.ParamGet("User parameter:BaseApp/Preferences/Mod/NativeIFC")
p.SetBool("AskAgain", False); p.SetBool("ProjectAskAgain", False); p.SetInt("ImportStrategy", 1); p.SetBool("SingleDoc", True)
"""
FREECAD_PERSON = """
import os, time, traceback
import FreeCAD
from PySide import QtCore
DM_START = time.time()
def dm_say(text):
    with open(os.environ["DM_SAID"], "a", encoding="utf-8") as fh: fh.write(text + "\\n")
def dm_windows():
    from PySide import QtGui
    return [w.windowTitle() or type(w).__name__ for w in QtGui.QApplication.topLevelWidgets() if w.isVisible()]
def dm_person():
    try:
        doc = FreeCAD.ActiveDocument
        hit = [o for o in (doc.Objects if doc else []) if str(getattr(o, "IfcClass", "") or getattr(o, "Class", "")) == "IfcBuildingStorey"]
        if not hit:
            if time.time() - DM_START > 240: raise RuntimeError("no storey in the document; windows %s" % dm_windows())
            QtCore.QTimer.singleShot(2000, dm_person); return
        from nativeifc import ifc_tools
        hit[0].Label = "Plan Ett"; doc.recompute(); ifc_tools.save(doc); dm_say("DM-PERSON saved")
    except Exception: dm_say(traceback.format_exc())
    QtCore.QTimer.singleShot(4000, lambda: os._exit(0))
QtCore.QTimer.singleShot(4000, dm_person)
"""
BONSAI_PERSON = """
import os, time, traceback
import bpy
DM_START = time.time()
def dm_say(text):
    with open(os.environ["DM_SAID"], "a", encoding="utf-8") as fh: fh.write(text + "\\n")
@bpy.app.handlers.persistent
def dm_person():
    try:
        import bonsai.tool as tool
        m = tool.Ifc.get()
        if m is None:
            if time.time() - DM_START > 240: raise RuntimeError("no model was loaded")
            return 2.0
        import ifcopenshell.api.attribute
        ifcopenshell.api.attribute.edit_attributes(m, product=m.by_type("IfcBuildingStorey")[0], attributes={"Name": "Plan Ett"})
        bpy.ops.bim.save_project(filepath=tool.Blender.get_bim_props().ifc_file, should_save_as=False); dm_say("DM-PERSON saved")
    except Exception: dm_say(traceback.format_exc())
    bpy.app.timers.register(lambda: os._exit(0), first_interval=4.0, persistent=True)
bpy.app.timers.register(dm_person, first_interval=6.0, persistent=True)
"""


def check_bridge(files, work, made_here):
    sys.path.insert(0, str(ROOT / "tools"))
    import db_bridge  # type: ignore
    blender_exe, blender_env = blender(work)
    freecad = appimage("freecad", work)
    source = files / "hus.ifc"
    saved = work / "saved"
    saved.mkdir(exist_ok=True)
    for app, exe, env, extra in (("freecad", freecad, {"HOME": str(home(work, "freecad-gui"))}, (FREECAD_BEFORE, FREECAD_PERSON)), ("bonsai", blender_exe, blender_env, (BONSAI_PERSON,))):
        said, did = work / (app + "-gui.log"), work / (app + "-person.log")

        def launch(argv, cwd, bridge_env, app=app, env=env, extra=extra, said=said, did=did):
            """The bridge's own command line on a screen that is not there, with the person's part beside it."""
            scripts = []
            for i, text in enumerate(extra):
                path = work / ("%s-person-%d.%s" % (app, i, "FCMacro" if app == "freecad" else "py"))
                path.write_text(text, encoding="utf-8")
                scripts.append(str(path))
            argv = [argv[0], scripts[0], *argv[1:], scripts[1]] if app == "freecad" else [*argv, "--python", scripts[0]]
            with open(said, "wb") as fh:
                return subprocess.Popen(["xvfb-run", "-a", "-s", "-screen 0 1400x1000x24", *argv], cwd=cwd, stdin=subprocess.DEVNULL, stdout=fh, stderr=subprocess.STDOUT, start_new_session=True,
                                        env=dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1", DM_SAID=str(did), **env, **(bridge_env or {})))

        def whole(app=app, exe=exe, launch=launch, said=said, did=did):
            edits = db_bridge.Edits({app: str(exe), "bonsai" if app == "freecad" else "freecad": "/nowhere"}, root=str(work / ("edit-" + app)), launch=launch)
            before = source.read_bytes()
            status, it = edits.start({"app": app, "name": "Hus åäö.ifc", "bytes": base64.b64encode(before).decode("ascii")})
            need(status == 201, it)
            proc = edits.items[it["id"]]["proc"]
            try:
                t0 = time.time()
                while time.time() - t0 < 420:
                    state = edits.state(it["id"])[1]
                    if state["state"] == "closed":
                        break
                    time.sleep(1)
                text = said.read_text(encoding="utf-8", errors="replace")
                for line in complaints(text):
                    told(app + " by the bridge", line)
                person = did.read_text(encoding="utf-8") if did.exists() else "the person's part never ran"
                need("DM-PERSON saved" in person and state["saves"] >= 1, "state %s: %s; the program: %s" % ({k: state[k] for k in ("state", "closedBy", "saves")}, person[-900:], text[-900:]))
                need(state["closedBy"] == "program", "the bridge did not see the program close: %s" % state)
                after = base64.b64decode(edits.file(it["id"])[1]["bytes"])
                (saved / (app + "-before.ifc")).write_bytes(before)
                (saved / (app + "-after.ifc")).write_bytes(after)
                import ifcopenshell  # type: ignore
                a, b = ifcopenshell.file.from_string(before.decode("utf-8")), ifcopenshell.file.from_string(after.decode("utf-8"))
                need([s.Name for s in b.by_type("IfcBuildingStorey")] == ["Plan Ett"], "the storey's name: %s" % [s.Name for s in b.by_type("IfcBuildingStorey")])
                guids = [{r.GlobalId for r in m.by_type("IfcRoot")} for m in (a, b)]
                need(guids[0] <= guids[1], "%d GlobalIds are gone" % len(guids[0] - guids[1]))
                same = sum(1 for r in a.by_type("IfcRoot") if b.by_guid(r.GlobalId).id() == r.id())
                need(edits.close(it["id"])[1]["removed"], "the folder was not removed")
                return "saved %d time(s), %d of %d objects keep their STEP id, %d new objects" % (state["saves"], same, len(guids[0]), len(guids[1] - guids[0]))
            finally:
                if proc.poll() is None:
                    end(proc)
        check("Öppna i %s through the bridge: opened, changed, saved, closed" % ("FreeCAD" if app == "freecad" else "Bonsai"), whole)

    done = [app for app in ("freecad", "bonsai") if (saved / (app + "-after.ifc")).exists()]
    if not made_here or not done:
        return  # the failures above say why nothing was saved

    with served(saved) as address:
        check("the app merges what %s saved with its own change" % " and ".join(done), lambda: need(page("saved=%s&programs=%s" % (address, ",".join(done)), work, limit=600)[0] == 0, "the page's tests failed (above)"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", default="", help="some of them: ifc,dxf,ogr,librecad,gltf,cityjson,freecad,bonsai,edits,bcf,bridge")
    ap.add_argument("--files", default="", help="a folder of files made earlier")
    ap.add_argument("--work", default="", help="a folder to work in (default: a temporary one)")
    ap.add_argument("--pins", action="store_true", help="only the name of the archives in GitHub's cache")
    ap.add_argument("--fetch", action="store_true", help="only the archives into the work folder")
    ap.add_argument("--again", type=int, default=0, help="start Blender so many times on the same walls, and tell what it measured")
    args = ap.parse_args()
    if args.pins:
        print("key=" + key())
        return 0
    work = pathlib.Path(args.work or tempfile.mkdtemp(prefix="dataspatium-programs-")).resolve()
    work.mkdir(parents=True, exist_ok=True)
    if args.fetch:
        return gather(work)
    files = pathlib.Path(args.files).resolve() if args.files else work / "files"
    if not args.files:
        code, _, log = page("python=1", work)
        names = unpack(log, files)
        say("===== %d files: %s" % (len(names), ", ".join("%s %d" % (n, (files / n).stat().st_size) for n in names)))
        if code:
            check("the page makes the files", lambda: need(False, "its tests failed (above); what was made is tried all the same"))
        if not names:
            return 2
    parts = [("ifc", lambda: check_ifc(files)), ("dxf", lambda: (check_dxf(files), check_house_dxf(files))), ("ogr", lambda: check_ogr(files)), ("librecad", lambda: check_librecad(files, work)), ("gltf", lambda: check_gltf(files, work)), ("cityjson", lambda: check_cityjson(files)),
             ("freecad", lambda: check_freecad(files, work)), ("bonsai", lambda: check_bonsai(files, work, args.again)), ("edits", lambda: check_edits(files, work)), ("bcf", lambda: check_bcf(files, work, not args.files)), ("bridge", lambda: check_bridge(files, work, not args.files))]
    only = [x for x in args.only.split(",") if x]
    for name, fn in parts:
        if only and name not in only:
            continue
        say("===== " + name)
        try:
            fn()
        except Exception as err:  # noqa: BLE001 - the others go on
            failure = err
            check(name + ": the program could be used", lambda: need(False, "%s: %s" % (type(failure).__name__, failure)))
    say("DATASPATIUM-PROGRAMS: pass=%d fail=%d" % (RESULT["pass"], RESULT["fail"]))
    return 1 if RESULT["fail"] else 0


if __name__ == "__main__":
    sys.exit(main())
