// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the shapes of an IFC5 model straight out of its graph (data/ifcx-store shapes, P-803): the meshes stand where the transforms
 * above them put them, a window has its type's shape, what is cut away and what is hidden is not drawn, and the measures are those of
 * the way by IFC 4.3 (engines/ifcx) where the checkout has its reader. In Bearbeta the shapes are a part beside the graph, with the
 * same choice; the panel turns layers off and on and moves them, and says who says what (P-802). The house is written for these tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const store = () => D.ensure(['ifcx'], () => D.require('data/ifcx-store'));
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const [P, S, B, ST, W, WB, V, T, TB, TV, F1, F2, R, RB, O, OB] = Array.from({ length: 16 }, (_x, i) => uuid(i + 1));
  const MESH = 'usd::usdgeom::mesh'; const PAINT = 'bsi::ifc::presentation::diffuseColor'; const FIRE = 'bsi::ifc::prop::FireRating';
  const cls = (code, more) => Object.assign({ 'bsi::ifc::class': { code } }, more);
  const at = (x, y, z) => ({ 'usd::xformop': { transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [x, y, z, 1]] } });
  const box = (x0, y0, z0, x1, y1, z1) => ({ points: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    faceVertexIndices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  /** A wall 4 m long at x = 10 on a storey 3 m up, with two windows of one type, the wall's opening, and a room. */
  const HOUSE = { id: 'hus', data: [
    { path: P, children: { Tomt: S }, attributes: cls('IfcProject') }, { path: S, children: { Hus: B }, attributes: cls('IfcSite') }, { path: B, children: { Plan1: ST }, attributes: cls('IfcBuilding') },
    { path: ST, children: { Vagg: W, Rum: R }, attributes: cls('IfcBuildingStorey', at(0, 0, 3)) },
    { path: W, children: { Kropp: WB, F1, F2, Hal: O }, attributes: cls('IfcWall', Object.assign(at(10, 0, 0), { 'bsi::ifc::prop::Name': 'Yttervägg', [FIRE]: 'EI30' })) },
    { path: WB, attributes: { [MESH]: box(0, 0, 0, 4, 0.2, 2.5), [PAINT]: [0.5, 0.5, 0.5] } },
    { path: T, children: { Karm: TB, Void: TV }, attributes: cls('IfcWindowType', { [PAINT]: [0.2, 0.4, 0.6], 'bsi::ifc::presentation::opacity': 0.5 }) },
    { path: TB, attributes: { [MESH]: box(0, 0, 0, 1, 0.1, 1) } }, { path: TV, attributes: { [MESH]: box(0, -1, 0, 1, 1, 1), 'usd::usdgeom::visibility': { visibility: 'invisible' } } },
    { path: F1, inherits: { windowType: T }, attributes: cls('IfcWindow', at(0.5, 0, 1)) }, { path: F2, inherits: { windowType: T }, attributes: cls('IfcWindow', at(2.5, 0, 1)) },
    { path: O, children: { Kropp: OB }, attributes: cls('IfcOpeningElement') }, { path: OB, attributes: { [MESH]: box(3.6, 0, 0, 3.9, 0.2, 2) } },
    { path: R, children: { Kropp: RB }, attributes: cls('IfcSpace') }, { path: RB, attributes: { [MESH]: box(10, 1, 0, 14, 5, 2.5) } },
  ] };
  /** The fire engineer's layer: another class for the wall, and the first window taken away. */
  const FIRES = { id: 'brand', data: [{ path: W, children: { F1: null }, attributes: { [FIRE]: 'EI60', 'bsi::ifc::prop::Kommentar': 'Kontrollerad' } }] };
  const textOf = (layer) => JSON.stringify({ header: { id: layer.id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'u-1', timestamp: '2026-12-23T10:02:00Z' }, imports: [], schemas: {}, data: layer.data });
  async function house(name, layers = [HOUSE]) {
    const importer = await D.ensure(['ifcx'], () => D.require('io/importers/ifcx-graph'));
    const files = layers.map((l) => new File([textOf(l)], l.id + '.ifcx'));
    const meta = await importer.importFile(files.length > 1 ? (await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'))).join(files) : files[0], {}, name);
    created.push(meta.id);
    return meta;
  }
  async function send(s, id, data) {
    const all = await s.receipts(id); const base = all[all.length - 1];
    return s.addChange(id, JSON.stringify({ form: 'dataregium-ifcx-change/1', layer: 'hus', base: { version: base.version, chain: base.chain }, ifcx: { header: { ifcxVersion: 'ifcx_alpha', author: 'u-12' }, data } }));
  }
  const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-4);
  /** The meshes the 3D view is given, by path: volume and box. */
  async function measured(shapes) {
    const gltf = D.has('engines/gltf') ? D.require('engines/gltf') : await D.ensure(['families'], () => D.require('engines/gltf'));
    const read = await gltf.meshes(shapes.glb);
    return { read, by: new Map(read.stats.map((x) => [shapes.elements[x[0] - 1][1], { volume: x[2], min: x[3], max: x[4] }])) };
  }

  test('ifcx shapes: the meshes stand where the graph puts them, with the type\'s shape and colour, and without what is cut away', async (assert) => {
    const s = await store(); const meta = await house('Former');
    assert.equal(meta.ifcx.shapes, 5, 'the nodes with a mesh');
    const got = await s.shapes(meta.id);
    assert.equal(got.triangles, 36, 'a wall and two windows of twelve each');
    const { read, by } = await measured(got);
    assert.deepEqual(Array.from(by.keys()).sort(), [W, F1, F2].sort(), 'no opening, no room and no type by itself');
    const wall = by.get(W); assert.ok(near([wall.volume], [2]) && near(wall.min, [10, 3, -0.2]) && near(wall.max, [14, 5.5, 0]), 'the wall: ' + JSON.stringify(wall));
    const second = by.get(F2); assert.ok(near([second.volume], [0.1]) && near(second.min, [12.5, 4, -0.1]) && near(second.max, [13.5, 5, 0]), 'the second window: ' + JSON.stringify(second));
    assert.deepEqual(read.batches.map((b) => b.color.map((c) => Math.round(c * 10) / 10)), [[0.5, 0.5, 0.5, 1], [0.2, 0.4, 0.6, 0.5]], 'the type\'s colour, seen through');
    const no = (path) => got.elements.find((e) => e[1] === path);
    assert.deepEqual([no(F1)[3], no(W)[3], no(ST)[2]], [no(W)[0], no(ST)[0], 'IfcBuildingStorey'], 'each element knows the one above it');
    // A change is seen: the wall moved, one window gone, and the other's own part in another place than the type's.
    await send(s, meta.id, [{ path: W, children: { F2: null }, attributes: at(20, 0, 0) }]);
    const after = (await measured(await s.shapes(meta.id))).by;
    assert.deepEqual(Array.from(after.keys()).sort(), [W, F1].sort(), 'what is taken away is not drawn, though its node is there');
    assert.ok(near(after.get(F1).min, [20.5, 4, -0.1]), 'the window goes with its wall');
    // Far from zero the shapes are moved near it, by whole metres.
    await send(s, meta.id, [{ path: P, attributes: at(674000, 6580000, 0) }]);
    const far = (await measured(await s.shapes(meta.id))).by.get(W);
    assert.ok(Math.abs(far.min[0]) < 100 && near([far.volume, far.max[0] - far.min[0]], [2, 4]), JSON.stringify(far));
    return 'ok';
  }, 60000);

  test('ifcx shapes: the measures are those of the way by IFC 4.3', async (assert) => {
    const ifcx = D.has('engines/ifcx') ? D.require('engines/ifcx') : null;
    if (!ifcx) return 'skipped: no engine here';
    if (!D.assets.peek(ifcx.NAME)) { try { await D.assets.loadVendorScript(D.assets.component(ifcx.NAME).file); } catch (_err) { return 'skipped: the IFCX reader is not in the release ZIP (F562 b)'; } await D.assets.loadText(ifcx.NAME); }
    const s = await store(); const meta = await house('Mått');
    const mine = (await measured(await s.shapes(meta.id))).read;
    const made = await ifcx.toIfc([{ name: 'hus.ifcx', bytes: new TextEncoder().encode(textOf(HOUSE)) }]);
    const other = await D.require('engines/ifc').meshes(made.bytes);
    // The other way moves the model near the origin: volumes and sizes are compared.
    const told = (m) => m.stats.map((x) => [x[2], x[4][0] - x[3][0], x[4][1] - x[3][1], x[4][2] - x[3][2]].map((v) => v.toFixed(3)).join(' × ')).sort();
    assert.deepEqual(told(mine), told(other));
    return told(mine).join(', ');
  }, 60000);

  test('ifcx shapes: in Bearbeta they are a part beside the graph, and the choice follows between them', async (assert) => {
    const t = D.require('ui/i18n').t; const meta = await house('I 3D');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta');
      const tabs = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center [data-view-tabs]'), 20000, 'the tabs'));
      assert.deepEqual(tabs.tabs.map((x) => x.id), ['graph:graph', 'graph:3d', 'table']);
      await waitFor(() => root.querySelector('.dm-graph-view canvas'), 30000, 'the graph');
      const go = (id) => root.querySelector('.dm-center [data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } }));
      go('graph:3d');
      const said = () => { const e = root.querySelector('.dm-right .dm-error'); return e && e.textContent; };
      await waitFor(() => root.querySelector('[data-ifcx-3d] .dm-model-canvas') || said(), 30000, 'the shapes');
      if (said()) return 'no WebGL here: ' + said();
      assert.equal(/** @type {any} */ (root.querySelector('.dm-center [data-view-tabs]')).active, 'graph:3d', 'the tab is the part shown');
      // The wall found by its name is marked, and the inspector is the graph's.
      const search = /** @type {any} */ (root.querySelector('.dm-right dm-input'));
      search.value = 'Yttervägg'; search.dispatchEvent(new Event('input')); search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-right .dm-graph-hits .dm-list-item'), 10000, 'the wall')).click();
      await waitFor(() => /EI30/.test(root.querySelector('.dm-right').textContent + Array.from(root.querySelectorAll('.dm-right dm-kv'), (k) => JSON.stringify(/** @type {any} */ (k).items)).join('')), 10000, 'what the wall says');
      assert.ok(root.querySelector('[data-ifcx-3d] .dm-model-canvas'), 'still in 3D');
      go('graph:graph');
      await waitFor(() => !root.querySelector('[data-ifcx-3d]') && root.querySelector('.dm-graph-view canvas'), 20000, 'the graph again');
      assert.equal(/** @type {any} */ (root.querySelector('.dm-right [data-graph-mode]')).value, 'focus', 'around the node chosen in 3D');
      assert.ok(!root.textContent.includes(t('common.error') + ':'));
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 120000);

  test('ifcx shapes: layers off, on and in another order change what holds and what is drawn, and nothing that is said', async (assert) => {
    const s = await store(); const meta = await house('Ordning', [HOUSE, FIRES]);
    const drawn = async () => Array.from((await measured(await s.shapes(meta.id))).by.keys()).sort();
    const fire = async () => { const { engine } = await datasets.ensureOpen(meta.id); return JSON.parse(String((await engine.exec('select egenskaper from data where id = ?', [W]))[0].values[0][0]))[FIRE]; };
    assert.deepEqual([await fire(), await drawn()], ['EI60', [W, F2].sort()]);
    assert.deepEqual((await s.disagreements(meta.id)).map((d) => [d.node, d.name, d.says, d.said]), [['Yttervägg', 'F1', { kind: 'delete' }, { kind: 'value', value: F1 }], ['Yttervägg', FIRE, { kind: 'value', value: 'EI60' }, { kind: 'value', value: 'EI30' }]]);
    await s.arrange(meta.id, [{ nr: 0, off: false }, { nr: 1, off: true }]);
    assert.deepEqual([await fire(), await drawn(), (await s.disagreements(meta.id)).length], ['EI30', [W, F1, F2].sort(), 0], 'off');
    assert.deepEqual((await s.opinions(meta.id, W)).filter((o) => o.name === FIRE).map((o) => [o.value, o.off]), [['EI30', false], ['EI60', true]], 'still said');
    // Who reads the graph while the layers change place meets its rows, never an empty table (P-2620).
    const seen = /** @type {string[]} */ ([]); let going = true; const { engine } = await D.require('data/datasets').ensureOpen(meta.id); const both = async () => String((await engine.exec('select (select count(*) from data), (select count(*) from _edges)'))[0].values[0]);
    const had = await both(); const looking = (async () => { while (going) seen.push(await both()); })();
    await s.arrange(meta.id, [{ nr: 1, off: false }, { nr: 0, off: false }]);
    going = false; await looking; const has = await both(); assert.ok(seen.length > 2 && seen.every((x) => x === had || x === has), JSON.stringify([had, has, seen]));
    assert.deepEqual([await fire(), await drawn(), (await s.layers(meta.id)).map((l) => l.id)], ['EI30', [W, F1, F2].sort(), ['brand', 'hus']], 'the architect goes first');
    let said = ''; try { await s.arrange(meta.id, [{ nr: 0, off: true }, { nr: 1, off: true }]); } catch (err) { said = String(err.message); }
    assert.equal(said, D.t('ifcxgraph.layers.none'));
    assert.equal(await fire(), 'EI30', 'and nothing changed');
    assert.equal((await s.receipts(meta.id)).length, 2, 'no version of how the layers are read');
    return 'ok';
  }, 60000);

  test('ifcx shapes: a child that a layer takes away is told by its name', async (assert) => {
    const s = await store(); const meta = await house('Namn', [HOUSE, { id: 'namn', data: [{ path: F1, attributes: { 'bsi::ifc::prop::Name': 'Fönster 1' } }, { path: W, children: { F1: null } }] }]);
    assert.deepEqual((await s.disagreements(meta.id)).map((d) => [d.name, d.said]), [['F1', { kind: 'value', value: F1, called: 'Fönster 1' }]]);
    assert.deepEqual((await s.opinions(meta.id, W)).filter((o) => o.part === 'children' && o.name.startsWith('F')).map((o) => [o.name, o.kind, o.called]), [['F1', 'value', 'Fönster 1'], ['F2', 'value', 'F2'], ['F1', 'delete', undefined]], 'and one without a name of its own by what its parent calls it');
    return 'ok';
  }, 60000);

  test('ifcx shapes: the panel turns a layer off and moves it by the keyboard, and says who says what', async (assert) => {
    const t = D.require('ui/i18n').t; const meta = await house('Kvarnen, lager', [HOUSE, FIRES]);
    const root = document.createElement('div');
    root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`;
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta');
      const key = (k) => /** @type {any} */ (root.querySelector(`.dm-right [data-ifcx-key="${k}"]`));
      await waitFor(() => key('eye-1'), 30000, 'the layers');
      await waitFor(() => root.querySelector('.dm-graph-view canvas') && !root.querySelector('.dm-right dm-progress'), 30000, 'the graph');
      const against = root.querySelector('.dm-right [data-ifcx-against="2"]');
      assert.ok(against && against.textContent.includes(t('ifcxgraph.against.row', { over: 'brand', says: 'EI60', under: 'hus', said: 'EI30' })), 'what the layers differ on: ' + (against && against.textContent));
      /** @type {HTMLElement} */ (against.querySelector('[data-ifcx-against-path]')).click();
      const words = () => { const kv = /** @type {any} */ (root.querySelector('.dm-right [data-ifcx-words]')); return kv ? kv.items : []; };
      const fire = () => (words().find((x) => x.label === 'FireRating' && x.tip === FIRE) || {}).value;
      await waitFor(() => fire(), 10000, 'who says what');
      assert.equal(fire(), [t('ifcxgraph.word.holds', { layer: 'brand', value: 'EI60' }), t('ifcxgraph.word.under', { layer: 'hus', value: 'EI30' })].join('\n'));
      const kvOf = () => Array.from(root.querySelectorAll('.dm-right dm-kv'), (k) => /** @type {any} */ (k).items).flat().find((x) => (x.label === 'FireRating' || /^Pset_\w+\.FireRating$/.test(x.tip || '')) && !/\(/.test(x.value));
      // Off with the key that presses a button; the focus stays there when the list is drawn anew.
      assert.equal(key('eye-1').getAttribute('pressed'), 'true');
      const inner = (k) => key(k).querySelector('button') || key(k);
      // In a narrow window the inspector is a sheet, which the person has opened.
      if (innerWidth < 1100) root.querySelector('.dm-shell').setAttribute('data-right', 'sheet');
      inner('eye-1').focus(); inner('eye-1').click();
      await waitFor(() => key('eye-1') && key('eye-1').getAttribute('pressed') === 'false' && !root.querySelector('.dm-right dm-progress'), 20000, 'the layer off');
      await waitFor(() => fire() === [t('ifcxgraph.word.off', { layer: 'brand', value: 'EI60' }), t('ifcxgraph.word.holds', { layer: 'hus', value: 'EI30' })].join('\n'), 10000, 'the other holds: ' + fire());
      assert.equal(kvOf().value, 'EI30', 'and so the node says');
      assert.ok(key('eye-0').hasAttribute('disabled'), 'the last one stays on');
      assert.ok(key('eye-1').contains(document.activeElement), 'the focus: ' + (document.activeElement && document.activeElement.outerHTML.slice(0, 120)));
      assert.ok(!root.querySelector('.dm-right [data-ifcx-against]'), 'nothing to differ on');
      inner('up-1').focus(); inner('up-1').click();
      await waitFor(() => { const list = root.querySelectorAll('.dm-right [data-ifcx-layer]'); return list.length === 2 && list[0].getAttribute('data-ifcx-layer') === '1' && !root.querySelector('.dm-right dm-progress'); }, 20000, 'the layer moved');
      assert.ok(key('up-1').hasAttribute('disabled') && key('eye-1').contains(document.activeElement), 'a button that cannot be pressed any more hands the focus to its layer\'s eye');
      assert.equal((await datasets.get(meta.id)).ifcx.conflicts, 0);
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 120000);

  test('ifcx shapes: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
