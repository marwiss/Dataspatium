// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Placera på kartan (phase 3 c, data/georef and ui/bearbeta/place-map): the inpassning by least squares, the meridian
 * convergence, the checks of a model's georeference, and the panel giving one step set_site from the origin, the rotation or the
 * bearing, a click on the map and a fit, with no tile fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, e = 1e-6) => Math.abs(Number(a) - Number(b)) < e;
  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 20)); } };

  const HEAD = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('plats.ifc','2026-12-04T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;',
    '#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', "#3=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,(#5,#7),#2);",
    '#4=IFCAXIS2PLACEMENT3D(#20,$,$);', '#20=IFCCARTESIANPOINT((0.,0.,0.));',
    "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);", "#7=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,1.E-05,#4,$);"];
  const END = ['ENDSEC;', 'END-ISO-10303-21;'];
  /** A model in SWEREF 99 TM turned 30°, its conversion in one of its two contexts and with a grid factor for Scale. */
  const MAPPED = HEAD.concat(["#8=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", '#9=IFCMAPCONVERSION(#5,#8,154000.,6580822.,12.5,0.866025403784439,0.5,0.9996);'], END).join('\n');
  /** A model with its site's latitude and longitude alone (Lund). */
  const SITE = HEAD.concat(["#10=IFCSITE('1YvctVUKr0kugbFTf53O9L',$,'Tomten',$,$,$,$,$,.ELEMENT.,(55,42,0,0),(13,11,0,0),12.,$,$);"], END).join('\n');

  test('georef: the inpassning finds the rotation and the origin by least squares, with each residual and the scale of a free fit', (assert) => {
    const georef = D.require('data/georef');
    const place = { eastings: 154000, northings: 6580822, rotation: 30 };
    const model = [[0, 0], [12, 0], [12, 8], [0, 8]];
    const pairs = model.map(([x, y]) => { const [e, n] = georef.toMap(place, x, y); return { x, y, e, n }; });
    const f = georef.fit(pairs);
    assert.ok(near(f.rotation, 30) && near(f.eastings, 154000, 1e-6) && near(f.northings, 6580822, 1e-6), 'the place back: ' + JSON.stringify(f));
    assert.ok(near(f.scale, 1) && f.rms < 1e-6 && f.residuals.length === 4, 'no residuals, the scale 1');
    const back = georef.fromMap(place, pairs[2].e, pairs[2].n);
    assert.ok(near(back[0], 12) && near(back[1], 8), 'a map point back in the model');
    pairs[2].e += 0.04;
    const g = georef.fit(pairs);
    assert.ok(g.residuals.some((d) => d > 0.01) && g.rms > 0.005 && g.rms < 0.04, 'a point measured 4 cm off shows: ' + JSON.stringify(g.residuals));
    assert.equal(georef.fit([pairs[0]]), null, 'one pair is too few');
    assert.equal(georef.fit([{ x: 1, y: 1, e: 0, n: 0 }, { x: 1, y: 1, e: 5, n: 5 }]), null, 'model points that coincide');
    assert.ok(near(georef.bearingOf(30), 330) && near(georef.rotationOf(330), 30) && near(georef.bearingOf(-90), 90), 'the rotation as the bearing of project north');
    return 'ok';
  });

  test('georef: the meridian convergence is 0 on the central meridian and grows east of it about as (λ − λ0)·sin φ', (assert) => {
    const georef = D.require('data/georef');
    const geo = D.require('data/geo');
    assert.ok(Math.abs(georef.convergence('EPSG:3006', 500000, 6580000)) < 1e-6, 'on 15° east');
    const [e, n] = geo.fromWgs84(18.07, 59.33, 3006);
    const gamma = georef.convergence('EPSG:3006', e, n);
    const approx = (18.07 - 15) * Math.sin(59.33 * Math.PI / 180);
    assert.ok(gamma > 0 && Math.abs(gamma - approx) < 0.02, `Stockholm in SWEREF 99 TM: ${gamma} ≈ ${approx}`);
    const [e2, n2] = geo.fromWgs84(18.07, 59.33, 3011);
    assert.ok(Math.abs(georef.convergence('EPSG:3011', e2, n2)) < 0.1, 'small in the local zone 18 00');
    assert.equal(georef.convergence('EPSG:99999', 1, 1), null, 'a system the app cannot convert');
    return 'ok';
  });

  test('georef: the checks read the level, a conversion in one of two contexts, a grid factor as Scale and a building far from its origin', (assert) => {
    const georef = D.require('data/georef');
    const a = georef.checks(MAPPED, { bounds: { min: [2000, 10, 0], max: [2012, 18, 6] } });
    assert.equal(a.level, 50);
    assert.ok(a.place.crs === 'EPSG:3006' && near(a.place.rotation, 30) && a.place.eastings === 154000 && a.place.height === 12.5, 'the place: ' + JSON.stringify(a.place));
    assert.deepEqual(a.findings.map((f) => f.code), ['map', 'contexts', 'scale.grid', 'far']);
    assert.deepEqual([a.findings[1].n, a.findings[1].contexts], [1, 2], 'one conversion for two contexts');
    assert.ok(a.findings[3].distance > 2000, 'the distance');
    const b = georef.checks(SITE, { bounds: { min: [0, 0, 0], max: [12, 8, 6] } });
    assert.equal(b.level, 20);
    assert.deepEqual(b.findings.map((f) => f.code), ['site']);
    assert.ok(near(b.findings[0].lat, 55.7) && near(b.findings[0].lon, 13 + 11 / 60), 'the latitude and longitude');
    assert.deepEqual(georef.checks(HEAD.concat(END).join('\n')).findings.map((f) => f.code), ['none']);
    const mm = MAPPED.replace('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)', 'IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)').replace(',0.9996);', ',0.001);');
    assert.ok(!georef.checks(mm).findings.some((f) => /^scale/.test(f.code)), 'a Scale of 0.001 in a file in millimetres is the unit');
    return 'ok';
  });

  test('Placera på kartan: the origin from the site, a click, the rotation or the bearing, and a fit give one step set_site in Ändringar (phase 3 c)', async (assert) => {
    const t = D.require('ui/i18n').t;
    const georef = D.require('data/georef');
    const geo = D.require('data/geo');
    const added = [];
    let closed = -1;
    const panel = D.require('ui/bearbeta/place-map').create({ datasetId: 'x', text: async () => SITE, bounds: () => ({ min: [0, 0, 0], max: [12, 8, 6] }),
      add: (name, args) => { added.push([name, args]); return { ok: true }; }, onDone: (n) => { closed = n; }, tileFactory: () => { throw new Error('no tiles'); } });
    const mount = document.createElement('div'); mount.style.width = '600px'; document.body.appendChild(mount);
    mount.appendChild(panel.el);
    try {
      await waitFor(() => !panel.state.loading, 5000, 'the panel');
      assert.equal(panel.el.querySelector('[data-place-map-level]').getAttribute('data-place-map-level'), '20', 'LoGeoRef 20');
      assert.ok(panel.el.querySelector('[data-place-map-check="site"]'), 'the check of the site alone');
      const [e0, n0] = geo.fromWgs84(13 + 11 / 60, 55.7, 3006);
      assert.ok(near(Number(panel.state.values.eastings), e0, 0.01) && near(Number(panel.state.values.northings), n0, 0.01), 'the origin from the site\'s latitude and longitude');
      // The map stands before the numbers it fills in, and a number is written as the language writes it.
      const field = /** @type {any} */ (panel.el.querySelector('[data-place-map-field="eastings"]'));
      assert.ok(panel.el.querySelector('[data-place-map-view]').compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING, 'the map before the fields');
      const sign = D.require('ui/i18n').formatNumber(1.5).charAt(1);
      assert.equal(String(field.value), panel.state.values.eastings.replace('.', sign), 'the decimal sign'); assert.ok(panel.state.values.eastings.includes('.'), 'the example has decimals');
      const crs = /** @type {any} */ (panel.el.querySelector('[data-place-map-crs]'));
      assert.ok(crs.options.some((o) => o.value === '3011') && !crs.options.some((o) => o.value === '3857'), 'the SWEREF 99 zones and no Web Mercator');
      // Coordinates that are not where the system is used are said to be so.
      const stray = () => { const el = panel.el.querySelector('[data-place-map-stray]'); return el ? el.getAttribute('data-place-map-stray') : ''; };
      assert.equal(stray(), '', 'the place is in the system\'s area');
      panel.setOrigin(n0, e0); assert.equal(stray(), 'swapped', 'east and north the wrong way round');
      const [e13, n13] = geo.fromWgs84(13 + 11 / 60, 55.7, 3008);
      panel.setOrigin(e13, n13); assert.equal(stray(), 'other', 'coordinates of a zone, read as SWEREF 99 TM');
      panel.setOrigin(5, 5); assert.equal(stray(), 'outside');
      // The map in OpenLayers, with no tile fetched, and a click sets the origin.
      await waitFor(() => panel.el.querySelector('[data-place-map-view] .ol-viewport'), 8000, 'the map');
      panel.setOrigin(e0 + 10, n0 - 5);
      assert.ok(near(Number(panel.state.values.eastings), e0 + 10, 0.001), 'the origin moved');
      // Anpassa till alla lager goes back to the model's place, not to the whole country.
      const scale = () => { const el = panel.el.querySelector('.ol-scale-line-inner'); return el ? el.textContent : ''; };
      const near1 = await waitFor(() => (/\d m$/.test(scale()) ? scale() : null), 8000, 'the scale at the place');
      panel.el.querySelector('.ol-zoom-out').click(); await waitFor(() => scale() !== near1, 5000, 'zoomed out');
      panel.el.querySelector('.dm-ol-fit').click(); await waitFor(() => scale() === near1, 5000, 'back at the place: ' + near1);
      panel.state.values.rotation = '30';
      panel.state.values.height = '12,5';
      assert.equal(await panel.apply(), 1, 'one step');
      const [name, args] = added[0];
      assert.equal(name, 'set_site');
      assert.ok(args.crs === 'EPSG:3006' && near(args.eastings, e0 + 10, 0.001) && near(args.northings, n0 - 5, 0.001) && args.rotation === 30 && args.elevation === 12.5, JSON.stringify(args));
      const ll = georef.lonLatOf('EPSG:3006', args.eastings, args.northings);
      assert.ok(near(args.latitude, ll[1], 1e-7) && near(args.longitude, ll[0], 1e-7), 'the site\'s latitude and longitude at the origin');
      assert.equal(closed, 1, 'closed when the step is in');
      // The bearing of project north sets the rotation; a fit gives the origin and the rotation.
      const p2 = D.require('ui/bearbeta/place-map').create({ datasetId: 'x', text: async () => MAPPED, bounds: () => null, add: (n, a) => { added.push([n, a]); return { ok: true }; }, onDone: () => {}, tileFactory: () => { throw new Error('no tiles'); }, datasets: () => [] });
      mount.appendChild(p2.el);
      await waitFor(() => !p2.state.loading, 5000, 'the second panel');
      // The place's basis at the origin: no plan in the workspace is unknown, never no plan (PLAN 25 step 8 P1 a).
      const basis = await waitFor(() => p2.el.querySelector('[data-plan-basis-is]'), 5000, 'the basis');
      assert.ok(basis.getAttribute('data-plan-basis-is') === 'okand' && p2.el.querySelector('[data-plan-basis-confirm]') && p2.el.querySelector('[data-plan-basis]').textContent.includes('154'), 'unknown, with the confirmation offered: ' + p2.el.querySelector('[data-plan-basis]').textContent);
      assert.ok(!panel.el.querySelector('[data-plan-basis]'), 'none without the workspace datasets');
      assert.ok(p2.state.crs === '3006' && p2.state.values.eastings === '154000' && near(Number(p2.state.values.rotation), 30), 'the place the model has');
      assert.ok(p2.el.querySelector('[data-place-map-check="scale.grid"]') && p2.el.querySelector('[data-place-map-north]').textContent.includes('330'), 'the grid factor, and project north 330° from grid north');
      const bearing = /** @type {any} */ (p2.el.querySelector('[data-place-map-field="bearing"]'));
      bearing.value = '90'; bearing.dispatchEvent(new Event('change'));
      assert.ok(near(Number(p2.state.values.rotation), -90), 'a bearing of 90° is a rotation of -90°');
      const place = { eastings: 154100, northings: 6580900, rotation: 12 };
      p2.state.pairs = [[0, 0], [12, 0], [12, 8]].map(([x, y]) => { const [e, n] = georef.toMap(place, x, y); return { x: String(x), y: String(y), e: String(e), n: String(n) }; });
      const f = p2.fitPoints();
      assert.ok(f && near(f.rotation, 12) && p2.el.querySelector('[data-place-map-fit-result]'), 'the fit and its result');
      /** @type {any} */ (p2.el.querySelector('[data-place-map-fit-use]')).click();
      assert.ok(near(Number(p2.state.values.eastings), 154100, 0.001) && near(Number(p2.state.values.rotation), 12, 1e-6), 'used');
      p2.state.values.eastings = '';
      p2.setOrigin(NaN, NaN); assert.ok(!p2.el.querySelector('[data-plan-basis]') && !p2.el.querySelector('[data-place-map-from-plan]'), 'nothing about the place before there is one');
      p2.state.values.eastings = '';
      assert.equal(await p2.apply(), 0);
      assert.equal(p2.state.error, t('place.err.origin'), 'no origin, no step');
      p2.destroy();
    } finally { panel.destroy(); mount.remove(); }
    return 'ok';
  }, 30000);

  test('Placera på kartan: the wheel scrolls the panel until the map is chosen, a refused background is Ingen, the system has the whole width, and Tryck på Visa karta ends with the placing (P-2991)', async (assert) => {
    const { t } = D.require('ui/i18n'); const consent = D.require('platform/consent'); const country = D.require('data/country'); const search = D.require('api/place-search');
    const key = 'dataspatium.consent'; const override = localStorage.getItem(key); const prior = await D.require('tests/harness').consentKept('basemaps'); const was = country.current(); const real = [search.find, search.extentOf];
    localStorage.removeItem(key); await consent.set('basemaps', null); let asked = 0; consent.setAsker(async () => { asked++; return { allow: false, remember: false }; });
    if (was !== 'SE') await country.set('SE');
    search.find = async () => [{ name: 'Provby', detail: '', credit: 'SCB', near: 14 }]; search.extentOf = async () => [15, 57.4, 15.1, 57.45];
    const mount = document.createElement('div'); mount.style.cssText = 'position: fixed; left: 0; top: 0; width: 300px; height: 600px; overflow: auto;'; document.body.appendChild(mount);
    const panel = D.require('ui/bearbeta/place-map').create({ datasetId: 'y', text: async () => HEAD.concat(END).join('\n'), bounds: () => ({ min: [0, 0, 0], max: [12, 8, 6] }), add: () => ({ ok: true }), onDone: () => {}, tileFactory: () => { throw new Error('no tiles'); } });
    mount.appendChild(panel.el); const at = (/** @type {string} */ s) => /** @type {any} */ (panel.el.querySelector(s));
    try {
      await waitFor(() => at('[data-map-start-show]') && at('[data-place-map-basemap]'), 8000, 'the map without a background');
      // The system: its name above it, and the longest choice readable.
      const crs = at('[data-place-map-crs]'); const field = crs.querySelector('select'); const label = crs.querySelector('.dm-label');
      assert.ok(field.getBoundingClientRect().top >= label.getBoundingClientRect().bottom - 1 && field.getBoundingClientRect().width > 240, `under its name, ${Math.round(field.getBoundingClientRect().width)} px`);
      // The background refused.
      const base = () => at('[data-place-map-basemap]'); base().value = 'osm'; base().dispatchEvent(new Event('change'));
      await waitFor(() => at('[data-place-map-note]').textContent.includes(t('map.basemap.denied')), 8000, 'the refusal told'); assert.ok(asked > 0); assert.equal(base().value, 'none', 'no background is shown, and none is said'); assert.equal(panel.state.basemap, 'none');
      // The place searched, then the model placed.
      const box = at('[data-map-search]'); box.value = 'Provby'; at('[data-map-search-go] button').click();
      const said = () => at('[data-map-search-said]').textContent; const words = { place: 'Provby', credit: 'SCB' };
      await waitFor(() => said() === t('mapstart.search.moved', words), 8000, 'the map moved');
      // The wheel.
      const view = at('[data-place-map-view]'); const map = /** @type {any} */ (view)._dmMap; const canvas = view.querySelector('.ol-viewport'); /** @type {HTMLElement} */ (document.activeElement).blur();
      const wheel = (/** @type {any} */ o = {}) => { const r = canvas.getBoundingClientRect(); const e = new WheelEvent('wheel', Object.assign({ deltaY: 120, bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 40 }, o)); canvas.dispatchEvent(e); return e.defaultPrevented; };
      assert.equal(wheel(), false, 'the panel scrolls'); assert.equal(wheel({ ctrlKey: true }), true, 'Ctrl zooms'); view.focus({ preventScroll: true }); assert.equal(wheel(), true, 'and so does the map once chosen'); assert.ok(map);
      panel.setOrigin(500000, 6360000); assert.ok(!at('[data-map-start-show]')); assert.equal(said(), t('mapstart.search.shown', words), 'nothing left to press');
    } finally {
      panel.destroy(); mount.remove(); [search.find, search.extentOf] = real; consent.setAsker(null); if (was !== 'SE') await country.set(was);
      await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null); if (override !== null) localStorage.setItem(key, override);
    }
    return 'ok';
  });
})();
