// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DXF drawing with a coordinate system as geodata (P-455): every object that is drawn becomes a row of a table with its geometry in
 * metres in the system chosen, so that the map shows it and it leaves as GeoJSON or GeoPackage. Lines, arcs and open polylines are
 * lines, closed ones and hatches areas (a hatch's islands are holes), points and texts points with the text beside; a block or a
 * dimension is all its lines. The shapes are those of the drawing the app made when it read the file (`ritning.svg`), after blocks and
 * curves. Coordinates outside the system's area are refused rather than put in the wrong place. The drawing's dataset is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/dxf-geo', ['data/datasets', 'data/dataset-files', 'data/geo'], (datasets, dsFiles, geo) => {
    /** Metres in a unit of the drawing, as the reader names them ($INSUNITS). */
    const METRES = { mm: 0.001, cm: 0.01, dm: 0.1, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144 };
    const COLUMNS = [{ name: 'objekt', type: 'integer' }, { name: 'typ', type: 'text' }, { name: 'lager', type: 'text' }, { name: 'farg', type: 'text' }, { name: 'text', type: 'text' }, { name: 'geometry', type: 'text' }, { name: 'geometry_type', type: 'text' }];
    /** Where the systems of the app are used: the Nordic countries with Iceland, Greenland's east and the Baltic (degrees). */
    const AREA = { lon: [-35, 45], lat: [50, 85] };

    /** The rings and lines of an SVG path of M, L and Z, y turned up again. @param {string} d @returns {Array<{points: number[][], closed: boolean}>} */
    function partsOf(d) {
      return d.split('M').filter(Boolean).map((s) => {
        const closed = s.endsWith('Z');
        const points = (closed ? s.slice(0, -1) : s).split('L').map((p) => { const [x, y] = p.split(' '); return [Number(x), -Number(y) || 0]; }).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
        return { points, closed };
      }).filter((p) => p.points.length > 1);
    }
    const areaOf = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
    const inside = (p, r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
    /** A ring as GeoJSON has it: its first point again at the end, turned as asked. */
    const ringOf = (r, left) => { const q = (areaOf(r) > 0) === left ? r.slice() : r.slice().reverse(); return q.concat([q[0]]); };
    /** The most loops of one hatch whose nesting is sorted out; more than so become areas each. */
    const MOST_LOOPS = 500;
    /** Closed loops as areas: a loop inside an odd number of the others is a hole in the smallest that holds it. */
    function areasOf(loops) {
      const list = loops.filter((r) => r.length > 2 && Math.abs(areaOf(r)) > 0).map((r) => ({ r, size: Math.abs(areaOf(r)), holes: [] })).sort((a, b) => b.size - a.size);
      const outer = [];
      list.forEach((x, i) => {
        const around = list.length > MOST_LOOPS ? [] : list.slice(0, i).filter((o) => inside(x.r[0], o.r));
        if (around.length % 2) around[around.length - 1].holes.push(x.r); else outer.push(x);
      });
      return outer.map((x) => [ringOf(x.r, true)].concat(x.holes.map((r) => ringOf(r, false))));
    }

    /**
     * The geometry of every drawn object, by its number.
     * @param {string} svg the drawing as data/dxf writes it @returns {Map<number, {parts: Array<{points: number[][], closed: boolean}>, points: number[][]}>}
     */
    function shapesOf(svg) {
      const out = new Map();
      for (const chunk of String(svg).split('<g data-id="').slice(1)) {
        const id = parseInt(chunk, 10);
        if (!Number.isFinite(id)) continue;
        const parts = []; const points = [];
        for (const m of chunk.matchAll(/<path d="([MLZ0-9. -]*)"/g)) for (const p of partsOf(m[1])) parts.push(p);
        for (const m of chunk.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)"/g)) points.push([Number(m[1]), -Number(m[2]) || 0]);
        if (parts.length || points.length) out.set(id, { parts, points });
      }
      return out;
    }
    /** An object's GeoJSON geometry in the drawing's coordinates. @param {string} kind the object's DXF type @param {any} shape shapesOf's @param {number[]|null} at its own point (a text's) */
    function geometryOf(kind, shape, at) {
      if (kind === 'TEXT' || kind === 'MTEXT') return at ? { type: 'Point', coordinates: at } : null;
      if (!shape) return null;
      if (shape.points.length && !shape.parts.length) return shape.points.length === 1 ? { type: 'Point', coordinates: shape.points[0] } : { type: 'MultiPoint', coordinates: shape.points };
      if (kind === 'HATCH' || (shape.parts.length === 1 && shape.parts[0].closed)) {
        const areas = areasOf(shape.parts.map((p) => p.points));
        if (areas.length) return areas.length === 1 ? { type: 'Polygon', coordinates: areas[0] } : { type: 'MultiPolygon', coordinates: areas };
      }
      const lines = shape.parts.map((p) => (p.closed ? p.points.concat([p.points[0]]) : p.points));
      return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
    }
    const scaled = (g, k) => geo.mapCoordinates(g, (c) => [Math.round(c[0] * k * 1e4) / 1e4, Math.round(c[1] * k * 1e4) / 1e4]);

    /**
     * What the drawing says of its place: the unit and the coordinate system the file names, and the system its coordinates fit when it
     * names none (SWEREF 99 TM when they lie in Sweden), or ''. A unit that puts them elsewhere gives way to metres or millimetres that
     * do not: QGIS writes inches whatever the drawing is in.
     * @param {any} facts the dataset's `model` @returns {{unit: string, crs: string}}
     */
    function guess(facts) {
      const place = (facts && facts.place) || null;
      if (place && METRES[place.units] && place.crs) return { unit: place.units, crs: String(geo.crsCode(place.crs)) };
      const said = METRES[facts && facts.units] ? facts.units : '';
      const named = facts && facts.crs && geo.knownCrs(facts.crs) ? String(geo.crsCode(facts.crs)) : '';
      const unit = [(place && place.units) || said, 'm', 'mm'].find((u) => u && fits(facts && facts.bounds, METRES[u], named || '3006'));
      return { unit: unit || said, crs: named || (unit ? '3006' : '') };
    }
    /** Whether a drawing's box lies where the system is used. @param {number[]|undefined} b @param {number} k metres in its unit @param {string} crs */
    function fits(b, k, crs) {
      if (!Array.isArray(b) || b.length !== 4) return false;
      return [[b[0], b[1]], [b[2], b[3]]].every((p) => {
        const g = { type: 'Point', coordinates: [p[0] * k, p[1] * k] };
        const w = geo.isProjected([g]) ? geo.toWgs84(g, 'EPSG:' + crs) : null;
        return !!w && w.coordinates[0] >= AREA.lon[0] && w.coordinates[0] <= AREA.lon[1] && w.coordinates[1] >= AREA.lat[0] && w.coordinates[1] <= AREA.lat[1];
      });
    }

    /** Why a drawing cannot lie in a system with a unit, as a sentence, or ''. @param {any} facts the dataset's `model` @param {{crs: string, unit: string}} o @returns {string} */
    function misfit(facts, o) {
      const k = METRES[o.unit]; const b = facts.bounds;
      if (!k || !geo.knownCrs('EPSG:' + o.crs)) return D.t('dxf.geo.err.choice');
      const turned = !!(facts.place && facts.place.swapped);
      return fits(turned && Array.isArray(b) ? [b[1], b[0], b[3], b[2]] : b, k, o.crs) ? '' : D.t('dxf.geo.err.outside', { crs: geo.crsLabel('EPSG:' + o.crs) });
    }

    /**
     * A drawing's objects as a new dataset with geometry.
     * @param {string} id the drawing's dataset @param {{crs: string, unit: string, name?: string, without?: Set<string>}} o crs the EPSG code of its
     *   system, unit the drawing's, without the layers to leave out
     * @returns {Promise<any>} the new dataset's meta
     */
    async function toPlaces(id, o) {
      const meta = await datasets.get(id);
      const facts = (meta && meta.model) || {};
      const k = METRES[o.unit];
      const wrong = facts.format === 'dxf' ? misfit(facts, o) : D.t('dxf.geo.err.choice');
      if (wrong) throw new Error(wrong);
      const turned = !!(facts.place && facts.place.swapped);
      const picture = await dsFiles.read(id, 'ritning.svg', 'preview');
      if (!picture) throw new Error(D.t('model.err.nofile'));
      // The layouts come last in the picture; their sheets lie nowhere on the map.
      const [svg, ...sheets] = new TextDecoder().decode(picture.bytes).split('<g data-layout=');
      const shapes = shapesOf(svg); const onSheet = new Set(sheets.flatMap((x) => Array.from(shapesOf(x).keys())));
      const cols = await datasets.columns(id);
      const at = Object.fromEntries(cols.map((c, i) => [c.name, i]));
      const rows = [];
      for (const r of await datasets.allRows(id)) {
        if (onSheet.has(r[at.id]) || (o.without && o.without.has(r[at.lager]))) continue;
        if (r[at.typ] === 'XLINE' || r[at.typ] === 'RAY') continue;  // a construction line has no end to lie on the map
        const own = typeof r[at.x] === 'number' && typeof r[at.y] === 'number' ? [r[at.x], r[at.y]] : null;
        const g = geometryOf(r[at.typ], shapes.get(r[at.id]), own);
        if (g) rows.push([r[at.id], r[at.typ], r[at.lager], r[at.farg], r[at.text], JSON.stringify(scaled(turned ? geo.mapCoordinates(g, (c) => [c[1], c[0]]) : g, k)), g.type]);
      }
      if (!rows.length) throw new Error(D.t('export.err.nogeometry'));
      const name = o.name || D.t('dxf.geo.name', { name: meta.name });
      const handle = await datasets.createEmpty({ name, columns: COLUMNS, folder: meta.folder, source: { kind: 'derived', from: id, op: 'dxf_geo' }, importOptions: { crs: 'EPSG:' + o.crs } });
      try {
        for (let i = 0; i < rows.length; i += 5000) await datasets.appendImportRows(handle, rows.slice(i, i + 5000));
        return await datasets.finishImport(handle);
      } catch (err) { await datasets.abortImport(handle); throw err; }
    }

    return { METRES, shapesOf, geometryOf, areasOf, guess, fits, misfit, toPlaces };
  });
})();
