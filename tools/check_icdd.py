#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""The app's linked container (ICDD, ISO 21597-1) opened by another program's own reader (P-1794), on GitHub's Linux machine.

    python3 -I tools/check_icdd.py --work <folder>

The other program is IIB.ICDD of Ruhr-Universitaet Bochum (github.com/philhag/IIB.ICDD, MIT). Its package on NuGet holds no library, so
it is built from its source at a pinned commit, whose archive is compared with its SHA-256; the packages it leans on are locked
and their list compared with a sum too. Nothing of it is in the repository or the app.

tests/icdd.test.js with ?icdd=1 makes the containers in Chrome: a made-up model and table with links, and one without links. The
reader must call them whole and give back every document, checksum and link; the same container with a document, the index or
a linkset taken away must be refused, or the reader's word would be worth nothing.

ISO's ontology files are not used and not fetched: the reader does without them, and the program that runs it has no way out to the
network. ISO's SHACL shapes are therefore not tried. Standard library only. Exit code 1 when a check fails.
"""
import argparse
import base64
import glob
import gzip
import hashlib
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import tarfile
import time
import urllib.request
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
COMMIT = "7a15166b58dc4186124a584867cd066b2e29a576"  # 0.9.10
SOURCE = "https://codeload.github.com/philhag/IIB.ICDD/tar.gz/" + COMMIT
# Of the tar inside: GitHub may pack the same files anew with another compression.
SOURCE_SHA256 = "b4cd6ab6b06c179088cd5997f8e81c45bc1065dd45a250acec7f998070115c08"
# Of the lines "name version content hash" of every package the build takes from nuget.org.
PACKAGES_SHA256 = "1e5dfeea48360fd85cdc4c2af7ff3d6eb2c738e060115ab062b013044ccc6c49"

PROJECT = """<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net6.0</TargetFramework><RootNamespace>Prov</RootNamespace><AssemblyName>prov</AssemblyName></PropertyGroup>
  <ItemGroup><ProjectReference Include="../source/src/IIB.ICDD.csproj" /></ItemGroup>
</Project>
"""
# One JSON line per container: what the reader's own checks said and what it read.
PROGRAM = """using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using IIB.ICDD;
using IIB.ICDD.Model.Container.Document;
using IIB.ICDD.Model.Linkset.Identifier;

foreach (var path in args)
{
    var name = Path.GetFileName(path); IcddContainerReader reader = null; string error = null; object read = null;
    try
    {
        reader = new IcddContainerReader(path);
        var c = reader.Read();
        read = new
        {
            documents = c.Documents.Select(d => new { name = d?.Name, file = (d as CtInternalDocument)?.FileName, type = d?.FileType, checksum = (d as CtSecuredDocument)?.Checksum, there = d != null && File.Exists(d.AbsoluteFilePath()) }),
            parties = c.Parties.Count,
            links = c.Linksets.SelectMany(l => l.HasLinks).Select(l => new
            {
                kind = l.GetType().Name,
                ends = l.HasLinkElements.Select(e => new { document = (e.HasDocument as CtInternalDocument)?.FileName, id = (e.HasIdentifier as LsStringBasedIdentifier)?.Identifier, field = (e.HasIdentifier as LsStringBasedIdentifier)?.IdentifierField })
            })
        };
        read = JsonSerializer.SerializeToElement(read);
    }
    catch (Exception e) { error = e.GetType().Name + ": " + e.Message; }
    object checks = null;
    try { checks = reader?.GetValidationResults()?.Select(r => new { what = r.ValidationCriterion, ok = r.ExaminedValue != null && r.ValidationResult(), found = r.ExaminedValue?.ToString() }).ToList(); } catch (Exception e) { error += " / " + e.Message; }
    Console.WriteLine("ICDD-READ: " + JsonSerializer.Serialize(new { name, error, read, checks }));
}
"""


def say(*parts):
    print(*parts, flush=True)


def fetch():
    """The source's files, once the archive has its sum."""
    request = urllib.request.Request(SOURCE, headers={"User-Agent": "check-icdd"})
    with urllib.request.urlopen(request, timeout=120) as res:
        packed = res.read(64 << 20)
    whole = gzip.decompress(packed)
    if hashlib.sha256(whole).hexdigest() != SOURCE_SHA256:
        raise SystemExit("the source's SHA-256 %s is not the pinned one" % hashlib.sha256(whole).hexdigest())
    return whole


