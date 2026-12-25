// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a model's shapes in files (P-431): USDZ with its tree, names and colours, STL, the unit and axis in OBJ, and Exportera's
 * choices, only what shows in Bearbeta among them. The model is made here. No network and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const exporter = D.require('io/export');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** Two boxes on two storeys: 4 x 0.2 x 3 m and 4 x 4 x 0.2 m. */
  async function load(more = false) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'former.ifc', storeys: ['Plan 1', 'Plan 2'] });
    const wall = m.add(`IFCWALL('${m.G()}',$,'Yttre "1"',$,$,#${m.place()},#${m.box(4, 0.2, 3)},$,.SOLIDWALL.)`);
    const slab = m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place(0, 0, 3)},#${m.box(4, 4, 0.2)},$,.FLOOR.)`);
    if (more) m.contain(m.storeys[1], [m.add(`IFCBEAM('${m.G()}',$,'Utan form',$,$,#${m.place()},$,$,.BEAM.)`), m.add(`IFCANNOTATION('${m.G()}',$,'Text',$,$,#${m.place()},$)`)]);
    m.contain(m.storeys[0], [wall]); m.contain(m.storeys[1], [slab]);
    return { ds: await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Former'), wall, slab };
  }
  /** The corners of a binary STL's triangles. */
  async function stl(blob) {
    const v = new DataView(await blob.arrayBuffer()); const n = v.getUint32(80, true); const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) { const x = v.getFloat32(84 + i * 50 + 12 + k * 4, true); min[k % 3] = Math.min(min[k % 3], x); max[k % 3] = Math.max(max[k % 3], x); }
    return { n, size: v.byteLength, span: max.map((x, k) => Math.round((x - min[k]) * 1000) / 1000) };
  }

  test('model shapes: STL and OBJ in the unit and with the axis chosen (P-431)', async (assert) => {
    const { ds } = await load();
    try {
      const m = await stl((await exporter.exportDataset(ds.id, 'model-stl')).blob);
      assert.ok(m.n >= 24 && m.size === 84 + m.n * 50, JSON.stringify(m));
      assert.deepEqual(m.span, [4, 3.2, 4], 'metres with Y up');
      assert.deepEqual((await stl((await exporter.exportDataset(ds.id, 'model-stl', { unit: 'mm', up: 'z' })).blob)).span, [4000, 4000, 3200], 'millimetres with Z up');
      const glb = await exporter.exportDataset(ds.id, 'model-glb'); assert.ok(glb.blob.size && !glb.note, 'a model near the origin is not moved');
      const by = D.require('io/exporters/model-shapes').movedBy({ coordination: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -150000, -5, 6500000, 1] });
      assert.deepEqual(by, [150000, 6500000, 5], 'in the model\'s own axes');
      assert.ok(D.require('io/exporters/model-shapes').movedNote(by).includes('6500000.000'), 'and said');
      const shapes = D.require('io/exporters/model-shapes'); const obj = '# Dataspatium: 1 2 3 m subtracted\nmtllib a.mtl\nv 1 2 3\nvn 0 1 0\nf 1//1 1//1 1//1\n';
      assert.equal(await shapes.placeObj(obj, {}), obj, 'as it is');
      assert.equal(await shapes.placeObj(obj, { unit: 'cm', up: 'z' }), '# Dataspatium: 1 2 3 m subtracted\n# Unit: cm, Z up\nmtllib a.mtl\nv 100 -300 200\nvn 0 0 1\nf 1//1 1//1 1//1\n');
    } finally { await datasets.remove(ds.id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('model shapes: a wall at map coordinates beside slabs near the origin is drawn, met and written as exactly as they are (P-1892)', async (assert) => {
    const [E, N] = [672345.678, 6580123.456]; const m = D.require('tests/fixtures/small-ifc').start({ name: 'langt-bort.ifc' }); const slabs = [];
    for (let k = 0; k < 8; k++) slabs.push(m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place(10 + 3 * k, 0, 0)},#${m.box(2, 2, 0.2)},$,.FLOOR.)`));
    const wall = m.add(`IFCWALL('${m.G()}',$,'Yttre',$,$,#${m.place(E, N, 0)},#${m.box(5, 0.2, 3)},$,.SOLIDWALL.)`); m.contain(m.storeys[0], slabs.concat(wall));
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Långt bort'); const near = (a, b) => Math.abs(a - b) < 0.002;
    try {
      const draw = D.require('viz/model-draw'); const meshes = await draw.meshesOf(ds.id); const back = meshes.coordination || new Array(16).fill(0);
      // The wall's place as each file gives it, Y up and moved as the view is.
      const want = [E - 2.5 + back[12], back[13], -(N + 0.1) + back[14]]; const size = [5, 3, 0.2];
      const glb = new DataView(await (await exporter.exportDataset(ds.id, 'model-glb')).blob.arrayBuffer()); const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb.buffer, 20, glb.getUint32(12, true))));
      const far = json.nodes.filter((n) => n.translation); assert.equal(far.length, 1, 'one node stands away'); const at = json.accessors[json.meshes[far[0].mesh].primitives[0].attributes.POSITION];
      assert.ok(want.every((v, k) => near(at.min[k] + far[0].translation[k], v)) && size.every((v, k) => near(at.max[k] - at.min[k], v)), `glTF: ${JSON.stringify([far[0], at, want])}`);
      const usdz = await exporter.exportDataset(ds.id, 'model-usdz', { unit: 'm', up: 'y' }); const text = new TextDecoder().decode((await D.require('platform/storage/zip').readZip(new Uint8Array(await usdz.blob.arrayBuffer())))['model.usda']);
      const mesh = text.split(/def Mesh /).find((x) => x.includes('xformOp:translate')) || ''; const nums = (re) => ((re.exec(mesh) || [])[1] || '').split(/[(), ]+/).filter(Boolean).map(Number);
      const move = nums(/double3 xformOp:translate = (.*)/); const extent = nums(/extent = \[(.*)\]/);
      assert.ok(want.every((v, k) => near(extent[k] + move[k], v)) && size.every((v, k) => near(extent[k + 3] - extent[k], v)), `USDZ: ${JSON.stringify([move, extent, want])}`);
      await D.require('tests/fixtures/boxes').withBoxes([], async (hd) => {
        hd.setVisible([wall]); hd.standardView('top'); hd.redraw(); const met = (x, y) => hd.pickAt(...hd.screenOf([E + x, N + y, 3]));
        assert.deepEqual([met(0, 0.08), met(2.45, 0), met(-2.45, -0.08), met(0, 0.14), met(2.55, 0)], [wall, wall, wall, null, null], 'drawn where it stands');
        const snap = hd.snapIn3d(...hd.screenOf([E + 2.5, N + 0.1, 3]).map((v, k) => v + (k ? 1 : -1))); assert.ok(snap && snap.kind === 'corner' && near(snap.at[0], E + 2.5) && near(snap.at[1], N + 0.1), 'its corner: ' + JSON.stringify(snap));
        hd.select([wall]); assert.equal(await hd.setApart([{ ids: [wall], shift: [0, 0, 1] }, { ids: slabs, shift: [3, 0, 0] }]), true); hd.standardView('top'); hd.redraw();
        const up = (x, y) => hd.pickAt(...hd.screenOf([E + x, N + y, 4])); assert.deepEqual([up(0, 0.08), up(2.45, 0), up(0, 0.14)], [wall, wall, null], 'moved up a metre it is as exact');
      }, {}, { datasetId: ds.id, meshes: Promise.resolve(meshes) });
    } finally { await datasets.remove(ds.id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('model shapes: USDZ has the elements under their storeys, with names, GlobalIds and colours, stored as the format asks (P-431)', async (assert) => {
    const { ds } = await load();
    try {
      const out = await exporter.exportDataset(ds.id, 'model-usdz', { unit: 'mm', up: 'z' });
      assert.ok(out.filename.endsWith('.usdz'), out.filename);
      const bytes = new Uint8Array(await out.blob.arrayBuffer()); const v = new DataView(bytes.buffer);
      assert.equal(v.getUint16(8, true), 0, 'stored'); assert.equal((30 + v.getUint16(26, true) + v.getUint16(28, true)) % 64, 0, 'on a multiple of 64 bytes');
      const files = await D.require('platform/storage/zip').readZip(bytes);
      assert.deepEqual(Object.keys(files), ['model.usda']);
      const text = new TextDecoder().decode(files['model.usda']);
      assert.ok(text.startsWith('#usda 1.0\n') && text.includes('metersPerUnit = 0.001') && text.includes('upAxis = "Z"'), text.slice(0, 200));
      const names = (text.match(/^ *def (Xform|Mesh) "[^"]+"/gm) || []).map((l) => `${l.search(/\S/) / 4} ${(/"([^"]+)"/.exec(l) || [])[1]}`);
      assert.deepEqual(names, ['0 Model', '1 Litet', '2 Tomt', '3 Hus', '4 Plan_1', '5 Yttre_1', '6 Shape', '4 Plan_2', '5 Platta', '6 Shape'], 'the tree');
      assert.ok(text.includes('displayName = "Yttre \\"1\\""') && text.includes('userProperties:ifcClass = "IfcWall"'), 'the name as written, and the class');
      const guids = (await (await datasets.ensureOpen(ds.id)).engine.exec("select guid from data where typ in ('IfcWall', 'IfcSlab')"))[0].values;
      assert.ok(guids.length === 2 && guids.every(([g]) => text.includes(`ifcGlobalId = "${g}"`)), 'the GlobalIds');
      const bound = new Set((text.match(/material:binding = <[^>]+>/g) || []).map((x) => (/\/(Colour_\d+)>/.exec(x) || [])[1]));
      assert.ok(bound.size && [...bound].every((c) => text.includes(`def Material "${c}"`)), 'each colour is a material');
      let depth = 0; for (const c of text.replace(/"(\\.|[^"\\])*"/g, '')) { if (c === '{') depth++; if (c === '}') depth--; }
      assert.equal(depth, 0, 'every block is closed');
    } finally { await datasets.remove(ds.id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('model shapes: Exportera has the same choices for the mesh formats, and writes only what shows in Bearbeta (P-431)', async (assert) => {
    const { ds, wall } = await load(); const shown = D.require('data/shown'); const files = D.require('platform/files'); const download = files.download; const got = [];
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await datasets.ensureOpen(ds.id); shown.set(ds.id, [wall]);
      shell.store.set({ selectedId: ds.id });
      await shell.activate('exportera');
      const selectOf = (value) => /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-select')).find((el) => /** @type {any} */ (el).options.some((o) => o.value === value)));
      const pick = async (value) => { const sel = await waitFor(() => selectOf(value), 8000, value); sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      for (const format of ['model-obj', 'model-stl', 'model-usdz']) {
        await pick(format);
        await waitFor(() => root.querySelector('[data-mesh-choices] [data-mesh-unit]') && root.querySelector('[data-mesh-up]') && selectOf('visible'), 5000, 'the choices of ' + format);
      }
      await pick('model-3mf');
      await waitFor(() => root.querySelector('[data-mesh-choices="3mf"] [data-mesh-unit]') && !root.querySelector('[data-mesh-up]'), 5000, 'the unit of 3MF, whose axis is fixed');
      await pick('model-glb');
      assert.equal((await waitFor(() => root.querySelector('[data-mesh-choices="fixed"]'), 5000, 'what glTF has fixed')).textContent, D.t('export.mesh.gltf'));
      assert.ok(selectOf('visible'), 'glTF too can hold only what shows');
      await pick('model-stl'); await waitFor(() => root.querySelector('[data-mesh-unit]'), 5000, 'the unit'); await pick('mm'); await pick('visible');
      files.download = (blob) => { got.push(blob); };
      /** @type {any} */ (root.querySelector('[data-course="export"]')).click();
      await waitFor(() => got.length, 20000, 'the file');
      assert.deepEqual((await stl(got[0])).span, [4000, 3000, 200], 'the wall alone, in millimetres');
      shown.set(ds.id, null);
      assert.equal(shown.get(ds.id), null, 'all shown is no choice');
    } finally { files.download = download; root.remove(); await datasets.remove(ds.id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('model shapes: Exportera says what a file of shapes leaves out, before it is written and after (P-920)', async (assert) => {
    const { ds } = await load(true); const files = D.require('platform/files'); const download = files.download; let got = null;
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); shell.store.set({ selectedId: ds.id }); await shell.activate('exportera');
      const pick = async (value) => { const sel = /** @type {any} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((el) => /** @type {any} */ (el).options.some((o) => o.value === value)), 8000, value)); sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      for (const format of ['model-glb', 'model-glb-elements', 'model-obj', 'model-usdz', 'model-3mf', 'model-stl']) {
        await pick(format); const at = await waitFor(() => root.querySelector(`[data-shape-losses="${format}"]`), 5000, format);
        assert.ok(at.textContent.includes(D.t('export.lost.has.' + format)) && at.textContent.includes(D.t('export.lost.never')) && !at.textContent.includes('export.lost.'), format);
      }
      const n = (what) => { const x = root.querySelector(`[data-lost="${what}"]`); return x && x.getAttribute('data-lost-n'); };
      await waitFor(() => n('lines') === '1', 5000, 'the annotation'); assert.ok(!root.querySelector('[data-lost="lines"] button'), 'no row of the table to mark'); assert.equal(n('bare'), null, 'the shapes are not known yet');
      files.download = (blob) => { got = blob; }; /** @type {any} */ (root.querySelector('[data-course="export"]')).click();
      await waitFor(() => got && n('bare') === '1', 60000, 'the beam without a shape').catch((err) => { throw new Error(`${err.message}: ${got ? got.size + ' bytes written' : 'no file'}, ${n('bare')} bare; ${(shell.logList.textContent || '').slice(-400)}`); });
      /** @type {any} */ (root.querySelector('[data-lost="bare"] button')).click(); await waitFor(() => shell.store.get().mode === 'bearbeta', 5000, 'the model');
      assert.equal(D.require('data/selection').get().rowids.length, 1, 'the beam is marked');
    } finally { files.download = download; D.require('data/selection').clear(); root.remove(); await datasets.remove(ds.id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
