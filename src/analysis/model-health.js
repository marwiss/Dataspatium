// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Model health (UL-124, after the checks H01–H15 of bim-skills' model health): one pass over an IFC model's file in the ifc-step
 * worker, without Python and without geometry, every check with its severity (critical, major, minor, info), its count, examples
 * and the elements to mark. H11, the schema, is the schema check's (the card Validering in Kontrollera) and is listed as such.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/model-health', ['data/datasets', 'data/model', 'data/ifc-step', 'ui/i18n'], (datasets, model, ifcStep, i18n) => {
    /** The checks in their order, each with its severity when it fails. */
    const CHECKS = [
      { id: 'H01', severity: 'critical' }, { id: 'H02', severity: 'major' }, { id: 'H03', severity: 'critical' }, { id: 'H04', severity: 'major' },
      { id: 'H05', severity: 'major' }, { id: 'H06', severity: 'major' }, { id: 'H07', severity: 'minor' }, { id: 'H08', severity: 'minor' },
      { id: 'H09', severity: 'minor' }, { id: 'H10', severity: 'info' }, { id: 'H11', severity: 'major', elsewhere: true },
      { id: 'H12', severity: 'major' }, { id: 'H13', severity: 'major' }, { id: 'H14', severity: 'major' }, { id: 'H15', severity: 'major' }, { id: 'H16', severity: 'critical' },
    ];
    const SEVERITIES = ['critical', 'major', 'minor', 'info'];
    const STATUS = { fail: 0, info: 1, pass: 2, elsewhere: 3 };

    /**
     * Try a model dataset's file.
     * @param {string} datasetId
     * @returns {Promise<any>} {datasetId, name, schema, unit, parts, seconds, counts: {critical, major, minor, info}, checks: [{id,
     *   severity, status: 'fail'|'info'|'pass'|'elsewhere', count, examples, ids}]}, the failing first by severity, then the informing,
     *   the passed and H11
     */
    async function run(datasetId) {
      const ds = await datasets.get(datasetId);
      const original = ds ? await model.original(datasetId) : null;
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : datasetId }));
      const t0 = performance.now();
      const raw = await ifcStep.health(original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes));
      return resultOf(raw, { datasetId, name: ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10 });
    }

    /**
     * The worker's answer as the card shows it. @param {any} raw healthOf's result
     * @param {{datasetId?: string, name?: string, seconds?: number}} [info] @param {Array<{id: string, severity: string, elsewhere?: boolean}>} [list] other
     * checks in the same form (analysis/design-checks) @returns {any}
     */
    function resultOf(raw, info = {}, list = CHECKS) {
      const checks = list.map((c, order) => {
        if (c.elsewhere) return { id: c.id, severity: c.severity, status: 'elsewhere', count: 0, examples: [], ids: [], order };
        const got = (raw.checks && raw.checks[c.id]) || { count: 0, examples: [], ids: [] };
        const status = !got.count ? 'pass' : got.level === 'info' ? 'info' : 'fail';
        return { id: c.id, severity: status === 'info' ? 'info' : c.severity, status, count: got.count, examples: got.examples || [], ids: got.ids || [], order, ...(got.found ? { found: got.found } : got.said ? { said: got.said } : {}), ...(got.form ? { form: got.form } : {}) };
      });
      checks.sort((a, b) => STATUS[a.status] - STATUS[b.status] || SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.order - b.order);
      const counts = Object.fromEntries(SEVERITIES.map((s) => [s, checks.filter((c) => (c.status === 'fail' || c.status === 'info') && c.severity === s).length]));
      return { datasetId: info.datasetId || '', name: info.name || '', schema: raw.schema || '', unit: raw.unit || '', parts: raw.parts || 0, seconds: info.seconds || 0, counts, checks: checks.map(({ order, ...c }) => c) };
    }

    /** The key of a check's words (`why`, `fix`), its schema's own when the check has a form. @param {string} key the card's prefix @param {any} check @param {string} what */
    const wordKey = (key, check, what) => `${key}.${check.id}.${what}${check.form ? '.' + check.form : ''}`;

    /**
     * What a check found in an example, in the interface's language: the worker gives a key, a number or a GlobalId.
     * @param {{id: string}} check @param {any} example @returns {string}
     */
    function detailOf(check, example) {
      const raw = String((example && example.detail) || '');
      if (!raw) return '';
      const key = `modelhealth.${check.id}.${raw}`;
      if (i18n.has(key)) return i18n.t(key);
      const n = raw.split(', ').map(parseFloat);
      const said = (v) => i18n.formatNumber(v, { maximumFractionDigits: 6 });
      switch (check.id) {
        case 'H02': return n.length === 2 && n.every(Number.isFinite) ? i18n.t(n[0] || n[1] ? 'modelhealth.H02.site' : 'modelhealth.H02.zero', { lat: said(n[0]), lon: said(n[1]) }) : raw;
        case 'H05': return i18n.t('modelhealth.H05.of', { id: raw });
        case 'H12': return Number.isFinite(n[0]) ? i18n.t('modelhealth.H12.away', { n: said(n[0]) }) : raw;
        default: return raw;
      }
    }

    /** The filter of the elements a check found, for the selection (null when it found none with an id). @param {any} check */
    function whereOf(check) {
      const ids = Array.from(new Set((check.ids || []).filter((x) => Number.isFinite(Number(x)))));
      return ids.length ? `id in (${ids.join(', ')})` : null;
    }

    return { CHECKS, SEVERITIES, run, resultOf, whereOf, wordKey, detailOf };
  });
})();
