// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The line of an IfcAlignment from its design parameters (P-82, data/ifc-details `alignments`): in plan straight lines, arcs and
 * transition curves whose curvature goes from one value to another after the kind's own law, in profile straight gradients, arcs
 * and parabolas over the distance along the line in plan, and the stations after the line's referents. Pure functions; metres and
 * radians. The laws are those of IfcAlignmentHorizontalSegmentTypeEnum and IfcAlignmentVerticalSegmentTypeEnum in IFC 4.3.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/alignment', [], () => {
    const PI = Math.PI;
    /** Per transition curve the integral from 0 to u of the share of the change in curvature reached; at 1 each is a half. */
    const LAWS = {
      CLOTHOID: (u) => u * u / 2,
      BLOSSCURVE: (u) => u ** 3 - u ** 4 / 2,
      COSINECURVE: (u) => u / 2 - Math.sin(PI * u) / (2 * PI),
      SINECURVE: (u) => u * u / 2 + (Math.cos(2 * PI * u) - 1) / (4 * PI * PI),
      HELMERTCURVE: (u) => (u <= 0.5 ? 2 * u ** 3 / 3 : u - 0.5 + 2 * (1 - u) ** 3 / 3),
      VIENNESEBEND: (u) => 7 * u ** 5 - 14 * u ** 6 + 10 * u ** 7 - 2.5 * u ** 8,
    };

    /** The point and the heading `s` metres into a segment in plan. @param {any} g @param {number} s @returns {{x: number, y: number, heading: number}} */
    function inPlan(g, s) {
      const law = LAWS[g.type] || LAWS.CLOTHOID; const l = g.length || 1;
      if (g.type === 'LINE' || (!g.k0 && !g.k1)) return { x: g.x + Math.cos(g.direction) * s, y: g.y + Math.sin(g.direction) * s, heading: g.direction };
      if (g.type === 'CIRCULARARC' || g.k0 === g.k1) {
        const k = g.k0 || g.k1; const to = g.direction + k * s;
        return { x: g.x + (Math.sin(to) - Math.sin(g.direction)) / k, y: g.y - (Math.cos(to) - Math.cos(g.direction)) / k, heading: to };
      }
      const heading = (q) => g.direction + g.k0 * q + (g.k1 - g.k0) * l * law(q / l) - (g.sway || 0) / l * (g.type === 'VIENNESEBEND' ? 140 * (q / l) ** 3 * (1 - q / l) ** 3 : 0);
      // Simpson's rule, a step per tenth of a radian turned at most.
      const n = 2 * Math.max(8, Math.ceil(Math.max(Math.abs(g.k0), Math.abs(g.k1)) * s * 10)); let x = 0; let y = 0;
      for (let i = 0; i <= n; i++) { const w = i === 0 || i === n ? 1 : i % 2 ? 4 : 2; const t = heading(s * i / n); x += w * Math.cos(t); y += w * Math.sin(t); }
      return { x: g.x + x * s / n / 3, y: g.y + y * s / n / 3, heading: heading(s) };
    }
    /** The height and the gradient `x` metres into a segment in profile. @param {any} v @param {number} x */
    function inProfile(v, x) {
      const l = v.length || 1;
      if (v.type === 'CIRCULARARC' && Math.abs(v.g1 - v.g0) > 1e-12) {
        const sin = (g) => g / Math.hypot(1, g); const r = l / (sin(v.g1) - sin(v.g0));
        const s0 = sin(v.g0); const s1 = s0 + x / r; const c1 = Math.sqrt(Math.max(1e-12, 1 - s1 * s1));
        return { height: v.height + r * (Math.sqrt(1 - s0 * s0) - c1), gradient: s1 / c1 };
      }
      if (v.type === 'CONSTANTGRADIENT') return { height: v.height + v.g0 * x, gradient: v.g0 };
      return { height: v.height + v.g0 * x + (v.g1 - v.g0) * x * x / (2 * l), gradient: v.g0 + (v.g1 - v.g0) * x / l };
    }
    /** The segment that holds the distance d among segments that begin at `from`, or null. */
    function holding(list, d) {
      let lo = 0; let hi = list.length - 1; let at = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].from <= d + 1e-9) { at = mid; lo = mid + 1; } else hi = mid - 1; }
      return at >= 0 && d <= list[at].from + list[at].length + 1e-6 ? list[at] : null;
    }

    /** A turn (radians) smaller than this between two segments is a rounding and no corner, as the core has it. */
    const CORNER = 1e-4;
    /** The corner in plan where segment `g` begins: how far (radians) it goes to the left of the way `before` ended, 0 where they run on. @param {any} before @param {any} g */
    function turnOf(before, g) {
      if (!before) return 0;
      const d = g.direction - inPlan(before, before.length).heading; const turn = Math.atan2(Math.sin(d), Math.cos(d));
      return Math.abs(turn) > CORNER ? turn : 0;
    }

    /**
     * The line of an alignment: `length`, `at(d)` the point at a distance along it in the model's coordinates (z null where the
     * profile does not reach), `station(d)` its station, `points(step)` the line sampled, `gap` the most a segment begins from
     * where the one before it ends (m). Null without segments in plan.
     * @param {any} a an alignment of data/ifc-details
     */
    function lineOf(a) {
      let along = 0; let gap = 0; let before = /** @type {any} */ (null);
      const plan = a.horizontal.filter((g) => g.length > 0).map((g) => {
        if (before) { const e = inPlan(before, before.length); gap = Math.max(gap, Math.hypot(e.x - g.x, e.y - g.y)); }
        const one = Object.assign({ from: along }, g); along += g.length; before = one;
        return one;
      });
      if (!plan.length) return null;
      const length = along; const byFrom = (x, y) => x.from - y.from;
      const profile = a.vertical.filter((v) => v.length > 0).slice().sort(byFrom); const cants = a.cant.filter((c) => c.length > 0).slice().sort(byFrom);
      // The Viennese bend's curvature has a share of the cant too: the track's centre of gravity, `centre` over the rails, follows the curve.
      for (const g of plan) {
        const c = g.type === 'VIENNESEBEND' && g.centre && a.gauge ? holding(cants, g.from + g.length / 2) : null;
        if (c) g.sway = g.centre * ((c.right1 - c.left1) - (c.right0 - c.left0)) / a.gauge;
      }
      const m = a.frame; const put = (x, y, z) => (m ? [0, 1, 2].map((i) => m.o[i] + m.x[i] * x + m.y[i] * y + m.z[i] * z) : [x, y, z]);
      // A station holds from its referent on; before the first it counts back from it. Without any the line begins at 0.
      const marks = a.referents.filter((r) => r.station !== null).map((r) => ({ at: r.at === null ? (a.referents.length === 1 ? 0 : null) : r.at, station: r.station, sign: r.falling ? -1 : 1 })).filter((r) => r.at !== null).sort((x, y) => x.at - y.at);
      const station = (d) => { let k = marks[0]; for (const r of marks) if (r.at <= d + 1e-9) k = r; return k ? k.station + (d - k.at) * k.sign : d; };
      function at(d) {
        const g = holding(plan, d);
        if (!g) return null;
        const p = inPlan(g, Math.min(d - g.from, g.length)); const v = holding(profile, d); const h = v ? inProfile(v, Math.min(d - v.from, v.length)) : null; const c = holding(cants, d);
        const share = c ? (d - c.from) / c.length : 0; const u = g.length ? (d - g.from) / g.length : 0; const law = LAWS[g.type];
        const k = law ? g.k0 + (g.k1 - g.k0) * (law(Math.min(1, u + 1e-4)) - law(Math.max(0, u - 1e-4))) / (Math.min(1, u + 1e-4) - Math.max(0, u - 1e-4)) : g.k0;
        const w = put(p.x, p.y, h ? h.height : 0);
        return { distance: d, station: station(d), x: w[0], y: w[1], z: h ? w[2] : null, flat: w[2], heading: p.heading, gradient: h ? h.gradient : null, radius: Math.abs(k) > 1e-9 ? 1 / k : null, type: g.type,
          cant: c ? [c.left0 + (c.left1 - c.left0) * share, c.right0 + (c.right1 - c.right0) * share] : null };
      }
      /** The distances sampled: every step, with where a segment begins or ends. */
      function distances(step) {
        const out = new Set([0, length]);
        for (let d = 0; d < length; d += step) out.add(d);
        for (const g of plan) out.add(g.from);
        for (const v of profile) for (const d of [v.from, v.from + v.length]) if (d >= 0 && d <= length) out.add(d);
        const list = Array.from(out).sort((x, y) => x - y);
        return list.filter((d, i) => i === 0 || d - list[i - 1] > 1e-6);
      }
      return { length, plan, profile, cants, gap, frame: m, stations: marks.length, at, station,
        points: (step) => distances(step).map(at).filter(Boolean) };
    }

    /** A station as it is written along a road: kilometres and metres, 1250.5 as 1/250,5. @param {number} v @param {(v: number) => string} [write] */
    function stationText(v, write = (x) => String(x)) {
      const r = Math.round(Math.abs(v) * 1000) / 1000; const km = Math.floor(r / 1000); const m = Math.round((r - km * 1000) * 1000) / 1000;
      const [whole, part] = [Math.floor(m), Math.round((m - Math.floor(m)) * 1000) / 1000];
      // A part written with fewer decimals than it has may round up to a whole metre: 24.997 is 0/025, not 0/0241.
      const tail = part ? write(part) : ''; if (/^1/.test(tail)) return stationText(Math.sign(v) * (km * 1000 + whole + 1), write);
      return `${v < 0 && r ? '−' : ''}${km}/${String(whole).padStart(3, '0')}${tail.replace(/^0/, '')}`;
    }
    /** The step between the stations marked, so that a line has at most `most` of them. @param {number} length @param {number} [most] */
    function markStep(length, most = 30) { for (const s of [10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) if (length / s <= most) return s; return 10000; }
    /** The stations marked along a line: every even step of the station. @param {any} line @param {number} [most] */
    function marksOf(line, most) {
      const step = markStep(line.length, most); const out = [];
      const from = line.station(0); const off = ((step - (from % step)) % step + step) % step;
      for (let d = off; d <= line.length + 1e-6; d += step) { const p = line.at(Math.min(d, line.length)); if (p) out.push(p); }
      if (!out.length || out[0].distance > 1e-6) out.unshift(line.at(0));
      return out.filter(Boolean);
    }
    /** The columns of the table of a line's points. */
    const COLUMNS = [{ name: 'linje', type: 'text' }, { name: 'langdmatning', type: 'text' }, { name: 'station_m', type: 'number' }, { name: 'langd_m', type: 'number' }, { name: 'x', type: 'number' }, { name: 'y', type: 'number' },
      { name: 'hojd_m', type: 'number' }, { name: 'lutning_procent', type: 'number' }, { name: 'radie_m', type: 'number' }, { name: 'element', type: 'text' }];
    /** The rows of that table. @param {string} name @param {any} line @param {number} step @param {(type: string) => string} label @param {(v: number) => string} [write] */
    function rowsOf(name, line, step, label, write) {
      const r = (v, n = 3) => (v === null ? null : Math.round(v * 10 ** n) / 10 ** n);
      return line.points(step).map((p) => [name, stationText(p.station, write), r(p.station), r(p.distance), r(p.x), r(p.y), r(p.z), p.gradient === null ? null : r(p.gradient * 100), r(p.radius), label(p.type)]);
    }
    return { lineOf, inPlan, inProfile, turnOf, stationText, markStep, marksOf, rowsOf, COLUMNS };
  });
})();
