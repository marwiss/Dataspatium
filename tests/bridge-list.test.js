// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Trafikverkets brolista (P-1109, P-1582): the facts written in IFC's own places and read from them (data/bridge-places), in IFC4 and
 * IFC 4.3, the copy with the annex's group, the objects and the IDS made of the list (data/bridge-list), and the card in Kontrollera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { start, waitFor } = D.require('tests/person');
  const made = [];
  const load = async (m, name) => { const ds = await D.require('io/import').run(m.file(name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };
  const parts = () => D.ensure(['kontrollera', 'issues', 'ai-tools', 'import'], () => D.require('data/bridge-list'));
  const said = (v) => `IFCLABEL('${String(v).replace(/[^\x20-\x7e]/g, (c) => '\\X\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))}')`;
  /** Two beams and a slab on a bridge's one level, and an opening that is no object. @param {any} list @param {(m: any, ids: number[]) => void} [more] */
  function bridge(list, more = () => {}) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'bro.ifc', storeys: ['Bro'] });
    const el = (cls, name, tail) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box()},${tail})`);
    const ids = [el('IFCBEAM', 'Balk 1', '$,$'), el('IFCBEAM', 'Balk 2', '$,$'), el('IFCSLAB', 'Platta', '$,$')]; m.contain(m.storeys[0], ids);
    const hole = el('IFCOPENINGELEMENT', 'Hål', '$,$'); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${ids[2]},#${hole})`);
    more(m, ids); return m;
  }
  /** The facts on objects, as a property set of the file. */
  const facts = (m, ids, group, values) => m.properties(ids, group, Object.fromEntries(Object.entries(values).map(([k, v]) => [/^'(.*)'\)$/.exec(said(k).slice(9))[1], said(v)])));

  /** All the facts as the annex and the app's readings want them. */
  const right = (list) => Object.assign(Object.fromEntries(list.NAMES.map((n) => [n, 'v'])), { 'Ärendenummer': 'TRVAT 2026/1234', 'Ärendedatum': '2026-02-28', Datum: '2026-03-01', Rev: '-', 'Rev-datum': '-', Konstruktionsdel: '12 Farbana', Konstruktionselement: '12.3 Platta' });

  const text = (bytes) => new TextDecoder().decode(bytes); const bytesOf = (s) => new TextEncoder().encode(s);
  const classesOf = async (list, schema) => list.classesOf(await D.require('data/ids-lint').tables(), schema);
  /** The bridge as IFC 4.3 has it: an IfcBridge with the three objects and no storey. */
  function bridge43(list, more) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'bro.ifc', storeys: [] }); const el = (cls, name) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box()},$,$)`);
    const ids = [el('IFCBEAM', 'Balk 1'), el('IFCBEAM', 'Balk 2'), el('IFCSLAB', 'Platta')]; m.contain(m.building, ids); if (more) more(m, ids);
    return { ids, text: m.text().replace("'IFC4'", "'IFC4X3_ADD2'").replace(/IFCBUILDING\((.*?),\.ELEMENT\.,\$,\$,\$\)/, 'IFCBRIDGE($1,.ELEMENT.,$)') };
  }

  test('bridge list: the facts go to IFC\'s own places and come back, once for all who share them, with no property set (P-1582)', async (assert) => {
    const list = await parts(); const places = D.require('data/bridge-places'); const values = Object.assign(right(list), { Projektnummer: '123456', Konstruktionsnummer: '99-1-1', Rev: 'A', 'Rev-datum': '2026-04-01', 'Skapad av': 'Anna Exempel', 'Granskad av': 'Bo Exempel', 'Godkänd av': 'Bo Exempel', 'Leverantör': 'Exempel AB', Databas: 'https://exempel.invalid/p' });
    let four = []; const cases = [['IFC4X3_ADD2', bridge43(list)], ['IFC4', { text: bridge(list, (_m, ids) => { four = ids; }).text(), ids: four }]]; cases[1][1].ids = four;
    for (const [schema, { text: file, ids }] of /** @type {any[]} */ (cases)) {
      const classes = await classesOf(list, schema); const changes = [{ ids, facts: values }]; const o = { changes, names: list.NAMES, title: 'Bron' };
      const got = await places.write(bytesOf(file), o); assert.deepEqual(got.left, [], schema); const back = await places.read(got.bytes, classes); const said = text(got.bytes);
      for (const id of ids) assert.deepEqual(list.NAMES.map((n) => back.kinds[back.of[id]][n]), list.NAMES.map((n) => values[n]), schema);
      assert.ok(!/IFCPROPERTYSET/.test(said), 'no property set'); const count = (cls) => (said.match(new RegExp('=' + cls + '\\(', 'g')) || []).length;
      assert.deepEqual([count('IFCRELASSOCIATESAPPROVAL'), count('IFCRELASSOCIATESCLASSIFICATION'), count('IFCCLASSIFICATION'), count('IFCPERSON'), count('IFCRELASSIGNSTOACTOR'), count(schema === 'IFC4' ? 'IFCSPATIALZONE' : 'IFCBRIDGEPART')], [2, 2, 1, 2, 2, 1], 'each once');
      assert.ok(said.includes("'Litet'") && said.includes("'Hus'"), 'the names stand in LongName'); assert.ok(!/IFCACTOR\([^;]*Anna/.test(said), 'an actor is never named as the person');
      assert.equal((await places.write(got.bytes, o)).changed, false, 'the same again changes nothing');
      const one = await places.write(got.bytes, { changes: [{ ids: [ids[0]], facts: { 'Granskad av': 'Cilla Exempel', MB: '', Status: 'ny' } }], names: list.NAMES, title: 'Bron' }); const after = await places.read(one.bytes, classes); const f = (id) => after.kinds[after.of[id]];
      assert.deepEqual([f(ids[0])['Granskad av'], f(ids[0]).MB, f(ids[0]).Status, f(ids[0])['Godkänd av'], f(ids[1])['Granskad av'], f(ids[1]).MB, f(ids[1]).Status], ['Cilla Exempel', undefined, 'ny', 'Bo Exempel', 'Bo Exempel', 'v', 'v'], 'one object by itself');
      const none = text((await places.write(got.bytes, { changes: [{ ids, facts: Object.fromEntries(list.NAMES.slice(2).map((n) => [n, ''])) }], names: list.NAMES, title: 'Bron' })).bytes); assert.ok(!/IFC(APPROVAL|PERSON|ACTOR|DOCUMENT|LIBRARY|CLASSIFICATION)/.test(none), 'what nobody has goes');
    }
    return 'ok';
  }, 60000);

  test('bridge list: what has no place is told and not bent, and another\'s approvals and suppliers are left alone (P-1582)', async (assert) => {
    const list = await parts(); const places = D.require('data/bridge-places'); const write = (file, changes, more) => places.write(bytesOf(file), Object.assign({ changes, names: list.NAMES, title: 'Bron' }, more)); const why = (got) => got.left.map((x) => `${x.name} ${x.why} ${x.n}`);
    const { text: file, ids } = bridge43(list, (m, x) => { const org = m.add("IFCORGANIZATION($,'Fabriken',$,$,$)"); const actor = m.add(`IFCACTOR('${m.G()}',$,$,$,$,#${org})`); m.add(`IFCRELASSIGNSTOACTOR('${m.G()}',$,$,$,(#${x[0]}),$,#${actor},#${m.add('IFCACTORROLE(.SUPPLIER.,$,$)')})`); m.add(`IFCRELASSOCIATESAPPROVAL('${m.G()}',$,$,$,(#${x[0]}),#${m.add("IFCAPPROVAL($,'Godk\\X\\E4nd g\\X\\E5ng 1',$,$,'Klar',$,$,$,$)")})`); });
    const got = await write(file, [{ ids: [ids[0]], facts: { Projektnummer: 'ett', Datum: '1 mars', 'Ärendedatum': '2026-01-01', 'Leverantör': 'Byrån', Status: 'Ny' } }, { ids: [ids[1]], facts: { Projektnummer: 'ett', Konstruktionsnummer: '1-1' } }, { ids: [ids[2]], facts: { Konstruktionsnummer: '2-2' } }]);
    assert.deepEqual(why(got).sort(), ['Datum date 1', 'Konstruktionsnummer one 1', 'Projektnummer number 2', 'Ärendedatum letter 1'].sort()); const said = text(got.bytes);
    assert.ok(said.includes("'Fabriken'") && /IFCAPPROVAL\(\$,'Godk\\X\\E4nd g/.test(said), 'theirs stands'); const back = await places.read(got.bytes, await classesOf(list, 'IFC4X3_ADD2')); assert.deepEqual([back.kinds[back.of[ids[0]]]['Leverantör'], back.kinds[back.of[ids[0]]].Status], ['Byrån', 'Ny'], 'and the app\'s own goes before it');
    assert.deepEqual(why(await write(file.replace('IFCBRIDGE(', 'IFCMARINEFACILITY('), [{ ids, facts: { 'Brons huvuddel': 'Underbyggnad', Konstruktionsnummer: '1-1' } }])), ['Konstruktionsnummer bridge 3', 'Brons huvuddel bridge 3']);
    assert.ok(/IFC2X3/.test(await write(file.replace('IFC4X3_ADD2', 'IFC2X3'), [{ ids, facts: { MB: '1' } }]).then(() => '', (err) => err.message)));
    return 'ok';
  }, 60000);

  test('bridge list: a group in the model is read, its facts are moved, and the copy has one group in the annex\'s order that the IDS passes (P-1582)', async (assert) => {
    const list = await parts(); const places = D.require('data/bridge-places');
    try {
      const classes = await classesOf(list, 'IFC4'); assert.ok(['IFCBEAM', 'IFCWALL', 'IFCREINFORCINGBAR', 'IFCBUILDINGELEMENTPROXY'].every((c) => classes.includes(c)) && !classes.some((c) => /OPENING|TYPE$|SPACE$|STOREY$|GRID$/.test(c)), 'objects only'); assert.ok((await classesOf(list, 'IFC4X3_ADD2')).includes('IFCBEARING'), 'IFC 4.3 has the bridge\'s own');
      assert.equal(list.NAMES.length, 19); const all = Object.assign(right(list), { Projektnummer: '1', Konstruktionsnummer: '2' });
      const ds = await load(bridge(list, (m, ids) => { facts(m, ids.slice(0, 2), 'Bro_Egen', all); facts(m, [ids[2]], 'Bro_Egen', Object.assign({}, all, { Datum: 'i går', Annat: 'x' })); }), 'Bro');
      assert.equal(await list.groupOf(ds.id), 'Bro_Egen'); const before = await list.read(ds.id, 'Bro_Egen', classes); assert.deepEqual(before.rows.map((r) => [r.name, r.storey, r.grouped.length, r.own.length]), [['Balk 1', 'Bro', 19, 19], ['Balk 2', 'Bro', 19, 19], ['Platta', 'Bro', 19, 19]]);
      const got = await places.apply(ds.id, list.changesOf(list.movesOf(before.rows)), { names: list.NAMES, from: 'Bro_Egen' }); assert.deepEqual(got.left.map((x) => [x.name, x.value]), [['Datum', 'i går']]);
      assert.deepEqual([await list.groupOf(ds.id), await list.groupOf(ds.id, 'Bro_Egen')], ['', 'Bro_Egen'], 'the group moved from is still it with one fact left (G813)'); assert.deepEqual((await list.read(ds.id, 'Bro_Egen', classes)).rows.map((x) => x.grouped), [[], [], ['Datum']]);
      const file = await list.bytesOf(ds.id); assert.deepEqual((text(file).match(/IFCPROPERTYSINGLEVALUE\('[^']*'/g) || []).map((x) => x.slice(24, -1)).sort(), ['Annat', 'Datum'], 'what found no place stays, and what is not the list\'s');
      const copy = await list.copyOf(ds.id, { group: 'G', classes }); assert.deepEqual([copy.objects, copy.whole, copy.all], [3, 2, 3], 'the date without a place is missing in one'); const step = await D.ensure(['step-values'], () => D.require('data/step-attr'));
      const inFile = text(copy.bytes); const set = /** @type {any} */ (/IFCPROPERTYSET\('[^']*',[^,]*,'G',\$,\(([^)]*)\)/.exec(inFile))[1].split(','); assert.deepEqual(set.map((x) => step.decodeString(/** @type {any} */ (new RegExp('\\n' + x + "=IFCPROPERTYSINGLEVALUE\\('([^']*)'").exec(inFile))[1])), list.NAMES, 'the annex\'s order');
      const ids = list.idsOf(D.require('data/bsdd-ids'), { group: 'G', schema: 'IFC4', classes }); const r = await D.require('data/ids-check').run(copy.bytes, ids); assert.deepEqual(r.summary.specs.filter((x) => !x.status).map((x) => x.name), ['Datum'], 'the copy is tried');
      const log = (await D.require('data/datasets').log(ds.id)).find((e) => e.details && e.details.op === 'ifc_facts'); assert.ok(log && !JSON.stringify(log).includes('i går'), 'the history has no values'); assert.ok(!(await D.require('data/recipes').steps(ds.id)).some((x) => x.op === 'ifc_facts'));
      // The history says what was done, and the step can be taken back, and done again, after the page has been read in anew.
      const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const step1 = D.t('bridgelist.step', { n: 3 });
      assert.equal(D.require('data/changelog').describe(log), step1); assert.equal(recipes.undoLabel(ds.id), step1);
      const again = async (undo, redo) => {
        await datasets.flushSaves(); await waitFor(async () => { const x = await idb.getUndo(ds.id); return x && x.undo.length === undo && x.redo.length === redo; }, 20000, 'what can be undone kept');
        datasets.close(ds.id); datasets.notify('remote', { id: ds.id, action: 'saved' }); assert.equal(recipes.canUndo(ds.id) || recipes.canRedo(ds.id), false, 'nothing in memory'); await recipes.recall(ds.id);
      };
      await again(1, 0); await recipes.undo(ds.id); assert.equal(await list.groupOf(ds.id), 'Bro_Egen'); assert.deepEqual((await list.read(ds.id, 'Bro_Egen', classes)).rows.map((r) => r.own.length), [19, 19, 19], 'the group is back'); assert.ok(!text(await list.bytesOf(ds.id)).includes('IFCAPPROVAL'));
      await again(0, 1); await recipes.redo(ds.id); assert.equal(text(await list.bytesOf(ds.id)), text(file), 'and the facts are in the places again');
      const made43 = bridge43(list); const spanned = await D.require('io/import').run(new File([made43.text], 'bro43.ifc'), { format: 'model' }, null, 'Bro 4.3'); made.push(spanned.id); const formats = (d) => D.require('io/export').formatsFor(d).map((f) => f.id);
      assert.ok(formats(spanned).includes('model-trafikverket') && !formats(ds).includes('model-trafikverket'), 'offered in Exportera for a bridge'); assert.equal(await D.require('io/export').exportDataset(spanned.id, 'model-trafikverket').then(() => false, (err) => !!err.told), true, 'nothing to gather is said');
      assert.deepEqual(list.problems(all, '2026-12-23'), []); assert.deepEqual(list.problems(Object.assign({}, all, { Datum: '2026-02-30', 'Ärendedatum': '2027-01-01', Rev: 'A', Status: '?', Konstruktionsdel: 'Farbana', 'Ärendenummer': '12' }), '2026-12-23').map((p) => p.name + ' ' + p.code), ['Ärendenummer case', 'Ärendedatum future', 'Status filler', 'Datum date', 'Rev-datum date', 'Konstruktionsdel code']);
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('bridge list: the card still tells what found no place when the group has been moved, also when it is opened anew (G813)', async (assert) => {
    const list = await parts(); const p = await start(); const q = (sel) => p.see('[data-card="bridge-list"] ' + sel);
    try {
      const ds = await load(bridge(list, (m, ids) => { facts(m, ids, list.GROUP, { BMUK: 'b', MB: 'm', SB: 's', Databas: 'd', Status: 'Klar', Datum: 'i höstas' }); }), 'Brolistan'); const { shell } = p;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => D.require('tests/open-check').row(document, 'bridge-list'), 20000, 'the row'); await p.press('[data-check-open="bridge-list"]'); await p.press('[data-card="bridge-list"] [data-bridgelist-run]'); await waitFor(() => q('[data-bridgelist-group-has="3"]'), 20000, 'the group is told');
      await p.press('[data-bridgelist-move]'); await waitFor(() => q('[data-bridgelist-unplaced="1"]') && !q('[data-bridgelist-run]').loading, 30000, 'what found no place'); assert.ok(q('[data-bridgelist-group-has="3"]'), 'the group is still there');
      assert.equal(await list.groupOf(ds.id), list.GROUP, 'known by its name');
    } finally { await p.leave(); await clean(); }
    return 'ok';
  }, 90000);
  test('bridge list: the IDS passes a model with the facts on every object, fails the empty ones, and holds no fault itself (P-1109)', async (assert) => {
    const list = await parts(); const tables = await D.require('data/ids-lint').tables(); const ids = D.require('data/bsdd-ids'); const run = D.require('data/ids-check').run;
    const classes = list.classesOf(tables, 'IFC4'); const text = list.idsOf(ids, { group: 'G', schema: 'IFC4', classes, date: '2026-12-23' }); const lint = await D.require('data/ids-lint').lint(text);
    assert.deepEqual([lint.ok, lint.specifications, lint.findings], [true, 19, []]);
    const all = right(list); const bytes = (m) => new TextEncoder().encode(m.text());
    const whole = await run(bytes(bridge(list, (m, x) => facts(m, x, 'G', all))), text); assert.deepEqual([whole.summary.specifications_pass, whole.summary.checks], [19, 57], 'three objects, never the opening');
    const nameless = bytes(bridge(list, (m, x) => { facts(m, x.slice(1), 'G', all); facts(m, [x[0]], 'G', Object.assign({}, all, { 'Granskad av': '', Rev: '', 'Rev-datum': '2026-03-02' })); }));
    const some = await run(nameless, text); assert.deepEqual(some.summary.specs.filter((x) => !x.status).map((x) => x.name), ['Rev', 'Granskad av'], 'an empty text is no fact');
    const lenient = await run(nameless, list.idsOf(ids, { group: 'G', schema: 'IFC4', classes, names: true })); assert.deepEqual([lenient.summary.specifications, lenient.summary.specs.filter((x) => !x.status).map((x) => x.name)], [16, ['Rev']]);
    return 'ok';
  }, 60000);

  test('bridge list: the old group leaves the type that held it too, when all it says is in the places (P-1367)', async (assert) => {
    const list = await parts(); const places = D.require('data/bridge-places');
    for (const datum of ['2026-03-01', 'i går']) {
      let ids = []; let type = 0; const file = bridge(list, (m, x) => { ids = x; const p = Object.entries({ BMUK: 'Hus', Datum: datum }).map(([k, v]) => m.add(`IFCPROPERTYSINGLEVALUE('${k}',$,${said(v)},$)`)); const set = m.add(`IFCPROPERTYSET('${m.G()}',$,'Gammal',$,(${p.map((i) => '#' + i).join(',')}))`); type = m.add(`IFCBEAMTYPE('${m.G()}',$,'T',$,$,(#${set}),$,$,$,.BEAM.)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${x[0]},#${x[1]}),#${type})`); }).text();
      const got = await places.write(bytesOf(file), { changes: [{ ids: ids.slice(0, 2), facts: { BMUK: 'Hus', Datum: datum } }], names: list.NAMES, title: 'Bron', from: 'Gammal' }); const out = text(got.bytes); const held = new RegExp(`#${type}=IFCBEAMTYPE\\([^;]*`).exec(out)[0];
      if (datum === 'i går') { assert.ok(/\(#\d+\)/.test(held) && out.includes("'Gammal'") && out.includes("'Datum'") && !out.includes("IFCPROPERTYSINGLEVALUE('BMUK'"), 'what has no place stays on the type: ' + held); continue; }
      assert.ok(/'T',\$,\$,\$,/.test(held) && !out.includes('IFCPROPERTYSET') && !out.includes('IFCPROPERTYSINGLEVALUE'), 'the group is gone: ' + held);
      assert.deepEqual((await places.read(got.bytes, await classesOf(list, 'IFC4'))).kinds.map((k) => k.BMUK).filter(Boolean), ['Hus'], 'and the fact is in its place');
    }
    return 'ok';
  });

  test('bridge list: all 19 facts are tried in IFC\'s own places, with the outcome ifctester gives, and only the tie to each object is out of reach (P-1623)', async (assert) => {
    const list = await parts(); const { run } = D.require('data/ids-check'); const { lint } = D.require('data/ids-lint'); const known = D.require('tests/fixtures/bridge-facts'); const places = D.require('data/bridge-places');
    const bytes = (s) => new TextEncoder().encode(s); const failed = (r) => r.summary.specs.filter((x) => !x.status).map((x) => x.name); const faults = async (s) => (await lint(s)).findings.filter((f) => f.severity === 'error').map((f) => `${f.rule} ${f.message}`);
    assert.deepEqual(await faults(known.IDS), []); assert.deepEqual(failed(await run(bytes(known.IFC), known.IDS)), [], 'the whole file');
    for (const [what, edits, want] of known.CASES) assert.deepEqual(failed(await run(bytes(known.broken(edits)), known.IDS)), want, what);
    // The app's own file for the same facts: that they are there, and dates as dates; no form of a value is made up.
    const values = Object.assign(right(list), { Projektnummer: 'P-1', Konstruktionsnummer: '1-1' });
    for (const schema of ['IFC4X3_ADD2', 'IFC4']) {
      let ids = []; const plain = bridge(list, (_m, x) => { ids = x; }).text(); const model = schema === 'IFC4' ? { text: plain, ids } : bridge43(list); const classes = await classesOf(list, schema);
      const own = D.require('data/bridge-ids').make(D.require('data/bsdd-ids'), { schema, classes, date: '2026-12-23' }); assert.deepEqual(await faults(own), [], schema);
      const write = async (more) => (await places.write(bytes(model.text), { changes: [{ ids: model.ids, facts: Object.assign({}, values, more) }], names: list.NAMES, title: 'Bron' })).bytes;
      const whole = await run(await write({}), own); assert.deepEqual([failed(whole), whole.summary.specifications], [[], 30], schema);
      const less = await write({ Leverantör: '', Databas: '', 'Granskad av': '' }); assert.deepEqual(failed(await run(less, own)).map((n) => n.split(':')[0]).filter((n, i, all) => all.indexOf(n) === i).sort(), ['Databas', 'Granskad av', 'Leverantör'], 'what is missing is told by its name');
      // A project and a bridge that have a word for a name have no number (P-1367); ifctester says the same.
      assert.deepEqual(failed(await run(bytes(model.text.replace(/(IFCPROJECT\('[^']*',[^,]*,)'[^']*'/, "$1'Bron'").replace(/((?:IFCBRIDGE|IFCBUILDING)\('[^']*',[^,]*,)'[^']*'/, "$1'Bron'")), own)).filter((x) => /^(Projektnummer|Konstruktionsnummer)$/.test(x)), ['Projektnummer', 'Konstruktionsnummer'], schema);
    }
    return 'ok';
  }, 60000);

  test('bridge list: a try begun just before the page is drawn anew is answered in the card that then stands there (P-3291)', async (assert) => {
    const list = await parts(); const p = await start(); const q = (sel) => p.see('[data-card="bridge-list"] ' + sel);
    try {
      const ds = await load(bridge(list), 'Bron som ritas om'); const { shell } = p; await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => D.require('tests/open-check').row(document, 'bridge-list'), 20000, 'the row'); await p.press('[data-check-open="bridge-list"]'); await p.press('[data-card="bridge-list"] [data-bridgelist-run]'); await waitFor(() => q('[data-bridgelist-table]'), 20000, 'the objects');
      // The model's last word of a change comes while its file is tried.
      const was = p.see('[data-card="bridge-list"]'); await p.choose('[data-bridgelist-ids-of]', 'group'); await p.press('[data-bridgelist-ids]'); shell.store.set({ datasets: shell.store.get().datasets.map((d) => (d.id === ds.id ? Object.assign({}, d, { updatedAt: new Date(Date.now() + 1000).toISOString() }) : d)) });
      await waitFor(() => { const now = p.see('[data-card="bridge-list"]'); return now && now !== was; }, 10000, 'a card of its own'); await waitFor(() => q('[data-bridgelist-result$="/19"]'), 20000, 'the answer in the new card, of what was asked about');
    } finally { await p.leave(); await clean(); }
    return 'ok';
  }, 90000);

  test('bridge list: the card reads the objects, fills in many and one, writes them in the model and exports the copy (P-1109, P-1582)', async (assert) => {
    const list = await parts(); const idb = D.require('platform/storage/idb'); const p = await start(); const q = (sel) => p.see('[data-card="bridge-list"] ' + sel); const filledIn = () => { const x = q('[data-bridgelist-filled]'); return x && x.getAttribute('data-bridgelist-filled'); };
    try {
      await idb.deleteSetting('bridgelist'); const ds = await load(bridge(list, (m, ids) => { facts(m, [ids[0]], 'Gammal', { BMUK: 'b', MB: 'm', SB: 's', Databas: 'd', Status: 'Klar' }); }), 'Bron'); const { shell } = p;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => D.require('tests/open-check').row(document, 'bridge-list'), 20000, 'the row'); await p.press('[data-check-open="bridge-list"]'); await p.press('[data-card="bridge-list"] [data-bridgelist-run]'); await waitFor(() => q('[data-bridgelist-table="3"]'), 20000, 'the objects');
      assert.equal(q('[data-bridgelist-missing]').getAttribute('data-bridgelist-missing'), '3'); assert.ok(q('[data-bridgelist-group-has="1"]'), 'the group of the model\'s own is told');
      await p.press('[data-bridgelist-move]'); await waitFor(() => !q('[data-bridgelist-group-has]') && q('[data-bridgelist-table="3"]') && !q('[data-bridgelist-run]').loading, 30000, 'the facts moved'); assert.equal(await list.groupOf(ds.id), '');
      await p.write('[data-bridgelist-fact="Leverantör"]', 'Exempel AB'); await p.write('[data-bridgelist-fact="Ärendedatum"]', '2026-12-23'); await p.press('[data-bridgelist-fill]');
      assert.equal(filledIn(), '6', 'two facts on three objects'); const grid = q('[data-bridgelist-table]'); const put = (key, value, g = q('[data-bridgelist-table]')) => g.dispatchEvent(new CustomEvent('dm-cell-commit', { detail: { rowIndex: 1, colIndex: 4 + list.NAMES.indexOf(key), column: { key }, value, original: null } }));
      put('Rev', 'B'); assert.equal(filledIn(), '7'); assert.ok(q('[data-bridgelist-table]') === grid, 'the table stands'); put('Projektnummer', '4711'); assert.equal(filledIn(), '10', 'the project\'s number is everybody\'s');
      await p.choose('[data-bridgelist-show]', 'Rev'); await waitFor(() => q('[data-bridgelist-table="2"]'), 5000, 'those without Rev');
      await p.press('[data-bridgelist-ids]'); await waitFor(() => q('[data-bridgelist-result$="/30"]'), 30000, 'IFC\'s own places tried'); assert.equal(q('[data-bridgelist-tied]').getAttribute('data-bridgelist-tied'), '3', 'the tie per object is the app\'s own');
      await p.press('[data-bridgelist-save]'); const first = await waitFor(() => p.saved.find((x) => /_IFC\.ids$/.test(x.name)), 10000, 'the file of the places'); assert.ok(!(await first.blob.text()).includes(list.GROUP));
      await p.choose('[data-bridgelist-ids-of]', 'group'); await waitFor(() => !q('[data-bridgelist-result]'), 5000, 'the other is not yet tried');
      await p.press('[data-bridgelist-ids]'); await waitFor(() => q('[data-bridgelist-result="2/19"]'), 30000, 'the copy tried with what is filled in: the project and the supplier on all').catch((err) => { throw new Error(`${err.message}; the card: ${p.see('[data-card="bridge-list"]').innerText.replace(/\s+/g, ' ').slice(0, 1500)}`); });
      await p.press('[data-bridgelist-save]'); const file = await waitFor(() => p.saved.find((x) => /Brolista\.ids$/.test(x.name)), 10000, 'the file'); assert.ok((await file.blob.text()).includes(list.GROUP));
      await p.press('[data-bridgelist-export]'); await waitFor(() => q('[data-bridgelist-error]'), 5000, 'written first');
      await p.press('[data-bridgelist-write]'); await waitFor(() => q('[data-bridgelist-unplaced="1"]') && filledIn() === '3' && !q('[data-bridgelist-run]').loading, 30000, 'the case\'s date without its number stays filled in'); assert.equal(q('[data-bridgelist-why]').getAttribute('data-bridgelist-why'), 'letter');
      await p.write('[data-bridgelist-group]', 'Pset_Bro'); await waitFor(() => q('[data-bridgelist-error]'), 5000, 'the standard\'s names are not taken'); await p.write('[data-bridgelist-group]', 'Bro_Uppgifter'); await waitFor(async () => { const x = await idb.getSetting('bridgelist', null); return x && x.group === 'Bro_Uppgifter' && !q('[data-bridgelist-error]'); }, 10000, 'the name kept');
      const got = await D.require('io/export').exportDataset(ds.id, 'model-trafikverket'); const said = await got.blob.text(); assert.ok(/Trafikverket\.ifc$/.test(got.filename) && said.includes("'Bro_Uppgifter'") && said.includes("IFCLABEL('4711')")); assert.ok(!text(await list.bytesOf(ds.id)).includes('IFCPROPERTYSET'), 'the model has no group');
      await p.press('[data-bridgelist-undo]'); await p.press('[data-bridgelist-export]'); await waitFor(() => p.saved.some((x) => /\.ifc$/.test(x.name)) || document.querySelector('dialog[open]'), 20000, 'the review or the file');
    } finally {
      // The review of the export is a modal dialog: left open it keeps the focus from everything the tests after this one draw.
      for (const x of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (x).close();
      await idb.deleteSetting('bridgelist'); await p.leave(); await clean();
    }
    return 'ok';
  }, 120000);
})();
