// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where walls end that meet, as the core joins them when the change set is applied (P-2193), for the sketch before that: in the plan, in 3D and by its edges. Pure.
 *
 *   endsOf(walls)       how far along its line each face of each wall reaches at both ends
 *   clipped(ring, cut)  a ring without a sharp corner's point
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/wall-ends', [], () => {
    /** Where two lines or circles meet, the point nearest to `near`; null when they do not. A line has a point and a direction, a circle a centre and a radius. */
    function crossing(f, g, near) {
      if (f.c && !g.c) return crossing(g, f, near);
      let foot; let along; let c; let r;
      if (!f.c && !g.c) {
        const den = f.d[0] * g.d[1] - f.d[1] * g.d[0]; if (Math.abs(den) < 1e-9) return null;
        const k = ((g.at[0] - f.at[0]) * g.d[1] - (g.at[1] - f.at[1]) * g.d[0]) / den; return [f.at[0] + k * f.d[0], f.at[1] + k * f.d[1]];
      }
      if (!f.c) { c = g.c; r = g.r; along = f.d; const k = (c[0] - f.at[0]) * along[0] + (c[1] - f.at[1]) * along[1]; foot = [f.at[0] + k * along[0], f.at[1] + k * along[1]]; } else {
        const d = Math.hypot(g.c[0] - f.c[0], g.c[1] - f.c[1]); if (d < 1e-9) return null;
        const u = [(g.c[0] - f.c[0]) / d, (g.c[1] - f.c[1]) / d]; const k = (d * d + f.r * f.r - g.r * g.r) / (2 * d); c = f.c; r = f.r; foot = [c[0] + u[0] * k, c[1] + u[1] * k]; along = [-u[1], u[0]];
      }
      const h2 = r * r - (foot[0] - c[0]) ** 2 - (foot[1] - c[1]) ** 2; if (h2 < 0) return null;
      const [p, q] = [1, -1].map((k) => [foot[0] + k * Math.sqrt(h2) * along[0], foot[1] + k * Math.sqrt(h2) * along[1]]);
      return Math.hypot(p[0] - near[0], p[1] - near[1]) <= Math.hypot(q[0] - near[0], q[1] - near[1]) ? p : q;
    }
    /**
     * Where the faces of walls end that meet when one of them is curved, as the core joins them (P-2193): two ends at one point run to where their faces cross, and an
     * end on another wall's line to the face it comes to. As drawn where the faces do not cross, a wall would be left shorter than a centimetre, one goes
     * on in the other's line, or three meet. Straight walls that meet are viz/plan-snap `bands`' own, but for one that meets a `still` wall: a wall that
     * is drawn as it stands, against which the other runs on to its far face, so that the two fill the corner as the core's do, at any angle (P-2338) and with
     * the point of a sharp corner cut off. Two straight ones that are both `mitre` are cut here too, each at its own end.
     * @param {Array<{pts: number[][], width: number, bow?: {center: number[], radius: number, from: number, turn: number}|null, low?: number, high?: number, still?: boolean, mitre?: boolean}>} walls low and high: its faces to the right
     *   and to the left of its line, when that is not in the middle
     * @returns {any[]} per wall its start and its end as [left, right] seen along it: how far along its line each face reaches, in metres, in radians for a
     *   curved one; null for a straight wall's end that is not cut here; `tip` on an end: the point between its two corners, where the corner's point is cut off;
     *   `cut` on an end: the line that takes the point off a sharp corner, for `clipped`, and `short` how far the faces reach before it, where one of the two is curved or both are `mitre` (P-2506)
     */
    function endsOf(walls) {
      const len = (w) => (w.bow ? Math.abs(w.bow.turn) : Math.hypot(w.pts[1][0] - w.pts[0][0], w.pts[1][1] - w.pts[0][1]));
      const out = walls.map((w) => (w && w.bow ? [[0, 0], [len(w), len(w)]] : [null, null])); if (!walls.some((w) => w && (w.bow || w.still || w.mitre))) return out;
      const LINE = 0.98; const NEAR = 2e-3; const eq = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < NEAR; const whole = walls.map((w) => !!w && Array.isArray(w.pts) && w.pts.length >= 2 && Number(w.width) > 0 && len(w) > 0); const reach = (w, side) => (w.low === undefined ? side * Number(w.width) / 2 : side > 0 ? w.high : w.low);
      const sign = (w) => (w.bow.turn < 0 ? -1 : 1);
      /** The direction of a wall's line at a point of it. */
      const along = (w, p) => { if (!w.bow) { const l = len(w); return [(w.pts[1][0] - w.pts[0][0]) / l, (w.pts[1][1] - w.pts[0][1]) / l]; } const d = [p[0] - w.bow.center[0], p[1] - w.bow.center[1]]; const l = Math.hypot(d[0], d[1]) || 1; return [-d[1] / l * sign(w), d[0] / l * sign(w)]; };
      const into = (w, k) => along(w, w.pts[k]).map((v) => (k ? -v : v));
      const face = (w, side) => { const c = reach(w, side); if (w.bow) return { c: w.bow.center, r: w.bow.radius - sign(w) * c }; const d = along(w, w.pts[0]); return { at: [w.pts[0][0] - d[1] * c, w.pts[0][1] + d[0] * c], d }; };
      const run = (w, k, p) => {
        if (!w.bow) { const d = along(w, p); return (p[0] - w.pts[0][0]) * d[0] + (p[1] - w.pts[0][1]) * d[1]; }
        const was = k ? len(w) : 0; const v = sign(w) * (Math.atan2(p[1] - w.bow.center[1], p[0] - w.bow.center[0]) - w.bow.from) - was; return was + v - 2 * Math.PI * Math.round(v / (2 * Math.PI));
      };
      /** An end's two faces cut at the points where they meet others; null when they do not, or too little is left. */
      const cutAt = (i, k, points) => {
        if (points.some((p) => !p)) return null; const w = walls[i]; const runs = points.map((p) => run(w, k, p)); const other = out[i][1 - k] || [k ? 0 : len(w), k ? 0 : len(w)];
        return runs.every((v, s) => (k ? v - other[s] : other[s] - v) * (w.bow ? w.bow.radius : 1) >= 0.01) ? runs : null;
      };
      /** A straight wall's end that runs to a still one's far face, without the point of a sharp corner, as the core cuts it (P-1979); null where one of the two would be too short. */
      const pointed = (i, k, x, m, got) => {
        const w = walls[i]; const p = w.pts[k]; const [u, v, d, e] = [into(w, k), into(x, m), along(w, p), along(x, p)]; const near = d[0] * v[1] - d[1] * v[0] > 0 ? 1 : -1; const side = e[0] * u[1] - e[1] * u[0] > 0 ? 1 : -1;
        const a = crossing(face(w, near), face(x, side), p); const b = crossing(face(w, -near), face(x, -side), p); if (!a || !b) return null;
        const back = (q, z, y) => (q[0] - p[0]) * z[0] + (q[1] - p[1]) * z[1] > len(y) - 0.01; if ([a, b].some((q) => back(q, u, w) || back(q, v, x))) return null;
        const far = Math.hypot(b[0] - a[0], b[1] - a[1]); const most = far / 2 + Math.max(Number(w.width), Number(x.width)); if (u[0] * v[0] + u[1] * v[1] <= 0 || far <= most * (1 + 1e-6)) return got;
        const z = [(b[0] - a[0]) / far, (b[1] - a[1]) / far]; const cut = { at: [a[0] + z[0] * most, a[1] + z[1] * most], d: [-z[1], z[0]] }; const past = (q) => (q[0] - a[0]) * z[0] + (q[1] - a[1]) * z[1] > most;
        const n = near > 0 ? 0 : 1; const next = got.slice(); next[1 - n] = run(w, k, crossing(face(w, -near), cut, b)); const q = crossing(face(w, near), face(x, -side), p);
        if (past(q)) next[n] = run(w, k, crossing(face(w, near), cut, b)); else next.tip = crossing(face(x, -side), cut, b); return next;
      };
      /** The ends that meet at a corner under 60 degrees with the line that takes its point off as the core cuts it (its cut_tips): across the line between the crossings of the inner and of the outer faces. */
      const sharp = (i, k, j, m, runs, theirs) => {
        const [w, x] = [walls[i], walls[j]]; const p = w.pts[k]; const [u, v, d, e] = [into(w, k), into(x, m), along(w, p), along(x, p)]; if (u[0] * v[0] + u[1] * v[1] <= 0) return;
        const near = d[0] * v[1] - d[1] * v[0] > 0 ? 1 : -1; const side = e[0] * u[1] - e[1] * u[0] > 0 ? 1 : -1; const [a, b] = [1, -1].map((s) => crossing(face(w, near * s), face(x, side * s), p)); if (!a || !b) return;
        const far = Math.hypot(b[0] - a[0], b[1] - a[1]); const most = far / 2 + Math.max(Number(w.width), Number(x.width)); if (far <= most * (1 + 1e-6)) return;
        const out_ = [(b[0] - a[0]) / far, (b[1] - a[1]) / far]; const cut = { at: [a[0] + out_[0] * most, a[1] + out_[1] * most], out: out_ }; const flat = { at: cut.at, d: [-out_[1], out_[0]] };
        const past = (q) => (q[0] - cut.at[0]) * out_[0] + (q[1] - cut.at[1]) * out_[1] > 0;
        for (const [ends, y, q, l, o] of [[runs, w, k, face(x, -side), face(x, side)], ...(theirs ? [[theirs, x, m, face(w, -near), face(w, near)]] : [])]) {
          ends.cut = cut; ends.short = ends.map((s, n) => { const own = face(y, n ? -1 : 1); const to = (theirs ? [l, o] : [l]).map((f) => crossing(own, f, p)).find((c) => c && Math.abs(run(y, q, c) - s) < 1e-6); const at = to && past(to) ? crossing(own, flat, cut.at) : null; return at ? run(y, q, at) : s; });
        }
      };
      const inside = (w, p) => { const s = run(w, 0, p); const v = w.bow && s < 0 ? s + 2 * Math.PI : s; const off = w.bow ? Math.abs(Math.hypot(p[0] - w.bow.center[0], p[1] - w.bow.center[1]) - w.bow.radius) : Math.abs((p[0] - w.pts[0][0]) * along(w, p)[1] - (p[1] - w.pts[0][1]) * along(w, p)[0]); return off < NEAR && v > NEAR && v < len(w) - NEAR; };
      walls.forEach((w, i) => {
        if (!whole[i] || w.still) return;
        for (const k of [0, 1]) {
          const p = w.pts[k]; const u = into(w, k); const passed = walls.find((x, j) => j !== i && whole[j] && !eq(x.pts[0], p) && !eq(x.pts[1], p) && inside(x, p));
          /** Whether the core cuts the two there: at any angle when one is curved. */ const cuts = (x, v) => { const cos = Math.abs(u[0] * v[0] + u[1] * v[1]); return w.bow || x.bow || (w.mitre && x.mitre) ? cos < LINE : !!x.still && cos <= LINE; };
          if (passed) {
            const v = along(passed, p); if (!cuts(passed, v)) continue;
            const f = face(passed, v[0] * u[1] - v[1] * u[0] > 0 ? 1 : -1); const got = cutAt(i, k, [1, -1].map((s) => crossing(face(w, s), f, p))); if (got) out[i][k] = got; continue;
          }
          const met = walls.flatMap((x, j) => (j === i || !whole[j] ? [] : [0, 1].filter((m) => eq(x.pts[m], p)).map((m) => [j, m]))); if (met.length !== 1 || (met[0][0] < i && !walls[met[0][0]].still)) continue;
          const [j, m] = met[0]; const x = walls[j]; const v = into(x, m); if (!cuts(x, v)) continue;
          if (x.still) { const d = along(x, p); const far = face(x, d[0] * u[1] - d[1] * u[0] > 0 ? -1 : 1); const got = cutAt(i, k, [1, -1].map((s) => crossing(face(w, s), far, p))); if (got) { out[i][k] = w.bow || x.bow ? got : pointed(i, k, x, m, got); if (w.bow || x.bow) sharp(i, k, j, m, got, null); } continue; }
          // Seen from the corner, the left of the one meets the right of the other.
          const mine = [1, -1]; const theirs = mine.map((s) => (k === m ? -s : s)); const points = mine.map((s, n) => crossing(face(w, s), face(x, theirs[n]), p));
          const a = cutAt(i, k, points); const b = cutAt(j, m, [1, -1].map((s) => points[theirs.indexOf(s)])); if (a && b) { sharp(i, k, j, m, a, b); out[i][k] = a; out[j][m] = b; }
        }
      });
      return out;
    }
    /**
     * A ring without what lies past a corner's cut; the ring itself where the line would cut it elsewhere too, as the core then leaves the corner its point.
     * @param {number[][]} ring @param {{at: number[], out: number[]}|undefined} cut @returns {number[][]}
     */
    function clipped(ring, cut) {
      if (!cut) return ring; const n = ring.length; const shut = n > 3 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]; const pts = shut ? ring.slice(0, -1) : ring;
      const off = pts.map((p) => (p[0] - cut.at[0]) * cut.out[0] + (p[1] - cut.at[1]) * cut.out[1]); let crossed = 0; const next = [];
      pts.forEach((p, i) => { const j = (i + 1) % pts.length; if (off[i] <= 1e-9) next.push(p); if ((off[i] <= 1e-9) === (off[j] <= 1e-9)) return; crossed += 1; const t = off[i] / (off[i] - off[j]); const q = [p[0] + (pts[j][0] - p[0]) * t, p[1] + (pts[j][1] - p[1]) * t]; if (off[i] < -1e-9 || off[j] < -1e-9) next.push(q); });
      return crossed !== 2 || next.length < 3 ? ring : shut ? next.concat([next[0]]) : next;
    }
    return { endsOf, clipped };
  });
})();
