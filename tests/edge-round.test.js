// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a slab along what is marked and walls round a slab (P-968, ui/bearbeta/edge-round): the loop of walls on its three sides,
 * why some walls form none, a room, the tools' steps with one press, and what steps not previewed change.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  const read = async (/** @type {any} */ o) => (await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText(o)))).storeys[0];
  /** A plan of walls [id, start, end, thickness], drawn round their middle line, and rooms {id: ring}. */
  function planOf(/** @type {any[]} */ walls, /** @type {Record<string, number[][]>} */ rooms = {}) {
    const made = walls.map(([id, a, b, thick]) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const q = (/** @type {number} */ k, /** @type {number} */ d) => [a[0] + u[0] * k - u[1] * d, a[1] + u[1] * k + u[0] * d];
      return { id, type: 'IfcWall', name: 'W' + id, pts: [a, b], rings: [[q(0, -thick / 2), q(l, -thick / 2), q(l, thick / 2), q(0, thick / 2)]] };
    });
    return { axes: made, outlines: made.concat(/** @type {any} */ (Object.entries(rooms).map(([id, ring]) => ({ id: Number(id), type: 'IfcSpace', name: '', rings: [ring] })))), voids: [] };
  }
  /** A ring from its corner nearest the lowest left one, so that two can be compared. @param {number[][]} ring */
  const from = (ring) => { const i = ring.reduce((best, p, k) => (p[0] + p[1] < ring[best][0] + ring[best][1] - 1e-9 ? k : best), 0); return ring.slice(i).concat(ring.slice(0, i)); };
  const box = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

  test('edge round: the outline follows the outer side, the middle or the inner side of the walls, in any order and with the partition of a room (P-968)', async (assert) => {
    await ready(); const { loopOf } = D.require('ui/bearbeta/edge-round');
    for (const o of [{ arc: true }, { meet: true }]) {
      const plan = await read(o); const ids = (/** @type {string[]} */ ...names) => names.map((n) => plan.axes.find((/** @type {any} */ x) => x.name === n).id); const loop = (/** @type {string} */ side, /** @type {string[]} */ ...names) => loopOf(plan, ids(...names), side);
      assert.deepEqual(from(loop('outer', 'V3', 'V1', 'V4', 'V2').ring), box(0, 0, 10, 8)); assert.deepEqual(from(loop('middle', 'V3', 'V1', 'V4', 'V2').ring), box(0.175, 0.175, 9.825, 7.825)); assert.deepEqual(from(loop('inner', 'V1', 'V2', 'V3', 'V4').ring), box(0.35, 0.35, 9.65, 7.65));
      assert.deepEqual(from(loop('inner', 'V1', 'V5', 'V3', 'V4').ring), box(0.35, 0.35, 6, 7.65), 'the partition ends along the outer walls');
      assert.deepEqual(['V2', 'V5'].map((n) => loop('outer', 'V1', 'V3', 'V4', n).no), [undefined, undefined]);
      assert.deepEqual([loop('outer', 'V1', 'V2'), loop('outer', 'V1', 'V2', 'V3'), loop('outer', 'V1', 'V2', 'V3', 'V4', 'V5')], [{ no: 'few' }, { no: 'open', wall: 'V1' }, { no: 'extra', wall: 'V5' }], 'and why not');
      if (o.arc) assert.deepEqual(loop('outer', 'V1', 'V2', 'V6'), { no: 'curved', wall: 'V6' });
    }
    // An L of walls drawn either way, one of them thinner; and a side in two walls of different thickness beside a slanting one.
    const ell = planOf([[1, [0, 0], [10, 0], 0.3], [2, [10, 4], [10, 0], 0.3], [3, [10, 4], [5, 4], 0.2], [4, [5, 4], [5, 9], 0.3], [5, [5, 9], [0, 9], 0.3], [6, [0, 0], [0, 5], 0.3], [7, [0, 9], [0, 5], 0.3]]);
    assert.deepEqual(from(loopOf(ell, [1, 2, 3, 4, 5, 6, 7], 'outer').ring), [[-0.15, -0.15], [10.15, -0.15], [10.15, 4.1], [5.15, 4.1], [5.15, 9.15], [-0.15, 9.15]]);
    const odd = planOf([[1, [0, 0], [6, 0], 0.3], [2, [6, 0], [12, 0], 0.5], [3, [12, 0], [9, 8], 0.3], [4, [9, 8], [0, 8], 0.3], [5, [0, 8], [0, 0], 0.3]]);
    assert.deepEqual(from(loopOf(odd, [4, 2, 3, 5, 1], 'inner').ring), [[0.15, 0.15], [6, 0.15], [6, 0.25], [11.74605, 0.25], [8.89605, 7.85], [0.15, 7.85]], 'with a step where the thickness changes');
    assert.deepEqual(from(loopOf(odd, [4, 2, 3, 5, 1], 'middle').ring), [[0, 0], [12, 0], [9, 8], [0, 8]]);
  });

  test('edge round: a room gives its own outline, or that of the walls round it, and walls stand on either side of a slab\'s edge (P-968)', async (assert) => {
    await ready(); const { roomOf, wallsRound } = D.require('ui/bearbeta/edge-round');
    const plan = planOf([[1, [0, 0], [10, 0], 0.3], [2, [10, 0], [10, 8], 0.3], [3, [10, 8], [0, 8], 0.3], [4, [0, 8], [0, 0], 0.3], [5, [6, 0], [6, 8], 0.1]], { 50: box(0.15, 0.15, 5.95, 7.85), 51: box(0.15, 0.15, 4, 7.85) });
    assert.deepEqual(['inner', 'middle', 'outer'].map((side) => from(roomOf(plan, 50, side).ring)), [box(0.15, 0.15, 5.95, 7.85), box(0, 0, 6, 8), box(-0.15, -0.15, 6.05, 8.15)]);
    assert.deepEqual([from(roomOf(plan, 51, 'inner').ring), roomOf(plan, 51, 'outer').no, roomOf(plan, 1, 'inner').no], [box(0.15, 0.15, 4, 7.85), 'roomwall', 'noroom'], 'a room that is open on one side has only its own');
    assert.deepEqual(['outer', 'middle', 'inner'].map((side) => from(wallsRound(box(0, 0, 10, 8), 0.3, side))), [box(0.15, 0.15, 9.85, 7.85), box(0, 0, 10, 8), box(-0.15, -0.15, 10.15, 8.15)]);
    assert.equal(wallsRound(box(0, 0, 10, 0.2), 0.3, 'outer'), null, 'no room for the walls');
  });

  test('edge round: Bjälklag lays the slab with one press, Vägg stands the walls as one change, and both say what is missing (P-968)', async (assert) => {
    await ready(); const st = await read({ arc: true }); const idOf = (/** @type {string} */ name) => st.outlines.find((/** @type {any} */ x) => x.name === name).id;
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build'); let marked = /** @type {any[]} */ ([]);
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, draftAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, pending: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => marked, setMarked() {}, render() {} });
    document.body.appendChild(bar.el);
    try {
      const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const error = () => (q('[data-model-tools-error]') || { textContent: '' }).textContent; const go = (/** @type {string} */ kind) => { const b = q(`[data-model-edge-round="${kind}"]`); (b.querySelector('button') || b).click(); };
      const side = (/** @type {string} */ kind, /** @type {string} */ value) => { const el = q(`[data-model-edge-side="${kind}"]`); el.value = value; el.dispatchEvent(new Event('change')); };
      bar.use('slab'); go('slab'); assert.equal(error(), t('edgeround.err.none', { wall: '' })); assert.equal(cs.ops.length, 0);
      marked = ['V1', 'V2', 'V3'].map(idOf); go('slab'); assert.equal(error(), t('edgeround.err.open', { wall: 'V1' }));
      marked = ['V1', 'V2', 'V3', 'V4'].map(idOf); go('slab'); assert.equal(error(), ''); assert.equal(cs.ops.length, 1);
      assert.deepEqual([cs.ops[0].tool, cs.ops[0].storey, from(cs.ops[0].outline)], ['create_slab', st.name, box(0, 0, 10, 8)]);
      go('slab'); assert.deepEqual([cs.ops.length, error()], [1, t('edgeround.err.same', { wall: '' })], 'not twice');
      side('slab', 'inner'); go('slab'); assert.deepEqual(from(cs.ops[1].outline), box(0.35, 0.35, 9.65, 7.65));
      // Walls round the floor: outside along its edge, each from the end of the one before, and one Ångra takes all.
      const before = cs.ops.length; bar.use('wall'); if (!q('[data-model-edge-round="wall"]')) { bar.state.moreOpen = true; bar.render(); } go('wall'); assert.equal(error(), t('edgeround.err.noslab', { wall: '' }));
      marked = [idOf('Golv')]; go('wall'); assert.equal(error(), ''); const made = cs.ops.slice(before); const half = bar.state.thickness / 2; const near = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6;
      assert.deepEqual(made.map((x) => x.tool), Array(4).fill('create_wall')); assert.deepEqual(from(made.map((x) => x.start)), box(near(half), near(half), near(10 - half), near(8 - half))); assert.ok(made.every((x, i) => JSON.stringify(x.end) === JSON.stringify(made[(i + 1) % 4].start)), 'end to end');
      bar.undo(); assert.equal(cs.ops.length, before, 'one change');
      // Tak over walls of two heights: the eaves lie where most of them end, not at the gable's tip (G408).
      const walls = ['V1', 'V2', 'V3', 'V4'].map(idOf); const tops = new Map(walls.map((id) => [id, st.outlines.find((/** @type {any} */ x) => x.id === id).top])); const lay = (/** @type {number[]} */ list) => { walls.forEach((id, i) => { st.outlines.find((/** @type {any} */ x) => x.id === id).top = list[i]; }); marked = walls; bar.render(); go('roof'); const got = cs.ops[cs.ops.length - 1]; bar.undo(); return [got.tool, got.base, error()]; };
      bar.use('roof'); bar.state.roof.shape = 'hip';
      assert.deepEqual([lay([2.6, 5.109, 2.6, 5.109]), lay([2.6, 5.109, 5.109, 5.109]), lay([2.6, 2.6, 2.6, 2.6])], [['create_roof', 2.6, ''], ['create_roof', 5.109, ''], ['create_roof', null, '']]);
      walls.forEach((id) => { st.outlines.find((/** @type {any} */ x) => x.id === id).top = tops.get(id); });
      const cut = writeTools.call(cs, 'create_opening', { wall_id: idOf('V2'), offset: 2, sill: 0.9, width: 1, height: 1, fill: null }); assert.ok(!cut.error, cut.error);
      bar.use('slab'); side('slab', 'middle'); marked = ['V1', 'V2', 'V3', 'V4'].map(idOf); const n = cs.ops.length; go('slab'); assert.deepEqual([cs.ops.length, error()], [n, t('edgeround.err.waits', { wall: '' })], 'a wall that a step changes waits for the preview');
    } finally { bar.destroy(); bar.el.remove(); }
    return 'ok';
  }, 60000);
})();
