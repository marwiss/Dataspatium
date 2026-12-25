// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Text in an IFC model that looks like instructions to an AI (prompt injection): the scan of the model's original file in the IFC
 * reader's worker (data/ifc-step `injection`, rules PI01, PI02, PI06, PI09 and PI10), run once per version of the dataset and kept
 * as the check `injection` among the model's checks (data/ifc-validation), so that the card Validera modellen in Kontrollera lists
 * the findings and the AI panel warns before the assistant reads the model. The scan only reads; nothing is sent anywhere.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-injection', ['data/datasets', 'data/model', 'data/ifc-step', 'data/ifc-validation'], (datasets, model, step, validation) => {
    /** The rules, in the order the card counts them. */
    const RULES = ['PI01', 'PI02', 'PI06', 'PI09', 'PI10'];
    /** The most findings kept from one scan. */
    const MAX_FINDINGS = 500;
    /** The scans running now, by dataset and version, so that two callers share one. */
    const running = new Map();

    /** The version of a dataset the scan is kept for: its last save. @param {any} meta @returns {string} */
    const versionOf = (meta) => String((meta && meta.updatedAt) || '');

    /**
     * How many findings each rule has, in RULES' order, the rules without findings left out.
     * @param {{findings?: Array<{rule: string}>}|null} result @returns {Array<{rule: string, n: number}>}
     */
    function byRule(result) {
      const counts = new Map();
      for (const f of (result && result.findings) || []) counts.set(f.rule, (counts.get(f.rule) || 0) + 1);
      return RULES.filter((r) => counts.has(r)).map((rule) => ({ rule, n: counts.get(rule) }));
    }

    /**
     * The kept scan of a dataset when it is of its current version, or null.
     * @param {string} datasetId @param {any} [meta] the dataset's record, when the caller has it
     * @returns {Promise<{count: number, truncated: boolean, findings: any[], version: string, at: string}|null>}
     */
    async function latest(datasetId, meta) {
      const kept = (await validation.results(datasetId)).injection;
      const record = meta || (await datasets.get(datasetId));
      return kept && record && kept.version === versionOf(record) ? kept : null;
    }

    /**
     * Scans an IFC model's original file, unless a scan of this version is kept (or `force`), and keeps the result. Null for a model
     * without its own file or a DXF drawing.
     * @param {string} datasetId @param {{force?: boolean, onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{count: number, truncated: boolean, findings: Array<{id: number|null, type: string, field: string, rule: string, text: string}>, strings: number, version: string, at: string}|null>}
     */
    async function scan(datasetId, options = {}) {
      const meta = await datasets.get(datasetId);
      if (!meta || meta.kind !== 'model' || model.isDxf(meta)) return null;
      if (!options.force) { const kept = await latest(datasetId, meta); if (kept) return kept; }
      const key = `${datasetId}|${versionOf(meta)}`;
      if (running.has(key)) return running.get(key);
      const job = (async () => {
        const file = await model.original(datasetId);
        if (!file) return null;
        const out = await step.injection(file.bytes, { max: MAX_FINDINGS, onProgress: options.onProgress });
        const all = await validation.record(datasetId, 'injection', { version: versionOf(meta), count: out.count, truncated: out.truncated, strings: out.strings, findings: out.findings });
        return all.injection;
      })();
      running.set(key, job);
      try { return await job; } finally { running.delete(key); }
    }

    /**
     * A finding in one line: the instance and its type, the attribute and the rule.
     * @param {{id: number|null, type: string, field: string, rule: string}} f @returns {string}
     */
    const lineOf = (f) => [f.id ? '#' + f.id : '', f.type, f.field, f.rule].filter(Boolean).join(' · ');

    return { RULES, MAX_FINDINGS, scan, latest, byRule, lineOf, versionOf };
  });
})();
