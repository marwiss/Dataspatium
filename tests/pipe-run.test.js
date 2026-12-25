// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the installations drawn and followed (P-722): data/pipe-run's stretches and bends, Bygg's Rör, kanal och kabelstege with a view stubbed
 * without WebGL (its riser, its open ports and the ends that meet), the flow through a file's ports (analysis/network-flow, the checks
 * N08 and N09), Flöde in 3D, the ways found past what stands in the way (P-429, analysis/route-core and Hitta väg) and, with Python, the runs made by the core and found sound. No network calls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const made = [];
  const load = async (file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };
  const round = (v) => Math.round(v * 1e4) / 1e4;

  /** A box as triangles, nine numbers each, from its lowest corner to its highest. @param {number[]} a @param {number[]} b */
  function boxOf(a, b) {
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
    return [0, 1, 3, 0, 3, 2, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 3, 7, 1, 7, 5].flatMap((i) => p[i]);
  }

  /** Rör och kanal over a plan seen from above, a pixel a decimetre; `ports` are the model's open ports. */
  function toolOf(ports = [], obstacles = null) {
    const write = D.require('ai/write-tools'); const cs = write.create('pipes');
    const seen = { sketch: /** @type {any} */ (null) };
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { seen.sketch = x; }, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, openPorts: () => ports, obstacles: async () => (obstacles ? obstacles() : null), schema: () => 'IFC4', add: (name, args) => {
      if (name === 'manage_changeset') { const out = write.call(cs, name, args); return out; }
      return write.call(cs, name, args);
    } });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const build = (key) => q(`[data-model-tools-build="pipe.${key}"]`);
    const set = (key, value) => { const el = build(key); if (!el) throw new Error('no field ' + key); el.value = String(value); el.dispatchEvent(new Event(key === 'name' ? 'input' : 'change')); };
    return { cs, bar, seen, q, build, set, count: (tool) => cs.ops.filter((o) => o.tool === tool).length, click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); },
      hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('pipe run: straight stretches, bends that meet them, a fall that the bends do not have, and what cannot be made (P-722)', async (assert) => {
    await ai();
    const run = D.require('data/pipe-run');
    const o = { across: 0.1, upright: 0.1, bend: 1.5 };
    const parts = run.partsOf([[0, 0, 2], [4, 0, 2], [4, 0, 2], [4, 3, 2], [4, 3, 0.5]], o);
    assert.deepEqual(parts.map((p) => p.bend), [false, true, false, true, false]);
    for (let i = 1; i < parts.length; i++) assert.deepEqual(parts[i].pts[0], parts[i - 1].pts[parts[i - 1].pts.length - 1], 'each from where the last ends');
    assert.deepEqual([parts[0].pts[1], parts[1].pts[parts[1].pts.length - 1]].map((p) => p.map(round)), [[3.85, 0, 2], [4, 0.15, 2]], 'the bend takes its radius from each');
    const falls = run.partsOf([[0, 0, 0], [5, 0, 0], [5, 5, 0]], Object.assign({ fall: 0.01 }, o));
    assert.equal(new Set(falls[1].pts.map((p) => p[2])).size, 1, 'a bend lies level');
    assert.equal(round(falls[2].pts[1][2]), -0.097, 'the stretches fall a centimetre a metre');
    const why = (pts, more) => { try { run.partsOf(pts, Object.assign({}, o, more)); return ''; } catch (err) { return /** @type {any} */ (err).key + ' ' + /** @type {any} */ (err).at; } };
    assert.deepEqual([why([[0, 0, 0], [0.2, 0, 0], [0.2, 5, 0]]), why([[0, 0, 0], [5, 0, 0], [0, 0.5, 0]]), why([[0, 0, 0], [5, 0, 0], [8, 3, 2]]), why([[0, 0, 0], [5, 0, 0], [5, 0, 3], [5, 5, 3]], { across: 0.4, upright: 0.2 })], ['short 1', 'sharp 1', 'twist 1', 'turned 1']);
    assert.deepEqual([run.flowFrom('along', 'SINK', null), run.flowFrom('against', '', 'SINK'), run.flowFrom('along', 'SOURCE', 'SOURCE'), run.flowFrom('none', null, null)], ['against', 'along', null, 'none']);
    // IFC2X3 has no such classes, and its ports no kind.
    const old = run.stepsOf({ points: [[0, 0, 0], [3, 0, 0], [3, 3, 0]], kind: 'pipe', profile: { profile: 'circle', radius: 0.05 }, storey: null, schema: 'IFC2X3', flow: 'along', names: { segment: 'R', bend: 'B', in: 'I', out: 'U' } });
    assert.ok(!/IfcPipe/.test(JSON.stringify(old.steps.map((x) => (typeof x.args === 'function' ? x.args([]) : x.args)))));
  });

  test('pipe tool: a run with a riser in one change, the next one goes on from its open port, and one that comes to a port ends there (P-722)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const x = toolOf([{ guid: '0PortInTheModel00000A1', at: [10, 3, 0.5], flow: 'SINK', system: 'DOMESTICCOLDWATER', kind: 'PIPE' }]);
    try {
      x.bar.use('pipe');
      assert.equal(x.hint(), 'model.edit.pipe.first');
      for (const f of x.q('[data-model-tools-fields]').querySelectorAll('[data-model-tools-build]')) assert.ok(f.getAttribute('title'), `${f.getAttribute('data-model-tools-build')} has a tip`);
      assert.ok(!/model\.edit/.test(x.bar.options.textContent + x.bar.el.textContent), 'every text is there');
      x.set('type', 'DOMESTICCOLDWATER'); x.set('name', 'KV1');
      x.click([0, 0], [40, 0], [40, 60]);
      // Ångra steg while a run is drawn takes the last point, not a step (a tablet has no Backspace).
      x.q('[data-model-tools-undo]').click();
      assert.deepEqual([x.bar.state.chain.length, x.cs.ops.length], [2, 0], 'the last point taken back');
      x.set('z', '0.5');
      x.click([40, 30]);
      assert.deepEqual(x.bar.state.chain, [[0, 0, 2.5], [4, 0, 2.5], [4, 0, 0.5], [4, 3, 0.5]], 'down where the height was changed');
      x.bar.tool.move(60, 30, {});
      assert.equal(x.seen.sketch.labels[0].text, `${D.require('ui/i18n').formatNumber(11)} m`, 'its length as it is drawn');
      x.click([40, 30]);
      assert.equal(x.error(), '');
      assert.deepEqual([x.count('create_element'), x.count('create_port'), x.count('connect_ports'), x.count('change_class'), x.count('set_group')], [5, 10, 4, 0, 1], 'three segments and two bends, connected, in the system');
      assert.deepEqual([x.cs.ops.find((o) => o.tool === 'set_group').name, x.bar.state.chain.length], ['KV1', 0]);
      const n = x.cs.ops.length;
      // On from its open end: height, system and size are the port's, and the two are connected.
      x.set('z', '2'); x.set('type', '');
      x.click([40, 30]);
      assert.deepEqual([x.build('z').value, x.build('type').value, x.build('kind').hasAttribute('disabled')], [D.require('ui/i18n').formatNumber(0.5), 'DOMESTICCOLDWATER', true]);
      // To the model's port, which ends the run without another click.
      x.click([100, 30]);
      assert.equal(x.error(), '');
      assert.deepEqual([x.count('create_element'), x.count('connect_ports'), x.bar.state.chain.length], [8, 8, 0], 'straight out of the port before it turns: two segments and a bend');
      assert.ok(x.cs.ops.some((o) => o.tool === 'connect_ports' && o.other === '0PortInTheModel00000A1'), 'to the port in the file');
      assert.deepEqual(x.bar.state && x.cs.ops.filter((o) => o.tool === 'create_port').slice(-2).map((o) => o.flow_direction), ['SINK', 'SOURCE']);
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, n, 'one step back takes the whole run');
      // Too short for its bend: said at the click, and the points before stay.
      x.set('bend', '30');
      x.click([0, 100], [20, 100], [20, 140]);
      assert.equal(x.error(), t('model.edit.pipe.err.short', { n: 2 }));
      assert.equal(x.bar.state.chain.length, 2); assert.equal(x.cs.ops.length, n);
      // A rectangular duct, by Klar.
      x.bar.use('pipe'); x.bar.use('pipe');
      const held = x.cs.ops.length;
      x.set('kind', 'duct'); x.set('section', 'square'); x.set('flow', 'against');
      x.click([0, 200], [50, 200]);
      x.bar.finish();
      assert.equal(x.cs.ops.length, held + 3 + 0, 'a segment and its two ports, without a system');
      assert.deepEqual([x.cs.ops[held].ifc_class, x.cs.ops[held].shape.profile, x.cs.ops[held + 1].flow_direction, x.cs.ops[held + 1].predefined_type], ['IfcDuctSegment', 'rectangle_hollow', 'SOURCE', 'DUCT']);
    } finally { x.done(); }
  }, 30000);

  /** Four pipes in a row: the first two connected, the third only lying against the second, the fourth connected to it from afar. */
  function row() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'flode.ifc' });
    const ids = []; const port = {};
    const pipe = (key, a, b, flows) => {
      const id = m.add(`IFCPIPESEGMENT('${m.G()}',$,'${key}',$,$,#${m.place(...a)},#${m.box(0.1, 0.1, 1)},$,.RIGIDSEGMENT.)`); ids.push(id);
      const own = [a, b].map((p, i) => (port[key + 'ab'[i]] = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${'ab'[i]}',$,$,#${m.place(...p)},$,.${flows[i]}.,.PIPE.,.HEATING.)`)));
      m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${id},${m.list(own)})`);
    };
    pipe('R1', [0, 0, 2.5], [3, 0, 2.5], ['SINK', 'NOTDEFINED']); pipe('R2', [3, 0, 2.5], [3, 2, 2.5], ['NOTDEFINED', 'NOTDEFINED']);
    pipe('R3', [3, 2, 2.505], [6, 2, 2.5], ['NOTDEFINED', 'NOTDEFINED']); pipe('R4', [6, 2.5, 2.5], [9, 2.5, 2.5], ['NOTDEFINED', 'NOTDEFINED']);
    for (const [a, b] of [['R1b', 'R2a'], ['R3b', 'R4a']]) m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port[a]},#${port[b]},$)`);
    m.contain(m.storeys[0], ids);
    return { file: m.file(), ids };
  }

  test('network flow: arrows found through the ports, the open ends, ends that meet and connections that lie apart (P-722, P-299)', async (assert) => {
    const [flows, checks] = await D.ensure(['draw'], () => [D.require('analysis/network-flow'), D.require('analysis/network-checks')]);
    try {
      const { file, ids } = row(); const ds = await load(file);
      const f = await flows.read(ds.id);
      assert.deepEqual(f.arrows.map((a) => [a.id, a.from, a.to, a.found]), [[ids[0], [0, 0, 2.5], [3, 0, 2.5], true], [ids[1], [3, 0, 2.5], [3, 2, 2.5], true]], 'one port says it, and it follows to the next pipe');
      assert.deepEqual(f.open.map((p) => [p.owner.namn, p.name, p.flow]), [['R1', 'a', 'SINK'], ['R2', 'b', 'SOURCE'], ['R3', 'a', ''], ['R4', 'b', '']]);
      const r = await checks.run(ds.id); const of = (id) => r.checks.find((c) => c.id === id);
      assert.deepEqual([of('N08').ids, of('N09').ids, of('N02').count], [[ids[1]], [ids[2]], 4], JSON.stringify(r.checks));
      const f2 = D.require('ui/i18n').formatNumber;
      assert.deepEqual([checks.detailOf(of('N08'), of('N08').examples[0]), checks.detailOf(of('N09'), of('N09').examples[0])], [D.t('netcheck.N08.found', { to: 'IfcPipeSegment R3' }), D.t('netcheck.N09.found', { d: f2(0.5), to: 'IfcPipeSegment R4' })]);
      // The same on a storey in plan: its own parts and what passes between its floor and the next one's; a riser is a point.
      const flow = { arrows: [{ id: 1, from: [0, 0, 0.5], to: [2, 0, 0.5], both: false }, { id: 2, from: [2, 0, 5], to: [2, 0, 0.5], both: false }, { id: 3, from: [0, 1, 4], to: [2, 1, 4], both: true }, { id: 4, from: [0, 2, -1], to: [2, 2, -1], both: false }],
        open: [{ owner: { id: 3 }, at: [2, 1, 4] }, { owner: { id: 4 }, at: [2, 2, -1] }] };
      const on = D.require('viz/plan-flow').itemsOf(flow, { toPlan: (q) => [q[0] - 1, q[1]], from: 0, to: 3, drawn: new Set([4]) });
      assert.deepEqual(on, { arrows: [{ a: [-1, 0], b: [1, 0], both: false, rises: 0 }, { a: [1, 0], b: [1, 0], both: false, rises: -1 }, { a: [-1, 2], b: [1, 2], both: false, rises: 0 }], open: [[1, 2]] });
      const lines = D.require('viz/model-flow').linesOf;
      assert.deepEqual([lines([0, 0, 0], [0.1, 0, 0], false).length, lines([0, 0, 0], [0, 0, 2], false).length, lines([0, 0, 0], [2, 1, 0], true).length], [2, 10, 18], 'a line, one with a head and one with two');
    } finally { await clean(); }
  }, 60000);

  test('ui: Flöde shows the arrows and the open ends in 3D (P-722)', async (assert) => {
    const ds = await load(row().file);
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, '3D');
      const choice = await waitFor(() => root.querySelector('[data-model-controls] [data-model-flow-mode]'), 8000, 'Flöde in Visning och filter');
      const choose = (value) => { /** @type {any} */ (choice).value = value; choice.dispatchEvent(new Event('change', { bubbles: true })); };
      choose('flow');
      await waitFor(() => root.querySelector('[data-model-flow="2,4"]'), 15000, 'two arrows and four open ends');
      choose('open');
      await waitFor(() => root.querySelector('[data-model-flow="0,4"]'), 8000, 'the open ends alone');
      // In plan the same choice draws the arrows on the storey.
      choose('flow'); const at = /** @type {any} */ (root.querySelector('[data-model-tools-storey]')).items().find((x) => !x.separator && x.id !== 'new'); at.onSelect();
      root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const box = await waitFor(() => root.querySelector('[data-model-plan-flow="2,4"]'), 15000, 'the arrows and the open ends in plan');
      choose('hidden');
      await waitFor(() => box.getAttribute('data-model-plan-flow') === '0,0', 8000, 'hidden in plan too');
      await waitFor(() => root.querySelector('[data-model-flow="0,0"]'), 8000, 'hidden again');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); await clean(); }
    return 'ok';
  }, 90000);

  test('route: past a wall, over it or through it, down and at 45° for a drain, out of a port its own way, and at most three (P-429)', async (assert) => {
    await ai();
    const { find } = D.require('analysis/route-core');
    const base = { across: 0.05, upright: 0.05, clearance: 0.05, leg: 0.17, start: [0, 0, 2.5], end: [6, 4, 2.5], tri: [] };
    const go = (o) => { const r = find(Object.assign({}, base, o)); assert.ok(r.ways.length <= 3, 'at most three'); return r; };
    const right = (w) => w.pts.slice(1).every((p, i) => p.filter((v, k) => Math.abs(v - w.pts[i][k]) > 1e-6).length === 1);
    const free = go({});
    assert.deepEqual([free.why, round(free.ways[0].length), free.ways[0].bends, free.ways.every(right)], ['', 10, 1, true], 'nothing in the way');
    const wall = boxOf([3, -10, -1], [3.2, 10, 6]);
    assert.deepEqual([go({ tri: wall }).ways.length, go({ tri: wall }).why], [0, 'none'], 'a wall across the whole room');
    const through = go({ tri: wall, kinds: new Uint8Array(12).fill(1) });
    assert.deepEqual([round(through.ways[0].length), through.ways[0].passes], [10, 1], 'through the wall, once');
    const thick = go({ tri: boxOf([3, -10, -1], [4, 10, 6]), kinds: new Uint8Array(12).fill(1), bodies: new Int32Array(12) });
    assert.deepEqual([round(thick.ways[0].length), thick.ways[0].passes], [10, 1], 'a wall a metre thick is one passage, not one for each face');
    assert.equal(go({ tri: boxOf([-1, -1, 1], [1, 1, 4]), bodies: new Int32Array(12) }).why, 'start', 'the beginning inside a body');
    const over = go({ tri: boxOf([3, -10, 0], [3.2, 10, 3]) }).ways;
    assert.ok(over.length && over.every((w) => w.passes === 0 && right(w) && Math.max(...w.pts.map((p) => p[2])) >= 3.075), 'over the lower wall with room for the clearance: ' + JSON.stringify(over));
    const drain = go({ slant: true, down: true, start: [0, 0, 0], end: [6, 4, -1], across: 0.11, upright: 0.11, leg: 0.37 }).ways;
    assert.ok(drain.length && drain.every((w) => w.pts.slice(1).every((p, i) => p[2] <= w.pts[i][2] + 1e-9)), 'a drain never rises');
    assert.ok(drain.some((w) => w.pts.slice(1).some((p, i) => { const d = [0, 1].map((k) => Math.abs(p[k] - w.pts[i][k])); return d[0] > 0.1 && Math.abs(d[0] - d[1]) < 1e-6; })), '45° where it is shorter: ' + JSON.stringify(drain));
    assert.deepEqual(go({ down: true, end: [6, 4, 3] }).ways, [], 'and is not taken upwards');
    const out = go({ startDir: [0, -1, 0] }).ways;
    assert.ok(out.length && out.every((w) => w.pts[1][1] < 0), 'first the way the port points');
    assert.ok(go({ tri: boxOf([-1, -0.1, 2.4], [0, 0.1, 2.6]), freeStart: true, startDir: [1, 0, 0] }).ways.length, 'the port\'s own pipe is not in its way');
    const crossed = go({ end: [6, 0, 2.5], bars: [{ a: [3, -1, 2.5], b: [3, 1, 2.5], r: 0.05 }] }).ways;
    assert.ok(crossed.length && crossed.every((w) => w.length > 6), 'round a run drawn before');
  }, 30000);

  test('pipe tool: Hitta väg proposes ways, shows the one chosen and makes it a run, and says why when there is none (P-429)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    let things = /** @type {any} */ ({ tri: [], kinds: [] });
    const x = toolOf([{ guid: '0PortInTheModel00000A1', at: [10, 3, 2.5], dir: [-1, 0, 0], flow: 'SINK', system: 'DOMESTICCOLDWATER', kind: 'PIPE' }],
      () => things && Object.assign({}, things, things.tri ? { tri: Float64Array.from(things.tri), kinds: Uint8Array.from(things.kinds), bodies: Int32Array.from(things.kinds) } : {}));
    const shown = () => waitFor(() => (x.hint() === 'model.edit.pipe.auto.accept' ? x.build('which') : null), 8000, 'ways: ' + x.error());
    const refused = async (key) => { await waitFor(() => x.error(), 8000, 'the refusal ' + key); assert.equal(x.error(), t('model.edit.pipe.err.auto.' + key)); assert.equal(x.bar.state.chain.length, 1, 'the first point stays'); };
    try {
      x.bar.use('pipe');
      x.set('way', 'auto'); x.set('type', 'DOMESTICCOLDWATER'); x.set('name', 'KV1');
      x.click([0, 0]);
      assert.equal(x.hint(), 'model.edit.pipe.auto.next');
      x.click([40, 30]);
      const which = await shown();
      for (const f of x.q('[data-model-tools-fields]').querySelectorAll('[data-model-tools-build]')) assert.ok(f.getAttribute('title') || f.querySelector('button[data-tip]'), `${f.getAttribute('data-model-tools-build')} has a tip`);
      assert.ok(!/model\.edit/.test(x.bar.options.textContent + x.bar.el.textContent), 'every text is there');
      assert.ok(which.options.length > 1 && which.options.length <= 3 && which.options[0].label === `1: ${D.require('ui/i18n').formatNumber(7)} m · ${t('model.edit.pipe.auto.bends', { n: 1 })}`, JSON.stringify(which.options));
      assert.equal(x.cs.ops.length, 0, 'nothing is made before it is accepted');
      const first = JSON.stringify(x.bar.state.chain);
      x.set('which', '1');
      assert.ok(JSON.stringify(x.bar.state.chain) !== first && x.build('which').value === '1', 'the second way drawn instead');
      x.set('which', '0');
      x.build('use').click();
      assert.equal(x.error(), '');
      assert.deepEqual([x.count('create_element'), x.count('create_port'), x.count('connect_ports'), x.count('set_group'), x.bar.state.chain.length], [3, 6, 2, 1, 0], 'the run\'s own steps');
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, 0, 'taken back whole');
      // To the model's port, connected, by Enter; through a wall only when it may.
      things = { tri: boxOf([6, -20, -8], [6.2, 20, 12]), kinds: new Array(12).fill(1) };
      x.click([0, 0], [100, 30]);
      await refused('none');
      x.set('through', 'walls');
      x.click([100, 30]);
      const passed = await shown();
      assert.ok(passed.options[0].label.endsWith(t('model.edit.pipe.auto.passes', { n: 1 })), passed.options[0].label);
      x.bar.tool.key({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
      assert.equal(x.error(), '');
      assert.ok(x.cs.ops.some((o) => o.tool === 'connect_ports' && o.other === '0PortInTheModel00000A1'), 'connected to the port in the file');
      const n = x.cs.ops.length;
      // Klar with the tool's key lets go of ways not accepted.
      things = { tri: [], kinds: [] };
      x.click([0, 100], [40, 130]);
      await shown();
      x.bar.tool.key({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
      assert.deepEqual([x.cs.ops.length, x.bar.state.chain.length], [n, 0], 'Esc makes nothing');
      // A drain that would have to rise, a model without shapes and one with too many.
      x.bar.use(''); x.bar.use('pipe');
      x.set('type', 'SEWAGE'); x.set('z', '0.5');
      x.click([0, 200]); x.set('z', '1'); x.click([40, 230]);
      await refused('up');
      x.set('flow', 'against'); x.click([40, 230]);
      await shown();
      const up = x.bar.state.chain;
      assert.ok(up[0][2] === 0.5 && up[up.length - 1][2] === 1 && up.slice(1).every((p, i) => p[2] >= up[i][2]), 'against the flow it rises all the way: ' + JSON.stringify(up));
      // Far enough from the way's end not to be snapped to it, which would accept the way.
      things = null; x.click([90, 260]); await refused('noshapes');
      things = { many: true }; x.click([40, 230]); await refused('many');
    } finally { x.done(); }
  }, 60000);

  test('ui: Hitta väg goes past a wall of the model itself, and through it when it may (P-429)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc' });
    m.contain(m.storeys[0], [m.add(`IFCWALL('${m.G()}',$,'V1',$,$,#${m.place(3, 0, 0)},#${m.box(0.2, 2, 3)},$,.SOLIDWALL.)`)]);
    const ds = await load(m.file());
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-canvas'), 30000, '3D');
      const command = await waitFor(async () => (await shell.palette.collect()).find((c) => c.id === 'model-tool:pipe'), 15000, 'the command Rör och kanal');
      const storey = await waitFor(() => { const el = /** @type {any} */ (root.querySelector('[data-model-tools-storey]')); return el && el.items().find((i) => i.id === 'Plan 1'); }, 30000, 'Plan 1 in the storey menu');
      storey.onSelect();
      root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const map = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan'));
      const view = await waitFor(() => map._dmStorey, 10000, 'the plan drawn');
      command.run();
      const field = (key) => /** @type {any} */ (root.querySelector(`[data-model-tools-build="pipe.${key}"]`));
      const set = async (key, value) => { const el = await waitFor(() => field(key), 30000, 'the field ' + key); el.value = value; el.dispatchEvent(new Event('change')); };
      await set('way', 'auto');
      const tool = await waitFor(() => view.tool(), 5000, 'the plan gives its clicks to the tool');
      tool.click(...view.pixelOf([0, 0]), {});
      tool.click(...view.pixelOf([6, 0]), {});
      const labels = (more) => waitFor(() => { const el = field('which'); const all = el ? el.options.map((o) => o.label) : []; return all.length && more(all[0]) ? all : null; }, 15000, 'the ways')
        .catch((err) => { const e = root.querySelector('[data-model-tools-error]'); throw new Error(`${err.message}: ${e ? e.textContent : ''} ${field('which') ? JSON.stringify(field('which').options) : ''}`); });
      const pass = D.t('model.edit.pipe.auto.passes', { n: 1 });
      const past = await labels(() => true);
      assert.ok(past.every((l) => !l.includes(pass) && !l.includes(`: ${D.require('ui/i18n').formatNumber(6)} m`)), 'over or round the wall: ' + past.join('; '));
      await set('through', 'walls');
      const straight = await labels((l) => l.includes(pass));
      assert.equal(straight[0], `1: ${D.require('ui/i18n').formatNumber(6)} m · ${D.t('model.edit.pipe.auto.bends', { n: 0 })} · ${pass}`, 'straight through it');
      field('use').click();
      await waitFor(() => root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length >= 1, 8000, 'the run in Ändringar');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); await clean(); }
  }, 120000);

  test('pipe tool with Python: the core makes the runs, their ports meet and the network passes (P-722)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'draw'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools');
    const x = toolOf();
    try {
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'ror.ifc' }).file());
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      x.bar.use('pipe');
      x.set('type', 'SEWAGE'); x.set('name', 'S1'); x.set('fall', '1'); x.set('pipeSize', '0.11'); x.set('pipeWall', '0.003');
      x.click([0, 0], [40, 0]); x.set('z', '0.5'); x.click([40, 30], [70, 60]); x.bar.finish();
      assert.equal(x.error(), '');
      x.set('fall', '0'); x.set('kind', 'duct'); x.set('section', 'square'); x.set('type', 'EXHAUST'); x.set('name', 'FF1'); x.set('z', '2.4');
      x.click([0, 100], [50, 100], [50, 150]); x.bar.finish();
      assert.equal(x.error(), '');
      const cs = Object.assign({}, x.cs);
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id });
      assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes);
      const got = await load(new File([bytes.slice()], 'ror-klar.ifc'));
      const net = D.require('analysis/network-checks'); const r = await net.run(got.id);
      // What the file says too little of to be tried is no fault of the runs.
      const failed = r.checks.filter((c) => c.status !== 'pass' && c.status !== 'unread').map((c) => [c.id, c.status, c.count]);
      assert.deepEqual(failed, [['N02', 'fail', 4]], 'only the runs\' own four ends are open');
      assert.deepEqual(['N11', 'N12'].map((id) => r.checks.find((c) => c.id === id).status), ['pass', 'pass'], 'the connections say their sizes, so they are tried (P-2061)');
      assert.deepEqual(r.unread.filter((u) => /size/.test(u.why)), [], 'every one of them');
      const flow = await D.require('analysis/network-flow').read(got.id);
      assert.deepEqual([flow.arrows.length, flow.arrows.every((a) => !a.found), flow.unplaced, r.connections], [10, true, 0, 8]);
      return `${r.parts} parts, ${r.ports} ports`;
    } finally { x.done(); await clean(); }
  }, 240000);
})();
