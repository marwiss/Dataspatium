// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Måttsätt vägg (P-907), one of ui/bearbeta/build-tools' tools: a click on a wall dimensions the whole of it, as two dimensions of the
 * model (create_dimension) along its outer side: nearest the wall one through the sides of its openings, and outside that its full
 * length, or on request the length of the whole side of the building over its corners (G394). Several walls marked are dimensioned together, as one change. The sizes are the wall's body's, as data/ifc-step reads it, so
 * a wall that steps not previewed yet make or change is refused until the preview has it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/wall-dims-tool', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6;
    const isWall = (/** @type {any} */ x) => /^IfcWall/i.test(String(x && x.type || ''));
    /** Two points of a chain nearer each other than this are one (the core wants 1 mm). */
    const NEAR = 0.002;
    /** The most points of a dimension (create_dimension). */
    const MOST = 100;
    /** How far out from the wall's side it is looked for a room or a floor, in metres. */
    const BESIDE = 0.3;
    /** Where along the wall it is looked, in shares of its length. */
    const ALONG = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

    /** Whether a point lies in a ring. @param {number[]} p @param {number[][]} ring */
    function inside(p, ring) {
      let is = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i], ring[j]];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) is = !is;
      }
      return is;
    }
    /** Whether a ray from p along u meets the stretch from a to b. @param {number[]} p @param {number[]} u @param {number[]} a @param {number[]} b */
    function meets(p, u, a, b) {
      const d = [b[0] - a[0], b[1] - a[1]]; const w = [a[0] - p[0], a[1] - p[1]]; const det = d[0] * u[1] - d[1] * u[0];
      if (Math.abs(det) < 1e-12) return false;
      const far = (d[0] * w[1] - d[1] * w[0]) / det; const k = (u[0] * w[1] - u[1] * w[0]) / det;
      return far > 1e-6 && k >= 0 && k <= 1;
    }

    /**
     * A wall of the storey's plan as it is dimensioned: its line and the way across it, how far its body reaches along and across it,
     * and its openings along it. @param {any} plan data/ifc-step's @param {any} id its STEP id or its GlobalId
     * @returns {any} `no` why it is not: nowall, noline, curved
     */
    function read(plan, id) {
      const is = (/** @type {any} */ x) => String(x.id) === String(id) || (x.guid && x.guid === id);
      const axis = plan.axes.find((/** @type {any} */ x) => isWall(x) && is(x)); const body = plan.outlines.find((/** @type {any} */ x) => isWall(x) && is(x));
      if (!axis) return { no: body ? 'noline' : 'nowall', name: (body && body.name) || '' };
      const pts = axis.pts; const a = pts[0]; const b = pts[pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const name = axis.name || '';
      if (axis.bent || axis.arc || (l > 0 && pts.some((/** @type {number[]} */ p) => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l > 0.001))) return { no: 'curved', name };
      if (!(l > NEAR)) return { no: 'noline', name };
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const n = [-u[1], u[0]];
      const on = (/** @type {number[]} */ p, /** @type {number[]} */ v) => (p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1];
      const span = (/** @type {number[][]} */ ring, /** @type {number[]} */ v) => { const k = ring.map((p) => on(p, v)); return [Math.min(...k), Math.max(...k)]; };
      const ring = body ? body.rings.flat() : pts;
      const along = span(ring, u); const across = span(ring, n);
      const holes = (plan.voids || []).filter((/** @type {any} */ v) => String(v.wall) === String(axis.id)).map((/** @type {any} */ v) => span(v.ring, u))
        .map((/** @type {number[]} */ v) => [Math.max(along[0], v[0]), Math.min(along[1], v[1])]).filter((/** @type {number[]} */ v) => v[1] - v[0] > NEAR);
      return { no: '', id: axis.id, guid: axis.guid, name, a, u, n, along, across, holes };
    }

    /**
     * The way across the wall to its outer side: 1 along its normal, -1 the other way. A side with a room, or else a floor, along it is
     * inside; else the outer side is the one that fewer other walls stand before, and last the one away from the middle of the storey.
     * @param {any} plan @param {any} wall read's
     */
    function outerOf(plan, wall) {
      const at = (/** @type {number} */ k, /** @type {number} */ d) => [wall.a[0] + wall.u[0] * k + wall.n[0] * d, wall.a[1] + wall.u[1] * k + wall.n[1] * d];
      const places = ALONG.map((x) => wall.along[0] + (wall.along[1] - wall.along[0]) * x);
      const sides = /** @type {Array<[number, number]>} */ ([[1, wall.across[1]], [-1, wall.across[0]]]);
      const found = (/** @type {(p: number[], u: number[]) => boolean} */ test, /** @type {number} */ out) => sides.map(([way, face]) => places.filter((k) => test(at(k, face + way * out), [wall.n[0] * way, wall.n[1] * way])).length);
      const over = (/** @type {RegExp} */ type) => { const rings = plan.outlines.filter((/** @type {any} */ x) => type.test(x.type)).map((/** @type {any} */ x) => x.rings[0]).filter(Boolean); return (/** @type {number[]} */ p) => rings.some((/** @type {number[][]} */ r) => inside(p, r)); };
      const others = plan.axes.filter((/** @type {any} */ x) => isWall(x) && x.id !== wall.id).flatMap((/** @type {any} */ x) => x.pts.slice(1).map((/** @type {number[]} */ p, /** @type {number} */ i) => [x.pts[i], p]));
      for (const [test, out] of /** @type {Array<[any, number]>} */ ([[over(/^IfcSpace$/i), BESIDE], [over(/^IfcSlab/i), BESIDE], [(/** @type {number[]} */ p, /** @type {number[]} */ u) => others.some((/** @type {number[][]} */ x) => meets(p, u, x[0], x[1])), 0]])) {
        const [left, right] = found(test, out);
        if (Math.abs(left - right) * 2 >= places.length) return left < right ? 1 : -1;
      }
      const all = plan.outlines.flatMap((/** @type {any} */ x) => x.rings.flat()).concat(plan.axes.flatMap((/** @type {any} */ x) => x.pts));
      const mid = [0, 1].map((i) => (Math.min(...all.map((/** @type {number[]} */ p) => p[i])) + Math.max(...all.map((/** @type {number[]} */ p) => p[i]))) / 2);
      const off = (mid[0] - wall.a[0]) * wall.n[0] + (mid[1] - wall.a[1]) * wall.n[1] - (wall.across[0] + wall.across[1]) / 2;
      // A wall alone in the middle has no outer side: below it or to its left, where a drawing has its sizes.
      return Math.abs(off) > 0.01 ? (off < 0 ? 1 : -1) : wall.n[1] < -1e-6 || (Math.abs(wall.n[1]) <= 1e-6 && wall.n[0] < 0) ? 1 : -1;
    }

    /**
     * How far the side of the building that a wall stands in reaches along the wall: with the walls that meet its ends square or go on in
     * its line, the corners' whole thickness. @param {any} plan @param {any} wall read's @returns {[number, number]}
     */
    function sideOf(plan, wall) {
      let [from, to] = wall.along; const left = plan.axes.filter((/** @type {any} */ x) => isWall(x) && x.id !== wall.id).map((/** @type {any} */ x) => read(plan, x.id)).filter((/** @type {any} */ x) => !x.no)
        .filter((/** @type {any} */ x) => { const k = Math.abs(x.u[0] * wall.u[0] + x.u[1] * wall.u[1]); return k < 0.01 || k > 0.9999; }).map((/** @type {any} */ x) => {
          const corners = x.along.flatMap((/** @type {number} */ k) => x.across.map((/** @type {number} */ d) => [x.a[0] + x.u[0] * k + x.n[0] * d - wall.a[0], x.a[1] + x.u[1] * k + x.n[1] * d - wall.a[1]]));
          const on = (/** @type {number[]} */ v) => { const got = corners.map((/** @type {number[]} */ p) => p[0] * v[0] + p[1] * v[1]); return [Math.min(...got), Math.max(...got)]; }; return { along: on(wall.u), across: on(wall.n) };
        }).filter((/** @type {any} */ x) => Math.min(x.across[1], wall.across[1]) - Math.max(x.across[0], wall.across[0]) > 0.01);
      for (let more = true; more;) {
        more = false;
        for (const x of left) if (x.along[0] <= to + 0.01 && x.along[1] >= from - 0.01 && (x.along[0] < from - 1e-6 || x.along[1] > to + 1e-6)) { from = Math.min(from, x.along[0]); to = Math.max(to, x.along[1]); more = true; }
      }
      return [from, to];
    }
    /**
     * A wall's chains in the storey's plane, the one nearest the wall first: through its openings' sides, when it has any, and its full
     * length. @param {any} plan @param {any} wall read's @param {{side: string, gap: number, step: number, reach?: string}} o reach: 'side' for the whole side of the building @returns {Array<{key: string, pts: number[][], face: number[][]}>} face: its ends at the wall's side
     */
    function chainsOf(plan, wall, o) {
      const way = outerOf(plan, wall) * (o.side === 'inner' ? -1 : 1); const face = way > 0 ? wall.across[1] : wall.across[0];
      const at = (/** @type {number} */ k, /** @type {number} */ d) => { const f = face + way * d; return [tidy(wall.a[0] + wall.u[0] * k + wall.n[0] * f), tidy(wall.a[1] + wall.u[1] * k + wall.n[1] * f)]; };
      const [from, to] = wall.along; const cuts = [from];
      for (const k of wall.holes.flat().sort((/** @type {number} */ x, /** @type {number} */ y) => x - y)) if (k - cuts[cuts.length - 1] > NEAR && to - k > NEAR) cuts.push(k);
      cuts.push(to);
      const out = [];
      if (cuts.length > 2) out.push({ key: 'openings', pts: cuts.map((k) => at(k, o.gap)), face: [] });
      const ends = o.reach === 'side' ? sideOf(plan, wall) : [from, to];
      out.push({ key: o.reach === 'side' ? 'side' : 'length', pts: ends.map((k) => at(k, o.gap + (out.length ? o.step : 0))), face: ends.map((k) => at(k, 0)) });
      return out;
    }

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const o = { side: 'outer', reach: 'wall', gap: 1, step: 0.7 };
      const planNow = () => { const got = kit.options.planOf && kit.storey() ? kit.options.planOf(kit.keyOf(kit.storey())) : null; return got && kit.inPlane ? kit.inPlane(got) : got; };
      /** The walls marked on the storey. @param {any} plan */
      const marked = (plan) => (kit.options.marked ? kit.options.marked() || [] : []).filter((/** @type {any} */ id) => read(plan, id).no !== 'nowall');
      /** Whether a step not in the plan read makes or changes the wall. @param {any} wall */
      const waits = (wall) => (kit.options.pending ? kit.options.pending() || [] : []).some((/** @type {any} */ op) => op && op.tool !== 'create_dimension' && ['id', 'ids', 'wall_id', 'wall_ids', 'to'].some((key) => [].concat(op[key] === undefined || op[key] === null ? [] : op[key]).some((x) => String(x) === String(wall.id) || String(x) === String(wall.guid))));
      const world = (/** @type {number[]} */ p) => kit.toModel(p.concat([0])).map(tidy);
      const same = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) => a.length === b.length && a.every((p, i) => Math.hypot(...p.map((v, k) => v - (Number(b[i][k]) || 0))) < NEAR);
      const why = (/** @type {string} */ no, /** @type {any} */ wall) => t('walldims.err.' + no, { wall: wall.name || t('walldims.thewall') });

      /** The dimensions of these walls as one change; those that cannot be dimensioned are said, and the others are. @param {any} plan @param {any[]} ids */
      function dimension(plan, ids) {
        const steps = []; const left = []; const sides = /** @type {number[][][]} */ ([]);
        const there = (plan.dimensions || []).map((/** @type {any} */ x) => x.world).concat((kit.options.ops ? kit.options.ops() || [] : []).filter((/** @type {any} */ x) => x.tool === 'create_dimension').map((/** @type {any} */ x) => x.points)).filter(Array.isArray);
        for (const id of ids) {
          const wall = read(plan, id); const no = wall.no || (waits(wall) ? 'waits' : wall.holes.length * 2 + 2 > MOST ? 'many' : '');
          if (no) { left.push(why(no, wall)); continue; }
          // Two walls in the same side of the building give that side's length once.
          const all = chainsOf(plan, wall, o); const twice = all.filter((x) => x.key === 'side' && sides.some((y) => same(x.face, y) || same(x.face, y.slice().reverse()))); sides.push(...all.filter((x) => x.key === 'side').map((x) => x.face));
          const chains = all.filter((x) => !twice.includes(x)).map((x) => ({ key: x.key, points: x.pts.map(world) })).filter((x) => !there.some((/** @type {any} */ y) => same(x.points, y)));
          if (!chains.length && twice.length) continue;
          if (!chains.length) { left.push(why('same', wall)); continue; }
          for (const x of chains) steps.push({ tool: 'create_dimension', args: { container: kit.storeyArg(), points: x.points, name: t('walldims.name.' + x.key, { wall: wall.name || t('walldims.wall') }), description: null } });
        }
        if (steps.length && !kit.addAll(steps)) return;
        if (left.length) s.error = left.slice(0, 3).join(' ') + (left.length > 3 ? ' ' + t('walldims.err.more', { n: left.length - 3 }) : '');
      }
      /** A click on a wall: it, or all the marked when it is one of them. @param {any} view @param {number} x @param {number} y */
      function click(view, x, y) {
        s.error = '';
        const plan = planNow();
        if (!plan) { s.error = t('walldims.err.plan'); return; }
        const id = view && view.pickAt ? view.pickAt(x, y, (/** @type {any} */ type) => isWall({ type })) : null;
        if (!id) { const made = view && view.draftAt ? view.draftAt(x, y) : null; s.error = made ? why('waits', {}) : why('nowall', {}); return; }
        const all = marked(plan); const mine = read(plan, id);
        const one = (/** @type {any} */ m) => String(m) === String(id) || String(m) === String(mine.id) || (mine.guid && m === mine.guid);
        dimension(plan, all.length > 1 && all.some(one) ? all : [id]);
      }

      /** The dimensions laid that the view does not show yet, with their lengths. */
      function sketch() {
        return (kit.options.pending ? kit.options.pending() || [] : []).filter((/** @type {any} */ x) => x.tool === 'create_dimension' && x.container === kit.storeyArg()).flatMap((/** @type {any} */ x) => {
          const pts = x.points.map((/** @type {number[]} */ p) => kit.inStorey(p));
          return pts.slice(1).map((/** @type {number[]} */ q, /** @type {number} */ i) => ({ pts: [pts[i], q], at: [(pts[i][0] + q[0]) / 2, (pts[i][1] + q[1]) / 2], label: t('model.edit.measure.dim', { value: i18n.formatNumber(Math.round(Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]) * 1000) / 1000) }) }));
        });
      }
      const num = (/** @type {'gap'|'step'} */ key) => kit.num(t('walldims.' + key), o[key], { title: t(`walldims.${key}.tip`), 'data-model-tools-build': 'walldims.' + key, step: '0.1' }, (/** @type {number} */ v) => { o[key] = v; });
      function fields() {
        const plan = planNow(); const n = plan ? marked(plan).length : 0;
        return [basic.select(t('walldims.side'), ['outer', 'inner'].map((v) => ({ value: v, label: t('walldims.side.' + v) })), o.side, (/** @type {string} */ v) => { o.side = v; kit.render(); }, { inline: '', title: t('walldims.side.tip'), 'data-model-tools-build': 'walldims.side' }),
          basic.select(t('walldims.reach'), ['wall', 'side'].map((v) => ({ value: v, label: t('walldims.reach.' + v) })), o.reach, (/** @type {string} */ v) => { o.reach = v; kit.render(); }, { inline: '', title: t('walldims.reach.tip'), 'data-model-tools-build': 'walldims.reach' }),
          num('gap'), num('step'),
          n ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('walldims.marked', { n }), icon: 'plus', size: 'sm', title: t('walldims.marked.tip'), 'data-model-tools-build': 'walldims.marked', onClick: () => { s.error = ''; const now = planNow(); if (now) dimension(now, marked(now)); kit.render(); } })) : null].filter(Boolean);
      }
      return { state: o, click, sketch, fields, place: () => {}, step: () => 'model.edit.walldims.pick', choices: () => [t('walldims.side.' + o.side)] };
    }
    return { read, sideOf, outerOf, chainsOf, create };
  });
})();
