// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A whole house to DXF and back, as a person does it (P-786): KIT's open AC20-FZK-Haus is imported, its drawings are written as DXF in
 * Exportera's own format, the file is imported as a drawing, and Bygg delar reads the plan. What comes back is held against the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const near = (a, b, d) => Math.abs(a - b) <= d;

  /** What Bygg delar finds in the storeys' own plans of the file, each laid where the model has it. @param {Uint8Array} bytes @param {string[]} storeys */
  async function findsOf(bytes, storeys) {
    await D.ensure(['bearbeta']); const apart = D.require('data/drawings-apart'); const out = [];
    const session = await D.require('data/drawing-parts').open(D.require('data/dxf-file').decode(bytes), 0.001);
    try {
      const layers = Object.fromEntries(session.summary.layers.filter((l) => l.guess).map((l) => [l.name, l.guess]));
      if (Object.keys(layers).some((n) => n.includes('-'))) throw new Error('only what a plan cuts is to be proposed: ' + Object.keys(layers).join(', '));
      for (const storey of storeys) {
        const d = session.summary.drawings[apart.forStorey(session.summary.drawings, storey)];
        out.push(await session.recognise({ place: { origin: d.offset.map((v) => -v * 0.001), factor: 0.001, angle: 0 }, layers, area: apart.areaOf(d, 0.001) }));
      }
    } finally { session.close(); }
    return out;
  }
  const boxOf = (ring) => { const x = ring.map((p) => p[0]); const y = ring.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  /** A storey of data/ifc-step's plan as what is compared: the boxes of its walls, its rooms with number, box and area, and its doors and windows with their middle. */
  function factsOf(plan, name) {
    const s = plan.find((x) => x.name === name); const area = (r) => Math.abs(r.reduce((sum, p, i) => { const q = r[(i + 1) % r.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const fills = (re) => s.fills.filter((x) => re.test(x.type)).map((x) => ({ width: x.width, operation: x.operation, faces: [-Math.sin(x.angle), Math.cos(x.angle)], at: [x.origin[0] + Math.cos(x.angle) * x.width / 2, x.origin[1] + Math.sin(x.angle) * x.width / 2] }));
    const of = (re) => s.outlines.filter((x) => re.test(x.type));
    return { walls: of(/^IfcWall/).map((x) => boxOf(x.rings[0])), rooms: of(/^IfcSpace/).map((x) => ({ name: x.name, box: boxOf(x.rings[0]), area: area(x.rings[0]) })), doors: fills(/Door/), windows: fills(/Window/) };
  }

  test('dxf house with Python: FZK-Haus to DXF and back to an IFC model has the walls, doors, windows and rooms of the model it was drawn from, on both storeys', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['ai', 'model-new', 'recipes']);
    const imports = D.require('io/import'); const parts = D.require('data/drawing-parts'); const wt = D.require('ai/write-tools'); const made = [];
    const planOf = async (id) => { const got = await D.require('data/ifc-step').plan((await D.require('data/model').original(id)).bytes); return got.storeys || got; };
    try {
      const house = await imports.run(new File([await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')], 'fzk-haus.ifc'), { format: 'model' }, null, 'FZK-Haus');
      made.push(house.id);
      const { blob } = await D.require('io/export').exportDataset(house.id, 'model-drawings-dxf', {});
      const storeys = ['Erdgeschoss', 'Dachgeschoss']; const finds = await findsOf(new Uint8Array(await blob.arrayBuffer()), storeys);
      const id = (await D.require('data/ifc-new').create({ name: 'FZK ur DXF', schema: 'IFC4', project: 'FZK', site: 'Tomten', building: 'Huset', storey: 'Erdgeschoss' })).dataset.id;
      made.push(id);
      for (const [i, storey] of storeys.entries()) {
        const cs = wt.create(id); const call = (tool, args) => { const r = wt.call(cs, tool, args); assert.ok(!r.error, `${tool}: ${r.error}`); };
        const steps = parts.steps(finds[i], { keep: (x) => !x.off, storey, room: 200, types: Object.fromEntries(parts.sizesOf(finds[i]).fills.map((x) => [x.key, 'new'])), newTypes: [], gridName: 'Rutnät', spaceName: 'Rum',
          typeName: (x) => [x.kind, x.width, x.operation].filter(Boolean).join(' '), wallHeight: 2.7, doorHeight: 2.01, windowHeight: 1.2, sill: 0.9, slabThickness: 0.2, spaceHeight: null });
        assert.deepEqual([steps.rest, steps.leftOut.open], [0, 0]);
        for (const x of steps.steps) call(x.tool, x.args);
        if (!i) call('create_storeys_and_grid', { storeys: [{ name: 'Dachgeschoss', elevation: 2.7 }], grid: null });
        await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(wt.toWheel(cs)), changeset_id: cs.id });
      }
      const was = await planOf(house.id); const is = await planOf(id);
      const a = factsOf(was, 'Erdgeschoss'); const c = factsOf(is, 'Erdgeschoss');
      // A corner belongs to one wall or the other, so a wall's length may differ by the thickness of the one it meets.
      const same = (p, q) => { const k = p[2] - p[0] < p[3] - p[1] ? 0 : 1; return [0, 2].every((n) => near(p[k + n], q[k + n], 0.002)) && [0, 2].every((n) => near(p[1 - k + n], q[1 - k + n], 0.302)); };
      assert.equal(c.walls.length, 9); for (const w of a.walls) assert.equal(c.walls.filter((x) => same(w, x)).length, 1, `the wall ${w.map((v) => v.toFixed(3))} among ${c.walls.map((x) => x.map((v) => v.toFixed(3)).join(' ')).join('; ')}`);
      const on = (list, x) => list.filter((y) => near(x.width, y.width, 0.001) && Math.min(...[0, 1].map((k) => Math.abs(x.at[k] - y.at[k]))) < 0.003 && Math.max(...[0, 1].map((k) => Math.abs(x.at[k] - y.at[k]))) < 0.26);
      assert.equal(c.doors.length, 5); assert.equal(c.windows.length, 9);
      for (const x of a.doors) { const hit = on(c.doors, x); assert.equal(hit.length, 1, `the door ${JSON.stringify(x)} among ${JSON.stringify(c.doors)}`); if (x.operation !== 'NOTDEFINED') assert.equal(hit[0].operation, x.operation); }
      for (const x of a.windows) assert.equal(on(c.windows, x).length, 1, `the window ${JSON.stringify(x)} among ${JSON.stringify(c.windows)}`);
      // Outwards, every one of them, as in the source.
      const up = factsOf(is, 'Dachgeschoss'); const mid = [6, 5];
      for (const x of c.windows.concat(up.windows, c.doors.filter((y) => y.width > 1))) assert.ok(x.faces[0] * (x.at[0] - mid[0]) + x.faces[1] * (x.at[1] - mid[1]) > 1, 'faces outwards: ' + JSON.stringify(x));
      assert.equal(up.windows.length, 2);
      const gables = factsOf(was, 'Dachgeschoss').walls.filter((w) => w[2] - w[0] < 1); assert.deepEqual([gables.length, up.walls.length], [2, 2]);
      for (const w of gables) assert.equal(up.walls.filter((x) => same(w, x)).length, 1, `the gable ${w} among ${JSON.stringify(up.walls)}`);
      const rooms = a.rooms.concat(factsOf(was, 'Dachgeschoss').rooms); const got = c.rooms.concat(factsOf(is, 'Dachgeschoss').rooms);
      assert.equal(got.length, 7);
      for (const r of rooms) { const hit = got.find((x) => x.name === r.name); assert.ok(hit && near(hit.area, r.area, 0.02) && r.box.every((v, k) => near(v, hit.box[k], 0.003)), `the room ${JSON.stringify(r)} against ${JSON.stringify(hit)}`); }
      return `${c.walls.length} walls, ${c.doors.length} doors, ${c.windows.length} windows, ${got.length} rooms, the largest difference of a room's area ${Math.max(...rooms.map((r) => Math.abs(r.area - got.find((x) => x.name === r.name).area))).toFixed(3)} m²`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 240000);

  test('dxf house: FZK-Haus to DXF and back keeps its layers, rooms, levels, measures and letters, and the plan is read as the walls, doors, windows and rooms of the model (P-786)', async (assert) => {
    const imports = D.require('io/import'); const made = [];
    try {
      const house = await imports.run(new File([await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')], 'fzk-haus.ifc'), { format: 'model' }, null, 'FZK-Haus');
      made.push(house.id);
      const cols = (await datasets.columns(house.id)).map((c) => c.name); const parts = await datasets.allRows(house.id);
      const ground = (type) => parts.filter((r) => String(r[cols.indexOf('typ')]).startsWith(type) && r[cols.indexOf('vaning')] === 'Erdgeschoss').length;
      const { blob, filename } = await D.require('io/export').exportDataset(house.id, 'model-drawings-dxf', {});
      const drawing = await imports.run(new File([blob], filename), {}, null, 'FZK-Haus ritningar');
      made.push(drawing.id);
      assert.equal(drawing.model.format, 'dxf'); assert.equal(drawing.model.units, 'mm'); assert.equal(drawing.model.unread.length, 0, JSON.stringify(drawing.model.unread));
      const rows = (await datasets.allRows(drawing.id)).map(([id, type, layer, , length, area, text, x, y]) => ({ id, type, layer, length, area, text, x, y }));
      const on = (layer, type) => rows.filter((r) => r.layer === layer && r.type === type);

      // Layers: what a plan cuts by its class, what a section cuts on a layer of its own.
      const layers = drawing.model.layers.map((l) => l.name);
      for (const name of ['IfcWallStandardCase', 'IfcWallStandardCase-SECTION', 'IfcSlab-SECTION', 'IfcDoor', 'IfcWindow', 'ROOMS', 'LEVELS', 'DIMENSIONS', 'HATCH']) assert.ok(layers.includes(name), `${name} among ${layers.join(', ')}`);
      // Letters: the names as the model has them, a square metre as one sign.
      const words = (layer) => on(layer, 'TEXT').map((r) => r.text);
      for (const name of ['Küche', 'Schlafzimmer', 'Buero', 'Galerie']) assert.ok(words('ROOMS').some((w) => w.includes(name)), `${name} among ${words('ROOMS').join(', ')}`);
      assert.ok(words('TAGS').includes('Haustuer') && !words('TAGS').some((w) => /^[0-9A-F]{8}-/.test(w)), 'names, not ArchiCAD\'s ids: ' + words('TAGS').join(', '));
      // Rooms: each a closed line of the area its text says.
      const rooms = on('ROOMS', 'POLYLINE').map((r) => r.area / 1e6).sort((a, b) => a - b);
      const said = words('ROOMS').filter((w) => /m²$/.test(w)).map((w) => parseFloat(w.replace(',', '.'))).sort((a, b) => a - b);
      assert.equal(rooms.length, 7); assert.ok(rooms.every((a, i) => near(a, said[i], 0.06)), `${rooms.join(' ')} against ${said.join(' ')}`);
      // Heights: the upper storey 2.7 m over the ground, in its text and in the drawing.
      const level = (name) => on('LEVELS', 'TEXT').filter((r) => r.text.startsWith(name));
      assert.equal(level('Dachgeschoss').length, 6, 'in two sections and four elevations');
      for (const up of level('Dachgeschoss')) { assert.ok(/\+2,70$/.test(up.text), up.text); assert.ok(near(up.y - level('Erdgeschoss').filter((r) => r.x === up.x)[0].y, 2700, 1), `${up.y}`); }
      // Blocks: hatching and measures are one object each.
      assert.ok(on('HATCH', 'INSERT').length > 20 && on('HATCH', 'INSERT').every((r) => r.length > 0 && /^\S.* \((SOLID|\d+°(\/\d+°)*)\)$/.test(r.text)), 'hatching says its material and pattern: ' + on('HATCH', 'INSERT')[0].text); assert.ok(on('DIMENSIONS', 'DIMENSION').length > 50, 'measures');

      // Back to parts: each storey from its own plan, laid where the model has it.
      const [f, upper] = await findsOf(new Uint8Array(await blob.arrayBuffer()), ['Erdgeschoss', 'Dachgeschoss']);
      assert.equal(f.walls.length, ground('IfcWall'), JSON.stringify(f.walls.map((w) => [w.start, w.end, w.t])));
      assert.deepEqual(Array.from(new Set(f.walls.map((w) => w.t))).sort(), [0.24, 0.3], 'the inner and the outer walls\' thickness');
      const doors = f.openings.filter((o) => o.kind === 'door'); const windows = f.openings.filter((o) => o.kind === 'window');
      assert.equal(doors.length, ground('IfcDoor'), JSON.stringify(f.openings)); assert.equal(windows.length, ground('IfcWindow'), JSON.stringify(f.openings));
      assert.deepEqual(doors.filter((o) => !o.sure).map((o) => [o.width, o.why, o.operation]).sort((a, c) => a[0] - c[0]), [[1.01, ['noswing'], null], [2.01, ['sliding'], 'DOUBLE_DOOR_SLIDING']], 'the front door, whose type has no operation, and the terrace\'s that slides');
      assert.deepEqual(f.spaces.filter((r) => !r.off).map((r) => r.name).sort(), ['Bad', 'Buero', 'Flur', 'Küche', 'Schlafzimmer', 'Wohnen']);
      assert.deepEqual([upper.walls.length, upper.slabs.length, upper.spaces.map((r) => r.name)], [4, 0, ['Galerie']], 'the roof the plan cuts is no floor');
      const ends = (w) => [w.start, w.end].map((q) => q.map((v) => Math.round(v * 100) / 100).join(' ')).sort().join(' - ');
      assert.deepEqual(upper.walls.map((w) => [ends(w), w.t, w.why.join(), !!w.off]).sort(), [['0.15 0.15 - 0.15 9.85', 0.3, 'below', false], ['0.15 0.15 - 11.85 0.15', 0.3, 'low', true], ['0.15 9.85 - 11.85 9.85', 0.3, 'low', true], ['11.85 0.15 - 11.85 9.85', 0.3, 'below', false]],
        'the gables to the corners seen below the cut, and the low walls under the eaves, left out until their height is known');
      assert.ok(upper.walls.every((w) => [w.start, w.end].every((q) => q[0] > 0 && q[0] < 12 && q[1] > 0 && q[1] < 10)), 'over the ground floor, not beside it: ' + JSON.stringify(upper.walls.map((w) => [w.start, w.end])));
      return `${rows.length} objects, ${f.walls.length} walls, ${f.openings.length} openings, ${f.spaces.length} rooms`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
