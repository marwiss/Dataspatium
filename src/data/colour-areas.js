// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas of a map that is told by its colours (P-1129): an older comprehensive plan's, whose legend says what each colour means. The
 * person points the colours out (data/op-digitise); here every pixel gets the legend's colour it is nearest to, what is drawn over the
 * colours (letters, roads, contours) is filled from what lies around it, and the pieces of one colour become areas with outlines.
 * Two neighbours have the same line between them, point for point. Nothing here touches a plan.
 *
 * `dataspatiumColourAreas` is a standalone function without outer references, run in a worker of its own. The picture comes as pixels, or
 * as a file that the worker decodes. How much of an area really has its colour is measured (`clear`), not how right it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {any} [hatcher] the kernel of data/scan-hatch */
  function dataspatiumColourAreas(hatcher) {
    'use strict';
    /** The longest side the areas are found at, in pixels, the most areas given, how far a pixel may be from a legend's colour, and how narrow a piece is a line, in cells. */
    const WORK = 2600; const MOST = 600; const FAR = 34; const THIN = 3.2;
    /** How unlike two colours are; a shade lighter or darker counts for less than another hue. */
    const apart = (a, b) => { const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const l = (d[0] + d[1] + d[2]) / 3; return Math.sqrt((d[0] - l) ** 2 + (d[1] - l) ** 2 + (d[2] - l) ** 2 + 0.8 * l * l); };

    /**
     * The paper's own colour: the most common one that is light and hardly coloured, else white. A pale colour of the legend is not the paper, and where hardly anything
     * else is that light the paper has yellowed more than that (P-1127). @param {any} rgba @param {number} n @param {number[][]} [known] the legend's colours
     */
    function paperOf(rgba, n, known) {
      const inks = (known || []).filter((c) => Math.max(...c) - Math.min(...c) > 12); let all = 0;
      const bins = new Map(); const step = Math.max(1, Math.floor(n / 400000));
      for (let p = 0; p < n; p += step) { const q = p * 4; if (rgba[q + 3] < 128) continue; const c = [rgba[q], rgba[q + 1], rgba[q + 2]]; all++; const spread = Math.max(...c) - Math.min(...c); if (Math.min(...c) < 190 || spread > (inks.length && c[0] >= c[1] && c[1] >= c[2] ? 60 : 34)) continue; const k = (c[0] >> 3) * 1024 + (c[1] >> 3) * 32 + (c[2] >> 3); const b = bins.get(k); if (b) { b[3]++; b[0] += c[0]; b[1] += c[1]; b[2] += c[2]; } else bins.set(k, [c[0], c[1], c[2], 1]); }
      const list = Array.from(bins.values()).map((b) => ({ c: [b[0] / b[3], b[1] / b[3], b[2] / b[3]], n: b[3] })).filter((b) => inks.every((i) => apart(i, b.c) > 8)).sort((a, b) => b.n - a.n);
      const light = list.find((b) => Math.max(...b.c) - Math.min(...b.c) <= 34); const best = light && (light.n >= 0.02 * all || light === list[0]) ? light : list[0];
      return best ? best.c : [255, 255, 255];
    }
    /**
     * Paper that has yellowed (P-1442): a warm light colour that a tenth of the sheet has beside the paper found, often the white around a scan, and that is
     * unlike every colour pointed out in the legend. Null when there is none. @param {number[][]} known the paper and the legend's colours
     */
    function agedOf(rgba, n, known) {
      const bins = new Map(); const step = Math.max(1, Math.floor(n / 400000)); let all = 0;
      for (let p = 0; p < n; p += step) { const q = p * 4; if (rgba[q + 3] < 128) continue; all++; const [r, g, b] = [rgba[q], rgba[q + 1], rgba[q + 2]]; if (r < 200 || b < 140 || g > r + 4 || b > g + 4 || r - b > 80) continue; const k = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3); const c = bins.get(k); if (c) { c[3]++; c[0] += r; c[1] += g; c[2] += b; } else bins.set(k, [r, g, b, 1]); }
      const list = Array.from(bins.values()).map((b) => ({ c: [b[0] / b[3], b[1] / b[3], b[2] / b[3]], n: b[3] })).sort((a, b) => b.n - a.n).filter((b) => apart(b.c, known[0]) > 6);
      if (!list.length) return null; const like = list.filter((b) => apart(b.c, list[0].c) < 14); const sum = like.reduce((s, b) => s + b.n, 0); if (sum < 0.1 * all) return null;
      const c = [0, 1, 2].map((i) => like.reduce((s, b) => s + b.c[i] * b.n, 0) / sum); return known.slice(1).every((k) => apart(c, k) > 24) ? c : null;
    }
    /**
     * Each cell's class: 0 the paper, 1 and on the legend's colours, 255 what is none of them. A cell is k × k pixels and has the class most of
     * them have, whatever is drawn over them; `over` has the pixels known to be drawn over them, a hatching.
     */
    function classed(rgba, w, h, colours, k, W, H, over) {
      const of = new Uint8Array(1 << 18).fill(254);
      const find = (key) => { const c = [((key >> 12) << 2) + 2, (((key >> 6) & 63) << 2) + 2, ((key & 63) << 2) + 2]; let best = 255; let d = FAR; for (let i = 0; i < colours.length; i++) { const e = apart(c, colours[i]); if (e < d) { d = e; best = i; } } of[key] = best; return best; };
      const cls = new Uint8Array(W * H).fill(255); const n = new Int32Array(colours.length);
      for (let Y = 0, P = 0; Y < H; Y++) for (let X = 0; X < W; X++, P++) {
        n.fill(0); let best = 255; let most = 0;
        for (let y = Y * k; y < Math.min(h, (Y + 1) * k); y++) for (let x = X * k; x < Math.min(w, (X + 1) * k); x++) {
          const q = (y * w + x) * 4; let c = 0; if (over && over[y * w + x]) continue;
          // What the picture does not cover is as good as paper.
          if (rgba[q + 3] >= 128) { const key = (rgba[q] >> 2) * 4096 + (rgba[q + 1] >> 2) * 64 + (rgba[q + 2] >> 2); c = of[key]; if (c === 254) c = find(key); }
          if (c !== 255 && ++n[c] > most) { most = n[c]; best = c; }
        }
        cls[P] = best;
      }
      return cls;
    }
    /** How many of the cells within `r` of each cell, both ways, `is` says yes to, as a share of them: (x, y) => 0..1. */
    function shares(is, W, H, r) {
      const V = W + 1; const sum = new Int32Array(V * (H + 1));
      for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) { if (is(y * W + x)) row++; sum[(y + 1) * V + x + 1] = sum[y * V + x + 1] + row; }
      return (x, y) => { const [w, n, e, s] = [Math.max(0, x - r), Math.max(0, y - r), Math.min(W, x + r + 1), Math.min(H, y + r + 1)]; return (sum[s * V + e] - sum[n * V + e] - sum[s * V + w] + sum[n * V + w]) / ((e - w) * (s - n)); };
    }
    /**
     * A wide surface in a colour that nobody pointed out is no drawing over the colours beside it (P-1417): where four cells in five of a square are in no class
     * they are no area, out to the surface's edge, so that the neighbours do not grow into it and a railway through it in a legend's colour stays a line.
     */
    function unknown(cls, W, H, reach) {
      const r = 2 * reach; const share = shares((p) => cls[p] === 255, W, H, r); const wide = new Uint8Array(W * H); let any = false;
      for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if (cls[p] === 255 && share(x, y) >= 0.8) { wide[p] = 1; any = true; }
      if (!any) return;
      const near = shares((p) => wide[p] === 1, W, H, Math.round(0.8 * r));
      for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if (cls[p] === 255 && near(x, y) > 0) cls[p] = 0;
    }
    /**
     * Where two colours meet on a blurred or compressed scan they blend into a third, which may be another of the legend (P-1127). A cell with more than two
     * cells of other classes for three of its own, two cells out, is therefore in no class yet: it gets the nearest one's when what is drawn over the colours is filled.
     */
    function unseamed(cls, W, H) {
      const out = cls.slice();
      for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
        const P = y * W + x; const own = cls[P]; if (own === 255 || (cls[P - 2] === own && cls[P + 2] === own && cls[P - 2 * W] === own && cls[P + 2 * W] === own)) continue;
        let same = 0; let other = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const c = cls[P + b * W + a]; if (c === own) same++; else if (c !== 255) other++; }
        if (3 * other > 2 * same) out[P] = 255;
      }
      return out;
    }
    /** What is drawn over the colours gets the class of the nearest cell that has one, at most `reach` cells away; the rest is no area. */
    function filled(cls, W, H, reach) {
      let ring = []; const N = W * H; const out = cls.slice(); unknown(out, W, H, reach);
      const around = (P, fn) => { const x = P % W; if (x) fn(P - 1); if (x < W - 1) fn(P + 1); if (P >= W) fn(P - W); if (P < N - W) fn(P + W); };
      for (let P = 0; P < N; P++) if (out[P] !== 255) { let edge = false; around(P, (q) => { if (out[q] === 255) edge = true; }); if (edge) ring.push(P); }
      for (let i = 0; i < reach && ring.length; i++) { const next = []; for (const P of ring) around(P, (q) => { if (out[q] === 255) { out[q] = out[P]; next.push(q); } }); ring = next; }
      for (let P = 0; P < N; P++) if (out[P] === 255) out[P] = 0;
      return out;
    }
    /** A cell unlike most of the eight around it is as they are: grain, and the seams where two colours blend into a third. */
    function smoothed(cls, W, H) {
      for (let turn = 0; turn < 2; turn++) {
        const was = cls.slice(); const n = new Uint8Array(256);
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          const P = y * W + x; const own = was[P]; if (was[P - 1] === own && was[P + 1] === own && was[P - W] === own && was[P + W] === own) continue;
          let best = own; let most = 0; const all = [P - W - 1, P - W, P - W + 1, P - 1, P + 1, P + W - 1, P + W, P + W + 1];
          for (const q of all) if (++n[was[q]] > most) { most = n[was[q]]; best = was[q]; }
          for (const q of all) n[was[q]] = 0;
          if (most >= 5) cls[P] = best;
        }
      }
    }
    /** The pieces of one class: a number from 1 for each cell, and for each piece its class, its size and what it borders on. */
    function pieces(cls, W, H) {
      const N = W * H; const label = new Int32Array(N); const list = [null]; const queue = new Int32Array(N);
      for (let s = 0; s < N; s++) {
        if (label[s]) continue; const id = list.length; const c = cls[s]; let head = 0; let tail = 0; queue[tail++] = s; label[s] = id;
        while (head < tail) { const p = queue[head++]; const x = p % W; if (x && !label[p - 1] && cls[p - 1] === c) { label[p - 1] = id; queue[tail++] = p - 1; } if (x < W - 1 && !label[p + 1] && cls[p + 1] === c) { label[p + 1] = id; queue[tail++] = p + 1; } if (p >= W && !label[p - W] && cls[p - W] === c) { label[p - W] = id; queue[tail++] = p - W; } if (p < N - W && !label[p + W] && cls[p + W] === c) { label[p + W] = id; queue[tail++] = p + W; } }
        list.push({ cls: c, n: tail, edge: 0, next: new Map() });
      }
      const meet = (a, b) => { list[a].edge++; list[b].edge++; const m = list[a].next; m.set(b, (m.get(b) || 0) + 1); const o = list[b].next; o.set(a, (o.get(a) || 0) + 1); };
      for (let p = 0; p < N; p++) { if (p % W < W - 1 && label[p] !== label[p + 1]) meet(label[p], label[p + 1]); if (p < N - W && label[p] !== label[p + W]) meet(label[p], label[p + W]); }
      return { label, list };
    }
    /** Too small to be an area, or a line: a railway or a river in a colour of its own, narrower than THIN cells all along. */
    const slight = (p, least) => p.n < least || 2 * p.n < THIN * p.edge;
    /** Pieces that are no areas go with the neighbour they border on most, until none is left. */
    function gathered(cls, W, H, least) {
      for (let turn = 0; ; turn++) {
        const { label, list } = pieces(cls, W, H); const to = new Int32Array(list.length).fill(-1); let any = false;
        for (const i of list.map((_p, j) => j).filter((j) => j && slight(list[j], least)).sort((a, b) => list[a].n - list[b].n)) {
          let best = 0; let most = 0; for (const [j, n] of list[i].next) if (to[j] < 0 && (!slight(list[j], least) || list[j].n > list[i].n) && n > most) { most = n; best = j; }
          if (best) { to[i] = list[best].cls; any = true; }
        }
        if (!any || turn > 5) return { label, list };
        for (let p = 0; p < cls.length; p++) if (to[label[p]] >= 0) cls[p] = to[label[p]];
      }
    }

    // ---- outlines ------------------------------------------------------------------------------------------------------
    /** The points of a run that are kept: those furthest from the line between the ones before and after, while they are off it by more than `tol`. */
    function kept(pts, tol) {
      const keep = new Uint8Array(pts.length); keep[0] = 1; keep[pts.length - 1] = 1; const work = [[0, pts.length - 1]];
      while (work.length) {
        const [a, b] = /** @type {number[]} */ (work.pop()); const [p, q] = [pts[a], pts[b]]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); let far = tol; let at = -1;
        for (let i = a + 1; i < b; i++) { const d = l < 1e-9 ? Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]) : Math.abs((q[0] - p[0]) * (pts[i][1] - p[1]) - (q[1] - p[1]) * (pts[i][0] - p[0])) / l; if (d > far) { far = d; at = i; } }
        if (at > 0) { keep[at] = 1; work.push([a, at], [at, b]); }
      }
      return pts.filter((_p, i) => keep[i]);
    }
    const areaOf = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const [p, q] = [r[i], r[(i + 1) % r.length]]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
    /** The lines between the pieces from where three meet to where three meet, each made simpler once for both its sides, and the rings of them. */
    function outlined(label, W, H, wanted, tol) {
      const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? label[y * W + x] : 0); const V = W + 1; const goes = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      const sides = (x, y, d) => (d === 0 ? [at(x, y - 1), at(x, y)] : d === 1 ? [at(x, y), at(x - 1, y)] : d === 2 ? [at(x - 1, y), at(x - 1, y - 1)] : [at(x - 1, y - 1), at(x, y - 1)]);
      const edge = (x, y, d) => { const s = sides(x, y, d); return s[0] !== s[1]; }; const degree = (x, y) => (edge(x, y, 0) ? 1 : 0) + (edge(x, y, 1) ? 1 : 0) + (edge(x, y, 2) ? 1 : 0) + (edge(x, y, 3) ? 1 : 0);
      const used = new Uint8Array(V * (H + 1)); const arcs = []; const starts = new Map();
      const walk = (x, y, d) => {
        const [left, right] = sides(x, y, d); const from = y * V + x; const pts = [[x, y]]; const first = d; let last = d;
        for (;;) {
          used[y * V + x] |= 1 << d; x += goes[d][0]; y += goes[d][1]; used[y * V + x] |= 1 << ((d + 2) % 4); pts.push([x, y]); last = d;
          if (y * V + x === from || degree(x, y) !== 2) break;
          for (const e of [d, (d + 1) % 4, (d + 3) % 4]) if (edge(x, y, e)) { d = e; break; }
        }
        const to = y * V + x; const loop = to === from; let line = pts;
        // The stairs of the pixels: the middles of the steps are nearer the line that was drawn than their corners.
        if (pts.length > 3) { line = [pts[0]]; for (let i = 0; i + 1 < pts.length; i++) line.push([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]); line.push(pts[pts.length - 1]); }
        if (loop) { let far = 0; for (let i = 1; i < line.length; i++) if (Math.hypot(line[i][0] - line[0][0], line[i][1] - line[0][1]) > Math.hypot(line[far][0] - line[0][0], line[far][1] - line[0][1])) far = i; line = kept(line.slice(0, far + 1), tol).concat(kept(line.slice(far), tol).slice(1)); if (line.length < 4) line = pts; } else line = kept(line, tol);
        const i = arcs.length; arcs.push({ line, left, right, to, from, first, last }); starts.set(from * 4 + first, [i, 1]); starts.set(to * 4 + (last + 2) % 4, [i, -1]);
      };
      for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) if (degree(x, y) > 2) for (let d = 0; d < 4; d++) if (edge(x, y, d) && !(used[y * V + x] & (1 << d))) walk(x, y, d);
      for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) if (edge(x, y, 0) && !(used[y * V + x] & 1)) walk(x, y, 0);
      const rings = new Map(); const done = new Set();
      arcs.forEach((arc, n) => { for (const way of [1, -1]) {
        const own = way > 0 ? arc.right : arc.left; if (!wanted.has(own) || done.has(n * 2 + (way > 0 ? 0 : 1))) continue; const ring = []; let [j, w] = [n, way];
        for (;;) {
          const key = j * 2 + (w > 0 ? 0 : 1); if (done.has(key)) break; done.add(key); const a = arcs[j]; const pts = w > 0 ? a.line : a.line.slice().reverse(); for (let i = 0; i + 1 < pts.length; i++) ring.push(pts[i]);
          const node = w > 0 ? a.to : a.from; const dir = w > 0 ? a.last : (a.first + 2) % 4; let next = null;
          // The sharpest turn to the right first: where two corners of an area touch, its rings stay apart.
          for (const e of [(dir + 1) % 4, dir, (dir + 3) % 4]) { const s = starts.get(node * 4 + e); if (s && (s[1] > 0 ? arcs[s[0]].right : arcs[s[0]].left) === own) { next = s; break; } }
          if (!next) break; [j, w] = next;
        }
        if (ring.length > 2) { if (rings.has(own)) rings.get(own).push(ring); else rings.set(own, [ring]); }
      } });
      return rings;
    }

    /**
     * The hatched rows of the legend found in the picture (P-1279): each row's lines by their colour, direction and distance, and the body they fill. A hatching
     * lies over the colours, so its areas are found by themselves, and its lines are left out where the colours are read.
     */
    function hatchings(rgba, w, h, rows, colours) {
      const over = new Uint8Array(w * h); const of = new Map();
      const layers = rows.map((r) => {
        const key = r.colour.join(); let mask = of.get(key);
        if (!mask) {
          const known = new Uint8Array(1 << 18); const others = colours.concat([r.hatch.ground]).filter((c) => apart(c, r.colour) > 12); mask = new Uint8Array(w * h); of.set(key, mask);
          for (let p = 0; p < mask.length; p++) { const q = p * 4; if (rgba[q + 3] < 128) continue; const i = (rgba[q] >> 2) * 4096 + (rgba[q + 1] >> 2) * 64 + (rgba[q + 2] >> 2); if (!known[i]) { const c = [rgba[q], rgba[q + 1], rgba[q + 2]]; const d = apart(c, r.colour); known[i] = d < 110 && others.every((x) => apart(x, c) > d) ? 2 : 1; } if (known[i] === 2) mask[p] = 1; }
        }
        const other = r.hatch.across; const found = (f, across) => hatcher.find(mask, w, h, { mm: f.gap / 1.5, angle: f.angle, gap: f.gap, across }); const got = found(r.hatch, other ? other.angle : undefined); const on = new Uint8Array(w * h);
        if (!other) { for (let p = 0; p < on.length; p++) { if (got.lines[p]) over[p] = 1; if (got.lines[p] || got.cover[p]) on[p] = 1; } return { row: r, on }; }
        // Hatched both ways: where both are, without the holes where the lines cross.
        const more = found(other, r.hatch.angle); const [a, b] = [[got, r.hatch.gap], [more, other.gap]].map(([x, gap]) => hatcher.closed(x.lines.map((v, p) => (v || x.cover[p] ? 1 : 0)), w, h, 0.7 * gap));
        for (let p = 0; p < on.length; p++) if (a[p] && b[p]) { on[p] = 1; if (mask[p]) over[p] = 1; }
        return { row: r, on };
      });
      // Where the same lines are crossed by others is no area of those that go one way only.
      for (const x of layers) if (!x.row.hatch.across) for (const y of layers) if (y.row.hatch.across && apart(x.row.colour, y.row.colour) < 40) for (let p = 0; p < x.on.length; p++) if (y.on[p]) x.on[p] = 0;
      return { over, layers };
    }
    /** A hatching's areas on the smaller grid, numbered; an area of the colours that is hatched nearly all over is hatched to its own edge. */
    function hatchPieces(layer, w, h, k, W, H, least, frame, label, list) {
      const cells = new Uint8Array(W * H); for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) if (layer.on[p]) cells[Math.floor(y / k) * W + Math.floor(x / k)] = 1;
      const body = hatcher.closed(cells, W, H, Math.max(2, 0.9 * layer.row.hatch.gap / k)); const held = new Int32Array(list.length); for (let p = 0; p < body.length; p++) if (body[p]) held[label[p]]++;
      for (let p = 0; p < body.length; p++) { const l = label[p]; if (!body[p] && list[l].cls > 0 && held[l] > 0.85 * list[l].n) body[p] = 1; if (frame) { const x = p % W + 0.5; const y = (p - p % W) / W + 0.5; if (x < frame[0] || y < frame[1] || x > frame[2] || y > frame[3]) body[p] = 0; } }
      const got = gathered(body, W, H, least); const clear = new Int32Array(got.list.length); for (let p = 0; p < cells.length; p++) if (cells[p]) clear[got.label[p]]++;
      return Object.assign(got, { clear });
    }

    /**
     * @param {{rgba: Uint8ClampedArray|Uint8Array, width: number, height: number, legend: Array<{id: string, colour: number[], at?: number[], skip?: boolean, hatch?: {angle: number, gap: number, ground: number[], across?: {angle: number, gap: number}}}>, least?: number, reach?: number, frame?: number[]|null}} o
     *   legend: the colours with where in the picture they were pointed out; skip: a colour that is no area of the plan; hatch: the row is lines
     *   in its colour that slant by `angle` degrees with `gap` pixels between them; least: the smallest area, reach: the widest thing
     *   drawn over the colours that is filled, both in the picture's pixels; frame: the map's own part of the picture [left, top, right, bottom], what lies outside is no area
     * @returns {{areas: Array<{row: string, rings: number[][][], area: number, clear: number}>, cut: number}} areas: the largest first; cut: how many more there were
     */
    function areas(o) {
      const { rgba, width: w, height: h } = o; if (!(w > 8 && h > 8) || rgba.length < w * h * 4) throw new Error('empty');
      const k = Math.max(1, Math.ceil(Math.max(w, h) / WORK)); const W = Math.ceil(w / k); const H = Math.ceil(h / k); const paper = paperOf(rgba, w * h, o.legend.filter((r) => !r.hatch).map((r) => r.colour));
      const rows = o.legend.filter((r) => !r.hatch && apart(r.colour, paper) > 6).slice(0, 250); const own0 = [paper].concat(rows.map((r) => r.colour));
      const aged = agedOf(rgba, w * h, own0.concat(o.legend.map((r) => r.colour))); const all0 = aged ? own0.concat([aged]) : own0;
      const hatched = hatcher && o.legend.some((r) => r.hatch) ? hatchings(rgba, w, h, o.legend.filter((r) => r.hatch).slice(0, 40), all0) : null; const raw = classed(rgba, w, h, all0, k, W, H, hatched && hatched.over); if (aged) for (let p = 0; p < raw.length; p++) if (raw[p] === own0.length) raw[p] = 0;
      const reach = Math.max(2, Math.round((o.reach || Math.max(w, h) / 150) / k)); const cls = filled(unseamed(raw, W, H), W, H, reach); smoothed(cls, W, H);
      if (o.frame) { const f = o.frame.map((v) => v / k); for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if (x + 0.5 < f[0] || y + 0.5 < f[1] || x + 0.5 > f[2] || y + 0.5 > f[3]) cls[p] = 0; }
      const least = Math.max(9, Math.round((o.least || (Math.max(w, h) / 160) ** 2) / (k * k))); const { label, list } = gathered(cls, W, H, least);
      // The legend's own squares are no areas of the plan, nor those between them or next to them that were not pointed out.
      const legend = new Set(rows.filter((r) => r.at).map((r) => label[Math.min(H - 1, Math.max(0, Math.floor(/** @type {number[]} */ (r.at)[1] / k))) * W + Math.min(W - 1, Math.max(0, Math.floor(/** @type {number[]} */ (r.at)[0] / k)))]));
      const squares = Array.from(legend).filter((i) => i && list[i].cls > 0 && list[i].n < 0.02 * W * H); let box = [Infinity, Infinity, -Infinity, -Infinity]; const own = new Set(squares); const large = Math.max(0, ...squares.map((i) => list[i].n));
      if (squares.length > 1) {
        const each = new Map(squares.map((i) => [i, [Infinity, Infinity, -Infinity, -Infinity]]));
        for (let p = 0; p < label.length; p++) { const b = each.get(label[p]); if (!b) continue; const x = p % W; const y = (p - x) / W; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
        const all = Array.from(each.values()); const row = 1.5 * Math.max(...all.map((b) => Math.min(b[2] - b[0], b[3] - b[1]) + 1));
        box = [Math.min(...all.map((b) => b[0])) - row, Math.min(...all.map((b) => b[1])) - row, Math.max(...all.map((b) => b[2])) + row, Math.max(...all.map((b) => b[3])) + row].map((v, i) => Math.round(Math.max(0, Math.min(i % 2 ? H - 1 : W - 1, v))));
        const inside = new Int32Array(list.length); for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) inside[label[y * W + x]]++;
        list.forEach((q, i) => { if (q && q.n <= 1.5 * large && inside[i] >= 0.9 * q.n) own.add(i); });
      }
      const all = list.map((_p, i) => i).filter((i) => i && list[i].cls > 0 && list[i].n >= least && !rows[list[i].cls - 1].skip && !own.has(i)).sort((a, b) => list[b].n - list[a].n);
      const some = all.slice(0, MOST); const clear = new Int32Array(list.length); for (let p = 0; p < raw.length; p++) if (raw[p] === list[label[p]].cls) clear[label[p]]++;
      const rings = outlined(label, W, H, new Set(some), 1.1);
      // A piece that hardly has the colour at all is a drawing in other colours: a logo, a picture beside the map.
      const out = some.filter((i) => clear[i] >= 0.1 * list[i].n).map((i) => {
        const r = (rings.get(i) || []).map((ring) => ({ ring, a: areaOf(ring) })).filter((x) => Math.abs(x.a) >= 1).sort((a, b) => Math.abs(b.a) - Math.abs(a.a));
        return { row: rows[list[i].cls - 1].id, rings: r.map((x) => x.ring.map((p) => [Math.min(w, p[0] * k), Math.min(h, p[1] * k)])), area: list[i].n * k * k, clear: Math.round(100 * clear[i] / list[i].n) / 100 };
      }).filter((a) => a.rings.length);
      let cut = all.length - some.length;
      for (const layer of hatched ? hatched.layers : []) {
        if (layer.row.skip) continue; const got = hatchPieces(layer, w, h, k, W, H, least, o.frame ? o.frame.map((v) => v / k) : null, label, list);
        const boxes = o.legend.filter((r) => r.at).map((r) => got.label[Math.min(H - 1, Math.max(0, Math.floor(/** @type {number[]} */ (r.at)[1] / k))) * W + Math.min(W - 1, Math.max(0, Math.floor(/** @type {number[]} */ (r.at)[0] / k)))]); const inside = new Int32Array(got.list.length); if (squares.length > 1) for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) inside[got.label[y * W + x]]++;
        const mine = got.list.map((_p, i) => i).filter((i) => i && got.list[i].cls === 1 && got.list[i].n >= least && !(boxes.includes(i) && got.list[i].n < 0.02 * W * H) && inside[i] < 0.9 * got.list[i].n).sort((a, b) => got.list[b].n - got.list[a].n); const few = mine.slice(0, MOST); cut += mine.length - few.length; const lines = outlined(got.label, W, H, new Set(few), 1.6);
        for (const i of few) { const r = (lines.get(i) || []).map((ring) => ({ ring, a: areaOf(ring) })).filter((x) => Math.abs(x.a) >= 1).sort((a, b) => Math.abs(b.a) - Math.abs(a.a)); if (r.length) out.push({ row: layer.row.id, rings: r.map((x) => hatcher.cornered(hatcher.untoothed(x.ring, layer.row.hatch.angle, layer.row.hatch.gap / k), 2.6 * layer.row.hatch.gap / k, layer.row.hatch.angle).map((p) => [Math.max(0, Math.min(w, p[0] * k)), Math.max(0, Math.min(h, p[1] * k))])), area: got.list[i].n * k * k, clear: Math.round(100 * got.clear[i] / got.list[i].n) / 100 }); }
      }
      return { areas: hatched ? out.sort((a, b) => b.area - a.area) : out, cut };
    }

    /**
     * What colour was pointed out: the one most of a small square has, and how much of the square has it.
     * @param {Uint8ClampedArray|Uint8Array} rgba @param {number} n the pixels @returns {{colour: number[], share: number}}
     */
    function colourOf(rgba, n) {
      const px = []; for (let p = 0; p < n; p++) if (rgba[p * 4 + 3] >= 128) px.push([rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]]);
      let best = /** @type {number[][]} */ ([]); for (const c of px) { const like = px.filter((d) => apart(c, d) < 10); if (like.length > best.length) best = like; }
      return best.length ? { colour: [0, 1, 2].map((i) => Math.round(best.reduce((s, c) => s + c[i], 0) / best.length)), share: best.length / px.length } : { colour: [255, 255, 255], share: 0 };
    }
    return { areas, colourOf, paperOf, apart };
  }

  /** What the worker does with a message: the picture decoded there when it comes as a file. */
  function dataspatiumColourWork(kernel, post) {
    return async function (ev) {
      try {
        const o = ev.data;
        if (o.blob) {
          if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') { post({ ok: false, error: 'nocanvas' }); return; }
          const image = await createImageBitmap(o.blob); const c = new OffscreenCanvas(image.width, image.height); const g = /** @type {any} */ (c.getContext('2d', { willReadFrequently: true })); g.drawImage(image, 0, 0); image.close();
          o.width = c.width; o.height = c.height; o.rgba = g.getImageData(0, 0, c.width, c.height).data;
        }
        post({ ok: true, result: Object.assign(kernel.areas(o), { width: o.width, height: o.height }) });
      } catch (err) { post({ ok: false, error: String((err && err.message) || err) }); }
    };
  }

  D.define('data/colour-areas', ['data/scan-hatch'], (scanHatch) => {
    /** @param {any} message as `areas` takes, or with `blob` for the pixels @param {AbortSignal} [signal] @returns {Promise<any>} */
    function once(message, signal) {
      return new Promise((resolve, reject) => {
        const stopped = () => new DOMException('stopped', 'AbortError');
        if (signal && signal.aborted) { reject(stopped()); return; }
        const source = `${scanHatch.kernel.toString()}\n${dataspatiumColourAreas.toString()}\n${dataspatiumColourWork.toString()}\nself.onmessage = dataspatiumColourWork(dataspatiumColourAreas(dataspatiumHatch()), function (m) { self.postMessage(m); });`;
        const worker = D.workers.create({ namespace: 'colour-areas', source, name: 'colour-areas', net: 'none' });
        const end = (fn, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); fn(value); };
        const stop = () => end(reject, stopped());
        if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = (ev) => { const m = ev.data; if (!m || m.ok === undefined) return; if (m.ok) end(resolve, m.result); else end(reject, new Error(m.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(message, message.rgba ? [message.rgba.buffer] : []);
      });
    }
    /** The areas of a picture, in a worker. @param {any} message @param {AbortSignal} [signal] @returns {Promise<{areas: any[], cut: number, width: number, height: number}>} */
    async function run(message, signal) {
      try { return await once(message, signal); } catch (err) {
        if (!message.blob || !/nocanvas/.test(String(err && err.message))) throw err;
        // A browser whose workers have no canvas: the page decodes the picture.
        const image = await createImageBitmap(message.blob); const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.drawImage(image, 0, 0); image.close();
        return once(Object.assign({}, message, { blob: undefined, width: c.width, height: c.height, rgba: g.getImageData(0, 0, c.width, c.height).data }), signal);
      }
    }
    const kernel = () => dataspatiumColourAreas(scanHatch.kernel()); const own = kernel();
    /** The sides of the squares a colour and a hatching are read from, in pixels, and how much of one colour there is where no hatching can be. */
    const SQUARE = 15; const WIDE = 73; const PURE = 0.97;
    /** A square with each pixel as the mean of the nine round it, one pixel smaller on every side: without the grain of a scanner. @param {any} px @param {number} side the side of the result */
    function evened(px, side) {
      const out = new Uint8ClampedArray(side * side * 4); const w = side + 2;
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (let k = 0; k < 4; k++) { let sum = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += px[((y + j) * w + x + i) * 4 + k]; out[(y * side + x) * 4 + k] = sum / 9; }
      return out;
    }
    /**
     * What was pointed out: a colour, or a hatching with its lines. A hatching has its lines round the place itself: grain on a scanned sheet and the boxes over and
     * under in a legend look like one from afar (P-1127). @param {(side: number) => any} square the pixels of a square around the place, or a promise of them
     * @returns {Promise<{colour: number[], share: number, hatch: any|null}>}
     */
    async function pointed(square) {
      const got = own.colourOf(await square(SQUARE), SQUARE * SQUARE); const pale = Math.min(...got.colour) > 215 && Math.max(...got.colour) - Math.min(...got.colour) < 30; if (got.share >= PURE && !pale) return Object.assign(got, { hatch: null });
      const even = own.colourOf(evened(await square(SQUARE + 2), SQUARE), SQUARE * SQUARE); const grain = even.share >= PURE && !pale;
      const f = scanHatch.legendOf(await square(WIDE), WIDE, own.apart); if (!f || (grain && f.gap > 6)) return Object.assign(grain ? even : got, { hatch: null });
      const side = 2 * Math.min(36, Math.ceil(f.gap)) + 1; const px = await square(side); let on = 0; for (let p = 0; p < side * side; p++) { const c = [px[p * 4], px[p * 4 + 1], px[p * 4 + 2]]; if (own.apart(c, f.line) < Math.min(40, own.apart(c, f.ground))) on++; }
      return Object.assign(got, { hatch: on >= 0.05 * side * side ? f : null });
    }
    return { run, pointed, colourOf: own.colourOf, apart: own.apart, hatchOf: (/** @type {any} */ rgba, /** @type {number} */ side) => scanHatch.legendOf(rgba, side, own.apart), kernel };
  });
})();
