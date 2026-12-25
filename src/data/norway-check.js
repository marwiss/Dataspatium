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
 *   mean eaves height of the facade towards the boundary, TEK17 § 6-2 tredje ledd): the finding gives the distance each facade needs,
 *   and with the boundaries fetched on the person's press (`o.boundary`, data/norway-boundary) the distance it has, judged only
 *   outside the boundary's own accuracy. Projections of more than 1 m (TEK17 § 6-3), a plan's *byggegrense* and the exceptions of
 *   tredje ledd (the neighbour's written consent, a small free-standing building) are left to a person;
 * - a free-standing building without application (byggesaksforskriften SAK10 § 4-1 første ledd bokstav a): BYA at most 50 m² (BRA
 *   as well, which a person reads), ridge at most 4.0 m, eaves at most 3.0 m, one storey without cellar, at least 1.0 m from the
 *   boundary and from other buildings, not for living in: the measures the model gives are judged, the rest is said;
 * - an extension, a terrace at the building and a screen wall without application (SAK10 § 4-1 første ledd bokstav b, d and f, P-1766):
 *   the first is told of only when the whole model is no larger than an extension may be, the others for each part whose name says that
 *   it is one, by what analysis/rule-geometry measures. The letters c and e and the rest of f are not tried;
 * - BYA as the building area seen from above, BTA from the storeys' gross areas; TEK17 kapittel 5 refers to NS 3940:2012, which is
 *   not at hand, so the areas are told as measured and not as the standard's own.
 * - a plan's own regulated heights where the building stands (data/no-plan-heights, P-748), which go before § 29-4 for the height
 *   they set: a level against the model's own height over the sea, a height over *ferdig planert terreng* as the law's heights, one
 *   over the existing terrain against a terrain the workspace has, and one over the street's level left to a person.
 * A value within TOL of a limit is unknown, never ok or failed. Without the model's own finished ground the building's lowest point
 * stands for the ground, said. Each finding names its section; a person judges what the law leaves to the municipality.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/norway-check', ['data/plan-check', 'data/norway-boundary', 'data/rulesets', 'data/georef'], (planCheck, boundary, rulesets, georef) => {
    /** The figures of pbl § 29-4 and of SAK10 § 4-1 (data/rulesets): where no plan says otherwise, and a building without application. */
    const { heights: PBL, exempt: EXEMPT, small: SMALL } = rulesets.valuesOf('no-permit-pbl');
    /** How much an eaves line may rise along a facade and still be one (a gable rises to the ridge). */
    const LEVEL = 0.5;
    /** Metres within which a measure is too near its limit to say. */
    const TOL = 0.05;
    const r2 = (v) => Math.round(v * 100) / 100;
    /** A measure against a limit: ok, fail, or unknown near it or without a value. @param {number|null} v @param {number} limit */
    const statusOf = (v, limit) => (v === null || !Number.isFinite(v) ? 'unknown' : v > limit + TOL ? 'fail' : v <= limit - TOL ? 'ok' : 'unknown');
    /** A height over the ground against a limit: one under the ground passes nothing (G658). @param {number|null} v @param {number} limit */
    const heightOf = (v, limit) => (v !== null && v < 0 ? 'unknown' : statusOf(v, limit));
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
     * The distance finding's status with the boundaries at hand, and what it rests on. A parcel of several properties lacks its
     * inner boundaries, and a wing nearer than its facade's plane shortens the distance: neither is ever ok.
     * @param {any} near data/norway-boundary measure @param {any[]} facades
     */
    function judged(near, facades) {
      const status = near.why || !facades.length ? 'unknown' : worst(facades.map((f) => f.status));
      const shortest = Math.min(...facades.map((f) => (f.has ? f.has.distance : Infinity)));
      const wing = !near.why && !!near.least && near.least.distance < shortest - 0.5;
      const open = near.several || near.dispute || wing;
      const assume = [near.why ? (near.why === 'none' ? 'boundary.noparcel' : 'boundary.' + near.why) : 'boundary.fetched', near.several ? 'boundary.several' : '', near.dispute ? 'boundary.dispute' : '', wing ? 'boundary.wing' : '', 'boundary.plan', 'closer'].filter(Boolean);
      return { status: status === 'ok' && open ? 'unknown' : status, parcel: near.label, least: near.least, assume };
    }

    /**
     * A plan's regulated heights against the building, per kind and what they are counted from. Of several heights the highest is
     * exceeded for certain and the lowest kept for certain; between them the plan does not draw which holds. @param {any} p @param {any} m
     */
    function planned(p, m) {
      const by = new Map();
      for (const x of p.heights) { const key = [x.what, x.basis, x.ground].join('|'); by.set(key, (by.get(key) || []).concat(x)); }
      const assume = new Set(m.under ? [m.under] : []);
      const measures = Array.from(by.values()).map((list) => {
        const { what, basis, ground } = list[0]; const z = m.zOf[what]; const values = list.map((x) => x.value);
        const limit = Math.max(...values); const least = Math.min(...values);
        const known = z !== null && z !== undefined && Number.isFinite(z);
        let value = /** @type {number|null} */ (null);
        if (basis === 'level') { if (m.z0 === null) assume.add('plan.noheight'); else if (known) value = r2(m.z0 + z); }
        else if (/^eksisterende/.test(ground)) { if (m.existing === null || m.z0 === null) assume.add('plan.noterrain'); else if (known) value = r2(m.z0 + z - m.existing); }
        else if (/^gate/.test(ground)) assume.add('plan.street');
        else { value = m.over(known ? z : null); assume.add(m.ground === 'terrain' ? (m.finished ? 'ground.finished' : 'ground.terrain') : 'ground.lowest'); }
        const judge = basis === 'level' ? statusOf : heightOf; if (basis !== 'level' && value !== null && value < 0) assume.add('below');
        const high = judge(value, limit); const status = high === 'ok' && least < limit ? judge(value, least) === 'ok' ? 'ok' : 'unknown' : high;
        if (least < limit) assume.add('plan.several');
        return { what, basis, ground, value, limit, least, status };
      });
      return { check: 'plan', rule: p.name, status: worst(measures.map((x) => x.status)), measures, assume: Array.from(assume) };
    }

    /**
     * The measures and findings of a building (data/plan-check buildingOf).
     * @param {any} building @param {{groundAt?: ((e: number, n: number) => number|null)|null, finished?: boolean, boundary?: any, existingAt?: ((e: number, n: number) => number|null)|null, plans?: Array<{name: string, heights: any[]}>}} [o] the finished
     *   ground's heights in the model's height system, whether they are the model's own finished ground, data/norway-boundary's measure, the existing terrain where the
     *   workspace has it, and the plans whose use areas the building stands on with the heights that hold there
     */
    function check(building, o = {}) {
      const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const placed = building.z0 !== null && building.z0 !== undefined;
      const lv = o.groundAt && placed && ring.length >= 4 ? planCheck.levelAlong(ring, o.groundAt) : null;
      const level = lv && lv.mean !== null ? lv.mean : null;
      const ground = level !== null ? 'terrain' : 'lowest';
      // Wholly under the ground: said, and no height is tried (G658); nor where the walls lie under it and only the roof stands over (P-2319).
      const buried = planCheck.buriedOf(building, level); const under = buried !== null ? 'buried' : building.sunk ? 'sunk' : '';
      /** A height in the model over the ground: the mean level when known, else the building's lowest point. @param {number|null} z */
      const over = (z) => (z === null || !Number.isFinite(z) || under ? null : level !== null ? r2(building.z0 + z - level) : r2(z - building.base));
      const eaves = over(eavesOf(building.facades));
      const ridge = over(building.roofTop !== null && building.roofTop !== undefined ? building.roofTop : building.top);
      const top = over(building.top);
      const bya = building.area;
      const bta = building.gross && Number.isFinite(building.gross.all) ? building.gross.all : null;
      const assume = [under, eaves !== null && eaves < 0 ? 'below' : '', under ? '' : ground === 'terrain' ? (o.finished ? 'ground.finished' : 'ground.terrain') : 'ground.lowest', 'plan', 'area'].filter(Boolean);
      const findings = [];
      const zOf = under ? { eaves: null, ridge: null } : { eaves: eavesOf(building.facades), ridge: building.roofTop !== null && building.roofTop !== undefined ? building.roofTop : building.top };
      const existing = o.existingAt && placed && ring.length >= 4 ? planCheck.levelAlong(ring, o.existingAt).mean : null;
      const plans = (o.plans || []).filter((p) => p.heights.length);
      for (const p of plans) findings.push(planned(p, { over, zOf, ground, finished: !!o.finished, z0: placed ? building.z0 : null, existing, under }));
      const set = new Set(plans.flatMap((p) => p.heights.map((x) => x.what)));
      const heights = [{ what: 'eaves', value: eaves, limit: PBL.eaves }, { what: 'ridge', value: ridge, limit: PBL.ridge }].filter((m) => !set.has(m.what)).map((m) => Object.assign(m, { status: heightOf(m.value, m.limit) }));
      if (heights.length) findings.push({ check: 'height', rule: 'pbl § 29-4 første ledd, TEK17 § 6-2', status: worst(heights.map((m) => m.status)), measures: heights, assume });
      // The distance each facade needs: half its mean eaves height (the middle of its tops along the wall), and never under 4 m.
      const near = o.boundary || null;
      const facades = (building.facades || []).map((f, i) => {
        if (!f || !f.edge) return null;
        const height = over(f.edge.mid);
        const needs = height === null ? PBL.distance : r2(Math.max(PBL.distance, height / 2));
        const has = near && !near.why ? near.facades[i] : null;
        return Object.assign({ bearing: georef.fromTrueNorth(f.bearing, f.from), height, needs }, near && !near.why ? { has, status: (height === null || height < 0) && (!has || boundary.judge(has, needs, near.cell) === 'ok') ? 'unknown' : has ? boundary.judge(has, needs, near.cell) : 'ok' } : {});
      }).filter(Boolean);
      const needs = facades.length ? Math.max(...facades.map((f) => f.needs)) : PBL.distance;
      findings.push(Object.assign({ check: 'distance', rule: 'pbl § 29-4 andre ledd, TEK17 § 6-2 tredje ledd', needs, facades }, near ? judged(near, facades) : { status: 'unknown', assume: ['boundary.none', 'closer'] }));
      if (under) findings[findings.length - 1].assume.unshift(under);
      const exempt = [
        { what: 'area', value: bya, limit: EXEMPT.area, status: statusOf(bya, EXEMPT.area) },
        { what: 'ridge', value: ridge, limit: EXEMPT.ridge, status: heightOf(ridge, EXEMPT.ridge) },
        { what: 'eaves', value: eaves, limit: EXEMPT.eaves, status: heightOf(eaves, EXEMPT.eaves) },
        { what: 'bra', value: null, limit: EXEMPT.area, status: 'unknown' },
        { what: 'storeys', value: null, limit: 1, status: 'unknown' },
        // Other buildings on the property stand under the same limit, so a boundary far enough away settles nothing.
        { what: 'boundary', value: near && !near.why && near.least ? near.least.distance : null, limit: EXEMPT.boundary, status: near && !near.why && boundary.judge(near.least, EXEMPT.boundary, near.cell) === 'fail' ? 'fail' : 'unknown' },
        { what: 'use', value: null, limit: null, status: 'unknown' },
      ];
      // Free of application only when every condition holds; one that fails settles it, the rest a person reads.
      findings.push({ check: 'exempt', rule: 'SAK10 § 4-1 første ledd bokstav a', status: exempt.some((c) => c.status === 'fail') ? 'fail' : 'unknown', conditions: exempt, assume });
      return { measures: { bya, bta, eaves, ridge, top, level, ground, buried, sunk: !!building.sunk, finished: !!o.finished }, findings };
    }

    /**
     * The other small measures without application, each with its conditions: what the model gives is judged, the rest a person reads.
     * @param {{bya: number|null}} measures check's @param {{terraces?: any[], screens?: any[]}|null} [read] analysis/rule-geometry's @returns {any[]} findings
     */
    function smallOf(measures, read) {
      const c = (/** @type {string} */ what, /** @type {number|null} */ value, /** @type {number|null} */ limit) => ({ what, value, limit, status: value === null || limit === null ? 'unknown' : statusOf(value, limit) });
      // Never free of application by the app alone: a condition that fails settles it, and the rest a person reads.
      const of = (/** @type {string} */ check, /** @type {string} */ letter, /** @type {any[]} */ conditions, more = {}) => Object.assign({ check, rule: 'SAK10 § 4-1 første ledd bokstav ' + letter, status: conditions.some((x) => x.status === 'fail') ? 'fail' : 'unknown', conditions, assume: ['small'] }, more);
      const out = [];
      if (measures.bya !== null && measures.bya <= SMALL.extension.area + TOL) out.push(of('extension', 'b', [c('area', measures.bya, SMALL.extension.area), c('bra', null, SMALL.extension.area), c('storeys', null, SMALL.extension.storeys)]));
      for (const x of (read && read.terraces) || []) out.push(of('terrace', 'd', [c('height', x.height, SMALL.terrace.height), c('reach', x.reach, SMALL.terrace.reach), c('open', null, null), c('boundary', null, SMALL.terrace.boundary)], { label: x.label, guid: x.guid }));
      for (const x of (read && read.screens) || []) out.push(of('screen', 'f', [c('height', x.height, SMALL.screen.height), c('length', x.length, SMALL.screen.length), c(x.length !== null && x.length <= SMALL.screen.short - TOL ? 'short' : 'boundary', null, SMALL.screen.boundary)], { label: x.label, guid: x.guid }));
      return out;
    }

    return { smallOf, PBL, EXEMPT, SMALL, LEVEL, TOL, eavesOf, check };
  });
})();
