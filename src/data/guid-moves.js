// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The GlobalIds a model's elements had before an approved change set gave them others (guid_changes, core 1.59.0: Ge nya GlobalId, Ta
 * över GlobalId), kept with the model in `_meta.guidMoves` {was: now}, so that what was written against the former still finds its
 * element: an issue's elements, a rule of the schedule, and a comparison with an earlier version. One is followed only when no object
 * has the former itself, so an undo, or a file where it came back, is right by itself. Relationships and property sets are left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/guid-moves', ['data/datasets'], (datasets) => {
    /** The most kept; the oldest go first. */
    const MOST = 20000;
    const GUID = /^[0-9A-Za-z_$]{22}$/;
    /**
     * The moves with a change set's own added: what moved before follows on, and what has gone is no longer followed.
     * @param {Record<string, string>|null|undefined} before @param {Array<{guid_was: string, ifc_class: string, guid: string|null}>} changes @returns {Record<string, string>}
     */
    function merged(before, changes) {
      const now = new Map(); const gone = new Set();
      for (const x of Array.isArray(changes) ? changes : []) {
        if (!x || !GUID.test(String(x.guid_was)) || /^Ifc(Rel|PropertySet|ElementQuantity|QuantitySet|PreDefined)/.test(String(x.ifc_class))) continue;
        if (x.guid && GUID.test(String(x.guid))) now.set(String(x.guid_was), String(x.guid)); else gone.add(String(x.guid_was));
      }
      const out = new Map();
      for (const [was, to] of Object.entries(before || {})) { const next = now.get(to) || (gone.has(to) ? '' : to); if (next && next !== was) out.set(was, next); }
      for (const [was, to] of now) out.set(was, to);
      return Object.fromEntries([...out].slice(-MOST));
    }
    /** What a dataset's elements were called: {was: now}. @param {string} id @returns {Promise<Record<string, string>>} */
    const of = async (id) => (await datasets.ensureOpen(id)).meta.guidMoves || {};
    /** Keeps what an approved change set moved, in the step's own transaction, so that Ångra takes it back. @param {{datasetId: string, engine: any}} ctx @param {any[]} changes */
    async function record(ctx, changes) {
      const handle = await datasets.ensureOpen(ctx.datasetId); const before = handle.meta.guidMoves || {}; const next = merged(before, changes);
      if (JSON.stringify(next) === JSON.stringify(before)) return;
      handle.meta.guidMoves = next;
      await ctx.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['guidMoves', JSON.stringify(next)]);
    }
    return { merged, of, record };
  });
})();
