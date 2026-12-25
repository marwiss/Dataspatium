// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a walk through Bearbeta and Visualisera found (P-2132): a plan's areas in the plan's own system (G566), a box plot's lines in
 * the dark theme (G584), a chart's days (G585), the calculation and the numbers in the bars (G586) and a map service that is silent (G587).
 * The dashboard is in model-dashboard, the graph in graph2 and the comprehensive plan's inspector in op-view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');

  test('mends g565: a plan\'s area is reckoned in its own system, as Mät does (G566)', async (assert) => {
    await D.ensure(['bearbeta']); const plan = D.require('data/plan'); const geo = D.require('data/geo'); const measure = D.require('data/measure');
    // 20 × 15 km in SWEREF 99 13 30: 30 000 ha. SWEREF 99 TM makes it 17 ha less.
    const ring = [[130000, 6400000], [150000, 6400000], [150000, 6415000], [130000, 6415000], [130000, 6400000]];
    const g = geo.toWgs84({ type: 'Polygon', coordinates: [ring] }, 'EPSG:3008'); const row = { tema: 'markochvattenanvandning', innehallstyp: 'Grönområde', geometrityp: 'Polygon', geometri: JSON.stringify(g) };
    const own = plan.areaM2(g, 'EPSG:3008'); assert.ok(Math.abs(own - 3e8) < 100, 'the plan\'s own: ' + own);
    assert.equal(own, measure.shape(g, 'EPSG:3008').area, 'as Mät');
    assert.equal(plan.areasByUse([row], 'oversiktsplan', 'EPSG:3008')[0].area, own, 'Ytor per användning');
    const legend = D.require('ui/bearbeta/op-legend').create({ rows: [row], grid: 'EPSG:3008', layerOf: () => '' }).el;
    const said = D.require('ui/i18n').formatNumber(30000) + ' ha'; assert.ok(legend.textContent.includes(said), `${said} in the legend: ${legend.textContent.slice(0, 200)}`);
    return 'ok';
  });

  test('mends g565: a box plot\'s lines have the theme\'s text colour, and a day is written 2025-02-18 (G584, G585)', async (assert) => {
    await D.ensure(['visualisera']); const theme = D.require('viz/theme'); const vegaRender = D.require('viz/vega-render'); const ui = D.require('ui/theme'); const kept = ui.get(); const box = document.createElement('div'); document.body.appendChild(box);
    const items = (view, kind) => { const out = []; (function walk(list, of) { for (const it of list) { if (it.items) walk(it.items, it.marktype || of); else if (of === kind) out.push(it); } })([view.scenegraph().root], null); return out; };
    try {
      ui.set('dark'); const values = [1, 2, 3, 4, 5].map((v) => ({ k: 'a', v, d: '2025-02-18' })); const ink = theme.tokens().text;
      const plot = await vegaRender.embed(box, { data: { values }, mark: 'boxplot', width: 200, height: 200, encoding: { x: { field: 'k', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } } }, { renderer: 'svg' });
      const lines = items(plot.view, 'rule').filter((r) => r.mark && r.mark.role === 'mark'); assert.ok(lines.length >= 2, 'the whiskers'); assert.deepEqual([...new Set(lines.map((r) => r.stroke))], [ink], 'seen in the dark theme'); plot.finalize();
      for (const timeUnit of [undefined, 'yearmonthdate']) {
        const chart = await vegaRender.embed(box, { data: { values }, mark: 'bar', width: 200, height: 200, encoding: { x: Object.assign({ field: 'd', type: 'temporal' }, timeUnit ? { timeUnit } : {}), y: { field: 'v', type: 'quantitative' } } }, { renderer: 'svg' });
        const tip = items(chart.view, 'rect').map((r) => r.tooltip).find((x) => x && typeof x === 'object'); assert.ok(tip && Object.values(tip).some((v) => String(v).trim() === '2025-02-18'), `${timeUnit || 'the day'}: ${JSON.stringify(tip)}`); chart.finalize();
      }
    } finally { ui.set(kept); box.remove(); }
    return 'ok';
  });

  test('mends g565: a number chosen after a text is summed, and only the numbers that have room are written in the bars (G586)', async (assert) => {
    await D.ensure(['visualisera']); const builder = D.require('viz/vega-builder'); const vegaRender = D.require('viz/vega-render');
    const columns = [{ name: 'Byggnad', type: 'text' }, { name: 'Ort', type: 'text' }, { name: 'Varde', type: 'number' }, { name: 'Antal', type: 'integer' }]; const of = (n) => columns.find((c) => c.name === n);
    const none = builder.channel(of('Ort'), {}); const sum = builder.aggregateFor('bar', 'y', of('Varde'), none); assert.equal(sum, 'sum', 'after a text');
    assert.equal(builder.aggregateFor('bar', 'y', of('Antal'), builder.channel(of('Varde'), { aggregate: 'none' })), 'none', 'none chosen for a number stands'); assert.equal(builder.aggregateFor('bar', 'y', of('Antal'), builder.channel(of('Varde'), { aggregate: 'mean' })), 'mean');
    assert.deepEqual([builder.aggregateFor('bar', 'y', of('Ort'), builder.channel(of('Varde'), { aggregate: 'sum' })), builder.aggregateFor('point', 'y', of('Varde')), builder.aggregateFor('bar', 'color', of('Varde'))], ['none', 'none', 'none']);
    // The controls: Y from a text to a number.
    const state = Object.assign(builder.defaultState('bar', columns), { y: none }); let last = state; const el = D.require('ui/viz/vega-controls').create({ columns, state, customSpec: null, onChange: (s) => { last = s; } }).el;
    const pick = /** @type {any} */ (Array.from(el.querySelectorAll('.dm-viz-channel dm-select')).find((s) => /** @type {any} */ (s).value === 'Ort')); pick.value = 'Varde'; pick.dispatchEvent(new Event('change')); assert.equal(last.y && last.y.aggregate, 'sum', 'in the controls');
    const values = Array.from({ length: 60 }, (_, i) => ({ Byggnad: 'Hus ' + (i % 3), Ort: 'o' + (i % 2), Varde: 1000 + i, Antal: i }));
    const texts = async (y, rows, width = 400) => { const spec = builder.toSpec(Object.assign(builder.defaultState('bar', columns), { x: builder.channel(of('Byggnad'), {}), y, color: null, labels: true }), columns, { values: rows }); Object.assign(spec, { width, height: 300 });
      const view = await vegaRender.headless(spec, {}); const out = []; (function walk(list, of2) { for (const it of list) { if (it.items) walk(it.items, it.marktype || of2); else if (of2 === 'text' && it.mark.role === 'mark' && it.text) out.push(String(it.text)); } })([view.scenegraph().root], null); return out; };
    const summed = await texts(builder.channel(of('Varde'), { aggregate: 'sum' }), values); assert.equal(summed.length, 3, 'a sum over each bar: ' + summed.join('|'));
    const raw = await texts(builder.channel(of('Varde'), { aggregate: 'none' }), values); assert.equal(raw.length, 0, 'twenty rows in a bar are not twenty numbers: ' + raw.join('|'));
    const alone = await texts(builder.channel(of('Varde'), { aggregate: 'none' }), values.slice(0, 3)); assert.equal(alone.length, 3, 'one row a bar: ' + alone.join('|'));
    const many = Array.from({ length: 60 }, (_, i) => ({ Byggnad: 'Hus ' + i, Ort: 'o', Varde: 123456 + i, Antal: i })); const narrow = await texts(builder.channel(of('Varde'), { aggregate: 'sum' }), many); assert.equal(narrow.length, 0, 'wider than their bars: ' + narrow.slice(0, 5).join('|'));
    return 'ok';
  });

  test('mends g565: a map service that does not answer is said so, with what to look at (G587)', async (assert) => {
    await D.ensure(['visualisera']); const consent = D.require('platform/consent'); const leaflet = D.require('viz/leaflet'); const fetch = globalThis.fetch;
    consent.setAsker(async () => ({ allow: true, remember: false }));
    try {
      globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
      const err = await leaflet.wmsLayers('https://tyst.example.test/wms').then(() => null, (e) => e); assert.equal(err && err.message, D.t('map.wms.err.silent', { host: 'tyst.example.test' }));
    } finally { globalThis.fetch = fetch; consent.setAsker(null); }
    return 'ok';
  });

  test('mends g565: a column named in another case is the column, in a command, a recipe and a flow, and the rows stay (G641)', async (assert) => {
    await D.ensure(['bearbeta']); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const commands = D.require('data/commands');
    const made = []; const read = async (name) => { const m = await D.require('io/import').run(new File(['kategori;antal\nVägg;3\nDörr;2\n'], 'g641.csv', { type: 'text/csv' }), {}, null, name); made.push(m.id); return m.id; };
    const names = async (id) => (await datasets.columns(id)).map((c) => c.name); const rows = async (id) => (await datasets.query(id)).map((r) => r.slice());
    const params = { column: 'Kategori', name: 'Byggdel' };
    let flow = null; const flows = D.require('data/flows');
    try {
      const a = await read('G641 kommando'); const before = await rows(a);
      const done = await commands.run('apply_operation', { dataset: a, operation: 'rename_column', params: JSON.stringify(params) }, { approve: async () => true });
      assert.ok(done.ok, done.error); assert.deepEqual(await names(a), ['Byggdel', 'antal']); assert.deepEqual(await rows(a), before, 'every row is read');
      const step = (await recipes.steps(a)).find((s) => s.op === 'rename_column'); assert.equal(step.params.column, 'kategori', 'the recipe has the column\'s own name');
      const b = await read('G641 recept'); const replayed = await recipes.replay(b, [{ op: 'rename_column', params }, { op: 'drop_columns', params: { columns: ['ANTAL'] } }]);
      assert.ok(replayed.every((r) => r.ok), JSON.stringify(replayed)); assert.deepEqual(await names(b), ['Byggdel']); assert.deepEqual(await rows(b), before.map((r) => [r[0]]));
      const c = await read('G641 flöde'); flow = await flows.save({ name: 'G641', steps: [{ type: 'command', params: { command: 'apply_operation', args: { dataset: c, operation: 'rename_column', params: JSON.stringify(params) } } }] });
      const ran = await flows.run(flow, {}); assert.ok(ran.ok, JSON.stringify(ran.steps)); assert.deepEqual(await names(c), ['Byggdel', 'antal']); assert.deepEqual(await rows(c), before);
      const wrong = await recipes.apply(c, 'rename_column', { column: 'finns inte', name: 'x' }).then(() => null, (e) => e);
      assert.equal(wrong && wrong.message, D.t('op.err.column', { name: 'finns inte' })); assert.deepEqual(await names(c), ['Byggdel', 'antal'], 'nothing is changed');
    } finally { if (flow) await flows.remove(flow.id).catch(() => {}); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('mends g565: a table whose rows cannot be read says so, until they can (G641)', async (assert) => {
    D.require('ui/components'); const table = /** @type {any} */ (document.createElement('dm-table')); table.style.cssText = 'display:block; width:400px; height:200px;'; document.body.appendChild(table);
    const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 30)); return !!fn(); };
    const columns = [{ key: 'a', label: 'a', type: 'text' }]; const said = () => table.querySelector('[data-table-failed]');
    try {
      table.setData({ columns, rowCount: 2, rowProvider: async (_start, _count, _sort) => { throw new Error('no such column: data.a'); } });
      assert.ok(await until(said), 'said in the table'); assert.equal(said().textContent, D.t('table.failed'));
      table.updateData({ rowProvider: async (_start, _count, _sort) => [['x'], ['y']] });
      assert.ok(await until(() => table.querySelectorAll('.dm-tr').length === 2), 'the rows'); assert.ok(!said(), 'the words are gone');
    } finally { table.remove(); }
    return 'ok';
  });
})();
