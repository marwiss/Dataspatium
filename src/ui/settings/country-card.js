// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The country for modelling in the app's settings (Hantera's workspace page, PLAN 9 d, B-131): the card Land för modelleringen
 * with each country and what it governs (the area standard, the law and measuring rules, the classification and the height
 * system), the one in effect marked. One country at a time: a choice changes which checks, rules and IDS templates are offered,
 * never mixes them. And the notice a card shows where its check belongs to another country.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/country', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/icons', 'data/country'], (base, basic, overlays, icons, country) => {
    const { h, t } = base;

    /** Choose a country, with the outcome in the log and a toast. @param {any} ctx @param {string} code @param {() => void} [after] */
    async function choose(ctx, code, after) {
      try {
        const now = await country.set(code);
        const text = t('country.changed', { country: t('country.' + now) });
        if (ctx && ctx.shell) ctx.shell.log(text, 'ok');
        overlays.toast.show(text, { kind: 'ok' });
        if (after) after();
      } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
    }

    /** The card Land för modelleringen. @param {any} ctx @param {() => void} [rerender] @returns {HTMLElement} */
    function countryCard(ctx, rerender) {
      const now = country.current();
      const items = country.COUNTRIES.map((c) => h('button', {
        type: 'button', class: 'dm-list-item', role: 'radio', 'data-country': c.code, 'aria-checked': c.code === now ? 'true' : 'false', 'aria-current': c.code === now ? 'true' : null,
        title: t('country.choose.hint', { country: t('country.' + c.code) }),
        onclick: () => { if (c.code !== now) choose(ctx, c.code, rerender); },
      }, icons.icon('globe', 16), h('span', { class: 'dm-list-main' },
        h('span', { text: t('country.' + c.code) + (country.choice() === null && c.code === now ? ' (' + t('country.default') + ')' : '') }),
        h('span', { class: 'dm-list-sub', text: t('country.governs', { area: c.area, law: c.law.join(', '), classification: c.classification.join(', '), heights: c.heights }) }))));
      return h('div', { class: 'dm-card dm-stack', 'data-settings': 'country', 'data-country-current': now },
        h('h3', null, icons.icon('globe', 18), ' ', t('country.title')),
        h('p', { class: 'dm-help', text: t('country.hint') }),
        h('div', { class: 'dm-list', role: 'radiogroup', 'aria-label': t('country.title') }, items),
        h('p', { class: 'dm-help dm-small', text: t('country.' + now + '.note') }));
    }

    /**
     * The notice where checks belong to another country than the one in effect: which they are, whose rules they follow, and how to
     * change the country. @param {string[]} what the checks' text keys (their names) @param {string} owner the country they belong to
     * @returns {HTMLElement}
     */
    function notice(what, owner) {
      return h('div', { class: 'dm-card dm-stack-sm', role: 'status', 'data-country-notice': owner },
        h('p', { text: t('country.notice', { what: what.map((k) => t(k)).join(', '), owner: t('country.' + owner), current: t('country.' + country.current()) }) }),
        h('p', { class: 'dm-help dm-small', text: t('country.notice.change') }));
    }

    return { countryCard, notice, choose };
  });
})();
