// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas of an older plan's map sheet found by machine (P-1057), as proposals: what lines and colours divide the sheet into, each
 * with its outline, its colour, how much of its outline is really drawn and whether it has dots (prickmark), crosses (korsmark) or is
 * hatched (data/scan-hatch: the slanted lines are taken out first, or they would cut the area into strips). What is hatched without a
 * line of its own round it, a part of an area or a piece across several, is a proposal too (`part`), as far as the slanted lines go.
 * Nothing here touches a plan; data/plan-proposals keeps what is found, and a person approves it.
 *
 * `dataspatiumPlanTrace` is a standalone function without outer references, run in a worker of its own beside the kernel of
 * data/scan-lines. The way: ink from paper; marks as small as letters left out, but the dashes of a broken line put together; the
 * colours of what is not ink, freed from the paper's own yellowing; then every area grown from its middle, so that a short gap in a
 * line does not let two areas run together, until the areas meet in the middle of the line between them. The sheet is thus divided
 * without gaps or overlaps: two neighbours have one and the same line between them, point for point.
 *
 * A page drawn by a program gives its own lines too (`segments`, data/pdf-lines): the outlines are then laid on them exactly.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {any} kit the kernel of data/scan-lines @param {any} [hatcher] that of data/scan-hatch */
  function dataspatiumPlanTrace(kit, hatcher) {
    'use strict';
    /** The longest side the areas are grown at, in pixels, and the most areas that are given. */
    const WORK = 2600; const MOST = 1500;
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cross = (ax, ay, bx, by) => ax * by - ay * bx;

    /** The pieces of ink that hang together: each one's box, its size, its own directions, and whether it is small. */
    function marksOf(ink, w, h, small) {
      const n = w * h; const of = new Int32Array(n); let stack = new Int32Array(1 << 16); const marks = [null];
      for (let s = 0; s < n; s++) {
        if (!ink[s] || of[s]) continue;
        const id = marks.length; let top = 0; stack[top++] = s; of[s] = id;
        const m = { n: 0, x0: w, y0: h, x1: 0, y1: 0, sx: 0, sy: 0, xx: 0, xy: 0, yy: 0, side: 0, big: false, keep: false };
        while (top) {
          const p = stack[--top]; const x = p % w; const y = (p - x) / w; m.n++; m.sx += x; m.sy += y; m.xx += x * x; m.xy += x * y; m.yy += y * y;
          if (x < m.x0) m.x0 = x; if (x > m.x1) m.x1 = x; if (y < m.y0) m.y0 = y; if (y > m.y1) m.y1 = y;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const a = x + dx; const b = y + dy; if (a < 0 || b < 0 || a >= w || b >= h) continue;
            const q = b * w + a; if (!ink[q] && !(dx && dy)) m.side++; if (!ink[q] || of[q]) continue;
            of[q] = id; if (top === stack.length) { const more = new Int32Array(stack.length * 2); more.set(stack); stack = more; } stack[top++] = q;
          }
        }
        m.big = m.x1 - m.x0 >= small || m.y1 - m.y0 >= small; m.keep = m.big; marks.push(m);
      }
      return { of, marks };
    }
    /** A small mark as a dash: its middle, direction, length and width; null when it is not long and narrow. */
    function dashOf(m) {
      if (m.n < 4) return null;
      const [mx, my] = [m.sx / m.n, m.sy / m.n]; const [a, b, c] = [m.xx / m.n - mx * mx, m.xy / m.n - mx * my, m.yy / m.n - my * my];
      const k = Math.sqrt(((a - c) / 2) ** 2 + b * b); const long = Math.sqrt(12 * Math.max(0, (a + c) / 2 + k)) + 1; const wide = Math.sqrt(12 * Math.max(0, (a + c) / 2 - k)) + 1;
      // A bent mark, or a letter, fills less of the strip it spans.
      if (long < 3 * wide || m.n < 0.65 * (long - 1) * Math.max(1, wide - 1)) return null;
      const t = 0.5 * Math.atan2(2 * b, a - c); return { c: [mx, my], u: [Math.cos(t), Math.sin(t)], l: long, w: wide };
    }
    function drawn(on, w, h, a, b, r, v) {
      const l = Math.max(1, Math.ceil(dist(a, b) * 2)); const k = Math.max(0, Math.floor(r));
      for (let i = 0; i <= l; i++) { const x = Math.round(a[0] + (b[0] - a[0]) * i / l); const y = Math.round(a[1] + (b[1] - a[1]) * i / l); for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) { const p = x + dx; const q = y + dy; if (p >= 0 && q >= 0 && p < w && q < h && !on[q * w + p]) on[q * w + p] = v; } }
    }
    /** The dashes that go on from each other put together: at least three in a row are a line, and the gaps in it are drawn. */
    function broken(marks, line, w, h, mm) {
      const list = []; for (const m of marks) if (m && !m.big) { const d = dashOf(m); if (d && d.l >= 0.8 * mm) list.push(Object.assign(d, { m, on: [-1, -1], group: list.length })); }
      const reach = 5 * mm; const cells = new Map(); const key = (x, y) => Math.floor(x / reach) * 100003 + Math.floor(y / reach);
      const ends = []; list.forEach((d, i) => { for (const s of [0, 1]) { const k = (s ? 1 : -1) * d.l / 2; const p = [d.c[0] + d.u[0] * k, d.c[1] + d.u[1] * k]; const e = { p, i, s, u: [d.u[0] * (s ? 1 : -1), d.u[1] * (s ? 1 : -1)] }; ends.push(e); const c = key(p[0], p[1]); if (cells.has(c)) cells.get(c).push(e); else cells.set(c, [e]); } });
      const root = (i) => { while (list[i].group !== i) i = list[i].group; return i; };
      const around = (p) => { const out = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const e of cells.get(key(p[0] + a * reach, p[1] + b * reach)) || []) out.push(e); return out; };
      const pairs = [];
      for (const e of ends) for (const f of around(e.p)) {
        if (f.i <= e.i) continue;
        const v = [f.p[0] - e.p[0], f.p[1] - e.p[1]]; const gap = Math.hypot(v[0], v[1]); const [d, g] = [list[e.i], list[f.i]];
        if (gap > Math.min(reach, 1.6 * Math.max(d.l, g.l) + mm) || gap > 1 && (v[0] * e.u[0] + v[1] * e.u[1] < 0.8 * gap || v[0] * f.u[0] + v[1] * f.u[1] > -0.8 * gap)) continue;
        if (Math.max(d.w, g.w) > 2 * Math.min(d.w, g.w) + 1) continue;
        const off = Math.abs(cross(e.u[0], e.u[1], v[0], v[1])) + Math.abs(cross(f.u[0], f.u[1], v[0], v[1])); pairs.push({ e, f, cost: gap + 4 * off });
      }
      const links = [];
      for (const x of pairs.sort((a, b) => a.cost - b.cost)) { const [d, g] = [list[x.e.i], list[x.f.i]]; if (d.on[x.e.s] >= 0 || g.on[x.f.s] >= 0) continue; d.on[x.e.s] = x.f.i; g.on[x.f.s] = x.e.i; links.push(x); const [a, b] = [root(x.e.i), root(x.f.i)]; if (a !== b) list[a].group = b; }
      const size = new Map(); list.forEach((_d, i) => { const r = root(i); size.set(r, (size.get(r) || 0) + 1); });
      const held = (i) => (size.get(root(i)) || 0) >= 3;
      list.forEach((d, i) => { if (held(i)) d.m.keep = true; });
      for (const x of links) if (held(x.e.i)) drawn(line, w, h, x.e.p, x.f.p, 0, 2);
      return { list, held, ends };
    }
    /** The free ends of the broken lines led on to the line ahead of them, or to another free end at a corner. */
    function ended(dashes, line, w, h, mm) {
      const { list, held, ends } = dashes; const free = ends.filter((e) => held(e.i) && list[e.i].on[e.s] < 0); const far = 4 * mm; const done = new Set();
      for (const e of free) {
        if (done.has(e)) continue;
        let hit = null;
        for (let k = 2; k <= far && !hit; k += 0.5) { const x = Math.round(e.p[0] + e.u[0] * k); const y = Math.round(e.p[1] + e.u[1] * k); if (x < 0 || y < 0 || x >= w || y >= h) break; if (line[y * w + x]) hit = [x, y]; }
        const near = free.filter((f) => f !== e && !done.has(f) && f.i !== e.i && dist(f.p, e.p) <= far).sort((a, b) => dist(a.p, e.p) - dist(b.p, e.p))[0];
        if (near && (!hit || dist(near.p, e.p) < dist(hit, e.p))) {
          // Two ends at a corner meet where their lines cross, when that is ahead of both.
          const den = cross(e.u[0], e.u[1], near.u[0], near.u[1]); const v = [near.p[0] - e.p[0], near.p[1] - e.p[1]]; const k = Math.abs(den) > 0.2 ? cross(v[0], v[1], near.u[0], near.u[1]) / den : -1; const q = Math.abs(den) > 0.2 ? cross(v[0], v[1], e.u[0], e.u[1]) / den : -1;
          if (k >= -1 && q >= -1 && k <= far && q <= far) { const x = [e.p[0] + e.u[0] * k, e.p[1] + e.u[1] * k]; drawn(line, w, h, e.p, x, 0, 2); drawn(line, w, h, near.p, x, 0, 2); } else drawn(line, w, h, e.p, near.p, 0, 2);
          done.add(near); done.add(e);
        } else if (hit) { drawn(line, w, h, e.p, hit, 0, 2); done.add(e); }
      }
    }
    /** The dots and the crosses among the small marks. */
    function signsOf(ink, marks, of, w, mm) {
      const dots = []; const crosses = [];
      for (let id = 1; id < marks.length; id++) {
        const m = marks[id]; if (m.keep) continue; const a = m.x1 - m.x0 + 1; const b = m.y1 - m.y0 + 1; const side = Math.max(a, b); const c = [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2];
        if (Math.min(a, b) < 0.6 * side) continue;
        if (side <= 1.2 * mm && side >= 2 && m.n >= 0.55 * a * b) { dots.push(c); continue; }
        if (side < 1.2 * mm || side > 5 * mm || m.n > 0.55 * a * b) continue;
        const has = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (of[(Math.round(y) + dy) * w + Math.round(x) + dx] === id) return 1; return 0; };
        const full = (f) => { let s = 0; for (let i = 0; i <= 10; i++) s += f(i / 10); return s >= 10; };
        const plus = full((k) => has(m.x0 + k * (a - 1), c[1])) && full((k) => has(c[0], m.y0 + k * (b - 1))); const times = full((k) => has(m.x0 + k * (a - 1), m.y0 + k * (b - 1))) && full((k) => has(m.x1 - k * (a - 1), m.y0 + k * (b - 1)));
        if (plus !== times) crosses.push(c);
      }
      return { dots, crosses };
    }

    /** Whether a colour is the paper's own: light, and hardly coloured. */
    const pale = (c) => Math.max(...c) - Math.min(...c) < 15 && Math.min(...c) > 218;
    /** The colours of what is not ink on the smaller grid, by the paper's own around it, and the few that the sheet has. */
    function coloursOf(rgba, ink, w, h, k, W, H) {
      const N = W * H; const col = [new Float32Array(N), new Float32Array(N), new Float32Array(N)]; const has = new Uint8Array(N); const near = (p, x, y) => ink[p] || (x && ink[p - 1]) || (x < w - 1 && ink[p + 1]) || (y && ink[p - w]) || (y < h - 1 && ink[p + w]);
      for (let Y = 0, P = 0; Y < H; Y++) for (let X = 0; X < W; X++, P++) {
        let n = 0; let r = 0; let g = 0; let b = 0;
        for (let y = Y * k; y < Math.min(h, (Y + 1) * k); y++) for (let x = X * k; x < Math.min(w, (X + 1) * k); x++) { const p = y * w + x; if (near(p, x, y)) continue; const q = p * 4; const a = rgba[q + 3] / 255; r += 255 - (255 - rgba[q]) * a; g += 255 - (255 - rgba[q + 1]) * a; b += 255 - (255 - rgba[q + 2]) * a; n++; }
        if (n) { col[0][P] = r / n; col[1][P] = g / n; col[2][P] = b / n; has[P] = 1; }
      }
      // The mean of the pixels around: a scan's grain, and a print's own dots, are no colours of their own.
      const smooth = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
      for (let Y = 0, P = 0; Y < H; Y++) for (let X = 0; X < W; X++, P++) {
        if (!has[P]) continue; let n = 0; let r = 0; let g = 0; let b = 0;
        for (let y = Math.max(0, Y - 1); y <= Math.min(H - 1, Y + 1); y++) for (let x = Math.max(0, X - 1); x <= Math.min(W - 1, X + 1); x++) { const q = y * W + x; if (has[q]) { n++; r += col[0][q]; g += col[1][q]; b += col[2][q]; } }
        smooth[0][P] = r / n; smooth[1][P] = g / n; smooth[2][P] = b / n;
      }
      for (let i = 0; i < 3; i++) col[i] = smooth[i];
      // The paper: the lightest there is around, in squares wide enough to hold some; a square without paper has its neighbours'.
      const T = Math.max(24, Math.round(Math.max(W, H) / 12)); const tw = Math.ceil(W / T); const th = Math.ceil(H / T); const paper = Array.from({ length: tw * th }, () => /** @type {any} */ (null)); const every = [];
      const light = (P) => Math.min(col[0][P], col[1][P], col[2][P]);
      const lightest = (list) => { if (list.length < 30) return null; list.sort((a, b) => light(b) - light(a)); const some = list.slice(list.length >> 5, Math.max(12, list.length >> 3)); return [0, 1, 2].map((c) => some.reduce((s, P) => s + col[c][P], 0) / some.length); };
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) { const list = []; for (let Y = ty * T; Y < Math.min(H, (ty + 1) * T); Y += 2) for (let X = tx * T; X < Math.min(W, (tx + 1) * T); X += 2) if (has[Y * W + X]) list.push(Y * W + X); for (let i = 0; i < list.length; i += 7) every.push(list[i]); paper[ty * tw + tx] = lightest(list); }
      const whole = lightest(every) || [255, 255, 255];
      // A square that is all one colour would call the colour paper: what is far darker or more coloured than the sheet's own paper is not.
      for (let i = 0; i < paper.length; i++) { const p = paper[i]; if (p && [0, 1, 2].some((c) => p[c] < whole[c] - 45 || Math.abs((p[c] - p[(c + 1) % 3]) - (whole[c] - whole[(c + 1) % 3])) > 11)) paper[i] = null; }
      // The paper's shade goes slowly from one square to the next: an area as pale as shaded paper, a grey street, is reached only by a step (G616).
      { const kept = paper.map((p) => !!p && [0, 1, 2].every((c) => p[c] >= whole[c] - 14)); const list = kept.flatMap((on, i) => (on ? [i] : []));
        for (const i of list) { const x = i % tw; const y = (i - x) / tw; for (let b = Math.max(0, y - 2); b <= Math.min(th - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(tw - 1, x + 2); a++) { const j = b * tw + a; const p = paper[j]; if (p && !kept[j] && [0, 1, 2].every((c) => Math.abs(p[c] - paper[i][c]) < 14)) { kept[j] = true; list.push(j); } } }
        if (list.length) for (let i = 0; i < paper.length; i++) if (!kept[i]) paper[i] = null; }
      // The lightest of those around: a colour that fills a square only half says nothing of the paper in it.
      const own9 = paper.slice(); for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) { let best = null; for (let y = Math.max(0, ty - 1); y <= Math.min(th - 1, ty + 1); y++) for (let x = Math.max(0, tx - 1); x <= Math.min(tw - 1, tx + 1); x++) { const p = own9[y * tw + x]; if (p && (!best || Math.min(...p) > Math.min(...best))) best = p; } paper[ty * tw + tx] = best; }
      const at = (tx, ty) => { const p = paper[Math.max(0, Math.min(th - 1, ty)) * tw + Math.max(0, Math.min(tw - 1, tx))]; return p || whole; };
      for (let Y = 0, P = 0; Y < H; Y++) for (let X = 0; X < W; X++, P++) {
        if (!has[P]) continue;
        const fx = X / T - 0.5; const fy = Y / T - 0.5; const x = Math.floor(fx); const y = Math.floor(fy); const [u, v] = [fx - x, fy - y]; const [a, b, c, d] = [at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)];
        for (let i = 0; i < 3; i++) { const p = (a[i] * (1 - u) + b[i] * u) * (1 - v) + (c[i] * (1 - u) + d[i] * u) * v; col[i][P] = Math.min(255, col[i][P] * 250 / Math.max(60, p)); }
      }
      // The colours that are common, those too like one another counted as one; what is nearly the paper is the paper.
      const bins = new Map(); let all = 0;
      for (let P = 0; P < N; P++) { if (!has[P]) continue; all++; const key = (col[0][P] >> 3) * 4096 + (col[1][P] >> 3) * 64 + (col[2][P] >> 3); const b = bins.get(key); if (b) { b.n++; b.r += col[0][P]; b.g += col[1][P]; b.b += col[2][P]; } else bins.set(key, { n: 1, r: col[0][P], g: col[1][P], b: col[2][P] }); }
      const apart = (a, b) => { const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const l = (d[0] + d[1] + d[2]) / 3; return Math.sqrt((d[0] - l) ** 2 + (d[1] - l) ** 2 + (d[2] - l) ** 2 + 0.8 * l * l); };
      const own = [{ c: [250, 250, 250], n: 0 }];
      for (const b of Array.from(bins.values()).sort((p, q) => q.n - p.n)) { if (b.n < Math.max(6, 0.0001 * all)) break; const c = [b.r / b.n, b.g / b.n, b.b / b.n]; if (pale(c)) continue; if (own.length < 24 && own.every((o, i) => apart(o.c, c) > (i ? 26 : 20))) own.push({ c, n: b.n }); }
      const cls = new Uint8Array(N).fill(255);
      for (let P = 0; P < N; P++) { if (!has[P]) continue; const c = [col[0][P], col[1][P], col[2][P]]; let best = 0; let d = Infinity; for (let i = 0; i < own.length; i++) { const e = apart(own[i].c, c); if (e < d) { d = e; best = i; } } cls[P] = best; }
      return { cls, col };
    }

    /**
     * The sheet divided into areas.
     * @returns {{label: Int32Array, regions: any[], line: Uint8Array, cls: Uint8Array}} label: the area of each pixel from 1
     */
    function divided(line, cls, col, W, H, mm, least) {
      const N = W * H; const off = [1, W, -1, -W];
      const inside = (p, i) => (i === 0 ? p % W < W - 1 : i === 1 ? p < N - W : i === 2 ? p % W > 0 : p >= W);
      // What has no colour of its own (the letters and the edge of the ink) has that of the nearest which has, on its side of the line.
      let queue = new Int32Array(N); let head = 0; let tail = 0; const kind = cls.slice();
      for (let P = 0; P < N; P++) if (!line[P] && kind[P] !== 255) queue[tail++] = P;
      while (head < tail) { const p = queue[head++]; for (let i = 0; i < 4; i++) { if (!inside(p, i)) continue; const q = p + off[i]; if (line[q] || kind[q] !== 255) continue; kind[q] = kind[p]; queue[tail++] = q; } }
      for (let P = 0; P < N; P++) if (kind[P] === 255) kind[P] = 0;
      // Single pixels of another colour go with those around them.
      for (let turn = 0; turn < 2; turn++) { const was = kind.slice(); for (let P = 0; P < N; P++) { if (line[P]) continue; let same = 0; let other = -1; let n = 0; for (let i = 0; i < 4; i++) { if (!inside(P, i)) continue; const q = P + off[i]; if (line[q]) continue; if (was[q] === was[P]) same++; else { if (other === was[q] || other < 0) n++; other = was[q]; } } if (same < 2 && n >= 2) kind[P] = other; } }
      const open = new Uint8Array(N);
      for (let P = 0; P < N; P++) { if (line[P]) continue; open[P] = 1; for (let i = 0; i < 2; i++) if (inside(P, i) && !line[P + off[i]] && kind[P + off[i]] !== kind[P]) open[P] = 0; }
      const d = kit.depth(open, W, H); for (let x = 0; x < W; x++) for (const P of [x, N - W + x]) if (open[P]) d[P] = Math.max(d[P], 60); for (let y = 0; y < H; y++) for (const P of [y * W, y * W + W - 1]) if (open[P]) d[P] = Math.max(d[P], 60);
      // The middles: what lies further from every line than half the gap that is let through.
      const label = new Int32Array(N); const regions = [null]; const deep = Math.max(4, Math.round(3 * 0.5 * mm));
      const flood = (from, fits) => { const id = regions.length; let n = 0; head = 0; tail = 0; queue[tail++] = from; label[from] = id; while (head < tail) { const p = queue[head++]; n++; for (let i = 0; i < 4; i++) { if (!inside(p, i)) continue; const q = p + off[i]; if (label[q] || kind[q] !== kind[from] || !fits(q)) continue; label[q] = id; queue[tail++] = q; } } regions.push({ kind: kind[from], n }); return n; };
      for (let P = 0; P < N; P++) if (!label[P] && d[P] > deep) flood(P, (q) => d[q] > deep);
      // Grown outwards, from the middle to the edge, first over what is open.
      const grow = (free) => {
        const buckets = Array.from({ length: 256 }, () => /** @type {number[]} */ ([]));
        for (let P = 0; P < N; P++) if (label[P]) for (let i = 0; i < 4; i++) if (inside(P, i) && !label[P + off[i]] && free(P + off[i], P)) { buckets[d[P]].push(P); break; }
        for (let level = 255; level >= 0;) { const list = buckets[level]; if (!list.length) { level--; continue; } buckets[level] = []; let up = level; for (const p of list) for (let i = 0; i < 4; i++) { if (!inside(p, i)) continue; const q = p + off[i]; if (label[q] || !free(q, p)) continue; label[q] = label[p]; buckets[d[q]].push(q); if (d[q] > up) up = d[q]; } level = up; }
      };
      grow((q, p) => !line[q] && kind[q] === regions[label[p]].kind);
      // An area too narrow for a middle of its own, but large enough to be one.
      for (let P = 0; P < N; P++) if (!label[P] && !line[P]) { const id = regions.length; const n = flood(P, (q) => !line[q]); if (n < least) { regions.pop(); for (let i = 0; i < tail; i++) label[queue[i]] = -1; } else regions[id].n = n; }
      for (let P = 0; P < N; P++) if (label[P] < 0) label[P] = 0;
      if (regions.length < 2) return { label, regions, kind };
      grow((q) => !line[q]);
      // Last the lines themselves, from both sides at once: the areas meet in the middle.
      head = 0; tail = 0; let ring = []; for (let P = 0; P < N; P++) if (label[P]) for (let i = 0; i < 4; i++) if (inside(P, i) && !label[P + off[i]]) { ring.push(P); break; }
      while (ring.length) { const next = []; for (const p of ring) for (let i = 0; i < 4; i++) { if (!inside(p, i)) continue; const q = p + off[i]; if (label[q]) continue; label[q] = label[p]; next.push(q); } ring = next; }
      return { label, regions, kind };
    }
    /** The areas that are no areas of the plan put with their neighbours: those not divided by anything drawn, and those too small. */
    function gathered(label, regions, line, kind, col, W, H, least, strokeAt) {
      const N = W * H; const root = regions.map((_r, i) => i); const find = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
      for (const r of regions) if (r) { r.n = 0; r.edge = 0; r.c = [0, 0, 0]; r.m = 0; r.next = new Map(); }
      const meet = (a, b, inked) => { for (const [x, y] of [[a, b], [b, a]]) { const m = regions[x].next; const e = m.get(y); if (e) { e.n++; e.ink += inked; } else m.set(y, { n: 1, ink: inked }); } };
      for (let P = 0; P < N; P++) {
        const a = label[P]; const r = regions[a]; r.n++; const x = P % W;
        if (!line[P] && col[0][P]) { r.m++; for (let i = 0; i < 3; i++) r.c[i] += col[i][P]; }
        if (!x || x === W - 1 || P < W || P >= N - W) r.edge++;
        if (x < W - 1 && label[P + 1] !== a) meet(a, label[P + 1], line[P] || line[P + 1] ? 1 : 0);
        if (P < N - W && label[P + W] !== a) meet(a, label[P + W], line[P] || line[P + W] ? 1 : 0);
      }
      const colour = (r) => r.c.map((v) => v / Math.max(1, r.m));
      const join = (a, b) => {
        const [x, y] = [regions[a], regions[b]]; root[a] = b; y.n += x.n; y.edge += x.edge; y.m += x.m; for (let i = 0; i < 3; i++) y.c[i] += x.c[i];
        for (const [k, e] of x.next) { const c = regions[k].next; c.delete(a); if (k === b) continue; const f = y.next.get(k); if (f) { f.n += e.n; f.ink += e.ink; } else y.next.set(k, { n: e.n, ink: e.ink }); const g = /** @type {any} */ (y.next.get(k)); c.set(b, { n: g.n, ink: g.ink }); }
        x.next = new Map();
      };
      const alike = (a, b) => { const [p, q] = [colour(regions[a]), colour(regions[b])]; return regions[a].kind === regions[b].kind || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 24; };
      const live = () => regions.map((r, i) => i).filter((i) => i && root[i] === i);
      // Much alike with nothing drawn between them: one area that the paper's shade had cut.
      for (const a of live()) for (let again = true; again;) { again = false; for (const [b, e] of regions[a].next) { const bare = e.n - e.ink; if (alike(a, b) && bare > 0.3 * e.n && bare > 3) { join(b, a); again = true; break; } } }
      // The hole in a letter: the colour round it is its own, and the mark it lies in is thick for its size and hardly larger than it. It is no area, and no
      // hole in the area the letter stands in (G617, G622). The two in a B lie side by side.
      const round = new Map(); for (let P = 0; P < N; P++) if (line[P]) for (const q of [P - 1, P + 1, P - W, P + W]) if (q >= 0 && q < N && !line[q]) { const a = find(label[q]); if (regions[a].edge || regions[a].n > 0.05 * N) continue; const s = strokeAt(P); if (!s) continue; const m = round.get(a) || { wide: 0, n: 0, side: 0 }; m.wide += s.wide; m.n++; m.side = Math.max(m.side, s.side); round.set(a, m); }
      for (const [a, m] of round) {
        const r = regions[a]; const d = Math.sqrt(r.n); if (root[a] !== a || !r.next.size || d > 12 * m.wide / m.n || m.side > 8 * d) continue;
        const by = Array.from(r.next.keys()).sort((x, y) => regions[y].n - regions[x].n); if (r.n < 0.2 * regions[by[0]].n && by.every((b) => alike(a, b))) join(a, by[0]);
      }
      const order = live().sort((a, b) => regions[a].n - regions[b].n);
      for (const a of order) {
        const r = regions[a]; if (r.n >= least || !r.next.size) continue;
        let best = 0; let most = -1; for (const [b, e] of r.next) { const v = (e.n - e.ink) * 4 + e.n * (alike(a, b) ? 2 : 1); if (v > most) { most = v; best = b; } }
        join(a, best);
      }
      const name = new Int32Array(regions.length); const out = [null]; for (const i of live()) { name[i] = out.length; const r = regions[i]; const c = colour(r).map(Math.round); out.push({ n: r.n, edge: r.edge, colour: c, kind: pale(c) ? 0 : r.kind || 1, next: r.next }); }
      for (let i = 1; i < regions.length; i++) name[i] = name[find(i)];
      for (const r of out) if (r) r.next = new Map(Array.from(r.next).map(([k, e]) => [name[k], e]));
      for (let P = 0; P < N; P++) label[P] = name[label[P]];
      return out;
    }

    /** The lines between the areas, from where three meet to where three meet: each with the areas on its left and right hand. */
    function linesOf(label, W, H) {
      const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? label[y * W + x] : 0);
      // The edge out of a corner to the right, down, left or up, with the pixels on its left hand and its right.
      const sides = (x, y, d) => (d === 0 ? [at(x, y - 1), at(x, y)] : d === 1 ? [at(x, y), at(x - 1, y)] : d === 2 ? [at(x - 1, y), at(x - 1, y - 1)] : [at(x - 1, y - 1), at(x, y - 1)]);
      const goes = [[1, 0], [0, 1], [-1, 0], [0, -1]]; const V = W + 1; const used = new Uint8Array(V * (H + 1)); const arcs = []; const starts = new Map();
      const degree = (x, y) => { let n = 0; for (let d = 0; d < 4; d++) { const s = sides(x, y, d); if (s[0] !== s[1]) n++; } return n; };
      const walk = (x, y, d) => {
        const [left, right] = sides(x, y, d); const from = y * V + x; const pts = [[x, y]]; const first = d; let last = d;
        for (;;) {
          used[y * V + x] |= 1 << d; x += goes[d][0]; y += goes[d][1]; used[y * V + x] |= 1 << ((d + 2) % 4); pts.push([x, y]); last = d;
          if (y * V + x === from || degree(x, y) !== 2) break;
          for (const e of [d, (d + 1) % 4, (d + 3) % 4]) { const s = sides(x, y, e); if (s[0] !== s[1]) { d = e; break; } }
        }
        const arc = { pts, left, right, from, to: y * V + x, first, last, loop: degree(x, y) === 2 }; const i = arcs.length; arcs.push(arc);
        starts.set(from * 4 + first, [i, 1]); starts.set(arc.to * 4 + (last + 2) % 4, [i, -1]);
      };
      const corners = []; for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) { const n = degree(x, y); if (n > 2) corners.push([x, y]); }
      for (const [x, y] of corners) for (let d = 0; d < 4; d++) { const s = sides(x, y, d); if (s[0] !== s[1] && !(used[y * V + x] & (1 << d))) walk(x, y, d); }
      for (let y = 0; y <= H; y++) for (let x = 0; x < W; x++) { const s = sides(x, y, 0); if (s[0] !== s[1] && !(used[y * V + x] & 1)) walk(x, y, 0); }
      return { arcs, starts, V };
    }

    /** The page's own lines near a place: the one a fitted line lies along, within `slack`. */
    function rulers(segments, slack) {
      const cell = 40; const cells = new Map(); const put = (k, i) => { const c = cells.get(k); if (c) { if (c[c.length - 1] !== i) c.push(i); } else cells.set(k, [i]); }; const key = (x, y) => Math.floor(x / cell) * 100003 + Math.floor(y / cell);
      segments.forEach((s, i) => { const l = Math.hypot(s[2] - s[0], s[3] - s[1]); for (let k = 0; k <= l; k += cell / 2) put(key(s[0] + (s[2] - s[0]) * k / l, s[1] + (s[3] - s[1]) * k / l), i); put(key(s[2], s[3]), i); });
      return (a, b) => {
        const l = dist(a, b); if (l < 3) return null; let best = null; let least = slack; const seen = new Set(); const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        for (const p of [a, mid, b]) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cells.get(key(p[0] + i * cell, p[1] + j * cell)) || []) {
          if (seen.has(k)) continue; seen.add(k); const s = segments[k]; const u = [s[2] - s[0], s[3] - s[1]]; const m = Math.hypot(u[0], u[1]); if (m < 0.15 * l) continue;
          const off = (q) => Math.abs(cross(u[0], u[1], q[0] - s[0], q[1] - s[1])) / m; const along = (q) => ((q[0] - s[0]) * u[0] + (q[1] - s[1]) * u[1]) / m;
          const e = Math.max(off(a), off(b)); const [c, d] = [along(a), along(b)]; if (Math.min(Math.max(c, d), m) - Math.max(Math.min(c, d), 0) < 0.15 * Math.min(l, m)) continue;
          if (e < least) { least = e; best = [[s[0], s[1]], [s[2], s[3]]]; }
        }
        return best;
      };
    }
    const meetOf = (p, q) => { const [a, b] = [[p[1][0] - p[0][0], p[1][1] - p[0][1]], [q[1][0] - q[0][0], q[1][1] - q[0][1]]]; const den = cross(a[0], a[1], b[0], b[1]); if (Math.abs(den) < 0.12 * Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1])) return null; const k = cross(q[0][0] - p[0][0], q[0][1] - p[0][1], b[0], b[1]) / den; return [p[0][0] + a[0] * k, p[0][1] + a[1] * k]; };
    /**
     * The notches of a pixel or two at a corner, and where a line ends at another, taken away: the sides on either hand go on till they meet (G624). A
     * boundary with them could not be moved in, and they lie where three areas meet, so all of them get the same corner.
     * @param {any} arc its `fit` and `raw` changed
     */
    function unnotched(arc) {
      const small = 3 * arc.tol; const long = (s) => dist(s[0], s[1]); const off = (p, s) => Math.abs(cross(s[1][0] - s[0][0], s[1][1] - s[0][1], p[0] - s[0][0], p[1] - s[0][1])) / Math.max(1e-9, long(s));
      if (arc.loop && arc.fit.length > 3) { let r = 0; arc.fit.forEach((s, i) => { if (long(s) > long(arc.fit[r])) r = i; }); arc.fit = arc.fit.slice(r).concat(arc.fit.slice(0, r)); const open = arc.raw.slice(0, -1); arc.raw = open.slice(r).concat(open.slice(0, r)); arc.raw.push(arc.raw[0]); }
      if (!arc.loop) for (const end of [0, 1]) while (arc.fit.length > 1) { const i = end ? arc.fit.length - 1 : 0; const next = arc.fit[end ? i - 1 : 1]; if (long(arc.fit[i]) >= small || long(next) < 2 * small || off(arc.raw[end ? i + 1 : 0], next) > small) break; arc.fit.splice(i, 1); arc.raw.splice(end ? i : 1, 1); }
      for (let i = 1; i + 1 < arc.fit.length && arc.fit.length > (arc.loop ? 3 : 2); i++) {
        const [a, b] = [arc.raw[i], arc.raw[i + 1]]; if (dist(a, b) >= small || long(arc.fit[i - 1]) < small || long(arc.fit[i + 1]) < small) continue;
        const x = meetOf(arc.fit[i - 1], arc.fit[i + 1]); if (!x || dist(x, a) > small || dist(x, b) > small) continue; arc.fit.splice(i, 1); arc.raw.splice(i, 2, x); i--;
      }
    }
    /** The lines straightened: a line fitted through the pixels of each side, the corners where the sides cross, and the places where areas meet where their lines do. */
    function straightened(arcs, V, ruler, slack) {
      const at = new Map(); const near = (x, was, far) => (x && dist(x, was) <= far ? x : was);
      for (const arc of arcs) {
        const TOL = Math.max(1.25, slack ? slack(arc) : 0); arc.tol = TOL; let pts = arc.pts;
        if (arc.loop) { let far = 0; for (let i = 1; i < pts.length; i++) if (dist(pts[i], pts[0]) > dist(pts[far], pts[0])) far = i; pts = pts.slice(far, -1).concat(pts.slice(0, far)); pts.push(pts[0]); }
        const keep = kit.corners(pts, TOL); arc.fit = [];
        for (let i = 0; i + 1 < keep.length; i++) { const [a, b] = [pts[keep[i]], pts[keep[i + 1]]]; let l = arc.plain || keep[i + 1] - keep[i] < 5 ? [a, b] : kit.lineOf(kit.sumsOf(pts, keep[i], keep[i + 1])); if (dist(l[0], a) > dist(l[1], a)) l = [l[1], l[0]]; arc.fit.push((ruler && ruler(l[0], l[1])) || l); }
        arc.raw = keep.map((k) => pts[k]); unnotched(arc);
        if (!arc.loop) for (const [node, side] of [[arc.from, arc.fit[0]], [arc.to, arc.fit[arc.fit.length - 1]]]) { if (at.has(node)) at.get(node).push(side); else at.set(node, [side]); }
      }
      const places = new Map();
      for (const [node, sides] of at) {
        const was = [node % V, Math.floor(node / V)]; const found = [];
        for (let i = 0; i < sides.length; i++) for (let j = i + 1; j < sides.length; j++) { const x = meetOf(sides[i], sides[j]); if (x && dist(x, was) <= 3.5) found.push(x); }
        places.set(node, found.length ? [found.reduce((s, p) => s + p[0], 0) / found.length, found.reduce((s, p) => s + p[1], 0) / found.length] : was);
      }
      for (const arc of arcs) {
        const n = arc.fit.length; const out = [];
        for (let i = 1; i < n; i++) out.push(near(meetOf(arc.fit[i - 1], arc.fit[i]), arc.raw[i], 2.8 * arc.tol));
        if (arc.loop) { const c = near(meetOf(arc.fit[n - 1], arc.fit[0]), arc.raw[0], 2.8 * arc.tol); arc.line = [c].concat(out, [c]); } else arc.line = [places.get(arc.from)].concat(out, [places.get(arc.to)]);
        if (arc.line.length > 3) arc.line = kit.corners(arc.line, 0.8 * arc.tol).map((i) => arc.line[i]);
      }
    }
    /** The lines (their numbers) of an area's rings that cross one another. @param {any[]} rs @returns {Set<number>} */
    function crossing(rs) {
      const found = new Set(); const all = rs.flatMap((x) => x.pts.map((p, i) => [p, x.pts[(i + 1) % x.pts.length], x.of[i]])).sort((a, b) => Math.min(a[0][0], a[1][0]) - Math.min(b[0][0], b[1][0]));
      const side = (p, q, r) => Math.sign(cross(q[0] - p[0], q[1] - p[1], r[0] - p[0], r[1] - p[1]));
      for (let i = 0; i < all.length; i++) { const [a, b] = all[i]; const right = Math.max(a[0], b[0]); for (let j = i + 1; j < all.length; j++) { const [c, d] = all[j]; if (Math.min(c[0], d[0]) > right) break; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) { found.add(all[i][2]); found.add(all[j][2]); } } }
      return found;
    }
    const areaOf = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const [p, q] = [r[i], r[(i + 1) % r.length]]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
    /** Each area's rings out of the lines, the outer first; with the area on the right hand all the way round. */
    function ringsOf(net, count) {
      const { arcs, starts } = net; const rings = Array.from({ length: count }, () => /** @type {any[]} */ ([])); const done = new Set();
      arcs.forEach((arc, i) => { for (const way of [1, -1]) {
        const own = way > 0 ? arc.right : arc.left; if (!own || done.has(i * 2 + (way > 0 ? 0 : 1))) continue;
        const ring = []; const of = []; const used = []; let [j, w] = [i, way];
        for (let guard = 0; guard < 1e6; guard++) {
          const key = j * 2 + (w > 0 ? 0 : 1); if (done.has(key)) break; done.add(key); const a = arcs[j]; const pts = w > 0 ? a.line : a.line.slice().reverse(); for (let k = 0; k + 1 < pts.length; k++) { ring.push(pts[k]); of.push(j); } used.push(j);
          if (a.loop) break;
          const node = w > 0 ? a.to : a.from; const dir = w > 0 ? a.last : (a.first + 2) % 4; let next = null;
          for (const e of [(dir + 1) % 4, dir, (dir + 3) % 4]) { const s = starts.get(node * 4 + e); if (s && (s[1] > 0 ? arcs[s[0]].right : arcs[s[0]].left) === own) { next = s; break; } }
          if (!next) break; [j, w] = next;
        }
        if (ring.length >= 3) rings[own].push({ pts: ring, of, arcs: used, area: areaOf(ring) });
      } });
      return rings;
    }

    /** Whether marks lie all over an area as a pattern does, not here and there: their number, the space between them and how much of the area they cover. */
    function patternOf(marks, region, label, id, W, H, k, mm) {
      if (marks.length < 8) return false; const each = Math.sqrt(region.n / marks.length); if (each > 9 * mm) return false;
      const cell = 2 * each; const own = new Map(); const step = Math.max(1, Math.floor(each / 4)); const key = (x, y) => Math.floor(x / cell) * 100003 + Math.floor(y / cell);
      for (let y = region.box[1]; y <= region.box[3]; y += step) for (let x = region.box[0]; x <= region.box[2]; x += step) if (label[y * W + x] === id) { const c = key(x, y); own.set(c, (own.get(c) || 0) + 1); }
      const has = new Set(marks.map((m) => key(m[0], m[1]))); let all = 0; let hit = 0; const half = (cell / step) ** 2 / 2; for (const [c, n] of own) if (n >= half) { all++; if (has.has(c)) hit++; }
      return all < 3 ? marks.length >= 8 : hit >= 0.75 * all;
    }

    /**
     * @param {{rgba: Uint8ClampedArray|Uint8Array, width: number, height: number, mm?: number|null, lines?: 'all'|'wide'|'none', least?: number, segments?: number[][]}} o
     *   mm: pixels per millimetre of paper, when it is known; lines: which lines divide (`wide`: only those wider than the sheet's fine
     *   ones; `none`: the colours alone); least: the smallest area in square millimetres of paper; segments: the page's own lines in pixels
     * @returns {{areas: any[], boundary: any, pen: number, mm: number, cut: boolean}} areas: {rings, area, colour, seen, sign, around, hatch: {angle, gap, across?: {angle, gap}} where
     *   sign is `hatch`, across: the lines that cross them; part: hatched without an outline of its own, it lies over the areas}
     */
    function trace(o) {
      const { width: w, height: h, rgba } = o; if (!(w > 8 && h > 8) || rgba.length < w * h * 4) throw new Error('scanempty');
      const mm = Number(o.mm) > 0 ? Number(o.mm) : Math.max(w, h) / 600; const which = o.lines || 'all';
      const k = Math.max(1, Math.ceil(Math.max(w, h) / WORK)); const W = Math.ceil(w / k); const H = Math.ceil(h / k); const MM = mm / k;
      let { ink } = kit.inkOf(rgba, w, h); const pen = kit.penOf(ink, w, h);
      // What is filled with a dark colour is a surface, no line.
      { const reach = 3 * Math.max(4, 1.2 * mm, 2.5 * pen); const d = kit.depth(ink, w, h); let any = false; const away = new Uint8Array(w * h); for (let p = 0; p < d.length; p++) if (d[p] > reach) any = true; else away[p] = 1; if (any) { const e = kit.depth(away, w, h); for (let p = 0; p < d.length; p++) if (ink[p] && (!away[p] || (e[p] && e[p] <= reach + 3))) ink[p] = 0; } }
      const all = ink; const hatched = hatcher ? hatcher.find(ink, w, h, { mm }) : null; if (hatched && hatched.kinds.length) { ink = ink.slice(); for (let p = 0; p < ink.length; p++) if (hatched.lines[p]) ink[p] = 0; }
      const { of, marks } = marksOf(ink, w, h, Math.max(8, Math.round(8 * mm)));
      const line = new Uint8Array(w * h);
      const dashes = broken(marks, line, w, h, mm);
      for (let p = 0; p < line.length; p++) if (of[p] && marks[of[p]].keep) line[p] = 1;
      const signs = signsOf(all, marks, of, w, mm);
      if (which === 'wide') {
        // Only what is wider than the fine lines, back to its whole width; a broken line is as wide as its dashes.
        const reach = 3 * (Math.max(pen + 1.5, 1.7 * pen) / 2); const solid = new Uint8Array(w * h); for (let p = 0; p < line.length; p++) if (line[p] === 1) solid[p] = 1;
        const d = kit.depth(solid, w, h); const away = new Uint8Array(w * h); for (let p = 0; p < away.length; p++) away[p] = d[p] > reach ? 0 : 1; const e = kit.depth(away, w, h);
        const gap = line.slice(); for (let p = 0; p < line.length; p++) line[p] = solid[p] && (!away[p] || (e[p] && e[p] <= reach + 3)) ? 1 : 0;
        for (let p = 0; p < line.length; p++) if (gap[p] === 2) { let by = false; const x = p % w; const y = (p - x) / w; for (let r = 1; r <= 2.5 * mm && !by; r++) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) { const [i, j] = [x + a, y + b]; if (i >= 0 && j >= 0 && i < w && j < h && line[j * w + i] === 1) { by = true; break; } } if (by) line[p] = 2; }
      }
      if (which === 'none') line.fill(0); else ended(dashes, line, w, h, mm);
      const small = k === 1 ? line : new Uint8Array(W * H); if (k > 1) for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) if (line[p]) small[Math.floor(y / k) * W + Math.floor(x / k)] = 1;
      const { cls, col } = coloursOf(rgba, all, w, h, k, W, H);
      const least = Math.max(12, (Number(o.least) > 0 ? Number(o.least) : 25) * MM * MM);
      const got = divided(small, cls, col, W, H, MM, least); if (got.regions.length < 2) return { areas: [], boundary: null, pen, mm, cut: false };
      const strokeAt = (P) => { const x = (P % W) * k; const y = Math.floor(P / W) * k; for (let b = y; b < Math.min(h, y + k); b++) for (let a = x; a < Math.min(w, x + k); a++) { const m = marks[of[b * w + a]]; if (m) return { wide: 2 * m.n / Math.max(1, m.side) / k, side: Math.max(m.x1 - m.x0, m.y1 - m.y0) / k }; } return null; };
      const label = got.label; const regions = gathered(label, got.regions, small, got.kind, col, W, H, least, strokeAt);
      for (const r of regions) if (r) r.box = [W, H, 0, 0]; for (let P = 0; P < label.length; P++) { const b = regions[label[P]].box; const x = P % W; const y = (P - x) / W; if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y; }
      const net = linesOf(label, W, H); const scale = (s) => s.map((v) => v / k);
      const near = (x, y) => { for (let b = -2; b <= 1; b++) for (let a = -2; a <= 1; a++) { const [i, j] = [x + a, y + b]; if (i >= 0 && j >= 0 && i < W && j < H && small[j * W + i]) return true; } return false; };
      // An outline that follows only a colour is as uneven as the hand that laid it: it takes a looser line. Where that would cross itself the corners are its
      // own points instead of where the sides meet, and then a closer line.
      for (const a of net.arcs) a.loose = a.pts.reduce((n, c) => n + (near(c[0], c[1]) ? 1 : 0), 0) < 0.5 * a.pts.length ? 0.8 : 0;
      const ruler = o.segments && o.segments.length ? rulers(o.segments.map(scale), 2.5) : null; let rings = /** @type {any[][]} */ ([]);
      for (let turn = 0; turn < 9; turn++) {
        straightened(net.arcs, net.V, ruler, (a) => a.loose * MM); rings = ringsOf(net, regions.length); let again = false;
        const tight = new Set(); for (const rs of rings) { const loose = rs.flatMap((x) => x.arcs).filter((j) => net.arcs[j].loose); if (!loose.length) continue; const bad = crossing(rs); if (!bad.size) continue; const some = loose.filter((j) => bad.has(j)); again = true;
          // Those that cross, and the rest of the area's too when that has not been enough.
          for (const j of some.length && turn < 5 ? some : loose) { if (tight.has(j)) continue; tight.add(j); const a = net.arcs[j]; if (a.plain) a.loose = a.loose > 0.5 ? 0.5 : 0; else a.plain = true; } }
        if (!again) break;
      }
      // How much of each line is drawn: ink, or another colour on its other side.
      for (const a of net.arcs) { const [p, q] = [regions[a.left], regions[a.right]]; const turned = p && q && p.kind !== q.kind && Math.hypot(p.colour[0] - q.colour[0], p.colour[1] - q.colour[1], p.colour[2] - q.colour[2]) > 20; a.n = a.pts.length; a.seen = turned ? a.n : a.pts.reduce((s, c) => s + (near(c[0], c[1]) ? 1 : 0), 0); }
      // The sheet around the plan: what reaches the paper's edge, or runs round nearly everything else as within a frame. A narrow band round it all is the
      // plan's own: a boundary drawn outside the area that was confirmed.
      const list = regions.map((r, i) => i).filter((i) => i);
      // A scan has often a white rim, or a patch lighter than its paper: what most of the edge has is then the paper.
      const rim = list.slice().sort((a, b) => regions[b].edge - regions[a].edge)[0]; const ground = regions[rim].edge >= 0.5 * 2 * (W + H) ? regions[rim].colour : null;
      if (ground) for (const i of list) { const c = regions[i].colour; if (Math.hypot(c[0] - ground[0], c[1] - ground[1], c[2] - ground[2]) < 12) regions[i].kind = 0; }
      const paper = (r) => r.kind === 0; const body = list.filter((i) => !(regions[i].edge && paper(regions[i]))); const all4 = body.reduce((b, i) => { const c = regions[i].box; return [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])]; }, [W, H, 0, 0]);
      for (const i of list) { const r = regions[i]; const b = r.box; const whole = b[2] - b[0] >= 0.9 * (all4[2] - all4[0]) && b[3] - b[1] >= 0.9 * (all4[3] - all4[1]) && rings[i].length > 1 && r.n < 0.85 * Math.abs(Math.max(...rings[i].map((x) => x.area))); const wide = 2 * r.n / Math.max(1, rings[i].reduce((v, x) => v + x.arcs.reduce((u, j) => u + net.arcs[j].pts.length, 0), 0)); r.around = paper(r) && (!!r.edge || (whole && body.length > 1 && wide > 8 * MM)); }
      const by = (list2) => { const out = regions.map(() => /** @type {any[]} */ ([])); for (const m of list2) { const x = Math.min(W - 1, Math.floor(m[0] / k)); const y = Math.min(H - 1, Math.floor(m[1] / k)); out[label[y * W + x]].push([m[0] / k, m[1] / k]); } return out; };
      const dots = by(signs.dots); const crosses = by(signs.crosses); const round = (p) => [Math.round(p[0] * k * 100) / 100, Math.round(p[1] * k * 100) / 100];
      const shape = (rs) => rs.slice().sort((a, b) => Math.abs(b.area) - Math.abs(a.area)).map((r) => r.pts.map(round));
      const seenOf = (rs) => { let n = 0; let s = 0; for (const r of rs) for (const j of r.arcs) { n += net.arcs[j].n; s += net.arcs[j].seen; } return n ? s / n : 0; };
      // What of an area is hatched, and by which hatching.
      const spot = (P) => { const x = P % W; return Math.min(h - 1, ((P - x) / W) * k + (k >> 1)) * w + Math.min(w - 1, x * k + (k >> 1)); };
      const covers = regions.map(() => /** @type {Map<number, number>|null} */ (null)); if (hatched && hatched.kinds.length) for (let P = 0; P < label.length; P++) { const c = hatched.cover[spot(P)]; if (c) { const m = covers[label[P]] || (covers[label[P]] = new Map()); m.set(c, (m.get(c) || 0) + 1); const d = hatched.across[spot(P)]; if (d) m.set(-d, (m.get(-d) || 0) + 1); } }
      const like = (i) => ({ angle: hatched.kinds[i - 1].angle, gap: hatched.kinds[i - 1].gap });
      /** How cells are hatched by how many of them each kind covers, and each kind (minus) crosses: null where fewer than 0.7 of them are. */
      const hatchBy = (m, all5) => { let n = 0; let best = 0; for (const [c, v] of m) if (c > 0) { n += v; if (!best || v > (m.get(best) || 0)) best = c; } if (!best || n < 0.7 * all5) return null; let over = 0; let most = 0; for (const c of new Set(Array.from(m.keys()).map(Math.abs))) { const v = (m.get(c) || 0) + (m.get(-c) || 0); if (c !== best && v > most) { most = v; over = c; } } return Object.assign(like(best), most >= 0.6 * all5 ? { across: like(over) } : {}); };
      const hatchOf = (i) => (covers[i] ? hatchBy(covers[i], regions[i].n) : null);
      const chosen = list.filter((i) => !regions[i].around && rings[i].length).sort((a, b) => regions[b].n - regions[a].n); const cut = chosen.length > MOST; chosen.length = Math.min(MOST, chosen.length);
      const areas = chosen.map((i) => { const hatch = hatchOf(i); return Object.assign({ rings: shape(rings[i]), area: regions[i].n * k * k, colour: paper(regions[i]) ? '' : '#' + regions[i].colour.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join(''), seen: Math.round(seenOf(rings[i]) * 100) / 100,
        sign: patternOf(crosses[i], regions[i], label, i, W, H, k, MM) ? 'crosses' : patternOf(dots[i], regions[i], label, i, W, H, k, MM) ? 'dots' : hatch ? 'hatch' : '' }, hatch ? { hatch } : {}); });
      if (hatched && hatched.kinds.length) areas.push(...partsOf());
      /** What is hatched and is no area of its own: the body of each hatching without the areas that are hatched all over. */
      function partsOf() {
        const whole = regions.map((r, i) => !!r && !!hatchOf(i)); const sizes = new Map(); const taken = new Uint8Array(W * H); const out = [];
        for (let P = 0; P < label.length; P++) { const p = spot(P); for (const c of [hatched.cover[p], hatched.across[p]]) if (c) sizes.set(c, (sizes.get(c) || 0) + 1); }
        const fewest = Math.max(least, 60 * MM * MM);
        for (const [c] of Array.from(sizes).filter((e) => e[1] >= fewest / 2).sort((a, b) => b[1] - a[1])) {
          const gap = hatched.kinds[c - 1].gap / k; const cells = new Uint8Array(W * H); for (let P = 0; P < cells.length; P++) { const p = spot(P); if (hatched.cover[p] === c || hatched.across[p] === c) cells[P] = 1; }
          const body = hatcher.closed(cells, W, H, Math.max(2, 0.9 * gap)); for (let P = 0; P < body.length; P++) if (whole[label[P]] || taken[P]) body[P] = 0;
          const seen = new Uint8Array(W * H); const mask = new Int32Array(W * H); const pieces = [null];
          for (let S = 0; S < body.length; S++) {
            if (!body[S] || seen[S]) continue; const piece = [S]; seen[S] = 1; let edge = 0;
            for (let i = 0; i < piece.length; i++) { const P = piece[i]; const x = P % W; for (const Q of [x ? P - 1 : -1, x < W - 1 ? P + 1 : -1, P - W, P + W]) { if (Q < 0 || Q >= body.length || !body[Q]) { edge++; continue; } if (!seen[Q]) { seen[Q] = 1; piece.push(Q); } } }
            // A strip along an area that is hatched itself is where its lines run over the boundary.
            if (piece.length < fewest || 4 * piece.length / edge < 3 * gap) continue;
            const m = new Map(); for (const P of piece) { mask[P] = pieces.length; taken[P] = 1; const p = spot(P); if (hatched.cover[p]) m.set(hatched.cover[p], (m.get(hatched.cover[p]) || 0) + 1); if (hatched.across[p]) m.set(-hatched.across[p], (m.get(-hatched.across[p]) || 0) + 1); }
            pieces.push({ n: piece.length, hatch: hatchBy(m, piece.length) || like(c), first: S });
          }
          if (pieces.length < 2) continue;
          const lines2 = linesOf(mask, W, H); straightened(lines2.arcs, lines2.V, null, () => Math.max(0.8 * MM, 0.4 * gap)); const found = ringsOf(lines2, pieces.length);
          pieces.forEach((x, i) => {
            if (!x || !found[i].length) return; const r = regions[label[x.first]];
            const rs = found[i].slice().sort((a, b) => Math.abs(b.area) - Math.abs(a.area)).map((q) => hatcher.cornered(hatcher.untoothed(q.pts, hatched.kinds[c - 1].angle, gap), 2.6 * gap, hatched.kinds[c - 1].angle).map(round)).filter((q) => q.length > 2);
            if (rs.length) out.push({ rings: rs, area: x.n * k * k, colour: paper(r) ? '' : '#' + r.colour.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join(''), seen: 0, sign: 'hatch', hatch: x.hatch, part: true });
          });
        }
        return out;
      }
      return { areas, boundary: boundaryOf(chosen, regions, net, W, H, label, shape, seenOf, small, MM), pen, mm, cut };
    }
    /**
     * The outline of what is painted, for a sheet whose plan is coloured by hand or pale on a map without colour: the painted areas
     * with the streets between them, which had no colour. The gaps up to twice GAP are closed and what lies within is filled; an area
     * that is mostly inside is so to its own edge, and one that goes on out over the map is cut across.
     */
    function paintedOutline(painted, regions, W, H, label, shape, small, MM) {
      const GAP = 10; const c = Math.max(1, Math.round(MM / 2)); const w = Math.ceil(W / c) + 2; const h = Math.ceil(H / c) + 2; const reach = Math.min(240, Math.round(3 * GAP * MM / c)); const own = new Set(painted); const n = w * h;
      const cells = new Uint8Array(n); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (own.has(label[y * W + x])) cells[(Math.floor(y / c) + 1) * w + Math.floor(x / c) + 1]++;
      const hit = (p) => cells[p] * 2 >= c * c; const flood = (from, fits, put) => { const stack = [from]; put(from); let size = 0; while (stack.length) { const p = /** @type {number} */ (stack.pop()); size++; const x = p % w; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && fits(q)) { put(q); stack.push(q); } } return size; };
      const free = new Uint8Array(n); for (let p = 0; p < n; p++) free[p] = hit(p) ? 0 : 1;
      const far = kit.depth(free, w, h); const wide = new Uint8Array(n); for (let p = 0; p < n; p++) wide[p] = far[p] > reach ? 0 : 1;
      const back = kit.depth(wide, w, h); const body = new Uint8Array(n); for (let p = 0; p < n; p++) body[p] = !free[p] || back[p] > reach ? 1 : 0;
      // What hangs together by a thread is not together.
      const opened = (on, wo, ho, thin) => { const deep = kit.depth(on, wo, ho); const core = new Uint8Array(on.length); for (let p = 0; p < core.length; p++) core[p] = deep[p] > thin ? 0 : 1; const back2 = kit.depth(core, wo, ho); for (let p = 0; p < core.length; p++) if (on[p] && back2[p] > thin) on[p] = 0; };
      opened(body, w, h, 3 * Math.max(1, Math.round(1.5 * MM / c)));
      const part = new Int32Array(n); let best = 0; let most = 0; let id = 0; for (let p = 0; p < n; p++) if (body[p] && !part[p]) { id++; let paint = 0; flood(p, (q) => body[q] && !part[q], (q) => { part[q] = id; if (!free[q]) paint++; }); if (paint > most) { most = paint; best = id; } }
      if (!best) return null;
      const outside = new Uint8Array(n); flood(0, (q) => !outside[q] && part[q] !== best, (q) => { outside[q] = 1; });
      const inside = (P) => !outside[(Math.floor(((P - P % W) / W) / c) + 1) * w + Math.floor((P % W) / c) + 1]; const held = new Float64Array(regions.length); for (let P = 0; P < label.length; P++) if (inside(P)) held[label[P]]++;
      // Only what is a piece of its own is cut out of an area that goes on outside, never the edge along a painted one.
      const mask = new Int32Array(W * H); const piece = new Uint8Array(W * H); for (let P = 0; P < label.length; P++) { if (held[label[P]] > 0.8 * regions[label[P]].n) mask[P] = 1; else if (inside(P)) piece[P] = 1; }
      opened(piece, W, H, 3 * Math.max(2, Math.round(0.8 * MM))); for (let P = 0; P < piece.length; P++) if (piece[P]) mask[P] = 1;
      const net = linesOf(mask, W, H); straightened(net.arcs, net.V, null, () => 0.8 * MM);
      const ring = ringsOf(net, 2)[1].filter((x) => x.area > 0).sort((a, b) => b.area - a.area)[0]; if (!ring) return null;
      let all = 0; let seen = 0; const near = (x, y) => { for (let b = -3; b <= 2; b++) for (let a = -3; a <= 2; a++) { const [i, j] = [x + a, y + b]; if (i >= 0 && j >= 0 && i < W && j < H && small[j * W + i]) return true; } return false; };
      for (const j of ring.arcs) for (const p of net.arcs[j].pts) { all++; if (near(p[0], p[1])) seen++; }
      return { rings: shape([ring]), seen: all ? Math.round(seen / all * 100) / 100 : 0, parts: painted.length };
    }
    /** The plan's outline as a proposal: round the largest group of areas that lie together, the coloured ones first where the sheet has colours. */
    function boundaryOf(chosen, regions, net, W, H, label, shape, seenOf, small, MM) {
      const sum = (l) => l.reduce((s, i) => s + regions[i].n, 0);
      const largest = (list) => {
        const live = new Set(list); let best = /** @type {number[]} */ ([]); const seen = new Set();
        for (const i of live) { if (seen.has(i)) continue; const group = [i]; seen.add(i); for (let k = 0; k < group.length; k++) for (const j of regions[group[k]].next.keys()) if (live.has(j) && !seen.has(j)) { seen.add(j); group.push(j); } if (sum(group) > sum(best)) best = group; }
        return best;
      };
      // An outline drawn all the way round in a broader line than those within is the plan's own, whatever has a colour.
      const broad = (group) => {
        const own = new Set(group); const d = kit.depth(small, W, H); const out = []; const within = [];
        for (const a of net.arcs) { const [l, r] = [own.has(a.left), own.has(a.right)]; if (l || r) for (const c of a.pts) { let m = 0; for (let y = -3; y <= 2; y++) for (let x = -3; x <= 2; x++) { const [i, j] = [c[0] + x, c[1] + y]; if (i >= 0 && j >= 0 && i < W && j < H) m = Math.max(m, d[j * W + i]); } (l !== r ? out : within).push(m); } }
        const at = (v, q) => v.sort((p, q2) => p - q2)[Math.floor(v.length * q)] || 0; return within.length > 0 && at(out, 0.02) > 0 && at(out, 0.25) >= 1.35 * at(within, 0.5);
      };
      // Where most of what hangs together has no colour, that is the map around the plan: then the colours tell.
      const best = largest(chosen); const painted = chosen.filter((i) => regions[i].kind !== 0);
      const colour = sum(best.filter((i) => regions[i].kind !== 0));
      if (painted.length && (colour < 0.9 * sum(painted) || (colour < 0.6 * sum(best) && !broad(best)))) { const got = paintedOutline(painted, regions, W, H, label, shape, small, MM); if (got) return got; }
      if (best.length < 2) return null;
      const own = new Set(best); const arcs = net.arcs.map((a) => Object.assign({}, a, { left: own.has(a.left) ? 1 : 0, right: own.has(a.right) ? 1 : 0 })); const keep = arcs.map((a) => a.left !== a.right);
      const starts = new Map(); for (const [k, v] of net.starts) if (keep[v[0]]) starts.set(k, v);
      const rings = ringsOf({ arcs: arcs.map((a, i) => (keep[i] ? a : Object.assign(a, { left: 0, right: 0 }))), starts }, 2)[1]; if (!rings.length) return null;
      rings.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
      return { rings: shape(rings.slice(0, 1)), seen: Math.round(seenOf(rings.slice(0, 1)) * 100) / 100, parts: best.length };
    }
    return { trace };
  }

  D.define('data/plan-trace', ['data/scan-lines', 'data/scan-hatch'], (scanLines, scanHatch) => {
    /** @param {any} message @param {AbortSignal} [signal] @returns {Promise<any>} */
    function run(message, signal) {
      return new Promise((resolve, reject) => {
        const stopped = () => new DOMException('stopped', 'AbortError');
        if (signal && signal.aborted) { reject(stopped()); return; }
        const source = scanLines.kernel.toString() + '\n' + scanHatch.kernel.toString() + '\n' + dataspatiumPlanTrace.toString() + '\nself.onmessage = function (ev) { try { self.postMessage({ ok: true, result: dataspatiumPlanTrace(dataspatiumScanLines(), dataspatiumHatch()).trace(ev.data) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'plan-trace', source, name: 'plan-trace', net: 'none' });
        const end = (fn, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); fn(value); };
        const stop = () => end(reject, stopped());
        if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = (ev) => { const m = ev.data; if (!m || m.ok === undefined) return; if (m.ok) end(resolve, m.result); else end(reject, new Error(/^scan(photo|empty)$/.test(m.error) ? D.t('model.plan.parts.err.' + m.error) : m.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(message, [message.rgba.buffer]);
      });
    }
    /** The page's own lines as segments in the picture's pixels: what a program drew, its straight pieces. @param {any} drawing data/pdf-lines' @param {number} width the picture's @returns {number[][]} */
    function segmentsOf(drawing, width) {
      const k = width / drawing.size[0]; const top = drawing.size[1]; const out = [];
      for (const x of drawing.items) {
        if (!x.pts || x.kind === 'text') continue; const pts = x.closed ? x.pts.concat([x.pts[0]]) : x.pts;
        for (let i = 0; i + 1 < pts.length && out.length < 400000; i++) { const s = [pts[i][0] * k, (top - pts[i][1]) * k, pts[i + 1][0] * k, (top - pts[i + 1][1]) * k]; if (Math.hypot(s[2] - s[0], s[3] - s[1]) > 0.5) out.push(s); }
      }
      return out;
    }
    return { run, segmentsOf, kernel: () => dataspatiumPlanTrace(scanLines.kernel(), scanHatch.kernel()) };
  });
})();
