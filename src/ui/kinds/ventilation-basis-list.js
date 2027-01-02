// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Underlag till kontrollanten* in the card *Ventilationskontroll (OVK)* (P-3352): the papers the controller needs, each there or not among the model's documents, and *Skapa PDF*
 * with the list, the systems, the designed flows, the flow diagram and the plans (viz/ventilation-basis). Read when it is unfolded; nothing is written and nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/ventilation-basis-list', ['ui/base', 'ui/basic', 'platform/files'], (base, basic, files) => {
    const { h, t, replace } = base;
    /** @param {any} ctx @param {any} ds the model dataset @returns {any} the folded part */
    function list(ctx, ds) {
      const body = h('div', { class: 'dm-stack-sm', 'aria-live': 'polite' }); const el = /** @type {any} */ (h('details', { class: 'dm-more', 'data-ovk-basis': '' }, h('summary', { text: t('ovk.basis.title') }), body));
      let turn = 0; let busy = false; let said = ''; let got = /** @type {any} */ (null);
      const kit = () => D.ensure(['kontrollera', 'draw', 'analysera'], () => D.require('viz/ventilation-basis')); const fail = (/** @type {any} */ err) => D.require('ui/overlays').failed(ctx.shell, err);
      const show = () => replace(body, h('p', { class: 'dm-help dm-small', text: [t('ovk.basis.help'), got.few ? t('ovk.basis.few') : ''].filter(Boolean).join(' ') }),
        h('ul', { class: 'dm-list dm-small' }, got.papers.map((/** @type {any} */ p) => h('li', { 'data-ovk-paper': p.id, 'data-ovk-there': String(p.found.length) }, p.name + ': ', h('strong', { text: t(p.found.length ? 'ovk.basis.there' : 'ovk.basis.not') }), p.found.length ? ` (${p.found.join(', ')})` : null))),
        h('p', { class: 'dm-help dm-xs', text: t('ovk.basis.missing') }), busy ? h('dm-progress', { indeterminate: true, label: t('ovk.basis.busy') }) : h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ovk.basis.go'), icon: 'file-text', size: 'sm', title: t('ovk.basis.go.tip'), 'data-ovk-basis-go': '', onClick: pdf })),
        said ? h('p', { class: 'dm-small', 'data-ovk-basis-said': '', text: said }) : null);
      async function pdf() {
        busy = true; said = ''; show();
        try { const made = await (await kit()).make({ ui: D.require('ui/overlays') }, ds.id); if (made) { files.download(made.blob, made.name); said = t('ovk.basis.saved', { file: made.name, n: made.sheets }); } } catch (err) { fail(err); }
        busy = false; show();
      }
      async function read() {
        const my = ++turn; replace(body, h('dm-progress', { indeterminate: true, label: t('logbook.reading') }));
        try { const now = await (await kit()).gather(ds.id); if (my !== turn) return; got = now; show(); } catch (err) { if (my === turn) { replace(body); el.open = false; fail(err); } }
      }
      el.addEventListener('toggle', () => { if (el.open && !busy) void read(); });
      return el;
    }
    return { list };
  });
})();
