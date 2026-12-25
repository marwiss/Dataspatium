// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tool Mängder längs väg among the model tools in Analysera (ui/analysis/model-panel, P-1943): the length of the stretches, what
 * tells the layers apart and where the volumes come from; the answer (analysis/road-quantities) in the model panel's table, which
 * saves it as a dataset. What the file states otherwise than the shape, and what could not be divided, is told above and listed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/road-quantity-panel', ['ui/base', 'ui/basic', 'analysis/road-quantities'], (base, basic, quantities) => {
    const { h, t, i18n, replace } = base; const LISTED = 50;
    /** @param {{shell: any, refresh: () => void}} o refresh draws the fields and counts again */
    function create(o) {
      const s = { step: 20, by: 'namn', geometry: false }; const n = (/** @type {number} */ v, d = 0) => i18n.formatNumber(v, { maximumFractionDigits: d });
      const fields = () => [h('div', { class: 'dm-row-wrap' },
        basic.select(t('road.qty.step'), quantities.STEPS.map((v) => ({ value: String(v), label: v ? t('road.qty.step.m', { n: v }) : t('road.qty.step.part') })), String(s.step), (/** @type {string} */ v) => { s.step = Number(v); o.refresh(); }, { title: t('road.qty.step.tip'), 'data-road-qty-step': '' }),
        basic.select(t('road.qty.by'), quantities.BY.map((v) => ({ value: v, label: t('model.col.' + v) })), s.by, (/** @type {string} */ v) => { s.by = v; o.refresh(); }, { title: t('road.qty.by.tip'), 'data-road-qty-by': '' }),
        basic.select(t('road.qty.from'), [{ value: 'file', label: t('road.qty.from.file') }, { value: 'shape', label: t('road.qty.from.shape') }], s.geometry ? 'shape' : 'file', (/** @type {string} */ v) => { s.geometry = v === 'shape'; o.refresh(); }, { title: t('road.qty.from.tip'), 'data-road-qty-from': '' }))];
      /** @param {any} ds @param {HTMLElement} el @param {{isCurrent: () => boolean, showTable: (out: any) => void}} hooks */
      async function run(ds, el, hooks) {
        replace(el, h('dm-progress', { indeterminate: true, label: t('road.qty.reading') }));
        try {
          const out = await quantities.run(ds.id, s); if (!hooks.isCurrent()) return;
          if (!out.objects) { replace(el, h('p', { class: 'dm-help', 'data-road-qty-none': '', text: t('road.qty.none') })); return; }
          const note = [t('road.qty.note', { n: n(out.objects), m: n(out.measured) }), out.differs.length ? t('road.qty.differs.n', { n: n(out.differs.length), p: n(quantities.OFF * 100) }) : '', out.wholes.length ? t('road.qty.wholes.n', { n: n(out.wholes.length) }) : '', out.skipped ? t('road.qty.skipped', { n: n(out.skipped) }) : ''].filter(Boolean).join(' ');
          const how = [t('road.qty.how.along'), t('road.qty.how.whole')].concat(out.differs.slice(0, LISTED).map((x) => t('road.qty.differs', { name: x.name, file: n(x.file, 2), quantity: x.quantity, shape: n(x.shape, 2) })), out.wholes.slice(0, LISTED).map((x) => `${x.name}: ${t('road.qty.why.' + x.why)}`));
          hooks.showTable({ columns: out.columns, rows: out.rows, note, how, name: `${ds.name}: ${t('model.tool.road')}` });
        } catch (err) {
          if (!hooks.isCurrent()) return; const text = String((err && /** @type {any} */ (err).message) || err); o.shell.log(text, 'error'); replace(el, h('p', { class: 'dm-error dm-small', text }));
        }
      }
      return { fields, run, state: s };
    }
    return { create };
  });
})();
