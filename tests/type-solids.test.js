// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rita form (P-2639): the faces of a type's bodies and the picture of them, the dialog where an outline is drawn on a face, the step and its
 * words, the way there in Objekt, and with Python a type begun without a form that is drawn, set out and drawn anew, in IFC4 and IFC4X3.
 * Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await wait(30); } };
  const python = async () => /[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime());
  const SQUARE = [[0, 0], [1.2, 0], [1.2, 0.4], [0, 0.4]];
  /** A seat lying 0.42 m over the floor, as the core tells it. */
  const seat = (/** @type {any} */ more) => Object.assign({ keep: 0, ifc_class: 'IfcExtrudedAreaSolid', outline: SQUARE, holes: [], point: [0, 0, 0.42], x_axis: [1, 0, 0], z_axis: [0, 0, 1], depth: 0.03 }, more);
  const facts = (/** @type {any[]} */ list, /** @type {any} */ more) => Object.assign({ name: 'Bänk', refused: null, occurrences: 2, own: 1, solids: list }, more);

  test('type-solids: each flat side of a body is a face seen from outside, whichever way round the outline is drawn', async (assert) => {
    await ready(['ai', 'bearbeta']); const s = D.require('data/type-solids'); const round = (/** @type {number[]} */ v) => v.map((x) => Math.round(x * 1e6) / 1e6 + 0);
    for (const outline of [SQUARE, SQUARE.slice().reverse()]) {
      const faces = s.faces(seat({ outline }), 0); assert.deepEqual(faces.map((/** @type {any} */ f) => f.side), ['end', 'start', 'side', 'side', 'side', 'side']);
      const of = (/** @type {number[]} */ z) => faces.find((/** @type {any} */ f) => JSON.stringify(f.z_axis) === JSON.stringify(z));
      assert.deepEqual([of([0, 0, 1]).point, of([0, 0, -1]).point, of([0, -1, 0]).point, of([1, 0, 0]).point], [[0.6, 0.2, 0.45], [0.6, 0.2, 0.42], [0.6, 0, 0.435], [1.2, 0.2, 0.435]]);
      // From outside: the front has the type's X to the right and up is up; the side is as high as the body is deep.
      assert.deepEqual([of([0, -1, 0]).x_axis, of([0, -1, 0]).width, of([0, -1, 0]).height], [[1, 0, 0], 1.2, 0.03]); assert.deepEqual(round(s.placed(of([0, -1, 0]))(0.1, 0.01, 0.5)), [0.7, -0.5, 0.445]);
      for (const f of faces) { const at = s.placed(f); const [a, b] = f.guide; assert.ok(f.guide.every((/** @type {number[]} */ p) => { const q = at(p[0], p[1], 0); return q[0] > -1e-9 && q[0] < 1.2 + 1e-9 && q[1] > -1e-9 && q[1] < 0.4 + 1e-9 && q[2] > 0.42 - 1e-9 && q[2] < 0.45 + 1e-9; }), f.key + ' lies on the body'); assert.ok(a && b); }
    }
    // Two corners joined by an arc: three straight sides, and the arc is no face.
    const bow = s.faces(seat({ outline: [[0, 0], [1, 0], [1, 1, 0.5, 1.5], [0, 1]] }), 3); assert.deepEqual(bow.map((/** @type {any} */ f) => f.key), ['3:end', '3:start', '3:side1', '3:side2', '3:side3']); assert.equal(Math.round(bow[0].height * 1e6) / 1e6, 1.5);
    assert.deepEqual(s.faces({ outline: null, ifc_class: 'IfcFacetedBrep' }, 0), []); assert.deepEqual(s.sizeOf(seat({})), [1.2, 0.4, 0.03]);
    // What is towards the eye: from the front left and above the end, the front and the left; from below its beginning, and half round the back and the right.
    const seen = (/** @type {number} */ turn, /** @type {boolean} */ below) => s.picture([seat({})], turn, below, 400).shapes.map((/** @type {any} */ x) => x.key).sort(); assert.deepEqual([seen(0, false), seen(0, true), seen(2, false)], [['0:end', '0:side1', '0:side4'], ['0:side1', '0:side4', '0:start'], ['0:end', '0:side2', '0:side3']]);
    assert.ok(s.picture([seat({})], 1, false, 400).shapes.every((/** @type {any} */ x) => x.rings.flat().every((/** @type {number[]} */ p) => p[0] >= 0 && p[0] <= 400 && p[1] >= 0 && p[1] <= 300)));
    // Only what is changed is given of a body that stays.
    const leg = s.drawnOn(s.PLANES[0], SQUARE, [], 0.4); assert.deepEqual(s.written([seat({}), leg]), [{ keep: 0 }, { outline: SQUARE, point: [0, 0, 0], x_axis: [1, 0, 0], z_axis: [0, 0, 1], depth: 0.4 }]);
    assert.deepEqual(s.written([seat({ keep: 2, deep: true, depth: 0.05 })]), [{ keep: 2, depth: 0.05 }]); assert.deepEqual([s.changed([seat({})], 1), s.changed([seat({})], 2), s.changed([seat({ deep: true })], 1)], [false, true, true]);
    assert.deepEqual(['IfcPolygonalFaceSet', 'IfcFacetedBrep', 'IfcBooleanClippingResult'].map((c) => s.loose({ outline: null, ifc_class: c })), [true, false, false]);
  }, 60000);

  test('type-solids: an outline drawn on a face becomes a body, and what is wrong is said', async (assert) => {
    await ready(['ai', 'bearbeta']); const { t } = D.require('ui/base'); const asked = /** @type {any[]} */ ([]); let answer = /** @type {any} */ ({ outline: [[-0.02, -0.02], [0.02, -0.02], [0.02, 0.02], [-0.02, 0.02]], holes: [] }); let told = 0;
    const f = D.require('ui/bearbeta/type-solids').create(facts([seat({}), { keep: 1, ifc_class: 'IfcFacetedBrep', outline: null, holes: null, point: null, x_axis: null, z_axis: null, depth: null }], {}), { changed: () => { told++; }, outline: async (/** @type {any} */ now, /** @type {any} */ plane) => { asked.push([now, plane]); return answer; } }); document.body.append(f.node); const q = (/** @type {string} */ sel) => /** @type {any} */ (f.node.querySelector(sel));
    try {
      assert.equal(q('[data-solids-told]').textContent, `${t('solids.follow', { n: 2 })} ${t('solids.own', { n: 1 })}`); assert.equal(f.wrong(), t('solids.err.same')); assert.ok(q('[data-solids-body="1"]').textContent.includes('IfcFacetedBrep')); assert.equal(f.node.querySelectorAll('[data-solids-depth]').length, 1);
      // A click on the front in the picture chooses it, and the list says the same.
      q('[data-solids-seen="0:side1"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); assert.deepEqual([f.state.face, q('[data-solids-face]').value], ['0:side1', '0:side1']); assert.equal(q('[data-solids-seen="0:side1"]').getAttribute('class'), 'dm-sketch-made');
      await f.draw(); assert.deepEqual(asked[0][1].guide, [[-0.6, -0.015], [0.6, -0.015], [0.6, 0.015], [-0.6, 0.015]]); assert.equal(f.state.face, '2:end', 'the new body\'s end is chosen next'); assert.equal(f.wrong(), ''); assert.ok(told > 0);
      assert.deepEqual(f.result(), [{ keep: 0 }, { keep: 1 }, { outline: answer.outline, point: [0.6, 0, 0.435], x_axis: [1, 0, 0], z_axis: [0, -1, 0], depth: 0.1 }]);
      const deep = q('[data-solids-depth="0"]'); const write = (/** @type {string} */ v) => { deep.value = v; deep.dispatchEvent(new Event('change')); }; write('x'); assert.ok(f.wrong() && q('[data-solids-error]').textContent === f.wrong()); write('45,5'); assert.equal(f.wrong(), ''); assert.deepEqual(f.result()[0], { keep: 0, depth: 0.0455 });
      const press = (/** @type {string} */ sel) => { const el = q(sel); (el.querySelector('button') || el).click(); }; press('[data-solids-redraw="0"]'); await until(() => asked.length === 2, 3000, 'the outline there is'); assert.deepEqual(asked[1][0].outline, SQUARE); await until(() => f.result()[0].outline, 3000, 'drawn anew'); assert.deepEqual(f.result()[0], { keep: 0, outline: answer.outline, holes: [], depth: 0.0455 });
      answer = null; await f.draw(); assert.equal(f.state.bodies.length, 3, 'left without an outline'); press('[data-solids-remove="0"]'); assert.deepEqual(f.result().map((/** @type {any} */ x) => x.keep), [1, undefined]); press('[data-solids-remove="1"]'); press('[data-solids-remove="0"]'); assert.equal(f.wrong(), t('solids.err.none')); assert.ok(f.state.face.startsWith('plane:'), f.state.face);
      press('[data-solids-turn="below"]'); assert.equal(f.state.below, true);
    } finally { f.node.remove(); }
    // On a face the outline goes to the right and up from its middle, and larger faces have room.
    const p = D.require('ui/bearbeta/profile-form'); const o = p.create(null, [], null, { title: 'Yta', guide: [[-3, -1], [3, -1], [3, 1], [-3, 1]] }); assert.equal(o.state.reach, 10000); for (const [x, y] of [[200, 200], [240, 200], [240, 160]]) o.click(x, y); assert.deepEqual(o.result(), [[0, 0], [2, 0], [2, 2]]); assert.ok(o.node.textContent.includes(t('solids.outline.right'))); assert.ok(o.node.querySelector('.dm-sketch-body'));
    const own = p.create(null); for (const [x, y] of [[200, 200], [240, 200], [240, 160]]) own.click(x, y); assert.equal(own.result()[1][0], -0.02, 'and a profile along a line to the left, as before');
  }, 60000);

  test('type-solids: corners are rounded by a radius, and an outline on an end is cut through the body (P-2642)', async (assert) => {
    await ready(['ai', 'bearbeta']); const { t } = D.require('ui/base'); const s = D.require('data/type-solids'); const arcs = D.require('data/arc-outline'); const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
    const area = (/** @type {number[][]} */ ring) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    // Four corners of a circle's quarter: what goes is (4 - pi) r2, both ways round; a corner that goes in is filled, five out and one in.
    for (const ring of [SQUARE, SQUARE.slice().reverse()]) { const r = /** @type {number[][]} */ (s.rounded(ring, 0.1)); assert.deepEqual([r.length, r.filter(arcs.isArc).length], [8, 4]); near(area(arcs.chords(r)), 0.48 - (4 - Math.PI) * 0.01, 2e-4); for (const p of r.filter(arcs.isArc)) near(Math.min(...SQUARE.map((c) => Math.hypot(c[0] - p[2], c[1] - p[3]))), 0.1 * (Math.SQRT2 - 1)); }
    const el = [[0, 0], [1, 0], [1, 0.4], [0.4, 0.4], [0.4, 1], [0, 1]]; near(area(arcs.chords(/** @type {number[][]} */ (s.rounded(el, 0.05)))), 0.64 - 4 * (1 - Math.PI / 4) * 0.0025, 2e-4);
    assert.deepEqual([s.rounded(SQUARE, 0.2), s.rounded(SQUARE, 0.3), s.rounded([[1, 0, 0, 1], [-1, 0, 0, -1]], 0.1)], [null, null, null], 'no room, and no corner'); assert.equal(/** @type {number[][]} */ (s.rounded([[0, 0], [1, 0], [1, 1, 0.5, 1.5], [0, 1]], 0.1)).filter(arcs.isArc).length, 3, 'a side that is an arc stays');
    // Cut: from the end as it is seen, from the beginning mirrored, and nothing outside or over another hole.
    const b = seat({}); const [end, start] = s.faces(b, 0); const ring = [[0.1, -0.05], [0.2, -0.05], [0.2, 0.05]]; assert.deepEqual(s.cutThrough(b, end, ring), [[[0.7, 0.15], [0.8, 0.15], [0.8, 0.25]]]); assert.deepEqual(s.cutThrough(b, start, ring), [[[0.5, 0.15], [0.4, 0.15], [0.4, 0.25]]]);
    const holed = Object.assign({}, b, { holes: s.cutThrough(b, end, ring) }); assert.equal(s.cutThrough(holed, end, ring), null); assert.equal(s.cutThrough(b, end, ring.map((p) => [p[0] + 0.5, p[1]])), null); assert.equal(/** @type {any[]} */ (s.cutThrough(holed, end, ring.map((p) => [p[0] - 0.4, p[1]]))).length, 2); assert.deepEqual([s.cuts(end), s.cuts(start), s.cuts(s.faces(b, 0)[2]), s.cuts(s.PLANES[0])], [true, true, false, false]);
    let answer = /** @type {any} */ ({ outline: ring, holes: [] }); const f = D.require('ui/bearbeta/type-solids').create(facts([seat({})], {}), { changed: () => {}, outline: async () => answer }); document.body.append(f.node); const q = (/** @type {string} */ sel) => /** @type {any} */ (f.node.querySelector(sel));
    try {
      const write = (/** @type {string} */ v) => { const el2 = q('[data-solids-round="0"]'); el2.value = v; el2.dispatchEvent(new Event('change')); };
      write('100'); assert.equal(f.wrong(), ''); assert.equal(f.result()[0].outline.length, 8); write('50'); assert.deepEqual(f.result()[0].outline, s.rounded(SQUARE, 0.05), 'from the straight corners, not from the rounded'); write('300'); assert.equal(f.wrong(), t('solids.err.round')); write(''); assert.deepEqual(f.result()[0].outline || SQUARE, SQUARE); assert.equal(q('[data-solids-error]').textContent, f.wrong() === t('solids.err.same') ? '' : f.wrong());
      f.choose('0:side1'); assert.ok(q('[data-solids-cut]').disabled); f.choose('0:end'); assert.ok(!q('[data-solids-cut]').disabled); await f.cut(); assert.deepEqual(f.result()[0].holes, [[[0.7, 0.15], [0.8, 0.15], [0.8, 0.25]]]); await f.cut(); assert.equal(q('[data-solids-error]').textContent, t('solids.err.cut')); assert.equal(f.state.bodies.length, 1); answer = null; await f.cut();
      assert.ok(q('[data-solids-cut]').getAttribute('data-tip') || q('[data-solids-cut]').title || q('[data-solids-cut] [data-tip]'));
      write('50'); const w = D.require('ai/write-tools'); assert.ok(w.call(w.create('rundad'), 'set_type_solids', { type: 7, solids: f.result() }).ok, 'the step takes it');
    } finally { f.node.remove(); }
  }, 60000);

  test('type-solids: the edges between the sides of a body and its ends are rounded or bevelled (P-2938)', async (assert) => {
    await ready(['ai', 'bearbeta']); const { t } = D.require('ui/base'); const s = D.require('data/type-solids'); const w = D.require('ai/write-tools'); const { wordsOf } = D.require('ai/core-words');
    const f = D.require('ui/bearbeta/type-solids').create(facts([seat({})], {}), { changed: () => {}, outline: async () => null }); document.body.append(f.node); const q = (/** @type {string} */ sel) => /** @type {any} */ (f.node.querySelector(sel));
    const set = (/** @type {string} */ sel, /** @type {string} */ v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event('change')); };
    try {
      assert.equal(q('[data-solids-edge-size]'), null); assert.equal(f.wrong(), t('solids.err.same')); set('[data-solids-edge="0"]', 'radius'); assert.equal(f.wrong(), ''); assert.deepEqual(f.result(), [{ keep: 0, edges: [{ at: 'end', radius: 0.005 }] }]);
      set('[data-solids-edge-size="0"]', '20'); set('[data-solids-edge-at="0"]', 'both'); assert.equal(f.wrong(), t('solids.err.edge'), 'more than half the depth at both ends'); set('[data-solids-edge-size="0"]', '12'); set('[data-solids-edge="0"]', 'bevel'); assert.equal(f.wrong(), ''); assert.deepEqual(['edge', 'edge-size', 'edge-at'].map((k) => q(`[data-solids-${k}="0"]`).value), ['bevel', '12', 'both']); assert.ok(f.node.textContent.includes(t('solids.edge.bevel')));
      /*edged*/ const step = w.call(w.create('kanter'), 'set_type_solids', { type: 7, solids: f.result() }); assert.ok(step.ok, JSON.stringify(step)); assert.deepEqual(f.result()[0].edges, [{ at: 'both', bevel: 0.012 }]); set('[data-solids-edge="0"]', 'none'); assert.equal(f.wrong(), t('solids.err.same'));
    } finally { f.node.remove(); }
    for (const edges of [[], [{}], [{ radius: 0.01, bevel: 0.01 }], [{ radius: -1 }], [{ radius: 0.01, at: 'top' }], [{ radius: 0.01, sides: [-1] }], [{ radius: 0.01, much: 1 }]]) assert.ok(!w.call(w.create('fel'), 'set_type_solids', { type: 7, solids: [{ keep: 0, edges }] }).ok, JSON.stringify(edges));
    assert.deepEqual(s.written([seat({ axis: [[0, 0], [0, 1]], edge: { as: 'radius', size: 0.01, at: 'end' } })]), [{ keep: 0 }], 'a turned body has none');
    for (const [told, key, vars] of /** @type {[string, string, any][]} */ ([["solids[0].edges[0]: 0.05 m is more than the solid's depth, 0.03 m, has room for", 'depth', { depth: '0.03' }], ['solids[0].edges[0]: 0.3 m is more than the outline has room for', 'wide', {}],
      ['an arc of the outline has the radius 0.01 m, too small for its edge to be cut 0.02 m in', 'arc', { radius: '0.01' }], ['solids[1]: a turned solid has no edges across an extrusion: round the corners of its outline instead', 'turned', {}]])) assert.equal(wordsOf(told).replace(/(\d),(\d)/, '$1.$2'), t('core.err.solids.edge.' + key, vars));
  }, 60000);

  test('type-solids: an outline is turned about an axis beside it, and recesses are cut out from a face (P-2642)', async (assert) => {
    await ready(['ai', 'bearbeta']); const { t } = D.require('ui/base'); const s = D.require('data/type-solids'); const w = D.require('ai/write-tools'); const r6 = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v), (_k, x) => typeof x === 'number' ? Math.round(x * 1e6) / 1e6 + 0 : x);
    // A post on the plane seen from the front: the axis along its left edge stands, and the top and the foot are flat, round faces.
    const front = s.PLANES[1]; const RECT = [[0, 0], [0.1, 0], [0.1, 0.8], [0, 0.8]]; const post = Object.assign(s.drawnOn(front, RECT, [], 0), { depth: null, axis: s.axisBeside(RECT, 'left', 0), angle: 360 }); assert.deepEqual(post.axis, [[0, 0.8], [0, 0]]); assert.deepEqual(s.besideOf(post), { side: 'left', gap: 0 });
    const of = (/** @type {any} */ b, /** @type {number[]} */ z) => s.faces(b, 0).find((/** @type {any} */ f) => JSON.stringify(r6(f.z_axis)) === JSON.stringify(z)); assert.deepEqual(s.faces(post, 0).map((/** @type {any} */ f) => f.key), ['0:side1', '0:side3']); const top = of(post, [0, 0, 1]); assert.deepEqual([r6(top.point), top.width, top.height], [[0, 0, 0.8], 0.2, 0.2]); assert.equal(s.cuts(top), false);
    // A quarter of a ring round an axis 200 mm away, from each side: it begins in its plane and goes out from it, as an extrusion does.
    for (const side of ['left', 'right', 'below', 'above']) {
      const ring = Object.assign({}, post, { axis: s.axisBeside(RECT, side, 0.2), angle: 90 }); assert.deepEqual(r6(s.besideOf(ring)), { side, gap: 0.2 }); const [first, last] = s.faces(ring, 0); assert.deepEqual([first.side, last.side, r6(first.z_axis)], ['first', 'last', [0, 1, 0]], side); assert.ok(Math.abs(last.z_axis[1]) < 1e-9, side); assert.ok(last.point[1] < -0.2, side + ' goes out from the plane, towards the front');
      for (const p of last.guide) { const q = s.placed(last)(p[0], p[1], 0); assert.ok(Number.isFinite(q[0] + q[1] + q[2])); } assert.ok(s.picture([ring], 0, false, 400).shapes.every((/** @type {any} */ x) => x.rings.flat(2).every((/** @type {number} */ v) => v >= 0 && v <= 400)));
    }
    assert.equal(s.besideOf({ outline: RECT, axis: [[0.05, 0], [0.05, 1]] }), null, 'through the outline'); assert.equal(s.besideOf({ outline: RECT, axis: [[-1, 0], [0, 1]] }), null, 'aslant'); assert.equal(s.besideOf({ outline: RECT, axis: [[0, 0], [0, 1]] }), null, 'turned the other way');
    const seen = s.picture([post], 0, false, 400).shapes.map((/** @type {any} */ x) => x.key); assert.deepEqual([seen.filter(Boolean), seen.length > 8], [['0:side3'], true]);
    // A recess in the front of the seat: seen from outside to the right is to the right, and it goes inwards.
    const b = seat({ depth: 0.4 }); const face = s.faces(b, 0).find((/** @type {any} */ f) => f.z_axis[1] === -1); const hole = s.pocket(face, [[0.1, -0.05], [0.3, -0.05], [0.3, 0.05]], [], 0.02); assert.deepEqual(hole.z_axis, [0, 1, 0]); assert.deepEqual(r6(hole.outline.map((/** @type {number[]} */ p) => s.placed(hole)(p[0], p[1], 0.02))), [[0.7, 0.02, 0.57], [0.9, 0.02, 0.57], [0.9, 0.02, 0.67]]);
    assert.ok(s.picture([Object.assign({}, b, { cuts: [hole] })], 0, false, 400).shapes.pop().cut); assert.ok(!s.picture([Object.assign({}, b, { cuts: [hole] })], 2, false, 400).shapes.some((/** @type {any} */ x) => x.cut), 'not from behind');
    let answer = /** @type {any} */ ({ outline: [[0.1, -0.05], [0.3, -0.05], [0.3, 0.05]], holes: [] }); const f = D.require('ui/bearbeta/type-solids').create(facts([seat({ cuts: [] }), Object.assign({}, post, { keep: 1, ifc_class: 'IfcRevolvedAreaSolid', drawn: undefined, cuts: [] })], {}), { changed: () => {}, outline: async () => answer }); document.body.append(f.node); const q = (/** @type {string} */ sel) => /** @type {any} */ (f.node.querySelector(sel));
    const write = (/** @type {string} */ sel, /** @type {string} */ v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event('change')); };
    try {
      assert.equal(f.wrong(), t('solids.err.same')); assert.deepEqual([q('[data-solids-way="1"]').value, q('[data-solids-axis="1"]').value, q('[data-solids-gap="1"]').value, q('[data-solids-angle="1"]').value, q('[data-solids-depth="1"]')], ['turn', 'left', '0', '360', null]);
      write('[data-solids-angle="1"]', '400'); assert.equal(f.wrong(), t('solids.err.angle')); write('[data-solids-angle="1"]', '180'); write('[data-solids-gap="1"]', '-5'); assert.equal(f.wrong(), t('solids.err.gap')); write('[data-solids-gap="1"]', '50'); assert.deepEqual(f.result(), [{ keep: 0 }, { keep: 1, axis: [[-0.05, 0.8], [-0.05, 0]], angle: 180 }]);
      write('[data-solids-way="0"]', 'turn'); write('[data-solids-axis="0"]', 'below'); assert.deepEqual(f.result()[0], { keep: 0, axis: [[0, 0], [1.2, 0]], angle: 360 }); write('[data-solids-way="0"]', 'extrude'); assert.deepEqual(f.result()[0], { keep: 0, depth: 0.1 });
      f.choose('plane:floor'); assert.ok(q('[data-solids-carve]').disabled); f.choose('0:side1'); assert.ok(!q('[data-solids-carve]').disabled); await f.carve(); assert.equal(f.result()[0].cuts[0].depth, 0.02); assert.ok(q('.dm-sketch-cut')); write('[data-solids-pocket="0.0"]', '0'); assert.ok(f.wrong().includes('0,5') || f.wrong().includes('0.5')); write('[data-solids-pocket="0.0"]', '35'); assert.equal(f.wrong(), ''); assert.equal(f.result()[0].cuts[0].depth, 0.035);
      /*carved*/ assert.ok(q('[data-solids-carved="0.0"]').textContent.includes('200 × 100 mm')); const cs = w.create('urtag'); const step = w.call(cs, 'set_type_solids', { type: 7, solids: f.result() }); assert.ok(step.ok, JSON.stringify(step)); assert.deepEqual(w.toWheel(cs)[0].solids, f.result());
      const away = q('[data-solids-fill="0.0"]'); (away.querySelector('button') || away).click(); assert.deepEqual(f.result()[0], { keep: 0, depth: 0.1, cuts: [] }); answer = null; await f.carve(); assert.equal(q('[data-solids-carved]'), null);
    } finally { f.node.remove(); }
    const cs = w.create('fel'); const one = { outline: SQUARE, depth: 0.1 }; for (const bad of [{ outline: SQUARE, depth: 1, axis: [[0, 0], [0, 1]] }, { outline: SQUARE, axis: [[0, 0], [0, 0]] }, { outline: SQUARE, axis: [[0, 0], [0, 1]], angle: 400 }, Object.assign({ cuts: [{ outline: SQUARE }] }, one), Object.assign({ cuts: [Object.assign({ keep: 0 }, one)] }, one)]) assert.ok(!w.call(cs, 'set_type_solids', { type: 7, solids: [bad] }).ok, JSON.stringify(bad));
    const words = D.require('ai/core-words'); for (const [text, key, more] of /** @type {Array<[string, string, any]>} */ ([['solids[1]: cut 0 takes nothing out of it; it does not reach the solid, or what it would take is gone already', 'nothing'], ['solids[0]: cut 2 leaves nothing of it', 'all'], ['solids[0]: the geometry kernel makes no solid of it', 'kernel'], ['solids[0].cuts[1]: angle must be 0.1 to 360 degrees', 'angle'],
      ['solids[0]: the outline lies on both sides of its axis, so it would be turned into itself; it may touch the axis but not cross it', 'across'], ['solids[0]: solid 1 is an IfcFacetedBrep that is not drawn by outlines of lines and arcs, extruded or turned, so it can stay as it is or go, but not change', 'other', { cls: 'IfcFacetedBrep' }]])) assert.equal(words.wordsOf(text), t('core.err.solids.' + key, more), text);
  }, 60000);

  test('type-solids: the step, what is refused at once, and the core\'s words', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const { t } = D.require('ui/base'); const cs = w.create('solids'); const call = (/** @type {any} */ args) => w.call(cs, 'set_type_solids', args); const last = () => cs.ops[cs.ops.length - 1];
    const solids = [{ keep: 0, depth: null }, { outline: SQUARE.concat([SQUARE[0]]), holes: null, point: [0, 0, 1], x_axis: null, z_axis: [0, -1, 0], depth: 0.2 }]; const made = call({ type: 7, solids }); assert.ok(made.ok, JSON.stringify(made));
    assert.deepEqual(w.toWheel(cs)[0], { tool: 'set_type_solids', type: 7, solids: [{ keep: 0 }, { outline: SQUARE, point: [0, 0, 1], z_axis: [0, -1, 0], depth: 0.2 }] }); assert.equal(w.describe(last()), t('ai.change.set_type_solids', { type: '7', n: 2 }));
    const one = { outline: SQUARE, depth: 0.1 }; for (const bad of [{ solids: [one] }, { type: 7 }, { type: 7, solids: [] }, { type: 7, solids: [{ outline: SQUARE }] }, { type: 7, solids: [{ depth: 1 }] }, { type: 7, solids: [{ keep: 0 }, { keep: 0 }] }, { type: 7, solids: [{ keep: -1 }] }, { type: 7, solids: [Object.assign({ z_axis: [0, 0, 0] }, one)] }, { type: 7, solids: [{ outline: [[0, 0], [1, 1]], depth: 1 }] }, { type: 7, solids: [Object.assign({ colour: 'red' }, one)] }]) assert.ok(!call(bad).ok, JSON.stringify(bad));
    const words = D.require('ai/core-words');
    for (const [text, key, more] of /** @type {Array<[string, string, any]>} */ ([["type must name the type of an element, not the IfcSpaceType 'R'", 'what', { element: "IfcSpaceType 'R'" }],
      ["type 'D' is a door's or a window's, whose form is drawn by its lining and panels: change it with edit_fill_type, or divide it with fill_to_parts and draw its parts' types", 'fill', { type: "'D'" }], ["type 'B' is made of parts: draw the types of its parts", 'parts', { type: "'B'" }],
      ["type 'V' is drawn by its layers: change them with edit_type", 'layers', { type: "'V'" }], ["type 'V' is drawn by its profile: change them with edit_type", 'profile', { type: "'V'" }], ["type 'B' has more than one body, and which of them is meant is not known", 'bodies', { type: "'B'" }],
      ['solids[1]: keep must be the number of a solid the type has now, 0 to 1', 'keep', {}], ['solids[0]: two holes touch or overlap; draw them as one', 'holes', {}], ['solids[0]: depth must be 0.0005 to 200 m', 'depth', { least: D.require('ui/i18n').formatNumber(0.0005, { maximumFractionDigits: 4 }), most: '200' }],
      ['solids[0]: solid 1 is an IfcFacetedBrep that is no straight extrusion of lines and arcs, so it can stay as it is or go, but not change', 'other', { cls: 'IfcFacetedBrep' }], ['solids must be 1 to 200 solids; a type keeps at least one', 'many', { most: '200' }], ['the solids are the ones the type has, with nothing changed', 'same', {}],
      ["the form of type 'B' has items that are no solids (IfcPolygonalFaceSet), and IFC lets a body be of one kind only: give all of it as solids, or draw it as parts", 'loose', { type: "'B'", classes: 'IfcPolygonalFaceSet' }]])) assert.equal(words.wordsOf(text), t('core.err.solids.' + key, more), text);
    for (const [text, key, more] of /** @type {Array<[string, string, any]>} */ ([["type 'B' is drawn by 2 solids now, and its 3 elements with it", 'drawn', { type: "'B'", n: '2', m: '3' }], ["type 'B' is drawn by 1 solid now, and nothing in the model is drawn by it", 'unused', { type: "'B'", n: '1' }],
      ["type 'B' is drawn by 1 solid now; 2 elements got it", 'first', { type: "'B'", n: '1' }], ["1 element of type 'B' with a form of their own keep it: #12 'A'", 'own', { n: '1', type: "'B'", elements: "#12 'A'" }]])) assert.equal(words.noteOf(text), t('core.note.solids.' + key, Object.assign({}, more, { type: words.noteOf(text).includes("'B'") ? "'B'" : 'B' })), text);
  }, 60000);

  test('type-solids in Rita: Rita form on a type, and on one begun without a form, each one step', async (assert) => {
    await ready(['ai', 'bearbeta', 'model-new']); const datasets = D.require('data/datasets'); const { t } = D.require('ui/base'); const io = D.require('data/ifc-ops'); const real = io.typeSolidsOf;
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'form.ifc' }); const { add, G, place } = f; const bench = add(`IFCFURNITURE('${G()}',$,'Bänk vid entrén',$,$,#${place(2, 3, 0)},#${f.box(1.8, 0.5, 0.8, false, [2, 0])},$,.NOTDEFINED.)`); f.contain(f.storeys[0], [bench]);
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:min(1400px, 100vw); height:min(900px, 100vh); z-index:9000; background:white;'; document.body.appendChild(root); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); let id = /** @type {string|null} */ (null);
    const dialog = (/** @type {string} */ sel) => /** @type {any} */ (Array.from(document.querySelectorAll('dialog ' + sel)).pop()); const press = (/** @type {any} */ el) => { (el.querySelector('button') || el).click(); };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); id = (await D.require('io/import').run(new File([f.text()], 'form.ifc'), { format: 'model' }, null, 'Form')).id;
      await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store'); shell.store.set({ selectedId: id }); shell.activate('rita');
      // With no object open the line leads to Typer, wherever in the object panel it lies.
      const go = await until(() => { const x = q('[data-object-types-go]'); if (!x && q('[data-view-tabs]') && !q('[data-object-none]')) q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:object' } })); return x; }, 60000, 'Typer in the line');
      const typed = await until(() => q('.dm-left [data-object-new-type]'), 10000, 'Typer'); const fold = typed.closest('dm-collapsible'); fold.open = false; press(go);
      await until(() => fold.open && q('.dm-left [data-object-new-type]').contains(document.activeElement), 5000, 'Typer opened, the focus on what is there'); const at = q('.dm-left [data-object-new-type]').getBoundingClientRect(); assert.ok(at.top >= 0 && at.bottom <= innerHeight, 'in sight: ' + JSON.stringify(at));
      await shell.activate('hantera'); shell.store.set({ openElement: { datasetId: id, id: bench, ids: [bench] } }); shell.activate('rita');
      await until(() => { const b = q('[data-model-open-object] button'); if (b && !q('[data-object-shown]')) b.click(); return q(`[data-object-shown="${bench}"]`) && q('.dm-left [data-object-new-type] button'); }, 60000, 'Ny typ under Typer');
      press(q('[data-object-new-type]')); await until(() => dialog('[data-type-new-name]'), 30000, 'Ny typ'); const name = dialog('[data-type-new-name]'); name.value = 'Skåp'; name.dispatchEvent(new Event('input')); press(dialog('[data-type-new-go]'));
      const pen = await until(() => q('.dm-left [data-object-waiting-draw]'), 10000, 'Rita form on the waiting type'); if (innerWidth < 1100) await until(() => { const at = q('.dm-shell') || root; return at.getAttribute('data-right') !== 'sheet' && ['open', 'sheet'].includes(at.getAttribute('data-left')); }, 5000, 'the new type in sight, not under Ändringar'); const ref = pen.getAttribute('data-object-waiting-draw'); const asked = /** @type {any[]} */ ([]);
      io.typeSolidsOf = async (/** @type {any[]} */ ...a) => { asked.push(a); return facts([], { name: 'Skåp', occurrences: 0, own: 0 }); }; press(pen); await until(() => dialog('[data-type-solids-state="drawn"]'), 20000, 'the form'); assert.deepEqual([asked[0][1], asked[0][2].length], [ref, 1]); assert.ok(dialog('[data-solids-go] button').disabled, 'nothing is drawn yet');
      // The floor's plane is chosen; a rectangle drawn on it by clicks in the profile's own dialog.
      press(dialog('[data-solids-draw]')); const pad = await until(() => dialog('[data-profile-form] svg'), 10000, 'the outline'); const box = pad.getBoundingClientRect(); for (const [x, y] of [[100, 300], [300, 300], [300, 100], [100, 100]]) pad.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: box.left + x / 400 * box.width, clientY: box.top + y / 400 * box.height }));
      /*drawn*/ const save = Array.from(pad.closest('dialog').querySelectorAll('button')).find((b) => b.textContent.trim() === t('solids.outline.save')); assert.ok(save, 'Använd konturen'); /** @type {any} */ (save).click(); await until(() => dialog('[data-solids-body="0"]'), 10000, 'a body'); await until(() => !dialog('[data-solids-go] button').disabled, 5000, 'the form may be used');
      /*body*/ press(dialog('[data-solids-go]')); await until(() => { const row = q('.dm-left [data-object-waiting]'); return row && row.textContent.includes(t('object.new.formed')); }, 10000, 'the type has got its form'); await until(() => !q('.dm-right [data-object-used-form]'), 10000, 'no type lacks one');
      /*formed*/ // A type that is refused says why.
      io.typeSolidsOf = async () => ({ refused: "type 'Skåp' is made of parts: draw the types of its parts" }); press(await until(() => q('.dm-left [data-object-waiting-draw]'), 5000, 'again')); const no = await until(() => dialog('[data-solids-refused]'), 20000, 'why not'); assert.equal(no.textContent, t('core.err.solids.parts', { type: "'Skåp'" })); no.closest('dialog').close();
    } finally { io.typeSolidsOf = real; document.querySelectorAll('dialog[open]').forEach((x) => { /** @type {any} */ (x).close(); }); root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 240000);

  for (const schema of ['IFC4', 'IFC4X3_ADD2']) test(`type-solids with Python, ${schema}: a type begun is drawn, set out and drawn anew on a face`, async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const s = D.require('data/type-solids'); const step = D.require('data/ifc-step'); const recipes = D.require('data/recipes'); const io = D.require('data/ifc-ops'); const words = D.require('ai/core-words');
    const id = (await D.require('data/ifc-new').create({ name: 'Form ' + schema, schema, project: 'Prov', site: 'Tomt', building: 'Hus', storey: 'Plan 1' })).dataset.id; const fileOf = async () => new Uint8Array((await D.require('data/model').original(id)).bytes);
    const change = async (/** @type {string} */ name, /** @type {Array<[string, any]>} */ list) => { const cs = w.create(id + name); for (const [tool, args] of list) { const r = w.call(cs, tool, args, { by: 'hand' }); assert.ok(r.ok, tool + ': ' + JSON.stringify(r)); } const out = await io.previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); for (const x of out.report.notes || []) assert.ok(words.noteOf(x) !== x, 'in words: ' + x); io.forgetPreview(); await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id, title: name }); };
    const typeNow = async () => (await step.types(await fileOf())).types.find((/** @type {any} */ x) => x.name === 'Bänk');
    try {
      await change('begin', [['create_type', { name: 'Bänk', ifc_class: 'IfcFurnitureType' }]]); const type = (await typeNow()).guid; const none = await io.typeSolidsOf(id, type, []); assert.deepEqual([none.refused, none.solids], [null, []], JSON.stringify(none));
      const top = s.drawnOn(s.PLANES[0], SQUARE, [[[0.1, 0.1], [0.2, 0.1], [0.2, 0.2], [0.1, 0.2]]], 0.03); await change('draw', [['set_type_solids', { type, solids: s.written([top]) }], ['create_element', { storey: 'Plan 1', ifc_class: 'IfcFurniture', name: 'Bänk 1', type, at: [3, 4], z: 0, shape: null }]]);
      const got = await io.typeSolidsOf(id, type, []); assert.deepEqual([got.refused, got.occurrences, got.own, got.solids.length], [null, 1, 0, 1], JSON.stringify(got)); assert.deepEqual(s.sizeOf(got.solids[0]), [1.2, 0.4, 0.03]); assert.equal(got.solids[0].holes.length, 1);
      // A back on the face that looks away from the front, and the seat made thicker.
      const back = s.faces(got.solids[0], 0).find((/** @type {any} */ f) => f.z_axis[1] === 1); const bodies = [Object.assign(got.solids[0], { depth: 0.05, deep: true }), s.drawnOn(back, [[-0.6, 0], [0.6, 0], [0.6, 0.5], [-0.6, 0.5]], [], 0.02)];
      await change('again', [['set_type_solids', { type, solids: s.written(bodies) }]]); const after = await io.typeSolidsOf(id, type, []); assert.deepEqual(after.solids.map(s.sizeOf), [[1.2, 0.4, 0.05], [1.2, 0.5, 0.02]]); assert.deepEqual(after.solids[1].z_axis, [0, 1, 0]); assert.ok(Math.abs(after.solids[1].point[1] - 0.4) < 1e-6);
      // The seat's corners rounded and a hole cut through it (P-2642), as the core reads them back.
      const seatNow = after.solids[0]; const ring = [[0.2, -0.05], [0.3, -0.05], [0.3, 0.05], [0.2, 0.05]]; Object.assign(seatNow, { holes: s.cutThrough(seatNow, s.faces(seatNow, 0)[0], ring), outline: s.rounded(seatNow.outline, 0.05), drawn: true });
      await change('round', [['set_type_solids', { type, solids: s.written(after.solids) }]]); const round = (await io.typeSolidsOf(id, type, [])).solids[0]; assert.deepEqual([round.outline.length, round.outline.filter((/** @type {number[]} */ p) => p.length === 4).length, round.holes.length, s.sizeOf(round)], [8, 4, 2, [1.2, 0.4, 0.05]]);
      // The back turned into half a ring, and a recess in the seat (P-2642), as the core reads them back.
      const now = (await io.typeSolidsOf(id, type, [])).solids; assert.deepEqual([now[0].cuts, now[0].axis], [[], null]); const foot = s.faces(now[0], 0)[0]; Object.assign(now[0], { cuts: [s.pocket(foot, [[-0.1, -0.05], [0.1, -0.05], [0.1, 0.05], [-0.1, 0.05]], [], 0.01)], cut: true });
      Object.assign(now[1], { axis: s.axisBeside(now[1].outline, 'below', 0.1), angle: 180, depth: null, spun: true }); await change('turn', [['set_type_solids', { type, solids: s.written(now) }]]);
      const cutNow = (await io.typeSolidsOf(id, type, [])).solids; assert.deepEqual([cutNow[0].cuts.length, cutNow[0].cuts[0].depth, s.sizeOf(cutNow[0]), cutNow[1].angle, cutNow[1].depth], [1, 0.01, [1.2, 0.4, 0.05], 180, null], JSON.stringify(cutNow)); const side = s.besideOf(cutNow[1]); assert.deepEqual([side.side, Math.round(side.gap * 1e6) / 1e6], ['below', 0.1]);
      // And both engines draw it so, the recess wider and deeper beside a leg: web-ifc draws an arc with few sides, which takes some off half a ring.
      const engine = D.require('engines/ifc'); const seatIs = (0.48 - (4 - Math.PI) * 0.0025 - 0.02) * 0.05; const ringIs = Math.PI * (0.36 - 0.01) / 2 * 1.2;
      const drawn = async (/** @type {number} */ want, /** @type {number} */ off) => { for (const kind of ['ifclite', 'web-ifc']) { const got = await engine.meshes(await fileOf(), { engine: kind, workers: 1 }); assert.deepEqual(got.failed, [], kind); const size = Math.abs(got.stats[0][2]); assert.ok(got.stats.length === 1 && Math.abs(size - want) < off * want, `${kind}: ${size} of ${want} m3`); } };
      await drawn(seatIs - 0.0002 + ringIs, 0.05); Object.assign(cutNow[0], { cuts: [s.pocket(foot, [[-0.3, -0.05], [0.1, -0.05], [0.1, 0.15], [-0.3, 0.15]], [], 0.04)], cut: true });
      await change('deep', [['set_type_solids', { type, solids: s.written([cutNow[0], s.drawnOn(s.PLANES[0], [[1, -0.5], [1.1, -0.5], [1.1, -0.4], [1, -0.4]], [], 0.1)]) }]]); await drawn(seatIs - 0.0032 + 0.001, 0.02);
      // Its upper edges bevelled by 20 mm (P-2938): 0.2 dm2 off along the outline, which both engines draw.
      const plain = (await io.typeSolidsOf(id, type, [])).solids[0]; await change('edges', [['set_type_solids', { type, solids: s.written([Object.assign(plain, { edge: { as: 'bevel', size: 0.02, at: 'end' } })]) }]]);
      const edged = (await io.typeSolidsOf(id, type, [])).solids[0]; assert.ok(edged.cuts.length > 1, JSON.stringify(edged.cuts.length)); await drawn(seatIs - 0.0032 - 0.0002 * 3.1, 0.01);
      const no = await io.typeSolidsOf(id, type, [{ tool: 'nonsense' }]); assert.ok(no.refused && no.step, 'a step before it that cannot be carried out is said');
    } finally { await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 600000);
})();
