// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the point clouds beside LAS (P-433), on files written here byte by byte: E57 (io/importers/e57) with two scans, the
 * first Cartesian with odd numbers of bits that run on from packet to packet, a colour and points marked invalid, the second
 * spherical with an intensity and a pose of its own; PLY (io/importers/ply) in ASCII and both byte orders, as points and as a mesh;
 * and the octree of a COPC file (io/importers/copc), whose coarser levels are read when the cloud is larger than what is shown. Damaged files
 * are refused with a message that says why.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const cloud = D.require('io/importers/cloud');
  const e57 = D.require('io/importers/e57');
  const copc = D.require('io/importers/copc');
  const created = [];
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
  const enc = (s) => new TextEncoder().encode(s);
  const join = (list) => { const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
  const u16 = (v) => new Uint8Array([v & 255, v >> 8]);
  const u64 = (v) => { const b = new Uint8Array(8); const dv = new DataView(b.buffer); dv.setUint32(0, v % 4294967296, true); dv.setUint32(4, Math.floor(v / 4294967296), true); return b; };

  /** Whole numbers from 0 as a stream of `bits` bits each, the lowest bit first. */
  function packed(values, bits) {
    const out = new Uint8Array(Math.ceil(values.length * bits / 8)); let p = 0;
    for (const v of values) for (let k = 0; k < bits; k++, p++) if (Math.floor(v / 2 ** k) % 2) out[p >> 3] |= 1 << (p & 7);
    return out;
  }
  /** A CompressedVector section at a logical offset: its header and its streams cut into packets of `cut` bytes each. */
  function section(streams, at, cut) {
    const packets = [];
    for (let i = 0; streams.some((s) => i * cut < s.length); i++) {
      const parts = streams.map((s) => s.subarray(i * cut, (i + 1) * cut));
      const body = join([u16(parts.length), ...parts.map((x) => u16(x.length)), ...parts]);
      const size = Math.ceil((4 + body.length) / 4) * 4;
      const p = new Uint8Array(size); p[0] = 1; p.set(u16(size - 1), 2); p.set(body, 4);
      packets.push(p);
    }
    // An index packet among them is passed over.
    const index = new Uint8Array(16); index.set(u16(15), 2);
    packets.splice(1, 0, index);
    const data = join(packets); const head = new Uint8Array(32); head[0] = 1;
    head.set(u64(32 + data.length), 8);
    const first = at + 32;
    head.set(u64(Math.floor(first / 1020) * 1024 + (first % 1020)), 16);
    return join([head, data]);
  }
  /** The file: the logical bytes cut into pages of 1024 with their checksums, and the header that says where the XML is. */
  function e57File(sections, xmlOf, cut = 7) {
    let at = 48; const offsets = []; const bodies = [];
    for (const s of sections) { offsets.push(Math.floor(at / 1020) * 1024 + (at % 1020)); const b = section(s, at, cut); bodies.push(b); at += b.length; const pad = (4 - (at % 4)) % 4; bodies.push(new Uint8Array(pad)); at += pad; }
    const xml = enc(xmlOf(offsets));
    const pages = Math.ceil((at + xml.length) / 1020);
    const head = new Uint8Array(48); head.set(enc('ASTM-E57')); head[8] = 1;
    head.set(u64(pages * 1024), 16); head.set(u64(Math.floor(at / 1020) * 1024 + (at % 1020)), 24); head.set(u64(xml.length), 32); head.set(u64(1024), 40);
    const all = new Uint8Array(pages * 1020); all.set(join([head, ...bodies, xml]));
    const out = new Uint8Array(pages * 1024); const dv = new DataView(out.buffer);
    for (let i = 0; i < pages; i++) { out.set(all.subarray(i * 1020, (i + 1) * 1020), i * 1024); dv.setUint32(i * 1024 + 1020, e57.crc32c(out, i * 1024, i * 1024 + 1020), false); }
    return out;
  }
  const N = 60;
  /** The first scan: x = i cm from -1 m (11 bits), y constant 6580000 (no bits), z a float; every tenth point invalid, green growing. */
  function twoScans() {
    const at = Array.from({ length: N }, (_v, i) => i);
    const floats = new Uint8Array(N * 8); const fv = new DataView(floats.buffer); at.forEach((i) => fv.setFloat64(i * 8, i / 10, true));
    const one = [packed(at, 11), new Uint8Array(0), floats, packed(at.map((i) => (i % 10 === 9 ? 2 : 0)), 2), packed(at.map(() => 255), 8), packed(at.map((i) => i), 8), packed(at.map(() => 0), 8)];
    // The second: a range of 2 m, azimuths of 0 and 90 degrees, in single floats, turned a quarter about Z and moved.
    const f32 = (list) => new Uint8Array(new Float32Array(list).buffer);
    const two = [f32([2, 2]), f32([0, Math.PI / 2]), f32([0, 0]), f32([0.2, 0.4])];
    return e57File([one, two], (offsets) => `<?xml version="1.0"?><e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0"><versionMajor type="Integer">1</versionMajor><versionMinor type="Integer"/>
      <coordinateMetadata type="String"><![CDATA[PROJCS["SWEREF99 TM",GEOGCS["SWEREF99"],AUTHORITY["EPSG","3006"]]]]></coordinateMetadata>
      <data3D type="Vector"><vectorChild type="Structure"><name type="String"><![CDATA[Fasad norr]]></name><sensorModel type="String">Prov</sensorModel>
      <points type="CompressedVector" fileOffset="${offsets[0]}" recordCount="${N}"><prototype type="Structure">
      <cartesianX type="ScaledInteger" minimum="-100" maximum="1500" scale="0.01"/><cartesianY type="Integer" minimum="6580000" maximum="6580000"/><cartesianZ type="Float"/>
      <cartesianInvalidState type="Integer" minimum="0" maximum="2"/><colorRed type="Integer" minimum="0" maximum="255"/><colorGreen type="Integer" minimum="0" maximum="255"/><colorBlue type="Integer" minimum="0" maximum="255"/>
      </prototype></points></vectorChild><vectorChild type="Structure"><pose type="Structure"><rotation type="Structure"><w type="Float">${Math.SQRT1_2}</w><x type="Float"/><y type="Float"/><z type="Float">${Math.SQRT1_2}</z></rotation>
      <translation type="Structure"><x type="Float">10</x><y type="Float">6580000</y><z type="Float">5</z></translation></pose>
      <points type="CompressedVector" fileOffset="${offsets[1]}" recordCount="2"><prototype type="Structure"><sphericalRange type="Float" precision="single"/><sphericalAzimuth type="Float" precision="single"/><sphericalElevation type="Float" precision="single"/>
      <intensity type="Float" precision="single" minimum="0" maximum="1"/></prototype></points></vectorChild></data3D></e57Root>`);
  }

  test('cloud: E57 is read bit by bit across its packets, its invalid points left out and a scan moved by its pose', async (assert) => {
    assert.equal(e57.crc32c(enc('123456789'), 0, 9), 0xe3069283, 'the check value of CRC-32C');
    const bytes = twoScans();
    const f = await e57.open(new Blob([bytes]));
    assert.equal(f.scans.length, 2);
    const pts = [];
    await e57.points(f, f.scans[0], (x, y, z, r, g, b) => pts.push([x, y, z, r, g, b]));
    assert.equal(pts.length, 54, 'six of sixty are marked invalid');
    assert.ok(pts.every((p, k) => { const i = k + Math.floor(k / 9); return near(p[0], (i - 100) / 100) && p[1] === 6580000 && near(p[2], i / 10) && p[3] === 255 && p[4] === i && p[5] === 0; }), JSON.stringify(pts.slice(0, 12)));
    const two = [];
    await e57.points(f, f.scans[1], (...p) => two.push(p));
    assert.ok(near(two[0][0], 10) && near(two[0][1], 6580002) && near(two[1][0], 8, 1e-5) && near(two[1][1], 6580000, 1e-5) && two[0][2] === 5, 'a quarter turn about Z and a move: ' + JSON.stringify(two));
    assert.deepEqual([two[0][3], two[1][3]], [51, 102], 'the intensity as grey');
    const p = await cloud.preview(/** @type {any} */ (new File([bytes], 'skanning.e57')));
    assert.deepEqual([p.model.points, p.model.elements, p.crs, p.dataRows[0][0]], [56, 2, 'EPSG:3006', 'Fasad norr']);
    return 'ok';
  });

  /** Two scans of two scanners: the first with a colour and an intensity of 12 bits between its own limits, the second with an intensity from 0 to 1 and no colour. */
  function litScans() {
    const f32 = (list) => new Uint8Array(new Float32Array(list).buffer); const xyz = [f32([0, 1, 2]), f32([0, 0, 0]), f32([5, 6, 7])];
    return e57File([[...xyz, packed([10, 20, 30], 8), packed([0, 0, 0], 8), packed([255, 255, 255], 8), packed([100, 200, 300], 12), packed([0, 0, 1], 1)], [...xyz, f32([0, 0.5, 1])]], (offsets) => {
      const place = ['X', 'Y', 'Z'].map((k) => `<cartesian${k} type="Float" precision="single"/>`).join('');
      return `<?xml version="1.0"?><e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0"><versionMajor type="Integer">1</versionMajor><data3D type="Vector">
        <vectorChild type="Structure"><name type="String">Plan 1</name><intensityLimits type="Structure"><intensityMinimum type="Integer">100</intensityMinimum><intensityMaximum type="Integer">300</intensityMaximum></intensityLimits>
        <points type="CompressedVector" fileOffset="${offsets[0]}" recordCount="3"><prototype type="Structure">${place}${['Red', 'Green', 'Blue'].map((k) => `<color${k} type="Integer" minimum="0" maximum="255"/>`).join('')}
        <intensity type="Integer" minimum="0" maximum="4095"/><isIntensityInvalid type="Integer" minimum="0" maximum="1"/></prototype></points></vectorChild>
        <vectorChild type="Structure"><name type="String">Plan 2</name><points type="CompressedVector" fileOffset="${offsets[1]}" recordCount="3"><prototype type="Structure">${place}<intensity type="Float" precision="single" minimum="0" maximum="1"/></prototype></points></vectorChild></data3D></e57Root>`;
    });
  }
  test('cloud: the intensity of an E57 follows beside the colour, and scans of different scanners have one scale (P-1154)', async (assert) => {
    const f = await e57.open(new Blob([litScans()])); const one = []; const two = [];
    await e57.points(f, f.scans[0], (...p) => one.push(p.slice(3))); await e57.points(f, f.scans[1], (...p) => two.push(p.slice(3)));
    assert.deepEqual([one, two], [[[10, 0, 255, 0], [20, 0, 255, 32768], [30, 0, 255, 0]], [[0, 0, 0, 0], [128, 128, 128, 32768], [255, 255, 255, 65535]]], 'the colour as it is; an intensity said to be invalid is none');
    const meta = await cloud.importFile(/** @type {any} */ (new File([litScans()], 'ljus.e57')), {}, 'Ljus'); created.push(meta.id);
    const m = await D.ensure(['draw'], () => D.require('viz/model-draw')).then((draw) => draw.meshesOf(meta.id)); const cc = D.require('viz/cloud-colors'); const no = cc.clouds(m)[0];
    assert.deepEqual([meta.model.colorBy, cc.ways(m), Array.from(m.batches[no].intensity)], ['rgb', ['own', 'height', 'intensity', 'class', 'one'], [0, 32768, 0, 0, 32768, 65535]]);
    const scans = await cc.colorsOf(m, no, 'class', { colorOf: (id) => cc.ofClass(id - 1, true) }); assert.ok(scans && scans[0] !== scans[9], 'and the scans by a colour each');
    return 'ok';
  });

  test('cloud: a damaged page of E57 is refused and says which', async (assert) => {
    const bytes = twoScans(); bytes[60] ^= 1;
    const err = await cloud.preview(/** @type {any} */ (new File([bytes], 'x.e57'))).then(() => null, (e) => e);
    assert.equal(err && err.message, D.t('cloud.err.e57', { detail: D.t('cloud.err.e57.crc', { page: 1 }) }));
    const short = await cloud.preview(/** @type {any} */ (new File([twoScans().subarray(0, 1024)], 'x.e57'))).then(() => null, (e) => e);
    assert.ok(short, 'a file cut short is refused');
    return 'ok';
  });

  /** A PLY of four points with colour and class, or of a square and a triangle. */
  function plyFile(format, faces) {
    const pts = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 1.5]];
    const head = `ply\nformat ${format} 1.0\ncomment prov\nelement vertex 4\nproperty float x\nproperty double y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nproperty uchar classification\n${faces ? 'element face 2\nproperty list uchar int vertex_indices\n' : ''}end_header\n`;
    const rgb = (i) => [10 * i, 20, 30, i < 2 ? 2 : 6];
    const list = [[0, 1, 2, 3], [0, 1, 3]];
    if (format === 'ascii') return enc(head + pts.map((p, i) => [...p, ...rgb(i)].join(' ')).join('\n') + '\n' + (faces ? list.map((f) => [f.length, ...f].join(' ')).join('\n') + '\n' : ''));
    const little = format === 'binary_little_endian';
    const body = new Uint8Array(4 * 20 + (faces ? 1 + 16 + 1 + 12 : 0)); const dv = new DataView(body.buffer);
    pts.forEach((p, i) => { const o = i * 20; dv.setFloat32(o, p[0], little); dv.setFloat64(o + 4, p[1], little); dv.setFloat32(o + 12, p[2], little); body.set(rgb(i), o + 16); });
    if (faces) { let o = 80; for (const f of list) { body[o++] = f.length; for (const v of f) { dv.setInt32(o, v, little); o += 4; } } }
    return join([enc(head), body]);
  }
  test('cloud: PLY in ASCII and either byte order gives the same points by class and the same mesh', async (assert) => {
    for (const format of ['ascii', 'binary_little_endian', 'binary_big_endian']) {
      const p = await cloud.preview(/** @type {any} */ (new File([plyFile(format, false)], 'moln.ply')));
      assert.deepEqual([p.model.points, p.dataRows.map((r) => r[1])], [4, [2, 2]], format + ': two points of each class');
      const m = await cloud.preview(/** @type {any} */ (new File([plyFile(format, true)], 'yta.ply')));
      assert.deepEqual([m.model.points, m.model.triangles], [undefined, 3], format + ': a square is two triangles');
    }
    const cut = await cloud.preview(/** @type {any} */ (new File([plyFile('binary_little_endian', false).slice(0, -5)], 'x.ply'))).then(() => null, (e) => e);
    assert.equal(cut && cut.message, D.t('cloud.err.ply', { detail: D.t('cloud.err.ply.short', { n: 4, m: 3 }) }));
    return 'ok';
  });

  test('cloud: the octree of COPC gives the coarsest levels that fit, through pages of pages', async (assert) => {
    const entry = (level, at, bytes, count) => { const b = new Uint8Array(32); const dv = new DataView(b.buffer); dv.setInt32(0, level, true); b.set(u64(at), 16); dv.setInt32(24, bytes, true); dv.setInt32(28, count, true); return b; };
    // The root page at 100: the root node, a node of level 1 and a page (at 300) with the other of level 1 and one of level 2.
    const file = new Uint8Array(400);
    file.set(join([entry(0, 10, 1, 5), entry(1, 11, 1, 4), entry(1, 300, 64, -1)]), 100);
    file.set(join([entry(1, 12, 1, 3), entry(2, 13, 1, 50)]), 300);
    const root = { offset: 100, size: 96 };
    const all = await copc.nodes(new Blob([file]), root, 1000);
    assert.deepEqual([all.nodes.map((n) => n.at), all.level, all.count], [[10, 11, 12, 13], 2, 62]);
    const some = await copc.nodes(new Blob([file]), root, 20);
    assert.deepEqual([some.nodes.map((n) => n.at), some.level, some.count], [[10, 11, 12], 1, 12]);
    const least = await copc.nodes(new Blob([file]), root, 1);
    assert.equal(least.count, 5, 'the first level is read whatever the budget');
    // Two bytes a record; the slices asked for do not follow the nodes.
    const next = copc.source(new Blob([file]), some.nodes, 2, async (bytes, count) => new Uint8Array(count * 2).fill(count).buffer);
    assert.deepEqual([Array.from(new Uint8Array(await next(7))), Array.from(new Uint8Array(await next(5)))], [[5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 4, 4, 4, 4], [4, 4, 4, 4, 3, 3, 3, 3, 3, 3]]);
    return 'ok';
  });

  test('cloud: three scans with over two million points are thinned alike, coloured by scan and by intensity, and beside another E57 (P-1154)', async (assert) => {
    const each = 720000; const f32 = (fn) => new Uint8Array(Float32Array.from({ length: each }, (_v, i) => fn(i)).buffer);
    const xy = [f32((i) => (i % 1200) / 100), f32((i) => Math.floor(i / 1200) / 100)];
    const place = ['X', 'Y', 'Z'].map((k) => `<cartesian${k} type="Float" precision="single"/>`).join('');
    const light = ['<intensity type="Float" precision="single" minimum="0" maximum="1"/>', '<intensity type="Integer" minimum="0" maximum="65535"/>', ''];
    const bytes = e57File([[...xy, f32(() => 0), f32((i) => (i % 1000) / 999)], [...xy, f32(() => 3), new Uint8Array(Uint16Array.from({ length: each }, (_v, i) => i % 65536).buffer)], [...xy, f32(() => 6)]],
      (offsets) => `<?xml version="1.0"?><e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0"><versionMajor type="Integer">1</versionMajor><data3D type="Vector">${offsets.map((at, k) => `<vectorChild type="Structure"><name type="String">Plan ${k + 1}</name><points type="CompressedVector" fileOffset="${at}" recordCount="${each}"><prototype type="Structure">${place}${light[k]}</prototype></points></vectorChild>`).join('')}</data3D></e57Root>`, 16000);
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw')); const cc = await D.ensure(['model'], () => D.require('viz/cloud-colors')); const { t } = D.require('ui/i18n');
    const meta = await cloud.importFile(/** @type {any} */ (new File([bytes], 'stor.e57')), {}, 'Stor'); created.push(meta.id);
    assert.deepEqual([meta.model.pointsTotal, meta.model.points, meta.model.step, meta.rowCount, meta.model.colorBy], [each * 3, each * 1.5, 2, 3, 'intensity'], 'every other point of every scan');
    const small = await cloud.importFile(/** @type {any} */ (new File([litScans()], 'liten.e57')), {}, 'Liten'); created.push(small.id);
    try {
      const own = await draw.meshesOf(meta.id); const no = cc.clouds(own)[0]; const batch = own.batches[no];
      const spans = Array.from(own.byElement).sort((a, b) => a[0] - b[0]).map(([id, list]) => [Number(id), batch.index[list[1]], batch.index[list[1] + list[2] - 1], list[2]]);
      assert.deepEqual(spans.map((s) => [s[0], s[3]]), [[1, each / 2], [2, each / 2], [3, each / 2]]);
      const topOf = (i) => { let v = 0; for (let k = i; k < i + 1000; k++) v = Math.max(v, batch.intensity[k]); return v; };
      assert.ok(topOf(spans[0][1]) > 65000 && topOf(spans[1][1]) < 2000 && topOf(spans[2][1]) === 0, 'the intensity stays with its point through the thinning, and a scan without one has none');
      const m = await draw.federate(own, [{ slot: 1, meshes: await draw.meshesOf(small.id), geo: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 10, 0, 1] }]); const [a, b] = cc.clouds(m);
      const put = new Map(); const handle = { meshes: m, setPointColors: (k, c) => put.set(k, c) };
      const panel = D.require('ui/bearbeta/cloud-color').create({ handle: () => handle, model: () => meta, metaOf: (slot) => (slot ? small : meta), failed: (err) => { throw err; } });
      const choose = async (way) => { put.clear(); panel.draw(); const sel = /** @type {any} */ (panel.el.querySelector('[data-cloud-color-way]')); sel.value = way; sel.dispatchEvent(new Event('change')); for (let k = 0; put.size < 2; k++) { if (k > 400) throw new Error('timeout: ' + way); await new Promise((r) => setTimeout(r, 50)); } await new Promise((r) => setTimeout(r, 0)); };
      const at = (c, i) => Array.from(c.slice(i * 3, i * 3 + 3)); const lin = (c) => c.map((v) => cc.LINEAR[v]);
      await choose('class'); const [ca, cb] = [put.get(a), put.get(b)];
      assert.deepEqual(spans.flatMap((s) => [at(ca, s[1]), at(ca, s[2])]), [0, 0, 1, 1, 2, 2].map((k) => lin(cc.ofClass(k, true))), 'a colour a scan, from its first point to its last');
      assert.deepEqual([at(cb, 0), at(cb, 5)], [lin(cc.ofClass(0, true)), lin(cc.ofClass(1, true))], 'the linked file\'s scans too');
      assert.deepEqual(Array.from(panel.el.querySelectorAll('[data-cloud-color-legend] li')).map((x) => (x.textContent || '').trim()), [1, 2, 3].map((n) => t('cloud.scan', { n })), 'and the legend says which');
      await choose('intensity'); assert.ok(put.get(a)[0] < put.get(a)[(spans[0][1] + 499) * 3] && put.get(b).length === 18, 'darker to lighter in each file');
      await choose('own');
    } finally { draw.clearCache(); }
    return 'ok';
  }, 120000);
  test('cloud: a scan with neither colour nor intensity is grey beside those that have one, not black (P-1154)', async (assert) => {
    const f32 = (list) => new Uint8Array(new Float32Array(list).buffer); const xyz = [f32([0, 1, 2]), f32([0, 0, 0]), f32([5, 6, 7])]; const place = ['X', 'Y', 'Z'].map((k) => `<cartesian${k} type="Float" precision="single"/>`).join('');
    const rgb = [packed([10, 20, 30], 8), packed([0, 0, 0], 8), packed([255, 255, 255], 8)]; const color = ['Red', 'Green', 'Blue'].map((k) => `<color${k} type="Integer" minimum="0" maximum="255"/>`).join('');
    const bytes = e57File([xyz, [...xyz, ...rgb]], (offsets) => `<?xml version="1.0"?><e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0"><versionMajor type="Integer">1</versionMajor><data3D type="Vector">${offsets.map((at, k) => `<vectorChild type="Structure"><points type="CompressedVector" fileOffset="${at}" recordCount="3"><prototype type="Structure">${place}${k ? color : ''}</prototype></points></vectorChild>`).join('')}</data3D></e57Root>`);
    const p = await cloud.read(/** @type {any} */ (new File([bytes], 'blandad.e57')));
    assert.deepEqual(Array.from(p.scan.rgb), [128, 128, 128, 128, 128, 128, 128, 128, 128, 10, 0, 255, 20, 0, 255, 30, 0, 255]);
    return 'ok';
  });
  test('cloud: an E57 file becomes a model of points with a part per scan, and a PLY with faces a model of triangles', async (assert) => {
    const datasets = D.require('data/datasets');
    const importer = D.require('io/import');
    const f = new File([twoScans()], 'skanning.e57');
    assert.equal((await importer.preview(f, {})).importer, 'cloud');
    const meta = await cloud.importFile(f, {}, 'Skanning');
    created.push(meta.id);
    assert.ok(meta.kind === 'model' && meta.model.points === 56 && meta.model.colorBy === 'rgb' && meta.rowCount === 2, JSON.stringify(meta.model));
    assert.equal(D.require('data/terrain-source').kindOf(meta), 'points', 'the terrain can be made from it');
    const e = (await datasets.ensureOpen(meta.id)).engine;
    assert.deepEqual((await e.exec("select namn, kategori from data order by id"))[0].values, [['Fasad norr', 'skanning'], [D.t('cloud.scan', { n: 2 }), 'skanning']]);
    const back = await D.require('data/terrain-source').meshOf(await datasets.get(meta.id));
    assert.ok(back.points.length === 56 * 3 && Math.abs(back.points[1] - 6580000) < 0.01, 'the points in the file\'s own coordinates');
    const m = await cloud.importFile(new File([plyFile('ascii', true)], 'yta.ply'), {}, 'Yta');
    created.push(m.id);
    assert.ok(m.model.triangles === 3 && !m.model.points && m.model.format === 'ply', JSON.stringify(m.model));
    return 'ok';
  });

  test('cloud: a model without an IFC file has no Nyckeltal in Rita, and no error (J164)', async (assert) => {
    const datasets = D.require('data/datasets'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (const end = performance.now() + 30000; ;) { const v = fn(); if (v) return v; if (performance.now() > end) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 40)); } };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      const m = await cloud.importFile(new File([plyFile('ascii', true)], 'yta2.ply'), {}, 'Yta i Rita'); created.push(m.id); assert.ok(await datasets.get(m.id), 'kept'); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === m.id), 'the model in the store');
      shell.store.set({ selectedId: m.id }); shell.activate('rita'); const part = (/** @type {string} */ id) => root.querySelector(`.dm-right [data-model-inspector-section="${id}"]`);
      await until(() => part('model') && part('element'), 'the inspector'); assert.ok(!part('figures') && !root.querySelector('.dm-right').textContent.includes(D.t('plancheck.err.file')), 'no section that needs an IFC file');
    } finally { root.remove(); }
    return 'ok';
  }, 60000);

  test('cloud: cleanup', async () => {
    for (const id of created) await D.require('data/datasets').remove(id).catch(() => {});
    return 'ok';
  });
})();
