// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Luftflöde till telefonen* in the card Checklistor på bygget (P-3355): the model's air terminals, of one storey or all, sent as a form after a look at what leaves, and what has been
 * measured beside what the model says, held against a tolerance only when the person has given one with its source (data/air-flow-list).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/air-flow-list', ['ui/base', 'ui/basic', 'ui/overlays', 'data/air-flow-list', 'data/site-checklists'], (base, basic, overlays, list, checklists) => {
    const { h, t, i18n, replace } = base; const num = (/** @type {number} */ n) => i18n.formatNumber(n); const signed = (/** @type {number} */ n) => (n > 0 ? '+' : '') + num(n);

    /** @param {any} ctx shell context @param {any} ds the model @returns {Promise<any>} what was made, or null */
    async function toPhone(ctx, ds) {
      const all = await list.terminalsOf(ds.id); if (!all.length) { overlays.toast.show(t('airlist.err.none'), { kind: 'warn' }); return null; }
      const storeys = Array.from(new Set(all.map((x) => x.storey))).filter(Boolean); let chosen = all; const says = h('div', { class: 'dm-stack-xs', role: 'status', 'data-airlist-leaves': '' });
      const count = (/** @type {string} */ storey) => {
        const own = storey ? all.filter((x) => x.storey === storey) : all; chosen = own.slice(0, checklists.MAX_ELEMENTS); const silent = chosen.filter((x) => x.flow === null).length;
        replace(says, h('p', { text: t('airlist.leaves', { n: chosen.length }) }), silent ? h('p', { class: 'dm-help dm-small', text: t('airlist.leaves.silent', { n: silent }) }) : null, h('p', { class: 'dm-help dm-small', text: t('airlist.leaves.model') }),
          own.length > checklists.MAX_ELEMENTS ? h('p', { class: 'dm-warn dm-small', text: t('sitecheck.many', { n: num(checklists.MAX_ELEMENTS) }) }) : null);
      };
      count('');
      const ok = await overlays.dialog.open({ title: t('airlist.phone'), size: 'md', body: h('div', { class: 'dm-stack', 'data-airlist-phone': '' }, h('p', { class: 'dm-help', text: t('airlist.hint') }),
        storeys.length < 2 ? null : basic.select(t('sitecheck.storey'), [{ value: '', label: t('sitecheck.storey.all') }].concat(storeys.map((x) => ({ value: x, label: x }))), '', count, { 'data-airlist-storey': '' }), says),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('field.review.go'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const made = await list.formOf(ds, chosen); ctx.store.set({ devicesPending: { name: made.pack.name, label: made.form.title, blob: made.pack.blob, kind: 'field-form' } });
      ctx.shell.log(t('sitecheck.sent', { name: made.form.title }), 'ok'); ctx.store.set({ delaTab: 'devices' }); ctx.shell.activate('dela'); return made;
    }

    /** What the card shows: whether there are terminals, what is measured and the tolerance. @param {string} id */
    async function read(id) { const rows = await list.latest(id); return { has: rows.length > 0 || await list.has(id), rows, tolerance: await list.tolerance(id) }; }

    /**
     * The measurements in the card, null before any. @param {any} ctx @param {any} ds the model @param {{rows: any[], tolerance: {percent: number|null, source: string}, shown?: string[]}} s of read @param {() => void} again draws the card anew
     * @returns {HTMLElement|null}
     */
    function part(ctx, ds, s, again) {
      if (!s.rows.length) return null; const judged = list.outside(s.rows, s.tolerance); const bad = new Set(judged ? judged.outside.map((x) => x.guid) : []);
      const keep = async (/** @type {any} */ change) => { s.tolerance = Object.assign({}, s.tolerance, change); await list.keepTolerance(ds.id, s.tolerance);
        // What is open stays open when the card is drawn anew, and the field that is written in keeps the focus.
        const el = document.activeElement; const at = [percent, source].find((x) => x.contains(el)); const mark = at && (at === percent ? '[data-airlist-tolerance]' : '[data-airlist-source]'); s.shown = Array.from(whole.querySelectorAll('details[open]'), (x) => (x.hasAttribute('data-airlist-rows') ? 'rows' : 'limit')); again();
        if (mark) { const next = /** @type {any} */ (document.querySelector(mark)); if (next) next.focus({ preventScroll: true }); } };
      const shown = (/** @type {string} */ what) => ((s.shown || []).includes(what) ? '' : null);
      const percent = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', step: '1', label: t('airlist.tolerance'), 'data-airlist-tolerance': '' })); percent.value = s.tolerance.percent === null ? '' : String(s.tolerance.percent);
      percent.addEventListener('change', () => { const n = Number(String(percent.value).replace(',', '.')); void keep({ percent: String(percent.value || '').trim() && Number.isFinite(n) && n >= 0 ? n : null }); });
      const source = /** @type {any} */ (h('dm-input', { label: t('airlist.tolerance.source'), help: t('airlist.tolerance.help'), 'data-airlist-source': '' })); source.value = s.tolerance.source; source.addEventListener('change', () => void keep({ source: String(source.value || '').trim() }));
      const says = (/** @type {any} */ x) => (x.designed === null ? t('airlist.row.silent', { measured: num(x.measured) }) : t('airlist.row', { measured: num(x.measured), designed: num(x.designed), diff: signed(x.diff) + ' l/s' + (x.percent === null ? '' : ', ' + signed(x.percent) + ' %') }));
      const whole = h('div', { class: 'dm-stack-xs', 'data-airlist': String(s.rows.length) },
        h('div', { class: 'dm-row-wrap' }, h('p', { class: 'dm-grow', text: t('airlist.measured', { n: s.rows.length }) }), basic.button({ size: 'sm', label: t('airlist.show'), icon: 'table', variant: 'ghost', title: t('airlist.show.tip'), 'data-airlist-show': '', onClick: () => { D.require('data/open-in').open(ctx, s.rows[0].tableId); } })),
        judged ? h('p', { class: judged.outside.length ? 'dm-warn dm-small' : 'dm-help dm-small', role: 'status', 'data-airlist-outside': String(judged.outside.length), text: t('airlist.outside', { n: judged.outside.length, percent: num(/** @type {number} */ (s.tolerance.percent)), source: s.tolerance.source }) + (judged.unknown ? ' ' + t('airlist.outside.unknown', { n: judged.unknown }) : '') }) : null,
        h('details', { class: 'dm-more', 'data-airlist-rows': '', open: shown('rows') }, h('summary', { text: t('airlist.rows') }), h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-small', text: t('airlist.rows.help') }),
          h('ul', { class: 'dm-stack-xs' }, s.rows.slice(0, 100).map((x) => h('li', { class: 'dm-row-wrap', 'data-airlist-of': x.guid, 'data-airlist-bad': bad.has(x.guid) ? '' : null }, h('span', { class: 'dm-grow dm-small', text: [x.name, x.room, x.storey].filter(Boolean).join(' · ') }), h('span', { class: (bad.has(x.guid) ? 'dm-warn' : 'dm-help') + ' dm-xs', text: [says(x), x.day, x.note].filter(Boolean).join(' · ') })))),
          s.rows.length > 100 ? h('p', { class: 'dm-help dm-small', text: t('elstatus.more', { n: s.rows.length - 100 }) }) : null)),
        h('details', { class: 'dm-more', 'data-airlist-limit': '', open: shown('limit') }, h('summary', { text: t('airlist.tolerance.title') }), h('div', { class: 'dm-stack-xs' }, percent, source)));
      return whole;
    }
    return { toPhone, read, part };
  });
})();
