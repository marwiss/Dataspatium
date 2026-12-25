// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for MapInfo's binary table (io/mitab through io/importers/mif, PLAN 12 c). The test writes a table by hand, byte by byte
 * as the format lays it out: a .map in SWEREF 99 TM with a header, an object block and chains of coordinate blocks, a .dat with
 * integers, text in WindowsLatin1, floats, dates, small integers, logicals and decimals and a deleted record, and an .id. Its
 * objects are of every common type, compressed and not: a symbol, a line, a polyline, a polyline of two sections, a region with a
 * hole whose outer ring runs over two coordinate blocks, a row without an object, a text, a multipoint and a rectangle. The table
 * gives the same rows as the same layer written as MIF/MID. A table without its parts, a raster table and a damaged .map are
 * refused with a message, a .tab that is a tab-separated text is still a table of values, and the four files chosen together are
 * one layer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const mif = D.require('io/importers/mif');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const created = [];
  /** A text as WindowsLatin1 bytes (every character below 256). */
  const latin1 = (s) => new Uint8Array(Array.from(s, (c) => c.charCodeAt(0)));
  const BLOCK = 512;
  /** Coordinates in the file: hundredths of a metre. */
  const X = (v) => Math.round(v * 100);

  /** Little-endian bytes, built up. */
  function bytes() {
    const a = [];
    const o = {
      u8: (v) => { a.push(v & 255); return o; },
      i16: (v) => { a.push(v & 255, (v >> 8) & 255); return o; },
      i32: (v) => { a.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255); return o; },
      raw: (list) => { for (const v of list) a.push(v); return o; },
      get: () => a,
    };
    return o;
  }

  /**
   * A MapInfo table written by hand: the .map (a header, one object block, a chain of coordinate blocks per object that has
   * vertices or a text), the .dat and the .id. Each object maker gets the helpers and gives its type and the bytes after its id.
   */
  function writeTable(name, tabText, fields, records, makers) {
    const blocks = [];
    const head = new Uint8Array(BLOCK); const hv = new DataView(head.buffer);
    hv.setInt32(0x100, 42424242, true); hv.setInt16(0x104, 500, true); hv.setInt16(0x106, BLOCK, true);
    // Quadrant 1, datum 33 (SWEREF 99), Transverse Mercator in metres; scale 100, no displacement; 15° E, 0.9996, 500 000 m.
    head[0x161] = 1; hv.setInt16(0x16a, 33, true); head[0x16d] = 8; head[0x16f] = 7;
    [100, 100, 0, 0, 15, 0, 0.9996, 500000, 0, 0].forEach((v, i) => hv.setFloat64(0x170 + i * 8, v, true));
    blocks.push(head);
    const newBlock = (type) => { const b = new Uint8Array(BLOCK); b[0] = type; blocks.push(b); return (blocks.length - 1) * BLOCK; };
    const objAt = newBlock(2); const ob = blocks[1]; const odv = new DataView(ob.buffer);
    const centre = [X(674000), X(6580000)];
    odv.setInt32(4, centre[0], true); odv.setInt32(8, centre[1], true);
    /** A chain of coordinate blocks holding these bytes; the address of its first byte. */
    const chain = (data) => {
      let prev = null; let first = 0;
      for (let k = 0; k < data.length; k += BLOCK - 8) {
        const at = newBlock(3); const b = blocks[at / BLOCK];
        const part = data.slice(k, k + BLOCK - 8);
        b.set(part, 8); new DataView(b.buffer).setInt16(2, part.length, true);
        if (prev) new DataView(prev.buffer).setInt32(4, at, true); else first = at + 8;
        prev = b;
      }
      return first;
    };
    const ids = new DataView(new ArrayBuffer(records.length * 4));
    let used = 20;
    makers.forEach((make, i) => {
      if (!make) return;
      const { type, body } = make({ bytes, chain, centre });
      const all = bytes().u8(type).i32(i + 1).raw(body).get();
      ob.set(all, used); ids.setInt32(i * 4, objAt + used, true); used += all.length;
    });
    odv.setInt16(2, used - 20, true);
    const map = new Uint8Array(blocks.length * BLOCK);
    blocks.forEach((b, i) => map.set(b, i * BLOCK));
    // The .dat: a dBase-like header, then a flag and the fields of each record.
    const size = { integer: 4, smallint: 2, float: 8, date: 4, logical: 1 };
    const lens = fields.map((f) => f.width || size[f.type]);
    const recLen = 1 + lens.reduce((s, n) => s + n, 0); const headLen = 32 * (fields.length + 1) + 1;
    const dat = new Uint8Array(headLen + records.length * recLen + 1); const dv = new DataView(dat.buffer);
    dat[0] = 3; dv.setUint32(4, records.length, true); dv.setUint16(8, headLen, true); dv.setUint16(10, recLen, true);
    fields.forEach((f, k) => {
      const at = 32 + 32 * k;
      dat.set(latin1(f.name.slice(0, 10)), at);
      dat[at + 11] = (f.type === 'decimal' ? 'N' : f.type === 'logical' ? 'L' : 'C').charCodeAt(0);
      dat[at + 16] = lens[k]; dat[at + 17] = f.decimals || 0;
    });
    dat[headLen - 1] = 0x0d;
    records.forEach((rec, r) => {
      let at = headLen + r * recLen;
      dat[at++] = rec.deleted ? 0x2a : 0x20;
      fields.forEach((f, k) => {
        const v = rec.values[k];
        if (f.type === 'integer') dv.setInt32(at, v, true);
        else if (f.type === 'smallint') dv.setInt16(at, v, true);
        else if (f.type === 'float') dv.setFloat64(at, v, true);
        else if (f.type === 'date') { if (v) { const [y, m, d] = v.split('-').map(Number); dv.setInt16(at, y, true); dat[at + 2] = m; dat[at + 3] = d; } }
        else if (f.type === 'logical') dat[at] = (v ? 'T' : 'F').charCodeAt(0);
        else if (f.type === 'decimal') dat.set(latin1(String(v === null ? '' : v.toFixed(f.decimals)).padStart(lens[k])), at);
        else dat.set(latin1(String(v === null ? '' : v).padEnd(lens[k])), at);
        at += lens[k];
      });
    });
    dat[dat.length - 1] = 0x1a;
    return [new File([latin1(tabText)], name + '.tab'), new File([map], name + '.map'), new File([dat], name + '.dat'), new File([new Uint8Array(ids.buffer)], name + '.id')];
  }

  // The layer, once as a table and once as MIF/MID.
  const r2 = (v) => Math.round(v * 100) / 100;
  const circle = Array.from({ length: 80 }, (_x, i) => [r2(674050 + 50 * Math.cos((i * Math.PI) / 40)), r2(6580050 + 50 * Math.sin((i * Math.PI) / 40))]);
  const outer = circle.concat([circle[0]]);
  const hole = [[674040, 6580040], [674060, 6580040], [674060, 6580060], [674040, 6580060], [674040, 6580040]];
  const pline = [[674000, 6580000], [674050, 6580050], [674100, 6580000]];
  const twoParts = [[[674000, 6580000], [674010, 6580010]], [[674020, 6580020], [674030, 6580030], [674040, 6580020]]];
  const FIELDS = [{ name: 'ID', type: 'integer' }, { name: 'Namn', type: 'char', width: 30 }, { name: 'Yta', type: 'float' }, { name: 'Datum', type: 'date' },
    { name: 'Antal', type: 'smallint' }, { name: 'Klar', type: 'logical' }, { name: 'Belopp', type: 'decimal', width: 10, decimals: 2 }];
  const TAB = `!table
!version 300
!charset WindowsLatin1

Definition Table
  Type NATIVE Charset "WindowsLatin1"
  Fields 7
    ID Integer ;
    Namn Char (30) ;
    Yta Float ;
    Datum Date ;
    Antal SmallInt ;
    Klar Logical ;
    Belopp Decimal (10, 2) Index 1 ;
`;
  const VALUES = [
    [1, 'Brunn', 0, '2026-11-30', 3, true, 1234.5],
    [2, 'Väg "A"', 12.25, '2026-01-01', -2, false, 0],
    [3, 'Stig', 1.5, null, 0, true, null],
    [4, 'Två delar', 2, null, 1, false, 7],
    [5, 'Gård', 3600, '2025-06-15', 2, true, 99999.99],
    [6, null, 0, null, 0, false, null],
    [7, 'Borttagen', 0, null, 0, false, null],
    [8, 'Text', 0, null, 0, false, null],
    [9, 'Punkter', 0, null, 0, false, null],
    [10, 'Ruta', 100, null, 0, true, 1],
  ];
  /** The section headers and vertices of a multipart object, as the coordinate blocks hold them. */
  const parts = (sections, compressed, version, org, holes = []) => {
    const b = bytes(); const size = (version >= 450 ? 28 : 24) * sections.length;
    const c = (x, y) => (compressed ? b.i16(X(x) - org[0]).i16(X(y) - org[1]) : b.i32(X(x)).i32(X(y)));
    let start = 0;
    sections.forEach((s, k) => {
      if (version >= 450) b.i32(s.length); else b.i16(s.length);
      b.i16(holes[k] || 0);
      const xs = s.map((p) => p[0]); const ys = s.map((p) => p[1]);
      c(Math.min(...xs), Math.min(...ys)); c(Math.max(...xs), Math.max(...ys));
      b.i32(size + start * 8);
      start += s.length;
    });
    for (const s of sections) for (const p of s) c(p[0], p[1]);
    return b.get();
  };
  const MAKERS = [
    // A symbol, compressed: from the block's centre.
    ({ bytes: b, centre }) => ({ type: 0x01, body: b().i16(X(674000) - centre[0]).i16(X(6580000) - centre[1]).u8(35).get() }),
    // A line.
    ({ bytes: b }) => ({ type: 0x05, body: b().i32(X(674000)).i32(X(6580000)).i32(X(674100)).i32(X(6580100)).u8(1).get() }),
    // A polyline, compressed: from its own origin.
    ({ bytes: b, chain }) => {
      const org = [X(674050), X(6580050)];
      const data = b(); for (const p of pline) data.i16(X(p[0]) - org[0]).i16(X(p[1]) - org[1]);
      const ptr = chain(data.get());
      return { type: 0x07, body: b().i32(ptr).i32(data.get().length).i16(0).i16(0).i32(org[0]).i32(org[1]).i16(-5000).i16(-5000).i16(5000).i16(0).u8(1).get() };
    },
    // A polyline of two sections, compressed, with version 300 section headers.
    ({ bytes: b, chain }) => {
      const org = [X(674020), X(6580020)];
      const data = parts(twoParts, true, 300, org);
      return { type: 0x25, body: b().i32(chain(data)).i32(data.length).i16(2).i16(0).i16(0).i32(org[0]).i32(org[1]).i16(-2000).i16(-2000).i16(2000).i16(1000).u8(1).get() };
    },
    // A region with a hole, not compressed, with version 450 section headers; its outer ring runs over two blocks.
    ({ bytes: b, chain }) => {
      const data = parts([outer, hole], false, 450, [0, 0], [1, 0]);
      return { type: 0x2f, body: b().i32(chain(data)).i32(data.length).i16(2).i32(X(674050)).i32(X(6580050)).i32(X(674000)).i32(X(6580000)).i32(X(674100)).i32(X(6580100)).u8(1).u8(2).get() };
    },
    null,
    null,
    // A text: the string in a coordinate block, the box after the font.
    ({ bytes: b, chain }) => {
      const text = latin1('Kvarteret Åsen');
      return { type: 0x11, body: b().i32(chain(Array.from(text))).i16(text.length).i16(0).i16(0).i16(0).raw([0, 0, 0, 255, 255, 255])
        .i32(X(674000)).i32(X(6580000)).i32(X(2)).u8(1).i32(X(674000)).i32(X(6580000)).i32(X(674100)).i32(X(6580020)).u8(1).get() };
    },
    // A multipoint, compressed.
    ({ bytes: b, chain }) => {
      const org = [X(674005), X(6580005)];
      const data = b().i16(X(674000) - org[0]).i16(X(6580000) - org[1]).i16(X(674010) - org[0]).i16(X(6580010) - org[1]).get();
      return { type: 0x34, body: b().i32(chain(data)).i32(2).i32(0).i32(0).i32(0).raw([0, 0, 0]).u8(35).u8(0).i16(0).i16(0).i32(org[0]).i32(org[1]).i16(-500).i16(-500).i16(500).i16(500).get() };
    },
    // A rectangle, compressed.
    ({ bytes: b, centre }) => ({ type: 0x13, body: b().i16(X(674000) - centre[0]).i16(X(6580000) - centre[1]).i16(X(674010) - centre[0]).i16(X(6580010) - centre[1]).u8(1).u8(2).get() }),
  ];
  const table = (name = 'kvarter', tab = TAB, makers = MAKERS) => writeTable(name, tab, FIELDS, VALUES.map((values, i) => ({ values, deleted: i === 6 })), makers);
  const line = (list) => list.map((p) => p.join(' ')).join('\n');
  const MIF = `Version 300
Charset "WindowsLatin1"
Delimiter ","
CoordSys Earth Projection 8, 33, "m", 15, 0, 0.9996, 500000, 0
Columns 7
  ID Integer
  Namn Char(30)
  Yta Float
  Datum Date
  Antal SmallInt
  Klar Logical
  Belopp Decimal(10,2)
Data
Point 674000 6580000
Line 674000 6580000 674100 6580100
Pline 3
${line(pline)}
Pline Multiple 2
  2
${line(twoParts[0])}
  3
${line(twoParts[1])}
Region 2
  ${outer.length}
${line(outer)}
  ${hole.length}
${line(hole)}
none
Text "Kvarteret Åsen"
    674000 6580000 674100 6580020
MultiPoint 2
674000 6580000
674010 6580010
Rect 674000 6580000 674010 6580010
`;
  const MID = VALUES.filter((_v, i) => i !== 6).map((v) => [v[0], v[1] === null ? '' : '"' + v[1].replace(/"/g, '""') + '"', v[2], v[3] ? v[3].replace(/-/g, '') : '', v[4], v[5] ? 'T' : 'F', v[6] === null ? '' : v[6]].join(',')).join('\n') + '\n';

  test('mitab: a MapInfo table is a map layer with the same rows as the layer written as MIF/MID', async (assert) => {
    const files = mif.bundle(table());
    assert.equal(files.length, 1, 'the .map, .dat and .id go with their .tab');
    const p = await importer.preview(files[0], {});
    assert.equal(p.importer, 'mif');
    assert.equal(p.crs, 'EPSG:3006', 'the system from the .map header');
    assert.deepEqual(p.columns, ['ID', 'Namn', 'Yta', 'Datum', 'Antal', 'Klar', 'Belopp', 'mif_text', 'geometry_type', 'geometry']);
    assert.deepEqual(p.declaredTypes.slice(0, 7), ['integer', 'text', 'number', 'date', 'integer', 'boolean', 'number']);
    assert.equal(p.totalRows, 9, 'the deleted record is passed over');
    const m = await importer.preview(mif.bundle([new File([latin1(MIF)], 'kvarter.mif'), new File([latin1(MID)], 'kvarter.mid')])[0], {});
    assert.equal(m.totalRows, 9);
    p.dataRows.forEach((row, i) => assert.deepEqual(row, m.dataRows[i], 'row ' + (i + 1) + ' as in the MIF'));
    const col = (r, name) => p.dataRows[r][p.columns.indexOf(name)];
    assert.deepEqual(p.dataRows[1].slice(0, 7), [2, 'Väg "A"', 12.25, '2026-01-01', -2, 0, 0], 'WindowsLatin1, a negative small integer and false');
    assert.deepEqual([col(0, 'Datum'), col(0, 'Klar'), col(0, 'Belopp')], ['2026-11-30', 1, 1234.5]);
    const region = JSON.parse(col(4, 'geometry'));
    assert.ok(region.type === 'Polygon' && region.coordinates.length === 2 && region.coordinates[0].length === 81, 'the region with its hole, over two blocks');
    assert.deepEqual(JSON.parse(col(3, 'geometry')).coordinates[1], twoParts[1], 'the second section of the compressed polyline');
    assert.deepEqual([col(5, 'geometry'), col(5, 'Namn')], [null, null], 'a row without an object');
    assert.deepEqual([col(6, 'mif_text'), JSON.parse(col(6, 'geometry')).coordinates], ['Kvarteret Åsen', [674050, 6580010]], 'the text in the middle of its box');
    assert.deepEqual(JSON.parse(col(7, 'geometry')).coordinates, [[674000, 6580000], [674010, 6580010]], 'the compressed multipoint');
    const meta = await importer.run(files[0], { format: 'mif' }, null, 'TAB-lager');
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(geo.crsOfMeta(got), 'EPSG:3006');
    assert.equal(got.source && got.source.format, 'mapinfotab');
    return 'ok';
  });

  test('mitab: a table without its parts, a raster table and a damaged .map are refused with a message; a tab-separated .tab is a table', async (assert) => {
    const refused = async (files) => { try { await importer.preview(mif.bundle(files)[0], {}); return ''; } catch (err) { return err.message; } };
    const [tab, map, dat] = table('ensam');
    assert.equal(await refused([tab, map, dat]), t('import.err.mapinfo.tab.parts', { names: 'ensam.id' }));
    // A new choice of the .tab alone (a File the earlier choice did not bundle).
    assert.equal(await refused([table('ensam')[0]]), t('import.err.mapinfo.tab.parts', { names: 'ensam.map, ensam.dat, ensam.id' }));
    const raster = '!table\n!version 300\n!charset WindowsLatin1\n\nDefinition Table\n  File "ortofoto.tif"\n  Type "RASTER"\n';
    assert.equal(await refused([new File([raster], 'ortofoto.tab')]), t('import.err.mapinfo.tab.type', { type: 'RASTER' }));
    const files = table('trasig');
    const broken = new Uint8Array(await files[1].arrayBuffer()); broken[0x100] = 0;
    assert.equal(await refused([files[0], new File([broken], 'trasig.map'), files[2], files[3]]), t('import.err.mapinfo.tab.map'));
    const p = await importer.preview(new File(['namn\tvärde\nA\t1\nB\t2\n'], 'tabb.tab'), {});
    assert.ok(p.importer === 'csv' && p.columns.length === 2, 'a .tab of text: ' + p.importer);
    const before = mif.limits.maxBytes;
    try {
      mif.limits.maxBytes = 1024;
      const all = table('stor');
      const size = all.reduce((s, f) => s + f.size, 0);
      assert.equal(await refused(all), t('import.err.mapinfo.tab.large', { size: Math.ceil(size / 1024) + ' kB', max: '1 kB' }));
    } finally { mif.limits.maxBytes = before; }
    return 'ok';
  });

  test('mitab: the four files chosen together are sorted as one layer', async (assert) => {
    const pipeline = D.require('io/import-pipeline');
    const sorted = await pipeline.sortFiles(table('par').concat([new File(['a;b\n1;2\n'], 'annat.csv')]));
    assert.deepEqual(sorted.groups.map((g) => g.importer).sort(), ['csv', 'mif']);
    assert.equal(sorted.skipped.length, 0, 'the .map, .dat and .id are no files of their own');
    return 'ok';
  });

  test('mitab: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
