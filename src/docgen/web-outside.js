// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What of a building is seen from outside (P-1475): the surfaces that a website with only the outside may hold. The building is looked
 * at from many sides, from below the eaves to straight above, and a triangle stays when it is seen from one of them; the rest, the rooms'
 * sides of the walls, the inner walls, the floors with their holes, is left out of the files, not hidden in them. Glass is taken as
 * solid, and the middle of each window and door too, so that a window without a pane is no peephole. The work is done in a worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The kernel, self-contained for the worker. */
  function dataspatiumOutside() {
    /** How far behind the nearest surface one still counts as seen (m): two that lie in the same plane are both seen. */
    const NEAR = 0.002;
    /** A triangle is seen when at least so many points of it are, and so large a share of those it covers. */
    const POINTS = 3; const SHARE = 0.02;
    /** A triangle smaller than this (m²) goes with a seen one of its element in the same plane, since it may fall between the points. */
    const SMALL = 0.02;
    /** The ways it is looked at: as heights over the ground in degrees, with how many sides. */
    const FROM = [[-20, 12], [2, 16], [30, 16], [58, 12], [89.9, 1]];

    /**
     * @param {{pos: Float32Array, body: Uint32Array, solid: number, points: number}} o pos: nine numbers a triangle, Z up, near the origin; body: whose each is; solid: the
     *   triangles from here on only stand in the way; points: how many across the picture
     * @returns {Uint8Array} 1 for each triangle that is seen
     */
    function seen(o) {
      const { pos, body } = o; const all = pos.length / 9; const N = o.points; const out = new Uint8Array(o.solid); if (!all) return out;
      const low = [Infinity, Infinity, Infinity]; const high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < low[k]) low[k] = pos[i]; if (pos[i] > high[k]) high[k] = pos[i]; }
      const mid = low.map((v, k) => (v + high[k]) / 2); const across = Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) || 1; const px = across / (N - 2);
      const depth = new Float32Array(N * N); const q = new Float64Array(all * 9);
      /** Each point a triangle covers, with its depth there. */
      const cover = (t, visit) => {
        const i = t * 9; const x0 = q[i]; const y0 = q[i + 1]; const x1 = q[i + 3]; const y1 = q[i + 4]; const x2 = q[i + 6]; const y2 = q[i + 7];
        const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(area) < 1e-9) return;
        const a = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); const b = Math.min(N - 1, Math.floor(Math.max(x0, x1, x2))); const c = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); const d = Math.min(N - 1, Math.floor(Math.max(y0, y1, y2)));
        const zx = ((q[i + 5] - q[i + 2]) * (y2 - y0) - (q[i + 8] - q[i + 2]) * (y1 - y0)) / area; const zy = ((x1 - x0) * (q[i + 8] - q[i + 2]) - (x2 - x0) * (q[i + 5] - q[i + 2])) / area;
        const e = area > 0 ? 1 : -1;
        for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) {
          if (e * ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) < -1e-7 || e * ((x2 - x1) * (y - y1) - (x - x1) * (y2 - y1)) < -1e-7 || e * ((x0 - x2) * (y - y2) - (x - x2) * (y0 - y2)) < -1e-7) continue;
          visit(y * N + x, q[i + 2] + zx * (x - x0) + zy * (y - y0));
        }
      };
      for (const [up, sides] of FROM) for (let s = 0; s < sides; s++) {
        const a = ((s + 0.31) / sides) * 2 * Math.PI; const h = (up * Math.PI) / 180;
        const look = [-Math.cos(a) * Math.cos(h), -Math.sin(a) * Math.cos(h), -Math.sin(h)]; const right = [-Math.sin(a), Math.cos(a), 0]; const top = [right[1] * look[2], -right[0] * look[2], right[0] * look[1] - right[1] * look[0]];
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i] - mid[0]; const y = pos[i + 1] - mid[1]; const z = pos[i + 2] - mid[2];
          q[i] = (x * right[0] + y * right[1]) / px + N / 2; q[i + 1] = (x * top[0] + y * top[1] + z * top[2]) / px + N / 2; q[i + 2] = x * look[0] + y * look[1] + z * look[2];
        }
        depth.fill(Infinity); for (let t = 0; t < all; t++) cover(t, (at, z) => { if (z < depth[at]) depth[at] = z; });
        for (let t = 0; t < o.solid; t++) { if (out[t]) continue; let covered = 0; let shown = 0; cover(t, (at, z) => { covered++; if (z <= depth[at] + NEAR) shown++; }); if (shown >= POINTS && shown >= covered * SHARE) out[t] = 1; }
      }
      // The small ones beside a seen one of the same element, in its plane.
      const flat = (t) => {
        const i = t * 9; const u = [pos[i + 3] - pos[i], pos[i + 4] - pos[i + 1], pos[i + 5] - pos[i + 2]]; const v = [pos[i + 6] - pos[i], pos[i + 7] - pos[i + 1], pos[i + 8] - pos[i + 2]];
        const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const len = Math.hypot(m[0], m[1], m[2]); if (!len) return null;
        const s = (Math.abs(m[2]) > 1e-3 * len ? m[2] : Math.abs(m[1]) > 1e-3 * len ? m[1] : m[0]) < 0 ? -1 : 1; const w = m.map((x) => (s * x) / len);
        return { area: len / 2, key: [body[t]].concat(w.map((x) => Math.round(x * 50)), Math.round((w[0] * (pos[i] - mid[0]) + w[1] * (pos[i + 1] - mid[1]) + w[2] * (pos[i + 2] - mid[2])) * 100)).join() };
      };
      const planes = new Set(); for (let t = 0; t < o.solid; t++) if (out[t]) { const f = flat(t); if (f) planes.add(f.key); }
      for (let t = 0; t < o.solid; t++) if (!out[t]) { const f = flat(t); if (f && f.area < SMALL && planes.has(f.key)) out[t] = 1; }
      return out;
    }
    return { seen };
  }

  D.define('docgen/web-outside', [], () => {
    /** The points across a picture: 2 cm in a house of 20 m. */
    const POINTS = 1100;
    /**
     * @param {{pos: Float32Array, body: Uint32Array, solid: number}} o as the kernel's; the arrays are given away
     * @returns {Promise<Uint8Array>}
     */
    function seen(o) {
      return new Promise((resolve, reject) => {
        const source = D.workers.functionSource(dataspatiumOutside) + '\nself.onmessage = function (ev) { try { var r = dataspatiumOutside().seen(ev.data); self.postMessage({ ok: true, result: r }, [r.buffer]); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'web-outside', source, name: 'web-outside', net: 'none' }); const end = (fn, value) => { worker.terminate(); fn(value); };
        worker.onmessage = (ev) => { if (!ev.data || ev.data.ok === undefined) return; if (ev.data.ok) end(resolve, ev.data.result); else end(reject, new Error(ev.data.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(Object.assign({ points: POINTS }, o), [o.pos.buffer, o.body.buffer]);
      });
    }
    /**
     * An upright pane through the middle of a window or a door, as two triangles that only stand in the way.
     * @param {ArrayLike<number>} pos its corners, x, y and z @returns {number[]} eighteen numbers, or none for one without a width
     */
    function pane(pos) {
      const n = pos.length / 3; let mx = 0; let my = 0; let low = Infinity; let high = -Infinity;
      for (let i = 0; i < pos.length; i += 3) { mx += pos[i] / n; my += pos[i + 1] / n; low = Math.min(low, pos[i + 2]); high = Math.max(high, pos[i + 2]); }
      let xx = 0; let xy = 0; let yy = 0; for (let i = 0; i < pos.length; i += 3) { const x = pos[i] - mx; const y = pos[i + 1] - my; xx += x * x; xy += x * y; yy += y * y; }
      const a = Math.atan2(2 * xy, xx - yy) / 2; const u = [Math.cos(a), Math.sin(a)]; let from = Infinity; let to = -Infinity; let near = Infinity; let far = -Infinity;
      for (let i = 0; i < pos.length; i += 3) { const s = pos[i] * u[0] + pos[i + 1] * u[1]; const w = pos[i + 1] * u[0] - pos[i] * u[1]; from = Math.min(from, s); to = Math.max(to, s); near = Math.min(near, w); far = Math.max(far, w); }
      if (!(to - from > 0.05) || !(high - low > 0.05)) return [];
      const w = (near + far) / 2; const at = (s, z) => [s * u[0] - w * u[1], s * u[1] + w * u[0], z]; const [p, q, r, t] = [at(from, low), at(to, low), at(to, high), at(from, high)];
      return [...p, ...q, ...r, ...p, ...r, ...t];
    }
    return { seen, pane, solve: (o) => dataspatiumOutside().seen(Object.assign({ points: POINTS }, o)) };
  });
})();
