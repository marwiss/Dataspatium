// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The middle lines of bends, tees and other fittings of pipes and cables in the ground (P-2139, analysis/buried-pipes), out of what meets
 * them: a bend is the arc that goes on from the one pipe into the other, a tee the straight way through and its branches in to it. The
 * size is that of what meets it. Pure; metres in the model's coordinates.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/buried-fittings', [], () => {
    const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; const len = (v) => Math.hypot(v[0], v[1], v[2]);
    const on = (a, u, s) => [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s]; const unit = (v) => { const l = len(v); return l > 1e-9 ? v.map((x) => x / l) : null; };
    /** The degrees between the corners an arc is drawn with. */ const STEP = 5;

    /**
     * From one end of a fitting to the other. @param {number[]} a @param {number[]|null} ua the way out of the fitting there, null when it is not known @param {number[]} b @param {number[]|null} ub
     * @returns {{line: number[][], ub: number[]|null}|null} ub: the way out at b; null when neither way is known, or they lead nowhere together
     */
    function bend(a, ua, b, ub) {
      if (!ua && !ub) return null;
      if (!ua) { const got = bend(b, ub, a, null); return got && { line: got.line.slice().reverse(), ub }; }
      const c = minus(b, a); const l = len(c); if (l < 1e-6) return { line: [a, b], ub: ub || ua.map((v) => -v) };
      const da = ua.map((v) => -v); const cos = dot(da, c) / l;
      // The way on is the chord's: straight through.
      if (cos > 0.9999 && (!ub || dot(da, ub) > 0.999)) return { line: [a, b], ub: ub || da };
      let corner;
      if (ub) {
        // Where the two ways meet, or lie nearest each other.
        const e = dot(da, ub); const den = 1 - e * e; if (den < 1e-4) return e > 0 && cos > 0.5 ? { line: [a, b], ub } : null;
        const s = (dot(da, c) - e * dot(ub, c)) / den; const r = (e * dot(da, c) - dot(ub, c)) / den; const p = on(a, da, s); const q = on(b, ub, r);
        if (s <= 0 || r >= 0 || len(minus(p, q)) > 0.05 * l + 0.01) return null;
        corner = p.map((v, k) => (v + q[k]) / 2);
      } else { if (cos < 0.05) return null; corner = on(a, da, l / 2 / cos); }
      const u = minus(a, corner); const v = minus(b, corner); const lu = len(u); const lv = len(v); const m = Math.min(lu, lv); if (m < 1e-6) return { line: [a, b], ub };
      const x = u.map((k) => k / lu); const y = v.map((k) => k / lv); const turn = 1 + dot(x, y); if (turn < 1e-6) return { line: [a, b], ub: ub || y };
      const mid = corner.map((k, i) => k + (x[i] + y[i]) * m / turn); const p = minus(on(corner, x, m), mid); const q = minus(on(corner, y, m), mid); const R = len(p);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot(p, q) / (R * R)))); const n = Math.max(1, Math.ceil(angle * 180 / Math.PI / STEP)); const line = lu > m + 1e-6 ? [a] : [];
      for (let i = 0; i <= n; i++) { const s = Math.sin(angle * (1 - i / n)) / Math.sin(angle); const t = Math.sin(angle * i / n) / Math.sin(angle); line.push(mid.map((k, j) => k + p[j] * s + q[j] * t)); }
      if (lv > m + 1e-6) line.push(b);
      return { line, ub: ub || y };
    }
    /** The place on a line nearest a point, and how far away. @param {number[][]} line @param {number[]} p */
    function foot(line, p) {
      let best = { at: line[0], d: Infinity };
      for (let i = 1; i < line.length; i++) { const v = minus(line[i], line[i - 1]); const ll = dot(v, v); const t = ll > 1e-12 ? Math.max(0, Math.min(1, dot(minus(p, line[i - 1]), v) / ll)) : 0; const at = on(line[i - 1], v, t); const d = len(minus(p, at)); if (d < best.d) best = { at, d }; }
      return best;
    }
    /**
     * The lines through a fitting. @param {Array<{at: number[], way: number[]|null}>} meets where something meets it, and the way out of it there
     * @returns {{lines: number[][][], ways: Array<number[]|null>}|null} the ways as far as they are known now; null when the fitting's way cannot be told
     */
    function through(meets) {
      if (meets.length < 2) return null; let far = -1; let pair = [0, 1];
      for (let i = 0; i < meets.length; i++) for (let k = i + 1; k < meets.length; k++) { const d = len(minus(meets[i].at, meets[k].at)); if (d > far) { far = d; pair = [i, k]; } }
      const [a, b] = pair.map((i) => meets[i]); const ways = meets.map((x) => x.way); const got = bend(a.at, a.way, b.at, b.way); let main = got && got.line;
      if (got) { if (!a.way) ways[pair[0]] = unit(minus(main[0], main[1])); if (!b.way) ways[pair[1]] = got.ub; }
      if (!main) {
        // A tee's two farthest ends are the way through, whatever is known of them.
        if (meets.length < 3 || far < 1e-6) return null;
        main = [a.at, b.at];
      }
      const lines = [main];
      meets.forEach((x, i) => {
        if (pair.includes(i)) return; let to = foot(main, x.at);
        // A slanting branch goes on its own way until it meets the way through.
        if (x.way) { const ends = foot(main, x.at).d; let near = to.d * 0.25; for (let s = 0.1; s <= 3; s += 0.05) { const f = foot(main, on(x.at, x.way, -s * ends)); if (f.d < near - 1e-9) { near = f.d; to = { at: f.at, d: ends }; } } }
        else ways[i] = unit(minus(x.at, to.at));
        if (to.d > 1e-6) lines.push([x.at, to.at]);
      });
      return { lines, ways };
    }
    return { bend, through };
  });
})();
