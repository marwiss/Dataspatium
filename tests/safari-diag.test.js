// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** A measurement for P-3004 and P-3363, never to be merged: shapes drawn first thing in fresh sessions of Python while the processor is taken, and marks on a map among many canvases. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (x) => console.log('DATASPATIUM-LOG: DIAG ' + x);
  const safari = /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent);
  const solid = (/** @type {number} */ id, /** @type {string} */ name, /** @type {string} */ at, /** @type {string} */ size) => [`#${id}=${name}(#${id + 1},${size});`, `#${id + 1}=IFCAXIS2PLACEMENT3D(#${id + 2},$,$);`, `#${id + 2}=IFCCARTESIANPOINT((${at}));`];
  /** The columns: a block of 3 x 4 x 5 m less a tool, and a cylinder alone; with their exact volumes. */
  const TOOLS = /** @type {Array<[string, string, string, string, number]>} */ ([['cylinder', 'IFCRIGHTCIRCULARCYLINDER', '1.5,2.,-1.', '7.,0.5', 60 - Math.PI * 0.25 * 5], ['cone', 'IFCRIGHTCIRCULARCONE', '1.5,2.,0.', '4.,0.5', 60 - Math.PI / 3],
    ['pyramid', 'IFCRECTANGULARPYRAMID', '1.,1.,0.', '1.,1.,3.', 59], ['sphere', 'IFCSPHERE', '1.5,2.,2.5', '0.5', 60 - Math.PI / 6]]);
  function file() {
    const rows = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('csg.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('0xScRe4drECQ4DMSqUjc01',$,'Example',$,$,$,$,(#5),#2);", '#2=IFCUNITASSIGNMENT((#3,#4,#13,#14));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#4=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);', '#13=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);', '#14=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);',
      "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#7,$);", "#6=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#5,$,.MODEL_VIEW.,$);", '#7=IFCAXIS2PLACEMENT3D(#8,$,$);', '#8=IFCCARTESIANPOINT((0.,0.,0.));', '#9=IFCLOCALPLACEMENT($,#7);',
      "#10=IFCSITE('0xScRe4drECQ4DMSqUjc02',$,'Site',$,$,#9,$,$,.ELEMENT.,$,$,$,$,$);", "#11=IFCRELAGGREGATES('0xScRe4drECQ4DMSqUjc03',$,$,$,#1,(#10));"];
    const column = (/** @type {number} */ n, /** @type {string} */ name, /** @type {number} */ root, /** @type {string[]} */ parts) => rows.push(`#${n}=IFCCOLUMN('0xScRe4drECQ4DMSqUj${n}',$,'${name}',$,$,#${n + 1},#${n + 2},$,$);`, `#${n + 1}=IFCLOCALPLACEMENT(#9,#7);`, `#${n + 2}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 3}));`,
      `#${n + 3}=IFCSHAPEREPRESENTATION(#6,'Body','CSG',(#${n + 4}));`, `#${n + 4}=IFCCSGSOLID(#${root});`, ...parts);
    TOOLS.forEach(([name, entity, at, size], k) => { const n = 100 * (k + 1); column(n, name, n + 10, [`#${n + 10}=IFCBOOLEANRESULT(.DIFFERENCE.,#${n + 20},#${n + 30});`, ...solid(n + 20, 'IFCBLOCK', '0.,0.,0.', '3.,4.,5.'), ...solid(n + 30, entity, at, size)]); });
    column(500, 'alone', 530, solid(530, TOOLS[0][1], TOOLS[0][2], TOOLS[0][3]));
    rows.push("#12=IFCRELCONTAINEDINSPATIALSTRUCTURE('0xScRe4drECQ4DMSqUjc04',$,$,$,(#100,#200,#300,#400,#500),#10);", 'ENDSEC;', 'END-ISO-10303-21;', '');
    return rows.join('\n');
  }


  /** Workers that take the processor and throw memory about. */
  function load(n) {
    const url = URL.createObjectURL(new Blob(['let x = 1; const go = () => { const t = performance.now(); while (performance.now() - t < 40) for (let i = 0; i < 2e5; i++) x = Math.sin(x) + i; const held = new Float64Array(2e6).fill(x); x += held[7] * 1e-9; setTimeout(go, 1); }; go();'], { type: 'application/javascript' }));
    const all = Array.from({ length: n }, () => new Worker(url)); return () => { all.forEach((w) => w.terminate()); URL.revokeObjectURL(url); };
  }
  const SCRIPT = `
import json, time, numpy as np, ifcopenshell, ifcopenshell.geom, shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union
D = _dataspatium; now = ifcopenshell.geom.create_shape; own = getattr(now, "dm_own", now)
def volume(m, i, settings):
    try:
        g = own(settings, m.by_id(i)).geometry
    except Exception as x:
        return "ERR " + str(x)[:90]
    v = np.asarray(g.verts, dtype=float).reshape(-1, 3); f = np.asarray(g.faces, dtype=int).reshape(-1, 3)
    return "%d %d %.3f" % (len(v), len(f), D._mesh_volume(v, f) if len(f) else 0)
def zone():
    try:
        walls = [LineString(x) for x in ([(0, 0), (5, 0)], [(5, 0), (5, 4)], [(5, 4), (0, 4)], [(0, 4), (0, 0)])]
        u = unary_union([p for p in shapely.ops.polygonize_full(walls)[0].geoms]); z = u.boundary.buffer(0.05)
        return "%.9f %.9f %d" % (u.area, z.area, shapely.get_num_coordinates(z))
    except Exception as x:
        return "ERR " + str(x)[:90]
WANT = {100: 56.078, 200: 58.95, 300: 59.0, 400: 59.48, 500: 5.49}
m = D._csg_copy(D._ifc_open("/data/step/diag.ifc")); s = ifcopenshell.geom.settings(); first = {}; odd = 0; drawn = 0; t0 = time.time()
while time.time() - t0 < SECONDS:
    for k in (100, 200, 300, 400, 500, "zone"):
        f = zone if k == "zone" else (lambda: volume(m, k, s))
        for _ in range(20 if k == "zone" else 1):
            a = f(); drawn += 1; bad = a.startswith("ERR") or (k in WANT and abs(float(a.split()[2]) - WANT[k]) > 0.1)
            if k not in first and not bad: first[k] = a
            if bad or a != first[k]:
                odd += 1
                if odd < 9: print("ODD", drawn, k, "|", a, "| then", f(), "|", f(), "| right", first.get(k))
    if drawn < 200: m = D._csg_copy(D._ifc_open("/data/step/diag.ifc"))
print("ROUNDS", drawn, "odd", odd, json.dumps({str(k): v for k, v in first.items()}))
`;
  const sessions = (name, hogs, minutes) => test('safari diag: ' + name, async () => {
    if (!safari) return 'skipped: for Safari alone';
    await D.ensure(['engines', 'model', 'model-new']); const { bridge } = D.require('data/python-bridge'); const began = Date.now(); let n = 0; let drawn = 0; let odd = 0;
    while (Date.now() - began < minutes * 60000) {
      const free = load(hogs(n));
      try {
        if (n) await bridge.restart(); else await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'shapely', 'numpy']); await bridge.engine.mkdir('/data/step').catch(() => {});
        await bridge.engine.writeFile('/data/step/diag.ifc', new TextEncoder().encode(file()));
        const res = await bridge.run(SCRIPT.replace('SECONDS', '8')); const lines = res.entries.filter((e) => e.kind !== 'input').map((e) => String(e.text || '')).join('\n').split('\n').filter((x) => /^(ODD|ROUNDS)|Error/.test(x));
        for (const x of lines) { const r = /^ROUNDS (\d+) odd (\d+)/.exec(x); if (r) { drawn += Number(r[1]); odd += Number(r[2]); } if (!r || !n || Number(r[2])) log(`${name} session ${n} hogs ${hogs(n)}: ${x.slice(0, 500)}`); }
        if (!lines.length) log(`${name} session ${n}: nothing said`);
      } catch (err) { log(`${name} session ${n}: ERROR ${err && err.message}`); } finally { free(); }
      n++;
    }
    log(`${name} SUM: ${n} sessions, ${drawn} drawings, ${odd} odd`); return 'ok';
  }, (minutes + 4) * 60000);

  test('safari diag: marks on a map among many canvases', async () => {
    if (!safari) return 'skipped: for Safari alone';
    const ol = await D.require('viz/ol').ensure(); const el = document.createElement('div'); el.style.cssText = 'width:600px;height:600px'; document.body.appendChild(el); const held = []; let lost = 0; let frames = 0;
    const make = () => new ol.style.Style({ image: new ol.style.Circle({ radius: 6, stroke: new ol.style.Stroke({ color: '#123456', width: 1 }), fill: new ol.style.Fill({ color: '#654321' }) }) });
    const map = new ol.Map({ target: el, controls: [], view: new ol.View({ center: [0, 0], resolution: 1 }), layers: [new ol.layer.Vector({ source: new ol.source.Vector({ features: [new ol.Feature({ geometry: new ol.geom.Point([0, 0]) })] }), style: make() })] });
    const ink = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };
    const inkOf = (x) => { const c = document.createElement('canvas'); c.width = x.width; c.height = x.height; c.getContext('2d').drawImage(x, 0, 0); return ink(c); };
    try {
      for (let k = 0; k < 240; k++) {
        const c = document.createElement('canvas'); c.width = 1600; c.height = 1600; const g = c.getContext('2d'); if (g) g.fillRect(0, 0, 1600, 1600); held.push(c); if (held.length > 60) held.shift();
        map.renderSync(); frames++; await wait(50); const canvas = el.querySelector('canvas'); const n = canvas ? ink(canvas) : -1;
        if (n <= 0) {
          lost++; const mark = map.getLayers().item(0).getStyle().getImage().getImage(map.getRenderer() && window.devicePixelRatio || 1);
          if (lost < 6) { const own = `${Object.prototype.toString.call(mark)} ${mark.width} x ${mark.height}, ink ${(() => { try { return inkOf(mark); } catch (e) { return String(e); } })()}`; ol.style.IconImageCache.shared.clear(); map.getLayers().item(0).setStyle(make()); map.renderSync(); log(`marks: frame ${k} blank; the mark is ${own}; with a new mark ${ink(canvas)}`); }
        }
      }
      log(`marks SUM: ${frames} frames, ${lost} blank`);
    } catch (err) { log('marks ERROR ' + (err && err.stack)); } finally { map.setTarget(null); el.remove(); held.forEach((c) => { c.width = 0; }); }
    return 'ok';
  }, 120000);
  sessions('load', (n) => [0, 3, 8][n % 3], 21);
  sessions('load again', (n) => [6, 12][n % 2], 20);
})();
