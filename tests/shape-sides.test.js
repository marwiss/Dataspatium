// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a straight side of a volume dragged sideways (P-2447): the sides next to it follow in their own lines, a shape that would
 * cross itself is refused in plain words, the measure can be typed, a finger can do it, and what comes of it is valid IFC.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const sides = D.require('data/shape-sides'); const shapes = D.require('data/shape-edit'); const step = D.require('data/ifc-step');
  const L = [[0, 0], [10, 0], [10, 8], [6, 8], [6, 14], [0, 14]];
  const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);
  async function waitFor(/** @type {() => any} */ fn, /** @type {string} */ label) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 20000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }

  test('shape sides: each straight side with its way out and its measure, and the sides beside it follow (P-2447)', (assert) => {
    const got = sides.sidesOf(L); assert.deepEqual(got.map((s) => [s.i, s.out, s.across]), [[0, [0, -1], 8], [1, [1, 0], 10], [2, [0, 1], 8], [3, [1, 0], 6], [4, [0, 1], 14], [5, [-1, 0], 6]]);
    // Drawn the other way round, the way out is the same.
    assert.deepEqual(sides.sidesOf(L.slice().reverse()).map((s) => s.out.join()).sort(), got.map((s) => s.out.join()).sort());
    assert.deepEqual(sides.moveSide(L, 1, 2), { ring: [[0, 0], [12, 0], [12, 8], [6, 8], [6, 14], [0, 14]], ok: true });
    // Sides that lean follow in their own lines: a trapezium's top gets shorter as it goes up.
    const trap = [[0, 0], [10, 0], [8, 4], [2, 4]]; assert.deepEqual(sides.moveSide(trap, 2, 2), { ring: [[0, 0], [10, 0], [7, 6], [3, 6]], ok: true }); assert.equal(sides.sidesOf(trap)[1].across, null);
    // A corner on a straight line is no end of a side: both parts go together.
    const five = [[0, 0], [5, 0], [10, 0], [10, 6], [0, 6]]; assert.equal(sides.sidesOf(five).length, 4); assert.deepEqual(sides.moveSide(five, 0, 1).ring, [[0, -1], [5, -1], [10, -1], [10, 6], [0, 6]]);
    // Past its neighbour, into the side opposite, past the point where two leaning sides meet: nothing.
    for (const [ring, i, d] of /** @type {Array<[number[][], number, number]>} */ ([[L, 1, -4], [L, 1, -11], [L, 2, 6], [L, 0, -8], [trap, 2, 11], [L, 1, NaN]])) assert.equal(sides.moveSide(ring, i, d).ok, false, `${i} by ${d}`);
    // A side that would run through another part of the outline.
    const u = [[0, 0], [12, 0], [12, 9], [9, 9], [9, 3], [3, 3], [3, 9], [0, 9]]; assert.equal(sides.moveSide(u, 5, 7).ok, false, 'the bay of a U out through its open end stands beside its arms'); assert.equal(sides.moveSide(u, 3, 6).ok, false);
    assert.ok(sides.crosses([[0, 0], [4, 4], [4, 0], [0, 4]]) && !sides.crosses(L));
    assert.deepEqual(sides.sidesOf(Array.from({ length: 41 }, (_x, i) => [Math.cos(i), Math.sin(i)])), []);
    return 'ok';
  });

  test('shape sides: a volume\'s side becomes the core\'s step, and a rectangle stays one with only one side moved (P-2447)', async (assert) => {
    const v = D.require('tests/fixtures/volume-fixture').make(); const read = (/** @type {number} */ id) => step.shape('test:sides', async () => enc(v.text), id);
    const f = await read(v.L); const s = shapes.stateOf(f); const keys = shapes.handles(s).map((h) => h.key);
    assert.deepEqual(keys.filter((k) => k.startsWith('side')), ['side:0', 'side:1', 'side:2', 'side:3', 'side:4', 'side:5']);
    const to = shapes.moved(s, 'side:1', 2); assert.deepEqual(shapes.steps(f, s, to), [{ tool: 'edit_element', args: { id: v.L, outline: [[0, 0], [12, 0], [12, 8], [6, 8], [6, 14], [0, 14]] } }]);
    assert.equal(shapes.moved(s, 'side:1', -5).no, 'cross');
    const b = await read(v.box); const r = shapes.stateOf(b); const right = shapes.handles(r).find((h) => h.key.startsWith('side') && h.axis[0] > 0.9); assert.deepEqual([right.value, right.at], [10, [30, 0, 6]]); assert.ok(!shapes.handles(r).some((h) => h.key.startsWith('size')));
    const wider = shapes.steps(b, r, shapes.moved(r, right.key, 2)); assert.deepEqual(wider, [{ tool: 'transform_elements', args: { ids: [v.box], dx: 1, dy: 0, dz: 0 } }, { tool: 'edit_element', args: { id: v.box, shape: { x: 12 } } }]);
    // The next change starts where this one ended.
    const after = shapes.stateOf(b, wider.map((x) => Object.assign({ tool: x.tool }, x.args))); const at = shapes.handles(after).filter((h) => h.key.startsWith('side')).map((h) => h.at[0]); assert.deepEqual([Math.min(...at), Math.max(...at)], [20, 32]);
    // An outline with holes whose form is not known: its corners and sides stay.
    const holed = JSON.parse(JSON.stringify(f)); holed.items[0].profile.holes = 1; const h = shapes.stateOf(holed); assert.deepEqual([h.lock.corners, shapes.handles(h).map((x) => x.key), shapes.planRing(holed).why], ['voids', ['end', 'start'], 'voids']);
    // A column keeps its size from the middle.
    const m = D.require('tests/shape-fixture'); assert.deepEqual(shapes.handles(shapes.stateOf(await step.shape('test:shape', async () => m.bytes(), m.IDS.column))).map((x) => x.key), ['end', 'start', 'size:x', 'size:y']);
    return 'ok';
  }, 30000);

  test('shape sides: the holes of a profile keep their places while its corners and sides change, and an outline that would not go round them is not made (P-2469)', async (assert) => {
    const square = [[2, 2], [2, 4], [4, 4], [4, 2]]; const at = (/** @type {number} */ x) => square.map((p) => [p[0] + x, p[1]]);
    assert.deepEqual([[square], [square, at(5)], [at(6)], [at(7)], [at(20)], [], null].map((h) => sides.holds(L, h)), [true, true, false, false, false, true, true], 'inside, at the edge, across it, outside');
    assert.equal(sides.holds([[3, 3], [3.5, 3], [3.5, 3.5]], [square]), false, 'an outline within the hole'); assert.equal(sides.holds([[0, 0], [10, 0], [10, 8], [0, 8], [3, 3]], [square]), false, 'a corner in the hole');
    const v = D.require('tests/fixtures/volume-fixture').make(true); const read = (/** @type {number} */ id) => step.shape('test:holed', async () => enc(v.text), id); const f = await read(v.L); const s = shapes.stateOf(f);
    assert.deepEqual([s.lock, s.voids.map((/** @type {any} */ r) => r.length), s.voids[0]], [{}, [4, 48], square]); const keys = shapes.handles(s).map((x) => x.key); assert.ok(['corner:0', 'side:1', 'side:5'].every((k) => keys.includes(k)), keys.join());
    const wide = shapes.steps(f, s, shapes.moved(s, 'side:1', 2)); assert.deepEqual(wide, [{ tool: 'edit_element', args: { id: v.L, outline: [[0, 0], [12, 0], [12, 8], [6, 8], [6, 14], [0, 14]] } }]);
    assert.deepEqual(shapes.stateOf(f, wide.map((x) => Object.assign({ tool: x.tool }, x.args))).voids, s.voids, 'and stay for the next change');
    // The round hole ends at 9 m, the square one begins at 2 m.
    assert.deepEqual([shapes.moved(s, 'side:1', -0.9).no, shapes.moved(s, 'side:1', -1).no, shapes.moved(s, 'side:5', -1.9).no, shapes.moved(s, 'side:5', -2.5).no, shapes.moved(s, 'corner:0', [2.5, 2.5]).no, shapes.moved(s, 'corner:0', [-1, -1]).no], [undefined, 'hole', undefined, 'hole', 'hole', undefined]);
    assert.equal(shapes.linesOf(s).length, 2 + 4 + 6, 'the holes are drawn at both ends');
    const p = shapes.planRing(f); assert.deepEqual([p.why, p.voids && p.voids[0]], ['', square]);
    // A slab: its holes where they lie on the storey, and moved with it.
    const g = await read(v.slab); const b = shapes.stateOf(g); assert.deepEqual([b.kind, b.outline[0], b.voids[0][0], b.holes], ['slab', [0, 20], [2, 22], []]);
    assert.deepEqual(shapes.stateOf(g, [{ tool: 'transform_elements', ids: [v.slab], dx: 1, dy: 0, dz: 0 }]).voids[0][0], [3, 22]); assert.deepEqual([shapes.moved(b, 'corner:0', [3, 23]).no, shapes.moved(b, 'corner:0', [1, 21]).no], ['hole', undefined]);
    const cut = shapes.without(shapes.stateOf(g, [{ tool: 'edit_element', id: v.slab, outline: [[0, 20], [10, 20], [10, 28], [0, 28]] }]), 0); assert.equal(cut.no, 'hole', 'without its corner the side goes over the hole');
    return 'ok';
  }, 30000);

  test('shape sides: Redigera form in plan shows the holes, and takes back an outline that would not go round them (P-2469)', async (assert) => {
    await D.ensure(['ai', 'bearbeta'], () => null); const tools = D.require('ui/bearbeta/model-tools'); const { t } = D.require('ui/i18n'); const v = D.require('tests/fixtures/volume-fixture').make(true); const plan = await step.plan(enc(v.text));
    const storey = plan.storeys.find((/** @type {any} */ st) => (st.outlines || []).some((/** @type {any} */ o) => o.id === v.L)); const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, storey, {}); const steps = /** @type {any[]} */ ([]);
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (/** @type {string} */ name, /** @type {any} */ args) => { steps.push([name, args]); return { ok: true, description: name }; }, ops: () => [], shapeOf: (/** @type {number} */ id) => step.shape('test:holed', async () => enc(v.text), id) }); document.body.appendChild(bar.el);
    const ev = (/** @type {string} */ type, /** @type {number[]} */ at) => view.map.dispatchEvent({ type, pixel: view.pixelOf(at), originalEvent: {} }); const drag = (/** @type {number[]} */ from, /** @type {number[]} */ to) => { ev('pointerdown', from); ev('pointerdrag', to); ev('pointerup', to); };
    const key = (/** @type {string} */ name) => bar.tool.key(/** @type {any} */ ({ key: name, preventDefault() {}, stopImmediatePropagation() {} }));
    try {
      for (const [id, y] of [[v.L, 0], [v.slab, 20]]) {
        const n = steps.length; bar.editShape(id); await waitFor(() => bar.state.shape && bar.state.shape.voids.length === 2, 'the holes'); const sh = bar.state.shape; const was = JSON.stringify(sh.ring);
        drag([0, y], [3, y + 3]); assert.deepEqual([JSON.stringify(sh.ring), bar.state.error, sh.past.length], [was, t('model.shape.refused.hole'), 0], 'a corner into the hole');
        drag([0, y], [-1.5, y - 1.5]); assert.ok(JSON.stringify(sh.ring) !== was && !bar.state.error, 'and one out from it'); key('Escape'); assert.deepEqual([steps.length, steps[n][0], steps[n][1].id, steps[n][1].outline.length], [n + 1, 'edit_element', id, 6]);
      }
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
    return 'ok';
  }, 60000);

  test('shape sides: dragged with a finger, typed, and refused in plain words, in 3D (P-2447)', async (assert) => {
    const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); const v = D.require('tests/fixtures/volume-fixture').make();
    const meta = await D.require('io/import').run(new File([v.text], 'volymer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Volymerna');
    const host = document.createElement('div'); host.className = 'dm-model-host'; host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;'; document.body.appendChild(host);
    /** @type {any} */ let hd = null; /** @type {any} */ let form = null; const changes = /** @type {any[]} */ ([]); const ops = /** @type {any[]} */ ([]); const refused = /** @type {string[]} */ ([]);
    try {
      hd = await D.require('viz/model-draw').render(host, { datasetId: meta.id }, { navigation: true, label: 'test' }); hd.setProjection('orthographic'); hd.standardView('top');
      form = D.require('ui/bearbeta/shape-section').create({ element: () => v.L, view: () => hd, snapping: () => ({ on: false, step: 0.1 }), refused: (/** @type {string} */ why) => refused.push(why),
        add: (/** @type {any[]} */ list) => { changes.push(list); ops.push(...list.map((x) => Object.assign({ tool: x.tool }, x.args))); }, source: () => ({ key: 'test:sides3d', bytes: async () => enc(v.text), ops }) });
      host.appendChild(form.el); form.set(true); await waitFor(() => form.facts() && form.shown().some((/** @type {any} */ x) => x.key === 'side:1'), 'the sides');
      const mark = (/** @type {string} */ key) => /** @type {HTMLElement} */ (host.querySelector(`[data-shape-handle="${key}"]`)); const at = (/** @type {string} */ key) => form.shown().find((/** @type {any} */ x) => x.key === key);
      const finger = (/** @type {any} */ target, /** @type {string} */ type, /** @type {number[]} */ px) => { const r = hd.renderer.domElement.getBoundingClientRect(); target.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: r.left + px[0], clientY: r.top + px[1], bubbles: true, cancelable: true, composed: true })); };
      const drag = (/** @type {string} */ key, /** @type {number[]} */ by) => { const p = at(key); const [a, b] = [[0, 0, 4.5], [by[0], by[1], 4.5]].map((q) => hd.screenOf(q)); const to = [p.x + b[0] - a[0], p.y + b[1] - a[1]]; finger(mark(key), 'pointerdown', [p.x, p.y]); finger(window, 'pointermove', [(p.x + to[0]) / 2, (p.y + to[1]) / 2]); finger(window, 'pointermove', to); finger(window, 'pointerup', to); };
      assert.equal(mark('side:1').getAttribute('aria-label'), `${t('model.shape.measure.across')}, ${t('model.shape.at.side', { n: 2 })}`); assert.equal(getComputedStyle(mark('side:1')).touchAction, 'none');
      // Sideways off its line it goes by its own way only, by the grid's step.
      drag('side:1', [2.03, 1]); assert.deepEqual(changes[0], [{ tool: 'edit_element', args: { id: v.L, outline: [[0, 0], [12, 0], [12, 8], [6, 8], [6, 14], [0, 14]] } }], JSON.stringify(changes[0]));
      drag('side:1', [-7, 0]); assert.deepEqual([changes.length, refused], [1, [t('model.shape.refused.cross')]], 'past its neighbour nothing is made');
      // The measure typed: the whole width.
      const type = (/** @type {string} */ value) => { const p = at('side:1'); finger(mark('side:1'), 'pointerdown', [p.x, p.y]); finger(window, 'pointerup', [p.x, p.y]); const box = /** @type {any} */ (host.querySelector('[data-shape-form]')); const input = box.querySelector('input'); const was = input.value; input.value = value; box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return was; };
      assert.equal(type('9,25'), '12'); assert.deepEqual(changes[1][0].args.outline.slice(1, 3), [[9.25, 0], [9.25, 8]]); type('5'); assert.deepEqual([changes.length, refused.length], [2, 2]);
    } finally { if (form) form.destroy(); if (hd) hd.destroy(); host.remove(); await datasets.remove(meta.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
    return 'ok';
  }, 60000);

  test('shape sides: with Python the volumes get their new sides in the file, which is as valid as before (P-2447)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'model-new', 'bearbeta', 'step', 'import'], () => null); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const datasets = D.require('data/datasets'); const w = D.require('ai/write-tools'); const v = D.require('tests/fixtures/volume-fixture').make();
    const ds = await D.require('io/import').run(new File([v.text], 'volymer.ifc'), { format: 'model' }, null, 'Volymerna i filen'); let version = 0;
    try {
      const read = async (/** @type {number} */ id) => step.shape(`sides:${ds.id}:${version}`, async () => (await D.require('data/model').original(ds.id)).bytes, id); const findings = async () => (await bridge.ifcTool(ds.id, 'validate', {})).rows.map((/** @type {any[]} */ r) => JSON.stringify(r)).sort(); const first = await findings();
      const go = async (/** @type {number} */ id, /** @type {(h: any) => boolean} */ which, /** @type {number} */ d) => { const f = await read(id); const s = shapes.stateOf(f); const h = shapes.handles(s).find((x) => x.key.startsWith('side') && which(x)); const cs = w.create('volymer'); for (const x of shapes.steps(f, s, shapes.moved(s, h.key, d))) { const out = w.call(cs, x.tool, x.args); assert.ok(!out.error, String(out.error)); } await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); version++; assert.deepEqual(await findings(), first, 'as valid as before'); return shapes.stateOf(await read(id)); };
      const wide = await go(v.L, (h) => h.key === 'side:1', 2); assert.deepEqual(wide.ring, [[0, 0], [12, 0], [12, 8], [6, 8], [6, 14], [0, 14]]);
      const box = await go(v.box, (h) => h.axis[0] > 0.9, 2); assert.deepEqual([box.profile.kind, box.sizes, box.frame.o.map((x) => Math.round(x * 1000) / 1000)], ['rectangle', { x: 12, y: 6 }, [26, 0, 0]]);
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    // With holes: they stay, and the core refuses an outline that would not go round them (P-2469).
    const h = D.require('tests/fixtures/volume-fixture').make(true); const two = await D.require('io/import').run(new File([h.text], 'volymer.ifc'), { format: 'model' }, null, 'Volymerna med hål'); let turn = 0;
    try {
      const read = async (/** @type {number} */ id) => step.shape(`holed:${two.id}:${turn}`, async () => (await D.require('data/model').original(two.id)).bytes, id); const findings = async () => (await bridge.ifcTool(two.id, 'validate', {})).rows.map((/** @type {any[]} */ r) => JSON.stringify(r)).sort(); const first = await findings();
      const put = async (/** @type {any[]} */ list) => { const cs = w.create('volymer'); for (const x of list) { const out = w.call(cs, x.tool, x.args); assert.ok(!out.error, String(out.error)); } await D.require('data/recipes').apply(two.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); turn++; };
      for (const [id, handle, to] of /** @type {Array<[number, string, any]>} */ ([[h.L, 'side:1', 2], [h.slab, 'corner:0', [-1, 19]]])) {
        const f = await read(id); const s = shapes.stateOf(f); await put(shapes.steps(f, s, shapes.moved(s, handle, to))); assert.deepEqual(await findings(), first, 'as valid as before');
        const now = shapes.stateOf(await read(id)); assert.deepEqual([now.voids, now.kind === 'slab' ? now.outline[0] : now.ring[1]], [s.voids, now.kind === 'slab' ? [-1, 19] : [12, 0]]);
      }
      await assert.throws(() => put([{ tool: 'edit_element', args: { id: h.L, outline: [[3, 3], [12, 0], [12, 8], [6, 8], [6, 14], [0, 14]] } }]));
    } finally { await datasets.remove(two.id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
