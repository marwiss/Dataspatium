// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Walking in the 3D view against what is built (P-439): a body 0.3 m to each side of the eye that walls, columns and furniture stop,
 * that slides along what it meets at an angle, takes steps up to 0.4 m (a stair, a kerb) and stands on the floor below it. What it
 * may pass (doors, and what the caller names) neither stops it nor carries it. Everything is asked of the elements near the body with
 * rays on the processor (viz/model-rays), never of the whole model's triangles. Coordinates are the view's (Y up).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-walk', [], () => {
    /** Half the body's width, the highest step up, how far a stride goes before the floor is asked again, and the ray's offset to the sides. */
    const RADIUS = 0.3; const STEP_UP = 0.4; const STRIDE = 0.2; const SIDE = 0.22;
    /** The heights over the floor at which the body is stopped: above a step, at the hips, the chest and the head. */
    const HEIGHTS = [0.45, 0.75, 1.05, 1.35, 1.65];
    /** The ways round tried where the way ahead is stopped, in radians to each side, the nearest first. */
    const ROUND = [0.3, 0.6, 0.9, 1.2, 1.45];
    const DOWN = [0, -1, 0];

    /**
     * @param {{solid: () => any, visible: () => number[]|null, cut: () => number[][], eye: number}} view solid: the rays of the meshes
     *   drawn (viz/model-rays); visible: the elements shown, null for all; cut: the section's planes; eye: the eye's height over the floor
     */
    function create(view) {
      /** The elements that may be passed. @type {Set<number>} */ let passable = new Set();
      /** Those the body already stood in when the walk began: they stop it only once it is clear of them. @type {Set<number>} */ let within = new Set();
      let on = true;
      const opts = () => ({ list: view.visible(), cut: view.cut() });

      /** The height of the surface below a point, from `above` over it, or null. @param {number[]} p @param {number} above */
      function floor(p, above) {
        const hit = view.solid().meets([p[0], p[1] + above, p[2]], DOWN, opts()).find((m) => !passable.has(m.id));
        return hit ? p[1] + above - hit.t : null;
      }
      /** The nearest of some elements the body meets within `far` in a direction, as {t, id}; the body is a ray at each height and side. */
      function ahead(ids, p, d, far) {
        let t = far; let id = 0; const o = view.cut(); const feet = p[1] - view.eye;
        for (const x of ids) {
          for (const h of HEIGHTS) for (const side of [0, SIDE, -SIDE]) {
            const got = view.solid().along(x, [p[0] - d[2] * side, feet + h, p[2] + d[0] * side], d, { cut: o });
            if (got < t) { t = got; id = x; }
          }
        }
        return { t, id };
      }
      const nearby = (p, reach) => view.solid().near([p[0] - reach, p[1] - view.eye + HEIGHTS[0] - 0.05, p[2] - reach], [p[0] + reach, p[1] - view.eye + HEIGHTS[HEIGHTS.length - 1] + 0.05, p[2] + reach], view.visible()).filter((id) => !passable.has(id));
      const touching = (ids, p) => new Set(ids.filter((id) => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (ahead([id], p, [Math.cos(a), 0, Math.sin(a)], RADIUS - 0.02).id) return true; } return false; }));

      /** The walk begins at a point: what it stands in there lets it out. @param {number[]} p */
      function begin(p) { within = touching(nearby(p, RADIUS), p); }

      /**
       * Where the eye comes from `from` with a movement over the ground: as far as what stands in the way lets it, along it at an angle,
       * and at eye height over the floor there. @param {number[]} from @param {number} dx @param {number} dz @returns {number[]}
       */
      function move(from, dx, dz) {
        let p = from.slice(); const whole = Math.hypot(dx, dz);
        for (let gone = 0; gone < whole - 1e-9;) {
          const go = Math.min(STRIDE, whole - gone); gone += go;
          const ids = on ? nearby(p, RADIUS + STRIDE + 0.05) : [];
          if (within.size) { const still = touching(ids.filter((id) => within.has(id)), p); within = still; }
          const against = ids.filter((id) => !within.has(id));
          /** The place a way turned by `a` leads to, and whether all of it is open. */
          const way = (a) => {
            const c = Math.cos(a); const s = Math.sin(a); const d = [(dx * c - dz * s) / whole, 0, (dx * s + dz * c) / whole]; const long = go * c;
            const free = Math.min(long, ahead(against, p, d, long + RADIUS).t - RADIUS);
            return { free, open: free >= long - 1e-6, to: [p[0] + d[0] * free, p[1], p[2] + d[2] * free] };
          };
          const straight = way(0); let to = straight.open || straight.free > 0.02 ? straight.to : null;
          // Stopped: along what stands there, to the side that opens first; square against it, neither does.
          for (let i = 0; !to && i < ROUND.length; i++) {
            const left = way(ROUND[i]); const right = way(-ROUND[i]);
            if (left.open && right.open) break;
            if (left.open || right.open) to = (left.open ? left : right).to;
          }
          if (!to) break;
          const y = floor([to[0], to[1] - view.eye, to[2]], STEP_UP);
          if (y !== null) to[1] = y + view.eye;
          p = to;
        }
        return p;
      }
      return {
        floor, begin, move,
        /** What may be passed, by id. @param {Iterable<number>} ids */
        setPassable(ids) { passable = new Set(ids); },
        /** Whether walls stop the body; the floor carries it either way. @param {boolean} [next] */
        solid(next) { if (typeof next === 'boolean') on = next; return on; },
      };
    }
    return { create, RADIUS, STEP_UP };
  });
})();
