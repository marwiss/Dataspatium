// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a check's card in Kontrollera found last (P-1255): the result is kept with the model's other results (data/ifc-validation) with
 * the sum of the file it was made of, and the whole answer beside it. A card made anew, when the person comes back to Kontrollera or
 * the app is opened again, shows the answer when it is of the model as it is now; one of an older version is only told of, since its
 * steps and marks belong to another file. The card's element carries `check`, by which the list of checks (ui/modes/model-checks)
 * runs it and follows it. The page is drawn anew whenever the dataset is saved, also for a name or a source, and the card with it: a run
 * is therefore the check's and not the card's, and a card made meanwhile says that it goes on, how far it has come, and shows the answer
 * or the error (P-3297).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/check-memory', ['data/ifc-validation'], (validation) => {
    /** The answers of this visit, which may hold what cannot be stored; by dataset and check. @type {Map<string, {at: string, value: any}>} */
    const live = new Map();
    const MOST = 60;
    const name = (ds, id) => ds.id + ':' + id;
    /** The runs that go on, by dataset and check. @type {Map<string, any>} */
    const going = new Map();
    const wordsOf = (/** @type {any} */ err) => String((err && err.message) || err);
    /** An answer kept, as the result of the file with that sum; '' for the file as it is. */
    async function put(ds, id, value, o, sum, basis) {
      const all = await validation.record(ds.id, id, Object.assign({}, o.found(value), sum ? { sum } : {}, o.basis ? { basis } : {}));
      const at = String((validation.latestOf(all, id) || {}).at || '');
      live.delete(name(ds, id)); live.set(name(ds, id), { at, value });
      if (live.size > MOST) live.delete(live.keys().next().value);
      await validation.keepAnswer(ds.id, id, at, o.store ? o.store(value) : value);
    }

    /**
     * @param {HTMLElement} el the card @param {any} ds the model @param {string} id the check
     * @param {{state: any, draw: () => void, read: (job: {tell: (x: any) => void, before: any, signal: AbortSignal}, ...args: any[]) => any, found: (value: any) => any,
     *   field?: string, get?: () => any, show?: (value: any) => void, kept?: (value: any) => any, done?: (value: any, ...args: any[]) => void, told?: (x: any) => void,
     *   basis?: () => string, busy?: string|((...args: any[]) => string), stays?: (...args: any[]) => boolean, stopped?: string, shell?: any, store?: (value: any) => any}} o
     *   `state` gets `busy`, `error` (`denied` the error itself), `stopped`, `stop` while it runs, `again` the same run once more, and the answer
     *   in `field` ('result'), unless `get` and `show` (null: none) keep it elsewhere; `read` makes the answer of what `start` was given:
     *   `tell` says how far it has come (`told`, also to a card made meanwhile), `before` is the answer that stood; `done` is what is to
     *   happen once for an answer; `kept` gives a kept answer, or another card's, as this card shows it, null when it does not fit; `found`
     *   what is kept as the result ({state: 'ok'|'warn', count} or the check's own fields); `store` the answer without what only this visit
     *   needs; `basis` what else than the file the answer is of (`workspace`): an answer or a run of another is neither shown nor followed; `busy` the word for a card that does more than this; `stays` says that the answer before is left while it runs; `stopped`
     *   what a stopped run is called in the list; `shell` where an error is logged
     * @returns {{id: string, start: (...args: any[]) => Promise<void>, run: () => Promise<string>, keep: () => Promise<void>, ready: Promise<void>, look: () => Promise<void>}} `start` for the card's buttons; `run`
     *   resolves with the error, '' when it went well, once the answer is kept; `keep` is called by the card when the person has changed
     *   the answer; `look` shows one that has been kept since the card was made
     */
    function of(el, ds, id, o) {
      const key = name(ds, id); const { state: s, draw } = o; const field = o.field || 'result'; const idle = typeof s.busy === 'string' ? '' : false;
      const get = o.get || (() => s[field]); const show = o.show || ((/** @type {any} */ value) => { s[field] = value; }); const fit = o.kept || ((/** @type {any} */ value) => value);
      const basisNow = () => (o.basis ? o.basis() : '');
      const free = () => !s.busy && !get() && !s.error && !s.stopped;
      /** The run this card follows. */ let mine = /** @type {Promise<void>|null} */ (null);
      async function keep() {
        const value = get();
        if (value === null || value === undefined) return;
        // A card that a newer one has replaced, since the model changed: its answer is of the version before (`sum`), not of the file as it is.
        const now = el.isConnected ? null : await D.require('data/datasets').get(ds.id).catch(() => null);
        await put(ds, id, value, o, now && ds.updatedAt && now.updatedAt !== ds.updatedAt ? 'before' : '', basisNow());
      }
      const look = async () => {
        const r = validation.latestOf(await validation.results(ds.id), id);
        if (!r || get()) return;
        if (o.basis && typeof r.basis === 'string' && r.basis !== basisNow()) return;
        if (validation.isOld(r, r.sum ? await validation.fileSum(ds.id) : '', ds.updatedAt)) return;
        const here = live.get(key);
        const value = here && here.at === r.at ? here.value : await validation.answerOf(ds.id, id, r.at);
        // A run that failed while the answer was read has the last word: an older answer never stands beside its error.
        const shown = value && free() ? await fit(value) : null;
        if (shown && free()) { show(shown); draw(); }
      };
      function begin(/** @type {any[]} */ args) {
        const stop = new AbortController(); const before = get(); const last = going.get(key);
        const job = /** @type {any} */ ({ args, before, basis: basisNow(), done: false, hear: new Set(), signal: stop.signal, stop: () => stop.abort(), sum: validation.fileSum(ds.id) });
        const tell = (/** @type {any} */ x) => { job.told = x; for (const fn of job.hear) fn(x); };
        job.value = job.sum.then(() => { stop.signal.throwIfAborted(); return o.read({ tell, before, signal: stop.signal }, ...args); }).then((/** @type {any} */ value) => { show(value); if (o.done) o.done(value, ...args); return value; })
          .catch((/** @type {any} */ err) => { if (!stop.signal.aborted) { D.log(id, err); if (o.shell) o.shell.log(wordsOf(err), 'error'); } throw err; }).finally(() => { job.done = true; });
        // Of the file it was read from; when that is not the file as it is, the list says so.
        // One begun after it, of another workspace or while this one was being kept, is kept after it or instead of it.
        job.kept = job.value.then(async (/** @type {any} */ value) => { if (last) await last.kept; if (get() && going.get(key) === job) await put(ds, id, value, o, await job.sum, job.basis); }, () => {}).catch((/** @type {any} */ err) => { D.log('check-memory', err); }).then(() => { if (going.get(key) === job) going.delete(key); });
        going.set(key, job); return job;
      }
      async function follow(/** @type {any} */ job, own = false) {
        const hear = (/** @type {any} */ x) => { if (o.told) o.told(x); };
        Object.assign(s, { busy: (typeof o.busy === 'function' ? o.busy(...job.args) : o.busy) || true, error: '', denied: null, stopped: false, stop: job.stop, again: () => start(...job.args) });
        if (!o.stays || !o.stays(...job.args)) show(null);
        if (job.told !== undefined) hear(job.told);
        job.hear.add(hear); draw();
        const end = { busy: idle, stop: null };
        try {
          const value = await job.value; const shown = own ? null : (await job.sum) === (await validation.fileSum(ds.id)) ? await fit(value) : null;
          Object.assign(s, end); if (shown) show(shown);
        } catch (err) {
          Object.assign(s, end, job.signal.aborted ? { stopped: true } : { error: wordsOf(err), denied: err }); if (own && job.signal.aborted) show(job.before);
        }
        mine = null; draw(); await job.kept;
      }
      /** The run on a button: one that goes on already is followed. @param {...any} args what `read` is given */
      function start(...args) {
        if (mine) return mine;
        if (s.busy) return Promise.resolve();
        const job = going.get(key); const own = !job || job.done || job.basis !== basisNow();
        mine = follow(own ? begin(args) : job, own); return mine;
      }
      const seen = () => look().catch((err) => { D.log('check-memory', err); }); const job = going.get(key);
      // A run that is done and only being kept is not followed: its answer is looked for when it is kept, and a press meanwhile is a run of its own.
      const ready = job && job.done ? job.kept.then(seen) : seen();
      /** What is being kept: a run is done when its answer is. */ let keeping = /** @type {Promise<any>} */ (Promise.resolve());
      const memo = { id, ready, look: seen, start, keep: () => { const own = keep().catch((err) => { D.log('check-memory', err); }); keeping = Promise.all([keeping, own]); return own; }, run: async () => { await start(); await keeping; return s.error || (s.stopped && o.stopped) || ''; } };
      /** @type {any} */ (el).check = memo;
      if (job && !job.done && job.basis === basisNow()) mine = follow(job);
      return memo;
    }
    /**
     * A card with nothing but its button and its answer, `draw`n from its state alone. @param {HTMLElement} el the card @param {any} ds the model @param {string} id the check
     * @param {{read: () => Promise<any>, draw: (state: {busy: boolean, error: string, denied: any, value: any, run: () => Promise<void>}) => void, found: (value: any) => any}} o
     */
    function reading(el, ds, id, o) {
      const state = { busy: false, error: '', denied: /** @type {any} */ (null), value: /** @type {any} */ (null), run: () => memo.start() }; const draw = () => o.draw(state);
      draw(); const memo = of(el, ds, id, { state, draw, field: 'value', read: () => o.read(), found: o.found });
    }
    /**
     * A number of findings as a result. With nothing tried it is no clean bill (G499). @param {number} count
     * @param {{tried?: number, left?: number}} [o] how much could be tried, and how much of what was asked for could not
     */
    const counted = (count, o = {}) => ({ state: count ? 'warn' : o.tried === 0 ? 'empty' : 'ok', count, ...(o.tried === undefined ? {} : { tried: o.tried }), ...(o.left ? { left: o.left } : {}) });
    /** What of the workspace a check against plans and the houses beside is of: which plans and other models there are. @param {any} ds the model @param {any[]} [list] the workspace's datasets */
    const workspace = (ds, list = []) => list.filter((d) => (d.kind === 'plan' || d.kind === 'model') && !d.trashed && d.id !== ds.id).map((d) => d.id).sort().join();
    return { of, reading, counted, workspace };
  });
})();
