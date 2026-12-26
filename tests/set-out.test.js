// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the setting-out points (P-430, data/set-out and its dialog): corners of outlines and centres of round ones, the crossings of
 * straight and round grid axes, points that fall together, the coordinates on the map, the DXF, and a table and a CSV from the dialog.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.t;
  const load = () => D.ensure(['kontrollera'], () => D.require('data/set-out'));
  const round = (r, n) => Array.from({ length: n }, (_, i) => [5 + r * Math.cos(2 * Math.PI * i / n), 5 + r * Math.sin(2 * Math.PI * i / n)]);
  /** Two storeys 3 m apart, turned a quarter about (100, 50), a building's grid on both. */
  const grids = [{ id: 9, guid: 'G', tag: 'A', pts: [[0, -1], [0, 6]] }, { id: 9, guid: 'G', tag: 'B', pts: [[4, -1], [4, 6]] }, { id: 9, guid: 'G', tag: '1', pts: [[-1, 0], [6, 0]] }];
  const storey = (name, z, outlines) => ({ name, frame: { origin: [100, 50, z], angle: Math.PI / 2 }, outlines, grids });
  const PLAN = { storeys: [
    storey('Plan 1', 0, [{ id: 1, guid: 'a', type: 'IfcFooting', name: 'F10', rings: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }, { id: 2, guid: 'b', type: 'IfcFooting', name: 'F2', rings: [[[1, 0], [2, 0], [2, 1], [1, 1]]] },
      { id: 3, guid: 'c', type: 'IfcColumn', name: 'P1', rings: [round(0.2, 24)] }]),
    storey('Plan 2', 3, [{ id: 4, guid: 'd', type: 'IfcWallStandardCase', name: 'V1', rings: [[[0, 0], [4, 0], [4, 0.2], [0, 0.2], [0, 0]]] }])] };

  test('set-out: corners once where elements meet, a round one by its centre, the grid\'s crossings once, numbered by storey and name (P-430)', async (assert) => {
    const setOut = await load();
    const feet = setOut.pointsOf(PLAN, { cls: 'IfcFooting', grid: true, prefix: 'P' });
    assert.deepEqual(feet.points.map((p) => [p.no, p.kind, p.name]), [['P1', 'corner', 'F2'], ['P2', 'corner', 'F2'], ['P3', 'corner', 'F10'], ['P4', 'corner', 'F10'], ['P5', 'corner', 'F10, F2'], ['P6', 'corner', 'F10, F2'], ['P7', 'grid', 'A/1'], ['P8', 'grid', 'B/1']]);
    assert.deepEqual(feet.points[7].at, [100, 54, 0], 'the storey\'s plane turned and moved into the project');
    const round1 = setOut.pointsOf(PLAN, { ids: [3, 77], grid: false });
    assert.deepEqual([round1.points.length, round1.points[0].kind, round1.points[0].at, round1.without], [1, 'centre', [95, 55, 0], 1]);
    const wall = setOut.pointsOf(PLAN, { cls: 'IfcWall', grid: false, storey: 'Plan 2' });
    assert.deepEqual([wall.points.length, wall.points[0].at[2]], [4, 3]);
    assert.equal(setOut.pointsOf(PLAN, { cls: 'IfcWall', grid: false, storey: 'Plan 1' }).points.length, 0);
    return 'ok';
  });

  test('set-out: an axis crosses a round one on its circle, and parallel ones not at all', async (assert) => {
    const setOut = await load();
    const arc = { arc: { center: [0, 0], radius: 5 }, pts: Array.from({ length: 73 }, (_, i) => [5 * Math.cos(i * Math.PI / 36), 5 * Math.sin(i * Math.PI / 36)]) };
    const got = setOut.crossings({ pts: [[-9, 0.1], [9, 0.1]] }, arc).sort((a, b) => a[0] - b[0]);
    assert.equal(got.length, 2);
    for (const p of got) assert.ok(Math.abs(Math.hypot(p[0], p[1]) - 5) < 1e-9 && Math.abs(p[1] - 0.1) < 1e-9, JSON.stringify(p));
    assert.deepEqual(setOut.crossings({ pts: [[0, 0], [1, 0]] }, { pts: [[0, 1], [1, 1]] }), []);
    return 'ok';
  });

  test('set-out: on the map each point has its northing, easting and height, a geometry the map reads, and a DXF with x east', async (assert) => {
    const setOut = await load();
    const { points } = setOut.pointsOf(PLAN, { cls: '', grid: true });
    const place = { crs: 'EPSG:3006', eastings: 600000, northings: 6600000, height: 12.5, rotation: 90, scale: 1, scaleZ: 1 };
    const table = setOut.tableOf(points, place, t);
    const at = (name) => table.columns.findIndex((c) => c.name === name);
    // The point (100, 54) turned a quarter lies 54 m west and 100 m north of the origin.
    const last = table.rows[1];
    assert.deepEqual([last[at('nord')], last[at('ost')], last[at('hojd')], last[at('x')]], [6600100, 599946, 12.5, 100]);
    assert.deepEqual(D.require('data/geo').parseGeometry(last[at('geometry')]).coordinates, [599946, 6600100]);
    assert.equal(last[at('geometry')], 'POINT Z (599946 6600100 12.5)', 'the height is in the geometry; the map reads it in plan');
    const dxf = new TextDecoder('latin1').decode(setOut.dxfOf(points, table, 'Hus').bytes);
    assert.ok(/EPSG:3006/.test(dxf) && (dxf.match(/\r?\nPOINT\r?\n/g) || []).length === 2 && /\r?\n10\r?\n599946(\.0*)?\r?\n20\r?\n6600100/.test(dxf), dxf.slice(0, 400));
    const own = setOut.tableOf(points, null, t);
    assert.ok(!own.columns.some((c) => ['nord', 'geometry'].includes(c.name)) && own.rows[1].length === own.columns.length, 'without a place: the model\'s own');
    return 'ok';
  });

  test('set-out: points measured in are read by their number, north and east told apart, and what is outside the tolerance is told', async (assert) => {
    await load();
    const back = D.require('data/set-out-measured');
    const cols = (...names) => names.map((name) => ({ name }));
    assert.equal(back.columnsOf(cols('id', 'text')), null, 'no list of points');
    assert.deepEqual([back.columnsOf(cols('id', 'Punkt', 'N', 'E', 'H')).no, back.columnsOf(cols('nr', 'x', 'y')).named], [1, false]);
    const german = back.columnsOf(cols('Punkt-Nr.', 'Rechtswert', 'Hochwert', 'Höhe')); assert.deepEqual([german.no, german.a, german.b, german.z, german.named], [0, 1, 2, 3, true], 'a German list');
    const points = [1, 2, 3].map((n) => ({ no: 'P' + n, name: 'Pelare', storey: 'Plan 1', at: [n, 0, 0] }));
    const mapped = [[6600000, 600000, 10], [6600005, 600000, 10], [6600005, 600004, 10]];
    // A surveyor's list: x is north, a decimal comma, the second point 12 mm off and the third not measured.
    const got = back.compare(points, mapped, { columns: cols('Punkt', 'X', 'Y', 'Z'), rows: [['p1', '6600000,003', '600000,004', '10,002'], ['P2', 6600005.012, 600000, null], ['X9', 1, 2, 3]] }, 10);
    assert.deepEqual([got.swapped, got.without, got.unknown, got.outside], [true, 1, 1, 1]);
    assert.deepEqual(got.rows.map((r) => [r.no, r.plan, r.ok]), [['P1', 5, true], ['P2', 12, false]]);
    assert.deepEqual(got.rows[0].off, [4, 3, 2], 'east, north and height');
    const table = back.tableOf(got, { mapped }, t);
    assert.ok(table.rows.every((r) => r.length === table.columns.length) && table.rows[1][8] === null, JSON.stringify(table.rows[1]));
    assert.deepEqual(back.compare(points, null, { columns: cols('nr', 'x', 'y', 'z'), rows: [['P2', 2, 0.02, 0]] }, 10).rows.map((r) => [r.off, r.ok]), [[[0, 20, 0], false]], 'in the model\'s own coordinates');
    return 'ok';
  });

  test('set-out: the dialog makes a dataset or a CSV of a model\'s walls', async (assert) => {
    await load();
    const datasets = D.require('data/datasets'); const overlays = D.require('ui/overlays'); const files = D.require('platform/files');
    const view = D.require('ui/bearbeta/set-out');
    const ask = overlays.dialog.open; const download = files.download; const made = []; const got = [];
    try {
      const m = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText()], 'utsattning.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Utsättningsprov');
      made.push(m.id);
      let form = 'table'; let shown = ''; let list = '';
      overlays.dialog.open = async (o) => {
        document.body.appendChild(o.body);
        const pick = (key, v) => { const el = /** @type {any} */ (o.body.querySelector(`dm-select[data-set-out="${key}"]`)); el.value = v; el.dispatchEvent(new Event('change')); };
        pick('from', 'IfcWall'); pick('form', form);
        if (list) { for (let i = 0; i < 300 && !o.body.querySelector('dm-select[data-set-out="list"]'); i++) await new Promise((r) => setTimeout(r, 30)); pick('list', list); }
        shown = o.body.querySelector('[data-set-out-count]').getAttribute('data-set-out-count'); o.body.remove();
        return true;
      };
      files.download = (blob, name) => { got.push({ blob, name }); };
      const ctx = { store: { set: () => {} }, shell: { activate: () => {} } };
      const meta = await view.open(ctx, m, []);
      made.push(meta.id);
      assert.ok(Number(shown) >= 4 && meta.rowCount === Number(shown), `${shown} points, ${meta.rowCount} rows`);
      assert.equal((await datasets.columns(meta.id))[0].label, t('setout.col.punkt'));
      form = 'csv';
      await view.open(ctx, m, []);
      const text = await got[0].blob.text();
      assert.ok(/\.csv$/.test(got[0].name) && text.includes(t('setout.col.x')) && text.trim().split(/\r?\n/).length === meta.rowCount + 1, text.slice(0, 200));
      // The points as they were measured in: the CSV's own, the first moved 30 mm.
      const all = await D.require('data/set-out-measured').read(meta.id);
      const at = (name) => all.columns.findIndex((c) => c.name === name);
      const measured = await datasets.create({ name: 'Inmätt', columns: [{ name: 'Punkt', type: 'text' }, { name: 'x', type: 'number' }, { name: 'y', type: 'number' }, { name: 'z', type: 'number' }], rows: all.rows.map((r, i) => [r[at('punkt')], r[at('x')] + (i ? 0 : 0.03), r[at('y')], r[at('z')]]) });
      made.push(measured.id);
      form = 'back'; list = measured.id;
      const compared = await view.open(ctx, m, []);
      made.push(compared.id);
      assert.equal(compared.rowCount, meta.rowCount);
      assert.ok(compared.description.includes(t('setout.back.said', { n: meta.rowCount, outside: 1, mm: '10' })), compared.description);
      return `${meta.rowCount} points`;
    } finally { overlays.dialog.open = ask; files.download = download; for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
