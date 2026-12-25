// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of pipes with a fall and of stacks (P-1599): a run that rises from its outlet as it is drawn, whichever way that is, a plumb
 * stretch that takes up the difference where both ends are held, Fall mot ett utlopp on pipes that are there, and Stam genom våningar;
 * and Ändra mått (P-1600), which gives a pipe, its run or its system another size.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta'], () => resolve(null))).catch(reject); }); };
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const tidy = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 + 0;
  const STOREYS = ['Källare', 'Plan 1', 'Plan 2'].map((name, i) => ({ name, elevation: 3 * i }));

  /** Bygg over a plan seen from above, a pixel a decimetre. @param {any} [more] @param {any} [on] */
  function toolsOf(more = {}, on = {}) {
    const write = D.require('ai/write-tools'); const cs = write.create('fall');
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => on.under || null, typeOf: () => on.cls || '', spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => STOREYS, types: () => [], ops: () => cs.ops, openPorts: () => [], schema: () => 'IFC4', add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) }, more));
    document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const field = (/** @type {string} */ key) => q(`[data-model-tools-build="${key}"]`) || q(`[data-model-tools-form="${key}"]`);
    const set = (/** @type {string} */ key, /** @type {any} */ value) => { const el = field(key); if (!el) throw new Error('no field ' + key); el.value = String(value); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
    return { cs, bar, field, set, click: (/** @type {number[][]} */ ...pts) => { for (const [x, y] of pts) bar.tool.click(x * 10, y * 10, {}); }, of: (/** @type {string} */ tool) => cs.ops.filter((/** @type {any} */ o) => o.tool === tool),
      text: () => bar.el.textContent, error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }
  /** The heights that a step's segment begins and ends at. @param {any} o */
  const ends = (o) => (o.shape.path ? [o.shape.path[0][2], o.shape.path[o.shape.path.length - 1][2]] : [o.z, o.shape.along === 'z' ? o.z + o.shape.depth : o.z]).map(tidy);

  test('pipe fall: the outlet keeps the height drawn and the run rises from it, and a plumb stretch takes up the difference between two ends that are held (P-1599)', async (assert) => {
    await ready(); const x = toolsOf();
    try {
      x.bar.use('pipe'); x.set('pipe.type', 'SEWAGE'); x.set('pipe.pipeSize', '0.11'); x.set('pipe.z', '0'); x.set('pipe.fall', '1');
      x.click([0, 0], [10, 0], [10, 0]); assert.equal(x.error(), ''); assert.deepEqual(ends(x.of('create_element')[0]), [0.1, 0], 'drawn towards the outlet');
      x.set('pipe.flow', 'against'); x.click([0, 9], [10, 9], [10, 9]); assert.deepEqual(ends(x.of('create_element')[1]), [0, 0.1], 'drawn from it'); x.set('pipe.flow', 'along');
      // From the end of the first, a metre up, down to the main, which lies five centimetres up there.
      const n = x.cs.ops.length; x.set('pipe.pipeSize', '0.05'); x.set('pipe.z', '1'); x.click([5, 4]); x.set('pipe.z', '0'); x.click([5, 3], [5, 0]); assert.equal(x.error(), '');
      const run = x.cs.ops.slice(n).filter((/** @type {any} */ o) => o.tool === 'create_element' && o.predefined_type !== 'BEND').map(ends); assert.deepEqual([run[0][1], run[run.length - 1][1], run[run.length - 1][0] > 0.08], [1, 0.05, true], 'the start and the main are where they were: ' + JSON.stringify(run));
      assert.equal(x.of('create_fitting').filter((/** @type {any} */ o) => o.kind === 'tee').length, 1);
      const run2 = D.require('data/pipe-run'); assert.deepEqual([run2.takenUp([[0, 0, 0], [1, 0, 0]], 0.1, false), run2.takenUp([[0, 0, 1], [0, 0, 0.05], [1, 0, 0.05]], 0.94, false)], [null, null], 'nothing plumb, or too little of it');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe fall: Stam genom våningar puts a segment on each storey at one click, connected and in one system, and a pipe on a storey branches off from it (P-1599)', async (assert) => {
    await ready(); const x = toolsOf();
    try {
      x.bar.use('pipe'); x.set('pipe.way', 'riser'); assert.ok(!/model\.edit\.|\{\w+\}/.test(x.text()), 'every text is there'); x.set('pipe.type', 'SEWAGE'); x.set('pipe.pipeSize', '0.11'); x.set('pipe.low', 'Källare'); x.set('pipe.high', 'Plan 2'); x.set('pipe.foot', '-0.5'); x.set('pipe.top', '1');
      x.click([2, 2]); assert.equal(x.error(), ''); const parts = x.of('create_element'); assert.deepEqual(parts.map((/** @type {any} */ o) => [o.storey, ...ends(o)]), [['Källare', -0.5, 3], ['Plan 1', 0, 3], ['Plan 2', 0, 1]]);
      assert.deepEqual([x.of('connect_ports').length, x.of('set_group')[0].ids.length, x.of('create_port')[0].flow_direction], [2, 3, 'SOURCE'], 'a drain flows down');
      const n = x.cs.ops.length; x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'one Ångra'); x.click([2, 2]); assert.equal(x.cs.ops.length, n);
      // Lock i öppna ändar closes the foot and the top (G490).
      const lids = (/** @type {boolean} */ on) => { const el = x.field('pipe.cap'); el.checked = on; el.dispatchEvent(new Event('change')); }; x.bar.undo(); lids(true); x.click([2, 2]); assert.equal(x.error(), '');
      const made = x.of('create_element'); assert.deepEqual(x.of('create_fitting').map((/** @type {any} */ o) => [o.kind, o.end, o.segments]), [['cap', 'start', [made[0].ref]], ['cap', 'end', [made[2].ref]]]); x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'the lids with it'); lids(false); x.click([2, 2]); assert.equal(x.cs.ops.length, n);
      x.bar.setStorey('Plan 1'); x.set('pipe.way', 'points'); x.set('pipe.pipeSize', '0.05'); x.set('pipe.z', '0.4'); x.click([2, 2], [5, 2], [5, 2]); assert.equal(x.error(), '');
      const cut = x.of('split_segment')[0]; assert.deepEqual([cut.id, tidy(cut.at)], [x.of('create_element')[1].ref, 0.4], 'the storey\'s own part, at the height drawn');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe fall: Fall mot ett utlopp names the port nearest the click and what the pipes flow to, for all pipes or the run (P-1599)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const on = { under: /** @type {any} */ (1), cls: 'IfcPipeSegment' };
    const PIPE = { placement: { o: [1, 1, 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, items: [{ kind: 'extrusion', depth: 4, dir: [0, 0, 1], frame: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] } }] };
    const ports = ['0PortAtItsBeginning0000', '0PortAtItsOtherEnd00000'].map((s) => s.slice(0, 22)); const runs = { segs: [{ id: 'x', ids: ['1'], line: D.require('data/run-line').lineOf(PIPE), ends: ports }], joints: [] };
    const x = toolsOf({ shapeOf: async () => PIPE, runs: () => runs, pieceTypes: () => [] }, on); const press = async (/** @type {number} */ a, /** @type {number} */ b) => { x.click([a, b]); await wait(40); };
    try {
      x.bar.use('fitting'); x.set('fitting.kind', 'fall'); assert.ok(!/model\.edit\.|\{\w+\}/.test(x.text()), 'every text is there'); x.set('fitting.fall', '1.5'); await press(4.5, 1); assert.equal(x.error(), '');
      const said = () => { const o = x.of('set_run_fall').slice(-1)[0]; return [o.outlet, o.per_mille, o.ids || null]; }; assert.deepEqual(said(), [ports[1], 15, null]);
      assert.ok(D.require('ai/write-tools').describe(x.of('set_run_fall')[0]).startsWith(t('ai.change.set_run_fall.all', { value: D.require('ui/i18n').formatNumber(1.5) })), 'in percent, as it was typed (G492)');
      await press(1.5, 1); assert.deepEqual(said()[0], ports[0]);
      on.under = 7; on.cls = 'IfcWasteTerminal'; await press(1.5, 1); assert.deepEqual(said(), [7, 15, null]);
      on.cls = 'IfcWall'; await press(1.5, 1); assert.equal(x.error(), t('model.edit.fitting.fall.click'));
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe flow: Flödesriktning sends the flow of the run towards the end nearest the click, through the port there or the one at the other end (P-1871)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const net = D.require('data/run-net'); const on = { under: /** @type {any} */ (1), cls: 'IfcPipeSegment' };
    const PIPE = { placement: { o: [1, 1, 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, items: [{ kind: 'extrusion', depth: 4, dir: [0, 0, 1], frame: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] } }] };
    const ports = ['0PortAtItsBeginning000', '0PortAtItsOtherEnd0000']; const seg = { id: 'x', ids: ['1'], line: D.require('data/run-line').lineOf(PIPE), ends: ports.slice(), flow: '' }; const runs = { segs: [seg], joints: [] };
    const x = toolsOf({ shapeOf: async () => PIPE, runs: () => runs, pieceTypes: () => [] }, on); const press = async (/** @type {number} */ a, /** @type {number} */ b) => { x.click([a, b]); await wait(40); };
    const said = () => { const o = x.of('edit_port').slice(-1)[0]; return [o.port, o.flow_direction, o.along]; };
    try {
      x.bar.use('fitting'); x.set('fitting.kind', 'flow'); assert.ok(!/model\.edit\.|\{\w+\}/.test(x.text()), 'every text is there'); await press(4.5, 1); assert.equal(x.error(), ''); assert.deepEqual(said(), [ports[1], 'SOURCE', true]);
      await press(1.5, 1); assert.deepEqual(said(), [ports[0], 'SOURCE', true]);
      seg.ends = [ports[0], '']; await press(4.5, 1); assert.deepEqual(said(), [ports[0], 'SINK', true], 'in at the other end');
      const n = x.cs.ops.length; seg.ends = ['', '']; await press(4.5, 1); assert.deepEqual([x.error(), x.cs.ops.length], [t('model.edit.fitting.flow.none'), n]);
      on.cls = 'IfcWall'; await press(4.5, 1); assert.equal(x.error(), t('model.edit.fitting.flow.click'));
      // What the tools after it read: the pipe turned, the others not known, and each half of a pipe that is cut with its own end.
      const two = [Object.assign({}, seg, { ends: ports, flow: 'along' }), Object.assign({}, seg, { id: 'y', ids: ['2'], ends: ['', ''], flow: 'along' })];
      assert.deepEqual(net.after(two, [], [{ tool: 'edit_port', port: ports[0], flow_direction: 'SOURCE', along: true }]).segs.map((/** @type {any} */ s) => s.flow), ['against', '']);
      assert.deepEqual(net.after(two, [], [{ tool: 'edit_port', port: ports[1], flow_direction: 'SINK' }]).segs.map((/** @type {any} */ s) => s.flow), ['against', 'along']);
      assert.deepEqual(net.after(two, [], [{ tool: 'split_segment', id: '1', at: 1, ref: 'new-1' }]).segs.map((/** @type {any} */ s) => s.ends), [[ports[0], ''], ['', ''], ['', ports[1]]]);
      assert.deepEqual(two[0].ends, ports, 'what was given stands');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe size: Ändra mått gives the pipe clicked, the marked ones, the run or the system the size, and the wall it has unless another is typed (P-1600)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const on = { under: /** @type {any} */ (1), cls: 'IfcPipeSegment' }; let marked = /** @type {any[]} */ ([]);
    const PIPE = { placement: { o: [1, 1, 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, items: [{ kind: 'extrusion', depth: 4, dir: [0, 0, 1], frame: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, profile: { kind: 'circle_hollow', sizes: { radius: 0.025, wall: 0.002 } } }] };
    const x = toolsOf({ shapeOf: async () => PIPE, marked: () => marked, pieceTypes: () => [] }, on); const press = async () => { x.click([2, 1]); await wait(40); };
    const said = () => { const o = x.of('resize_run').slice(-1)[0]; return [o.ids, o.extent, o.shape.profile, o.shape.radius || [o.shape.x, o.shape.y], o.shape.wall || null]; };
    try {
      x.bar.use('fitting'); x.set('fitting.kind', 'resize'); assert.ok(!/model\.edit\.|\{\w+\}/.test(x.text()), 'every text is there'); x.set('fitting.diameter', '0.08'); await press(); assert.equal(x.error(), '');
      assert.deepEqual(said(), [[1], 'run', 'circle_hollow', 0.04, 0.002]);
      marked = [1, 3]; x.set('fitting.reach', 'given'); await press(); assert.deepEqual(said().slice(0, 2), [[1, 3], null]); marked = [];
      x.set('fitting.section', 'square'); x.set('fitting.reach', 'system'); x.set('fitting.width', '0.3'); x.set('fitting.height', '0.1'); x.set('fitting.wall', '0.001'); await press(); assert.deepEqual(said(), [[1], 'system', 'rectangle_hollow', [0.3, 0.1], 0.001]);
      const n = x.cs.ops.length; x.set('fitting.wall', '0.2'); await press(); assert.deepEqual([x.error(), x.cs.ops.length], [t('model.edit.fitting.resize.wall'), n]);
      on.cls = 'IfcWall'; await press(); assert.equal(x.cs.ops.length, n, 'a wall has none');
      return 'ok';
    } finally { x.done(); }
  }, 60000);

  test('pipe fall with Python: the core gives a net that lies level its fall from the outlet, and makes a stack through three storeys that a pipe branches off from (P-1599)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]); let x = toolsOf(); const flow = D.require('analysis/network-flow');
    const load = async (/** @type {File} */ file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
    const through = async (/** @type {any} */ ds, /** @type {string} */ name) => {
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, D.require('ai/write-tools').toWheel(x.cs), { changesetId: x.cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      return load(new File([/** @type {any} */ ((typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes)).slice())], name));
    };
    try {
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'fall.ifc', storeys: STOREYS.map((s) => s.name) }).file()); await bridge.start();
      x.bar.use('pipe'); x.set('pipe.way', 'riser'); x.set('pipe.type', 'SEWAGE'); x.set('pipe.pipeSize', '0.11'); x.set('pipe.low', 'Källare'); x.set('pipe.high', 'Plan 2'); x.set('pipe.top', '1'); x.click([2, 2]);
      x.bar.setStorey('Plan 1'); x.set('pipe.way', 'points'); x.set('pipe.pipeSize', '0.05'); x.set('pipe.z', '0.4'); x.click([2, 2], [8, 2], [8, 2], [5, 2], [5, 5], [5, 5]); assert.equal(x.error(), '');
      const one = await through(ds, 'fall-1.ifc'); const got = await flow.segments(one.id); assert.equal(got.segs.length, 7, 'three storeys, one of them cut in two, the pipe cut in two, and its branch');
      const pipe = got.segs.filter((/** @type {any} */ s) => Math.abs(s.line.stretches[0].a[2] - 3.4) < 0.01 && Math.abs(s.line.stretches[0].a[1] - 2) < 0.01).sort((/** @type {any} */ a, /** @type {any} */ b) => Math.min(a.line.stretches[0].a[0], a.line.stretches[0].b[0]) - Math.min(b.line.stretches[0].a[0], b.line.stretches[0].b[0]))[0];
      assert.ok(pipe && pipe.ends.every(Boolean), 'the ports at both its ends: ' + JSON.stringify(pipe && pipe.ends)); const { a, b } = pipe.line.stretches[0]; x.done();
      x = toolsOf({ runs: () => got, pieceTypes: () => [], shapeOf: (/** @type {any} */ i) => D.require('data/ifc-step').shape(one.id + ':fall', async () => (await D.require('data/model').original(one.id)).bytes, i) }, { under: Number(pipe.ids[1]), cls: 'IfcPipeSegment' });
      // Nearest the stack, which is where it flows to.
      x.bar.use('fitting'); x.set('fitting.kind', 'fall'); x.set('fitting.fall', '2'); x.click([Math.min(a[0], b[0]) + 0.1, 2]); for (let k = 0; k < 100 && !x.of('set_run_fall').length && !x.error(); k++) await wait(50); assert.equal(x.error(), '');
      const two = await through(one, 'fall-2.ifc'); const now = await flow.segments(two.id); const top = Math.max(...now.segs.filter((/** @type {any} */ s) => Math.abs(s.across - 0.05) < 0.001).flatMap((/** @type {any} */ s) => s.line.stretches.flatMap((/** @type {any} */ y) => [y.a[2], y.b[2]])));
      assert.ok(top > 3.4 + 0.1 && top < 3.4 + 0.13, 'two centimetres a metre, six metres out: ' + top); assert.equal((await flow.read(two.id)).open.length, 4, 'all still connected');
      return `${now.segs.length} segments`;
    } finally { x.done(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 300000);

  test('pipe size with Python: the core gives a whole system the size, with its bends and tees, and puts a transition where only a part gets it (P-1600)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const { bridge } = D.require('data/python-bridge'); const made = /** @type {string[]} */ ([]); const flow = D.require('analysis/network-flow');
    const load = async (/** @type {File} */ file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
    try {
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'size.ifc', storeys: STOREYS.map((s) => s.name) }).file()); await bridge.start(); const counts = [];
      for (const extent of ['system', 'given']) {
        const x = toolsOf({ shapeOf: async () => null });
        try {
          x.bar.use('pipe'); x.set('pipe.type', 'HEATING'); x.set('pipe.pipeSize', '0.05'); x.set('pipe.z', '1'); x.click([0, 0], [8, 0], [8, 5], [8, 5], [4, 0], [4, 4], [4, 4]); assert.equal(x.error(), '');
          const step = D.require('ai/write-tools').call(x.cs, 'resize_run', { ids: [x.of('create_element')[0].ref], shape: { profile: 'circle', radius: 0.04 }, extent }); assert.ok(!step.error, step.error);
          const out = await D.require('data/ifc-ops').previewChangeset(ds.id, D.require('ai/write-tools').toWheel(x.cs), { changesetId: x.cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
          const now = await load(new File([/** @type {any} */ ((typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes)).slice())], `size-${extent}.ifc`)); const got = await flow.segments(now.id);
          assert.equal((await flow.read(now.id)).open.length, 3, 'all still connected'); counts.push(got.segs.filter((/** @type {any} */ s) => Math.abs(s.across - 0.08) < 0.001).length);
        } finally { x.done(); }
      }
      assert.deepEqual(counts, [4, 1]); return 'ok';
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 300000);
})();
