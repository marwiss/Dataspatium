// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A turnout on a track (P-1960): the Swedish Transport Administration's 60E turnouts by their lengths, the scissors and the slip crossings, and what one becomes where it
 * begins on a line: the diverging track's own line, its rails, the blades, the frog and the sleepers of its length.
 *
 * A model says where the front joint (`l4` before the point the diverging track's tangent meets the main track), the rear joint (`l5`
 * after it) and the last long sleeper (`last` after the rear joint) lie, in metres, and the angle as 1:`n`. The diverging track is drawn
 * from these, as an arc from the front joint and a straight on (with circular long sleepers the arc goes on, K29959), so that its radius may differ a little from the nominal `r`.
 * In a turnout's own measures x runs along the main track from the front joint and y towards the side that the track diverges to.
 * Pure functions; ui/bearbeta/turnout-tool makes the steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/turnout', [], () => {
    /** @typedef {{id: string, name: string, r: number, n: number, l4: number, l5: number, tongue: number, tip: number, last: number, laid: 'straight'|'circular', speed: number|null, rough?: boolean, waiver?: boolean}} Model last: rear joint to last long sleeper, for a set of long sleepers that is `straight` or `circular`; speed: the diverging track's highest (km/h), null when it is not said; rough: the drawing is no true arc; waiver: a new one needs one */
    const model = (/** @type {string} */ name, /** @type {number} */ r, /** @type {number} */ n, /** @type {number} */ l4, /** @type {number} */ l5, /** @type {number} */ tongue, /** @type {number} */ last, /** @type {'straight'|'circular'} */ laid, /** @type {number|null} */ speed, more = {}) => Object.assign({ id: `${name}-${laid}`, name, r, n, l4, l5, tongue, tip: r >= 2500 ? 2.005 : 0.805, last, laid, speed }, more);
    /** From the handbook TRVINFRA-90094 version 1.0, tables 3, 4 and 17, and the speeds from TRVINFRA-00398 version 3.0, table K6.1. @type {Model[]} */
    const MODELS = [
      model('EV-60E-208-1:9', 208.435, 9, 11.544, 17.475, 11.867, 5.699, 'straight', 40), model('EV-60E-300-1:9', 300, 9, 16.615, 16.615, 13.047, 6.327, 'straight', 50), model('EV-60E-300-1:9', 300, 9, 16.615, 16.615, 13.047, 5.686, 'circular', 50),
      model('EVR-60E-300-1:8,21', 300, 8.21, 18.198, 18.198, 13.047, 2.733, 'circular', null), model('EVR-60E-300-1:9', 300, 9, 16.615, 19.78, 13.047, 3.34, 'straight', 50), model('EV-60E-500-1:12', 500, 12, 20.797, 22.613, 16.697, 8.091, 'straight', 65), model('EV-60E-500-1:12', 500, 11.4963, 21.705, 21.705, 16.697, 7.485, 'circular', 65),
      model('EV-60E-580-1:13', 580, 13, 22.397, 24.008, 17.897, 9.27, 'straight', null, { rough: true, waiver: true }), model('EV-60E-580-1:13', 580, 12.487, 23.187, 23.219, 17.897, 8.064, 'circular', null, { rough: true, waiver: true }), model('EV-60E-580-1:15', 580, 15, 19.312, 27.156, 17.897, 11.098, 'straight', null, { waiver: true }),
      model('EV(R)-60E-760-1:14', 760, 14, 27.108, 27.108, 21.547, 8.7, 'straight', 80), model('EV(R)-60E-760-1:14', 760, 14, 27.108, 27.108, 21.547, 8.096, 'circular', 80), model('EV(R)-60E-760-1:15', 760, 15, 25.305, 28.911, 21.547, 9.902, 'straight', 80),
      model('EV-60E-1200-1:18,5', 1200, 18.5, 32.409, 33.07, 23.343, 14.112, 'straight', 100), model('EV-60E-1200-1:18,5', 1200, 18.3126, 32.74, 32.74, 23.343, 12.908, 'circular', 100),
      model('EVR-60E-2500-1:26,5', 2500, 26.5, 47.153, 47.153, 31.743, 21.302, 'straight', 130), model('EVR-60E-2500-1:26,5', 2500, 26.5, 47.153, 47.153, 31.743, 19.498, 'circular', 130), model('EVR-60E-2500-1:27,5', 2500, 27.5, 45.44, 48.866, 31.743, 22.503, 'straight', 130),
    ];
    /** @param {string} id */
    const of = (id) => MODELS.find((m) => m.id === id) || null;
    /**
     * The scissors crossovers with 60E rails (TRVINFRA-00017 version 5.0, table B2.5), each of four turnouts and a crossing between two parallel tracks. They are made for tracks `APART` metres apart alone (TRVINFRA-90094 version 1.0, 4.1.10).
     */
    const APART = 4.5;
    /** `inner`: the flangeway beside the bent check rails in the middle of the crossing (TRVINFRA-00017 version 5.0, table B8.7: 1:4,44 between two turnouts 1:9 and 1:7,47 between two 1:15). */
    const SCISSORS = /** @type {Array<[string, string, number]>} */ ([['KRYSSVX-60E-208-1:9', 'EV-60E-208-1:9-straight', 0.047], ['KRYSSVX-60E-300-1:9', 'EV-60E-300-1:9-straight', 0.047], ['KRYSSVX-60E-760-1:15', 'EV(R)-60E-760-1:15-straight', 0.046]]).map(([name, id, inner]) => ({ id: name, name, inner, model: /** @type {Model} */ (of(id)) }));
    const scissorsOf = (/** @type {string} */ id) => SCISSORS.find((x) => x.id === id) || null;
    /** Check rails on a fixed frog: the flangeway beside the stock rail is `flange` (TRVINFRA-00017 version 5.0, tables B8.1 and B8.6); a movable frog has none. Its ends are bent out (the same, figures B7.1 and B7.9), but no open document says how long one is or how far its ends go: that it reaches `past` beyond the frog at each end, and that its flangeway widens by `flare` along that part, is the app's own proposal. */
    const CHECK = { flange: 0.041, past: 0.5, flare: 0.05 };
    /**
     * The slip crossings with S54 rails: two tracks that cross, and one curve (EKV) or two (DKV) from one to the other. From the middle to the rear joint `l5`, the curve's radius `r` and the length of a `tongue`: the handbook
     * TRVINFRA-90094 version 1.0, table 18. The gauge and the flangeways, `flange` at the outer frogs and `inner` at the two in the middle: TRVINFRA-00017 version 5.0, tables B8.4 and B8.5. They are for sidings, and a new one needs a waiver (K36642).
     * For the 60E one (DKV-60E-190-1:9) no open document gives the lengths. Where the tongues' tips lie is given for none: here at the ends of the curve, where the rails begin to part. `past` and `flare` as in CHECK, less in the middle, where the curve's rail is near.
     */
    const SLIPS = [['DKV-S54-190-1:9', true], ['EKV-S54-190-1:9', false]].map(([name, double]) => ({ id: String(name), name: String(name), double: !!double, r: 190, n: 9, l5: 17.488, tongue: 7.641, gauge: 1.435, flange: 0.041, inner: 0.053, past: 0.3, flare: 0.02 }));
    const slipOf = (/** @type {string} */ id) => SLIPS.find((x) => x.id === id) || null;
    /** Whether a model has a movable frog, and so no check rails: true, false or null when it is made both ways. @param {Model} m */
    const movable = (m) => (/^EVR-/.test(m.name) ? true : /^EV\(R\)-/.test(m.name) ? null : false);

    /**
     * The diverging track of a model: its angle, the arc's radius and length, the straight after it to the last long sleeper, and
     * `at(s)`, the point a distance along it: {x, y, heading}. @param {Model} m
     */
    function branch(m) {
      const angle = Math.atan(1 / m.n); const radius = m.l4 / Math.tan(angle / 2); const past = m.l5 - m.l4 + m.last; const round = m.laid === 'circular'; const arc = radius * angle + (round ? past : 0); const straight = round ? 0 : past;
      const at = (/** @type {number} */ s) => { const a = Math.min(s, arc) / radius; const rest = Math.max(0, s - arc); return { x: radius * Math.sin(a) + rest * Math.cos(a), y: radius * (1 - Math.cos(a)) + rest * Math.sin(a), heading: a }; };
      return { angle, radius, arc, straight, length: arc + straight, at };
    }
    /** The place along the main track where the last long sleeper lies. @param {Model} m */
    const reach = (m) => m.l4 + m.l5 + m.last;
    /** The least of a rising function's arguments that gives at least `want`. @param {(s: number) => number} f @param {number} want @param {number} low @param {number} high */
    function solve(f, want, low, high) { if (f(high) < want) return null; for (let i = 0; i < 60; i++) { const mid = (low + high) / 2; if (f(mid) < want) low = mid; else high = mid; } return (low + high) / 2; }

    /**
     * The frog: where the diverging track's inner rail crosses the main track's. `from` and `to` are where the two rails' widths begin
     * to meet and cease to, along the diverging track (`branch`) and along the main one (`main`). Null when the track is too short.
     * @param {Model} m @param {number} half from a track's middle to a rail's (m) @param {number} width a rail's
     */
    function frog(m, half, width) {
      const b = branch(m); const rail = (/** @type {number} */ s) => { const p = b.at(s); return { x: p.x + half * Math.sin(p.heading), y: p.y - half * Math.cos(p.heading) }; };
      const apart = (/** @type {number} */ s) => rail(s).y - half; const [low, mid, high] = [-width, 0, width].map((v) => solve(apart, v, 0, b.length)); if (low === null || mid === null || high === null) return null;
      return { branch: { from: low, at: mid, to: high }, main: { from: rail(low).x, at: rail(mid).x, to: rail(high).x }, rail };
    }
    /** The frog's sections across the main track, each the two rails' width together: [{x, low, high}], low and high its sides (y). @param {Model} m @param {number} half @param {number} width */
    function frogSections(m, half, width) {
      const f = frog(m, half, width); if (!f) return [];
      return Array.from({ length: 5 }, (_x, i) => { const s = f.branch.from + (f.branch.to - f.branch.from) * i / 4; const p = f.rail(s); const other = width / Math.cos(branch(m).at(s).heading) / 2; return { x: p.x, low: Math.min(half - width / 2, p.y - other), high: Math.max(half + width / 2, p.y + other) }; });
    }

    /** Where the check rails lie along the main track and the diverging one, beside the rail across from the frog: around the place where the running edges, `edge` from a track's middle, cross. @param {Model} m @param {number} edge @param {number} half @param {number} width */
    function checks(m, edge, half, width) {
      const f = frog(m, half, width); const e = frog(m, edge, width); if (!f || !e) return null;
      const around = (/** @type {'main'|'branch'} */ on) => { const long = (f[on].to - f[on].from) / 2 + CHECK.past; return { from: e[on].at - long, to: e[on].at + long }; };
      return { main: around('main'), branch: around('branch') };
    }

    /**
     * A scissors crossover between two tracks `apart` metres from each other: `all`, its length along them from front joint to front joint; the crossing track from this track to the other, an arc, a straight and an arc, with `at(s)`; and
     * where the rail farther from the track it leaves is broken: at the `acute` frog, where it meets the other crossing track's rail halfway between the tracks, at the `obtuse` one in the middle, and at `home`, the frog in the other track.
     * The other crossing track is the same seen in a mirror. Null when the measures do not go together. @param {Model} m @param {number} apart @param {number} half @param {number} width
     */
    function crossover(m, apart, half, width) {
      const b = branch(m); const [sin, cos] = [Math.sin(b.angle), Math.cos(b.angle)]; const bend = b.radius * b.angle; const straight = (apart - 2 * b.radius * (1 - cos)) / sin; const f = frog(m, half, width); if (!f || straight <= 0) return null;
      const all = 2 * m.l4 + apart * m.n; const length = 2 * bend + straight;
      const early = (/** @type {number} */ s) => { const a = Math.min(s, bend) / b.radius; const rest = Math.max(0, s - bend); return { x: b.radius * Math.sin(a) + rest * cos, y: b.radius * (1 - Math.cos(a)) + rest * sin, heading: a }; };
      const at = (/** @type {number} */ s) => { if (s <= bend + straight) return early(s); const p = early(length - s); return { x: all - p.x, y: apart - p.y, heading: p.heading }; };
      const rail = (/** @type {number} */ s) => { const p = at(s); return { x: p.x - half * Math.sin(p.heading), y: p.y + half * Math.cos(p.heading), heading: p.heading }; };
      const across = (/** @type {number} */ x) => rail(solve((s) => rail(s).x, x, 0, length) || 0).y;
      const home = { from: length - f.branch.to, to: length - f.branch.from };
      const cross = (/** @type {(s: number) => number} */ other, /** @type {number} */ low, /** @type {number} */ high) => {
        const [from, mid, to] = [-width, 0, width].map((v) => solve((s) => rail(s).y - other(s), v, low, high)); if (from === null || mid === null || to === null) return null;
        return { from, at: mid, to, sections: Array.from({ length: 5 }, (_v, i) => { const s = from + (to - from) * i / 4; const p = rail(s); const y = [p.y, other(s)]; const out = width / Math.cos(p.heading) / 2; return { x: p.x, low: Math.min(...y) - out, high: Math.max(...y) + out }; }) };
      };
      const acute = cross((s) => apart - rail(s).y, 0, length); const obtuse = acute && cross((s) => across(all - rail(s).x), acute.to, home.from);
      return acute && obtuse && obtuse.to < home.from ? { all, length, bend, straight, radius: b.radius, at, rail, acute, obtuse, home } : null;
    }
    /**
     * A bent check rail inside of one of the two frogs in the middle of a crossing, where two rails cross with their running edges on the same side (TRVINFRA-00017 version 5.0, figure K3.18): it follows the one that lies nearer the middle, and
     * bends where they cross. Its sections across: [{x, low, high}]. @param {(x: number) => number} one its face beside the first rail @param {(x: number) => number} two beside the other @param {number} at where the faces cross
     * @param {number} reach how far it goes along the frog each way before its ends @param {1|-1} side 1 when the frog lies at the larger y @param {number} width @param {{past: number, flare: number}} [ends]
     */
    function bent(one, two, at, reach, side, width, ends = CHECK) {
      return [-reach - ends.past, -reach, 0, reach, reach + ends.past].map((v, i) => { const x = at + v; const face = side * Math.min(side * one(x), side * two(x)) - (i % 4 ? 0 : side * ends.flare); const back = face - side * width; return { x, low: Math.min(face, back), high: Math.max(face, back) }; });
    }
    /** The two bent check rails in the middle of a scissors crossover. @param {any} c crossover's @param {Model} m @param {number} apart @param {number} edge @param {number} inner the flangeway @param {number} width */
    function innerGuards(c, m, apart, edge, inner, width) {
      const { angle } = branch(m); const middle = c.all / 2; const reach = (c.rail(c.obtuse.to).x - c.rail(c.obtuse.from).x) / 2; const off = (edge - inner) / Math.cos(angle);
      const one = (/** @type {number} */ x) => apart / 2 + (x - middle) * Math.tan(angle) + off; const two = (/** @type {number} */ x) => one(2 * middle - x); const over = bent(one, two, middle, reach, 1, width);
      return [over, over.map((v) => ({ x: v.x, low: apart - v.high, high: apart - v.low }))];
    }

    /**
     * A slip crossing in the frame of one of its tracks: x along it from the middle, y towards the side that the other track goes to. Seen so both tracks are alike, for the other one is the same with its sides turned. `tangent`: from the middle to where the
     * curve leaves the track; `arc`: the curve's length, and `at(s)` a point along it from there; `acute` and `obtuse`: the frogs of the rail on that side, at the far end and in the middle, with sections across this track, and `other` where the same two frogs
     * break the other track's rail on its side, along that track; the opposite rails have theirs half a turn round the middle. `edge`: where the running edges cross at the far end; `guard`: the bent check rail at the frog in the middle. @param {any} v one of SLIPS @param {number} half @param {number} width @param {number} body a check rail's width
     */
    function slip(v, half, width, body) {
      const angle = Math.atan(1 / v.n); const [sin, cos, tan] = [Math.sin(angle), Math.cos(angle), Math.tan(angle)]; const tangent = v.r * Math.tan(angle / 2);
      const frogAt = (/** @type {number} */ a, /** @type {number} */ b) => {
        const x = (a * cos - b) / sin; const long = width / tan;
        return { from: x - long, at: x, to: x + long, sections: Array.from({ length: 5 }, (_v, i) => { const p = x + (i / 2 - 1) * long; const y = b / cos + p * tan; const out = width / cos / 2; return { x: p, low: Math.min(a - width / 2, y - out), high: Math.max(a + width / 2, y + out) }; }) };
      };
      const acute = frogAt(half, -half); const obtuse = frogAt(half, half); const along = (/** @type {any} */ f) => ({ from: f.at - width / sin, to: f.at + width / sin }); const face = v.gauge / 2 - v.inner;
      const at = (/** @type {number} */ s) => ({ x: v.r * Math.sin(s / v.r), y: v.r * (1 - Math.cos(s / v.r)), heading: s / v.r });
      return { angle, tangent, arc: v.r * angle, at, acute, obtuse, other: { acute: along(acute), obtuse: along(obtuse) }, edge: frogAt(v.gauge / 2, -v.gauge / 2).at,
        guard: bent(() => face, (x) => x * tan + face / cos, (face - face / cos) / tan, width / tan, 1, body, v) };
    }
    /** The sleepers of a slip crossing, evenly laid across one of its tracks and as long as both need, each length a whole number of 0.2 m: [{length, side, from, count}], side: 1 or -1, where the other track lies there. The app's own proposal. @param {any} v @param {number} spacing @param {number} short */
    function slipSleepers(v, spacing, short) {
      const all = 2 * v.l5; const count = 2 * Math.max(1, Math.round(all / spacing / 2)); const step = all / count; const rows = /** @type {Array<{length: number, side: number, from: number, count: number}>} */ ([]);
      for (let i = 0; i < count; i++) { const x = (i + 0.5) * step - v.l5; const length = Math.ceil((short + Math.abs(x) / v.n) * 5 - 1e-6) / 5; const side = Math.sign(x); const last = rows[rows.length - 1]; if (last && last.side === side && Math.abs(last.length - length) < 1e-9) last.count++; else rows.push({ length, side, from: x, count: 1 }); }
      return { step, count, rows };
    }
    /**
     * The sleepers of a scissors crossover, evenly laid from end to end: under each track by itself as long as they do not meet, and then right through under both. In rows of one length: [{length, on: 'this'|'other'|'both', from, count}].
     * The app's own proposal and no maker's plan. @param {any} c crossover's @param {number} apart @param {number} spacing @param {number} short an ordinary sleeper's length
     */
    function through(c, apart, spacing, short) {
      const count = Math.max(1, Math.round(c.all / spacing)); const step = c.all / count; const rows = /** @type {Array<{length: number, on: 'this'|'both', from: number, count: number}>} */ ([]);
      for (let i = 0; i < count; i++) {
        const x = (i + 0.5) * step; const y = c.at(solve((v) => c.at(v).x, Math.min(x, c.all - x), 0, c.length) || 0).y; const own = Math.ceil((short + y) * 10 - 1e-6) / 10; const both = 2 * own > apart + short - 0.1; const length = both ? apart + short : own; const last = rows[rows.length - 1];
        if (last && Math.abs(last.length - length) < 1e-9) last.count++; else rows.push({ length, on: both ? 'both' : 'this', from: x, count: 1 });
      }
      return { step, count, rows: rows.concat(/** @type {any} */ (rows.filter((r) => r.on === 'this').map((r) => Object.assign({}, r, { on: 'other' })))) };
    }

    /**
     * The sleepers from the front joint to the last long one, across the main track: evenly laid as near the asked distance as fits, the
     * first half a distance in. Each reaches `short` / 2 outside the middle of both tracks, its length rounded up to 0.1 m. In rows of one
     * length: [{length, from, count}], from the first's x. This is the app's own proposal and no maker's plan.
     * @param {Model} m @param {number} spacing @param {number} short an ordinary sleeper's length
     */
    function sleepers(m, spacing, short) {
      const b = branch(m); const all = reach(m); const count = Math.max(1, Math.round(all / spacing + 0.5)); const step = all / (count - 0.5); const rows = /** @type {Array<{length: number, from: number, count: number}>} */ ([]);
      for (let i = 0; i < count; i++) {
        const x = step / 2 + i * step; const s = solve((v) => b.at(v).x, x, 0, b.length); const y = b.at(s === null ? b.length : s).y; const length = Math.ceil((short + y) * 10 - 1e-6) / 10; const last = rows[rows.length - 1];
        if (last && Math.abs(last.length - length) < 1e-9) last.count++; else rows.push({ length, from: x, count: 1 });
      }
      return { step, count, rows };
    }
    /**
     * How a track lies where a turnout is to be: it must be straight, evenly sloping and without cant. @param {any} line data/alignment's @param {number} d the front joint's distance @param {number} way 1 when the turnout
     * goes the way the line does, else -1 @param {number} all its length along the track (m) @returns {{error: 'flat'|'curved'|'bent'|'canted'}|{a: any, u: number[], slope: number, all: number}} a: the front joint's place; u: the way it goes; slope: that way
     */
    function stand(line, d, way, all) {
      if (!line.profile.length) return { error: 'flat' };
      const pts = Array.from({ length: 101 }, (_v, i) => line.at(Math.min(line.length, Math.max(0, d + way * all * i / 100)))); const [a, b] = [pts[0], pts[100]]; const span = Math.hypot(b.x - a.x, b.y - a.y);
      const u = [(b.x - a.x) / span, (b.y - a.y) / span]; const slope = (b.z - a.z) / all;
      if (Math.abs(span - all) > 0.001 || pts.some((p) => Math.abs(u[0] * (p.y - a.y) - u[1] * (p.x - a.x)) > 0.001)) return { error: 'curved' };
      if (pts.some((p, i) => Math.abs(p.z - a.z - slope * all * i / 100) > 0.001)) return { error: 'bent' };
      if (pts.some((p) => p.cant && p.cant.some((/** @type {number} */ v) => Math.abs(v) > 1e-6))) return { error: 'canted' };
      return { a, u, slope, all };
    }
    return { MODELS, of, branch, reach, frog, frogSections, sleepers, stand, SCISSORS, APART, scissorsOf, CHECK, movable, checks, crossover, through, bent, innerGuards, SLIPS, slipOf, slip, slipSleepers };
  });
})();
