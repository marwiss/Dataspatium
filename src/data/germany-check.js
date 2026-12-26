// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building against its *Bebauungsplan* and the state's building act when the country for modelling is Germany (P-2737; the readings
 * stand in `underlag/regelverk-per-land.md` 7.9). Every measure is a span {lo, hi}, since the model seldom says all: what fails with the
 * whole span fails, what holds with the whole span holds, and everything between is for a person.
 * - *Vollgeschosse* by the state's act (BauNVO § 20 (1)); Hesse: a storey whose ceiling lies more than 1.40 m over the ground in mean and
 *   that is at least 2.30 m high, and the topmost one that is set back or under a sloping roof when it has that height over more than
 *   three quarters of the storey below (HBO § 2 (5)). In a state whose act is not at hand they are not counted;
 * - North Rhine-Westphalia and Bavaria by their own figures (P-2768), which stand in data/rulesets beside Hesse's;
 * - Baden-Württemberg and Lower Saxony by theirs; Lower Saxony has no wall height: each point of the building keeps its own distance, so the most is
 *   taken over the wall's top, a steep roof and what stands in it, and the ground's slope along the building widens the span;
 * - Saxony, Berlin, Hamburg, Rhineland-Palatinate and Brandenburg by theirs (P-2923); Berlin and Brandenburg go point by point like Lower Saxony;
 * - Bremen and Thuringia by theirs (P-2923): Thuringia point by point; in Bremen a storey may count by the street's height too, which the model does not say, so between is for a person;
 * - *GRZ* and *GR* (BauNVO § 19): the building's area on the plot; the garages, parking and annexes that count too are the person's to give;
 *   with them the sum may go half over, at most to 0.8. *GFZ* and *GF* (§ 20): the gross area of the Vollgeschosse. A plan under an edition
 *   before 1990 counts otherwise in part, so there and where the plan does not say its edition nothing is told to hold;
 * - the plan's heights, the length of a building in *offene Bauweise* (§ 22: at most 50 m) and the *überbaubare Grundstücksfläche* (§ 23);
 * - the *Abstandsflächen* (HBO § 6) of the four facades: 0.4 H, 0.2 H in Gewerbe- and Industriegebiete, rounded down to 0.10 m, at least
 *   2.50 m, with a third of a roof between 45° and 70° and of dormers wider together than a fifth of the wall under them, and with the whole
 *   of dormers over half of it or at most 0.50 m behind it. *BMZ* and *BM* (§ 21): the outer volume of the Vollgeschosse; rooms for living in
 *   elsewhere count too, which the model does not say. Two buildings' Abstandsflächen may not cover one another (HBO § 6 (3)), unless their
 *   walls stand at more than 75° to each other: `o.others`, the workspace's other houses, and `o.houses`, those of one model. A plan's own depth and § 34 BauGB go before it, said and not tried.
 * A value given for a part of the plan's area that may be built on goes before that of its Baugebiet. Only what binds is tried: the
 * administrative rows are not. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/germany-check', ['data/plan-check', 'data/plan-xplan', 'data/norway-check', 'data/rulesets', 'data/georef'], (planCheck, xplan, norway, rulesets, georef) => {
    const HBO = /** @type {any} */ (rulesets.valuesOf('de-he-permit-hbo2025')); const USE = rulesets.valuesOf('de-area-baunvo');
    const BEFORE = /** @type {any} */ (rulesets.of('de-he-permit-hbo2018'));
    /** The set of each state whose act is at hand for these rules. @type {Record<string, string>} */
    const PERMIT = { HE: 'de-he-permit-hbo2025', NW: 'de-nw-permit-baunrw2018', BY: 'de-by-permit-baybo', BW: 'de-bw-permit-lbobw', NI: 'de-ni-permit-nbauo', SN: 'de-sn-permit-saechsbo', BE: 'de-be-permit-bauobln', HH: 'de-hh-permit-hbauo', RP: 'de-rp-permit-lbauorp', BB: 'de-bb-permit-bbgbo', HB: 'de-hb-permit-bremlbo', TH: 'de-th-permit-thuerbo' };
    /** The section on distances in each act, § 6 in the others, and that on two houses of one plot. @type {Record<string, string>} */
    const CITE = { BY: 'Art. 6', BW: '§ 5', NI: '§ 5', RP: '§ 8' };
    const BETWEEN = /** @type {Record<string, string>} */ ({ NI: '§ 7 Abs. 1', HB: '§ 6 Abs. 4' });
    /** The set a case of a day goes by in a state, or null. @param {string} state @param {string} [day] */
    const setOf = (state, day) => { if (!mapped(state)) return null; const e = editionOf(day, state); return e === 'none' ? null : e === 'before' ? BEFORE : rulesets.of(PERMIT[state]); };
    /** The Bavarian municipalities over 250 000 inhabitants (Munich, Nuremberg, Augsburg), as boxes round them in degrees: outside them Art. 6 (5a) does not hold. */
    const CITIES = [[11.33, 48.04, 11.75, 48.27], [10.96, 49.31, 11.31, 49.56], [10.74, 48.23, 10.99, 48.48]];
    /** What the floor above and the slab may take of a storey's height before its rooms' clear height, in metres: the least and the most. */
    const SLAB = [0.1, 0.6];
    /** Which wording a case of a day follows: that of today, the one before October 2025, or one from before the act, which is not at hand. @param {string} [day] YYYY-MM-DD @param {string} [state] @returns {''|'before'|'none'} */
    const editionOf = (day, state = 'HE') => (!day ? '' : state === 'HE' ? (day >= BEFORE.before ? '' : day >= BEFORE.from ? 'before' : 'none') : day >= /** @type {any} */ (rulesets.of(PERMIT[state])).from ? '' : 'none');
    /** Metres, and the share of an area, within which a measure is too near its limit to say. */
    const TOL = 0.05;
    const AREA_TOL = 0.01;
    /** Balconies may stand in a storey's gross area though they do not count (§ 20 (4)): so much over before a GFZ fails. */
    const FLOOR_TOL = 0.05;
    /** The service does not say how accurate its boundaries are: nearer the demand than this no distance is judged. */
    const MARGIN = 0.5;
    /** Heights over the sea in a plan that names no levelling network, and a model's own: the networks lie a few centimetres apart. */
    const LEVEL_TOL = 0.1;
    const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    const num = (/** @type {any} */ v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    const factsOf = (/** @type {any} */ row) => { try { return JSON.parse(row.egenskaper || '{}') || {}; } catch (_e) { return {}; } };
    const worst = (/** @type {string[]} */ list) => (list.includes('fail') ? 'fail' : !list.length || list.includes('unknown') ? 'unknown' : 'ok');
    /** Whether a state's act is at hand for these rules. @param {string} state */
    const mapped = (state) => Object.prototype.hasOwnProperty.call(PERMIT, state);

    /**
     * A span against a bound: `most` and `least` are what it may be. @param {{lo: number, hi: number}|null} v @param {{most?: number|null, least?: number|null}} bound @param {number} tol
     * @param {number} [failTol]
     */
    function judge(v, bound, tol, failTol = tol) {
      if (!v) return 'unknown';
      const out = [];
      if (bound.most !== null && bound.most !== undefined) out.push(v.lo > bound.most + failTol ? 'fail' : v.hi <= bound.most + 1e-9 ? 'ok' : 'unknown');
      if (bound.least !== null && bound.least !== undefined) out.push(v.hi < bound.least - failTol ? 'fail' : v.lo >= bound.least - 1e-9 ? 'ok' : 'unknown');
      return worst(out);
    }
    /** What a plan's row lets a value be. @param {any} row */
    function boundOf(row) {
      const v = num(row.varde); const kind = String(row.vardetyp || '');
      return kind === 'zwingend' ? { most: v, least: v } : kind === 'mindestens' ? { most: null, least: v } : kind === 'von bis' ? { most: v, least: num(factsOf(row).min) } : { most: v, least: null };
    }

    /**
     * The rows of a plan that hold where the building stands. @param {any[]} rows @param {number[][]} samples @returns {Array<{row: any, share: number, area: any, built: boolean}>}
     */
    function under(rows, samples) {
      const areas = new Map(); const out = [];
      const built = new Set(rows.filter((r) => r.objekttyp === 'egenskap' && String(r.formulering || '').startsWith('Überbaubare Grundstücksfläche')).map((r) => String(r.objektid)));
      for (const row of rows) {
        if (row.objekttyp === 'administrativ' || row.objekttyp === 'planomrade' || !row.geometri) continue;
        if (!areas.has(row.geometri)) { const a = planCheck.areaOf(row); areas.set(row.geometri, a ? { area: a, share: samples.length ? samples.filter((p) => planCheck.inArea(a, p[0], p[1])).length / samples.length : 0 } : null); }
        const at = areas.get(row.geometri); if (!at || !(at.share > 0.01)) continue;
        out.push({ row, share: at.share, area: at.area, built: built.has(String(row.objektid).split(':')[0]) });
      }
      return out;
    }
    /** The rows of one short name, those of the area that may be built on first. @param {ReturnType<typeof under>} here @param {string} code */
    function valuesOf(here, code) {
      const all = here.filter((x) => x.row.kod === code && num(x.row.varde) !== null); const own = all.filter((x) => x.built);
      return (own.length ? own : all).map((x) => x.row);
    }

    /**
     * The storeys, and which of them are Vollgeschosse by the state's act. @param {any} building @param {number} ground the ground's level in the model's heights @param {any} [v] the act's figures
     * @returns {{list: Array<{name: string, state: 'yes'|'no'|'maybe', why: string, height: number, gross: number}>, count: {lo: number, hi: number}, area: {lo: number, hi: number}}}
     */
    function storeysOf(building, ground, v = HBO) {
      const all = (building.storeys || []).filter((/** @type {any} */ s) => s.gross > 0 && !s.left).sort((/** @type {any} */ a, /** @type {any} */ b) => a.floor - b.floor);
      const list = all.map((/** @type {any} */ s, /** @type {number} */ i) => {
        const above = all[i + 1]; const below = all[i - 1]; const ceiling = above ? above.floor : s.top; const height = r2(ceiling - s.floor); const over = ceiling - ground;
        const sloping = s.measured < s.gross * 0.98; const share = below && v.storey.share ? v.storey.share * below.gross : null;
        const said = (/** @type {'yes'|'no'|'maybe'} */ state, /** @type {string} */ why) => ({ name: s.name, state, why, height, gross: s.gross });
        if (v.storey.own) {
          // Bavaria: wholly over the ground and high enough over two thirds of its own area, by its outer measures; or a cellar whose ceiling's underside lies high enough.
          if (s.floor < ground - TOL) { const under_ = [over - SLAB[1], over - SLAB[0]]; return under_[1] < v.storey.ceiling - TOL ? said('no', 'cellar') : under_[0] >= v.storey.ceiling + TOL ? said('yes', '') : said('maybe', 'cellar'); }
          // `measured` is what is 1.90 m high inside, about what is 2.30 m high outside: only well under the share is it under it.
          if (sloping) return s.measured < v.storey.own * s.gross * 0.8 ? said('no', 'roof') : said('maybe', 'roof');
          return height < v.storey.height - TOL ? said('no', 'low') : height < v.storey.height + TOL ? said('maybe', 'low') : said('yes', '');
        }
        // Bremen: 2 m over the ground or 1.40 m over the street. Where the street lies is not known: only a storey well under the ground is held to be under it by both.
        if (v.storey.street) { if (over < v.storey.street + TOL) return said(over <= -1 ? 'no' : 'maybe', 'cellar'); }
        else if (over <= v.storey.over - TOL) return said('no', 'cellar');
        else if (over < v.storey.over + TOL) return said('maybe', 'cellar');
        // Brandenburg asks for no height: only what no one can live in, which the model does not say, is left out.
        if (v.storey.any) return sloping ? said('maybe', 'roof') : height < 2 ? said('maybe', 'low') : said('yes', '');
        if (sloping && v.storey.mine && s.measured < (v.storey.roof || v.storey.mine) * s.gross * (v.storey.outer ? 0.8 : 1 - AREA_TOL)) return said('no', 'roof');
        // `measured` is what is at least 1.90 m high, so never less than what the act asks for: under the share with it is under it for certain.
        if (!above && share !== null && Math.min(sloping ? s.measured : Infinity, s.gross) <= share * (sloping && v.storey.outer ? 0.8 : 1 - AREA_TOL)) return said('no', sloping ? 'roof' : 'setback');
        if (sloping) return said('maybe', 'roof');
        const inside = v.storey.clear || (v.storey.roofed && !above);
        if (height < v.storey.height + (inside ? SLAB[0] : 0) - TOL) return said('no', 'low');
        if (height < v.storey.height + (inside ? SLAB[1] : 0) + TOL) return said('maybe', 'low');
        if ((!above || v.storey.every) && share !== null && s.gross < share * (1 + AREA_TOL)) return said('maybe', 'setback');
        return said('yes', '');
      });
      const yes = list.filter((/** @type {any} */ s) => s.state === 'yes'); const may = list.filter((/** @type {any} */ s) => s.state !== 'no'); const sum = (/** @type {any[]} */ l) => r2(l.reduce((t, s) => t + s.gross, 0));
      return { list, count: { lo: yes.length, hi: may.length }, area: { lo: sum(yes), hi: sum(may) } };
    }

    /** The depth of an Abstandsfläche for a wall's height; Hesse rounds it down to 0.10 m, the others say nothing of rounding (`exact`). @param {number} h @param {number} factor @param {number} [least] @param {boolean} [exact] */
    const depthOf = (h, factor, least = HBO.distance.least, exact = false) => Math.max(least, exact ? r2(factor * h) : Math.floor(factor * h * 10 + 1e-6) / 10);
    /**
     * A facade's wall height H as a span, in metres over the ground: the wall to where the roof meets it, with a third of the roof between
     * 45° and 70°, or all of a steeper one; what the model does not settle widens it. @param {any} f a facade @param {any} building @param {(z: number) => number|null} over @param {any} [v] the act's figures
     */
    function wallHeight(f, building, over, v = HBO) {
      const e = f.edge; if (!e) return null;
      // A sloping top may be taken in mean over pieces of up to 16 m: a longer wall's pieces are not measured one by one.
      const level = e.max - e.min <= norway.LEVEL; const one = level || f.length <= v.distance.piece;
      let lo = over(one ? e.mid : e.min); let hi = over(one ? e.mid : e.max); if (lo === null || hi === null) return null;
      if (v.distance.point) {
        // A gable's top counts down to where it is 6 m wide. That it is a gable is told by its mean height and a sloping roof; else the whole of the top may count.
        const p = v.distance.point; const roof = building.pitch && building.pitch.max > 3 ? building.pitch.max : 0; const summit = over(building.roofTop ?? building.top);
        if (!level && roof && Math.abs(e.mid - (e.min + e.max) / 2) <= norway.LEVEL) { if (p.gable) { const at = f.length > p.gable ? hi - (e.max - e.min) * p.gable / f.length : lo; lo = at; hi = at; } }
        // A roof under some 68° never needs more than the wall under it; what stands over a flat one may stand anywhere.
        if (summit !== null && summit > hi + TOL && (roof > p.from || !roof)) hi = summit;
        for (const x of f.rises || []) { const z = over(x.z); if (z !== null) hi = Math.max(hi, z - (x.setback || 0) / v.distance.factor); }
        return { lo: r2(lo), hi: r2(hi) };
      }
      // Rhineland-Palatinate leaves a triangle of 8 by 4 metres of a gable out, so there the least is the wall's.
      // NRW counts a third of a gable, but all of one between two roofs over 70°; what a wall under a single slope is, is not said.
      if (v.distance.gable && !level && !(building.pitch && building.pitch.max > v.distance.wall)) { const third = lo + (hi - lo) * (v.distance.gable === true ? 1 / 3 : v.distance.gable); if (!v.distance.spare) lo = third; hi = Math.max(third, over(e.mid) ?? hi); }
      const steep = building.pitch && building.pitch.max > Math.max(v.distance.steep, 3); const top = over(building.roofTop ?? building.top);
      if (steep && level && top !== null && top > hi) {
        if (building.pitch.max > v.distance.wall) hi = top;
        else { const more = (top - hi) * (v.distance.lift || 1 / 3); hi += more; if (v.distance.steep && building.pitch.min > v.distance.steep) lo += more; }
      }
      // A dormer counts as wall, by a third or not at all, by the width of all on the roof's side and how far in it stands (HBO § 6 (4)). Only
      // the most is moved: a dormer raises its own part of the wall, and the least is the wall's beside it.
      const rises = f.rises || []; const wide = rises.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + (x.share === null || x.share === undefined ? 1 : x.share), 0); const D_ = v.distance.dormer;
      const plainHi = hi;
      for (const x of rises) {
        const z = over(x.z); if (z === null || z <= plainHi) continue;
        const near = x.setback === null || x.setback === undefined || x.setback <= D_.back + TOL;
        if (near || wide > D_.whole - 0.02) hi = Math.max(hi, z); else if (wide > D_.third - 0.02 && !steep) hi = Math.max(hi, plainHi + ((D_.roof && top !== null ? Math.max(top, z) : z) - plainHi) / 3);
      }
      return { lo: r2(lo), hi: r2(hi) };
    }

    /** The outer volume of the Vollgeschosse as a span: the most has every storey, as rooms for living in count wherever they are (BauNVO § 21 (2)). @param {any[]} list storeysOf's */
    function volumeOf(list) {
      const sum = (/** @type {any[]} */ l) => r2(l.reduce((t, s) => t + s.gross * s.height, 0));
      return { lo: sum(list.filter((s) => s.state === 'yes')), hi: sum(list) };
    }
    /** The strip a wall needs in front of it. @param {any} f a facade @param {number} depth @returns {number[][]} */
    const stripOf = (f, depth) => [f.from, f.to, [f.to[0] + f.out[0] * depth, f.to[1] + f.out[1] * depth], [f.from[0] + f.out[0] * depth, f.from[1] + f.out[1] * depth]];
    /** How far two convex shapes reach into each other, in metres; 0 or less when they do not (separating axes). @param {number[][]} a @param {number[][]} b */
    function overlap(a, b) {
      let least = Infinity;
      for (const s of [a, b]) for (let i = 0; i < s.length; i++) {
        const p = s[i]; const q = s[(i + 1) % s.length]; const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!(len > 1e-9)) continue;
        const n = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len]; const on = (/** @type {number[][]} */ r) => { const v = r.map((x) => x[0] * n[0] + x[1] * n[1]); return [Math.min(...v), Math.max(...v)]; };
        const [a0, a1] = on(a); const [b0, b1] = on(b); least = Math.min(least, a1 - b0, b1 - a0);
      }
      return least;
    }
    /**
     * Two houses' strips against each other (HBO § 6 (3)): fail when those they need for certain cover one another, ok when not even the
     * widest do. @param {Array<{f: any, needs: any}>} mine @param {Array<{f: any, needs: any}>} theirs @param {boolean} trade in a commercial or industrial area walls without openings need less (§ 6 (7)), in Hesse
     */
    function between(mine, theirs, trade) {
      let status = 'ok';
      for (const a of mine) for (const b of theirs) {
        // Walls square to each other may share their ground; those that face the same way never meet.
        const cos = a.f.out[0] * b.f.out[0] + a.f.out[1] * b.f.out[1]; if (Math.abs(cos) < Math.cos(75 * Math.PI / 180)) continue;
        if (!a.needs || !b.needs) { status = status === 'fail' ? status : 'unknown'; continue; }
        const least = trade ? HBO.distance.closed : 0; const low = (/** @type {any} */ x) => (trade ? Math.min(x.needs.lo, least) : x.needs.lo);
        if (overlap(stripOf(a.f, low(a)), stripOf(b.f, low(b))) > TOL * 2) return 'fail';
        if (overlap(stripOf(a.f, a.needs.hi), stripOf(b.f, b.needs.hi)) > 0) status = 'unknown';
      }
      return status;
    }

    /**
     * The depth a plan sets in front of a facade in place of the act's (BauGB § 9 (1) no. 2a, HBO § 6 (11) no. 1): where the wall stands in
     * or on such an area. `whole`: along all of the wall; `unsaid`: the plan sets one but its file has no figure.
     * @param {any} f a facade @param {Array<{area: any, depth: number|null}>} areas @returns {{lo: number, hi: number, whole: boolean, unsaid: boolean}|null}
     */
    function plannedDepth(f, areas) {
      const depths = new Set(); let hits = 0; const N = 9;
      for (let i = 0; i < N; i++) {
        const s = 0.05 + 0.9 * i / (N - 1); const p = [f.from[0] + s * (f.to[0] - f.from[0]), f.from[1] + s * (f.to[1] - f.from[1])];
        const here = areas.filter((a) => [-0.3, 0.3].some((d) => planCheck.inArea(a.area, p[0] + d * f.out[0], p[1] + d * f.out[1])));
        if (here.length) hits++; for (const a of here) depths.add(a.depth);
      }
      if (!hits) return null; const said = /** @type {number[]} */ (Array.from(depths).filter((d) => d !== null));
      return { lo: said.length ? Math.min(...said) : 0, hi: said.length ? Math.max(...said) : Infinity, whole: hits === N, unsaid: depths.has(null) };
    }

    /**
     * What stands round the place, for a person who judges whether the building fits in (BauGB § 34 (1)): the building's measures beside
     * the span of its neighbours'. Never told to hold or to fail: the act asks how the surroundings look, not for a figure.
     * @param {any} building @param {any} measures @param {any} near data/germany-boundary measure, with `around` when the buildings were fetched @param {Array<{ridge: number|null}>} models
     */
    function surroundings(building, measures, near, models) {
      const lines = /** @type {any[]} */ ([]); const around = near && near.around ? near.around : [];
      const add = (/** @type {string} */ what, /** @type {number|null} */ v, /** @type {Array<number|null>} */ all) => {
        const them = /** @type {number[]} */ (all.filter((x) => x !== null)); if (v === null || !them.length) return; const lo = Math.min(...them); const hi = Math.max(...them);
        lines.push({ what: 'around.' + what, status: 'unknown', value: { lo: v, hi: v }, limit: { lo, hi }, note: v < lo ? 'under' : v > hi ? 'over' : 'within', extra: { n: them.length } });
      };
      add('area', building.area, around.map((/** @type {any} */ x) => x.area)); add('share', measures.plot ? r2(building.area / measures.plot) : null, around.map((/** @type {any} */ x) => x.share));
      add('edge', near && !near.why ? near.least : null, around.map((/** @type {any} */ x) => x.least)); add('ridge', measures.ridge, models.map((x) => x.ridge));
      return { check: 'around', rule: 'BauGB § 34 Abs. 1', status: 'unknown', lines, assume: [near && near.landless ? 'around.landless' : !near || !near.around ? 'around.fetch' : lines.length ? '' : 'around.none', 'around.judge'].filter(Boolean) };
    }

    /** Metres within which another house is held against this one: twice the depth of a strip in front of a wall of 50 m. */
    const REACH = 40;
    const ringOf = (/** @type {any} */ b) => (b.outline && b.outline.length >= 4 ? b.outline : b.ring || []);

    /** @typedef {{what: string, status: string, value?: any, limit?: any, text?: string, note?: string, extra?: any}} Line */

    /**
     * @param {any} building data/plan-check buildingOf
     * @param {{state?: string, groundAt?: ((e: number, n: number) => number|null)|null, ground?: ''|'terrain'|'model', plans?: Array<{id: string, name: string, rows: any[], bauNVO: string}>, others?: Array<{name: string, building: any, gap: number}>, houses?: Array<{name: string, building: any, near?: any}>, boundary?: any, plot?: number|null, side?: number|null, zone?: ''|'trade'|'other', inner?: boolean, day?: string, at?: number[]|null}} [o]
     *   `ground` what groundAt reads: the workspace's terrain, or the ground the model draws; `boundary` data/germany-boundary measure; `plot` and `side` the plot's area
     *   (`others`: the houses beside it, with the metres between them; `houses`: the model's own houses when it has several, each measured by itself, with its own `near`)
     *   and the area of all else that counts on it, as the person gives them; `zone` whether the person says that the place is a Gewerbe- or Industriegebiet; `inner` that no plan rules it and
     *   it lies in a built-up part (BauGB § 34), where the surroundings may allow other distances (HBO § 6 (11) no. 2);
     *   `at` the place in degrees east and north, for what holds in some municipalities alone;
     *   `day` the case's: the amendment of 2025-10-14 has no transitional provision, so an older case that is still open is held against both wordings
     */
    function check(building, o = {}) {
      const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || []; const placed = building.z0 !== null && building.z0 !== undefined;
      const lv = o.groundAt && placed && ring.length >= 4 ? planCheck.levelAlong(ring, o.groundAt) : null; const level = lv && lv.mean !== null ? lv.mean : null;
      const buried = planCheck.buriedOf(building, level); const sunken = buried !== null ? 'buried' : building.sunk ? 'sunk' : '';
      const over = (/** @type {number|null|undefined} */ z) => (z === null || z === undefined || !Number.isFinite(z) || sunken ? null : level !== null ? r2(building.z0 + z - level) : r2(z - building.base));
      const groundNote = sunken || (level === null ? 'ground.lowest' : o.ground === 'model' ? 'ground.model' : 'ground.terrain');
      const state = o.state || ''; const edition = mapped(state) ? editionOf(o.day, state) : ''; const known = mapped(state) && edition !== 'none'; const unmapped = edition === 'none' ? 'state.day' : 'state';
      const storeys = known && !sunken ? storeysOf(building, level !== null ? level - building.z0 : building.base, state === 'HE' ? HBO : /** @type {any} */ (rulesets.valuesOf(PERMIT[state]))) : null;
      const plot = o.plot && o.plot > 0 ? o.plot : null; const side = o.side !== null && o.side !== undefined && o.side >= 0 ? o.side : null;
      const act = setOf(state, o.day); const v = act ? /** @type {any} */ (act.values) : HBO; const lawful = act && act.acts ? act.acts[0].short || '' : ''; const cite = CITE[state] || '§ 6';
      const measures = { area: building.area, storeys, eaves: over(norway.eavesOf(building.facades)), ridge: over(building.roofTop ?? building.top), plot, side, level, ground: groundNote, state };
      const findings = /** @type {any[]} */ ([]); const zones = new Set();
      const plans = o.plans || [];
      // A model of several houses: each has its own walls and strips (data/house-parts).
      const bodies = /** @type {Array<{name: string, building: any, near?: any}>} */ ((o.houses || []).length > 1 ? o.houses : [{ name: '', building, near: o.boundary || null }]);
      for (const p of plans) {
        const here = under(p.rows, building.samples || []); if (!here.length) continue;
        for (const x of here) if (x.row.objekttyp === 'anvandning' && x.row.kategori === xplan.HEADINGS.art) zones.add(x.row.kod);
        const year = Number((/(19|20)\d\d(?!.*(19|20)\d\d)/.exec(p.bauNVO || '') || [''])[0]) || null; const modern = year !== null && year >= 1990;
        const lines = /** @type {Line[]} */ ([]); const assume = new Set();
        const add = (/** @type {any} */ row, /** @type {string} */ what, /** @type {any} */ v, /** @type {number} */ tol, /** @type {number} */ failTol = tol) => {
          const exception = p.rows.find((r) => r.kod === row.kod && r.vardetyp === 'ausnahmsweise' && String(r.objektid).split(':')[0] === String(row.objektid).split(':')[0]);
          let status = judge(v, boundOf(row), tol, failTol);
          if (status === 'fail' && exception && judge(v, { most: num(exception.varde) }, tol, failTol) !== 'fail') { status = 'unknown'; assume.add('exception'); }
          lines.push({ what, status, value: v, limit: boundOf(row), text: row.formulering });
        };
        const rowsOf = (/** @type {string} */ code) => valuesOf(here, code).filter((r) => r.vardetyp !== 'ausnahmsweise');
        for (const row of rowsOf('GR')) add(row, 'area', { lo: building.area, hi: building.area }, row.varde * AREA_TOL);
        for (const row of rowsOf('GRZ')) {
          const limit = num(row.varde) || 0; const lo = plot ? r2(building.area / plot * 1000) / 1000 : null;
          // Alone under the limit says little: the rest of the plot counts too.
          add(row, 'grz', lo === null ? null : { lo, hi: side !== null ? lo : Infinity }, limit * AREA_TOL);
          if (plot && side !== null && row.vardetyp === 'höchstens') {
            const all = r2((building.area + side) / plot * 1000) / 1000; const most = Math.max(limit, Math.min(USE.over * limit, USE.cap));
            const status = judge({ lo: all, hi: all }, { most }, most * AREA_TOL);
            lines.push({ what: 'grz.all', status: modern ? status : 'unknown', value: { lo: all, hi: all }, limit: { most: r2(most), least: null } });
          }
          if (!plot) assume.add('plot'); else if (side === null) assume.add('side');
        }
        const floor = storeys ? { lo: storeys.area.lo, hi: modern ? storeys.area.hi : Infinity } : null;
        for (const row of rowsOf('GF')) add(row, 'floor', floor, 0, (num(row.varde) || 0) * FLOOR_TOL);
        for (const row of rowsOf('GFZ')) {
          add(row, 'gfz', floor && plot ? { lo: r2(floor.lo / plot * 1000) / 1000, hi: side !== null ? r2(floor.hi / plot * 1000) / 1000 : Infinity } : null, 0, (num(row.varde) || 0) * FLOOR_TOL);
          if (!plot) assume.add('plot'); else if (side === null) assume.add('side');
        }
        // Bavaria took the word out of its act in 2008: a plan goes by the definition of its own time, and the one before 1982 was another.
        const older = !!storeys && !!v.storey.own && !modern;
        for (const row of rowsOf('Z')) add(row, 'storeys', storeys && !older ? storeys.count : null, 0);
        if (older && rowsOf('Z').length) assume.add('storeys.older');
        if (!modern && lines.some((x) => ['gfz', 'floor', 'grz.all'].includes(x.what)) || (!modern && ['BMZ', 'BM'].some((c) => rowsOf(c).length))) assume.add(year ? 'edition.old' : 'edition.none');
        const volume = storeys ? volumeOf(storeys.list) : null; const most = volume && modern ? volume.hi : Infinity;
        for (const row of rowsOf('BM')) add(row, 'mass', volume ? { lo: volume.lo, hi: most } : null, 0, (num(row.varde) || 0) * FLOOR_TOL);
        for (const row of rowsOf('BMZ')) {
          add(row, 'bmz', volume && plot ? { lo: r2(volume.lo / plot * 1000) / 1000, hi: side !== null ? r2(most / plot * 1000) / 1000 : Infinity } : null, 0, (num(row.varde) || 0) * FLOOR_TOL);
          if (!plot) assume.add('plot'); else if (side === null) assume.add('side');
        }
        if (volume && volume.hi > volume.lo + 1 && lines.some((x) => ['mass', 'bmz'].includes(x.what))) assume.add('rooms');
        if (lines.length) findings.push({ check: 'use', rule: `${p.name}, BauNVO §§ 16–20`, status: worst(lines.map((x) => x.status)), lines, assume: Array.from(assume).concat(lines.some((x) => ['storeys', 'gfz', 'floor', 'mass', 'bmz'].includes(x.what)) ? (known ? [groundNote] : [unmapped]) : []) });

        const heights = here.filter((x) => xplan.isHeight(x.row) && x.row.vardetyp !== 'Höhenangabe' && !['LH', 'UK', 'GOK', 'EFH', 'SH'].includes(x.row.kod)).map((x) => {
          const row = x.row; const facts = factsOf(row); const from = String(facts.bezug || ''); const sea = /^(NHN|NN|DHHN)/.test(from) || num(facts.bezugshoehe) !== null;
          const z = row.kod === 'TH' ? norway.eavesOf(building.facades) : row.kod === 'WH' ? null : building.roofTop ?? building.top;
          const plus = num(facts.bezugshoehe) || 0; let v = /** @type {number|null} */ (null); let note = '';
          if (z === null) note = 'wall'; else if (sunken) note = sunken; else if (sea) { if (placed) v = r2(building.z0 + z - plus); else note = 'noheight'; } else if (from === xplan.GROUND) { v = over(z); note = groundNote; } else note = 'reference';
          return { what: row.kod === 'TH' ? 'eaves' : 'top', status: v === null || (!sea && v < 0) ? 'unknown' : judge({ lo: v - (sea ? LEVEL_TOL : TOL), hi: v + (sea ? LEVEL_TOL : TOL) }, boundOf(row), 0), value: v === null ? null : { lo: v, hi: v }, limit: boundOf(row), text: row.formulering, note };
        });
        if (heights.length) findings.push({ check: 'heights', rule: `${p.name}, BauNVO § 18`, status: worst(heights.map((x) => x.status)), lines: heights, assume: Array.from(new Set(heights.map((x) => x.note).filter(Boolean))) });

        if (here.some((x) => x.row.kod === 'o' && x.row.underkategori === 'Bauweise')) {
          const length = r2(Math.max(0, ...bodies.flatMap((/** @type {any} */ x) => x.building.facades || []).map((/** @type {any} */ f) => f.length))); const near = o.boundary; const alone = !!near && !near.why && near.least !== null && near.least > MARGIN;
          findings.push({ check: 'length', rule: `${p.name}, BauNVO § 22 Abs. 2`, status: judge({ lo: length, hi: alone ? length : Infinity }, { most: USE.length }, TOL * 2), lines: [{ what: 'length', status: judge({ lo: length, hi: alone ? length : Infinity }, { most: USE.length }, TOL * 2), value: { lo: length, hi: length }, limit: { most: USE.length } }], assume: alone ? [] : ['joined'] });
        }
        const fields = p.rows.filter((r) => r.objekttyp === 'egenskap' && !String(r.objektid).includes(':') && String(r.formulering || '').startsWith('Überbaubare Grundstücksfläche')).map((r) => planCheck.areaOf(r)).filter(Boolean);
        if (fields.length && ring.length >= 4) {
          let far = 0;
          for (const q of ring.concat(building.samples || [])) if (!fields.some((a) => planCheck.inArea(/** @type {any} */ (a), q[0], q[1]))) far = Math.max(far, Math.min(...fields.flatMap((a) => /** @type {any} */ (a).polys.map((/** @type {any} */ rings) => planCheck.edgeDistance([q, q], rings[0]) ?? Infinity))));
          const slack = Math.max(TOL * 2, building.cell || 0); const status = far <= slack ? 'ok' : far > 1 ? 'fail' : 'unknown';
          findings.push({ check: 'field', rule: `${p.name}, BauNVO § 23`, status, lines: [{ what: far <= slack ? 'inside' : 'outside', status, value: { lo: r2(far), hi: r2(far) } }], assume: (status === 'ok' ? [] : ['slight']).concat(p.rows.some((r) => String(r.formulering || '').startsWith('Abstandsmaß')) ? ['arrows'] : []) });
        }
      }

      // ---- the Abstandsflächen ----
      const near = o.boundary || null; const trade = Array.from(zones).filter((z) => ['GE', 'GI'].includes(z)).length; const special = zones.has('SO') && (state === 'HE' || !!v.distance.special); const cores = v.distance.cores || ['MK', 'MU']; const core = cores.some((/** @type {string} */ z) => zones.has(z));
      // 0.2 H holds in a Gewerbe- or Industriegebiet, but not at its edge towards another use, and in a like special or built-up area: between the two factors is for a person.
      const f = o.zone === 'other' || (zones.size && !trade && !special) ? { lo: v.distance.factor, hi: v.distance.factor } : { lo: v.distance.trade, hi: v.distance.factor };
      if (v.distance.core && !zones.size && !o.zone) f.lo = Math.min(f.lo, v.distance.core);
      if (core && v.distance.core && !o.zone) { f.lo = Math.min(f.lo, v.distance.core); if (v.distance.whole && Array.from(zones).every((z) => cores.includes(z))) f.hi = v.distance.core; }
      // Bavaria and Baden-Württemberg: no other figure at a commercial area's edge; Bavaria: 1 H in the three large cities where small houses mark the surroundings.
      const only = !!(v.distance.whole || v.distance.only) && (o.zone === 'trade' || (trade > 0 && trade === zones.size && !o.zone)); if (only) f.hi = v.distance.trade;
      const city = !!v.distance.city && !only && !(core && !o.zone) && (!placed || !o.at || CITIES.some((c) => o.at[0] >= c[0] && o.at[1] >= c[1] && o.at[0] <= c[2] && o.at[1] <= c[3])); if (city) f.hi = v.distance.city;
      /** A house's heights over the ground at its own walls. @param {any} b @returns {(z: number) => number|null} */
      const upOf = (b) => {
        const r = ringOf(b); const has = b.z0 !== null && b.z0 !== undefined; const l = o.groundAt && has && r.length >= 4 ? planCheck.levelAlong(r, o.groundAt) : null; const mean = l && l.mean !== null ? l.mean : null;
        const under_ = planCheck.buriedOf(b, mean) !== null || b.sunk; return (z) => (under_ || z === null || z === undefined || !Number.isFinite(z) ? null : mean !== null ? r2(b.z0 + z - mean) : r2(z - b.base));
      };
      /** Whether a house may be a dwelling house of class 1 or 2 with at most three storeys over the ground, for which NRW asks 3 m. @param {any} b @param {(z: number) => number|null} up */
      const mayBeLow = (b, up) => {
        const l = v.distance.low; if (!l) return false; const all = (b.storeys || []).filter((/** @type {any} */ s) => s.gross > 0).sort((/** @type {any} */ x, /** @type {any} */ y) => x.floor - y.floor);
        const over_ = all.filter((/** @type {any} */ s, /** @type {number} */ i) => { const c = up(all[i + 1] ? all[i + 1].floor : s.top); return (c === null || c > (v.storey.street || v.storey.over)) && !(i === all.length - 1 && s.measured < s.gross * 0.98); });
        const last = over_.length ? up(over_[over_.length - 1].floor) : null; return over_.length <= l.storeys && (last === null || last <= l.height + TOL) && over_.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.gross, 0) <= l.area * 1.1;
      };
      /** How many of a house's storeys lie over the ground. @param {any} b @param {(z: number) => number|null} up */
      const aboveOf = (b, up) => { const all = (b.storeys || []).filter((/** @type {any} */ s) => s.gross > 0).sort((/** @type {any} */ x, /** @type {any} */ y) => x.floor - y.floor); return all.filter((/** @type {any} */ s, /** @type {number} */ i) => { const c = up(all[i + 1] ? all[i + 1].floor : s.top); return c === null || c > v.storey.over; }).length; };
      let small3 = false; let burn = false;
      const planned = plans.flatMap((p) => p.rows.filter((r) => r.objekttyp === 'egenskap' && r.geometri && !String(r.objektid).includes(':') && String(r.formulering || '').startsWith('Maß der Tiefe der Abstandsfläche')).map((r) => ({ area: planCheck.areaOf(r), depth: num(r.varde) }))).filter((x) => x.area);
      /** How far the ground along a house lies under and over its mean, where the act goes by each point. @param {any} b */
      const slopeOf = (b) => { const l = v.distance.point && o.groundAt && b.z0 !== null && b.z0 !== undefined && ringOf(b).length >= 4 ? planCheck.levelAlong(ringOf(b), o.groundAt) : null; return l && l.mean !== null && l.min !== null && l.max !== null ? { up: l.mean - l.min, down: l.max - l.mean } : { up: 0, down: 0 }; };
      const wallsOf = (/** @type {any} */ b, /** @type {(z: number) => number|null} */ up, /** @type {{up: number, down: number}} */ slope = slopeOf(b)) => (b.facades || []).map((/** @type {any} */ x) => {
        const h = wallHeight(x, b, up, v); if (h && v.distance.point) { h.lo = r2(Math.max(0, h.lo - slope.down)); h.hi = r2(h.hi + slope.up); }
        const least = v.distance.narrow && x.length <= v.distance.narrow.width ? v.distance.narrow.least : v.distance.least;
        const act = h && h.lo >= 0 ? { lo: depthOf(h.lo, f.lo, state === 'HE' ? HBO.distance.least : least, v.distance.exact), hi: depthOf(h.hi, f.hi, least, v.distance.exact) } : null;
        if (act && act.hi > v.distance.least && mayBeLow(b, up)) { act.lo = v.distance.least; small3 = true; }
        // What the walls are made of is not read: over two storeys, combustible ones need 5 m in Rhineland-Palatinate (§ 8 (7)).
        if (act && v.distance.burn && act.hi < v.distance.burn.depth && aboveOf(b, up) > v.distance.burn.storeys) { act.hi = v.distance.burn.depth; burn = true; }
        const own = planned.length ? plannedDepth(x, planned) : null;
        if (!own) return { f: x, h, needs: act, by: '' };
        return { f: x, h, needs: own.unsaid ? null : own.whole ? { lo: own.lo, hi: own.hi } : act ? { lo: Math.min(own.lo, act.lo), hi: Math.max(own.hi, act.hi) } : null, by: own.unsaid ? 'unsaid' : own.whole ? 'plan' : 'part' };
      });
      if (!known) findings.push({ check: 'distance', rule: '', status: 'unknown', lines: [], assume: [unmapped] });
      else {
        const lines = bodies.flatMap((body) => wallsOf(body.building, body.name ? upOf(body.building) : over).map((/** @type {any} */ wall, /** @type {number} */ i) => {
          const x = wall.f; const h = wall.h; const needs = wall.needs; const own = body.near; const has = near && !near.why && own && !own.why ? own.facades[i] : null;
          let status = 'unknown'; let note = '';
          if (has && needs) {
            status = has.distance >= needs.hi + MARGIN ? 'ok' : has.distance < needs.lo - MARGIN ? 'fail' : 'unknown';
            if (status !== 'ok') {
              if (has.distance < 0.3) { status = 'unknown'; note = 'border'; } else if (has.open) { status = 'unknown'; note = 'open'; } else if (has.landless) { status = 'unknown'; note = 'landless'; } else if (body.building.area <= v.small.area && h && h.lo <= v.small.height + TOL) { status = 'unknown'; note = 'garage'; }
              else if (status === 'fail' && o.inner && v.inner !== false && !wall.by) { status = 'unknown'; note = 'around'; }
            }
          }
          return { what: 'facade', status, value: h, limit: needs, note, extra: { house: body.name, state, by: wall.by, bearing: georef.fromTrueNorth(x.bearing, x.from), distance: has ? has.distance : null, beside: has ? has.beside : '' } };
        }));
        const wing = !!near && !near.why && bodies.some(({ near: own }) => own && !own.why && own.least !== null && own.least < Math.min(...own.facades.map((/** @type {any} */ x) => (x ? x.distance : Infinity))) - 0.5);
        let status = lines.length ? worst(lines.map((/** @type {any} */ x) => x.status)) : 'unknown'; if (status === 'ok' && wing) status = 'unknown';
        const steep = bodies.some(({ building: b }) => b.pitch && b.pitch.max > Math.max(v.distance.steep, 3));
        findings.push({ check: 'distance', rule: `${lawful} ${cite}`, status, lines, parcels: near ? near.labels : [], assume: [groundNote, !near ? 'boundary.none' : near.why ? 'boundary.' + near.why : 'boundary.fetched', f.lo < f.hi && !(city && f.lo === v.distance.factor) ? (trade ? 'zone.trade' : core && zones.size ? 'zone.core' : 'zone.unknown') : '', city ? 'city' : '', small3 ? 'low' : '', near && near.labels.length > 1 ? 'boundary.several' : '', wing ? 'boundary.wing' : '', edition === 'before' ? 'edition.before' : '', act && act.acts && act.acts[0].wording ? 'wording' : '', steep ? 'steep' : '', burn ? 'burn' : '', 'plan'].filter(Boolean) });
      }
      // ---- the houses beside it ----
      if (known && ((o.others || []).length || bodies.length > 1)) {
        const measured = (/** @type {any} */ b, /** @type {any} */ up) => { const walls = wallsOf(b, up); return { walls, small: b.area <= v.small.area && walls.every((/** @type {any} */ x) => x.needs) && (b.storeys || []).length <= 1 }; };
        /** Two houses, the worst of them told. A small garage and lesser one-storey buildings may stand in the strip (§ 6 (9)). @param {any} a @param {any} b */
        const pair = (a, b) => { const status = between(a.walls, b.walls, v.distance.closed > 0 && f.lo < f.hi); if (status === 'fail' && o.inner && v.inner !== false && !a.small && !b.small && !a.walls.concat(b.walls).some((/** @type {any} */ x) => x.by)) return { status: 'unknown', note: 'around' }; if (status === 'fail' && v.distance.loose && f.lo < v.distance.factor) return { status: 'unknown', note: '' }; return status !== 'ok' && (a.small || b.small) ? { status: 'unknown', note: 'garage' } : { status, note: '' }; };
        const mine = bodies.map((x) => measured(x.building, x.name ? upOf(x.building) : over)); const lines = /** @type {any[]} */ ([]);
        for (let i = 0; i < bodies.length; i++) for (let k = i + 1; k < bodies.length; k++) {
          const gap = planCheck.edgeDistance(ringOf(bodies[i].building), ringOf(bodies[k].building)); if (gap !== null && gap <= REACH) lines.push(Object.assign({ what: 'apart' }, pair(mine[i], mine[k]), { extra: { name: bodies[i].name, other: bodies[k].name, distance: r2(gap) } }));
        }
        for (const x of o.others || []) {
          const other = measured(x.building, upOf(x.building)); const all = mine.map((m) => pair(m, other)); const status = worst(all.map((y) => y.status));
          lines.push(Object.assign({ what: 'beside' }, all.find((y) => y.status === status), { extra: { name: x.name, distance: x.gap } }));
        }
        if (lines.length) findings.push({ check: 'between', rule: `${lawful} ${BETWEEN[state] || cite + ' Abs. 3'}`, status: worst(lines.map((/** @type {any} */ x) => x.status)), lines, assume: [groundNote, edition === 'before' ? 'edition.before' : '', f.lo < f.hi && !(city && f.lo === v.distance.factor) ? (trade ? 'zone.trade' : core && zones.size ? 'zone.core' : 'zone.unknown') : '', city ? 'city' : '', small3 ? 'low' : '', burn ? 'burn' : ''].filter(Boolean) });
      }
      if (o.inner) findings.push(surroundings(building, measures, near, (o.others || []).map((x) => { const up = upOf(x.building); return { ridge: up(x.building.roofTop ?? x.building.top) }; })));
      for (const x of findings) { x.state = state; for (const l of x.lines) if (l.what === 'apart' || l.what === 'beside') l.extra.state = state; }
      return { measures, findings, act: act ? act.id : '' };
    }
    return { REACH, PERMIT, setOf, editionOf, volumeOf, between, MARGIN, mapped, judge, boundOf, under, valuesOf, storeysOf, depthOf, plannedDepth, wallHeight, check };
  });
})();
