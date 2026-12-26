// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's plans, sections and elevations as a CAD drawing in natural size (P-455): in millimetres or metres, not as sheets of paper
 * (viz/svg-dxf does those). viz/model-sheets draws each drawing as it does on its sheet, here into a context that writes DXF
 * (io/dxf-write): a layer per IFC class for what a plan cuts and others for what a section cuts of it (-SECTION), what is seen (-SEEN),
 * is hidden (-HIDDEN), lies above the cut (-ABOVE) and parts its layers of materials (-LAYERS), and layers for the rooms, the measures, the levels, the sections' and the details' marks, the texts
 * and the schedules. What a nearer element hides is cut away from the lines behind it, as the paper under each element
 * hides them on the sheet; the hatching of what is cut is one object per element, or per layer of its materials; a measure is a real
 * dimension; a part of a drawing (a detail) is cut at its edge. The first drawing
 * lies in the model's own coordinates, the others beside it a whole number of ten metres away, each with its name and scale under it. A schedule
 * is a table in the scale of the drawings, after them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-dxf', ['io/dxf-write', 'viz/svg-dxf', 'ui/i18n', 'data/drawings-apart'], (writer, svgDxf, i18n, apart) => {
    /** Between two drawings, and what their places are rounded to (metres). */
    const GAP = 5; const ROUND = 10;
    /** On the paper (mm): how far outside a face its border still hides, the shortest piece of a line kept, the squares lines are found by. */
    const EPS = 0.02; const SHORT = 0.02; const CELL = 10;
    /** The most hatching lines of a file; the most squares one line is filed under. */
    const MOST_HATCH = 60000; const MOST_CELLS = 3000;
    /** A text's height is that of its capitals, as in viz/svg-dxf. */
    const CAP = 0.7;
    /** The colour of a layer when the drawing itself says none: what is seen or above, the lines between layers and the hatching are grey, the rest the program's ink (7). */
    const greyLayer = (name) => (/(^|-)(SEEN|HIDDEN|ABOVE|LAYERS)$/.test(name) ? 8 : name === 'HATCH' ? 9 : 7);

    /** The parts of the segment a-b outside the triangle t (six numbers, any turn), its border counted as inside. @returns {number[][]|null} pairs of positions along it, or null when all of it is outside */
    function outsideTriangle(ax, ay, bx, by, t) {
      const turn = (t[2] - t[0]) * (t[5] - t[1]) - (t[4] - t[0]) * (t[3] - t[1]);
      if (Math.abs(turn) < 1e-9) return null;
      const side = turn > 0 ? 1 : -1;
      let lo = 0; let hi = 1;
      for (let i = 0; i < 6; i += 2) {
        const px = t[i]; const py = t[i + 1]; const ex = t[(i + 2) % 6] - px; const ey = t[(i + 3) % 6] - py;
        const l = Math.hypot(ex, ey) || 1;
        const da = (side * (ex * (ay - py) - ey * (ax - px))) / l + EPS; const db = (side * (ex * (by - py) - ey * (bx - px))) / l + EPS;
        if (da < 0 && db < 0) return null;
        if (da < 0) lo = Math.max(lo, da / (da - db)); else if (db < 0) hi = Math.min(hi, da / (da - db));
        if (lo >= hi) return null;
      }
      return [[0, lo], [hi, 1]];
    }
    /** Where the line a-b is inside rings (even-odd): sorted pairs of positions along it. @param {number[][][]} rings */
    function insideRings(ax, ay, bx, by, rings) {
      const at = [];
      const dx = bx - ax; const dy = by - ay;
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const p = ring[j]; const q = ring[i];
          const sp = dx * (p[1] - ay) - dy * (p[0] - ax); const sq = dx * (q[1] - ay) - dy * (q[0] - ax);
          if ((sp > 0) === (sq > 0)) continue;
          const f = sp / (sp - sq); const x = p[0] + f * (q[0] - p[0]); const y = p[1] + f * (q[1] - p[1]);
          at.push(Math.abs(dx) > Math.abs(dy) ? (x - ax) / dx : (y - ay) / dy);
        }
      }
      at.sort((a, b) => a - b);
      const out = [];
      for (let i = 0; i + 1 < at.length; i += 2) out.push([at[i], at[i + 1]]);
      return out;
    }

    /**
     * The arc that points in order along one lie on, all of them within `tol`: its centre, radius and angles, counter-clockwise. null for
     * another curve, a closed one or fewer than five points. @param {number[][]} pts @param {number} tol
     */
    function arcOf(pts, tol) {
      const n = pts.length; if (n < 5) return null;
      const p = pts[0]; const q = pts[n >> 1]; const r = pts[n - 1];
      const [bx, by, cx, cy] = [q[0] - p[0], q[1] - p[1], r[0] - p[0], r[1] - p[1]]; const d = 2 * (bx * cy - by * cx);
      const span = Math.max(Math.hypot(bx, by), Math.hypot(cx, cy));
      if (Math.abs(d) < 1e-3 * span * span) return null;  // as good as straight, or its ends meet
      const [b2, c2] = [bx * bx + by * by, cx * cx + cy * cy];
      const c = [p[0] + (cy * b2 - by * c2) / d, p[1] + (bx * c2 - cx * b2) / d]; const radius = Math.hypot(p[0] - c[0], p[1] - c[1]);
      const angle = (x) => Math.atan2(x[1] - c[1], x[0] - c[0]); let total = 0; const sign = Math.sign(d);
      for (let i = 0; i < n; i++) {
        if (Math.abs(Math.hypot(pts[i][0] - c[0], pts[i][1] - c[1]) - radius) > tol) return null;
        if (!i) continue;
        const turn = Math.atan2(Math.sin(angle(pts[i]) - angle(pts[i - 1])), Math.cos(angle(pts[i]) - angle(pts[i - 1])));
        if (turn * sign <= 0 || Math.abs(turn) > 0.6) return null;  // turns back, or so coarse that corners were meant
        total += Math.abs(turn);
      }
      if (total > 2 * Math.PI - 0.01) return null;
      return { c, r: radius, from: angle(sign > 0 ? p : r), to: angle(sign > 0 ? r : p) };
    }

    /**
     * A drawing context of what viz/model-sheets uses, on a paper of millimetres with y down, whose lines are kept until `finish`
     * writes them. @param {any} dxf io/dxf-write's drawing @param {(x: number, y: number) => number[]} place a point of the paper in the drawing
     * @param {number} mm a millimetre of the paper in the drawing's unit @param {number} scale the drawing's @param {{left: number}} hatchLeft
     */
    function contextOf(dxf, place, mm, scale, hatchLeft) {
      /** @type {Array<{a: number[], b: number[], look: any}|null>} the lines, with holes where a face has hidden one */
      const segs = []; const cells = new Map(); const large = [];
      const later = [];
      /** The part of the paper drawn in while `clipped` runs: [x0, y0, x1, y1]. @type {number[]|null} */
      let clip = null;
      let path = []; let m = [1, 0, 0, 1, 0, 0]; const saved = [];
      const at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      const cellsOf = (x0, y0, x1, y1) => {
        const a = Math.floor(x0 / CELL); const b = Math.floor(x1 / CELL); const c = Math.floor(y0 / CELL); const d = Math.floor(y1 / CELL);
        if ((b - a + 1) * (d - c + 1) > MOST_CELLS) return null;
        const out = []; for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) out.push(i * 1e6 + j);
        return out;
      };
      /** Where the line a-b runs within the clip: [from, to] along it, or null. */
      function within(a, b) {
        if (!clip) return [0, 1];
        let lo = 0; let hi = 1;
        for (const k of [0, 1]) {
          const d = b[k] - a[k];
          if (Math.abs(d) < 1e-9) { if (a[k] < clip[k] - 1e-6 || a[k] > clip[k + 2] + 1e-6) return null; continue; }
          const f = (clip[k] - a[k]) / d; const g = (clip[k + 2] - a[k]) / d;
          lo = Math.max(lo, Math.min(f, g)); hi = Math.min(hi, Math.max(f, g));
        }
        return hi > lo ? [lo, hi] : null;
      }
      const onLine = (a, b, f) => (f <= 0 ? a : f >= 1 ? b : [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
      const inClip = (p) => !clip || (p[0] >= clip[0] - 1e-6 && p[0] <= clip[2] + 1e-6 && p[1] >= clip[1] - 1e-6 && p[1] <= clip[3] + 1e-6);
      /** A line of a drawing: what of it lies in the clip. */
      function draw(a, b, look) { const w = within(a, b); if (w) keep(onLine(a, b, w[0]), onLine(a, b, w[1]), look); }
      function keep(a, b, look) {
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < SHORT) return;
        const n = segs.push({ a, b, look }) - 1;
        const list = cellsOf(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        if (!list) { large.push(n); return; }
        for (const k of list) { const c = cells.get(k); if (c) c.push(n); else cells.set(k, [n]); }
      }
      /** The kept lines that may meet a box, once each. */
      function near(x0, y0, x1, y1) {
        const list = cellsOf(x0, y0, x1, y1);
        const got = new Set(large);
        if (!list) segs.forEach((_s, n) => got.add(n)); else for (const k of list) for (const n of cells.get(k) || []) got.add(n);
        return got;
      }
      const boxOf = (points) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of points) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; };
      /** What lies under a face is hidden: each line there keeps its parts outside. @param {number[]} b the face's box @param {(s: any) => number[][]|null} outside */
      function hide(b, outside) {
        for (const n of near(b[0], b[1], b[2], b[3])) {
          const s = segs[n];
          if (!s || Math.max(s.a[0], s.b[0]) < b[0] || Math.min(s.a[0], s.b[0]) > b[2] || Math.max(s.a[1], s.b[1]) < b[1] || Math.min(s.a[1], s.b[1]) > b[3]) continue;
          const at = within(s.a, s.b);  // a face hides only within the part of the drawing it is drawn in
          const got = at && outside(s);
          if (!got) continue;
          const parts = at[0] <= 0 && at[1] >= 1 ? got : [[0, at[0]], ...got.map(([f, g]) => [Math.max(f, at[0]), Math.min(g, at[1])]), [at[1], 1]];
          segs[n] = null;
          for (const [f, g] of parts) if (g > f) keep(onLine(s.a, s.b, f), onLine(s.a, s.b, g), s.look);
        }
      }
      const lookOf = (paint) => {
        const name = String(ctx.layer || '0'); const index = svgDxf.colourOf(paint);
        dxf.layer(name, greyLayer(name));
        return { layer: name, colour: index === null || index === 7 ? undefined : index, dash: ctx.dash.map((v) => v * mm) };
      };
      /** @type {any} */
      const ctx = {
        layer: '0', layered: true, dash: [], lineWidth: 1, strokeStyle: '#000000', fillStyle: '#000000', lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textAlign: 'left', textBaseline: 'alphabetic',
        save() { saved.push([m.slice(), ctx.font, ctx.textAlign, ctx.textBaseline, ctx.strokeStyle, ctx.fillStyle, ctx.dash]); },
        restore() { const s = saved.pop(); if (s) [m, ctx.font, ctx.textAlign, ctx.textBaseline, ctx.strokeStyle, ctx.fillStyle, ctx.dash] = s; },
        translate(x, y) { const p = at(x, y); m[4] = p[0]; m[5] = p[1]; },
        rotate(a) { const c = Math.cos(a); const s = Math.sin(a); m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]]; },
        setLineDash(d) { ctx.dash = Array.from(d || []); },
        beginPath() { path = []; },
        moveTo(x, y) { path.push({ points: [at(x, y)], closed: false }); },
        lineTo(x, y) { if (!path.length) path.push({ points: [], closed: false }); path[path.length - 1].points.push(at(x, y)); },
        /** An arc as chords of a twelfth of a half turn, a whole turn closed. */
        arc(x, y, r, from, to) { const n = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 12) - 1e-9)); const whole = Math.abs(to - from) > 2 * Math.PI - 1e-6; for (let i = 0; i < n + (whole ? 0 : 1); i++) { const a = from + ((to - from) * i) / n; ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } if (whole) ctx.closePath(); },
        closePath() { if (path.length) path[path.length - 1].closed = true; },
        stroke() {
          const look = lookOf(ctx.strokeStyle);
          for (const p of path) {
            const pts = p.closed ? p.points.concat([p.points[0]]) : p.points;
            // A curve of many points stays one object; it is drawn after the faces, so nothing has to be cut out of it.
            if (pts.length > 4 && pts.every(inClip)) {
              const arc = p.closed ? null : arcOf(pts.map((q) => place(q[0], q[1])), 0.0005 * dxf.perMetre);
              if (arc) { later.push(() => dxf.arc(arc.c, arc.r, arc.from, arc.to, look)); continue; }
              later.push(() => dxf.polyline((p.closed ? p.points : pts).map((q) => place(q[0], q[1])), Object.assign({ closed: p.closed }, look))); continue;
            }
            for (let i = 0; i + 1 < pts.length; i++) draw(pts[i], pts[i + 1], look);
          }
        },
        fill() {
          const paint = ctx.fillStyle; const rings = path.filter((p) => p.points.length > 2).map((p) => p.points);
          if (!rings.length) return;
          if (svgDxf.colourOf(paint) !== null) {  // an ink: an arrow's head
            const look = Object.assign(lookOf(paint), { dash: [] });
            for (const r of rings) if (r.every(inClip)) later.push(() => (r.length === 3 ? dxf.solid(place(r[0][0], r[0][1]), place(r[1][0], r[1][1]), place(r[2][0], r[2][1]), look) : dxf.polyline(r.map((q) => place(q[0], q[1])), Object.assign({ closed: true }, look))));
            return;
          }
          // The paper: what it covers is hidden. Faces come as triangles, each hiding for itself; a cut as rings with their holes.
          if (rings.every((r) => r.length === 3)) for (const r of rings) { const t = [r[0][0], r[0][1], r[1][0], r[1][1], r[2][0], r[2][1]]; hide(boxOf(r), (s) => outsideTriangle(s.a[0], s.a[1], s.b[0], s.b[1], t)); }
          else {
            hide(boxOf(rings.flat()), (s) => {
              const inside = insideRings(s.a[0], s.a[1], s.b[0], s.b[1], rings).map(([f, g]) => [Math.max(0, f), Math.min(1, g)]).filter(([f, g]) => g - f > 1e-6);
              if (!inside.length) return null;
              const out = []; let from = 0;
              for (const [f, g] of inside) { if (f > from) out.push([from, f]); from = g; }
              if (from < 1) out.push([from, 1]);
              return out;
            });
          }
        },
        fillText(s, x, y) {
          const size = Number((/([\d.]+)px/.exec(ctx.font) || [])[1]) || 3; const p = at(x, y);
          if (!inClip(p)) return;
          const look = Object.assign(lookOf(ctx.fillStyle), { dash: undefined, height: size * CAP * mm, angle: (-Math.atan2(m[1], m[0]) * 180) / Math.PI,
            align: ctx.textAlign === 'center' ? 1 : ctx.textAlign === 'right' ? 2 : 0, valign: ctx.textBaseline === 'middle' ? 2 : ctx.textBaseline === 'bottom' ? 1 : ctx.textBaseline === 'top' ? 3 : 0 });
          later.push(() => dxf.text(place(p[0], p[1]), s, look));
        },
        measureText(s) { return { width: String(s).length * 0.55 * (Number((/([\d.]+)px/.exec(ctx.font) || [])[1]) || 3) }; },
        strokeRect(x, y, w, d) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + d); ctx.lineTo(x, y + d); ctx.closePath(); ctx.stroke(); },
        /** The paper under a text: in CAD the lines run on behind it. */
        fillRect() {},
        /** What `fn` draws, cut at a box of the paper. */
        clipped(box, fn) { const was = clip; clip = box; try { fn(); } finally { clip = was; } },
        /** The hatching of an area as one object: its lines as flat segments on the paper, in an ink (none for a white one), on a layer. `what` the material and its pattern. */
        hatch(lines, color, what = '', on = 'HATCH') {
          const cut = [];
          if (svgDxf.colourOf(color) === null) return;
          for (let i = 0; i + 3 < lines.length; i += 4) { const a = [lines[i], lines[i + 1]]; const b = [lines[i + 2], lines[i + 3]]; const w = within(a, b); if (w) cut.push([onLine(a, b, w[0]), onLine(a, b, w[1])]); }
          if (cut.length > hatchLeft.left) { hatchLeft.left = 0; return; }
          if (!cut.length) return;
          hatchLeft.left -= cut.length;
          ctx.layer = on; const { colour } = lookOf(color);
          later.push(() => dxf.group(() => { for (const [a, b] of cut) dxf.line(place(a[0], a[1]), place(b[0], b[1])); }, { layer: on, colour, values: [['Hatch', what]] }));
        },
        /** A measure between two points of the paper, its line from a to b: a dimension, its text `size` times the usual, `at` its middle when it does not stand over the line's. */
        dimension(p, q, a, b, words, size = 1, at = null) { later.push(() => dxf.dimension({ a: place(p[0], p[1]), b: place(q[0], q[1]), da: place(a[0], a[1]), db: place(b[0], b[1]), text: words, scale, size, layer: 'DIMENSIONS', ...(at ? { at: place(at[0], at[1]) } : {}) })); },
      };
      /** Writes what was drawn: the lines that are left, each once, then the rest in order. */
      function finish() {
        const seen = new Set(); let n = 0;
        for (const s of segs) {
          if (!s) continue;
          const a = place(s.a[0], s.a[1]); const b = place(s.b[0], s.b[1]);
          const ends = [a, b].map((p) => p.map((v) => Math.round(v * dxf.perMetre ** -1 * 1e4)).join(',')).sort();
          const key = s.look.layer + '|' + ends.join('|');
          if (seen.has(key)) continue;
          seen.add(key); dxf.line(a, b, s.look); n++;
        }
        for (const f of later) f();
        return n;
      }
      return { ctx, finish };
    }

    /**
     * Drawings as one DXF file in natural size.
     * @param {any[]} sheets viz/model-sheets' sheets (the options of viz/plan-sheet.build, with `label` the drawing's name)
     * @param {{units?: 'mm'|'m', name?: string}} [options] the unit (millimetres unless metres are asked for), the model's name
     * @returns {Promise<{bytes: Uint8Array, entities: number, layers: string[], drawings: Array<{label: string, scale: number, offset: number[]}>}>}
     */
    async function fromSheets(sheets, options = {}) {
      const units = options.units === 'm' ? 'm' : 'mm';
      const comments = [`${options.name || ''} - Dataspatium`];
      const dxf = writer.create({ unit: units, comments });
      const drawings = []; const left = { left: MOST_HATCH };
      const PT = 25.4 / 72; const SIZE = { status: 14, name: 12, head: 9, body: 8, small: 6.5, frame: 6 };
      const h = { PT, SIZE, LINE_THIN: 0.18, font: (size, bold = false) => `${bold ? 'bold ' : ''}${size * PT}px sans-serif` };
      let next = 0; let bottom = null;
      // A schedule has no scale of its own (its sheet is measured in millimetres): it follows the drawings, in the last one's. A profile has: the metres along it (P-1940).
      sheets = sheets.flatMap((o) => o.cells || [o]);  // several drawings on a sheet are as many here
      const isTable = (o) => o.site.scale === false; let last = 100;
      for (const o of sheets.filter((x) => !isTable(x)).concat(sheets.filter(isTable))) {
        const table = isTable(o); const profile = o.facts && o.facts.profile; const scale = profile ? profile.scale : table ? last : o.scale; if (!table) last = scale;
        const f = table ? o.site.focus.map((v) => (v * scale) / 1000) : o.site.focus;
        // Its place: the first where it is, the others after the one before, its lower edge level with the first's.
        const dx = drawings.length ? Math.ceil((next - f[0]) / ROUND) * ROUND : 0;
        const dy = bottom === null ? 0 : Math.round((bottom - f[1]) / ROUND) * ROUND;
        if (bottom === null) bottom = f[1];
        next = f[2] + dx + GAP;
        const perPaper = scale / 1000;  // metres of the model on a millimetre of the paper
        const place = (x, y) => [(x * perPaper + f[0] + dx) * dxf.perMetre, (f[3] - y * perPaper + dy) * dxf.perMetre];
        const toMm = (p) => [(p[0] - f[0]) / perPaper, (f[3] - p[1]) / perPaper];
        const mm = perPaper * dxf.perMetre;
        const { ctx, finish } = contextOf(dxf, place, mm, scale, left);
        dxf.layer('HATCH', greyLayer('HATCH'));
        o.site.draw(ctx, toMm, Object.assign({ frame: { x: 0, y: 0, w: (f[2] - f[0]) / perPaper, h: (f[3] - f[1]) / perPaper } }, h));
        finish();
        const under = toMm([f[0], f[1]]);
        dxf.text(place(under[0], under[1]), String(o.label || ''), { layer: 'TITLES', height: 5 * mm });
        dxf.text(place(under[0], under[1] + 5), [table ? '' : `1:${i18n.formatNumber(scale)}`, options.name].filter(Boolean).join('  '), { layer: 'TITLES', height: 2.5 * mm });
        drawings.push({ label: String(o.label || ''), scale, offset: [dx, dy] });
        comments.push(apart.comment([f[0] + dx, f[1] + dy, f[2] + dx, f[3] + dy], [dx, dy]));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const got = dxf.finish();
      return { bytes: got.bytes, entities: got.entities, layers: got.layers, drawings };
    }

    return { fromSheets, outsideTriangle, insideRings, arcOf };
  });
})();
