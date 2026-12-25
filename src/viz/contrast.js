// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A drawing's own colours made readable on the background they are shown on, as CAD viewers do: black and white (DXF colour 7) take
 * the theme's text colour through `currentColor`, and a colour too close to the background is mixed with white or black until it
 * stands out. The answer is a style sheet over the drawing's attributes, so the drawing itself, and what is exported of it, keeps
 * the file's colours.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/contrast', [], () => {
    /** What lines and other graphics need against what they lie on (WCAG 2.2, 1.4.11). */
    const LEAST = 3;
    const STEPS = 20;
    /** @param {string} text #rgb, #rrggbb or rgb(r, g, b) @returns {number[]|null} */
    function parse(text) {
      const s = String(text || '').trim(); const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
      if (short) return short.slice(1).map((x) => parseInt(x + x, 16));
      const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(s);
      if (long) return long.slice(1).map((x) => parseInt(x, 16));
      const rgb = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/.exec(s);
      return rgb ? rgb.slice(1).map(Number) : null;
    }
    const luminance = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const between = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    /** The contrast between two colours, 1 to 21; 0 when one of them cannot be read. @param {string} a @param {string} b */
    function ratio(a, b) { const x = parse(a); const y = parse(b); return x && y ? between(x, y) : 0; }
    /**
     * The colour itself when it stands out from the background, else the nearest mix with white or black that does.
     * @param {string} colour @param {string} background @param {number} [least] @returns {string}
     */
    function readable(colour, background, least = LEAST) {
      const c = parse(colour); const b = parse(background);
      if (!c || !b || between(c, b) >= least) return colour;
      const end = between([255, 255, 255], b) >= between([0, 0, 0], b) ? 255 : 0;
      for (let i = 1; i <= STEPS; i++) {
        const mixed = c.map((v) => Math.round(v + ((end - v) * i) / STEPS));
        if (i === STEPS || between(mixed, b) >= least) return '#' + mixed.map((v) => v.toString(16).padStart(2, '0')).join('');
      }
      return colour;
    }
    /**
     * The style sheet that makes a drawing's colours (data/dxf's `stroke="#rrggbb"`) readable: one rule per colour that needs it.
     * @param {string} svg the drawing's text @param {string} background @param {string} [scope] a selector the rules hold within
     */
    function rules(svg, background, scope = 'svg') {
      const found = new Set(Array.from(svg.matchAll(/ stroke="(#[0-9a-f]{6})"/gi), (m) => m[1]));
      const out = [];
      for (const colour of found) { const to = readable(colour, background); if (to !== colour) out.push(`${scope} [stroke="${colour}"]{stroke:${to};color:${to}}`); }
      return out.join('\n');
    }
    /** The app's surface and text colours in the theme shown. @returns {{surface: string, ink: string}} */
    function theme() {
      const cs = getComputedStyle(document.documentElement); const of = (name, other) => { const v = cs.getPropertyValue(name).trim(); return parse(v) ? v : other; };
      return { surface: of('--dm-surface', '#ffffff'), ink: of('--dm-text', '#000000') };
    }
    /** A drawing for an image on the app's surface: the same drawing with the style sheet in it. @param {string} svg */
    function onSurface(svg) {
      const { surface, ink } = theme(); const at = svg.indexOf('>', svg.indexOf('<svg')) + 1;
      return at > 0 ? `${svg.slice(0, at)}<style>svg{color:${ink}}\n${rules(svg, surface)}</style>${svg.slice(at)}` : svg;
    }
    return { LEAST, ratio, readable, rules, theme, onSurface };
  });
})();
