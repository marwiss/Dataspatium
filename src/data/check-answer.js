// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How a check or an analysis is run by a command (F819 a), and the one answer they all give. `checkOf` and `analysisOf` take a post
 * of data/check-register, a dataset and its arguments, and hand them to data/check-runs or data/analysis-runs, which use the same
 * modules as the cards and panels. A runner gives its table (columns, rows), what was tried and what was not.
 *
 * What was not tried is never "no findings": a check's `status` is `none` only when nothing in it was left untried. A thing it
 * could not try, a consent nobody can give, a dataset without what it looks for and a missing Python all stand in `untried` with
 * their reasons. Nothing here changes a dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-answer', ['data/check-register', 'platform/tier', 'data/datasets'], (register, tier, datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const MOST = 200;
    /** The national cards are shown for their own country, as in Kontrollera. @param {any} e a post */
    const national = (e) => !e.covers.some((/** @type {string} */ c) => c.startsWith('check:')) || !D.has('data/country') || e.covers.some((/** @type {string} */ c) => !c.startsWith('check:') || D.require('data/country').shows('card:' + c.slice(6)));
    /** Whether the tier and the country in effect show a post. @param {any} e */
    const shown = (e) => e.for.some((/** @type {string} */ k) => tier.shows('kind:' + k)) && national(e);
    /** A post as a row of the lists. @param {any} e */
    const rowOf = (e) => { const [group, id] = e.address.split('.'); return { address: e.address, id, group, for: e.for.join(', '), title: e.summary[D.require('ui/i18n').language() === 'sv' ? 'sv' : 'en'], writes: false, needs: e.needs }; };
    /** The posts of a list, those for one kind when it is given. @param {'check'|'analysis'} list @param {string} [kind] */
    const listed = (list, kind) => register.of(list).filter((/** @type {any} */ e) => shown(e) && (!kind || e.for.includes(kind))).map(rowOf);
    /** @param {string} name an address or a name @param {'check'|'analysis'} list @returns {any} */
    function find(name, list) {
      const e = register.entry(name, list);
      if (!e || !e.address.startsWith(list + '.')) throw new Error(t('commands.err.' + list, { name: String(name) }));
      for (const k of e.for) if (e.for.length === 1) tier.guard('kind:' + k);
      if (!national(e)) throw new Error(t('commands.err.national', { name: e.address }));
      return e;
    }

    /** The arguments given, by the names the module has for them, each times its factor. @param {any} args @param {Record<string, string|[string, number]>} names */
    function given(args, names) {
      const out = /** @type {Record<string, any>} */ ({});
      for (const [from, to] of Object.entries(names)) if (args[from] !== undefined && args[from] !== null) out[Array.isArray(to) ? to[0] : to] = Array.isArray(to) ? args[from] * to[1] : args[from];
      return out;
    }
    /** One of a list by its name or one of the other keys, refused in words when none or several are. @param {any[]} list @param {string} ref @param {string[]} keys @param {string} what */
    function one(list, ref, keys, what) {
      const hits = list.filter((x) => keys.some((k) => String(x[k] || '') === ref)); const loose = hits.length ? hits : list.filter((x) => String(x.name || '').toLowerCase() === ref.trim().toLowerCase());
      if (loose.length !== 1) throw new Error(t(loose.length ? 'commands.err.ambiguous' : 'commands.err.missing', { what: t('commands.what.' + what), ref }));
      return loose[0];
    }
    /** Another dataset by id or name. @param {string} ref @param {(d: any) => boolean} fits */
    const other = async (ref, fits) => one((await datasets.list()).filter((/** @type {any} */ d) => !d.trashed && fits(d)), ref, ['id', 'name'], 'dataset');

    /** A thing not tried. @param {string} why @param {string} reason @param {string[]} [checks] */
    const left = (why, reason, checks = []) => ({ why, reason, checks });
    /**
     * Python starts only on the person's action: a run nobody watches takes what is there with the consents kept, and a read from
     * outside waits for a Python that is running. @param {any} ctx @returns {Promise<any|null>} what stands in the way
     */
    async function pythonFor(ctx) {
      const python = D.groups.loaded('engines') || !ctx || ctx.trusted ? (await D.ensure(['engines'], () => D.require('data/python-bridge'))).bridge : null;
      if (python && (python.state === 'ready' || python.state === 'busy')) return null;
      if (ctx && ctx.unattended && python) { await python.start({ ask: false }); return null; }
      return ctx && ctx.trusted ? null : left('python', t('commands.check.python'));
    }
    /**
     * Runs a post. @param {any} e @param {any} ds the dataset's record @param {any} args checked @param {any} ctx the command's ({trusted, unattended, signal})
     * @returns {Promise<any>} a runner's answer: {columns, rows, total, status?, summary, checks?, facts?, untried, notes}
     */
    async function made(e, ds, args, ctx) {
      const nothing = (/** @type {any} */ u) => ({ columns: [], rows: [], checks: [], facts: [], untried: [u], notes: [], summary: '' });
      const kind = ds.kind || 'table'; if (!e.for.includes(kind)) throw new Error(t('commands.err.kind', { name: ds.name, address: e.address, kinds: e.for.join(', ') }));
      const [list, id] = e.address.split('.');
      try {
        if (e.needs.includes('python')) { const no = await pythonFor(ctx); if (no) return nothing(no); }
        const runs = list === 'check' ? await D.ensure(['kontrollera'], () => D.require('data/check-runs')) : await D.ensure(['analysera'], () => D.require('data/analysis-runs'));
        const got = await runs.RUNS[id](ds, args, ctx || {});
        return got.absent ? nothing(left('absent', got.absent)) : got;
      } catch (err) {
        const x = /** @type {any} */ (err);
        // A consent that nobody can give, or that was refused, leaves the check untried: it is no fault of the dataset.
        if (x && x.name === 'ConsentError') return nothing(left(x.reason === 'unattended' ? 'consent' : 'refused', String(x.message || x)));
        throw err;
      }
    }
    const plain = (/** @type {any} */ v) => (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v)) ? null : v);
    /** The common part of the two answers. @param {any} e @param {any} ds @param {any} got @param {number|null|undefined} limit */
    function common(e, ds, got, limit) {
      const most = Math.max(1, Math.min(MOST, Number(limit) || 50)); const total = Math.max(got.rows.length, got.total || 0); const rows = got.rows.slice(0, most);
      return { address: e.address, dataset: { id: ds.id, name: ds.name }, summary: got.summary || '', columns: got.columns.map((/** @type {any} */ c) => (typeof c === 'string' ? c : c.name)), rows: rows.map((/** @type {any[]} */ r) => r.map(plain)), total, truncated: total > rows.length, untried: got.untried || [], notes: (got.notes || []).filter(Boolean) };
    }
    /** @param {any} ds @param {string} name @param {any} args @param {number|null|undefined} limit @param {any} ctx */
    async function checkOf(ds, name, args, limit, ctx) {
      const e = find(name, 'check'); const got = await made(e, ds, args, ctx); const checks = got.checks || []; const out = common(e, ds, got, limit);
      const found = checks.some((/** @type {any} */ c) => c.status === 'fail' || c.status === 'warn' || c.status === 'info'); const tried = found || checks.some((/** @type {any} */ c) => c.status === 'pass');
      return Object.assign({ status: found ? 'findings' : !tried ? 'untried' : out.untried.length ? 'partly' : 'none' }, out, { checks });
    }
    /** @param {any} ds @param {string} name @param {any} args @param {number|null|undefined} limit @param {any} ctx */
    async function analysisOf(ds, name, args, limit, ctx) {
      const e = find(name, 'analysis'); const got = await made(e, ds, args, ctx); const out = common(e, ds, got, limit); const facts = got.facts || [];
      return Object.assign({ status: !got.columns.length && !facts.length ? 'untried' : out.untried.length ? 'partly' : 'done' }, out, { facts });
    }
    return { listed, find, rowOf, shown, left, given, one, other, checkOf, analysisOf };
  });
})();