def dotnet(folder, *argv, env=None):
    done = subprocess.run(["dotnet", *argv], cwd=folder, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=600)
    text = done.stdout.decode("utf-8", "replace")
    if done.returncode:
        raise SystemExit("dotnet %s: %s" % (argv[0], text[-3000:]))
    return text


def build(work):
    """The reader and the small program around it; the program's path."""
    source = work / "source"
    with tarfile.open(fileobj=io.BytesIO(fetch())) as tar:
        for member in tar.getmembers():
            member.name = member.name.partition("/")[2]
            if member.name and (member.isfile() or member.isdir()):
                tar.extract(member, source, filter="data")
    own = work / "prov"
    own.mkdir()
    (own / "prov.csproj").write_text(PROJECT, encoding="utf-8")
    (own / "Program.cs").write_text(PROGRAM, encoding="utf-8")
    env = dict(os.environ, DOTNET_CLI_TELEMETRY_OPTOUT="1", DOTNET_NOLOGO="1", NUGET_PACKAGES=str(work / "packages"))
    # Its project writes documentation to its author's own disk and packs itself; neither is wanted here.
    rest = ["-p:GeneratePackageOnBuild=false", "-p:GenerateDocumentationFile=false", "-p:DocumentationFile=", "-p:RestorePackagesWithLockFile=true", "-p:NuGetAudit=false"]
    dotnet(own, "restore", "--source", "https://api.nuget.org/v3/index.json", *rest, env=env)
    lock = json.loads((own / "packages.lock.json").read_text(encoding="utf-8-sig"))
    lines = sorted("%s %s %s" % (name, p["resolved"], p["contentHash"]) for part in lock["dependencies"].values() for name, p in part.items() if p.get("contentHash"))
    got = hashlib.sha256("\n".join(lines).encode()).hexdigest()
    say("  told  %d packages from nuget.org, sum %s" % (len(lines), got))
    if PACKAGES_SHA256 and got != PACKAGES_SHA256:
        raise SystemExit("the packages are not the pinned ones:\n" + "\n".join(lines))
    dotnet(own, "build", "--no-restore", "-c", "Release", "-o", str(work / "ut"), "-v", "q", *rest, env=env)
    return work / "ut" / "prov.dll"


