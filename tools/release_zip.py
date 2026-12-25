#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""The release's ZIP: made out of a commit as at a release, unpacked in a folder of its own, and compared with another one.

git archive leaves out what .gitattributes says (export-ignore). Two archives of the same commit hold the same files, but the bytes of the
ZIP may differ with the version of Git and zlib that packed them; `contents` is therefore the SHA-256 of the list of files with their sums.
Standard library and git only; nothing is fetched.

    python -I tools/release_zip.py make <folder> [commit]   writes dataspatium-<version>.zip there and unpacks it beside; the last line is the unpacked folder
    python -I tools/release_zip.py compare <a.zip> <b.zip>   the files that differ; exit code 1 when any does
    python -I tools/release_zip.py --check                  the comparison finds what differs
"""
from __future__ import annotations

import hashlib
import io
import pathlib
import re
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True).stdout


def sums(archive) -> dict[str, str]:
    """Each file's SHA-256, by its path without the first folder, which has the version's name."""
    with zipfile.ZipFile(archive) as z:
        return {i.filename.split("/", 1)[1]: hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist() if not i.is_dir()}


def contents(files: dict[str, str]) -> str:
    return hashlib.sha256("".join(f"{v}  {k}\n" for k, v in sorted(files.items())).encode()).hexdigest()


def compare(a: dict[str, str], b: dict[str, str]) -> list[str]:
    return [f"only in the first: {k}" for k in sorted(a.keys() - b.keys())] + [f"only in the second: {k}" for k in sorted(b.keys() - a.keys())] + [f"differs: {k}" for k in sorted(a.keys() & b.keys()) if a[k] != b[k]]


def make(folder: pathlib.Path, commit: str) -> pathlib.Path:
    said = re.search(r"^\s*Dataspatium\.version = '(\d+\.\d+\.\d+)';", git("show", f"{commit}:src/platform/registry.js").decode("utf-8"), re.M)
    if not said:
        raise SystemExit("release_zip: no version in src/platform/registry.js")
    name = f"dataspatium-{said[1]}"
    folder.mkdir(parents=True, exist_ok=True)
    archive = folder / f"{name}.zip"
    if (folder / name).exists():
        raise SystemExit(f"release_zip: {folder / name} is there already; the archive is unpacked in an empty folder")
    git("archive", "--format=zip", f"--prefix={name}/", "-o", str(archive.resolve()), commit)
    files = sums(archive)
    with zipfile.ZipFile(archive) as z:
        z.extractall(folder)
    print(f"commit    {git('rev-parse', commit).decode().strip()}")
    print(f"archive   {archive.name}, {archive.stat().st_size} bytes, {len(files)} files")
    print(f"SHA-256   {hashlib.sha256(archive.read_bytes()).hexdigest()}")
    print(f"contents  {contents(files)}")
    return folder / name


def check() -> list[str]:
    def packed(prefix: str, level: int, files: dict[str, str]) -> io.BytesIO:
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=level) as z:
            for k, v in files.items():
                z.writestr(f"{prefix}/{k}", v)
        return out
    text = "a" * 999
    one, same, other = (sums(packed(p, n, f)) for p, n, f in (("v1", 1, {"x": text, "d/y": "b"}), ("v1", 9, {"d/y": "b", "x": text}), ("v2", 9, {"x": text + "!", "z": "b"})))
    wrong = []
    if compare(one, same) or contents(one) != contents(same):
        wrong.append("the same files packed otherwise are told apart")
    if compare(one, other) != ["only in the first: d/y", "only in the second: z", "differs: x"] or contents(one) == contents(other):
        wrong.append(f"what differs is not found: {compare(one, other)}")
    return wrong


def main(args: list[str]) -> int:
    if args == ["--check"]:
        wrong = check()
        print("\n".join(wrong) or "release_zip: the comparison finds what differs")
        return 1 if wrong else 0
    if len(args) in (2, 3) and args[0] == "make":
        print(make(pathlib.Path(args[1]), args[2] if len(args) == 3 else "HEAD").resolve())
        return 0
    if len(args) == 3 and args[0] == "compare":
        a, b = sums(args[1]), sums(args[2])
        said = compare(a, b)
        print("\n".join(said) or f"the same {len(a)} files, contents {contents(a)}")
        return 1 if said else 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
