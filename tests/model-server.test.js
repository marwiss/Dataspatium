// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for large models from the server (OB-20.1, step 4): a binary glTF built here is read in the worker into the meshes the
 * 3D view draws, a model dataset is made from it and the named queries through injected server calls, and viz/model-draw finds
 * the server's geometry when the dataset has no IFC file. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const gltf = D.require('engines/gltf');
  const modelServer = D.require('data/model-server');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const created = [];

  /** A GLB with a unit cube used by two elements under a storey node, under a root that turns Z up into Y up; the elements stand at `wall` and `slab`, and `more` is what the storey, the wall and the slab say beyond that. */
  function glb(wall = [0, 0, 0], slab = [10, 0, 0], more = [{}, {}, {}]) {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
    const indices = new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]);
    const bin = new Uint8Array(positions.byteLength + indices.byteLength);
    bin.set(new Uint8Array(positions.buffer), 0); bin.set(new Uint8Array(indices.buffer), positions.byteLength);
    const json = {
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
      nodes: [
        { name: 'root', matrix: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1], children: [1] },
        { name: '2PlanGuid0000000000000', extras: Object.assign({ class: 'IfcBuildingStorey', step: 7 }, more[0]), children: [2, 3] },
        { name: '1WallGuid000000000000A', mesh: 0, translation: wall, extras: Object.assign({ class: 'IfcWall', step: 101, storey: '2PlanGuid0000000000000' }, more[1]) },
        { name: '1SlabGuid000000000000B', mesh: 1, translation: slab, extras: Object.assign({ class: 'IfcSlab', step: 102, storey: '2PlanGuid0000000000000' }, more[2]) },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }, { primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 1 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.9, 0.2, 0.2, 1] } }, { pbrMetallicRoughness: { baseColorFactor: [0.2, 0.2, 0.9, 0.5] } }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }, { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }],
      buffers: [{ byteLength: bin.byteLength }],
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
    const pad = (n) => (4 - (n % 4)) % 4;
    const jsonLen = jsonBytes.length + pad(jsonBytes.length); const binLen = bin.length + pad(bin.length);
    const out = new Uint8Array(12 + 8 + jsonLen + 8 + binLen);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
    dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4E4F534A, true); out.set(jsonBytes, 20); out.fill(0x20, 20 + jsonBytes.length, 20 + jsonLen);
    dv.setUint32(20 + jsonLen, binLen, true); dv.setUint32(24 + jsonLen, 0x004E4942, true); out.set(bin, 28 + jsonLen);
    return out;
  }

  test('model server: a model at map coordinates is moved near the origin and says so, and a part far from the rest has an origin of its own (P-1903)', async (assert) => {
    const [E, N] = [672345.678, 6580123.456]; const draw = D.require('viz/model-draw'); const near = await gltf.meshes(glb()); let worst = 0;
    const same = (got, want, what) => { got.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - want[k])); }); assert.ok(got.length === want.length && got.every((v, k) => Math.abs(v - want[k]) < 0.001), `${what}: ${got.join()} for ${want.join()}`); };
    // The corners' own box in the model's coordinates, Z up, as the meshes give them.
    const boxOf = (m, id) => {
      const lo = [Infinity, Infinity, Infinity]; const hi = lo.map((v) => -v);
      for (let r = 0; r < m.ranges.length; r += 4) if (m.ranges[r] === id) { const b = m.batches[m.ranges[r + 1]]; for (let k = m.ranges[r + 2]; k < m.ranges[r + 2] + m.ranges[r + 3]; k++) draw.toIfc(m.coordination, Array.from(b.positions.slice(b.index[k] * 3, b.index[k] * 3 + 3))).forEach((v, a) => { lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }); }
      return lo.concat(hi);
    };
    const bytes = glb([E, N, 5], [E + 10, N, 5]); const m = await gltf.meshes(bytes);
    assert.equal(near.coordination, null, 'a model near its origin stays');
    assert.ok(m.coordination && m.batches.every((b) => !b.origin && b.positions instanceof Float32Array && b.positions.every((v) => Math.abs(v) < 5000)), 'near the origin of the view, in single precision');
    same(boxOf(m, 101), [E, N, 5, E + 1, N + 1, 6], 'the wall'); same(boxOf(m, 102), [E + 10, N, 5, E + 11, N + 1, 6], 'the slab');
    m.stats.forEach((s, k) => same([s[1], s[2]].concat(s[5]), [near.stats[k][1], near.stats[k][2]].concat(near.stats[k][5]), 'area, volume and measures of #' + s[0]));
    assert.deepEqual(D.require('io/exporters/model-shapes').movedBy(m), [672000, 6580000, 0], 'an exported STL says what was taken away');
    // The first element near the origin and the other at map coordinates: nothing is moved, and the other has an origin of its own.
    const apart = await gltf.meshes(glb([0, 0, 0], [E, N, 5])); assert.equal(apart.coordination, null);
    assert.deepEqual(apart.batches.map((b) => [b.positions.constructor.name, b.origin || null]), [['Float32Array', null], ['Float64Array', [672000, 0, -6580000]]]);
    same(boxOf(apart, 102), [E, N, 5, E + 1, N + 1, 6], 'the slab alone'); same([apart.stats.find((s) => s[0] === 102)[2]], [1], 'its volume');
    // A file from elsewhere keeps its coordinates, which its importer takes an origin from.
    const own = await gltf.meshes(bytes, { sequential: true }); assert.equal(own.coordination, null); same(boxOf(own, 1), [E, N, 5, E + 1, N + 1, 6], 'an imported file');
    return 'worst ' + worst.toFixed(6) + ' m';
  });

  test('model server: a binary glTF becomes the meshes the view draws, one element per node with its id, class, storey, box and colour', async (assert) => {
    const m = await gltf.meshes(glb());
    assert.equal(m.elements, 2, 'the storey node has no mesh and is no element');
    assert.deepEqual(m.nodes.map((n) => [n.id, n.guid, n.cls, n.storey]), [[101, '1WallGuid000000000000A', 'IfcWall', '2PlanGuid0000000000000'], [102, '1SlabGuid000000000000B', 'IfcSlab', '2PlanGuid0000000000000']]);
    assert.equal(m.batches.length, 2, 'one batch per colour');
    assert.deepEqual(Array.from(m.ranges), [101, 0, 0, 36, 102, 1, 0, 36], 'id, batch, first index, count');
    const wall = m.stats.find((s) => s[0] === 101); const slab = m.stats.find((s) => s[0] === 102);
    assert.ok(Math.abs(wall[1] - 6) < 1e-6 && Math.abs(wall[2] - 1) < 1e-6, 'area 6 and volume 1 of a unit cube: ' + wall[1] + ', ' + wall[2]);
    // Z up became Y up: the cube's z extent 0..1 lies on y, and its y extent 0..1 on -z.
    assert.deepEqual(wall[3].map((v) => Math.round(v * 1000) / 1000), [0, 0, -1]); assert.deepEqual(wall[4].map((v) => Math.round(v * 1000) / 1000), [1, 1, 0]);
    assert.deepEqual(slab[3].map((v) => Math.round(v * 1000) / 1000), [10, 0, -1], 'the translation came along');
    assert.deepEqual(wall[5].map((v) => Math.round(v * 1000) / 1000), [1, 1, 1, 1], 'the take-off measures of a unit cube: plan area, side area, length and height (PLAN AI)');
    const b = m.batches[0];
    assert.deepEqual([b.positions.length, b.normals.length, b.ids.length, b.index.length], [72, 72, 72, 36], 'the cube has sharp edges: four corners for each of its six faces');
    assert.deepEqual(Array.from(b.ids.slice(0, 3)), [0, 0, 101], 'the element id as three bytes, high first');
    assert.ok(Math.abs(Math.hypot(b.normals[0], b.normals[1], b.normals[2]) - 1) < 1e-6, 'flat normals made and normalised');
    assert.ok(Array.from(b.normals).every((v) => Math.abs(v) < 1e-6 || Math.abs(Math.abs(v) - 1) < 1e-6), 'every normal stands straight out from its face');
    assert.deepEqual(b.color, [0.9, 0.2, 0.2, 1]);
    assert.equal(m.coordination, null);
    return 'ok';
  });

  test('model server: a large model from the server becomes a dataset with the elements as rows, the geometry kept, and the view draws it without the file', async (assert) => {
    const calls = [];
    const io = {
      geometry: async (_c, documentId, versionIndex, o) => { calls.push(['geometry', documentId, versionIndex, o.lod]); return glb().buffer; },
      query: async (_c, documentId, versionIndex, name, params) => {
        calls.push(['query', name, params.class || '']);
        if (name === 'storeys') return { name, columns: ['global_id', 'name', 'elevation', 'elements', 'spaces'], rows: [['2PlanGuid0000000000000', 'Plan 1', 0, 2, 0]], truncated: false };
        if (name === 'elements' && params.class === 'IfcWall') return { name, columns: ['global_id', 'class', 'name', 'container'], rows: [['1WallGuid000000000000A', 'IfcWall', 'Vägg A', 'Plan 1']], truncated: false };
        if (name === 'elements') return { name, columns: ['global_id', 'class', 'name', 'container'], rows: [], truncated: false };
        throw new Error('unknown query ' + name);
      },
    };
    const connector = { id: 'cde-test', name: 'Testserver', baseUrl: 'https://cde.example.test/' };
    const t0 = performance.now();
    const mark = (what) => console.log('DATASPATIUM-LOG: [model server test] ' + what + ' at ' + Math.round(performance.now() - t0) + ' ms');
    mark('start');
    const meta = await modelServer.fetchLarge(connector, { project_id: 'p1', name: 'Projektet' }, { documentId: 'doc-1', versionIndex: 2, filename: 'hus.ifc', reference: 'r1' }, { lod: 'box', io, onProgress: () => mark('parsed') });
    mark('fetched');
    created.push(meta.id);
    assert.equal(meta.kind, 'model');
    assert.equal(meta.name, 'hus');
    assert.ok(calls.some((c) => c[0] === 'geometry' && c[3] === 'box') && calls.some((c) => c[1] === 'storeys') && calls.filter((c) => c[1] === 'elements').length === 2, JSON.stringify(calls));
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    const rows = await datasets.query(meta.id);
    const pick = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [pick(r, 'id'), pick(r, 'guid'), pick(r, 'typ'), pick(r, 'kategori'), pick(r, 'namn'), pick(r, 'vaning')]),
      [[101, '1WallGuid000000000000A', 'IfcWall', 'byggdel', 'Vägg A', 'Plan 1'], [102, '1SlabGuid000000000000B', 'IfcSlab', 'byggdel', '', 'Plan 1']], 'a row per element, named by the query');
    assert.ok(modelServer.isServer(meta) && meta.model.lod === 'box' && meta.model.elements === 2 && meta.model.storeys[0].name === 'Plan 1', JSON.stringify(meta.model));
    assert.ok(meta.source && meta.source.cde && meta.source.cde.documentId === 'doc-1' && meta.source.cde.versionIndex === 2 && meta.source.large.lod === 'box', 'the CDE source as a fetched model has it');
    mark('rows read');
    const kept = await modelServer.geometry(meta.id);
    assert.ok(kept && kept.bytes.length === glb().length, 'the glTF kept with the dataset');
    mark('geometry read');
    assert.equal(await D.require('data/model').original(meta.id), null, 'no IFC file');
    mark('original checked');
    const drawn = await D.require('viz/model-draw').meshesOf(meta.id);
    mark('meshes drawn');
    assert.ok(drawn.elements === 2 && drawn.byElement.has(101) && drawn.byElement.has(102) && drawn.stats.get(102).max[0] === 11, 'the view reads the server geometry');
    return 'ok';
  });

  const server = { id: 'cde-test', name: 'Testserver', baseUrl: 'https://cde.example.test/' };
  const file = { documentId: 'doc-1', versionIndex: 2, filename: 'hus.ifc', reference: 'r1' };
  const status = (code, more = {}) => Object.assign(new Error('svar ' + code), { status: code }, more);
  const errorOf = (p) => p.then(() => null, (err) => err);

  test('model server: the names and the storeys come with the geometry, as text whatever they hold, without a question to the graph (P-2284)', async (assert) => {
    const odd = '<b onclick="x">Vägg</b> & "A"'; const plan = 'Plan <1> "bv"'; const said = [{ class: undefined, storey: '2PlanGuid0000000000000', name: plan, elevation: 2.5 }, { name: odd }, { name: null }];
    const asked = []; const io = { geometry: async () => glb([0, 0, 0], [10, 0, 0], said), query: async (_c, _d, _v, name) => { asked.push(name); throw status(404); } };
    const meta = await modelServer.fetchLarge(server, { project_id: 'p1', name: 'Projektet' }, file, { io }); created.push(meta.id);
    const cols = (await datasets.columns(meta.id)).map((c) => c.name); const rows = await datasets.query(meta.id); const at = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [at(r, 'guid'), at(r, 'namn'), at(r, 'vaning')]), [['1WallGuid000000000000A', odd, plan], ['1SlabGuid000000000000B', '', plan]]);
    assert.deepEqual([meta.model.storeys, asked], [[{ name: plan, elevation: 2.5 }], []]);
    // Older geometry says neither: the graph is asked, and only for what is missing.
    const half = { geometry: async () => glb([0, 0, 0], [10, 0, 0], [{ name: 'Plan 1', elevation: null }, {}, {}]), query: async (_c, _d, _v, name, p) => { asked.push(name + ' ' + (p.class || '')); return { columns: ['global_id', 'name', 'container'], rows: p.class === 'IfcWall' ? [['1WallGuid000000000000A', 'Vägg A', 'Plan 1']] : [] }; } };
    const older = await modelServer.fetchLarge(server, { project_id: 'p1', name: 'Projektet' }, file, { io: half }); created.push(older.id);
    assert.deepEqual([asked, (await datasets.query(older.id)).map((r) => at(r, 'namn'))], [['elements IfcWall', 'elements IfcSlab'], ['Vägg A', '']]);
    return 'ok';
  });

  test('model server: the geometry is waited for while the server makes it, as long as it says; what cannot be made is final, Avbryt stops at once, and a server that never ends is given up (P-2284)', async (assert) => {
    const count = async () => (await datasets.list()).length; const before = await count(); const project = { project_id: 'p1', name: 'Projektet' };
    /** Answers 409 `n` times, then the geometry, and notes how long each wait was to be. */
    const busy = (n, more, last) => { const waits = []; let asked = 0; return { waits, get asked() { return asked; }, io: { query: async () => null, sleep: async (ms) => { waits.push(ms); }, geometry: async () => { asked += 1; if (asked <= n) throw status(409, more); if (last) throw last; return glb(); } } }; };
    const three = busy(3, { retryAfter: 7 }); const told = []; const meta = await modelServer.fetchLarge(server, project, file, { io: three.io, onWait: (s) => told.push(s) }); created.push(meta.id);
    assert.deepEqual([three.asked, three.waits], [4, [7000, 7000, 7000]]); assert.ok(told.length >= 1 && told[0] >= 0);
    const silent = busy(1, {}); created.push((await modelServer.fetchLarge(server, project, file, { io: silent.io })).id); assert.deepEqual(silent.waits, [5000], 'no Retry-After');
    const made = await count(); assert.equal(made, before + 2);
    const gone = busy(1, { retryAfter: 2 }, status(404, { message: 'the file has no geometry' })); const final = await errorOf(modelServer.fetchLarge(server, project, file, { io: gone.io }));
    assert.deepEqual([final.status, final.message, gone.asked], [404, 'the file has no geometry', 2], 'not asked again');
    const never = busy(Infinity, { retryAfter: 60 }); const slow = await errorOf(modelServer.fetchLarge(server, project, file, { io: never.io, mostSeconds: 59 }));
    assert.deepEqual([slow.message, never.asked], [t('large.err.slow', { n: 1 }), 1]);
    // Real waits: stopped in the middle of one, and given up after the time there is.
    const stop = new AbortController(); const real = busy(Infinity, { retryAfter: 30 }); delete real.io.sleep; const t0 = performance.now();
    const stopped = errorOf(modelServer.fetchLarge(server, project, file, { io: real.io, signal: stop.signal })); setTimeout(() => stop.abort(), 150);
    assert.deepEqual([(await stopped).kind, real.asked], ['aborted', 1]); assert.ok(performance.now() - t0 < 10000, 'at once');
    const ends = busy(Infinity, { retryAfter: 0.2 }); delete ends.io.sleep; const given = await errorOf(modelServer.fetchLarge(server, project, file, { io: ends.io, mostSeconds: 1 }));
    assert.equal(given.message, t('large.err.slow', { n: 1 })); assert.ok(ends.asked >= 2 && ends.asked <= 6, 'asked ' + ends.asked);
    assert.equal(await count(), made, 'nothing is left of what was not fetched'); return 'ok';
  }, 60000);

  test('model server: a server that only reads one element at a time is asked for nothing else, and is waited for too (P-2284)', async (assert) => {
    const opencde = D.require('api/families/opencde'); const project = { project_id: 'p1', name: 'Projektet' };
    let caps = /** @type {any} */ ({ extensions: { ifc_queries: { enabled: true, names: ['entity', 'element-properties'] } } }); let listed = 0; const asked = []; const waits = []; let busy = 1;
    const answer = entityIo(true, []).query; const names = (c, d, v) => opencde.ifcQueriesOffered(c, d, v, { caps, list: async () => { listed += 1; return ['entity']; } });
    const io = { geometry: async () => glb(), names, sleep: async (ms) => { waits.push(ms); }, query: async (c, d, v, name, p) => { asked.push(name); if (busy-- > 0) throw status(409, { retryAfter: 3 }); return answer(c, d, v, name, p); } };
    {
      const meta = await modelServer.fetchLarge(server, project, file, { io }); created.push(meta.id);
      assert.deepEqual([asked, meta.model.asks, meta.model.storeys], [[], ['entity', 'element-properties'], []], 'no lists of storeys or elements, though the extension is on');
      const cde = { connectorId: 'cde-test', documentId: 'doc-1', versionIndex: 2 }; const told = [];
      const got = await modelServer.readElement(cde, '1WallGuid000000000000A', { connector: server, io, onWait: (n) => told.push(n) });
      assert.ok(got.attributes.some((a) => a.value === 'V-12') && got.properties.some((p) => p.varde === 'EI60')); assert.deepEqual([asked, waits], [['entity', 'entity', 'element-properties'], [3000]]); assert.ok(told.length >= 1);
      busy = Infinity; const slow = await errorOf(modelServer.readElement(cde, '1WallGuid000000000000A', { connector: server, io, mostSeconds: 2 })); assert.equal(slow.message, t('large.err.slow', { n: 1 }));
      const stop = new AbortController(); stop.abort(); assert.equal((await errorOf(modelServer.readElement(cde, '1WallGuid000000000000A', { connector: server, io, signal: stop.signal }))).kind, 'aborted');
      // On but with nothing for one element, off, and a server that names none in what it announces.
      asked.length = 0; busy = 0;
      for (const x of [{ enabled: true, names: ['storeys'] }, { enabled: true, names: [] }, { enabled: false }]) { caps = { extensions: { ifc_queries: x } }; const none = await errorOf(modelServer.readElement(cde, '1WallGuid000000000000A', { connector: server, io })); assert.deepEqual([none.told, none.message], [true, t('model.server.read.none')]); }
      assert.deepEqual([asked.length, listed], [0, 0]); caps = { extensions: { ifc_queries: { enabled: true } } }; const old = await modelServer.readElement(cde, '1WallGuid000000000000A', { connector: server, io });
      assert.deepEqual([listed, old.properties, asked], [1, null, ['entity']]);
    }
    return 'ok';
  }, 60000);

  test('model server: Stor modell is offered only where the server gives geometry; while it makes it the dialog says so and Avbryt stops it (P-2284)', async (assert) => {
    await D.ensure(['cde', 'sources']); const opencde = D.require('api/families/opencde'); const waitFor = async (fn, what) => { for (const t0 = performance.now(); ;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 20000) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 30)); } };
    const connector = Object.assign({ family: { type: 'opencde', bcfVersions: ['3.0'], documents: true } }, server); const own = {}; let gives = false; let asked = 0; let error = status(409, { retryAfter: 30 });
    const stubs = { signedIn: () => true, rights: async () => ({ project: [], topic: [], comment: [] }), filesList: async () => [Object.assign({ model: true }, file)], canGeometry: async () => gives, ifcGeometry: async () => { asked += 1; throw error; } };
    for (const [k, v] of Object.entries(stubs)) { own[k] = opencde[k]; opencde[k] = v; }
    const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click(); const dialog = (q) => document.querySelector('dialog[open] ' + q);
    const logged = []; const view = D.require('ui/api/opencde-view').create({ connector, ctx: {}, log(x) { logged.push(x); }, onDataset() { throw new Error('no dataset is made'); }, onConnector() {} }); document.body.appendChild(view.el);
    try {
      const s = view.state; s.projects = [{ project_id: 'a', name: 'A' }]; s.projectId = 'a'; await view.loadFiles();
      await waitFor(() => view.el.querySelector('[data-opencde-file="hus.ifc"]'), 'the file'); assert.ok(!view.el.querySelector('[data-opencde-large-button]'), 'not offered');
      assert.ok(!/ifc_geometry/.test(t('large.err.unsupported')), 'said in plain words');
      gives = true; await view.loadFiles(); const open = async () => { press(await waitFor(() => view.el.querySelector('[data-opencde-large-button]'), 'Stor modell')); const body = await waitFor(() => dialog('[data-opencde-large]'), 'the choice'); press(Array.from(body.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop()); };
      // In a narrow card the name stays readable and the buttons go under it.
      const large = await waitFor(() => view.el.querySelector('[data-opencde-large-button]'), 'the button'); const line = /** @type {HTMLElement} */ (view.el.querySelector('[data-opencde-file="hus.ifc"]')); line.style.width = '240px';
      const name = line.querySelector('.dm-truncate').getBoundingClientRect(); assert.ok(name.width >= 160, `the name is ${name.width} px`); assert.ok(line.scrollWidth <= 241, `the row is ${line.scrollWidth} px`); assert.ok(large.getBoundingClientRect().top >= name.bottom - 1, 'the button is under the name'); line.style.width = '';
      await open(); const bar = await waitFor(() => dialog('[data-waiting][indeterminate]'), 'the wait'); const box = bar.closest('dialog');
      assert.ok(box.textContent.includes(t('large.waiting', { n: 0 }).slice(0, 30)), box.textContent);
      press(box.querySelector('.dm-dialog-actions dm-button')); await waitFor(() => !s.fetching, 'stopped'); assert.deepEqual([asked, s.error], [1, '']);
      // What the server cannot make is told in the server's own words.
      error = status(404, { message: 'Testserver: Filen har ingen form' }); await waitFor(() => !document.querySelector('dialog[open]'), 'closed'); await open(); await waitFor(() => asked === 2 && !s.fetching, 'refused');
      assert.ok((s.error + view.el.textContent).includes('Filen har ingen form'), s.error);
    } finally { for (const k of Object.keys(stubs)) opencde[k] = own[k]; view.el.remove(); document.querySelectorAll('dialog[open]').forEach((d) => /** @type {any} */ (d).close()); }
    return 'ok';
  }, 90000);

  /** A server that offers the element's properties (the query proposed to Dataregium) or only its attributes. */
  function entityIo(withProperties, calls) {
    return {
      names: async () => (withProperties ? ['entity', 'property', 'element-properties'] : ['entity', 'property']),
      query: async (_c, documentId, versionIndex, name, params) => {
        calls.push([name, documentId, versionIndex, params.global_id]);
        if (name === 'entity') return { name, columns: ['global_id', 'class', 'step_id', 'attributes', 'references', 'referenced_by'], rows: [['1WallGuid000000000000A', 'IfcWall', 101, { GlobalId: '1WallGuid000000000000A', model_id: 'm', step_id: 101, ifc_class: 'IfcWall', Name: 'Vägg A', Tag: 'V-12', PredefinedType: 'SOLIDWALL', PredefinedType__type: 'IfcWallTypeEnum', Description: null, Layers: [1, 2] }, {}, {}]], truncated: false };
        if (name === 'element-properties') return { name, columns: ['pset', 'property', 'value', 'type', 'source'], rows: [['Pset_WallCommon', 'IsExternal', true, 'IFCBOOLEAN', 'occurrence'], ['Pset_Egen', 'Skikt', ['Gips', 'Regel'], 'IFCLABEL', 'occurrence'], ['Pset_Egen', 'Gränser', null, null, 'occurrence'], ['Pset_Egen', 'Tom', null, 'IFCLABEL', 'occurrence'], ['Pset_WallCommon', 'FireRating', 'EI60', 'IFCLABEL', 'type']], truncated: withProperties === 'cut' };
        throw new Error('unknown query ' + name);
      },
    };
  }

  test('model server: an element of a model from the server is read there on asking, its attributes and, where the server offers them, its properties (PLAN 25 T2)', async (assert) => {
    const connector = { id: 'cde-test', name: 'Testserver', baseUrl: 'https://cde.example.test/' };
    const cde = { connectorId: 'cde-test', host: 'cde.example.test', documentId: 'doc-1', versionIndex: 2 };
    const calls = [];
    const got = await modelServer.readElement(cde, '1WallGuid000000000000A', { connector, io: entityIo(true, calls) });
    assert.deepEqual(got.attributes, [{ name: 'Layers', value: '1, 2' }, { name: 'Name', value: 'Vägg A' }, { name: 'PredefinedType', value: 'SOLIDWALL' }, { name: 'Tag', value: 'V-12' }], 'the IFC attributes, without the graph\'s bookkeeping, the value types and the empty ones');
    assert.deepEqual(got.properties, [
      { uppsattning: 'Pset_WallCommon', namn: 'IsExternal', varde: 'true', kalla: '', sammansatt: false },
      { uppsattning: 'Pset_Egen', namn: 'Skikt', varde: 'Gips, Regel', kalla: '', sammansatt: false },
      { uppsattning: 'Pset_Egen', namn: 'Gränser', varde: '', kalla: '', sammansatt: true },
      { uppsattning: 'Pset_Egen', namn: 'Tom', varde: '', kalla: '', sammansatt: false },
      { uppsattning: 'Pset_WallCommon', namn: 'FireRating', varde: 'EI60', kalla: 'typ', sammansatt: false },
    ], 'IFC-DB\'s form (SA-368): in the server\'s order, a list joined, a compound value without value and type marked, the type\'s marked');
    assert.equal(got.truncated, false);
    const cut = await modelServer.readElement(cde, '1WallGuid000000000000A', { connector, io: entityIo('cut', []) });
    assert.equal(cut.truncated, true, 'a list the server cut says so');
    assert.deepEqual(calls, [['entity', 'doc-1', 2, '1WallGuid000000000000A'], ['element-properties', 'doc-1', 2, '1WallGuid000000000000A']]);
    calls.length = 0;
    const only = await modelServer.readElement(cde, '1WallGuid000000000000A', { connector, io: entityIo(false, calls) });
    assert.equal(only.properties, null, 'a server without the query gives no properties');
    assert.deepEqual(calls.map((c) => c[0]), ['entity'], 'and is not asked for them');
    const bad = await modelServer.readElement(cde, 'not a guid', { connector, io: entityIo(true, calls) }).catch((e) => e);
    assert.ok(bad instanceof Error && calls.length === 1, 'a GlobalId IFC-DB would refuse is refused here too, unasked');
    let failed = null;
    try { await modelServer.readElement({ connectorId: 'no-such-source', host: 'gone.example.test', documentId: 'doc-1', versionIndex: 2 }, '1WallGuid000000000000A'); } catch (err) { failed = err; }
    assert.ok(failed && failed.message.includes('gone.example.test'), 'a source no longer in the workspace says so');
    return 'ok';
  });

  test('model server: in the model view, Läs på servern shows what the server knows of the element, and nothing is fetched before (PLAN 25 T2)', async (assert) => {
    const io = {
      // A name with the signs of HTML in it, which the view shows as they are.
      geometry: async () => glb([0, 0, 0], [10, 0, 0], [{}, { name: '<i data-odd-name="">Vägg A</i> "1"' }, {}]).buffer,
      query: async (_c, _d, _v, name, params) => {
        if (name === 'storeys') return { name, columns: ['global_id', 'name', 'elevation'], rows: [['2PlanGuid0000000000000', 'Plan 1', 0]], truncated: false };
        if (name === 'elements' && params.class === 'IfcWall') return { name, columns: ['global_id', 'class', 'name', 'container'], rows: [['1WallGuid000000000000A', 'IfcWall', 'Vägg A', 'Plan 1']], truncated: false };
        return { name, columns: ['global_id', 'class', 'name', 'container'], rows: [], truncated: false };
      },
    };
    const connector = { id: 'cde-test', name: 'Testserver', baseUrl: 'https://cde.example.test/' };
    const meta = await modelServer.fetchLarge(connector, { project_id: 'p1', name: 'Projektet' }, { documentId: 'doc-1', versionIndex: 2, filename: 'server-hus.ifc', reference: 'r1' }, { lod: 'box', io });
    created.push(meta.id);
    const calls = [];
    const real = modelServer.readElement;
    modelServer.readElement = (cde, guid) => real(cde, guid, { connector, io: entityIo(true, calls) });
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(50); } };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      // The row in the table laid over the view (Lossa, F506 a) chooses the wall.
      /** @type {any} */ (await waitFor(() => root.querySelector('[data-table-loose]'), 8000, 'Lossa')).querySelector('button').click();
      const loosePanel = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-table-floating]'), 5000, 'the table over the view'));
      const closeLoose = () => /** @type {any} */ (Array.from(loosePanel.querySelectorAll('.dm-floating-head dm-button')).pop()).querySelector('button').click();
      const row = await waitFor(() => Array.from(loosePanel.querySelectorAll('[role="row"]')).find((r) => r.textContent.includes('<i data-odd-name="">Vägg A</i> "1"')), 30000, 'the wall row');
      /** @type {any} */ (row.querySelector('[role="gridcell"], .dm-td') || row).click();
      closeLoose();
      const read = await waitFor(() => root.querySelector('.dm-right [data-model-server-read]'), 8000, 'the button');
      assert.equal(calls.length, 0, 'nothing asked before the button');
      assert.ok(!root.querySelector('.dm-right [data-model-edit-element]'), 'no Ändra without the file');
      /** @type {any} */ (read.querySelector('button') || read).click();
      const attrs = await waitFor(() => root.querySelector('.dm-right [data-model-server-attributes]'), 8000, 'the attributes');
      assert.ok(root.querySelector('.dm-right').textContent.includes('<i data-odd') && !document.querySelector('[data-odd-name]'), 'the name is text, never HTML');
      assert.equal(attrs.getAttribute('data-model-server-attributes'), '4');
      assert.ok(attrs.textContent.includes('V-12'), attrs.textContent);
      const props = await waitFor(() => root.querySelector('.dm-right [data-model-properties]'), 8000, 'the properties');
      assert.equal(props.getAttribute('data-model-properties'), '5');
      const right = root.querySelector('.dm-right').textContent;
      assert.ok(right.includes('EI60') && right.includes('Gips, Regel'), 'the properties shown, a list joined');
      assert.ok(right.includes(t('model.server.complex')), 'a compound value said to be one');
      return 'ok';
    } finally {
      modelServer.readElement = real;
      root.remove();
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);

  test('model server: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    D.require('viz/model-draw').clearCache();
    gltf.terminate();
    assert.ok(true);
  });
})();
