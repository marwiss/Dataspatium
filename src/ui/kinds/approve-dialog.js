// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The question before a finding of a model's checks is approved (P-908): why it is, and by whom. The same for every check, clashes too
 * (ui/kinds/defects-card, ui/analysis/clash-panel). The name is the one the person gives; it is remembered for the next approval only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/approve-dialog', ['ui/base', 'ui/fields', 'ui/overlays', 'data/comments'], (base, _fields, overlays, comments) => {
    const { h, t } = base;
    /** @param {string} what the finding, or how many of what @returns {Promise<{who: string, why: string}|null>} null when the person cancels */
    async function ask(what) {
      const field = (o) => /** @type {any} */ (h('dm-input', Object.assign({ required: '' }, o)));
      const why = field({ type: 'textarea', rows: '3', label: t('approve.why'), help: t('approve.why.help'), maxlength: '1000', 'data-approve-why': '' });
      const who = field({ label: t('clash.approver'), help: t('approve.who.help'), maxlength: '80', value: await comments.approver().catch(() => ''), 'data-approve-who': '' });
      const said = (x) => String(x.value || '').trim();
      const check = () => { const empty = [why, who].filter((x) => { x.error = said(x) ? '' : t('field.err.required'); return !said(x); }); if (empty.length) empty[0].focus(); return !empty.length; };
      const ok = await overlays.dialog.open({ title: t('approve.title'), body: h('div', { class: 'dm-stack-sm', 'data-approve': '' }, h('p', { text: what }), why, who, h('p', { class: 'dm-help dm-small', text: t('approve.help') })),
        actions: [{ label: t('common.cancel'), value: null }, { label: t('approve.do'), variant: 'primary', primary: true, value: 'ok', check }] });
      if (ok !== 'ok') return null;
      await comments.setApprover(said(who)).catch((err) => D.log('approve', err));
      return { who: said(who), why: said(why) };
    }
    return { ask };
  });
})();
