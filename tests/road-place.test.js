// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where objects stand along a road's lines (P-1935): the file's relation goes before the nearest line, a placement outside the shape is
 * not measured from, a long object has a stretch, and one beyond the ends no place (data/road-reading); the road's parts with their
 * design speed and the ground; the columns of a schedule; and the inspector's section Läge längs väg. Made-up files only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 0.01) => Math.abs(a - b) <= d;
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  /** Two straight lines side by side, 100 m east from x = 10: Storgatan at y = 20 from the station 1/000 with a profile, Gångvägen at y = 28 from 0/200 without. */
  function road() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc', units: (/** @type {any} */ add) => [add(`IFCDERIVEDUNIT((#${add(`IFCDERIVEDUNITELEMENT(#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},1)`)},#${add(`IFCDERIVEDUNITELEMENT(#${add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)')},-1)`)}),.LINEARVELOCITYUNIT.,$)`)] });
    const segment = (/** @type {string} */ params) => m.add(`IFCALIGNMENTSEGMENT('${m.G()}',$,$,$,$,$,$,#${m.add(params)})`);
    const nest = (/** @type {number} */ whole, /** @type {number[]} */ parts) => m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${whole},${m.list(parts)})`);
    const positions = (/** @type {number} */ by, /** @type {number} */ what) => m.add(`IFCRELPOSITIONS('${m.G()}',$,$,$,#${by},(#${what}))`);
    const line = (/** @type {string} */ name, /** @type {number} */ y, /** @type {string} */ from, /** @type {boolean} */ profile) => {
      const el = m.add(`IFCALIGNMENT('${m.G()}',$,'${name}',$,$,#${m.place(10, y, 5)},$,$)`); const plan = m.add(`IFCALIGNMENTHORIZONTAL('${m.G()}',$,$,$,$,$,$)`);
      nest(plan, [segment(`IFCALIGNMENTHORIZONTALSEGMENT($,$,#${m.add('IFCCARTESIANPOINT((0.,0.))')},0.,0.,0.,100.,$,.LINE.)`)]);
      const parts = [plan]; if (profile) { const v = m.add(`IFCALIGNMENTVERTICAL('${m.G()}',$,$,$,$,$,$)`); nest(v, [segment('IFCALIGNMENTVERTICALSEGMENT($,$,0.,100.,1.,0.02,0.02,$,.CONSTANTGRADIENT.)')]); parts.push(v); }
      const at = m.add(`IFCLINEARPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENTLINEAR(#${m.add('IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(0.),$,$,$,$)')},$,$)`)},$)`);
      const start = m.add(`IFCREFERENT('${m.G()}',$,'Start',$,$,#${at},$,.STATION.)`); m.properties([start], 'Pset_Stationing', { Station: `IFCLENGTHMEASURE(${from})` }); nest(el, parts.concat(start));
      return { el, start };
    };
    const street = line('Storgatan', 20, '1000.', true); const path = line('Gångvägen', 28, '200.', false);
    const sign = (/** @type {string} */ name, /** @type {number[]} */ at, mid = [0, 0]) => m.add(`IFCSIGN('${m.G()}',$,'${name}',$,$,#${m.place(at[0], at[1], at[2])},#${m.box(1, 1, 3, false, mid)},$,$)`);
    const ids = { near: sign('Nära', [60, 17, 7]), related: sign('Angiven', [60, 23, 7]), station: sign('Vid station', [30, 21, 7]), origin: sign('I origo', [0, 0, 0], [80, 22]), beyond: sign('Bortom', [-20, 20, 0]),
      kerb: m.add(`IFCKERB('${m.G()}',$,'Kantsten',$,$,#${m.place(50, 23.5, 7)},#${m.box(40, 0.3, 0.2)},$,$)`) };
    positions(path.el, ids.related); positions(path.start, ids.station);
    const whole = m.add(`IFCROAD('${m.G()}',$,'Vägen',$,$,#${m.place()},$,$,.ELEMENT.,.NOTDEFINED.)`); const part = (/** @type {string} */ name) => m.add(`IFCROADPART('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.ELEMENT.,.LONGITUDINAL.,.ROADSEGMENT.)`);
    const [a, b] = [part('Delen'), part('Underdelen')]; m.aggregate(m.site, [whole]); m.aggregate(whole, [a]); m.aggregate(a, [b]); m.properties([a], 'Pset_RoadDesignCriteriaCommon', { DesignSpeed: 'IFCLINEARVELOCITYMEASURE(25.)' });
    m.contain(b, [ids.near]); m.contain(m.storeys[0], [ids.related, ids.station, ids.origin, ids.beyond, ids.kerb]);
    return { ids, lines: { street: street.el, path: path.el }, parts: { whole, a, b }, file: new File([m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")], 'vag.ifc', { type: 'application/octet-stream' }) };
  }
  const read = (/** @type {File} */ file, /** @type {string} */ name) => D.ensure(['import'], () => D.require('io/import').run(file, { format: 'model' }, null, name));

  test('road place: the file\'s line before the nearest, a stretch for what is long, the shape where the placement lies elsewhere, and the parts with their speed (P-1935)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = [];
    try {
      const x = road(); const ds = await read(x.file, 'Väg'); made.push(ds.id);
      await D.ensure(['road'], async () => {
        const reading = D.require('data/road-reading'); const src = await reading.sourceOf(ds.id); const meshes = await D.require('viz/model-draw').meshesOf(ds.id);
        assert.deepEqual((await reading.linesOf(src)).map((/** @type {any} */ l) => [l.id, l.name, l.line.length]), [[x.lines.street, 'Storgatan', 100], [x.lines.path, 'Gångvägen', 100]]);
        const got = await reading.placesOf(src, meshes, Object.values(x.ids)); const of = (/** @type {string} */ k) => got.get(/** @type {any} */ (x.ids)[k]);
        const said = (/** @type {string} */ k) => { const g = of(k); return [g.item && g.item.name, g.by, g.at, g.place && [g.place.distance, g.place.station, g.place.offset].map((v) => Math.round(v * 100) / 100), g.place && g.place.side]; };
        assert.deepEqual(said('near'), ['Storgatan', 'nearest', 'origin', [50, 1050, -3], 'right']); assert.ok(near(of('near').place.height, 0), 'on the profile: ' + of('near').place.height);
        assert.deepEqual(said('related'), ['Gångvägen', 'relation', 'origin', [50, 250, -5], 'right'], 'though Storgatan is nearer'); assert.equal(of('related').place.height, null, 'a line without a profile');
        assert.deepEqual(said('station'), ['Gångvägen', 'relation', 'origin', [20, 220, -7], 'right'], 'by a station of the line');
        assert.deepEqual(said('origin'), ['Storgatan', 'nearest', 'middle', [70, 1070, 2], 'left'], 'its placement is the model\'s origin');
        assert.deepEqual(said('beyond'), [null, '', 'origin', null, null]);
        const kerb = of('kerb'); assert.deepEqual([kerb.item.name, kerb.at], ['Storgatan', 'stretch']); assert.ok(near(kerb.from, 20) && near(kerb.to, 60) && near(kerb.left, 3.65) && near(kerb.right, 3.35) && near(kerb.place.offset, 3.5), JSON.stringify(kerb.place));
        const parts = await reading.partsOf(src); const part = (/** @type {number} */ id) => parts.find((/** @type {any} */ p) => p.id === id);
        assert.deepEqual([part(x.parts.whole).speed, part(x.parts.a).speed, part(x.parts.b).speed, part(x.parts.b).speedFrom], [null, 90, 90, x.parts.a], '25 m/s is 90 km/h, and holds in the part of the part');
        assert.deepEqual([part(x.parts.b).kind, part(x.parts.b).whole, part(x.parts.b).elements], ['ROADSEGMENT', x.parts.a, [x.ids.near]]); assert.equal(await reading.groundOf(src), null, 'no ground');
      });
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 60000);

  test('road place: the layers swept along a road\'s own line go from its beginning to its end, and the ground is read (P-1935)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = []; const fixture = D.require('tests/fixtures/road-fixture').text(1);
    try {
      const ds = await read(new File([fixture], 'kulle.ifc'), 'Kulle'); made.push(ds.id); const layers = Array.from(fixture.matchAll(/^#(\d+)=IFC(?:COURSE|PAVEMENT)\(/gm), (m) => Number(m[1])); assert.ok(layers.length > 1, 'layers');
      return await D.ensure(['road'], async () => {
        const reading = D.require('data/road-reading'); const src = await reading.sourceOf(ds.id); const got = await reading.placesOf(src, await D.require('viz/model-draw').meshesOf(ds.id), layers); const { length } = (await reading.linesOf(src))[0].line; const said = [];
        for (const g of got.values()) { assert.ok(g.at === 'stretch' && near(g.from, 0, 0.1) && near(g.to, length, 0.1) && g.left > g.right, JSON.stringify([g.at, g.from, g.to, length, g.left, g.right])); said.push([g.by, g.right.toFixed(2), g.left.toFixed(2)].join(' ')); }
        const ground = await reading.groundOf(src); const z = ground(0, 0); assert.ok(z > 5 && z < 15, 'the hill: ' + z); assert.equal(ground(1e5, 0), null);
        return `${length.toFixed(1)} m: ${said.join('; ')}`;
      });
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 60000);

  test('road place: a schedule lists the objects along the lines with line, station, side, offset and height (P-1935)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = [];
    try {
      const x = road(); const ds = await read(x.file, 'Väg'); made.push(ds.id); const schedule = await D.ensure(['model'], () => D.require('analysis/schedule')); const out = await schedule.run(ds.id, schedule.template('alongline'));
      const at = (/** @type {string} */ name) => out.columns.findIndex((/** @type {any} */ c) => c.name === name); const row = (/** @type {string} */ name) => { const r = out.rows.find((/** @type {any[]} */ y) => y[at('namn')] === name); return ['linje', 'avstand', 'sektion', 'fran', 'till', 'sida', 'sidomatt', 'hojd'].map((c) => r[at(c)]); };
      const [L, R] = [D.t('road.place.left'), D.t('road.place.right')]; assert.equal(out.rows.length, 6);
      assert.deepEqual(row('Nära'), ['Storgatan', 50, '1/050', null, null, R, -3, 0]); assert.deepEqual(row('Angiven'), ['Gångvägen', 50, '0/250', null, null, R, -5, null]);
      assert.deepEqual(row('Kantsten').slice(0, 7), ['Storgatan', 40, '1/040', '1/020', '1/060', L, 3.5]); assert.deepEqual(row('Bortom'), [null, null, null, null, null, null, null, null]);
      const told = (/** @type {string} */ name) => String(out.rows.find((/** @type {any[]} */ y) => y[at('namn')] === name)[at('ur_geometrin')] || ''); assert.ok(told('Nära').includes(D.t('road.place.line')) && !told('Angiven').includes(D.t('road.place.line')), 'the nearest line is told as found, the file\'s is not: ' + told('Nära'));
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 60000);

  test('ui: Läge längs väg in the inspector says the line, the station and the side of the object chosen, and why (P-1935)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const x = road(); const ds = await read(x.file, 'Väg'); made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the model in the list');
      const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const section = () => q('[data-model-inspector-section="road-place"]');
      const choose = async (/** @type {number} */ id) => { await shell.activate('hantera'); shell.store.set({ selectedId: ds.id, openElement: { datasetId: ds.id, id } }); await shell.activate('rita'); };
      await choose(x.ids.near); await waitFor(section, 30000, 'the section');
      const text = await waitFor(() => { section().open = true; const el = q('[data-road-place="origin"]'); return el && el.closest('[data-road-place-section]').textContent; }, 20000, 'the place');
      assert.ok(['Storgatan', '1/050', `${D.require('ui/i18n').formatNumber(3, { minimumFractionDigits: 2 })} m ${D.t('road.place.right')}`, D.t('road.place.by.nearest')].every((s) => text.includes(s)), text);
      await choose(x.ids.kerb); await waitFor(() => { if (section()) section().open = true; return q('[data-road-place="stretch"]'); }, 20000, 'the kerb\'s stretch'); assert.ok(/1\/020 – 1\/060/.test(section().textContent), section().textContent);
      await choose(x.ids.beyond); await waitFor(() => { if (section()) section().open = true; return q('[data-road-place-none="all"]'); }, 20000, 'beyond the ends');
      assert.ok(!/road\.place/.test(section().textContent), section().textContent);
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
