// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A placed photo's camera fitted to the model by points marked in both (P-222): the same corners clicked in the photo and in the
 * model give the camera's place, direction, tilt and roll, from four points also its field of view, held near what the lens says.
 * Three points leave up to four cameras; the one nearest the placement by hand is taken. The method is that of data/photo-solve: the
 * three points' perspective, then every point adjusted together. Pure logic.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/photo-fit', ['data/photo-solve', 'data/photo-camera'], (solver, camera) => {
    const K = solver.kernel;
    /** The fewest points that give a camera, and the most that are tried three by three. */
    const LEAST = 3; const TRIED = 8;
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const mv = (M, v) => M.map((r) => dot(r, v));
    const centreOf = (c) => [0, 1, 2].map((i) => -(c.R[0][i] * c.t[0] + c.R[1][i] * c.t[1] + c.R[2][i] * c.t[2]));

    /** The solver's camera of a placement (z in place of the floor and the eye). */
    function poseOf(p) {
      const c = camera.cameraOf({ x: p.x, y: p.y, floor: p.z, eye: 0, heading: p.heading, tilt: p.tilt, roll: p.roll, fov: p.fov, aspect: 1 });
      const v = (o) => [o.x, o.y, o.z]; const z = v(c.camera_direction); const y = v(c.camera_up_vector).map((k) => -k); const R = [cross(y, z), y, z];
      return { R, t: mv(R, [p.x, p.y, p.z]).map((k) => -k) };
    }
    /** Three points out of all, by number. */
    function triples(n) { const out = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) out.push([i, j, k]); return out; }
    /** Whether all the points lie on one line, or nearly: they say nothing of the turn about it. */
    function inLine(X) {
      let far = 0; let on = X[0]; for (const p of X) { const d = Math.hypot(...sub(p, X[0])); if (d > far) { far = d; on = p; } }
      if (far < 1e-6) return true;
      const way = sub(on, X[0]).map((v) => v / far);
      return X.every((p) => Math.hypot(...cross(sub(p, X[0]), way)) < far * 0.02);
    }
    /**
     * Whether all the points lie in one plane, or nearly (K25): the corners of one wall say little of how far away and how high the
     * camera stood, so another camera may see them as well. @param {number[][]} X
     */
    function inPlane(X) {
      if (X.length < 4) return false;
      const far = Math.max(...X.map((p) => Math.hypot(...sub(p, X[0])))); let normal = [0, 0, 0];
      for (const [i, j, k] of triples(Math.min(X.length, TRIED))) { const n = cross(sub(X[j], X[i]), sub(X[k], X[i])); if (Math.hypot(...n) > Math.hypot(...normal)) normal = n; }
      const size = Math.hypot(...normal);
      return size < 1e-9 || X.every((p) => Math.abs(dot(sub(p, X[0]), normal)) / size < far * 0.03);
    }

    /**
     * The camera that sees the model's points where the photo has them.
     * @param {Array<{uv: number[], at: number[]}>} pairs uv: fractions of the photo's width and height from its upper left corner; at: the
     *   model's coordinates in metres
     * @param {{width: number, height: number, trust?: number}} photo its size in pixels, and how sure its field of view is (a share)
     * @param {{x: number, y: number, z: number, heading: number, tilt: number, roll?: number, fov: number}} start the placement now
     * @returns {{x: number, y: number, z: number, heading: number, tilt: number, roll: number, fov: number, misses: number[], rms: number}}
     *   misses: how far each point falls from its mark, as a share of the photo's width. An error has `code`: few, line or none
     */
    function fit(pairs, photo, start) {
      const fail = (code) => Object.assign(new Error('photo-fit: ' + code), { code });
      if (pairs.length < LEAST) throw fail('few');
      const { width: w, height: hgt } = photo; const X = pairs.map((p) => p.at); const uv = pairs.map((p) => [p.uv[0] * w, p.uv[1] * hgt]);
      if (inLine(X)) throw fail('line');
      const f0 = hgt / 2 / Math.tan(start.fov * Math.PI / 360); const trust = photo.trust || 0.2; const obs = uv.map((q, p) => ({ c: 0, p, uv: q })); const wide = w * 0.02;
      const lensOf = (f) => ({ f, k: 0, cx: w / 2, cy: hgt / 2, f0, trust });
      const offs = (cam, lens) => obs.map((o) => { const p = K.project(cam, lens, X[o.p]); return p ? Math.hypot(p[0] - o.uv[0], p[1] - o.uv[1]) : w; });
      const sum = (list) => list.reduce((a, v) => a + Math.min(v, wide * 4) ** 2, 0);
      const first = poseOf(Object.assign({ roll: 0 }, start)); const lens = lensOf(f0); const from = [start.x, start.y, start.z];
      const seen = triples(Math.min(X.length, TRIED)).flatMap((three) => K.perspective(three.map((i) => K.flat(lens, uv[i])), three.map((i) => X[i])))
        .filter((c) => c.R.concat([c.t]).every((r) => r.every(Number.isFinite)));
      /** How far a camera is from the one placed by hand, with a photo held level taken as likely. */
      const strange = (c) => { const p = solver.placementOf({ R: c.R, at: centreOf(c), f: f0, cx: w / 2, cy: hgt / 2 }); return Math.abs(p.roll) / 5 + Math.hypot(...sub([p.x, p.y, p.z], from)) / 2 + Math.acos(Math.max(-1, Math.min(1, dot(c.R[2], first.R[2])))) * 180 / Math.PI / 20; };
      const adjusted = (cam, f) => { const state = { cams: [cam], lenses: [lensOf(f)], lensOf: [0], X }; K.adjust(state, obs, { cams: new Set([0]), points: false, lens: false }, wide); return state.cams[0]; };
      let cam;
      if (X.length === LEAST) {
        cam = seen.filter((c) => sum(offs(c, lens)) < 1).sort((a, b) => strange(a) - strange(b))[0] || adjusted(first, f0);
      } else {
        const tried = seen.concat([first]).map((c) => ({ c, e: sum(offs(c, lens)) })).sort((a, b) => a.e - b.e).slice(0, 4).map((x) => { const c = adjusted(x.c, f0); return { c, e: sum(offs(c, lens)) }; });
        cam = tried.sort((a, b) => a.e - b.e || strange(a.c) - strange(b.c))[0].c;
      }
      let f = f0;
      if (X.length > LEAST) {
        // The field of view by golden section, against a cost that grows as it leaves what the lens says.
        const soft = w * 0.004; const cost = (g) => { const c = adjusted(cam, g); return { c, e: sum(offs(c, lensOf(g))) + ((g - f0) / (trust * f0) * soft) ** 2 }; };
        const gold = (Math.sqrt(5) - 1) / 2; let lo = f0 * (1 - Math.min(0.5, trust * 3)); let hi = f0 * (1 + trust * 3); let a = hi - gold * (hi - lo); let b = lo + gold * (hi - lo); let ea = cost(a); let eb = cost(b);
        for (let i = 0; i < 24; i++) { if (ea.e < eb.e) { hi = b; b = a; eb = ea; a = hi - gold * (hi - lo); ea = cost(a); } else { lo = a; a = b; ea = eb; b = lo + gold * (hi - lo); eb = cost(b); } }
        const best = ea.e < eb.e ? { g: a, r: ea } : { g: b, r: eb }; f = best.g; cam = best.r.c;
      }
      const at = centreOf(cam); const misses = offs(cam, lensOf(f)).map((v) => v / w);
      if (!at.every(Number.isFinite) || misses.some((m) => m >= 1)) throw fail('none');
      const p = solver.placementOf({ R: cam.R, at, f, cx: w / 2, cy: hgt / 2 });
      return { x: p.x, y: p.y, z: p.z, heading: p.heading, tilt: p.tilt, roll: p.roll, fov: p.fov, misses, rms: Math.sqrt(misses.reduce((s, m) => s + m * m, 0) / misses.length) };
    }
    return { fit, inPlane, LEAST };
  });
})();
