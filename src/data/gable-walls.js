// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The walls that end below a new pitched roof (G29): a wall along the roof's edge, wholly under it, whose top the underside of the roof lies clear
 * over somewhere, as a gable's. The core brings them up (extend_walls with the roof as `to`); here they are only found. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/gable-walls', [], () => {
    /** How far (metres) from the roof's edge a wall's line may run, and how much must be missing for the wall to count. */
    const EDGE = 0.6; const LEAST = 0.15; const SAMPLES = 8;
    const holds = (/** @type {number[][]} */ ring, /** @type {number[]} */ p) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; };
    /** How far a point lies from a side that runs the way u does. @param {number[][][]} sides @param {number[]} p @param {number[]} u */
    const toSide = (sides, p, u) => Math.min(...sides.map(([a, b]) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) return Infinity;
      const v = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; if (Math.abs(v[0] * u[1] - v[1] * u[0]) > 0.05) return Infinity;
      const s = Math.max(0, Math.min(l, (p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1])); return Math.hypot(p[0] - a[0] - v[0] * s, p[1] - a[1] - v[1] * s);
    }));
    /**
     * @param {{ring: number[][], faces: Array<{ring: number[][], plane: {gx: number, gy: number, c: number}}>, height?: (p: number[]) => number|null, sides?: number[][][]}|null} roof data/roof-faces' roofFaces, in the storey's plane, 0 at the eaves
     * @param {Array<{id: any, pts: number[][], top: number|null}>} walls their lines and their tops over the storey @param {number|null} base the eaves over the storey; null at the top of the walls
     * @returns {any[]} the ids of the walls to bring up
     */
    function below(roof, walls, base) {
      if (!roof) return [];
      const sides = roof.sides || roof.ring.map((a, i) => [a, roof.ring[(i + 1) % roof.ring.length]]); const tops = walls.map((w) => w.top).filter((x) => typeof x === 'number'); const eaves = base === null || base === undefined ? Math.max(...tops, 0) : base;
      return walls.filter((w) => {
        if (typeof w.top !== 'number') return false;
        const [a, b] = w.pts; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0.2)) return false;
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; let high = -Infinity;
        for (let i = 0; i <= SAMPLES; i++) {
          const s = 0.05 + (l - 0.1) * i / SAMPLES; const p = [a[0] + u[0] * s, a[1] + u[1] * s];
          const face = roof.height ? [] : roof.faces.filter((f) => holds(f.ring, p)); const under = roof.height ? roof.height(p) : face.length ? Math.min(...face.map((f) => f.plane.gx * p[0] + f.plane.gy * p[1] + f.plane.c)) : null;
          if (under === null || toSide(sides, p, u) > EDGE) return false;
          high = Math.max(high, under);
        }
        return eaves + high - w.top > LEAST;
      }).map((w) => w.id);
    }
    return { below };
  });
})();
