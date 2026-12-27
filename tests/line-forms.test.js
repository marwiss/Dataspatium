// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Väg och spår (P-82, core 1.62.0): a line from points to the core's lists and back (data/alignment-draft), the tools Linje, Svep
 * längs linje and Placera längs linje (ui/bearbeta/line-tools) with the steps they make, and the dialog (ui/bearbeta/line-form).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => D.ensure(['ai', 'bearbeta'], () => D.require('ai/write-tools'));
  const near = (a, b, d = 1e-4) => Math.abs(a - b) <= d;
  const POINTS = [[0, 0], [200, 0], [350, 150], [600, 150]];

  test('line forms: points become lines, transitions and arcs that touch both lines, and a profile its points again', async (assert) => {
    await ai();
    const d = D.require('data/alignment-draft');
    for (const o of [{ radius: 80 }, { radius: 80, transition: 40 }, { radius: 80, transition: 40, type: 'bloss' }, { radius: 80, transition: 40, type: 'viennese' }]) {
      const plan = d.planOf(POINTS, o); const line = d.lineOf(plan); const end = line.at(line.length);
      assert.ok(near(end.x, 600) && near(end.y, 150), `${o.type || (o.transition ? 'clothoid' : 'arc')}: ${JSON.stringify([end.x, end.y])}`);
      assert.deepEqual(plan.horizontal.map((g) => g.type), o.transition ? ['line', o.type || 'clothoid', 'arc', o.type || 'clothoid', 'line', o.type || 'clothoid', 'arc', o.type || 'clothoid', 'line'] : ['line', 'arc', 'line', 'arc', 'line']);
    }
    const refused = (pts, o) => { try { d.planOf(pts, o); return null; } catch (err) { return [err.key, err.at]; } };
    assert.deepEqual([refused(POINTS, { radius: 300 }), refused(POINTS, { radius: 80, transition: 200 }), refused([[0, 0], [10, 0], [0, 0.1]], { radius: 8 })], [['short', 3], ['long', 2], ['sharp', 2]]);
    const plan = d.planOf(POINTS, { radius: 80 }); const length = d.lineOf(plan).length;
    const points = [{ at: 0, height: 10, curve: 0 }, { at: 150, height: 16, curve: 80 }, { at: 300, height: 13, curve: 60 }, { at: Number(length.toFixed(6)), height: 14, curve: 0 }];
    for (const kind of ['parabola', 'arc']) {
      const profile = d.profileOf(points, length, kind); const line = d.lineOf(Object.assign({}, plan, profile));
      assert.ok(near(line.at(length).z, 14) && near(line.at(10).z, 10.4), kind + ' reaches the last point');
      assert.deepEqual(d.pointsOf(profile.start_height, profile.vertical, length), { points, kind });
    }
    const q = d.nearest(d.lineOf(plan), [100, 3]);
    assert.deepEqual([q.at, q.left], [100, 3], 'three metres to the left, 100 m along');
    assert.equal(d.nearest(d.lineOf(plan), [50, -2]).left, -2);
  });

  test('line forms: a profile and a cant that begin later, have a gap or end early are filled so that nothing moves, and it is said', async (assert) => {
    await ai();
    const d = D.require('data/alignment-draft'); const alignment = D.require('data/alignment'); const form = D.require('ui/bearbeta/line-form');
    const a = { name: 'Väg', horizontal: [{ type: 'LINE', x: 0, y: 0, direction: 0, k0: 0, k1: 0, length: 300, centre: 0 }], referents: [], frame: null, gauge: 1.5,
      vertical: [{ type: 'CONSTANTGRADIENT', from: 50, length: 50, height: 10, g0: 0.02, g1: 0.02 }, { type: 'PARABOLICARC', from: 120, length: 80, height: 12, g0: 0.02, g1: -0.01 }, { type: 'CONSTANTGRADIENT', from: 200, length: 40, height: 12.4, g0: -0.01, g1: -0.01 }],
      cant: [{ type: 'LINEARTRANSITION', from: 100, length: 40, left0: 0, left1: 0, right0: 0, right1: 0.06 }] };
    const was = alignment.lineOf(a); const draft = d.draftOf(a); const is = d.lineOf(draft);
    for (const x of [50, 75, 99, 121, 150, 180, 220, 239]) assert.ok(near(was.at(x).z, is.at(x).z), `${x}: ${was.at(x).z} ${is.at(x).z}`);
    assert.deepEqual([draft.filled, draft.start_height, d.lengthOf(draft.vertical), draft.cant.map((c) => [c.type, c.length, c.right])], [['profile', 'cant'], 9, 300, [['constant', 100, [0, 0]], ['linear', 40, [0, 0.06]], ['constant', 160, [0.06, 0.06]]]]);
    // By way of the points of the dialog too.
    const p = d.pointsOf(draft.start_height, draft.vertical, 300); const back = d.lineOf(Object.assign({}, draft, d.profileOf(p.points, 300, p.kind)));
    for (const x of [60, 150, 239]) assert.ok(near(was.at(x).z, back.at(x).z), 'points ' + x);
    const said = (x) => Array.from(form.create({ fresh: false, draft: d.draftOf(x) }).node.querySelectorAll('[data-line-filled]'), (e) => e.getAttribute('data-line-filled'));
    assert.deepEqual(said(a), ['profile', 'cant']);
    assert.deepEqual(said(Object.assign({}, a, { vertical: [{ type: 'CONSTANTGRADIENT', from: 0, length: 300, height: 1, g0: 0, g1: 0 }], cant: [] })), [], 'a whole one is as it is');
  });

  /** The tools with a storey turned by nothing, on the write tools' own change set. @param {any} [more] the options */
  function toolsOf(more = {}) {
    const w = D.require('ai/write-tools'); const cs = w.create('line-forms'); const words = D.require('ai/core-words');
    const s = /** @type {any} */ ({ tool: 'alignment', chain: [], drawn: [], hover: null, error: '', grid: 0 });
    const add = (name, args) => { const out = w.call(cs, name, args); s.error = out.error ? words.wordsOf(out.error) : ''; return !out.error; };
    const kit = { s, add, addAll: (list) => { const refs = []; return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); refs.push(ok ? (cs.ops[cs.ops.length - 1] || {}).ref || null : null); return ok; }); }, options: Object.assign({ schema: () => 'IFC4X3_ADD2', ops: () => cs.ops }, more), storeyArg: () => 'Väg', render: () => {}, toModel: (p) => p.slice(), fromModel: (p) => p.slice() };
    return { s, cs, w, kit, tools: D.require('ui/bearbeta/line-tools').create(kit), op: () => cs.ops[cs.ops.length - 1] };
  }
  /** A line of the steps, with a profile and a cant. */
  const LINE = { name: 'Spår 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 100 }, { type: 'clothoid', length: 40, end_radius: 400 }, { type: 'arc', length: 60, start_radius: 400 }],
    start_height: 10, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01 }], cant: [{ type: 'constant', length: 100, left: [0, 0], right: [0, 0] }, { type: 'linear', length: 40, left: [0, 0], right: [0, 0.06] }, { type: 'constant', length: null, left: [0, 0], right: [0.06, 0.06] }], rail_head_distance: 1.5, start_station: 12400 };

  test('line forms: a corner without a radius is drawn by clicking, chosen in the field or with the space bar, with its angle shown (P-1761)', async (assert) => {
    await ai();
    const d = D.require('data/alignment-draft'); const { t, i18n } = D.require('ui/base'); const at = [[0, 0], [100, 0], [100, 100], [200, 100], [300, 200]];
    // Corner, curve and a corner in turn: the way goes through the corners themselves and the curve touches its lines.
    const plan = d.planOf(at, { radius: 20, corners: [false, true, false, true, false] }); const line = d.lineOf(plan);
    assert.deepEqual(plan.horizontal.map((g) => [g.type, g.turn]), [['line', undefined], ['line', 90], ['arc', undefined], ['line', undefined], ['line', 45]]);
    assert.ok(near(line.at(line.length).x, 300) && near(line.at(line.length).y, 200) && near(line.at(100).x, 100) && near(line.at(100).y, 0) && !line.gap, JSON.stringify(line.at(line.length)));
    assert.deepEqual(d.planOf([[0, 0], [0, 0], [10, 0], [10, 10]], { radius: 200, corners: [false, false, true, false] }).horizontal.map((g) => g.turn), [undefined, 90], 'a point given twice moves no corner, and a corner needs no room for a curve');
    // A curve that begins in the corner itself, with a transition: its first segment has the turn.
    const l0 = 20 * Math.tan(Math.PI / 4); assert.deepEqual(d.planOf([[0, 0], [50, 0], [50, l0], [90, l0]], { radius: 20, corners: [false, true, false, false] }).horizontal.map((g) => [g.type, g.turn]), [['line', undefined], ['arc', 90], ['line', undefined]]);
    let sharp = null; try { d.planOf([[0, 0], [10, 0], [0, 0.1]], { radius: 8, corners: [false, true, false] }); } catch (err) { sharp = [err.key, err.at]; } assert.deepEqual(sharp, ['sharp', 2]);

    // The tool in the plan, a pixel a metre: by clicks, the field and the keys.
    const w = D.require('ai/write-tools'); const cs = w.create('corner'); let sketch = /** @type {any} */ ({ labels: [], lines: [] }); let schema = 'IFC4X3_ADD2';
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, axisOf: () => null, draftAt: () => null, snapNear: () => null, cornerNear: () => null, spaceAt: () => null, typeOf: () => '', select() {}, setSketch(x) { sketch = x; }, setTool(x) { this.tool = x; } };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: (name, args) => w.call(cs, name, args), types: () => [], schema: () => schema, ops: () => cs.ops });
    const until = async (what, fn) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await new Promise((r) => { setTimeout(r, 30); }); } throw new Error('waited for ' + what); };
    const key = (k) => { let held = false; bar.tool.key({ key: k, preventDefault() { held = true; }, stopImmediatePropagation() {} }); return held; };
    const label = () => sketch.labels.map((x) => x.text).join(' | '); const said = (kind, side, v) => t(`model.edit.alignment.${kind}.${side}`, { angle: i18n.formatNumber(v) });
    document.body.appendChild(bar.el);
    try {
      bar.use('alignment'); const meet = () => /** @type {any} */ (bar.el.querySelector('[data-model-tools-build="alignment.meet"]'));
      bar.tool.click(0, 0, {}); bar.tool.click(1000, 0, {}); bar.tool.move(1000, 1000, {}); assert.ok(label().includes(said('turned', 'left', 90)), label());
      // The space bar makes a corner of the point placed last, and once more a curve; held down it changes once.
      assert.ok(key(' '), 'the page does not scroll'); assert.ok(label().includes(said('corner', 'left', 90)), label()); assert.ok(sketch.lines.some((l) => l.some((p) => near(p[0], 1000, 1e-3) && near(p[1], 0, 1e-3)) && l.length > 3), 'the line goes through the corner');
      key(' '); assert.ok(label().includes(said('turned', 'left', 90)), label()); key(' ');
      bar.tool.click(1000, 1000, {}); assert.equal(label().includes(said('corner', 'left', 90)), true, 'without a pointer, as with a finger, the last turn stays shown: ' + label());
      const field = meet(); assert.equal(field.value, 'corner', 'the field says the same'); field.value = 'curve'; field.dispatchEvent(new Event('change'));
      bar.tool.move(2000, 1000, {}); assert.ok(label().includes(said('turned', 'right', 90)), label()); bar.tool.click(2000, 1000, {});
      // Backspace takes a point back and leaves the corners before it.
      bar.tool.click(2500, 1000, {}); key('Backspace'); key('Enter');
      const dialog = await until('the dialog', () => document.querySelector('dialog[open] [data-line-form]')); assert.equal(/** @type {any} */ (dialog.querySelector('[data-line-cell="plan.turn.1"]')).value.replace(',', '.'), '90');
      const make = /** @type {any} */ (dialog.closest('dialog')).querySelector('.dm-dialog-actions dm-button[variant="primary"]'); (make.querySelector('button') || make).click(); await until('the step', () => cs.ops.length);
      const op = cs.ops[0]; assert.deepEqual([op.tool, op.horizontal.map((g) => [g.type, g.turn || null])], ['create_alignment', [['line', null], ['line', 90], ['arc', null], ['line', null]]]);
      schema = 'IFC4'; assert.ok(!key(' '), 'nothing to choose before IFC 4.3');
    } finally { document.querySelectorAll('dialog[open]').forEach((x) => { /** @type {any} */ (x).close(); }); bar.destroy(); bar.el.remove(); }
  });

  test('line forms: a road body: its layers fall as its surface, widen downwards and reach their sides (P-82)', async (assert) => {
    await ai();
    const { layersOf } = D.require('data/road-body');
    const plain = layersOf({ width: 4, layers: { wearing: 0.1, base: 0.2, subbase: 0 }, fall: 0, way: 'none', side: 1 });
    assert.deepEqual(plain.map((y) => [y.layer, y.outline, Number(y.area.toFixed(6))]), [['wearing', [[-2.1, -0.1], [2.1, -0.1], [2, 0], [-2, 0]], 0.41], ['base', [[-2.3, -0.3], [2.3, -0.3], [2.1, -0.1], [-2.1, -0.1]], 0.88]]);
    const one = layersOf({ width: 6, layers: { wearing: 0.5 }, fall: 0.02, way: 'left', side: 2 })[0].outline;
    assert.deepEqual([one[2], one[3]], [[3, -0.06], [-3, 0.06]], 'to the left, whose points have x over 0');
    for (const p of one.slice(0, 2)) assert.ok(near(p[1], -0.02 * p[0] - 0.5), 'the layer’s underside is parallel to the surface: ' + p);
    assert.ok(near(one[1][0] - 3, 2 * (one[2][1] - one[1][1])) && near(-3 - one[0][0], 2 * (one[3][1] - one[0][1])), 'both sides go 2 m out for each metre down');
    assert.deepEqual(layersOf({ width: 6, layers: { wearing: 0.5 }, fall: 0.5, way: 'both', side: 2 }), [], 'sides as flat as the fall never meet the layer');
  });

  test('line forms: what a road digs and fills along its line, from the model’s own terrain, and what the terrain does not reach (P-82)', async (assert) => {
    await ai();
    const m = D.require('data/road-masses'); const { layersOf } = D.require('data/road-body'); const drafts = D.require('data/alignment-draft');
    // A ground that rises from 9 m at y −40 to 11 m at y 40, from x −10 to 90, in two triangles.
    const ground = m.groundOf([{ points: [-10, -40, 9, 90, -40, 9, 90, 40, 11, -10, 40, 11], triangles: [0, 1, 2, 0, 2, 3] }]);
    assert.deepEqual([ground(0, 0), ground(50, 40), ground(95, 0)].map((z) => (z === null ? null : Number(z.toFixed(6)))), [10, 11, null]);
    const line = drafts.lineOf({ start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 100 }], start_height: 10, vertical: [{ type: 'gradient', length: null, start_gradient: 0 }], cant: [], referents: [] });
    const layers = layersOf({ width: 4, layers: { wearing: 0, base: 0, subbase: 0.5 }, fall: 0, way: 'none', side: 0 });
    // Plumb sides and a box 4 m wide and 0.5 m deep in a ground that leans across: 2 m² to dig, nothing to fill.
    const got = await m.massesOf(line, ground, { layers, side: 0 });
    assert.deepEqual([got.sections.length, Number(got.cut.toFixed(3)), Number(got.fill.toFixed(3)), got.known, got.length], [21, 180, 0, 90, 100], 'the last 10 m lie outside the terrain');
    assert.deepEqual(got.sections[20].cut, null);
    // Lifted 1.5 m it is only filled: its underside lies 1 m over the ground, and slopes of 1:1 go down on both sides.
    const up = m.sectionOf(() => -1.5, [[-2, -0.5], [2, -0.5]], 1);
    assert.ok(up && up.cut === 0 && near(up.fill, 4 + 1, 0.02), JSON.stringify(up));
    const down = m.sectionOf(() => 1, [[-2, -1], [2, -1]], 1.5);
    assert.ok(down && down.fill === 0 && near(down.cut, 8 + 6, 0.1), JSON.stringify(down));
    assert.equal(m.sectionOf((x) => (x > 3 ? null : 1), [[-2, -1], [2, -1]], 1.5), null, 'a slope that leaves the terrain is not guessed');
    assert.deepEqual(m.rowsOf(got, String)[1], ['5', 5, 2, 0, 10, 0, 10]);
  });

  test('line forms: Svep längs linje makes rails, kerbs and beds between two clicks or all along, and Placera längs linje stands the marked ones', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const x = toolsOf({ marked: () => ['2Pz5Yd8vR3tQw0Ks6Lm1Xa', '1Hn4Uc7wT9sPe2Jr5Gb8Vo'] }); const { sweep, along, state } = x.tools;
    x.s.tool = 'sweep'; sweep.place([10, 1]);
    assert.equal(x.s.error, t('model.edit.alignment.none'), 'no line yet');
    assert.ok(x.kit.add('create_alignment', LINE), x.s.error);
    assert.deepEqual(x.tools.lines().map((y) => [y.ref, y.name, Math.round(y.line.length), y.line.station(0)]), [['new-1', 'Spår 1', 200, 12400]]);
    state.sweep.follow = 'cant';
    sweep.place([80, 1]); assert.equal(x.cs.ops.length, 1, 'the first click is where it begins');
    // As wide as it will be while the pointer moves, one for each rail.
    x.s.hover = [20, -1]; const strips = sweep.sketch().filter((y) => y.pts.length > 4 && y.pts[0].join() === y.pts[y.pts.length - 1].join()); x.s.hover = null;
    assert.deepEqual(strips.map((y) => [Math.min(...y.pts.map((p) => p[1])), Math.max(...y.pts.map((p) => p[1]))].map((v) => Math.round(v * 1000) / 1000)), [[0.675, 0.825], [-0.825, -0.675]]);
    sweep.place([20, -1]);
    assert.equal(x.s.error, '');
    assert.deepEqual(x.cs.ops.slice(1).map((o) => [o.ifc_class, o.predefined_type, o.storey, o.shape.alignment.id, o.shape.alignment.from, o.shape.alignment.to, o.shape.alignment.offset_lateral, o.shape.alignment.follow]),
      [['IfcRail', 'RAIL', 'Väg', 'new-1', 20, 80, 0.75, 'cant'], ['IfcRail', 'RAIL', 'Väg', 'new-1', 20, 80, -0.75, 'cant']]);
    // In the plan each lies along the line, as wide as its profile, and the line itself is drawn.
    const box = (pts) => [0, 1].map((i) => pts.map((p) => p[i])).map((v) => [Math.min(...v), Math.max(...v)].map((n) => Math.round(n * 1000) / 1000));
    const [drawn, left, right] = x.cs.ops.map((o) => x.tools.draftOf(o, (p) => p)[0]);
    assert.deepEqual([drawn.line[0], drawn.site, left.ref], [[0, 0], true, x.cs.ops[1].ref]);
    assert.deepEqual([box(left.outline), box(right.outline)], [[[20, 80], [0.675, 0.825]], [[20, 80], [-0.825, -0.675]]]);
    assert.deepEqual([x.tools.draftOf({ tool: 'create_wall' }, (p) => p), D.require('viz/ol-storey').draftOf(x.cs.ops[1])], [null, []], 'never at the origin');
    // A kerb along points drawn, its top 0.12 m over the storey.
    Object.assign(state.sweep, { kind: 'kerb', way: 'points', width: 0.12, height: 0.3, top: 0.12 });
    for (const q of [[0, 5], [10, 5], [10, 15], [10, 15]]) sweep.place(q);
    assert.deepEqual([x.s.error, x.op().ifc_class, x.op().shape.path, x.s.chain.length], ['', 'IfcKerb', [[0, 5, -0.03], [10, 5, -0.03], [10, 15, -0.03]], 0]);
    // A noise barrier: IFC has no kind of wall for it, so its name is the object type; as high as given over the line.
    Object.assign(state.sweep, { kind: 'noise', way: 'line', width: 0.12, height: 3, top: 3, left: 6, both: false, follow: 'profile' });
    sweep.place([20, 1]); sweep.place([80, 1]);
    assert.deepEqual([x.s.error, x.op().ifc_class, x.op().predefined_type, x.op().object_type, x.op().shape.alignment.offset_lateral, x.op().shape.alignment.offset_vertical, Math.min(...x.op().shape.outline.map((p) => p[1]))],
      ['', 'IfcWall', 'USERDEFINED', t('model.edit.sweep.kind.noise'), 6, 3, -3]);
    // A road in layers: one part for each, named after it, along the whole line; without a layer nothing is made.
    Object.assign(state.sweep, { kind: 'road', width: 6, top: 0, left: 0, both: false, name: 'Infart' }); const had = x.cs.ops.length;
    sweep.place([20, 1]); sweep.place([80, 1]);
    assert.deepEqual([x.s.error].concat(x.cs.ops.slice(had, had + 3).map((o) => [o.name, o.ifc_class, o.predefined_type, o.shape.outline.length])), ['', ...['wearing', 'base', 'subbase'].map((k) => ['Infart, ' + t('model.edit.sweep.layer.' + k), 'IfcCourse', 'PAVEMENT', 6])]);
    // Each layer gets its material, and that a look of its own in 3D unless the model or a step has the material (P-833).
    const name = (k) => t('model.edit.sweep.material.' + k); const layers = x.cs.ops.slice(had, had + 3).map((o) => o.ref);
    const looks = (/** @type {number} */ from) => x.cs.ops.slice(from).filter((o) => !['create_pavement', 'set_properties'].includes(o.tool));
    assert.deepEqual(looks(had + 3).map((o) => (o.tool === 'assign' ? [o.ids, o.material, o.category || null] : [o.material, o.surface.colour])),
      [[[layers[0]], name('wearing'), null], [name('wearing'), '#3F3F44'], [[layers[1]], name('base'), 'stone'], [name('base'), '#8C8881'], [[layers[2]], name('subbase'), 'stone'], [name('subbase'), '#A3988A']]);
    const known = x.cs.ops.length; sweep.place([90, 1]); sweep.place([120, 1]); assert.deepEqual(looks(known).map((o) => o.tool), ['create_element', 'create_element', 'create_element', 'assign', 'assign', 'assign'], 'a step has the looks');
    x.cs.ops.length = had + 3; x.kit.options.materials = () => [name('wearing')]; sweep.place([90, 1]); sweep.place([120, 1]);
    assert.deepEqual(looks(had + 6).map((o) => [o.tool, o.material]), [['assign', name('wearing')], ['assign', name('base')], ['set_material_style', name('base')], ['assign', name('subbase')], ['set_material_style', name('subbase')]], 'the model has asphalt of its own');
    x.cs.ops.length = had + 3;
    const [top, below] = x.cs.ops.slice(had).map((o) => o.shape.outline);
    assert.deepEqual(top.slice(3).slice().reverse(), [[-3, -0.075], [0, 0], [3, -0.075]], 'it falls 2.5 % from its middle');
    assert.deepEqual(below.slice(3), top.slice(0, 3).slice().reverse(), 'each layer lies on the next');
    // Räkna schakt och fyll stands there when the model has a terrain, and its sections become a table.
    for (const k of ['num', 'optionalNumber', 'textField']) x.kit[k] = () => document.createElement('span');
    let saved = /** @type {any} */ (null); const press = (name) => { const b = sweep.fields().find((el) => el.getAttribute && el.getAttribute('data-model-tools-build') === name); if (b) /** @type {any} */ (b).click(); return !!b; };
    assert.equal(press('sweep.masses'), false, 'no terrain');
    x.kit.options.ground = () => ({ key: 'g', read: async () => [{ points: [-50, -80, 11, 400, -80, 11, 400, 80, 11, -50, 80, 11], triangles: [0, 1, 2, 0, 2, 3] }] }); x.kit.options.saveTable = (table) => { saved = table; };
    assert.ok(press('sweep.masses')); for (let i = 0; i < 100 && !sweep.fields().some((el) => el.getAttribute('data-model-tools-build') === 'sweep.masses.sum'); i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(press('sweep.masses.save'), x.s.error); assert.deepEqual([saved.columns.length, saved.rows.length, saved.rows[0][2] > 10], [7, 41, true], JSON.stringify(saved.rows[0]));
    assert.deepEqual(saved.columns.map((c) => c.name), ['station', 'distance', 'cut', 'fill', 'cutsum', 'fillsum', 'surplus'].map((k) => t('model.edit.sweep.masses.col.' + k)), 'named in the language of the interface');
    // Forma terrängen moulds the ground under the lowest layer: one step, or one for each side.
    assert.equal(press('sweep.grade'), false, 'no terrain to form');
    x.kit.options.terrains = () => [{ id: 44, name: 'Mark' }, { id: 45, name: null }]; const steps = x.cs.ops.length;
    // Of two the one under the line is formed, when none is chosen: the other has no surface there.
    x.kit.options.ground = () => ({ key: 'g', read: async () => [{ id: 45, points: [900, 0, 0, 901, 0, 0, 900, 1, 0], triangles: [0, 1, 2] }, { id: 44, points: [-50, -80, 11, 400, -80, 11, 400, 80, 11, -50, 80, 11], triangles: [0, 1, 2, 0, 2, 3] }] });
    const tick = () => new Promise((r) => setTimeout(r, 30));
    assert.ok(press('sweep.grade'), x.s.error); await tick();
    const under = below.length && x.cs.ops[had + 2].shape.outline.slice(0, 3);
    assert.deepEqual([x.s.error, x.cs.ops.length, x.op().tool, x.op().id, x.op().alignment, x.op().section, near(x.op().slope, 1 / 1.5)], ['', steps + 1, 'grade_terrain', 44, x.cs.ops[had].shape.alignment.id, under.slice().sort((a, b) => a[0] - b[0]), true]);
    assert.ok(x.w.describe(x.op()).includes('1:' + D.require('ui/i18n').formatNumber(1.5)), x.w.describe(x.op()));
    Object.assign(state.sweep, { land: '45', both: true, left: 5, top: 0.2 }); press('sweep.grade'); await tick();
    const mean = (op) => Number(((op.section[0][0] + op.section[2][0]) / 2).toFixed(4));
    assert.deepEqual([x.cs.ops.length, x.op().id, mean(x.cs.ops[steps + 1]), mean(x.op()), near(x.op().section[1][1], under[1][1] + 0.2)], [steps + 3, 45, 5, -5, true], 'a road on each side of the line');
    state.sweep.side = 0; press('sweep.grade'); await tick(); assert.deepEqual([x.s.error, x.cs.ops.length], [t('model.edit.sweep.grade.side'), steps + 3]);
    Object.assign(state.sweep, { side: 1.5, both: false, left: 0, top: 0 }); x.cs.ops.length = steps;
    state.sweep.layers = { wearing: 0, base: 0, subbase: 0 }; sweep.place([20, 1]); sweep.place([80, 1]);
    assert.deepEqual([x.s.error, x.cs.ops.length], [t('model.edit.sweep.nolayers'), had + 3]);
    x.s.tool = 'along'; along.place([20, 0]);
    assert.equal(x.s.error, t('model.edit.along.nospacing'));
    Object.assign(state.along, { spacing: '25', left: 3 }); along.place([20, 0.4]);
    assert.deepEqual([x.s.error, x.op().tool, x.op().alignment, x.op().distance, x.op().spacing, x.op().offset_lateral, x.op().follow], ['', 'place_along', 'new-1', 20, 25, 3, 'plan']);
    // A step that changes the line is seen by the tools at once.
    assert.ok(x.kit.add('edit_alignment', { id: 'new-1', name: 'Spår A', horizontal: [{ type: 'line', length: 200 }] }), x.s.error);
    assert.deepEqual(x.tools.lines().map((y) => [y.name, y.line.at(200).y]), [['Spår A', 0]]);
    for (const op of x.cs.ops) { const said = x.w.describe(op); assert.ok(said && !/ai\.change|undefined|\{/.test(said), String(said)); }
    // A profile of one's own along points, in any version of IFC, closed by the first point again.
    for (const [schema, type] of [['IFC4X3_ADD2', 'MOLDING'], ['IFC4', 'MOLDING'], ['IFC2X3', 'USERDEFINED']]) {
      const y = toolsOf({ schema: () => schema }); y.s.tool = 'sweep'; const run = y.tools.sweep;
      Object.assign(y.tools.state.sweep, { kind: 'own', way: 'points' });
      run.place([0, 0]);
      assert.deepEqual([y.s.error, y.s.chain.length], [t('model.edit.sweep.noprofile'), 0]);
      y.s.error = ''; Object.assign(y.tools.state.sweep, { outline: [[0, 0], [0.02, 0], [0.02, 0.05], [0, 0.07]], level: 2.3 });
      for (const q of [[0, 0], [4, 0], [4, 3], [0, 0]]) run.place(q);
      assert.deepEqual([y.s.error, y.op().ifc_class, y.op().predefined_type, y.op().shape.profile, y.op().shape.outline.length, y.op().shape.path, y.s.chain.length],
        ['', 'IfcCovering', type, 'polygon', 4, [[0, 0, 2.3], [4, 0, 2.3], [4, 3, 2.3], [0, 0, 2.3]], 0]);
      y.tools.state.sweep.as = 'footing'; for (const q of [[0, 0], [4, 0], [4, 0]]) run.place(q);
      assert.deepEqual([y.s.error, y.op().ifc_class, y.op().predefined_type, y.op().shape.path.length], ['', 'IfcFooting', 'STRIP_FOOTING', 2]);
    }
    const old = toolsOf({ schema: () => 'IFC4' }); old.s.tool = 'alignment'; old.tools.alignment.place([0, 0]);
    assert.equal(old.s.error, t('model.edit.alignment.schema', { schema: 'IFC4' }));
  });

  test('line forms: the dialog gives a new line, and of one there is only what was changed', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const form = D.require('ui/bearbeta/line-form'); const d = D.require('data/alignment-draft');
    const set = (f, sel, v) => { const el = /** @type {any} */ (f.node.querySelector(sel)); if (!el) throw new Error('no field ' + sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const press = (f, sel) => { const el = /** @type {any} */ (f.node.querySelector(sel)); (el.querySelector('button') || el).click(); };
    const said = (f) => { try { f.result(); return ''; } catch (err) { return f.errorOf(err); } };
    const host = document.createElement('div'); document.body.appendChild(host);
    try {
      const f = form.create({ fresh: true, draft: Object.assign({ name: 'Linje 1' }, d.planOf(POINTS, { radius: 80 })) }); host.appendChild(f.node);
      for (const el of f.node.querySelectorAll('[data-line-field], dm-input[data-line-cell], dm-select[data-line-cell], [data-line-start], [data-line-add]')) assert.ok(el.getAttribute('title') || el.getAttribute('data-tip') || el.querySelector('[data-tip]'), 'a tip: ' + el.outerHTML.slice(0, 120));
      assert.equal(f.node.querySelectorAll('[data-line-sketch="plan"] polyline').length, 1, 'the line drawn');
      press(f, '[data-line-start="profile"]');
      set(f, '[data-line-cell="profile.height.0"]', '10'); set(f, '[data-line-cell="profile.height.1"]', '16,5'); press(f, '[data-line-add="profile.0"]');
      set(f, '[data-line-cell="profile.at.1"]', '200'); set(f, '[data-line-cell="profile.height.1"]', '14'); set(f, '[data-line-cell="profile.curve.1"]', '60');
      assert.equal(f.node.querySelector('[data-line-cell="profile.gradient.1"]').textContent, '2 %');
      assert.equal(f.node.querySelectorAll('[data-line-sketch="profile"] polyline').length, 1);
      set(f, '[data-line-field="station"]', '1000');
      const got = f.result().line;
      assert.deepEqual([got.name, got.start_height, got.vertical.map((v) => v.type), got.start_station, 'cant' in got], ['Linje 1', 10, ['gradient', 'parabola', 'gradient'], 1000, false]);
      set(f, '[data-line-cell="plan.length.0"]', '');
      assert.equal(said(f), t('line.err.length', { n: 1 }));
      assert.ok(!/line\.(\w+\.)*\w+|\{\w+\}/.test(f.node.textContent), 'every text is there: ' + f.node.textContent.slice(0, 300));
      f.node.remove();
      // A corner where the second segment begins (P-1158); the first has none.
      const c = form.create({ fresh: true, draft: { name: 'Stig', start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 20 }, { type: 'line', length: 20, turn: 90 }, { type: 'arc', length: 10, start_radius: 50 }] } }); host.appendChild(c.node);
      assert.equal(c.node.querySelector('[data-line-cell="plan.turn.0"]').textContent, '–'); set(c, '[data-line-cell="plan.turn.2"]', '-30,5'); assert.deepEqual(c.result().line.horizontal.map((g) => g.turn), [undefined, 90, -30.5]);
      set(c, '[data-line-cell="plan.turn.2"]', '200'); assert.equal(said(c), t('line.err.turn', { n: 3 })); set(c, '[data-line-cell="plan.turn.2"]', ''); assert.deepEqual(c.result().line.horizontal.map((g) => g.turn), [undefined, 90, undefined]);
      press(c, '[data-line-remove="plan.0"]'); assert.deepEqual(c.result().line.horizontal.map((g) => g.turn), [undefined, undefined], 'the first segment goes the line\'s own way'); c.node.remove();

      const x = toolsOf(); assert.ok(x.kit.add('create_alignment', LINE), x.s.error);
      const e = form.create({ fresh: false, draft: x.tools.lines()[0].draft }); host.appendChild(e.node);
      assert.equal(said(e), t('line.err.same'));
      set(e, '[data-line-cell="cant.right1.1"]', '80'); set(e, '[data-line-cell="cant.right0.2"]', '80'); set(e, '[data-line-cell="cant.right1.2"]', '80');
      const cant = e.result();
      assert.deepEqual([Object.keys(cant.line), cant.line.cant[1].right, cant.referents], [['cant', 'rail_head_distance'], [0, 0.08], null]);
      // A longer line takes its profile and its cant along.
      set(e, '[data-line-cell="plan.length.0"]', '150');
      const longer = e.result().line;
      assert.deepEqual([longer.horizontal[0].length, longer.vertical.length, longer.cant.length], [150, 1, 3]);
      assert.ok(x.kit.add('edit_alignment', Object.assign({ id: 'new-1' }, longer)), x.s.error);
      press(e, '[data-line-add="stations.0"]');
      assert.deepEqual(e.result().referents, [{ distance: 0, station: 12400 }, { distance: 100, station: 12500 }]);
    } finally { host.remove(); }
  });

  test('line forms: a profile of one\'s own along points stops at the door openings beside it when asked to, whichever side the wall is on (P-784)', async (assert) => {
    await ai();
    const plan = { voids: [{ low: 0, high: 2.1, ring: [[2, -0.2], [2.9, -0.2], [2.9, 0], [2, 0]] }, { low: 0.9, high: 2.1, ring: [[4, -0.2], [5, -0.2], [5, 0], [4, 0]] }], axes: [], outlines: [] };
    const board = (more) => {
      const x = toolsOf({ schema: () => 'IFC4', planOf: () => plan, types: () => [] }); x.s.tool = 'sweep'; Object.assign(x.kit, { storey: () => ({}), keyOf: () => 'Plan 1' });
      Object.assign(x.tools.state.sweep, { kind: 'own', way: 'points', outline: [[0, 0], [0.02, 0], [0.02, 0.05], [0, 0.07]], level: 0 }, more || {});
      return x;
    };
    const paths = (x) => x.cs.ops.map((o) => o.shape.path.map((p) => p.slice(0, 2).concat(p[2])));
    const cut = [[[0, 0, 0], [2, 0, 0]], [[2.9, 0, 0], [6, 0, 0]]];
    const x = board(); x.tools.sweep.place([0, 0]); x.s.hover = [6, 0];
    assert.deepEqual(x.tools.sweep.sketch().map((l) => l.pts.map((p) => p.map((v) => Number(v.toFixed(3)) + 0))), [[[2, 0.1], [2, -0.1]], [[2.9, -0.1], [2.9, 0.1]]], 'where it stops is seen while it is drawn');
    x.s.hover = null; x.tools.sweep.place([6, 0]); x.tools.sweep.place([6, 0]);
    assert.deepEqual([x.s.error, paths(x)], ['', cut], 'a piece on each side of the door, and past the window over it');
    // The other way along the wall, which then lies on the other side of the line.
    const y = board(); for (const q of [[6, 0], [0, 0], [0, 0]]) y.tools.sweep.place(q);
    assert.deepEqual([y.s.error, paths(y)], ['', [[[6, 0, 0], [2.9, 0, 0]], [[2, 0, 0], [0, 0, 0]]]]);
    // Higher than the door, or without the choice, it goes on; round a room the last piece goes on into the first.
    for (const more of [{ level: 2.3 }, { leave: false }]) { const z = board(more); for (const q of [[0, 0], [6, 0], [6, 0]]) z.tools.sweep.place(q); assert.deepEqual([z.s.error, z.cs.ops.length], ['', 1], JSON.stringify(more)); }
    const room = board({ level: 1 }); for (const q of [[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]]) room.tools.sweep.place(q);
    assert.deepEqual([room.s.error, paths(room)], ['', [[[5, 0, 1], [6, 0, 1], [6, 4, 1], [0, 4, 1], [0, 0, 1], [2, 0, 1]], [[2.9, 0, 1], [4, 0, 1]]]]);
    const inside = board(); for (const q of [[2.1, 0], [2.8, 0], [2.8, 0]]) inside.tools.sweep.place(q);
    assert.ok(inside.s.error && !inside.cs.ops.length && inside.s.chain.length === 2, 'nothing is left of a line within the door, and it is said');
  });

  test('line forms: with openings left free a profile of one\'s own follows a curved wall between two points, and stops at its door', async (assert) => {
    await ai();
    // A quarter of a circle round the origin, its axis 5 m out, of the steps; the profile along its inner side.
    const r = Math.SQRT1_2 * 5; const wall = { tool: 'create_wall', ref: 'new-1', storey: 'Väg', start: [5, 0], through: [r, r], end: [0, 5], thickness: 0.2 };
    const door = { tool: 'create_opening', wall_id: 'new-1', offset: 3, width: 0.9, height: 2.1, sill: 0 };
    const board = (steps, leave = true) => {
      const x = toolsOf({ schema: () => 'IFC4', planOf: () => null, types: () => [], pending: () => steps }); x.s.tool = 'sweep'; Object.assign(x.kit, { storey: () => ({}), keyOf: () => 'Plan 1' });
      Object.assign(x.tools.state.sweep, { kind: 'own', way: 'points', outline: [[0, 0], [0.02, 0], [0.02, 0.05], [0, 0.07]], level: 0, leave });
      return x;
    };
    const along = (x) => { for (const q of [[4.9, 0], [0, 4.9], [0, 4.9]]) x.tools.sweep.place(q); assert.equal(x.s.error, ''); return x.cs.ops.map((o) => o.shape.path); };
    const x = board([wall]); x.tools.sweep.place([4.9, 0]); x.s.hover = [0, 4.9];
    const bow = x.tools.sweep.curve([4.9, 0], [0, 4.9]); assert.ok(near(bow.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - bow[i][0], p[1] - bow[i][1]), 0), 4.9 * Math.PI / 2, 0.01), 'measured along the wall (P-834)');
    assert.deepEqual([x.tools.sweep.curve([4.9, 0], [0, 0]), board([wall], false).tools.sweep.curve([4.9, 0], [0, 4.9])], [null, null]);
    const drawn = x.tools.sweep.sketch(); assert.ok(drawn.length === 1 && drawn[0].pts.length > 10, 'the curve is seen while it is drawn');
    x.s.hover = null; x.s.chain = [];
    const [one, ...rest] = along(x);
    assert.ok(!rest.length && one.length > 10 && one.length <= 100 && one.every((p) => near(Math.hypot(p[0], p[1]), 4.9, 1e-3)), 'one, along the wall\'s side');
    const two = along(board([wall, door])); const deg = (p) => Math.atan2(p[1], p[0]) * 180 / Math.PI;
    assert.equal(two.length, 2, 'a piece on each side of the door');
    for (const [p, way] of [[two[0][two[0].length - 1], -1], [two[1][0], 1]]) assert.ok(near(deg(p), (3.45 / 5 + way * Math.asin(0.45 / 4.9)) * 180 / Math.PI, 0.3), String(deg(p)));
    assert.equal(along(board([wall, door], false))[0].length, 2, 'straight without the choice');
  });

  test('line forms: the plan has the outline of what is swept along a line, a transition and a cant too, and leaves a curve it cannot follow unread', async (assert) => {
    await ai();
    const step = D.require('data/ifc-step'); const { inPlan } = D.require('data/alignment'); const text = D.require('tests/fixtures/road-fixture').text(1);
    const read = async (s) => { const got = await step.plan(new TextEncoder().encode(s)); return got.storeys[0]; };
    const area = (ring) => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2);
    const road = await read(text);
    assert.deepEqual([road.unread, road.outlines.map((o) => [o.type, o.from, Math.round(area(o.rings[0]))])], [{}, [['IfcCourse', 'body', 523], ['IfcCourse', 'body', 563], ['IfcCourse', 'body', 669]]]);
    const has = (ring, q) => ring.some((p) => near(p[0], q[0], 2e-3) && near(p[1], q[1], 2e-3)); const w = 3.077922;
    const beside = (e, l) => [e.x - Math.sin(e.heading) * l, e.y + Math.cos(e.heading) * l];
    const arc = { type: 'CIRCULARARC', x: 36, y: -4, direction: 0, k0: 1 / 70, k1: 1 / 70, length: 45 };
    for (const l of [w, -w]) { assert.ok(has(road.outlines[0].rings[0], [-4, -4 + l]), 'where it begins'); assert.ok(has(road.outlines[0].rings[0], beside(inPlan(arc, 45), l)), 'where it ends'); }
    // The arc as a clothoid from a straight line to the same radius: the end is another, and a file whose segments do not meet is not guessed.
    const bend = { type: 'CLOTHOID', x: 36, y: -4, direction: 0, k0: 0, k1: 1 / 70, length: 45 }; const end = inPlan(bend, 45);
    const loose = text.replace('#86=IFCCIRCLE(#85,70.)', `#86=IFCCLOTHOID(#85,${Math.sqrt(70 * 45)})`); const tight = loose.replace(/#91=IFCCARTESIANPOINT\(\([^)]*\)\)/, `#91=IFCCARTESIANPOINT((${end.x},${end.y}))`);
    assert.deepEqual([(await read(loose)).unread, (await read(loose)).outlines.length], [{ IfcCourse: 3 }, 0]);
    const spiral = await read(tight); assert.ok(has(spiral.outlines[0].rings[0], beside(end, w)) && has(spiral.outlines[0].rings[0], beside(end, -w)), JSON.stringify(end));
    // Along the cant's curve it is the same line in plan, and only then the engine is said to draw it straight.
    const cant = text.replace(/IFCSECTIONEDSOLIDHORIZONTAL\(#116,/g, 'IFCSECTIONEDSOLIDHORIZONTAL(#900,').replace('ENDSEC;\nEND-ISO', '#900=IFCSEGMENTEDREFERENCECURVE((#107),.F.,#116,$);\nENDSEC;\nEND-ISO');
    assert.deepEqual((await read(cant)).outlines, road.outlines);
    const swept = async (s, key) => (await step.details('alignments', key, async () => new TextEncoder().encode(s))).swept;
    assert.deepEqual([await swept(text, 'prov-svep-1'), await swept(cant, 'prov-svep-2')], [0, 3]);
  });

  test('line forms: a profile of one\'s own is clicked or written corner by corner in millimetres, mirrored and checked', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const form = D.require('ui/bearbeta/profile-form');
    const f = form.create(null); document.body.appendChild(f.node); const q = (sel) => /** @type {any} */ (f.node.querySelector(sel));
    const said = () => { try { return f.result(); } catch (err) { return err.message; } };
    try {
      assert.equal(said(), t('profile.err.few', { most: 64 }));
      // The line in the middle of the drawing, 100 mm to each side: what is left of it is to the left.
      for (const [x, y] of [[200, 200], [160, 200], [160, 100], [200, 60.7], [200, 200]]) f.click(x, y);
      assert.deepEqual(said(), [[0, 0], [0.02, 0], [0.02, 0.05], [0, 0.07]]);
      assert.equal(q('[data-profile-facts]').textContent, t('profile.size', { width: '20', height: '70', n: 4 }));
      const cell = q('[data-profile-cell="2.0"]'); cell.value = '12,5'; cell.dispatchEvent(new Event('change'));
      assert.deepEqual(said()[2], [0.0125, 0.05]);
      f.node.style.width = '300px'; assert.ok(f.node.scrollWidth <= f.node.clientWidth + 1 && q('table').scrollWidth > 300, `the table scrolls by itself in a narrow window: ${f.node.scrollWidth}/${f.node.clientWidth}`); f.node.style.width = '';
      const press = (sel) => { const el = q(sel); (el.querySelector('button') || el).click(); };
      press('[data-profile="mirror"]'); assert.deepEqual(said()[1], [-0.0125, 0.05]);
      press('[data-profile-row="add.0"]'); assert.equal(said().length, 5); press('[data-profile-row="remove.1"]'); assert.equal(said().length, 4);
      const up = q('[data-profile-cell="0.1"]'); up.value = ''; up.dispatchEvent(new Event('change')); assert.equal(said(), t('profile.err.number'));
      assert.equal(q('thead').textContent.includes(t('line.act')), true, 'the last column is for what is done (G430)');
      // A word that comes and goes takes no room of its own, so that the dialog's buttons stay where they are (G431).
      const tall = () => f.node.getBoundingClientRect().height; const wrongly = tall(); const mended = q('[data-profile-cell="0.1"]'); mended.value = '1'; mended.dispatchEvent(new Event('change')); assert.equal(q('[data-profile-error]').textContent, ''); assert.equal(tall(), wrongly);
      press('[data-profile="clear"]'); assert.deepEqual([f.state.pts, q('table')], [[], null]);
      for (const [x, y] of [[0, 0], [100, 100], [100, 0], [0, 100]]) f.click(x, y);
      assert.equal(q('[data-profile-error]').textContent, t('profile.err.crosses'));
      for (const pts of Object.values(form.STARTS)) assert.equal(form.wrongOf(pts), '');
      // An arc by how far out its middle lies, and a hole drawn beside the outline's own corners (P-2197).
      press('[data-profile="clear"]'); for (const [x, y] of [[200, 200], [160, 200], [160, 100], [200, 100]]) f.click(x, y); const write = (/** @type {string} */ c, /** @type {string} */ v) => { const el = q(`[data-profile-cell="${c}"]`); el.value = v; el.dispatchEvent(new Event('change')); };
      write('1.2', '10'); assert.deepEqual(said(), [[0, 0], [0.02, 0, 0.03, 0.025], [0.02, 0.05], [0, 0.05]], 'out from the profile'); assert.equal(q('[data-profile-facts]').textContent, t('profile.size', { width: '30', height: '50', n: 4 }));
      press('[data-profile="mirror"]'); assert.deepEqual(said().map((/** @type {number[]} */ p) => p.length), [2, 4, 2, 2]); assert.ok(said()[1][2] < -0.0299 && said()[1][3] === 0.025, JSON.stringify(said())); press('[data-profile="mirror"]');
      press('[data-profile-row="add.1"]'); const parted = said(); assert.equal(parted.length, 5); assert.ok(Math.abs(parted[2][0] - 0.03) < 1e-6 && parted[1].length === 4 && parted[2].length === 4 && form.sizeOf(parted)[0] < 0.0302, 'a corner on the arc keeps it round'); press('[data-profile-row="remove.2"]'); write('1.2', ''); assert.deepEqual(said()[1], [0.02, 0]);
      press('[data-profile="hole.add"]'); assert.equal(said(), `${t('profile.hole', { n: 1 })}: ${t('profile.err.few')}`); for (const [x, y] of [[190, 190], [170, 190], [170, 110], [190, 110]]) f.click(x, y); assert.equal(said().length, 4); assert.deepEqual(f.holes(), [[[0.005, 0.005], [0.015, 0.005], [0.015, 0.045], [0.005, 0.045]]]);
      write('0.0', '-5'); assert.equal(said(), t('profile.err.hole')); press('[data-profile="hole.remove"]'); assert.deepEqual([f.holes(), f.state.at, said().length], [[], 0, 4]);
      const square = [[0, 0], [1, 0], [1, 1], [0, 1]]; const other = form.create([[0, 0], [2, 0], [2, 1]], [], { outline: square, holes: [] }); await assert.throws(() => other.result(), { test: (/** @type {string} */ said) => said === t('profile.err.like') }); assert.deepEqual([form.alike({ outline: square }, { outline: square.map((p) => [p[0] * 2, p[1]]) }), form.alike({ outline: square }, { outline: square.slice().reverse() })], [true, false]);
      assert.ok(!/profile\.(\w+\.)*\w+|\{\w+\}/.test(f.node.textContent), f.node.textContent.slice(0, 300));
    } finally { f.node.remove(); }
  });

  test('line forms: in a model before IFC 4.3 a tool for road and track says so as it is taken, not after the first press', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('line-old'); let schema = 'IFC4';
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, typeOf: () => '', select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, schema: () => schema, add: (name, args) => w.call(cs, name, args) });
    document.body.appendChild(bar.el);
    try {
      const no = t('model.edit.alignment.schema', { schema: 'IFC4' }); const said = () => Array.from(bar.el.querySelectorAll('[data-model-tools-hint], [data-model-tools-error]')).filter((x) => !(/** @type {any} */ (x)).hidden).map((x) => x.textContent).join(' ');
      for (const name of ['alignment', 'junction', 'along', 'sleepers', 'turnout', 'roadsign', 'splitalong', 'lineredraw', 'roadmark']) { bar.use(name); assert.equal(said(), no, name + ' says it at once'); assert.equal(bar.el.querySelector('[data-model-tools-keys]'), null, name + ' has no keys for a click it cannot take'); }
      bar.use('alignment'); bar.tool.click(0, 0, {}); assert.equal(said(), no, 'and once, not twice, after a press');
      // A profile along points of one's own works in IFC4 too, and in IFC 4.3 the line asks for its first point.
      bar.use('sweep'); assert.ok(said() && said() !== no, said()); schema = 'IFC4X3_ADD2'; bar.use('alignment'); assert.equal(said(), t('model.edit.alignment.first'));
    } finally { bar.el.remove(); }
  });

  test('line forms: the four tools stand under Väg och spår in Bygg, each field with its tip and its text, and a line of the steps is drawn while one is swept', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('line-tools'); const tools = D.require('ui/bearbeta/model-tools'); const seen = /** @type {any} */ ({ sketch: null });
    assert.ok(!w.call(cs, 'create_alignment', LINE).error);
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, typeOf: () => '', select() {}, setSketch(x) { seen.sketch = x; }, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, schema: () => 'IFC4X3_ADD2', add: (name, args) => w.call(cs, name, args) });
    document.body.appendChild(bar.el);
    try {
      assert.deepEqual(tools.MENUS[0][1].find(([key]) => key === 'lines')[1], ['alignment', 'sweep', 'junction', 'along', 'swept', 'sleepers', 'turnout', 'roadsign', 'splitalong', 'lineredraw', 'roadmark', 'spaceline', 'survey']);
      for (const name of ['alignment', 'sweep', 'junction', 'along', 'swept', 'sleepers', 'turnout', 'roadsign', 'splitalong', 'lineredraw', 'roadmark', 'spaceline', 'survey']) {
        bar.use(name);
        const own = Array.from(bar.el.querySelectorAll(`[data-model-tools-build^="${name}."]`));
        // A junction needs two lines, and there is one: it says so (its fields are tried in tests/junction.test.js).
        if (name === 'junction') assert.ok(bar.el.textContent.includes(t('model.edit.junction.two')), 'says that it needs two lines');
        else if (name === 'lineredraw') assert.ok(bar.el.textContent.includes(t('model.edit.lineredraw.nothing')), 'says that nothing waits');
        else assert.ok(own.length > (['swept', 'splitalong'].includes(name) ? 2 : 3), name + ' has fields');
        for (const f of own) assert.ok(f.getAttribute('title') || f.querySelector('[data-tip]') || !/^DM-(INPUT|SELECT|BUTTON|SWITCH)$/.test(f.tagName), f.getAttribute('data-model-tools-build') + ' has a tip');
        assert.ok(!/model\.edit\.|\{\w+\}/.test(bar.el.textContent), name + ': every text is there');
      }
      bar.use('sweep');
      const kind = /** @type {any} */ (bar.el.querySelector('[data-model-tools-build="sweep.kind"]')); const set = (v) => { const el = /** @type {any} */ (bar.el.querySelector('[data-model-tools-build="sweep.kind"]')) || kind; el.value = v; el.dispatchEvent(new Event('change')); };
      set('own');
      for (const key of ['as', 'profile', 'level']) { const f = bar.el.querySelector(`[data-model-tools-build="sweep.${key}"]`); assert.ok(f && (f.getAttribute('title') || f.querySelector('[data-tip]')), key + ' has a tip'); }
      assert.ok(!/model\.edit\.|\{\w+\}/.test(bar.el.textContent), 'every text of a profile of one\'s own is there');
      set('rail');
      bar.tool.move(60, 1, {});
      assert.ok(seen.sketch && seen.sketch.lines.length >= 2, 'the line and the way to it');
      const ends = seen.sketch.lines.map((l) => [l[0], l[l.length - 1]].map((p) => Number(p[2].toFixed(2)))); assert.ok(ends.some((e) => e[0] === 10 && e[1] === 12), 'drawn at the line\'s own height, not on the storey\'s floor: ' + JSON.stringify(ends));
      bar.tool.click(20, 1, {}); bar.tool.click(80, 1, {});
      assert.deepEqual([cs.ops.length, cs.ops[2].shape.alignment.from, cs.ops[2].shape.alignment.to], [3, 20, 80], 'two rails');
      assert.ok(!bar.el.textContent.includes(t('align.notdrawn')), 'the engine draws what follows a line');
      const follow = /** @type {any} */ (bar.el.querySelector('[data-model-tools-build="sweep.follow"]')); follow.value = 'cant'; follow.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok(bar.el.textContent.includes(t('align.notdrawn')), 'but not one with a cant, which is said');
      // Vägmärke shows where it will stand, as the other tools of a line do.
      bar.use('roadsign'); seen.sketch = null; bar.tool.move(60, 1, {}); assert.ok(seen.sketch && seen.sketch.lines.length && seen.sketch.labels.some((l) => /^12\/460/.test(l.text)), 'the sign at the pointer: ' + JSON.stringify(seen.sketch));
    } finally { bar.destroy(); bar.el.remove(); }
  });

  test('line forms: grade_terrain is checked as the core checks it, a distance is no element, and its refusals are said', async (assert) => {
    const w = await ai(); const cs = w.create('grade'); const { wordsOf } = D.require('ai/core-words');
    const A = '2O2Fr$t4X7Zf8NOew3FLOH'; const args = { id: A, path: [[0, 0, 1], [9, 0, 1]], section: [[-2, -0.5], [2, -0.5]], slope: 0.5 };
    const say = (more) => (w.call(cs, 'grade_terrain', Object.assign({}, args, more)).error || '');
    for (const [more, words] of /** @type {any[]} */ ([[{ alignment: 'Väg' }, 'one of alignment and path'], [{ path: null }, 'one of alignment and path'], [{ path: [[0, 0], [9, 0]] }, 'path must be'], [{ section: [[0, 0]] }, 'section must be'],
      [{ section: [[0, 0], [0, 1]] }, 'apart across the line'], [{ slope: null }, 'slope is required'], [{ slope: 11 }, 'at most 10'], [{ from: 5, to: 4 }, 'further along'], [{ earthworks: 'yes' }, 'earthworks']])) assert.ok(say(more).includes(words), words + ': ' + say(more));
    assert.equal(cs.ops.length, 0);
    assert.equal(say({ path: null, alignment: 12, from: 3, to: 50, earthworks: true }), '');
    const [sent] = w.withGuids(w.toWheel(cs), (id) => (id === 12 ? A : 'WRONG'));
    assert.deepEqual([sent.alignment, sent.from, sent.to, sent.slope], [A, 3, 50, 0.5], 'the line by its GlobalId, the distances as they are');
    for (const text of ['the terrain does not reach under the road 0 m along the line; give', 'the terrain ends before the slope beside the road meets it 12.5 m along the line; give', 'the slope beside the road does not meet the ground within 50 m 4 m along the line; give',
      'the slopes run into each other, as inside a bend', 'the line bends tighter than the road and its slopes are wide; give', 'the road crosses ground of terrain #96 that is taken away; give', 'the ground under the road has a hole or lies in two layers; give']) assert.ok(!wordsOf(text).includes(text.slice(0, 20)), text);
  });

  test('line forms: in the app a road on an empty storey is seen whole in the plan, and what it digs and fills is reckoned from the model\'s own ground', async (assert) => {
    await ai(); const datasets = D.require('data/datasets'); const made = []; const root = document.createElement('div'); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const until = async (fn, label, ms = 30000) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/road-fixture').text(0)], 'infart.ifc'), { format: 'model' }, null, 'Infart'); made.push(ds.id);
      await until(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      await until(() => q('[data-model-frame] .dm-model-host canvas'), 'the model drawn', 60000); const menu = await until(() => q('[data-model-tools-group="build"]'), 'Bygg');
      const storeys = await until(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((x) => x.id === 'Plan 1'); }, 'the storey'); storeys.onSelect();
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }, 'the plan');
      menu.items().flatMap((x) => [x].concat(x.items || [])).find((x) => x.id === 'sweep').onSelect();
      const kind = await until(() => q('[data-model-tools-build="sweep.kind"]'), 'Del'); kind.value = 'road'; kind.dispatchEvent(new Event('change', { bubbles: true }));
      const seen = () => { const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; const [a, b, c, d] = view.map.getView().calculateExtent(view.map.getSize()); return a < -4 && b < -4 && c > 78 && d > 8; }; await until(seen, 'the whole line in the view');
      root.style.width = '1120px'; root.style.height = '640px'; await new Promise((r) => setTimeout(r, 500)); await until(seen, 'the whole line in a smaller window (P-2521)');
      (await until(() => q('[data-model-tools-build="sweep.masses"] button'), 'Räkna schakt och fyll')).click();
      const sum = await until(() => q('[data-model-tools-build="sweep.masses.sum"]'), 'the masses');
      assert.ok(/\d/.test(sum.textContent) && !/\{|model\./.test(sum.textContent), sum.textContent);
      // The mass diagram under it, kept as a table and a chart, and opened from what says so (P-2171).
      const before = new Set(shell.store.get().datasets.map((d) => d.id)); (await until(() => q('[data-model-tools-build="sweep.haul.save"] button'), 'the mass diagram')).click();
      const kept = await until(() => shell.store.get().datasets.find((d) => !before.has(d.id)), 'the diagram\'s table'); made.push(kept.id);
      const charts = await until(async () => { const list = await D.require('viz/charts').list(kept.id); return list.length ? list : null; }, 'the diagram kept'); assert.deepEqual([charts.length, charts[0].name, charts[0].vega.type], [1, kept.name, 'line']);
      const opens = await until(() => Array.from(document.querySelectorAll('.dm-toast button')).find((b) => b.textContent.trim() === D.t('map.open.visualisera')), 'the way to Visualisera'); opens.click();
      await until(() => shell.store.get().mode === 'visualisera' && shell.store.get().selectedId === kept.id, 'Visualisera with it'); await until(() => q('.dm-chart-preview svg, .dm-chart-preview canvas'), 'the chart drawn', 60000);
      return sum.textContent;
    } finally { root.remove(); for (const id of made) { for (const c of await D.require('viz/charts').list(id)) await D.require('viz/charts').remove(c.id); await datasets.remove(id).catch(() => null); } }
  }, 180000);

  test('line forms with Python: Forma terrängen digs and fills what the sections across the line say, and leaves the ground beside it', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'bearbeta'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops'); const made = [];
    const m = D.require('data/road-masses'); const step = D.require('data/ifc-step'); const { layersOf } = D.require('data/road-body');
    const take = async (bytes, name) => { const ds = await D.require('io/import').run(new File([bytes], 'vag.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    const preview = async (id, steps) => { const cs = w.create(id); for (const [tool, args] of steps) { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); } const out = await ops.previewChangeset(id, w.toWheel(cs), { changesetId: cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings)); return out; };
    try {
      await bridge.start();
      const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'v.ifc' })).bytes;
      const rows = Array.from({ length: 41 }, (_x, j) => Array.from({ length: 41 }, (_y, i) => Number((10 + 2 * Math.sin(i * 3 / 14) + 0.8 * Math.cos(j / 3)).toFixed(4))));
      const line = { name: 'Väg', start: [5, -20], direction: 10, horizontal: [{ type: 'line', length: 30 }, { type: 'arc', length: 40, start_radius: 40 }], start_height: 10.8, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01 }] };
      const bytes = (await preview(await take(empty, 'Vägen tom'), [['create_terrain', { grid: { origin: [-10, -60], step: 3, rows }, points: null, triangles: null, name: 'Mark' }], ['create_alignment', line]])).bytes;
      const id = await take(bytes, 'Vägen');
      const raw = (x) => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
      const [land] = (await step.terrains(raw(bytes))).terrains; const before = m.groundOf([land]);
      const layers = layersOf({ width: 6, layers: { wearing: 0.05, base: 0.15, subbase: 0.4 }, fall: 0.025, way: 'both', side: 1.5 });
      const way = D.require('data/alignment-draft').lineOf(Object.assign({ cant: [], referents: [] }, line));
      const want = await m.massesOf(way, before, { layers, side: 1.5, step: 1 });
      const out = await preview(id, [['grade_terrain', { id: land.id, alignment: 'Väg', section: m.undersideOf(layers), slope: 1 / 1.5, earthworks: true }]]);
      const note = out.report.notes.map((n) => /own stretch takes (\S+) m³ away and fills (\S+) m³/.exec(typeof n === 'string' ? n : JSON.stringify(n))).find(Boolean);
      assert.ok(note, JSON.stringify(out.report.notes));
      assert.ok(want.cut > 20 && want.fill > 5 && near(Number(note[1]) / want.cut, 1, 0.03) && near(Number(note[2]) / want.fill, 1, 0.03), `within 3 %: ${note.slice(1)} and ${[want.cut, want.fill]}`);
      const [after] = (await step.terrains(raw(out.bytes))).terrains; const now = m.groundOf([after]);
      assert.equal(after.id !== undefined && after.name, 'Mark');
      for (const d of [0, 20, 45, 70]) { const p = way.at(d); assert.ok(near(now(p.x, p.y), p.z - 0.6, 0.02), 'the ground under the layers at ' + d); }
      for (const [x, y] of [[-5, -55], [100, 50], [0, 30]]) assert.ok(near(now(x, y), before(x, y), 1e-6), 'the ground beside is as it was');
      const left = await m.massesOf(way, now, { layers, side: 1.5, step: 1 });
      assert.ok(left.cut + left.fill < 0.03 * (want.cut + want.fill), 'nothing is left to dig or fill: ' + [left.cut, left.fill]);
    } finally { for (const x of made) await D.require('data/datasets').remove(x).catch(() => null); }
    return 'ok';
  }, 240000);

  test('line forms with Python: the time Forma terrängen takes for a road of 700 m on 90,000 points', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'bearbeta'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops'); const made = []; const step = D.require('data/ifc-step');
    const m = D.require('data/road-masses'); const { layersOf } = D.require('data/road-body'); const took = {};
    const take = async (bytes, name) => { const ds = await D.require('io/import').run(new File([bytes], 'vag.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    const preview = async (what, id, steps) => {
      const cs = w.create(id); for (const [tool, args] of steps) { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); }
      const from = performance.now(); const out = await ops.previewChangeset(id, w.toWheel(cs), { changesetId: cs.id }); took[what] = Number(((performance.now() - from) / 1000).toFixed(1));
      assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings)); return out;
    };
    try {
      await bridge.start();
      const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'v.ifc' })).bytes;
      const rows = Array.from({ length: 300 }, (_x, j) => Array.from({ length: 300 }, (_y, i) => Number((10 + 2 * Math.sin(i * 3 / 40) + 1.5 * Math.cos(j * 3 / 50)).toFixed(3))));
      const line = { name: 'Väg', start: [100, 100], direction: 20, horizontal: [{ type: 'line', length: 300 }, { type: 'arc', length: 400, start_radius: 300 }], start_height: 11, vertical: [{ type: 'gradient', length: null, start_gradient: 0.002 }] };
      const bytes = (await preview('terrain', await take(empty, 'Tiden tom'), [['create_terrain', { grid: { origin: [0, 0], step: 3, rows }, points: null, triangles: null, name: 'Mark' }], ['create_alignment', line]])).bytes;
      const id = await take(bytes, 'Tiden'); const [land] = (await step.terrains(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes)).terrains;
      const layers = layersOf({ width: 7, layers: { wearing: 0.05, base: 0.15, subbase: 0.4 }, fall: 0.025, way: 'both', side: 2 });
      const out = await preview('grade', id, [['grade_terrain', { id: land.id, alignment: 'Väg', section: m.undersideOf(layers), slope: 0.5 }]]);
      const [after] = (await step.terrains(typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : out.bytes)).terrains;
      assert.ok(land.points.length / 3 === 90000 && after.triangles.length !== land.triangles.length, 'the ground is formed');
      console.log('DATASPATIUM-LOG: grade-time ' + JSON.stringify(took));
      assert.ok(took.grade < 60, 'it takes ' + JSON.stringify(took));
    } finally { for (const x of made) await D.require('data/datasets').remove(x).catch(() => null); }
    return 'seconds ' + JSON.stringify(took);
  }, 420000);

  test('line forms: a long mark breaks in its row, one alone is as wide as its text, and a note under a name keeps a width to read in', async (assert) => {
    const { h } = D.require('ui/base'); const cell = (/** @type {string} */ text) => h('td', { class: 'dm-nowrap', text });
    const row = h('div', { class: 'dm-row-wrap' }, h('dm-badge', { text: 'Ungünstigster berechneter Weg: mindestens 63,4 Pa bis zum letzten Luftdurchlass' })); const alone = h('dm-badge', { text: 'Über 55' });
    const note = h('td', null, h('div', { text: 'F4' }), h('div', { class: 'dm-help dm-xs', text: 'Die Spannung fehlt; der Spannungsfall bis zum Verteiler ist nicht ganz bekannt' }));
    const box = h('div', { class: 'dm-stack-sm', style: 'width: 320px; overflow: auto' }, row, alone, h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table' }, h('tbody', null, h('tr', null, note, cell('L1, L2, L3 und Neutralleiter'), cell('Typ K5, 2,5 mm² in Rohr verlegt'))))));
    document.body.appendChild(box);
    try {
      assert.ok(box.scrollWidth <= box.clientWidth, `${box.scrollWidth} > ${box.clientWidth}`); assert.ok(row.firstElementChild.getBoundingClientRect().height > alone.getBoundingClientRect().height, 'two lines');
      assert.ok(alone.getBoundingClientRect().width < 160, String(alone.getBoundingClientRect().width)); assert.ok(note.getBoundingClientRect().width >= 160, String(note.getBoundingClientRect().width));
    } finally { box.remove(); }
    return 'ok';
  });
})();
