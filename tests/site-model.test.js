// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Platsmodell ur kartan (PLAN 17 h item 8, B-202 = F626 c, data/site-model and ui/datasets/site-from-map): the area, the
 * terrain points and the zone with its compound code; the steps set_site and create_terrain of a grid of heights clipped to the
 * area, which the write tools take; the form in Hantera's Ny datamängd with the area set directly, the heights and the new model
 * stubbed (never the net), opening Bearbeta with the two steps; and, with Python (?python=1), a new site model without a building
 * that the steps give a map conversion and a terrain.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, e = 1e-6) => Math.abs(Number(a) - Number(b)) < e;
  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 20)); } };

  /** A rectangle in SWEREF 99 TM near Lund as a ring of [lon, lat], `w` by `d` metres from its south-west corner. */
  function ringNearLund(w, d) {
    const geo = D.require('data/geo');
    const [e0, n0] = geo.wgs84ToSweref(13.19, 55.70);
    return [[e0, n0], [e0 + w, n0], [e0 + w, n0 + d], [e0, n0 + d]].map((c) => geo.swerefToWgs84(c[0], c[1], 3006));
  }
  /** A grid of heights as api/heights gives it over a box in WGS 84: 50 m plus a slope east and north, cell 1 m. */
  function fakeGrid(box, cell = 1) {
    const geo = D.require('data/geo');
    const corners = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map((c) => geo.wgs84ToSweref(c[0], c[1]));
    const x0 = Math.min(...corners.map((c) => c[0])); const x1 = Math.max(...corners.map((c) => c[0]));
    const y0 = Math.min(...corners.map((c) => c[1])); const y1 = Math.max(...corners.map((c) => c[1]));
    const nx = Math.max(2, Math.ceil((x1 - x0) / cell)); const ny = Math.max(2, Math.ceil((y1 - y0) / cell));
    const z = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = 50.4 + 0.02 * i + 0.01 * (ny - j);
    return { z, nx, ny, x0, y1, cell, tiles: 1 };
  }

  test('site model: the zone nearest the area, its compound code with RH 2000, the area and the terrain points against the core\'s limit', (assert) => {
    const sm = D.require('data/site-model');
    assert.deepEqual([sm.zoneOf(18.07), sm.zoneOf(13.19), sm.zoneOf(15), sm.zoneOf(11), sm.zoneOf(24)], [3011, 3008, 3009, 3007, 3018], 'the nearest central meridian');
    assert.deepEqual([sm.compoundOf(3006), sm.compoundOf(3007), sm.compoundOf(3011), sm.compoundOf(3018), sm.compoundOf(3857)], [5845, 5846, 5850, 5857, null]);
    // P-1448: the zone of the municipality before the nearest meridian; an unknown code is none.
    const zoneAt = (code) => { const x = sm.planOf(ringNearLund(200, 100), 1, code); return [x.zone, x.crs, x.municipal]; };
    assert.deepEqual([zoneAt('0380'), zoneAt('9999'), zoneAt('')], [[3011, 'EPSG:5850', true], [3008, 'EPSG:5847', false], [3008, 'EPSG:5847', false]]);
    const p = sm.planOf(ringNearLund(200, 100), 1);
    assert.ok(near(p.area, 20000, 0.5), 'the area in m²: ' + p.area);
    assert.ok(p.points === 20000 && p.used === 1 && !p.over && p.most === 100000, 'points at 1 m: ' + JSON.stringify({ points: p.points, used: p.used, most: p.most }));
    assert.equal(sm.planOf(ringNearLund(200, 100), 2).points, 5000, 'a quarter at 2 m');
    assert.ok(p.zone === 3008 && p.code === 5847 && p.crs === 'EPSG:5847', 'SWEREF 99 13 30 + RH 2000');
    assert.ok(Number.isInteger(p.eastings) && Number.isInteger(p.northings), 'the origin in whole metres');
    const geo = D.require('data/geo');
    const mid = geo.wgs84ToSweref(p.longitude, p.latitude);
    const [e0, n0] = geo.wgs84ToSweref(13.19, 55.70);
    assert.ok(Math.abs(mid[0] - (e0 + 100)) < 1 && Math.abs(mid[1] - (n0 + 50)) < 1, 'the origin at the middle');
    assert.ok(p.box[0] < 13.19 + 1e-6 && p.box[2] > 13.19 && p.box[3] > 55.70, 'the box to read');
    // A square kilometre: the grid's side of 400 cells makes the cell 2.5 m, still over the limit; 5 m would do.
    const big = sm.planOf(ringNearLund(1000, 1000), 1);
    assert.ok(big.used === 2.5 && big.points === 160000 && big.over && big.fits === 5, JSON.stringify({ used: big.used, points: big.points, fits: big.fits }));
    // A triangle, and too few points.
    // J104: how far a model stands from the area; J105: an area no offered cell is enough for.
    const [e0104, n0104] = geo.wgs84ToSweref(13.19, 55.70); const at = (de, dn) => ({ toTM: (x, y) => [e0104 + de + x, n0104 + dn + y] });
    assert.ok(sm.distanceTo(at(10, 10), p) === 0 && near(sm.distanceTo(at(-3000, 10), p), 3000, 1), 'inside, and three kilometres to the west: ' + sm.distanceTo(at(-3000, 10), p));
    assert.equal(sm.distanceTo({ toTM: (x, y) => [x, y] }, p), null, 'an origin outside Sweden says nothing');
    assert.ok(sm.planOf(ringNearLund(50000, 50000), 1).fits > sm.COARSEST, 'too large for any cell');
    const wide = sm.planOf(ringNearLund(3000, 3000), 1); assert.ok(wide.over && wide.fits > 5 && wide.fits <= sm.COARSEST && !sm.planOf(ringNearLund(3000, 3000), wide.fits).over, 'the cell that is offered is enough: ' + wide.fits);
    const tri = ringNearLund(100, 100).slice(0, 3);
    assert.ok(near(sm.planOf(tri, 1).area, 5000, 0.5), 'half the square');
    assert.equal(sm.planOf(tri.slice(0, 2), 1), null);
    return 'ok';
  });

  test('site model: a grid clipped to the area gives set_site in the compound code and create_terrain, which the write tools take', async (assert) => {
    const sm = D.require('data/site-model');
    const wt = D.require('ai/write-tools');
    const ring = ringNearLund(20, 10);
    const p = sm.planOf(ring, 1);
    const g = fakeGrid(p.box);
    const { steps, elevation } = sm.stepsOf(g, p, { terrain: 'Terräng' });
    assert.deepEqual(steps.map((x) => x.tool), ['set_site', 'create_terrain']);
    const site = steps[0].args;
    assert.ok(site.crs === 'EPSG:5847' && site.rotation === 0 && site.eastings === p.eastings && site.northings === p.northings && site.elevation === elevation, JSON.stringify(site));
    assert.ok(elevation === 51 || elevation === 50, 'the zero the ground at the origin in whole metres: ' + elevation);
    const terrain = steps[1].args;
    const pts = terrain.points || [];
    assert.ok(!terrain.grid && pts.length >= 150 && pts.length <= 260, 'the grid turned into the zone as points: ' + pts.length);
    assert.ok(pts.every((q) => Math.abs(q[0]) < 12 && Math.abs(q[1]) < 7 && Math.abs(q[2] + elevation - 50.8) < 0.8), 'about the origin, less the zero');
    assert.equal(terrain.name, 'Terräng');
    const cs = wt.create('x');
    const a = wt.call(cs, 'set_site', site); const b = wt.call(cs, 'create_terrain', terrain);
    assert.ok(a.ok && b.ok && b.ref, 'the write tools take both: ' + JSON.stringify([a, b]).slice(0, 300));
    // A triangle keeps about half the points; a model placed on the map gets the terrain less its own zero.
    const half = sm.stepsOf(fakeGrid(p.box), sm.planOf(ring.slice(0, 3), 1)).steps[1].args.points.length;
    assert.ok(half < pts.length * 0.7 && half > pts.length * 0.3, 'clipped to the triangle: ' + half);
    const into = sm.terrainInto(g, p, sm.placeOf(p, 10), null);
    assert.ok(into.length === 1 && into[0].tool === 'create_terrain' && into[0].args.points.every((q) => Math.abs(q[2] - 40.8) < 0.8), 'less the model\'s zero');
    // No height in the area, and a terrain over the limit.
    const empty = Object.assign({}, g, { z: new Float32Array(g.z.length).fill(NaN) });
    await assert.throws(() => sm.stepsOf(empty, p), /höjder|heights/);
    return 'ok';
  });

  test('Platsmodell ur kartan in Ny datamängd: the area set on the map, the heights and the model stubbed, Bearbeta opens with set_site and create_terrain', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const datasets = D.require('data/datasets');
    const consent = D.require('platform/consent');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const made = []; const aside = [];
    const asked = [];
    let heights = null; let ifcNew = null; let gridWas = null; let createWas = null; let storeSet = null; let shell = null;
    try {
      history.replaceState(null, '', location.pathname + location.search + '#/inhamta/newsite');
      shell = await D.require('app').start(root);
      const center = root.querySelector('.dm-center');
      let form = await waitFor(() => center.querySelector('[data-newsite-form] [data-site-from-map]'), 15000, 'the form');
      assert.equal(shell.store.get().mode, 'hantera', 'in Hantera');
      await waitFor(() => form.querySelector('[data-site-from-map-view] .ol-viewport'), 10000, 'the map');
      assert.ok(form.querySelector('[data-site-from-map-draw="box"]') && form.querySelector('[data-site-from-map-draw="polygon"]'), 'a rectangle and a polygon to draw');
      const make = () => /** @type {any} */ (form.querySelector('[data-site-from-map-make]'));
      assert.ok(make().hasAttribute('disabled'), 'nothing to make without an area');
      // The heights and the new model stubbed: nothing goes to the net and Python does not start.
      consent.setAsker(async (purpose, info) => { asked.push(Object.assign({ purpose }, info)); return { allow: false, remember: false }; });
      heights = await D.ensure(['api'], () => D.require('api/heights'));
      ifcNew = D.require('data/ifc-new');
      gridWas = heights.grid; createWas = ifcNew.create;
      const gridAsked = [];
      heights.grid = async (box, options) => { gridAsked.push(options); return fakeGrid(box, options.cell); };
      const created = [];
      ifcNew.create = async (input) => {
        created.push(input);
        const fixtures = D.require('tests/fixtures/ifc');
        const meta = await D.require('io/import').run(new File([fixtures.ifcText({ walls: 2, name: 'plats.ifc' })], 'plats.ifc'), { format: 'model' }, null, input.name);
        made.push(meta.id);
        return { dataset: await datasets.get(meta.id), info: {} };
      };
      const opened = [];
      storeSet = shell.store.set;
      shell.store.set = (patch) => { if (patch && patch.openModelAi) opened.push(patch.openModelAi); return storeSet.call(shell.store, patch); };
      let api = /** @type {any} */ (form)._dmSiteForm;
      api.setArea(ringNearLund(40, 30));
      await waitFor(() => form.querySelector('[data-site-from-map-facts="1200"]'), 3000, 'the facts of the area');
      assert.equal(form.querySelector('[data-site-from-map-crs]').getAttribute('data-site-from-map-crs'), 'EPSG:5847', 'the zone with RH 2000');
      assert.ok(/5847/.test(form.querySelector('[data-site-from-map-crs]').textContent), 'shown');
      await waitFor(() => /Lund/.test(String(api.state.placeName)), 5000, 'the municipality from the boundaries that ship with the app');
      // P-1448: Jönköping lies nearest the meridian 14 15, and its zone is 13 30.
      const crsText = () => { const e = form.querySelector('[data-site-from-map-crs]'); return e ? e.getAttribute('data-site-from-map-crs') : ''; };
      api.setArea([[14.15, 57.77], [14.151, 57.77], [14.151, 57.771], [14.15, 57.771]]);
      await waitFor(() => crsText() === 'EPSG:5847' && api.state.placeName === 'Jönköping', 5000, 'the municipality\'s zone');
      assert.ok(form.querySelector('[data-site-from-map-crs]').textContent.includes(D.t('sitemodel.crs.kommun', { kommun: 'Jönköping' })), 'and where it comes from');
      // J105: outside Sweden it is said before anything is fetched, and a wide area is offered a cell that is enough.
      api.setArea([[2.35, 48.85], [2.351, 48.85], [2.351, 48.851], [2.35, 48.851]]);
      await waitFor(() => form.querySelector('[data-site-from-map-outside]'), 5000, 'outside Sweden');
      api.setArea(ringNearLund(3000, 3000));
      const over = form.querySelector('[data-site-from-map-over]'); assert.ok(over && !form.querySelector('[data-site-from-map-outside]'), 'too many points');
      const wide = api.plan().fits; api.state.cell = wide; api.refresh();
      assert.ok(!form.querySelector('[data-site-from-map-over]') && !make().hasAttribute('disabled'), 'enough with the cell offered: ' + wide);
      api.setArea(ringNearLund(40, 30)); await waitFor(() => /Lund/.test(String(api.state.placeName)), 5000, 'Lund again');
      assert.equal(api.state.cell, 1, 'the usual cell again');
      // J104: a model that stands in Stockholm is far from Lund, which is said, and the map goes to it.
      const fix = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'langt.ifc' }).replace(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/, (m, id) => `#900005=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#900003=IFCPROJECTEDCRS('EPSG:3011',$,$,$,$,$,#900005);\n#900004=IFCMAPCONVERSION(#${id},#900003,154000.,6579500.,12.,1.,0.,0.001);\n${m}`);
      const there = await D.require('io/import').run(new File([fix], 'langt.ifc'), { format: 'model' }, null, 'Långt bort'); aside.push(there.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === there.id), 5000, 'the model in the store');
      // The app opens the model it has read: back to the form, as a person goes, so that nothing is chosen in a form that is no longer shown.
      // The model is chosen in the store before its view has taken the form's place, so the old form is waited out too.
      await waitFor(() => shell.store.get().selectedId === there.id && !form.isConnected, 20000, 'the model opened');
      location.hash = '#/inhamta/newsite';
      form = await waitFor(() => center.querySelector('[data-newsite-form] [data-site-from-map]'), 15000, 'the form again');
      api = /** @type {any} */ (form)._dmSiteForm;
      if (!api.state.ring) api.setArea(ringNearLund(40, 30));
      await waitFor(() => /Lund/.test(String(api.state.placeName)), 5000, 'Lund in the form again');
      const target = Array.from(form.querySelectorAll('dm-select')).find((x) => x.options.some((o) => o.value === 'existing')); target.value = 'existing'; target.dispatchEvent(new Event('change'));
      const models = await waitFor(() => Array.from(form.querySelectorAll('dm-select')).find((x) => x.options.some((o) => o.value === there.id)), 10000, 'the model among those to choose').catch((err) => { throw new Error(`${err.message}: in the store ${shell.store.get().datasets.some((d) => d.id === there.id)}, target ${api.state.target}, ${form.isConnected ? 'shown' : 'gone'}`); }); if (models.value !== there.id) { models.value = there.id; models.dispatchEvent(new Event('change')); }
      const far = await waitFor(() => form.querySelector('[data-site-from-map-far]'), 10000, 'the distance said');
      assert.ok(Number(far.getAttribute('data-site-from-map-far')) > 450000 && far.textContent.includes('Långt bort'), far.textContent);
      const map = form.querySelector('[data-site-from-map-view]')._dmMap; const ol = /** @type {any} */ (globalThis).ol;
      const lat = () => { const v = map.getView(); return ol.proj.toLonLat(v.getCenter(), v.getProjection())[1]; };
      await waitFor(() => lat() > 59 && lat() < 60, 5000, 'the map at the model');
      const back = Array.from(form.querySelectorAll('dm-select')).find((x) => x.options.some((o) => o.value === 'existing')); back.value = 'new'; back.dispatchEvent(new Event('change'));
      assert.ok(!make().hasAttribute('disabled'), 'Skapa platsmodell offered');
      // P-2101: without the key the dialog asks for it here; let go of, nothing more is said and nothing is made.
      const read = heights.grid; heights.grid = async () => { throw Object.assign(new Error('nyckel'), { code: 'key' }); };
      try {
        make().click();
        const keyed = () => document.querySelector('dialog [data-basemap-key="ortho-se"]');
        await waitFor(keyed, 10000, 'the dialog for the key');
        /** @type {HTMLElement} */ (Array.from(keyed().closest('dialog').querySelectorAll('button')).find((b) => b.textContent.trim() === D.t('common.cancel'))).click();
        await waitFor(() => !keyed() && !make().hasAttribute('disabled'), 5000, 'let go of');
        assert.ok(!form.querySelector('[data-site-from-map-error]') && !created.length, 'nothing said, nothing made');
      } finally { heights.grid = read; }
      make().click();
      const steps = (await waitFor(() => opened[0], 10000, 'Bearbeta opened with the steps')).steps;
      assert.deepEqual(steps.map((x) => x.tool), ['set_site', 'create_terrain']);
      assert.ok(steps[0].args.crs === 'EPSG:5847' && steps[1].args.points.length > 900, 'the map conversion and the terrain: ' + steps[1].args.points.length);
      assert.ok(created[0].siteOnly && created[0].schema === 'IFC4' && created[0].name === 'Plats Lund', 'a site model without a building: ' + JSON.stringify(created[0]));
      assert.ok(gridAsked[0] && gridAsked[0].ask === true && gridAsked[0].cell === 1, 'the heights asked on the press');
      await waitFor(() => shell.store.get().mode === 'rita' && shell.store.get().selectedId === made[0], 8000, 'the new model in Rita').catch(() => null);
      assert.ok(shell.store.get().mode === 'rita' && shell.store.get().selectedId === made[0], 'the new model in Rita: ' + JSON.stringify({ mode: shell.store.get().mode, selected: shell.store.get().selectedId, made, opened: opened.map((x) => x.datasetId) }));
      await waitFor(() => root.querySelectorAll('.dm-right [data-changes-panel] [data-ai-changes] li').length === 2, 20000, 'the two steps in Ändringar');
      assert.equal(asked.length, 0, 'nothing asked for the net');
    } finally {
      if (heights && gridWas) heights.grid = gridWas;
      if (ifcNew && createWas) ifcNew.create = createWas;
      if (shell && storeSet) shell.store.set = storeSet;
      consent.setAsker(null);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
      for (const id of made.concat(aside)) { try { await datasets.remove(id); } catch (_e) { /* gone */ } }
    }
    return 'ok';
  }, 90000);

  test('site model with Python: a new model without a building, whose steps give IfcMapConversion in EPSG:5847 and an IfcGeographicElement TERRAIN', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const sm = D.require('data/site-model');
    const wt = D.require('ai/write-tools');
    const datasets = D.require('data/datasets');
    const p = sm.planOf(ringNearLund(20, 10), 1);
    const { steps } = sm.stepsOf(fakeGrid(p.box), p, { terrain: 'Terräng' });
    const res = await D.require('data/ifc-new').create({ name: 'Plats provet', schema: 'IFC4', project: 'Plats provet', site: 'Provet', siteOnly: true });
    try {
      const own = new TextDecoder().decode((await D.require('data/model').original(res.dataset.id)).bytes);
      assert.ok(/=IFCSITE\(/.test(own) && !/=IFCBUILDING\(/.test(own) && !/=IFCBUILDINGSTOREY\(/.test(own), 'a project and a site, no building or storey');
      const cs = wt.create(res.dataset.id);
      for (const st of steps) assert.ok(wt.call(cs, st.tool, st.args).ok, st.tool);
      const out = await D.require('data/ifc-ops').previewChangeset(res.dataset.id, wt.toWheel(cs));
      const text = new TextDecoder().decode(out.bytes);
      assert.ok(/=IFCMAPCONVERSION\(/.test(text) && /IFCPROJECTEDCRS\('EPSG:5847'/.test(text), 'the map conversion in SWEREF 99 13 30 + RH 2000');
      assert.ok(/=IFCGEOGRAPHICELEMENT\([^;]*\.TERRAIN\./.test(text), 'the terrain');
      assert.ok(!(Number(out.report.errors) > 0), 'no errors: ' + JSON.stringify(out.report.findings || []).slice(0, 400));
    } finally { await datasets.remove(res.dataset.id); }
    return 'ok';
  }, 300000);
})();
