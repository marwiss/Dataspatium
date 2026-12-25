// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * More forms of core 1.60.0: the row an assembly holds in Ändra (P-721, ui/bearbeta/array-fields), Plansymboler (P-552,
 * ui/bearbeta/symbol-tool) and the orthophoto on a terrain saved in the model (P-705, ui/bearbeta/terrain-photo).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const near = (a, b, tol) => Math.abs(a - b) <= tol;

  test('array fields: the number and the distance of a row and its rows become one step, which says when elements go', async (assert) => {
    await ai();
    const fields = D.require('ui/bearbeta/array-fields'); const w = D.require('ai/write-tools');
    const formOf = (array) => fields.create({ id: 40, array });
    const set = (form, key, value) => { const el = form.rows().find((r) => r.getAttribute('data-element-edit-array') === key); el.value = value; el.dispatchEvent(new Event('change')); };
    const row = { count: 3, step: [0, 1.5, 0], rows: { count: 1, step: null }, ids: ['a', 'b', 'c'] };
    assert.deepEqual([formOf(null).rows(), formOf({ note: 'no row' }).step()], [[], {}], 'no row, no fields');
    let f = formOf(row);
    assert.deepEqual(f.rows().map((r) => r.value), ['3', D.require('ui/i18n').formatNumber(1.5), '1', '']);
    for (const r of f.rows()) assert.ok(r.getAttribute('title'));
    assert.deepEqual(f.step(), {}, 'nothing changed, no step');
    set(f, 'count', '5'); set(f, 'countstep', '1,2');
    assert.deepEqual(f.step(), { args: { id: 40, count: 5, step: [0, 1.2, 0] }, removed: 0 });
    set(f, 'rows', '2');
    assert.ok(f.step().error, 'a second row needs its distance');
    set(f, 'rowsstep', '2');
    assert.deepEqual(f.step().args.rows, { count: 2, step: [-2, 0, 0] }, 'a new row at right angles to the first');
    f = formOf({ count: 4, step: [1, 0, 0], rows: { count: 3, step: [0, 2, 0] } });
    set(f, 'count', '2');
    assert.deepEqual(f.step(), { args: { id: 40, count: 2, confirm: true }, removed: 6 }, 'half the grid goes');
    // A row that is a group's: its name over the fields, and the step on the group.
    const g = formOf(Object.assign({}, row, { holder: { id: 77, name: 'Pelarrad' } }));
    assert.ok(g.rows()[0].getAttribute('data-element-edit-array-group') === '77' && g.rows()[0].textContent.includes('Pelarrad'));
    set(g, 'count', '4');
    assert.deepEqual(g.step(), { args: { id: 77, count: 4 }, removed: 0 });
    set(f, 'count', '1.5');
    assert.ok(f.step().error, 'a whole number');
    const cs = w.create('array'); const out = w.call(cs, 'edit_array', { id: 40, count: 2, confirm: true });
    assert.ok(out.ok, JSON.stringify(out));
  });

  test('plan symbols: the doors and windows clicked, or all when none is, get, redraw or lose their symbols', async (assert) => {
    await ai();
    const w = D.require('ai/write-tools'); const cs = w.create('symbols'); const state = { id: 7, typ: 'IfcDoor' };
    const view = { rayIfc: (x, y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => state.id, typeOf: () => state.typ, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, add: (name, args) => w.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel)); const last = () => { const { tool, ids, replace, remove } = cs.ops[cs.ops.length - 1]; return { tool, ids, replace, remove }; };
    const run = () => { const b = q('[data-model-tools-form="symbols.run"]'); (b.querySelector('button') || b).click(); };
    try {
      bar.use('symbols');
      run();
      assert.deepEqual([last().tool, last().ids || null], ['create_plan_symbols', null], 'all doors and windows');
      bar.tool.click(1, 1, {}); state.id = 8; bar.tool.click(2, 2, {});
      state.id = 9; state.typ = 'IfcWall'; bar.tool.click(3, 3, {});
      assert.ok(q('[data-model-tools-error]'), 'a wall has no symbol');
      const way = q('[data-model-tools-form="symbols.way"]'); way.value = 'replace'; way.dispatchEvent(new Event('change'));
      run();
      assert.deepEqual([last().ids, last().replace], [[7, 8], true]);
    } finally { bar.destroy(); bar.el.remove(); }
    // The 3D view does not say what an element is: the model does, and a beam is refused at the click (G445).
    const cs3 = w.create('symbols-3d'); const in3d = Object.assign({}, view); delete in3d.typeOf;
    const bar3 = D.require('ui/bearbeta/model-tools').create({ handle: () => in3d, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs3.ops, typeOf: (id) => (id === 9 ? 'IfcBeam' : 'IfcDoor'), add: (name, args) => w.call(cs3, name, args) });
    document.body.appendChild(bar3.el);
    try {
      bar3.use('symbols'); state.id = 9; bar3.tool.click(1, 1, {});
      assert.equal(bar3.el.querySelector('[data-model-tools-error]').textContent, D.require('ui/i18n').t('model.edit.turn.pick'));
      state.id = 7; bar3.tool.click(2, 2, {}); assert.ok(!bar3.el.querySelector('[data-model-tools-error]'), 'a door is taken');
    } finally { bar3.destroy(); bar3.el.remove(); }
  });

  test('terrain photo: where the picture lies in a model that is turned against the grid, a file name for it, and a step per terrain', async (assert) => {
    await ai(); await D.ensure(['kontrollera'], () => null);
    const geo = D.require('data/geo'); const photo = D.require('ui/bearbeta/terrain-photo'); const step = D.require('data/ifc-step');
    const turn = Math.PI / 6;
    const place = { toTM: (x, y) => [674000 + Math.cos(turn) * x - Math.sin(turn) * y, 6580000 + Math.sin(turn) * x + Math.cos(turn) * y] };
    const corner = (e, n) => { const ll = geo.swerefToWgs84(e, n, 3006); return [ll[1], ll[0]]; };
    const bounds = [corner(673980, 6580060), corner(674040, 6579990)];
    const e = photo.extentOf(place, [5, 5], bounds);
    assert.ok(near(e.width, 60, 0.02) && near(e.height, 70, 0.02) && near(e.rotation, -30, 0.01), JSON.stringify(e));
    const sw = place.toTM(e.origin[0], e.origin[1]);
    assert.ok(near(sw[0], 673980, 0.02) && near(sw[1], 6579990, 0.02), 'the lower left corner back in the grid: ' + JSON.stringify(sw));
    assert.equal(photo.fileName('Övre Ängen / hus_2'), 'ortofoto-ovre-angen-hus-2.jpg');
    assert.equal(photo.fileName('///'), 'ortofoto-modell.jpg');
    const real = step.terrains; const canvas = document.createElement('canvas'); canvas.width = 4; canvas.height = 4;
    try {
      step.terrains = async () => ({ terrains: [{ id: 12, name: 'Mark', points: [0, 0, 0, 9, 0, 0, 0, 9, 0], triangles: [0, 1, 2] }, { id: 13, name: null, points: [], triangles: [] }], unread: 0 });
      const got = await photo.saved(new Uint8Array(0), place, { image: canvas, bounds }, 'Tomten');
      assert.deepEqual([got.name, got.steps.length, got.steps[0].args.id, got.steps[0].args.image], ['ortofoto-tomten.jpg', 1, 12, 'ortofoto-tomten.jpg'], 'the terrain with a surface');
      assert.ok(got.blob && got.blob.type === 'image/jpeg', 'the picture as a file');
      const w = D.require('ai/write-tools'); const out = w.call(w.create('photo'), got.steps[0].tool, got.steps[0].args);
      assert.ok(out.ok, JSON.stringify(out));
    } finally { step.terrains = real; }
  });

  test('array fields with Python: the row of an assembly or a group is read from the file and changed, and another element has none', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops'); const made = [];
    const take = async (bytes, name) => { const ds = await D.require('io/import').run(new File([bytes], 'rad.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    const preview = async (id, steps) => { const cs = w.create(id); for (const [tool, args] of steps) { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); } const out = await ops.previewChangeset(id, w.toWheel(cs), { changesetId: cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings)); return out.bytes; };
    try {
      await bridge.start();
      const empty = (await bridge.runIfcNewModel('IFC4', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes;
      const bytes = await preview(await take(empty, 'Raden tom'), [
        ['create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', name: 'P', at: [1, 1], z: 0, shape: { profile: 'rectangle', x: 0.2, y: 0.2, depth: 2.7 } }],
        ['create_assembly', { ids: ['new-1'], name: 'Pelarrad', predefined_type: null, object_type: null, storey: null }],
        ['array_elements', { ids: ['new-1'], count: 3, dx: 1.5, dy: 0, dz: 0, assembly: 'new-2' }]]);
      const id = await take(bytes, 'Raden');
      const idOf = async (cls) => Number((await D.require('data/model').rowsOf(id, `select id from data where typ = '${cls}'`))[0].id);
      assert.equal((await ops.editInfoOf(id, await idOf('IfcColumn'))).array, null, 'a column holds no row');
      const holder = await idOf('IfcElementAssembly'); const info = await ops.editInfoOf(id, holder);
      assert.deepEqual([info.array.count, info.array.step, info.array.rows.count], [3, [1.5, 0, 0], 1]);
      const f = D.require('ui/bearbeta/array-fields').create({ id: holder, array: info.array });
      const el = f.rows()[0]; el.value = '5'; el.dispatchEvent(new Event('change'));
      const after = await preview(id, [['edit_array', f.step().args]]);
      const text = typeof after === 'string' ? after : new TextDecoder().decode(after);
      assert.equal((text.match(/=\s*IFCCOLUMN\(/g) || []).length, 5);
      // The same columns loose in a group: any of them shows the group's row, and the step changes the group.
      const loose = await take(await preview(await take(empty, 'Gruppen tom'), [
        ['create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', name: 'P', at: [1, 1], z: 0, shape: { profile: 'rectangle', x: 0.2, y: 0.2, depth: 2.7 } }],
        ['array_elements', { ids: ['new-1'], count: 3, dx: 1.5, dy: 0, dz: 0, assembly: null }],
        ['create_group', { ids: ['new-1', 'new-2', 'new-3'], name: 'Gruppen' }]]), 'Gruppen');
      const column = Number((await D.require('data/model').rowsOf(loose, "select id from data where typ = 'IfcColumn'"))[1].id);
      const own = (await ops.editInfoOf(loose, column)).array;
      assert.deepEqual([own.count, own.step, own.holder.name], [3, [1.5, 0, 0], 'Gruppen']);
      const g = D.require('ui/bearbeta/array-fields').create({ id: column, array: own }); const n = g.rows()[1]; n.value = '4'; n.dispatchEvent(new Event('change'));
      const more = new TextDecoder().decode(await preview(loose, [['edit_array', g.step().args]]));
      assert.equal((more.match(/=\s*IFCCOLUMN\(/g) || []).length, 4);
    } finally { for (const x of made) await D.require('data/datasets').remove(x).catch(() => null); }
    return 'ok';
  }, 240000);
})();
