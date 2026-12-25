// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sketch of a change set held against what the core makes of it (P-2193, P-2194): where curved walls meet others, and walls of the file that are mirrored, bent,
 * made straight, longer or thicker, with their doors, in plan and in 3D. The core's answers are kept in fixtures/sketch-walls; with ?python=1 they are made anew.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const cases = () => D.require('tests/fixtures/sketch-walls');
  const inside = (/** @type {number[][]} */ r, /** @type {number[]} */ p) => r.reduce((q, a, i) => { const b = r[(i + r.length - 1) % r.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] ? !q : q; }, false);
  const off = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ p) => { const d = [b[0] - a[0], b[1] - a[1]]; const l = d[0] ** 2 + d[1] ** 2; const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0; return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
  const from = (/** @type {number[][]} */ r, /** @type {number[]} */ p) => Math.min(...r.map((a, i) => off(a, r[(i + 1) % r.length], p)));
  /** Where the one covers the plane and the other does not, farther than `by` from the edges of both: an arc's straight pieces are as many as each likes. */
  function differs(/** @type {number[][][]} */ a, /** @type {number[][][]} */ b, by = 0.012) {
    const pts = a.concat(b).flat(); const [x0, y0, x1, y1] = [Math.min, Math.max].flatMap((f) => [0, 1].map((k) => f(...pts.map((p) => p[k])))); const out = /** @type {number[][]} */ ([]);
    for (let x = x0 - 0.0137; x < x1; x += 0.03) for (let y = y0 - 0.0113; y < y1; y += 0.03) {
      const p = [x, y]; if (a.some((r) => inside(r, p)) !== b.some((r) => inside(r, p)) && a.concat(b).every((r) => from(r, p) > by)) out.push(p.map((v) => Math.round(v * 100) / 100));
    }
    return out.slice(0, 5);
  }
  const sketched = (/** @type {any[]} */ steps) => D.require('data/wall-follow').wallsOf(null, steps).map((/** @type {any} */ w) => ({ pts: w.pts, width: w.high - w.low, bow: w.bow }));
  const near = (/** @type {any} */ assert, /** @type {any} */ a, /** @type {any} */ b, /** @type {string} */ why, by = 0.002) => assert.ok(a.length === b.length && a.every((/** @type {number} */ v, /** @type {number} */ i) => Math.abs(v - b[i]) < by), `${why}: ${JSON.stringify(a)} for ${JSON.stringify(b)}`);
  const turn = (/** @type {number} */ a) => [Math.cos(a), Math.sin(a)];
  /** The sketch of steps on a storey's plan against the wall, its opening and its door as the core then has them. */
  function holds(/** @type {any} */ assert, /** @type {string} */ name, /** @type {any} */ plan, /** @type {any[]} */ steps, /** @type {any} */ made, /** @type {any} */ id) {
    const follow = D.require('data/wall-follow'); const now = follow.shaped(plan, follow.wallsOf(plan, steps), steps); const door = now.fills[0]; const [origin, angle, operation] = made.fills[0];
    assert.deepEqual(differs(now.outlines.filter((/** @type {any} */ o) => o.id === id).flatMap((/** @type {any} */ o) => o.rings), made.outlines), [], name + ': the wall in plan');
    assert.deepEqual(differs(now.voids.map((/** @type {any} */ v) => v.ring), made.voids, 0.03), [], name + ': its opening'); near(assert, [...door.origin, ...turn(door.angle)], [...origin, ...turn(angle)], name + ': its door'); assert.equal(door.operation, operation, name);
    const m = follow.movers(plan, steps); const wall = m.get(id); if (!wall) return false;
    const old = plan.outlines.find((/** @type {any} */ o) => o.id === id).rings.flat(); const apart = Math.max(...old.map((/** @type {number[]} */ p) => from(made.outlines[0], wall.at([...p, 0])))); assert.ok(apart < 0.005, `${name}: the wall in 3D is ${apart} m off`);
    // The sides of the opening, where they leave the wall, go to the sides it then has.
    const jambs = [[1, 2], [3, 0]].flatMap(([a, b]) => { const r = plan.voids[0].ring; return [0.1, 0.5, 0.9].map((k) => [0, 1].map((i) => r[a][i] + (r[b][i] - r[a][i]) * k)); }); const to = made.voids[0];
    for (const p of jambs) { const q = wall.at([...p, 1]); assert.equal(q[2], 1); assert.ok(Math.min(off(to[1], to[2], q), off(to[3], to[0], q)) < 0.003, `${name}: the side of the opening at ${JSON.stringify(q)}`); }
    // The turn that the light falls by says the same as the places.
    for (const p of [old[2], old[old.length - 3]]) {
      const [a, b] = [wall.at([...p, 0]), wall.at([p[0] + 1e-4, p[1], 0])]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const t = wall.turnAt ? wall.turnAt(p) : wall.turn; if (l > 0 && !wall.turnAt) near(assert, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], t, name + ': the turn', 0.05); assert.ok(Math.abs(Math.hypot(t[0], t[1]) - 1) < 1e-6);
    }
    const f = plan.fills[0]; const x = m.get(f.id); near(assert, x.at([...f.origin, 0]).slice(0, 2), origin, name + ': the door in 3D'); assert.ok(!x.over, name + ': its type states no hand, so it is not turned over'); const s = [x.turn[0] * Math.cos(f.angle) - x.turn[1] * Math.sin(f.angle), x.turn[1] * Math.cos(f.angle) + x.turn[0] * Math.sin(f.angle)]; near(assert, s, turn(angle), name + ': and its turn');
    return true;
  }

  test('sketch and core: where a curved wall meets another its corner is cut as the core cuts it, in plan and as a solid (P-2193)', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const snap = D.require('viz/plan-snap'); const { bodiesOf } = D.require('viz/draft-bodies'); const frame = { origin: [0, 0, 0], angle: 0 }; const { corners } = cases();
    for (const [name, x] of Object.entries(corners)) {
      const walls = sketched(x.steps); assert.deepEqual(differs(snap.bands(walls), x.made), [], name);
      // The solids stand on the same ground.
      const { body } = bodiesOf(x.steps, { plans: [{ names: ['P'], plan: null, elevation: 0 }], frameFor: () => frame }); const flat = []; for (let i = 0; i < body.length; i += 9) if ([2, 5, 8].every((k) => body[i + k] === 0)) flat.push([[body[i], body[i + 1]], [body[i + 3], body[i + 4]], [body[i + 6], body[i + 7]]]);
      assert.ok(flat.length > (x.steps.some((/** @type {any} */ s) => s.through) ? 10 : 3), name + ': ' + flat.length); assert.deepEqual(differs(flat, x.made), [], name + ' as a solid');
    }
    // Without the cut the corner is open: the comparison sees it.
    const alone = sketched(corners.corner.steps).map((/** @type {any} */ w) => snap.bands([w])[0]); assert.ok(differs(alone, corners.corner.made).length > 0);
    // The end is left square where the walls go on in line, where three meet and where nothing meets.
    const ends = D.require('data/wall-ends').endsOf(sketched(corners.line.steps)); assert.deepEqual([ends[0][0], ends[1]], [[0, 0], [null, null]]);
    // The same in the 2D drawing's items and the edges in 3D.
    const item = D.require('viz/ol-storey').draftOf(corners.corner.steps[0])[0]; assert.deepEqual([item.ends, item.width, Math.round(item.bow.radius * 1e6) / 1e6], [[[5, 0], [0, 5]], 0.2, 5]);
    const { lines } = D.require('viz/model-draft').marksOf(corners.corner.steps, () => frame); assert.ok(lines.length > 10 && lines.flat().some((/** @type {number[]} */ p) => Math.hypot(p[0] - corners.corner.made[0][0][0], p[1] - corners.corner.made[0][0][1]) < 0.4 && p[0] > 5.05));
    return 'ok';
  });

  test('sketch and core: a new straight wall that meets one of the file at an angle is cut there, whichever way that one runs (P-2338)', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const { bands } = D.require('viz/plan-snap'); const { endsOf } = D.require('data/wall-ends'); const { corners } = cases();
    const walls = (/** @type {any} */ x) => x.steps.map((/** @type {any} */ s) => ({ pts: [s.start, s.end], width: s.thickness, low: -s.thickness / 2, high: s.thickness / 2 }));
    // The file's wall stands square as it is drawn, and the two together are what the core makes of them.
    for (const name of ['sharp', 'sharper', 'uneven', 'wide']) for (const first of [0, 1]) for (const back of [false, true]) {
      const x = corners[name]; const list = walls(x); const file = Object.assign({}, list[first], { still: true }, back ? { pts: list[first].pts.slice().reverse() } : {}); const drawn = bands([list[1 - first], file]);
      assert.deepEqual([differs([bands([list[first]])[0], drawn[0]], x.made), drawn[1], drawn[0].length], [[], null, name === 'wide' ? 5 : 6], `${name}, ${first}, ${back}`);
    }
    // Its line at its side, one that ends at its middle, and one so short that the core leaves both as drawn.
    const near2 = (/** @type {any} */ got, /** @type {number[][]} */ want) => got.forEach((/** @type {number[]} */ p, /** @type {number} */ i) => near(assert, p, want[i], JSON.stringify(got)));
    near2(bands([{ pts: [[2, 0], [4, 2]], width: 0.2 }, { pts: [[0, 0], [8, 0]], width: 0.2, low: 0, high: 0.2, still: true }])[0].slice(0, 4), [[2.0586, 0.2], [3.9293, 2.0707], [4.0707, 1.9293], [2.3414, 0.2]]);
    assert.deepEqual([endsOf([{ pts: [[0, 0], [3, 1]], width: 0.2 }, { pts: [[0, 0], [0.2, 0]], width: 0.2, still: true }])[0], endsOf([{ pts: [[0, 0], [3, 0.3]], width: 0.2 }, { pts: [[0, 0], [-4, 0]], width: 0.2, still: true }])[0]], [[null, null], [null, null]], 'too short, and all but in line');
    return 'ok';
  });

  test('sketch and core: beside a wall of the file a drafted or changed one is cut so that the two fill the corner as the core fills it (P-2193)', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const { bodiesOf, standing } = D.require('viz/draft-bodies'); const follow = D.require('data/wall-follow'); const frame = { origin: [0, 0, 0], angle: 0 };
    for (const [name, x] of Object.entries(cases().beside)) {
      const walls = follow.wallsOf(x.plan, x.steps); const now = follow.shaped(x.plan, walls, x.steps); const anew = new Set(now.outlines.map((/** @type {any} */ o) => o.id));
      const file = x.plan.outlines.filter((/** @type {any} */ o) => !anew.has(o.id)).concat(now.outlines).flatMap((/** @type {any} */ o) => o.rings); const own = walls.filter((/** @type {any} */ w) => w.ref).map((/** @type {any} */ w) => ({ pts: w.pts, width: w.high - w.low, bow: w.bow }));
      const drawn = D.require('viz/plan-snap').bands(own.concat(standing(walls))); assert.deepEqual([drawn.length, drawn.slice(own.length).every((/** @type {any} */ r) => r === null)], [walls.length, true], name + ': the file\'s own are not drawn over');
      assert.deepEqual(differs(file.concat(drawn.slice(0, own.length)), x.made), [], name);
      // In 3D every corner of the file's walls goes to where the core has it, and what is drafted or bent has a body of its own.
      const to = follow.movers(x.plan, x.steps, () => true); const { body, still } = bodiesOf(x.steps, { plans: [{ names: ['P'], plan: x.plan, elevation: 0 }], frameFor: () => frame }); const level = (/** @type {number} */ z) => { const out = []; for (let i = 0; i < body.length; i += 9) if ([2, 5, 8].every((k) => Math.abs(body[i + k] - z) < 1e-6)) out.push([[body[i], body[i + 1]], [body[i + 3], body[i + 4]], [body[i + 6], body[i + 7]]]); return out; }; const flat = level(2.7);
      const rings = x.plan.outlines.map((/** @type {any} */ o) => o.rings[0].map((/** @type {number[]} */ p) => (to.has(o.id) ? to.get(o.id).at([...p, 0]).slice(0, 2) : p))); const bent = name.startsWith('bent');
      // Two walls of the file have no corner between their sides for the cut of a sharp corner, so the thin wedge there comes with the preview.
      const wedge = name === 'madeSharp' ? [[x.made[0][0], x.made[0][1], x.made[0][4], x.made[1][4]]] : [];
      assert.deepEqual(differs(rings.concat(flat, wedge), x.made), [], name + ' in 3D'); assert.equal(body.length > 0, !!own.length || bent, name);
      if (own.length) assert.equal(still.flatMap((/** @type {any} */ l) => l.walls).length, 1);
      if (bent) assert.ok(new Set(rings[0].map((/** @type {number[]} */ p) => p.join())).size === 1, 'the straight form is put away');
      // Its door stands in it, square to it, with the opening free.
      const door = now.fills[0]; if (bent && door) { const at = to.get(door.id).at([...x.plan.fills[0].origin, 0]).slice(0, 2); near(assert, at, door.origin, name + ': its door'); const mid = [0, 1].map((k) => door.origin[k] + turn(door.angle)[k] * 0.5); assert.deepEqual([0, 2.7].map((z) => level(z).some((r) => inside(r, mid))), [false, true]); }
    }
    return 'ok';
  });

  test('sketch and core: a wall of the file mirrored, bent, made straight, longer or thicker lies with its opening and its door as the core lays them, in plan and in 3D (P-2193, P-2194)', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const { from: start, reforms } = cases(); const still = [];
    for (const [name, x] of Object.entries(reforms)) { const { plan } = start[x.from]; const id = plan.axes[0].id; if (!holds(assert, name, plan, x.steps.map((/** @type {any} */ s) => Object.assign({}, s, s.ids ? { ids: [id] } : { id })), x.made, id)) still.push(name); }
    // A straight wall has no corners between its ends that could bend: it stays until the preview.
    assert.deepEqual(still, ['bend']); return 'ok';
  });

  test('sketch and core: the drawing in 3D turns the light with what bends', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const { from: start } = cases(); const { plan } = start.curved; const id = plan.axes[0].id; const { movers } = D.require('data/wall-follow');
    const x = movers(plan, [{ tool: 'edit_element', id, straight: true, start: [0, 0], end: [8, 0] }]).get(id);
    // The way out from the arc's centre is the way to the right of the straight wall, at both ends of it.
    for (const a of [0.1, 0.8, 1.4]) { const [c, s] = x.turnAt([5 * Math.cos(a), 5 * Math.sin(a)]); near(assert, [c * Math.cos(a) - s * Math.sin(a), s * Math.cos(a) + c * Math.sin(a)], [0, -1], 'outwards'); }
    // Up is y in the drawing and north -z: the corners at both ends of an arc, with its light straight out, lie side by side with one light.
    const at = [0.1, 1.4].map((v) => [5.1 * Math.cos(v), 1, -5.1 * Math.sin(v)]); const attrs = /** @type {any} */ ({ position: {}, normal: {} }); const batch = { positions: new Float32Array([...at[0], ...at[1], ...at[0]]), normals: new Float32Array([0.1, 1.4, 0.1].flatMap((v) => [Math.cos(v), 0, -Math.sin(v)])), index: new Uint32Array([0, 1, 2]) };
    class Vector { sub() { return this; } clone() { return this; } } const drawn = { batches: [batch], byElement: new Map([[id, [0, 0, 3]]]), stats: new Map([[id, { min: [0, 0, 0], max: [1, 1, 1] }]]) };
    const hd = D.require('viz/model-explode').create({ THREE: { Vector3: Vector, Sphere: class {} }, meshes: drawn, parts: [{ geometry: { getAttribute: (/** @type {string} */ n) => attrs[n] } }], cull: null, focusOf: (/** @type {any} */ _s, /** @type {any} */ box) => box, moved() {} }); const toView = (/** @type {number[]} */ q) => [q[0], q[2], -q[1]];
    assert.equal(hd.place(new Map([[id, { at: (/** @type {number[]} */ p) => toView(x.at([p[0], -p[2], p[1]])), turn: x.turn, turnAt: (/** @type {number[]} */ p) => x.turnAt([p[0], -p[2]]) }]])), 1);
    for (const i of [0, 3]) { near(assert, Array.from(attrs.normal.array.slice(i, i + 3)), [0, 0, 1], 'the light'); assert.ok(Math.abs(attrs.position.array[i + 2] - 0.1) < 1e-4 && Math.abs(attrs.position.array[i + 1] - 1) < 1e-6); } hd.dispose();
    return 'ok';
  });

  test('sketch and core: in the 3D view the end of the file\'s own wall follows the wall drawn against it at a sharp angle, and goes back when that is taken away (P-2529)', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const { beside } = cases(); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 30000) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await wait(40); } };
    const m = D.require('tests/fixtures/small-ifc').start(); const own = m.add(`IFCWALL('${m.G()}',$,'Filens vägg',$,$,#${m.place(2, 0)},#${m.box(4, 0.2, 2.7, true)},$,$)`); m.contain(m.storeys[0], [own]);
    const ds = await D.require('io/import').run(m.file('spets.ifc'), { format: 'model' }, null, 'Spetsen'); const [root, host, center, right] = [0, 1, 2, 3].map(() => document.createElement('div'));
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;'; center.style.height = '700px'; host.append(center, right); document.body.append(root, host); let view = /** @type {any} */ (null);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); const record = () => shell.store.get().datasets.find((/** @type {any} */ d) => d.id === ds.id); await until(record, 'the dataset'); view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} }); await view.render(record(), { center, right });
      await until(() => view.handle && view.handle.meshes, 'the wall in 3D'); const hd = view.handle; hd.setProjection('orthographic'); hd.standardView('top');
      /** How far the file's wall reaches as it is drawn, in the project's plan. */
      const reach = () => { const x = view.handle.meshes.stats.get(own); return [x.max[0] - x.min[0], x.max[2] - x.min[2]].map((v) => Math.round(v * 1000) / 1000); }; assert.deepEqual(reach(), [4, 0.2], 'square to begin with');
      view.commands().find((/** @type {any} */ c) => c.id === 'model-tool:wall').run(); await until(() => view.state.planRead && hd.tool(), 'the tool with the plan it reads'); const canvas = hd.renderer.domElement;
      const press = (/** @type {number[]} */ q) => hd.tool().click(...hd.screenOf([q[0], q[1], 0]), { target: canvas }); press([4, 0]); press([1, 1.5]);
      // As the core cuts the two (1.128.0): the wall's outer corner comes to 4.182 m. The core has one corner more there, 13 mm farther out between the wall's two
      // sides, which the wall as it is drawn has no corner for: it comes with the preview.
      await until(() => reach()[0] > 4.01, 'the end cut for the new wall'); assert.ok(center.querySelector('canvas[data-model-draft]'), 'the new wall as a sketch'); near(assert, reach(), [4.182, 0.2], 'as the core cuts it');
      const undo = /** @type {any} */ (host.querySelector('[data-model-tools-undo]')); undo.click(); await until(() => !center.querySelector('canvas[data-model-draft]') && reach()[0] < 4.001, 'the end square again'); assert.deepEqual(reach(), [4, 0.2]);
    } finally { if (view) view.destroy(); host.remove(); root.remove(); await D.require('data/datasets').remove(ds.id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('sketch and core with Python: the walls of these tests are made as they were kept', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const { corners, from: start, reforms, beside } = cases(); const made = /** @type {string[]} */ ([]);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'skiss.ifc'), { format: 'model' }, null, 'Skiss')).id; made.push(id); return id; };
    // The walls that the file has already, as steps: from the line of each, as thick as its ring stands on both sides of it.
    const fileOf = (/** @type {any} */ plan) => plan.axes.map((/** @type {any} */ a, /** @type {number} */ i) => {
      const p = a.pts; const [from1, to1] = [p[0], p[p.length - 1]]; const ring = plan.outlines.find((/** @type {any} */ o) => o.id === a.id).rings[0]; const l = Math.hypot(to1[0] - from1[0], to1[1] - from1[1]);
      const apart = ring.map((/** @type {number[]} */ q) => (a.arc ? Math.abs(Math.hypot(q[0] - a.arc.center[0], q[1] - a.arc.center[1]) - a.arc.radius) : Math.abs((to1[0] - from1[0]) * (q[1] - from1[1]) - (to1[1] - from1[1]) * (q[0] - from1[0])) / l)).sort((/** @type {number} */ u, /** @type {number} */ v) => u - v);
      return Object.assign({ tool: 'create_wall', ref: 'file' + i, start: from1, end: to1, thickness: Math.round(apart[Math.floor(apart.length / 2)] * 200) / 100, height: 2.7 }, a.arc ? { through: p[Math.floor(p.length / 2)] } : {});
    });
    // Each case in a place of its own, away from the house.
    const list = Object.entries(corners).concat(Object.entries(reforms), Object.entries(beside).map(([name, x]) => [name, Object.assign({ file: fileOf(x.plan) }, x)])).map(([name, x], i) => ({ name, x, at: [60 + i * 50, 40] })); const moved = (/** @type {any} */ op, /** @type {number[]} */ d) => Object.assign({}, op, ...['start', 'end', 'through'].filter((k) => op[k]).map((k) => ({ [k]: [op[k][0] + d[0], op[k][1] + d[1]] })));
    const mine = (/** @type {any} */ st, /** @type {number[]} */ d) => { const here = (/** @type {number[]} */ p) => p[0] > d[0] - 20 && p[0] < d[0] + 30 && p[1] > 20; const back = (/** @type {number[]} */ p) => [p[0] - d[0], p[1] - d[1]]; return { ids: st.axes.filter((/** @type {any} */ a) => here(a.pts[0])).map((/** @type {any} */ a) => a.id), outlines: st.outlines.filter((/** @type {any} */ o) => /^IfcWall/.test(o.type) && here(o.rings[0][0])).flatMap((/** @type {any} */ o) => o.rings.map((/** @type {number[][]} */ r) => r.map(back))), voids: st.voids.filter((/** @type {any} */ v) => here(v.ring[0])).map((/** @type {any} */ v) => v.ring.map(back)), fills: st.fills.filter((/** @type {any} */ f) => here(f.origin)).map((/** @type {any} */ f) => [back(f.origin), f.angle, f.operation]) }; };
    const storey = async (/** @type {any} */ bytes) => (await D.require('data/ifc-step').plan(bytes)).storeys.find((/** @type {any} */ x) => x.name === 'Plan 1');
    try {
      const first = await load(D.require('tests/fixtures/core182').house); const cs = w.create('sketch-1');
      for (const { x, at } of list) { const refs = new Map(); for (const op of x.file || (x.from ? start[x.from].steps : x.steps)) { const { tool, ref, ...args } = moved(op, at); const r = w.call(cs, tool, Object.assign(args, tool === 'create_wall' ? { storey: 'Plan 1' } : { wall_id: refs.get(args.wall_id) })); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); refs.set(ref, r.ref); } }
      const out = await io.previewChangeset(first, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const was = await storey(out.bytes);
      for (const { name, x, at } of list.filter((y) => !y.x.from && !y.x.file)) assert.deepEqual(differs(mine(was, at).outlines, x.made), [], name);
      const steps = list.filter((y) => y.x.from).flatMap(({ x, at, name }) => { const [id] = mine(was, at).ids; assert.ok(id, name); return x.steps.map((/** @type {any} */ s) => Object.assign(moved(s, at), s.ids ? { ids: [id] } : { id })); });
      // Beside the file's own walls: a step on one of them names it by its place among them, and a wall drawn has a ref of its own.
      for (const { x, at, name } of list.filter((y) => y.x.file)) {
        const { ids } = mine(was, at); assert.equal(ids.length, x.plan.axes.length, name);
        steps.push(...x.steps.map((/** @type {any} */ { ref: _ref, ...s }) => Object.assign(moved(s, at), s.tool === 'create_wall' ? { storey: 'Plan 1' } : { id: ids[x.plan.axes.findIndex((/** @type {any} */ a) => a.id === s.id)] })));
      }
      const next = await io.previewChangeset(await load(out.bytes), steps, { changesetId: 'sketch-2' }); assert.equal(next.report.errors || 0, 0, JSON.stringify(next.report.findings)); const now = await storey(next.bytes);
      for (const { name, x, at } of list.filter((y) => y.x.from)) { const got = mine(now, at); assert.deepEqual(differs(got.outlines, x.made.outlines), [], name); assert.deepEqual(differs(got.voids, x.made.voids), [], name + ': its opening'); near(assert, [...got.fills[0][0], ...turn(got.fills[0][1])], [...x.made.fills[0][0], ...turn(x.made.fills[0][1])], name + ': its door'); }
      for (const { name, x, at } of list.filter((y) => y.x.file)) assert.deepEqual(differs(mine(now, at).outlines, x.made), [], name + ' beside the file\'s');
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
