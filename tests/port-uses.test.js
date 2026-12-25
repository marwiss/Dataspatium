// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of drawing from port to port (P-1597): the ports that sanitary ware, appliances, outlets and equipment get (data/port-uses),
 * placed with them by Bygg's tools, and a run of pipe or duct that starts at a port, waiting or in the file, with its system, size and
 * way, and ends in another the same way.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta'], () => resolve(null))).catch(reject); }); };
  const round = (/** @type {any} */ p) => p.map((/** @type {number} */ v) => Math.round(v * 1000) / 1000 + 0);

  /** Bygg over a plan seen from above, a pixel a decimetre; `ports` the model's open ports. @param {any[]} [ports] */
  function toolsOf(ports = []) {
    const write = D.require('ai/write-tools'); const cs = write.create('ports'); const seen = { sketch: /** @type {any} */ (null) };
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(/** @type {any} */ x) { seen.sketch = x; }, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, openPorts: () => ports, schema: () => 'IFC4', add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const build = (/** @type {string} */ key) => q(`[data-model-tools-build="${key}"]`);
    const set = (/** @type {string} */ key, /** @type {any} */ value) => { const el = build(key); if (!el) throw new Error('no field ' + key); el.value = String(value); el.dispatchEvent(new Event(key.endsWith('name') ? 'input' : 'change')); };
    return { cs, bar, seen, q, build, set, click: (/** @type {number[][]} */ ...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); }, num: (/** @type {string} */ key) => D.require('data/measure-text').valueOf(build(key).value, true),
      of: (/** @type {string} */ tool) => cs.ops.filter((/** @type {any} */ o) => o.tool === tool), error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('port uses: each kind has the ports IFC names for it, spread on its own faces, and none where it says nothing (P-1597)', async (assert) => {
    await ready(); const uses = D.require('data/port-uses'); const short = (/** @type {any[]} */ ...a) => uses.usesOf(a[0], a[1], a[2]).map((/** @type {any} */ x) => `${x.name} ${x.flow} ${x.system} ${x.kind} ${x.face}`);
    assert.deepEqual(short('IfcSanitaryTerminal', 'WASHHANDBASIN'), ['ColdWater SINK DOMESTICCOLDWATER PIPE back', 'HotWater SINK DOMESTICHOTWATER PIPE back', 'Drainage SOURCE DRAINAGE PIPE under']);
    assert.deepEqual(short('IfcSanitaryTerminal', 'BATH'), ['Drainage SOURCE DRAINAGE PIPE under'], 'the water is the tap\'s');
    assert.deepEqual(short('IfcAirTerminal', 'DIFFUSER'), ['Air SINK AIRCONDITIONING DUCT top']);
    assert.deepEqual([short('IfcLightFixture', 'POINTSOURCE', true), short('IfcSensor', 'SMOKESENSOR'), short('IfcWall', null)], [['Line SINK ELECTRICAL CABLE top'], [], []]);
    const box = (/** @type {any} */ more) => Object.assign({ ifc_class: 'IfcElectricAppliance', predefined_type: 'WASHINGMACHINE', shape: { profile: 'rectangle', x: 0.6, y: 0.5, depth: 0.8, along: 'z' } }, more);
    assert.deepEqual(uses.forElement(box()).map((/** @type {any} */ p) => p.at), [[-0.18, -0.25, 0.4], [-0.06, -0.25, 0.4], [0.06, -0.25, 0.4], [0.18, -0.25, 0.4]], 'side by side on the back');
    assert.deepEqual(uses.forElement(box(), { flip: true })[0].at, [-0.18, 0.25, 0.4], 'its back is where it does not face');
    assert.deepEqual([uses.forElement(box({ shape: null })), uses.forElement(box({ shape: { profile: 'rectangle', x: 900, y: 1, depth: 1, along: 'z' } }))], [[], []], 'none without a body, nor farther off than the core takes');
    // Every system is one the tool or IFC's enumeration knows.
    const run = D.require('data/pipe-run'); const known = new Set(run.SYSTEMS.pipe.concat(run.SYSTEMS.duct, run.SYSTEMS.wire, ['OIL', 'CONDENSERWATER', '']));
    for (const [cls, by] of Object.entries(uses.USES)) for (const kind of Object.keys(/** @type {any} */ (by))) for (const u of uses.usesOf(cls, kind)) assert.ok(known.has(u.system), `${cls} ${kind}: ${u.system}`);
    return 'ok';
  }, 60000);

  test('port uses: a toilet gets its ports with it, and a drain begins there with its system and size, down before it turns (P-1597)', async (assert) => {
    await ready(); const uses = D.require('data/port-uses'); const x = toolsOf();
    try {
      x.bar.use('fitout'); x.set('fitout.what', 'toilet'); x.click([50, 0], [50, 10]); assert.equal(x.error(), '');
      const made = x.of('create_port'); assert.deepEqual(made.map((/** @type {any} */ o) => [o.name, o.element]), [['ColdWater', 'new-1'], ['Drainage', 'new-1']]);
      x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'the toilet and its ports in one Ångra');
      // Turned a quarter: its back at x = 5, facing +x.
      x.click([50, 20], [60, 20]); const [cold, drain] = uses.waiting(x.cs.ops);
      assert.deepEqual([round(cold.at), round(cold.dir), round(drain.at), round(drain.dir)], [[5, 2, 0.21], [-1, 0, 0], [5.325, 2, 0], [0, 0, -1]]);
      x.bar.use('pipe'); x.click([53.25, 20]);
      assert.deepEqual([x.build('pipe.type').value, x.num('pipe.pipeSize'), x.num('pipe.z')], ['DRAINAGE', 0.11, -0.3703], 'the drain\'s system, a toilet\'s size, and the height it can turn at');
      x.click([100, 20], [100, 20]); assert.equal(x.error(), '');
      const run = x.of('create_element').slice(1); assert.deepEqual(run.map((/** @type {any} */ o) => o.predefined_type), ['RIGIDSEGMENT', 'BEND', 'RIGIDSEGMENT'], 'down, a bend, and on');
      assert.ok(x.of('connect_ports').some((/** @type {any} */ o) => o.other === drain.id), 'connected to the toilet');
      assert.deepEqual([x.of('create_port').slice(2)[0].flow_direction, x.of('set_group')[0].predefined_type], ['SINK', 'DRAINAGE'], 'the way the drain flows');
      // The next one keeps the size a person has given.
      x.set('pipe.pipeSize', '0.09'); x.click([50, 20]); assert.deepEqual([x.build('pipe.type').value, x.num('pipe.pipeSize')], ['DOMESTICCOLDWATER', 0.09]);
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('port uses: from port to port in the file the size, the system and the way are inherited, and another system is refused with both names (P-1597)', async (assert) => {
    await ready(); const t = D.require('ui/i18n').t; const id = (/** @type {string} */ k) => `0PortInTheModel000000${k}`; 
    const port = (/** @type {string} */ guid, /** @type {number[]} */ at, /** @type {number[]} */ dir, /** @type {string} */ flow, /** @type {string} */ named, more = {}) => Object.assign({ guid, at, dir, flow, named, system: 'VENTILATION', kind: 'DUCT', beside: [], owner: { typ: 'IfcDuctSegment' } }, more);
    const x = toolsOf([port(id('A'), [0, 0, 2.6], [1, 0, 0], 'SOURCE', 'TF1', { measures: { box: { w: 0.4, h: 0.2, slack: 0.002 } } }), port(id('B'), [10, 5, 2.6], [-1, 0, 0], 'SINK', 'TF1'), port(id('C'), [10, -5, 2.6], [-1, 0, 0], 'SINK', 'TF2'), port(id('D'), [5, 8, 2.6], [0, 0, 1], 'SINK', '', { owner: { typ: 'IfcAirTerminal' } })]);
    try {
      x.bar.use('pipe'); x.click([0, 0]);
      assert.deepEqual([x.build('pipe.kind').value, x.build('pipe.section').value, x.num('pipe.width'), x.num('pipe.height'), x.build('pipe.name').value, x.build('pipe.type').value], ['duct', 'square', 0.4, 0.2, 'TF1', 'VENTILATION']);
      x.click([100, -50]); assert.equal(x.error(), t('model.edit.pipe.err.named', { a: 'TF1', b: 'TF2' })); assert.deepEqual([x.cs.ops.length, x.bar.state.chain.length], [0, 1], 'back to the port it began at, without the turns put in on the way');
      x.click([100, 50]); assert.equal(x.error(), '');
      assert.deepEqual(x.of('create_element').filter((/** @type {any} */ o) => o.predefined_type !== 'BEND').map((/** @type {any} */ o) => [o.rotation, o.shape.depth > 2]), [[0, true], [90, true], [0, true]], 'straight out, across halfway, and straight in');
      assert.deepEqual(x.of('connect_ports').map((/** @type {any} */ o) => o.other).filter((/** @type {string} */ o) => /^0/.test(o)), [id('A'), id('B')]); assert.equal(x.of('set_group')[0].name, 'TF1');
      // Down into a terminal that looks up, from the height the run has.
      x.set('pipe.z', '4.6'); x.click([50, 65], [50, 80]); assert.equal(x.error(), '');
      const last = x.of('create_element').slice(-1)[0]; assert.deepEqual([last.shape.along, last.at], ['z', [5, 8]], 'its last stretch is plumb');
      assert.ok(x.of('set_group').slice(-1)[0].name !== 'TF1', 'the name taken from the first port is not the next run\'s');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('port uses: a run to a port behind, beside or over the one it leaves goes round in square turns, whichever way the two look (P-1597)', async (assert) => {
    await ready(); const ways = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]; const said = /** @type {string[]} */ ([]);
    const at = (/** @type {string} */ guid, /** @type {number[]} */ p, /** @type {number[]} */ dir, /** @type {string} */ flow) => ({ guid: `0PortInTheModel000000${guid}`, at: p, dir, flow, named: '', system: 'HEATING', kind: 'PIPE', beside: [], owner: { typ: 'IfcPipeSegment' } });
    for (const goal of [[-4, 0, 2.6], [-3, 2, 1], [3, -2, 2.6]]) for (const into of ways) {
      const x = toolsOf([at('A', [0, 0, 2.6], [1, 0, 0], 'SOURCE'), at('B', goal, into, 'SINK')]);
      try { x.bar.use('pipe'); x.click([0, 0], [goal[0] * 10, goal[1] * 10]); if (x.error() || x.of('connect_ports').filter((/** @type {any} */ o) => /^0Port/.test(o.other)).length !== 2) said.push(`${goal} ${into}: ${x.error()}`); } finally { x.done(); }
    }
    assert.deepEqual(said, []);
    return 'ok';
  }, 60000);

  test('port uses: a cable from a board\'s circuit to a socket is one piece between their ports (P-1597)', async (assert) => {
    await ready(); const uses = D.require('data/port-uses'); const x = toolsOf(); const w = D.require('ai/write-tools');
    try {
      const put = (/** @type {any} */ args) => { const { ref } = w.call(x.cs, 'create_element', Object.assign({ storey: 'Plan 1', object_type: null, type: null, stair: null, part_of: null, host: null, rotation: 0 }, args)); for (const p of uses.forElement(args)) w.call(x.cs, 'create_port', Object.assign({ element: ref }, p)); };
      put({ ifc_class: 'IfcElectricDistributionBoard', predefined_type: 'CONSUMERUNIT', name: 'C1', at: [1, 0], z: 1.5, shape: { profile: 'rectangle', x: 0.9, y: 0.1, radius: null, outline: null, depth: 0.5, along: 'z' } });
      put({ ifc_class: 'IfcOutlet', predefined_type: 'POWEROUTLET', name: 'U1', at: [6, 0], z: 0.3, shape: { profile: 'rectangle', x: 0.08, y: 0.02, radius: null, outline: null, depth: 0.08, along: 'z' } });
      const [, , first, ...rest] = uses.waiting(x.cs.ops); const socket = rest[rest.length - 1]; assert.deepEqual([first.kind, first.flow, round(first.dir), socket.flow, round(socket.dir)], ['CABLE', 'SOURCE', [0, 0, 1], 'SINK', [0, -1, 0]]);
      x.bar.use('pipe'); x.click([first.at[0] * 10, first.at[1] * 10]); assert.deepEqual([x.build('pipe.kind').value, x.build('pipe.type').value], ['wire', 'ELECTRICAL']);
      x.click([socket.at[0] * 10, socket.at[1] * 10]); assert.equal(x.error(), '');
      const cable = x.of('create_element').slice(2); assert.deepEqual([cable.length, cable[0].ifc_class, cable[0].predefined_type, cable[0].shape.profile], [1, 'IfcCableSegment', 'CABLESEGMENT', 'circle']);
      assert.deepEqual(x.of('connect_ports').map((/** @type {any} */ o) => o.other), [first.id, socket.id]);
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('port uses with Python: a bathroom\'s ports in the file, the way out of each read back, and a drain that meets the toilet (P-1597)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]); const x = toolsOf();
    const load = async (/** @type {File} */ file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
    try {
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'bad.ifc' }).file()); await bridge.start();
      x.bar.use('fitout'); x.set('fitout.what', 'bathroom'); x.click([0, 0], [25, 0]); x.click([25, 60], [0, 60]); assert.equal(x.error(), '');
      const waits = D.require('data/port-uses').waiting(x.cs.ops); assert.equal(waits.length, 12);
      const drain = waits.find((/** @type {any} */ p) => p.predefined === 'TOILETPAN' && p.system === 'DRAINAGE');
      x.bar.use('pipe'); x.click([drain.at[0] * 10, drain.at[1] * 10], [drain.at[0] * 10, 30]); x.bar.finish(); assert.equal(x.error(), '');
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, D.require('ai/write-tools').toWheel(x.cs), { changesetId: x.cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes);
      const got = await load(new File([/** @type {any} */ (bytes.slice())], 'bad-klar.ifc')); const flow = await D.require('analysis/network-flow').read(got.id);
      const key = (/** @type {any} */ p) => JSON.stringify([round(p.at), p.dir && round(p.dir), p.system]); const open = new Set(flow.open.map(key));
      const missing = waits.filter((/** @type {any} */ p) => p.id !== drain.id && !open.has(key(p))); assert.deepEqual([missing.map(key), flow.open.length], [[], 12], 'as the tools drew them, and the pipe\'s own end: ' + Array.from(open).join(' '));
      const end = flow.open.find((/** @type {any} */ p) => /Segment$/.test(p.owner.typ)); assert.ok(Math.abs(end.measures.outer - 0.11) < 1e-6 && end.named, 'its size and system for the one who goes on: ' + JSON.stringify(end));
      return `${flow.open.length} open ports`;
    } finally { x.done(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 240000);
})();
