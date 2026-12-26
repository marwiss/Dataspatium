// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Väglinje ur punkter (Väg 29; analysis/line-fit-core, line-fit, ui/bearbeta/line-fit-form): points out of a known line give its
 * elements and radii back, with 0 and 10 mm of noise; what could be divided another way is marked; points out of order are put in
 * order or refused; a point far off is left out and told of; a radius typed is kept; and the dialog hands the line on to Linje's own,
 * which shows the points' deviations as the line is changed (P-2152) and saves it. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = () => D.ensure(['bearbeta', 'draw', 'lines', 'ai'], () => ({ core: D.require('analysis/line-fit-core'), fit: D.require('analysis/line-fit'), drafts: D.require('data/alignment-draft') }));
  const L = (length) => ({ type: 'line', length }); const A = (length, r) => ({ type: 'arc', length, start_radius: r }); const C = (length, a, b) => Object.assign({ type: 'clothoid', length }, a ? { start_radius: a } : {}, b ? { end_radius: b } : {});
  /** A road: to the left with 400 m and to the right with 250 m, clothoids on each side. */
  const ROAD = [L(150), C(60, 0, 400), A(200, 400), C(60, 400), L(120), C(80, 0, -250), A(150, -250), C(80, -250), L(200)]; const TURNS = 'lcaclcacl';
  /** The same noise every time: normally spread, out of a small generator. @param {number} seed */
  function noise(seed) { let v = seed; const next = () => { v = (v * 16807) % 2147483647; return v / 2147483647; }; return () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()); }
  /** Points along a line, every so far, in a map's coordinates. */
  function along(drafts, horizontal, { every = 10, sigma = 0, seed = 7, side = 0 } = {}) {
    const line = drafts.lineOf({ start: [674000, 6580000], direction: 30, horizontal }); const g = noise(seed); const out = [];
    for (let s = 0; s <= line.length; s += every) { const p = line.at(s); const a = p.heading === undefined ? 0 : p.heading; out.push({ row: out.length + 1, name: 'P' + (out.length + 1), x: p.x - side * Math.sin(a) + sigma * g(), y: p.y + side * Math.cos(a) + sigma * g() }); }
    return out;
  }
  const kinds = (r) => r.elements.map((g) => g.type[0]).join(''); const radii = (r) => r.elements.filter((g) => g.type === 'arc').map((g) => 1 / g.k0);

  test('line fit: a known line comes back out of its points, with 0 and 10 mm of noise (Väg 29)', async (assert) => {
    const { core, fit, drafts } = await load();
    // Within 0.1 m without noise and half a per cent with it; the lengths within 0.1 and 5 m.
    for (const [sigma, share, long] of [[0, 0.0003, 0.1], [0.01, 0.005, 5]]) for (const every of [10, 20]) {
      const points = along(drafts, ROAD, { every, sigma }); const r = core.compute({ items: points }); const what = `${sigma * 1000} mm, every ${every} m: `; assert.equal(kinds(r), TURNS, what + JSON.stringify(r.elements.map((g) => [g.type, g.length, 1 / g.k0])));
      radii(r).forEach((v, i) => assert.ok(near(v, [400, -250][i], Math.abs(v) * share), `${what}radius ${v}`)); r.elements.slice(1, -1).forEach((g, i) => assert.ok(near(g.length, ROAD[i + 1].length, long), `${what}${g.type} ${g.length}`));
      if (sigma) assert.ok(r.estimate > 0.006 && r.estimate < 0.015 && r.rms < 0.013, `${what}${r.estimate} ${r.rms}`);
      const said = await fit.answer(points, r); assert.deepEqual([said.points.length, said.draft.horizontal.length, said.points[3].name], [points.length, 9, 'P4']); assert.ok(said.most < (sigma ? 0.04 : 0.002), `${what}${said.most}`);
      // The radius it truly has lies within what it is said to be uncertain by, or near it.
      for (const [i, v] of [[2, 400], [6, -250]]) assert.ok(Math.abs(said.elements[i].radius - v) <= 2 * said.elements[i].spread, `${what}${said.elements[i].radius} ± ${said.elements[i].spread}`);
    }
    // Lines and arcs alone, a single line, a single arc, and a bend from the left straight into the right, whose clothoid is parted where it is straight.
    const plain = core.compute({ items: along(drafts, [L(200), A(150, 300), L(100), A(100, -500), L(80)], { sigma: 0.01 }) }); assert.equal(kinds(plain), 'lalal'); assert.ok(near(radii(plain)[0], 300, 2) && near(radii(plain)[1], -500, 6), JSON.stringify(radii(plain)));
    assert.equal(kinds(core.compute({ items: along(drafts, [L(500)], { sigma: 0.01, seed: 11 }) })), 'l'); const arc = core.compute({ items: along(drafts, [A(300, 250)], {}) }); assert.equal(kinds(arc), 'a'); assert.ok(near(radii(arc)[0], 250, 0.01));
    const s = core.compute({ items: along(drafts, [L(100), C(60, 0, 200), A(100, 200), C(60, 200), C(90, 0, -300), A(100, -300), C(60, -300), L(100)], {}) }); assert.equal(kinds(s), 'lcaccacl', 'two clothoids of their own that meet where it is straight');
    const even = core.compute({ items: along(drafts, [L(100), C(60, 0, 200), A(100, 200), C(60, 200), C(60, 0, -200), A(100, -200), C(60, -200), L(100)], {}) }); assert.equal(kinds(even), 'lcacacl', 'one that goes through, when it is the same');
    const parted = fit.horizontalOf(even.elements); assert.deepEqual([parted.horizontal.length, parted.of], [8, [0, 1, 2, 3, 3, 4, 5, 6]]); assert.ok(parted.horizontal[3].end_radius === undefined && parted.horizontal[4].start_radius === undefined && near(parted.horizontal[3].length, 60, 0.5) && near(parted.horizontal[4].length, 60, 0.5), JSON.stringify(parted.horizontal));
    const own = fit.horizontalOf(s.elements).horizontal; assert.ok(own.length === 8 && near(own[3].length, 60, 0.5) && near(own[4].length, 90, 0.5), JSON.stringify(own));
    return 'ok';
  }, 60000);

  test('line fit: a doubtful division is marked, and a radius typed is kept (Väg 29)', async (assert) => {
    const { core, fit, drafts } = await load(); const doubts = (r) => r.elements.flatMap((g) => g.doubts.map((d) => d.why));
    const clear = core.compute({ items: along(drafts, ROAD, { sigma: 0.01 }) }); assert.ok(!doubts(clear).includes('bend') && !doubts(clear).includes('nobend'), JSON.stringify(doubts(clear)));
    // Clothoids so short that they move the arc 9 cm, seen by points 20 m apart that lie 3 cm off: with or without is much the same.
    const vague = core.compute({ items: along(drafts, [L(200), C(25, 0, 300), A(150, 300), C(25, 300), L(200)], { every: 20, sigma: 0.03 }), accuracy: 0.03 }); assert.ok(doubts(vague).some((d) => ['bend', 'nobend', 'length', 'few'].includes(d)), kinds(vague) + JSON.stringify(vague.elements));
    // The accuracy given decides: a bend that moves the line some 40 mm is none for points no better than 50 mm.
    const flat = along(drafts, [L(200), A(60, 100000), L(200)], {}); assert.deepEqual([kinds(core.compute({ items: flat, accuracy: 0.05 })), kinds(core.compute({ items: flat, accuracy: 0.002 }))], ['l', 'lal']);
    assert.ok(!kinds(core.compute({ items: along(drafts, ROAD, {}), transitions: false })).includes('c'), 'without clothoids');
    const points = along(drafts, ROAD, { sigma: 0.01 }); const first = await fit.answer(points, core.compute({ items: points }));
    const kept = core.compute({ items: points, accuracy: first.accuracy, order: first.order, start: first.draft.start, direction: first.draft.direction * Math.PI / 180, elements: first.elements.map((g, i) => ({ type: g.type, length: g.length, radius: i === 2 ? 410 : g.radius, fixed: i === 2 })) });
    assert.equal(kinds(kept), TURNS); assert.ok(near(radii(kept)[0], 410) && near(radii(kept)[1], -250, 1.5) && kept.elements[2].fixed && kept.elements[2].spread === null && kept.rms > first.rms, JSON.stringify([radii(kept), kept.rms]));
    return 'ok';
  }, 60000);

  test('line fit: points out of order are put in order or refused, and one far off is told of (Väg 29)', async (assert) => {
    const { core, fit, drafts } = await load(); const points = along(drafts, ROAD, { sigma: 0.01 }); const g = noise(3); const mixed = points.map((p) => ({ p, k: g() })).sort((a, b) => a.k - b.k).map((x) => x.p);
    const r = core.compute({ items: mixed }); assert.ok(r.reordered); assert.equal(kinds(r).length, 9); const rows = r.order.map((i) => mixed[i].row); assert.ok(rows.every((v, i) => !i || Math.abs(v - rows[i - 1]) === 1), 'one after the other: ' + rows.join(' '));
    const back = core.compute({ items: points.slice().reverse() }); assert.ok(!back.reordered && near(Math.abs(radii(back)[0]), 250, 1.5) && radii(back)[0] > 0, 'the other way the right bend is to the left');
    const edges = along(drafts, ROAD, { side: 3 }).concat(along(drafts, ROAD, { side: -3 })); const mixedEdges = edges.map((p) => ({ p, k: g() })).sort((a, b) => a.k - b.k).map((x) => x.p); assert.equal(core.compute({ items: mixedEdges }).error, 'order', 'both edges of the road are no line');
    assert.deepEqual([core.compute({ items: points.slice(0, 4) }).error, core.compute({ items: Array.from({ length: 30 }, () => points[0]) }).error], ['few', 'close']);
    const off = points.map((p) => Object.assign({}, p)); off[40].x += 0.8; const told = core.compute({ items: off }); assert.deepEqual([told.outliers.map((x) => x.index), kinds(told)], [[40], TURNS]); const said = await fit.answer(off, told); const lone = said.points.find((p) => p.left); assert.ok(lone.row === 41 && Math.abs(lone.offset) > 0.3 && said.most < 0.05, 'left out but shown: ' + JSON.stringify(lone));
    const twice = core.compute({ items: points.concat(points.slice(0, 1)) }); assert.ok(!twice.error, JSON.stringify(twice.error));
    const read = fit.read([{ row: 1, x: '674000,5', y: 6580000, name: ' 12 ' }, { row: 2, x: '', y: null }, { row: 3, x: 'x', y: 1 }, { row: 4, x: 1, y: '' }]); assert.deepEqual([read.points, read.faults], [[{ row: 1, name: '12', x: 674000.5, y: 6580000 }], [{ row: 3, role: 'x' }, { row: 4, role: 'y' }]]);
    assert.deepEqual([fit.guess(['Punkt', 'E (m)', 'N (m)', 'H']), fit.guess(['id', 'X', 'Y'])], [{ x: 'E (m)', y: 'N (m)', name: 'Punkt' }, { x: 'X', y: 'Y', name: 'id' }]);
    return 'ok';
  }, 60000);

  test('line fit: the dialog shows the proposal, keeps a radius typed, and hands the line on to be saved (Väg 29)', async (assert) => {
    const { drafts } = await load(); const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const w = D.require('ai/write-tools'); await D.ensure(['kontrollera', 'model']); const tools = D.require('ui/bearbeta/model-tools'); const ids = []; let schema = 'IFC4'; const tables = [];
    const create = async (name, points) => { const ds = await datasets.create({ name, columns: [{ name: 'Punkt', type: 'text' }, { name: 'E', type: 'number' }, { name: 'N', type: 'number' }], rows: points.map((p) => [p.name, p.x, p.y]) }); ids.push(ds.id); return ds.id; };
    const points = along(drafts, ROAD, { sigma: 0.01 }); const goodId = await create('Vägmitt', points); const fewId = await create('Få', points.slice(0, 3)); const records = await Promise.all(ids.map((id) => datasets.get(id)));
    const cs = w.create('x'); const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }; const view = { pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => w.call(cs, name, args), ops: () => cs.ops, schema: () => schema, datasets: () => records, site: () => 'Tomten', placement: async () => null, extent: () => null, saveTable: (x) => { tables.push(x); } });
    document.body.append(bar.el); const q = (x) => /** @type {any} */ (document.querySelector(x)); const press = (x) => { const b = q(x); (b.querySelector('button') || b).click(); }; const change = (x, v) => { const el = q(x); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      schema = 'IFC4X3_ADD2'; bar.use('alignment'); press('[data-model-tools-build="alignment.points"]'); await waitFor(() => q('[data-linefit-column="x"]'), 20000, 'the dialog');
      change('[data-linefit-table]', fewId); await waitFor(() => q('[data-linefit-run]'), 5000, 'the table'); press('[data-linefit-run]'); await waitFor(() => q('[data-linefit-refused="few"]'), 20000, 'too few points are refused'); const lead = () => Array.from(document.querySelectorAll('dialog[open] dm-button[variant="primary"]')).map((b) => ['run', 'next'].find((k) => b.hasAttribute('data-linefit-' + k))); assert.deepEqual(lead(), ['run'], 'one main button (P-2564)'); press('[data-linefit-next]'); await waitFor(() => !q('[data-linefit-error]').hidden, 5000, 'why it does not go on');
      change('[data-linefit-table]', goodId); await waitFor(() => q('[data-linefit-column="x"]') && !q('[data-linefit-refused]'), 5000, 'the other table'); assert.deepEqual(['x', 'y', 'name'].map((k) => q(`[data-linefit-column="${k}"]`).value), ['E', 'N', 'Punkt']);
      press('[data-linefit-run]'); await waitFor(() => q(`[data-linefit-found="${TURNS}"]`), 60000, 'the proposal'); assert.equal(document.querySelectorAll('[data-linefit-element]').length, 9); assert.ok(Number(q('[data-linefit-most]').getAttribute('data-linefit-most')) < 0.04 && q('[data-linefit-sketch]'));
      change('[data-linefit-radius="2"]', '2'); assert.ok(!q('[data-linefit-error]').hidden, 'no road turns with 2 m'); const table = q('[data-linefit-elements]'); change('[data-linefit-radius="2"]', '405'); await waitFor(() => q('[data-linefit-elements]') !== table, 60000, 'worked out again'); assert.equal(q('[data-linefit-radius="2"]').value, '405'); assert.ok(q('[data-linefit-elements]').textContent.includes(t('linefit.kept')));
      const body = q('[data-linefit-form]').textContent; assert.ok(!/linefit\.|borehole\.|undefined|NaN|\{/.test(body), body);
      assert.deepEqual(lead(), ['next'], 'and the line leads on'); press('[data-linefit-save]'); assert.equal(tables[0].rows.length, points.length); for (const [i, c] of tables[0].columns.entries()) for (const x of tables[0].rows) assert.ok(x[i] === null || typeof x[i] === (c.type === 'text' ? 'string' : c.type === 'boolean' ? 'boolean' : 'number'), `${c.name} is ${c.type}, not ${typeof x[i]}`);
      const kept = await datasets.create(tables[0]); ids.push(kept.id); assert.deepEqual((await datasets.get(kept.id)).columns.map((c) => c.type), tables[0].columns.map((c) => c.type), 'every column keeps its type');
      press('[data-linefit-next]'); await waitFor(() => q('[data-line-form="new"]'), 10000, 'the line\'s own dialog'); assert.ok(!q('[data-linefit-form]') && near(Number(q('[data-line-cell="plan.start_radius.2"]').value.replace(',', '.')), 405)); assert.equal(cs.ops.length, 0, 'nothing is made before it is saved');
      for (const el of document.querySelectorAll('[data-line-form] dm-input[data-line-cell], [data-line-form] [data-line-start]')) assert.ok(!/[.,]\d{7,}/.test(String(/** @type {any} */ (el).value)) && !/\d\d[.,]\d{4,}/.test(String(/** @type {any} */ (el).value)), 'no long tails of decimals: ' + /** @type {any} */ (el).value);
      const off = () => { const el = q('[data-line-points-most]'); return el ? Number(el.getAttribute('data-line-points-most')) : -1; }; await waitFor(() => off() > 0, 10000, 'the points stand from the line'); const first = off(); assert.ok(first < 0.5 && q('[data-line-points] [data-linefit-sketch]') && q('[data-line-points] [data-linefit-worst]'));
      const long = q('[data-line-cell="plan.length.0"]').value; change('[data-line-cell="plan.start_radius.2"]', '500'); await waitFor(() => off() > first + 1, 10000, 'another radius takes the line away from them: ' + off()); change('[data-line-cell="plan.length.0"]', '-1'); await waitFor(() => off() === -1, 10000, 'no line, no deviation'); change('[data-line-cell="plan.length.0"]', long); change('[data-line-cell="plan.start_radius.2"]', '405'); await waitFor(() => off() > 0 && off() < 1, 10000, 'and back');
      const bodyBox = q('[data-line-form]').closest('.dm-dialog-body'); bodyBox.style.width = '300px'; assert.ok(bodyBox.scrollWidth <= bodyBox.clientWidth + 1, `the tables scroll by themselves in a narrow window, not the dialog: ${bodyBox.scrollWidth}/${bodyBox.clientWidth}`); bodyBox.style.width = '';
      assert.ok(!/line\.points|linefit\.|undefined|NaN/.test(q('[data-line-form]').textContent));
      const save = [...document.querySelectorAll('dialog[open] dm-button, dialog[open] button')].find((b) => b.textContent.trim() === t('line.save.new')); /** @type {any} */ (save).click(); await waitFor(() => !q('[data-line-form]'), 10000, 'the line is saved');
      // The radius typed is 5 m more than the road's, so the line before it turns a hundredth of a degree to fit the points.
      assert.deepEqual([cs.ops.map((x) => x.tool), cs.ops[0].horizontal.map((g) => g.type[0]).join('')], [['create_alignment'], TURNS]); assert.ok(near(cs.ops[0].start[0], 674000, 0.05) && near(cs.ops[0].direction, 30, 0.02), JSON.stringify([cs.ops[0].start, cs.ops[0].direction])); return 'ok';
    } finally { const open = q('dialog[open]'); if (open) open.close(); bar.destroy(); bar.el.remove(); for (const id of ids) await datasets.remove(id).catch(() => {}); }
  }, 180000);

  test('line fit with Python: the line written is a valid alignment (Väg 29)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { core, fit, drafts } = await load(); await D.ensure(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const { bridge } = D.require('data/python-bridge'); const ids = []; const points = along(drafts, [L(100), C(60, 0, 200), A(100, 200), C(60, 200), C(90, 0, -300), A(100, -300), C(60, -300), L(100)], { sigma: 0.01 }); const r = await fit.answer(points, core.compute({ items: points }));
    try {
      await bridge.start(); const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'l.ifc' })).bytes; const ds = await D.require('io/import').run(new File([empty], 'linje.ifc'), { format: 'model' }, null, 'Linje'); ids.push(ds.id);
      const cs = w.create(ds.id); const said = w.call(cs, 'create_alignment', Object.assign({ name: 'Vägmitt', description: null, start_height: null, vertical: null, cant: null, rail_head_distance: null, start_station: null }, r.draft)); assert.ok(!said.error, JSON.stringify(said));
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings)); const text = typeof out.bytes === 'string' ? out.bytes : new TextDecoder().decode(out.bytes);
      assert.deepEqual([(text.match(/=\s*IFCALIGNMENT\(/g) || []).length, (text.match(/\.CLOTHOID\./g) || []).length >= 4], [1, true]); return 'ok';
    } finally { for (const id of ids) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 240000);
})();
