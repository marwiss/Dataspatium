// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The day of the case and which edition of the rules holds then (P-364, data/rule-dates), above the tools in Analysera that count by
 * a Swedish regulation and in Kontrollera's Regler med paragraf (P-1533): the field, a line that says which edition may be used, and a warning when the tool counts by another.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/rule-date', ['ui/base', 'data/rule-dates'], (base, dates) => {
    const { h, t } = base;
    /** The model whose half-typed day was just taken as none: the field drawn next says so. */
    let emptied = { id: '', at: 0 };
    /**
     * The day's own field. @param {any} ds @param {() => void} changed @returns {Promise<{day: string, from: string, input: any}>}
     */
    async function field(ds, changed) {
      const { day, from } = await dates.dayOf(ds.id);
      const input = /** @type {any} */ (h('dm-input', { type: 'date', label: t('ruledate.day'), title: t(from === 'plan' ? 'ruledate.day.plan' : 'ruledate.day.hint'), disabled: from === 'plan' ? '' : null, 'data-rule-date': from }));
      input.value = from === 'today' ? '' : day;
      input.addEventListener('change', () => {
        if (input.half) return; // still being typed; what is half when the field is left counts as none, below
        const v = String(input.value || '');
        if (v && !dates.isDay(v)) { input.error = t('ruledate.err'); return; }
        input.error = '';
        dates.setDay(ds.id, v).then(changed, (err) => D.log('rule-date', err));
      });
      // Left half typed the day counts as none, as the field says, so the day kept goes and the lines follow (K19). Another window in front is not leaving.
      input.addEventListener('focusout', () => {
        if (!input.half || from !== 'own' || document.activeElement === input.control) return;
        emptied = { id: ds.id, at: Date.now() }; dates.setDay(ds.id, '').then(changed, (err) => D.log('rule-date', err));
      });
      if (emptied.id === ds.id && from === 'today' && Date.now() - emptied.at < 5000) input.error = t('field.date.half');
      return { day, from, input };
    }
    /** The day of the case where another country has several editions (data/ruleset-choice), with the one that holds. @param {any} ds @param {string} subject @param {() => void} changed @returns {Promise<HTMLElement>} */
    async function abroad(ds, subject, changed) {
      const { day, from, input } = await field(ds, changed); const { set, chosen } = D.require('data/ruleset-choice').current(subject, day);
      const line = !set ? t('ruledate.none', { day }) : chosen ? t('ruledate.chosen', { name: set.name }) : t('ruledate.one', { day, one: set.name });
      return h('div', { class: 'dm-stack-xs', 'data-rule-editions': set ? set.key : '' }, h('div', { class: 'dm-row-wrap' }, input), h('p', { class: set ? 'dm-help dm-small' : 'dm-warn dm-small', text: [line, from === 'today' ? t('ruledate.today') : ''].filter(Boolean).join(' ') }));
    }
    /**
     * @param {any} ds the model's record @param {'energy'|'building'} family @param {string} used the edition the tool counts by
     * @param {() => void} changed the day was changed: draw and count again @param {string[]} [subjects] those that alone go by `used`, where the tool goes by several editions
     * @returns {Promise<{el: HTMLElement, open: string[], day: string}>} `open`: the editions the person may choose between; `day`: the case's
     */
    async function create(ds, family, used, changed, subjects = []) {
      const { day, from, input } = await field(ds, changed); const { open } = dates.editions(family, day);
      const p = { day, one: t('ruledate.edition.' + open[0]), two: open[1] ? t('ruledate.edition.' + open[1]) : '' };
      const lines = [t(open.length > 1 ? 'ruledate.choice' : 'ruledate.one', p), from === 'today' ? t('ruledate.today') : '', family === 'building' && open.includes('bbr') ? t('ruledate.building.all') : ''].filter(Boolean).join(' ');
      return { open, day, el: h('div', { class: 'dm-stack-xs', 'data-rule-editions': open.join(' ') }, h('div', { class: 'dm-row-wrap' }, input), h('p', { class: 'dm-help dm-small', text: lines }),
        open.includes(used) ? null : h('p', { class: 'dm-warn dm-small', role: 'status', 'data-rule-other': used, text: subjects.length ? t('ruledate.other.some', { subjects: subjects.map((s) => t('rulesets.s.' + s)).join(', '), used: subjects.map((s) => D.require('data/ruleset-choice').current(s).set.name).join(', '), one: p.one }) : t('ruledate.other', { used: t('ruledate.edition.' + used), one: p.one }) })) };
    }
    return { create, abroad };
  });
})();