def made(work):
    """The containers the app makes in Chrome, written in pieces to the log, and what they hold."""
    tmp = work / "page"
    tmp.mkdir()
    done = subprocess.run(["bash", str(ROOT / "tools" / "run-tests.sh"), "--url", "tests/index.html?files=icdd&icdd=1", "--browsers", "chromium", "--timeout", "600"],
                          cwd=ROOT, env=dict(os.environ, TMPDIR=str(tmp)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=800)
    log = "".join(open(p, encoding="utf-8", errors="replace").read() for p in glob.glob(str(tmp / "**" / "chromium.log"), recursive=True))
    say("\n".join(l[:300] for l in done.stdout.decode("utf-8", "replace").splitlines() if "DATASPATIUM-FILE" not in l)[-3000:])
    if done.returncode:
        raise SystemExit("the page's own tests failed")
    parts = {}
    for name, part, count, data in re.findall(r"DATASPATIUM-FILE: ([a-z0-9.-]+) (\d+)/(\d+) ([A-Za-z0-9+/=]+)", log):
        parts.setdefault(name, (int(count), {}))[1][int(part)] = data
    files = {}
    for name, (count, got) in parts.items():
        if len(got) != count:
            raise SystemExit("%s has %d of %d parts in the log" % (name, len(got), count))
        files[name] = base64.b64decode("".join(got[i] for i in range(1, count + 1)))
    return files


def without(data, gone):
    """The container without the files that `gone` names."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as a, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as b:
        kept = [i for i in a.infolist() if not gone(i.filename)]
        if len(kept) == len(a.infolist()):
            raise SystemExit("nothing was taken away")
        for item in kept:
            b.writestr(item.filename, a.read(item))
    return out.getvalue()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", required=True)
    work = pathlib.Path(parser.parse_args().work).resolve() / ("icdd-%d" % time.time_ns())
    work.mkdir(parents=True)
    files = made(work)
    told = json.loads(files.pop("icdd.json"))
    linked = files["lankad.icdd"]
    files["utan-dokument.icdd"] = without(linked, lambda n: n.endswith(".csv"))
    files["utan-index.icdd"] = without(linked, lambda n: n == "index.rdf")
    files["utan-lankfil.icdd"] = without(linked, lambda n: n.endswith("Links.rdf"))
    folder = work / "containers"
    folder.mkdir()
    for name, data in files.items():
        (folder / name).write_bytes(data)
    program = build(work)
    (work / "tmp").mkdir()
    # A proxy nobody answers at: the reader looks for ISO's files at times, and they are not to come here.
    shut = {k: "http://127.0.0.1:9" for k in ("http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "all_proxy")}
    env = dict(os.environ, DOTNET_ROLL_FORWARD="Major", DOTNET_CLI_TELEMETRY_OPTOUT="1", TMPDIR=str(work / "tmp"), NO_PROXY="", no_proxy="", **shut)
    done = subprocess.run(["dotnet", str(program), *(str(folder / n) for n in sorted(files))], cwd=work, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=600)
    text = done.stdout.decode("utf-8", "replace")
    got = {r["name"]: r for r in (json.loads(l.partition("ICDD-READ: ")[2]) for l in text.splitlines() if "ICDD-READ: " in l)}
    if len(got) != len(files):
        raise SystemExit("the reader stopped (%s): %s" % (done.returncode, text[-3000:]))
    bad = 0

    def check(what, ok, more=""):
        nonlocal bad
        bad += not ok
        say("  %s %s%s" % ("ok   " if ok else "FAIL ", what, "" if ok else ": " + str(more)[:1500]))

    for name, want in told.items():
        r = got[name]
        fell = [c for c in r["checks"] or [] if not c["ok"]]
        check("%s: the reader calls it whole (%d checks)" % (name, len(r["checks"] or [])), r["read"] and not r["error"] and not fell and r["checks"], (r["error"], fell))
        if not r["read"]:
            continue
        there = sorted(({k: d[k] for k in ("name", "file", "type")} for d in r["read"]["documents"]), key=lambda d: str(d["file"]))
        check("%s: every document with its name, file and type" % name, there == sorted(want["documents"], key=lambda d: d["file"]) and all(d["there"] for d in r["read"]["documents"]), r["read"]["documents"])
        ends = lambda links: sorted(sorted([e.get(k) or "" for k in ("document", "id", "field")] for e in l) for l in links)  # noqa: E731
        check("%s: %d links, each end with its document, identifier and field" % (name, len(want["links"])), ends(l["ends"] for l in r["read"]["links"]) == ends(want["links"]), r["read"]["links"])
        sums = {d["file"]: d["checksum"] for d in r["read"]["documents"]}
        say("  told  %s: checksums read %d of %d, kinds of link %s, parties %d" % (name, sum(bool(s) for s in sums.values()), len(sums), sorted({l["kind"] for l in r["read"]["links"]}), r["read"]["parties"]))
    for name in sorted(set(files) - set(told)):
        r = got[name]
        fell = [c["what"] for c in r["checks"] or [] if not c["ok"]]
        # Without the linkset's file the reader's own checks may let it by; what it says is told, not judged.
        if name == "utan-lankfil.icdd":
            say("  told  %s: %s %s" % (name, r["error"] or "read, %d links" % len(r["read"]["links"]), fell))
        else:
            check("%s is refused" % name, r["error"] or fell, r)
            say("  told  %s: %s %s" % (name, r["error"], fell))
    left = [str(p) for p in work.rglob("*.rdf") if p.name in ("Container.rdf", "Linkset.rdf") and "source" not in p.parts]
    check("none of ISO's ontology files came here", not left, left)
    say("DATASPATIUM-ICDD: fail=%d" % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
