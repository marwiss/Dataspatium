// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an underlay's scale makes of its drawing, in words anybody can check (P-2999): "Dörrarna blir ungefär 0,8 m breda och hela
 * ritningen 29 m lång", with a warning when no building is like that, and what can be done about it: the scale the doors or the walls
 * say (data/drawing-scale), taken only when the person presses, or *Kalibrera*. Shown in *Bygg delar*, when it found nothing, and under
 * the underlay after a calibration.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/scale-note', ['ui/base', 'ui/basic', 'data/drawing-scale', 'data/underlays'], (base, basic, drawingScale, underlays) => {
    const { h, t, i18n } = base; const say = (key, params) => t('model.plan.scale.' + key, params);
    /** A scale this near the suggested one is the same, for what a door's width says. */
    const NEAR = 0.15;
    /** @param {any} item @param {any} facts @returns {{scale: number, by: 'doors'|'walls'}|null} the scale suggested, as the underlay has its own */
    function suggested(item, facts) {
      const got = drawingScale.suggest(facts); if (!got) return null;
      return { scale: Number((got.factor / (underlays.UNITS[item.units] || 1)).toPrecision(4)), by: got.by };
    }
    /** What the drawing becomes in a scale, in words; `odd` when no building is like it. @param {any} item @param {any} facts @param {number} scale */
    function words(item, facts, scale) {
      const seen = drawingScale.seen(facts, (underlays.UNITS[item.units] || 1) * scale); const num = (v) => i18n.formatNumber(v, { maximumFractionDigits: v < 0.1 ? 3 : v < 10 ? 2 : 0 });
      return { odd: seen.odd && seen.door ? 'doors.' + seen.odd : seen.odd, text: seen.door ? say('doors', { door: num(seen.door), long: num(seen.long) }) : seen.long ? say('long', { long: num(seen.long) }) : '' };
    }
    /**
     * @param {{item: any, facts: any, scale: number, use?: (scale: number) => void, calibrate?: () => void, always?: boolean, after?: boolean}} o `always`: Kalibrera also when nothing is odd; `after`: a person has just measured it
     * @returns {HTMLElement|null}
     */
    function create(o) {
      if (!o.facts) return null; const got = words(o.item, o.facts, o.scale); const hint = suggested(o.item, o.facts); if (!got.text) return null;
      const use = o.use && hint && Math.abs(hint.scale / o.scale - 1) > NEAR ? hint : null; const measure = o.calibrate && (got.odd || o.always || use) ? o.calibrate : null;
      return h('div', { class: 'dm-stack-xs', 'data-plan-scale-note': got.odd || 'ok' },
        h('p', { class: got.odd ? 'dm-error dm-small' : 'dm-help dm-small', role: got.odd ? 'alert' : 'status', text: got.odd ? got.text + ' ' + say(o.after ? 'after' : got.odd) : got.text }),
        use || measure ? h('div', { class: 'dm-row-wrap' },
          use ? basic.button({ label: say('use.' + use.by), icon: 'door-open', size: 'sm', title: say('use.' + use.by + '.tip'), 'data-plan-scale-use': '', onClick: () => /** @type {any} */ (o.use)(use.scale) }) : null,
          measure ? basic.button({ label: t('model.plan.underlays.calibrate'), icon: 'ruler', size: 'sm', title: say('calibrate.tip'), 'data-plan-scale-calibrate': '', onClick: measure }) : null) : null);
    }
    return { create, words, suggested };
  });
})();
