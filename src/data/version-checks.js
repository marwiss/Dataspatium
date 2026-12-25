// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks a person has chosen to run at each new version of a model (P-351; data/version-watch says when): Modellhälsa,
 * Designkontroller, the file against its schema (IFClite) and the workspace's IDS files (data/ids-check). All of them run in the
 * browser without Python and without the network. Each run is kept with the number of findings per check, so that a version shows
 * against the one before; the latest result is also kept where the checks' own cards read it (data/ifc-validation).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/version-checks', ['data/version-watch', 'data/datasets', 'data/ifc-validation', 'analysis/model', 'analysis/model-health', 'analysis/design-checks'], (watch, datasets, validation, tools, health, design) => {
    /** The checks every model has; an IDS file of the workspace is `ids:<its dataset>`. */
    const CHECKS = ['health', 'design', 'schema'];
    /** The runs kept per model. */
    const KEPT = 20;
    let last = Promise.resolve();

    const failing = (r) => r.checks.filter((c) => c.status === 'fail').reduce((n, c) => n + c.count, 0);
    /** What one check gives of a model, in its own form; nothing is kept. @param {string} check @param {string} id @returns {Promise<any>} */
    async function answer(check, id) {
      if (check === 'health') return health.run(id);
      if (check === 'design') return design.run(id, design.limitsNow());
      if (check === 'schema') return tools.schemaCheck(id);
      const ids = await datasets.get(check.slice(4));
      const file = ids ? await D.require('ui/bearbeta/ids-lint-view').originalOf(ids.id) : null;
      if (!file) throw new Error(D.t('versioncheck.err.ids'));
      return Object.assign(await tools.idsCheck(id, file), { name: ids.name, fileName: (ids.source || {}).fileName || '' });
    }
    /** One check of a model: how many findings, and how many of its parts need Python. @param {string} check @param {string} id */
    async function one(check, id) {
      const r = await answer(check, id);
      if (check === 'health' || check === 'design') {
        const checks = r.checks.filter((c) => c.count).map((c) => ({ id: c.id, severity: c.severity, count: c.count }));
        const all = await validation.record(id, check, { checks, ...validation.triedOf(r) });
        // The whole answer too, so that the check's own card shows what was found and not only that it was tried (ui/kinds/check-memory).
        await validation.keepAnswer(id, check, String((validation.latestOf(all, check) || {}).at || ''), r);
        return { n: failing(r), checks };
      }
      if (check === 'schema') {
        await validation.record(id, 'schema', validation.localResult('validate', r, { express: false }));
        return { n: r.total };
      }
      await validation.record(id, 'ids', validation.localResult('ids', r, { file: r.name, fileName: r.fileName }));
      // A specification that asks for an element the model lacks fails without a failed check.
      return { n: r.summary.checks_fail + validation.verdicts(r).filter((v) => v.verdict === 'fail' && !v.fail).length, python: r.summary.python || 0 };
    }

    /**
     * The chosen checks run on a model's current content, after any run at work, and the run kept.
     * @param {any} meta the model @param {'version'|'change'|'asked'} [why]
     * @returns {Promise<any|null>} the line with the run first in `runs`, or null when no checks are chosen
     */
    function run(meta, why = 'asked') {
      const mine = last.then(async () => {
        const line = watch.lineOf(await watch.lines(), meta);
        if (!line || !line.checks.length) return null;
        const results = {};
        for (const check of line.checks) {
          try { results[check] = await one(check, meta.id); } catch (err) { results[check] = { n: null, error: String((err && err.message) || err) }; }
        }
        const saved = watch.savedOf(meta); const index = watch.indexOf(meta);
        const version = (meta.versions || []).find((v) => Number(v.n) === saved);
        const label = why === 'change' ? '' : index && index > (line.index || 0) ? D.t('versioncheck.server', { n: index }) : version && saved > (line.saved || 0) ? version.label : '';
        return watch.update(meta, (l) => Object.assign({}, l, { datasetId: meta.id, documentId: watch.documentOf(meta) || l.documentId, name: meta.name, saved: Math.max(saved, meta.id === l.datasetId ? l.saved || 0 : 0), index: Math.max(index, l.index || 0),
          runs: [{ at: new Date().toISOString(), why, label, datasetId: meta.id, results }].concat(l.runs || []).slice(0, KEPT) }));
      });
      last = mine.catch(() => {});
      return mine;
    }

    /**
     * A run against the one before it that had the same check: per check {n, before, state: 'worse'|'better'|'same'|'first'|'error'}.
     * @param {any} line @param {number} [at] the run's place in `runs`
     */
    function against(line, at = 0) {
      const run = line.runs[at]; const out = {};
      for (const [check, r] of Object.entries(run ? run.results : {})) {
        const prior = line.runs.slice(at + 1).map((x) => x.results[check]).find((x) => x && x.n !== null && x.n !== undefined);
        out[check] = { n: r.n, before: prior ? prior.n : null, error: r.error || '', python: r.python || 0, ...(r.checks ? { checks: r.checks } : {}),
          state: r.n === null ? 'error' : !prior ? 'first' : r.n > prior.n ? 'worse' : r.n < prior.n ? 'better' : 'same' };
      }
      return out;
    }
    return { CHECKS, KEPT, answer, one, run, against };
  });
})();
