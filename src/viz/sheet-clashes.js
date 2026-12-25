// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Texts and marks that are in each other's way on a drawing's sheet (P-2832): two texts over each other, a text that a line goes
 * through, a text on a dark ground or under a surface, two framed marks over each other, and a text cut off by the drawing's edge.
 *
 * What is tried is the finished page (viz/plan-sheet's SVG, as the PDF and the preview have it), so whatever drew a text, it is found.
 * A text is measured by its ink, turned as it is; a line is one that shows: what a later opaque surface covers, or the pale edge round
 * a text, does not count. Everything is in millimetres on the paper. Nothing is moved: the person does that on the sheet.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-clashes', ['analysis/model-health', 'platform/turns', 'ui/i18n'], (health, turns, i18n) => {
    const t = i18n.t;
    const CHECKS = [{ id: 'T01', severity: 'major' }, { id: 'T02', severity: 'minor' }, { id: 'T03', severity: 'major' }, { id: 'T04', severity: 'minor' }, { id: 'T05', severity: 'major' }];
    /** How deep two things must lie in each other to be told of (mm), the shortest piece of a line through a text, and the largest frame of a mark. */
    const LIMITS = { depth: 0.2 }; const THROUGH = 0.5; const MARK = 25;
    /** Two paints are told apart when their lightness differs this much. */
    const APART = 0.35;
    const CELL = 10; const MOST = 5000; const EXAMPLES = 20;

    // ---------------------------------------------------------------------------- what is on the page
    const mul = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const on = (/** @type {number[]} */ m, /** @type {number[]} */ p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
    /** A transform attribute as a matrix. @param {string|null} s */
    function matrixOf(s) {
      let m = [1, 0, 0, 1, 0, 0];
      for (const x of String(s || '').matchAll(/(matrix|translate|scale|rotate)\(([^)]*)\)/g)) {
        const v = x[2].split(/[\s,]+/).filter(Boolean).map(Number);
        if (x[1] === 'matrix') m = mul(m, v); else if (x[1] === 'translate') m = mul(m, [1, 0, 0, 1, v[0], v[1] || 0]); else if (x[1] === 'scale') m = mul(m, [v[0], 0, 0, v.length > 1 ? v[1] : v[0], 0, 0]);
        else { const a = (v[0] * Math.PI) / 180; const [c, s2, x0, y0] = [Math.cos(a), Math.sin(a), v[1] || 0, v[2] || 0]; m = mul(m, [c, s2, -s2, c, x0 - c * x0 + s2 * y0, y0 - s2 * x0 - c * y0]); }
      }
      return m;
    }
    /** The lines of a path as svg-context writes them (M, L, A, Z, absolute), each arc as chords. @param {string} d @returns {number[][][]} */
    function linesOf(d) {
      const out = /** @type {number[][][]} */ ([]); let now = /** @type {number[][]} */ ([]); const end = () => { if (now.length > 1) out.push(now); now = []; };
      for (const x of d.matchAll(/([MLAZ])([^MLAZ]*)/g)) {
        const v = x[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
        if (x[1] === 'M') { end(); now = [[v[0], v[1]]]; } else if (x[1] === 'L') now.push([v[0], v[1]]); else if (x[1] === 'Z') { if (now.length > 1) { const first = now[0]; now.push(first); end(); now = [first]; } } else {
          const p = now[now.length - 1]; const q = [v[5], v[6]]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-9) continue; const r = Math.max(v[0], l / 2);
          const h = Math.sqrt(Math.max(0, r * r - (l * l) / 4)) * (v[3] === v[4] ? -1 : 1); const c = [(p[0] + q[0]) / 2 - (h * (q[1] - p[1])) / l, (p[1] + q[1]) / 2 + (h * (q[0] - p[0])) / l];
          const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]); let a = Math.atan2(q[1] - c[1], q[0] - c[0]) - a0; if (v[4] && a <= 0) a += Math.PI * 2; if (!v[4] && a >= 0) a -= Math.PI * 2;
          const n = Math.max(2, Math.ceil(Math.abs(a) / 0.35)); for (let i = 1; i <= n; i++) now.push(i === n ? q : [c[0] + r * Math.cos(a0 + (a * i) / n), c[1] + r * Math.sin(a0 + (a * i) / n)]);
        }
      }
      end(); return out;
    }
    /** How light a paint is, 0–1; null when it is none that is known. @param {string|null} v */
    function lightOf(v) {
      const s = String(v || '').trim(); let m = /^#([0-9a-f]{3})$/i.exec(s); let c = m ? Array.from(m[1], (x) => parseInt(x + x, 16)) : null;
      if (!c && (m = /^#([0-9a-f]{6})/i.exec(s))) c = [0, 2, 4].map((i) => parseInt(/** @type {any} */ (m)[1].slice(i, i + 2), 16)); if (!c && (m = /^rgb\(([^)]*)\)$/i.exec(s))) c = m[1].split(',').map(Number);
      if (!c) return s === 'black' ? 0 : s === 'white' ? 1 : null; return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
    }
    let pen = /** @type {any} */ (null);
    /** A text's ink about the point it is written at: left, top, right and bottom. @param {string} s @param {string} font @param {number} size @param {string} anchor */
    function inkOf(s, font, size, anchor) {
      pen = pen || document.createElement('canvas').getContext('2d'); pen.font = font.replace('{size}', '100px'); pen.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left'; const m = pen.measureText(s); const k = size / 100;
      return [-m.actualBoundingBoxLeft * k, -m.actualBoundingBoxAscent * k, m.actualBoundingBoxRight * k, m.actualBoundingBoxDescent * k];
    }
    /**
     * A page's texts, lines and surfaces in the order they are drawn. @param {string} svg one page
     * @returns {{w: number, h: number, texts: any[], lines: any[], fills: any[]}}
     */
    function partsOf(svg) {
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'); const root = doc.documentElement; if (root.nodeName !== 'svg') throw new Error(t('sheetclash.err.page')); const box = (root.getAttribute('viewBox') || '0 0 420 297').split(/\s+/).map(Number);
      const clips = new Map(Array.from(doc.querySelectorAll('clipPath'), (c) => { const r = c.querySelector('rect'); return [c.id, r ? ['x', 'y', 'width', 'height'].map((k) => Number(r.getAttribute(k)) || 0) : null]; }));
      const out = { w: box[2], h: box[3], texts: /** @type {any[]} */ ([]), lines: /** @type {any[]} */ ([]), fills: /** @type {any[]} */ ([]) }; let order = 0;
      const attr = (/** @type {Element} */ el, /** @type {string} */ k) => { for (let e = /** @type {Element|null} */ (el); e; e = e.parentElement) { const v = e.getAttribute(k); if (v !== null) return v; } return null; };
      const walk = (/** @type {Element} */ el, /** @type {number[]} */ m0, /** @type {number[]|null} */ clip0, /** @type {number} */ see0) => {
        const name = el.nodeName; if (/^(defs|clipPath|pattern|title|desc|metadata|style)$/.test(name)) return;
        const m = el.hasAttribute('transform') ? mul(m0, matrixOf(el.getAttribute('transform'))) : m0; const see = see0 * (el.hasAttribute('opacity') ? Number(el.getAttribute('opacity')) : 1); let clip = clip0; const use = /url\(#([^)]+)\)/.exec(el.getAttribute('clip-path') || '');
        if (use) { const c = clips.get(use[1]); if (c) { const [a, b] = [on(m, [c[0], c[1]]), on(m, [c[0] + c[2], c[1] + c[3]])]; const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; clip = clip ? [Math.max(clip[0], r[0]), Math.max(clip[1], r[1]), Math.min(clip[2], r[2]), Math.min(clip[3], r[3])] : r; } }
        const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); const n = order++; if (see < 0.1) return;
        if (name === 'text') {
          const s = (el.textContent || '').trim(); if (!s) return; const size = Number(attr(el, 'font-size')) || 0; const family = attr(el, 'font-family') || 'sans-serif'; const font = `${attr(el, 'font-style') || ''} ${attr(el, 'font-weight') || ''} {size} ${family}`.trim(); const ink = inkOf(s, font, size, attr(el, 'text-anchor') || 'start');
          const [x, y] = [Number(el.getAttribute('x')) || 0, Number(el.getAttribute('y')) || 0]; const ring = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => on(m, [x + ink[i], y + ink[j]]));
          const halo = el.getAttribute('fill') === 'none'; out.texts.push({ n, s, ring, box: boundsOf(ring), size: size * k, clip, halo: halo ? (Number(attr(el, 'stroke-width')) || 0) * k / 2 : 0, only: halo, light: lightOf(attr(el, halo ? 'stroke' : 'fill') || '#000000') });
        } else if (name === 'path' || name === 'rect' || name === 'line') {
          const num = (/** @type {string} */ q) => Number(el.getAttribute(q)) || 0;
          const list = name === 'path' ? linesOf(el.getAttribute('d') || '') : name === 'line' ? [[[num('x1'), num('y1')], [num('x2'), num('y2')]]] : [[[num('x'), num('y')], [num('x') + num('width'), num('y')], [num('x') + num('width'), num('y') + num('height')], [num('x'), num('y') + num('height')], [num('x'), num('y')]]];
          const rings = list.map((r) => r.map((p) => on(m, p))); if (!rings.length) return; const fill = attr(el, 'fill') || '#000000'; const stroke = attr(el, 'stroke'); const b = boundsOf(rings.flat());
          if (fill !== 'none' && !/^url/.test(fill) && see > 0.6 && name !== 'line') out.fills.push({ n, rings, box: b, light: lightOf(fill), clip });
          if (stroke && stroke !== 'none' && !/^url/.test(stroke)) out.lines.push({ n, rings, box: b, clip, w: (Number(attr(el, 'stroke-width')) || 1) * k, light: lightOf(stroke) });
        }
        for (const c of Array.from(el.children)) walk(c, m, clip, see);
      };
      walk(root, [1, 0, 0, 1, 0, 0], null, 1); return out;
    }

    // ---------------------------------------------------------------------------- how they lie
    /** @param {number[][]} pts */
    function boundsOf(pts) { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; }
    const meets = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const within = (/** @type {number[][]} */ ring, /** @type {number[]} */ p) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) is = !is; } return is; };
    const covers = (/** @type {any} */ f, /** @type {number[]} */ p) => p[0] >= f.box[0] && p[0] <= f.box[2] && p[1] >= f.box[1] && p[1] <= f.box[3] && (!f.clip || (p[0] >= f.clip[0] && p[0] <= f.clip[2] && p[1] >= f.clip[1] && p[1] <= f.clip[3])) && f.rings.reduce((/** @type {boolean} */ is, /** @type {number[][]} */ r) => is !== within(r, p), false);
    /** How deep two four-sided boxes lie in each other, along the side where it is least; 0 apart. @param {number[][]} a @param {number[][]} b */
    function depthOf(a, b) {
      let least = Infinity;
      for (const r of [a, b]) for (const [p, q] of [[r[0], r[1]], [r[1], r[2]]]) {
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-9) continue; const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const span = (/** @type {number[][]} */ x) => { const v = x.map((c) => c[0] * u[0] + c[1] * u[1]); return [Math.min(...v), Math.max(...v)]; };
        const [x, y] = [span(a), span(b)]; const d = Math.min(x[1], y[1]) - Math.max(x[0], y[0]); if (d <= 0) return 0; least = Math.min(least, d);
      }
      return least;
    }
    /** The piece of a line inside a text's box made smaller by `d` on each side. @param {number[][]} ring @param {number[]} p @param {number[]} q @param {number} d @returns {number[][]|null} */
    function inside(ring, p, q, d) {
      const [o, x, , y] = ring; const w = Math.hypot(x[0] - o[0], x[1] - o[1]); const h = Math.hypot(y[0] - o[0], y[1] - o[1]); if (w <= 2 * d || h <= 2 * d) return null; const u = [(x[0] - o[0]) / w, (x[1] - o[1]) / w]; const v = [(y[0] - o[0]) / h, (y[1] - o[1]) / h];
      const own = (/** @type {number[]} */ c) => [(c[0] - o[0]) * u[0] + (c[1] - o[1]) * u[1], (c[0] - o[0]) * v[0] + (c[1] - o[1]) * v[1]]; const [a, b] = [own(p), own(q)]; let [from, to] = [0, 1];
      for (const [i, lo, hi] of [[0, d, w - d], [1, d, h - d]]) { const k = b[i] - a[i]; if (Math.abs(k) < 1e-9) { if (a[i] < lo || a[i] > hi) return null; continue; } const [s, e] = [(lo - a[i]) / k, (hi - a[i]) / k]; from = Math.max(from, Math.min(s, e)); to = Math.min(to, Math.max(s, e)); }
      return to > from ? [from, to].map((k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]) : null;
    }
    /** Things by the squares of the paper they lie in. @param {any[]} list each with its box */
    function gridOf(list) {
      const cells = new Map(); const each = (/** @type {number[]} */ b, /** @type {(key: number) => void} */ fn) => { for (let i = Math.floor(b[0] / CELL); i <= Math.floor(b[2] / CELL); i++) for (let j = Math.floor(b[1] / CELL); j <= Math.floor(b[3] / CELL); j++) fn(i * 10000 + j); };
      for (const x of list) each(x.box, (key) => { const l = cells.get(key); if (l) l.push(x); else cells.set(key, [x]); });
      return (/** @type {number[]} */ b) => { const got = new Set(); each(b, (key) => { for (const x of cells.get(key) || []) if (meets(x.box, b)) got.add(x); }); return Array.from(got); };
    }
    /** The part of a box that shows. @param {any} x */
    const shown = (x) => (x.clip ? [Math.max(x.box[0], x.clip[0]), Math.max(x.box[1], x.clip[1]), Math.min(x.box[2], x.clip[2]), Math.min(x.box[3], x.clip[3])] : x.box);

    /**
     * What is in the way of what on one page. @param {string} svg @param {{depth?: number}} [limits]
     * @returns {{texts: number, marks: number, found: Array<{check: string, text: string, other: string, at: number[], box: number[], depth: number}>}} millimetres from the page's upper left corner
     */
    function ofPage(svg, limits = {}) {
      const depth = limits.depth || LIMITS.depth; const page = partsOf(svg); const found = /** @type {any[]} */ ([]);
      // A text's pale edge is drawn as the same text before it, and is part of it.
      const edges = page.texts.filter((x) => x.only); const edgeOf = (/** @type {any} */ x) => edges.find((e) => e.s === x.s && Math.abs(e.box[0] - x.box[0]) < 0.05 && Math.abs(e.box[1] - x.box[1]) < 0.05); const gone = (/** @type {any} */ x) => { const b = shown(x); return b[2] <= b[0] || b[3] <= b[1]; };
      const texts = page.texts.filter((x) => !x.only && !gone(x)); for (const x of texts) { const e = edges.length ? edgeOf(x) : null; x.edge = e && e.light !== null && x.light !== null && Math.abs(e.light - x.light) >= APART ? e : null; }
      const add = (/** @type {string} */ check, /** @type {any} */ x, /** @type {string} */ other, /** @type {number[]} */ box, /** @type {number} */ d) => { found.push({ check, text: x.s, other, at: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], box, depth: d }); };
      const fills = gridOf(page.fills); const segments = page.lines.flatMap((l) => l.rings.flatMap((/** @type {number[][]} */ r) => r.slice(1).map((q, i) => ({ l, p: r[i], q, box: boundsOf([r[i], q]).map((v, k) => (k < 2 ? v - 0.01 : v + 0.01)) })))); const lines = gridOf(segments);
      // A mark is a text's own frame: the least closed outline round it.
      const frames = page.lines.flatMap((l) => l.rings.filter((/** @type {number[][]} */ r) => r.length > 3 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 0.01).map((/** @type {number[][]} */ r) => ({ l, r, box: boundsOf(r) }))).filter((f) => f.box[2] - f.box[0] <= MARK && f.box[3] - f.box[1] <= MARK && f.box[2] - f.box[0] > 1 && f.box[3] - f.box[1] > 1);
      const byBox = gridOf(frames); const marks = new Map();
      for (const x of texts) { const own = byBox(x.box).filter((f) => x.ring.every((/** @type {number[]} */ p) => within(f.r, p))).sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0]; x.own = own || null; if (own) { if (!marks.has(own)) marks.set(own, []); marks.get(own).push(x); } }

      const near = gridOf(texts); const told = new Set();
      for (const x of texts) {
        for (const y of near(x.box)) {
          if (y.n <= x.n) continue; const d = depthOf(x.ring, y.ring); if (d <= depth) continue;
          // The same words in the same place are drawn twice, and read as one.
          if (x.s === y.s && Math.abs(x.box[0] - y.box[0]) < 0.1 && Math.abs(x.box[1] - y.box[1]) < 0.1) { told.add(y); continue; } if (told.has(y)) continue;
          const [a, b] = [shown(x), shown(y)]; if (meets(a, b)) add('T01', x, y.s, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], d);
        }
        if (told.has(x)) continue;
        const own = shown(x); const over = fills(x.box); const mid = (/** @type {number} */ k) => [x.ring[0][0] + (x.ring[2][0] - x.ring[0][0]) * k, x.ring[0][1] + (x.ring[2][1] - x.ring[0][1]) * k]; const points = [0.2, 0.5, 0.8].map(mid);
        // What it stands on, and what was laid over it since.
        const ground = points.map((p) => over.filter((f) => covers(f, p)).sort((a, b) => b.n - a.n)); const hidden = ground.filter((g) => g.length && g[0].n > x.n).length; const under = ground.map((g) => g.find((f) => f.n < x.n)).filter((f) => f && f.light !== null && x.light !== null && Math.abs(f.light - x.light) < APART).length;
        if (hidden >= 2) add('T03', x, 'covered', own, 0); else if (under >= 2 && !x.edge) add('T03', x, 'ground', own, 0);
        const through = lines(x.box).reduce((/** @type {number} */ sum, /** @type {any} */ s) => {
          if (x.own && s.l === x.own.l) return sum; if (s.l.n < x.n && x.edge) return sum; if (s.l.light !== null && s.l.light > 0.8) return sum;
          const got = inside(x.ring, s.p, s.q, Math.min(depth, x.size / 6)); if (!got) return sum; const m = [(got[0][0] + got[1][0]) / 2, (got[0][1] + got[1][1]) / 2]; const c = s.l.clip; if (c && (m[0] < c[0] || m[0] > c[2] || m[1] < c[1] || m[1] > c[3])) return sum;
          return over.some((f) => f.n > s.l.n && covers(f, m)) ? sum : sum + Math.hypot(got[1][0] - got[0][0], got[1][1] - got[0][1]);
        }, 0);
        if (through > Math.min(THROUGH, x.size / 3)) add('T02', x, '', own, through);
        const edge = x.clip || [0, 0, page.w, page.h]; const cut = Math.max(edge[0] - x.box[0], edge[1] - x.box[1], x.box[2] - edge[2], x.box[3] - edge[3]); if (cut > depth) add('T05', x, '', own, cut);
      }
      const held = Array.from(marks, ([f, list]) => ({ f, box: f.box, s: list.map((/** @type {any} */ x) => x.s).join(' '), clip: f.l.clip })); const other = gridOf(held);
      for (const x of held) for (const y of other(x.box)) {
        if (held.indexOf(y) <= held.indexOf(x) || (x.f.l === y.f.l && x.s === y.s)) continue; const holds = (/** @type {any} */ a, /** @type {any} */ b) => b.f.r.every((/** @type {number[]} */ p) => within(a.f.r, p)); if (holds(x, y) || holds(y, x)) continue;
        const d = overlapOf(x.f.r, y.f.r); if (d > depth) add('T04', x, y.s, [Math.min(x.box[0], y.box[0]), Math.min(x.box[1], y.box[1]), Math.max(x.box[2], y.box[2]), Math.max(x.box[3], y.box[3])], d);
      }
      return { texts: texts.length - told.size, marks: held.length, found };
    }
    /** How deep two outlines that bend outward lie in each other. @param {number[][]} a @param {number[][]} b */
    function overlapOf(a, b) {
      let least = Infinity;
      for (const r of [a, b]) for (let i = 1; i < r.length; i++) { const l = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); if (l < 1e-6) continue; const u = [-(r[i][1] - r[i - 1][1]) / l, (r[i][0] - r[i - 1][0]) / l]; const span = (/** @type {number[][]} */ x) => { let lo = Infinity; let hi = -Infinity; for (const c of x) { const v = c[0] * u[0] + c[1] * u[1]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; }; const [x, y] = [span(a), span(b)]; const d = Math.min(x[1], y[1]) - Math.max(x[0], y[0]); if (d <= 0) return 0; least = Math.min(least, d); }
      return least;
    }

    // ---------------------------------------------------------------------------- the answer
    /**
     * Sheets that are built, tried. @param {Array<{name: string, pages: string[], index?: number}>} sheets @param {{datasetId?: string, name?: string, depth?: number, signal?: AbortSignal}} [options]
     * @returns {Promise<any>} in analysis/model-health's form, each check's `found` {sheet, name, text, other, at, box, depth}, with `sheets` and `texts`
     */
    async function ofSheets(sheets, options = {}) {
      const t0 = performance.now(); const pace = turns.pace(); const rows = /** @type {any[]} */ ([]); let [n, texts, marks] = [0, 0, 0];
      for (const s of sheets) for (const page of s.pages) {
        if (options.signal && options.signal.aborted) throw new DOMException('stopped', 'AbortError'); if (pace.due()) await pace.rest(); n++;
        const got = ofPage(page, options); texts += got.texts; marks += got.marks; const num = (/** @type {number} */ v) => Math.round(v * 10) / 10;
        for (const f of got.found) rows.push({ check: f.check, id: null, guid: '', typ: '', namn: '', sheet: n, index: s.index ?? null, name: s.name, text: f.text, other: f.other, at: f.at.map(num), box: f.box.map(num), depth: num(f.depth) });
      }
      const checks = Object.fromEntries(CHECKS.map((c) => { const list = rows.filter((r) => r.check === c.id); return [c.id, { count: list.length, ids: [], found: list.slice(0, MOST), examples: list.slice(0, EXAMPLES) }]; }));
      const out = health.resultOf({ checks }, { datasetId: options.datasetId, name: options.name, seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS); if (!texts) for (const c of out.checks) c.status = 'unread';
      return Object.assign(out, { sheets: n, texts, marks });
    }
    /**
     * The sheets of a model's drawings, drawn and tried. @param {string} id the model dataset @param {{only?: string|null, depth?: number, signal?: AbortSignal}} [options] only: the drawing of this name, or of this number
     */
    async function run(id, options = {}) {
      const ds = await D.require('data/datasets').get(id); const mod = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const drawings = D.require('data/model-drawings'); if (!ds) throw new Error(t('drawing.err.none'));
      const nameOf = (/** @type {any} */ d) => d.name || drawings.flat([d]).map((/** @type {any} */ x) => x.name || (x.storey && x.kind === 'plan' ? x.storey : [t('drawing.list.kind.' + x.kind), x.storey || x.id || ''].filter(Boolean).join(' '))).join(' + ');
      const want = String(options.only || '').trim().toLowerCase(); let seen = 0; const got = await mod.sheetsOf(ds, undefined, want ? (/** @type {any} */ d) => { seen++; return nameOf(d).toLowerCase() === want || String(seen) === want; } : undefined, { signal: options.signal });
      if (!got.sheets.length) { if (want) throw new Error(t('sheetclash.err.drawing', { name: options.only, list: got.drawings.map(nameOf).join(', ') })); return Object.assign(await ofSheets([], { datasetId: id, name: ds.name }), { none: true }); }
      const built = await D.require('viz/sheet-numbers').build(got, { apart: true });
      return ofSheets(built.map((/** @type {any} */ b, /** @type {number} */ i) => ({ pages: b.pages, index: got.sheets[i].index, name: nameOf(got.drawings[got.sheets[i].index]) })), { datasetId: id, name: ds.name, depth: options.depth, signal: options.signal });
    }

    // ---------------------------------------------------------------------------- in words
    const count = (/** @type {number} */ v, d = 0) => i18n.formatNumber(v, { maximumFractionDigits: d });
    /** What is in the way of what. @param {{id: string}} c @param {any} x */
    const saidOf = (c, x) => (c.id === 'T01' || c.id === 'T04' ? t('sheetclash.said.two', { a: x.text, b: x.other }) : c.id === 'T03' ? t('sheetclash.said.' + x.other, { a: x.text }) : t(c.id === 'T02' ? 'sheetclash.said.line' : 'sheetclash.said.cut', { a: x.text }));
    const detailOf = (/** @type {{id: string}} */ c, /** @type {any} */ x) => [saidOf(c, x), t('sheetclash.at', { name: x.name, n: x.sheet, x: count(x.at[0]), y: count(x.at[1]) })].join(' · ');
    const summaryOf = (/** @type {any} */ r) => t('sheetclash.summary', { sheets: count(r.sheets), texts: count(r.texts), marks: count(r.marks), s: count(r.seconds, 1) });
    /** Every clash as a table. @param {any} r */
    function tableOf(r) {
      const cols = [['check', 'text'], ['finding', 'text'], ['drawing', 'text'], ['sheet', 'integer'], ['text', 'text'], ['other', 'text'], ['x', 'number'], ['y', 'number'], ['depth', 'number']];
      const rows = r.checks.flatMap((/** @type {any} */ c) => (c.found || []).map((/** @type {any} */ x) => [c.id, t('sheetclash.' + c.id), x.name, x.sheet, x.text, c.id === 'T03' ? t('sheetclash.' + x.other) : x.other || null, x.at[0], x.at[1], x.depth || null]));
      return { columns: cols.map(([name, type]) => ({ name, type, label: t('sheetclash.col.' + name) })), rows, description: t('sheetclash.table.about', { n: rows.length, name: r.name }) };
    }
    return { CHECKS, LIMITS, ofPage, ofSheets, run, saidOf, detailOf, summaryOf, tableOf };
  });
})();
