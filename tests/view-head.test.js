// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the rule for a view's head (F586 a, B-150): the head holds the name, the views and at most one main action; the tools
 * and menus are in the shell's tool row at the bottom (F588 a), each with a name and a tip, and none is lost when the window is
 * narrow: what does not fit is in Fler alternativ. One test per view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const shown = (el) => el.getClientRects().length > 0;

  /**
   * The app in a box with the datasets `make` gives, removed afterwards.
   * @param {() => Promise<any[]>} make @param {(shell: any, root: HTMLElement, made: any[]) => Promise<any>} fn
   */
  async function withApp(make, fn) {
    const made = await make();
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const shell = await D.require('app').start(root);
      await waitFor(() => made.every((m) => shell.store.get().datasets.some((d) => d.id === m.id)), 8000, 'the datasets in the store');
      return await fn(shell, root, made);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
      for (const m of made) await datasets.remove(m.id).catch(() => {});
    }
  }

  /** The bar in the tool row that belongs to the view shown. @param {HTMLElement} root @returns {any} */
  const barOf = (root) => root.querySelector('.dm-toolrow dm-view-bar');
  /** What the bar gives a way to at the moment: the buttons in sight, what Fler alternativ lists and its menus' entries. */
  function reachable(bar) {
    const out = [];
    for (const b of Array.from(bar.querySelectorAll('dm-button, dm-menu-button'))) {
      if (!shown(b)) continue;
      out.push(b.getAttribute('label') || b.getAttribute('aria-label'));
      if (b.tagName === 'DM-MENU-BUTTON') out.push(.../** @type {any[]} */ (typeof /** @type {any} */ (b).items === 'function' ? /** @type {any} */ (b).items() : /** @type {any} */ (b).items || []).filter((x) => x && !x.separator).map((x) => x.label));
    }
    return out;
  }
  /**
   * The rule: the head's name and views with at most one button, no field or list in it, and every tool of `tools` within reach in
   * the row at 1400, 1000 and 700 px.
   * @param {any} assert @param {HTMLElement} root @param {string} name @param {{tools: string[], action?: string|null, views?: string[]}} want labels
   */
  async function rule(assert, root, name, want) {
    const frame = /** @type {HTMLElement} */ (root.querySelector('.dm-center > .dm-view-frame'));
    assert.ok(frame, 'the view has its frame');
    const head = /** @type {HTMLElement} */ (frame.querySelector(':scope > .dm-view-head'));
    assert.equal(/** @type {HTMLElement} */ (head.querySelector('h1.dm-view-title .dm-truncate')).textContent, name, 'the name');
    assert.equal(head.querySelectorAll('dm-select, dm-input, dm-menu-button, p').length, 0, 'no lists, fields, menus or text in the head');
    const actions = Array.from(head.querySelectorAll('dm-button')).filter(shown).map((b) => b.getAttribute('label'));
    assert.deepEqual(actions, want.action ? [want.action] : [], 'at most one main action');
    if (want.views) assert.deepEqual(Array.from(head.querySelectorAll('[role="tab"]')).map((b) => (b.textContent || '').trim()), want.views, 'the views');
    const bar = barOf(root);
    assert.ok(bar && shown(bar), 'the tools are in the row at the bottom');
    for (const b of Array.from(bar.querySelectorAll('button'))) assert.ok(b.getAttribute('aria-label') || (b.textContent || '').trim(), 'a tool without a name: ' + b.outerHTML.slice(0, 120));
    for (const b of Array.from(bar.querySelectorAll('dm-button, dm-menu-button'))) { if (!b.closest('[hidden]')) assert.ok(b.querySelector('button[data-tip]'), 'a tool without a tip: ' + b.getAttribute('label')); }
    for (const width of [1400, 1000, 700]) {
      root.style.width = width + 'px';
      await wait(80);
      // The bar measures itself when the browser tells of its new width (a ResizeObserver), with the frame after: on a busy machine
      // that is later than any fixed wait, so the line is waited for (P-2018).
      await waitFor(() => bar.scrollWidth <= bar.clientWidth + 1, 3000, `${width} px: the bar on one line`).catch(() => {});
      const has = reachable(bar);
      for (const label of want.tools) assert.ok(has.includes(label), `${width} px: ${label} within reach among ${has.join(', ')}`);
      assert.ok(bar.scrollWidth <= bar.clientWidth + 1, `${width} px: the bar on one line, ${bar.scrollWidth} in ${bar.clientWidth}`);
    }
    root.style.width = '1400px';
    await wait(80);
  }

  test('view head: a dataset\'s page in Hantera, its tools in the row and the way to its own view as the main action', async (assert) => {
    const make = async () => [
      await datasets.create({ name: 'Huvudprov tabell', description: 'beskrivning '.repeat(3000), columns: [{ name: 'namn', type: 'text' }], rows: Array.from({ length: 3 }, (_, i) => ['R' + i]), source: { kind: 'api', connectorId: 'scb', connectorName: 'SCB' } }),
      await D.require('data/graph').createGraphDataset({ name: 'Huvudprov graf', graph: { directed: true, nodes: [{ id: 'a', label: 'X' }, { id: 'b', label: 'X' }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'R' }] }, source: { kind: 'test' } }),
    ];
    return withApp(make, async (shell, root, [table, graph]) => {
      shell.store.set({ selectedId: table.id });
      await shell.activate('hantera');
      const page = (id) => waitFor(() => root.querySelector(`.dm-center > [data-dataset-page="${id}"]`) && barOf(root), 8000, 'the page');
      await page(table.id);
      const views = ['datasets.overview', 'datasets.columns', 'comments.title', 'dcat.tab', 'provenance.title', 'datasets.log'].map((k) => t(k));
      const common = ['common.rename', 'datasets.organize', 'bearbeta.versions', 'common.export', 'common.delete'].map((k) => t(k));
      await rule(assert, root, 'Huvudprov tabell', { views, action: t('import.open.bearbeta'), tools: [...common, t('api.refetch'), t('watch.on'), t('graph.from.button')] });
      // A tool does its work from the row, and the page keeps its place when it is drawn again.
      /** @type {HTMLElement} */ (barOf(root).querySelector('[data-dataset-tool="rename"] button')).click();
      const dlg = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the dialog'));
      const nameField = dlg.querySelector('dm-input');
      nameField.value = ' '; dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"] button').click();
      await waitFor(() => nameField.error === t('datasets.rename.noname') && dlg.isConnected, 3000, 'a name is asked for in the dialog, which stays');
      dlg.close();
      const body = () => /** @type {HTMLElement} */ (root.querySelector('.dm-center > .dm-view-frame > .dm-view-body'));
      await waitFor(() => body().scrollHeight > body().clientHeight + 40, 5000, 'a page to scroll');
      body().scrollTop = 40;
      const before = body();
      shell.store.set({ datasets: shell.store.get().datasets.slice() });
      await waitFor(() => body() && body() !== before && body().scrollTop === 40, 5000, 'the same place');
      // A dataset with its own view opens it from the head.
      shell.store.set({ selectedId: graph.id });
      await page(graph.id);
      await rule(assert, root, 'Huvudprov graf', { views, action: t(D.require('data/kinds').of(graph).open.label), tools: common });
      // The servers' page has no tools: the row empties.
      shell.store.set({ selectedId: '__servers' });
      await waitFor(() => !barOf(root), 5000, 'an empty row');
      return views.length + ' views';
    });
  }, 60000);

  test('view head: the graph view, its menus in the row, and what is drawn and its layout in the inspector', async (assert) => {
    const make = async () => [await D.require('data/graph').createGraphDataset({ name: 'Huvudprov nät', graph: { directed: true, nodes: ['a', 'b', 'c'].map((id) => ({ id, label: 'X', name: id })), edges: [{ id: 'e', source: 'a', target: 'b', type: 'R' }] }, source: { kind: 'test' } })];
    return withApp(make, async (shell, root, [graph]) => {
      shell.store.set({ selectedId: graph.id });
      await shell.activate('bearbeta');
      const bar = await waitFor(() => { const b = barOf(root); return b && b.querySelector('[data-view-tool="fit"]:not([waiting])') && b; }, 30000, 'the graph drawn');
      await rule(assert, root, 'Huvudprov nät', { views: [t('bearbeta.tab.graph'), t('bearbeta.tab.table')], tools: [t('graph.labels.show'), t('bearbeta.loose'), t('selection.use'), t('graph.layout.save'), t('viz.save.as.chart'), t('viewbar.fit')] });
      // The labels are a switch in Visa.
      const labels = () => bar.querySelector('[data-view-menu="view"]').items().find((x) => x.label === t('graph.labels.show'));
      assert.equal(labels().checked, true);
      labels().onSelect();
      assert.equal(labels().checked, false, 'off');
      // The layout is chosen in the inspector, and the list keeps the focus over the redraw.
      const layout = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-right [data-graph-layout]'), 5000, 'the layout'));
      layout.value = 'circle';
      layout.dispatchEvent(new Event('change'));
      await waitFor(() => !root.querySelector('.dm-right dm-progress'), 10000, 'laid out');
      assert.equal(/** @type {any} */ (root.querySelector('.dm-right [data-graph-layout]')).value, 'circle');
      return 'ok';
    });
  }, 60000);

  test('view head: the map view, its menus in the row, the background map in the object panel and drawing as the main action', async (assert) => {
    const make = async () => [
      await datasets.create({ name: 'Huvudprov punkter', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['P1', 17.1, 60.1], ['P2', 17.4, 60.0]] }),
      await D.ensure(['bearbeta'], () => D.require('data/layer-new')).then((m) => m.create({ name: 'Huvudprov stigar', geometry: 'line', crs: 'EPSG:3006' })),
    ];
    return withApp(make, async (shell, root, [points, layer]) => {
      shell.store.set({ selectedId: points.id });
      await shell.activate('bearbeta');
      const drawn = (name) => waitFor(() => { const b = barOf(root); const title = root.querySelector('.dm-center .dm-view-title .dm-truncate'); return b && title && title.textContent === name && b.querySelector('[data-view-tool="fit"]:not([waiting])') && b; }, 30000, 'the map of ' + name);
      await drawn('Huvudprov punkter');
      await rule(assert, root, 'Huvudprov punkter', { views: [t('bearbeta.tab.map'), t('bearbeta.tab.table')], tools: [t('bearbeta.loose'), t('map.save.chart'), t('selection.use.map'), t('viewbar.zoomIn')] });
      assert.ok(root.querySelector('.dm-left [data-map-basemap]'), 'the background map in the object panel');
      // A layer to draw in: the mode Rita is the head's one action (P-1066), where it is open for drawing; its tools and what to do next at the bottom.
      shell.store.set({ selectedId: layer.id });
      await drawn('Huvudprov stigar');
      await rule(assert, root, 'Huvudprov stigar', { action: t('rita.open'), tools: [t('map.save.chart')] });
      shell.activate('rita');
      // Its button, or in a narrow window the menu Redigera (B-129).
      await waitFor(() => { const b = barOf(root); return b && b.actions && b.actions.drawLine && b.querySelector('[data-layer-draw="line"], [data-view-tool="editMenu"]'); }, 15000, 'Rita linje');
      await rule(assert, root, 'Huvudprov stigar', { tools: [t('map.save.chart'), t('viewbar.fit')] });
      const hint = () => /** @type {HTMLElement} */ (root.querySelector('.dm-center [data-map-hint]'));
      assert.ok(hint().textContent.includes(t('layer.draw.empty', { tool: t('viewbar.drawLine') })) && !hint().textContent.includes(t('layer.draw.hint')), 'an empty layer says how to begin (P-1328): ' + hint().textContent);
      await D.require('tests/ol-helpers').tool(root.querySelector('.dm-toolrow'), 'drawLine');
      await waitFor(() => barOf(root).querySelector('[data-layer-draw-finish]') && barOf(root).querySelector('[data-layer-draw-cancel]') && hint().textContent.includes(t('layer.draw.drawing.hint.line')), 5000, 'drawing');
      // Escape in the map lets go of the shape, not of the drawing mode.
      root.querySelector('.dm-center .dm-map-view').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await waitFor(() => !barOf(root).querySelector('[data-layer-draw-finish]') && barOf(root).querySelector('[data-layer-draw="line"], [data-view-tool="editMenu"]'), 5000, 'let go');
      shell.activate('bearbeta'); await drawn('Huvudprov stigar');
      // The table takes the section away from the object panel.
      /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center [data-view-tabs] [role="tab"]')[1]).click();
      await waitFor(() => root.querySelector('.dm-center dm-table') && !root.querySelector('.dm-left [data-map-basemap]'), 8000, 'the table without the background map');
      return 'ok';
    });
  }, 90000);

  test('view head: a dataset of map layers, its menus in the row and the background map in the object panel', async (assert) => {
    const row = (l, id, x) => [l, 'prov.gpkg', id, 'POINT', JSON.stringify({ type: 'Point', coordinates: [x, 60] }), '{}', 1];
    const make = async () => [await D.require('data/dataset-files').createDataset({ name: 'Huvudprov lager', kind: 'layers', columns: ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'].map((name) => ({ name, type: name === 'ordning' ? 'integer' : 'text' })), rows: [row('a', 'a1', 17), row('b', 'b1', 17.2)],
      meta: { layers: { filer: ['prov.gpkg'], lager: ['a', 'b'].map((namn) => ({ namn, fil: 'prov.gpkg', geometrityp: 'POINT', antal: 1, crs: 'EPSG:3006' })) } } })];
    return withApp(make, async (shell, root, [layers]) => {
      shell.store.set({ selectedId: layers.id });
      await shell.activate('bearbeta');
      await waitFor(() => { const b = barOf(root); return b && b.querySelector('[data-view-tool="fit"]:not([waiting])'); }, 30000, 'the map');
      await rule(assert, root, 'Huvudprov lager', { views: [t('bearbeta.tab.layers'), t('bearbeta.tab.table')], action: t('rita.open'), tools: [t('bearbeta.loose'), t('viewbar.fit')] });
      assert.ok(root.querySelector('.dm-left [data-layers-basemap]'), 'the background map in the object panel');
      return 'ok';
    });
  }, 60000);

  test('view head: the document view, its ways of reading and pages in the row, the choice of document and the search in the inspector', async (assert) => {
    const make = async () => [await datasets.create({ name: 'Huvudprov handlingar', kind: 'document',
      columns: [['dokument', 'text'], ['sida', 'integer'], ['stycke', 'integer'], ['typ', 'text'], ['text', 'text']].map(([name, type]) => ({ name, type })),
      rows: [['a.pdf', 1, 1, 'text', 'Första sidan.'], ['a.pdf', 2, 1, 'text', 'Andra sidan.'], ['b.txt', 1, 1, 'text', 'En annan text.']] })];
    return withApp(make, async (shell, root, [docs]) => {
      shell.store.set({ selectedId: docs.id });
      await shell.activate('bearbeta');
      const text = () => { const p = root.querySelector('.dm-document-text p'); return p ? p.textContent : ''; };
      await waitFor(() => text() === 'Första sidan.', 15000, 'the first page');
      await rule(assert, root, 'Huvudprov handlingar', { views: [t('bearbeta.tab.document'), t('bearbeta.tab.table')], tools: [t('document.mode.page'), t('document.mode.all'), t('document.mode.image'), t('common.search'), t('document.next'), t('bearbeta.loose')] });
      // The pages from the keyboard: the button pressed keeps the focus while there is a page to go to.
      const page = (which) => /** @type {HTMLButtonElement} */ (barOf(root).querySelector(`[data-document-page="${which}"] button`));
      page('next').click();
      await waitFor(() => text() === 'Andra sidan.' && page('next').disabled && !page('prev').disabled, 5000, 'the second page');
      page('prev').click();
      await waitFor(() => text() === 'Första sidan.', 5000, 'the first page again');
      /** @type {HTMLElement} */ (barOf(root).querySelector('[data-document-mode="all"] button')).click();
      await waitFor(() => root.querySelectorAll('.dm-document-whole [data-page]').length === 2 && barOf(root).querySelector('[data-document-mode="all"] button[aria-pressed="true"]') && !page('next'), 5000, 'the whole document without pages to turn');
      // A paragraph chosen, corrected and taken back with Ctrl+Z while the focus is nowhere; another way of reading lets it go.
      const first = () => /** @type {HTMLElement|null} */ (root.querySelector('.dm-document-whole p'));
      const chosen = () => /** @type {any} */ (root.querySelector('.dm-right [data-pane-section="paragraph"] dm-input'));
      /** @type {HTMLElement} */ (first()).click();
      await waitFor(chosen, 5000, 'the text in the inspector');
      chosen().value = 'Rättad sida.';
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-right [data-pane-section="paragraph"] dm-button')).find((b) => b.textContent.trim() === t('common.save')).querySelector('button')).click();
      await waitFor(() => first() && first().textContent === 'Rättad sida.' && D.require('data/recipes').canUndo(docs.id), 8000, 'the text corrected');
      // Ångra and Gör om stand as buttons in a narrow window too: there is nothing for a menu Redigera to hold.
      assert.ok(!barOf(root).querySelector('[data-view-tool="editMenu"]')); await waitFor(() => { const b = barOf(root).querySelector('[data-document-undo] button'); return b && !b.disabled; }, 5000, 'Ångra on');
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => first() && first().textContent === 'Första sidan.' && chosen() && chosen().value === 'Första sidan.', 8000, 'taken back, in the text and in the inspector');
      /** @type {HTMLElement} */ (barOf(root).querySelector('[data-document-mode="page"] button')).click();
      await waitFor(() => !chosen(), 5000, 'nothing chosen any more');
      // Sök goes to the field in the inspector.
      /** @type {HTMLElement} */ (barOf(root).querySelector('[data-document-find] button')).click();
      const field = /** @type {any} */ (root.querySelector('.dm-right [data-document-search]'));
      assert.ok(field && field.contains(document.activeElement), 'the focus is in the search field');
      field.value = 'annan'; field.dispatchEvent(new Event('input', { bubbles: true }));
      await waitFor(() => root.querySelectorAll('.dm-document-hit').length === 1, 5000, 'a hit');
      // The document read is still the one shown after another mode.
      const pick = /** @type {any} */ (root.querySelector('.dm-right [data-document-select]')); pick.value = 'b.txt'; pick.dispatchEvent(new Event('change', { bubbles: true }));
      field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true }));
      await waitFor(() => text() === 'En annan text.', 5000, 'the other document');
      await shell.activate('hantera'); await shell.activate('bearbeta');
      await waitFor(() => text() === 'En annan text.', 8000, 'the same document after another mode');
      return 'ok';
    });
  }, 60000);

  test('view head: the gallery, its tools in the row, the filter and the sort order in the inspector and the map as a view', async (assert) => {
    const names = ['fil', 'typ', 'storlek', 'bredd', 'hojd', 'datum', 'kamera', 'lat', 'lon', 'altitud', 'beskrivning'];
    const number = new Set(['storlek', 'bredd', 'hojd', 'lat', 'lon', 'altitud']);
    const make = async () => [await datasets.create({ name: 'Huvudprov bilder', kind: 'images', columns: names.map((name) => ({ name, type: number.has(name) ? 'number' : 'text' })),
      rows: [['tak.jpg', 'image/jpeg', 30, 4, 3, '', '', 63.8, 20.2, null, ''], ['fasad.jpg', 'image/jpeg', 20, 4, 3, '', '', 65.5, 22.1, null, '']] })];
    return withApp(make, async (shell, root, [pictures]) => {
      shell.store.set({ selectedId: pictures.id });
      await shell.activate('bearbeta');
      const items = () => Array.from(root.querySelectorAll('.dm-center .dm-photos-item')).map((b) => (b.querySelector('.dm-truncate') || { textContent: '' }).textContent);
      await waitFor(() => items().length === 2, 15000, 'the pictures');
      await rule(assert, root, 'Huvudprov bilder', { views: [t('bearbeta.tab.images'), t('bearbeta.tab.map'), t('bearbeta.tab.table')], tools: [t('common.filter'), t('selection.use'), t('ocr.action'), t('bearbeta.loose')] });
      assert.deepEqual(items(), ['fasad.jpg', 'tak.jpg'], 'by name');
      const sort = /** @type {any} */ (root.querySelector('.dm-right [data-gallery-sort]'));
      sort.value = 'size'; sort.dispatchEvent(new Event('change'));
      await waitFor(() => items().join() === 'tak.jpg,fasad.jpg', 5000, 'the largest first');
      /** @type {HTMLElement} */ (barOf(root).querySelector('[data-gallery-find] button')).click();
      const field = /** @type {any} */ (root.querySelector('.dm-right [data-gallery-search]'));
      assert.ok(field && field.contains(document.activeElement), 'the focus is in the filter');
      field.value = 'tak'; field.dispatchEvent(new Event('input', { bubbles: true }));
      await waitFor(() => items().join() === 'tak.jpg', 5000, 'the one picture');
      return 'ok';
    });
  }, 60000);

  test('view head: the requirements of an IDS file, with the check of a model as the main action', async (assert) => {
    const make = async () => [await datasets.create({ name: 'Huvudprov krav', kind: 'ids', columns: ['nr', 'namn', 'kardinalitet', 'tillampning', 'krav'].map((name) => ({ name, type: name === 'nr' ? 'integer' : 'text' })), rows: Array.from({ length: 12 }, (_, i) => [i + 1, 'Krav ' + (i + 1), 'required', 'IFCWALL', 'Name']) })];
    return withApp(make, async (shell, root, [ids]) => {
      shell.store.set({ selectedId: ids.id });
      await shell.activate('bearbeta');
      await waitFor(() => root.querySelectorAll('[data-ids-spec]').length === 12, 15000, 'the specifications');
      await rule(assert, root, 'Huvudprov krav', { views: [t('bearbeta.tab.ids'), t('bearbeta.tab.table')], action: t('ids.check'), tools: [t('bearbeta.loose')] });
      const body = /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-body'));
      assert.ok(body.scrollHeight > body.clientHeight && getComputedStyle(body).overflowY === 'auto', 'the specifications scroll between the head and the row');
      return 'ok';
    });
  }, 60000);

  test('view head: a chart in Visualisera, saved by itself with Ångra as the one action, its tools in the row and its name in the inspector', async (assert) => {
    const charts = D.require('viz/charts');
    const saved = [];
    const make = async () => [
      await datasets.create({ name: 'Huvudprov diagramdata', columns: [{ name: 'lan', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['A', 1], ['B', 2]] }),
      await D.require('data/graph').createGraphDataset({ name: 'Huvudprov diagramgraf', graph: { directed: true, nodes: ['a', 'b'].map((id) => ({ id, label: 'X', name: id })), edges: [{ id: 'e', source: 'a', target: 'b', type: 'R' }] }, source: { kind: 'test' } }),
    ];
    try {
      return await withApp(make, async (shell, root, [table, graph]) => {
        saved.push(await charts.save(charts.create('vega', table, 'Huvudprov staplar')), await charts.save(charts.create('graph', graph, 'Huvudprov nätbild')));
        await shell.activate('visualisera');
        shell.store.set({ openChartId: saved[0].id });
        await waitFor(() => root.querySelector('[data-chart-frame="vega"] .dm-chart-preview canvas'), 30000, 'the chart');
        const tools = [t('viz.export'), t('viz.batch'), t('api.export'), t('common.delete')];
        await rule(assert, root, 'Huvudprov staplar', { views: [], action: t('common.undo'), tools });
        // The name is written in the inspector and shows in the head at once.
        const name = /** @type {any} */ (root.querySelector('.dm-right [data-chart-name]'));
        name.value = 'Huvudprov nytt namn'; name.dispatchEvent(new Event('input', { bubbles: true }));
        assert.equal(/** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-title .dm-truncate')).textContent, 'Huvudprov nytt namn');
        await waitFor(() => Array.from(root.querySelectorAll('.dm-left .dm-list-item')).some((b) => (b.textContent || '').includes('Huvudprov nytt namn')), 15000, 'saved under the new name');
        // A chart with a view bar of its own has its navigation and the chart's tools in the one row.
        shell.store.set({ openChartId: saved[1].id });
        await waitFor(() => { const b = root.querySelector('[data-chart-frame="graph"]') && barOf(root); return b && b.querySelector('[data-view-tool="fit"]:not([waiting])'); }, 30000, 'the graph drawn');
        await rule(assert, root, 'Huvudprov nätbild', { views: [], action: t('common.undo'), tools: [...tools, t('viewbar.fit')] });
        assert.equal(root.querySelectorAll('.dm-center dm-view-bar').length, 0, 'no bar of its own under the graph');
        return 'ok';
      });
    } finally { for (const c of saved) await charts.remove(c.id).catch(() => {}); }
  }, 90000);

  test('view head: the table in Bearbeta, Åtgärder as the main action, its tools in the row and what narrows it in the inspector', async (assert) => {
    const lists = D.require('data/lists');
    let list = null;
    const make = async () => [
      await datasets.create({ name: 'Huvudprov ren tabell', columns: [{ name: 'namn', type: 'text' }, { name: 'tal', type: 'integer' }], rows: [['a', 1], ['b', 2], ['c', 3]] }),
      await datasets.create({ name: 'Huvudprov platstabell', columns: [{ name: 'namn', type: 'text' }, { name: 'lat', type: 'number' }, { name: 'lon', type: 'number' }], rows: [['a', 59.3, 18.1], ['b', 57.7, 11.9]] }),
    ];
    try {
      return await withApp(make, async (shell, root, [table, places]) => {
        list = await lists.save({ name: 'Bara b', datasetId: table.id, text: '', filters: [{ column: 'namn', value: 'b' }] });
        shell.store.set({ selectedId: table.id });
        await shell.activate('bearbeta');
        const count = () => root.querySelectorAll('.dm-center dm-table .dm-tr').length;
        await waitFor(() => count() === 3 && barOf(root), 10000, 'the table');
        const tools = ['bearbeta.row.add', 'common.undo', 'bearbeta.profile', 'bearbeta.rules', 'bearbeta.versions', 'bearbeta.recipe', 'selection.use'].map((k) => t(k));
        await rule(assert, root, 'Huvudprov ren tabell', { views: [], action: t('bearbeta.actions'), tools });
        // Filtrera is the field in the inspector; the row has the way to it only while that is closed, as it is at first in a narrow window (B5).
        const way = () => /** @type {HTMLElement} */ (root.querySelector('.dm-toolrow [data-table-tool="filter"]')); const right = () => shell.el.getAttribute('data-right');
        assert.equal(right(), innerWidth < 1100 ? 'closed' : 'open', 'the inspector at first'); assert.equal(shown(way()), right() === 'closed', 'the way to the filter only where the field is not in sight');
        if (right() === 'open') { shell.togglePanel('right'); await waitFor(() => shown(way()), 3000, 'the way to the filter once the inspector is closed'); }
        /** @type {HTMLElement} */ (way().querySelector('button')).click();
        const field = /** @type {any} */ (await waitFor(() => { const f = root.querySelector('.dm-right [data-table-search]'); return f && f.contains(document.activeElement) && f; }, 3000, 'the field with the focus'));
        assert.ok(right() !== 'closed' && !shown(way()), 'the field in sight, and no second way to it');
        field.value = 'c'; field.dispatchEvent(new Event('input', { bubbles: true }));
        await waitFor(() => count() === 1, 5000, 'filtered');
        const badge = () => /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-head dm-badge')).textContent;
        await waitFor(() => badge() === t('table.rows.shown', { shown: '1', total: '3' }), 5000, 'shown of total');
        field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true }));
        const pick = /** @type {any} */ (root.querySelector('.dm-right [data-table-list]'));
        pick.value = list.id; pick.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => count() === 1, 5000, 'the list');
        // A column chosen has its facts under the filter, which stays.
        /** @type {HTMLElement} */ (root.querySelectorAll('.dm-center dm-table .dm-th')[1]).click();
        await waitFor(() => root.querySelector('.dm-right [data-table-search]') && /** @type {HTMLElement} */ (root.querySelector('.dm-right')).textContent.includes(t('comments.add.column')), 5000, 'the column under the filter');
        // A table with places has its map as a view in the head.
        shell.store.set({ selectedId: places.id });
        const tab = await waitFor(() => Array.from(root.querySelectorAll('.dm-center .dm-view-head [role="tab"]')).find((b) => (b.textContent || '').trim() === t('bearbeta.tab.table')), 15000, 'the views');
        /** @type {HTMLElement} */ (tab).click();
        await waitFor(() => root.querySelector('.dm-center [data-table-frame]') && count() === 2 && barOf(root), 10000, 'its table');
        await rule(assert, root, 'Huvudprov platstabell', { views: [t('bearbeta.tab.map'), t('bearbeta.tab.table')], action: t('bearbeta.actions'), tools: [...tools, t('bearbeta.loose')] });
        return 'ok';
      });
    } finally { if (list) await lists.remove(list.id).catch(() => {}); }
  }, 90000);

  test('view head: the graph\'s edit tools in the row follow what is chosen', async (assert) => {
    const make = async () => [await D.require('data/graph').createGraphDataset({ name: 'Huvudprov redigering', graph: { directed: true, nodes: ['a', 'b', 'c'].map((id) => ({ id, label: 'X', name: 'nod ' + id })), edges: [{ id: 'e', source: 'a', target: 'b', type: 'R' }] }, source: { kind: 'test' } })];
    return withApp(make, async (shell, root, [graph]) => {
      shell.store.set({ selectedId: graph.id });
      await shell.activate('bearbeta');
      await waitFor(() => barOf(root) && root.querySelector('.dm-graph-view canvas'), 30000, 'the graph drawn');
      const labels = ['graph.edit.addnode', 'graph.edit.draw', 'common.edit', 'common.delete', 'graph.edit.pick', 'graph.edit.connect', 'graph.edit.merge', 'graph.dupes'].map((k) => t(k));
      await rule(assert, root, 'Huvudprov redigering', { tools: labels });
      const tool = (id) => /** @type {any} */ (root.querySelector(`.dm-toolrow [data-graph-tool="${id}"]`));
      const on = () => ['add', 'edit', 'delete', 'pick', 'connect', 'merge', 'dupes'].filter((id) => !tool(id).disabled);
      assert.deepEqual(on(), ['add', 'dupes'], 'nothing chosen');
      // A node found by the search is chosen; picked, it waits for the next one, which the line says.
      const find = async (name) => {
        const search = /** @type {any} */ (root.querySelector('.dm-right [data-pane-section="search"] dm-input'));
        search.value = name; search.dispatchEvent(new Event('input', { bubbles: true }));
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        const hit = await waitFor(() => Array.from(root.querySelectorAll('.dm-right .dm-graph-hits .dm-list-item')).find((b) => (b.textContent || '').includes(name)), 8000, name + ' found');
        /** @type {HTMLElement} */ (hit).click();
        await waitFor(() => !tool('edit').disabled, 8000, name + ' chosen');
      };
      await find('nod a');
      await waitFor(() => on().join() === 'add,edit,delete,pick,dupes', 8000, 'the tools of a node: ' + on().join());
      tool('pick').querySelector('button').click();
      const line = /** @type {HTMLElement} */ (root.querySelector('.dm-center [data-graph-hint]'));
      await waitFor(() => !line.hidden && line.textContent.includes(t('graph.edit.picked.step')), 3000, 'the next step');
      await find('nod c');
      await waitFor(() => on().length === 7, 8000, 'connecting and merging too: ' + on().join());
      return 'ok';
    });
  }, 90000);

  test('view head: Visualisera\'s gallery and a dashboard', async (assert) => {
    const charts = D.require('viz/charts'); const dashboards = D.require('viz/dashboards');
    let chart = null; let dash = null;
    const make = async () => {
      const ds = await datasets.create({ name: 'Huvudprov galleridata', columns: [{ name: 'lan', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['A', 1], ['B', 2]] });
      chart = await charts.save(charts.create('vega', ds, 'Huvudprov gallerikort'));
      dash = await dashboards.save(Object.assign(dashboards.create('Huvudprov panel'), { items: [{ chartId: chart.id, width: 1 }] }));
      return [ds];
    };
    try {
      return await withApp(make, async (shell, root) => {
        await shell.activate('visualisera');
        const entry = (text) => waitFor(() => Array.from(root.querySelectorAll('.dm-left .dm-list-item')).find((b) => (b.textContent || '').includes(text)), 8000, text);
        /** @type {HTMLElement} */ (await entry(t('viz.gallery'))).click();
        await waitFor(() => root.querySelector('.dm-center > [data-viz-gallery]') && barOf(root), 8000, 'the gallery');
        await rule(assert, root, t('viz.gallery'), { views: [], action: null, tools: [t('viz.gallery.live')] });
        const beside = () => getComputedStyle(/** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-gallery'))).gridTemplateColumns.split(' ').length;
        const wide = beside(); root.style.width = '700px'; await wait(80); assert.ok(wide >= 2 && beside() === 2, `as many beside each other as have room: ${wide}, ${beside()}`); root.style.width = '1400px'; await wait(80);
        /** @type {HTMLElement} */ (await entry('Huvudprov panel')).click();
        await waitFor(() => root.querySelector('.dm-center > [data-dashboard]') && barOf(root), 8000, 'the dashboard');
        const tools = ['dash.filters', 'present.open', 'dash.export.html', 'dash.export.pptx', 'dash.export.json', 'common.delete'].map((k) => t(k));
        await rule(assert, root, 'Huvudprov panel', { views: [], action: t('dash.add'), tools });
        // The name is written in the inspector and shows in the head at once.
        const name = /** @type {any} */ (root.querySelector('.dm-right [data-dash-name]'));
        name.value = 'Huvudprov ny panel'; name.dispatchEvent(new Event('input', { bubbles: true })); name.dispatchEvent(new Event('change', { bubbles: true }));
        assert.equal(/** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-title .dm-truncate')).textContent, 'Huvudprov ny panel');
        await entry('Huvudprov ny panel');
        return 'ok';
      });
    } finally { if (dash) await dashboards.remove(dash.id).catch(() => {}); if (chart) await charts.remove(chart.id).catch(() => {}); }
  }, 90000);

  test('view head: Hantera\'s pages beside the datasets', async (assert) => {
    const make = async () => [await datasets.create({ name: 'Huvudprov hämtad', columns: [{ name: 'a', type: 'text' }], rows: [['x']], source: { kind: 'api', connectorId: 'scb', connectorName: 'SCB', connector: { id: 'scb', name: 'SCB' }, params: {} } })];
    return withApp(make, async (shell, root) => {
      await shell.activate('hantera');
      const page = async (id, key) => { shell.store.set({ selectedId: id }); return waitFor(() => root.querySelector(`.dm-center > [data-page="${key}"]`), 10000, key); };
      await page('__workspace', 'workspace');
      await rule(assert, root, t('datasets.storage.title'), { tools: [t('api.refresh.all', { n: 1 })] });
      // Drawn again it keeps its place.
      const body = () => /** @type {HTMLElement} */ (root.querySelector('.dm-center > [data-page="workspace"] > .dm-view-body'));
      // The backup has its button in its row (P-3217). The rows folded out make the page long enough to scroll.
      assert.ok(root.querySelector('.dm-center [data-settings="backup"] [data-backup]'), 'the backup in its row');
      for (const id of ['backup', 'restore', 'folder', 'storage']) /** @type {any} */ (root.querySelector(`.dm-center [data-settings="${id}"] summary`)).click();
      // How far it can go is the browser's: Safari's page is only a little longer than the window.
      body().scrollTop = 60; const before = body(); const place = before.scrollTop; assert.ok(place > 0, 'long enough to scroll');
      shell.store.set({ datasets: shell.store.get().datasets.slice() });
      await waitFor(() => body() && body() !== before && body().scrollTop === place, 8000, 'the same place');
      const head = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (root.querySelector('.dm-center > .dm-view-frame > .dm-view-head ' + sel));
      await page('__servers', 'servers');
      assert.equal(head('h1 .dm-truncate').textContent, t('servers.title'));
      assert.ok(!barOf(root), 'no tools, no row');
      await page('__saved', 'saved');
      assert.ok(head('[data-saved-all]') && head('').querySelectorAll('dm-button').length === 1, 'updating all is the one action');
      // Flows: the two tabs are the views, and the action is the tab's.
      await page('__flows', 'flows-flows');
      assert.deepEqual(Array.from(head('').querySelectorAll('[role="tab"]')).length, 2, 'Flöden and Bevakningar');
      /** @type {HTMLElement} */ (head('[data-flows-action="new"] button')).click();
      await waitFor(() => root.querySelector('.dm-center > [data-page="flows-edit"]') && barOf(root), 5000, 'the editor');
      await rule(assert, root, t('flows.title'), { action: t('common.save'), tools: [t('common.cancel')] });
      /** @type {HTMLElement} */ (root.querySelector('.dm-toolrow [data-flows-cancel] button')).click();
      await waitFor(() => root.querySelector('.dm-center > [data-page="flows-flows"]') && !barOf(root), 5000, 'the list');
      /** @type {HTMLElement} */ (head('').querySelectorAll('[role="tab"]')[1]).click();
      await waitFor(() => root.querySelector('.dm-center > [data-page="flows-watches"]') && head('[data-flows-action="check"]'), 5000, 'the watches');
      // The library: what narrows the list is in the inspector.
      await page('__library', 'library');
      await waitFor(() => barOf(root) && root.querySelector('.dm-right [data-library-search]'), 8000, 'the library');
      await rule(assert, root, t('library.title'), { action: null, tools: [t('common.filter'), t('library.own.save')] });
      /** @type {HTMLElement} */ (root.querySelector('.dm-toolrow [data-library-tool="filter"] button')).click();
      await waitFor(() => /** @type {HTMLElement} */ (root.querySelector('.dm-right [data-library-search]')).contains(document.activeElement), 3000, 'the field with the focus');
      return 'ok';
    });
  }, 90000);
})();
