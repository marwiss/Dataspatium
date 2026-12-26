// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How a check or an analysis is run by a command (F819 a), and the one answer they all give. `checkOf` and `analysisOf` take a post
 * of data/check-register, a dataset and its arguments, and hand them to data/check-law-runs or data/model-analysis-runs, which use the same
 * modules as the cards and panels. A runner gives its table (columns, rows), what was tried and what was not.
 *
 * What was not tried is never "no findings": a check's `status` is `none` only when nothing in it was left untried. A thing it
 * could not try, a consent nobody can give, a dataset without what it looks for and a missing Python all stand in `untried` with
 * their reasons. Nothing here changes a dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-answer', ['data/check-register', 'platform/tier', 'data/check-args'], (register, tier, { left }) => {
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
        const runs = list === 'check' ? await D.ensure(['kontrollera'], () => D.require('data/check-law-runs')) : await D.ensure(['analysera'], () => D.require('data/model-analysis-runs'));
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
    /** The common part of the two answers. @param {any} e @param {any} ds @param {any} got @param {{limit?: number|null, offset?: number|null}|null|undefined} page */
    function common(e, ds, got, page) {
      const most = Math.max(1, Math.min(MOST, Number(page && page.limit) || 50)); const from = Math.max(0, Number(page && page.offset) || 0); const total = Math.max(got.rows.length, got.total || 0); const rows = got.rows.slice(from, from + most);
      return { address: e.address, dataset: { id: ds.id, name: ds.name }, summary: got.summary || '', columns: got.columns.map((/** @type {any} */ c) => (typeof c === 'string' ? c : c.name)), rows: rows.map((/** @type {any[]} */ r) => r.map(plain)), total, truncated: rows.length > 0 && total > from + rows.length, untried: got.untried || [], notes: (got.notes || []).filter(Boolean) };
    }
    /** The class, name and GlobalId of the elements a check names by STEP id alone, beyond its examples. @param {string} id @param {{columns: string[], rows: any[][]}} out */
    async function named(id, out) {
      const at = Object.fromEntries(['class', 'name', 'guid', 'id'].map((k) => [k, out.columns.indexOf(k)])); if (Object.values(at).some((i) => i < 0)) return;
      const bare = out.rows.filter((r) => Number.isInteger(r[at.id]) && r[at.class] === null && r[at.guid] === null); if (!bare.length) return;
      const res = await (await D.require('data/datasets').ensureOpen(id)).engine.exec(`select id, typ, namn, guid from data where id in (${bare.map((r) => r[at.id]).join(', ')})`);
      const known = new Map((res[0] ? res[0].values : []).map((/** @type {any[]} */ v) => [Number(v[0]), v]));
      for (const r of bare) { const v = known.get(r[at.id]); if (v) { r[at.class] = plain(v[1]); r[at.name] = plain(v[2]); r[at.guid] = plain(v[3]); } }
    }
    /** @param {any} ds @param {string} name @param {any} args @param {{limit?: number|null, offset?: number|null}} page the rows to answer @param {any} ctx */
    async function checkOf(ds, name, args, page, ctx) {
      const e = find(name, 'check'); const got = await made(e, ds, args, ctx); const checks = got.checks || []; const out = common(e, ds, got, page); if (ds.kind === 'model') await named(ds.id, out);
      const found = checks.some((/** @type {any} */ c) => c.status === 'fail' || c.status === 'warn' || c.status === 'info'); const tried = found || checks.some((/** @type {any} */ c) => c.status === 'pass');
      return Object.assign({ status: found ? 'findings' : !tried ? 'untried' : out.untried.length ? 'partly' : 'none' }, out, { checks }, got.details ? { details: got.details } : {});
    }
    /** @param {any} ds @param {string} name @param {any} args @param {{limit?: number|null, offset?: number|null}} page the rows to answer @param {any} ctx */
    async function analysisOf(ds, name, args, page, ctx) {
      const e = find(name, 'analysis'); const got = await made(e, ds, args, ctx); const out = common(e, ds, got, page); const facts = got.facts || [];
      return Object.assign({ status: !got.columns.length && !facts.length ? 'untried' : out.untried.length ? 'partly' : 'done' }, out, { facts });
    }
    /**
     * An analysis's whole table, with its shapes, for a dataset of its own; without a table it says why.
     * @param {any} ds @param {string} name @param {any} args @param {any} ctx @returns {Promise<{address: string, columns: Array<{name: string, type?: string, label?: string}>, rows: any[][], summary: string, untried: any[]}>}
     */
    async function tableOf(ds, name, args, ctx) {
      const e = find(name, 'analysis'); const got = await made(e, ds, args, ctx); const from = got.whole || got; const untried = got.untried || [];
      if (!from.columns.length || !from.rows.length) throw new Error([t('commands.err.new.empty', { name: e.address })].concat(untried.map((/** @type {any} */ u) => u.reason)).join(' '));
      return { address: e.address, columns: from.columns.map((/** @type {any} */ c) => (typeof c === 'string' ? { name: c } : c)), rows: from.rows, summary: got.summary || '', untried, facts: got.facts || [] };
    }
    /** What is wrong with a column's name, and the names there are. @param {any} name @param {string[]} names @param {string} [of] the dataset, when more than one is asked of */
    const noColumn = (name, names, of) => {
      const most = 40; const list = names.slice(0, most).join(', ');
      return `${t('commands.err.column', { name: of ? `${name} (${of})` : String(name) })} ${t('commands.err.column.has', { list: names.length > most ? t('commands.err.among.more', { list, n: names.length - most }) : list || '–' })}`;
    };
    return { pythonFor, listed, find, rowOf, shown, checkOf, analysisOf, tableOf, noColumn };
  });
})();
