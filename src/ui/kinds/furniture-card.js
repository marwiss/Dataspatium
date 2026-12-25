// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Möbelkontroll in Kontrollera (P-429): furniture without a free side, before a door, or larger than its room's doors
 * (analysis/furniture-checks), as a list of checks (ui/kinds/check-list). The free depths are the person's to change, and so are the
 * rules for one kind of piece (ui/kinds/furniture-rules); both are kept in this browser.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/furniture-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/furniture-checks', 'analysis/furniture-rules', 'ui/kinds/furniture-rules'], (base, _collapsible, checkList, checks, own, rulesList) => {
    const { h, t, i18n } = base;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: 2 });
    /** What a check found, in words. @param {any} c @param {any} x @returns {string} */
    const detail = (c, x) => (c.id === 'M03' ? t('furniture.M03.found', { size: x.size.map(fmt).join(' × '), door: x.door.map(fmt).join(' × ') })
      : x.others.length ? t(`furniture.${c.id}.found`, { names: x.others.slice(0, 4).join(', ') + (x.others.length > 4 ? ' …' : '') }) + (x.rule ? ` (${t('furniture.rules.asked', { what: x.rule, m: fmt(x.front) })})` : '') : '');
    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    function create(ctx, ds) {
      const limits = { front: checks.FRONT, pass: checks.PASS };
      let open = false; const rules = /** @type {any[]} */ ([]); let saving = Promise.resolve(); const inside = h('div', { class: 'dm-stack-sm' });
      const save = () => {
        const value = { front: limits.front === checks.FRONT ? null : limits.front, pass: limits.pass === checks.PASS ? null : limits.pass, rules };
        saving = saving.then(() => own.write(value)).then(() => {}).catch((err) => D.log('furniture', err));
      };
      /** What was kept from before; the check waits for it. */
      const ready = own.read().then((kept) => { limits.front = kept.front ?? checks.FRONT; limits.pass = kept.pass ?? checks.PASS; rules.push(...kept.rules); fill(); }).catch((err) => D.log('furniture', err));
      const amount = (key) => {
        const el = /** @type {any} */ (h('dm-input', { type: 'number', min: '0.2', max: '3', step: '0.1', label: t('furniture.' + key), help: t(`furniture.${key}.help`), ['data-furniture-' + key]: '' }));
        el.value = String(limits[key]);
        el.addEventListener('change', () => { const v = Number(el.value); if (el.value !== '' && Number.isFinite(v)) limits[key] = Math.min(3, Math.max(0.2, v)); el.value = String(limits[key]); save(); });
        return el;
      };
      const fill = () => { base.replace(inside, h('div', { class: 'dm-form-grid' }, amount('front'), amount('pass')), rulesList.create(rules, save)); };
      fill();
      const card = checkList.create(ctx, ds, {
        name: 'furniture', key: 'furniture', icon: 'ruler', run: async (id) => { await ready; return checks.run(id, Object.assign({ rules }, limits)); }, detail,
        summary: (r) => t('furniture.summary', { n: fmt(r.furniture), fittings: fmt(r.fittings), doors: fmt(r.doors), rooms: fmt(r.rooms), s: fmt(r.seconds) }) + (r.ruled ? ' · ' + t('furniture.rules.used', { n: r.ruled }) : ''),
        options: () => {
          const box = /** @type {any} */ (h('dm-collapsible', { heading: t('common.more'), closed: open ? null : '', 'data-furniture-options': '' }, inside));
          box.addEventListener('dm-toggle', () => { open = box.open; });
          return box;
        },
        note: (r) => h('div', { class: 'dm-stack-xs' }, r.unread.map((u) => h('p', { class: 'dm-help dm-small', 'data-furniture-unread': u.why, text: t('furniture.unread.' + u.why, { list: u.checks.map((id) => `${t('furniture.' + id)} (${id})`).join(' · ') }) })),
          h('p', { class: 'dm-help dm-xs', text: t('furniture.judge') })),
      });
      return Object.assign(card, { ready, saved: () => saving, rules });
    }
    return { create, detail };
  });
})();
