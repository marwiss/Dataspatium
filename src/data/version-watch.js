// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sees when a model the person has chosen checks for gets a new version (P-351), and has them run (data/version-checks, which loads
 * then): a version saved in the workspace, a version of the same document on an OpenCDE server fetched or sent, or, when the person
 * asks for it, every change of the content, once it has rested. The small part that is loaded at start; it reads one setting of the
 * browser, fetches nothing and asks nothing. A model without chosen checks costs nothing.
 *
 * The choices are lines, one per model whatever dataset holds its latest version: {datasetId, documentId, name, checks, when:
 * 'version'|'change', saved, index, runs}, where `saved` and `index` are the last saved version and server version that were seen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/version-watch', ['data/datasets', 'platform/storage/idb'], (datasets, idb) => {
    const SETTING = 'versionchecks';
    /** How long the content rests before the checks run, in milliseconds. */
    const limits = { version: 1500, change: 20000 };
    /** The runs that wait or are at work, per dataset, and the content last seen of each. */
    const waiting = new Map(); const seen = new Map();
    const documentOf = (meta) => { const cde = meta && meta.source && meta.source.cde; return cde && cde.documentId ? String(cde.documentId) : ''; };
    const indexOf = (meta) => { const cde = meta && meta.source && meta.source.cde; return (cde && Number(cde.versionIndex)) || 0; };
    const savedOf = (meta) => Math.max(0, ...((meta && meta.versions) || []).map((v) => Number(v.n) || 0));

    /** @returns {Promise<any[]>} */
    async function lines() { const got = await idb.getSetting(SETTING, []); return Array.isArray(got) ? got : []; }
    /** The line of a model: by its dataset, else by its document on a server. @param {any[]} all @param {any} meta */
    function lineOf(all, meta) {
      const doc = documentOf(meta);
      return all.find((l) => l.datasetId === meta.id) || (doc ? all.find((l) => l.documentId === doc) : null) || null;
    }
    /** One line changed or made, or dropped when `change` gives null. @param {any} meta the model @param {(line: any) => any} change */
    async function update(meta, change) {
      let next = /** @type {any} */ (null);
      // In one go in the browser's database: a choice made while a run is saved, here or in another tab, stands beside it (P-2077).
      await idb.changeSetting(SETTING, [], (was) => {
        const all = Array.isArray(was) ? was : []; const old = lineOf(all, meta);
        next = change(old || { datasetId: meta.id, documentId: documentOf(meta), name: meta.name, checks: [], when: 'version', saved: savedOf(meta), index: indexOf(meta), runs: [] });
        const kept = all.filter((l) => l !== old);
        return next ? kept.concat([next]) : kept;
      });
      tell(meta);
      return next;
    }
    const tell = (/** @type {any} */ meta) => { for (const fn of [...told]) { try { fn(meta); } catch (err) { D.log('version-watch', err); } } };
    /** The models whose checks run by themselves now, with how many runs. @type {Map<string, number>} */ const running = new Map();
    /** @param {any} meta @param {1|-1} n */
    function runs(meta, n) { const now = (running.get(meta.id) || 0) + n; if (now > 0) running.set(meta.id, now); else running.delete(meta.id); tell(meta); }
    /** @type {Set<(meta: any) => void>} */ const told = new Set();
    /** Told the model whose line has changed (a choice made, or checks that have run, P-2073), or whose checks begin or end by themselves (P-2077). @param {(meta: any) => void} fn @returns {() => void} no longer told */
    function subscribe(fn) { told.add(fn); return () => { told.delete(fn); }; }

    /** What is new in a model its line has not seen: 'version', 'change' or ''. @param {any} line @param {any} meta @param {boolean} changed */
    function newsOf(line, meta, changed) {
      if (!line || !line.checks.length) return '';
      if (indexOf(meta) > (line.index || 0)) return 'version';
      if (meta.id !== line.datasetId) return '';
      if (savedOf(meta) > (line.saved || 0)) return 'version';
      return line.when === 'change' && changed ? 'change' : '';
    }

    /**
     * An event of the datasets (datasets.subscribe). @param {string} type @param {any} payload @param {(meta: any, against: Record<string, any>) => void} [done]
     * told the model and the run against the one before (data/version-checks.against) when the checks have run
     */
    async function on(type, payload, done) {
      if ((type !== 'created' && type !== 'updated') || !payload || payload.kind !== 'model' || payload.trashed || (payload.model && payload.model.format === 'dxf')) return;
      const marker = datasets.contentMarker(payload.id);
      // A file just opened has neither been written to nor replaced: its marker begins and ends with 0.
      const changed = seen.has(payload.id) ? seen.get(payload.id) !== marker : !!marker && !/^0\|.*\|0$/.test(marker);
      seen.set(payload.id, marker);
      const line = lineOf(await lines(), payload);
      const what = newsOf(line, payload, changed);
      if (!what) return;
      const old = waiting.get(payload.id);
      if (old) clearTimeout(old.timer);
      const kind = what === 'version' || (old && old.what === 'version') ? 'version' : 'change';
      waiting.set(payload.id, { what: kind, timer: setTimeout(async () => {
        waiting.delete(payload.id);
        try {
          const meta = await datasets.get(payload.id);
          if (!meta) return;
          runs(meta, 1);
          try {
            await D.ensure(['kontrollera'], async () => {
              const checks = D.require('data/version-checks');
              const after = await checks.run(meta, kind);
              if (after && done) done(meta, checks.against(after));
            });
          } finally { runs(meta, -1); }
        } catch (err) { D.log('version-checks', err); }
      }, limits[kind]) });
    }
    return { limits, lines, lineOf, update, subscribe, running: (/** @type {string} */ id) => running.has(id), newsOf, on, documentOf, indexOf, savedOf };
  });
})();
