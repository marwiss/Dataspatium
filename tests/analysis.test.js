// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The structure as it is analysed, the resources and the objectives (P-764 and P-765, core 1.63.0): the write tools' checks and
 * words (ai/write-analysis), held against the core's catalogue, and the core's refusals in the app's language.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => D.ensure(['ai'], () => D.require('ai/write-tools'));
  /** The tools on a change set of their own, with every step's words read. */
  function steps(assert) {
    const w = D.require('ai/write-tools'); const cs = w.create('analysis');
    const call = (name, args) => w.call(cs, name, args);
    return { w, cs,
      add(name, args) { const out = call(name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|\{\w+\}|undefined|\[object/.test(out.description), out.description); return out.ref || out.description; },
      refused(name, args, part) { const out = call(name, args); assert.ok(out.error && out.error.includes(part), `${name} ${JSON.stringify(args)} should be refused with "${part}", got ${JSON.stringify(out)}`); } };
  }

  test('analysis: a frame with its supports, members, load cases, a combination and loads becomes steps, and what cannot be is refused', async (assert) => {
    await ai(); const x = steps(assert); const { add, refused, cs } = x;
    const model = add('create_structural_model', { name: 'Stomme', description: null, predefined_type: null, building: null });
    const foot = add('create_structural_connection', { model, name: 'A', at: [0, 0, 0], support: { x: true, y: true, z: true, rx: true, ry: true, rz: true }, members: null });
    const spring = add('create_structural_connection', { model, name: 'B', at: [6, 0, 0], support: { x: true, y: null, z: 25000, ry: false } });
    assert.deepEqual(cs.ops[2].support, { x: true, z: 25000, ry: false }, 'what is not given is left out');
    const beam = add('create_structural_member', { model, name: 'Balk', start: [0, 0, 3], end: [6, 0, 3], start_release: ['ry', 'rz', 'ry'], end_release: [], thickness: null, outline: null });
    assert.deepEqual([cs.ops[3].start_release, 'end_release' in cs.ops[3]], [['ry', 'rz'], false]);
    const slab = add('create_structural_member', { model, name: 'Bjälklag', outline: [[0, 0, 3], [6, 0, 3], [6, 4, 3], [0, 4, 3], [0, 0, 3]], thickness: 0.2, predefined_type: 'bending_element' });
    assert.deepEqual([cs.ops[4].outline.length, cs.ops[4].predefined_type], [4, 'BENDING_ELEMENT'], 'a repeated first corner is left out');
    const own = add('create_load_group', { model, name: 'Egentyngd', action_type: 'PERMANENT_G', action_source: 'DEAD_LOAD_G', self_weight: [0, 0, -1] });
    const snow = add('create_load_group', { model, name: 'Snö', type: 'LOAD_CASE', action_type: 'VARIABLE_Q', action_source: 'SNOW_S' });
    const sum = add('create_load_group', { model, name: 'Brott 1', type: 'LOAD_COMBINATION', purpose: 'ULS', groups: [{ id: own, factor: 1.2 }, { id: snow, factor: 1.5 }] });
    add('create_structural_load', { on: beam, group: snow, force: [0, 0, -4.5], projected: true });
    const point = add('create_structural_load', { on: beam, group: snow, name: 'Aggregat', force: [0, 0, -12], distance: 2 });
    add('create_structural_load', { on: slab, group: snow, force: [0, 0, -1.5] });
    add('edit_structural_item', { id: spring, at: [6.5, 0, 0], support: { x: true, y: true, z: true, rx: false, ry: false, rz: false } });
    add('edit_structural_item', { id: beam, start_release: [], description: '' });
    assert.deepEqual([cs.ops[cs.ops.length - 1].start_release, cs.ops[cs.ops.length - 1].description], [[], ''], 'an empty list joins it rigidly, and an empty text takes the text off');
    add('edit_structural_item', { id: point, force: [0, 0, -10], group: own });
    const n = cs.ops.length;
    refused('create_structural_member', { name: 'x', start: [0, 0, 0], end: null }, 'give start and end');
    refused('create_structural_member', { start: [0, 0, 0], end: [0, 0, 0] }, 'no length');
    refused('create_structural_member', { start: [0, 0, 0], end: [0, 0, 3], thickness: 0.2 }, 'surface member');
    refused('create_structural_member', { start: [0, 0, 0], end: [0, 0, 3], start_release: ['x', 'y', 'z', 'rx', 'ry', 'rz'] }, 'frees every movement');
    refused('create_structural_member', { start: [0, 0, 0], end: [0, 0, 3], predefined_type: 'SHELL' }, 'predefined_type must be');
    refused('create_structural_member', { start: [0, 0, 0], end: [0, 0, 3], element: model }, 'is made by create_structural_model');
    refused('create_structural_connection', { at: [0, 0] }, 'at is [x, y, z]');
    refused('create_structural_connection', { at: [0, 0, 0], support: { x: -5 } }, 'stiffness above zero');
    refused('create_load_group', { name: 'K', type: 'LOAD_COMBINATION' }, 'needs groups');
    refused('create_load_group', { name: 'K', type: 'LOAD_COMBINATION', groups: [{ id: sum, factor: 1 }] }, 'is a LOAD_COMBINATION');
    refused('create_load_group', { name: 'K', groups: [{ id: snow, factor: 1.5 }] }, 'factor is for a LOAD_COMBINATION');
    refused('create_load_group', { name: 'K', type: 'LOAD_GROUP', self_weight: [0, 0, -1] }, 'self_weight is for a LOAD_CASE');
    refused('create_structural_load', { on: beam, group: sum, force: [0, 0, -1] }, 'not in a combination');
    refused('create_structural_load', { on: beam, group: snow, force: [0, 0, 0] }, 'the load is zero');
    refused('create_structural_load', { on: beam, group: snow, force: [0, 0, -1], distance: 7 }, 'the member\'s length');
    refused('create_structural_load', { on: foot, group: snow, force: [0, 0, -1], distance: 1 }, 'on a line member');
    refused('create_structural_load', { on: slab, group: snow, force: [0, 0, -1], moment: [1, 0, 0] }, 'no moment');
    refused('create_structural_load', { on: beam, group: snow, force: [0, 0, -1], projected: true, coordinates: 'local' }, 'projected length');
    refused('create_structural_load', { on: snow, group: snow, force: [0, 0, -1] }, 'not a node or a member');
    refused('edit_structural_item', { id: beam, thickness: 0.2 }, 'is not for');
    refused('edit_structural_item', { id: beam }, 'nothing to change');
    assert.equal(cs.ops.length, n, 'nothing refused is left behind');
  });

  test('analysis: a resource has its hours, tasks and costs, and an objective its metrics and objects', async (assert) => {
    await ai(); const { add, refused, cs, w } = steps(assert);
    const task = add('create_task', { name: 'Väggar' });
    const crew = add('create_resource', { name: 'Stomlag', kind: 'crew', tasks: [task] });
    const work = add('create_resource', { name: 'Snickare', kind: 'labor', predefined_type: 'carpentry', parent: crew, tasks: [task, 'Tak'], work: 240, usage: 3, quantity: { value: 1, unit: 'h' }, costs: [{ amount: 520, category: 'Arbete', unit_basis: { value: 1, unit: 'h' } }] });
    assert.deepEqual(cs.ops[2].costs, [{ amount: 520, category: 'Arbete', unit_basis: { value: 1, unit: 'h' } }]);
    assert.ok(w.describe({ tool: 'create_resource', name: 'Kran', kind: 'equipment', costs: [{ amount: 550, category: null }] }).includes(D.require('ui/i18n').t('ai.change.resource.cost', { price: '550' })), 'a price alone says what it is');
    add('edit_resource', { resource: work, work: 0, costs: [], description: '' });
    assert.deepEqual([cs.ops[3].work, cs.ops[3].costs, cs.ops[3].description], [0, [], '']);
    add('assign_resource', { resource: 'Kran', tasks: [task], remove: true });
    const calendar = add('create_work_calendar', { name: 'Vardagar', work_times: [{ weekdays: [1, 2, 3, 4, 5] }] });
    add('assign_work_calendar', { calendar, ids: [work] });
    const goal = add('create_objective', { name: 'Tysta rum', source: 'Byggherrens program', grade: 'HARD', qualifier: 'REQUIREMENT', aggregator: 'LOGICALAND', ids: null,
      metrics: [{ name: 'Brandklass', benchmark: 'EQUALTO', value: 'EI 60', property: { set: 'Pset_WallCommon', name: 'FireRating' } }, { name: 'Area', benchmark: 'GREATERTHANOREQUALTO', value: 12, unit: 'm2' }, { name: 'Belagd', benchmark: 'INCLUDES', value: true }] });
    add('edit_objective', { objective: goal, grade: 'SOFT', source: '', metrics: [] });
    // What it is for, who sets it and the document it comes from (core 1.135.0): told before it is approved, and taken off by an empty one.
    const made = [cs.ops.length]; const doc = { identification: 'Handbok 7', name: null, edition: '2026', location: 'https://example.org/handbok-7', status: 'FINAL' };
    add('create_objective', { name: 'Leverans', intent: 'Mängder till kalkylen', creating_actor: 'Beställaren AB', standard: doc }); add('edit_objective', { objective: 'Leverans', intent: '', creating_actor: '', standard: {} }); add('create_objective', { name: 'Utan', standard: {} });
    const [with_, off, without] = cs.ops.slice(made[0]); assert.deepEqual(with_.standard, { identification: 'Handbok 7', edition: '2026', status: 'FINAL', location: 'https://example.org/handbok-7' });
    assert.deepEqual([with_.intent, with_.creating_actor, off.intent, off.creating_actor, off.standard, without.standard], ['Mängder till kalkylen', 'Beställaren AB', '', '', {}, undefined]);
    const told = w.describe(with_); for (const x of ['Mängder till kalkylen', 'Beställaren AB', 'Handbok 7, 2026', 'https://example.org/handbok-7']) assert.ok(told.includes(x), told);
    assert.ok(w.describe(off).includes(D.require('ui/i18n').t('ai.change.objective.standard.none')), w.describe(off));
    refused('create_objective', { name: 'x', standard: { edition: '2' } }, 'an identification or a name'); refused('create_objective', { name: 'x', standard: { name: 'y', location: 'handbok 7' } }, 'address');
    add('assign_objective', { objective: goal, ids: [task] });
    add('remove_objective', { objective: 'Gammalt krav', confirm: true });
    assert.equal(w.summary(cs).deletes, 1, 'the person confirms what is removed');
    refused('create_resource', { name: 'x', kind: 'person' }, 'kind must be');
    refused('create_resource', { name: 'x', kind: 'labor', parent: task }, 'names a resource');
    refused('create_resource', { name: 'x', kind: 'labor', usage: 0 }, 'above zero');
    refused('create_resource', { name: 'x', kind: 'product', quantity: { value: 1.5, unit: 'pcs' } }, 'whole number');
    refused('create_resource', { name: 'x', kind: 'labor', costs: [{ unit_basis: { unit: 'h' } }] }, 'costs[0] needs an amount');
    refused('edit_resource', { resource: work }, 'nothing to change');
    refused('assign_resource', { resource: work, tasks: [] }, 'names the tasks');
    refused('create_objective', { name: 'x', metrics: [{ name: 'Area', benchmark: 'EQUALTO', value: 'stor', unit: 'm2' }] }, 'unit of a number');
    refused('create_objective', { name: 'x', metrics: [{ name: 'Area' }] }, 'benchmark is required');
    refused('assign_objective', { objective: goal, ids: [goal] }, 'an objective holds for');
    refused('remove_objective', { objective: goal, confirm: false }, 'confirm must be true');
  });

  test('analysis: the refs move with a change set put into another, and a proposal names what has a GlobalId by it', async (assert) => {
    await ai(); const w = D.require('ai/write-tools');
    assert.deepEqual(w.rebase({ on: 'new-2', group: 'new-3', force: [0, 0, -1] }, 4), { on: 'new-6', group: 'new-7', force: [0, 0, -1] });
    assert.deepEqual(w.rebase({ name: 'K', model: 'new-1', groups: [{ id: 'new-2', factor: 1.2 }, { id: 'Snö' }] }, 1), { name: 'K', model: 'new-2', groups: [{ id: 'new-3', factor: 1.2 }, { id: 'Snö' }] });
    assert.deepEqual(w.rebase({ resource: 'new-1', tasks: ['new-2', 'Tak'] }, 1), { resource: 'new-2', tasks: ['new-3', 'Tak'] });
    const guid = (id) => (id < 100 ? 'guid' + id : null);
    assert.deepEqual(w.withGuids([{ tool: 'create_structural_load', on: 5, group: 6 }, { tool: 'create_load_group', name: 'K', model: 7, groups: [{ id: 8, factor: 1 }, { id: 'Snö' }] },
      { tool: 'assign_resource', resource: 9, tasks: [10, 'Tak'] }, { tool: 'assign_objective', objective: 200, ids: [11] }], guid),
    [{ tool: 'create_structural_load', on: 'guid5', group: 'guid6' }, { tool: 'create_load_group', name: 'K', model: 'guid7', groups: [{ id: 'guid8', factor: 1 }, { id: 'Snö' }] },
      { tool: 'assign_resource', resource: 'guid9', tasks: ['guid10', 'Tak'] }, { tool: 'assign_objective', objective: 200, ids: ['guid11'] }], 'an objective has no GlobalId and keeps its id');
  });

  test('analysis: the value lists are the catalogue\'s, and each value has its words', async (assert) => {
    await ai(); const a = D.require('ai/write-analysis'); const { has } = D.require('ui/i18n');
    const json = JSON.parse(await D.assets.loadText('python/ifc-model-ops/model-ops.json'));
    const field = (tool, ...path) => path.reduce((v, k) => v[k], json.operations.find((x) => x.name === tool).operation.properties);
    const values = (v) => v.enum.filter((x) => x !== null).sort();
    const metric = ['metrics', 'items', 'properties'];
    for (const [mine, theirs, words] of [
      [a.MODELS, field('create_structural_model', 'predefined_type'), 'analysis.model.'], [a.LINES.concat(a.SURFACES), field('create_structural_member', 'predefined_type'), 'analysis.member.'],
      [a.DOFS, field('create_structural_member', 'start_release', 'items'), null], [a.GROUPS, field('create_load_group', 'type'), 'create_load_group.'], [a.ACTIONS, field('create_load_group', 'action_type'), 'analysis.action.'],
      [a.SOURCES, field('create_load_group', 'action_source'), 'analysis.source.'], [a.RESOURCES, field('create_resource', 'kind'), 'resource.kind.'], [a.GRADES, field('create_objective', 'grade'), null],
      [a.QUALIFIERS, field('create_objective', 'qualifier'), null], [a.AGGREGATORS, field('create_objective', 'aggregator'), null], [a.BENCHMARKS, field('create_objective', ...metric, 'benchmark'), null]]) {
      assert.deepEqual(mine.slice().sort(), values(theirs));
      if (words) for (const v of mine) assert.ok(has('ai.change.' + words + v), words + v);
    }
    for (const v of a.BENCHMARKS) assert.ok(a.SIGNS[v] || has('ai.change.objective.benchmark.' + v), v);
  });

  test('analysis: the core\'s refusals and remarks are said in the app\'s words, IFC2X3\'s with their reason', async (assert) => {
    await ai(); const words = D.require('ai/core-words'); const { t, formatNumber } = D.require('ui/i18n');
    const n = (v) => formatNumber(v, { maximumFractionDigits: 4 });
    for (const [text, key, values] of [
      ['IFC2X3 has no factor of a load case in a combination (IfcRelAssignsToGroupByFactor came with IFC4): give the case a coefficient, or upgrade the model', 'factor.old', {}],
      ['IFC2X3 has no self weight of a load case (IfcStructuralLoadCase came with IFC4): give the weight as loads, or upgrade the model', 'weight.old', {}],
      ['a load that changes along a member is written in IFC4 and later alone; upgrade the model, or split the load', 'endforce.old', {}],
      ['the file has 2 structural analysis models: name one in model', 'which', { n: '2' }],
      ['the file has no structural analysis model: make one with create_structural_model', 'none', {}],
      ["the model has a node there already, 'A' (2Pz5Yd8vR3tQw0Ks6Lm1Xa): change it with edit_structural_item", 'node.twin', { name: 'A' }],
      ["the node is not on the member 'Balk': it is 0.25 m from it", 'node.off', { member: 'Balk', value: n(0.25) }],
      ["the node 'A' joins 'Balk', 'Pelare': delete the members too, or leave it", 'node.held', { name: 'A', list: "'Balk', 'Pelare'" }],
      ['the corners do not lie in one plane: one is 0.12 m off', 'plane', { value: n(0.12) }],
      ["distance is 0 to the member's length, 6.000 m, not 7", 'distance', { length: n(6) }],
      ["a load is put in a load case or a load group, not in the combination 'Brott 1'", 'incombination', { name: 'Brott 1' }],
      ['IFC2X3 has no work of a resource (IfcResourceTime came with IFC4): leave it out, or upgrade the model', 'resource.time.old', {}],
      ['IFC2X3 has no costs of a resource (BaseCosts came with IFC4): leave costs out, or upgrade the model', 'resource.cost.old', {}],
      ['IFC2X3 nests a resource only in one of its own kind (IfcRelNests), not a IfcLaborResource in a IfcCrewResource: leave parent out, or upgrade the model', 'resource.nest.old', {}],
      ["IFC2X3's IfcObjective holds one metric; make an objective of each, or upgrade the model", 'objective.one.old', {}],
      ['metrics[0]: IFC2X3 requires a value, a text or a number with a unit of measure', 'objective.value.old', {}],
      ["the model has an objective named 'Tysta rum' already: change it with edit_objective, or give it objects with assign_objective", 'objective.twin', { name: 'Tysta rum' }],
    ]) assert.equal(words.wordsOf(text), t('core.err.analysis.' + key, values), key);
    for (const [text, key, values] of [
      ['IFC2X3 requires a structural analysis model to have items: add its members', 'items.old', {}],
      ["the objective 'Tysta rum' holds for no object any more and is kept on the project", 'objective.loose', { name: 'Tysta rum' }],
    ]) assert.equal(words.noteOf(text), t('core.note.analysis.' + key, values), key);
  });
})();
