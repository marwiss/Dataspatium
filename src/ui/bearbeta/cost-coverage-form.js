// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Saknar kostnad in Kostnader (P-957): the building elements no cost item covers, and those whose item has no price, by class and type;
 * a row marks its elements in the view, ready for Ge markerade (data/cost-coverage).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/cost-coverage-form', ['ui/base', 'ui/basic', 'data/cost-coverage'], (base, basic, coverage) => {
    const { h, t, i18n, replace } = base;
    /** The most groups listed of each kind. */
    const MOST = 100;
    /** @param {{bytes: () => Promise<Uint8Array|null>, elements: () => Promise<any[]>, coming: () => any[], mark: (ids: number[]) => void}} o coming: the steps not yet in the file */
    function create(o) {
      const s = { gone: false, error: '', read: /** @type {any} */ (null), elements: /** @type {any[]} */ ([]), got: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-cost-coverage': '' }); let turn = 0;
      async function compare() {
        const my = ++turn;
        try {
          const file = await o.bytes(); if (!file) throw new Error(t('model.structure.nofile'));
          const read = await coverage.load(file); const elements = await o.elements();
          if (my !== turn || s.gone) return;
          s.read = read; s.elements = elements; s.error = '';
        } catch (err) { if (my !== turn || s.gone) return; s.read = null; s.error = String((err && err.message) || err); }
        count();
      }
      /** Counted again with the steps that wait. */
      function count() {
        if (s.gone) return;
        const coming = s.read ? o.coming().filter((op) => op && op.tool === 'assign_cost' && !op.remove).flatMap((op) => (op.ids || []).map(Number)).filter(Boolean) : [];
        s.got = s.read ? coverage.of(s.read, s.elements, coming) : null; render();
      }
      const table = (kind, list) => {
        const groups = coverage.groups(list); const num = { class: 'dm-num' };
        return list.length ? h('div', { class: 'dm-stack-xs', 'data-uncosted': kind, 'data-count': String(list.length) },
          h('div', { class: 'dm-row-wrap' }, h('strong', { class: 'dm-small', 'data-tip': t('uncosted.' + kind + '.tip'), tabindex: '0', text: t('uncosted.' + kind, { n: list.length }) }),
            basic.button({ label: t('uncosted.mark'), icon: 'mouse-pointer-2', size: 'sm', variant: 'ghost', title: t('uncosted.mark.tip'), 'data-uncosted-mark': '', onClick: () => o.mark(list.map((e) => Number(e.id))) })),
          h('div', { class: 'dm-control-scroll' }, h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('uncosted.class') }), h('th', { scope: 'col', text: t('uncosted.type') }), h('th', Object.assign({ scope: 'col', text: t('model.sum.count') }, num)))),
            h('tbody', null, groups.slice(0, MOST).map((g) => h('tr', { 'data-uncosted-group': g.typ, 'data-count': String(g.ids.length) },
              h('td', null, h('button', { type: 'button', class: 'dm-gantt-label', 'data-tip': t('uncosted.mark.tip'), onClick: () => o.mark(g.ids), text: g.typ })), h('td', { text: g.typnamn }), h('td', Object.assign({ text: i18n.formatNumber(g.ids.length) }, num))))))),
          groups.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(groups.length - MOST) }) }) : null) : null;
      };
      function render() {
        if (s.gone) return;
        const got = s.got;
        if (!got) { replace(el, s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error }) : h('dm-progress', { indeterminate: true, label: t('costs5d.loading') })); return; }
        const lacks = got.missing.length + got.unpriced.length;
        replace(el, h('p', { class: 'dm-small', 'data-uncosted-sum': String(lacks), 'aria-live': 'polite', text: !got.count ? t('uncosted.nothing') : lacks ? t('uncosted.sum', { n: i18n.formatNumber(lacks), count: i18n.formatNumber(got.count) }) : t('uncosted.none', { count: i18n.formatNumber(got.count) }) }),
          got.existing ? h('p', { class: 'dm-help dm-small', 'data-uncosted-existing': String(got.existing), text: t('uncosted.existing', { n: i18n.formatNumber(got.existing) }) }) : null,
          table('missing', got.missing), table('unpriced', got.unpriced));
      }
      render(); void compare();
      return { el, state: s, compare, count, refresh: compare, render, destroy: () => { s.gone = true; turn++; el.remove(); } };
    }
    return { create };
  });
})();
