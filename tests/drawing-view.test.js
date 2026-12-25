// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the sections and elevations at any angle (P-948; data/drawing-view, viz/model-sheets, data/model-drawings, the drawing
 * form): the views' own arithmetic, the building's direction read off its walls, a house 20 degrees askew whose drawings are those of
 * the same house standing straight, the line on the plan, the cameras to IFC and back, PDF and DXF, and a line drawn in the form.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  async function withHouse(options, name, fn) {
    const datasets = D.require('data/datasets'); const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(options), { format: 'model' }, null, name);
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const ds = await datasets.get(house.id);
      return await fn({ house, ds, sheets, got: (...list) => sheets.sheetsOf(ds, { drawings: list }) });
    } finally { await datasets.remove(house.id).catch(() => {}); }
  }

  test('drawing view P-948: a view by its angle, the square ones exact, a section both ways and along a line, and its line on a plan', (assert) => {
    const v = D.require('data/drawing-view');
    assert.deepEqual([20, 100, -10, 45, 46, 359.99999].map((a) => Object.values(v.sideOf(a))), [['-y', 20], ['+x', 10], ['-y', -10], ['-y', 45], ['+x', -44], ['-y', 0]]);
    const square = [0, 90, 180, 270].map(v.viewOf); assert.deepEqual(square.map((x) => [x.side, x.look, x.square]), [['-y', [0, 1], true], ['+x', [-1, 0], true], ['+y', [0, -1], true], ['-x', [1, 0], true]]);
    for (const a of [0, 37, 90, 211.5]) { const view = v.viewOf(a); const p = [3, -4, 2]; const q = view.project(p); assert.ok(view.at3(q, q[2]).every((x, i) => near(x, p[i], 1e-9)), 'there and back at ' + a); }
    const of = (d) => { const g = v.section(d); return [Math.round(g.near * 1000) / 1000, v.compassOf(g.view), v.atOf(d, g.near)]; };
    assert.deepEqual([of({ axis: 'y', at: 3 }), of({ axis: 'y', at: 3, flip: true }), of({ axis: 'x', at: 3 }), of({ axis: 'x', at: 3, flip: true })], [[3, 's', 3], [-3, 'n', 3], [-3, 'e', 3], [3, 'w', 3]], 'what is seen faces us');
    const slant = v.section({ line: [[0, 0], [2, 2]] }); assert.ok(near(slant.view.angle, 45, 1e-9) && near(slant.near, 0, 1e-9) && near(v.bearingOf(slant.view), 315, 1e-9));
    const back = v.section({ line: [[0, 0], [2, 2]], flip: true }); assert.ok(near(back.view.angle, 225, 1e-9));
    const cut = v.lineIn(slant.view, slant.near, [0, 0, 10, 8]); assert.ok(near(cut[0][0], 0, 1e-9) && near(cut[1][0], 8, 1e-9) && near(cut[1][1], 8, 1e-9), JSON.stringify(cut));
    assert.equal(v.lineIn(v.viewOf(0), 9, [0, 0, 10, 8]), null, 'beside the plan');
    assert.ok(near(v.straightened([[0, 0], [10, 0.2]], 0)[1][1], 0.1, 1e-9), 'nearly along the model\'s axis becomes so');
    const own = v.straightened([[0, 0], [5, 1.9]], 20); assert.ok(near((Math.atan2(own[1][1] - own[0][1], own[1][0] - own[0][0]) * 180) / Math.PI, 20, 0.03), JSON.stringify(own));
    assert.deepEqual(v.straightened([[0, 0], [3, 2]], 0), [[0, 0], [3, 2]], 'a slanting one is left');
  });

  test('drawing view P-948: the marks of two elevations on the same side stand beside each other or one outside the other', async (assert) => {
    const marks = await D.ensure(['kontrollera'], () => D.require('viz/sheet-marks')); const views = [4, 5].map((n) => ({ side: '-y', name: 'Fasad mot söder', sheets: [n] })); const o = (w) => ({ ext: [0, 0, w, 8], scale: 100, margin: 2, off: () => 10, taken: () => [] });
    const [a, b] = marks.placesOf(views, o(12)); assert.ok(a.off === b.off && Math.abs(a.along - b.along) > 4, JSON.stringify([a, b]));
    const [c, d] = marks.placesOf(views, o(3)); assert.ok(d.off >= c.off + marks.TALL, JSON.stringify([c, d]));
  });

  test('drawing view P-948: the definition keeps the way, the line and the turn, and drops what does not go together', (assert) => {
    const m = D.require('data/model-drawings'); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0]; const S = { kind: 'section', id: 'A', axis: 'y' };
    assert.deepEqual(read({ ...S, at: 2, flip: true, turn: 'building' }), { ...S, at: 2, flip: true, turn: 'building' });
    const line = read({ ...S, at: 2, turn: 12, line: [[0, 0], [4, 3]] }); assert.ok(line.line && !('at' in line) && !('turn' in line), JSON.stringify(line));
    for (const bad of [[[0, 0], [0, 0]], [[0, 0]], [[0, 'x'], [1, 1]], 'x']) assert.ok(!('line' in read({ ...S, line: bad })), JSON.stringify(bad));
    assert.deepEqual([read({ kind: 'elevation', side: '+x', turn: -12.5 }).turn, 'turn' in read({ kind: 'elevation', side: '+x', turn: 80 }), 'flip' in read({ ...S, flip: 'yes' })], [-12.5, false, false]);
  });

  test('drawing view P-948: a house askew has the sections and elevations of the same house straight, slanting lines on its plan, in PDF, DXF and IFC and back', async (assert) => {
    const S = { kind: 'section', id: 'A', axis: 'y', at: 3.1, turn: 'building' }; const B = { kind: 'section', id: 'B', axis: 'x', at: 5, turn: 'building' };
    const E = ['-y', '+x', '+y', '-x'].map((side) => ({ kind: 'elevation', side, turn: 'building' }));
    const say = (o) => ['width', 'height', 'cut', 'layered', 'levels'].map((k) => (typeof o.facts[k] === 'number' ? Math.round(o.facts[k] * 20) / 20 : null));
    /** The length of what is seen (0.25 mm wide) on the paper. A line that two flush walls share belongs to either, so the lines are compared and not the elements that have them. */
    const seen = (o) => { let n = 0; for (const m of D.require('viz/plan-sheet').build(o).pages[0].matchAll(/<path d="([^"]*)"([^>]*)>/g)) { if (!/stroke-width="0\.25"/.test(m[2])) continue; let at = null; for (const p of m[1].matchAll(/([ML])\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)) { const q = [Number(p[2]), Number(p[3])]; if (p[1] === 'L' && at) n += Math.hypot(q[0] - at[0], q[1] - at[1]); at = q; } } return n; };
    let straight = null; let lines = [];
    await withHouse({}, 'Raka huset', async ({ got }) => { const g = await got(S, B, ...E); assert.equal(g.turn, 0); straight = g.sheets.map(say); lines = g.sheets.map(seen); });
    await withHouse({ turn: 20 }, 'Sneda huset', async ({ house, ds, sheets, got }) => {
      const g = await got(PLAN, S, B, ...E); assert.ok(near(g.turn, 20, 0.02), 'the walls\' own direction: ' + g.turn);
      const [plan, ...rest] = g.sheets; assert.deepEqual(rest.map(say), straight, 'as when it stands straight');
      const own = rest.map(seen); assert.ok(lines.every((n, i) => n > 100 && Math.abs(own[i] - n) < 0.005 * n), 'the same lines: ' + JSON.stringify([lines, own]));
      const along = (await got({ ...E[0], turn: undefined })).sheets[0]; assert.ok(along.facts.width > rest[2].facts.width + 1, 'seen along the model\'s axis it is wider: ' + along.facts.width);
      const planSheet = D.require('viz/plan-sheet'); const svg = planSheet.build(plan).pages[0]; assert.ok(svg.includes('>A<') && svg.includes('>B<'), 'the marks');
      // Backwards and along a line: the same cut, seen the other way.
      const line = [[0, 3], [9, 6.276]]; const [one, other] = (await got({ ...S, turn: undefined, line }, { ...S, turn: undefined, line, flip: true })).sheets;
      assert.ok(one.facts.cut > 2 && one.facts.cut === other.facts.cut && near(one.facts.width, other.facts.width, 0.02), JSON.stringify([say(one), say(other)]));
      const drawn = [one, rest[2]].map((o) => planSheet.build(o)); assert.ok(drawn[0].pages[0].length > 2000); assert.ok(await planSheet.toPdf(drawn[0]), 'as a PDF');
      const dxf = await D.require('viz/model-dxf').fromSheets([plan, one, other, rest[2]], { units: 'm' }); assert.ok(dxf.layers.includes('SECTIONS') || dxf.layers.length > 3, dxf.layers.join());
      // To IFC, and the same cameras read as another program's.
      const views = D.require('data/model-views'); const list = [{ ...S, turn: undefined, line }, { ...S, turn: undefined, line, flip: true }, { ...S, at: 5, flip: true }, E[1]]; const { steps } = await sheets.ifcStepsOf(ds, { drawings: list });
      const made = steps.filter((s) => s.tool === 'create_drawing').map((s) => s.args); assert.equal(made.length, 4);
      const read = made.map((a, i) => { const { location: o, axis, ref_direction: x } = a.camera; const v = a.volume; return { guid: 'g' + i, name: 'R' + i, view: a.target_view, scale: a.target_scale, at: { o, x, y: [0, 0, 1], z: axis.map((n) => -n || 0) }, volume: { width: v.width, height: v.height, near: v.near, far: v.far, middle: [0, 0] } }; });
      const model = { storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 2.8 }], box: { min: [-3.4, -0.8, -0.3], max: [10.2, 11.7, 3] }, classes: ['IFCWALL'] };
      const back = views.fromModel(read, [], model); assert.deepEqual(back.left, []);
      const v = D.require('data/drawing-view'); const want = list.map((d) => (d.kind === 'section' ? v.section(d, g.turn) : { view: v.elevation(d, g.turn), near: 0 })); const have = back.drawings.map((d) => (d.kind === 'section' ? v.section(d) : { view: v.elevation(d), near: 0 }));
      have.forEach((x, i) => assert.ok(near(((x.view.angle - want[i].view.angle + 540) % 360) - 180, 0, 0.1) && near(x.near, want[i].near, 0.03), JSON.stringify([back.drawings[i], x.near, want[i].near])));
      const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = tools.create(house.id); for (const s of steps) { const out = tools.call(cs, s.tool, tools.rebase(s.args, cs.refs)); assert.ok(out.ok, JSON.stringify(out)); }
    });
    return 'ok';
  }, 300000);

  test('drawing view P-1033: what is put on a plan stays at its place when the plan turns, and the definition keeps the turn', (assert) => {
    const v = D.require('data/drawing-view'); const m = D.require('data/model-drawings'); const d = { notes: [{ text: 'x', at: [1, 0], to: [0, 2] }], signs: [{ kind: 'level', points: [[1, 0]] }], crop: [0, 0, 2, 2] };
    const out = v.movedPlan(d, 0, 30); const c = Math.cos(Math.PI / 6); assert.ok(near(out.notes[0].at[0], c, 1e-4) && near(out.notes[0].at[1], -0.5, 1e-4) && near(out.notes[0].to[0], 1, 1e-4), JSON.stringify(out));
    assert.ok(near(out.crop[2] - out.crop[0], 2, 1e-3) && near((out.crop[0] + out.crop[2]) / 2, c + 0.5, 2e-3), 'the part shown keeps its size: ' + out.crop);
    const back = v.movedPlan(Object.assign({}, d, out), 30, 0); assert.ok(near(back.notes[0].at[0], 1, 1e-4) && near(back.signs[0].points[0][1], 0, 1e-4)); assert.deepEqual(v.movedPlan({ crop: [1, null, null, null] }, 0, 9), {}, 'a part with an open side does not turn');
    const read = (turn) => m.normalise({ drawings: [{ ...PLAN, turn }] }, ['Plan 1']).drawings[0].turn; assert.deepEqual([read('building'), read(12), read(90), read(undefined)], ['building', 12, undefined, undefined]);
  });

  test('drawing view P-1033: the plan of a house askew is drawn along the house as the same house standing straight, with its marks, its measures and its camera', async (assert) => {
    const E = ['-y', '+x'].map((side) => ({ kind: 'elevation', side, turn: 'building' })); const S = { kind: 'section', id: 'A', axis: 'y', turn: 'building' }; const Q = { ...PLAN, turn: 'building', measures: 'both', signs: [{ kind: 'level', points: [[3, 3]] }] };
    const say = (o) => ({ scale: o.facts.scale, rooms: o.facts.rooms, walls: o.facts.walls, insides: o.facts.insides, chains: o.facts.chains, fills: o.facts.fills, marks: o.facts.marks, size: [o.facts.width, o.facts.depth].map((n) => Math.round(n * 100)), tags: o.facts.tagsAt.map((x) => [x.label, ...x.at.map((n) => Math.round(n * 20))]), level: o.facts.signs[0].said, camera: o.ifc.camera.ref_direction });
    let straight = null; await withHouse({}, 'Raka planhuset', async ({ got }) => { straight = say((await got(Q, S, ...E)).sheets[0]); });
    await withHouse({ turn: 20 }, 'Sneda planhuset', async ({ got }) => {
      const g = await got(Q, S, ...E, { ...PLAN }); const [plan] = g.sheets; const rest = g.sheets[g.sheets.length - 1]; const own = say(plan); const same = JSON.stringify(own) === JSON.stringify(straight); assert.ok(same, JSON.stringify([own, straight]));
      assert.ok(rest.facts.width > plan.facts.width + 1 && near(plan.site.north - rest.site.north, 20, 0.05), 'the arrow turns with it: ' + plan.site.north); assert.ok(plan.site.declaration.join(' ').includes(t('drawing.decl.turned', { angle: '20' })), plan.site.declaration.join(' '));
      const back = D.require('data/model-views').fromModel([{ guid: 'g', name: 'P', view: 'PLAN_VIEW', scale: 50, at: { o: [2, 5, 1.2], x: [0.93969, 0.34202, 0], y: [-0.34202, 0.93969, 0], z: [0, 0, 1] }, volume: { width: 30, height: 30, near: 0, far: 1.2, middle: [0, 0] } }], [], { storeys: [{ name: 'Plan 1', floor: 0 }], box: { min: [-3, -1, 0], max: [10, 12, 3] }, classes: ['IFCWALL'] }); assert.ok(back.drawings[0].turn && near(back.drawings[0].turn, 20, 0.01) && !back.partly.some((x) => x.lost.includes('turned')), 'and read from another program\'s: ' + JSON.stringify(back));
      assert.equal(plan.ifc.storey, 'Plan 1'); assert.ok(near(plan.ifc.camera.location[0], 5, 0.05) && near(plan.ifc.camera.location[1], 4, 0.05), 'its camera in the storey\'s own coordinates: ' + plan.ifc.camera.location);
    });
    return 'ok';
  }, 240000);

  test('drawing view P-1345: a plan made without a choice lies along the building, a kept one as it was chosen', async (assert) => {
    const m = D.require('data/model-drawings'); assert.deepEqual(m.normalise(null, ['Plan 1', 'Tak']).drawings.map((d) => d.turn), Array(8).fill('building'));
    assert.deepEqual(m.normalise({ block: { property: 'Kvarnen 1:2' } }, ['Plan 1']).drawings[0], { ...PLAN, turn: 'building' }, 'a title block alone chooses no plan');
    assert.deepEqual([undefined, 12, 'building'].map((turn) => m.normalise({ drawings: [{ ...PLAN, turn }] }, ['Plan 1']).drawings[0].turn), [undefined, 12, 'building'], 'a kept drawing\'s choice stays');
    const { asKind } = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-parts'));
    assert.deepEqual([asKind({ kind: 'elevation', side: '-y' }, 'plan', ['Plan 1'], []).turn, asKind({ ...PLAN }, 'ceiling', ['Plan 1'], []).turn, asKind({ ...PLAN, turn: 12 }, 'ceiling', ['Plan 1'], []).turn], ['building', undefined, 12]);
    await withHouse({ turn: 20 }, 'Sneda valfria huset', async ({ ds, sheets, got }) => {
      const own = (await sheets.sheetsOf(ds, undefined, 0)).sheets[0]; const [along, model] = (await got({ ...PLAN, turn: 'building' }, { ...PLAN })).sheets;
      assert.ok(near(own.facts.width, along.facts.width, 1e-6) && model.facts.width > own.facts.width + 1, 'as the plan along the building: ' + [own, along, model].map((o) => o.facts.width));
    });
    return 'ok';
  }, 240000);

  test('drawing view P-948: a section is drawn as a line on the plan, turned the other way, and follows the building when the house stands askew', async (assert) => {
    await withHouse({ turn: 20 }, 'Sneda formulärhuset', async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [PLAN] });
      const state = { index: 0 }; const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', zIndex: '9999' } }); const form = formMod.create(house.id, state, {}); host.append(form.preview, form.side); document.body.append(host);
      const img = /** @type {any} */ (host.querySelector('[data-drawing-preview]')); const about = host.querySelector('[data-drawing-about]'); const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`));
      const settled = (label) => waitFor(() => img.getAttribute('src') && img.complete && img.naturalWidth && about.textContent.includes('1:'), label); const list = async () => (await store.read(house.id)).drawings;
      const click = (fx, fy) => { const r = img.getBoundingClientRect(); img.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height })); };
      try {
        await settled('the plan'); (await waitFor(() => find('line-new'), 'Ny sektion')).click(); assert.equal(about.textContent, t('drawing.form.pick.line1'));
        click(0.2, 0.55); assert.equal(about.textContent, t('drawing.form.pick.line2')); click(0.5, 0.35);
        const made = (await waitFor(async () => { const l = await list(); return l.length === 2 && l; }, 'the section'))[1];
        assert.ok(made.kind === 'section' && made.line && made.line[1][0] > made.line[0][0], JSON.stringify(made)); await settled('the section drawn');
        assert.equal(find('axis').value, 'line'); const flip = find('flip'); flip.checked = true; flip.dispatchEvent(new Event('change')); await waitFor(async () => (await list())[1].flip === true, 'the other way');
        const axis = find('axis'); axis.value = 'x'; axis.dispatchEvent(new Event('change')); const straight = await waitFor(async () => { const d = (await list())[1]; return !d.line && d; }, 'along an axis');
        assert.ok(straight.axis === 'x' && straight.turn === 'building', JSON.stringify(straight)); assert.equal((await waitFor(() => find('along'), 'the building\'s directions offered')).value, 'building');
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);

  test('drawing view P-1463: a section turned to an angle passes its middle and looks the same way round, its name says the angle, and a click finds the wall', async (assert) => {
    const v = D.require('data/drawing-view'); const m = D.require('data/model-drawings'); const { formatNumber } = D.require('ui/i18n');
    for (const d of [{ axis: 'y', at: 3 }, { axis: 'x', at: 3 }, { axis: 'x', at: -2, flip: true }, { axis: 'y', turn: 20, at: 1, flip: true }]) {
      const was = v.section(d); const mid = was.view.at3([4, 0], was.near);
      for (const a of [0, 30, 45, 90, 117.5, 170]) {
        const out = { ...d, ...v.turnedTo(d, 0, a, 4) }; const now = v.section(out); assert.ok(near(v.lineAngle(out), a, 1e-3), JSON.stringify([d, a, out]));
        assert.ok(near(now.view.project(mid)[2], now.near, 0.002), 'through the same point: ' + JSON.stringify([d, a, out])); assert.ok(Math.abs(out.turn || 0) <= 45);
      }
    }
    assert.deepEqual(v.turnedTo({ axis: 'y' }, 20, 90), { axis: 'x', turn: undefined }, 'through the building\'s middle still');
    const { line } = v.turnedTo({ line: [[0, 0], [4, 0]] }, 0, 30); assert.ok(near(line[0][0] + line[1][0], 4) && near(line[0][1] + line[1][1], 0) && near(v.lineAngle({ line }), 30, 0.05) && line[1][0] > line[0][0], JSON.stringify(line));
    const title = (d) => m.titleOf({ kind: 'section', id: 'A', axis: 'y', ...d }); const plain = t('drawing.section', { name: 'A-A' });
    assert.deepEqual([title({}), title({ turn: 'building' }), title({ line: [[0, 0], [0, 5]] })], [plain, plain, plain]); const slant = (a) => t('drawing.section.slant', { name: 'A-A', angle: formatNumber(a) });
    assert.deepEqual([title({ turn: -22.5 }), title({ axis: 'x', turn: 10 }), title({ line: [[0, 0], [1, 1]] }), title({ turn: 30, name: 'Egen' })], [slant(157.5), slant(100), slant(45), 'Egen']);
    const picks = (await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-pick'))); const box = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0]; const list = [{ id: 1, segs: box(0, 0, 9, 6) }, { id: 2, segs: box(0, 0, 9, 0.3) }];
    const at = (p, takes = () => true) => { const e = picks.elementAt(list, p, 0.1, takes); return e && e.id; }; assert.deepEqual([at([4, 0.1]), at([4, 0.35]), at([4, 3]), at([4, 3], (id) => id === 2), at([20, 3])], [2, 2, 1, null, null]); assert.equal(picks.wayOf(list[1].segs), 0);
  });

  test('drawing view P-1463: an angle typed and a wall clicked turn the section in the form', async (assert) => {
    await withHouse({ turn: 20 }, 'Vinkelhuset', async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [{ kind: 'section', id: 'A', axis: 'y', at: 4 }, PLAN] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '130', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const img = /** @type {any} */ (host.querySelector('[data-drawing-preview]')); const about = host.querySelector('[data-drawing-about]'); const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const press = (el) => (el.querySelector('button') || el).click();
      const settled = (label) => waitFor(() => img.getAttribute('src') && img.complete && img.naturalWidth && about.textContent.includes('1:'), label); const read = async () => (await store.read(house.id)).drawings[0];
      const click = (fx, fy) => { const r = img.getBoundingClientRect(); img.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height })); };
      try {
        await settled('the section'); const angle = find('angle'); assert.equal(Number(angle.value), 0); angle.value = '100'; angle.dispatchEvent(new Event('change'));
        const typed = await waitFor(async () => { const d = await read(); return d.turn && d; }, 'the angle kept'); assert.ok(typed.axis === 'x' && typed.turn === 10 && typeof typed.at === 'number', JSON.stringify(typed)); assert.equal(Number(find('angle').value), 100);
        await waitFor(() => host.textContent.includes(t('drawing.section.slant', { name: 'A-A', angle: '100' })), 'the name says it'); await settled('the section turned');
        press(find('wall')); await waitFor(() => about.textContent === t('drawing.form.pick.wall'), 'the plan to click in'); await waitFor(() => img.complete && img.naturalWidth, 'the plan');
        const none = t('drawing.form.pick.wall.none'); click(0.02, 0.02); assert.equal(about.textContent, none, 'no wall there, and it still waits');
        for (let fx = 0.05; fx < 0.9 && about.textContent === none; fx += 0.004) click(fx, 0.45);
        assert.ok(about.textContent !== none, 'a wall found'); const kept = await waitFor(async () => { const d = await read(); return Math.abs(d.turn - 20) < 0.1 && d; }, 'along the wall, 20 degrees askew'); await settled('the section along it');
        assert.ok(Math.abs(kept.turn - 20) < 0.1 && typeof kept.at === 'number', JSON.stringify(kept));
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);

  test('drawing form P-2372: a model of only steps that wait has no broken picture, and it says that they wait', async (assert) => {
    const datasets = D.require('data/datasets'); const { dataset } = await D.require('data/ifc-new').create({ name: 'Bara steg', schema: 'IFC4X3_ADD2', storey: 'Plan 1' });
    const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await D.require('data/model-drawings').write(dataset.id, { drawings: [PLAN] });
    const { drafts, write } = await D.ensure(['bearbeta', 'ai'], () => ({ drafts: D.require('data/model-drafts'), write: D.require('ai/write-tools') }));
    const host = h('div', {}); document.body.append(host); const forms = /** @type {any[]} */ ([]);
    const open = async () => { const form = formMod.create(dataset.id, { index: 0 }, {}); forms.push(form); host.replaceChildren(form.preview, form.side); await waitFor(() => { const said = host.querySelector('[data-drawing-about]').textContent; return said && said !== t('drawing.form.busy'); }, 'an answer'); await new Promise((r) => setTimeout(r, 300)); return /** @type {any} */ (host.querySelector('[data-drawing-waiting]')); };
    try {
      assert.ok((await open()).hidden, 'no steps, nothing waits'); const img = host.querySelector('[data-drawing-preview]'); assert.ok(!img.hasAttribute('src') && getComputedStyle(img).display === 'none', 'no broken picture');
      const cs = write.create(dataset.id); const out = write.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: null, height: null, name: 'Vägg' }); assert.ok(!out.error, String(out.error || ''));
      drafts.keeper(dataset.id).keep(cs, 'change'); await drafts.open(dataset.id);
      const el = await open(); await waitFor(() => !el.hidden, 'the waiting step'); assert.equal(el.textContent, t('drawing.form.waiting', { n: 1 }));
    } finally { forms.forEach((f) => f.dispose()); host.remove(); await datasets.remove(dataset.id).catch(() => {}); }
    return 'ok';
  }, 120000);
})();
