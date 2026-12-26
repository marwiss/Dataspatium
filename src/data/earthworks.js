// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Cut and fill for many areas at once (P-413): the volumes to dig away and to fill, without any change of a model (the cut in Modellera keeps its own), for the buildings of
 * a model, for the areas of a map layer (buildings, plots, formation areas), and divided among the plots of another layer. The
 * ground is a dataset of the workspace read by data/ground-measure; nothing is fetched.
 *
 * The ground is set against a planned surface (another dataset of heights, or the finished ground a model draws), else a level.
 * Each area has a level of its own (a column of the layer, or the lowest point of the model), else the level the person gives, else
 * its mean height, where cut and fill are equal. The walls of the cut are upright: no slopes, no working space and no topsoil. The
 * volumes are those in the ground; what has been dug takes more room, by the factor the person gives, and none is assumed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/earthworks', ['data/geo', 'data/measure', 'data/datasets', 'data/ground-measure', 'viz/leaflet', 'viz/theme'], (geo, measure, datasets, ground, leaflet, theme) => {
    /** The most areas, points in one area, and pixels along the picture's long side. */
    const AREAS = 500; const POINTS = 20000; const SIDE = 768;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    function pacer() { let since = performance.now(); return async () => { if (performance.now() - since > 25) { await breathe(); since = performance.now(); } }; }
    const inRing = (p, ring) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i]; const b = ring[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) is = !is; } return is; };
    /** Whether a place lies in an area: in one of its polygons and in none of that polygon's holes. */
    const within = (p, area) => area.polygons.some((rings) => rings.reduce((is, ring) => (inRing(p, ring) ? !is : is), false));
    const boxOf = (areas) => { let w = Infinity; let s = Infinity; let e = -Infinity; let n = -Infinity; for (const a of areas) for (const r of a.polygons) for (const p of r[0]) { w = Math.min(w, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); } return [w, s, e, n]; };

    /** Whether a dataset may have areas to cut: a layer or a table with geometries, or a building model. @param {any} ds */
    const canGive = (ds) => !!ds && !ds.trashed && (ds.kind === 'model' ? !!(ds.model && /^IFC/i.test(String(ds.model.schema || ''))) : ds.kind === 'layers' || ((!ds.kind || ds.kind === 'table') && !!leaflet.geometryColumn(ds.columns || [])));

    /**
     * The areas of a dataset in WGS 84, each with its name and its own level when it has one.
     * @param {any} ds the dataset's record @param {{levelColumn?: string}} [o] the layer's column of levels in metres
     * @returns {Promise<Array<{name: string, polygons: number[][][][], level: number|null}>>}
     */
    async function areasOf(ds, o = {}) {
      const out = ds.kind === 'model' ? await buildingsOf(ds) : await layerOf(ds, o.levelColumn || '');
      if (!out.length) throw new Error(D.t('earthworks.err.none', { name: ds.name }));
      return out;
    }
    async function layerOf(ds, levelColumn) {
      const { engine, meta } = await datasets.ensureOpen(ds.id); const columns = await datasets.columns(ds.id);
      const column = meta && meta.kind === 'layers' ? 'geometri' : leaflet.geometryColumn(columns);
      if (!column) return [];
      const crs = geo.crsOfMeta(meta) || undefined; const q = datasets.quoteIdent;
      const label = columns.find((c) => c.name !== column && c.name !== levelColumn && /namn|name|beteckning|fastighet|etikett|littera/i.test(c.name)) || columns.find((c) => c.name !== column && c.name !== levelColumn && c.type === 'text');
      const r = await engine.exec(`select rowid, ${q(column)}, ${label ? q(label.name) : 'null'}, ${levelColumn ? q(levelColumn) : 'null'} from data where ${q(column)} is not null order by rowid`);
      const out = [];
      for (const [row, raw, name, level] of r[0] ? r[0].values : []) {
        const g0 = geo.parseGeometry(raw);
        if (!g0 || !/Polygon$/.test(g0.type)) continue;
        const g = geo.isProjected([g0]) ? geo.toWgs84(g0, crs) : g0;
        if (!g) continue;
        if (out.length >= AREAS) throw new Error(D.t('earthworks.err.many', { n: AREAS }));
        const own = level === null || level === '' ? NaN : Number(String(level).replace(',', '.'));
        out.push({ name: name === null || name === '' ? String(row) : String(name), polygons: g.type === 'Polygon' ? [g.coordinates] : g.coordinates, level: Number.isFinite(own) ? own : null });
      }
      return out;
    }
    /** The buildings of a model: each body's outline on the ground, and the model's lowest point as the level when it has heights. */
    async function buildingsOf(ds) {
      const [meter, check] = await D.ensure(['kontrollera'], () => [D.require('data/plan-meter'), D.require('data/plan-check')]);
      const parts = await meter.partsOf(ds.id);
      const b = await check.buildingOf(parts.parts, parts.place, { turn: breathe, levels: parts.levels });
      const bodies = (b.bodies || []).map((x) => x.outline).filter((x) => x && x.length >= 3);
      const rings = bodies.length ? bodies : [b.outline && b.outline.length >= 3 ? b.outline : b.ring].filter((x) => x && x.length >= 3);
      const closed = (r) => (r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : r.concat([r[0]]));
      return rings.map((r, i) => ({ name: rings.length > 1 ? `${ds.name} ${i + 1}` : ds.name, polygons: [[closed(r).map((p) => geo.swerefToWgs84(p[0], p[1]))]], level: Number.isFinite(b.baseAbs) ? b.baseAbs : null }));
    }

    /**
     * The volumes of the areas. Every point stands for an equal part of its polygon; one without a height is left out and counted.
     * @param {Array<{name: string, polygons: number[][][][], level: number|null}>} areas @param {{heightAt: (ll: number[]) => number|null}} ground
     * @param {{level?: number|null, planned?: ((ll: number[]) => number|null)|null, plots?: Array<{name: string, polygons: number[][][][]}>}} [o]
     * @returns {Promise<{planned: ((ll: number[]) => number|null)|null, areas: any[], plots: any[], total: {area: number, cut: number, fill: number, missing: number}}>} `areas` with level,
     *   levelFrom ('own', 'given', 'balance', or 'planned' without a level), area, cut, fill (m³), min, max and missing (m²); `plots` the same sums within each plot, the
     *   last with an empty name for what lies in none
     */
    async function compute(areas, ground, o = {}) {
      const step = pacer(); const out = []; const plots = (o.plots || []).map((p) => ({ plot: p, name: p.name, area: 0, cut: 0, fill: 0, missing: 0 }));
      const outside = { plot: null, name: '', area: 0, cut: 0, fill: 0, missing: 0 };
      for (const a of areas) {
        const points = [];
        for (const rings of a.polygons) {
          const got = measure.pointsInside(rings, Math.max(200, Math.floor(POINTS / a.polygons.length))); const size = measure.shape({ type: 'Polygon', coordinates: rings });
          if (!got || !size) continue;
          const part = size.area / got.points.length;
          for (const ll of got.points) { const h = ground.heightAt(ll); const to = o.planned ? o.planned(ll) : 0; points.push({ ll, part, to, h: to === null ? null : h }); if ((points.length & 255) === 0) await step(); }
        }
        const known = points.filter((p) => p.h !== null); const size = points.reduce((s, p) => s + p.part, 0); const has = known.reduce((s, p) => s + p.part, 0);
        const from = o.planned ? 'planned' : a.level !== null && a.level !== undefined ? 'own' : Number.isFinite(o.level) && o.level !== null ? 'given' : 'balance';
        const level = from === 'planned' ? null : from === 'own' ? a.level : from === 'given' ? Number(o.level) : has ? known.reduce((s, p) => s + /** @type {number} */ (p.h) * p.part, 0) / has : null;
        const row = { of: a, name: a.name, level, levelFrom: from, area: size, cut: 0, fill: 0, min: Infinity, max: -Infinity, deepest: 0, missing: size - has };
        for (const p of points) {
          const inPlot = plots.length ? plots.find((x) => within(p.ll, x.plot)) || outside : null;
          if (inPlot) inPlot.area += p.part;
          if (p.h === null) { if (inPlot) inPlot.missing += p.part; continue; }
          const deep = p.h - (from === 'planned' ? /** @type {number} */ (p.to) : /** @type {number} */ (level)); const d = deep * p.part; row.deepest = Math.max(row.deepest, Math.abs(deep)); row.min = Math.min(row.min, p.h); row.max = Math.max(row.max, p.h);
          if (d > 0) { row.cut += d; if (inPlot) inPlot.cut += d; } else { row.fill -= d; if (inPlot) inPlot.fill -= d; }
        }
        if (!known.length) { row.min = NaN; row.max = NaN; }
        out.push(row); await step();
      }
      const sum = (k) => out.reduce((s, x) => s + x[k], 0);
      return { planned: o.planned || null, areas: out, plots: plots.length ? plots.concat(outside.area > 0 ? [outside] : []) : [], total: { area: sum('area'), cut: sum('cut'), fill: sum('fill'), missing: sum('missing') } };
    }

    /** Whether a dataset may give a planned surface: heights as the ground, or a building model with its finished ground. @param {any} ds */
    const canPlan = (ds) => !!ds && !ds.trashed && (!!ground.kindOf(ds) || (ds.kind === 'model' && canGive(ds)));
    /** The planned surface's heights over a box. @param {any} ds @param {number[]} box [west, south, east, north] @returns {Promise<(ll: number[]) => number|null>} */
    async function plannedOf(ds, box) {
      if (ground.kindOf(ds)) return (await ground.groundOf(ds, box)).heightAt;
      const meter = await D.ensure(['kontrollera'], () => D.require('data/plan-meter'));
      const { groundAt } = meter.groundsOf(await meter.partsOf(ds.id), null);
      if (!groundAt) throw new Error(D.t('earthworks.err.planned', { name: ds.name }));
      return (ll) => { const p = geo.wgs84ToSweref(ll[0], ll[1]); return groundAt(p[0], p[1]); };
    }

    const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null); const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
    /**
     * The result as columns and rows with a geometry, one row per area and one per plot.
     * @param {Awaited<ReturnType<typeof compute>>} got @param {number|null} factor the dug ground's volume over its volume in the ground, or none
     */
    function tableOf(got, factor) {
      const t = D.t; const col = (name, type) => ({ name, type, label: t('earthworks.col.' + name) });
      const columns = [col('namn', 'text'), col('del', 'text'), col('niva_m', 'number'), col('area_m2', 'number'), col('schakt_m3', 'number'), col('fyllning_m3', 'number'), col('overskott_m3', 'number')]
        .concat(factor ? [col('svallfaktor', 'number'), col('schakt_los_m3', 'number')] : [], [col('mark_lagst_m', 'number'), col('mark_hogst_m', 'number'), col('utan_hojd_m2', 'number'), col('geometri', 'text')]);
      const geometry = (x) => (x ? JSON.stringify(x.polygons.length === 1 ? { type: 'Polygon', coordinates: x.polygons[0] } : { type: 'MultiPolygon', coordinates: x.polygons }) : null);
      const row = (x, part, of) => [x.name || t('earthworks.outside'), t('earthworks.part.' + part), part === 'area' ? r2(x.level) : null, r1(x.area), r1(x.cut), r1(x.fill), r1(x.cut - x.fill)]
        .concat(factor ? [factor, r1(x.cut * factor)] : [], [part === 'area' ? r2(x.min) : null, part === 'area' ? r2(x.max) : null, r1(x.missing), geometry(of)]);
      return { columns, rows: got.areas.map((x) => row(x, 'area', x.of)).concat(got.plots.map((x) => row(x, 'plot', x.plot))) };
    }
    /** The result kept as a dataset that is a map layer too. @param {Awaited<ReturnType<typeof compute>>} got @param {{name: string, factor: number|null, ground: string, from: string, read?: string[]}} o @returns {Promise<any>} its record */
    async function save(got, o) {
      const { columns, rows } = tableOf(got, o.factor);
      return datasets.create({ name: o.name, columns, rows, source: { kind: 'tool', tool: 'earthworks', read: o.read || [] }, importOptions: { crs: 'EPSG:4326' }, description: D.t('earthworks.description', { ground: o.ground, name: o.from }) + ' ' + D.t('earthworks.basis') });
    }

    /**
     * How deep to cut and fill, as a picture in Web Mercator: one colour for each way, stronger the deeper, clear at the level and
     * nothing outside the areas or where the ground has no height.
     * @param {Awaited<ReturnType<typeof compute>>} got @param {{heightAt: (ll: number[]) => number|null}} ground @param {{side?: number}} [o]
     * @returns {Promise<{blob: Blob, bounds: number[][], width: number, height: number, resolution: number, deepest: number, grid: number}>}
     */
    async function picture(got, ground, o = {}) {
      const areas = got.areas.filter((x) => Number.isFinite(x.min)); const [w, s, e, n] = boxOf(areas.map((x) => x.of));
      const R = 6378137; const merc = (lon, lat) => [(R * lon * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))];
      const [X0, Y0] = merc(w, s); const [X1, Y1] = merc(e, n); const side = o.side || SIDE; const long = Math.max(X1 - X0, Y1 - Y0);
      const width = Math.max(1, Math.round((side * (X1 - X0)) / long)); const height = Math.max(1, Math.round((side * (Y1 - Y0)) / long));
      const deepest = Math.max(0.01, ...areas.map((x) => x.deepest)); const paint = theme.d3Style().interpolateDiv;
      const canvas = Object.assign(document.createElement('canvas'), { width, height }); const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); const img = g.createImageData(width, height); const step = pacer();
      const boxes = areas.map((x) => boxOf([x.of]));
      // The scale's hundred colours, once.
      const colours = Array.from({ length: 101 }, (_x, i) => (/([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(paint(i / 100))) || ['', '88', '88', '88']).slice(1).map((v) => parseInt(v, 16)));
      for (let y = 0; y < height; y++) {
        const lat = ((2 * Math.atan(Math.exp((Y1 - ((y + 0.5) * (Y1 - Y0)) / height) / R)) - Math.PI / 2) * 180) / Math.PI;
        for (let x = 0; x < width; x++) {
          const p = [((X0 + ((x + 0.5) * (X1 - X0)) / width) / R) * (180 / Math.PI), lat];
          const at = areas.findIndex((a, i) => p[0] >= boxes[i][0] && p[0] <= boxes[i][2] && p[1] >= boxes[i][1] && p[1] <= boxes[i][3] && within(p, a.of));
          const h = at < 0 ? null : ground.heightAt(p);
          const to = h === null ? null : got.planned ? got.planned(p) : areas[at].level;
          if (h === null || to === null) continue;
          const v = Math.max(-1, Math.min(1, (h - to) / deepest)); const c = colours[Math.round((0.5 - v / 2) * 100)]; const k = (y * width + x) * 4;
          img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255;
        }
        await step();
      }
      g.putImageData(img, 0, 0);
      const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'));
      return { blob, bounds: [[n, w], [s, e]], width, height, resolution: (long / side) * Math.cos((((n + s) / 2) * Math.PI) / 180), deepest, grid: 3857 };
    }
    /** The picture kept as a raster dataset, to lay on a map. @param {any} pic @param {{name: string, ground: string, read?: string[]}} o @returns {Promise<any>} its record */
    async function savePicture(pic, o) {
      const raster = await D.ensure(['raster'], () => D.require('data/raster'));
      return raster.fromView(pic, { name: o.name, fileName: 'schakt-fyllning.png', preset: null, attribution: D.t('earthworks.picture.ground', { ground: o.ground }), description: D.t('earthworks.picture.colours', { depth: D.require('ui/i18n').formatNumber(pic.deepest, { maximumFractionDigits: 2 }) }), source: { kind: 'tool', tool: 'earthworks', read: o.read || [] } });
    }
    return { AREAS, canGive, canPlan, plannedOf, areasOf, compute, tableOf, save, picture, savePicture, boxOf };
  });
})();
