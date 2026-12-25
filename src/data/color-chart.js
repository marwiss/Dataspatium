// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's own chart of surface colours for materials (P-433): ten hues in four tones and eight greys, computed at even steps of
 * lightness in the OKLab colour space (Björn Ottosson, public domain), so that a tone is as light in every hue. It copies no
 * manufacturer's or standard's chart: RAL's and NCS's tables are licensed and are not here, and a colour of the chart answers to none of
 * their codes. A colour is named by its hue and tone, and what goes into the model is its #rrggbb.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/color-chart', [], () => {
    /** The hues, by their angle in OKLab, and how strong each is (its chroma at full tone). */
    const HUES = [['red', 27, 0.13], ['brown', 50, 0.075], ['orange', 60, 0.13], ['yellow', 92, 0.125], ['olive', 115, 0.075], ['green', 148, 0.105], ['turquoise', 195, 0.08], ['blue', 250, 0.11], ['violet', 300, 0.1], ['pink', 355, 0.105]];
    const TONES = [['light', 0.88, 0.4], ['clear', 0.72, 1], ['deep', 0.54, 1], ['dark', 0.35, 0.6]];
    const GREYS = [0.98, 0.91, 0.82, 0.72, 0.6, 0.47, 0.34, 0.22];
    /** OKLCH as #rrggbb; a colour outside sRGB is made paler until it is inside. @param {number} l @param {number} c @param {number} angle degrees */
    function hex(l, c, angle) {
      const a = Math.cos(angle * Math.PI / 180); const b = Math.sin(angle * Math.PI / 180);
      for (let k = c; ; k = Math.max(0, k - 0.004)) {
        const L = (l + 0.3963377774 * a * k + 0.2158037573 * b * k) ** 3; const M = (l - 0.1055613458 * a * k - 0.0638541728 * b * k) ** 3; const S = (l - 0.0894841775 * a * k - 1.291485548 * b * k) ** 3;
        const rgb = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
        if (k > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) continue;
        return '#' + rgb.map((v) => { const x = Math.max(0, Math.min(1, v)); const s = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; return Math.round(s * 255).toString(16).padStart(2, '0'); }).join('');
      }
    }
    /** The chart, a row per tone and the greys last. @type {Array<Array<{id: string, hue: string, tone: string, hex: string}>>} */
    const ROWS = TONES.map(([tone, l, k]) => HUES.map(([hue, angle, c]) => ({ id: `${hue}-${tone}`, hue: String(hue), tone: String(tone), hex: hex(Number(l), Number(c) * Number(k), Number(angle)) })))
      .concat([GREYS.map((l, i) => ({ id: 'grey-' + (i + 1), hue: 'grey', tone: String(i + 1), hex: hex(l, 0, 0) }))]);
    /** A colour's name in the app's language. @param {{hue: string, tone: string}} x */
    const nameOf = (x) => (x.hue === 'grey' ? D.t('colorchart.grey', { n: x.tone }) : D.t('colorchart.name', { hue: D.t('colorchart.hue.' + x.hue), tone: D.t('colorchart.tone.' + x.tone) }));
    return { ROWS, hex, nameOf };
  });
})();
