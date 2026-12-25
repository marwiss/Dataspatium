// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rooms that follow the walls (P-906): which rooms the steps of a change set divide or lay together (data/room-parts), the buttons
 * that lay the step (ui/bearbeta/room-offers), and the steps themselves (split_space and join_spaces in ai/write-tools).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const square = (x, y, w, d) => [[[x, y], [x + w, y], [x + w, y + d], [x, y + d], [x, y]]];
  const wall = (id, x, y, w, d) => ({ axis: { id, guid: 'g' + id, type: 'IfcWall', pts: w > d ? [[x, y + d / 2], [x + w, y + d / 2]] : [[x + w / 2, y], [x + w / 2, y + d]] }, outline: { id, type: 'IfcWall', rings: square(x, y, w, d) } });
  /** Two rooms of 4 × 5 and 3 × 5 m with a wall of 0.1 m between them. */
  /** @returns {any} */
  function plan() {
    const list = [wall(1, -0.2, -0.2, 7.5, 0.2), wall(2, -0.2, 5, 7.5, 0.2), wall(3, -0.2, 0, 0.2, 5), wall(4, 7.1, 0, 0.2, 5), wall(5, 4, 0, 0.1, 5)];
    return { name: 'Plan 1', axes: list.map((x) => x.axis), outlines: list.map((x) => x.outline).concat([{ id: 10, guid: 'r10', type: 'IfcSpace', name: '101', rings: square(0, 0, 4, 5) }, { id: 11, guid: 'r11', type: 'IfcSpace', name: '102', rings: square(4.1, 0, 3, 5) }]) };
  }
  const draw = (start, end, more = {}) => Object.assign({ tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start, end, thickness: 0.1 }, more);

  test('room parts: a wall from side to side divides its room, one that ends in it does not, and two that meet do', async (assert) => {
    await ai();
    const parts = D.require('data/room-parts'); const p = plan();
    const of = (ops, known = new Map()) => parts.offers(ops, (name) => (name === 'Plan 1' ? p : null), [p], known).map((x) => (x.kind === 'split' ? [x.id, x.name, x.n] : x.ids));
    assert.deepEqual(of([draw([0, 2], [4, 2])]), [[10, '101', 2]]);
    assert.deepEqual(of([draw([0, 2], [2.5, 2])]), [], 'a wall that ends freely leaves one room');
    assert.deepEqual([[0, 3.85], [0.15, 4]].map(([a, b]) => of([draw([a, 2], [b, 2])]).length), [0, 0], 'one 0.15 m short of the wall either way divides nothing (G377)');
    assert.deepEqual([[0, 4], [-0.1, 4.05]].map(([a, b]) => of([draw([a, 2], [b, 2])]).length), [1, 1], 'to the faces, and to the middles of the walls');
    assert.deepEqual([[18, 17.85], [18, 18]].map(([w, x]) => parts.countParts(square(0, 0, w, 12), [{ pts: [[0, 6], [x, 6]], t: 0.1 }])), [1, 2], 'nor in a large room');
    assert.deepEqual(of([draw([0, 2], [2, 2]), draw([2, 2], [2, 0], { ref: 'new-2' })]), [[10, '101', 2]], 'two walls round a corner');
    assert.deepEqual(of([draw([0, 2], [7.1, 2])]), [[10, '101', 2], [11, '102', 2]], 'through both rooms');
    assert.deepEqual(of([draw([0, 0], [4, 0])]), [], 'along the edge');
    assert.deepEqual(of([draw([0, 0.05], [4, 0.05])]), [], 'a sliver is no room');
    assert.deepEqual(of([{ tool: 'create_separation_line', ref: 'new-1', storey: 'Plan 1', start: [0, 2], end: [4, 2] }]), [[10, '101', 2]], 'a room separation line');
    assert.deepEqual(of([draw([0, 2], [4, 2], { storey: 'Plan 2' })]), [], 'on another storey');
    assert.equal(parts.countParts([square(0, 0, 4, 5)[0], square(1.5, 0.5, 1, 4)[0]], [{ pts: [[0, 2], [1.5, 2]], t: 0.1 }]), 1, 'round a hole the room holds together');
    assert.equal(parts.countParts([square(0, 0, 4, 5)[0], square(1.5, 0.5, 1, 4)[0]], [{ pts: [[0, 2], [4, 2]], t: 0.1 }]), 2, 'until both sides of it are walled');
  }, 30000);

  test('room parts: a wall deleted between two rooms asks about them, and an offer lasts until its step is gone or it is taken', async (assert) => {
    await ai();
    const parts = D.require('data/room-parts'); let p = plan(); const known = new Map();
    const of = (ops) => parts.offers(ops, () => p, [p], known);
    const gone = { tool: 'delete_elements', ids: [5] };
    assert.deepEqual(of([gone]), [{ kind: 'join', ids: [10, 11], names: ['101', '102'] }]);
    assert.deepEqual(of([{ tool: 'delete_elements', ids: ['g5'] }]).map((x) => x.kind), ['join'], 'by its GlobalId');
    assert.deepEqual(of([{ tool: 'delete_elements', ids: [1] }]), [], 'an outer wall parts no rooms');
    of([gone]);
    p = Object.assign({}, p, { axes: p.axes.filter((a) => a.id !== 5) });
    assert.equal(of([gone]).length, 1, 'the plan of a preview lacks the wall, and the offer stands');
    assert.deepEqual(of([gone, { tool: 'join_spaces', ids: [10, 11] }]), [], 'taken');
    assert.equal(of([gone]).length, 1, 'and there again when its step is undone');
    assert.deepEqual(of([]), [], 'gone with the step');
    assert.deepEqual(of([gone]), [], 'and forgotten');
    p = plan();
    const cut = draw([0, 2], [4, 2]);
    assert.equal(of([cut]).length, 1);
    assert.deepEqual(of([cut, { tool: 'split_space', id: 'r10', rooms: null }]), [], 'taken by GlobalId');
    assert.deepEqual(of([cut, { tool: 'delete_elements', ids: [10] }]).filter((x) => x.kind === 'split'), [], 'the room itself deleted');
  }, 30000);

  test('room parts: Dela rummet and Slå ihop rummen lay their step last in the change set, and nothing without a press', async (assert) => {
    await ai();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('rooms'); const p = plan(); let read = false;
    const { t } = D.require('ui/i18n');
    const draws = D.require('ui/bearbeta/room-offers').create({ plans: () => (read ? { of: () => p, all: [p] } : null), add: (name, args) => writeTools.call(cs, name, args) });
    const host = document.createElement('div'); document.body.append(host);
    const show = () => { const el = draws(cs.ops); host.replaceChildren(...(el ? [el] : [])); return el; };
    const press = (kind) => /** @type {any} */ (host.querySelector(`[data-room-offer="${kind}"] [data-room-offer-take] button`)).click();
    try {
      assert.ok(!writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 2], end: [4, 2], height: 2.5, thickness: 0.1 }).error);
      assert.equal(show(), null, 'nothing before the plans are read');
      read = true;
      assert.ok(show(), 'then the offer');
      assert.equal(/** @type {any} */ (host.querySelector('p')).textContent, t('changes.rooms.split', { room: '101', n: '2' }));
      assert.equal(cs.ops.length, 1, 'no step by itself');
      press('split');
      assert.deepEqual([cs.ops[1].tool, cs.ops[1].id, cs.ops[1].rooms], ['split_space', 10, null]);
      assert.equal(show(), null, 'the offer is taken');
      cs.ops.length = 0; show();
      assert.ok(!writeTools.call(cs, 'delete_elements', { ids: [5], confirm: true }).error);
      show(); press('join');
      assert.deepEqual([cs.ops.length, cs.ops[1].tool, cs.ops[1].ids], [2, 'join_spaces', [10, 11]]);
    } finally { host.remove(); }
  }, 30000);

  test('room parts: a wall moved into a room divides it, one that bounded it takes it along, and the room is named with its long name (P-937)', async (assert) => {
    await ai();
    const parts = D.require('data/room-parts'); const p = plan(); const known = new Map();
    const loose = wall(6, 10, 2, 4.4, 0.1); p.axes.push(loose.axis); p.outlines.push(loose.outline); p.outlines.find((o) => o.id === 10).called = 'Kök';
    const of = (ops, taken = 0, list = known) => parts.offers(ops, () => p, [p], list, taken).map((x) => [x.id, x.name, x.n]);
    const into = { tool: 'transform_elements', ids: [6], dx: -10.2, dy: 0, dz: 0 };
    assert.deepEqual(of([into]), [[10, '101 Kök', 2]]);
    assert.deepEqual(of([into], 1), [[10, '101 Kök', 2]], 'also when the preview has moved it');
    assert.deepEqual(of([]), [], 'and not when the step is undone');
    assert.deepEqual(of([{ tool: 'transform_elements', ids: ['g5'], dx: -0.5, dy: 0, dz: 0 }]), [], 'the wall between the rooms takes them along');
    assert.deepEqual(of([{ tool: 'transform_elements', ids: [6], dx: 0, dy: 8, dz: 0 }]), [], 'moved outside');
    const stub = wall(7, 0, 2, 2, 0.1); p.axes.push(stub.axis); p.outlines.push(stub.outline);
    assert.deepEqual(of([{ tool: 'edit_element', id: 7, end: [4, 2.05] }]), [[10, '101 Kök', 2]], 'a wall that stood free is drawn out to the other side');
    assert.deepEqual(of([{ tool: 'edit_element', id: 7, end: [3, 2.05] }]), []);
  }, 30000);

  test('room parts: rooms that a wall moved away no longer parts are offered to be joined before the preview (P-1211)', async (assert) => {
    await ai();
    const parts = D.require('data/room-parts'); const known = new Map(); let p = plan();
    const of = (/** @type {any[]} */ ops, had = 0) => parts.offers(ops, () => p, [p], known, had).map((x) => (x.kind === 'split' ? ['split', x.id] : ['join', ...x.ids]));
    const move = (/** @type {number} */ dx, /** @type {number} */ dy) => ({ tool: 'transform_elements', ids: ['g5'], dx, dy, dz: 0 });
    const out = move(10, 0); const both = [['join', 10, 11]];
    assert.deepEqual(of([out]), both, 'moved out of the house');
    assert.deepEqual(of([out, move(-10, 0)]), [], 'and back again');
    assert.deepEqual(of([out, draw([4.05, 0], [4.05, 5])]), [], 'another wall drawn where it stood');
    assert.deepEqual(of([out, { tool: 'join_spaces', ids: [10, 11] }]), [], 'taken');
    assert.deepEqual(of([move(0, 0.3)]), [], 'less than a door open');
    assert.deepEqual(of([move(0, 1.2)]), both, 'a door open');
    assert.deepEqual(of([{ tool: 'edit_element', id: 5, end: [4.05, 3] }]), both, 'drawn in at one end');
    assert.deepEqual(of([move(1.5, 0)]), [], 'moved into the one room it takes them both along');
    assert.deepEqual(of([{ tool: 'rotate_elements', ids: [5], angle: 90, about: [4.05, 0] }]).filter((x) => x[0] === 'join'), both, 'turned from between them');
    assert.deepEqual(of([move(0.05, 0)]), []);
    of([out]); p = Object.assign({}, p, { axes: p.axes.filter((a) => a.id !== 5).concat([Object.assign({}, p.axes[4], { pts: [[14.05, 0], [14.05, 5]] })]), outlines: p.outlines.filter((o) => o.id !== 5) });
    assert.deepEqual(of([out, { tool: 'transform_elements', ids: [1], dx: 0, dy: 0, dz: 1 }], 1), both, 'the preview has it, and the offer stands');
  }, 30000);

  test('room parts: a room chosen is divided by the walls that stand in it, or joined with the one no wall parts it from (P-937)', async (assert) => {
    await ai();
    const { ofRoom } = D.require('data/room-parts'); const without = (id) => { const p = plan(); return Object.assign(p, { axes: p.axes.filter((a) => a.id !== id), outlines: p.outlines.filter((o) => o.id !== id) }); };
    const none = { split: null, join: null };
    assert.deepEqual([ofRoom(plan(), 10), ofRoom(plan(), 11), ofRoom(plan(), 1)], [none, none, none], 'rooms as they should be');
    const p = plan(); const w = wall(6, 0, 2, 4, 0.1); p.axes.push(w.axis); p.outlines.push(w.outline);
    assert.deepEqual([ofRoom(p, 10), ofRoom(p, 11)], [{ split: { id: 10, name: '101', n: 2 }, join: null }, none]);
    assert.deepEqual(ofRoom(without(5), 11), { split: null, join: { ids: [11, 10], names: ['102', '101'] } }, 'the wall between them is gone');
    const line = without(5); line.lines = [{ id: 8, guid: 'g8', pts: [[4.05, 0], [4.05, 5]] }]; assert.deepEqual(ofRoom(line, 10), none, 'a room separation line parts them'); line.lines[0].pts = /** @type {any} */ (null); assert.deepEqual(ofRoom(line, 10), none, 'also one whose place is not read');
    const cut = plan(); cut.lines = [{ id: 8, guid: 'g8', pts: [[0, 2], [4, 2]] }]; assert.deepEqual(ofRoom(cut, 10).split, { id: 10, name: '101', n: 2 }, 'and one across a room divides it');
    const glass = without(5); glass.outlines.push({ id: 8, type: 'IfcPlate', rings: square(4.03, 0, 0.04, 5) }); assert.deepEqual(ofRoom(glass, 10), none, 'and panes of glass');
    const door = without(5); const half = wall(5, 4, 0, 0.1, 4.6); door.axes.push(half.axis); door.outlines.push(half.outline); assert.deepEqual(ofRoom(door, 10), none, 'less than a door open');
    assert.deepEqual(ofRoom(Object.assign(without(5), { unread: { IfcWall: 1 } }), 10), none, 'a wall the plan does not place may stand there');
    const gross = plan(); gross.outlines.push({ id: 12, type: 'IfcSpace', name: 'BTA', rings: square(-0.2, -0.2, 7.5, 5.4) }); assert.deepEqual([ofRoom(gross, 12), ofRoom(gross, 10)], [none, none], 'a storey\'s gross area');
    // The button of the room chosen, gone once the step is there.
    await D.ensure(['bearbeta'], () => true); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('chosen'); const { t } = D.require('ui/i18n');
    const host = document.createElement('div'); document.body.append(host);
    const show = (plans, id) => { const el = D.require('ui/bearbeta/chosen-offers').part({ id, type: 'IfcSpace' }, plans, cs.ops, (name, args) => writeTools.call(cs, name, args)); host.replaceChildren(...(el ? [el] : [])); return el; };
    try {
      show([p], 10);
      assert.equal(/** @type {any} */ (host.querySelector('p')).textContent, t('model.rooms.split', { n: '2' })); /** @type {any} */ (host.querySelector('[data-model-room-offer-take] button')).click();
      assert.deepEqual([cs.ops[0].tool, cs.ops[0].id, show([p], 10)], ['split_space', 10, null]); cs.ops.length = 0;
      show([without(5)], 10); /** @type {any} */ (host.querySelector('[data-model-room-offer-take] button')).click(); assert.deepEqual([cs.ops[0].tool, cs.ops[0].ids, show([without(5)], 11)], ['join_spaces', [10, 11], null]);
    } finally { host.remove(); }
  }, 30000);

  test('room parts: the plan of a file has its room separation lines, and the rooms on both sides of one stay two (P-937)', async (assert) => {
    await ai(); const { ofRoom } = D.require('data/room-parts'); const whole = D.require('tests/fixtures/drawing-house').ifcText({});
    // The house without the wall between its two rooms, and then with a line where it stood.
    const text = whole.replace(/#\d+=IFCWALL\([^;]*'V5'[^;]*;\n/, ''); const [, storey, place] = /** @type {any} */ (text.match(/#(\d+)=IFCBUILDINGSTOREY\([^;]*'Plan 1',\$,\$,#(\d+)/)); const at = text.lastIndexOf('ENDSEC;');
    const line = ['9001=IFCCARTESIANPOINT((0.,0.))', '9002=IFCCARTESIANPOINT((0.,8.))', '9003=IFCPOLYLINE((#9001,#9002))', "9004=IFCSHAPEREPRESENTATION($,'Axis','Curve2D',(#9003))", '9005=IFCPRODUCTDEFINITIONSHAPE($,$,(#9004))', '9006=IFCCARTESIANPOINT((6.05,0.,0.))',
      '9007=IFCAXIS2PLACEMENT3D(#9006,$,$)', `9008=IFCLOCALPLACEMENT(#${place},#9007)`, "9009=IFCVIRTUALELEMENT('0Linjen000000000000001',$,'L',$,$,#9008,#9005,$)", `9010=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Linjen000000000000002',$,$,$,(#9009),#${storey})`].map((x) => '#' + x + ';\n').join('');
    const read = async (/** @type {string} */ x) => (await D.require('data/ifc-step').plan(new TextEncoder().encode(x))).storeys[0]; const open = await read(text); const lined = await read(text.slice(0, at) + line + text.slice(at));
    const id = open.outlines.find((/** @type {any} */ o) => o.type === 'IfcSpace').id;
    assert.deepEqual([ofRoom(await read(whole), id), ofRoom(open, id).join.names], [{ split: null, join: null }, ['1 Kök', '2 Sovrum']]);
    assert.deepEqual([lined.lines.map((/** @type {any} */ x) => x.pts), ofRoom(lined, id)], [[[[6.05, 0], [6.05, 8]]], { split: null, join: null }]);
  }, 60000);

  test('room parts: split_space and join_spaces are checked where they are written and said in words', async (assert) => {
    await ai();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('rooms'); const call = (name, args) => writeTools.call(cs, name, args);
    assert.ok(call('split_space', { id: 10, rooms: [] }).error, 'an empty list says nothing');
    assert.ok(call('split_space', { id: 10, rooms: [{ number: '103' }, { number: '103' }] }).error, 'a number twice');
    assert.ok(call('split_space', { id: 10, rooms: [{ nummer: '103' }] }).error, 'an unknown field');
    assert.ok(call('join_spaces', { ids: [10] }).error, 'one room is not two');
    assert.ok(call('join_spaces', { ids: [10, 10] }).error, 'nor is the same one twice');
    assert.ok(!call('split_space', { id: 10, rooms: [{ number: '103', name: 'Hall' }] }).error);
    assert.equal(cs.ops[0].refs.length, 1, 'a ref for the room listed');
    assert.ok(!call('join_spaces', { ids: [10, 11] }).error);
    const said = cs.ops.map((op) => writeTools.describe(op));
    assert.ok(said[0].includes('103') && said[0].includes('Hall'), said[0]);
    assert.ok(said[1].includes('10') && said[1].includes('11') && !said[1].includes('ai.change'), said[1]);
    assert.ok(!writeTools.DELETES.includes('join_spaces'), 'the room that stays keeps the others\' area, as when walls are merged');
  }, 30000);
})();
