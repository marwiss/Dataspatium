// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * CSG solids with a cylinder, a cone or a pyramid in the browser's own IfcOpenShell (P-1976): the volumes that Python and the core give a block
 * with such a solid cut away. IfcOpenShell 0.9.1+a963c38 leaves a cylinder and a cone out without a word (60 m3 of 56.073 and 58.953): `dm_ifc_geometry`
 * and the export by IfcOpenShell measure and draw a copy where they are solids it makes, and the model stays as it was. With the real Pyodide (`?python=1` or cached components).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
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

  test('csg in Python: the table of measures and the export have the volume of a block less a cylinder, a cone, a pyramid and a sphere (P-1976)', async (assert) => {
    const catalog = D.require('engines/python/catalog'); const { bridge } = D.require('data/python-bridge');
    const real = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
    if (!real && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'ifc5d', 'pandas']); await bridge.engine.mkdir('/data/step');
    const enc = new TextEncoder(); const text = file();
    await bridge.engine.writeFile('/data/step/csg-a.ifc', enc.encode(text)); await bridge.engine.writeFile('/data/step/csg-b.ifc', D.require('engines/ifc/csg-solids').written(enc.encode(text)));
    const run = await bridge.run([
      'import json, ifcopenshell, ifcopenshell.geom, ifcopenshell.util.element as el',
      'D = _dataspatium',
      'def measured(path):',
      '    m = ifcopenshell.open(path); before = m.to_string(); out = {}',
      '    for e in m.by_type("IfcColumn"):',
      '        try:',
      '            made = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), e)',
      '            out[e.Name] = round(D._mesh_volume(*D._kernel_mesh(made.geometry, set())), 3)',
      '        except Exception as x:',
      '            out[e.Name] = str(x)[:60]',
      '    table = D.dm_ifc_geometry(m, "IfcColumn")',
      '    kept = m.to_string() == before',
      '    ids = [e.id() for e in m.by_type("IfcColumn")]',
      '    try:',
      '        said = D._ChangeSet(m).apply([{"tool": "compute_quantities", "ids": ids}])',
      '    except Exception as x:',
      '        said = str(x)[:300]',
      '    return {"kept": kept, "shape": out, "table": {n: (None if v != v else v) for n, v in zip(table["namn"], table["volym_m3"].astype(float))}, "qto": {e.Name: {k: v for q in el.get_psets(e, qtos_only=True).values() for k, v in q.items() if "Volume" in k} for e in m.by_type("IfcColumn")}, "said": str(said)[:600]}',
      'def drawn(path):',
      '    import struct, numpy as np',
      '    D._ifc_meshes(path, "/data/step/csg.bin"); raw = open("/data/step/csg.bin", "rb").read(); n = struct.unpack("<I", raw[:4])[0]; head = json.loads(raw[4:4 + n])',
      '    held = ifcopenshell.open(path); names = {e.id(): e.Name for e in held.by_type("IfcColumn")}; corners = sum(x[1] for x in head["elements"]); tail = raw[len(raw) - 4 * sum(p[0] for x in head["elements"] for p in x[2]):]',
      '    index = np.frombuffer(tail, dtype="<u4"); at = len(raw) - len(tail) - 24 * corners; verts = np.frombuffer(raw[at:at + 24 * corners], dtype="<f8").reshape(-1, 3); out = {}; v = i = 0',
      '    for ident, count, parts in head["elements"]:',
      '        size = sum(p[0] for p in parts); out[names.get(ident)] = round(D._mesh_volume(verts[v:v + count], index[i:i + size].reshape(-1, 3).astype(np.int64)), 3); v += count; i += size',
      '    return out',
      'def rounds(path, times):',
      '    held = D._csg_copy(D._ifc_open(path)); e = held.by_type("IfcColumn")[0]; out = []',
      '    for k in range(times):',
      '        s = ifcopenshell.geom.settings(); s.set("use-world-coords", True)',
      '        try:',
      '            out.append(round(D._mesh_volume(*D._kernel_mesh(ifcopenshell.geom.create_shape(s, e).geometry, set())), 3))',
      '        except Exception as x:',
      '            out.append(str(x)[:60])',
      '    return out',
      'print("ROUNDS", json.dumps(rounds("/data/step/csg-a.ifc", 12)))',
      'print("CSG", json.dumps({"drawn": drawn("/data/step/csg-a.ifc"), "version": ifcopenshell.version, "file": measured("/data/step/csg-a.ifc"), "written": measured("/data/step/csg-b.ifc")}))',
    ].join('\n'));
    const said = run.entries.map((/** @type {any} */ e) => String(e.text || '')).join(''); const got = /CSG (\{.*\})/.exec(said);
    assert.ok(got, said.slice(-900));
    console.log('DATASPATIUM-LOG: CSG rounds: ' + (/ROUNDS (\[.*?\])/.exec(said) || [])[1]);
    console.log('DATASPATIUM-LOG: CSG in Python: ' + /** @type {RegExpExecArray} */ (got)[1]);
    const facts = JSON.parse(/** @type {RegExpExecArray} */ (got)[1]); const exact = TOOLS.map((x) => [x[0], x[4]]).concat([['alone', Math.PI * 0.25 * 7]]);
    for (const [name, want] of /** @type {Array<[string, number]>} */ (exact)) assert.ok(Math.abs(facts.file.table[name] - want) < 0.02, `${name}: ${facts.file.table[name]}, not ${want}`);
    for (const [name, want] of exact) assert.ok(Math.abs(facts.drawn[name] - want) < 0.02, `drawn ${name}: ${facts.drawn[name]}, not ${want}`);
    // Räkna mängder: the core's compute_quantities writes the same volumes, gross and net (P-1994).
    for (const [name, want] of exact) { const said = Object.values(facts.file.qto[name] || {}); assert.ok(said.length > 0 && said.every((v) => Math.abs(v - want) < 0.02), `${name}: ${JSON.stringify(facts.file.qto[name])}, not ${want}; ${facts.file.said}`); }
    assert.equal(facts.file.kept, true, 'the model is not changed');
    const made = await bridge.runIfcExport(enc.encode(text), 'glb'); assert.deepEqual([made.info.elements, made.info.failed], [5, []], 'the cylinder alone is exported too');
    return 'exact: ' + TOOLS.map((x) => x[0] + ' ' + x[4].toFixed(3)).join(', ');
  }, 300000);
})();
