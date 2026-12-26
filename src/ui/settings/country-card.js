// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The national package in the app's settings (Hantera's workspace page; F590 a, F591 a, F594 a, B-131): the card Land och regler
 * with Internationellt and each country's or area's package and what it governs (the area standard, the laws, the classification
 * and the height system, or that its laws are not mapped yet), the one in effect marked, and the language of its terms where it has
 * more than one. One package at a time: a choice changes which checks, rules, templates, processes and sources are offered, never
 * mixes them. And the notice where cards belong to another package than the one in effect.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/country', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/icons', 'data/country'], (base, basic, overlays, icons, country) => {
    const { h, t, i18n } = base;

    /** Tell the outcome of a choice in the log and a toast. @param {any} ctx @param {string} text @param {() => void} [after] */
    function said(ctx, text, after) {
      if (ctx && ctx.shell) ctx.shell.log(text, 'ok');
      overlays.toast.show(text, { kind: 'ok' });
      if (after) after();
    }
    /** Choose a package, with the outcome in the log and a toast. @param {any} ctx @param {string} code @param {() => void} [after] */
    async function choose(ctx, code, after) {
      try {
        const now = await country.set(code);
        said(ctx, t('country.changed', { country: t('country.' + now) }), after);
      } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
    }
    /** Choose the term language. @param {any} ctx @param {string} lang @param {() => void} [after] */
    async function chooseLanguage(ctx, lang, after) {
      try {
        const now = await country.setLanguage(lang);
        said(ctx, t('country.language.changed', { language: t('country.language.' + now) }), after);
      } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
    }

    /** Choose a state of the package, whose building act the rules are. @param {any} ctx @param {string} code '' for none @param {() => void} [after] */
    async function chooseState(ctx, code, after) {
      try { await country.setState(code || null); said(ctx, t('country.state.changed', { place: country.nameOf(t) }), after); } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
    }

    /** What a package governs, in one line. @param {any} c a package of data/country */
    function governs(c) {
      if (c.code === country.INT) return t('country.INT.sub');
      if (!c.area && !c.law.length) return t('country.unmapped');
      return [c.area, c.law.join(', '), c.classification.join(', '), c.heights ? t('country.heights', { heights: c.heights }) : ''].filter(Boolean).join('; ');
    }
    /** The note under the list: the package in effect in a few words. @param {string} code */
    const note = (code) => (code === 'DE' ? t('country.DE.states', { states: i18n.listOf(country.mapped('DE')) }) : i18n.has('country.' + code + '.note') ? t('country.' + code + '.note') : t('country.other.note', { country: t('country.' + code) }));

    /** The laws of the package in effect that the official collection has a page for, and its technical words; null for none. */
    function lawsAndTerms() {
      const laws = country.laws().filter((l) => country.LAW_URLS[l]);
      const words = country.terms();
      if (!laws.length && !words.length) return null;
      return h('div', { class: 'dm-stack', 'data-country-mapped': '' },
        laws.length ? h('ul', { class: 'dm-help', 'data-country-laws': '' }, laws.map((l) => h('li', null, h('a', { href: country.LAW_URLS[l], target: '_blank', rel: 'noopener', text: l })))) : null,
        words.length ? h('p', { class: 'dm-help', 'data-country-terms': '' }, t('country.terms', { terms: words.map((w) => t('country.term.' + w) + ': ' + country.term(w)).join('; ') })) : null);
    }

    /** Why the building regulations are not tried, for a country whose states have them; null when they are. @returns {HTMLElement|null} */
    function lackingPart() {
      const why = country.lacking(); const s = country.state();
      return why ? h('p', { class: 'dm-warn dm-small', 'data-country-lacking': why, text: t('country.state.' + why, { state: s ? s.name : '' }) }) : null;
    }

    /** The card Land och regler. @param {any} ctx @param {() => void} [rerender] @returns {HTMLElement} */
    function countryCard(ctx, rerender) {
      const now = country.current();
      const items = country.PACKAGES.map((c) => h('button', {
        type: 'button', class: 'dm-list-item', role: 'radio', 'data-country': c.code, 'aria-checked': c.code === now ? 'true' : 'false', 'aria-current': c.code === now ? 'true' : null,
        title: t('country.choose.hint', { country: t('country.' + c.code) }),
        onclick: () => { if (c.code !== now) choose(ctx, c.code, rerender); },
      }, icons.icon('globe', 16), h('span', { class: 'dm-list-main' },
        h('span', { text: t('country.' + c.code) + (country.choice() === null && c.code === now ? ' (' + t('country.default') + ')' : '') }),
        h('span', { class: 'dm-list-sub', text: governs(c) }))));
      const langs = country.languages();
      let language = null;
      if (langs.length > 1) {
        language = basic.select(t('country.language'), langs.map((l) => ({ value: l, label: t('country.language.' + l) })), country.termLanguage() || langs[0],
          (v) => chooseLanguage(ctx, v, rerender), { 'data-country-language': '', title: t('country.language.hint') });
      }
      return h('div', { class: 'dm-card dm-stack', 'data-settings': 'country', 'data-country-current': now },
        h('h3', null, icons.icon('globe', 18), ' ', t('country.title')),
        h('p', { class: 'dm-help', text: t('country.hint') }),
        h('div', { class: 'dm-list', role: 'radiogroup', 'aria-label': t('country.title') }, items),
        country.states().length ? basic.select(t('country.state'), [{ value: '', label: t('country.state.nochoice') }].concat(country.states().map((s) => ({ value: s.code, label: s.law.length ? s.name : t('country.state.without', { state: s.name }) }))), country.state() ? country.state().code : '',
          (v) => chooseState(ctx, v, rerender), { 'data-country-state': '', title: t('country.state.hint') }) : null,
        lackingPart(),
        language,
        lawsAndTerms(),
        h('p', { class: 'dm-help dm-small', text: note(now) }));
    }

    /**
     * The notice where cards belong to another package than the one in effect: which they are, which package they belong to, and
     * where the package is chosen. @param {string[]} what the cards' text keys (their names) @param {string} owner their package
     * @param {any} ctx shell context, for the way to the choice @returns {HTMLElement}
     */
    function notice(what, owner, ctx) {
      return h('div', { class: 'dm-card dm-stack-sm', role: 'status', 'data-country-notice': owner },
        h('p', { class: 'dm-small', text: t('country.notice', { what: what.map((k) => t(k)).join(', '), owner: t('country.' + owner), current: t('country.' + country.current()) }) }),
        h('p', { class: 'dm-help dm-small', text: t('country.notice.change') }),
        h('div', { class: 'dm-row' }, basic.button({ label: t('country.notice.button'), icon: 'globe', size: 'sm', title: t('country.notice.button.tip'), 'data-country-change': '', onClick: () => ctx.shell.openSetting('country') })));
    }

    return { countryCard, notice, lackingPart, choose, chooseLanguage, chooseState };
  });
})();
