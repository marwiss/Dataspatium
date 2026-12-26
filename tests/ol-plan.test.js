// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the plan map in OpenLayers (viz/ol, viz/ol-plan, B-90 step 1): the build is used without its Blob workers and without
 * MapTiler's EPSG lookup (a guard: no Worker made and no request while plans are drawn, large ones as VectorImage); the detailed
 * plan's boundaries of BFS 2020:6, a click on the map choosing the area under it, the fit button beside the zoom, the north arrow
 * turning with the map, and the view bar wired to the map; and editing with Modify, where a vertex two areas share moves in both
 * and both are kept as one step of the plan's log, undone at once. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const dsFiles = D.require('data/dataset-files');
  const plan = D.require('data/plan');
  const olh = D.require('tests/ol-helpers');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** The tool's options: in the inspector's section, or in the small panel over the bar under 1100 px (B-154). */
  const inTool = (where, sel) => where.right.querySelector(sel) || where.center.querySelector(sel);
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const made = [];
  const sq = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  /** A detailed plan near Örebro: its boundary, B and GATA side by side, and a property area with e1 in B. */
  async function detailed(name, extra = [], over = {}) {
    const row = (o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : c.name === 'underkant' || c.name === 'overkant' ? null : '') : o[c.name]));
    const rows = [
      ({ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.22, 59.27], [15.22, 59.28], [15.2, 59.28], [15.2, 59.27]]] }) }),
      ({ objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.21, 59.27], [15.21, 59.28], [15.2, 59.28], [15.2, 59.27]]] }) }),
      ({ objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.21, 59.27], [15.22, 59.27], [15.22, 59.28], [15.21, 59.28], [15.21, 59.27]]] }) }),
      ({ objektid: 'e', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m².', anvandningsform: 'Kvartersmark', geometri: sq(15.202, 59.272, 0.004) }),
    ].filter((o) => over[o.objektid] !== null).map((o) => row(Object.assign({}, o, over[o.objektid] || {}))).concat(extra.map(row));
    const meta = await dsFiles.createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: { slag: 'detaljplan', namn: name, crs: 'EPSG:3006' } } });
    made.push(meta.id);
    return datasets.get(meta.id);
  }
  function target() {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px;';
    host.append(center, right); document.body.appendChild(host);
    return { host, center, right };
  }
  async function withShell(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const consent = D.require('platform/consent');
    consent.setAsker(async () => ({ allow: false, remember: false }));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await fn(shell);
    } finally { consent.setAsker(null); root.remove(); }
  }
  async function planView(shell, ds, options = {}) {
    const where = target();
    const view = D.require('ui/bearbeta/plan-view').create(shell.ctx, Object.assign({ onTable() {}, tileFactory: () => ({}) }, options));
    await view.render(ds, where);
    await waitFor(() => view.handle && where.center.querySelector('.dm-plan-view[data-plan-layers-drawn]'), 10000, 'the plan map');
    await view.handle.ready;
    return { view, where, close: () => { view.destroy(); where.host.remove(); } };
  }

  test('ol plan: OpenLayers draws plans without a Blob worker and without any EPSG lookup, large plans as VectorImage', async (assert) => {
    const olMod = D.require('viz/ol');
    // A storey drawn first takes OpenLayers without the grids; a map after it has them (P-899).
    const drawn = await olMod.drawer(); const ol = await olMod.ensure();
    assert.ok(drawn === ol && ol.proj.proj4.isRegistered() && olMod.projection(3006).getExtent() && Math.abs(ol.proj.fromLonLat([15, 59], 'EPSG:3006')[0] - 500000) < 0.01, 'the grids are there for a map after a storey');
    // Spies on what the build could do that the app never may.
    const RealWorker = globalThis.Worker; const realFetch = globalThis.fetch; const realOpen = XMLHttpRequest.prototype.open;
    const workers = []; const requests = []; const fromOl = [];
    // The app's own workers (SQLite and the others) are made as always; one made from OpenLayers' code is counted.
    const inOl = () => /vendor\/ol\/ol\.js/.test(String(new Error().stack || ''));
    /** @type {any} */ (globalThis).Worker = class extends RealWorker { constructor(url, opts) { const ol = inOl(); super(url, opts); if (ol) workers.push(String(url)); } };
    globalThis.fetch = function (url) { requests.push(String(url)); if (inOl()) fromOl.push(String(url)); return realFetch.apply(this, arguments); };
    XMLHttpRequest.prototype.open = function (method, url) { requests.push(String(url)); if (inOl()) fromOl.push(String(url)); return realOpen.apply(this, arguments); };
    try {
      // An unknown grid is never looked up over the net.
      let refused = false;
      await ol.proj.proj4.fromEPSGCode(9999).catch(() => { refused = true; });
      assert.ok(refused, 'the EPSG lookup refuses without a request');
      // A browser that will not copy a point's symbol to a bitmap, as Safari at times (P-878): the canvas stays, and no error is left to nobody.
      const copy = globalThis.createImageBitmap; const lost = /** @type {any[]} */ ([]); const onLost = (/** @type {any} */ e) => { e.preventDefault(); lost.push(e.reason); };
      window.addEventListener('unhandledrejection', onLost); let asked = 0;
      try {
        /** @type {any} */ (globalThis).createImageBitmap = () => { asked++; return Promise.reject(new DOMException('The object is in an invalid state.', 'InvalidStateError')); };
        const point = new ol.style.Circle({ radius: 6.37, fill: new ol.style.Fill({ color: 'black' }) }); const drawn = point.getImage(1);
        await wait(100);
        assert.ok(asked === 1 && drawn instanceof HTMLCanvasElement && point.getImage(1) === drawn, 'the canvas is the symbol: ' + asked);
      } finally { globalThis.createImageBitmap = copy; window.removeEventListener('unhandledrejection', onLost); }
      assert.equal(lost.length, 0, 'not caught: ' + lost.join(', '));
      // A plan with more areas than the image limit: drawn as VectorImage, in the plan's grid.
      const extra = [];
      for (let i = 0; i < 1600; i++) extra.push({ objektid: 'x' + i, objekttyp: 'egenskap', beteckning: 'f' + (i % 9 + 1), formulering: 'Prov', geometri: sq(15.2 + (i % 40) * 0.0005, 59.27 + Math.floor(i / 40) * 0.00025, 0.0002) });
      const ds = await detailed('OL stor plan', extra);
      await withShell(async (shell) => {
        const pv = await planView(shell, ds);
        try {
          const hd = pv.view.handle;
          assert.ok(hd.map.getLayers().getArray().some((l) => l instanceof ol.layer.VectorImage), 'a VectorImage layer for the large plan');
          hd.adapter.zoomIn(); await wait(400); hd.setHidden(new Set(['egenskap'])); await wait(100);
          assert.ok(!hd.map.getLayers().getArray().some((l) => /WebGL/.test(l.constructor.name)), 'no WebGL layer');
        } finally { pv.close(); }
      });
      assert.equal(workers.length, 0, 'no worker made: ' + workers.join(', '));
      assert.ok(!requests.some((u) => /maptiler|epsg\.io|spatialreference|\/epsg\//i.test(u)), 'no lookup of a code: ' + requests.join(', '));
      assert.equal(fromOl.length, 0, 'no request from the code of OpenLayers: ' + fromOl.join(', '));
    } finally { globalThis.Worker = RealWorker; globalThis.fetch = realFetch; XMLHttpRequest.prototype.open = realOpen; }
    return 'ok';
  }, 60000);

  test('ol plan: the boundaries of BFS 2020:6, a click choosing the area under it, the fit button beside the zoom, the north arrow and the view bar', async (assert) => {
    // Two provisions whose value is no number (a list kept as JSON, and text): neither may show as NaN in the inspector.
    const ds = await detailed('OL plankarta', [
      { objektid: 'a1', objekttyp: 'egenskap', beteckning: 'a', formulering: 'Strandskyddet är upphävt.', kategori: 'Upphävande av strandskydd', varde: '[]', geometri: sq(15.204, 59.273, 0.002) },
      { objektid: 'u1', objekttyp: 'egenskap', beteckning: 'u', formulering: 'Markreservat för underjordiska ledningar.', kategori: 'Markreservat', varde: 'ledning', geometri: sq(15.212, 59.273, 0.002) }]);
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        const el = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        assert.deepEqual(String(el.getAttribute('data-plan-lines')).split(' '), ['plan', 'use', 'prop'], 'the boundaries the plan has, after the hierarchy');
        // The head: the title with kind and status, and the actions; the map without margins; the view bar under it.
        const head = center.querySelector('[data-plan-head]');
        assert.ok(head && head.textContent.includes('OL plankarta') && head.textContent.includes(t('plan.slag.detaljplan')), 'the title with its kind');
        // The head holds the name, Karta / 3D and the one main action (F586 a); Planbestämmelser is in the bar's Visa, Exportera in Data.
        assert.ok(head.querySelector('[data-plan-view-switch]') && !head.querySelector('[data-plan-provisions-show]') && !head.querySelector('[data-plan-export-menu]'), 'the place of Karta / 3D, and no more than the main action');
        assert.ok(center.querySelector('[data-plan-group-items="view"] [data-plan-provisions-show]') && center.querySelector('[data-plan-group-items="data"] [data-plan-export-menu]'), 'Planbestämmelser in Visa, Exportera in Data');
        assert.ok(center.querySelector('dm-view-bar [data-plan-group="view"]') && center.querySelector('dm-view-bar [data-plan-group="data"]'), 'the menus Visa and Data in the bar');
        const tools = Array.from(center.querySelectorAll('dm-view-bar [data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
        assert.deepEqual(tools, ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack', 'select', 'selectBox', 'selectMany', 'deselect', 'textSmaller', 'textLarger'], 'the view bar\'s tools for a map');
        // A+ and A−: the designations one step larger or smaller, kept for the next map; the sizes stay within the steps.
        const symbols = D.require('viz/plan-symbols'); const idb = D.require('platform/storage/idb');
        const before = symbols.layout({ rows: ['e1'] }).h;
        const larger = /** @type {HTMLElement} */ (center.querySelector('dm-view-bar [data-view-tool="textLarger"] button'));
        assert.ok(larger && larger.textContent.includes('A+'), 'A+ as a small button');
        larger.click();
        await waitFor(() => el.getAttribute('data-plan-text') === '1.25', 3000, 'one step larger');
        assert.ok(symbols.layout({ rows: ['e1'] }).h > before, 'the designations take more room');
        await waitFor(async () => (await idb.getSetting('plan.textScale', 1)) === 1.25, 3000, 'kept in the browser');
        for (let i = 0; i < 9; i++) /** @type {HTMLElement} */ (center.querySelector('dm-view-bar [data-view-tool="textSmaller"] button')).click();
        await waitFor(() => el.getAttribute('data-plan-text') === String(symbols.TEXT_STEPS[0]), 3000, 'the smallest step at most');
        symbols.setTextScale(1); await idb.deleteSetting('plan.textScale');
        // The fit button beside the zoom, with its tip; the browser's own titles are gone.
        const fitBtn = /** @type {HTMLElement} */ (el.querySelector('[data-plan-fit]'));
        assert.ok(fitBtn && fitBtn.getAttribute('data-tip') === t('map.fit.all') && !el.querySelector('.ol-control button[title]'), 'Anpassa till alla lager by the zoom, every tip the app\'s');
        // A real click on the map chooses the use under it (OpenLayers' hit detection).
        await olh.clickAt(pv.view, [15.215, 59.275]);
        await waitFor(() => pv.view.state.selected && pv.view.state.selected.objektid === 'g', 3000, 'GATA chosen by a click');
        assert.equal(el.getAttribute('data-plan-picked'), '1', 'drawn as chosen');
        // The view bar turns the map; the north arrow follows, and a press on it turns north up again. With north up it is off and says so.
        const north = /** @type {HTMLElement} */ (el.querySelector('[data-plan-north]')); const off = () => north.getAttribute('aria-disabled') === 'true' && north.getAttribute('data-tip') === t('map.north.up');
        assert.ok(off(), 'north is up already');
        /** @type {HTMLElement} */ (center.querySelector('dm-view-bar [data-view-tool="rotate"] button')).click();
        await waitFor(() => el.getAttribute('data-plan-rotation') === '15', 3000, 'turned 15 degrees'); assert.ok(!north.hasAttribute('aria-disabled') && north.getAttribute('data-tip') === t('map.north'), 'something to press for');
        north.click();
        await waitFor(() => el.getAttribute('data-plan-rotation') === '0', 3000, 'north up again'); await waitFor(off, 3000, 'off again');
        // Keys in the map: Escape clears the choice.
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await waitFor(() => !pv.view.state.picked.length && el.getAttribute('data-plan-picked') === '0', 3000, 'Escape clears');
        // Planbestämmelser opens the plan's provisions in the inspector.
        /** @type {HTMLElement} */ (center.querySelector('[data-plan-provisions-show]')).click();
        const section = /** @type {any} */ (right.querySelector('[data-plan-provisions]'));
        assert.ok(section && section.open, 'the provisions open in the inspector');
        assert.ok(!section.textContent.includes('NaN'), 'no value shows as NaN: ' + section.textContent.slice(0, 200));
        assert.deepEqual(Array.from(section.querySelectorAll('[data-plan-provisions-part="lines"] [data-plan-line]')).map((c) => c.getAttribute('data-plan-line')), ['plan', 'use', 'prop'], 'the list\'s boundaries are the map\'s');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Utpekade och markerade is always in the inspector and lists everything under Markera\'s point or in the rectangle, the one on top first, the plan area unticked, chosen or let go with the boxes', async (assert) => {
    // e1 and e2 overlap in B, a point provision in both; GATA beside B; the plan area under all.
    const ds = await detailed('OL under punkten', [
      { objektid: 'e2', objekttyp: 'egenskap', beteckning: 'f1', formulering: 'Fasad ska vara av trä.', anvandningsform: 'Kvartersmark', geometri: sq(15.203, 59.273, 0.004) },
      { objektid: 'p1', objekttyp: 'egenskap', beteckning: 'n1', formulering: 'Markens höjd ska vara 12 meter.', anvandningsform: 'Kvartersmark', geometri: JSON.stringify({ type: 'Point', coordinates: [15.2045, 59.2755] }) },
    ]);
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { right } = pv.where;
        const items = () => Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-area]'));
        const listed = () => items().map((li) => li.getAttribute('data-plan-stack-area'));
        const ticked = () => items().filter((li) => /** @type {HTMLInputElement} */ (li.querySelector('input')).checked).map((li) => li.getAttribute('data-plan-stack-area'));
        const box = (id) => /** @type {HTMLInputElement} */ (right.querySelector(`[data-plan-stack-area="${id}"] input`));
        const heading = () => right.querySelector('[data-plan-stack]').getAttribute('heading');
        // Before anything is chosen the list is there, empty, and says how to fill it.
        assert.equal(right.querySelector('[data-plan-stack]').getAttribute('data-plan-stack'), '0', 'the list, empty');
        assert.equal(heading(), t('plan.stack.title'));
        // How to fill it is the heading's tip (B-151); the empty section says only that nothing is pointed out.
        assert.ok(right.querySelector('[data-plan-stack] summary').getAttribute('data-tip').includes(t('plan.stack.empty')), 'how to fill it');
        assert.equal(right.querySelector('[data-plan-stack]').textContent.replace(heading(), '').trim(), t('plan.stack.none'), 'one short line');
        // A real click where e1, e2 and B lie on each other: the one on top is chosen; all of them and the plan area are listed in
        // the map's order, the plan area last and unticked.
        await olh.clickAt(pv.view, [15.2045, 59.2745]);
        await waitFor(() => listed().length === 4, 3000, 'four under the point');
        const top = pv.view.state.selected.objektid;
        assert.ok(['e', 'e2'].includes(top), 'a property area chosen: ' + top);
        assert.deepEqual(listed().slice(0, 1).concat(listed().slice(2)), [top, 'b', 'dp'], 'the one chosen first, the use, the plan area last: ' + listed().join());
        assert.deepEqual(ticked(), [top], 'only it is ticked');
        assert.ok(items()[3].textContent.includes('DP 1'), 'the plan area by its designation');
        assert.ok(heading() === t('plan.stack.title') && right.querySelector('[data-plan-stack]').getAttribute('count') === '4', 'the section counts the four');
        assert.equal(right.querySelector('[data-plan-stack]').getAttribute('data-plan-stack-from'), 'point');
        // Ticking chooses it as well; unticking lets it go; the list stays.
        box('b').click();
        await waitFor(() => pv.view.state.picked.length === 2 && ticked().join() === [top, 'b'].join(), 3000, 'B ticked and chosen');
        assert.equal(pv.where.center.querySelector('.dm-plan-view').getAttribute('data-plan-picked'), '2', 'both drawn as chosen');
        box(top).click();
        await waitFor(() => pv.view.state.picked.length === 1 && pv.view.state.picked[0].objektid === 'b' && listed().length === 4, 3000, 'the top one let go, the list kept');
        // The plan area is chosen only with its box.
        box('dp').click();
        await waitFor(() => pv.view.state.picked.some((r) => r.objektid === 'dp') && ticked().includes('dp'), 3000, 'the plan area chosen with its box');
        box('dp').click();
        await waitFor(() => !pv.view.state.picked.some((r) => r.objektid === 'dp'), 3000, 'and let go');
        // A click on the point provision chooses it; it is listed first, over the areas it lies in.
        await olh.clickAt(pv.view, [15.2045, 59.2755]);
        await waitFor(() => pv.view.state.selected && pv.view.state.selected.objektid === 'p1' && listed().length === 5, 3000, 'the point and the four under it');
        assert.equal(listed()[0], 'p1', 'the point on top: ' + listed().join());
        assert.deepEqual(Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-level]')).map((el) => el.getAttribute('data-plan-stack-level')), ['lines', 'prop', 'use', 'plan'], 'Linjer och punkter, Egenskapsområden, Användningar, Planområde');
        assert.equal(listed()[4], 'dp', 'the plan area last');
        assert.deepEqual(ticked(), ['p1'], 'only the point ticked');
        // A click on GATA alone lists it and the plan area: the list is shown for one object too.
        await olh.clickAt(pv.view, [15.215, 59.275]);
        await waitFor(() => pv.view.state.selected && pv.view.state.selected.objektid === 'g' && listed().join() === 'g,dp', 3000, 'GATA and the plan area');
        assert.deepEqual(ticked(), ['g'], 'GATA ticked, the plan area not');
        assert.ok(right.querySelector('[data-plan-stack]') && right.textContent.includes(t('plan.selected')), 'the list and the object chosen');
        // A rectangle over B and GATA: everything it meets, the properties on top first, all ticked but the plan area, listed last.
        const hits = pv.view.selectBox(olh.extentOf(pv.view, [15.2035, 59.2735], [15.212, 59.2745]));
        assert.deepEqual(hits.map((r) => r.objektid).sort(), ['b', 'e', 'e2', 'g'], 'the four areas chosen, not the plan area');
        await waitFor(() => listed().length === 5, 3000, 'five in the list');
        assert.deepEqual(listed().slice(2, 4).sort(), ['b', 'g'], 'the uses after the properties: ' + listed().join());
        assert.equal(listed()[4], 'dp', 'the plan area last');
        assert.deepEqual(ticked().sort(), ['b', 'e', 'e2', 'g'], 'all chosen but the plan area');
        assert.equal(right.querySelector('[data-plan-stack]').getAttribute('data-plan-stack-from'), 'box');
        box('g').click();
        await waitFor(() => pv.view.state.picked.length === 3 && !ticked().includes('g'), 3000, 'GATA let go from the list');
        // Avmarkera clears the choice and the list, which is there again, empty.
        /** @type {HTMLElement} */ (right.querySelector('[data-plan-stack] [data-plan-picked-clear] button') || right.querySelector('[data-plan-stack] [data-plan-picked-clear]')).click();
        await waitFor(() => !pv.view.state.picked.length && right.querySelector('[data-plan-stack="0"]'), 3000, 'nothing chosen, the list empty');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: what Shift adds to Utpekade och markerade takes its place in the map\'s order, and while editing the arrows put one over the other on the map, one step of the plan\'s log', async (assert) => {
    // e1 and e2 overlap in B; all rows have the same ordning, so e2 (the later row) lies over e1.
    const ds = await detailed('OL ordning', [{ objektid: 'e2', objekttyp: 'egenskap', beteckning: 'f1', formulering: 'Fasad ska vara av trä.', anvandningsform: 'Kvartersmark', geometri: sq(15.203, 59.273, 0.004) }]);
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        const listed = () => Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-area]')).map((li) => li.getAttribute('data-plan-stack-area'));
        // GATA first, then Shift on the properties: the list is in the map's order, not in the order of the clicks.
        await olh.clickAt(pv.view, [15.215, 59.275]);
        await waitFor(() => listed().join() === 'g,dp', 3000, 'GATA and the plan area');
        await olh.clickAt(pv.view, [15.2045, 59.2745], true);
        await waitFor(() => listed().length === 5, 3000, 'five listed');
        assert.deepEqual(listed(), ['e2', 'e', 'g', 'b', 'dp'], 'the properties over the uses, the plan area last: ' + listed().join());
        const levels = () => Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-level]')).map((el) => el.getAttribute('data-plan-stack-level') + ':' + el.querySelector('h5').textContent);
        assert.deepEqual(levels(), ['prop', 'use', 'plan'].map((k) => k + ':' + t('plan.stack.level.' + k)), 'a heading per level');
        assert.ok(!right.querySelector('[data-plan-stack-up]'), 'no arrows outside editing');
        // While editing: the arrows, only between objects drawn at the same level.
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        await waitFor(() => center.querySelector('[data-plan-edit="done"]') && right.querySelector('[data-plan-stack-down="e2"]'), 10000, 'edit mode with the arrows');
        const btn = (dir, id) => /** @type {any} */ (right.querySelector(`[data-plan-stack-${dir}="${id}"]`));
        const off = (dir, id) => btn(dir, id).hasAttribute('disabled');
        assert.ok(off('up', 'e2') && !off('down', 'e2'), 'e2 on top can go under e1');
        const kind = (dir, id) => btn(dir, id).getAttribute('data-plan-stack-kind');
        assert.ok(!off('up', 'e') && !kind('up', 'e') && kind('down', 'e') === 'anvandning', 'e1 over e2, and under GATA only as a use');
        assert.ok(kind('up', 'g') === 'egenskap' && !off('down', 'g') && !kind('down', 'g') && !off('up', 'b') && off('down', 'b'), 'the uses among themselves, past the heading as a property');
        assert.ok(off('up', 'dp') && off('down', 'dp'), 'the plan area at its own level');
        // What the arrows do is the tip of the section's heading (B-151).
        assert.ok((right.querySelector('[data-plan-stack-order] summary').getAttribute('data-tip') || '').includes(t('plan.stack.order.dp')), 'what the arrows do');
        const before = (await datasets.log(ds.id)).length;
        (btn('down', 'e2').querySelector('button') || btn('down', 'e2')).click();
        await waitFor(() => listed().join() === 'e,e2,g,b,dp', 10000, 'e1 now on top');
        const top = pv.view.handle.itemsAt(olh.extentOf(pv.view, [15.2045, 59.2745], [15.2045, 59.2745]).slice(0, 2));
        assert.equal(top[0].objektid, 'e', 'the map draws e1 over e2');
        assert.equal((await datasets.log(ds.id)).length, before + 1, 'one step of the plan\'s log');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Utpekade och markerade says where the plan file stores a use over a property area, and while editing puts the file in the map\'s order, one step of the plan\'s log', async (assert) => {
    // The use C comes after the property area e1 in the file, over it: a program drawing the file's order would cover e1's pattern.
    const ds = await detailed('OL lagerföljd', [{ objektid: 'c', objekttyp: 'anvandning', beteckning: 'C', formulering: 'Centrum', anvandningsform: 'Kvartersmark', geometri: sq(15.2025, 59.2725, 0.003) }]);
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        const listed = () => Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-area]')).map((li) => li.getAttribute('data-plan-stack-area'));
        const wrong = () => right.querySelector('[data-plan-stack-wrong]');
        await olh.clickAt(pv.view, [15.204, 59.274]);
        await waitFor(() => listed().length === 4, 3000, 'four listed');
        assert.deepEqual(listed(), ['e', 'c', 'b', 'dp'], 'the map by the rules all the same: ' + listed().join());
        await waitFor(wrong, 3000, 'the file\'s order said');
        assert.equal(wrong().getAttribute('data-plan-stack-wrong'), '2', 'e1 and C against each other');
        assert.ok(!right.querySelector('[data-plan-stack-fix]'), 'put right only while editing');
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        const fix = await waitFor(() => right.querySelector('[data-plan-stack-fix]'), 10000, 'Rätta ordningen while editing');
        const before = (await datasets.log(ds.id)).length;
        /** @type {any} */ (fix.querySelector('button') || fix).click();
        await waitFor(() => !wrong() && listed().length === 4, 10000, 'nothing against the rules');
        const hd = await datasets.ensureOpen(ds.id);
        const r = await hd.engine.exec('select objektid, ordning from data order by ordning, rowid');
        assert.deepEqual(r[0].values.map((v) => v[0]), ['dp', 'b', 'g', 'c', 'e'], 'the file in the map\'s order, GATA kept in its place');
        assert.deepEqual(r[0].values.map((v) => Number(v[1])), [1, 2, 3, 4, 5], 'each its place');
        assert.deepEqual(listed(), ['e', 'c', 'b', 'dp'], 'the map as before');
        assert.equal((await datasets.log(ds.id)).length, before + 1, 'one step of the plan\'s log');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: an arrow past a heading in Utpekade och markerade makes a use a property provision with one from the catalogue, and the inspector makes it a use again (B-128)', async (assert) => {
    const ds = await detailed('OL slag');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        const listed = () => Array.from(right.querySelectorAll('[data-plan-stack] [data-plan-stack-area]')).map((li) => li.getAttribute('data-plan-stack-area'));
        const under = (key, id) => right.querySelector(`[data-plan-stack-level="${key}"] [data-plan-stack-area="${id}"]`);
        const pickFirst = async () => { const b = await waitFor(() => document.querySelector('dialog[open] [data-plan-dp-result]'), 10000, 'the catalogue'); const uuid = b.getAttribute('data-plan-dp-result'); /** @type {any} */ (b).click(); return uuid; };
        const typeOf = async (id) => { const hd = await datasets.ensureOpen(ds.id); const r = await hd.engine.exec('select objekttyp, katalogreferens from data where objektid = ?', [id]); return r[0].values[0]; };
        await olh.clickAt(pv.view, [15.204, 59.274]);
        await waitFor(() => listed().join() === 'e,b,dp', 3000, 'e1, B and the plan area');
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        const up = await waitFor(() => right.querySelector('[data-plan-stack-up="b"][data-plan-stack-kind="egenskap"]'), 10000, 'B\'s arrow past the heading');
        assert.equal((up.querySelector('button[data-tip]') || up).getAttribute('data-tip') || '', t('plan.stack.kind.up', { heading: t('plan.stack.level.prop') }), 'its tip says where it goes');
        assert.ok(right.querySelector('[data-plan-stack-up="dp"]').hasAttribute('disabled'), 'the plan area keeps its kind');
        const before = (await datasets.log(ds.id)).length;
        (up.querySelector('button') || up).click();
        assert.ok((await waitFor(() => document.querySelector('dialog[open] [data-plan-kind-changes="egenskap"]'), 10000, 'the dialog')).textContent.includes('Bostäder') && up.getAttribute('label') === t('plan.kind.to.egenskap'), 'the arrow and the dialog say that the area changes kind (G665)');
        const uuid = await pickFirst();
        await waitFor(() => under('prop', 'b'), 10000, 'B under Egenskapsområden');
        assert.deepEqual(await typeOf('b'), ['egenskap', uuid.toLowerCase()], 'a property provision from the catalogue');
        assert.equal((await datasets.log(ds.id)).length, before + 1, 'one step of the plan\'s log');
        // The inspector, with B chosen, makes it a use again.
        const back = await waitFor(() => right.querySelector('[data-plan-area-kind="anvandning"]'), 10000, 'Gör till användningsbestämmelse');
        (back.querySelector('button') || back).click();
        const uuid2 = await pickFirst();
        await waitFor(() => under('use', 'b'), 10000, 'B under Användningar again');
        assert.deepEqual(await typeOf('b'), ['anvandning', uuid2.toLowerCase()], 'a use again');
        // A kind that cannot change is refused by the step itself.
        let refused = '';
        try { await D.require('data/plan-edit').changeKind(ds.id, 'dp', { objekttyp: 'egenskap', entry: { uuid: uuid } }); } catch (err) { refused = String(err.message || err); }
        assert.equal(refused, t('plan.kind.err.dp'), 'the plan area stays the plan area');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 90000);

  test('ol plan: while the plan is edited a click shows the form of what was clicked, and an area without a designation has none to place (G666, G667)', async (assert) => {
    const ds = await detailed('OL klick och form', [{ objektid: 'p', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', geometri: sq(15.2005, 59.277, 0.002) }]);
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where; right.style.cssText = 'width:320px; height:500px; overflow:auto;';
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        await waitFor(() => center.querySelector('[data-plan-view-bar], dm-view-bar'), 10000, 'the edit tools');
        await olh.clickAt(pv.view, [15.204, 59.274]);
        const form = await waitFor(() => right.querySelector('[data-plan-selected] [data-plan-area-edit="e"]'), 10000, 'the form of e1');
        const seen = () => { const a = /** @type {Element} */ (form.closest('[data-plan-selected]')).getBoundingClientRect(); const b = right.getBoundingClientRect(); return a.top >= b.top - 2 && a.top < b.bottom - 40; };
        assert.ok(seen() && right.querySelector('[data-plan-provision-chosen]'), 'Valt objekt in view, and the provision marked in the list');
        pv.view.pick([pv.view.state.rows.find((r) => r.objektid === 'e')]); assert.ok(!(await olh.toolStatus(center, 'placeLabel')).off, 'e1 has a designation');
        pv.view.pick([pv.view.state.rows.find((r) => r.objektid === 'p')]); const st = await olh.toolStatus(center, 'placeLabel');
        assert.ok(st.off, 'none to place: ' + JSON.stringify(st));
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: a click on a designation or a boundary chooses what it stands for, and Planbestämmelser shows it marked, opened and in view', async (assert) => {
    const ds = await detailed('OL klick på beteckning');
    const symbols = D.require('viz/plan-symbols');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const hd = pv.view.handle; const map = hd.map; const { center, right } = pv.where;
        const el = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        // B's block has its use and the property designation e₁ of the area at its pole.
        const f = await waitFor(() => hd.labelFeatures().find((x) => (x.get('block').rows || []).includes('e₁')), 5000, 'the block B e₁');
        const block = f.get('block');
        assert.equal(block.big, 'B', 'B and e₁ in one block');
        const at = (part) => {
          const c = map.getPixelFromCoordinate(f.getGeometry().getCoordinates());
          const l = symbols.layout(block); const top = -l.h / 2;
          const it = l.items.find((i) => i.part === part);
          const x = part === 'row' ? (it.tokens[0].x0 + it.tokens[0].x1) / 2 : 0;
          return hd.toLonLat(map.getCoordinateFromPixel([c[0] + x, c[1] + top + (it.y0 + it.y1) / 2]));
        };
        const chosenLine = () => /** @type {HTMLElement|null} */ (right.querySelector('[data-plan-provision-chosen]'));
        const opened = (x) => { for (let p = x.parentElement; p; p = p.parentElement) if (p.tagName === 'DM-COLLAPSIBLE' && !(/** @type {any} */ (p)).open) return false; return true; };
        // A click on e₁ chooses the property provision, not B under it, and its line in the list is marked with its headings open.
        await olh.clickAt(pv.view, at('row'));
        await waitFor(() => pv.view.state.selected && pv.view.state.selected.objektid === 'e', 3000, 'e₁ chosen by its designation');
        const line = await waitFor(chosenLine, 3000, 'the provision marked in the list');
        assert.equal(line.getAttribute('data-plan-provision'), 'e', 'the line of e₁');
        assert.ok(line.classList.contains('is-chosen') && line.getAttribute('aria-current') === 'true' && opened(line), 'marked, every heading above it open');
        assert.equal(right.querySelectorAll('[data-plan-provision-chosen]').length, 1, 'only that line');
        // A click on B chooses the use.
        await olh.clickAt(pv.view, at('big'));
        await waitFor(() => pv.view.state.selected && pv.view.state.selected.objektid === 'b', 3000, 'B chosen by its designation');
        await waitFor(() => chosenLine() && chosenLine().getAttribute('data-plan-provision') === 'b', 3000, 'the line of B marked');
        // A click on the use boundary between B and GATA chooses the boundary: drawn as chosen, explained, and its line marked.
        await olh.clickAt(pv.view, [15.21, 59.2775]);
        await waitFor(() => el.hasAttribute('data-plan-boundary-picked') && right.querySelector('[data-plan-boundary="use"]'), 3000, 'the boundary chosen');
        assert.ok(!pv.view.state.picked.length, 'no area chosen with it');
        assert.ok(right.querySelector('[data-plan-boundary="use"]').textContent.includes(t('plan.line.use.about')), 'what a use boundary is');
        const marked = await waitFor(chosenLine, 3000, 'its line marked');
        assert.ok(marked.querySelector('[data-plan-line="use"]') && opened(marked), 'the line Användningsgräns, its heading open');
        // A second click lets it go.
        await olh.clickAt(pv.view, [15.21, 59.2775]);
        await waitFor(() => !el.hasAttribute('data-plan-boundary-picked') && !chosenLine(), 3000, 'let go');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Modify moves a vertex two areas share in both, and both are kept as one step, undone at once', async (assert) => {
    const ds = await detailed('OL delade hörn');
    const edit = D.require('data/plan-edit');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        await waitFor(() => inTool(pv.where, '[data-plan-edit-bar]') && center.querySelector('[data-plan-edit="done"]') && center.querySelector('.dm-plan-view[data-plan-layers-drawn]') && pv.view.handle && pv.view.handle.el.isConnected, 10000, 'edit mode');
        await pv.view.handle.ready;
        pv.view.pick([pv.view.state.rows.find((r) => r.objektid === 'b')]);
        await olh.tool(center, 'editVertices');
        const el = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        await waitFor(() => el.getAttribute('data-plan-edit-shape') === 'vertices', 3000, 'Modify on');
        // The corner B and GATA share at the top, dragged in and down.
        await olh.drag(pv.view, [15.21, 59.28], [15.211, 59.279]);
        /** @type {any} */ (await waitFor(() => inTool(pv.where, '[data-plan-edit-bar] [data-plan-shape-save]'), 3000, 'Spara formen')).click();
        const moved = (g) => JSON.parse(g).coordinates[0].some((p) => Math.abs(p[0] - 15.211) < 0.0002 && Math.abs(p[1] - 59.279) < 0.0002);
        const geom = async (id) => { const hd = await datasets.ensureOpen(ds.id); const res = await hd.engine.exec('select geometri from data where objektid = ?', [id]); return res[0].values[0][0]; };
        await waitFor(async () => moved(await geom('b')) && moved(await geom('g')), 10000, 'the shared corner moved in both areas');
        assert.equal(D.require('data/recipes').undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
        await edit.undo(ds.id);
        await waitFor(async () => !moved(await geom('b')) && !moved(await geom('g')), 10000, 'both back at once');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Flytta moves the objects chosen together and the tool again keeps them, and Ta bort removes several, each as one step (B-129)', async (assert) => {
    const ds = await detailed('OL flytta flera');
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        await waitFor(() => center.querySelector('[data-plan-edit="done"]') && center.querySelector('.dm-plan-view[data-plan-layers-drawn]') && pv.view.handle && pv.view.handle.el.isConnected, 10000, 'edit mode');
        await pv.view.handle.ready;
        const byId = (id) => pv.view.state.rows.find((r) => r.objektid === id);
        const geom = async (id) => { const hd = await datasets.ensureOpen(ds.id); const res = await hd.engine.exec('select geometri from data where objektid = ?', [id]); return res[0] ? JSON.parse(res[0].values[0][0]).coordinates[0] : null; };
        const [e0, g0] = [await geom('e'), await geom('g')];
        // The property area e and the street g chosen, moved together by a drag on e.
        pv.view.pick([byId('e'), byId('g')]);
        assert.ok((await olh.toolStatus(center, 'editVertices')).off && !(await olh.toolStatus(center, 'moveShape')).off && (await olh.toolStatus(center, 'split')).off, 'two chosen: Flytta on, Redigera hörn and Dela off');
        await olh.tool(center, 'moveShape');
        const el = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        await waitFor(() => el.getAttribute('data-plan-edit-shape') === 'move', 3000, 'Translate on');
        assert.ok((await olh.toolStatus(center, 'moveShape')).pressed, 'Flytta pressed');
        await olh.drag(pv.view, [15.204, 59.274], [15.205, 59.274]);
        await olh.tool(center, 'moveShape');
        const shifted = (now, was) => now && now.every((p, i) => Math.abs(p[0] - was[i][0] - 0.001) < 0.0002 && Math.abs(p[1] - was[i][1]) < 0.0002);
        await waitFor(async () => shifted(await geom('e'), e0) && shifted(await geom('g'), g0), 10000, 'both moved east by the drag');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
        // Ta bort with both chosen: asked once, both gone as one step, both back with one Ångra.
        await waitFor(() => !el.isConnected || !el.hasAttribute('data-plan-edit-shape'), 5000, 'the move kept');
        await waitFor(() => pv.view.handle && pv.view.handle.el.isConnected && byId('e'), 10000, 'the plan drawn again');
        pv.view.pick([byId('e'), byId('g')]);
        await olh.tool(center, 'remove');
        const ask = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the question');
        assert.ok(ask.textContent.includes(t('plan.edit.areas.delete.confirm', { n: 2 })), 'asked about both at once');
        /** @type {any} */ (ask.querySelector('.dm-dialog-actions dm-button[variant="danger"] button')).click();
        await waitFor(async () => !(await geom('e')) && !(await geom('g')), 10000, 'both removed');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
        await olh.tool(center, 'undo');
        await waitFor(async () => (await geom('e')) && (await geom('g')), 10000, 'both back at once');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: B and D on one geometry are one area BD; the inspector lists its uses, adds one, removes one of several but never the last, links a property provision, and a shape edit moves them together', async (assert) => {
    const B_GEOM = JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.21, 59.27], [15.21, 59.28], [15.2, 59.28], [15.2, 59.27]]] });
    const ds = await detailed('OL BD', [{ objektid: 'd', objekttyp: 'anvandning', beteckning: 'D', formulering: 'Vård', anvandningsform: 'Kvartersmark', geometri: B_GEOM }]);
    const rowsNow = async () => { const hd = await datasets.ensureOpen(ds.id); const r = await hd.engine.exec('select objektid, objekttyp, geometri, egenskaper from data order by ordning, rowid'); return (r[0] ? r[0].values : []).map(([objektid, objekttyp, geometri, egenskaper]) => ({ objektid, objekttyp, geometri, egenskaper })); };
    const uses = async () => (await rowsNow()).filter((r) => r.objekttyp === 'anvandning');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        const hd = pv.view.handle;
        const byId = (id) => pv.view.state.rows.find((r) => r.objektid === id);
        // One feature for the area, found from both its rows, filled once; the designation BD.
        assert.ok(hd.featureByRow.get(byId('b'))[0] === hd.featureByRow.get(byId('d'))[0], 'one feature for B and D');
        assert.equal(hd.areaSource.getFeatures().filter((f) => f.get('row') && f.get('row').objekttyp === 'anvandning').length, 2, 'BD and GATA');
        const labels = await waitFor(() => { const l = hd.labelTexts(); return l.some((x) => x.startsWith('BD')) ? l : null; }, 5000, 'the designation BD');
        assert.ok(!labels.some((x) => /^B(\s|$)/.test(x) || /^D(\s|$)/.test(x)), 'no B or D of their own: ' + labels.join(', '));
        // A click on the area chooses it.
        await olh.clickAt(pv.view, [15.208, 59.278]);
        await waitFor(() => pv.view.state.selected && pv.view.state.selected.objektid === 'b', 3000, 'the area chosen by a click');
        // Edit mode: the area's uses in the inspector.
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        await waitFor(() => inTool(pv.where, '[data-plan-edit-bar]') && pv.view.handle && pv.view.handle.el.isConnected, 10000, 'edit mode');
        await pv.view.handle.ready;
        pv.view.pick([byId('b')]);
        const list = await waitFor(() => right.querySelector('[data-plan-uses="2"]'), 5000, 'the uses B and D');
        assert.ok(list.querySelector('h4').textContent.includes('BD'), 'headed with BD');
        assert.equal(list.querySelector('[data-plan-use-choose="b"]').getAttribute('aria-current'), 'true', 'B the use chosen');
        assert.equal(list.querySelectorAll('[data-plan-use-remove]').length, 2, 'each of two can go');
        const removeD = /** @type {any} */ (list.querySelector('[data-plan-use-remove="d"]'));
        assert.ok(removeD.querySelector('button').getAttribute('aria-label') && removeD.querySelector('button').getAttribute('data-tip'), 'the cross has a name and a tip');
        // D's own fields: a click chooses it.
        /** @type {any} */ (list.querySelector('[data-plan-use-choose="d"]')).click();
        await waitFor(() => right.querySelector('[data-plan-area-edit="d"] [data-plan-use-choose="d"][aria-current="true"]'), 5000, 'D chosen');
        // D taken off: B stays, alone, and cannot be taken off; the undo puts D back.
        /** @type {any} */ (right.querySelector('[data-plan-use-remove="d"]')).click();
        await waitFor(async () => (await uses()).length === 2 && right.querySelector('[data-plan-uses="1"]'), 10000, 'D gone, B alone');
        assert.ok(!right.querySelector('[data-plan-use-remove]'), 'the last use cannot be removed');
        await olh.tool(center, 'undo');
        await waitFor(async () => (await uses()).length === 3, 10000, 'D back');
        pv.view.pick([byId('b')]);
        await waitFor(() => right.querySelector('[data-plan-uses="2"]'), 5000, 'B and D again');
        // The use chosen (B) comes first, to change: its title and Spara ändringen; the choice of a use to add is folded (F516 a).
        const chosen = await waitFor(() => right.querySelector('[data-plan-uses="2"] [data-plan-area-chosen-title]'), 5000, 'Vald användning');
        assert.ok(/^Vald användning: B/.test(chosen.textContent) || /^Use chosen: B/.test(chosen.textContent), chosen.textContent);
        assert.ok(!right.querySelector('[data-plan-use-new]'), 'no second choice of a use until Lägg till användning');
        // Lägg till användning: C from the common uses, on the same geometry.
        /** @type {any} */ (right.querySelector('[data-plan-use-add]')).click();
        const sel = /** @type {any} */ (await waitFor(() => { const s = right.querySelector('[data-plan-use-new]'); return s && (s.options || []).some((o) => /^C\s/.test(o.label)) ? s : null; }, 5000, 'the common uses'));
        sel.value = sel.options.find((o) => /^C\s/.test(o.label)).value;
        /** @type {any} */ (right.querySelector('[data-plan-use-confirm]')).click();
        await waitFor(async () => { const u = await uses(); return u.length === 4 && u.filter((r) => r.geometri === u[0].geometri).length === 3; }, 10000, 'C on the area');
        const three = await waitFor(() => right.querySelector('[data-plan-uses="3"]'), 5000, 'three uses');
        assert.ok(three.querySelector('h4').textContent.includes('BCD'), 'BCD: ' + three.querySelector('h4').textContent);
        // GATA alone: no cross.
        pv.view.pick([byId('g')]);
        await waitFor(() => right.querySelector('[data-plan-uses="1"]'), 5000, 'GATA alone');
        assert.ok(!right.querySelector('[data-plan-use-remove]'), 'no cross on a single use');
        // e1 lies in BDC: Gäller för with a switch for each, none on (the fixture has no link); B switched on: it applies to B of BDC.
        pv.view.pick([byId('e')]);
        const applies = await waitFor(() => right.querySelector('[data-plan-applies-to="0"]'), 5000, 'Gäller för');
        const switches = Array.from(applies.querySelectorAll('[data-plan-applies]'));
        assert.equal(switches.length, 3, 'B, D and C');
        assert.ok(switches.every((s) => !(/** @type {any} */ (s)).checked), 'none on');
        /** @type {any} */ (applies.querySelector('[data-plan-applies="b"] input')).click();
        await waitFor(async () => /"b"/.test(String((await rowsNow()).find((r) => r.objektid === 'e').egenskaper || '')), 10000, 'linked to B');
        const part = await waitFor(() => right.querySelector('[data-plan-applies-part]'), 5000, 'the hint');
        assert.equal(part.getAttribute('data-plan-applies-part'), 'B', 'it applies to B of the area');
        // Användningar under området: the uses beneath are chosen from the property area, which a click in the map chooses first.
        const under = await waitFor(() => right.querySelector('[data-plan-under="3"]'), 5000, 'the uses under e');
        /** @type {HTMLElement} */ (under.querySelector('[data-plan-under-choose="d"]')).click();
        await waitFor(() => right.querySelector('[data-plan-uses="3"] [data-plan-use-add]'), 5000, 'D chosen, with Lägg till användning');
        // Redigera formen: the corner BDC shares with GATA dragged; B, D, C and GATA keep it, as one step.
        pv.view.pick([byId('d')]);
        await olh.tool(center, 'editVertices');
        const el = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        await waitFor(() => el.getAttribute('data-plan-edit-shape') === 'vertices', 3000, 'Modify on');
        await olh.drag(pv.view, [15.21, 59.28], [15.211, 59.279]);
        /** @type {any} */ (await waitFor(() => inTool(pv.where, '[data-plan-edit-bar] [data-plan-shape-save]'), 3000, 'Spara formen')).click();
        const moved = (g) => JSON.parse(g).coordinates[0].some((p) => Math.abs(p[0] - 15.211) < 0.0002 && Math.abs(p[1] - 59.279) < 0.0002);
        await waitFor(async () => { const u = await uses(); return u.every((r) => moved(r.geometri)); }, 10000, 'the corner moved in every use');
        const u = await uses();
        assert.equal(u.filter((r) => r.geometri === u[0].geometri).length, 3, 'B, D and C still one area');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 90000);

  test('ol plan: a vertex dropped on an edge two areas share goes into both, so that the next drag moves all three', async (assert) => {
    const ds = await detailed('OL vinkelhörn');
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
        await waitFor(() => center.querySelector('[data-plan-edit="done"]') && center.querySelector('.dm-plan-view[data-plan-layers-drawn]') && pv.view.handle && pv.view.handle.el.isConnected, 10000, 'edit mode');
        await pv.view.handle.ready;
        // The property area e lies inside B; its corner is dragged onto the edge B shares with GATA (Snap puts it exactly there).
        pv.view.pick([pv.view.state.rows.find((r) => r.objektid === 'e')]);
        await olh.tool(center, 'editVertices');
        const el = /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        await waitFor(() => el.getAttribute('data-plan-edit-shape') === 'vertices', 3000, 'Modify on');
        await olh.drag(pv.view, [15.206, 59.276], [15.21, 59.2765]);
        const hd = pv.view.handle;
        const near = (c) => Math.abs(c[0] - 15.21) < 0.0002 && Math.abs(c[1] - 59.2765) < 0.0002;
        const vertices = (id) => (hd.featureByRow.get(pv.view.state.rows.find((r) => r.objektid === id)) || []).flatMap((f) => f.getGeometry().getCoordinates()[0].map((c) => hd.toLonLat(c)));
        await waitFor(() => vertices('b').some(near) && vertices('g').some(near), 3000, 'the vertex put into B and GATA too');
        /** @type {any} */ (await waitFor(() => inTool(pv.where, '[data-plan-edit-bar] [data-plan-shape-save]'), 3000, 'Spara formen')).click();
        const geom = async (id) => { const h = await datasets.ensureOpen(ds.id); const res = await h.engine.exec('select geometri from data where objektid = ?', [id]); return JSON.parse(res[0].values[0][0]).coordinates[0]; };
        await waitFor(async () => (await geom('e')).some(near) && (await geom('b')).some(near) && (await geom('g')).some(near), 10000, 'all three kept with the shared vertex');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for the three');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: the canvas is not shrunk by the page rules, so a screen with two pixels per point fills the whole map', async (assert) => {
    const ds = await detailed('OL pixlar');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const el = /** @type {HTMLElement} */ (pv.where.center.querySelector('.dm-plan-view'));
        const canvas = /** @type {HTMLCanvasElement} */ (await waitFor(() => el.querySelector('.ol-viewport canvas'), 5000, 'a canvas'));
        assert.equal(getComputedStyle(canvas).maxWidth, 'none', 'no max-width on the map canvas');
        const probe = document.createElement('canvas');
        probe.width = 4000; probe.height = 3000;
        probe.style.position = 'absolute'; probe.style.transformOrigin = 'top left'; probe.style.transform = 'scale(0.5)';
        canvas.parentElement.appendChild(probe);
        try { assert.ok(probe.getBoundingClientRect().width >= 1999, 'a canvas twice the size, scaled by half, keeps its full width'); } finally { probe.remove(); }
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: a detailed plan seen the first time is in its own grid with the plan sheet\'s surroundings around it (F513 a, F514 a)', async (assert) => {
    const ds = await detailed('OL första visning');
    const olMod = D.require('viz/ol');
    const ol = await olMod.ensure();
    const room = D.require('viz/plan-sheet').ROOM;
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const hd = pv.view.handle;
        assert.ok(pv.view.state.projection === 'plan' && hd.proj.getCode() === 'EPSG:3006', 'in SWEREF 99 TM, as on the plan sheet: ' + hd.proj.getCode());
        const plan = ol.proj.transformExtent([15.2, 59.27, 15.22, 59.28], 'EPSG:4326', hd.proj);
        const seen = hd.map.getView().calculateExtent(hd.map.getSize());
        const wx = ol.extent.getWidth(seen) / ol.extent.getWidth(plan); const wy = ol.extent.getHeight(seen) / ol.extent.getHeight(plan);
        assert.ok(wx >= room - 0.02 && wy >= room - 0.02, 'the surroundings in view on both axes: ' + wx.toFixed(2) + ' × ' + wy.toFixed(2));
        assert.ok(Math.min(wx, wy) < room + 0.25, 'and not much more on the tighter axis');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: the map stays where the person was also when the plan is drawn twice in quick succession', async (assert) => {
    const ds = await detailed('OL två ritningar');
    await withShell(async (shell) => {
      const olPlan = D.require('viz/ol-plan'); const real = olPlan.create;
      const pv = await planView(shell, ds);
      try {
        const v = pv.view.handle.map.getView();
        v.setCenter([v.getCenter()[0] + 40, v.getCenter()[1] - 25]); v.setResolution(v.getResolution() * 0.6);
        const was = [...v.getCenter(), v.getResolution()];
        // The first drawing is held where the old map has gone and the new one is not there yet, and the plan is drawn once more.
        let begun = 0; let go = () => {}; const held = new Promise((r) => { go = () => r(null); });
        olPlan.create = async (...args) => { if (!begun++) await held; return real(...args); };
        const first = pv.view.render(ds, pv.where);
        await waitFor(() => begun, 10000, 'the first drawing');
        const second = pv.view.render(ds, pv.where);
        await waitFor(() => begun > 1, 10000, 'the second drawing');
        go(); await Promise.all([first, second]);
        await waitFor(() => pv.view.handle && !pv.view.redrawing, 10000, 'the plan drawn');
        const w = pv.view.handle.map.getView();
        [...w.getCenter(), w.getResolution()].forEach((x, i) => assert.ok(Math.abs(x - was[i]) < 1e-6, `${['x', 'y', 'm a pixel'][i]}: ${was[i]} → ${x}`));
      } finally { olPlan.create = real; pv.close(); }
    });
    return 'ok';
  }, 60000);

  /** Edit mode on a detailed plan's map, its handle ready. */
  async function editing(pv) {
    const { center } = pv.where;
    /** @type {any} */ (center.querySelector('[data-plan-edit="start"]')).click();
    await waitFor(() => center.querySelector('[data-plan-edit="done"]') && center.querySelector('.dm-plan-view[data-plan-layers-drawn]') && pv.view.handle && pv.view.handle.el.isConnected, 10000, 'edit mode');
    await pv.view.handle.ready;
  }
  const geomOf = async (ds, id) => { const hd = await datasets.ensureOpen(ds.id); const res = await hd.engine.exec('select geometri from data where objektid = ?', [id]); return res[0] ? JSON.parse(res[0].values[0][0]) : null; };
  const xs = (g) => (g ? g.coordinates[0].map((c) => c[0]) : []);

  test('ol plan: a new use drawn roughly over its neighbours and past the plan boundary gets their boundaries exactly, and the gap it fills leaves the map (B-129)', async (assert) => {
    // GATA two thousandths of a degree narrower: a gap between B and GATA. The boundary has their corners, as a plan made with the
    // tools has (in the grid a straight edge between two corners on a parallel passes a few centimetres from a third on it).
    const ds = await detailed('OL undvik överlapp', [], {
      dp: { geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.21, 59.27], [15.212, 59.27], [15.22, 59.27], [15.22, 59.28], [15.212, 59.28], [15.21, 59.28], [15.2, 59.28], [15.2, 59.27]]] }) },
      g: { geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.212, 59.27], [15.22, 59.27], [15.22, 59.28], [15.212, 59.28], [15.212, 59.27]]] }) },
    });
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        await editing(pv);
        const el = () => /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        await waitFor(() => el().getAttribute('data-plan-coverage') === '1/0', 10000, 'the gap shown on the map');
        const rows = (await datasets.get(ds.id)).rowCount;
        const logged = (await datasets.log(ds.id)).length;
        // Close enough that the rough clicks, tens of metres off the corners, snap to none of them, whatever room the map has.
        pv.view.handle.view.fit(olh.extentOf(pv.view, [15.205, 59.268], [15.217, 59.282]), { duration: 0 });
        pv.view.handle.map.renderSync();
        await olh.tool(center, 'drawArea');
        await waitFor(() => el().getAttribute('data-plan-drawing') === 'polygon', 3000, 'drawing');
        for (const at of [[15.2085, 59.2695], [15.2135, 59.2695], [15.2135, 59.2805], [15.2085, 59.2805]]) await olh.clickAt(pv.view, at);
        /** @type {any} */ (await waitFor(() => inTool(pv.where, '[data-plan-draw-finish]'), 3000, 'Avsluta formen')).click();
        await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows + 1, 10000, 'the new use');
        const hd = await datasets.ensureOpen(ds.id);
        const res = await hd.engine.exec("select objektid, geometri from data where objekttyp = 'anvandning' and objektid not in ('b', 'g')");
        const g = JSON.parse(res[0].values[0][1]);
        const lon = xs(g); const lat = g.coordinates[0].map((c) => c[1]);
        const near = (a, b) => Math.abs(a - b) < 1e-7;
        assert.ok(lon.every((x) => near(x, 15.21) || near(x, 15.212)), 'between B and GATA exactly: ' + lon.join(','));
        assert.ok(lat.every((y) => near(y, 59.27) || near(y, 59.28)), 'within the plan boundary exactly: ' + lat.join(','));
        // One step of the plan's log, the new use with whatever neighbours took its corners (a change set) or alone.
        assert.equal((await datasets.log(ds.id)).length, logged + 1, 'one step');
        assert.ok([t('op.plan_changeset'), t('op.plan_area_add')].includes(recipes.undoLabel(ds.id)), 'undone at once: ' + recipes.undoLabel(ds.id));
        await waitFor(() => el() && el().getAttribute('data-plan-coverage') === '0/0', 10000, 'no gap and no overlap left on the map');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Omforma gräns puts a line from B\'s edge into GATA and back in the edge\'s place, and GATA gives the piece up, as one step (B-129)', async (assert) => {
    const ds = await detailed('OL omforma');
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        await editing(pv);
        const el = () => /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        pv.view.pick([pv.view.state.rows.find((r) => r.objektid === 'b')]);
        await olh.tool(center, 'reshape');
        await waitFor(() => el().getAttribute('data-plan-drawing') === 'line', 3000, 'a line drawn');
        assert.ok((await olh.toolStatus(center, 'reshape')).pressed, 'Omforma gräns pressed');
        for (const at of [[15.21, 59.273], [15.212, 59.273], [15.212, 59.277], [15.21, 59.277]]) await olh.clickAt(pv.view, at);
        const logged = (await datasets.log(ds.id)).length;
        /** @type {any} */ (await waitFor(() => inTool(pv.where, '[data-plan-draw-finish]'), 3000, 'Avsluta formen')).click();
        // The clicks land on whole pixels, a metre or two from the points asked for.
        const near = (c, p, d = 1e-4) => Math.abs(c[0] - p[0]) < d && Math.abs(c[1] - p[1]) < d;
        await waitFor(async () => { const b = await geomOf(ds, 'b'); return b && Math.max(...xs(b)) > 15.2115; }, 10000, 'B reshaped');
        // B is written before GATA within the step: both are read when the step is whole, and it stands in the log only then (what
        // can be undone is noted before the writing, and an undo pressed meanwhile waits for it: P-2883).
        await waitFor(async () => (await datasets.log(ds.id)).length === logged + 1, 10000, 'the step finished');
        const b = await geomOf(ds, 'b'); const g = await geomOf(ds, 'g');
        const bump = b.coordinates[0].filter((c) => c[0] > 15.2105);
        assert.ok(bump.length === 2 && [[15.212, 59.273], [15.212, 59.277]].every((p) => bump.some((c) => near(c, p))), 'the bump in B: ' + JSON.stringify(bump));
        assert.ok(bump.every((p) => g.coordinates[0].some((c) => near(c, p, 1e-8))) && Math.min(...xs(g)) > 15.2099, 'cut out of GATA, the same corners: ' + JSON.stringify(g.coordinates));
        assert.ok(b.coordinates[0].some((c) => near(c, [15.2, 59.28], 1e-6)) && Math.max(...xs(b)) < 15.2125, 'the rest of B kept');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
        await olh.tool(center, 'undo');
        await waitFor(async () => Math.max(...xs(await geomOf(ds, 'b'))) < 15.2101 && Math.min(...xs(await geomOf(ds, 'g'))) > 15.2099, 10000, 'both back at once');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Fler verktyg rotates, copies, joins as parts and splits again, moves the vertices in a rectangle and draws a rectangle and a circle (PLAN 30 b)', async (assert) => {
    const ds = await detailed('OL fler verktyg');
    const recipes = D.require('data/recipes');
    const measure = D.require('data/measure');
    const areaOf = (g) => measure.measure({ kind: 'area', coords: g.coordinates, planCrs: 3006 }).area;
    const middle = (g) => { const c = g.coordinates[0].slice(0, -1); return [c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length]; };
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        await editing(pv);
        const el = () => /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        const choose = async (...ids) => { await olh.settled(pv.view, ds.id); pv.view.pick(ids.map((id) => pv.view.state.rows.find((r) => r.objektid === id))); };
        const item = (id) => /** @type {any} */ (document.querySelector(`.dm-menu [data-menu-item="${id}"]`));
        const open = async () => { await olh.tool(center, 'more'); return waitFor(() => document.querySelector('.dm-menu'), 3000, 'Fler verktyg'); };
        const run = async (id, values) => {
          await olh.settled(pv.view, ds.id);
          await open();
          item(id).click();
          for (const [k, v] of Object.entries(values || {})) /** @type {any} */ (await waitFor(() => document.querySelector(`dialog[open] [data-plan-more-input="${k}"]`), 3000, k)).value = v;
          if (values) /** @type {any} */ (document.querySelector('dialog[open] [data-plan-more-ok]')).click();
        };
        const runOn = async (ids, id, values) => { await choose(...ids); await run(id, values); };
        // The menu: with a property area chosen the shape tools are on and the line tools off.
        await choose('e');
        await open();
        assert.ok(['box', 'circle', 'freehand', 'zone', 'rotate', 'moveBy', 'copy', 'simplify', 'vertexBox', 'explode', 'merge', 'reverse', 'offset', 'splitLine', 'joinLines'].every((id) => item(id)), 'every tool in the menu');
        assert.ok(item('rotate').getAttribute('aria-disabled') !== 'true' && item('copy').getAttribute('aria-disabled') !== 'true', 'Rotera and Kopiera on');
        assert.ok(['reverse', 'offset', 'splitLine', 'merge', 'explode'].every((id) => item(id).getAttribute('aria-disabled') === 'true'), 'the line tools, Slå ihop and Dela upp off');
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        await waitFor(() => !document.querySelector('.dm-menu'), 3000, 'the menu closed');
        // Rotera 30° clockwise: the same area round the same middle, one step.
        const before = await geomOf(ds, 'e');
        await run('rotate', { degrees: '30' });
        await waitFor(async () => { const g = await geomOf(ds, 'e'); return g && Math.abs(g.coordinates[0][0][1] - before.coordinates[0][0][1]) > 1e-5; }, 10000, 'e rotated');
        const turned = await geomOf(ds, 'e');
        // Rounded to 1e-9 degrees, a corner moves up to 0.1 mm: the area is kept to 10 ppm.
        assert.ok(Math.abs(areaOf(turned) - areaOf(before)) < 1e-5 * areaOf(before), `the area kept: ${areaOf(before)} m² before, ${areaOf(turned)} m² after`);
        const [m0, m1] = [middle(before), middle(turned)];
        assert.ok(Math.abs(m0[0] - m1[0]) < 1e-7 && Math.abs(m0[1] - m1[1]) < 1e-7, 'round its middle');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_area_geometry'), 'one step');
        // Kopiera 50 m east: a property area more, the copy 50 m from the original on the ground.
        const rows = (await datasets.get(ds.id)).rowCount;
        await choose('e');
        await run('copy', { east: '50', north: '0' });
        await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows + 1, 10000, 'the copy');
        const hd = await datasets.ensureOpen(ds.id);
        const res = await hd.engine.exec("select objektid, geometri, beteckning from data where objekttyp = 'egenskap' and objektid != 'e'");
        const copy = JSON.parse(res[0].values[0][1]); const copyId = res[0].values[0][0];
        assert.equal(res[0].values[0][2], 'e1', 'with its provision');
        const d = measure.measure({ kind: 'line', coords: [middle(turned), middle(copy)], planCrs: 3006 }).length;
        assert.ok(Math.abs(d - 50) < 0.01, `50 m away: ${d}`);
        // Slå ihop till flera delar, and Dela upp i delar back.
        // Every toast while the parts are joined and split again, for the message if a step does not come (they go after seconds).
        const toasts = [];
        const watcher = new MutationObserver((list) => { for (const m of list) for (const n of Array.from(m.addedNodes)) if (n instanceof HTMLElement && n.matches('.dm-toast')) toasts.push(n.textContent); });
        watcher.observe(document.body, { childList: true, subtree: true });
        await runOn(['e', copyId], 'merge');
        // The step writes row by row: wait for its end, not its first row (the shape and the removal both).
        await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows && (await geomOf(ds, 'e')).type === 'MultiPolygon', 20000, 'one object of two parts');
        await runOn(['e'], 'explode');
        try { await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows + 1, 20000, 'split into parts'); } catch (e) {
          watcher.disconnect();
          throw new Error(e.message + ' ' + JSON.stringify({ rows, now: (await datasets.get(ds.id)).rowCount, type: (await geomOf(ds, 'e')).type, toasts }));
        }
        assert.equal((await geomOf(ds, 'e')).type, 'Polygon');
        // Flytta hörn i en rektangel: B's two eastern corners, shared with GATA, two metres east, GATA following.
        await runOn(['b'], 'vertexBox');
        await waitFor(() => el().getAttribute('data-plan-pick') === 'vertexBox', 3000, 'the rectangle tool');
        await olh.drag(pv.view, [15.2095, 59.2695], [15.2105, 59.2805]);
        const far = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-plan-more-input="east"]'), 8000, 'how far'));
        far.value = '2'; far.dispatchEvent(new Event('input', { bubbles: true }));
        /** @type {any} */ (document.querySelector('dialog[open] [data-plan-more-ok]')).click();
        try { await waitFor(async () => Math.max(...xs(await geomOf(ds, 'b'))) > 15.21001 && Math.min(...xs(await geomOf(ds, 'g'))) > 15.21001, 20000, 'the corners moved, in B and GATA'); } catch (e) {
          throw new Error(e.message + ' ' + JSON.stringify({ b: Math.max(...xs(await geomOf(ds, 'b'))), g: Math.min(...xs(await geomOf(ds, 'g'))), toasts }));
        } finally { watcher.disconnect(); }
        const b = await geomOf(ds, 'b'); const g = await geomOf(ds, 'g');
        // Two metres east on the grid is not quite along a meridian: the two corners differ a little in longitude, and GATA has both.
        const corners = (geom, test) => geom.coordinates[0].slice(0, -1).filter((p) => test(p[0])).map((p) => p.join(',')).sort();
        assert.deepEqual(corners(g, (x) => x < 15.215), corners(b, (x) => x > 15.205), `GATA follows: the same corners (B ${JSON.stringify(b.coordinates)}, GATA ${JSON.stringify(g.coordinates)})`);
        assert.ok(Math.abs(Math.min(...xs(b)) - 15.2) < 1e-8, 'the western corners stay, within the rounding of the way through the map');
        const moved = measure.measure({ kind: 'line', coords: [[15.21, 59.27], [Math.max(...xs(b)), 59.27]], planCrs: 3006 }).length;
        assert.ok(Math.abs(moved - 2) < 0.02, `two metres: ${moved}`);
        // Rita rektangel and Rita cirkel draw as OpenLayers' Circle, a rectangle through its box; the circle snaps to midpoints too.
        await choose();
        await run('box');
        await waitFor(() => el().getAttribute('data-plan-draw-shape') === 'box', 3000, 'drawing a rectangle');
        const draws = () => pv.view.handle.map.getInteractions().getArray().filter((x) => x instanceof pv.view.handle.ol.interaction.Draw);
        assert.equal(draws()[0].mode_, 'Circle', 'dragged as a circle, shaped as a box');
        assert.ok(pv.view.handle.map.getInteractions().getArray().some((x) => x.get && x.get('midpoints')), 'snapping to the edges\' midpoints');
        assert.ok((await olh.toolStatus(center, 'more')).pressed, 'Fler verktyg pressed while it draws');
        el().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await waitFor(() => !el().hasAttribute('data-plan-drawing'), 3000, 'let go');
        assert.ok(!el().hasAttribute('data-plan-draw-shape'));
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Fler verktyg turns, offsets, lengthens, splits and joins a comprehensive plan\'s line, each in ground metres (PLAN 30 b)', async (assert) => {
    const row = (o) => plan.OP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : '') : o[c.name]));
    const line = (id, coords) => row({ objektid: id, tema: 'utvecklingsinriktning', innehallstyp: 'Utvecklingsinriktning', namn: id, geometrityp: 'LineString', lager: 'innehall_op_utvecklingsinriktning_linje', geometri: JSON.stringify({ type: 'LineString', coordinates: coords }) });
    const meta = await dsFiles.createDataset({ name: 'OL linjeverktyg', kind: 'plan', columns: plan.OP_COLUMNS, rows: [
      row({ objektid: 'yta', tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', namn: 'Bostäder', geometrityp: 'Polygon', geometri: sq(15.2, 59.27, 0.01) }),
      line('l1', [[15.202, 59.272], [15.208, 59.272]]),
    ], meta: { plan: { slag: 'oversiktsplan', namn: 'OL linjeverktyg', crs: 'EPSG:3006' } } });
    made.push(meta.id);
    const ds = await datasets.get(meta.id);
    const measure = D.require('data/measure');
    const lengthOf = (g) => measure.measure({ kind: 'line', coords: g.coordinates, planCrs: 3006 }).length;
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        await editing(pv);
        const el = () => /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        const choose = async (...ids) => { await olh.settled(pv.view, ds.id); pv.view.pick(ids.map((id) => pv.view.state.rows.find((r) => r.objektid === id))); };
        const item = (id) => /** @type {any} */ (document.querySelector(`.dm-menu [data-menu-item="${id}"]`));
        // Each tool is taken once the step before it is on the map, as a person sees it.
        const run = async (id, values) => {
          await olh.settled(pv.view, ds.id);
          await olh.tool(center, 'more');
          (await waitFor(() => item(id), 3000, id)).click();
          for (const [k, v] of Object.entries(values || {})) /** @type {any} */ (await waitFor(() => document.querySelector(`dialog[open] [data-plan-more-input="${k}"]`), 3000, k)).value = v;
          if (values) /** @type {any} */ (document.querySelector('dialog[open] [data-plan-more-ok]')).click();
        };
        const first = await geomOf(ds, 'l1');
        await choose('l1');
        // The line chosen has an arrow at its end (G633).
        const arrow = () => { const layer = pv.view.handle.map.getAllLayers().find((l) => l.getClassName() === 'dm-ol-picked'); const f = layer.getSource().getFeatures()[0]; const st = [].concat(layer.getStyleFunction()(f, 1)); return st.length === 2 ? [st[1].getGeometry().getCoordinates(), f.getGeometry().getLastCoordinate()] : null; };
        const pointed = arrow(); assert.ok(pointed && pointed[0].join() === pointed[1].join(), 'an arrow where the line ends: ' + JSON.stringify(pointed));
        await run('reverse');
        await waitFor(async () => Math.abs((await geomOf(ds, 'l1')).coordinates[0][0] - first.coordinates[1][0]) < 1e-8, 10000, 'reversed');
        await run('offset', { distance: '10' });
        // Going west after the turn, the left is south.
        await waitFor(async () => (await geomOf(ds, 'l1')).coordinates[0][1] < 59.272 - 1e-6, 10000, 'offset');
        const off = await geomOf(ds, 'l1');
        const d = measure.measure({ kind: 'line', coords: [[15.205, 59.272], [15.205, off.coordinates[0][1]]], planCrs: 3006 }).length;
        assert.ok(Math.abs(d - 10) < 0.05, `ten metres south: ${d}`);
        assert.ok(Math.abs(lengthOf(off) - lengthOf(first)) < 0.01, 'as long as before');
        await run('extendEnd', { distance: '20' });
        await waitFor(async () => lengthOf(await geomOf(ds, 'l1')) > lengthOf(first) + 19, 10000, 'longer');
        assert.ok(Math.abs(lengthOf(await geomOf(ds, 'l1')) - lengthOf(first) - 20) < 0.01, 'twenty metres longer');
        const whole = await geomOf(ds, 'l1');
        const rows = (await datasets.get(ds.id)).rowCount;
        await run('splitLine');
        await waitFor(() => el().getAttribute('data-plan-pick') === 'splitLine', 3000, 'waiting for the click');
        const mid = whole.coordinates[0].map((v, i) => (v + whole.coordinates[1][i]) / 2);
        await olh.clickAt(pv.view, mid);
        await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows + 1, 10000, 'split');
        const hd = await datasets.ensureOpen(ds.id);
        const other = (await hd.engine.exec("select objektid from data where objektid not in ('yta', 'l1')"))[0].values[0][0];
        const parts = [await geomOf(ds, 'l1'), await geomOf(ds, other)];
        assert.ok(Math.abs(lengthOf(parts[0]) + lengthOf(parts[1]) - lengthOf(whole)) < 0.01, 'the parts as long as the whole');
        await choose('l1', other);
        await run('joinLines');
        await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows && Math.abs(lengthOf(await geomOf(ds, 'l1')) - lengthOf(whole)) < 0.01, 10000, 'one line again, as long as before');
        // A tool started while the plan is being drawn again waits for the drawing, which would otherwise drop it.
        await choose('l1');
        const bar = await olh.editBar(center);
        const drawing = pv.view.render(await datasets.get(ds.id), pv.where);
        assert.ok(pv.view.redrawing, 'being drawn again');
        bar.run('moveShape');
        await drawing;
        await waitFor(() => { const e = el(); return e && e.getAttribute('data-plan-edit-shape') === 'move'; }, 5000, 'Flytta on after the drawing');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Flytta gränslinje widens GATA two metres in one go, B and every corner on the edge following, as one step (B-129)', async (assert) => {
    const ds = await detailed('OL flytta gränslinje');
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        await editing(pv);
        const ol = pv.view.handle.ol;
        pv.view.pick([pv.view.state.rows.find((r) => r.objektid === 'g')]);
        await olh.tool(center, 'moveEdge');
        assert.ok((await olh.toolStatus(center, 'moveEdge')).pressed, 'Flytta gränslinje pressed');
        await waitFor(() => pv.view.handle.el.hasAttribute('data-plan-edge-pick'), 3000, 'waiting for the edge');
        await olh.clickAt(pv.view, [15.2101, 59.275]);
        const input = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-plan-edge-distance]'), 3000, 'how far'));
        input.value = '2';
        /** @type {any} */ (document.querySelector('dialog[open] [data-plan-edge-ok]')).click();
        // The step writes its rows one by one: wait for GATA too, not only for B, the first row written (LD-167).
        await waitFor(async () => Math.max(...xs(await geomOf(ds, 'b'))) < 15.20999 && Math.min(...xs(await geomOf(ds, 'g'))) < 15.20999, 10000, 'the edge moved in B and GATA');
        const b = await geomOf(ds, 'b'); const g = await geomOf(ds, 'g');
        const west = Math.min(...xs(g));
        assert.ok(Math.abs(Math.max(...xs(b)) - west) < 1e-8, 'B follows: the same edge: ' + JSON.stringify([b.coordinates, g.coordinates]));
        const moved = ol.sphere.getDistance([15.21, 59.27], [west, 59.27]);
        assert.ok(Math.abs(moved - 2) < 0.05, `two metres out from GATA: ${moved.toFixed(3)} m`);
        assert.ok(g.coordinates[0].some((c) => Math.abs(c[1] - 59.27) < 1e-6 && Math.abs(c[0] - west) < 1e-8) && g.coordinates[0].some((c) => Math.abs(c[1] - 59.28) < 2e-6 && Math.abs(c[0] - west) < 1e-6), 'its ends slid along the plan boundary');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Remsa längs gräns lays prickmark four metres along B\'s edge to the street with two clicks, and Beteckningens placering keeps B\'s designation where it is put (B-129)', async (assert) => {
    const ds = await detailed('OL remsa');
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center } = pv.where;
        await editing(pv);
        const el = () => /** @type {HTMLElement} */ (center.querySelector('.dm-plan-view'));
        const byId = (id) => pv.view.state.rows.find((r) => r.objektid === id);
        pv.view.pick([byId('b')]);
        // Two clicks: the tool, and the edge.
        await olh.tool(center, 'strip');
        await waitFor(() => el().getAttribute('data-plan-pick') === 'strip', 3000, 'waiting for the edge');
        const width = /** @type {any} */ (await waitFor(() => inTool(pv.where, '[data-plan-strip-width]'), 3000, 'the width'));
        const prov = /** @type {any} */ (inTool(pv.where, '[data-plan-strip-provision]'));
        assert.ok(width.value === '4' && prov && prov.value, 'four metres and a property provision to begin with');
        const rows = (await datasets.get(ds.id)).rowCount;
        await olh.clickAt(pv.view, [15.2099, 59.275]);
        await waitFor(async () => (await datasets.get(ds.id)).rowCount === rows + 1, 10000, 'the strip');
        const hd = await datasets.ensureOpen(ds.id);
        const res = await hd.engine.exec("select geometri, katalogreferens from data where objekttyp = 'egenskap' and objektid <> 'e'");
        const g = JSON.parse(res[0].values[0][0]);
        const lon = xs(g); const lat = g.coordinates[0].map((c) => c[1]);
        const ol = pv.view.handle.ol;
        const across = ol.sphere.getDistance([Math.min(...lon), 59.275], [Math.max(...lon), 59.275]);
        assert.ok(Math.abs(Math.max(...lon) - 15.21) < 1e-7 && Math.abs(across - 4) < 0.1, `along the edge, four metres in: ${across.toFixed(3)} m`);
        assert.ok(Math.abs(Math.min(...lat) - 59.27) < 1e-6 && Math.abs(Math.max(...lat) - 59.28) < 1e-6, 'from end to end of the edge');
        assert.equal(res[0].values[0][1], String(prov.value).toLowerCase(), 'with the provision chosen');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step');
        await waitFor(() => el() && el().getAttribute('data-plan-pick') === 'strip', 5000, 'the tool kept for the next edge');
        assert.ok((await olh.toolStatus(center, 'strip')).pressed && pv.view.state.picked[0] && pv.view.state.picked[0].objektid === 'b', 'pressed, B still chosen');
        await olh.tool(center, 'strip');
        await waitFor(() => !el().hasAttribute('data-plan-pick'), 3000, 'let go');
        // The designation of B where it is put.
        pv.view.pick([byId('b')]);
        await olh.tool(center, 'placeLabel');
        await waitFor(() => el().getAttribute('data-plan-pick') === 'label', 3000, 'waiting for the place');
        // The choice may move the view: the click is placed once it stands still.
        await waitFor(() => !pv.view.handle.map.getView().getAnimating() && !pv.view.handle.map.getView().getInteracting(), 5000, 'the view still');
        await new Promise((r) => setTimeout(r, 300));
        await olh.clickAt(pv.view, [15.203, 59.278]);
        const placeOf = async () => { const r = await hd.engine.exec("select egenskaper from data where objektid = 'b'"); const v = r[0].values[0][0]; return v ? JSON.parse(v).beteckningLage : null; };
        const at = await waitFor(placeOf, 10000, 'the place kept');
        assert.ok(Math.abs(at[0] - 15.203) < 1e-4 && Math.abs(at[1] - 59.278) < 1e-4, 'where it was put: ' + at.join(','));
        const pg = D.require('data/plan-geometry');
        const want = pv.view.handle.toMap(at);
        // The view's rows are read again after the change, a moment after the file has it.
        const blockOf = () => { const { areas } = pg.featuresOf(pv.view.state.rows, pv.view.handle.toMap); return pg.labelBlocks(areas).find((b) => b.id === 'b'); };
        const near = (b) => b && Math.hypot(b.anchor[0] - want[0], b.anchor[1] - want[1]) < 0.01;
        await waitFor(() => near(blockOf()), 5000, 'the view\'s rows with the place').catch(() => {});
        const block = blockOf();
        assert.ok(block && Math.hypot(block.anchor[0] - want[0], block.anchor[1] - want[1]) < 0.01, 'the map places B\'s designation from there');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Form från lager makes a property shown over a new plan its plan area with one click (B-129)', async (assert) => {
    const ds = await detailed('OL form från lager', [], { dp: null });
    const olLib = await D.require('viz/ol').ensure();
    const other = new olLib.source.Vector();
    const overlays = { attach: async () => {}, bounds: () => null, block: () => null, clear() {}, detach() {}, features: () => null, selected: null, shown: [], snapSources: () => [other] };
    await withShell(async (shell) => {
      const pv = await planView(shell, ds, { overlays });
      try {
        const { center } = pv.where;
        const toMap = pv.view.handle.toMap;
        other.addFeature(new olLib.Feature(new olLib.geom.Polygon([[[15.205, 59.271], [15.215, 59.271], [15.215, 59.279], [15.205, 59.279], [15.205, 59.271]].map(toMap)])));
        await editing(pv);
        assert.equal(/** @type {any} */ (inTool(pv.where, '[data-plan-edit-target]')).value, 'dp:planomrade', 'the boundary first');
        await olh.tool(center, 'fromLayer');
        await waitFor(() => center.querySelector('.dm-plan-view').getAttribute('data-plan-pick') === 'layer', 3000, 'waiting for the shape');
        await olh.clickAt(pv.view, [15.21, 59.275]);
        const hd = await datasets.ensureOpen(ds.id);
        const geom = async () => { const r = await hd.engine.exec("select geometri from data where objekttyp = 'planomrade'"); return r[0] ? JSON.parse(r[0].values[0][0]) : null; };
        const g = await waitFor(geom, 10000, 'the plan area');
        const near = (a, b) => Math.abs(a - b) < 1e-6;
        assert.ok(g.coordinates[0].every(([x, y]) => (near(x, 15.205) || near(x, 15.215)) && (near(y, 59.271) || near(y, 59.279))), 'the property\'s shape: ' + JSON.stringify(g.coordinates));
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Ta bort hål, the corners of the inspector moving a shared corner in both, and the same provision on two uses, each one step (B-129)', async (assert) => {
    const ring = [[15.2, 59.27], [15.21, 59.27], [15.21, 59.28], [15.2, 59.28], [15.2, 59.27]];
    const hole = [[15.207, 59.277], [15.208, 59.277], [15.208, 59.278], [15.207, 59.278], [15.207, 59.277]];
    const ds = await detailed('OL hål och hörn', [], { b: { geometri: JSON.stringify({ type: 'Polygon', coordinates: [ring, hole] }) } });
    const recipes = D.require('data/recipes');
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { center, right } = pv.where;
        await editing(pv);
        const byId = (id) => pv.view.state.rows.find((r) => r.objektid === id);
        assert.ok((await olh.toolStatus(center, 'removeHoles')).off, 'Ta bort hål off with nothing chosen');
        pv.view.pick([byId('b')]);
        await olh.tool(center, 'removeHoles');
        await waitFor(async () => (await geomOf(ds, 'b')).coordinates.length === 1, 10000, 'the hole gone');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_area_geometry'), 'one step');
        // The corner B and GATA share at the bottom of their common edge, a metre east.
        await waitFor(() => pv.view.handle && pv.view.handle.el.isConnected && byId('b'), 10000, 'the plan drawn again');
        pv.view.pick([byId('b')]);
        const table = await waitFor(() => right.querySelector('[data-plan-corners]'), 5000, 'the corners');
        assert.ok(table.querySelectorAll('[data-plan-corner]').length >= 4, 'a row per corner');
        const code = 3006;
        const geo = D.require('data/geo');
        const [e0, n0] = geo.fromWgs84(15.21, 59.27, code);
        const rowEl = Array.from(table.querySelectorAll('[data-plan-corner]')).find((x) => Math.abs(Number(/** @type {any} */ (x.querySelector('[data-plan-corner-e]')).value) - e0) < 0.01 && Math.abs(Number(/** @type {any} */ (x.querySelector('[data-plan-corner-n]')).value) - n0) < 0.01);
        assert.ok(rowEl, 'the corner at the bottom of the common edge listed');
        /** @type {any} */ (rowEl.querySelector('[data-plan-corner-e]')).value = (e0 + 1).toFixed(3);
        /** @type {any} */ (table.querySelector('[data-plan-corners-save]')).click();
        const east = (g) => g.coordinates[0].some(([x, y]) => Math.abs(y - 59.27) < 1e-5 && x > 15.21 + 1e-6);
        await waitFor(async () => east(await geomOf(ds, 'b')) && east(await geomOf(ds, 'g')), 10000, 'moved in B and GATA');
        const b = await geomOf(ds, 'b');
        const moved = b.coordinates[0].find(([x, y]) => Math.abs(y - 59.27) < 1e-5 && x > 15.21 + 1e-6);
        const ol = pv.view.handle.ol;
        assert.ok(Math.abs(ol.sphere.getDistance([15.21, 59.27], moved) - 1) < 0.05, 'a metre east');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
        // B and GATA chosen: one provision for both.
        await waitFor(() => pv.view.handle && pv.view.handle.el.isConnected && byId('g'), 10000, 'the plan drawn again');
        pv.view.pick([byId('b'), byId('g')]);
        const card = await waitFor(() => right.querySelector('[data-plan-same-provision="2"]'), 5000, 'Samma bestämmelse på 2 objekt');
        const choice = /** @type {any} */ (card.querySelector('[data-plan-same-provision-choice]'));
        const pickValue = choice.options.map((x) => x.value).find((v) => v && v !== byId('b').katalogreferens);
        choice.value = pickValue;
        choice.dispatchEvent(new Event('change'));
        /** @type {any} */ (card.querySelector('[data-plan-same-provision-save]')).click();
        const refs = async () => { const hd = await datasets.ensureOpen(ds.id); const r = await hd.engine.exec("select katalogreferens from data where objektid in ('b', 'g')"); return r[0].values.map((v) => v[0]); };
        await waitFor(async () => (await refs()).every((v) => v === String(pickValue).toLowerCase()), 10000, 'both given it');
        assert.equal(recipes.undoLabel(ds.id), t('op.plan_changeset'), 'one step for both');
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: Mät with nothing chosen counts the areas per use and, on their own, per property provision (PLAN 29 c)', async (assert) => {
    const ds = await detailed('OL ytor per bestämmelse', [
      { objektid: 'e2', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m².', anvandningsform: 'Kvartersmark', geometri: sq(15.212, 59.272, 0.004) },
      { objektid: 'p', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad.', anvandningsform: 'Kvartersmark', geometri: sq(15.2, 59.27, 0.001) }]);
    const measure = D.require('data/measure');
    const tx = measure.texts(D.require('ui/i18n').formatNumber);
    await withShell(async (shell) => {
      const pv = await planView(shell, ds);
      try {
        const { right } = pv.where;
        pv.view.renderInspector();
        const btn = /** @type {any} */ (await waitFor(() => right.querySelector('[data-measure-uses-count] button') || right.querySelector('[data-measure-uses-count]'), 5000, 'Ytor per användning'));
        btn.click();
        const props = await waitFor(() => right.querySelector('[data-measure-objects="props"]'), 5000, 'the areas per provision');
        const uses = right.querySelector('[data-measure-objects="uses"]');
        assert.ok(uses && /GATA/.test(uses.textContent) && !/e1/.test(uses.textContent), 'the uses alone under the uses: ' + (uses && uses.textContent));
        const ring = (x, y, d) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
        const one = (x) => measure.measure({ kind: 'area', coords: [ring(x, 59.272, 0.004)], planCrs: 3006 }).area;
        const both = one(15.202) + one(15.212);
        assert.ok(props.textContent.includes('e1 Största byggnadsarea är 200 m². (2)') && props.textContent.includes(tx.area(both)), `e1 twice, ${tx.area(both)}: ` + props.textContent);
        assert.ok(props.textContent.includes('Marken får inte förses med byggnad.'), 'a provision without designation by its wording');
        assert.ok(props.querySelector('[data-measure-objects-method]') && !uses.querySelector('[data-measure-objects-method]'), 'how it was measured, once, last');
        // Every group as a table with its share of the plan area (P-418).
        const before = new Set((await datasets.list()).map((d) => d.id));
        /** @type {any} */ (right.querySelector('[data-measure-uses-table] button') || right.querySelector('[data-measure-uses-table]')).click();
        const table = await waitFor(async () => (await datasets.list()).find((d) => !before.has(d.id)), 8000, 'the table');
        made.push(table.id);
        assert.deepEqual((await datasets.columns(table.id)).map((c) => c.name), ['slag', 'namn', 'antal', 'area_m2', 'andel_procent']);
        // Within 1 m² of 20 ha: the corners are read back from the map's grid, a fraction of a millimetre off.
        const e1 = (await datasets.allRows(table.id)).find((r) => String(r[1]).startsWith('e1'));
        assert.ok(e1 && Number(e1[2]) === 2 && Math.abs(Number(e1[3]) - both) < 1, 'e1 in the table: ' + JSON.stringify(e1));
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('ol plan: cleanup', async (assert) => {
    if (datasets.flushSaves) await datasets.flushSaves();
    for (const id of made) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  });
})();
