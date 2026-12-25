// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Hörn och fogar's Rundat (P-973, P-1460): the two walls of each corner are cut back to where the arc begins, and a curved wall takes the
 * corner's place. It is made like the first wall (create_wall's like, catalogue 1.73.0), with its height, type or layers and properties,
 * and runs the way that wall runs, so that the layers lie on the same sides. An opening that would end up in the corner stops the step,
 * which then says the largest radius that clears it. What stands above or below with the same corner, a slab or the walls of the storeys
 * above, keeps its sharp one, and the tool offers to round it too: a slab's edge gets the arc (data/arc-outline).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/corner-round', ['ui/base', 'ui/basic', 'data/plan-lines', 'data/arc-outline'], (base, basic, planLines, outlines) => {
    const { h, t, i18n } = base;
    /** How near a corner on another storey stands to the walls', and how far a slab's edge may lie from their line. */
    const NEAR = 0.05; const BESIDE = 0.6; const LEVEL = 0.01;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 || 0;
    const less = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] - b[0], a[1] - b[1]];
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    /** How far a point lies from a stretch. @param {number[]} p @param {number[]} a @param {number[]} b */
    const offFrom = (p, a, b) => { const d = less(b, a); const l = d[0] * d[0] + d[1] * d[1]; const k = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0; return far(p, [a[0] + d[0] * k, a[1] + d[1] * k]); };
    const way = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const l = far(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const same = (/** @type {any} */ x, /** @type {any} */ id) => String(x.id) === String(id) || (!!x.guid && x.guid === id);
    const straight = (/** @type {any} */ w) => !!w && !w.arc && !w.bent && w.pts.length === 2;

    /** The openings of a wall that reach past the cut toward the corner, and the largest radius that clears them. @param {any} plan @param {any} wall @param {{at: number[]}} cut @param {number[]} corner @param {number} radius */
    function holesIn(plan, wall, cut, corner, radius) {
      const u = way(cut.at, corner); const on = (/** @type {number[]} */ p) => (p[0] - corner[0]) * u[0] + (p[1] - corner[1]) * u[1]; const back = far(cut.at, corner);
      /** How far from the corner each of them ends, at least. */
      const past = ((plan && plan.voids) || []).concat((plan && plan.recesses) || []).filter((/** @type {any} */ v) => String(v.wall) === String(wall.id)).map((/** @type {any} */ v) => ({ id: v.id, free: -Math.max(...v.ring.map(on)) })).filter((/** @type {any} */ v) => v.free < back - 0.001).sort((/** @type {any} */ a, /** @type {any} */ b) => a.free - b.free);
      if (!past.length) return null;
      const fill = (plan.fills || []).find((/** @type {any} */ f) => f.void === past[0].id);
      return { wall: wall.name || '#' + wall.id, name: (fill && fill.name) || '', radius: Math.max(0, Math.floor(radius * past[0].free / back * 100 + 1e-6) / 100) };
    }

    /**
     * A slab's outline with its corner by the walls' rounded about the same centre, an arc of its own; null when no corner of it goes with the walls'.
     * @param {number[][]} ring @param {{corner: number[], u: number[], v: number[], radius: number}} c the walls' corner, the ways along them from it, and the radius to their lines
     */
    function roundSlab(ring, c) {
      const n = ring.length; if (n < 3) return null; const half = Math.acos(Math.max(-1, Math.min(1, c.u[0] * c.v[0] + c.u[1] * c.v[1]))) / 2; const middle = way([0, 0], [c.u[0] + c.v[0], c.u[1] + c.v[1]]); const out = c.radius / Math.sin(half);
      const centre = [c.corner[0] + middle[0] * out, c.corner[1] + middle[1] * out]; const level = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < LEVEL;
      let best = /** @type {{i: number, off: number}|null} */ (null);
      ring.forEach((p, i) => {
        // Between two straight sides only: a side that is an arc already stays one.
        if (outlines.isArc(p) || outlines.isArc(ring[(i + n - 1) % n])) return;
        const [a, b] = [way(p, ring[(i + n - 1) % n]), way(p, ring[(i + 1) % n])]; if (!((level(a, c.u) && level(b, c.v)) || (level(a, c.v) && level(b, c.u)))) return;
        const off = far(p, c.corner); if (off <= BESIDE / Math.sin(half) && (!best || off < best.off)) best = { i, off };
      });
      if (!best) return null;
      const { i } = /** @type {{i: number}} */ (best); const p = ring[i]; const [a, b] = [ring[(i + n - 1) % n], ring[(i + 1) % n].slice(0, 2)];
      const reach = (/** @type {number[]} */ u) => Math.abs((centre[0] - p[0]) * u[1] - (centre[1] - p[1]) * u[0]);
      const got = planLines.roundOf([a, p], [p, b], tidy(Math.min(reach(way(p, a)), reach(way(p, b))))); if ('error' in got) return null;
      return ring.slice(0, i).concat([got.a.at.concat(got.through), got.b.at], ring.slice(i + 1));
    }

    /** The corner of two straight walls near a point and along two ways, on another storey. @param {any} plan @param {{corner: number[], u: number[], v: number[]}} c @returns {any[]|null} the pair */
    function pairAt(plan, c) {
      const ends = ((plan && plan.axes) || []).filter((/** @type {any} */ w) => /^IfcWall/i.test(w.type) && straight(w)).map((/** @type {any} */ w) => { const k = far(w.pts[0], c.corner) <= far(w.pts[1], c.corner) ? 0 : 1; return { w, at: w.pts[k], u: way(w.pts[k], w.pts[1 - k]) }; });
      const by = (/** @type {number[]} */ u) => ends.find((/** @type {any} */ x) => { const d = less(x.at, c.corner); return Math.hypot(...less(x.u, u)) < LEVEL && Math.abs(d[0] * u[1] - d[1] * u[0]) < NEAR && Math.hypot(...d) < BESIDE; });
      const [a, b] = [by(c.u), by(c.v)]; return a && b && a.w !== b.w ? [a.w, b.w] : null;
    }
    const frameKey = (/** @type {any} */ st) => { const f = st && st.frame; return f && Array.isArray(f.origin) ? [f.origin[0], f.origin[1], f.angle || 0].map((v) => Math.round(Number(v) * 1e4)).join() : '0,0,0'; };

    /**
     * What else has the corners: the slabs of the walls' own storey and of the one above, and the walls of the storeys above.
     * @param {Array<{key: string, name?: string, elevation: number, frame?: any, plan: any}>} levels @param {string} here the walls' storey @param {any[]} corners
     * @returns {{slabs: any[], walls: Array<{key: string, name: string, plan: any, pairs: any[][]}>, footings: number}} footings: how many lie under the corners, on the walls' storey and the one below
     */
    function others(levels, here, corners) {
      const own = levels.find((x) => x.key === here); if (!own || !corners.length) return { slabs: [], walls: [], footings: 0 };
      const up = levels.filter((x) => x.elevation > own.elevation + 0.01 && x.plan && frameKey(x) === frameKey(own)).sort((a, b) => a.elevation - b.elevation);
      const slabs = [own].concat(up.slice(0, 1)).flatMap((x) => ((x.plan && x.plan.outlines) || []).filter((/** @type {any} */ o) => /^IfcSlab/i.test(o.type) && corners.some((c) => o.rings.some((/** @type {number[][]} */ r) => roundSlab(r, c)))).map((/** @type {any} */ o) => ({ id: o.id, name: o.name || '#' + o.id })));
      const walls = up.map((x) => ({ key: x.key, name: x.name || x.key, plan: x.plan, pairs: /** @type {any[][]} */ (corners.map((c) => pairAt(x.plan, c)).filter(Boolean)) })).filter((x) => x.pairs.length);
      const below = levels.filter((x) => x.elevation < own.elevation - 0.01 && x.plan && frameKey(x) === frameKey(own)).sort((a, b) => b.elevation - a.elevation);
      const footings = new Set([own].concat(below.slice(0, 1)).flatMap((x) => ((x.plan && x.plan.outlines) || []).filter((/** @type {any} */ o) => /^IfcFooting/i.test(o.type) && corners.some((c) => o.rings.some((/** @type {number[][]} */ r) => r.some((p, i) => offFrom(c.corner, p, r[(i + 1) % r.length]) < BESIDE)))).map((/** @type {any} */ o) => String(o.id))));
      return { footings: footings.size, slabs: slabs.filter((x, i) => slabs.findIndex((y) => y.id === x.id) === i), walls };
    }

    /**
     * The steps of some corners on one storey. @param {{plan: any, storey: string|null, pairs: any[][], radius: number, facts: (id: any) => Promise<any>}} o pairs: the two walls of each corner, as the plan has them
     * @returns {Promise<{steps: any[], corners: any[]}|{error: string}>} `error` said
     */
    async function stepsOf(o) {
      const fail = (/** @type {string} */ key, /** @type {any} */ more = {}) => ({ error: t('model.edit.join.round.' + key, more) });
      const cuts = new Map(); const arcs = [];
      for (const [a, b] of o.pairs) {
        if (!straight(a) || !straight(b)) return fail('straight');
        const got = planLines.roundOf(a.pts, b.pts, o.radius); if ('error' in got) return fail(got.error);
        for (const [w, cut] of /** @type {any[]} */ ([[a, got.a], [b, got.b]])) {
          const hole = holesIn(o.plan, w, cut, got.corner, o.radius); if (hole) return fail(hole.radius >= 0.1 ? 'opening' : 'opening.move', { opening: hole.name || t('model.edit.join.round.opening.one'), wall: hole.wall, radius: i18n.formatNumber(hole.radius) });
          const one = cuts.get(w) || {}; one[cut.end] = cut.at; cuts.set(w, one);
        }
        // The way the first wall runs, so that the layers go on along the same sides; its body lies about its line as that wall's does.
        const [start, end] = got.a.end === 'end' ? [got.a.at, got.b.at] : [got.b.at, got.a.at];
        arcs.push({ wall: a, other: b.id, start, end, through: got.through, corner: { corner: got.corner, u: way(got.corner, got.a.at), v: way(got.corner, got.b.at), radius: o.radius } });
      }
      // A wall rounded at both its ends must have something left between them, the way it ran.
      for (const [w, { start = w.pts[0], end = w.pts[1] }] of cuts) if ((end[0] - start[0]) * (w.pts[1][0] - w.pts[0][0]) + (end[1] - start[1]) * (w.pts[1][1] - w.pts[0][1]) <= 0) return fail('short');
      const steps = /** @type {any[]} */ ([...cuts].map(([w, { start, end }]) => ({ tool: 'edit_element', args: Object.assign({ id: w.id }, start ? { start } : {}, end ? { end } : {}) })));
      const known = new Map();
      for (const arc of arcs) {
        const id = arc.wall.id; if (!known.has(id)) known.set(id, await o.facts(id).catch(() => null));
        const p = known.get(id); if (!p || !(p.height > 0) || !(p.thickness > 0)) return fail('unread'); if (p.slant) return fail('slant');
        // The measures are the wall's own: they are told so that the drafts have them before the step is previewed.
        // A gable reaches its ridge: the corner is no higher than the lower of its walls on the same foot (G381).
        if (!known.has(arc.other)) known.set(arc.other, await o.facts(arc.other).catch(() => null));
        const q = known.get(arc.other); const height = q && q.height > 0 && Math.abs((Number(q.base) || 0) - (Number(p.base) || 0)) < 0.01 ? Math.min(p.height, q.height) : p.height;
        steps.push({ tool: 'create_wall', args: { storey: o.storey, start: arc.start, end: arc.end, through: arc.through, like: id, thickness: p.thickness, height, base: p.base || null, name: p.name || null } });
      }
      return { steps, corners: arcs.map((x) => x.corner) };
    }

    /** @param {any} kit form-tools', with levels: the storeys with their plans @param {{radius: number}} st */
    function create(kit, st) {
      const { s } = kit; let offer = /** @type {any} */ (null);
      const levels = () => (kit.levels ? kit.levels() : []);
      const facts = (/** @type {any} */ id) => (kit.parameters ? kit.parameters(id) : Promise.resolve(null));
      const clear = () => { offer = null; };
      /** Rounds the corners. @param {any} view @param {any[][]} pairs the ids of the two walls of each */
      async function round(view, pairs) {
        s.error = ''; clear(); const axes = kit.axes ? kit.axes() : []; const here = kit.storeyArg ? kit.storeyArg() : null; const all = levels(); const own = all.find((/** @type {any} */ x) => x.key === here);
        const got = await stepsOf({ plan: own ? own.plan : null, storey: here, pairs: pairs.map((pair) => pair.map((id) => axes.find((/** @type {any} */ w) => same(w, id)))), radius: st.radius, facts });
        // Something else was begun while the walls were read.
        if (s.tool !== 'join') return;
        if ('error' in got) { s.error = got.error; kit.render(); return; }
        if (kit.addAll && kit.addAll(got.steps)) { kit.letGo(view); const more = others(all, String(here), got.corners); if (more.slabs.length || more.walls.length || more.footings) offer = Object.assign(more, { corners: got.corners, radius: st.radius, made: s.made ? s.made.length : 0 }); }
        kit.render();
      }
      /** The slabs' corners rounded with the walls'. */
      async function slabs() {
        const o = offer; const steps = []; s.error = '';
        for (const x of o.slabs) {
          const p = await facts(x.id).catch(() => null); if (!p || p.kind !== 'slab' || !Array.isArray(p.outline)) { s.error = t('model.edit.join.round.slab.unread', { name: x.name }); kit.render(); return; }
          let ring = p.outline; for (const c of o.corners) ring = roundSlab(ring, c) || ring;
          if (ring !== p.outline) steps.push({ tool: 'edit_element', args: { id: x.id, outline: ring } });
        }
        if (offer !== o || !steps.length || !kit.addAll(steps)) return;
        o.slabs = []; o.made = s.made ? s.made.length : 0; kit.render();
      }
      /** The walls of the storeys above rounded in the same way, each storey's with their own types and heights. */
      async function above() {
        const o = offer; const steps = /** @type {any[]} */ ([]); s.error = '';
        for (const x of o.walls) {
          const got = await stepsOf({ plan: x.plan, storey: x.key, pairs: x.pairs, radius: o.radius, facts });
          if ('error' in got) { s.error = t('model.edit.join.round.above.not', { storey: x.name, why: got.error }); kit.render(); return; }
          steps.push(...got.steps);
        }
        if (offer !== o || !kit.addAll(steps)) return;
        o.walls = []; o.made = s.made ? s.made.length : 0; kit.render();
      }
      /** The offer, while the corners just rounded are still there. */
      function fields() {
        if (offer && s.made && s.made.length < offer.made) clear();
        if (!offer) return [];
        // A footing keeps its corner: it carries the rounded wall as well, and is said so that nobody looks for it.
        const kept = offer.footings ? h('p', { class: 'dm-help dm-xs', 'data-model-round-footings': String(offer.footings), text: t('model.edit.join.round.footings', { n: offer.footings }) }) : null;
        if (!(offer.slabs.length || offer.walls.length)) return kept ? [kept] : [];
        const button = (/** @type {string} */ key, /** @type {number} */ n, /** @type {string} */ names, /** @type {() => Promise<void>} */ go) => basic.button({ label: t('model.edit.join.round.' + key, { n }), icon: 'check', size: 'sm', title: t('model.edit.join.round.' + key + '.tip', { names }), 'data-model-round-also': key, onClick: () => { void go(); } });
        return [h('p', { class: 'dm-help dm-xs', 'data-model-round-offer': '', text: t('model.edit.join.round.offer') }), offer.slabs.length ? button('slab', offer.slabs.length, offer.slabs.map((/** @type {any} */ x) => x.name).join(', '), slabs) : null,
          offer.walls.length ? button('above', offer.walls.reduce((/** @type {number} */ sum, /** @type {any} */ x) => sum + x.pairs.length, 0), offer.walls.map((/** @type {any} */ x) => x.name).join(', '), above) : null, kept].filter(Boolean);
      }
      return { round, fields, clear, slabs, above, offer: () => offer };
    }
    return { holesIn, roundSlab, pairAt, others, stepsOf, create };
  });
})();
