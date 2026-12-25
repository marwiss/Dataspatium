// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a check in Kontrollera proposes, a row each with a box to tick, and the button that hands the ticked rows' steps to the model's
 * change set, where they are previewed and approved as any other step. Used by Efter import (P-300) and Misstänkt fel klass (P-2723).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/proposal-rows', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** The rows shown at once; the rest come when they are asked for. */
    const SHOWN = 10;
    /**
     * @param {any} ctx shell context @param {any} ds the model @param {{name: string, rowText: (p: any) => string, stepsOf: (chosen: Set<any>) => any[]}} o `name`: of its data attributes
     * @returns {{chosen: Set<any>, clear: () => void, rows: (c: any) => HTMLElement|null, bar: () => HTMLElement, hand: (steps: any[]) => void}}
     */
    function create(ctx, ds, o) {
      const at = (what, value = '') => ({ ['data-' + o.name + '-' + what]: value });
      const chosen = new Set(); const whole = new Set(); let foot = /** @type {any} */ (null);
      const count = () => { if (foot) { foot.said.textContent = t('importcheck.chosen', { n: chosen.size }); foot.btn.disabled = !chosen.size; } };
      function rows(c) {
        if (!c.proposals || !c.proposals.length) return null;
        const list = h('ul', { class: 'dm-stack-xs' });
        const draw = () => base.replace(list, c.proposals.slice(0, whole.has(c.id) ? undefined : SHOWN).map((p) => h('li', {}, h('label', { class: 'dm-check dm-check-whole' },
          h('input', { type: 'checkbox', checked: chosen.has(p) ? true : null, ...at('row', c.id), onchange: (ev) => { if (ev.target.checked) chosen.add(p); else chosen.delete(p); count(); } }), h('span', { text: o.rowText(p) })))),
        c.proposals.length > SHOWN && !whole.has(c.id) ? h('li', {}, ctx.ui.button({ title: t('tip.import.all'), label: t('importcheck.all', { n: fmt(c.proposals.length) }), size: 'sm', variant: 'ghost', ...at('all', c.id), onClick: () => { whole.add(c.id); draw(); } })) : null,
        c.more ? h('li', { class: 'dm-help dm-xs', text: t('importcheck.more', { n: fmt(c.more) }) }) : null);
        draw();
        const tick = (on) => () => { for (const p of c.proposals) if (on) chosen.add(p); else chosen.delete(p); draw(); count(); };
        return h('div', { class: 'dm-stack-xs', ...at('rows', c.id) }, h('strong', { class: 'dm-small', text: t('importcheck.proposals') }), list,
          c.proposals.length > 1 ? h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ title: t('tip.import.tick'), label: t('importcheck.tick'), size: 'sm', variant: 'ghost', ...at('tick', c.id), onClick: tick(true) }), ctx.ui.button({ title: t('tip.import.untick'), label: t('importcheck.untick'), size: 'sm', variant: 'ghost', onClick: tick(false) })) : null);
      }
      /** @param {any[]} steps to the model's changes */
      function hand(steps) {
        if (steps.length) D.require('data/open-in').open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } });
      }
      /** The button for the ticked rows, with how many they are. */
      function bar() {
        foot = { said: h('span', { class: 'dm-small', 'aria-live': 'polite', ...at('chosen') }), btn: ctx.ui.button({ label: t('importcheck.take'), icon: 'chevron-right', size: 'sm', title: t('importcheck.take.hint'), ...at('take'), onClick: () => hand(o.stepsOf(chosen)) }) };
        count();
        return h('div', { class: 'dm-row-wrap' }, foot.btn, foot.said);
      }
      return { chosen, clear: () => { chosen.clear(); whole.clear(); foot = null; }, rows, bar, hand };
    }
    return { create };
  });
})();
