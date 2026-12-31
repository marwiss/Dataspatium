// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a digital comprehensive plan shown with its layers, text and files (ui/bearbeta/plan-view with ui/viz/layer-list,
 * ui/bearbeta/plan-layers and ui/bearbeta/plan-sections) and for the kind `layers` (ui/bearbeta/layers-view): the layers per
 * GeoPackage with distinct symbols, Visa alla, Dölj alla and Visa bara detta, the legend of what shows, the visibility remembered
 * per dataset, the ställningstaganden with those about the whole plan at the top, one section marking its three areas, the
 * sections of a chosen area in the inspector, the delivery's files opened under the safe rule, and three layers of the kind
 * `layers`. The datasets are built here with their side tables; nothing touches the net (no background map, a stubbed tile
 * factory and consent asker), and the setting, window.open, the downloads and the object URLs are put back afterwards.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.theme', 'basemaps.remembered');
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const dsFiles = D.require('data/dataset-files');
  const plan = D.require('data/plan');
  const consent = D.require('platform/consent');
  const idb = D.require('platform/storage/idb');
  const memory = D.require('ui/viz/basemap-memory');
  const layerList = D.require('ui/viz/layer-list');
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** The app started off screen, with the consent asker and the remembered layers and background maps put back afterwards. */
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const kept = await idb.getSetting(memory.SETTING, null);
    const asked = [];
    consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false, remember: false }; });
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root, asked);
    } finally {
      consent.setAsker(null);
      if (kept === null) await idb.deleteSetting(memory.SETTING); else await idb.setSetting(memory.SETTING, kept);
      memory.reset();
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  /** Where a view draws: a centre and an inspector off screen. */
  function target() {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px;';
    host.append(center, right);
    document.body.appendChild(host);
    return { host, center, right };
  }
  /** A tile factory that records, for a map that must never fetch. */
  function tiles() { const made = []; return { made, factory: (url) => { made.push(url); const L = /** @type {any} */ (globalThis).L; return L ? L.layerGroup() : {}; } }; }
  const square = (x, y, d = 0.01) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  const line = (x, y) => JSON.stringify({ type: 'LineString', coordinates: [[x, y], [x + 0.02, y + 0.01]] });
  const point = (x, y) => JSON.stringify({ type: 'Point', coordinates: [x, y] });
  const bytes = (text) => new TextEncoder().encode(text);
  const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
  const A = 'op-testkoping.gpkg'; const B = 'riksintressen.gpkg';
  const lagerOf = (tema, geom) => `innehall_op_${tema}${geom ? '_' + geom : ''}`;
  /** The plan's objektidentitet, which the GeoPackage writes in braces. */
  const PLAN_ID = '6B1E1F2A-0C3D-4E5F-8A9B-1C2D3E4F5A6B';

  /**
   * A delivered comprehensive plan: six layers in two GeoPackages (land use with three uses, development in areas and lines,
   * the plan boundary, national interests as areas and points), four sections (three ställningstaganden, one about the whole
   * plan, one description), five files and the delivery's warnings.
   */
  async function deliveredPlan(name, without = '') {
    const columns = plan.OP_COLUMNS.concat([{ name: 'lager', type: 'text' }, { name: 'fil', type: 'text' }]).filter((c) => c.name !== without);
    const row = (o) => columns.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name]));
    const use = (id, typ, x) => row({ objektid: id, tema: 'markochvattenanvandning', innehallstyp: typ, namn: typ, geometrityp: 'Polygon', geometri: square(x, 59.27), lager: lagerOf('markochvattenanvandning', 'polygon'), fil: A });
    const rows = [
      use('o-1', 'Bostadsbebyggelse', 15.20), use('o-2', 'Grönområde', 15.22), use('o-3', 'Verksamheter', 15.24),
      row({ objektid: 'u-1', tema: 'utvecklingsinriktning', innehallstyp: 'Utvecklingsinriktning', namn: 'Stråket', geometrityp: 'Polygon', geometri: square(15.26, 59.27), lager: lagerOf('utvecklingsinriktning', 'polygon'), fil: A }),
      row({ objektid: 'u-2', tema: 'utvecklingsinriktning', innehallstyp: 'Utvecklingsinriktning', namn: 'Leden', geometrityp: 'LineString', geometri: line(15.2, 59.29), lager: lagerOf('utvecklingsinriktning', 'line'), fil: A }),
      row({ objektid: 'p-0', tema: 'plangeometri', innehallstyp: 'Plangeometri', geometrityp: 'Polygon', geometri: square(15.18, 59.25, 0.12), lager: lagerOf('plangeometri'), fil: A }),
      row({ objektid: 'r-1', tema: 'riksintressen', innehallstyp: 'Kulturmiljövården', namn: 'Slottet', geometrityp: 'Polygon', geometri: square(15.28, 59.3), lager: lagerOf('riksintressen', 'polygon'), fil: B }),
      row({ objektid: 'r-2', tema: 'riksintressen', innehallstyp: 'Friluftslivet', namn: 'Badet', geometrityp: 'Point', geometri: point(15.27, 59.31), lager: lagerOf('riksintressen', 'point'), fil: B }),
    ];
    const files = [
      { name: A, kind: 'plankarta', type: 'application/geopackage+sqlite3', bytes: bytes('SQLite format 3\u0000 prov') },
      { name: 'planbeskrivning.docx', kind: 'textdokument', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes: bytes('PK prov') },
      { name: 'planbeskrivning.pdf', kind: 'bilaga', type: 'text/html', bytes: PDF },
      { name: 'yttrande.pdf', kind: 'bilaga', type: 'application/pdf', bytes: bytes('<html><script>alert(1)</script></html>') },
      { name: 'manifest.xml', kind: 'manifest', type: 'application/xml', bytes: bytes('<manifest/>') },
    ];
    const leverans = { filer: files.map((f) => ({ namn: f.name, roll: f.kind, storlek: f.bytes.byteLength, sha256: '' })), manifest: { namn: 'manifest.xml', format: 'ODF' }, metadata: null, varningar: ['Bokmärket op_saknas finns inte i planbeskrivning.docx'] };
    const meta = await dsFiles.createDataset({ name, kind: 'plan', columns, rows, files, meta: { plan: { slag: 'oversiktsplan', objektid: `{${PLAN_ID}}`, namn: name, kommun: 'Testköping', kommunkod: '1880', status: 'Antagen', datumPlanhandelse: '2025-06-10', crs: 'EPSG:3006', leverans } } });
    created.push(meta.id);
    const hd = await datasets.ensureOpen(meta.id);
    await hd.engine.run('create table _sections (avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer)');
    await hd.engine.run('create table _section_links (avsnitt text, objektid text, dokument text, typ text)');
    const sections = [
      ['op_h1', 'planbeskrivning.docx', 'Kommunens inriktning', 'Testköping ska växa hållbart.', 'Ställningstagande', 1],
      ['op_s1', 'planbeskrivning.docx', 'Ny bebyggelse i centrum', 'Kommunen prövar nya bostäder <img src=x onerror="window.dmPwned=1"> nära stationen.\nVerksamheter flyttar ut.', 'Ställningstagande', 2],
      ['op_s2', 'planbeskrivning.docx', 'Grönstruktur', 'Parkerna behålls.', 'ställningstagande', 3],
      ['op_b1', 'planbeskrivning.docx', 'Bakgrund', 'Centrum har vuxit sedan 1970.', 'Beskrivning', 4],
    ];
    for (const s of sections) await hd.engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', s);
    const links = [['op_h1', ''], ['op_s1', 'o-1'], ['op_s1', 'o-3'], ['op_s1', 'u-1'], ['op_s2', 'o-2'], ['op_b1', 'o-1']];
    for (const [a, o] of links) await hd.engine.run('insert into _section_links values (?, ?, ?, ?)', [a, o, 'planbeskrivning.docx', '']);
    await datasets.save(meta.id);
    return datasets.get(meta.id);
  }
  /** The plan view drawn into an off-screen target. */
  async function planView(shell, ds, factory) {
    const where = target();
    const view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, tileFactory: factory });
    await view.render(ds, where);
    await waitFor(() => view.handle && where.center.querySelector('.dm-plan-view[data-plan-layers-drawn]'), 10000, 'the plan map');
    return { view, where, close: () => { view.destroy(); where.host.remove(); } };
  }
  /** A test of the plan view's paper colours, run in the light theme whatever the system's (the dark theme turns them, B-118). */
  const inLight = (fn) => async (assert) => { const ui = D.require('ui/theme'); const kept = ui.get(); ui.set('light'); try { return await fn(assert); } finally { ui.set(kept); } };
  const switchesIn = (el) => Array.from(el.querySelectorAll('[data-layer-switch]'));
  /** The legend's entries (ui/bearbeta/op-legend) and the groups they stand in. */
  const legendKeys = (el) => Array.from(el.querySelectorAll('[data-op-legend] [data-op-entry]')).map((b) => b.getAttribute('data-op-entry'));
  /** The legend of ui/viz/layer-list (the kind layers). */
  const layerLegendKeys = (el) => Array.from(el.querySelectorAll('[data-layer-legend] > .dm-map-legend-block > ul > li[data-layer-key]')).map((li) => li.getAttribute('data-layer-key'));
  const legendGroups = (el) => Array.from(el.querySelectorAll('[data-op-legend-group]')).map((g) => g.getAttribute('data-op-legend-group'));
  const signature = (s) => [s.mark, s.color, s.dash || '', s.mark === 'point' ? s.shape : '', s.byRow ? 'rows' : ''].join('|');
  /** The features drawn for a plan object (tests/ol-helpers), extents and drags on the plan map in OpenLayers. */
  const { drawnFor, contains, extentOf, drag } = D.require('tests/ol-helpers');
  const olh = D.require('tests/ol-helpers');
  const tab = (where, label) => /** @type {HTMLElement} */ (Array.from(where.center.querySelectorAll('[data-plan-tabs] [role="tab"]')).find((b) => b.textContent.trim() === label));

  test('op view: layers per GeoPackage in the legend\'s order with distinct symbols; Visa alla, Dölj alla and Visa bara detta; the legend shows only what shows; remembered', inLight(async (assert) => {
    const ds = await deliveredPlan('ÖP lagerprov');
    await withApp(async (shell, _root, asked) => {
      const { made, factory } = tiles();
      let pv = await planView(shell, ds, factory);
      try {
        const right = pv.where.right;
        assert.deepEqual(Array.from(right.querySelectorAll('[data-layer-group]')).map((g) => g.getAttribute('data-layer-group')), [A, B], 'grouped per GeoPackage');
        assert.equal(switchesIn(right).length, 6, 'one switch per layer');
        assert.ok(switchesIn(right).every((s) => /** @type {any} */ (s).checked), 'every layer shows at the start');
        assert.equal(pv.where.center.querySelector('.dm-plan-view').getAttribute('data-plan-layers-drawn'), '6', 'six layers drawn');
        // Distinct symbols: each its own colour, dash or shape; the layers in the order of BFS 2024:2 within each file (B-95).
        const syms = layerList.symbols(pv.view.state.layers);
        assert.equal(new Set(pv.view.state.layers.map((l) => signature(syms.get(l.key)))).size, 6, 'six distinct symbols');
        const useLayer = pv.view.state.layers.find((l) => l.tema === 'markochvattenanvandning');
        assert.deepEqual(pv.view.state.layers.map((l) => l.tema), ['utvecklingsinriktning', 'utvecklingsinriktning', 'markochvattenanvandning', 'plangeometri', 'riksintressen', 'riksintressen'], 'utvecklingsinriktning, land use, the boundary; then the second file');
        const usePaths = drawnFor(pv.view, 'o-1');
        assert.equal(usePaths[0].options.fillColor, plan.opFillOf({ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse' }), 'Boverket\'s colour for housing');
        const ri = pv.view.state.layers.find((l) => l.label.startsWith(t('plan.theme.riksintressen')) && l.mark === 'polygon');
        assert.equal(drawnFor(pv.view, 'r-1')[0].options.color, syms.get(ri.key).color, 'a theme layer in the colour its list swatch shows');
        assert.ok(right.querySelector(`[data-layer-key="${useLayer.key}"] canvas.dm-op-swatch[data-op-mark="polygon"]`) && right.querySelector('[data-layer-key] canvas[data-op-mark="point"]') && right.querySelector('[data-layer-key] canvas[data-op-mark="line"]'), 'swatches for areas, lines and points, painted as the map');
        assert.equal(legendKeys(right).length, 8, 'the legend lists every category: three uses, the development area and line, two national interests, the boundary');
        assert.deepEqual(legendGroups(right), ['utvecklingsinriktning', 'markochvattenanvandning', 'riksintressen', 'plangeometri'], 'in the order of BFS 2024:2');
        assert.equal(right.querySelectorAll('[data-op-legend-group="markochvattenanvandning"] [data-op-entry]').length, 3, 'land use by its three uses');
        assert.equal(right.querySelector('[data-op-legend-manner]').textContent, t('op.legend.manner'), 'the legend says that the colours are a proposal, not a standard');
        // The plan's own facts: its identity without braces and its planhändelse with the date (F90 a).
        const about = right.querySelector('dm-kv').textContent;
        assert.ok(about.includes(t('plan.field.objektid') + PLAN_ID) && !about.includes('{'), 'the plan\'s identity without braces: ' + about);
        assert.ok(about.includes(t('plan.field.planhandelse') + 'Antagen 2025-06-10'), 'its planhändelse with its date');
        // Dölj alla, Visa alla, Visa bara detta.
        const onMap = () => pv.view.state.layers.filter((l) => drawnFor(pv.view, l.rows[0].objektid).length).length;
        /** @type {any} */ (right.querySelector('[data-layer-hide-all]')).click();
        assert.ok(switchesIn(right).every((s) => !/** @type {any} */ (s).checked) && onMap() === 0, 'none shows');
        assert.equal(legendKeys(right).length, 0, 'an empty legend');
        assert.ok(right.querySelector('[data-op-legend]').textContent.includes(t('layers.legend.none')));
        /** @type {any} */ (right.querySelector('[data-layer-show-all]')).click();
        assert.equal(onMap(), 6, 'all show again');
        const pointLayer = pv.view.state.layers.find((l) => l.mark === 'point');
        /** @type {any} */ (right.querySelector(`[data-layer-only="${pointLayer.key}"]`)).click();
        assert.equal(onMap(), 1, 'only the points');
        assert.ok(drawnFor(pv.view, 'r-2').length === 1, 'the point shows');
        assert.deepEqual(legendKeys(right), [D.require('viz/op-symbols').symbolOf(pointLayer.rows[0]).key], 'the legend lists only what shows');
        // A group's own Dölj alla and Visa alla.
        /** @type {any} */ (right.querySelector(`[data-layer-group-show="${A}"]`)).click();
        assert.equal(onMap(), 5, 'the first file\'s four and the point');
        /** @type {any} */ (right.querySelector(`[data-layer-group-hide="${B}"]`)).click();
        assert.equal(onMap(), 4);
        // One switch.
        const sw = /** @type {any} */ (right.querySelector(`[data-layer-switch="${useLayer.key}"]`));
        sw.querySelector('input').click();
        assert.ok(!sw.checked && onMap() === 3, 'land use off');
        const hidden = Array.from(pv.view.state.hidden).sort();
        assert.equal(hidden.length, 3, 'the second file and land use hidden');
        const stored = await waitFor(async () => { const v = await idb.getSetting(memory.SETTING, null); return v && v[ds.id] && v[ds.id].layers && v[ds.id].layers.hidden.length === 3 ? v : null; }, 3000, 'the setting');
        assert.deepEqual(stored[ds.id].layers.hidden.slice().sort(), hidden, 'kept by dataset id');
        // Back to the plan later in the session, and after a reload.
        pv.close();
        pv = await planView(shell, ds, factory);
        assert.deepEqual(switchesIn(pv.where.right).filter((s) => !/** @type {any} */ (s).checked).map((s) => s.getAttribute('data-layer-switch')).sort(), hidden, 'the same layers hidden in a new view');
        pv.close();
        memory.reset();
        pv = await planView(shell, ds, factory);
        assert.deepEqual(Array.from(pv.view.state.hidden).sort(), hidden, 'and after a reload, from the setting');
        assert.equal(legendKeys(pv.where.right).length, 3, 'the legend after a reload');
        assert.ok(!made.length && !asked.length, 'nothing fetched, nothing asked');
      } finally { pv.close(); }
    });
    return 'ok';
  }), 60000);

  test('op view: the map and the plan description side by side, the ställningstaganden first and the whole plan at the top; one section marks its three areas and fits the map to them', async (assert) => {
    const ds = await deliveredPlan('ÖP ställningstaganden');
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { center, right } = pv.where;
        const tabs = await waitFor(() => center.querySelector('[data-plan-tabs]'), 5000, 'the tabs');
        assert.deepEqual(Array.from(tabs.querySelectorAll('[role="tab"]')).map((b) => b.textContent.trim()), [t('plan.tab.text'), t('plan.tab.files')], 'the description and Filer; the map is no tab');
        const text = /** @type {HTMLElement} */ (center.querySelector('[data-plan-text]'));
        assert.ok(!text.hidden && !(/** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'))).hidden, 'the map and the sections at the same time');
        const ids = (sel) => Array.from(text.querySelectorAll(sel + ' [data-plan-section]')).map((a) => a.getAttribute('data-plan-section'));
        assert.deepEqual(ids('[data-plan-whole]'), ['op_h1'], 'Gäller hela planen');
        assert.ok(text.firstElementChild && text.firstElementChild.hasAttribute('data-plan-whole'), 'at the top');
        assert.ok(text.querySelector('[data-plan-whole] h3').textContent === t('plan.sections.whole'));
        assert.deepEqual(ids('[data-plan-statements]'), ['op_s1', 'op_s2'], 'the ställningstaganden (any case)');
        assert.deepEqual(ids('[data-plan-others]'), ['op_b1'], 'then the others');
        const order = Array.from(text.querySelectorAll('[data-plan-section]')).map((a) => a.getAttribute('data-plan-section'));
        assert.deepEqual(order, ['op_h1', 'op_s1', 'op_s2', 'op_b1']);
        // Text only: the markup in the text is text.
        const s1 = /** @type {HTMLElement} */ (text.querySelector('[data-plan-section="op_s1"]'));
        assert.ok(s1.querySelector('h4').textContent === 'Ny bebyggelse i centrum' && s1.textContent.includes('<img src=x'), 'heading and text');
        assert.ok(!s1.querySelector('img') && !(/** @type {any} */ (window)).dmPwned, 'never as HTML');
        assert.equal(text.querySelector('[data-plan-whole] [data-plan-section-map]'), null, 'nothing to mark for the whole plan');
        // One section, three areas: all marked, the map fitted to them.
        const mark = /** @type {any} */ (s1.querySelector('[data-plan-section-map="op_s1"]'));
        assert.ok(mark.textContent.includes('3') || mark.getAttribute('label').includes('3'), 'three areas: ' + mark.getAttribute('label'));
        mark.click();
        const mapEl = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        await waitFor(() => mapEl.getAttribute('data-plan-marked') === '3', 5000, 'three areas marked');
        assert.ok(!mapEl.hidden && !text.hidden, 'the text stays beside the map');
        assert.ok(text.querySelector('[data-plan-section="op_s1"]').classList.contains('dm-plan-section-current'), 'the section marked in the text');
        assert.equal(pv.view.handle.markCount, 3, 'three marked');
        const want = ['o-1', 'o-3', 'u-1'].map((id) => drawnFor(pv.view, id)[0].extent);
        const view = pv.view.handle.viewExtent();
        assert.ok(want.every((b) => contains(view, b)), 'the view holds all three');
        assert.ok(!contains(view, drawnFor(pv.view, 'p-0')[0].extent), 'fitted to them, not to the whole plan');
        await waitFor(() => right.querySelector('[data-plan-chosen="op_s1"]'), 3000, 'the chosen section in the inspector');
        // Another section marks its own; Avmarkera clears.
        /** @type {any} */ (text.querySelector('[data-plan-section-map="op_s2"]')).click();
        await waitFor(() => mapEl.getAttribute('data-plan-marked') === '1', 5000, 'one area');
        /** @type {any} */ (right.querySelector('[data-plan-clear]')).click();
        await waitFor(() => mapEl.getAttribute('data-plan-marked') === '0' && !right.querySelector('[data-plan-chosen]'), 3000, 'cleared');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('op view: a chosen area lists its sections in the inspector, ställningstaganden first, each with Visa i planbeskrivningen', async (assert) => {
    const ds = await deliveredPlan('ÖP inspektör');
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { center, right } = pv.where;
        drawnFor(pv.view, 'o-1')[0].fire('click');
        const list = await waitFor(() => { const l = Array.from(right.querySelectorAll('[data-plan-object-sections] [data-plan-object-section]')); return l.length ? l : null; }, 5000, 'the sections of the area');
        assert.deepEqual(list.map((li) => li.getAttribute('data-plan-object-section')), ['op_s1', 'op_b1'], 'its ställningstagande, then its description');
        assert.ok(list[0].textContent.includes('Ny bebyggelse i centrum') && list[0].querySelector('dm-badge').textContent === 'Ställningstagande');
        assert.ok(!list[0].querySelector('img'), 'text only');
        /** @type {any} */ (right.querySelector('[data-plan-reveal="op_b1"]')).click();
        const text = /** @type {HTMLElement} */ (center.querySelector('[data-plan-text]'));
        assert.ok(!text.hidden, 'the text shows');
        const at = /** @type {HTMLElement} */ (text.querySelector('[data-plan-section="op_b1"]'));
        assert.ok(at.classList.contains('dm-plan-section-current') && document.activeElement === at.querySelector('h4'), 'at the section, with the focus');
        // An area no section points to says so.
        drawnFor(pv.view, 'r-1')[0].fire('click');
        await waitFor(() => { const b = right.querySelector('[data-plan-object-sections]'); return b && b.textContent.includes(t('plan.sections.object.none')); }, 5000, 'no section');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('op view: the delivery\'s files with roles and sizes; only a PDF or a picture whose bytes agree opens in a tab, the rest is downloaded; a file is added', async (assert) => {
    const ds = await deliveredPlan('ÖP filer');
    const files = D.require('platform/files');
    const orig = { open: window.open, download: files.download, url: URL.createObjectURL };
    const opened = []; const downloaded = []; const types = [];
    window.open = /** @type {any} */ ((u) => { opened.push(u); return null; });
    files.download = (blob, name) => { downloaded.push(name); };
    URL.createObjectURL = (blob) => { types.push(blob.type); return orig.url.call(URL, blob); };
    try {
      await withApp(async (shell) => {
        const pv = await planView(shell, ds, tiles().factory);
        try {
          const { center } = pv.where;
          await waitFor(() => tab(pv.where, t('plan.tab.files')), 5000, 'the tab Filer');
          tab(pv.where, t('plan.tab.files')).click();
          const pane = /** @type {HTMLElement} */ (center.querySelector('[data-plan-files]'));
          assert.ok(!pane.hidden);
          const names = Array.from(pane.querySelectorAll('[data-plan-file]')).map((li) => li.getAttribute('data-plan-file'));
          assert.deepEqual(names.slice().sort(), [A, 'manifest.xml', 'planbeskrivning.docx', 'planbeskrivning.pdf', 'yttrande.pdf'].sort());
          const item = (name) => /** @type {HTMLElement} */ (pane.querySelector(`[data-plan-file="${name}"]`));
          assert.ok(item(A).textContent.includes(t('plan.files.role.plankarta')) && item('planbeskrivning.docx').textContent.includes(t('plan.files.role.textdokument')), 'the roles');
          assert.ok(item('planbeskrivning.pdf').querySelector('.dm-plan-file-size').textContent.trim().length > 0, 'the size');
          assert.ok(pane.querySelector('[data-plan-warnings]').textContent.includes('op_saknas'), 'the delivery\'s warning');
          assert.ok(pane.textContent.includes('manifest.xml · ODF'), 'the manifest');
          const open = (name) => /** @type {any} */ (pane.querySelector(`[data-plan-file-open="${name}"]`));
          assert.equal(open('planbeskrivning.pdf').getAttribute('icon'), 'external-link', 'a PDF offers to open');
          assert.equal(open('planbeskrivning.docx').getAttribute('icon'), 'download', 'a DOCX is downloaded');
          types.length = 0;
          open('planbeskrivning.pdf').click();
          await waitFor(() => opened.length === 1, 3000, 'the PDF in a tab');
          assert.equal(types[types.length - 1], 'application/pdf', 'with the type chosen here, not the stored one (text/html)');
          // A "PDF" whose bytes are HTML is downloaded, never opened.
          open('yttrande.pdf').click();
          await waitFor(() => downloaded.includes('yttrande.pdf'), 3000, 'downloaded');
          open('planbeskrivning.docx').click();
          await waitFor(() => downloaded.includes('planbeskrivning.docx'), 3000, 'the DOCX downloaded');
          open('manifest.xml').click();
          await waitFor(() => downloaded.includes('manifest.xml'), 3000, 'the XML downloaded');
          assert.equal(opened.length, 1, 'only the real PDF opened');
          assert.ok(pane.querySelector('[data-plan-add-file]'), 'Lägg till fil i planen');
          // Lägg till fil i planen: the file is kept with the plan and listed with its role.
          await pv.view.sections.add([new File([PDF], 'granskningsyttrande.pdf', { type: 'application/pdf' })]);
          const fresh = await datasets.get(ds.id);
          await pv.view.render(fresh, pv.where);
          const added = await waitFor(() => center.querySelector('[data-plan-files] [data-plan-file="granskningsyttrande.pdf"]'), 8000, 'the added file');
          assert.ok(added.textContent.includes(t('plan.files.role.bilaga')), 'as an appendix');
          assert.ok(!(/** @type {HTMLElement} */ (center.querySelector('[data-plan-files]'))).hidden, 'the tab Filer stays');
          const after = await datasets.get(ds.id);
          assert.ok(after.plan.leverans.filer.some((f) => f.namn === 'granskningsyttrande.pdf' && f.roll === 'bilaga' && f.storlek === PDF.byteLength), 'in the delivery\'s list');
          // Ångra takes the file back whole, and Gör om puts it there again (P-1322).
          const recipes = await D.ensure(['recipes'], () => D.require('data/recipes')); const dsFiles = D.require('data/dataset-files');
          const held = async () => [(await dsFiles.list(ds.id)).some((f) => f.name === 'granskningsyttrande.pdf'), (await datasets.get(ds.id)).plan.leverans.filer.some((f) => f.namn === 'granskningsyttrande.pdf')];
          assert.equal(await recipes.undo(ds.id), t('plan.files.add'), 'called what the button is');
          assert.deepEqual(await held(), [false, false], 'gone from the files and the delivery\'s list');
          await recipes.redo(ds.id);
          assert.deepEqual(await held(), [true, true], 'and back');
        } finally { pv.close(); }
      });
    } finally { window.open = orig.open; files.download = orig.download; URL.createObjectURL = orig.url; }
    return 'ok';
  }, 60000);

  test('op view G669 G670 G681 G683: two documents with the same bookmark are two sections, a heading is not told twice, an empty section says so, and every file name shows', async (assert) => {
    const ds = await deliveredPlan('ÖP två dokument'); const hd = await datasets.ensureOpen(ds.id); const put = (/** @type {any[]} */ row) => hd.engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', row);
    await put(['op_s2', 'planbeskrivning.pdf', 'Grönstruktur', 'Grönstruktur\nBilagans parker.', 'Ställningstagande', 5]); await put(['op_tom', 'planbeskrivning.docx', 'Kvar att skriva', '', 'Beskrivning', 6]);
    for (const o of ['o-1', 'o-3']) await hd.engine.run("insert into _section_links values ('op_s2', ?, 'planbeskrivning.pdf', '')", [o]); await datasets.save(ds.id);
    await withApp(async (shell) => {
      const pv = await planView(shell, await datasets.get(ds.id), tiles().factory);
      try {
        const { center, right } = pv.where; await waitFor(() => center.querySelector('[data-plan-text]'), 5000, 'the text'); const cards = () => Array.from(center.querySelectorAll('[data-plan-section="op_s2"]')); const labels = cards().map((c) => c.querySelector('[data-plan-section-map]').getAttribute('label'));
        assert.deepEqual(labels.slice().sort(), [t('plan.sections.map', { n: 1 }), t('plan.sections.map', { n: 2 })].sort(), 'each with its own areas');
        const other = cards().find((c) => c.getAttribute('data-plan-section-document') === 'planbeskrivning.pdf'); assert.equal(other.querySelector('.dm-plan-section-text').textContent, 'Bilagans parker.', 'the heading once');
        /** @type {any} */ (other.querySelector('[data-plan-section-map]')).click(); await waitFor(() => center.querySelector('.dm-plan-view').getAttribute('data-plan-marked') === '2', 5000, 'its two areas');
        assert.deepEqual(cards().filter((c) => c.classList.contains('dm-plan-section-current')).map((c) => c.getAttribute('data-plan-section-document')), ['planbeskrivning.pdf'], 'only that one is marked'); await waitFor(() => right.querySelector('[data-plan-chosen="op_s2"]'), 3000, 'in the inspector');
        assert.equal(center.querySelector('[data-plan-section="op_tom"] [data-plan-section-empty]').textContent, t('plan.sections.empty'));
        tab(pv.where, t('plan.tab.files')).click(); const files = Array.from(center.querySelectorAll('[data-plan-file]')); assert.ok(files.length >= 5);
        for (const li of files) { const name = /** @type {HTMLElement} */ (li.querySelector('.dm-plan-file-name')); const box = name.getBoundingClientRect(); assert.ok(box.width > 60 && name.scrollWidth <= name.clientWidth + 1, `${name.textContent}: ${box.width}`); for (const b of li.querySelectorAll('dm-button')) assert.ok(b.getBoundingClientRect().right <= li.getBoundingClientRect().right + 1, 'the button within its row'); }
      } finally { pv.close(); }
      // The digitising's last step opens Exportera with the plan's own format (G677).
      shell.store.set({ openExport: { datasetId: ds.id, format: 'plan-oversiktsplan' } }); await shell.activate('exportera'); await waitFor(() => { const sel = Array.from(document.querySelectorAll('dm-select')).find((x) => x.getAttribute('label') === t('export.format')); return sel && /** @type {any} */ (sel).value === 'plan-oversiktsplan'; }, 8000, 'the format chosen');
    });
    return 'ok';
  }, 60000);

  test('op view G678: a comprehensive plan made in the app has Filer beside its text, where a file can be added', async (assert) => {
    await D.ensure(['recipes', 'plan']); const meta = await D.require('data/plan-new').create({ name: 'ÖP i appen', kommunkod: '1880', boundary: false }); created.push(meta.id);
    await D.require('data/plan-edit').addArea(meta.id, { tema: 'markochvattenanvandning', innehallstyp: 'Skogsbruk', precisering: 'Skogsbygd', geometry: JSON.parse(square(15.1, 59.27)) }); await D.require('data/op-text').take(meta.id, 'op.md', [{ rubrik: 'Skogsbygd', text: 'Skogen brukas.', page: 1 }], 'Beskrivning');
    await withApp(async (shell) => {
      const pv = await planView(shell, await datasets.get(meta.id), tiles().factory);
      try { const files = await waitFor(() => tab(pv.where, t('plan.tab.files')), 8000, 'the tab Filer'); files.click(); await waitFor(() => pv.where.center.querySelector('[data-plan-files]') || pv.where.center.querySelector('[data-plan-file-add]'), 5000, 'the place for the files'); } finally { pv.close(); }
    });
    return 'ok';
  }, 40000);

  test('op view: an older comprehensive plan without layers or files keeps its themes and its map alone', async (assert) => {
    const rows = [
      { objektid: 'g-1', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometrityp: 'Polygon', geometri: square(16.1, 58.6) },
      { objektid: 'g-2', tema: 'lis', innehallstyp: 'LIS-område', geometrityp: 'Polygon', geometri: square(16.12, 58.6) },
    ].map((o) => plan.OP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name])));
    const meta = await dsFiles.createDataset({ name: 'Äldre ÖP', kind: 'plan', columns: plan.OP_COLUMNS, rows, files: [{ name: 'op.gpkg', kind: 'original', bytes: bytes('x') }], meta: { plan: { slag: 'oversiktsplan', namn: 'Äldre ÖP' } } });
    created.push(meta.id);
    await withApp(async (shell) => {
      const pv = await planView(shell, await datasets.get(meta.id), tiles().factory);
      try {
        assert.ok(!pv.where.center.querySelector('[data-plan-tabs]') && !pv.where.center.querySelector('[data-plan-split]'), 'no tabs and no description beside the map');
        assert.deepEqual(switchesIn(pv.where.right).map((s) => s.getAttribute('data-layer-switch')), ['markochvattenanvandning', 'lis'], 'a layer per theme');
        assert.equal(pv.where.right.querySelectorAll('[data-layer-group-show]').length, 0, 'one group, named after the dataset');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 40000);

  test('layers view: three layers of two GeoPackages on one map, shown and hidden, with a feature\'s attributes and the table a button away', async (assert) => {
    const columns = ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'].map((name) => ({ name, type: name === 'ordning' ? 'integer' : 'text' }));
    const rows = [
      ['vagar', 'vag.gpkg', '1', 'LINESTRING', line(17.0, 60.0), JSON.stringify({ namn: 'E4', bredd: 7.5 }), 0],
      ['vagar', 'vag.gpkg', '2', 'LINESTRING', line(17.02, 60.01), JSON.stringify({ namn: 'Väg 76', bredd: 6 }), 1],
      ['byggnader', 'vag.gpkg', '1', 'POLYGON', square(17.01, 60.0), JSON.stringify({ andamal: '<b>Bostad</b>' }), 2],
      ['brunnar', 'vatten.gpkg', '1', 'POINT', point(17.03, 60.02), JSON.stringify({ djup: 12 }), 3],
    ];
    const layersMeta = { filer: ['vag.gpkg', 'vatten.gpkg'], lager: [{ namn: 'vagar', fil: 'vag.gpkg', geometrityp: 'LINESTRING', antal: 2, crs: 'EPSG:3006' }, { namn: 'byggnader', fil: 'vag.gpkg', geometrityp: 'POLYGON', antal: 1, crs: 'EPSG:3006' }, { namn: 'brunnar', fil: 'vatten.gpkg', geometrityp: 'POINT', antal: 1, crs: 'EPSG:3006' }] };
    const meta = await dsFiles.createDataset({ name: 'Tre lager', kind: 'layers', columns, rows, meta: { layers: layersMeta } });
    created.push(meta.id);
    const ds = await datasets.get(meta.id);
    const kinds = D.require('data/kinds');
    assert.ok(ds.kind === 'layers' && ds.layers && ds.layers.lager.length === 3, 'the kind and its layers kept: ' + JSON.stringify({ kind: ds.kind, layers: ds.layers }));
    assert.equal(kinds.ownView(ds), 'layers');
    assert.ok(kinds.summary(ds).includes('3'), kinds.summary(ds));
    await withApp(async (shell, root) => {
      const where = target();
      const { made, factory } = tiles();
      let tabled = 0;
      const view = D.require('ui/bearbeta/layers-view').create(shell.ctx, { onTable: () => { tabled++; }, tileFactory: factory });
      try {
        await view.render(ds, where);
        const mapEl = await waitFor(() => where.center.querySelector('.dm-layers-view[data-layers-drawn="3"]'), 10000, 'three layers drawn');
        assert.ok(mapEl, 'one map');
        assert.deepEqual(Array.from(where.right.querySelectorAll('[data-layer-group]')).map((g) => g.getAttribute('data-layer-group')), ['vag.gpkg', 'vatten.gpkg'], 'per file');
        assert.deepEqual(switchesIn(where.right).map((s) => s.getAttribute('data-layer-switch')), ['vag.gpkg::vagar', 'vag.gpkg::byggnader', 'vatten.gpkg::brunnar'], 'in the order of _meta.layers');
        assert.deepEqual(Array.from(where.right.querySelectorAll('[data-layer-legend] svg.dm-layer-swatch')).map((s) => s.getAttribute('data-mark')), ['line', 'polygon', 'point'], 'a mark per geometry in the legend');
        const syms = layerList.symbols(view.state.layers);
        assert.equal(new Set(view.state.layers.map((l) => signature(syms.get(l.key)))).size, 3, 'three symbols');
        const count = () => view.groups.filter((g) => olh.shows(view.handle.map, g.group)).reduce((n, g) => n + olh.featuresOf(g.group).length, 0);
        assert.equal(count(), 4, 'four features');
        /** @type {any} */ (where.right.querySelector('[data-layer-only="vag.gpkg::vagar"]')).click();
        assert.equal(count(), 2, 'only the roads');
        assert.deepEqual(layerLegendKeys(where.right), ['vag.gpkg::vagar']);
        /** @type {any} */ (where.right.querySelector('[data-layer-show-all]')).click();
        assert.equal(count(), 4);
        // A feature's attributes from egenskaper, as text.
        const houses = view.groups.find((g) => g.key === 'vag.gpkg::byggnader');
        const building = olh.featuresOf(houses.group)[0];
        olh.pick(houses.group, building);
        assert.equal(olh.colorsOf(houses.group, building).stroke, olh.hexOf(D.require('viz/theme').tokens().accent), 'marked in the accent colour');
        const kv = await waitFor(() => where.right.querySelector('[data-layers-selected]'), 3000, 'the attributes');
        assert.ok(kv.textContent.includes('andamal') && kv.textContent.includes('<b>Bostad</b>') && !kv.querySelector('b'), 'the attribute as text');
        assert.ok(kv.textContent.includes('byggnader') && kv.textContent.includes('vag.gpkg'), 'its layer and file');
        const tableBtn = Array.from(where.center.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('bearbeta.view.table'));
        /** @type {any} */ (tableBtn).click();
        assert.equal(tabled, 1, 'the table a button away');
        assert.ok(where.right.querySelector('[data-layers-facts]').textContent.includes('3'), 'the facts');
        assert.equal(made.length, 0, 'no tiles');
      } finally { view.destroy(); where.host.remove(); }
      // Bearbeta opens the kind in its own view.
      shell.activate('rita');
      shell.store.set({ selectedId: meta.id });
      await waitFor(() => root.querySelector('.dm-center .dm-layers-view[data-layers-drawn="3"]'), 15000, 'the view in Bearbeta');
      assert.ok(root.querySelectorAll('.dm-right [data-layer-switch]').length === 3, 'with its layer list');
    });
    return 'ok';
  }, 60000);

  test('op view: a colour name a row carries goes first (F108), otherwise each theme in its own symbol, and a detailed plan looks as before', async (assert) => {
    const ol = await D.require('viz/ol').ensure();
    const planLayers = D.require('ui/bearbeta/plan-layers');
    const opSymbols = D.require('viz/op-symbols');
    const catalog = D.require('data/plan-catalog');
    const C = catalog.COLORS;
    let n = 0;
    const op = (o) => Object.assign({ _i: n++, innehallstyp: '', namn: '', farg: '', lager: '', fil: '' }, o);
    const rows = [
      op({ objektid: 'u-1', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometrityp: 'Polygon', geometri: square(15.2, 59.27) }),
      op({ objektid: 'r-1', tema: 'riksintressen', innehallstyp: 'Kulturmiljövården', farg: 'Gul', geometrityp: 'Polygon', geometri: square(15.24, 59.27) }),
      op({ objektid: 'r-2', tema: 'riksintressen', innehallstyp: 'Naturvården', geometrityp: 'Polygon', geometri: square(15.26, 59.27) }),
      op({ objektid: 'l-1', tema: 'lis', innehallstyp: 'LIS-område', geometrityp: 'Polygon', geometri: square(15.28, 59.27) }),
      op({ objektid: 'v-1', tema: 'utvecklingsinriktning', innehallstyp: 'Stråk', farg: 'Blå', geometrityp: 'LineString', geometri: line(15.2, 59.29) }),
      op({ objektid: 'm-1', tema: 'miljokvalitetsnormer', innehallstyp: 'Vatten', farg: 'Röd', geometrityp: 'Point', geometri: point(15.2, 59.3) }),
      op({ objektid: 'm-2', tema: 'miljokvalitetsnormer', innehallstyp: 'Luft', farg: 'Ofärgad', geometrityp: 'Point', geometri: point(15.21, 59.3) }),
    ];
    const sym = (id) => opSymbols.symbolOf(rows.find((r) => r.objektid === id));
    assert.equal(sym('u-1').fill, plan.OP_USE_COLORS.bostadsbebyggelse, 'land use in its colour');
    assert.deepEqual([sym('r-1').stroke, sym('r-1').hatch], [C.gul, 'back'], 'a national interest in the colour it names, hatched');
    assert.ok(sym('r-2').stroke !== C.gul && sym('r-2').hatch === 'back', 'another in its kind\'s colour');
    assert.equal(opSymbols.symbolOf(op({ objektid: 'u-2', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', farg: '#123ABC', geometrityp: 'Polygon', geometri: square(15.2, 59.27) })).fill, '#123abc', 'the municipality\'s own code before the app\'s colour');
    assert.equal(sym('v-1').stroke, C.blå, 'a line in the colour it names');
    assert.equal(sym('m-1').fill, C.röd, 'a point in the colour it names');
    assert.equal(sym('m-2').fill, opSymbols.THEME.miljokvalitetsnormer.color, '"Ofärgad" is no colour, so the theme\'s');
    // The layers list them with the symbol most of their rows are drawn in, and no layer brings colours per row any more.
    const layers = planLayers.of(rows, { slag: 'oversiktsplan', name: 'Färgprov' });
    assert.ok(layers.every((l) => l.swatch && !(l.symbol && l.symbol.byRow)), 'a swatch of their own');
    assert.equal(layers.find((l) => l.key === 'lis').symbol.color, opSymbols.THEME.lis.color, 'LIS in its colour');
    // A detailed plan is drawn as before the layer list: uses in Boverket's colours, outlines in the plan map's, strokes at full opacity.
    const dp = [
      { _i: 0, objektid: 'a', objekttyp: 'planomrade', farg: '', geometrityp: 'Polygon', geometri: square(16, 58, 0.05) },
      { _i: 1, objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', farg: 'Gul', geometrityp: 'Polygon', geometri: square(16.01, 58.01) },
      { _i: 2, objektid: 'c', objekttyp: 'anvandning', beteckning: 'GATA', farg: '', geometrityp: 'Polygon', geometri: square(16.02, 58.01) },
      { _i: 3, objektid: 'd', objekttyp: 'egenskap', beteckning: 'e1', farg: '', geometrityp: 'Polygon', geometri: square(16.03, 58.01) },
      { _i: 4, objektid: 'e', objekttyp: 'egenskap', beteckning: '', farg: '', geometrityp: 'Point', geometri: point(16.03, 58.02) },
    ];
    const dpLayers = planLayers.of(dp, { slag: 'detaljplan', name: 'DP' });
    const dpSyms = layerList.symbols(dpLayers);
    const pick = (s) => [s.color, s.weight, s.dashArray, s.fillColor, s.fillOpacity, s.opacity];
    assert.deepEqual(pick(layerList.styleOf(dpSyms.get('anvandning'), dp[1])), ['#4a4f57', 1, null, C.gul, 0.6, 1], 'B yellow');
    assert.deepEqual(pick(layerList.styleOf(dpSyms.get('anvandning'), dp[2])), ['#4a4f57', 1, null, C.ljusgrå, 0.6, 1], 'GATA light grey');
    assert.deepEqual(pick(layerList.styleOf(dpSyms.get('egenskap'), dp[3])), ['#1f6fb2', 1.5, '6 4', '#1f6fb2', 0, 1], 'a property provision as a blue dashed outline');
    assert.deepEqual(pick(layerList.styleOf(dpSyms.get('planomrade'), dp[0])), ['#111111', 3, null, '#111111', 0, 1], 'the plan boundary in black');
    const dpPoint = layerList.olStyle(ol, dpSyms.get('egenskap'), dp[4]).getImage();
    assert.deepEqual([dpPoint.getStroke().getColor(), dpPoint.getStroke().getWidth(), dpPoint.getFill().getColor()], ['#1f6fb2', 1.5, 'rgba(31,111,178,0.7)'], 'a point in its stroke\'s colour');
    return 'ok';
  });

  test('op view: the map and the plan description beside it in a wide window, one above the other below 1100 px; the splitter\'s width is kept', async (assert) => {
    const ds = await deliveredPlan('ÖP bredvid');
    const SPLIT = D.require('ui/bearbeta/plan-sections').SPLIT_SETTING;
    const kept = await idb.getSetting(SPLIT, null);
    await idb.deleteSetting(SPLIT);
    try {
      await withApp(async (shell) => {
        let pv = await planView(shell, ds, tiles().factory);
        try {
          const box = (sel) => pv.where.center.querySelector(sel).getBoundingClientRect();
          await waitFor(() => pv.where.center.querySelector('[data-plan-split] [data-plan-side]'), 5000, 'the description beside the map');
          const map = box('.dm-plan-view'); const side = box('[data-plan-side]');
          assert.ok(map.width > 100 && map.height > 100 && side.width > 100 && side.height > 100, 'both show: ' + JSON.stringify([map.width, map.height, side.width, side.height]));
          // The window decides (tools/run-tests.ps1 at 1400 and at -Width 768): side by side, or the text below the map.
          if (matchMedia('(max-width: 1099px)').matches) {
            assert.ok(side.top >= map.bottom - 1 && Math.abs(side.left - map.left) < 2, 'stacked below 1100 px: ' + JSON.stringify([map.bottom, side.top]));
            assert.equal(getComputedStyle(pv.where.center.querySelector('dm-splitter[for="pane"]')).display, 'none', 'no splitter when stacked');
          } else {
            assert.ok(side.left >= map.right - 1 && Math.abs(side.top - map.top) < 2, 'side by side: ' + JSON.stringify([map.right, side.left]));
            const splitter = /** @type {HTMLElement} */ (pv.where.center.querySelector('dm-splitter[for="pane"]'));
            assert.equal(splitter.getAttribute('role'), 'separator');
            splitter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
            const wider = box('[data-plan-side]').width;
            assert.ok(Math.abs(wider - side.width - 16) < 2, 'ArrowLeft widens the description: ' + [side.width, wider]);
            const saved = await waitFor(async () => { const v = await idb.getSetting(SPLIT, null); return typeof v === 'number' ? v : null; }, 3000, 'the width kept');
            assert.ok(Math.abs(saved - wider) < 2, 'kept as ' + saved);
            pv.close();
            pv = await planView(shell, ds, tiles().factory);
            await waitFor(() => pv.where.center.querySelector('[data-plan-side]'), 5000, 'drawn again');
            assert.ok(Math.abs(box('[data-plan-side]').width - wider) < 2, 'the same width the next time');
          }
        } finally { pv.close(); }
      });
    } finally { if (kept === null) await idb.deleteSetting(SPLIT); else await idb.setSetting(SPLIT, kept); }
    return 'ok';
  }, 60000);

  test('op view: an arrow past a group in Utpekade och markerade moves an area to that group, its theme and layer changed, and the inspector chooses the group (B-128)', async (assert) => {
    const ds = await deliveredPlan('ÖP slag');
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { center, right } = pv.where;
        const under = (group, id) => right.querySelector(`[data-plan-stack-level="op:${group}"] [data-plan-stack-area="${id}"]`);
        const ok = async () => { const b = await waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button'), 5000, 'Flytta'); /** @type {any} */ (b).click(); };
        const rowOf = async (id) => { const hd = await datasets.ensureOpen(ds.id); const r = await hd.engine.exec('select tema, innehallstyp, lager from data where objektid = ?', [id]); return r[0].values[0]; };
        // Verksamheter and the development area Stråket side by side.
        pv.view.selectBox(extentOf(pv.view, [15.2405, 59.2705], [15.265, 59.275]));
        await waitFor(() => under('markochvattenanvandning', 'o-3') && under('utvecklingsinriktning', 'u-1'), 3000, 'two groups listed');
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        const up = await waitFor(() => right.querySelector('[data-plan-stack-up="o-3"][data-plan-stack-kind="utvecklingsinriktning"]'), 10000, 'the arrow past the group');
        const above = right.querySelector('[data-plan-stack-up="u-1"]');
        assert.ok(above.hasAttribute('disabled') && !above.hasAttribute('data-plan-stack-kind'), 'nothing moves into the plan boundary');
        const before = (await datasets.log(ds.id)).length;
        (up.querySelector('button') || up).click();
        await ok();
        await waitFor(() => under('utvecklingsinriktning', 'o-3'), 10000, 'Verksamheter in the development group');
        const [tema, typ, lager] = await rowOf('o-3');
        const [, , lagerU] = await rowOf('u-1');
        assert.ok(tema === 'utvecklingsinriktning' && lager === lagerU && typ, 'the theme, the group\'s layer and a content type: ' + [tema, typ, lager].join());
        assert.equal((await datasets.log(ds.id)).length, before + 1, 'one step of the plan\'s log');
        // The inspector's Grupp, with the area chosen, moves it back without asking.
        const group = /** @type {any} */ (await waitFor(() => right.querySelector('[data-plan-area-edit="o-3"] [data-plan-area-group]'), 10000, 'Grupp'));
        assert.equal(group.value, 'utvecklingsinriktning', 'its group');
        group.value = 'markochvattenanvandning';
        group.dispatchEvent(new Event('change'));
        await waitFor(() => under('markochvattenanvandning', 'o-3'), 10000, 'back among the land uses');
        assert.equal((await rowOf('o-3'))[0], 'markochvattenanvandning', 'the theme back');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 90000);

  test('op view: Shift-click and a rectangle choose several areas; the inspector lists the union of their sections with the areas each covers, and Visa i planbeskrivningen goes to the text', async (assert) => {
    const ds = await deliveredPlan('ÖP urval');
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { center, right } = pv.where;
        const mapEl = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        const click = (id, shift) => drawnFor(pv.view, id)[0].fire('click', { originalEvent: { shiftKey: !!shift } });
        const listed = () => Array.from(right.querySelectorAll('[data-plan-object-sections] [data-plan-object-section]')).map((li) => li.getAttribute('data-plan-object-section'));
        click('o-1');
        await waitFor(() => listed().join() === 'op_s1,op_b1', 3000, 'one area');
        click('o-2', true);
        await waitFor(() => right.querySelector('[data-plan-picked="2"]'), 3000, 'two chosen');
        assert.deepEqual(listed(), ['op_s1', 'op_s2', 'op_b1'], 'the union, ställningstaganden first');
        const covers = (a) => right.querySelector(`[data-plan-object-section="${a}"] [data-plan-covers]`).textContent;
        assert.ok(covers('op_s1').includes('Bostadsbebyggelse') && !covers('op_s1').includes('Grönområde'), 'op_s1 covers the first: ' + covers('op_s1'));
        assert.ok(covers('op_s2').includes('Grönområde'), 'op_s2 covers the second');
        assert.equal(mapEl.getAttribute('data-plan-picked'), '2', 'both drawn as chosen');
        // What is chosen is the first section after Fråga AI and the tool's options (B-153, B-154).
        const firstOwn = Array.from(right.children).find((x) => !x.hasAttribute('data-ai-section') && !x.hasAttribute('data-plan-tools-panel'));
        assert.ok(firstOwn && firstOwn.hasAttribute('data-plan-focus'), 'what is chosen is at the top of the inspector');
        click('o-2', true);
        await waitFor(() => !right.querySelector('[data-plan-picked]') && listed().join() === 'op_s1,op_b1', 3000, 'Shift-click again removes it');
        // A rectangle over the first two uses; the plan boundary, which it also meets, is never chosen.
        const hits = pv.view.selectBox(extentOf(pv.view, [15.205, 59.2705], [15.225, 59.275]));
        assert.deepEqual(hits.map((r) => r.objektid).sort(), ['o-1', 'o-2'], 'the areas the rectangle meets');
        await waitFor(() => right.querySelector('[data-plan-picked="2"]'), 3000, 'two by the rectangle');
        // Utpekade och markerade has a heading per group of the legend.
        const heads = Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-level]'));
        assert.ok(heads.length && heads.every((el) => el.getAttribute('data-plan-stack-level').startsWith('op:') && el.querySelector('h5').textContent === D.require('viz/op-symbols').groupLabel(el.getAttribute('data-plan-stack-level').slice(3))), 'the groups as headings: ' + heads.map((el) => el.getAttribute('data-plan-stack-level')).join());
        // Shift and drag on the map itself adds the third.
        await drag(pv.view, [15.2405, 59.2705], [15.245, 59.275], true);
        await waitFor(() => right.querySelector('[data-plan-picked="3"]'), 3000, 'the third added by Shift and drag');
        // Markera med rektangel in the view bar: the next drag, without Shift, chooses only what it meets, and the mode ends.
        const boxBtn = /** @type {HTMLElement} */ (center.querySelector('[data-view-tool="selectBox"] button'));
        boxBtn.click();
        assert.ok(boxBtn.getAttribute('aria-pressed') === 'true' && mapEl.hasAttribute('data-plan-box-mode'), 'Markera med rektangel on');
        await drag(pv.view, [15.2605, 59.2705], [15.265, 59.275], false);
        await waitFor(() => listed().join() === 'op_s1' && !right.querySelector('[data-plan-picked]'), 3000, 'only the development area');
        assert.ok(boxBtn.getAttribute('aria-pressed') === 'false' && !mapEl.hasAttribute('data-plan-box-mode'), 'and the mode ends');
        // Visa i planbeskrivningen scrolls the text beside the map to the section and marks it.
        /** @type {any} */ (right.querySelector('[data-plan-reveal="op_s1"]')).click();
        const s1 = /** @type {HTMLElement} */ (center.querySelector('[data-plan-text] [data-plan-section="op_s1"]'));
        assert.ok(s1.classList.contains('dm-plan-section-current') && document.activeElement === s1.querySelector('h4'), 'at the section in the text');
        assert.ok(!mapEl.hidden, 'the map stays');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('op view: the inspector finds an area\'s sections whatever the case, braces or document of its links, marks a link the text only gives as Nämnd i texten, and says why when it cannot: an area without identity, a plan without links', async (assert) => {
    const columns = plan.OP_COLUMNS.concat([{ name: 'lager', type: 'text' }, { name: 'fil', type: 'text' }]);
    const row = (o) => columns.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name]));
    const area = (id, namn, x) => row({ objektid: id, tema: 'omrade', innehallstyp: 'Område', namn, geometrityp: 'Polygon', geometri: square(x, 58.5), lager: 'omraden', fil: 'plan.gpkg' });
    /** A plan with the side tables as given, `kalla` included or not. */
    async function made(name, links, withSource) {
      const meta = await dsFiles.createDataset({ name, kind: 'plan', columns, rows: [area('{AB12-UPPER}', 'Hamnen', 16.0), area('b2', 'Torget', 16.02), area('', 'Utan id', 16.04)], files: [{ name: 'plan.gpkg', kind: 'plankarta', bytes: bytes('SQLite format 3\u0000') }], meta: { plan: { slag: 'oversiktsplan', namn: name, leverans: { filer: [], varningar: [], kopplingar: links.length ? undefined : { antal: 0, kallor: [], omraden: 3, omradenUtan: 3, avsnitt: 2, avsnittUtan: 2, stallningstaganden: 2, stallningstagandenUtan: 2, orsaker: ['notable', 'nocolumn', 'nomention'] } } } } });
      created.push(meta.id);
      const hd = await datasets.ensureOpen(meta.id);
      await hd.engine.run('create table _sections (avsnitt text, dokument text, rubrik text, text text, typ text, ordning integer)');
      await hd.engine.run(`create table _section_links (avsnitt text, objektid text, dokument text, typ text${withSource ? ', kalla text' : ''})`);
      await hd.engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', ['st_1', 'text.docx', 'Hamnen utvecklas', 'Hamnen blir en stadsdel.', 'Ställningstagande', 1]);
      await hd.engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', ['st_2', 'text.docx', 'Torget', 'Torget behålls.', 'Ställningstagande', 2]);
      for (const l of links) await hd.engine.run(`insert into _section_links values (?, ?, ?, ?${withSource ? ', ?' : ''})`, withSource ? l : l.slice(0, 4));
      await datasets.save(meta.id);
      return datasets.get(meta.id);
    }
    // The row keeps '{AB12-UPPER}'; its link says 'ab12-upper' and has no document; the other link is one the text only gives.
    const linked = await made('ÖP id-former', [['st_1', 'ab12-upper', '', 'Ställningstagande', 'modell'], ['st_2', 'B2', 'text.docx', 'Ställningstagande', 'text']], true);
    const bare = await made('ÖP utan kopplingar', [], false);
    await withApp(async (shell) => {
      let pv = await planView(shell, linked, tiles().factory);
      try {
        const { right, center } = pv.where;
        const sectionsOf = () => Array.from(right.querySelectorAll('[data-plan-object-sections] [data-plan-object-section]')).map((li) => li.getAttribute('data-plan-object-section'));
        drawnFor(pv.view, '{AB12-UPPER}')[0].fire('click');
        await waitFor(() => sectionsOf().join() === 'st_1', 3000, 'found in spite of case, braces and an empty document');
        assert.ok(!right.querySelector('[data-plan-object-section="st_1"] [data-plan-link-text]'), 'a link of the model is no inferred one');
        drawnFor(pv.view, 'b2')[0].fire('click');
        await waitFor(() => sectionsOf().join() === 'st_2', 3000, 'by its id in other case');
        assert.ok(right.querySelector('[data-plan-object-section="st_2"] [data-plan-link-text]').textContent === t('plan.link.text'), 'Nämnd i texten');
        assert.ok(center.querySelector('[data-plan-section="st_2"] [data-plan-link-text]'), 'and in the text beside the map');
        drawnFor(pv.view, '')[0].fire('click');
        await waitFor(() => right.querySelector('[data-plan-object-note="plan.sections.object.noid"]'), 3000, 'an area without identity says so');
        pv.close();
        pv = await planView(shell, bare, tiles().factory);
        drawnFor(pv.view, 'b2')[0].fire('click');
        await waitFor(() => pv.where.right.querySelector('[data-plan-object-note="plan.sections.object.nolinks"]'), 3000, 'a plan without links says so');
        tab(pv.where, t('plan.tab.files')).click();
        const links = /** @type {HTMLElement} */ (pv.where.center.querySelector('[data-plan-files] [data-plan-links]'));
        assert.equal(links.getAttribute('data-plan-links'), '0', 'Filer counts no links');
        assert.ok(links.querySelector('[data-plan-links-why]').textContent.includes(t('plan.links.why.notable')), 'and says why');
        assert.ok(links.querySelector('[data-plan-relink]'), 'with Läs kopplingarna igen');
        // A rectangle over all three chooses them; the union is still nothing, and that is said.
        pv.view.selectBox(extentOf(pv.view, [15.99, 58.49], [16.06, 58.52]));
        await waitFor(() => pv.where.right.querySelector('[data-plan-picked="3"]') && pv.where.right.querySelector('[data-plan-object-note="plan.sections.object.nolinks"]'), 3000, 'three chosen, no links');
      } finally { pv.close(); }
    });
    // The box test itself: inside, over a corner, across, around, a hole, a line through, a point outside.
    const pl = D.require('data/plan-links');
    const sq = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] };
    const holed = { type: 'Polygon', coordinates: sq.coordinates.concat([[[2, 2], [8, 2], [8, 8], [2, 8], [2, 2]]]) };
    assert.ok(pl.boxHits(sq, [2, 2, 3, 3]) && pl.boxHits(sq, [-1, -1, 1, 1]) && pl.boxHits(sq, [-5, 4, 15, 5]) && pl.boxHits(sq, [-1, -1, 11, 11]) && !pl.boxHits(sq, [11, 11, 12, 12]));
    assert.ok(!pl.boxHits(holed, [4, 4, 5, 5]) && pl.boxHits(holed, [1, 1, 3, 3]), 'a box in a hole meets nothing');
    assert.ok(pl.boxHits({ type: 'LineString', coordinates: [[-5, 5], [15, 5]] }, [4, 4, 6, 6]) && !pl.boxHits({ type: 'Point', coordinates: [1, 1] }, [2, 2, 3, 3]));
    return 'ok';
  }, 60000);

  test('op view: the legend in the order of BFS 2024:2 draws each category as the map does, chooses its areas, and lists the ställningstaganden of its themes, which are grouped the same way beside the map and linked both ways', async (assert) => {
    const ds = await deliveredPlan('ÖP teckenförklaring');
    const hd = await datasets.ensureOpen(ds.id);
    await hd.engine.run('insert into _sections values (?, ?, ?, ?, ?, ?)', ['op_s3', 'planbeskrivning.docx', 'Slottets kulturmiljö', 'Riksintresset tillgodoses.', 'Ställningstagande', 5]);
    await hd.engine.run('insert into _section_links values (?, ?, ?, ?)', ['op_s3', 'r-1', 'planbeskrivning.docx', '']);
    await datasets.save(ds.id);
    const opSymbols = D.require('viz/op-symbols');
    await withApp(async (shell) => {
      const pv = await planView(shell, await datasets.get(ds.id), tiles().factory);
      try {
        const { center, right } = pv.where;
        const mapEl = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        // Every object on the map stands in one entry, and each is drawn in its entry's colours; the swatch is the entry's symbol.
        const groups = pv.view.legend.groups();
        const inLegend = groups.flatMap((g) => g.entries.flatMap((e) => e.rows));
        assert.equal(inLegend.length, pv.view.state.rows.filter((r) => r.geometri).length, 'every object once');
        for (const g of groups) for (const e of g.entries) {
          const btn = right.querySelector(`[data-op-legend-group="${g.id}"] [data-op-entry="${CSS.escape(e.key)}"]`);
          assert.ok(btn && btn.querySelector(`canvas[data-op-symbol="${CSS.escape(e.key)}"]`), 'the entry and its swatch: ' + e.key);
          for (const r of e.rows) {
            const drawn = drawnFor(pv.view, r.objektid)[0].options;
            assert.deepEqual([drawn.color, drawn.fillColor], [e.sym.stroke, e.sym.fill], `${r.objektid} drawn as its entry`);
            assert.equal(opSymbols.symbolOf(r).key, e.key);
          }
        }
        // The count stands beside the layer's name, never on it, in the inspector's own width; a long word is parted with a hyphen (G567).
        right.style.width = '240px';
        for (const item of right.querySelectorAll('.dm-layer-item')) { const name = item.querySelector('dm-switch > label').getBoundingClientRect(); const count = item.querySelector('.dm-layer-count').getBoundingClientRect(); assert.ok(name.width > 0 && name.right <= count.left + 1, `${item.textContent.trim()}: ${Math.round(name.right)} ≤ ${Math.round(count.left)}`); }
        right.style.width = ''; assert.ok(right.querySelector('[data-op-legend]').textContent.includes('Bostads\u00ADbebyggelse'), 'where a word may be parted');
        // All of its areas marked: a comprehensive plan has no order of uses and property areas to break (G565), though its boundary comes last in the file.
        for (const g of groups) for (const e of g.entries) { const b = /** @type {any} */ (right.querySelector(`[data-op-entry="${CSS.escape(e.key)}"]`)); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }
        await waitFor(() => right.querySelectorAll('[data-plan-stack] [data-plan-stack-area]').length > 3, 5000, 'the areas marked'); assert.ok(!right.querySelector('[data-plan-stack-wrong]'), 'no order against the rules');
        for (const b of Array.from(right.querySelectorAll('[data-op-entry][aria-pressed="true"]')).map((x) => x.getAttribute('data-op-entry'))) /** @type {any} */ (right.querySelector(`[data-op-entry="${CSS.escape(String(b))}"]`)).click();
        await waitFor(() => !Number(mapEl.getAttribute('data-plan-picked') || 0), 3000, 'none marked');
        // A category chooses its areas; the inspector then lists the area's ställningstagande (area → text).
        const housing = groups.find((g) => g.id === 'markochvattenanvandning').entries.find((e) => e.sym.category === 'bostadsbebyggelse');
        /** @type {any} */ (right.querySelector(`[data-op-entry="${CSS.escape(housing.key)}"]`)).click();
        await waitFor(() => mapEl.getAttribute('data-plan-picked') === '1', 3000, 'housing chosen');
        assert.equal(pv.view.state.picked[0].objektid, 'o-1');
        const listed = await waitFor(() => { const l = Array.from(right.querySelectorAll('[data-plan-object-sections] [data-plan-object-section]')).map((li) => li.getAttribute('data-plan-object-section')); return l.length ? l : null; }, 3000, 'its sections');
        assert.ok(listed.includes('op_s1'), 'its ställningstagande: ' + listed.join(', '));
        // Each group lists the ställningstaganden of its areas.
        const statementsIn = (id) => Array.from(right.querySelectorAll(`[data-op-statements="${id}"] [data-op-statement]`)).map((b) => b.getAttribute('data-op-statement'));
        assert.deepEqual(statementsIn('markochvattenanvandning'), ['op_s1', 'op_s2'], 'land use\'s');
        assert.deepEqual(statementsIn('riksintressen'), ['op_s3'], 'the national interests\'');
        assert.deepEqual(statementsIn('utvecklingsinriktning'), ['op_s1'], 'a ställningstagande under every theme it concerns');
        // Text → map: a ställningstagande in the legend marks its areas and opens its text beside the map.
        /** @type {any} */ (right.querySelector('[data-op-statement="op_s3"]')).click();
        await waitFor(() => mapEl.getAttribute('data-plan-marked') === '1', 3000, 'its area marked');
        const text = /** @type {HTMLElement} */ (center.querySelector('[data-plan-text]'));
        assert.ok(text.querySelector('[data-plan-section="op_s3"]').classList.contains('dm-plan-section-current'), 'its text the current one');
        // Beside the map the ställningstaganden stand under the theme most of their areas belong to, in the legend's order.
        assert.deepEqual(Array.from(text.querySelectorAll('[data-plan-statements] [data-plan-theme]')).map((g) => g.getAttribute('data-plan-theme')), ['markochvattenanvandning', 'riksintressen']);
        assert.deepEqual(Array.from(text.querySelectorAll('[data-plan-theme="riksintressen"] [data-plan-section]')).map((a) => a.getAttribute('data-plan-section')), ['op_s3']);
        assert.ok(text.querySelector('[data-plan-theme="riksintressen"] .dm-plan-theme-head').textContent.includes(t('plan.theme.riksintressen')), 'under its theme\'s name');
        // Hidden layers leave the legend, with their ställningstaganden.
        const ri = pv.view.state.layers.filter((l) => l.tema === 'riksintressen');
        for (const l of ri) /** @type {any} */ (right.querySelector(`[data-layer-switch="${l.key}"]`)).querySelector('input').click();
        await waitFor(() => !right.querySelector('[data-op-legend-group="riksintressen"]'), 3000, 'the national interests out of the legend');
        assert.ok(right.querySelector('[data-op-legend-group="markochvattenanvandning"]'), 'the rest stays');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('op view: every legend category is shown and hidden by its eye and marks and unmarks its areas; a tap on an area marks it alone and again unmarks it; Markera flera and the menu of a finger held still add areas without a key; Avmarkera clears', async (assert) => {
    const ds = await deliveredPlan('ÖP markera');
    const opSymbols = D.require('viz/op-symbols');
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { center, right } = pv.where;
        const mapEl = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        const rowOf = (id) => pv.view.state.rows.find((r) => r.objektid === id);
        const keyOf = (id) => opSymbols.symbolOf(rowOf(id)).key;
        const picked = () => pv.view.state.picked.map((r) => r.objektid).sort();
        const entry = (id) => /** @type {HTMLElement} */ (right.querySelector(`[data-op-entry="${CSS.escape(keyOf(id))}"]`));
        const eye = (id) => /** @type {any} */ (right.querySelector(`[data-op-eye="${CSS.escape(keyOf(id))}"]`));
        const press = (el) => /** @type {HTMLElement} */ (el.tagName === 'DM-BUTTON' ? el.querySelector('button') : el).click();
        // The eye hides only its category; the entry stays, dimmed and off, and shows it again. Both are buttons with a label.
        assert.ok(eye('o-1').querySelector('button').getAttribute('aria-label') && eye('o-1').querySelector('button').getAttribute('aria-pressed') === 'true', 'an eye with its label, pressed while shown');
        assert.equal(entry('o-1').tagName, 'BUTTON', 'the category a button of its own');
        eye('o-1').querySelector('button').focus();
        press(eye('o-1'));
        await waitFor(() => drawnFor(pv.view, 'o-1').length === 0, 3000, 'housing hidden');
        assert.ok(drawnFor(pv.view, 'o-2').length === 1 && drawnFor(pv.view, 'o-3').length === 1, 'the other uses still show');
        assert.ok(entry('o-1') && entry('o-1').disabled && entry('o-1').closest('[data-op-off]'), 'the entry stays, dimmed and off');
        assert.equal(eye('o-1').querySelector('button').getAttribute('aria-pressed'), 'false');
        assert.equal(document.activeElement, eye('o-1').querySelector('button'), 'the focus stays on the eye');
        // A hidden category is never chosen.
        pv.view.pick([rowOf('o-1'), rowOf('o-2')], { add: true });
        assert.deepEqual(picked(), ['o-2'], 'only what shows');
        pv.view.pick([]);
        press(eye('o-1'));
        await waitFor(() => drawnFor(pv.view, 'o-1').length === 1, 3000, 'housing again');
        // Visa alla in Lager shows the hidden categories again.
        press(eye('o-2'));
        await waitFor(() => drawnFor(pv.view, 'o-2').length === 0, 3000, 'green hidden');
        /** @type {any} */ (right.querySelector('[data-layer-show-all]')).click();
        await waitFor(() => drawnFor(pv.view, 'o-2').length === 1 && !right.querySelector('[data-op-off]'), 3000, 'Visa alla shows it');
        // A category marks its areas and unmarks them; categories add up; Avmarkera clears.
        press(entry('o-1'));
        await waitFor(() => mapEl.getAttribute('data-plan-picked') === '1', 3000, 'housing marked');
        assert.equal(entry('o-1').getAttribute('aria-pressed'), 'true');
        press(entry('o-2'));
        await waitFor(() => mapEl.getAttribute('data-plan-picked') === '2', 3000, 'and green');
        assert.deepEqual(picked(), ['o-1', 'o-2'], 'added, not replaced');
        press(entry('o-1'));
        await waitFor(() => mapEl.getAttribute('data-plan-picked') === '1', 3000, 'housing unmarked');
        assert.deepEqual(picked(), ['o-2']);
        assert.equal(entry('o-1').getAttribute('aria-pressed'), 'false');
        press(/** @type {any} */ (right.querySelector('[data-op-clear]')));
        await waitFor(() => mapEl.getAttribute('data-plan-picked') === '0' && !right.querySelector('[data-op-clear]'), 3000, 'cleared');
        // On the map: a tap marks one area alone, a tap on it again unmarks it.
        drawnFor(pv.view, 'o-1')[0].fire('click');
        assert.deepEqual(picked(), ['o-1']);
        drawnFor(pv.view, 'o-2')[0].fire('click');
        assert.deepEqual(picked(), ['o-2'], 'another tap chooses another alone');
        drawnFor(pv.view, 'o-2')[0].fire('click');
        assert.deepEqual(picked(), [], 'the same again unmarks it');
        // Markera flera in the bar under the map: every tap adds or takes away.
        const many = /** @type {HTMLElement} */ (center.querySelector('dm-view-bar [data-view-tool="selectMany"] button'));
        assert.ok(many && many.getAttribute('aria-label'), 'Markera flera in the view bar');
        many.click();
        await waitFor(() => many.getAttribute('aria-pressed') === 'true' && mapEl.hasAttribute('data-plan-many'), 3000, 'on');
        drawnFor(pv.view, 'o-1')[0].fire('click');
        drawnFor(pv.view, 'o-2')[0].fire('click');
        assert.deepEqual(picked(), ['o-1', 'o-2'], 'two by taps');
        drawnFor(pv.view, 'o-1')[0].fire('click');
        assert.deepEqual(picked(), ['o-2'], 'a tap takes one away');
        many.click();
        await waitFor(() => many.getAttribute('aria-pressed') === 'false', 3000, 'off');
        // A finger held still opens the map's menu, where the area is added (F879 a, G2); the mouse held still adds it as before. A move or a second finger cancels it; no menu of the browser on the map.
        const vp = pv.view.handle.map.getViewport();
        const at = [15.245, 59.275];
        // The map's size first: finger-sized buttons (a touch screen on the machine) wrap the view bar of this narrow map, and the
        // map hears its new size a frame later, so a pixel reckoned before would miss the area.
        pv.view.handle.map.updateSize();
        pv.view.handle.map.getView().setCenter(pv.view.handle.toMap(at));
        pv.view.handle.map.renderSync();
        // A lifted finger is heard where it was put down. The view stands still in the window meanwhile, as in the app: the page of tests is scrolled by Firefox when what lies above grows.
        pv.where.host.style.position = 'fixed';
        const place = () => { const px = pv.view.handle.map.getPixelFromCoordinate(pv.view.handle.toMap(at)); const r = vp.getBoundingClientRect(); return [r.left + px[0], r.top + px[1]]; }; let put = place();
        const lift = (extra) => { vp.dispatchEvent(new PointerEvent('pointerup', Object.assign({ bubbles: true, cancelable: true, composed: true, clientX: put[0], clientY: put[1], pointerId: 7, isPrimary: true, button: 0, buttons: 0 }, extra))); };
        const menuNow = () => /** @type {any} */ (document.querySelector('.dm-menu [data-menu-item]')) && document.querySelector('.dm-menu:has([data-menu-item])'); const item = (id) => /** @type {any} */ (menuNow().querySelector(`[data-menu-item="${id}"]`));
        const held = async () => { put = place(); olh.pointer(pv.view, 'pointerdown', at, { pointerType: 'touch' }); await wait(700); assert.deepEqual(picked(), before, 'nothing changes while it is held'); lift({ pointerType: 'touch' }); await waitFor(menuNow, 3000, 'the menu'); assert.ok(item('add'), `the area is under the finger: ${Array.from(menuNow().querySelectorAll('[data-menu-item]')).map((x) => x.getAttribute('data-menu-item'))}`); await wait(350); assert.deepEqual(picked(), before, 'nor by the menu itself'); };
        let before = ['o-2']; await held(); assert.ok(item('add') && item('only') && item('zoom') && item('many') && item('none') && item('fit'), 'what the area and the map take'); assert.equal(item('add').textContent.trim(), t('plan.menu.add'));
        item('add').click(); await waitFor(() => picked().includes('o-3'), 3000, 'added from the menu');
        before = ['o-2', 'o-3']; await held(); assert.equal(item('add').textContent.trim(), t('plan.menu.remove')); item('add').click(); await waitFor(() => !picked().includes('o-3'), 3000, 'taken away from the menu');
        put = place(); olh.pointer(pv.view, 'pointerdown', at, { pointerType: 'mouse' }); await wait(700); lift({ pointerType: 'mouse' });
        await waitFor(() => picked().includes('o-3'), 3000, 'the mouse held still adds as before'); assert.ok(!menuNow(), 'and opens no menu'); await wait(750);
        assert.deepEqual(picked(), ['o-2', 'o-3'], 'added to what was marked');
        olh.pointer(pv.view, 'pointerdown', at, { pointerType: 'touch' });
        olh.pointer(pv.view, 'pointermove', [at[0] + 0.03, at[1]], { pointerType: 'touch' });
        await wait(700);
        olh.pointer(pv.view, 'pointerup', [at[0] + 0.03, at[1]], { pointerType: 'touch', buttons: 0 });
        assert.deepEqual(picked(), ['o-2', 'o-3'], 'a drag is no long press');
        olh.pointer(pv.view, 'pointerdown', at, { pointerType: 'touch' });
        olh.pointer(pv.view, 'pointerdown', [15.205, 59.275], { pointerType: 'touch', pointerId: 8, isPrimary: false });
        await wait(700);
        olh.pointer(pv.view, 'pointerup', at, { pointerType: 'touch', buttons: 0 });
        olh.pointer(pv.view, 'pointerup', [15.205, 59.275], { pointerType: 'touch', pointerId: 8, buttons: 0 });
        assert.deepEqual(picked(), ['o-2', 'o-3'], 'a pinch is no long press'); assert.ok(!menuNow(), 'nor a menu');
        const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        vp.dispatchEvent(menu);
        assert.ok(menu.defaultPrevented, 'no context menu over the map');
        // The inspector lists the marked areas and says how to mark several with fingers.
        assert.equal(right.querySelector('[data-plan-picked]').getAttribute('data-plan-picked'), '2');
        // How to mark several with fingers is the tip of the section's heading (B-151).
        assert.ok(right.querySelector('[data-plan-select-hint] summary').getAttribute('data-tip').includes(t('plan.select.hint')), 'the hint for fingers');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('op view: a saved plan map, its export as SVG, PNG and PDF, the published page and the live chart draw the plan view\'s symbols and its legend in the order of BFS 2024:2', async (assert) => {
    const ds = await deliveredPlan('ÖP kartvy');
    const leaflet = D.require('viz/leaflet');
    const opSymbols = D.require('viz/op-symbols');
    const cols = await datasets.columns(ds.id);
    // The saved map: one layer in the plan's own symbols.
    const def = D.require('viz/plan-map').defOf(ds, cols);
    assert.ok(def.layers.length === 1 && def.layers[0].colorBy.mode === 'op', 'one layer coloured by the plan\'s symbols');
    const chart = D.require('viz/charts').create('map', ds, ds.name);
    chart.map = def;
    const prepared = await leaflet.prepare(chart);
    const item = prepared.layers[0];
    assert.equal(item.features.length, 8, 'every object');
    const ranks = item.features.map((f) => opSymbols.rankOf(f.properties));
    assert.deepEqual(ranks, ranks.slice().sort((a, b) => a - b), 'land use first, the boundary last');
    const groupsInLegend = Array.from(new Set(item.legend.map((e) => e.group)));
    assert.deepEqual(groupsInLegend, ['utvecklingsinriktning', 'markochvattenanvandning', 'riksintressen', 'plangeometri'].map((g) => opSymbols.groupLabel(g)), 'the legend\'s groups in the regulation\'s order');
    const WHO = { 'o-1': (p) => p.innehallstyp === 'Bostadsbebyggelse', 'r-1': (p) => p.namn === 'Slottet', 'p-0': (p) => p.tema === 'plangeometri' };
    const feature = (id) => item.features.find((f) => WHO[id](f.properties));
    const styleOf = (id) => item.styleOf(feature(id).properties, feature(id).geometry);
    assert.deepEqual([styleOf('o-1').fillColor, styleOf('o-1').hatch, styleOf('o-1').fillOpacity], [plan.OP_USE_COLORS.bostadsbebyggelse, null, 1], 'housing filled');
    assert.ok(styleOf('r-1').hatch === 'back' && styleOf('r-1').fillOpacity === 0, 'a national interest hatched');
    assert.ok(styleOf('p-0').dashArray && styleOf('p-0').color === '#000000', 'the boundary dash-dot');
    // SVG (and the PDF made from it): the hatch as a pattern, the dash, the groups as headings.
    const svg = leaflet.drawSvg(prepared, def, { width: 800, height: 480 });
    assert.ok(/<pattern id="dmh\d+"/.test(svg) && /fill="url\(#dmh\d+\)"/.test(svg), 'hatches as patterns');
    assert.ok(svg.includes(`stroke-dasharray="${opSymbols.THEME.plangeometri.dash.join(' ')}"`), 'the boundary\'s dash');
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    assert.ok(!doc.querySelector('parsererror'), 'well formed');
    const texts = Array.from(doc.querySelectorAll('text')).map((x) => x.textContent);
    const at = (g) => texts.indexOf(opSymbols.groupLabel(g));
    assert.ok(at('utvecklingsinriktning') >= 0 && at('utvecklingsinriktning') < at('markochvattenanvandning') && at('markochvattenanvandning') < at('riksintressen'), 'headings in order: ' + texts.join(' | '));
    assert.ok(doc.querySelectorAll('g defs pattern').length >= 1, 'the legend\'s swatches hatched too');
    const png = await leaflet.drawPng(prepared, def, { width: 400, height: 240, scale: 1 });
    assert.equal(png.type, 'image/png');
    const pdf = await leaflet.toBlob(chart, 'pdf', { width: 800, height: 480 });
    assert.equal(await pdf.slice(0, 4).text(), '%PDF');
    // The published page hatches as the app does (F166 b): the plan view's tile and shapes as code, the hatch in the data, and the
    // legend with the exports' hatched swatches; no note of a fallback.
    const html = await leaflet.htmlFor('m-op', chart);
    assert.ok(html.includes('function drawTile(') && html.includes('RegularShape') && html.includes('"hatch":"back"'), 'the hatch drawn by the plan view\'s own tile, the shapes as the app\'s map draws them');
    assert.ok(/<pattern id="dmphm-op-\d+-\d+"/.test(html) && /fill="url\(#dmphm-op-\d+-\d+\)"/.test(html) && html.includes('<h6>'), 'hatched swatches and the groups in the legend');
    assert.ok(!/l[äa]tt fyllning|light fill/.test(html), 'no fallback');
    // The live chart (Visualisera, dashboards, presentations) in OpenLayers: the same styles as the plan view.
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:640px; height:400px;';
    document.body.appendChild(host);
    const hd = await D.require('viz/ol-map').create(host, chart, { interactive: false, height: 400 });
    try {
      const layer = hd.groups[0].group;
      const f = layer.getSource().getFeatures().find((x) => x.get('dm').properties.namn === 'Slottet');
      const st = layer.getStyleFunction()(f, 1);
      assert.ok(Array.isArray(st) && st.length === 2 && st[1].getFill().getColor() instanceof CanvasPattern, 'hatched on the live map');
      assert.ok(hd.legend[0].entries.every((e) => e.sym && e.group), 'its legend with symbols and groups');
    } finally { hd.finalize(); host.remove(); }
    return 'ok';
  }, 60000);

  test('op view: a published comprehensive plan hatches on its canvas as the app does, also with some 5 000 areas, and the plan over another map lists and draws the plan view\'s symbols', async (assert) => {
    const leaflet = D.require('viz/leaflet');
    const opSymbols = D.require('viz/op-symbols');
    // A plan of 5 000 areas in a grid: land use, national interests (hatched) and new housing (filled and hatched).
    const N = 5000; const side = Math.ceil(Math.sqrt(N)); const d = 0.002;
    const kinds = [{ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse' }, { tema: 'riksintressen', innehallstyp: 'Naturvård' }, { tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', anvandningsstatus: 'Ny' }, { tema: 'markochvattenanvandning', innehallstyp: 'Grönområde' }];
    const rows = Array.from({ length: N }, (_, i) => {
      const o = Object.assign({ objektid: 'a-' + i, namn: 'Område ' + i, geometrityp: 'Polygon', geometri: square(13 + (i % side) * d, 55.5 + Math.floor(i / side) * d, d * 0.9) }, kinds[i % kinds.length]);
      return plan.OP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name]));
    });
    const meta = await dsFiles.createDataset({ name: 'ÖP 5000', kind: 'plan', columns: plan.OP_COLUMNS, rows, files: [], meta: { plan: { slag: 'oversiktsplan', namn: 'ÖP 5000' } } });
    created.push(meta.id);
    const ds = await datasets.get(meta.id);
    const chart = D.require('viz/charts').create('map', ds, ds.name);
    chart.map = D.require('viz/plan-map').defOf(ds, await datasets.columns(ds.id));
    let t0 = performance.now();
    const html = await leaflet.htmlFor('m-big', chart, { height: 480 });
    const made = performance.now() - t0;
    assert.ok(made < 20000, 'the page made in ' + Math.round(made) + ' ms');
    // The page itself, in a frame, with the inlined library: drawn, and the hatch's colour on its canvas.
    const lib = await leaflet.source();
    // Within the window, though not seen: Safari gives a frame outside it one animation frame every tenth second.
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed; left:0; top:0; opacity:0; pointer-events:none; width:900px; height:600px;';
    document.body.appendChild(frame);
    const urls = [];
    try {
      t0 = performance.now();
      const loaded = new Promise((resolve) => { frame.onload = resolve; });
      // As viz/dashboards writes a published page: the library inlined, its closing tags broken.
      // The frame inherits the test page's policy, which runs no inline script: each of the page's scripts is given to it as a
      // blob: script instead (the policy allows blob:), the code itself unchanged.
      const blobbed = (text) => text.replace(/<script(?: nonce="[^"]*")?(?: data-hosts="[^"]*")?>([\s\S]*?)<\/script>/g, (_m, code) => { const u = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })); urls.push(u); return `<script src="${u}"></script>`; });
      frame.srcdoc = blobbed(`<!doctype html><html><head><meta charset="utf-8"><script>window.dmErrors=[];window.onerror=function(m){window.dmErrors.push(String(m))}</script><style>${lib.css.replace(/<\/style/gi, '<\\/style')}${leaflet.htmlCss()}</style><script>${lib.js.replace(/<\/script/gi, '<\\/script')}</script></head><body>${html}</body></html>`);
      await loaded;
      // The frame's first load can be its empty page: the page is read from the frame each time.
      const canvas = await waitFor(() => frame.contentDocument && frame.contentDocument.querySelector('#m-big canvas'), 20000, 'the canvas').catch((err) => { const w = /** @type {any} */ (frame.contentWindow); throw new Error(err.message + ': ' + (w.dmErrors || []).join(' | ') + ' ol=' + typeof w.ol + ' url=' + (frame.contentDocument && frame.contentDocument.URL) + ' body=' + (frame.contentDocument && frame.contentDocument.body ? frame.contentDocument.body.innerHTML.slice(0, 200) : '')); });
      await new Promise((r) => frame.contentWindow.requestAnimationFrame(() => r(undefined)));
      const drawn = performance.now() - t0;
      const doc = frame.contentDocument;
      assert.ok(drawn < 20000, 'the page drawn in ' + Math.round(drawn) + ' ms, the frame at ' + JSON.stringify(frame.getBoundingClientRect()) + ', visible ' + document.visibilityState);
      const nature = opSymbols.symbolOf({ tema: 'riksintressen', innehallstyp: 'Naturvård' }).hatchColor;
      const want = [1, 3, 5].map((i) => parseInt(nature.slice(i, i + 2), 16));
      const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let hits = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200 && Math.abs(px[i] - want[0]) < 12 && Math.abs(px[i + 1] - want[1]) < 12 && Math.abs(px[i + 2] - want[2]) < 12) hits++;
      assert.ok(hits > 50, 'the hatch\'s lines on the published canvas: ' + hits + ' pixels');
      assert.ok(doc.querySelector('.dm-map-legend pattern') && doc.querySelector('.dm-map-legend [fill^="url(#"]'), 'the legend\'s hatched swatches');
      // Over another map (ui/viz/map-overlays): each row in its symbol, the list with the plan view's swatches.
      const ol = await D.require('viz/ol').ensure();
      const planLayers = D.require('ui/bearbeta/plan-layers');
      const layers = planLayers.of(ds.id ? (await D.require('viz/data').fetchRows(ds.id, { fields: plan.OP_COLUMNS.map((c) => c.name), limit: 8 })).rows : [], { slag: 'oversiktsplan', name: ds.name });
      const nat = layers.flatMap((l) => l.rows).find((r) => r.tema === 'riksintressen');
      const info = layers.find((l) => l.rows.includes(nat));
      const st = info.rowStyle(ol, nat, new ol.Feature({ geometry: new ol.geom.Polygon([[[0, 0], [1, 0], [1, 1], [0, 0]]]) }));
      assert.ok(Array.isArray(st) && st[1].getFill().getColor() instanceof CanvasPattern, 'hatched over another map');
      const list = layerList.create({ layers: [Object.assign({}, info, { categories: [{ label: 'Naturvård', color: nature, swatch: () => opSymbols.swatch(opSymbols.symbolOf(nat)) }] })], symbols: layerList.symbols([info]), hidden: new Set(), onChange() {} });
      const legendEl = list.legend();
      const listEl = list.list();
      assert.ok(legendEl.querySelector('canvas.dm-op-swatch') && listEl.querySelector('canvas.dm-op-swatch'), 'the plan view\'s swatches in the list and its legend');
      return `ok (page ${Math.round(made)} ms, drawn ${Math.round(drawn)} ms, ${N} areas)`;
    } finally { frame.remove(); for (const u of urls) URL.revokeObjectURL(u); }
  }, 120000);

  test('op view: the municipality chooses a land use\'s colour in the legend, for all its areas and with undo, and a new area takes it (P-1572)', inLight(async (assert) => {
    const ds = await deliveredPlan('ÖP färger'); await D.ensure(['bearbeta']); const edit = D.require('data/plan-edit'); const recipes = D.require('data/recipes');
    const colours = async () => (await datasets.ensureOpen(ds.id)).engine.exec('select objektid, coalesce(farg, \'\') from data order by objektid').then((r) => Object.fromEntries(r[0].values));
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { right } = pv.where; const opSymbols = D.require('viz/op-symbols');
        const bucket = (id) => right.querySelector(`[data-op-colour="${CSS.escape(opSymbols.symbolOf(pv.view.state.rows.find((r) => r.objektid === id)).key)}"] button`);
        const choose = async (id, act) => { const b = await waitFor(() => bucket(id), 5000, 'the paint bucket'); assert.ok(b.getAttribute('aria-label').includes('Bostadsbebyggelse'), 'named'); b.click(); const dlg = await waitFor(() => document.querySelector('dialog[open] [data-op-colour-dialog]'), 5000, 'the dialog'); act(dlg); };
        const button = (label) => Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.trim() === label);
        assert.equal(right.querySelectorAll('[data-op-colour]').length, 3, 'a paint bucket for each land use and nothing else');
        await choose('o-1', (dlg) => { assert.ok(!button(t('op.colour.reset')), 'nothing to put back'); const f = dlg.querySelector('[data-op-colour-field]'); assert.equal(f.value, plan.OP_USE_COLORS.bostadsbebyggelse); f.value = '#ffd37f'; button(t('common.save')).click(); });
        await waitFor(() => pv.view.state.rows.find((r) => r.objektid === 'o-1').farg === '#ffd37f' && bucket('o-1'), 8000, 'the new colour');
        assert.deepEqual(await colours(), { 'o-1': '#ffd37f', 'o-2': '', 'o-3': '', 'p-0': '', 'r-1': '', 'r-2': '', 'u-1': '', 'u-2': '' }, 'only the use');
        // A new area of the use has its colour, and an area that changes its use changes colour with it.
        const made = await edit.addArea(ds.id, { tema: 'markochvattenanvandning', geometry: JSON.parse(square(15.3, 59.27)), innehallstyp: 'Bostadsbebyggelse', namn: 'Ny' });
        assert.equal((await colours())[made], '#ffd37f');
        await edit.editArea(ds.id, made, { innehallstyp: 'Grönområde' }); assert.equal((await colours())[made], '', 'green in the app\'s own');
        await edit.editArea(ds.id, made, { innehallstyp: 'Bostadsbebyggelse' }); assert.equal((await colours())[made], '#ffd37f', 'and housing again');
        for (let i = 0; i < 3; i++) await recipes.undo(ds.id);
        assert.equal((await colours())['o-1'], '#ffd37f'); await recipes.undo(ds.id); assert.equal((await colours())['o-1'], '', 'undone in one step');
        // Appens förslag puts it back.
        await edit.setColour(ds.id, ['o-1'], '#ffd37f'); await pv.view.render(await datasets.get(ds.id), pv.where);
        await waitFor(() => pv.view.state.rows.find((r) => r.objektid === 'o-1').farg === '#ffd37f' && bucket('o-1'), 8000, 'read again');
        await choose('o-1', () => button(t('op.colour.reset')).click());
        await waitFor(() => !pv.view.state.rows.find((r) => r.objektid === 'o-1').farg, 8000, 'the app\'s proposal');
        assert.equal((await colours())['o-1'], '');
      } finally { pv.close(); }
    });
    return 'ok';
  }), 60000);

  test('op view: a hidden land use takes a new colour and stays hidden, and a plan without the column for colours gets it with the first, undone too (P-1634)', inLight(async (assert) => {
    const ds = await deliveredPlan('ÖP utan färgkolumn', 'farg'); await D.ensure(['bearbeta']); const opSymbols = D.require('viz/op-symbols'); const recipes = D.require('data/recipes');
    const columns = async () => (await datasets.columns(ds.id)).map((c) => c.name); assert.ok(!(await columns()).includes('farg'));
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const { right } = pv.where; const rowOf = (id) => pv.view.state.rows.find((r) => r.objektid === id); const keyOf = (id) => opSymbols.symbolOf(rowOf(id)).key; const at = (name, id) => right.querySelector(`[data-op-${name}="${CSS.escape(keyOf(id))}"] button`);
        (await waitFor(() => at('eye', 'o-1'), 5000, 'the eye')).click(); await waitFor(() => pv.view.state.hiddenCats.has(keyOf('o-1')), 5000, 'hidden');
        const was = keyOf('o-1'); (await waitFor(() => at('colour', 'o-1'), 5000, 'a paint bucket for the hidden use')).click();
        const dlg = await waitFor(() => document.querySelector('dialog[open] [data-op-colour-dialog]'), 5000, 'the dialog'); dlg.querySelector('[data-op-colour-field]').value = '#ffd37f'; Array.from(document.querySelectorAll('dialog[open] button')).find((b) => b.textContent.trim() === t('common.save')).click();
        await waitFor(() => rowOf('o-1').farg === '#ffd37f' && at('colour', 'o-1'), 8000, 'the new colour'); assert.ok(keyOf('o-1') !== was, 'another key'); assert.ok(pv.view.state.hiddenCats.has(keyOf('o-1')), 'still hidden'); assert.ok(!pv.view.state.hiddenCats.has(keyOf('o-2')), 'and nothing else');
        assert.ok((await columns()).includes('farg')); await recipes.undo(ds.id); const { engine } = await datasets.ensureOpen(ds.id); const left = (await engine.exec('pragma table_info(data)'))[0].values.some((c) => c[1] === 'farg') ? (await engine.exec("select count(*) from data where coalesce(farg, '') <> ''"))[0].values[0][0] : 0; assert.equal(left, 0, 'undone');
      } finally { pv.close(); }
    });
    return 'ok';
  }), 60000);

  test('op view: an area whose name has no room gets it on more lines, else its two letters; the letters alone for greyscale, in the legend, the exports and the published page (P-1573)', inLight(async (assert) => {
    const ds = await deliveredPlan('ÖP bokstäver'); const leaflet = D.require('viz/leaflet');
    await withApp(async (shell) => {
      const pv = await planView(shell, ds, tiles().factory);
      try {
        const map = pv.view.handle.map; const view = map.getView();
        const labels = () => map.getLayers().getArray().flatMap((l) => (l.getSource && l.getSource() && l.getSource().getFeatures ? l.getSource().getFeatures() : [])).map((f) => f.get('block')).filter(Boolean).map((b) => b.rows);
        const housing = () => labels().find((r) => /^Bo/.test(r[0]));
        view.setCenter(pv.view.handle.toMap([15.205, 59.275]));
        // The width of an area on the screen from wide to narrow.
        const width = (px) => { const [a, b] = [[15.20, 59.275], [15.21, 59.275]].map((p) => pv.view.handle.toMap(p)); view.setResolution(Math.hypot(b[0] - a[0], b[1] - a[1]) / px); map.renderSync(); pv.view.handle.refreshLabels(); };
        width(260); await waitFor(() => (housing() || []).join() === 'Bostadsbebyggelse', 4000, 'the name');
        // From wide to narrow: the name on a line, the long word on two (P-1636), and its letters where neither has room.
        const seen = []; for (let px = 200; px >= 30; px -= 10) { width(px); const now = (housing() || []).join('|'); if (now && now !== seen[seen.length - 1]) seen.push(now); }
        assert.deepEqual(seen, ['Bostadsbebyggelse', 'Bostads-|bebyggelse', 'Bo'], 'the ways to write it');
        const row = pv.view.state.rows.find((r) => r.objektid === 'o-1'); row.innehallstyp = 'Funktionsblandad bebyggelse';
        width(150); await waitFor(() => labels().some((r) => r.join('|') === 'Funktionsblandad|bebyggelse'), 4000, 'two lines'); row.innehallstyp = 'Bostadsbebyggelse';
        // Bokstäver i stället för namn.
        width(260); const sw = /** @type {any} */ (pv.where.right.querySelector('[data-plan-codes-toggle]')); sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => (housing() || []).join() === 'Bo', 4000, 'the letters');
        assert.deepEqual(Array.from(pv.where.right.querySelectorAll('[data-op-legend] [data-op-code]')).map((c) => c.getAttribute('data-op-code')).sort(), ['Bo', 'Gr', 'Ve'], 'the legend says what they mean');
      } finally { pv.close(); }
    });
    const chart = D.require('viz/charts').create('map', ds, ds.name); const def = D.require('viz/plan-map').defOf(ds, await datasets.columns(ds.id)); chart.map = def;
    const textsOf = async () => Array.from(new DOMParser().parseFromString(leaflet.drawSvg(await leaflet.prepare(chart), def, { width: 800, height: 480 }), 'image/svg+xml').querySelectorAll('text')).map((x) => x.textContent);
    assert.ok(!(await textsOf()).includes('Bo'), 'not unless chosen'); assert.ok(!(await leaflet.htmlFor('m-op', chart)).includes('"code":"Bo"'));
    def.layers[0].codes = true;
    const count = (await textsOf()).filter((x) => x === 'Bo').length; assert.equal(count, 4, 'on the map and in the legend, each with its halo');
    const html = await leaflet.htmlFor('m-op', chart); assert.ok(html.includes('"code":"Bo"') && html.includes('>Bo</text>'), 'the published page too');
    return 'ok';
  }), 60000);

  test('op view: a long word is parted before the word a compound ends with, else between syllables near its middle (P-1636)', (assert) => {
    const { halves, parted } = D.require('viz/word-break');
    const of = (/** @type {string} */ w) => (halves(w) || [w]).join('|');
    assert.deepEqual(['Verksamhetsområde', 'Bostadsbebyggelse', 'Naturområden', 'Handels-/industriområde', 'Jordbruksmark', 'Järnväg', 'Bad', 'Rekreation', 'MIUU2000'].map(of),
      ['Verksamhets-|område', 'Bostads-|bebyggelse', 'Natur-|områden', 'Handels-/|industriområde', 'Jordbruks-|mark', 'Järnväg', 'Bad', 'Rekrea-|tion', 'MIUU2000']);
    for (const w of ['Utbildningsverksamhet', 'Kulturmiljövård', 'Sammanhängande', 'Asuinrakennusalue']) { const two = /** @type {string[]} */ (halves(w)); assert.ok(two && two[0].endsWith('-') && two[0].slice(0, -1) + two[1] === w && two[0].length > 4 && two[1].length > 3, w + ': ' + two); }
    assert.deepEqual([parted('Yta för verksamhetsutveckling i norr'), parted('Å i by')], [['Yta för', 'verksamhets-', 'utveckling', 'i norr'], null]);
  });

  test('op view: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
