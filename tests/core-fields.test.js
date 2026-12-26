// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The write tools' own check against the core's (core 1.57.0): the core refuses a field it does not know from its table
 * OPERATION_FIELDS, so the tools' fields, their objects' fields and the steps the app makes are held against that table, and what
 * takes something away always carries confirm. Then the fields and operations of catalogue 1.48.0, as ai/write-forms and
 * ai/write-repairs check them, and the operations of catalogue 1.49.0, as ai/write-planning does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => new Promise((resolve, reject) => D.ensure(['model-new'], resolve).catch(reject));
  const A = '2O2Fr$t4X7Zf8NOew3FLOH'; const B = '1kTvXnbbzCWw8lcMd1dR4o';
  /** Fields the core takes that no tool offers: the app's own values, or code's. And the two of a property's list form, which the tool offers. */
  const APART = { assign_actor: ['person'], create_element: ['part_names'], create_spaces: ['default_name'], set_responsible_party: ['contact_person'], set_approval: ['given_by_person', 'requested_by_person'], 'set_properties.properties': ['name', 'value'] };

  /** A row of OPERATION_FIELDS as {field: {most, fields}}. @param {string} text */
  function rowOf(text) {
    const out = {}; const stack = []; let here = out; let last = '';
    for (const word of text.match(/[()]|[^\s()]+/g) || []) {
      if (word === '(') { stack.push(here); here = here[last].fields; } else if (word === ')') here = stack.pop() || out;
      else { const [name, most] = word.split(':'); last = name; here[name] = { most: most ? Number(most) : null, fields: {} }; }
    }
    return out;
  }
  /** The core's table, read from its source. */
  async function tableOf() {
    const text = await D.assets.loadText(D.require('data/python-bridge').CORE.asset);
    const from = text.indexOf('\nOPERATION_FIELDS = {'); const block = text.slice(from, text.indexOf('\n}', from));
    return Object.fromEntries(Array.from(block.matchAll(/^ {4}"(\w+)": "(.*)",$/gm), (m) => [m[1], rowOf(m[2])]));
  }
  const propertiesOf = (schema) => (schema && schema.properties ? schema.properties : schema && schema.items ? propertiesOf(schema.items) : {});

  test('core fields: every tool takes the fields the core knows, in its objects too, but for those named here', async (assert) => {
    await ready();
    const table = await tableOf(); const { TOOLS } = D.require('ai/model-ops');
    const ops = TOOLS.filter((tool) => tool.name !== 'manage_changeset');
    assert.deepEqual(ops.map((tool) => tool.name).sort(), Object.keys(table).sort(), 'the same operations');
    const odd = [];
    const compare = (where, schema, fields) => {
      const has = propertiesOf(schema);
      const apart = Object.keys(has).filter((k) => !fields[k]).concat(Object.keys(fields).filter((k) => !has[k])).sort();
      if (apart.join() !== (APART[where] || []).join()) odd.push(`${where}: ${apart.join(', ')}`);
      for (const k of Object.keys(has)) if (fields[k] && Object.keys(fields[k].fields).length) compare(`${where}.${k}`, has[k], fields[k].fields);
    };
    for (const tool of ops) compare(tool.name, tool.parameters, table[tool.name]);
    assert.deepEqual(odd, []);
  });

  test('core fields: the steps made of the catalogue\'s examples hold only fields the core knows, and a removal always its confirm', async (assert) => {
    await ready();
    const table = await tableOf(); const writeTools = D.require('ai/write-tools');
    const json = JSON.parse(await D.assets.loadText('python/ifc-model-ops/model-ops.json'));
    const FREE = new Set(['properties', 'attributes', 'quantities']);
    const unknown = []; const unconfirmed = []; let removals = 0;
    const strange = (op, fields, where) => {
      for (const [k, v] of Object.entries(op || {})) {
        if (!where.includes('.') && ['tool', 'ref', 'refs'].includes(k)) continue;
        if (!fields[k]) { unknown.push(`${where}.${k}`); continue; }
        const inner = fields[k].fields;
        if (Object.keys(inner).length && !FREE.has(k)) for (const x of Array.isArray(v) ? v : [v]) if (x && typeof x === 'object' && !Array.isArray(x)) strange(x, inner, `${where}.${k}`);
      }
    };
    for (const o of json.operations) for (const example of o.examples || []) {
      const cs = writeTools.create('fields'); cs.refs = 99;
      const out = writeTools.call(cs, o.name, example.tool);
      if (out.error) continue; // names a step of another example: model-ops.test.js runs them in their order
      const [step] = writeTools.withGuids(writeTools.toWheel(cs), () => A);
      strange(step, table[o.name], o.name);
      // edit_array's confirm is asked for only when elements go, which the core sees.
      if (o.operation.required.includes('confirm')) { removals++; if (step.confirm !== true) unconfirmed.push(o.name); }
    }
    assert.deepEqual(unknown, []); assert.deepEqual(unconfirmed, []);
    assert.ok(removals >= 10, 'the operations with a confirm, ' + removals);
  });

  test('core fields: a field no tool has is refused before the core sees it, and a null one is let be', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('fields');
    const out = writeTools.call(cs, 'edit_element', { id: A, name: 'Yttervägg', lean: 5 });
    assert.ok(String(out.error).includes('no such field') && String(out.error).includes('slant'), String(out.error));
    assert.ok(writeTools.call(cs, 'edit_element', { id: A, name: 'Yttervägg', lean: null }).ok);
    assert.equal(cs.ops.length, 1);
  });

  test('core fields: a wall leans or bends, a roof has a pitch per side, a slab falls to its drains and an existing stair and terrain change', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('fields');
    const step = (name, args) => { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\./.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (name, args, part) => { const out = writeTools.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    assert.deepEqual(step('edit_element', { id: A, slant: 10 }), { tool: 'edit_element', id: A, slant: 10 });
    assert.deepEqual(step('edit_element', { id: A, start: [0, 0], end: [6, 0], through: [3, 1] }).through, [3, 1]);
    refused('edit_element', { id: A, start: [0, 0], end: [6, 0], through: [3, 0] }, 'on a line');
    assert.deepEqual(step('edit_element', { id: A, pitches: [30, null, 30, null] }).pitches, [30, null, 30, null]);
    refused('edit_element', { id: A, pitches: [null, null, null] }, 'at least one side');
    assert.deepEqual(step('edit_element', { id: A, stair: { risers: 16, landing: 0 } }).stair, { risers: 16, landing: 0 });
    refused('edit_element', { id: A, stair: { turn: 'straight', angle: 90 } }, 'turns');
    assert.deepEqual(step('edit_element', { id: A, heights: [[1, 2, 3.5]] }).heights, [[1, 2, 3.5]]);
    assert.equal(step('edit_element', { id: A, top: -0.2 }).top, -0.2);
    const outline = [[0, 0], [8, 0], [8, 6], [0, 6]];
    const slab = step('create_slab', { storey: 'Plan 1', outline, thickness: 0.2, falls: { drains: [[4, 3]], fall: 1.5, depth: null, underside: null } });
    assert.deepEqual(slab.falls.drains, [[4, 3]]);
    refused('create_slab', { storey: 'Plan 1', outline, thickness: 0.2, falls: { drains: [[4, 3]], fall: 1, depth: 0.05, underside: null } }, 'one of the two');
    const beam = step('create_element', { storey: 'Plan 1', ifc_class: 'IfcBeam', at: null, z: null, shape: { profile: 'rectangle', x: 0.1, y: 0.2, radius: null, path: [[0, 0], [4, 0], [4, 3]], outline: null } });
    assert.deepEqual(beam.shape.path, [[0, 0], [4, 0], [4, 3]]);
  });

  test('core fields: a drawing\'s signs are checked as the core checks them, reach the step and are said by their kinds (core 1.78.0)', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const { t } = D.require('ui/i18n'); const { ENUMS, LIMITS } = D.require('ai/model-ops'); const cs = writeTools.create('signs');
    const update = (annotations) => writeTools.call(cs, 'update_drawing', { id: A, annotations });
    const list = [{ type: 'BREAKLINE', points: [[0, 0, 0], [1, 0, 0]], closed: null, text: null, position: null, extent: null }, { type: 'plan_level', points: [[2, 2, 0]], text: '+3,00', position: [2, 2.3, 0], extent: [1, 0.25] }];
    const done = update(list); assert.ok(done.ok, JSON.stringify(done));
    assert.deepEqual(cs.ops[0].annotations, [{ type: 'BREAKLINE', points: list[0].points }, { type: 'PLAN_LEVEL', points: [[2, 2, 0]], text: '+3,00', position: [2, 2.3, 0], extent: [1, 0.25] }]);
    for (const k of ['breakline', 'plan_level']) assert.ok(done.description.includes(t('ai.change.drawing.sign.' + k)), done.description);
    assert.ok(update([]).ok); assert.deepEqual(cs.ops[1].annotations, [], 'an empty list takes them away');
    for (const kind of ENUMS.drawing_annotations) assert.ok(!t('ai.change.drawing.sign.' + kind.toLowerCase()).startsWith('ai.'), kind);
    const line = list[0]; const many = (n) => Array.from({ length: n }, (_x, i) => [i, 0, 0]);
    for (const bad of [[{ type: 'CLOUD', points: [[0, 0, 0]] }], [{ type: 'FALL', points: [] }], [Object.assign({}, line, { closed: true })], [Object.assign({}, line, { text: 'x' })], [Object.assign({}, line, { position: [0, 0, 0] })],
      [{ type: 'LINEWORK', points: [[0, 0, 0], [0, 0, 0]] }], [{ type: 'LINEWORK', points: many(LIMITS.max_annotation_points + 1) }], Array.from({ length: LIMITS.max_drawing_annotations + 1 }, () => line)]) assert.ok(/annotations/.test(update(bad).error || ''), JSON.stringify(bad).slice(0, 90));
  });

  test('core fields: joining, clipping and the repairs are checked, named in words, and those that take something away want confirm', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('fields');
    const step = (name, args) => { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\./.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (name, args, part) => { const out = writeTools.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    assert.deepEqual(step('join_walls', { ids: [A, B], join: 'mitre', ends: ['end', null] }), { tool: 'join_walls', ids: [A, B], join: 'mitre', ends: ['end', null] });
    refused('join_walls', { ids: [A], join: 'mitre', ends: null }, 'at least 2');
    // The joint of single corners (1.55.0), and a profile of one's own along a path.
    assert.deepEqual(step('join_walls', { ids: [A, B], join: 'mitre', ends: null, corners: [{ walls: [B, A], through: A }] }), { tool: 'join_walls', ids: [A, B], join: 'mitre', corners: [{ walls: [B, A], through: A }] });
    refused('join_walls', { ids: [A, B], join: 'none', ends: null, corners: [{ walls: [A, B] }] }, 'mitre or butt');
    refused('join_walls', { ids: [A, B], join: 'butt', ends: null, corners: [{ walls: [A, A] }] }, 'two of ids');
    refused('join_walls', { ids: [A, B], join: 'butt', ends: null, corners: [{ walls: [A, B], join: 'mitre', through: A }] }, 'runs through');
    refused('join_walls', { ids: [A, B], join: 'butt', ends: null, corners: [{ walls: [A, B] }, { walls: [B, A] }] }, 'twice');
    refused('join_walls', { ids: [A, B], join: 'weld', ends: null }, 'mitre');
    assert.deepEqual(step('clip_elements', { ids: [A], by: B, keep: 'below', remove: null }), { tool: 'clip_elements', ids: [A], by: B, keep: 'below' });
    refused('clip_elements', { ids: [A], by: A }, 'itself');
    refused('rebase_coordinates', { point: null, conversion: 'keep', crs: null }, 'confirm');
    refused('rebase_coordinates', { point: null, conversion: 'keep', crs: 'EPSG:3006', confirm: true }, 'keep');
    assert.deepEqual(step('rebase_coordinates', { point: [1000, 2000, 0], conversion: 'move', crs: 'epsg:3006', confirm: true }), { tool: 'rebase_coordinates', point: [1000, 2000, 0], conversion: 'move', crs: 'EPSG:3006', confirm: true });
    for (const [name, args] of /** @type {Array<[string, any]>} */ ([['merge_storeys', { ids: [A], into: 'Plan 2' }], ['renew_guids', { ids: null }], ['remove_representation', { ids: [A] }], ['merge_stacked', { ids: [A, B] }], ['remove_psets', { ids: [A], psets: ['Egen'] }], ['remove_properties', { ids: [A], pset: 'Egen', properties: ['X'] }]])) {
      refused(name, args, 'confirm');
      assert.equal(step(name, Object.assign({ confirm: true }, args)).confirm, true, name);
    }
    assert.deepEqual(step('edit_storey', { storey: 'Plan 1', elevation: 3.1, contents: 'stay' }), { tool: 'edit_storey', storey: 'Plan 1', elevation: 3.1, contents: 'stay' });
    refused('edit_storey', { storey: 'Plan 1', contents: 'stay' }, 'elevation');
    assert.deepEqual(step('move_spatial', { id: 'Hus A', parent: null, keep_place: true }), { tool: 'move_spatial', id: 'Hus A', parent: null, keep_place: true });
    refused('set_group_parent', { id: A, parent: A }, 'itself');
    assert.equal(step('set_asset', { id: A, owner: 'Kommunen', original_value: 12000, currency: 'sek' }).currency, 'SEK');
  });
  test('core fields: schedule, costs, units, contexts, true north and who answers are checked, and only what is given goes on the step', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('fields');
    const step = (name, args) => { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (name, args, part) => { const out = writeTools.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    const plan = step('create_work_schedule', { name: ' Bygget ', identification: null, predefined_type: 'planned', start: '2027-03-01', finish: null });
    assert.deepEqual(plan, { tool: 'create_work_schedule', name: 'Bygget', predefined_type: 'PLANNED', start: '2027-03-01', ref: plan.ref });
    refused('create_work_schedule', { name: 'X', start: '2027-03-02', finish: '2027-03-01' }, 'before start');
    refused('create_work_schedule', { name: 'X', start: '1 mars' }, 'YYYY-MM-DD');
    const a = step('create_task', { schedule: plan.ref, name: 'Grund', start: '2027-03-01', duration: 10 });
    const b = step('create_task', { parent: null, schedule: plan.ref, name: 'Stomme', after: [a.ref, a.ref] });
    assert.deepEqual(b.after, [a.ref], 'each task once');
    refused('create_task', { name: 'X', schedule: a.ref }, 'is made by create_task');
    refused('create_task', { name: 'X', start: '2027-03-01', finish: '2027-03-05', duration: 4 }, 'is 5 days');
    refused('create_task', { name: 'X', milestone: true, duration: 3 }, 'point in time');
    assert.deepEqual(step('set_task_time', { task: a.ref, start: '', finish: '2027-03-12', completion: 0 }), { tool: 'set_task_time', task: a.ref, start: '', finish: '2027-03-12', completion: 0 });
    refused('set_task_time', { task: a.ref }, 'nothing to change');
    refused('set_task_time', { task: a.ref, completion: 50 }, '0 to 1');
    assert.deepEqual(step('link_tasks', { from: a.ref, to: 'Stomme', type: 'start_start', lag: 0, remove: false }), { tool: 'link_tasks', from: a.ref, to: 'Stomme', type: 'START_START', lag: 0 });
    refused('link_tasks', { from: a.ref, to: a.ref }, 'same task');
    const cost = step('create_cost_schedule', { name: 'Kalkyl', predefined_type: 'ESTIMATE', currency: 'sek' });
    assert.equal(cost.currency, 'SEK');
    const item = step('create_cost_item', { schedule: cost.ref, name: 'Väggar', values: [{ amount: 1200, category: 'Material', unit_basis: { value: 1, unit: 'm2' } }], quantities: null });
    assert.deepEqual(item.values, [{ amount: 1200, category: 'Material', unit_basis: { value: 1, unit: 'm2' } }]);
    refused('create_cost_item', { name: 'X', values: [{ category: null }] }, 'needs an amount');
    refused('create_cost_item', { name: 'X', quantities: [{ name: 'A', value: 1, unit: 'm2' }, { name: 'B', value: 1, unit: 'm3' }] }, 'one kind');
    refused('create_cost_item', { name: 'X', values: [{ amount: 1, price: 2 }] }, 'values');
    assert.deepEqual(step('assign_cost', { item: item.ref, ids: [A], quantity_name: 'NetSideArea' }), { tool: 'assign_cost', item: item.ref, ids: [A], quantity_name: 'NetSideArea' });
    refused('assign_cost', { item: item.ref, ids: [A], quantity_name: 'NetSideArea', remove: true }, 'quantity_name');
    assert.deepEqual(step('set_units', { length: 'mm', area: null, convert: true }), { tool: 'set_units', length: 'mm', convert: true });
    refused('set_units', { convert: true }, 'give length');
    refused('set_units', { length: 'fathom' }, 'length must be');
    assert.deepEqual(step('set_true_north', { angle: null }), { tool: 'set_true_north', angle: null });
    refused('create_context', { type: 'Model', identifier: 'Body' }, 'target_view');
    refused('create_context', { type: 'Model', identifier: 'Body', target_view: 'MODEL_VIEW', precision: 0.001 }, 'precision');
    const actor = step('assign_actor', { ids: [A, a.ref], organization: 'Elbolaget AB', role: 'contractor' });
    assert.deepEqual(actor, { tool: 'assign_actor', ids: [A, a.ref], organization: 'Elbolaget AB', role: 'CONTRACTOR' });
    refused('assign_actor', { ids: [A], organization: '' }, 'organization is required');
    assert.ok(step('assign_phase', { ids: [A], phase: a.ref }).phase === a.ref, 'a task of create_task takes elements');
    // A proposal's GlobalIds: every field that names an object is swapped, after's list too.
    const steps = writeTools.withGuids([{ tool: 'create_task', name: 'X', after: [11], parent: 12 }, { tool: 'link_tasks', from: 11, to: 12 }, { tool: 'assign_cost', item: 13, ids: [14] }], (id) => 'G-' + id);
    assert.deepEqual(steps, [{ tool: 'create_task', name: 'X', after: ['G-11'], parent: 'G-12' }, { tool: 'link_tasks', from: 'G-11', to: 'G-12' }, { tool: 'assign_cost', item: 'G-13', ids: ['G-14'] }]);
  });

  test('core fields: what core 1.77.0 brings: a copied schedule, working time, an item\'s place, follow, a profile\'s line, a footing\'s depth and the plot\'s lines', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('fields');
    const step = (name, args) => { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (name, args, part) => { const out = writeTools.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    const plan = step('copy_work_schedule', { schedule: 'Bygget', name: 'Grundplan', predefined_type: 'baseline', progress: false });
    assert.deepEqual(plan, { tool: 'copy_work_schedule', name: 'Grundplan', schedule: 'Bygget', predefined_type: 'BASELINE', progress: false, ref: 'new-1' });
    refused('copy_work_schedule', { name: 'X' }, 'schedule is required');
    const task = step('create_task', { schedule: plan.ref, name: 'Stomme', start: '2027-03-01', finish: '2027-03-12', duration: 10, worktime: true });
    assert.deepEqual([task.schedule, task.duration, task.worktime], ['new-1', 10, true], 'working days are the calendar\'s to count');
    refused('create_task', { name: 'X', milestone: true, start: '2027-03-01', worktime: true }, 'point in time');
    assert.deepEqual(step('set_task_time', { task: task.ref, worktime: false }), { tool: 'set_task_time', task: task.ref, worktime: false });
    assert.deepEqual(step('link_tasks', { from: 'Grund', to: task.ref, lag: 3, worktime: true }), { tool: 'link_tasks', from: 'Grund', to: task.ref, lag: 3, worktime: true });
    refused('link_tasks', { from: 'Grund', to: task.ref, worktime: 'ja' }, 'worktime must be');
    assert.deepEqual(step('edit_cost_item', { item: 'Vägg', before: 'Tak' }), { tool: 'edit_cost_item', item: 'Vägg', before: 'Tak' });
    assert.deepEqual(step('edit_cost_item', { item: 11, parent: 12 }), { tool: 'edit_cost_item', item: 11, parent: 12 });
    refused('edit_cost_item', { item: 11, parent: 12, schedule: 1 }, 'one of parent'); refused('edit_cost_item', { item: 11, before: 11 }, 'the item itself');
    assert.equal(step('transform_elements', { ids: [A], dx: 1, follow: true }).follow, true);
    assert.equal(step('edit_element', { id: A, end: [5, 0], follow: true }).follow, true); refused('edit_element', { id: A, height: 3, follow: true }, 'start or end');
    const beam = { ifc_class: 'IfcBeam', at: [0, 0], z: 2.7, rotation: 0, shape: { profile: 'rectangle', x: 0.1, y: 0.3, depth: 4, along: 'x', line: 'Top' } };
    assert.equal(step('create_element', beam).shape.line, 'top');
    refused('create_element', Object.assign({}, beam, { shape: Object.assign({}, beam.shape, { along: 'z' }) }), 'stands'); refused('create_element', Object.assign({}, beam, { shape: Object.assign({}, beam.shape, { line: 'side' }) }), 'top, middle or bottom');
    assert.deepEqual(step('edit_element', { id: A, shape: { line: 'bottom' } }).shape, { line: 'bottom' });
    assert.equal(step('create_footings', { ids: [A], width: 0.6, depth: 0.4, below: 0.2 }).below, 0.2); refused('create_footings', { ids: [A], width: 0.6, depth: 0.4, below: -1 }, 'below is 0');
    const plot = step('create_property_line', { outline: [[0, 0], [30, 0], [30, 20], [0, 20]] });
    assert.deepEqual(step('create_property_line', { kind: 'setback', boundary: plot.ref, distances: [4.5, 0, 4.5, 6] }).distances, [4.5, 0, 4.5, 6]);
    assert.equal(step('create_property_line', { kind: 'easement', points: [[0, 0], [5, 0]] }).kind, 'easement');
    refused('create_property_line', { kind: 'setback', distances: [3] }, 'give boundary'); refused('create_property_line', { kind: 'easement', boundary: plot.ref, points: [[0, 0], [5, 0]] }, 'kind setback');
    refused('create_property_line', { kind: 'setback', boundary: task.ref, distances: [3] }, 'is not a boundary');
    assert.deepEqual(step('edit_property_line', { id: plot.ref, outline: [[0, 0], [40, 0], [40, 20], [0, 20]] }), { tool: 'edit_property_line', id: plot.ref, outline: [[0, 0], [40, 0], [40, 20], [0, 20]] });
    refused('edit_property_line', { id: plot.ref }, 'nothing to change');
    // Catalogue 1.71.0: a task moved, a beam's height to an edge of one along a path, and a setback line round several areas.
    assert.deepEqual(step('move_task', { task: 'Stomme', parent: null, schedule: null, before: 'Tak' }), { tool: 'move_task', task: 'Stomme', before: 'Tak' });
    assert.deepEqual(step('move_task', { task: 11, schedule: plan.ref }), { tool: 'move_task', task: 11, schedule: plan.ref });
    refused('move_task', { task: 11 }, 'one of parent'); refused('move_task', { task: 11, parent: 12, before: 13 }, 'one of parent'); refused('move_task', { task: 11, parent: 11 }, 'the task itself');
    const along = { ifc_class: 'IfcBeam', shape: { profile: 'rectangle', x: 0.1, y: 0.3, path: [[0, 0, 0], [4, 0, 1]], line: 'bottom' } };
    assert.equal(step('create_element', along).shape.line, 'bottom'); refused('create_element', Object.assign({}, along, { shape: Object.assign({}, along.shape, { path: [[0, 0, 0], [2, 0, 0], [2, 2, 0]], bend: 0.5 }) }), 'round bends');
    const areas = [[[1, 1], [9, 1], [9, 9], [1, 9]], [[12, 1], [20, 1], [20, 9], [12, 9]]];
    const back = step('create_property_line', { kind: 'setback', boundary: plot.ref, outline: areas[0], further_outlines: [areas[1]] }); assert.deepEqual([back.outline, back.further_outlines, back.boundary], [areas[0], [areas[1]], plot.ref]);
    refused('create_property_line', { kind: 'easement', outline: areas[0], further_outlines: [areas[1]] }, 'a setback line'); refused('edit_property_line', { id: back.ref, further_outlines: [areas[1]] }, 'give outline');
    assert.deepEqual(step('edit_property_line', { id: back.ref, boundary: '' }), { tool: 'edit_property_line', id: back.ref, boundary: '' });
    assert.deepEqual(step('edit_property_line', { id: back.ref, boundary: plot.ref, distances: [3] }), { tool: 'edit_property_line', id: back.ref, boundary: plot.ref, distances: [3] });
    refused('edit_property_line', { id: back.ref, boundary: '', distances: [3] }, 'keep the boundary'); refused('edit_property_line', { id: back.ref, boundary: back.ref }, 'is not a boundary');
    const guids = writeTools.withGuids([{ tool: 'edit_cost_item', item: 11, before: 12 }, { tool: 'create_property_line', kind: 'setback', boundary: 13, distances: [3] }, { tool: 'copy_work_schedule', schedule: 14, name: 'X' }], (id) => 'G-' + id);
    assert.deepEqual([guids[0].before, guids[1].boundary, guids[2].schedule], ['G-12', 'G-13', 'G-14']);
    const words = D.require('ai/core-words'); const { t } = D.require('ui/base');
    assert.equal(words.wordsOf('the task has no work calendar to count its working days by: give it or its schedule one with assign_work_calendar'), t('core.err.work.none'));
    assert.equal(words.noteOf('2 setback lines are worked out anew from the boundary Tomt (#7)'), t('core.note.plot.again', { n: '2', element: 'Tomt (#7)' }));
    assert.equal(words.noteOf("Balk 1 kept its shape with type 'HEA': it is not drawn with its type's profile"), t('core.note.type.own', { element: 'Balk 1', type: 'HEA' }));
  });

  test('core fields: the core\'s refusals and remarks on schedules, costs, units and classes are said in the app\'s words', async (assert) => {
    await ready();
    const words = D.require('ai/core-words'); const { t } = D.require('ui/base');
    for (const [text, key, values] of [
      ["task 'Stomme' already comes before 'Grund', so the sequence would go in a circle", 'core.err.task.circle', { after: 'Stomme', before: 'Grund' }],
      ['the model has no currency for the amounts: give it with create_cost_schedule\'s currency or set_units, such as SEK', 'core.err.cost.currency', {}],
      ['the model holds numbers in the unit it has (length METRE): convert true recalculates them', 'core.err.units.convert', { units: 'length METRE' }],
      ["the analysis model is turned from the building, and IFC2X3 cannot hold a support along the building's axes there: hold x and y alike, or upgrade the model", 'core.err.support.turned', {}],
      ["the model's unit of length cannot be read, so nothing is written in it (the project names 2 units of length): name the unit its numbers are in with set_units first, with length and convert false", 'core.err.unit.length', {}],
      ["the model's AREAUNIT cannot be read, so its measures cannot be told: x", 'core.err.unit.unread', { unit: 'AREAUNIT' }],
      ['an IfcOpeningElement cannot be made alone: it is a hole in one element (IfcRelVoidsElement); create_opening makes it', 'core.err.class.alone', { cls: 'IfcOpeningElement' }],
    ]) assert.equal(words.wordsOf(text), t(key, values), key);
    for (const [text, key, values] of [
      ["task 'Stomme' starts 2027-03-01 breaks its sequence FINISH_START after 'Grund', whose finish is 2027-03-10", 'core.note.task.sequence', { task: 'Stomme', before: 'Grund' }],
      ["the work schedule 'Loggbok' starts 2027-02-20 now and not 2027-03-01 as given: a schedule spans its tasks, and the first of them starts then", 'core.note.schedule.start', { name: 'Loggbok', day: '2027-02-20', given: '2027-03-01' }],
      ["the work schedule 'Loggbok' finishes 2027-04-02 now and not 2027-03-31 as given: a schedule spans its tasks, and the last of them finishes then", 'core.note.schedule.finish', { name: 'Loggbok', day: '2027-04-02', given: '2027-03-31' }],
      ['the unit of length could not be read (#5 is an IfcContextDependentUnit, which has no size in metres): mm is named in its place, and every number stays', 'core.note.units.mended', { unit: 'mm' }],
      ['the file names no unit of length, so its numbers are taken for metres', 'core.note.units.metres', {}],
      ['units converted (length MILLIMETRE): 812 values recalculated in 300 instances', 'core.note.units.done', { units: 'length MILLIMETRE', n: '812', m: '300' }],
    ]) assert.equal(words.noteOf(text), t(key, values), key);
  });
})();
