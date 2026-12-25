// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's lines tried against the road authority's figures (P-1941): data/road-rules over data/road-reading's lines, with the set in
 * effect (data/ruleset-choice), in analysis/model-health's form. A measure under what is asked is a fault, one that only the client can
 * approve is told apart, and one without a figure for the speed is not tried and never passed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/line-checks', ['data/datasets', 'data/road-reading', 'data/road-rules', 'data/road-parts', 'data/ruleset-choice', 'data/ifc-step', 'data/line-report', 'data/alignment', 'analysis/model-health', 'analysis/defects', 'ui/i18n'], (datasets, reading, roadRules, roadParts, choice, ifcStep, lineReport, alignment, health, defects, i18n) => {
    const { t } = i18n; const EXAMPLES = 50;
    /** The set in effect that has figures for a line, or null. */
    const ruleSet = () => { const f = choice.figures('road'); return f.set && f.values && f.values.line ? f.set : null; };
    /** Whether the check is for this model: one with lines that is no railway, where the country has figures. @param {any} ds */
    const offered = (ds) => { const has = (/** @type {RegExp} */ re) => ((ds && ds.model && ds.model.facilities) || []).some((/** @type {any} */ x) => x && re.test(x.type)); return lineReport.offered(ds) && (has(/^IfcRoad/i) || !has(/^IfcRailway/i)) && !!ruleSet(); };
    /** The speeds the model's road parts say, and the names of its lines. @param {string} id @returns {Promise<{speeds: number[], lines: Array<{id: number, name: string}>}>} */
    async function known(id) {
      const src = await reading.sourceOf(id); const lines = (await reading.linesOf(src)).filter((x) => x.line && !x.a.shared); const { parts } = await ifcStep.details('roadparts', src.key, src.bytes);
      return { speeds: Array.from(new Set(parts.filter((/** @type {any} */ x) => /^IfcRoad/.test(x.cls) && x.speedUnit !== null).map((/** @type {any} */ x) => Number(roadParts.shownOf(x).DesignSpeed)).filter((/** @type {number} */ v) => v > 0))).sort((a, b) => /** @type {number} */ (a) - /** @type {number} */ (b)), lines: lines.map((x) => ({ id: x.id, name: x.name })) };
    }
    /** @param {string} id a model's @param {any} o data/road-rules' choices, and `line`, one line's id or 0 for all @returns {Promise<any>} */
    async function run(id, o) {
      const t0 = performance.now(); const ds = await datasets.get(id); const set = ruleSet(); if (!set) throw new Error(D.t('road.line.err.rules')); if (!roadRules.SPEEDS.includes(o.vr)) throw new Error(D.t('road.line.err.speed'));
      const all = (await reading.linesOf(await reading.sourceOf(id))).filter((x) => !o.line || x.id === o.line); const values = choice.figures('road').values || {}; const unread = all.filter((x) => !x.line).map((x) => ({ key: 'plan', name: x.name, checks: roadRules.CHECKS.map((c) => c.id) }));
      const rows = all.filter((x) => x.line).flatMap((x) => roadRules.tryLine(Object.assign({}, x.line, x.a.shared ? { plan: [] } : {}), values.line, o).map((r) => Object.assign({ id: x.id, guid: x.guid, typ: '', namn: x.name }, r)));
      for (const x of all) if (x.line && !x.line.profile.length) unread.push({ key: 'profile', name: x.name, checks: ['G06', 'G07', 'G08'] });
      const checks = Object.fromEntries(roadRules.CHECKS.map((c) => {
        const mine = rows.filter((r) => r.check === c.id); const fails = mine.filter((r) => r.state === 'fail'); const asks = mine.filter((r) => r.state === 'ask'); const found = fails.concat(asks);
        if (mine.some((r) => r.state === 'none')) unread.push({ key: 'none', name: c.id, checks: [c.id] });
        return [c.id, { count: found.length, ids: Array.from(new Set(found.map((r) => r.id))), examples: found.slice(0, EXAMPLES), found, level: fails.length ? undefined : 'info' }];
      }));
      const r = health.resultOf({ checks }, { datasetId: id, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, roadRules.CHECKS); const left = new Set(unread.flatMap((u) => u.checks));
      for (const c of r.checks) if (c.status === 'pass' && (left.has(c.id) || !rows.some((x) => x.check === c.id && x.state === 'ok'))) c.status = left.has(c.id) ? 'unread' : 'off';
      return Object.assign(r, { at: new Date().toISOString(), unread, rows, lines: all.length, set: set.id, edition: set.name, choices: Object.assign({}, o) });
    }
    const num = (/** @type {number} */ v, d = 1) => i18n.formatNumber(v, { maximumFractionDigits: d });
    const station = (/** @type {number} */ v) => alignment.stationText(v, (/** @type {number} */ x) => i18n.formatNumber(x, { maximumFractionDigits: 3, useGrouping: false }));
    /** A measure with its unit, as its kind has it. @param {any} x @param {number} v */
    const measure = (x, v) => (x.kind === 'grade' ? num(v * 100, 2) + ' %' : x.kind === 'compound' ? num(v, 2) : num(v) + ' m');
    /** What was measured, what is asked and by which requirement. @param {any} _c @param {any} x @returns {string} */
    const detail = (_c, x) => [t('road.report.at', { station: station(x.station) }), x.check === 'G05' ? t('road.line.kind.element', { type: i18n.has('align.type.' + x.kind) ? t('align.type.' + x.kind) : x.kind }) : `${t('road.line.kind.' + x.kind)} ${measure(x, x.value)}`,
      x.asked === null ? '' : t(x.most ? 'road.line.most' : 'road.line.least', { v: measure(x, x.asked) }), x.state === 'ask' ? t('road.line.ask', { v: measure(x, x.lower) }) : '', x.rule].filter(Boolean).join(' · ');
    /** Every measure as a row. @param {any} r run's */
    const tableOf = (r) => ({ columns: ['line', 'station', 'what', 'value', 'asked', 'lower', 'unit', 'state', 'rule', 'edition'].map((k) => ({ name: t('road.line.col.' + k), type: ['value', 'asked', 'lower'].includes(k) ? 'number' : 'text' })),
      rows: r.rows.map((/** @type {any} */ x) => { const k = x.kind === 'grade' ? 100 : 1; const v = (/** @type {number|null} */ n) => (n === null ? null : Number((n * k).toFixed(3))); const element = x.check === 'G05';
        return [x.namn, station(x.station), element ? detail(null, x).split(' · ')[1] : t('road.line.kind.' + x.kind), element ? null : v(x.value), v(x.asked), v(x.lower), element || x.kind === 'compound' ? '' : x.kind === 'grade' ? '%' : 'm', t('road.line.state.' + x.state), x.rule, r.edition]; }) });
    /** The findings as defects for ui/share/defect-send, those that ask for approval among them. @param {string} id @param {any} r run's */
    const defectsOf = (id, r) => defects.ofRun(id, 'road', 'road.line', r, (c, x) => `${detail(c, x)} · ${r.edition} · ${t('road.line.vr', { v: r.choices.vr })}`);
    return { offered, known, run, detail, tableOf, defectsOf };
  });
})();
