// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's ground coloured in the 3D view by its height, its slope or its difference from another surface (Väg 20,
 * ui/bearbeta/terrain-color): `paintOf` works out each triangle's place on the ramp in turns, and `create` draws it just in front of
 * the terrain, cut by the section and hidden with it. The colours are a layer of the view; the model's own are left as they are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/terrain-color', [], () => {
    const WAYS = ['own', 'height', 'slope', 'diff'];
    /** Below the other surface, level with it, above it (sRGB); and where there is none to compare with. */
    const DIFF = [[44, 75, 160], [120, 175, 215], [240, 240, 235], [235, 165, 110], [190, 60, 40]];
    const NONE = [150, 150, 150];
    const SLICE_MS = 20;
    /** A place on a list of colours, 0 to 1. @param {number[][]} list @param {number} f */
    function between(list, f) {
      const x = Math.max(0, Math.min(1, f)) * (list.length - 1); const k = Math.min(list.length - 2, Math.floor(x)); const u = x - k;
      return list[k].map((a, i) => Math.round(a + (list[k + 1][i] - a) * u));
    }
    /** A triangle's slope, rise over run; null when it stands upright. @param {ArrayLike<number>} p @param {number} a @param {number} b @param {number} c its corners in `p` */
    function slopeOf(p, a, b, c) {
      const [ux, uy, uz, vx, vy, vz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2], p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const nz = Math.abs(ux * vy - uy * vx); const flat = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz);
      return nz > flat * 1e-4 ? flat / nz : null;
    }
    /** The ends of the ramp: between the 2nd and 98th percentile, from level for a slope, as far down as up for a difference. @param {number[]} sample @param {string} way @returns {[number, number]|null} */
    function endsOf(sample, way) {
      if (!sample.length) return null;
      const s = sample.slice().sort((a, b) => a - b); const low = s[Math.floor((s.length - 1) * 0.02)]; const high = s[Math.ceil((s.length - 1) * 0.98)];
      if (way === 'slope') return [0, Math.max(high, 0.001)];
      if (way === 'diff') { const m = Math.max(Math.abs(low), Math.abs(high), 0.001); return [-m, m]; }
      return [low, high];
    }
    /**
     * Terrains ready to be drawn, or null when something else was asked for meanwhile (`stop`).
     * @param {Array<{id: number, points: ArrayLike<number>, triangles: ArrayLike<number>}>} terrains in the model's coordinates
     * @param {string} way @param {number[][]} ramp sRGB, low to high @param {{other?: ArrayLike<number>[], stop?: () => boolean}} [o] other: the other surface's height at each corner, NaN where it is not known
     * @returns {Promise<{parts: Array<{id: number, origin: number[], position: Float32Array, uv: Float32Array}>, colors: Uint8Array, ends: [number, number]|null, unknown: number, most: [number, number]|null}|null>}
     *   unknown: the share of the triangles without a value; most: the least and the greatest value
     */
    async function paintOf(terrains, way, ramp, o = {}) {
      let since = performance.now(); let stopped = false;
      const rest = async () => { if (performance.now() - since < SLICE_MS) return; await new Promise((r) => setTimeout(r, 0)); stopped = !!(o.stop && o.stop()); since = performance.now(); };
      const total = terrains.reduce((n, x) => n + x.triangles.length / 3, 0); const every = Math.max(1, Math.floor(total / 20000)); const sample = []; let none = 0; const most = /** @type {[number, number]} */ ([Infinity, -Infinity]);
      const valueAt = (x, at, k, r) => { const p = x.points; const v = x.triangles[k + r]; return way === 'height' ? p[v * 3 + 2] : way === 'diff' ? p[v * 3 + 2] - (o.other ? o.other[at][v] : NaN) : NaN; };
      const values = []; let n = 0;
      for (let at = 0; at < terrains.length; at++) {
        const x = terrains[at]; const made = new Float32Array(x.triangles.length); values.push(made);
        for (let k = 0; k < x.triangles.length; k += 3) {
          const slope = way === 'slope' ? slopeOf(x.points, x.triangles[k] * 3, x.triangles[k + 1] * 3, x.triangles[k + 2] * 3) : 0;
          for (let r = 0; r < 3; r++) made[k + r] = way === 'slope' ? (slope === null ? NaN : slope) : valueAt(x, at, k, r);
          if (Number.isNaN(made[k] + made[k + 1] + made[k + 2])) { made[k] = NaN; none++; } else for (let r = 0; r < 3; r++) { const v = made[k + r]; if (v < most[0]) most[0] = v; if (v > most[1]) most[1] = v; if (n % every === 0) sample.push(v); }
          n++; if ((n & 8191) === 0) { await rest(); if (stopped) return null; }
        }
      }
      const ends = endsOf(sample, way); const [low, high] = ends || [0, 1]; const span = high - low || 1; const parts = [];
      for (let at = 0; at < terrains.length; at++) {
        const x = terrains[at]; const p = x.points; const m = x.triangles.length; const origin = [p[0], p[1], p[2]]; const position = new Float32Array(m * 3); const uv = new Float32Array(m * 2);
        for (let k = 0; k < m; k += 3) {
          const known = !Number.isNaN(values[at][k]);
          for (let r = 0; r < 3; r++) {
            const v = x.triangles[k + r] * 3; const to = (k + r) * 3; position[to] = p[v] - origin[0]; position[to + 1] = p[v + 1] - origin[1]; position[to + 2] = p[v + 2] - origin[2];
            uv[(k + r) * 2] = known ? (0.5 + 255 * Math.max(0, Math.min(1, (values[at][k + r] - low) / span))) / 256 : 0.5; uv[(k + r) * 2 + 1] = known ? 0.25 : 0.75;
          }
          if ((k & 24575) === 0) { await rest(); if (stopped) return null; }
        }
        parts.push({ id: x.id, origin, position, uv });
      }
      const colors = new Uint8Array(256 * 2 * 4);
      for (let k = 0; k < 256; k++) { colors.set(between(ramp, k / 255).concat(255), k * 4); colors.set(NONE.concat(255), (256 + k) * 4); }
      return { parts, colors, ends, unknown: total ? none / total : 0, most: none < total ? most : null };
    }

    /** The layer of the view. @param {{THREE: any, place: (p: number[]) => number[], changed: () => void, through?: boolean}} view `place`: a point of the model in the view's coordinates; `through`: what lies behind something is seen faintly through it */
    function create(view) {
      const { THREE } = view; const group = new THREE.Group(); let material = /** @type {any} */ (null); let faint = /** @type {any} */ (null); let planes = /** @type {any[]|null} */ (null); let visible = /** @type {Set<number>|null} */ (null);
      const seen = (/** @type {any} */ x) => { x.visible = !visible || visible.has(x.userData.of); };
      const clear = () => { while (group.children.length) group.children.pop().geometry.dispose(); if (material) { material.map.dispose(); material.dispose(); material = null; } if (faint) { faint.dispose(); faint = null; } };
      /** Draws the colours, replacing those drawn; null takes them away. @param {any} paint paintOf's @returns {number} */
      function set(paint) {
        clear();
        if (paint && paint.parts.length) {
          const map = new THREE.DataTexture(paint.colors, 256, 2, THREE.RGBAFormat); map.colorSpace = THREE.SRGBColorSpace; map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
          material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: planes });
          if (view.through) faint = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.45, depthWrite: false, depthFunc: THREE.GreaterDepth, clippingPlanes: planes });
          for (const x of paint.parts) {
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(x.position, 3)); g.setAttribute('uv', new THREE.BufferAttribute(x.uv, 2));
            // The corners stay as they are, counted from the first one; the model's place in the view is the mesh's.
            const o = view.place(x.origin); const axis = [0, 1, 2].map((k) => view.place(x.origin.map((v, i) => v + (i === k ? 1 : 0))).map((v, i) => v - o[i]));
            for (const m of faint ? [material, faint] : [material]) {
            const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.matrix.set(axis[0][0], axis[1][0], axis[2][0], o[0], axis[0][1], axis[1][1], axis[2][1], o[1], axis[0][2], axis[1][2], axis[2][2], o[2], 0, 0, 0, 1); mesh.matrixWorldNeedsUpdate = true;
            mesh.userData.of = Number(x.id); seen(mesh); group.add(mesh);
            }
          }
        }
        view.changed();
        return paint ? paint.parts.length : 0;
      }
      /** Only the ground of these elements; null for all. @param {number[]|null} ids */
      function show(ids) { visible = ids ? new Set(Array.from(ids, Number)) : null; group.children.forEach(seen); }
      /** @param {any[]|null} next */
      function clip(next) { planes = next; for (const m of [material, faint]) if (m) m.clippingPlanes = next; }
      return { group, set, show, clip, dispose: clear };
    }
    return { WAYS, DIFF, NONE, slopeOf, endsOf, paintOf, create };
  });
})();
