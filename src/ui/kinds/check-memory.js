// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a check's card in Kontrollera found last (P-1255): the result is kept with the model's other results (data/ifc-validation) with
 * the sum of the file it was made of, and the whole answer beside it. A card made anew, when the person comes back to Kontrollera or
 * the app is opened again, shows the answer when it is of the model as it is now; one of an older version is only told of, since its
 * steps and marks belong to another file. The card's element carries `check`, by which the list of checks (ui/modes/model-checks)
 * runs it and follows it. A check read in Python goes on when its card is made anew while it is read (`reading`, P-3297).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/check-memory', ['data/ifc-validation'], (validation) => {
    /** The answers of this visit, which may hold what cannot be stored; by dataset and check. @type {Map<string, {at: string, value: any}>} */
    const live = new Map();
    const MOST = 60;
    const name = (ds, id) => ds.id + ':' + id;
    /** What is being read now, by dataset and check. @type {Map<string, {sum: Promise<string>, value: Promise<any>, kept: Promise<any>, done: boolean}>} */
    const going = new Map();
    /** An answer kept, as the result of the file with that sum; '' for the file as it is. */
    async function put(ds, id, value, o, sum) {
      const all = await validation.record(ds.id, id, Object.assign({}, o.found(value), sum ? { sum } : {}));
      const at = String((validation.latestOf(all, id) || {}).at || '');
      live.delete(name(ds, id)); live.set(name(ds, id), { at, value });
      if (live.size > MOST) live.delete(live.keys().next().value);
      await validation.keepAnswer(ds.id, id, at, o.store ? o.store(value) : value);
    }

    /**
     * @param {HTMLElement} el the card @param {any} ds the model @param {string} id the check
     * @param {{run: () => any, get: () => any, set: (value: any) => void, found: (value: any) => any, error?: () => string, store?: (value: any) => any}} o
     *   `get` the answer shown now, or null; `set` shows a kept answer; `found` what is kept as the result ({state: 'ok'|'warn', count}
     *   or the check's own fields); `store` the answer without what only this visit needs
     * @returns {{id: string, run: () => Promise<string>, keep: () => Promise<void>, ready: Promise<void>, look: () => Promise<void>}} `run` resolves with the error, '' when it went well, once the answer is kept;
     *   `keep` is called by the card when it has a new answer; `look` shows one that has been kept since the card was made
     */
    function of(el, ds, id, o) {
      async function keep() {
        const value = o.get();
        if (value === null || value === undefined) return;
        // A card that a newer one has replaced, since the model changed while it ran: its answer is of the version before (`sum`), not of the file as it is.
        const now = el.isConnected ? null : await D.require('data/datasets').get(ds.id).catch(() => null);
        await put(ds, id, value, o, now && ds.updatedAt && now.updatedAt !== ds.updatedAt ? 'before' : '');
      }
      const look = async () => {
        const r = validation.latestOf(await validation.results(ds.id), id);
        if (!r || o.get()) return;
        if (validation.isOld(r, r.sum ? await validation.fileSum(ds.id) : '', ds.updatedAt)) return;
        const here = live.get(name(ds, id));
        const value = here && here.at === r.at ? here.value : await validation.answerOf(ds.id, id, r.at);
        // A run that failed while the answer was read has the last word: an older answer never stands beside its error.
        if (value && !o.get() && !(o.error && o.error())) o.set(value);
      };
      const seen = () => look().catch((err) => { D.log('check-memory', err); }); const ready = seen();
      /** What is being kept: a run is done when its answer is. */ let keeping = /** @type {Promise<any>} */ (Promise.resolve());
      const memo = { id, ready, look: seen, keep: () => { const mine = keep().catch((err) => { D.log('check-memory', err); }); keeping = Promise.all([keeping, mine]); return mine; }, run: async () => { await o.run(); await keeping; return o.error ? String(o.error() || '') : ''; } };
      /** @type {any} */ (el).check = memo;
      return memo;
    }
    /**
     * A card whose check is read on its button. The page is drawn anew whenever the dataset is saved, also for a name or a source, and the
     * card with it: what is being read is therefore the check's and not the card's, and a card made meanwhile says that it goes on and
     * shows the answer or the error. The answer is of the file it was read from; when that is not the file as it is, the list says so.
     * @param {HTMLElement} el the card @param {any} ds the model @param {string} id the check
     * @param {{read: () => Promise<any>, draw: (state: {busy: boolean, error: string, denied: any, value: any, run: () => Promise<void>}) => void, found: (value: any) => any}} o
     */
    function reading(el, ds, id, o) {
      const key = name(ds, id);
      const state = { busy: false, error: '', denied: /** @type {any} */ (null), value: /** @type {any} */ (null), run: () => { const job = going.get(key); return follow(job && !job.done ? job : begin(), true); } };
      const show = (/** @type {any} */ now) => { Object.assign(state, now); o.draw(state); };
      function begin() {
        const job = /** @type {any} */ ({ done: false, sum: validation.fileSum(ds.id) });
        job.value = job.sum.then(o.read).finally(() => { job.done = true; });
        job.kept = job.value.then(async (/** @type {any} */ value) => put(ds, id, value, o, await job.sum), () => {}).catch((/** @type {any} */ err) => { D.log('check-memory', err); }).then(() => { if (going.get(key) === job) going.delete(key); });
        going.set(key, job); return job;
      }
      async function follow(/** @type {any} */ job, mine = false) {
        show({ busy: true, error: '', denied: null, value: null });
        try {
          const value = await job.value;
          show({ busy: false, value: mine || (await job.sum) === (await validation.fileSum(ds.id)) ? value : null });
        } catch (err) { show({ busy: false, error: String((err && err.message) || err), denied: err }); }
        await job.kept;
      }
      o.draw(state);
      of(el, ds, id, { run: state.run, get: () => state.value, error: () => state.error, found: o.found, set: (value) => { if (!state.busy) show({ value }); } });
      const job = going.get(key); if (job) follow(job);
    }
    /**
     * A number of findings as a result. With nothing tried it is no clean bill (G499). @param {number} count
     * @param {{tried?: number, left?: number}} [o] how much could be tried, and how much of what was asked for could not
     */
    const counted = (count, o = {}) => ({ state: count ? 'warn' : o.tried === 0 ? 'empty' : 'ok', count, ...(o.tried === undefined ? {} : { tried: o.tried }), ...(o.left ? { left: o.left } : {}) });
    return { of, reading, counted };
  });
})();
