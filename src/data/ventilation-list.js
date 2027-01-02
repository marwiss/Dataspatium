// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ventilation controls of all the models in one list (P-3354): each model with ventilation, or with an answer on its card, and each of its systems with the last control, the day the next
 * is due by and where it stands, by the card's rule (data/ventilation-control) and the logbook. Read only; a model that cannot be read is told of.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ventilation-list', ['data/datasets', 'data/ventilation-control', 'data/control-due', 'ui/i18n'], (datasets, ovk, controlDue, i18n) => {
    const t = i18n.t;
    /** @typedef {{datasetId: string, model: string, building: string, guid: string, system: string, last: string, next: string, state: 'late'|'ahead'|'first'|'exempt'|'noday'|'unsaid'}} OvkRow */
    /** Where a system stands. Pure. @param {any} r judge's @returns {OvkRow['state']} */
    const stateOf = (r) => (!r ? 'unsaid' : r.needed === 'no' ? 'exempt' : r.needed === 'first' ? 'first' : !r.next ? 'noday' : r.overdue ? 'late' : 'ahead');
    const ORDER = ['late', 'ahead', 'noday', 'unsaid', 'first', 'exempt'];
    /**
     * @param {{today?: string, signal?: AbortSignal, onProgress?: (done: number, of: number) => void}} [o]
     * @returns {Promise<{rows: OvkRow[], models: number, unread: string[]}>} the ones that are late first, then by day; unread: the models that could not be read
     */
    async function list(o = {}) {
      const today = o.today || controlDue.today(); const all = (await datasets.list()).filter((d) => d.kind === 'model'); const rows = /** @type {OvkRow[]} */ ([]); const unread = /** @type {string[]} */ ([]); let models = 0; let done = 0;
      const place = await D.ensure(['analysera'], () => D.require('analysis/logbook-place'));
      for (const d of all) {
        if (o.signal && o.signal.aborted) break;
        try {
          const x = await ovk.whole(d.id); const said = !!x.kept.building; if (said || x.systems.length || await ovk.ventilated(d.id)) {
            models++; const building = (await place.read(d.id)).buildings.map((/** @type {any} */ b) => b.name).filter(Boolean).join(', ');
            for (const s of x.systems.length ? x.systems : [{ guid: '', name: '' }]) { const facts = ovk.factsOf(x.kept, s.guid, x.made); const r = ovk.judge(facts, today); const made = facts.made.map((m) => m.day).concat(facts.last || []).sort(); rows.push({ datasetId: d.id, model: d.name, building, guid: s.guid, system: s.name, last: (r && r.last) || made[made.length - 1] || '', next: r ? r.next : '', state: stateOf(r) }); }
          }
        } catch (err) { D.log('ventilation-list', err); unread.push(d.name); }
        if (o.onProgress) o.onProgress(++done, all.length);
      }
      return { rows: rows.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.next.localeCompare(b.next) || a.model.localeCompare(b.model, undefined, { numeric: true }) || a.system.localeCompare(b.system, undefined, { numeric: true })), models, unread };
    }
    const stateText = (/** @type {OvkRow} */ r) => t('ovk.list.state.' + r.state);
    return { list, stateOf, stateText };
  });
})();
