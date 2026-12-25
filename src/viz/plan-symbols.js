// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The symbols of a detailed plan's map after BFS 2020:6 (Boverket's allmänna råd om redovisning av reglering i detaljplan), each
 * defined once and drawn by one function on a canvas: the map's style renderer (viz/ol-plan) and the list of provisions beside it
 * (ui/bearbeta/plan-provisions, a small canvas per swatch) call the same function, so that the map and the list can never differ.
 *
 * - The boundary lines (3.1–3.4), highest first: planområdesgräns (long dashes in pairs and a dot), användningsgräns (dash and
 *   square dot), egenskapsgräns (dash and two dots), sekundär egenskapsgräns (dash and plus) and the two property boundaries
 *   together (the dash crossed in its middle, and two dots); data/plan-geometry decides which one lies where.
 * - The patterns of property areas: prickmark (dots), korsmark (small crosses) and ringmark (small rings).
 * - The symbols on lines and points: utfart får inte finnas (open circles on the boundary), stängsel ska finnas (filled circles),
 *   höjd över nollplanet (a cross with the height), and the height in a romb.
 * - The designation block of B-85: the use large, the properties in rows under it, the height in a romb, with a halo.
 *
 * Sizes are CSS pixels at the map's scale on screen, multiplied by the pixel ratio `p`. The ink and the halo are the plan map's
 * own (black on white, as on paper), data of the definition like the use colours of data/plan-catalog; the type is the app's. In
 * the dark theme the screen turns them over (B-118): white ink on black paper, the use colours dark in their own hue
 * (viz/theme.mapColour); INK, HALO and PAPER stay the paper's, for the QGIS styles (viz/plan-qml) and the exports.
 * The proportions follow the figures of BFS 2020:6 and the CC0 QGIS style *Detaljplaner (Bfs 2020:6)* (hub.qgis.org/styles/238).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-symbols', ['viz/theme', 'viz/plan-font', 'viz/pattern-tiles'], (theme, planFont, patternTiles) => {
    /** The plan map's ink and the halo behind its text. */
    const INK = '#000000';
    const HALO = 'rgba(255,255,255,0.9)';
    const PAPER = '#ffffff';
    /** The ink, the halo and the paper as the screen shows them now: turned over in the dark theme (B-118). */
    let printing = 0;
    /** Dark on the screen in the dark theme; never on paper (the plan sheet draws in onPaper). */
    const dark = () => !printing && theme.isDark();
    const ink = () => (dark() ? '#ffffff' : INK);
    const haloColour = () => (dark() ? 'rgba(0,0,0,0.85)' : HALO);
    const paper = () => (dark() ? '#000000' : PAPER);
    /**
     * Run a synchronous drawing as on paper: black ink on white whatever the theme (the plan sheet, B-123.1).
     * @template T @param {() => T} fn @returns {T}
     */
    function onPaper(fn) { printing++; try { return fn(); } finally { printing--; } }

    // ---- walking a polyline ---------------------------------------------------------------------------------------------
    /**
     * Call fn(x, y, ux, uy) at the distances offset + k·period along a polyline (device pixels), with the unit tangent there.
     * @param {number[][]} coords @param {number} offset @param {number} period @param {(x: number, y: number, ux: number, uy: number) => void} fn
     */
    function along(coords, offset, period, fn) {
      let next = offset; let walked = 0;
      if (!(period > 0)) return;
      for (let i = 0; i < coords.length - 1; i++) {
        const a = coords[i]; const b = coords[i + 1];
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len = Math.hypot(dx, dy);
        if (!len) continue;
        while (next <= walked + len) { const t = (next - walked) / len; fn(a[0] + t * dx, a[1] + t * dy, dx / len, dy / len); next += period; }
        walked += len;
      }
    }
    function path(ctx, coords) { ctx.beginPath(); ctx.moveTo(coords[0][0], coords[0][1]); for (let i = 1; i < coords.length; i++) ctx.lineTo(coords[i][0], coords[i][1]); }
    /** Stroke a polyline with a dash pattern (CSS px, scaled by the pixel ratio p). */
    function dashed(ctx, coords, p, width, dash) {
      path(ctx, coords);
      ctx.lineWidth = width * p; ctx.setLineDash(dash.map((d) => d * p)); ctx.lineDashOffset = 0;
      ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.strokeStyle = ink(); ctx.stroke(); ctx.setLineDash([]);
    }
    /** A short stroke across the line, `len` long, at x, y. */
    function across(ctx, x, y, ux, uy, len, width) {
      ctx.beginPath(); ctx.moveTo(x - (uy * len) / 2, y + (ux * len) / 2); ctx.lineTo(x + (uy * len) / 2, y - (ux * len) / 2);
      ctx.lineWidth = width; ctx.strokeStyle = ink(); ctx.lineCap = 'butt'; ctx.stroke();
    }
    /** A short stroke along the line, `len` long, centred at x, y. */
    function alongStroke(ctx, x, y, ux, uy, len, width) {
      ctx.beginPath(); ctx.moveTo(x - (ux * len) / 2, y - (uy * len) / 2); ctx.lineTo(x + (ux * len) / 2, y + (uy * len) / 2);
      ctx.lineWidth = width; ctx.strokeStyle = ink(); ctx.lineCap = 'butt'; ctx.stroke();
    }

    // ---- the measures, the one definition the drawing functions and the QGIS styles (viz/plan-qml) read ------------------
    /**
     * Every measure of the symbols in CSS px at the map's scale on screen: the boundary lines (width, dash, and the dots, plus
     * signs or ticks along them: offset and interval along the line, radius or length), the patterns' tiles, the circles of
     * utfart and stängsel and the cross of nollplan.
     */
    const SPEC = {
      line: {
        plan: { width: 3, dash: [16, 4, 16, 13], dot: { offset: 16 + 4 + 16 + 6.5, interval: 49, r: 2.4 } },
        use: { width: 2, dash: [14, 3.5, 2, 3.5] },
        prop: { width: 1.2, dash: [13, 3, 1.3, 2, 1.3, 3] },
        sec: { width: 1.2, dash: [13, 11], plus: { offset: 18.5, interval: 24, len: 6 } },
        both: { width: 1.2, dash: [13, 3, 1.3, 2, 1.3, 3], tick: { offset: 6.5, interval: 23.6, len: 6 } },
      },
      pattern: {
        prick: { size: 7, r: 0.9 },
        kors: { size: 10, arm: 2.5, width: 0.9 },
        ring: { size: 10, r: 1.6, width: 0.8 },
      },
      circles: { offset: 20, interval: 50, r: 4, width: 1, line: 1 },
      nollplan: { half: 3.5, width: 1 },
      romb: { h: 16, pad: 14 },
    };
    const L = SPEC.line;

    // ---- the boundary line types ----------------------------------------------------------------------------------------
    /**
     * The line types of BFS 2020:6 3.1–3.4, highest first: {id, rank, labelKey, draw(ctx, coords, p)}, coords in device pixels.
     * @type {Array<{id: string, rank: number, labelKey: string, draw: (ctx: CanvasRenderingContext2D, coords: number[][], p: number) => void}>}
     */
    const LINE_TYPES = [
      { id: 'plan', rank: 0, labelKey: 'plan.line.plan', draw(ctx, coords, p) {
        const d = L.plan; ctx.save(); dashed(ctx, coords, p, d.width, d.dash);
        ctx.fillStyle = ink();
        along(coords, d.dot.offset * p, d.dot.interval * p, (x, y) => { ctx.beginPath(); ctx.arc(x, y, d.dot.r * p, 0, Math.PI * 2); ctx.fill(); });
        ctx.restore();
      } },
      { id: 'use', rank: 1, labelKey: 'plan.line.use', draw(ctx, coords, p) { ctx.save(); dashed(ctx, coords, p, L.use.width, L.use.dash); ctx.restore(); } },
      { id: 'prop', rank: 2, labelKey: 'plan.line.prop', draw(ctx, coords, p) { ctx.save(); dashed(ctx, coords, p, L.prop.width, L.prop.dash); ctx.restore(); } },
      { id: 'sec', rank: 2, labelKey: 'plan.line.sec', draw(ctx, coords, p) {
        const d = L.sec; ctx.save(); dashed(ctx, coords, p, d.width, d.dash);
        along(coords, d.plus.offset * p, d.plus.interval * p, (x, y, ux, uy) => { alongStroke(ctx, x, y, ux, uy, d.plus.len * p, d.width * p); across(ctx, x, y, ux, uy, d.plus.len * p, d.width * p); });
        ctx.restore();
      } },
      { id: 'both', rank: 2, labelKey: 'plan.line.both', draw(ctx, coords, p) {
        const d = L.both; ctx.save(); dashed(ctx, coords, p, d.width, d.dash);
        along(coords, d.tick.offset * p, d.tick.interval * p, (x, y, ux, uy) => across(ctx, x, y, ux, uy, d.tick.len * p, d.width * p));
        ctx.restore();
      } },
    ];
    const LINE = Object.fromEntries(LINE_TYPES.map((d) => [d.id, d]));

    // ---- the patterns of property areas ---------------------------------------------------------------------------------
    /** The pattern tiles {size, draw(c, p)} in CSS px: prickmark, korsmark, ringmark. */
    const PATTERNS = {
      prick: { labelKey: 'plan.pattern.prick', size: SPEC.pattern.prick.size, draw(c, p) { const d = SPEC.pattern.prick; const m = d.size / 2; c.fillStyle = ink(); c.beginPath(); c.arc(m * p, m * p, d.r * p, 0, Math.PI * 2); c.fill(); } },
      kors: { labelKey: 'plan.pattern.kors', size: SPEC.pattern.kors.size, draw(c, p) { const d = SPEC.pattern.kors; const m = d.size / 2; c.strokeStyle = ink(); c.lineWidth = d.width * p; c.beginPath(); c.moveTo(m * p, (m - d.arm) * p); c.lineTo(m * p, (m + d.arm) * p); c.moveTo((m - d.arm) * p, m * p); c.lineTo((m + d.arm) * p, m * p); c.stroke(); } },
      ring: { labelKey: 'plan.pattern.ring', size: SPEC.pattern.ring.size, draw(c, p) { const d = SPEC.pattern.ring; const m = d.size / 2; c.strokeStyle = ink(); c.lineWidth = d.width * p; c.beginPath(); c.arc(m * p, m * p, d.r * p, 0, Math.PI * 2); c.stroke(); } },
    };
    const { tileFill } = patternTiles;
    /**
     * A pattern as a fill for a context, at the pixel ratio (one tile per kind and ratio, shared by the map and the list); a thin plain
     * ink where the browser has no canvas to give (viz/pattern-tiles).
     * @param {CanvasRenderingContext2D} ctx @param {string} kind @param {number} [p] @returns {CanvasPattern|string|null}
     */
    function pattern(ctx, kind, p = 1) {
      const def = PATTERNS[kind];
      if (!def) return null;
      if (ctx && ctx.isSvg) return ctx.vectorPattern(def.size * p, (c) => def.draw(c, p));
      if (typeof document === 'undefined') return null;
      return tileFill(ctx, 'plan:' + kind + ':' + p + ':' + dark(), Math.max(1, Math.round(def.size * p)), (c) => def.draw(c, p), dark() ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)');
    }

    // ---- symbols on lines and points ------------------------------------------------------------------------------------
    /** Circles on the line, `filled` or open, every 50 px from 20 px in (utfart får inte finnas, stängsel ska finnas). */
    function circles(ctx, coords, p, filled) {
      ctx.save();
      const d = SPEC.circles;
      path(ctx, coords); ctx.lineWidth = d.line * p; ctx.strokeStyle = ink(); ctx.setLineDash([]); ctx.stroke();
      along(coords, d.offset * p, d.interval * p, (x, y) => {
        ctx.beginPath(); ctx.arc(x, y, d.r * p, 0, Math.PI * 2);
        ctx.fillStyle = filled ? ink() : paper(); ctx.fill(); ctx.lineWidth = d.width * p; ctx.strokeStyle = ink(); ctx.stroke();
      });
      ctx.restore();
    }
    /** The symbol lines and points: {id, labelKey, draw(ctx, coords, p, text?)}. */
    const SYMBOLS = {
      utfart: { labelKey: 'plan.symbol.utfart', draw(ctx, coords, p) { circles(ctx, coords, p, false); } },
      stangsel: { labelKey: 'plan.symbol.stangsel', draw(ctx, coords, p) { circles(ctx, coords, p, true); } },
      nollplan: { labelKey: 'plan.symbol.nollplan', draw(ctx, coords, p, text) {
        const [x, y] = coords[0];
        const k = SPEC.nollplan.half;
        ctx.save(); ctx.strokeStyle = ink(); ctx.lineWidth = SPEC.nollplan.width * p;
        ctx.beginPath(); ctx.moveTo(x - k * p, y - k * p); ctx.lineTo(x + k * p, y + k * p); ctx.moveTo(x - k * p, y + k * p); ctx.lineTo(x + k * p, y - k * p); ctx.stroke();
        if (text) { ctx.font = `${11 * textScale * p}px ${font()}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; halo(ctx, text, x + 6 * p, y, p); }
        ctx.restore();
      } },
    };
    /** A plain line of a provision without a symbol of its own, as an egenskapsgräns. */
    const PLAIN_LINE = LINE.prop;

    // ---- the designation block (B-85) ------------------------------------------------------------------------------------
    /** The plan map's typeface (B-123.1): the same on the screen, in the SVG and in the PDF. */
    const font = () => planFont.family();
    /** Load the typeface once and measure the blocks again in it. @returns {Promise<boolean>} */
    const ready = () => planFont.load().then((ok) => { layouts.clear(); return ok; });
    const SIZE_BIG = 15; const SIZE_ROW = 12; const LINE_BIG = 17; const LINE_ROW = 14;
    /** The steps of the designations' size the user chooses with A− and A+ (the view bar), 1 the drawn size. */
    const TEXT_STEPS = [0.8, 1, 1.25, 1.5, 1.75, 2, 2.5];
    let textScale = 1;
    /** The designations' size, one of TEXT_STEPS (another value goes to the nearest). @param {number} k @returns {number} */
    function setTextScale(k) {
      const v = Number(k);
      textScale = Number.isFinite(v) ? TEXT_STEPS.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), 1) : 1;
      return textScale;
    }
    /** One step larger (+1) or smaller (−1), within the steps. @param {number} dir @returns {number} */
    function stepTextScale(dir) {
      const i = TEXT_STEPS.indexOf(textScale);
      return setTextScale(TEXT_STEPS[Math.max(0, Math.min(TEXT_STEPS.length - 1, (i < 0 ? 1 : i) + (dir > 0 ? 1 : -1)))]);
    }
    const getTextScale = () => textScale;
    let measurer = null;
    const layouts = new Map();
    /** Text with a halo, centred where the context's alignment says. */
    function halo(ctx, text, x, y, p) {
      ctx.lineJoin = 'round'; ctx.lineWidth = 3 * p; ctx.strokeStyle = haloColour(); ctx.strokeText(text, x, y);
      ctx.fillStyle = ink(); ctx.fillText(text, x, y);
    }
    /**
     * A block's size and items in CSS px from its top left, measured once per text.
     * @param {{big?: string, rows?: string[], height?: string}} block @returns {{w: number, h: number, items: any[]}}
     */
    function layout(block) {
      const k = textScale + JSON.stringify(block);
      if (layouts.has(k)) return layouts.get(k);
      const family = font();
      const S = textScale; const sizeBig = SIZE_BIG * S; const sizeRow = SIZE_ROW * S; const lineBig = LINE_BIG * S; const lineRow = LINE_ROW * S;
      const bigFont = `bold ${sizeBig}px ${family}`; const rowFont = `${sizeRow}px ${family}`;
      measurer = measurer || (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
      const width = (f, text) => { if (!measurer) return text.length * (f === bigFont ? 9 : 7); measurer.font = f; return measurer.measureText(text).width; };
      const items = []; let y = 0; let w = 0;
      // Each item keeps its band (y0–y1) and a row its designations' spans from the centre (x0–x1), so that a click on the map can
      // tell which designation of a block it met (hitBlock).
      if (block.big) { const tw = width(bigFont, block.big); items.push({ kind: 'text', part: 'big', size: sizeBig, bold: true, text: block.big, y: y + lineBig / 2, y0: y, y1: y + lineBig, w: tw }); w = Math.max(w, tw); y += lineBig; }
      for (const row of block.rows || []) {
        const tw = width(rowFont, row); const space = width(rowFont, ' ');
        const tokens = []; let x = -tw / 2;
        for (const tok of String(row).split(' ')) { const ww = width(rowFont, tok); if (tok) tokens.push({ text: tok, x0: x, x1: x + ww }); x += ww + space; }
        items.push({ kind: 'text', part: 'row', size: sizeRow, text: row, y: y + lineRow / 2, y0: y, y1: y + lineRow, w: tw, tokens }); w = Math.max(w, tw); y += lineRow;
      }
      if (block.height) {
        const tw = width(rowFont, block.height); const rw = tw + SPEC.romb.pad; const rh = SPEC.romb.h;
        items.push({ kind: 'romb', part: 'height', size: SIZE_ROW, text: block.height, y: y + rh / 2 + 1, y0: y, y1: y + rh + 2, w: rw, h: rh });
        w = Math.max(w, rw); y += rh + 2;
      }
      const out = { w: Math.ceil(w) + 4, h: Math.ceil(y) + 2, items };
      layouts.set(k, out);
      return out;
    }
    /** A height in its romb, centred at x, y (device px). */
    function romb(ctx, x, y, w, h, p, text) {
      const hw = (w / 2) * p; const hh = (h / 2) * p;
      ctx.beginPath(); ctx.moveTo(x - hw, y); ctx.lineTo(x, y - hh); ctx.lineTo(x + hw, y); ctx.lineTo(x, y + hh); ctx.closePath();
      ctx.fillStyle = paper(); ctx.fill(); ctx.lineWidth = 1 * p; ctx.strokeStyle = ink(); ctx.setLineDash([]); ctx.stroke();
      ctx.fillStyle = ink(); ctx.fillText(text, x, y);
    }
    /** The room between a framed block's text and its box, in CSS px. */
    const FRAME_PAD = 2;
    /**
     * Draw a block centred at x, y (device px) with pixel ratio p. `angle` turns it on the canvas: OpenLayers draws a vector layer
     * unrotated and turns its canvas with CSS by the view's rotation, so a style renderer passes -rotation to keep it upright (LD-104).
     * `framed` draws it in a box, for a block on a leader line.
     * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} p @param {any} block @param {number} [angle]
     * @param {boolean} [framed]
     */
    function drawBlock(ctx, x, y, p, block, angle = 0, framed = false) {
      const l = layout(block);
      const family = font();
      ctx.save();
      if (angle) { ctx.translate(x, y); ctx.rotate(angle); x = 0; y = 0; }
      const top = y - (l.h / 2) * p;
      // A block moved out of its area with a leader line stands in a box (a "ruta"), as on a paper plan map, so that it is read as
      // pointing at that area and not as lying in the one it stands on.
      if (framed) {
        const fw = (l.w + 2 * FRAME_PAD) * p; const fh = (l.h + 2 * FRAME_PAD) * p;
        ctx.setLineDash([]); ctx.fillStyle = haloColour(); ctx.fillRect(x - fw / 2, y - fh / 2, fw, fh);
        ctx.lineWidth = 0.8 * p; ctx.strokeStyle = ink(); ctx.strokeRect(x - fw / 2, y - fh / 2, fw, fh);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const it of l.items) {
        const cy = top + it.y * p;
        ctx.font = `${it.bold ? 'bold ' : ''}${it.size * p}px ${family}`;
        if (it.kind === 'romb') romb(ctx, x, cy, it.w, it.h, p, it.text);
        else halo(ctx, it.text, x, cy, p);
      }
      ctx.restore();
    }
    /**
     * What of a block lies at x, y (CSS px from the block's centre): its use designation (`big`), one property designation of a row
     * (`token`) or its height (`height`); null outside the block (with its box when `framed`). A point between two designations
     * of a row meets the nearer one.
     * @param {any} block @param {number} x @param {number} y @param {boolean} [framed]
     * @returns {{part: 'big'|'token'|'height', text: string}|null}
     */
    function hitBlock(block, x, y, framed = false) {
      const l = layout(block);
      const pad = framed ? FRAME_PAD : 0;
      if (Math.abs(x) > l.w / 2 + pad || Math.abs(y) > l.h / 2 + pad) return null;
      const top = -l.h / 2;
      let it = l.items.find((i) => y >= top + i.y0 && y < top + i.y1);
      if (!it) it = y < top ? l.items[0] : l.items[l.items.length - 1];
      if (!it) return null;
      if (it.part === 'big') return { part: 'big', text: it.text };
      if (it.part === 'height') return { part: 'height', text: it.text };
      let best = null; let gap = Infinity;
      for (const tk of it.tokens || []) { const d = x < tk.x0 ? tk.x0 - x : x > tk.x1 ? x - tk.x1 : 0; if (d < gap) { gap = d; best = tk; } }
      return best ? { part: 'token', text: best.text } : null;
    }
    /** A leader line from an area to its block moved out (B-85.1): a thin line with a dot in the area. */
    function drawLeader(ctx, coords, p) {
      ctx.save(); path(ctx, coords); ctx.lineWidth = 0.8 * p; ctx.strokeStyle = ink(); ctx.setLineDash([]); ctx.stroke();
      ctx.fillStyle = ink(); ctx.beginPath(); ctx.arc(coords[0][0], coords[0][1], 1.8 * p, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }

    // ---- swatches for the list of provisions -----------------------------------------------------------------------------
    /**
     * A swatch canvas (CSS size w × h) drawn by `paint(ctx, p, w, h)` at the screen's pixel ratio.
     * @param {number} w @param {number} h @param {(ctx: CanvasRenderingContext2D, p: number, w: number, h: number) => void} paint
     * @returns {HTMLCanvasElement}
     */
    function swatch(w, h, paint) {
      const p = Math.min(3, globalThis.devicePixelRatio || 1);
      const c = document.createElement('canvas');
      c.width = Math.round(w * p); c.height = Math.round(h * p);
      c.style.width = w + 'px'; c.style.height = h + 'px';
      c.className = 'dm-plan-swatch';
      c.setAttribute('aria-hidden', 'true');
      const ctx = c.getContext('2d');
      if (ctx) paint(ctx, p, w, h);
      return c;
    }
    const W = 56; const H = 22;
    /**
     * The designations in a legend are drawn at the legend's own text size, whatever A− and A+ have made them on the map, and
     * the swatch grows with its text, so that GATA or TORG always fits in its box.
     */
    const LEGEND_SCALE = 0.85;
    /** Run `fn` with the legend's text size. @template T @param {() => T} fn @returns {T} */
    function atLegendSize(fn) {
      const kept = textScale; textScale = LEGEND_SCALE;
      try { return fn(); } finally { textScale = kept; }
    }
    /**
     * A swatch of the list of provisions (data/plan-legend's swatch): its size in CSS px, the attribute that names it, and
     * `paint(ctx, p, w, h)`, which draws it with the map's own functions on a canvas or on viz/svg-context (the plan sheet).
     * Its text is measured at the legend's size, so call paint inside paintSwatch.
     * @param {{kind: string, id?: string, color?: string, code?: string, pattern?: string, symbol?: string, height?: string, block?: any, fill?: (ctx: any, ring: number[][]) => void}} s `fill` draws a use's look in its ring instead of `color`
     * @returns {{w: number, h: number, attr: string[], paint: (ctx: any, p: number, w: number, h: number) => void}}
     */
    function swatchOf(s) {
      if (s.kind === 'line') return { w: W, h: 14, attr: ['data-plan-line', String(s.id)], paint: (ctx, p, w, h) => LINE[s.id].draw(ctx, [[2 * p, (h / 2) * p], [(w - 2) * p, (h / 2) * p]], p) };
      if (s.kind === 'use') {
        const l = atLegendSize(() => (s.code ? layout({ big: s.code }) : { w: 0, h: 0 }));
        return { w: Math.max(W, Math.ceil(l.w) + 12), h: Math.max(H, Math.ceil(l.h) + 6), attr: ['data-plan-use', String(s.code || '')], paint: (ctx, p, w, h) => {
          if (s.fill) s.fill(ctx, [[0, 0], [w * p, 0], [w * p, h * p], [0, h * p]]); else { ctx.fillStyle = dark() ? theme.mapColour(s.color) : s.color; ctx.fillRect(0, 0, w * p, h * p); }
          ctx.strokeStyle = ink(); ctx.lineWidth = 1 * p; ctx.setLineDash([]); ctx.strokeRect(0.5 * p, 0.5 * p, (w - 1) * p, (h - 1) * p);
          if (s.code) drawBlock(ctx, (w / 2) * p, (h / 2) * p, p, { big: s.code });
        } };
      }
      if (s.kind === 'pattern') return { w: W, h: H, attr: ['data-plan-pattern', String(s.pattern)], paint: (ctx, p, w, h) => {
        const pat = pattern(ctx, s.pattern, p);
        if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w * p, h * p); }
        LINE.prop.draw(ctx, [[0, 1 * p], [w * p, 1 * p]], p);
        LINE.prop.draw(ctx, [[0, (h - 1) * p], [w * p, (h - 1) * p]], p);
      } };
      if (s.kind === 'symbol') return { w: W, h: H, attr: ['data-plan-symbol', String(s.symbol)], paint: (ctx, p, w, h) => {
        const sym = SYMBOLS[s.symbol];
        if (s.symbol === 'nollplan') sym.draw(ctx, [[8 * p, (h / 2) * p]], p, s.height || '+0,0'); else sym.draw(ctx, [[2 * p, (h / 2) * p], [(w - 2) * p, (h / 2) * p]], p);
      } };
      const l = atLegendSize(() => layout(s.block));
      return { w: Math.max(W, Math.ceil(l.w) + 6), h: Math.max(H, Math.ceil(l.h) + 4), attr: ['data-plan-block', ''], paint: (ctx, p, w, h) => drawBlock(ctx, (w / 2) * p, (h / 2) * p, p, s.block) };
    }
    /** Paint a swatch at the legend's text size (on a canvas or on viz/svg-context). */
    function paintSwatch(sw, ctx, p, w = sw.w, h = sw.h) { atLegendSize(() => sw.paint(ctx, p, w, h)); }
    /** A swatch as a canvas for the list. @param {any} s */
    function swatchCanvas(s) {
      const sw = swatchOf(s);
      const c = swatch(sw.w, sw.h, (ctx, p, w, h) => paintSwatch(sw, ctx, p, w, h));
      c.setAttribute(sw.attr[0], sw.attr[1]);
      return c;
    }
    /** A line type's swatch: the same draw function as on the map, along a straight line. @param {string} id */
    const lineSwatch = (id) => swatchCanvas({ kind: 'line', id });
    /** A use's swatch: its colour with its designation, as on the map. @param {string} color @param {string} code */
    const useSwatch = (color, code) => swatchCanvas({ kind: 'use', color, code });
    /** A pattern's swatch: the pattern with an egenskapsgräns around it. @param {string} kind */
    const patternSwatch = (kind) => swatchCanvas({ kind: 'pattern', pattern: kind });
    /** A property's designation as on the map (e₁, a height in its romb). @param {any} block */
    const blockSwatch = (block) => swatchCanvas({ kind: 'block', block });
    /** A symbol line's or point's swatch. @param {string} id @param {string} [text] */
    const symbolSwatch = (id, text) => swatchCanvas({ kind: 'symbol', symbol: id, height: text });

    /**
     * The drawing functions as the source of one expression, for a page of its own that carries them (docgen/plan-web-detail-page): the very
     * functions above, on paper's colours, so that a plan's website never draws a symbol another way than the plan view does.
     * @returns {string}
     */
    function standalone() {
      const own = (name, fn) => `const ${name} = ${fn.toString()};`;
      const table = (list) => `{ ${list.map(([id, d]) => `${id}: { ${d.size ? `size: ${Number(d.size)}, ` : ''}draw: ({ ${d.draw.toString()} }).draw }`).join(',\n')} }`;
      return `(() => {
const ink = () => ${JSON.stringify(INK)}; const haloColour = () => ${JSON.stringify(HALO)}; const paper = () => ${JSON.stringify(PAPER)}; const dark = () => false; const font = () => 'Arial, Helvetica, "Liberation Sans", sans-serif';
const SPEC = ${JSON.stringify(SPEC)}; const L = SPEC.line; const FRAME_PAD = ${FRAME_PAD}; const SIZE_BIG = ${SIZE_BIG}; const SIZE_ROW = ${SIZE_ROW}; const LINE_BIG = ${LINE_BIG}; const LINE_ROW = ${LINE_ROW};
const textScale = 1; let measurer = null; const layouts = new Map(); const tiles = new Map();
${[['along', along], ['path', path], ['dashed', dashed], ['across', across], ['alongStroke', alongStroke], ['circles', circles], ['halo', halo], ['layout', layout], ['romb', romb], ['drawBlock', drawBlock], ['drawLeader', drawLeader]].map(([n, fn]) => own(n, fn)).join('\n')}
const LINE = ${table(LINE_TYPES.map((d) => [d.id, d]))};
const PATTERNS = ${table(Object.entries(PATTERNS))};
const SYMBOLS = ${table(Object.entries(SYMBOLS))};
${own('tileFill', tileFill)}
${own('pattern', pattern)}
return { FRAME_PAD, LINE, PATTERNS, SYMBOLS, pattern, layout, drawBlock, drawLeader };
})()`;
    }

    return { standalone, FRAME_PAD, hitBlock, ready, onPaper, INK, HALO, PAPER, ink, haloColour, paper, SPEC, SIZE_BIG, SIZE_ROW, along, LINE_TYPES, LINE, PATTERNS, pattern, SYMBOLS, PLAIN_LINE, TEXT_STEPS, setTextScale, stepTextScale, getTextScale, layout, drawBlock, drawLeader, swatch, swatchOf, paintSwatch, swatchCanvas, lineSwatch, useSwatch, patternSwatch, blockSwatch, symbolSwatch };
  });
})();
