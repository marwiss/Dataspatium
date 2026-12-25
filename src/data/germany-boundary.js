// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The *Baugrundstück* a building stands on in Germany and how far each facade has to its edge, square to the wall as the building acts
 * measure an *Abstandsfläche* (HBO § 6 (4), P-2737). The parcels (*Flurstücke*) and the land use come from the state's own open service
 * (api/de-parcels), which does not say how accurate its lines are.
 * - `plotOf`: every Flurstück the building stands on, taken together as one Baugrundstück, with the edge that is left when their common
 *   lines are taken away. Whether they are one Baugrundstück in the law's sense, or more belong to it, is for a person.
 * - `measure`: per facade the shortest distance from its plane to the edge within the facade's own width, and what lies on the other side:
 *   traffic, green or water areas may take the Abstandsfläche to their middle when they are public (§ 6 (2)), which the service does not say.
 * Pure; coordinates in SWEREF 99 TM as data/plan-check has them. So far from that grid's middle its metres are too long, by 2 per mille in
 * Hesse, so every length is divided by the grid's own scale at the place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/germany-boundary', ['data/geo', 'data/plan-check'], (geo, planCheck) => {
    /** Land use on which an Abstandsfläche may lie when the area is public, by the service's own words. */
    const OPEN = /verkehr|stra(ß|ss)e|\bweg|platz|grünanlage|park|gewässer|fluss|bach|hafen|\bsee\b/i;
    /** How far beyond the edge the neighbour's land is read, and how near an edge's middle another parcel lies to share it. */
    const BESIDE = 0.4;
    const NEXT = 0.1;
    const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    const polygonsOf = (/** @type {any} */ g) => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
    const inside = (/** @type {number[]} */ p, /** @type {number[][][]} */ rings) => rings.length > 0 && geo.inRing(p, rings[0]) && !rings.slice(1).some((r) => geo.inRing(p, r));
    /** The grid's scale in SWEREF 99 TM at an easting: 0.9996 in the middle, more to the sides. @param {number} e */
    const scaleAt = (e) => { const x = (e - 500000) / (0.9996 * 6383000); return 0.9996 * (1 + (x * x) / 2); };

    /**
     * The service's features as parcels and land use, moved to SWEREF 99 TM. @param {any[]} features io/importers/gml features in EPSG:25832
     * @returns {{parcels: Array<{id: string, label: string, area: number|null, polygons: number[][][][]}>, uses: Array<{word: string, open: boolean, polygons: number[][][][]}>}}
     */
    function read(features) {
      const zone = geo.TM_ZONES[25832];
      const moved = (/** @type {number[]} */ p) => { const w = geo.tmToWgs84(p[0], p[1], zone); return geo.wgs84ToSweref(w[0], w[1]); };
      const parcels = []; const uses = []; const seen = new Set();
      for (const f of features || []) {
        const p = f.props || {}; const id = String(f.id || p.oid || '');
        if (id && seen.has(id)) continue;
        seen.add(id);
        const polygons = polygonsOf(f.geometry).map((/** @type {any} */ rings) => rings.map((/** @type {any} */ ring) => ring.map(moved)));
        if (!polygons.length) continue;
        if (/flurstueck$/i.test(f.type)) {
          const no = [p.flstnrzae, p.flstnrnen].filter((x) => x !== undefined && x !== null && String(x)).join('/'); const area = Number(p.flaeche);
          parcels.push({ id, label: [p.gemarkung, p.flur ? 'Flur ' + p.flur : '', no].filter(Boolean).join(', '), area: area > 0 ? area : null, polygons });
        } else if (/nutzung$/i.test(f.type)) { const word = [p.nutzart, p.bez].filter(Boolean).join(', '); uses.push({ word, open: OPEN.test(word), polygons }); }
      }
      return { parcels, uses };
    }

    /**
     * The parcels the building stands on and their common edge. @param {number[][]} outline @param {number[][]} samples points of the building
     * @param {ReturnType<typeof read>} data @returns {{parcels: any[], edge: Array<[number[], number[]]>, outside: number}} `outside`: the share of the points in no parcel
     */
    function plotOf(outline, samples, data) {
      const points = (samples && samples.length ? samples : outline) || []; const hits = data.parcels.map(() => 0); let out = 0;
      for (const p of points) { const i = data.parcels.findIndex((x) => x.polygons.some((rings) => inside(p, rings))); if (i < 0) out++; else hits[i]++; }
      // A sliver of the measuring grid over a line makes no parcel the building's own.
      const parcels = data.parcels.filter((_x, i) => hits[i] > Math.max(0, points.length * 0.01));
      const edge = /** @type {Array<[number[], number[]]>} */ ([]);
      for (const own of parcels) for (const rings of own.polygons) for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) {
        const [a, b] = [ring[i], ring[i + 1]]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(len > 1e-6)) continue;
        const n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len]; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        // A line with the building's own land on both sides is no edge of the plot.
        const both = [1, -1].every((s) => parcels.some((x) => x.polygons.some((/** @type {any} */ r) => inside([mid[0] + s * n[0] * NEXT, mid[1] + s * n[1] * NEXT], r))));
        if (!both) edge.push([a, b]);
      }
      return { parcels, edge, outside: points.length ? out / points.length : 1 };
    }

    /**
     * How far a facade has to the edge, square to it and within its own width, or null when no edge lies in front of it.
     * @param {{from: number[], to: number[], out: number[]}} f @param {Array<[number[], number[]]>} edge @returns {{distance: number, at: number[]}|null}
     */
    function straight(f, edge) {
      const len = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]); if (!(len > 0)) return null;
      const u = [(f.to[0] - f.from[0]) / len, (f.to[1] - f.from[1]) / len];
      const n = Math.abs(u[0] * f.out[0] + u[1] * f.out[1]) < 0.1 ? (u[1] * f.out[0] - u[0] * f.out[1] >= 0 ? [u[1], -u[0]] : [-u[1], u[0]]) : f.out;
      const local = (/** @type {number[]} */ p) => { const d = [p[0] - f.from[0], p[1] - f.from[1]]; return [d[0] * u[0] + d[1] * u[1], d[0] * n[0] + d[1] * n[1]]; };
      let best = /** @type {{distance: number, at: number[]}|null} */ (null);
      for (const [a, b] of edge) {
        const p = local(a); const q = local(b); const dt = q[0] - p[0];
        let s0 = 0; let s1 = 1;
        if (Math.abs(dt) < 1e-9) { if (p[0] <= 1e-6 || p[0] >= len - 1e-6) continue; } else {
          const x = (0 - p[0]) / dt; const y = (len - p[0]) / dt; s0 = Math.max(0, Math.min(x, y)); s1 = Math.min(1, Math.max(x, y));
          if (s1 - s0 <= 1e-9) continue;
        }
        const depth = (/** @type {number} */ s) => p[1] + s * (q[1] - p[1]); const [d0, d1] = [depth(s0), depth(s1)];
        // An edge that passes through the wall is met at the wall itself.
        for (const s of d0 * d1 < 0 ? [s0, s1, s0 + (s1 - s0) * d0 / (d0 - d1)] : [s0, s1]) {
          const d = depth(s); if (d < -0.5) continue; // behind the wall: the plot's other side
          if (!best || d < best.distance) best = { distance: Math.max(0, d), at: [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])] };
        }
      }
      return best;
    }

    /**
     * The building on its plot. @param {any} building data/plan-check buildingOf @param {ReturnType<typeof read>} data
     * @returns {{why: 'none'|'over'|null, labels: string[], area: number|null, least: number|null, facades: Array<{distance: number, open: boolean, beside: string}|null>, cell: number}}
     *   `area` the parcels' official areas together, null when one has none; `why`: it stands in no parcel of the answer, or partly so
     */
    function measure(building, data) {
      const outline = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const none = { why: /** @type {'none'} */ ('none'), labels: [], area: null, least: null, facades: [], cell: Number(building.cell) || 0 };
      if (outline.length < 4) return none;
      const plot = plotOf(outline, building.samples || [], data); if (!plot.parcels.length) return none;
      const k = scaleAt(outline[0][0]);
      const facades = (building.facades || []).map((/** @type {any} */ f) => {
        const hit = f && f.from && f.out ? straight(f, plot.edge) : null; if (!hit) return null;
        const beyond = [hit.at[0] + f.out[0] * BESIDE, hit.at[1] + f.out[1] * BESIDE];
        const use = data.uses.find((x) => x.polygons.some((rings) => inside(beyond, rings)));
        return { distance: r2(hit.distance / k), open: !!use && use.open, beside: use ? use.word : '' };
      });
      const all = plot.edge.map((line) => planCheck.edgeDistance(outline, line)).filter((d) => d !== null); const least = all.length ? Math.min(...all) : null;
      return { why: plot.outside > 0.01 ? 'over' : null, labels: plot.parcels.map((p) => p.label), area: plot.parcels.every((p) => p.area !== null) ? r2(plot.parcels.reduce((s, p) => s + p.area, 0)) : null,
        least: least === null ? null : r2(least / k), facades, cell: none.cell };
    }
    return { OPEN, scaleAt, read, plotOf, straight, measure };
  });
})();
