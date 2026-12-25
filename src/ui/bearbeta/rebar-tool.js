// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Armeringsjärn (P-753, core 1.62.0's create_reinforcing_bar), one of ui/bearbeta/build-tools' tools: a bar along the points clicked at
 * its height over the storey, bent round at each, and the last point again, Enter or Klar makes it. Höjd changed between two clicks
 * takes the bar straight up or down there, and Uppböjda ändar turns both its ends up. Several bars of one mark lie side by side, or
 * over each other, at a spacing, as one element.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/rebar-tool', ['ui/base', 'ui/basic', 'ui/bearbeta/bar-fields'], (base, basic, barFields) => {
    const { t, i18n } = base;
    /** The way the bars are repeated: to the left or the right of the way the first is drawn, or upward. */
    const WAYS = ['left', 'right', 'up'];
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    const SHOWN = 40;

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const st = Object.assign(barFields.start(12), { z: 0.05, ends: 0, count: 1, spacing: 0.2, way: 'left' });
      /** The bar's points: those clicked, with the ends turned up. @param {number[][]} pts */
      const pathOf = (pts) => (st.ends > 0 && pts.length > 1 ? [[pts[0][0], pts[0][1], tidy(pts[0][2] + st.ends)], ...pts, [pts[pts.length - 1][0], pts[pts.length - 1][1], tidy(pts[pts.length - 1][2] + st.ends)]] : pts);
      /** The way the bars are repeated, across the first stretch that is not plumb. @param {number[][]} pts */
      function wayOf(pts) {
        if (st.way === 'up') return [0, 0, 1];
        const i = pts.findIndex((p, k) => k > 0 && Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]) > 1e-6);
        if (i < 1) return null;
        const d = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]; const l = Math.hypot(d[0], d[1]); const side = st.way === 'left' ? 1 : -1;
        return [tidy(-d[1] / l * side), tidy(d[0] / l * side), 0];
      }
      /** The points after a click there: straight up or down first when Höjd is another. @param {number[]} q */
      function next(q) {
        const last = s.chain[s.chain.length - 1];
        if (!last) return [[q[0], q[1], st.z]];
        const out = Math.abs(st.z - last[2]) > 1e-6 ? [[last[0], last[1], st.z]] : [];
        return last[0] === q[0] && last[1] === q[1] ? out : out.concat([[q[0], q[1], st.z]]);
      }
      /** @param {number[]} q */
      function place(q) {
        const more = next(q);
        if (more.length) s.chain = s.chain.concat(more); else end();
      }
      /** The bar made of its points; refused, it keeps them. */
      function end() {
        if (s.chain.length < 2) return;
        const bar = barFields.argsOf(st); const many = st.count > 1; const way = many ? wayOf(s.chain) : null;
        if (bar.error) { s.error = bar.error; return; }
        if (many && !way) { s.error = t('model.edit.rebar.way.needed'); return; }
        if (!kit.add('create_reinforcing_bar', Object.assign({ storey: kit.storeyArg(), path: pathOf(s.chain), count: many ? st.count : null, spacing: many ? st.spacing : null, direction: way, part_of: null }, bar.args, { name: bar.args.name || t('model.edit.tool.rebar') }))) return;
        s.drawn.push(...s.chain.map((p) => p.slice(0, 2))); s.chain = [];
      }
      /** The bars as they will be, at their height, with the length of one. */
      function sketch() {
        const pts = pathOf(s.chain.concat(s.hover && s.chain.length ? next(s.hover) : []));
        if (pts.length < 2) return [];
        let far = 0; for (let i = 1; i < pts.length; i++) far += Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k]));
        const way = st.count > 1 ? wayOf(pts) : null;
        const label = `${st.count > 1 ? st.count + ' × ' : ''}Ø${i18n.formatNumber(st.diameter)}, ${i18n.formatNumber(far, { maximumFractionDigits: 2 })} m`;
        return Array.from({ length: way ? Math.min(SHOWN, st.count) : 1 }, (_, i) => Object.assign({ high: true, pts: pts.map((p) => p.map((v, k) => v + (way ? way[k] * st.spacing * i : 0))) }, i ? {} : { at: pts[pts.length - 1], label }));
      }
      const attr = (key, more) => Object.assign({ title: t(`model.edit.rebar.${key}.tip`), 'data-model-tools-build': 'rebar.' + key }, more || {});
      const num = (key, more, zero) => kit.num(t('model.edit.rebar.' + key), st[key], attr(key, more), (v) => { st[key] = v; kit.render(); }, zero);
      const bar = () => barFields.fields(kit, st, 'data-model-tools-build', 'rebar');
      /** The options used most. @returns {any[]} */
      const fields = () => [bar().diameter, num('z', {}, 'signed'), num('ends', {}, true),
        kit.num(t('model.edit.rebar.count'), st.count, attr('count', { step: '1', min: '1', max: '500' }), (v) => { st.count = Math.min(500, Math.max(1, Math.round(v))); kit.render(); }),
        ...(st.count > 1 ? [num('spacing'), basic.select(t('model.edit.rebar.way'), WAYS.map((v) => ({ value: v, label: t('model.edit.rebar.way.' + v) })), st.way, (v) => { st.way = v; kit.render(); }, Object.assign({ inline: '' }, attr('way')))] : [])];
      /** The options used seldom, under Fler alternativ. */
      const more = () => bar().rest;
      const step = () => (s.chain.length >= 2 ? 'model.edit.rebar.end' : s.chain.length ? 'model.edit.rebar.next' : 'model.edit.rebar.first');
      /** @param {(key: string, value: any) => string} say */
      const choices = (say) => [`${st.count > 1 ? st.count + ' × ' : ''}Ø${i18n.formatNumber(st.diameter)} mm`, say('model.edit.rebar.z', st.z), st.mark.trim()];
      return { state: st, place, end, sketch, fields, more, step, choices, points: () => [], proposed: () => false, leave: () => {} };
    }
    return { WAYS, create };
  });
})();
