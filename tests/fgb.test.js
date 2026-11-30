// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for FlatGeobuf as a map layer (io/importers/fgb, PLAN 12 c) on small files written here with a FlatBuffers writer of
 * the tests' own: a file in SWEREF 99 TM with a spatial index (skipped), columns of several types (one named geometry) and a
 * point, a polygon with a hole, a multipolygon and a line, each with its own geometry type; a file without index or count
 * whose polygons take the header's type and have heights; and files that are not FlatGeobuf, of another version or cut short.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fgb = D.require('io/importers/fgb');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const leaflet = D.require('viz/leaflet');
  const created = [];

  /**
   * FlatBuffers bytes of a table, laid out front to back: each table after its vtable and what it points to after it. A table
   * is a list of fields by id, each null (absent) or one of {u8}, {u16}, {i32}, {u64}, {str}, {f64s}, {u32s}, {bytes}, {table},
   * {tables}. @returns {Uint8Array}
   */
  function flat(root) {
    const out = [];
    const align = () => { while (out.length % 4) out.push(0); };
    const put = (n, v) => { for (let k = 0; k < n; k++) out.push(Number((BigInt(v) >> BigInt(8 * k)) & 255n)); };
    const set32 = (at, v) => { for (let k = 0; k < 4; k++) out[at + k] = (v >>> (8 * k)) & 255; };
    const f64 = (v) => { const b = new Uint8Array(new Float64Array([v]).buffer); out.push(...b); };
    const SIZE = { u8: 1, u16: 2, i32: 4, u64: 8 };
    function object(field) {
      align();
      const at = out.length;
      if ('str' in field) { const b = new TextEncoder().encode(field.str); put(4, b.length); out.push(...b, 0); }
      else if ('f64s' in field) { put(4, field.f64s.length); field.f64s.forEach(f64); }
      else if ('u32s' in field) { put(4, field.u32s.length); field.u32s.forEach((v) => put(4, v)); }
      else if ('bytes' in field) { put(4, field.bytes.length); out.push(...field.bytes); }
      else if ('table' in field) return tableAt(field.table);
      else if ('tables' in field) {
        put(4, field.tables.length);
        const slots = field.tables.map(() => { const s = out.length; put(4, 0); return s; });
        field.tables.forEach((tb, k) => { const pos = tableAt(tb); set32(slots[k], pos - slots[k]); });
      }
      return at;
    }
    function tableAt(fields) {
      align();
      const vt = out.length;
      let size = 4;
      const offsets = fields.map((f) => { if (!f) return 0; const kind = Object.keys(f)[0]; const o = size; size += SIZE[kind] || 4; return o; });
      put(2, 4 + 2 * fields.length); put(2, size); offsets.forEach((o) => put(2, o));
      align();
      const pos = out.length;
      put(4, pos - vt);
      const refs = [];
      fields.forEach((f) => {
        if (!f) return;
        const kind = Object.keys(f)[0];
        if (SIZE[kind]) put(SIZE[kind], kind === 'u64' ? f.u64 : f[kind]); else { refs.push([out.length, f]); put(4, 0); }
      });
      for (const [at, f] of refs) { const target = object(f); set32(at, target - at); }
      return pos;
    }
    put(4, 0);
    set32(0, tableAt(root));
    return new Uint8Array(out);
  }
  const u32 = (v) => new Uint8Array(new Uint32Array([v]).buffer);
  const i32 = (v) => new Uint8Array(new Int32Array([v]).buffer);
  const u16 = (v) => new Uint8Array(new Uint16Array([v]).buffer);
  const f64 = (v) => new Uint8Array(new Float64Array([v]).buffer);
  const str = (s) => { const b = new TextEncoder().encode(s); return [...u32(b.length), ...b]; };
  const cat = (...parts) => { const n = parts.reduce((a, p) => a + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
  /** A file: magic, header, the index's bytes (zeros of the size the format counts) and the features with their lengths. */
  function file(header, features, { version = 3, index = 0 } = {}) {
    const h = flat(header);
    const parts = [new Uint8Array([0x66, 0x67, 0x62, version, 0x66, 0x67, 0x62, 0]), u32(h.length), h, new Uint8Array(index)];
    for (const f of features) { const b = flat(f); parts.push(u32(b.length), b); }
    return cat(...parts);
  }
  const column = (name, type) => [{ str: name }, { u8: type }];
  /** A geometry: [ends, xy, z, m, t, tm, type, parts]. */
  const geom = ({ ends, xy, z, type, parts }) => [ends ? { u32s: ends } : null, xy ? { f64s: xy } : null, z ? { f64s: z } : null, null, null, null, type ? { u8: type } : null, parts ? { tables: parts } : null];
  const X = 674000; const Y = 6580000;
  const sq = (x, y, s) => [X + x, Y + y, X + x + s, Y + y, X + x + s, Y + y + s, X + x, Y + y + s, X + x, Y + y];
  const COLUMNS = [column('namn', 11), column('hojd', 10), column('antal', 5), column('bebodd', 2), column('geometry', 11), column('id', 7)];
  const props = (...pairs) => ({ bytes: Array.from(cat(...pairs.map(([i, b]) => cat(u16(i), new Uint8Array(b))))) });
  const FEATURES = [
    [{ table: geom({ xy: [X + 5, Y + 30], type: 1 }) }, props([0, str('Lyktstolpe')], [5, [...u32(7), ...u32(0)]])],
    [{ table: geom({ ends: [5, 10], xy: sq(0, 0, 10).concat([X + 2, Y + 2, X + 2, Y + 4, X + 4, Y + 4, X + 4, Y + 2, X + 2, Y + 2]), type: 3 }) },
      props([0, str('Gården')], [1, f64(9.5)], [2, i32(-3)], [3, [1]], [4, str('inte en geometri')])],
    [{ table: geom({ type: 6, parts: [geom({ xy: sq(20, 0, 5) }), geom({ xy: sq(30, 0, 5) })] }) }, props([0, str('Förråden')], [3, [0]])],
    [{ table: geom({ xy: [X, Y + 40, X + 50, Y + 40, X + 50, Y + 45], type: 2 }) }, null],
  ];
  const header = (fields) => [{ str: 'kvarter' }, null, { u8: 0 }, null, null, null, null, { tables: COLUMNS }, { u64: FEATURES.length }, { u16: 16 }, { table: [{ str: 'EPSG' }, { i32: 3006 }] }].concat(fields || []);
  const BYTES = file(header(), FEATURES, { index: fgb.treeSize(FEATURES.length, 16) });

  test('fgb: the index is skipped by its size, and each feature is a row with its properties and its geometry in the file\'s system', async (assert) => {
    assert.equal(fgb.treeSize(4, 16), 5 * 40, 'four leaves and a root');
    assert.equal(fgb.treeSize(300, 16), (300 + 19 + 2 + 1) * 40, 'three levels above the leaves');
    const p = await importer.preview(new File([BYTES], 'kvarter.fgb'), {});
    assert.equal(p.importer, 'fgb');
    assert.equal(p.crs, 'EPSG:3006');
    assert.deepEqual(p.columns, ['namn', 'hojd', 'antal', 'bebodd', 'properties.geometry', 'id', 'geometry_type', 'geometry'], 'a column named geometry kept apart');
    assert.equal(p.totalRows, 4);
    const at = (r, c) => p.dataRows[r][p.columns.indexOf(c)];
    assert.deepEqual(p.dataRows[0].slice(0, 7), ['Lyktstolpe', null, null, null, null, 7, 'Point'], 'a long as a number, the rest empty');
    assert.deepEqual(JSON.parse(at(0, 'geometry')), { type: 'Point', coordinates: [X + 5, Y + 30] });
    assert.deepEqual(p.dataRows[1].slice(0, 5), ['Gården', 9.5, -3, true, 'inte en geometri'], 'a string, a double, an int, a bool');
    const poly = JSON.parse(at(1, 'geometry'));
    assert.ok(poly.type === 'Polygon' && poly.coordinates.length === 2 && poly.coordinates[1].length === 5, 'the ends cut the hole: ' + JSON.stringify(poly));
    const multi = JSON.parse(at(2, 'geometry'));
    assert.ok(multi.type === 'MultiPolygon' && multi.coordinates.length === 2 && multi.coordinates[1][0][0][0] === X + 30, 'the parts as polygons');
    assert.equal(at(2, 'bebodd'), false);
    assert.deepEqual(JSON.parse(at(3, 'geometry')), { type: 'LineString', coordinates: [[X, Y + 40], [X + 50, Y + 40], [X + 50, Y + 45]] }, 'a feature without properties');
    const meta = await importer.run(new File([BYTES], 'kvarter.fgb'), {}, null, 'Kvarter');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(geo.crsOfMeta(got), 'EPSG:3006', 'the system is kept with the dataset');
    assert.ok(leaflet.mapDefault(await datasets.columns(meta.id)), 'opens as a map');
    assert.equal((await datasets.query(meta.id)).length, 4);
    return 'ok';
  });

  test('fgb: a file without an index or a count, with the header\'s type and heights, and one without a name', async (assert) => {
    const h = [null, null, { u8: 3 }, { u8: 1 }, null, null, null, { tables: [column('namn', 11)] }, null, { u16: 0 }];
    const f = [[{ table: geom({ xy: [10, 59, 11, 59, 11, 60, 10, 59], z: [1, 2, 3, 1] }) }, props([0, str('Ö')])], [{ table: geom({ xy: [12, 59, 13, 59, 13, 60, 12, 59], z: [4, 4, 4, 4] }) }, null]];
    const got = await fgb.read(file(h, f).buffer);
    assert.equal(got.crs, '', 'no system in the header');
    assert.equal(got.rows.length, 2, 'read to the end of the file');
    assert.deepEqual(JSON.parse(got.rows[0][2]).coordinates[0][1], [11, 59, 2], 'the height as a third coordinate');
    assert.equal(got.rows[1][1], 'Polygon', 'the header\'s type');
    const nameless = await importer.preview(new File([BYTES], 'kvarter'), {});
    assert.ok(nameless.importer === 'fgb' && nameless.recognised === 'FlatGeobuf', 'recognised by its magic bytes: ' + nameless.importer);
    return 'ok';
  });

  test('fgb: files that are not FlatGeobuf, of another version or cut short are refused with a message', async (assert) => {
    const refused = async (bytes) => { try { await importer.preview(new File([bytes], 'fel.fgb'), {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused(new TextEncoder().encode('inte en FlatGeobuf alls')), t('import.err.fgb'));
    assert.equal(await refused(file(header(), FEATURES, { version: 4, index: fgb.treeSize(FEATURES.length, 16) })), t('import.err.fgb.version', { version: 4 }));
    assert.equal(await refused(BYTES.slice(0, BYTES.length - 10)), t('import.err.fgb.feature', { n: 4 }), 'the last feature cut short');
    assert.equal(await refused(file(header(), [], { index: 0 }).slice(0, 14)), t('import.err.fgb'), 'a header cut short');
    return 'ok';
  });

  test('fgb: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
