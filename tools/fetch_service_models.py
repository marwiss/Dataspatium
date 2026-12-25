#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Fetches two real models of installations for the measurements of the drawings and of Jämför versioner (tests/perf-services.js, tests/perf-compare.js); they are never committed.

- Duplex Apartment, MEP (IFC2X3, 18 MB): BSI (2020) "Duplex Apartment Test Files", buildingSMART International, CC BY 4.0.
- BIM4LCA, the concrete housing's HVAC (IFC4, 96 MB): BIM4LCA BIM Files (c) 2024 by Nordic Innovation, CC BY-SA 4.0. It is one file of an
  archive of 1.5 GB, read with HTTP ranges.
- BIM4LCA, the concrete housing's architecture as built (IFC4, 80 MB), the same source and licence: only with --house (tests/perf-work.js).

Pinned by address and SHA-256; another content stops the script.   python -I tools/fetch_service_models.py [--house] [folder, default .tmp/service-models]
"""
import hashlib
import io
import pathlib
import sys
import urllib.request
import zipfile

DUPLEX = ("https://media.githubusercontent.com/media/buildingsmart-community/Community-Sample-Test-Files/9246c02f479e39f928ce11545f89c9b53023a932/"
          "IFC%202.3.0.1%20(IFC%202x3)/Duplex%20Apartment/Duplex_MEP_20110907.ifc", "13976a8e223f177a6d7123679e4b02e750cd90c13f7bb20c593be125d9407119")
HOUSING = ("https://www.nordicsustainableconstruction.com/Media/638596535832776143/HVAC.zip", "HVAC/IFC/HVAC_NordicLCA_Housing_Concrete_BuildingPermit.ifc",
           "25f3f21240fbe3c4ed7b2cc90d5072fd81d0535f1bbed911ca653d7d92d88c46")
HOUSE = ("https://www.nordicsustainableconstruction.com/Media/638593249820446520/ARCH.zip", "ARCH/IFC/ARK_NordicLCA_Housing_Concrete_As-Built_Revit.ifc",
         "0b501ab5222724ebab7cad7b94ea132c07dc517588f946f77e51b6f43ec6a883")
AGENT = {"User-Agent": "Mozilla/5.0"}


def ask(url, method="GET", **headers):
    return urllib.request.urlopen(urllib.request.Request(url, method=method, headers={**AGENT, **headers}), timeout=120)  # noqa: S310 - the two pinned addresses


class Ranged(io.RawIOBase):
    """A file on a server, read where zipfile asks."""

    def __init__(self, url):
        super().__init__()
        self.url, self.at = url, 0
        with ask(url, "HEAD") as r:
            self.size = int(r.headers["Content-Length"])

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, offset, whence=0):
        self.at = offset + (0 if whence == 0 else self.at if whence == 1 else self.size)
        return self.at

    def readinto(self, into):
        n = min(len(into), self.size - self.at)
        if n <= 0:
            return 0
        with ask(self.url, Range=f"bytes={self.at}-{self.at + n - 1}") as r:
            if r.status != 206:
                raise RuntimeError("the server gives no ranges")
            got = r.read(n)
        into[:len(got)] = got
        self.at += len(got)
        return len(got)


def keep(path, data, digest):
    if hashlib.sha256(data).hexdigest() != digest:
        raise SystemExit(f"{path.name}: not the file that was pinned")
    path.write_bytes(data)
    print(f"{path} {len(data)} bytes")


def main():
    args = [a for a in sys.argv[1:] if a != "--house"]
    folder = pathlib.Path(args[0] if args else ".tmp/service-models")
    folder.mkdir(parents=True, exist_ok=True)
    if "--house" in sys.argv:
        if not (folder / "house.ifc").exists():
            with zipfile.ZipFile(io.BufferedReader(Ranged(HOUSE[0]), 1 << 20)) as z:
                keep(folder / "house.ifc", z.read(HOUSE[1]), HOUSE[2])
        return
    if not (folder / "duplex.ifc").exists():
        with ask(DUPLEX[0]) as r:
            keep(folder / "duplex.ifc", r.read(), DUPLEX[1])
    if not (folder / "housing.ifc").exists():
        with zipfile.ZipFile(io.BufferedReader(Ranged(HOUSING[0]), 1 << 20)) as z:
            keep(folder / "housing.ifc", z.read(HOUSING[1]), HOUSING[2])


if __name__ == "__main__":
    main()
