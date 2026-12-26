// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** A diagnosis for P-3063 and P-2927, taken away before the branch is handed over: how often a shape is drawn otherwise than it should in Safari's engine, whether drawing it once more is right, and what a box measures. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (x) => console.log('DATASPATIUM-LOG: DIAG ' + x);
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

  function layeredText(clear) {
    const at = (i) => 40 + i * 10;
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('0Layers000000000000001',$,'P',$,$,$,$,(#10),#5);", '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#5=IFCUNITASSIGNMENT((#2));', '#6=IFCCARTESIANPOINT((0.,0.,0.));', '#9=IFCAXIS2PLACEMENT3D(#6,$,$);',
      "#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9,$);", "#11=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#10,$,.MODEL_VIEW.,$);",
      "#12=IFCWALL('0Layers000000000000012',$,'W',$,$,#17,#28,$,$);", '#17=IFCLOCALPLACEMENT($,#9);', '#20=IFCDIRECTION((0.,0.,1.));', '#21=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4.,0.3);', '#26=IFCEXTRUDEDAREASOLID(#21,#9,#20,3.);',
      "#27=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#26));", '#28=IFCPRODUCTDEFINITIONSHAPE($,$,(#27));',
      ...clear.flatMap((x, i) => [`#${at(i)}=IFCMATERIAL('M${i}',$,$);`, `#${at(i) + 1}=IFCCOLOURRGB($,0.${2 + i * 2},0.1,0.1);`, `#${at(i) + 2}=IFCSURFACESTYLESHADING(#${at(i) + 1},${x.toFixed(1)});`, `#${at(i) + 3}=IFCSURFACESTYLE('S${i}',.BOTH.,(#${at(i) + 2}));`,
        `#${at(i) + 4}=IFCSTYLEDITEM($,(#${at(i) + 3}),$);`, `#${at(i) + 5}=IFCSTYLEDREPRESENTATION(#11,'Body',$,(#${at(i) + 4}));`, `#${at(i) + 6}=IFCMATERIALDEFINITIONREPRESENTATION($,$,(#${at(i) + 5}),#${at(i)});`, `#${at(i) + 7}=IFCMATERIALLAYER(#${at(i)},0.1,$,$,$,$,$);`]),
      "#90=IFCMATERIALLAYERSET((#47,#57,#67),'L',$);", "#91=IFCRELASSOCIATESMATERIAL('0Layers000000000000091',$,$,$,(#12),#90);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  }

  test('safari diag: the table of the wall', async () => {
    await D.ensure(['draw', 'bearbeta', 'model', 'model-new']); const box = document.createElement('div'); box.style.cssText = 'width: 300px; overflow: auto'; document.body.appendChild(box);
    const holes = [0, 1].map((i) => ({ id: 9 + i, kind: i ? 'window' : 'door', name: '', offset: 1 + 3 * i, sill: i, width: 1, height: 1.2 }));
    try {
      const f = D.require('ui/bearbeta/wall-front').create({ id: 5, name: 'V', length: 10, height: 3, thickness: 0.2, holes }); box.appendChild(f.node); const table = f.node.querySelector('table'); const own = table.parentElement;
      for (const ms of [0, 50, 500]) { await wait(ms); const r = own.getBoundingClientRect(); const s = table.getBoundingClientRect(); const c = getComputedStyle(own); log(`table after ${ms}: own client ${own.clientHeight} offset ${own.offsetHeight} scroll ${own.scrollHeight} rect ${r.top} ${r.height}; table offset ${table.offsetHeight} rect ${s.top} ${s.height}; overflow ${c.overflowX} ${c.overflowY} display ${c.display}`); }
    } catch (err) { log('table ERROR ' + (err && err.stack)); } finally { box.remove(); }
  }, 60000);
  test('safari diag: the shapes', async () => {
    await D.ensure(['engines', 'model', 'model-new']); const { bridge } = D.require('data/python-bridge'); const enc = new TextEncoder(); const road = D.require('tests/fixtures/road-fixture').text(1); const began = Date.now();
    const script = `
import json, time, struct, numpy as np, ifcopenshell, ifcopenshell.geom, dataspatium as D0, ifc_model_ops as M
D = _dataspatium
def sign(m, ident, world=True):
    s = ifcopenshell.geom.settings(); s.set("use-world-coords", world)
    try:
        g = ifcopenshell.geom.create_shape(s, m.by_id(ident)).geometry
    except Exception as x:
        return "ERR " + str(x)[:120]
    v = np.asarray(g.verts, dtype=float).reshape(-1, 3); f = np.asarray(g.faces, dtype=int).reshape(-1, 3)
    if not len(f): return "EMPTY"
    c = v[f]; return "%d %d %.4f %s" % (len(v), len(f), float(np.einsum("ij,ij->i", c[:, 0], np.cross(c[:, 1], c[:, 2])).sum()) / 6, sorted(set(g.material_ids)))
def caps(m):
    held = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), m.by_id(129)); return " ".join("%.4f" % x for x in M._caps_back(m, held.geometry, M._solids_along(m)))
def meshes():
    D._ifc_meshes("/data/step/diag-wall.ifc", "/data/step/diag.bin"); raw = open("/data/step/diag.bin", "rb").read(); n = struct.unpack("<I", raw[:4])[0]; return raw[4:4 + n].decode()
said = {}; t0 = time.time(); n = 0
while time.time() - t0 < 22 and n < 25:
    csg = D._csg_copy(D._ifc_open("/data/step/diag-csg.ifc")); way = ifcopenshell.open("/data/step/diag-road.ifc")
    todo = [("csg %d" % i, lambda i=i: sign(csg, i)) for i in (100, 200, 300, 400, 500)] + [("caps", lambda: caps(way)), ("wall", meshes)]
    for name, f in todo:
        a = f(); said.setdefault(name, []).append(a)
        if a != said[name][0] or len(said[name]) == 1:
            b = f(); c = f()
            if not (a == b == c == said[name][0]): print("ODD", n, name, "|", a, "| again", b, "| again", c, "| first", said[name][0])
    n += 1
print("ROUNDS", n, json.dumps({k: v[0] for k, v in said.items()}))
`;
    for (let k = 0; k < Number(new URLSearchParams(location.search).get('sessions') || 24) && Date.now() - began < 1200000; k++) {
      try {
        if (k) await bridge.restart(); else await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'shapely', 'numpy']); await bridge.engine.mkdir('/data/step').catch(() => {});
        for (const [name, text] of [['csg', file()], ['road', road], ['wall', layeredText([0, 0, 0.8])]]) await bridge.engine.writeFile(`/data/step/diag-${name}.ifc`, enc.encode(text));
        const res = await bridge.run(script); const lines = res.entries.map((e) => (e.type === 'input' ? '' : String(e.text || ''))).join('\n').split('\n').filter((x) => /^(ODD|ROUNDS)|Error/.test(x)); for (const x of lines) log(`session ${k}: ${x.slice(0, k && /^ROUNDS/.test(x) ? 160 : 900)}`);
      } catch (err) { log(`session ${k}: ERROR ${err && err.message}`); }
    }
  }, 1500000);
})();
