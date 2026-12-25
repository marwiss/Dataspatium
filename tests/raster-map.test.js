// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the kind raster on maps and in the modes (decision B-64): the preview above the background and under
 * the features, at its place, with its attribution escaped and its opacity live; the fit, no raster in a grid of its own or below
 * BIM och GIS, and saved map views that keep the layer; Bearbeta's own map with the facts and the opacity, a hit in Söka that opens
 * its file, Visualisera's raster layers and suggestion, Hantera's picture and facts, Kontrollera's table, Mobil's pictures with the
 * attribution, and Inhämta's facts, picture and warning before an import without a column step.
 * Nothing here touches the net: the rasters come from tests/fixtures/geotiff, the consent asker is a stub, the background maps are
 * stub grid layers, and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const charts = D.require('viz/charts');
  const leaflet = D.require('viz/leaflet');
  const olMap = D.require('viz/ol-map');
  const olh = D.require('tests/ol-helpers');
  const consent = D.require('platform/consent');
  const tier = D.require('platform/tier');
  const kinds = D.require('data/kinds');
  const fixture = D.require('tests/fixtures/geotiff');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** A tab for the view or the table in Bearbeta's head (F506 a), by its text. */
  const viewTab = (text) => /** @type {HTMLElement} */ (Array.from(document.querySelectorAll('[data-view-tabs] [role="tab"]')).find((b) => b.textContent.trim() === text));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
  function host(width = 800, height = 500) {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute; left:-10000px; top:0; width:${width}px; height:${height}px;`;
    document.body.appendChild(el);
    return el;
  }
  /** A raster dataset from the fixture, removed at the end of the suite. */
  async function raster(options) {
    const meta = await fixture.rasterDataset(options);
    created.push(meta.id);
    return meta;
  }
  const LICENSE = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
  /**
   * Run with the consent for background maps not yet given and a recording asker (the test page grants everything, so its
   * switch is lifted for the duration); everything is put back afterwards.
   */
  async function withConsent(answer, fn) {
    const key = 'dataspatium.consent';
    const before = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('basemaps');
    await consent.set('basemaps', null);
    const asked = [];
    consent.setAsker(async (purpose, info) => { asked.push(Object.assign({ purpose }, info, { openView: undefined })); return answer; }); // the map's element cannot be written as JSON
    try { return await fn(asked); } finally {
      consent.setAsker(null);
      await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null);
      if (before !== null) localStorage.setItem(key, before);
    }
  }
  /** Run with fetch spied: every call is noted and refused, so that a test can say that nothing was fetched. */
  async function noFetch(fn) {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = /** @type {any} */ ((input) => { calls.push(String(input && input.url ? input.url : input)); return Promise.reject(new Error('nothing may be fetched here: ' + input)); });
    try { return await fn(calls); } finally { globalThis.fetch = real; }
  }
  /** The app in a hidden root, as the other mode tests start it. */
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }
  const buttonIn = (el, text) => Array.from(el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === text);

  test('raster map: the preview lies above the background and under the features, at its place, with its attribution escaped and its opacity live, and nothing is fetched', async (assert) => {
    const ol = await D.require('viz/ol').ensure();
    const bounds = [[59.335, 18.05], [59.325, 18.07]];
    const meta = await raster({ name: 'Rasterkarta', files: [{ name: 'ruta.tif', bounds, width: 300, height: 200, color: '#3a6ea5' }], attribution: '<img src=x onerror="globalThis.__dmRasterXss=1"> Flygbild', license: LICENSE });
    const chart = { kind: 'map', name: 'Rasterkarta', map: leaflet.defaultMap(await datasets.columns(meta.id), meta) };
    assert.deepEqual(chart.map.layers.map((l) => l.kind), ['raster', 'dataset'], 'the pictures, and the outlines of the files above them');
    const outline = chart.map.layers[1];
    assert.ok(outline.geometry === 'geometri' && outline.label === 'fil' && outline.style.fillOpacity === 0 && outline.style.weight === 1, 'the outlines unfilled and named by file: ' + JSON.stringify(outline));
    const el = host();
    try {
      await withConsent({ allow: true, remember: false }, (asked) => noFetch(async (calls) => {
        // Without a background map nothing is asked or fetched: the pictures are in the dataset's own file.
        const hd = await olMap.create(el, chart, { tileFactory: () => { throw new Error('no tiles without a background map'); } });
        assert.equal(asked.length, 0, 'no consent asked for the raster');
        assert.equal(hd.info.rasters, 1, 'one picture drawn');
        const image = hd.rasters[0].images[0];
        assert.ok(image.getClassName() === 'dm-ol-raster' && image.getSource().getUrl().startsWith('blob:') && image.get('alt') === 'ruta.tif', 'the preview from the dataset\'s own file');
        const a = ol.proj.fromLonLat([bounds[0][1], bounds[0][0]], hd.proj); const b = ol.proj.fromLonLat([bounds[1][1], bounds[1][0]], hd.proj);
        const want = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        const got = image.getSource().getImageExtent();
        assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 0.01), 'at the place its preview names: ' + got.map((v) => v.toFixed(1)).join(', '));
        assert.ok(hd.info.rows === 1 && hd.groups[0].count === 1, 'the outline of the file is a feature over it');
        hd.finalize();
        // Over a background map (a stub layer at z-index 0) the picture lies above it, under the features.
        chart.map.basemap = 'osm';
        const hd2 = await olMap.create(el, chart, { tileFactory: () => ({}) });
        assert.ok(asked.length === 1 && asked[0].purpose === 'basemaps' && asked[0].host === 'tile.openstreetmap.org', 'asked for the background map only: ' + JSON.stringify(asked));
        const picture = hd2.rasters[0].images[0];
        assert.ok(hd2.basemap && picture.getZIndex() >= 2 && picture.getZIndex() > hd2.basemap.getZIndex(), `the raster above the background (${picture.getZIndex()} over ${hd2.basemap && hd2.basemap.getZIndex()})`);
        assert.ok(hd2.groups.every((g) => g.group.getZIndex() > picture.getZIndex()), 'the features above the raster');
        // The attribution is the file's text as text, with the licence linked.
        hd2.map.renderSync();
        const credit = /** @type {HTMLElement} */ (await waitFor(() => { const c = el.querySelector('.ol-attribution ul'); return c && c.textContent.includes('Flygbild') ? c : null; }, 3000, 'the attribution'));
        assert.ok(credit.textContent.includes('<img src=x onerror="globalThis.__dmRasterXss=1"> Flygbild'), 'the text shown as text: ' + credit.textContent);
        assert.ok(!credit.querySelector('img') && !(/** @type {any} */ (globalThis)).__dmRasterXss, 'no element made from it');
        const link = credit.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]');
        assert.ok(link && link.textContent === 'CC BY 4.0', 'the licence linked');
        // The opacity changes at once, without drawing the map again.
        assert.equal(hd2.setRasterOpacity(chart.map.layers[0].id, 0.35), 1, 'one picture changed');
        assert.equal(picture.getOpacity(), 0.35);
        assert.equal(hd2.setRasterOpacity('another', 0.2), 0, 'another layer\'s pictures are not touched');
        hd2.finalize();
        // The definition's opacity is the one drawn.
        chart.map.basemap = 'none'; chart.map.layers[0].style.opacity = 0.6;
        const hd3 = await olMap.create(el, chart, { tileFactory: () => { throw new Error('no tiles'); } });
        assert.equal(hd3.rasters[0].images[0].getOpacity(), 0.6, 'drawn with its own opacity');
        hd3.finalize();
        assert.deepEqual(calls, [], 'nothing fetched');
      }));
      // A licence whose address is not https is named, not linked; everything is escaped.
      assert.equal(leaflet.rasterAttribution({ attribution: 'A & <b>B</b>', license: { name: 'Egen "licens"', url: 'javascript:alert(1)' } }), 'A &amp; &lt;b&gt;B&lt;/b&gt; (Egen &quot;licens&quot;)');
      assert.equal(leaflet.rasterAttribution({ attribution: null, license: LICENSE }), '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>');
    } finally { el.remove(); }
    return 'ok';
  }, 40000);

  test('raster map: the map fits a raster without features, draws it in a grid of its own and none below BIM och GIS, and a saved map view keeps the raster layer by name', async (assert) => {
    const ol = await D.require('viz/ol').ensure();
    const bounds = [[63.835, 20.25], [63.825, 20.27]];
    // A name of its own, so that the saved map view can only find this raster by it.
    const meta = await raster({ name: 'Rasterpassning ' + Date.now().toString(36), files: [{ name: 'umea.tif', bounds }], attribution: 'Prov' });
    const chart = charts.create('map', meta, 'Rasterpassning');
    chart.map = leaflet.defaultMap([], null);
    chart.map.layers.push(leaflet.rasterLayer(meta));
    const el = host();
    let saved = null;
    const noTiles = { tileFactory: () => { throw new Error('no tiles'); } };
    const pictures = (hd) => hd.map.getLayers().getArray().filter((l) => l.getClassName && l.getClassName() === 'dm-ol-raster');
    try {
      await noFetch(async (calls) => {
        const hd = await olMap.create(el, chart, noTiles);
        assert.ok(hd.info.rows === 0 && hd.info.rasters === 1, 'no features, one picture');
        const box = ol.proj.transformExtent([bounds[0][1], bounds[1][0], bounds[1][1], bounds[0][0]], 'EPSG:4326', hd.proj);
        assert.ok(olh.inView(hd.map, box) && hd.view().zoom >= 12, `fitted to the raster: zoom ${hd.view().zoom}`);
        hd.finalize();
        // A map in a grid of its own (a plan's) draws the picture warped to the grid, at its place (P-546).
        const inGrid = await olMap.create(el, Object.assign({}, chart, { map: Object.assign({}, chart.map, { crs: 3006 }) }), noTiles);
        assert.ok(inGrid.info.rasters === 1 && pictures(inGrid).length === 1, 'drawn in SWEREF 99 TM\'s grid');
        const where = pictures(inGrid)[0].get('dmExtent');
        const corner = ol.proj.fromLonLat([bounds[0][1], bounds[0][0]], inGrid.proj);
        assert.ok(where[0] <= corner[0] + 1 && where[3] >= corner[1] - 1 && olh.inView(inGrid.map, where), 'its extent in the grid: ' + where.map(Math.round).join(', '));
        const painted = await waitFor(() => {
          inGrid.map.renderSync();
          const canvas = /** @type {HTMLCanvasElement} */ (el.querySelector('.dm-ol-raster canvas') || el.querySelector('canvas.dm-ol-raster'));
          if (!canvas || !canvas.width) return null;
          const at = canvas.getContext('2d').getImageData(Math.round(canvas.width / 2), Math.round(canvas.height / 2), 1, 1).data;
          return at[3] > 200 ? at : null;
        }, 8000, 'the picture painted in the middle of the map');
        assert.ok(painted[3] > 200);
        inGrid.finalize();
        // Below BIM och GIS a raster is its table: the map draws none of its pictures.
        await tier.set(1);
        try {
          const low = await olMap.create(el, chart, noTiles);
          assert.ok(!low.info.rasters && !pictures(low).length, 'none in Dokument');
          low.finalize();
        } finally { await tier.set(3); }
        // Exports and published HTML leave the raster out (tonight's scope).
        const svg = await (await leaflet.toBlob(chart, 'svg', { width: 400, height: 300 })).text();
        assert.ok(/<svg/.test(svg) && !/<image/.test(svg), 'an SVG without the picture');
        const html = await leaflet.htmlFor('rm1', chart);
        assert.ok(!html.includes('blob:') && !html.includes('dm-raster-image') && !/imageOverlay/.test(html), 'published HTML without the picture');
        // A saved map view moved to another workspace finds its raster by name, as a table's layer does.
        const moved = JSON.parse(charts.exportJson(chart));
        moved.map.layers[0].datasetId = 'ds_elsewhere';
        saved = await charts.importJson(JSON.stringify(moved));
        const layer = saved.map.layers[0];
        assert.ok(layer.kind === 'raster' && layer.datasetId === meta.id && layer.datasetName === meta.name, 'the raster layer kept and matched: ' + JSON.stringify(layer));
        const again = await olMap.create(el, saved, noTiles);
        assert.equal(again.info.rasters, 1, 'and it draws');
        again.finalize();
        assert.deepEqual(calls, [], 'nothing fetched');
      });
    } finally {
      if (saved) await charts.remove(saved.id).catch(() => {});
      el.remove();
    }
    return 'ok';
  }, 40000);

  test('raster map: Bearbeta opens a raster on its own map with its facts and opacity and no button back to itself, and a hit in Söka opens its file', async (assert) => {
    const north = [[60.02, 17.0], [60.0, 17.04]]; const south = [[59.52, 17.0], [59.5, 17.04]];
    const meta = await raster({ name: 'Rasterbearbeta', files: [{ name: 'norr.tif', bounds: north }, { name: 'soder.tif', bounds: south, color: '#a55b3a' }, { name: 'okand.tif' }], attribution: 'Provbild' });
    return withApp(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the raster in the store');
      shell.activate('bearbeta');
      shell.store.set({ selectedId: meta.id });
      const view = await waitFor(() => root.querySelector('.dm-center .dm-map-view.dm-ol'), 8000, 'the raster\'s own map');
      await waitFor(() => view.getAttribute('data-map-rasters') === '2', 8000, 'the two files with a place');
      const pictures = () => /** @type {any} */ (view)._dmMap.getLayers().getArray().filter((l) => l.getClassName && l.getClassName() === 'dm-ol-raster');
      assert.equal(pictures().length, 2, 'a picture per file with a place');
      const head = /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-head'));
      assert.equal(head.querySelector('dm-badge').textContent, kinds.summary(meta), 'counted in files');
      const labels = Array.from(head.querySelectorAll('dm-button')).map((b) => b.textContent.trim());
      const tabs = Array.from(head.querySelectorAll('[data-view-tabs] [role="tab"]')).map((b) => b.textContent.trim());
      assert.deepEqual(tabs, [t('bearbeta.tab.map'), t('bearbeta.tab.table')], 'the map and the table as tabs');
      // Spara ortofotot stands beside Hämta ortofoto för vyn and shows with it, when Lantmäteriet's orthophoto is the background.
      const load = /** @type {HTMLElement} */ (root.querySelector('.dm-left [data-map-ortho-load]')); const save = /** @type {HTMLElement} */ (root.querySelector('.dm-left ' + '[data-ortho-save]'));
      assert.ok(load && save && load.nextElementSibling === save && load.hidden && save.hidden, 'the save button waits beside the load button');
      assert.ok(!labels.includes(t('bearbeta.view.map')) && !labels.some((l) => l.startsWith('bearbeta.view')), 'no button back to itself: ' + labels.join(' | '));
      const facts = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-right [data-raster-facts]'), 5000, 'the facts'));
      assert.ok(facts.textContent.includes(t('raster.field.crs')) && facts.textContent.includes(t('raster.field.attribution')) && facts.textContent.includes('Provbild'), facts.textContent);
      const unplaced = root.querySelector('.dm-right [data-raster-unplaced]');
      assert.ok(unplaced && unplaced.textContent === t('raster.unplaced', { n: '1' }), 'the file without a place is said: ' + (unplaced && unplaced.textContent));
      const field = /** @type {HTMLInputElement} */ (root.querySelector('.dm-right [data-raster-opacity] input'));
      assert.equal(field.value, '1', 'opaque at first');
      field.value = '0.5';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      assert.ok(pictures().every((l) => l.getOpacity() === 0.5), 'the pictures follow at once');
      // The table is the tab beside the map, and the map the tab back.
      press(viewTab(t('bearbeta.tab.table')));
      await waitFor(() => root.querySelectorAll('.dm-center dm-table .dm-tr').length === 3, 8000, 'the table of three files');
      const back = await waitFor(() => root.querySelector('.dm-center [data-table-frame]') && viewTab(t('bearbeta.tab.map')), 5000, 'the tab back to the map');
      press(back);
      await waitFor(() => root.querySelector('.dm-center .dm-map-view.dm-ol[data-map-rasters="2"]'), 8000, 'the map again');
      // A hit in Söka names the file: Bearbeta opens the raster's map on it.
      shell.activate('soka');
      shell.store.set({ selectedId: meta.id, openRaster: { datasetId: meta.id, name: 'soder.tif' } });
      shell.activate('bearbeta');
      await waitFor(() => !shell.store.get().openRaster, 8000, 'the hit taken');
      const map = await waitFor(() => { const m = /** @type {any} */ (root.querySelector('.dm-center .dm-map-view')); return m && m._dmMap; }, 5000, 'the map');
      await waitFor(() => { const c = /** @type {any} */ (globalThis).ol.proj.toLonLat(map.getView().getCenter()); return c[1] > 59.5 && c[1] < 59.52 && c[0] > 17 && c[0] < 17.04 && map.getView().getZoom() >= 12; }, 6000, 'the map on soder.tif');
      return 'ok';
    });
  }, 90000);

  test('raster map: Visualisera adds a raster layer from the dataset list, its card sets the opacity, and the suggestion is its own map', async (assert) => {
    const panel = D.require('ui/viz/map-panel');
    const suggest = D.require('viz/suggest');
    const meta = await raster({ name: 'Rastervisualisera', files: [{ name: 'vy.tif', bounds: [[57.71, 11.96], [57.7, 11.98]] }], attribution: 'Prov' });
    const mount = document.createElement('div');
    mount.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
    document.body.appendChild(mount);
    const chart = { kind: 'map', name: 'Rasterlager', map: leaflet.defaultMap([], null) };
    const made = panel.create({ chart, columns: [], onChange() {}, log() {}, onInspect() {} });
    mount.appendChild(made.el);
    try {
      const pick = /** @type {any} */ (await waitFor(() => Array.from(mount.querySelectorAll('dm-select')).find((s) => s.getAttribute('label') === t('map.add.dataset') && /** @type {any} */ (s).options.some((o) => o.value === meta.id)), 5000, 'the raster among the datasets'));
      pick.value = meta.id;
      press(mount.querySelector('[data-map-add-dataset]'));
      const card = /** @type {HTMLElement} */ (await waitFor(() => mount.querySelector('[data-map-layer-raster]'), 3000, 'the raster\'s card'));
      assert.ok(chart.map.layers.length === 1 && chart.map.layers[0].kind === 'raster' && chart.map.layers[0].datasetId === meta.id, JSON.stringify(chart.map.layers));
      assert.ok(card.textContent.includes(t('map.layer.raster.note')), 'what the raster is and where it goes');
      // The raster's picture on the live map (OpenLayers, viz/ol-map): an image layer under the features.
      const rasterLayers = () => { const m = /** @type {any} */ (mount.querySelector('.dm-map-preview.dm-ol')); return m && m._dmMap ? m._dmMap.getLayers().getArray().filter((l) => l.getClassName && l.getClassName() === 'dm-ol-raster') : []; };
      const img = (await waitFor(() => rasterLayers()[0], 8000, 'the picture on the live map'));
      const opacity = /** @type {any} */ (Array.from(card.querySelectorAll('dm-input')).find((i) => i.getAttribute('label') === t('map.style.opacity')));
      const field = opacity.querySelector('input');
      assert.equal(field.value, '1', 'opaque at first');
      field.value = '0.4';
      field.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(chart.map.layers[0].style.opacity, 0.4, 'kept in the map view');
      assert.ok(rasterLayers()[0] === img && img.getOpacity() === 0.4, 'the live map follows without being drawn again');
    } finally { made.destroy(); mount.remove(); }
    // The suggestion for a raster is its own map: its pictures and the outlines of its files.
    const list = await suggest.forDataset(await datasets.get(meta.id));
    assert.deepEqual(list.map((s) => s.key), ['viz.suggest.map'], 'one suggestion');
    assert.deepEqual(list[0].chart.map.layers.map((l) => l.kind), ['raster', 'dataset'], 'the pictures and the outlines');
    const svg = await suggest.preview(list[0].chart);
    assert.ok(svg && /<path/.test(svg) && !/<image/.test(svg), 'its picture to choose by is the outlines');
    // A saved map view of the raster that has no layers yet opens in Visualisera with the raster's own layers.
    const record = await charts.save(charts.create('map', meta, 'Rasterkarta i Visualisera'));
    try {
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the raster in the store');
        shell.store.set({ openChartId: record.id });
        shell.activate('visualisera');
        await waitFor(() => root.querySelector('[data-map-layer-raster]'), 8000, 'the raster layer in the map view');
        await waitFor(() => { const m = /** @type {any} */ (root.querySelector('.dm-map-preview.dm-ol')); return m && m._dmMap && m._dmMap.getLayers().getArray().some((l) => l.getClassName && l.getClassName() === 'dm-ol-raster'); }, 8000, 'the picture in the map view');
      });
    } finally { await charts.remove(record.id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('raster map: Hantera shows the picture, the facts and the open button, Kontrollera checks the table, and Mobil shows the pictures with the attribution', async (assert) => {
    const meta = await raster({ name: 'Rasterhantera', files: [{ name: 'a.tif', bounds: [[59.86, 17.6], [59.85, 17.62]] }, { name: 'b.tif', bounds: [[59.86, 17.62], [59.85, 17.64]], color: '#7a5ba5' }], attribution: 'Ortofoto © Prov', license: LICENSE });
    await withApp(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the raster in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('hantera');
      const picture = /** @type {HTMLImageElement} */ (await waitFor(() => root.querySelector('.dm-center .dm-ds-picture img.dm-sketch'), 8000, 'the picture'));
      assert.ok(picture.alt === t('datasets.picture.raster') && picture.src.startsWith('blob:'), 'the first file at a small size');
      await waitFor(() => picture.naturalWidth > 0 && picture.naturalWidth <= 320, 3000, 'the thumbnail decoded');
      const kv = /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-card dm-kv'));
      for (const text of [t('datasets.kind.raster'), t('raster.field.crs'), t('raster.field.files'), 'Ortofoto © Prov (CC BY 4.0)', t('import.source.files', { n: 2, format: t('import.format.raster.short') })]) assert.ok(kv.textContent.includes(text), 'the overview says ' + text + ': ' + kv.textContent);
      const head = /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-head'));
      assert.ok(Array.from(head.querySelectorAll('dm-badge')).map((b) => b.textContent).join(' ').includes(t('raster.files.n', { n: '2' })), 'counted in files');
      // Below BIM och GIS the picture and the facts stay, the map goes, and the notice says where it went.
      await tier.set(1);
      try {
        await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.raster"]'), 8000, 'the notice');
        await waitFor(() => root.querySelector('.dm-center .dm-ds-picture img.dm-sketch'), 8000, 'the picture in Dokument');
        assert.ok(!buttonIn(root.querySelector('.dm-center .dm-view-head'), t('hantera.view.raster')), 'no map in Dokument');
      } finally { await tier.set(3); }
      const open = await waitFor(() => buttonIn(root.querySelector('.dm-center .dm-view-head'), t('hantera.view.raster')), 8000, 'the open button');
      press(open);
      await waitFor(() => shell.store.get().mode === 'bearbeta' && root.querySelector('.dm-center .dm-map-view[data-map-rasters="2"]'), 8000, 'the raster\'s map in Bearbeta');
      // Kontrollera checks the table of files as a table.
      shell.activate('kontrollera');
      const summary = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-summary]'), 8000, 'the check of the table');
      assert.equal(summary.getAttribute('data-kontrollera-rows'), '2', 'two files');
      assert.ok(!root.querySelector('.dm-center [data-kontrollera-none]'), 'not a kind without checks');
    });
    // The phone: the pictures from the bundle's own file, with the attribution and the licence.
    const workspace = D.require('data/workspace');
    const mobile = D.require('mobile/app');
    const views = D.require('mobile/kind-views');
    const bundle = await workspace.bundle({ name: 'Rastermobil', datasetIds: [meta.id], include: { charts: false, dashboards: false, documents: false, notebooks: false, scripts: false } });
    const entries = await D.require('platform/storage/zip').readZip(bundle.blob);
    const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
    const entry = manifest.datasets.find((d) => d.name === meta.name);
    assert.ok(entry && entry.kind === 'raster', 'the bundle says what it is');
    const view = await mobile.openDataset(bundle.blob, entry.file);
    try {
      view.data = await view.rows(0, 50);
      assert.equal(view.kind, 'raster');
      const el = /** @type {HTMLElement} */ (await views.render(view));
      const pictures = /** @type {HTMLImageElement[]} */ (Array.from(el.querySelectorAll('.dm-m-pictures img')));
      assert.ok(pictures.length === 2 && pictures.every((img) => img.src.startsWith('blob:')), 'the two thumbnails');
      assert.deepEqual(pictures.map((img) => img.getAttribute('alt')), ['a.tif', 'b.tif'], 'named by file');
      document.body.appendChild(el);
      try { await waitFor(() => pictures.every((img) => img.naturalWidth > 0), 3000, 'the thumbnails decoded'); } finally { el.remove(); }
      const credit = el.querySelector('[data-m-raster-credit]');
      assert.equal(credit && credit.textContent, 'Ortofoto © Prov (CC BY 4.0)', 'the attribution with the licence');
    } finally { view.close(); }
    return 'ok';
  }, 90000);

  test('raster map: Inhämta keeps the original of a scanned sheet to begin with, and what the person says instead (P-1312)', async (assert) => withApp(async (shell, root) => {
    const c = document.createElement('canvas'); c.width = 2000; c.height = 900; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 2000, 900); g.fillStyle = '#222'; g.fillRect(100, 100, 900, 6);
    const file = new File([/** @type {any} */ (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)))], 'plankarta.jpg', { type: 'image/jpeg' });
    shell.activate('inhamta');
    const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
    zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
    const keep = () => root.querySelector('.dm-center [data-import-originals]');
    await waitFor(() => keep() && keep().checked, 15000, 'on to begin with');
    keep().checked = false; keep().dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 200));
    assert.equal(keep().checked, false, 'off when the person says so');
    return 'ok';
  }), 60000);

  test('raster map: Inhämta shows a GeoTIFF\'s facts and picture, warns about a system it cannot convert, and imports without a column step', async (assert) => {
    // Gauss-Krüger zone 3 (EPSG:31467): read, but with no place on the map, which Inhämta says before the import.
    const file = fixture.file({ width: 48, height: 32, geo: { res: 10, east: 3500000, north: 5800000, epsg: 31467 }, copyright: 'Flygbild © Prov' }, 'gauss-kruger-inhamta.tif');
    const name = 'gauss kruger inhamta';
    return withApp(async (shell, root) => {
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
      const card = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-center [data-import-raster]'), 15000, 'the raster\'s facts'));
      const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center'));
      for (const text of [t('datasets.kind.raster'), t('raster.field.crs'), 'EPSG:31467', t('raster.field.size'), '48 × 32', t('raster.field.bands'), '3 · uint8', t('raster.kept.original'), 'Flygbild © Prov']) {
        assert.ok(card.textContent.includes(text), 'the facts say ' + text + ': ' + card.textContent);
      }
      // The browsers cannot draw a TIFF file: the picture is the one the raster worker made of it.
      const picture = /** @type {HTMLImageElement} */ (await waitFor(() => center.querySelector('.dm-photos.dm-import-photos > img.dm-import-photo[data-import-raster-picture]'), 8000, 'the picture'));
      assert.ok(picture.src.startsWith('data:image/') && picture.alt === file.name, 'a picture of the file, named by it');
      await waitFor(() => picture.naturalWidth > 0, 3000, 'the picture decoded');
      const warning = center.querySelector('[data-import-crs-unknown]');
      assert.ok(warning && warning.textContent === t('import.crs.unknown', { crs: 'EPSG:31467' }), 'the system it cannot convert is said: ' + (warning && warning.textContent));
      const sense = center.querySelector('.dm-sense');
      assert.ok(sense && sense.textContent.includes(t('import.sense.raster', { crs: 'EPSG:31467' })), 'what the file is: ' + (sense && sense.textContent));
      assert.ok(center.textContent.includes(t('import.collection.hint.raster')), 'what each file becomes');
      // No column step: the name and Import.
      assert.ok(!center.querySelector('[data-import-columns]'), 'no column step');
      press(await waitFor(() => buttonIn(center, t('common.import')), 3000, 'the import button'));
      const done = /** @type {HTMLElement} */ (await waitFor(() => center.querySelector('.dm-success'), 15000, 'the result'));
      const made = await waitFor(() => shell.store.get().datasets.find((d) => d.kind === 'raster' && d.name === name), 5000, 'the raster in the workspace');
      created.push(made.id);
      assert.ok(done.textContent.includes(kinds.summary(made)) && buttonIn(done, t('hantera.view.raster')), 'counted in files, with the way on to its map: ' + done.textContent);
      const ds = await datasets.get(made.id);
      assert.ok(ds.raster.files[0].placed === false && ds.raster.files[0].kept === 'original' && ds.raster.attribution === 'Flygbild © Prov', 'kept without a place: ' + JSON.stringify(ds.raster.files[0]));
      return 'ok';
    });
  }, 60000);

  test('raster map: Inhämta passes over a refused first GeoTIFF of a drop, names it before and after the import, and imports the others', async (assert) => {
    // The first file has no place; the second is a tile in SWEREF 99 TM.
    const refused = fixture.file({ width: 16, height: 16 }, 'forst-utan-lage.tif');
    const good = fixture.file({ width: 32, height: 32, geo: { res: 1, east: 674000, north: 6580256, epsg: 3006 } }, 'sedan-bra.tif');
    const words = t('raster.err.nogeo', { name: refused.name });
    const name = 'avvisad forst ' + Date.now().toString(36);
    return withApp(async (shell, root) => {
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [refused, good] }, bubbles: true }));
      const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center'));
      const note = /** @type {HTMLElement} */ (await waitFor(() => center.querySelector('[data-import-refused]'), 15000, 'the refused file named'));
      assert.ok(note.textContent.includes(t('raster.refused')) && note.textContent.includes(words), 'named with what to do: ' + note.textContent);
      assert.ok(center.querySelector('[data-import-raster]') && center.querySelector('[data-import-raster-picture]'), 'the facts and the picture of the file that can be read');
      const sense = center.querySelector('.dm-sense');
      assert.ok(sense && sense.textContent.includes(t('import.sense.raster', { crs: 'SWEREF 99 TM (EPSG:3006)' })), 'what will come in: ' + (sense && sense.textContent));
      const nameIn = /** @type {any} */ (Array.from(center.querySelectorAll('dm-input')).find((i) => i.getAttribute('label') === t('import.name')));
      nameIn.value = name; nameIn.dispatchEvent(new Event('input'));
      press(await waitFor(() => buttonIn(center, t('common.import')), 3000, 'the import button'));
      const done = /** @type {HTMLElement} */ (await waitFor(() => center.querySelector('.dm-success'), 15000, 'the result'));
      const skipped = done.querySelector('[data-import-skipped]');
      assert.ok(skipped && skipped.textContent.includes(t('raster.skipped.done')) && skipped.textContent.includes(words), 'named after the import: ' + (skipped && skipped.textContent));
      const made = await waitFor(() => shell.store.get().datasets.find((d) => d.kind === 'raster' && d.name === name), 5000, 'the raster in the workspace');
      created.push(made.id);
      const ds = await datasets.get(made.id);
      assert.ok(ds.rowCount === 1 && ds.raster.files[0].name === good.name && ds.raster.skipped[0].code === 'nogeo', JSON.stringify(ds.raster.skipped));
      return 'ok';
    });
  }, 60000);

  test('raster map: cleanup', async (assert) => {
    await datasets.flushSaves();
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
    return 'ok';
  }, 60000);
})();
