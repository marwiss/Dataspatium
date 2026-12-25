// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A turnout after its track was given another course (P-2244). Its rails on the main track, its frog and its sleepers follow by themselves; the
 * diverging track has a line of its own, which here is given the place, the direction and the slope the main track now has at the front
 * joint, so that all that is swept along it comes with it and keeps its GlobalId. A track that goes on beyond the turnout is only taken along when
 * the person says so, since it then ends elsewhere (P-2280). Where nothing but the frog lies along the main track the frog tells where the front
 * joint is, by the diverging track's own shape, so that a main track changed in an earlier session is followed too (P-2329). A scissors crossover
 * and a slip crossing lie between two tracks (P-2342): their curves follow when both tracks still lie to each other as the turnout needs. Pure
 * functions; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/turnout-redraw', ['data/turnout', 'data/alignment-draft'], (turnout, drafts) => {
    const LEAST = 0.001; const NEAR = 0.01;
    const tidy = (/** @type {number} */ v, n = 6) => Number(v.toFixed(n)) + 0;

    /**
     * How far along the main track from the front joint the frog begins, by where the diverging track's inner rail is broken for it (data/turnout's `frog`); null when no two rails fit it.
     * @param {any} line the diverging track, as it was @param {Array<{from: number, to: number}>} rails along it @param {{from: number, to: number}} frog along the main track
     */
    function frogAt(line, rails, frog) {
      const o = line.at(0); const [cos, sin] = [Math.cos(o.heading), Math.sin(o.heading)]; const own = (/** @type {number} */ s) => { const p = line.at(s); const [dx, dy] = [p.x - o.x, p.y - o.y]; return { x: dx * cos + dy * sin, y: Math.abs(dy * cos - dx * sin), turn: p.heading - o.heading }; };
      for (const a of rails) for (const b of rails) {
        const wide = b.from - a.to; if (!(wide > 0 && wide < 3)) continue; const [p, q] = [own(a.to), own(b.from)];
        const half = (p.y + q.y) / (2 + Math.cos(p.turn) + Math.cos(q.turn)); const [x1, x2] = [p, q].map((v) => v.x + half * Math.abs(Math.sin(v.turn))); if (half > 0.2 && Math.abs(x2 - x1 - (frog.to - frog.from)) < 0.002) return x1;
      }
      return null;
    }

    /**
     * How the diverging track is to lie. @param {{runs?: Array<{cls: string, kind?: string, line: number, from: number, to: number}>}} x data/ifc-details' turnout: what of it is swept along which line
     * @param {(id: number) => {ref: any, was: any, now: any, draft: any}|null} lineAt a line of the file: as it was, as it is after the steps, and its lists
     * @param {number} [id] the line asked about: the main track where nothing of the turnout is swept along one @param {boolean} [whole] whether a track that goes on beyond the turnout is to come along
     * @returns {{main: number|null, why?: string, distance?: number|null, args?: any, more?: any[]}|null} null when it lies right; main: the line it stands on, null when the file does not tell; more: the same as `args` for each curve after the first
     */
    function off(x, lineAt, id, whole = false) {
      // A check rail lies beside the frog alone, and says nothing about where the turnout begins and ends.
      const runs = (x.runs || []).filter((r) => r.kind !== 'CHECKRAIL'); const frog = runs.find((r) => /TRACKELEMENT$/i.test(r.cls)); const lines = Array.from(new Set(runs.map((r) => r.line))); if (lines.length > 2) return between(runs, lines, lineAt, id); const rest = lines.filter((n) => n !== (frog ? frog.line : id));
      // A main track with nothing swept along it is the line that something of the turnout is placed along.
      const main = frog ? frog.line : id; if (main === undefined || rest.length !== 1) return { main: null, why: 'turnout' };
      const other = rest[0]; const [m, b] = [lineAt(main), lineAt(other)]; const no = (/** @type {string} */ why, /** @type {number|null} */ distance = null) => ({ main, why, distance });
      if (!m || !b || !m.now || !b.now) return no('turnout');
      const on = runs.filter((r) => r.line === main); const [from, to] = [Math.min(...on.map((r) => r.from)), Math.max(...on.map((r) => r.to))]; const long = !!frog && to - from > frog.to - frog.from + 1;
      const reach = Math.min(b.now.length, Math.max(...runs.filter((r) => r.line === other).map((r) => r.to))); const [s, e] = [b.now.at(0), b.now.at(reach)]; const run = (e.x - s.x) * Math.cos(s.heading) + (e.y - s.y) * Math.sin(s.heading);
      let d = from; let way = 1;
      if (frog && long) { way = (frog.from + frog.to) / 2 > (from + to) / 2 ? 1 : -1; d = way > 0 ? from : to; } else {
        // Without the main track's rails the frog tells where the front joint is, and else where the diverging track began does.
        const began = frog ? frogAt(b.was, runs.filter((r) => r.line === other), frog) : null; const mid = frog ? m.now.at(Math.min(m.now.length, (frog.from + frog.to) / 2)) : null; const same = mid ? Math.cos(b.was.at(0).heading - mid.heading) : 0;
        if (began !== null && frog && Math.abs(same) > 0.5) { way = same < 0 ? -1 : 1; d = way > 0 ? frog.from - began : frog.to + began; } else {
          const p = b.was.at(0); const n = drafts.nearest(m.was, [p.x, p.y]); const turn = p.heading - m.was.at(n.at).heading; if (Math.abs(n.left) > NEAR || Math.abs(Math.sin(turn)) > 1e-3) return no('turnout'); d = n.at; way = Math.cos(turn) < 0 ? -1 : 1;
        }
      }
      const all = Math.max(run, long ? to - from : 0); const end = d + way * all; if (Math.min(d, end) < -NEAR || Math.max(d, end) > m.now.length + NEAR) return no('turnout.short', d);
      const at = turnout.stand(m.now, d, way, all); if ('error' in at) return no('turnout.' + at.error, d);
      const heading = Math.atan2(at.u[1], at.u[0]); const swing = Math.atan2(Math.sin(heading - s.heading), Math.cos(heading - s.heading)); const last = at.a.z + at.slope * run;
      if (Math.hypot(at.a.x - s.x, at.a.y - s.y) < LEAST && Math.abs(swing) * reach < LEAST && Math.abs(at.a.z - s.z) < LEAST && Math.abs(last - e.z) < LEAST) return null;
      // A track that goes on beyond the turnout leads somewhere else, and is not swung round with it.
      const args = { id: b.ref, name: null, description: null, start: [tidy(at.a.x), tidy(at.a.y)], direction: tidy(heading * 180 / Math.PI, 9), horizontal: null, start_height: tidy(at.a.z), vertical: null, cant: null, rail_head_distance: null };
      if (b.now.length > reach + NEAR || b.draft.vertical.length !== 1 || b.draft.vertical[0].type !== 'gradient') {
        // Taken along whole it keeps its own profile, which then has to slope as the main track does in the turnout.
        if (whole && Math.abs(e.z - s.z - at.slope * run) > 0.005) return no('turnout.slope', d); return whole ? { main, args } : no('turnout.long', d);
      }
      return { main, args: Object.assign(args, { vertical: [{ type: 'gradient', length: null, start_gradient: tidy(at.slope * run / b.now.length, 9), end_gradient: null }] }) };
    }
    /**
     * The curves of a turnout between two tracks: a scissors crossover's two and a slip crossing's one or two. Each goes from one track to the other, and lies as far before the turnout's middle on the first as after it on the second. A track that was
     * changed in an earlier step no longer meets its curves, and then the other one tells where they belong.
     * @param {any[]} runs @param {number[]} lines @param {(id: number) => any} lineAt @param {number} [id]
     */
    function between(runs, lines, lineAt, id) {
      const lost = { main: null, why: 'turnout.scissors' }; const all = new Map(lines.map((n) => [n, lineAt(n)])); if (Array.from(all.values()).some((x) => !x || !x.was || !x.now)) return lost;
      /** Where a curve's end lies on another line as they were, and goes the way that it does: {on, at}. */
      const meets = (/** @type {number} */ leg, /** @type {number} */ d) => {
        const p = /** @type {any} */ (all.get(leg)).was.at(d); let best = /** @type {any} */ (null); let least = NEAR;
        for (const [n, x] of all) { if (n === leg) continue; const near = Math.min(x.was.length, drafts.nearest(x.was, [p.x, p.y]).at); const q = x.was.at(near); if (Math.abs(Math.sin(p.heading - q.heading)) > 1e-3) continue; const at = near + (p.x - q.x) * Math.cos(q.heading) + (p.y - q.y) * Math.sin(q.heading); const far = Math.hypot(p.x - q.x, p.y - q.y); if (far <= least) { least = far; best = { on: n, at }; } }
        return best;
      };
      // A curve begins as an arc, and a track, which may begin or end where one does, is straight there.
      const legs = lines.map((n) => ({ n, x: /** @type {any} */ (all.get(n)), ends: [meets(n, 0), meets(n, /** @type {any} */ (all.get(n)).was.length)] })).filter((y) => (y.ends[0] || y.ends[1]) && y.x.draft.horizontal.length && y.x.draft.horizontal[0].type === 'arc'); const mains = lines.filter((n) => !legs.some((y) => y.n === n)); if (mains.length !== 2 || !legs.length || legs.some((y) => y.ends.some((e) => e && !mains.includes(e.on)))) return lost;
      const main = id !== undefined && mains.includes(id) ? id : mains[0]; const no = (/** @type {string} */ why, /** @type {number|null} */ distance = null) => ({ main, why, distance });
      const spans = new Map(mains.map((n) => { const on = runs.filter((r) => r.line === n); const [from, to] = [Math.min(...on.map((r) => r.from)), Math.max(...on.map((r) => r.to))]; return [n, { from, to, middle: (from + to) / 2 }]; })); const other = (/** @type {number} */ n) => (n === mains[0] ? mains[1] : mains[0]);
      const half = Math.max(...Array.from(spans.values()).map((v) => v.to - v.middle), ...legs.flatMap((y) => y.ends.map((e) => (e ? Math.abs(e.at - spans.get(e.on).middle) : 0)))); if (!Number.isFinite(half)) return lost;
      // Each track must be straight and even all the way; the one that is asked about says what is wrong with it.
      const stands = new Map(); for (const n of [main, other(main)]) {
        const line = all.get(n).now; const d = spans.get(n).middle - half; const mine = n === main; if (d < -NEAR || d + 2 * half > line.length + NEAR) return no(mine ? 'turnout.short' : 'turnout.tracks', Math.max(0, d)); const at = turnout.stand(line, d, 1, 2 * half); if ('error' in at) return no(mine ? 'turnout.' + at.error : 'turnout.tracks', Math.max(0, d)); stands.set(n, at);
      }
      const middles = new Map(mains.map((n) => [n, all.get(n).now.at(spans.get(n).middle)])); const [one, two] = [stands.get(main), stands.get(other(main))]; const [p1, p2] = [middles.get(main), middles.get(other(main))];
      // Both in one plane, level across the tracks.
      const over = (/** @type {number} */ v) => { const [x, y] = [p2.x + two.u[0] * v - p1.x, p2.y + two.u[1] * v - p1.y]; return p2.z + two.slope * v - p1.z - one.slope * (x * one.u[0] + y * one.u[1]); }; if (Math.abs(over(-half)) > NEAR || Math.abs(over(half)) > NEAR) return no('turnout.tracks', spans.get(main).middle);
      const steps = [];
      for (const { x, ends } of legs) {
        const known = ends[0] ? 0 : 1; const e = /** @type {any} */ (ends[known]); const reach = Math.abs(e.at - spans.get(e.on).middle); const far = other(e.on);
        // Towards the middle on the track that is known, and on from there along the other the same way.
        const ways = new Map([[e.on, Math.sign(spans.get(e.on).middle - e.at)]]); const [u, v] = [stands.get(e.on).u, stands.get(far).u]; ways.set(far, Math.sign(u[0] * v[0] + u[1] * v[1]) * /** @type {number} */ (ways.get(e.on)));
        const placed = (/** @type {number} */ n, /** @type {number} */ sign) => { const way = /** @type {number} */ (ways.get(n)); const p = all.get(n).now.at(spans.get(n).middle + sign * way * reach); const to = stands.get(n).u; return { x: p.x, y: p.y, z: p.z, heading: Math.atan2(way * to[1], way * to[0]) }; };
        const [a, b] = known === 0 ? [placed(e.on, -1), placed(far, 1)] : [placed(far, 1), placed(e.on, -1)].map((p) => Object.assign(p, { heading: p.heading + Math.PI }));
        // The curve as it is, laid where it is to begin, has to end where the other track is.
        const [s, t] = [x.now.at(0), x.now.at(x.now.length)]; const turn = a.heading - s.heading; const [cos, sin] = [Math.cos(turn), Math.sin(turn)]; const [dx, dy] = [t.x - s.x, t.y - s.y];
        if (Math.hypot(a.x + dx * cos - dy * sin - b.x, a.y + dx * sin + dy * cos - b.y) > NEAR || Math.abs(Math.sin((t.heading + turn - b.heading) / 2)) > 1e-3) return no('turnout.tracks', spans.get(main).middle);
        if (Math.hypot(a.x - s.x, a.y - s.y) < 2 * LEAST && Math.hypot(b.x - t.x, b.y - t.y) < NEAR && Math.abs(Math.sin(turn / 2)) < 1e-3 && Math.abs(a.z - s.z) < 2 * LEAST && Math.abs(b.z - t.z) < 2 * LEAST) continue;
        if (x.draft.vertical.length !== 1 || x.draft.vertical[0].type !== 'gradient') return no('turnout.tracks', spans.get(main).middle);
        steps.push({ id: x.ref, name: null, description: null, start: [tidy(a.x), tidy(a.y)], direction: tidy(Math.atan2(Math.sin(a.heading), Math.cos(a.heading)) * 180 / Math.PI, 9), horizontal: null, start_height: tidy(a.z), vertical: [{ type: 'gradient', length: null, start_gradient: tidy((b.z - a.z) / x.now.length, 9), end_gradient: null }], cant: null, rail_head_distance: null });
      }
      return steps.length ? { main, args: steps[0], more: steps.slice(1) } : null;
    }
    return { off };
  });
})();
