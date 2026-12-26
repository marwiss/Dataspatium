// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lines of a PDF page as a drawing for *Bygg delar* (P-429, data/drawing-parts): what a CAD program has drawn on the page, read
 * out of pdf.js' list of operators, in the underlay's own coordinates (data/underlays: the page's points from its lower left corner,
 * y up). A page has no layers as a drawing has: a layer is the document's own (optional content) where it has one with a name, else the pen
 * (its width on paper and its colour), and arcs have a layer of their own beside their pen, as the swings of doors are arcs. Filled
 * surfaces are closed outlines, a filled strip as thin as a line is a line, white is nothing, and the page's texts are texts.
 *
 * `read(page, config, names)` walks the operators in short turns, so that the page is not held up; a list without end is cut
 * (`cut`), and values that are no numbers are passed over. `scaleOf(texts, size)` is the scale the drawing itself says, for the size of
 * paper the page has. A page that is a picture (`scanned`) has no lines of its own: data/scan-lines finds them in its pixels.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/pdf-lines', ['data/feet-inches'], (feet) => {
    /** Points of paper per millimetre. */
    const MM = 72 / 25.4;
    /** The most numbers and items read of a page, operators between two looks at the clock, and how long one turn may take (ms). */
    const MOST = 4e6; const MOST_ITEMS = 6e5; const LOOK = 500; const TURN = 12;
    /** A filled strip thinner than this on paper (mm) is a line. */
    const STRIP = 0.7;
    /** How exact a page's points are, in points: what programs round to. */
    const GRAIN = 0.05;
    /** The longest side of a paper in the A series, in millimetres, A0 first. */
    const PAPERS = [1189, 841, 594, 420, 297, 210];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    const good = (m) => (Array.isArray(m) || ArrayBuffer.isView(m)) && /** @type {any} */ (m).length >= 6 && Array.from(/** @type {any} */ (m)).slice(0, 6).every(Number.isFinite);

    /** The circle through three points, or null when they lie on a line. */
    function circleOf(p, q, r) {
      const d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
      if (Math.abs(d) < 1e-9) return null;
      const sq = (v) => v[0] * v[0] + v[1] * v[1];
      const c = [(sq(p) * (q[1] - r[1]) + sq(q) * (r[1] - p[1]) + sq(r) * (p[1] - q[1])) / d, (sq(p) * (r[0] - q[0]) + sq(q) * (p[0] - r[0]) + sq(r) * (q[0] - p[0])) / d];
      return { c, r: dist(c, p) };
    }
    /** Points on one circle that go round it one way, as an arc (or a whole circle): its centre, radius and sweep; null when they do not. @param {number[][]} pts @param {number} [slack] */
    function arcOf(pts, slack = 0.05) {
      if (pts.length < 5) return null;
      const shut = dist(pts[0], pts[pts.length - 1]) < 1e-3; const n = pts.length;
      const k = shut ? circleOf(pts[0], pts[Math.floor(n / 3)], pts[Math.floor(2 * n / 3)]) : circleOf(pts[0], pts[n >> 1], pts[n - 1]);
      if (!k || k.r > 1e5 || pts.some((p) => Math.abs(dist(k.c, p) - k.r) > 0.01 * k.r + slack)) return null;
      let sweep = 0; let way = 0;
      for (let i = 1; i < n; i++) {
        const u = [pts[i - 1][0] - k.c[0], pts[i - 1][1] - k.c[1]]; const v = [pts[i][0] - k.c[0], pts[i][1] - k.c[1]];
        const a = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
        if (Math.abs(a) > 1.1) return null;
        if (a) { if (way && Math.sign(a) !== way) return null; way = Math.sign(a); }
        sweep += Math.abs(a);
      }
      return sweep > 2 * Math.PI + 0.1 ? null : { c: k.c, r: k.r, sweep };
    }
    /**
     * A line of points as its straight parts and its arcs, for the many programs that write an arc as short straight pieces: a run of
     * at least five pieces of much the same length that bend alike and lie on one circle is an arc. @param {number[][]} pts @returns {Array<{arc?: any, pts: number[][]}>}
     */
    function partsOf(pts) {
      const out = []; let from = 0; const n = pts.length;
      if (n < 6) return [{ pts }];
      const turn = (i) => { const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]]; return Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])); };
      for (let i = 0; i + 5 < n;) {
        let j = i + 1; let way = 0; const first = dist(pts[i], pts[j]);
        while (j + 1 < n) { const a = turn(j); const l = dist(pts[j], pts[j + 1]); if (Math.abs(a) < 0.008 || Math.abs(a) > 0.7 || (way && Math.sign(a) !== way) || l > 1.6 * first || l < 0.6 * first) break; way = Math.sign(a); j++; }
        const run = j - i >= 5 ? arcOf(pts.slice(i, j + 1)) : null;
        if (!run) { i = Math.max(i + 1, j - 1 > i + 1 ? j - 1 : i + 1); continue; }
        if (i > from) out.push({ pts: pts.slice(from, i + 1) });
        out.push({ arc: run, pts: pts.slice(i, j + 1) });
        from = i = j;
      }
      if (from < n - 1) out.push({ pts: pts.slice(from) });
      return out;
    }

    /** The part of a straight line in a box, or null. */
    function clipped(a, b, box) {
      let lo = 0; let hi = 1; const dx = b[0] - a[0]; const dy = b[1] - a[1];
      for (const [p, q] of [[-dx, a[0] - box[0]], [dx, box[2] - a[0]], [-dy, a[1] - box[1]], [dy, box[3] - a[1]]]) {
        if (p === 0) { if (q < 0) return null; continue; }
        const k = q / p;
        if (p < 0) lo = Math.max(lo, k); else hi = Math.min(hi, k);
      }
      return lo > hi ? null : [[a[0] + dx * lo, a[1] + dy * lo], [a[0] + dx * hi, a[1] + dy * hi]];
    }

    /**
     * @param {any} page pdf.js' page @param {any} config the document's optional content (getOptionalContentConfig), or null
     * @param {{ops: any, pen: (mm: number, color: string) => string, fill: (color: string) => string, arcs: (layer: string) => string, text: string, known: (name: string) => string, look?: boolean, wait?: () => Promise<any>, alive?: () => boolean}} o
     *   the numbers of the operators (pdfjsLib.OPS), the layers' names in the person's language, and what a layer's name says it is
     *   With `look` the drawing also has it: `pens` [{w (mm), color, fill}], `of` each item's pen, and `letters` [{h, w (points), text, font}] (data/drawing-look). @returns {Promise<any>} the drawing data/drawing-parts reads, with `size` (points), `words` (the texts) and `scanned`
     */
    async function read(page, config, o) {
      const { ops } = o; const view = page.getViewport({ scale: 1 });
      const [w, hgt] = [view.width, view.height];
      const list = await page.getOperatorList({ annotationMode: 0 });
      const names = new Map(Object.entries(ops).map(([k, v]) => [v, k]));
      const items = []; let numbers = 0; let cut = false; let picture = 0;
      const start = { m: times([1, 0, 0, -1, 0, hgt], view.transform), width: 1, dashed: false, stroke: '#000000', fill: '#000000', box: [0, 0, w, hgt] };
      let s = Object.assign({}, start); const kept = []; const content = []; let hidden = 0; let masks = 0; const groups = []; const shown = /** @type {Array<{text: string, layer: string}>} */ ([]);
      /** The path being made: subpaths of pieces, each a straight line or a sampled curve. */
      let path = /** @type {any[]} */ ([]); let clip = false;
      const to = (x, y) => [s.m[0] * x + s.m[2] * y + s.m[4], s.m[1] * x + s.m[3] * y + s.m[5]];
      const paperWidth = () => Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])) * s.width / MM;
      const layerOf = (pen) => { const own = content.length ? content[content.length - 1].name : ''; return own || pen; };
      /** What draws now, by its number: the pens and fills of the page, for the look (P-2833). */
      const pens = /** @type {any[]} */ ([]); const penNo = new Map(); const penOf = /** @type {number[]} */ ([]); let pen = -1;
      const drawsWith = (w, color, filled = false) => { if (!o.look) return; const key = [w, color, filled].join('|'); if (!penNo.has(key)) { penNo.set(key, pens.length); pens.push({ w, color, fill: filled }); } pen = penNo.get(key); };
      const add = (layer, x, dashed = false) => { if (items.length >= MOST_ITEMS) { cut = true; return; } if (o.look) penOf.push(pen); items.push(Object.assign({ id: items.length + 1, layer, ins: -1 }, x, dashed ? { dashed } : {})); };
      const inBox = (pts) => { let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return [x0, y0, x1, y1]; };
      const within = (b) => b[0] >= s.box[0] - 0.01 && b[1] >= s.box[1] - 0.01 && b[2] <= s.box[2] + 0.01 && b[3] <= s.box[3] + 0.01;
      const beside = (b) => b[2] < s.box[0] || b[0] > s.box[2] || b[3] < s.box[1] || b[1] > s.box[3];

      /** A line of the pen: its straight parts on the pen's layer, its arcs beside them. The last one goes on when the next begins where it ends. */
      let open = /** @type {any} */ (null);
      const flush = () => {
        if (!open) return;
        const { layer, pts, closed, dashed } = open; open = null;
        const arcs = o.known(layer) ? layer : o.arcs(layer);
        const parts = partsOf(closed ? pts.concat([pts[0]]) : pts);
        if (closed && !parts.some((x) => x.arc)) { add(layer, { kind: 'path', pts, closed: true }, dashed); return; }
        for (const x of parts) {
          if (!x.arc) add(layer, { kind: 'path', pts: x.pts, closed: false }, dashed);
          else if (x.arc.sweep > 6.2) add(layer, { kind: 'circle', c: x.arc.c, r: x.arc.r, pts: x.pts, closed: true }, dashed);
          else add(arcs, { kind: 'arc', c: x.arc.c, r: x.arc.r, sweep: x.arc.sweep, pts: x.pts, closed: false }, dashed);
        }
      };
      const line = (layer, pts, closed, dashed = false) => {
        if (open && !closed && !open.closed && open.layer === layer && open.dashed === dashed && open.pts.length < 5000 && dist(open.pts[open.pts.length - 1], pts[0]) < 0.02) { for (let i = 1; i < pts.length; i++) open.pts.push(pts[i]); return; }
        flush(); open = { layer, pts, closed, dashed };
      };
      const curve = (layer, pts) => {
        flush();
        const arc = arcOf(pts); const own = o.known(layer);
        if (arc && arc.sweep > 6.2) add(layer, { kind: 'circle', c: arc.c, r: arc.r, pts, closed: true }, s.dashed);
        else if (arc) add(own ? layer : o.arcs(layer), { kind: 'arc', c: arc.c, r: arc.r, sweep: arc.sweep, pts, closed: false }, s.dashed);
        else add(layer, { kind: 'curve', pts, closed: false }, s.dashed);
      };
      function stroke() {
        if (s.stroke === '#ffffff') return;
        const wide = Math.round(paperWidth() * 100) / 100; const layer = layerOf(o.pen(wide, s.stroke)); if (o.look) { flush(); drawsWith(wide, s.stroke); }
        for (const sub of path) {
          // Straight pieces together, and curves that go on from each other together.
          let run = /** @type {any} */ (null);
          const done = () => {
            if (!run) return;
            const r = run; run = null; const box = inBox(r.pts); if (beside(box)) return;
            if (within(box)) { if (r.bent) curve(layer, r.pts); else line(layer, r.pts, r.whole, s.dashed); return; }
            if (r.bent) { const inside = r.pts.filter((p) => p[0] >= s.box[0] && p[0] <= s.box[2] && p[1] >= s.box[1] && p[1] <= s.box[3]); if (inside.length === r.pts.length) curve(layer, r.pts); return; }
            const all = r.whole ? r.pts.concat([r.pts[0]]) : r.pts;
            for (let i = 0; i + 1 < all.length; i++) { const c = clipped(all[i], all[i + 1], s.box); if (c && dist(c[0], c[1]) > 1e-6) line(layer, c, false, s.dashed); }
          };
          const bent = sub.pieces.some((x) => x.bent);
          if (!bent) { const pts = [sub.at].concat(sub.pieces.map((x) => x.pts[0])); if (pts.length > 1) { run = { pts, bent: false, whole: sub.closed && pts.length > 2 }; if (run.whole && dist(pts[0], pts[pts.length - 1]) < 1e-6) pts.pop(); done(); } continue; }
          let at = sub.at;
          const pieces = sub.closed && sub.end && dist(sub.end, sub.at) > 1e-6 ? sub.pieces.concat([{ bent: false, pts: [sub.at] }]) : sub.pieces;
          for (const x of pieces) {
            if (run && run.bent !== x.bent) done();
            if (!run) run = { pts: [at], bent: x.bent, whole: false };
            for (const p of x.pts) run.pts.push(p);
            at = x.pts[x.pts.length - 1];
          }
          done();
        }
      }
      function fill() {
        if (s.fill === '#ffffff') return;
        flush();
        for (const sub of path) {
          const pts = [sub.at]; const curves = [];
          for (const x of sub.pieces) { const from = pts.length - 1; for (const p of x.pts) pts.push(p); if (x.bent) curves.push([from, pts.length - 1]); }
          if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-6) pts.pop();
          if (pts.length < 3 || beside(inBox(pts))) continue;
          if (pts.length === 4 && !curves.length) {
            const e = [0, 1, 2, 3].map((i) => dist(pts[i], pts[(i + 1) % 4])); const [a, b] = e[0] + e[2] >= e[1] + e[3] ? [0, 1] : [1, 2];
            const thin = (e[b] + e[(b + 2) % 4]) / 2; const long = (e[a] + e[a + 2]) / 2;
            if (thin <= STRIP * MM && long >= 4 * thin) {
              const mid = (i, j) => [(pts[i % 4][0] + pts[j % 4][0]) / 2, (pts[i % 4][1] + pts[j % 4][1]) / 2];
              drawsWith(Math.round(thin / MM * 100) / 100, s.fill); line(layerOf(o.pen(Math.round(thin / MM * 100) / 100, s.fill)), [mid(a, a + 3), mid(a + 1, a + 2)], false); flush(); continue;
            }
          }
          drawsWith(0, s.fill, true); const round = curves.length ? arcOf(pts.concat([pts[0]])) : null;
          add(layerOf(o.fill(s.fill)), round && round.sweep > 6.2 ? { kind: 'circle', c: round.c, r: round.r, pts, closed: true } : Object.assign({ kind: 'path', pts, closed: true }, curves.length ? { curves } : {}));
        }
      }
      /** The path is used: what it draws, then the box a clip waiting makes of it. */
      function paint(what) {
        if (path.length && !hidden && !masks) { if (what.fill && !(what.stroke && s.stroke !== '#ffffff')) fill(); if (what.stroke) stroke(); }
        if (clip) {
          const all = []; for (const x of path) { all.push(x.at); for (const y of x.pieces) for (const p of y.pts) all.push(p); }
          if (all.length) { const b = inBox(all); s.box = [Math.max(s.box[0], b[0]), Math.max(s.box[1], b[1]), Math.min(s.box[2], b[2]), Math.min(s.box[3], b[3])]; }
        }
        clip = false; path = [];
      }
      const shut = () => { const sub = path[path.length - 1]; if (sub) sub.closed = true; };
      function build(args) {
        const [does, xy] = [args[0], args[1]]; if (!does || !xy) return;
        let n = 0; let x = 0; let y = 0; let sub = path[path.length - 1] || null;
        const at = (a, b) => { sub = { at: to(a, b), end: to(a, b), pieces: [], closed: false }; path.push(sub); x = a; y = b; };
        const straight = (a, b) => { if (!sub) { at(a, b); return; } if (sub.closed) { const p = sub.at; sub = { at: p, end: p, pieces: [], closed: false }; path.push(sub); } const p = to(a, b); sub.pieces.push({ bent: false, pts: [p] }); sub.end = p; x = a; y = b; };
        const bend = (x1, y1, x2, y2, x3, y3) => {
          if (!sub) at(x1, y1);
          const [p0, p1, p2, p3] = [sub.end, to(x1, y1), to(x2, y2), to(x3, y3)]; const pts = [];
          for (let i = 1; i <= 8; i++) { const k = i / 8; const m = 1 - k; const [a, b, c, d] = [m * m * m, 3 * m * m * k, 3 * m * k * k, k * k * k]; pts.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]); }
          sub.pieces.push({ bent: true, pts }); sub.end = p3; x = x3; y = y3;
        };
        for (const op of does) {
          if (numbers > MOST) return;
          const need = op === ops.rectangle || op === ops.curveTo2 || op === ops.curveTo3 ? 4 : op === ops.curveTo ? 6 : op === ops.moveTo || op === ops.lineTo ? 2 : 0;
          const v = []; for (let i = 0; i < need; i++) v.push(Number(xy[n + i]));
          n += need; numbers += need;
          if (v.some((q) => !Number.isFinite(q) || Math.abs(q) > 1e9)) continue;
          if (op === ops.moveTo) at(v[0], v[1]); else if (op === ops.lineTo) straight(v[0], v[1]);
          else if (op === ops.curveTo) bend(v[0], v[1], v[2], v[3], v[4], v[5]); else if (op === ops.curveTo2) bend(x, y, v[0], v[1], v[2], v[3]); else if (op === ops.curveTo3) bend(v[0], v[1], v[2], v[3], v[2], v[3]);
          else if (op === ops.rectangle) { const [a, b, c, d] = v; at(a, b); straight(a + c, b); straight(a + c, b + d); straight(a, b + d); shut(); sub = path[path.length - 1]; } else if (op === ops.closePath) { shut(); }
        }
      }
      const seen = () => { const unit = [to(0, 0), to(1, 0), to(1, 1), to(0, 1)]; const b = inBox(unit); const wide = Math.max(0, Math.min(b[2], w) - Math.max(b[0], 0)); const high = Math.max(0, Math.min(b[3], hgt) - Math.max(b[1], 0)); picture += wide * high; };
      const colour = (args) => { const v = Array.from(args[0] && args[0].length ? args[0] : args).slice(0, 3).map(Number); return v.length === 3 && v.every((q) => q >= 0 && q <= 255) ? '#' + v.map((q) => Math.round(q).toString(16).padStart(2, '0')).join('') : '#000000'; };
      /** Whether a pen's dashes leave gaps. @param {any} dash */
      const dashedBy = (dash) => Array.isArray(dash) && dash.some((v, i) => Number(v) > 0 && (i % 2 === 1 || dash.length % 2 === 1));
      const back = () => { if (kept.length) s = kept.pop(); };

      let since = Date.now();
      for (let i = 0; i < list.fnArray.length; i++) {
        if (i % LOOK === 0 && Date.now() - since > TURN) { await (o.wait ? o.wait() : new Promise((r) => setTimeout(r, 0))); if (o.alive && !o.alive()) return null; since = Date.now(); }
        if (numbers > MOST || cut) { cut = true; break; }
        const args = list.argsArray[i] || [];
        switch (names.get(list.fnArray[i])) {
          case 'save': if (kept.length < 10000) kept.push(Object.assign({}, s)); break;
          case 'restore': back(); break;
          case 'transform': if (good(args)) s.m = times(s.m, args); break;
          case 'setLineWidth': if (Number.isFinite(Number(args[0]))) s.width = Math.abs(Number(args[0])); break;
          case 'setDash': s.dashed = dashedBy(args[0]); break;
          case 'setGState': for (const pair of Array.isArray(args[0]) ? args[0] : []) if (pair && pair[0] === 'D') s.dashed = dashedBy(Array.isArray(pair[1]) ? pair[1][0] : null); else if (pair && pair[0] === 'LW' && Number.isFinite(Number(pair[1]))) s.width = Math.abs(Number(pair[1])); break;
          case 'setStrokeRGBColor': s.stroke = colour(args); break;
          case 'setFillRGBColor': s.fill = colour(args); break;
          case 'setStrokeColorN': s.stroke = '#000000'; break;
          case 'setFillColorN': s.fill = 'pattern'; break;
          case 'constructPath': build(args); break;
          case 'closePath': shut(); break;
          case 'stroke': paint({ stroke: true }); break;
          case 'closeStroke': shut(); paint({ stroke: true }); break;
          case 'fill': case 'eoFill': paint({ fill: true }); break;
          case 'fillStroke': case 'eoFillStroke': paint({ fill: true, stroke: true }); break;
          case 'closeFillStroke': case 'closeEOFillStroke': shut(); paint({ fill: true, stroke: true }); break;
          case 'endPath': paint({}); break;
          case 'clip': case 'eoClip': clip = true; break;
          case 'paintFormXObjectBegin': if (kept.length < 10000) kept.push(Object.assign({}, s)); if (good(args[0])) s.m = times(s.m, args[0]); break;
          case 'paintFormXObjectEnd': back(); break;
          // A soft mask is drawn to dim what comes after, not to be seen.
          case 'beginGroup': groups.push(args[0] && args[0].smask ? 1 : 0); masks += groups[groups.length - 1]; break;
          case 'endGroup': masks -= groups.pop() || 0; break;
          case 'beginMarkedContent': content.push({ name: content.length ? content[content.length - 1].name : '', off: 0 }); break;
          case 'beginMarkedContentProps': {
            const x = { name: content.length ? content[content.length - 1].name : '', off: 0 }; const got = args[0] === 'OC' && args[1] && config ? args[1] : null;
            if (got) {
              try { const g = config.getGroup(got.id || (got.ids && got.ids[0])); if (g && g.name) { flush(); x.name = String(g.name).slice(0, 200); } x.off = config.isVisible(got) === false ? 1 : 0; } catch (_err) { /* a group the document does not have */ }
            }
            hidden += x.off; content.push(x); break;
          }
          case 'showText': case 'showSpacedText': case 'nextLineShowText': case 'nextLineSetSpacingShowText': {
            const glyphs = args.find((x) => Array.isArray(x)); if (glyphs) shown.push({ text: glyphs.map((g) => (g && typeof g.unicode === 'string' ? g.unicode : '')).join(''), layer: layerOf('') });
            break;
          }
          case 'endMarkedContent': { const x = content.pop(); if (x) { hidden -= x.off; if (x.name) flush(); } break; }
          case 'paintImageXObject': case 'paintInlineImageXObject': case 'paintImageMaskXObject': case 'paintJpegXObject': if (!hidden) seen(); break;
          case 'paintImageXObjectRepeat': case 'paintInlineImageXObjectGroup': case 'paintImageMaskXObjectGroup': case 'paintImageMaskXObjectRepeat': seen(); break;
          default: break;
        }
      }
      flush();
      const drawn = items.length;
      const words = await textsOf(page, view, hgt, ownersOf(shown)); pen = -1;
      for (const x of words) add(o.text, Object.assign({ kind: 'text', c: x.c, h: x.h, text: x.text }, x.own ? { own: x.own } : {}));
      return { units: 'pt', items, inserts: [], cut, mixed: true, grain: GRAIN, size: [w, hgt], words: words.map((x) => x.text), scanned: drawn < 60 && picture > 0.4 * w * hgt, ...(o.look ? { look: { pens, of: penOf, letters: await lettersOf(page, view, hgt) } } : {}) };
    }

    /** The page's texts as they are set: the height of their type and their width on the page in points, and the typeface's name in the file. */
    async function lettersOf(page, view, hgt) {
      let got; try { got = await page.getTextContent(); } catch (_err) { return []; }
      const base = times([1, 0, 0, -1, 0, hgt], view.transform); const out = []; const named = new Map();
      const nameOf = (id) => { if (!named.has(id)) { let name = ''; try { name = page.commonObjs.has(id) ? String(page.commonObjs.get(id).name || '') : ''; } catch (_err) { /* not loaded */ } named.set(id, name.replace(/^[A-Z]{6}\+/, '').slice(0, 80)); } return named.get(id); };
      for (const it of (got && got.items) || []) {
        if (!it || typeof it.str !== 'string' || !it.str.trim() || !good(it.transform)) continue;
        const m = times(base, it.transform); const h = Math.hypot(m[2], m[3]); const w = Number(it.width) || 0; if (h > 0.1 && w > 0 && out.length < 50000) out.push({ h, w, text: it.str, font: nameOf(it.fontName) });
      }
      return out;
    }

    const bare = (text) => String(text).normalize('NFKC').replace(/\s+/g, '');
    /**
     * Whose layer each of the page's texts lies on: they come in the order they are drawn, but without their layer, so each is looked up
     * among the letters drawn on from the one before. @param {Array<{text: string, layer: string}>} shown @returns {(text: string) => string}
     */
    function ownersOf(shown) {
      if (!shown.some((x) => x.layer)) return () => '';
      const ends = []; let all = ''; for (const x of shown) { all += bare(x.text); ends.push(all.length); }
      let at = 0; let k = 0;
      return (text) => {
        const s = bare(text); if (!s) return '';
        const i = all.indexOf(s, at); if (i < 0 || (s.length < 4 && i > at + 200)) return '';
        at = i + s.length; while (ends[k] <= i) k++;
        return shown[k].layer;
      };
    }

    /** The page's texts, those that stand on one line close together as one, each with its middle, its height and its own layer when the file has one. */
    async function textsOf(page, view, hgt, ownerOf = (_text) => '') {
      let got; try { got = await page.getTextContent(); } catch (_err) { return []; }
      const base = times([1, 0, 0, -1, 0, hgt], view.transform); const out = []; let last = null;
      for (const it of (got && got.items) || []) {
        if (!it || typeof it.str !== 'string' || !good(it.transform)) continue;
        const m = times(base, it.transform); const h = Math.hypot(m[2], m[3]); const l = Math.hypot(m[0], m[1]); if (!(h > 0.1) || !(l > 0)) continue;
        const u = [m[0] / l, m[1] / l]; const wide = Number(it.width) || 0; const a = [m[4], m[5]];
        if (!it.str.trim()) { if (last) last.gap = true; continue; }
        const own = ownerOf(it.str);
        if (last && last.own === own) {
          const x = (a[0] - last.b[0]) * u[0] + (a[1] - last.b[1]) * u[1]; const y = Math.abs((a[0] - last.b[0]) * u[1] - (a[1] - last.b[1]) * u[0]);
          if (Math.abs(u[0] * last.u[1] - u[1] * last.u[0]) < 0.01 && Math.abs(h - last.h) < 0.15 * h && y < 0.15 * h && x > -0.3 * h && x < 0.7 * h && last.text.length < 500) { last.text += (last.gap || x > 0.15 * h ? ' ' : '') + it.str; last.b = [a[0] + u[0] * wide, a[1] + u[1] * wide]; last.gap = false; continue; }
        }
        if (out.length >= 50000) break;
        last = { text: it.str, a, b: [a[0] + u[0] * wide, a[1] + u[1] * wide], u, h, own, gap: false }; out.push(last);
      }
      return out.map((x) => ({ text: x.text.replace(/\s+/g, ' ').trim(), h: x.h, own: x.own, c: [(x.a[0] + x.b[0]) / 2 - x.u[1] * 0.35 * x.h, (x.a[1] + x.b[1]) / 2 + x.u[0] * 0.35 * x.h] })).filter((x) => x.text);
    }

    /**
     * The scale a drawing says it has, on the paper the page has: *SKALA 1:50 (A1) 1:100 (A3)* gives 100 on an A3, and 1:50 for an A1
     * gives 100 when it is printed on an A3. `said` are the scales the page names, `own` the one that is the drawing's, or null when it
     * says none or several, and `named` what it calls a scale, with the paper it is for (-1 when it does not say).
     * @param {string[]} words @param {number[]} size the page in points @returns {{own: number|null, said: number[], named: Array<{n: number, paper: number}>}}
     */
    function scaleOf(words, size) {
      const long = Math.max(size[0], size[1]) / MM; const paper = PAPERS.findIndex((x) => Math.abs(x - long) <= 0.03 * x);
      const all = []; const text = feet.plain((words || []).slice(0, 50000).join(' \n ').slice(0, 2e6));
      const tokens = Array.from(text.matchAll(/(skala|scale|målestok+|mittakaava|massstab|maßstab|kvarði)|\bA([0-5])\b|(?<![\d:.,])1\s?:\s?(\d{1,3}(?:[ .]000)|\d{1,5})(?![\d:.,]*\d)/gi)).map((m) => ({ at: m.index || 0, end: (m.index || 0) + m[0].length, word: !!m[1], paper: m[2] ? Number(m[2]) : -1, n: m[3] ? Number(m[3].replace(/[ .]/g, '')) : 0 }))
        // 1/4" = 1'-0" can be nothing but a scale.
        .concat(feet.scales(text).map((x) => ({ at: x.at, end: x.end, word: false, paper: -1, n: x.n, sure: true }))).sort((a, b) => a.at - b.at);
      let word = -1; const before = tokens.findIndex((x) => x.paper >= 0) < tokens.findIndex((x) => x.n > 0) && tokens.some((x) => x.paper >= 0);
      tokens.forEach((x, i) => {
        if (x.word) word = x.end;
        if (!(x.n >= 1)) return;
        const near = [tokens[i - 1], tokens[i + 1]].map((y) => (y && y.paper >= 0 && Math.abs(y.at - x.at) < 14 ? y.paper : -1));
        all.push({ n: x.n, paper: before ? (near[0] >= 0 ? near[0] : near[1]) : near[1] >= 0 ? near[1] : near[0], named: !!(/** @type {any} */ (x).sure) || word >= 0 && x.at - word < 60 && !/\p{L}/u.test(text.slice(word, x.at).replace(/\bA[0-5]\b/gi, '')) });
      });
      const said = Array.from(new Set(all.map((x) => x.n))).sort((a, b) => a - b).slice(0, 12);
      const one = (list) => { const got = new Set(list); return got.size === 1 ? Array.from(got)[0] : null; };
      const here = all.filter((x) => x.paper === paper && paper >= 0);
      const named = all.filter((x) => x.named || x.paper >= 0).map((x) => ({ n: x.n, paper: x.paper }));
      if (here.length) return { own: one(here.map((x) => x.n)), said, named };
      const other = all.filter((x) => x.paper >= 0);
      if (paper >= 0 && other.length) { const n = one(other.map((x) => x.n * Math.pow(2, (paper - x.paper) / 2))); return { own: n ? Math.round(n / 5) * 5 || n : null, said, named }; }
      // A lone 1:50 beside a floor drain is a fall, not a scale: only what is called a scale is one.
      return { own: one(all.filter((x) => x.named).map((x) => x.n)), said, named };
    }

    /** A page's texts alone, without its lines. @param {any} page pdf.js' page @returns {Promise<Array<{text: string, h: number, c: number[]}>>} */
    const texts = (page) => { const view = page.getViewport({ scale: 1 }); return textsOf(page, view, view.height); };

    return { read, texts, scaleOf, GRAIN };
  });
})();
