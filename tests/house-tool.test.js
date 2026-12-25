// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Hus ur mått (P-905, data/house-steps and ui/bearbeta/house-tool): the outlines, the storeys, the form's steps through the
 * write tools, what it refuses, and with Python the steps through the core: closed rooms, walls up to the roof, quantities and no two
 * bodies in one place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t, formatNumber } = D.require('ui/i18n');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await ai(); };

  /** The tools over a storey's plane seen from above, a pixel a decimetre. @param {any} [options] */
  function toolsOf(options = {}) {
    const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools'); const cs = writeTools.create('build');
    const seen = { sketch: /** @type {any} */ (null) };
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { seen.sketch = x; }, setTool(tl) { this.tool = tl; } };
    const own = options.storeys || [{ name: 'Plan 1', elevation: 0 }]; delete options.storeys; const types = options.types || []; delete options.types;
    const bar = tools.create({ handle: () => view, storeys: () => tools.withPlanned(own, cs.ops), types: () => cs.ops.filter((o) => o.tool === 'define_type').map((o) => ({ ref: o.ref, kind: o.kind, name: o.name, width: null, predefined: o.predefined_type })).concat(types),
      ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), ...options });
    document.body.appendChild(bar.el);
    const build = (key) => /** @type {any} */ (bar.el.querySelector(`[data-model-tools-build="house.${key}"]`));
    const set = (key, value) => { const el = build(key); if (!el) throw new Error('no field ' + key); if (typeof value === 'boolean') el.checked = value; else el.value = String(value); el.dispatchEvent(new Event('change')); };
    return { cs, bar, seen, build, set, wheel: () => writeTools.toWheel(cs), of: (tool) => cs.ops.filter((o) => o.tool === tool), click: (x, y) => bar.tool.click(x, y, {}), error: () => { const el = bar.el.querySelector('[data-model-tools-error]'); return el ? el.textContent : ''; }, done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('house: the steps laid in an empty model are seen in 3D, with perspective and without (P-905)', async (assert) => {
    await ready(); const draw = await D.ensure(['draw'], () => D.require('viz/model-draw'));
    const host = document.createElement('div'); host.style.cssText = 'position:relative;width:400px;height:300px;'; document.body.appendChild(host); let hd = null;
    try {
      hd = await draw.render(host, { datasetId: 'made-up', meshes: draw.indexed({ batches: [], ranges: [], stats: [], elements: [] }) }, { preserve: true, width: 400, height: 300, pixelRatio: 1 });
      const canvas = hd.renderer.domElement; const paper = document.createElement('canvas'); paper.width = canvas.width; paper.height = canvas.height; const ctx = /** @type {CanvasRenderingContext2D} */ (paper.getContext('2d'));
      /** How many pixels differ from the corner's. */
      const inked = async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        ctx.clearRect(0, 0, paper.width, paper.height); ctx.drawImage(canvas, 0, 0); const px = ctx.getImageData(0, 0, paper.width, paper.height).data; let n = 0;
        for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) + Math.abs(px[i + 3] - px[3]) > 60) n++;
        return n;
      };
      const ring = (z) => [[0, 0, z], [10, 0, z], [10, 8, z], [0, 8, z], [0, 0, z]]; const lines = [ring(0), ring(2.8)];
      const none = await inked(); hd.setDraft({ lines }); hd.fitPoints(lines.flat());
      const some = await inked(); assert.ok(some > none + 200, `the house's lines are drawn: ${none}, then ${some}`);
      hd.setProjection('orthographic'); const flat = await inked(); assert.ok(flat > none + 200, 'and without perspective: ' + flat);
    } finally { if (hd) hd.destroy(); host.remove(); }
    return 'ok';
  }, 60000);

  test('house: an L leaves out the corner chosen, counter-clockwise with its inner corner told, and the walls\' lines lie inside it (P-905)', async (assert) => {
    await ready();
    const house = D.require('data/house-steps'); const o = { shape: 'l', width: 12, depth: 11, wingWidth: 5, wingDepth: 6 };
    const signed = (pts) => pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    for (const [corner, inner] of /** @type {Array<[string, number[]]>} */ ([['ne', [5, 6]], ['nw', [7, 6]], ['sw', [7, 5]], ['se', [5, 5]]])) {
      const got = house.outlineOf(Object.assign({ corner }, o));
      assert.deepEqual(got.pts[got.inner], inner, corner + ': the inner corner');
      assert.equal(signed(got.pts), 12 * 6 + 5 * 5, corner + ': counter-clockwise, its area');
      assert.equal(Math.round(signed(house.inset(got.pts, 0.3)) * 1e6) / 1e6, 11.4 * 5.4 + 4.4 * 5, corner + ': inside the walls');
    }
    assert.deepEqual(house.outlineOf({ shape: 'rect', width: 10, depth: 8 }), { pts: [[0, 0], [10, 0], [10, 8], [0, 8]], inner: -1 });
    return 'ok';
  });

  test('house: its storeys are the model\'s where one stands at the height, else new ones named on from the first; one between is in the way (P-905)', async (assert) => {
    await ready();
    const { storeysOf } = D.require('data/house-steps'); const word = (n) => 'Våning ' + n;
    assert.deepEqual(storeysOf({ name: 'Plan 1', elevation: 0 }, [{ name: 'Plan 2', elevation: 3 }], 3, 3, word).list, [{ name: 'Plan 1', elevation: 0, made: false }, { name: 'Plan 2', elevation: 3, made: false }, { name: 'Plan 3', elevation: 6, made: true }]);
    assert.deepEqual(storeysOf({ name: 'Entréplan', elevation: 1.2 }, [], 2, 2.8, word).list[1], { name: 'Våning 2', elevation: 4, made: true });
    assert.deepEqual(storeysOf({ name: 'Plan 10', elevation: 0 }, [{ name: 'Plan 11', elevation: -3 }], 2, 3, word).list[1].name, 'Plan 12', 'a name taken is not given again');
    assert.deepEqual(storeysOf({ name: 'Plan 1', elevation: 0 }, [{ name: 'Plan 2', elevation: 2.5 }], 2, 3, word).blocked, { name: 'Plan 2', elevation: 2.5 });
    return 'ok';
  });

  test('house: the new storeys of a model without a building go into one named in the person\'s language, and the house is still one to compare (P-2201)', async (assert) => {
    await ready();
    const lay = (/** @type {any} */ options, /** @type {any[]} */ before = []) => { const x = toolsOf(options); try { x.bar.use('house'); for (const [name, args] of before) D.require('ai/write-tools').call(x.cs, name, args); x.set('storeys', 2); x.click(20, 10); return { error: x.error(), ops: JSON.parse(JSON.stringify(x.cs.ops)) }; } finally { x.done(); } };
    const got = lay({ unbuilt: () => true }); const home = got.ops.find((o) => o.tool === 'create_building');
    assert.ok(home && home.name === t('newmodel.building'), got.error || 'the building'); const storeys = got.ops.filter((o) => o.tool === 'create_storeys_and_grid');
    assert.deepEqual(storeys.map((o) => o.building), [home.ref], 'its storeys in it');
    const one = D.require('data/step-variants').sources(got.ops); assert.deepEqual([one.length, one[0].count], [1, got.ops.length], 'one house');
    assert.ok(!lay({ unbuilt: () => false }).ops.some((o) => o.tool === 'create_building'), 'a model with a building is as before');
    assert.equal(lay({ unbuilt: () => true }, [['create_building', { name: 'Hus A' }]]).ops.filter((o) => o.tool === 'create_building').length, 1, 'nor when a step has made one');
    return 'ok';
  });

  test('house: a house laid is one step to compare in other sizes, and the one chosen can be compared again and taken back whole (P-999)', async (assert) => {
    await ready();
    const x = toolsOf(); const variants = D.require('data/step-variants');
    try {
      x.bar.use('house'); x.click(20, 10); const n = x.cs.ops.length; const was = x.cs.ops.slice();
      const list = variants.sources(x.cs.ops); assert.equal(list.length, 1, 'the house, not its walls'); assert.deepEqual([list[0].at, list[0].count, list[0].values.map((v) => v.key).join()], [0, n, 'width,depth,height,pitch,overhang']);
      const cs = { datasetId: 'build', ops: x.cs.ops }; const wide = variants.variant(cs, list[0], 'width', 12); assert.equal(wide.error, undefined);
      const ground = (ops) => ops.find((o) => o.tool === 'create_slab').outline; const wideOf = (ops) => Math.max(...ground(ops).map((p) => p[0])) - Math.min(...ground(ops).map((p) => p[0]));
      assert.deepEqual([wideOf(wide.ops), wideOf(x.cs.ops), wide.ops.length], [12, 10, n]); assert.ok(x.cs.ops.every((o, i) => o === was[i]), 'the steps are as they were');
      assert.deepEqual(wide.ops.map((o) => o.ref || (o.refs || []).join()), was.map((o) => o.ref || (o.refs || []).join()), 'the same refs');
      assert.ok(variants.variant(cs, list[0], 'width', 1).error, 'too narrow is said');
      x.cs.ops = wide.ops; x.bar.swapped(was, wide.ops);
      const next = variants.sources(x.cs.ops); assert.equal(next[0].values[0].value, 12); const deep = variants.variant({ datasetId: 'build', ops: x.cs.ops }, next[0], 'depth', 9);
      assert.equal(wideOf(deep.ops), 12, 'the width chosen before stays');
      // A draft written and opened again: other objects with the same steps, still one house with the sizes it has now (P-1378).
      const back = JSON.parse(JSON.stringify(x.cs.ops)); const again = variants.sources(back); assert.deepEqual([again.length, again[0].count, again[0].values[0].value], [1, n, 12]);
      assert.equal(wideOf(variants.variant({ datasetId: 'build', ops: back }, again[0], 'width', 9).ops), 9); assert.equal(D.require('ai/write-tools').toWheel(x.cs).some((o) => 'app' in o), false, 'none of it goes to the core');
      // The names the app gives are those of the language it was laid in (P-1401).
      const i18n = D.require('ui/i18n'); const spoken = i18n.language(); const y = toolsOf({ storeys: [{ name: 'Entréplan', elevation: 0 }] }); y.bar.use('house'); y.set('storeys', 2); y.click(20, 10); const kept = JSON.parse(JSON.stringify(y.cs.ops)); y.done();
      try { await i18n.loadLanguage('en'); i18n.setLanguage(spoken === 'en' ? 'sv' : 'en', { persist: false }); const other = variants.sources(kept); assert.deepEqual([other.length, other[0].count], [1, kept.length], 'one house in another language too'); } finally { i18n.setLanguage(spoken, { persist: false }); }
      const changed = JSON.parse(JSON.stringify(back)); changed.find((o) => o.tool === 'create_wall').height = 3; assert.ok(!variants.sources(changed).some((v) => v.group), 'a house with a step of its own is no longer made from its sizes');
      x.bar.undo(); assert.equal(x.cs.ops.length, 0, 'Ångra takes the whole house');
    } finally { x.bar.destroy(); x.bar.el.remove(); }
    return 'ok';
  });

  test('house: the form puts a house by a click as one change that Ångra takes back whole, with its sizes drawn at the pointer (P-905)', async (assert) => {
    await ready();
    const x = toolsOf();
    try {
      x.bar.use('house'); x.set('storeys', 2);
      assert.ok(x.build('origin').hasAttribute('data-long'), 'the button in words as long as these has the row to itself (P-2542)');
      x.bar.tool.move(20, 10, {});
      assert.equal(x.seen.sketch.labels[0].text, `10 × 8 m, 80 m²`, 'the sizes at the pointer');
      x.click(20, 10);
      assert.equal(x.error(), '');
      const names = x.cs.ops.map((o) => o.tool); const count = (n) => names.filter((m) => m === n).length;
      assert.deepEqual(['define_type', 'create_storeys_and_grid', 'create_slab', 'create_wall', 'join_walls', 'create_roof', 'extend_walls', 'create_spaces', 'create_footings', 'transform_elements'].map(count), [4, 1, 3, 8, 0, 1, 1, 2, 1, 1]);
      assert.deepEqual(x.of('create_storeys_and_grid')[0].storeys, [{ name: 'Plan 2', elevation: 2.8 }]);
      const walls = x.of('create_wall');
      assert.deepEqual([walls[0].storey, walls[0].start, walls[0].end, walls[0].thickness, walls[0].height, walls[4].storey], ['Plan 1', [2.15, 1.15], [11.85, 1.15], 0.3, 2.8, 'Plan 2']);
      assert.deepEqual(x.of('extend_walls')[0], Object.assign({}, x.of('extend_walls')[0], { ids: walls.slice(4).map((w) => w.ref), to: x.of('create_roof')[0].ref }));
      assert.deepEqual([x.of('transform_elements')[0].ids, x.of('transform_elements')[0].dz], [x.of('create_footings')[0].refs, -0.25], 'the footings under the slab');
      const n = x.cs.ops.length; x.click(20, 10);
      assert.deepEqual([x.cs.ops.length, x.error()], [n, t('house.err.same')], 'a second click at the place makes no second house');
      x.bar.undo();
      assert.equal(x.cs.ops.length, 0, 'one Ångra takes it all');
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('house: a second house on the storey has rooms of its own names, may stand wall to wall, and is not put over another or over a room of the model (P-1246)', async (assert) => {
    await ready();
    const { overlaps } = D.require('data/house-steps'); const sq = [[0, 0], [10, 0], [10, 8], [0, 8]]; const at = (dx, dy) => sq.map((p) => [p[0] + dx, p[1] + dy]);
    assert.deepEqual([at(0, 0), at(5, 3), at(10, 0), at(20, 0), [[-1, 3], [11, 3], [11, 4], [-1, 4]], [[4, 4], [5, 4], [5, 5]], [[-5, -5], [20, -5], [20, 20], [-5, 20]]].map((r) => overlaps(sq, r)), [true, true, false, false, true, true, true], 'the same, a corner in, wall to wall, apart, across, within and round');
    const room = { type: 'IfcSpace', name: t('house.name.room', { n: 1 }), rings: [[[40.3, 0.3], [49.7, 0.3], [49.7, 7.7], [40.3, 7.7]]] };
    const x = toolsOf({ planOf: () => ({ outlines: [room] }), roomNames: () => [room.name], types: [{ ref: '1VaggtypUrModellen0001', kind: 'wall', name: t('house.type.wall', { mm: '300' }), width: null, model: true }] });
    try {
      x.bar.use('house'); x.click(0, 0); x.click(100, 0);
      assert.equal(x.error(), '');
      assert.deepEqual(x.of('create_spaces').map((o) => o.rooms[0].name), [2, 3].map((n) => t('house.name.room', { n })), 'numbered on past the model\'s and the first house\'s');
      assert.deepEqual(x.of('define_type').filter((o) => o.kind === 'wall').map((o) => o.name), [t('house.type.wall', { mm: '300' }) + ' (2)'], 'one new wall type, named past the model\'s of unknown thickness, and taken by both houses');
      const n = x.cs.ops.length;
      for (const [px, py] of [[50, 30], [400, 0]]) { x.click(px, py); assert.deepEqual([x.cs.ops.length, x.error()], [n, t('house.err.over')], 'not over a house, nor over a room'); }
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('house: a click before the model\'s types have been read waits for them, and takes the type with its name (P-1246)', async (assert) => {
    await ready();
    const types = /** @type {any[]} */ ([]); let read = /** @type {any} */ (null); const reading = new Promise((resolve) => { read = resolve; }); let pending = /** @type {any} */ (reading);
    const x = toolsOf({ types, modelRead: () => pending }); const name = t('house.type.wall', { mm: '300' });
    try {
      x.bar.use('house'); x.click(0, 0); x.click(200, 0); assert.deepEqual([x.cs.ops.length, x.error()], [0, '']);
      assert.ok(x.bar.el.textContent.includes(t('model.edit.house.reading')), 'says what it waits for');
      types.push({ ref: '1VaggtypUrModellen0001', kind: 'wall', name, width: 0.3, model: true }); pending = null; read(); await reading; await new Promise((r) => setTimeout(r, 0));
      assert.deepEqual([x.of('define_type').filter((o) => o.kind === 'wall').length, x.of('create_wall')[0].type, x.error()], [0, '1VaggtypUrModellen0001', ''], 'the model\'s own type');
      const south = x.of('create_slab')[0].outline; assert.deepEqual([Math.min(...south.map((/** @type {number[]} */ p) => p[0])), new Set(x.of('create_wall').map((/** @type {any} */ o) => o.type)).size], [20, 1], 'one house, at the last click');
      assert.ok(x.bar.el.textContent.includes(t('model.edit.house.pick')));
      const n = x.cs.ops.length; pending = Promise.resolve(); x.click(500, 0); x.bar.use('wall'); await new Promise((r) => setTimeout(r, 0)); assert.equal(x.cs.ops.length, n, 'nothing is put in once another tool is chosen');
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('house: an L has its inner corner mitred and a gable at each wing\'s end, a type of the model gives its thickness, and what does not go together is said (P-905)', async (assert) => {
    await ready();
    const wall = '1VaggtypUrModellen0001';
    const x = toolsOf({ types: [{ ref: wall, kind: 'wall', name: 'YV1', width: 0.4, model: true }, { ref: '1VaggtypUtanTjocklek01', kind: 'wall', name: 'Okänd', width: null, model: true }, { ref: '1TaktypUrModellen00001', kind: 'slab', predefined: 'ROOF', name: 'YT1', width: 0.35, model: true }] });
    try {
      x.bar.use('house'); x.set('shape', 'l'); x.set('width', 12); x.set('depth', 11);
      assert.deepEqual(x.build('type.wall').options.map((o) => o.value), ['', wall], 'a type of unknown thickness is not offered');
      assert.deepEqual(x.build('type.ground').options.map((o) => o.value), [''], 'a roof type is no slab\'s');
      x.set('type.wall', wall); assert.equal(x.build('thickness.wall'), null);
      x.build('origin').click();
      assert.equal(x.error(), '');
      const walls = x.of('create_wall'); const joint = x.of('join_walls')[0]; const roof = x.of('create_roof')[0];
      assert.deepEqual([walls.length, walls[0].start, walls[0].type, walls[0].thickness], [6, [0.2, 0.2], wall, null]);
      assert.deepEqual([joint.ids, joint.join, joint.ends], [[walls[2].ref, walls[3].ref], 'mitre', ['end', 'start']]);
      assert.deepEqual([walls[2].end, walls[3].start], [[5.8, 4.8], [5.8, 4.8]], 'the walls of the inner corner');
      assert.deepEqual([roof.shape, roof.pitches], ['hip', [30, null, 30, 30, null, 30]]);
      const n = x.cs.ops.length;
      for (const [key, value, back, text] of /** @type {any[]} */ ([['wingWidth', 1.5, 6, t('house.err.narrow', { m: formatNumber(1.8) })], ['wingDepth', 10.5, 5, t('house.err.wing', { m: '1' })], ['height', 1, 2.8, t('house.err.low', { m: formatNumber(1.25) })]])) {
        x.set(key, value); assert.equal(x.build('wrong').textContent, text); x.click(300, 300); assert.deepEqual([x.cs.ops.length, x.error()], [n, text], key); x.set(key, back);
      }
      assert.equal(x.build('wrong'), null);
    } finally { x.done(); }
    const y = toolsOf({ storeys: [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 2.5 }] });
    try { y.bar.use('house'); y.set('storeys', 2); y.click(0, 0); assert.deepEqual([y.cs.ops.length, y.error()], [0, t('house.err.blocked', { name: 'Plan 2', z: formatNumber(2.5) })]); } finally { y.done(); }
    return 'ok';
  }, 60000);

  /**
   * Points in every pair of bodies and up along the walls: the volume two bodies share, and the heights where nothing stands between
   * the footing and the roof's top.
   */
  const CHECK = `
import itertools, json, math
import numpy as np
import ifcopenshell, ifcopenshell.geom
import ifcopenshell.util.element as ue
import dataspatium, ifc_model_ops as core

def bodies(m):
    st = ifcopenshell.geom.settings(); st.set("use-world-coords", True); out = []
    for e in m.by_type("IfcProduct"):
        if e.is_a() in ("IfcOpeningElement", "IfcRoof", "IfcSite", "IfcBuilding", "IfcBuildingStorey") or not e.Representation: continue
        g = ifcopenshell.geom.create_shape(st, e).geometry
        out.append((e, np.array(g.verts).reshape(-1, 3)[np.array(g.faces).reshape(-1, 3)]))
    return out

def inside(tri, P):
    # Two rays, since one through an edge counts it twice.
    return ray(tri, P, [.0137, .0211, 1.]) & ray(tri, P, [-.0171, .0093, -1.])

def ray(tri, P, d):
    d = np.array(d); e1 = tri[:, 1] - tri[:, 0]; e2 = tri[:, 2] - tri[:, 0]; h = np.cross(d, e2); a = (e1 * h).sum(1); ok = abs(a) > 1e-12
    tri, e1, e2, h, a = tri[ok], e1[ok], e2[ok], h[ok], a[ok]; s = P[:, None, :] - tri[:, 0]; u = (s * h).sum(2) / a; q = np.cross(s, e1); v = (q * d).sum(2) / a; t = (q * e2).sum(2) / a
    return ((u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)).sum(1) % 2 == 1

def look(steps):
    m = core.new_model(schema="IFC4X3_ADD2")
    cs = dataspatium._ChangeSet(m); cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}] + steps); B = bodies(m); rng = np.random.default_rng(1); shared = []
    for (a, A), (b, C) in itertools.combinations(B, 2):
        lo = np.maximum(A.min((0, 1)), C.min((0, 1))); hi = np.minimum(A.max((0, 1)), C.max((0, 1)))
        if (hi - lo < .002).any(): continue
        P = lo + rng.random((800, 3)) * (hi - lo)
        if (inside(A, P) & inside(C, P)).any(): shared.append([a.Name, b.Name])
    walls = [s for s in steps if s["tool"] == "create_wall" and s["storey"] == "Plan 1"]; gaps = []
    for w in walls:
        s, e = np.array(w["start"]), np.array(w["end"]); n = np.array([s[1] - e[1], e[0] - s[0]]) / np.linalg.norm(e - s)
        for u in (.01, .23, .5, .77, .99):
            for off in (-.13, .13):
                x = s + (e - s) * u + n * off; z = np.arange(-.64, 12, .0301); P = np.column_stack([np.full(len(z), x[0]), np.full(len(z), x[1]), z]); k = np.zeros(len(z), bool)
                for _, T in B: k |= inside(T, P)
                top = np.where(k)[0].max()
                if (~k[:top]).sum() > 1: gaps.append([round(float(v), 2) for v in (x[0], x[1], z[:top][~k[:top]].min())])
    tops = core.topology(m); tops = tops if isinstance(tops, list) else tops["storeys"]
    qto = lambda e: next(iter(ue.get_psets(e, qtos_only=True).values()), {})
    return {"errors": cs.findings()[1], "shared": shared, "gaps": gaps, "rooms": [len(x["rooms"]) for x in tops], "open": [len(x["dangling"]) for x in tops],
        "floor": [round(qto(x).get("NetFloorArea", 0), 2) for x in m.by_type("IfcSpace")], "bare": [e.is_a() for e in m.by_type("IfcElement") if not e.is_a("IfcOpeningElement") and not e.is_a("IfcRoof") and not qto(e)],
        "outside": [ue.get_pset(w, "Pset_WallCommon", "IsExternal") for w in m.by_type("IfcWall")], "types": sorted(x.Name for x in m.by_type("IfcElementType")), "walls": [x.RepresentationType for w in m.by_type("IfcWall") for x in w.Representation.Representations if x.RepresentationIdentifier == "Body"]}

print(json.dumps([look(s) for s in json.load(open("/tmp/house.json", encoding="utf-8"))]))
`;
  test('house: the core builds the house from its steps, with closed rooms, walls up to the roof, quantities and no two bodies in one place (P-905)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines'], () => true); await ai();
    if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    /** @type {any[]} */ const cases = [[{ storeys: 2 }, 69.56], [{ storeys: 2, shape: 'l', width: 12, depth: 11 }, 11.4 * 4.4 + 5.4 * 6], [{ shape: 'l', width: 12, depth: 11, corner: 'sw', roof: 'hip' }, 11.4 * 4.4 + 5.4 * 6], [{ width: 6, depth: 14, roof: 'shed', pitch: 25, attic: false }, 5.4 * 13.4], [{ houses: 2 }, 69.56], [{ shape: 'l', width: 12, depth: 11, corner: 'nw', roof: 'flat' }, 11.4 * 4.4 + 5.4 * 6]];
    const built = cases.map(([fields]) => { const x = toolsOf(); try { x.bar.use('house'); for (const [k, v] of Object.entries(fields)) if (k !== 'houses') x.set(k, v); x.click(30, 20); if (fields.houses) x.click(230, 20); assert.equal(x.error(), ''); return x.wheel(); } finally { x.done(); } });
    const { bridge } = D.require('data/python-bridge'); await bridge.start();
    for (const t0 = performance.now(); bridge.state === 'busy' && performance.now() - t0 < 60000;) await new Promise((r) => setTimeout(r, 50));
    await bridge.engine.writeFile('/tmp/house.json', new TextEncoder().encode(JSON.stringify(built)).buffer);
    const res = await bridge.run(CHECK); const said = res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('').trim().split('\n');
    let out = null; try { out = JSON.parse(said[said.length - 1]); } catch (_e) { throw new Error('nothing printed: ' + JSON.stringify(res.entries.map((e) => (e.text || '').slice(-600)))); }
    out.forEach((/** @type {any} */ got, /** @type {number} */ i) => {
      const [fields, floor] = cases[i]; const n = fields.storeys || 1; const what = JSON.stringify(fields); const sides = (fields.shape === 'l' ? 6 : 4) * (fields.houses || 1);
      assert.deepEqual([got.errors, got.shared, got.gaps], [0, [], []], what + ': no faults, no two bodies in one place, no gap from the footing to the roof');
      assert.deepEqual([got.rooms, got.open, got.bare], [Array(n).fill(fields.houses || 1), Array(n).fill(0), []], what + ': one closed room a storey and quantities on every part');
      assert.deepEqual(got.floor, Array(n * (fields.houses || 1)).fill(Math.round(floor * 100) / 100), what + ': the floor area inside the walls');
      assert.deepEqual(got.outside, Array(n * sides).fill(true), what + ': outer walls');
      if (fields.roof !== 'flat') assert.equal(got.walls.filter((/** @type {string} */ r) => r === 'Clipping').length, sides, what + ': the top storey\'s walls are cut by the roof');
    });
    return `${out.length} houses`;
  }, 900000);
})();
