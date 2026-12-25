// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Catalogue 1.50.0 (core 1.59.0) through the write tools: many elements in one step with a ref each, what lies on the site, a curtain
 * wall's grid, an element's profile and measures, a slab's falls, a wall made straight, a cost item changed and removed, and work
 * calendars; and ai/many-steps, which tells such a step apart and lays steps together.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => new Promise((resolve, reject) => D.ensure(['model-new'], resolve).catch(reject));
  const A = '2O2Fr$t4X7Zf8NOew3FLOH';
  /** A change set with `step`, which gives the step a call made, and `refused`, which wants an error with the words. @param {any} assert */
  function bench(assert) {
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('many');
    return { writeTools, cs,
      step(name, args) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|\{\w+\}|undefined/.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; },
      refused(name, args, part) { const n = cs.ops.length; const refs = cs.refs; const out = writeTools.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); assert.deepEqual([cs.ops.length, cs.refs], [n, refs], 'nothing is left of a refused call'); } };
  }

  test('core many: steps of one operation in a row become one step, in their order, and are told apart again', async (assert) => {
    await ready();
    const many = D.require('ai/many-steps');
    const wall = (x, o) => ({ tool: 'create_wall', args: Object.assign({ storey: 'Plan 1', start: [x, 0], end: [x, 5], thickness: 0.2 }, o) });
    const got = many.gather([wall(0), wall(1), wall(2, { name: 'C' }), { tool: 'define_type', args: { kind: 'wall' } }, wall(3)]);
    assert.deepEqual(got.map((s) => s.tool), ['create_elements', 'define_type', 'create_wall'], 'a single one stays as it is');
    assert.deepEqual(got[0].args.common, { storey: 'Plan 1', thickness: 0.2 });
    assert.deepEqual(got[0].args.items[2], { start: [2, 0], end: [2, 5], name: 'C' });
    assert.ok(many.gather([wall(0), wall(0)])[0].args.items.every((x) => Object.keys(x).length), 'items that are alike keep a field each');
    assert.equal(many.gather(Array.from({ length: many.MOST + 2 }, (_x, i) => wall(i))).length, 2);
    assert.deepEqual([many.cost('create_wall', many.MOST + 1), many.cost('define_type', 3)], [2, 3]);
    const { cs, step } = bench(assert);
    for (const s of got.slice(0, 1)) step(s.tool, s.args);
    assert.deepEqual(cs.ops[0].refs, ['new-1', 'new-2', 'new-3']);
    const each = many.each(cs.ops);
    assert.deepEqual(each.map((op) => [op.tool, op.ref, op.storey, op.start[0]]), [['create_wall', 'new-1', 'Plan 1', 0], ['create_wall', 'new-2', 'Plan 1', 1], ['create_wall', 'new-3', 'Plan 1', 2]]);
    assert.equal(many.maker(cs.ops, 'new-3').name, 'C'); assert.equal(many.maker(cs.ops, 'new-9'), null);
  });

  test('core many: each item is checked as a call of its operation, may name an earlier one, and a removed step leaves the refs in order', async (assert) => {
    await ready();
    const { writeTools, cs, step, refused } = bench(assert);
    const walls = { operation: 'create_wall', common: { storey: 'Plan 1', thickness: 0.2, height: 3 }, items: [{ start: [0, 0], end: [6, 0] }, { start: [6, 0], end: [6, 4], thickness: 0.3 }] };
    step('create_elements', walls);
    refused('create_elements', Object.assign({}, walls, { items: [{ start: [0, 0], end: [6, 0] }, { start: [1, 1], end: [1, 1] }] }), 'items[1]');
    refused('create_elements', Object.assign({}, walls, { operation: 'create_roof' }), 'operation must be one of');
    refused('create_elements', Object.assign({}, walls, { items: [{ start: [0, 0], end: [6, 0], colour: 'red' }] }), 'items[0]');
    refused('create_elements', { operation: 'create_opening', common: null, items: [{ wall_id: 'new-9', offset: 1, width: 1, height: 2 }] }, 'items[0]');
    const doors = step('create_elements', { operation: 'create_opening', common: { width: 0.9, height: 2.1, sill: 0, fill: 'door' }, items: [{ wall_id: 'new-1', offset: 1 }, { wall_id: 'new-2', offset: 2 }] });
    assert.deepEqual(doors.refs, ['new-3', 'new-4']);
    assert.ok(step('edit_element', { id: 'new-2', height: 2.7 }).id === 'new-2', 'an item is a wall to edit');
    refused('edit_element', { id: 'new-2', pitch: 30 }, 'create_wall');
    assert.deepEqual(writeTools.summary(cs).creates, 2);
    for (let i = 0; i < 2; i++) assert.ok(writeTools.call(cs, 'manage_changeset', { action: 'remove_last' }).ok);
    assert.deepEqual([cs.ops.length, cs.refs], [1, 2], 'the edit and the doors are gone, the walls\' refs stay');
  });

  /**
   * A server that takes a step of many as Dataregium does (core 1.59.0): each item is built as a call of its operation, and the step is
   * refused when a value is one that check drops, when a common value does not come to the same for all, or when common is too much.
   * @param {any} writeTools @param {any} op
   */
  function serverTakes(writeTools, op) {
    const count = (v) => (v && typeof v === 'object' ? Object.values(v).reduce((/** @type {number} */ sum, x) => sum + count(x), 1) : 1);
    const common = op.common || {}; const cs = writeTools.create('server');
    if (count(common) * op.items.length > 25000) return 'common holds too much';
    const built = [];
    for (const [i, x] of op.items.entries()) {
      const merged = Object.assign({}, common, x); const out = writeTools.call(cs, op.operation, merged);
      if (!out.ok) return `items[${i}]: ${out.error}`;
      const made = cs.ops[cs.ops.length - 1]; built.push(made);
      const lost = Object.keys(merged).find((k) => (made[k] === null || made[k] === undefined) && ![null, '', false, 0].includes(merged[k]));
      if (lost) return `items[${i}]: ${lost} does not go with the rest`;
    }
    const uneven = Object.keys(common).find((k) => new Set(built.filter((_m, i) => !(k in op.items[i])).map((m) => JSON.stringify(m[k]))).size > 1);
    return uneven ? `common.${uneven} is not the same` : 'ok';
  }

  test('core many: a step holds only what each item\'s own check leaves, and a common value is the same for all who get it', async (assert) => {
    await ready();
    const { writeTools, cs, step } = bench(assert);
    const polygon = { profile: 'polygon', outline: [[0, 0], [2, 0], [2, 2]], depth: 0.5 };
    const raw = { operation: 'create_element', common: { storey: 'Plan 1', ifc_class: 'IfcBuildingElementProxy', at: [1, 1], name: ' Fot ' }, items: [{ shape: polygon }, { shape: { profile: 'rectangle', x: 1, y: 1, depth: 0.5 } }, { shape: polygon, at: [5, 5] }] };
    assert.ok(/at does not go/.test(serverTakes(writeTools, raw)), 'the stub refuses the raw call: ' + serverTakes(writeTools, raw));
    const op = step('create_elements', raw);
    assert.equal(serverTakes(writeTools, op), 'ok');
    assert.deepEqual([op.common.at, op.items.map((x) => x.at)], [undefined, [undefined, [1, 1], undefined]], 'at goes to the one it says something for');
    const slanted = step('create_elements', { operation: 'create_wall', common: { storey: 'Plan 1', thickness: 0.2, height: 3, slant: 5 }, items: [{ start: [0, 0], end: [6, 0] }, { start: [0, 5], end: [6, 5], slant: 0 }, { start: [0, 9], end: [6, 9], slant: null }] });
    assert.deepEqual([slanted.common.slant, slanted.items.map((x) => x.slant)], [5, [undefined, null, null]], 'an upright one says so against common');
    assert.equal(serverTakes(writeTools, slanted), 'ok');
    assert.deepEqual(D.require('ai/many-steps').each(cs.ops).map((x) => x.slant).slice(3), [5, null, null]);
    const own = step('create_elements', { operation: 'create_wall', common: { storey: 'Plan 1', height: 3, thickness: 0.2 }, items: [{ start: [0, 0], end: [6, 0], thickness: 0.3 }, { start: [0, 5], end: [6, 5], thickness: 0.4, name: undefined }] });
    assert.deepEqual([own.common, 'name' in own.items[1]], [{ storey: 'Plan 1', height: 3 }, false], 'what nobody gets from common is not sent');
  });

  test('core many: a long common outline takes fewer items a step, told in words, and the app\'s own steps are split', async (assert) => {
    await ready();
    const { writeTools, step, refused } = bench(assert); const many = D.require('ai/many-steps');
    const outline = Array.from({ length: 100 }, (_x, i) => [+(20 * Math.cos(i * Math.PI / 50)).toFixed(3), +(20 * Math.sin(i * Math.PI / 50)).toFixed(3)]);
    const slab = (i) => ({ storey: 'Plan 1', outline, thickness: 0.2, top: i * 3 }); const n = 200;
    const call = { operation: 'create_slab', common: { storey: 'Plan 1', outline, thickness: 0.2 }, items: Array.from({ length: n }, (_x, i) => ({ top: i * 3 })) };
    assert.equal(serverTakes(writeTools, call), 'common holds too much');
    const most = many.fits(call.common);
    assert.ok(most > 1 && most < n);
    refused('create_elements', call, `at most ${most} items in a step`);
    assert.equal(serverTakes(writeTools, step('create_elements', Object.assign({}, call, { items: call.items.slice(0, most) }))), 'ok');
    const split = many.gather(Array.from({ length: n }, (_x, i) => ({ tool: 'create_slab', args: slab(i) })));
    assert.ok(split.length > 1 && split.every((s) => s.args.items.length <= most));
    assert.deepEqual(split.flatMap((s) => s.args.items.map((x) => x.top)), Array.from({ length: n }, (_x, i) => i * 3), 'in their order');
    for (const s of split) assert.equal(serverTakes(writeTools, step(s.tool, s.args)), 'ok');
  });

  test('core many: what lies on the site has one form, and TERRAIN stays the terrain\'s', async (assert) => {
    await ready();
    const { step, refused } = bench(assert);
    const tree = step('create_geographic_element', { name: 'Björk', predefined_type: null, object_type: 'VEGETATION', tree: { at: [3, 4, 12.5], height: 9, crown: 5, trunk: null } });
    assert.deepEqual(tree.tree, { at: [3, 4, 12.5], height: 9, crown: 5 });
    assert.deepEqual(step('create_geographic_element', { name: 'Gångväg', object_type: 'ROAD', path: [[0, 0, 1], [5, 0, 1.2]], width: 2.5 }).width, 2.5);
    step('create_geographic_element', { name: 'Damm', points: [[0, 0, 1], [5, 0, 1], [0, 5, 1]], triangles: [[0, 1, 2]] });
    refused('create_geographic_element', { name: 'x', path: [[0, 0, 1], [5, 0, 1]] }, 'width');
    refused('create_geographic_element', { name: 'x', outline: [[0, 0, 1], [5, 0, 1], [5, 5, 1]], tree: { at: [0, 0, 0], height: 5, crown: 3 } }, 'one form');
    refused('create_geographic_element', { name: 'x', predefined_type: 'TERRAIN', outline: [[0, 0, 1], [5, 0, 1], [5, 5, 1]] }, 'create_terrain');
    refused('create_geographic_element', { name: 'x', points: [[0, 0, 1], [5, 0, 1], [0, 5, 1]], triangles: [[0, 1, 3]] }, 'indices');
    refused('create_geographic_element', { name: 'x', tree: { at: [0, 0, 0], height: 5, crown: 1, trunk: 2 } }, 'trunk');
  });

  test('core many: a curtain wall\'s lines move, come and go in one step with its panels', async (assert) => {
    await ready();
    const { step, refused } = bench(assert);
    const op = step('edit_curtain_wall', { id: A, lines: [{ direction: 'Vertical', line: 2, at: 1.4, remove: null }, { direction: 'horizontal', line: null, at: 1, remove: null }, { direction: 'vertical', line: 3, at: null, remove: true }], panels: [{ bay: 1, row: 1, type: null, ifc_class: 'ifcdoor' }] });
    assert.deepEqual(op.lines, [{ direction: 'vertical', line: 2, at: 1.4 }, { direction: 'horizontal', at: 1 }, { direction: 'vertical', line: 3, remove: true }]);
    assert.deepEqual(op.panels, [{ bay: 1, row: 1, ifc_class: 'IfcDoor' }]);
    refused('edit_curtain_wall', { id: A }, 'nothing to change');
    refused('edit_curtain_wall', { id: A, lines: [{ direction: 'vertical', line: 1, at: 1 }] }, 'outer lines');
    refused('edit_curtain_wall', { id: A, lines: [{ direction: 'vertical', line: 2, at: 1, remove: true }] }, 'remove true');
    refused('edit_curtain_wall', { id: A, panels: [{ bay: 1, row: 1 }] }, 'type or ifc_class');
  });

  test('core many: a column\'s profile, a wall\'s base and straightening and a slab\'s falls change in place', async (assert) => {
    await ready();
    const { step, refused } = bench(assert);
    assert.deepEqual(step('edit_element', { id: A, shape: { profile: 'circle', radius: 0.2 } }).shape, { profile: 'circle', radius: 0.2 });
    assert.deepEqual(step('edit_element', { id: A, shape: { depth: 3.2 }, base: 0.1 }).base, 0.1);
    refused('edit_element', { id: A, shape: { profile: 'star' } }, 'profile');
    refused('edit_element', { id: A, shape: { x: -1 } }, 'x');
    assert.deepEqual(step('edit_element', { id: A, straight: true }), { tool: 'edit_element', id: A, straight: true });
    refused('edit_element', { id: A, straight: true, through: [1, 1] }, 'straight');
    assert.deepEqual(step('edit_element', { id: A, falls: { drains: [[2, 2]], fall: 1, depth: null, underside: null } }).falls.drains, [[2, 2]]);
    assert.equal(step('edit_element', { id: A, level: true }).level, true);
    refused('edit_element', { id: A, level: true, falls: { drains: [[2, 2]], fall: 1 } }, 'level');
  });

  test('core many: a cost item is changed and removed in place, and a calendar holds its days and hours', async (assert) => {
    await ready();
    const { step, refused } = bench(assert);
    const values = [{ amount: 120, category: null, unit_basis: { value: 1, unit: 'm2' } }];
    assert.deepEqual(step('edit_cost_item', { item: 'Vägg', name: 'Yttervägg', description: '', values }).description, '', 'an empty text takes it off');
    assert.deepEqual(step('edit_cost_item', { item: 'Vägg', quantities: [] }).quantities, [], 'an empty list takes them off');
    refused('edit_cost_item', { item: 'Vägg' }, 'nothing to change');
    refused('remove_cost_item', { item: 'Vägg', nested: 'move' }, 'confirm');
    assert.equal(step('remove_cost_item', { item: 'Vägg', nested: 'move', confirm: true }).confirm, true);
    const week = [{ name: null, weekdays: [1, 2, 3, 4, 5], hours: [{ start: '07:00', finish: '16:00' }], start: null, finish: null }];
    const made = step('create_work_calendar', { name: 'Bygget', work_times: week, days_off: [{ name: 'Juldagen', start: '2027-12-25', yearly: true }] });
    assert.equal(made.ref, 'new-1');
    step('assign_work_calendar', { calendar: 'new-1', ids: [A] });
    step('assign_work_calendar', { calendar: 'new-1', ids: [A], remove: true });
    assert.deepEqual(step('edit_work_calendar', { calendar: 'Bygget', days_off: [] }).days_off, []);
    refused('create_work_calendar', { name: 'x', work_times: [] }, 'work_times');
    refused('create_work_calendar', { name: 'x', work_times: [{ weekdays: [8] }] }, 'weekdays');
    refused('create_work_calendar', { name: 'x', work_times: [{ hours: [{ start: '7', finish: '16:00' }] }] }, 'HH:MM');
    refused('edit_work_calendar', { calendar: 'Bygget', days_off: [{ start: '25/12' }] }, 'YYYY-MM-DD');
  });
})();
