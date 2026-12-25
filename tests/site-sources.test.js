// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what a site model takes from measured sources (P-635): existing buildings' heights estimated from a point cloud
 * (data/site-heights), with the volumes' descriptions, the point cloud's document and the words in the form; trees from the tops of a
 * raster of tree heights outside the buildings (data/site-trees), at most as many as asked for, one by one where the core has
 * create_geographic_element; a detailed plan's boundaries as lines with its designation and date (data/site-plan-lines); the
 * orthophoto on a model's terrain in its 3D view (ui/bearbeta/terrain-photo); and, with Python (?python=1), the IFC the steps give. Made-up data only; nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, e) => Math.abs(a - b) <= e;
  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 20)); } };
  const box = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
  const SOURCE = { kind: 'api', publisher: 'Myndigheten', connectorName: 'Geodata', license: 'CC0 1.0', url: 'https://example.invalid/?key=HEMLIG', fetchedAt: '2026-12-20T10:00:00.000Z' };

  /** An area of 80 by 60 m near Lund in whole metres of SWEREF 99 TM on level ground at 50 m, its plan, its heights and its steps. */
  function site() {
    const geo = D.require('data/geo'); const sm = D.require('data/site-model');
    const [e, n] = geo.wgs84ToSweref(13.19, 55.70).map(Math.round);
    const p = sm.planOf(box(0, 0, 80, 60).map((c) => geo.swerefToWgs84(e + c[0], n + c[1], 3006)), 1);
    const grid = { z: new Float32Array(100 * 90).fill(50), nx: 100, ny: 90, x0: e - 10, y1: n + 75, cell: 1 };
    const built = sm.stepsOf(grid, p, { terrain: 'Terräng' });
    return { e, n, p, first: built.steps, elevation: built.elevation, fromTM: sm.fromTMOf(p) };
  }
  const ring = (s, pts) => 'POLYGON ((' + pts.concat([pts[0]]).map((c) => `${s.e + c[0]} ${s.n + c[1]}`).join(', ') + '))';
  async function table(name, columns, rows) {
    return D.require('data/datasets').create({ name, columns: ['geometry'].concat(columns).map((c) => ({ name: c, type: 'text' })), rows, source: SOURCE, importOptions: { crs: 'EPSG:3006' } });
  }
  /** The site's steps with the layers after them, and what came of each. */
  async function build(s, layers, more = {}) {
    const got = await D.require('data/site-parts').stepsOf(Object.assign({ layers, terrain: s.first[1].args, area: s.p.ring, fromTM: s.fromTM, z0: s.elevation, before: 2, refs: 1 }, more));
    return { steps: s.first.concat(got.steps), layers: got.layers };
  }
  /** Every step taken by the write tools. */
  function take(assert, steps, id = 'x') {
    const wt = D.require('ai/write-tools'); const cs = wt.create(id);
    for (const st of steps) { const r = wt.call(cs, st.tool, st.args); assert.ok(r.ok, st.tool + ': ' + JSON.stringify(r).slice(0, 300)); }
    return cs;
  }
  /** The arguments of each step of a tool, and of each element of it that create_elements makes in one step. */
  const argsOf = (steps, tool) => steps.flatMap((x) => (x.tool === tool ? [x.args] : x.tool === 'create_elements' && x.args.operation === tool ? x.args.items.map((item) => Object.assign({}, x.args.common, item)) : []));
  /** The form of the layers in the page, as the app shows it: a dm-select has its list only there. */
  const formOf = (list) => { const form = D.require('ui/datasets/site-parts-form').create({ datasets: () => list }); form.el.setAttribute('data-site-sources-test', ''); document.body.appendChild(form.el); return form; };
  const removeAll = async (ids) => { for (const el of document.querySelectorAll('[data-site-sources-test]')) el.remove(); for (const id of ids) { try { await D.require('data/datasets').remove(id); } catch (_e) { /* gone */ } } };

  /** A point cloud dataset as io/importers/las makes one: [e, n, z, class] in SWEREF 99 TM. */
  async function cloud(name, points) {
    const mesh = D.require('data/mesh-model');
    const o = [Math.round(points[0][0]), Math.round(points[0][1]), 0];
    const groups = Array.from(new Set(points.map((p) => p[3]))).map((code) => {
      const own = points.filter((p) => p[3] === code); const positions = new Float32Array(own.length * 3); const colors = new Uint8Array(own.length * 4).fill(200);
      own.forEach((p, i) => positions.set([p[0] - o[0], p[2], -(p[1] - o[1])], i * 3));
      const axis = (k) => own.map((_p, i) => positions[i * 3 + k]);
      return { id: code + 1, guid: String(code), cls: 'Klass ' + code, positions, colors, min: [0, 1, 2].map((k) => Math.min(...axis(k))), max: [0, 1, 2].map((k) => Math.max(...axis(k))) };
    });
    return mesh.create({ name, format: 'laz', schema: 'LAZ (LAS 1.4)', fileName: name + '.laz', glb: mesh.pointsGlb(groups), origin: o, parts: [], rows: groups.map((g) => mesh.row({ id: g.id, guid: g.guid, typ: g.cls })), properties: [], up: 'z',
      facts: { points: points.length, pointsTotal: points.length, crs: 'EPSG:3006', made: '2024-05-14' }, importOptions: { crs: 'EPSG:3006' }, source: { kind: 'file', fileName: name + '.laz' } });
  }
  /** Three footprints and a point cloud: a roof between 55 and 57 m under a tree and a bird, a lot whose house is gone, one with no points. */
  async function houses(s) {
    const pts = [];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) pts.push([s.e + 10.5 + i, s.n + 10.5 + j, 55 + (i % 5) * 0.5, 1]);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) pts.push([s.e + 40.5 + i, s.n + 10.5 + j, 50.1, 2]);
    pts.push([s.e + 15, s.n + 14, 66, 1], [s.e + 15.2, s.n + 14, 140, 7], [s.e + 42, s.n + 12, 57, 1]);
    const buildings = await table('Provbyggnader', ['namn', 'hojd'], [[ring(s, box(10, 10, 10, 8)), 'Ladan', null], [ring(s, box(40, 10, 6, 6)), 'Rivet', null], [ring(s, box(60, 10, 6, 6)), 'Nytt', null], [ring(s, box(25, 30, 6, 6)), 'Mätt', '4,5']]);
    return { buildings, laser: await cloud('Laserprov', pts) };
  }

  test('site heights: a roof is the 70th percentile of its points, trees and noise do not lift it, and a footprint without a roof says why', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const sh = D.require('data/site-heights');
    const pts = []; const codes = []; const add = (x, y, z, c = 1) => { pts.push(x, y, z); codes.push(c); };
    for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) add(i + 0.5, j + 0.5, 15 + (i % 5) * 0.5);
    add(5, 5, 40); add(5.1, 5.1, 80, 7);
    for (let i = 0; i < 36; i++) add(30.5 + (i % 6), 0.5 + Math.floor(i / 6), 10.1, 2);
    add(32, 2, 18); add(50.5, 0.5, 15);
    const feet = [[box(0, 0, 10, 8)], [box(30, 0, 6, 6)], [box(50, 0, 6, 6)]];
    assert.deepEqual(await sh.roofs(feet, pts, codes, () => 10), [{ top: 16.5, points: 81, why: '' }, { top: null, points: 1, why: 'low' }, { top: null, points: 1, why: 'few' }]);
    // Where the file knows its buildings, a tree over the roof does not count at all.
    for (let i = 0; i < 6; i++) add(0.6 + i, 0.6, 14, 6);
    assert.equal((await sh.roofs(feet, pts, codes, () => 10))[0].top, 14, 'only the points classed as building');
    // A courtyard's points are not the roof's.
    assert.equal((await sh.roofs([[box(0, 0, 10, 8), box(0, 0, 10, 8)]], pts, codes, () => 10))[0].points, 0);
    return 'ok';
  });

  test('site heights: a point cloud gives the existing buildings their heights, and the volumes and the form say what is estimated', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const { buildings, laser } = await houses(s); const ids = [buildings.id, laser.id];
    try {
      assert.ok(D.require('data/site-heights').usable(laser) && !D.require('data/site-heights').usable(buildings), 'the point cloud is offered, a table is not');
      const { steps, layers } = await build(s, [{ kind: 'buildings', id: buildings.id, heights: laser.id }]);
      assert.deepEqual(layers.map((l) => [l.kind, l.count, l.estimated, l.without]), [['buildings', 4, 1, 2]]);
      take(assert, steps);
      const by = Object.fromEntries(argsOf(steps, 'create_existing_building').map((x) => [x.name, x.height]));
      assert.ok(near(by.Ladan, 6.5, 0.01), 'the roof over the ground: ' + by.Ladan);
      assert.deepEqual([by.Rivet, by.Nytt, by['Mätt']], [6, 6, 4.5], 'without a roof the height given; the source\'s own first');
      const items = argsOf(steps, 'set_attributes')[0].items;
      assert.equal(items.length, 3, 'the one the source measured has no note');
      const said = items.map((x) => x.description);
      assert.ok(said.filter((x) => x === D.t('sitemodel.laser.is', { n: 81, source: 'Laserprov', day: '2024-05-14' })).length === 1, said.join(' | '));
      const documents = argsOf(steps, 'set_document');
      assert.ok(documents.length === 2 && documents[1].name === 'Laserprov' && documents[1].ids.length === 1 && /2024-05-14/.test(documents[1].description), JSON.stringify(documents));
      const text = D.require('ui/datasets/site-parts-form').said(layers);
      assert.ok(text.includes(D.t('sitemodel.laser.some', { n: 1, without: 2 })), text);
      // Without the point cloud, all is as before.
      const plain = await build(s, [{ kind: 'buildings', id: buildings.id }]);
      assert.ok(!argsOf(plain.steps, 'set_attributes').length && plain.layers[0].estimated === undefined);
      // The form offers the point cloud once the buildings are chosen.
      const form = formOf([buildings, laser]);
      form.refresh();
      await waitFor(() => form.state.list, 10000, 'the layers');
      assert.ok(!form.el.querySelector('[data-site-parts-laser]'), 'not before');
      const pick = (sel, value) => { const at = /** @type {any} */ (form.el.querySelector(sel)); const select = at.matches('select') ? at : at.querySelector('select'); select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
      pick('[data-site-parts-layer="buildings"]', buildings.id);
      await waitFor(() => form.el.querySelector('[data-site-parts-laser]'), 2000, 'the point clouds');
      pick('[data-site-parts-laser]', laser.id);
      await waitFor(() => (form.layers()[0] || {}).heights === laser.id, 2000, 'the choice');
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  /** A raster of tree heights in decimetres, as Skogsstyrelsen's: three trees, a house's roof and low growth, from the area's corner. */
  async function heights(s) {
    const fx = D.require('tests/fixtures/geotiff');
    const cones = [[20, 40, 18], [60, 45, 10], [30, 48, 9], [45, 13, 9]];
    const at = (x, y) => Math.max(0.4, ...cones.map(([cx, cy, h]) => (Math.hypot(x - cx, y - cy) <= 3 ? h - Math.hypot(x - cx, y - cy) * 1.5 : 0)));
    const file = fx.file({ width: 120, height: 100, bands: 1, bits: 16, format: 'int', geo: { res: 1, east: s.e - 20, north: s.n + 80, epsg: 3006 }, pixel: (x, y) => [Math.round(at(x - 20 + 0.5, 80 - y - 0.5) * 10)] }, 'tradhojd.tif');
    return D.require('data/raster').importFiles([file], {}, 'Trädhöjd prov');
  }

  test('site trees: a tree at each top, none under a higher one\'s crown, none too low or too high', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const st = D.require('data/site-trees');
    const nx = 40; const ny = 30; const z = new Float32Array(nx * ny);
    const put = (i, j, h) => { z[j * nx + i] = h; };
    put(10, 10, 20); put(11, 10, 19); put(12, 11, 18); put(20, 10, 8); put(21, 10, 8); put(30, 20, 2.5); put(35, 5, 70); put(36, 5, 12);
    const got = await st.tops({ z, nx, ny, x0: 100, y1: 200, cell: 1 });
    assert.deepEqual(got.map((x) => [x.x, x.y, x.height]), [[110.5, 189.5, 20], [136.5, 194.5, 12], [120.5, 189.5, 8]], 'the highest first; of two as high the first');
    assert.ok(near(got[0].crown, 6.12, 0.01) && st.crownOf(45) === 12, 'the crown from the height');
    return 'ok';
  });

  test('site trees: a dense point cloud gives trees from its points, buildings, wires and noise make none, and a sparse one says its density (P-707)', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const st = D.require('data/site-trees'); const s = site(); const ids = [];
    try {
      const pts = []; const put = (x, y, z, c) => pts.push([s.e + x, s.n + y, z, c]);
      for (let i = 0; i < 80; i++) for (let j = 0; j < 60; j++) for (const [a, b] of [[0.1, 0.1], [0.6, 0.2], [0.2, 0.6], [0.7, 0.7], [0.4, 0.4]]) {
        const x = i + a; const y = j + b; let top = 0;
        for (const [cx, cy, h] of [[20.4, 40.4, 16], [30.4, 40.4, 9]]) { const d = Math.hypot(x - cx, y - cy); if (d < 2.5) top = Math.max(top, h - d); }
        put(x, y, 50 + top, top ? 1 : 2);
      }
      for (let i = 0; i < 20; i++) put(60 + i / 4, 20, 62, 14);
      put(70, 50, 58, 6); put(20.4, 40.4, 130, 1); put(50, 50, 90, 7);
      const dense = await cloud('Tätt moln', pts); ids.push(dense.id);
      const got = await build(s, [{ kind: 'trees', id: dense.id, most: 500 }]);
      const items = argsOf(got.steps, 'create_elements').flatMap((x) => x.items.map((y) => y.tree));
      assert.deepEqual(items.map((x) => x.height), [16, 9], JSON.stringify(items));
      const at = s.fromTM(s.e + 20.4, s.n + 40.4);
      assert.ok(Math.hypot(items[0].at[0] - at[0], items[0].at[1] - at[1]) < 1, 'where its top is');
      assert.ok(/Tätt moln/.test(argsOf(got.steps, 'create_elements')[0].common.description));
      const thin = await cloud('Glest moln', pts.filter((_p, i) => i % 5 === 0)); ids.push(thin.id);
      let said = '';
      try { await build(s, [{ kind: 'trees', id: thin.id, most: 500 }]); } catch (err) { said = String(/** @type {any} */ (err).message); }
      assert.ok(said.includes('Glest moln') && said.includes(String(st.DENSE)), said);
      const wood = await st.canopy([0, 0, 10, 0.2, 0, 12, 0.4, 0, 14, 0.6, 0, 9], [1, 5, 1, 2], () => 0);
      assert.equal(Math.max(...Array.from(/** @type {any} */ (wood.g).z).filter(Number.isFinite)), 12, 'where vegetation is classed only that counts');
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  test('site trees: a raster of tree heights gives trees outside the buildings, capped and told, each its own element where the core can', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const raster = await heights(s); const buildings = await table('Provbyggnader', ['namn'], [[ring(s, box(40, 10, 10, 6)), 'Huset']]); const ids = [raster.id, buildings.id];
    try {
      const engine = await D.ensure(['raster'], () => D.require('engines/raster'));
      const kept = await D.require('data/dataset-files').read(raster.id, 'tradhojd.tif');
      const r = await engine.values(new Blob([/** @type {any} */ (/** @type {any} */ (kept).bytes)]), [s.e + 18, s.n + 38, s.e + 22, s.n + 42]);
      assert.ok(r && r.width === 4 && r.height === 4 && r.x0 === s.e + 18 && r.y1 === s.n + 42 && r.format === 2 && Math.max(...r.values) > 160, 'the numbers of a window');
      assert.equal(await engine.values(new Blob([/** @type {any} */ (/** @type {any} */ (kept).bytes)]), [0, 0, 5, 5]), null, 'none outside the file');
      const layers = [{ kind: 'buildings', id: buildings.id }, { kind: 'trees', id: raster.id, most: 500 }];
      const got = await build(s, layers);
      const told = got.layers.find((l) => l.kind === 'trees');
      assert.deepEqual([told.count, told.left, told.tops, told.unmasked], [3, 0, true, false], 'the roof is no tree');
      take(assert, got.steps);
      // The buildings on the site are steps of the same tool.
      const described = argsOf(got.steps, 'create_elements').map((x) => x.common).filter((x) => !x.building);
      assert.ok(described.length === 1 && described[0].object_type === 'VEGETATION' && /Trädhöjd prov/.test(described[0].description), JSON.stringify(described));
      const open = await build(s, [{ kind: 'trees', id: raster.id, most: 2 }]);
      assert.deepEqual([open.layers[0].count, open.layers[0].left, open.layers[0].unmasked], [2, 2, true], 'capped, and without the buildings that is said');
      const text = D.require('ui/datasets/site-parts-form').said(open.layers);
      assert.ok(text.includes(D.t('sitemodel.trees.unmasked')) && text.includes(D.t('sitemodel.layer.some', { layer: D.t('sitemodel.layer.trees'), n: 2, left: 2 })), text);
      // One element a tree, in one step, each with its document.
      const each = await build(s, layers);
      const made = argsOf(each.steps, 'create_elements')[0];
      assert.ok(made.operation === 'create_geographic_element' && made.common.object_type === 'VEGETATION' && made.items.length === 3, JSON.stringify(made));
      const first = made.items[0].tree;
      assert.ok(near(first.height, 17.3, 1) && first.at.length === 3 && near(first.at[2], 0, 0.01) && first.crown > 4, JSON.stringify(first));
      const document = argsOf(each.steps, 'set_document').find((x) => x.name === 'Trädhöjd prov');
      assert.deepEqual(document.ids, ['new-2', 'new-3', 'new-4'], 'the refs count each tree');
      assert.equal(argsOf(each.steps, 'create_elements').filter((x) => x.operation === 'create_existing_building' && x.items.length === 1).length, 1, 'the building comes in a batch too');
      const later = argsOf(each.steps, 'set_document').find((x) => x.name === 'Provbyggnader');
      assert.deepEqual(later.ids, ['new-5'], 'and what comes after them');
      // The form offers the raster for the trees alone, with the most to take.
      const form = formOf([raster]);
      form.refresh();
      const at = () => /** @type {any} */ (form.el.querySelector('[data-site-parts-layer="trees"]'));
      await waitFor(at, 10000, 'the trees');
      assert.equal(form.el.querySelectorAll('[data-site-parts-layer]').length, 1);
      const select = at().matches('select') ? at() : at().querySelector('select');
      select.value = raster.id; select.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => form.el.querySelector('[data-site-parts-most]'), 2000, 'the most to take');
      assert.deepEqual(form.layers(), [{ kind: 'trees', id: raster.id, most: 500 }]);
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  /** A plan over the area: its boundary, two uses, prickmark, a provision over the whole of a use, and an area far away. */
  async function planOf(s, facts = {}) {
    const geo = D.require('data/geo'); const plan = D.require('data/plan');
    const area = (x, y, w, d) => { const r = box(x, y, w, d).map((c) => geo.swerefToWgs84(s.e + c[0], s.n + c[1], 3006)); return JSON.stringify({ type: 'Polygon', coordinates: [r.concat([r[0]])] }); };
    const rows = [
      { objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Högsta byggnadsarea är 200 m²', geometri: area(0, 0, 50, 60) },
      { objekttyp: 'egenskap', formulering: 'Marken får inte förses med byggnad', geometri: area(0, 0, 50, 6) },
      { objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 8 meter', geometri: area(5, 10, 20, 20) },
      { objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometri: area(0, 0, 50, 60) },
      { objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', geometri: area(50, 0, 30, 60) },
      { objekttyp: 'anvandning', beteckning: 'S', formulering: 'Skola', geometri: area(900, 0, 30, 60) },
      { objekttyp: 'planomrade', beteckning: 'DP 1', geometri: area(-5, -5, 90, 70) },
    ].map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name])));
    return D.require('data/dataset-files').createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, source: SOURCE, meta: { plan: Object.assign({ slag: 'detaljplan', namn: 'Provplan', beteckning: '1281K-P1', status: 'Laga kraft', datumLagakraft: '2021-03-04' }, facts) } });
  }

  test('site plan lines: the detailed plan\'s boundaries become lines told apart, prickmark a setback, with the plan named and dated', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const plan = await planOf(s); const draft = await planOf(s, { status: 'Samråd', datumLagakraft: '' }); const gone = await planOf(s, { status: 'Upphävd' }); const ids = [plan.id, draft.id, gone.id];
    try {
      const lines = D.require('data/site-plan-lines');
      assert.deepEqual([plan, draft, gone].map((d) => lines.usable(d)), [true, true, false], 'a repealed plan is not offered');
      assert.equal(lines.labelOf(draft), D.t('sitemodel.plan.proposal', { name: 'Provplan' }));
      const { steps, layers } = await build(s, [{ kind: 'plan', id: plan.id }]);
      take(assert, steps);
      assert.deepEqual(layers.map((l) => [l.kind, l.count, l.left]), [['plan', 5, 0]]);
      const made = argsOf(steps, 'create_property_line');
      assert.deepEqual(made.map((x) => [x.name, x.kind, x.outline.length]), [[D.t('sitemodel.plan.plan') + ' DP 1', 'boundary', 4], [D.t('sitemodel.plan.use') + ' B', 'boundary', 4], [D.t('sitemodel.plan.use') + ' GATA', 'boundary', 4], [D.t('sitemodel.plan.prick'), 'setback', 4], [D.t('sitemodel.plan.prop') + ' h₁', 'boundary', 4]], 'the plan first; an area shared by two rows once');
      assert.deepEqual(argsOf(steps, 'set_attributes')[0].items.map((x) => x.object_type), ['PLANBOUNDARY', 'LANDUSEBOUNDARY', 'LANDUSEBOUNDARY', 'PROVISIONBOUNDARY'], 'none is a property boundary; prickmark stays the core\'s setback');
      const document = argsOf(steps, 'set_document').find((x) => x.name === 'Provplan');
      assert.ok(document.identification === '1281K-P1' && document.description.startsWith(D.t('sitemodel.plan.force', { day: '2021-03-04' })) && /Myndigheten/.test(document.description) && document.ids.length === 5, JSON.stringify(document));
      assert.ok(!/HEMLIG|example\.invalid/.test(JSON.stringify(steps)), 'no address');
      const not = await build(s, [{ kind: 'plan', id: draft.id }]);
      assert.ok(argsOf(not.steps, 'set_document')[0].description.startsWith(D.t('sitemodel.plan.notyet', { status: 'Samråd' })), 'a proposal says so');
      const form = formOf([plan, draft, gone]);
      form.refresh();
      const at = () => /** @type {any} */ (form.el.querySelector('[data-site-parts-layer="plan"]'));
      await waitFor(at, 10000, 'the plans');
      const select = at().matches('select') ? at() : at().querySelector('select');
      assert.deepEqual(Array.from(select.options, (o) => o.value), ['', plan.id, draft.id]);
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  /** An IFC4 model with nothing but a terrain, a square of 40 m at 10 m over its zero, at 674000, 6580000 in SWEREF 99 TM. */
  const terrainIfc = () => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('mark.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('1xS3BCk291UvhgP2a6eflK',$,'Mark',$,$,$,$,(#20),#10);", '#10=IFCUNITASSIGNMENT((#11));', '#11=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", '#21=IFCAXIS2PLACEMENT3D(#22,$,$);', '#22=IFCCARTESIANPOINT((0.,0.,0.));',
    "#23=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", '#24=IFCMAPCONVERSION(#20,#23,674000.,6580000.,12.,1.,0.,1.);',
    "#30=IFCSITE('2xS3BCk291UvhgP2a6eflK',$,'Tomt',$,$,#31,$,$,.ELEMENT.,$,$,$,$,$);", '#31=IFCLOCALPLACEMENT($,#21);', "#40=IFCRELAGGREGATES('3xS3BCk291UvhgP2a6eflK',$,$,$,#1,(#30));",
    "#50=IFCGEOGRAPHICELEMENT('0xS3BCk291UvhgP2a6eflK',$,'Mark',$,$,#51,#54,$,.TERRAIN.);", '#51=IFCLOCALPLACEMENT(#31,#21);',
    '#54=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));', "#55=IFCSHAPEREPRESENTATION(#20,'Body','Tessellation',(#56));", '#56=IFCTRIANGULATEDFACESET(#57,$,.F.,((1,2,3),(1,3,4)),$);',
    '#57=IFCCARTESIANPOINTLIST3D(((0.,0.,10.),(40.,0.,10.),(40.,40.,10.),(0.,40.,10.)));',
    "#70=IFCRELCONTAINEDINSPATIALSTRUCTURE('4xS3BCk291UvhgP2a6eflK',$,$,$,(#50),#30);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('site parts in many: with create_elements hundreds of buildings and lines come in a few steps, each with its ref, and what is over the most is told', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const at = (i, w, d) => [1 + (i % 39) * 2, 1 + Math.floor(i / 39) * 3, w, d];
    const many = (n) => Array.from({ length: n }, (_v, i) => { const [x, y, w, d] = at(i, 1.5, 2); return [ring(s, box(x, y, w, d)), 'Nr ' + i]; });
    const buildings = await table('Provbyggnader', ['namn'], many(620)); const plots = await table('Fastigheter', ['beteckning'], many(560)); const ids = [buildings.id, plots.id];
    try {
      const layers = [{ kind: 'buildings', id: buildings.id }, { kind: 'boundaries', id: plots.id }];
      const now = await build(s, layers, { before: 175 });
      assert.ok(now.steps.length <= 200 && now.layers.every((l) => l.left > 0 && l.count + l.left === (l.kind === 'buildings' ? 620 : 560)), 'little room left, a step each: what does not fit is told: ' + JSON.stringify(now.layers));
      take(assert, now.steps);
      const got = await build(s, layers);
      assert.deepEqual(got.layers.map((l) => [l.kind, l.count, l.left]), [['buildings', 620, 0], ['boundaries', 560, 0]]);
      const made = argsOf(got.steps, 'create_elements');
      assert.deepEqual(made.map((x) => [x.operation, x.items.length]), [['create_property_line', 500], ['create_property_line', 60], ['create_existing_building', 500], ['create_existing_building', 120]]);
      assert.ok(made[2].common.building === true && made[2].common.status === 'EXISTING' && made[2].items.every((x) => x.name && x.height && !('status' in x)), 'what they share is told once');
      const refs = argsOf(got.steps, 'set_document').flatMap((x) => x.ids);
      assert.ok(refs.length === 1180 && new Set(refs).size === 1180 && refs.includes('new-2') && refs.includes('new-1181'), 'each with its source by its own ref');
      const wt = D.require('ai/write-tools'); const cs = wt.create('x');
      for (const x of made) for (const item of x.items.slice(0, 3)) { const r = wt.call(cs, x.operation, Object.assign({}, x.common, item)); assert.ok(r.ok, JSON.stringify(r).slice(0, 300)); }
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  test('site roads in IFC 4.3: an IfcRoad in the model\'s site for each road by its name, which holds its surface; IFC4 has one layer', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const line = (pts) => 'LINESTRING (' + pts.map((c) => `${s.e + c[0]} ${s.n + c[1]}`).join(', ') + ')';
    const roads = await table('Provvägar', ['namn'], [[line([[5, 5], [70, 5]]), 'Storgatan'], [line([[5, 9], [5, 50]]), 'Storgatan'], [line([[20, 20], [60, 20]]), 'Ny/väg'], [line([[20, 40], [60, 40]]), null]]); const ids = [roads.id];
    try {
      const parts = D.require('data/site-parts');
      const file = "#1=IFCSITE('2xS3BCk291UvhgP2a6eflK',$,'Tomt',$);\n#2=IFCROAD('3xS3BCk291UvhgP2a6eflK',$,'Storgatan',$);";
      assert.deepEqual(parts.roadsIn(file), { site: '2xS3BCk291UvhgP2a6eflK', roads: ['Storgatan'] });
      const got = await build(s, [{ kind: 'roads', id: roads.id }], Object.assign({ schema: 'IFC4X3' }, parts.roadsIn(file)));
      take(assert, got.steps);
      assert.deepEqual(got.layers.map((l) => [l.count, l.left]), [[4, 0]]);
      const own = argsOf(got.steps, 'create_spatial');
      assert.ok(own.every((x) => x.ifc_class === 'IfcRoad' && x.parent === '2xS3BCk291UvhgP2a6eflK'), JSON.stringify(own));
      assert.deepEqual(own.map((x) => x.name), ['Storgatan 2', 'Ny-väg', D.t('sitemodel.layer.roads')], 'a name the model has is not used again');
      assert.deepEqual(argsOf(got.steps, 'assign').map((x) => [x.ids[0], x.container]), [['new-2', 'new-3'], ['new-4', 'new-5'], ['new-6', 'new-7']]);
      assert.deepEqual(argsOf(got.steps, 'set_document')[0].ids, ['new-2', 'new-4', 'new-6'], 'the surfaces refer to the source');
      assert.equal(argsOf((await build(s, [{ kind: 'roads', id: roads.id }], parts.roadsIn(file))).steps, 'create_spatial').length, 0, 'IFC4 has no IfcRoad');
    } finally { await removeAll(ids); }
    return 'ok';
  }, 60000);

  test('terrain photo: the orthophoto is read on the person\'s press over the model\'s terrain and laid on it in the 3D view, with its source, and the file is not touched', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    await D.ensure(['kontrollera'], () => null);
    const geo = D.require('data/geo'); const photo = D.require('ui/bearbeta/terrain-photo'); const cog = D.require('api/orthophoto-cog'); const choice = D.require('ui/viz/basemap-choice');
    const datasets = D.require('data/datasets');
    const corner = (e, n) => { const ll = geo.swerefToWgs84(e, n, 3006); return [ll[1], ll[0]]; };
    const bounds = [corner(674000 - 40, 6580000 + 40), corner(674000 + 40, 6580000 - 40)];
    const canvasOf = document.createElement('canvas'); canvasOf.width = 8; canvasOf.height = 8;
    const g = /** @type {any} */ (canvasOf.getContext('2d')); g.fillRect(0, 0, 8, 8);
    const blob = /** @type {Blob} */ (await new Promise((resolve) => canvasOf.toBlob(resolve)));
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const real = { load: cog.load, ensure: choice.ensure }; const asked = []; const made = []; let fails = true;
    cog.load = /** @type {any} */ (async (box, o) => {
      asked.push([box, o]);
      if (fails) throw Object.assign(new Error('stor'), { code: 'large' });
      return { url: URL.createObjectURL(blob), blob, bounds, resolution: 0.16, years: [2025], attribution: 'Ortofoto © Lantmäteriet (2025)' };
    });
    choice.ensure = async () => true;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await D.require('io/import').run(new File([terrainIfc()], 'mark.ifc'), { format: 'model' }, null, 'Markprovet');
      made.push(meta.id);
      assert.ok(photo.offered(meta), 'a model with a terrain: ' + JSON.stringify(meta.model && meta.model.types));
      const file = await D.require('data/model').original(meta.id);
      const place = D.require('data/plan-check').placementOf(terrainIfc());
      const ground = await photo.groundOf(file.bytes, place);
      assert.ok(ground && ground.triangles.length === 6 && near(ground.box[0], 674000, 0.01) && near(ground.box[3], 6580040, 0.01), JSON.stringify(ground && ground.box));
      const uv = photo.uvOf(ground.tm, bounds);
      assert.ok([0.5, 0.5, 1, 0.5, 1, 1, 0.5, 1].every((v, i) => near(uv[i], v, 0.002)), 'each corner\'s place in the image: ' + JSON.stringify(Array.from(uv)));

      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the model in the store');
      shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta');
      const canvas = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 30000, 'the 3D view'));
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-site-toggle] button'), 5000, 'Planen på platsen')).click();
      const press = () => /** @type {any} */ (root.querySelector('[data-model-site-photo] button'));
      (await waitFor(press, 20000, 'the button')).click();
      await waitFor(() => asked.length === 1 && press() && !press().disabled, 10000, 'the refusal');
      assert.ok(!canvas.hasAttribute('data-model-site-picture'), 'too large: no picture, and the button stays');
      fails = false; press().click();
      const said = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-site-photo-said]'), 10000, 'the source'));
      assert.ok(/Lantmäteriet \(2025\)/.test(said.textContent || '') && /CC BY 4\.0/.test(said.textContent || ''), String(said.textContent));
      assert.ok(canvas.hasAttribute('data-model-site-picture'), 'the picture on the terrain');
      const [box, o] = asked[1]; const sw = geo.wgs84ToSweref(box[0], box[1]);
      assert.ok(o.grid === 3006 && near(sw[0], 674000, 2) && near(sw[1], 6580000, 2), 'the terrain\'s box is asked for');
      const after = await D.require('data/model').original(meta.id);
      assert.equal(new TextDecoder().decode(after.bytes), new TextDecoder().decode(file.bytes), 'the file as it was');
      /** @type {HTMLElement} */ (root.querySelector('[data-model-site-toggle] button')).click();
      await waitFor(() => !canvas.hasAttribute('data-model-site-picture'), 5000, 'off again');
    } finally {
      Object.assign(cog, { load: real.load }); Object.assign(choice, { ensure: real.ensure });
      root.remove(); D.require('viz/model-draw').clearCache(); await removeAll(made);
    }
    return 'ok';
  }, 120000);

  test('site sources with Python: estimated heights, trees and the plan\'s boundaries come out in the IFC file with what they are', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const { buildings, laser } = await houses(s); const raster = await heights(s); const plan = await planOf(s);
    const res = await D.require('data/ifc-new').create({ name: 'Källprovet', schema: 'IFC4', project: 'Källprovet', site: 'Provet', siteOnly: true });
    try {
      const { steps } = await build(s, [{ kind: 'buildings', id: buildings.id, heights: laser.id }, { kind: 'trees', id: raster.id, most: 500 }, { kind: 'plan', id: plan.id }]);
      const out = await D.require('data/ifc-ops').previewChangeset(res.dataset.id, D.require('ai/write-tools').toWheel(take(assert, steps, res.dataset.id)));
      const text = new TextDecoder().decode(out.bytes);
      assert.equal((text.match(/=IFCANNOTATION\([^;]*'(PLANBOUNDARY|LANDUSEBOUNDARY|PROVISIONBOUNDARY)'/g) || []).length, 4, 'the plan\'s lines');
      assert.ok(/=IFCANNOTATION\([^;]*'SETBACK'/.test(text) && !/=IFCANNOTATION\([^;]*'PROPERTYLINE'/.test(text), 'prickmark, and no property boundary');
      assert.ok(/=IFCGEOGRAPHICELEMENT\([^;]*'VEGETATION'/.test(text) && /=IFCDOCUMENTREFERENCE\([^;]*'1281K-P1'/.test(text), 'the trees and the plan\'s designation');
      assert.equal((text.match(/=IFCBUILDINGELEMENTPROXY\([^;]*2024-05-14/g) || []).length, 3, 'the volumes say what their height is');
      assert.ok(!(Number(out.report.errors) > 0), 'no errors: ' + JSON.stringify(out.report.findings || []).slice(0, 400));
    } finally { await removeAll([res.dataset.id, buildings.id, laser.id, raster.id, plan.id]); }
    return 'ok';
  }, 300000);

  test('site roads with Python: IFC 4.3 gets an IfcRoad in its site that holds the surface', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['kontrollera'], () => null);
    const s = site(); const roads = await table('Provvägar', ['namn'], [[`LINESTRING (${s.e + 5} ${s.n + 5}, ${s.e + 70} ${s.n + 5})`, 'Storgatan']]);
    const res = await D.require('data/ifc-new').create({ name: 'Vägprovet', schema: 'IFC4X3_ADD2', project: 'Vägprovet', site: 'Provet', siteOnly: true });
    try {
      const file = new TextDecoder().decode((await D.require('data/model').original(res.dataset.id)).bytes);
      const { steps } = await build(s, [{ kind: 'roads', id: roads.id }], Object.assign({ schema: 'IFC4X3' }, D.require('data/site-parts').roadsIn(file)));
      const out = await D.require('data/ifc-ops').previewChangeset(res.dataset.id, D.require('ai/write-tools').toWheel(take(assert, steps, res.dataset.id)));
      const text = new TextDecoder().decode(out.bytes);
      const road = /#(\d+)=IFCROAD\([^;]*'Storgatan'/.exec(text); const surface = /#(\d+)=IFCGEOGRAPHICELEMENT\([^;]*'ROAD'/.exec(text);
      assert.ok(road && surface, 'the road and its surface');
      assert.ok(new RegExp(`=IFCRELCONTAINEDINSPATIALSTRUCTURE\\([^;]*\\(#${surface[1]}\\),#${road[1]}\\);`).test(text), 'the surface in the road');
      assert.ok(!(Number(out.report.errors) > 0), 'no errors: ' + JSON.stringify(out.report.findings || []).slice(0, 400));
    } finally { await removeAll([res.dataset.id, roads.id]); }
    return 'ok';
  }, 300000);
})();
