// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Blad längs linje (P-1956): every place of the line is on a sheet, the match lines are at one station on both, the sheets and the north arrow turn with the line, and the dialog makes them. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('waited for ' + what); await new Promise((r) => setTimeout(r, 30)); } };
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const load = () => D.ensure(['bearbeta', 'road', 'kontrollera', 'visualisera'], () => ({ run: D.require('data/sheet-run'), alignment: D.require('data/alignment'), views: D.require('data/drawing-view'), store: D.require('data/model-drawings') }));
  /** From a heading, straight, round to the left and straight again. */
  const lineOf = (alignment, heading) => { const k = 0.01; const a = 200; const b = 250; const p1 = [a * Math.cos(heading), a * Math.sin(heading)]; const h2 = heading + k * b; const p2 = [p1[0] + (Math.sin(h2) - Math.sin(heading)) / k, p1[1] - (Math.cos(h2) - Math.cos(heading)) / k];
    return alignment.lineOf({ horizontal: [{ type: 'LINE', length: a, x: 0, y: 0, direction: heading, k0: 0, k1: 0, centre: null }, { type: 'CIRCULARARC', length: b, x: p1[0], y: p1[1], direction: heading, k0: k, k1: k, centre: null }, { type: 'LINE', length: 150, x: p2[0], y: p2[1], direction: h2, k0: 0, k1: 0, centre: null }], vertical: [{ type: 'CONSTANTGRADIENT', from: 0, length: 600, height: 10, g0: 0.01, g1: 0.01, radius: null }], cant: [], referents: [], gauge: null, placement: null }); };

  test('sheets along a line: every place is on a sheet, the match line at one station on both, and each lies along the line (P-1956)', async (assert) => {
    const { run, alignment, views, store } = await load();
    for (const heading of [0, 1, Math.PI / 2, Math.PI, -2.5]) {
      const item = { guid: '2RqZ45hlz5uuvyMwhEk4ET', name: 'Väg', line: lineOf(alignment, heading) }; const got = run.of(item, { w: 200, h: 190 }, { scale: 500, paper: 'A3', overlap: 20, profiles: true }, () => 12); assert.equal(got.left, 0); assert.equal(got.drawings.length, got.sheets * 2); assert.ok(got.sheets > 6 && got.sheets < 20, String(got.sheets));
      const plans = got.drawings.filter((d) => d.kind === 'plan'); const flat = plans.map((d) => views.plan(d).flat || ((p) => p)); const on = (i, x) => { const p = item.line.at(x); const [u, v] = flat[i]([p.x, p.y]); const c = plans[i].crop; return u >= c[0] - 1e-3 && u <= c[2] + 1e-3 && v >= c[1] - 1e-3 && v <= c[3] + 1e-3; };
      for (let x = 0; x <= 600; x += 1) assert.ok(plans.some((d, i) => x >= d.along.from - 1e-3 && x <= d.along.to + 1e-3 && on(i, x)), `${heading}: ${x} m`);
      plans.forEach((d, i) => { assert.ok(on(i, d.along.from) && on(i, d.along.to)); assert.deepEqual(store.normalise({ drawings: [d] }, []).drawings[0], d); const [a, b] = [d.along.from, d.along.to].map((x) => { const p = item.line.at(x); return flat[i]([p.x, p.y]); }); assert.ok(b[0] > a[0] && near(a[1], b[1], 0.01), 'left to right, level'); assert.equal(got.drawings[i * 2 + 1].profile.to, d.along.to);
        if (i) { const before = plans[i - 1].along; assert.equal(before.end, d.along.start); assert.ok(before.to - d.along.from > 19.9 && on(i, d.along.start) && on(i - 1, d.along.start), 'on both sheets'); const [m, w] = [run.marksOf(item, plans[i - 1], alignment).joints.pop(), run.marksOf(item, d, alignment).joints[0]]; assert.ok(near(m.station, w.station)); assert.deepEqual([m.to, w.to], [i + 1, i]); } });
      assert.equal(plans[0].along.start, null); assert.equal(plans[plans.length - 1].along.end, null); assert.ok(plans[0].along.top >= 13 && plans[0].depth > 10);
    }
    // A plan turned to a side's angle is turned as any other, and exactly; an elevation there is the model's side as it is.
    for (const [angle, right] of [[90, [0, 1]], [180, [-1, 0]], [-90, [0, -1]]]) { const p = views.plan({ turn: angle }); assert.deepEqual([p.right, p.square, p.side, !!p.flat], [right, false, '-y', true]); const e = views.viewOf(angle); assert.deepEqual([e.right, e.square, e.flat], [right, true, null]); }
    const item = { guid: '2RqZ45hlz5uuvyMwhEk4ET', name: 'Väg', line: lineOf(alignment, 0) }; assert.equal(run.split(item.line, { w: 5, h: 5 }, 0).left > 0, true, 'too many are said'); assert.equal(run.split(item.line, { w: 1000, h: 1000 }, 20).sheets.length, 1); assert.ok(run.split(item.line, { w: 100, h: 90 }, 1e6).sheets.length > 5, 'an overlap wider than the sheet is held back');
    assert.equal(run.heightsOf(alignment.lineOf({ horizontal: [{ type: 'LINE', length: 10, x: 0, y: 0, direction: 0, k0: 0, k1: 0, centre: null }], vertical: [], cant: [], referents: [], gauge: null, placement: null }), { from: 0, to: 10, turn: 0 }, null, 5), null);
    return 'ok';
  });

  test('sheets along a line: the dialog puts them among the drawings, drawn from above with the line, the match lines and north turned with them (P-1956)', async (assert) => {
    const { store } = await load(); const datasets = D.require('data/datasets'); const sheets = D.require('viz/model-sheets'); const { t } = D.require('ui/i18n');
    const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/road-fixture').text(1)], 'vagen.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Väg'); const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:600px; z-index:1;'; let form = /** @type {any} */ (null);
    try {
      await store.write(ds.id, { drawings: [{ kind: 'section', id: 'A', axis: 'x' }] }); const state = { index: 0 }; form = D.require('ui/viz/drawing-form').create(ds.id, state, {}); host.append(form.preview, form.side); document.body.append(host); const find = (/** @type {string} */ q) => /** @type {any} */ (document.querySelector(q)); const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click();
      press(await waitFor(() => find('[data-drawing-run]'), 30000, 'the button')); await waitFor(() => find('dialog[open] [data-sheet-run]'), 30000, 'the dialog'); const choose = (/** @type {string} */ key, /** @type {string} */ v) => { const el = find(`[data-run-field="${key}"]`); const s = el.querySelector('select') || el; s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
      const over = () => find('[data-run-field="overlap"]'); choose('overlap', '-10'); assert.ok(over().error, 'an overlap under nought (G762)'); choose('overlap', '500'); assert.ok(/20/.test(over().error)); choose('overlap', '20'); assert.equal(over().error, '');
      const before = find('[data-run-count]').textContent; choose('scale', '200'); assert.ok(find('[data-run-count]').textContent !== before, 'more sheets in a larger scale'); assert.ok(!/sheetrun\.|\{\w+\}/.test(find('[data-sheet-run]').textContent)); press(find('dialog[open] dm-button[variant="primary"]'));
      const list = await waitFor(async () => { const l = (await store.read(ds.id)).drawings; return l.length > 2 && l.slice(1); }, 15000, 'the sheets'); assert.ok(list.every((d) => d.kind === 'plan' && d.along && d.scale === 200)); assert.equal(list[list.length - 1].along.to, 85);
      const got = await sheets.sheetsOf(await datasets.get(ds.id), { drawings: list }); assert.equal(got.sheets.length, list.length); const [first, last] = [got.sheets[0], got.sheets[got.sheets.length - 1]]; assert.ok(first.facts.below >= 2, 'the road and the ground from above: ' + first.facts.below); assert.ok(first.facts.fits); assert.ok(near(last.facts.north - first.facts.north, (last.of || list[list.length - 1]).turn - (list[0].turn || 0), 0.01), 'north turns with the sheet');
      // The ground is drawn before the road, or its highest place would hide it.
      const order = first.snaps().filter((x) => !x.cut).map((x) => x.id); const e = (await datasets.ensureOpen(ds.id)).engine; const cls = new Map((await e.exec(`select id, typ from data where id in (${order.join(', ')})`))[0].values.map((r) => [r[0], String(r[1])])); const grounds = order.map((id, i) => (/Geographic|Site/i.test(cls.get(id) || '') ? i : -1)).filter((i) => i >= 0); const road = order.findIndex((id) => /Course|Slab|Pavement/i.test(cls.get(id) || '')); assert.ok(grounds.length && road > Math.max(...grounds), JSON.stringify([...cls]));
      const svg = D.require('viz/plan-sheet').build(first).pages[0]; assert.ok(svg.includes(t('sheetrun.match', { station: '', n: 2 }).split(' ')[0]) && !/NaN|sheetrun\./.test(svg), 'the match line'); assert.ok(first.ifc && first.ifc.target_view === 'PLAN_VIEW' && first.ifc.target_scale === 200); assert.ok(Math.abs(first.ifc.camera.ref_direction[1]) < 0.2);
      const second = D.require('viz/plan-sheet').build(got.sheets[1]).pages[0]; assert.ok(second.includes('>0/050<') && !second.includes('>0/060<'), 'no station word under the match line at 0/060,8');
      const steps = (await sheets.ifcStepsOf(await datasets.get(ds.id), { drawings: list })).steps.filter((s) => s.tool === 'create_drawing'); assert.equal(new Set(steps.map((s) => s.args.name)).size, list.length);
      return 'ok';
    } finally { if (form) form.dispose(); host.remove(); await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 240000);
})();
