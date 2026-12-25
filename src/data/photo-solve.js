// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Cameras and points out of photos (P-153): the same corners marked by hand in two or more pictures give where each picture was taken
 * and where the corners are, scaled by one measure the person knows and turned so that up is up. No learned models and no library.
 *
 * `dataspatiumPhotoSolve` is the solver: a standalone function without outer references that gives pure functions, run in a worker by
 * `solve` and on the main thread in the tests. Two pictures give a start (the essential matrix from eight points, or the homography of
 * a wall or a floor from four, each tried on random subsets so that a wrong mark does not decide), the others are placed against the points known (three
 * points' perspective, tried on random triples), and after each picture everything is adjusted together (bundle adjustment:
 * Levenberg-Marquardt with the points eliminated, Huber's weights, and the focal length and one term of the lens' bend held near
 * what the picture says). The textbook methods: Hartley & Zisserman, *Multiple View Geometry*; Grunert's three-point solution as
 * Haralick et al. 1994 write it; the homography taken apart as in Ma, Soatto, Košecká & Sastry, *An Invitation to 3-D Vision*.
 *
 * The pictures' coordinates are pixels from the upper left corner, y down. The model's are metres, z up. A camera takes a point X to
 * R X + t: x right in the picture, y down, z ahead.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumPhotoSolve() {
    const DEG = Math.PI / 180;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const norm = (a) => Math.hypot(a[0], a[1], a[2]);
    const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
    const unit = (a) => times(a, 1 / (norm(a) || 1));
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    /** Matrices of three rows. */
    const mv = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
    const T = (M) => [0, 1, 2].map((i) => [M[0][i], M[1][i], M[2][i]]);
    const mm = (A, B) => { const b = T(B); return A.map((r) => b.map((c) => dot(r, c))); };
    const det = (M) => dot(M[0], cross(M[1], M[2]));
    /** The middle camera's place: −Rᵀ t. */
    const centreOf = (c) => times(mv(T(c.R), c.t), -1);

    /** Numbers that look random but are the same every time, so that the same marks give the same answer. */
    function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
    /** `count` choices of k out of n: all of them when they are few. */
    function choices(n, k, count, rnd) {
      const out = []; let all = 1; for (let i = 0; i < k; i++) all = all * (n - i) / (i + 1);
      if (all <= count) { const go = (from, some) => { if (some.length === k) { out.push(some); return; } for (let i = from; i < n; i++) go(i + 1, some.concat(i)); }; go(0, []); return out; }
      while (out.length < count) { const some = new Set(); while (some.size < k) some.add(Math.floor(rnd() * n)); out.push(Array.from(some)); }
      return out;
    }
    /** The eigenvalues and vectors of a symmetric matrix, the greatest first (Jacobi). @param {number[][]} S */
    function eigen(S) {
      const n = S.length; const A = S.map((r) => r.slice()); const V = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)));
      for (let sweep = 0; sweep < 60; sweep++) {
        let off = 0; let on = 0; for (let i = 0; i < n; i++) { on += A[i][i] ** 2; for (let j = i + 1; j < n; j++) off += A[i][j] ** 2; }
        if (off <= 1e-30 * (on || 1)) break;
        for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
          if (A[p][q] === 0) continue;
          const th = (A[q][q] - A[p][p]) / (2 * A[p][q]); const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)); const c = 1 / Math.sqrt(t * t + 1); const s = t * c;
          for (let k = 0; k < n; k++) { const a = A[k][p]; const b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
          for (let k = 0; k < n; k++) { const a = A[p][k]; const b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
          for (let k = 0; k < n; k++) { const a = V[k][p]; const b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
        }
      }
      const order = A.map((_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
      return { values: order.map((i) => A[i][i]), vectors: order.map((i) => V.map((r) => r[i])) };
    }
    /** What a set of equations (rows) all but makes zero: the vector of length 1. */
    function nullOf(rows) { const n = rows[0].length; const S = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => rows.reduce((a, r) => a + r[i] * r[j], 0))); return eigen(S).vectors[n - 1]; }
    /** M = U diag(s) Vᵀ of a 3 × 3 matrix, U and V as rows of vectors, both right-handed (the last value may be negative). */
    function svd(M) {
      const e = eigen(mm(T(M), M)); const v = [e.vectors[0], e.vectors[1], cross(e.vectors[0], e.vectors[1])];
      const a = mv(M, v[0]); const u0 = unit(a); let b = mv(M, v[1]); b = sub(b, times(u0, dot(u0, b)));
      const u1 = norm(b) > 1e-12 * (norm(a) || 1) ? unit(b) : unit(cross(u0, Math.abs(u0[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const u = [u0, u1, cross(u0, u1)];
      return { u, v, s: [dot(u[0], mv(M, v[0])), dot(u[1], mv(M, v[1])), dot(u[2], mv(M, v[2]))] };
    }
    /** The turn about w by its length (Rodrigues). */
    function turn(w) {
      const a = norm(w); if (a < 1e-14) return [[1, -w[2], w[1]], [w[2], 1, -w[0]], [-w[1], w[0], 1]];
      const [x, y, z] = times(w, 1 / a); const c = Math.cos(a); const s = Math.sin(a); const d = 1 - c;
      return [[c + x * x * d, x * y * d - z * s, x * z * d + y * s], [y * x * d + z * s, c + y * y * d, y * z * d - x * s], [z * x * d - y * s, z * y * d + x * s, c + z * z * d]];
    }
    /** A X = B for a symmetric positive A and several right sides (Cholesky), or null. @param {number[][]} A @param {number[][]} B columns */
    function solvePos(A, B) {
      const n = A.length; const L = A.map(() => new Float64Array(n));
      for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
        let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
      }
      return B.map((b) => {
        const x = Array.from(b);
        for (let i = 0; i < n; i++) { let s = x[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; }
        for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
        return x;
      });
    }

    // ---- the camera
    /** A lens is a focal length in pixels, `k` how much it bends, and the picture's middle. A mark as a direction's x and y at depth 1. */
    function flat(lens, p) { const x = (p[0] - lens.cx) / lens.f; const y = (p[1] - lens.cy) / lens.f; let u = x; let v = y; for (let i = 0; i < 8 && lens.k; i++) { const d = 1 + lens.k * (u * u + v * v); u = x / d; v = y / d; } return [u, v, 1]; }
    /** Where a point falls in a picture, or null behind the camera. */
    function project(cam, lens, X) {
      const c = mv(cam.R, X); const z = c[2] + cam.t[2]; if (!(z > 1e-9)) return null;
      const x = (c[0] + cam.t[0]) / z; const y = (c[1] + cam.t[1]) / z; const d = 1 + lens.k * (x * x + y * y);
      return [lens.cx + lens.f * d * x, lens.cy + lens.f * d * y];
    }
    /** The point nearest to several rays, and the greatest angle between two of them in degrees. @param {Array<{cam: any, ray: number[]}>} seen */
    function meet(seen) {
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; const b = [0, 0, 0]; const rays = seen.map((s) => ({ c: centreOf(s.cam), d: unit(mv(T(s.cam.R), s.ray)) }));
      for (const r of rays) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const m = (i === j ? 1 : 0) - r.d[i] * r.d[j]; A[i][j] += m; b[i] += m * r.c[j]; }
      let angle = 0; for (let i = 0; i < rays.length; i++) for (let j = i + 1; j < rays.length; j++) angle = Math.max(angle, Math.acos(clamp(dot(rays[i].d, rays[j].d), -1, 1)) / DEG);
      const x = solvePos(A, [b]); return x ? { X: x[0], angle } : null;
    }

    // ---- two pictures
    /** The turns and ways between two pictures that their shared points may mean, from an essential matrix. */
    function fromEssential(E) { const { u, v } = svd(E); const W = [[0, -1, 0], [1, 0, 0], [0, 0, 1]]; const out = []; for (const w of [W, T(W)]) { const R = mm(mm(T(u), w), v); for (const s of [1, -1]) out.push({ R, t: times(u[2], s) }); } return out; }
    /** x2ᵀ E x1 = 0 of eight points or more. */
    function essential(a, b) {
      const scale = (list) => { const m = [0, 1].map((i) => list.reduce((s, p) => s + p[i], 0) / list.length); const d = list.reduce((s, p) => s + Math.hypot(p[0] - m[0], p[1] - m[1]), 0) / list.length || 1; const k = Math.SQRT2 / d; return [[k, 0, -k * m[0]], [0, k, -k * m[1]], [0, 0, 1]]; };
      const [A, B] = [scale(a), scale(b)]; const p = a.map((x) => mv(A, x)); const q = b.map((x) => mv(B, x));
      const e = nullOf(p.map((x, i) => { const y = q[i]; return [y[0] * x[0], y[0] * x[1], y[0], y[1] * x[0], y[1] * x[1], y[1], x[0], x[1], 1]; }));
      return mm(mm(T(B), [e.slice(0, 3), e.slice(3, 6), e.slice(6, 9)]), A);
    }
    /** The ways between two pictures that a plane's four points or more may mean. */
    function fromPlane(a, b) {
      const rows = []; a.forEach((x, i) => { const y = b[i]; rows.push([0, 0, 0, -x[0], -x[1], -1, y[1] * x[0], y[1] * x[1], y[1]], [x[0], x[1], 1, 0, 0, 0, -y[0] * x[0], -y[0] * x[1], -y[0]]); });
      const h = nullOf(rows); let H = [h.slice(0, 3), h.slice(3, 6), h.slice(6, 9)]; const e = eigen(mm(T(H), H)); const mid = Math.sqrt(Math.max(e.values[1], 0)); if (mid < 1e-12) return [];
      const sign = a.reduce((s, x, i) => s + dot(b[i], mv(H, x)), 0) < 0 ? -1 : 1; H = H.map((r) => times(r, sign / mid));
      const s1 = e.values[0] / e.values[1]; const s3 = e.values[2] / e.values[1]; if (s1 - s3 < 1e-9) return [];
      const [v1, v2] = e.vectors; const v3 = cross(v1, v2); const p = Math.sqrt(Math.max(0, 1 - s3)); const q = Math.sqrt(Math.max(0, s1 - 1)); const l = Math.sqrt(s1 - s3); const out = [];
      for (const k of [1, -1]) {
        const u = [0, 1, 2].map((i) => (p * v1[i] + k * q * v3[i]) / l); const U = [v2, u, cross(v2, u)]; const Hu = mv(H, u); const Hv = mv(H, v2); const W = [Hv, Hu, cross(Hv, Hu)];
        const R = mm(T(W), U); const N = cross(v2, u); const way = [0, 1, 2].map((i) => dot(sub(H[i], R[i]), N)); if (norm(way) < 1e-9) continue;
        for (const s of [1, -1]) out.push({ R, t: times(unit(way), s) });
      }
      return out;
    }

    // ---- three points' perspective
    /** The real roots of a polynomial, the highest power first (Durand and Kerner, then Newton). */
    function roots(c) {
      while (c.length > 1 && Math.abs(c[0]) < 1e-14) c = c.slice(1);
      const n = c.length - 1; if (n < 1) return []; const a = c.map((x) => x / c[0]); let z = Array.from({ length: n }, (_, i) => [Math.cos(0.4 + 2.4 * i) * (1 + i / 7), Math.sin(0.4 + 2.4 * i) * (1 + i / 7)]);
      for (let k = 0; k < 80; k++) z = z.map((x, i) => {
        let p = [1, 0]; for (let j = 1; j <= n; j++) p = [p[0] * x[0] - p[1] * x[1] + a[j], p[0] * x[1] + p[1] * x[0]];
        let d = [1, 0]; z.forEach((y, j) => { if (j !== i) { const e = [x[0] - y[0], x[1] - y[1]]; d = [d[0] * e[0] - d[1] * e[1], d[0] * e[1] + d[1] * e[0]]; } });
        const m = d[0] ** 2 + d[1] ** 2 || 1e-30; return [x[0] - (p[0] * d[0] + p[1] * d[1]) / m, x[1] - (p[1] * d[0] - p[0] * d[1]) / m];
      });
      return z.filter((x) => Math.abs(x[1]) < 1e-3 * (1 + Math.abs(x[0]))).map((x) => { let r = x[0]; for (let i = 0; i < 4; i++) { let p = 1; let q = 0; for (let j = 1; j <= n; j++) { q = q * r + p; p = p * r + a[j]; } if (Math.abs(q) < 1e-14) break; r -= p / q; } return r; });
    }
    /** The cameras that see three points X in the directions `rays` (Grunert). */
    function perspective(rays, X) {
      const j = rays.map(unit); const [a2, b2, c2] = [sub(X[1], X[2]), sub(X[0], X[2]), sub(X[0], X[1])].map((d) => dot(d, d)); if (Math.min(a2, b2, c2) < 1e-12) return [];
      const [ca, cb, cg] = [dot(j[1], j[2]), dot(j[0], j[2]), dot(j[0], j[1])]; const q = (a2 - c2) / b2; const r = (a2 + c2) / b2; const out = [];
      const poly = [(q - 1) ** 2 - 4 * c2 / b2 * ca * ca,
        4 * (q * (1 - q) * cb - (1 - r) * ca * cg + 2 * c2 / b2 * ca * ca * cb),
        2 * (q * q - 1 + 2 * q * q * cb * cb + 2 * (b2 - c2) / b2 * ca * ca - 4 * r * ca * cb * cg + 2 * (b2 - a2) / b2 * cg * cg),
        4 * (-q * (1 + q) * cb + 2 * a2 / b2 * cg * cg * cb - (1 - r) * ca * cg),
        (1 + q) ** 2 - 4 * a2 / b2 * cg * cg];
      const frame = (p) => { const x = unit(sub(p[1], p[0])); const z = unit(cross(x, sub(p[2], p[0]))); return [x, cross(z, x), z]; };
      for (const v of roots(poly)) {
        const low = 2 * (cg - v * ca); if (!(v > 0) || Math.abs(low) < 1e-9) continue;
        const u = ((q - 1) * v * v - 2 * q * cb * v + 1 + q) / low; const s1 = Math.sqrt(b2 / (1 + v * v - 2 * v * cb)); if (!(u > 0) || !Number.isFinite(s1)) continue;
        const P = [times(j[0], s1), times(j[1], u * s1), times(j[2], v * s1)]; const R = mm(T(frame(P)), frame(X)); out.push({ R, t: sub(P[0], mv(R, X[0])) });
      }
      return out;
    }

    // ---- everything together
    /**
     * Bundle adjustment. `cams` {R, t} by picture, `lenses` {f, k, cx, cy, f0, trust}, `lensOf` picture → lens, `X` points, `obs` [{c, p, uv}].
     * `free` says what may move: cams (a set of pictures), points, lens. `wide` is Huber's limit in pixels. Changes its state in place.
     * @returns {{cost: number}}
     */
    function adjust(state, obs, free, wide, rounds = 60) {
      const cams = Array.from(new Set(obs.map((o) => o.c))).filter((c) => free.cams.has(c)); const at = new Map(cams.map((c, i) => [c, i * 6])); const used = free.lens ? Array.from(new Set(obs.map((o) => state.lensOf[o.c]))) : [];
      const lensAt = new Map(used.map((l, i) => [l, cams.length * 6 + i * 2])); const size = cams.length * 6 + used.length * 2; const points = free.points ? Array.from(new Set(obs.map((o) => o.p))) : []; const byPoint = new Map(points.map((p) => [p, []]));
      const rest = []; for (const o of obs) { const l = byPoint.get(o.p); if (l) l.push(o); else rest.push(o); }
      const soft = wide / 2; const held = (l) => { const x = state.lenses[l]; return [soft / (x.trust * x.f0), soft / 0.05]; };
      const cost = () => {
        let s = 0; for (const o of obs) { const p = project(state.cams[o.c], state.lenses[state.lensOf[o.c]], state.X[o.p]); const e = p ? Math.hypot(p[0] - o.uv[0], p[1] - o.uv[1]) : 1e4; s += e <= wide ? e * e : 2 * wide * e - wide * wide; }
        for (const l of used) { const x = state.lenses[l]; const h = held(l); s += ((x.f - x.f0) * h[0]) ** 2 + (x.k * h[1]) ** 2; }
        return s;
      };
      /** A mark's error and what moves it: [r (2), the camera and lens columns, their values (2 rows), the point's (2 × 3)], weighted. */
      const row = (o) => {
        const cam = state.cams[o.c]; const lens = state.lenses[state.lensOf[o.c]]; const Y = mv(cam.R, state.X[o.p]); const c = [Y[0] + cam.t[0], Y[1] + cam.t[1], Y[2] + cam.t[2]]; if (!(c[2] > 1e-9)) return null;
        const x = c[0] / c[2]; const y = c[1] / c[2]; const r2 = x * x + y * y; const d = 1 + lens.k * r2; const f = lens.f; const r = [lens.cx + f * d * x - o.uv[0], lens.cy + f * d * y - o.uv[1]]; const e = Math.hypot(r[0], r[1]); const w = e <= wide ? 1 : Math.sqrt(wide / e);
        // d(u, v)/d(x, y), then /d(the point before the camera).
        const [a, b, h] = [f * (d + 2 * lens.k * x * x), f * 2 * lens.k * x * y, f * (d + 2 * lens.k * y * y)]; const J = [[a / c[2], b / c[2], -(a * x + b * y) / c[2]], [b / c[2], h / c[2], -(b * x + h * y) / c[2]]];
        const cols = []; const vals = [[], []]; const i = at.get(o.c);
        if (i !== undefined) for (let k = 0; k < 2; k++) { const g = J[k]; const m = cross(Y, g); if (!k) for (let n = 0; n < 6; n++) cols.push(i + n); vals[k].push(m[0] * w, m[1] * w, m[2] * w, g[0] * w, g[1] * w, g[2] * w); }
        const l = lensAt.get(state.lensOf[o.c]); if (l !== undefined) { cols.push(l, l + 1); vals[0].push(d * x * w, f * r2 * x * w); vals[1].push(d * y * w, f * r2 * y * w); }
        return { r: [r[0] * w, r[1] * w], cols, vals, P: J.map((g) => times([0, 1, 2].map((n) => g[0] * cam.R[0][n] + g[1] * cam.R[1][n] + g[2] * cam.R[2][n]), w)) };
      };
      /** The equations with the points taken out: S (the cameras and lenses), its right side, and what gives each point back. */
      const system = (damp) => {
        const S = Array.from({ length: size }, () => new Float64Array(size)); const g = new Float64Array(size); const back = [];
        const put = (x) => { for (let k = 0; k < 2; k++) for (let i = 0; i < x.cols.length; i++) { g[x.cols[i]] -= x.vals[k][i] * x.r[k]; for (let j = 0; j < x.cols.length; j++) S[x.cols[i]][x.cols[j]] += x.vals[k][i] * x.vals[k][j]; } };
        for (const o of rest) { const x = row(o); if (x) put(x); }
        const later = [];
        for (const [p, list] of byPoint) {
          const V = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; const b = [0, 0, 0]; const W = new Map();
          for (const o of list) {
            const x = row(o); if (!x) continue; put(x);
            for (let k = 0; k < 2; k++) { for (let i = 0; i < 3; i++) { b[i] -= x.P[k][i] * x.r[k]; for (let j = 0; j < 3; j++) V[i][j] += x.P[k][i] * x.P[k][j]; } x.cols.forEach((c, i) => { let w = W.get(c); if (!w) W.set(c, w = [0, 0, 0]); for (let j = 0; j < 3; j++) w[j] += x.vals[k][i] * x.P[k][j]; }); }
          }
          for (let i = 0; i < 3; i++) V[i][i] += damp * V[i][i] + 1e-12;
          const inv = solvePos(V, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]); if (!inv) continue;
          const cols = Array.from(W.keys()); const Y = cols.map((c) => mv(inv, W.get(c))); back.push({ p, inv, b, cols, Y }); later.push([cols, Y, W, b]);
        }
        for (const l of used) { const i = /** @type {number} */ (lensAt.get(l)); const x = state.lenses[l]; const h = held(l); S[i][i] += h[0] ** 2; S[i + 1][i + 1] += h[1] ** 2; g[i] -= h[0] ** 2 * (x.f - x.f0); g[i + 1] -= h[1] ** 2 * x.k; }
        for (let i = 0; i < size; i++) S[i][i] += damp * S[i][i] + 1e-12;
        for (const [cols, Y, W, b] of later) for (let i = 0; i < cols.length; i++) { g[cols[i]] -= dot(Y[i], b); for (let j = 0; j < cols.length; j++) S[cols[i]][cols[j]] -= dot(Y[i], W.get(cols[j])); }
        return { S, g, back };
      };
      let now = cost(); let damp = 1e-3;
      for (let round = 0; round < rounds; round++) {
        const { S, g, back } = system(damp); const dc = size ? solvePos(/** @type {any} */ (S), [/** @type {any} */ (g)]) : [[]];
        if (!dc) { damp *= 10; if (damp > 1e12) break; continue; }
        const was = { cams: cams.map((c) => state.cams[c]), lenses: used.map((l) => Object.assign({}, state.lenses[l])), X: back.map((x) => state.X[x.p]) };
        cams.forEach((c, i) => { const v = dc[0].slice(i * 6, i * 6 + 6); const cam = state.cams[c]; state.cams[c] = { R: mm(turn(v.slice(0, 3)), cam.R), t: [cam.t[0] + v[3], cam.t[1] + v[4], cam.t[2] + v[5]] }; });
        used.forEach((l) => { const i = /** @type {number} */ (lensAt.get(l)); const x = state.lenses[l]; x.f = clamp(x.f + dc[0][i], x.f0 / 3, x.f0 * 3); x.k = clamp(x.k + dc[0][i + 1], -0.5, 0.5); });
        for (const x of back) { const d = mv(x.inv, x.b); x.cols.forEach((c, i) => { for (let j = 0; j < 3; j++) d[j] -= x.Y[i][j] * dc[0][c]; }); state.X[x.p] = [0, 1, 2].map((i) => state.X[x.p][i] + d[i]); }
        const next = cost();
        if (next < now) { const small = now - next < 1e-10 * (now + 1e-9); now = next; damp = Math.max(damp / 5, 1e-12); if (small) break; }
        else { cams.forEach((c, i) => { state.cams[c] = was.cams[i]; }); used.forEach((l, i) => { state.lenses[l] = was.lenses[i]; }); back.forEach((x, i) => { state.X[x.p] = was.X[i]; }); damp *= 5; if (damp > 1e10) break; }
      }
      return { cost: now, system };
    }

    /** What a camera's marks miss by, each at most `most`: the sum of squares, and how many are near. */
    function score(cam, lens, list, X, most) { let s = 0; let near = 0; for (const o of list) { const p = project(cam, lens, X[o.p]); const e = p ? Math.hypot(p[0] - o.uv[0], p[1] - o.uv[1]) : most; s += Math.min(e, most) ** 2; if (e < most) near++; } return { s, near }; }

    /** Why a picture or everything could not be solved: codes the panel puts in words. */
    class Unsolved extends Error { constructor(code) { super(code); this.code = code; } }

    /**
     * Where the pictures were taken and where the points are, in a frame and a scale of its own.
     * @param {Array<{w: number, h: number, f: number, trust?: number, lens?: string}>} pictures size and focal length in pixels; `trust` how sure that is (a
     *   share of it), `lens` the same for pictures taken with one lens at one zoom
     * @param {Array<Record<number, number[]>>} marks by point: the mark in each picture
     */
    function solveFree(pictures, marks) {
      const lenses = []; const names = new Map(); const lensOf = pictures.map((p) => { const key = [p.lens || '', p.w, p.h, Math.round(p.f)].join('|'); if (!names.has(key)) { names.set(key, lenses.length); lenses.push({ f: p.f, f0: p.f, k: 0, cx: p.w / 2, cy: p.h / 2, trust: p.trust || 0.05 }); } return names.get(key); });
      const wide = Math.max(1.5, Math.max(...pictures.map((p) => Math.max(p.w, p.h))) / 800); const most = wide * 6; const rnd = dice(7);
      const obs = []; marks.forEach((m, p) => { for (const c of Object.keys(m)) obs.push({ c: Number(c), p, uv: m[c] }); });
      const at = pictures.map((_, c) => new Map(obs.filter((o) => o.c === c).map((o) => [o.p, o.uv]))); const ray = (o) => flat(lenses[lensOf[o.c]], o.uv);
      const pairs = []; for (let a = 0; a < pictures.length; a++) for (let b = a + 1; b < pictures.length; b++) { const shared = Array.from(at[a].keys()).filter((p) => at[b].has(p)); if (shared.length >= 5) pairs.push({ a, b, shared }); }
      if (!pairs.length) throw new Unsolved('shared');
      const starts = [];
      for (const pair of pairs.sort((x, y) => y.shared.length - x.shared.length).slice(0, 15)) {
        const A = pair.shared.map((p) => ray({ c: pair.a, uv: at[pair.a].get(p) })); const B = pair.shared.map((p) => ray({ c: pair.b, uv: at[pair.b].get(p) })); const n = A.length; const some = (list, L) => list.map((i) => L[i]); const all = A.map((_, i) => i); const ways = [];
        if (n >= 8) for (const list of [all].concat(n > 8 ? choices(n, 8, 60, rnd) : [])) ways.push(...fromEssential(essential(some(list, A), some(list, B))));
        for (const list of [all].concat(choices(n, 4, 120, rnd))) ways.push(...fromPlane(some(list, A), some(list, B)));
        const tried = [];
        for (const way of ways) {
          if (!way.R.flat().every(Number.isFinite)) continue;
          const cams = [{ R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }, way]; let s = 0; const angles = [];
          pair.shared.forEach((p, i) => {
            const got = meet([{ cam: cams[0], ray: A[i] }, { cam: cams[1], ray: B[i] }]); let e = most;
            if (got) { const u = project(cams[0], lenses[lensOf[pair.a]], got.X); const v = project(cams[1], lenses[lensOf[pair.b]], got.X); if (u && v) { const x = at[pair.a].get(p); const y = at[pair.b].get(p); e = Math.min(most, Math.hypot(u[0] - x[0], u[1] - x[1]) + Math.hypot(v[0] - y[0], v[1] - y[1])); } if (e < most) angles.push(got.angle); }
            s += e * e;
          });
          if (angles.length >= 5) tried.push({ way, s, angle: angles.sort((x, y) => x - y)[angles.length >> 1], near: angles.length });
        }
        // The best of them that differ: a flat wall seen twice may mean two things, and a third picture tells which.
        const kept = [];
        for (const x of tried.sort((p, q) => q.near - p.near || p.s - q.s)) { if (kept.length >= 3) break; if (kept.every((k) => dot(k.way.t, x.way.t) < 0.995 || dot(k.way.R[2], x.way.R[2]) < 0.9995)) kept.push(x); }
        for (const x of kept) starts.push({ pair, way: x.way, worth: x.near * Math.min(1, x.angle / 12) - Math.sqrt(x.s / x.near) / most });
      }
      if (!starts.length) throw new Unsolved('start');
      starts.sort((a, b) => b.worth - a.worth);
      let best = /** @type {any} */ (null);
      for (const start of starts.slice(0, 8)) {
        const state = { cams: pictures.map(() => /** @type {any} */ (null)), lenses: lenses.map((l) => Object.assign({}, l)), lensOf, X: marks.map(() => /** @type {any} */ (null)) }; const known = new Set([start.pair.a, start.pair.b]);
        state.cams[start.pair.a] = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }; state.cams[start.pair.b] = start.way;
        const seen = () => obs.filter((o) => known.has(o.c) && state.X[o.p]);
        const grow = () => {
          marks.forEach((_, p) => {
            if (state.X[p]) return; const list = obs.filter((o) => o.p === p && known.has(o.c)); if (list.length < 2) return;
            const got = meet(list.map((o) => ({ cam: state.cams[o.c], ray: flat(state.lenses[lensOf[o.c]], o.uv) }))); if (!got || got.angle < 1) return;
            if (list.every((o) => project(state.cams[o.c], state.lenses[lensOf[o.c]], got.X))) state.X[p] = got.X;
          });
        };
        grow(); if (seen().length < 10) continue;
        adjust(state, seen(), { cams: new Set([start.pair.b]), points: true, lens: false }, wide, 40);
        const failed = new Set();
        for (;;) {
          const next = pictures.map((_, c) => ({ c, list: obs.filter((o) => o.c === c && state.X[o.p]) })).filter((x) => !known.has(x.c) && !failed.has(x.c) && x.list.length >= 4).sort((a, b) => b.list.length - a.list.length)[0];
          if (!next) { if (failed.size && failed.size < pictures.length - known.size) { failed.clear(); } break; }
          const lens = state.lenses[lensOf[next.c]]; let pose = /** @type {any} */ (null);
          for (const three of choices(next.list.length, 3, 80, rnd)) for (const cam of perspective(three.map((i) => flat(lens, next.list[i].uv)), three.map((i) => state.X[next.list[i].p]))) { const got = score(cam, lens, next.list, state.X, most); if (cam.R.flat().every(Number.isFinite) && (!pose || got.s < pose.got.s)) pose = { cam, got }; }
          if (!pose || pose.got.near < Math.max(4, next.list.length * 0.6)) { failed.add(next.c); continue; }
          state.cams[next.c] = pose.cam; known.add(next.c); failed.clear();
          adjust(state, next.list, { cams: new Set([next.c]), points: false, lens: false }, wide, 30);
          grow(); adjust(state, seen(), { cams: known, points: true, lens: known.size > 2 }, wide, 25);
        }
        const list = seen(); const done = adjust(state, list, { cams: known, points: true, lens: true }, wide, 120); const count = list.length;
        if (!best || count > best.count + 2 || (Math.abs(count - best.count) <= 2 && done.cost / count < best.cost / best.count)) best = { state, known, list, count, cost: done.cost, wide };
      }
      if (!best) throw new Unsolved('start');
      return best;
    }

    /**
     * How sure each point is, one standard deviation in the frame's own unit: from how the marks miss and how the rays cross, the
     * cameras' own uncertainty with it. The first camera and the distance to the second are held, since nothing in the pictures says them.
     */
    function sureness(best) {
      const { state, known, list, wide } = best; const cams = Array.from(known); const free = new Set(cams.slice(1)); const got = adjust(state, list, { cams: free, points: true, lens: true }, wide, 0); const { S, back } = got.system(0); const n = S.length;
      const used = Array.from(new Set(list.map((o) => o.c))).filter((c) => free.has(c)); const far = used.map((c) => state.cams[c].t).reduce((a, t, i, all) => (norm(t) > norm(all[a]) ? i : a), 0);
      const t = used.length ? state.cams[used[far]].t : [1, 0, 0]; const big = Math.max(...S.map((r, i) => r[i])) * 1e3 || 1; if (used.length) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[far * 6 + 3 + i][far * 6 + 3 + j] += big * t[i] * t[j] / dot(t, t);
      for (let i = 0; i < n; i++) S[i][i] *= 1 + 1e-10;
      let sum = 0; for (const o of list) { const p = project(state.cams[o.c], state.lenses[state.lensOf[o.c]], state.X[o.p]); const e = p ? Math.hypot(p[0] - o.uv[0], p[1] - o.uv[1]) : wide; sum += Math.min(e, wide) ** 2; }
      const over = Math.max(1, 2 * list.length - 3 * back.length - 6 * used.length - 1); const noise = Math.max(sum / over, (wide / 6) ** 2); const out = new Map();
      for (const x of back) {
        const rows = [0, 1, 2].map((j) => { const r = new Array(n).fill(0); x.cols.forEach((c, i) => { r[c] = x.Y[i][j]; }); return r; }); const inv = n ? solvePos(/** @type {any} */ (S), rows) : null;
        let v = 0; for (let j = 0; j < 3; j++) { v += x.inv[j][j]; if (inv) v += rows[j].reduce((a, r, i) => a + r * inv[j][i], 0); }
        out.set(x.p, Math.sqrt(Math.max(0, v * noise)));
      }
      return out;
    }

    /**
     * The whole task: solved, scaled by the measure, upright, with its errors.
     * @param {{pictures: Array<{w: number, h: number, f: number, trust?: number, lens?: string}>, points: Array<{id: string, marks: Record<number, number[]>}>,
     *   measures: Array<{a: string, b: string, length: number, check?: boolean}>, upright: Array<{foot: string, top: string}>, level: string[][], origin?: string, along?: string}} task
     *   `upright` are pairs one above the other, `level` sets of points at one height, `origin` the point at 0, 0, 0 and `along` one its x axis goes toward
     * @returns {any}
     */
    function solve(task) {
      const index = new Map(task.points.map((p, i) => [p.id, i])); const best = solveFree(task.pictures, task.points.map((p) => p.marks)); const { state, known, list } = best; const X = (id) => { const i = index.get(id); return i === undefined ? null : state.X[i]; };
      // Scale: the lengths known, by least squares.
      const lengths = (task.measures || []).map((m) => ({ m, l: X(m.a) && X(m.b) ? norm(sub(/** @type {any} */ (X(m.a)), /** @type {any} */ (X(m.b)))) : null })); const by = lengths.filter((x) => x.l && !x.m.check && x.m.length > 0); const scale = by.length ? by.reduce((s, x) => s + x.l * x.m.length, 0) / by.reduce((s, x) => s + x.l * x.l, 0) : null; const k = scale || 1;
      // Up: along what stands and square to what lies, weighed by their lengths; else as the pictures were held.
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let from = 'pictures'; const standing = (task.upright || []).map((x) => { const a = X(x.foot); const b = X(x.top); return a && b ? sub(b, a) : null; }).filter(Boolean);
      for (const d of standing) { const l = dot(d, d); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += (i === j ? l : 0) - d[i] * d[j]; from = 'upright'; }
      let flatSets = 0; for (const set of task.level || []) { const p = set.map(X).filter(Boolean); if (p.length < 3) continue; const c = [0, 1, 2].map((i) => p.reduce((s, x) => s + x[i], 0) / p.length); const S = [0, 1, 2].map((i) => [0, 1, 2].map((j) => p.reduce((s, x) => s + (x[i] - c[i]) * (x[j] - c[j]), 0))); const e = eigen(S).values; if (e[1] < 1e-3 * e[0]) continue; flatSets++; S.forEach((r, i) => r.forEach((v, j) => { M[i][j] += v; })); }
      const held = unit(Array.from(known).reduce((s, c) => { const y = state.cams[c].R[1]; return [s[0] - y[0], s[1] - y[1], s[2] - y[2]]; }, [0, 0, 0]));
      let up = held; if (standing.length || flatSets) { if (flatSets) from = standing.length ? 'both' : 'level'; up = eigen(M).vectors[2]; const sense = standing.length ? standing.reduce((s, d) => s + dot(/** @type {any} */ (d), up), 0) : dot(up, held); if (sense < 0) up = times(up, -1); }
      const some = state.X.filter(Boolean); const o = (task.origin && X(task.origin)) || some.reduce((a, b) => (dot(b, up) < dot(a, up) ? b : a)); let x = task.along && X(task.along) ? sub(/** @type {any} */ (X(task.along)), o) : [0, 0, 0]; x = sub(x, times(up, dot(x, up)));
      if (norm(x) < 1e-9) { const p = some.map((q) => { const d = sub(q, o); return sub(d, times(up, dot(d, up))); }).sort((a, b) => norm(b) - norm(a))[0]; x = norm(p) > 1e-9 ? p : cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]); }
      x = unit(x); const F = [x, cross(up, x), up]; const place = (p) => times(mv(F, sub(p, o)), k);
      const sure = sureness(best); const misses = list.map((ob) => { const p = project(state.cams[ob.c], state.lenses[state.lensOf[ob.c]], state.X[ob.p]); return { point: task.points[ob.p].id, picture: ob.c, dx: p ? p[0] - ob.uv[0] : NaN, dy: p ? p[1] - ob.uv[1] : NaN, px: p ? Math.hypot(p[0] - ob.uv[0], p[1] - ob.uv[1]) : 1e4 }; });
      const rms = (l) => Math.sqrt(l.reduce((s, m) => s + m.px * m.px, 0) / (l.length || 1));
      const points = task.points.map((p, i) => { const mine = misses.filter((m) => m.point === p.id); const worst = mine.slice().sort((a, b) => b.px - a.px)[0]; return state.X[i] ? { id: p.id, at: place(state.X[i]), px: rms(mine), most: worst.px, picture: worst.picture, sigma: scale ? /** @type {number} */ (sure.get(i)) * k : null, n: mine.length } : { id: p.id, at: null, n: Object.keys(p.marks).length }; });
      const cameras = task.pictures.map((_, c) => { if (!known.has(c)) return null; const cam = state.cams[c]; const lens = state.lenses[state.lensOf[c]]; const mine = misses.filter((m) => m.picture === c); const R = mm(cam.R, T(F)); const at = place(centreOf(cam)); return { at, R, f: lens.f, k: lens.k, cx: lens.cx, cy: lens.cy, px: rms(mine), n: mine.length }; });
      const worst = points.filter((p) => p.at).sort((a, b) => /** @type {any} */ (b).most - /** @type {any} */ (a).most)[0];
      return { cameras, points, misses, scale, up: from, px: rms(misses), wide: best.wide, worst: worst ? worst.id : null, measures: lengths.map((l) => ({ a: l.m.a, b: l.m.b, length: l.m.length, check: !!l.m.check, solved: l.l && scale ? l.l * k : null, error: l.l && scale && l.m.length > 0 ? l.l * k - l.m.length : null })) };
    }
    /** Where a solved camera sees a point of the model, in pixels, or null behind it. */
    const see = (c, X) => project({ R: c.R, t: times(mv(c.R, c.at), -1) }, c, X);
    /** The line in one picture along which a mark in another lies, as points in pixels: where to look for it. */
    function trail(from, to, uv, near = 0.3, far = 60) { const d = unit(mv(T(from.R), flat(from, uv))); const out = []; for (let i = 0; i <= 40; i++) { const l = near * (far / near) ** (i / 40); const p = see(to, [0, 1, 2].map((j) => from.at[j] + d[j] * l)); if (p) out.push(p); } return out; }
    /** The geometry of matches (data/photo-match): what two pictures' rays may mean, and the points where rays meet. */
    const pair = { essential, fromEssential, fromPlane, meet, choices, dice, centreOf, mm, mv, T, cross };
    return { solve, see, trail, flat, project, perspective, adjust, eigen, svd, turn, pair };
  }

  D.define('data/photo-solve', ['data/photo-camera'], (camera) => {
    const kernel = dataspatiumPhotoSolve();
    /** Solved in a worker of its own, which a signal stops. An error has `code`. @param {any} task @param {AbortSignal} [signal] @returns {Promise<any>} */
    function solve(task, signal) {
      return new Promise((resolve, reject) => {
        const stopped = () => new DOMException('stopped', 'AbortError');
        if (signal && signal.aborted) { reject(stopped()); return; }
        const source = dataspatiumPhotoSolve.toString() + '\nself.onmessage = function (ev) { try { self.postMessage({ ok: true, result: dataspatiumPhotoSolve().solve(ev.data) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err), code: (err && err.code) || "" }); } };';
        const worker = D.workers.create({ namespace: 'photo-solve', source, name: 'photo-solve', net: 'none' });
        const end = (fn, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); fn(value); }; const stop = () => end(reject, stopped());
        if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = (ev) => { const m = ev.data; if (!m || m.ok === undefined) return; if (m.ok) end(resolve, m.result); else end(reject, Object.assign(new Error(m.error), { code: m.code })); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(task);
      });
    }
    /** The focal length of a picture in its own pixels, and how sure it is. @param {any} ex what data/exif read, or null @param {number} w @param {number} h */
    function focalOf(ex, w, h) { const got = camera.fovOf(ex, w, h); return { f: h / 2 / Math.tan(got.fov * Math.PI / 360), trust: got.from === 'default' ? 0.2 : 0.04, from: got.from }; }
    /** A solved camera as Foto i modellen has it (data/photo-camera cameraOf): place, heading, tilt, roll, and the vertical field of view. */
    function placementOf(c) {
      const [, y, z] = c.R; const tilt = Math.asin(Math.max(-1, Math.min(1, z[2]))); const heading = Math.atan2(z[0], z[1]); const level = [-Math.sin(heading) * Math.sin(tilt), -Math.cos(heading) * Math.sin(tilt), Math.cos(tilt)]; const right = [Math.cos(heading), -Math.sin(heading), 0];
      const up = [-y[0], -y[1], -y[2]]; const deg = 180 / Math.PI; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      return { x: c.at[0], y: c.at[1], z: c.at[2], heading: (heading * deg + 360) % 360, tilt: tilt * deg, roll: Math.atan2(dot(up, right), dot(up, level)) * deg, fov: 2 * Math.atan(c.cy / c.f) * deg, aspect: c.cx / c.cy };
    }
    return { solve, focalOf, placementOf, kernel, make: dataspatiumPhotoSolve };
  });
})();
