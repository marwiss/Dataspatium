// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the person decides when a table is joined with the server's latest version (P-772, data/table-merge): the column that tells
 * which row is which, asked once and remembered in the dataset, and a side for each cell, row or column both have changed, in the list
 * models have (ui/bearbeta/conflict-list). Closing a dialog changes nothing; the choices made so far are kept with the copy.
 *
 *   settle(ctx, id, name, r)   -> r   on from what data/work-copies join answered, until it is joined or the person stops
 *   open(ctx, id, name)        -> r   the conflicts kept with a copy
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/table-join', ['ui/base', 'data/work-copies', 'data/datasets'], (base, work, datasets) => {
    const { h, t, replace } = base;
    /** @returns {Promise<string>} the column chosen, or '' */
    async function askKey(ctx, name, names, id) {
      const columns = await datasets.columns(id);
      const pick = /** @type {any} */ (h('dm-select', { label: t('tablejoin.key'), 'data-table-join-key': '' }));
      pick.options = names.map((n) => { const c = columns.find((x) => x.name === n); return { value: n, label: (c && c.label) || n }; });
      pick.value = names[0];
      const ok = await ctx.ui.dialog.open({ title: t('tablejoin.key.title', { name }), size: 'sm', help: 'server#skicka-tillbaka',
        body: h('div', { class: 'dm-stack-sm', 'data-table-join': 'key' }, h('p', { class: 'dm-help', text: t('tablejoin.key.hint') }), pick),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('tablejoin.go'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? String(pick.value || '') : '';
    }
    /** The conflicts with a side each, joined again until none is left or the dialog is closed. @returns {Promise<any>} the last answer */
    async function conflicts(ctx, id, name, r) {
      const list = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/conflict-list'));
      let last = r;
      await ctx.ui.dialog.open({ title: t('tablejoin.conflicts.title', { name }), size: 'lg', help: 'server#skicka-tillbaka',
        body: (done) => {
          const el = h('div', { class: 'dm-stack-sm', 'data-table-join': 'conflicts' });
          const picks = Object.assign({}, r.picks); let joining = false; let said = ''; let bad = false;
          const draw = () => replace(el, said ? h('p', { class: bad ? 'dm-error dm-small' : 'dm-warn dm-small', role: bad ? 'alert' : 'status', text: said }) : null, view.draw(last.conflicts, { picks, can: () => true, joining }));
          const apply = async () => {
            if (joining) return;
            joining = true; said = ''; draw();
            try {
              const next = await work.join(id, { choices: Object.fromEntries(Object.entries(picks).filter(([, v]) => v)) });
              last = next;
              if (next.state !== 'conflicts') { done(true); return; }
              for (const k of Object.keys(picks)) delete picks[k];
              Object.assign(picks, next.picks || {});
              bad = false; said = t(next.moved ? 'work.join.moved' : 'tablejoin.conflicts', { n: next.conflicts.length, to: String(next.to) });
            } catch (err) { bad = true; said = String((err && err.message) || err); D.log('table-join', err); }
            joining = false; draw();
          };
          const view = list.create({ id }, {}, { table: true, pick: () => { work.choose(id, picks).catch((err) => D.log('table-join', err)); }, redraw: () => draw(), apply });
          draw();
          return el;
        },
        actions: [{ label: t('common.close'), value: false }] });
      return last;
    }
    /** @param {any} ctx @param {string} id @param {string} name @param {any} r of data/work-copies join @returns {Promise<any>} */
    async function settle(ctx, id, name, r) {
      while (r.state === 'key' && r.keys.length) {
        const key = await askKey(ctx, name, r.keys, id);
        if (!key) return r;
        r = await work.join(id, { key });
      }
      return r.state === 'conflicts' ? conflicts(ctx, id, name, r) : r;
    }
    /** @param {any} ctx @param {string} id @param {string} name */
    async function open(ctx, id, name) {
      const seen = await work.seen(await datasets.get(id)); const c = seen && seen.conflict;
      return c ? conflicts(ctx, id, name, { state: 'conflicts', from: seen.base, to: c.to, conflicts: c.details, picks: c.picks || {}, drafts: 0, table: true }) : null;
    }
    return { settle, open };
  });
})();
