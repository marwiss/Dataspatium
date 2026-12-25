// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for triangle meshes as models (data/mesh-model, io/importers/mesh, PLAN 12 c) on small hand-written files: polygons with
 * holes and concave corners triangulated in their plane, the binary glTF read back by engines/gltf, an OBJ with two objects
 * (quads, a concave face with negative indices, a material), OBJ by groups and without either, an ASCII STL with two solids and
 * a binary STL whose header begins with "solid". The datasets open in 3D through viz/model-draw, keep the file read as the
 * original for the export, and convert to glTF. Files without a name are recognised by their contents. glTF as JSON with a data:
 * URI and as GLB, built here byte by byte: an element per node with a mesh, a child's mesh in its parent's element, the
 * transforms applied, names and extras as properties; a buffer in a file of its own, glTF 1.0 and Draco are refused.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const mesh = D.require('data/mesh-model');
  const meshImp = D.require('io/importers/mesh');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const created = [];
  const r3 = (v) => Math.round(v * 1000) / 1000;
  /** The area of triangles over points. */
  function areaOf(points, index) {
    let a = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [p, q, s] = [points[index[i]], points[index[i + 1]], points[index[i + 2]]];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const v = [s[0] - p[0], s[1] - p[1], s[2] - p[2]];
      a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    }
    return a;
  }

  const OBJ = [
    '# Två objekt', 'mtllib kub.mtl',
    'o Kub', 'v 0 0 0', 'v 1 0 0', 'v 1 1 0', 'v 0 1 0', 'v 0 0 1', 'v 1 0 1', 'v 1 1 1', 'v 0 1 1', 'vn 0 0 1', 'usemtl Trä',
    'f 1//1 4//1 3//1 2//1', 'f 5 6 7 8', 'f 1 2 6 5', 'f 2 3 7 6', 'f 3 4 8 7', 'f 4 1 5 8',
    'o Tak', 'v 0 2 0', 'v 2 2 0', 'v 2 2 1', 'v 1 2 1', 'v 1 2 2', 'v 0 2 2', 'f -6 -5 -4 -3 -2 -1', 'l 1 2',
  ].join('\n');
  /** An ASCII STL: two tetrahedra, the second two units up. */
  function asciiStl() {
    const tet = (z) => [[0, 0, z], [1, 0, z], [0, 1, z], [0, 0, z + 1]];
    const faces = [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]];
    const solid = (name, z) => [`solid ${name}`].concat(faces.flatMap((f) => ['  facet normal 0 0 0', '    outer loop', ...f.map((i) => `      vertex ${tet(z)[i].join(' ')}`), '    endloop', '  endfacet']), [`endsolid ${name}`]).join('\n');
    return solid('nedre', 0) + '\n' + solid('ovre', 2) + '\n';
  }
  /** A binary STL of two triangles (a unit square), with a header that begins with "solid". */
  function binaryStl() {
    const out = new Uint8Array(84 + 2 * 50);
    out.set(new TextEncoder().encode('solid exporterad av ett program'), 0);
    const dv = new DataView(out.buffer);
    dv.setUint32(80, 2, true);
    [[[0, 0, 0], [1, 0, 0], [1, 1, 0]], [[0, 0, 0], [1, 1, 0], [0, 1, 0]]].forEach((tri, i) => tri.forEach((p, k) => p.forEach((v, c) => dv.setFloat32(84 + i * 50 + 12 + k * 12 + c * 4, v, true))));
    return out;
  }

  /**
   * A small glTF: a triangle moved ten metres along x by its node (Vägg, with extras), and a red square of two triangles (Golv)
   * whose child node draws the triangle again, one metre up. As JSON with the buffer in a data: URI, or as GLB.
   * @param {{glb?: boolean, json?: Record<string, any>}} [options]
   */
  function gltfFile(options = {}) {
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, /* square */ 0, 0, 0, 2, 0, 0, 2, 0, 2, 0, 0, 2]);
    const idx = new Uint16Array([0, 1, 2, /* square */ 0, 1, 2, 0, 2, 3]);
    const bin = new Uint8Array(pos.byteLength + idx.byteLength);
    bin.set(new Uint8Array(pos.buffer), 0); bin.set(new Uint8Array(idx.buffer), pos.byteLength);
    const json = Object.assign({
      asset: { version: '2.0', generator: 'handskriven' }, scene: 0, scenes: [{ nodes: [0, 1] }],
      nodes: [
        { name: 'Vägg', mesh: 0, translation: [10, 0, 0], extras: { class: 'Wall', brandklass: 'EI60', antal: 3, lager: ['gips', 'regel'] } },
        { name: 'Golv', mesh: 1, children: [2] }, { mesh: 0, translation: [0, 1, 0] },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 2 }] }, { primitives: [{ attributes: { POSITION: 1 }, indices: 3, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 0, byteOffset: 36, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [2, 0, 2] },
        { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        { bufferView: 1, byteOffset: 6, componentType: 5123, count: 6, type: 'SCALAR' },
      ],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }, { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength }],
      buffers: [{ byteLength: bin.length }],
    }, options.json || {});
    if (!options.glb) {
      if (!options.json || !options.json.buffers) json.buffers = [{ byteLength: bin.length, uri: 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...bin)) }];
      return new TextEncoder().encode(JSON.stringify(json));
    }
    let head = new TextEncoder().encode(JSON.stringify(json));
    const headLen = Math.ceil(head.length / 4) * 4; const binLen = Math.ceil(bin.length / 4) * 4;
    const out = new Uint8Array(28 + headLen + binLen).fill(0x20, 20, 20 + headLen);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
    dv.setUint32(12, headLen, true); dv.setUint32(16, 0x4e4f534a, true); out.set(head, 20);
    dv.setUint32(20 + headLen, binLen, true); dv.setUint32(24 + headLen, 0x004e4942, true); out.set(bin, 28 + headLen);
    for (let i = 28 + headLen + bin.length; i < out.length; i++) out[i] = 0;
    head = null;
    return out;
  }

  test('mesh: an outline with thousands of corners is cut in turns to the same triangles', async (assert) => {
    const mesh = D.require('data/mesh-model'); const ring = (n, x, r) => Array.from({ length: n }, (_v, i) => { const a = (i / n) * 2 * Math.PI; const q = r * (1 + 0.25 * Math.sin(5 * a) + 0.02 * Math.sin(97 * a)); return [x + q * Math.cos(a), q * Math.sin(a), 0]; });
    const rings = [ring(3000, 0, 200), ring(60, -40, 5).reverse(), ring(60, 40, 5).reverse()]; let rests = 0; const tri = await mesh.triangulateInTurns(rings, { due: () => true, rest: async () => { rests++; } });
    assert.deepEqual(tri, mesh.triangulate(rings)); assert.equal(tri.length / 3, 3120 + 4 - 2); assert.ok(rests > 10, 'the page has its turn: ' + rests);
    const all = rings.flat(); const size = (r) => Math.abs(r.reduce((sum, p, i) => { const q = r[(i + 1) % r.length]; return sum + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0)); let sum = 0; for (let i = 0; i < tri.length; i += 3) sum += size([all[tri[i]], all[tri[i + 1]], all[tri[i + 2]]]);
    assert.ok(Math.abs(sum - (size(rings[0]) - size(rings[1]) - size(rings[2]))) < 0.01, 'covers it and no more: ' + sum);
  });

  test('mesh: polygons are triangulated in their plane, with holes, concave corners and on a wall', async (assert) => {
    const outer = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]]; const hole = [[1, 1, 0], [1, 3, 0], [3, 3, 0], [3, 1, 0]];
    const tri = mesh.triangulate([outer, hole]);
    assert.equal(tri.length / 3, 8, 'a square with a square hole is eight triangles');
    assert.ok(Math.abs(areaOf(outer.concat(hole), tri) - 12) < 1e-9, 'and covers 16 - 4');
    const L = [[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]];
    const tl = mesh.triangulate([L]);
    assert.deepEqual([tl.length / 3, areaOf(L, tl)], [4, 3], 'an L is four triangles of area 3, none outside the corner');
    const wall = [[0, 5, 0], [3, 5, 0], [3, 5, 2], [0, 5, 2]];
    assert.equal(areaOf(wall, mesh.triangulate([wall])), 6, 'a vertical wall');
    assert.deepEqual(mesh.triangulate([[[0, 0, 0], [1, 0, 0]]]), [], 'two points are no surface');
    return 'ok';
  });

  test('mesh: parts become a binary glTF that engines/gltf reads back, with Z up turned to the view\'s Y up and a colour each', async (assert) => {
    const parts = [
      { id: 5, guid: 'a', cls: 'Building', pieces: [{ color: mesh.COLORS.wall, positions: [0, 0, 0, 2, 0, 0, 2, 3, 0], index: [0, 1, 2] }, { color: mesh.COLORS.roof, positions: [0, 0, 4, 2, 0, 4, 2, 3, 4], index: [0, 1, 2] }] },
      { id: 6, guid: 'b', cls: 'Road', pieces: [{ positions: [10, 0, 0, 11, 0, 0, 11, 1, 0], index: [0, 1, 2] }] },
    ];
    const m = await D.require('engines/gltf').meshes(mesh.glb(parts, { up: 'z' }));
    assert.deepEqual(m.nodes.map((n) => [n.id, n.guid, n.cls]), [[5, 'a', 'Building'], [6, 'b', 'Road']]);
    assert.equal(m.batches.length, 3, 'one batch per colour');
    const a = m.stats.find((s) => s[0] === 5);
    assert.deepEqual([a[3].map(r3), a[4].map(r3)], [[0, 0, -3], [2, 4, 0]], 'z became y, y became -z');
    assert.ok(Math.abs(a[1] - 6) < 1e-6, 'two triangles of area 3');
    const y = await D.require('engines/gltf').meshes(mesh.glb(parts, { up: 'y' }));
    assert.deepEqual(y.stats.find((s) => s[0] === 5)[4].map(r3), [2, 3, 4], 'Y up is kept as it is');
    assert.deepEqual(mesh.originOf([{ id: 1, pieces: [{ positions: [674000, 6580000, 10, 674010, 6580020, 12], index: [] }] }]), [674005, 6580010, 0], 'far coordinates are moved, near ones not');
    return 'ok';
  });

  test('mesh: a part without normals is drawn with sharp edges and a round side, by the angle between its faces', async (assert) => {
    const box = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1, (i >> 1) & 1, i >> 2]);
    const boxIndex = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
    // A tube of 24 sides, 15 degrees between them.
    const tube = []; const tubeIndex = []; const N = 24;
    for (let i = 0; i < N; i++) { const a = 2 * Math.PI * i / N; tube.push(5 + Math.cos(a), Math.sin(a), 0, 5 + Math.cos(a), Math.sin(a), 3); }
    for (let i = 0; i < N; i++) { const a = 2 * i; const b = 2 * ((i + 1) % N); tubeIndex.push(a, b, b + 1, a, b + 1, a + 1); }
    const m = await D.require('engines/gltf').meshes(mesh.glb([{ id: 1, guid: 'a', cls: 'Box', pieces: [{ color: mesh.COLORS.wall, positions: box, index: boxIndex }] }, { id: 2, guid: 'b', cls: 'Tube', pieces: [{ color: mesh.COLORS.roof, positions: tube, index: tubeIndex }] }], { up: 'y' }));
    /** The largest angle in degrees between a triangle's face and the normals at its corners, and the batch's number of corners. */
    const off = (b) => {
      let most = 0;
      for (let t = 0; t < b.index.length; t += 3) {
        const [p, q, r] = [0, 1, 2].map((k) => [0, 1, 2].map((x) => b.positions[b.index[t + k] * 3 + x]));
        const u = q.map((v, i) => v - p[i]); const w = r.map((v, i) => v - p[i]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n);
        for (const k of [0, 1, 2]) { const c = [0, 1, 2].reduce((sum, x) => sum + n[x] / l * b.normals[b.index[t + k] * 3 + x], 0); most = Math.max(most, Math.acos(Math.min(1, c)) * 180 / Math.PI); }
      }
      return [Math.round(most * 10) / 10, b.positions.length / 3, b.normals.length / 3, b.ids.length / 3, b.elems.length];
    };
    assert.deepEqual(m.batches.map(off), [[0, 24, 24, 24, 24], off(m.batches[1])], 'the box: flat faces, three corners in each');
    assert.ok(off(m.batches[1])[0] > 4 && off(m.batches[1])[0] < 12 && off(m.batches[1])[1] === 2 * N, 'the tube: shared normals and corners: ' + off(m.batches[1]));
    return 'ok';
  });

  test('mesh: an OBJ with two objects becomes a model of two elements in 3D, Y up, with its material and the file kept', async (assert) => {
    const p = await importer.preview(new File([OBJ], 'kub.obj'), {});
    assert.equal(p.importer, 'mesh');
    assert.equal(p.kind, 'model');
    assert.ok(p.model.schema === 'OBJ' && p.model.elements === 2 && p.model.triangles === 16 && p.model.geometry === 'mesh', JSON.stringify(p.model));
    assert.deepEqual(p.dataRows, [['Object', 'Kub', 12], ['Object', 'Tak', 4]], 'six quads, and a concave hexagon of four triangles');
    const meta = await importer.run(new File([OBJ], 'kub.obj'), {}, null, 'Kub');
    created.push(meta.id);
    assert.ok(meta.kind === 'model' && meta.model.format === 'obj' && meta.model.up === 'y', JSON.stringify(meta.model));
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    const rows = await datasets.query(meta.id);
    const pick = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [pick(r, 'id'), pick(r, 'guid'), pick(r, 'typ'), pick(r, 'kategori'), pick(r, 'namn'), pick(r, 'material')]), [[1, 'Kub', 'Object', 'byggdel', 'Kub', 'Trä'], [2, 'Tak', 'Object', 'byggdel', 'Tak', 'Trä']]);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(meta.id);
    const cube = drawn.stats.get(1); const roof = drawn.stats.get(2);
    assert.ok(Math.abs(cube.area - 6) < 1e-6 && Math.abs(cube.volume - 1) < 1e-6, 'a closed unit cube: ' + cube.area + ', ' + cube.volume);
    assert.deepEqual([cube.min.map(r3), cube.max.map(r3)], [[0, 0, 0], [1, 1, 1]], 'drawn as the file has it');
    assert.ok(Math.abs(roof.area - 3) < 1e-6, 'the concave face covers its own area: ' + roof.area);
    const original = await D.require('io/export').exportDataset(meta.id, 'model-original');
    assert.equal(original.filename, 'kub.obj');
    assert.equal(await original.blob.text(), OBJ, 'the file read, as it was');
    const glb = await D.require('io/export').exportDataset(meta.id, 'model-glb');
    const head = new DataView(await glb.blob.slice(0, 4).arrayBuffer());
    assert.equal(head.getUint32(0, true), 0x46546c67, 'and it converts to glTF');
    draw.clearCache();
    // The file does not say which axis is up (G461): chosen at the import, and turned afterwards with the file as it was.
    const size = async (id) => { draw.clearCache(); const c = (await draw.meshesOf(id)).stats.get(2); return c.max.map((v, i) => r3(v - c.min[i])); };
    const flat = await size(meta.id);
    const lying = await importer.run(new File([OBJ], 'kub.obj'), { up: 'z' }, null, 'Kub z'); created.push(lying.id);
    const stood = await size(lying.id);
    assert.deepEqual([lying.model.up, stood], ['z', [flat[0], flat[2], flat[1]]], 'Z up: height and depth change places');
    const turned = await D.require('io/importers/mesh').turnUp(meta.id, 'z');
    assert.deepEqual([turned.model.up, await size(meta.id)], ['z', stood], 'turned in the view');
    assert.equal(await (await D.require('io/export').exportDataset(meta.id, 'model-original')).blob.text(), OBJ, 'the file itself is as it was');
    draw.clearCache();
    return 'ok';
  });

  test('mesh: OBJ by groups and without either, and OBJ that does not add up', async (assert) => {
    const groups = await meshImp.readObj('v 0 0 0\nv 1 0 0\nv 0 1 0\ng vänster\nf 1 2 3\ng höger\nf 3 2 1\n');
    assert.deepEqual(groups.parts.map((x) => [x.guid, x.cls, x.index.length]), [['vänster', 'Group', 3], ['höger', 'Group', 3]]);
    const none = await meshImp.readObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
    assert.deepEqual(none.parts.map((x) => [x.id, x.guid, x.cls]), [[1, '1', 'Group']], 'one element');
    const refused = async (content, name) => { try { await importer.preview(new File([content], name), {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused('v 0 0 0\nv 1 0 0\nf 1 2 7\n', 'fel.obj'), t('import.err.obj', { line: 3 }), 'a face of a vertex that is not there');
    assert.equal(await refused('v 0 0 0\nv 1 0 0\nv 0 1 0\n', 'punkter.obj'), t('mesh.err.empty'), 'vertices but no faces');
    assert.equal(await refused('detta är ingen STL', 'fel.stl'), t('import.err.stl'));
    return 'ok';
  });

  test('mesh: STL, ASCII with two solids and binary by its size, is a model with Z up', async (assert) => {
    const p = await importer.preview(new File([asciiStl()], 'delar.stl'), {});
    assert.ok(p.importer === 'mesh' && p.model.schema === 'STL' && p.model.triangles === 8, JSON.stringify(p.model));
    assert.deepEqual(p.dataRows, [['Solid', 'nedre', 4], ['Solid', 'ovre', 4]]);
    const meta = await importer.run(new File([asciiStl()], 'delar.stl'), {}, null, 'Delar');
    created.push(meta.id);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(meta.id);
    const upper = drawn.stats.get(2);
    assert.deepEqual([upper.min.map(r3), upper.max.map(r3)], [[0, 2, -1], [1, 3, 0]], 'z up in the file, y up in the view');
    assert.ok(Math.abs(upper.volume - 1 / 6) < 1e-6, 'a closed tetrahedron: ' + upper.volume);
    const binary = binaryStl();
    const got = await meshImp.readStl(binary);
    assert.ok(got.binary && got.parts.length === 1 && got.parts[0].guid === 'exporterad av ett program' && got.parts[0].index.length === 6, 'its size decides, not its first word');
    const b = await importer.run(new File([binary], 'platta.stl'), {}, null, 'Platta');
    created.push(b.id);
    assert.ok(b.model.triangles === 2 && b.model.binary === true, JSON.stringify(b.model));
    const out = await D.require('io/export').exportDataset(b.id, 'model-original');
    assert.deepEqual(Array.from(new Uint8Array(await out.blob.arrayBuffer())), Array.from(binary), 'the binary file kept as it was');
    draw.clearCache();
    return 'ok';
  });

  test('mesh: files without a name are recognised as OBJ, ASCII STL and binary STL', async (assert) => {
    const found = async (content) => { const f = await importer.recognise(new File([content], t('import.paste.file'))); return (importer.recognisedAs(f) || {}).id || ''; };
    assert.equal(await found(OBJ), 'obj');
    assert.equal(await found(asciiStl()), 'stl');
    assert.equal(await found(binaryStl()), 'stl');
    assert.ok(await found('v är en bokstav\noch detta är text\nsom inte är en modell\n') !== 'obj', 'text that is not OBJ');
    return 'ok';
  });

  test('mesh: a glTF with its buffer in a data: URI is a model of an element per node with a mesh, names and extras as properties', async (assert) => {
    const file = () => new File([gltfFile()], 'rum.gltf');
    const p = await importer.preview(file(), {});
    assert.ok(p.importer === 'mesh' && p.model.format === 'gltf' && p.model.schema === 'glTF 2.0' && p.model.triangles === 4, JSON.stringify(p.model));
    assert.deepEqual(p.dataRows, [['Wall', 'Vägg', 1], ['Node', 'Golv', 3]], 'the child node\'s triangle belongs to Golv');
    const meta = await importer.run(file(), {}, null, 'Rum');
    created.push(meta.id);
    assert.ok(meta.model.up === 'y' && meta.model.binary === false && meta.model.generator === 'handskriven', JSON.stringify(meta.model));
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    const rows = await datasets.query(meta.id);
    const pick = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [pick(r, 'id'), pick(r, 'guid'), pick(r, 'typ'), pick(r, 'namn')]), [[1, 'Vägg', 'Wall', 'Vägg'], [2, 'Golv', 'Node', 'Golv']]);
    const props = await (await datasets.ensureOpen(meta.id)).engine.exec("select uppsattning, namn, varde, tal from _properties where id = 1 and uppsattning = 'extras' order by namn");
    assert.deepEqual(props.length ? props[0].values : [], [['extras', 'antal', '3', 3], ['extras', 'brandklass', 'EI60', null], ['extras', 'class', 'Wall', null], ['extras', 'lager', '["gips","regel"]', null]]);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(meta.id);
    const wall = drawn.stats.get(1); const floor = drawn.stats.get(2);
    assert.deepEqual([wall.min.map(r3), wall.max.map(r3)], [[10, 0, 0], [11, 1, 0]], 'the node\'s translation applied, Y up kept');
    assert.ok(Math.abs(floor.area - 4.5) < 1e-6, 'the square and the child\'s triangle: ' + floor.area);
    assert.deepEqual(floor.max.map(r3), [2, 2, 2], 'the child is a metre up');
    assert.ok(drawn.batches.some((b) => r3(b.color[0]) === 1 && r3(b.color[1]) === 0), 'the material\'s red');
    const original = await D.require('io/export').exportDataset(meta.id, 'model-original');
    assert.equal(original.filename, 'rum.gltf', 'the file kept as the original');
    draw.clearCache();
    return 'ok';
  });

  test('mesh: a glTF\'s textures come along: coordinates and transform, the picture kept in the geometry once, and drawn; one outside the file is counted (P-524)', async (assert) => {
    // Two pixels, red and blue, as a PNG the browser writes itself.
    const c = document.createElement('canvas'); c.width = 2; c.height = 1;
    const g = c.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 1, 1); g.fillStyle = '#0000ff'; g.fillRect(1, 0, 1, 1);
    const uri = c.toDataURL('image/png');
    const points = new Float32Array([0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0, 0, 1, 1, 1, 1, 0, 0, 0]);
    const index = new Uint16Array([0, 1, 2, 0, 2, 3]);
    const bin = new Uint8Array(points.byteLength + index.byteLength); bin.set(new Uint8Array(points.buffer)); bin.set(new Uint8Array(index.buffer), points.byteLength);
    const part = (material) => ({ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material }] });
    const json = {
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1, 2] }],
      nodes: [{ name: 'Skylt', mesh: 0 }, { name: 'Tavla', mesh: 1, translation: [5, 0, 0] }, { name: 'Utan', mesh: 2, translation: [10, 0, 0] }], meshes: [part(0), part(1), part(2)],
      materials: [
        { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } },
        { alphaMode: 'MASK', alphaCutoff: 0.25, pbrMetallicRoughness: { baseColorTexture: { index: 0, extensions: { KHR_texture_transform: { offset: [0.5, 0], scale: [0.5, 1] } } } } },
        { pbrMetallicRoughness: { baseColorFactor: [0, 1, 0, 1], baseColorTexture: { index: 1 } } },
      ],
      textures: [{ source: 0, sampler: 0 }, { source: 1 }], samplers: [{ wrapS: 33071, wrapT: 33648 }], images: [{ uri }, { uri: 'tegel.png' }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' }, { bufferView: 0, byteOffset: 48, componentType: 5126, count: 4, type: 'VEC2' }, { bufferView: 1, componentType: 5123, count: 6, type: 'SCALAR' }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 80 }, { buffer: 0, byteOffset: 80, byteLength: 12 }],
      buffers: [{ byteLength: bin.length, uri: 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...bin)) }],
    };
    const file = new File([JSON.stringify(json)], 'skylt.gltf');
    const p = await importer.preview(file, {});
    assert.deepEqual([p.model.textures, p.model.texturesMissing], [1, 1], 'one picture in the file, one outside it');
    const meta = await importer.run(file, {}, null, 'Skylt');
    created.push(meta.id);
    assert.deepEqual([meta.model.textures, meta.model.texturesMissing], [1, 1]);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(meta.id);
    const with_ = drawn.batches.filter((b) => b.texture);
    assert.equal(with_.length, 2, 'a batch per textured material');
    assert.ok(with_[0].texture.picture === with_[1].texture.picture, 'the picture they share is there once');
    assert.deepEqual(with_.map((b) => [b.texture.picture.type, b.texture.wrapS, b.texture.wrapT, b.texture.cutoff]), [['image/png', 33071, 33648, 0], ['image/png', 33071, 33648, 0.25]]);
    assert.deepEqual(with_.map((b) => Array.from(b.uv, r3)), [[0, 1, 1, 1, 1, 0, 0, 0], [0.5, 1, 1, 1, 1, 0, 0.5, 0]], 'the second is the picture\'s right half');
    const plain = drawn.batches.find((b) => !b.texture);
    assert.deepEqual([plain.color.map(r3), !!plain.uv], [[0, 1, 0, 1], false], 'a missing picture leaves the colour');
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:160px'; document.body.appendChild(box);
    let hd = null;
    try {
      hd = await draw.render(box, { datasetId: meta.id }, { preserve: true, width: 240, height: 160, pixelRatio: 1 });
      assert.equal(box.querySelector('canvas[data-model-textures]').getAttribute('data-model-textures'), '2', 'both surfaces show their picture before one is taken');
      // Straight from the front: the sign is red to the left and blue to the right.
      hd.fit([1], [0, 0, 1]);
      const shot = await createImageBitmap(await hd.blob('image/png'));
      const seen = document.createElement('canvas'); seen.width = shot.width; seen.height = shot.height;
      const s2 = seen.getContext('2d'); s2.drawImage(shot, 0, 0);
      const at = (x) => Array.from(s2.getImageData(Math.round(shot.width * x), Math.round(shot.height / 2), 1, 1).data);
      const left = at(0.42); const right = at(0.58);
      assert.ok(left[0] > 2 * left[2] && right[2] > 2 * right[0], 'red to the left, blue to the right: ' + left + ' / ' + right);
    } finally { if (hd) hd.destroy(); box.remove(); draw.clearCache(); }
    return 'ok';
  });

  test('mesh: GLB by its magic, a glTF in a .json and a GLB of the app\'s own read back; what cannot be read is refused', async (assert) => {
    const found = async (content) => { const f = await importer.recognise(new File([content], t('import.paste.file'))); return (importer.recognisedAs(f) || {}).id || ''; };
    assert.equal(await found(gltfFile({ glb: true })), 'glb');
    assert.equal(await found(gltfFile()), 'gltf');
    const glb = await importer.preview(new File([gltfFile({ glb: true })], t('import.paste.file')), {});
    assert.ok(glb.importer === 'mesh' && glb.model.format === 'glb' && glb.model.triangles === 4, JSON.stringify(glb.model));
    const asJson = await importer.preview(new File([gltfFile()], 'modell.json'), {});
    assert.ok(asJson.importer === 'mesh' && asJson.model.format === 'gltf', 'a glTF saved as .json: ' + asJson.importer);
    const own = mesh.glb([{ id: 7, guid: '2O2Fr$t4X7Zf8NOew3FLOH', cls: 'IfcWall', pieces: [{ positions: [0, 0, 0, 1, 0, 0, 1, 0, 1], index: [0, 1, 2] }] }], { up: 'z' });
    const back = await importer.preview(new File([own], 'export.glb'), {});
    assert.deepEqual(back.dataRows, [['IfcWall', '2O2Fr$t4X7Zf8NOew3FLOH', 1]], 'name and class of the app\'s own export');
    const refused = async (bytes, name) => { try { await importer.preview(new File([bytes], name), {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused(gltfFile({ json: { buffers: [{ byteLength: 84, uri: 'rum.bin' }] } }), 'rum.gltf'), t('mesh.err.gltfExternal', { uri: 'rum.bin' }), 'a .bin beside it is not fetched');
    assert.equal(await refused(gltfFile({ json: { asset: { version: '1.0' } } }), 'gammal.gltf'), t('mesh.err.gltfVersion', { version: '1.0' }));
    assert.equal(await refused(gltfFile({ json: { extensionsRequired: ['KHR_draco_mesh_compression'] } }), 'packad.gltf'), t('mesh.err.gltfPacked', { names: 'KHR_draco_mesh_compression' }));
    assert.equal(await refused('{"asset": ', 'trasig.gltf'), t('import.err.gltf'));
    assert.equal(await refused(gltfFile({ json: { nodes: [{ name: 'tom' }], scenes: [{ nodes: [0] }] } }), 'tom.gltf'), t('mesh.err.empty'), 'a node without a mesh draws nothing');
    return 'ok';
  });

  test('mesh to IFC: classes suggested by the file, the name, the material and the shape; the unit; nothing written for a part left out (P-494)', async (assert) => {
    await D.ensure(['bearbeta']);
    const classes = D.require('data/mesh-classes'); const meshIfc = D.require('data/mesh-ifc'); const form = D.require('ui/bearbeta/mesh-ifc').form;
    const says = (name) => { const s = classes.byName(name); return s ? s.cls : null; };
    assert.deepEqual(['KitchenWall_02', 'Innervägg', 'Sadeltak', 'Wall lamp', 'Träd 3', 'Transport', 'Cube', ''].map(says), ['IfcWall', 'IfcWall', 'IfcRoof', 'IfcLightFixture', 'IfcGeographicElement', null, null, null]);
    assert.equal(classes.suggest({ materials: ['Tree bark', 'Window glass'] }).by, 'none', 'materials that differ decide nothing');
    const box = (l, w, height, at = 0) => { const v = [[0, 0, 0], [l, 0, 0], [l, w, 0], [0, w, 0], [0, 0, height], [l, 0, height], [l, w, height], [0, w, height]]; return { positions: v.flatMap((p) => [p[0] + at, p[1], p[2]]), index: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] }; };
    const part = (id, name, shape, more = {}) => Object.assign({ id, guid: name || String(id), name, cls: '', extras: {}, materials: new Set() }, shape, more);
    const got = { format: 'stl', up: 'z', parts: [part(1, 'Solid1', box(4000, 200, 2500)), part(2, 'Dörr.001', box(900, 100, 2100)), part(3, 'Dörr.002', box(900, 100, 2100, 2000)), part(4, 'x', box(9, 9, 9), { materials: new Set(['Painted', 'Window glass']) }), part(5, 'y', box(9, 9, 9), { cls: 'ifcbeam' }), part(6, 'broken', { positions: [NaN, 0, 0, 1, 1, 1, 2, 2, 2], index: [0, 1, 2] })] };
    assert.equal(meshIfc.scaleOf(got), 0.001, 'millimetres by the size');
    assert.equal(meshIfc.scaleOf(Object.assign({}, got, { format: 'glb' })), 1, 'glTF is in metres');
    const f = form(got);
    const by = Array.from(f.node.querySelectorAll('[data-meshifc-by]')).map((n) => n.dataset.meshifcBy);
    assert.deepEqual(by, ['shape', 'name', 'material', 'class', 'none']);
    assert.deepEqual(f.classesOf().map((c) => c && c.cls), ['IfcWall', 'IfcDoor', 'IfcDoor', 'IfcWindow', 'IfcBeam', 'IfcBuildingElementProxy']);
    const pick = f.node.querySelector('[data-meshifc-class="Dörr"]');
    pick.value = ''; pick.dispatchEvent(new CustomEvent('change'));
    assert.deepEqual(f.classesOf().slice(1, 3), [null, null], 'the whole group left out');
    const made = await meshIfc.write(got, { up: 'z', scale: 0.001, classes: f.classesOf(), names: { project: 'P', site: 'S', building: 'B', storey: 'V' }, fileName: 'a.ifc' });
    const text = new TextDecoder().decode(made.bytes);
    assert.ok(made.elements === 3 && !/IFCDOOR/.test(text) && !/[(,]-?(NaN|Infinity)/.test(text), 'three elements, no broken numbers');
    let refused = ''; try { await meshIfc.write(got, { up: 'z', scale: 1, classes: got.parts.map(() => null), names: {}, fileName: 'a.ifc' }); } catch (err) { refused = err.message; }
    assert.equal(refused, t('meshifc.err.nothing'));
    return 'ok';
  });

  test('mesh to IFC: an OBJ becomes a model of its own with its names, materials and shape, and the mesh is left (P-494)', async (assert) => {
    await D.ensure(['bearbeta', 'import']);
    const meshIfc = D.require('data/mesh-ifc');
    const ds = await meshImp.importFile(new File([OBJ], 'hus.obj'), {}); created.push(ds.id);
    assert.ok(meshIfc.can(ds), 'offered for an OBJ');
    const got = await meshIfc.partsOf(ds);
    const groups = meshIfc.groups(got, { up: got.up, scale: 1 });
    assert.deepEqual(groups.map((g) => [g.name, g.suggestion.cls]), [['Kub', 'IfcBuildingElementProxy'], ['Tak', 'IfcRoof']]);
    const made = await meshIfc.create(ds, got, { up: got.up, scale: 1, classes: got.parts.map((_, i) => ({ cls: i ? 'IfcRoof' : 'IfcBuildingElementProxy' })), name: 'Hus, modell' }); created.push(made.id);
    assert.ok(made.kind === 'model' && !mesh.isMesh(made) && !meshIfc.can(made), 'a building model, not a mesh');
    const cols = (await datasets.columns(made.id)).map((c) => c.name); const pick = (r, n) => r[cols.indexOf(n)];
    const rows = (await datasets.query(made.id)).filter((r) => ['Kub', 'Tak'].includes(pick(r, 'namn'))).sort((x, y) => (pick(x, 'namn') < pick(y, 'namn') ? -1 : 1));
    assert.deepEqual(rows.map((r) => [pick(r, 'typ'), pick(r, 'namn')]), [['IfcBuildingElementProxy', 'Kub'], ['IfcRoof', 'Tak']]);
    const draw = D.require('viz/model-draw');
    const drawn = await draw.meshesOf(made.id);
    const [cube, roof] = rows.map((r) => drawn.stats.get(pick(r, 'id')));
    assert.ok(cube && Math.abs(cube.volume - 1) < 1e-4 && roof && Math.abs(roof.area - 3) < 1e-4, 'the same shapes: ' + (cube && cube.volume) + ', ' + (roof && roof.area));
    draw.clearCache();
    return 'ok';
  });

  test('mesh: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
