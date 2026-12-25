// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One look for every chart engine: reads the design tokens (src/ui/design/tokens.css) at render time
 * and turns them into a Vega config and a D3 style object. Light and dark themes come for free since
 * the tokens change with the theme.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/theme', ['viz/locale', 'ui/theme'], (locale, uiTheme) => {
    const FALLBACK_PALETTE = ['#0072b2', '#e69f00', '#009e73', '#d55e00', '#56b4e9', '#cc79a7', '#f0e442', '#7f7f7f'];

    function cssVar(name, fallback) {
      if (typeof document === 'undefined') return fallback;
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    }
    function hexToRgb(hex) {
      const m = String(hex).trim().replace('#', '');
      const s = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
      const n = parseInt(s, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
    /** Linear RGB interpolation between two hex colours. */
    function interpolateHex(a, b, t) {
      const x = hexToRgb(a); const y = hexToRgb(b);
      return toHex(x.map((v, i) => v + (y[i] - v) * t));
    }
    /** Interpolator over a three-stop diverging palette. */
    function diverging(neg, mid, pos) { return (t) => (t < 0.5 ? interpolateHex(neg, mid, t * 2) : interpolateHex(mid, pos, (t - 0.5) * 2)); }
    const COLOUR_NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
    const COLOUR_FUNCTION = new RegExp(`^(?:rgba?|hsla?)\\(\\s*${COLOUR_NUMBER}(?:%|deg|rad|grad|turn)?(?:\\s*[,/]?\\s*${COLOUR_NUMBER}%?){2,3}\\s*\\)$`, 'i');
    /**
     * A colour that a chart definition names (a map layer's style, a class, a legend), kept only when it is a colour and
     * nothing else: #rgb, #rgba, #rrggbb or #rrggbbaa, rgb(), rgba(), hsl() or hsla() of numbers, or a colour's name. Where the
     * page has CSS.supports it must also accept the value as a colour. Anything else (a url(), more declarations, markup) gives
     * null, so the caller draws its own colour: the value goes into CSS, SVG attributes and published HTML.
     * @param {any} value @returns {string|null}
     */
    function cssColor(value) {
      if (typeof value !== 'string') return null;
      const v = value.trim().toLowerCase();
      if (!v || v.length > 64) return null;
      if (!/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(v) && !COLOUR_FUNCTION.test(v) && !/^[a-z]{3,24}$/.test(v)) return null;
      const css = /** @type {any} */ (globalThis).CSS;
      return !css || typeof css.supports !== 'function' || css.supports('color', v) ? v : null;
    }

    // ---- on paper (B-270) ---------------------------------------------------------------------------------------------
    let paper = 0; let light = /** @type {any} */ (null);
    const onDark = () => !paper && uiTheme.effective() === 'dark';
    /**
     * Draws for a page that is white in every theme (a document): while `fn` runs the tokens are the light theme's.
     * @template T @param {() => Promise<T>} fn @returns {Promise<T>}
     */
    async function onPaper(fn) { paper++; try { return await fn(); } finally { paper--; } }
    /** The light theme's tokens, read once with the page's theme changed for the reading alone, before anything is painted. */
    function lightTokens() {
      if (!light) {
        const root = document.documentElement; const was = root.getAttribute('data-theme');
        root.setAttribute('data-theme', 'light');
        try { light = readTokens(); } finally { if (was === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', was); }
      }
      return structuredClone(light);
    }
    /** @type {Map<string, string>} */ const lightValues = new Map();
    /** One token as the drawing under way needs it: the page's theme, or the light theme's on paper. @param {string} name @param {string} fallback */
    function token(name, fallback) {
      if (!paper || uiTheme.effective() !== 'dark') return cssVar(name, fallback);
      if (!lightValues.has(name)) {
        const root = document.documentElement; const was = root.getAttribute('data-theme');
        root.setAttribute('data-theme', 'light');
        try { lightValues.set(name, cssVar(name, '')); } finally { if (was === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', was); }
      }
      return lightValues.get(name) || fallback;
    }
    /** Current token values relevant to charts. */
    const tokens = () => (paper && uiTheme.effective() === 'dark' ? lightTokens() : readTokens());
    function readTokens() {
      const palette = FALLBACK_PALETTE.map((fb, i) => cssVar(`--dm-cat-${i + 1}`, fb));
      return {
        palette,
        sequential: [cssVar('--dm-seq-start', '#dbe9f6'), cssVar('--dm-seq-end', '#08306b')],
        diverging: [cssVar('--dm-div-neg', '#b2182b'), cssVar('--dm-div-mid', '#f7f7f7'), cssVar('--dm-div-pos', '#2166ac')],
        font: cssVar('--dm-font-sans', 'Inter, system-ui, sans-serif').replace(/"/g, ''),
        text: cssVar('--dm-text', '#1f252e'),
        muted: cssVar('--dm-text-muted', '#545c69'),
        faint: cssVar('--dm-text-faint', '#5d6672'),
        cut: cssVar('--dm-cut', '#545c69'),
        border: cssVar('--dm-border', '#e1e4e9'),
        grid: cssVar('--dm-grid', '#e6e4de'),
        background: cssVar('--dm-surface', '#ffffff'),
        accent: cssVar('--dm-accent', '#2b6cb0'),
        ok: cssVar('--dm-ok', '#16703f'),
        warn: cssVar('--dm-warn', '#8f5a0b'),
        error: cssVar('--dm-error', '#c0392b'),
        // A model's drawings on paper (viz/model-sheets): the same in every theme.
        drawing: { ink: cssVar('--dm-drawing-ink', '#000000'), new: cssVar('--dm-drawing-new', '#c0392b'), demolish: cssVar('--dm-drawing-demolish', '#e69f00'), linked: cssVar('--dm-drawing-linked', '#8a8a8a'), systems: ['#0072b2', '#c44f00', '#00785a', '#a0437a', '#5a4fb0', '#6b5b00'].map((fb, i) => cssVar(`--dm-drawing-system-${i + 1}`, fb)) },
        dark: onDark(),
        // A street map under a plan, darkened in the dark theme, and a background map toned down for the person (B-118, F512 a).
        planMapFilter: cssVar('--dm-plan-map-filter', 'none'),
        planMapTone: cssVar('--dm-plan-map-tone', 'grayscale(1) opacity(0.5)'),
        // A drawing under a storey in plan (K5, data/underlays): a DXF's lines, and the paper a PDF page is drawn on.
        underlayLine: cssVar('--dm-underlay-line', '#cc79a7'),
        underlayPaper: cssVar('--dm-underlay-paper', '#ffffff'),
      };
    }

    /**
     * Vega config built from the tokens.
     * @param {{transparent?: boolean, background?: string, legend?: string}} [options]
     */
    function vegaConfig(options = {}) {
      const tk = tokens();
      return {
        background: options.transparent ? null : (options.background || tk.background),
        font: tk.font,
        padding: 12,
        countTitle: D.t('viz.aggname.count'),
        view: { stroke: null },
        title: { font: tk.font, fontSize: 16, fontWeight: 600, color: tk.text, anchor: 'start', subtitleColor: tk.muted, subtitleFontSize: 12, subtitleFontWeight: 400, offset: 14 },
        axis: {
          labelFont: tk.font, titleFont: tk.font, labelColor: tk.muted, titleColor: tk.text, labelFontSize: 11, titleFontSize: 12, titleFontWeight: 500,
          domainColor: tk.border, tickColor: tk.border, gridColor: tk.grid, labelPadding: 4, titlePadding: 8, labelLimit: 180,
        },
        axisX: { grid: false },
        axisY: { grid: true, domain: false, ticks: false },
        legend: { labelFont: tk.font, titleFont: tk.font, labelColor: tk.muted, titleColor: tk.text, labelFontSize: 11, titleFontSize: 12, titleFontWeight: 500, symbolType: 'circle', orient: options.legend || 'right', labelLimit: 200 },
        header: { labelFont: tk.font, titleFont: tk.font, labelColor: tk.text, titleColor: tk.text, labelFontSize: 12, titleFontSize: 12 },
        range: {
          category: tk.palette,
          ordinal: { scheme: 'dataspatium-seq' },
          ramp: { scheme: 'dataspatium-seq' },
          heatmap: { scheme: 'dataspatium-seq' },
          diverging: { scheme: 'dataspatium-div' },
        },
        mark: { tooltip: true, color: tk.palette[0] },
        bar: { cornerRadiusEnd: 0 },
        line: { strokeWidth: 2 },
        area: { opacity: 0.85 },
        point: { size: 56, filled: true, opacity: 0.85 },
        circle: { size: 56, opacity: 0.85 },
        arc: { stroke: tk.background, strokeWidth: 1 },
        rect: { stroke: null },
        boxplot: { median: { color: tk.text }, rule: { color: tk.text } },
        timeFormat: '%Y-%m-%d',
        text: { font: tk.font, fontSize: 11, color: tk.text },
      };
    }

    /** Style values for D3 templates. */
    function d3Style() {
      const tk = tokens();
      return Object.assign({}, tk, { label: 11, small: 10, title: 16, subtitle: 12, strokeWidth: 2, interpolateSeq: (t) => interpolateHex(tk.sequential[0], tk.sequential[1], t), interpolateDiv: diverging(tk.diverging[0], tk.diverging[1], tk.diverging[2]) });
    }

    // ---- a plan map in the dark theme (B-118) ------------------------------------------------------------------------
    /** Whether the dark theme shows, kept as the theme changes so that a map's renderers can ask it for every feature. */
    let dark = uiTheme.effective() === 'dark';
    uiTheme.onChange(() => { dark = uiTheme.effective() === 'dark'; darkColours.clear(); });
    const isDark = () => dark && !paper;
    const darkColours = new Map();
    /** A colour as [r, g, b, a] (0–255, a 0–1) from #rgb, #rrggbb, rgb() or rgba(), else null. @param {any} color */
    function parseColour(color) {
      const v = String(color || '').trim().toLowerCase();
      let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
      if (m) { const [r, g, b] = hexToRgb(v); return [r, g, b, 1]; }
      m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(v);
      if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
      return null;
    }
    /**
     * A plan map's colour for the dark theme (B-118): a colour keeps its hue and becomes dark where it was light (light green
     * dark green, light yellow dark yellow), and a grey turns over (black ink white, white paper black, light grey dark grey).
     * #rgb and #rrggbb give #rrggbb, rgb() and rgba() give rgba(); anything else is returned as it was.
     * @param {string} color @returns {string}
     */
    function darkColour(color) {
      const key = String(color);
      if (darkColours.has(key)) return darkColours.get(key);
      const c = parseColour(color);
      let out = color;
      if (c) {
        const [r, g, b] = c.slice(0, 3).map((x) => x / 255);
        const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2; const d = max - min;
        const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
        let hue = 0;
        if (d) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        hue = (hue * 60 + 360) % 360;
        // A grey turns over; a colour goes to the dark band, the lightest the darkest, so that neighbours stay apart.
        const grey = s < 0.12 || d < 0.06;
        const l2 = grey ? 1 - l : Math.max(0.16, Math.min(0.5, 0.1 + (1 - l) * 0.55));
        const s2 = grey ? s : Math.min(1, s);
        const k = (1 - Math.abs(2 * l2 - 1)) * s2; const x = k * (1 - Math.abs(((hue / 60) % 2) - 1)); const m0 = l2 - k / 2;
        const [r1, g1, b1] = hue < 60 ? [k, x, 0] : hue < 120 ? [x, k, 0] : hue < 180 ? [0, k, x] : hue < 240 ? [0, x, k] : hue < 300 ? [x, 0, k] : [k, 0, x];
        const rgb = [r1 + m0, g1 + m0, b1 + m0].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255));
        out = /^\s*#/.test(key) ? toHex(rgb) : `rgba(${rgb.join(',')},${c[3]})`;
      }
      darkColours.set(key, out);
      return out;
    }
    /** An area's colour in the dark theme: darkColour, but a colour that was dark already stays, for a large bright area glares. @param {string} color @returns {string} */
    function darkFill(color) {
      const light = (v) => { const c = parseColour(v); return c ? Math.max(c[0], c[1], c[2]) + Math.min(c[0], c[1], c[2]) : 0; };
      const out = darkColour(color); return light(out) > light(color) ? color : out;
    }
    /** A plan map's colour as the theme shows it: darkColour in the dark theme, the colour itself in the light. @param {string} color */
    const mapColour = (color) => (isDark() ? darkColour(color) : color);

    return { tokens, token, onPaper, vegaConfig, d3Style, interpolateHex, diverging, cssColor, FALLBACK_PALETTE, locale, isDark, darkColour, darkFill, mapColour };
  });
})();
