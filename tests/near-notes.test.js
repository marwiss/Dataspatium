// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The word after a step that leaves something almost done (P-998): walls that nearly meet or do not close (data/near-walls), shapes
 * beside their neighbour's boundary (data/near-shapes), and the lines with their buttons (ui/bearbeta/near-notes).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  const wall = (ref, start, end) => ({ tool: 'create_wall', ref, storey: 'Plan 1', start, end, thickness: 0.2 });
  const area = (c) => ({ type: 'Polygon', coordinates: [c.concat([c[0]])] });
  const line = (coordinates) => ({ type: 'LineString', coordinates });

  test('near notes: a wall just short of another, a corner that both must reach, a row that does not close, and what is no mistake (P-998)', async (assert) => {
    await ready(); const near = D.require('data/near-walls'); const follow = D.require('data/wall-follow');
    const of = (ops, plan = null) => near.find(follow.wallsOf(plan, ops), (w) => !w.from || w.pts.some((p, i) => p[0] !== w.from[i][0] || p[1] !== w.from[i][1]));
    const [short] = of([wall('a', [0, 0], [5, 0]), wall('b', [2, 3], [2, 0.35])]);
    assert.deepEqual([short.kind, short.gap, short.steps], ['near', 0.25, [{ tool: 'edit_element', args: { id: 'b', end: [2, 0] } }]]);
    const [corner] = of([wall('a', [0, 0], [4.75, 0]), wall('b', [5, 0.2], [5, 4])]);
    assert.deepEqual(corner.steps.map((s) => s.args), [{ id: 'a', end: [5, 0] }, { id: 'b', start: [5, 0] }], 'both to the corner');
    const three = [wall('a', [0, 0], [5, 0]), wall('b', [5, 0], [5, 4]), wall('c', [5, 4], [0, 4])];
    const [open] = of(three); assert.deepEqual([open.kind, open.gap, open.line], ['open', 4, [[0, 0], [0, 4]]]);
    assert.deepEqual(of(three.concat([wall('d', [0, 4], [0, 0])])), [], 'closed');
    assert.deepEqual(of([wall('a', [0, 0], [5, 0]), wall('b', [0, 0.45], [5, 0.45])]), [], 'two walls beside each other');
    const plan = { axes: [{ id: 1, guid: 'g1', type: 'IfcWall', name: 'V1', pts: [[0, 0], [5, 0]] }, { id: 2, guid: 'g2', type: 'IfcWall', name: 'V2', pts: [[2, 3], [2, 0.3]] }], outlines: [] };
    assert.deepEqual(of([], plan), [], 'what the file has is not the steps\'');
    // A wall whose body lies on one side of its line, as most programs write it: the next one ends against its inside.
    const inward = { axes: [{ id: 1, guid: 'g1', type: 'IfcWall', name: 'V1', pts: [[0, 0], [10, 0]] }, { id: 2, guid: 'g2', type: 'IfcWall', name: 'V2', pts: [[0, 7.65], [0, 0.35]] }], outlines: [{ id: 1, type: 'IfcWall', rings: [[[0, 0], [10, 0], [10, 0.35], [0, 0.35]]] }, { id: 2, type: 'IfcWall', rings: [[[0, 7.65], [0, 0.35], [0.35, 0.35], [0.35, 7.65]]] }] };
    assert.deepEqual(of([{ tool: 'edit_element', id: 1, end: [8.5, 0] }], inward), [], 'they meet');
    assert.equal(of([{ tool: 'transform_elements', ids: [2], dx: 0.5, dy: 0 }], plan).length, 1, 'a wall moved is');
    return 'ok';
  }, 30000);

  test('near notes: the line under the steps extends the wall, draws the one that lacks, and is let be (P-998)', async (assert) => {
    await ready(); const notes = D.require('ui/bearbeta/near-notes'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build'); let refused = ''; const p = { name: 'Plan 1', axes: [], outlines: [] };
    const host = document.createElement('div'); document.body.appendChild(host);
    const part = notes.walls({ scope: 'prov|', plans: () => ({ of: () => p, all: [p] }), taken: () => ({ steps: 0, report: null }), add: (name, args) => (refused ? { error: 'prov G470' } : writeTools.call(cs, name, args)), again: () => draw() });
    const draw = () => { const el = part(cs.ops); host.replaceChildren(...(el ? [el] : [])); return el; };
    const { t } = D.require('ui/i18n'); const said = (kind) => host.querySelector(`[data-near-note="${kind}"]`).textContent; const both = (kind) => said(kind).includes(t(`near.${kind === 'near' ? 'wall' : 'open'}.both`, { m: '|' }).split('|')[0]);
    const add = (start, end, name = null) => { const got = writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start, end, thickness: 0.2, height: 2.7, name, type: null }, { by: 'hand' }); assert.ok(!got.error, got.error); };
    const press = (sel) => { const el = /** @type {any} */ (host.querySelector(sel)); (el.querySelector('button') || el).click(); };
    try {
      add([0, 0], [5, 0]); assert.equal(draw(), null, 'nothing to say of one wall');
      add([5, 0.35], [5, 4], D.require('ui/thing-words').classWord('IfcWall')); draw(); assert.equal(host.querySelectorAll('[data-near-note="near"]').length, 1); assert.ok(both('near'), 'neither has a name of its own (G472): ' + said('near'));
      press('[data-near-fix]'); assert.equal(draw(), null, 'the wall is brought there, and nothing is left to say');
      add([5, 4], [0, 4]); draw(); assert.ok(host.querySelector('[data-near-note="open"]'), 'three walls in a row'); assert.ok(both('open'), said('open')); press('[data-near-fix]');
      const last = cs.ops[cs.ops.length - 1]; assert.deepEqual([last.tool, last.start, last.end, last.height, last.storey], ['create_wall', [0, 0], [0, 4], 2.7, 'Plan 1']); assert.equal(draw(), null);
      add([2, 3], [2, 0.3], 'Gaveln'); draw(); assert.ok(said('near').includes('Gaveln') && said('near').includes(t('near.wall.one')) && !both('near'), said('near')); press('[data-near-leave]'); assert.equal(host.childElementCount, 0, 'let be');
      // A step that is refused says so (G470).
      refused = 'no'; add([20, 0], [25, 0]); add([25, 0.35], [25, 4]); draw(); press('[data-near-note="near"] [data-near-fix]'); assert.ok([...document.querySelectorAll('.dm-toast')].some((x) => x.textContent.includes('prov G470')));
    } finally { host.remove(); }
    return 'ok';
  }, 60000);

  test('near notes: an area follows its neighbour, a line reaches another and closes, and shapes that cross or fit are left alone (P-998)', async (assert) => {
    await ready(); const near = D.require('data/near-shapes'); const of = (own, list, options) => near.find(own, list.map((geometry, i) => ({ key: String(i), name: 'n' + i, geometry })), options);
    const own = area([[0, 0], [100, 0], [100, 50], [0, 50]]); const beside = area([[100.6, 0], [200, 0], [200, 50], [100.4, 50], [100.5, 25]]);
    const [gap] = of(own, [beside]); assert.deepEqual([gap.kind, gap.name, Math.round(gap.gap * 10)], ['area', 'n0', 6]);
    assert.deepEqual(gap.geometry.coordinates[0], [[0, 0], [100.6, 0], [100.5, 25], [100.4, 50], [0, 50], [0, 0]]); assert.deepEqual(of(gap.geometry, [beside]), [], 'nothing left');
    assert.deepEqual(of(own, [area([[100, 0], [200, 0], [200, 50], [100, 50]]), area([[50, -20], [90, -20], [90, 80], [50, 80]])]), [], 'one that fits and one that crosses');
    assert.deepEqual(of(line([[0, 0], [100, 0]]), [line([[100.5, -10], [100.5, 10]])]).map((x) => [x.kind, x.geometry.coordinates[1]]), [['line', [100.5, 0]]]);
    const [ring] = of(line([[0, 0], [100, 0], [100, 100], [0, 0.5]]), []); assert.deepEqual([ring.kind, ring.gap, ring.geometry.coordinates[3]], ['closed', 0.5, [0, 0]]);
    assert.equal(Math.round(of(own, [beside], { unit: 0.5 })[0].gap * 10), 3, 'in metres, whatever the plane\'s unit');
    // An edge a little slanted against the neighbour's, one end within reach and the other just beyond: it goes whole, and no wedge is left (G468).
    const small = area([[0, 0], [10, 0], [10, 8], [0, 8]]); const slant = area([[10.18, 0], [20, 0], [20, 8], [10.24, 8]]);
    const [wedge] = of(small, [slant]); assert.deepEqual([wedge.kind, Math.round(wedge.gap * 100)], ['area', 24]); assert.deepEqual(wedge.geometry.coordinates[0], [[0, 0], [10.18, 0], [10.24, 8], [0, 8], [0, 0]]); assert.deepEqual(of(wedge.geometry, [slant]), [], 'nothing left');
    assert.deepEqual(of(small, [area([[10, 0], [20, 0], [20, 8], [10.7, 8]])]), [], 'one that goes off at an angle is left alone');
    let saved = null; const el = D.require('ui/bearbeta/near-notes').shapes([gap], { scope: 'prov2|', again() {}, save: (g) => { saved = g; } }); document.body.appendChild(el);
    try { const fix = el.querySelector('[data-near-fix]'); (fix.querySelector('button') || fix).click(); assert.equal(saved, gap.geometry); assert.ok(String(el.textContent).includes('n0')); } finally { el.remove(); }
    return 'ok';
  }, 30000);

  test('near notes: a slab just short of another, and a room left open where its wall was deleted or cut short (P-1108)', async (assert) => {
    await ready(); const near = D.require('data/near-floors'); const follow = D.require('data/wall-follow');
    const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const slab = (id, ring) => ({ id, guid: 'g' + id, type: 'IfcSlab', name: 'B' + id, rings: [ring] });
    const make = (ref, outline) => ({ tool: 'create_slab', ref, storey: 'Plan 1', outline, thickness: 0.2 });
    const plan = { name: 'Plan 1', axes: [], outlines: [slab(1, box(0, 0, 5, 4))] };
    const [short] = near.slabs([make('n1', box(5.2, 0, 9, 4))], plan); assert.deepEqual([short.to, short.other, short.gap], ['n1', 'B1', 0.2]);
    assert.deepEqual(near.slabs([make('n1', short.outline)], plan), [], 'nothing left once it reaches');
    assert.deepEqual(near.slabs([make('n1', box(5, 0, 9, 4))], plan), [], 'side by side'); assert.deepEqual(near.slabs([make('n1', box(6, 0, 9, 4))], plan), [], 'far away'); assert.deepEqual(near.slabs([make('n1', box(0, 0, 4.9, 4))], plan), [], 'one upon the other');
    assert.deepEqual(near.slabs([], { name: 'Plan 1', outlines: [slab(1, box(0, 0, 5, 4)), slab(2, box(5.2, 0, 9, 4))] }), [], 'what the file has is not the steps\'');
    // One room, 5 by 4 m inside its four walls; nothing outside.
    const wall = (id, pts) => ({ id, guid: 'g' + id, type: 'IfcWall', name: 'V' + id, pts, thickness: 0.2 }); const lines = [[[0, 0], [5, 0]], [[5, 0], [5, 4]], [[5, 4], [0, 4]], [[0, 4], [0, 0]]];
    const walled = { name: 'Plan 1', axes: lines.map((p, i) => wall(i + 1, p)), outlines: [{ id: 9, guid: 'g9', type: 'IfcSpace', name: '101', rings: [box(0.1, 0.1, 4.9, 3.9)] }].concat(lines.map((p, i) => { const xs = p.map((q) => q[0]); const ys = p.map((q) => q[1]); return { id: i + 1, guid: 'g' + (i + 1), type: 'IfcWall', name: 'V' + (i + 1), rings: [box(Math.min(...xs) - 0.1, Math.min(...ys) - 0.1, Math.max(...xs) + 0.1, Math.max(...ys) + 0.1)] }; })) };
    const rooms = (ops) => near.rooms(ops, walled, follow.wallsOf(walled, ops)); const gone = { tool: 'delete_elements', ids: [2] };
    assert.deepEqual(rooms([]), []); const [open] = rooms([gone]); assert.deepEqual([open.name, open.line, open.ops], ['101', [[5, 0], [5, 4]], [gone]]);
    assert.deepEqual(rooms([gone, { tool: 'create_separation_line', storey: 'Plan 1', start: open.line[0], end: open.line[1] }]), [], 'closed with a line');
    assert.deepEqual(rooms([{ tool: 'edit_element', id: 2, end: [5, 3] }, { tool: 'create_wall', ref: 'bent', storey: 'Plan 1', start: [5, 3], through: [5.3, 3.7], end: [6, 4], thickness: 0.2 }]), [], 'a rounded corner closes it');
    // The east wall moved in, and the two beside it cut to it: the room is whole (G471). Cut without it, the room is open.
    const cuts = [{ tool: 'edit_element', id: 1, end: [4, 0] }, { tool: 'edit_element', id: 3, start: [4, 4] }]; const inward = { tool: 'transform_elements', ids: [2], dx: -1, dy: 0 };
    assert.equal(rooms(cuts).length, 2, 'cut alone'); assert.deepEqual(rooms([inward].concat(cuts)), [], 'moved and followed');
    // With a room on the other side it has grown there, and the wall cut leaves that one open.
    const two = Object.assign({}, walled, { outlines: walled.outlines.concat([{ id: 10, guid: 'g10', type: 'IfcSpace', name: '102', rings: [box(5.1, 0.1, 8, 3.9)] }]) }); const all = [inward].concat(cuts);
    assert.deepEqual(near.rooms(all, two, follow.wallsOf(two, all)).map((x) => x.name), ['102', '102']);
    const [cut] = rooms([{ tool: 'edit_element', id: 2, end: [5, 2] }]); assert.deepEqual([cut.name, cut.line], ['101', [[5, 2], [5, 4]]]);
    return 'ok';
  }, 30000);

  test('near notes: the lines under the steps bring a slab to the other and draw a room separation line where a wall went (P-1108)', async (assert) => {
    await ready(); const notes = D.require('ui/bearbeta/near-notes'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const plan = { name: 'Plan 1', axes: [{ id: 2, guid: 'g2', type: 'IfcWall', name: 'V2', pts: [[5, 0], [5, 4]], thickness: 0.2 }], outlines: [{ id: 1, guid: 'g1', type: 'IfcSlab', name: 'Bjälklag 1', rings: [box(0, 0, 5, 4)] }, { id: 9, guid: 'g9', type: 'IfcSpace', name: '101', rings: [box(0.1, 0.1, 4.9, 3.9)] }, { id: 2, guid: 'g2', type: 'IfcWall', name: 'V2', rings: [box(4.9, 0, 5.1, 4)] }] };
    const host = document.createElement('div'); document.body.appendChild(host); let steps = 0;
    const part = notes.floors({ scope: 'prov3|', plans: () => ({ of: () => plan, all: [plan] }), taken: () => ({ steps, report: null }), add: (name, args) => { const got = writeTools.call(cs, name, args); assert.ok(!got.error, got.error); }, again: () => draw() });
    const draw = () => { const el = part(cs.ops); host.replaceChildren(...(el ? [el] : [])); return el; };
    const press = (sel) => { const el = /** @type {any} */ (host.querySelector(sel)); (el.querySelector('button') || el).click(); };
    try {
      assert.equal(draw(), null, 'nothing without a step');
      const made = writeTools.call(cs, 'create_slab', { storey: 'Plan 1', outline: box(5.2, 0, 9, 4), thickness: 0.2, top: null, holes: null, name: null, type: null }); assert.ok(!made.error, made.error);
      const gone = writeTools.call(cs, 'delete_elements', { ids: [2], confirm: true }); assert.ok(!gone.error, gone.error); draw();
      assert.deepEqual([...host.querySelectorAll('[data-near-note]')].map((x) => x.getAttribute('data-near-note')), ['slab', 'room']);
      press('[data-near-note="slab"] [data-near-fix]'); const edit = cs.ops[cs.ops.length - 1]; assert.deepEqual([edit.tool, Math.min(...edit.outline.map((q) => q[0]))], ['edit_element', 5]);
      draw(); assert.equal(host.querySelectorAll('[data-near-note]').length, 1, 'the room is left');
      press('[data-near-fix]'); const line = cs.ops[cs.ops.length - 1]; assert.deepEqual([line.tool, line.storey, line.start, line.end], ['create_separation_line', 'Plan 1', [5, 0], [5, 4]]); assert.equal(draw(), null);
    } finally { host.remove(); }
    return 'ok';
  }, 60000);
})();
