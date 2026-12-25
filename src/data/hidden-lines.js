// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's lines as seen from one side, with what is hidden taken away exactly (P-143): for each of an element's edges the parts of
 * it that lie behind a surface are calculated, not drawn over, so that a facade and what lies beyond a section's cut are clean lines
 * in SVG and DXF, and the hidden ones can be drawn dashed. The kernel runs in a worker, which `signal` ends at once:
 * - an edge is drawn where the surface ends, turns by more than CREASE degrees or turns away from the viewer (a round column);
 * - where two elements pass through each other the line between their surfaces is calculated too (their triangles against each other);
 * - a line that several elements share is drawn once, by the one of the highest `rank`, else the nearest.
 * A model over MOST_TRIANGLES, or whose surfaces lie so many deep that the work passes MOST_LOOKS, is left to
 * data/model-elevations' way (each element painted over those behind it): `run` says why. Nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The kernel, self-contained for the worker. Lengths in metres: u to the right, v up, d the depth away from the viewer. */
  function dataspatiumHiddenLines() {
    /** How far behind a surface a line is hidden, the shortest piece kept, and how near two lines are the same one. */
    const EPS = 1e-3; const SHORT = 5e-4; const SAME = 5e-4;
    const COS = Math.cos((25 * Math.PI) / 180);
    /** The most triangle pairs tried for where elements pass through each other, and lines compared to find doubles. */
    const MOST_PAIRS = 4e7; const MOST_SAME = 4e7;

    /** The parts of `list` (sorted pairs) outside [a, b]. */
    function without(list, a, b) {
      const out = [];
      for (const [p, q] of list) { if (b <= p || a >= q) { out.push([p, q]); continue; } if (a > p) out.push([p, a]); if (b < q) out.push([b, q]); }
      return out;
    }

    /**
     * @param {{starts: Uint32Array, pos: Float64Array, ranks: Float32Array, marked?: Uint8Array, hidden?: boolean, looks: number}} o element e's triangles are
     *   starts[e] to starts[e + 1], nine numbers each; hidden: give the hidden lines too; looks: the most triangles tried against lines
     * @returns {{bare: Uint8Array, lines: Float64Array, at: Uint32Array, dark: Float64Array, darkAt: Uint32Array, crossings: boolean, doubles: boolean, looks: number, edges: number}}
     */
    function solve(o) {
      const { starts, pos, ranks } = o; const parts = starts.length - 1; const all = pos.length / 9;
      // ---- each triangle: its plane as a depth over u and v (none for one seen on edge), and each element's edges
      const plane = new Float64Array(all * 3); const solid = new Uint8Array(all);
      const edges = []; const boxes = new Float64Array(parts * 6);
      // An element's corners are found by their place to 0.2 mm in one table for all of them: `mine` says whose a slot is.
      let most = 0; for (let e = 0; e < parts; e++) most = Math.max(most, starts[e + 1] - starts[e]);
      let slots = 64; while (slots < most * 6) slots *= 2;
      const mine = new Uint32Array(slots); const slot = new Uint32Array(slots);
      for (let e = 0; e < parts; e++) {
        const vs = []; const ks = []; const own = new Map();
        const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        const vertex = (i) => {
          const p = [pos[i], pos[i + 1], pos[i + 2]];
          for (let k = 0; k < 3; k++) { if (p[k] < box[k]) box[k] = p[k]; if (p[k] > box[k + 3]) box[k + 3] = p[k]; }
          const x = Math.round(p[0] * 5000); const y = Math.round(p[1] * 5000); const z = Math.round(p[2] * 5000);
          let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)); h = (h ^ (h >>> 15)) & (slots - 1);
          for (; mine[h] === e + 1; h = (h + 1) & (slots - 1)) { const at = slot[h]; if (ks[at * 3] === x && ks[at * 3 + 1] === y && ks[at * 3 + 2] === z) return at; }
          mine[h] = e + 1; slot[h] = vs.length; ks.push(x, y, z); return vs.push(p) - 1;
        };
        for (let t = starts[e]; t < starts[e + 1]; t++) {
          const i = [vertex(t * 9), vertex(t * 9 + 3), vertex(t * 9 + 6)];
          if (i[0] === i[1] || i[1] === i[2] || i[0] === i[2]) continue;
          const [A, B, C] = [vs[i[0]], vs[i[1]], vs[i[2]]];
          const a = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const b = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
          const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(n[0], n[1], n[2]);
          if (!(l > 1e-10)) continue;
          n[0] /= l; n[1] /= l; n[2] /= l;
          if (Math.abs(n[2]) > 1e-4) { solid[t] = 1; plane[t * 3] = -n[0] / n[2]; plane[t * 3 + 1] = -n[1] / n[2]; plane[t * 3 + 2] = A[2] + (n[0] * A[0] + n[1] * A[1]) / n[2]; }
          for (let k = 0; k < 3; k++) {
            const p = i[k]; const q = i[(k + 1) % 3]; const key = p < q ? p * 4294967296 + q : q * 4294967296 + p;
            const g = own.get(key);
            if (!g) { own.set(key, { p, q, n, count: 1, keep: false }); continue; }
            g.count++;
            const dot = g.n[0] * n[0] + g.n[1] * n[1] + g.n[2] * n[2];
            if (Math.abs(dot) < COS || (dot > 0 && dot < 0.99999 && (g.n[2] > 1e-4) !== (n[2] > 1e-4))) g.keep = true;
          }
        }
        for (const g of own.values()) if (g.keep || g.count === 1) edges.push([vs[g.p], vs[g.q], e]);
        boxes.set(box, e * 6);
      }
      const drawn = edges.length;

      // ---- the squares the triangles are found by
      let u0 = Infinity; let v0 = Infinity; let u1 = -Infinity; let v1 = -Infinity;
      for (let i = 0; i < pos.length; i += 3) { if (pos[i] < u0) u0 = pos[i]; if (pos[i] > u1) u1 = pos[i]; if (pos[i + 1] < v0) v0 = pos[i + 1]; if (pos[i + 1] > v1) v1 = pos[i + 1]; }
      let size = Math.max(1e-6, Math.sqrt(((u1 - u0) * (v1 - v0)) / Math.max(1, all)), (u1 - u0) / 4000, (v1 - v0) / 4000);
      let nu = 0; let nv = 0; let from = new Uint32Array(1); let filed = new Uint32Array(0);
      let cells = new Uint32Array(1 << 16); let total = 0; const cellsAt = new Uint32Array(all + 1);
      /** The squares a triangle touches, added to `cells`: row by row, the columns its part of the row spans. */
      const squares = (t) => {
        const i = t * 9; const au = pos[i]; const av = pos[i + 1]; const bu = pos[i + 3]; const bv = pos[i + 4]; const cu = pos[i + 6]; const cv = pos[i + 7];
        const lo = Math.floor((Math.min(av, bv, cv) - v0) / size); const hi = Math.floor((Math.max(av, bv, cv) - v0) / size);
        for (let y = lo; y <= hi; y++) {
          const a = v0 + y * size - 1e-6; const b = a + size + 2e-6; let x0 = Infinity; let x1 = -Infinity;
          for (let k = 0; k < 3; k++) {
            const px = k === 0 ? au : k === 1 ? bu : cu; const py = k === 0 ? av : k === 1 ? bv : cv; const qx = k === 0 ? bu : k === 1 ? cu : au; const qy = k === 0 ? bv : k === 1 ? cv : av;
            if (py >= a && py <= b) { if (px < x0) x0 = px; if (px > x1) x1 = px; }
            if ((py < a) !== (qy < a)) { const x = px + ((a - py) / (qy - py)) * (qx - px); if (x < x0) x0 = x; if (x > x1) x1 = x; }
            if ((py < b) !== (qy < b)) { const x = px + ((b - py) / (qy - py)) * (qx - px); if (x < x0) x0 = x; if (x > x1) x1 = x; }
          }
          const first = Math.max(0, Math.floor((x0 - 1e-6 - u0) / size)); const last = Math.min(nu - 1, Math.floor((x1 + 1e-6 - u0) / size));
          if (total + last - first + 1 > cells.length) { const more = new Uint32Array(Math.max(cells.length * 2, total + last - first + 1)); more.set(cells); cells = more; }
          for (let x = first; x <= last; x++) cells[total++] = y * nu + x;
        }
      };
      // The triangles by their nearest corner, so that a square's list may be left where the rest begin behind the line.
      const nearest = new Float64Array(all); for (let t = 0; t < all; t++) nearest[t] = Math.min(pos[t * 9 + 2], pos[t * 9 + 5], pos[t * 9 + 8]);
      const nearFirst = Uint32Array.from({ length: all }, (_x, t) => t).sort((a, b) => nearest[a] - nearest[b] || a - b);
      for (;;) {
        nu = Math.floor((u1 - u0) / size) + 1; nv = Math.floor((v1 - v0) / size) + 1; total = 0;
        for (let t = 0; t < all && total <= 2e7; t++) { if (solid[t]) squares(t); cellsAt[t + 1] = total; }
        if (total > 2e7) { size *= 2; continue; }
        const next = new Uint32Array(nu * nv + 1); for (let k = 0; k < total; k++) next[cells[k] + 1]++;
        for (let c = 0; c < nu * nv; c++) next[c + 1] += next[c];
        from = next.slice(); filed = new Uint32Array(total);
        for (const t of nearFirst) for (let k = cellsAt[t]; k < cellsAt[t + 1]; k++) filed[next[cells[k]]++] = t;
        break;
      }
      cells = new Uint32Array(0);

      // ---- where two elements pass through each other: the line their triangles share
      let pairs = 0; let crossings = true;
      const order = Array.from({ length: parts }, (_x, e) => e).filter((e) => boxes[e * 6] < Infinity).sort((a, b) => boxes[a * 6] - boxes[b * 6]);
      const near = (t, b) => { for (let k = 0; k < 3; k++) { const i = t * 9 + k; if (Math.max(pos[i], pos[i + 3], pos[i + 6]) < b[k] || Math.min(pos[i], pos[i + 3], pos[i + 6]) > b[k + 3]) return false; } return true; };
      const point = (t, k) => [pos[t * 9 + k * 3], pos[t * 9 + k * 3 + 1], pos[t * 9 + k * 3 + 2]];
      /** Where a triangle crosses the plane of another (n, w): its two points there; null when it only touches it. */
      const cut = (t, n, w) => {
        const p = [point(t, 0), point(t, 1), point(t, 2)]; const d = p.map((q) => n[0] * q[0] + n[1] * q[1] + n[2] * q[2] - w);
        if (!(Math.max(d[0], d[1], d[2]) > SAME && Math.min(d[0], d[1], d[2]) < -SAME)) return null;
        const out = [];
        for (let k = 0; k < 3; k++) { const m = (k + 1) % 3; if ((d[k] < 0) !== (d[m] < 0)) { const f = d[k] / (d[k] - d[m]); out.push([0, 1, 2].map((j) => p[k][j] + f * (p[m][j] - p[k][j]))); } }
        return out.length === 2 ? out : null;
      };
      const normal = (t) => {
        const [A, B, C] = [point(t, 0), point(t, 1), point(t, 2)]; const a = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const b = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(n[0], n[1], n[2]);
        return l > 1e-10 ? [n[0] / l, n[1] / l, n[2] / l, (n[0] * A[0] + n[1] * A[1] + n[2] * A[2]) / l] : null;
      };
      for (let i = 0; i < order.length && crossings; i++) {
        const a = order[i]; const A = boxes.subarray(a * 6, a * 6 + 6);
        for (let j = i + 1; j < order.length; j++) {
          const b = order[j]; const B = boxes.subarray(b * 6, b * 6 + 6);
          if (B[0] > A[3]) break;
          if (++pairs > MOST_PAIRS) { crossings = false; break; }
          if (Math.min(A[4], B[4]) - Math.max(A[1], B[1]) < 2 * SAME || Math.min(A[5], B[5]) - Math.max(A[2], B[2]) < 2 * SAME || Math.min(A[3], B[3]) - Math.max(A[0], B[0]) < 2 * SAME) continue;
          const both = [0, 1, 2].map((k) => Math.max(A[k], B[k])).concat([3, 4, 5].map((k) => Math.min(A[k], B[k])));
          const ta = []; const tb = [];
          for (let t = starts[a]; t < starts[a + 1]; t++) if (near(t, both)) ta.push(t);
          if (!ta.length) continue;
          for (let t = starts[b]; t < starts[b + 1]; t++) if (near(t, both)) { const n = normal(t); if (n) tb.push([t, n]); }
          pairs += ta.length + tb.length;
          if (pairs + ta.length * tb.length > MOST_PAIRS) { crossings = false; break; }
          pairs += ta.length * tb.length;
          for (const t of ta) {
            const n = tb.length ? normal(t) : null; if (!n) continue;
            const b6 = [0, 1, 2].map((k) => Math.min(pos[t * 9 + k], pos[t * 9 + k + 3], pos[t * 9 + k + 6])).concat([0, 1, 2].map((k) => Math.max(pos[t * 9 + k], pos[t * 9 + k + 3], pos[t * 9 + k + 6])));
            for (const [s, m] of tb) {
              if (!near(s, b6)) continue;
              const p = cut(t, m, m[3]); if (!p) continue;
              const q = cut(s, n, n[3]); if (!q) continue;
              const dir = [n[1] * m[2] - n[2] * m[1], n[2] * m[0] - n[0] * m[2], n[0] * m[1] - n[1] * m[0]]; const l = Math.hypot(dir[0], dir[1], dir[2]);
              if (l < 1e-3) continue;
              const on = (x) => (dir[0] * x[0] + dir[1] * x[1] + dir[2] * x[2]) / l;
              const [p0, p1, q0, q1] = [on(p[0]), on(p[1]), on(q[0]), on(q[1])];
              const lo = Math.max(Math.min(p0, p1), Math.min(q0, q1)); const hi = Math.min(Math.max(p0, p1), Math.max(q0, q1));
              if (hi - lo < SHORT) continue;
              const x = (w) => p[0].map((v, k) => v + ((w - p0) * dir[k]) / l);
              edges.push([x(lo), x(hi), ranks[a] >= ranks[b] ? a : b]);
            }
          }
        }
      }

      // ---- each edge against the triangles in the squares it goes through
      const stamp = new Uint32Array(all); let looks = 0; const seen = []; const dark = []; let turn = 0;
      const span = [0, 0];
      /** The part of the line inside the triangle and behind it by more than EPS, in `span`. */
      const cover = (A, B, t) => {
        let a = 0; let b = 1; const i = t * 9; const du = B[0] - A[0]; const dv = B[1] - A[1];
        const area = (pos[i + 3] - pos[i]) * (pos[i + 7] - pos[i + 1]) - (pos[i + 6] - pos[i]) * (pos[i + 4] - pos[i + 1]); const sign = area > 0 ? 1 : -1;
        for (let k = 0; k < 9; k += 3) {
          const m = i + ((k + 3) % 9); const pu = pos[i + k]; const pv = pos[i + k + 1]; const eu = pos[m] - pu; const ev = pos[m + 1] - pv; const l = Math.hypot(eu, ev) || 1;
          // On a side counts as in, or the line would show through the side two triangles share.
          const f = (sign * (eu * (A[1] - pv) - ev * (A[0] - pu))) / l + 1e-7; const g = (sign * (eu * dv - ev * du)) / l;
          if (Math.abs(g) < 1e-12) { if (f < 0) return false; } else if (g > 0) { if (-f / g > a) a = -f / g; } else if (-f / g < b) b = -f / g;
          if (a >= b) return false;
        }
        const f = A[2] - (plane[t * 3] * A[0] + plane[t * 3 + 1] * A[1] + plane[t * 3 + 2]) - EPS; const g = B[2] - A[2] - (plane[t * 3] * du + plane[t * 3 + 1] * dv);
        if (Math.abs(g) < 1e-12) { if (f <= 0) return false; } else if (g > 0) { if (-f / g > a) a = -f / g; } else if (-f / g < b) b = -f / g;
        if (a >= b) return false;
        span[0] = a; span[1] = b; return true;
      };
      /** The parts of a line that are behind something, from 0 to 1 and in order. */
      const hiddenOf = (A, B) => {
        turn++; const hid = []; let whole = false;
        const lo = A[0] <= B[0] ? A : B; const hi = lo === A ? B : A; const du = hi[0] - lo[0]; const last = Math.max(A[2], B[2]);
        const c0 = Math.floor((lo[0] - u0) / size); const c1 = Math.floor((hi[0] - u0) / size);
        const at = (u) => lo[1] + (hi[1] - lo[1]) * Math.min(1, Math.max(0, (u - lo[0]) / du));
        for (let x = c0; x <= c1 && !whole; x++) {
          const va = c0 === c1 || du < 1e-12 ? lo[1] : at(u0 + x * size - 1e-9); const vb = c0 === c1 || du < 1e-12 ? hi[1] : at(u0 + (x + 1) * size + 1e-9);
          const r0 = Math.max(0, Math.floor((Math.min(va, vb) - 1e-9 - v0) / size)); const r1 = Math.min(nv - 1, Math.floor((Math.max(va, vb) + 1e-9 - v0) / size));
          for (let y = r0; y <= r1 && !whole; y++) {
            const c = y * nu + x;
            for (let k = from[c]; k < from[c + 1]; k++) {
              const t = filed[k]; if (nearest[t] > last) break; if (stamp[t] === turn) continue;
              stamp[t] = turn; looks++;
              if (!cover(A, B, t)) continue;
              if (span[0] <= 0 && span[1] >= 1) { whole = true; break; }
              hid.push([span[0], span[1]]);
            }
          }
        }
        if (looks > o.looks) throw new Error('heavy');
        return whole ? [[0, 1]] : hid.sort((p, q) => p[0] - q[0]);
      };
      for (const [A, B, e] of edges) {
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]); if (len < SHORT) continue;
        let hid = hiddenOf(A, B);
        // One that is marked shows its outline where it fills a hole set back in a wall, whose side counts as before it: its line is in view where its own surface just inside it is.
        if (hid.length && o.marked && o.marked[e]) {
          const nu2 = -(B[1] - A[1]) / len; const nv2 = (B[0] - A[0]) / len; const to = (boxes[e * 6] + boxes[e * 6 + 3] - A[0] - B[0]) * nu2 + (boxes[e * 6 + 1] + boxes[e * 6 + 4] - A[1] - B[1]) * nv2 < 0 ? -2 * EPS : 2 * EPS;
          const inside = hiddenOf([A[0] + nu2 * to, A[1] + nv2 * to, A[2]], [B[0] + nu2 * to, B[1] + nv2 * to, B[2]]); const both = [];
          for (const [a, b] of hid) for (const [c, d] of inside) if (Math.min(b, d) > Math.max(a, c)) both.push([Math.max(a, c), Math.min(b, d)]);
          hid = both.sort((p, q) => p[0] - q[0]);
        }
        const add = (list, a, b) => { if ((b - a) * len >= SHORT) { const p = [0, 1, 2].map((k) => A[k] + (B[k] - A[k]) * a); const q = [0, 1, 2].map((k) => A[k] + (B[k] - A[k]) * b); list.push({ e, p, q, d: (p[2] + q[2]) / 2 }); } };
        let to = 0; let begun = 0;
        const gap = SHORT / len;
        for (const [a, b] of hid) { if (a > to + gap) { add(seen, to, a); if (o.hidden && to > begun) add(dark, begun, to); begun = a; } if (b > to) to = b; }
        if (to < 1 - gap) { add(seen, to, 1); if (o.hidden && to > begun) add(dark, begun, to); } else if (o.hidden) add(dark, begun, 1);
      }

      // ---- one line where several lie on each other: the seen before the hidden, the highest rank first, then the nearest
      const mu = (u0 + u1) / 2; const mv = (v0 + v1) / 2; const bins = new Map(); let same = 0; let doubles = true;
      const single = (list) => {
        list.sort((x, y) => ranks[y.e] - ranks[x.e] || x.d - y.d);
        const out = Array.from({ length: parts }, () => /** @type {number[]} */ ([]));
        for (const s of list) {
          let du = s.q[0] - s.p[0]; let dv = s.q[1] - s.p[1]; const len = Math.hypot(du, dv); du /= len; dv /= len;
          if (dv < -1e-9 || (Math.abs(dv) <= 1e-9 && du < 0)) { du = -du; dv = -dv; }
          const angle = Math.atan2(dv, du); const turns = Math.round(angle / 0.002); const half = Math.round(Math.PI / 0.002);
          const off = du * (s.p[1] - mv) - dv * (s.p[0] - mu); let left = [[0, 1]];
          for (let i = -1; i <= 1 && left.length && doubles; i++) for (let j = -1; j <= 1 && left.length && doubles; j++) {
            // A direction just under half a turn is the same as one just over none, its offset the other way.
            const m = turns + i; const round = m < 0 || m > half; const key = (round ? (m < 0 ? m + half : m - half) : m) + '|' + (round ? -1 : 1) * (Math.round(off / 0.002) + j);
            for (const o2 of bins.get(key) || []) {
              if (++same > MOST_SAME) { doubles = false; break; }
              const away = (p) => o2.du * (p[1] - o2.p[1]) - o2.dv * (p[0] - o2.p[0]);
              if (Math.abs(away(s.p)) > SAME || Math.abs(away(s.q)) > SAME) continue;
              const along = (p) => ((p[0] - s.p[0]) * (s.q[0] - s.p[0]) + (p[1] - s.p[1]) * (s.q[1] - s.p[1])) / (len * len);
              const a = along(o2.p); const b = along(o2.q);
              left = without(left, Math.min(a, b), Math.max(a, b));
              if (!left.length) break;
            }
          }
          const at = (f) => [s.p[0] + f * (s.q[0] - s.p[0]), s.p[1] + f * (s.q[1] - s.p[1])];
          for (const [a, b] of left) {
            if ((b - a) * len < SHORT) continue;
            const p = at(a); const q = at(b); out[s.e].push(p[0], p[1], q[0], q[1]);
            const key = turns + '|' + Math.round(off / 0.002); const g = bins.get(key) || bins.set(key, []).get(key); g.push({ p, q, du, dv });
          }
        }
        const flat = new Float64Array(out.reduce((n, l) => n + l.length, 0)); const starts2 = new Uint32Array(parts + 1); let n = 0;
        out.forEach((l, e) => { flat.set(l, n); n += l.length; starts2[e + 1] = n; });
        return { flat, starts: starts2 };
      };
      const one = single(seen); const two = single(dark);
      // An element whose lines lie on another's (a window that fills its opening) may have none left, or only a sill, though its surface is in view: whether it is.
      const bare = new Uint8Array(parts);
      for (let e = 0; e < parts; e++) {
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = one.starts[e]; i < one.starts[e + 1]; i += 2) { const u = one.flat[i]; const v = one.flat[i + 1]; if (u < b[0]) b[0] = u; if (v < b[1]) b[1] = v; if (u > b[2]) b[2] = u; if (v > b[3]) b[3] = v; }
        if (b[2] - b[0] > 0.01 && b[3] - b[1] > 0.01) continue;
        const own = []; for (let t = starts[e]; t < starts[e + 1]; t++) if (solid[t]) { const i = t * 9; own.push([t, Math.abs((pos[i + 3] - pos[i]) * (pos[i + 7] - pos[i + 1]) - (pos[i + 6] - pos[i]) * (pos[i + 4] - pos[i + 1]))]); }
        own.sort((x, y) => y[1] - x[1]);
        for (const [t] of own.slice(0, 8)) {
          const i = t * 9; const p = [0, 1, 2].map((k) => (pos[i + k] + pos[i + 3 + k] + pos[i + 6 + k]) / 3);
          const c = Math.min(nv - 1, Math.max(0, Math.floor((p[1] - v0) / size))) * nu + Math.min(nu - 1, Math.max(0, Math.floor((p[0] - u0) / size))); let free = true;
          for (let k = from[c]; k < from[c + 1] && free; k++) {
            const q = filed[k]; const j = q * 9; if (!solid[q]) continue;
            const s = [0, 3, 6].map((m) => { const n = j + ((m + 3) % 9); return (pos[n] - pos[j + m]) * (p[1] - pos[j + m + 1]) - (pos[n + 1] - pos[j + m + 1]) * (p[0] - pos[j + m]); });
            if ((s.every((x) => x >= -1e-9) || s.every((x) => x <= 1e-9)) && plane[q * 3] * p[0] + plane[q * 3 + 1] * p[1] + plane[q * 3 + 2] < p[2] - EPS) free = false;
          }
          if (free) { bare[e] = 1; break; }
        }
      }
      return { bare, lines: one.flat, at: one.starts, dark: two.flat, darkAt: two.starts, crossings, doubles, looks, edges: drawn };
    }
    const mm = (v) => Math.round(v * 1000) / 1000 || 0;
    /**
     * solve's answer as the drawing takes it, to the millimetre: `tris` each element's own surface (from trisAt[e] to trisAt[e + 1], six numbers a
     * triangle, turned one way), for what is drawn before it, when it has a line; `boxes` the box (four numbers) of each bare one.
     * @param {any} o solve's @returns {any}
     */
    function answer(o) {
      const got = solve(o); const { starts, pos } = o; const parts = starts.length - 1; const tris = new Float64Array((pos.length / 9) * 6); const trisAt = new Uint32Array(parts + 1); const boxes = new Float64Array(parts * 4); let n = 0;
      for (const list of [got.lines, got.dark]) for (let i = 0; i < list.length; i++) list[i] = mm(list[i]);
      for (let e = 0; e < parts; e++) {
        if (got.bare[e]) {
          let u0 = Infinity; let v0 = Infinity; let u1 = -Infinity; let v1 = -Infinity;
          for (let i = starts[e] * 9; i < starts[e + 1] * 9; i += 3) { const u = pos[i]; const v = pos[i + 1]; if (u < u0) u0 = u; if (v < v0) v0 = v; if (u > u1) u1 = u; if (v > v1) v1 = v; }
          boxes[e * 4] = mm(u0); boxes[e * 4 + 1] = mm(v0); boxes[e * 4 + 2] = mm(u1); boxes[e * 4 + 3] = mm(v1);
        }
        if (got.at[e + 1] > got.at[e]) for (let t = starts[e]; t < starts[e + 1]; t++) {
          const i = t * 9; const area = (pos[i + 3] - pos[i]) * (pos[i + 7] - pos[i + 1]) - (pos[i + 6] - pos[i]) * (pos[i + 4] - pos[i + 1]);
          if (Math.abs(area) < 8e-6) continue;
          const b = area > 0 ? i + 3 : i + 6; const c = area > 0 ? i + 6 : i + 3;
          tris[n] = mm(pos[i]); tris[n + 1] = mm(pos[i + 1]); tris[n + 2] = mm(pos[b]); tris[n + 3] = mm(pos[b + 1]); tris[n + 4] = mm(pos[c]); tris[n + 5] = mm(pos[c + 1]); n += 6;
        }
        trisAt[e + 1] = n;
      }
      return Object.assign(got, { tris: tris.slice(0, n), trisAt, boxes });
    }
    return { answer };
  }

  D.define('data/hidden-lines', ['data/model-elevations'], (elevations) => {
    /**
     * The largest model drawn this way, and the most triangles tried against lines. Measured in V8 on FZK-Haus in several copies (P-143):
     * 21 650 triangles take 0.3-0.5 s a view, 86 600 1-1.5 s and 259 800 3-4 s, with 15 million tries at the most.
     */
    const MOST_TRIANGLES = 300000; const MOST_LOOKS = 3e8;
    /** How long the main thread is held at the most (ms), looked at every so many triangles. */
    const HOLD = 12; const SLICE = 2000;
    const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
    const stopped = () => { const err = new Error(D.t('drawing.hidden.stopped')); err.name = 'AbortError'; return err; };

    /** An affine change of coordinates as its three rows of four numbers, read at points far enough apart for an offset of thousands of kilometres. @param {(x: number, y: number, z: number) => number[]} fn */
    function matrixOf(fn) {
      const F = 1024; const o = fn(0, 0, 0); const by = [[F, 0, 0], [0, F, 0], [0, 0, F]].map(([x, y, z]) => { const a = fn(x, y, z); const b = fn(-x, -y, -z); return a.map((v, i) => (v - b[i]) / (2 * F)); });
      return [0, 1, 2].map((i) => [by[0][i], by[1][i], by[2][i], o[i]]);
    }

    /** @param {any} message @param {Transferable[]} transfer @param {AbortSignal} [signal] @returns {Promise<any>} */
    function inWorker(message, transfer, signal) {
      return new Promise((resolve, reject) => {
        if (signal && signal.aborted) { reject(stopped()); return; }
        const source = D.workers.functionSource(dataspatiumHiddenLines) + '\nself.onmessage = function (ev) { try { var r = dataspatiumHiddenLines().answer(ev.data); self.postMessage({ ok: true, result: r }, [r.lines.buffer, r.at.buffer, r.dark.buffer, r.darkAt.buffer, r.tris.buffer, r.trisAt.buffer, r.boxes.buffer, r.bare.buffer]); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'hidden-lines', source, name: 'hidden-lines', net: 'none' });
        const end = (fn, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); fn(value); };
        const stop = () => end(reject, stopped());
        if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = (ev) => { if (!ev.data || ev.data.ok === undefined) return; if (ev.data.ok) end(resolve, ev.data.result); else end(reject, new Error(ev.data.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(message, transfer);
      });
    }

    /**
     * What is seen from a side, as data/model-elevations' elevationAsync gives it but with only the lines in view.
     * @param {any} meshes @param {number[]} ids @param {string} side one of data/model-elevations' SIDES @param {(x: number, y: number, z: number) => number[]} toModel affine
     * @param {{near?: number, far?: number, hidden?: boolean, rank?: (id: number) => number, marked?: (id: number) => boolean, signal?: AbortSignal, solve?: (message: any) => any}} [o]
     *   near and far the depths shown; hidden: the hidden lines too; rank: who draws a line that several share (its weight); marked: whose outline shows where it fills a hole; solve: the tests' kernel without a worker
     * @returns {Promise<{elements?: Array<{id: number, depth: number, tris: number[], edges: number[], dark: number[], whole?: number[]}>, shared?: Array<{id: number, whole: number[]}>, box?: number[]|null, truncated?: boolean, triangles?: number, crossings?: boolean, why?: 'big'|'heavy'}>}
     *   `shared` the elements in view that others' lines go round, `whole` the box of such a one, and of one with a single line of its own;
     *   far to near, the elements with a line in view (or a hidden one); `why` alone when the model is left to the other way; crossings false when the lines where elements pass through each other were too many to seek
     */
    async function run(meshes, ids, side, toModel, o = {}) {
      const { view } = elevations.SIDES[side]; const clip = typeof o.near === 'number' || typeof o.far === 'number' ? o : null;
      let count = 0;
      for (const id of ids) { const list = meshes.byElement.get(id) || []; for (let i = 0; i + 2 < list.length; i += 3) { const b = meshes.batches[list[i]]; if (b && !b.points) count += Math.floor(list[i + 2] / 3); } }
      if (count > MOST_TRIANGLES) return { why: 'big' };
      let pos = new Float64Array(count * 9); let n = 0; const starts = [0]; const own = []; const depths = []; let since = 0; let begun = performance.now();
      const box = [Infinity, Infinity, -Infinity, -Infinity]; const rest = async () => { if (performance.now() - begun < HOLD) return; await pause(); if (o.signal && o.signal.aborted) throw stopped(); begun = performance.now(); };
      const [mu, mv, md] = matrixOf((x, y, z) => view(toModel(x, y, z))); const near = clip && typeof clip.near === 'number' ? clip.near : -Infinity; const far = clip && typeof clip.far === 'number' ? clip.far : Infinity; const T = new Float64Array(9);
      for (const id of ids) {
        const list = meshes.byElement.get(id); if (!list) continue;
        let depth = Infinity; const first = n;
        const add = (/** @type {ArrayLike<number>} */ q) => {
          for (let j = 0; j < 9; j++) if (!Number.isFinite(q[j])) return;
          if ((n + 1) * 9 > pos.length) { const more = new Float64Array(Math.max(90, Math.ceil(pos.length / 6) * 9)); more.set(pos); pos = more; }
          for (let j = 0; j < 9; j += 3) { const u = q[j]; const v = q[j + 1]; if (q[j + 2] < depth) depth = q[j + 2]; if (u < box[0]) box[0] = u; if (v < box[1]) box[1] = v; if (u > box[2]) box[2] = u; if (v > box[3]) box[3] = v; }
          pos.set(q, n * 9); n++;
        };
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; if (!batch || batch.points) continue; const { index, positions } = batch;
          for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) {
            for (let j = 0; j < 3; j++) {
              const v = index[k + j] * 3; const x = positions[v]; const y = positions[v + 1]; const z = positions[v + 2];
              T[j * 3] = mu[0] * x + mu[1] * y + mu[2] * z + mu[3]; T[j * 3 + 1] = mv[0] * x + mv[1] * y + mv[2] * z + mv[3]; T[j * 3 + 2] = md[0] * x + md[1] * y + md[2] * z + md[3];
            }
            // Only one that the cut or the far depth goes through is cut.
            const lo = Math.min(T[2], T[5], T[8]); const hi = Math.max(T[2], T[5], T[8]);
            if (lo >= near && hi <= far) add(T); else if (hi >= near && lo <= far) for (const q of elevations.clipped([[T[0], T[1], T[2]], [T[3], T[4], T[5]], [T[6], T[7], T[8]]], (p) => p, clip || {})) add(q.flat());
            if (++since >= SLICE) { since = 0; await rest(); }
          }
        }
        if (n > first) { own.push(id); depths.push(depth); starts.push(n); }
      }
      if (!n) return { elements: [], box: null, truncated: false, triangles: 0, crossings: true };
      const message = { starts: Uint32Array.from(starts), pos: n * 9 === pos.length ? pos : pos.slice(0, n * 9), ranks: Float32Array.from(own, (id) => (o.rank ? o.rank(id) : 0)), marked: o.marked ? Uint8Array.from(own, (id) => (o.marked && o.marked(id) ? 1 : 0)) : undefined, hidden: !!o.hidden, looks: MOST_LOOKS };
      const mm = (v) => Math.round(v * 1000) / 1000 || 0;
      let got;
      try { got = o.solve ? o.solve(message) : await inWorker(message, [message.pos.buffer, message.starts.buffer, message.ranks.buffer], o.signal); } catch (err) { if (String(err && err.message) === 'heavy') return { why: 'heavy' }; throw err; }
      // The worker has rounded and turned all of it: here it is only shared out.
      const elements = []; const shared = []; const part = (list, at, e) => Array.from(list.subarray(at[e], at[e + 1])); begun = performance.now();
      for (let e = 0; e < own.length; e++) {
        const edges = part(got.lines, got.at, e); const dark = part(got.dark, got.darkAt, e);
        let whole = null;
        if (got.bare[e]) { const [u0, v0, u1, v1] = got.boxes.subarray(e * 4, e * 4 + 4); whole = [u0, v0, u1, v0, u1, v0, u1, v1, u1, v1, u0, v1, u0, v1, u0, v0]; if (!edges.length) shared.push({ id: own[e], whole }); }
        if (!edges.length && !dark.length) continue;
        elements.push(Object.assign({ id: own[e], depth: depths[e], tris: part(got.tris, got.trisAt, e), edges, dark }, whole && edges.length ? { whole } : {}));
        await rest();
      }
      elements.sort((x, y) => y.depth - x.depth);
      return { elements, shared, box: box.map(mm), truncated: false, triangles: n, crossings: got.crossings };
    }
    return { run, stopped, MOST_TRIANGLES, MOST_LOOKS, solve: (message) => dataspatiumHiddenLines().answer(message) };
  });
})();
