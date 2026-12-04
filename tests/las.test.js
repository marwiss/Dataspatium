// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for LAS point clouds (io/importers/las, PLAN 12 c) on small LAS files written here byte by byte: LAS 1.2 with RGB and its
 * coordinate system as GeoKeys in SWEREF 99 TM's metres, LAS 1.4 with point format 6, the 64-bit count only and the WKT of a
 * compound system in an extended VLR, LAS 1.0 without classes. The points become a model of a part per class drawn as points
 * (a glTF of points read by engines/gltf), coloured by RGB, class or height; a point budget thins regularly and says so; the
 * table has a row per class. The 3D view draws, picks, marks and hides the points. LAZ is unpacked by engines/laz (here a
 * stand-in that hands back the records) and read as LAS; other versions, other point formats and a file cut short are refused
 * with a message, and a file without a name is recognised by `LASF`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const las = D.require('io/importers/las');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const created = [];
  const RECORD = [20, 28, 26, 34, 57, 63, 30, 36, 38, 59, 67];
  const RGB_AT = { 2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30 };
  const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
  const ascii = (b, at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
  const u64 = (dv, at, v) => { dv.setUint32(at, v % 4294967296, true); dv.setUint32(at + 4, Math.floor(v / 4294967296), true); };

  /**
   * A LAS file. Points are {x, y, z, cls, rgb?}; VLRs and EVLRs are {user, id, payload}.
   * @param {{minor?: number, format?: number, points: any[], scale?: number[], offset?: number[], vlrs?: any[], evlrs?: any[], laz?: boolean, wideOnly?: boolean, count?: number, major?: number}} o
   */
  function lasFile(o) {
    const minor = o.minor === undefined ? 2 : o.minor; const format = o.format || 0;
    const headerSize = minor >= 4 ? 375 : minor === 3 ? 235 : 227;
    const rec = RECORD[format] || 20;
    const vlrs = o.vlrs || []; const evlrs = o.evlrs || [];
    const offset = headerSize + vlrs.reduce((n, v) => n + 54 + v.payload.length, 0);
    const n = o.points.length;
    const size = offset + n * rec + evlrs.reduce((s, v) => s + 60 + v.payload.length, 0);
    const b = new Uint8Array(size); const dv = new DataView(b.buffer);
    const scale = o.scale || [0.01, 0.01, 0.01]; const shift = o.offset || [0, 0, 0];
    ascii(b, 0, 'LASF'); b[24] = o.major || 1; b[25] = minor;
    ascii(b, 26, 'handskriven'); ascii(b, 58, 'Dataspatium prov');
    dv.setUint16(94, headerSize, true); dv.setUint32(96, offset, true); dv.setUint32(100, vlrs.length, true);
    b[104] = format | (o.laz ? 0x80 : 0); dv.setUint16(105, rec, true);
    const count = o.count === undefined ? n : o.count;
    dv.setUint32(107, o.wideOnly ? 0 : count, true);
    [0, 1, 2].forEach((k) => { dv.setFloat64(131 + k * 8, scale[k], true); dv.setFloat64(155 + k * 8, shift[k], true); });
    const axis = (k) => o.points.map((p) => [p.x, p.y, p.z][k]);
    [0, 1, 2].forEach((k) => { dv.setFloat64(179 + k * 16, Math.max(...axis(k)), true); dv.setFloat64(187 + k * 16, Math.min(...axis(k)), true); });
    if (minor >= 4) { u64(dv, 235, evlrs.length ? offset + n * rec : 0); dv.setUint32(243, evlrs.length, true); u64(dv, 247, count); }
    let at = headerSize;
    for (const v of vlrs) { ascii(b, at + 2, v.user); dv.setUint16(at + 18, v.id, true); dv.setUint16(at + 20, v.payload.length, true); b.set(v.payload, at + 54); at += 54 + v.payload.length; }
    o.points.forEach((p, i) => {
      const r = offset + i * rec;
      dv.setInt32(r, Math.round((p.x - shift[0]) / scale[0]), true); dv.setInt32(r + 4, Math.round((p.y - shift[1]) / scale[1]), true); dv.setInt32(r + 8, Math.round((p.z - shift[2]) / scale[2]), true);
      dv.setUint16(r + 12, 100, true); b[r + 14] = 0x09;
      if (format >= 6) b[r + 16] = p.cls || 0; else b[r + 15] = p.cls || 0;
      if (p.rgb && RGB_AT[format] !== undefined) p.rgb.forEach((c, k) => dv.setUint16(r + RGB_AT[format] + k * 2, c, true));
    });
    at = offset + n * rec;
    for (const v of evlrs) { ascii(b, at + 2, v.user); dv.setUint16(at + 18, v.id, true); u64(dv, at + 20, v.payload.length); b.set(v.payload, at + 60); at += 60 + v.payload.length; }
    return b;
  }
  /** A GeoKeyDirectory with a projected system. */
  function geoKeys(code) {
    const k = new Uint16Array([1, 1, 0, 2, 1024, 0, 1, 1, 3072, 0, 1, code]);
    return new Uint8Array(k.buffer);
  }
  const enc = (s) => new TextEncoder().encode(s + '\0');
  /** A compound WKT (SWEREF 99 TM + RH2000) whose own code comes last, as programs write it. */
  const COMPOUND = 'COMPD_CS["SWEREF99 TM + RH2000",PROJCS["SWEREF99 TM",GEOGCS["SWEREF99",DATUM["SWEREF99",SPHEROID["GRS 1980",6378137,298.257222101,AUTHORITY["EPSG","7019"]],AUTHORITY["EPSG","6619"]],AUTHORITY["EPSG","4619"]],PROJECTION["Transverse_Mercator"],UNIT["metre",1,AUTHORITY["EPSG","9001"]],AUTHORITY["EPSG","3006"]],VERT_CS["RH2000 height",VERT_DATUM["Rikets hojdsystem 2000",2005,AUTHORITY["EPSG","5208"]],AUTHORITY["EPSG","5613"]],AUTHORITY["EPSG","5845"]]';

  /** Ground (class 2) as a 10 × 10 grid one metre apart in SWEREF 99 TM, with two building points above it, in RGB. */
  function swerefPoints() {
    const pts = [];
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) pts.push({ x: 674000 + i, y: 6580000 + j, z: 20 + i * 0.1, cls: 2, rgb: [30000, 40000, 20000] });
    pts.push({ x: 674004.5, y: 6580004.5, z: 32, cls: 6, rgb: [65535, 0, 0] }, { x: 674005.5, y: 6580005.5, z: 33, cls: 6, rgb: [65535, 0, 0] });
    return pts;
  }

  test('las: coordinate systems from WKT, the horizontal part of a compound one, and from GeoKeys', async (assert) => {
    assert.equal(las.wktCrs(COMPOUND), 'EPSG:3006', 'the projected part of a compound system');
    assert.equal(las.wktCrs('PROJCRS["ETRS89 / TM35FIN(E,N)",BASEGEOGCRS["ETRS89",DATUM["European Terrestrial Reference System 1989",ELLIPSOID["GRS 1980",6378137,298.257222101]],ID["EPSG",4258]],CONVERSION["TM35FIN"],ID["EPSG",3067]]'), 'EPSG:3067', 'WKT 2 with ID');
    assert.equal(las.wktCrs('GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],AUTHORITY["EPSG","4326"]]'), 'EPSG:4326');
    assert.equal(las.wktCrs('PROJCS["SWEREF99 TM",GEOGCS["SWEREF99"]]'), 'SWEREF99 TM', 'a name without a code');
    assert.equal(las.geoKeysCrs(geoKeys(3006)), 'EPSG:3006');
    assert.equal(las.geoKeysCrs(geoKeys(32767)), null, 'a user-defined system names no code');
    return 'ok';
  });

  test('las: LAS 1.2 with RGB and GeoKeys becomes a model of points, a part per class, the table a row per class', async (assert) => {
    const bytes = lasFile({ minor: 2, format: 3, points: swerefPoints(), offset: [674000, 6580000, 0], vlrs: [{ user: 'LASF_Projection', id: 34735, payload: geoKeys(3006) }] });
    const p = await importer.preview(new File([bytes], 'moln.las'), {});
    assert.equal(p.importer, 'las');
    assert.ok(p.kind === 'model' && p.model.points === 102 && p.model.pointsTotal === 102 && p.model.step === 1 && p.model.crs === 'EPSG:3006' && p.model.schema === 'LAS 1.2', JSON.stringify(p.model));
    assert.deepEqual(p.dataRows, [[2, t('las.class.2'), 100], [6, t('las.class.6'), 2]]);
    const meta = await importer.run(new File([bytes], 'moln.las'), {}, null, 'Moln');
    created.push(meta.id);
    assert.ok(meta.kind === 'model' && meta.model.geometry === 'mesh' && meta.model.format === 'las' && meta.model.colorBy === 'rgb' && meta.model.points === 102, JSON.stringify(meta.model));
    assert.deepEqual(meta.model.origin, [674005, 6580005, 0], 'whole metres near the middle of the bounds');
    const cols = (await datasets.columns(meta.id)).map((c) => c.name);
    const rows = await datasets.query(meta.id);
    const pick = (r, n) => r[cols.indexOf(n)];
    assert.deepEqual(rows.map((r) => [pick(r, 'id'), pick(r, 'guid'), pick(r, 'namn'), pick(r, 'klassificering'), pick(r, 'kategori')]), [[3, '2', t('las.class.2'), '2', 'punktklass'], [7, '6', t('las.class.6'), '6', 'punktklass']]);
    const engine = (await datasets.ensureOpen(meta.id)).engine;
    const props = (await engine.exec("select namn, tal from _properties where id = 3 order by namn"))[0].values;
    const get = (name) => (props.find((r) => r[0] === name) || [])[1];
    assert.ok(get('punkter') === 100 && near(get('x_min'), 674000) && near(get('x_max'), 674009) && near(get('y_max'), 6580009) && near(get('z_max'), 20.9), JSON.stringify(props));
    const draw = D.require('viz/model-draw');
    const m = await draw.meshesOf(meta.id);
    const batch = m.batches.find((b) => b.points);
    assert.ok(batch && m.points === 102 && m.triangles === 0, 'one batch of points: ' + m.points);
    const ground = m.stats.get(3);
    assert.ok(near(ground.min[0], -5) && near(ground.max[0], 4) && near(ground.min[1], 20) && near(ground.max[1], 20.9) && near(ground.min[2], -4) && near(ground.max[2], 5), 'Z up turned to Y up, north to -Z: ' + JSON.stringify(ground));
    const linear = (c) => { const v = c / 255; return Math.round(255 * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); };
    const roofAt = m.byElement.get(7);
    const first = batch.index[roofAt[1]];
    assert.deepEqual(Array.from(batch.colors.subarray(first * 3, first * 3 + 3)), [255, 0, 0], 'RGB in 16 bits, red');
    const g0 = batch.index[m.byElement.get(3)[1]];
    assert.deepEqual(Array.from(batch.colors.subarray(g0 * 3, g0 * 3 + 3)), [linear(30000 >> 8), linear(40000 >> 8), linear(20000 >> 8)], 'linear as glTF has it');
    const original = await D.require('io/export').exportDataset(meta.id, 'model-original');
    assert.equal(original.filename, 'moln.las', 'the file kept');
    assert.equal(new Uint8Array(await original.blob.arrayBuffer()).length, bytes.length);
    const glb = await D.require('io/export').exportDataset(meta.id, 'model-glb');
    const gb = new Uint8Array(await glb.blob.arrayBuffer());
    const jl = new DataView(gb.buffer).getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(gb.subarray(20, 20 + jl)));
    const prim = json.meshes.map((x) => x.primitives[0]).find((x) => x.mode === 0);
    assert.ok(prim && prim.attributes.COLOR_0 !== undefined, 'the glTF export has the points with their colours');
    assert.equal(D.require('data/kinds').summary(await datasets.get(meta.id)), t('las.summary', { n: '102' }));
    draw.clearCache();
    return 'ok';
  });

  test('las: the 3D view draws the points, picks a class, marks it and hides the other', async (assert) => {
    const meta = await datasets.get(created[0]);
    const draw = D.require('viz/model-draw');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:400px; height:300px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null;
    try {
      hd = await draw.render(host, { datasetId: meta.id }, { width: 400, height: 300, navigation: true });
      assert.equal(hd.info.points, 102);
      hd.standardView('top');
      const id = hd.pickAt(200, 150);
      assert.ok(id === 3 || id === 7, 'a class under the middle: ' + id);
      assert.ok(hd.pivotAt(200, 150) !== null, 'a point to turn about');
      assert.equal(hd.select([7]), 1, 'the building class marked');
      assert.ok(hd.setColors([{ color: '#c0392b', ids: [3] }]) >= 1, 'a class in a colour of its own');
      hd.setVisible([7]);
      hd.redraw();
      assert.ok(hd.pickAt(5, 5) === null, 'nothing in the corner');
    } finally { if (hd) hd.destroy(); host.remove(); draw.clearCache(); }
    return 'ok';
  });

  test('las: LAS 1.4 with point format 6, a 64-bit count and WKT in an EVLR, thinned by a budget and coloured by class', async (assert) => {
    const pts = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: 10 + i, y: 20, z: i, cls: i < 4 ? 2 : 1 }));
    const bytes = lasFile({ minor: 4, format: 6, points: pts, scale: [0.001, 0.001, 0.001], wideOnly: true, evlrs: [{ user: 'LASF_Projection', id: 2112, payload: enc(COMPOUND) }] });
    const p = await importer.preview(new File([bytes], 'tunn.las'), { budget: 3 });
    assert.ok(p.model.pointsTotal === 7 && p.model.step === 3 && p.model.points === 3 && p.model.crs === 'EPSG:3006' && p.model.schema === 'LAS 1.4', JSON.stringify(p.model));
    assert.deepEqual(p.dataRows, [[1, t('las.class.1'), 3], [2, t('las.class.2'), 4]], 'the counts count every point');
    const words = D.require('data/kinds').pointsText(p.model);
    assert.ok(words.includes('3') && words.includes('7'), 'the thinning in words: ' + words);
    const meta = await las.importFile(new File([bytes], 'tunn.las'), { budget: 3 }, 'Tunn');
    created.push(meta.id);
    assert.ok(meta.model.colorBy === 'class' && meta.model.points === 3 && meta.model.step === 3, JSON.stringify(meta.model));
    const m = await D.require('viz/model-draw').meshesOf(meta.id);
    assert.ok(m.points === 3 && m.byElement.has(2) && m.byElement.has(3), 'points 0, 3 and 6 kept, in both classes');
    D.require('viz/model-draw').clearCache();
    return 'ok';
  });

  test('las: LAS 1.0 without classes is coloured by height; a file without a name is recognised by LASF', async (assert) => {
    const pts = [0, 1, 2, 3].map((i) => ({ x: i, y: 0, z: i * 10, cls: 0 }));
    const bytes = lasFile({ minor: 0, format: 1, points: pts });
    const meta = await importer.run(new File([bytes], 'hojd.las'), {}, null, 'Höjd');
    created.push(meta.id);
    assert.ok(meta.model.colorBy === 'height' && meta.model.points === 4 && !meta.model.crs, JSON.stringify(meta.model));
    const m = await D.require('viz/model-draw').meshesOf(meta.id);
    const b = m.batches.find((x) => x.points);
    assert.ok(b.colors[0] !== b.colors[9] || b.colors[2] !== b.colors[11], 'low and high in different colours');
    D.require('viz/model-draw').clearCache();
    const f = await importer.recognise(new File([bytes], t('import.paste.file')));
    assert.equal((importer.recognisedAs(f) || {}).id, 'las');
    return 'ok';
  });

  test('las: LAZ is unpacked by engines/laz and read as LAS, by bit 7 or by the laszip VLR, and an engine that fails says so (PLAN 12 c)', async (assert) => {
    const engine = D.require('engines/laz');
    const opened = [];
    // A stand-in for laz-perf: the test's "LAZ" holds its records unpacked, which the stand-in hands back a slice at a time.
    engine.setEngine(async (bytes) => {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const offset = dv.getUint32(96, true); const length = dv.getUint16(105, true); const count = dv.getUint32(107, true);
      let at = 0; const slices = [];
      opened.push(slices);
      return {
        count, length, format: bytes[104] & 0x3f,
        next: async (max) => { const n = Math.min(max, count - at); slices.push(n); const out = bytes.slice(offset + at * length, offset + (at + n) * length).buffer; at += n; return out; },
        close: async () => {},
      };
    });
    try {
      const vlrs = [{ user: 'LASF_Projection', id: 34735, payload: geoKeys(3006) }];
      const plain = lasFile({ points: swerefPoints(), format: 2, vlrs });
      const packed = lasFile({ points: swerefPoints(), format: 2, laz: true, vlrs: vlrs.concat([{ user: 'laszip encoded', id: 22204, payload: new Uint8Array(34) }]) });
      const a = await importer.preview(new File([plain], 'moln.las'), {});
      const b = await importer.preview(new File([packed], 'moln.laz'), {});
      assert.equal(b.importer, 'las');
      assert.deepEqual(b.dataRows, a.dataRows, 'the same classes and counts');
      assert.equal(b.crs, 'EPSG:3006');
      assert.equal(b.model.schema, 'LAZ (LAS 1.2)');
      assert.equal(opened.length, 1, 'unpacked once');
      const vlrOnly = lasFile({ points: swerefPoints(), format: 2, vlrs: vlrs.concat([{ user: 'laszip encoded', id: 22204, payload: new Uint8Array(34) }]) });
      const c = await importer.preview(new File([vlrOnly], 'packad.las'), {});
      assert.ok(c.model.schema === 'LAZ (LAS 1.2)' && opened.length === 2, 'the laszip VLR alone');
      const meta = await importer.run(new File([packed], 'moln.laz'), {}, null, 'LAZ-prov');
      created.push(meta.id);
      const full = await datasets.get(meta.id);
      assert.equal(full.source.format, 'laz');
      assert.equal(full.importOptions && full.importOptions.crs, 'EPSG:3006');
      engine.setEngine(async () => { throw new Error('unsupported point format'); });
      let msg = '';
      try { await importer.preview(new File([packed], 'trasig.laz'), {}); } catch (err) { msg = err.message; }
      assert.equal(msg, t('las.err.laz.read', { detail: 'unsupported point format' }));
    } finally { engine.setEngine(null); }
    return 'ok';
  });

  test('las: other versions and point formats and a file cut short are refused with a message', async (assert) => {
    const pts = [{ x: 0, y: 0, z: 0, cls: 2 }];
    const refused = async (bytes, name) => { try { await importer.preview(new File([bytes], name), {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused(lasFile({ points: pts, major: 2 }), 'ny.las'), t('las.err.version', { version: '2.2' }));
    const odd = lasFile({ points: pts }); odd[104] = 11;
    assert.equal(await refused(odd, 'udda.las'), t('las.err.format', { format: 11 }));
    assert.equal(await refused(lasFile({ points: pts, count: 5 }), 'kort.las'), t('las.err.truncated', { n: 5, m: 1 }));
    assert.equal(await refused(new Uint8Array(300), 'tom.las'), t('las.err.signature'));
    return 'ok';
  });

  test('las: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
