// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The deliveries of a delivery plan in Kontrollera (P-3336, data/delivery-marks): each with its day in the plan and what it is, and three
 * buttons that mark it received, approved or missing on the day chosen. Pressing what a delivery is already takes the mark away. Each
 * press is a step of the table's own history, which Ångra takes back. Approving is only here, for the person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/delivery-card', ['ui/base', 'data/delivery-marks', 'data/control-due'], (base, marks, due) => {
    const { h, t, i18n, replace } = base;
    /** Deliveries shown at once. */ const SHOWN = 50;
    /** In the order things happen. */ const ORDER = ['mottagen', 'godkand', 'saknas']; const KIND = /** @type {Record<string, string>} */ ({ godkand: 'ok', mottagen: 'info', saknas: 'warn' });
    /** The day chosen and whether all are shown, by dataset: the mode is drawn anew when the table changes. @type {Map<string, {day: string, all: boolean}>} */ const states = new Map();

    /** @param {any} ctx shell context @param {any} ds a delivery plan @returns {{el: HTMLElement, load: () => Promise<void>}} */
    function create(ctx, ds) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'deliveries' }); const s = states.get(ds.id) || { day: due.today(), all: false }; states.set(ds.id, s);
      let list = /** @type {any[]} */ ([]); let error = ''; let busy = false;
      async function press(/** @type {any} */ x, /** @type {string} */ mark) {
        if (busy) return; const off = x.state === mark; if (!off && !marks.isDay(s.day)) { error = t('delivery.err.day'); draw(); return; }
        busy = true; error = '';
        try { await marks.mark(ds.id, x, mark, off ? '' : s.day); await load(); } catch (err) { error = String((err && /** @type {any} */ (err).message) || err); ctx.shell.log(error, 'error'); }
        busy = false; draw();
      }
      function row(/** @type {any} */ x) {
        const name = x.leverans || t('delivery.unnamed', { n: x.nr }); const other = ORDER.filter((m) => m !== x.state && x.marks[m]).map((m) => t('delivery.said', { mark: t('delivery.mark.' + m), day: x.marks[m] }));
        return h('li', { class: 'dm-stack-xs', 'data-delivery': String(x.nr), 'data-delivery-state': x.state },
          h('div', { class: 'dm-row-wrap' }, h('strong', { class: 'dm-grow dm-small', text: name }), h('dm-badge', Object.assign({ text: x.state ? t('delivery.said', { mark: t('delivery.mark.' + x.state), day: x.day }) : t('delivery.open') }, x.state ? { kind: KIND[x.state] } : {}))),
          h('p', { class: 'dm-help dm-xs', text: [x.datum ? t('delivery.due', { day: x.datum }) : t('delivery.due.none')].concat(other).join(' · ') }),
          h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': name }, ORDER.map((m) => ctx.ui.button({ label: t('delivery.mark.' + m), size: 'sm', pressed: String(x.state === m), title: t(x.state === m ? 'delivery.mark.off.tip' : `delivery.mark.${m}.tip`), 'data-delivery-mark': m, onClick: () => press(x, m) }))));
      }
      function draw() {
        const day = /** @type {any} */ (h('dm-input', { label: t('delivery.day'), type: 'date', inline: '', title: t('delivery.day.tip'), 'data-delivery-day': '' })); day.value = s.day; day.addEventListener('change', () => { s.day = String(day.value || '').trim(); });
        const counts = ORDER.concat('').map((m) => [m, list.filter((x) => x.state === m).length]).filter(([, n]) => n).map(([m, n]) => `${m ? t('delivery.mark.' + m) : t('delivery.open')}: ${i18n.formatNumber(Number(n))}`);
        replace(el, h('h3', { text: t('delivery.card') }), h('p', { class: 'dm-help', text: t('delivery.help') }), list.length ? h('p', { class: 'dm-small', 'data-delivery-counts': '', text: counts.join(' · ') }) : h('p', { class: 'dm-help dm-small', text: t('delivery.none') }), list.length ? h('div', { class: 'dm-form-grid' }, day) : null,
          list.length ? h('ul', { class: 'dm-layer-items dm-stack-sm' }, (s.all ? list : list.slice(0, SHOWN)).map(row)) : null,
          !s.all && list.length > SHOWN ? ctx.ui.button({ label: t('delivery.all', { n: i18n.formatNumber(list.length) }), size: 'sm', variant: 'ghost', title: t('delivery.all.tip'), 'data-delivery-all': '', onClick: () => { s.all = true; draw(); } }) : null,
          error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null);
      }
      async function load() { list = await marks.read(ds.id); draw(); }
      draw(); load().catch((err) => { error = String((err && err.message) || err); draw(); });
      return { el, load };
    }
    return { create };
  });
})();
