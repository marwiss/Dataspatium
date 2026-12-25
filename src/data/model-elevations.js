// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's elevations (PLAN 28.8, fas 9 and L2; B-106 C3): the building seen from outside from each of its four sides, as building
 * drawings show a facade, drawn by the app from the triangles that viz/model-draw.meshesOf reads, since IfcOpenShell's drawing needs
 * OpenCASCADE's hidden-line removal, which the browser lacks (LD-159). Each element is projected onto the upright plane of the view:
 * its triangles become its face, filled white, and its edges are those that bound it or where its surface turns by more than CREASE
 * degrees, or turns away from the viewer as a round duct's does, so that a wall shows its outline and its openings, not its triangulation. The elements are drawn far to near by the
 * nearest point of each (the painter's way), so the near ones hide what lies behind them. A facade and what lies
 * beyond a section's cut have their hidden lines calculated exactly instead (data/hidden-lines, P-143), and come here only when the
 * model is too large for that; a plan's view below its cut and a ceiling plan are always drawn this way. Pure logic over the meshes; viz/model-sheets
 * draws the result on a sheet. Nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-elevations', ['platform/turns'], (turns) => {
    /** The four sides, by the way the facade faces in the model's plan: −Y, +X, +Y, −X; seen from outside, looking the other way. */
    const SIDES = {
      // view: (x, y, z) => [u to the right as seen, v up, depth away from the viewer]
      '-y': { facing: [0, -1], view: (p) => [p[0], p[2], p[1]] },
      '+x': { facing: [1, 0], view: (p) => [p[1], p[2], -p[0]] },
      '+y': { facing: [0, 1], view: (p) => [-p[0], p[2], -p[1]] },
      '-x': { facing: [-1, 0], view: (p) => [-p[1], p[2], p[0]] },
    };
    /** Seen from above, for what a floor plan shows below its cut (K7): u east, v north, depth down. */
    const TOP = { view: (p) => [p[0], p[1], -p[2]] };
    /** What lies above a cut, looking up but drawn as from above (a reflected ceiling plan, P-139; dashed over a plan, P-517): depth up. */
    const UP = { view: (p) => [p[0], p[1], p[2]] };
    /** An edge is drawn where the surface turns by more than this many degrees. */
    const CREASE = 25;
    /** At most this many triangles in a view; a larger model is drawn in part and says so. */
    const MAX_TRIANGLES = 150000;
    /** Edges shorter than this on the drawing (metres) are left out, and triangles smaller than its square. */
    const SHORTEST = 0.01;
    /** So many triangles or edges are taken between two looks at the clock. */
    const FEW = 256;
    const round = (step) => (v) => Math.round(v * step) / step;

    /**
     * The compass word of a side: the bearing of the way it faces, with the model's north (data/photo-camera northOf: `rotation` the
     * angle from grid east to the model's X, counter-clockwise), rounded to the nearest of north, east, south and west.
     * @param {string} side one of SIDES @param {{rotation?: number}|null} [north] @returns {'n'|'e'|'s'|'w'}
     */
    function compassOf(side, north) {
      const f = SIDES[side].facing;
      const angle = (Math.atan2(f[1], f[0]) * 180) / Math.PI + (Number(north && north.rotation) || 0);
      const bearing = (((90 - angle) % 360) + 360) % 360;
      return /** @type {any} */ (['n', 'e', 's', 'w'][Math.round(bearing / 90) % 4]);
    }

    /**
     * The part of a triangle (model coordinates) whose depth in the view lies between clip.near and clip.far, as triangles of a fan.
     * @param {number[][]} tri @param {(p: number[]) => number[]} view @param {{near?: number, far?: number}} clip @returns {number[][][]}
     */
    function clipped(tri, view, clip) {
      let poly = tri;
      for (const [lim, sign] of [[clip.near, 1], [clip.far, -1]]) {
        if (typeof lim !== 'number' || !Number.isFinite(lim)) continue;
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i]; const b = poly[(i + 1) % poly.length];
          const da = sign * (view(a)[2] - lim); const db = sign * (view(b)[2] - lim);
          if (da >= 0) out.push(a);
          if ((da >= 0) !== (db >= 0)) { const f = da / (da - db); out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]); }
        }
        poly = out;
        if (poly.length < 3) return [];
      }
      const tris = [];
      for (let i = 1; i + 1 < poly.length; i++) tris.push([poly[0], poly[i], poly[i + 1]]);
      return tris;
    }

    /**
     * One elevation: per element seen, far to near, its face as triangles (u, v pairs, each turned the same way so that a nonzero fill
     * is their union) and its edges (u1, v1, u2, v2, …), in metres on the drawing (u to the right as seen, v the model's height).
     * @param {{batches: Array<{positions: ArrayLike<number>, index: ArrayLike<number>, points?: boolean}>, byElement: Map<number, number[]>}} meshes
     * @param {number[]} ids the elements @param {string} side one of SIDES, or 'top' for the view from above, or 'up' for what lies above, drawn as from above
     * @param {(x: number, y: number, z: number) => number[]} toModel the 3D view's coordinates to the model's own
     * @param {{near?: number, far?: number, fine?: boolean}} [clip] only what lies between these depths (a section's cut and its view
     *   depth, K7); fine to the millimetre, for a drawing on paper, else the centimetre
     * @returns {Promise<{elements: Array<{id: number, depth: number, tris: number[], edges: number[]}>, box: number[]|null, truncated: boolean, triangles: number}>}
     */
    async function elevationAsync(meshes, ids, side, toModel, clip) {
      const view = (side === 'top' ? TOP : side === 'up' ? UP : SIDES[side]).view;
      const fine = !!(clip && clip.fine); const cm = round(fine ? 1000 : 100); const shortest = fine ? 0.002 : SHORTEST;
      const elements = []; let total = 0; let truncated = false; let since = 0; const pace = turns.pace();
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`;
      for (const id of ids || []) {
        const list = meshes.byElement.get(id);
        if (!list) continue;
        if (truncated) break;
        const tris = []; const edges = new Map(); let depth = Infinity;
        for (let i = 0; i + 2 < list.length && !truncated; i += 3) {
          const batch = meshes.batches[list[i]];
          if (!batch || batch.points) continue;
          const pos = batch.positions; const index = batch.index;
          for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) {
            const whole = [0, 1, 2].map((j) => { const v = index[k + j] * 3; return toModel(pos[v], pos[v + 1], pos[v + 2]); });
            for (const m of clip ? clipped(whole, view, clip) : [whole]) {
              const q = m.map(view);
              // The face's normal in the model, for the edges where the surface turns.
              const a = [m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]]; const b = [m[2][0] - m[0][0], m[2][1] - m[0][1], m[2][2] - m[0][2]];
              const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
              const len = Math.hypot(n[0], n[1], n[2]);
              if (!(len > 0)) continue;
              const unit = [n[0] / len, n[1] / len, n[2] / len];
              for (let j = 0; j < 3; j++) {
                const ka = key(m[j]); const kb = key(m[(j + 1) % 3]);
                if (ka === kb) continue;
                const ek = ka < kb ? ka + '|' + kb : kb + '|' + ka;
                const e = edges.get(ek);
                if (!e) edges.set(ek, { n: 1, normal: unit, crease: false, s: [q[j][0], q[j][1], q[(j + 1) % 3][0], q[(j + 1) % 3][1]] });
                else {
                  e.n++;
                  const dot = e.normal[0] * unit[0] + e.normal[1] * unit[1] + e.normal[2] * unit[2];
                  // Two faces that meet at the edge from either side keep their dot near −1 or +1; a turn is anything in between.
                  if (Math.abs(dot) < Math.cos((CREASE * Math.PI) / 180) || (dot > 0 && dot < 0.99999 && (view(e.normal)[2] > 1e-4) !== (view(unit)[2] > 1e-4))) e.crease = true;
                }
              }
              const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
              for (const p of q) { if (p[2] < depth) depth = p[2]; if (p[0] < box[0]) box[0] = p[0]; if (p[1] < box[1]) box[1] = p[1]; if (p[0] > box[2]) box[2] = p[0]; if (p[1] > box[3]) box[3] = p[1]; }
              if (Math.abs(area) / 2 < shortest * shortest) continue;
              if (total >= MAX_TRIANGLES) { truncated = true; break; }
              total++;
              if (area > 0) tris.push(cm(q[0][0]), cm(q[0][1]), cm(q[1][0]), cm(q[1][1]), cm(q[2][0]), cm(q[2][1]));
              else tris.push(cm(q[0][0]), cm(q[0][1]), cm(q[2][0]), cm(q[2][1]), cm(q[1][0]), cm(q[1][1]));
            }
            if (truncated) break;
            if (++since >= FEW) { since = 0; if (pace.due()) await pace.rest(); }
          }
        }
        const out = []; const seen = new Set();
        for (const e of edges.values()) {
          if (++since >= FEW) { since = 0; if (pace.due()) await pace.rest(); }
          if (e.n !== 1 && !e.crease) continue;
          const s = e.s.map(cm);
          if (Math.hypot(s[2] - s[0], s[3] - s[1]) < shortest) continue;
          const k = s[0] < s[2] || (s[0] === s[2] && s[1] <= s[3]) ? s.join(',') : [s[2], s[3], s[0], s[1]].join(',');
          if (seen.has(k)) continue;
          seen.add(k); out.push(s[0], s[1], s[2], s[3]);
        }
        if (tris.length || out.length) elements.push({ id, depth, tris, edges: out });
      }
      elements.sort((x, y) => y.depth - x.depth);
      return { elements, box: Number.isFinite(box[0]) ? box.map(cm) : null, truncated, triangles: total };
    }

    return { SIDES, CREASE, MAX_TRIANGLES, compassOf, clipped, elevationAsync };
  });
})();
