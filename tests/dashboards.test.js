// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for dashboards (model, shared filters, live view, HTML/JSON/PowerPoint export) and the workspace files. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const charts = D.require('viz/charts');
  const dashboards = D.require('viz/dashboards');
  const dashboardView = D.require('ui/viz/dashboard-view');
  const builder = D.require('viz/vega-builder');
  const render = D.require('viz/render');
  const workspace = D.require('data/workspace');
  const zip = D.require('platform/storage/zip');
  const created = []; const chartIds = []; const dashIds = [];
  function waitFor(fn, ms, what) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      (function tick() { let v; try { v = fn(); } catch (_e) { v = null; } if (v) return resolve(v); if (performance.now() - t0 > ms) return reject(new Error('timeout: ' + what)); setTimeout(tick, 100); })();
    });
  }

  test('dashboards: charts, shared filters, live view, exports and workspace files', async (assert) => {
    const csv = 'kommun;lan;ar;befolkning\nStockholm;Stockholms län;2023;980000\nStockholm;Stockholms län;2024;984748\nMalmö;Skåne län;2023;360000\nMalmö;Skåne län;2024;362133\nLund;Skåne län;2023;128000\nLund;Skåne län;2024;130000\n';
    const meta = await importer.run(new File([csv], 'dash.csv', { type: 'text/csv' }), {}, null, 'Dashboardtest');
    created.push(meta.id);
    const columns = await datasets.columns(meta.id);
    const c1 = charts.create('vega', meta, 'Befolkning per kommun'); c1.vega.state = builder.defaultState('bar', columns);
    const c2 = charts.create('vega', meta, 'Befolkning per år'); c2.vega.state = builder.defaultState('line', columns);
    const s1 = await charts.save(c1); const s2 = await charts.save(c2);
    chartIds.push(s1.id, s2.id);
    let dash = await dashboards.save(Object.assign(dashboards.create('Testpanel'), { items: [{ chartId: s1.id, span: 2 }, { chartId: s2.id, span: 1 }], filters: [{ column: 'lan' }] }));
    dashIds.push(dash.id);
    assert.equal(dash.columns, 2);
    assert.ok((await dashboards.list()).some((d) => d.id === dash.id), 'listed');
    const shared = await dashboards.sharedColumns(dash);
    assert.ok(shared.some((c) => c.name === 'lan') && shared.some((c) => c.name === 'kommun') && shared.some((c) => c.name === 'ar'), JSON.stringify(shared));
    assert.deepEqual(dashboards.toExtraFilters({ lan: 'Skåne län', kommun: '' }), [{ field: 'lan', op: '=', value: 'Skåne län' }]);

    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; width:1200px;';
    document.body.appendChild(host);
    const opened = []; const view = dashboardView.create({ dashboard: dash, onOpenChart: (c) => opened.push(c), onDeleted: () => {}, log: () => {} });
    host.appendChild(view.el);
    try {
      await view.start();
      await waitFor(() => view.rendered() === 2, 20000, 'two charts rendered');
      assert.equal(host.querySelectorAll('.dm-dashboard-filters dm-select').length, 1, 'one filter select');
      assert.equal(host.querySelectorAll('.dm-dashboard-grid article').length, 2);
      assert.deepEqual(Array.from(host.querySelectorAll('.dm-dashboard-grid article'), (x) => [x.querySelectorAll('dm-menu-button').length, x.querySelectorAll('dm-button').length]), [[1, 0], [1, 0]], 'one button on each card (V2, F868 a)');
      host.querySelector('.dm-dashboard-grid [data-dash-open]').click(); assert.equal(opened.length, 1, 'its name opens the chart');
      view.setFilter('lan', 'Skåne län');
      await waitFor(() => view.rendered() === 2, 20000, 're-rendered with the filter');
      assert.deepEqual(view.filters(), [{ field: 'lan', op: '=', value: 'Skåne län' }]);
      const prep = await render.prepareVega(s1, { extraFilters: view.filters() });
      assert.equal(prep.data.rows.length, 4, 'only the four Skåne rows reach the chart: ' + JSON.stringify(prep.data.rows));
      assert.ok(prep.data.rows.every((r) => r.kommun === 'Malmö' || r.kommun === 'Lund'), 'filter applied to the rows');
      // A wider chart is saved even though the grid is drawn again at once.
      const real = window.matchMedia; // the run at 768 has a page just under 760
      const wider = () => { window.matchMedia = /** @type {any} */ (() => ({ matches: false })); try { /** @type {any} */ (host.querySelector('.dm-dashboard-grid [data-dash-item]')).items().find((/** @type {any} */ x) => x.id === 'wider').onSelect(); } finally { window.matchMedia = real; } };
      const spanOf = async () => (await dashboards.get(dash.id)).items[0].span; const before = await spanOf();
      // Below 760 px every chart has the whole width, so the menu has no such choice there.
      const ids = () => /** @type {any} */ (host.querySelector('.dm-dashboard-grid [data-dash-item]')).items().map((/** @type {any} */ x) => x.id);
      for (const [narrow, want] of [[true, ['open', 'up', 'down', 'remove']], [false, ['open', 'wider', 'up', 'down', 'remove']]]) { window.matchMedia = /** @type {any} */ ((/** @type {string} */ q) => ({ matches: /759px/.test(q) && narrow })); try { assert.deepEqual(ids(), want); } finally { window.matchMedia = real; } }
      wider();
      let after = before; for (let i = 0; i < 100 && after === before; i++) { await new Promise((r) => setTimeout(r, 50)); after = await spanOf(); }
      assert.ok(after !== before, 'the width is saved');
      wider();
      // A choice in one chart is seen there, and a chart it leaves without rows says so (L33).
      const marked = await render.prepareVega(s1, { marked: { column: 'kommun', value: 'Lund' } });
      assert.equal(marked.spec.encoding.opacity.condition.test, 'datum["kommun"] === "Lund"');
      view.setFilter('lan', 'Finns inte');
      await waitFor(() => Array.from(host.querySelectorAll('.dm-chart-preview .dm-help')).filter((el) => el.textContent === D.require('ui/i18n').t('viz.err.norows')).length === 2, 20000, 'said in both charts');
      view.setFilter('lan', 'Skåne län');
      const right = view.inspector();
      assert.ok(right.length === 1 && right[0].content.length === 4 && !right[0].title, 'the inspector\'s one part, without a heading (F589)');
    } finally { view.destroy(); host.remove(); }

    const html = await (await dashboards.toHtml(dash, { extraFilters: [{ field: 'lan', op: '=', value: 'Skåne län' }], generatedText: 'Test', filtersLabel: 'Filter:' })).text();
    assert.ok(html.includes('<title>Testpanel</title>'), 'title');
    assert.equal((html.match(/<svg/g) || []).length, 2, 'two inline svgs');
    assert.ok(html.includes('Filter: lan = Skåne län'), 'filters in the meta line');

    const json = await dashboards.exportJson(dash);
    const parsed = JSON.parse(json);
    assert.equal(parsed.format, 'dataspatium-dash/1');
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[0].chart.format, 'dataspatium-viz/1');
    await charts.remove(s2.id); chartIds.splice(chartIds.indexOf(s2.id), 1);
    const imported = await dashboards.importJson(json);
    dashIds.push(imported.id);
    assert.equal(imported.items.length, 2);
    const recreated = (await charts.list()).find((c) => c.name === 'Befolkning per år');
    assert.ok(recreated, 'the missing chart is recreated from the file');
    chartIds.push(recreated.id);
    assert.equal(imported.items[0].chartId, s1.id, 'the existing chart is matched by name');

    const deck = await dashboards.toPptx(imported, {});
    assert.equal(deck.count, 2);
    assert.ok(deck.blob.size > 10000, 'pptx size ' + deck.blob.size);
    const entries = await zip.readZip(deck.blob);
    const slides = Object.keys(entries).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p));
    assert.equal(slides.length, 3, 'title slide + two charts: ' + slides.join(','));
    assert.ok(Object.keys(entries).some((p) => /^ppt\/media\/image/.test(p)), 'images embedded');
    assert.ok(Object.keys(entries).includes('[Content_Types].xml'));

    const { files } = await workspace.collect({ datasetIds: [] });
    assert.ok(files[`dashboards/${imported.id}.dash.json`], 'dashboard file in the workspace');
    return `${slides.length} slides, ${deck.blob.size} bytes`;
  }, 120000);

  test('dashboards: a picture collection is a chart of its own: thumbnails in a grid, newest first, filtered with the dashboard, and embedded in the exports', async (assert) => {
    const dsFiles = D.require('data/dataset-files');
    const images = D.require('io/importers/images');
    const png = async (color) => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 40, 30); return new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); };
    const names = images.COLUMNS.map((c) => c.name);
    const row = (fil, datum, kamera, beskrivning) => names.map((n) => ({ fil, datum, kamera, beskrivning, typ: 'image/png' }[n] === undefined ? null : { fil, datum, kamera, beskrivning, typ: 'image/png' }[n]));
    const list = [['a.png', '2026-05-01T10:00:00', 'Telefon 1', 'Fasad <norr>'], ['b.png', '2026-05-03T10:00:00', 'Telefon 2', 'Tak'], ['c.png', '2026-05-02T10:00:00', 'Telefon 1', 'Grund']];
    const files = [];
    for (const [i, [fil]] of list.entries()) files.push({ name: fil, kind: 'thumb', type: 'image/png', bytes: await png(['#c00', '#0c0', '#00c'][i]) });
    const meta = await dsFiles.createDataset({ name: 'Besiktningsbilder', kind: 'images', columns: images.COLUMNS, rows: list.map((x) => row(...x)), files, meta: { images: { count: 3 } } });
    created.push(meta.id);
    assert.equal(D.require('data/kinds').of(meta).chart, 'pictures', 'the chart a picture collection suggests');
    const chart = charts.create('pictures', meta, 'Senaste bilderna');
    chart.pictures.caption = 'beskrivning';
    const box = document.createElement('div');
    document.body.appendChild(box);
    try {
      const hd = await render.renderInto(chart, box, {});
      const figs = Array.from(box.querySelectorAll('.dm-pictures-item'));
      assert.deepEqual(figs.map((f) => f.getAttribute('data-picture')), ['b.png', 'c.png', 'a.png'], 'newest first');
      assert.deepEqual(figs.map((f) => f.querySelector('figcaption').textContent), ['Tak', 'Grund', 'Fasad <norr>'], 'the captions as text');
      assert.ok(figs.every((f) => /^blob:/.test(f.querySelector('img').src)), 'the thumbnails from the dataset');
      hd.finalize();
      // The dashboard's filter applies to its rows; the exports carry the pictures themselves.
      const one = await render.renderInto(chart, box, { extraFilters: [{ field: 'kamera', op: '=', value: 'Telefon 1' }] });
      assert.equal(box.querySelectorAll('.dm-pictures-item').length, 2, 'filtered');
      one.finalize();
      const svg = await (await render.toBlob(chart, 'svg', { width: 600 })).text();
      assert.ok((svg.match(/<image href="data:image\/png;base64,/g) || []).length === 3 && svg.includes('Fasad &lt;norr&gt;'), 'SVG with the pictures and escaped captions');
      const saved = await charts.save(chart); chartIds.push(saved.id);
      const dash = await dashboards.save(Object.assign(dashboards.create('Bilder'), { items: [{ chartId: saved.id, span: 2 }] }));
      dashIds.push(dash.id);
      const html = await (await dashboards.toHtml(dash, { extraFilters: [{ field: 'kamera', op: '=', value: 'Telefon 2' }] })).text();
      assert.ok(/class="dm-pictures-html"/.test(html) && (html.match(/<img src="data:image\/png;base64,/g) || []).length === 1 && html.includes('Tak') && !html.includes('Grund'), 'the published page with the filtered picture');
      const again = await charts.importJson(charts.exportJson(saved)); chartIds.push(again.id);
      assert.deepEqual(again.pictures, saved.pictures, 'the settings go along in the chart file');
    } finally { box.remove(); }
    return 'ok';
  }, 60000);

  test('dashboards: a chart whose dataset has been removed says so in its box in the HTML file, and the others follow (P-3324)', async (assert) => {
    const make = async (/** @type {string} */ name) => { const d = await datasets.create({ name, columns: [{ name: 'ort', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'lat', type: 'number' }, { name: 'lon', type: 'number' }], rows: [['Hamnen', 3, 62.1, 14.2], ['Torget', 5, 62.2, 14.3]] }); created.push(d.id); return d; };
    const [stays, goes] = [await make('Kvar'), await make('Borttagen <b>')]; const columns = await datasets.columns(stays.id); const kept = /** @type {any[]} */ ([]);
    const chart = async (/** @type {string} */ kind, /** @type {any} */ ds, /** @type {string} */ name) => {
      const c = charts.create(kind, ds, name); if (kind === 'vega') c.vega.state = builder.defaultState('bar', columns); if (kind === 'd3') c.d3.params = { category: 'ort', value: 'antal', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' }; if (kind === 'map') c.map = D.require('viz/leaflet').defaultMap(columns, ds);
      const saved = await charts.save(c); chartIds.push(saved.id); kept.push(saved);
    };
    await chart('vega', stays, 'Den första'); for (const kind of ['vega', 'd3', 'map', 'pictures']) await chart(kind, goes, 'Utan data ' + kind); await chart('d3', stays, 'Den sista');
    const dash = await dashboards.save(Object.assign(dashboards.create('Med luckor'), { items: kept.map((c) => ({ chartId: c.id, span: 1 })) })); dashIds.push(dash.id); await datasets.remove(goes.id);
    const page = new DOMParser().parseFromString(await (await dashboards.toHtml(dash, {})).text(), 'text/html'); const boxes = Array.from(page.querySelectorAll('section')); assert.deepEqual(boxes.map((x) => x.querySelector('h2').textContent), kept.map((c) => c.name), 'every chart has its box, in order');
    const gone = D.t('doc.err.dataset.gone', { name: 'Borttagen <b>' }); boxes.forEach((x, i) => assert.deepEqual([!!x.querySelector('svg'), x.textContent.includes(gone)], kept[i].datasetId === stays.id ? [true, false] : [false, true], `${kept[i].name}: ${x.textContent.slice(0, 200)}`));
    return 'ok';
  }, 60000);

  test('dashboards: one removed just after a change stays removed, and so it does when its charts are read as it closes', async (assert) => {
    const rename = (/** @type {any} */ view, /** @type {string} */ to) => { const name = /** @type {any} */ (view.inspector()[0].content[0]); name.value = to; name.dispatchEvent(new Event('change')); };
    const open = async (/** @type {any[]} */ items = []) => { const dash = await dashboards.save(Object.assign(dashboards.create('Kort liv'), { items })); dashIds.push(dash.id); const view = dashboardView.create({ dashboard: dash, onOpenChart() {}, onDeleted() {}, log() {} }); document.body.appendChild(view.el); await view.start(); return { id: dash.id, view }; };
    const there = async (/** @type {string} */ id) => { await new Promise((r) => setTimeout(r, 700)); return !!(await dashboards.get(id)); }; const views = /** @type {any[]} */ ([]);
    try {
      const a = await open(); views.push(a.view); rename(a.view, 'Ändrad'); await dashboards.remove(a.id); a.view.destroy(); assert.equal(await there(a.id), false, 'removed, then left');
      const b = await open(); views.push(b.view); rename(b.view, 'Ändrad'); await dashboards.remove(b.id); assert.equal(await there(b.id), false, 'removed while it is open');
      const c = await open([{ chartId: 'viz_finns_inte', span: 1 }]); views.push(c.view); await dashboards.remove(c.id); const reading = c.view.reload(); c.view.destroy(); await reading; assert.equal(await there(c.id), false, 'its charts were read as it closed');
      const d = await open(); views.push(d.view); rename(d.view, 'Kvar'); d.view.destroy(); assert.equal(await there(d.id), true); assert.equal((await dashboards.get(d.id)).name, 'Kvar', 'a change waiting is still saved when it is left');
    } finally { for (const v of views) { v.destroy(); v.el.remove(); } }
  }, 20000);

  test('dashboards: a shared filter offers the values of every dataset, and one a chart of its own table lacks is not offered', async (assert) => {
    const make = async (/** @type {string} */ name, /** @type {string[]} */ years) => { const m = await datasets.create({ name, columns: [{ name: 'ar', type: 'text' }, { name: 'typ', type: 'text' }], rows: years.map((y) => [y, 'x']) }); created.push(m.id); return m; };
    const [one, two] = [await make('Ett', ['2024', '2022']), await make('Tva', ['2023', '2024'])];
    const chartOf = async (/** @type {any} */ m) => { const c = charts.create('vega', m, 'Per ar ' + m.name); c.vega.state = builder.defaultState('bar', await datasets.columns(m.id)); const s = await charts.save(c); chartIds.push(s.id); return s; };
    const items = [{ chartId: (await chartOf(one)).id }, { chartId: (await chartOf(two)).id }];
    assert.deepEqual(await dashboards.filterValues(await dashboards.resolveCharts({ items }), 'ar'), { values: ['2022', '2023', '2024'], more: false });
    const many = await make('Manga', Array.from({ length: 5001 }, (_x, i) => 'v' + i)); const got = await dashboards.filterValues([{ chart: { datasetId: many.id } }], 'ar');
    assert.deepEqual([got.values.length, got.more], [5000, true], 'and says when there are more');
    // A graph's links are a table of their own, with no namn and no etikett.
    const graph = await D.require('data/graph').createGraphDataset({ name: 'Natet', graph: { directed: true, nodes: ['a', 'b'].map((n) => ({ id: n, labels: ['X'], name: n, properties: {} })), edges: [{ id: 'e1', source: 'a', target: 'b', type: 'LEDER_TILL', properties: {} }] } });
    created.push(graph.id);
    const links = charts.create('vega', graph, 'Lankar'); links.vega = { type: 'bar', table: '_edges', state: null, customSpec: null }; const saved = await charts.save(links); chartIds.push(saved.id);
    const own = (await dashboards.sharedColumns({ items: [{ chartId: saved.id }] })).map((/** @type {any} */ c) => c.name);
    assert.deepEqual(own.sort(), ['egenskaper', 'id'], 'what both tables have');
    const words = await dashboards.columnWords(await dashboards.resolveCharts({ items: [{ chartId: saved.id }] }), 'namn', graph.id);
    assert.ok(words.without.has(saved.id) && !words.without.has(graph.id), 'and a click on namn is told not to narrow it');
    return own.join(', ');
  }, 30000);

  test('dashboards: the buttons of a card stay in it on a narrow screen (P-3223)', async (assert) => {
    const m = await datasets.create({ name: 'Smalt', columns: [{ name: 'typ', type: 'text' }], rows: [['a'], ['b'], ['a']] }); created.push(m.id); const items = [];
    for (const name of ['Ett', 'Tva']) { const c = charts.create('vega', m, name); c.vega.state = builder.defaultState('bar', await datasets.columns(m.id)); const s = await charts.save(c); chartIds.push(s.id); items.push({ chartId: s.id, span: 1 }); }
    const view = dashboardView.create({ dashboard: Object.assign(dashboards.create('Smal'), { items, columns: 2 }), onOpenChart: () => {}, onDeleted: () => {}, log: () => {} });
    view.el.style.cssText = 'position:absolute;left:-9999px;width:350px'; document.body.appendChild(view.el);
    try {
      await view.start(); const cards = /** @type {any[]} */ (await waitFor(() => { const all = view.el.querySelectorAll('.dm-gallery-card'); return all.length === 2 && all[0].querySelector('[data-dash-item] button') ? Array.from(all) : null; }, 10000, 'the cards'));
      for (const card of cards) { const box = card.getBoundingClientRect(); const all = Array.from(card.querySelectorAll('.dm-gallery-head button')); assert.equal(all.length, 2, 'the name and the menu');
        for (const b of all) { const r = b.getBoundingClientRect(); assert.ok(r.width > 10 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5, `${b.getAttribute('aria-label') || b.textContent}: ${Math.round(r.left - box.left)}–${Math.round(r.right - box.left)} of ${Math.round(box.width)}`); } }
    } finally { view.destroy(); view.el.remove(); }
    return 'ok';
  }, 20000);

  test('dashboards: cleanup', async (assert) => {
    for (const id of dashIds) { try { await dashboards.remove(id); } catch (_err) { /* ignore */ } }
    for (const id of chartIds) { try { await charts.remove(id); } catch (_err) { /* ignore */ } }
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });
})();
