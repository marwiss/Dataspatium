// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the elements copied between models (P-433): the steps of data/model-copy from what the wheel reads (types once each, places
 * in the other's storey, what comes as it is
 * out of its file, what is refused and why), the dialog's hand-over to the other model, and with ?python=1 a wall with a door and
 * a table from one model of our own to another, at the same place in the project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const catalog = D.require('engines/python/catalog');
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const load = () => D.ensure(['ai', 'kontrollera'], () => ({ copy: D.require('data/model-copy'), view: D.require('ui/bearbeta/model-copy'), ops: D.require('data/ifc-ops'), tools: D.require('ai/write-tools'), ifcNew: D.require('data/ifc-new') }));

  const plain = { typed_shape: false, part_of: null, description: null, tag: null, layered: false, material: null, classes: [], sets: [] };
  const el = (o) => Object.assign({}, plain, { storey: 'P2', place: { at: [0, 0, 3], angle: 0, upright: true } }, o);
  const SOURCE = {
    storeys: [{ guid: 'P1', name: 'Plan 1', at: [0, 0, 0], angle: 0 }, { guid: 'P2', name: 'Plan 2', at: [0, 0, 3], angle: 0 }],
    elements: [
      el({ guid: 'W', ifc_class: 'IfcWall', name: 'V1', kind: 'wall', start: [1, 0], end: [5, 0], thickness: 0.2, height: 2.7, base: 0.1, layered: true, type: { guid: 'WT', name: 'YV1' }, sets: [{ name: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI60' }, { name: 'IsExternal', value: true }] }],
        openings: [el({ guid: 'D', ifc_class: 'IfcDoor', name: 'D1', kind: 'opening', offset: 1, width: 0.92, height: 2.12, overall: [0.9, 2.1], sill: 0.1, type: { guid: 'DT', name: 'D9' }, place: { at: [2, 0, 3.1], angle: 180, upright: true } }), el({ guid: 'H', ifc_class: 'IfcOpeningElement', name: null, kind: 'opening', offset: 3, width: 0.5, height: 0.5, sill: 1, type: null })] }),
      el({ guid: 'B1', ifc_class: 'IfcFurniture', name: 'Bord 1', kind: null, typed_shape: true, type: { guid: 'BT', name: 'Bord' }, tag: 'M-1', classes: [{ system: 'Eget', edition: '2', code: 'M1', name: 'Möbel', uri: null }], place: { at: [2, 2, 3.1], angle: 30, upright: true } }),
      el({ guid: 'B2', ifc_class: 'IfcFurniture', name: 'Bord 2', kind: null, typed_shape: true, type: { guid: 'BT', name: 'Bord' }, place: { at: [4, 2, 3.1], angle: 0, upright: true } }),
      el({ guid: 'C', ifc_class: 'IfcColumn', name: 'P1', kind: null, type: null }),
      el({ guid: 'D', ifc_class: 'IfcDoor', name: 'D1', kind: 'opening', type: { guid: 'DT', name: 'D9' } }),
    ],
  };
  const TARGET = { storeys: [{ guid: 'T1', name: 'Plan 1', at: [0, 0, 0], angle: 0 }, { guid: 'T2', name: 'Plan 2', at: [10, 0, 3.2], angle: 90 }], elements: [] };

  test('model-copy: the steps take each type once, stand in the other storey\'s plane and height, and say what cannot go', async (assert) => {
    const { copy, tools } = await load();
    const got = copy.stepsOf(SOURCE, TARGET, { library: 'src', types: new Set() });
    assert.deepEqual([got.made, got.types, got.refused.map((r) => r.name)], [5, 3, ['D1']], JSON.stringify(got.refused));
    assert.equal(got.refused[0].why, t('modelcopy.no.host'));
    const of = (tool) => got.steps.filter((s) => s.tool === tool).map((s) => s.args);
    assert.deepEqual(of('append_type').map((a) => a.type), ['WT', 'DT', 'BT'], 'each type once');
    const wall = of('create_wall')[0];
    // The target's storey lies at (10, 0), turned a quarter: the source's (1, 0) is its (0, 9), 0.2 m lower down.
    assert.deepEqual([wall.storey, wall.start, wall.end, wall.base, wall.type, wall.thickness], ['Plan 2', [0, 9], [0, 5], -0.1, 'new-1', null]);
    const [door, hole] = of('create_opening');
    assert.deepEqual([door.width, door.height, door.sill, door.side, door.fill], [0.9, 2.1, -0.1, 'right', 'door'], 'the door by its own size, turned');
    assert.deepEqual([hole.fill, hole.width, hole.sill], [null, 0.5, 0.8]);
    assert.deepEqual(of('create_element').map((a) => [a.at, a.z, a.rotation]), [[[2, 8], -0.1, 300], [[2, 6], -0.1, 270]]);
    assert.deepEqual(of('set_properties')[0].properties, [{ name: 'FireRating', value: 'EI60' }], 'IsExternal is the core\'s to set');
    // A class of its own goes with the element; its type's comes with the type.
    assert.deepEqual(of('set_classification'), [{ ids: ['new-7'], system: 'Eget', code: 'M1', name: 'Möbel', edition: '2' }]);
    // The column has no type: it comes as it is out of the source's file, at the same place, a quarter back in the turned storey.
    assert.deepEqual(of('append_element').map((a) => [a.library, a.element, a.storey, a.at, a.z, a.rotation]), [['src', 'C', 'Plan 2', [0, 10], -0.2, 270]]);
    // The modelling tools take every step as it is, and number the new ones as the steps refer to them.
    const cs = tools.create('t');
    for (const s of got.steps) { const r = tools.call(cs, s.tool, s.args); assert.ok(r.ok, s.tool + ': ' + (r.error || '')); }
    assert.equal(cs.ops.find((o) => o.tool === 'set_attributes').items[0].id, cs.ops.find((o) => o.tool === 'create_element').ref);
    // Said once what it is, when the name begins with the same word.
    assert.deepEqual(['Dörr', 'Dörr 1', 'D1'].map((name) => tools.describe({ tool: 'create_opening', fill: 'door', name, wall_id: 5, width: 0.9, height: 2.1, offset: 1, sill: 0 }).replace(/\s+/g, ' ').trim().split(' i vägg')[0]), ['Dörr', 'Dörr 1', 'Dörr D1']);
    // A storey chosen by name keeps the height above it; a type already there is not taken again.
    const up = copy.stepsOf({ storeys: SOURCE.storeys, elements: [SOURCE.elements[1]] }, TARGET, { library: 'src', types: new Set(['BT']), storey: 'Plan 1' });
    assert.deepEqual(up.steps.map((s) => s.tool), ['create_element', 'set_classification', 'set_attributes']);
    assert.deepEqual([up.steps[0].args.storey, up.steps[0].args.type, up.steps[0].args.at, up.steps[0].args.z], ['Plan 1', 'BT', [2, 2], 0.1]);
    return 'ok';
  });

  test('model-copy: a door that itself says how it opens keeps that, unless the other schema has no word for it (P-2082)', async (assert) => {
    const { copy } = await load();
    const door = (operation, more = {}) => el(Object.assign({ guid: 'X', ifc_class: 'IfcDoor', name: 'X', kind: 'opening', offset: 1, width: 0.9, height: 2.1, sill: 0, type: null, operation, place: { at: [2, 0, 3.1], angle: 180, upright: true } }, more));
    const of = (x, schema) => { const got = copy.stepsOf({ storeys: SOURCE.storeys, elements: [Object.assign({}, SOURCE.elements[0], { openings: [x] })] }, Object.assign({ schema }, TARGET), { library: 'src', types: new Set() }); const a = got.steps.find((s) => s.tool === 'create_opening').args; return [a.operation || null, a.side || null, got.notes.includes(t('modelcopy.note.opens'))]; };
    assert.deepEqual(of(door('SINGLE_SWING_RIGHT'), 'IFC4'), ['SINGLE_SWING_RIGHT', 'right', false]);
    assert.deepEqual(of(door('SINGLE_SWING_RIGHT'), 'IFC2X3'), [null, null, true]);
    assert.deepEqual([of(door('LIFTING_HORIZONTAL'), 'IFC4'), of(door('LIFTING_HORIZONTAL'), 'IFC4X3')], [[null, null, true], ['LIFTING_HORIZONTAL', 'right', false]]);
    assert.deepEqual(of(door(undefined), 'IFC4'), [null, null, false]);
    // In its own words (P-2121): written on the door after it is made, and told where IFC2X3 has nowhere for it.
    const own = (schema, words) => { const got = copy.stepsOf({ storeys: SOURCE.storeys, elements: [Object.assign({}, SOURCE.elements[0], { openings: [door(undefined, { operation_own: words })] })] }, Object.assign({ schema }, TARGET), { library: 'src', types: new Set() }); const s = got.steps.find((x) => x.tool === 'set_entity_attributes'); return [s ? s.args.attributes : null, got.notes.includes(t('modelcopy.note.opens'))]; };
    assert.deepEqual([own('IFC4', 'Vikdörr'), own('IFC4X3', ''), own('IFC2X3', 'Vikdörr')], [[{ OperationType: { enum: 'USERDEFINED' }, UserDefinedOperationType: 'Vikdörr' }, false], [{ OperationType: { enum: 'USERDEFINED' }, UserDefinedOperationType: null }, false], [null, true]]);
    return 'ok';
  });

  test('model-copy: a wall and a slab with layers but no type get one type each of those layers, which the note says', async (assert) => {
    const { copy, tools } = await load();
    const layers = { name: 'YV350', of: [['Tegel', 0.12], ['Mineralull', 0.08], ['Betong', 0.15]] };
    const wall = (guid, more) => el(Object.assign({ guid, ifc_class: 'IfcWall', name: guid, kind: 'wall', start: [0, 0], end: [4, 0], thickness: 0.35, height: 2.6, type: null, layers }, more));
    const slab = el({ guid: 'S', ifc_class: 'IfcSlab', name: 'S', kind: 'slab', outline: [[0, 0], [4, 0], [4, 4]], thickness: 0.2, type: null, layers: { name: null, of: [['Betong', 0.2]] } });
    // One whose layers do not add up to its thickness keeps the thickness.
    const got = copy.stepsOf({ storeys: SOURCE.storeys, elements: [wall('V1'), wall('V2'), slab, wall('V3', { thickness: 0.3 })] }, TARGET, { library: 'src', types: new Set(), names: ['YV350'] });
    const of = (tool) => got.steps.filter((s) => s.tool === tool).map((s) => s.args);
    assert.deepEqual(of('define_type').map((a) => [a.kind, a.name, a.layers.length]), [['wall', 'YV350 2', 3], ['slab', 'Betong', 1]]);
    assert.deepEqual(of('create_wall').map((a) => [a.type, a.thickness]), [['new-1', null], ['new-1', null], [null, 0.3]]);
    assert.deepEqual(of('create_slab').map((a) => [a.type, a.thickness]), [['new-4', null]]);
    assert.deepEqual(got.notes, [t('modelcopy.note.layers')]);
    const cs = tools.create('t');
    for (const s of got.steps) { const r = tools.call(cs, s.tool, s.args); assert.ok(r.ok, s.tool + ': ' + (r.error || '')); }
    return 'ok';
  });

  test('model-copy: what has a shape of its own comes as it is with its parts, once, and only to a model of the same IFC version', async (assert) => {
    const { copy, tools } = await load();
    const level = [{ guid: 'P1', name: 'Plan 1', at: [0, 0, 0], angle: 0 }];
    const at = (x, z = 0) => ({ at: [x, 0, z], angle: 90, upright: true });
    const elements = [
      el({ guid: 'T', ifc_class: 'IfcElementAssembly', name: 'Takstol', storey: 'P1', place: at(3, 2.5) }),
      el({ guid: 'T1', ifc_class: 'IfcMember', name: 'Överram', whole: 'T', part_of: 'Takstol', storey: 'P1', place: at(3, 2.5) }),
      el({ guid: 'L', ifc_class: 'IfcMember', name: 'Lös', whole: 'X', part_of: 'Annan', storey: 'P1', place: { at: [1, 1, 0], angle: 0, upright: false } }),
      el({ guid: 'S', ifc_class: 'IfcStair', name: 'Trappa', typed_shape: true, type: { guid: 'ST', name: 'T1' }, storey: 'P1', place: at(5), fills: ['Lucka'] }),
      el({ guid: 'D', ifc_class: 'IfcDoor', name: 'Lucka', kind: 'opening', host: 'S', storey: 'P1', place: at(5) }),
      el({ guid: 'R', ifc_class: 'IfcSpace', name: 'Rum', storey: 'P1', place: at(0) }),
    ];
    const got = copy.stepsOf({ schema: 'IFC4', storeys: level, elements }, { schema: 'IFC4', storeys: level }, { library: 'src', types: new Set() });
    assert.deepEqual([got.steps.map((s) => [s.tool, s.args.element, s.args.at, s.args.z, s.args.rotation]), got.made], [[['append_element', 'T', [3, 0], 2.5, null], ['append_element', 'L', [1, 1], 0, null], ['append_element', 'S', [5, 0], 0, null]], 4], 'the hatch goes along with its stair');
    assert.deepEqual([got.refused.map((r) => [r.name, r.why]), got.notes], [[['Rum', t('modelcopy.no.class')]], [t('modelcopy.note.part')]]);
    const cs = tools.create('t');
    for (const s of got.steps) { const r = tools.call(cs, s.tool, s.args); assert.ok(r.ok, r.error || ''); }
    const other = copy.stepsOf({ schema: 'IFC2X3', storeys: level, elements: [elements[3]] }, { schema: 'IFC4', storeys: level }, { library: 'src', types: new Set() });
    assert.deepEqual([other.made, other.refused.map((r) => r.why)], [0, [t('modelcopy.no.schema')]]);
    return 'ok';
  });

  test('model-copy: through the map, a place in one model is the same place in the other', async (assert) => {
    const { copy } = await load();
    const fed = D.require('data/federation');
    // The host lies 100 m east of the link and 2 m lower on the map: 5 in the link is −95 in the host.
    const at = (e, n, h) => ({ crs: 'EPSG:3006', eastings: e, northings: n, height: h, rotation: 0, scale: 1, scaleZ: 1, vertical: '', source: 'map' });
    const placed = fed.placeLink(at(600100, 6600000, 8), at(600000, 6600000, 10));
    assert.equal(placed.how, 'map');
    const p = copy.stepsOf({ storeys: [SOURCE.storeys[0]], elements: [Object.assign({}, SOURCE.elements[1], { storey: 'P1', place: { at: [5, 1, 0], angle: 0, upright: true } })] }, { storeys: [TARGET.storeys[0]] }, { library: 'x', matrix: placed.matrix, types: new Set() });
    const made = p.steps.find((s) => s.tool === 'create_element').args;
    assert.deepEqual([made.at, made.z], [[-95, 1], 2]);
    return 'ok';
  });

  test('model-copy: the dialog lists the other models with a file, and the chosen one opens with the steps', async (assert) => {
    const { copy, view, ops } = await load();
    const made = [];
    const add = async (name) => { const m = await importer.run(new File([fixtures.ifcText()], name, { type: 'application/x-step' }), { format: 'model' }, null, name); made.push(m.id); return m; };
    const copyOf = ops.copyOf; const said = [];
    try {
      const a = await add('Kopia A.ifc'); const b = await add('Kopia B.ifc');
      const list = await view.targets(a.id);
      assert.ok(list.some((x) => x.id === b.id) && !list.some((x) => x.id === a.id), 'the other one, not itself');
      ops.copyOf = async (id, ids) => { said.push([id, ids.length]); return id === a.id ? { storeys: SOURCE.storeys, elements: [SOURCE.elements[1]] } : TARGET; };
      const set = []; const went = [];
      const plan = await view.open({ store: { set: (x) => set.push(x) }, shell: { activate: (m) => went.push(m) } }, a, [1], { to: b.id });
      assert.equal(plan.made, 1);
      assert.deepEqual([said, went], [[[a.id, 1], [b.id, 0]], ['rita']]);
      assert.deepEqual([set[0].selectedId, set[0].openModelAi.datasetId, set[0].openModelAi.steps[0].args.library, set[0].openModelAi.choose], [b.id, b.id, a.id, true], 'the source is the library of the type');
      const text = view.report(copy.stepsOf(SOURCE, TARGET, { library: 'x', types: new Set() }), 'B').textContent;
      assert.ok(text.includes(t('modelcopy.no.host')), text);
      return 'ok';
    } finally { ops.copyOf = copyOf; for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);

  test('model-copy: a wall with its door and a table go from one model to another at the same place, with types and properties (needs Python)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { copy, ops, tools, ifcNew } = await load();
    const recipes = D.require('data/recipes');
    const made = [];
    const apply = async (id, steps) => {
      const cs = tools.create(id);
      for (const s of steps) { const r = tools.call(cs, s.tool, s.args); assert.ok(r.ok, s.tool + ': ' + (r.error || '')); }
      await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(tools.toWheel(cs)) });
    };
    try {
      const a = (await ifcNew.create({ name: 'Kopiekälla', project: 'A', building: 'A' })).dataset; made.push(a.id);
      const b = (await ifcNew.create({ name: 'Kopiemål', project: 'B', building: 'B' })).dataset; made.push(b.id);
      const floors = (z) => [{ tool: 'create_storeys_and_grid', args: { storeys: [{ name: 'Nedre', elevation: 0 }, { name: 'Övre', elevation: z }], grid: null } }];
      await apply(a.id, [...floors(3),
        { tool: 'define_type', args: { kind: 'wall', name: 'YV1', layers: [{ material: 'Puts', thickness: 0.02 }, { material: 'Betong', thickness: 0.2 }] } },
        { tool: 'create_wall', args: { storey: 'Övre', start: [0, 0], end: [6, 1], height: 2.7, name: 'V1', type: 'new-1', base: 0.1 } },
        { tool: 'create_opening', args: { wall_id: 'new-2', offset: 1, width: 0.9, height: 2.1, sill: 0.1, fill: 'door', name: 'D1', operation: 'SINGLE_SWING_RIGHT', side: 'right' } },
        { tool: 'create_element', args: { storey: 'Övre', ifc_class: 'IfcFurniture', predefined_type: 'TABLE', name: 'Bord', at: [2, 2], z: 0.1, rotation: 30, shape: { profile: 'rectangle', x: 1.6, y: 0.8, depth: 0.72, along: 'z' } } },
        { tool: 'define_type_from_element', args: { id: 'new-4', name: 'Bord 160' } },
        { tool: 'set_properties', args: { ids: ['new-2'], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI60' }] } },
        { tool: 'set_classification', args: { ids: ['new-2'], system: 'Eget', edition: '2', code: '27.C', name: 'Yttervägg' } },
        { tool: 'create_opening', args: { wall_id: 'new-2', offset: 3, width: 1.2, height: 2.1, sill: 0.1, fill: 'door', name: 'D2' } },
        { tool: 'set_entity_attributes', args: { id: 'new-6', attributes: { OperationType: { enum: 'USERDEFINED' }, UserDefinedOperationType: 'Vikdörr' } } }]);
      await apply(b.id, floors(3.2));
      const guids = async (id) => (await (await datasets.ensureOpen(id)).engine.exec("select guid from data where typ in ('IfcWall', 'IfcFurniture') order by typ desc"))[0].values.map((r) => r[0]);
      const from = await guids(a.id);
      assert.equal(from.length, 2);
      const plan = await copy.plan(a.id, from, b.id);
      assert.deepEqual([plan.made, plan.refused], [4, []]);
      await apply(b.id, plan.steps);
      const [was, is] = [await ops.copyOf(a.id, from), await ops.copyOf(b.id, await guids(b.id))];
      const top = (x) => Math.round((x.place.at[2] + (x.base || 0)) * 1000) / 1000;
      const brief = (r) => r.elements.map((x) => [x.ifc_class, x.name, x.type && x.type.guid, x.place.at.slice(0, 2), x.place.angle, top(x), x.sets, x.classes, (x.openings || []).map((o) => [o.ifc_class, o.offset, o.width, o.height, o.place, o.operation, o.operation_own])]);
      const doors = is.elements.find((x) => x.ifc_class === 'IfcWall').openings; const opens = (n) => { const d = doors.find((x) => x.name === n); return [d.operation, d.operation_own]; };
      assert.deepEqual([opens('D1'), opens('D2')], [['SINGLE_SWING_RIGHT', undefined], [undefined, 'Vikdörr']], 'the doors open as they did, also in their own words (P-2082, P-2121)');
      assert.deepEqual(brief(is), brief(was), 'the same elements at the same place');
      assert.ok(is.elements.every((x) => !from.includes(x.guid)), 'with GlobalIds of their own');
      return `${plan.steps.length} steps`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 900000);
})();
