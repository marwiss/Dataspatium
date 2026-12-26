// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The three-way merge of two edited copies of one plan (P-378 a): what is taken, what is a conflict and how a choice settles it, ids
 * that differ, a comprehensive plan's sections and links, the nearest common version, one step to undo, and the part in the inspector.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const pm = D.require('data/plan-merge');
  const plan = D.require('data/plan');
  const DP = plan.DP_COLUMNS.map((c) => c.name); const OP = plan.OP_COLUMNS.map((c) => c.name);
  const cell = (i, w = 1) => JSON.stringify({ type: 'Polygon', coordinates: [[[15.2 + i * 0.001, 59.27], [15.2 + (i + w) * 0.001, 59.27], [15.2 + (i + w) * 0.001, 59.271], [15.2 + i * 0.001, 59.271], [15.2 + i * 0.001, 59.27]]] });
  const row = (cols, more) => Object.assign(Object.fromEntries(cols.map((c) => [c, ''])), more);
  const dp = (objektid, objekttyp, beteckning, formulering, geometri, more) => row(DP, Object.assign({ objektid, objekttyp, beteckning, formulering, geometri }, more));
  const state = (columns, areas, more) => Object.assign({ columns, areas: areas.map((r, i) => Object.assign({ _rowid: i + 1, }, r, { ordning: i })), sections: [], links: [], facts: {} }, more);
  /** A state's areas with some changed by id; null removes. */
  const edit = (areas, changes, added = []) => areas.filter((r) => changes[r.objektid] !== null).map((r) => Object.assign({}, r, changes[r.objektid] || {})).concat(added);
  const BASE = [dp('p', 'planomrade', 'DP 1', 'Kvarteret', cell(0, 4)), dp('b', 'anvandning', 'B', 'Bostäder', cell(0)), dp('s', 'anvandning', 'S', 'Skola', cell(1)),
    dp('h', 'egenskap', 'h1', 'Nockhöjd 12 meter', cell(0), { varde: '12', egenskaper: '{"reglerarAnvandningsbestammelse":["b","s"],"motiv":"Skala"}' }), dp('e', 'egenskap', 'e1', 'Byggnadsarea 200 m²', cell(1), { varde: 200 })];
  const texts = (r) => r.areas.map((x) => [x.beteckning, x.formulering].join(' '));

  test('plan merge: what only one copy changed is taken from both, an object gone leaves no link behind, and nothing is a conflict', (assert) => {
    const ours = state(DP, edit(BASE, { h: { formulering: 'Nockhöjd 10 meter', varde: '10' } }), { facts: { status: 'samråd', namn: 'Kvarteret' } });
    const theirs = state(DP, edit(BASE, { b: { geometri: cell(0, 2) }, s: null, h: { egenskaper: '{"motiv":"Skala och ljus","reglerarAnvandningsbestammelse":["b","s"]}' }, e: null }, [dp('n', 'egenskap', 'n1', 'Träd bevaras', cell(2))]), { facts: { status: 'granskning', namn: 'Kvarteret' } });
    const r = pm.merge(state(DP, BASE, { facts: { status: 'samråd', namn: 'Kvarteret' } }), ours, theirs);
    assert.deepEqual(r.conflicts, []); assert.equal(r.open, 0);
    assert.deepEqual(texts(r), ['DP 1 Kvarteret', 'B Bostäder', 'h1 Nockhöjd 10 meter', 'n1 Träd bevaras']);
    assert.equal(r.areas[1].geometri, cell(0, 2), 'their shape');
    assert.deepEqual(JSON.parse(r.areas[2].egenskaper), { reglerarAnvandningsbestammelse: ['b'], motiv: 'Skala och ljus' }, 'our height with their motive, and no link to the use that is gone');
    assert.deepEqual(r.facts, { status: 'granskning' });
    assert.deepEqual(r.taken.map((x) => x.op), ['change', 'change', 'delete', 'change', 'delete', 'add']);
    const patch = pm.patchOf(ours, r);
    assert.deepEqual(patch.map((x) => [x.table, x.rowid, !!x.row]), [['data', 2, true], ['data', 4, true], ['data', 6, true], ['data', 3, false], ['data', 5, false]], 'only the rows that differ');
    return 'ok';
  });

  test('plan merge: the same change twice is none, two different ones are a conflict that a choice settles, whole provisions only', (assert) => {
    const both = { formulering: 'Nockhöjd 9 meter', varde: '9' };
    assert.equal(pm.merge(state(DP, BASE), state(DP, edit(BASE, { h: both })), state(DP, edit(BASE, { h: both }))).conflicts.length, 0);
    const ours = state(DP, edit(BASE, { h: { formulering: 'Nockhöjd 10 meter', varde: '10' }, b: { geometri: cell(0, 2) }, e: null }));
    const theirs = state(DP, edit(BASE, { h: { varde: '14' }, b: { geometri: cell(0, 3) }, e: { formulering: 'Byggnadsarea 300 m²' }, s: { geometri: cell(1, 2) } }));
    const r = pm.merge(state(DP, BASE), ours, theirs);
    assert.deepEqual(r.conflicts.map((c) => c.key), ['area:b:geometry', 'area:h:provision', 'area:e:whole']); assert.equal(r.open, 3);
    assert.deepEqual([r.conflicts[1].base, r.conflicts[1].ours], ['h1 Nockhöjd 12 meter', 'h1 Nockhöjd 10 meter']);
    assert.ok(r.conflicts[0].geometry.ours === cell(0, 2) && r.conflicts[0].geometry.theirs === cell(0, 3), 'both shapes for the map');
    assert.equal(r.conflicts[2].gone, 'ours');
    const settled = pm.merge(state(DP, BASE), ours, theirs, { 'area:b:geometry': 'theirs', 'area:h:provision': 'theirs', 'area:e:whole': 'theirs' });
    assert.equal(settled.open, 0);
    const h = settled.areas.find((x) => x.objektid === 'h');
    assert.deepEqual([h.formulering, h.varde], ['Nockhöjd 12 meter', '14'], 'the whole provision from one side');
    assert.ok(settled.areas.some((x) => x.formulering === 'Byggnadsarea 300 m²') && settled.areas.find((x) => x.objektid === 'b').geometri === cell(0, 3));
    const mine = pm.merge(state(DP, BASE), ours, theirs, { 'area:b:geometry': 'ours', 'area:h:provision': 'ours', 'area:e:whole': 'ours' });
    assert.ok(mine.open === 0 && !mine.areas.some((x) => x.beteckning === 'e1') && mine.areas.find((x) => x.objektid === 's').geometri === cell(1, 2), 'ours, and what was no conflict from theirs');
    return 'ok';
  });

  test('plan merge: a copy with new ids is matched by kind and geometry, a ring drawn from another corner is the same, and a new use follows the area the other side reshaped', (assert) => {
    const ID = { p: 'P9', b: 'B9', s: 'S9', h: 'H9', e: 'E9' };
    const turned = (g) => { const c = JSON.parse(g).coordinates[0].slice(0, 4); return JSON.stringify({ type: 'Polygon', coordinates: [[c[2], c[1], c[0], c[3], c[2]]] }); };
    const again = BASE.map((r) => Object.assign({}, r, { objektid: ID[r.objektid], geometri: turned(r.geometri), egenskaper: r.egenskaper.replace('"b","s"', '"B9","S9"') }));
    let r = pm.merge(state(DP, BASE), state(DP, BASE), state(DP, again));
    assert.deepEqual([r.conflicts.length, r.taken.length], [0, 0], 'nothing has changed: ' + JSON.stringify(r.taken));
    r = pm.merge(state(DP, BASE), state(DP, BASE), state(DP, edit(again, { E9: { formulering: 'Byggnadsarea 250 m²' } }, [dp('N9', 'egenskap', 'f1', 'Tegel', cell(0), { egenskaper: '{"reglerarAnvandningsbestammelse":["B9"]}' })])));
    assert.deepEqual(r.areas.map((x) => x.objektid), ['p', 'b', 's', 'h', 'e', 'N9'], 'our ids stand');
    assert.equal(r.areas[4].formulering, 'Byggnadsarea 250 m²');
    assert.equal(r.areas[5].egenskaper, '{"reglerarAnvandningsbestammelse":["b"]}', 'the new provision names our use');
    r = pm.merge(state(DP, BASE), state(DP, edit(BASE, { b: { geometri: cell(0, 2) } })), state(DP, BASE.concat([dp('d', 'anvandning', 'C', 'Centrum', cell(0))])));
    assert.equal(r.areas.find((x) => x.objektid === 'd').geometri, cell(0, 2), 'BC on one area');
    return 'ok';
  });

  test('plan merge G682: a shape carried to another coordinate system and back is the same to a centimetre, and one moved further is not', (assert) => {
    const nudged = (g, d) => { const c = JSON.parse(g).coordinates[0].slice(0, 4).map((p, i) => [p[0] + (i % 2 ? d : -d), p[1] + d]); return JSON.stringify({ type: 'MultiPolygon', coordinates: [[[c[1], c[2], c[3], c[0], c[1]]]] }); };
    const from = (d) => BASE.map((r) => Object.assign({}, r, { geometri: nudged(r.geometri, d) }));
    // 6e-8 degrees are some 7 mm north and 3 mm east, on the edge between two rounded values.
    let r = pm.merge(state(DP, BASE), state(DP, edit(BASE, { b: { geometri: cell(0, 2) } })), state(DP, from(6e-8))); assert.deepEqual([r.conflicts.length, r.taken.length], [0, 0], JSON.stringify(r.taken)); assert.equal(r.areas.find((x) => x.objektid === 'b').geometri, cell(0, 2), 'our change stands');
    r = pm.merge(state(DP, BASE), state(DP, edit(BASE, { b: { geometri: cell(0, 2) } })), state(DP, from(5e-7))); assert.deepEqual(r.conflicts.map((c) => c.key), ['area:b:geometry'], 'five centimetres are a change');
    return 'ok';
  });

  test('plan merge: a comprehensive plan\'s sections and links merge, and a copy with its map alone removes no text', (assert) => {
    const op = (objektid, namn, precisering) => row(OP, { objektid, tema: 'markochvattenanvandning', innehallstyp: 'Bostäder', namn, precisering, geometri: cell(objektid.length) });
    const areas = [op('a', 'Norra', 'Tätt'), op('bb', 'Södra', 'Glest')];
    const section = (avsnitt, rubrik, text, ordning) => ({ _rowid: ordning + 1, avsnitt, dokument: 'plan.docx', rubrik, text, typ: 'Ställningstagande', ordning });
    const link = (n, avsnitt, objektid) => ({ _rowid: n, avsnitt, objektid, dokument: 'plan.docx', typ: '', kalla: 'modell' });
    const texts3 = [section('x', 'Norra', 'Bygg', 0), section('y', 'Södra', 'Vänta', 1)]; const links3 = [link(1, 'x', 'a'), link(2, 'y', 'bb')];
    const base = state(OP, areas, { sections: texts3, links: links3 });
    const ours = state(OP, edit(areas, { a: { precisering: 'Tätare' } }), { sections: [Object.assign({}, texts3[0], { text: 'Bygg nu' }), texts3[1]], links: links3 });
    const theirs = state(OP, areas, { sections: [texts3[0], Object.assign({}, texts3[1], { text: 'Börja' }), section('z', 'Skolor', 'Fler', 2)], links: [links3[0], link(3, 'z', 'bb')] });
    const r = pm.merge(base, ours, theirs);
    assert.equal(r.conflicts.length, 0);
    assert.deepEqual(r.sections.map((s) => s.text), ['Bygg nu', 'Börja', 'Fler']);
    assert.deepEqual(r.links.map((l) => l.avsnitt + l.objektid), ['xa', 'zbb']);
    assert.deepEqual(r.areas.map((a) => [a.precisering, a.egenskaper]), [['Tätare', ''], ['Glest', '{"dokument":["Skolor"]}']]);
    const map = pm.merge(base, ours, state(OP, edit(areas, { bb: { namn: 'Söder' } })));
    assert.deepEqual([map.sections.length, map.links.length, map.areas[1].namn], [2, 2, 'Söder']);
    const clash = pm.merge(base, ours, state(OP, areas, { sections: [Object.assign({}, texts3[0], { text: 'Riv' }), texts3[1]], links: links3 }));
    assert.deepEqual(clash.conflicts.map((c) => [c.what, c.group, c.ours, c.theirs]), [['section', 'text', 'Bygg nu', 'Riv']]);
    return 'ok';
  });

  test('plan merge: a land use\'s own colour changed in one copy alone is noticed, taken and settled by itself (P-1633)', (assert) => {
    const use = (objektid, innehallstyp, farg) => row(OP, { objektid, tema: 'markochvattenanvandning', innehallstyp, namn: objektid, farg, geometri: cell(objektid.length) });
    const areas = [use('a', 'Bostadsbebyggelse', ''), use('bb', 'Grönområde', '#a8d08d')]; const base = state(OP, areas); const colours = (r) => r.areas.map((x) => x.farg);
    const r = pm.merge(base, state(OP, edit(areas, { a: { namn: 'Norra' } })), state(OP, edit(areas, { a: { farg: '#ffd37f' }, bb: { farg: '' } })));
    assert.deepEqual([r.conflicts.length, colours(r), r.areas[0].namn], [0, ['#ffd37f', ''], 'Norra'], 'their colour, also when it is taken away, with our name');
    const both = pm.merge(base, state(OP, edit(areas, { a: { farg: '#112233' } })), state(OP, edit(areas, { a: { farg: '#ffd37f' } })));
    assert.deepEqual(both.conflicts.map((c) => [c.group, c.ours, c.theirs]), [['farg', '#112233', '#ffd37f']]); assert.ok(D.require('ui/i18n').has('planmerge.group.farg'));
    // A detailed plan's colour follows its provision and is no difference of its own.
    const d = pm.merge(state(DP, BASE), state(DP, BASE), state(DP, edit(BASE, { b: { farg: 'Gul' } }))); assert.deepEqual([d.conflicts.length, d.taken.length], [0, 0]);
    return 'ok';
  });

  test('plan merge: a plan without the column for colours takes the other copy\'s colours, also in its table and undone (P-1649)', async (assert) => {
    const datasets = D.require('data/datasets'); const edit2 = D.require('data/plan-edit'); const ids = []; const facts = { slag: 'oversiktsplan', namn: 'ÖP', kommunkod: '1880' };
    const use = (objektid, namn, farg) => row(OP, { objektid, tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', namn, farg, geometri: cell(objektid.length) });
    const without = plan.OP_COLUMNS.filter((c) => c.name !== 'farg'); const less = (r) => { const x = Object.assign({}, r); delete x.farg; return x; }; const bare = [use('a', 'Norra'), use('bb', 'Södra')].map(less);
    const make = async (name, columns, rows) => { const d = await datasets.create({ name, kind: 'plan', columns, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), columns) }); ids.push(d.id); const x = await datasets.ensureOpen(d.id); x.meta.plan = facts; await x.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(facts)]); await datasets.save(d.id); return d.id; };
    try {
      const mine = await make('Äldre', without, bare); const other = await make('Ur QGIS', plan.OP_COLUMNS, [use('a', 'Norra', '#ffd37f'), use('bb', 'Södra', '')]);
      const ours = await pm.stateOfDataset(mine); const theirs = await pm.stateOfDataset(other); const base = await pm.stateOfDataset(mine); assert.ok(!ours.columns.includes('farg'));
      const r = pm.merge(base, ours, theirs); assert.deepEqual([r.open, r.areas.map((x) => x.farg), pm.patchOf(ours, r).length], [0, ['#ffd37f', ''], 1], 'only the row with a colour');
      // Nothing to take: the plan gets no column.
      assert.ok(!pm.merge(base, ours, Object.assign({}, theirs, { areas: theirs.areas.map((x) => Object.assign({}, x, { farg: '' })) })).columns.includes('farg'));
      await pm.apply(mine, ours, r, { id: other, name: 'Ur QGIS', state: theirs }); const colours = async () => (await pm.stateOfDataset(mine)).areas.map((x) => x.farg || ''); assert.deepEqual(await colours(), ['#ffd37f', '']); assert.ok((await datasets.columns(mine)).some((c) => c.name === 'farg'));
      await edit2.undo(mine); assert.deepEqual(await colours(), ['', ''], 'undone');
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'ok';
  });

  test('plan merge: a comprehensive plan\'s decisions, underlag and references merge as records, the same document is one, and what both changed is a choice', (assert) => {
    const PLAN = 'b7e3b2f1-4d66-4d7f-8c1f-2b3c4d5e6f70'; const own = { id: 'O', organisation: 'Kommunen', diarienummer: 'KS 1', handelse: [{ handelsetyp: 'fattat', datum: '2026-04-01' }], paverkar: [{ identitet: PLAN, objekttyp: 'oversiktsplan' }] };
    const paper = (namn, more) => Object.assign({ namn, producentensIdentitet: namn + '.pdf', tidsstampel: '2026-01-01' }, more);
    const facts = (more) => Object.assign({ slag: 'oversiktsplan', objektid: PLAN, beslutId: 'O', diarienummer: 'KS 1', digitaltUrsprung: true, beslut: 1, beslutslista: [own], underlag: [{ typ: 'Miljökonsekvensbeskrivning', dokument: [paper('mkb'), paper('mkb-bilaga')] }], dokumentreferenser: [paper('plan')], dokument: ['plan.docx'] }, more);
    const side = (more) => state(OP, [], { facts: facts(more) }); const base = side({});
    assert.deepEqual([pm.merge(base, side({}), side({})).facts, pm.merge(base, side({}), side({})).taken], [{}, []], 'nothing has changed');
    const second = { id: 'T', organisation: 'Kommunen', diarienummer: 'KS 2', handelse: [{ handelsetyp: 'fattat', datum: '2026-05-01' }] };
    const theirs = side({ digitaltUrsprung: false, beslut: 2, beslutslista: [own, second], underlag: [{ typ: 'Miljökonsekvensbeskrivning', dokument: [paper('mkb', { tidsstampel: '2026-02-02' })] }, { typ: 'Översiktsplan', dokument: [paper('op')] }], dokumentreferenser: [paper('plan'), paper('karta')], dokument: ['plan.docx', 'karta.docx'] });
    const ours = side({ diarienummer: 'KS 9', underlag: [{ typ: 'Miljökonsekvensbeskrivning', dokument: [paper('mkb', { lank: 'https://kommun.example/mkb.pdf' }), paper('mkb-bilaga')] }, { typ: 'Länsstyrelsens granskningsyttrande', dokument: [paper('yttrande')] }] });
    const r = pm.merge(base, ours, theirs);
    assert.deepEqual(r.conflicts, []);
    assert.deepEqual(r.facts.underlag, [{ typ: 'Miljökonsekvensbeskrivning', dokument: [paper('mkb', { tidsstampel: '2026-02-02', lank: 'https://kommun.example/mkb.pdf' })] }, { typ: 'Länsstyrelsens granskningsyttrande', dokument: [paper('yttrande')] }, { typ: 'Översiktsplan', dokument: [paper('op')] }]);
    assert.deepEqual([r.facts.beslutslista, r.facts.beslut, r.facts.digitaltUrsprung, r.facts.dokument, r.facts.dokumentreferenser.length, 'diarienummer' in r.facts], [[own, second], 2, false, ['plan.docx', 'karta.docx'], 2, false], 'a yes stays a yes, and our own number stands');
    assert.deepEqual(r.taken.map((x) => x.op + ' ' + x.what), ['change fact', 'add decision', 'change paper', 'delete paper', 'add paper', 'add reference']);
    // The same decision under another id is one, and what names it follows ours.
    const again = side({ beslutslista: [Object.assign({}, own, { id: 'N', rubrik: 'Antagande' })], beslutId: 'N' });
    const met = pm.merge(base, side({}), again); assert.deepEqual([met.conflicts, met.facts], [[], { beslutslista: [Object.assign({}, own, { rubrik: 'Antagande' })] }]);
    const clash = pm.merge(base, side({ beslutslista: [own, second], beslut: 2 }), side({ beslutslista: [own, Object.assign({}, second, { handelse: [{ handelsetyp: 'fattat', datum: '2026-06-06' }] })], beslut: 2 }));
    assert.deepEqual(clash.conflicts.map((c) => [c.what, c.group, c.ours, c.theirs]), [['decision', 'handelse', 'fattat 2026-05-01', 'fattat 2026-06-06']]);
    const settled = pm.merge(base, side({ beslutslista: [own, second], beslut: 2 }), side({ beslutslista: [own, Object.assign({}, second, { handelse: [{ handelsetyp: 'fattat', datum: '2026-06-06' }] })], beslut: 2 }), { [clash.conflicts[0].key]: 'theirs' });
    assert.equal(settled.facts.beslutslista[1].handelse[0].datum, '2026-06-06');
    // A copy whose file had no lists removes none; one with two alike keeps both.
    const bare = side({}); for (const k of ['beslutslista', 'underlag', 'dokumentreferenser', 'dokument', 'beslut']) delete bare.facts[k];
    assert.deepEqual(pm.merge(base, side({}), bare).facts, {});
    const twice = { underlag: [{ typ: 'Översiktsplan', dokument: [paper('op'), paper('op')] }] };
    assert.deepEqual(pm.merge(side(twice), side(twice), side(twice)).facts, {});
    return 'ok';
  });

  test('plan merge: undoing a merge takes no step of the person\'s own out of the recipe', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes');
    const d = await datasets.create({ name: 'Steg', columns: [{ name: 'a', type: 'text' }], rows: [['1'], ['2']] });
    try {
      const set = (rowid, value, options) => recipes.apply(d.id, 'edit_cell', { rowid, column: 'a', value }, options);
      const kept = async () => (await recipes.steps(d.id)).map((s) => s.params.value);
      await set(1, 'mitt'); await set(2, 'serverns', { logAction: 'refresh' });
      assert.deepEqual(await kept(), ['mitt']);
      await recipes.undo(d.id); assert.deepEqual(await kept(), ['mitt'], 'the merge undone');
      await recipes.redo(d.id); assert.deepEqual(await kept(), ['mitt'], 'and done again');
      await recipes.undo(d.id); await recipes.undo(d.id); assert.deepEqual(await kept(), [], 'the own step undone');
    } finally { await datasets.remove(d.id); }
    return 'ok';
  });

  test('plan merge: the nearest version is proposed, the conflict is chosen and shown in the part, and the merge is one step to undo with the plan before it kept', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes');
    const make = async (name, rows, facts) => {
      const d = await datasets.create({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) });
      await write(d.id, facts); return d.id;
    };
    const write = async (id, facts) => {
      const handle = await datasets.ensureOpen(id);
      handle.meta.plan = Object.assign({ slag: 'detaljplan', beteckning: 'DP 1', namn: 'Kvarteret', kommunkod: '1880' }, facts);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(handle.meta.plan)]);
      await datasets.save(id);
    };
    const ids = []; let view = null;
    try {
      const ours = await make('Min', BASE, { status: 'samråd' }); ids.push(ours);
      const run = async (sql, args) => (await datasets.ensureOpen(ours)).engine.run(sql, args);
      await run("update data set formulering = 'Skolor' where objektid = 's'"); await datasets.snapshot(ours, 'Äldre');
      await run("update data set formulering = 'Skola' where objektid = 's'"); await datasets.snapshot(ours, 'Utskickad');
      await run("update data set formulering = 'Nockhöjd 10 meter', varde = '10' where objektid = 'h'"); await datasets.save(ours);
      const theirs = await make('Kopian', edit(BASE, { h: { formulering: 'Nockhöjd 14 meter', varde: '14' }, e: null }), { status: 'granskning' }); ids.push(theirs);
      const list = (await datasets.list('all')).filter((d) => ids.includes(d.id));
      const before = JSON.stringify(await pm.stateOfDataset(ours)); const copy = JSON.stringify(await pm.stateOfDataset(theirs));
      let done = 0; const shapes = [];
      const mapEl = document.createElement('div');
      const map = { el: mapEl, drawShapes: (list2) => { shapes.push(list2.map((f) => f.properties.side).join('+')); return list2.length; }, fitShapes() {} };
      const ctx = { store: { get: () => ({ datasets: list }) }, shell: { log() {} }, ui: { toast: { show() {} } } };
      view = D.require('ui/bearbeta/plan-merge-view').create(ctx, { ds: list.find((d) => d.id === ours), other: { id: theirs, name: 'Kopian' }, map: () => map, onDone: () => { done += 1; }, onClose() {} });
      document.body.appendChild(view.el); await view.ready;
      const q = (sel) => /** @type {any} */ (view.el.querySelector(sel)); const press = (sel) => (q(sel).querySelector('button') || q(sel)).click();
      assert.equal(view.state.error, ''); assert.equal(view.state.bases[0].label, 'Utskickad', 'the nearest: ' + view.state.bases.map((b) => b.label + ' ' + b.distance).join(', '));
      assert.equal(q('[data-plan-merge-open]').getAttribute('data-plan-merge-open'), '1');
      assert.ok(q('[data-plan-merge-conflict="area:h:provision"]').textContent.includes('Nockhöjd 14 meter'));
      assert.ok(q('[data-plan-merge-taken]').textContent.includes(D.t('plan.field.status') + ': samråd → granskning'), 'which of the plan\'s facts: ' + q('[data-plan-merge-taken]').textContent);
      press('[data-plan-merge-map]'); assert.equal(shapes[shapes.length - 1], 'ours+theirs', 'both on the map'); assert.equal(q('[data-plan-merge-map] button').getAttribute('aria-pressed'), 'true', 'and the button says so');
      const pick = q('[data-plan-merge-pick="area:h:provision"]'); pick.value = 'theirs'; pick.dispatchEvent(new Event('change'));
      assert.ok(!q('[data-plan-merge-open]'), 'settled');
      press('[data-plan-merge-apply]');
      for (let i = 0; i < 250 && !done && !view.state.error; i++) await new Promise((r) => setTimeout(r, 40));
      assert.equal(view.state.error, ''); assert.equal(done, 1);
      const after = await pm.stateOfDataset(ours);
      assert.deepEqual(after.areas.map((r) => r.formulering), ['Kvarteret', 'Bostäder', 'Skola', 'Nockhöjd 14 meter']);
      assert.ok(after.facts.status === 'granskning' && after.facts.antal.egenskap === 1, 'the status and the counts');
      assert.deepEqual((await datasets.listVersions(ours)).map((v) => v.label), ['Äldre', 'Utskickad', D.t('planmerge.version', { name: 'Kopian' })], 'the plan before the merge is kept');
      assert.equal((await recipes.steps(ours)).length, 0, 'in the history, not in the recipe');
      await recipes.undo(ours);
      const back = await pm.stateOfDataset(ours);
      assert.deepEqual(back.areas, JSON.parse(before).areas, 'undone in one step'); assert.equal(back.facts.status, 'samråd');
      await recipes.redo(ours);
      assert.deepEqual((await pm.stateOfDataset(ours)).areas, after.areas, 'and done again');
      assert.equal(JSON.stringify(await pm.stateOfDataset(theirs)), copy, 'the copy is untouched');
      // The copy as it was merged is kept, and is the common version of the next merge, however near another one lies.
      const versions = await datasets.listVersions(theirs);
      assert.deepEqual(versions.map((v) => v.label), [D.t('planmerge.version.copy', { name: 'Min' })]);
      let next = await pm.bases(ours, theirs, list);
      assert.equal(next[0].id, `v:${theirs}:${versions[0].n}`);
      let again = pm.merge(next[0].state, await pm.stateOfDataset(ours), await pm.stateOfDataset(theirs));
      assert.deepEqual([again.conflicts.length, again.taken.length], [0, 0], 'nothing new to take');
      await (await datasets.ensureOpen(theirs)).engine.run("update data set formulering = 'Nockhöjd 16 meter', varde = '16' where objektid = 'h'"); await datasets.save(theirs);
      again = pm.merge(next[0].state, await pm.stateOfDataset(ours), await pm.stateOfDataset(theirs));
      assert.deepEqual([again.conflicts.length, again.taken.length], [0, 1], 'only what the copy changed since');
      assert.equal((await pm.bases(theirs, ours, list))[0].id, next[0].id, 'the same from the copy\'s side');
      await recipes.undo(ours);
      next = await pm.bases(ours, theirs, list);
      assert.equal(next[0].label, 'Utskickad', 'a merge undone is no common version');
    } finally { if (view) { view.destroy(); view.el.remove(); } for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 60000);

  test('plan merge: the commands tell what is taken and what is open, write nothing before every conflict has its side, and the merge is one step to undo (P-2808)', async (assert) => {
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const commands = D.require('data/commands'); const ids = [];
    const make = async (name, rows, facts = {}) => {
      const d = await datasets.create({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) }); ids.push(d.id);
      const handle = await datasets.ensureOpen(d.id); handle.meta.plan = Object.assign({ slag: 'detaljplan', beteckning: 'DP 77', namn: 'Provkvarteret', kommunkod: '1880' }, facts);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(handle.meta.plan)]); await datasets.save(d.id); return d.id;
    };
    const run = (name, more) => commands.run(name, Object.assign({ dataset: ids[0], copy: ids[1], base: null, choices: null, others: null }, more), { approve: async () => true });
    try {
      const ours = await make('Mergeprov min', BASE); await datasets.snapshot(ours, 'Utskickad');
      await (await datasets.ensureOpen(ours)).engine.run("update data set formulering = 'Nockhöjd 10 meter', varde = '10' where objektid = 'h'"); await datasets.save(ours);
      await make('Mergeprov kopian', edit(BASE, { h: { formulering: 'Nockhöjd 14 meter', varde: '14' }, e: null })); await make('Mergeprov annan', BASE, { beteckning: 'DP 78', namn: 'Annat' });
      const before = JSON.stringify((await pm.stateOfDataset(ours)).areas);
      const tried = await run('check_plan_merge'); assert.ok(tried.ok, JSON.stringify(tried));
      assert.deepEqual([tried.result.bases[0].label, tried.result.taken.length, tried.result.open, tried.result.conflicts[0].key, tried.result.conflicts[0].theirs], ['Utskickad', 1, 1, 'area:h:provision', 'h1 Nockhöjd 14 meter']);
      const open = await run('merge_plans'); assert.ok(open.ok && open.result.done === false && open.result.open === 1, JSON.stringify(open));
      assert.equal(JSON.stringify((await pm.stateOfDataset(ours)).areas), before, 'nothing written');
      for (const [more, named] of [[{ choices: '{"area:x:provision":"ours"}' }, 'area:x:provision'], [{ copy: ids[2] }, 'Mergeprov annan'], [{ base: 'v:x:1' }, 'v:x:1']]) {
        const bad = await run('merge_plans', more); assert.ok(!bad.ok && bad.error.includes(named), named + ': ' + JSON.stringify(bad));
      }
      const steps = (await commands.explain('merge_plans', { dataset: ours, copy: ids[1], choices: { 'area:h:provision': 'theirs' } })).steps;
      assert.ok(steps.length === 2 && steps[1].title.endsWith(D.t('planmerge.choice.theirs')) && !steps[1].error, 'told to the one who approves: ' + JSON.stringify(steps));
      const done = await run('merge_plans', { choices: '{"area:h:provision":"theirs"}' }); assert.ok(done.ok && done.result.done && done.result.rows > 0, JSON.stringify(done));
      assert.deepEqual((await pm.stateOfDataset(ours)).areas.map((r) => r.formulering), ['Kvarteret', 'Bostäder', 'Skola', 'Nockhöjd 14 meter']);
      await recipes.undo(ours); assert.equal(JSON.stringify((await pm.stateOfDataset(ours)).areas), before, 'one step to undo');
      const all = await run('merge_plans', { others: 'ours' }); assert.ok(all.ok && all.result.done && all.result.conflicts[0].choice === 'ours', JSON.stringify(all));
      const again = await run('merge_plans'); assert.ok(again.ok && again.result.done === false && !again.result.open && !again.result.taken.length, 'nothing left to take: ' + JSON.stringify(again));
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'ok';
  });

  test('plan merge: pressed far down in the inspector, the merge comes into view', async (assert) => {
    await D.ensure(['plan', 'bearbeta']); const datasets = D.require('data/datasets'); const person = D.require('tests/person'); const p = await person.start(); const ids = [];
    try {
      for (const [name, status] of [['Synprov min', 'samråd'], ['Synprov kopian', 'granskning']]) {
        const d = await datasets.create({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(BASE.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) }); ids.push(d.id); const handle = await datasets.ensureOpen(d.id);
        handle.meta.plan = { slag: 'detaljplan', beteckning: 'DP 79', namn: 'Synprov', kommunkod: '1880', status }; await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(handle.meta.plan)]); await datasets.save(d.id);
      }
      await person.waitFor(() => ids.every((id) => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id)), 10000, 'both in the store'); p.shell.store.set({ selectedId: ids[0] }); p.shell.activate('bearbeta'); const button = /** @type {any} */ (await person.waitFor(() => document.querySelector(`.dm-right [data-plan-stage-merge="${ids[1]}"]`), 30000, 'Slå ihop')); p.shell.showInspector(); await person.waitFor(() => button.getClientRects().length, 5000, 'the inspector');
      button.scrollIntoView({ block: 'start' }); (button.querySelector('button') || button).click(); const part = /** @type {any} */ (await person.waitFor(() => document.querySelector('.dm-right [data-plan-merge]'), 20000, 'the merge')).closest('dm-collapsible');
      await new Promise((r) => setTimeout(r, 300)); const at = part.getBoundingClientRect(); const box = part.closest('.dm-right').getBoundingClientRect(); assert.ok(at.top >= box.top - 2 && at.top < box.bottom, `its heading at ${at.top} in ${box.top} to ${box.bottom}`);
    } finally { await p.leave(); for (const id of ids) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
