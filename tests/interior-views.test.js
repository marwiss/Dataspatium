// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a room's walls as interior elevations (P-911; data/interior-views, viz/model-sheets interiorsOf, ui/viz/drawing-rooms):
 * the sides of rooms of several forms, a kitchen whose walls are drawn from inside with its door and its measures, also in a house
 * standing askew, no mark of them on the plan, and the walls chosen in the drawings' form as one sheet.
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
  const ring = (...p) => p.flatMap((a, i) => [...a, ...p[(i + 1) % p.length]]);
  async function withHouse(options, name, fn) {
    const datasets = D.require('data/datasets'); const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(options), { format: 'model' }, null, name);
    try { return await fn({ house, ds: await datasets.get(house.id), sheets: await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')) }); } finally { await datasets.remove(house.id).catch(() => {}); }
  }

  test('interior views P-911: each side of a room is seen from inside, with nothing outside the room between', (assert) => {
    const m = D.require('data/interior-views'); const views = D.require('data/drawing-view');
    const of = (outline, north) => m.of({ outline, z: [1, 3.5] }, north);
    const square = of(ring([0, 0], [4, 0], [4, 3], [0, 3])); assert.deepEqual(square.map((x) => [x.compass, Math.round(x.length * 100) / 100]), [['n', 4], ['e', 3], ['s', 4], ['w', 3]]);
    assert.deepEqual(square[0].drawing, { kind: 'section', line: [[0, 0.02], [4, 0.02]], depth: 3.28, crop: [-0.1, 0.9, 4.1, 3.6], height: [1, 3.5] });
    assert.deepEqual(of(ring([0, 3], [4, 3], [4, 0], [0, 0])), square, 'whichever way the outline runs');
    for (const x of square) { const { view, near: at } = views.section(x.drawing); const [, , deep] = view.project([2, 1.5, 0]); assert.ok(deep > at, 'the room lies ahead: ' + x.compass); }
    const bent = of(ring([0, 0], [6, 0], [6, 2], [3, 2], [3, 5], [0, 5])); assert.deepEqual(bent.map((x) => x.compass).join(''), 'nneesw');
    const south = bent.find((x) => x.compass === 's'); assert.ok(near(south.drawing.line[0][1], 1.98) && near(south.length, 6), 'no further back than the room is free: ' + JSON.stringify(south));
    const pier = of(ring([0, 0], [4, 0], [4, 3], [2.2, 3], [2.2, 2.8], [1.8, 2.8], [1.8, 3], [0, 3])); assert.equal(pier.length, 4, 'a pier belongs to its wall: ' + JSON.stringify(pier.map((x) => x.compass)));
    assert.ok(of(ring([0, 0], [4, 0], [0, 3])).every((x) => x.drawing.depth >= 0.8), 'a sharp corner leaves room to look');
    // Far from the origin and askew the crop still lies on the wall.
    const a = 20 * Math.PI / 180; const far = of(ring(...[[0, 0], [4, 0], [4, 3], [0, 3]].map(([x, y]) => [650000 + x * Math.cos(a) - y * Math.sin(a), 6580000 + x * Math.sin(a) + y * Math.cos(a)])));
    for (const x of far) { const { view } = views.section(x.drawing); const u = x.drawing.line.map((p) => view.project([p[0], p[1], 0])[0]); assert.ok(near(u[0] - x.drawing.crop[0], 0.1, 0.002) && near(x.drawing.crop[2] - u[1], 0.1, 0.002), JSON.stringify([u, x])); }
    assert.deepEqual([of([]), m.of({ outline: ring([0, 0], [1, 0], [1, 1]), z: [0, 0] }, null)], [[], []]);
  });

  test('interior views P-1007: a bent wall in short pieces is seen along its chord, in parts when it turns much', (assert) => {
    const m = D.require('data/interior-views'); const arc = (cx, cy, r, from, to, n) => Array.from({ length: n + 1 }, (_v, i) => { const a = (from + ((to - from) * i) / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    // A room 4 m wide whose north wall is a shallow bow: chord 4 m, 40 degrees in pieces of 0.29 m.
    const r = 2 / Math.sin(20 * Math.PI / 180); const bow = arc(2, 3 - r * Math.cos(20 * Math.PI / 180), r, 70, 110, 14); const got = m.of({ outline: ring([0, 0], [4, 0], ...bow), z: [0, 2.6] }, null);
    assert.deepEqual(got.map((x) => x.compass), ['n', 'e', 's', 'w']); assert.ok(near(got[0].length, 4) && got[0].drawing.depth > 3 + 0.3, 'to the bottom of the bow: ' + JSON.stringify(got[0]));
    // A half round end turns 180 degrees: in parts, each square to its chord, which together go round it.
    const round = m.of({ outline: ring([0, 0], [4, 0], ...arc(2, 3, 2, 0, 180, 24)), z: [0, 2.6] }, null); assert.equal(round.length, 3 + 4, JSON.stringify(round.map((x) => [x.compass, x.length])));
    const parts = round.filter((x) => near(x.length, 2 * 2 * Math.sin(22.5 * Math.PI / 180), 0.05)); assert.equal(parts.length, 4);
    // A corner cut off at an angle is a wall of its own, not a bend.
    assert.equal(m.sidesOf(ring([0, 0], [4, 0], [4, 2.5], [3.5, 3], [0, 3])).length, 5);
    assert.equal(m.of({ outline: ring(...arc(0, 0, 2, 0, 360, 48).slice(0, -1)), z: [0, 2.6] }, null).length, 8, 'a round room');
  });

  test('interior views P-1007: a room has one mark with an arrow to each wall drawn, clear of its name and the lines', async (assert) => {
    await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const marks = D.require('viz/sheet-marks'); const r = D.require('viz/sheet-room'); const { within } = D.require('data/interior-views');
    const outline = ring([0, 0], [4, 0], [4, 3], [0, 3]); const rooms = [{ at: [2, 1.5], name: [8, 4, 8, 4], inside: (p) => within(outline, p[0], p[1]) }, { at: [9, 9], name: [8, 4, 8, 4], inside: () => false }];
    const walls = [{ at: [2, 0.1], look: [0, 1], sheets: [3] }, { at: [0.1, 1], look: [1, 0], sheets: [3] }, { at: [2, 0.1], look: [0, 1], sheets: [4] }]; const o = { scale: 50, k: 1, own: 1, lines: r.linesOf([[0, 1, 4, 1]], 50), taken: [[32, -34, 48, -26]] };
    const got = marks.roomsOf(walls, rooms, o); assert.equal(got.length, 1); assert.deepEqual(got[0].looks, [[0, 1], [1, 0]]); assert.ok(/3, 4/.test(got[0].words), got[0].words);
    const at = [got[0].at[0] * 20, -got[0].at[1] * 20]; assert.ok(!r.crosses(o.lines, at, got[0].size) && Math.abs(at[1] + 30) >= 4 + got[0].size[1] / 2, JSON.stringify(got));
  });

  test('interior views P-911: the definition keeps what a wall is, only for a section along a line', (assert) => {
    const m = D.require('data/model-drawings'); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
    const S = { kind: 'section', id: 'A', axis: 'y', line: [[0, 0], [4, 0]], interior: { name: 'Kök, vägg mot norr', height: [0, 2.6] } };
    assert.deepEqual(read(S), S); assert.ok(m.titleOf(S).includes('Kök, vägg mot norr') && !m.titleOf(S).includes('A-A'));
    for (const bad of [{ name: '', height: [0, 1] }, { name: 'x', height: [1, 0] }, { name: 'x', height: [0] }, 'x']) assert.ok(!('interior' in read({ ...S, interior: bad })), JSON.stringify(bad));
    assert.ok(!('interior' in read({ ...S, line: undefined })) && !('interior' in read({ ...S, kind: 'elevation' })));
  });

  test('interior views P-911: a kitchen\'s walls are drawn from inside with the door, their measures and names, also in a house askew, and have no section line on the plan', async (assert) => {
    const planSheet = D.require('viz/plan-sheet');
    for (const turn of [0, 20]) {
      await withHouse(turn ? { turn } : {}, 'Kökshuset ' + turn, async ({ ds, sheets }) => {
        const rooms = await sheets.interiorsOf(ds); assert.deepEqual(rooms.map((r) => [r.storey, r.walls.length]), [['Plan 1', 4], ['Plan 1', 4]], JSON.stringify(rooms.map((r) => r.name)));
        const kitchen = rooms[0]; assert.ok(/Kök/.test(kitchen.name), kitchen.name); assert.deepEqual(kitchen.walls.map((w) => Math.round(w.length * 100) / 100), [5.65, 7.3, 5.65, 7.3]);
        const south = kitchen.walls.find((w) => w.name === t('drawing.interior.wall.s')); const north = kitchen.walls.find((w) => w.name === t('drawing.interior.wall.n'));
        const got = await sheets.sheetsOf(ds, { drawings: [PLAN, south.drawing, north.drawing] }); const [plan, front, other] = got.sheets;
        assert.ok(plan.facts.marks.rooms.length === 1 && plan.facts.marks.rooms[0].looks.length === 2 && /2, 3/.test(plan.facts.marks.rooms[0].words), 'the kitchen has its mark (P-1007): ' + JSON.stringify(plan.facts.marks.rooms));
        assert.deepEqual(plan.facts.marks.sections, [], 'no section across the plan');
        assert.ok(near(front.facts.width, 5.85, 0.03) && near(front.facts.height, 2.8, 0.03), JSON.stringify(front.facts));
        const include = [{ entity: { name: 'IFCDOOR' } }]; const doors = await sheets.sheetsOf(ds, { drawings: [{ ...south.drawing, include }, { ...north.drawing, include }] });
        assert.deepEqual(doors.sheets.map((x) => x.facts.beyond), [1, 0], 'the door is in the southern wall');
        const svg = planSheet.build(front).pages[0]; const words = svg.replace(/[\u00a0\u202f]/g, ' ');
        assert.ok(/>5 ?650</.test(words) && /> ?2 ?600</.test(words), 'the wall\'s and the room\'s measures'); assert.ok(svg.toUpperCase().includes(t('drawing.interior.kind').toUpperCase()) && svg.includes(t('drawing.interior.wall.s')), 'its title');
        assert.equal(front.facts.ground, null);
      });
    }
    return 'ok';
  }, 240000);

  test('interior views P-911: Rummets väggar in the drawings\' form adds the walls chosen as one sheet', async (assert) => {
    await withHouse({}, 'Rumsbladet', async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [PLAN] });
      const state = { index: 0 }; const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', zIndex: '1' } }); const form = formMod.create(house.id, state, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const about = find('about'); const img = find('preview');
      const settled = (label) => waitFor(() => img.getAttribute('src') && img.complete && img.naturalWidth && about.textContent.includes('1:'), label);
      try {
        await settled('the plan'); (await waitFor(() => find('rooms'), 'Rummets väggar')).click();
        const pick = /** @type {any} */ (await waitFor(() => document.querySelector('dialog [data-drawing-room]'), 'the dialog')); assert.equal(pick.options.length, 2);
        pick.value = '1'; pick.dispatchEvent(new Event('change', { bubbles: true })); const dialog = pick.closest('dialog');
        const boxes = await waitFor(() => { const l = dialog.querySelectorAll('[data-drawing-room-wall]'); return l.length === 4 && l; }, 'its walls'); boxes[1].click();
        dialog.querySelector('dm-button[variant="primary"] button').click();
        const made = (await waitFor(async () => { const l = (await store.read(house.id)).drawings; return l.length === 2 && l; }, 'the sheet'))[1];
        assert.ok(made.interior && made.also.length === 2 && made.also.every((x) => x.interior && x.interior.name.includes('Sovrum')), JSON.stringify(made)); assert.equal(state.index, 1);
        await settled('the sheet drawn'); assert.ok(!find('letter') && !find('axis')); assert.equal((await waitFor(() => find('interior'), 'its name')).value, made.interior.name);
      } finally { form.dispose(); host.remove(); }
    });
    const mod = D.require('ui/viz/drawing-rooms'); assert.deepEqual(mod.sheetsOf(Array.from({ length: 8 }, (_v, i) => ({ i }))).map((d) => 1 + (d.also || []).length), [6, 2], 'more walls than a sheet holds');
    return 'ok';
  }, 240000);
})();
