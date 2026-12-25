// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The places of a check's findings pointed out in 3D (G691): a finding that is a point of a large element, such as a spike in a terrain,
 * is not found by marking the element. The marks are those of Fynd i vyn (viz/finding-marks); the camera goes to the first place, and a
 * mark pressed says what was found and is taken away, the last one with the marks themselves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/spot-marks', ['viz/finding-marks', 'ui/i18n', 'analysis/model-health'], (marks, i18n, health) => {
    /** How far around a place the camera shows, in metres. */
    const AROUND = 15;
    /** The corners of what the camera shows of a place. @param {{at: number[], size?: number}} x */
    const aroundOf = (x) => { const r = Math.max(AROUND, Number(x.size) || 0); return [x.at.map((v) => v - r), x.at.map((v) => v + r)]; };
    /**
     * @param {any} view viz/model-draw's handle
     * @param {{spots: Array<{at: number[], ids: number[], severity: string, name: string, size?: number}>, seen: boolean}} asked the places in the
     *   model's coordinates; kept by the view, so that a new drawing has the marks that are left and the camera stays where the person put it
     * @param {{say: (text: string) => void, off: () => void}} o say: words for the person; off: the last mark was pressed
     */
    function create(view, asked, o) {
      const rank = (x) => health.SEVERITIES.indexOf(x.severity);
      asked.spots = asked.spots.filter((x) => Array.isArray(x.at) && x.at.every(Number.isFinite)).sort((a, b) => rank(a) - rank(b));
      const layer = marks.create(view, { list: () => asked.spots, pick: (taken) => {
        o.say(taken.map((x) => x.name).slice(0, 3).join(' ') + (taken.length > 3 ? ' …' : ''));
        asked.spots = asked.spots.filter((x) => !taken.includes(x)); if (asked.spots.length) layer.refresh(); else o.off();
      } });
      const n = asked.spots.length;
      if (n && !asked.seen) { asked.seen = true; view.fitPoints(aroundOf(asked.spots[0])); layer.refresh(); o.say(i18n.t(n > 1 ? 'spotmarks.many' : 'spotmarks.one', { n: i18n.formatNumber(n) })); }
      return { shown: layer.shown, destroy: layer.destroy };
    }
    return { create, aroundOf };
  });
})();
