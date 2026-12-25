#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Write presets/plan/planbeskrivning-teman.json: the themes, groups and subgroups of a plan description.

Run by hand when Boverket changes the list:  python tools/planbeskrivning_themes.py [beskrivning-av-bilagan.xlsx]
Without a file the workbook is fetched from Boverket. The app itself never fetches it (the file has no CORS header).

Source: Boverket, "Beskrivning av bilagan" to BFS 2020:8 (planbeskrivning). Terms, on Boverket's page of open data: "Du har
tillstånd att kopiera och distribuera våra öppna data samt göra bearbetningar. Du ska ange Boverket som källa."
Reworked: the sheets of one workbook became one tree, the texts are unchanged. A theme's sheet (G.) lists its groups and is followed
by the sheets of the groups that have subgroups (UG.).
"""
import io
import json
import os
import re
import sys
import urllib.request
import zipfile
from xml.etree import ElementTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'presets', 'plan', 'planbeskrivning-teman.json')
URL = 'https://www.boverket.se/contentassets/cfdb7878427d4c03bd84ecd9ef7d4b89/beskrivning-av-bilagan.xlsx'
PAGE = 'https://www.boverket.se/sv/om-boverket/oppna-data/'
M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


def sheets(data):
    """(name, [[A, B], ...]) for each sheet, in the workbook's order."""
    z = zipfile.ZipFile(io.BytesIO(data))
    text = lambda el: ''.join(t.text or '' for t in el.iter(M + 't'))
    shared = [text(si) for si in ElementTree.fromstring(z.read('xl/sharedStrings.xml'))]
    rels = {r.get('Id'): r.get('Target') for r in ElementTree.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    for s in ElementTree.fromstring(z.read('xl/workbook.xml')).iter(M + 'sheet'):
        target = rels[s.get(R + 'id')].lstrip('/')
        rows = []
        for row in ElementTree.fromstring(z.read(target if target.startswith('xl/') else 'xl/' + target)).iter(M + 'row'):
            cells = {}
            for c in row.iter(M + 'c'):
                v = c.find(M + 'v')
                value = shared[int(v.text)] if c.get('t') == 's' and v is not None else v.text if v is not None else text(c)
                cells[re.sub(r'\d', '', c.get('r'))] = re.sub(r'\s+', ' ', value or '').strip()
            if cells.get('A'):
                rows.append([cells['A'], cells.get('B', '')])
        yield s.get('name'), rows


def words(name):
    """A group's words, to join its sheet with its line in the theme's sheet (the two write a few of them a little differently)."""
    return set(re.sub(r'[^\wåäö]+', ' ', name.lower()).split()) - {'enligt', 'grupp'}


def tree(data):
    themes = []
    current = None
    for name, rows in sheets(data):
        if name == 'Teman':
            themes = [{'namn': a, 'beskrivning': b, 'grupper': []} for a, b in rows[1:]]
        elif name.startswith('G.'):
            title = rows[0][0]
            hit = [t for t in themes if words(t['namn']) == words(re.sub(r'^Tema\s+', '', title)) or words(t['namn']) == words(name[2:])]
            if len(hit) != 1:
                raise SystemExit(f'No theme for the sheet {name}: {title}')
            current = hit[0]
            current['grupper'] = [{'namn': a, 'beskrivning': b, 'undergrupper': []} for a, b in rows[2:]]
        elif name.startswith('UG.'):
            title = re.sub(r'^Grupp\s+', '', rows[0][0])
            hit = [g for g in current['grupper'] if words(g['namn']) == words(title)]
            if len(hit) != 1:
                raise SystemExit(f'No group in {current["namn"]} for the sheet {name}: {title}')
            hit[0]['undergrupper'] = [{'namn': a, 'beskrivning': b} for a, b in rows[2:]]
    return themes


def main():
    if len(sys.argv) > 1:
        with open(sys.argv[1], 'rb') as f:
            data = f.read()
    else:
        with urllib.request.urlopen(urllib.request.Request(URL, headers={'User-Agent': 'Dataspatium code list tool'}), timeout=120) as r:
            data = r.read()
    themes = tree(data)
    out = {'id': 'planbeskrivning-teman', 'name': 'Planbeskrivningens teman, grupper och undergrupper (BFS 2020:8, bilagan)', 'source': 'Boverket',
           'license': 'Boverkets öppna data: får kopieras, distribueras och bearbetas; Boverket anges som källa', 'url': URL, 'page': PAGE,
           'reworked': 'Arbetsbokens blad är sammanförda till ett träd; texterna är oförändrade', 'teman': themes}
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
    groups = [g for t in themes for g in t['grupper']]
    print(f'wrote {os.path.relpath(OUT, ROOT)}: {len(themes)} themes, {len(groups)} groups, {sum(len(g["undergrupper"]) for g in groups)} subgroups')


if __name__ == '__main__':
    main()
