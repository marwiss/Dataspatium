// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the terrain check and the terrain's colours (Väg 20; analysis/tin-core, tin-checks, ui/kinds/terrain-card, viz/terrain-color,
 * ui/bearbeta/terrain-color): the faults put into a made-up surface are found and no others, a sloping plane has one slope, 200 000
 * triangles are tried while the page goes on, what could not be tried is never said to have passed, and the colours in the view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  /** Where the surfaces lie: the size of coordinates in SWEREF 99, so that the millimetres are tried too. */
  const E = 674000; const N = 6580000;
  /** A surface of n × n squares of `step` metres, two triangles in each. @param {number} n @param {number} step @param {(x: number, y: number) => number} z */
  function surface(n, step, z, id = 1, at = [E, N]) {
    const points = []; const triangles = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) points.push(at[0] + i * step, at[1] + j * step, z(i * step, j * step));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; triangles.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
    return { id, points, triangles, gone: /** @type {number[]} */ ([]), poly: 0 };
  }
  const plane = (x, y) => 50 + 0.1 * x + 0.05 * y;
  /** The triangles of some squares taken out; `said` as the file's own holes. */
  function without(s, squares, n, said = false) {
    const out = new Set(squares.flatMap(([i, j]) => [(j * n + i) * 2, (j * n + i) * 2 + 1])); const left = []; const gone = [];
    for (let k = 0; k < s.triangles.length / 3; k++) (out.has(k) ? gone : left).push(...s.triangles.slice(k * 3, k * 3 + 3));
    return Object.assign({}, s, { triangles: left, gone: said ? gone : [] });
  }
  const load = () => D.ensure(['kontrollera', 'bearbeta', 'draw', 'model'], () => ({ core: D.require('analysis/tin-core'), checks: D.require('analysis/tin-checks'), parts: D.require('platform/worker-parts'), tint: D.require('viz/terrain-color'), color: D.require('ui/bearbeta/terrain-color') }));
  const counts = (r) => Object.fromEntries(Object.entries(r.checks).filter(([, c]) => c.count).map(([id, c]) => [id, c.count]));

  test('terrain check: a plane has no faults and one slope, and each fault put in is found where it is (Väg 20)', async (assert) => {
    const { core, tint } = await load(); const one = (s, o = {}) => core.compute(Object.assign({ items: [s] }, o));
    const even = one(surface(10, 5, plane)); const [f] = even.terrains; const slope = Math.hypot(0.1, 0.05);
    assert.deepEqual([counts(even), even.unread], [{}, []]);
    assert.ok(near(f.area, 2500, 1e-3) && near(f.skin, 2500 * Math.hypot(1, slope), 1e-3) && near(f.slope, slope, 1e-6) && near(f.steepest, slope, 1e-6) && near(f.low, 50, 1e-6) && near(f.high, 57.5, 1e-6), JSON.stringify(f));
    const p = surface(10, 5, plane); for (let k = 0; k < p.triangles.length; k += 3) assert.ok(near(/** @type {number} */ (tint.slopeOf(p.points, p.triangles[k] * 3, p.triangles[k + 1] * 3, p.triangles[k + 2] * 3)), slope, 1e-6), 'the same slope everywhere');
    // Two spikes side by side, one at the edge and one in a corner: neither hides the other, and their neighbours are no spikes.
    const spiky = surface(10, 5, plane); for (const [i, j, d] of [[5, 5, 8], [6, 5, 7], [0, 3, -5], [10, 10, 3]]) spiky.points[(j * 11 + i) * 3 + 2] += d;
    const spikes = one(spiky); assert.deepEqual([counts(spikes), spikes.checks.T01.found.map((x) => Math.round(x.off))], [{ T01: 4 }, [8, 7, -5, 3]]);
    assert.ok(near(spikes.checks.T01.found[0].at[0], E + 25) && near(spikes.checks.T01.found[0].at[1], N + 25), 'where it is');
    assert.deepEqual(counts(one(spiky, { spike: 6 })), { T01: 2 }, 'the person\'s limit');
    // Two holes that meet in a corner are two; the file's own holes are told apart; a bay in the edge is none.
    const holed = one(without(surface(10, 5, plane), [[3, 3], [4, 4], [7, 7], [8, 7]], 10));
    assert.deepEqual(holed.checks.T02.found.map((x) => Math.round(x.area)), [50, 25, 25]);
    const said = one(without(surface(10, 5, plane), [[3, 3], [4, 4]], 10, true)); assert.deepEqual([counts(said), said.terrains[0].declared], [{}, 2]);
    assert.deepEqual(counts(one(without(surface(10, 5, plane), [[0, 0], [5, 0]], 10))), {});
    // The same triangle twice, also turned over, a triangle laid over the others, one without area, and a kerb.
    const twice = surface(10, 5, plane); const [a, b, c] = twice.triangles.slice(60, 63); twice.triangles.push(...twice.triangles.slice(30, 33), b, a, c); assert.deepEqual(counts(one(twice)), { T04: 2 });
    const over = surface(10, 5, plane); const k = over.points.length / 3; over.points.push(E + 12, N + 12, 60, E + 13, N + 12, 60, E + 12.5, N + 12.4, 60); over.triangles.push(k, k + 1, k + 2);
    assert.deepEqual([counts(one(over)).T03 >= 2, counts(one(over)).T02], [true, undefined], 'a triangle over the ground');
    const flat = surface(10, 5, plane); flat.triangles.push(0, 1, 1); assert.deepEqual(counts(one(flat)), { T06: 1 });
    const left = surface(4, 5, () => 0); const right = surface(4, 5, () => 0.12, 1, [E + 20, N]); const n = left.points.length / 3; const kerb = { id: 1, points: left.points.concat(right.points), triangles: left.triangles.concat(right.triangles.map((x) => x + n)) };
    for (let j = 0; j < 4; j++) { const [l0, l1, h0, h1] = [j * 5 + 4, j * 5 + 9, n + j * 5, n + j * 5 + 5]; kerb.triangles.push(l0, l1, h1, l0, h1, h0); }
    const kerbed = one(kerb); assert.deepEqual([counts(kerbed), kerbed.terrains[0].parts], [{ T05: 8 }, 1], 'a kerb is no hole and no spike');
    return 'ok';
  });

  test('terrain check: what could not be tried is not said to have passed (Väg 20)', async (assert) => {
    const { core, checks } = await load(); const info = { rows: new Map([[1, { guid: 'g', namn: 'Mark' }]]), limit: 1 }; const status = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
    const poly = checks.resultOf(core.compute({ items: [Object.assign(surface(4, 5, plane), { poly: 3 })] }), info);
    assert.deepEqual(status(poly), { T01: 'pass', T02: 'unread', T03: 'unread', T04: 'unread', T05: 'unread', T06: 'unread' });
    const capped = checks.resultOf(core.compute({ items: [surface(20, 5, plane)], most: 10 }), info); assert.deepEqual([status(capped).T03, status(capped).T02], ['unread', 'pass']);
    const few = checks.resultOf(core.compute({ items: [surface(1, 5, plane)] }), info); assert.equal(status(few).T01, 'unread', 'four corners have too few neighbours');
    const part = checks.resultOf(core.compute({ items: [surface(4, 5, plane)] }), Object.assign({ left: 1 }, info)); assert.ok(part.checks.every((c) => c.status === 'unread'), 'a shape of the terrain that was not read');
    const row = checks.tableOf(poly).rows[0]; assert.deepEqual(row.slice(-6), [0, null, null, null, null, null], 'nor as none in the table');
    return 'ok';
  });

  test('terrain check: 200 000 triangles are tried while the page goes on (Väg 20)', async (assert) => {
    const { core, parts } = await load(); const s = surface(316, 2, (x, y) => 20 * Math.sin(x / 80) * Math.cos(y / 70)); s.points[(100 * 317 + 100) * 3 + 2] += 9;
    const item = { id: 1, points: Float64Array.from(s.points), triangles: Uint32Array.from(s.triangles), gone: new Uint32Array(0), poly: 0 };
    let ticks = 0; const beat = setInterval(() => { ticks++; }, 10); const t0 = performance.now();
    try {
      const r = await parts.compute('tin-checks', core.source, 'dataspatiumTinCore', { items: [item], spike: 1 }, [item.points.buffer, item.triangles.buffer, item.gone.buffer]);
      const ms = performance.now() - t0; assert.deepEqual([r.terrains[0].triangles, counts(r)], [199712, { T01: 1 }]); assert.ok(ticks >= 3, `the page answered ${ticks} times in ${Math.round(ms)} ms`);
      return `${Math.round(ms)} ms, ${ticks} ticks`;
    } finally { clearInterval(beat); }
  }, 60000);

  const real = (v) => (Number.isInteger(v) ? v + '.' : String(Math.round(v * 1e6) / 1e6)); const list = (flat, each) => '(' + Array.from({ length: flat.length / 3 }, (_x, k) => '(' + flat.slice(k * 3, k * 3 + 3).map(each).join(',') + ')').join(',') + ')';
  /** An IFC 4.3 file with a network of triangles for each surface. */
  function ifcOf(grounds) {
    const G = (n) => '0xScRe4drECQ4DMSqUj' + String(n).padStart(3, '0'); const lines = ["#1=IFCPROJECT('" + G(1) + "',$,'Mark',$,$,$,$,(#5),#3);", '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', '#4=IFCCARTESIANPOINT((0.,0.,0.));', "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", '#6=IFCAXIS2PLACEMENT3D(#4,$,$);', '#8=IFCLOCALPLACEMENT($,#6);',
      "#9=IFCSITE('" + G(9) + "',$,'Tomt',$,$,#8,$,$,.ELEMENT.,$,$,$,$,$);", "#10=IFCRELAGGREGATES('" + G(10) + "',$,$,$,#1,(#9));"];
    grounds.forEach(({ name, s }, i) => {
      const at = 20 + i * 10; const all = s.triangles.concat(s.gone); const flags = Array.from({ length: all.length / 3 }, (_x, k) => (k < s.triangles.length / 3 ? 0 : -2));
      lines.push(`#${at}=IFCGEOGRAPHICELEMENT('${G(at)}',$,'${name}',$,$,#8,#${at + 1},$,.TERRAIN.);`, `#${at + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${at + 2}));`, `#${at + 2}=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#${at + 3}));`,
        `#${at + 3}=IFCTRIANGULATEDIRREGULARNETWORK(#${at + 4},$,.F.,${list(all, (v) => String(v + 1))},$,(${flags.join(',')}));`, `#${at + 4}=IFCCARTESIANPOINTLIST3D(${list(s.points, real)},$);`);
    });
    lines.push("#99=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + G(99) + "',$,$,$,(" + grounds.map((_x, i) => '#' + (20 + i * 10)).join(',') + '),#9);');
    return new File([['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('mark.ifc','2026-01-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n')], 'mark.ifc');
  }

  test('terrain check: the card finds a file\'s faults, says what the file states itself, and makes the tables (Väg 20)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = []; const { t } = D.require('ui/i18n');
    const old = without(surface(8, 5, plane, 1, [0, 0]), [[2, 2]], 8, true); const fresh = without(surface(8, 5, (x, y) => plane(x, y) + 2, 2, [0, 0]), [[5, 5]], 8); fresh.points[(3 * 9 + 3) * 3 + 2] += 6;
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await D.require('io/import').run(ifcOf([{ name: 'Befintlig', s: old }, { name: 'Ny', s: fresh }]), { format: 'model' }, null, 'Markmodell'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'terrain'); const press = (q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      press('[data-terrain-run]'); await waitFor(() => card.querySelector('[data-terrain-counts], [data-terrain-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-terrain-error]'), card.textContent);
      assert.deepEqual(Array.from(card.querySelectorAll('[data-terrain-check]')).map((x) => [x.getAttribute('data-terrain-check'), x.getAttribute('data-terrain-count')]), [['T01', '1'], ['T02', '1']], card.textContent);
      assert.ok(card.querySelector('[data-terrain-check="T01"] [data-terrain-example="30"]'), 'in the new ground'); assert.ok(card.querySelector('[data-terrain-of="20"]').textContent.includes(t('tincheck.declared', { n: 1 })), 'the hole the file states');
      assert.ok(!/tincheck\.|undefined|NaN/.test(card.textContent), card.textContent);
      const asked = shell.ctx.ui.dialog.prompt; let name = ''; shell.ctx.ui.dialog.prompt = async () => name;
      try { for (const [q, called, rows] of /** @type {Array<[string, string, number]>} */ ([['[data-terrain-table]', 'Terrängerna', 2], ['[data-terrain-finds]', 'Fynden', 2]])) { name = called; press(q); const d = await waitFor(async () => (await datasets.list()).find((x) => x.name === called), 8000, called); made.push(d.id); assert.equal(d.rowCount, rows); assert.equal(d.columns[4].type, 'number', 'figures as numbers'); } } finally { shell.ctx.ui.dialog.prompt = asked; }
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the model is as it was');
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('terrain color: height, slope and difference against another surface, grey where there is none (Väg 20)', async (assert) => {
    const { tint, color } = await load(); const a = surface(4, 5, plane); const b = surface(2, 5, (x, y) => plane(x, y) - 1.5, 2); const ramp = [[0, 0, 0], [255, 255, 255]];
    const slope = await tint.paintOf([a], 'slope', ramp); const flat = Math.hypot(0.1, 0.05); assert.ok(near(slope.most[0], flat, 1e-6) && near(slope.most[1], flat, 1e-6) && slope.unknown === 0);
    const height = await tint.paintOf([a], 'height', ramp); assert.ok(near(height.most[0], 50, 1e-4) && near(height.most[1], 53, 1e-4)); assert.deepEqual(height.parts[0].origin, [E, N, 50]); assert.ok(Math.max(...height.parts[0].position) <= 20, 'counted from the first corner, so that the numbers are small');
    const [other] = await color.heights([a], [b]); assert.ok(near(other[0], 48.5, 1e-6) && Number.isNaN(other[4]), 'read in the worker');
    // A road's strip is seen faintly where it lies under the ground, and the ground's own colours are not.
    const THREE = await D.require('viz/model-draw').ensureThree(); const drawn = [true, false].map((through) => { const layer = tint.create({ THREE, place: (p) => p, changed: () => {}, through }); const n = layer.set(height); const got = [n, layer.group.children.map((x) => [x.material.depthFunc === THREE.GreaterDepth, x.material.depthWrite])]; layer.set(null); return got.concat(layer.group.children.length); });
    assert.deepEqual(drawn, [[1, [[false, true], [true, false]], 0], [1, [[false, true]], 0]]);
    const diff = await tint.paintOf([a], 'diff', tint.DIFF, { other: [other] }); assert.ok(near(diff.most[0], 1.5, 1e-4) && near(diff.most[1], 1.5, 1e-4)); assert.deepEqual([diff.unknown, diff.ends.map((v) => Math.round(v * 10) / 10)], [0.75, [-1.5, 1.5]]);
    const grid = color.flatOf({ grid: { origin: [10, 20], step: 2, rows: [[1, 2, 3], [4, null, 6]] } }); assert.deepEqual([grid.points.length / 3, grid.triangles.length], [5, 3], 'a triangle only where its three heights are known');
    return 'ok';
  });

  test('terrain color: the choice in Bearbeta colours the ground and leaves the model as it is (Väg 20)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); await load(); const made = [];
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    try {
      const ds = await D.require('io/import').run(ifcOf([{ name: 'Befintlig', s: surface(8, 5, plane, 1, [0, 0]) }, { name: 'Ny', s: surface(8, 5, (x, y) => plane(x, y) + 2, 2, [0, 0]) }]), { format: 'model' }, null, 'Markmodell'); made.push(ds.id);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); const before = (await datasets.get(ds.id)).updatedAt;
      shell.store.set({ selectedId: ds.id }); shell.activate('rita'); await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel; const field = (sel) => /** @type {any} */ (root.querySelector('.dm-right ' + sel)); const drawn = () => hd().renderer.domElement.getAttribute('data-model-terrain-color');
      const choose = async (q, value) => { const sel = await waitFor(() => field(q), 8000, q); sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      await choose('[data-terrain-color-way]', 'slope'); await waitFor(() => drawn() === '2' && field('[data-terrain-color-legend="slope"]'), 10000, 'the slope'); assert.ok(field('[data-terrain-color-legend]').textContent.includes('%'));
      await choose('[data-terrain-color-way]', 'diff'); await waitFor(() => drawn() === null && field('[data-terrain-color-said]'), 8000, 'asked what to compare with');
      await choose('[data-terrain-color-other]', 't:20'); await waitFor(() => drawn() === '1' && field('[data-terrain-color-legend="diff"]'), 10000, 'the difference');
      assert.ok(/\+2 m/.test(field('[data-terrain-color-legend]').textContent) && !/terraincolor\./.test(field('[data-terrain-color]').textContent), field('[data-terrain-color]').textContent);
      await choose('[data-terrain-color-way]', 'own'); await waitFor(() => drawn() === null && !field('[data-terrain-color-legend]'), 8000, 'as in the model'); assert.ok(t('terraincolor.own'));
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'nothing is written');
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 120000);
})();
