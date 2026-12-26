// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a model's ready dashboard (P-431; viz/model-dashboard): the charts of a house and their figures, a part added when it has
 * got figures, the person's order kept when it is made again, and the button in Visualisera. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); }
  }

  test('model dashboard: ready charts of a house, read again without losing the person\'s order, and offered in Visualisera (P-431)', async (assert) => {
    await D.ensure(['visualisera']);
    const md = D.require('viz/model-dashboard'); const datasets = D.require('data/datasets'); const dashboards = D.require('viz/dashboards'); const charts = D.require('viz/charts'); const t = D.t;
    const made = []; let dash = null; let shell = /** @type {any} */ (null);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root);
      // Two walls with quantities: one with a net and a gross volume, of which the net counts, and one with only the gross.
      const text = D.require('tests/house-fixture').house().text; const end = text.lastIndexOf('ENDSEC;'); const walls = Array.from(text.matchAll(/#(\d+)\s*=\s*IFCWALL\(/g), (m) => m[1]);
      const id = (n) => '0mdash' + String(n).padStart(16, '0');
      const lines = [`#9001=IFCQUANTITYVOLUME('GrossVolume',$,$,5.,$);`, `#9002=IFCQUANTITYVOLUME('NetVolume',$,$,4.,$);`, `#9003=IFCQUANTITYVOLUME('GrossVolume',$,$,2.5,$);`,
        `#9004=IFCELEMENTQUANTITY('${id(4)}',$,'Qto_WallBaseQuantities',$,$,(#9001,#9002));`, `#9005=IFCELEMENTQUANTITY('${id(5)}',$,'Qto_WallBaseQuantities',$,$,(#9003));`,
        `#9006=IFCRELDEFINESBYPROPERTIES('${id(6)}',$,$,$,(#${walls[0]}),#9004);`, `#9007=IFCRELDEFINESBYPROPERTIES('${id(7)}',$,$,$,(#${walls[1]}),#9005);`];
      const ds = await D.require('io/import').run(new File([text.slice(0, end) + lines.join('\n') + '\n' + text.slice(end)], 'hus.ifc'), { format: 'model' }, null, 'Hus');
      made.push(ds.id);
      assert.ok(md.fits(ds) && !md.fits({ kind: 'table' }) && !md.fits({ kind: 'model', model: { format: 'dxf', elements: 3 } }) && !md.fits(null), 'IFC models with elements');
      const got = await md.figures(ds);
      assert.ok(Math.abs(got.nta.reduce((n, x) => n + x[1], 0) - 78) < 0.5, 'the rooms\' floors by storey: ' + JSON.stringify(got.nta));
      assert.deepEqual(got.volumes, [['IfcWall', 6.5]], 'each wall once, the net volume first');
      assert.deepEqual([got.findings, got.climate], [[], []], 'nothing made up');

      const first = await md.make(ds); dash = first.dash; made.push(dash.figuresId);
      // Building parts only: rooms, storeys and the building are places (P-2987). One made before gets it too, but a person's own condition stays.
      const conditions = async () => Object.fromEntries((await dashboards.resolveCharts(dash)).map(({ chart }) => [chart.modelDash, (chart.vega.state.filters || []).map((x) => x.field + x.op + (x.value || ''))]).filter((x) => ['classes', 'storeys'].includes(x[0])));
      assert.deepEqual(await conditions(), { classes: ['kategori=byggdel'], storeys: ['vaningnotempty', 'kategori=byggdel'] });
      const classes = await charts.get(dash.items[0].chartId); const refilter = async (filters) => { classes.vega.state.filters = filters; await charts.save(classes); await md.make(ds); return (await charts.get(classes.id)).vega.state.filters; };
      assert.deepEqual([(await refilter([])).length, (await refilter([{ field: 'typ', op: '=', value: 'IfcWall' }]))[0].value], [1, 'IfcWall']); await refilter([]);
      assert.ok(!first.renewed && first.missing.includes('findings') && !first.missing.includes('nta'), JSON.stringify(first.missing));
      const names = async (d) => (await dashboards.resolveCharts(d)).map((x) => x.chart.name);
      const before = await names(dash);
      assert.deepEqual(before.slice(0, 3), [t('modeldash.classes'), t('modeldash.storeys'), t('modeldash.nta')], before.join(', '));
      const vizData = D.require('viz/render');
      for (const { chart } of await dashboards.resolveCharts(dash)) {
        const svg = await (await vizData.toBlob(chart, 'svg', { width: 400, height: 240 })).text();
        assert.ok(/<svg/.test(svg) && /class="mark-rect[^"]*"[^>]*><path/.test(svg), chart.name + ' has bars');
      }

      // The person turns the order round and takes one away; validated since, the model gets its findings, once.
      const taken = dash.items[0]; dash.items = dash.items.slice(1).reverse(); dash.name = 'Min'; await dashboards.save(dash);
      await D.require('data/ifc-validation').record(ds.id, 'schema', { findings: 3, express: true });
      const second = await md.make(ds);
      assert.ok(second.renewed && second.dash.id === dash.id && second.dash.figuresId === dash.figuresId && second.dash.name === 'Min', 'the same dashboard');
      assert.deepEqual(await names(second.dash), before.slice(1).reverse().concat(t('modeldash.findings')), 'the order kept, what was taken away stays away, and the findings last');
      const { engine } = await datasets.ensureOpen(dash.figuresId);
      assert.equal(Number((await engine.exec("select varde from data where del = 'findings'"))[0].values[0][0]), 3);
      const third = await md.make(ds); assert.equal(third.dash.items.length, second.dash.items.length, 'nothing twice');
      assert.equal((await dashboards.list()).filter((d) => d.modelId === ds.id).length, 1);
      await charts.remove(taken.chartId);

      // A click on a storey's bar narrows the charts whose data have storeys, said in words, and a chart that it leaves alone says so (G588).
      const heard = []; const board = D.require('ui/viz/dashboard-view').create({ dashboard: third.dash, onOpenChart() {}, onDeleted() {}, onChange: () => heard.push(1), log() {} }); root.appendChild(board.el);
      try {
        await board.start(); await waitFor(() => board.rendered() === third.dash.items.length, 60000, 'the charts');
        const all = await dashboards.resolveCharts(third.dash); const storeys = all.find((x) => x.chart.name === t('modeldash.storeys')).chart; const seen = heard.length;
        const quiet = () => board.el.querySelectorAll('[data-dash-not-narrowed]').length; const facts = () => board.inspector()[0].content.pop().items.map((x) => x.value);
        assert.equal(quiet(), 0, 'nothing chosen');
        await board.pick(storeys, { vaning: 'Plan 1' }); const word = t('colname.vaning');
        await waitFor(() => board.el.querySelector('.dm-cross-filter dm-badge'), 5000, 'the choice'); const badge = board.el.querySelector('.dm-cross-filter dm-badge');
        assert.equal(badge.getAttribute('text') || badge.textContent, t('dash.cross.active', { column: word, value: 'Plan 1' }));
        assert.ok(facts().some((v) => String(v).includes(`${word} = Plan 1`)), 'counted in the inspector: ' + JSON.stringify(facts())); assert.ok(heard.length > seen, 'which is told');
        assert.equal(quiet(), all.filter((x) => x.chart.datasetId === third.dash.figuresId).length, 'the charts of the figures say that the choice is not for them'); assert.ok(quiet() > 0 && quiet() < all.length);
        await board.pick(storeys, { vaning: 'Plan 1' }); assert.equal(quiet(), 0, 'the same bar again takes it away');
      } finally { board.destroy(); board.el.remove(); }

      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('visualisera');
      const button = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-dashboard]'), 20000, 'the button'));
      (button.querySelector('button') || button).click();
      await waitFor(() => { const x = root.querySelector('[data-dashboard]'); return x && x.textContent.includes('Min') && x.querySelectorAll('.dm-dashboard-grid article').length === third.dash.items.length; }, 60000, 'the dashboard open');
    } finally {
      // The open dashboard notices that its charts go and saves itself, after it was removed: it is left first.
      if (shell) { await shell.activate('hantera'); await new Promise((r) => setTimeout(r, 100)); }
      root.remove(); D.require('viz/model-draw').clearCache();
      for (const d of (await dashboards.list()).filter((x) => made.includes(x.modelId))) { for (const it of d.items) await charts.remove(it.chartId); await dashboards.remove(d.id); }
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();
