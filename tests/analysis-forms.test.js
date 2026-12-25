// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the structural analysis models in the app (P-764): the reader against the core's own facts, the steps laid over them, and an
 * element's centre line and middle plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const bytesOf = (schema) => new TextEncoder().encode(D.require('tests/fixtures/analysis-models')[schema].text);
  const byId = (list) => list.slice().sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));

  test('model-analysis: reads the analysis models as the core does, in IFC2X3 and IFC4, and where the model stands', async (assert) => {
    const reader = D.require('data/model-analysis');
    for (const schema of ['IFC2X3', 'IFC4']) {
      const facts = await reader.load(bytesOf(schema)); const core = D.require('tests/fixtures/analysis-models')[schema].structure;
      for (const key of ['nodes', 'members', 'load_groups', 'loads']) assert.deepEqual(byId(facts[key]), byId(core[key]), `${schema}: ${key}`);
      assert.deepEqual(facts.models.map((m) => ({ id: m.id, name: m.name, description: m.description, predefined_type: m.predefined_type, building: m.building })), core.models, schema + ': models');
      assert.deepEqual(reader.toWorld(facts.models[0].frame, [6, 0, 4]).map((v) => Math.round(v * 1e6) / 1e6), [100, 56, 6], schema + ': the building stands turned a quarter');
      assert.deepEqual(reader.fromWorld(facts.models[0].frame, [100, 56, 6]).map((v) => Math.round(v * 1e6) / 1e6), [6, 0, 4]);
    }
  });

  test('model-analysis: a model the file places apart from its building is read in the building, as the core reads it', async (assert) => {
    const reader = D.require('data/model-analysis'); const { apart } = D.require('tests/fixtures/analysis-models');
    const round = (v) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 + 0 : x)));
    for (const schema of ['IFC2X3', 'IFC4']) {
      const facts = await reader.load(new TextEncoder().encode(apart[schema].text)); const core = apart[schema].structure;
      for (const key of ['nodes', 'members', 'load_groups', 'loads']) assert.deepEqual(round(byId(facts[key])), round(byId(core[key])), `${schema}: ${key}`);
      assert.deepEqual(round(facts.models[0].frame), round(facts.buildings[0].frame), schema + ': it is drawn, and new parts are given, in the building');
    }
  });

  test('model-resources: reads the resources and the objectives as the core does, in IFC2X3 and IFC4', async (assert) => {
    const reader = D.require('data/model-resources');
    for (const schema of ['IFC2X3', 'IFC4']) {
      const got = await reader.load(bytesOf(schema)); const core = D.require('tests/fixtures/analysis-models')[schema];
      assert.deepEqual(byId(got.resources), byId(core.resources), schema + ': resources');
      const none = { intent: null, creating_actor: null, standard: null }; assert.deepEqual(byId(got.objectives), byId(core.objectives).map((/** @type {any} */ { metrics, objects, ...rest }) => ({ ...rest, ...none, metrics, objects })), schema + ': objectives');
      assert.deepEqual(got.tasks.map((x) => x.name).sort(), ['Frame', 'Walls']);
      assert.equal(got.names[got.objectives[0].objects[0]].name, 'Post', 'what it holds for, by name');
    }
    assert.deepEqual(['PT37H30M', 'P1DT2H', 'P2W', 'P1Y', ''].map(reader.hoursOf), [37.5, 26, 336, null, null]);
  });

  /** The portal of the fixture as steps. */
  const STEPS = [{ tool: 'create_structural_model', name: 'New', ref: 'new-1' }, { tool: 'create_structural_connection', ref: 'new-2', name: 'A', at: [0, 0, 0], support: { x: true, y: true, z: true, rx: 50 } },
    { tool: 'create_structural_member', ref: 'new-3', model: 'New', start: [0, 0, 0], end: [0, 0, 4] }, { tool: 'create_structural_member', ref: 'new-4', model: 'new-1', name: 'Slab', outline: [[0, 0, 4], [6, 0, 4], [6, 5, 4]], thickness: 0.2 },
    { tool: 'create_load_group', ref: 'new-5', model: 'New', name: 'Snow', action_source: 'SNOW_S' }, { tool: 'create_load_group', ref: 'new-6', model: 'New', name: 'ULS', type: 'LOAD_COMBINATION', groups: [{ id: 'Snow', factor: 1.5 }] },
    { tool: 'create_structural_load', ref: 'new-7', on: 'new-4', group: 'Snow', force: [0, 0, -2] }, { tool: 'create_structural_load', ref: 'new-8', on: 'new-3', group: 'new-5', force: [0, 0, -2], distance: 1 }];

  test('model-analysis: the steps not approved yet lie over what the file has', async (assert) => {
    const reader = D.require('data/model-analysis'); const facts = Object.assign(await reader.load(bytesOf('IFC4')), { models: [], nodes: [], members: [], load_groups: [], loads: [] });
    const made = reader.stateOf(facts, STEPS); const mine = reader.under(made, 'new-1');
    assert.deepEqual(mine.nodes.map((n) => [n.name, n.id, n.at]), [['A', 'new-2', [0, 0, 0]], ['Node 1', '', [0, 0, 4]]], 'the node a member needs is made with it, as the core does');
    assert.deepEqual(mine.nodes[0].support, { x: true, y: true, z: true, rx: 50, ry: false, rz: false });
    assert.deepEqual([mine.members.map((m) => m.name), mine.members[1].nodes], [['Member 1', 'Slab'], ['']]);
    assert.deepEqual([mine.load_groups[1].groups, mine.loads.map((l) => [l.kind, l.group])], [[{ id: 'new-5', factor: 1.5 }], [['area', 'new-5'], ['point', 'new-5']]]);
    const moved = reader.stateOf(facts, STEPS.concat({ tool: 'edit_structural_item', id: 'new-2', at: [0, 1, 0], name: null }, { tool: 'delete_elements', ids: ['new-4'], confirm: true }));
    assert.deepEqual([moved.members[0].start, moved.nodes[0].name, moved.members.length, moved.loads.length], [[0, 1, 0], 'A', 1, 1], 'a node takes the ends in it along, and a member its loads');
    // Seen from above in the plan: the support a triangle, the column a cross from 0 to 4 m, the slab its outline, and each load where it lies; heights in the world, where the building stands 2 m up and turned a quarter.
    const marks = reader.marksOf(facts, made); const of = (what) => marks.filter((m) => m.what === what);
    assert.deepEqual([of('support').map((m) => [m.ref, m.pts.length, m.closed]), of('node').length], [[['new-2', 3, true]], 1]);
    assert.deepEqual(of('member').map((m) => [m.ref, m.pts.length, m.z]), [['new-3', 2, [2, 6]], ['new-3', 2, [2, 6]], ['new-4', 3, [6, 6]]]);
    assert.deepEqual([of('load').filter((m) => m.ref === 'new-7' && m.closed).length, of('load').filter((m) => m.ref === 'new-8').map((m) => m.z[0])], [4, [3, 3, 3]], 'one in the middle and one to each corner, and one a metre up');
    const push = reader.marksOf(facts, reader.stateOf(facts, STEPS.slice(0, 2).concat({ tool: 'create_structural_load', ref: 'new-9', on: 'new-2', group: null, force: [3, 0, 0] }))).filter((m) => m.what === 'load');
    assert.deepEqual([push.length, push[0].pts.map((p) => p.map((v) => Number(v.toFixed(3))))], [2, [[100, 49.4, 2], [100, 50, 2]]], 'an arrow the way it pushes, along the building\'s own x');
    const file = await reader.load(bytesOf('IFC4')); assert.deepEqual(reader.marksOf(file, reader.stateOf(file, [])), [], 'nothing of the file\'s own');
    assert.equal(facts.nodes.length, 0, 'the facts are left as they were');
  });

  test('model-analysis: the centre line of a column, and the middle plane of a slab and a wall', async (assert) => {
    const reader = D.require('data/model-analysis'); const bytes = bytesOf('IFC4'); const round = (p) => p.map((v) => Math.round(v * 1e6) / 1e6);
    const id = Number(/#(\d+)=IFCCOLUMN\(/.exec(D.require('tests/fixtures/analysis-models').IFC4.text)[1]);
    const shape = await D.require('data/ifc-step').shape('analysis-forms-column', async () => bytes, id); const line = reader.axisOf(shape); const frame = (await reader.load(bytes)).models[0].frame;
    assert.deepEqual([line.start, line.end].map((p) => round(reader.fromWorld(frame, p))), [[0, 5, 0], [0, 5, 3]], 'in the building\'s own frame');
    const at = { o: [1, 2, 3], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] }; const own = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const body = (ring, depth, type, curve) => ({ type, placement: at, items: [{ kind: 'extrusion', frame: own, dir: [0, 0, 1], depth, profile: { kind: curve ? 'arbitrary' : 'rectangle', ring, curve } }] });
    const slab = reader.planeOf(body([[0, 0], [4, 0], [4, 3]], 0.2, 'IfcSlab', { straight: true }));
    assert.deepEqual([slab.outline.map(round), slab.thickness], [[[1, 2, 3.1], [1, 6, 3.1], [-2, 6, 3.1]], 0.2]);
    const wall = reader.planeOf(body([[0, 0], [5, 0], [5, 0.2], [0, 0.2]], 2.5, 'IfcWall'));
    assert.deepEqual([wall.thickness, wall.outline.map(round)], [0.2, [[0.9, 7, 3], [0.9, 2, 3], [0.9, 2, 5.5], [0.9, 7, 5.5]]]);
    assert.equal(reader.planeOf(body([[0, 0], [4, 0], [4, 3]], 0.2, 'IfcSlab', { straight: false })), null, 'a round edge has no corners to give');
    const mapped = Object.assign(body([[0, 0], [1, 0], [1, 1], [0, 1]], 3, 'IfcColumn')); mapped.items = [{ kind: 'mapped', still: true, items: mapped.items }];
    assert.deepEqual(round(reader.axisOf(mapped).end), [0.5, 2.5, 6], 'a type\'s shape that is not moved');
    mapped.items[0].still = false;
    assert.equal(reader.axisOf(mapped), null);
  });
})();
