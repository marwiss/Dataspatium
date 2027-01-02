// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the tool Areor (G8, analysis/areas): the categories a name stands for; a model's rooms with their net floor areas from
 * their quantities or their shape, their categories from a zone, a property or being external; the storeys' BTA from the rooms of
 * the kind GFA or from Pset_BuildingStoreyCommon, NTA and each category's sum; and the tab in Analysera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const areasMod = () => D.ensure(['draw'], () => D.require('analysis/areas'));

  /**
   * The test house with its rooms told apart: 101 has NetFloorArea 11.5 and lies in the zone BOA; 201 has no quantities (its box is
   * 4 by 3 m seen from above) and the property Areatyp BIA; a room of the kind GFA on Plan 1 with GrossFloorArea 40; an external
   * room on Plan 2 with NetFloorArea 6; and Plan 2's GrossPlannedArea 35.
   */
  function areaHouse(drawn = false) {
    const fixtures = D.require('tests/fixtures/ifc');
    const text = fixtures.ifcText({ walls: 2, spaces: true });
    const room = (name) => { const m = text.match(new RegExp(`#(\\d+)=IFCSPACE\\('[^']+',#(\\d+),'${name}',\\$,\\$,#(\\d+),#(\\d+),`)); return { id: m[1], owner: m[2], place: m[3], shape: m[4] }; };
    const r1 = room('101'); const r2 = room('201'); const o = r1.owner;
    const storeys = Array.from(text.matchAll(/#(\d+)=IFCBUILDINGSTOREY\('[^']+',#\d+,'(Plan \d)'/g)).map((m) => ({ id: m[1], name: m[2] }));
    const s1 = storeys.find((s) => s.name === 'Plan 1').id; const s2 = storeys.find((s) => s.name === 'Plan 2').id;
    const g = (n) => `0Areor0000000000000${String(n).padStart(3, '0')}`;
    const extra = [
      `#99001=IFCQUANTITYAREA('NetFloorArea',$,$,11.5,$);`,
      `#99002=IFCELEMENTQUANTITY('${g(1)}',#${o},'Qto_SpaceBaseQuantities',$,$,(#99001));`,
      `#99003=IFCRELDEFINESBYPROPERTIES('${g(2)}',#${o},$,$,(#${r1.id}),#99002);`,
      `#99004=IFCZONE('${g(3)}',#${o},'BOA',$,$,'Lägenhet 1101');`,
      `#99005=IFCRELASSIGNSTOGROUP('${g(4)}',#${o},$,$,(#${r1.id}),$,#99004);`,
      `#99006=IFCPROPERTYSINGLEVALUE('Areatyp',$,IFCLABEL('BIA'),$);`,
      `#99007=IFCPROPERTYSET('${g(5)}',#${o},'Pset_Areor',$,(#99006));`,
      `#99008=IFCRELDEFINESBYPROPERTIES('${g(6)}',#${o},$,$,(#${r2.id}),#99007);`,
      `#99009=IFCSPACE('${g(7)}',#${o},'BTA 1',$,$,#${r1.place},#${r1.shape},$,.ELEMENT.,.GFA.,$);`,
      `#99010=IFCRELAGGREGATES('${g(8)}',#${o},$,$,#${s1},(#99009));`,
      ...(drawn ? [`#99011=IFCPROPERTYSINGLEVALUE('GrossPlannedArea',$,IFCAREAMEASURE(42.5),$);`, `#99012=IFCPROPERTYSET('${g(9)}',#${o},'Pset_SpaceCommon',$,(#99011));`]
        : [`#99011=IFCQUANTITYAREA('GrossFloorArea',$,$,40.,$);`, `#99012=IFCELEMENTQUANTITY('${g(9)}',#${o},'Qto_SpaceBaseQuantities',$,$,(#99011));`]),
      `#99013=IFCRELDEFINESBYPROPERTIES('${g(10)}',#${o},$,$,(#99009),#99012);`,
      `#99014=IFCSPACE('${g(11)}',#${o},'Balkong',$,$,#${r2.place},#${r2.shape},$,.ELEMENT.,.SPACE.,$);`,
      `#99015=IFCRELAGGREGATES('${g(12)}',#${o},$,$,#${s2},(#99014));`,
      `#99016=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);`,
      `#99017=IFCPROPERTYSET('${g(13)}',#${o},'Pset_SpaceCommon',$,(#99016));`,
      `#99018=IFCRELDEFINESBYPROPERTIES('${g(14)}',#${o},$,$,(#99014),#99017);`,
      `#99019=IFCQUANTITYAREA('NetFloorArea',$,$,6.,$);`,
      `#99020=IFCELEMENTQUANTITY('${g(15)}',#${o},'Qto_SpaceBaseQuantities',$,$,(#99019));`,
      `#99021=IFCRELDEFINESBYPROPERTIES('${g(16)}',#${o},$,$,(#99014),#99020);`,
      `#99022=IFCPROPERTYSINGLEVALUE('GrossPlannedArea',$,IFCAREAMEASURE(35.),$);`,
      `#99023=IFCPROPERTYSET('${g(17)}',#${o},'Pset_BuildingStoreyCommon',$,(#99022));`,
      `#99024=IFCRELDEFINESBYPROPERTIES('${g(18)}',#${o},$,$,(#${s2}),#99023);`,
    ];
    const out = text.replace('ENDSEC;\nEND-ISO-10303-21;', extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;');
    return new File([out.replace(/Lägenhet/, 'L\\X2\\00E4\\X0\\genhet')], 'areahuset.ifc');
  }

  test('areas: the categories a name stands for, Swedish and Norwegian', async (assert) => {
    const a = await areasMod();
    assert.deepEqual(['BOA', 'Lägenhet BOA', 'boarea', 'Biyta', 'LOA 2', 'OPA', 'BRA', 'BRA-i', 'bra-e', 'Kök', 'BOAT', ''].map(a.categoryOf),
      ['BOA', 'BOA', 'BOA', 'BIA', 'LOA', 'OPA', 'BRA', 'BRA-i', 'BRA-e', '', '', '']);
    return 'ok';
  });

  test('areas: a gross area drawn with Bruttoarea counts by its GrossPlannedArea (P-430)', async (assert) => {
    const a = await areasMod(); const datasets = D.require('data/datasets');
    const ds = await D.require('io/import').run(areaHouse(true), { format: 'model' }, null, 'Bruttohuset');
    try {
      const got = await a.areasOf(ds.id);
      const room = got.rooms.find((r) => r.name === 'BTA 1'); const storey = got.storeys.find((s) => s.name === 'Plan 1');
      assert.deepEqual([room.net, room.from, storey.bta, storey.btaFrom, storey.nta], [42.5, 'GrossPlannedArea', 42.5, 'gfa', 11.5]);
      return 'ok';
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 60000);

  test('areas: the summary has the building area and the same numbers as the site plan\'s box, says where each is from, and becomes a CSV (P-225)', async (assert) => {
    await D.ensure(['draw', 'analysera', 'kontrollera']); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const was = country.choice(); const tables = D.require('analysis/model-tables'); const sp = D.require('data/site-plan'); const made = [];
    const n = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    try {
      await country.set('NO'); assert.ok(!tables.areaWays().includes('summary'), 'SS 21054 is Swedish'); await country.set('SE'); assert.ok(tables.areaWays().includes('summary'));
      const ds = await D.require('io/import').run(areaHouse(), { format: 'model' }, null, 'Summahuset'); made.push(ds.id); const table = await tables.areasTable(ds.id, 'summary');
      assert.deepEqual(table.columns.map((/** @type {any} */ c) => c.name), ['matt', 'vaning', 'area_m2', 'area_ur']); const row = (/** @type {string} */ key) => table.rows.find((/** @type {any[]} */ r) => r[0] === t('areas.sum.' + key)); assert.ok(row('bya')[2] > 0 && row('bta')[2] > 0, JSON.stringify(table.rows));
      const building = await D.require('ui/kinds/plan-check-card').buildingOf(ds.id, '', { own: true }); const open = await D.require('data/plan-meter').openAreaOf(ds.id);
      const box = sp.sheetOf({ building, open, facts: { model: 'S', file: 's.ifc', sha256: '', date: '2027-01-02' } }).site.sections[0].lines; const storeys = table.rows.filter((/** @type {any[]} */ r) => r[0] === t('areas.sum.storey') && r[2] !== null);
      assert.deepEqual([box[0], box[1]], [t('siteplan.bya', { value: n(row('bya')[2]) }), t('siteplan.bta', { value: n(row('bta')[2]), above: n(row('above')[2]) })], 'the same numbers'); assert.ok(storeys.length && storeys.every((/** @type {any[]} */ r) => box.some((x) => x.startsWith(`${r[1]}: ${n(r[2])} m²`))), box.join(' | '));
      assert.equal(row('opa')[2], 6, 'the balcony'); assert.ok(box.includes(t('siteplan.opa.value', { value: n(6), n: 1 })), box.join(' | ')); assert.ok(table.rows.every((/** @type {any[]} */ r) => r[3]), 'each says where it is from'); assert.ok(table.note.includes('SS 21054'), table.note); assert.ok(!/(areas|siteplan)\.\w/.test(JSON.stringify(table)), 'every text is there');
      const kept = await datasets.create({ name: 'Summa', columns: table.columns, rows: table.rows }); made.push(kept.id); const file = await D.require('io/export').exportDataset(kept.id, 'csv', {}); const csv = await file.blob.text(); assert.ok(csv.includes('BYA') && csv.trim().split(/\r?\n/).length === table.rows.length + 1, csv);
    } finally { await country.set(was); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('areas: rooms with their floor areas and categories, and the storeys\' BTA, NTA and categories, in Analysera too', async (assert) => {
    const a = await areasMod();
    const datasets = D.require('data/datasets');
    let ds = null;
    try {
      ds = await D.require('io/import').run(areaHouse(), { format: 'model' }, null, 'Areahuset');
      const got = await a.areasOf(ds.id);
      const by = (name) => got.rooms.find((r) => r.name === name);
      assert.deepEqual([by('101').net, by('101').from, by('101').category, by('101').categoryFrom, by('101').longName], [11.5, 'NetFloorArea', 'BOA', 'zone', 'Kök']);
      assert.deepEqual([by('201').net, by('201').from, by('201').category, by('201').categoryFrom], [12, 'geometry', 'BIA', 'property'], 'measured on its 4 × 3 m box');
      assert.deepEqual([by('BTA 1').kind, by('BTA 1').gross], ['GFA', 40]);
      assert.deepEqual([by('Balkong').external, by('Balkong').category, by('Balkong').categoryFrom, by('Balkong').net], [true, 'OPA', 'external', 6]);
      assert.deepEqual(got.categories, ['BOA', 'BIA', 'OPA']);
      const plan = (name) => got.storeys.find((s) => s.name === name);
      assert.deepEqual([plan('Plan 1').bta, plan('Plan 1').btaFrom, plan('Plan 1').nta, plan('Plan 1').categories], [40, 'gfa', 11.5, { BOA: 11.5, BIA: 0, OPA: 0 }], 'the GFA room is the gross area, not a room');
      assert.deepEqual([plan('Plan 2').bta, plan('Plan 2').btaFrom, plan('Plan 2').nta, plan('Plan 2').categories], [35, 'planned', 12, { BOA: 0, BIA: 12, OPA: 6 }], 'the external room is no part of NTA');
      const table = a.tableOf(got, 'storeys', t);
      assert.deepEqual(table.columns.map((c) => c.name), ['vaning', 'bta_m2', 'bta_ur', 'nta_m2', 'boa_m2', 'bia_m2', 'opa_m2']);
      assert.deepEqual(table.rows[table.rows.length - 1], [t('areas.total'), 75, '', 23.5, 11.5, 12, 6], 'the whole building');
      assert.equal(a.tableOf(got, 'rooms', t).rows.length, 4, 'a row per room');

      // Analysera's tab: per storey, then per room.
      const root = document.createElement('div');
      root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
      document.body.appendChild(root);
      try {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root);
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
        shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'areas' } });
        shell.activate('analysera');
        await waitFor(() => root.querySelector('[data-model-result="areas"]'), 30000, 'the areas per storey');
        assert.ok(root.textContent.includes(t('areas.note', { n: 4 })), 'the note says where the numbers come from');
        const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-areas-by]'), 5000, 'Visa'));
        pick.value = 'rooms'; pick.dispatchEvent(new Event('change'));
        await waitFor(() => { const tb = /** @type {any} */ (root.querySelector('[data-model-result="areas"] dm-table')); return tb && tb.columns.some((x) => x.key === 'kategori_ur'); }, 30000, 'per room');
      } finally { root.remove(); }
      return 'ok';
    } finally { if (ds) await datasets.remove(ds.id).catch(() => {}); }
  }, 120000);
})();
