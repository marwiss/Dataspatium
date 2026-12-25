// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What in a model seems to have the wrong IFC class (P-2723), in the form of model health: a window drawn as a plate, a slab that
 * stands, rooms the walls enclose without a space. The rules are the core's (ifc-model-ops suspect_classes, through data/ifc-ops),
 * which scripts and agents read too; here its answer only gets the app's words. A finding is a suspicion with its reason and how sure
 * it is, and what would change it is a proposal for a person to take or leave (ui/kinds/suspects-card).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/class-suspects', ['data/datasets', 'data/ifc-validation', 'analysis/model-health', 'ui/i18n'], (datasets, validation, health, i18n) => {
    const { t } = i18n;
    /** The app's checks and the core's rules. None is graver than minor: they are suspicions. */
    const CHECKS = [
      { id: 'K01', rule: 'fills_opening', severity: 'minor' }, { id: 'K02', rule: 'leaf_in_wall', severity: 'minor' }, { id: 'K03', rule: 'door_or_window', severity: 'info' },
      { id: 'K04', rule: 'slab_stands', severity: 'minor' }, { id: 'K05', rule: 'wall_lies', severity: 'minor' }, { id: 'K06', rule: 'beam_or_column', severity: 'minor' },
      { id: 'K07', rule: 'solid_room', severity: 'minor' }, { id: 'K08', rule: 'room_missing', severity: 'info' }, { id: 'K09', rule: 'space_misplaced', severity: 'info' },
      { id: 'K10', rule: 'name_says', severity: 'info' },
    ];
    /** The findings asked for: beyond them the core tells how many more there are. */
    const MOST = 2000; const SHOWN = 20;
    const MEASURES = ['width', 'height', 'thickness', 'length', 'sill'];
    const num = (v) => i18n.formatNumber(Math.round(v * 100) / 100);

    /** A finding of the core's as an example: its words are made when it is shown (`detailOf`). @param {any} f */
    function exampleOf(f) {
      const x = { id: f.id, guid: f.global_id || '', typ: f.ifc_class || '', namn: f.name || '', storey: f.storey || '', certainty: f.certainty, to: [f.proposed_class, f.proposed_predefined_type].filter(Boolean).join(' ') };
      for (const k of MEASURES.concat('area', 'share')) if (typeof f[k] === 'number') x[k] = f[k];
      // A place has no element: its storey and where on it tell it from the others, and its box is where the mark is set.
      if (f.id === null && Array.isArray(f.at)) { x.namn = `${x.storey} (${f.at.slice(0, 2).map((v) => v.toFixed(1)).join('; ')})`; x.box = f.at.concat(f.at.slice(0, 2), f.at[2] + 2.4); }
      return x;
    }
    /** The core's steps as proposals of the check whose finding they answer. @param {any} report @returns {Record<string, any[]>} */
    function proposalsOf(report) {
      const first = new Map(); for (const f of report.findings) if (f.proposed_class && !first.has(f.id)) first.set(f.id, f);
      const out = {}; const put = (rule, p) => { (out[rule] = out[rule] || []).push(p); };
      for (const { tool, ...args } of report.steps || []) {
        const f = first.get(args.ids[0]); if (!f) continue;
        put(f.rule, { key: 'class', typ: f.ifc_class, name: f.name || '', n: args.ids.length, to: [args.ifc_class, args.predefined_type].filter(Boolean).join(' '), certainty: f.certainty, steps: [{ tool, args }] });
      }
      for (const { tool, ...args } of report.room_steps || []) {
        const rooms = args.rooms.map((r, i) => Object.assign({}, r, { name: t('ai.change.spaces.name', { n: i + 1 }) }));
        put('room_missing', { key: 'rooms', storey: args.storey, n: rooms.length, steps: [{ tool, args: Object.assign({}, args, { rooms }) }] });
      }
      return out;
    }
    /** The core's answer in model health's form. @param {any} report @param {any} ds the dataset's record @param {number} [seconds] @returns {any} */
    function resultOf(report, ds, seconds = 0) {
      const other = !!(ds.source && ds.source.owner === 'other'); const proposals = other ? {} : proposalsOf(report); const checks = {};
      for (const { id, rule } of CHECKS) {
        const found = report.findings.filter((f) => f.rule === rule).map(exampleOf);
        checks[id] = { count: ((report.rules || {})[rule] || {}).count || found.length, found, examples: found.slice(0, SHOWN), ids: found.filter((x) => x.id !== null).map((x) => x.id) };
      }
      const r = health.resultOf({ checks, schema: report.schema, parts: report.bodies }, { datasetId: ds.id, name: ds.name, seconds }, CHECKS);
      for (const c of r.checks) {
        const rule = (CHECKS.find((x) => x.id === c.id) || { rule: '' }).rule; c.proposals = proposals[rule] || [];
        if (((report.rules || {})[rule] || {}).tried !== true) c.status = 'unread';
      }
      return Object.assign(r, { other, unread_forms: (report.unread || []).length });
    }
    /** Python starts when it is not running, so only on the person's action. @param {string} datasetId @returns {Promise<any>} */
    async function run(datasetId) {
      const ds = await datasets.get(datasetId); const t0 = performance.now();
      const ops = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops'));
      const report = (await ops.coreRead('suspect_classes', [datasetId], { rules: null, limit: MOST })) || {};
      return resultOf(report, ds, Math.round((performance.now() - t0) / 100) / 10);
    }
    /** The kept result of this very file, null when it is not tried or the file is another since. @param {string} datasetId @param {any} [results] @param {string} [sum] @returns {Promise<{at: string, result: any}|null>} */
    async function kept(datasetId, results, sum) {
      const r = validation.latestOf(results || await validation.results(datasetId), 'suspects'); if (!r) return null;
      const ds = await datasets.get(datasetId);
      if (validation.isOld(r, sum === undefined ? await validation.fileSum(datasetId) : sum, ds && ds.updatedAt)) return null;
      const result = await validation.answerOf(datasetId, 'suspects', r.at);
      return result ? { at: r.at, result } : null;
    }

    /** What was measured, the class it seems to be, and how sure that is. @param {any} check @param {any} x @returns {string} */
    function detailOf(check, x) {
      return [MEASURES.filter((k) => typeof x[k] === 'number').map((k) => t('suspects.' + k, { v: num(x[k]) })).join(', '),
        typeof x.area === 'number' ? t('suspects.area', { v: num(x.area) }) : '', check.id === 'K09' && typeof x.share === 'number' ? t('suspects.share', { v: num(x.share * 100) }) : '',
        x.to ? t('suspects.to', { to: x.to }) : '', t('suspects.certainty.' + x.certainty)].filter(Boolean).join(' · ');
    }
    /** Every kept finding as a row of a table, the measures as numbers. @param {any} r the card's result @returns {{columns: any[], rows: any[][], description: string}} */
    function tableOf(r) {
      const TEXT = ['check', 'finding', 'guid', 'class', 'name', 'storey', 'proposed', 'certainty']; const NUMBER = MEASURES.concat('area');
      const rows = r.checks.flatMap((c) => (c.found || []).map((x) => [c.id, t('suspects.' + c.id), x.guid, x.typ, x.namn, x.storey, x.to, t('suspects.certainty.' + x.certainty)]
        .map((v) => v || null).concat(NUMBER.map((k) => (typeof x[k] === 'number' ? Math.round(x[k] * 1000) / 1000 : null)))));
      return { columns: TEXT.concat(NUMBER).map((k, i) => ({ name: k, type: i < TEXT.length ? 'text' : 'number', label: t('suspects.col.' + k) })), rows,
        description: t('suspects.table.about', { n: rows.length, all: r.checks.reduce((sum, c) => sum + c.count, 0), name: r.name }) };
    }
    /** A proposal in one line. @param {any} p @returns {string} */
    const rowText = (p) => (p.key === 'rooms' ? t('suspects.row.rooms', { n: p.n, storey: p.storey })
      : t('suspects.row.class', { n: p.n, typ: p.typ, name: p.name || p.typ, to: p.to, certainty: t('suspects.certainty.' + p.certainty) }));
    /** The steps of the chosen proposals: the classes before the rooms, which the walls enclose. @param {any} result @param {Set<any>} chosen @returns {any[]} */
    const stepsOf = (result, chosen) => { const all = result.checks.flatMap((c) => c.proposals || []).filter((p) => chosen.has(p)); return all.filter((p) => p.key !== 'rooms').concat(all.filter((p) => p.key === 'rooms')).flatMap((p) => p.steps); };
    return { CHECKS, resultOf, run, kept, detailOf, tableOf, rowText, stepsOf };
  });
})();
