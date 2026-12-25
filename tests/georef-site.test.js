// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the georeference that is repaired with the person's help and of far buildings among the linked models: map coordinates
 * written in IfcSite without a map conversion (P-567: data/georef `systemsAt` and `map_in_site`, ui/bearbeta/georef-site), and a
 * linked model whose own extent lies far from its origin (P-597). With ?python=1 the step's result is read back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const georef = () => D.require('data/georef');
  /** Stockholm's old town in SWEREF 99 18 00 and in SWEREF 99 TM. */
  const ZONE = { e: 154000, n: 6579500 }; const TM = { e: 674500, n: 6580300 };

  /**
   * The test house with its IfcSite moved to (x, y, z) metres and no map conversion; `latLon` as STEP writes it.
   * @param {number} walls @param {{x: number, y: number, z?: number, latLon?: string, storeys?: number[]}} at storeys: where the storeys stand in the building
   */
  function siteHouse(walls, at) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls });
    const site = /=IFCSITE\('[^']*',#\d+,'Tomten',\$,\$,#(\d+)/.exec(plain);
    const frame = new RegExp(`#${site[1]}=IFCLOCALPLACEMENT\\(\\$,#(\\d+)\\)`).exec(plain);
    const mm = (v) => Math.round(v * 1000) + '.';
    let out = plain.replace(new RegExp(`(#${frame[1]}=IFCAXIS2PLACEMENT3D\\()#\\d+,`), '$1#900002,')
      .replace(/ENDSEC;\s*END-ISO-10303-21;/, [`#900002=IFCCARTESIANPOINT((${mm(at.x)},${mm(at.y)},${mm(at.z || 0)}));`, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'));
    if (at.storeys) {
      for (const [, place] of plain.matchAll(/=IFCBUILDINGSTOREY\('[^']*',#\d+,'[^']*',\$,\$,#(\d+)/g)) {
        const axis = new RegExp(`#${place}=IFCLOCALPLACEMENT\\(#\\d+,#(\\d+)\\)`).exec(plain)[1];
        const point = new RegExp(`#${axis}=IFCAXIS2PLACEMENT3D\\(#(\\d+),`).exec(plain)[1];
        out = out.replace(new RegExp(`(#${point}=IFCCARTESIANPOINT\\(\\()0\\.,0\\.`), `$1${mm(at.storeys[0])},${mm(at.storeys[1])}`);
      }
    }
    if (at.latLon !== undefined) out = out.replace(/(=IFCSITE\([^;]*?\.ELEMENT\.,)(\([^)]*\)|\$),(\([^)]*\)|\$)/, `$1${at.latLon}`);
    return out;
  }
  const codes = (d) => d.findings.filter((f) => f.level !== 'info').map((f) => f.code);
  const found = (d) => d.findings.find((f) => f.code === 'map_in_site');

  test('georef: map coordinates in IfcSite without a conversion are told, with the systems they can be in (P-567)', async (assert) => {
    const g = georef();
    assert.deepEqual(g.systemsAt(12, 40), [], 'a site moved a few metres');
    assert.deepEqual(g.systemsAt(5e6, 5e7), [], 'coordinates of no system');
    const zones = g.systemsAt(ZONE.e, ZONE.n);
    assert.ok(zones.filter((x) => Number(x.value) >= 3007 && Number(x.value) <= 3018).length === 12 && !zones.some((x) => x.value === '3006' || x.near), 'the numbers alone do not tell the zone: ' + zones.map((x) => x.value).join(' '));
    const at18 = zones.find((x) => x.value === '3011');
    const sure = g.systemsAt(ZONE.e, ZONE.n, { lat: at18.lat, lon: at18.lon });
    assert.deepEqual([sure[0].value, sure.map((x) => x.near).filter(Boolean).length], ['3011', 1], 'a latitude and longitude do');
    assert.equal(g.systemsAt(TM.e, TM.n)[0].value, '3006');
    assert.equal(g.systemsAt(25493950, 6677600).length, 0, 'a system the app does not offer');
    const d = g.diagnose(siteHouse(2, { x: TM.e, y: TM.n, z: 12, latLon: '$,$' }));
    const f = found(d);
    assert.deepEqual([f.level, f.fix, f.eastings, f.northings, f.height], ['warn', 'mapsite', TM.e, TM.n, 12], 'metres, from a file in millimetres');
    assert.ok(!found(g.diagnose(siteHouse(2, { x: 5, y: 0 }))), 'an ordinary offset');
    const placed = siteHouse(2, { x: TM.e, y: TM.n }).replace(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/, (m, id) => `#900004=IFCMAPCONVERSION(#${id},#900003,0.,0.,0.,1.,0.,0.001);\n#900003=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n${m}`);
    assert.ok(!found(g.diagnose(placed)) && codes(g.diagnose(placed)).includes('site_offset'), 'with a conversion the site only goes into it');
    const { municipality } = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/georef-site'));
    assert.equal(await municipality(at18.lon, at18.lat), 'Stockholm');
    assert.equal(await municipality(0, 0), '');
    return 'ok';
  }, 20000);

  test('georef: map coordinates in the geometry itself are told, and those that a conversion has too (P-639)', async (assert) => {
    const g = georef();
    const box = (e, n) => ({ bounds: { min: [e - 10, n - 5, 0], max: [e + 10, n + 5, 6] } });
    const plain = siteHouse(2, { x: 0, y: 0, latLon: '$,$' });
    const inShapes = (d) => d.findings.find((f) => f.code === 'map_in_geometry');
    const d = g.diagnose(plain, box(TM.e, TM.n));
    const f = inShapes(d);
    assert.deepEqual([f.level, f.fix, f.eastings, f.northings, f.systems[0].value], ['warn', 'mapsite', TM.e, TM.n, '3006']);
    assert.ok(!found(d) && codes(d).includes('far_from_origin'), 'not the site\'s, and the large numbers are told');
    assert.ok(!inShapes(g.diagnose(plain, box(30000, 40000))), 'far away, but no coordinates of a system');
    assert.ok(!inShapes(g.diagnose(siteHouse(2, { x: TM.e, y: TM.n }), box(TM.e, TM.n))), 'the site\'s own are the site\'s');
    const placed = (e, n) => plain.replace(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/, (m, id) => `#900004=IFCMAPCONVERSION(#${id},#900003,${e}.,${n}.,0.,1.,0.,0.001);\n#900003=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n${m}`);
    assert.ok(codes(g.diagnose(placed(TM.e, TM.n), box(TM.e, TM.n))).includes('map_twice'), 'twice');
    const right = g.diagnose(placed(0, 0), box(TM.e, TM.n));
    assert.ok(!codes(right).includes('map_twice') && !inShapes(right) && codes(right).includes('far_from_origin'), 'the conversion of the repair: placed right, still far: ' + codes(right));
    // The move to the origin: the corner in whole hundreds, or what the conversion adds already; none for a turned conversion.
    const far = right.findings.find((x) => x.code === 'far_from_origin');
    const twice = g.diagnose(placed(TM.e, TM.n), box(TM.e, TM.n)).findings.find((x) => x.code === 'map_twice');
    assert.deepEqual([far.fix, far.point], ['rebase', [Math.floor((TM.e - 10) / 100) * 100, Math.floor((TM.n - 5) / 100) * 100, 0]]);
    assert.deepEqual([twice.fix, twice.point], ['rebase', [TM.e, TM.n, 0]]);
    const { words } = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/georef-section'));
    assert.equal(words.sentence(d), D.require('ui/i18n').t('georef.state.geometry'));
    return 'ok';
  }, 20000);

  /** A host and a link, both on map coordinates, linked. @param {string[]} made @param {any} at @param {any} [linkAt] */
  async function federated(made, at, linkAt) {
    const imports = D.require('io/import');
    const host = await imports.run(new File([siteHouse(2, at)], 'a.ifc'), { format: 'model' }, null, 'Platshus A');
    made.push(host.id);
    const link = await imports.run(new File([siteHouse(3, linkAt || at)], 'k.ifc'), { format: 'model' }, null, 'Platshus K');
    made.push(link.id);
    await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [link.id]));
    return { host, link };
  }

  test('georef: a linked model far from its origin is told by its own extent, in Bearbeta and Kontrollera (P-597)', async (assert) => {
    const made = [];
    try {
      const { host } = await federated(made, { x: 5, y: 0 }, { x: 0, y: 0, storeys: [30000, 40000] });
      const links = D.require('data/model-links');
      const text = await links.georefOf(host.id);
      assert.ok(!text.links[0].diagnosis.findings.some((f) => f.code === 'far_from_origin'), 'its IfcBuilding is placed at the origin: the text alone does not tell');
      const near = await links.georefOf(host.id, { extents: true });
      const f = near.links[0].diagnosis.findings.find((x) => x.code === 'far_from_origin');
      assert.ok(f && f.distance > 49990 && f.distance < 50030, 'by the extent: ' + JSON.stringify(f));
      assert.ok(!near.host.findings.some((x) => x.code === 'far_from_origin'));
      const box = D.require('viz/model-draw').boundsOf(await links.meshesOf(made[1]));
      assert.ok(Math.abs((box.min[0] + box.max[0]) / 2 - 30000) < 30, 'the extent in the link\'s own coordinates: ' + JSON.stringify(box));
    } finally {
      D.require('viz/model-draw').clearCache();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('georef in Bearbeta: the coordinate system chosen for coordinates in IfcSite, as a step in each file in them (P-567)', async (assert) => {
    const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const { host } = await federated(made, { x: ZONE.e, y: ZONE.n, z: 4, latLon: '$,$' });
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      assert.equal(await D.require('data/model-links').georefWarning(host.id), 'site', 'the line in Exportera and Dela');
      shell.store.set({ selectedId: host.id, openModelGeoref: { datasetId: host.id } });
      await shell.activate('rita');
      const own = () => root.querySelector('.dm-right [data-model-inspector-section="georef"] [data-georef-file="0"]');
      const select = () => /** @type {any} */ (own() && own().querySelector('[data-georef-site-crs]'));
      await waitFor(() => select() && select().options.some((o) => / · Stockholm$/.test(o.label)), 60000, 'the systems with their municipalities');
      assert.ok(own().querySelector('[data-georef-site-fix]').hasAttribute('disabled') && select().value === '', 'nothing chosen: the zone is not known');
      assert.ok(!own().querySelector('[data-georef-place]') && !own().querySelector('[data-georef-finding="far_from_origin"]'), 'one fault, one repair');
      assert.ok(/Stockholm/.test(select().options.find((o) => o.value === '3011').label) && /EPSG:30(0|1)/.test(select().options[1].label), 'the country\'s systems first: ' + select().options.map((o) => o.label).join(' | '));
      const el = select(); el.value = '3011'; el.dispatchEvent(new Event('change'));
      const button = await waitFor(() => { const b = own().querySelector('[data-georef-site-fix]'); return b && !b.hasAttribute('disabled') ? b : null; }, 5000, 'the button');
      /** @type {HTMLElement} */ (button.querySelector('button')).click();
      const changes = (slot) => root.querySelector(slot ? `[data-model-file-changes="${slot}"]` : '.dm-right [data-model-inspector-section="changes"]');
      await waitFor(() => changes(0) && /EPSG:3011/.test(changes(0).textContent) && changes(1) && /EPSG:3011/.test(changes(1).textContent), 60000, 'a step in each file');
      await waitFor(() => own().querySelector('[data-georef-waiting="0"]') && !select(), 5000, 'it waits');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('georef: Python moves the coordinates from IfcSite into the conversion, on the same place (P-567)', async (assert) => {
    const real = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
    if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const made = [];
    try {
      const { host } = await federated(made, { x: TM.e, y: TM.n, z: 12, latLon: '$,$' });
      const { bridge } = D.require('data/python-bridge'); const writeTools = D.require('ai/write-tools');
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const cs = writeTools.create(host.id);
      assert.ok(writeTools.call(cs, 'normalize_georeference', { crs: 'EPSG:3006', eastings: 0, northings: 0, height: 0, rotation: 0 }).ok);
      await D.require('data/recipes').apply(host.id, 'ifc_changeset', { changes: JSON.stringify(writeTools.toWheel(cs)), changeset_id: cs.id });
      const d = (await D.require('data/model-links').georefOf(host.id)).host;
      assert.ok(Math.abs(d.placement.eastings - TM.e) < 1e-6 && Math.abs(d.placement.northings - TM.n) < 1e-6 && Math.abs(d.placement.height - 12) < 1e-6 && Math.abs(d.placement.rotation) < 1e-9, JSON.stringify(d.placement));
      assert.deepEqual(codes(d), [], 'native IFC');
    } finally {
      D.require('viz/model-draw').clearCache();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 300000);
  test('georef: Python moves a far model to the origin with its conversion, and a doubled one off it (P-639)', async (assert) => {
    const real = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
    if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const made = [];
    const placed = (e, n) => siteHouse(2, { x: TM.e, y: TM.n, latLon: '$,$' }).replace(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/, (m, id) => `#900004=IFCMAPCONVERSION(#${id},#900003,${e}.,${n}.,0.,1.,0.,0.001);\n#900003=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n${m}`);
    const point = [Math.floor(TM.e / 100) * 100, Math.floor(TM.n / 100) * 100, 0];
    try {
      const { bridge } = D.require('data/python-bridge'); const writeTools = D.require('ai/write-tools');
      await bridge.start();
      for (const [text, args, at] of /** @type {any[]} */ ([[placed(0, 0), { point, conversion: 'move' }, point], [placed(TM.e, TM.n), { point: [TM.e, TM.n, 0], conversion: 'keep' }, [TM.e, TM.n, 0]]])) {
        const host = await D.require('io/import').run(new File([text], 'a.ifc'), { format: 'model' }, null, 'Platshus A');
        made.push(host.id);
        await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
        const cs = writeTools.create(host.id);
        const out = writeTools.call(cs, 'rebase_coordinates', Object.assign({ confirm: true }, args));
        assert.ok(out.ok, JSON.stringify(out));
        await D.require('data/recipes').apply(host.id, 'ifc_changeset', { changes: JSON.stringify(writeTools.toWheel(cs)), changeset_id: cs.id });
        const d = (await D.require('data/model-links').georefOf(host.id)).host;
        assert.ok(Math.abs(d.placement.eastings - at[0]) < 1e-6 && Math.abs(d.placement.northings - at[1]) < 1e-6, JSON.stringify(d.placement));
        assert.ok(!codes(d).includes('far_from_origin') && !codes(d).includes('map_twice'), 'near its origin: ' + codes(d));
      }
    } finally {
      D.require('viz/model-draw').clearCache();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 300000);
})();
