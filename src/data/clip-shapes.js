// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Turf's intersect, difference and union for areas that share edges, as a plan's do. Two areas drawn to the same boundary have
 * corners that differ in the last decimals (a coordinate that has been to WGS 84 and back). In about one case of twenty Turf then
 * gives up with "Unable to complete output ring", so that what a person drew was lost, and now and then it answers with the wrong
 * area. Here corners within a tenth of a millimetre are one corner, that of the areas last in the list (the plan's own, before the
 * one being drawn), Turf works in whole steps from the first corner, where its sums are exact, and parts and holes thinner than a
 * millimetre are left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/clip-shapes', [], () => {
    /** The steps Turf works in (metres): the first, and a coarser one should it give up. */
    const STEPS = [1e-4, 1e-3];
    /** A part or a hole whose mean width is under this is what two edges leave between them (metres). */
    const THIN = 1e-3;
    const ringsOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
    const thin = (ring, unit) => {
      let area = 0; let round = 0;
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = ring[i]; const b = ring[i + 1];
        area += (a[0] - ring[0][0]) * (b[1] - ring[0][1]) - (b[0] - ring[0][0]) * (a[1] - ring[0][1]);
        round += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      return Math.abs(area) < THIN * unit * round;
    };

    /** One operation on areas (GeoJSON features) in whole steps. @param {any} turf @param {string} op @param {any[]} list @param {number} unit @param {number} step */
    function inSteps(turf, op, list, unit, step) {
      const o = ringsOf(list[0])[0][0][0];
      /** The corners by their place in steps: one near another takes its place, and its coordinates come back with the result. */
      const known = new Map();
      const place = (c) => {
        const x = Math.round((c[0] - o[0]) / step); const y = Math.round((c[1] - o[1]) / step);
        for (const [i, j] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const had = known.get(`${x + i},${y + j}`);
          if (had && Math.hypot(had[0] - c[0], had[1] - c[1]) <= step) return [x + i, y + j];
        }
        known.set(`${x},${y}`, c);
        return [x, y];
      };
      const back = (p) => known.get(p.join()) || [p[0] * step + o[0], p[1] * step + o[1]];
      const shapes = list.slice().reverse().map((g) => turf.feature({ type: 'MultiPolygon', coordinates: ringsOf(g).map((p) => p.map((r) => r.map(place))) })).reverse();
      const got = turf[op](turf.featureCollection(shapes));
      const parts = got ? ringsOf(got.geometry).map((p) => p.map((r) => r.map(back))).filter((p) => !thin(p[0], unit)).map((p) => p.filter((r, i) => !i || !thin(r, unit))) : [];
      return !parts.length ? null : turf.feature(parts.length > 1 ? { type: 'MultiPolygon', coordinates: parts } : { type: 'Polygon', coordinates: parts[0] });
    }
    /** @param {any} turf @param {string} op @param {any} fc @param {number} unit */
    function run(turf, op, fc, unit) {
      const list = fc.features.map((f) => f.geometry);
      try { return inSteps(turf, op, list, unit, STEPS[0] * unit); } catch (err) {
        try { return inSteps(turf, op, list, unit, STEPS[1] * unit); } catch (_again) { throw err; }
      }
    }

    /**
     * Turf with these three operations in the place of its own.
     * @param {any} turf @param {number} [unit] how much of the coordinates' unit a metre is about: 1 in a metric grid, 1e-5 in degrees
     * @returns {any}
     */
    function safe(turf, unit = 1) {
      const out = Object.create(turf);
      for (const op of ['intersect', 'difference', 'union']) Object.defineProperty(out, op, { value: (fc) => run(turf, op, fc, unit) });
      return out;
    }
    const polygonsIn = (g) => (!g ? [] : g.type === 'Polygon' ? [g] : g.type === 'MultiPolygon' ? g.coordinates.map((x) => ({ type: 'Polygon', coordinates: x })) : []);
    /**
     * An area cut along a line (B-105 b), in the map's plane: the line carried on straight from its ends to well outside the area,
     * the side of it left of its way, and the area's parts on each side (Turf's intersect and difference, which put the same
     * points on the cut in both). Empty when the line does not cut it. @param {any} turf @param {any} area GeoJSON
     * @param {number[][]} line @returns {any[]} Polygon geometries
     */
    function cutAlong(turf, area, line) {
      if (line.length < 2) return [];
      const bb = turf.bbox(turf.featureCollection([turf.feature(area), turf.lineString(line)]));
      const pad = Math.max(bb[2] - bb[0], bb[3] - bb[1]) || 1;
      const box = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
      const w = box[2] - box[0]; const hh = box[3] - box[1]; const round = 2 * (w + hh);
      // From b on away from a to the box, with the place on the box's edge counted counterclockwise from its lower left corner.
      const out = (a, b) => {
        const dx = b[0] - a[0]; const dy = b[1] - a[1];
        const hits = [];
        if (dx > 0) hits.push([(box[2] - b[0]) / dx, 'right']); else if (dx < 0) hits.push([(box[0] - b[0]) / dx, 'left']);
        if (dy > 0) hits.push([(box[3] - b[1]) / dy, 'top']); else if (dy < 0) hits.push([(box[1] - b[1]) / dy, 'bottom']);
        const [k, side] = hits.reduce((m, x) => (x[0] < m[0] ? x : m));
        const p = [b[0] + dx * k, b[1] + dy * k];
        if (side === 'right') p[0] = box[2]; else if (side === 'left') p[0] = box[0]; else if (side === 'top') p[1] = box[3]; else p[1] = box[1];
        const s = side === 'bottom' ? p[0] - box[0] : side === 'right' ? w + p[1] - box[1] : side === 'top' ? w + hh + box[2] - p[0] : 2 * w + hh + box[3] - p[1];
        return { p, s };
      };
      const start = out(line[1], line[0]); const end = out(line[line.length - 2], line[line.length - 1]);
      // Round the box from the end back to the start, counterclockwise, through the corners between.
      const corners = [[w, [box[2], box[1]]], [w + hh, [box[2], box[3]]], [2 * w + hh, [box[0], box[3]]], [round, [box[0], box[1]]]];
      const way = (start.s - end.s + round) % round;
      const between = corners.map(([s, c]) => [(s - end.s + round) % round, c]).filter(([d]) => d > 0 && d < way).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const ring = [start.p].concat(line, [end.p], between, [start.p]);
      const side = turf.polygon([ring]);
      const fc = turf.featureCollection([turf.feature(area), side]);
      const left = turf.intersect(fc); const right = turf.difference(fc);
      if (!left || !right) return [];
      return polygonsIn(left.geometry).concat(polygonsIn(right.geometry));
    }
    return { safe, cutAlong };
  });
})();
