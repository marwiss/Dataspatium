// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The line report (P-1937): the elements of a model's lines (IfcAlignment) in plan, profile and cant, one after another with where
 * they begin and end, and how well each meets the one before it: the gap, the break in direction or gradient and the step in cant.
 * Where the file has the drawn curve too (IfcCompositeCurve, IfcGradientCurve, IfcSegmentedReferenceCurve), each of its segments is held against
 * the element it draws: for a cant the middle of the track is lifted by the mean of the rails and leans by their difference over the gauge (P-2146). The limits are the app's own and stand in the report. Lengths in metres, angles in radians; nothing is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/line-report', ['data/alignment', 'data/road-reading', 'data/ifc-step', 'data/datasets', 'analysis/model-health'], (alignment, reading, ifcStep, datasets, health) => {
    const CHECKS = [{ id: 'L01', severity: 'major' }, { id: 'L02', severity: 'major' }, { id: 'L03', severity: 'major' }, { id: 'L04', severity: 'minor' }, { id: 'L05', severity: 'minor' }, { id: 'L06', severity: 'minor' }, { id: 'L07', severity: 'major' }];
    /** Radians of a gon, in which angles are told in road work. */
    const GON = Math.PI / 200;
    /** From when a joint is a fault: metres and gon, the app's own values, which the person can change. */
    const LIMITS = { gap: 0.001, angle: 0.01 };
    const turned = (/** @type {number} */ d) => Math.atan2(Math.sin(d), Math.cos(d));

    /**
     * One line's elements, joints and faults. @param {any} a an alignment of data/ifc-details @param {any} line data/alignment lineOf
     * @param {{plan: any[]|null, profile: any[]|null, cant?: any[]|null}|null} drawn the drawn curve's segments, data/ifc-details `drawn` @param {{gap: number, angle: number}} limits metres and gon
     */
    function reportOf(a, line, drawn, limits) {
      const elements = /** @type {any[]} */ ([]); const joints = /** @type {any[]} */ ([]); const finds = /** @type {any[]} */ ([]); const angle = limits.angle * GON;
      const find = (/** @type {string} */ check, /** @type {number} */ at, /** @type {any} */ said) => finds.push({ check, distance: at, station: line.station(at), ...said });
      const joint = (/** @type {string} */ part, /** @type {number} */ no, /** @type {number} */ at, /** @type {any} */ said) => joints.push({ part, no, distance: at, station: line.station(at), gap: null, turn: null, step: null, ...said });
      const element = (/** @type {any} */ e) => elements.push({ ...e, begins: line.station(e.from), ends: line.station(e.from + e.length) });
      // The plan of a profile of its own along another alignment's line is told with that alignment.
      if (!a.shared) line.plan.forEach((/** @type {any} */ g, /** @type {number} */ i) => {
        const end = alignment.inPlan(g, g.length); const before = line.plan[i - 1];
        element({ part: 'plan', no: i + 1, type: g.type, from: g.from, length: g.length, start: g.k0 ? 1 / g.k0 : null, end: g.k1 ? 1 / g.k1 : null, turn: end.heading - g.direction });
        if (!before) return;
        const e = alignment.inPlan(before, before.length); const gap = Math.hypot(e.x - g.x, e.y - g.y); const turn = turned(g.direction - e.heading);
        joint('plan', i + 1, g.from, { gap, turn }); if (gap > limits.gap) find('L01', g.from, { size: gap }); if (Math.abs(turn) > angle) find('L02', g.from, { turn });
      });
      /** Whether two elements follow on each other along the line; the heights at a hole's ends say nothing of a step. */
      const meet = (/** @type {any} */ b, /** @type {any} */ v) => Math.abs(v.from - b.from - b.length) <= limits.gap;
      const follow = (/** @type {string} */ part, /** @type {any[]} */ list) => {
        const past = (/** @type {number} */ d) => Math.abs(d) > limits.gap;
        list.forEach((v, i) => { const b = list[i - 1]; if (b && past(v.from - b.from - b.length)) find('L05', v.from, { part, size: v.from - b.from - b.length }); });
        if (list.length && past(list[0].from)) find('L05', 0, { part, size: list[0].from, end: 'start' });
        const last = list[list.length - 1]; if (last && past(line.length - last.from - last.length)) find('L05', line.length, { part, size: line.length - last.from - last.length, end: 'end' });
      };
      line.profile.forEach((/** @type {any} */ v, /** @type {number} */ i) => {
        element({ part: 'profile', no: i + 1, type: v.type, from: v.from, length: v.length, start: v.g0, end: v.g1, height: v.height }); const b = line.profile[i - 1]; if (!b || !meet(b, v)) return;
        const e = alignment.inProfile(b, b.length); const step = v.height - e.height; const turn = Math.atan(v.g0) - Math.atan(e.gradient);
        joint('profile', i + 1, v.from, { step, turn }); if (Math.abs(step) > limits.gap) find('L03', v.from, { size: step }); if (Math.abs(turn) > angle) find('L04', v.from, { turn, grade: v.g0 - e.gradient });
      });
      line.cants.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
        element({ part: 'cant', no: i + 1, type: c.type, from: c.from, length: c.length, start: c.right0 - c.left0, end: c.right1 - c.left1 }); const b = line.cants[i - 1]; if (!b || !meet(b, c)) return;
        const [left, right] = [c.left0 - b.left1, c.right0 - b.right1]; const step = Math.abs(left) > Math.abs(right) ? left : right; joint('cant', i + 1, c.from, { step }); if (Math.abs(step) > limits.gap) find('L06', c.from, { size: step });
      });
      follow('profile', line.profile); follow('cant', line.cants);
      // The drawn curve ends with a segment without length, where the last element ends; some programs end the elements so too, with a micron.
      const real = (/** @type {any[]|null} */ list) => (list || []).filter((s) => s.length === null || Math.abs(s.length) > 1e-5);
      const against = (/** @type {string} */ part, /** @type {any[]} */ all, /** @type {any[]|null} */ list, /** @type {(g: any) => number[]} */ place) => {
        const mine = real(all); if (!list || !mine.length) return false;
        const theirs = real(list); if (theirs.length !== mine.length) { find('L07', 0, { part, count: theirs.length, of: mine.length }); return true; }
        mine.forEach((g, i) => { const [x, y, d] = place(g); const s = theirs[i]; const size = Math.hypot(s.x - x, s.y - y); const turn = turned(s.direction - d); if (size > limits.gap || Math.abs(turn) > angle) find('L07', g.from, { part, size, turn }); });
        if (part === 'plan') mine.forEach((g, i) => { if (theirs[i].length === null) return; const more = Math.abs(theirs[i].length) - g.length; if (Math.abs(more) > limits.gap) find('L07', g.from, { part, longer: more }); });
        return true;
      };
      const tried = { plan: !!a.shared || against('plan', line.plan, drawn && drawn.plan, (g) => [g.x, g.y, g.direction]), profile: !line.profile.length || against('profile', line.profile, drawn && drawn.profile, (v) => [v.from, v.height, Math.atan(v.g0)]) };
      const canted = (drawn && drawn.cant && real(drawn.cant)) || null;
      if (canted && line.cants.length) {
        const mine = real(line.cants); if (canted.length !== mine.length) find('L07', 0, { part: 'cant', count: canted.length, of: mine.length });
        else mine.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
          const s = canted[i]; const lean = a.gauge ? Math.asin(Math.max(-1, Math.min(1, (c.right0 - c.left0) / a.gauge))) : null;
          // A segment whose up lies along the sleeper is no cant of that size: it is said by itself.
          if (Math.abs(s.lean) > Math.PI / 4) { find('L07', c.from, { part: 'cant', aside: s.lean }); return; }
          const off = [s.x - c.from, s.y - (c.left0 + c.right0) / 2, lean === null ? 0 : (Math.sin(s.lean) - Math.sin(lean)) * a.gauge].reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0); if (Math.abs(off) > limits.gap) find('L07', c.from, { part: 'cant', size: off });
        });
      }
      const most = (/** @type {string} */ part, /** @type {string} */ key) => joints.filter((j) => j.part === part && j[key] !== null).reduce((v, j) => Math.max(v, Math.abs(j[key])), 0);
      return { elements, joints, finds, drawn: tried.plan && tried.profile, canted: !line.cants.length || !!canted, length: line.length, from: line.station(0), to: line.station(line.length), gap: most('plan', 'gap'), turn: most('plan', 'turn'), step: most('profile', 'step') };
    }

    /** Whether a model has lines. @param {any} ds */
    const offered = (ds) => !!(ds && ds.model && (ds.model.types || []).some((/** @type {any} */ x) => x && x.name === 'IfcAlignment' && x.count > 0));
    const EXAMPLES = 20;
    /** The report of all of a model's lines, as analysis/model-health `run` with `lines`, `limits` and `unread`. @param {string} modelId @param {{gap?: number, angle?: number}} [o] metres and gon */
    async function run(modelId, o = {}) {
      const t0 = performance.now(); const limits = { gap: Number(o.gap) > 0 ? Number(o.gap) : LIMITS.gap, angle: Number(o.angle) > 0 ? Number(o.angle) : LIMITS.angle };
      const ds = await datasets.get(modelId); const src = await reading.sourceOf(modelId); const all = await reading.linesOf(src); if (!all.length) throw new Error(D.t('road.report.err.none'));
      const drawn = new Map((await ifcStep.details('drawn', src.key, src.bytes)).drawn.map((/** @type {any} */ x) => [x.id, x]));
      // A road's edge lies at distances from its line and has no elements of its own: it is no line left untried (G750).
      const untried = all.filter((x) => !x.line && !x.a.edge); const lines = all.filter((x) => x.line).map((x) => Object.assign({ id: x.id, guid: x.guid, name: x.name, shared: x.a.shared || '' }, reportOf(x.a, x.line, /** @type {any} */ (drawn.get(x.id)) || null, limits)));
      const unread = untried.map((x) => ({ name: x.name, key: 'plan', checks: CHECKS.map((c) => c.id) })).concat(lines.filter((x) => !x.drawn).map((x) => ({ name: x.name, key: 'drawn', checks: ['L07'] })), lines.filter((x) => x.drawn && !x.canted).map((x) => ({ name: x.name, key: 'cant', checks: ['L07'] })));
      const checks = Object.fromEntries(CHECKS.map((c) => {
        const found = lines.flatMap((x) => x.finds.filter((f) => f.check === c.id).map((f) => Object.assign({ id: x.id, guid: x.guid, typ: '', namn: x.name }, f)));
        return [c.id, { count: found.length, ids: Array.from(new Set(found.map((f) => f.id))), examples: found.slice(0, EXAMPLES) }];
      }));
      const out = health.resultOf({ checks }, { datasetId: modelId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
      // A check is untried when no line could take it; the lines that could not stand by their names in `unread`.
      for (const c of out.checks) if (c.status === 'pass' && !lines.some((x) => c.id !== 'L07' || x.drawn)) c.status = 'unread';
      return Object.assign(out, { limits, unread, lines });
    }

    const round = (/** @type {any} */ v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
    const col = (/** @type {string} */ key, type = 'number') => ({ name: D.t('road.report.col.' + key), type });
    /** Every element as a row. @param {any} r run's @param {(station: number) => string} station @param {(type: string) => string} label */
    function elementsOf(r, station, label) {
      return { columns: [col('line', 'text'), col('part', 'text'), col('no'), col('type', 'text'), col('from', 'text'), col('to', 'text'), col('distance'), col('length'), col('radius0'), col('radius1'), col('grade0'), col('grade1'), col('height'), col('cant0'), col('cant1')],
        rows: r.lines.flatMap((/** @type {any} */ x) => x.elements.map((/** @type {any} */ e) => { const at = (/** @type {string} */ part, /** @type {any} */ v, k = 1, d = 3) => (e.part === part && v !== null ? round(v * k, d) : null);
          return [x.name, D.t('road.report.part.' + e.part), e.no, label(e.type), station(e.begins), station(e.ends), round(e.from), round(e.length), at('plan', e.start), at('plan', e.end), at('profile', e.start, 100, 4), at('profile', e.end, 100, 4), at('profile', e.height), at('cant', e.start, 1000, 1), at('cant', e.end, 1000, 1)]; })) };
    }
    /** Every joint as a row, with whether it is within the limits. @param {any} r @param {(station: number) => string} station */
    function jointsOf(r, station) {
      return { columns: [col('line', 'text'), col('part', 'text'), col('no'), col('station', 'text'), col('distance'), col('gap'), col('turn'), col('step'), col('within', 'text')],
        rows: r.lines.flatMap((/** @type {any} */ x) => x.joints.map((/** @type {any} */ j) => [x.name, D.t('road.report.part.' + j.part), j.no, station(j.station), round(j.distance), round(j.gap === null ? null : j.gap * 1000, 2), round(j.turn === null ? null : j.turn / GON, 4), round(j.step === null ? null : j.step * 1000, 2),
          D.t(Math.max(j.gap || 0, Math.abs(j.step || 0)) > r.limits.gap || Math.abs(j.turn || 0) > r.limits.angle * GON ? 'common.no' : 'common.yes')])) };
    }
    return { CHECKS, LIMITS, GON, offered, reportOf, run, elementsOf, jointsOf };
  });
})();
