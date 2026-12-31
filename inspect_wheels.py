# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Sizes of the built wheels, the largest function of each schema module, and what Node takes to compile it. Linux."""
import pathlib
import subprocess
import sys
import tempfile
import zipfile

root = pathlib.Path(sys.argv[1])


def leb(b, at):
    r = s = 0
    while True:
        x = b[at]
        at += 1
        r |= (x & 127) << s
        s += 7
        if x < 128:
            return r, at


def largest(b):
    """(number of functions, bytes of the largest, its locals, the most locals of any)."""
    at = 8
    while at < len(b):
        kind = b[at]
        size, at = leb(b, at + 1)
        if kind == 10:
            count, p = leb(b, at)
            sizes = []
            for _ in range(count):
                n, p = leb(b, p)
                groups, q = leb(b, p)
                total = 0
                for _ in range(groups):
                    k, q = leb(b, q)
                    total += k
                    q += 1
                sizes.append((n, total))
                p += n
            top = max(sizes)
            return count, top[0], top[1], max(x[1] for x in sizes)
        at += size
    return 0, 0, 0, 0


def compile_with(file, flags):
    code = "const t=performance.now();new WebAssembly.Module(require('fs').readFileSync(process.argv[1]));console.log((performance.now()-t).toFixed(0))"
    r = subprocess.run(["/usr/bin/time", "-f", "%M", "node", *flags, "-e", code, str(file)], capture_output=True, text=True)
    peak = r.stderr.strip().splitlines()[-1]
    return "exit %d, %s ms, peak %s MB" % (r.returncode, r.stdout.strip() or "-", int(peak) // 1024 if peak.isdigit() else peak)


empty = subprocess.run(["/usr/bin/time", "-f", "%M", "node", "-e", "0"], capture_output=True, text=True).stderr.strip()
print("Node alone, peak kB:", empty)
for side in ("before", "after"):
    base = root / ("wheels-" + side)
    print("\n== " + side)
    if not base.exists():
        print("no wheels")
        continue
    for layout in ("dist", "dist-modular"):
        packed = unpacked = 0
        for wheel in sorted((base / layout).glob("*.whl")):
            with zipfile.ZipFile(wheel) as z:
                infos = z.infolist()
                size = sum(i.file_size for i in infos)
                data = [i for i in infos if i.filename.endswith(".json") and "schema" not in i.filename.split("/")[:-1] and i.filename.rsplit("/", 1)[-1].startswith(("Ifc", "Header"))]
            packed += wheel.stat().st_size
            unpacked += size
            print("%s | %s | packed %d | unpacked %d | schema json %d files, %d packed, %d unpacked" % (
                layout, wheel.name, wheel.stat().st_size, size, len(data), sum(i.compress_size for i in data), sum(i.file_size for i in data)))
        print("%s | ALL | packed %d | unpacked %d" % (layout, packed, unpacked))
    with tempfile.TemporaryDirectory() as tmp:
        for wheel in sorted((base / "dist").glob("*.whl")):
            with zipfile.ZipFile(wheel) as z:
                for info in z.infolist():
                    if not info.filename.endswith(".so"):
                        continue
                    data = z.read(info)
                    name = info.filename.rsplit("/", 1)[-1]
                    count, size, held, most = largest(data)
                    print("module %s | %d bytes, %d packed | %d functions | largest %d bytes with %d locals | most locals %d" % (
                        name, len(data), info.compress_size, count, size, held, most))
                    if "parse_schema" in name:
                        file = pathlib.Path(tmp) / name
                        file.write_bytes(data)
                        print("   liftoff:  " + compile_with(file, ["--liftoff-only", "--no-wasm-lazy-compilation"]))
                        print("   turbofan: " + compile_with(file, ["--no-liftoff", "--no-wasm-lazy-compilation"]))
                        print("   default:  " + compile_with(file, []))
