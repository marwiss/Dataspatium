// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the linked models in a storey's plan (P-11: data/plan-cut and viz/ol-storey setLinked) and of Projektnorr and Kartnorr
 * (P-17: data/georef northOf, viz/ol-storey setNorth): a mesh cut to areas with holes and to lines, a linked model lying in plan
 * where the map puts it in 3D and cut by the height, its elements chosen by a click and snapped to but never given to a tool; the view turned while
 * the plan's coordinates stay; and in Bearbeta the plan following Filer and the choice of north kept with the model, not in its IFC.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const near = (a, b, eps = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < eps);
  /** The fixture house with a map conversion on its model context. @param {string} text @param {{e: number, n: number, rot: number}} g */
  function withMap(text, g) {
    const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(text);
    const r = g.rot * Math.PI / 180;
    return text.replace(/ENDSEC;\nEND-ISO/, [`#900001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);`, `#900002=IFCMAPCONVERSION(#${ctx ? ctx[1] : 1},#900001,${g.e.toFixed(3)},${g.n.toFixed(3)},0.,${Math.cos(r).toFixed(12)},${Math.sin(r).toFixed(12)},0.001);`].join('\n') + '\nENDSEC;\nEND-ISO');
  }
  /** The middle of an area's outer ring. @param {number[][][]} area */
  const middle = (area) => { const p = area[0].slice(0, -1); return [0, 1].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length); };
  /** A plan's element of its own in the page. */
  function box() {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    return el;
  }

  test('linked in plan: pieces of line joined to areas with holes, without the corners between a flat face\'s triangles, and to lines where they do not close (P-11)', async (assert) => {
    await D.ensure(['bearbeta']);
    const { shapesOf } = D.require('data/plan-cut');
    const ring = (x0, y0, x1, y1, extra = []) => { const p = [[x0, y0], ...extra, [x1, y0], [x1, y1], [x0, y1]]; return p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [a[0], a[1], b[0], b[1]]; }); };
    const tube = await shapesOf(ring(0, 0, 4, 3, [[1, 0], [2.5, 0]]).concat(ring(1, 1, 2, 2)));
    assert.equal(tube.areas.length, 1, 'one area');
    assert.deepEqual([tube.areas[0].length, tube.areas[0][0].length, tube.areas[0][1].length], [2, 5, 5], 'its hole, and four corners each, closed');
    assert.equal(tube.lines.length, 0);
    const apart = await shapesOf(ring(0, 0, 1, 1).concat(ring(3, 0, 4, 1)));
    assert.deepEqual(apart.areas.map((a) => a.length), [1, 1], 'two parts apart: two areas, no hole');
    const layers = await shapesOf(ring(0, 0, 4, 0.1).concat(ring(0, 0.1, 4, 0.3)));
    assert.deepEqual(layers.areas.map((a) => a.length), [1, 1], 'two layers side by side: neither is the other\'s hole');
    const twice = await shapesOf(ring(0, 0, 2, 1).concat(ring(0, 0, 2, 1)));
    assert.equal(twice.areas.length, 1, 'a face drawn on both sides counts once');
    const open = await shapesOf([0, 0, 1, 0, 1, 0, 2, 0, 2, 0, 2, 3]);
    assert.deepEqual([open.areas.length, open.lines.length, open.lines[0].length], [0, 1, 3], 'an open line with its one corner');
  });

  test('linked in plan: a linked model cut by the height, turned and moved as in 3D, and in turns that leave the page to itself (P-11)', async (assert) => {
    const draw = await D.ensure(['bearbeta', 'draw'], () => D.require('viz/model-draw'));
    const cutter = D.require('data/plan-cut'); const fed = D.require('data/federation'); const georef = D.require('data/georef');
    const ifc = D.require('tests/fixtures/ifc').ifcText; const enc = new TextEncoder();
    const hostText = withMap(ifc({ walls: 2 }), { e: 1000, n: 2000, rot: 0 }); const linkText = withMap(ifc({ walls: 3 }), { e: 1010, n: 2000, rot: 90 });
    const own = await draw.meshesOf('plan-a', { bytes: enc.encode(hostText) }); const other = await draw.meshesOf('plan-k', { bytes: enc.encode(linkText) });
    const placed = fed.placeLink(georef.placementOf(hostText), georef.placementOf(linkText));
    const merged = await draw.federate(own, [{ slot: 1, meshes: other, geo: placed.matrix }]);
    const ids = Array.from(merged.byElement.keys()).filter((id) => fed.isLinked(id));
    const plane = (frame) => cutter.planeOf((p) => draw.toIfc(merged.coordination, p), frame);
    const at = async (z, angle = 0, h = cutter.CUT) => /** @type {any} */ (await cutter.cut(merged, ids, plane({ origin: [0, 0, z], angle }), h));
    assert.equal(cutter.CUT, await D.ensure(['kontrollera'], () => D.require('data/photo-plans').CUT), 'the height the drawings cut at');
    const first = await at(0);
    assert.equal(first.items.length, 3, 'the three walls of the linked file\'s lower storey: ' + JSON.stringify(first.items.map((x) => x.id)));
    assert.ok(first.items.every((x) => fed.isLinked(x.id) && x.areas.length === 1 && x.areas[0][0].length === 5 && !x.lines.length), 'each one area of four corners, by its federated id');
    // The walls stand at x 0, 5 and 10 in their own file; turned 90° and moved 10 m east they are at (10, 0), (10, 5) and (10, 10).
    const mids = first.items.map((x) => middle(x.areas[0])).sort((a, b) => a[1] - b[1]);
    assert.ok(near(mids.flat(), [10, 0, 10, 5, 10, 10]), 'where the map puts them: ' + JSON.stringify(mids));
    const upper = await at(3);
    assert.ok(upper.items.length === 3 && upper.items.every((x) => !first.items.some((y) => y.id === x.id)), 'the upper storey\'s own walls, by the height');
    assert.equal((await at(1.5)).items.length, 0, 'between the walls (2.7 m) nothing, whatever the storeys are called');
    assert.equal((await at(-0.1, 0, 0)).items.length, 1, 'the slab, cut through');
    const turned = await at(0, Math.PI / 2);
    assert.ok(near(turned.items.map((x) => middle(x.areas[0])).sort((a, b) => a[0] - b[0]).flat(), [0, -10, 5, -10, 10, -10]), 'in a turned storey\'s own plane');
    assert.equal(await cutter.cut(bigWall(400000), [7], [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0]], 0.5, () => true), null, 'stopped when nobody wants it');
    let turns = 0; const timer = setInterval(() => { turns++; }, 0);
    const big = /** @type {any} */ (await cutter.cut(bigWall(400000), [7], [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0]], 0.5));
    clearInterval(timer);
    assert.ok(turns > 1 && big.items.length === 1, 'one element of 400 000 triangles leaves the page its turns: ' + turns);
    // Many elements of a few triangles each, as pipes and fittings are: the turns are counted over all of them.
    const many = bigWall(400000); many.byElement = new Map(); const box1 = many.stats.get(7); many.stats = new Map();
    for (let i = 0; i < 400; i++) { many.byElement.set(i + 1, [0, i * 3000, 3000]); many.stats.set(i + 1, box1); }
    turns = 0; const again = setInterval(() => { turns++; }, 0);
    const small = /** @type {any} */ (await cutter.cut(many, [...many.byElement.keys()], [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0]], 0.5));
    clearInterval(again);
    assert.ok(turns > 1, 'four hundred elements of a thousand triangles too: ' + turns);
    assert.deepEqual([small.items.length, small.truncated], [300, true], 'cut short after 300 000 pieces of line, and says so');
  }, 120000);
  /** One element of n triangles standing on a line, in the 3D view's coordinates (Y up). @param {number} n */
  function bigWall(n) {
    const positions = new Float32Array(n * 9); const index = new Uint32Array(n * 3);
    for (let i = 0; i < n; i++) { positions.set([i * 0.001, 0, 0, (i + 1) * 0.001, 0, 0, i * 0.001, 1, 0], i * 9); index.set([i * 3, i * 3 + 1, i * 3 + 2], i * 3); }
    return { batches: [{ positions, index }], byElement: new Map([[7, [0, 0, n * 3]]]), stats: new Map([[7, { min: [0, 0, 0], max: [n * 0.001 + 1, 1, 0] }]]) };
  }

  test('linked in plan: a click chooses a linked element, the tools snap to its edges but never get it, and it shows and hides (P-11)', async (assert) => {
    await D.ensure(['bearbeta']);
    const el = box(); /** @type {any[]} */ const got = [];
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, axes: [], outlines: [{ id: 5, type: 'IfcSlab', name: 'B', rings: [[[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]]] }] };
    const v = await D.require('viz/ol-storey').create(el, storey, { onSelect: (id) => { got.push(id); } });
    try {
      const square = (x, y) => [[[x, y], [x + 0.4, y], [x + 0.4, y + 0.4], [x, y + 0.4], [x, y]]];
      await v.setLinked(1, [{ id: 100000007, areas: [square(4, 3)], lines: [] }, { id: 100000008, areas: [], lines: [[[1, 1], [2, 1]]] }]);
      const click = (q) => { v.map.dispatchEvent({ type: 'click', pixel: v.pixelOf(q), originalEvent: {} }); return got[got.length - 1]; };
      assert.equal(click([4.2, 3.2]), 100000007, 'the linked column over the slab');
      assert.deepEqual([...v.linkedDrawn()].sort(), [100000007, 100000008]);
      assert.ok(!v.drawn().has(100000007), 'not one of the storey\'s own, so that a tool lets go of it');
      const px = v.pixelOf([4.2, 3.2]);
      assert.equal(v.pickAt(px[0], px[1]), 5, 'a tool gets the model\'s own slab under it');
      assert.equal(click([1.5, 1]), 100000008, 'a line of an open mesh too');
      const corner = v.snapNear([4.05, 3.04, 0], 0.2, null, null);
      assert.ok(corner && corner.kind === 'end' && corner.from === 'underlay' && near(corner.at, [4, 3, 0]), 'snapped to its corner, as to an underlay: ' + JSON.stringify(corner));
      v.showLinked(1, false);
      assert.equal(click([4.2, 3.2]), 5, 'hidden: the slab');
      assert.equal(v.snapNear([4.05, 3.04, 0], 0.2, null, { end: true, cross: false, mid: false, perp: false, on: false, ext: false }), null, 'and nothing to snap to');
      v.showLinked(1, true);
      await v.setLinked(1, []);
      assert.equal(v.linkedDrawn().size, 0, 'taken away');
    } finally { v.destroy(); el.remove(); }
  });

  test('plan in turns: a large storey leaves the page to itself while it is drawn, and one no longer wanted is let go (P-893)', async (assert) => {
    const { create } = D.require('viz/ol-storey'); const el = box(); const other = box();
    const outlines = Array.from({ length: 6000 }, (_, i) => { const x = (i % 100) * 4; const y = Math.floor(i / 100) * 3; return { id: i + 1, type: 'IfcWall', name: 'V', rings: [[[x, y], [x + 3, y], [x + 3, y + 0.2], [x, y + 0.2], [x, y]]] }; });
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, axes: [], outlines };
    await create(other, Object.assign({}, storey, { outlines: outlines.slice(0, 1) })).then((v) => v.destroy());
    let turns = 0; let on = true; const channel = new MessageChannel(); channel.port1.onmessage = () => { if (on) { turns++; channel.port2.postMessage(0); } }; channel.port2.postMessage(0);
    const v = await create(el, storey);
    try {
      on = false;
      assert.ok(turns >= 3, 'the page had its turns: ' + turns);
      const px = v.pixelOf([9.5, 0.1]); assert.deepEqual([v.drawn().size, v.pickAt(px[0], px[1]), el.style.pointerEvents], [6000, 3, ''], 'whole, and it answers');
      let asked = 0;
      assert.equal(await create(other, storey, { stop: () => ++asked > 3 }), null, 'stopped among its elements');
      assert.ok(!/** @type {any} */ (other)._dmStorey && !other.querySelector('.ol-viewport'), 'with nothing left of it');
    } finally { channel.port1.close(); v.destroy(); el.remove(); other.remove(); }
  });

  test('north in plan: the map conversion, TrueNorth alone or neither, and the view turned while drawing and snapping stay in the plan (P-17)', async (assert) => {
    await D.ensure(['bearbeta']);
    const georef = D.require('data/georef'); const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
    const mapped = georef.northOf(withMap(text, { e: 674000, n: 6580000, rot: 30 }));
    assert.ok(mapped.from === 'map' && Math.abs(mapped.rotation - 30) < 1e-6, 'the conversion: ' + JSON.stringify(mapped));
    const alone = "FILE_SCHEMA(('IFC4'));\n#2=IFCDIRECTION((0.5,0.8660254037844386));\n#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,$,#2);";
    const north = georef.northOf(alone);
    assert.ok(north.from === 'true_north' && Math.abs(north.rotation - 30) < 1e-6, 'TrueNorth when that is all: ' + JSON.stringify(north));
    assert.equal(georef.northOf(alone.replace('$,#2);', '$,$);')), null, 'neither');
    const el = box(); let pressed = 0;
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, type: 'IfcWall', name: 'V', pts: [[0, 0], [10, 0]] }] };
    const turn = Math.PI / 6;
    const v = await D.require('viz/ol-storey').create(el, storey, { north: { turn, tip: 'Norr' }, northUp: false, onNorth: () => { pressed++; } });
    try {
      const arrow = /** @type {HTMLElement} */ (el.querySelector('[data-storey-north]'));
      const angle = () => Number((/rotate\((-?[\d.e-]+)rad\)/.exec(arrow.style.transform) || [])[1]);
      const way = (q) => { const a = v.pixelOf([0, 0]); const b = v.pixelOf(q); const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      assert.ok(near(way([1, 0]), [1, 0]) && Math.abs(angle() - turn) < 1e-6, 'project north: the wall level, the arrow turned');
      v.setNorth({ turn, tip: 'Norr' }, true);
      assert.ok(near(way([Math.sin(turn), Math.cos(turn)]), [0, -1]), 'map north straight up: ' + way([Math.sin(turn), Math.cos(turn)]));
      assert.ok(Math.abs(angle()) < 1e-6 && arrow.getAttribute('aria-pressed') === 'true', 'the arrow up');
      assert.equal(el.getAttribute('data-storey-rotation'), '-30');
      const inside = [[0, 0], [10, 0]].map((q) => v.pixelOf(q)); const wide = Math.hypot(inside[1][0] - inside[0][0], inside[1][1] - inside[0][1]);
      assert.ok(inside.every((p) => p[0] >= 0 && p[1] >= 0 && p[0] <= el.clientWidth && p[1] <= el.clientHeight) && wide > Math.min(el.clientWidth, el.clientHeight) / 2, 'the whole wall in view after the turn: ' + JSON.stringify(inside));
      const px = v.pixelOf([5, 0]); const ray = v.rayIfc(px[0], px[1]);
      assert.ok(near(ray.origin.slice(0, 2), [5, 0]), 'a point of the turned view is the plan\'s own');
      assert.equal(v.pickAt(px[0], px[1]), 1, 'the wall under it');
      assert.ok(near(v.snapNear([9.95, 0.05, 0], 0.2, null, null).at, [10, 0, 0]), 'snapped in the plan');
      arrow.click();
      assert.equal(pressed, 1, 'a press on the arrow is the holder\'s');
      v.setNorth({ turn, tip: 'Norr' }, false);
      assert.ok(near(way([1, 0]), [1, 0]), 'project north again');
    } finally { v.destroy(); el.remove(); }
  });

  test('linked and north in Bearbeta: 2D shows the linked model as Filer says, a click chooses its element, and Kartnorr is kept with the model but not in its IFC (P-11, P-17)', async (assert) => {
    const datasets = D.require('data/datasets'); const imports = D.require('io/import'); const ifc = D.require('tests/fixtures/ifc').ifcText;
    const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const add = async (name, content) => { const d = await imports.run(new File([content], name + '.ifc'), { format: 'model' }, null, name); made.push(d.id); return d; };
      const host = await add('Planhus A', withMap(ifc({ walls: 2, name: 'a.ifc' }), { e: 1000, n: 2000, rot: 20 }));
      const link = await add('Planhus K', withMap(ifc({ walls: 3, name: 'k.ifc' }), { e: 1000, n: 2003, rot: 20 }));
      const bare = await add('Planhus utan', ifc({ walls: 2, name: 'u.ifc' }).replace(/(IFCGEOMETRICREPRESENTATIONCONTEXT\([^;]*),#\d+\);/, '$1,$);'));
      const model = await D.ensure(['draw'], () => D.require('data/model'));
      await D.require('data/model-links').write(host.id, [link.id]);
      const before = new TextDecoder().decode((await model.original(host.id)).bytes);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'all in the store');
      const show2d = async (id) => {
        shell.store.set({ selectedId: id });
        shell.activate('bearbeta');
        const canvas = await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas.dm-model-canvas, [data-model-frame] .dm-model-host .dm-model-canvas'), 60000, 'the model drawn');
        assert.ok(canvas);
        const tabs = /** @type {any} */ (root.querySelector('[data-view-tabs]'));
        tabs.dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        return waitFor(() => { const m = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return m && m._dmStorey; }, 30000, 'the plan');
      };
      const view = () => /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map'))._dmStorey;
      await show2d(host.id);
      await waitFor(() => view() && view().linkedDrawn().size === 3, 20000, 'the linked model\'s three walls in the plan');
      const sw = /** @type {any} */ (await waitFor(() => root.querySelector('dm-switch[data-model-file="1"]'), 10000, 'Filer'));
      sw.checked = false; sw.dispatchEvent(new Event('change'));
      await waitFor(() => view().linkedDrawn().size === 0, 5000, 'hidden with its file');
      sw.checked = true; sw.dispatchEvent(new Event('change'));
      await waitFor(() => view().linkedDrawn().size === 3, 5000, 'shown again');
      // 3 m north on the map, both turned 20°: the linked walls lie at (3 sin 20°, 3 cos 20°) from the model's.
      const r = 20 * Math.PI / 180; const third = [10 + 3 * Math.sin(r), 3 * Math.cos(r)];
      const click = () => { const v = view(); v.map.dispatchEvent({ type: 'click', pixel: v.pixelOf(third), originalEvent: {} }); };
      click();
      await waitFor(() => { const right = root.querySelector('.dm-right [data-model-linked-element="1"]'); return right && /Vägg 1\.3/.test(root.querySelector('.dm-right').textContent || ''); }, 10000, 'Vägg 1.3 of the linked file in the inspector');
      // Norr uppåt in Visa: Kartnorr turns the plan, and is kept in the dataset.
      const items = () => /** @type {any} */ (root.querySelector('[data-model-north]')).items().filter((x) => !x.separator);
      assert.deepEqual(items().map((x) => [x.id, x.checked, !!x.disabled]), [['north-project', true, false], ['north-map', false, false]]);
      assert.ok(/IfcMapConversion/.test(items()[1].tip) && /20/.test(items()[1].tip), 'what Kartnorr goes by: ' + items()[1].tip);
      items()[1].onSelect();
      assert.ok(Math.abs(view().map.getView().getRotation() + r) < 1e-6, 'turned 20°');
      assert.ok(items()[1].checked);
      await waitFor(async () => (await datasets.ensureOpen(host.id)).meta.planNorth === 'map', 3000, 'kept with the model');
      assert.equal(new TextDecoder().decode((await model.original(host.id)).bytes), before, 'the IFC file as it was');
      // A model with neither: Kartnorr is off and says why; back at the first, its choice holds.
      await show2d(bare.id);
      await waitFor(() => items()[1].disabled && /TrueNorth/.test(items()[1].tip), 5000, 'Kartnorr off with the reason');
      assert.equal(view().map.getView().getRotation(), 0);
      await show2d(host.id);
      await waitFor(() => view() && Math.abs(view().map.getView().getRotation() + r) < 1e-6, 20000, 'Kartnorr kept');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 180000);
})();
