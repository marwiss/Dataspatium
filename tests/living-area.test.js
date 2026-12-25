// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the Wohnfläche by Germany's WoFlV (P-2737): the floor by its clear height and without the stairs, what a room counts as by its name, and the table in Analysera. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); } }
  const mod = (name) => D.ensure(['draw'], () => D.require(name));
  const near = (assert, got, want, by, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= by, `${what}: ${got}, expected ${want} ± ${by}`);
  const box = (x, y, z, X, Y, Z) => ({ pos: [x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  const room = (id, body) => Object.assign({ id, warm: true, use: '', unit: '' }, body);

  test('living area: the floor from 2 m whole, from 1 m by half, and none of it under a stair (P-2737)', async (assert) => {
    const { dataspatiumAreaCore } = await mod('analysis/area-core');
    const run = (body, stairs = [], bands = true) => dataspatiumAreaCore({ cells: 200000, bands, storeys: [{ name: 'DG', rooms: [room(1, body)], walls: [], stairs }] }).rooms[0].bands;
    // From 0 m at y = 0 to 3 m at y = 5, 10 m long: 1 m high at 1.667 m and 2 m at 3.333 m.
    const slope = { pos: [0, 0, 0, 10, 0, 0, 10, 5, 0, 0, 5, 0, 10, 5, 3, 0, 5, 3], ix: [0, 2, 1, 0, 3, 2, 0, 1, 4, 0, 4, 5, 1, 2, 4, 0, 5, 3, 3, 5, 4, 3, 4, 2] };
    const roof = run(slope); for (const k of ['full', 'half', 'low']) near(assert, roof[k], 16.67, 0.5, k); near(assert, roof.whole, 50, 0.4, 'the whole floor');
    near(assert, run(box(0, 0, 0, 4, 5, 2)).full, 20, 0.2, 'exactly 2 m counts whole'); near(assert, run(box(0, 0, 0, 4, 5, 1)).half, 20, 0.2, 'exactly 1 m by half');
    const stair = run(box(0, 0, 0, 4, 5, 2.5), [box(1, 1, 0, 2, 4, 2.8)]); near(assert, stair.stair, 3, 0.15, 'under the stair'); near(assert, stair.full, 17, 0.2, 'the rest');
    assert.equal(run(box(0, 0, 0, 4, 5, 2.5), [box(1, 1, 0, 2, 4, 0.54)]).stair, 0, 'three risers are left in');
    assert.equal(run(box(0, 0, 0, 4, 5, 2.5), [], false), undefined, 'and nothing is added for the others who measure');
    return 'ok';
  });

  test('living area: columns, chimneys, niches, door niches and the hole of a stair are left out by their own rules (P-2770)', async (assert) => {
    const { dataspatiumAreaCore } = await mod('analysis/area-core'); const join = (...all) => { const pos = []; const ix = []; for (const b of all) { const n = pos.length / 3; pos.push(...b.pos); ix.push(...b.ix.map((i) => i + n)); } return { pos, ix }; };
    const run = (body, o = {}) => dataspatiumAreaCore({ cells: 400000, bands: true, storeys: [Object.assign({ name: 'EG', rooms: [room(1, body)], walls: [], stairs: [] }, o)] }).rooms[0].bands; const plain = box(0, 0, 0, 4, 5, 2.5);
    const posts = run(plain, { posts: [box(1, 1, 0, 1.4, 1.4, 2.5), box(2, 1, 0, 2.3, 1.3, 2.5), box(3, 1, 0, 3.5, 1.5, 1.4)] });
    near(assert, posts.post, 0.16, 0.02, 'the column of 0.16 m², not the one of 0.09 m² nor the one 1.4 m high'); near(assert, posts.full, 19.84, 0.05, 'the rest');
    assert.equal(run(plain, { walls: [Object.assign(box(1, 1, 0, 1.3, 1.3, 2.5), { external: null, post: true })] }).niche, 0, 'a small column among the walls is no wall');
    // A wall 0.3 m thick at y = 5 with openings: a door, a window with its sill at 0.9 m, a niche to the floor and one 0.1 m deep. The room goes into them all.
    const wall = join(box(-1, 5, -0.2, 0.5, 5.3, 2.8), box(0.5, 5, 2.1, 1.5, 5.3, 2.8), box(1.5, 5, -0.2, 2, 5.3, 2.8), box(2, 5, -0.2, 2.8, 5.3, 0.9), box(2, 5, 2.1, 2.8, 5.3, 2.8), box(2.8, 5, -0.2, 3, 5.3, 2.8), box(3, 5, 2.1, 3.4, 5.3, 2.8), box(3.4, 5, -0.2, 3.6, 5.3, 2.8), box(3.6, 5, 2.1, 3.9, 5.1, 2.8), box(3.6, 5.1, -0.2, 3.9, 5.3, 2.8), box(3.9, 5, -0.2, 6, 5.3, 2.8));
    const into = join(plain, box(0.5, 5, 0, 1.5, 5.3, 2.1), box(2, 5, 0.9, 2.8, 5.3, 2.1), box(3, 5, 0, 3.4, 5.3, 2.1), box(3.6, 5, 0, 3.9, 5.1, 2.1));
    const got = run(into, { walls: [Object.assign(wall, { external: null })], doors: [box(0.5, 5.1, 0, 1.5, 5.15, 2.1)] });
    near(assert, got.niche, 0.3 + 0.24 + 0.03, 0.05, 'the door\'s, the window\'s and the shallow niche'); near(assert, got.full, 20 + 0.12, 0.08, 'the deep niche to the floor counts');
    near(assert, run(plain, { walls: [Object.assign(box(1, 2, 0, 1.1, 4, 1.2), { external: null })] }).full, 20, 0.05, 'a low wall is left in'); near(assert, run(plain, { walls: [Object.assign(box(1, 2, 0, 1.1, 4, 2.5), { external: null })] }).niche, 0.2, 0.03, 'a wall in the room is no floor');
    // The slab lacks 1 × 3 m, where a stair from below ends; another hole has no stair.
    const slabs = [join(box(-0.3, -0.3, -0.25, 1, 5.3, 0), box(2, -0.3, -0.25, 4.3, 3.5, 0), box(2, 4.5, -0.25, 4.3, 5.3, 0), box(3, 3.5, -0.25, 4.3, 4.5, 0), box(2, 3.5, -0.25, 2.5, 4.5, 0), box(1, -0.3, -0.25, 2, 1, 0), box(1, 4, -0.25, 2, 5.3, 0))];
    const up = run(plain, { slabs, stairs: [box(1, 2, -2.8, 2, 4, -0.1)] }); near(assert, up.hole, 3, 0.1, 'the hole with a stair in it'); near(assert, up.full, 17, 0.15, 'the other hole is not taken for one');
    assert.deepEqual([run(plain, { slabs: [box(9, 9, -0.25, 12, 12, 0)], stairs: [box(1, 2, -2.8, 2, 4, -0.1)] }).hole, run(plain, { stairs: [box(1, 2, -2.8, 2, 4, -0.1)] }).hole], [0, 0], 'no hole where the model has no floor');
    return 'ok';
  });

  test('living area: what a room counts as, and a span where the name leaves it open (P-2737)', async (assert) => {
    const m = await mod('analysis/living-area'); const kind = (name, more) => m.kindOf(Object.assign({ name: '1', longName: name }, more)).id;
    const want = { Wohnzimmer: 'room', 'Küche': 'room', Bad: 'room', WC: 'room', Flur: 'room', Balkon: 'out', Dachterrasse: 'out', Wintergarten: 'closed', Schwimmbad: 'closed', Keller: 'none', 'Waschküche': 'none', Hausflur: 'none', Garage: 'none', Dachboden: 'none', Abstellraum: 'store', Hobbyraum: 'unknown', Sovrum: 'room', Bedroom: 'room', '': 'unknown' };
    for (const [name, id] of Object.entries(want)) assert.equal(kind(name), id, name || 'no name');
    assert.equal(kind('Hobbyraum', { category: 'BOA' }), 'room', 'the model says so'); assert.equal(kind('Sitzplatz', { external: true }), 'out', 'a room outside');
    const r = (id, longName, bands, more) => Object.assign({ id, storey: 'EG', name: String(id), longName, unitName: 'Wohnung 1', bands: Object.assign({ full: 0, half: 0, low: 0, stair: 0, whole: 0 }, bands) }, more);
    const got = m.reckon([r(1, 'Wohnzimmer', { full: 20, half: 4, low: 2, stair: 3, whole: 29 }), r(2, 'Balkon', { full: 0, half: 0, low: 0, whole: 8 }), r(3, 'Keller', { full: 30, whole: 30 }), r(4, 'Abstellraum', { full: 2, whole: 2 }), r(5, 'Wintergarten', { full: 10, whole: 10 }), r(6, 'Wintergarten', { full: 10, whole: 10 }, { temperature: 20 }), Object.assign(r(7, 'Bad', {}), { bands: null })]);
    assert.deepEqual(got.rooms.map((x) => [x.lo, x.hi]), [[22, 22], [2, 2], [0, 0], [0, 2], [5, 10], [10, 10]], 'the rooms');
    assert.deepEqual([got.lo, got.hi, got.stairs, got.open, got.missing, got.units], [39, 46, 3, 2, 1, [{ name: 'Wohnung 1', lo: 39, hi: 46 }]], 'the sums');
    const table = m.tableOf(got, (k, p) => D.t(k, p)); assert.ok(table.rows.length === 8 && table.rows.every((x) => x.length === table.columns.length), 'the rooms, the dwelling and the whole');
    const note = m.noteOf(got, (k, p) => D.t(k, p), String); assert.ok(/WoFlV/.test(note) && !/livingarea\.|\{/.test(note), note);
    return 'ok';
  });

  test('living area: offered in Analysera in Germany alone, with the balcony measured by itself (P-2737)', async (assert) => {
    const datasets = D.require('data/datasets'); const country = D.require('data/country'); const before = country.choice(); const m = await mod('analysis/area-measure');
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, spaces: true }); let ds = null; const root = document.createElement('div');
    try {
      let n = 0; const flat = text.replace(/(=IFCSPACE\([^;]*)\.SPACE\./g, (all, head) => (++n === 2 ? head + '.EXTERNAL.' : all)); assert.equal(n, 2, 'two rooms, the second made a room outside');
      ds = await D.require('io/import').run(new File([flat], 'wohnen.ifc'), { format: 'model' }, null, 'Wohnhaus');
      const plain = await m.measure(ds.id); const living = await m.measure(ds.id, { living: true });
      assert.deepEqual(living.storeys, plain.storeys, 'the storeys\' own areas do not change'); assert.deepEqual([plain.rooms.length, living.rooms.length, plain.rooms[0].bands], [1, 2, null], 'the room outside only when it is asked for');
      const got = D.require('analysis/living-area').reckon(living.rooms); near(assert, got.rooms[0].full, 12, 0.3, 'the room of 4 × 3 m'); const out = got.rooms.find((r) => r.kind === 'out'); near(assert, out.lo, 3, 0.1, 'a quarter of the balcony');
      await country.set('DE');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'areas' } }); shell.activate('analysera');
      const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-areas-by]'), 30000, 'Visa'));
      pick.value = 'living'; pick.dispatchEvent(new Event('change'));
      const tb = /** @type {any} */ (await waitFor(() => { const x = /** @type {any} */ (root.querySelector('[data-model-result="areas"] dm-table')); return x && x.columns.some((c) => c.key === 'bostadsyta_m2') && x; }, 60000, 'the Wohnfläche'));
      assert.ok(/WoFlV/.test(root.querySelector('[data-model-result="areas"]').parentElement.textContent), 'the ordinance is named'); assert.ok(tb.columns.length === 9);
      await country.set('SE'); await wait(300); shell.activate('hantera'); shell.activate('analysera');
      const again = /** @type {any} */ (await waitFor(() => root.querySelector('[data-areas-by]'), 30000, 'Visa in Sweden')); assert.ok(!again.querySelector('option[value="living"]'), 'not offered in Sweden');
    } finally { await country.set(before); root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
