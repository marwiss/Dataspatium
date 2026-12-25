// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A table with geometry, a map layer or a plan as DXF (P-455): every row an object in the dataset's own projected system, or in SWEREF
 * 99 TM (the UTM zone of its middle outside Sweden) when the rows are in degrees, in metres or millimetres. Areas are closed
 * polylines, a hole one of its own; points are points. The layers follow a column when one is chosen (a detailed plan's object type)
 * and are otherwise one, named after the dataset. Of a plan, only the plan area's boundary can be written (P-437), on one layer of its own. A column's values can be written as texts at the objects (a plan's designations); all
 * values follow the object as extended data. The system's name and code open the file, where the app's own reader finds them again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/dxf-places', ['data/datasets', 'data/geo', 'io/dxf-write', 'data/measure'], (datasets, geo, writer, measure) => {
    /** The most layers a column gives; a column with more values is not one of layers. */
    const MOST_LAYERS = 250;
    /** The columns a plan's layers and texts come from when nothing is chosen. */
    const PLAN_LAYER = 'objekttyp'; const PLAN_TEXT = 'beteckning';
    /** The colours the layers get in turn (AutoCAD's index colours, readable on white and on black). */
    const COLOURS = [7, 1, 5, 3, 6, 30, 4, 34, 94, 174, 214, 8];

    /** The system degrees are written in: SWEREF 99 TM in Sweden, UTM zone 32 in Denmark, which its maps stand in as far as Bornholm, else the UTM zone (ETRS89, zones 32-35) (P-2200). @param {number} lon @param {number} lat */
    function systemFor(lon, lat) {
      if (measure.inSweden(lon, lat)) return '3006';
      if (lat > 54.5 && lat < 58 && lon > 7.5 && lon < 15.3) return '25832';
      if (lat < 50 || lat > 84 || lon < 4 || lon > 32) return '3857';
      return String(25800 + Math.min(35, Math.max(32, Math.floor((lon + 180) / 6) + 1)));
    }
    /** A place for an object's text: the middle of its largest ring when it is inside, else of the widest run across it; a line's middle point. */
    function middleOf(g) {
      const mid = (list) => { const i = (list.length - 1) / 2; const a = list[Math.floor(i)]; const b = list[Math.ceil(i)]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
      if (g.type === 'Point') return g.coordinates;
      if (g.type === 'MultiPoint') return g.coordinates[0];
      if (g.type === 'LineString') return mid(g.coordinates);
      if (g.type === 'MultiLineString') return g.coordinates[0] && mid(g.coordinates[0]);
      if (g.type === 'GeometryCollection') return (g.geometries || []).map(middleOf).find(Boolean);
      const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      let best = null; let most = -1;
      for (const rings of polygons) {
        const r = rings[0]; if (!r || r.length < 3) continue;
        let y0 = Infinity; let y1 = -Infinity;
        for (const p of r) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
        // The widest run across the area at half its height, holes taken out: always inside.
        const y = (y0 + y1) / 2 + (y1 - y0) * 1e-6; const at = [];
        for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > y) !== (ring[j][1] > y)) at.push(ring[i][0] + ((y - ring[i][1]) * (ring[j][0] - ring[i][0])) / (ring[j][1] - ring[i][1]));
        at.sort((a, b) => a - b);
        for (let i = 0; i + 1 < at.length; i += 2) if ((at[i + 1] - at[i]) * (y1 - y0) > most) { most = (at[i + 1] - at[i]) * (y1 - y0); best = [(at[i] + at[i + 1]) / 2, y]; }
      }
      return best;
    }
    /** The columns a layer or a text can come from: text columns that are not the geometry's. @param {any[]} cols @param {string} [geometry] */
    const choices = (cols, geometry) => cols.filter((c) => c.type === 'text' && c.name !== geometry && c.name !== 'geometry_type').map((c) => ({ value: c.name, label: c.label || c.name }));
    /** What is chosen when nothing has been: a plan's object types as layers and its designations as texts; a column named layer. @param {any} meta @param {Array<{value: string}>} list */
    function defaults(meta, list) {
      const has = (name) => list.some((c) => c.value === name);
      const layer = list.find((c) => /^(lager|layer)$/i.test(c.value));
      return { layer: layer ? layer.value : has(PLAN_LAYER) ? PLAN_LAYER : '', text: has(PLAN_LAYER) && has(PLAN_TEXT) ? PLAN_TEXT : '' };
    }

    /** A test of a plan's rows for the plan area's boundary, or null for columns that are no plan's. @param {any[]} cols */
    function boundaryOf(cols) {
      const typ = cols.findIndex((c) => c.name === PLAN_LAYER); const tema = cols.findIndex((c) => c.name === 'tema');
      return typ < 0 && tema < 0 ? null : (row) => row[typ] === 'planomrade' || row[tema] === 'plangeometri';
    }
    /** Whether a dataset is a plan with its boundary. @param {string} id @returns {Promise<boolean>} */
    async function hasBoundary(id) {
      const meta = await datasets.get(id); const is = meta && meta.kind === 'plan' ? boundaryOf(await datasets.columns(id)) : null;
      return !!is && (await datasets.allRows(id)).some(is);
    }

    /**
     * @param {string} id the dataset @param {{units?: 'mm'|'m', layer?: string, text?: string, objects?: 'all'|'boundary'}} [options] the unit (metres
     *   unless millimetres are asked for), the column of the layers and of the texts ('' for none; left out, the dataset's own), and
     *   'boundary' for only a plan's area, on one layer without texts
     * @returns {Promise<{bytes: Uint8Array, entities: number, layers: string[], bounds: number[], crs: string, without: number}>}
     */
    async function toDxf(id, options = {}) {
      const source = await D.require('io/export').geometrySource(id);
      if (!source) throw new Error(D.t('export.err.nogeometry'));
      const meta = await datasets.get(id); const cols = await datasets.columns(id);
      const at = (name) => cols.findIndex((c) => c.name === name);
      const own = defaults(meta, choices(cols, source.column));
      const only = options.objects === 'boundary' ? boundaryOf(cols) : null;
      if (options.objects === 'boundary') options = Object.assign({}, options, { layer: '', text: '' });
      const layerAt = at(options.layer === undefined ? own.layer : options.layer); const textAt = at(options.text === undefined ? own.text : options.text);
      const values = cols.map((c, i) => [c.label || c.name, i]).filter(([, i]) => cols[i].name !== source.column && cols[i].name !== 'geometry_type');
      const list = []; let without = 0; let degrees = 0;
      for (const row of await datasets.allRows(id)) {
        if (only && !only(row)) continue;
        let g = null;
        if (source.column) g = geo.parseGeometry(row[at(source.column)]);
        else if (typeof row[at(source.lon)] === 'number' && typeof row[at(source.lat)] === 'number') g = { type: 'Point', coordinates: [row[at(source.lon)], row[at(source.lat)]] };
        if (!g || !g.type) { without++; continue; }
        const first = g.type === 'GeometryCollection' ? g.geometries || [] : [g];
        const flat = !geo.isProjected(first);
        if (flat) degrees++;
        list.push({ g, flat, row });
      }
      // The dataset's own system when its rows are in one; metres without a system are SWEREF 99 TM, as everywhere in the app.
      const named = geo.crsOfMeta(meta); let crs = named && geo.crsCode(named) ? String(geo.crsCode(named)) : '3006';
      if (degrees * 2 > list.length || crs === '4326' || crs === '4258') {
        const b = geo.bounds(list.filter((x) => x.flat).map((x) => x.g));
        if (b) crs = systemFor((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
      }
      const label = geo.crsLabel('EPSG:' + crs) || 'EPSG';
      const dxf = writer.create({ unit: options.units === 'mm' ? 'mm' : 'm', comments: [writer.crsComment(label, crs), meta ? meta.name : ''] });
      const k = dxf.perMetre; const base = only ? D.t('export.dxf.boundary.layer') : meta ? meta.name : 'data';
      const names = new Map(); if (layerAt >= 0) for (const x of list) names.set(String(x.row[layerAt] ?? '').trim(), 0);
      const byColumn = layerAt >= 0 && names.size <= MOST_LAYERS;
      let drawn = 0; const words = []; const seen = [Infinity, Infinity, -Infinity, -Infinity];
      for (let n = 0; n < list.length; n++) {
        const x = list[n];
        const g = x.flat ? geo.mapCoordinates(x.g, (c) => { const p = geo.fromWgs84(c[0], c[1], crs); return p ? p.concat(c.slice(2, 3)) : [NaN, NaN]; }) : x.g;
        const name = (byColumn && String(x.row[layerAt] ?? '').trim()) || base;
        if (!names.get(name)) { names.set(name, 1); dxf.layer(name, COLOURS[(dxf.layerCount() - 1) % COLOURS.length]); }
        const p = { layer: name, values: values.map(([label2, i]) => /** @type {[string, any]} */ ([label2, x.row[i]])) };
        if (!into(dxf, g, p, k)) { without++; continue; }
        drawn++;
        const b = geo.bounds([g]);
        if (b) { seen[0] = Math.min(seen[0], b.minX); seen[1] = Math.min(seen[1], b.minY); seen[2] = Math.max(seen[2], b.maxX); seen[3] = Math.max(seen[3], b.maxY); }
        const s = textAt >= 0 ? String(x.row[textAt] ?? '').trim() : '';
        const c = s ? middleOf(g) : null;
        if (c) words.push({ s: s.slice(0, 200), c, name, point: /Point$/.test(g.type) });
        if (n % 2000 === 1999) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (!drawn) throw new Error(D.t('export.err.nogeometry'));
      // Texts sized for the whole drawing on an A3 sheet: about 2 mm there.
      const height = Math.max(0.1, Number((Math.max(seen[2] - seen[0], seen[3] - seen[1]) / 200).toPrecision(1)));
      for (const w of words) dxf.text([(w.c[0] + (w.point ? height : 0)) * k, w.c[1] * k], w.s, { layer: `${w.name}_TEXT`, height: height * k, align: w.point ? 0 : 1, valign: 2 });
      return Object.assign(dxf.finish(), { crs, without });
    }
    /** A geometry's objects; false when it has none that can be drawn. */
    function into(dxf, g, p, k) {
      const ok = (c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]);
      const line = (list, closed) => {
        const pts = (list || []).filter(ok);
        if (closed && pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
        if (pts.length < (closed ? 3 : 2)) return false;
        const z = pts[0][2];
        dxf.polyline(pts.map((c) => [c[0] * k, c[1] * k]), Object.assign({ closed }, p, typeof z === 'number' && pts.every((c) => c[2] === z) ? { z: z * k } : {}));
        return true;
      };
      const each = (list, fn) => (list || []).map(fn).some(Boolean);
      switch (g && g.type) {
        case 'Point': if (!ok(g.coordinates)) return false; dxf.point(g.coordinates.map((v) => (Number(v) || 0) * k), p); return true;
        case 'MultiPoint': return each(g.coordinates, (c) => into(dxf, { type: 'Point', coordinates: c }, p, k));
        case 'LineString': return line(g.coordinates, false);
        case 'MultiLineString': return each(g.coordinates, (l) => line(l, false));
        case 'Polygon': return each(g.coordinates, (r) => line(r, true));
        case 'MultiPolygon': return each(g.coordinates, (q) => each(q, (r) => line(r, true)));
        case 'GeometryCollection': return each(g.geometries, (x) => into(dxf, x, p, k));
        default: return false;
      }
    }
    /** The file, with what to say about the rows it lacks. @param {string} id @param {any} [options] @returns {Promise<Blob|{blob: Blob, note: string}>} */
    async function toBlob(id, options) {
      const made = await toDxf(id, options);
      const blob = await D.require('platform/turns').blob(made.bytes, 'image/vnd.dxf');
      return made.without ? { blob, note: D.t('export.note.places', { n: made.without }) } : blob;
    }

    return { toDxf, toBlob, hasBoundary, choices, defaults, middleOf, systemFor };
  });
})();
