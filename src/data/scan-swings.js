// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The swings of the doors in a photographed drawing (P-2999, data/scan-lines): the thin light arc of a door is the first thing a photo
 * loses, and what is left of it is a few short strokes that make no arc. The leaf is drawn heavier. So each leaf found among the coloured
 * lines asks the picture itself: is there, with one of its ends as the hinge, a quarter of a circle that is a little darker than the paper
 * on both sides of it nearly all the way?
 *
 * `dataspatiumScanSwings` is a standalone function without outer references: it runs in data/scan-lines' worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumScanSwings() {
    'use strict';
    /** How much darker than the paper beside it a point of a swing is, at the paper's 255; the share of the swing that must be; and the least radius, as a share of the picture's long side. */
    const DARKER = 6; const WHOLE = 0.72; const SMALL = 0.008;
    const RAD = Math.PI / 180; const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

    /** What may be leaves, as their two ends and width: lines, long narrow surfaces, and such pieces on one line. @param {number[][][]} lines @param {number[][][][]} rings the sides of each edge @param {number} small how large a block is at most */
    function leavesOf(lines, rings, small) {
      const out = lines.map((l) => ({ a: l[0], b: l[1], t: 2 }));
      for (const ring of rings) {
        const pts = ring.map((s) => s[0]); let a = pts[0]; let b = pts[0]; let long = 0; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const d = dist(pts[i], pts[j]); if (d > long) { long = d; a = pts[i]; b = pts[j]; } }
        if (long < 8 || pts.length > 60) continue;
        const u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]; let lo = 0; let hi = 0; for (const p of pts) { const d = u[0] * (p[1] - a[1]) - u[1] * (p[0] - a[0]); lo = Math.min(lo, d); hi = Math.max(hi, d); }
        // The block at a hinge or a jamb is a place a leaf can go on to.
        if (hi - lo > Math.max(5, 0.45 * long)) { if (long < small) { const c = [0, 1].map((i) => pts.reduce((sum, p) => sum + p[i], 0) / pts.length); out.push({ a: c, b: c, t: long }); } continue; }
        const m = (lo + hi) / 2; out.push({ a: [a[0] - u[1] * m, a[1] + u[0] * m], b: [b[0] - u[1] * m, b[1] + u[0] * m], t: hi - lo });
      }
      return out;
    }

    /** Whether two swings are of one door: much the same quarter of a circle, or the one leaf seen from both its ends. */
    const same = (x, y) => { const mid = (q) => { const k = q.from + q.sweep / 2; return [q.c[0] + q.r * 0.7 * Math.cos(k), q.c[1] + q.r * 0.7 * Math.sin(k)]; }; return dist(mid(x), mid(y)) < 0.4 * Math.max(x.r, y.r); };
    /**
     * @param {{low: Uint8Array, width: number, height: number, lines: number[][][], rings: number[][][][], usual?: number}} o low: how much of the paper's light each pixel lacks; usual: the radius the doors have, looked for with it from the leaf's poorer traces too; the rest in pixels
     * @returns {Array<{c: number[], r: number, from: number, sweep: number, share: number}>} as data/scan-lines' arcs
     */
    function find(o) {
      const { low, width: w, height: h, usual = 0 } = o; const at = (x, y) => { const i = Math.round(x); const j = Math.round(y); return i >= 0 && j >= 0 && i < w && j < h ? low[j * w + i] : 0; };
      const most = usual ? 1.2 * usual : 0.12 * Math.max(w, h); const least = usual ? 0.72 * usual : Math.max(16, SMALL * Math.max(w, h));
      /** The share of a quarter circle that is drawn: its points between the leaf and the wall. */
      const share = (c, r, from, turn) => {
        const n = Math.max(10, Math.min(48, Math.round(r))); let got = 0; let gap = 0;
        for (let i = 0; i < n; i++) {
          const k = from + turn * (8 + 74 * i / (n - 1)) * RAD; const x = Math.cos(k); const y = Math.sin(k); const v = (d) => at(c[0] + (r + d) * x, c[1] + (r + d) * y);
          const on = Math.max(v(0), v(-1), v(1)); const beside = Math.max(Math.min(v(-3), v(-5)), Math.min(v(3), v(5)));
          if (on >= beside + DARKER) { got++; gap = 0; } else if (++gap > 0.3 * n) return 0;
          if (got + n - 1 - i < WHOLE * n) return 0;
        }
        return got / n;
      };
      /** The circle moved onto the middle of the line: a smaller one a little nearer lies on most of it too, and the door's width is its radius. */
      const fitted = (x) => {
        const n = Math.max(16, Math.min(64, Math.round(x.r))); const drawn = (cx, cy, r) => { let sum = 0; for (let i = 0; i < n; i++) { const k = x.from + (4 + 82 * i / (n - 1)) * RAD; const [u, v] = [Math.cos(k), Math.sin(k)]; const on = (d) => at(cx + (r + d) * u, cy + (r + d) * v); sum += Math.min(40, Math.max(0, on(0) - Math.max(Math.min(on(-3), on(-5)), Math.min(on(3), on(5))))); } return sum / n; };
        let c = x.c; let r = x.r; let most = drawn(c[0], c[1], r); const far = 0.35 * x.r;
        // The end of the leaf stays, and the hinge is looked for along it first.
        for (let q = 0.8 * x.r; q <= 1.3 * x.r; q += 1) { const [cx, cy] = [x.c[0] + (x.r - q) * Math.cos(x.dir), x.c[1] + (x.r - q) * Math.sin(x.dir)]; const got = drawn(cx, cy, q); if (got > most) { most = got; c = [cx, cy]; r = q; } }
        for (const step of [3, 1.5, 0.75]) for (let turns = 0, on = true; on && turns < 12; turns++) { on = false; for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 0, -1], [-1, 0, -1], [0, 1, -1], [0, -1, -1]]) { const [cx, cy, cr] = [c[0] + i * step, c[1] + j * step, r + k * step]; if (dist([cx, cy], x.c) > far || Math.abs(cr - x.r) > far) continue; const got = drawn(cx, cy, cr); if (got > most + 0.05) { most = got; c = [cx, cy]; r = cr; on = true; } } }
        return { c, r, drawn: most };
      };
      /** How much of a circle beside the swing is drawn too: among rays and tiles there are quarter circles everywhere. */
      const beside = (c, r, from, turn) => {
        let most = 0; for (const off of [-0.2 * r, -0.1 * r - 3, 0.1 * r + 3]) { let got = 0; const n = 24; for (let i = 0; i < n; i++) { const k = from + turn * (12 + 66 * i / (n - 1)) * RAD; const x = Math.cos(k); const y = Math.sin(k); const v = (d) => at(c[0] + (r + off + d) * x, c[1] + (r + off + d) * y); if (Math.max(v(0), v(-1), v(1)) >= Math.max(Math.min(v(-3), v(-5)), Math.min(v(3), v(5))) + DARKER) got++; } most = Math.max(most, got / n); }
        return most;
      };
      /** The share of the leaf that is drawn, from the hinge to the swing; none when it goes on past it. @param {boolean} [open] whatever lies past it */
      const leaf = (c, r, dir, open = false) => {
        const x = Math.cos(dir); const y = Math.sin(dir); const on = (d) => { let v = 0; let out = 255; for (let k = -4; k <= 4; k++) v = Math.max(v, at(c[0] + d * x - k * y, c[1] + d * y + k * x)); for (const k of [-10, 10]) out = Math.min(out, at(c[0] + d * x - k * y, c[1] + d * y + k * x)); return v >= out + 2 * DARKER; };
        let got = 0; for (let i = 0; i < 20; i++) if (on(r * (0.08 + 0.88 * i / 19))) got++;
        if (open) return got / 20; let past = 0; for (let i = 0; i < 6; i++) if (on(r * 1.12 + 3 + i * 0.05 * r)) past++;
        return past >= 5 ? 0 : got / 20;
      };
      const leaves = leavesOf(o.lines, o.rings, usual ? 0.4 * usual : 0).sort((x, y) => dist(y.a, y.b) - dist(x.a, x.b)).slice(0, 1200); const found = [];
      const whole = []; const seen = new Set();
      /** A leaf to ask for: from end to end drawn, and not asked for before. */
      const ask = (a, b) => {
        const l = dist(a, b); if (l < least || l > most) return; const [p, q] = a[0] + a[1] * 0.37 <= b[0] + b[1] * 0.37 ? [a, b] : [b, a]; const key = [...p, ...q].map((v) => Math.round(v / 4)).join(); if (seen.has(key)) return; seen.add(key);
        const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; if (leaf(p, l, Math.atan2(u[1], u[0]), true) >= 0.7) whole.push({ a: p, b: q, u, l });
      };
      // In one piece, or, once it is known how long it is, two that lie on one line with others between them.
      leaves.forEach((x, i) => { ask(x.a, x.b); if (usual) for (let j = i + 1; j < leaves.length; j++) {
        const y = leaves[j]; let best = 0; let ends = null; for (const p of [x.a, x.b]) for (const q of [y.a, y.b]) { const d = dist(p, q); if (d > best) { best = d; ends = [p, q]; } }
        if (!ends || best > most || best < least) continue; const [a, b] = ends; const u = [(b[0] - a[0]) / best, (b[1] - a[1]) / best];
        if ([x.a, x.b, y.a, y.b].every((p) => Math.abs(u[0] * (p[1] - a[1]) - u[1] * (p[0] - a[0])) <= 5)) ask(a, b);
      } });
      for (const x of whole) {
        let best = null;
        for (const way of [1, -1]) {
          const hinge = way > 0 ? x.a : x.b; const u = [x.u[0] * way, x.u[1] * way]; const straight = Math.atan2(u[1], u[0]);
          for (const turn of [1, -1]) for (const lean of [0, -4, 4]) for (const along of [0, -3, 3, -6]) for (const side of [0, -3, 3]) {
            const c = [hinge[0] + u[0] * along - u[1] * side, hinge[1] + u[1] * along + u[0] * side]; const dir = straight + lean * RAD;
            for (let r = Math.max(least, 0.85 * x.l, 0.86 * usual); r <= Math.min(1.2 * x.l, usual ? 1.14 * usual : Infinity); r += 1) {
              const got = share(c, r, dir, turn); if (!got || (best && got + 1 <= best.score)) continue;
              const more = leaf(c, r, dir); if (more < 0.8) continue; const less = beside(c, r, dir, turn); if (less > 0.45) continue;
              const score = got + more - less; if (score < (usual ? 1.45 : 1.3)) continue; if (!best || score > best.score) best = { c, r, dir, from: turn > 0 ? dir : dir - Math.PI / 2, sweep: Math.PI / 2, share: got, score };
            }
          }
        }
        if (best) found.push(Object.assign(best, fitted(best)));
      }
      found.sort((a, b) => b.drawn - a.drawn || b.r - a.r); const out = [];
      // One swing a door, whichever of its leaf's lines asked.
      for (const x of found) if (!out.some((y) => same(x, y))) out.push(x);
      return out;
    }
    /**
     * The swings of a picture's planes of ink. The doors of a building are of much the same width, so the width that most of them have says which
     * of the smaller and larger quarter circles (the bow of a basin, a round table) are none. @param {any} o low, width and height as in `find` @param {Array<{lines: number[][][], rings: number[][][][]}>} planes
     */
    function among(o, planes) {
      const lists = planes.map((x) => find(Object.assign({}, o, x))); const all = lists.flat(); let best = 0; let most = 0;
      for (const x of all) { const sum = all.reduce((m, y) => m + (Math.abs(y.r / x.r - 1) <= 0.12 ? y.r * y.share : 0), 0); if (sum > most) { most = sum; best = x.r; } }
      const near = lists.map((list) => list.filter((x) => x.r >= 0.68 * best && x.r <= 1.6 * best)); const many = Math.max(...near.map((x) => x.length));
      // The doors are drawn with one pen, or two: a stray one in another is a fitting.
      // The doors whose leaf the photo has broken up are asked for again, now that their width is known.
      return near.map((list, i) => { if (!many || list.length < 0.4 * many) return []; const more = many > 1 ? find(Object.assign({}, o, planes[i], { usual: best })) : []; const out = []; for (const x of list.concat(more).sort((a, b) => b.drawn - a.drawn || b.r - a.r)) if (!out.some((y) => same(x, y))) out.push(x); return out; });
    }
    return { find, among };
  }

  D.define('data/scan-swings', [], () => ({ kernel: dataspatiumScanSwings }));
})();
