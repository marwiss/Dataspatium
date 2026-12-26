// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A drawing context with the part of the canvas 2D API that the plan map's symbols use (viz/plan-symbols), which writes SVG instead
 * of pixels (B-123): paths with lines, arcs and rectangles, fill and stroke with dashes, caps and joins, text with its alignment and
 * baseline, save and restore, translate, rotate and scale, and patterns drawn as vector tiles. The plan sheet (viz/plan-sheet) draws
 * with the same functions as the plan view, so the sheet in SVG and PDF has the plan view's symbols as vectors, never as an image.
 * Every text and colour is escaped; nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/svg-context', ['platform/text'], (text) => {
    const esc = text.escapeHtml;
    /** A number for SVG: at most three decimals, no "-0". @param {number} v */
    const n = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? '0' : String(r); };
    /** The SVG text-anchor of a canvas textAlign. */
    const ANCHOR = { left: 'start', start: 'start', center: 'middle', right: 'end', end: 'end' };
    /**
     * How far below a canvas textBaseline the alphabetic baseline lies, in parts of the font size: the text is written on its
     * alphabetic baseline, so the PDF converter and every SVG reader place it alike (dominant-baseline is not read the same
     * everywhere). Measured as the canvas places it where TextMetrics tells (alphabeticBaseline), else from the font's ascent and
     * descent as Chromium does.
     */
    const BASELINES = ['top', 'hanging', 'middle', 'alphabetic', 'ideographic', 'bottom'];
    const shifts = new Map();
    let measurer = null;
    /** @param {string} font @returns {Record<string, number>} */
    function shiftsOf(font) {
      if (shifts.has(font)) return shifts.get(font);
      const size = fontSize(font);
      let a = 0.905; let dd = 0.212;
      const out = {};
      measurer = measurer || (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
      if (measurer) {
        measurer.font = font; measurer.textBaseline = 'alphabetic';
        const m = measurer.measureText('Hg');
        if (m.fontBoundingBoxAscent > 0) { a = m.fontBoundingBoxAscent / size; dd = (m.fontBoundingBoxDescent || 0) / size; }
        measurer.textBaseline = 'top';
        const top = measurer.measureText('Hg').alphabeticBaseline;
        if (typeof top === 'number' && top) {
          const sign = top > 0 ? 1 : -1;
          for (const b of BASELINES) { measurer.textBaseline = /** @type {any} */ (b); out[b] = (sign * measurer.measureText('Hg').alphabeticBaseline) / size; }
        }
        measurer.textBaseline = 'alphabetic';
      }
      if (!('middle' in out)) Object.assign(out, { top: a, hanging: a * 0.8, middle: (a - dd) / 2, alphabetic: 0, ideographic: -dd, bottom: -dd });
      shifts.set(font, out);
      return out;
    }

    /**
     * A context that writes SVG. `toSvg()` gives the elements drawn so far (with the patterns' defs first), to be put in an <svg>.
     * `lettering` sets every text `wide` times as wide as its typeface has it, and slanted (P-2833). @param {{idPrefix?: string, lettering?: {wide?: number, italic?: boolean}|null}} [options] @returns {any}
     */
    function create(options = {}) {
      const prefix = String(options.idPrefix || 'p'); const wide = (options.lettering && options.lettering.wide) || 1; const slanted = !!(options.lettering && options.lettering.italic);
      /** A font as the lettering has it. */
      const lettered = (font) => (slanted && parseFont(font).style === 'normal' ? 'italic ' + font.replace(/^\s*normal\s+/, '') : font);
      const out = [];
      const defs = [];
      let ids = 0;
      /** The state that save and restore keep. */
      let st = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, dash: [], lineDashOffset: 0, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1, m: [1, 0, 0, 1, 0, 0] };
      const stack = [];
      let d = [];
      let last = null;
      /** A point through the current transform. */
      const tp = (x, y) => [st.m[0] * x + st.m[2] * y + st.m[4], st.m[1] * x + st.m[3] * y + st.m[5]];
      /** How much the transform scales lengths (rotation and translation keep them). */
      const k = () => Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2])) || 1;
      const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
      /** A paint as SVG: a colour, or a pattern from createPattern. */
      const paint = (v) => (v && typeof v === 'object' && v.svgRef ? `url(#${v.svgRef})` : esc(String(v)));
      const alpha = () => (st.globalAlpha < 1 ? ` opacity="${n(st.globalAlpha)}"` : '');
      function strokeAttrs() {
        const s = k();
        let a = ` stroke="${paint(st.strokeStyle)}" stroke-width="${n(st.lineWidth * s)}"`;
        if (st.lineCap !== 'butt') a += ` stroke-linecap="${esc(st.lineCap)}"`;
        if (st.lineJoin !== 'miter') a += ` stroke-linejoin="${esc(st.lineJoin)}"`;
        if (st.dash.length) a += ` stroke-dasharray="${st.dash.map((v) => n(v * s)).join(' ')}"` + (st.lineDashOffset ? ` stroke-dashoffset="${n(st.lineDashOffset * s)}"` : '');
        return a;
      }
      const ctx = {
        isSvg: true,
        get fillStyle() { return st.fillStyle; }, set fillStyle(v) { st.fillStyle = v; },
        get strokeStyle() { return st.strokeStyle; }, set strokeStyle(v) { st.strokeStyle = v; },
        get lineWidth() { return st.lineWidth; }, set lineWidth(v) { if (Number(v) > 0) st.lineWidth = Number(v); },
        get lineDashOffset() { return st.lineDashOffset; }, set lineDashOffset(v) { st.lineDashOffset = Number(v) || 0; },
        get lineCap() { return st.lineCap; }, set lineCap(v) { st.lineCap = String(v); },
        get lineJoin() { return st.lineJoin; }, set lineJoin(v) { st.lineJoin = String(v); },
        get miterLimit() { return st.miterLimit; }, set miterLimit(v) { st.miterLimit = Number(v) || 10; },
        get font() { return st.font; }, set font(v) { st.font = String(v); },
        get textAlign() { return st.textAlign; }, set textAlign(v) { st.textAlign = String(v); },
        get textBaseline() { return st.textBaseline; }, set textBaseline(v) { st.textBaseline = String(v); },
        get globalAlpha() { return st.globalAlpha; }, set globalAlpha(v) { st.globalAlpha = Math.max(0, Math.min(1, Number(v))); },
        save() { stack.push(st); st = Object.assign({}, st, { dash: st.dash.slice(), m: st.m.slice() }); },
        restore() { if (stack.length) st = stack.pop(); },
        translate(x, y) { st.m = mul(st.m, [1, 0, 0, 1, x, y]); },
        rotate(a) { const c = Math.cos(a); const s = Math.sin(a); st.m = mul(st.m, [c, s, -s, c, 0, 0]); },
        scale(x, y) { st.m = mul(st.m, [x, 0, 0, y, 0, 0]); },
        setTransform(a, b, c, dd, e, f) { st.m = [a, b, c, dd, e, f]; },
        resetTransform() { st.m = [1, 0, 0, 1, 0, 0]; },
        setLineDash(list) { st.dash = Array.isArray(list) ? list.map(Number).filter((v) => v >= 0) : []; if (st.dash.length % 2) st.dash = st.dash.concat(st.dash); },
        getLineDash() { return st.dash.slice(); },
        beginPath() { d = []; last = null; },
        moveTo(x, y) { const p = tp(x, y); d.push(`M${n(p[0])} ${n(p[1])}`); last = p; },
        lineTo(x, y) { const p = tp(x, y); d.push(`${last ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`); last = p; },
        closePath() { if (d.length) d.push('Z'); },
        rect(x, y, w, h) { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); },
        /** An arc as SVG arcs; a whole circle as two halves. */
        arc(x, y, r, a0, a1, ccw = false) {
          let sweep = ccw ? a0 - a1 : a1 - a0;
          if (sweep < 0) sweep += Math.PI * 2 * Math.ceil(-sweep / (Math.PI * 2));
          const whole = sweep >= Math.PI * 2 - 1e-9;
          const at = (a) => tp(x + r * Math.cos(a), y + r * Math.sin(a));
          const rr = n(r * k());
          const start = at(a0);
          d.push(`${last ? 'L' : 'M'}${n(start[0])} ${n(start[1])}`);
          const dir = ccw ? -1 : 1;
          const flag = ccw ? 0 : 1;
          if (whole) {
            const mid = at(a0 + dir * Math.PI);
            d.push(`A${rr} ${rr} 0 0 ${flag} ${n(mid[0])} ${n(mid[1])}`, `A${rr} ${rr} 0 0 ${flag} ${n(start[0])} ${n(start[1])}`);
            last = start;
          } else {
            const end = at(a0 + dir * sweep);
            d.push(`A${rr} ${rr} 0 ${sweep > Math.PI ? 1 : 0} ${flag} ${n(end[0])} ${n(end[1])}`);
            last = end;
          }
        },
        fill() { if (d.length) out.push(`<path d="${d.join('')}" fill="${paint(st.fillStyle)}"${alpha()}/>`); },
        stroke() { if (d.length) out.push(`<path d="${d.join('')}" fill="none"${strokeAttrs()}${alpha()}/>`); },
        fillRect(x, y, w, h) { const keep = d; ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); d = keep; },
        strokeRect(x, y, w, h) { const keep = d; ctx.beginPath(); ctx.rect(x, y, w, h); ctx.stroke(); d = keep; },
        clearRect() { /* the sheet is drawn on its paper; nothing to clear */ },
        fillText(s, x, y) { out.push(textEl(s, x, y, ` fill="${paint(st.fillStyle)}"`)); },
        strokeText(s, x, y) { out.push(textEl(s, x, y, ` fill="none"${strokeAttrs()}`)); },
        measureText(s) {
          measurer = measurer || (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
          if (!measurer) return { width: String(s).length * fontSize(st.font) * 0.55 * wide };
          measurer.font = lettered(st.font); const m = measurer.measureText(String(s));
          return wide === 1 ? m : { width: m.width * wide, actualBoundingBoxLeft: m.actualBoundingBoxLeft * wide, actualBoundingBoxRight: m.actualBoundingBoxRight * wide, actualBoundingBoxAscent: m.actualBoundingBoxAscent, actualBoundingBoxDescent: m.actualBoundingBoxDescent, fontBoundingBoxAscent: m.fontBoundingBoxAscent, fontBoundingBoxDescent: m.fontBoundingBoxDescent };
        },
        /**
         * A pattern of a vector tile `size` wide and high, drawn by `draw(ctx)` in the tile's own coordinates (createPattern's
         * vector form; viz/plan-symbols' pattern() uses it on this context). @param {number} size @param {(c: any) => void} draw
         */
        vectorPattern(size, draw) {
          const id = `${prefix}-pat-${++ids}`;
          const tile = create({ idPrefix: id });
          draw(tile);
          defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(size)}" height="${n(size)}">${tile.toSvg()}</pattern>`);
          return { svgRef: id };
        },
        createPattern() { return null; },
        /** An id of its own in this sheet for a clip path or the like. @param {string} name */
        uid(name) { return `${prefix}-${String(name).replace(/[^\w-]/g, '')}-${++ids}`; },
        /** Raw SVG from the caller, put in as it is (the caller escapes what it writes). @param {string} svg */
        raw(svg) { out.push(String(svg)); },
        /** Everything drawn: the patterns' defs, then the elements in order. */
        toSvg() { return (defs.length ? `<defs>${defs.join('')}</defs>` : '') + out.join(''); },
      };
      /** A text element at x, y through the transform, turned with it, in the current font. */
      function textEl(s, x, y, paintAttr) {
        const f = parseFont(lettered(st.font));
        const base = y + (shiftsOf(st.font)[st.textBaseline] || 0) * f.size;
        const turn = Math.atan2(st.m[1], st.m[0]);
        const el = (text, lx, ly, size, anchor) => {
          const p = tp(lx, ly);
          // Turned about its point, then set wider or narrower from it, so that x and y are where it stands whatever its lettering.
          const moves = [Math.abs(turn) > 1e-6 ? `rotate(${n((turn * 180) / Math.PI)} ${n(p[0])} ${n(p[1])})` : '', wide !== 1 ? `matrix(${n(wide)} 0 0 1 ${n(p[0] * (1 - wide))} 0)` : ''].filter(Boolean).join(' ');
          const rot = moves ? ` transform="${moves}"` : '';
          return `<text x="${n(p[0])}" y="${n(p[1])}" font-family="${esc(f.family)}" font-size="${n(size * k())}"${f.weight !== 'normal' ? ` font-weight="${esc(f.weight)}"` : ''}${f.style !== 'normal' ? ` font-style="${esc(f.style)}"` : ''} text-anchor="${anchor}"${paintAttr}${alpha()}${rot}>${esc(text)}</text>`;
        };
        const str = String(s);
        if (!SUBSCRIPT.test(str)) return el(str, x, base, f.size, ANCHOR[st.textAlign] || 'start');
        // An index below the line (e₁) as smaller digits set lower, run by run, since the plan map's typeface has no subscript
        // digits: the PDF would lose them, where the screen borrows them from another face.
        const runs = str.split(/([₀-₉]+)/).filter(Boolean).map((r) => (SUBSCRIPT.test(r) ? { text: Array.from(r, (c) => String(c.charCodeAt(0) - 0x2080)).join(''), sub: true } : { text: r, sub: false }));
        const width = (r) => wide * widthOf(r.text, fontWith(f, r.sub ? f.size * SUB_SIZE : f.size));
        const total = runs.reduce((a, r) => a + width(r), 0);
        const anchor = ANCHOR[st.textAlign] || 'start';
        let at = x - (anchor === 'middle' ? total / 2 : anchor === 'end' ? total : 0);
        // A run's spaces are kept out of its element (an SVG reader drops them at its ends) and stand as its offset.
        return runs.map((r) => {
          const lead = /^\s*/.exec(r.text)[0]; const body = r.text.trim();
          const out = body ? el(body, at + width({ text: lead, sub: r.sub }), base + (r.sub ? f.size * SUB_DROP : 0), r.sub ? f.size * SUB_SIZE : f.size, 'start') : '';
          at += width(r);
          return out;
        }).join('');
      }
      return ctx;
    }
    /** Subscript digits, and how an index is set: its size and its drop below the baseline, in parts of the font size. */
    const SUBSCRIPT = /[₀-₉]/;
    const SUB_SIZE = 0.7; const SUB_DROP = 0.2;
    /** A font shorthand with another size. */
    const fontWith = (f, size) => `${f.style !== 'normal' ? f.style + ' ' : ''}${f.weight !== 'normal' ? f.weight + ' ' : ''}${size}px ${f.family}`;
    /** A text's width in a font (an estimate without a canvas). */
    function widthOf(text, font) {
      measurer = measurer || (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
      if (!measurer) return text.length * fontSize(font) * 0.55;
      measurer.font = font; return measurer.measureText(text).width;
    }
    /** The size in px of a CSS font shorthand. @param {string} font */
    function fontSize(font) { const m = /([\d.]+)px/.exec(String(font)); return m ? Number(m[1]) : 10; }
    /**
     * A CSS font shorthand's parts: style, weight, size in px and family.
     * @param {string} font @returns {{style: string, weight: string, size: number, family: string}}
     */
    function parseFont(font) {
      const m = /^\s*((?:(?:italic|oblique|normal|bold|bolder|lighter|[1-9]00)\s+)*)([\d.]+)px(?:\/[\d.]+\w*)?\s+(.+)$/.exec(String(font));
      if (!m) return { style: 'normal', weight: 'normal', size: 10, family: 'sans-serif' };
      const words = m[1].trim().split(/\s+/).filter(Boolean);
      const style = words.find((w) => w === 'italic' || w === 'oblique') || 'normal';
      const weight = words.find((w) => /^(bold|bolder|lighter|[1-9]00)$/.test(w)) || 'normal';
      return { style, weight, size: Number(m[2]), family: m[3].trim() };
    }
    return { create, parseFont };
  });
})();
