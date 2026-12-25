// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The line of a track held against the railway authority's figures for its speed (P-1960): the superelevation, its deficiency and excess,
 * radii, ramps, transition curves, gradients and vertical curves. The figures come from the register of rule sets (data/rulesets, subject
 * `rail`), each with the number of its requirement.
 *
 * The superelevation at a place is the outer rail's height over the inner's in millimetres; the one in balance with the speed is
 * factor · V² / R, the deficiency is what is missing of it and the excess what is over. A figure is a pair as in data/road-rules: what is
 * normally asked, and the exceptional one, which needs a reason (`ask`). Lengths in metres, speeds in km/h. Pure functions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rail-rules', ['data/road-rules'], (roadRules) => {
    const CHECKS = [{ id: 'S01', severity: 'major' }, { id: 'S02', severity: 'major' }, { id: 'S03', severity: 'major' }, { id: 'S04', severity: 'major' }, { id: 'S05', severity: 'major' }, { id: 'S06', severity: 'major' }, { id: 'S07', severity: 'minor' }, { id: 'S08', severity: 'major' }, { id: 'S09', severity: 'minor' }, { id: 'S10', severity: 'major' }, { id: 'S11', severity: 'major' }, { id: 'S12', severity: 'minor' }];
    const CATEGORIES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    /** What a length or a height read of a file may be off by (m, mm). */
    const NEAR = { m: 0.001, mm: 0.05 };
    /** @typedef {{v: number, category: number, track: 'main'|'other'|'side', spike: boolean, work: 'new'|'old', traffic: 'freight'|'passenger'|'parking'}} Choices v: the speed; category: the trains' (1 to 10); track: the track trains normally run on, another main track or a side track; spike: the rails are held by spikes */

    /** The figure of a table [[up to this speed, figure], …] for a speed, null over the last. @param {Array<[number, any]>} steps @param {number} v */
    const stepOf = (steps, v) => { const s = steps.find((x) => v <= x[0]); return s ? s[1] : null; };
    /** The deficiency a category of trains may have at a speed, null without a figure. @param {any} rules @param {Choices} o */
    function deficiency(rules, o) {
      const row = stepOf(rules.deficiency.steps, o.v); const most = row ? row[o.category - 1] : null; if (typeof most !== 'number') return null;
      return o.spike ? Math.min(most, o.category <= 2 ? rules.deficiency.spike[0] : rules.deficiency.spike[1]) : most;
    }
    /** What a track's line has at a distance, seen from the side `d` belongs to: the curvature (1/m, left positive) and the right rail over the left (mm). @param {any} line @param {number} d @param {boolean} [after] the element that begins there, not the one that ends */
    function placeAt(line, d, after = true) {
      const holding = (/** @type {any[]} */ list) => list.find((x) => (after ? d >= x.from - 1e-9 && d < x.from + x.length - 1e-9 : d > x.from + 1e-9 && d <= x.from + x.length + 1e-9)) || null;
      const share = (/** @type {any} */ x) => Math.min(1, Math.max(0, (d - x.from) / x.length)); const g = holding(line.plan); const c = holding(line.cants);
      const over = (/** @type {number} */ s) => ((c.right0 + (c.right1 - c.right0) * s) - (c.left0 + (c.left1 - c.left0) * s)) * 1000;
      return { k: g ? g.k0 + (g.k1 - g.k0) * share(g) : 0, over: c ? over(share(c)) : 0 };
    }

    /**
     * Try a track's line. @param {{plan: any[], profile: any[], cants: any[], station: (d: number) => number}} line data/alignment's @param {any} rules the set's `track` @param {Choices} o
     * @returns {Array<{check: string, at: number, station: number, kind: string, value: number, asked: number|null, lower: number|null, state: 'ok'|'ask'|'fail'|'none', rule: string, most?: boolean}>} a row for each measure tried
     */
    function tryLine(line, rules, o) {
      const out = /** @type {any[]} */ ([]); const balance = rules.balance.factor * o.v * o.v;
      const say = (/** @type {string} */ check, /** @type {number} */ at, /** @type {string} */ kind, /** @type {number} */ value, /** @type {any} */ pair, /** @type {string} */ rule, more = /** @type {{most?: boolean, state?: string}} */ ({})) => out.push(Object.assign({ check, at, station: line.station(at), kind, value,
        asked: pair && typeof pair[0] === 'number' ? pair[0] : null, lower: pair && typeof pair[1] === 'number' && pair[1] !== pair[0] ? pair[1] : null, state: more.state || roadRules.stands(value, pair, false, more.most), rule }, more.most ? { most: true } : {}));
      const arc = (/** @type {any} */ g) => Math.abs(g.k0) > 1e-9 && Math.abs(g.k1 - g.k0) <= 1e-12; const bends = (/** @type {any} */ g) => Math.abs(g.k1 - g.k0) > 1e-12;
      /** The deficiency with its sign (mm), so that a change over a reverse curve counts whole. */
      const lack = (/** @type {{k: number, over: number}} */ p) => balance * p.k - p.over;
      const end = (/** @type {any} */ g) => g.from + g.length; const ramps = line.cants.map((c) => ({ from: c.from, length: c.length, type: c.type, change: Math.abs(((c.right1 - c.left1) - (c.right0 - c.left0)) * 1000) })).filter((c) => c.change > NEAR.mm);
      line.plan.forEach((g, i) => {
        const before = line.plan[i - 1]; const after = line.plan[i + 1];
        if (arc(g)) {
          const radius = 1 / Math.abs(g.k0); say('S01', g.from, 'radius', radius, [rules.radius.least], rules.radius.rule); if (radius > rules.radius.most) say('S01', g.from, 'radius', radius, [rules.radius.most], rules.radius.rule, { most: true });
          // The greatest and the least the curve has: at its ends and where the superelevation changes within it.
          const marks = [g.from, end(g)].concat(line.cants.flatMap((c) => [c.from, end(c)]).filter((d) => d > g.from && d < end(g)));
          const has = marks.flatMap((d) => [d > g.from ? placeAt(line, d, false) : null, d < end(g) ? placeAt(line, d) : null]).filter(Boolean).map((p) => /** @type {any} */ (p).over * Math.sign(g.k0));
          const [least, most] = [Math.min(...has), Math.max(...has)].map((x) => Math.round(x * 100) / 100); const wanted = balance / radius;
          const top = radius <= rules.applied.tight.radius ? Math.min(rules.applied.most, (radius - rules.applied.tight.less) / rules.applied.tight.by) : rules.applied.most;
          if (Math.abs(most) > NEAR.mm) {
            say('S02', g.from, 'applied', most, [top], rules.applied.rule, { most: true }); if (most > 0) say('S02', g.from, 'applied', most, [rules.applied.least], rules.applied.rule);
            if (Math.abs(most / rules.applied.step - Math.round(most / rules.applied.step)) * rules.applied.step > NEAR.mm) say('S02', g.from, 'step', most, null, rules.applied.rule, { state: 'fail' });
          }
          say('S03', g.from, 'deficiency', Math.max(0, wanted - least), [deficiency(rules, o)], rules.deficiency.rule, { most: true });
          say('S04', g.from, 'excess', Math.max(0, most - wanted), [rules.excess.most], rules.excess.rule, { most: true });
        }
        if (bends(g)) {
          if (g.type !== 'CLOTHOID') say('S07', g.from, 'element', 0, null, rules.transition.rule, { state: 'fail' });
          else if (Math.abs(g.length - Math.round(g.length)) > NEAR.m) say('S07', g.from, 'whole', g.length, null, rules.transition.rule, { state: 'fail' });
          const need = Math.abs(lack(placeAt(line, end(g), false)) - lack(placeAt(line, g.from))) * o.v * rules.length.qb[o.category - 1] / 1000;
          say('S06', g.from, 'curve', g.length, [need * rules.length.margin, need], rules.length.curveRule);
        }
        if (!before) return;
        const jump = Math.abs(g.k0 - before.k1); if (jump > 1e-9) say('S08', g.from, 'jump', balance * jump, [stepOf(rules.jump[o.track === 'main' ? 'main' : 'side'], o.v)], rules.jump.rule, { most: true });
        if (after && bends(before) && bends(after) && !bends(g)) say('S09', g.from, 'between', g.length, [o.work === 'new' ? Math.max(rules.between.least, o.v / rules.between.by) : rules.between.least], rules.between.rule);
      });
      for (const c of ramps) {
        const speed = c.change * o.v * rules.length.qa[o.category - 1] / 1000; const twist = c.change / rules.length.twist; say('S05', c.from, 'ramp', c.length, [Math.max(twist, speed * rules.length.margin), Math.max(twist, speed)], rules.length.rampRule);
        const curve = line.plan.find((g) => bends(g) && Math.abs(g.from - c.from) <= 0.01 && Math.abs(g.length - c.length) <= 0.01); say('S07', c.from, curve ? 'together' : 'apart', c.length, null, rules.transition.rule, { state: curve ? 'ok' : 'fail' });
      }
      line.profile.forEach((v, i) => {
        const before = line.profile[i - 1]; const turn = v.g1 - v.g0; say('S10', v.from, 'grade', Math.max(Math.abs(v.g0), Math.abs(v.g1)), rules.grade[o.traffic], rules.grade.rule, { most: true });
        if (before && Math.abs(v.g0 - before.g1) > 1e-9) say('S12', v.from, 'break', Math.abs(v.g0 - before.g1), [stepOf(rules.vertical.free, o.v)], rules.vertical.freeRule, { most: true });
        if (Math.abs(turn) <= 1e-9) return; const crest = turn < 0; const radius = v.length / Math.abs(turn); const over = ramps.some((c) => c.from < end(v) - 0.01 && end(c) > v.from + 0.01);
        const least = Math.max(rules.vertical[o.track === 'side' ? 'side' : 'main'][crest ? 0 : 1], over ? rules.vertical.ramp : 0); say('S11', v.from, crest ? 'crest' : 'sag', radius, rules.vertical.by.map((/** @type {number} */ f) => Math.max(f * o.v * o.v, least)), rules.vertical.rule);
        say('S12', v.from, 'vertical', v.length, [rules.vertical.length], rules.vertical.freeRule);
      });
      return out;
    }
    return { CHECKS, CATEGORIES, deficiency, placeAt, tryLine };
  });
})();
