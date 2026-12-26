// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lines of a scanned drawing for *Bygg delar* (P-429, data/drawing-parts), found in its pixels without any AI model: ink from
 * paper (by the paper's own shade around it, so that a shadow or a yellowed sheet is no ink), marks as small as letters left out, filled
 * surfaces followed round their edge, and what is left thinned to one pixel and followed as straight lines and arcs. Pieces on one
 * line are put together again and a line fitted through all their pixels, and lines nearly along the drawing's own two directions
 * are laid along them, since a sheet lies a little askew in the scanner.
 *
 * `dataspatiumScanLines` is a standalone function without outer references: it runs in a worker of its own (`read`), and in the
 * tests as it is. `texts` is the other half, when the person asks for it: the marks left out of the lines, alone on a white sheet, are read by
 * the app's text reading (engines/ocr), which gives the words with their places. What it gives is the drawing data/pdf-lines gives, in the underlay's own coordinates, with its exactness (`grain`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {any} [colors] data/scan-colors' kernel: with it a picture's coloured pens are read apart, each in layers of its own (P-2999) @param {any} [swings] data/scan-swings', for the doors among them @param {any} [mend] data/scan-mend's, for the lines a camera has broken */
  function dataspatiumScanLines(colors, swings, mend) {
    'use strict';
    /** The most lines kept, and the share of ink over which a picture is no drawing. */
    const MOST = 60000; const DENSE = 0.45;
    /** The paper's shade is read in squares of this many pixels. */
    const TILE = 64;
    /** How much darker than the paper ink is, at least. */
    const CLEAR = 60;
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cross = (ax, ay, bx, by) => ax * by - ay * bx;

    /** Ink (1) and paper (0) of a picture's RGBA. */
    function inkOf(rgba, w, h) {
      const n = w * h; const grey = new Uint8Array(n);
      // What is transparent is paper.
      for (let i = 0, j = 0; i < n; i++, j += 4) { const a = rgba[j + 3]; const g = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8; grey[i] = a === 255 ? g : 255 - ((255 - g) * a / 255 | 0); }
      const tw = Math.ceil(w / TILE); const th = Math.ceil(h / TILE); const paper = new Uint8Array(tw * th); const hist = new Uint32Array(256); const all = new Uint32Array(256);
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        hist.fill(0); let m = 0;
        for (let y = ty * TILE; y < Math.min(h, (ty + 1) * TILE); y += 2) for (let x = tx * TILE; x < Math.min(w, (tx + 1) * TILE); x += 2) { const g = grey[y * w + x]; hist[g]++; all[g]++; m++; }
        let left = m * 0.2; let v = 255; while (v > 0 && (left -= hist[v]) > 0) v--;
        paper[ty * tw + tx] = v;
      }
      // The darkest ink there is: half of what lies between it and the paper around is still ink.
      let left = Math.max(1, n / 4 * 0.002); let dark = 0; while (dark < 255 && (left -= all[dark]) > 0) dark++;
      const ink = new Uint8Array(n); const around = new Uint8Array(tw * th); const lim = new Float32Array(tw * th);
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        let v = 0; for (let y = Math.max(0, ty - 1); y <= Math.min(th - 1, ty + 1); y++) for (let x = Math.max(0, tx - 1); x <= Math.min(tw - 1, tx + 1); x++) v = Math.max(v, paper[y * tw + x]);
        around[ty * tw + tx] = v;
      }
      /** What is darker than its square's limit is ink. @param {(v: number) => number} limit by the paper's shade there */
      const marked = (limit) => {
        for (let i = 0; i < lim.length; i++) lim[i] = limit(around[i]); let count = 0;
        for (let y = 0; y < h; y++) { const row = (y / TILE | 0) * tw; for (let x = 0; x < w; x++) { const on = grey[y * w + x] < lim[row + (x / TILE | 0)] ? 1 : 0; ink[y * w + x] = on; count += on; } }
        return count;
      };
      const between = (v) => (v - dark < CLEAR ? -1 : v - 0.5 * (v - dark));
      if (around.some((v) => v - dark >= CLEAR)) return { ink, count: marked(between) };
      // Nothing dark enough has that much of the sheet: it is empty, or has a few lines only (P-2025). Those are long marks inside the sheet,
      // which grain, specks and the scanner's own edge are not; the darkest tenth of them then says how dark the ink is.
      if (!marked((v) => v - CLEAR)) return { ink, count: 0 };
      const rim = Math.max(2, Math.round(0.005 * Math.max(w, h))); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < rim || y < rim || x >= w - rim || y >= h - rim) ink[y * w + x] = 0;
      cleaned(ink, w, h, Math.max(24, Math.round(0.018 * Math.max(w, h))));
      hist.fill(0); let long = 0; for (let i = 0; i < n; i++) if (ink[i]) { hist[grey[i]]++; long++; }
      if (!long) { ink.fill(0); return { ink, count: 0 }; }
      left = Math.max(1, 0.1 * long); dark = 0; while (dark < 255 && (left -= hist[dark]) > 0) dark++;
      return { ink, count: marked(between) };
    }
    /** Marks that lie within a small box, as letters, figures and specks do, are taken out, each given to `found` with its box. */
    function cleaned(ink, w, h, small, found) {
      const n = w * h; const seen = new Uint8Array(n); let stack = new Int32Array(1 << 16); const comp = [];
      for (let s = 0; s < n; s++) {
        if (!ink[s] || seen[s]) continue;
        let top = 0; stack[top++] = s; seen[s] = 1; let x0 = w; let x1 = 0; let y0 = h; let y1 = 0; comp.length = 0; let big = false;
        while (top) {
          const p = stack[--top]; const x = p % w; const y = (p - x) / w;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          if (!big) { comp.push(p); if (x1 - x0 >= small || y1 - y0 >= small) { big = true; comp.length = 0; } }
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const a = x + dx; const b = y + dy; if (a < 0 || b < 0 || a >= w || b >= h) continue;
            const q = b * w + a; if (!ink[q] || seen[q]) continue;
            seen[q] = 1; if (top === stack.length) { const more = new Int32Array(stack.length * 2); more.set(stack); stack = more; } stack[top++] = q;
          }
        }
        if (!big) { if (found) found(comp, [x0, y0, x1, y1]); for (const p of comp) ink[p] = 0; }
      }
    }
    /** How far each pixel of `on` lies from one that is not, in thirds of a pixel (3 across, 4 aslant), at most 255. */
    function depth(on, w, h) {
      const d = new Uint8Array(w * h);
      for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
        if (!on[p]) continue;
        if (!x || !y || x === w - 1 || y === h - 1) { d[p] = 3; continue; }
        d[p] = Math.min(255, d[p - 1] + 3, d[p - w] + 3, d[p - w - 1] + 4, d[p - w + 1] + 4);
      }
      for (let y = h - 2, p; y > 0; y--) for (let x = w - 2; x > 0; x--) { p = y * w + x; if (d[p]) d[p] = Math.min(d[p], d[p + 1] + 3, d[p + w] + 3, d[p + w + 1] + 4, d[p + w - 1] + 4); }
      return d;
    }
    /** How wide the drawing's lines are in pixels: the thinnest of the widths that are common, straight across; no wider than a pen is (some 2 mm on an A1), for a drawing with filled walls and hardly a line. */
    function penOf(ink, w, h) {
      const hist = new Float64Array(41); const runs = (at, len, lines) => { for (let i = 0; i < lines; i += 3) { let r = 0; for (let j = 0; j <= len; j++) { if (j < len && ink[at(i, j)]) r++; else if (r) { if (r <= 40) hist[r]++; r = 0; } } } };
      runs((i, j) => i * w + j, w, h); runs((i, j) => j * w + i, h, w);
      let best = 1; for (let i = 1; i <= 40; i++) if (hist[i] > hist[best]) best = i;
      let pen = 1; while (pen < best && !(hist[pen] >= 0.08 * hist[best] && hist[pen] >= hist[pen + 1])) pen++;
      return Math.min(pen, Math.max(4, Math.round(0.0025 * Math.max(w, h))));
    }

    /** The filled surfaces: pixels within reach of a core deeper than any line, and the ink without them. */
    function split(ink, w, h, pen) {
      const reach = Math.max(3, Math.ceil(1.1 * pen)) * 3; const d = depth(ink, w, h); const n = w * h; let any = false;
      const away = new Uint8Array(n); for (let i = 0; i < n; i++) { if (d[i] > reach) any = true; else away[i] = 1; }
      if (!any) return null;
      const e = depth(away, w, h); const solid = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (ink[i] && (!away[i] || (e[i] && e[i] <= reach + 1))) { solid[i] = 1; ink[i] = 0; }
      return solid;
    }
    /** The edges of what is filled, as closed runs of pixel corners. */
    function edgesOf(solid, w, h) {
      const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? solid[y * w + x] : 0); const out = []; const done = new Uint8Array((w + 1) * (h + 1)); let total = 0;
      // Every edge has a corner where it goes to the right with what is filled below it: walked from there, what is filled on the right hand.
      for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) {
        if (!at(x, y) || at(x, y - 1) || done[y * (w + 1) + x]) continue;
        const ring = []; let cx = x; let cy = y; let dir = 0;
        do {
          if (dir === 0) done[cy * (w + 1) + cx] = 1;
          cx += dir === 0 ? 1 : dir === 2 ? -1 : 0; cy += dir === 1 ? 1 : dir === 3 ? -1 : 0;
          // The pixels ahead, on the left hand and on the right.
          const [lx, ly, rx, ry] = dir === 0 ? [cx, cy - 1, cx, cy] : dir === 1 ? [cx, cy, cx - 1, cy] : dir === 2 ? [cx - 1, cy, cx - 1, cy - 1] : [cx - 1, cy - 1, cx, cy - 1];
          const was = dir; if (!at(rx, ry)) dir = (dir + 1) % 4; else if (at(lx, ly)) dir = (dir + 3) % 4;
          ring.push([cx, cy]); if (was !== dir) total++;
        } while (!(cx === x && cy === y && dir === 0) && ring.length < 4e6);
        if (ring.length >= 12) out.push(ring);
        if (total > 4e6) break;
      }
      return out;
    }
    /** What is ink thinned to lines one pixel wide (Zhang and Suen's two turns), over the pixels of ink alone. */
    function thinned(ink, w, h) {
      let list = []; for (let i = 0; i < ink.length; i++) if (ink[i]) { const x = i % w; if (!x || x === w - 1 || i < w || i >= ink.length - w) ink[i] = 0; else list.push(i); }
      for (let again = true, turns = 0; again && turns < 40; turns++) {
        again = false;
        for (const step of [0, 1]) {
          const gone = [];
          for (const p of list) {
            const [a, b, c, d, e, f, g, i] = [ink[p - w], ink[p - w + 1], ink[p + 1], ink[p + w + 1], ink[p + w], ink[p + w - 1], ink[p - 1], ink[p - w - 1]];
            const sum = a + b + c + d + e + f + g + i; if (sum < 2 || sum > 6) continue;
            const turnsUp = Number(!a && b) + Number(!b && c) + Number(!c && d) + Number(!d && e) + Number(!e && f) + Number(!f && g) + Number(!g && i) + Number(!i && a); if (turnsUp !== 1) continue;
            if (step ? (a && c && g) || (a && e && g) : (a && c && e) || (c && e && g)) continue;
            gone.push(p);
          }
          if (gone.length) { for (const p of gone) ink[p] = 0; list = list.filter((p) => ink[p]); again = true; }
        }
      }
      return list;
    }
    /** The thinned lines as runs of points from crossing to crossing (or end), and those that close. */
    function runsOf(ink, list, w) {
      const around = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1];
      /** The next pixels: one aslant only when it is not reached by two steps straight. */
      const next = (p) => { const out = []; for (let k = 0; k < 8; k++) { const q = p + around[k]; if (!ink[q]) continue; if (k > 3) { const a = around[k - 4]; const b = around[(k - 3) % 4]; if (ink[p + a] || ink[p + b]) continue; } out.push(q); } return out; };
      const used = new Set(); const out = []; const pt = (p) => [p % w + 0.5, Math.floor(p / w) + 0.5]; const key = (a, b) => { const d = Math.abs(a - b); return Math.min(a, b) * 4 + (d === 1 ? 0 : d === w ? 1 : d === w + 1 ? 2 : 3); };
      const walk = (from, to) => {
        const run = [from]; let was = from; let p = to; used.add(key(from, to));
        for (;;) { run.push(p); const n = next(p); if (n.length !== 2 || p === from) break; const q = n[0] === was ? n[1] : n[0]; if (used.has(key(p, q))) break; used.add(key(p, q)); was = p; p = q; }
        out.push(run.map(pt));
      };
      for (const p of list) { const n = next(p); if (n.length !== 2) for (const q of n) if (!used.has(key(p, q))) walk(p, q); }
      for (const p of list) for (const q of next(p)) if (!used.has(key(p, q))) walk(p, q);
      return out;
    }

    /** The corners of a run: the points furthest from the line between those before and after, as long as they are off it (Douglas and Peucker). */
    function corners(pts, tol) {
      const keep = new Uint8Array(pts.length); keep[0] = 1; keep[pts.length - 1] = 1; const work = [[0, pts.length - 1]];
      while (work.length) {
        const [a, b] = work.pop() || [0, 0]; const [p, q] = [pts[a], pts[b]]; const l = dist(p, q); let far = tol; let at = -1;
        for (let i = a + 1; i < b; i++) { const d = l < 1e-9 ? dist(p, pts[i]) : Math.abs(cross(q[0] - p[0], q[1] - p[1], pts[i][0] - p[0], pts[i][1] - p[1])) / l; if (d > far) { far = d; at = i; } }
        if (at > 0) { keep[at] = 1; work.push([a, at], [at, b]); }
      }
      const out = []; for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(i);
      return out;
    }
    /** The line through points that lies nearest them all, ending where they do. */
    function lineOf(sums) {
      const { n, x, y, xx, xy, yy, ends } = sums; const [mx, my] = [x / n, y / n];
      const a = 0.5 * Math.atan2(2 * (xy / n - mx * my), xx / n - mx * mx - (yy / n - my * my)); const u = [Math.cos(a), Math.sin(a)];
      let lo = Infinity; let hi = -Infinity; for (const p of ends) { const k = (p[0] - mx) * u[0] + (p[1] - my) * u[1]; if (k < lo) lo = k; if (k > hi) hi = k; }
      return [[mx + u[0] * lo, my + u[1] * lo], [mx + u[0] * hi, my + u[1] * hi]];
    }
    const sumsOf = (pts, a, b) => { const s = { n: 0, x: 0, y: 0, xx: 0, xy: 0, yy: 0, ends: [pts[a], pts[b]] }; const off = b - a > 8 ? 2 : 0; for (let i = a + off; i <= b - off; i++) { const [x, y] = pts[i]; s.n++; s.x += x; s.y += y; s.xx += x * x; s.xy += x * y; s.yy += y * y; } return s; };
    /** The circle nearest points (Kåsa's sum of squares), with the sweep, or null when they do not lie on one. */
    function arcOf(pts, a, b) {
      const n = b - a + 1; if (n < 20) return null;
      let mx = 0; let my = 0; for (let i = a; i <= b; i++) { mx += pts[i][0]; my += pts[i][1]; } mx /= n; my /= n;
      let suu = 0; let suv = 0; let svv = 0; let su = 0; let sv = 0;
      for (let i = a; i <= b; i++) { const u = pts[i][0] - mx; const v = pts[i][1] - my; const z = u * u + v * v; suu += u * u; suv += u * v; svv += v * v; su += u * z; sv += v * z; }
      const den = suu * svv - suv * suv; if (Math.abs(den) < 1e-6) return null;
      const u = (su * svv - sv * suv) / den / 2; const v = (sv * suu - su * suv) / den / 2; const c = [u + mx, v + my]; const r = Math.sqrt(u * u + v * v + (suu + svv) / n);
      if (!(r > 6) || r > 5000) return null;
      let off = 0; let sweep = 0; let last = Math.atan2(pts[a][1] - c[1], pts[a][0] - c[0]); const from = last;
      for (let i = a; i <= b; i++) { const p = pts[i]; const e = Math.abs(dist(c, p) - r); if (e > 2.2 + 0.01 * r) return null; off += e; let k = Math.atan2(p[1] - c[1], p[0] - c[0]) - last; if (k > Math.PI) k -= 2 * Math.PI; if (k < -Math.PI) k += 2 * Math.PI; sweep += k; last += k; }
      if (off / n > 0.8 + 0.003 * r || Math.abs(sweep) < 0.3) return null;
      return { c, r, from: sweep > 0 ? from : from + sweep, sweep: Math.min(Math.abs(sweep), 2 * Math.PI) };
    }

    /** A place for ends: which lines end near a point. */
    function nearBy(cell) {
      const cells = new Map(); const at = (p) => [Math.floor(p[0] / cell), Math.floor(p[1] / cell)];
      return { add: (p, v) => { const [i, j] = at(p); const k = i * 1e6 + j; if (cells.has(k)) cells.get(k).push(v); else cells.set(k, [v]); },
        near: (p) => { const [i, j] = at(p); const out = []; for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const v of cells.get(a * 1e6 + b) || []) out.push(v); return out; } };
    }
    /** Pieces that go on from each other over a crossing put together, and a line fitted through all their pixels. */
    function joined(list, gap) {
      const ends = nearBy(gap); list.forEach((x, i) => { x.line = lineOf(x.sums); x.l = dist(x.line[0], x.line[1]); for (const e of x.sums.ends) ends.add(e, i); });
      const used = new Uint8Array(list.length); const out = [];
      for (const i of list.map((_x, k) => k).sort((a, b) => list[b].l - list[a].l)) {
        if (used[i]) continue;
        used[i] = 1; let s = list[i].sums; let line = list[i].line;
        for (let again = true; again;) {
          again = false;
          for (const e of line) for (const j of ends.near(e)) {
            const x = list[j]; if (used[j] || !x.sums.ends.some((p) => dist(p, e) <= gap)) continue;
            const l = dist(line[0], line[1]) || 1; const off = (p) => Math.abs(cross(line[1][0] - line[0][0], line[1][1] - line[0][1], p[0] - line[0][0], p[1] - line[0][1])) / l;
            if (x.sums.ends.some((p) => off(p) > 1.6)) continue;
            const mid = (p) => ((p[0] - line[0][0]) * (line[1][0] - line[0][0]) + (p[1] - line[0][1]) * (line[1][1] - line[0][1])) / l; if (x.sums.ends.every((p) => mid(p) > 2 && mid(p) < l - 2)) continue;
            used[j] = 1; const t = x.sums; s = { n: s.n + t.n, x: s.x + t.x, y: s.y + t.y, xx: s.xx + t.xx, xy: s.xy + t.xy, yy: s.yy + t.yy, ends: line.concat(t.ends) };
            line = lineOf(s); s.ends = line; again = true; break;
          }
        }
        out.push(line);
      }
      return out;
    }
    /** The drawing's own direction (0 to 90 degrees, as an angle): the one most of its length of line lies along or across. */
    function directionOf(lines) {
      const hist = new Float64Array(900); const q = Math.PI / 2;
      for (const [a, b] of lines) { const l = dist(a, b); if (l < 30) continue; const k = ((Math.atan2(b[1] - a[1], b[0] - a[0]) % q) + q) % q; hist[Math.min(899, Math.floor(k / q * 900))] += l; }
      let best = -1; let most = 0; let all = 0; for (let i = 0; i < 900; i++) { all += hist[i]; let sum = 0; for (let k = -4; k <= 4; k++) sum += hist[(i + k + 900) % 900]; if (sum > most) { most = sum; best = i; } }
      if (best < 0 || most < 0.3 * all) return null;
      let sum = 0; let w = 0; for (const [a, b] of lines) { const l = dist(a, b); if (l < 30) continue; let k = ((Math.atan2(b[1] - a[1], b[0] - a[0]) % q) + q) % q - (best + 0.5) / 900 * q; if (k > q / 2) k -= q; if (k < -q / 2) k += q; if (Math.abs(k) < 0.009) { sum += k * l * l; w += l * l; } }
      return (best + 0.5) / 900 * q + (w ? sum / w : 0);
    }
    /** A line nearly along the drawing's directions laid along them, about its middle. */
    function laid(line, dir) {
      if (dir === null) return line;
      const [a, b] = line; const l = dist(a, b); if (!l) return line; const q = Math.PI / 2; const k = Math.atan2(b[1] - a[1], b[0] - a[0]); const to = dir + Math.round((k - dir) / q) * q;
      if (Math.abs(Math.sin(k - to)) * l / 2 > Math.min(1.5, 0.35 + 0.004 * l)) return line;
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const u = [Math.cos(to) * l / 2, Math.sin(to) * l / 2]; return [[m[0] - u[0], m[1] - u[1]], [m[0] + u[0], m[1] + u[1]]];
    }
    /** Arcs cut by a line that crosses them are one again: the same centre and radius, one after the other. */
    function wholeArcs(list) {
      const out = []; const TAU = 2 * Math.PI; const places = nearBy(24);
      for (const x of list.sort((p, q) => q.sweep * q.r - p.sweep * p.r)) {
        const was = places.near(x.c).map((i) => out[i]).find((y) => dist(y.c, x.c) <= 3 + 0.06 * y.r && Math.abs(y.r - x.r) <= 2 + 0.05 * y.r && (() => { const ahead = (((x.from - y.from) % TAU) + TAU) % TAU; const slack = 12 / y.r + 0.08; return ahead <= y.sweep + slack || ahead + x.sweep >= TAU - slack; })());
        if (!was) { places.add(x.c, out.length); out.push(Object.assign({}, x)); continue; }
        const ahead = (((x.from - was.from) % TAU) + TAU) % TAU;
        if (ahead <= was.sweep + 12 / was.r + 0.08) was.sweep = Math.max(was.sweep, ahead + x.sweep); else { const more = TAU - ahead; was.from -= more; was.sweep = Math.max(x.sweep, was.sweep + more); }
        was.sweep = Math.min(was.sweep, TAU);
      }
      return out;
    }

    /** The lines, the edges of what is filled and the arcs of one plane of ink, in pixels. @param {Uint8Array} ink which is used up */
    function traced(ink, w, h) {
      cleaned(ink, w, h, Math.max(8, Math.round(0.006 * Math.max(w, h))));
      const pen = penOf(ink, w, h); const small = Math.max(6, 2.5 * pen); const straight = []; const arcs = []; const rings = []; let cut = false;
      /** The straight pieces of a run between its corners; where many short ones bend alike they may be an arc instead. */
      const follow = (run) => {
        const at = corners(run, 1.3); let from = 0;
        const angle = (i) => { const [a, b, c] = [run[at[i - 1]], run[at[i]], run[at[i + 1]]]; return Math.atan2(cross(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])); };
        for (let i = 1; i < at.length; i++) {
          // A corner sharper than an arc has between two of its pieces ends what may be one.
          if (i < at.length - 1 && Math.abs(angle(i)) < 0.75 && !(at[i] - at[i - 1] > 60 && at[i + 1] - at[i] > 60 && Math.abs(angle(i)) > 0.3)) continue;
          // An arc bends all the way: a straight line with a hook at its end has nearly all its length in one piece.
          const pieces = i - from; let long = 0; for (let k = from; k < i; k++) long = Math.max(long, at[k + 1] - at[k]);
          const arc = pieces > 1 && long <= 0.7 * (at[i] - at[from]) ? arcOf(run, at[from], at[i]) : null;
          if (arc) arcs.push(arc); else for (let k = from; k < i; k++) if (at[k + 1] - at[k] >= small) straight.push({ sums: sumsOf(run, at[k], at[k + 1]) });
          from = i;
        }
      };
      const solid = split(ink, w, h, pen);
      if (solid) for (const ring of edgesOf(solid, w, h)) {
        const n = ring.length; let far = 0; for (let i = 1; i < n; i++) if (dist(ring[i], ring[0]) > dist(ring[far], ring[0])) far = i;
        // Begun at a corner, so that no side is cut in two.
        const turned = ring.slice(far).concat(ring.slice(0, far)); turned.push(turned[0]); const at = corners(turned, 1.6);
        if (at.length < 4) continue;
        rings.push(at.slice(1).map((k, i) => { const a = turned[at[i]]; if (k - at[i] < 6) return [a, turned[k]]; const l = lineOf(sumsOf(turned, at[i], k)); return dist(l[0], a) <= dist(l[1], a) ? l : [l[1], l[0]]; }));
      }
      const list = thinned(ink, w, h);
      for (const run of runsOf(ink, list, w)) if (run.length >= small) follow(run);
      if (straight.length > MOST) { straight.sort((a, b) => b.sums.n - a.sums.n); straight.length = MOST; cut = true; }
      const lines = joined(straight, Math.max(4, 1.6 * pen));
      return { lines, rings, arcs, pen, cut };
    }
    /**
     * The lines of a picture.
     * @param {{rgba: Uint8ClampedArray|Uint8Array, width: number, height: number, factor: number, top: number, names: {lines: string, arcs: string, fills: string, colors?: Record<string, string>}}} o
     *   factor: the underlay's units per pixel; top: the picture's height in them (y goes up from the lower edge)
     * @returns {{units: string, items: any[], inserts: any[], cut: boolean, mixed: boolean, grain: number, pen: number}}
     */
    function solve(o) {
      const { width: w, height: h } = o; const to = (p) => [p[0] * o.factor, o.top - p[1] * o.factor];
      if (!(w > 2 && h > 2) || o.rgba.length < w * h * 4) throw new Error('scanempty');
      const { ink, count } = inkOf(o.rgba, w, h);
      if (count > DENSE * w * h) throw new Error('scanphoto');
      const apart = colors && o.names.colors ? colors.planes(o.rgba, w, h, ink) : null; const plans = apart ? apart.list : [{ color: '', ink }]; let cut = false; let pen = 0; const read = [];
      for (const x of plans) { const got = traced(x.ink, w, h); if (got.cut) cut = true; pen = pen || got.pen; read.push(Object.assign(got, { color: x.color })); }
      if (apart && swings) {
        const pens = read.filter((x) => x.color); swings.among({ low: apart.low, width: w, height: h }, pens).forEach((list, i) => { for (const got of list) {
          // The strokes that were left of it are the swing itself.
          pens[i].arcs = pens[i].arcs.filter((a) => !(Math.abs(dist(a.c, got.c) - Math.abs(a.r - got.r)) < 5 && dist(a.c, got.c) < got.r)); pens[i].arcs.push(Object.assign({ swing: true }, got));
        } });
      }
      if (apart && mend) for (const x of read) x.lines = mend.mended(x.lines, x.pen);
      const dir = directionOf(read.flatMap((x) => x.lines.concat(x.rings.flat())));
      const items = []; const add = (x) => { items.push(Object.assign({ id: items.length + 1, ins: -1 }, x)); };
      for (const { lines, rings, arcs, color } of read) {
        const word = color && o.names.colors ? ', ' + (o.names.colors[color] || color) : ''; const names = { lines: o.names.lines + word, arcs: o.names.arcs + word, fills: o.names.fills + word };
        for (const l of lines) add({ layer: names.lines, kind: 'path', pts: laid(l, dir).map(to), closed: false });
        for (const ring of rings) {
          // The corners where the fitted sides cross; a side that goes on in the next one's direction keeps its end.
          const sides = ring.map((l) => laid(l, dir)); const pts = sides.map((q, i) => {
            const p = sides[(i + sides.length - 1) % sides.length]; const [a, b] = [[p[1][0] - p[0][0], p[1][1] - p[0][1]], [q[1][0] - q[0][0], q[1][1] - q[0][1]]]; const den = cross(a[0], a[1], b[0], b[1]);
            if (Math.abs(den) < 0.2 * Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1])) return ring[i][0];
            const k = cross(q[0][0] - p[0][0], q[0][1] - p[0][1], b[0], b[1]) / den; const x = [p[0][0] + a[0] * k, p[0][1] + a[1] * k]; return dist(x, ring[i][0]) < 6 ? x : ring[i][0];
          });
          if (pts.length >= 3) add({ layer: names.fills, kind: 'path', pts: pts.map(to), closed: true });
        }
        for (const a of wholeArcs(arcs)) {
          const n = Math.max(8, Math.ceil(a.sweep / 0.15)); const pts = Array.from({ length: n + 1 }, (_x, i) => [a.c[0] + a.r * Math.cos(a.from + a.sweep * i / n), a.c[1] + a.r * Math.sin(a.from + a.sweep * i / n)]).map(to);
          const round = a.sweep > 6; add({ layer: round ? names.lines : names.arcs, kind: round ? 'circle' : 'arc', c: to(a.c), r: a.r * o.factor, sweep: a.sweep, pts, closed: round, ...(a.swing ? { swing: true } : {}) });
        }
      }
      if (!items.length) throw new Error('scanempty');
      return { units: '', items, inserts: [], cut, mixed: true, grain: 0.7 * o.factor, pen, ...(apart ? { photo: true } : {}) };
    }
    /**
     * The letters of a picture without its lines, black on white and cut to where they are.
     * @param {{rgba: Uint8ClampedArray|Uint8Array, width: number, height: number}} o
     * @returns {{rgba: Uint8ClampedArray, width: number, height: number, x: number, y: number, tall: number}|null} x and y: its corner in the picture; tall: the letters' usual height
     */
    function letters(o) {
      const { width: w, height: h } = o; if (!(w > 2 && h > 2) || o.rgba.length < w * h * 4) throw new Error('scanempty');
      const { ink, count } = inkOf(o.rgba, w, h); if (count > DENSE * w * h) throw new Error('scanphoto');
      const marks = new Uint8Array(w * h); const heights = []; const box = [w, h, 0, 0];
      cleaned(ink, w, h, Math.max(40, Math.round(0.01 * Math.max(w, h))), (comp, b) => {
        if (comp.length < 6 || Math.max(b[2] - b[0], b[3] - b[1]) < 3) return;
        for (const p of comp) marks[p] = 1; if (b[3] - b[1] >= 7) heights.push(b[3] - b[1] + 1); for (let i = 0; i < 2; i++) { box[i] = Math.min(box[i], b[i]); box[i + 2] = Math.max(box[i + 2], b[i + 2]); }
      });
      if (!heights.length) return null;
      heights.sort((a, b) => a - b); const [x, y] = [Math.max(0, box[0] - 20), Math.max(0, box[1] - 20)]; const cw = Math.min(w, box[2] + 21) - x; const ch = Math.min(h, box[3] + 21) - y;
      const rgba = new Uint8ClampedArray(cw * ch * 4).fill(255);
      // The letters' own shades with the pixel around them, so that their edges stay soft.
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const p = (y + j) * w + x + i; if (!(marks[p] || marks[p - 1] || marks[p + 1] || marks[p - w] || marks[p + w])) continue; const q = (j * cw + i) * 4; for (let k = 0; k < 3; k++) rgba[q + k] = marks[p] ? Math.min(90, o.rgba[p * 4 + k]) : o.rgba[p * 4 + k]; }
      return { rgba, width: cw, height: ch, x, y, tall: heights[heights.length >> 1] };
    }
    return { solve, letters, inkOf, depth, penOf, corners, lineOf, sumsOf };
  }

  D.define('data/scan-lines', ['data/scan-colors', 'data/scan-swings', 'data/scan-mend'], (scanColors, scanSwings, scanMend) => {
    /** The longest side a picture is read at, in pixels: an A1 at 150 dots per inch. */
    const SIDE = 5000;
    /** A picture's pixels, no longer than SIDE. @param {any} image a canvas, or what a canvas draws */
    function pixelsOf(image) {
      const [iw, ih] = [image.width, image.height]; const k = Math.min(1, SIDE / Math.max(iw, ih)); const w = Math.max(1, Math.round(iw * k)); const h = Math.max(1, Math.round(ih * k));
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const ctx = /** @type {any} */ (canvas.getContext('2d', { willReadFrequently: true })); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, 0, 0, w, h);
      const rgba = ctx.getImageData(0, 0, w, h).data; canvas.width = 0;
      return { rgba, width: w, height: h };
    }
    /** One of the kernel's functions in a worker of its own, which a signal stops. @param {'solve'|'letters'} what @param {any} message @param {AbortSignal} [signal] @returns {Promise<any>} */
    function inWorker(what, message, signal) {
      return new Promise((resolve, reject) => {
        const stopped = () => new DOMException('stopped', 'AbortError');
        if (signal && signal.aborted) { reject(stopped()); return; }
        const source = dataspatiumScanLines.toString() + '\n' + scanColors.kernel.toString() + '\n' + scanSwings.kernel.toString() + '\n' + scanMend.kernel.toString() + '\nself.onmessage = function (ev) { try { self.postMessage({ ok: true, result: dataspatiumScanLines(dataspatiumScanColors(), dataspatiumScanSwings(), dataspatiumScanMend())[ev.data.what](ev.data) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'scan-lines', source, name: 'scan-lines', net: 'none' });
        const end = (fn, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); fn(value); };
        const stop = () => end(reject, stopped());
        if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = (ev) => {
          const m = ev.data; if (!m || m.ok === undefined) return;
          if (m.ok) end(resolve, m.result); else end(reject, new Error(/^scan(photo|empty)$/.test(m.error) ? D.t('model.plan.parts.err.' + m.error) : m.error));
        };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(Object.assign({ what }, message), [message.rgba.buffer]);
      });
    }
    /**
     * The lines of a picture, found in a worker.
     * @param {any} image a canvas, or what a canvas draws @param {number[]} size the picture's size in the underlay's own units
     * @param {{lines: string, arcs: string, fills: string, colors?: Record<string, string>}} names the layers' names @param {AbortSignal} [signal]
     * @param {number} [per] the units a millimetre of the paper has, for a page, which knows its size; a picture is taken for an A1
     * @returns {Promise<any>} the drawing data/drawing-parts reads
     */
    async function read(image, size, names, signal, per) {
      const p = pixelsOf(image);
      return Object.assign(await inWorker('solve', Object.assign(p, { factor: size[0] / p.width, top: size[1], names }), signal), { scanned: true, per: per || Math.max(size[0], size[1]) / 841 });
    }
    /**
     * The words of a line of the reading that stand close together as one text, those too unsure or without a letter or figure left out.
     * @param {any[]} words engines/ocr's @returns {Array<{text: string, box: number[]}>}
     */
    function phrases(words) {
      const out = []; let last = null;
      for (const w of words || []) {
        if (!(w.confidence >= 40) || !/[\p{L}\p{N}]/u.test(w.text)) continue;
        const [x, y, a, b] = w.box;
        if (last && last.line === w.line && x - last.box[0] - last.box[2] < 1.3 * Math.max(b, last.box[3]) && x >= last.box[0]) { const [r, d] = [x + a, Math.max(last.box[1] + last.box[3], y + b)]; last.text += ' ' + w.text; last.box = [last.box[0], Math.min(last.box[1], y), r - last.box[0], d - Math.min(last.box[1], y)]; continue; }
        last = { text: w.text, box: w.box.slice(), line: w.line }; out.push(last);
      }
      return out.map((x) => ({ text: x.text, box: x.box }));
    }
    /**
     * The texts of a picture, as the drawing's texts: the letters are taken out in a worker and read by `reading`.
     * @param {any} image @param {number[]} size the picture's size in the underlay's own units @param {(picture: Blob) => Promise<{words?: any[]}>} reading engines/ocr's `read` for words here and there
     * @param {AbortSignal} [signal] @returns {Promise<Array<{kind: 'text', c: number[], h: number, text: string}>>}
     */
    async function texts(image, size, reading, signal) {
      const p = pixelsOf(image); const factor = size[0] / p.width; const got = await inWorker('letters', p, signal); if (!got) return [];
      const sheet = document.createElement('canvas'); sheet.width = got.width; sheet.height = got.height; /** @type {any} */ (sheet.getContext('2d')).putImageData(new ImageData(got.rgba, got.width, got.height), 0, 0);
      // Letters are read best at some 36 pixels.
      const k = Math.max(1, Math.min(3, 36 / got.tall, Math.sqrt(3e7 / (got.width * got.height)))); const canvas = document.createElement('canvas'); canvas.width = Math.round(got.width * k); canvas.height = Math.round(got.height * k);
      const ctx = /** @type {any} */ (canvas.getContext('2d')); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(sheet, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png')); sheet.width = canvas.width = 0;
      const read = await reading(/** @type {Blob} */ (blob)); if (signal && signal.aborted) throw new DOMException('stopped', 'AbortError');
      return phrases(read.words || []).map((x) => ({ kind: 'text', text: x.text.slice(0, 500), h: x.box[3] / k * factor, c: [(got.x + (x.box[0] + x.box[2] / 2) / k) * factor, size[1] - (got.y + (x.box[1] + x.box[3] / 2) / k) * factor],
        box: [(got.x + x.box[0] / k) * factor, size[1] - (got.y + (x.box[1] + x.box[3]) / k) * factor, (got.x + (x.box[0] + x.box[2]) / k) * factor, size[1] - (got.y + x.box[1] / k) * factor] }));
    }
    /** How far outside its words' box a letter's stroke may reach, as a share of the text's height. */
    const ROOM = 0.35;
    /**
     * A drawing's items without the strokes that are the letters of texts read (G536): letters larger than the marks left out of the lines are
     * followed as lines, and rows of them make walls. A stroke goes when all of it lies in the texts' boxes; a line that goes on outside them stays.
     * @param {any[]} items @param {Array<{box?: number[], h: number}>} read `texts`' @returns {any[]}
     */
    function withoutLetters(items, read) {
      const boxes = read.filter((x) => x.box).map((x) => { const b = /** @type {number[]} */ (x.box); const r = ROOM * (b[3] - b[1]); return [b[0] - r, b[1] - r, b[2] + r, b[3] + r]; });
      const inside = (/** @type {number[]} */ p) => boxes.some((b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]);
      const step = Math.min(...boxes.map((b) => b[3] - b[1])) / 4;
      const within = (/** @type {number[][]} */ pts) => pts.every((p, i) => {
        if (!inside(p)) return false; const q = pts[i + 1]; if (!q) return true;
        const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step); for (let k = 1; k < n; k++) if (!inside([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n])) return false;
        return true;
      });
      return boxes.length ? items.filter((x) => !x.pts || !x.pts.length || !within(x.pts)) : items.slice();
    }
    return { read, texts, phrases, withoutLetters, SIDE, kernel: dataspatiumScanLines,
      /** The reading as the worker has it, with what a photo needs. */ whole: () => dataspatiumScanLines(scanColors.kernel(), scanSwings.kernel(), scanMend.kernel()) };
  });
})();
