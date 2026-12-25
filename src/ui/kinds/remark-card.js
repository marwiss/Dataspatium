// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Anmärkningar på planen* (proposal 401, P-2548) in Kontrollera's page of a model: the storeys' plans with their elements to the phone
 * (data/remark-form) after a look at what leaves. The remarks come back as a BCF file, read in like any other.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/remark-card', ['ui/base', 'ui/basic', 'ui/overlays', 'data/remark-form'], (base, basic, overlays, remarkForm) => {
    const { h, t, i18n, replace } = base;

    /** Till telefonen: what leaves is shown, then the form waits in Enheter in Dela. @param {any} ctx @param {any} ds the model @returns {Promise<any|null>} */
    async function toPhone(ctx, ds) {
      const plans = await remarkForm.plansOf(ds); const sum = remarkForm.summaryOf(plans);
      if (!sum.elements && !sum.rooms.length) throw new Error(t('remark.err.empty'));
      const ok = await overlays.dialog.open({ title: t('photo.phone.review.title'), body: h('div', { class: 'dm-stack', 'data-remark-review': '' }, h('p', { text: t('remark.review.text', { name: ds.name }) }),
        h('ul', null, h('li', { text: t('photo.phone.review.storeys', { n: i18n.formatNumber(sum.storeys.length), names: sum.storeys.join(', ') }) }), h('li', { text: t('remark.review.elements', { n: i18n.formatNumber(sum.elements) }) }),
          sum.rooms.length ? h('li', { text: t('photo.phone.review.names', { names: i18n.listOf(sum.rooms, 30) }) }) : null),
        plans.short ? h('div', { class: 'dm-warn dm-small', 'data-remark-over': '' }, remarkForm.overOf(plans).map((text) => h('p', { text }))) : null,
        h('p', { class: 'dm-help', text: t('remark.review.back') })),
      actions: [{ label: t('common.cancel'), value: false }, { label: t('field.review.go'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const made = await remarkForm.formOf(ds, plans);
      ctx.store.set({ devicesPending: { name: made.pack.name, label: made.form.title, blob: made.pack.blob, kind: 'field-form' } });
      ctx.shell.log(t('sitecheck.sent', { name: made.form.title }), 'ok');
      ctx.store.set({ delaTab: 'devices' });
      ctx.shell.activate('dela');
      return made;
    }
    /** @param {any} ctx shell context @param {any} ds the chosen model @returns {{el: HTMLElement}} */
    function create(ctx, ds) {
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'plan-remarks' }); let busy = false; let error = '';
      const send = async () => {
        if (busy) return;
        busy = true; error = ''; draw();
        try { await toPhone(ctx, ds); } catch (err) { error = String((err && err.message) || err); ctx.shell.log(error, 'error'); } finally { busy = false; draw(); }
      };
      function draw() {
        replace(el, h('h3', { text: t('remark.title') }), h('p', { class: 'dm-help', text: t('remark.help') }),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('sitecheck.phone'), icon: 'smartphone', size: 'sm', loading: busy, title: t('remark.phone.tip'), 'data-remark-tophone': '', onClick: send })),
          error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null);
      }
      draw();
      return { el };
    }
    return { create, toPhone };
  });
})();
