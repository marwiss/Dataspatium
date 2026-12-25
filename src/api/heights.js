// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Heights from Lantmäteriet's terrain model (G2): points are looked up in the cloud-optimised GeoTIFF tiles of the STAC
 * collection dtm-cog, which a search in the points' area finds, and read pixel by pixel with range requests through
 * geotiff.js (vendor/geotiff, loaded on first use; its worker pool is never used). The key is that of the preset
 * lantmateriet-stac (Geotorget) and goes along only to the file host the preset names, which takes the person's Geotorget login
 * when it refuses the key's token, as for the orthophoto (api/file-host). A point outside every tile, or on a tile's empty value,
 * gets no height rather than a wrong one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/heights', ['data/geo', 'api/connectors', 'api/auth', 'api/file-host', 'platform/consent'], (geo, connectors, auth, fileHost, consent) => {
    const CONNECTOR = 'lantmateriet-stac';
    const COLLECTION = 'dtm-cog';
    /** The product the files belong to, as Geotorget names it. */
    const PRODUCT = 'Markhöjdmodell Nedladdning';
    /** At most this many points are looked up at a time. */
    const MAX_POINTS = 5000;

    async function lib() {
      if (!globalThis.GeoTIFF) await D.assets.loadVendorScript('vendor/geotiff/geotiff.js');
      return /** @type {any} */ (globalThis).GeoTIFF;
    }
    const parse = (v) => { if (Array.isArray(v)) return v; try { const a = JSON.parse(String(v)); return Array.isArray(a) ? a : null; } catch (_e) { return null; } };

    /**
     * The terrain model's tiles over a box in WGS 84, each with its address and its extent in SWEREF 99 TM.
     * @param {any} connector @param {number[]} box [west, south, east, north]
     * @returns {Promise<Array<{url: string, bbox: number[]}>>}
     */
    async function tiles(connector, box, options = {}) {
      const endpoint = (connector.endpoints || []).find((e) => e.id === 'hojd');
      if (!endpoint) throw new Error(D.t('heights.err.noconnector'));
      // The search goes through api/runner, which loads with the group 'families' (src/boot.js).
      const runner = await D.ensure(['families'], () => D.require('api/runner'));
      const table = await runner.fetchTable(connector, endpoint, { collections: COLLECTION, bbox: box.map((v) => v.toFixed(6)).join(',') }, { ask: options.ask });
      const at = (name) => table.columns.indexOf(name);
      const url = at('asset_data'); const proj = at('proj:bbox'); const wgs = at('bbox');
      return table.rows.map((r) => {
        let bbox = proj >= 0 ? parse(r[proj]) : null;
        // Without the projected extent, the corners of the WGS 84 box give it.
        if (!bbox && wgs >= 0) { const b = parse(r[wgs]); if (b) { const a = geo.wgs84ToSweref(b[0], b[1]); const c = geo.wgs84ToSweref(b[2], b[3]); bbox = [a[0], a[1], c[0], c[1]]; } }
        return { url: url >= 0 ? r[url] : null, bbox };
      }).filter((tile) => typeof tile.url === 'string' && tile.bbox && tile.bbox.length >= 4);
    }

    /**
     * What the tiles of one reading share: the file host's login is asked for once (`options.login`, else the key panel), and never
     * with `ask: false`. `error` is what went wrong in a range, which geotiff.js reports only as "Error fetching data".
     */
    function reading(connector, options) {
      return { connector, login: options.login !== undefined ? options.login : options.ask === false ? null : fileHost.asker(connector, PRODUCT), asking: null, error: /** @type {any} */ (null) };
    }
    /** Do something with a tile; a range that failed gives its own error, which says what to do. */
    async function reads(ctx, fn) {
      try { return await fn(); } catch (err) { throw ctx.error || err; }
    }
    /** A tile's image, read after consent in ranges on the page; the key only for the file host the preset names. */
    async function openTile(GeoTIFF, url, ctx, options) {
      const { connector } = ctx;
      const host = new URL(url).host;
      if (!/^dataspatium-asset:/.test(url)) await consent.require('api', { host, ask: options.ask });
      const hosts = (connector.files && connector.files.hosts) || [];
      const key = hosts.includes(host) ? (await auth.apply(connector, { url, method: 'GET', headers: {} }, { ask: options.ask })).headers : {};
      const client = {
        url,
        async request({ headers = {} } = {}) {
          let res;
          try { res = await fileHost.readRange(ctx, url, key, String(headers.Range || headers.range || 'bytes=0-')); } catch (err) {
            ctx.error = ctx.error || (err && err.code === 'login' ? err : new Error(D.t('api.err.network', { host })));
            throw err;
          }
          if (!res.ok) ctx.error = ctx.error || fileHost.refused(connector, url, res.status, PRODUCT) || new Error(D.t('geodata.err.http', { status: res.status }));
          return { ok: res.ok, status: res.status, getHeader: (name) => { const v = res.headers[String(name).toLowerCase()]; return v === undefined ? null : v; }, getData: () => Promise.resolve(res.data) };
        },
      };
      return reads(ctx, async () => (await GeoTIFF.fromCustomClient(client, { allowFullFile: true })).getImage());
    }

    /** At most this many cells on a side of a grid of heights. */
    const MAX_SIDE = 400;
    /**
     * The terrain model over a box as a grid of heights in SWEREF 99 TM: `z` row by row from the north-west, NaN where no tile
     * has a height; each tile's part is read in one request at the grid's cell size (geotiff.js resamples, from an overview where
     * the file has one). The cell is the one asked for, but never so small that a side has more than MAX_SIDE cells.
     * @param {number[]} box [west, south, east, north] in WGS 84 @param {{cell?: number, connector?: any, ask?: boolean, login?: (() => Promise<boolean>)|null}} [options]
     *   login: asks for the file host's login in place of the key panel
     * @returns {Promise<{z: Float32Array, nx: number, ny: number, x0: number, y1: number, cell: number, tiles: number}>}
     */
    async function grid(box, options = {}) {
      const connector = options.connector || (await connectors.get(CONNECTOR));
      if (!connector) throw new Error(D.t('heights.err.noconnector'));
      const corners = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map((c) => geo.wgs84ToSweref(c[0], c[1]));
      const x0 = Math.min(...corners.map((c) => c[0])); const x1 = Math.max(...corners.map((c) => c[0]));
      const y0 = Math.min(...corners.map((c) => c[1])); const y1 = Math.max(...corners.map((c) => c[1]));
      const cell = Math.max(Number(options.cell) || 1, (x1 - x0) / MAX_SIDE, (y1 - y0) / MAX_SIDE);
      const nx = Math.max(2, Math.ceil((x1 - x0) / cell)); const ny = Math.max(2, Math.ceil((y1 - y0) / cell));
      const z = new Float32Array(nx * ny).fill(NaN);
      const list = await tiles(connector, box, options);
      const GeoTIFF = await lib();
      const ctx = reading(connector, options);
      let opened = 0;
      for (const tile of list) {
        const b = tile.bbox;
        if (b[2] <= x0 || b[0] >= x0 + nx * cell || b[3] <= y1 - ny * cell || b[1] >= y1) continue;
        const image = await openTile(GeoTIFF, tile.url, ctx, options);
        const [ox, oy] = image.getOrigin(); const [rx, ry] = image.getResolution();
        const w = image.getWidth(); const h = image.getHeight();
        const nodata = image.getGDALNoData();
        // The grid's cells inside the tile, and the tile's pixels under them.
        const i0 = Math.max(0, Math.ceil((ox - x0) / cell - 1e-9)); const i1 = Math.min(nx, Math.floor((ox + w * rx - x0) / cell + 1e-9));
        const j0 = Math.max(0, Math.ceil((y1 - oy) / cell - 1e-9)); const j1 = Math.min(ny, Math.floor((y1 - (oy + h * ry)) / cell + 1e-9));
        if (i1 <= i0 || j1 <= j0) continue;
        const px0 = Math.max(0, Math.floor((x0 + i0 * cell - ox) / rx)); const px1 = Math.min(w, Math.ceil((x0 + i1 * cell - ox) / rx));
        const py0 = Math.max(0, Math.floor((oy - (y1 - j0 * cell)) / -ry)); const py1 = Math.min(h, Math.ceil((oy - (y1 - j1 * cell)) / -ry));
        if (px1 <= px0 || py1 <= py0) continue;
        opened++;
        const r = await reads(ctx, () => image.readRasters({ window: [px0, py0, px1, py1], width: i1 - i0, height: j1 - j0, samples: [0], resampleMethod: 'bilinear' }));
        const band = r[0];
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
          const v = Number(band[(j - j0) * (i1 - i0) + (i - i0)]);
          if (Number.isFinite(v) && !(nodata !== null && v === nodata)) z[j * nx + i] = v;
        }
      }
      return { z, nx, ny, x0, y1, cell: Math.round(cell * 1000) / 1000, tiles: opened };
    }

    /**
     * Heights in metres (RH 2000) at points, given in WGS 84 ([lon, lat]) or in SWEREF 99 TM ([east, north]).
     * @param {Array<number[]|null>} points
     * @param {{connector?: any, ask?: boolean, login?: (() => Promise<boolean>)|null}} [options] `ask: false` (a recipe replayed by a flow at start): nothing is asked,
     *   only a consent already kept lets the tiles be fetched
     * @returns {Promise<{heights: Array<number|null>, tiles: number}>}
     */
    async function at(points, options = {}) {
      const connector = options.connector || (await connectors.get(CONNECTOR));
      if (!connector) throw new Error(D.t('heights.err.noconnector'));
      if (points.length > MAX_POINTS) throw new Error(D.t('heights.err.many', { max: MAX_POINTS }));
      const xy = points.map((p) => {
        if (!p || !Number.isFinite(Number(p[0])) || !Number.isFinite(Number(p[1]))) return null;
        const x = Number(p[0]); const y = Number(p[1]);
        return Math.abs(x) > 180 || Math.abs(y) > 90 ? [x, y] : geo.wgs84ToSweref(x, y);
      });
      const heights = points.map(() => null);
      const known = xy.filter(Boolean);
      if (!known.length) return { heights, tiles: 0 };
      const ll = known.map((c) => geo.swerefToWgs84(c[0], c[1], 3006));
      const pad = 0.0005;
      const box = [Math.min(...ll.map((c) => c[0])) - pad, Math.min(...ll.map((c) => c[1])) - pad, Math.max(...ll.map((c) => c[0])) + pad, Math.max(...ll.map((c) => c[1])) + pad];
      const list = await tiles(connector, box, options);
      // The catalogue's extent picks the tiles to open (with a margin, as an extent from WGS 84 corners is approximate); the
      // tile's own grid then decides which points it has.
      const near = (b, c) => c[0] >= b[0] - 100 && c[0] <= b[2] + 100 && c[1] >= b[1] - 100 && c[1] <= b[3] + 100;
      const GeoTIFF = await lib();
      const ctx = reading(connector, options);
      let opened = 0;
      for (const tile of list) {
        const indices = [];
        xy.forEach((c, i) => { if (c && heights[i] === null && near(tile.bbox, c)) indices.push(i); });
        if (!indices.length) continue;
        opened++;
        const image = await openTile(GeoTIFF, tile.url, ctx, options);
        const [ox, oy] = image.getOrigin(); const [rx, ry] = image.getResolution();
        const w = image.getWidth(); const h = image.getHeight();
        const nodata = image.getGDALNoData();
        for (const i of indices) {
          const px = Math.floor((xy[i][0] - ox) / rx); const py = Math.floor((xy[i][1] - oy) / ry);
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const r = await reads(ctx, () => image.readRasters({ window: [px, py, px + 1, py + 1], samples: [0] }));
          const v = Number(r[0][0]);
          if (!Number.isFinite(v) || (nodata !== null && v === nodata)) continue;
          heights[i] = Math.round(v * 100) / 100;
        }
      }
      return { heights, tiles: opened };
    }

    /**
     * Points every `step` metres along a geometry (GeoJSON in WGS 84 or SWEREF 99 TM, or WKT), in SWEREF 99 TM: the vertices of
     * lines and rings and the points between them, at most `max` per geometry; a point is itself.
     * @param {any} geometry @param {number} step @param {number} max @returns {number[][]}
     */
    function samples(geometry, step, max) {
      const g = geo.parseGeometry(geometry);
      if (!g) return [];
      const projected = geo.isProjected([g]);
      const toXY = (c) => (projected ? [c[0], c[1]] : geo.wgs84ToSweref(c[0], c[1]));
      const lines = [];
      const walk = (type, coords) => {
        if (type === 'Point') lines.push([coords]);
        else if (type === 'MultiPoint') coords.forEach((c) => lines.push([c]));
        else if (type === 'LineString') lines.push(coords);
        else if (type === 'MultiLineString' || type === 'Polygon') coords.forEach((l) => lines.push(l));
        else if (type === 'MultiPolygon') coords.forEach((poly) => poly.forEach((l) => lines.push(l)));
      };
      if (g.type === 'GeometryCollection') (g.geometries || []).forEach((x) => walk(x.type, x.coordinates || []));
      else walk(g.type, g.coordinates || []);
      const out = [];
      for (const line of lines) {
        const pts = line.map(toXY);
        if (pts.length) out.push(pts[0]);
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i];
          const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
          for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
        }
      }
      if (out.length <= max) return out;
      // Too many: an even selection keeps the first and the last.
      return Array.from({ length: max }, (_, i) => out[Math.round((i * (out.length - 1)) / (max - 1))]);
    }

    /**
     * The lowest, highest and mean height along each geometry, sampled every `step` metres (at most MAX_POINTS samples in all).
     * @param {Array<any>} geometries @param {{step?: number, connector?: any}} [options]
     * @returns {Promise<Array<{min: number, max: number, mean: number}|null>>}
     */
    async function along(geometries, options = {}) {
      const step = Math.max(1, Number(options.step) || 10);
      const perGeometry = Math.max(2, Math.floor(MAX_POINTS / Math.max(1, geometries.length)));
      const lists = geometries.map((g) => samples(g, step, Math.min(200, perGeometry)));
      const flat = [].concat(...lists);
      if (flat.length > MAX_POINTS) throw new Error(D.t('heights.err.many', { max: MAX_POINTS }));
      const { heights } = await at(flat, options);
      let k = 0;
      return lists.map((list) => {
        const hs = heights.slice(k, k + list.length).filter((v) => v !== null);
        k += list.length;
        if (!hs.length) return null;
        const r = (v) => Math.round(v * 100) / 100;
        return { min: r(Math.min(...hs)), max: r(Math.max(...hs)), mean: r(hs.reduce((a, b) => a + b, 0) / hs.length) };
      });
    }

    /**
     * The height profile along each geometry (decision F37 c): a point every `step` metres with its distance from the start, in
     * SWEREF 99 TM, and its height (null where the model has none), at most `max` points per geometry and MAX_POINTS in all.
     * @param {Array<any>} geometries @param {{step?: number, max?: number, connector?: any}} [options]
     * @returns {Promise<Array<{points: Array<{distance: number, height: number|null, x: number, y: number}>, length: number}>>}
     */
    async function profile(geometries, options = {}) {
      const step = Math.max(1, Number(options.step) || 10);
      const perGeometry = Math.max(2, Math.min(Number(options.max) || 1000, Math.floor(MAX_POINTS / Math.max(1, geometries.length))));
      const lists = geometries.map((g) => samples(g, step, perGeometry));
      const flat = [].concat(...lists);
      if (flat.length > MAX_POINTS) throw new Error(D.t('heights.err.many', { max: MAX_POINTS }));
      const { heights } = flat.length ? await at(flat, options) : { heights: [] };
      let k = 0;
      return lists.map((list) => {
        let distance = 0;
        const points = list.map((p, i) => {
          if (i) distance += Math.hypot(p[0] - list[i - 1][0], p[1] - list[i - 1][1]);
          return { distance: Math.round(distance * 10) / 10, height: heights[k + i], x: Math.round(p[0] * 100) / 100, y: Math.round(p[1] * 100) / 100 };
        });
        k += list.length;
        return { points, length: points.length ? points[points.length - 1].distance : 0 };
      });
    }

    return { at, along, samples, profile, tiles, grid, CONNECTOR, MAX_POINTS, MAX_SIDE };
  });
})();
