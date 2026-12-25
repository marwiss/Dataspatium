# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Build the compact copy of Boverket's ÖP-katalogen, every published version, that ships with the app.

Boverket publishes the catalogue of the content of a comprehensive plan through an open API without a key
(https://api.boverket.se/opmodell; the content is CC0 under the terms of use, point 5.3). A plan may go on in the version that
was in force when the work on it began, while new versions come up to twice a year, so the app keeps them all: one row per
category (förekomst) with its UUID, parent, level and its name in each version (empty where the version lacks it). Matching
on the UUID works across the versions, matching on the name does not, so a renamed category is found by its UUID. The
descriptions and the guidance are left out. Run tools/wrap_local.py afterwards so the JSON is embedded for file://.

Usage: python -I tools/op_catalog.py
"""
import json
import os
import sys
import time
import urllib.request

BASE = "https://api.boverket.se/opmodell"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "presets", "plan", "op-katalogen.json")
# The API asks for at most five requests a second.
PAUSE = 0.25


def get(path):
    req = urllib.request.Request(BASE + path, headers={"Accept": "application/json", "User-Agent": "op-catalog-tool"})
    with urllib.request.urlopen(req, timeout=60) as res:
        data = json.loads(res.read().decode("utf-8"))
    time.sleep(PAUSE)
    return data


def walk(node, parent, version_index, items, count):
    """A förekomst and its children (barn) into items: {uuid: {parent, level, names[]}}."""
    uid = node["id"]
    it = items.setdefault(uid, {"parent": parent or "", "level": node.get("nivaId") or 0, "names": [""] * count})
    it["names"][version_index] = (node.get("namn") or "").strip()
    if parent and not it["parent"]:
        it["parent"] = parent
    for child in node.get("barn") or []:
        walk(child, uid, version_index, items, count)


def main():
    versions = sorted(get("/version"), key=lambda v: v["publicerad"])
    versions = [v for v in versions if v.get("status") == "Publicerad"]
    items = {}
    for i, v in enumerate(versions):
        refs = get("/version/%s" % v["id"]).get("referenser") or []
        seen = set()
        for ref in refs:
            if ref["id"] in seen:
                continue
            for node in get("/forekomst/%s/%s" % (v["id"], ref["id"])):
                walk(node, "", i, items, len(versions))
                stack = [node]
                while stack:
                    n = stack.pop()
                    seen.add(n["id"])
                    stack.extend(n.get("barn") or [])
        print("version %s: %d categories" % (v["version"], sum(1 for x in items.values() if x["names"][i])), file=sys.stderr)
    rows = [[uid, x["parent"], x["level"], x["names"]] for uid, x in sorted(items.items(), key=lambda kv: (kv[1]["level"], kv[0]))]
    out = {
        "format": "dataspatium-op-catalog/1",
        "source": "Boverket, ÖP-katalogen",
        "license": "CC0 1.0 (Boverkets användarvillkor för API-tjänsten för ÖP-katalogen, punkt 5.3); ange Boverket och ÖP-katalogen som källa.",
        "url": "https://www.boverket.se/sv/om-boverket/oppna-data/api-for-op-katalogen/",
        "versions": [{"id": v["id"], "version": v["version"], "published": v["publicerad"][:10]} for v in versions],
        "fields": ["uuid", "parent", "level", "names"],
        "rows": rows,
    }
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote %s (%d categories, %d versions)" % (OUT, len(rows), len(versions)), file=sys.stderr)


if __name__ == "__main__":
    main()
