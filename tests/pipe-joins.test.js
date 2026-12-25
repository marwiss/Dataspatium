// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the fittings that come by themselves (P-1598): data/run-net's segments as a change set leaves them, a run drawn from or to a
 * pipe with a tee, a cross, a transition or caps, and Rördelar's cross, cap and the valve, damper or meter put in with one click.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta'], () => resolve(null))).catch(reject); }); };
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.002;

  /** Bygg over a plan seen from above, a pixel a decimetre; `on.under` the element at the pointer, with `on.cls` its class. @param {any} [more] @param {any} [on] */
  function toolsOf(more = {}, on = {}) {
    const write = D.require('ai/write-tools'); const cs = write.create('joins');
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / (on.px || 10), y / (on.px || 10), 100], direction: [0, 0, -1] }), pickAt: () => on.under || null, typeOf: () => on.cls || '', spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, openPorts: () => [], schema: () => 'IFC4', add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) }, more));
    document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const field = (/** @type {string} */ key) => q(`[data-model-tools-build="${key}"]`) || q(`[data-model-tools-form="${key}"]`);
    const set = (/** @type {string} */ key, /** @type {any} */ value) => { const el = field(key); if (!el) throw new Error('no field ' + key); if (typeof value === 'boolean') el.checked = value; else el.value = String(value); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
    return { cs, bar, field, set, click: (/** @type {number[][]} */ ...pts) => { for (const [x, y] of pts) bar.tool.click(x * (on.px || 10), y * (on.px || 10), {}); }, of: (/** @type {string} */ tool) => cs.ops.filter((/** @type {any} */ o) => o.tool === tool), fits: (/** @type {string} */ kind) => cs.ops.filter((/** @type {any} */ o) => o.tool === 'create_fitting' && o.kind === kind),
      error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('pipe joins: a run drawn from the middle of a pipe gets a tee, one more opposite it a cross, and one that ends on a pipe is joined to it, each one Ångra (P-1598)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const on = { px: 10 }; const x = toolsOf({}, on);
    try {
      x.bar.use('pipe'); x.set('pipe.type', 'DRAINAGE'); x.set('pipe.pipeSize', '0.11'); x.click([0, 0], [10, 0], [10, 0]); assert.equal(x.error(), ''); const main = x.of('create_element')[0].ref; const n = x.cs.ops.length;
      x.set('pipe.pipeSize', '0.05'); x.click([3, 0], [3, 2], [3, 2]); assert.equal(x.error(), '');
      const [tee] = x.fits('tee'); const cut = x.of('split_segment')[0]; const branch = x.of('create_element')[1];
      assert.deepEqual([cut.id, near(cut.at, 3), tee.segments], [main, true, [main, cut.ref, branch.ref]], 'the pipe cut where it is clicked, and the three joined');
      assert.deepEqual([branch.shape.radius, x.of('create_port').slice(-2)[0].flow_direction], [0.025, 'SOURCE'], 'its own size, and a drain flows into its main');
      x.bar.undo(); assert.equal(x.cs.ops.length, n, 'the run, the cut and the tee in one Ångra');
      x.click([3, 0], [3, 2], [3, 2], [6, 0], [6, 2], [6, 2]); assert.equal(x.error(), '');
      const second = x.of('split_segment')[1]; assert.deepEqual([second.id, second.at < 3 && second.at > 2.9], [x.of('split_segment')[0].ref, true], 'measured along the part beyond the first tee');
      x.click([3, 0], [3.02, -3], [3.02, -3]); assert.equal(x.error(), '');
      const [cross] = x.fits('cross'); assert.deepEqual([x.of('delete_elements')[0].ids, cross.segments.length], [[x.fits('tee')[0].ref], 4], 'the tee gives way to a cross, straight across though the click is a little beside');
      x.click([8, 3], [8, 0]); assert.equal(x.error(), ''); assert.equal(x.fits('tee').length, 3, 'a run that ends on the pipe');
      x.bar.state.grid = 0.01; x.set('pipe.pipeSize', '0.11'); on.px = 1000; x.click([0.06, 0]); on.px = 10; assert.equal(x.error(), t('model.edit.pipe.err.near'));
      // A little higher than the pipe it ends on: the run is lowered to it.
      x.set('pipe.pipeSize', '0.05'); x.set('pipe.z', '2.53'); x.click([5, 6], [5, 0]); assert.equal(x.error(), ''); assert.equal(x.of('create_element').slice(-1)[0].z, 2.5);
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe joins: a run that goes on with another size gets a transition, open ends get caps when asked for, and Grena av rör off leaves the pipe alone (P-1598)', async (assert) => {
    await ready(); const x = toolsOf();
    try {
      x.bar.use('pipe'); x.set('pipe.pipeSize', '0.11'); x.click([0, 0], [10, 0], [10, 0]); x.click([10, 0]); x.set('pipe.pipeSize', '0.05'); x.click([14, 0], [14, 0]); assert.equal(x.error(), '');
      const [first, next] = x.of('create_element'); const [change] = x.fits('transition'); assert.deepEqual([change.segments, change.length], [[first.ref, next.ref], 0.12]);
      assert.ok(!x.of('connect_ports').some((/** @type {any} */ o) => o.other === x.of('create_port')[1].ref), 'the transition connects them, not the ports');
      x.set('pipe.cap', true); x.click([0, 5], [4, 5], [4, 5]); assert.equal(x.error(), ''); assert.deepEqual(x.fits('cap').map((/** @type {any} */ o) => o.end), ['start', 'end']);
      x.set('pipe.cap', false); x.set('pipe.branch', false); x.click([5, 0], [5, 3], [5, 3]); assert.equal(x.error(), ''); assert.equal(x.of('split_segment').length, 0);
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  /** A round pipe four metres along x from (1, 1, 2), as data/ifc-shape tells of it. */
  const PIPE = { placement: { o: [1, 1, 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, items: [{ kind: 'extrusion', depth: 4, dir: [0, 0, 1], frame: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, profile: { kind: 'circle_hollow', round: { radius: 0.025, wall: 0.002 }, ring: [], sizes: {} } }] };

  test('pipe joins: Rördelar makes a cross of three clicked, caps the end near the click, and puts a valve in the pipe where it is clicked (P-1598)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const on = { under: /** @type {any} */ (1), cls: 'IfcPipeSegment' };
    const line = D.require('data/run-line').lineOf(PIPE); const runs = { segs: [{ id: 'x', ids: ['1'], kind: 'PIPE', line, across: 0.05, upright: 0.05, round: true, hollow: true, flow: 'against', system: 'HEATING', named: 'VS1', storey: null }], joints: [] };
    const x = toolsOf({ shapeOf: async () => PIPE, runs: () => runs, pieceTypes: () => [] }, on); const press = async (/** @type {number} */ a, /** @type {number} */ b) => { x.click([a, b]); await wait(30); };
    try {
      x.bar.use('fitting'); x.set('fitting.kind', 'cross'); for (const id of [1, 2, 3]) { on.under = id; await press(2, 1); } assert.equal(x.error(), ''); assert.deepEqual(x.fits('cross')[0].segments, [1, 2, 3]);
      on.under = 1; x.set('fitting.kind', 'cap'); await press(4.5, 1); assert.deepEqual([x.fits('cap')[0].end, x.fits('cap')[0].segments], ['end', [1]]);
      x.set('fitting.kind', 'insert'); assert.ok(!/model\.edit\.|\{\w+\}/.test(x.bar.el.textContent), 'every text is there'); const n = x.cs.ops.length; await press(3, 1); assert.equal(x.error(), '');
      const valve = x.of('create_element')[0]; const into = x.of('insert_in_segment')[0];
      assert.deepEqual([valve.ifc_class, valve.predefined_type, valve.shape.depth, valve.shape.radius, into.id, into.at, into.element], ['IfcValve', 'ISOLATING', 0.1, 0.0375, 1, 2, valve.ref]);
      assert.deepEqual(x.of('create_port').map((/** @type {any} */ o) => [o.name, o.flow_direction, o.system_type]), [['Inlet', 'SINK', 'HEATING'], ['Outlet', 'SOURCE', 'HEATING']]);
      x.bar.undo(); assert.equal(x.cs.ops.length, n, 'one Ångra'); x.set('fitting.part', 'FIREDAMPER'); await press(3, 1); assert.equal(x.error(), t('model.edit.fitting.insert.wrong.DUCT'));
      x.set('fitting.part', 'WATERMETER'); await press(1.01, 1); assert.equal(x.error(), ''); assert.ok(near(x.of('insert_in_segment')[0].at, 0.086), 'moved along to where there is room: ' + x.of('insert_in_segment')[0].at);
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe joins: a bent pipe, a riser, a valve and a step that moves a pipe are followed or said to be loose (P-1598)', async (assert) => {
    await ready(); const net = D.require('data/run-net'); const shape = (/** @type {any} */ more) => Object.assign({ profile: 'circle_hollow', radius: 0.05, wall: 0.002 }, more);
    const pipe = (/** @type {string} */ ref, /** @type {any} */ more) => Object.assign({ tool: 'create_element', ref, ifc_class: 'IfcPipeSegment', storey: null, at: [0, 0], z: 1, rotation: 0, shape: shape({ depth: 4, along: 'x' }) }, more);
    const bent = net.after([], [], [pipe('b', { at: null, shape: shape({ path: [[0, 0, 0], [2, 0, 0], [2, 3, 0]], bend: 0.2 }) })]).segs[0].line; assert.ok(near(bent.length, 5 - 0.4 + 0.1 * Math.PI) && bent.stretches.length === 2, 'round the bend: ' + bent.length);
    const up = net.under(net.after([], [], [pipe('u', { shape: shape({ depth: 3, along: 'z' }) })]).segs, [0.01, 0], 2.2); assert.deepEqual([up && near(up.far, 1.2), up && up.at], [true, [0, 0, 2.2]], 'at the height given');
    const valve = [pipe('a', {}), { tool: 'create_element', ref: 'v', ifc_class: 'IfcValve', shape: { along: 'x', depth: 0.2 } }, { tool: 'insert_in_segment', ref: 'r', id: 'a', at: 1, element: 'v' }];
    assert.deepEqual(net.after([], [], valve).segs.map((/** @type {any} */ s) => [s.id, near(s.line.length, s.id === 'a' ? 0.9 : 2.9)]), [['a', true], ['r', true]]);
    assert.deepEqual(net.after([], [], [pipe('a', {}), { tool: 'set_group', ids: ['a'], kind: 'system', name: 'VS1' }]).segs.map((/** @type {any} */ s) => [s.named, !!s.loose]), [['VS1', false]]);
    assert.equal(net.after([], [], [pipe('a', {}), { tool: 'transform_elements', ids: ['a'], dx: 1 }]).segs[0].loose, true);
    return 'ok';
  }, 60000);

  test('pipe joins: a cable branches off from another in a junction box or a joint, each one Ångra (P-1783)', async (assert) => {
    await ready(); const joint = D.require('data/cable-joint'); const x = toolsOf({}, { px: 100 }); const net = D.require('data/run-net');
    assert.deepEqual(joint.exitOf([1, 0, 0], [0, 1, 0], 0.08), { far: 0.04, at: [0, 0.04, 0.024] }, 'to the left of the cable'); assert.deepEqual(joint.exitOf([0, 1, 0], [1, 0, 0], 0.08).at, [0, -0.04, 0.024], 'to the right'); assert.deepEqual(joint.exitOf([1, 0, 0], [0, 0, 1], 0.08), { far: 0.024, at: [0, 0, 0.048] }, 'up');
    try {
      x.bar.use('pipe'); x.set('pipe.kind', 'wire'); x.set('pipe.type', 'LIGHTING'); x.click([0, 0], [10, 0], [10, 0]); assert.equal(x.error(), ''); const before = x.cs.ops.length;
      x.click([4, 0], [4, 3], [4, 3]); assert.equal(x.error(), ''); const [main, box, branch] = [x.of('create_element')[0], x.of('create_element').find((/** @type {any} */ o) => o.ifc_class === 'IfcJunctionBox'), x.of('create_element')[1]];
      assert.deepEqual([box.predefined_type, box.at, box.shape.x, box.rotation], ['POWER', [4, 0], 0.08, 0]); assert.ok(JSON.stringify(branch.shape.path.map((/** @type {number[]} */ p) => p.slice(0, 2))) === '[[4,0.04],[4,3]]', 'it begins at the side of the box: ' + JSON.stringify(branch.shape.path));
      const [put] = x.of('insert_in_segment'); assert.deepEqual([put.id, put.at, put.element], [main.ref, 4, box.ref]); const port = x.of('create_port').find((/** @type {any} */ o) => o.element === box.ref); const mine = x.of('create_port').find((/** @type {any} */ o) => o.element === branch.ref);
      assert.deepEqual([port.flow_direction, port.predefined_type, port.system_type, mine.flow_direction], ['SOURCE', 'CABLE', 'LIGHTING', 'SINK']); assert.ok(x.of('connect_ports').some((/** @type {any} */ o) => o.port === mine.ref && o.other === port.ref));
      const { segs } = net.after([], [], x.cs.ops); assert.deepEqual(segs.map((s) => Math.round(s.line.length * 1000)).sort((a, b) => a - b), [2960, 3960, 5960], 'the cable cut in two round the box');
      x.bar.undo(); assert.equal(x.cs.ops.length, before, 'the branch and the box in one Ångra'); x.click([4, 0], [4, 3], [4, 3]);
      x.click([4, 0], [4, -3], [4, -3]); assert.equal(x.error(), ''); assert.deepEqual([x.of('insert_in_segment').length, x.of('create_port').filter((/** @type {any} */ o) => o.element === x.of('insert_in_segment')[0].element).map((/** @type {any} */ o) => o.at)], [1, [[0, 0.04, 0.024], [0, -0.04, 0.024]]], 'the same box takes one more');
      x.bar.undo();
      // A box on a cable that goes up, turned as the core turns it: the way the cable came decides which side is which (P-1839).
      x.set('pipe.z', '0.5'); x.click([20, 0], [23, 1]); x.set('pipe.z', '2.5'); x.click([23, 1], [23, 1]); x.set('pipe.z', '1.5'); x.click([23, 1], [23, 3], [23, 3]); assert.equal(x.error(), ''); const up = x.of('insert_in_segment').slice(-1)[0]; const own = () => x.of('create_port').filter((/** @type {any} */ o) => o.element === up.element).map((/** @type {any} */ o) => o.at);
      assert.deepEqual(own(), [[0, 0.008, 0.048]]); assert.ok(JSON.stringify(x.of('create_element').slice(-2).find((/** @type {any} */ o) => o.shape.path).shape.path[0]) === '[23,1.025298,1.5]', JSON.stringify(x.of('create_element').slice(-2)));
      x.click([23, 1], [24.5, 0.4], [24.5, 0.4]); assert.equal(x.error(), ''); assert.deepEqual([x.of('insert_in_segment').length, own().length], [2, 2], 'and takes one more'); x.bar.undo(); x.bar.undo(); x.bar.undo(); x.set('pipe.z', '2.5');
      x.set('pipe.boxSize', '0.6'); x.click([4.2, 0]); assert.equal(x.error(), D.t('model.edit.pipe.err.box.near')); x.set('pipe.joint', 'fitting'); x.click([8, 0], [8, -2], [8, -2]); assert.equal(x.error(), ''); assert.equal(x.fits('tee').length, 1); assert.equal(x.of('create_element').length, 4, 'no box for a joint');
      x.click([4, 0], [4, 2], [4, 2]); assert.equal(x.error(), D.t('model.edit.pipe.err.box.taken'));
      assert.ok(!/model\.edit\.|\{\w+\}/.test(x.bar.el.textContent), 'every text is there');
      return JSON.stringify(x.cs.ops.length);
    } finally { x.done(); }
  }, 60000);

  test('pipe joins: in IFC2X3 a box has an IfcJunctionBoxType, made once and used by the next (P-1895)', async (assert) => {
    await ready(); const cable = { ref: '0Kabeltyp0000000000001', kind: 'cable_segment', name: 'EKK' }; let given = /** @type {any[]} */ ([cable]); const x = toolsOf({ schema: () => 'IFC2X3', types: () => given }, { px: 100 });
    try {
      const line = () => { const el = x.bar.el.querySelector('[data-model-tools-untyped]'); return el ? el.textContent : ''; }; given = []; x.bar.use('pipe'); assert.equal(line(), '', 'nothing for a pipe'); x.set('pipe.kind', 'wire'); assert.equal(line(), D.t('model.edit.pipe.untyped.none'));
      given = [cable]; x.set('pipe.kind', 'pipe'); x.set('pipe.kind', 'wire'); assert.equal(line(), D.t('model.edit.pipe.untyped')); x.set('pipe.typed', cable.ref); assert.equal(line(), '', 'and none once a type is chosen'); x.click([0, 0], [10, 0], [10, 0]); assert.equal(x.error(), ''); assert.deepEqual([x.of('create_element')[0].ifc_class, x.of('create_element')[0].type], ['IfcFlowSegment', cable.ref], 'its type says that it is a cable'); x.click([4, 0], [4, 3], [4, 3]); assert.equal(x.error(), '');
      const kinds = () => x.of('define_type').filter((/** @type {any} */ o) => o.kind === 'junction_box'); const boxes = () => x.of('create_element').filter((/** @type {any} */ o) => o.ifc_class === 'IfcFlowFitting');
      const [type] = kinds(); const [box] = boxes(); assert.deepEqual([kinds().length, type.name, type.predefined_type, box.type], [1, D.t('model.edit.pipe.joint.box'), null, type.ref]);
      assert.equal(x.of('insert_in_segment')[0].element, box.ref); const port = x.of('create_port').find((/** @type {any} */ o) => o.element === box.ref); assert.ok(port && x.of('connect_ports').some((/** @type {any} */ o) => o.other === port.ref), JSON.stringify(x.cs.ops));
      assert.equal(D.require('data/cable-joint').boxesIn(x.cs.ops).length, 1, 'known as a box among the steps');
      given = [cable, { ref: type.ref, kind: 'junction_box', name: type.name }]; x.click([8, 0], [8, 3], [8, 3]); assert.equal(x.error(), ''); assert.deepEqual([kinds().length, boxes().map((/** @type {any} */ o) => o.type)], [1, [type.ref, type.ref]]);
      assert.equal(x.of('insert_in_segment')[1].element, boxes()[1].ref); return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe joins: a box that lies in the file takes more cables by pointing, out through its own sides, and none where one sits (P-1839)', async (assert) => {
    await ready(); const joint = D.require('data/cable-joint'); const turned = { axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], min: [-0.1, -0.05, 0], max: [0.1, 0.05, 0.06] }; const guid = '0Dosa00000000000000001';
    const box = { id: guid, ids: [guid, '77'], storey: null, along: [0, 1, 0], at: [5, 5, 2.5], frame: turned, taken: [[0.1, 0, 0.03]], main: { id: guid, ids: [guid, '77'], across: 0, kind: 'CABLE', system: 'LIGHTING', named: 'Belysning' } };
    const x = toolsOf({ runs: () => ({ segs: [], joints: [], boxes: [box] }) }, { px: 100 });
    try {
      x.bar.use('pipe'); x.set('pipe.kind', 'wire'); x.click([5, 5], [8, 5], [8, 5]); assert.equal(x.error(), ''); assert.deepEqual([x.of('insert_in_segment').length, x.of('create_element').length], [0, 1], 'no new box');
      const port = x.of('create_port').find((/** @type {any} */ o) => o.element === guid); assert.deepEqual([port.at, port.system_type], [[0, -0.05, 0.03], 'LIGHTING']); assert.ok(x.of('connect_ports').some((/** @type {any} */ o) => o.other === port.ref)); assert.equal(x.of('set_group')[0].name, 'Belysning');
      x.click([5, 5], [5, 8], [5, 8]); assert.equal(x.error(), D.t('model.edit.pipe.err.box.taken'), 'where the file has a port'); x.click([5, 5], [7, 5], [7, 5]); assert.equal(x.error(), D.t('model.edit.pipe.err.box.taken'), 'where the change set has made one');
      // A cable that goes up through the box, met well above it, takes a box of its own; beside the box's own height the box is meant.
      const up = { id: '0Kabel0000000000000001', ids: ['0Kabel0000000000000001'], kind: 'CABLE', line: { length: 2, side: [1, 0, 0], stretches: [{ a: [20, 5, 1], b: [20, 5, 3], from: 0, to: 2 }] }, across: 0.01, upright: 0.01, round: true, hollow: false, flow: 'along', system: 'LIGHTING', named: '', storey: null }; const high = Object.assign({}, box, { id: '0Dosa00000000000000002', ids: ['0Dosa00000000000000002'], at: [20, 5, 1.5], taken: [] });
      const y = toolsOf({ runs: () => ({ segs: [up], joints: [], boxes: [high] }) }, { px: 100 }); try { y.bar.use('pipe'); y.set('pipe.kind', 'wire'); y.set('pipe.z', '2.1'); y.click([20, 5], [20, 8], [20, 8]); assert.equal(y.error(), ''); assert.equal(y.of('insert_in_segment').length, 1, 'the cable above the box'); y.set('pipe.z', '1.51'); y.click([20, 5], [23, 5], [23, 5]); assert.equal(y.error(), ''); assert.equal(y.of('insert_in_segment').length, 1, 'the box itself'); } finally { y.done(); }
      assert.deepEqual([joint.boxesLeft([box], x.cs.ops)[0].taken.length, joint.boxesLeft([box], [{ tool: 'delete_elements', ids: [guid] }]).length, joint.boxesLeft([box], [{ tool: 'transform_elements', ids: ['another'], dx: 1, follow: true }]).length], [2, 0, 0], 'one that is gone, or that may have gone along, is not followed'); return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe joins: a box that the change set moves, turns or mirrors takes cables where it then lies, and a body that is round or lies aslant gives the place on itself (P-1854)', async (assert) => {
    await ready(); const joint = D.require('data/cable-joint'); const close = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {string} */ what) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-5), `${what}: ${a}, expected ${b}`);
    const flat = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], min: [-0.1, -0.1, 0], max: [0.1, 0.1, 0.06] }; const pos = [[0.1, 0], [0, 0.1], [-0.1, 0], [0, -0.1]].flatMap(([x, y]) => [x, y, 0, x, y, 0.06]); const ix = [0, 1, 2, 3].flatMap((i) => { const [a, b, c, d] = [2 * i, 2 * ((i + 1) % 4), 2 * i + 1, 2 * ((i + 1) % 4) + 1]; return [a, b, c, b, d, c]; });
    const aslant = Object.assign({ mesh: { pos, ix } }, flat); close(joint.exitFrom(flat, [1, 1, 0]).at, [0.1, 0.1, 0.03], 'the corner of a box'); close(joint.exitFrom(aslant, [1, 1, 0]).at, [0.05, 0.05, 0.03], 'the side of one that lies aslant'); close([joint.exitFrom(aslant, [1, 1, 0]).far, ...joint.exitFrom(aslant, [1, 0, 0]).at], [Math.SQRT2 / 20, 0.1, 0, 0.03], 'and its corner');
    // A box whose body lies beside its own origin, by each kind of step.
    const box = { id: 'b', at: [5.1, 5, 2], along: [1, 0, 0], frame: { axes: flat.axes, min: [0, -0.05, 0], max: [0.2, 0.05, 0.06] } }; const moved = (/** @type {string} */ tool, /** @type {any} */ args) => /** @type {any} */ (joint.moved(box, Object.assign({ tool }, args)));
    close(moved('transform_elements', { dx: 1, dy: null, dz: -0.5 }).at, [6.1, 5, 1.5], 'moved'); const turned = moved('rotate_elements', { angle: 90, about: [5, 5] }); close([...turned.at, ...turned.frame.axes[0], ...turned.along], [5, 5.1, 2, 0, 1, 0, 0, 1, 0], 'turned');
    const over = moved('mirror_elements', { start: [6, 0], end: [6, 10] }); close([...over.at, ...over.frame.axes[0], ...over.frame.axes[1]], [6.9, 5, 2, -1, 0, 0, 0, -1, 0], 'mirrored'); assert.equal(joint.moved(Object.assign({}, box, { frame: { ...box.frame, axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]] } }), { tool: 'mirror_elements', start: [0, 0], end: [1, 0] }), null, 'one that does not stand upright');
    const x = toolsOf({}, { px: 100 }); const write = D.require('ai/write-tools');
    try {
      x.bar.use('pipe'); x.set('pipe.kind', 'wire'); x.set('pipe.type', 'LIGHTING'); x.click([0, 0], [10, 0], [10, 0], [4, 0], [4, 3], [4, 3]); assert.equal(x.error(), ''); const made = x.of('insert_in_segment')[0].element;
      const got = write.call(x.cs, 'transform_elements', { ids: [made], dx: 0, dy: -2, dz: null, follow: null }); assert.ok(got.ok, JSON.stringify(got)); x.click([4, -2], [4, -4], [4, -4]); assert.equal(x.error(), ''); const ports = x.of('create_port').filter((/** @type {any} */ o) => o.element === made);
      assert.deepEqual([x.of('insert_in_segment').length, ports.length, ports[1].at], [1, 2, [0, -0.04, 0.024]], 'one box, and one port more on it'); close(x.of('create_element').slice(-1)[0].shape.path ? x.of('create_element').slice(-1)[0].shape.path[0].slice(0, 2) : x.of('create_element').slice(-1)[0].at, [4, -2.04], 'the cable begins at its side');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe joins: a box of IFC2X3 is known by its type, takes cables and is no tee; a round body gives its own side (P-1854)', async (assert) => {
    await ready(); const f = D.require('tests/fixtures/small-ifc').start({ name: 'dosa-2x3.ifc' }); const at = [f.place(2, 1, 2), f.place(6, 1, 2)]; const round = f.add(`IFCCIRCLEPROFILEDEF(.AREA.,$,#${f.add(`IFCAXIS2PLACEMENT2D(#${f.add('IFCCARTESIANPOINT((0.,0.))')},$)`)},0.05)`);
    const ctx = Number((/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(f.text()) || [])[1]); const world = Number((/#(\d+)=IFCAXIS2PLACEMENT3D/.exec(f.text()) || [])[1]);
    const solid = f.add(`IFCEXTRUDEDAREASOLID(#${round},#${world},#${f.add('IFCDIRECTION((0.,0.,1.))')},0.04)`); const body = f.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${f.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`);
    const boxes = [[at[0], body], [at[1], f.box(0.1, 0.1, 0.04)]].map(([p, s]) => f.add(`IFCFLOWFITTING('${f.G()}',$,'Dosa',$,$,#${p},#${s},$)`)); const other = f.add(`IFCFLOWFITTING('${f.G()}',$,'T-r\\X2\\00F6\\X0\\r',$,$,#${f.place(8, 1, 2)},#${f.box(0.1, 0.1, 0.1)},$)`);
    const type = f.add(`IFCJUNCTIONBOXTYPE('${f.G()}',$,'Dosa',$,$,$,$,$,$,.NOTDEFINED.)`); f.add(`IFCRELDEFINESBYTYPE('${f.G()}',$,$,$,${f.list(boxes)},#${type})`); const wire = f.add(`IFCFLOWSEGMENT('${f.G()}',$,'Kabel',$,$,#${f.place(10, 1, 2)},#${f.box(0.02, 0.02, 1)},$)`); f.add(`IFCRELDEFINESBYTYPE('${f.G()}',$,$,$,(#${wire}),#${f.add(`IFCCABLESEGMENTTYPE('${f.G()}',$,'EKK',$,$,$,$,$,$,.CABLESEGMENT.)`)})`); f.contain(f.storeys[0], [...boxes, other, wire]);
    const ds = await D.require('io/import').run(new File([f.text().replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))")], 'dosa-2x3.ifc'), { format: 'model' }, null, 'dosa-2x3.ifc'); let x = /** @type {any} */ (null);
    try {
      const got = await D.require('analysis/network-flow').segments(ds.id); assert.deepEqual([got.boxes.map((/** @type {any} */ b) => Number(b.ids[1])).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), got.boxes.map((/** @type {any} */ b) => !!b.frame.mesh)], [boxes, [true, false]], 'those of the type, the round one with its body'); assert.deepEqual(got.segs.map((/** @type {any} */ s) => [Number(s.ids[1]), s.kind]), [[wire, 'CABLE']], 'a cable by its type');
      x = toolsOf({ runs: () => got, schema: () => 'IFC2X3' }, { px: 100 }); x.bar.use('pipe'); x.set('pipe.kind', 'wire'); x.click([2, 1], [4, 3], [4, 3]); assert.equal(x.error(), ''); const port = x.of('create_port').find((/** @type {any} */ o) => got.boxes[0].ids.includes(String(o.element)));
      assert.ok(port && Math.abs(Math.hypot(port.at[0], port.at[1]) - 0.05) < 0.001 && Math.abs(port.at[2] - 0.02) < 1e-6, 'on the round side: ' + JSON.stringify(port)); assert.equal(x.of('insert_in_segment').length, 0); return 'ok';
    } finally { if (x) x.done(); await D.require('data/datasets').remove(ds.id); }
  }, 120000);

  test('pipe joins with Python: a box in the file gets one more cable, and one in a cable that goes up, where the core has them (P-1839)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]); let x = toolsOf({}, { px: 100 }); const flow = D.require('analysis/network-flow');
    const load = async (/** @type {File} */ file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
    const through = async (/** @type {any} */ ds, /** @type {string} */ name) => {
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, D.require('ai/write-tools').toWheel(x.cs), { changesetId: x.cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      return load(new File([/** @type {any} */ ((typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes)).slice())], name));
    };
    /** Every connection's two ports, how far apart. @param {any} ds */
    const apart = async (ds) => { const { net } = await D.require('analysis/network-checks').load(ds.id); const places = await D.require('data/ifc-step').placements((await D.require('data/model').original(ds.id)).bytes); let far = 0; let n = 0; for (const node of net.nodes.values()) for (const p of node.ports) for (const o of p.to) { n++; far = Math.max(far, Math.hypot(...[0, 1, 2].map((k) => places[p.guid][k] - places[o.guid][k]))); } return [n / 2, far < 1e-4]; };
    try {
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'dosa.ifc' }).file()); await bridge.start(); x.bar.use('pipe'); x.set('pipe.kind', 'wire'); x.set('pipe.type', 'LIGHTING');
      x.click([0, 0], [6, 0], [6, 0], [3, 0], [3, 2], [3, 2]); x.set('pipe.z', '0.5'); x.click([20, 0], [23, 1]); x.set('pipe.z', '2.5'); x.click([23, 1], [23, 1]); x.set('pipe.z', '1.5'); x.click([23, 1], [23, 3], [23, 3]); assert.equal(x.error(), '');
      const one = await through(ds, 'dosa-1.ifc'); assert.deepEqual(await apart(one), [6, true]); const got = await flow.segments(one.id); assert.deepEqual([got.boxes.length, got.boxes.map((/** @type {any} */ b) => b.taken.length)], [2, [3, 3]]);
      x.done(); x = toolsOf({ runs: () => got }, { px: 100 }); x.bar.use('pipe'); x.set('pipe.kind', 'wire'); x.click([3, 0], [3, -2], [3, -2]); assert.equal(x.error(), ''); x.set('pipe.z', '1.5'); x.click([23, 1], [24.5, 0.4], [24.5, 0.4]); assert.equal(x.error(), ''); assert.equal(x.of('insert_in_segment').length, 0);
      // A new box in the part of the file's own cable that goes up.
      x.set('pipe.z', '2.1'); x.click([23, 1], [23, 4], [23, 4]); assert.equal(x.error(), ''); assert.equal(x.of('insert_in_segment').length, 1);
      const two = await through(one, 'dosa-2.ifc'); assert.deepEqual(await apart(two), [11, true]); const now = await flow.segments(two.id); assert.deepEqual(now.boxes.map((/** @type {any} */ b) => b.taken.length).sort(), [3, 4, 4]); return 'ok';
    } finally { x.done(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 300000);

  test('pipe joins: a run gets its insulation as it is drawn, in the same Ångra, and the next one the same type (P-1770)', async (assert) => {
    await ready(); const x = toolsOf(); const has = !!D.require('ai/model-ops').OPERATIONS.set_clearance; const covers = () => x.of('create_coverings');
    try {
      x.bar.use('pipe'); if (!has) { assert.equal(x.field('pipe.insulate'), null, 'not offered before the core can'); return 'the core has no set_clearance yet'; }
      x.set('pipe.type', 'HEATING'); x.set('pipe.insulate', '0.04'); x.set('pipe.wool', 'Mineralull'); x.click([0, 0], [5, 0], [5, 3], [5, 3]); assert.equal(x.error(), ''); const parts = x.of('create_element').map((/** @type {any} */ o) => o.ref); const [type] = x.of('define_type');
      assert.deepEqual(covers().flatMap((/** @type {any} */ o) => o.ids).sort(), parts.slice().sort(), 'the pipes and the bend'); assert.deepEqual([covers()[0].predefined_type, covers()[0].type, type.layers[0].material, type.layers[0].thickness], ['INSULATION', type.ref, 'Mineralull', 0.04]); const n = x.cs.ops.length;
      x.click([0, 8], [5, 8], [5, 8]); assert.equal(x.error(), ''); assert.deepEqual([x.of('define_type').length, covers().every((/** @type {any} */ o) => o.type === type.ref)], [1, true], 'one type for both'); x.bar.undo(); assert.equal(x.cs.ops.length, n); x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'the run and its insulation in one Ångra');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe joins with Python: tees, a cross, a transition and caps as the core makes them, read back from the file, branched off from again, and a valve put in (P-1598)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]); let x = toolsOf(); const flow = D.require('analysis/network-flow'); const net = D.require('data/run-net');
    const load = async (/** @type {File} */ file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
    /** The steps made by the core, and the file they give. @param {any} ds @param {string} name */
    const through = async (ds, name) => {
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, D.require('ai/write-tools').toWheel(x.cs), { changesetId: x.cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      return load(new File([/** @type {any} */ ((typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes)).slice())], name));
    };
    const tees = (/** @type {any} */ got) => got.joints.map((/** @type {any} */ j) => net.teeOf(j, got.segs)).filter(Boolean);
    try {
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'ror.ifc' }).file()); await bridge.start();
      x.bar.use('pipe'); x.set('pipe.type', 'DOMESTICCOLDWATER'); x.set('pipe.pipeSize', '0.054'); x.click([0, 0], [10, 0], [10, 0]); x.set('pipe.pipeSize', '0.022'); x.click([3, 0], [3, 2], [3, 2], [3, 0], [4, -3], [4, -3], [6, 0], [6, 2], [6, 2]);
      x.click([10, 0]); x.set('pipe.pipeSize', '0.022'); x.set('pipe.cap', true); x.click([14, 0], [14, 0]); assert.equal(x.error(), '');
      assert.deepEqual(['tee', 'cross', 'transition', 'cap'].map((k) => x.fits(k).length), [2, 1, 1, 1]);
      const one = await through(ds, 'ror-1.ifc'); const read = await flow.read(one.id); assert.equal(read.open.length, 4, 'the main\'s beginning and the three branches: ' + JSON.stringify(read.open.map((/** @type {any} */ p) => p.at)));
      const got = await flow.segments(one.id); const [tee] = tees(got); assert.ok(tee && near(tee.at[0], 6) && near(tee.free[1], -1), 'the tee in the file: ' + JSON.stringify(tee && [tee.at, tee.free]));
      // Branched off from in the file: the tee becomes a cross, and a pipe gets a tee.
      x.done(); x = toolsOf({ runs: () => got }); x.bar.use('pipe'); x.set('pipe.type', 'DOMESTICCOLDWATER'); x.set('pipe.pipeSize', '0.022'); x.click([6, 0], [6, -2], [6, -2], [8, 0], [8, 2], [8, 2]); assert.equal(x.error(), ''); assert.deepEqual([x.fits('cross').length, x.fits('tee').length], [1, 1]);
      const two = await through(one, 'ror-2.ifc'); const now = await flow.segments(two.id); assert.equal(tees(now).length, 1);
      // A valve in the first stretch, between the main's beginning and the cross.
      const pipe = net.under(now.segs, [1.5, 0], tee.at[2]); const id = Number(/** @type {any} */ (pipe).seg.ids[1]); const bytes = async () => (await D.require('data/model').original(two.id)).bytes; x.done();
      x = toolsOf({ runs: () => now, pieceTypes: () => [], shapeOf: (/** @type {any} */ i) => D.require('data/ifc-step').shape(two.id + ':joins', bytes, i) }, { under: id, cls: 'IfcPipeSegment' });
      x.bar.use('fitting'); x.set('fitting.kind', 'insert'); x.click([1.5, 0]); for (let k = 0; k < 100 && !x.of('insert_in_segment').length && !x.error(); k++) await wait(50); assert.equal(x.error(), '');
      const three = await through(two, 'ror-3.ifc'); const end = await flow.segments(three.id); assert.equal(end.segs.length, now.segs.length + 1, 'the pipe cut in two round the valve'); assert.equal((await flow.read(three.id)).open.length, 6);
      return `${end.segs.length} segments`;
    } finally { x.done(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 300000);
})();
