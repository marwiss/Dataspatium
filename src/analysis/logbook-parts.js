// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The parts the building's logbook is made of beside its products (P-2001): each in a module of its own, named in `PARTS` in the order the
 * logbook has them. A part is {id, gather(modelId, events), tables(x), text(x), missing(x)}: `gather` reads what it needs as plain data (events are
 * data/log-events' read of the same version), which the review before sharing may clean, and the others are pure and give of it
 * - tables: [{id, columns: [{name, type}], rows}], whole, for Excel, CSV and the linked container; the column `guid` holds an element's GlobalId;
 * - text: [{title, lead, head, rows}], the sections of the document, in words;
 * - missing: [{code, n, of, examples}], what is not there, in the words `logbook.missing.<code>`.
 * It may have data(x) as well: what stands under its id in the logbook's data file, else all that was read.
 * A part that fails is left out and said, and never takes the logbook with it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-parts', [], () => {
    /** The modules, one line each. @type {string[]} */
    const PARTS = [
      'analysis/logbook-place',
      'analysis/logbook-events',
      'analysis/logbook-upkeep',
      'analysis/logbook-documents',
      'analysis/logbook-waste',
      'analysis/reuse',
      'analysis/system-log',
      'analysis/logbook-consumption',
      'analysis/logbook-values',
    ];
    /** @typedef {{id: string, gather: (modelId: string, events: any) => Promise<any>|any, tables: (x: any) => any[], text: (x: any) => any[], missing: (x: any) => any[]}} LogPart */
    /** @typedef {{id: string, x: any, error: string}} Gathered */
    const all = () => /** @type {LogPart[]} */ (PARTS.map((x) => D.require(x)));
    /** What each part reads of a model. @param {string} modelId @param {any} events @param {LogPart[]} [parts] @returns {Promise<Gathered[]>} */
    async function gather(modelId, events, parts = all()) {
      const out = [];
      for (const p of parts) {
        const one = { id: p.id, x: /** @type {any} */ (null), error: '' };
        try { one.x = await p.gather(modelId, events); } catch (err) { D.log('logbook-parts', p.id, err); one.error = String((err && err.message) || err); }
        out.push(one);
      }
      return out;
    }
    /** What the parts say of what was read. @param {Gathered[]|undefined} got @param {'tables'|'text'|'missing'} what @param {LogPart[]} [parts] @returns {any[]} */
    const say = (got, what, parts = all()) => (got || []).flatMap((one) => { const p = one.error ? null : parts.find((x) => x.id === one.id); return p ? p[what](one.x) : what === 'missing' && one.error ? [{ code: 'part', n: 1, examples: [one.error] }] : []; });
    /** What the parts read, by name, for the logbook's data file. @param {Gathered[]|undefined} got @param {LogPart[]} [parts] @returns {Record<string, any>} */
    const data = (got, parts = all()) => Object.fromEntries((got || []).filter((one) => !one.error).map((one) => { const p = /** @type {any} */ (parts.find((x) => x.id === one.id)); return [one.id, p && p.data ? p.data(one.x) : one.x]; }));
    return { PARTS, gather, say, data };
  });
})();
