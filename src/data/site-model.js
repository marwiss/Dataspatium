// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Platsmodellen ur kartan (PLAN 17 h item 8, B-202 = F626 c): an area marked on the map becomes the steps of a site model. The
 * area (a ring in WGS 84) gives its size, the terrain points it would take at a cell of 1, 2 or 5 m against the core's limits, and
 * the coordinate system of the place: the local SWEREF 99 zone its municipality uses (data/plan-new, P-1448, P-1449; without one the zone whose
 * central meridian is nearest), with RH 2000 heights as one
 * compound code (EPSG:5846 to 5857 for the zones 12 00 to 23 15). The model's origin is the area's middle rounded to whole metres in
 * that zone, its X axis along grid east (rotation 0), and its zero the ground's height there rounded to whole metres. The terrain
 * model's heights (api/heights `grid`, in SWEREF 99 TM) are clipped to the area and carried into the project (data/terrain-source
 * gridArgs); `stepsOf` gives set_site and create_terrain for a new model, `terrainInto` create_terrain for a model already placed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-model', ['data/geo', 'data/terrain-source', 'data/plan-underlay', 'data/plan-new'], (geo, terrainSource, planUnderlay, planNew) => {
    /** The cells offered, in metres. */
    const CELLS = [1, 2, 5];
    /** The largest cell offered when none of those is enough: coarser than this the area is to be smaller. Metres. */
    const COARSEST = 25;
    /** The local zones of SWEREF 99 (EPSG:3007 to 3018). */
    const ZONES = Object.keys(geo.SWEREF_ZONES).map(Number).filter((c) => c >= 3007 && c <= 3018);
    /** The most points a terrain may have (the core's max_terrain_points). */
    const most = () => (D.has('ai/model-ops') ? Number(D.require('ai/model-ops').LIMITS.max_terrain_points) || 100000 : 100000);
    /** The most cells on a side of the terrain model's grid (api/heights MAX_SIDE). */
    const maxSide = () => (D.has('api/heights') ? Number(D.require('api/heights').MAX_SIDE) || 400 : 400);
    /** An error the person can act on: its text key and values. @param {string} key @param {Record<string, any>} [params] */
    const fail = (key, params = {}) => Object.assign(new Error(D.t(key, params)), { key, params });

    /** The local zone of SWEREF 99 whose central meridian is nearest a longitude. @param {number} lon @returns {number} */
    function zoneOf(lon) {
      let best = ZONES[0]; let gap = Infinity;
      for (const code of ZONES) { const d = Math.abs(geo.SWEREF_ZONES[code].lon0 - lon); if (d < gap - 1e-9) { gap = d; best = code; } }
      return best;
    }
    /** The compound code of a SWEREF 99 plan code with RH 2000: 3006 → 5845, 3007–3018 → 5846–5857. @param {number} code */
    const compoundOf = (code) => (code === 3006 ? 5845 : code >= 3007 && code <= 3018 ? code + 2839 : null);

    /** A ring in WGS 84 ([lon, lat]) in SWEREF 99 TM, without its closing point. @param {number[][]} ring @returns {number[][]} */
    function ringTM(ring) {
      const pts = (ring || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => geo.wgs84ToSweref(p[0], p[1]));
      if (pts.length > 1 && Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 1e-6 && Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-6) pts.pop();
      return pts;
    }
    /** The area of a ring in square metres (its points in metres). @param {number[][]} pts */
    function areaOf(pts) {
      let a = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i]; const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
      return Math.abs(a) / 2;
    }
    /** Whether a point lies inside a ring (even-odd). As data/geo's inRing, without a point made for each call: a grid asks it for every cell. @param {number} x @param {number} y @param {number[][]} ring */
    function inRing(x, y, ring) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }

    /**
     * What an area marked on the map gives: its ring in SWEREF 99 TM, its area, the terrain points it takes at the cell (the area
     * over the cell's square; the cell grows when a side of the box would have more than the grid's MAX_SIDE cells), the most a
     * terrain may have and the cell that would do, the zone and its compound code, the origin in the zone rounded to whole metres
     * with its latitude and longitude, and the box in WGS 84 that the heights are read for. Null for fewer than three points.
     * @param {number[][]} ring [lon, lat] @param {number} cell metres @param {string} [kommunkod] the municipality's code when it is known: its zone
     */
    function planOf(ring, cell, kommunkod) {
      const tm = ringTM(ring);
      if (tm.length < 3) return null;
      const area = areaOf(tm);
      if (!(area > 0)) return null;
      const xs = tm.map((p) => p[0]); const ys = tm.map((p) => p[1]);
      const x0 = Math.min(...xs); const x1 = Math.max(...xs); const y0 = Math.min(...ys); const y1 = Math.max(...ys);
      const asked = CELLS.includes(Number(cell)) ? Number(cell) : Math.max(0.5, Number(cell) || 1);
      const side = maxSide();
      const used = Math.round(Math.max(asked, (x1 - x0) / side, (y1 - y0) / side) * 1000) / 1000;
      const points = Math.round(area / (used * used));
      const limit = most();
      // The smallest cell of those offered (or a larger one) under nine tenths of the limit.
      const need = Math.sqrt(area / (limit * 0.9));
      const fits = CELLS.find((c) => c >= need) || Math.ceil(need);
      const [lon, lat] = geo.swerefToWgs84((x0 + x1) / 2, (y0 + y1) / 2, 3006);
      const own = planNew.zoneOf(String(kommunkod || '')); const zone = own || zoneOf(lon);
      const code = /** @type {number} */ (compoundOf(zone));
      const at = geo.wgs84ToSweref(lon, lat, zone);
      const eastings = Math.round(at[0]); const northings = Math.round(at[1]);
      const [olon, olat] = geo.swerefToWgs84(eastings, northings, zone);
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((c) => geo.swerefToWgs84(c[0], c[1], 3006));
      const box = [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1])), Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))];
      return { ring: tm, area, cell: asked, used, points, most: limit, over: points > limit, fits, zone, municipal: !!own, code, crs: 'EPSG:' + code,
        eastings, northings, latitude: Math.round(olat * 1e8) / 1e8, longitude: Math.round(olon * 1e8) / 1e8, box, width: x1 - x0, depth: y1 - y0 };
    }

    /** The project's place of a plan: its origin in the zone, no turn, `z0` its zero above the sea (as data/plan-check placementOf). */
    function placeOf(plan, z0) {
      const toTM = (x, y) => { const ll = geo.swerefToWgs84(plan.eastings + x, plan.northings + y, plan.zone); return geo.wgs84ToSweref(ll[0], ll[1]); };
      return { from: 'map', crs: 'EPSG:' + plan.zone, toTM, z0 };
    }
    /**
     * How far an area lies from a model's origin, in metres (0 inside its box). Null when the origin is not in Sweden's part of
     * SWEREF 99 TM: a model may have its coordinates far from its origin, and then the origin says nothing.
     * @param {{toTM: (x: number, y: number) => number[]}|null} place @param {any} plan @returns {number|null}
     */
    function distanceTo(place, plan) {
      const at = place && place.toTM(0, 0);
      if (!at || !plan || !(at[0] > 2e5 && at[0] < 1e6 && at[1] > 6e6 && at[1] < 7.8e6)) return null;
      const xs = plan.ring.map((p) => p[0]); const ys = plan.ring.map((p) => p[1]);
      const out = (v, list) => Math.max(Math.min(...list) - v, v - Math.max(...list), 0);
      return Math.hypot(out(at[0], xs), out(at[1], ys));
    }
    /** SWEREF 99 TM into the plan's project. @param {any} plan @returns {(e: number, n: number) => number[]} */
    function fromTMOf(plan) {
      return (e, n) => { const ll = geo.swerefToWgs84(e, n, 3006); const p = geo.wgs84ToSweref(ll[0], ll[1], plan.zone); return [p[0] - plan.eastings, p[1] - plan.northings]; };
    }

    /**
     * The terrain model's grid with no height outside the ring: each cell whose middle lies outside is NaN.
     * @param {{z: ArrayLike<number>, nx: number, ny: number, x0: number, y1: number, cell: number}} g @param {number[][]} ring SWEREF 99 TM
     */
    function clip(g, ring) {
      const z = Float64Array.from(g.z);
      for (let j = 0; j < g.ny; j++) {
        const y = g.y1 - (j + 0.5) * g.cell;
        for (let i = 0; i < g.nx; i++) if (!inRing(g.x0 + (i + 0.5) * g.cell, y, ring)) z[j * g.nx + i] = NaN;
      }
      return Object.assign({}, g, { z });
    }
    /** The ground's height at a point of SWEREF 99 TM: its cell's, else the lowest in the grid; null when there is none. */
    function heightAt(g, e, n) {
      const i = Math.floor((e - g.x0) / g.cell); const j = Math.floor((g.y1 - n) / g.cell);
      const v = i >= 0 && j >= 0 && i < g.nx && j < g.ny ? Number(g.z[j * g.nx + i]) : NaN;
      if (Number.isFinite(v)) return v;
      let low = Infinity;
      for (let k = 0; k < g.z.length; k++) { const w = Number(g.z[k]); if (Number.isFinite(w) && w < low) low = w; }
      return Number.isFinite(low) ? low : null;
    }
    /** A terrain's points as create_terrain counts them: a grid's nodes, or its points. */
    const countOf = (args) => (args.grid ? args.grid.rows.length * args.grid.rows[0].length : args.points.length);

    /** create_terrain's arguments of a clipped grid, or the error the person can act on. */
    function terrainArgs(g, ring, place, fromTM, name) {
      const args = terrainSource.gridArgs(clip(g, ring), place, fromTM);
      if (!args) throw fail('sitemodel.err.noheights');
      const n = countOf(args);
      const limit = most();
      if (n > limit) throw fail('sitemodel.err.many', { n, most: limit });
      return Object.assign(args, { name: name || null });
    }

    /**
     * The steps of a new site model from the terrain model's grid over a plan: set_site (the map conversion in the compound code,
     * the origin and the rotation 0, the zero the ground's height at the origin rounded to whole metres) and create_terrain over the
     * area. Throws an error with its key when no height came or the terrain would be too large.
     * @param {any} g api/heights grid @param {any} plan planOf's @param {{terrain?: string|null, site?: string|null}} [names]
     * @returns {{steps: Array<{tool: string, args: any}>, elevation: number}}
     */
    function stepsOf(g, plan, names = {}) {
      const o = geo.wgs84ToSweref(plan.longitude, plan.latitude);
      const h = heightAt(clip(g, plan.ring), o[0], o[1]);
      if (h === null) throw fail('sitemodel.err.noheights');
      const elevation = Math.round(h);
      const terrain = terrainArgs(g, plan.ring, placeOf(plan, elevation), fromTMOf(plan), names.terrain);
      const site = { latitude: plan.latitude, longitude: plan.longitude, elevation, crs: plan.crs, eastings: plan.eastings, northings: plan.northings, rotation: 0, site_name: names.site || null, vertical_datum: null };
      return { steps: [{ tool: 'set_site', args: site }, { tool: 'create_terrain', args: terrain }], elevation };
    }
    /**
     * create_terrain for a model already placed on the map (data/plan-check placementOf with from 'map'): the grid clipped to the
     * area and carried into the model by its map conversion, its heights less the conversion's. Throws as stepsOf.
     * @param {any} g @param {any} plan @param {{toTM: (x: number, y: number) => number[], z0?: number|null}} place @param {string|null} [name]
     * @returns {Array<{tool: string, args: any}>}
     */
    function terrainInto(g, plan, place, name) {
      const fromTM = planUnderlay.fromTMOf(place);
      if (!fromTM) throw fail('sitemodel.err.noconversion');
      return [{ tool: 'create_terrain', args: terrainArgs(g, plan.ring, place, fromTM, name) }];
    }

    /**
     * The municipality at a point, from the boundaries that ship with the app (nothing is fetched); null when none covers it.
     * @param {number} lon @param {number} lat @returns {Promise<{name: string, code: string}|null>}
     */
    async function municipalityAt(lon, lat) {
      try {
        const list = await D.require('data/boundaries').features('kommuner');
        const hits = (g) => {
          const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
          return polys.some((rings) => rings.length && inRing(lon, lat, rings[0]) && !rings.slice(1).some((r) => inRing(lon, lat, r)));
        };
        const hit = list.find((f) => f.geometry && hits(f.geometry));
        return hit ? { name: String(hit.name || ''), code: String(hit.code || '') } : null;
      } catch (err) { D.log('site-model', 'municipality', err); return null; }
    }

    return { CELLS, COARSEST, ZONES, distanceTo, zoneOf, compoundOf, ringTM, areaOf, inRing, planOf, placeOf, fromTMOf, clip, heightAt, stepsOf, terrainInto, municipalityAt };
  });
})();
