// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the layers of Platsmodell ur kartan (P-27; data/site-drape, data/site-parts and ui/datasets/site-parts-form): polygons
 * laid on a terrain without overlapping and a line as a band; datasets of the workspace in SWEREF 99 TM as steps the
 * write tools take, water told from land cover, the buildings nearest first, a crossing outline left out, the source named without its
 * address; the form's choice; and, with Python (?python=1), the IFC the steps give. Nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, e) => Math.abs(a - b) <= e;
  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 20)); } };
  const areaOf = (a) => a.triangles.reduce((s, t) => { const [x, y, z] = t.map((i) => a.points[i]); return s + ((y[0] - x[0]) * (z[1] - x[1]) - (y[1] - x[1]) * (z[0] - x[0])) / 2; }, 0);
  const box = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];

  /** An area of 80 by 60 m near Lund in whole metres of SWEREF 99 TM, its plan and its heights. */
  function site() {
    const geo = D.require('data/geo'); const sm = D.require('data/site-model');
    const [e, n] = geo.wgs84ToSweref(13.19, 55.70).map(Math.round);
    const p = sm.planOf(box(0, 0, 80, 60).map((c) => geo.swerefToWgs84(e + c[0], n + c[1], 3006)), 1);
    const nx = 100; const ny = 90; const z = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = 50.4 + 0.02 * i + 0.01 * (ny - j);
    const text = (type, pts) => (type === 'POLYGON' ? 'POLYGON ((' : type + ' (') + (type === 'POLYGON' ? pts.concat([pts[0]]) : pts).map((c) => `${e + c[0]} ${n + c[1]}`).join(', ') + (type === 'POLYGON' ? '))' : ')');
    return { p, text, grid: { z, nx, ny, x0: e - 10, y1: n + 75, cell: 1 } };
  }
  /** The datasets of the layers about the area. */
  async function sets(text) {
    const datasets = D.require('data/datasets');
    const source = { kind: 'api', publisher: 'Kommunen', connectorName: 'Geodata', endpointName: 'Lager', license: 'CC0 1.0', url: 'https://example.invalid/wfs?key=HEMLIG', fetchedAt: '2026-12-20T10:00:00.000Z' };
    const make = async (name, columns, rows) => (await datasets.create({ name, columns: ['geometry'].concat(columns).map((c) => ({ name: c, type: 'text' })), rows, source, importOptions: { crs: 'EPSG:3006' } })).id;
    return {
      buildings: await make('Provbyggnader', ['namn', 'hojd'], [[text('POLYGON', box(10, 10, 10, 8)), 'Ladan', '7,5'], [text('POLYGON', box(40, 30, 12, 8)), 'Ladan', null],
        [text('POLYGON', box(400, 30, 12, 8)), 'Långt bort', null], [text('POLYGON', [[60, 10], [70, 20], [70, 10], [60, 20]]), 'Korsad', null]]),
      boundaries: await make('Fastigheter prov', ['fastighetsbeteckning'], [[text('POLYGON', box(-20, -20, 60, 60)), 'Lund Provet 1:1']]),
      roads: await make('NVDB prov', ['bredd'], [[text('LINESTRING', [[-10, 25], [100, 25]]), '5'], [text('LINESTRING', [[30, -10], [30, 80]]), null]]),
      landcover: await make('Marktäcke prov', ['objekttyp'], [[text('POLYGON', box(-10, -10, 60, 90)), 'Skog'], [text('POLYGON', box(50, -10, 60, 60)), 'Öppen mark'], [text('POLYGON', box(55, 45, 10, 10)), 'Sjö']]),
      trees: await make('Träd prov', ['hojd'], [[text('POINT', [[5, 5]]), '12'], [text('POINT', [[6, 5]]), null]]),
    };
  }
  /** The steps of the layers over the site. */
  async function build(ids, input = {}) {
    const sm = D.require('data/site-model'); const s = input.site;
    const first = sm.stepsOf(s.grid, s.p, { terrain: 'Terräng' }).steps;
    const layers = Object.keys(ids).map((kind) => ({ kind, id: ids[kind] })).concat(ids.landcover ? [{ kind: 'water', id: ids.landcover }] : []);
    const got = await D.require('data/site-parts').stepsOf(Object.assign({ layers, terrain: first[1].args, area: s.p.ring, fromTM: sm.fromTMOf(s.p), refs: 1, terrainSource: { name: 'Markhöjdmodell', description: 'Källa: Lantmäteriet.' } }, input.more));
    return { steps: first.concat(got.steps), layers: got.layers };
  }
  const removeAll = async (ids) => { for (const id of Object.values(ids)) { try { await D.require('data/datasets').remove(id); } catch (_e) { /* gone */ } } };

  test('site drape: polygons follow the ground, holes stay open, what overlaps is laid once, and nothing lies outside the terrain', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const drape = D.require('data/site-drape');
    const rows = Array.from({ length: 11 }, (_r, i) => Array.from({ length: 11 }, (_c, j) => 10 + 0.1 * j + 0.2 * i));
    const ground = drape.surfaceOf({ grid: { origin: [0, 0], step: 1, rows } });
    const most = { points: 1e5, triangles: 2e5 };
    assert.ok(near(ground.heightAt(2.5, 3.5), 10.95, 1e-9) && ground.heightAt(11, 3) === null, 'the height at a point');
    const holed = drape.drape(ground, [[box(1, 1, 6, 6), box(3, 3, 2, 2)]], 0.05, most);
    assert.ok(near(areaOf(holed), 32, 0.01), 'the hole stays open: ' + areaOf(holed));
    assert.ok(holed.points.every((q) => near(q[2], 10.05 + 0.1 * q[0] + 0.2 * q[1], 0.002)), 'on the ground, lifted');
    assert.ok(near(areaOf(drape.drape(ground, [[box(1, 1, 4, 4)], [box(3, 3, 4, 4)]], 0, most)), 28, 0.01), 'the shared part once');
    assert.ok(near(areaOf(drape.drape(ground, [[box(5, 5, 50, 50)]], 0, most)), 25, 0.01), 'cut at the edge of the terrain');
    assert.equal(drape.drape(ground, [[box(50, 50, 5, 5)]], 0, most), null, 'outside');
    await assert.throws(() => drape.drape(ground, [[box(0, 0, 10, 10)]], 0, { points: 20, triangles: 20 }), /too many/);
    assert.ok(near(areaOf(drape.drape(ground, drape.strip([[1, 5], [5, 5], [5, 9]], 1), 0, most)), 8, 0.02), 'a band with a bend, its corner once');
    return 'ok';
  });

  test('site parts: datasets of the workspace become steps the write tools take, with their sources and without an address', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const ids = await sets(s.text);
    try {
      const { steps, layers } = await build(ids, { site: s });
      assert.deepEqual(layers.map((l) => [l.kind, l.count, l.left]), [['buildings', 2, 1], ['boundaries', 1, 0], ['roads', 2, 0], ['water', 1, 0], ['landcover', 2, 0], ['trees', 2, 0]]);
      const wt = D.require('ai/write-tools'); const cs = wt.create('x');
      for (const st of steps) { const r = wt.call(cs, st.tool, st.args); assert.ok(r.ok, st.tool + ': ' + JSON.stringify(r).slice(0, 200)); }
      const each = (tool) => D.require('ai/many-steps').each(steps.map((x) => Object.assign({ tool: x.tool }, x.args))).filter((x) => x.tool === tool);
      assert.deepEqual(steps.filter((x) => x.tool === 'create_elements').map((x) => [x.args.operation, x.args.items.length]), [['create_geographic_element', 2], ['create_property_line', 1], ['create_existing_building', 2]], 'many in a step');
      const houses = each('create_existing_building');
      assert.deepEqual(houses.map((x) => x.height).sort(), [6, 7.5], 'the source\'s height, else the one given');
      assert.equal(new Set(houses.map((x) => x.name)).size, 2, 'two names');
      const laid = each('create_geographic_element'); const surfaces = laid.filter((x) => x.points);
      const by = (name) => areaOf(surfaces.find((x) => x.name === name));
      assert.ok(near(by('Skog'), 50 * 59, 60) && near(by(D.t('sitemodel.layer.water')), 100, 0.5), 'the wood and the lake: ' + surfaces.map((x) => x.name + ' ' + areaOf(x).toFixed(1)).join(', '));
      assert.deepEqual(laid.map((x) => x.object_type), ['LANDCOVER', 'LANDCOVER', 'WATER', 'ROAD', 'VEGETATION', 'VEGETATION']);
      assert.deepEqual(laid.slice(-2).map((x) => [x.tree.height, x.tree.crown]), [[12, 4.8], [10, 4]], 'a tree by its height, its crown after it when the source has none');
      const documents = steps.filter((x) => x.tool === 'set_document').map((x) => x.args);
      assert.ok(documents.length === 6 && documents[0].ids[0] === 'new-1', 'the terrain and each dataset');
      assert.ok(documents.slice(1).every((x) => /Kommunen/.test(x.description) && /CC0 1\.0/.test(x.description) && /2026-12-20/.test(x.description)), documents[1].description);
      assert.ok(!/HEMLIG|example\.invalid/.test(JSON.stringify(steps)), 'no address, which may hold a key');
      const kept = await build({ buildings: ids.buildings }, { site: s, more: { names: ['ladan'] } });
      assert.ok(D.require('ai/many-steps').each(kept.steps.map((x) => Object.assign({ tool: x.tool }, x.args))).filter((x) => x.tool === 'create_existing_building').every((x) => x.name.toLowerCase() !== 'ladan'), 'a name the model has is not used again');
      // Without the layer Water, the lake stays in the land cover.
      const parts = D.require('data/site-parts');
      const data = await parts.read(ids.landcover, D.require('data/site-model').fromTMOf(s.p), s.p.ring);
      assert.deepEqual([parts.rowsOf(data, 'landcover').length, parts.rowsOf(data, 'landcover', true).length, parts.rowsOf(data, 'water').length], [3, 2, 1]);
      assert.deepEqual(parts.buildingNames("#1=IFCBUILDING('0a',#2,'H\\X2\\00E5\\X0\\llet',$);\n#3=IFCBUILDING('0b',$,'It''s',$);"), ['Hållet', "It's"]);
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  test('Platsmodell ur kartan: the layers\' datasets are chosen in the form, those named as the layer first', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const ids = await sets(s.text);
    const datasets = D.require('data/datasets');
    const list = await Promise.all(Object.values(ids).map((id) => datasets.get(id)));
    const holder = document.createElement('div'); document.body.appendChild(holder);
    try {
      let changes = 0;
      const form = D.require('ui/datasets/site-parts-form').create({ datasets: () => list, onChange: () => { changes++; } });
      holder.appendChild(form.el); form.refresh();
      const at = (kind) => /** @type {any} */ (form.el.querySelector(`[data-site-parts-layer="${kind}"]`));
      await waitFor(() => at('trees'), 10000, 'the layers');
      assert.equal(form.layers().length, 0, 'none until chosen');
      assert.ok(!form.el.querySelector('[data-site-parts-height]'), 'no height before the buildings are chosen');
      const select = at('buildings').matches('select') ? at('buildings') : at('buildings').querySelector('select');
      assert.equal(select.options[1].value, ids.buildings, 'the one named so first');
      select.value = ids.buildings; select.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => form.layers().length === 1, 2000, 'the choice');
      assert.ok(changes > 0 && form.el.querySelector('[data-site-parts-height]'), 'the height asked');
      const none = D.require('ui/datasets/site-parts-form').create({ datasets: () => [] });
      none.refresh();
      await waitFor(() => none.el.querySelector('[data-site-parts-none]'), 2000, 'where the layers are fetched');
    } finally { holder.remove(); await removeAll(ids); }
    return 'ok';
  }, 60000);

  test('site parts with Python: the steps give existing buildings, a boundary, and roads, water, land cover and trees as IfcGeographicElement', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const ids = await sets(s.text); const wt = D.require('ai/write-tools');
    const res = await D.require('data/ifc-new').create({ name: 'Lagerprovet', schema: 'IFC4', project: 'Lagerprovet', site: 'Provet', siteOnly: true });
    try {
      const { steps } = await build(ids, { site: s });
      const cs = wt.create(res.dataset.id);
      for (const st of steps) assert.ok(wt.call(cs, st.tool, st.args).ok, st.tool);
      const out = await D.require('data/ifc-ops').previewChangeset(res.dataset.id, wt.toWheel(cs));
      const text = new TextDecoder().decode(out.bytes);
      for (const what of ['ROAD', 'WATER', 'LANDCOVER', 'VEGETATION']) assert.ok(new RegExp(`=IFCGEOGRAPHICELEMENT\\([^;]*'${what}'[^;]*\\.USERDEFINED\\.`).test(text), what);
      assert.equal((text.match(/=IFCGEOGRAPHICELEMENT\([^;]*\.TERRAIN\./g) || []).length, 1, 'one terrain');
      assert.ok((text.match(/=IFCBUILDING\(/g) || []).length === 2 && /=IFCANNOTATION\([^;]*'PROPERTYLINE'/.test(text), 'the buildings and the boundary');
      assert.equal((text.match(/=IFCRELASSOCIATESDOCUMENT\(/g) || []).length, 6, 'the sources');
      assert.ok(!(Number(out.report.errors) > 0), 'no errors: ' + JSON.stringify(out.report.findings || []).slice(0, 400));
    } finally { await D.require('data/datasets').remove(res.dataset.id); await removeAll(ids); }
    return 'ok';
  }, 300000);
})();
