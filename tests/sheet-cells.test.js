// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of several drawings on one sheet (P-496): the definition's `also` checked, spread and turned (data/model-drawings), where the
 * drawings lie (viz/sheet-cells), the 3D view hidden to the pixel (viz/model-axo), the sheet of tests/fixtures/drawing-house in PDF, SVG,
 * CAD and as IFC, the overview map drawn from the picture kept with it, and the form. Nothing goes to the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const PLAN = { kind: 'plan', storey: 'Plan 1' }; const SOUTH = { kind: 'elevation', side: '-y' }; const A = { kind: 'section', id: 'A', axis: 'y' };

  test('sheet cells P-496: what lies beside a drawing is checked, spread and turned about', (assert) => {
    const m = D.require('data/model-drawings');
    const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
    const d = read({ ...PLAN, paper: 'A2', document: 'A-1', slot: 1, also: [{ ...SOUTH, paper: 'A1', document: 'A-2', also: [A] }, { kind: 'view3d', from: 'up' }, { kind: 'map', scale: 3, picture: { href: 'https://example.org/x.png', at: [1, 2], scale: 10000 } }, { kind: 'schedule', schedule: {} }, { kind: 'what' }, null] });
    assert.deepEqual(d.also.map((x) => x.kind), ['elevation', 'view3d', 'map'], 'a schedule and the unknown are left out');
    assert.ok(!d.also[0].paper && !d.also[0].document && !d.also[0].also, 'one paper, one document and no sheet in a sheet: ' + JSON.stringify(d.also[0]));
    assert.ok(d.also[1].from === 'sw' && d.also[2].scale === m.MAP_SCALE && !d.also[2].picture, 'an address is no picture');
    assert.equal(read({ ...PLAN, also: [{ kind: 'map', scale: 5000, picture: { href: PNG, crs: 'EPSG:3006', at: [1, 2], scale: 5000, about: '© X' } }] }).also[0].picture.href, PNG);
    assert.equal(read({ ...PLAN, also: Array(20).fill(SOUTH) }).also.length, m.MOST_ALSO);
    assert.deepEqual(m.onSheet(d).map((x) => x.kind), ['elevation', 'plan', 'view3d', 'map'], 'in their order');
    assert.deepEqual(m.flat([d, read(A)]).map((x) => x.kind), ['elevation', 'plan', 'section']);
    const turned = m.lead(d, d.also[0]);
    assert.ok(turned.kind === 'elevation' && turned.paper === 'A2' && turned.document === 'A-1' && !turned.slot, JSON.stringify(turned));
    assert.deepEqual(m.onSheet(turned).map((x) => x.kind), ['elevation', 'plan', 'view3d', 'map'], 'the order is kept');
    assert.deepEqual(m.onSheet(m.lead(d, d.also[0], false)).map((x) => x.kind), ['elevation', 'view3d', 'map'], 'without the first');
    assert.ok(d.kind === 'plan' && d.slot === 1, 'the one given is not changed');
    return 'ok';
  });

  test('sheet cells P-496: the drawings share the largest scale that holds them, none over another', async (assert) => {
    const { arrange } = await D.ensure(['kontrollera'], () => D.require('viz/sheet-cells'));
    const o = (w, h, drawing = { kind: 'plan' }) => ({ o: { ext: [0, 0, w, h], drawing } }); const f = { w: 300, h: 270 };
    const inside = (cells) => cells.every((c) => c.x >= -1e-6 && c.y >= -1e-6 && c.x + c.w <= f.w + 1e-6 && c.y + c.h <= f.h + 1e-6);
    const apart = (cells) => cells.every((a, i) => cells.every((b, j) => i >= j || a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6));
    const two = arrange([o(10, 8), o(10, 5, { kind: 'elevation' })], f);
    assert.ok(two.fits && two.cells.every((c) => c.scale === two.cells[0].scale) && inside(two.cells) && apart(two.cells), JSON.stringify(two.cells.map((c) => [c.scale, c.x, c.y, c.w, c.h])));
    const four = arrange([o(10, 8), o(10, 5, { kind: 'elevation' }), { view3d: 'sw' }, { map: {} }], f);
    assert.ok(four.fits && inside(four.cells) && apart(four.cells) && four.cells[0].scale >= two.cells[0].scale, 'more takes room');
    const own = arrange([o(10, 8, { kind: 'plan', scale: 200 }), o(10, 5, { kind: 'elevation' })], f);
    assert.ok(own.cells[0].scale === 200 && own.cells[1].scale <= 100, 'a scale of its own is kept');
    const large = arrange([o(10, 8, { kind: 'plan', scale: 10 })], f);
    assert.ok(!large.fits && large.cells.length === 1, 'one too large is said, not left out');
    return 'ok';
  });

  test('sheet cells P-496: the 3D view shows the near face and hides the one behind', async (assert) => {
    const axo = await D.ensure(['kontrollera'], () => D.require('viz/model-axo'));
    const box = (x0, y0, z0, x1, y1, z1) => {
      const p = []; for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) p.push(x, y, z);
      return { positions: Float32Array.from(p), index: Uint32Array.from([[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].flatMap((q) => [q[0], q[1], q[2], q[0], q[2], q[3]])) };
    };
    // A high wall in the south hides a small box behind it from the south, not from the north.
    const m = { batches: [box(0, 0, 0, 10, 0.5, 8), box(4, 2, 0, 6, 4, 1)], byElement: new Map([[1, [0, 0, 36]], [2, [1, 0, 36]]]) };
    const shot = async (from, ids) => (await axo.raster(m, ids, (x, y, z) => [x, y, z], axo.axesOf(from, 0), 120, 90)).data;
    const differs = async (from) => { const one = await shot(from, [1]); const both = await shot(from, [1, 2]); let n = 0; for (let i = 0; i < one.length; i += 4) if (one[i] !== both[i]) n++; return n; };
    const south = await differs('sw'); const north = await differs('ne');
    assert.ok(north > 4 * Math.max(1, south), `seen from the north, hidden from the south: ${north} and ${south} pixels`);
    assert.equal(await axo.raster(m, [9], (x, y, z) => [x, y, z], axo.axesOf('sw', 0), 40, 30), null, 'nothing to show');
    return 'ok';
  });

  const word = (svg) => svg.replace(/[\s  ]|&#160;|&#8239;|&#x202f;|&#xa0;|&nbsp;/gi, '');
  const h = D.require('ui/base').h;
  async function withHouse(name, fn, options = {}) {
    const datasets = D.require('data/datasets');
    const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(options), { format: 'model' }, null, name);
    try { return await fn(house, await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')), await datasets.get(house.id)); } finally { await datasets.remove(house.id); }
  }

  test('sheet cells P-496: a plan, a facade, a section, a 3D view and a map on one sheet, in PDF, CAD, the list and the steps to IFC', async (assert) => {
    await withHouse('Samlingshuset', async (house, sheets, ds) => {
      const def = { drawings: [{ ...PLAN, paper: 'A2', also: [SOUTH, A, { kind: 'view3d', from: 'ne' }, { kind: 'map', scale: 10000 }] }] };
      const got = await sheets.sheetsOf(ds, def); assert.equal(got.sheets.length, 1);
      const [o] = got.sheets; assert.equal(o.cells.length, 3); assert.ok(o.facts.fits, JSON.stringify(o.facts.cells));
      assert.ok(o.scales.length === 1 && o.facts.cells[3].picture, 'one scale and the picture made: ' + JSON.stringify(o.facts.cells));
      const built = D.require('viz/plan-sheet').build(o); const svg = built.pages[0]; const said = word(svg);
      assert.equal(built.pages.length, 1); assert.ok(said.includes(word(t('drawing.also.map') + '  1:10')) && said.includes(word(t('drawing.also.view3d'))), 'each with its name');
      assert.ok(said.includes('Plan1') && said.includes(`1:${o.scales[0]}`), 'the plan and its scale');
      assert.ok((svg.match(/<image /g) || []).length === 1 && svg.includes('href="data:image/png;base64,'), 'the 3D view, but no map before it is asked for');
      assert.ok(!/href="(?!data:|#)/.test(svg), 'no address on the sheet');
      const { view } = built; const [x, y, w, tall] = view.cell || [];
      assert.ok(view.only && w < 300 && view.frame.x >= x && view.frame.y >= y && view.frame.x + view.frame.w <= x + w + 1e-6 && view.frame.y + view.frame.h <= y + tall + 1e-6, 'clicks are the plan\'s, in its own part of the sheet: ' + JSON.stringify(view));
      assert.ok(Math.abs(view.cx - 5) < 1 && Math.abs(view.cy - 4) < 1 && view.scale === o.scales[0], 'about the middle of the house: ' + JSON.stringify(view));
      await D.require('data/model-drawings').write(house.id, def);
      const pdf = await sheets.pdfOf(house.id); assert.ok(pdf.size > 5000, 'a PDF');
      const cad = await (await sheets.dxfOf(house.id)).text(); assert.ok(/\nEOF\s*$/.test(cad) && cad.includes('Plan 1'), 'in CAD');
      // The pictures are left out of both kinds of DXF, and Exportera says so, but only for a model that has one.
      const paper = await (await sheets.dxfOf(house.id, { units: 'sheet' })).text();
      for (const text of [cad, paper]) assert.ok(!/\nIMAGE\r?\n|IMAGEDEF|data:image/.test(text), 'no picture in the DXF');
      assert.ok(!cad.includes(t('drawing.also.view3d')), 'nor its name without it in natural size');
      const ui = await D.ensure(['export'], () => D.require('ui/share/dxf-choices')); const pause = () => new Promise((r) => setTimeout(r, 50));
      const fields = ui.exportFields(ds, 'model-drawings-dxf');
      for (let i = 0; i < 200 && !fields.el.querySelector('[data-dxf-pictures]'); i++) await pause();
      assert.equal(fields.el.querySelector('[data-dxf-pictures]').textContent, t('export.dxf.pictures'));
      await D.require('data/model-drawings').write(house.id, { drawings: [{ ...PLAN, also: [SOUTH] }] });
      const plain = ui.exportFields(ds, 'model-drawings-dxf'); for (let i = 0; i < 6; i++) await pause();
      assert.ok(!plain.el.querySelector('[data-dxf-pictures]'), 'not said when nothing is left out');
      const list = await sheets.listOf(ds, def); assert.equal(list.rows.length, 1);
      const steps = (await sheets.ifcStepsOf(ds, def)).steps.filter((s) => /_drawing$/.test(s.tool));
      assert.equal(steps.length, 3, 'a step per drawing: ' + steps.map((s) => s.tool).join(', '));
      const one = await sheets.sheetsOf(ds, { drawings: [{ kind: 'plan', storey: 'Plan 1' }, SOUTH] });
      assert.ok(one.sheets.length === 2 && !one.sheets[0].cells, 'a drawing alone is as before');
    });
  }, 240000);

  test('sheet cells P-496: the overview map is drawn from its picture, with the building, and only for its place', async (assert) => {
    await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    const cells = D.require('viz/sheet-cells'); const sheets = D.require('viz/model-sheets'); const planSheet = D.require('viz/plan-sheet');
    const box = { name: 'Plan 1', floor: 0, box: [0, 0, 8, 10], walls: [0, 0, 8, 0, 8, 0, 8, 10], rooms: [], truncated: false };
    const main = /** @type {any} */ (sheets.planSheetOf(box, { facts: { model: 'M', file: 'm.ifc', sha256: 'ab', date: '2026-12-23' }, north: { rotation: 0, from: 'map' }, sections: [], sheet: [1, 1], drawing: PLAN }));
    main.remake = () => main;
    const place = { crs: 'EPSG:3006', at: [500000, 6600000], ring: [[499990, 6599990], [500010, 6599990], [500010, 6600010], [499990, 6600010]] };
    const page = async (map) => planSheet.build(await cells.compose([{ o: main }, { map }], main, () => [])).pages[0];
    const withIt = await page({ scale: 10000, place, picture: { href: PNG, about: '© Kartan' } });
    assert.ok(withIt.includes(PNG) && word(withIt).includes('©Kartan'), 'the picture and whose it is');
    const without = await page({ scale: 10000, place, picture: null });
    assert.ok(!without.includes('<image') && word(without).includes(word(t('drawing.also.map.missing'))), 'said when it has not been fetched');
    assert.ok(word(await page({ scale: 10000, place: null, picture: null })).includes(word(t('drawing.also.map.noplace'))), 'said when the model has no place');
    return 'ok';
  });

  test('sheet cells P-496: the overview map is fetched only when asked for, after the consent for background maps, and kept as an embedded picture of limited size', async (assert) => {
    const consent = D.require('platform/consent'); const key = 'dataspatium.consent';
    await withHouse('Karthuset', async (house, sheets, ds) => {
      const maps = D.require('viz/overview-map'); const store = D.require('data/model-drawings');
      const before = localStorage.getItem(key); localStorage.removeItem(key); const prior = await D.require('tests/harness').consentKept('basemaps'); await consent.set('basemaps', null);
      const asked = []; const told = []; let answer = { allow: false };
      consent.setAsker(async (purpose, info) => { asked.push([purpose, info.host]); return answer; });
      // The map's own layer is only told of; in its place the west half of the picture is black.
      const stubs = { tileFactory: (url) => { told.push(url); return {}; }, groundLayers: async (ol) => {
        const [x, y] = ol.proj.fromLonLat([15, 0]); const at = ol.proj.fromLonLat([15, 59.5]);
        const west = ol.geom.Polygon.fromExtent([x - 20000, at[1] - 90000, x, at[1] + 90000]); const east = ol.geom.Polygon.fromExtent([x, at[1] - 90000, x + 20000, at[1] + 90000]);
        const part = (g, color) => { const f = new ol.Feature({ geometry: g }); f.setStyle(new ol.style.Style({ fill: new ol.style.Fill({ color }) })); return f; };
        return [new ol.layer.Vector({ className: 'dm-ol-other', source: new ol.source.Vector({ features: [part(west, '#000000'), part(east, '#ffffff')] }) })];
      } };
      try {
        const def = { drawings: [{ ...PLAN, also: [{ kind: 'map', scale: 10000 }] }] };
        await sheets.sheetsOf(ds, def); await sheets.listOf(ds, def);
        assert.ok(!asked.length && !told.length, 'a sheet with a map asks and fetches nothing: ' + JSON.stringify(asked));
        assert.ok(await maps.make(ds, 10000, { tileFactory: stubs.tileFactory }) === null && asked.length === 1 && asked[0][0] === 'basemaps' && !told.length, 'refused: no map and nothing fetched ' + JSON.stringify([asked, told]));
        answer = { allow: true };
        const got = await maps.make(ds, 10000, stubs);
        assert.ok(got && asked.length === 2 && told.length === 1 && /openstreetmap/.test(told[0]), 'allowed: the street map once ' + JSON.stringify([asked, told]));
        assert.ok(got.crs === 'EPSG:3006' && got.scale === 10000 && Math.abs(got.at[0] - 500005) < 2 && /^data:image\/png;base64,/.test(got.href), JSON.stringify([got.crs, got.at, got.scale]));
        const img = new Image(); img.src = got.href; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const grey = (x) => g.getImageData(Math.round(x * c.width), Math.round(c.height / 2), 1, 1).data[0];
        assert.ok(grey(0.25) < 200 && grey(0.75) > 245, `its middle is the building's, west to the left: ${grey(0.25)} and ${grey(0.75)}`);
        def.drawings[0].also[0].picture = got; await store.write(house.id, def);
        const kept = (await store.read(house.id)).drawings[0].also[0]; assert.equal(kept.picture.href, got.href, 'kept with the model');
        const [o] = (await sheets.sheetsOf(ds, { drawings: (await store.read(house.id)).drawings })).sheets;
        assert.ok(D.require('viz/plan-sheet').build(o).pages[0].includes(got.href) && asked.length === 2 && told.length === 1, 'drawn from what is kept, without a new request');
        for (const href of ['https://example.org/map.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,' + 'A'.repeat(1600000)])
          assert.ok(!store.normalise({ drawings: [{ ...PLAN, also: [{ kind: 'map', scale: 10000, picture: { ...got, href } }] }] }, ['Plan 1']).drawings[0].also[0].picture, 'only an embedded PNG of limited size: ' + href.slice(0, 40));
      } finally { consent.setAsker(null); await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null); if (before !== null) localStorage.setItem(key, before); }
    }, { map: [500000, 6600000] });
  }, 240000);

  test('sheet cells P-496: the form moves a drawing to the sheet and back, adds a 3D view and says why a map cannot be fetched', async (assert) => {
    const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
    await withHouse('Bladhuset', async (house) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      await store.write(house.id, { drawings: [PLAN, SOUTH, A] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', zIndex: '9999' } }); const form = formMod.create(house.id, { index: 0 }, {});
      host.append(form.preview, form.side); document.body.append(host);
      try {
        const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const about = find('about');
        const heard = []; new MutationObserver(() => heard.push(about.textContent)).observe(about, { childList: true, characterData: true, subtree: true });
        const read = async () => (await store.read(house.id)).drawings; const kinds = async () => JSON.stringify((await read()).map((d) => store.onSheet(d).map((x) => x.kind)));
        await waitFor(() => find('also-add') && about.textContent.includes('1:'), 'the form');
        const add = find('also-add'); add.value = '1'; add.dispatchEvent(new Event('change'));
        await waitFor(async () => (await kinds()) === '[["plan","elevation"],["section"]]', 'the facade moved');
        find('also-view3d').click(); await waitFor(async () => (await kinds()) === '[["plan","elevation","view3d"],["section"]]', 'the 3D view');
        await waitFor(() => about.textContent.includes('1:') && about.textContent.includes('A3'), 'the sheet drawn');
        // Unfolded as for a person: nothing in a folded section takes the focus. The form remembers it once the fold has told of it.
        const part = () => find('section="also"'); if (!part().open) { const told = new Promise((r) => part().addEventListener('toggle', r, { once: true })); part().open = true; await told; }
        const mapButton = () => find('also-map').querySelector('button'); mapButton().focus(); mapButton().click(); const fetchIt = await waitFor(() => find('also-fetch'), 'the map\'s row');
        assert.ok(mapButton().disabled && find('also-scale').contains(document.activeElement), 'one map is enough: the focus goes to its scale (P-1327)');
        fetchIt.click(); await waitFor(() => heard.includes(t('drawing.also.map.noplace')), 'the reason, with nothing fetched');
        const kind = find('kind'); kind.value = 'schedule'; kind.dispatchEvent(new Event('change'));
        assert.equal(about.textContent, t('drawing.also.schedule'));
        find('also-remove').click(); await waitFor(async () => (await kinds()) === '[["plan","view3d","map"],["elevation"],["section"]]', 'the facade on its own sheet again');
      } finally { form.dispose(); host.remove(); }
    });
  }, 300000);
})();
