// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Skriv svaren i modellen (P-2796): the question before a person's answers to the requirements go to Ändringar as approvals of the model
 * (data/loin-approvals). It counts what is written and what is not, with why, and takes the organisation and the person only as typed here:
 * the fields are empty, and the name given with an answer is told to stay. Nothing is in the model until the person approves in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/loin-approve', ['ui/base', 'ui/overlays', 'ui/approval-person', 'data/loin-approvals', 'data/open-in'], (base, overlays, people, writer, openIn) => {
    const { h, t, i18n } = base;
    /**
     * Asks, and hands the steps over. @param {any} ctx shell context @param {any} ds the model @param {any[]} rows the requirements of the list
     * @returns {Promise<number>} how many steps went to Ändringar
     */
    async function ask(ctx, ds, rows) {
      await D.ensure(['ai']);
      const found = await writer.plan(ds.id, rows); const line = (/** @type {string} */ key, /** @type {number} */ n) => (n ? h('li', { 'data-loin-approve-not': key, text: t('loin.approve.' + key, { n }) }) : null);
      const why = [line('already', found.already), line('unstated', found.unstated), line('changed', found.changed), line('left', found.left), line('others', found.others), found.unread ? h('li', { text: t('loin.approve.unread') }) : null].filter(Boolean);
      const person = people.blank(); const firm = /** @type {any} */ (h('dm-input', { label: t('model.approvals.given_by'), help: t('loin.approve.firm.help'), maxlength: '200', autocomplete: 'off', 'data-loin-approve-firm': '' }));
      const body = h('div', { class: 'dm-stack-sm', 'data-loin-approve': String(found.steps.length) },
        h('p', { text: found.steps.length ? t('loin.approve.what', { n: found.steps.length, of: i18n.formatNumber(found.answers) }) : t('loin.approve.nothing') }),
        why.length ? h('ul', { class: 'dm-help dm-small' }, why) : null,
        found.steps.length || found.already ? [h('p', { class: 'dm-help dm-small', text: t('loin.approve.names') }), firm, people.fields(person, 'given_by')] : null);
      const ok = await overlays.dialog.open({ title: t('loin.approve.title'), body, actions: [{ label: t('common.cancel'), value: null }].concat(found.steps.length || found.already ? [/** @type {any} */ ({ label: t('loin.approve.go'), variant: 'primary', primary: true, value: 'ok' })] : []) });
      if (ok !== 'ok') return 0;
      const organization = String(firm.value || '').trim(); const named = person.given.trim() || person.family.trim() ? person : null;
      const steps = organization || named ? (await writer.plan(ds.id, rows, { organization, person: named })).steps : found.steps;
      if (steps.length) openIn.open(ctx, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps } }); else overlays.toast.show(t('loin.approve.nothing'), { kind: 'info' });
      return steps.length;
    }
    return { ask };
  });
})();
