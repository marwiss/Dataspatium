// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the walk of 2026-12-24 found in plans of other countries, their 3D view, the comparison of versions and the plan's drawing
 * (P-2182: G650, G651, G653–G657 and G660–G667). Every plan, service and terrain here is made up; no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('planBuildings');
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const box = (x, y, d) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });

  test('mends g650: only a letter before a number makes it an index, so a plan\'s number is written as it is (G650)', (assert) => {
    const pg = D.require('data/plan-geometry');
    assert.deepEqual(['2024-05', '+12', 'e1', 'B1', 'GATA12', '(C2)'].map((c) => pg.subscript(c)), ['2024-05', '+12', 'e₁', 'B₁', 'GATA₁₂', '(C₂)']);
    const rows = [{ objekttyp: 'planomrade', beteckning: 'DP24', formulering: 'Planen' }, { objekttyp: 'anvandning', beteckning: 'B1', formulering: 'Bostäder' }];
    const codes = pg.designations(rows); assert.deepEqual(rows.map((r) => codes.get(r)), ['DP24', 'B₁']);
    return 'ok';
  });

  test('mends g650: the preview of fetched rows writes ids and codes as they are (G651)', async (assert) => {
    await D.ensure(['api']); const view = D.require('ui/api/api-view');
    assert.deepEqual(['planid', 'plannr', 'plantype', 'objektkode', 'areal', 'antal'].map((c) => view.isCode(c)), [true, true, true, true, false, false]);
    return 'ok';
  });

  test('mends g650: a Norwegian plan\'s codes for its kind and status have names, its date dashes and its format a text (G656)', (assert) => {
    const nordic = D.require('data/plan-nordic'); const basis = D.require('data/plan-basis');
    const read = (status, day) => nordic.fromNorwegianTables([{ name: 'RpOmråde', crs: 'EPSG:25832', columns: ['lokalid', 'planid', 'plannavn', 'plantype', 'planstatus', 'ikrafttredelsesdato', 'kommunenummer', 'geometry'],
      rows: [['p', '101', 'Prøvetun', '35', status, day, '9999', JSON.stringify(box(300000, 6700000, 100))]] }]).plan;
    const plan = read('3', '20250915'); assert.deepEqual([plan.typ, plan.status, plan.datumLagakraft], ['Detaljregulering', 'Endelig vedtatt arealplan', '2025-09-15'], JSON.stringify(plan));
    assert.deepEqual([read('Vedtatt', '2025-09-15').status, read('99', '').status], ['Vedtatt', '99'], 'a name stays, and an unknown code is written as it is');
    assert.deepEqual(['2', '3', '4', '5'].map((s) => basis.notInForce(read(s, '').status, '')), ['forslag', '', 'upphord', 'upphord']);
    for (const kind of ['reguleringsplan', 'kommuneplan']) for (const how of ['sosi', 'gml']) assert.ok(!t(`plan.format.${kind}-${how}`).startsWith('plan.format.'), kind + how);
    return 'ok';
  });

  test('mends g650: Mät in 3D tells where the ground comes from, and names no Swedish height system or rule for a plan of another country (G653–G655)', async (assert) => {
    await D.ensure(['bearbeta']); const geo = D.require('data/geo'); const saves = [];
    const hd = { base: null, heightsAt: async (/** @type {any[]} */ list) => list.map(() => 12), setMarks() {}, measure: (/** @type {any} */ _fn) => {}, buildings: () => [{ name: 'Huset', ring: [] }], groundAt: () => 0, grid: { toLocal: () => [0, 0] }, allowedAt: () => [] };
    const make = (own) => D.require('ui/bearbeta/plan-measure-3d').create({ ui: { toast: { show: (m) => saves.push(m) } } }, { handle: () => hd, grid: () => (own ? 25832 : 3006), name: () => 'Prov', source: () => ({ own, name: own ? 'Terreng' : '' }) });
    const ring = [[10.9, 59.2], [10.901, 59.2], [10.901, 59.201], [10.9, 59.201], [10.9, 59.2]];
    for (const own of [true, false]) {
      hd.base = null; const m = make(own); const el = m.block(); document.body.appendChild(el);
      try {
        assert.ok(el.querySelector('[data-measure3d-terrain]').textContent.includes(t(own ? 'plan.3d.terrain.own' : 'plan.3d.terrain')), 'the button by its own name');
        hd.base = 0; m.viewDrawn(); m.start('rise');
        assert.deepEqual(Array.from(el.querySelectorAll('[data-measure3d-mode]')).filter((b) => b.querySelector('button').getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('data-measure3d-mode')), ['rise'], 'the tool at work is marked');
        await m.building({ name: 'Huset', ring }); const said = el.textContent + Array.from(el.querySelectorAll('[data-tip]')).map((x) => x.getAttribute('data-tip')).join(' ');
        assert.deepEqual([/Lantm.teriet|RH 2000/.test(said), said.includes('PBF'), said.includes('Terreng')], own ? [false, false, true] : [true, true, false], said);
      } finally { m.destroy(); el.remove(); }
    }
    // The profile saved is in the plan's own grid, and its axis does not say RH 2000.
    const m = make(true); const el = m.block(); document.body.appendChild(el); const profile = D.require('viz/profile'); const real = profile.save; let got = null;
    try {
      profile.save = async (...a) => { got = a; return { dataset: { name: 'x', id: 'x' }, chart: { id: 'x' } }; };
      let click = /** @type {any} */ (null); hd.measure = (fn) => { click = fn; }; const pts = [[10.9, 59.2], [10.902, 59.2]];
      m.start('profile'); for (const ll of pts) click({ on: 'ground', ll, local: [0, 0, 0] });
      await m.compute(); await m.saveProfile();
      const want = geo.fromWgs84(pts[0][0], pts[0][1], 25832);
      assert.ok(got && Math.abs(got[1][0][3] - want[0]) < 0.1 && got[1][0][3] > 0 && got[4] === t('profile.axis.height.own'), JSON.stringify([got && got[1][0], want, got && got[4]]));
    } finally { profile.save = real; m.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('mends g650: with no plan tried the check says that the workspace lacks one, not that the model has nothing (G662)', async (assert) => {
    await D.ensure(['kontrollera']); const quality = D.require('docgen/model-quality');
    assert.equal(quality.outcome('plan-check', { state: 'empty', count: 0, tried: 0, lacks: 'plan' }).text, t('modelquality.empty.plan'));
    assert.equal(quality.outcome('plan-check', { state: 'empty', count: 0, tried: 0 }).text, t('modelquality.empty'));
    return 'ok';
  });

  test('mends g650: a building tried against plan- og bygningsloven is shown in the Norwegian plan it stands in, as one tried against a Swedish plan is (G661)', async (assert) => {
    await D.ensure(['kontrollera']); const datasets = D.require('data/datasets'); const plan = D.require('data/plan'); const geo = D.require('data/geo'); const made = [];
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }).replace('ENDSEC;\nEND-ISO-10303-21;', "#990001=IFCPROJECTEDCRS('EPSG:25832',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,600010.,6600010.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;");
    const area = (x, y, d) => JSON.stringify(geo.toWgs84(box(x, y, d), 'EPSG:25832'));
    const planOf = async (name, x) => { const p = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows([{ objektid: 'p', objekttyp: 'planomrade', geometri: area(x, 6599950, 200) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B1', formulering: 'Bolig', geometri: area(x, 6599950, 200) }], plan.DP_COLUMNS), meta: { plan: { slag: 'detaljplan', land: 'NO', namn: name, crs: 'EPSG:25832' } } }); made.push(p.id); return p.id; };
    let el = /** @type {any} */ (null);
    try {
      const model = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Hus ved plan'); made.push(model.id);
      const here = await planOf('Prøvetun', 599950); await planOf('Lenger bort', 601000);
      let state = /** @type {any} */ ({ datasets: await Promise.all(made.map((id) => datasets.get(id))) });
      const store = { get: () => state, set: (/** @type {any} */ o) => { state = Object.assign({}, state, o); } };
      el = D.require('ui/kinds/norway-check-card').card({ store, ui: { button: D.require('ui/basic').button } }, await datasets.get(model.id)); document.body.appendChild(el);
      await el.check.run();
      const kept = state.planBuildings || []; assert.deepEqual(kept.map((/** @type {any} */ b) => [b.planId, b.modelId, b.name]), [[here, model.id, 'Hus ved plan']], el.textContent);
      assert.ok(kept[0].ring.length >= 4 && Math.abs(kept[0].ring[0][0] - 10.76) < 0.5 && kept[0].height > 5 && kept[0].failed === kept[0].fails.length > 0, JSON.stringify(kept[0]));
    } finally { if (el) el.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('mends g650: the plan sheet\'s texts name the place where the plan\'s map is drawn now (G689)', (assert) => {
    assert.ok(t('plan.sheet.form.view.help').includes(t('mode.rita')), t('plan.sheet.form.view.help')); assert.ok(!t('plan.sheet.form.basemap.shown').includes(t('mode.bearbeta')), t('plan.sheet.form.basemap.shown'));
    return 'ok';
  });

  test('mends g650: a house sunk in the ground is said once in the Norwegian card, over the findings, and its boxes to tick are large enough on a narrow screen (P-2187)', async (assert) => {
    await D.ensure(['kontrollera']); const datasets = D.require('data/datasets'); const meter = D.require('data/plan-meter'); const real = meter.groundsOf; let id = ''; let el = /** @type {any} */ (null);
    // The ground just over the top of the walls and floors, and the roof over it.
    meter.groundsOf = (/** @type {any} */ base) => { let z = -Infinity; for (const p of base.parts) if (!p.roof && /Wall|Slab|Floor/i.test(String(p.kind))) for (let i = 2; i < p.tris.length; i += 3) z = Math.max(z, p.tris[i]); z += 0.05 + (Number(base.place.z0) || 0); return { groundAt: () => z, finished: true }; };
    try {
      const model = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({ style: true, map: [511600, 6570600] })], 'hus.ifc'), { format: 'model' }, null, 'Hus under marken'); id = model.id;
      const state = { datasets: [await datasets.get(id)] }; el = D.require('ui/kinds/norway-check-card').card({ store: { get: () => state, set() {} }, ui: { button: D.require('ui/basic').button } }, state.datasets[0]); document.body.appendChild(el); await el.check.run();
      assert.equal((el.textContent || '').split(t('norway.assume.sunk')).length - 1, 1, 'said once: ' + el.textContent); const note = el.querySelector('[data-norway-sunk]'); const first = el.querySelector('[data-norway-finding]');
      // No height is given or passes there, and the note says what to do (P-2319).
      const height = el.querySelector('[data-norway-finding="height"]'); assert.ok(height && height.getAttribute('data-status') === 'unknown' && !/\d\s?m \(/.test(height.querySelector('ul').textContent) && /Placera på kartan/.test(note.textContent) && !height.textContent.includes(t('norway.assume.ground.finished')), height && height.textContent);
      assert.ok(note && first && !!(note.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING), 'over the findings');
      const box = D.require('ui/base').h('table', { class: 'dm-check-table' }, D.require('ui/base').h('tr', null, D.require('ui/base').h('td', null, D.require('ui/base').h('input', { type: 'checkbox' })))); el.append(box); const size = box.querySelector('input').getBoundingClientRect();
      if (matchMedia('(max-width: 1099px), (pointer: coarse)').matches) assert.ok(size.width >= 24 && size.height >= 24, `${size.width} × ${size.height}`);
    } finally { meter.groundsOf = real; if (el) el.remove(); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('mends g650: the model description says how many parts only have a new GlobalId since the version compared with (P-2141)', async (assert) => {
    await D.ensure(['kontrollera', 'docgen']); const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const made = [];
    const text = D.require('tests/fixtures/drawing-house').ifcText({}); const lamp = /** @type {any} */ (/=IFCLIGHTFIXTURE\('([^']{22})',\$,'Lampa 2'/.exec(text))[1];
    try {
      const run = async (/** @type {string} */ s, /** @type {string} */ name) => { const m = await importer.run(new File([s], 'hus.ifc'), { format: 'model' }, null, name); made.push(m.id); return m.id; };
      const old = await run(text, 'Huset förut'); const now = await run(text.replace(lamp, '0NyLampa00000000000001'), 'Huset nu');
      const revisedOf = D.require('docgen/model-description').revisedOf; const got = await revisedOf(now, { datasetId: old }, []);
      assert.deepEqual([got.nya, got.andrade, got.borttagna, got.nyttid], ['0', '0', '0', t('modeldesc.anew', { n: '1' })], JSON.stringify(got));
      assert.equal((await revisedOf(old, { datasetId: old }, [])).nyttid, '', 'nothing said without one');
      assert.ok(t('doc.builtin.modellbeskrivning.body').includes('{{andrat.nyttid}}'), 'in the document');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('mends g650: every kind of change has a dot in its own colour (G664)', async (assert) => {
    const { h } = D.require('ui/base'); const el = h('div', null, ['removed', 'changed', 'added', 'shared'].map((k) => h('div', { 'data-compare-kind': k }, h('button', { type: 'button', text: k })))); document.body.appendChild(el);
    try {
      const seen = Array.from(el.querySelectorAll('button')).map((b) => getComputedStyle(b, '::before').backgroundColor);
      assert.ok(seen.every((c) => c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') && new Set(seen).size === 4, seen.join(' | '));
    } finally { el.remove(); }
    return 'ok';
  });

  test('mends g650: the proposals in an old plan are counted and gone through also when the notes are read anew each time (G668)', async (assert) => {
    const panel = await D.ensure(['bearbeta', 'plan'], () => D.require('ui/bearbeta/plan-proposals')); const { t } = D.require('ui/i18n');
    const sheet = { dataset: 'x', file: 'karta.png', kind: 'image', raster: true, pixel: 0.1, pairs: [], transform: 'similarity', crs: 3006 }; const key = D.require('data/plan-scan').keyOf(sheet);
    const area = (id, k) => ({ id, rings: [[[k, 0], [k + 9, 0], [k + 9, 9], [k, 9]]], area: 81, colour: '', seen: 1, sign: '', texts: [] });
    const notes = JSON.stringify({ scans: [sheet], found: [{ key, day: '2026-12-24', lines: 'all', areas: [area('a1', 0), area('a2', 20), area('a3', 40)] }], provisions: [] });
    const made = panel.create({ ui: D.require('ui/basic'), shell: { log() {} }, store: { get: () => ({ datasets: [] }) } }, { ds: () => ({ id: 'p' }), notes: () => JSON.parse(notes), rows: () => [], map: () => null, before() {}, hinted() {}, reload: async () => {} });
    document.body.append(made.show(true)); const q = (sel) => /** @type {any} */ (made.el.querySelector(sel)); const at = () => [q('[data-planfind-one]').getAttribute('data-planfind-one'), q('[data-planfind-one] strong').textContent];
    const go = (way) => { q(`[data-planfind-${way}] button`).click(); return at(); }; const said = (n) => t('planfind.one', { n, all: 3 });
    try { assert.deepEqual([at(), go('next'), go('next'), go('next'), go('prev')], [['a1', said(1)], ['a2', said(2)], ['a3', said(3)], ['a1', said(1)], ['a3', said(3)]]); } finally { made.destroy(); made.el.remove(); }
    return 'ok';
  });
})();
