// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building's distance to the neighbour's boundary in Norway, with the boundary's own accuracy (P-719, pbl § 29-4 andre ledd, TEK17
 * § 6-3). The boundaries come from Kartverket's *Matrikkelen – Eiendomskart Teig* (api/no-parcels): the parcels (*teig*), their
 * boundary lines and the auxiliary lines that stand where a boundary is missing.
 * - `parcelOf`: the parcel the building stands in, and the lines on its edge. A building over an edge, or in no parcel, is said.
 * - `measure`: per facade the shortest distance to a line ahead of it (within 45° of the way it faces; the corner of a gable is no
 *   distance of the gable), and what that line is worth: each line's class of accuracy is a range of standard deviations in the
 *   product specification (20211101, 5.1.2.35), and its upper end is the margin. A line of an open class, in dispute, or an
 *   auxiliary one gives a distance and no judgement.
 * - `judge`: a distance against what the facade needs: within the margin of the limit it is unknown, never ok or failed.
 * Pure; coordinates in SWEREF 99 TM, which is ETRS89 / UTM 33N (EPSG:25833) as the Norwegian service gives it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/norway-boundary', ['data/geo', 'data/plan-check'], (geo, planCheck) => {
    /** The upper end of each class of accuracy, in metres; the classes left out have none. */
    const CLASSES = { NøyaktigeMålinger: 0.1, MiddelsNøyaktigeOgTransformerteMålinger: 0.3, MindreNøyaktigeMålingerOgGrenserFraTK: 2, MindreNøyaktigeGrenserOgGrenserFraØK: 5 };
    /** How near a line's middle must lie the parcel's edge to be of it. */
    const ON_EDGE = 0.05;
    /** The cosine of 45°, with a little over for a corner straight across. */
    const AHEAD = Math.cos(Math.PI / 4) - 1e-3;
    /** The parcel's own edge counts, of unknown worth, where the service gave no line for it, this near the building; farther off lies outside the box fetched. */
    const EDGE_REACH = 50;
    const r2 = (v) => Math.round(v * 100) / 100;
    const yes = (v) => v === true || /^(true|1|ja)$/i.test(String(v || ''));
    const geometryOf = (v) => (typeof v === 'string' ? geo.parseGeometry(v) : v && typeof v === 'object' ? v : null);
    /** The polygons of a geometry, each a list of rings. @param {any} g */
    const polygonsOf = (g) => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
    const linesOf = (g) => (!g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
    const inside = (p, rings) => rings.length > 0 && geo.inRing(p, rings[0]) && !rings.slice(1).some((r) => geo.inRing(p, r));

    /**
     * The service's features as parcels and lines. Pure.
     * @param {any[]} features io/importers/gml features ({type, props, geometry}) in EPSG:25833
     */
    function read(features) {
      const parcels = []; const lines = [];
      for (const f of features || []) {
        const p = f.props || {};
        if (/teig$/i.test(f.type)) {
          const polygons = [f.geometry, geometryOf(p['område'])].flatMap(polygonsOf);
          for (const rings of polygons) parcels.push({ rings, label: String(p.matrikkelnummerTekst || ''), several: yes(p.teigMedFlereMatrikkelenheter) || yes(p.uregistrertJordsameie), dispute: yes(p.tvist) });
        } else if (/^(eiendomsgrense|hjelpelinje)$/i.test(f.type)) {
          const cls = String(p.noyaktighetsklasse || '');
          const aid = /^hjelpelinje$/i.test(f.type);
          for (const line of linesOf(f.geometry)) lines.push({ line, cls, accuracy: Object.prototype.hasOwnProperty.call(CLASSES, cls) ? CLASSES[cls] : null, dispute: yes(p.omtvistet), aid: aid ? String(p.hjelpelinjetype || 'hjelpelinje') : '' });
        }
      }
      return { parcels, lines };
    }

    /**
     * The parcel a building stands in. @param {number[][]} outline the building's outline @param {ReturnType<typeof read>} data
     * @returns {{why: 'none'|'crosses'|null, parcel: any, lines: any[]}}
     */
    function parcelOf(outline, data) {
      const c = outline.slice(0, -1).reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map((v) => v / Math.max(1, outline.length - 1));
      const parcel = data.parcels.find((x) => inside(c, x.rings)) || data.parcels.find((x) => outline.some((p) => inside(p, x.rings))) || null;
      if (!parcel) return { why: 'none', parcel: null, lines: [] };
      const lines = data.lines.filter((l) => {
        const i = Math.floor((l.line.length - 1) / 2); const a = l.line[i]; const b = l.line[i + 1];
        if (!a || !b) return false;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return parcel.rings.some((r) => { const d = planCheck.edgeDistance([mid, mid], r); return d !== null && d <= ON_EDGE; });
      });
      const crosses = parcel.rings.some((r) => planCheck.edgeDistance(outline, r) === 0);
      return { why: crosses ? 'crosses' : null, parcel, lines };
    }

    /** The point of the segment a–b nearest p. */
    function nearestOn(p, a, b) {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len = dx * dx + dy * dy;
      const t = len > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
      return [a[0] + t * dx, a[1] + t * dy];
    }
    /**
     * The shortest distance from a facade to a line ahead of it, or null when none of the line lies ahead.
     * @param {{from: number[], to: number[], out: number[]}} f @param {number[][]} line
     */
    function aheadOf(f, line) {
      let best = null;
      const ask = (p, q) => {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d > 1e-6 && ((q[0] - p[0]) * f.out[0] + (q[1] - p[1]) * f.out[1]) / d < AHEAD) return;
        if (best === null || d < best) best = d;
      };
      for (let i = 0; i + 1 < line.length; i++) {
        ask(f.from, nearestOn(f.from, line[i], line[i + 1])); ask(f.to, nearestOn(f.to, line[i], line[i + 1]));
        ask(nearestOn(line[i], f.from, f.to), line[i]); ask(nearestOn(line[i + 1], f.from, f.to), line[i + 1]);
      }
      return best;
    }

    /**
     * The building's distances. @param {any} building data/plan-check buildingOf @param {ReturnType<typeof read>} data
     * @returns {{why: 'none'|'crosses'|null, label: string, several: boolean, dispute: boolean, least: {distance: number, accuracy: number|null}|null,
     *   facades: Array<{bearing: number, distance: number, accuracy: number|null, cls: string, dispute: boolean, aid: string}|null>, cell: number}}
     *   `facades` in the order of the building's; `least` from the whole outline, which a wing in front of its facade's plane shortens
     */
    function measure(building, data) {
      const outline = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const at = outline.length >= 4 ? parcelOf(outline, data) : { why: /** @type {'none'} */ ('none'), parcel: null, lines: [] };
      /** Of the lines at about the same distance the least accurate one counts. */
      const pick = (list) => {
        const near = list.filter((x) => x.distance !== null).sort((a, b) => a.distance - b.distance);
        if (!near.length) return null;
        const worth = (x) => (x.line.aid || x.line.dispute || x.line.accuracy === null ? Infinity : x.line.accuracy);
        const hit = near.filter((x) => x.distance <= near[0].distance + 0.01).sort((a, b) => worth(b) - worth(a))[0];
        return { distance: r2(near[0].distance), accuracy: Number.isFinite(worth(hit)) ? hit.line.accuracy : null, cls: hit.line.cls, dispute: hit.line.dispute, aid: hit.line.aid };
      };
      const edges = at.parcel ? at.parcel.rings.map((line) => ({ line, cls: '', accuracy: null, dispute: false, aid: '' })) : [];
      /** @param {(line: number[][]) => number|null} distanceTo */
      const nearest = (distanceTo) => {
        const of = (list) => pick(list.map((line) => ({ line, distance: distanceTo(line.line) })));
        const line = of(at.lines); const edge = of(edges);
        return edge && edge.distance <= EDGE_REACH && (!line || edge.distance < line.distance - 0.1) ? edge : line;
      };
      const facades = (building.facades || []).map((f) => (f && f.from && f.out ? nearest((line) => aheadOf(f, line)) : null));
      const least = nearest((line) => planCheck.edgeDistance(outline, line));
      return { why: at.why, label: at.parcel ? at.parcel.label : '', several: !!(at.parcel && at.parcel.several), dispute: !!(at.parcel && at.parcel.dispute), least, facades, cell: Number(building.cell) || 0 };
    }

    /**
     * A distance against a limit: ok, fail, or unknown within the margin (the boundary's accuracy and half the measuring grid's
     * cell) or without an accuracy. @param {{distance: number, accuracy: number|null}|null} m @param {number} limit @param {number} [cell]
     */
    function judge(m, limit, cell = 0) {
      if (!m || m.accuracy === null) return 'unknown';
      const margin = m.accuracy + Math.max(0.05, cell / 2);
      return m.distance >= limit + margin ? 'ok' : m.distance < limit - margin ? 'fail' : 'unknown';
    }
    return { CLASSES, read, parcelOf, measure, judge };
  });
})();
