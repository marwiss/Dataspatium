// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building against its *Bebauungsplan* and the state's building act when the country for modelling is Germany (P-2737; the readings
 * stand in `underlag/regelverk-per-land.md` 7.9). Every measure is a span {lo, hi}, since the model seldom says all: what fails with the
 * whole span fails, what holds with the whole span holds, and everything between is for a person.
 * - *Vollgeschosse* by the state's act (BauNVO § 20 (1)); Hesse: a storey whose ceiling lies more than 1.40 m over the ground in mean and
 *   that is at least 2.30 m high, and the topmost one that is set back or under a sloping roof when it has that height over more than
 *   three quarters of the storey below (HBO § 2 (5)). In another state they are not counted;
 * - *GRZ* and *GR* (BauNVO § 19): the building's area on the plot; the garages, parking and annexes that count too are the person's to give;
 *   with them the sum may go half over, at most to 0.8. *GFZ* and *GF* (§ 20): the gross area of the Vollgeschosse. A plan under an edition
 *   before 1990 counts otherwise in part, so there and where the plan does not say its edition nothing is told to hold;
 * - the plan's heights, the length of a building in *offene Bauweise* (§ 22: at most 50 m) and the *überbaubare Grundstücksfläche* (§ 23);
 * - the *Abstandsflächen* (HBO § 6) of the four facades: 0.4 H, 0.2 H in Gewerbe- and Industriegebiete, rounded down to 0.10 m, at least
 *   2.50 m, with a third of a roof between 45° and 70°. A plan's own depth and § 34 BauGB go before it, said and not tried.
 * A value given for a part of the plan's area that may be built on goes before that of its Baugebiet. Only what binds is tried: the
 * administrative rows are not. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/germany-check', ['data/plan-check', 'data/plan-xplan', 'data/norway-check', 'data/rulesets', 'data/georef'], (planCheck, xplan, norway, rulesets, georef) => {
    const HBO = rulesets.valuesOf('de-he-permit-hbo2025'); const USE = rulesets.valuesOf('de-area-baunvo');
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
    /** The states whose act is at hand for these rules. */
    const mapped = (/** @type {string} */ state) => state === 'HE';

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
     * The storeys, and which of them are Vollgeschosse in Hesse. @param {any} building @param {number} ground the ground's level in the model's heights
     * @returns {{list: Array<{name: string, state: 'yes'|'no'|'maybe', why: string, height: number, gross: number}>, count: {lo: number, hi: number}, area: {lo: number, hi: number}}}
     */
    function storeysOf(building, ground) {
      const all = (building.storeys || []).filter((/** @type {any} */ s) => s.gross > 0 && !s.left).sort((/** @type {any} */ a, /** @type {any} */ b) => a.floor - b.floor);
      const list = all.map((/** @type {any} */ s, /** @type {number} */ i) => {
        const above = all[i + 1]; const below = all[i - 1]; const ceiling = above ? above.floor : s.top; const height = r2(ceiling - s.floor); const over = ceiling - ground;
        const sloping = s.measured < s.gross * 0.98; const share = below ? HBO.storey.share * below.gross : null;
        const said = (/** @type {'yes'|'no'|'maybe'} */ state, /** @type {string} */ why) => ({ name: s.name, state, why, height, gross: s.gross });
        if (over <= HBO.storey.over - TOL) return said('no', 'cellar');
        if (over < HBO.storey.over + TOL) return said('maybe', 'cellar');
        // `measured` is what is at least 1.90 m high, so never less than what the act asks for: under the share with it is under it for certain.
        if (!above && share !== null && Math.min(sloping ? s.measured : Infinity, s.gross) <= share * (1 - AREA_TOL)) return said('no', sloping ? 'roof' : 'setback');
        if (sloping) return said('maybe', 'roof');
        if (height < HBO.storey.height - TOL) return said('no', 'low');
        if (height < HBO.storey.height + TOL) return said('maybe', 'low');
        if (!above && share !== null && s.gross < share * (1 + AREA_TOL)) return said('maybe', 'setback');
        return said('yes', '');
      });
      const yes = list.filter((/** @type {any} */ s) => s.state === 'yes'); const may = list.filter((/** @type {any} */ s) => s.state !== 'no'); const sum = (/** @type {any[]} */ l) => r2(l.reduce((t, s) => t + s.gross, 0));
      return { list, count: { lo: yes.length, hi: may.length }, area: { lo: sum(yes), hi: sum(may) } };
    }

    /** The depth of an Abstandsfläche for a wall's height, by Hesse's act. @param {number} h @param {number} factor */
    const depthOf = (h, factor) => Math.max(HBO.distance.least, Math.floor(factor * h * 10 + 1e-6) / 10);
    /**
     * A facade's wall height H as a span, in metres over the ground: the wall to where the roof meets it, with a third of the roof between
     * 45° and 70°, or all of a steeper one; what the model does not settle widens it. @param {any} f a facade @param {any} building @param {(z: number) => number|null} over
     */
    function wallHeight(f, building, over) {
      const e = f.edge; if (!e) return null;
      // A sloping top may be taken in mean over pieces of up to 16 m: a longer wall's pieces are not measured one by one.
      const level = e.max - e.min <= norway.LEVEL; const one = level || f.length <= HBO.distance.piece;
      let lo = over(one ? e.mid : e.min); let hi = over(one ? e.mid : e.max); if (lo === null || hi === null) return null;
      const steep = building.pitch && building.pitch.max > HBO.distance.steep; const top = over(building.roofTop ?? building.top);
      if (steep && level && top !== null && top > hi) {
        if (building.pitch.max > HBO.distance.wall) hi = top;
        else { const more = (top - hi) / 3; hi += more; if (building.pitch.min > HBO.distance.steep) lo += more; }
      }
      // A dormer may count as wall, by a third or not at all, by its width.
      for (const x of f.rises || []) { const z = over(x.z); if (z !== null && z > hi) hi = z; }
      return { lo: r2(lo), hi: r2(hi) };
    }

    /** @typedef {{what: string, status: string, value?: any, limit?: any, text?: string, note?: string, extra?: any}} Line */

    /**
     * @param {any} building data/plan-check buildingOf
     * @param {{state?: string, groundAt?: ((e: number, n: number) => number|null)|null, ground?: ''|'terrain'|'model', plans?: Array<{id: string, name: string, rows: any[], bauNVO: string}>, boundary?: any, plot?: number|null, side?: number|null, zone?: ''|'trade'|'other'}} [o]
     *   `ground` what groundAt reads: the workspace's terrain, or the ground the model draws; `boundary` data/germany-boundary measure; `plot` and `side` the plot's area
     *   and the area of all else that counts on it, as the person gives them; `zone` whether the person says that the place is a Gewerbe- or Industriegebiet
     */
    function check(building, o = {}) {
      const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || []; const placed = building.z0 !== null && building.z0 !== undefined;
      const lv = o.groundAt && placed && ring.length >= 4 ? planCheck.levelAlong(ring, o.groundAt) : null; const level = lv && lv.mean !== null ? lv.mean : null;
      const buried = planCheck.buriedOf(building, level); const sunken = buried !== null ? 'buried' : building.sunk ? 'sunk' : '';
      const over = (/** @type {number|null|undefined} */ z) => (z === null || z === undefined || !Number.isFinite(z) || sunken ? null : level !== null ? r2(building.z0 + z - level) : r2(z - building.base));
      const groundNote = sunken || (level === null ? 'ground.lowest' : o.ground === 'model' ? 'ground.model' : 'ground.terrain');
      const state = o.state || ''; const known = mapped(state);
      const storeys = known && !sunken ? storeysOf(building, level !== null ? level - building.z0 : building.base) : null;
      const plot = o.plot && o.plot > 0 ? o.plot : null; const side = o.side !== null && o.side !== undefined && o.side >= 0 ? o.side : null;
      const measures = { area: building.area, storeys, eaves: over(norway.eavesOf(building.facades)), ridge: over(building.roofTop ?? building.top), plot, side, level, ground: groundNote, state };
      const findings = /** @type {any[]} */ ([]); const zones = new Set();
      const plans = o.plans || [];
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
        for (const row of rowsOf('Z')) add(row, 'storeys', storeys ? storeys.count : null, 0);
        if (!modern && lines.some((x) => ['gfz', 'floor', 'grz.all'].includes(x.what))) assume.add(year ? 'edition.old' : 'edition.none');
        for (const code of ['BMZ', 'BM']) for (const row of rowsOf(code)) lines.push({ what: 'mass', status: 'unknown', text: row.formulering });
        if (lines.length) findings.push({ check: 'use', rule: `${p.name}, BauNVO §§ 16–20`, status: worst(lines.map((x) => x.status)), lines, assume: Array.from(assume).concat(lines.some((x) => ['storeys', 'gfz', 'floor'].includes(x.what)) ? (known ? [groundNote] : ['state']) : []) });

        const heights = here.filter((x) => xplan.isHeight(x.row) && x.row.vardetyp !== 'Höhenangabe' && !['LH', 'UK', 'GOK', 'EFH', 'SH'].includes(x.row.kod)).map((x) => {
          const row = x.row; const facts = factsOf(row); const from = String(facts.bezug || ''); const sea = /^(NHN|NN|DHHN)/.test(from) || num(facts.bezugshoehe) !== null;
          const z = row.kod === 'TH' ? norway.eavesOf(building.facades) : row.kod === 'WH' ? null : building.roofTop ?? building.top;
          const plus = num(facts.bezugshoehe) || 0; let v = /** @type {number|null} */ (null); let note = '';
          if (z === null) note = 'wall'; else if (sunken) note = sunken; else if (sea) { if (placed) v = r2(building.z0 + z - plus); else note = 'noheight'; } else if (from === xplan.GROUND) { v = over(z); note = groundNote; } else note = 'reference';
          return { what: row.kod === 'TH' ? 'eaves' : 'top', status: v === null || (!sea && v < 0) ? 'unknown' : judge({ lo: v - (sea ? LEVEL_TOL : TOL), hi: v + (sea ? LEVEL_TOL : TOL) }, boundOf(row), 0), value: v === null ? null : { lo: v, hi: v }, limit: boundOf(row), text: row.formulering, note };
        });
        if (heights.length) findings.push({ check: 'heights', rule: `${p.name}, BauNVO § 18`, status: worst(heights.map((x) => x.status)), lines: heights, assume: Array.from(new Set(heights.map((x) => x.note).filter(Boolean))) });

        if (here.some((x) => x.row.kod === 'o' && x.row.underkategori === 'Bauweise')) {
          const length = r2(Math.max(0, ...(building.facades || []).map((/** @type {any} */ f) => f.length))); const near = o.boundary; const alone = !!near && !near.why && near.least !== null && near.least > MARGIN;
          findings.push({ check: 'length', rule: `${p.name}, BauNVO § 22 Abs. 2`, status: judge({ lo: length, hi: alone ? length : Infinity }, { most: USE.length }, TOL * 2), lines: [{ what: 'length', status: judge({ lo: length, hi: alone ? length : Infinity }, { most: USE.length }, TOL * 2), value: { lo: length, hi: length }, limit: { most: USE.length } }], assume: alone ? [] : ['joined'] });
        }
        const fields = p.rows.filter((r) => r.objekttyp === 'egenskap' && !String(r.objektid).includes(':') && String(r.formulering || '').startsWith('Überbaubare Grundstücksfläche')).map((r) => planCheck.areaOf(r)).filter(Boolean);
        if (fields.length && ring.length >= 4) {
          let far = 0;
          for (const q of ring.concat(building.samples || [])) if (!fields.some((a) => planCheck.inArea(/** @type {any} */ (a), q[0], q[1]))) far = Math.max(far, Math.min(...fields.flatMap((a) => /** @type {any} */ (a).polys.map((/** @type {any} */ rings) => planCheck.edgeDistance([q, q], rings[0]) ?? Infinity))));
          const slack = Math.max(TOL * 2, building.cell || 0); const status = far <= slack ? 'ok' : far > 1 ? 'fail' : 'unknown';
          findings.push({ check: 'field', rule: `${p.name}, BauNVO § 23`, status, lines: [{ what: far <= slack ? 'inside' : 'outside', status, value: { lo: r2(far), hi: r2(far) } }], assume: status === 'ok' ? [] : ['slight'] });
        }
      }

      // ---- the Abstandsflächen ----
      const near = o.boundary || null; const trade = Array.from(zones).filter((z) => ['GE', 'GI'].includes(z)).length; const special = zones.has('SO');
      // 0.2 H holds in a Gewerbe- or Industriegebiet, but not at its edge towards another use, and in a like special or built-up area: between the two factors is for a person.
      const f = o.zone === 'other' || (zones.size && !trade && !special) ? { lo: HBO.distance.factor, hi: HBO.distance.factor } : { lo: HBO.distance.trade, hi: HBO.distance.factor };
      if (!known) findings.push({ check: 'distance', rule: '', status: 'unknown', lines: [], assume: ['state'] });
      else {
        const lines = (building.facades || []).map((/** @type {any} */ x, /** @type {number} */ i) => {
          const h = wallHeight(x, building, over); const needs = h && h.lo >= 0 ? { lo: depthOf(h.lo, f.lo), hi: depthOf(h.hi, f.hi) } : null; const has = near && !near.why ? near.facades[i] : null;
          let status = 'unknown'; let note = '';
          if (has && needs) {
            status = has.distance >= needs.hi + MARGIN ? 'ok' : has.distance < needs.lo - MARGIN ? 'fail' : 'unknown';
            if (status !== 'ok') {
              if (has.distance < 0.3) { status = 'unknown'; note = 'border'; } else if (has.open) { status = 'unknown'; note = 'open'; } else if (building.area <= HBO.small.area && h && h.lo <= HBO.small.height + TOL) { status = 'unknown'; note = 'garage'; }
            }
          }
          return { what: 'facade', status, value: h, limit: needs, note, extra: { bearing: georef.fromTrueNorth(x.bearing, x.from), distance: has ? has.distance : null, beside: has ? has.beside : '' } };
        });
        const nearest = near && !near.why ? Math.min(...near.facades.map((/** @type {any} */ x) => (x ? x.distance : Infinity))) : Infinity; const wing = !!near && !near.why && near.least !== null && near.least < nearest - 0.5;
        let status = lines.length ? worst(lines.map((/** @type {any} */ x) => x.status)) : 'unknown'; if (status === 'ok' && wing) status = 'unknown';
        const steep = building.pitch && building.pitch.max > HBO.distance.steep;
        findings.push({ check: 'distance', rule: 'HBO § 6', status, lines, parcels: near ? near.labels : [], assume: [groundNote, !near ? 'boundary.none' : near.why ? 'boundary.' + near.why : 'boundary.fetched', f.lo < f.hi ? (trade ? 'zone.trade' : 'zone.unknown') : '', near && near.labels.length > 1 ? 'boundary.several' : '', wing ? 'boundary.wing' : '', steep ? 'steep' : '', 'plan'].filter(Boolean) });
      }
      return { measures, findings };
    }
    return { MARGIN, mapped, judge, boundOf, under, valuesOf, storeysOf, depthOf, wallHeight, check };
  });
})();
