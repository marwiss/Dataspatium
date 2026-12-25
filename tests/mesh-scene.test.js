// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the files that hold a scene (P-431): USD, COLLADA and 3MF read as models in metres with names, colours and places, what
 * is left out said, and a model of the app out as 3MF and USDZ and in again. The binary USD file was written with Pixar's usd-core;
 * the rest is made here. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (key, params) => D.t(key, params);
  const scenes = () => D.ensure(['scenes'], () => D.require('io/importers/mesh-scene'));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  /** A part's extent in the file's own axes: [min], [max]. */
  function box(part) {
    const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of part.pieces) p.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    return [lo.map(round), hi.map(round)];
  }
  const triangles = (part) => part.pieces.reduce((n, p) => n + p.index.length / 3, 0);
  /** Twice the volume the triangles enclose, times three: positive when they face outwards. */
  const facing = (part) => part.pieces.reduce((sum, p) => { const at = (k) => p.positions.slice(p.index[k] * 3, p.index[k] * 3 + 3); for (let i = 0; i < p.index.length; i += 3) { const [a, b, c] = [at(i), at(i + 1), at(i + 2)]; sum += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return sum; }, 0);
  const refused = async (make) => { try { await make(); return ''; } catch (err) { return String(/** @type {any} */ (err).message); } };

  const DOOR = `#usda 1.0
(
    defaultPrim = "Dorr"
)
def Xform "Dorr"
{
    def Mesh "Blad"
    {
        int[] faceVertexCounts = [4]
        int[] faceVertexIndices = [0, 1, 2, 3]
        point3f[] points = [(0, 0, 0), (900, 0, 0), (900, 0, 2100), (0, 0, 2100)]
        color3f[] primvars:displayColor = [(0.5, 0.25, 0)]
    }
}
`;
  const ROOM = `#usda 1.0
(
    defaultPrim = "Hus"
    metersPerUnit = 0.001
    upAxis = "Z"
)
def Xform "Hus"
{
    def Xform "Vagg" (
        displayName = "Yttre \\"1\\""
    )
    {
        custom string userProperties:ifcClass = "IfcWall"
        custom string userProperties:ifcGlobalId = "2O2Fr$t4X7Zf8NOew3FLOH"
        custom int userProperties:brandklass = 60
        double3 xformOp:translate = (1000, 0, 0)
        uniform token[] xformOpOrder = ["xformOp:translate"]
        def Cube "Kropp"
        {
            double size = 1
            float3 xformOp:scale = (4000, 200, 2500)
            uniform token[] xformOpOrder = ["xformOp:scale"]
            rel material:binding = </Hus/Material/Tegel>
        }
    }
    def "Dorr_1" (
        prepend references = @delar/dorr.usda@
    )
    {
        double3 xformOp:translate = (0, 5000, 0)
        float xformOp:rotateZ = 90
        uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateZ"]
    }
    def "Borta" (
        prepend references = @https://example.invalid/stol.usd@
    )
    {
    }
    def Mesh "Dold"
    {
        token visibility = "invisible"
        int[] faceVertexCounts = [3]
        int[] faceVertexIndices = [0, 1, 2]
        point3f[] points = [(0, 0, 0), (1, 0, 0), (1, 1, 0)]
    }
    def BasisCurves "Linje"
    {
    }
    def Scope "Material"
    {
        def Material "Tegel"
        {
            token outputs:surface.connect = </Hus/Material/Tegel/Yta.outputs:surface>
            def Shader "Yta"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.6, 0.2, 0.1)
                float inputs:opacity = 0.5
                token outputs:surface
            }
        }
    }
}
`;
  /** A room in centimetres with Z up: a table of a scaled cube, a floor, and a guide that is not drawn (USDC, by usd-core). */
  const USDC = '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';
  const bytesOf = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  test('USDA with a prim, its metadata and a variant on one line is read, and strings with braces stay whole (P-1787)', async (assert) => {
    const s = await scenes(); const faces = 'int[] faceVertexCounts = [4]; int[] faceVertexIndices = [0, 1, 2, 3]'; const points = 'point3f[] points = [(0, 0, 0), (900, 0, 0), (900, 0, 2100), (0, 0, 2100)]';
    const read = async (text) => (await s.readUsd(new File([text], 'blad.usda'))).parts.map((e) => [e.name, triangles(e)]);
    assert.deepEqual(await read(`#usda 1.0\ndef Mesh "Blad" { ${faces}; ${points}; }\n`), [['Blad', 2]], 'a single mesh');
    assert.deepEqual(await read(`#usda 1.0\r\n( upAxis = "Z"; metersPerUnit = 0.001 )\r\ndef Xform "A" { def Mesh "Blad" (displayName = "Blad (1); {2}") { ${faces}; ${points} (interpolation = "vertex") } } # slut }\r\n`), [['Blad (1); {2}', 2]], 'inside another, with metadata');
    assert.deepEqual(await read(`#usda 1.0\ndef Xform "A"\n{\n    token outputs:surface (\n        doc = """Two lines, "one" with (\n        a bracket {"""\n    )\n    def Mesh "Blad" { ${faces}; ${points} }\n}\n`), [['Blad', 2]], 'metadata of an attribute without a value, and a text over two lines');
    for (const [text, line] of [[`#usda 1.0\n(upAxis="Z" metersPerUnit=1)\ndef Cube "K" {}`, 2], [`#usda 1.0\n\ndef Mesh "Blad" { ${faces.replace(';', '')} ${points} }`, 3], ['#usda 1.0\ndef Xform "A"\n{\n  def Cube "K" {}\n', 3], ['#usda 1.0\ndef Cube "K" {\n  double size = 2 )\n}\n', 3]]) assert.equal(await refused(() => read(text)), D.t('mesh.err.usda', { file: 'blad.usda', line }), 'where a malformed file is wrong');
    assert.deepEqual(await read('#usda 1.0\ndef Cube "K" {}\n'), [['K', 12]], 'a shape that says nothing of itself');
    assert.deepEqual(await read(`#usda 1.0\ndef Xform "A" (variants = { string v = "x" }; prepend variantSets = "v") { variantSet "v" = { "x" { def Mesh "Blad" { ${faces}; ${points} } } "y" { def Cube "K" {} } } }`), [['Blad', 2]], 'the variant chosen');
  }, 60000);

  test('scenes: a USDZ package becomes elements in metres, with names, classes, colours and the parts it refers to (P-431)', async (assert) => {
    const s = await scenes(); const zip = D.require('platform/storage/zip');
    const file = new File([await zip.createZip({ 'hus.usda': ROOM, 'delar/dorr.usda': DOOR, 'delar/tegel.png': new Uint8Array(4) }, { level: 0 })], 'hus.usdz');
    const got = await s.readUsd(file);
    assert.deepEqual([got.format, got.up, got.left], ['usd', 'z', { textures: 1, layers: 1, shapes: 1 }], 'a picture, a layer elsewhere and a curve are counted');
    assert.deepEqual(got.parts.map((p) => p.name), ['Yttre "1"', 'Dorr_1'], 'what is hidden is left out');
    const [wall, door] = got.parts;
    assert.deepEqual([wall.guid, wall.cls, wall.extras, Array.from(wall.materials)], ['2O2Fr$t4X7Zf8NOew3FLOH', 'IfcWall', { brandklass: 60 }, ['Tegel']]);
    assert.deepEqual(box(wall), [[-1, -0.1, -1.25], [3, 0.1, 1.25]]); assert.ok(facing(wall) > 0, 'its surfaces face outwards');
    assert.deepEqual(wall.pieces[0].color.map(round), [0.6, 0.2, 0.1, 0.5]);
    assert.deepEqual(box(door), [[0, 5, 0], [0, 5.9, 2.1]], 'turned, then moved'); assert.deepEqual(door.pieces[0].color.map(round), [0.5, 0.25, 0, 1]);
    return 'ok';
  }, 60000);

  test('scenes: an override of a part of a reference changes the part and never takes its place, and one of nothing is no part', async (assert) => {
    const s = await scenes(); const zip = D.require('platform/storage/zip');
    const room = (kind) => `#usda 1.0\n(\n    defaultPrim = "Hus"\n    metersPerUnit = 0.001\n    upAxis = "Z"\n)\ndef Xform "Hus"\n{\n    def "Dorr_1" (\n        prepend references = @delar/dorr.usda@\n    )\n    {\n        ${kind} "Blad"\n        {\n            color3f[] primvars:displayColor = [(0, 0, 1)]\n        }\n        over "Ingen"\n        {\n            double size = 3\n        }\n    }\n}\n`;
    for (const kind of ['over', 'def']) {
      const got = await s.readUsd(new File([await zip.createZip({ 'hus.usda': room(kind), 'delar/dorr.usda': DOOR }, { level: 0 })], 'hus.usdz'));
      assert.deepEqual(got.parts.map((p) => p.name), ['Dorr_1'], kind); assert.deepEqual(box(got.parts[0]), [[0, 0, 0], [0.9, 0, 2.1]], 'the leaf of the reference');
      assert.deepEqual(got.parts[0].pieces[0].color.map(round), [0, 0, 1, 1], 'in the colour given here');
    }
    return 'ok';
  }, 60000);

  test('scenes: a binary USD file reads as its text would, and a file that is none is refused in plain words (P-431)', async (assert) => {
    const s = await scenes(); const got = await s.readUsd(new File([bytesOf(USDC)], 'rum.usdc'));
    assert.deepEqual(got.parts.map((p) => [p.name, p.cls, triangles(p)]), [['Bord', 'IfcFurniture', 12], ['Golv', 'Object', 2]], 'the guide is not drawn');
    assert.deepEqual(got.parts.map(box), [[[0, -0.5, 0.48], [2, 0.5, 0.52]], [[0, 0, 0], [5, 4, 0]]]);
    assert.deepEqual(got.parts[0].pieces[0].color.map(round), [0.5, 0.25, 0, 1]);
    assert.equal(await refused(() => s.readUsd(new File(['inte usd'], 'x.usd'))), t('mesh.err.usd'));
    assert.equal(await refused(async () => s.readUsd(new File([await D.require('platform/storage/zip').createZip({ 'a.txt': 'a' })], 'x.usdz'))), t('mesh.err.usd'), 'a package without a layer');
    return 'ok';
  }, 60000);

  const DAE = `<?xml version="1.0"?><COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><unit name="inch" meter="0.0254"/><up_axis>Z_UP</up_axis></asset>
<library_images><image id="i1"><init_from>tegel.png</init_from></image></library_images>
<library_effects><effect id="e1"><profile_COMMON><technique sid="c"><lambert><diffuse><color>1 0.5 0 1</color></diffuse><transparent opaque="A_ONE"><color>1 1 1 0.5</color></transparent><transparency><float>1</float></transparency></lambert></technique></profile_COMMON></effect></library_effects>
<library_materials><material id="m1" name="Tegel"><instance_effect url="#e1"/></material></library_materials>
<library_geometries><geometry id="g1" name="L"><mesh><source id="p"><float_array id="pa" count="18">0 0 0 100 0 0 100 50 0 50 50 0 50 100 0 0 100 0</float_array><technique_common><accessor source="#pa" count="6" stride="3"/></technique_common></source><vertices id="v"><input semantic="POSITION" source="#p"/></vertices>
<polylist material="mat" count="1"><input semantic="VERTEX" source="#v" offset="0"/><input semantic="NORMAL" source="#n" offset="1"/><vcount>6</vcount><p>0 0 1 0 2 0 3 0 4 0 5 0</p></polylist></mesh></geometry></library_geometries>
<library_nodes><node id="del" name="Del"><instance_geometry url="#g1"><bind_material><technique_common><instance_material symbol="mat" target="#m1"/></technique_common></bind_material></instance_geometry><instance_node url="#del"/></node></library_nodes>
<library_visual_scenes><visual_scene id="s"><node id="a" name="A"><translate>1000 0 0</translate><rotate>0 0 1 90</rotate><instance_node url="#del"/></node><node id="b" name="B"><matrix>-1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1</matrix><instance_node url="#del"/><instance_node url="annan.dae#x"/></node></visual_scene></library_visual_scenes><scene><instance_visual_scene url="#s"/></scene></COLLADA>`;

  test('scenes: COLLADA with its unit, its axis, the parts placed twice and a colour that lets light through (P-431)', async (assert) => {
    const s = await scenes(); const got = await s.readDae(DAE);
    assert.deepEqual([got.schema, got.up, got.left], ['COLLADA 1.4.1', 'z', { textures: 1, layers: 1, shapes: 0 }]);
    assert.deepEqual(got.parts.map((p) => [p.name, Array.from(p.materials), triangles(p)]), [['Del', ['Tegel'], 4], ['Del', ['Tegel'], 4]], 'a part that names itself is not followed round');
    assert.deepEqual(got.parts.map(box), [[[22.86, 0, 0], [25.4, 2.54, 0]], [[-2.54, 0, 0], [0, 2.54, 0]]]);
    assert.deepEqual(got.parts[0].pieces[0].color.map(round), [1, 0.214, 0, 0.5], 'sRGB made linear');
    const area = (p) => { const x = p.pieces[0]; let sum = 0; for (let i = 0; i < x.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => x.positions.slice(x.index[i + k] * 3, x.index[i + k] * 3 + 2)); sum += ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; } return Math.round(sum / 0.0254 ** 2); };
    assert.deepEqual(got.parts.map(area), [7500, 7500], 'the inner corner is kept, and a mirrored part still faces up');
    const other = await s.readDae(DAE.replace('Z_UP', 'X_UP')); assert.deepEqual([other.up, box(other.parts[1])], ['y', [[-2.54, -2.54, 0], [0, 0, 0]]], 'X up is turned to Y up');
    assert.equal(await refused(() => s.readDae('<rader/>')), t('mesh.err.dae'));
    const most = s.LIMITS.shapes; s.LIMITS.shapes = 3; try { assert.equal(await refused(() => s.readDae(DAE)), t('mesh.err.toobig'), 'a file that places too much is refused'); } finally { s.LIMITS.shapes = most; }
    return 'ok';
  });

  const V = '<vertices><vertex x="0" y="0" z="0"/><vertex x="1000" y="0" z="0"/><vertex x="0" y="1000" z="0"/><vertex x="0" y="0" z="1000"/></vertices>';
  const CORE = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"';
  const THREE = {
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/hela.model"/></Relationships>',
    '3D/del.model': `<model unit="millimeter" ${CORE}><resources><object id="7" name="Del"><mesh>${V}<triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build/></model>`,
    '3D/hela.model': `<?xml version="1.0"?><model unit="millimeter" ${CORE} xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources><basematerials id="1"><base name="Trä" displaycolor="#FF8000"/><base name="Glas" displaycolor="#0000FF80"/></basematerials>
<object id="2" name="Stol &amp; bord" partnumber="P1" pid="1" pindex="0"><mesh>${V}<triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3" pid="1" p1="1"/></triangles></mesh></object>
<object id="3" name="Grupp"><components><component objectid="2" transform="1 0 0 0 1 0 0 0 1 2000 0 0"/><component objectid="7" p:path="/3D/del.model"/><component objectid="99"/></components></object>
<object id="4" type="support"><mesh>${V}<triangles><triangle v1="0" v2="2" v3="1"/></triangles></mesh></object></resources>
<build><item objectid="2"/><item objectid="3" transform="0 1 0 -1 0 0 0 0 1 0 0 500"/><item objectid="4"/></build></model>`,
  };
  test('scenes: 3MF with its unit, its colours, objects made of others and of another file in the package, and no supports (P-431)', async (assert) => {
    const s = await scenes(); const zip = D.require('platform/storage/zip'); const got = await s.read3mf(new File([await zip.createZip(THREE)], 'stol.3mf'));
    assert.deepEqual([got.up, got.left], ['z', { textures: 0, layers: 1, shapes: 0 }], 'an object that is not there is counted');
    assert.deepEqual(got.parts.map((p) => [p.name, p.guid, Array.from(p.materials)]), [['Stol & bord', 'P1', ['Trä', 'Glas']], ['Stol & bord', 'P1', ['Trä', 'Glas']], ['Del', 'Del', []]]);
    assert.deepEqual(got.parts.map(box), [[[0, 0, 0], [1, 1, 1]], [[-1, 2, 0.5], [0, 3, 1.5]], [[-1, 0, 0.5], [0, 1, 0.5]]]);
    assert.deepEqual(got.parts[0].pieces.map((p) => p.color.map(round)), [[1, 0.216, 0, 1], [0, 0, 1, 0.502]]);
    assert.equal(await refused(async () => s.read3mf(new File([await zip.createZip({ 'a.txt': 'a' })], 'x.3mf'))), t('mesh.err.3mf'));
    return 'ok';
  });
  test('scenes: the app\'s own model goes out as 3MF and USDZ and comes back with its elements, names, GlobalIds, size and colours (P-431)', async (assert) => {
    const datasets = D.require('data/datasets'); const exporter = D.require('io/export'); const imports = await D.ensure(['import'], () => D.require('io/import')); const made = [];
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'former.ifc', storeys: ['Plan 1'] });
    m.contain(m.storeys[0], [m.add(`IFCWALL('${m.G()}',$,'Yttre "1" & <2>',$,$,#${m.place()},#${m.box(4, 0.2, 3)},$,.SOLIDWALL.)`), m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place(0, 0, 3)},#${m.box(4, 4, 0.2)},$,.FLOOR.)`)]);
    try {
      const ds = await imports.run(m.file(), { format: 'model' }, null, 'Former'); made.push(ds.id);
      const rows = async (id) => (await (await datasets.ensureOpen(id)).engine.exec("select namn, guid from data where namn in ('Yttre \"1\" & <2>', 'Platta') order by namn"))[0].values;
      const was = await rows(ds.id); assert.equal(was.length, 2);
      for (const [format, unit] of [['model-3mf', undefined], ['model-3mf', 'm'], ['model-usdz', 'cm']]) {
        const out = await exporter.exportDataset(ds.id, format, Object.assign({ up: 'z' }, unit ? { unit } : {})); const file = new File([out.blob], out.filename);
        const read = await D.require('io/importers/mesh').read(file); const by = Object.fromEntries(read.parts.map((p) => [p.name, box(p)])); const span = (b) => b[1].map((v, k) => round(v - b[0][k]));
        assert.deepEqual([span(by['Yttre "1" & <2>']), span(by.Platta)], [[4, 0.2, 3], [4, 4, 0.2]], format + ' in metres again');
        assert.ok(read.parts.every((p) => p.pieces.every((x) => x.color) && facing(p) > 0), 'with colours, facing outwards');
        if (format === 'model-3mf') assert.ok(read.parts.every((p) => new Set(p.pieces.flatMap((x) => { const keys = []; for (let i = 0; i < x.positions.length; i += 3) keys.push(x.positions.slice(i, i + 3).join()); return keys; })).size === 8 && p.pieces.reduce((n, x) => n + x.positions.length / 3, 0) === 8), 'a box has its eight corners once, as a slicer wants');
        const back = await imports.run(file, {}, null, 'Tillbaka'); made.push(back.id);
        assert.deepEqual(await rows(back.id), was, format + ': the names and the GlobalIds');
        assert.ok(back.kind === 'model' && back.model.geometry === 'mesh' && back.model.elements === 2, JSON.stringify(back.model));
      }
    } finally { for (const id of made) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('scenes: Inhämta says what a file leaves out, and the model can be written as IFC (P-431)', async (assert) => {
    const datasets = D.require('data/datasets'); const imports = await D.ensure(['import'], () => D.require('io/import')); const files = D.require('platform/files');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); let id = '';
    const waitFor = async (fn, what) => { const from = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - from > 15000) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 30)); } };
    try {
      assert.ok(files.pick, 'the file picker'); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await shell.activate('inhamta');
      const source = root.querySelector('.dm-left [data-source="file"]'); if (source && !root.querySelector('.dm-center dm-dropzone')) /** @type {any} */ (source.matches('button') ? source : source.querySelector('button')).click();
      (await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File([DAE], 'del.dae')] }, bubbles: true }));
      await waitFor(() => root.querySelector('[data-import-left="layers"]'), 'what is left out');
      assert.deepEqual(Array.from(root.querySelectorAll('[data-import-left]')).map((el) => el.textContent), [t('mesh.import.left.textures', { n: '1' }), t('mesh.import.left.layers', { n: '1' })]);
      const ds = await imports.run(new File([DAE], 'del.dae'), {}, null, 'Del'); id = ds.id;
      assert.deepEqual(ds.model.left, { textures: 1, layers: 1, shapes: 0 }, 'and it stays with the dataset');
      const meshIfc = await D.ensure(['bearbeta'], () => D.require('data/mesh-ifc'));
      assert.ok(meshIfc.can(ds)); const got = await meshIfc.partsOf(ds); assert.equal(meshIfc.scaleOf(got), 1, 'the unit is known');
      const ifc = await meshIfc.write(got, { up: 'z', scale: 1, classes: [{ cls: 'IfcWall' }, null], names: { project: 'P', site: 'S', building: 'B', storey: 'V' }, fileName: 'a.ifc' });
      assert.equal(ifc.elements, 1);
    } finally { root.remove(); if (id) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
