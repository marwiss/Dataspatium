#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Build the sample models that ship with the app (presets/exempeldata/, Inhämta: Exempelmodeller; decision F580).

- ac20-fzk-haus.ifc: KIT's AC20-FZK-Haus (IFC4), "for unrestricted use" with the source named; copied unchanged, byte for byte.
- simple-scene-*.ifc: four parts of buildingSMART's Simple-Scene in IFC4X3_ADD2 (Sample-Test-Files, CC BY 4.0): Building-Structural,
  Building-Hvac, Infra-Road and Infra-Bridge. The person in IfcPerson is replaced with the app's neutral user (no name), and a
  Comment in FILE_DESCRIPTION says so, as CC BY asks that changes be indicated. Every other byte is the original's.

Usage:
    python -I tools/build_sample_models.py <download folder>

The pinned originals are fetched into the download folder (an empty folder of its own outside the repository) when they are not
there, checked against their SHA-256 and read as text; nothing in them is run. Afterwards run `python -I tools/wrap_local.py`.
See presets/exempeldata/KALLA.md.
"""
import hashlib
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "presets" / "exempeldata"
SIMPLE_SCENE = ("https://raw.githubusercontent.com/buildingSMART/Sample-Test-Files/5030f652e85d3e679b392fcb38bfa3328d6d9f79/"
                "IFC%204.3.2.0%20(IFC%204.3%20ADD2)/Simple-Scene/")
# (output name, source address, SHA-256 of the source as read on 2026-12-19, whether the person is made neutral)
MODELS = [
    ("ac20-fzk-haus.ifc", "http://www.ifcwiki.org/images/e/e3/AC20-FZK-Haus.ifc",
     "70cc8ff245fc0894201d96496c031005a5cbd7a96b22d8a1b87c5a883fb77994", False),
    ("simple-scene-building-structural.ifc", SIMPLE_SCENE + "Building-Structural.ifc",
     "db64895488aad4eab082c8292f5632145b0fc864c0642d4fe667404882bacf27", True),
    ("simple-scene-building-hvac.ifc", SIMPLE_SCENE + "Building-Hvac.ifc",
     "22891586f153793d098811caec8a510cd404f6c2f1979fb329eeeebc3f475642", True),
    ("simple-scene-infra-road.ifc", SIMPLE_SCENE + "Infra-Road.ifc",
     "a3cb29433d7176bd31ff7535a596b5d7cd4eb7f2fb0eb6eee451612063c1f167", True),
    ("simple-scene-infra-bridge.ifc", SIMPLE_SCENE + "Infra-Bridge.ifc",
     "97e84cb93e07bfbedbc1bdc57aef161f4998e09accd77175dd0561af2ab4ffab", True),
]
USER_AGENT = "Dataspatium sample model builder"
NEUTRAL = b"IFCPERSON('user','User',$,$,$,$,$,$)"
COMMENT = b"'Comment [Changed by Dataspatium: the person in IfcPerson replaced with a neutral user without a name; nothing else changed]'"
PERSON = re.compile(rb"^(#\d+\s*=\s*)IFCPERSON\([^;]*\)(;\s*)$")
DESCRIPTION = re.compile(rb"^(FILE_DESCRIPTION\(\()(.*?)(\),'[^']*'\);\s*)$")


def fetch(folder, name, url):
    """The source in `folder`, fetched when missing, or a refusal when it is not the pinned file."""
    target = folder / ("source-" + name)
    if not target.exists():
        print(f"  fetching {url}")
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=120) as r:
            target.write_bytes(r.read())
    return target.read_bytes()


def neutral(data):
    """The file with every IfcPerson the neutral user and the change noted in FILE_DESCRIPTION; the other lines byte for byte."""
    lines = data.splitlines(keepends=True)
    out = []
    persons = described = 0
    for line in lines:
        m = PERSON.match(line)
        if m:
            line = m.group(1) + NEUTRAL + m.group(2)
            persons += 1
        else:
            d = DESCRIPTION.match(line)
            if d and described == 0:
                line = d.group(1) + d.group(2) + b"," + COMMENT + d.group(3)
                described += 1
        out.append(line)
    if persons == 0 or described != 1:
        raise SystemExit(f"expected an IfcPerson and one FILE_DESCRIPTION, found {persons} and {described}")
    result = b"".join(out)
    changed = [i for i, (a, b) in enumerate(zip(lines, out)) if a != b]
    if len(out) != len(lines) or len(changed) != persons + 1:
        raise SystemExit("more than the person and the description would change")
    return result


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    folder = pathlib.Path(sys.argv[1]).resolve()
    if ROOT in folder.parents or folder == ROOT:
        raise SystemExit("the download folder must lie outside the repository")
    folder.mkdir(parents=True, exist_ok=True)
    for name, url, digest, clean in MODELS:
        data = fetch(folder, name, url)
        got = hashlib.sha256(data).hexdigest()
        if got != digest:
            raise SystemExit(f"{name}: the source is not the pinned file (SHA-256 {got})")
        out = neutral(data) if clean else data
        # KIT's file names no one: its IfcPerson is "Nicht definiert" (not defined).
        for line in out.splitlines():
            if b"IFCPERSON(" in line and NEUTRAL not in line and b"'Nicht definiert'" not in line:
                raise SystemExit(f"{name}: a person is left: {line[:80]!r}")
        path = OUT / name
        path.write_bytes(out)
        print(f"  wrote {path.relative_to(ROOT).as_posix()} ({len(out)} bytes, SHA-256 {hashlib.sha256(out).hexdigest()})")


if __name__ == "__main__":
    main()
