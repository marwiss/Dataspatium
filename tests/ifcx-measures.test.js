// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the measures beside the triangles of an IFC5 model (P-2266, data/ifcx-measures, tier Experimentell): they go out of an IFC 4.3
 * file and back as they were, a saved model has them in a layer of their own with a sum over its triangles, a wall gets another height
 * as one change that can be undone, and nothing is changed when the measures are missing or do not go with the triangles. With Python
 * the core itself makes the wall longer, moves the window and puts in another.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const room = D.require('tests/fixtures/measured-room'); const other = D.require('tests/fixtures/measured-door'); const created = [];
  const WALL = '0Yc7cW9D1BhgyTrS0p1Law'; const NEXT = '0rdk9fFNXBOvplMoUJxPly'; const WINDOW = '1GqSdaXLHAbQzFspdIYKqC'; const SPACE = '14NqmFbFD2OOH1ponXtm1g'; const MESH = 'usd::usdgeom::mesh';
  const ready = async () => { await D.ensure(['ifcx', 'import', 'engines', 'model', 'step', 'export'], () => null); return { m: D.require('data/ifcx-measures'), s: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit'), uuid: D.require('data/ifc-step').uuidOf }; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); } }
  const bytesOf = () => new TextEncoder().encode(room.text());
  const DOORWALL = '24khhdehfCvB9e50xFqtNE'; const DOOR = '1UJpcj6rL3$Awtft02p_bB'; const BOW = '1Djx264yjC_PxS4XesrAef'; const ROOM = '3mSPkDUn184vUZwvjNZlpA';
  /** The room saved as an IFC5 graph. @returns {Promise<{id: string, saved: any}>} */
  async function saved(name, from = room) {
    await ready(); const ds = await D.require('io/import').run(new File([from.text()], 'rum.ifc'), { format: 'model' }, null, name); created.push(ds.id);
    const got = await D.require('data/ifcx-from-model').save(ds.id); created.push(got.meta.id);
    return { id: got.meta.id, saved: got };
  }
  /** The corners a part is drawn with, in the graph. */
  async function corners(id, guid) {
    const { s, uuid } = await ready(); const kids = (await s.held(id, { paths: [uuid(guid)], part: 'children' })).map((r) => JSON.parse(r.value));
    return (await s.held(id, { paths: kids, names: [MESH] })).flatMap((r) => JSON.parse(r.value).points);
  }
  const span = (points, i) => { const v = points.map((p) => p[i]); return [Math.min(...v), Math.max(...v)].map((x) => Math.round(x * 1000) / 1000); };
  const strongest = async (id) => { const { s } = await ready(); return (await s.layers(id)).slice().reverse()[0].id; };
  const why = async (fn) => { try { await fn(); return 'done'; } catch (err) { return err.why || err.code || err.message; } };
  /** In the core's place: the wall's body drawn to another height, all else as it was given. */
  function higher(bytes, guid, mm) {
    const lines = new Map(new TextDecoder().decode(bytes).split('\n').map((l) => /^#(\d+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
    const wall = Array.from(lines).find(([, l]) => l.startsWith(`IFCWALL('${guid}'`)); let hit = '';
    const go = (id) => { const l = lines.get(id) || ''; if (l.startsWith('IFCEXTRUDEDAREASOLID')) { hit = id; return; } for (const m of l.matchAll(/#(\d+)/g)) if (!hit) go(m[1]); };
    const refs = Array.from(wall[1].matchAll(/#(\d+)/g), (m) => m[1]); go(refs[refs.length - 1]);
    return new TextEncoder().encode(new TextDecoder().decode(bytes).split('\n').map((l) => (l.startsWith(`#${hit}=`) ? l.replace(/,[\d.]+\);$/, `,${mm}.);`) : l)).join('\n'));
  }
  const NONE = 'skipped: Python components not cached (open the page with ?python=1)';
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
  /** The bridge to Python with other answers while something is tried. */
  async function instead(answers, fn) {
    const { bridge } = D.require('data/python-bridge'); const own = Object.keys(answers).map((k) => [k, Object.getOwnPropertyDescriptor(bridge, k)]);
    Object.assign(bridge, answers);
    try { return await fn(); } finally { for (const [k, d] of own) if (d) Object.defineProperty(bridge, k, d); else delete bridge[k]; }
  }

  test('ifcx measures: what IFC 4.3 says of the parts\' shapes goes out of a file and back as it was', async (assert) => {
    const { m } = await ready(); const got = await m.measuresOf(bytesOf()); const by = new Map(got.items.map((x) => [x.guid, x.measures]));
    assert.deepEqual([got.tried, got.without, got.items.filter((x) => x.measures.Representation).length], [6, {}, 6], 'four walls, a window and a room');
    const wall = by.get(WALL); const solid = wall.Representation.Representations.find((r) => r.RepresentationIdentifier === 'Body').Items[0];
    assert.deepEqual([wall.type, solid.type, solid.Depth, solid.SweptArea.type], ['IfcWall', 'IfcExtrudedAreaSolid', 2700, 'IfcRectangleProfileDef'], 'IFC 4.3\'s own names and the file\'s own unit');
    assert.deepEqual([wall.HasOpenings[0].type, wall.HasOpenings[0].HasFillings, by.get(WINDOW).OverallWidth, by.get(WINDOW).FillsVoids.RelatingBuildingElement], ['IfcOpeningElement', [WINDOW], 1200, WALL]);
    assert.equal(by.get(wall.IsTypedBy).HasAssociations.MaterialLayers.length, 2, 'the type stands by itself, with its layers');
    const forms = D.require('engines/ifc-forms'); const back = await forms.run('measures-write', null, Object.assign(forms.info('x.ifc'), { items: got.items }), undefined, D.require('engines/ifc-measures-worker'));
    const again = await m.measuresOf(back.bytes); const sorted = (l) => l.map((x) => JSON.stringify([x.guid, x.measures])).sort();
    assert.deepEqual(sorted(again.items), sorted(got.items), 'the same once more');
    return 'ok';
  }, 60000);

  test('ifcx measures: a saved model has them in a layer of its own, with a sum over the triangles', async (assert) => {
    const { m, s, uuid } = await ready(); const { id, saved: got } = await saved('Rummet');
    assert.equal(got.measured, 6); const layers = await s.layers(id); const [row] = await s.held(id, { paths: [uuid(WALL)], names: [m.KEY] });
    assert.ok(layers[1].change.file.includes(D.t('ifcxgraph.measures.layer')) && layers[1].nr === row.layer, 'right over the base: ' + layers.map((l) => l.change.file).join(', '));
    assert.ok(/^sha256:[0-9a-f]{64}$/.test(JSON.parse(row.value).sum), row.value.slice(0, 90));
    const g = await m.gather(id, uuid(WINDOW)); assert.deepEqual([g.host.guid, g.outside.length, Array.from(g.items.values()).filter((x) => x.sum).length], [WALL, 0, 6], 'the window\'s wall and all that stands by it');
    // The room is drawn, but not seen until a view shows the rooms: the picture is without it, and it is told of apart.
    assert.deepEqual([span(await corners(id, SPACE), 2), g.bare], [[1.5, 4.2], 0]); const kids = (await s.held(id, { paths: [uuid(SPACE)], part: 'children' })).map((r) => JSON.parse(r.value));
    assert.deepEqual((await s.held(id, { paths: kids, names: ['usd::usdgeom::visibility'] })).map((r) => JSON.parse(r.value)), [{ visibility: 'invisible' }]);
    const drawn = await s.shapes(id); const number = drawn.elements.find((e) => e[1] === uuid(SPACE))[0];
    assert.deepEqual(drawn.rooms.map((r) => r.id), [number]); assert.deepEqual([Math.min(...drawn.rooms[0].pos.filter((_v, i) => i % 3 === 2)), drawn.rooms[0].ix.length % 3], [1.5, 0]);
    // The other layers are as they would be without it.
    assert.ok(layers.every((l, i) => i === 1 || !new RegExp(m.KEY).test(l.change.file)));
    return 'ok';
  }, 90000);

  test('ifcx measures: another height is one change of the wall alone, and Ångra takes it back', async (assert) => {
    const { m, s, edit, uuid } = await ready(); const { id } = await saved('Höjden'); const layer = await strongest(id); const path = uuid(WALL);
    assert.deepEqual(span(await corners(id, WALL), 2), [1.5, 4.2]); const n = (await s.receipts(id)).length; let step = null;
    const got = await instead({ runIfcChangeset: async (steps, bytes) => { step = steps[0]; return { bytes: higher(bytes, WALL, 3100), info: {}, log: [] }; } }, () => m.change(id, layer, path, [m.stepOf({ guid: WALL, height: 2.7, start: [0, 0], end: [6, 0] }, { height: 3.1, length: 6 })]));
    assert.deepEqual(step, { tool: 'edit_element', id: WALL, height: 3.1 }, 'only what is new is asked of the core');
    assert.deepEqual([got.version, got.names, got.added, got.left, got.overruled], [n + 1, ['Vägg 1'], [], [], []]);
    assert.deepEqual([span(await corners(id, WALL), 2), span(await corners(id, NEXT), 2)], [[1.5, 4.6], [1.5, 4.2]]);
    const now = JSON.parse((await s.held(id, { paths: [path], names: [m.KEY] }))[0].value); assert.equal(now.measures.Representation.Representations.find((r) => r.RepresentationIdentifier === 'Body').Items[0].Depth, 3100);
    assert.equal((await m.gather(id, path)).target.sum, now.sum, 'the new sum goes with the new triangles');
    const { engine } = await datasets.ensureOpen(id); const paths = (await engine.exec(`select distinct path from _opinions where change = ${got.version}`))[0].values.map((r) => r[0]);
    const kids = (await s.held(id, { paths: [path], part: 'children' })).map((r) => JSON.parse(r.value)); assert.ok(paths.every((p) => p === path || kids.includes(p)), 'no other part is spoken of: ' + paths.join(', '));
    await edit.undo(id, got.version); assert.deepEqual(span(await corners(id, WALL), 2), [1.5, 4.2]); await m.gather(id, path);
    return 'ok';
  }, 120000);

  test('ifcx measures: without measures that go with the triangles nothing is changed, and why is said', async (assert) => {
    const { m, s, edit, uuid } = await ready(); const { id } = await saved('Nekad'); const layer = await strongest(id); const path = uuid(WALL);
    const run = (to, at = path) => instead({ runIfcChangeset: async (_s, bytes) => ({ bytes: higher(bytes, WALL, 3100), info: {}, log: [] }) }, () => why(() => m.change(id, to, at, [{ tool: 'edit_element', id: WALL, height: 3.1 }])));
    const versions = async () => (await s.receipts(id)).length; let n = await versions();
    assert.equal(await run((await s.layers(id))[0].id), 'stronger', 'the base lies under the layer that has the wall');
    // The triangles changed by somebody who knows nothing of the measures.
    const [kid] = (await s.held(id, { paths: [path], part: 'children' })).map((r) => JSON.parse(r.value)); const mesh = JSON.parse((await s.held(id, { paths: [kid], names: [MESH] }))[0].value);
    const other = Object.assign({}, mesh, { points: mesh.points.map((p) => [p[0], p[1], p[2] > 4 ? p[2] + 0.3 : p[2]]) }); const made = await edit.set(id, layer, kid, MESH, other); n = await versions();
    assert.deepEqual([await run(layer), await versions()], ['sum', n]); assert.equal(await run(layer, uuid(WINDOW)), 'sum', 'nor what stands in it'); assert.equal(await run(layer, uuid(NEXT)), 'sum', 'nor what is joined to it');
    // With a sum that somebody wrote, the measures still draw another shape.
    const held = JSON.parse((await s.held(id, { paths: [path], names: [m.KEY] }))[0].value); const forged = await edit.set(id, layer, path, m.KEY, Object.assign({}, held, { sum: await m.sumOf([other]) }));
    assert.equal(await run(layer), 'drawn'); await edit.undo(id, forged.version); await edit.undo(id, made.version); await m.gather(id, path);
    // One without measures.
    const gone = await edit.set(id, layer, path, m.KEY, null); n = await versions(); assert.deepEqual([await run(layer), await run(layer, uuid(NEXT)), await versions()], ['none', 'none', n]); await edit.undo(id, gone.version);
    // A wall moved by itself.
    await edit.set(id, layer, uuid(NEXT), 'usd::xformop', { transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 0, 1]] }); assert.equal(await run(layer), 'moved');
    for (const k of ['none', 'sum', 'drawn', 'moved', 'stronger']) assert.ok(!D.t('ifcxgraph.measures.err.' + k, { name: 'x', layer: 'y' }).startsWith('ifcxgraph.'), k);
    return 'ok';
  }, 180000);

  test('ifcx measures: Ändra mått in the graph view shows the measures and gives the wall its new height', async (assert) => {
    const { s, uuid } = await ready(); const { id } = await saved('Verktyget'); const path = uuid(WALL); const t = D.t;
    const root = document.createElement('div'); root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`; document.body.appendChild(root);
    const answers = { runIfcParameters: async () => [{ kind: 'wall', start: [0, 0], end: [6, 0], height: 2.7, thickness: 0.25 }], runIfcChangeset: async (_s, bytes) => ({ bytes: higher(bytes, WALL, 3100), info: {}, log: [] }) };
    try {
      await instead(answers, async () => {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root); const show = async (at) => { const [x] = await D.require('data/graph').nodes(id, { ids: [at] }); shell.store.set({ selectedId: id, openNode: { datasetId: id, id: at, data: { id: at, namn: x.name, etikett: x.label, egenskaper: x.properties } } }); shell.activate('bearbeta'); };
        await show(path); const tool = (k) => /** @type {any} */ (root.querySelector(`[data-ifcx-tool="${k}"]`));
        await waitFor(() => tool('measures') && !tool('measures').disabled && root.querySelector('.dm-graph-view canvas') && !root.querySelector('.dm-right dm-progress'), 30000, 'the tool');
        assert.ok(!tool('window').disabled, 'a window can go in a wall');
        const dialog = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop()); const field = (k) => dialog().querySelector(`[data-ifcx-edit-field="${k}"]`);
        const ok = () => { const b = dialog().querySelector('dm-button[variant="primary"]'); (b.querySelector('button') || b).click(); };
        const b = tool('measures'); (b.querySelector('button') || b).click(); await waitFor(() => dialog() && field('height'), 60000, 'the form');
        assert.ok(dialog().querySelector('[data-ifcx-measures-stay]'), 'what does not follow is said first');
        assert.deepEqual([field('length').value, field('height').value], ['6', D.require('ui/i18n').formatNumber(2.7)]);
        field('height').value = 'hög'; ok(); await wait(50); assert.equal(dialog() && field('height').error, t('ifcxgraph.measures.err.number'));
        const n = (await s.receipts(id)).length; field('height').value = '3,1'; ok();
        await waitFor(async () => (await s.receipts(id)).length > n, 60000, 'the change'); assert.deepEqual(span(await corners(id, WALL), 2), [1.5, 4.6]);
        await waitFor(() => tool('undo') && !tool('undo').disabled, 20000, 'Ångra');
      });
      return 'ok';
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); }
  }, 180000);

  test('ifcx measures with Python: the core makes the wall longer with its corners, moves the window and puts in another', async (assert) => {
    if (!(await python())) return NONE;
    const { m, s, uuid } = await ready(); await D.require('data/python-bridge').bridge.start(); const { id } = await saved('Kärnan'); const layer = await strongest(id);
    const wall = await m.read(id, uuid(WALL)); assert.deepEqual([wall.kind, wall.height, wall.start.map(Math.round), wall.end.map(Math.round)], ['wall', 2.7, [0, 0], [6, 0]]);
    const taller = await m.change(id, layer, uuid(WALL), [m.stepOf(wall, { height: 3 })]); assert.ok(taller.names.includes('Vägg 1'), taller.names.join(', '));
    assert.deepEqual(span(await corners(id, WALL), 2), [1.5, 4.5]);
    const longer = await m.change(id, layer, uuid(WALL), [m.stepOf(await m.read(id, uuid(WALL)), { length: 7.5 })]); const [, x] = span(await corners(id, WALL), 0); assert.ok(Math.abs(x - 7.5) < 0.3, `the wall ends at ${x}: ${longer.names.join(', ')}`);
    const win = await m.read(id, uuid(WINDOW)); assert.deepEqual([win.kind, win.width, win.height, win.sill, win.offset], ['opening', 1.2, 1.2, 0.9, 1]);
    const at = span(await corners(id, WINDOW), 0)[0]; await m.change(id, layer, uuid(WINDOW), [m.stepOf(win, { offset: 3, sill: 0.8 })]);
    assert.ok(Math.abs(span(await corners(id, WINDOW), 0)[0] - at - 2) < 0.005 && Math.abs(span(await corners(id, WINDOW), 2)[0] - 2.3) < 0.06, 'two metres along and one decimetre down');
    const more = await m.change(id, layer, uuid(WALL), [m.stepOf(await m.read(id, uuid(WALL)), { window: { offset: 5, width: 1, height: 1.2, sill: 0.9 } })]); assert.equal(more.added.length, 1);
    const again = await m.read(id, more.added[0]); assert.deepEqual([again.kind, again.width, again.offset], ['opening', 1, 5], 'the new window has its measures too');
    assert.equal((await s.parents(id, more.added[0])).length, 1, 'and hangs in the model');
    return 'ok';
  }, 600000);

  test('ifcx measures: the rooms are hidden in 3D until Visa rummen shows them', async (assert) => {
    await ready(); const { id } = await saved('Rummen i 3D'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-graph-view canvas'), 30000, 'the graph'); assert.ok(!root.querySelector('[data-graph-rooms]'), 'not in the graph');
      root.querySelector('.dm-center [data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'graph:3d' } }));
      const said = () => { const e = root.querySelector('.dm-right .dm-error'); return e && e.textContent; }; const rooms = () => { const c = root.querySelector('[data-ifcx-3d] [data-model-rooms]'); return c && c.getAttribute('data-model-rooms'); };
      await waitFor(() => rooms() === '1 hidden 0' || said(), 30000, 'the room there and hidden'); if (said()) return 'no WebGL here: ' + said();
      const press = () => { const b = /** @type {any} */ (root.querySelector('[data-graph-rooms]')); (b.querySelector('button') || b).click(); return b.getAttribute('pressed'); };
      assert.deepEqual([press(), rooms(), press(), rooms()], ['true', '1 fill 1', 'false', '1 hidden 0']);
      return 'ok';
    } finally { root.remove(); }
  }, 120000);

  test('ifcx measures: the steps for a wall that is moved sideways, also with another height', async (assert) => {
    const { m } = await ready(); const now = { guid: 'a', height: 2.7, start: [0, 0], end: [6, 0] }; const move = { tool: 'transform_elements', ids: ['a'], dx: 0, dy: -0.5, dz: 0, follow: true };
    assert.deepEqual(m.stepsOf(now, { length: 6, height: 2.7, side: -0.5 }).map((x) => JSON.stringify(x).replace('-0,', '0,')), [JSON.stringify(move)]);
    assert.deepEqual(m.stepsOf(now, { height: 3, side: -0.5 }).map((x) => x.tool), ['edit_element', 'transform_elements']);
    assert.equal(await why(async () => m.stepsOf(now, { length: 6, height: 2.7, side: 0 })), 'same'); assert.equal(await why(async () => m.stepsOf(Object.assign({ through: [3, 1] }, now), { side: 1 })), 'straight');
    return 'ok';
  });

  test('ifcx measures with Python: a wall moved sideways takes the walls that meet it and the room along, with the room\'s area and volume', async (assert) => {
    if (!(await python())) return NONE;
    const { m, s, edit, uuid } = await ready(); await D.require('data/python-bridge').bridge.start(); const { id } = await saved('Rummet följer'); const layer = await strongest(id);
    const areas = async () => { const { engine } = await datasets.ensureOpen(id); const [r] = await engine.exec('select egenskaper from data where id = ?', [uuid(SPACE)]); const p = JSON.parse(r.values[0][0]); const of = (n) => Object.keys(p).filter((k) => k.endsWith('::' + n)).map((k) => Math.round(p[k] * 1000) / 1000)[0]; return [of('NetFloorArea'), of('NetVolume')]; };
    const was = [await areas(), span(await corners(id, SPACE), 1)]; assert.deepEqual(was[0], [21.563, 58.219]);
    const got = await m.change(id, layer, uuid(WALL), m.stepsOf(await m.read(id, uuid(WALL)), { side: -0.5 }));
    assert.deepEqual([got.left, got.bare, got.names.includes('Vägg 1'), got.names.includes('Room 1')], [[], 0, true, true], got.names.join(', '));
    const [low, high] = span(await corners(id, SPACE), 1); assert.ok(Math.abs(low - (was[1][0] - 0.5)) < 0.005 && high === was[1][1], `the room now reaches ${low}`); assert.deepEqual(await areas(), [24.438, 65.981]);
    assert.equal(Array.from((await m.gather(id, uuid(WALL))).items.values()).filter((x) => x.sum).length, 6, 'and all of them can be changed again');
    await edit.undo(id, got.version); assert.deepEqual([await areas(), span(await corners(id, SPACE), 1)], was);
    return `moved: ${got.names.join(', ')}`;
  }, 600000);

  test('ifcx measures with Python: a door gets another size and place, and a curved wall another height, from Ändra mått (P-2290)', async (assert) => {
    if (!(await python())) return NONE;
    const { m, s, uuid } = await ready(); await D.require('data/python-bridge').bridge.start(); const { id, saved: got } = await saved('Dörren', other); assert.equal(got.measured, 7, 'five walls, a door and a room');
    const root = document.createElement('div'); root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      const dialog = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop()); const field = (k) => dialog().querySelector(`[data-ifcx-edit-field="${k}"]`); const tool = () => /** @type {any} */ (root.querySelector('[data-ifcx-tool="measures"]'));
      const open = async (guid) => {
        const [x] = await D.require('data/graph').nodes(id, { ids: [uuid(guid)] }); shell.store.set({ selectedId: id, openNode: { datasetId: id, id: x.id, data: { id: x.id, namn: x.name, etikett: x.label, egenskaper: x.properties } } }); shell.activate('bearbeta');
        await waitFor(() => root.querySelector('.dm-right') && root.querySelector('.dm-right').textContent.includes(x.name) && tool() && !tool().disabled && !root.querySelector('.dm-right dm-progress'), 30000, 'the tools for ' + x.name);
        const b = tool(); (b.querySelector('button') || b).click(); await waitFor(() => dialog() && field('height'), 120000, 'the form');
        return Array.from(dialog().querySelectorAll('[data-ifcx-edit-field]')).map((f) => f.getAttribute('data-ifcx-edit-field')).filter((k) => k !== 'message');
      };
      const save = async () => { const n = (await s.receipts(id)).length; const b = dialog().querySelector('dm-button[variant="primary"]'); (b.querySelector('button') || b).click(); await waitFor(async () => (await s.receipts(id)).length === n + 1, 120000, 'the change'); };
      const was = [span(await corners(id, DOOR), 1), span(await corners(id, DOORWALL), 2)];
      assert.deepEqual(await open(DOOR), ['width', 'height', 'sill', 'offset']); assert.deepEqual([field('width').value, field('offset').value], [D.require('ui/i18n').formatNumber(0.9), '1']);
      field('width').value = '1'; field('height').value = '2,2'; field('offset').value = '2'; await save();
      const now = span(await corners(id, DOOR), 1); assert.ok(Math.abs(now[0] - was[0][0] - 1) < 0.02 && Math.abs(now[1] - was[0][1] - 1.1) < 0.02, `the door from ${was[0]} to ${now}`); assert.deepEqual(span(await corners(id, DOORWALL), 2), was[1]);
      const door = await m.read(id, uuid(DOOR)); assert.deepEqual([door.width, door.height, door.offset], [1, 2.2, 2]);
      const bent = span(await corners(id, BOW), 1);
      assert.deepEqual(await open(BOW), ['height'], 'a curved wall only gets another height'); field('height').value = '3,2'; await save();
      assert.deepEqual([span(await corners(id, BOW), 2), span(await corners(id, BOW), 1), span(await corners(id, ROOM), 2)], [[0, 3.2], bent, [0, 2.7]]);
      return 'ok';
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); }
  }, 600000);

  test('ifcx measures: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
