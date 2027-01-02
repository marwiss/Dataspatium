// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The days of the models' logbooks that wait (P-2004, P-2007): upkeep, warranties and documents that end, and the ventilation control's as its card counts it (P-3334,
 * data/ventilation-control). They are kept as the setting `log-due:<dataset>` when
 * the logbook is shown, days alone without names, so that the top bar can tell at start without opening a model, asking anything or using the network. The reminder is
 * seen only in the app.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/log-due', ['platform/storage/idb', 'data/datasets', 'data/control-due'], (idb, datasets, controlDue) => {
    const PREFIX = 'log-due:'; /** How many days ahead a day counts as near. */ const SOON = 30;
    const listeners = new Set(); /** @param {() => void} fn */ function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** One change after the other: two parts of one logbook are kept at once. @type {Promise<any>} */ let turn = Promise.resolve();
    /** Keeps one part's days, when they changed. @param {string} id the model's dataset @param {string} part @param {string[]} days */
    const keep = (id, part, days) => { const next = turn.then(async () => {
      const own = days.filter(Boolean).sort(); const old = await idb.getSetting(PREFIX + id, null); const parts = Object.assign({}, old ? old.parts : {});
      if (JSON.stringify(parts[part] || []) === JSON.stringify(own)) return;
      if (own.length) parts[part] = own; else delete parts[part];
      if (Object.keys(parts).length) await idb.setSetting(PREFIX + id, { id, parts }); else await idb.deleteSetting(PREFIX + id);
      for (const fn of Array.from(listeners)) { try { fn(); } catch (err) { D.log('log-due', err); } }
    }); turn = next.catch(() => {}); return next; };
    /**
     * The days of a model by the part they open. The ventilation control may be told both on its card and as upkeep: that is one day, the earlier of the two, system by
     * system in the order of their days, and the card's stand only where the country has the card. @param {Record<string, string[]>} parts @returns {Array<[string, string]>}
     */
    function daysOf(parts) {
      const { ovk = [], 'upkeep-ovk': done = [], ...rest } = parts; const card = D.require('data/country').shows('card:ventilation') ? ovk : [];
      const out = /** @type {Array<[string, string]>} */ (Object.entries(rest).flatMap(([part, days]) => days.map((x) => [part, x])));
      for (let i = 0; i < Math.max(card.length, done.length); i++) out.push(card[i] && (!done[i] || card[i] <= done[i]) ? ['ovk', card[i]] : ['upkeep', done[i]]);
      return out;
    }
    /** How many days are past and how many near, and the model and the part of its logbook with the earliest. @param {string} [day] @returns {Promise<{overdue: number, near: number, first: string|null, part: string}>} */
    async function pending(day = controlDue.today()) {
      const kept = await idb.listSettings(PREFIX); const out = { overdue: 0, near: 0, first: /** @type {string|null} */ (null), part: '' }; if (!kept.length) return out;
      const live = new Set((await datasets.list()).map((d) => d.id)); let least = '';
      for (const { value } of kept) if (value && live.has(value.id)) for (const [part, due] of daysOf(value.parts)) {
        const { state, days } = controlDue.stateOf({ due: String(due) }, day); if (!state || days > SOON) continue;
        if (state === 'overdue') out.overdue++; else out.near++;
        if (!least || due < least) { least = String(due); out.first = value.id; out.part = part; }
      }
      return out;
    }
    return { PREFIX, SOON, subscribe, keep, pending };
  });
})();
