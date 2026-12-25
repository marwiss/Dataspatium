// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Byggt enligt lovet (PLAN 28.8, L5; B-106 C3): the as-built model against the version the permit was granted for, as support before
 * the final notice (slutbesked). Both buildings are measured from above as the plan check measures them (ui/kinds/plan-check-card
 * buildingOf: the footprint in SWEREF 99 TM, the building area, the height and the highest point, the gross area), and their elements
 * are compared on GlobalId (data/model-diff). `compareFacts` says per measure what the as-built building has, what the granted one
 * had, the difference and whether it is within what the model's rounding allows: the place (how far the footprint has moved), the
 * building area, the gross area, the height, the highest point above the sea and the elements added, removed and changed. A
 * difference is for a person to weigh: the building board decides whether the building agrees with the permit.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/as-built', [], () => {
    /** Metres a footprint may move, and a height differ, and still count as the same (the models' rounding). */
    const PLACE_TOLERANCE = 0.1;
    const HEIGHT_TOLERANCE = 0.1;
    /** Square metres an area may differ and still count as the same, or this share of it when that is larger. */
    const AREA_TOLERANCE = 1;
    const AREA_SHARE = 0.01;
    const r2 = (v) => Math.round(v * 100) / 100;

    /** The middle of a footprint's ring (the middle of its box), or null. @param {number[][]} ring */
    function middleOf(ring) {
      if (!Array.isArray(ring) || !ring.length) return null;
      const xs = ring.map((p) => p[0]); const ys = ring.map((p) => p[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }
    /** The farthest any corner of one footprint lies from the nearest corner of the other, in metres; null without both. */
    function farthest(a, b) {
      if (!Array.isArray(a) || !Array.isArray(b) || !a.length || !b.length) return null;
      const near = (p, list) => Math.min(...list.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
      return Math.max(...a.map((p) => near(p, b)), ...b.map((p) => near(p, a)));
    }
    /** One measure: built and granted, their difference, and ok when within the tolerance, changed when not, unknown without both. */
    function row(check, built, granted, tolerance, unit) {
      if (!Number.isFinite(built) || !Number.isFinite(granted)) return { check, built: Number.isFinite(built) ? r2(built) : null, granted: Number.isFinite(granted) ? r2(granted) : null, diff: null, unit, status: 'unknown' };
      const diff = r2(built - granted);
      return { check, built: r2(built), granted: r2(granted), diff, unit, status: Math.abs(diff) <= tolerance + 1e-9 ? 'ok' : 'changed' };
    }
    const areaTolerance = (v) => Math.max(AREA_TOLERANCE, Math.abs(v || 0) * AREA_SHARE);

    /**
     * The as-built building against the granted one.
     * @param {any} built @param {any} granted data/plan-check buildingOf's buildings (ring in SWEREF 99 TM, area, height, topAbs, gross)
     * @param {{counts: {onlyHere: number, onlyThere: number, changed: number}}|null} diff data/model-diff.diff of the as-built model
     *   against the granted one (here the as-built)
     * @param {{own?: boolean}} [o] own: both are measured in the model's own system, which has no height over the sea to compare
     * @returns {{rows: any[], changed: number, unknown: number}}
     */
    function compareFacts(built, granted, diff, o = {}) {
      const rows = [];
      // The place: how far the footprint has moved, as its middle and as its farthest corner.
      const mb = middleOf(built && built.ring); const mg = middleOf(granted && granted.ring);
      const moved = mb && mg ? Math.hypot(mb[0] - mg[0], mb[1] - mg[1]) : NaN;
      const corner = farthest(built && built.ring, granted && granted.ring);
      const place = row('place', moved, 0, PLACE_TOLERANCE, 'm');
      if (place.status !== 'unknown') { place.granted = null; place.diff = r2(moved); place.corner = corner === null ? null : r2(corner); if (corner !== null && corner > PLACE_TOLERANCE + 1e-9) place.status = 'changed'; }
      rows.push(place);
      rows.push(row('area', built && built.area, granted && granted.area, areaTolerance(granted && granted.area), 'm²'));
      rows.push(row('gross', built && built.gross ? built.gross.all : NaN, granted && granted.gross ? granted.gross.all : NaN, areaTolerance(granted && granted.gross ? granted.gross.all : 0), 'm²'));
      rows.push(row('height', built && built.height, granted && granted.height, HEIGHT_TOLERANCE, 'm'));
      if (!o.own) rows.push(row('top', built && Number.isFinite(built.topAbs) ? built.topAbs : NaN, granted && Number.isFinite(granted.topAbs) ? granted.topAbs : NaN, HEIGHT_TOLERANCE, 'm'));
      if (diff && diff.counts) {
        const c = diff.counts;
        rows.push({ check: 'elements', added: c.onlyHere, removed: c.onlyThere, changed: c.changed, status: c.onlyHere || c.onlyThere || c.changed ? 'changed' : 'ok' });
      } else rows.push({ check: 'elements', added: null, removed: null, changed: null, status: 'unknown' });
      return { rows, changed: rows.filter((r) => r.status === 'changed').length, unknown: rows.filter((r) => r.status === 'unknown').length };
    }

    return { PLACE_TOLERANCE, HEIGHT_TOLERANCE, AREA_TOLERANCE, AREA_SHARE, middleOf, farthest, compareFacts };
  });
})();
