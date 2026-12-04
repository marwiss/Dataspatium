// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the compressed forms of OpenStreetMap (io/importers/osm, io/bzip2; PLAN 12 c): bzip2 written by Python's bz2 (one
 * block, five blocks with long runs, two streams after one another, and a damaged one), XML in bzip2 as rows like the same XML,
 * and PBF written here by a small protocol buffer writer (a raw and a zlib blob, dense and plain nodes, a way and a multipolygon,
 * a deleted node) as rows like the same XML; a file that needs another compression is refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const osm = D.require('io/importers/osm');
  const bzip2 = D.require('io/bzip2');
  const importer = D.require('io/import');
  const sniff = D.require('io/sniff');
  const datasets = D.require('data/datasets');
  const created = [];
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  /** Python: bz2.compress(SMALL.encode('utf-8'), 9). */
  const SMALL_BZ2 = 'QlpoOTFBWSZTWWS8JGcAAEZf1AAQUAP7Z4EIBgAv753gAgAAIAgAMADYkJSp+p6TSH6o9QD9UDQAZAYaGQ0yaAYhppo0NGDEUymjIyA8hA0ABaSgHF3tDeXBwCOOP3Rrt06gwqrDUdXaEJgmFO3dQAL8zmZjaTcZxdiqxmYFIMkHMS5acTEykkhMsxaySSK5peT6w7sPLCyXEX8eTiCSCli3Rdu9E0N58JmvBpJ7C5BYTPC2ERtWubEFz4AYm7FlQUx3k3klTqIpiPjlEHWCS5fqsm7IEVmtNWyeSsZbBvYahrgLDSU1dJSFGyqrCl0fwyaP4u5IpwoSDJeEjOA=';
  const SMALL = '<?xml version="1.0" encoding="UTF-8"?>\n<osm version="0.6" generator="handskriven">\n <node id="1" lat="59.33" lon="18.05"><tag k="amenity" v="cafe"/><tag k="name" v="Kafé Ången"/></node>\n <node id="2" lat="59.331" lon="18.051"/>\n <node id="3" lat="59.331" lon="18.052"/>\n <way id="10"><nd ref="2"/><nd ref="3"/><tag k="highway" v="footway"/></way>\n</osm>\n';
  /** Python: bz2.compress(BIG, 1), blocks of 100 000 bytes. */
  const BIG_BZ2 = [
    'QlpoMTFBWSZTWbqhW6kARyr////////////////////////////////////////////4YC1QAAADAAAAAAAAAA+AAAAHwBAAAAH1VKqpCABEAEQAIgAiABEA',
    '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',
    'MxfA448PLJ1t7Nvq+skk2q7ypJMnW8ceBxx4ZimZimZimZimZimZimZimZik3x11krZu1zW5d7Xffd1eTL53jjwOOPHkccePI44MzFMzFMzFMzFMzFMzFN87',
    '546263xvrtZkmy6ruVJlN448DjjwOOPA448DjjwFMzFMzFMzFMzFObzeeeLbzxvreLdbmtc8ccat6XamZimZimZimZimZimZimHHHgcceBxx48qlTbvMl1ve',
    'VmbOkl3eYvVMzFMzFMzFMzFMzFMzFMzFMzF8Djjxju9myYkutrN2+r6kkmeO9448DjjwzFMzFMzFMzFMzFMzFMzFMzFLru29m5k65ku93brmskkzO9448Djj',
    'wOOPA44MzFMzFMzFMzFMzFMzFMl103zvW+enPWSSbVd5UkmTreOPA448DjjwOOPA448DjjwOOPA448DjjwOOPG11zkrZu1zW5JNuq6641rV57tqZmKZmKZmK',
    'ZmKZmKZmKZmKZmKZmKdhOg5HoJ0E6ibE5E0J2E2J2EolEolEolEolEolEolEolEolEolEolEzu68a3zMyt72syTZdV3Kkzb5AAAAF5eXV5mXW95WZN8pLqqm',
    'ZvegAAADxUqbV5kut7yszZ0ku7zN5gAAAAzy7vZtzEl1tZu31fVySZvl2AAAAMjb2bMnXMl3u7dc1lyTN3sAAAAeTJ1t7Nvq+skk2q7ypcmbnQAAAA2ueslb',
    'N2ua3JJt1XcqXM2cgAAADb2+6zJtb3tZkmy6ruVMzbAAAAC8vLq8zLre8rMmxLqqmZveAAAADxUqbV5kut7yszZ1OZd3mbzYAAAA8xxx4nHHSHQToJRNCbE7',
    'CdhNidhKJRKJRKJRKJRKJRKJRKJRKJRKJRKJROnOdOvHOt3Na543xd756c9Oda1q9NAAAADJ1t7NmTrmS73duuay5JnO6AAAAPHlk629m31fWSSbVd5UuTG4',
    'AAAANpzkrZu1zW5JNuq7lS5nlsAAAAG3t9d5k2t72syTZdV3KmZ42wAAABeXl91mZdb3lZk2JdVUzJtAAAABUqbV5kut7yszZ1OZd3mVvQAAAAznu9m3MSXW',
    '1m7fV9XJJnWgAAABk629mzJ1zJd7u3XNZckzndAAAAHjyydbezb6vrJJNqu8qXJjcAMzMzMzMzMzMzM7CdQO6dwnQTgTsJoSiUTYnYSiUSiUSiUSiUSiUSiU',
    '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',
  ].join('');
  const BIG = () => { let s = ''; for (let i = 0; i < 3000; i++) s += 'rad ' + i + ' ' + 'x'.repeat(i % 300) + 'abcdefghij'[i % 10].repeat(i % 7) + '\n'; return s; };

  test('bzip2: one block, five blocks with long runs and two streams are unpacked, a damaged file is refused', async (assert) => {
    const dec = new TextDecoder();
    const small = b64(SMALL_BZ2);
    assert.ok(bzip2.isBzip2(small));
    assert.equal(dec.decode(await bzip2.decompress(small)), SMALL);
    const big = b64(BIG_BZ2);
    const text = BIG();
    assert.equal(text.length, 486384);
    assert.ok(dec.decode(await bzip2.decompress(big)) === text, 'five blocks');
    const both = new Uint8Array(small.length + big.length); both.set(small); both.set(big, small.length);
    assert.ok(dec.decode(await bzip2.decompress(both)) === SMALL + text, 'two streams after one another');
    const damaged = big.slice(); damaged[2000] ^= 0x10;
    let err = null;
    try { await bzip2.decompress(damaged); } catch (e) { err = e; }
    assert.ok(err && /bzip2/.test(err.message), 'damaged: ' + (err && err.message));
    err = null;
    try { await bzip2.decompress(big, { maxBytes: 200000 }); } catch (e) { err = e; }
    assert.ok(err && err.tooLarge, 'stops at the most it may give');
    return 'ok';
  });

  test('osm: XML in bzip2 gives the rows of the XML, and bzip2 that is not OpenStreetMap is refused', async (assert) => {
    const plain = await importer.preview(new File([SMALL], 'liten.osm'), {});
    const packed = await importer.preview(new File([b64(SMALL_BZ2)], 'liten.osm.bz2'), {});
    assert.equal(packed.importer, 'osm');
    assert.deepEqual(packed.columns, plain.columns);
    assert.deepEqual(packed.dataRows, plain.dataRows);
    const meta = await importer.run(new File([b64(SMALL_BZ2)], 'liten.osm.bz2'), {}, null, 'OSM bz2');
    created.push(meta.id);
    assert.equal(meta.rowCount, 2);
    const full = await datasets.get(meta.id);
    assert.equal(full.importOptions.crs, 'EPSG:4326');
    assert.equal(full.source.format, 'osmbz2');
    let err = null;
    try { await importer.preview(new File([b64(BIG_BZ2)], 'rader.bz2'), {}); } catch (e) { err = e; }
    assert.equal(err && err.message, t('import.err.osm.bz2.notosm'));
    return 'ok';
  });

  // ---- a small protocol buffer writer for PBF ----
  const enc = new TextEncoder();
  function varint(out, v) { while (v >= 0x80) { out.push((v % 128) | 0x80); v = Math.floor(v / 128); } out.push(v); }
  const zig = (v) => (v < 0 ? -2 * v - 1 : 2 * v);
  function msg(fields) {
    const out = [];
    for (const [field, kind, value] of fields) {
      if (value === undefined || value === null) continue;
      if (kind === 'v') { varint(out, field * 8); varint(out, value); }
      else if (kind === 's') { varint(out, field * 8); varint(out, zig(value)); }
      else {
        const bytes = kind === 'b' ? value : kind === 't' ? enc.encode(value) : (() => { const p = []; for (const x of value) varint(p, kind === 'ps' ? zig(x) : x); return p; })();
        varint(out, field * 8 + 2); varint(out, bytes.length); for (const x of bytes) out.push(x);
      }
    }
    return out;
  }
  const delta = (a) => a.map((v, i) => (i ? v - a[i - 1] : v));
  async function zlib(bytes) {
    const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new CompressionStream('deflate'));
    return Array.from(new Uint8Array(await new Response(stream).arrayBuffer()));
  }
  async function blob(type, data, packed) {
    const body = packed ? msg([[2, 'v', data.length], [3, 'b', await zlib(data)]]) : msg([[1, 'b', data]]);
    const header = msg([[1, 't', type], [3, 'v', body.length]]);
    const len = [header.length >>> 24, (header.length >>> 16) & 255, (header.length >>> 8) & 255, header.length & 255];
    return len.concat(header, body);
  }
  /** The same streets and meadow as XML and as PBF. */
  const NODES = [[1, 18.0, 59.32], [2, 18.001, 59.32], [3, 18.001, 59.321], [4, 18.0, 59.321], [5, 18.002, 59.322, { amenity: 'cafe', name: 'Kafé' }], [6, 18.0031234, 59.3221234], [7, 18.004, 59.323], [8, 18.09, 59.33, { amenity: 'toilets' }]];
  const XML = '<?xml version="1.0"?>\n<osm version="0.6">\n'
    + NODES.filter((n) => n[0] !== 8).map(([id, lon, lat, tags]) => '<node id="' + id + '" lat="' + lat + '" lon="' + lon + '">' + Object.entries(tags || {}).map(([k, v]) => '<tag k="' + k + '" v="' + v + '"/>').join('') + '</node>').join('\n')
    + '\n<node id="9" lat="59.4" lon="18.1"><tag k="shop" v="kiosk"/></node>'
    + '\n<way id="100"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="building" v="yes"/></way>'
    + '\n<way id="101"><nd ref="6"/><nd ref="7"/><tag k="highway" v="residential"/><tag k="name" v="Gatan"/></way>'
    + '\n<relation id="200"><member type="way" ref="100" role="outer"/><tag k="type" v="multipolygon"/><tag k="landuse" v="meadow"/></relation>\n</osm>\n';
  async function pbf(method) {
    const strings = ['', 'amenity', 'cafe', 'name', 'Kafé', 'toilets', 'building', 'yes', 'highway', 'residential', 'Gatan', 'type', 'multipolygon', 'landuse', 'meadow', 'outer', 'shop', 'kiosk'];
    const idx = (s) => strings.indexOf(s);
    const st = msg(strings.map((s) => [1, 't', s]));
    const nano = (deg) => Math.round(deg * 1e7);
    const ids = NODES.map((n) => n[0]); const kv = [];
    for (const n of NODES) { for (const [k, v] of Object.entries(n[3] || {})) kv.push(idx(k), idx(v)); kv.push(0); }
    const dense = msg([[1, 'ps', delta(ids)], [5, 'b', msg([[6, 'p', NODES.map((n) => (n[0] === 8 ? 0 : 1))]])], [8, 'ps', delta(NODES.map((n) => nano(n[2])))], [9, 'ps', delta(NODES.map((n) => nano(n[1])))], [10, 'p', kv]]);
    const plainNode = msg([[1, 's', 9], [2, 'p', [idx('shop')]], [3, 'p', [idx('kiosk')]], [8, 's', nano(59.4)], [9, 's', nano(18.1)]]);
    const ways = [msg([[1, 'v', 100], [2, 'p', [idx('building')]], [3, 'p', [idx('yes')]], [8, 'ps', delta([1, 2, 3, 4, 1])]]),
      msg([[1, 'v', 101], [2, 'p', [idx('highway'), idx('name')]], [3, 'p', [idx('residential'), idx('Gatan')]], [8, 'ps', delta([6, 7])]])];
    const relation = msg([[1, 'v', 200], [2, 'p', [idx('type'), idx('landuse')]], [3, 'p', [idx('multipolygon'), idx('meadow')]], [8, 'p', [idx('outer')]], [9, 'ps', [100]], [10, 'p', [1]]]);
    const block1 = msg([[1, 'b', st], [2, 'b', msg([[2, 'b', dense]])], [2, 'b', msg([[1, 'b', plainNode]])]]);
    const block2 = msg([[1, 'b', st], [2, 'b', msg(ways.map((w) => [3, 'b', w]))], [2, 'b', msg([[4, 'b', relation]])]]);
    const header = msg([[4, 't', 'OsmSchema-V0.6'], [4, 't', 'DenseNodes'], [16, 't', 'handskriven']]);
    const parts = [await blob('OSMHeader', header, false), await blob('OSMData', block1, method === 'zlib'), await blob('OSMData', block2, method === 'zlib')];
    return new Uint8Array(parts.flat());
  }

  test('osm: PBF with dense and plain nodes, raw or packed with zlib, gives the rows of the same XML (PLAN 12 c)', async (assert) => {
    const plain = await importer.preview(new File([XML], 'gator.osm'), {});
    for (const method of ['raw', 'zlib']) {
      const bytes = await pbf(method);
      assert.ok(osm.isPbf(bytes), method);
      const p = await importer.preview(new File([bytes], 'gator.osm.pbf'), {});
      assert.equal(p.importer, 'osm');
      assert.deepEqual(p.columns, plain.columns, method + ' columns');
      const sort = (rows) => rows.slice().sort((a, b) => String(a[0] + a[1]).localeCompare(String(b[0] + b[1])));
      assert.deepEqual(sort(p.dataRows), sort(plain.dataRows), method + ' rows');
    }
    // Recognised by its contents too, whatever it is called.
    const found = await sniff.sniff(new File([await pbf('raw')], 'utdrag.bin'));
    assert.ok(found && found.ext === 'pbf', JSON.stringify(found));
    const meta = await importer.run(new File([await pbf('zlib')], 'gator.osm.pbf'), {}, null, 'OSM PBF');
    created.push(meta.id);
    assert.equal(meta.rowCount, plain.totalRows);
    assert.equal((await datasets.get(meta.id)).source.format, 'osmpbf');
    // A blob packed some other way (here with field 7, Zstandard) is refused with a message that says how to repack it.
    const header = msg([[4, 't', 'OsmSchema-V0.6']]);
    const zstd = msg([[2, 'v', 3], [7, 'b', [1, 2, 3]]]);
    const head = msg([[1, 't', 'OSMData'], [3, 'v', zstd.length]]);
    const bad = new Uint8Array((await blob('OSMHeader', header, false)).concat([0, 0, 0, head.length], head, zstd));
    let err = null;
    try { await importer.preview(new File([bad], 'zstd.osm.pbf'), {}); } catch (e) { err = e; }
    assert.equal(err && err.message, t('import.err.osm.pbf.compression', { method: 'Zstandard' }));
    err = null;
    const historical = new Uint8Array(await blob('OSMHeader', msg([[4, 't', 'OsmSchema-V0.6'], [4, 't', 'Sort.Type_then_ID']]), false));
    try { await importer.preview(new File([historical], 'sorterad.osm.pbf'), {}); } catch (e) { err = e; }
    assert.equal(err && err.message, t('import.err.osm.pbf.feature', { feature: 'Sort.Type_then_ID' }));
    return 'ok';
  });

  test('osm packed: cleanup', async () => {
    for (const id of created) await datasets.remove(id);
    return 'ok';
  });
})();
