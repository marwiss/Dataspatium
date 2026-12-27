// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the need of information as requirements against existing standards (P-2657): the register (data/loin-standards), a
 * requirement in a list of the workspace (data/loin-matrix), a person's own standard from CSV and Excel, the requirement in the model
 * as IFC's own entities (data/loin-model), and the card in Kontrollera (ui/kinds/loin-card). Invented requirements only. No network.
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
  /** @type {string[]} */
  const made = [];
  const keep = (/** @type {any} */ meta) => { made.push(meta.id); return meta; };
  const OWN = 'Klass;Nivå;Krav\nIfcWall;V1;Väggen är hel\nIfcWall;V2;Väggen är delad i skikt\nIfcDoor;D1;Dörren har karm\n;A1;Gäller alla\n';

  test('loin standards: facts and links only, each with its source, and drafts are said to be drafts', async (assert) => {
    await load(); const s = D.require('data/loin-standards');
    assert.equal(new Set(s.LIST.map((/** @type {any} */ x) => x.id)).size, s.LIST.length); assert.equal(new Set(s.LIST.map(s.nameOf)).size, s.LIST.length, 'no two are written alike in a requirement');
    for (const x of s.LIST) {
      assert.ok(/^https:\/\//.test(x.url) && x.name && x.publisher, x.id); assert.ok(['valid', 'draft', 'replaced'].includes(x.state), x.id);
      assert.deepEqual(Object.keys(x).sort(), ['country', 'covers', 'edition', 'id', 'name', 'publisher', 'state', 'terms', 'url'], x.id + ': no levels and no text of the standard');
      assert.ok(t('loin.std.covers.' + x.covers) !== 'loin.std.covers.' + x.covers, x.covers);
    }
    for (const id of ['iso-7817-2', 'iso-7817-3', 'bimforum-2026']) assert.equal(s.LIST.find((/** @type {any} */ x) => x.id === id).state, 'draft', id);
  });

  test('loin requirements: a list from before opens and is read, and a requirement added to it brings the columns it lacks', async (assert) => {
    await load(); const matrix = D.require('data/loin-matrix');
    const old = keep(await importer.run(new File(['element;klassifikation;skede;syfte;leverantor;mottagare;lod;egenskap;dokument;ids_fil\nIfcWall;;Systemhandling;Kalkyl;Arkitekt;;300;;;\n'], 'gammal.csv'), {}, null, 'Gammal matris'));
    assert.ok(matrix.isMatrix((await datasets.columns(old.id)).map((/** @type {any} */ c) => c.name)));
    let rows = await matrix.rowsOf(old.id); assert.deepEqual([rows.length, rows[0].element, rows[0].lod], [1, 'IfcWall', '300']);
    await matrix.add(old.id, { element: 'IfcDoor', predefinedtype: 'GATE', standard: 'SIMBA 2.1', beteckning: 'X', syfte: 'Kalkyl', mottagare: 'Beställare', uppbyggnad: 'Karm och blad för sig', other: 'x' });
    rows = await matrix.rowsOf(old.id); assert.equal(rows.length, 2);
    assert.deepEqual(['element', 'predefinedtype', 'standard', 'beteckning', 'uppbyggnad', 'lod'].map((k) => rows[1][k]), ['IfcDoor', 'GATE', 'SIMBA 2.1', 'X', 'Karm och blad för sig', '']); assert.equal('other' in rows[1], false);
    assert.deepEqual(await matrix.checkDataset(old.id), [], 'both rows are whole');
    await matrix.add(old.id, { element: 'IfcSlab', beteckning: '300', syfte: 'Kalkyl', mottagare: 'Beställare' });
    assert.deepEqual(await matrix.checkDataset(old.id), [{ code: 'source', rows: [3] }], 'a designation without the source it is from');
    // Out as CSV and in again it is the same list.
    const again = keep(await importer.run(new File([await D.require('io/export').toCsv(old.id)], 'ut.csv'), {}, null, 'Åter'));
    assert.deepEqual((await matrix.rowsOf(again.id)).map((/** @type {any} */ r) => [r.element, r.standard, r.beteckning]), [['IfcWall', '', ''], ['IfcDoor', 'SIMBA 2.1', 'X'], ['IfcSlab', '', '300']]);
  }, 60000);

  test('loin own standard: a table from CSV and from Excel is marked as the person\'s own, and gives its designations and texts by class', async (assert) => {
    await load(); const s = D.require('data/loin-standards');
    const csv = keep(await importer.run(new File([OWN], 'egen.csv'), {}, null, 'Egen')); const xlsx = keep(await importer.run(new File([await D.require('io/export').toXlsx(csv.id)], 'egen.xlsx'), {}, null, 'Egen i Excel'));
    for (const ds of [csv, xlsx]) {
      const guess = s.guess(await datasets.columns(ds.id)); assert.ok(guess.element && guess.designation && guess.text, JSON.stringify(guess));
      for (const bad of [Object.assign({}, guess, { name: '' }), { name: 'Vår', designation: '' }]) assert.equal(await s.mark(ds.id, bad).then(() => 'marked', () => 'refused'), 'refused');
      await s.mark(ds.id, Object.assign({}, guess, { name: 'Vår standard', edition: ds === csv ? '1' : '2' }));
      const own = s.own(await datasets.list()).find((/** @type {any} */ x) => x.id === ds.id); assert.equal(own.value, t('loin.own.mark', { name: 'Vår standard ' + (ds === csv ? '1' : '2') }));
      assert.ok(s.isOf(own, own.value) && s.isOf(own, `Vår standard ${ds === csv ? 1 : 2} (in another language)`) && !s.isOf(own, 'Vår standard'));
      assert.deepEqual(await s.designations(own, 'IfcWall'), [{ designation: 'V1', text: 'Väggen är hel' }, { designation: 'V2', text: 'Väggen är delad i skikt' }, { designation: 'A1', text: 'Gäller alla' }]);
      assert.equal((await s.designations(own)).length, 4);
    }
    await s.mark(xlsx.id, null); assert.equal(s.own(await datasets.list()).some((/** @type {any} */ x) => x.id === xlsx.id), false);
  }, 60000);

  test('loin in the model: the elements by class and PredefinedType, its own or its type\'s, and steps that Ändringar takes', async (assert) => {
    await load(); const m = D.require('data/loin-model'); const w = D.require('ai/write-tools');
    // The first wall says nothing of its own kind, so its type does.
    const text = (await fixtures.ifcFile({ walls: 2 }).text()).replace('.SOLIDWALL.', '$');
    const house = keep(await importer.run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Kravhuset'));
    const all = await m.elementsFor(house.id, 'ifcwall'); assert.ok(all.length > 1, String(all.length));
    const solid = await m.elementsFor(house.id, 'IfcWall', 'solidwall'); const standard = await m.elementsFor(house.id, 'IfcWall', 'STANDARD');
    assert.deepEqual([solid.length, standard], [all.length - 1, [all[0]]]); assert.deepEqual([await m.elementsFor(house.id, "x' or 1=1"), await m.elementsFor(house.id, 'IfcWall', 'SHEAR')], [[], []]);
    const row = { element: 'IfcWall', predefinedtype: 'SOLIDWALL', standard: 'SIMBA 2.1', beteckning: 'X', syfte: 'Mängder', skede: 'Bygghandling', mottagare: 'Kalkyl', uppbyggnad: 'Skikten för sig', egenskap: 'Pset_WallCommon.FireRating' };
    const [step, ...more] = m.stepsOf(row, solid); assert.equal(more.length, 0);
    assert.deepEqual([step.tool, step.args.source, step.args.qualifier, step.args.metrics.map((/** @type {any} */ x) => x.value)], ['create_objective', 'SIMBA 2.1, X', 'REQUIREMENT', ['Skikten för sig', 'Pset_WallCommon.FireRating']]);
    assert.deepEqual(m.stepsOf(row, solid, true).map((/** @type {any} */ x) => x.args.metrics.length), [1, 1], 'IFC2X3 holds one value for each objective'); assert.equal(m.stepsOf({ element: 'IfcWall', syfte: 'x' }, solid, true).length, 1);
    const names = [...m.stepsOf(row, solid), ...m.stepsOf(row, solid, false, [step.args.name]), ...m.stepsOf(row, solid, true)].map((/** @type {any} */ x) => x.args.name); assert.equal(new Set(names).size, 4, 'the core has no two objectives with one name: ' + names.join(' | '));
    const cs = w.create('loin'); for (const x of [step, ...m.stepsOf(row, solid, true)]) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
    for (const schema of ['IFC4', 'IFC2X3']) {
      const other = keep(await importer.run(new File([D.require('tests/fixtures/analysis-models')[schema].text], schema + '.ifc'), { format: 'model' }, null, schema));
      const [one] = await m.stated(other.id); assert.deepEqual([one.source, one.name], ['Brief', 'Rooms'], schema);
    }
  }, 60000);

  test('loin in the model: the purpose, who sets it and its document, in the step and read from a model', async (assert) => {
    await load(); const m = D.require('data/loin-model'); const s = D.require('data/loin-standards'); const w = D.require('ai/write-tools');
    assert.deepEqual(s.documentOf('SIMBA 2.1'), { identification: 'SIMBA', name: 'SIMBA', edition: '2.1', location: 'https://simba.statsbygg.no/kravene/geometrikrav', status: 'FINAL' });
    assert.equal(/** @type {any} */ (s.documentOf('ISO 7817-2')).status, 'DRAFT'); assert.deepEqual(s.documentOf('EN 17412-1 2020'), { identification: 'EN 17412-1', name: 'EN 17412-1', edition: '2020' }, 'a replaced one gives no address of another');
    const mine = [Object.assign({ id: 'x', element: '', text: '', designation: 'n' }, { name: 'Husets krav', edition: '3', value: s.ownName({ name: 'Husets krav', edition: '3' }) })];
    assert.deepEqual([s.documentOf(mine[0].value, mine), s.documentOf('Programmet för huset'), s.documentOf('')], [{ identification: 'Husets krav', name: 'Husets krav', edition: '3' }, { identification: 'Programmet för huset', name: 'Programmet för huset' }, null]);
    const row = { element: 'IfcWall', standard: 'SIMBA 2.1', syfte: 'Mängder', mottagare: 'Kalkyl', uppbyggnad: 'Hel' }; const more = { actor: 'Provbolaget', standard: s.documentOf('SIMBA 2.1') };
    const [plain] = m.stepsOf(row, [1]); assert.equal(plain.args.intent, 'Mängder'); assert.ok(!('creating_actor' in plain.args) && !('standard' in plain.args), 'nothing is guessed from who needs it');
    const [told] = m.stepsOf(row, [1], false, [], more); assert.deepEqual([told.args.creating_actor, told.args.standard], ['Provbolaget', more.standard]); assert.ok(!('standard' in m.stepsOf(row, [1], true, [], more)[0].args), 'IFC2X3 has no place for it');
    assert.equal(m.stepsOf(Object.assign({}, row, { syfte: 'Brandskydd '.repeat(30) }), [1])[0].args.intent.length, 200);
    // A model as another program writes it: the organisation by a person's side, an address that is no web page, and an Intent that only repeats the name.
    const text = D.require('tests/fixtures/analysis-models').IFC4.text; const wall = /#(\d+)=\s*IFCCOLUMN\(/i.exec(text); assert.ok(wall);
    const lines = (/** @type {number} */ id, /** @type {string} */ name, /** @type {string} */ intent, /** @type {string} */ actor, /** @type {string} */ at) => `#${id}=IFCOBJECTIVE('${name}',$,.HARD.,'K 1',${actor},$,$,$,$,.REQUIREMENT.,$);\n#${id + 1}=IFCRELASSOCIATESCONSTRAINT('${id}vctVUKr0kugbFTf53O',$,$,$,(#${/** @type {any} */ (wall)[1]}),'${intent}',#${id});\n#${id + 2}=IFCDOCUMENTINFORMATION('K 1','Husets krav',$,'${at}',$,$,$,'3',$,$,$,$,$,$,$,$,.DRAFT.);\n#${id + 3}=IFCDOCUMENTREFERENCE($,'K 1',$,$,#${id + 2});\n#${id + 4}=IFCEXTERNALREFERENCERELATIONSHIP($,$,#${id + 3},(#${id}));\n`;
    const file = text.replace(/ENDSEC;\s*END-ISO/, `#90001=IFCPERSON($,'Efternamn','Förnamn',$,$,$,$,$);\n#90002=IFCORGANIZATION($,'Provbolaget',$,$,$);\n#90003=IFCPERSONANDORGANIZATION(#90001,#90002,$);\n${lines(91000, 'Krav A', 'Mängder', '#90003', 'https://exempel.invalid/krav')}${lines(92000, 'Krav B', 'Krav B', '#90001', 'javascript:alert(1)')}ENDSEC;\nEND-ISO`);
    const ds = keep(await importer.run(new File([file], 'krav.ifc'), { format: 'model' }, null, 'Med krav')); const got = await m.stated(ds.id); const of = (/** @type {string} */ name) => { const o = got.find((/** @type {any} */ x) => x.name === name); return o && [o.intent, o.actor, o.document]; };
    assert.deepEqual(of('Krav A'), ['Mängder', 'Provbolaget', { name: 'Husets krav 3', url: 'https://exempel.invalid/krav', status: 'DRAFT' }]);
    assert.deepEqual(of('Krav B'), ['', '', { name: 'Husets krav 3', url: '', status: 'DRAFT' }], 'no person is named, no address that is no web page');
    const cs = w.create('loin-krav-1135'); const out = w.call(cs, 'create_objective', Object.assign({}, told.args, { ids: await m.elementsFor(ds.id, 'IfcColumn') })); assert.ok(out.ok, JSON.stringify(out));
    const step = JSON.stringify(w.toWheel(cs)); assert.ok(['"intent":"Mängder"', '"creating_actor":"Provbolaget"', '"edition":"2.1"'].every((x) => step.includes(x)), step);
  }, 60000);

  test('loin card: a requirement against a standard and one against an own table, in Kontrollera, put in Ändringar', async (assert) => {
    await load(); const person = await D.require('tests/person').start(); const { shell, root } = person;
    const q = (/** @type {string} */ x) => /** @type {any} */ (root.querySelector('[data-card="loin-need"] ' + x)); const s = D.require('data/loin-standards');
    const say = (/** @type {string} */ key, /** @type {string} */ value) => { const f = q(`[data-loin-need-field="${key}"]`); f.value = value; f.dispatchEvent(new Event(f.localName === 'dm-select' ? 'change' : 'input', { bubbles: true })); };
    const has = (/** @type {any} */ sel, /** @type {string} */ v) => Boolean(sel && sel.options) && sel.options.some((/** @type {any} */ o) => o.value === v);
    try {
      const own = keep(await importer.run(new File([OWN], 'egen.csv'), {}, null, 'Egen för kortet')); const house = keep(await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Korthuset'));
      await s.mark(own.id, Object.assign({}, s.guess(await datasets.columns(own.id)), { name: 'Husets krav' }));
      shell.store.set({ selectedId: house.id }); await shell.activate('kontrollera');
      (await until(() => D.require('tests/open-check').row(root, 'loin-need'), 'the entry')).querySelector('[data-check-open]').click();
      await until(() => q('[data-loin-need-form]') && has(q('[data-loin-need-field="standard"]'), 'SIMBA 2.1'), 'the form');
      assert.equal(root.querySelectorAll('[data-loin-standard]').length, s.LIST.length, 'the register');
      const before = new Set(shell.store.get().datasets.map((/** @type {any} */ d) => d.id));
      q('[data-loin-need-add]').click(); assert.ok((await until(() => q('[data-loin-need-error]'), 'what is lacking')).textContent.includes(t('loin.need.err.element')));
      q('[data-loin-need-new]').click(); await until(() => q('[data-loin-need-none]') && shell.store.get().datasets.some((/** @type {any} */ d) => !before.has(d.id)), 'a list of its own');
      say('element', 'IfcWall'); say('syfte', 'Mängder'); say('standard', 'SIMBA 2.1'); await wait(100); say('beteckning', 'X'); say('uppbyggnad', 'Skikten för sig'); q('[data-loin-need-add]').click();
      await until(() => q('[data-loin-need-rows="1"]'), 'the requirement'); const list = await until(() => shell.store.get().datasets.find((/** @type {any} */ d) => !before.has(d.id)), 'the list'); made.push(list.id);
      assert.equal(shell.store.get().selectedId, house.id, 'the model stays in view');
      if (innerWidth < 1100) assert.equal(root.querySelector('.dm-shell').getAttribute('data-right'), 'sheet', 'in a narrow window the sheet stays open');
      assert.ok(q('[data-loin-need-source]').textContent.includes('SIMBA 2.1, X')); assert.ok(Number(q('[data-loin-need-count]').getAttribute('data-loin-need-count')) > 1);
      const mine = t('loin.own.mark', { name: 'Husets krav' }); say('element', 'IfcWall'); say('standard', mine); await until(() => has(q('[data-loin-need-field="beteckning"]'), 'V2'), 'the own designations');
      assert.ok(!has(q('[data-loin-need-field="beteckning"]'), 'D1'), 'not the door\'s'); say('beteckning', 'V2'); assert.equal((await until(() => q('[data-loin-own-text]'), 'the own text')).textContent, 'Väggen är delad i skikt');
      q('[data-loin-need-add]').click(); await until(() => q('[data-loin-need-rows="2"]'), 'the second'); assert.equal((await until(() => q('[data-loin-need-text]'), 'the text beside it')).textContent, 'Väggen är delad i skikt');
      const card = root.querySelector('[data-card="loin-need"]'); assert.ok(card && !/loin\.\w+\.|\{\w+\}|undefined/.test(String(card.textContent)), String(card && card.textContent).slice(0, 600));
      assert.deepEqual(Array.from(card ? card.querySelectorAll('dm-button, dm-input, dm-select') : []).filter((b) => !(b.getAttribute('title') || b.getAttribute('data-tip') || b.querySelector('[data-tip]'))).map((b) => b.outerHTML.slice(0, 160)), [], 'every control has its tip');
      say('stalls', 'namn@exempel.invalid'); q('[data-loin-need-put]').click(); assert.ok((await until(() => q('[data-loin-need-error]'), 'an organisation, not an address')).textContent.includes(t('loin.need.err.actor')));
      say('stalls', 'Provbolaget'); q('[data-loin-need-put]').click(); const right = () => /** @type {any} */ (root.querySelector('.dm-right') || root).textContent; await until(() => right().includes('SIMBA 2.1, X'), 'the step in Ändringar', 30000);
      for (const x of [t('ai.change.objective.intent', { value: 'Mängder' }), t('ai.change.objective.actor', { value: 'Provbolaget' })]) assert.ok(right().includes(x), x);
    } finally { await person.leave(); }
  }, 180000);

  test('loin in the model: the core writes the requirement in IFC4 and IFC2X3, and the app reads it back', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load(); await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines'], () => resolve(null))).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const m = D.require('data/loin-model'); const w = D.require('ai/write-tools');
    await bridge.start(); await until(() => bridge.state !== 'busy', 'Python', 60000);
    for (const schema of ['IFC4', 'IFC2X3']) {
      const ds = keep(await importer.run(new File([D.require('tests/fixtures/analysis-models')[schema].text], schema + '.ifc'), { format: 'model' }, null, schema + ' krav')); const some = await m.elementsFor(ds.id, 'IfcColumn'); assert.ok(some.length, 'columns');
      const row = { element: 'IfcColumn', standard: 'SIMBA 2.1', beteckning: 'X', syfte: 'Mängder', uppbyggnad: 'Hel', dokument: 'Produktblad' }; const cs = w.create('loin-' + schema);
      const more = { actor: 'Provbolaget', standard: D.require('data/loin-standards').documentOf(row.standard) }; for (const x of m.stepsOf(row, some, schema === 'IFC2X3', [], more)) assert.ok(w.call(cs, x.tool, x.args).ok);
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id }); assert.equal(out.report.errors, 0, schema + ': ' + JSON.stringify(out.report.findings));
      const after = keep(await importer.run(new File([out.bytes], 'efter.ifc'), { format: 'model' }, null, schema + ' efter')); const got = (await m.stated(after.id)).filter((/** @type {any} */ o) => o.source === 'SIMBA 2.1, X');
      assert.deepEqual(got.flatMap((/** @type {any} */ o) => o.aspects.map((/** @type {any} */ a) => [a.key, a.value])), [['uppbyggnad', 'Hel'], ['dokument', 'Produktblad']], schema); assert.ok(got.every((/** @type {any} */ o) => o.objects === some.length), schema);
      assert.ok(m.holds(got, m.stepsOf(row, some, schema === 'IFC2X3')) && !m.holds(got, m.stepsOf(Object.assign({}, row, { uppbyggnad: 'Delad' }), some, schema === 'IFC2X3')), schema + ': known as already there');
      assert.ok(got.every((/** @type {any} */ o) => o.intent === 'Mängder' && o.actor === 'Provbolaget'), schema + ': ' + JSON.stringify(got)); assert.deepEqual(got.map((/** @type {any} */ o) => o.document && [o.document.name, o.document.url === more.standard.location, o.document.status]), schema === 'IFC2X3' ? [null, null] : [['SIMBA 2.1', true, 'FINAL']]);
    }
    return 'ok';
  }, 300000);

  test('loin requirements: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();
