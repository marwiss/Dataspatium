#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""The app's cleaned copies of text documents opened by LibreOffice (P-1743, P-1712), on GitHub's Linux machine.

    python3 -I tools/check_office.py --work <folder>

LibreOffice (MPL-2.0) and pdftotext (GPL) come from Ubuntu's own packages and are only run there; nothing of them is in the repository
or the app. LibreOffice first saves a made-up document, with comments, tracked changes, hidden text, a note and a table, as a real .odt
and a real .docx. tests/word-clean.test.js with ?office=<address> cleans them in Chrome, with the tests' own two files, and writes the
copies to its log. Every copy must open in LibreOffice and say on its pages all that is to be read and nothing of what was taken out,
and no part of the copy may hold it either; a file cut in half must be refused, or its word would be worth nothing.

Standard library only. Exit code 1 when a check fails.
"""
import argparse
import base64
import glob
import http.server
import io
import json
import os
import pathlib
import re
import secrets
import subprocess
import sys
import threading
import time
import urllib.parse
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
READ = ["Planens syfte", "Syftet är att pröva bostäder.", "Synligt.", "Kvar rad", "Enligt utredningen.", "Provstadens kommun"]
GONE = ["Kommentaren säger för mycket", "Kim Kommentar", "Ida Infogare", "Struken mening", "Dolt ord", "Dolt stycke", "Stina Skrivare", "Ett eget värde"]
N = "urn:oasis:names:tc:opendocument:xmlns:"
CHANGE = "<office:change-info><dc:creator>Ida Infogare</dc:creator><dc:date>2026-01-02T09:00:00</dc:date></office:change-info>"
SOURCE = f"""<?xml version="1.0" encoding="UTF-8"?>
<office:document xmlns:office="{N}office:1.0" xmlns:style="{N}style:1.0" xmlns:text="{N}text:1.0" xmlns:table="{N}table:1.0" xmlns:meta="{N}meta:1.0" xmlns:fo="{N}xsl-fo-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.text">
<office:meta><dc:title>Planbeskrivning</dc:title><meta:initial-creator>Stina Skrivare</meta:initial-creator><dc:creator>Stina Skrivare</dc:creator><meta:user-defined meta:name="Diarium">Ett eget värde</meta:user-defined></office:meta>
<office:styles><style:style style:name="Standard" style:family="paragraph" style:class="text"/><style:style style:name="Heading_20_1" style:display-name="Heading 1" style:family="paragraph" style:parent-style-name="Standard" style:default-outline-level="1"/></office:styles>
<office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties text:display="none"/></style:style><style:style style:name="P1" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties text:display="none"/></style:style>
<style:page-layout style:name="L1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" fo:margin="2cm"/></style:page-layout></office:automatic-styles>
<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="L1"><style:header><text:p>Provstadens kommun</text:p></style:header></style:master-page></office:master-styles>
<office:body><office:text><text:tracked-changes><text:changed-region text:id="c1"><text:deletion>{CHANGE}<text:p>Struken mening </text:p></text:deletion></text:changed-region><text:changed-region text:id="c2"><text:insertion>{CHANGE}</text:insertion></text:changed-region></text:tracked-changes>
<text:h text:style-name="Heading_20_1" text:outline-level="1">Planens syfte</text:h>
<text:p>Syftet är <text:change-start text:change-id="c2"/>att pröva <text:change-end text:change-id="c2"/><text:change text:change-id="c1"/>bostäder.<office:annotation><dc:creator>Kim Kommentar</dc:creator><dc:date>2026-01-02T09:00:00</dc:date><text:p>Kommentaren säger för mycket</text:p></office:annotation></text:p>
<text:p text:style-name="P1">Dolt stycke</text:p>
<text:p>Synligt.<text:span text:style-name="T1">Dolt ord</text:span><text:note text:id="n1" text:note-class="footnote"><text:note-citation>1</text:note-citation><text:note-body><text:p>Enligt utredningen.</text:p></text:note-body></text:note></text:p>
<table:table table:name="Tabell"><table:table-column/><table:table-row><table:table-cell><text:p>Kvar rad</text:p></table:table-cell></table:table-row></table:table>
<text:p/></office:text></office:body></office:document>
"""


def say(*parts):
    print(*parts, flush=True)


def flat(text):
    return re.sub(r"\s+", " ", text)


def convert(work, path, kind):
    """`path` opened and saved by LibreOffice in another format; the new file, or None and what it said."""
    out = work / ("ut-" + secrets.token_hex(4))
    out.mkdir()
    done = subprocess.run(["soffice", "-env:UserInstallation=" + (work / "profil").as_uri(), "--headless", "--norestore", "--convert-to", kind, "--outdir", str(out), str(path)],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=240)
    made = list(out.iterdir())
    return (made[0] if made and made[0].stat().st_size else None), done.stdout.decode("utf-8", "replace").strip()[-600:]


def pages(path):
    return flat(subprocess.run(["pdftotext", "-layout", str(path), "-"], stdout=subprocess.PIPE, check=True, timeout=60).stdout.decode("utf-8", "replace"))


def inside(data):
    """Every part of a packed document as one text."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        return "\n".join(n + "\n" + z.read(n).decode("utf-8", "replace") for n in z.namelist())


