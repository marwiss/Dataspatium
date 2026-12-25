// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the system tree, the colours by system and the designations of installations in pure IFC (P-1607): Struktur's systems with
 * their plain words and what is in none (data/model-structure), Färga efter system (data/model-status, viz/kept-views), the names and the
 * proposed Tags (data/system-names) on the card Beteckningar och system, and Ändra … that names and classifies a system
 * (ui/bearbeta/structure-change). With Python (`?python=1`) the core writes them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + fn); await new Promise((r) => setTimeout(r, 40)); } };
  const text = (/** @type {any} */ o = {}) => D.require('tests/fixtures/systems').text(o);
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const read = (/** @type {string} */ s) => D.require('data/ifc-step').structures(new TextEncoder().encode(s));
  const load = (/** @type {string} */ s, /** @type {string} */ name) => D.require('io/import').run(new File([s], name + '.ifc'), { format: 'model' }, null, name);
  const rowsOf = () => D.require('tests/fixtures/systems').PARTS.map((/** @type {any} */ p) => ({ id: p[0], guid: 'g' + p[0], typ: /DUCT/.test(p[1]) ? 'IfcDuctSegment' : 'IfcPipeSegment', namn: p[2], tagg: p[3] })).concat([{ id: 5, guid: 'g5', typ: 'IfcWall', namn: 'V', tagg: 'D7' }]);

  test('system names: Struktur has the systems with their plain words, a system under its whole, and last the parts in none (P-1607)', async (assert) => {
    const ms = D.require('data/model-structure'); const r = await read(text()); const tree = ms.treeOf(r, 'systems'); const last = tree.roots[tree.roots.length - 1];
    assert.deepEqual(tree.roots.map((n) => [n.n, n.l || '', n.p || '', ms.elementsUnder(tree, n.key).length]), [['KV1', '', 'DOMESTICCOLDWATER', 2], ['LB01', 'Luftbehandling', 'VENTILATION', 5], [D.require('ui/i18n').t('model.structure.systems.outside'), '', '', 3]]);
    assert.deepEqual([last.key, last.children.map((n) => n.n), tree.roots[1].children.find((n) => n.n === 'LB01-T').l], [ms.OUTSIDE, ['Kanal utan system', 'Lampa 1', 'Lampa 2'], 'Tilluft']);
    assert.equal(ms.kindWords('IfcBuildingSystem', 'LOADBEARING'), D.require('ui/i18n').t('model.structure.system.LOADBEARING') + ' (LOADBEARING)'); assert.deepEqual([ms.kindWords('IfcDistributionSystem', 'VACUUM'), ms.kindWords('IfcWall', '')], ['VACUUM', '']); assert.deepEqual(ms.search(tree, 'tilluft').matches.length, 1, 'found by its plain words'); assert.ok(!ms.treeOf(r, 'types').byKey.has(ms.OUTSIDE));
    // The files drawn together have one row for what is in no system.
    const both = D.require('data/federation').mergeStructures([{ slot: 0, name: 'A', read: r }, { slot: 1, name: 'B', read: r }]); const two = ms.treeOf(both, 'systems');
    assert.equal(ms.elementsUnder(two, ms.OUTSIDE).length, 6);
    return 'ok';
  });

  test('system names: the names, the classes and what lacks them are read from the systems and the types, and Tags are proposed as system-type-number (P-1607)', async (assert) => {
    await ready(['kontrollera']); const names = D.require('data/system-names'); const found = names.of(await read(text()), rowsOf());
    assert.deepEqual(found.systems.map((x) => [x.name, x.long, x.kind, x.n, x.classes]), [['KV1', '', 'DOMESTICCOLDWATER', 2, []], ['LB01', 'Luftbehandling', 'VENTILATION', 5, ['Projektets lista: L1 Luft']], ['LB01-T', 'Tilluft', 'VENTILATION', 2, []]]);
    assert.deepEqual(found.types.map((x) => [x.name, x.n, x.classes]), [['K1', 4, ['Projektets lista: L1.2 Kanaler']], ['K2', 2, []], ['R1', 1, []]]);
    assert.deepEqual([found.outside, found.untyped, found.duplicates.map((x) => [x.tag, x.elements.length]), found.findings, found.several], [1, 1, [['D7', 2]], 1, 2], 'the wall with the same Tag is no part of an installation');
    const some = names.suggest(found); assert.deepEqual([some.items.map((x) => [x.element.id, x.tag]), some.kept, some.unnamed], [[[98001, 'LB01-T-K1-002'], [98007, 'KV1-R1-001']].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), 3, 2], 'the most precise system, past the number there is');
    const all = names.suggest(found, { replace: true }); assert.deepEqual([all.items.map((x) => x.tag), all.kept], [['KV1-R1-001', 'LB01-K1-001', 'LB01-K2-001', 'LB01-K2-002', 'LB01-T-K1-002'], 0]);
    const twice = rowsOf().map((x) => (x.id === 98001 ? Object.assign({}, x, { tagg: 'LB01-T-K1-001' }) : x)); assert.deepEqual(names.suggest(names.of(await read(text()), twice)).items.filter((x) => x.tag.startsWith('LB01-T')).map((x) => x.tag), ['LB01-T-K1-002'], 'the second of two alike gets a number of its own');
    const bare = names.of(await read(text().replace("$,'LB01-T',", '$,$,').replace("$,'K2',", '$,$,')), rowsOf()); assert.deepEqual([bare.findings, names.suggest(bare, { replace: true }).unnamed], [3, 6], 'a system and a type without a name');
    assert.deepEqual(names.stepsOf(Array.from({ length: 501 }, (_x, i) => ({ element: { id: i + 1 }, tag: 'A-' + i }))).map((s) => [s.tool, s.args.items.length]), [['set_attributes', 500], ['set_attributes', 1]]);
    return 'ok';
  }, 60000);

  test('system names: a part of a whole has the whole\'s system in the tree, the colours and the names, unless it has one itself (P-1607)', async (assert) => {
    await ready(['kontrollera']); const ms = D.require('data/model-structure'); const s = text({ unit: true }); const r = await read(s); const [unit, fan, casing, sensor, damper] = [98400, 98401, 98402, 98403, 98404]; const nameOf = (/** @type {number} */ id) => { const x = ms.systemsIn(r).of.get(id); return x === undefined ? '' : r.nodes[x].n; };
    assert.deepEqual([unit, fan, casing, sensor, damper, 98006].map(nameOf), ['LB01', 'LB01', 'LB01', 'LB01', 'LB01-T', ''], 'aggregated, nested in what is aggregated, and one with a system of its own');
    const tree = ms.treeOf(r, 'systems'); const under = (/** @type {string} */ n) => ms.elementsUnder(tree, (/** @type {any} */ (Array.from(tree.byKey.values()).find((x) => x.n === n))).key); const all = [unit, fan, casing, sensor, damper]; const outside = ms.elementsUnder(tree, ms.OUTSIDE);
    assert.deepEqual([under('LB01').filter((x) => all.includes(x)), under('LB01-T').filter((x) => all.includes(x)), all.some((x) => outside.includes(x)), outside.length], [all, [damper], false, 3]);
    assert.deepEqual(tree.roots.find((n) => n.n === 'LB01').children.find((n) => n.n === 'Aggregat').children.map((n) => n.n), ['Casing', 'Fan'], 'under the whole they are parts of');
    const rows = rowsOf().concat([[unit, 'IfcUnitaryEquipment'], [fan, 'IfcFan'], [sensor, 'IfcSensor'], [damper, 'IfcDamper']].map(([id, typ]) => ({ id, guid: 'g' + id, typ, namn: '', tagg: '' }))); const found = D.require('data/system-names').of(r, rows);
    assert.deepEqual([found.outside, found.systems.map((x) => [x.name, x.n])], [1, [['KV1', 2], ['LB01', 9], ['LB01-T', 3]]]);
    const ds = await load(s, 'Huset med aggregat');
    try { const got = await D.require('data/model-status').systemsOf(ds.id); const at = new Map(got.pairs); 
      // The facts have the same parts, for the filter System and the designations after IEC 81346 (P-1653).
      const meta = await D.require('data/datasets').get(ds.id); const groups = meta.model.groups.filter((/** @type {any} */ g) => g.kind === 'system'); const lb = groups.find((/** @type {any} */ g) => g.name === 'LB01'); assert.deepEqual([all.filter((x) => lb.ids.includes(x)), lb.ids.length, lb.direct, groups.map((/** @type {any} */ g) => 'direct' in g)], [[unit, fan, casing, sensor], 9, 6, [false, true, false]]);
      const where = D.require('data/model').whereOf({ system: 'LB01' }, false, meta.model.groups); assert.equal((await (await D.require('data/datasets').ensureOpen(ds.id)).engine.exec('select count(*) from data' + where))[0].values[0][0], 9, 'the filter System');
      const designations = D.require('data/designations'); const said = designations.suggest(await designations.read(ds.id).then((/** @type {any} */ x) => x.rows), meta.model.groups).items; const of = (/** @type {number} */ id) => { const x = said.find((/** @type {any} */ y) => y.element.id === id); return x ? x.designation : ''; };
      assert.ok(/=LB01-/.test(of(fan)) && /=LB01-/.test(of(sensor)) && /=LB01T-/.test(of(damper)), JSON.stringify([fan, sensor, damper].map(of)));
      assert.deepEqual([[unit, fan, casing, sensor, damper].map((x) => at.get(x)), got.without.length, got.without.includes(98006)], [['LB01', 'LB01', 'LB01', 'LB01', 'LB01-T'], 3, true]); } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('system names: Färga efter system gives each part its most precise system and the parts in none a row of their own, in the view and in a kept view (P-1607)', async (assert) => {
    await ready(['draw']); const status = D.require('data/model-status'); const { t } = D.require('ui/i18n'); const ds = await load(text(), 'Huset med system'); const plain = await load(D.require('tests/fixtures/drawing-house').ifcText({}), 'Huset utan system');
    try {
      const meta = await D.require('data/datasets').get(ds.id); assert.deepEqual([status.hasSystems(meta), status.hasSystems(await D.require('data/datasets').get(plain.id))], [true, false]);
      const got = await status.bySystem([{ id: ds.id, idOf: (el) => el }]); assert.deepEqual(got.legend.map((l) => [l.value, l.n, !!l.missing]), [['LB01', 3, false], ['KV1', 2, false], ['LB01-T', 2, false], ['', 3, true]]);
      assert.deepEqual([got.groups[2].ids.slice().sort(), got.groups[3].ids.includes(98006)], [[98001, 98002], true]); const linked = await status.bySystem([{ id: ds.id, idOf: (el) => el }, { id: ds.id, idOf: (el) => 100000000 + el }]); assert.equal(linked.legend[0].n, 6);
      const ids = D.require('tests/fixtures/systems').PARTS.map((/** @type {any} */ p) => p[0]); const kept = await D.require('viz/kept-views').coloursOf(meta, 'system', [{ slot: 0, id: ds.id, name: 'Huset' }], ids);
      assert.deepEqual([kept.title, kept.legend.map((l) => l.word(new Set(ids)))], [t('modeldesc.colour.system'), ['LB01', 'KV1', 'LB01-T', t('model.color.system.missing')]]);
    } finally { for (const x of [ds, plain]) await D.require('data/datasets').remove(x.id); }
    return 'ok';
  }, 60000);

  test('system names: a file with more systems than its facts keep is still coloured by all of them, with the parts in none in their row (P-1639)', async (assert) => {
    await ready(['draw']); const status = D.require('data/model-status');
    const more = Array.from({ length: 205 }, (_x, i) => { const n = String(i).padStart(3, '0'); return `#${70000 + 2 * i}=IFCSYSTEM('0Many${n}System00000000',$,'X${n}',$,$);\n#${70001 + 2 * i}=IFCRELASSIGNSTOGROUP('0Many${n}Holds000000000',$,$,$,(#98001),$,#${70000 + 2 * i});`; }).join('\n');
    const base = text(); const at = base.lastIndexOf('ENDSEC;'); const ds = await load(base.slice(0, at) + more + '\n' + base.slice(at), 'Huset med många system');
    try {
      const got = await status.bySystem([{ id: ds.id, idOf: (/** @type {number} */ el) => el }]); const last = got.legend[got.legend.length - 1];
      assert.deepEqual([last.missing, last.n, got.groups[got.groups.length - 1].ids.includes(98006)], [true, 3, true]);
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('system names: the filter System and Krockar\'s conditions have every system of a file with more than 200, also when its facts were kept while they held 200', async (assert) => {
    await ready(['kontrollera', 'analysera']); const model = D.require('data/model'); const datasets = D.require('data/datasets');
    const more = Array.from({ length: 230 }, (_x, i) => { const n = String(i).padStart(3, '0'); return `#${70000 + 2 * i}=IFCSYSTEM('0Many${n}System00000000',$,'X${n}',$,$);\n#${70001 + 2 * i}=IFCRELASSIGNSTOGROUP('0Many${n}Holds000000000',$,$,$,(#98001),$,#${70000 + 2 * i});`; }).join('\n');
    const base = text(); const at = base.lastIndexOf('ENDSEC;'); const ds = await load(base.slice(0, at) + more + '\n' + base.slice(at), 'Huset med fler system');
    const count = (/** @type {any} */ m) => m.model.groups.filter((/** @type {any} */ g) => g.kind === 'system').length;
    try {
      const meta = await datasets.get(ds.id); assert.deepEqual([count(meta), meta.model.allGroups], [233, true]); assert.equal(await model.whole(meta), meta);
      const old = Object.assign({}, meta, { model: Object.assign({}, meta.model, { groups: meta.model.groups.slice(0, 200) }) }); delete old.model.allGroups;
      await model.whole(old); assert.deepEqual([count(old), old.model.groups.some((/** @type {any} */ g) => g.name === 'X229')], [233, true], 'read again from the file');
      assert.ok((await D.require('analysis/clash-sides').choices([ds.id])).systems.includes('X229'));
      const few = await datasets.get(ds.id); few.model = Object.assign({}, few.model, { groups: few.model.groups.slice(0, 3) }); delete few.model.allGroups; await model.whole(few); assert.equal(few.model.groups.length, 3, 'a few are all there were');
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);

  test('system names: Ändra … gives a system its designation, its plain words and a class of the classification the person writes (P-1607)', async (assert) => {
    await ready(['ai']); const change = D.require('ui/bearbeta/structure-change'); const writeTools = D.require('ai/write-tools'); const { t } = D.require('ui/i18n');
    const row = { id: 11, c: 'IfcDistributionSystem', n: 'LB01', l: 'Luft', g: '0Syst00000000000000300' }; const ids = (/** @type {any} */ x) => change.choicesFor(x, { schema: 'IFC4' }).map((/** @type {any} */ c) => c.id.replace('change-', ''));
    assert.deepEqual([ids(row), ids({ id: 12, c: 'IfcDuctSegmentType', n: 'K1', g: '0Syst00000000000000310' }), ids({ key: 'none:systems', id: 'none:systems', c: '', n: 'Utan system' })], [['named', 'classify', 'members', 'parent'], ['classify', 'declare'], []]);
    const cs = writeTools.create('systemnamn'); const go = (/** @type {string} */ id, /** @type {any} */ v, /** @type {any} */ on = row) => { const step = change.stepFor(id, on, v, []); assert.ok(!step.error, step.error); const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, JSON.stringify(out)); const line = writeTools.describe(cs.ops[cs.ops.length - 1]); assert.ok(line && !line.includes('ai.change.'), line); return step.args; };
    assert.deepEqual(go('named', { name: 'LB02', plain: '' }), { id: row.g, attributes: { Name: 'LB02', LongName: null } }); assert.deepEqual(go('named', { name: 'S1', plain: 'x' }, { id: 13, c: 'IfcSystem', n: '', g: '0Syst00000000000000301' }).attributes, { Name: 'S1' }, 'an IfcSystem has no LongName');
    assert.equal(change.stepFor('named', row, { name: 'LB01', plain: 'Luft' }, []).error, t('model.structure.change.nothing'));
    const given = go('classify', { class_system: 'Aff', class_edition: '2025', class_code: 'X1', class_name: '' }); assert.deepEqual([given.ids, given.system, given.edition, given.code, given.name], [[row.g], 'Aff', '2025', 'X1', 'X1']);
    assert.equal(change.stepFor('classify', row, { class_system: 'Aff' }, []).error, t('model.structure.change.classify.needs'));
    const form = change.create({ choice: 'change-named', row, add: () => ({}) }); assert.deepEqual(Array.from(form.el.querySelectorAll('[data-structure-change-field]'), (/** @type {any} */ x) => x.value), ['LB01', 'Luft']);
    form.destroy();
    return 'ok';
  }, 60000);

  test('system names: the card shows the installations and writes the marks as one change set (P-1607)', async (assert) => {
    await ready(['kontrollera', 'ai']); const recipes = D.require('data/recipes'); const real = recipes.apply; const applied = /** @type {any[]} */ ([]); const ds = await load(text(), 'Huset med system');
    const card = D.require('ui/kinds/designations-card').card({ ui: { button: D.require('ui/basic').button } }, ds); document.body.appendChild(card); const q = (/** @type {string} */ s) => /** @type {any} */ (card.querySelector(s)); const press = (/** @type {string} */ s) => (q(s + ' button') || q(s)).click();
    recipes.apply = async (/** @type {string} */ id, /** @type {string} */ step, /** @type {any} */ params) => { applied.push([id, step, params]); return { ok: true }; };
    try {
      press('[data-designations-run]'); await waitFor(() => q('[data-designations-installations]'), 10000);
      assert.deepEqual([card.querySelectorAll('[data-designations-system]').length, card.querySelectorAll('[data-designations-type]').length, q('[data-designations-tags]').getAttribute('data-designations-tags')], [3, 3, '2']);
      const { t } = D.require('ui/i18n'); assert.ok(q('[data-designations-system="KV1"]').textContent.includes(t('model.edit.pipe.system.DOMESTICCOLDWATER') + ' (DOMESTICCOLDWATER)') && q('[data-designations-type="K1"]').textContent.includes(t('model.typemaker.predefined.RIGIDSEGMENT')), 'the kinds in words');
      assert.ok(q('[data-designations-names="several"]') && q('[data-designation-proposal^="+PLAN1=LB01T-"]') && !q('[data-designation-proposal^="+PLAN1=LB01-"]'), 'both parts of the card take the system with the fewest parts');
      assert.ok(q('[data-designations-system="LB01"]').textContent.includes('L1 Luft') && q('[data-designations-double="D7"]'));
      const sw = q('[data-designations-replace]'); sw.checked = true; sw.dispatchEvent(new Event('change')); assert.equal(q('[data-designations-tags]').getAttribute('data-designations-tags'), '5');
      press('[data-designations-tag-write]'); await waitFor(() => q('[data-designations-tagged="5"]'), 10000); assert.equal(applied.length, 1);
      const changes = JSON.parse(applied[0][2].changes); assert.deepEqual([applied[0][0], applied[0][1], changes.length, changes[0].tool, changes[0].items[0].tag], [ds.id, 'ifc_changeset', 1, 'set_attributes', 'KV1-R1-001']);
    } finally { recipes.apply = real; card.remove(); await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('system names with Python: the core writes the designation, the plain words, the class and the marks, without a property set (P-1607)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'kontrollera']); await D.require('data/python-bridge').bridge.start(); const names = D.require('data/system-names'); const writeTools = D.require('ai/write-tools'); const change = D.require('ui/bearbeta/structure-change'); const ds = await load(text(), 'Huset med system');
    try {
      const cs = writeTools.create('systemnamn'); const row = { id: 98302, c: 'IfcDistributionSystem', n: 'KV1', g: '' }; const steps = [change.stepFor('named', row, { name: 'KV2', plain: 'Kallvatten' }, []), change.stepFor('classify', row, { class_system: 'Projektets lista 2', class_code: 'V1', class_name: 'Vatten' }, [])].concat(names.stepsOf(names.suggest(names.of(await read(text()), rowsOf()), { replace: true }).items));
      for (const s of steps) { const out = writeTools.call(cs, s.tool, s.args); assert.ok(out.ok, JSON.stringify(out)); }
      const got = await D.require('data/ifc-ops').previewChangeset(ds.id, writeTools.toWheel(cs)); assert.equal(got.report.errors, 0, JSON.stringify(got.report.findings)); const now = typeof got.bytes === 'string' ? got.bytes : new TextDecoder().decode(got.bytes);
      const count = (/** @type {string} */ s, /** @type {string} */ what) => s.split(what).length - 1; const found = names.of(await read(now), []); const kv = found.systems.find((/** @type {any} */ x) => x.name === 'KV2');
      assert.deepEqual([kv.long, kv.classes, count(now, "'LB01-K2-00"), count(now, 'IFCPROPERTYSET(')], ['Kallvatten', ['Projektets lista 2: V1 Vatten'], 2, count(text(), 'IFCPROPERTYSET(')]);
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 300000);
})();
