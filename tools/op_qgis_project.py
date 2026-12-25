#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write presets/plan/op-qgis-projekt.json: Boverket's QGIS project for a comprehensive plan's database, model 1.0.

Boverket publishes the project inside a GeoPackage in a ZIP. A browser cannot fetch it from there (no Access-Control-Allow-Origin, and
Cross-Origin-Resource-Policy: same-origin), so the app carries a copy of the project alone, unchanged, with its source and date
(P-2350). The tables and the code lists are not copied: the app writes them itself (src/data/op-template.js).

    python -I tools/op_qgis_project.py [projektfil-oversiktsplan-qgis.zip]

Without a file it is fetched from Boverket. The files are only read as data. Run tools/wrap_local.py afterwards.
"""
import base64
import datetime
import hashlib
import io
import json
import os
import sqlite3
import sys
import tempfile
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "presets", "plan", "op-qgis-projekt.json")
PAGE = "https://www.boverket.se/sv/om-boverket/oppna-data/gis-databas-op-modell/"
TERMS = "https://www.boverket.se/sv/om-boverket/oppna-data/"
VERSION = "1.0 (2026-12-16)"
FILE = "https://www.boverket.se/contentassets/d7afee9440014e6c9d024a502842f8c6/projektfil-oversiktsplan-qgis.zip"


def main():
    if len(sys.argv) > 1:
        with open(sys.argv[1], "rb") as f:
            data = f.read()
        day = datetime.date.fromtimestamp(os.path.getmtime(sys.argv[1]))
    else:
        with urllib.request.urlopen(FILE, timeout=60) as r:
            data = r.read()
        day = datetime.date.today()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        entry = next(i for i in z.infolist() if i.filename.endswith(".gpkg"))
        published = "%04d-%02d-%02d" % entry.date_time[:3]
        database = z.read(entry)
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "op.gpkg")
        with open(path, "wb") as f:
            f.write(database)
        db = sqlite3.connect(path)
        try:
            rows = db.execute("select name, metadata, content from qgis_projects").fetchall()
        finally:
            db.close()
    if len(rows) != 1:
        raise SystemExit("one project expected, %d found" % len(rows))
    name, metadata, content = rows[0]
    text = lambda v: v if isinstance(v, str) else bytes(v).decode("utf-8")
    project = bytes.fromhex(text(content))
    out = {
        "format": "dataspatium-op-qgis-project/1",
        "source": "Boverket, GIS-databas enligt ÖP-modellen, projektfil för QGIS",
        "license": "Boverkets öppna data: får kopieras, distribueras och bearbetas; ange Boverket och datat som källa.",
        "url": PAGE, "terms": TERMS, "file": os.path.basename(entry.filename),
        "sha256": hashlib.sha256(data).hexdigest(), "version": VERSION, "fileDate": published, "fetched": day.isoformat(),
        "name": name, "metadata": text(metadata), "qgz": base64.b64encode(project).decode("ascii"),
    }
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("wrote %s: %s, %d bytes, %s" % (OUT, name, len(project), published), file=sys.stderr)


if __name__ == "__main__":
    main()
