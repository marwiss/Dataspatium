// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Under a drawing's preview (ui/viz/drawing-form): the texts and marks that are in each other's way on the sheet just drawn (P-2832,
 * viz/sheet-clashes), counted by themselves each time it is drawn, listed when the person unfolds them, and ringed on the sheet then.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-clashes', ['ui/base', 'ui/basic', 'ui/collapsible'], (base, basic, _collapsible) => {
    const { h, t, i18n, replace } = base;
    /** How many are listed. */
    const LISTED = 30;
    /** @param {{picture: (marks: string) => void}} form picture draws the preview's sheet with these marks over it, '' none */
    function create(form) {
      let open = false; let turn = 0; let rings = '';
      const el = h('div', { 'data-drawing-clashes': '', hidden: '' });
      /** The clashes of the page as rings on it, the chosen one thicker. @param {any[]} list @param {any} [chosen] */
      const ringed = (list, chosen) => { const colour = getComputedStyle(document.documentElement).getPropertyValue('--dm-error').trim() || 'red'; return list.map((x) => `<rect x="${x.box[0] - 0.8}" y="${x.box[1] - 0.8}" width="${x.box[2] - x.box[0] + 1.6}" height="${x.box[3] - x.box[1] + 1.6}" rx="0.8" fill="none" stroke="${colour.replace(/[^\w#(),.% -]/g, '')}" stroke-width="${x === chosen ? 1.2 : 0.5}"/>`).join(''); };
      const picture = (/** @type {string} */ next) => { if (next !== rings) { rings = next; form.picture(next); } };
      /** Tries the sheet just drawn. @param {any} built viz/plan-sheet's @param {string} name the drawing's */
      async function show(built, name) {
        const mine = ++turn; rings = ''; el.hidden = true; if (!built) return;
        const clashes = await D.ensure(['kontrollera'], () => D.require('viz/sheet-clashes')); const r = await clashes.ofSheets([{ name, pages: built.pages }]); if (mine !== turn) return;
        const all = r.checks.flatMap((/** @type {any} */ c) => (c.found || []).map((/** @type {any} */ x) => ({ c, x }))); const here = all.filter((/** @type {any} */ f) => f.x.sheet === 1).map((/** @type {any} */ f) => f.x); el.hidden = false; el.setAttribute('data-drawing-clashes', String(all.length));
        if (!all.length) { replace(el, h('p', { class: 'dm-help dm-small', text: t('sheetclash.none') })); return; }
        const box = /** @type {any} */ (h('dm-collapsible', { heading: t('sheetclash.here'), count: i18n.formatNumber(all.length), closed: open ? null : '', 'data-drawing-clashes-list': '' }, h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help dm-xs', text: t('sheetclash.here.help') }),
          h('ul', { class: 'dm-stack-xs' }, all.slice(0, LISTED).map((/** @type {any} */ f) => h('li', { class: 'dm-row-wrap' }, basic.button({ label: t('sheetclash.' + f.c.id), size: 'sm', variant: 'ghost', icon: 'circle-dot', title: t('sheetclash.show.tip'), disabled: f.x.sheet !== 1, 'data-drawing-clash': f.c.id, onClick: () => picture(ringed(here, f.x)) }), h('span', { class: 'dm-small', text: clashes.saidOf(f.c, f.x) + (f.x.sheet > 1 ? ' · ' + t('sheetclash.page', { n: f.x.sheet }) : '') })))),
          all.length > LISTED ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(all.length - LISTED) }) }) : null)));
        box.addEventListener('dm-toggle', () => { open = box.open; picture(open ? ringed(here) : ''); }); replace(el, box); if (open) picture(ringed(here));
      }
      return { el, show };
    }
    return { create };
  });
})();
