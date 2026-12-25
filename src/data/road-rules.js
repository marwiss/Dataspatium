// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The line of a road held against the road authority's figures for its reference speed (P-1941). The figures come from the register of
 * rule sets (data/rulesets, subject `road`), each with the number of its requirement, so that a result names what it rests on.
 *
 * A figure is a pair: what is asked of a new road, and the lower one that holds when a road is rebuilt or, for the transition curves,
 * only with the client's approval. A measure between the two is `ask`, never passed. A speed without a figure is `none`, never passed
 * either. Radii in metres, gradients as ratios, the sign of a gradient along the line. Pure functions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-rules', [], () => {
    /** The checks of a line, with the requirement each rests on by the figures' name. */
    const CHECKS = [{ id: 'G01', severity: 'major' }, { id: 'G02', severity: 'major' }, { id: 'G03', severity: 'major' }, { id: 'G04', severity: 'minor' }, { id: 'G05', severity: 'minor' }, { id: 'G06', severity: 'major' }, { id: 'G07', severity: 'major' }, { id: 'G08', severity: 'major' }];
    const SPEEDS = [30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
    /** What a number read of a file may be off by and still count as the figure itself. */
    const NEAR = 1e-6;
    /** Whether a road's plan may have an element of a kind: straight, circular arc and clothoid. */
    const KINDS = ['LINE', 'CIRCULARARC', 'CLOTHOID'];

    /** @typedef {{vr: number, work: 'new'|'rebuilt', tilted: boolean, long: boolean, lit: boolean, bus: boolean}} Choices tilted: the curves have superelevation; long: a crest must give sight over its whole length; lit: the road has lighting; bus: a bus decides the crest */
    /**
     * How a measure stands to a pair of figures. @param {number} value @param {Array<number|null>|null|undefined} pair [asked, lower] @param {boolean} [low] the lower figure is enough by itself @param {boolean} [most] the figures are the most and not the least
     * @returns {'ok'|'ask'|'fail'|'none'}
     */
    function stands(value, pair, low = false, most = false) {
      if (!pair || typeof pair[0] !== 'number') return 'none';
      const meets = (/** @type {number} */ limit) => (most ? value <= limit + NEAR * Math.abs(limit) : value >= limit - NEAR * Math.abs(limit)); const lower = typeof pair[1] === 'number' ? pair[1] : pair[0];
      return meets(pair[0]) ? 'ok' : meets(lower) ? (low ? 'ok' : 'ask') : 'fail';
    }
    /** The figures of a kind for a speed, where 30 and 40 share a row in some of the tables. @param {any} rules @param {string} kind @param {number} vr @returns {any} */
    const rowOf = (rules, kind, vr) => { const x = rules[kind]; return x && x.by ? x.by[vr] || null : null; };

    /**
     * Try a line. @param {{plan: any[], profile: any[], station: (d: number) => number}} line data/alignment's @param {any} rules the set's `line` @param {Choices} o
     * @returns {Array<{check: string, at: number, station: number, kind: string, value: number, asked: number|null, lower: number|null, state: 'ok'|'ask'|'fail'|'none', rule: string, most?: boolean}>} a row for each measure tried
     */
    function tryLine(line, rules, o) {
      const out = /** @type {any[]} */ ([]); const rebuilt = o.work === 'rebuilt';
      const say = (/** @type {string} */ check, /** @type {number} */ at, /** @type {string} */ kind, /** @type {number} */ value, /** @type {any} */ pair, /** @type {string} */ rule, more = /** @type {{low?: boolean, most?: boolean, state?: string}} */ ({})) => out.push(Object.assign({ check, at, station: line.station(at), kind, value,
        asked: pair && typeof pair[0] === 'number' ? pair[0] : null, lower: pair && typeof pair[1] === 'number' && pair[1] !== pair[0] ? pair[1] : null, state: more.state || stands(value, pair, more.low, more.most), rule }, more.most ? { most: true } : {}));
      const arc = (/** @type {any} */ g) => g.type === 'CIRCULARARC' && Math.abs(g.k0) > 1e-9; const level = o.tilted ? 'tilted' : 'level';
      line.plan.forEach((g, i) => {
        const before = line.plan[i - 1];
        if (!KINDS.includes(g.type)) say('G05', g.from, g.type, 0, null, rules.kinds.rule, { state: 'fail' });
        if (arc(g)) say('G01', g.from, 'radius.' + level, 1 / Math.abs(g.k0), rowOf(rules, level, o.vr), rules[level].rule, { low: rebuilt });
        if (g.type === 'CLOTHOID' && Math.abs(g.k1 - g.k0) > 1e-12) say('G03', g.from, 'clothoid', Math.sqrt(g.length / Math.abs(g.k1 - g.k0)), rowOf(rules, 'clothoid', o.vr), rules.clothoid.rule);
        if (!before) return;
        // Where the curvature jumps there is no transition curve; the jump is the curvature of the radius the driver meets.
        const jump = Math.abs(g.k0 - before.k1);
        if (jump > 1e-9) say('G02', g.from, 'jump', 1 / jump, rowOf(rules, 'transition', o.vr), rules.transition.rule);
        if (!arc(g) || !arc(before) || jump <= 1e-9) return;
        const [small, large] = [1 / Math.abs(g.k0), 1 / Math.abs(before.k1)].sort((x, y) => x - y);
        if (g.k0 * before.k1 < 0) say('G04', g.from, 'reverse', small, [rules.reverse.radius], rules.reverse.rule); else {
          const step = rules.compound.steps.find((/** @type {any} */ s) => small > s.over || (s.over === 500 && small >= 500)); say('G04', g.from, 'compound', large / small, [step.most], rules.compound.rule, { most: true });
        }
      });
      for (const v of line.profile) {
        const steepest = Math.max(Math.abs(v.g0), Math.abs(v.g1)); say('G08', v.from, 'grade', steepest, rules.grade.most, rules.grade.rule, { low: rebuilt, most: true });
        const turn = v.g1 - v.g0; if (Math.abs(turn) <= 1e-9) continue; const radius = v.length / Math.abs(turn); const crest = turn < 0;
        const bus = crest && o.bus && o.long ? rules.bus.by[o.vr] : null; const kind = crest ? (bus ? 'crest.bus' : o.long ? 'crest.long' : 'crest.short') : o.lit ? 'sag.lit' : 'sag.dark'; const table = crest ? (o.long ? 'crestLong' : 'crestShort') : o.lit ? 'sagLit' : 'sagDark';
        say(crest ? 'G06' : 'G07', v.from, kind, radius, bus ? [bus] : rowOf(rules, table, o.vr), rules[table].rule, { low: rebuilt });
      }
      return out;
    }
    return { CHECKS, SPEEDS, KINDS, stands, tryLine };
  });
})();
