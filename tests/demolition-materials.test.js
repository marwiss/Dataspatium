// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is torn down by the materials of the Finnish regulation 1089/2024 (P-2133): the thirteen kinds in its order, which a material goes to and when it is left to
 * the person, the sums with what is not weighed, and the table on the card Redo för loggboken, in Finland alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['draw', 'kontrollera', 'analysera', 'import']); const g = (n) => '0Dem' + String(n).padStart(18, '0');

  test('demolition materials: a material goes to a kind only when its words say so, and what may be of several or says nothing is left to the person', async (assert) => {
    await load(); const d = D.require('data/demolition-materials'); const has = D.require('ui/i18n').has; assert.equal(d.KINDS.length, 13); for (const k of [...d.KINDS, d.ASBESTOS, 'unknown']) assert.ok(has('demolition.kind.' + k), k);
    const kind = (name, category = '', cls = 'IfcWall', more = {}) => { const x = d.kindOf(Object.assign({ name, category, hasMaterial: true }, more), cls); return x.kind || x.why; };
    const says = { 'Betong C30/37': 'concrete', Tegel: 'brick', 'Kakel vit': 'ceramic', Asfaltti: 'asphalt', Takpapp: 'bitumen', Gipsskiva: 'gypsum', Limträ: 'wood', 'Stål S355': 'metal', Glas: 'glass', PVC: 'plastic', Mineralull: 'insulation', Glasull: 'insulation', 'Träfiberisolering': 'insulation', 'EPS-isolering': 'insulation', 'Blandat material': 'mixed', 'Sekalainen materiaali': 'mixed', 'Asbestcement': 'asbestos', Eternit: 'asbestos',
      Cellplast: 'several', EPS: 'several', 'Gips på stålregel': 'several', Granit: 'none', Linoleum: 'none', Glasfiberväv: 'none', Lättklinker: 'none', X: 'none' };
    assert.deepEqual(Object.fromEntries(Object.keys(says).map((n) => [n, kind(n)])), says); assert.deepEqual([kind('B200', 'concrete'), kind('Tegel', 'block'), kind('Vit', 'metal')], ['concrete', 'brick', 'metal'], 'the category first, then the name');
    const german = { 'Stahlbeton C30/37': 'concrete', Betonstahl: 'metal', Mauerziegel: 'brick', Fliesen: 'ceramic', Gussasphalt: 'asphalt', Dachpappe: 'bitumen', Gipskarton: 'gypsum', Brettschichtholz: 'wood', Spanplatte: 'wood', Baustahl: 'metal', Kupferrohr: 'metal', Blei: 'metal', Isolierverglasung: 'glass', Isolierglas: 'glass', Kunststoff: 'plastic', Mineralwolle: 'insulation', 'Steinwolldämmung': 'insulation', 'Holzfaserdämmplatte': 'insulation', 'Gemischtes Material': 'mixed', Asbestzement: 'asbestos',
      Styropor: 'several', 'Holz und Stahl': 'several', Faserzement: 'none', Glasfasergewebe: 'none', Mineralplatte: 'none', Mauerwerk: 'none', Unbekannt: 'none' };
    assert.deepEqual(Object.fromEntries(Object.keys(german).map((n) => [n, kind(n)])), german, 'and in German');
    assert.deepEqual([kind('Plast', '', 'IfcLightFixture'), kind('', '', 'IfcOutlet', { hasMaterial: false }), kind('', '', 'IfcWall', { hasMaterial: false }), kind('Betong', '', 'IfcWall', { hazards: [{ name: 'RiskType', value: 'ASBESTOSEFFECTS' }] }), kind('Betong', '', 'IfcWall', { hazards: [{ name: 'ContainsPCB', value: 'true' }] })], ['electric', 'electric', 'nomaterial', 'asbestos', 'concrete']);
    return 'ok';
  });

  test('demolition materials: the sums are those of what falls, a part with its whole, and what is not weighed is never nothing', async (assert) => {
    await load(); const d = D.require('data/demolition-materials'); const e = (id, typ, parent = null) => ({ id, typ, parent }); const r = (id, name, mass) => ({ id, name, materialCategory: '', hasMaterial: !!name, hazards: [], mass });
    const built = { elements: [e(1, 'IfcWall'), e(2, 'IfcWall'), e(3, 'IfcDoor'), e(4, 'IfcRoof'), e(5, 'IfcSlab', 4), e(6, 'IfcWall'), e(7, 'IfcBeam')], rows: [r(1, 'Betong', 1000), r(1, 'Mineralull', null), r(2, 'Betong', 500), r(3, 'Trä', null), r(5, 'Betong', 250.04), r(6, 'Cellplast', 3)] };
    const got = d.sumsOf(built, new Set([1, 3, 4, 6, 7])); const by = Object.fromEntries(got.sums.map((s) => [s.kind || 'unknown', [s.elements, s.mass, s.noMass]])); assert.equal(got.sums.length, 14, 'all thirteen and what is not sorted');
    assert.deepEqual([by.concrete, by.insulation, by.wood, by.brick, by.unknown], [[2, 1250.04, 0], [1, null, 1], [1, null, 1], [0, null, 0], [2, 3, 1]]); assert.deepEqual([got.left, got.unweighed.map((x) => x.id), got.unsorted.map((x) => x.id)], [1, [1, 7], [6, 7]], 'the door is told apart'); assert.ok(got.unsorted[0].text.includes(t('demolition.kind.plastic')) && got.unsorted[0].text.includes(t('demolition.kind.insulation')));
    const table = d.table(got.sums); assert.deepEqual([table.rows[0], table.rows[1].slice(1), table.rows[13].slice(0, 2)], [[t('demolition.kind.concrete'), '1 §', 2, 1250, 0], ['1 §', 0, null, 0], [t('demolition.kind.unknown'), null]]); assert.ok(table.rows.every((x) => x.length === table.columns.length));
    return 'ok';
  });

  test('demolition materials: the card has the table with its source in Finland alone, and it becomes a dataset', async (assert) => {
    await load(); const { waitFor } = D.require('tests/strip-fixture'); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const was = country.choice(); const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const walls = [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
    const lines = ["#90001=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);", `#90002=IFCPROPERTYSET('${g(2)}',$,'Pset_WallCommon',$,(#90001));`, `#90003=IFCRELDEFINESBYPROPERTIES('${g(3)}',$,$,$,(#${walls[0]}),#90002);`]; const file = new File([text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO')], 'riv.ifc');
    let card = /** @type {any} */ (null); const made = /** @type {string[]} */ ([]); try {
      const ds = await D.require('io/import').run(file, { format: 'model' }, null, 'Rivhus'); made.push(ds.id); await country.set('FI'); const check = D.require('analysis/logbook-check'); const fi = await check.run(ds.id); const kinds = Object.fromEntries(fi.materials.sums.filter((s) => s.elements).map((s) => [s.kind, s.elements])); assert.deepEqual(kinds, { concrete: 1, insulation: 1 }, 'the layers of the wall');
      assert.deepEqual(['W09', 'W10'].map((id) => { const c = fi.checks.find((x) => x.id === id); return [c.status, c.ids]; }), [['pass', []], ['fail', [walls[0]]]]); const toasts = /** @type {any[]} */ ([]);
      const ctx = { ui: { button: D.require('ui/basic').button, toast: { show: (x, o) => toasts.push([x, o.kind]) } }, shell: { log() {} }, store: {} }; card = D.require('ui/kinds/logbook-card').create(ctx, ds); document.body.append(card.el); await card.run(); assert.equal(card.state.error, '');
      const q = (sel) => /** @type {any} */ (card.el.querySelector(sel)); assert.equal(card.el.querySelectorAll('[data-logcheck-kind]').length, 13); assert.equal(q('[data-logcheck-kind="concrete"]').children[2].textContent, t('demolition.unknown')); assert.ok(q('[data-logcheck-kinds] a').href.startsWith('https://www.finlex.fi/')); assert.ok(!/demolition\.|undefined|NaN/.test(card.el.textContent), card.el.textContent);
      card.el.style.width = '220px'; assert.ok(q('[data-logcheck-kinds]').scrollWidth <= q('[data-logcheck-kinds]').clientWidth + 1, 'the table scrolls by itself in a narrow inspector'); card.el.style.width = '';
      const before = (await datasets.list()).map((x) => x.id); q('[data-logcheck-table] button').click(); await waitFor(() => toasts.length, 10000, 'the table'); assert.equal(toasts[0][1], 'ok', toasts[0][0]); const table = (await datasets.list()).find((x) => !before.includes(x.id)); made.push(table.id); assert.equal(Number((await (await datasets.ensureOpen(table.id)).engine.exec('select count(*) from data'))[0].values[0][0]), 13);
      await country.set('SE'); const se = await check.run(ds.id); assert.ok(!se.materials && !se.checks.some((c) => c.id === 'W09')); await card.run(); assert.ok(!q('[data-logcheck-kinds]'));
    } finally { if (card) card.el.remove(); await country.set(was); for (const id of made) await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);
})();
