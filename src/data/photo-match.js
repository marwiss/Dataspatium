// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The same corners found in two photos (P-153), or followed through several (P-154), as proposals the person accepts or refuses. A classical method without learned
 * weights: corners by the structure tensor's lesser eigenvalue (Shi and Tomasi 1994) at five sizes of the picture, each described by
 * the directions of the brightness around it in 4 × 4 cells (Lowe 2004, held upright since photos of buildings are), paired when each
 * is the other's nearest and clearly nearer than the next, checked against one common camera geometry (RANSAC over the essential
 * and the fundamental matrix and over a plane's homography, or the cameras already solved), and moved to a fraction of a pixel by laying the one's
 * surroundings on the other's (Lucas and Kanade, with a linear map and the difference in light).
 *
 * `dataspatiumPhotoMatch` is a standalone function that takes data/photo-solve's kernel, run in a worker by `match` and `tracks`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumPhotoMatch(geometry) {
    const G = geometry.pair; const LEVELS = 5; const STEP = Math.SQRT2; const CELLS = 16; const LENGTH = 128;
    /** How far (pixels of the picture given) a pair may lie from the common geometry, and how much nearer the best must be than the next. */
    const BAND = 2; const RATIO = 0.82; const FEWEST = 16;
    /** How much nearer a pair must be than the corner most like it in its own picture */
    const TWIN = 0.8;
    /**
     * What makes a track sure (P-154), set so that none of 541 sure tracks in drawn photos with a known truth was more than 2 pixels wrong:
     * the angle in degrees between the outermost pictures, how much nearer in looks than anything else in each picture, how unlike everything
     * else it must be there (one window in a row never is), how many pixels a half of the surroundings may part from the rest, and how far a picture left out may lie from what the others say.
     */
    const ANGLE = 8; const UNIQUE = 0.7; const LIKE = 0.42; const PART = 0.7; const LEFT = 0.6;

    /** A picture blurred by a small Gaussian. */
    function blur(im, sigma) {
      const r = Math.max(1, Math.ceil(sigma * 2.5)); const k = new Float32Array(2 * r + 1); let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp(-i * i / (2 * sigma * sigma)); for (let i = 0; i < k.length; i++) k[i] /= s;
      const { w, h, g } = im; const t = new Float32Array(w * h); const out = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * g[y * w + Math.min(w - 1, Math.max(0, x + i))]; t[y * w + x] = v; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += k[i + r] * t[Math.min(h - 1, Math.max(0, y + i)) * w + x]; out[y * w + x] = v; }
      return { w, h, g: out };
    }
    function at(im, x, y) { const x0 = Math.min(im.w - 2, Math.max(0, Math.floor(x))); const y0 = Math.min(im.h - 2, Math.max(0, Math.floor(y))); const u = x - x0; const v = y - y0; const i = y0 * im.w + x0; return (im.g[i] * (1 - u) + im.g[i + 1] * u) * (1 - v) + (im.g[i + im.w] * (1 - u) + im.g[i + im.w + 1] * u) * v; }
    /** The picture at its sizes, each blurred before it is made smaller. The pixels' middles keep their places. */
    function sizes(im) { const out = [{ w: im.w, h: im.h, g: Float32Array.from(im.g), s: 1 }]; for (let l = 1; l < LEVELS; l++) { const s = STEP ** l; const w = Math.round(im.w / s); const h = Math.round(im.h / s); if (Math.min(w, h) < 48) break; const from = blur(out[l - 1], 0.7); const k = s / out[l - 1].s; const g = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = at(from, (x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5); out.push({ w, h, g, s }); } return out; }
    function slopes(im) { const { w, h, g } = im; const dx = new Float32Array(w * h); const dy = new Float32Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; dx[i] = (g[i + 1] - g[i - 1]) / 2; dy[i] = (g[i + w] - g[i - w]) / 2; } return { dx, dy }; }

    /** The corners of one size, the strongest of each tile first, so that they spread over the picture. */
    function corners(im, d, most) {
      const { w, h } = im; const n = w * h; const prod = (a, b) => { const g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = a[i] * b[i]; return blur({ w, h, g }, 1.5).g; }; const [xx, yy, xy] = [prod(d.dx, d.dx), prod(d.dy, d.dy), prod(d.dx, d.dy)];
      const q = new Float32Array(n); let top = 0; for (let i = 0; i < n; i++) { const m = (xx[i] + yy[i]) / 2; q[i] = m - Math.hypot((xx[i] - yy[i]) / 2, xy[i]); if (q[i] > top) top = q[i]; }
      const edge = 12; const size = Math.max(24, Math.round(Math.max(w, h) / 24)); const tiles = new Map(); const least = Math.max(top * 1e-3, 1);
      for (let y = edge; y < h - edge; y++) for (let x = edge; x < w - edge; x++) {
        const i = y * w + x; const v = q[i]; if (v < least) continue; let best = true; for (let b = -3; b <= 3 && best; b++) for (let a = -3; a <= 3; a++) if (q[i + b * w + a] > v || (q[i + b * w + a] === v && (b < 0 || (b === 0 && a < 0)))) { best = false; break; } if (!best) continue;
        // The top of the parabola through its neighbours.
        const fx = (q[i + 1] - q[i - 1]) / 2; const fy = (q[i + w] - q[i - w]) / 2; const fxx = q[i + 1] + q[i - 1] - 2 * v; const fyy = q[i + w] + q[i - w] - 2 * v; const lim = (t) => Math.max(-0.5, Math.min(0.5, t)); const key = Math.floor(y / size) * 1000 + Math.floor(x / size); let l = tiles.get(key); if (!l) tiles.set(key, l = []); l.push({ x: x + (fxx < 0 ? lim(-fx / fxx) : 0), y: y + (fyy < 0 ? lim(-fy / fyy) : 0), v });
      }
      for (const l of tiles.values()) l.sort((a, b) => b.v - a.v); const out = []; for (let k = 0; out.length < most; k++) { const row = Array.from(tiles.values()).filter((l) => l.length > k).map((l) => l[k]).sort((a, b) => b.v - a.v); if (!row.length) break; out.push(...row); } return out.slice(0, most);
    }
    /** What surrounds a place: the strength of each of eight directions in 4 × 4 cells, light and contrast taken out. */
    function describe(im, d, x, y, out, o) {
      const reach = 10; const step = 2 * reach / CELLS; const hist = new Float32Array(LENGTH); const { w, h } = im; if (x < 1 || y < 1 || x > w - 2 || y > h - 2) return false;
      for (let r = 0; r < CELLS; r++) for (let c = 0; c < CELLS; c++) {
        const u = (c - 7.5) * step; const v = (r - 7.5) * step; const px = Math.round(x + u); const py = Math.round(y + v); if (px < 1 || py < 1 || px > w - 2 || py > h - 2) continue; const i = py * w + px; const gx = d.dx[i]; const gy = d.dy[i]; const m = Math.hypot(gx, gy) * Math.exp(-(u * u + v * v) / (2 * reach * reach)); if (!m) continue;
        const cb = (c - 1.5) / 4; const rb = (r - 1.5) / 4; const ob = ((Math.atan2(gy, gx) / (2 * Math.PI) + 1) * 8) % 8; const c0 = Math.floor(cb); const r0 = Math.floor(rb); const o0 = Math.floor(ob);
        for (let a = 0; a < 2; a++) { const rr = r0 + a; if (rr < 0 || rr > 3) continue; const wr = a ? rb - r0 : 1 - rb + r0; for (let b = 0; b < 2; b++) { const cc = c0 + b; if (cc < 0 || cc > 3) continue; const wc = b ? cb - c0 : 1 - cb + c0; for (let e = 0; e < 2; e++) hist[(rr * 4 + cc) * 8 + (o0 + e) % 8] += m * wr * wc * (e ? ob - o0 : 1 - ob + o0); } }
      }
      let s = 0; for (const v of hist) s += v * v; s = Math.sqrt(s); if (s < 1e-3) return false; let t = 0; for (let i = 0; i < LENGTH; i++) { hist[i] = Math.min(0.2, hist[i] / s); t += hist[i]; } for (let i = 0; i < LENGTH; i++) out[o + i] = Math.sqrt(hist[i] / t); return true;
    }
    /** Everything known of a picture: its sizes, and its corners with what surrounds them, in the picture's own pixels. */
    function read(im, most = 2400) {
      const all = sizes(im); const place = []; const text = [];
      all.forEach((l, i) => { const d = slopes(blur(l, 0.8)); all[i].d = d; for (const c of corners(l, d, Math.round(most * (i ? 0.62 ** i : 1) * 0.42))) { const v = new Float32Array(LENGTH); if (describe(l, d, c.x, c.y, v, 0)) { place.push([(c.x + 0.5) * l.s - 0.5, (c.y + 0.5) * l.s - 0.5, l.s, c.v]); text.push(v); } } });
      const words = new Float32Array(text.length * LENGTH); text.forEach((v, i) => words.set(v, i * LENGTH)); return { im, all, place, words, n: place.length };
    }
    const alike = (a, i, b, j) => { let s = 0; const p = i * LENGTH; const q = j * LENGTH; for (let k = 0; k < LENGTH; k += 4) s += a[p + k] * b[q + k] + a[p + k + 1] * b[q + k + 1] + a[p + k + 2] * b[q + k + 2] + a[p + k + 3] * b[q + k + 3]; return s; };
    /** How much a place's surroundings differ from the most alike ones elsewhere in the same picture: next to nothing for like windows. */
    function twins(A) { const out = new Float32Array(A.n).fill(-1); for (let i = 0; i < A.n; i++) { const [x, y, s] = A.place[i]; for (let j = i + 1; j < A.n; j++) { const q = A.place[j]; if (Math.hypot(q[0] - x, q[1] - y) <= 6 * Math.max(s, q[2])) continue; const v = alike(A.words, i, A.words, j); if (v > out[i]) out[i] = v; if (v > out[j]) out[j] = v; } } return out.map((v) => Math.sqrt(Math.max(0, 2 - 2 * v))); }
    /** Pairs that are each other's nearest and clearly nearer than the next one elsewhere. `may` says which may be compared. */
    function pairs(A, B, may, ratio) {
      const back = new Float32Array(B.n).fill(-1); const who = new Int32Array(B.n).fill(-1); const there = []; const sims = new Float32Array(B.n);
      for (let i = 0; i < A.n; i++) {
        let best = -1; let j0 = -1; for (let j = 0; j < B.n; j++) { const s = !may || may(i, j) ? alike(A.words, i, B.words, j) : -1; sims[j] = s; if (s > best) { best = s; j0 = j; } if (s > back[j]) { back[j] = s; who[j] = i; } }
        let next = -1; if (j0 >= 0) { const [x, y, s] = B.place[j0]; for (let j = 0; j < B.n; j++) if (sims[j] > next && Math.hypot(B.place[j][0] - x, B.place[j][1] - y) > 6 * s) next = sims[j]; }
        // What surrounds a place has length 1, so the distance follows from the product.
        const d = Math.sqrt(Math.max(0, 2 - 2 * best)); there.push({ i, j: j0, d, r: d / (next < 0 ? 1.4 : Math.sqrt(Math.max(1e-9, 2 - 2 * next))) });
      }
      return there.filter((m) => m.j >= 0 && who[m.j] === m.i && m.r < ratio && m.d < 0.9 && (!A.twin || m.d < TWIN * Math.min(A.twin[m.i], B.twin[m.j])));
    }

    /** A place as a direction, the lens' bend taken out when it is known. */
    function flat(l, p) { const x = (p[0] - l.cx) / l.f; const y = (p[1] - l.cy) / l.f; let u = x; let v = y; for (let i = 0; i < 8 && l.k; i++) { const d = 1 + l.k * (u * u + v * v); u = x / d; v = y / d; } return [u, v, 1]; }
    const lensOf = (im) => ({ f: im.f, k: im.k || 0, cx: im.w / 2, cy: im.h / 2 });
    const crossOf = (t, R) => G.mm([[0, -t[2], t[1]], [t[2], 0, -t[0]], [-t[1], t[0], 0]], R);
    /** How far a pair lies from a geometry, in pixels (Sampson's distance). */
    function miss(E, a, b, f) { const l = G.mv(E, a); const m = G.mv(G.T(E), b); const e = b[0] * l[0] + b[1] * l[1] + l[2]; return Math.abs(e) / Math.sqrt(l[0] ** 2 + l[1] ** 2 + m[0] ** 2 + m[1] ** 2 || 1e-30) * f; }
    /** The geometry most of the pairs agree on, or null. */
    function common(list, f) {
      const n = list.length; if (n < FEWEST) return null; const rnd = G.dice(11); let best = /** @type {any} */ (null); const order = list.map((_, i) => i).sort((a, b) => list[a].r - list[b].r); const head = order.slice(0, Math.max(FEWEST, Math.round(n * 0.7))); const draw = (k) => { const s = new Set(); while (s.size < k) s.add(head[Math.floor(rnd() * head.length)]); return Array.from(s); };
      const judge = (E, worth = 1) => { let near = 0; let s = 0; for (const m of list) { const d = miss(E, m.a, m.b, f); if (d < BAND) { near++; s += 1 - (d / BAND) ** 2; } } s *= worth; if (Number.isFinite(s) && (!best || s > best.s)) best = { E, near, s }; };
      // The matrix of rank 2 nearest to what eight pairs give (the fundamental matrix), which needs no focal length: it wins over an
      // essential one only where that is clearly wrong.
      const loose = (M) => { const { u, v, s } = geometry.svd(M); return [0, 1, 2].map((r) => [0, 1, 2].map((c) => u[0][r] * s[0] * v[0][c] + u[1][r] * s[1] * v[1][c])); };
      for (let k = 0; k < 700; k++) { const p = draw(8); const E = G.essential(p.map((i) => list[i].a), p.map((i) => list[i].b)); const way = G.fromEssential(E)[0]; if (way) judge(crossOf(way.t, way.R)); judge(loose(E), 0.9); }
      for (let k = 0; k < 500; k++) { const p = draw(4); for (const way of G.fromPlane(p.map((i) => list[i].a), p.map((i) => list[i].b))) judge(crossOf(way.t, way.R)); }
      for (let k = 0; k < 4 && best; k++) { const on = list.filter((m) => miss(best.E, m.a, m.b, f) < BAND); if (on.length < 12) break; const M = G.essential(on.map((m) => m.a), on.map((m) => m.b)); const way = G.fromEssential(M)[0]; const was = best.s; if (way) judge(crossOf(way.t, way.R)); judge(loose(M), 0.9); if (best.s === was) break; }
      return best && best.near >= FEWEST ? best : null;
    }

    /** B's place for A's place `p`, begun at `q` and moved by laying the surroundings on each other, or null when they do not fit. */
    function settle(A, B, p, q, scale) {
      const lA = A.all.reduce((x, l) => (Math.abs(l.s - scale[0]) < Math.abs(x.s - scale[0]) ? l : x)); let lB = B.all.reduce((x, l) => (Math.abs(l.s - scale[1]) < Math.abs(x.s - scale[1]) ? l : x)); let M = [1, 0, 0, 1]; let at0 = q.slice();
      const rounds = [[lA, lB]]; if (lA.s > 1.01 || lB.s > 1.01) { const k = Math.min(lA.s, lB.s); const fine = (all, s) => all.reduce((x, l) => (Math.abs(l.s - s) < Math.abs(x.s - s) ? l : x)); rounds.push([fine(A.all, lA.s / k), fine(B.all, lB.s / k)]); }
      let fit = 0; const R = 8; const n = (2 * R + 1) ** 2;
      for (const [a, b] of rounds) {
        const pa = [(p[0] + 0.5) / a.s - 0.5, (p[1] + 0.5) / a.s - 0.5]; const pb = [(at0[0] + 0.5) / b.s - 0.5, (at0[1] + 0.5) / b.s - 0.5]; const from = pb.slice(); const T0 = new Float32Array(n); let i = 0; let mean = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) mean += T0[i++] = at(a, pa[0] + x, pa[1] + y); mean /= n; let ta = 0; for (i = 0; i < n; i++) { T0[i] -= mean; ta += T0[i] ** 2; } if (ta < n * 4) return null;
        for (let round = 0; round < 25; round++) {
          const H = Array.from({ length: 7 }, () => new Float64Array(8)); i = 0; let mb = 0; let sab = 0; let sbb = 0; const I = new Float32Array(n); const X = new Float32Array(n); const Y = new Float32Array(n);
          for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++, i++) { const u = pb[0] + M[0] * x + M[1] * y; const v = pb[1] + M[2] * x + M[3] * y; if (u < 1 || v < 1 || u > b.w - 3 || v > b.h - 3) return null; I[i] = at(b, u, v); X[i] = (at(b, u + 1, v) - at(b, u - 1, v)) / 2; Y[i] = (at(b, u, v + 1) - at(b, u, v - 1)) / 2; mb += I[i]; }
          mb /= n; for (i = 0; i < n; i++) { sab += T0[i] * (I[i] - mb); sbb += (I[i] - mb) ** 2; } if (sbb < n * 4) return null; const gain = sab / sbb; fit = sab / Math.sqrt(ta * sbb); if (gain <= 0) return null;
          i = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++, i++) { const g = [X[i], Y[i], X[i] * x / R, X[i] * y / R, Y[i] * x / R, Y[i] * y / R, 1]; const e = T0[i] / gain - (I[i] - mb); for (let r = 0; r < 7; r++) { for (let c = 0; c < 7; c++) H[r][c] += g[r] * g[c]; H[r][7] += g[r] * e; } }
          for (let r = 0; r < 7; r++) H[r][r] = H[r][r] * 1.001 + 1e-6; for (let r = 0; r < 7; r++) { const d = H[r][r]; if (!(Math.abs(d) > 1e-9)) return null; for (let c = r; c < 8; c++) H[r][c] /= d; for (let k = 0; k < 7; k++) if (k !== r) { const m = H[k][r]; for (let c = r; c < 8; c++) H[k][c] -= m * H[r][c]; } }
          const s = H.map((r) => r[7]); const cut = Math.min(1, 1.5 / (Math.hypot(s[0], s[1]) || 1)); pb[0] += s[0] * cut; pb[1] += s[1] * cut; M = [M[0] + s[2] / R * cut, M[1] + s[3] / R * cut, M[2] + s[4] / R * cut, M[3] + s[5] / R * cut]; if (Math.hypot(pb[0] - from[0], pb[1] - from[1]) > 5) return null; if (Math.hypot(s[0], s[1]) < 0.01) break;
        }
        const area = M[0] * M[3] - M[1] * M[2]; if (!(area > 0.25 && area < 4)) return null; at0 = [(pb[0] + 0.5) * b.s - 0.5, (pb[1] + 0.5) * b.s - 0.5];
      }
      return fit > 0.8 ? { at: at0, fit, M, on: rounds[rounds.length - 1] } : null;
    }
    /**
     * How far (pixels of B) a half of the surroundings wants to move against the rest once the whole has been laid: next to nothing on
     * a plane, more where the picture shows two things at different depths. A direction the half says nothing of counts little.
     */
    function parting(A, B, p, got) {
      const [a, b] = got.on; const M = got.M; const R = 10; const pa = [(p[0] + 0.5) / a.s - 0.5, (p[1] + 0.5) / a.s - 0.5]; const pb = [(got.at[0] + 0.5) / b.s - 0.5, (got.at[1] + 0.5) / b.s - 0.5]; let most = 0;
      for (const half of [(x) => x > 0, (x) => x < 0, (_x, y) => y > 0, (_x, y) => y < 0]) {
        const at1 = [0, 0]; const cells = []; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (half(x, y)) cells.push([x, y, at(a, pa[0] + x, pa[1] + y)]); const n = cells.length; const mean = cells.reduce((s, c) => s + c[2], 0) / n; const ta = cells.reduce((s, c) => s + (c[2] - mean) ** 2, 0); if (ta < n * 4) continue;
        for (let round = 0; round < 8; round++) {
          let [mb, xx, yy, xy, ex, ey, sab, sbb] = [0, 0, 0, 0, 0, 0, 0, 0]; const I = cells.map(([x, y]) => { const u = pb[0] + at1[0] + M[0] * x + M[1] * y; const v = pb[1] + at1[1] + M[2] * x + M[3] * y; const g = [at(b, u, v), (at(b, u + 1, v) - at(b, u - 1, v)) / 2, (at(b, u, v + 1) - at(b, u, v - 1)) / 2]; mb += g[0]; return g; }); mb /= n; I.forEach((g, i) => { sab += (cells[i][2] - mean) * (g[0] - mb); sbb += (g[0] - mb) ** 2; }); const gain = sab > 0 ? sbb / sab : 1;
          I.forEach((g, i) => { const e = (cells[i][2] - mean) * gain - (g[0] - mb); xx += g[1] * g[1]; yy += g[2] * g[2]; xy += g[1] * g[2]; ex += g[1] * e; ey += g[2] * e; }); const hold = 0.02 * (xx + yy) + n * 2; const det = (xx + hold) * (yy + hold) - xy * xy; const dx = (ex * (yy + hold) - ey * xy) / det; const dy = (ey * (xx + hold) - ex * xy) / det; at1[0] += dx; at1[1] += dy; if (Math.hypot(dx, dy) < 0.02 || Math.hypot(at1[0], at1[1]) > 6) break;
        }
        most = Math.max(most, Math.hypot(at1[0], at1[1]) * b.s);
      }
      return most;
    }

    /** The geometry two pictures share: E, how far a pair may lie from it, which pairs agree, and whether a pair lies before both cameras. */
    function between(A, B, la, lb, cameras, marked) {
      const f = (la.f + lb.f) / 2; const [ra, rb] = [A.place.map((p) => flat(la, p)), B.place.map((p) => flat(lb, p))]; const first = pairs(A, B, null, RATIO); const list = first.map((m) => ({ i: m.i, j: m.j, r: m.r, a: ra[m.i], b: rb[m.j] })); let got = /** @type {any} */ (null);
      if (cameras) { const [c, d] = cameras; const R = G.mm(d.R, G.T(c.R)); const t = G.mv(d.R, [0, 1, 2].map((i) => c.at[i] - d.at[i])); const E = crossOf(t, R); got = { E, ways: [{ R, t }], near: list.filter((m) => miss(E, m.a, m.b, f) < 2 * BAND).length, wide: 2 * BAND }; if (got.near < 6 && !marked) got = null; } else got = common(list, f);
      if (!got) return { E: null, pairs: first.length, near: 0 }; const band = got.wide || BAND; const E = got.E;
      // Of the ways the geometry may mean, the one with the most pairs before both cameras; a pair behind one of them is wrong.
      const still = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }; const front = (w, a, b) => { const x = G.meet([{ cam: still, ray: a }, { cam: w, ray: b }]); return !!x && x.X[2] > 0 && G.mv(w.R, x.X)[2] + w.t[2] > 0; };
      const on = list.filter((m) => miss(E, m.a, m.b, f) < band); const way = (got.ways || G.fromEssential(E)).map((w) => ({ w, n: on.filter((m) => front(w, m.a, m.b)).length })).sort((x, y) => y.n - x.n)[0].w;
      // A wrong pair may lie on the line by chance, but not beside what its neighbours do.
      const mid = (l) => l.sort((x, y) => x - y)[l.length >> 1]; const span = Math.hypot(A.im.w, A.im.h);
      const fits = (good, m, own) => { const near = good.map((g, i) => ({ i, d: Math.hypot(g.a[0] - m.a[0], g.a[1] - m.a[1]) })).filter((x) => x.i !== own).sort((x, y) => x.d - y.d).slice(0, 6); if (near.length < 4) return false; const go = (n) => { const g = good[n.i]; return [g.b[0] - g.a[0], g.b[1] - g.a[1]]; }; const [x, y] = [0, 1].map((k) => mid(near.map((n) => go(n)[k]))); const loose = mid(near.map((n) => Math.hypot(go(n)[0] - x, go(n)[1] - y))); return Math.hypot(m.b[0] - m.a[0] - x, m.b[1] - m.a[1] - y) < span * 0.03 + 1.5 * Math.min(loose, span * 0.03); };
      return { E, band, near: got.near, pairs: first.length, ra, rb, la, lb, fits, off: (a, b) => miss(E, a, b, f), before: (a, b) => front(way, a, b) };
    }
    /** The person's own marks in the first picture found in the second: what surrounds each, at every size, against B's corners near its line. */
    function follow(A, B, geo, marks) {
      const out = [];
      for (const m of marks) {
        const ray = flat(geo.la, m.at); const may = B.place.map((_, j) => geo.off(ray, geo.rb[j]) < geo.band + 1); const seen = [];
        for (const l of A.all) { const v = new Float32Array(LENGTH); if (!describe(l, l.d || slopes(blur(l, 0.8)), (m.at[0] + 0.5) / l.s - 0.5, (m.at[1] + 0.5) / l.s - 0.5, v, 0)) continue; for (let j = 0; j < B.n; j++) if (may[j]) seen.push({ j, s: alike(v, 0, B.words, j), l: l.s }); }
        seen.sort((x, y) => y.s - x.s); const best = seen[0]; if (!best) continue; const [x, y, s] = B.place[best.j]; const next = seen.find((q) => Math.hypot(B.place[q.j][0] - x, B.place[q.j][1] - y) > 6 * s); const d = Math.sqrt(2 - 2 * best.s); if (d > 0.85 || (next && d / Math.sqrt(2 - 2 * next.s) > 0.9)) continue;
        const at1 = settle(A, B, m.at, [x, y], [best.l, s]); if (at1 && geo.off(ray, flat(geo.lb, at1.at)) < geo.band && geo.before(ray, flat(geo.lb, at1.at))) out.push({ id: m.id, a: m.at, b: at1.at, fit: at1.fit });
      }
      return out;
    }
    /** Pairs of the pictures' own corners, sought again along the lines the geometry gives, so that more come through; none nearer another than `gap`. */
    function sift(A, B, geo, taken, gap, most) {
      const again = pairs(A, B, (i, j) => geo.off(geo.ra[i], geo.rb[j]) < geo.band && Math.abs(Math.log(A.place[i][2] / B.place[j][2])) < 1.1, 0.88); const good = [];
      for (const m of again.sort((x, y) => x.r - y.r)) { if (good.length >= most) break; const p = A.place[m.i]; if (taken.some((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) < gap) || good.some((g) => Math.hypot(g.a[0] - p[0], g.a[1] - p[1]) < gap)) continue; const at1 = settle(A, B, p, B.place[m.j], [p[2], B.place[m.j][2]]); if (!at1 || geo.off(geo.ra[m.i], flat(geo.lb, at1.at)) > geo.band * 0.75 || !geo.before(geo.ra[m.i], flat(geo.lb, at1.at))) continue; good.push({ id: null, i: m.i, j: m.j, a: [p[0], p[1]], b: at1.at, fit: at1.fit, q: at1.fit * (1.2 - m.r) }); }
      for (let was = -1; was !== good.length;) { was = good.length; const sound = good.filter((g, i) => geo.fits(good, g, i)); good.length = 0; good.push(...sound); } return good;
    }

    /**
     * What two pictures have in common.
     * @param {{a: any, b: any, marks?: Array<{id: string, at: number[]}>, taken?: number[][], cameras?: any[], most?: number}} task `a` and `b` are pictures
     *   {w, h, g: grey values, f: the focal length in pixels}; `marks` places in the first to look for in the second, `taken` places in
     *   the first that need no proposal, `cameras` the two pictures' solved cameras ({R, at}) when known, `most` the most proposals
     * @returns {{found: Array<{id: string|null, a: number[], b: number[], fit: number}>, pairs: number, checked: number, corners: number[]}}
     *   `pairs` the likely pairs, `checked` those that agree with one geometry; nothing is found without a geometry
     */
    function match(task) {
      const [A, B] = [read(task.a), read(task.b)]; const most = task.most || 24; const out = { found: /** @type {any[]} */ ([]), pairs: 0, checked: 0, corners: [A.n, B.n] };
      const geo = between(A, B, lensOf(task.a), lensOf(task.b), task.cameras, !!(task.marks || []).length); out.pairs = geo.pairs; out.checked = geo.near; if (!geo.E) return out;
      const mine = follow(A, B, geo, task.marks || []); const good = sift(A, B, geo, (task.taken || []).concat((task.marks || []).map((m) => m.at)), Math.max(task.a.w, task.a.h) / 40, most * 4); out.found = mine.filter((m) => geo.fits(good, m, -1)); const span = Math.hypot(task.a.w, task.a.h);
      // Spread over the picture: each next one is the best there is far from those chosen.
      while (good.length && out.found.length < most + (task.marks || []).length) { let k = 0; let top = -1; good.forEach((g, i) => { const d = Math.min(span / 4, ...out.found.map((o) => Math.hypot(o.a[0] - g.a[0], o.a[1] - g.a[1]))); const v = g.q * (0.2 + d / span); if (v > top) { top = v; k = i; } }); const g = good.splice(k, 1)[0]; out.found.push({ id: null, a: g.a, b: g.b, fit: g.fit }); }
      return out;
    }
    /**
     * Corners followed through several pictures. The pairs of each two pictures are joined to tracks, a track that would hold two places
     * of one picture gives way, each place is laid on the others anew, and at last all are solved together (data/photo-solve): a place
     * that then lies wrong is taken out, and a track left in two pictures alone is said to be unsure, since nothing contradicts it. `why` says what makes a track unsure, '' when nothing does.
     * @param {{pictures: any[], marks?: Array<{id: string, at: Record<number, number[]>}>, most?: number, told?: (done: number, of: number) => void}} task
     *   `pictures` as in `match` with `lens` and `trust` as the solver has them; `marks` the person's own, followed into the pictures where they are missing
     * @returns {{found: Array<{id: string|null, at: Record<number, number[]>, n: number, px: number|null, why: string}>, linked: number[][], dropped: number, tried: boolean, out: number[]}}
     *   `linked` the pairs of pictures that share a geometry, `dropped` tracks that did not hold together, `tried` whether everything could be solved, `out` pictures nothing holds to the rest
     */
    function tracks(task) {
      const n = task.pictures.length; const told = task.told || (() => {}); const most = task.most || 30; const reads = []; const steps = []; const near = (a, b) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (n <= 7 || near(a, b) <= 3) steps.push([a, b]); const all = n + steps.length + 1; let done = 0;
      for (const im of task.pictures) { const R = read(im, 2000); for (const l of R.all) delete l.d; R.twin = twins(R); reads.push(R); told(++done, all); }
      // The same corner is often found at several sizes: the finest one there stands for it.
      const same = reads.map((R) => { const cells = new Map(); return R.place.map((p, i) => { const [cx, cy] = [Math.floor(p[0] / 4), Math.floor(p[1] / 4)]; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const j of cells.get((cy + y) * 10000 + cx + x) || []) if (Math.hypot(R.place[j][0] - p[0], R.place[j][1] - p[1]) < 2.5) return j; const key = cy * 10000 + cx; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(i); return i; }); });
      const lens = task.pictures.map(lensOf); const geos = new Map(); const joins = []; const own = task.marks || []; const linked = [];
      for (const [a, b] of steps) {
        const geo = between(reads[a], reads[b], lens[a], lens[b]); told(++done, all); if (!geo.E) continue; const good = sift(reads[a], reads[b], geo, [], Math.max(task.pictures[a].w, task.pictures[a].h) / 110, 260); if (good.length < 8) continue; linked.push([a, b]); geos.set(a * n + b, { geo, good });
        for (const g of good) joins.push({ a, b, i: same[a][g.i], j: same[b][g.j], q: g.q });
      }
      const sets = new Map(); const keyOf = (c, i) => c * 100000 + i; const setOf = (c, i) => { const k = keyOf(c, i); if (!sets.has(k)) sets.set(k, { at: new Map([[c, i]]), n: 0, bad: 0 }); return sets.get(k); };
      for (const m of joins.sort((x, y) => y.q - x.q)) { const [x, y] = [setOf(m.a, m.i), setOf(m.b, m.j)]; if (x === y) { x.n++; continue; } if (Array.from(y.at.keys()).some((c) => x.at.has(c) && x.at.get(c) !== y.at.get(c))) { x.bad++; y.bad++; continue; } for (const [c, i] of y.at) { x.at.set(c, i); sets.set(keyOf(c, i), x); } x.n += y.n + 1; x.bad += y.bad; }
      let dropped = 0; const made = [];
      for (const x of new Set(sets.values())) {
        if (x.at.size < 2) continue; if (x.bad > x.n / 3) { dropped++; continue; } const list = Array.from(x.at.entries()).map(([c, i]) => ({ c, p: reads[c].place[i] })).sort((p, q) => p.p[2] - q.p[2] || p.c - q.c); const base = list[list.length >> 1]; const at = { [base.c]: [base.p[0], base.p[1]] }; let fit = 0;
        for (const y of list) { if (y === base) continue; const got = settle(reads[base.c], reads[y.c], base.p, y.p, [base.p[2], y.p[2]]); if (got && Math.hypot(got.at[0] - y.p[0], got.at[1] - y.p[1]) < 4 * y.p[2]) { at[y.c] = got.at; fit += got.fit; } }
        const m = Object.keys(at).length; if (m > 1) made.push({ id: null, at, n: m, q: fit / (m - 1), first: base.c, start: at[base.c], from: x.at.get(base.c) });
      }
      // The person's marks in the pictures where they are missing: one answer, or several that say the same.
      const mine = own.map((m) => {
        const at = {}; for (let b = 0; b < n; b++) { if (m.at[b]) continue; const got = []; for (const c of Object.keys(m.at).map(Number)) { const [x, y] = c < b ? [c, b] : [b, c]; const known = geos.get(x * n + y); if (!known) continue; const geo = c < b ? known.geo : turnedRound(known.geo); const near1 = known.good.map((g) => (c < b ? g : Object.assign({}, g, { a: g.b, b: g.a }))); const f = follow(reads[c], reads[b], geo, [{ id: m.id, at: m.at[c] }])[0]; if (f && geo.fits(near1, f, -1)) got.push(f); }
          got.sort((p, q) => q.fit - p.fit); if (got.length && got.every((g) => Math.hypot(g.b[0] - got[0].b[0], g.b[1] - got[0].b[1]) < 3)) at[b] = got[0].b; }
        return { id: m.id, at, all: Object.assign({}, m.at, at) };
      }).filter((m) => Object.keys(m.all).length > 1);
      // Spread: the ones in the most pictures first, each far from those chosen in the pictures they share.
      const reach = task.pictures.map((p) => Math.hypot(p.w, p.h) / 5); const chosen = []; const pool = made.filter((x) => !own.some((m) => Object.keys(x.at).some((c) => m.at[c] && Math.hypot(m.at[c][0] - x.at[c][0], m.at[c][1] - x.at[c][1]) < reach[c] / 14))); const pick = (count) => { while (pool.length && chosen.length < count) { let k = 0; let top = -1; pool.forEach((x, i) => { let d = 1; for (const y of chosen) for (const c of Object.keys(x.at)) if (y.at[c]) d = Math.min(d, Math.hypot(y.at[c][0] - x.at[c][0], y.at[c][1] - x.at[c][1]) / reach[c]); const v = Math.min(5, x.n) * (0.08 + d) * x.q; if (v > top) { top = v; k = i; } }); chosen.push(pool.splice(k, 1)[0]); } }; pick(Math.min(90, most * 3));
      // Everything at once: what does not lie where the rest says goes, and it is solved again without it.
      let tried = false; let cams = /** @type {any[]} */ ([]); const out = new Set(); const px = new Map(); const scale = Math.max(...task.pictures.map((p) => Math.max(p.w, p.h))) / 1600; const limit = Math.max(1.5, 2.5 * scale);
      for (let round = 0; round < 3; round++) {
        const items = chosen.concat(/** @type {any} */ (mine)); if (items.length < 5) break; let got; try { got = geometry.solve({ pictures: task.pictures, points: items.map((x, i) => ({ id: 't' + i, marks: Object.fromEntries(Object.entries(x.all || x.at).map(([c, p]) => [c, [p[0] + 0.5, p[1] + 0.5]])) })), measures: [], upright: [], level: [] }); } catch (_e) { break; }
        tried = true; cams = got.cameras; out.clear(); got.cameras.forEach((c, i) => { if (!c) out.add(i); }); let wrong = 0; px.clear();
        for (const m of got.misses) { const x = items[Number(m.point.slice(1))]; if (m.px > limit && x.at[m.picture]) { delete x.at[m.picture]; if (x.all) delete x.all[m.picture]; else x.n--; wrong++; } else px.set(x, Math.max(px.get(x) || 0, m.px)); }
        got.points.forEach((p, i) => { if (!p.at) px.delete(items[i]); });
        // Where a track ought to be seen in the other pictures: it is looked for there, and one that none of them shows is wrong.
        for (const [i, x] of items.entries()) {
          const p = got.points[i].at; if (!p || x.id || round > 1) continue; const base = x.first; let asked = 0; let seen = 0;
          got.cameras.forEach((cam, c) => { if (!cam || x.at[c]) return; const q = geometry.see(cam, p); const im = task.pictures[c]; if (!q || q[0] < 25 || q[1] < 25 || q[0] > im.w - 25 || q[1] > im.h - 25) return; asked++; const s = reads[base].place[x.from][2]; const f = settle(reads[base], reads[c], x.start, [q[0] - 0.5, q[1] - 0.5], [s, s]); if (f && Math.hypot(f.at[0] + 0.5 - q[0], f.at[1] + 0.5 - q[1]) < limit * 1.5) { x.at[c] = f.at; x.n++; seen++; } });
          if (seen) wrong++; else if (asked && x.n < 3) { x.n = 0; wrong++; }
        } for (let i = chosen.length - 1; i >= 0; i--) { const x = chosen[i]; if (x.n < 2 || !px.has(x)) { chosen.splice(i, 1); dropped++; } } if (!wrong) break;
      }
      // The ones without a doubt come first, as many as there are.
      for (const x of chosen.concat(/** @type {any} */ (mine))) x.why = doubt(x); const spare = chosen.splice(0); for (const sure of [true, false]) { pool.length = 0; pool.push(...spare.filter((x) => !x.why === sure)); pick(most); }
      told(all, all); const give = (x) => ({ id: x.id, at: x.at, n: x.n || Object.keys(x.all).length, px: px.has(x) ? px.get(x) : null, why: x.why });
      return { found: mine.filter((m) => Object.keys(m.at).length).map(give).concat(chosen.map(give)), linked, dropped, tried, out: Array.from(out) };

      /**
       * What keeps a track from being sure, or '': it could not be `untried` against the rest, only `two` pictures show it, they were taken
       * from places too `near` each other, something else in one of them looks much `alike`, its surroundings part as over an `edge` with
       * something farther behind, or a picture left out is not where the others say (`apart`).
       */
      function doubt(x) {
        if (!tried) return 'untried'; const places = x.all || x.at; const seen = Object.keys(places).map(Number).filter((c) => cams[c]).map((c) => { const k = cams[c]; const uv = [places[c][0] + 0.5, places[c][1] + 0.5]; return { c, k, uv, cam: { R: k.R, t: G.mv(k.R, k.at).map((v) => -v) }, ray: flat(k, uv) }; });
        const wideOf = (list) => { const g = G.meet(list); return !!g && g.angle >= ANGLE; }; if (seen.length < 3) return 'two'; if (!wideOf(seen)) return 'near';
        const base = x.id ? seen[0].c : x.first; if (!places[base]) return 'apart'; const A = reads[base]; const p = x.id ? places[base] : x.start; let s = 1; let word = new Float32Array(LENGTH);
        if (x.id) { const l = A.all[0]; if (!describe(l, slopes(blur(l, 0.8)), p[0], p[1], word, 0)) return 'alike'; } else { s = A.place[x.from][2]; word = A.words.subarray(x.from * LENGTH, (x.from + 1) * LENGTH); }
        const far = (v) => Math.sqrt(Math.max(0, 2 - 2 * v)); const wide = Math.max(1, scale);
        const fault = (o) => {
          const B = reads[o.c]; let here = -1; let other = -1; for (let j = 0; j < B.n; j++) { const v = alike(word, 0, B.words, j); const d = Math.hypot(B.place[j][0] - places[o.c][0], B.place[j][1] - places[o.c][1]); if (d < 2.5 * B.place[j][2]) here = Math.max(here, v); else if (d > 6 * B.place[j][2]) other = Math.max(other, v); }
          if (far(other) < LIKE) return 'row'; if (o.c !== base && far(here) > UNIQUE * far(other)) return 'alike'; if (o.c === base) return '';
          const g = settle(A, B, p, places[o.c], [s, s]); return !g || g.fit < 0.85 || parting(A, B, p, g) > PART * wide ? 'edge' : '';
        };
        const faults = seen.map(fault); if (faults.includes('row')) return 'alike'; const first = faults.find(Boolean) || ''; if (faults[seen.findIndex((o) => o.c === base)]) return first; const own1 = (o) => x.id && !x.at[o.c]; if (seen.some((o, i) => faults[i] && own1(o))) return first;
        // A picture where the place looks otherwise is left out, and the rest may still be sure; one that parts or says another place speaks against all.
        if (faults.filter((f) => f === 'edge').length * 3 > seen.length) return 'edge'; const kept = seen.filter((_, i) => !faults[i]); if (kept.length < 3 || !wideOf(kept)) return first;
        for (const list of [kept, seen]) for (const o of list) { const g = G.meet(kept.filter((y) => y !== o)); const q = g && geometry.see(o.k, g.X); if (!q || Math.hypot(q[0] - o.uv[0], q[1] - o.uv[1]) > LEFT * wide * (list === kept ? 1 : 2)) return 'apart'; }
        for (const o of seen) if (!kept.includes(o)) { delete x.at[o.c]; if (x.all) delete x.all[o.c]; else x.n--; } return '';
      }
    }
    /** A geometry seen from the other picture. */
    const turnedRound = (g) => Object.assign({}, g, { ra: g.rb, rb: g.ra, la: g.lb, lb: g.la, off: (a, b) => g.off(b, a), before: (a, b) => g.before(b, a) });
    return { match, tracks, read, settle };
  }

  D.define('data/photo-match', ['data/photo-solve'], (solver) => {
    /** The longest side the pictures are compared at. */
    const SIDE = 1600;
    /** The most pictures followed at a time, and how many keep the full size: each takes room in the worker. */
    const MOST = 24; const LARGE = 8;
    /** About how many seconds `tracks` takes for a number of pictures: a second and a half for each two compared, measured with 5–24 pictures. @param {number} n */
    const secondsFor = (n) => { const m = Math.min(n, MOST); return 1.5 * (m <= 7 ? m * (m - 1) / 2 : m * 3); };
    /** @param {'match'|'tracks'} what @param {any} task @param {AbortSignal} [signal] @param {(done: number, of: number) => void} [progress] @returns {Promise<any>} */
    function run(what, task, signal, progress) {
      return new Promise((resolve, reject) => {
        const stopped = () => new DOMException('stopped', 'AbortError'); if (signal && signal.aborted) { reject(stopped()); return; }
        const source = solver.make.toString() + '\n' + dataspatiumPhotoMatch.toString() + '\nself.onmessage = function (ev) { try { const task = ev.data.task; task.told = function (done, of) { self.postMessage({ done: done, of: of }); }; self.postMessage({ ok: true, result: dataspatiumPhotoMatch(dataspatiumPhotoSolve())[ev.data.what](task) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'photo-match', source, name: 'photo-match', net: 'none' }); const end = (fn, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); fn(value); }; const stop = () => end(reject, stopped()); if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = (ev) => { const m = ev.data; if (m && m.of && progress) progress(m.done, m.of); if (!m || m.ok === undefined) return; if (m.ok) end(resolve, m.result); else end(reject, new Error(m.error)); }; worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage({ what, task });
      });
    }
    /** Two pictures compared in a worker of its own, which a signal stops. @param {any} task @param {AbortSignal} [signal] @returns {Promise<any>} */
    const match = (task, signal) => run('match', task, signal);
    /** Corners followed through several pictures, in the same way. @param {any} task @param {AbortSignal} [signal] @param {(done: number, of: number) => void} [progress] @returns {Promise<any>} */
    const tracks = (task, signal, progress) => run('tracks', task, signal, progress);
    /** A picture's grey values, its longest side at most `side` pixels; `k` is its size against the picture's own. @param {Blob} blob @param {number} [side] @returns {Promise<{w: number, h: number, g: Uint8Array, k: number}>} */
    async function greyOf(blob, side = SIDE) {
      const bitmap = await createImageBitmap(blob); const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height)); const w = Math.round(bitmap.width * k); const h = Math.round(bitmap.height * k); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })); x.imageSmoothingQuality = 'high'; x.drawImage(bitmap, 0, 0, w, h); bitmap.close();
      const d = x.getImageData(0, 0, w, h).data; const g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; return { w, h, g, k };
    }
    return { match, tracks, secondsFor, greyOf, SIDE, MOST, LARGE, kernel: dataspatiumPhotoMatch(solver.kernel) };
  });
})();
