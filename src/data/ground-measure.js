// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What *Mät* on the map tells beyond length and area (P-438), from the datasets of the workspace and without the net:
 *
 * - the ground (`groundOf`) from a raster of heights (a GeoTIFF of one band in metres), a surface (a LandXML TIN or another mesh
 *   model) or a point cloud (its ground when it is classified, else its lowest points), as heights at a place given in degrees;
 * - the slope along a line and the sight along it (`along`, `sight`), the latter with the earth's curvature and the usual bend of
 *   light (k = 0.13), from an eye's height over the ground to a target's;
 * - an area's volumes over and under a level (`volume`: what to dig and to fill) and its slopes (`slopes`);
 * - the way along the lines of a dataset (`route`: roads, paths, pipes): Dijkstra's shortest way between the two ends of a line
 *   measured, each carried to its nearest point on a line. Lines meet where they share a vertex; two that only cross do not, as a
 *   bridge does not meet the road under it, and the result says so.
 *
 * Lengths and areas are reckoned in the measuring kernel's grid (data/measure gridFor). A height that is missing is left out and
 * counted, never guessed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ground-measure', ['data/geo', 'data/measure', 'data/datasets', 'data/dataset-files', 'data/terrain-source', 'viz/leaflet'], (geo, measure, datasets, files, terrain, leaflet) => {
    /** The most pixels or cells read, points along a line, points in an area and vertices of a network. */
    const MOST = 4e6; const ALONG = 1000; const INSIDE = 20000; const VERTICES = 300000;
    const EARTH = 6371000; const BEND = 0.13;
    /** Vertices of a network this near each other, in metres, are one. */
    const TOUCH = 0.05;
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** Lets the page breathe when a slice of work is done. */
    function pacer() { let since = performance.now(); return async () => { if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); } }; }

    // ---- the ground ---------------------------------------------------------------------------------------------
    const rasterFiles = (ds) => (ds.raster && Array.isArray(ds.raster.files) ? ds.raster.files : []).filter((f) => f.bands === 1 && f.kept === 'original' && Array.isArray(f.bbox) && geo.knownCrs(f.crs));
    /** How a dataset can give heights: 'raster', 'points', 'surface' or null (its system must be known). @param {any} ds @returns {string|null} */
    function kindOf(ds) {
      if (!ds || ds.trashed) return null;
      if (ds.kind === 'raster') return rasterFiles(ds).length ? 'raster' : null;
      const kind = terrain.kindOf(ds);
      return (kind === 'points' || kind === 'surface') && geo.knownCrs(terrain.crsOf(ds)) ? kind : null;
    }
    const candidates = (list) => (list || []).filter(kindOf).map((ds) => ({ id: ds.id, name: ds.name }));
    /** The height in a grid (the values at the cells' middles, row by row from the north-west) between its nearest cells that have one, or null. */
    function sample(g, x, y) {
      const u = (x - g.x0) / g.cell - 0.5; const v = (g.y1 - y) / (g.cellY || g.cell) - 0.5;
      const i = Math.floor(u); const j = Math.floor(v); let sum = 0; let w = 0;
      for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
        if (a < 0 || b < 0 || a >= g.nx || b >= g.ny) continue;
        const z = g.z[b * g.nx + a]; const k = (1 - Math.abs(u - a)) * (1 - Math.abs(v - b));
        if (Number.isFinite(z) && k > 1e-9) { sum += z * k; w += k; }
      }
      // Less than a quarter of the weight known is a place at the edge of what the source has.
      return w >= 0.25 ? sum / w : null;
    }
    /**
     * The ground over a box of degrees.
     * @param {any} ds the dataset's record @param {number[]} box [west, south, east, north]
     * @returns {Promise<{heightAt: (ll: number[]) => number|null, cell: number, name: string, id: string, lowest: boolean}>} `cell` in metres, `lowest`
     *   when an unclassified point cloud's lowest points stand for the ground
     */
    async function groundOf(ds, box) {
      const kind = kindOf(ds);
      if (!kind) throw new Error(D.t('ground.err.source'));
      const within = (crs, cell) => {
        const c = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map((p) => geo.fromWgs84(p[0], p[1], crs)).filter(Boolean);
        return [Math.min(...c.map((p) => p[0])) - 2 * cell, Math.min(...c.map((p) => p[1])) - 2 * cell, Math.max(...c.map((p) => p[0])) + 2 * cell, Math.max(...c.map((p) => p[1])) + 2 * cell];
      };
      const grids = []; let lowest = false; let cell = 0;
      if (kind === 'raster') {
        const engine = await D.ensure(['raster'], () => D.require('engines/raster'));
        for (const f of rasterFiles(ds)) {
          const res = f.res ? Math.max(...f.res) : Number(f.resolution) || 1; const b = within(f.crs, res);
          if (f.bbox[2] <= b[0] || f.bbox[0] >= b[2] || f.bbox[3] <= b[1] || f.bbox[1] >= b[3]) continue;
          if ((b[2] - b[0]) * (b[3] - b[1]) / (res * res) > MOST) throw new Error(D.t('ground.err.big'));
          const kept = await files.read(ds.id, f.name, 'original');
          const got = kept ? await engine.values(await D.require('platform/turns').blob(kept.bytes), b) : null;
          if (!got) continue;
          const z = got.values; const none = Number(got.nodata);
          for (let i = 0; i < z.length; i++) if (z[i] === none || z[i] < -500 || z[i] > 9000) z[i] = NaN;
          grids.push({ crs: geo.crsCode(f.crs), z, nx: got.width, ny: got.height, x0: got.x0, y1: got.y1, cell: got.res[0], cellY: got.res[1] }); cell = Math.max(cell, res);
        }
      } else {
        const src = await terrain.meshOf(ds); const crs = geo.crsCode(terrain.crsOf(ds)); const b = within(crs, 5);
        const codes = src.codes; const classified = !!codes && codes.some((c) => c > 1);
        lowest = !!codes && !classified;
        // A finer cell first; a larger area gets a coarser one.
        for (cell = 1; cell <= 64; cell *= 2) {
          const got = /** @type {any} */ (src.triangles.length ? terrain.rasterOf(src.points, src.triangles, cell, b, MOST) : terrain.gridOf(src.points, cell, b, lowest ? 'min' : 'mean', MOST, classified ? (i) => /** @type {any} */ (codes)[i] === 2 : null));
          if (got && got.over) continue;
          const g = got && (got.g || got);
          if (g) grids.push(Object.assign({ crs }, g));
          break;
        }
      }
      if (!grids.length) throw new Error(D.t('ground.err.outside', { name: ds.name }));
      const heightAt = (ll) => { for (const g of grids) { const p = geo.fromWgs84(ll[0], ll[1], g.crs); const z = p ? sample(g, p[0], p[1]) : null; if (z !== null) return z; } return null; };
      return { heightAt, cell, name: ds.name, id: ds.id, lowest };
    }

    // ---- along a line -------------------------------------------------------------------------------------------
    /** The ground along a line: data/measure's stations with their heights and its profile. @param {number[][]} coords @param {{heightAt: Function, cell: number}} ground */
    function along(coords, ground) {
      const line = measure.stations(coords, Math.max(ground.cell, 0.5), { max: ALONG });
      if (!line) return null;
      const heights = line.stations.map((s) => ground.heightAt(s.ll));
      const profile = measure.profileOf(line, heights);
      return profile ? Object.assign({ line, heights, mean: profile.start !== null && profile.end !== null && line.length > 0 ? ((profile.end - profile.start) / line.length) * 100 : null }, profile) : null;
    }
    /**
     * The sight from the start of a line to its end, straight between them: whether the ground hides the target, where first, how much
     * the ground clears or cuts the line, and how high the target must stand to be seen.
     * @param {number[][]} coords @param {{heightAt: Function, cell: number}} ground @param {{eye?: number, target?: number}} [o] metres over the ground
     */
    function sight(coords, ground, o = {}) {
      const eye = Number.isFinite(o.eye) ? Number(o.eye) : 1.7; const target = Number.isFinite(o.target) ? Number(o.target) : 0;
      const line = measure.stations([coords[0], coords[coords.length - 1]], Math.max(ground.cell, 0.5), { max: ALONG });
      if (!line || !(line.length > 0)) return null;
      const L = line.length; const last = line.stations.length - 1;
      // The ground falls away from the eye's level by d²/2R, and the light bends some of it back.
      const z = line.stations.map((s) => { const h = ground.heightAt(s.ll); return h === null ? null : h - ((1 - BEND) * s.at * s.at) / (2 * EARTH); });
      if (z[0] === null || z[last] === null) return { length: L, unknown: true, missing: z.filter((v) => v === null).length };
      const from = z[0] + eye; const to = /** @type {number} */ (z[last]) + target;
      let clear = Infinity; let at = null; let slope = -Infinity; let missing = 0;
      for (let i = 1; i < last; i++) {
        const h = z[i]; const d = line.stations[i].at;
        if (h === null) { missing++; continue; }
        const gap = from + ((to - from) * d) / L - h;
        if (gap < -1e-6 && at === null) at = { at: d, ll: line.stations[i].ll };
        clear = Math.min(clear, gap); slope = Math.max(slope, (h - from) / d);
      }
      const needed = Math.max(0, from + slope * L - /** @type {number} */ (z[last]));
      return { length: L, visible: at === null, blocked: at, clear: Number.isFinite(clear) ? clear : null, needed: Number.isFinite(needed) ? needed : 0, eye, target, missing, unknown: false, line: [coords[0], coords[coords.length - 1]] };
    }

    // ---- in an area ---------------------------------------------------------------------------------------------
    /**
     * An area's ground against a level: the volume of the ground over it (to dig) and of the air under it (to fill), in m³. Without a
     * level it is the mean height, where the two are equal. @param {number[][][]} rings @param {{heightAt: Function}} ground @param {number|null} [level]
     */
    async function volume(rings, ground, level) {
      const got = measure.pointsInside(rings, INSIDE); const size = measure.shape({ type: 'Polygon', coordinates: rings });
      if (!got || !size) return null;
      const step = pacer(); const heights = [];
      for (let i = 0; i < got.points.length; i++) { heights.push(ground.heightAt(got.points[i])); if ((i & 511) === 0) await step(); }
      const st = measure.heightStats(heights);
      if (!st) return null;
      const at = Number.isFinite(level) && level !== null ? Number(level) : st.mean;
      // Each point stands for an equal part of the area; the parts without a height are left out and said.
      const part = size.area / got.points.length; let over = 0; let under = 0;
      for (const h of heights) if (h !== null) { if (h > at) over += (h - at) * part; else under += (at - h) * part; }
      return { area: size.area, level: at, over, under, mean: st.mean, min: st.min, max: st.max, n: st.n, missing: st.missing, spacing: got.spacing };
    }
    /** An area's slopes in per cent, from the ground's fall in two directions at each point: the mean, the steepest and where, and the share steeper than one in ten. @param {number[][][]} rings @param {{heightAt: Function, cell: number}} ground */
    async function slopes(rings, ground) {
      const got = measure.pointsInside(rings, INSIDE / 4);
      if (!got) return null;
      const step = pacer(); const d = Math.max(ground.cell, 1); let sum = 0; let n = 0; let steep = 0; let max = -1; let where = null; let missing = 0;
      for (let i = 0; i < got.points.length; i++) {
        const [lon, lat] = got.points[i]; const dy = d / 111320; const dx = dy / Math.cos((lat * Math.PI) / 180);
        const [w, e, s, t] = [[lon - dx, lat], [lon + dx, lat], [lon, lat - dy], [lon, lat + dy]].map((p) => ground.heightAt(p));
        if (w === null || e === null || s === null || t === null) missing++;
        else { const v = (Math.hypot(e - w, t - s) / (2 * d)) * 100; sum += v; n++; if (v > 10) steep++; if (v > max) { max = v; where = got.points[i]; } }
        if ((i & 255) === 0) await step();
      }
      return n ? { mean: sum / n, max, where, steep: steep / n, n, missing } : null;
    }

    // ---- along a network ------------------------------------------------------------------------------------------
    /** The lines of a dataset in WGS 84, each a list of [lon, lat]. @param {string} id @returns {Promise<number[][][]>} */
    async function linesOf(id) {
      const handle = await datasets.ensureOpen(id); const column = handle.meta && handle.meta.kind === 'layers' ? 'geometri' : leaflet.geometryColumn(handle.columns);
      if (!column) return [];
      const q = datasets.quoteIdent(column); const crs = geo.crsOfMeta(handle.meta) || undefined; const out = []; let count = 0; const step = pacer();
      for (let last = 0; ;) {
        const r = await handle.engine.exec(`select rowid, ${q} from data where rowid > ? and ${q} is not null order by rowid limit 2000`, [last]);
        const batch = r[0] ? r[0].values : [];
        if (!batch.length) break;
        for (const row of batch) {
          last = Number(row[0]); const raw = geo.parseGeometry(row[1]);
          if (!raw || !/LineString$/.test(raw.type)) continue;
          const g = geo.isProjected([raw]) ? geo.toWgs84(raw, crs) : raw;
          if (!g) continue;
          for (const l of g.type === 'LineString' ? [g.coordinates] : g.coordinates) { if (l.length > 1) { out.push(l); count += l.length; } }
          if (count > VERTICES) throw new Error(D.t('ground.err.network'));
        }
        await step();
      }
      return out;
    }
    /** A heap of [cost, node], the least first. */
    function heap() {
      const a = /** @type {number[][]} */ ([]);
      return {
        get size() { return a.length; },
        push(x) { let i = a.push(x) - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } },
        pop() {
          const top = a[0]; const end = /** @type {number[]} */ (a.pop());
          if (a.length) { a[0] = end; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < a.length && a[c][0] < a[m][0]) m = c; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
          return top;
        },
      };
    }
    /**
     * The shortest way along lines between two places. @param {number[][][]} lines in WGS 84 @param {number[]} a [lon, lat] @param {number[]} b
     * @returns {Promise<{found: boolean, length?: number, path?: number[][], toStart: number, toEnd: number, straight: number}|null>} `toStart`
     *   and `toEnd` the metres from each place to the nearest point on a line; null without lines
     */
    async function route(lines, a, b) {
      if (!lines.length) return null;
      const grid = measure.gridFor(null, a[0], a[1]); const P = (ll) => measure.project(ll, grid); const pa = P(a); const pb = P(b);
      const nodes = /** @type {number[][]} */ ([]); const places = /** @type {number[][]} */ ([]); const cells = new Map(); const edges = /** @type {Array<Array<[number, number]>>} */ ([]); const step = pacer();
      const add = (p, ll) => { nodes.push(p); places.push(ll); edges.push([]); return nodes.length - 1; };
      // A vertex within TOUCH of one that is there already is that one, also over the border of a cell.
      const node = (ll) => {
        const p = P(ll); const i = Math.floor(p[0] / TOUCH); const j = Math.floor(p[1] / TOUCH);
        for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) { const k = cells.get(u + ',' + v); if (k !== undefined && Math.hypot(nodes[k][0] - p[0], nodes[k][1] - p[1]) <= TOUCH) return k; }
        const k = add(p, ll); cells.set(i + ',' + j, k); return k;
      };
      const join = (i, j) => { const d = Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]); edges[i].push([j, d]); edges[j].push([i, d]); };
      const near = [{ d: Infinity }, { d: Infinity }].map((x) => /** @type {any} */ (x));
      const legs = [];
      for (const l of lines) {
        let was = node(l[0]);
        for (let k = 1; k < l.length; k++) {
          const now = node(l[k]); if (now === was) continue;
          const p = nodes[was]; const r = nodes[now]; const dx = r[0] - p[0]; const dy = r[1] - p[1]; const l2 = dx * dx + dy * dy;
          [pa, pb].forEach((c, w) => { const u = Math.max(0, Math.min(1, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l2)); const d = Math.hypot(p[0] + u * dx - c[0], p[1] + u * dy - c[1]); if (d < near[w].d) near[w] = { d, u, i: was, j: now, leg: legs.length }; });
          legs.push([was, now]); join(was, now); was = now;
        }
        await step();
      }
      if (!legs.length) return null;
      // The two ends stand on their lines, and on one leg they meet directly.
      const ends = near.map((x) => {
        const p = nodes[x.i]; const r = nodes[x.j]; const lp = places[x.i]; const lr = places[x.j]; const mix = (c, e) => [c[0] + x.u * (e[0] - c[0]), c[1] + x.u * (e[1] - c[1])];
        const k = add(mix(p, r), mix(lp, lr)); join(k, x.i); join(k, x.j); return k;
      });
      if (near[0].leg === near[1].leg) join(ends[0], ends[1]);
      const cost = new Float64Array(nodes.length).fill(Infinity); const from = new Int32Array(nodes.length).fill(-1); const h = heap();
      cost[ends[0]] = 0; h.push([0, ends[0]]);
      while (h.size) {
        const [c, i] = h.pop();
        if (i === ends[1]) break;
        if (c > cost[i]) continue;
        for (const [j, d] of edges[i]) if (c + d < cost[j]) { cost[j] = c + d; from[j] = i; h.push([c + d, j]); }
        await step();
      }
      const out = { toStart: near[0].d, toEnd: near[1].d, straight: Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) };
      if (!Number.isFinite(cost[ends[1]])) return Object.assign({ found: false }, out);
      const path = []; for (let k = ends[1]; k >= 0; k = from[k]) path.push(places[k]);
      return Object.assign({ found: true, length: cost[ends[1]], path: path.reverse() }, out);
    }

    // ---- kept ------------------------------------------------------------------------------------------------------
    /**
     * What is measured as a map layer of its own (data/layer-new), each shape with its value and its size in metres: lines, areas or
     * points, those of the first shape's kind. @param {{geometry: any, text: string}[]} shapes @param {string} name @param {string[]} [read] the datasets it was measured in @returns {Promise<any>} the dataset's meta
     */
    async function saveLayer(shapes, name, read = []) {
      const layerNew = D.require('data/layer-new'); const kindOfShape = (g) => ({ Point: 'point', LineString: 'line', Polygon: 'polygon' })[g.type];
      const kind = shapes.length ? kindOfShape(shapes[0].geometry) : null;
      if (!kind) throw new Error(D.t('ground.err.nothing'));
      const meta = await layerNew.create({ name, geometry: kind, beside: true, read, columns: `${D.t('ground.col.value')}\n${D.t('ground.col.length')}: number\n${D.t('ground.col.area')}: number` });
      const [value, length, area] = (await datasets.columns(meta.id)).map((c) => c.name);
      for (const s of shapes) {
        if (kindOfShape(s.geometry) !== kind) continue;
        const m = kind === 'point' ? null : measure.shape(s.geometry); const mm = (v) => Math.round(v * 1000) / 1000;
        await layerNew.addFeature(meta.id, s.geometry, { [value]: s.text, [length]: m ? mm(kind === 'polygon' ? m.perimeter : m.length) : null, [area]: m && kind === 'polygon' ? mm(m.area) : null });
      }
      return datasets.get(meta.id);
    }
    return { kindOf, candidates, sample, groundOf, along, sight, volume, slopes, linesOf, route, saveLayer };
  });
})();
