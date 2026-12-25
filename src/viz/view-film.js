// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The film between saved views (P-2445): when each view stands still and when the camera goes on to the next, and where the camera is
 * on its way. Pure of the page and the view: cameras are BCF's, in the model's own coordinates (Z up, metres), angles in radians.
 *
 * On its way the camera turns the shortest way round, with the horizon level. Where the two views look at the same place it goes round that
 * place; else it goes straight. An orthographic view has no distance, so on the way to or from a perspective one it counts as a
 * perspective view from very far away with a very narrow angle, which looks the same; the projection itself changes at the view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/view-film', [], () => {
    /** The narrow angle that stands for an orthographic view (degrees), the angle a view without one has, and the least a person is left with. */
    const FLAT = 2; const USUAL = 45; const LEAST = 10;
    const RAD = Math.PI / 180;
    const mix = (a, b, e) => a + (b - a) * e; const mixed = (a, b, e) => a.map((v, k) => mix(v, b[k], e));
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const along = (p, d, s) => p.map((v, k) => v + d[k] * s);
    /** The height seen at a distance with an angle in degrees, and the other way round. */
    const heightOf = (dist, fov) => 2 * dist * Math.tan(fov * RAD / 2); const distOf = (height, fov) => height / (2 * Math.tan(fov * RAD / 2));
    /** Slow, fast, slow. @param {number} u 0–1 */
    const ease = (u) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };
    /** The turn from one heading to another the shortest way, in (−π, π]. @param {number} from @param {number} to */
    function turnOf(from, to) { let d = (to - from) % (2 * Math.PI); if (d > Math.PI + 1e-12) d -= 2 * Math.PI; if (d <= -Math.PI) d += 2 * Math.PI; return d; }
    /** The way a heading and a pitch look. */
    const lookOf = (heading, pitch) => [Math.cos(pitch) * Math.cos(heading), Math.cos(pitch) * Math.sin(heading), Math.sin(pitch)];

    /**
     * The camera of a saved view; null when it has none. A look straight down has north upwards, as the 3D view draws it.
     * @param {any} vp a BCF viewpoint @param {{min: number[], max: number[]}|null} [box] the model's, for what lies ahead of the camera
     */
    function cameraOf(vp, box) {
      const c = vp && (vp.perspective_camera || vp.orthogonal_camera); if (!c) return null;
      const xyz = (p) => (p ? [Number(p.x), Number(p.y), Number(p.z)] : [NaN]); const at = xyz(c.camera_view_point); const d = xyz(c.camera_direction); const len = Math.hypot(...d);
      if (at.length < 3 || !at.every(Number.isFinite) || !(len > 0)) return null;
      const dir = d.map((v) => v / len); const flat = !vp.perspective_camera; const known = !!box && box.min.concat(box.max).every(Number.isFinite);
      const radius = known ? Math.hypot(...box.max.map((v, k) => v - box.min[k])) / 2 : 10;
      const ahead = Math.max(known ? dot(box.max.map((v, k) => (v + box.min[k]) / 2 - at[k]), dir) : 0, radius * 0.1, 0.5);
      const angle = Number(c.field_of_view); const scale = Number(c.view_to_world_scale);
      const fov = flat ? FLAT : angle >= LEAST && angle <= 120 ? angle : USUAL;
      const height = flat ? (scale > 0 ? scale : radius * 2) : heightOf(ahead, fov);
      return { at, dir, heading: Math.hypot(dir[0], dir[1]) > 1e-9 ? Math.atan2(dir[1], dir[0]) : Math.PI / 2, pitch: Math.asin(Math.max(-1, Math.min(1, dir[2]))), flat, fov, height, ahead, back: Math.max(ahead, radius * 2) };
    }
    /** The place both cameras look at, as a point on each one's line of sight; null when they look at different ones. */
    function meet(a, b) {
      const w = a.at.map((v, k) => v - b.at[k]); const k = dot(a.dir, b.dir); const den = 1 - k * k; if (den < 1e-6) return null;
      const da = dot(a.dir, w); const db = dot(b.dir, w); const sa = (k * db - da) / den; const sb = (db - k * da) / den;
      if (sa < 0.5 || sb < 0.5) return null;
      const pa = along(a.at, a.dir, sa); const pb = along(b.at, b.dir, sb);
      return Math.hypot(...pa.map((v, i) => v - pb[i])) <= 0.2 * Math.min(sa, sb) ? { a: pa, b: pb, sa, sb } : null;
    }
    /**
     * The way from one camera to the next: gives the camera at a part of the time, 0–1.
     * @param {any} a @param {any} b both from `cameraOf`
     * @returns {(u: number) => {at: number[], dir: number[], ahead: number, fov: number, height: number, near: number}} ahead: metres to what it turns
     *   about; height: of an orthographic view, 0 in perspective; near: nothing nearer than this is drawn (what the orthographic view has behind it), 0 for the view's own
     */
    function between(a, b) {
      const turn = turnOf(a.heading, b.heading); const same = meet(a, b);
      const round = !!same || a.flat || b.flat;
      const ta = same ? same.a : along(a.at, a.dir, a.ahead); const tb = same ? same.b : along(b.at, b.dir, b.ahead);
      const ha = a.flat || !same ? a.height : heightOf(same.sa, a.fov); const hb = b.flat || !same ? b.height : heightOf(same.sb, b.fov);
      const hides = (c, h) => (c.flat ? Math.max(0, 1 - c.back / distOf(h, FLAT)) : 0); const na = hides(a, ha); const nb = hides(b, hb);
      return (u) => {
        const e = ease(u); const dir = lookOf(a.heading + turn * e, mix(a.pitch, b.pitch, e)); const fov = mix(a.fov, b.fov, e);
        if (!round) return { at: mixed(a.at, b.at, e), dir, ahead: mix(a.ahead, b.ahead, e), fov, height: 0, near: 0 };
        const target = mixed(ta, tb, e); const height = Math.exp(mix(Math.log(ha), Math.log(hb), e));
        if (a.flat && b.flat) { const back = mix(a.back, b.back, e); return { at: along(target, dir, -back), dir, ahead: back, fov: USUAL, height, near: 0 }; }
        const dist = distOf(height, fov);
        return { at: along(target, dir, -dist), dir, ahead: dist, fov, height: 0, near: dist * mix(na, nb, e) };
      };
    }
    /** The same picture from nearer with a usual angle, where a narrow one stood for an orthographic view: what a person who takes over goes on from. @param {any} pose */
    function widened(pose) {
      if (pose.height || pose.fov >= LEAST) return pose;
      const dist = distOf(heightOf(pose.ahead, pose.fov), USUAL);
      return Object.assign({}, pose, { at: along(pose.at, pose.dir, pose.ahead - dist), ahead: dist, fov: USUAL, near: 0 });
    }
    /**
     * The times of a film: each view stands `hold` seconds, then the camera is `travel` seconds on its way to the next.
     * @param {Array<{hold: number, travel: number}>} rows
     */
    function timeline(rows) {
      const starts = /** @type {number[]} */ ([]); let t = 0;
      rows.forEach((r, i) => { starts.push(t); t += Math.max(0, r.hold) + (i < rows.length - 1 ? Math.max(0, r.travel) : 0); });
      const length = t;
      /** The view reached last, and how far on the way to the next, 0 while it stands. @param {number} time @returns {{i: number, u: number}} */
      function at(time) {
        let i = 0; while (i < rows.length - 1 && starts[i + 1] <= time + 1e-9) i++;
        const over = time - starts[i] - Math.max(0, rows[i] ? rows[i].hold : 0);
        return { i, u: i >= rows.length - 1 || over <= 1e-9 ? 0 : Math.min(1, over / rows[i].travel) };
      }
      return { length, starts, at };
    }
    /** Pictures a second: twenty, fewer in a long film so that its times hold, never under five. @param {number} seconds @param {number} most pictures in all */
    const rateOf = (seconds, most) => Math.max(5, Math.min(20, (most - 1) / Math.max(seconds, 1e-6)));
    return { FLAT, ease, turnOf, cameraOf, between, widened, timeline, rateOf, heightOf };
  });
})();