def cut(data):
    """The document with its text broken off in the middle."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as a, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as b:
        for item in a.infolist():
            part = a.read(item)
            b.writestr(item, part[: len(part) // 2] if item.filename in ("content.xml", "word/document.xml") else part, compress_type=item.compress_type)
    return out.getvalue()


def cleaned(work, files):
    """The copies the app makes in Chrome of `files` and of the tests' own, and what it says of them."""
    key = "/" + secrets.token_urlsafe(12)
    body = json.dumps({n: base64.b64encode(d).decode() for n, d in files.items()}).encode()

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            self.send_response(200 if self.path == key else 404)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body if self.path == key else b"{}")

        def log_message(self, *_args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    where = urllib.parse.quote("http://127.0.0.1:%d%s" % (server.server_address[1], key), safe="")
    tmp = work / "page"
    tmp.mkdir()
    done = subprocess.run(["bash", str(ROOT / "tools" / "run-tests.sh"), "--url", "tests/index.html?files=word-clean&office=" + where, "--browsers", "chromium", "--timeout", "600"],
                          cwd=ROOT, env=dict(os.environ, TMPDIR=str(tmp)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=800)
    server.shutdown()
    log = "".join(open(p, encoding="utf-8", errors="replace").read() for p in glob.glob(str(tmp / "**" / "chromium.log"), recursive=True))
    say("\n".join(l[:600] for l in done.stdout.decode("utf-8", "replace").splitlines() if "DATASPATIUM-FILE" not in l)[-4000:])
    if done.returncode:
        raise SystemExit("the page's own tests failed")
    parts = {}
    for name, part, count, data in re.findall(r"DATASPATIUM-FILE: ([a-z0-9.-]+) (\d+)/(\d+) ([A-Za-z0-9+/=]+)", log):
        parts.setdefault(name, (int(count), {}))[1][int(part)] = data
    out = {}
    for name, (count, got) in parts.items():
        if len(got) != count:
            raise SystemExit("%s has %d of %d parts in the log" % (name, len(got), count))
        out[name] = base64.b64decode("".join(got[i] for i in range(1, count + 1)))
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", required=True)
    work = pathlib.Path(parser.parse_args().work).resolve() / ("office-%d" % time.time_ns())
    work.mkdir(parents=True)
    bad = 0

    def check(what, ok, more=""):
        nonlocal bad
        bad += not ok
        say("  %s %s%s" % ("ok   " if ok else "FAIL ", what, "" if ok else ": " + str(more)[:1500]))

    say("  told  " + subprocess.run(["soffice", "--version"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120).stdout.decode("utf-8", "replace").strip())
    source = work / "libre.fodt"
    source.write_text(SOURCE, encoding="utf-8")
    files = {}
    for kind in ("odt", "docx"):
        path, said = convert(work, source, kind)
        if not path:
            raise SystemExit("LibreOffice made no .%s: %s" % (kind, said))
        files["libre." + kind] = path.read_bytes()
        was = inside(files["libre." + kind])
        there = [w for w in GONE if w in was]
        check("LibreOffice's own .%s holds comments, changes, hidden text and names to begin with" % kind, set(GONE[:6]) <= set(there), "only " + ", ".join(there))
        say("  told  libre.%s: %s" % (kind, ", ".join(there)))
    copies = cleaned(work, files)
    told = json.loads(copies.pop("office.json"))
    check("the app cleans all four", sorted(copies) == sorted(told) and len(told) == 4 and not any(t["stop"] for t in told.values()), {n: t["stop"] for n, t in told.items()})
    for name, data in sorted(copies.items()):
        path = work / name
        path.write_bytes(data)
        want, gone = told[name].get("read") or READ, told[name].get("gone") or GONE
        left = [w for w in gone if w in inside(data)]
        check("%s: nothing taken out is left in any part" % name, not left, left)
        pdf, said = convert(work, path, "pdf")
        check("%s opens in LibreOffice" % name, pdf, said)
        if pdf:
            text = pages(pdf)
            missing = [w for w in want if flat(w) not in text]
            seen = [w for w in gone if flat(w) in text]
            check("%s: its pages say all that is to be read" % name, not missing, (missing, text[:900]))
            check("%s: and nothing of what was taken out" % name, not seen, seen)
        again, said = convert(work, path, path.suffix[1:])
        check("%s can be saved again there" % name, again, said)
        say("  told  %s: %d bytes, taken out %s" % (name, len(data), told[name]["removed"]))
    broken = work / "trasig.odt"
    broken.write_bytes(cut(copies["libre.odt"]))
    made, said = convert(work, broken, "pdf")
    check("a file cut in half is refused", not made or any(w not in pages(made) for w in READ), "opened as whole")
    say("DATASPATIUM-OFFICE: fail=%d" % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
