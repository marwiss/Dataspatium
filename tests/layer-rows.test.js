// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of drawing in map layers from a GeoPackage (P-1278: data/layer-rows, ui/bearbeta/layer-draw in ui/bearbeta/layers-view): a
 * layer of one kind of geometry takes new features in its own form and with the next id, a layer of several only changes to those it
 * has; every change is one step to undo; and the file that goes back to a GeoPackage has the same layers, types, ids and heights, and
 * is the original again when everything is undone. In Rita: the layer chosen, a line drawn, a feature moved, its values, removed.
 * Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('basemaps.remembered');
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const tier = D.require('platform/tier');
  const { t } = D.require('ui/base');
  const pt = (x, y) => ({ type: 'Point', coordinates: [x, y] });
  const ring = (x, y, d = 0.002) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  const near = (a, b, d) => Math.abs(a - b) <= d;

  /** A GeoPackage of four layers: areas in the MULTI form, wells, a layer of points and lines, and a line with heights. */
  async function importOne(name) {
    await D.ensure(['bearbeta', 'recipes', 'export']);
    const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, features: [
      { table: 'ytor', geometryType: 'MULTIPOLYGON', columns: [{ name: 'namn' }, { name: 'plan', type: 'integer' }], rows: [
        { fid: 3, geometry: { type: 'MultiPolygon', coordinates: [ring(16.5, 59.37)] }, values: ['Norra', 2] }, { fid: 7, geometry: { type: 'MultiPolygon', coordinates: [ring(16.51, 59.37), ring(16.52, 59.37)] }, values: ['Södra', 3] }] },
      { table: 'brunnar', geometryType: 'POINT', columns: [{ name: 'djup', type: 'number' }], rows: [{ fid: 1, geometry: pt(16.505, 59.375), values: [4.5] }] },
      { table: 'blandat', geometryType: 'GEOMETRY', columns: [{ name: 'namn' }], rows: [{ fid: 1, geometry: pt(16.5, 59.38), values: ['P'] }, { fid: 2, geometry: { type: 'LineString', coordinates: [[16.5, 59.38], [16.51, 59.38]] }, values: ['L'] }] },
      { table: 'ledningar', geometryType: 'LINESTRING', columns: [{ name: 'dim', type: 'integer' }], rows: [{ fid: 5, geometry: { type: 'LineString', coordinates: [[16.5, 59.372, 10], [16.52, 59.372, 20]] }, values: [200] }] },
    ] });
    return D.require('data/plan-delivery').importLayers(new File([bytes], 'omrade.gpkg', { type: 'application/geopackage+sqlite3' }), {}, name);
  }
  /** The rows with their rowid, and the layers as the view has them. */
  async function now(id) {
    const e = (await datasets.ensureOpen(id)).engine; const r = await e.exec('select rowid as _rowid, * from data order by rowid');
    const rows = r[0] ? r[0].values.map((v) => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]]))) : [];
    const layers = D.require('ui/bearbeta/layers-view').layersOf(await datasets.get(id), rows, { empty: true });
    return { rows, layer: (name) => layers.find((l) => l.namn === name), row: (name, oid) => rows.find((x) => x.lager === name && String(x.objektid) === String(oid)), of: (name) => rows.filter((x) => x.lager === name) };
  }
  /** Whether what is asked for is refused. */
  const refused = async (assert, fn, what) => { let said = ''; try { await fn(); } catch (err) { said = String(err.message || err); } assert.ok(said, what); };
  const geom = (row) => JSON.parse(row.geometri);

  test('layer rows: a layer takes features of its own kind and form, a mixed one only changes, and each change is one step to undo', async (assert) => {
    const ds = await importOne('Ritprov'); const id = ds.id;
    try {
      const lr = D.require('data/layer-rows'); const recipes = D.require('data/recipes'); const geoEdit = D.require('data/geo-edit');
      let n = await now(id); const before = JSON.stringify(n.rows);
      assert.equal((await geoEdit.outgoing(id)).sent, 'original', 'untouched, its own file');
      assert.deepEqual(['ytor', 'brunnar', 'blandat', 'ledningar'].map((x) => lr.kindOf(n.layer(x))), ['polygon', 'point', null, 'line']);
      assert.ok(lr.isMulti(n.layer('ytor')) && !lr.isMulti(n.layer('ledningar')));

      const rowid = await lr.addFeature(id, n.layer('ytor'), { type: 'Polygon', coordinates: ring(16.53, 59.37) });
      const count = n.rows.length; n = await now(id); const added = n.rows.find((r) => r._rowid === rowid);
      assert.equal(n.rows.length, count + 1); assert.deepEqual([added.lager, added.fil, added.objektid, added.geometrityp, geom(added).type], ['ytor', 'omrade.gpkg', '8', 'MultiPolygon', 'MultiPolygon'], 'the next id, the layer\'s form');
      assert.ok(Number(added.ordning) > Math.max(...n.rows.filter((r) => r !== added).map((r) => Number(r.ordning))), 'last');
      await refused(assert, () => lr.addFeature(id, n.layer('ytor'), pt(16.5, 59.37)), 'no point among areas');
      await refused(assert, () => lr.addFeature(id, n.layer('blandat'), pt(16.5, 59.37)), 'nothing new in a mixed layer');

      // A feature of the mixed layer is moved, and stays what it is.
      const point = n.row('blandat', 1); await lr.setGeometry(id, point._rowid, pt(16.501, 59.381));
      await refused(assert, () => lr.setGeometry(id, point._rowid, { type: 'LineString', coordinates: [[16.5, 59.38], [16.51, 59.38]] }), 'a point stays a point');
      // A corner put into a line with heights (OpenLayers gives it 0) lies between its neighbours.
      const line = n.row('ledningar', 5); const c = geom(line).coordinates; assert.equal(c[0].length, 3, 'the heights read');
      await lr.setGeometry(id, line._rowid, { type: 'LineString', coordinates: [c[0], [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2, 0], c[1]] });
      const z = geom((await now(id)).row('ledningar', 5)).coordinates.map((p) => p[2]); assert.ok(near(z[0], 10, 0.01) && near(z[1], 15, 0.01) && near(z[2], 20, 0.01), 'heights ' + z.join(', '));
      // Values: a number stays one, an empty one is taken away.
      const area = n.row('ytor', 3); const fields = lr.fieldsOf(n.layer('ytor')); assert.deepEqual(fields, [{ name: 'namn', type: 'text' }, { name: 'plan', type: 'number' }]);
      await lr.setValues(id, area._rowid, { namn: '', plan: '4' }, fields); assert.deepEqual(JSON.parse((await now(id)).row('ytor', 3).egenskaper), { plan: 4 });
      await refused(assert, () => lr.setValues(id, area._rowid, { plan: 'fyra' }, fields), 'no text as a number');
      // A field whose values are all taken away is still the layer's.
      const well = n.row('brunnar', 1); await lr.setValues(id, well._rowid, { djup: '' }, lr.fieldsOf(n.layer('brunnar'))); assert.deepEqual(lr.fieldsOf((await now(id)).layer('brunnar')), [{ name: 'djup', type: 'number' }]); await recipes.undo(id);
      // The layer's only feature removed.
      await lr.deleteFeature(id, n.row('brunnar', 1)._rowid);

      // Back to a GeoPackage: the same layers, types, ids, heights, and the emptied layer still there.
      const out = await geoEdit.outgoing(id); assert.equal(out.sent, 'export'); assert.deepEqual(Object.keys(out.map).sort(), ['blandat', 'brunnar', 'ledningar', 'ytor']);
      const engine = new (D.require('engines/sqlite').SqliteEngine)(); await engine.start();
      try {
        await engine.open(out.bytes.slice().buffer);
        const types = Object.fromEntries((await engine.exec('select table_name, geometry_type_name from gpkg_geometry_columns'))[0].values);
        assert.deepEqual([types.ytor, types.brunnar, types.blandat, types.ledningar], ['MULTIPOLYGON', 'POINT', 'GEOMETRY', 'LINESTRING']);
        assert.deepEqual((await engine.exec('select fid from ytor order by fid'))[0].values.map((v) => Number(v[0])), [3, 7, 8]);
        assert.equal(Number((await engine.exec('select count(*) from brunnar'))[0].values[0][0]), 0, 'empty, not gone');
      } finally { engine.terminate(); }
      const was = await now(id); await geoEdit.adopt(id, out.bytes, { app: 'qgis', saves: 1, out }); const back = await now(id);
      const key = (r) => [r.lager, r.fil, r.objektid, r.geometrityp, r.egenskaper].join('|');
      assert.deepEqual(back.rows.map(key).sort(), was.rows.map(key).sort(), 'read back the same');
      for (const r of was.rows) {
        const flat = (x) => geom(x).coordinates.flat(9); const a = flat(r); const b = flat(back.row(r.lager, r.objektid));
        assert.ok(a.length === b.length && a.every((v, i) => near(v, b[i], v > 5 && v < 25 && r.lager === 'ledningar' ? 0.01 : 1e-6)), 'the place of ' + key(r));
      }

      // Undone in steps: the file read in, the removal, the values, the line, the point, the new area; then the original goes again.
      for (let i = 0; i < 6; i++) { assert.ok(recipes.canUndo(id), 'step ' + (i + 1)); await recipes.undo(id); if (i === 1) assert.ok((await now(id)).row('brunnar', 1), 'the well is back'); }
      assert.ok(!recipes.canUndo(id), 'no more steps'); assert.equal(JSON.stringify((await now(id)).rows), before, 'as it was read');
      assert.equal((await geoEdit.outgoing(id)).sent, 'original', 'its own file again');
      return 'ok';
    } finally { await datasets.remove(id).catch(() => {}); }
  }, 120000);

  test('layer rows: a layer that is empty in its file is listed with its fields, takes its first feature, and is there in a new file (P-1296)', async (assert) => {
    await D.ensure(['bearbeta', 'recipes', 'export']);
    const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, features: [
      { table: 'brunnar', geometryType: 'POINT', columns: [{ name: 'djup', type: 'number' }], rows: [{ fid: 1, geometry: pt(16.505, 59.375), values: [4.5] }] },
      { table: 'staket', geometryType: 'LINESTRING', columns: [{ name: 'material' }, { name: 'hojd', type: 'number' }], rows: [] },
      { table: 'dammar', geometryType: 'POLYGON', columns: [{ name: 'namn' }], rows: [] },
    ] });
    const ds = await D.require('data/plan-delivery').importLayers(new File([bytes], 'tomt.gpkg', { type: 'application/geopackage+sqlite3' }), {}, 'Tomma lager'); const id = ds.id;
    try {
      const lr = D.require('data/layer-rows'); const geoEdit = D.require('data/geo-edit'); let n = await now(id);
      assert.deepEqual([lr.kindOf(n.layer('staket')), lr.kindOf(n.layer('dammar'))], ['line', 'polygon'], 'the empty layers can be drawn in');
      const fields = lr.fieldsOf(n.layer('staket')); assert.deepEqual(fields, [{ name: 'material', type: 'text' }, { name: 'hojd', type: 'number' }]);
      const rowid = await lr.addFeature(id, n.layer('staket'), { type: 'LineString', coordinates: [[16.5, 59.37], [16.51, 59.37]] });
      await lr.setValues(id, rowid, { material: 'trä', hojd: '1.2' }, fields);
      n = await now(id); assert.deepEqual([n.of('staket').length, JSON.parse(n.of('staket')[0].egenskaper)], [1, { material: 'trä', hojd: 1.2 }]);
      const out = await geoEdit.outgoing(id); const engine = new (D.require('engines/sqlite').SqliteEngine)(); await engine.start();
      try {
        await engine.open(out.bytes.slice().buffer);
        const types = Object.fromEntries((await engine.exec('select table_name, geometry_type_name from gpkg_geometry_columns'))[0].values);
        assert.deepEqual([types.staket, types.dammar], ['LINESTRING', 'POLYGON']);
        const columns = async (table) => (await engine.exec(`select name from pragma_table_info('${table}')`))[0].values.map((v) => String(v[0]));
        assert.ok((await columns('dammar')).includes('namn'), 'the column of the layer still empty'); assert.ok((await columns('staket')).includes('hojd'), 'and of the other');
        assert.equal(Number((await engine.exec('select count(*) from dammar'))[0].values[0][0]), 0, 'still empty');
      } finally { engine.terminate(); }
      return 'ok';
    } finally { await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('layer rows: in Rita an empty layer says how its first feature is drawn, not to click on one (P-1328)', async (assert) => {
    await tier.set(3); await D.ensure(['bearbeta', 'recipes', 'export']);
    const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, features: [
      { table: 'brunnar', geometryType: 'POINT', columns: [{ name: 'djup', type: 'number' }], rows: [{ fid: 1, geometry: pt(16.505, 59.375), values: [4.5] }] },
      { table: 'staket', geometryType: 'LINESTRING', columns: [{ name: 'material' }], rows: [] }] });
    const ds = await D.require('data/plan-delivery').importLayers(new File([bytes], 'staket.gpkg', { type: 'application/geopackage+sqlite3' }), {}, 'Tomt lager');
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const hint = () => (q('.dm-center [data-map-hint]') || {}).textContent || ''; const click = t('layer.draw.hint');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset listed');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita'); await waitFor(() => q('.dm-right [data-layers-into]') && hint().includes(click), 30000, 'the layer with a feature');
      const el = q('.dm-right [data-layers-into]'); el.value = el.options.find((o) => o.label.startsWith('staket')).value; el.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => hint().includes(t('layer.draw.empty', { tool: t('viewbar.drawLine') })), 5000, 'how to begin'); assert.ok(!hint().includes(click), hint());
      return 'ok';
    } finally { await datasets.remove(ds.id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 90000);

  test('layer rows: a line begun at once after another was drawn is kept when the map is drawn again, and the one before it shows', async (assert) => {
    await tier.set(3); await D.ensure(['bearbeta', 'recipes']);
    const ds = await importOne('Lager med två streck'); const id = ds.id; const tools = D.require('ui/bearbeta/layer-draw'); const lock = D.require('ui/bearbeta/draw-lock'); const make = tools.create; /** @type {any} */ let api = null; /** @type {any} */ let editor = null;
    tools.create = (/** @type {any[]} */ ...a) => { const e = make(...a); if (a[1].store) { editor = e; api = a[1]; } return e; };
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
      const map = () => { const el = q('.dm-center .dm-layers-view'); const m = el && el._dmMap; return m && m.getSize() && m.getView().getCenter() && el.hasAttribute('data-layers-drawn') ? m : null; };
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the dataset listed');
      shell.store.set({ selectedId: id }); shell.activate('rita'); await waitFor(() => map() && q('.dm-right [data-layers-into]') && editor, 30000, 'open for drawing');
      const el = q('.dm-right [data-layers-into]'); el.value = el.options.find((/** @type {any} */ o) => o.label.startsWith('ledningar')).value; el.dispatchEvent(new Event('change', { bubbles: true }));
      const tool = () => q('dm-view-bar').actions.drawLine; await waitFor(tool, 5000, 'Rita linje'); await wait(500);
      const c = map().getView().getCenter(); const by = 40 * map().getView().getResolution(); const put = (/** @type {number[]} */ at) => lock.append(map(), editor.drawing.draw, at); const corners = () => (editor.drawing ? lock.fixed(editor.drawing.sketch) : []);
      const lines = async () => (await now(id)).of('ledningar').length; const count = await lines();
      /** Whether a line that starts at a point is drawn on the map, the half-drawn one aside. */
      const drawn = (/** @type {number[]} */ at) => map().getAllLayers().some((/** @type {any} */ l) => l.getSource() && l.getSource().getFeatures && l.getSource().getFeatures().some((/** @type {any} */ f) => { const p = f.getGeometry() && f.getGeometry().getFirstCoordinate(); return p && Math.abs(p[0] - at[0]) < by / 20 && Math.abs(p[1] - at[1]) < by / 20; }));
      tool()(); await waitFor(() => editor.drawing, 5000, 'drawing'); put(c); put([c[0] + by, c[1]]);
      const first = editor.drawing; q('[data-layer-draw-finish]').click(); while (editor.drawing === first) await wait(0);
      // The next at once, before the first is saved and the map drawn with it.
      const next = [c[0], c[1] + by]; tool()(); await waitFor(() => editor.drawing, 5000, 'drawing the next'); put(next); put([c[0] + by, c[1] + by]); const under = map(); assert.equal(corners().length, 2);
      await waitFor(async () => (await lines()) === count + 1, 15000, 'the first saved'); void api.changed(); await wait(1500);
      assert.equal(corners().length, 2, 'the corners given stay'); assert.ok(map() === under, 'on the same map'); assert.ok(drawn(c), 'the first line shows meanwhile');
      // Another background map is the person's own choice: it comes at once, and the corners with it.
      const base = q('[data-layers-basemap]'); base.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => map() && map() !== under && editor.drawing, 15000, 'drawn again'); assert.equal(corners().length, 2, 'the corners on the new map'); assert.ok(drawn(c), 'and the first line');
      q('[data-layer-draw-finish]').click(); await waitFor(async () => (await lines()) === count + 2, 15000, 'both saved');
      await waitFor(() => { const l = map() && map().getAllLayers().find((/** @type {any} */ x) => x.get('dmPick') && x.getSource().getFeatures().some((/** @type {any} */ f) => f.get('row') && f.get('row').lager === 'ledningar')); return l && l.getSource().getFeatures().length === count + 2 && drawn(c) && drawn(next); }, 15000, 'both on the map');
      // Given up instead: the map that waited is drawn.
      tool()(); await waitFor(() => editor.drawing, 5000, 'drawing a third'); put(c); const last = map(); void api.changed(); await wait(500); assert.ok(map() === last, 'waits'); editor.escape(); await waitFor(() => map() && map() !== last, 15000, 'drawn when it is given up');
      return 'ok';
    } finally { tools.create = make; await datasets.remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 120000);

  test('layer rows: a feature whose id is no whole number gets the next in the file, and the others keep theirs', async (assert) => {
    const ds = await importOne('Idprov');
    try {
      const recipes = D.require('data/recipes'); const n = await now(ds.id);
      await recipes.apply(ds.id, 'add_row', { values: JSON.stringify({ lager: 'ytor', fil: 'omrade.gpkg', objektid: 'ny-9', geometrityp: 'MultiPolygon', geometri: n.of('ytor')[0].geometri, egenskaper: '{}' }) });
      const out = await D.require('data/geo-edit').outgoing(ds.id); await D.require('data/geo-edit').adopt(ds.id, out.bytes, { app: 'qgis', saves: 1, out });
      assert.deepEqual((await now(ds.id)).of('ytor').map((r) => String(r.objektid)).sort(), ['3', '7', '8']);
      return 'ok';
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 60000);

  test('layer rows: in Rita the layer is chosen and drawn in, a feature moved, given a value and removed, and undone', async (assert) => {
    await tier.set(3);
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    const ds = await importOne('Lager att rita'); const id = ds.id;
    // The drawing tools, as the views make them.
    const tools = D.require('ui/bearbeta/layer-draw'); const make = tools.create; const editors = /** @type {any[]} */ ([]); tools.create = (...a) => { const e = make(...a); editors.push(e); apis.set(e, a[1]); return e; }; const apis = new Map();
    /** The one that holds a shape being changed. */
    const held = () => editors.find((e) => e.copy);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await D.ensure(['bearbeta']);
      const { waitFor } = D.require('tests/pointer').hands(root, assert); const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (el) => (el.querySelector('button') || el).click();
      const map = () => { const el = q('.dm-center .dm-layers-view'); const m = el && el._dmMap; return m && m.getSize() && m.getView().getCenter() && el.hasAttribute('data-layers-drawn') ? m : null; };
      const layerOf = (name) => map() && map().getAllLayers().find((l) => l.get('dmPick') && l.getSource().getFeatures().some((f) => f.get('row') && f.get('row').lager === name));
      const choose = (name, oid) => { const l = layerOf(name); l.get('dmPick')(l.getSource().getFeatures().find((f) => String(f.get('row').objektid) === oid), {}, l); };
      const tool = (x) => { const b = q('dm-view-bar'); return !!(b && b.actions && b.actions[x]); }; const pickOf = () => q('.dm-right [data-layers-into]');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset listed');
      shell.store.set({ selectedId: id }); shell.activate('bearbeta'); await waitFor(map, 30000, 'the map in Bearbeta');
      assert.ok(!pickOf() && !tool('drawArea'), 'only shown in Bearbeta'); press(await waitFor(() => q('.dm-view-head [data-layer-draw-mode]'), 5000, 'the button Rita'));
      assert.equal(shell.store.get().mode, 'rita'); await waitFor(() => map() && pickOf() && ['drawArea', 'drawLine', 'drawPoint'].some(tool), 30000, 'open for drawing in the first layer with one kind');
      const into = async (name, has) => { const el = pickOf(); el.value = el.options.find((o) => o.label.startsWith(name)).value; el.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => (has ? tool(has) : !tool('drawArea') && !tool('drawLine') && !tool('drawPoint')), 5000, name); };
      const hint = () => (q('.dm-center [data-map-hint]') || {}).textContent || '';

      // The mixed layer has nothing to draw with, and says so; its features can still be changed.
      await into('blandat', ''); assert.ok(hint().includes(t('layers.draw.mixed')), hint()); choose('blandat', '1');
      await waitFor(() => q('.dm-right [data-layer-shape-edit="move"]'), 5000, 'move'); assert.ok(!q('.dm-right [data-layer-shape-edit="vertices"]'), 'a point has no corners');

      // A line in the layer of lines, half drawn in another mode and back.
      await into('ledningar', 'drawLine'); await D.require('tests/ol-helpers').tool(root, 'drawLine'); const drawing = () => q('.dm-center [data-layer-drawing="line"]'); await waitFor(drawing, 5000, 'drawing');
      const m = map(); const c = m.getView().getCenter(); const at = m.getInteractions().getArray().find((x) => typeof x.appendCoordinates === 'function'); const lock = D.require('ui/bearbeta/draw-lock');
      lock.append(m, at, c); lock.append(m, at, [c[0] + 100, c[1]]); shell.activate('hantera'); shell.activate('rita');
      await waitFor(() => map() && map() !== m && drawing(), 30000, 'still drawing'); assert.ok(pickOf().value.endsWith('ledningar'), 'in the same layer');
      const view = map().getView().getResolution(); press(await waitFor(() => q('[data-layer-draw-finish]'), 5000, 'Avsluta formen'));
      await waitFor(async () => (await now(id)).of('ledningar').length === 2, 15000, 'the new line'); const line = (await now(id)).row('ledningar', 6); assert.ok(line && geom(line).coordinates.length === 2, 'with the next id');
      await waitFor(() => q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-value="dim"]`), 15000, 'chosen, with the layer\'s fields'); assert.ok(near(map().getView().getResolution(), view, view * 0.001), 'the map stays where it was');

      // Its value, as a number.
      q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-value="dim"]`).value = '160'; press(q('.dm-right [data-layer-values-save]'));
      await waitFor(async () => JSON.parse((await now(id)).row('ledningar', 6).egenskaper).dim === 160, 15000, 'the value');
      // Moved: the copy put elsewhere, and kept.
      press(await waitFor(() => q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-shape-edit="move"]`), 15000, 'Flytta')); await waitFor(() => q('.dm-center [data-layer-edit-shape="move"]'), 5000, 'moving');
      // Read first: the map may be drawn again meanwhile, and the copy is then another.
      const was = geom((await now(id)).row('ledningar', 6)).coordinates;
      const copy = map().getAllLayers().filter((l) => !l.get('dmPick') && l.getSource() && l.getSource().getFeatures && l.getSource().getFeatures().length === 1).sort((a, b) => b.getZIndex() - a.getZIndex())[0];
      copy.getSource().getFeatures()[0].getGeometry().translate(50, 0); press(q('.dm-right [data-layer-shape-save]'));
      await waitFor(async () => geom((await now(id)).row('ledningar', 6)).coordinates[0][0] > was[0][0], 15000, 'moved');
      // Dragged on the map, whose Translate says so, and the map drawn again as a value is saved: the shape stays where it was dragged to (P-1583).
      // First the map drawn with the move just kept: a drag begun on the map before it would go on in one that is taken away.
      const kept = (await now(id)).row('ledningar', 6).geometri; const shown = () => { const l = layerOf('ledningar'); return !!l && l.getSource().getFeatures().some((f) => String(f.get('row').objektid) === '6' && f.get('row').geometri === kept); };
      await waitFor(shown, 15000, 'the map drawn with the move');
      press(await waitFor(() => q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-shape-edit="move"]`), 15000, 'Flytta again')); await waitFor(() => q('.dm-center [data-layer-edit-shape="move"]') && held(), 5000, 'moving again');
      // The row read first: the map may be drawn again meanwhile, and what is being moved is then another copy.
      const stored = JSON.stringify(geom((await now(id)).row('ledningar', 6))); map().renderSync();
      const at0 = held().copy; const from = at0.feature.getGeometry().getFirstCoordinate().slice(); const mid = at0.feature.getGeometry().getCoordinateAt(0.5); const by = 30 * map().getView().getResolution();
      const { pointer } = D.require('tests/ol-helpers'); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); const view2 = { handle: { get map() { return map(); }, toMap: (/** @type {any} */ x) => x } };
      pointer(view2, 'pointermove', mid, { buttons: 0 }); await wait(20); pointer(view2, 'pointerdown', mid); const under = map(); const first = held().copy;
      // The map asked to be drawn again in the middle of the drag, as it is when the change before it is told of late: not until the pointer is let go.
      const again0 = apis.get(held()).changed(); for (let i = 1; i <= 4; i++) { pointer(view2, 'pointermove', [mid[0] + (by * i) / 4, mid[1] + (by * i) / 4]); await wait(150); assert.ok(map() === under, 'the map stays under the pointer'); }
      pointer(view2, 'pointerup', [mid[0] + by, mid[1] + by]); await again0; await waitFor(() => map() && map() !== under && held(), 15000, 'drawn again after the drag'); const to = first.feature.getGeometry().getFirstCoordinate().slice();
      assert.ok(first.changed && near(to[0], from[0] + by, by / 5) && near(to[1], from[1] + by, by / 5), 'dragged: ' + JSON.stringify([from, to, by])); assert.equal(held().half().lost, t('viewbar.moveShape'));
      q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-value="dim"]`).value = '170'; press(q('.dm-right [data-layer-values-save]')); await waitFor(async () => JSON.parse((await now(id)).row('ledningar', 6).egenskaper).dim === 170, 15000, 'the other value');
      await waitFor(() => map() && held() && held().copy !== first, 15000, 'the map drawn again, the shape still being moved'); const again = held().copy.feature.getGeometry().getFirstCoordinate();
      assert.ok(near(again[0], to[0], 0.01) && near(again[1], to[1], 0.01), 'where it was dragged to: ' + JSON.stringify([to, again])); assert.equal(held().half().lost, t('viewbar.moveShape'), 'still named as not kept'); assert.equal(JSON.stringify(geom((await now(id)).row('ledningar', 6))), stored, 'the row is as it was');
      press(await waitFor(() => q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-shape-save]`), 5000, 'save the shape')); await waitFor(async () => JSON.stringify(geom((await now(id)).row('ledningar', 6))) !== stored, 15000, 'kept');
      const drawnAt = () => { const l = layerOf('ledningar'); const f = l && l.getSource().getFeatures().find((x) => String(x.get('row').objektid) === '6'); return f ? f.getGeometry().getFirstCoordinate() : [NaN, NaN]; }; await waitFor(() => near(drawnAt()[0], to[0], 0.05) && near(drawnAt()[1], to[1], 0.05), 15000, 'the row drawn where it was dragged to');
      // Removed after a question, and back with the bar's Ångra.
      press(await waitFor(() => q(`.dm-right [data-layer-feature="${line._rowid}"] [data-layer-delete]`), 15000, 'Ta bort'));
      const yes = await waitFor(() => Array.from(document.querySelectorAll('dialog dm-button, .dm-dialog dm-button')).find((b) => b.getAttribute('label') === t('common.delete')), 5000, 'the question'); press(yes);
      await waitFor(async () => !(await now(id)).row('ledningar', 6), 15000, 'removed'); await waitFor(() => map() && layerOf('ledningar') && layerOf('ledningar').getSource().getFeatures().length === 1, 15000, 'on the map too');
      await D.require('tests/ol-helpers').tool(root, 'undo'); await waitFor(async () => (await now(id)).row('ledningar', 6), 15000, 'back');
      return 'ok';
    } finally {
      tools.create = make;
      await datasets.remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search);
    }
  }, 240000);
})();
