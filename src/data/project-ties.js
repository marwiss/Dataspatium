// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which projects on a server a dataset's data comes from, as far as it is written down: its own place on a CDE (`source.cde`, a second
 * home, a list or a search fetched there), and the datasets it was made from. A new dataset made from one of them keeps the project's
 * ids (`source.homes`), so that the tie holds when what it was made from is gone. data/ai-policy asks what the projects allow.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/project-ties', [], () => {
    /** The fields of a source that say where on a server it lies, also when the source itself is not named there. */
    const HOMES = /^(cde|other|opencde|cdeList|homes)$/;
    /** What is kept of a dataset and is not about where its data comes from. */
    const ASIDE = new Set(['versions', 'thumbnail']);
    /** @typedef {{connectorId: string, connectorName: string, host: string, projectId: string, projectName: string}} Tie */
    const keyOf = (/** @type {Tie} */ t) => JSON.stringify([t.connectorId || t.host, t.projectId]);
    /** The projects a record itself names. @param {any} record @returns {Tie[]} */
    function of(record) {
      const found = new Map();
      const walk = (/** @type {any} */ v, /** @type {any} */ at, /** @type {boolean} */ home, /** @type {number} */ depth) => {
        if (!v || typeof v !== 'object' || depth > 8) return;
        if (Array.isArray(v)) { for (const x of v.slice(0, 5000)) walk(x, at, home, depth + 1); return; }
        const here = { connectorId: String(v.connectorId || at.connectorId || ''), connectorName: String(v.connectorName || at.connectorName || ''), host: String(v.host || at.host || '') };
        if (typeof v.projectId === 'string' && v.projectId && (here.connectorId || (home && here.host))) {
          const tie = Object.assign({ projectId: v.projectId, projectName: String(v.projectName || '') }, here); const was = found.get(keyOf(tie));
          if (!was || (!was.projectName && tie.projectName)) found.set(keyOf(tie), tie);
        }
        for (const [k, x] of Object.entries(v)) if (x && typeof x === 'object' && !(depth === 0 && ASIDE.has(k))) walk(x, here, home || HOMES.test(k), depth + 1);
      };
      walk(record, {}, false, 0);
      return Array.from(found.values());
    }
    /** The datasets a record names, whatever for: what it was made from, a federation's parts, what a view of it shows. @param {any} record @returns {string[]} */
    function refs(record) {
      const { id, ...rest } = record || {}; delete rest.versions;
      return Array.from(new Set(JSON.stringify(rest).match(/\bds_[a-z0-9]{8,}\b/g) || [])).filter((x) => x !== id);
    }
    /**
     * A new dataset's source with the projects of what it was made from. Their names stay out: the dataset may be handed on.
     * @param {any} source @param {(id: string) => Promise<any>} get @returns {Promise<any>}
     */
    async function inherit(source, get) {
      if (!source || typeof source !== 'object') return source;
      const own = new Set(of({ source }).map(keyOf)); const homes = new Map();
      for (const id of refs({ source })) {
        for (const tie of of(await get(id).catch(() => null))) if (!own.has(keyOf(tie))) homes.set(keyOf(tie), { connectorId: tie.connectorId, host: tie.host, projectId: tie.projectId });
      }
      return homes.size ? Object.assign({}, source, { homes: (source.homes || []).concat(Array.from(homes.values())) }) : source;
    }
    /**
     * The dataset with the strictest mark (ISO 19650-5) that another was made of, however many steps back, as far as the sources say so and
     * what they name is there: a sensitive one, otherwise with `internal` an internal one, or null. Nothing is changed (P-3190).
     * @param {any} d @param {any[]} list every dataset there is, those in the trash too @param {boolean} internal @returns {any}
     */
    function markedOrigin(d, list, internal) {
      const byId = new Map(list.map((x) => [x.id, x])); const seen = new Set([d.id]); const next = refs({ source: d.source }); let inner = null;
      while (next.length) {
        const id = /** @type {string} */ (next.shift()); const x = byId.get(id); if (!x || seen.has(id)) continue; seen.add(id);
        if (x.sensitivity === 'sensitive') return x; if (internal && x.sensitivity === 'internal') inner = inner || x;
        next.push(...refs({ source: x.source }));
      }
      return inner;
    }
    return { of, refs, inherit, keyOf, markedOrigin };
  });
})();
