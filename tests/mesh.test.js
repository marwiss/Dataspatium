// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for triangle meshes as models (data/mesh-model, io/importers/mesh, PLAN 12 c) on small hand-written files: polygons with
 * holes and concave corners triangulated in their plane, the binary glTF read back by engines/gltf, an OBJ with two objects
 * (quads, a concave face with negative indices, a material), OBJ by groups and without either, an ASCII STL with two solids and
 * a binary STL whose header begins with "solid". The datasets open in 3D through viz/model-draw, keep the file read as the
 * original for the export, and convert to glTF. Files without a name are recognised by their contents.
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

  test('mesh: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
