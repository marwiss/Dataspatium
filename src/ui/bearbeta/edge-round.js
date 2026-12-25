// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A slab from what stands round it, and walls round a slab (P-968). Bjälklag takes the marked walls, when they form one closed loop, or
 * a marked room, and lays its edge along the walls' outer side, middle or inner side; Vägg takes a marked slab and stands a wall along
 * every side of it. Tak takes the marked walls too and lays its outline along their outer side (P-981). The sizes are the bodies' in the storey's plan (data/ifc-step), so what steps not previewed yet change is
 * refused until the preview has it. The steps are create_slab, create_roof and create_wall.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/edge-round', ['ui/base', 'ui/basic', 'ui/bearbeta/wall-dims-tool', 'data/roof-faces'], (base, basic, wallDims, roofs) => {
    const { h, t } = base;
    const SIDES = ['outer', 'middle', 'inner'];
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 || 0;
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[1] - a[1] * b[0];
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1];
    const less = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] - b[0], a[1] - b[1]];
    const along = (/** @type {number[]} */ p, /** @type {number[]} */ u, /** @type {number} */ k) => [p[0] + u[0] * k, p[1] + u[1] * k];
    const right = (/** @type {number[]} */ u) => [u[1], -u[0]];
    const areaOf = (/** @type {number[][]} */ ring) => ring.reduce((sum, p, i) => sum + cross(p, ring[(i + 1) % ring.length]), 0) / 2;
    /** Two lines nearer in direction than this (the sine of the angle) run the same way. */
    const LEVEL = 0.01;
    /** How far a room's edge may lie from the wall's side that it follows, and the longest side of a room that may lack a wall (a step in one), in metres. */
    const NEAR = 0.05; const STEP = 0.6;
    /** The most walls taken together. */
    const MOST = 100;

    /** A ring without its last point again, points twice in a row and points on the way between their neighbours, counter-clockwise. @param {number[][]} ring @returns {number[][]} */
    function clean(ring) {
      let pts = ring.map((p) => [p[0], p[1]]);
      pts = pts.filter((p, i) => Math.hypot(...less(p, pts[(i + 1) % pts.length])) > 0.001);
      pts = pts.filter((p, i) => { const a = pts[(i + pts.length - 1) % pts.length]; const b = pts[(i + 1) % pts.length]; const l = Math.hypot(...less(b, a)); return l < 0.001 || Math.abs(cross(less(b, a), less(p, a))) / l > 0.001; });
      return areaOf(pts) < 0 ? pts.reverse() : pts;
    }

    /**
     * The ring of lines that follow each other: where two meet, or, between two that run the same way, a step from the one to the other at
     * the joint. Null when a side turns the wrong way round, as when the sides lie further in than there is room for.
     * @param {Array<{p: number[], u: number[], end: number[]}>} lines a point on each, its direction, and where it ends @returns {number[][]|null}
     */
    function ringOf(lines) {
      /** @type {Array<number[][]>} */ const corners = [];
      lines.forEach((a, i) => {
        const b = lines[(i + 1) % lines.length]; const turn = cross(a.u, b.u);
        if (Math.abs(turn) > LEVEL) corners.push([along(a.p, a.u, cross(less(b.p, a.p), b.u) / turn)]);
        else corners.push([along(a.p, a.u, dot(less(a.end, a.p), a.u)), along(b.p, b.u, dot(less(a.end, b.p), b.u))]);
      });
      if (lines.some((x, i) => { const before = corners[(i + lines.length - 1) % lines.length]; return dot(less(corners[i][0], before[before.length - 1]), x.u) <= 0; })) return null;
      const ring = clean(corners.flat()).map((p) => p.map(tidy));
      return ring.length > 2 && areaOf(ring) > 0.01 ? ring : null;
    }

    /** How far a side lies from the wall's own line, along the way out. @param {number[]} span @param {string} side */
    const sideOf = (span, side) => (side === 'outer' ? span[1] : side === 'inner' ? span[0] : (span[0] + span[1]) / 2);
    /** The wall's body across the way `out`, from its line. @param {any} wall wall-dims read's @param {number[]} out */
    const spanOf = (wall, out) => (dot(wall.n, out) > 0 ? wall.across : [-wall.across[1], -wall.across[0]]);

    /** Whether two sides of a ring that are not neighbours cross. @param {number[][]} ring */
    function crossed(ring) {
      const n = ring.length; const apart = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ p, /** @type {number[]} */ q) => cross(less(b, a), less(p, a)) * cross(less(b, a), less(q, a)) < 0;
      for (let i = 0; i < n; i++) for (let k = i + 2; k < n; k++) if ((k + 1) % n !== i) { const [a, b, c, d] = [ring[i], ring[(i + 1) % n], ring[k], ring[(k + 1) % n]]; if (apart(a, b, c, d) && apart(c, d, a, b)) return true; }
      return false;
    }

    /**
     * The outline along walls that stand in a closed loop, each touching the next at a corner or somewhere along it.
     * @param {any} plan data/ifc-step's @param {any[]} ids @param {string} side
     * @returns {{ring?: number[][], no?: string, wall?: string}} `no` why not: noline, curved, few, many, open, extra, loop
     */
    function loopOf(plan, ids, side) {
      const walls = ids.map((id) => wallDims.read(plan, id)); const odd = walls.find((x) => x.no); if (odd) return { no: odd.no === 'curved' ? 'curved' : 'noline', wall: odd.name };
      if (walls.length < 3) return { no: 'few' }; if (walls.length > MOST) return { no: 'many' };
      const parts = walls.map((w) => { const mid = along(w.a, w.n, (w.across[0] + w.across[1]) / 2); return { w, ends: w.along.map((/** @type {number} */ k) => along(mid, w.u, k)), thick: w.across[1] - w.across[0] }; });
      const away = (/** @type {number[]} */ p, /** @type {any} */ x) => { const d = less(x.ends[1], x.ends[0]); const k = Math.max(0, Math.min(1, dot(less(p, x.ends[0]), d) / dot(d, d))); return Math.hypot(...less(p, along(x.ends[0], d, k))); };
      const touch = (/** @type {any} */ a, /** @type {any} */ b) => Math.min(...a.ends.map((/** @type {number[]} */ p) => away(p, b)), ...b.ends.map((/** @type {number[]} */ p) => away(p, a))) <= (a.thick + b.thick) * 0.6 + NEAR;
      const beside = new Map(parts.map((a) => [a, parts.filter((b) => b !== a && touch(a, b))]));
      /** Where the middle lines of two walls meet, or, when they run the same way, halfway between their nearest ends. */
      const joint = (/** @type {any} */ a, /** @type {any} */ b) => {
        const turn = cross(a.w.u, b.w.u); if (Math.abs(turn) > LEVEL) return along(a.ends[0], a.w.u, cross(less(b.ends[0], a.ends[0]), b.w.u) / turn);
        const pairs = a.ends.flatMap((/** @type {number[]} */ p) => b.ends.map((/** @type {number[]} */ q) => [p, q])).sort((/** @type {number[][]} */ x, /** @type {number[][]} */ y) => Math.hypot(...less(x[0], x[1])) - Math.hypot(...less(y[0], y[1])));
        return [0, 1].map((k) => (pairs[0][0][k] + pairs[0][1][k]) / 2);
      };
      /** The outline along walls in their order round, or null when it is none. @param {any[]} order */
      const round = (order) => {
        const n = order.length; const at = order.map((x, i) => joint(x, order[(i + 1) % n])); const before = (/** @type {number} */ i) => at[(i + n - 1) % n]; const turned = areaOf(at) < 0;
        const lines = order.map((x, i) => { const [a, b] = turned ? [at[i], before(i)] : [before(i), at[i]]; const u = dot(less(b, a), x.w.u) < 0 ? x.w.u.map((/** @type {number} */ v) => -v) : x.w.u; const out = right(u); return { p: along(x.w.a, out, sideOf(spanOf(x.w, out), side)), u, end: b }; });
        const ring = ringOf(turned ? lines.reverse() : lines); return ring && !crossed(ring) ? ring : null;
      };
      /** The largest outline through all of the walls, tried from the first and on to those it touches. @param {any[]} all @returns {number[][]|null} */
      const search = (all) => {
        let best = /** @type {number[][]|null} */ (null); let tries = 0; const way = [all[0]]; const left = new Set(all.slice(1));
        const go = () => {
          if (++tries > 5000) return; const last = way[way.length - 1];
          if (!left.size) { if (/** @type {any[]} */ (beside.get(last)).includes(all[0])) { const ring = round(way); if (ring && (!best || areaOf(ring) > areaOf(best) + 1e-6)) best = ring; } return; }
          for (const x of /** @type {any[]} */ (beside.get(last))) if (left.has(x)) { left.delete(x); way.push(x); go(); way.pop(); left.add(x); }
        };
        go(); return best;
      };
      const ring = search(parts); if (ring) return { ring };
      const loose = parts.find((x) => /** @type {any[]} */ (beside.get(x)).length < 2); if (loose) return { no: 'open', wall: loose.w.name };
      const without = parts.length > 3 ? parts.map((x) => ({ x, ring: search(parts.filter((y) => y !== x)) })).filter((x) => x.ring).sort((a, b) => areaOf(/** @type {any} */ (b.ring)) - areaOf(/** @type {any} */ (a.ring)))[0] : null;
      return without ? { no: 'extra', wall: without.x.w.name } : { no: 'loop' };
    }

    /** The outer ring of an element in the plan. @param {any} plan @param {any} id @param {RegExp} type @returns {number[][]|null} */
    function outlineOf(plan, id, type) {
      const x = plan.outlines.find((/** @type {any} */ o) => type.test(o.type) && (String(o.id) === String(id) || (o.guid && o.guid === id)));
      const ring = x && x.rings.slice().sort((/** @type {number[][]} */ a, /** @type {number[][]} */ b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)))[0]; return ring && ring.length > 2 ? clean(ring) : null;
    }

    /**
     * The outline along the walls round a room; on their inner side the room's own. @param {any} plan @param {any} id the IfcSpace @param {string} side
     * @returns {{ring?: number[][], no?: string}} `no`: noroom, roomwall, narrow
     */
    function roomOf(plan, id, side) {
      const own = outlineOf(plan, id, /^IfcSpace$/i); if (!own) return { no: 'noroom' };
      if (side === 'inner') return { ring: own.map((p) => p.map(tidy)) };
      const walls = plan.axes.filter((/** @type {any} */ x) => /^IfcWall/i.test(x.type)).map((/** @type {any} */ x) => wallDims.read(plan, x.id)).filter((/** @type {any} */ x) => !x.no); const lines = [];
      for (let i = 0; i < own.length; i++) {
        const a = own[i]; const b = own[(i + 1) % own.length]; const l = Math.hypot(...less(b, a)); const u = less(b, a).map((v) => v / l); const out = right(u); let best = null; let most = 0.01;
        for (const w of walls) {
          if (Math.abs(cross(u, w.u)) > LEVEL) continue;
          const off = dot(less(w.a, a), out); const span = spanOf(w, out).map((/** @type {number} */ v) => v + off); if (Math.abs(span[0]) > NEAR) continue;
          const k = w.along.map((/** @type {number} */ v) => dot(less(along(w.a, w.u, v), a), u)); const shared = Math.min(l, Math.max(...k)) - Math.max(0, Math.min(...k));
          if (shared > most) { most = shared; best = span; }
        }
        if (best) lines.push({ p: along(a, out, sideOf(best, side)), u, end: b }); else if (l > STEP) return { no: 'roomwall' };
      }
      const ring = lines.length > 2 ? ringOf(lines) : null; return ring ? { ring } : { no: 'narrow' };
    }

    /**
     * The middle lines of walls along a ring: with their outer side, their middle or their inner side on it. @param {number[][]} own a
     * counter-clockwise ring @param {number} thick @param {string} side @returns {number[][]|null}
     */
    function wallsRound(own, thick, side) {
      const off = side === 'outer' ? -thick / 2 : side === 'inner' ? thick / 2 : 0;
      return ringOf(own.map((a, i) => { const b = own[(i + 1) % own.length]; const l = Math.hypot(...less(b, a)); const u = less(b, a).map((v) => v / l); return { p: along(a, right(u), off), u, end: b }; }));
    }

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit; const o = { slab: 'outer', wall: 'outer', roof: 'outer' };
      const planNow = () => { const got = kit.options.planOf && kit.storey() ? kit.options.planOf(kit.keyOf(kit.storey())) : null; return got && kit.inPlane ? kit.inPlane(got) : got; };
      const marked = () => (kit.options.marked ? kit.options.marked() || [] : []);
      const isOf = (/** @type {any} */ plan, /** @type {any} */ id, /** @type {RegExp} */ type) => plan.outlines.concat(plan.axes).find((/** @type {any} */ x) => type.test(x.type) && (String(x.id) === String(id) || (x.guid && x.guid === id)));
      /** Whether a step that the plan does not have yet changes one of the elements. @param {any[]} found */
      const waits = (found) => (kit.options.pending ? kit.options.pending() || [] : []).some((/** @type {any} */ op) => op && ['id', 'ids', 'wall_id', 'wall_ids', 'to'].some((key) => [].concat(op[key] === undefined || op[key] === null ? [] : op[key]).some((x) => found.some((y) => String(x) === String(y.id) || (y.guid && x === y.guid)))));
      const ROOFS = ['none', 'curved', 'loop', 'same'];
      const refuse = (/** @type {string} */ no, /** @type {string} */ wall = '', roof = false) => { s.error = t(`edgeround.err.${roof && ROOFS.includes(no) ? 'roof.' : ''}${no}`, { wall: wall || t('walldims.thewall') }); kit.render(); };

      /**
       * Where the eaves lie on walls of different heights: where most of them end, the lower of two as common, so that a gable's tip
       * does not lift the roof (G408); null when all end alike, or one does not say, and the core lays them. @param {any} plan @param {any[]} ids
       */
      function eavesOf(plan, ids) {
        const tops = ids.map((id) => plan.outlines.find((/** @type {any} */ x) => String(x.id) === String(id) || (x.guid && x.guid === id))).map((x) => (x && Number.isFinite(x.top) ? Math.round(x.top * 1000) / 1000 : null));
        if (tops.includes(null) || new Set(tops).size < 2) return null;
        const count = new Map(); for (const v of /** @type {number[]} */ (tops)) count.set(v, (count.get(v) || 0) + 1);
        return [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      }
      /** A roof along the outer side of the marked walls. @param {(ring: number[][], eaves: number|null) => void} lay */
      function roof(lay) {
        s.error = ''; const plan = planNow(); if (!plan) return refuse('plan');
        const walls = marked().filter((/** @type {any} */ id) => isOf(plan, id, /^IfcWall/i)); if (!walls.length) return refuse('none', '', true);
        if (waits(walls.map((/** @type {any} */ id) => isOf(plan, id, /^IfcWall/i)))) return refuse('waits');
        const got = loopOf(plan, walls, o.roof); if (!got.ring) return refuse(String(got.no), got.wall, true);
        if ((kit.options.ops ? kit.options.ops() || [] : []).some((/** @type {any} */ x) => x.tool === 'create_roof' && x.storey === kit.storeyArg() && JSON.stringify(x.outline) === JSON.stringify(got.ring))) return refuse('same', '', true);
        lay(got.ring, eavesOf(plan, walls)); kit.render();
      }
      /** A slab along the marked walls, or round the marked room. @param {(ring: number[][]) => void} lay */
      function slab(lay) {
        s.error = ''; const plan = planNow(); if (!plan) return refuse('plan');
        const ids = marked(); const walls = ids.filter((/** @type {any} */ id) => isOf(plan, id, /^IfcWall/i)); const rooms = ids.filter((/** @type {any} */ id) => isOf(plan, id, /^IfcSpace$/i));
        if (!walls.length && rooms.length !== 1) return refuse('none');
        if (waits((walls.length ? walls : rooms).map((/** @type {any} */ id) => isOf(plan, id, walls.length ? /^IfcWall/i : /^IfcSpace$/i)))) return refuse('waits');
        const got = walls.length ? loopOf(plan, walls, o.slab) : roomOf(plan, rooms[0], o.slab); if (!got.ring) return refuse(String(got.no), /** @type {any} */ (got).wall);
        if ((kit.options.ops ? kit.options.ops() || [] : []).some((/** @type {any} */ x) => x.tool === 'create_slab' && x.storey === kit.storeyArg() && JSON.stringify(x.outline) === JSON.stringify(got.ring))) return refuse('same');
        lay(got.ring); kit.render();
      }
      /** A wall along every side of the marked slab, as one change. @param {number} thick @param {(a: number[], b: number[]) => any} args */
      function walls(thick, args) {
        s.error = ''; const plan = planNow(); if (!plan) return refuse('plan');
        const slabs = marked().filter((/** @type {any} */ id) => isOf(plan, id, /^IfcSlab/i)); if (slabs.length !== 1) return refuse('noslab');
        if (waits([isOf(plan, slabs[0], /^IfcSlab/i)])) return refuse('waits');
        const own = outlineOf(plan, slabs[0], /^IfcSlab/i); if (!own) return refuse('noslab');
        if (own.length > 60 || own.some((p, i) => Math.hypot(...less(p, own[(i + 1) % own.length])) < thick)) return refuse('short');
        const ring = wallsRound(own, thick, o.wall); if (!ring || ring.length !== own.length) return refuse('narrow');
        kit.addAll(ring.map((p, i) => ({ tool: 'create_wall', args: args(p, ring[(i + 1) % ring.length]) }))); kit.render();
      }
      /** @param {'slab'|'wall'|'roof'} kind @param {() => void} go */
      const button = (kind, go) => h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(`edgeround.${kind}`), icon: 'square-dashed', size: 'sm', title: t(`edgeround.${kind}.tip`), 'data-model-edge-round': kind, onClick: go }));
      /** @param {'slab'|'wall'} kind @param {() => void} go */
      const part = (kind, go) => [basic.select(t(`edgeround.${kind}.side`), SIDES.map((v) => ({ value: v, label: t(`edgeround.${kind}.side.${v}`) })), o[kind], (/** @type {string} */ v) => { o[kind] = v; }, { inline: '', title: t(`edgeround.${kind}.side.tip`), 'data-model-edge-side': kind }),
        button(kind, go)];
      return { state: o, slabFields: (/** @type {(ring: number[][]) => void} */ lay) => part('slab', () => slab(lay)), roofFields: (/** @type {(ring: number[][], eaves: number|null) => void} */ lay) => [button('roof', () => roof(lay))],
        wallFields: (/** @type {() => number} */ thick, /** @type {(a: number[], b: number[]) => any} */ args) => part('wall', () => walls(thick(), args)) };
    }
    /**
     * Why the core refuses a roof over an outline, null when it takes it (catalogue 1.72.0): a gable roof with inner corners, and a gambrel
     * roof, go over right angles only, with a wing that ends between two outer corners. The other shapes go over any outline.
     * @param {string} shape @param {number[][]} ring data/roof-faces' tidyRing @returns {'gable'|'gambrel'|null}
     */
    function roofNo(shape, ring) {
      if (shape !== 'gambrel' && (shape !== 'gable' || roofs.convex(ring))) return null;
      return roofs.gableSides(ring).no ? /** @type {'gable'|'gambrel'} */ (shape) : null;
    }
    return { loopOf, roomOf, wallsRound, clean, roofNo, create };
  });
})();
