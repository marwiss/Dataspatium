// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A railway's lines tried against the railway authority's figures (P-1960): data/rail-rules over data/road-reading's lines, with the set in
 * effect (data/ruleset-choice), in analysis/model-health's form. An exceptional figure is told apart and is never a pass, and a measure
 * without a figure for the speed and the trains is said not to be tried. Nothing is written in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/cant-checks', ['data/datasets', 'data/road-reading', 'data/road-rules', 'data/rail-rules', 'data/ruleset-choice', 'data/line-report', 'data/alignment', 'analysis/model-health', 'analysis/defects', 'ui/i18n'], (datasets, reading, roadRules, rules, choice, lineReport, alignment, health, defects, i18n) => {
    const { t } = i18n; const EXAMPLES = 50; const FASTEST = 360;
    /** The set in effect that has figures for a track, or null. */
    const ruleSet = () => { const f = choice.figures('rail'); return f.set && f.values && f.values.track ? f.set : null; };
    /** Whether the check is for this model: one with a railway and lines, where the country has figures. @param {any} ds */
    const offered = (ds) => lineReport.offered(ds) && ((ds && ds.model && ds.model.facilities) || []).some((/** @type {any} */ x) => x && /^IfcRailway/i.test(x.type)) && !!ruleSet();
    /** The names of the model's lines. @param {string} id @returns {Promise<Array<{id: number, name: string}>>} */
    const linesOf = async (id) => (await reading.linesOf(await reading.sourceOf(id))).filter((x) => x.line && !x.a.shared).map((x) => ({ id: x.id, name: x.name }));
    /** What each check needs of a line beside its plan. */
    const NEEDS = { profile: ['S10', 'S11', 'S12'], cant: ['S02', 'S03', 'S04', 'S05', 'S06'] };

    /** @param {string} id a model's @param {any} o data/rail-rules' choices, and `line`, one line's id or 0 for all @returns {Promise<any>} */
    async function run(id, o) {
      const t0 = performance.now(); const ds = await datasets.get(id); const set = ruleSet(); if (!set) throw new Error(t('rail.cant.err.rules')); if (!(o.v > 0 && o.v <= FASTEST)) throw new Error(t('rail.cant.err.speed', { most: FASTEST }));
      const all = (await reading.linesOf(await reading.sourceOf(id))).filter((x) => !o.line || x.id === o.line); const { track } = choice.figures('rail').values || {}; const read = all.filter((x) => x.line);
      const unread = /** @type {any[]} */ (all.filter((x) => !x.line).map((x) => ({ key: 'plan', name: x.name, checks: rules.CHECKS.map((c) => c.id) })));
      // Of a line without superelevation in the file it is not known whether the track has any, so what rests on it is not tried.
      const rows = read.flatMap((x) => rules.tryLine(Object.assign({}, x.line, x.a.shared ? { plan: [] } : {}), track, o).filter((r) => x.line.cants.length || !NEEDS.cant.includes(r.check)).map((r) => Object.assign({ id: x.id, guid: x.guid, typ: '', namn: x.name }, r)));
      for (const x of read) { if (!x.line.profile.length) unread.push({ key: 'profile', name: x.name, checks: NEEDS.profile }); if (!x.line.cants.length) unread.push({ key: 'cant', name: x.name, checks: NEEDS.cant }); }
      const checks = Object.fromEntries(rules.CHECKS.map((c) => {
        const mine = rows.filter((r) => r.check === c.id); const fails = mine.filter((r) => r.state === 'fail'); const found = fails.concat(mine.filter((r) => r.state === 'ask'));
        if (mine.some((r) => r.state === 'none')) unread.push({ key: 'none', name: c.id, checks: [c.id] });
        return [c.id, { count: found.length, ids: Array.from(new Set(found.map((r) => r.id))), examples: found.slice(0, EXAMPLES), found, level: fails.length ? undefined : 'info' }];
      }));
      const r = health.resultOf({ checks }, { datasetId: id, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, rules.CHECKS); const left = new Set(unread.flatMap((u) => u.checks));
      for (const c of r.checks) if (c.status === 'pass' && (left.has(c.id) || !rows.some((x) => x.check === c.id && x.state === 'ok'))) c.status = left.has(c.id) ? 'unread' : 'off';
      return Object.assign(r, { at: new Date().toISOString(), exempt: rows.filter((x) => x.state === 'ask').length, unread, rows, lines: all.length, set: set.id, edition: set.name, choices: Object.assign({}, o) });
    }

    const num = (/** @type {number} */ v, d = 1) => i18n.formatNumber(v, { maximumFractionDigits: d });
    const station = (/** @type {number} */ v) => alignment.stationText(v, (/** @type {number} */ x) => i18n.formatNumber(x, { maximumFractionDigits: 3, useGrouping: false }));
    const MM = ['applied', 'step', 'deficiency', 'excess', 'jump']; const MILLE = ['grade', 'break'];
    /** What a measure is shown in, and how many of the unit one of its own is. @param {any} x @returns {[string, number]} */
    const unitOf = (x) => (MM.includes(x.kind) ? ['mm', 1] : MILLE.includes(x.kind) ? ['‰', 1000] : ['m', 1]);
    const measure = (/** @type {any} */ x, /** @type {number} */ v) => { const [unit, times] = unitOf(x); return `${num(v * times, unit === '‰' ? 2 : 1)} ${unit}`; };
    /** What was measured, what is asked and by which requirement. @param {any} _c @param {any} x @returns {string} */
    const detail = (_c, x) => [t('road.report.at', { station: station(x.station) }), x.kind === 'element' ? t('rail.cant.kind.element') : `${t('rail.cant.kind.' + x.kind)} ${measure(x, x.value)}`,
      x.asked === null ? '' : t(x.most ? 'road.line.most' : 'road.line.least', { v: measure(x, x.asked) }), x.state === 'ask' ? t('rail.cant.ask', { v: measure(x, x.lower) }) : '', x.rule].filter(Boolean).join(' · ');
    /** Every measure as a row. @param {any} r run's */
    const tableOf = (r) => ({ columns: ['line', 'station', 'what', 'value', 'asked', 'lower', 'unit', 'state', 'rule', 'edition'].map((k) => ({ name: t(k === 'lower' ? 'rail.cant.col.lower' : 'road.line.col.' + k), type: ['value', 'asked', 'lower'].includes(k) ? 'number' : 'text' })),
      rows: r.rows.map((/** @type {any} */ x) => { const [unit, times] = unitOf(x); const v = (/** @type {number|null} */ n) => (n === null || x.kind === 'element' ? null : Number((n * times).toFixed(3)));
        return [x.namn, station(x.station), t('rail.cant.kind.' + x.kind), v(x.value), v(x.asked), v(x.lower), x.kind === 'element' ? '' : unit, t(x.state === 'ask' ? 'rail.cant.state.ask' : 'road.line.state.' + x.state), x.rule, r.edition]; }) });
    /** What the lines were tried for, in one line. @param {any} o run's choices */
    const forOf = (o) => t('rail.cant.for', { v: num(o.v), category: o.category, track: t('rail.cant.track.' + o.track) });
    /** The findings as defects for ui/share/defect-send, the exceptional figures among them. @param {string} id @param {any} r run's */
    const defectsOf = (id, r) => defects.ofRun(id, 'road', 'rail.cant', r, (c, x) => `${detail(c, x)} · ${r.edition} · ${forOf(r.choices)}`);
    return { FASTEST, offered, linesOf, run, detail, tableOf, forOf, defectsOf };
  });
})();
