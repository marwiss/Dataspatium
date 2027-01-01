// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the empty gallery in Visualisera: it asks for a dataset only when none is chosen (P-3152). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');

  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 40)); } };

  test('viz gallery: the empty gallery names the chosen dataset, and asks for one only when none is chosen (P-3152)', async (assert) => {
    const p = await D.require('tests/person').start(); let id = '';
    try {
      const ds = await D.require('data/datasets').create({ name: 'Rum i kvarnen', columns: [{ name: 'rum', type: 'text' }], rows: [['Kök']] }); id = ds.id;
      const store = p.shell.store;
      await waitFor(() => store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the dataset listed');
      assert.equal((await D.require('viz/charts').list()).length, 0, 'no saved charts');
      store.set({ selectedId: id }); p.shell.activate('visualisera');
      const text = () => { const el = p.root.querySelector('.dm-center [data-viz-gallery] .dm-view-body'); return el ? String(el.textContent) : ''; };
      await waitFor(() => text(), 15000, 'the empty gallery');
      assert.ok(!text().includes(t('viz.gallery.empty')), 'does not ask for the dataset that is chosen: ' + text());
      assert.ok(text().includes(t('viz.gallery.empty.chosen', { name: 'Rum i kvarnen' })) && text().includes(t('viz.new')), text());
      store.set({ selectedId: null }); await waitFor(() => text().includes(t('viz.gallery.empty')), 5000, 'asked for when none is chosen');
      store.set({ selectedId: id }); await waitFor(() => text().includes('Rum i kvarnen'), 5000, 'and named again');
    } finally { await p.leave(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('viz gallery: the empty gallery shows the charts that fit the chosen dataset, and one press opens one (X1, F868 a)', async (assert) => {
    const p = await D.require('tests/person').start(); const datasets = D.require('data/datasets'); const made = /** @type {any[]} */ ([]);
    try {
      for (const [name, tal] of [['Rum ett', 'yta'], ['Rum två', 'pris']]) made.push(await datasets.create({ name, columns: [{ name: 'rum', type: 'text' }, { name: tal, type: 'number' }], rows: [['Kök', 12], ['Sal', 30]] }));
      await p.shell.reloadDatasets(); const store = p.shell.store; store.set({ selectedId: made[0].id }); p.shell.activate('visualisera');
      const offered = (/** @type {string} */ value) => Array.from(p.root.querySelectorAll('.dm-center .dm-suggest')).find((x) => String(x.textContent).includes(t('viz.suggest.each', { value, by: 'rum' })));
      const first = /** @type {any} */ (await waitFor(() => offered('yta'), 15000, 'the suggestions')); await waitFor(() => first.querySelector('img'), 20000, 'its picture'); assert.ok(!document.querySelector('dialog[open]'), 'no dialog');
      assert.equal(p.root.querySelectorAll('.dm-center [variant="primary"]').length, 0, 'the suggestions are what is next'); assert.ok(String(p.root.querySelector('.dm-center .dm-view-body')?.textContent).includes(t('viz.new')), 'the other kinds are still there');
      store.set({ selectedId: made[1].id }); await waitFor(() => offered('pris') && !offered('yta'), 15000, 'those of the other dataset'); store.set({ selectedId: null }); await waitFor(() => !p.root.querySelector('.dm-center .dm-suggest'), 5000, 'none with nothing chosen');
      store.set({ selectedId: made[0].id }); /** @type {any} */ (await waitFor(() => offered('yta'), 15000, 'the suggestions again')).click(); await waitFor(() => p.root.querySelector('.dm-center [data-chart-frame="vega"] .dm-chart-preview canvas'), 20000, 'the chart');
    } finally { await p.leave(); for (const d of made) await datasets.remove(d.id).catch(() => {}); }
    return 'ok';
  }, 90000);

  const dialog = () => /** @type {any} */ (document.querySelector('dialog[open]')); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  test('viz gallery: a chart that is in a dashboard says so before it is removed, and a filter that leaves no row says that and no count (P-3223)', async (assert) => {
    await D.ensure(['visualisera']); const p = await D.require('tests/person').start(); const charts = D.require('viz/charts'); const dashboards = D.require('viz/dashboards'); let id = ''; const kept = /** @type {any[]} */ ([]); let dash = null;
    try {
      const datasets = D.require('data/datasets'); const ds = await datasets.create({ name: 'Rum i kvarnen', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'integer' }], rows: [['Kök', 12], ['Sal', 30]] }); id = ds.id; const cols = await datasets.columns(id); const builder = D.require('viz/vega-builder');
      await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the dataset listed');
      for (const [name, filters] of /** @type {[string, any[]][]} */ ([['Med', []], ['Utan', [{ field: 'rum', op: '=', value: 'Vind' }]]])) { const c = charts.create('vega', ds, name); c.vega.state = Object.assign(builder.defaultState('bar', cols), { filters }); kept.push(await charts.save(c)); }
      dash = await dashboards.save(Object.assign(dashboards.create('Kvarnens tavla'), { items: [{ chartId: kept[0].id, span: 1 }] })); p.shell.activate('visualisera');
      for (const [i, used] of /** @type {[number, boolean][]} */ ([[0, true], [1, false]])) {
        p.shell.store.set({ openChartId: kept[i].id }); const gone = /** @type {any} */ (await waitFor(() => { const x = p.root.querySelector('.dm-center .dm-view-title'); return x && x.textContent.includes(kept[i].name) && p.root.querySelector('.dm-toolrow [data-chart-tool="delete"] button'); }, 15000, kept[i].name));
        if (used) await waitFor(() => p.root.querySelector('.dm-chart-preview canvas'), 20000, 'drawn');
        else { await waitFor(() => p.root.querySelector('.dm-chart-preview').textContent.includes(t('viz.err.norows')), 20000, 'told that no row is left'); assert.equal(p.root.querySelector('.dm-viz-main > .dm-help').textContent, '', 'no count under it'); assert.ok(!p.root.querySelector('.dm-chart-preview .dm-error'), 'and no fault'); }
        gone.click(); await waitFor(dialog, 5000, 'asked first'); assert.equal(dialog().textContent.includes(t('viz.delete.used', { names: 'Kvarnens tavla' })), used, dialog().textContent); dialog().close(); await wait(200);
      }
      assert.equal((await charts.list()).filter((/** @type {any} */ c) => kept.some((k) => k.id === c.id)).length, 2, 'closing the question removes nothing');
    } finally { await p.leave(); if (dash) await dashboards.remove(dash.id).catch(() => {}); for (const c of kept) await charts.remove(c.id).catch(() => {}); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('viz gallery: a press on a card opens its chart, the rest is in its menu, and the inspector makes way meanwhile (V6)', async (assert) => {
    await D.ensure(['visualisera']); const p = await D.require('tests/person').start(); const charts = D.require('viz/charts'); const datasets = D.require('data/datasets'); let id = ''; let chart = /** @type {any} */ (null); const wide = !matchMedia('(max-width: 1099px)').matches;
    try {
      const ds = await datasets.create({ name: 'Rum i kvarnen', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'integer' }], rows: [['Kök', 12], ['Sal', 30]] }); id = ds.id; await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the dataset listed');
      chart = charts.create('vega', ds, 'Ytorna'); chart.vega.state = D.require('viz/vega-builder').defaultState('bar', await datasets.columns(id)); chart = await charts.save(chart);
      const right = () => p.shell.el.getAttribute('data-right'); const before = right(); await p.shell.activate('visualisera');
      const q = (/** @type {string} */ sel) => /** @type {any} */ (p.root.querySelector(sel)); const card = () => q(`.dm-center [data-gallery-card="${chart.id}"]`); await waitFor(card, 15000, 'the card');
      const shut = () => assert.equal(right(), 'closed', 'nothing in the inspector, and it makes way'); shut(); assert.equal(card().querySelectorAll('button').length, 2, 'the name and the menu'); assert.ok(card().querySelector('[data-gallery-open]').tabIndex >= 0, 'opened by the keys too');
      const pick = async (/** @type {string} */ what) => { card().querySelector('[data-gallery-more] button').click(); const item = /** @type {any} */ (await waitFor(() => document.querySelector(`[data-menu-item="${what}"]`), 5000, what)); item.click(); await waitFor(dialog, 15000, 'the dialog of ' + what); assert.ok(card(), 'the card stands: the menu opens no chart'); dialog().close(); await wait(200); };
      await pick('export'); await pick('delete'); assert.ok((await charts.list()).some((/** @type {any} */ c) => c.id === chart.id), 'asked first');
      card().querySelector('.dm-gallery-body').click(); await waitFor(() => q('.dm-center .dm-chart-preview canvas'), 20000, 'the chart opened by its picture'); assert.equal(right(), before, 'the inspector as it was'); if (wide) assert.equal(before, 'open');
      q('.dm-left [data-viz-gallery]').click(); await waitFor(card, 10000, 'the gallery again'); shut();
      if (wide) { // The person's own choice stands: turned on in the gallery, then off.
        const toggle = () => p.shell.togglePanel('right'); toggle(); assert.equal(right(), 'open'); toggle(); card().querySelector('[data-gallery-open]').click(); await waitFor(() => !card(), 10000, 'the chart'); await wait(300); assert.equal(right(), 'closed', 'closed by the person, and stays so'); toggle(); q('.dm-left [data-viz-gallery]').click(); await waitFor(card, 10000, 'the gallery once more'); shut();
        await p.shell.activate('hantera'); assert.equal(right(), 'open', 'and another mode has its own');
      }
    } finally { await p.leave(); if (chart) await charts.remove(chart.id).catch(() => {}); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('viz types: one list of what can be drawn, and the columns, titles and filters go along to a ready-made chart and back (V4)', async (assert) => {
    await D.ensure(['visualisera']); const types = D.require('viz/chart-types'); const builder = D.require('viz/vega-builder'); const columns = [{ name: 'rum', type: 'text' }, { name: 'plan', type: 'text' }, { name: 'hyra', type: 'number' }, { name: 'area', type: 'number' }];
    const ids = (/** @type {any} */ o) => types.list(o).map((/** @type {any} */ x) => x.value); const plain = ids({ value: 'bar' });
    assert.deepEqual(plain.filter((/** @type {string} */ x) => /^(map|pointmap)$|:/.test(x)), ['d3:lollipop', 'd3:slopegraph', 'd3:pyramid'], 'no map without a place'); assert.deepEqual(ids({ value: 'bar', located: true }).slice(-2), ['map:map', 'map:pointmap']);
    assert.ok(!ids({ value: 'bar', located: true, others: false }).some((/** @type {string} */ x) => x.includes(':')), 'the builder\'s alone'); assert.ok(ids({ value: 'pointmap', located: true }).includes('pointmap') && !ids({ value: 'map', located: true }).includes('map:map'), 'a map drawn by the builder before keeps its types');
    const filters = [{ field: 'plan', op: '=', value: '1' }]; const chart = { id: 'a', name: 'Ytor', kind: 'vega', datasetId: 'x', options: {}, vega: { type: 'bar', state: Object.assign(builder.defaultState('bar', columns), { x: builder.channel(columns[1]), y: builder.channel(columns[3], { aggregate: 'sum' }), title: 'Area', filters }), customSpec: null } };
    const rank = types.to(chart, 'd3:lollipop', columns); assert.deepEqual([rank.id, rank.kind, rank.vega, rank.d3.params.category, rank.d3.params.value, rank.d3.params.title, rank.options.filters], ['a', 'd3', undefined, 'plan', 'area', 'Area', filters]); assert.equal(chart.kind, 'vega', 'the one given is as it was');
    const back = types.to(rank, 'line', columns); assert.deepEqual([back.kind, back.d3, back.vega.state.type, back.vega.state.y.field, back.vega.state.title, back.vega.state.filters, back.options.filters], ['vega', undefined, 'line', 'area', 'Area', filters, undefined]); assert.equal(types.to(rank, 'bar', columns).vega.state.x.field, 'plan');
    assert.deepEqual([types.to(chart, 'map:map', columns).kind, types.to(chart, 'map:map', columns).map], ['map', null]);
    return 'ok';
  });

  test('viz types: Rangordning is two presses away in an open chart, a map is offered only where there is a place, and Ångra goes back (V4)', async (assert) => {
    await D.ensure(['visualisera']); const p = await D.require('tests/person').start(); const charts = D.require('viz/charts'); const datasets = D.require('data/datasets'); const made = /** @type {any[]} */ ([]); const q = (/** @type {string} */ sel) => /** @type {any} */ (p.root.querySelector(sel));
    try {
      made.push(await datasets.create({ name: 'Rum utan läge', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'number' }], rows: [['Kök', 12], ['Sal', 30]] }));
      made.push(await datasets.create({ name: 'Platser', columns: [{ name: 'namn', type: 'text' }, { name: 'latitude', type: 'number' }, { name: 'longitude', type: 'number' }, { name: 'antal', type: 'number' }], rows: [['A', 55.7, 13.2, 3], ['B', 55.8, 13.3, 5]] })); await p.shell.reloadDatasets();
      const kinds = async (/** @type {any} */ ds) => { p.shell.store.set({ selectedId: ds.id }); await p.shell.activate('visualisera'); (await waitFor(() => q('.dm-left [data-course="new-chart"] button'), 10000, 'Nytt diagram')).click(); await waitFor(() => document.querySelector('dialog .dm-op-tile[data-kind="vega"]'), 10000, 'the dialog'); return Array.from(document.querySelectorAll('dialog .dm-op-tile'), (/** @type {any} */ x) => x.dataset.kind); };
      const pick = () => /** @type {any} */ (document.querySelector('dialog .dm-op-tile[data-kind="vega"]')).click(); const field = () => q('.dm-right .dm-viz-controls [data-viz-field="type"]'); const set = (/** @type {string} */ v) => { const f = field(); f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })); }; const has = (/** @type {string} */ v) => field().options.some((/** @type {any} */ o) => o.value === v);
      const without = await kinds(made[0]); assert.ok(!without.includes('d3') && !without.includes('map'), without.join(', ')); pick(); await waitFor(() => field() && q('.dm-chart-preview canvas'), 20000, 'drawn'); assert.ok(has('d3:lollipop') && !has('map:map') && !has('map'), 'only what can be drawn');
      // Each type has its symbol, in the field and in the list, and the list is worked by the keys (Martin 2027-01-01).
      const face = field().querySelector('.dm-select-face'); assert.equal(face.querySelectorAll('dm-icon[name]').length, 2, 'the symbol and the arrow'); assert.equal(face.textContent.trim(), field().options.find((/** @type {any} */ o) => o.value === field().value).label);
      face.focus(); face.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); const menu = /** @type {any} */ (document.querySelector('.dm-menu')); const rows = /** @type {any[]} */ (Array.from(menu.querySelectorAll('.dm-menu-item')));
      assert.equal(rows.length, field().options.length); assert.ok(rows.every((x) => x.querySelector('dm-icon[name]')), 'every type with a symbol'); assert.equal(document.activeElement && document.activeElement.getAttribute('data-menu-item'), field().value, 'the one chosen in hand'); assert.equal(face.getAttribute('aria-expanded'), 'true');
      const was = field().value; const other = was === 'line' ? 'area' : 'line'; menu.querySelector(`[data-menu-item="${other}"]`).click(); await waitFor(() => field() && field().value === other, 5000, 'another type by its row'); assert.ok(!document.querySelector('.dm-menu'), 'the list closed');
      set('d3:lollipop'); await waitFor(() => q('.dm-center [data-chart-frame="d3"] .dm-chart-preview svg'), 20000, 'the ranking'); assert.equal(field().value, 'd3:lollipop'); await waitFor(() => q('[data-chart-saved]').textContent === t('viz.saved.now'), 20000, 'saved by itself'); assert.equal((await charts.list(made[0].id))[0].kind, 'd3');
      set('bar'); await waitFor(() => q('.dm-center [data-chart-frame="vega"] .dm-chart-preview canvas'), 20000, 'bars'); await waitFor(() => q('[data-chart-saved]').textContent === t('viz.saved.now'), 20000, 'saved'); q('[data-chart-undo] button').click(); await waitFor(() => q('.dm-center [data-chart-frame="d3"]') && field().value === 'd3:lollipop', 20000, 'Ångra goes back to the ranking');
      assert.ok((await kinds(made[1])).includes('map'), 'a map where there is a place'); pick(); await waitFor(() => field() && has('map:pointmap'), 20000, 'and among the types'); set('map:pointmap'); await waitFor(() => q('.dm-center [data-chart-frame="map"]'), 20000, 'the map itself'); await waitFor(() => q('[data-chart-saved]').textContent === t('viz.saved.now'), 20000, 'the map saved');
      const old = charts.create('vega', made[1], 'Gammal karta'); old.vega.state = D.require('viz/vega-builder').defaultState('pointmap', await datasets.columns(made[1].id)); old.vega.state.basemap = 'none'; const keptOld = await charts.save(old); p.shell.store.set({ openChartId: keptOld.id }); await waitFor(() => q('.dm-center [data-chart-frame="vega"] .dm-chart-preview canvas') && field() && field().value === 'pointmap', 20000, 'a map kept from before opens as before');
    } finally { for (const d of document.querySelectorAll('dialog[open]')) /** @type {any} */ (d).close(); await p.leave(); for (const d of made) { for (const c of await charts.list(d.id)) await charts.remove(c.id); await datasets.remove(d.id).catch(() => {}); } }
    return 'ok';
  }, 150000);

  test('viz gallery: a model\'s drawings only looked at are left without a question, and changed ones are kept (P-3223)', async (assert) => {
    const p = await D.require('tests/person').start(); let id = ''; const charts = D.require('viz/charts'); const mine = async () => (await charts.list()).filter((/** @type {any} */ c) => c.datasetId === id);
    try {
      const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'hus.ifc'), { format: 'model' }, null, 'Kvarnens hus'); id = ds.id;
      const open = async () => {
        p.shell.store.set({ selectedId: id, openModelDrawings: { datasetId: id } }); p.shell.activate('visualisera');
        const view = /** @type {any} */ (await waitFor(() => p.root.querySelector('.dm-right .dm-viz-side [data-model-view]'), 30000, 'the drawings')); assert.equal(view.value, 'drawings');
        await waitFor(() => p.root.querySelector('.dm-center .dm-chart-preview img, .dm-center .dm-chart-preview svg, .dm-center .dm-model-preview img, .dm-center .dm-model-preview svg'), 60000, 'drawn'); await wait(500); return view;
      };
      const away = () => /** @type {any} */ (p.root.querySelector('.dm-left [data-viz-gallery]')).click();
      await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the model listed');
      await open(); away(); await waitFor(() => dialog() || p.root.querySelector('.dm-center [data-viz-gallery]'), 10000, 'the gallery'); assert.ok(!dialog(), 'nothing asked'); assert.equal((await mine()).length, 0, 'nor kept');
      const view = await open(); view.value = view.options.find((/** @type {any} */ o) => o.value !== 'drawings').value; view.dispatchEvent(new Event('change')); await wait(300);
      away(); await waitFor(() => dialog() || p.root.querySelector('.dm-center [data-viz-gallery]'), 10000, 'an answer'); assert.ok(!dialog(), 'nothing asked'); assert.equal((await mine()).length, 1, 'a change is kept');
    } finally { await p.leave(); if (id) { for (const c of await mine()) await charts.remove(c.id); await D.require('data/datasets').remove(id).catch(() => {}); } }
    return 'ok';
  }, 150000);
})();
