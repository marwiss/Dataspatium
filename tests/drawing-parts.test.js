// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for building parts out of a drawing's lines (P-448; data/drawing-parts, data/dxf `partsOf`, ui/bearbeta/drawing-parts), on
 * drawings made here: walls out of broken and doubled lines, with T and corner joints, at a slant, of different thicknesses and with
 * layers; openings that break a wall, blocks nested, mirrored and scaled; outlines open by a gap; axes with their labels; what is
 * uncertain says why; the steps they become, taken by the write tools; and the panel in the plan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const loaded = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));

  // ---- a drawing written here, in millimetres
  const at = (x, y, a = 10, b = 20) => [a, x, b, y];
  const line = (layer, x1, y1, x2, y2) => [0, 'LINE', 8, layer, ...at(x1, y1), ...at(x2, y2, 11, 21)];
  const poly = (layer, pts, closed = true) => [0, 'LWPOLYLINE', 8, layer, 90, pts.length, 70, closed ? 1 : 0, ...pts.flatMap((p) => at(p[0], p[1]).concat(p[2] ? [42, p[2]] : []))];
  const rect = (layer, x, y, w, h) => poly(layer, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  const circle = (layer, x, y, r) => [0, 'CIRCLE', 8, layer, ...at(x, y), 40, r];
  const arc = (layer, x, y, r, a, b) => [0, 'ARC', 8, layer, ...at(x, y), 40, r, 50, a, 51, b];
  const text = (layer, x, y, h, s) => [0, 'TEXT', 8, layer, ...at(x, y), 40, h, 1, s];
  const insert = (layer, name, x, y, o = {}) => [0, 'INSERT', 8, layer, 2, name, ...at(x, y), 41, o.sx || 1, 42, o.sy || 1, 50, o.rot || 0];
  const block = (name, ...ents) => [0, 'BLOCK', 8, '0', 2, name, 70, 0, ...at(0, 0), 3, name, 1, '', ...ents.flat(), 0, 'ENDBLK', 8, '0'];
  const dxf = (ents, blocks = [], units = 4) => [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, units, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', ...blocks.flat(), 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
  /** A door's leaf, 900 wide, hinged at its origin, shut along x and opening up. */
  const DOOR = block('Dörr 9', line('0', 0, 0, 0, 900), arc('0', 0, 0, 900, 0, 90));
  /** A window 1200 wide across a wall 200 thick, from its lower left corner. */
  const WINDOW = block('Fönster 12', line('0', 0, 0, 1200, 0), line('0', 0, 100, 1200, 100), line('0', 0, 200, 1200, 200));
  const HERE = { origin: [0, 0], factor: 0.001, angle: 0 };
  /** The finds of a drawing for the roles of its layers and blocks. */
  async function find(drawing, layers, options = {}) {
    await loaded();
    const s = await D.require('data/drawing-parts').open(drawing, 0.001);
    try { return Object.assign(await s.recognise(Object.assign({ place: HERE, layers }, options)), { summary: s.summary }); } finally { s.close(); }
  }
  const ends = (w) => [w.start, w.end].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const has = (walls, a, b, t) => walls.find((w) => { const e = ends(w); return Math.hypot(e[0][0] - a[0], e[0][1] - a[1]) < 0.006 && Math.hypot(e[1][0] - b[0], e[1][1] - b[1]) < 0.006 && Math.abs(w.t - t) < 0.002; });
  const said = (walls) => JSON.stringify(walls.map((w) => [ends(w), w.t, w.why]));
  /** The outside of a house 10 × 6 m with walls 200 thick, drawn as two outlines. */
  const HOUSE = [rect('VÄGG', 0, 0, 10000, 6000), rect('VÄGG', 200, 200, 9600, 5600)];

  test('drawing parts: two outlines become four walls that meet in their corners, with a T in the middle', async (assert) => {
    const inner = [line('VÄGG', 4000, 200, 4000, 5800), line('VÄGG', 4100, 200, 4100, 5800)];
    const f = await find(dxf([HOUSE, inner].flat()), { 'VÄGG': 'wall' });
    assert.equal(f.walls.length, 5, said(f.walls));
    assert.ok(has(f.walls, [0.1, 0.1], [9.9, 0.1], 0.2) && has(f.walls, [0.1, 5.9], [9.9, 5.9], 0.2) && has(f.walls, [0.1, 0.1], [0.1, 5.9], 0.2) && has(f.walls, [9.9, 0.1], [9.9, 5.9], 0.2), 'the axes meet: ' + said(f.walls));
    assert.ok(has(f.walls, [4.05, 0.1], [4.05, 5.9], 0.1), 'the thinner wall reaches the axes of those it meets: ' + said(f.walls));
    assert.ok(f.walls.every((w) => w.sure), said(f.walls));
    // The faces broken where the inner wall meets them, as CAD programs clean a T.
    const cut = [poly('VÄGG', [[0, 0], [10000, 0], [10000, 6000], [0, 6000]]), line('VÄGG', 200, 200, 4000, 200), line('VÄGG', 4100, 200, 9800, 200), line('VÄGG', 9800, 200, 9800, 5800), line('VÄGG', 9800, 5800, 4100, 5800), line('VÄGG', 4000, 5800, 200, 5800), line('VÄGG', 200, 5800, 200, 200)];
    const g = await find(dxf([...cut, ...inner]), { 'VÄGG': 'wall' });
    assert.equal(g.walls.length, 5, said(g.walls));
    assert.ok(has(g.walls, [0.1, 0.1], [9.9, 0.1], 0.2) && has(g.walls, [4.05, 0.1], [4.05, 5.9], 0.1), said(g.walls));
    assert.equal(g.openings.length, 0, 'a T is no opening');
    return 'ok';
  });

  test('drawing parts: broken, doubled and dashed lines, a slant and the underlay\'s placement', async (assert) => {
    const f = await find(dxf([
      line('V', 0, 0, 2000, 0), line('V', 2010, 0, 5000, 0), line('V', 1000, 1, 4000, 1), line('V', 5000, 150, 0, 150), line('V', 0, 150, 5000, 150),
      ...Array.from({ length: 10 }, (_, i) => [line('V', i * 300, 3000, i * 300 + 260, 3000), line('V', i * 300, 3120, i * 300 + 260, 3120)]).flat(),
      line('V', 0, 5000, 3000, 8000), line('V', 212.132, 4787.868, 3212.132, 7787.868)]), { V: 'wall' });
    assert.equal(f.walls.length, 3, said(f.walls));
    const one = has(f.walls, [0, 0.075], [5, 0.075], 0.15);
    assert.ok(one && one.sure, 'one wall of the pieces and the doubled lines: ' + said(f.walls));
    const dashed = has(f.walls, [0, 3.06], [2.96, 3.06], 0.12);
    assert.ok(dashed && !dashed.sure && dashed.why.includes('dashed'), said(f.walls));
    assert.ok(has(f.walls, [0.106, 4.894], [3.106, 7.894], 0.3), 'the wall at a slant: ' + said(f.walls));
    // The same lines turned a quarter, moved and in a drawing at half the size.
    const g = await find(dxf([line('V', 0, 0, 5000, 0), line('V', 0, 100, 5000, 100)]), { V: 'wall' }, { place: { origin: [10, 5], factor: 0.002, angle: Math.PI / 2 } });
    assert.ok(has(g.walls, [9.9, 5], [9.9, 15], 0.2), said(g.walls));
    const north = await find(dxf([line('V', 0, 0, 5000, 0), line('V', 0, 100, 5000, 100)]), { V: 'wall' }, { place: { origin: [10, 5], factor: 0.001, angle: 0, swapped: true } });
    assert.ok(has(north.walls, [10.05, 5], [10.05, 10], 0.1), 'a drawing with x to the north: ' + said(north.walls));
    return 'ok';
  });

  test('drawing parts: thicknesses, a wall in layers, two walls that cross, and what is no wall', async (assert) => {
    const f = await find(dxf([
      line('V', 0, 0, 6000, 0), line('V', 0, 300, 6000, 300), line('V', 0, 2000, 6000, 2000), line('V', 0, 2100, 6000, 2100),
      // Four lines that begin and end together: one wall, 350 thick, and it says that it holds layers.
      ...[4000, 4050, 4250, 4350].map((y) => line('V', 0, y, 6000, y)),
      // Crossing lines: the longer wall whole, the shorter in two.
      line('V', 10000, 0, 10000, 8000), line('V', 10200, 0, 10200, 8000), line('V', 8000, 4000, 12000, 4000), line('V', 8000, 4200, 12000, 4200),
      // A line alone, and two too far apart.
      line('V', 0, 9000, 6000, 9000), line('V', 0, 9900, 6000, 9900), arc('V', 20000, 0, 3000, 0, 90)]), { V: 'wall' });
    assert.ok(has(f.walls, [0, 0.15], [6, 0.15], 0.3) && has(f.walls, [0, 2.05], [6, 2.05], 0.1), said(f.walls));
    const layered = has(f.walls, [0, 4.175], [6, 4.175], 0.35);
    assert.ok(layered && !layered.sure && layered.why.includes('layers'), said(f.walls));
    assert.ok(has(f.walls, [10.1, 0], [10.1, 8], 0.2) && has(f.walls, [8, 4.1], [10.1, 4.1], 0.2) && has(f.walls, [10.1, 4.1], [12, 4.1], 0.2), said(f.walls));
    assert.equal(f.walls.length, 6, said(f.walls));
    assert.equal(f.left.single, 2, 'the lines without a partner are counted'); assert.equal(f.left.curved, 1, 'and the curve');
    return 'ok';
  });

  test('drawing parts: openings that break a wall, with a door, a window and nothing in them', async (assert) => {
    const faces = (x1, x2) => [line('V', x1, 0, x2, 0), line('V', x1, 200, x2, 200), line('V', x1, 0, x1, 200), line('V', x2, 0, x2, 200)];
    const f = await find(dxf([...faces(0, 2000), ...faces(2900, 5000), ...faces(6200, 9000), ...faces(10000, 12000), line('V', 13500, 0, 15000, 0), line('V', 13500, 200, 15000, 200),
      insert('DÖRR', 'Dörr 9', 2000, 200), insert('FÖNSTER', 'Fönster 12', 5000, 0)], [DOOR, WINDOW]), { V: 'wall' }, { blocks: { 'Dörr 9': 'door', 'Fönster 12': 'window' } });
    assert.equal(f.walls.length, 2, 'one wall over the openings, and the piece beyond a gap without jambs alone: ' + said(f.walls));
    const [door, window, bare] = f.openings;
    assert.deepEqual([door.kind, door.width, door.offset, door.sure, door.side, door.operation], ['door', 0.9, 2, true, 'left', 'SINGLE_SWING_LEFT'], JSON.stringify(door));
    assert.deepEqual([window.kind, window.width, window.offset, window.sure], ['window', 1.2, 5, true], JSON.stringify(window));
    assert.deepEqual([bare.kind, bare.width, bare.sure, bare.why], ['opening', 1, false, ['gap']], JSON.stringify(bare));
    return 'ok';
  });

  test('drawing parts P-456: the app\'s own DXF of a plan is read back as the walls and the doors it was drawn from, each swing one arc', async (assert) => {
    const sheets = await D.ensure(['kontrollera', 'visualisera'], () => D.require('viz/model-sheets')); await loaded();
    const walls = []; const wall = (x0, y0, x1, y1) => walls.push(x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0);
    // A wall of 8 m broken by a door of 0.9 m, a pair of doors of 1.6 m and an opening of 1.2 m, and one of 6 m square to it.
    wall(10, 19.9, 11, 20.1); wall(11.9, 19.9, 14, 20.1); wall(15.6, 19.9, 16, 20.1); wall(17.2, 19.9, 18, 20.1); wall(17.9, 20.1, 18.1, 26);
    const door = (id, x, width, operation) => ({ id, guid: 'g' + id, type: 'IfcDoor', name: '', tag: 'D' + id, width, operation, origin: [x, 19.9], angle: 0 });
    const step = { name: 'Plan 1', frame: { origin: [0, 0, 0], angle: 0 }, axes: [], outlines: [], grids: [], dimensions: [], fills: [door(1, 11, 0.9, 'SINGLE_SWING_RIGHT'), door(2, 14, 1.6, 'DOUBLE_DOOR_SINGLE_SWING')] };
    const sheet = sheets.planSheetOf({ name: 'Plan 1', floor: 0, box: [10, 19, 18.1, 26], walls, rooms: [] }, { facts: { name: 'huset.ifc', project: '', schema: 'IFC4' }, step, sheet: [1, 1] });
    const got = await D.require('viz/model-dxf').fromSheets([sheet], { name: 'huset' });
    const file = D.require('data/dxf-file').decode(got.bytes); const read = await D.require('data/dxf').read(file);
    assert.equal(read.rows.filter((r) => r[1] === 'ARC').length, 3, 'one arc a leaf: ' + JSON.stringify(read.rows.map((r) => r[1])));
    const place = D.require('data/dxf-place').propose(read.summary);
    assert.deepEqual([place.units, place.swapped], ['mm', false], 'the unit the file is written in');
    const f = await find(file, { CUT: 'wall', OPENINGS: 'door' });
    assert.equal(f.walls.length, 2, said(f.walls));
    assert.ok(has(f.walls, [10, 20], [18, 20], 0.2) && has(f.walls, [18, 20], [18, 26], 0.2), 'at the model\'s coordinates: ' + said(f.walls));
    assert.deepEqual(f.openings.map((x) => [x.kind, Math.round(x.offset * 100) / 100, Math.round(x.width * 100) / 100, x.operation, x.sure]),
      [['door', 1, 0.9, 'SINGLE_SWING_RIGHT', true], ['door', 4, 1.6, 'DOUBLE_DOOR_SINGLE_SWING', true], ['opening', 6, 1.2, null, false]], JSON.stringify(f.openings));
    // The layers are named by the classes: what is cut is proposed as its part, what is seen, above or between the layers is not.
    const named = (await find(dxf(['IfcWall', 'IfcDoor', 'IfcWall-SEEN', 'IfcWall-ABOVE', 'IfcWall-LAYERS', 'IfcCurtainWall'].map((l) => line(l, 0, 0, 1000, 0))), {})).summary.layers;
    assert.deepEqual(named.filter((l) => l.guess).map((l) => [l.name, l.guess]), [['IfcDoor', 'door'], ['IfcWall', 'wall']], JSON.stringify(named));
  });

  test('drawing parts: a swing drawn in short pieces is one, as lines and as a polyline, whichever way it runs', async (assert) => {
    const swing = (x, way) => { const pts = Array.from({ length: 13 }, (_x, i) => [x + 900 * Math.cos(i * Math.PI / 24), 200 + 900 * Math.sin(i * Math.PI / 24)]); return way ? pts.reverse() : pts; };
    const pieces = swing(2000, false).slice(1).map((p, i) => { const q = swing(2000, false)[i]; return i % 2 ? line('D', p[0], p[1], q[0], q[1]) : line('D', q[0], q[1], p[0], p[1]); });
    const f = await find(dxf([rect('V', 0, 0, 9000, 200), line('D', 2000, 200, 2000, 1100), ...pieces, line('D', 6000, 200, 6000, 1100), poly('D', swing(6000, true), false)]), { V: 'wall', D: 'door' });
    assert.deepEqual(f.openings.map((x) => [x.kind, Math.round(x.offset * 100) / 100, Math.round(x.width * 100) / 100, x.operation]).sort((a, b) => a[1] - b[1]),
      [['door', 2, 0.9, 'SINGLE_SWING_LEFT'], ['door', 6, 0.9, 'SINGLE_SWING_LEFT']], JSON.stringify(f.openings));
  });

  test('drawing parts P-1439: a door whose leaf and swing are both dashed is a door of an unknown swing, one with the swing alone dashed is as drawn', async (assert) => {
    const dashed = (e) => e.slice(0, 4).concat([6, 'DASHED'], e.slice(4)); const chords = Array.from({ length: 12 }, (_x, i) => { const p = (k) => [6000 + 900 * Math.cos(k * Math.PI / 24), 200 + 900 * Math.sin(k * Math.PI / 24)]; return dashed(poly('D', [p(i), p(i + 1)], false)); });
    const f = await find(dxf([rect('V', 0, 0, 12000, 200), dashed(line('D', 2000, 200, 2000, 1100)), dashed(arc('D', 2000, 200, 900, 0, 90)), dashed(line('D', 6000, 200, 6000, 1100)), ...chords, line('D', 10000, 200, 10000, 1100), dashed(arc('D', 10000, 200, 900, 0, 90))]), { V: 'wall', D: 'door' });
    assert.deepEqual(f.openings.map((x) => [x.kind, Math.round(x.offset * 100) / 100, Math.round(x.width * 100) / 100, x.operation, x.sure, x.why]).sort((a, b) => a[1] - b[1]),
      [['door', 2, 0.9, null, false, ['guessed']], ['door', 6, 0.9, null, false, ['guessed']], ['door', 10, 0.9, 'SINGLE_SWING_LEFT', true, []]], JSON.stringify(f.openings));
  });

  test('drawing parts: a zigzag and a star of lines are no swings, the star is left out and counted whatever its layer becomes, and lines too crowded are refused', async (assert) => {
    const zigzag = Array.from({ length: 200 }, (_x, i) => [2000 + i * 50, i % 2 ? 100 : 160]);
    const star = Array.from({ length: 4000 }, (_x, i) => line('D', 5000, 100, 5000 + 400 * Math.cos(i), 100 + 400 * Math.sin(i)));
    const t0 = performance.now();
    const f = await find(dxf([line('V', 0, 0, 12000, 0), line('V', 0, 200, 12000, 200), line('V', 0, 0, 0, 200), line('V', 12000, 0, 12000, 200), poly('D', zigzag, false), ...star]), { V: 'wall', D: 'door' });
    assert.ok(f.openings.every((x) => !x.operation), JSON.stringify(f.openings.slice(0, 3)));
    assert.equal(f.left.crowded, 4000, JSON.stringify(f.left));
    for (const role of ['wall', 'slab', 'space', 'column', 'grid']) assert.equal((await find(dxf([line('V', 0, 0, 12000, 0), ...star]), { D: role })).left.crowded, 4000, role);
    // Lines that cross in one point without ending there: the crossings have a limit, and the person is told.
    const fan = Array.from({ length: 1600 }, (_x, i) => { const a = (i * Math.PI) / 1600; return line('D', 5000 - 900 * Math.cos(a), -900 * Math.sin(a), 5000 + 900 * Math.cos(a), 900 * Math.sin(a)); });
    let said_ = ''; try { await find(dxf(fan), { D: 'slab' }); } catch (e) { said_ = String(e.message); }
    assert.equal(said_, D.require('ui/i18n').t('model.err.dxf.crowded'));
    assert.ok(performance.now() - t0 < 30000, 'in time');
  });

  test('drawing parts: blocks nested, mirrored, turned and scaled, in walls drawn whole; loose symbols; a block by no wall', async (assert) => {
    const nested = block('Paket', insert('0', 'Dörr 9', 100, 0), line('0', 0, -200, 0, 0));
    const f = await find(dxf([line('V', 0, 0, 10000, 0), line('V', 0, 200, 10000, 200), line('V', 12000, 0, 12000, 6000), line('V', 12100, 0, 12100, 6000),
      insert('X', 'Paket', 1000, 200), insert('X', 'Dörr 9', 4000, 200, { sx: -1 }), insert('X', 'Dörr 9', 5000, 0, { sy: -1 }), insert('X', 'Dörr 9', 7000, 200, { sx: 1.1, sy: 1.1 }), insert('X', 'Dörr 9', 12000, 1000, { rot: 90 }),
      line('D', 12100, 3000, 12900, 3000), arc('D', 12100, 3000, 800, 0, 90), insert('X', 'Dörr 9', 30000, 30000)], [DOOR, nested]), { V: 'wall', D: 'door' }, { blocks: { 'Dörr 9': 'door' } });
    assert.equal(f.walls.length, 2, said(f.walls));
    const got = f.openings.map((x) => [x.at, x.width, x.side, x.operation]);
    const row = (x, y) => f.openings.find((q) => Math.abs(q.at[0] - x) < 0.01 && Math.abs(q.at[1] - y) < 0.01);
    assert.ok(row(1.55, 0.1) && row(1.55, 0.1).width === 0.9, 'in a block in a block: ' + JSON.stringify(got));
    const left = f.walls[0].start[0] < f.walls[0].end[0];
    assert.equal(row(3.55, 0.1).operation, 'SINGLE_SWING_RIGHT', 'mirrored: the other hand'); assert.equal(row(3.55, 0.1).side, left ? 'left' : 'right');
    assert.equal(row(5.45, 0.1).operation, 'SINGLE_SWING_RIGHT', 'mirrored the other way'); assert.equal(row(5.45, 0.1).side, left ? 'right' : 'left', 'opens to the other side');
    assert.ok(Math.abs(row(7.495, 0.1).width - 0.99) < 0.001, 'scaled: ' + JSON.stringify(got));
    assert.ok(row(12.05, 1.45), 'turned: ' + JSON.stringify(got));
    assert.ok(row(12.05, 3.4) && row(12.05, 3.4).width === 0.8, 'a leaf and its swing as loose lines: ' + JSON.stringify(got));
    assert.equal(f.openings.length, 6); assert.equal(f.left.nowall, 1, 'the door by no wall is counted, not guessed');
    assert.equal(f.summary.blocks.find((b) => b.name === 'Dörr 9').guess, 'door'); assert.equal(f.summary.layers.find((l) => l.name === 'V').lines, 4);
    return 'ok';
  });

  test('drawing parts: closed outlines become slabs with holes, columns and rooms with their names', async (assert) => {
    const f = await find(dxf([...HOUSE, line('VÄGG', 4000, 200, 4000, 5800), line('VÄGG', 4100, 200, 4100, 5800),
      poly('PLATTA', [[0, 0], [10000, 0], [10000, 6000], [0, 6000], [0, 30]], false), rect('PLATTA', 5000, 1000, 1500, 2000),
      rect('PELARE', 7000, 3000, 300, 400), circle('PELARE', 8000, 3000, 150), poly('PELARE', [[9000, 3000], [9200, 3200], [9000, 3400], [8800, 3200]]),
      line('PELARE', 7500, 1000, 7800, 1000), line('PELARE', 7800, 1000, 7800, 1300), line('PELARE', 7800, 1310, 7500, 1310), line('PELARE', 7500, 1310, 7500, 1000), rect('PELARE', 0, 20000, 6000, 6000),
      rect('RUM', 200, 200, 3800, 5600), rect('RUM', 4100, 200, 5700, 5600), rect('RUM', 20000, 0, 3000, 3000),
      text('RUMSTEXT', 1000, 3000, 250, '101 Kök'), text('RUMSTEXT', 1000, 2500, 200, '21.3 m2'), text('RUMSTEXT', 5000, 3000, 250, '102'), text('RUMSTEXT', 5000, 2600, 250, 'Sovrum')]),
    { 'VÄGG': 'wall', PLATTA: 'slab', PELARE: 'column', RUM: 'space', RUMSTEXT: 'label' });
    assert.equal(f.slabs.length, 1, JSON.stringify(f.slabs));
    assert.deepEqual([f.slabs[0].why, f.slabs[0].ring.length], [['closed'], 4], 'closed over 30 mm, and it says so: ' + JSON.stringify(f.slabs[0]));
    assert.equal(f.holes.length, 1, 'the outline inside it is a hole'); assert.equal(f.holes[0].slab, f.slabs[0].id);
    const col = (x, y) => f.columns.find((c) => Math.hypot(c.at[0] - x, c.at[1] - y) < 0.01);
    assert.equal(f.columns.length, 4, JSON.stringify(f.columns));
    assert.deepEqual([col(7.15, 3.2).profile, col(7.15, 3.2).x, col(7.15, 3.2).y, col(7.15, 3.2).rotation], ['rectangle', 0.3, 0.4, 0]);
    assert.deepEqual([col(8, 3).profile, col(8, 3).radius], ['circle', 0.15]);
    assert.ok(Math.abs(col(9, 3.2).x - 0.283) < 0.001 && Math.abs(Math.abs(col(9, 3.2).rotation) - 45) < 0.01, JSON.stringify(col(9, 3.2)));
    assert.ok(col(7.65, 1.155) && col(7.65, 1.155).why.includes('closed'), 'four loose lines, 10 mm open: ' + JSON.stringify(f.columns));
    assert.equal(f.left.big, 1, 'an outline too large for a column');
    assert.deepEqual(f.spaces.map((r) => [r.number, r.name, r.sure]).sort((a, b) => (a[0] || '9') < (b[0] || '9') ? -1 : 1), [['101', 'Kök', true], ['102', 'Sovrum', true], ['', '', false]], JSON.stringify(f.spaces));
    assert.ok(f.spaces.some((r) => r.off && r.why.includes('open')), 'no walls around it: left out until the person says otherwise');
    return 'ok';
  });

  test('drawing parts: axes with bubbles and labels become a grid, and an axis without one says so', async (assert) => {
    const bubble = (x, y, s) => [circle('STOMLINJE', x, y, 400), text('STOMLINJE', x - 100, y - 125, 250, s)];
    const ents = [];
    // Dash-dotted lines drawn in pieces, up the page: A to C, C without its label; across it 1 and 2.
    [['A', 0], ['B', 5000], ['', 9000]].forEach(([s, x]) => { for (let y = 0; y < 8000; y += 1000) ents.push(line('STOMLINJE', x, y, x, y + 700)); if (s) ents.push(...bubble(x, -400, s)); });
    [['1', 1000], ['2', 6000]].forEach(([s, y]) => ents.push(line('STOMLINJE', -2000, y, 12000, y), ...bubble(-2400, y, s)));
    ents.push(line('STOMLINJE', 0, 0, 6000, 6000));
    const f = await find(dxf(ents), { STOMLINJE: 'grid' });
    assert.ok(f.grid, JSON.stringify(f.left));
    const of = (d) => f.grid.axes.filter((x) => x.dir === d);
    assert.deepEqual(of('u').map((x) => [x.tag, x.start[0], x.sure]), [['A', 0, true], ['B', 5, true], ['C', 9, false]], JSON.stringify(f.grid.axes));
    assert.deepEqual(of('v').map((x) => [x.tag, x.start[1]]), [['1', 1], ['2', 6]], JSON.stringify(f.grid.axes));
    assert.deepEqual(of('u')[2].why, ['nolabel']); assert.equal(f.left.direction, 1, 'the slanting axis is left out and counted');
    // The label as an attribute of a bubble block, as CAD programs write it.
    const b = block('Axel', circle('0', 0, 0, 400));
    const tag = (x, y, s) => [...insert('G', 'Axel', x, y).concat([66, 1]), 0, 'ATTRIB', 8, 'G', ...at(x - 100, y - 125), 40, 250, 1, s, 2, 'NR', 70, 0, 0, 'SEQEND', 8, 'G'];
    const g = await find(dxf([line('G', 0, 0, 0, 5000), line('G', -1000, 1000, 5000, 1000), tag(0, 5400, 'K'), tag(-1400, 1000, '7')], [b]), { G: 'grid' });
    assert.deepEqual(g.grid.axes.map((x) => x.tag), ['K', '7'], JSON.stringify(g.grid));
    return 'ok';
  });

  test('drawing parts: what the model has is marked, lines chosen count alone, and a large drawing is read in time', async (assert) => {
    const drawing = dxf([...HOUSE, insert('X', 'Dörr 9', 2000, 200)], [DOOR]);
    const f = await find(drawing, { 'VÄGG': 'wall' }, { blocks: { 'Dörr 9': 'door' }, existing: { walls: [{ id: 'W1', pts: [[9.9, 0.1], [0.1, 0.1]], t: 0.2 }] } });
    assert.deepEqual(f.walls.map((w) => w.exists).sort(), [false, false, false, true], said(f.walls));
    const door = f.openings[0];
    assert.deepEqual([door.wall.model, door.offset, door.side], ['W1', 7, 'right'], 'a door in the model\'s own wall, from its start: ' + JSON.stringify(door));
    const parts = D.require('data/drawing-parts');
    const s = await parts.open(drawing, 0.001);
    try {
      const near = await s.pick({ at: [5000, 40], reach: 100 }); assert.deepEqual(near.map((x) => x.id), [1], 'the nearest outline');
      const box = await s.pick({ box: [-10, -10, 10010, 6010] }); assert.deepEqual(box.map((x) => x.id), [1, 2, 3], 'all of it in a box');
      const only = await s.recognise({ place: HERE, picked: { ids: [2], role: 'slab' } }); assert.equal(only.slabs.length, 1); assert.equal(only.walls.length, 0);
    } finally { s.close(); }
    // 40 × 40 rooms: 3 200 walls' faces cut at every crossing, about 13 000 lines.
    const many = [];
    for (let i = 0; i <= 40; i++) for (let j = 0; j < 40; j++) for (const d of [0, 200]) { many.push(line('V', i * 4000 + d, j * 4000 + 200, i * 4000 + d, j * 4000 + 4000), line('V', j * 4000 + 200, i * 4000 + d, j * 4000 + 4000, i * 4000 + d)); }
    const t0 = performance.now(); const g = await find(dxf(many), { V: 'wall' }); const ms = performance.now() - t0;
    assert.ok(g.walls.length >= 82, String(g.walls.length)); assert.ok(ms < 20000, Math.round(ms) + ' ms');
    return `${many.length} lines, ${g.walls.length} walls, ${Math.round(ms)} ms`;
  }, 60000);

  test('drawing parts: the finds kept become steps the write tools take', async (assert) => {
    const drawing = dxf([...HOUSE, line('VÄGG', 4000, 200, 4000, 5800), line('VÄGG', 4100, 200, 4100, 5800), insert('X', 'Dörr 9', 2000, 200), insert('X', 'Fönster 12', 6000, 0), insert('X', 'Dörr 9', 6000, 5800),
      rect('PLATTA', 0, 0, 10000, 6000), rect('PLATTA', 5000, 1000, 1500, 2000), rect('PELARE', 7000, 3000, 300, 300), rect('RUM', 200, 200, 3800, 5600), rect('RUM', 4100, 200, 5700, 5600), text('RUM', 1000, 3000, 250, '101 Kök'),
      line('G', 0, -1000, 0, 7000), line('G', -1000, 0, 11000, 0)], [DOOR, WINDOW]);
    const f = await find(drawing, { 'VÄGG': 'wall', PLATTA: 'slab', PELARE: 'column', RUM: 'space', G: 'grid' }, { blocks: { 'Dörr 9': 'door', 'Fönster 12': 'window' } });
    const parts = D.require('data/drawing-parts');
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ai/write-tools');
    const sizes = parts.sizesOf(f);
    assert.deepEqual(sizes.walls.map((x) => [x.width, x.n]), [[0.2, 4], [0.1, 1]]);
    const options = { keep: () => true, storey: 'Plan 1', room: 200, types: Object.fromEntries(sizes.fills.map((x) => [x.key, 'new'])), gridName: 'Rutnät', spaceName: 'Rum', typeName: (x) => `${x.kind} ${x.width} ${x.operation || ''}`, wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.25, spaceHeight: null };
    const run = (o) => { const made = parts.steps(f, Object.assign({}, options, o)); const cs = tools.create('x'); for (const s of made.steps) { const got = tools.call(cs, s.tool, s.args); assert.ok(!got.error, s.tool + ': ' + got.error); } return Object.assign(made, { cs }); };
    const all = run({});
    const each = (made) => D.require('ai/many-steps').each(made.cs.ops); const count = (made, tool) => each(made).filter((x) => x.tool === tool).length;
    assert.deepEqual(['create_grid', 'define_type', 'create_wall', 'create_opening', 'create_element', 'create_slab', 'create_slab_opening', 'create_spaces'].map((x) => count(all, x)), [1, 2, 5, 3, 1, 1, 1, 1], JSON.stringify(all.steps.map((x) => x.tool)));
    assert.deepEqual(all.steps.map((x) => (x.tool === 'create_elements' ? `${x.args.operation} ${x.args.items.length}` : x.tool)), ['create_grid', 'create_wall 5', 'define_type', 'define_type', 'create_opening 3', 'create_element', 'create_slab', 'create_slab_opening', 'create_spaces'], 'kind by kind, many in a step');
    // Every opening names its own wall and type.
    for (const x of each(all).filter((q) => q.tool === 'create_opening')) { assert.equal(each(all).find((q) => q.ref === x.wall_id).tool, 'create_wall'); assert.equal(each(all).find((q) => q.ref === x.type).kind, x.fill); }
    // A type of the file with nothing of it yet has no size to take: the step gives it, and leaves it to a type that has one.
    const had = (width) => { const of = sizes.fills.map((x, i) => ({ ref: `0type${i}00000000000000000`.slice(0, 22), key: x.key, kind: x.kind, width: width && x.width })); const made = parts.steps(f, Object.assign({}, options, { types: Object.fromEntries(of.map((x) => [x.key, x.ref])), newTypes: of })); return made.steps.flatMap((s) => (s.args.operation === 'create_opening' ? s.args.items.map((x) => Object.assign({}, s.args.common, x)) : s.tool === 'create_opening' ? [s.args] : [])).filter((x) => x.type).map((x) => x.width > 0 && x.height > 0); };
    assert.ok(had(false).length >= 2 && had(false).every((x) => x) && had(true).every((x) => !x), JSON.stringify([had(false), had(true)]));
    // A wall left out takes its door with it, and the room it closed.
    const some = run({ keep: (x) => x.id !== f.openings[0].wall.find });
    assert.equal(count(some, 'create_wall'), 4); assert.ok(count(some, 'create_opening') < 3); assert.ok(some.leftOut.open >= 1, 'a room that no longer closes is not asked for');
    // The change set's limit: whole finds, and the rest counted.
    const few = run({ room: 4 });
    assert.ok(few.steps.length <= 4 && few.steps.length >= 3 && few.rest > 0, `${few.steps.length} ${few.rest}`);
    // A type of the model of the same measure.
    assert.equal(parts.typeFor({ kind: 'wall', width: 0.2 }, [{ ref: 'a', kind: 'wall', name: 'YV', width: 0.201 }, { ref: 'b', kind: 'wall', name: 'IV', width: 0.1 }]), 'a');
    assert.equal(parts.typeFor({ kind: 'door', width: 0.9 }, [{ ref: 'd', kind: 'door', name: 'Dörr 900x2100', width: null }, { ref: 'e', kind: 'door', name: 'Dörr 800x2100', width: null }]), 'd');
    return 'ok';
  }, 60000);

  // ---- the panel in the plan
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
  const press = (el) => (el.querySelector('button') || el).click();

  test('drawing parts: Bygg delar on an underlay asks, shows what it found over the drawing, and puts what is kept in the change set', async (assert) => {
    await loaded();
    const datasets = D.require('data/datasets');
    const [uiParts, tools] = await D.ensure(['ai'], () => [D.require('ui/bearbeta/drawing-parts'), D.require('ai/write-tools')]);
    const ents = [HOUSE.flat(), line('VÄGG', 4000, 200, 4000, 5800), line('VÄGG', 4100, 200, 4100, 5800), insert('DÖRR', 'Dörr 9', 4000, 2900, { rot: 90 }), line('MÅTT', 0, -900, 10000, -900), text('MÅTT', 4500, -800, 200, '10000'),
      text('RUMSTEXT', 1000, 3000, 200, '101 Kök'), rect('RUM', 200, 200, 3800, 5600)];
    const drawing = await D.require('io/import').run(new File([dxf(ents, [DOOR])], 'delar.dxf'), { format: 'model' }, null, 'Delritning');
    const holder = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Delhus');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px'; document.body.appendChild(el);
    const holdLine = document.createElement('div'); document.body.appendChild(holdLine);
    // The storey has the inner wall already, turned the other way, and one above it.
    const PLAN1 = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [{ id: 7, type: 'IfcWall', rings: [[[4, 0.1], [4.1, 0.1], [4.1, 5.9], [4, 5.9]]] }], axes: [{ id: 7, type: 'IfcWall', name: 'IV', pts: [[4.05, 5.9], [4.05, 0.1]] }], grids: [], fills: [] };
    const PLAN2 = { name: 'Plan 2', elevation: 2.8, frame: { origin: [0, 0, 2.8], angle: 0 }, outlines: [], axes: [] };
    const cs = tools.create('delar'); let loads = 0; let handed = /** @type {any[]} */ ([]);
    const host = { storeys: () => ['Plan 1', 'Plan 2'], planOf: (k) => (k === 'Plan 1' ? PLAN1 : PLAN2), load: async () => { loads++; }, types: () => [{ ref: '0aaaaaaaaaaaaaaaaaaaaa', kind: 'wall', name: 'YV 200', width: 0.2 }], ops: () => cs.ops,
      add: (steps) => { handed = steps; for (const x of steps) { const got = tools.call(cs, x.tool, x.args); if (got.error) return { added: 0, refused: { step: 1, tool: x.tool, error: got.error } }; } return { added: steps.length, refused: null }; } };
    const view = await D.require('viz/ol-storey').create(el, PLAN1);
    uiParts.forget();
    try {
      const all = await datasets.list();
      const ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} } } }, { view, datasetId: holder.id, storey: 'Plan 1', el: holdLine, datasets: () => all, parts: host });
      await ctl.ready;
      if (!ctl.state.open) press(holdLine.querySelector('[data-plan-underlays-toggle]'));
      const item = await ctl.add({ id: drawing.id, kind: 'dxf' });
      item.origin = [0, 0];
      // The plan looks elsewhere, as at a house beside its underlay (G556).
      view.map.getView().setCenter([500, 500]); view.map.renderSync();
      press(holdLine.querySelector('[data-plan-underlay-parts]'));
      // The dialog: the roles by the layers' names, and only the measures the roles need.
      const dialog = () => /** @type {any} */ (document.querySelector('[data-plan-parts-dialog]'));
      await waitFor(dialog, 15000, 'the dialog');
      const roleOf = (name) => dialog().querySelector(`[data-plan-parts-role="${name}"]`);
      assert.deepEqual(['VÄGG', 'MÅTT', 'RUM', 'RUMSTEXT', 'Dörr 9'].map((x) => roleOf(x).value), ['wall', '', 'space', 'label', 'door']);
      const measure = (k) => dialog().querySelector(`[data-plan-parts-measure="${k}"]`);
      assert.equal(measure('wallHeight').value, '2,8', 'up to the next storey');
      assert.ok(measure('doorHeight') && !measure('slabThickness') && !measure('sill'), 'no measure of what is not built');
      press(Array.from(dialog().closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
      const sum = () => holdLine.querySelector('[data-plan-parts-sum]');
      await waitFor(sum, 15000, 'the finds');
      const panel = ctl.state.parts.panel; view.map.renderSync();
      const seen = view.map.getView().calculateExtent(view.map.getSize()); const theirs = panel.layer().getSource().getExtent(); assert.ok(seen[0] <= theirs[0] && seen[1] <= theirs[1] && seen[2] >= theirs[2] && seen[3] >= theirs[3], `the plan goes to the finds: ${seen} holds ${theirs}`);
      assert.equal(loads, 1, 'the model\'s types read');
      const finds = panel.state.finds;
      assert.equal(finds.walls.length, 5); assert.equal(finds.walls.filter((w) => w.exists).length, 1, 'the wall the storey has');
      assert.equal(finds.openings.length, 1); assert.equal(finds.openings[0].wall.model, 7, 'the door goes into the wall that is there');
      assert.equal(panel.layer().getSource().getFeatures().length, panel.allOf().length, 'drawn over the drawing');
      assert.equal(sum().getAttribute('data-plan-parts-sum'), String(panel.allOf().length));
      const kind = (k) => holdLine.querySelector(`[data-plan-parts-kind="${k}"]`);
      assert.ok(kind('wall') && kind('door') && kind('space') && !kind('column'), 'a group per kind found');
      assert.equal(kind('wall').querySelector('[data-plan-parts-type="wall:200"]').value, '0aaaaaaaaaaaaaaaaaaaaa', 'the model\'s type of the thickness');
      assert.equal(kind('door').querySelector('[data-plan-parts-type]').value, 'new', 'no door type, so a new one');
      // Left out by a click in the plan, and taken back in the list.
      const south = finds.walls.find((w) => w.start[1] < 1 && w.end[1] < 1);
      const px = view.pixelOf([6, 0.1]);
      view.tool().click(px[0], px[1]);
      assert.ok(panel.state.off.has(south.id), 'left out in the plan');
      assert.ok(holdLine.querySelector('[data-plan-parts-unwalled]'), 'the room no longer closes, and that is said');
      const sw = /** @type {any} */ (kind('wall').querySelector(`[data-plan-parts-find="${south.id}"]`));
      sw.checked = true; sw.dispatchEvent(new Event('change'));
      assert.ok(!panel.state.off.has(south.id) && !holdLine.querySelector('[data-plan-parts-unwalled]'), 'and taken back');
      press(holdLine.querySelector('[data-plan-parts-do="add"]'));
      assert.deepEqual(handed.map((x) => x.tool), ['create_elements', 'define_type', 'create_opening', 'create_spaces'], JSON.stringify(handed));
      const walls = D.require('ai/many-steps').each([Object.assign({ tool: handed[0].tool }, handed[0].args)]);
      assert.ok(walls.length === 4 && walls.every((x) => x.height === 2.8 && x.storey === 'Plan 1' && x.type), 'the four walls in one step, with the height and the type chosen');
      assert.equal(handed[2].args.wall_id, 7);
      assert.deepEqual([handed[3].args.rooms[0].name, handed[3].args.rooms[0].number], ['Kök', '101']);
      assert.ok(!ctl.state.parts && !holdLine.querySelector('[data-plan-parts]') && view.tool() === null, 'closed, and the plan has its clicks back');
      // Once more: what is drafted is there already, and only lines pointed at are used.
      press(holdLine.querySelector('[data-plan-underlay-parts]'));
      await waitFor(dialog, 15000, 'the dialog again');
      const from = dialog().querySelector('[data-plan-parts-from]'); from.value = 'lines'; from.dispatchEvent(new Event('change'));
      press(Array.from(dialog().closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
      const picked = () => { const x = holdLine.querySelector('[data-plan-parts-picked]'); return x ? Number(x.getAttribute('data-plan-parts-picked')) : -1; };
      await waitFor(() => picked() === 0, 5000, 'pointing');
      const two = ctl.state.parts.panel;
      await two.point([4, 1]);
      assert.equal(picked(), 1, 'the line under the click');
      await two.point([4, 1]);
      assert.equal(picked(), 0, 'and let go of');
      await two.point([3, -0.3]); await two.point([5, 5.85]);
      assert.equal(picked(), 3, 'a box takes what lies within it: two lines, and the door as one, being a block');
      press(holdLine.querySelector('[data-plan-parts-do="go"]'));
      await waitFor(sum, 15000, 'the finds of the lines');
      assert.deepEqual([two.state.finds.walls.length, two.state.finds.walls[0].exists, two.state.finds.openings.every((x) => x.exists || x.wall.model === 7)], [1, true, true]);
      assert.equal(two.allOf().filter((x) => x.kind === 'wall' && !x.exists).length, 0, 'nothing twice');
      press(holdLine.querySelector('[data-plan-parts-do="close"]'));
      assert.ok(!holdLine.querySelector('[data-plan-parts]'));
      ctl.destroy();
    } finally {
      document.querySelectorAll('dialog[open]').forEach((x) => x.remove());
      view.destroy(); el.remove(); holdLine.remove(); D.require('data/underlays').forget();
      for (const x of [drawing, holder]) await datasets.remove(x.id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('drawing parts: a long run of steps of one kind is one row in Ändringar', async (assert) => {
    await loaded();
    const [aiPanel] = await D.ensure(['ai'], () => [D.require('ui/bearbeta/ai-panel')]);
    const panel = aiPanel.create({ shell: { log: () => {} } }, { datasetId: 'none', mode: 'change', changesApart: true });
    document.body.appendChild(panel.changesEl);
    try {
      const walls = Array.from({ length: 14 }, (_, i) => ({ tool: 'create_wall', args: { storey: 'Plan 1', start: [0, i], end: [5, i], thickness: 0.2, height: 2.8, name: null, type: null } }));
      const out = panel.addSteps(walls.concat([{ tool: 'create_slab', args: { storey: 'Plan 1', outline: [[0, 0], [5, 0], [5, 5]], thickness: 0.2, name: null, type: null } }]), { from: 'drawing' });
      assert.deepEqual([out.added, out.refused], [15, null]);
      const rows = () => Array.from(panel.changesEl.querySelectorAll('[data-ai-changes] > li'));
      assert.equal(rows().length, 2); assert.equal(rows()[0].getAttribute('data-ai-steps-run'), '14'); assert.equal(/** @type {any} */ (rows()[1]).value, 15, 'the numbers go on');
      const fold = rows()[0].querySelector('details'); fold.open = true;
      await waitFor(() => fold.querySelectorAll('li').length === 14, 3000, 'the steps of the run');
      // A kind without words of its own is still said in words, not by its key.
      const { t } = D.require('ui/i18n'); const styles = panel.addSteps(Array.from({ length: 12 }, (_, i) => ({ tool: 'set_material_style', args: { material: 'Betong ' + i, surface: { colour: '#808080' } } })), { from: 'drawing' }); assert.deepEqual([styles.added, styles.refused], [12, null]);
      const last = rows()[2]; assert.equal(last.getAttribute('data-ai-steps-run'), '12'); assert.ok(last.textContent.includes(t('ai.steps.run.same')) && !last.textContent.includes('ai.tool.'), last.textContent);
    } finally { panel.destroy(); panel.changesEl.remove(); }
    return 'ok';
  }, 30000);
})();
