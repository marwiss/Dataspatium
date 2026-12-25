// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Rum in Kontrollera (P-236): the model's rooms tried for their numbers, areas and storeys (analysis/room-checks), as a list
 * of checks (ui/kinds/check-list), and against the room programme (P-813): how far a drawn area may lie from the planned one, and the
 * smallest area, are the person's to type.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/rooms-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/room-checks'], (base, _collapsible, checkList, rooms) => {
    const { h, t } = base;
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      const limits = { differ: 0, least: 0, only: '' };
      let open = false;
      const field = (key, type, more = {}) => {
        const el = /** @type {any} */ (h('dm-input', { type, label: t('roomcheck.' + key), help: t(`roomcheck.${key}.help`), ['data-rooms-' + key]: '', ...more }));
        el.value = limits[key] ? String(limits[key]) : '';
        el.addEventListener('change', () => {
          const v = Number(el.value);
          limits[key] = type === 'text' ? String(el.value || '').trim() : Number.isFinite(v) && v > 0 ? Math.min(v, Number(more.max)) : 0;
          el.value = limits[key] ? String(limits[key]) : '';
        });
        return el;
      };
      return checkList.create(ctx, ds, {
        name: 'rooms', key: 'roomcheck', icon: 'layout-grid', run: (id) => rooms.run(id, limits), detail: rooms.detailOf,
        summary: (r) => (r.parts ? t('roomcheck.summary', { n: r.parts }) : t('roomcheck.none')),
        options: () => {
          const box = /** @type {any} */ (h('dm-collapsible', { heading: t('common.more'), closed: open ? null : '', 'data-rooms-options': '' }, h('div', { class: 'dm-form-grid' },
            field('differ', 'number', { min: '0', max: '100', step: '1' }), field('least', 'number', { min: '0', max: '100000', step: '0.5' }), field('only', 'text'))));
          box.addEventListener('dm-toggle', () => { open = box.open; });
          return box;
        },
        note: (r) => h('div', { class: 'dm-stack-xs' }, r.checks.filter((c) => c.status === 'off').map((c) => h('p', { class: 'dm-help dm-xs', 'data-rooms-off': c.id, text: t(`roomcheck.${c.id}.off`) }))),
      });
    }
    return { create };
  });
})();
