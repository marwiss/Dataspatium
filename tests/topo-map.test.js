// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Lantmäteriet's topographic map read from its GeoPackage (F515 c, PLAN 27 a): the SQLite file read a page at a time
 * (io/sqlite-ranges: the schema, the small tables, a tile through the index and the table, overflow chains in runs, pages kept),
 * and the map for a view (api/topo-map: the file from the catalogue, the level that fits, the tiles laid where they fall, one
 * consent question, the key only to the file host, nothing without the key, and a server that would send the whole file not read).
 * Nothing here touches the net: the GeoPackages are written here with sql.js and served by a stubbed fetch under
 * dataspatium-asset://tests/geo/lmt, the catalogue and the token are virtual services, and the consent asker is a stub.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const sqlite = D.require('engines/sqlite');
  const ranges = D.require('io/sqlite-ranges');
  const topo = D.require('api/topo-map');
  const cog = D.require('api/orthophoto-cog');
  const orthophotos = D.require('viz/orthophotos');
  const choice = D.require('ui/viz/basemap-choice');
  const connectors = D.require('api/connectors');
  const secrets = D.require('api/secrets');
  const consent = D.require('platform/consent');
  const BASE = 'dataspatium-asset://tests/geo/lmt';
  const TOKEN = 'topo-token';

  /** A small random generator, the same every run. */
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  /**
   * A GeoPackage of tiles written with sql.js on pages of 1024 bytes, so that the trees have inner pages and large tiles overflow.
   * `tiles` are [zoom, column, row, bytes], inserted in their order; `set` the tile matrix set's box; `size` the tiles' side.
   */
  async function gpkg({ tiles, set, size, levels, srs = 3857, unique = ', UNIQUE (zoom_level, tile_column, tile_row)', index = '' }) {
    const engine = new sqlite.SqliteEngine();
    await engine.start();
    try {
      await engine.open();
      await engine.run('PRAGMA page_size = 1024');
      await engine.run('VACUUM');
      await engine.execMany([
        'CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE, description TEXT DEFAULT \'\', last_change DATETIME, min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER)',
        'CREATE TABLE gpkg_tile_matrix_set (table_name TEXT NOT NULL PRIMARY KEY, srs_id INTEGER NOT NULL, min_x DOUBLE NOT NULL, min_y DOUBLE NOT NULL, max_x DOUBLE NOT NULL, max_y DOUBLE NOT NULL)',
        'CREATE TABLE gpkg_tile_matrix (table_name TEXT NOT NULL, zoom_level INTEGER NOT NULL, matrix_width INTEGER NOT NULL, matrix_height INTEGER NOT NULL, tile_width INTEGER NOT NULL, tile_height INTEGER NOT NULL, pixel_x_size DOUBLE NOT NULL, pixel_y_size DOUBLE NOT NULL, CONSTRAINT pk_ttm PRIMARY KEY (table_name, zoom_level))',
        `CREATE TABLE "karta" (id INTEGER PRIMARY KEY AUTOINCREMENT, zoom_level INTEGER NOT NULL, tile_column INTEGER NOT NULL, tile_row INTEGER NOT NULL, tile_data BLOB NOT NULL${unique})`,
        ...(index ? [index] : []),
        { sql: 'INSERT INTO gpkg_contents (table_name, data_type, identifier, srs_id) VALUES (?, ?, ?, ?)', params: ['karta', 'tiles', 'karta', srs] },
        { sql: 'INSERT INTO gpkg_tile_matrix_set VALUES (?, ?, ?, ?, ?, ?)', params: ['karta', srs, ...set] },
        ...levels.map((z) => ({ sql: 'INSERT INTO gpkg_tile_matrix VALUES (?, ?, ?, ?, ?, ?, ?, ?)', params: ['karta', z, 2 ** z, 2 ** z, size, size, (set[2] - set[0]) / (size * 2 ** z), (set[3] - set[1]) / (size * 2 ** z)] })),
        ...tiles.map(([z, c, r, bytes]) => ({ sql: 'INSERT INTO karta (zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?)', params: [z, c, r, bytes] })),
      ]);
      return new Uint8Array(await engine.export());
    } finally { engine.terminate(); }
  }
  /** A read over bytes in memory, counting the spans asked for. */
  function reader(bytes) {
    const asked = [];
    const read = async (offset, length) => { asked.push([offset, length]); return bytes.slice(offset, Math.min(bytes.length, offset + length)); };
    return { read, asked };
  }
  /** A tile of one colour as PNG: red the column, green the row, blue the level. */
  async function png(size, z, c, r) {
    const canvas = new OffscreenCanvas(size, size);
    const g = /** @type {any} */ (canvas.getContext('2d'));
    g.fillStyle = `rgb(${c * 16}, ${r * 16}, ${z * 50})`;
    g.fillRect(0, 0, size, size);
    return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  }

  test('sqlite-ranges: the records, the shapes of CREATE TABLE and the varints follow the file format', (assert) => {
    assert.deepEqual(ranges.varint(Uint8Array.from([0x81, 0x00]), 0), [128, 2]);
    assert.deepEqual(ranges.varint(Uint8Array.from([0x7f]), 0), [127, 1]);
    // Header 5 bytes (null, an int of 2 bytes, a float, text of 3 bytes); then -2, 1.5 and 'abc'.
    const rec = Uint8Array.from([5, 0, 2, 7, 19, 0xff, 0xfe, 0x3f, 0xf8, 0, 0, 0, 0, 0, 0, 0x61, 0x62, 0x63]);
    assert.deepEqual(Array.from(ranges.record(rec)), [null, -2, 1.5, 'abc']);
    const shape = ranges.tableShape('CREATE TABLE "karta" (id INTEGER PRIMARY KEY AUTOINCREMENT, zoom_level INTEGER NOT NULL, tile_column INTEGER, tile_row INTEGER, tile_data BLOB NOT NULL, UNIQUE (zoom_level, tile_column, tile_row))');
    assert.deepEqual([shape.columns, shape.rowid, shape.keys], [['id', 'zoom_level', 'tile_column', 'tile_row', 'tile_data'], 0, [['zoom_level', 'tile_column', 'tile_row']]]);
    const named = ranges.tableShape('CREATE TABLE gpkg_tile_matrix (table_name TEXT NOT NULL, zoom_level INTEGER NOT NULL, CONSTRAINT pk_ttm PRIMARY KEY (table_name, zoom_level))');
    assert.deepEqual([named.columns, named.rowid, named.keys], [['table_name', 'zoom_level'], -1, [['table_name', 'zoom_level']]]);
    assert.ok(ranges.compare([1, 2, 3], [1, 2, 4]) < 0 && ranges.compare([1, 3], [1, 2, 9]) > 0 && ranges.compare([2, 0, 1, 77], [2, 0, 1]) === 0, 'compared over the shorter key');
    return 'ok';
  });

  test('sqlite-ranges: a tile is found through the index and the table, large tiles through their overflow pages, and pages are read once', async (assert) => {
    const rand = rng(7);
    const tiles = [];
    for (let z = 0; z <= 4; z++) for (let c = 0; c < 2 ** z; c++) for (let r = 0; r < 2 ** z; r++) {
      const bytes = new Uint8Array(20 + Math.floor(rand() * (z === 4 ? 6000 : 400)));
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(rand() * 256);
      tiles.push([z, c, r, bytes]);
    }
    // In a shuffled order, so that the rowids do not follow the index.
    for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
    tiles.splice(tiles.findIndex((x) => x[0] === 4 && x[1] === 15 && x[2] === 15), 1);
    const set = [1000000, 6000000, 1004096, 6004096];
    const file = await gpkg({ tiles, set, size: 256, levels: [0, 1, 2, 3, 4] });
    const { read, asked } = reader(file);
    const db = await ranges.open(read);
    assert.equal(db.pageSize, 1024);
    const k = await db.tiles();
    assert.deepEqual([k.table, k.srsId, k.box, k.matrices.map((m) => m.zoom), k.matrices[4].px], ['karta', 3857, set, [0, 1, 2, 3, 4], 1], 'the table, its set and its levels');
    const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
    for (const [z, c, r, bytes] of tiles.filter((_x, i) => i % 17 === 0)) assert.ok(same(await k.tile(z, c, r), bytes), `tile ${z}/${c}/${r} of ${bytes.length} bytes`);
    assert.equal(await k.tile(4, 15, 15), null, 'a tile not in the file');
    assert.equal(await k.tile(9, 0, 0), null, 'nor a level the file lacks');
    // A large tile again: its path down the trees is kept, so only its overflow run is read, in one span.
    const big = tiles.find((x) => x[0] === 4 && x[3].length > 4000);
    await k.tile(big[0], big[1], big[2]);
    const before = asked.length;
    assert.ok(same(await k.tile(big[0], big[1], big[2]), big[3]), 'the large tile');
    assert.ok(asked.length - before <= 2, `read again with ${asked.length - before} spans`);
    assert.ok(db.stats.bytes < file.length, `${db.stats.bytes} of ${file.length} bytes read`);
    // An index made with CREATE INDEX serves as well as the automatic one.
    const own = await gpkg({ tiles: tiles.slice(0, 40), set, size: 256, levels: [0, 1, 2, 3, 4], unique: '', index: 'CREATE UNIQUE INDEX karta_zcr ON karta (zoom_level, tile_column, tile_row)' });
    const k2 = await (await ranges.open(reader(own).read)).tiles();
    assert.ok(same(await k2.tile(tiles[3][0], tiles[3][1], tiles[3][2]), tiles[3][3]), 'through CREATE UNIQUE INDEX');
    const none = await (await ranges.open(reader(await gpkg({ tiles: tiles.slice(0, 5), set, size: 256, levels: [0], unique: '' })).read)).tiles().catch((e) => e);
    assert.ok(none instanceof Error && /no index/.test(none.message), 'no index on the tiles: no scan of the whole file');
    const notSqlite = await ranges.open(async () => new Uint8Array(200)).catch((e) => e);
    assert.ok(notSqlite instanceof Error && /not a SQLite file/.test(notSqlite.message));
    return 'ok';
  }, 60000);

  // ---- the map for a view ---------------------------------------------------------------------------------------
  /** Stockholm in Web Mercator, and a set of 4096 m with tiles of 32 px over it. */
  const MERC = cog.merc(18.0686, 59.3293);
  const SET = [MERC[0] - 2048, MERC[1] - 2048, MERC[0] + 2048, MERC[1] + 2048];
  const SIZE = 32;
  let files = null;
  async function filesOnce() {
    if (files) return files;
    const tiles = [];
    for (let z = 0; z <= 4; z++) for (let c = 0; c < 2 ** z; c++) for (let r = 0; r < 2 ** z; r++) tiles.push([z, c, r, await png(SIZE, z, c, r)]);
    files = { 'topo-3857.gpkg': await gpkg({ tiles, set: SET, size: SIZE, levels: [0, 1, 2, 3, 4] }) };
    return files;
  }
  const item = (id, name, code) => ({ type: 'Feature', id, collection: 'topowebb', geometry: null, properties: { datetime: '2026-11-27T08:56:16Z', 'proj:code': code },
    assets: { data: { href: `${BASE}-files/${name}`, type: 'application/geopackage+sqlite3', 'proj:code': code } } });
  const ANSWER = { type: 'FeatureCollection', features: [item('topowebb-3857', 'topo-3857.gpkg', 'EPSG:3857'), item('topowebb_nedtonad-3857', 'grey-3857.gpkg', 'EPSG:3857')] };

  /**
   * Run with the preset lantmateriet-stac pointed at the virtual Lantmäteriet, its key in the session (unless `key` is false), the
   * consent for API fetches not yet given and a recording asker. The file host answers ranges with 206, or with the whole file
   * (`whole`), recorded with their Authorization.
   */
  async function withLantmateriet(opts, fn) {
    const data = await filesOnce();
    const preset = await connectors.get('lantmateriet-stac');
    const copy = JSON.parse(JSON.stringify(preset));
    Object.assign(copy, { baseUrl: BASE });
    copy.auth.tokenUrl = BASE + '/token';
    copy.files.hosts = ['tests'];
    await connectors.save(copy);
    if (opts.key !== false) secrets.set('lantmateriet-stac', { clientId: 'nyckel-topo', clientSecret: 'hemlighet-topo' });
    const listed = []; const reads = []; const all = []; const names = [];
    const serve = (name, fn2) => { names.push(name); D.net.virtual(name, fn2); };
    serve('tests/geo/lmt/token', () => Promise.resolve({ kind: 'text', data: JSON.stringify({ access_token: TOKEN, expires_in: 3600 }) }));
    serve('tests/geo/lmt/stac-karta/v1/collections/topowebb/items', (url) => { listed.push(String(url)); return Promise.resolve({ kind: 'text', data: JSON.stringify(ANSWER) }); });
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url = String(input); const h = (init && init.headers) || {};
      all.push({ url, auth: String(h.Authorization || '') });
      if (/lmt-files/.test(url)) {
        const range = String(h.Range || '');
        reads.push({ url, auth: String(h.Authorization || ''), range });
        const bytes = data[url.split('/').pop()];
        if (!bytes) return Promise.resolve(new Response('no', { status: 404 }));
        if (opts.whole) return Promise.resolve(new Response(bytes.slice(0), { status: 200 }));
        const m = /^bytes=(\d+)-(\d+)$/.exec(range);
        const from = Number(m[1]); const to = Math.min(Number(m[2]), bytes.length - 1);
        return Promise.resolve(new Response(bytes.slice(from, to + 1), { status: 206, headers: { 'Content-Range': `bytes ${from}-${to}/${bytes.length}` } }));
      }
      return realFetch(input, init);
    };
    const key = 'dataspatium.consent';
    const before = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('api');
    await consent.set('api', null);
    const asked = [];
    consent.setAsker(async (purpose, info) => { asked.push(Object.assign({ purpose }, info)); return { allow: true, remember: true }; });
    topo.forget();
    try { return await fn({ asked, listed, reads, all }); } finally {
      topo.forget();
      consent.setAsker(null);
      await consent.set('api', prior === 'granted' || prior === 'denied' ? prior : null);
      if (before !== null) localStorage.setItem(key, before);
      globalThis.fetch = realFetch;
      for (const n of names) D.net.unvirtual(n);
      await connectors.remove('lantmateriet-stac').catch(() => {});
      await secrets.forget('lantmateriet-stac');
      D.require('api/auth').clearToken('lantmateriet-stac');
    }
  }
  /** The colour of a pixel of an image Blob. */
  async function pixelAt(blob, x, y) {
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(image.width, image.height);
    const g = /** @type {any} */ (canvas.getContext('2d'));
    g.drawImage(image, 0, 0);
    return Array.from(g.getImageData(x, y, 1, 1).data);
  }
  /** A box in degrees [west, south, east, north] from Web Mercator corners. */
  const box = (x0, y0, x1, y1) => { const a = cog.unmerc(x0, y0); const b = cog.unmerc(x1, y1); return [a[0], a[1], b[0], b[1]]; };

  test('topo-map: the presets, the file of a grid in the catalogue, the level that fits and the tiles over a box', async (assert) => {
    const preset = await orthophotos.get('topo-se');
    const grey = await orthophotos.get('topo-se-grey');
    assert.ok(preset && grey && orthophotos.isView(preset) && orthophotos.isPreset('topo-se') && preset.gpkg.connector === 'lantmateriet-stac', 'read per view with the orthophoto\'s key');
    assert.deepEqual(orthophotos.grids(preset).sort(), [3006, 3857]);
    assert.deepEqual(topo.fileOf(ANSWER, preset, 3857), { id: 'topowebb-3857', href: `${BASE}-files/topo-3857.gpkg`, updated: '2026-11-27T08:56:16Z', year: 2026 });
    assert.equal(topo.fileOf(ANSWER, grey, 3857).id, 'topowebb_nedtonad-3857', 'the toned-down look');
    assert.equal(topo.fileOf(ANSWER, preset, 3006), null, 'no file in SWEREF 99 TM in this catalogue');
    const matrices = [0, 1, 2, 3].map((z) => ({ zoom: z, width: 2 ** z, height: 2 ** z, tileWidth: 256, tileHeight: 256, px: 8 / 2 ** z, py: 8 / 2 ** z }));
    assert.deepEqual([0.5, 1, 1.5, 3, 20].map((r) => topo.chooseMatrix(matrices, r, () => 1).zoom), [3, 3, 2, 1, 0], 'the coarsest whose pixels are at most √2 times the size');
    assert.equal(topo.chooseMatrix(matrices, 1, (m) => 4 ** m.zoom).zoom, 3, 'within the most tiles');
    assert.equal(topo.chooseMatrix(matrices, 1, (m) => (m.zoom === 3 ? topo.MAX_TILES + 1 : 1)).zoom, 2, 'coarser past the most tiles');
    const over = topo.tilesOver([0, 0, 1024, 1024], { width: 4, height: 4, tileWidth: 256, tileHeight: 256, px: 1, py: 1 }, [300, 700, 600, 900]);
    assert.deepEqual(over.map((x) => [x.column, x.row]), [[1, 0], [2, 0], [1, 1], [2, 1]], 'rows counted from the top');
    assert.deepEqual(over[0].box, [256, 768, 512, 1024]);
    const labels = choice.viewLabels('topo-se');
    assert.ok(labels.label === t('topo.se.load') && choice.viewLabels('ortho-se').label === t('ortho.se.load'), 'each map its own button');
    const options = await choice.options({ grid: 3006, box: { minX: 18, minY: 59.3, maxX: 18.1, maxY: 59.4 } });
    assert.ok(options.some((o) => o.value === 'topo-se') && options.some((o) => o.value === 'topo-se-grey') && !options.some((o) => o.value === 'ortho-dk'), JSON.stringify(options));
    return 'ok';
  });

  test('topo-map: the map for a view is laid from the tiles of the level that fits, after one consent question, with the key only to the file host and pages read once', async (assert) => {
    const preset = await orthophotos.get('topo-se');
    await withLantmateriet({}, async ({ asked, listed, reads, all }) => {
      // The north-west quarter of the set, 2048 m on 128 pixels: 16 m a pixel, level 4 at 8 m is finer than needed, level 3 at 16 m fits.
      const b = box(SET[0], MERC[1], MERC[0], SET[3]);
      const r = await topo.load(b, { preset, width: 128, height: 128 });
      assert.ok(r.blob instanceof Blob && r.type === 'image/png' && r.grid === 3857, 'a PNG in Web Mercator');
      assert.deepEqual([r.items[0].id, r.items[0].level, r.tiles.read, r.tiles.missing], ['topowebb-3857', 3, 16, 0], JSON.stringify(r.items) + JSON.stringify(r.tiles));
      assert.ok(Math.abs(r.width - 128) <= 1 && Math.abs(r.height - 128) <= 1, `${r.width} × ${r.height}`);
      // Each tile where it falls: a tile of level 3 is 512 m, 32 pixels here; column 0, row 1 covers the pixels 0–31 across and 32–63 down.
      assert.deepEqual((await pixelAt(r.blob, 20, 40)).slice(0, 3), [0, 16, 150], 'the tile of column 0, row 1');
      assert.deepEqual((await pixelAt(r.blob, 120, 5)).slice(0, 3), [3 * 16, 0, 150], 'the tile of column 3, row 0');
      assert.ok(r.attribution === 'Topografisk webbkarta © Lantmäteriet (2026)' && r.years[0] === 2026, r.attribution);
      assert.equal(asked.length, 1, 'one consent question');
      assert.ok(asked[0].purpose === 'api' && /CC BY 4\.0/.test(asked[0].label) && !/hemlighet|nyckel-topo/.test(JSON.stringify(asked)), asked[0].label);
      assert.equal(listed.length, 1, 'the catalogue read once');
      assert.ok(reads.length && reads.every((x) => x.auth === 'Bearer ' + TOKEN && /^bytes=\d+-\d+$/.test(x.range)), 'only ranges, each with the key\'s token');
      assert.ok(all.filter((x) => !/lmt-files/.test(x.url)).every((x) => !/Bearer/.test(x.auth)), 'the token goes nowhere else');
      // The same view again reads the catalogue and the file's upper pages from what is kept.
      const n = reads.length;
      cog.release(r);
      const again = await topo.load(b, { preset, width: 128, height: 128 });
      assert.ok(reads.length - n < n, `${reads.length - n} ranges the second time, ${n} the first`);
      assert.equal(listed.length, 1, 'the catalogue kept');
      cog.release(again);
      const none = await topo.load(b, { preset, grid: 3006 }).catch((e) => e);
      assert.ok(none.code === 'none' && none.message === t('topo.se.err.none'), 'no file in that grid');
    });
    return 'ok';
  }, 60000);

  test('topo-map: nothing is contacted without the key or outside Sweden, and a server that sends the whole file is not read', async (assert) => {
    const preset = await orthophotos.get('topo-se');
    const b = box(SET[0], MERC[1], MERC[0], SET[3]);
    await withLantmateriet({ key: false }, async ({ asked, listed, reads }) => {
      const r = await topo.load(b, { preset });
      assert.ok(r.needsKey && !asked.length && !listed.length && !reads.length, 'no key: nothing asked or fetched');
      const outside = await topo.load([-21.95, 64.13, -21.9, 64.15], { preset }).catch((e) => e);
      assert.ok(outside.code === 'outside' && outside.message === t('topo.se.err.outside'), 'Reykjavík');
    });
    await withLantmateriet({ whole: true }, async ({ reads }) => {
      const err = await topo.load(b, { preset, width: 64 }).catch((e) => e);
      assert.ok(err && err.code === 'ranges' && err.message === t('topo.se.err.ranges', { host: 'tests' }), String(err && err.message));
      assert.equal(reads.length, 1, 'stopped at the first answer');
    });
    return 'ok';
  }, 60000);
})();
