// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the origin of a requirement (OIR, AIR, PIR, EIR) and the information a matrix asks for as an IDS 1.0 file (P-2662, data/loin-ids):
 * the file follows the schema and is tried against a model, what cannot go along is told row by row, and the same through the card in
 * Kontrollera. Invented requirements only. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const fixtures = D.require('tests/fixtures/ifc');
  const load = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['issues', 'kontrollera', 'ai', 'model-new'].filter((g) => !D.groups || D.groups.has(g)), () => resolve(null))).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 20000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  /** @type {string[]} */ const made = []; const keep = (/** @type {any} */ meta) => { made.push(meta.id); return meta; };

  const WALL = { element: 'IfcWall', syfte: 'Brandskydd', skede: 'Bygghandling', mottagare: 'Beställare', ursprung: 'EIR', uppbyggnad: 'Skikten för sig', egenskap: 'Pset_WallCommon.FireRating; Pset_WallCommon.IsExternal' };
  const ROWS = [WALL, Object.assign({}, WALL, { uppbyggnad: '', egenskap: 'Pset_WallCommon.LoadBearing' }),
    { element: 'IfcDoor', predefinedtype: 'GATE', klassifikation: 'Eget system: D&1', syfte: 'Förvaltning', skede: 'Relation', leverantor: 'Entreprenör', ursprung: 'AIR', standard: 'SIMBA 2.1', beteckning: 'X', egenskap: 'Pset_DoorCommon.FireRating; Fel', dokument: 'Produktblad' },
    { element: 'IfcDoor', klassifikation: 'utan system', syfte: 'Förvaltning', skede: 'Relation', leverantor: 'Entreprenör', ursprung: 'AIR', egenskap: 'Pset_DoorCommon.IsExternal' },
    { element: 'IfcSlab', syfte: 'Förvaltning', skede: 'Relation', leverantor: 'Entreprenör', ursprung: 'AIR', egenskap: 'Pset_SlabCommon.IsExternal', ids_fil: 'annan.ids' },
    { element: 'IfcSnickeri', syfte: 'Förvaltning', skede: 'Relation', leverantor: 'Entreprenör', ursprung: 'AIR', egenskap: 'Pset_X.Y' }];

  test('loin to IDS: a file per need that follows the schema, and every row left is told with why', async (assert) => {
    await load(); const out = D.require('data/loin-ids'); const lint = D.require('data/ids-lint'); const tables = await lint.tables();
    const needs = out.needs(ROWS); assert.deepEqual(needs.map((/** @type {any} */ x) => [x.label, x.rows]), [['EIR · Brandskydd · Bygghandling · Beställare', 2], ['AIR · Förvaltning · Relation · Entreprenör', 4]]);
    const wall = out.make(ROWS, tables, { title: 'Brand <1>', need: needs[0].key, date: '2026-12-25' });
    assert.deepEqual([wall.specifications, wall.properties, wall.left], [1, 3, [{ row: 1, what: 'IfcWall', part: 'uppbyggnad', text: 'Skikten för sig', why: 'person' }]], 'two rows of one thing are one specification');
    const read = await (await D.ensure(['import'], () => D.require('io/importers/ids'))).read(wall.xml);
    assert.deepEqual([read.info.title, read.info.purpose, read.info.milestone, read.info.author], ['Brand <1>', 'Brandskydd', 'Bygghandling', undefined], 'and no person is named'); assert.ok(read.info.description.includes('EIR') && read.info.description.includes(t('loin.ids.about.left', { n: 1 })), read.info.description);
    assert.deepEqual(read.specifications[0].facts.properties, ['Pset_WallCommon.FireRating', 'Pset_WallCommon.IsExternal', 'Pset_WallCommon.LoadBearing']); assert.equal(read.specifications[0].cardinality, 'optional', 'a model without walls is not at fault');
    const all = out.make(ROWS, tables, { title: 'Alla' }); assert.equal(all.specifications, 2);
    assert.deepEqual(all.left.map((/** @type {any} */ x) => [x.row, x.part, x.why]), [[1, 'uppbyggnad', 'person'], [3, 'dokument', 'person'], [3, 'egenskap', 'property'], [4, 'klassifikation', 'condition'], [5, 'egenskap', 'filed'], [6, 'element', 'class']]);
    const both = await (await D.ensure(['import'], () => D.require('io/importers/ids'))).read(all.xml); assert.deepEqual([both.info.purpose, both.specifications[1].facts.classifications, /AIR.*SIMBA 2\.1.*X/.test(both.specifications[1].description)], [undefined, ['Eget system: D&1'], true]);
    for (const { xml } of [wall, all]) { const got = await lint.lint(xml); assert.deepEqual(got.findings.filter((/** @type {any} */ f) => f.severity === 'error').map((/** @type {any} */ f) => f.message), []); }
    const table = out.tableOf(all.left); assert.deepEqual(table.rows[1], [3, 'IfcDoor.GATE', t('loin.matrix.col.dokument'), 'Produktblad', t('loin.ids.why.person')]);
    assert.equal(out.make([{ element: 'IfcWall', syfte: 'x', uppbyggnad: 'Hel' }], tables, { title: 'x' }).xml, '', 'nothing to try is no file');
    // Tried against a model: the walls of the file are asked, and only what is asked.
    const tried = await D.require('data/ids-check').run(new TextEncoder().encode(fixtures.ifcText()), wall.xml); assert.equal(tried.summary.specs.length, 1); assert.ok(tried.summary.specs[0].applicable > 0 && tried.summary.requirements === 3, JSON.stringify(tried.summary));
  }, 60000);

  test('loin origin: kept in the matrix, no other than the four, and said in the model\'s requirement', async (assert) => {
    await load(); const matrix = D.require('data/loin-matrix'); const inModel = D.require('data/loin-model');
    const old = keep(await importer.run(new File(['element;skede;syfte;leverantor;mottagare;egenskap;ids_fil\nIfcWall;Systemhandling;Kalkyl;Arkitekt;;;\n'], 'fore.csv'), {}, null, 'Före ursprunget'));
    assert.deepEqual(await matrix.checkDataset(old.id), [], 'a matrix from before is as whole as it was'); await matrix.add(old.id, { element: 'IfcDoor', syfte: 'Kalkyl', mottagare: 'Beställare', ursprung: 'PIR' });
    assert.deepEqual((await matrix.rowsOf(old.id)).map((/** @type {any} */ r) => r.ursprung), ['', 'PIR']); await matrix.add(old.id, { element: 'IfcSlab', syfte: 'Kalkyl', mottagare: 'Beställare', ursprung: 'Kunden' });
    assert.deepEqual(await matrix.checkDataset(old.id), [{ code: 'origin', rows: [3] }]);
    const said = (/** @type {any} */ row) => inModel.stepsOf(row, [1])[0].args.description; assert.ok(said(WALL).split('\n').includes(`${t('loin.matrix.col.ursprung')}: EIR`)); assert.ok(!said({ element: 'IfcWall', syfte: 'x' }).includes(t('loin.matrix.col.ursprung')));
    // The core keeps 200 characters: a longer requirement is known again when it is in the model.
    const long = Object.assign({}, WALL, { syfte: 'Brandskydd '.repeat(30).trim(), standard: 'Husets krav '.repeat(30).trim() }); const steps = inModel.stepsOf(long, [1]); const { args } = steps[0]; assert.ok([args.name, args.description, args.source].every((x) => x.length === 200 && x.endsWith('…')));
    const there = { name: args.name, source: args.source, text: args.description, aspects: args.metrics.map((/** @type {any} */ m) => ({ value: m.value })) }; assert.ok(inModel.holds([there], steps)); assert.ok(inModel.holds([Object.assign({}, there, { name: inModel.stepsOf(long, [1], false, [args.name])[0].args.name })], steps), 'under a number too');
    // A core that keeps longer descriptions knows one written with an earlier, shorter one, with the mark of the cut or without; another text is another.
    const whole = args.description.slice(0, 199) + 'y och mer därtill'; const longer = [{ tool: steps[0].tool, args: Object.assign({}, args, { description: whole }) }]; assert.deepEqual([args.description, whole.slice(0, 200), whole, 'Annat ' + whole.slice(0, 194), whole.slice(0, 150)].map((text) => inModel.holds([Object.assign({}, there, { text })], longer)), [true, true, true, false, false]);
    assert.ok(!inModel.holds([Object.assign({}, there, { source: 'annan' })], steps));
  }, 60000);

  test('loin to IDS card: the origin chosen in the form, the need chosen, the file made beside the list, and what was left as a table', async (assert) => {
    await load(); const person = await D.require('tests/person').start(); const { shell, root } = person;
    const q = (/** @type {string} */ x) => /** @type {any} */ (root.querySelector(x)); const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click();
    try {
      const matrix = D.require('data/loin-matrix'); const list = keep(await datasets.create({ name: 'Uppgiftskrav', columns: matrix.columns(), rows: [] })); for (const row of ROWS.slice(0, 4)) await matrix.add(list.id, row);
      shell.store.set({ selectedId: list.id }); await shell.activate('kontrollera'); const part = await until(() => q('[data-loin-part="ids"]'), 'the part'); assert.ok(q('[data-loin-need-field="ursprung"]'), 'the origin in the form');
      part.querySelector('summary').click(); await until(() => q('[data-loin-ids-sum="2/4"]'), 'what goes along'); assert.equal(q('[data-loin-ids-left]').getAttribute('data-loin-ids-left'), '4');
      const pick = q('[data-loin-ids-need]'); pick.value = D.require('data/loin-ids').needs(ROWS)[0].key; pick.dispatchEvent(new Event('change', { bubbles: true })); await until(() => q('[data-loin-ids-sum="1/3"]'), 'one need'); assert.equal(q('[data-loin-ids-left]').getAttribute('data-loin-ids-left'), '1');
      assert.ok(!/loin\.\w+|\{\w+\}|undefined/.test(q('[data-loin-part="ids"]').textContent), q('[data-loin-part="ids"]').textContent);
      assert.deepEqual(Array.from(q('[data-loin-part="ids"]').querySelectorAll('dm-button, dm-select')).filter((b) => !(b.getAttribute('title') || b.getAttribute('data-tip') || b.querySelector('[data-tip]'))).map((b) => b.outerHTML.slice(0, 160)), [], 'every control has its tip');
      const before = new Set((await datasets.list()).map((/** @type {any} */ d) => d.id)); press(q('[data-loin-ids-make]')); const file = keep(await until(async () => (await datasets.list()).find((/** @type {any} */ d) => !before.has(d.id) && d.kind === 'ids'), 'the IDS dataset'));
      assert.equal(file.ids.purpose, 'Brandskydd'); assert.equal(shell.store.get().selectedId, list.id, 'the list stays in view');
      press(await until(() => q('[data-loin-ids-keep]'), 'the button for the rest')); const rest = keep(await until(async () => (await datasets.list()).find((/** @type {any} */ d) => !before.has(d.id) && d.id !== file.id), 'the table of the rest'));
      assert.equal((await datasets.allRows(rest.id)).length, 1); assert.equal(shell.store.get().selectedId, list.id);
    } finally { await person.leave(); }
  }, 120000);

  test('loin to IDS: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();
