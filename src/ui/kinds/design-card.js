// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Designkontroller in Kontrollera (P-404): what a person should look at in the building's design (analysis/design-checks),
 * as a list of checks (ui/kinds/check-list). How deep a fall and how high a guard count is the person's to change, how free
 * the space before a door shall be is the person's to type, and what could not be tried, and for want of what, is said.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/design-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/design-checks', 'data/ruleset-choice'], (base, _collapsible, checkList, design, choice) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>}}
     */
    function create(ctx, ds) {
      const limits = Object.assign(design.limitsNow(), { front: 0, buried: 0, hang: 0, toward: 0, bearing: 0, headroom: design.headroomNow() });
      let open = false;
      const amount = (key, min, max, own = false) => {
        const el = /** @type {any} */ (h('dm-input', { type: 'number', min: String(min), max: String(max), step: (own && key !== 'front') || key === 'headroom' ? '0.01' : '0.1', label: t('designcheck.' + key), help: t(`designcheck.${key}.help`), ['data-design-' + key]: '' }));
        // A limit the app has no value of its own for is empty until the person types one, and empty again when it is taken away.
        const shown = () => { el.value = own && !limits[key] ? '' : String(limits[key]); };
        shown();
        el.addEventListener('change', () => { const v = Number(el.value); if (own && !(v > 0)) limits[key] = 0; else if (el.value !== '' && Number.isFinite(v)) limits[key] = Math.min(max, Math.max(min, v)); shown(); });
        return el;
      };
      return checkList.create(ctx, ds, {
        name: 'design', key: 'designcheck', icon: 'building-2', run: (id) => design.run(id, limits), detail: design.detailOf,
        summary: (r) => t('designcheck.summary', { rooms: fmt(r.rooms), doors: fmt(r.doors), stairs: fmt(r.stairs), floors: fmt(r.floors), s: fmt(r.seconds) }),
        options: () => {
          const box = /** @type {any} */ (h('dm-collapsible', { heading: t('common.more'), closed: open ? null : '', 'data-design-options': '' }, h('div', { class: 'dm-form-grid' }, amount('fall', 0.2, 5), amount('guard', 0.3, 2), amount('headroom', 0.5, 5, true), amount('front', 0.1, 5, true),
            amount('buried', 0.01, 10, true), amount('hang', 0.01, 10, true), amount('toward', 0.01, 10, true), amount('bearing', 0.01, 1, true))));
          box.addEventListener('dm-toggle', () => { open = box.open; });
          return box;
        },
        note: (r) => h('div', { class: 'dm-stack-xs' }, r.unread.map((u) => h('p', { class: 'dm-help dm-small', 'data-design-unread': u.why, text: t('designcheck.unread.' + u.why, { n: u.n || 0, list: u.checks.map((id) => `${t('designcheck.' + id)} (${id})`).join(' · ') }) })),
          r.absent.length ? h('p', { class: 'dm-help dm-small', 'data-design-absent': r.absent.join(','), text: t('designcheck.absent', { list: r.absent.map((id) => `${t('designcheck.' + id)} (${id})`).join(' · ') }) }) : null,
          r.unswung && r.unswung < r.doors ? h('p', { class: 'dm-help dm-small', 'data-design-unswung': String(r.unswung), text: t('designcheck.unswung', { n: r.unswung }) }) : null,
          h('p', { class: 'dm-help dm-xs', text: t('designcheck.judge') }), h('p', { class: 'dm-help dm-xs', 'data-rule-basis': 'guard', text: choice.lineOf(choice.stamp(choice.USES.design), t) })),
      });
    }
    return { create };
  });
})();
