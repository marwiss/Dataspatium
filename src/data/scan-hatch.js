// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hatching in a scanned map: parallel lines at an even distance that fill an area (P-1220, P-1279). The lines hang together with the
 * boundaries they run against as one piece of ink, and cut the area into strips; found here, they are taken out before the areas are
 * looked for, and what they cover is known.
 *
 * `dataspatiumHatch` is a standalone function without outer references, for the workers of data/plan-trace and data/colour-areas. The way:
 * in a round window moved over the sheet the ink is summed along every direction; where the sums stand as an even comb the window is
 * hatched, with a direction and a distance. From there the lines are followed pixel by pixel into the windows around. A pixel that a line
 * in another direction runs through as well, a boundary, stays.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumHatch() {
    'use strict';
    /** The fewest lines beside each other that are a hatching, how much of a line has to be drawn, and how unlike the distances may be. */
    const LINES = 4; const DRAWN = 0.7; const EVEN = 0.22;
    /** The smallest body of hatching that is looked for without being pointed out, in square millimetres of paper: words and tables are lines beside each other too. */
    const BODY = 60;

    /** The comb that sums along a direction make (a line one pixel wide that slants is shared by two of the sums): the distance between the lines and their width, or null. @param {Float64Array} sums how much of each line is ink @param {number} least @param {number} most the distances looked for @param {number} [lines] the fewest lines */
    function combOf(sums, least, most, lines = LINES) {
      const n = sums.length; const peaks = []; let from = -1;
      for (let i = 0; i <= n; i++) { const on = i < n && sums[i] >= DRAWN * 0.5; if (on && from < 0) from = i; if (!on && from >= 0) { let top = 0; let at = 0; let all = 0; for (let j = from; j < i; j++) { top = Math.max(top, sums[j]); at += j * sums[j]; all += sums[j]; } if (top >= DRAWN || (top >= 0.6 * DRAWN && all >= DRAWN + 0.05)) peaks.push([at / all, i - from]); from = -1; } }
      if (peaks.length < lines) return null;
      const gaps = peaks.slice(1).map((p, i) => p[0] - peaks[i][0]); const gap = gaps.slice().sort((a, b) => a - b)[gaps.length >> 1]; if (gap < least || gap > most) return null;
      const width = peaks.map((p) => p[1]).sort((a, b) => a - b)[peaks.length >> 1]; if (width > 0.55 * gap) return null;
      // As many in a row as it takes, with hardly any ink between them.
      let run = 1; let best = 1; let first = 0; let start = 0; gaps.forEach((g, i) => { if (Math.abs(g - gap) <= Math.max(1.2, EVEN * gap)) { run++; if (run > best) { best = run; start = first; } } else { run = 1; first = i + 1; } });
      if (best < lines || best < 0.6 * peaks.length) return null;
      let between = 0; let m = 0; for (let i = start; i < start + best - 1; i++) { const c = (peaks[i][0] + peaks[i + 1][0]) / 2; const r = Math.max(0, (gap - width) / 2 - 1.5); for (let j = Math.ceil(c - r); j <= c + r; j++) if (j >= 0 && j < n) { between += sums[j]; m++; } }
      if (m && between / m > 0.3) return null;
      return { gap, width, n: best };
    }

    /** The size in pixels of the largest piece that hangs together, seen in squares of `side` pixels that are at least half filled: where other lines cross it is cut to bits. @param {Uint8Array} full @param {number} fw @param {number} fh @param {number} side */
    function widest(full, fw, fh, side) {
      const w = Math.ceil(fw / side); const h = Math.ceil(fh / side); let on = full;
      if (side > 1) { const sum = new Uint32Array(w * h); for (let p = 0; p < full.length; p++) if (full[p]) { const x = p % fw; sum[Math.floor((p - x) / fw / side) * w + Math.floor(x / side)]++; } on = Uint8Array.from(sum, (v) => (2 * v >= side * side ? 1 : 0)); }
      const seen = new Uint8Array(on.length); let most = 0;
      for (let s = 0; s < on.length; s++) { if (!on[s] || seen[s]) continue; const stack = [s]; seen[s] = 1; let n = 0; while (stack.length) { const p = /** @type {number} */ (stack.pop()); n++; const x = p % w; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < on.length && on[q] && !seen[q]) { seen[q] = 1; stack.push(q); } } if (n > most) most = n; }
      return most * side * side;
    }
    /**
     * @param {Uint8Array} ink 1 where something is drawn @param {number} w @param {number} h
     * @param {{mm: number, angle?: number, gap?: number, across?: number}} o mm: pixels per millimetre of paper; angle and gap: only a hatching like this one; across: the direction of lines known to cross it
     * @returns {{lines: Uint8Array, cover: Uint8Array, across: Uint8Array, kinds: Array<{angle: number, gap: number, n: number, width: number}>}} lines: the hatching's own
     *   pixels; cover: for each pixel which of `kinds` (from 1) covers it, 0 none; across: the kind that crosses that one there
     */
    function find(ink, w, h, o) {
      const got = once(ink, w, h, o); if (o.angle !== undefined || !got.kinds.length) return got;
      const n = got.kinds.length;
      /** What each kind from a number on covers without the small holes where other lines cross it: put with what it covers, or with what crosses there. */
      const fill = (first) => {
        const boxes = got.kinds.map(() => [w, h, -1, -1]); for (let p = 0; p < w * h; p++) if (got.cover[p]) for (const id of [got.cover[p], got.across[p]]) if (id >= first) { const b = boxes[id - 1]; const x = p % w; const y = (p - x) / w; if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; b[3] = y; }
        boxes.forEach((b, i) => {
          if (b[2] < 0) return; const id = i + 1; const [bw, bh] = [b[2] - b[0] + 1, b[3] - b[1] + 1]; const own = new Uint8Array(bw * bh); const at = (q) => (b[1] + Math.floor(q / bw)) * w + b[0] + q % bw; for (let q = 0; q < own.length; q++) if (got.cover[at(q)] === id || got.across[at(q)] === id) own[q] = 1;
          const body = closed(own, bw, bh, 0.7 * got.kinds[i].gap); for (let q = 0; q < own.length; q++) if (body[q] && !own[q]) put(at(q), id);
        });
      };
      const put = (p, id) => { if (!got.cover[p]) got.cover[p] = id; else if (got.cover[p] !== id && !got.across[p]) got.across[p] = id; };
      fill(1);
      // Where only one way of a cross-hatching stood out, the other does when its lines are gone.
      const left = new Uint8Array(w * h); for (let p = 0; p < left.length; p++) left[p] = ink[p] && got.cover[p] && !got.across[p] && !got.lines[p] ? 1 : 0;
      const more = once(left, w, h, Object.assign({ within: true }, o));
      if (more.kinds.length && n + more.kinds.length < 255) {
        const ids = more.kinds.map((k) => { const i = got.kinds.findIndex((x) => { const d = Math.abs(x.angle - k.angle); return Math.min(d, 180 - d) <= 5 && Math.abs(x.gap - k.gap) <= 0.2 * x.gap; }); return i < 0 ? got.kinds.push(k) : i + 1; });
        for (let p = 0; p < left.length; p++) { if (more.lines[p]) got.lines[p] = 1; if (more.cover[p]) put(p, ids[more.cover[p] - 1]); }
        fill(1);
      }
      // The points where the lines cross were left as a boundary's would be: small as they are, they are the hatching's too, no dots.
      const seen = new Uint8Array(w * h);
      for (let s = 0; s < ink.length; s++) {
        if (!got.across[s] || !ink[s] || got.lines[s] || seen[s]) continue; const most = (2.5 * Math.max(got.kinds[got.cover[s] - 1].width, got.kinds[got.across[s] - 1].width) + 1.5) ** 2; const piece = [s]; seen[s] = 1; let within = 1;
        for (let i = 0; i < piece.length; i++) { const p = piece[i]; const x = p % w; for (let b = -w; b <= w; b += w) for (let a = -1; a <= 1; a++) { const q = p + a + b; if (x + a < 0 || x + a >= w || q < 0 || q >= ink.length || !ink[q] || got.lines[q] || seen[q]) continue; seen[q] = 1; piece.push(q); if (got.across[q]) within++; } }
        if (piece.length <= most && 2 * within >= piece.length) for (const p of piece) got.lines[p] = 1;
      }
      return got;
    }
    /** The hatchings that stand out by themselves; the parameters and the answer are those of `find`. @param {Uint8Array} ink @param {number} w @param {number} h @param {any} o */
    function once(ink, w, h, o) {
      const lines = new Uint8Array(w * h); const cover = new Uint8Array(w * h); const across = new Uint8Array(w * h); const kinds = /** @type {any[]} */ ([]); const none = { lines, cover, across, kinds };
      const least = Math.max(4, 0.6 * o.mm); const most = Math.max(14, 3.5 * o.mm); const R = Math.round(Math.max(26, 6.5 * o.mm, 2.6 * (o.gap || 0))); const step = R;
      if (w < 2 * R || h < 2 * R) return none;
      const like = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
      const dirs = Array.from({ length: 180 }, (_x, a) => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
      const sums = new Float64Array(2 * R + 1); const chord = Float64Array.from(sums, (_x, i) => 2 * Math.sqrt(Math.max(0, R * R - (i - R) * (i - R)))); const px = []; const lie = Math.floor(0.9 * R);
      const summed = (a, thin) => { sums.fill(0); const [c, s] = dirs[a]; for (let i = 0; i < px.length; i += 2 * thin) sums[Math.round(-s * px[i] + c * px[i + 1]) + R] += thin; const out = new Float64Array(2 * lie + 1); for (let i = 0; i < out.length; i++) { const j = i + R - lie; out[i] = Math.min(1, sums[j] / chord[j]); } return out; };
      // The windows with a comb of their own.
      const gx = Math.floor((w - 1) / step) + 1; const gy = Math.floor((h - 1) / step) + 1; const found = /** @type {any[]} */ (new Array(gx * gy).fill(null)); const seeds = [];
      for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
        const cx = Math.min(w - R - 1, Math.max(R, i * step)); const cy = Math.min(h - R - 1, Math.max(R, j * step)); px.length = 0;
        for (let y = -R; y <= R; y++) { const half = Math.floor(Math.sqrt(R * R - y * y)); const row = (cy + y) * w + cx; for (let x = -half; x <= half; x++) if (ink[row + x]) px.push(x, y); }
        const share = px.length / 2 / (Math.PI * R * R); if (share < 0.04 || share > 0.6) continue;
        // The directions whose sums differ most, then degree by degree around them.
        const thin = Math.max(1, Math.floor(px.length / 2 / 700)); const rough = [];
        for (let a = 0; a < 180; a += 4) { if (o.angle !== undefined && like(a, o.angle) > 12) continue; const v = summed(a, thin); let q = 0; for (let t = 1; t < v.length; t++) q += (v[t] - v[t - 1]) ** 2; rough.push([q, a]); }
        rough.sort((a, b) => b[0] - a[0]); let best = null;
        for (const [, a0] of rough.slice(0, 3)) for (let d = -4; d <= 4; d++) {
          const a = (a0 + d + 180) % 180; const v = summed(a, 1); const got = combOf(v, least, most); if (!got) continue; if (o.gap && Math.abs(got.gap - o.gap) > 0.35 * o.gap) continue;
          let q = 0; for (let t = 1; t < v.length; t++) q += (v[t] - v[t - 1]) ** 2; if (!best || q > best.q) best = Object.assign(got, { angle: a, q });
        }
        if (best) { found[j * gx + i] = best; seeds.push(j * gx + i); }
      }
      if (!seeds.length) return none;
      // One and the same hatching has one direction and one distance over the sheet.
      for (const s of seeds) { const f = found[s]; let k = kinds.find((x) => like(x.angle, f.angle) <= 5 && Math.abs(x.gap - f.gap) <= 0.2 * x.gap); if (!k) { if (kinds.length > 200) { f.kind = null; continue; } k = { angle: f.angle, gap: f.gap, width: f.width, n: 0, at: [] }; kinds.push(k); } k.n++; k.at.push(s); f.kind = k; }
      // Its direction is that of its windows together: a degree wrong, and a thin line is lost on its way.
      const middle = (v) => v.sort((a, b) => a - b)[v.length >> 1]; for (const k of kinds) { const all = k.at.map((s) => found[s]); const first = k.angle; k.angle = (first + Math.round(all.reduce((v, f) => v + ((f.angle - first + 270) % 180) - 90, 0) / all.length) + 180) % 180; k.gap = middle(all.map((f) => f.gap)); }
      const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && ink[y * w + x] === 1;
      /** How far ink goes from a point in a direction and back; `aside`: a step to the side allowed. */
      const run = (x, y, c, s, far, aside) => { const [i, j] = !aside ? [0, 0] : Math.abs(c) > Math.abs(s) ? [0, 1] : [1, 0]; let n = 1; for (const way of [1, -1]) for (let r = 1; r <= far; r++) { const a = Math.round(x + way * r * c); const b = Math.round(y + way * r * s); if (on(a, b) || (aside && (on(a + i, b + j) || on(a - i, b - j)))) n++; else break; } return n; };
      const bodies = /** @type {any[]} */ ([]);
      kinds.forEach((k, id) => {
        const gap = k.gap; const long = Math.ceil(1.6 * gap); const own = new Uint8Array(w * h); const [c, s] = dirs[k.angle]; const fine = [-3, 0, 3].map((d) => dirs[(k.angle + d + 180) % 180]);
        const others = []; const ways = o.across === undefined ? [] : [dirs[o.across]]; for (let d = 14; d <= 166; d += 8) others.push(dirs[(k.angle + d) % 180]); for (const x of kinds) if (x !== k && x.n > 2 && ways.length < 8 && like(x.angle, k.angle) >= 14) ways.push(dirs[x.angle]); const wide = Math.max(3, 1.7 * k.width + 1);
        const along = (x, y, far) => Math.max(...fine.map((u) => run(x, y, u[0], u[1], far, o.within)));
        const crossed = (x, y) => others.some((u) => run(x, y, u[0], u[1], Math.ceil(2.2 * gap), false) >= Math.max(2.4 * wide, 1.9 * gap)) || ways.some((u) => run(x, y, u[0], u[1], Math.ceil(2.2 * gap), true) >= Math.max(2.4 * wide, 1.9 * gap));
        const beside = (x, y) => { for (const way of [1, -1]) for (let r = Math.floor(gap * (1 - EVEN) - 1); r <= Math.ceil(gap * (1 + EVEN) + 1); r++) { const a = Math.round(x - way * r * s); const b = Math.round(y + way * r * c); if (on(a, b) && along(a, b, long) >= 0.9 * gap) return true; } return false; };
        const test = (x, y) => along(x, y, long) >= 1.2 * gap && run(x, y, -s, c, Math.ceil(wide), false) <= wide && beside(x, y) && !crossed(x, y);
        // From the windows that are hatched out into those around, as long as lines of it are found there.
        const seen = new Set(k.at); const queue = k.at.slice(); const half = Math.ceil(step / 2);
        while (queue.length) {
          const g = /** @type {number} */ (queue.pop()); const i = g % gx; const j = (g - i) / gx; let any = 0;
          for (let y = Math.max(0, j * step - half); y < Math.min(h, j * step + half + 1); y++) for (let x = Math.max(0, i * step - half); x < Math.min(w, i * step + half + 1); x++) if (ink[y * w + x] && !own[y * w + x] && test(x, y)) { own[y * w + x] = 1; any++; }
          if (any > 1.2 * gap) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const [p, q] = [i + a, j + b]; if (p >= 0 && q >= 0 && p < gx && q < gy && !seen.has(q * gx + p)) { seen.add(q * gx + p); queue.push(q * gx + p); } }
        }
        // What lies between two of its lines is covered; the lines' own rough edges and short ends go with them.
        const far = Math.ceil(gap * (1 + EVEN) + 2); const mine = new Uint8Array(w * h); const all = []; for (let p = 0; p < own.length; p++) if (own[p]) all.push(p);
        const steps = Array.from({ length: far + 1 }, (_x, r) => [Math.round(-r * s), Math.round(r * c)]);
        for (const p of all) { const x = p % w; const y = (p - x) / w; for (let r = Math.max(2, Math.floor(gap * 0.6)); r <= far; r++) { const a = x + steps[r][0]; const b = y + steps[r][1]; if (a < 0 || b < 0 || a >= w || b >= h) break; if (own[b * w + a]) { for (let q = 0; q <= r; q++) mine[(y + steps[q][1]) * w + x + steps[q][0]] = 1; break; } } }
        const body = Math.max(BODY * o.mm * o.mm, (LINES * gap) ** 2); if (o.angle === undefined) { let n = 0; for (let p = 0; p < mine.length; p++) n += mine[p]; if (2 * n < body) return; } const whole = o.angle !== undefined || widest(mine, w, h, 1) >= body;
        if (whole || widest(mine, w, h, Math.ceil(gap)) >= body) bodies.push({ k, id, own, mine, all, crossed, whole: whole || o.within });
      });
      // A body that other lines cut to bits is one only where those are a hatching as well.
      const share = (a, b) => { let n = 0; let both = 0; for (let p = 0; p < a.length; p++) if (a[p]) { n++; if (b[p]) both++; } return both / Math.max(1, n); };
      for (const { k, id, own, mine, all, crossed } of bodies.filter((b) => b.whole || bodies.some((x) => x !== b && share(b.mine, x.mine) >= 0.35))) {
        const gap = k.gap;
        for (let p = 0; p < mine.length; p++) if (mine[p]) { if (!cover[p]) cover[p] = id + 1; else if (!across[p]) across[p] = id + 1; }
        for (let turn = 0, edge = all; turn < Math.ceil(gap); turn++) { const edges = turn <= Math.ceil(k.width / 2); const next = []; for (const p of edge) { const x = p % w; const y = (p - x) / w; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!on(x + a, y + b)) continue; const q = (y + b) * w + x + a; if (own[q] || !(edges || mine[q]) || crossed(x + a, y + b)) continue; own[q] = 1; next.push(q); } } if (!next.length) break; edge = next; }
        for (let p = 0; p < own.length; p++) if (own[p]) lines[p] = 1;
      }
      return { lines, cover, across, kinds: kinds.map((k) => ({ angle: k.angle, gap: Math.round(k.gap * 10) / 10, n: k.n, width: k.width })) };
    }
    /**
     * What is hatched as one body: the holes between the lines and the notches along the edges, where a line ends before the next begins, are filled.
     * @param {Uint8Array} on @param {number} w @param {number} h @param {number} reach how wide a gap is filled @returns {Uint8Array}
     */
    function closed(on, w, h, reach) {
      const m = Math.ceil(reach) + 2; const W = w + 2 * m; const H = h + 2 * m; const far = 3 * reach;
      /** The distance, three to a cell, from each cell to the nearest one that is `of`. */
      const depth = (src, of) => {
        const d = new Int32Array(W * H); for (let p = 0; p < d.length; p++) d[p] = src[p] === of ? 0 : 1 << 20;
        for (let y = 1; y < H; y++) for (let x = 1; x < W - 1; x++) { const p = y * W + x; d[p] = Math.min(d[p], d[p - 1] + 3, d[p - W] + 3, d[p - W - 1] + 4, d[p - W + 1] + 4); }
        for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x > 0; x--) { const p = y * W + x; d[p] = Math.min(d[p], d[p + 1] + 3, d[p + W] + 3, d[p + W + 1] + 4, d[p + W - 1] + 4); }
        return d;
      };
      const wide = new Uint8Array(W * H); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on[y * w + x]) wide[(y + m) * W + x + m] = 1;
      const out = depth(wide, 1); for (let p = 0; p < out.length; p++) wide[p] = out[p] <= far ? 1 : 0;
      const back = depth(wide, 0); const body = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (back[(y + m) * W + x + m] > far) body[y * w + x] = 1;
      return body;
    }
    /**
     * The hatching in a small picture round a place that was pointed out, a box of a legend: rectangles round the middle, from small to large, until lines enough
     * lie evenly in one; larger ones make the distance surer.
     * @param {Uint8ClampedArray|Uint8Array} rgba @param {number} side the picture is a square, `side` pixels wide
     * @param {(a: number[], b: number[]) => number} apart how unlike two colours are
     * @returns {{angle: number, gap: number, line: number[], ground: number[], across?: {angle: number, gap: number}}|null} line: the lines' colour; ground: that between them; across: the lines that cross them
     */
    function legendOf(rgba, side, apart) {
      const mid = (side - 1) / 2; const at = (x, y) => { const q = (y * side + x) * 4; return [rgba[q], rgba[q + 1], rgba[q + 2]]; }; const apartBy = (a, b) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b));
      const common = (list) => { const bins = new Map(); for (const c of list) { const k = (c[0] >> 4) * 256 + (c[1] >> 4) * 16 + (c[2] >> 4); const b = bins.get(k); if (b) { b[3]++; b[0] += c[0]; b[1] += c[1]; b[2] += c[2]; } else bins.set(k, [c[0], c[1], c[2], 1]); } const b = Array.from(bins.values()).sort((p, q) => q[3] - p[3])[0]; return b ? [b[0] / b[3], b[1] / b[3], b[2] / b[3]] : null; };
      const sizes = [8, 11, 15, 20, 27, 36].filter((v) => v <= mid); const rects = sizes.flatMap((a) => sizes.map((b) => [a, b])).filter(([a, b]) => Math.max(a, b) <= 3 * Math.min(a, b)).sort((p, q) => p[0] * p[1] - q[0] * q[1]);
      /** The lines that stand out, or (`first`) those that cross these. @param {any} [first] */
      const look = (first) => { let best = null; for (const [hx, hy] of rects) {
        const px = []; for (let y = Math.ceil(mid - hy); y <= mid + hy; y++) for (let x = Math.ceil(mid - hx); x <= mid + hx; x++) px.push([x - mid, y - mid, at(x, y)]);
        const ground = common(px.map((p) => p[2])); if (!ground) continue; const other = px.filter((p) => apart(p[2], ground) > 40); if (other.length < 0.05 * px.length) continue;
        const line = /** @type {number[]} */ (common(other.map((p) => p[2]))); const on = px.filter((p) => apart(p[2], line) < apart(p[2], ground)); if (on.length > 0.6 * px.length) continue;
        const R = Math.ceil(Math.hypot(hx, hy)); let own = null;
        for (let a = 0; a < 180; a += 2) {
          if ((best && apartBy(a, best.angle) > 6) || (first && apartBy(a, first.angle) < 20)) continue;
          const [c, s] = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]; const sums = new Float64Array(2 * R + 1); const all = new Float64Array(2 * R + 1); const put = (t, p) => { t[Math.round(-s * p[0] + c * p[1]) + R]++; };
          for (const p of px) put(all, p); for (const p of on) put(sums, p); const list = []; for (let i = 0; i < all.length; i++) if (all[i] >= 7) list.push(sums[i] / all[i]);
          const v = Float64Array.from(list); const got = combOf(v, 3, 26, 3); if (!got || (best && Math.abs(got.gap - best.gap) > 0.3 * best.gap)) continue;
          let q = 0; for (let t = 1; t < v.length; t++) q += (v[t] - v[t - 1]) ** 2; q /= v.length; if (!own || q > own.q) own = { q, angle: a, gap: got.gap, n: got.n, line, ground, box: best ? best.box : [hx, hy] };
        }
        if (own) best = own;
      } return best; };
      /**
       * Whether anything crosses the lines: ink midway between them, in the smallest rectangle they were found in. Wide lines far apart look like others at a low angle
       * to them where only a few are seen (P-1127). @param {any} x
       */
      const crossed = (x) => {
        const [c, s] = [Math.cos(x.angle * Math.PI / 180), Math.sin(x.angle * Math.PI / 180)]; const px = []; let [u, v] = [0, 0];
        for (let j = Math.ceil(mid - x.box[1]); j <= mid + x.box[1]; j++) for (let i = Math.ceil(mid - x.box[0]); i <= mid + x.box[0]; i++) { const p = at(i, j); const on = apart(p, x.line) < apart(p, x.ground); const w = 2 * Math.PI * (-s * (i - mid) + c * (j - mid)) / x.gap; px.push([w, on]); if (on) { u += Math.cos(w); v += Math.sin(w); } }
        const at0 = Math.atan2(v, u); const between = px.filter((p) => Math.cos(p[0] - at0) < -0.5); return between.filter((p) => p[1]).length >= 0.06 * between.length;
      };
      // Upright strokes beside each other are letters, until there are many of them.
      const sure = (x) => !!x && ((x.angle % 90 > 5 && x.angle % 90 < 85) || x.n > 4); const best = look(); if (!sure(best)) return null; const more = crossed(best) ? look(best) : null; const round = (v) => Math.round(v * 10) / 10;
      return Object.assign({ angle: best.angle, gap: round(best.gap), line: best.line.map(Math.round), ground: best.ground.map(Math.round) }, sure(more) && apart(more.line, best.line) < 40 ? { across: { angle: more.angle, gap: round(more.gap) } } : {});
    }
    /**
     * The teeth along a side that runs at a low angle to the lines: each line ends at the side a good bit before the next one does, and the body falls back
     * between them. What lies between two such ends is filled. @param {number[][]} ring @param {number} angle the lines' direction @param {number} gap @returns {number[][]}
     */
    function untoothed(ring, angle, gap) {
      const size = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0); const way = Math.sign(size(ring)); let out = ring.slice();
      for (let i = 0, still = 0; out.length > 4 && still < out.length; i = (i + 1) % out.length) {
        const n = out.length; const [a, b, c] = [out[(i + n - 1) % n], out[i % n], out[(i + 1) % n]]; const u = [c[0] - a[0], c[1] - a[1]]; const l = Math.hypot(u[0], u[1]) || 1;
        const deep = way * (u[0] * (b[1] - a[1]) - u[1] * (b[0] - a[0])) / l; const slant = Math.abs(Math.sin(Math.atan2(u[1], u[0]) - angle * Math.PI / 180));
        if ((Math.abs(deep) <= 0.06 * gap && l <= 12 * gap) || (deep > 0.15 * gap && deep <= 1.2 * gap && l <= Math.min(8 * gap, 1.35 * gap / Math.max(0.05, slant)))) { out.splice(i % n, 1); still = 0; i = (i + out.length - 2) % out.length; } else still++;
      }
      return out;
    }
    /** The corners of a hatched body: the last line before a corner cuts it off, so a short side between two long ones gives way to the point where they meet. @param {number[][]} ring @param {number} most the longest side that does; one along the lines may be longer @param {number} [angle] the lines' direction @returns {number[][]} */
    function cornered(ring, most, angle) {
      let out = ring.slice(); const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let i = 0; i < out.length && out.length > 4; i++) {
        const n = out.length; const [a, b, c, d] = [0, 1, 2, 3].map((k) => out[(i + k) % n]); const mid = len(b, c); const reach = angle !== undefined && Math.abs(Math.sin(Math.atan2(c[1] - b[1], c[0] - b[0]) - angle * Math.PI / 180)) < 0.15 ? 1.7 * most : most; if (mid > reach || len(a, b) < mid || len(c, d) < mid) continue;
        const [u, v] = [[b[0] - a[0], b[1] - a[1]], [d[0] - c[0], d[1] - c[1]]]; const den = u[0] * v[1] - u[1] * v[0]; if (Math.abs(den) < 0.7 * Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1])) continue;
        const k = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / den; const p = [a[0] + u[0] * k, a[1] + u[1] * k]; if (k < 1 || len(p, b) > reach || len(p, c) > reach || (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1] > 0) continue;
        out = out.map((q, j) => (j === (i + 1) % n ? p : q)).filter((_q, j) => j !== (i + 2) % n); i = -1;
      }
      return out;
    }
    return { find, combOf, closed, cornered, untoothed, legendOf };
  }

  D.define('data/scan-hatch', [], () => Object.assign({ kernel: dataspatiumHatch }, dataspatiumHatch()));
})();
