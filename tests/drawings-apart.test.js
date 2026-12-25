// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg delar on a file with several drawings beside each other (data/drawings-apart): the storey's own plan is found by its name and
 * read alone, the underlay is moved so that it lies where the model has it, and another program's file is told apart by its gaps. Also what
 * the app draws of a plan and reads again: rooms that share their walls, a sliding door, and what a hatching is of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const line = (layer, x1, y1, x2, y2) => [0, 'LINE', 8, layer, 10, x1, 20, y1, 11, x2, 21, y2];
  const rect = (layer, x, y, w, h) => [0, 'LWPOLYLINE', 8, layer, 90, 4, 70, 1, 10, x, 20, y, 10, x + w, 20, y, 10, x + w, 20, y + h, 10, x, 20, y + h];
  const text = (layer, x, y, h, s) => [0, 'TEXT', 8, layer, 10, x, 20, y, 40, h, 1, s];
  const dxf = (ents, comments = []) => [...comments.flatMap((c) => [999, c]), 0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(2), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
  /** A house's walls, `w` metres wide and 6 deep, with its lower left corner at x. */
  const house = (x, w) => [rect('WALL', x, 0, w * 1000, 6000), rect('WALL', x + 200, 200, w * 1000 - 400, 5600)];
  const loaded = () => D.ensure(['bearbeta']);
  async function open(drawing) { await loaded(); return D.require('data/drawing-parts').open(drawing, 0.001); }
  const HERE = { origin: [0, 0], factor: 0.001, angle: 0 };
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
  const press = (el) => (el.querySelector('button') || el).click();

  test('drawings apart: another program\'s plans and section are told apart by their gaps and named by their titles, and the storey\'s own plan is proposed', async (assert) => {
    const s = await open(dxf([house(0, 10), text('TEXT', 0, -1500, 300, 'Plan 1'), text('TEXT', 3000, 3000, 200, 'Kök'), house(20000, 8), text('TEXT', 20000, -1500, 300, 'Plan 10'), house(40000, 10), text('TEXT', 40000, -1500, 300, 'Sektion A-A'), text('TEXT', 51000, 3000, 200, 'Plan 1 +0,00'), line('WALL', 33000, 0, 33500, 0)]));
    const apart = D.require('data/drawings-apart');
    try {
      const d = s.summary.drawings;
      assert.deepEqual(d.map((x) => [x.name, x.kind, x.box.map(Math.round), x.offset]), [['Plan 1', 'plan', [0, 0, 10000, 6000], null], ['Plan 10', 'plan', [20000, 0, 28000, 6000], null], ['Sektion A-A', 'other', [40000, 0, 50000, 6000], null]], 'a stray line is no drawing');
      assert.deepEqual([apart.forStorey(d, 'Plan 1'), apart.forStorey(d, 'plan 10'), apart.forStorey(d, 'Källare'), apart.forStorey(d.slice(0, 2), 'Källare')], [0, 1, 0, -1], 'by its name; the first plan beside a section; else nothing says which');
      const walls = async (area) => (await s.recognise({ place: HERE, layers: { WALL: 'wall' }, area })).walls;
      assert.equal((await walls(null)).length, 12);
      const upper = await walls(apart.areaOf(d[1], 0.001));
      assert.equal(upper.length, 4); assert.ok(upper.every((w) => w.start[0] > 19 && w.end[0] < 29), JSON.stringify(upper.map((w) => [w.start, w.end])));
    } finally { s.close(); }
    const one = await open(dxf([house(0, 10), rect('FRAME', -5000, -5000, 20000, 16000), text('TEXT', 0, -1500, 300, 'Plan 1')]));
    try { assert.equal(one.summary.drawings.length, 0, 'a drawing in its frame is one'); } finally { one.close(); }
  }, 30000);

  test('drawings apart: rooms that share their walls are built as they are drawn, one within another is left out, and a door with a line beside it slides', async (assert) => {
    await D.ensure(['ai']);
    const s = await open(dxf([house(0, 10), rect('ROOMS', 200, 200, 4000, 5600), rect('ROOMS', 4200, 200, 5600, 5600), text('ROOMS', 1000, 3000, 200, 'Kök'), text('ROOMS', 6000, 3000, 200, 'Allrum'),
      // A sliding door 2 m wide in the lower wall: its leaves, and the line outside them; a door that shows nothing in the upper one.
      rect('DOOR', 3000, 80, 1000, 50), rect('DOOR', 4000, 80, 1000, 50), line('DOOR', 3000, -40, 5000, -40), rect('DOOR', 7000, 5850, 900, 50)]));
    try {
      const layers = { WALL: 'wall', ROOMS: 'space', DOOR: 'door' };
      const f = await s.recognise({ place: HERE, layers });
      assert.deepEqual(f.spaces.map((r) => [r.name, r.why, r.off, r.own]), [['Kök', ['shared'], false, true], ['Allrum', ['shared'], false, true]]);
      assert.deepEqual(f.openings.map((x) => [x.width, x.operation, x.why]).sort((a, b) => b[0] - a[0]), [[2, 'DOUBLE_DOOR_SLIDING', ['sliding']], [0.9, null, ['noswing']]]);
      for (const x of f.openings) { const w = f.walls.find((q) => q.id === x.wall.find); const n = -Math.sign(w.end[0] - w.start[0]) * (x.side === 'left' ? -1 : 1); assert.equal(n, x.at[1] < 3 ? -1 : 1, 'outwards whichever way the wall runs: ' + JSON.stringify([w.start, w.end, x.side])); }
      const parts = D.require('data/drawing-parts');
      const got = parts.steps(f, { keep: () => true, storey: 'Plan 1', room: 100, gridName: '', spaceName: 'Rum', typeName: () => 'x', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.25, spaceHeight: null });
      const rooms = got.steps.find((x) => x.tool === 'create_spaces').args.rooms;
      assert.deepEqual(rooms.map((r) => [r.name, r.at, r.outline.length]), [['Kök', null, 4], ['Allrum', null, 4]]); assert.equal(got.leftOut.open, 0);
      const wt = D.require('ai/write-tools'); const cs = wt.create('x');
      for (const x of got.steps) { const r = wt.call(cs, x.tool, x.args); assert.ok(!r.error, `${x.tool}: ${r.error}`); }
    } finally { s.close(); }
    const two = await open(dxf([house(0, 10), rect('ROOMS', 200, 200, 9600, 5600), rect('ROOMS', 5000, 1000, 2000, 2000)]));
    try { const f = await two.recognise({ place: HERE, layers: { WALL: 'wall', ROOMS: 'space' } }); assert.deepEqual(f.spaces.map((r) => [r.own, r.off]), [[false, true], [false, true]], 'one room in another'); } finally { two.close(); }
  }, 30000);

  test('drawings apart: under a sloping roof the walls go on as far as they are seen below the cut, and a low wall is found where the ones beside it are mitred, else none', async (assert) => {
    // The gables are cut from y = 1 to 5; what is left is seen, mitred at three corners: at the fourth the outer face stops with the inner.
    const cut = [rect('W', 0, 1000, 300, 4000), rect('W', 7700, 1000, 300, 4000)];
    const seen = (last) => [line('W-SEEN', 0, 0, 0, 800), line('W-SEEN', 300, 300, 300, 800), line('W-SEEN', 8000, 0, 8000, 800), line('W-SEEN', 7700, 300, 7700, 800),
      line('W-SEEN', 0, 5200, 0, 6000), line('W-SEEN', 300, 5200, 300, 5700), line('W-SEEN', 8000, 5200, 8000, last), line('W-SEEN', 7700, 5200, 7700, 5700)];
    const read = async (last) => { const s = await open(dxf([cut, seen(last), rect('ROOMS', 300, 300, 7400, 5400), text('ROOMS', 3000, 3000, 200, 'Vind')])); try { return await s.recognise({ place: HERE, layers: { W: 'wall', ROOMS: 'space' } }); } finally { s.close(); } };
    const said = (f) => f.walls.map((w) => [[w.start, w.end].map((q) => q.join(' ')).sort().join(' - '), w.t, w.why.join(), !!w.off]).sort();
    const gables = [['0.15 0.15 - 0.15 5.85', 0.3, 'below', false], ['7.85 0.15 - 7.85 5.85', 0.3, 'below', false]]; const low = [['0.15 0.15 - 7.85 0.15', 0.3, 'low', true], ['0.15 5.85 - 7.85 5.85', 0.3, 'low', true]];
    assert.deepEqual(said(await read(6000)), [gables[0], low[0], low[1], gables[1]].sort());
    const three = await read(5700);
    assert.deepEqual(three.walls.filter((w) => w.off).length, 1, 'no low wall where only one end shows its thickness: ' + JSON.stringify(said(three)));
    assert.deepEqual([three.spaces[0].own, three.spaces[0].off], [true, false], 'the room as it is drawn');
  }, 30000);

  test('drawings apart: the app\'s own file says where its drawings lie, and a hatching what it is of; Bygg delar moves the underlay to the upper storey\'s plan and builds that alone', async (assert) => {
    await loaded(); const apart = D.require('data/drawings-apart'); const datasets = D.require('data/datasets');
    const writer = D.require('io/dxf-write').create({ unit: 'mm', comments: ['x - Dataspatium', apart.comment([-2, -2, 12, 8], [0, 0]), apart.comment([28, -2, 40, 8], [30, 0])] });
    const box = (layer, x, y, w, h) => writer.polyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { layer, closed: true });
    writer.layer('WALL', 7); writer.layer('HATCH', 9); writer.layer('TITLES', 7);
    for (const [x, w] of [[0, 10000], [30000, 8000]]) { box('WALL', x, 0, w, 6000); box('WALL', x + 200, 200, w - 400, 5600); }
    writer.text([-2000, -2500], 'Planritning Plan 1', { layer: 'TITLES', height: 500 }); writer.text([28000, -2500], 'Planritning Plan 2', { layer: 'TITLES', height: 500 });
    writer.group(() => writer.line([0, 0], [200, 200]), { layer: 'HATCH', values: [['Hatch', 'Betong å (45°/135°)']] }); writer.group(() => writer.line([0, 0], [100, 200]), { layer: 'HATCH' });
    const drawing = await D.require('io/import').run(new File([writer.finish().bytes], 'tva plan.dxf'), { format: 'model' }, null, 'Två plan');
    const words = (await datasets.allRows(drawing.id)).filter((r) => r[1] === 'INSERT').map((r) => r[6]);
    assert.deepEqual(words, ['Betong å (45°/135°)', null], 'the material and the pattern, never the block\'s own number');
    const holder = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Plan två-hus');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px'; document.body.appendChild(el);
    const holdLine = document.createElement('div'); document.body.appendChild(holdLine);
    const PLANS = { 'Plan 1': { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [{ id: 7, type: 'IfcSlab', rings: [[[0, 0], [10, 0], [10, 6], [0, 6]]] }], axes: [] }, 'Plan 2': { name: 'Plan 2', elevation: 2.8, frame: { origin: [0, 0, 2.8], angle: 0 }, outlines: [], axes: [] } };
    const host = { storeys: () => Object.keys(PLANS), planOf: (k) => PLANS[k], load: async () => {}, types: () => [], ops: () => [], add: () => ({ added: 0, refused: null }) };
    const view = await D.require('viz/ol-storey').create(el, PLANS['Plan 1']);
    const ui = D.require('ui/bearbeta/drawing-parts'); ui.forget(); let ctl = /** @type {any} */ (null);
    try {
      const all = await datasets.list();
      ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} } } }, { view, datasetId: holder.id, storey: 'Plan 1', el: holdLine, datasets: () => all, parts: host });
      await ctl.ready;
      if (!ctl.state.open) press(holdLine.querySelector('[data-plan-underlays-toggle]'));
      const item = await ctl.add({ id: drawing.id, kind: 'dxf' }); item.origin = [0, 0];
      const dialog = () => /** @type {any} */ (document.querySelector('[data-plan-parts-dialog]')); const which = () => dialog().querySelector('[data-plan-parts-drawing]');
      const run = async () => { press(Array.from(dialog().closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop()); return waitFor(() => ctl.state.parts && ctl.state.parts.panel.state.step === 'finds' && ctl.state.parts.panel, 15000, 'the finds'); };
      press(holdLine.querySelector('[data-plan-underlay-parts]'));
      await waitFor(dialog, 15000, 'the dialog');
      assert.equal(which().value, '0', 'the storey\'s own plan');
      const storey = dialog().querySelector('[data-plan-parts-storey]'); storey.value = 'Plan 2'; storey.dispatchEvent(new Event('change'));
      assert.equal(which().value, '1', 'another storey, another plan');
      const panel = await run();
      const walls = panel.state.finds.walls;
      assert.equal(walls.length, 4); assert.ok(walls.every((w) => [w.start, w.end].every((p) => p[0] > 0 && p[0] < 8)), JSON.stringify(walls.map((w) => [w.start, w.end])));
      assert.ok(Math.hypot(item.origin[0] + 30, item.origin[1]) < 1e-6 && item.drawing === 1, 'the underlay lies with it: ' + JSON.stringify([item.origin, item.drawing]));
      const again = panel.choose(); await waitFor(dialog, 5000, 'the dialog again');
      which().value = '0'; which().dispatchEvent(new Event('change'));
      await run(); await again; await waitFor(() => panel.state.step === 'finds' && panel.state.finds, 15000, 'the finds of the first plan');
      assert.ok(Math.hypot(item.origin[0], item.origin[1]) < 1e-6 && panel.state.finds.walls.some((w) => w.start[0] > 9 || w.end[0] > 9), 'and back');
    } finally {
      document.querySelectorAll('dialog[open]').forEach((x) => x.remove());
      if (ctl) ctl.destroy();
      view.destroy(); el.remove(); holdLine.remove(); D.require('data/underlays').forget();
      for (const x of [drawing, holder]) await datasets.remove(x.id).catch(() => {});
    }
  }, 90000);
})();
