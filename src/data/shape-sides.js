// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The straight sides of a volume's outline, and one of them moved sideways (P-2447): the side keeps its direction, and the sides next to
 * it follow in their own lines, longer or shorter. Corners on a straight line belong to one side. Nothing is made of a move after which
 * the outline would cross itself, or a side would vanish or turn round. Pure: points [x, y] in the outline's own plane, in metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/shape-sides', [], () => {
    /** The most corners of an outline whose sides get handles. */ const MOST = 40;
    /** The shortest side a move leaves, as the core has it, and the sine under which two sides run on in one line. */ const SHORTEST = 0.01; const STRAIGHT = 0.004;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 || 0;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
    const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const area = (r) => r.reduce((s, p, i) => s + cross(p, r[(i + 1) % r.length]), 0) / 2;

    /**
     * The sides of an outline: `i` the corner each starts at, `n` how many edges it has, `u` its direction, `out` the way out of the
     * shape, `mid` its middle and `across` how far it is to the side opposite that runs the other way (null when there is none).
     * @param {number[][]} ring @returns {Array<{i: number, n: number, u: number[], out: number[], mid: number[], length: number, across: number|null}>}
     */
    function sidesOf(ring) {
      const m = ring.length; if (m < 3 || m > MOST) return [];
      const edge = ring.map((p, i) => { const d = sub(ring[(i + 1) % m], p); const l = Math.hypot(d[0], d[1]); return { u: l ? [d[0] / l, d[1] / l] : [0, 0], l }; });
      if (edge.some((e) => e.l < 1e-6)) return [];
      const on = (i) => { const a = edge[(i + m - 1) % m].u; const b = edge[i % m].u; return Math.abs(cross(a, b)) < STRAIGHT && dot(a, b) > 0; };
      const first = ring.findIndex((_p, i) => !on(i)); if (first < 0) return [];
      const turn = area(ring) < 0 ? -1 : 1; /** @type {any[]} */ const list = [];
      for (let k = 0; k < m;) {
        const i = (first + k) % m; let n = 1; while (k + n < m && on(i + n)) n++;
        const a = ring[i]; const d = sub(ring[(i + n) % m], a); const length = Math.hypot(d[0], d[1]); const u = [d[0] / length, d[1] / length];
        list.push({ i, n, u, out: [u[1] * turn || 0, -u[0] * turn || 0], mid: [a[0] + d[0] / 2, a[1] + d[1] / 2], length, across: null });
        k += n;
      }
      for (const s of list) {
        const at = (p) => dot(sub(p, ring[s.i]), s.u);
        for (const o of list) {
          if (o === s || dot(o.u, s.u) > -1 + 1e-6) continue;
          const [hi, lo] = [at(ring[o.i]), at(ring[(o.i + o.n) % m])]; const far = -dot(sub(o.mid, s.mid), s.out);
          if (far > 1e-6 && Math.min(hi, s.length) - Math.max(lo, 0) > 1e-6 && (s.across === null || far < s.across)) s.across = far;
        }
      }
      return list;
    }

    /** Whether two lines between corners meet or touch. */
    function meet(a, b, c, d) {
      const side = (p, q, r) => { const v = cross(sub(q, p), sub(r, p)); return Math.abs(v) < 1e-9 ? 0 : Math.sign(v); };
      const within = (p, q, r) => Math.min(p[0], q[0]) - 1e-9 <= r[0] && r[0] <= Math.max(p[0], q[0]) + 1e-9 && Math.min(p[1], q[1]) - 1e-9 <= r[1] && r[1] <= Math.max(p[1], q[1]) + 1e-9;
      const [x, y, z, w] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)];
      return (x !== y && z !== w) || (!x && within(a, b, c)) || (!y && within(a, b, d)) || (!z && within(c, d, a)) || (!w && within(c, d, b));
    }
    /** Whether an outline crosses or touches itself. @param {number[][]} r */
    function crosses(r) {
      const m = r.length;
      for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) if (!(i === 0 && j === m - 1) && meet(r[i], r[i + 1], r[j], r[(j + 1) % m])) return true;
      return false;
    }

    /**
     * The outline with one of its sides moved `d` metres out of the shape (in, when negative), with as many corners as before and in the same
     * order; `ok` false when the shape would cross itself or a side vanish or turn round.
     * @param {number[][]} ring @param {number} i the corner the side starts at (sidesOf) @param {number} d @returns {{ring: number[][], ok: boolean}}
     */
    function moveSide(ring, i, d) {
      const m = ring.length; const s = sidesOf(ring).find((x) => x.i === i);
      if (!s || !Number.isFinite(d)) return { ring, ok: false };
      const next = ring.map((p) => p.slice(0, 2)); const by = [s.out[0] * d, s.out[1] * d]; const p0 = [ring[i][0] + by[0], ring[i][1] + by[1]];
      for (let k = 1; k < s.n; k++) { const j = (i + k) % m; next[j] = [tidy(ring[j][0] + by[0]), tidy(ring[j][1] + by[1])]; }
      const end = (i + s.n) % m;
      for (const [at, other] of [[i, (i + m - 1) % m], [end, (end + 1) % m]]) {
        const v = sub(ring[other], ring[at]); const c = cross(s.u, v);
        if (Math.abs(c) < 1e-9 * Math.hypot(v[0], v[1])) return { ring, ok: false };
        const k = cross(s.u, sub(p0, ring[at])) / c;
        next[at] = [tidy(ring[at][0] + v[0] * k), tidy(ring[at][1] + v[1] * k)];
      }
      const kept = next.every((p, j) => { const was = sub(ring[(j + 1) % m], ring[j]); const now = sub(next[(j + 1) % m], p); return dot(was, now) > 0 && Math.hypot(now[0], now[1]) >= Math.min(SHORTEST, Math.hypot(was[0], was[1])) - 1e-9; });
      return { ring: next, ok: kept && !crosses(next) };
    }
    /** How near a hole's edge an outline may come, as the core has it. */ const APART = 1e-4;
    const off = (p, a, b) => { const d = sub(b, a); const l = dot(d, d); const t = l ? Math.max(0, Math.min(1, dot(sub(p, a), d) / l)) : 0; return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
    const within = (r, p) => r.reduce((inside, a, i) => { const b = r[(i + r.length - 1) % r.length]; return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] ? !inside : inside; }, false);
    /** Whether an outline goes round every hole without touching any (P-2469). @param {number[][]} ring @param {number[][][]|null|undefined} holes */
    function holds(ring, holes) {
      const edges = (r) => r.map((p, i) => [p, r[(i + 1) % r.length]]); const own = edges(ring);
      return (holes || []).every((hole) => hole.every((p) => within(ring, p) && own.every(([a, b]) => off(p, a, b) > APART))
        && ring.every((p) => edges(hole).every(([a, b]) => off(p, a, b) > APART)) && edges(hole).every(([a, b]) => own.every(([c, d]) => !meet(a, b, c, d))));
    }
    return { sidesOf, moveSide, crosses, holds, MOST };
  });
})();
