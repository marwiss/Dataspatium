// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a scan of a built road against the design, section by section (P-1959; analysis/deviation-core, line-deviation,
 * ui/kinds/line-deviation-card, ui/kinds/line-diagram): a cloud 20 mm over the surface is +20 mm in every section, the points beside the
 * line's ends, outside the width and far from the surface are counted and left out, a section with few points is not judged, and the card
 * finds the sunken stretch of a LAS file. Made-up points only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-3) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = () => D.ensure(['kontrollera', 'road', 'draw'], () => ({ core: D.require('analysis/deviation-core'), deviation: D.require('analysis/line-deviation'), diagram: D.require('ui/kinds/line-diagram') }));
  /** Repeatable numbers from 0 to 1. */
  const dice = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

  /** A road in a curve to the left with the radius 70 m, 80 m long, 2 % up, its surface 3.5 m to each side. */
  const R = 70; const at = (d, off) => [(R - off) * Math.sin(d / R), R - (R - off) * Math.cos(d / R)]; const high = (d) => 10 + d * 0.02;
  function road() {
    const line = { x: [], y: [], z: [], d: [] }; for (let d = 0; d <= 80; d += 0.5) { const p = at(d, 0); line.x.push(p[0]); line.y.push(p[1]); line.z.push(high(d)); line.d.push(d); }
    const item = { id: 1, pos: /** @type {number[]} */ ([]), ix: /** @type {number[]} */ ([]) }; for (let i = 0; i <= 320; i++) for (const off of [3.5, -3.5]) item.pos.push(...at(i / 4, off), high(i / 4)); for (let i = 0; i < 320; i++) { const a = i * 2; item.ix.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    return { items: [item], line, left: 3.4, right: 3.4, length: 20, ok: 0.021, reach: 0.15, few: 30, matrix: [1, 0, 0, -1000, 0, 1, 0, 0, 0, 0, 1, 0] };
  }
  const flat = (pts) => Float64Array.from(pts.flatMap(([x, y, z]) => [x + 1000, y, z]));

  test('line deviation: a cloud 20 mm over the surface is +20 mm in every section, and what is outside is counted (P-1959)', async (assert) => {
    const { core } = await load(); const r = dice(5); const pts = Array.from({ length: 8000 }, () => { const d = r() * 80; return [...at(d, r() * 6.6 - 3.3), high(d) + 0.02]; });
    const out = [[-3, 0, 10], [-2, 1, 10], [...at(40, 5), high(40)], [...at(40, 1), high(40) + 2]]; const got = core.compute({ ...road(), points: flat(pts.concat(out)) });
    assert.deepEqual([got.points, got.ends, got.beside, got.away, got.used, got.sections.length], [8004, 2, 1, 1, 8000, 4], JSON.stringify([got.ends, got.beside, got.away]));
    for (const s of got.sections) assert.ok(near(s.mean, 0.02, 3e-4) && near(s.worst, 0.02, 1e-3) && s.state === 'ok', JSON.stringify([s.mean, s.worst, s.state]));
    // A step to the left of the line lies there, and the design's height is counted over the line.
    const left = core.compute({ ...road(), points: flat(pts.map((p, i) => (i % 2 ? p : [...at(30, 2.1), high(30) - 0.05]))) }).sections[1]; const step = left.across.find((q) => Math.abs(q[0] - 2.125) < 0.2 && q[3] > 1000); assert.ok(step && step[2] < -0.03 && near(step[1], 0, 0.01), JSON.stringify(left.across)); assert.equal(left.state, 'outside');
    // A table's points are meant for the road (P-2151): one far from it counts against it, and only one with no surface under or over is left out.
    const survey = core.compute({ ...road(), few: 3, meant: true, points: flat([[...at(5, 0), high(5)], [...at(9, 1), high(9)], [...at(12, -1), high(12) - 0.4], [...at(30, 0), high(30)], [...at(31, 0), high(31)], [...at(50, 0), high(50)], [...at(51, 0), high(51)], [...at(52, 3.39), high(52)]]) });
    assert.deepEqual([survey.sections.map((q) => q.state), survey.away, survey.sections[0].ok], [['outside', 'few', 'ok', 'none'], 0, 2], JSON.stringify(survey.sections)); assert.ok(near(survey.sections[0].worst, -0.4, 1e-2), String(survey.sections[0].worst));
    // With two layers under the surface a road 100 mm low is not taken for a good lower layer, and a bridge 5 m over it is not the road's surface.
    const deep = road(); const top = deep.items[0]; const layer = (id, dz) => ({ id, ix: top.ix, pos: top.pos.map((v, i) => (i % 3 === 2 ? v + dz : v)) }); deep.items.push(layer(2, -0.1), layer(3, -0.4), layer(4, 5)); const low = pts.map((p) => [p[0], p[1], p[2] - 0.12]);
    const sunk = core.compute({ ...deep, points: flat(low) }); assert.ok(sunk.sections.every((q) => q.state === 'outside' && near(q.mean, -0.1, 1e-3)), JSON.stringify(sunk.sections.map((q) => q.mean)));
    const lower = pts.map((p) => [p[0], p[1], p[2] - 0.42]); assert.equal(core.compute({ ...deep, points: flat(lower) }).away, 8000, 'beyond a scan\'s reach'); assert.ok(near(core.compute({ ...deep, meant: true, points: flat(lower) }).sections[0].mean, -0.4, 1e-3), 'but not a table\'s');
    const few = core.compute({ ...road(), points: flat(pts.slice(0, 40)) }); assert.ok(few.sections.every((s) => s.state === 'few'), 'too few to judge');
    return 'ok';
  });

  test('line deviation: a point on the outer edge of a curve is held against the wearing course, though the engine draws the curve in straight pieces (G758)', async (assert) => {
    const { core } = await load(); const r = 60; const spot = (d, off) => [(r - off) * Math.sin(d / r), r - (r - off) * Math.cos(d / r)]; const up = (d, off) => 10 + d * 0.02 - Math.abs(off) * 0.025;
    const line = { x: [], y: [], z: [], d: [] }; for (let d = 0; d <= 84; d += 0.5) { const p = spot(d, 0); line.x.push(p[0]); line.y.push(p[1]); line.z.push(up(d, 0)); line.d.push(d); }
    // Two layers in pieces of 7 m, the lower one 50 mm under and 80 mm wider, as an engine makes them of the sections along the line.
    const layer = (id, wide, dz) => { const it = { id, pos: /** @type {number[]} */ ([]), ix: /** @type {number[]} */ ([]) }; for (let i = 0; i <= 12; i++) for (const off of [wide, 0, -wide]) it.pos.push(...spot(i * 7, off), up(i * 7, off) + dz); for (let i = 0; i < 12; i++) for (const a of [i * 3, i * 3 + 1]) it.ix.push(a, a + 1, a + 4, a, a + 4, a + 3); return it; };
    const pts = []; for (let d = 1; d < 83; d += 0.9) for (const off of [3, 2.95, 1.5, 0, -1.5, -2.95, -3]) pts.push([...spot(d, off), up(d, off)]);
    const got = core.compute({ items: [layer(1, 3, 0), layer(2, 3.08, -0.05)], points: Float64Array.from(pts.flat()), matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], line, left: 3.5, right: 3.5, length: 21, ok: 0.02, reach: 0.15, few: 3 });
    assert.deepEqual([got.used, got.sections.map((q) => q.state)], [pts.length, ['ok', 'ok', 'ok', 'ok']]); const worst = Math.max(...got.sections.map((q) => Math.abs(q.worst))); assert.ok(worst < 0.003, 'the points lie on the surface as designed: ' + worst);
    return 'ok';
  });

  test('line deviation: nothing judged is not passed, and the words and the diagram of a section (P-1959)', async (assert) => {
    const { deviation, diagram } = await load(); const info = { station: (d) => d, line: { key: 'k', name: 'L', length: 40 }, choices: Object.assign({}, deviation.DEFAULTS) }; const s = (from, o) => Object.assign({ from, to: from + 20, n: 100, mean: 0.0123, worst: -0.04, ok: 60, state: 'outside', across: [] }, o); const raw = (sections) => ({ sections, points: 1, ends: 0, beside: 0, away: 0, used: 1 });
    const none = deviation.resultOf(raw([s(0, { n: 3, state: 'few' })]), info); assert.deepEqual(Object.fromEntries(none.checks.map((c) => [c.id, c.status])), { L02: 'info', L01: 'unread' });
    const r = deviation.resultOf(raw([s(0, {}), s(20, { state: 'ok', ok: 100 })]), info); assert.deepEqual(Object.fromEntries(r.checks.map((c) => [c.id, c.status])), { L01: 'fail', L02: 'pass' });
    const said = deviation.detailOf(r.sections[0]); assert.ok(/\+12[.,]3/.test(said) && /−40/.test(said) && /60/.test(said) && !/linedev\./.test(said), said); assert.deepEqual(deviation.tableOf(r).rows.map((x) => x.slice(5)), [[12.3, -40, 60], [12.3, -40, 100]]);
    const svg = diagram.draw(r.sections, { label: 'x', name: 'data-x', x: (q) => q.d, short: (q) => q.state === 'outside', half: () => 10, lines: [{ of: (q) => (q.d < 15 ? null : q.mean), class: 'dm-sketch-line' }], ends: ['a', 'b'], ticks: [{ v: 0, text: '0' }], low: -1, high: 1 });
    const small = diagram.draw(r.sections, { small: true, label: 'x', name: 'data-x', x: (q) => q.d, lines: [], ends: ['a', 'b'], ticks: [], low: -1, high: 1 }); assert.ok(small.classList.contains('dm-sketch-small') && Number(small.getAttribute('viewBox').split(' ')[2]) < Number(svg.getAttribute('viewBox').split(' ')[2]) * 0.6, 'in a card the words are as large as in a dialog');
    assert.deepEqual([svg.querySelectorAll('.dm-sketch-short').length, svg.querySelectorAll('polyline').length, svg.querySelectorAll('circle').length], [1, 0, 1], 'a value alone is a point');
    return 'ok';
  });

  /** A LAS 1.2 file of point format 0 to the millimetre. */
  function lasOf(pts) {
    const b = new Uint8Array(227 + pts.length * 20); const v = new DataView(b.buffer);
    b.set([0x4c, 0x41, 0x53, 0x46]); b[24] = 1; b[25] = 2; v.setUint16(94, 227, true); v.setUint32(96, 227, true); v.setUint16(105, 20, true); v.setUint32(107, pts.length, true);
    for (let k = 0; k < 3; k++) { v.setFloat64(131 + k * 8, 0.001, true); v.setFloat64(179 + k * 16, Math.max(...pts.map((p) => p[k])), true); v.setFloat64(187 + k * 16, Math.min(...pts.map((p) => p[k])), true); }
    pts.forEach((p, i) => { for (let k = 0; k < 3; k++) v.setInt32(227 + i * 20 + k * 4, Math.round(p[k] * 1000), true); b[227 + i * 20 + 15] = 2; });
    return new File([b], 'vagen.las');
  }

  test('line deviation: the card finds the stretch of a LAS file that has sunk, draws it, and makes the table (P-1959)', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const run = D.require('io/import').run; const made = []; const strip = D.require('viz/line-strip'); let asked; let shell; let ds;
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      ds = await run(new File([D.require('tests/fixtures/road-fixture').text(1)], 'vagen.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Väg'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      // The road of the fixture runs from (-4, -4) along x for 40 m, 0.4 % up; its surface is read where the model has it.
      const { surfaceAt } = await surfaces(ds.id); const r = dice(3); const pts = Array.from({ length: 4000 }, () => { const d = r() * 39.8 + 0.1; const y = -4 + r() * 4 - 2; const z = surfaceAt(d - 4, y); return z === null ? null : [d - 4, y, z + (d > 20 ? -0.05 : 0.005)]; }).filter(Boolean); assert.ok(pts.length > 3000, 'points on the road: ' + pts.length);
      const cloud = await run(lasOf(pts), { format: 'las' }, null, 'Skanning'); made.push(cloud.id);
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.filter((d) => made.includes(d.id)).length === 2, 5000, 'the datasets'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'linedev'); const press = (q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      const pick = card.querySelector('[data-linedev-field="cloudId"]'); pick.value = cloud.id; pick.dispatchEvent(new Event('change', { bubbles: true }));
      // A value that is not allowed stays in its field with what is, and the one before is used (G759).
      const ok = card.querySelector('[data-linedev-field="ok"]'); const before1 = ok.value; ok.value = '-5'; ok.dispatchEvent(new Event('change', { bubbles: true })); assert.deepEqual([ok.value, ok.error], ['-5', D.t('field.range', { from: '1', to: D.require('ui/i18n').formatNumber(1000), was: before1 })]); ok.value = before1; ok.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(ok.error, '');
      press('[data-linedev-run]'); await waitFor(() => card.querySelector('[data-linedev-counts], [data-linedev-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-linedev-error]'), card.textContent);
      const count = (id) => { const x = card.querySelector(`[data-linedev-check="${id}"]`); return x ? x.getAttribute('data-linedev-count') : '0'; }; assert.deepEqual([count('L01'), count('L02')], ['1', '3'], 'the stretch 20–40 m, and the three beyond the scan: ' + card.textContent);
      { const own = Array.from(card.querySelectorAll('[data-linedev-across] .dm-sketch-tick.is-up'), (x) => Number(String(x.textContent).replace(/[−–]/, '-').replace(',', '.'))); assert.ok(own.length && own.every((v) => Math.abs(v) < 0.3), 'the scale across is the design\'s heights, not those of the deviation drawn larger: ' + own.join(' ')); }
      assert.ok(card.querySelector('[data-linedev-diagram] .dm-sketch-short') && card.querySelector('[data-linedev-across] polyline'), 'the diagrams'); assert.ok(/−50|−49|−51/.test(card.querySelector('[data-linedev-section]').textContent), card.querySelector('[data-linedev-section]').textContent); assert.ok(!card.querySelector('[data-linedev-nolayers]')); assert.ok(!/linedev\.|undefined|NaN/.test(card.textContent), card.textContent);
      asked = shell.ctx.ui.dialog.prompt; shell.ctx.ui.dialog.prompt = async () => 'Sektionerna'; press('[data-linedev-table]'); const table = await waitFor(async () => (await datasets.list()).find((x) => x.name === 'Sektionerna'), 8000, 'the table'); made.push(table.id); assert.equal(table.rowCount, 5);
      press('[data-linedev-show]'); await waitFor(() => strip.of(ds.id), 8000, 'the strip'); assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the model is as it was');
      return 'ok';
    } finally { if (asked) shell.ctx.ui.dialog.prompt = asked; if (ds) strip.keep(ds.id, null); root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 120000);

  test('line deviation: a table of measured points is held against the model, in its own coordinates or the map\'s, and what could not be read is told (P-2151)', async (assert) => {
    const { deviation } = await load(); const datasets = D.require('data/datasets'); const run = D.require('io/import').run; const made = []; let shell; const text = D.require('tests/fixtures/road-fixture').text(1);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const model = async (body, name) => { const ds = await run(new File([body], name + '.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, name); made.push(ds.id); return ds; };
    const table = async (name, rows, names = ['Punkt', 'X_koordinat (m)', 'Y_koordinat (m)', 'Höjd']) => { const ds = await datasets.create({ name, columns: names.map((n, i) => ({ name: n, type: i ? 'REAL' : 'TEXT' })), rows, source: { kind: 'derived', from: '' } }); made.push(ds.id); return ds; };
    try {
      const ds = await model(text, 'Väg'); const { surfaceAt } = await surfaces(ds.id); const pts = [];
      for (let d = 1; d < 40; d += 2) for (const y of [-5, -4, -3]) { const z = surfaceAt(d - 4, y); if (z !== null) pts.push([d - 4, y, z + (d > 20 ? -0.2 : 0.005)]); } assert.equal(pts.length, 60, 'the points');
      const own = await table('Inmätning', pts.map((p, i) => ['P' + (i + 1), ...p]).concat([['P98', 1, 2, null], ['P99', null, null, null]]));
      const r = await deviation.run(ds.id, { cloudId: own.id }); const states = r.sections.map((s) => s.state);
      assert.deepEqual([states.slice(0, 2), states.slice(2).every((s) => s === 'none'), r.used, r.table.left, r.table.crs, r.table.turned], [['ok', 'outside'], true, 60, 1, '', false], JSON.stringify([states, r.table]));
      assert.ok(near(r.sections[1].worst, -0.2, 2e-3) && near(r.sections[0].mean, 0.005, 2e-3), '200 mm down counts, though a scan would leave it out');
      const more = await deviation.run(ds.id, { cloudId: own.id, few: 31 }); assert.deepEqual(more.checks.find((c) => c.id === 'L01').status, 'unread', 'nothing judged is not passed');

      // The same points in SWEREF 99 TM with the north first, no system named, beside a model that has its place on the map.
      const mark = text.match(/^#13=.*$/m)[0]; const placed = await model(text.replace(mark, () => mark + "\n#9001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#9002=IFCMAPCONVERSION(#11,#9001,500000.,6600000.,20.,1.,0.,1.);"), 'Väg på kartan');
      const mapped = await table('Inmätning i SWEREF', pts.map((p, i) => ['P' + i, 6600000 + p[1], 500000 + p[0], 20 + p[2]])); const m = await deviation.run(placed.id, { cloudId: mapped.id });
      assert.deepEqual([m.sections.map((s) => s.state), m.table.turned, m.table.guessed, m.table.crs], [states, true, true, 'EPSG:3006'], JSON.stringify(m.table)); assert.ok(near(m.sections[0].mean, 0.005, 3e-3), String(m.sections[0].mean));
      let err = ''; try { await deviation.run(ds.id, { cloudId: mapped.id }); } catch (e) { err = e.message; } assert.equal(err, D.t('linedev.err.table.beside'), 'a model without a place cannot be guessed for');

      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.filter((d) => made.includes(d.id)).length === 4, 5000, 'the datasets'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'linedev'); const field = (k) => card.querySelector(`[data-linedev-field="${k}"]`); const pick = field('cloudId'); pick.value = own.id; pick.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(field('reach').hidden && !field('few').hidden, 'the fields of a table');
      const b = card.querySelector('[data-linedev-run]'); (b.querySelector('button') || b).click(); await waitFor(() => card.querySelector('[data-linedev-counts], [data-linedev-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-linedev-error]'), card.textContent);
      assert.equal(card.querySelector('[data-linedev-unread]').getAttribute('data-linedev-unread'), '1'); assert.ok(card.querySelector('[data-linedev-placed]') && !/linedev\./.test(card.textContent), card.textContent);
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 120000);

  /** The highest surface of the model's courses at a place. @param {string} id */
  async function surfaces(id) {
    const ifc = D.require('engines/ifc'); const original = await D.require('data/model').original(id); const items = await ifc.bodies(new Uint8Array(original.bytes), ['IFCCOURSE']); ifc.release(); const tris = [];
    for (const it of items) for (let k = 0; k + 2 < it.ix.length; k += 3) tris.push([0, 1, 2].map((j) => Array.from(it.pos.slice(it.ix[k + j] * 3, it.ix[k + j] * 3 + 3))));
    const surfaceAt = (x, y) => { let best = null; for (const [a, b, c] of tris) { const n = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(n) < 1e-9) continue; const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / n; const w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / n; if (u < 0 || w < 0 || u + w > 1) continue; const z = a[2] + u * (b[2] - a[2]) + w * (c[2] - a[2]); if (best === null || z > best) best = z; } return best; };
    return { surfaceAt };
  }
})();
