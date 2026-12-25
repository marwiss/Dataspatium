// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of federation (B-199, PLAN 17 h step 1; data/federation and viz/model-draw federate): the federated ids, the steps that name
 * a linked file's element, the files' structures joined with a root per file, the meshes of a model and its link as one (ids, picking
 * numbers, culling), and in Bearbeta the linked model drawn as part of the model: Filer with a switch per file, Färga efter fil, a
 * linked element chosen in Struktur and changed with Ändra, its step in the linked file's own change set (step 2); a link placed by
 * both models' georeference (data/georef placementOf, data/federation placeLink), origin to origin when only one has one; and the
 * merge into one file by the map (data/federation mergePlan, the dialog, and the core's merge_models with ?python=1; P-468).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /** Two models of the test house: the host with two walls a storey, the one linked with three (Vägg 1.3 only there). */
  async function twoModels(made) {
    const fixtures = D.require('tests/fixtures/ifc');
    const imports = D.require('io/import');
    const host = await imports.run(new File([fixtures.ifcText({ walls: 2, name: 'ark.ifc' })], 'ark.ifc'), { format: 'model' }, null, 'Fedhus A');
    made.push(host.id);
    const link = await imports.run(new File([fixtures.ifcText({ walls: 3, name: 'k.ifc' })], 'k.ifc'), { format: 'model' }, null, 'Fedhus K');
    made.push(link.id);
    return { host, link };
  }

  test('federation: ids by file, steps naming a linked element, the files\' structures with a root per file (B-199)', async (assert) => {
    const fed = D.require('data/federation');
    assert.equal(fed.idOf(0, 1234), 1234, 'the model keeps its ids');
    assert.equal(fed.idOf(2, 1234), 200001234, 'a link\'s id by its slot');
    assert.deepEqual(fed.split(200001234), { slot: 2, id: 1234 });
    assert.deepEqual(fed.split(1234), { slot: 0, id: 1234 });
    assert.deepEqual([fed.isLinked(1234), fed.isLinked(100000005), fed.isLinked('100000005')], [false, true, false]);
    assert.deepEqual(fed.linkedIn({ ids: [5, 100000007], at: [1.5, 2e3], nested: { id: 300000001 } }), [100000007, 300000001]);
    assert.ok(!fed.touchesLinked({ id: 12, start: [0, 0], end: [4.2, 0] }), 'a step on the model\'s own');
    assert.deepEqual(fed.localize({ ids: [100000007, 100000009], at: [1.5, 2], name: 'x' }), { ids: [7, 9], at: [1.5, 2], name: 'x' }, 'the link\'s own ids');
    assert.deepEqual([fed.fileOfStep({ id: 12 }), fed.fileOfStep({ id: 200000012 }), fed.fileOfStep({ ids: [100000001, 200000001] })], [null, 2, -1], 'none, one file, several');
    const a = { schema: 'IFC4', nodes: { 1: { c: 'IfcProject', n: 'P', s: 1 }, 2: { c: 'IfcSite', n: 'S', s: 1 }, 3: { c: 'IfcWall', n: 'W', x: 1 } },
      structures: { spatial: [[1, 2], [2, 3]], connections: [[3, 2, 'ATEND']] }, present: [{ id: 'spatial', nodes: 3, elements: 1 }, { id: 'connections', nodes: 2, elements: 1 }] };
    const b = { schema: 'IFC4', nodes: { 1: { c: 'IfcProject', n: 'Q', s: 1 }, 7: { c: 'IfcSlab', n: 'B', x: 1 }, 'm:1': { c: 'IfcMaterial', n: 'Betong' } },
      structures: { spatial: [[1, 7]], materials: [['m:1', 7]] }, present: [{ id: 'spatial', nodes: 2, elements: 1 }, { id: 'materials', nodes: 2, elements: 1 }] };
    const merged = fed.mergeStructures([{ slot: 0, name: 'A', read: a }, { slot: 1, name: 'K', read: b }, { slot: 2, name: 'Borta', read: { error: 'x' } }]);
    assert.deepEqual(merged.files, [{ slot: 0, name: 'A' }, { slot: 1, name: 'K' }], 'a file that could not be read is left out');
    assert.deepEqual(merged.structures.spatial, [[1, 2], [2, 3], ['file:0', 1], [100000001, 100000007], ['file:1', 100000001]], 'the links\' ids federated, a root per file');
    assert.deepEqual(merged.structures.materials, [['1:m:1', 100000007], ['file:1', '1:m:1']], 'a virtual node keyed by its file');
    assert.deepEqual(merged.structures.connections, [[3, 2, 'ATEND']], 'no file root in the network\'s structures');
    assert.equal(merged.nodes['file:1'].n, 'K');
    assert.equal(merged.nodes[100000007].f, 1, 'a linked node knows its file');
    assert.deepEqual(merged.present.find((p) => p.id === 'spatial'), { id: 'spatial', nodes: 7, elements: 2 });
    const ms = D.require('data/model-structure');
    const tree = ms.treeOf(merged, 'spatial');
    assert.deepEqual(tree.roots.map((r) => r.n), ['A', 'K'], 'the model first, then its link');
    assert.deepEqual(ms.elementsUnder(tree, 'file:1').map(Number), [100000007], 'a file\'s elements under its root');
    return 'ok';
  });

  test('changes in several files: a step split by file, whole or not at all, approved and undone together (P-12)', async (assert) => {
    await D.ensure(['ai'], () => null);
    const f = D.require('data/federation'); const S = f.SLOT;
    assert.deepEqual([f.filesOfIds({ ids: [5, S + 5, 'new-1'] }), f.filesOfIds({ items: [{ id: 2 * S + 1 }] }), f.filesOfIds({})], [[0, 1], [2], []]);
    assert.deepEqual(f.partsOfStep('set_status', { ids: [5, S + 7, S + 8], status: 'NEW' }), [{ slot: 0, args: { status: 'NEW', ids: [5] } }, { slot: 1, args: { status: 'NEW', ids: [7, 8] } }]);
    assert.deepEqual(f.partsOfStep('set_attributes', { items: [{ id: 5, name: 'a' }, { id: S + 7, name: 'b' }] }).map((x) => x.args.items), [[{ id: 5, name: 'a' }], [{ id: 7, name: 'b' }]]);
    assert.deepEqual([f.partsOfStep('transform_elements', { ids: [5, S + 7] }), f.partsOfStep('assign', { ids: [5, S + 7], storey: 'Plan 1' })], [null, null], 'what places or joins is not split');
    const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const made = [];
    try {
      const files = [];
      for (const name of ['K', 'A']) { const d = await datasets.create({ name, columns: [{ name: 'x', type: 'text' }], rows: [['1']] }); made.push(d.id); files.push(d); }
      let refuse = ''; let redrawn = 0; const said = [];
      const panels = files.map((d) => {
        const st = { changeset: { ops: /** @type {any[]} */ ([]) }, preview: /** @type {any} */ (null) };
        return { state: st, add: (name, args) => { if (name === 'manage_changeset') { st.changeset.ops.pop(); return {}; } if (refuse === 'add ' + d.name) return { error: 'no' }; st.changeset.ops.push({ tool: name, args }); return {}; },
          preview: async () => { st.preview = { report: { errors: refuse === 'preview ' + d.name ? 1 : 0 } }; },
          approve: async () => { if (refuse === 'approve ' + d.name) return; await recipes.apply(d.id, 'rename_column', { column: 'x', name: 'y' }); st.changeset = { ops: [] }; st.preview = null; }, setMode: () => {} };
      });
      const all = D.require('ui/bearbeta/changes-together').create({ panel: (slot) => panels[slot ? 0 : 1], sets: () => files.map((d, i) => ({ slot: i ? 0 : 1, id: d.id, name: d.name, panel: panels[i] })), changed: () => {}, redraw: async () => { redrawn++; }, said: (x) => said.push(x) });
      const parts = [{ slot: 1, args: { ids: [7] } }, { slot: 0, args: { ids: [5] } }];
      const steps = () => panels.map((p) => p.state.changeset.ops.length).join();
      const column = async () => (await Promise.all(files.map((d) => datasets.columns(d.id)))).map((c) => c[0].name).join();
      refuse = 'add A'; assert.ok(all.add('set_status', parts).error && steps() === '0,0', 'refused in one: in none'); refuse = '';
      all.add('set_status', parts); all.add('set_status', parts); all.removeLast();
      assert.equal(steps(), '1,1');
      assert.ok(all.part().querySelector('[data-together-approve]').hasAttribute('disabled'), 'not before the preview');
      await all.approve(); assert.ok(all.state.error && steps() === '1,1');
      refuse = 'preview A'; await all.preview(); assert.ok(/A/.test(all.state.error)); refuse = '';
      await all.preview(); assert.equal(all.state.error, '');
      refuse = 'approve A'; await all.approve(); refuse = '';
      assert.deepEqual([await column(), redrawn, all.undoable(), steps()], ['x,x', 1, false, '1,1'], 'the one approved before goes back, with its steps');
      await all.preview();
      await all.approve();
      assert.deepEqual([await column(), all.state.error, all.undoable(), said.length], ['y,y', '', true, 1]);
      await all.undo();
      assert.deepEqual([await column(), all.undoable(), all.part()], ['x,x', false, null]);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('federation: a model\'s and its link\'s meshes as one, the link\'s elements picked and marked by their federated ids', async (assert) => {
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw'));
    const fixtures = D.require('tests/fixtures/ifc');
    const enc = new TextEncoder();
    const own = await draw.meshesOf('fed-a', { bytes: enc.encode(fixtures.ifcText({ walls: 2 })) });
    const other = await draw.meshesOf('fed-k', { bytes: enc.encode(fixtures.ifcText({ walls: 3 })) });
    const merged = await draw.federate(own, [{ slot: 1, meshes: other }]);
    const ids = Array.from(merged.byElement.keys());
    assert.equal(ids.length, own.byElement.size + other.byElement.size, 'every element of both');
    assert.ok(ids.filter((id) => id < 1e8).every((id) => own.byElement.has(id)), 'the model\'s own keep their ids');
    assert.ok(ids.filter((id) => id >= 1e8).every((id) => other.byElement.has(id - 1e8)), 'the link\'s by its slot');
    assert.deepEqual(merged.slots, [0, 1]);
    assert.equal(merged.batches.length, own.batches.length + other.batches.length);
    // The pick colours are numbers into pickIds, one per element.
    assert.equal(merged.pickIds.length - 1, ids.filter((id) => merged.byElement.get(id).length).length, 'a number per element drawn');
    const b = merged.batches[own.batches.length];
    const n = (b.ids[0] << 16) | (b.ids[1] << 8) | b.ids[2];
    assert.ok(merged.pickIds[n] >= 1e8, 'the link\'s first vertex picks a linked id');
    const lid = ids.find((id) => id >= 1e8);
    assert.deepEqual(merged.stats.get(lid).min, other.stats.get(lid - 1e8).min, 'same coordinates: the link lies where it is');
    if (own.cull) assert.ok(merged.cull && merged.cull.data.length >= (merged.byElement.size) * 4, 'culling over both');
    // Drawn: the link's element is marked like the model's own.
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:400px; height:300px;';
    document.body.appendChild(host);
    try {
      const hd = await draw.render(host, { datasetId: 'fed-a', meshes: merged }, {});
      assert.equal(hd.select([lid, ids[0]]), 2, 'both marked');
      assert.equal(/** @type {HTMLElement} */ (host.querySelector('canvas')).getAttribute('data-model-links'), '1');
      hd.destroy();
    } finally { host.remove(); }
    return 'ok';
  });

  test('federation: many elements put together in turns are what they were at once, with the page\'s turn in between (P-2042)', async (assert) => {
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw')); const turns = D.require('platform/turns');
    const N = 24000; const place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 40, 5, -30, 1];
    /** N triangles, one element each, spread by a fixed rule, and one far away. */
    const many = (/** @type {number} */ salt) => {
      const positions = new Float32Array(N * 9); const normals = new Float32Array(N * 9); const ids = new Uint8Array(N * 9); const elems = new Float32Array(N * 3); const index = new Uint32Array(N * 3); const byElement = new Map(); const stats = new Map();
      for (let e = 0; e < N; e++) {
        const id = e + 10; const at = e === 7 ? [9000, 0, 9000] : [((e * 7919 + salt) % 997) / 10, (e % 90) / 10, ((e * 104729 + salt) % 1009) / 10]; const min = at; const max = [at[0] + 1, at[1] + 1, at[2]];
        [[0, 0, 0], [1, 0, 0], [0, 1, 0]].forEach((c, j) => { const v = e * 3 + j; for (let k = 0; k < 3; k++) positions[v * 3 + k] = at[k] + c[k]; normals[v * 3 + 2] = 1; ids.set([(id >> 16) & 255, (id >> 8) & 255, id & 255], v * 3); elems[v] = e; index[v] = v; });
        byElement.set(id, [0, e * 3, 3]); stats.set(id, { area: 0.5, volume: 0, min, max, plan: 1, side: 2, length: 3, height: 4 });
      }
      return { batches: [{ color: [1, 1, 1, 1], positions, normals, ids, elems, index }], byElement, stats, elements: N, coordination: null };
    };
    // Corners far away counted from their batch's origin, in turns as at once.
    const explode = D.require('viz/model-explode'); const far = Float64Array.from({ length: 300000 }, (_x, i) => 670000.123 * (i % 3) + i / 7); const single = far.slice(0, 9); const pace = { due: () => true, rest: () => turns.next() };
    for (const origin of [[1, 670000, 1340000], null]) { const [a, b] = [explode.near(far, origin), await explode.nearInTurns(far, origin, pace)]; assert.ok(a.length === b.length && a.every((v, i) => v === b[i]), 'the same corners'); if (origin) assert.ok(a.every((v, i) => v === Math.fround(far[i] - origin[i % 3])), 'from the origin'); }
    const kept = Float32Array.from(single); assert.ok(await explode.nearInTurns(kept, null, pace) === kept, 'nothing copied that needs it not');
    let others = 0; let on = true; void (async () => { while (on) { await turns.next(); others++; } })();
    const [own, other] = [many(1), many(500)]; const before = others; const merged = await draw.federate(own, [{ slot: 1, meshes: other, geo: place }]); on = false; const during = others - before;
    assert.ok(during >= 2, 'the page had its turn meanwhile: ' + during); assert.equal(merged.byElement.size, 2 * N); assert.equal(merged.stats.size, 2 * N); assert.equal(merged.pickIds.length, 2 * N + 1);
    const SLOT = draw.FEDERATION_SLOT || 100000000; const wrong = [];
    for (let e = 0; e < N; e += 37) {
      const id = e + 10; const [a, b] = [merged.stats.get(id), merged.stats.get(SLOT + id)]; const o = other.stats.get(id);
      if (JSON.stringify([a.min, a.max, a.plan, a.side, a.length, a.height]) !== JSON.stringify([own.stats.get(id).min, own.stats.get(id).max, 1, 2, 3, 4])) wrong.push(id);
      if (![0, 1, 2].every((k) => Math.abs(b.min[k] - o.min[k] - place[12 + k]) < 1e-9 && Math.abs(b.max[k] - o.max[k] - place[12 + k]) < 1e-9)) wrong.push(-id);
      const list = merged.byElement.get(SLOT + id); if (list.join() !== [1, e * 3, 3].join()) wrong.push('r' + id);
      const v = e * 9; const n = (merged.batches[1].ids[v] << 16) | (merged.batches[1].ids[v + 1] << 8) | merged.batches[1].ids[v + 2]; if (merged.pickIds[n] !== SLOT + id) wrong.push('p' + id);
      // The sphere the graphics card leaves small elements out by: the box's middle and half its diagonal.
      const c = merged.cull.data; const i = merged.batches[1].elems[e * 3] * 4; if (![0, 1, 2].every((k) => Math.abs(c[i + k] - (b.min[k] + b.max[k]) / 2) < 1e-3) || Math.abs(c[i + 3] - Math.SQRT1_2) > 1e-3) wrong.push('s' + id);
    }
    assert.deepEqual(wrong, []);
    // The box a view shows first, counted here in one go: within the middle 96 % of the elements and a quarter more.
    const all = Array.from(merged.stats.values()); const mid = (/** @type {any} */ s, /** @type {number} */ k) => (s.min[k] + s.max[k]) / 2;
    const ends = [0, 1, 2].map((k) => { const c = all.map((s) => mid(s, k)).sort((x, y) => x - y); const [lo, hi] = [c[Math.floor(c.length * 0.02)], c[Math.ceil(c.length * 0.98) - 1]]; const m = Math.max((hi - lo) * 0.25, 1); return [lo - m, hi + m]; });
    const middle = all.filter((s) => [0, 1, 2].every((k) => mid(s, k) >= ends[k][0] && mid(s, k) <= ends[k][1])); const want = { min: [0, 1, 2].map((k) => middle.reduce((v, s) => Math.min(v, s.min[k]), Infinity)), max: [0, 1, 2].map((k) => middle.reduce((v, s) => Math.max(v, s.max[k]), -Infinity)) };
    assert.deepEqual(merged.focus, want); assert.ok(merged.box.max[0] > 9000 && merged.focus.max[0] < 200, 'the two far away are not aimed at');
    // Drawn: large enough to go to the graphics card in pieces, and the canvas shows once its first picture is done.
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:0; top:0; width:300px; height:200px;'; document.body.appendChild(host);
    try {
      let hd; try { hd = await draw.render(host, { datasetId: 'fed-many', meshes: merged }, { width: 300, height: 200, pixelRatio: 1 }); } catch (err) { if (String(/** @type {any} */ (err).message) === D.t('model.err.webgl')) return 'skipped: no WebGL'; throw err; }
      const canvas = /** @type {HTMLCanvasElement} */ (host.querySelector('canvas')); assert.ok(Number(canvas.getAttribute('data-model-uploaded')) > 0, 'in pieces'); assert.equal(getComputedStyle(canvas).visibility, 'visible', 'the canvas shows'); hd.destroy();
    } finally { host.remove(); }
    return during;
  }, 60000);

  test('federation step 3: Python merges a model and its link into one file, the shared storeys one and the link\'s walls added (core 1.53)', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge');
    const fixtures = D.require('tests/fixtures/ifc');
    const enc = new TextEncoder();
    // Two exports of the same house, the link with a third wall a storey. The fixture counts its GlobalIds, so from the first storey's
    // third wall on the link's GlobalIds name other things in the model: those walls get new GlobalIds (a conflict, resolved 'new')
    // and the link's last wall keeps its own; the shared storeys and walls 1.1 and 1.2 are joined.
    const out = await bridge.runIfcMerge(enc.encode(fixtures.ifcText({ walls: 2 })), [enc.encode(fixtures.ifcText({ walls: 3 }))], 'new');
    assert.ok(out.ok, 'merged: ' + JSON.stringify(out.error || ''));
    const text = new TextDecoder().decode(/** @type {Uint8Array} */ (out.bytes));
    const count = (re) => (text.match(re) || []).length;
    assert.equal(count(/=IFCPROJECT\(/g), 1, 'one project');
    assert.equal(count(/=IFCBUILDINGSTOREY\(/g), 2, 'the storeys shared, not doubled');
    const walls = (text.match(/=IFCWALL\('[^']*',#\d+,'[^']*'/g) || []).join(' | ');
    assert.equal(count(/=IFCWALL\(/g), 8, 'the model\'s four walls and the link\'s four new ones: ' + walls);
    assert.ok(/gg 2\.3'/.test(text) && /gg 1\.3'/.test(text), 'the link\'s new walls are in it: ' + walls);
    const inputs = (out.report && out.report.inputs) || [];
    assert.equal(inputs.length, 1, 'one other file reported');
    assert.ok((out.report.conflicts || []).every((c) => c.resolution === 'new' && c.new_global_id), 'every clash of GlobalIds renewed');
    assert.ok(Number(inputs[0].objects_merged) >= 2, 'the shared objects joined by GlobalId: ' + JSON.stringify(inputs[0]));
    const refused = await bridge.runIfcMerge(enc.encode(fixtures.ifcText({ walls: 2 })), [enc.encode(fixtures.ifcText({ walls: 2 }).replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))"))], 'new');
    assert.ok(!refused.ok && refused.error, 'another schema refused');
    return 'ok';
  }, 300000);

  test('merging two files of one origin: what gets a new GlobalId keeps its storey, type, material and properties (P-1911)', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge');
    const enc = new TextEncoder();
    const source = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
    // The same file again, every wall renamed: all GlobalIds shared, the walls with other content.
    const changed = source.replace(/(=IFCWALL\('[^']*',#\d+,')/g, '$1Ny ');
    /** How many walls each relationship of the file relates, by its class. @param {string} text */
    const related = (text) => {
      const walls = new Set(Array.from(text.matchAll(/#(\d+)=IFCWALL\(/g), (m) => m[1])); const n = /** @type {any} */ ({ walls: walls.size });
      for (const m of text.matchAll(/=(IFCREL(?:CONTAINEDINSPATIALSTRUCTURE|DEFINESBYTYPE|ASSOCIATESMATERIAL|DEFINESBYPROPERTIES))\([^;]*?\((#[\d,#]+)\)/g)) n[m[1]] = (n[m[1]] || 0) + m[2].split(',').filter((r) => walls.has(r.slice(1))).length;
      return n;
    };
    assert.ok(changed !== source, 'the walls renamed');
    const before = related(source);
    assert.ok(before.walls && before.IFCRELCONTAINEDINSPATIALSTRUCTURE === before.walls, 'the fixture\'s walls on storeys: ' + JSON.stringify(before));
    const out = await bridge.runIfcMerge(enc.encode(source), [enc.encode(changed)], 'new', 'origin');
    assert.ok(out.ok, 'merged: ' + JSON.stringify(out.error || ''));
    const after = related(new TextDecoder().decode(/** @type {Uint8Array} */ (out.bytes)));
    assert.deepEqual(after, Object.fromEntries(Object.entries(before).map(([k, n]) => [k, 2 * Number(n)])), 'twice of everything');
    assert.deepEqual(out.report.inputs[0].lost, [], 'nothing lost');
    return 'ok';
  }, 300000);

  test('georeference: Python moves the site\'s turn and offset into the map conversion, everything in its place on the map (core 1.54.0, B-201)', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge');
    const writeTools = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const georef = D.require('data/georef');
    // The test house as Archicad exports one: its site turned 30 degrees and moved 5 m east, with a map conversion that turns nothing.
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
    const site = /=IFCSITE\('[^']*',#\d+,'Tomten',\$,\$,#(\d+)/.exec(plain);
    const frame = site && new RegExp(`#${site[1]}=IFCLOCALPLACEMENT\\(\\$,#(\\d+)\\)`).exec(plain);
    const context = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(plain);
    assert.ok(site && frame && context, 'the fixture\'s site, its placement and the context');
    const source = plain.replace(new RegExp(`(#${frame[1]}=IFCAXIS2PLACEMENT3D\\()#\\d+,(#\\d+),#\\d+\\)`), '$1#9002,$2,#9001)')
      .replace(/ENDSEC;\s*END-ISO-10303-21;/, ['#9001=IFCDIRECTION((0.86602540378443865,0.5,0.));', '#9002=IFCCARTESIANPOINT((5000.,0.,0.));',
        "#9003=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", `#9004=IFCMAPCONVERSION(#${context[1]},#9003,500000.,6600000.,0.,1.,0.,0.001);`, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'));
    assert.ok(source.includes('#9004=') && source.includes('#9002,'), 'the source as meant');
    const meta = await D.require('io/import').run(new File([source], 'vriden.ifc'), { format: 'model' }, null, 'Vriden plats');
    try {
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const cs = writeTools.create(meta.id);
      assert.ok(writeTools.call(cs, 'normalize_georeference', {}).ok);
      const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs), { changesetId: cs.id });
      const text = typeof res.bytes === 'string' ? res.bytes : new TextDecoder().decode(res.bytes);
      const place = georef.placementOf(text);
      assert.ok(place && Math.abs(place.rotation - 30) < 1e-6 && Math.abs(place.eastings - 500005) < 1e-6 && Math.abs(place.northings - 6600000) < 1e-6, 'the turn and the offset in the conversion: ' + JSON.stringify(place));
      const byId = (id) => (new RegExp(`^#${id}=(.*);$`, 'm').exec(text) || [])[1] || '';
      const p = /=IFCSITE\('[^']*',#\d+,'Tomten',\$,\$,#(\d+)/.exec(text);
      const axes = /#(\d+)\)$/.exec(byId(p && p[1]));
      const refs = (byId(axes && axes[1]).match(/#\d+/g) || []).map((r) => byId(r.slice(1)));
      assert.ok(/^IFCCARTESIANPOINT\(\(0\.,0\.,0\.\)\)$/.test(refs[0] || '') && !refs.some((r) => /0\.866/.test(r)), 'the site lies unturned at the origin: ' + JSON.stringify(refs));
      const north = /IFCGEOMETRICREPRESENTATIONCONTEXT\([^;]*,#(\d+)\)/.exec(byId(context[1]));
      const n = (/\(\(([^)]*)\)\)/.exec(byId(north && north[1])) || [])[1];
      const [x, y] = String(n || '').split(',').map(Number);
      // The place is on the central meridian, where true north is the map's.
      assert.ok(Math.abs(x - 0.5) < 1e-5 && Math.abs(y - 0.8660254037844386) < 1e-5, 'TrueNorth agrees with the conversion: ' + n);
    } finally { await D.require('data/datasets').remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 300000);

  test('federation in Bearbeta: the linked model drawn as part, Filer and Färga efter fil, a linked element chosen in Struktur and changed in its own file\'s change set', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const { host, link } = await twoModels(made);
      await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [link.id]));
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: host.id });
      shell.activate('rita');
      const canvas = /** @type {HTMLElement} */ (await waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas'); return c && c.getAttribute('data-model-links') === '1' ? c : null; }, 60000, 'the model drawn with its link'));
      assert.ok(canvas, 'drawn as one');
      // Filer in the inspector: a switch per file, the linked one with Öppna.
      const files = await waitFor(() => root.querySelector('[data-model-files]'), 10000, 'Filer');
      assert.equal(files.getAttribute('data-model-files'), '2');
      assert.ok(files.querySelector('[data-model-file-open="1"]'), 'Öppna for the link');
      assert.ok(files.querySelector('[data-model-files-merge]'), 'Slå ihop till en fil');
      assert.deepEqual(Array.from(files.querySelectorAll('[data-model-file-placed]')).map((x) => x.getAttribute('data-model-file-placed')), ['origin', 'origin'], 'neither georeferenced: origin to origin');
      const sw = /** @type {any} */ (files.querySelector('dm-switch[data-model-file="1"]'));
      sw.checked = false;
      sw.dispatchEvent(new Event('change'));
      await waitFor(() => canvas.getAttribute('data-model-shown') !== 'all' && canvas.getAttribute('data-model-shown') !== null, 5000, 'the link hidden');
      const shownWithout = Number(canvas.getAttribute('data-model-shown'));
      sw.checked = true;
      sw.dispatchEvent(new Event('change'));
      await waitFor(() => canvas.getAttribute('data-model-shown') === 'all', 5000, 'the link shown again');
      assert.ok(shownWithout > 0, 'the model shown without its link');
      // Trianglar is the model's own, as Byggdelar beside it (G456).
      const ownMeshes = await D.require('viz/model-draw').meshesOf(host.id); const texts = D.require('ui/i18n');
      const row = Array.from(root.querySelectorAll('.dm-right dm-kv')).flatMap((x) => /** @type {any} */ (x).items || []).find((x) => x.label === texts.t('model.field.triangles'));
      assert.equal(row && row.value, texts.formatNumber(ownMeshes.triangles), 'the link not counted');
      // Struktur: a root per file; Vägg 1.3 is only in the link.
      const shellEl = /** @type {HTMLElement} */ (root.querySelector('.dm-shell'));
      if (shellEl && shellEl.getAttribute('data-left') === 'closed') /** @type {HTMLElement} */ (root.querySelector('[data-panel-toggle="left"] button') || root.querySelector('[data-panel-toggle="left"]')).click();
      const section = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'the section Struktur'));
      if (!section.details.open) /** @type {HTMLElement} */ (section.querySelector('summary')).click();
      await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).some((b) => /Fedhus K/.test(b.textContent || '')), 30000, 'the link\'s root in Struktur');
      const rootRows = Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"][aria-level="1"]'));
      if (rootRows.length) assert.deepEqual(rootRows.map((r) => /Fedhus A/.test(r.textContent || '') ? 'A' : /Fedhus K/.test(r.textContent || '') ? 'K' : '?').slice(0, 2), ['A', 'K'], 'the model first');
      // Search for Vägg 1.3: the search opens the tree down to it.
      const find = /** @type {any} */ (root.querySelector('[data-model-structure-search]'));
      find.value = 'Vägg 1.3';
      find.dispatchEvent(new Event('input'));
      const wall = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Vägg 1\.3/.test(b.textContent || '')), 8000, 'Vägg 1.3 found').catch(() => null);
      assert.ok(wall, 'Vägg 1.3 in the link\'s tree');
      /** @type {HTMLElement} */ (wall).click();
      const note = await waitFor(() => root.querySelector('.dm-right [data-model-linked-element="1"]'), 10000, 'the linked element in the inspector');
      assert.ok(/Fedhus K/.test(note.textContent || ''), 'named by its file');
      assert.ok(/Vägg 1\.3/.test(root.querySelector('.dm-right').textContent || ''), 'its name');
      // Ändra on the linked element (step 2): its steps go to the link's own change set, with its own STEP id.
      const ifcOps = D.require('data/ifc-ops'); const realEdit = ifcOps.editInfoOf;
      /** @type {any[]} */ const asked = [];
      ifcOps.editInfoOf = async (datasetId, id) => { asked.push([datasetId, id]); return { parameters: { id, kind: 'wall', name: 'Vägg 1.3', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, type: null }, types: [], templates: [] }; };
      try {
        const editBtn = await waitFor(() => root.querySelector('.dm-right [data-model-edit-element]'), 8000, 'Ändra for the linked element');
        /** @type {HTMLElement} */ (editBtn.querySelector('button')).click();
        const nameField = /** @type {any} */ (await waitFor(() => root.querySelector('[data-element-edit] [data-element-edit-field="name"]'), 8000, 'the editor'));
        assert.deepEqual(asked.map((a) => [a[0] === link.id, Number(a[1]) < 1e8]), [[true, true]], 'read from the link with its own id');
        nameField.value = 'Bärande vägg K'; nameField.dispatchEvent(new Event('input'));
        /** @type {HTMLElement} */ (root.querySelector('[data-element-edit-add]').querySelector('button')).click();
        const fileChanges = await waitFor(() => root.querySelector('[data-model-file-changes="1"]'), 8000, 'Ändringar i Fedhus K');
        await waitFor(() => fileChanges.querySelectorAll('[data-ai-changes] li').length >= 1, 5000, 'the step in the link\'s change set');
        assert.ok(fileChanges.textContent.includes('Bärande vägg K'), 'the step names the new name');
        assert.ok(/Fedhus K/.test(fileChanges.textContent || ''), 'headed by the file');
        assert.ok(!root.querySelector('[data-model-inspector-section="changes"] [data-ai-changes] li'), 'nothing in the model\'s own Ändringar');
      } finally { ifcOps.editInfoOf = realEdit; }
      // Färga efter fil: a colour per file in the legend.
      const color = /** @type {any} */ (root.querySelector('[data-model-color]'));
      if (color) {
        assert.ok(color.options.some((o) => o.value === 'file'), 'Färga efter fil offered');
        color.value = 'file';
        color.dispatchEvent(new Event('change'));
        await waitFor(() => root.querySelectorAll('[data-model-color-legend="file"] li').length === 2, 5000, 'two files in the legend');
        // Färga efter fackområde (P-86): the elements of both files by discipline; and the parts' button in the inspector.
        color.value = 'discipline';
        color.dispatchEvent(new Event('change'));
        await waitFor(() => root.querySelector('[data-model-color-legend="discipline"] li'), 10000, 'the disciplines in the legend');
        assert.ok(root.querySelector('[data-model-color-legend="discipline"]').textContent.includes(D.require('ui/i18n').t('clash.discipline.arc')), 'the walls are the architect\'s');
        assert.ok(root.querySelector('[data-model-party-parts]'), 'Ansvar per fackområde');
        // Färga efter klass takes the linked file's elements too (P-977).
        const own = Number((await D.require('data/model').rowsOf(made[0], "select count(*) as n from data where typ = 'IfcWall'"))[0].n);
        color.value = 'class'; color.dispatchEvent(new Event('change')); const walls = await waitFor(() => root.querySelector('[data-model-color-legend="class"] [data-model-color-value="IfcWall"]'), 8000, 'the classes');
        assert.ok(Number((/\((\d+)\)/.exec(walls.textContent) || [])[1]) > own, `the walls of both files: ${walls.textContent}, ${own} in the model`);
      }
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);

  /** A column-major 4×4 matrix applied to a point. @param {number[]} m @param {number[]} p */
  const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  /** An IFC point (Z up) in the 3D view's frame (Y up) and back. */
  const up = (p) => [p[0], p[2], -p[1]];
  const down = (w) => [w[0], -w[2], w[1]];
  const near = (a, b, eps = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < eps);
  /** The fixture house with a map conversion on its model context. @param {string} text @param {{e: number, n: number, rot: number, crs?: string, vertical?: string, scale?: number}} g */
  function withMap(text, g) {
    const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(text);
    const r = g.rot * Math.PI / 180;
    const lines = [`#900001=IFCPROJECTEDCRS('${g.crs || 'EPSG:3006'}',$,$,${g.vertical ? `'${g.vertical}'` : '$'},$,$,$);`, `#900002=IFCMAPCONVERSION(#${ctx ? ctx[1] : 1},#900001,${g.e.toFixed(3)},${g.n.toFixed(3)},0.,${Math.cos(r).toFixed(12)},${Math.sin(r).toFixed(12)},${g.scale || 0.001});`];
    return text.replace(/ENDSEC;\nEND-ISO/, lines.join('\n') + '\nENDSEC;\nEND-ISO');
  }

  test('federation by the map: a model\'s map placement read from IFC4, IFC4.3 and IFC2X3, TrueNorth never added', async (assert) => {
    const georef = D.require('data/georef');
    const c30 = Math.cos(Math.PI / 6); const s30 = Math.sin(Math.PI / 6);
    const ifc4 = ["#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);", '#2=IFCDIRECTION((-0.5,0.866));', "#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,#2);",
      "#5=IFCPROJECTEDCRS('EPSG:3006','SWEREF 99 TM',$,$,$,$,$);", `#6=IFCMAPCONVERSION(#3,#5,674000.,6580000.,12.5,${c30},${s30},0.001);`].join('\n');
    const p4 = georef.placementOf(ifc4);
    assert.ok(p4, 'read');
    assert.equal(p4.source, 'map');
    assert.equal(p4.crs, 'EPSG:3006');
    assert.ok(Math.abs(p4.rotation - 30) < 1e-9, 'the conversion\'s 30°, not TrueNorth\'s: ' + p4.rotation);
    assert.deepEqual([p4.eastings, p4.northings, p4.height], [674000, 6580000, 12.5]);
    assert.ok(Math.abs(p4.scale - 1) < 1e-12, 'Scale 0.001 in a millimetre file: map metres per model metre 1');
    // A metre file with a missing Scale, and IFC4.3's scaled conversion with its grid factors.
    const metre = "#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#5=IFCPROJECTEDCRS('EPSG 3879',$,$,$,$,$,$);\n";
    assert.equal(georef.placementOf(metre + '#6=IFCMAPCONVERSION(#3,#5,25493950.,6677600.,0.,1.,0.,$);').scale, 1);
    const scaled = georef.placementOf(metre + '#6=IFCMAPCONVERSIONSCALED(#3,#5,100.,200.,0.,1.,0.,1.,0.9996,0.9996,1.);');
    assert.deepEqual([scaled.crs, scaled.scale, scaled.scaleZ, scaled.eastings], ['EPSG 3879', 0.9996, 1, 100], 'IfcMapConversionScaled');
    // IFC2X3: the property sets on the site.
    const x3 = ["#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#10=IFCPROPERTYSINGLEVALUE('Eastings',$,IFCLENGTHMEASURE(25493950.),$);",
      "#11=IFCPROPERTYSINGLEVALUE('Northings',$,IFCLENGTHMEASURE(6677600.),$);", "#12=IFCPROPERTYSINGLEVALUE('OrthogonalHeight',$,IFCLENGTHMEASURE(2.),$);",
      "#13=IFCPROPERTYSINGLEVALUE('XAxisAbscissa',$,IFCREAL(0.),$);", "#14=IFCPROPERTYSINGLEVALUE('XAxisOrdinate',$,IFCREAL(1.),$);",
      "#15=IFCPROPERTYSET('0abc',#2,'ePSet_MapConversion',$,(#10,#11,#12,#13,#14));", "#16=IFCPROPERTYSINGLEVALUE('Name',$,IFCLABEL('EPSG:3879'),$);",
      "#17=IFCPROPERTYSET('0abd',#2,'ePSet_ProjectedCRS',$,(#16));"].join('\n');
    const px = georef.placementOf(x3);
    assert.deepEqual([px.source, px.crs, px.eastings, px.northings, px.height, Math.round(px.rotation)], ['pset', 'EPSG:3879', 25493950, 6677600, 2, 90], 'ePSet_MapConversion');
    // TrueNorth alone places nothing.
    assert.equal(georef.placementOf(ifc4.split('\n').slice(0, 3).join('\n')), null, 'no conversion: no place on the map');
    assert.equal(georef.placementOf(''), null);
    return 'ok';
  });

  test('federation by the map: the matrix from the link\'s metres to the host\'s, and when the georeference is set aside', async (assert) => {
    const fed = D.require('data/federation');
    // Host at E 1000 N 2000 unturned, link at E 1010 N 2000 turned 90°: the link's (1, 0) is the host's (10, 1).
    const host = { eastings: 1000, northings: 2000, height: 0, rotation: 0, scale: 1, crs: 'EPSG 3879' };
    const link = { eastings: 1010, northings: 2000, height: 3, rotation: 90, scale: 1, crs: 'EPSG:3879' };
    const placed = fed.placeLink(host, link);
    assert.deepEqual([placed.how, placed.why], ['map', ''], 'the same system written two ways');
    assert.ok(near(down(apply(placed.matrix, up([1, 0, 0]))), [10, 1, 3]), 'link (1, 0, 0) at host (10, 1, 3): ' + down(apply(placed.matrix, up([1, 0, 0]))));
    assert.ok(near(down(apply(placed.matrix, up([0, 2, 1]))), [8, 0, 4]), 'link (0, 2, 1) at host (8, 0, 4)');
    // Both turned 30°: the link's origin 5 m along the host's X, its axes the host's.
    const r = Math.PI / 6;
    const h30 = Object.assign({}, host, { rotation: 30 });
    const l30 = Object.assign({}, h30, { eastings: 1000 + 5 * Math.cos(r), northings: 2000 + 5 * Math.sin(r) });
    const m = fed.placeLink(h30, l30).matrix;
    assert.ok(near(down(apply(m, up([0, 0, 0]))), [5, 0, 0]) && near(down(apply(m, up([0, 1, 0]))), [5, 1, 0]), 'turned alike: moved along the host\'s X');
    assert.equal(fed.placeLink(host, null).why, 'mixed', 'only the host georeferenced');
    assert.equal(fed.placeLink(null, link).matrix, null, 'only the link: origin to origin');
    assert.deepEqual([fed.placeLink(null, null).how, fed.placeLink(null, null).why], ['origin', '']);
    const other = fed.placeLink(host, Object.assign({}, link, { crs: 'EPSG:3006' }));
    assert.deepEqual([other.how, other.why], ['origin', 'crs'], 'different systems');
    const unknown = fed.placeLink(Object.assign({}, host, { crs: '' }), link);
    assert.deepEqual([unknown.how, unknown.why], ['map', 'crs-unknown'], 'a system not named: by the map, said');
    assert.deepEqual(['EPSG 3879', 'EPSG:3879', 'urn:ogc:def:crs:EPSG::3879', 'SWEREF 99 TM'].map(fed.crsKey), ['3879', '3879', '3879', '3006']);
    const named = (a, b) => { const p = fed.placeLink(Object.assign({}, host, { crs: a }), Object.assign({}, link, { crs: b })); return [p.how, p.why]; };
    assert.deepEqual(named('SWEREF 99 TM', 'EPSG:3006'), ['map', ''], 'a name and its code (P-573)');
    assert.deepEqual([named('SWEREF 99', 'EPSG:3006'), named('Lokalt', 'EPSG:3006')], [['origin', 'crs-name'], ['origin', 'crs-name']], 'a name that does not tell: not guessed');
    assert.deepEqual(named('Lokalt', 'lokalt'), ['map', 'crs-unknown'], 'the same unknown name in both: by the map, said');
    return 'ok';
  });

  test('federation by the map: a georeferenced link\'s meshes turned and moved into the host\'s (viz/model-draw federate)', async (assert) => {
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw'));
    const links = D.require('data/model-links');
    const fed = D.require('data/federation');
    const fixtures = D.require('tests/fixtures/ifc');
    const enc = new TextEncoder();
    const hostBytes = enc.encode(withMap(fixtures.ifcText({ walls: 2 }), { e: 1000, n: 2000, rot: 0 }));
    const linkBytes = enc.encode(withMap(fixtures.ifcText({ walls: 3 }), { e: 1010, n: 2000, rot: 90 }));
    const hp = await links.placementOf('fed-geo-a', hostBytes);
    const lp = await links.placementOf('fed-geo-k', linkBytes);
    assert.ok(hp && lp && Math.abs(lp.rotation - 90) < 1e-6 && lp.scale === 1, 'both read from their files: ' + JSON.stringify(lp));
    const placed = fed.placeLink(hp, lp);
    assert.equal(placed.how, 'map');
    const own = await draw.meshesOf('fed-geo-a', { bytes: hostBytes });
    const other = await draw.meshesOf('fed-geo-k', { bytes: linkBytes });
    const merged = await draw.federate(own, [{ slot: 1, meshes: other, geo: placed.matrix }]);
    const lid = Array.from(merged.byElement.keys()).find((id) => id >= 1e8);
    const mid = (m, st) => draw.toIfc(m.coordination, [0, 1, 2].map((k) => (st.min[k] + st.max[k]) / 2));
    const was = mid(other, other.stats.get(lid - 1e8));
    const now = mid(merged, merged.stats.get(lid));
    // Turned 90° and moved 10 m east: (x, y, z) → (10 - y, x, z).
    assert.ok(near(now, [10 - was[1], was[0], was[2]], 1e-3), 'the linked element where the map puts it: ' + now + ' from ' + was);
    const plain = await draw.federate(own, [{ slot: 1, meshes: other }]);
    assert.ok(near(mid(plain, plain.stats.get(lid)), was, 1e-3), 'without the map: origin to origin');
    return 'ok';
  }, 60000);

  test('merging by the map: where each linked file lands in the merged one, and why the map cannot tell (the core\'s rules, P-469)', async (assert) => {
    const fed = D.require('data/federation'); const georef = D.require('data/georef');
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
    const at = (g) => georef.diagnose(g ? withMap(text, Object.assign({ e: 674032.418, n: 6580821.973, rot: 0 }, g)) : text);
    const plan = (h, l) => fed.mergePlan(h, [l]);
    const why = (h, l) => { const p = plan(h, l); return p.refused ? p.links[0].why : p.links[0].how; };
    const moved = plan(at({}), at({ e: 674187.105, n: 6580903.664, rot: 33.7 }));
    assert.deepEqual([moved.refused, moved.moved, moved.keeps, moved.links[0].how, moved.links[0].far], [false, true, true, 'map', false]);
    assert.ok(Math.abs(moved.links[0].distance - Math.hypot(154.687, 81.691)) < 1e-3 && Math.abs(moved.links[0].rotation - 33.7) < 1e-6, JSON.stringify(moved.links[0]));
    assert.equal(why(at({}), at({})), 'same');
    assert.equal(plan(at({}), at({ e: 674032.718 })).links[0].how, 'map', 'also what compareGeoref calls the same place is moved, 0.3 m');
    assert.deepEqual([why(at(null), at(null)), plan(at(null), at(null)).keeps], ['origin', false]);
    assert.deepEqual([why(at({}), at(null)), why(at(null), at({}))], ['missing.link', 'missing.host']);
    assert.equal(why(at({}), at({ crs: 'EPSG:3011' })), 'crs');
    assert.equal(why(at({}), at({ crs: 'EPSG:5845', e: 674187.105 })), 'map', 'SWEREF 99 TM with RH 2000 is SWEREF 99 TM');
    assert.ok(plan(at({}), at({ crs: 'EPSG:5845' })).links[0].how === 'same' && plan(at({}), at({ e: 690000 })).links[0].far, 'far is said');
    const height = why(at({ vertical: 'RH 2000' }), at({ vertical: 'RH 70', e: 674187.105 }));
    assert.deepEqual([height, why(at({ vertical: 'RH 2000' }), at({ vertical: 'RH2000' })), why(at({ vertical: 'RH 2000' }), at({}))], ['vertical', 'same', 'same']);
    assert.deepEqual([why(at({}), at({ scale: 0.00099962 })), why(at({ scale: 1 }), at({ scale: 1, e: 674187.105 }))], ['scale', 'scale'], 'different scales, and one that does not fit millimetres');
    // The system by its name, as WKT and in a URN is the system of its code; a name the app does not know may be another (P-573).
    for (const crs of ['SWEREF 99 TM', 'SWEREF99_TM', 'EPSG 3006', 'urn:ogc:def:crs:EPSG::3006', 'SWEREF 99 TM + RH 2000', 'PROJCS["SWEREF99 TM",GEOGCS["SWEREF99",AUTHORITY["EPSG","4619"]],AUTHORITY["EPSG","3006"]]']) {
      const p = plan(at({}), at({ crs, e: 674187.105 })).links[0];
      assert.deepEqual([p.how, p.unknown], ['map', false], crs);
      assert.equal(plan(at({ crs }), at({})).links[0].how, 'same', crs + ' in the model');
    }
    assert.equal(why(at({ crs: 'SWEREF 99 TM' }), at({ crs: 'SWEREF 99 18 00' })), 'crs');
    assert.deepEqual([why(at({}), at({ crs: 'SWEREF 99' })), why(at({ crs: 'Lokalt' }), at({}))], ['crs-name', 'crs-name'], 'not guessed');
    const both = plan(at({ crs: 'Lokalt' }), at({ crs: 'Lokalt', e: 674187.105 })).links[0];
    assert.deepEqual([both.how, both.unknown], ['map', true], 'the same unknown name: said');
    const vertical = (a, b) => why(at({ vertical: a }), at({ vertical: b }));
    for (const v of ['EPSG:5613', '5613', 'RH2000 height', 'urn:ogc:def:crs:EPSG::5613']) assert.equal(vertical('RH 2000', v), 'same', v);
    assert.deepEqual([vertical('N2000', 'NN2000'), vertical('RH 2000', 'MSL'), vertical('MSL', 'MSL'), why(at({ crs: 'EPSG:5845' }), at({ vertical: 'RH 70' }))], ['vertical', 'vertical-name', 'same', 'vertical'], 'Finland\'s and Norway\'s heights differ');
    const wcs = at({}); wcs.wcs = wcs.wcs.map((v, i) => (i === 3 ? [5000, 0, 0] : v));
    assert.equal(why(at({}), wcs), 'wcs');
    const rigid = georef.diagnose(withMap(text, { e: 1, n: 2, rot: 0 }).replace(/IFCMAPCONVERSION\((#\d+,#\d+),[^;]*;/, 'IFCRIGIDOPERATION($1,IFCLENGTHMEASURE(1.),IFCLENGTHMEASURE(2.),$);'));
    assert.equal(why(at({}), rigid), 'operation');
    return 'ok';
  });

  test('merging by the map: the dialog says where the linked file lands, and offers only origin to origin when the map cannot tell (P-469)', async (assert) => {
    const datasets = D.require('data/datasets'); const imports = D.require('io/import');
    const text = D.require('tests/fixtures/ifc').ifcText;
    const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge'));
    const own = Object.getOwnPropertyDescriptor(bridge, 'runIfcMerge');
    /** @type {any[]} */ const asked = [];
    const open = async (link) => {
      await D.ensure(['draw'], () => D.require('data/model-links').write(made[0], [link]));
      return null;
    };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const add = async (name, content) => { const d = await imports.run(new File([content], name + '.ifc'), { format: 'model' }, null, name); made.push(d.id); return d; };
      const host = await add('Karttomt', withMap(text({ walls: 2, name: 'tomt.ifc' }), { e: 674032.418, n: 6580821.973, rot: 0 }));
      const near1 = await add('Karthus', withMap(text({ walls: 3, name: 'hus.ifc' }), { e: 674187.105, n: 6580903.664, rot: 33.7 }));
      const bare = await add('Utan karta', text({ walls: 3, name: 'utan.ifc' }));
      await open(near1.id);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'all in the store');
      bridge.runIfcMerge = async (base, others, guid, placement) => { asked.push([base.length > 0, others.length, guid, placement]); return { ok: false, error: 'model 1 has a IfcLinearPlacement (#5): …', code: 'georef_placement', report: null }; };
      shell.store.set({ selectedId: host.id });
      shell.activate('rita');
      const press = async () => {
        const button = await waitFor(() => { const b = root.querySelector('[data-model-files-merge]'); return b && (b.querySelector('button') || b); }, 60000, 'Slå ihop till en fil');
        /** @type {HTMLElement} */ (button).click();
        const body = await waitFor(() => document.querySelector('dialog[open] [data-model-merge-dialog]'), 10000, 'the dialog');
        const dlg = body.closest('dialog');
        const labels = Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button'));
        return { body, dlg, actions: labels.map((b) => [b.textContent.trim(), b.getAttribute('variant')]), click: (i) => /** @type {HTMLElement} */ (labels[i].querySelector('button') || labels[i]).click() };
      };
      const { t } = D.require('ui/base');
      const first = await press();
      const line = first.body.querySelector('[data-model-merge-place]');
      assert.equal(line.getAttribute('data-model-merge-place'), 'map', line.textContent);
      assert.ok(/Karthus/.test(line.textContent) && /174[,.]9/.test(line.textContent) && /33[,.]7/.test(line.textContent), 'where it lands: ' + line.textContent);
      assert.ok(!first.body.querySelector('[data-model-merge-refused]') && first.body.querySelector('[data-model-merge-keeps=""]'), 'nothing refused, the model\'s georeferencing kept');
      assert.deepEqual(first.actions.map((a) => a[0]), [t('common.cancel'), t('model.federation.merge.origin'), t('model.federation.merge.run')]);
      first.click(2);
      const toast = await waitFor(() => Array.from(document.querySelectorAll('.dm-toast[data-kind="error"]')).find((x) => /Karthus/.test(x.textContent || '')), 10000, 'the core\'s refusal in the app\'s words');
      assert.ok(!/IfcLinearPlacement/.test(toast.textContent || '') && toast.textContent.includes(t('model.federation.merge.refused')) && !toast.textContent.includes(t('common.error')), toast.textContent);
      assert.deepEqual(asked, [[true, 1, 'new', 'map']]);
      // The same system written two ways is laid by the map; the core compares the names, so its refusal is said as what it is.
      const spelled = await add('Kartnamn', withMap(text({ walls: 3, name: 'namn.ifc' }), { e: 674187.105, n: 6580903.664, rot: 33.7, crs: 'SWEREF 99 TM' }));
      const show = async (id) => {
        shell.store.set({ selectedId: bare.id });
        await open(id);
        await waitFor(() => !root.querySelector('[data-model-files-merge]'), 30000, 'another model shown');
        shell.store.set({ selectedId: host.id });
        return press();
      };
      // Other units (core 1.77.0): the person is asked, and nothing is merged without a yes.
      const confirm = D.require('ui/overlays').dialog.confirm; const units = /** @type {any[]} */ ([]);
      try {
        D.require('ui/overlays').dialog.confirm = async (words) => { units.push(words); return units.length > 2; };
        bridge.runIfcMerge = async (_a, _b, _c, _d, _e, convert) => { units.push(!!convert); return convert ? { ok: false, error: 'x', code: 'georef_crs', report: null } : { ok: false, error: 'model 1 has its length unit in METRE and the base in MILLIMETRE', code: 'units', report: null }; };
        const other = await show(spelled.id); other.click(2);
        await waitFor(() => units.length === 2, 10000, 'the question of units'); assert.ok(!Array.from(document.querySelectorAll('.dm-toast')).some((x) => (x.textContent || '').includes(t('model.federation.merge.busy'))), 'what was said while it worked does not lie over the question');
        assert.deepEqual(units, [false, t('model.federation.merge.units', { name: 'Kartnamn', host: 'Karttomt' })]);
        const again = await show(spelled.id); again.click(2);
        await waitFor(() => units.length === 5, 10000, 'the merge that converts'); assert.deepEqual(units.slice(2), [false, units[1], true]);
        // A file without a unit of a kind cannot be converted: said with its name in a dialog that stays, and in the log (G703).
        bridge.runIfcMerge = async (_a, _b, _c, _d, _e, convert) => ({ ok: false, error: convert ? 'model 1 has its area in None and the base in square_metre: only models of the same units are merged; convert it first' : 'model 1 has its length in metre and the base in millimetre: only models of the same units are merged; convert it first', code: 'units', report: null });
        const lacking = await show(spelled.id); lacking.click(2); const said = await waitFor(() => document.querySelector('dialog[open] [data-merge-unitless="area"]'), 10000, 'the unit that is missing');
        const area = t('model.federation.merge.unitless', { name: 'Kartnamn', host: 'Karttomt', kind: t('model.federation.merge.unitless.area') });
        assert.equal(said.textContent, area); assert.ok(!Array.from(document.querySelectorAll('.dm-toast')).some((x) => /square_metre/.test(x.textContent || '')), 'not in the core\'s words');
        assert.ok(Array.from(shell.logList.children).some((x) => x.textContent.includes(area)), 'in the log');
        /** @type {any} */ (said.closest('dialog').querySelector('.dm-dialog-actions dm-button button')).click(); await waitFor(() => !document.querySelector('dialog[open]'), 10000, 'closed');
      } finally { D.require('ui/overlays').dialog.confirm = confirm; }
      document.querySelectorAll('.dm-toast').forEach((x) => x.remove());
      bridge.runIfcMerge = async () => ({ ok: false, error: 'model 1 is in SWEREF 99 TM and the base in EPSG:3006: …', code: 'georef_crs', report: null });
      const named = await show(spelled.id);
      assert.equal(named.body.querySelector('[data-model-merge-place]').getAttribute('data-model-merge-place'), 'map', named.body.textContent);
      named.click(2);
      const words = t('model.federation.merge.why.spelled', { name: 'Kartnamn', host: 'Karttomt', other: 'SWEREF 99 TM', own: 'EPSG:3006' });
      await waitFor(() => Array.from(document.querySelectorAll('.dm-toast[data-kind="error"]')).some((x) => (x.textContent || '').includes(words)), 10000, 'the refusal of the names');
      bridge.runIfcMerge = async (base, others, guid, placement) => { asked.push([base.length > 0, others.length, guid, placement]); return { ok: false, error: 'model 1 has a IfcLinearPlacement (#5): …', code: 'georef_placement', report: null }; };
      // A set there twice in the merged file: the toast says so in the app's words, not the core's (P-2273).
      const twin = 'IfcWall 2O2Fr$t4X7Zf8NOew3FLOH has 2 sets named Pset_WallCommon';
      bridge.runIfcMerge = async () => ({ ok: false, error: 'the merged model has 1 issues that its inputs do not have, the first: ' + twin, code: '', report: { issues: [{ check: 'rule', ifc_class: 'IfcWall', attribute: 'IsDefinedBy', message: twin, count: 1 }] } });
      const twice = await show(spelled.id); twice.click(2);
      const told = await waitFor(() => Array.from(document.querySelectorAll('.dm-toast[data-kind="error"]')).find((x) => /Pset_WallCommon/.test(x.textContent || '')), 20000, 'the refusal of a set there twice');
      assert.ok(told.textContent.includes(t('finding.sets.twice', { n: '2', set: 'Pset_WallCommon' })) && !/sets named|issues that/.test(told.textContent), told.textContent);
      told.remove();
      const count = shell.store.get().datasets.length;
      bridge.runIfcMerge = async (base) => ({ ok: true, bytes: base, error: null, report: { inputs: [{ products_added: 1, lost: [{ relationship: 'IfcRelDefinesByType', global_id: 'x', ifc_class: 'IfcWall', name: 'V1', to_class: 'IfcWallType', to_name: 'YV2', kept_class: 'IfcWallType', kept_name: 'YV1' }] }] } });
      const ending = await show(spelled.id); ending.click(2);
      const loss = await waitFor(() => document.querySelector('dialog[open] [data-merge-lost="1"]'), 10000, 'what does not come along');
      assert.ok(/V1/.test(loss.textContent) && /YV2/.test(loss.textContent) && /YV1/.test(loss.textContent), loss.textContent);
      const answers = Array.from(loss.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button'));
      assert.deepEqual(answers.map((b) => b.textContent.trim()), [t('common.cancel'), t('model.federation.merge.lost.run')]);
      /** @type {HTMLElement} */ (answers[0].querySelector('button') || answers[0]).click();
      await waitFor(() => !document.querySelector('dialog[open]'), 10000, 'the dialog closed');
      await new Promise((r) => setTimeout(r, 300));
      assert.equal((await datasets.list()).length, count, 'no model made');
      bridge.runIfcMerge = async (base, others, guid, placement) => { asked.push([base.length > 0, others.length, guid, placement]); return { ok: false, error: 'model 1 has a IfcLinearPlacement (#5): …', code: 'georef_placement', report: null }; };
      // A linked file without a map conversion: said, and only the explicit choice.
      shell.store.set({ selectedId: bare.id });
      await open(bare.id);
      await waitFor(() => !root.querySelector('[data-model-files-merge]'), 30000, 'another model shown');
      shell.store.set({ selectedId: host.id });
      const second = await press();
      assert.equal(second.body.querySelector('[data-model-merge-place]').getAttribute('data-model-merge-place'), 'refuse:missing.link');
      assert.ok(second.body.querySelector('[data-model-merge-refused]'), 'what to do');
      assert.deepEqual(second.actions.map((a) => a[0]), [t('common.cancel'), t('model.federation.merge.origin')], 'no merge by the map');
      assert.ok(second.actions.every((a) => a[1] !== 'primary'), 'no primary button for the choice');
      second.click(1);
      await waitFor(() => asked.length === 2, 10000, 'merged on request');
      assert.deepEqual(asked[1], [true, 1, 'new', 'origin']);
    } finally {
      document.querySelectorAll('dialog[open]').forEach((d) => /** @type {HTMLDialogElement} */ (d).close());
      if (own) Object.defineProperty(bridge, 'runIfcMerge', own); else delete bridge.runIfcMerge;
      document.querySelectorAll('.dm-toast').forEach((x) => x.remove());
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);

  test('merging by the map: Python lays a turned link where the map has it, the model\'s conversion the only one (core 1.55.0, P-470)', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge'); const georef = D.require('data/georef');
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw'));
    const text = D.require('tests/fixtures/ifc').ifcText; const enc = new TextEncoder(); const dec = new TextDecoder();
    const host = withMap(text({ walls: 2 }), { e: 674032.418, n: 6580821.973, rot: -12 });
    const link = withMap(text({ walls: 3 }), { e: 674187.105, n: 6580903.664, rot: 33.7 });
    /** The middle of a named wall on the map, drawn by web-ifc and carried by the file's own conversion. */
    const wallAt = async (key, source, name) => {
      const id = Number((new RegExp(`#(\\d+)=\\s*IFCWALL\\('[^']*',#\\d+,'[^']* ${name}'`).exec(source) || [])[1]);
      const m = await draw.meshesOf(key, { bytes: enc.encode(source) }); const st = m.stats.get(id); const place = georef.placementOf(source);
      assert.ok(st && place, name + ' drawn and the file placed');
      // The corners of the wall's box are turned with it, so the middle of its drawn vertices' extent is its own middle.
      const p = draw.toIfc(m.coordination, [0, 1, 2].map((k) => (st.min[k] + st.max[k]) / 2));
      return georef.toMap(place, p[0], p[1]).concat(p[2] + place.height);
    };
    const was = await wallAt('merge-link', link, '2\\.3');
    const out = await bridge.runIfcMerge(enc.encode(host), [enc.encode(link)], 'new');
    assert.ok(out.ok, 'merged: ' + JSON.stringify([out.error, out.code]));
    const merged = dec.decode(/** @type {Uint8Array} */ (out.bytes));
    const place = out.report.inputs[0].placement;
    assert.deepEqual([place.by, place.why, Math.round(place.rotation * 1e6) / 1e6], ['map', 'moved', 45.7]);
    const planned = D.require('data/federation').mergePlan(georef.diagnose(host), [georef.diagnose(link)]).links[0];
    assert.ok(Math.abs(planned.distance - Math.hypot(...place.offset)) < 1e-6 && Math.abs(planned.rotation - place.rotation) < 1e-6, 'as the dialog says before: ' + JSON.stringify([planned, place]));
    const now = await wallAt('merge-out', merged, '2\\.3');
    assert.ok(near(was, now, 0.001), 'the link\'s wall on its place on the map, to a millimetre: ' + JSON.stringify([was, now]));
    assert.equal((merged.match(/=IFCMAPCONVERSION\(/g) || []).length, 1, 'one conversion');
    assert.equal(georef.placementOf(merged).eastings, 674032.418, 'the model\'s');
    assert.equal((merged.match(/=IFCBUILDINGSTOREY\(/g) || []).length, 2, 'the storeys shared');
    // Refused with the code the app words; origin to origin on request.
    const bare = enc.encode(text({ walls: 3 }));
    const refused = await bridge.runIfcMerge(enc.encode(host), [bare], 'new');
    assert.deepEqual([refused.ok, refused.code], [false, 'georef_missing']);
    const origin = await bridge.runIfcMerge(enc.encode(host), [bare], 'new', 'origin');
    assert.ok(origin.ok && origin.report.inputs[0].placement.why === 'chosen', 'origin to origin on request: ' + JSON.stringify(origin.error || ''));
    return 'ok';
  }, 300000);
})();
