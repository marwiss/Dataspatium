// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Stairs out of a plan's lines (P-2869): lines across a stair at one distance from each other are its risers, a flight; flights that
 * a landing or a turn of winding steps joins are one stair; the walking line's arrow, the numbers on the steps or the words up and
 * down say which way it rises, and a text such as "16 st" how many steps it has. A plan cuts a stair, so all its steps need not be
 * drawn: what the lines give is told, and what they do not say is a reason to look, never supposed.
 *
 * Lines round one centre at one angle from each other are a spiral's risers (P-2903), and lines that fan out from a corner at the end of a
 * flight are winding steps, also where the stair begins or ends with them.
 *
 * The kernel is a part of data/drawing-parts' recognition, in its worker. `chosen` changes a find as a person says, and
 * `steps` gives it in the core's operations: one stair where the core has its form, else an IfcStair with its flights and landings as drawn.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** A standalone function without outer references. @param {any} [kit] data/drawing-parts' `runsOf`; needed by `find` alone */
  function dataspatiumStairs(kit) {
    /** A tread's going, a flight's width, the fewest lines of a flight, a landing's length, and the lines looked at at most (m). */
    const GOING = [0.15, 0.45]; const WIDTH = [0.5, 5]; const LEAST = 3; const LANDING = [0.5, 3]; const MOST = 6000;
    /** The risers' height that needs no question (m). */
    const RISER = [0.12, 0.21];
    /** A spiral: the fewest risers, the angle between two (radians), and the lines looked at at most. */
    const SPIRAL = { least: 6, step: [0.1, 1.06], most: 1500 };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
    const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    const add = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const back = (u) => [-u[0], -u[1]];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const mm = (v) => Math.round(v * 1000) / 1000;
    const round = (p) => [mm(p[0]), mm(p[1])];
    const angle = (u) => Math.atan2(u[1], u[0]);
    const inside = (r, p) => { let is = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) is = !is; return is; };

    // ---- flights
    /** The lines that may be risers, by direction: each its place along the flight (`s`) and what it covers across it (`c`). */
    function families(segs, o) {
      const runs = kit.runsOf(segs, { off: Math.max(0.004, o.grain || 0) }, 0.05).map((r) => ({ a: r.a, b: r.b, l: r.l, run: true }));
      const raw = segs.map((s) => ({ a: s[0], b: s[1], l: dist(s[0], s[1]), run: false }));
      const out = [];
      for (const x of runs.concat(raw).filter((y) => y.l >= WIDTH[0] * 0.3 && y.l <= 2 * WIDTH[1]).sort((p, q) => q.l - p.l)) {
        const v = [(x.b[0] - x.a[0]) / x.l, (x.b[1] - x.a[1]) / x.l];
        let f = out.find((y) => Math.abs(cross(y.v, v)) < 0.012);
        if (!f) { f = { v, u: [v[1], -v[0]], o: x.a, lines: [], seeds: [] }; out.push(f); }
        const c = [dot(sub(x.a, f.o), f.v), dot(sub(x.b, f.o), f.v)].sort((p, q) => p - q); const line = { s: dot(sub(mid(x.a, x.b), f.o), f.u), c, used: [] };
        if (x.run) f.lines.push(line); else f.raw = (f.raw || []).concat(line);
        if (x.l >= WIDTH[0] && x.l <= WIDTH[1]) f.seeds.push(c);
      }
      return out.filter((f) => f.lines.length >= LEAST);
    }
    /** The longest row of lines at one distance from each other that cover a range across. */
    function row(f, [a, b], o) {
      const wide = b - a; const slack = 0.03 + (o.grain || 0); const list = [];
      for (const l of f.lines) {
        if (l.used.some((r) => Math.min(r[1], b) - Math.max(r[0], a) > 0.1 * wide)) continue;
        const full = l.c[0] <= a + slack && l.c[1] >= b - slack;
        // A stair is cut by a slanted line, which leaves only one end of the steps it crosses.
        if (!full && !(l.c[0] >= a - slack && l.c[1] <= b + slack && (l.c[0] <= a + slack || l.c[1] >= b - slack) && l.c[1] - l.c[0] >= 0.25 * wide)) continue;
        list.push({ s: l.s, full, l });
      }
      list.sort((x, y) => x.s - y.s || Number(y.full) - Number(x.full));
      const at = []; for (const x of list) { const last = at[at.length - 1]; if (last && x.s - last.s < 0.01) { if (x.full && !last.full) at[at.length - 1] = x; } else at.push(x); }
      let best = null;
      for (let i = 0; i < at.length; i++) {
        if (!at[i].full) continue;
        for (let j = i + 1; j < at.length && at[j].s - at[i].s <= GOING[1]; j++) {
          if (at[j].s - at[i].s < GOING[0]) continue;
          const steps = [at[i], at[j]]; let g = at[j].s - at[i].s; const tol = Math.max(0.012, 0.04 * g) + 2 * (o.grain || 0);
          const next = (from, way) => { let k = from; let hit = null; for (k += way; k >= 0 && k < at.length; k += way) { const d = Math.abs(at[k].s - at[from].s); if (d > g + tol) break; if (Math.abs(d - g) <= tol && (!hit || Math.abs(d - g) < Math.abs(Math.abs(hit.s - at[from].s) - g))) hit = at[k]; } return hit; };
          for (let k = j; ;) { const n = next(k, 1); if (!n) break; steps.push(n); g = (n.s - at[i].s) / (steps.length - 1); k = at.indexOf(n); }
          for (let k = i; ;) { const n = next(k, -1); if (!n) break; steps.unshift(n); k = at.indexOf(n); }
          const whole = steps.filter((x) => x.full).length;
          if (whole >= LEAST && (!best || steps.length > best.steps.length)) best = { steps, whole };
        }
        if (best && best.steps.length >= at.length - i) break;
      }
      return best;
    }
    /** Where two flights lie side by side with their risers in one: what divides them, or null. */
    function divide(f, c, steps, along) {
      const wide = c[1] - c[0]; if (wide < 1.2) return null;
      const lengthwise = along.filter((x) => x.c > c[0] + 0.05 * wide && x.c < c[1] - 0.05 * wide && Math.min(x.s[1], steps[steps.length - 1].s) - Math.max(x.s[0], steps[0].s) >= 0.4 * (steps[steps.length - 1].s - steps[0].s));
      const in3 = (lo, hi) => lengthwise.filter((x) => x.c > c[0] + lo * wide && x.c < c[0] + hi * wide);
      const quarters = in3(0.15, 0.38).length && in3(0.62, 0.85).length; const middle = in3(0.42, 0.58);
      // The risers drawn in two pieces that meet at one place.
      const ends = []; for (const x of f.raw || []) if (steps.some((s) => Math.abs(s.s - x.s) < 0.01)) for (const e of x.c) if (e > c[0] + 0.4 * wide && e < c[0] + 0.6 * wide) ends.push(e);
      const broken = ends.length >= 1.4 * (steps.length - 1);
      if (!(quarters && (middle.length || broken)) && !(broken && !middle.length && wide / 2 >= 0.7)) return null;
      const at = broken ? ends.sort((x, y) => x - y) : middle.map((x) => x.c).sort((x, y) => x - y);
      return [[c[0], at[0]], [at[at.length - 1], c[1]]];
    }
    /** The flights: risers at one distance, the most first. */
    function flightsOf(segs, o) {
      const out = [];
      for (const f of families(segs, o)) {
        const along = segs.filter((s) => dist(s[0], s[1]) > 0.3 && Math.abs(dot(sub(s[1], s[0]), f.v)) < 0.02 * dist(s[0], s[1])).map((s) => { const q = s.map((p) => sub(p, f.o)); const e = q.map((p) => dot(p, f.u)).sort((x, y) => x - y); return { s: e, c: dot(mid(q[0], q[1]), f.v) }; });
        const seen = new Set(); const seeds = f.seeds.filter((c) => { const key = Math.round(c[0] * 25) + '|' + Math.round(c[1] * 25); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 200);
        for (let guard = 0; guard < 40; guard++) {
          let best = null;
          for (const c of seeds) { const got = row(f, c, o); if (got && (!best || got.steps.length * (c[1] - c[0]) > best.score * 1.001)) best = Object.assign(got, { c, score: got.steps.length * (c[1] - c[0]) }); }
          if (!best) break;
          const parts = divide(f, best.c, best.steps, along) || [best.c];
          for (const x of best.steps) x.l.used.push(best.c);
          const s = best.steps.map((x) => x.s);
          for (const c of parts) {
            const at = (k, w) => add(add(f.o, f.u, k), f.v, w); const first = s[0]; const last = s[s.length - 1];
            const x = { u: f.u, v: f.v, o: f.o, s, c, width: c[1] - c[0], g: (last - first) / (s.length - 1), cut: best.whole < best.steps.length,
              ends: [at(first, (c[0] + c[1]) / 2), at(last, (c[0] + c[1]) / 2)], ring: [at(first, c[0]), at(last, c[0]), at(last, c[1]), at(first, c[1])] };
            // Lines beside the risers (a nosing's) are no other flight in the same place.
            if (!out.some((y) => inside(y.ring, mid(x.ends[0], x.ends[1])) || inside(x.ring, mid(y.ends[0], y.ends[1])))) out.push(x);
          }
        }
      }
      return out;
    }

    // ---- the walking line
    /** What marks the end `p` of a line that comes from `before`: an arrow's tip or a ring. */
    function markAt(p, before, segs, marks, seen) {
      const l = dist(before, p) || 1; const inward = [(before[0] - p[0]) / l, (before[1] - p[1]) / l]; let barbs = 0;
      for (const s of segs) {
        const n = dist(s[0], s[1]); if (seen.has(s) || n < 0.02 || n > 0.5) continue;
        const k = dist(s[0], p) < 0.04 ? 0 : dist(s[1], p) < 0.04 ? 1 : -1; if (k < 0) continue;
        const w = sub(s[1 - k], s[k]); const cos = dot(w, inward) / n; if (cos > 0.45 && cos < 0.995) barbs++;
      }
      let ring = false; let tip = barbs >= 1;
      for (const m of marks) if (m.c && m.r) { if (m.r <= 0.2 && dist(m.c, p) <= m.r + 0.04) ring = true; } else if (m.pts.some((q) => dist(q, p) < 0.06) && m.pts.every((q) => dist(q, p) < 0.6)) tip = true;
      return { tip: tip && !ring, ring };
    }
    const wayBy = (foot, top) => (top.tip && !foot.tip ? 1 : foot.tip && !top.tip ? -1 : foot.ring && !top.ring ? 1 : top.ring && !foot.ring ? -1 : 0);
    /** What the line along a flight's middle says: the lines it goes on in, and what marks its two ends. */
    function walkOf(x, segs, marks) {
      const [lo, hi] = [x.s[0], x.s[x.s.length - 1]]; let best = null;
      const place = (p) => { const q = sub(p, x.o); return [dot(q, x.u), dot(q, x.v)]; };
      for (const s of segs) {
        const [p, q] = s.map(place); if (Math.abs(p[1] - q[1]) > 0.05 || Math.abs((p[1] + q[1]) / 2 - (x.c[0] + x.c[1]) / 2) > 0.27 * x.width) continue;
        const got = Math.min(Math.max(p[0], q[0]), hi) - Math.max(Math.min(p[0], q[0]), lo);
        if (got >= 0.35 * (hi - lo) && (!best || got > best.got)) best = { got, seg: p[0] <= q[0] ? s : [s[1], s[0]], raw: s };
      }
      if (!best) return null;
      const seen = new Set([best.raw]);
      const trace = (from) => {
        const list = []; let p = from;
        for (let i = 0; i < 20; i++) {
          const next = segs.find((s) => !seen.has(s) && dist(s[0], s[1]) > 0.3 && (dist(s[0], p) < 0.02 || dist(s[1], p) < 0.02)); if (!next) break;
          seen.add(next); p = dist(next[0], p) < 0.02 ? next[1] : next[0]; list.push(next);
        }
        return { end: p, list, before: list.length ? (list[list.length - 1][0] === p ? list[list.length - 1][1] : list[list.length - 1][0]) : from === best.seg[0] ? best.seg[1] : best.seg[0] };
      };
      const ends = [trace(best.seg[0]), trace(best.seg[1])].map((e) => {
        return Object.assign(e, markAt(e.end, e.before, segs, marks, seen));
      });
      return { ends, way: wayBy(ends[0], ends[1]), lines: [best.raw].concat(ends[0].list, ends[1].list) };
    }

    // ---- what joins the flights
    /** The joints two flights can have, each with how far off it is; an end is 0 or 1 (at the last riser). */
    function jointsOf(flights, runs) {
      const out = [];
      const outward = (x, e) => (e ? x.u : back(x.u));
      const goes = (x, e, y) => !!x.walk && x.walk.ends[e].list.some((s) => inside(y.ring, mid(s[0], s[1])) || inside(y.ring, s[0]) || inside(y.ring, s[1]));
      flights.forEach((x, i) => flights.forEach((y, j) => {
        if (j <= i) return;
        for (const e of [0, 1]) for (const k of [0, 1]) {
          const a = x.ends[e]; const b = y.ends[k]; const ua = outward(x, e); const ub = outward(y, k); const d = sub(b, a); const on = dot(d, ua); const across = cross(ua, d); const facing = dot(ua, ub);
          const linked = goes(x, e, y) || goes(y, k, x); const joint = { a: i, ea: e, b: j, eb: k, linked };
          if (facing < -0.99) {
            if (Math.abs(across) <= 0.1 && Math.abs(x.width - y.width) <= 0.15 && on >= Math.max(LANDING[0], 1.5 * x.g) && on <= LANDING[1]) out.push(Object.assign(joint, { type: 'straight', off: Math.abs(across), length: on }));
          } else if (facing > 0.99) {
            const wide = (x.width + y.width) / 2; const gap = Math.abs(across) - wide;
            if (Math.abs(on) > 0.35 || gap < -0.05 || gap > 0.6) continue;
            // The landing's far edge: a line along the risers past both flights' ends, over both.
            const edge = runs.map((r) => { const p = sub(r.a, a); const q = sub(r.b, a); const s = [dot(p, ua), dot(q, ua)]; const c = [cross(ua, p), cross(ua, q)].sort((m, n) => m - n); const need = [Math.min(0, across), Math.max(0, across)]; return Math.abs(s[0] - s[1]) < 0.03 && c[0] <= need[0] + 0.1 && c[1] >= need[1] - 0.1 ? (s[0] + s[1]) / 2 : 0; }).filter((l) => l >= Math.max(LANDING[0], Math.max(0, on) + 0.3) && l <= LANDING[1]).sort((m, n) => m - n)[0] || 0;
            out.push(Object.assign(joint, { type: 'half', off: Math.abs(on) + Math.max(0, gap), length: edge || wide + Math.max(0, on), edge: !!edge }));
          } else if (Math.abs(facing) < 0.02) {
            const off = Math.abs(on - y.width / 2) + Math.abs(Math.abs(across) - x.width / 2);
            // The second flight leaves the landing: its foot turns its back to the first flight's side.
            if (off <= 0.5 && Math.sign(across) * cross(ua, back(ub)) > 0) out.push(Object.assign(joint, { type: 'quarter', off, length: on + y.width / 2 }));
          }
        }
      }));
      const sure = (j) => (j.linked ? 2 : 0) + (j.edge ? 1 : 0);
      return out.sort((p, q) => sure(q) - sure(p) || p.off - q.off);
    }
    /** Winding steps in the turn between two flights: the lines there that lie along neither. */
    function windersIn(ring, x, y, segs) {
      const seen = [];
      for (const s of segs) {
        const l = dist(s[0], s[1]); if (l < 0.35) continue; const w = [(s[1][0] - s[0][0]) / l, (s[1][1] - s[0][1]) / l];
        if (![x.u, x.v, y.u, y.v].every((u) => Math.abs(cross(u, w)) > 0.06) || !inside(ring, mid(s[0], s[1]))) continue;
        if (!seen.some((q) => Math.abs(cross(q.w, w)) < 0.03 && Math.abs(cross(w, sub(s[0], q.p))) < 0.03)) seen.push({ w, p: s[0] });
      }
      return seen.length;
    }

    /**
     * The winding steps a flight begins or ends with, where no flight goes on: two lines or more in the square past its end that fan out from
     * one of its corners. What follows them is a flight of the risers drawn there, of the last winding step's alone when none are.
     */
    function woundEnd(x, e, segs) {
      const u = e ? x.u : back(x.u); const v = [-u[1], u[0]]; const w = x.width; let best = null;
      for (const side of [1, -1]) {
        const corner = add(x.ends[e], v, side * w / 2); const seen = [];
        for (const s of segs) {
          const l = dist(s[0], s[1]); if (l < 0.35 || l > 1.6 * w) continue; const d = [(s[1][0] - s[0][0]) / l, (s[1][1] - s[0][1]) / l]; const m = sub(mid(s[0], s[1]), x.ends[e]);
          if (Math.abs(cross(u, d)) < 0.1 || Math.abs(dot(u, d)) < 0.1 || dot(m, u) < 0 || dot(m, u) > w || Math.abs(dot(m, v)) > w / 2) continue;
          if (Math.abs(cross(d, sub(corner, s[0]))) > 0.1 || Math.min(dist(s[0], corner), dist(s[1], corner)) > 0.4 * w) continue;
          if (!seen.some((q) => Math.abs(cross(q, d)) < 0.05)) seen.push(d);
        }
        if (seen.length >= 2 && seen.length <= 8 && (!best || seen.length > best.lines)) best = { lines: seen.length, side };
      }
      if (!best) return null;
      const out = [v[0] * best.side, v[1] * best.side]; const at = add(add(x.ends[e], u, w / 2), out, w / 2); let n = 1;
      const riser = (k) => segs.some((s) => { const l = dist(s[0], s[1]); const m = sub(mid(s[0], s[1]), at); return l >= 0.8 * w && l <= 1.3 * w && Math.abs(dot(sub(s[1], s[0]), out)) < 0.02 * l && Math.abs(dot(m, u)) < 0.15 * w && Math.abs(dot(m, out) - k * x.g) < 0.03; });
      while (n < 4 && riser(n)) n++;
      const top = add(at, out, (n - 1) * x.g); const h = w / 2;
      return { u: out, v: u, o: at, s: Array.from({ length: n }, (_v, k) => k * x.g), c: [-h, h], width: w, g: x.g, cut: false, ends: [at, top], ring: [add(at, u, -h), add(top, u, -h), add(top, u, h), add(at, u, h)], walk: null };
    }

    // ---- spirals
    /** Where the lines through two pieces meet, or null. */
    function meeting(a, b) {
      const u = sub(a[1], a[0]); const v = sub(b[1], b[0]); const d = cross(u, v); if (Math.abs(d) < 0.09 * dist(a[0], a[1]) * dist(b[0], b[1])) return null;
      return add(a[0], u, cross(sub(b[0], a[0]), v) / d);
    }
    /** The spirals among the lines: risers that point at one centre, as long and as far from it, at one angle from each other. */
    function spiralsOf(segs, o) {
      const list = []; const known = new Set(); const slack = 0.02 + 2 * (o.grain || 0);
      for (const s of segs) {
        const l = dist(s[0], s[1]); if (l < 0.4 || l > WIDTH[1]) continue;
        const key = s.map((p) => Math.round(p[0] * 50) + ',' + Math.round(p[1] * 50)).sort().join('|'); if (known.has(key)) continue; known.add(key); list.push({ s, l });
      }
      if (list.length < SPIRAL.least || list.length > SPIRAL.most) return [];
      const reach = (x, c) => { const [a, b] = [dist(x.s[0], c), dist(x.s[1], c)]; return a < b ? [a, b, x.s[1]] : [b, a, x.s[0]]; };
      const votes = new Map();
      list.forEach((a, i) => { for (let j = i + 1; j < list.length; j++) {
        const b = list[j]; if (Math.abs(a.l - b.l) > 0.05) continue;
        const c = meeting(a.s, b.s); if (!c) continue; const [p, q] = [reach(a, c), reach(b, c)];
        if (p[0] > 6 || Math.abs(p[0] - q[0]) > 0.05 || p[1] - p[0] < a.l - 0.02) continue;
        const key = Math.round(c[0] * 10) + ',' + Math.round(c[1] * 10); const v = votes.get(key) || { n: 0, c, near: p[0], far: p[1] }; v.n++; votes.set(key, v);
      } });
      const out = []; const used = new Set();
      for (const v of Array.from(votes.values()).filter((x) => x.n >= 4).sort((p, q) => q.n - p.n).slice(0, 60)) {
        let c = v.c; let own = [];
        for (let round = 0; round < 2; round++) {
          own = list.filter((x) => { if (used.has(x)) return false; const [a, b] = reach(x, c); return Math.abs(a - v.near) <= 0.07 && Math.abs(b - v.far) <= 0.07 && b - a >= x.l - 0.02 && Math.abs(cross(sub(x.s[1], x.s[0]), sub(c, x.s[0]))) / x.l <= (round ? slack : 0.1); });
          if (own.length < SPIRAL.least) break;
          // The point nearest all of them.
          let [xx, xy, yy, bx, by] = [0, 0, 0, 0, 0]; for (const x of own) { const n = [-(x.s[1][1] - x.s[0][1]) / x.l, (x.s[1][0] - x.s[0][0]) / x.l]; const k = dot(n, x.s[0]); xx += n[0] * n[0]; xy += n[0] * n[1]; yy += n[1] * n[1]; bx += n[0] * k; by += n[1] * k; }
          const d = xx * yy - xy * xy; if (Math.abs(d) < 1e-9) { own = []; break; } c = [(yy * bx - xy * by) / d, (xx * by - xy * bx) / d];
        }
        if (own.length < SPIRAL.least) continue;
        const at = own.map((x) => { const r = reach(x, c); return { x, a: angle(sub(r[2], c)), near: r[0], far: r[1] }; }).sort((p, q) => p.a - q.a).filter((p, i, all) => !i || p.a - all[i - 1].a > 0.02);
        const gaps = at.map((p, i) => (i + 1 < at.length ? at[i + 1].a - p.a : at[0].a + 2 * Math.PI - p.a)); const step = gaps.slice().sort((p, q) => p - q)[Math.floor((gaps.length - 1) / 2)];
        if (step < SPIRAL.step[0] || step > SPIRAL.step[1]) continue;
        const even = gaps.map((g) => Math.abs(g - step) <= 0.12 * step); let best = { from: 0, n: 0 };
        if (even.every(Boolean)) best = { from: 0, n: at.length };
        else at.forEach((_p, i) => { if (even[(i + at.length - 1) % at.length]) return; let n = 1; while (even[(i + n - 1) % at.length]) n++; if (n > best.n) best = { from: i, n }; });
        if (best.n < SPIRAL.least) continue;
        const run = Array.from({ length: best.n }, (_v, i) => at[(best.from + i) % at.length]); const mean = (f) => run.reduce((n, p) => n + f(p), 0) / run.length;
        const near = mean((p) => p.near); const far = mean((p) => p.far); const round = best.n === at.length && even.every(Boolean);
        const wide = far - near; if (wide < WIDTH[0] * 0.8) continue;
        const sweep = run.slice(1).reduce((n, p, i) => { const d = p.a - run[i].a; return n + (d < 0 ? d + 2 * Math.PI : d); }, 0);
        const going = sweep / (run.length - 1) * (near + far) / 2; if (going < 0.1 || going > 0.6) continue;
        for (const p of run) used.add(p.x);
        out.push({ c, near, far, from: run[0].a, step: sweep / (run.length - 1), n: run.length, round, lines: new Set(own.filter((x) => used.has(x)).map((x) => x.s)) });
      }
      return out;
    }
    /** A spiral as a stair: which way it turns, where its foot is, and what is to be looked at. */
    function spiralOf(g, segs, items, marks, texts, o) {
      const why = /** @type {string[]} */ ([]); const say = (w) => { if (!why.includes(w)) why.push(w); };
      const turnsTo = (p) => { let a = angle(sub(p, g.c)) - g.from; while (a < -g.step / 2) a += 2 * Math.PI; while (a >= 2 * Math.PI - g.step / 2) a -= 2 * Math.PI; return a / g.step; };
      const hub = items.filter((x) => x.kind === 'circle' && x.r && x.r >= 0.02 && x.r <= g.near + 0.03 && dist(x.c, g.c) <= 0.03).sort((p, q) => q.r - p.r)[0];
      const said = saidIn(texts.filter((x) => dist(x.c, g.c) < g.far + 0.35)); let way = 0; let foot = -1; let numbered = 0;
      const steps = said.numbers.filter((x) => dist(x.c, g.c) > g.near && dist(x.c, g.c) < g.far + 0.35).map((x) => ({ n: x.n, k: turnsTo(x.c) })).sort((p, q) => p.n - q.n);
      if (steps.length >= 3) {
        // From one number to the next: as many steps, one way or the other round.
        const fits = (dir) => steps.slice(1).every((x, i) => { const all = 2 * Math.PI / g.step; let d = dir * (x.k - steps[i].k) - (x.n - steps[i].n); d -= Math.round(d / all) * all; return Math.abs(d) < 0.6; });
        way = fits(1) && !fits(-1) ? 1 : fits(-1) && !fits(1) ? -1 : 0;
        if (way) { numbered = steps[steps.length - 1].n; if (g.round) foot = Math.round(steps[0].k - way * (steps[0].n - 0.5)); }
      }
      // The walking line is an arc, or short pieces of one.
      let arc = null;
      for (const x of items) {
        if (!x.pts || x.pts.length < 3 || x.closed || x.kind === 'hatch') continue; const r = x.pts.map((p) => dist(p, g.c)); if (r.some((d) => d < g.near + 0.05 || d > g.far - 0.05 || Math.abs(d - r[0]) > 0.06)) continue;
        let sweep = 0; x.pts.slice(1).forEach((p, i) => { const [a, b] = [sub(x.pts[i], g.c), sub(p, g.c)]; sweep += Math.atan2(cross(a, b), dot(a, b)); });
        if (Math.abs(sweep) > 2 * g.step && (!arc || Math.abs(sweep) > Math.abs(arc.sweep))) arc = { x, sweep };
      }
      if (arc) {
        const pts = arc.x.pts; const none = new Set(); const end = (list) => markAt(list[0], list.find((p) => dist(p, list[0]) > 0.15) || list[list.length - 1], segs, marks, none);
        const by = wayBy(end(pts), end(pts.slice().reverse()));
        if (by && !way) { way = by * Math.sign(arc.sweep); if (g.round) foot = Math.round(turnsTo(by > 0 ? pts[0] : pts[pts.length - 1])); if (said.down && !said.up) { foot = -1; way = -way; say('down'); } }
      }
      if (!way) say('noway');
      const dir = way || 1; const from = g.from + (g.round && foot >= 0 ? foot : dir > 0 ? 0 : g.n - 1) * g.step; if (g.round) say('round');
      const stair = { kind: 'stair', flights: [], turns: [], why, cut: false, off: why.includes('down'), unmade: false, spiral: { c: g.c, inner: Math.max(0.01, g.near), outer: g.far, from, dir, step: g.step, n: g.n, column: hub ? Math.min(hub.r, Math.max(0.01, g.near)) : 0 } };
      return judged(stair, g.n, said.count || numbered, why, o);
    }

    // ---- the texts
    const UP = /^(upp|up|op|opp|auf|ylös)\.?$/i; const DOWN = /^(ned|ner|nedåt|dn|down|ab|alas)\.?$/i;
    /** What the texts in a stair say: how many steps, which way, and the numbers on the steps. */
    function saidIn(texts) {
      const out = { count: 0, up: false, down: false, numbers: /** @type {any[]} */ ([]) };
      for (const x of texts) for (const line of String(x.text).split('\n')) {
        const s = line.trim(); const words = s.split(/[\s,;:]+/);
        if (/^\d{1,2}$/.test(s)) { out.numbers.push({ n: Number(s), c: x.c }); continue; }
        const m = s.match(/(\d{1,2})\s*(?:st\b\.?|stg\b\.?|steg\b|trappsteg|sättsteg|plansteg|r(?:isers?)?\b|treads?\b|steps?\b|stufen|stg|trin\b|trinn\b|[x×]\s*\d{2,3}\b)/i);
        if (m && Number(m[1]) >= 2) out.count = Math.max(out.count, Number(m[1]));
        if (words.some((w) => UP.test(w))) out.up = true; if (words.some((w) => DOWN.test(w))) out.down = true;
      }
      return out;
    }

    /**
     * The stairs. @param {Array<number[][]>} segs the straight pieces of the stairs' lines, in metres @param {any[]} items the figures among
     * them (circles, filled and closed small ones) @param {any[]} texts {text, c} @param {{grain?: number, rise?: number, existing?: number[][][]}} o
     *   rise: what a stair of the storey rises @returns {{stairs: any[], left: number}} left: lines that are winding steps of no flight
     */
    function find(segs, items, texts, o = {}) {
      if (segs.length > MOST * 4) return { stairs: [], left: 0 };
      const marks = items.filter((x) => x.kind === 'circle' || x.kind === 'hatch' || (x.kind === 'path' && x.closed && x.pts.length <= 5));
      const spirals = spiralsOf(segs, o); const stairs = spirals.map((g) => spiralOf(g, segs, items, marks, texts, o)); const all = segs;
      if (spirals.length) segs = segs.filter((s) => !spirals.some((g) => g.lines.has(s) || (dist(s[0], g.c) < g.far + 0.05 && dist(s[1], g.c) < g.far + 0.05)));
      const flights = flightsOf(segs, o);
      for (const x of flights) x.walk = walkOf(x, segs, marks);
      const walked = new Set(flights.flatMap((x) => (x.walk ? x.walk.lines : [])));
      const runs = segs.filter((s) => !walked.has(s) && dist(s[0], s[1]) >= 0.8).map((s) => ({ a: s[0], b: s[1] }));
      const joined = flights.map(() => /** @type {any[]} */ ([null, null])); const root = flights.map((_x, i) => i); const top = (i) => { while (root[i] !== i) i = root[i]; return i; };
      const joints = jointsOf(flights, runs);
      for (const j of joints) if (!joined[j.a][j.ea] && !joined[j.b][j.eb] && top(j.a) !== top(j.b)) {
        // Two flights side by side whose ends lie alike at both sides: nothing says where the landing is.
        j.open = j.type === 'half' && !j.linked && !j.edge && joints.some((k) => k !== j && k.a === j.a && k.b === j.b && k.type === 'half');
        joined[j.a][j.ea] = j; joined[j.b][j.eb] = j; root[top(j.a)] = top(j.b);
      }
      flights.slice().forEach((x, i) => { for (const e of [0, 1]) {
        if (joined[i][e] || x.cut) continue; const y = woundEnd(x, e, segs); if (!y) continue;
        joined[i][e] = { a: i, ea: e, b: flights.length, eb: 0, type: 'quarter', off: 0, length: x.width }; joined.push([joined[i][e], null]); flights.push(y);
      } });
      const done = new Set();
      flights.forEach((_x, start) => {
        if (done.has(start)) return;
        // From one end of the stair to the other.
        let i = start; let e = joined[i][0] ? 0 : joined[i][1] ? 1 : -1;
        for (const seen = new Set([i]); e >= 0;) { const j = joined[i][e]; if (!j) break; const other = j.a === i ? j.b : j.a; if (seen.has(other)) break; seen.add(other); i = other; e = (j.a === i ? j.ea : j.eb) ? 0 : 1; }
        const order = []; let foot = joined[i][0] ? 1 : 0; if (!joined[i][0] && !joined[i][1]) foot = 0;
        for (;;) {
          done.add(i); const j = joined[i][1 - foot]; order.push({ x: flights[i], foot, joint: j });
          if (!j) break; const other = j.a === i ? j.b : j.a; if (done.has(other)) break; foot = j.a === other ? j.ea : j.eb; i = other;
        }
        stairs.push(stairOf(order, segs, texts, o));
      });
      stairs.sort((p, q) => p.line[0][1] - q.line[0][1] || p.line[0][0] - q.line[0][0]).forEach((s, n) => { s.id = 't' + (n + 1); });
      const rings = stairs.flatMap((s) => s.rings);
      const lost = all.filter((s) => dist(s[0], s[1]) >= WIDTH[0] && !rings.some((r) => r.some((p, k) => { const q = r[(k + 1) % r.length]; const l = dist(p, q) || 1; return Math.abs(cross(sub(q, p), sub(mid(s[0], s[1]), p))) / l < 0.15; }) || inside(r, mid(s[0], s[1]))));
      return { stairs, left: lost.length };
    }

    /** A stair of flights in order: its measures, which way it rises, and what is to be looked at. */
    function stairOf(order, segs, texts, o) {
      const why = /** @type {string[]} */ ([]); const say = (w) => { if (!why.includes(w)) why.push(w); };
      const flights = order.map(({ x, foot }) => ({ at: x.ends[foot], top: x.ends[1 - foot], dir: angle(foot ? back(x.u) : x.u), n: x.s.length, g: x.g, width: x.width, ring: x.ring }));
      const turns = [];
      order.slice(0, -1).forEach(({ x, joint }, k) => {
        const [a, b] = [flights[k], flights[k + 1]]; const u = [Math.cos(a.dir), Math.sin(a.dir)]; const v = [-u[1], u[0]]; const d = sub(b.at, a.top); const across = dot(d, v); const side = across >= 0 ? 'left' : 'right';
        const box = (l0, l1, c0, c1) => [[l0, c0], [l1, c0], [l1, c1], [l0, c1]].map(([l, c]) => add(add(a.top, u, l), v, c));
        const sg = across >= 0 ? 1 : -1; const h = a.width / 2; let ring; const quarter = joint.type === 'quarter';
        if (joint.type === 'straight') ring = box(0, joint.length, -h, h);
        else if (joint.type === 'half') ring = box(Math.min(0, dot(d, u)), joint.length, ...(sg > 0 ? [-h, across + b.width / 2] : [across - b.width / 2, h]));
        else ring = box(0, Math.max(joint.length, dot(d, u) + b.width / 2), ...(sg > 0 ? [-h, across] : [across, h]));
        const lines = joint.type === 'straight' ? 0 : windersIn(ring, x, order[k + 1].x, segs);
        if (lines) say('winding');
        if (joint.open) say('landing');
        turns.push({ type: joint.type, side: joint.type === 'straight' ? '' : side, length: joint.length, off: quarter ? joint.off : 0, winders: lines && (joint.type !== 'half' || lines >= 3) ? lines + 1 : 0, ring });
      });
      const unmade = !piecesOf(turns);
      let stair = { kind: 'stair', flights, turns, why, cut: order.some(({ x }) => x.cut), off: unmade, unmade };
      // Which way: the numbers on the steps before the walking line's arrow, and the words for down turn an arrow round.
      const rings = flights.map((f) => f.ring).concat(turns.map((t) => t.ring)); const near = (p) => rings.some((r) => inside(r, p) || r.some((q, k) => { const w = r[(k + 1) % r.length]; const l = dist(q, w) || 1; const t = Math.max(0, Math.min(1, dot(sub(p, q), sub(w, q)) / (l * l))); return dist(p, add(q, sub(w, q), t)) < 0.35; }));
      const said = saidIn(texts.filter((x) => near(x.c))); let way = 0;
      const along = (p) => { let run = 0; for (const f of flights) { const s = dot(sub(p, f.at), [Math.cos(f.dir), Math.sin(f.dir)]); const l = dist(f.at, f.top); if (inside(f.ring, p) || (s > -0.3 && s < l + 0.3 && Math.abs(cross([Math.cos(f.dir), Math.sin(f.dir)], sub(p, f.at))) <= f.width / 2 + 0.3)) return run + s; run += l + 1; } return null; };
      const steps = said.numbers.map((x) => ({ n: x.n, s: along(x.c) })).filter((x) => x.s !== null).sort((p, q) => Number(p.s) - Number(q.s)); let numbered = 0;
      if (steps.length >= 3 || (steps.length === 2 && Math.abs(steps[0].n - steps[1].n) >= 3)) {
        const up = steps.every((x, i) => !i || x.n > steps[i - 1].n); const down = steps.every((x, i) => !i || x.n < steps[i - 1].n);
        if (up || down) { way = up ? 1 : -1; numbered = Math.max(...steps.map((x) => x.n)); }
      }
      if (!way) for (const { x, foot } of order) if (x.walk && x.walk.way) { way = x.walk.way * (foot ? -1 : 1); if (said.down && !said.up) { way = -way; say('down'); stair.off = true; } break; }
      if (!way) say('noway');
      if (way < 0) stair = turned(stair);
      if (stair.unmade) say('unmade'); if (stair.cut) say('cut');
      return judged(stair, risersOf(stair), said.count || numbered, why, o);
    }
    const risersOf = (stair) => (stair.spiral ? stair.spiral.n : stair.flights.reduce((n, f) => n + f.n, 0) + stair.turns.reduce((n, t) => n + Math.max(0, t.winders - 1), 0));
    /**
     * The flights that are made in one, by the turns between them: those winding steps join. The core winds through up to three quarter turns
     * after each other, or one half turn; null for a stair that winds in another way, which is told of and left to be made by hand.
     */
    function piecesOf(turns) {
      const out = [[0]]; let open = [];
      for (const [i, t] of turns.entries()) {
        if (!t.winders) { out.push([i + 1]); open = []; continue; }
        open.push(t); if (open.length > 3 || (open.length > 1 && open.some((x) => x.type === 'half'))) return null;
        out[out.length - 1].push(i + 1);
      }
      return out;
    }
    /** The number of risers the drawing gives against what its texts say and the storey needs. */
    function judged(stair, count, told, why, o) {
      const say = (w) => { if (!why.includes(w)) why.push(w); };
      let n = count; if (told && told > count) { say('count'); stair = counted(stair, told); n = told; } else if (told && told < count - 1) say('count');
      if (!told && o.rise && o.rise / n > RISER[1]) { say('few'); stair.off = true; } else if (o.rise && (o.rise / n > RISER[1] || o.rise / n < RISER[0])) say('riser');
      return finished(stair, (o.existing || []));
    }
    /** The walking line's corners on a landing. */
    function overLanding(f, turn, next) {
      const u = [Math.cos(f.dir), Math.sin(f.dir)]; if (turn.type === 'straight') return [];
      return turn.type === 'quarter' ? [add(f.top, u, dot(sub(next.at, f.top), u))] : [add(f.top, u, turn.length / 2), add(next.at, u, turn.length / 2)];
    }
    /** What follows from the flights: the number of risers, the outlines, the walking line, and whether anything is to be looked at. */
    function finished(stair, existing) {
      const { flights, turns } = stair; const total = risersOf(stair); const has = (points) => (existing ? points.some((p) => existing.some((r) => inside(r, p) || dist(p, mid(r[0], r[2] || r[1])) < 0.1)) : !!stair.exists);
      if (stair.spiral) {
        const s = stair.spiral; const sweep = (s.n - 1) * s.step; const on = (r, a) => round(add(s.c, [Math.cos(s.from + s.dir * a), Math.sin(s.from + s.dir * a)], r));
        const arc = (r, to) => { const k = Math.ceil(to / 0.2); return Array.from({ length: k + 1 }, (_v, i) => on(r, to * i / k)); }; const once = Math.min(sweep, 2 * Math.PI);
        const ring = arc(s.outer, once).concat(arc(s.inner, once).reverse());
        return Object.assign({}, stair, { n: s.n, width: mm(s.outer - s.inner), going: mm(s.step * (s.inner + s.outer) / 2), rings: [ring], ring, line: arc((s.inner + s.outer) / 2, sweep), sure: !stair.why.length, exists: has([s.c]) });
      }
      const rings = flights.filter((f) => f.n > 1).map((f) => f.ring.map(round)).concat(turns.map((t) => t.ring.map(round)));
      const have = has(flights.map((f) => mid(f.at, f.top)));
      return Object.assign({}, stair, { n: total, width: mm(Math.min(...flights.map((f) => f.width))), going: mm(flights[0].g), rings, ring: rings[0], line: flights.flatMap((f, i) => [f.at, f.top].concat(turns[i] ? overLanding(f, turns[i], flights[i + 1]) : []).map(round)), sure: !stair.why.length, exists: have });
    }
    /** The stair the other way: its top is its foot. @param {any} stair */
    function turned(stair) {
      if (stair.spiral) { const s = stair.spiral; const next = Object.assign({}, stair, { spiral: Object.assign({}, s, { from: s.from + s.dir * (s.n - 1) * s.step, dir: -s.dir }) }); return finished(next, null); }
      const flights = stair.flights.slice().reverse().map((f) => Object.assign({}, f, { at: f.top, top: f.at, dir: f.dir + (f.dir > 0 ? -Math.PI : Math.PI) }));
      const turns = stair.turns.slice().reverse().map((t) => Object.assign({}, t, { side: t.side === 'left' ? 'right' : t.side === 'right' ? 'left' : '' }));
      const next = Object.assign({}, stair, { flights, turns }); return stair.n ? finished(next, null) : next;
    }
    /** The stair with another number of risers: its last flight goes on as far as they need, or ends before. @param {any} stair @param {number} n */
    function counted(stair, n) {
      if (stair.spiral) { if (n < 3 || (n - 1) * stair.spiral.step > 4 * Math.PI) return stair; const next = Object.assign({}, stair, { spiral: Object.assign({}, stair.spiral, { n }) }); return stair.n ? finished(next, null) : next; }
      const last = stair.flights.length - 1; const f = stair.flights[last]; const own = f.n + n - risersOf(stair); if (own < (last && stair.turns[last - 1].winders ? 1 : 2)) return stair;
      const u = [Math.cos(f.dir), Math.sin(f.dir)]; const v = [-u[1], u[0]]; const top = add(f.at, u, (own - 1) * f.g); const h = f.width / 2;
      const flights = stair.flights.slice(); flights[last] = Object.assign({}, f, { n: own, top, ring: [add(f.at, v, -h), add(top, v, -h), add(top, v, h), add(f.at, v, h)] });
      const next = Object.assign({}, stair, { flights }); return stair.n ? finished(next, null) : next;
    }

    /** The stair as a person says it is: how many risers, and turned round. @param {any} stair @param {{risers?: number|null, reverse?: boolean|null}} said */
    function chosen(stair, said) {
      let out = stair; const drop = [];
      if (said.reverse !== undefined && said.reverse !== null) { if (said.reverse) out = turned(out); drop.push('noway', 'down'); }
      if (said.risers) { out = counted(out, said.risers); if (out.n === said.risers) drop.push('few', 'count', 'cut', 'riser', 'round'); }
      const why = out.why.filter((w) => !drop.includes(w));
      return Object.assign({}, out, { why, sure: !why.length, off: out.unmade || (out.off && why.some((w) => w === 'few' || w === 'down')) });
    }

    // ---- the steps of the change set
    const near = (a, b, by) => Math.abs(a - b) <= by;
    /**
     * The steps that build a stair: {tool, args(ref)}, where `ref` is the IfcStair's own when it is made first and its parts after it.
     * @param {any} stair a find @param {{storey: string, rise: number, name?: string|null, at: (p: number[]) => number[], turn: number}} o
     */
    function steps(stair, o) {
      if (stair.unmade) return [];
      const { flights, turns } = stair; const f = flights[0]; const degrees = (dir) => { const d = (dir * 180 / Math.PI + o.turn) % 360; return Math.round((d < 0 ? d + 360 : d) * 1000) / 1000 % 360; };
      const none = { type: null, shape: null, host: null }; const base = { risers: null, riser_height: null, tread_length: null, width: null, thickness: null, landing: null };
      if (stair.spiral) {
        const s = stair.spiral;
        return [{ tool: 'create_element', args: () => Object.assign({ storey: o.storey, ifc_class: 'IfcStair', predefined_type: null, name: o.name || null, at: o.at(s.c), z: 0, rotation: degrees(s.from + s.dir * Math.PI / 2), part_of: null }, none, {
          stair: Object.assign({}, base, { risers: s.n, rise: o.rise, turn: s.dir > 0 ? 'left' : 'right', spiral: Object.assign({ inner_radius: mm(s.inner), outer_radius: mm(s.outer), angle: Math.round((s.n - 1) * s.step * 18000 / Math.PI) / 100 }, s.column ? { column: mm(Math.min(s.column, s.inner)) } : {}) }) }) }];
      }
      const whole = (args, own) => [{ tool: 'create_element', args: () => Object.assign({ storey: o.storey, ifc_class: 'IfcStair', predefined_type: null, name: o.name || null, at: o.at(f.at), z: 0, rotation: null, part_of: null }, none, args, { stair: Object.assign({}, base, { rise: o.rise, width: mm(f.width) }, own) }) }];
      if (!turns.length) return whole({}, { risers: stair.n, end: o.at(f.top) });
      const t = turns[0]; const b = flights[1]; const like = turns.length === 1 && near(f.width, b.width, 0.02) && near(f.g, b.g, 0.01);
      const u = [Math.cos(f.dir), Math.sin(f.dir)]; const d = sub(b.at, f.top); const on = dot(d, u); const across = Math.abs(cross(u, d));
      const fits = like && (t.type === 'quarter' ? near(on, f.width / 2, 0.02) && near(across, f.width / 2, 0.02) : t.type === 'half' ? near(on, 0, 0.02) && near(across, f.width, 0.02) && (t.winders > 0 || near(t.length, f.width, 0.03)) : false);
      const turn = { turn: t.side, angle: t.type === 'half' ? 180 : 90, first: f.n };
      // The core's own form of a stair with one turn; with winding steps the drawing's corner is rounded off to it.
      if (fits || (turns.length === 1 && t.winders)) return whole({ rotation: degrees(f.dir) }, Object.assign({ risers: stair.n, tread_length: mm(f.g) }, turn, t.winders ? { winders: t.winders } : {}));
      // Flights that winding steps join are one: from its first to its last, through one half turn or up to three quarter turns.
      const wound = (list) => { const [a, ...later] = list.slice(0, -1).map((i) => turns[i]); return Object.assign({ tread_length: mm(flights[list[0]].g), turn: a.side, angle: a.type === 'half' ? 180 : 90, first: flights[list[0]].n, winders: a.winders }, later.length ? { more_turns: later.map((x, k) => ({ turn: x.side, first: flights[list[k + 1]].n, winders: x.winders })) } : {}); };
      const pieces = piecesOf(turns) || [];
      if (pieces.length === 1 && flights.every((x) => near(x.width, f.width, 0.1) && near(x.g, f.g, 0.03))) return whole({ rotation: degrees(f.dir) }, Object.assign({ risers: stair.n }, wound(pieces[0])));
      const types = turns.map((x) => x.type).join(' ');
      const form = { straight: 'TWO_STRAIGHT_RUN_STAIR', quarter: 'QUARTER_TURN_STAIR', half: 'HALF_TURN_STAIR', 'quarter quarter': 'TWO_QUARTER_TURN_STAIR', 'quarter quarter quarter': 'THREE_QUARTER_TURN_STAIR', 'half half': 'DOUBLE_RETURN_STAIR' }[turns.some((x) => x.winders) ? '' : types] || 'USERDEFINED';
      const out = [{ tool: 'create_element', args: () => Object.assign({ storey: o.storey, ifc_class: 'IfcStair', predefined_type: form === 'DOUBLE_RETURN_STAIR' || form === 'USERDEFINED' ? 'NOTDEFINED' : form, name: o.name || null, at: null, z: null, rotation: null, part_of: null }, none) }];
      const h = o.rise / stair.n; let z = 0; const thick = Math.max(0.2, h);
      for (const list of pieces) {
        const x = flights[list[0]]; const from = z; const i = list[list.length - 1]; const n = list.reduce((m, k) => m + flights[k].n, 0) + list.slice(0, -1).reduce((m, k) => m + turns[k].winders - 1, 0);
        out.push({ tool: 'create_element', args: (ref) => Object.assign({ storey: null, ifc_class: 'IfcStairFlight', predefined_type: null, name: null, at: o.at(x.at), z: Math.round(from * 1e6) / 1e6, rotation: list.length > 1 ? degrees(x.dir) : null, part_of: ref }, none, { stair: Object.assign({}, base, { risers: n, rise: Math.round(n * h * 1e6) / 1e6, width: mm(x.width) }, list.length > 1 ? wound(list) : { end: o.at(x.top) }) }) });
        z += n * h;
        const to = z; if (turns[i]) out.push({ tool: 'create_slab', args: (ref) => ({ storey: null, outline: turns[i].ring.map(o.at), thickness: Math.round(thick * 1000) / 1000, name: null, type: null, part_of: ref, top: Math.round(to * 1e6) / 1e6 }) });
      }
      return out;
    }
    return { find, chosen, steps };
  }
  D.define('data/drawing-stairs', [], () => { const own = dataspatiumStairs(null); return { make: dataspatiumStairs, source: dataspatiumStairs.toString(), chosen: own.chosen, steps: own.steps }; });
})();
