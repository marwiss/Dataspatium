// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Kalibrera* by one known length (P-2999, P-3002): two points on the underlay and how long it is between them, in the building in
 * metres, or on the paper in centimetres with the scale the drawing says it has (20 cm in 1:100 is 20 m, as read on a ruler laid on the
 * sheet before it was photographed). The underlay gets its scale and stays where its first point is. ui/bearbeta/plan-underlays has
 * the points; this has the fields and the sum.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/underlay-measure', ['ui/base', 'ui/basic', 'data/underlays'], (base, basic, underlays) => {
    const { h, t, i18n } = base; const say = (key, params) => t('model.plan.underlays.cal.' + key, params);
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return /^\d*\.?\d+$/.test(x) ? Number(x) : NaN; };
    /** The person's last way to say a length and the drawing's scale, while the app runs. */
    const last = { of: 'building', paper: 100 };
    /** A calibration as it begins: a picture and a page by a length, a DXF by two points of the model. @param {any} item */
    const begin = (item) => ({ item, how: item.kind === 'dxf' ? 'points' : 'length', step: 0, own: [null, null], model: [null, null], of: last.of, length: '', paper: String(last.paper) });
    /** The length in the building, metres; NaN before it is given. @param {any} c */
    const metres = (c) => { const v = numberOf(c.length); const n = c.of === 'paper' ? v / 100 * numberOf(c.paper) : v; return n > 0 && n <= 100000 ? n : NaN; };
    /** Which way the calibration goes. @param {any} c @param {() => void} changed */
    const how = (c, changed) => basic.select(say('how'), ['length', 'points'].map((v) => ({ value: v, label: say('how.' + v) })), c.how, (v) => { c.how = v; changed(); }, { title: say('how.tip'), inline: '', 'data-plan-underlay-cal-how': '' });
    /** The fields of the length. @param {any} c */
    function fields(c) {
      const sum = h('span', { class: 'dm-help dm-xs', role: 'status', 'data-plan-underlay-cal-sum': '' }); const tell = () => { const m = metres(c); sum.textContent = c.of === 'paper' && m ? say('sum', { m: i18n.formatNumber(Math.round(m * 1000) / 1000) }) : ''; };
      const field = (key, label, tip) => { const x = /** @type {any} */ (h('dm-input', { label, value: c[key], inline: '', inputmode: 'decimal', title: tip, ['data-plan-underlay-cal-' + key]: '' })); x.addEventListener('input', () => { c[key] = String(x.value); tell(); }); return x; };
      const row = h('div', { class: 'dm-row-wrap' }); tell();
      const draw = () => { base.replace(row, field('length', say(c.of === 'paper' ? 'length.paper' : 'length.building'), say(c.of === 'paper' ? 'length.paper.tip' : 'length.building.tip')), c.of === 'paper' ? field('paper', say('paper'), say('paper.tip')) : null, sum); tell(); };
      draw();
      return h('div', { class: 'dm-stack-sm', 'data-plan-underlay-cal-measure': '' }, basic.select(say('of'), ['building', 'paper'].map((v) => ({ value: v, label: say('of.' + v) })), c.of, (v) => { c.of = v; draw(); }, { title: say('of.tip'), inline: '', 'data-plan-underlay-cal-of': '' }), row);
    }
    /** The placement the length gives, null when the points are the same. @param {any} c */
    function placement(c) { if (c.of === 'paper') last.paper = numberOf(c.paper); last.of = c.of; return underlays.oneLength(c.item, c.own[0], c.own[1], metres(c)); }
    return { begin, how, fields, metres, placement };
  });
})();
