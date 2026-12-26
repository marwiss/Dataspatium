// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the names in Ändringar (ai/step-names, data/element-names, ui/bearbeta/change-steps' namer): every place in the catalogue that
 * takes an id says the thing's name instead of the id, a step that takes what an earlier one makes says what that is, and the names
 * are read from a model's rows and its other records.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['ai', 'bearbeta'], () => ({ tools: D.require('ai/write-tools'), names: D.require('ai/step-names'), steps: D.require('ui/bearbeta/change-steps'), ops: D.require('ai/model-ops') }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > 8000) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const ID = 424242;
  /** A value a schema allows, with ID wherever an id goes. @param {any} s @returns {any} */
  function sample(s) {
    const all = [s].concat(s.anyOf || []); const types = all.flatMap((x) => x.type || []);
    if (types.includes('integer') && types.includes('string')) return ID;
    const one = all.find((x) => x.enum); if (one) return one.enum.find((x) => x !== null);
    const object = all.find((x) => x.properties); if (object) return Object.fromEntries(Object.entries(object.properties).map(([k, v]) => [k, sample(v)]));
    const list = all.find((x) => x.items); if (list) return [sample(list.items), sample(list.items), sample(list.items)];
    if (types.includes('object')) return { Name: 'x', RelatedObjects: [{ ref: ID }] };
    if (types.includes('array')) return [1, 2, 3];
    return types.includes('number') || types.includes('integer') ? 1.5 : types.includes('boolean') ? false : 'x';
  }

  test('step names: a footing whose name begins with what it is has the word once, in each language (P-3130)', async (assert) => {
    const i18n = D.require('ui/i18n'); const { tools } = await load(); const language = i18n.language();
    try {
      for (const [code, word] of [['sv', 'Grundsula'], ['en', 'Strip footing'], ['de', 'Streifenfundament']]) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code); assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const op = (/** @type {string} */ name) => ({ tool: 'create_footings', refs: ['new-1', 'new-2'], ids: [1, 2], name, width: 0.6, depth: 0.3, below: 0.2, type: null });
        const said = (/** @type {string} */ name) => tools.describeParts(op(name), null, (/** @type {any} */ id) => ({ text: 'V' + id })).map((/** @type {any} */ p) => (typeof p === 'string' ? p : p.text)).join('');
        for (const name of [word, word + ' 1', word.toLowerCase()]) for (const text of [said(name), tools.describe(op(name))]) assert.equal(text.toLowerCase().split(word.toLowerCase()).length, 2, code + ' once: ' + text);
        assert.ok(said(word + ' 1').startsWith(word + ' 1 '), said(word + ' 1')); assert.ok(said('S1').startsWith(word + ' S1 '), 'a name of its own keeps the word: ' + said('S1'));
      }
    } finally { i18n.setLanguage(language, { persist: false }); }
  });
  test('step names: every operation of the catalogue that takes an id says the thing by its name, with the id in the tip', async (assert) => {
    const { tools, names, ops } = await load();
    const places = names.places(); const takes = Array.from(new Set(places.map((p) => p[0])));
    assert.ok(takes.length >= 120 && places.some((p) => p.join(' ') === 'delete_elements ids[]') && places.some((p) => p.join(' ') === 'create_element shape.alignment.id'), takes.length + ' operations');
    // Those that say how many, or only the end of the word that the sample's value has no text for.
    const counted = ['align_walls', 'create_drawing', 'adopt_guids', 'clip_elements', 'create_context', 'flip_fill', 'create_fitting', 'compute_space_boundaries'];
    const wrong = [];
    for (const tool of takes) {
      const op = Object.assign(sample(ops.TOOLS.find((x) => x.name === tool).parameters), { tool, ref: 'new-7' });
      const parts = tools.describeParts(op, null, (id) => ({ text: '<thing>', tip: '#' + id }));
      const text = parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
      if (/424|new-7|[\uE000-\uF8FF]/.test(text) || (!counted.includes(tool) && !parts.some((p) => p.tip === '#' + ID))) wrong.push(tool + ': ' + text);
    }
    assert.deepEqual(wrong, []);
    const joined = tools.describeParts({ tool: 'join_walls', ids: [1, 2], join: 'butt' }, null, (id) => ({ text: 'V' + id }));
    assert.deepEqual(joined.filter((p) => typeof p !== 'string').map((p) => p.text), ['V1', 'V2']);
    const two = ['V1', 'V2'].map((name) => ({ text: name + ' (vägg)', name, word: 'vägg' })); const words = (text) => names.parts(text, two).map((p) => (typeof p === 'string' ? p : p.text)).join('');
    assert.deepEqual([words('Foga väggarna \uE000, \uE001'), words('Flytta \uE000, \uE001')], ['Foga väggarna V1, V2', 'Flytta V1 (vägg), V2 (vägg)'], 'the word before a list says the class of all in it');
    assert.deepEqual(names.keysOf({ tool: 'create_elements', operation: 'create_opening', common: { type: 'new-2' }, items: [{ wall_id: 7 }, { wall_id: 'new-1', width: 3 }] }), ['new-2', 7, 'new-1'], 'the items of a step of many');
    return 'ok';
  });

  test('step names: a door that slides in its wall says how far along the wall, and any other move is said by x, y and z (P-1489)', async (assert) => {
    const { steps } = await load(); const t = D.t; const { alongOf } = D.require('data/plan-moves');
    // A wall turned 30 degrees, with a door (id 5) in its opening (id 6).
    const a = Math.PI / 6; const plan = [{ fills: [{ id: 5, guid: '0Dorr00000000000000001', angle: a, void: 6, wall: 4 }] }];
    const move = (x, more) => Object.assign({ tool: 'transform_elements', ids: [5], dx: x * Math.cos(a), dy: x * Math.sin(a), dz: 0 }, more);
    const said = (op) => { const d = alongOf(plan, op); return d === null ? null : Math.round(d * 1000) / 1000; };
    assert.deepEqual([move(-0.8), move(0.8, { ids: [6] }), move(0.8, { ids: ['0Dorr00000000000000001'] })].map(said), [0.8, 0.8, 0.8]);
    assert.deepEqual([move(0.8, { dy: 0 }), move(0.8, { dz: 0.1 }), move(0.8, { ids: [5, 9] }), move(0.8, { ids: [4] }), { tool: 'delete_elements', ids: [5] }].map(said), [null, null, null, null, null], 'across, up, several, the wall itself');
    assert.equal(alongOf(null, move(0.8)), null, 'no plan read');
    const read = async () => new Map([[5, { id: 5, guid: '', cls: 'IfcDoor', name: 'D1', type: '', storey: '' }]]);
    const namer = steps.namer({ datasetId: 'x', read, along: (op) => alongOf(plan, op) }); const ops = [move(-0.8), move(0.8, { dz: 0.1 })]; await namer.ready(ops);
    const door = steps.wordsOf({ name: 'D1', cls: 'IfcDoor' });
    assert.equal(namer.text(ops[0], ops).replace(',', '.'), t('ai.change.transform_elements.along', { ids: door, d: '0.8' }));
    assert.ok(namer.text(ops[1], ops).includes('('), 'by x, y and z');
    return 'ok';
  });

  test('step names: a person reads the app\'s words where IFC has its own, with IFC\'s name in the tip, and the AI keeps IFC\'s (P-2297)', async (assert) => {
    const { tools } = await load(); const none = (/** @type {any} */ id) => ({ text: 'T' + id, tip: '#' + id });
    const said = (/** @type {any} */ op) => { const parts = tools.describeParts(op, null, none); return { text: parts.map((p) => (typeof p === 'string' ? p : p.text)).join(''), tips: parts.filter((p) => typeof p !== 'string').map((p) => p.tip) }; };
    const make = (/** @type {string} */ cls, /** @type {string} */ kind) => ({ tool: 'create_element', ref: 'new-1', ifc_class: cls, predefined_type: kind, object_type: null, type: null, name: '', storey: 'Plan 1', at: [0, 0], z: null, rotation: null, shape: { box: { width: 1, depth: 1, height: 1 } }, stair: null, part_of: null, host: null });
    const post = make('IfcMember', 'POST'); const got = said(post); const word = D.t('model.typemaker.predefined.POST').replace(' (POST)', '');
    assert.ok(got.text.startsWith(word) && !/Ifc|POST/.test(got.text) && got.tips.includes('IfcMember POST'), JSON.stringify(got)); assert.ok(tools.describe(post).includes('IfcMember POST'), tools.describe(post));
    const mark = { tool: 'set_properties', ids: [7], pset: 'Pset_RoadMarkingCommon', properties: { DiagramNumber: 'M2' } }; const line = said(mark);
    assert.ok(line.text.toLowerCase().includes(D.t('ifcvalue.DiagramNumber').toLowerCase() + ': m2') && !/Pset_|DiagramNumber/.test(line.text) && line.tips.includes('Pset_RoadMarkingCommon.DiagramNumber'), JSON.stringify(line));
    assert.ok(tools.describe(mark).includes('Pset_RoadMarkingCommon') && tools.describe(mark).includes('DiagramNumber'), tools.describe(mark));
    const own = said(Object.assign({}, mark, { pset: 'Eget', properties: { Kod: 'A' } })); assert.ok(own.text.includes('Eget') && own.text.includes('Kod'), 'a person\'s own set and property by their own names: ' + own.text);
    return got.text;
  });

  test('step names: a proposed hole named after its kind is not said twice', async (assert) => {
    await load(); const tools = D.require('ai/write-tools'); const i18n = D.require('ui/i18n'); const before = i18n.language(); await i18n.loadLanguage('de'); await i18n.loadLanguage('en');
    const said = (/** @type {string} */ name) => tools.describeParts({ tool: 'create_element', ref: 'new-1', ifc_class: 'IfcVirtualElement', predefined_type: 'PROVISIONFORVOID', name, storey: 'Plan 1' }, null, (/** @type {any} */ id) => ({ text: String(id) })).map((/** @type {any} */ p) => (typeof p === 'string' ? p : p.text)).join('');
    try {
      for (const [l, name, whole] of [['sv', 'Hål 250 × 250 för V1', 'Hål 250 × 250 för V1 (hålförslag)'], ['de', 'Durchbruch 250 × 250 für V1', 'Durchbruch 250 × 250 für V1 (vorgeschlagener Durchbruch)'], ['en', 'Hole 250 × 250 for V1', 'Hole 250 × 250 for V1 (proposed hole)']]) {
        i18n.setLanguage(l, { persist: false }); assert.ok(said(name).includes(whole), said(name)); assert.ok(said('X1').toLowerCase().includes((i18n.t('thing.kind.PROVISIONFORVOID') + ' X1').toLowerCase()), 'another name after the word: ' + said('X1'));
      }
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('step names: whole sets, kinds of values, how things meet and the attributes of a record stand in the app\'s words too (P-2326)', async (assert) => {
    const { tools } = await load(); const { t, formatNumber } = D.require('ui/i18n'); const words = D.require('ui/thing-words'); const none = (/** @type {any} */ id) => ({ text: 'T' + id, tip: '#' + id });
    const said = (/** @type {any} */ op) => { const parts = tools.describeParts(op, null, none); return { text: parts.map((p) => (typeof p === 'string' ? p : p.text)).join(''), tips: parts.filter((p) => typeof p !== 'string').map((p) => p.tip) }; };
    const off = { tool: 'remove_psets', ids: [7], psets: ['Pset_WallCommon', 'Qto_WallBaseQuantities', 'Eget', 'Pset_Risk'], confirm: true }; const sets = said(off);
    const [common, base] = ['ai.change.pset.common', 'ai.change.qto.base'].map((k) => t(k, { cls: words.classWord('IfcWall') }));
    assert.ok(sets.text.toLowerCase().includes(`${common}, ${base}, eget, pset_risk`) && sets.tips.includes('Pset_WallCommon') && sets.tips.includes('Qto_WallBaseQuantities'), JSON.stringify(sets)); assert.ok(tools.describe(off).includes('Pset_WallCommon, Qto_WallBaseQuantities, Eget'), 'the AI and the log as before');
    const meet = { tool: 'relate_interference', element: 7, other: 8, interference_type: 'ProvisionForVoid', implied_order: false }; assert.ok(said(meet).text.includes(`(${t('ai.change.interference.ProvisionForVoid')})`) && tools.describe(meet).includes('(ProvisionForVoid)'), said(meet).text);
    assert.ok(said(Object.assign({}, meet, { interference_type: 'Eget slag' })).text.includes('(Eget slag)'), 'a word of the person\'s own');
    const set = { tool: 'define_pset_template', name: 'Min_Vagg', applicable_entity: ['IfcWall'], properties: [{ name: 'Avstand', measure: 'IfcLengthMeasure', values: null }, { name: 'Klass', measure: null, values: ['A', 'B'] }, { name: 'Vinkel', measure: 'IfcPlaneAngleMeasure', values: null }] }; const kinds = said(set);
    assert.ok(!/Ifc/.test(kinds.text) && kinds.text.includes(`Avstand (${words.measureWord('IfcLengthMeasure')})`) && kinds.text.includes(': A/B') && kinds.tips.includes('IfcLengthMeasure') && kinds.tips.includes('IfcPlaneAngleMeasure'), JSON.stringify(kinds)); assert.ok(tools.describe(set).includes('Avstand (IfcLengthMeasure)'));
    const change = { tool: 'set_entity_attributes', id: 7, attributes: { Precision: { type: 'IfcReal', value: 2.5 }, IsMilestone: true, Description: null, PredefinedType: { enum: 'POST' }, UAxes: [{ ref: 12 }, { ref: 13 }], XDim: 1.25, Purpose: "bär 'taket'" } }; const line = said(change); const name = words.attributeWord;
    for (const part of [`${name('Precision')}: ${formatNumber(2.5)}`, `${name('IsMilestone')}: ${t('common.yes').toLowerCase()}`, `${name('Description')}: –`, `${name('PredefinedType')}: ${words.kindWord('POST')}`, `${name('UAxes')}: (T12, T13)`, `XDim: ${formatNumber(1.25)}`, `${name('Purpose')}: bär 'taket'`]) assert.ok(line.text.includes(part), part + ' in ' + line.text);
    assert.ok(!/\$|IFCREAL|\.T\.|\.POST\.|[\u0001\u0002]/.test(line.text) && line.tips.includes('IFCREAL(2.5)') && line.tips.includes('.POST.') && tools.describe(change).includes('Precision = IFCREAL(2.5)'), JSON.stringify(line));
    return line.text;
  });

  test('step names: a price is said in the currency an earlier step gives, else in the model\'s own, and without one alone', async (assert) => {
    const { steps } = await load(); const crane = { tool: 'create_resource', ref: 'new-1', name: 'Kran', kind: 'equipment', costs: [{ amount: 550, category: null, unit_basis: { value: 1, unit: 'h' } }] };
    const cost = (price) => D.t('ai.change.resource.cost', { price });
    for (const [own, price] of [['SEK', '550 SEK / h'], ['', '550 / h']]) { const namer = steps.namer({ datasetId: 'x', read: async () => new Map(), currency: async () => own }); await namer.ready([crane]); assert.ok(namer.text(crane, [crane]).includes(cost(price)), namer.text(crane, [crane])); }
    const euro = { tool: 'set_units', currency: 'EUR' }; const after = steps.namer({ datasetId: 'x', read: async () => new Map(), currency: async () => 'SEK' }); await after.ready([crane]);
    assert.ok(after.text(crane, [euro, crane]).includes(cost('550 EUR / h')) && after.text(crane, [crane, euro]).includes(cost('550 SEK / h')) && !crane.currency, 'the step itself is as it was');
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 1 }); const list = /IFCUNITASSIGNMENT\(\(/.exec(text); assert.ok(list, 'units in the fixture');
    const ds = await D.require('io/import').run(new File([text.replace('IFCUNITASSIGNMENT((', 'IFCUNITASSIGNMENT((#8003,').replace(/ENDSEC;\s*END-ISO/, "#8003=IFCMONETARYUNIT('NOK');\nENDSEC;\nEND-ISO")], 'pengar.ifc'), { format: 'model' }, null, 'Pengar');
    try { assert.equal(await D.require('data/element-names').currency(ds.id), 'NOK'); } finally { await D.require('data/datasets').remove(ds.id); }
  }, 60000);

  test('step names: a step names what an earlier one makes, and a model\'s elements, groups and relationships by name and class', async (assert) => {
    const { steps, tools } = await load();
    const t = D.t; const datasets = D.require('data/datasets');
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 1 }).replace(/ENDSEC;\s*END-ISO/, "#8001=IFCSYSTEM('0Namn0000000000000001a',$,'Stomme',$,$);\n#8002=IFCRELASSIGNSTOGROUP('0Namn0000000000000002a',$,$,$,(#8001),$,#8001);\n#8003=IFCOBJECTIVE('Tyst sovrum',$,.HARD.,$,$,$,$,$,$,.REQUIREMENT.,$);\nENDSEC;\nEND-ISO");
    assert.ok(text.includes('#8001'), 'the system in the file');
    const ds = await D.require('io/import').run(new File([text], 'namn.ifc'), { format: 'model' }, null, 'Namn');
    try {
      const wall = (await D.require('data/model').rowsOf(ds.id, "select id, guid, namn from data where typ like 'IfcWall%' limit 1"))[0];
      const ops = [{ tool: 'create_wall', ref: 'new-1', name: '', storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.5 }, { tool: 'create_wall', ref: 'new-2', name: 'Gaveln', storey: 'Plan 1', start: [4, 0], end: [4, 3], thickness: 0.2, height: 2.5 },
        { tool: 'join_walls', ids: ['new-1', 'new-2', wall.guid], join: 'butt' }, { tool: 'set_entity_attributes', id: 8002, attributes: { RelatedObjects: [{ ref: 8001 }] } }, { tool: 'delete_elements', ids: [8001, Number(wall.id), 999999] }];
      const namer = steps.namer({ datasetId: ds.id });
      const line = namer.line(ops[4], ops);
      assert.ok(line.textContent.includes('8001'), 'the ids until the names have come');
      await waitFor(() => line.textContent.includes('Stomme'), 'the names');
      assert.ok(line.textContent.includes('Stomme (' + t('ai.change.cls.IfcSystem') + ')') && line.textContent.includes(wall.namn) && line.textContent.includes('999999') && !line.textContent.includes('8001'), line.textContent);
      assert.ok(Array.from(line.querySelectorAll('[data-step-thing]'), (x) => x.getAttribute('data-tip')).some((tip) => tip.includes('#' + wall.id) && tip.includes(wall.guid)), 'the ids in the tip');
      await namer.ready(ops);
      const joined = namer.text(ops[2], ops);
      const made = (what, n) => t('ai.change.thing.step', { what, n });
      assert.ok(joined.includes(made(t('model.name.wall'), 1)) && joined.includes(made('Gaveln', 2)) && joined.includes(wall.namn) && !/new-|[0-9A-Za-z_$]{22}/.test(joined), joined);
      // The word before a name that begins with it is said once (P-1245), and stays before any other name.
      const word = t('model.name.wall'); const hole = (/** @type {string} */ id) => namer.text({ tool: 'create_opening', ref: 'new-9', wall_id: id, offset: 1, sill: 0, width: 1, height: 2, fill: null }, ops);
      assert.ok(hole('new-1').includes(made(word, 1)) && !hole('new-1').toLowerCase().includes(`${word} ${word}`.toLowerCase()), hole('new-1')); assert.ok(hole('new-2').toLowerCase().includes(`${word} gaveln`.toLowerCase()), hole('new-2'));
      const alignment = (/** @type {string} */ name) => tools.describe({ tool: 'create_alignment', ref: 'new-8', name }); const own = t('model.edit.alignment.name', { n: 1 });
      assert.ok(alignment(own).includes(t('ai.change.create_alignment.same', { ref: 'new-8', name: own })) && alignment('E4').includes(t('ai.change.create_alignment', { ref: 'new-8', name: 'E4' })), alignment(own));
      const changed = namer.text(ops[3], ops);
      assert.ok(changed.includes('IfcRel') && changed.includes('Stomme') && !/800[12]/.test(changed), changed);
      const goal = { tool: 'assign_objective', objective: 8003, ids: [Number(wall.id)], remove: false }; await namer.ready([goal]); assert.ok(namer.text(goal, [goal]).includes('Tyst sovrum') && !namer.text(goal, [goal]).includes('8003'), 'a requirement by its name (G480): ' + namer.text(goal, [goal]));
      assert.ok(!namer.text(ops[1], ops).includes('new-2') && tools.describe(ops[1]).includes('new-2'), 'the own ref only in what the AI is told');
      assert.equal(steps.wordsOf({ name: '', cls: 'IfcWallStandardCase', type: '', storey: 'Plan 1' }), t('ai.change.thing.on', { cls: t('meshifc.class.IfcWall').toLowerCase(), storey: 'Plan 1' }), 'no name: the class and the storey');
      assert.equal(steps.wordsOf({ name: '', cls: 'IfcDoor', type: 'YD1', storey: 'Plan 1' }), `YD1 (${t('meshifc.class.IfcDoor').toLowerCase()})`, 'else the type\'s name');
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);
})();
