// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building checked against Norwegian law when the country for modelling is Norway (PLAN 9 d, B-131; `underlag/matbegrepp/norge.md`).
 * The building is measured as the Swedish plan check measures it (data/plan-check buildingOf), and judged by Norwegian rules only:
 * - the heights over the mean level of the finished ground round the building (*ferdig planert terrengs gjennomsnittsnivå*, TEK17
 *   § 6-2): the ridge (*mønehøyde*, the roof's top) and the eaves (*gesimshøyde*, where the roof meets the wall's outer face, a parapet
 *   included as the wall's top; read along the facades whose line is level, the highest of them; a gable is no eaves). Against
 *   plan- og bygningsloven § 29-4 første ledd, which holds where no plan says otherwise: eaves at most 8 m and ridge at most 9 m;
 * - the distance to the neighbour's boundary (§ 29-4 andre ledd: at least half the height and never under 4 m, the height being the
 *   mean eaves height of the facade towards the boundary, TEK17 § 6-2 tredje ledd): the app has no Norwegian property boundaries, so
 *   the finding gives the distance each facade needs and leaves the measuring (TEK17 § 6-3) and the exceptions of tredje ledd (the
 *   neighbour's written consent, a small free-standing building) to a person;
 * - a free-standing building without application (byggesaksforskriften SAK10 § 4-1 første ledd bokstav a): BYA at most 50 m² (BRA
 *   as well, which a person reads), ridge at most 4.0 m, eaves at most 3.0 m, one storey without cellar, at least 1.0 m from the
 *   boundary and from other buildings, not for living in: the measures the model gives are judged, the rest is said;
 * - BYA as the building area seen from above, BTA from the storeys' gross areas; TEK17 kapittel 5 refers to NS 3940:2012, which is
 *   not at hand, so the areas are told as measured and not as the standard's own.
 * A value within TOL of a limit is unknown, never ok or failed. Without the model's own finished ground the building's lowest point
 * stands for the ground, said. Each finding names its section; a person judges what the law leaves to the municipality.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/norway-check', ['data/plan-check'], (planCheck) => {
    /** pbl § 29-4 første og andre ledd: the heights where no plan says otherwise, and the least distance to the boundary. */
    const PBL = { eaves: 8, ridge: 9, distance: 4 };
    /** SAK10 § 4-1 første ledd bokstav a: a free-standing building without application. */
    const EXEMPT = { area: 50, ridge: 4, eaves: 3, boundary: 1 };
    /** How much an eaves line may rise along a facade and still be one (a gable rises to the ridge). */
    const LEVEL = 0.5;
    /** Metres within which a measure is too near its limit to say. */
    const TOL = 0.05;
    const r2 = (v) => Math.round(v * 100) / 100;
    /** A measure against a limit: ok, fail, or unknown near it or without a value. @param {number|null} v @param {number} limit */
    const statusOf = (v, limit) => (v === null || !Number.isFinite(v) ? 'unknown' : v > limit + TOL ? 'fail' : v <= limit - TOL ? 'ok' : 'unknown');
    /** The worst of statuses: fail, then unknown, then ok. @param {string[]} list */
    const worst = (list) => (list.includes('fail') ? 'fail' : list.includes('unknown') ? 'unknown' : 'ok');

    /**
     * The eaves line from the facades (data/plan-check facadesOf `edge`): the highest median of the facades whose tops along the wall
     * rise no more than LEVEL, in the model's heights; null when every facade rises (a building of gables only). @param {any[]} facades
     */
    function eavesOf(facades) {
      const level = (facades || []).filter((f) => f && f.edge && f.edge.max - f.edge.min <= LEVEL);
      return level.length ? Math.max(...level.map((f) => f.edge.mid)) : null;
    }

    /**
     * The measures and findings of a building (data/plan-check buildingOf).
     * @param {any} building @param {{groundAt?: ((e: number, n: number) => number|null)|null, finished?: boolean}} [o] the finished
     *   ground's heights in the model's height system, and whether they are the model's own finished ground
     */
    function check(building, o = {}) {
      const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const placed = building.z0 !== null && building.z0 !== undefined;
      const lv = o.groundAt && placed && ring.length >= 4 ? planCheck.levelAlong(ring, o.groundAt) : null;
      const level = lv && lv.mean !== null ? lv.mean : null;
      const ground = level !== null ? 'terrain' : 'lowest';
      /** A height in the model over the ground: the mean level when known, else the building's lowest point. @param {number|null} z */
      const over = (z) => (z === null || !Number.isFinite(z) ? null : level !== null ? r2(building.z0 + z - level) : r2(z - building.base));
      const eaves = over(eavesOf(building.facades));
      const ridge = over(building.roofTop !== null && building.roofTop !== undefined ? building.roofTop : building.top);
      const top = over(building.top);
      const bya = building.area;
      const bta = building.gross && Number.isFinite(building.gross.all) ? building.gross.all : null;
      const assume = [ground === 'terrain' ? (o.finished ? 'ground.finished' : 'ground.terrain') : 'ground.lowest', 'plan', 'area'];
      const findings = [];
      const heights = [{ what: 'eaves', value: eaves, limit: PBL.eaves }, { what: 'ridge', value: ridge, limit: PBL.ridge }].map((m) => Object.assign(m, { status: statusOf(m.value, m.limit) }));
      findings.push({ check: 'height', rule: 'pbl § 29-4 første ledd, TEK17 § 6-2', status: worst(heights.map((m) => m.status)), measures: heights, assume });
      // The distance each facade needs: half its mean eaves height (the middle of its tops along the wall), and never under 4 m.
      const facades = (building.facades || []).filter((f) => f && f.edge).map((f) => {
        const height = over(f.edge.mid);
        return { bearing: f.bearing, height, needs: height === null ? PBL.distance : r2(Math.max(PBL.distance, height / 2)) };
      });
      const needs = facades.length ? Math.max(...facades.map((f) => f.needs)) : PBL.distance;
      findings.push({ check: 'distance', rule: 'pbl § 29-4 andre ledd, TEK17 § 6-2 tredje ledd', status: 'unknown', needs, facades, assume: ['boundary.none', 'closer'] });
      const exempt = [
        { what: 'area', value: bya, limit: EXEMPT.area, status: statusOf(bya, EXEMPT.area) },
        { what: 'ridge', value: ridge, limit: EXEMPT.ridge, status: statusOf(ridge, EXEMPT.ridge) },
        { what: 'eaves', value: eaves, limit: EXEMPT.eaves, status: statusOf(eaves, EXEMPT.eaves) },
        { what: 'bra', value: null, limit: EXEMPT.area, status: 'unknown' },
        { what: 'storeys', value: null, limit: 1, status: 'unknown' },
        { what: 'boundary', value: null, limit: EXEMPT.boundary, status: 'unknown' },
        { what: 'use', value: null, limit: null, status: 'unknown' },
      ];
      // Free of application only when every condition holds; one that fails settles it, the rest a person reads.
      findings.push({ check: 'exempt', rule: 'SAK10 § 4-1 første ledd bokstav a', status: exempt.some((c) => c.status === 'fail') ? 'fail' : 'unknown', conditions: exempt, assume });
      return { measures: { bya, bta, eaves, ridge, top, level, ground, finished: !!o.finished }, findings };
    }

    return { PBL, EXEMPT, LEVEL, TOL, eavesOf, check };
  });
})();
