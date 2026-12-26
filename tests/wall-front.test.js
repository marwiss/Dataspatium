// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a wall edited face-on (P-921, ui/bearbeta/wall-front): what is read of it, what does not go, the steps in their order,
 * dragging in the drawing from both sides, the table, and the way from Ändra into the change set.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  /** The drawing house's south wall, ten metres with a door and a window, as Python and the plan read it. */
  async function south(/** @type {any} */ more = {}) {
    await ready();
    const st = (await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText({ arc: true })))).storeys[0];
    const id = st.outlines.find((/** @type {any} */ x) => x.name === 'V1').id;
    const parameters = Object.assign({ id, kind: 'wall', name: 'V1', start: [0, 0], end: [10, 0], thickness: 0.35, height: 2.6, base: 0, type: null }, more);
    return { st, id, parameters, wall: D.require('ui/bearbeta/wall-front').read(st, parameters) };
  }
  const hole = (/** @type {any} */ x) => [x.kind, x.offset, x.sill, x.width, x.height];
  const near = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3);

  test('wall face-on: the wall with its door and window as the file has them, and which walls cannot be shown (P-921)', async (assert) => {
    const { st, id, wall, parameters } = await south(); const { read, waiting } = D.require('ui/bearbeta/wall-front');
    assert.deepEqual([wall.no, wall.from, wall.to, wall.height, wall.low, wall.flip], ['', 0, 10, 2.6, 0, false]);
    assert.deepEqual(wall.holes.map(hole), [['door', 1, 0, 0.9, 2.1], ['window', 7, 0.9, 1.2, 1.2]]);
    const more = (/** @type {any} */ x) => read(st, Object.assign({}, parameters, x));
    assert.deepEqual([more({ slant: 5 }).no, more({ through: [5, 1] }).no, more({ id: 999999 }).no, read(null, parameters).no], ['form', 'form', 'plan', 'plan']);
    // A foot 0.2 over the wall's own placement: the openings are held from the foot.
    const raised = more({ base: 0.2, height: 2.4 }); assert.deepEqual([raised.low, raised.holes[1].sill], [0.2, 0.7]);
    // Steps that wait: those that say the height and the openings' measures are counted in, what else is said of the wall stops it (P-1106).
    const after = (/** @type {any[]} */ ...ops) => { const got = waiting(ops, raised); return got && [got.height, ...got.holes.map(hole)]; };
    const [door, window] = raised.holes; assert.deepEqual(after({ tool: 'edit_element', id: 1, height: 9 }, { tool: 'create_wall' }, { tool: 'assign', ids: [id], material: 'x' }), [2.4, hole(door), hole(window)]);
    assert.deepEqual(after({ tool: 'edit_element', id: raised.guid, height: 3, name: 'S', offset: null }, { tool: 'edit_element', id: window.fill[0], offset: 5, sill: 1.2 }, { tool: 'create_opening', ref: 'new-1', wall_id: id, offset: 3, width: 1, height: 2, sill: 0.2, fill: 'door' }),
      [3, hole(door), ['window', 5, 1, 1.2, 1.2], ['door', 3, 0, 1, 2]], 'the height, a window by its own id and a new door');
    assert.deepEqual(after({ tool: 'delete_elements', ids: [door.id] }, { tool: 'delete_elements', ids: [window.fill[0]] }), [2.4, ['', ...hole(window).slice(1)]], 'an opening taken with its door, and a window from its opening');
    assert.deepEqual([after({ tool: 'extend_walls', ids: [id] }), after({ tool: 'edit_element', id, start: [0, 1] }), after({ tool: 'create_opening', ref: 'new-1', wall_id: id, type: 'T', fill: 'door', width: null, height: null }), after({ tool: 'delete_elements', ids: [id] })], [null, null, null, null]);
    assert.deepEqual([wall.holes.length, raised.holes.length], [2, 2], 'what was read stands');
  });

  test('wall face-on: what does not go is said, and what stood so before is let be (P-921)', async (assert) => {
    const { wall } = await south(); const { wrongOf } = D.require('ui/bearbeta/wall-front');
    const now = (/** @type {(st: any) => void} */ change) => { const st = { height: wall.height, holes: wall.holes.map((/** @type {any} */ x) => Object.assign({}, x)) }; change(st); return wrongOf(wall, st); };
    assert.equal(now(() => {}), null);
    assert.deepEqual([now((s) => { s.height = NaN; }), now((s) => { s.holes[1].width = 0; }), now((s) => { s.holes[1].offset = 9; }), now((s) => { s.holes[1].sill = -0.1; }), now((s) => { s.holes[1].sill = 1.5; }), now((s) => { s.height = 2; }), now((s) => { s.holes[1].offset = 1.5; })],
      [{ key: 'height', i: -1 }, { key: 'number', i: 1 }, { key: 'beyond', i: 1 }, { key: 'beyond', i: 1 }, { key: 'over', i: 1 }, { key: 'over', i: 0 }, { key: 'meet', i: 1, j: 0 }]);
    const odd = Object.assign({}, wall, { holes: wall.holes.map((/** @type {any} */ x) => Object.assign({}, x, { sill: -0.1, offset: 1 })) }); assert.equal(wrongOf(odd, { height: wall.height, holes: odd.holes.map((/** @type {any} */ x) => Object.assign({}, x)) }), null);
  });

  test('wall face-on: only what differs becomes steps, the wall raised first and lowered last (P-921)', async (assert) => {
    const { wall, id } = await south({ base: 0.2, height: 2.4 }); const { stepsOf, placeFor } = D.require('ui/bearbeta/wall-front'); const [door, window] = wall.holes;
    const st = (/** @type {number} */ height, /** @type {any} */ more, /** @type {any[]} */ extra = []) => ({ height, holes: [door, Object.assign({}, window, more), ...extra] });
    assert.deepEqual(stepsOf(wall, st(2.4, {})), []);
    assert.deepEqual(stepsOf(wall, st(3, { sill: 1, offset: 5 }, [{ id: null, kind: '', offset: 3, width: 1, height: 2, sill: 0 }])).map((/** @type {any} */ x) => [x.tool, x.args]),
      [['edit_element', { id, height: 3 }], ['edit_element', { id: window.id, offset: 5, sill: 1.2 }], ['create_opening', { wall_id: id, offset: 3, sill: 0.2, width: 1, height: 2, fill: null }]], 'the foot is added to the sill');
    assert.deepEqual(stepsOf(wall, st(2.2, { width: 1 })).map((/** @type {any} */ x) => x.args), [{ id: window.id, width: 1 }, { id, height: 2.2 }]);
    assert.deepEqual([placeFor(wall, wall.holes, { width: 0.9, height: 2.1, sill: 0 }), placeFor(wall, [Object.assign({}, window, { offset: 0, width: 9.5 })], { width: 0.9, height: 2.1, sill: 0 })], [4.55, null]);
    assert.equal(placeFor(wall, [Object.assign({}, window, { offset: 4.2, width: 2 })], { width: 0.9, height: 2.1, sill: 0 }), 3.2, 'beside what stands in the middle');
    // One taken away goes first, and a new door of a type has the type's measures (P-1106).
    assert.deepEqual(stepsOf(wall, { height: 2.4, holes: [window, { id: null, kind: 'door', type: 'TYPE', offset: 1, width: 1, height: 2, sill: 0 }] }).map((/** @type {any} */ x) => [x.tool, x.args]),
      [['delete_elements', { ids: [door.id], confirm: true }], ['create_opening', { wall_id: id, offset: 1, sill: 0.2, width: null, height: null, fill: 'door', type: 'TYPE' }]]);
  });

  test('wall face-on: a wall cut under a gable roof is drawn so, a recess is shown, and an opening over the slope is said (P-1106)', async (assert) => {
    await ready(); const front = D.require('ui/bearbeta/wall-front'); const step = D.require('data/ifc-step');
    const st = (await step.plan(new TextEncoder().encode(D.require('tests/fixtures/plan-house').house))).storeys.find((/** @type {any} */ x) => x.outlines.some((/** @type {any} */ y) => y.cuts));
    const body = st.outlines.find((/** @type {any} */ x) => x.cuts); assert.equal(body.cuts.length, 2); assert.ok(body.cuts.every((/** @type {any} */ c) => c.up[2] > 0.8), JSON.stringify(body.cuts));
    const wall = front.read(st, { id: body.id, name: body.name, start: [0, 0], end: [6, 0], height: 6, base: 0 }); assert.equal(wall.no, '');
    const edge = front.edgeOf(wall, 6); assert.equal(edge.length, 3, JSON.stringify(edge));
    const [a, ridge, b] = edge; assert.ok(ridge[1] > a[1] + 1 && Math.abs(a[1] - b[1]) < 0.4 && Math.abs((ridge[1] - a[1]) / (ridge[0] - a[0]) - Math.tan(Math.PI / 6)) < 0.01, 'thirty degrees up to the ridge: ' + JSON.stringify(edge));
    const low = front.edgeOf(wall, 3); assert.equal(low.length, 4, 'level at another height, with the cut kept beside it (P-2169): ' + JSON.stringify(low));
    assert.deepEqual([low[1][1], low[2][1], low[0][1] < 3, low[3][1] < 3], [3, 3, true, true]); assert.deepEqual(front.edgeOf(Object.assign({}, wall, { cuts: [] }), 5), [[wall.from, 5], [wall.to, 5]], 'without the cut');
    const fitted = Object.assign({}, wall, { height: ridge[1], holes: [] }); const at = (/** @type {number} */ height) => front.wrongOf(fitted, { height, holes: [] });
    assert.deepEqual([at(3), at(ridge[1]), at(6)], [null, null, { key: 'cut', i: -1 }], 'no higher than the cut leaves room for');
    assert.deepEqual(front.stepsOf(fitted, { height: 3, holes: [] }), [{ tool: 'edit_element', args: { id: body.id, height: 3 } }]);
    assert.deepEqual(front.waiting([{ tool: 'edit_element', id: body.id, height: 3 }], fitted).cuts.length, 2); assert.deepEqual(front.waiting([{ tool: 'edit_element', id: body.id, uncut: true }], fitted).cuts, []);
    const loose = front.create(fitted, 6); assert.ok(loose.node.querySelector('[data-wall-front-error]').textContent.includes(String(D.require('ui/i18n').formatNumber(Math.floor(ridge[1] * 1000) / 1000)))); /** @type {any} */ (loose.node.querySelector('[data-wall-front="uncut"]')).click();
    assert.deepEqual(loose.result(), [{ tool: 'edit_element', args: { id: body.id, height: 6, uncut: true } }]);
    const one = (/** @type {number} */ offset) => front.wrongOf(Object.assign({}, wall, { holes: [] }), { height: 6, holes: [{ id: null, kind: '', offset, width: 0.4, height: 0.5, sill: ridge[1] - 0.9 }] });
    assert.deepEqual([one(ridge[0] - 0.2), one(wall.from)], [null, { key: 'over', i: 0 }]);
    const f = front.create(wall); assert.ok(f.node.querySelector('[data-wall-front-cut]')); assert.equal(f.node.querySelector('polyline').getAttribute('points').split(' ').length, 3);
    // A recess in a wall of its own, apart from the openings through it.
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'urtag.ifc' }); const w = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place(0, 0, 0)},#${m.box(8, 0.2, 2.5)},$,$)`); m.contain(m.storeys[0], [w]);
    const o = m.add(`IFCOPENINGELEMENT('${m.G()}',$,'Urtag',$,$,#${m.place(5, 0, 0)},#${m.box(1, 0.1, 1)},$,.RECESS.)`); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${w},#${o})`);
    const plan = (await step.plan(new TextEncoder().encode(m.text()))).storeys[0]; assert.deepEqual([plan.voids.length, plan.recesses.map((/** @type {any} */ x) => x.id)], [0, [o]]);
    const got = front.read(plan, { id: w, name: 'Vägg', start: [0, 0], end: [8, 0], height: 2.5, base: 0 }); assert.deepEqual([got.holes.map((/** @type {any} */ x) => [x.id, x.kind, x.width, x.height]), got.cuts], [[[o, 'recess', 1, 1]], []]);
    const g = front.create(got); assert.ok(g.node.querySelector('.dm-sketch-hole.is-recess') && g.node.textContent.includes(t('wallfront.kind.recess')));
    return JSON.stringify(edge);
  });

  test('wall face-on: openings and the top edge are dragged, also seen from the other side, and the table follows (P-921)', async (assert) => {
    const types = [{ ref: 'TD', kind: 'door', name: 'Dörr 10×21', width: 1, height: 2 }, { ref: 'TU', kind: 'door', name: 'Modellens', width: null }, { ref: 'TW', kind: 'wall', name: 'Vägg' }];
    const { wall, id } = await south(); const f = D.require('ui/bearbeta/wall-front').create(wall, undefined, types); document.body.appendChild(f.node);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (f.node.querySelector(sel)); const cell = (/** @type {string} */ key) => q(`[data-wall-front-cell="${key}"]`); const press = (/** @type {string} */ key) => { const b = q(`[data-wall-front="${key}"]`); (b.querySelector('button') || b).click(); };
    const set = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change')); }; const shown = (/** @type {string} */ key) => Number(cell(key).value.replace(',', '.'));
    const drag = (/** @type {any} */ what, /** @type {number[]} */ from, /** @type {number[]} */ to) => { const [a, b] = [f.at(from[0], from[1]), f.at(to[0], to[1])]; f.grab(what, a[0], a[1]); f.drag(b[0], b[1]); f.drop(); };
    try {
      assert.equal(f.node.querySelectorAll('.dm-sketch-hole').length, 2); await assert.throws(() => f.result()); f.say('');
      drag(1, [7.5, 1.5], [5.52, 1.79]); assert.ok(near([f.state.holes[1].offset, f.state.holes[1].sill], [5, 1.2]), JSON.stringify(f.state.holes[1])); assert.ok(near([shown('left.1'), shown('sill.1')], [5, 1.2]));
      drag(0, [1.4, 1], [2.4, 1.5]); assert.ok(near([f.state.holes[0].offset, f.state.holes[0].sill], [2, 0]), 'a door stays on its sill');
      drag(0, [2.4, 1], [-5, 1]); assert.ok(near([f.state.holes[0].offset], [0]), 'and in the wall');
      // A value written and not left yet is taken in when a drag begins, and the drag goes on from it (G312).
      const wide = cell('width.1'); const was = f.state.holes[1].width; wide.value = '1,4'; wide.dispatchEvent(new Event('input')); drag(1, [5.5, 1.5], [5.7, 1.5]); assert.ok(near([f.state.holes[1].width, shown('width.1')], [1.4, 1.4]), 'the value written stays');
      set(cell('width.1'), String(was)); set(cell('left.1'), '5'); assert.ok(near([f.state.holes[1].offset, shown('width.1')], [5, was]));
      press('flip'); assert.ok(near([shown('left.0'), shown('left.1')], [9.1, 3.8]), 'from the other side'); const [p, r] = [f.at(0, 0), f.at(10, 0)]; assert.ok(p[0] > r[0]);
      drag(0, [0.4, 1], [1.4, 1]); assert.ok(near([f.state.holes[0].offset, shown('left.0')], [1, 8.1]));
      set(cell('left.1'), '3'); assert.ok(near([f.state.holes[1].offset], [5.8])); set(cell('width.1'), '1,5'); assert.ok(near([f.state.holes[1].offset, shown('left.1')], [5.5, 3]), 'its left side stays');
      press('flip'); drag('top', [5, 2.6], [5, 2.98]); assert.ok(near([f.state.height], [3]));
      press('add.window'); assert.equal(f.state.holes.length, 3); assert.ok(!q('[data-wall-front-type]'), 'no window types'); press('remove.2'); assert.equal(f.state.holes.length, 2);
      press('add.door'); set(cell('left.2'), '5,5'); assert.equal(q('[data-wall-front-error]').textContent, t('wallfront.err.meet', { name: '3. ' + t('wallfront.kind.door'), other: '2. ' + t('wallfront.kind.window') })); await assert.throws(() => f.result());
      set(cell('left.2'), 'x'); await assert.throws(() => f.result()); set(cell('left.2'), '3'); assert.equal(q('[data-wall-front-error]').hidden, true);
      assert.deepEqual(f.result().map((/** @type {any} */ x) => [x.tool, x.args.id || x.args.wall_id]), [['edit_element', id], ['edit_element', wall.holes[1].id], ['create_opening', id]], 'the door is back where it stood');
      // The new door takes a type: its measures are the type's, and are the core's to read where the list does not say them.
      const pick = (/** @type {string} */ v) => { const el = q('[data-wall-front-type="2"]'); el.value = v; el.dispatchEvent(new Event('change')); };
      pick('TD'); assert.deepEqual([f.state.holes[2].width, f.state.holes[2].height, shown('left.2'), cell('width.2').hasAttribute('disabled')], [1, 2, 3, true]);
      pick('TU'); assert.equal(cell('width.2').value, ''); const made = f.result()[2].args; assert.deepEqual([made.type, made.width, made.fill], ['TU', null, 'door']);
      pick(''); assert.ok(!cell('width.2').hasAttribute('disabled') && f.state.holes[2].width === 0.9);
      // The wall's own door goes with its opening.
      press('remove.0'); assert.deepEqual(f.result()[0], { tool: 'delete_elements', args: { ids: [wall.holes[0].id], confirm: true } });
    } finally { f.node.remove(); }
    return 'ok';
  });

  test('wall face-on: in a dialog on a phone the table scrolls by itself, and the rest stays in the box', async (assert) => {
    const { wall } = await south(); const f = D.require('ui/bearbeta/wall-front').create(wall); const box = document.createElement('div'); box.style.cssText = 'width: 300px; overflow: auto'; box.appendChild(f.node); document.body.appendChild(box);
    try {
      const own = f.node.querySelector('table').parentElement; assert.ok(own.scrollWidth > own.clientWidth, 'the table is wider than the box');
      assert.ok(box.scrollWidth <= box.clientWidth, `${box.scrollWidth} > ${box.clientWidth}`); const table = f.node.querySelector('table');
      // Safari makes room for the scrollbar under the table first when it draws, not in the layout that is asked for here: 103 of 116 px at once, 116 after the frame.
      const until = performance.now() + 1000; while (own.clientHeight < table.offsetHeight && performance.now() < until) await new Promise((r) => setTimeout(r, 20));
      assert.ok(own.clientHeight >= table.offsetHeight, `the whole table is seen on its height: ${own.clientHeight} of ${table.offsetHeight}`);
    } finally { box.remove(); }
    return 'ok';
  });

  test('wall face-on: Ändra opens it, its steps go into Ändringar with the fields, the steps that wait are counted in, and others refused (P-921, P-1106)', async (assert) => {
    const { st, id, parameters, wall } = await south(); const ifcOps = D.require('data/ifc-ops'); const front = D.require('ui/bearbeta/wall-front'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('change');
    const real = ifcOps.editInfoOf; const open = front.open; const given = /** @type {any[]} */ ([]); const done = /** @type {any[]} */ ([]);
    const waitFor = async (/** @type {() => any} */ is) => { for (let i = 0; i < 400; i++) { if (is()) return; await new Promise((resolve) => setTimeout(resolve, 20)); } throw new Error('waited too long'); };
    const editor = async (/** @type {any} */ params, /** @type {any} */ more = {}) => {
      ifcOps.editInfoOf = async () => ({ parameters: params, types: [], templates: [], description: '', tag: null, taggable: true });
      const ed = D.require('ui/bearbeta/element-edit').create(Object.assign({ datasetId: 'none', element: { id, typ: 'IfcWall', namn: 'V1' }, add: (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args), ops: () => cs.ops, plan: async () => st, onDone: (/** @type {number} */ n) => done.push(n) }, more));
      await waitFor(() => !ed.state.loading); return ed;
    };
    const button = (/** @type {any} */ ed) => ed.el.querySelector('[data-element-edit-front]'); const press = (/** @type {any} */ ed) => { const b = button(ed); (b.querySelector('button') || b).click(); };
    try {
      front.open = async (/** @type {any} */ w, /** @type {number} */ height) => { given.push([w.no, w.holes.length, height]); return [{ tool: 'edit_element', args: { id, height: 3 } }, { tool: 'edit_element', args: { id: wall.holes[1].id, offset: 5 } }]; };
      const ed = await editor(parameters); assert.ok(button(ed)); ed.state.values.name = 'Söder'; ed.state.values.height = '2,8'; press(ed); await waitFor(() => done.length);
      assert.deepEqual([given, done], [[['', 2, 2.8]], [3]], 'the height written goes along into the dialog');
      assert.deepEqual(cs.ops.map((/** @type {any} */ x) => [x.id, x.name || null, x.height || null, x.offset || null]), [[id, 'Söder', null, null], [id, null, 3, null], [wall.holes[1].id, null, null, 5]]);
      const again = await editor(parameters); press(again); await waitFor(() => given.length > 1); assert.deepEqual(given[1], ['', 2, 3], 'the height that waits');
      await waitFor(() => done.length > 1); const other = await editor(parameters, { ops: () => [{ tool: 'extend_walls', ids: [id] }] }); press(other); await waitFor(() => other.state.error); assert.deepEqual([other.state.error, given.length], [t('wallfront.err.waits'), 2]);
      assert.ok(!button(await editor(Object.assign({ slant: 5 }, parameters))) && !button(await editor(Object.assign({ through: [5, 1] }, parameters))) && !button(await editor(parameters, { plan: null })), 'not for a leaning or a curved wall, nor in a linked file');
    } finally { ifcOps.editInfoOf = real; front.open = open; }
    return 'ok';
  }, 60000);
})();
