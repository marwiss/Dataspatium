// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lantmäteriet's topographic map for a view (F515 c, PLAN 27 a): *Topografisk webbkarta Nedladdning, raster* (CC BY 4.0) is in
 * the collection topowebb of Lantmäteriet's map STAC as one GeoPackage per grid (SWEREF 99 TM and Web Mercator) and per look (in
 * colour and toned down), each of 140–175 GB, on the file host of the orthophotos and with the same key (the preset
 * lantmateriet-stac, Geotorget). The catalogue is read without the key; the file is read through io/sqlite-ranges, which asks
 * only for the pages that the tiles of the view need, with the key's token or the Geotorget login sent only to the file host
 * (api/file-host readRange). The tiles of the zoom level that fits the output are laid in one image on the page: they are
 * already in the map's grid, so nothing is warped. A server that would send the whole file instead of a range is not read.
 * The result has the form of api/orthophoto-cog's, so that ui/viz/basemap-choice lays it the same way.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/topo-map', ['data/geo', 'api/connectors', 'api/auth', 'api/http', 'api/orthophoto-cog', 'api/file-host', 'io/sqlite-ranges', 'platform/consent'], (geo, connectors, auth, http, cog, fileHost, sqliteRanges, consent) => {
    const CONNECTOR = 'lantmateriet-stac';
    /** The longest side of an image, in pixels. */
    const MAX_SIDE = 2048;
    /** The most tiles read for one image: past it, a coarser level. */
    const MAX_TILES = 256;
    /** Tiles read at a time. */
    const PARALLEL = 6;

    const hostOf = (url) => { try { return new URL(url).host; } catch (_e) { return ''; } };
    function fail(code, message, extra) { const err = /** @type {any} */ (new Error(message)); err.code = code; return Object.assign(err, extra || {}); }

    /**
     * The address of the catalogue's items on the connector's base (so that a copy of the preset pointed elsewhere is followed).
     * @param {any} connector @param {any} preset
     */
    function itemsUrl(connector, preset) {
      const path = new URL(preset.gpkg.items).pathname;
      return String(connector.baseUrl || '').replace(/\/+$/, '') + path;
    }
    /**
     * The file of a preset in a grid among the catalogue's items: the item named `item` with {grid} filled in, a GeoPackage in
     * that grid. @param {any} answer @param {any} preset @param {number} grid
     * @returns {{id: string, href: string, updated: string, year: number|null}|null}
     */
    function fileOf(answer, preset, grid) {
      const id = String(preset.gpkg.item).replace('{grid}', String(grid));
      const f = ((answer && answer.features) || []).find((x) => x && x.id === id);
      const a = f && f.assets && f.assets.data;
      const p = (f && f.properties) || {};
      if (!a || typeof a.href !== 'string' || !/^(https:|dataspatium-asset:)/.test(a.href) || String(a['proj:code'] || p['proj:code']) !== 'EPSG:' + grid) return null;
      const when = String(p.datetime || p.updated || '');
      return { id, href: a.href, updated: String(p.updated || p.datetime || ''), year: Number(when.slice(0, 4)) || null };
    }
    /**
     * The tile level for a ground size per output pixel: the coarsest whose pixels are at most √2 times it, else the finest;
     * then coarser while the box needs more than MAX_TILES tiles. @param {any[]} matrices @param {number} r @param {(m: any) => number} count
     */
    function chooseMatrix(matrices, r, count) {
      const finestFirst = matrices.slice().sort((a, b) => a.px - b.px);
      let i = cog.chooseLevel(finestFirst.map((m) => ({ res: m.px })), r);
      while (i < finestFirst.length - 1 && count(finestFirst[i]) > MAX_TILES) i++;
      return finestFirst[i];
    }
    /** The tiles of a matrix over a box in the file's grid: [{column, row, box}]. */
    function tilesOver(set, m, box) {
      const tw = m.tileWidth * m.px; const th = m.tileHeight * m.py;
      const clamp = (v, n) => Math.max(0, Math.min(n - 1, v));
      const c0 = clamp(Math.floor((box[0] - set[0]) / tw), m.width); const c1 = clamp(Math.floor((box[2] - set[0]) / tw - 1e-9), m.width);
      const r0 = clamp(Math.floor((set[3] - box[3]) / th), m.height); const r1 = clamp(Math.floor((set[3] - box[1]) / th - 1e-9), m.height);
      const out = [];
      for (let row = r0; row <= r1; row++) for (let column = c0; column <= c1; column++) {
        out.push({ column, row, box: [set[0] + column * tw, set[3] - (row + 1) * th, set[0] + (column + 1) * tw, set[3] - row * th] });
      }
      return out;
    }

    // ---- the files, kept a session ----------------------------------------------------------------------------
    /** Catalogue answers by address, and opened files by address and version. */
    const catalogues = new Map();
    const files = new Map();
    /**
     * A file opened for reading: its tiles (io/sqlite-ranges) and the reading it is read for now (`ctx`: the connector, the
     * key's headers, the signal and the login), which each new view sets.
     */
    function openFile(file, ctx) {
      const key = file.href + '#' + file.updated;
      let f = files.get(key);
      if (!f) {
        const holder = { ctx };
        const read = async (offset, length) => {
          const c = holder.ctx;
          const res = await fileHost.readRange(c, file.href, c.headers, `bytes=${offset}-${offset + length - 1}`, { partial: true });
          if (res.status === 200) throw fail('ranges', D.t('topo.se.err.ranges', { host: hostOf(file.href) }));
          if (!res.ok || !res.data) throw fail('file', res.status === 401 || res.status === 403 ? D.t('topo.se.err.file', { status: res.status }) : D.t('geodata.err.http', { status: res.status }), { status: res.status });
          return new Uint8Array(res.data);
        };
        f = { holder, tiles: sqliteRanges.open(read).then((db) => db.tiles().then((t) => Object.assign(t, { db }))) };
        f.tiles.catch(() => files.delete(key));
        files.set(key, f);
      }
      f.holder.ctx = ctx;
      return f.tiles;
    }

    /**
     * The topographic map of a box, read after consent with the key of the preset lantmateriet-stac. Nothing is contacted
     * without the key (the result is then `{needsKey: true}`) or outside Sweden (`code` outside); a refused consent throws the
     * ConsentError. When the file host refuses the token and no login for it is entered, `login` is called once.
     * @param {number[]} box [west, south, east, north] in WGS 84
     * @param {{preset: any, grid?: number, width?: number, height?: number, connector?: any, signal?: AbortSignal, onProgress?: Function, login?: () => Promise<boolean>}} options
     *   preset: the background map (viz/orthophotos, service gpkg); grid: 3857 (default) or 3006, each read from its own file
     * @returns {Promise<any>} {url, blob, type, bounds: [[lat, lon] north-west, [lat, lon] south-east], width, height, grid,
     *   resolution, items: [{id, level}], years, attribution, tiles: {read, missing}} or {needsKey: true}
     */
    async function load(box, options) {
      const preset = options.preset;
      const [w, s, e, n] = box.map(Number);
      if (![w, s, e, n].every(Number.isFinite) || w >= e || s >= n) throw fail('none', D.t('topo.se.err.none'));
      if (!cog.inSweden([w, s, e, n])) throw fail('outside', D.t('topo.se.err.outside'));
      const grid = options.grid === 3006 ? 3006 : 3857;
      const target = grid === 3006 ? cog.coverSweref((x, y) => [x, y], [w, s, e, n], 0) : [...cog.merc(w, s), ...cog.merc(e, n)];
      const connector = options.connector || (await connectors.get(preset.gpkg.connector || CONNECTOR));
      if (!connector) throw new Error(D.t('heights.err.noconnector'));
      if (!auth.hasCredentials(connector)) return { needsKey: true };
      const url = itemsUrl(connector, preset);
      const fileHosts = (connector.files && connector.files.hosts) || [];
      const hosts = Array.from(new Set([hostOf(url), connector.auth && connector.auth.tokenUrl ? hostOf(connector.auth.tokenUrl) : ''].concat(fileHosts).filter(Boolean)));
      await consent.require('api', { host: hostOf(url), label: `${preset.attribution} · STAC · ${preset.license.name} · ${hosts.join(', ')}` });
      let answer = catalogues.get(url);
      if (!answer) {
        const res = await http.request({ url, headers: { Accept: 'application/geo+json, application/json' }, signal: options.signal });
        if (!res.ok) throw http.httpError(res);
        try { answer = JSON.parse(res.text); } catch (_e) { throw fail('none', D.t('topo.se.err.none')); }
        catalogues.set(url, answer);
      }
      const file = fileOf(answer, preset, grid);
      if (!file) throw fail('none', D.t('topo.se.err.none'));
      const host = hostOf(file.href);
      // The key goes only to the file host the connector names; another host gets nothing and is asked for on its own.
      if (!/^dataspatium-asset:/.test(file.href) && !hosts.includes(host)) await consent.require('api', { host });
      const headers = fileHosts.includes(host) ? (await auth.apply(connector, { url: file.href, method: 'GET', headers: {} }, { signal: options.signal })).headers : {};
      const ctx = { connector, headers, signal: options.signal, login: options.login, asking: null };
      const t = await openFile(file, ctx);
      // The output size, and the level whose pixels fit it.
      const tw = target[2] - target[0]; const th = target[3] - target[1];
      let longest = Math.min(MAX_SIDE, Math.max(Number(options.width) || 0, Number(options.height) || 0) || 1024);
      const finest = Math.min(...t.matrices.map((m) => m.px));
      if (Math.max(tw, th) / longest < finest) longest = Math.max(1, Math.round(Math.max(tw, th) / finest));
      const W = Math.max(1, tw >= th ? longest : Math.round((longest * tw) / th)); const H = Math.max(1, th > tw ? longest : Math.round((longest * th) / tw));
      const m = chooseMatrix(t.matrices, Math.max(tw / W, th / H), (x) => tilesOver(t.box, x, target).length);
      const list = tilesOver(t.box, m, target);
      // The tiles, a few at a time, each laid where it falls in the output.
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('canvas');
      g.imageSmoothingQuality = 'high';
      let next = 0; let done = 0; let missing = 0;
      const one = async () => {
        while (next < list.length) {
          if (options.signal && options.signal.aborted) throw new http.ApiError('Avbrutet.', { kind: 'aborted' });
          const tile = list[next++];
          const bytes = await t.tile(m.zoom, tile.column, tile.row);
          if (bytes) {
            const image = await createImageBitmap(new Blob([bytes]));
            const x0 = Math.round(((tile.box[0] - target[0]) / tw) * W); const x1 = Math.round(((tile.box[2] - target[0]) / tw) * W);
            const y0 = Math.round(((target[3] - tile.box[3]) / th) * H); const y1 = Math.round(((target[3] - tile.box[1]) / th) * H);
            g.drawImage(image, x0, y0, x1 - x0, y1 - y0);
            image.close();
          } else missing++;
          done++;
          if (options.onProgress) { try { options.onProgress({ done, total: list.length }); } catch (err) { D.log('topo-map', err); } }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, list.length) }, one));
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      canvas.width = 0; canvas.height = 0;
      if (!blob) throw new Error('canvas');
      let bounds;
      if (grid === 3006) {
        const nw = geo.swerefToWgs84(target[0], target[3], 3006); const se = geo.swerefToWgs84(target[2], target[1], 3006);
        bounds = [[nw[1], nw[0]], [se[1], se[0]]];
      } else bounds = [[n, w], [s, e]];
      const years = file.year ? [file.year] : [];
      return {
        url: URL.createObjectURL(blob), blob, type: blob.type, bounds, width: W, height: H, grid, resolution: Math.max(tw / W, th / H),
        items: [{ id: file.id, level: m.zoom }], years, tiles: { read: list.length - missing, missing },
        attribution: preset.attribution + (years.length ? ` (${years.join(', ')})` : ''),
      };
    }
    /** Forget the catalogue and the files read this session (tests, and a new key). */
    function forget() { catalogues.clear(); files.clear(); }

    return { CONNECTOR, MAX_SIDE, MAX_TILES, itemsUrl, fileOf, chooseMatrix, tilesOver, load, release: cog.release, forget };
  });
})();
