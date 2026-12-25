// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The limits a country's law sets on the climate impact of a new building, held against the basis for the whole life (P-1628): TEK17
 * § 17-2, BR18 § 298 and the Finnish decree 2/2026 (data/rulesets, the subject `climate`). Only the modules and the parts of the
 * building the act counts are summed, per the area it names and per year where it does. The count is analysis/climate-life's, so what is
 * missing there is missing here: nothing is said to be within a limit until every module the act counts is whole. What the app cannot
 * do as the act does is said in the act's note (`climate.limit.note.*`). Sweden has no limits, so nothing is shown there. Pure but for `current`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-limits', ['analysis/climate-life', 'data/ruleset-choice', 'data/rulesets', 'data/country', 'ui/i18n'], (life, choice, rulesets, country, i18n) => {
    const t = (k, p) => D.t(k, p);
    const NONE = { rows: [], total: 0, counted: 0 };
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    /**
     * The rule set with limits: the one in effect, else the country's next to come, which says from when it holds.
     * @param {string} [day] YYYY-MM-DD, today unless given @returns {{set: any, values: any, from: string}|null} `from` '' when it holds
     */
    function current(day = today()) {
      const f = choice.figures('climate', day); const later = (s) => (s.from && s.from > day ? s.from : '');
      if (f.set && f.values && f.values.limits) return { set: f.set, values: f.values, from: later(f.set) };
      const next = rulesets.at(rulesets.list(country.current(), 'climate'), day).coming.find((s) => s.values && s.values.limits);
      return next ? { set: next, values: next.values, from: later(next) } : null;
    }
    /** The elements the act leaves out: those a rule names, and the parts of them. @param {any[]} elements climate.decide's @param {string[]} skip */
    function leftOut(elements, skip) {
      const by = new Map(elements.map((e) => [e.id, e])); const out = new Set();
      for (const e of elements) { const seen = new Set(); let at = e; while (at && !seen.has(at.id)) { if (skip.includes(at.rule)) { out.add(e.id); break; } seen.add(at.id); at = by.get(at.parent); } }
      return out;
    }
    /** What a person has chosen, each of the set's categories once. @param {any} v a set's values @param {any} limit climate-life choice's @returns {{uses: Array<{kind: string, area: number|null}>, storeys: Record<string, string>}} */
    function picked(v, limit) {
      const uses = ((limit && limit.uses) || []).filter((u, i, all) => v.limits[u.kind] !== undefined && all.findIndex((x) => x.kind === u.kind) === i);
      return { uses, storeys: Object.fromEntries(Object.entries((limit && limit.storeys) || {}).filter(([, kind]) => uses.some((u) => u.kind === kind))) };
    }
    /** The storeys the elements stand on, by the model's names. @param {any[]} rows climate.compute's @returns {string[]} */
    const storeysOf = (rows) => Array.from(new Set(rows.map((r) => r.vaning).filter(Boolean)));
    /**
     * The basis against the limits of the building's uses. Several uses have one limit weighted by their areas (TEK17 § 17-2, BR18 § 298),
     * or each its own (`apart`, Finland's 2/2026 § 2): there the elements of a storey belong to the use the person has given it, and the
     * rest, the energy and the figures for the whole building are shared by area (1027/2024 § 22). While a storey has no use its
     * elements are shared too, and nothing is settled (`spread`).
     * @param {any} o climate-life build's options, with `elements` @param {any} v a set's values @param {any} limit climate-life choice's
     * @returns {{uses: Array<{kind: string, area: number|null}>, area: number|null, lines: Array<{id: string, kind: string, modules: string[], value: number|null, limit: number|null, yearly: boolean, lacks: string[], undecided: number, spread: boolean, state: 'over'|'within'|'open'|'area'}>}|null} null: no category chosen
     */
    function judge(o, v, limit) {
      const { uses, storeys } = picked(v, limit); if (!uses.length) return null;
      const out = leftOut(o.elements || [], v.skip || []);
      // The Finnish limit is the building's alone: the values of the building site (`ground`) are left out (751/2023 § 38 a).
      const ground = new Set(((o.db && o.db.standards) || []).filter((/** @type {any} */ x) => x.ground).map((/** @type {any} */ x) => x.id)); const std = o.choice.standard;
      const input = Object.assign({}, o, std && ground.size ? { choice: Object.assign({}, o.choice, { standard: { ids: std.ids.filter((/** @type {string} */ x) => !ground.has(x)), area: std.area } }) } : {}, { rows: o.rows.filter((r) => !out.has(r.id)), swap: v.swap }, v.waste ? { siteEnergy: NONE } : {});
      const areas = uses.map((u) => u.area || (uses.length === 1 && !v.net ? o.area : null) || null); const area = areas.every(Boolean) ? areas.reduce((s, a) => s + a, 0) : null; const yearly = !!v.yearly;
      const line = (id, kind, modules, most, d, by, spread = false) => {
        const list = d.modules.filter((m) => modules.includes(m.id)); const known = list.filter((m) => m.value !== null);
        const lacks = list.filter((m) => m.status !== 'whole' && !(v.waste && m.id === 'a5' && m.rows && m.rows === m.of)).map((m) => m.id);
        const raw = !by || !known.length ? null : known.reduce((s, m) => s + m.value, 0) / by / (yearly ? life.YEARS : 1); const p = 10 ** (v.round === undefined ? 6 : v.round);
        const value = raw === null ? null : Math.round(raw * p) / p;
        return { id, kind, modules, value, limit: most, yearly, lacks, undecided: d.undecided, spread, state: /** @type {any} */ (!by || most === null ? 'area' : value !== null && value > most && !spread ? 'over' : lacks.length || d.undecided || spread ? 'open' : 'within') };
      };
      if (v.apart && uses.length > 1) {
        const spread = storeysOf(input.rows).some((s) => !storeys[s]);
        /** The building as one use has it. */
        const part = (u, k) => { const of = (r) => (storeys[r.vaning] ? Number(storeys[r.vaning] === u.kind) : k); const times = (n) => (n === null || n === undefined ? n : n * k);
          return life.build(Object.assign({}, input, { rows: input.rows.filter((r) => of(r) > 0), share: of, told: Object.fromEntries(Object.entries(o.told || {}).map(([c, n]) => [c, n * k])), siteEnergy: Object.assign({}, input.siteEnergy, { total: input.siteEnergy.total * k }),
            choice: Object.assign({}, input.choice, { energy: input.choice.energy.map((e) => Object.assign({}, e, { kwh: times(e.kwh) })), own: input.choice.own.map((x) => Object.assign({}, x, { amount: times(x.amount) })) }, input.choice.standard ? { standard: { ids: input.choice.standard.ids, area: times(input.choice.standard.area) } } : {}) })); };
        return { uses, area, lines: uses.map((u, i) => line('life', u.kind, v.modules, v.limits[u.kind], part(u, area ? areas[i] / area : 1), area ? areas[i] : null, spread)) };
      }
      const d = life.build(input); const most = uses.length === 1 ? v.limits[uses[0].kind] : area ? uses.reduce((s, u, i) => s + v.limits[u.kind] * areas[i], 0) / area : null;
      return { uses, area, lines: [line('life', '', v.modules, most, d, area)].concat(v.site ? [line('site', '', v.site.modules, v.site.limit, d, area)] : []) };
    }
    const unitOf = (x) => t(x.yearly ? 'climate.limit.unit.year' : 'climate.limit.unit');
    const code = (id) => life.nameOf(id).split(',')[0];
    const num = (v, d = 1) => (v === null ? '–' : i18n.formatNumber(v, { maximumFractionDigits: d }));
    /** A line's figure against the limit, in words. @param {any} x judge's line */
    const figure = (x) => t('climate.limit.line', { modules: x.modules.map(code).join(', '), value: num(x.value), limit: num(x.limit, 2), unit: unitOf(x) });
    /** What can be said of a line. @param {any} x */
    const verdict = (x) => [t('climate.limit.state.' + (x.state === 'open' && x.value === null ? 'none' : x.state)), x.spread ? t('climate.limit.spread') : '', x.lacks.length ? t('climate.limit.lacks', { list: x.lacks.map(code).join(', ') }) : '', x.undecided ? t('climate.life.open.undecided', { n: x.undecided }) : ''].filter(Boolean).join(' ');
    const kindName = (set, kind) => t(`climate.limit.k.${set.country.toLowerCase()}.${kind}`);
    const note = (set, basis = '') => t('climate.limit.note.' + set.country.toLowerCase() + (basis ? '.' + basis : ''));
    /** The set, and from when it holds. @param {any} c current's */
    const heading = (c) => t(c.from ? 'climate.limit.from' : 'climate.limit.by', { name: c.set.name, date: c.from });
    /** The lines for the basis as a dataset and as a document: what, figure, unit, text. @param {any} c @param {any} r judge's */
    const lines = (c, r) => { if (!r) return []; const areaOf = t(c.values.net ? 'climate.limit.area.net' : 'climate.limit.area');
      return [[heading(c), null, null, null]].concat(r.uses.map((u) => [`${kindName(c.set, u.kind)}: ${areaOf}`, u.area || (r.uses.length === 1 ? r.area : null), 'm²', null]),
        r.lines.flatMap((x) => { const whose = x.kind ? kindName(c.set, x.kind) + ': ' : ''; return [[whose + x.modules.map(code).join(', '), x.value, unitOf(x), verdict(x)], [whose + t('climate.limit.most'), x.limit, unitOf(x), !x.kind && x.id === 'life' && r.uses.length > 1 ? t('climate.limit.weighted') : c.set.name]]; }), [[note(c.set), null, null, null]]); };
    return { current, leftOut, picked, storeysOf, judge, figure, verdict, kindName, note, heading, lines };
  });
})();
