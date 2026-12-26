// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A roof of the file as create_roof would draw it, read from its slabs in the storey's plan, and as edit_element leaves it (P-3078): what the
 * core's roof_plan and reshape_roof do, for what is said before the core has made anything. A roof is only read when create_roof's faces over
 * what was read are the file's own; of any other nothing is said. Pure.
 *
 *   read(plan, roof)     {shape, outline, overhang, base, pitch, lower_pitch, break, pitches, direction}, or null
 *   edited(form, op)     the same after a step, or null for a change the core refuses or that is not known here
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/roof-forms', ['data/plan-moves', 'data/roof-faces'], (moves, faces) => {
    const DEG = 180 / Math.PI; const TIERED = ['gambrel', 'mansard'];
    const given = (/** @type {any} */ v) => v !== undefined && v !== null;
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const holds = (/** @type {number[][]} */ ring, /** @type {number[]} */ p) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > p[1] !== ring[j][1] > p[1] && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) on = !on; return on; };
    const middle = (/** @type {number[][]} */ r) => { let [x, y, sum] = [0, 0, 0]; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; const k = p[0] * q[1] - q[0] * p[1]; sum += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k; }); return [x / (3 * sum), y / (3 * sum)]; };

    /** The line round some faces that lie side by side, counter-clockwise; null when their outer sides do not close into one. @param {number[][][]} rings */
    function edgeOf(rings) {
      const own = rings.map((r) => { const open = far(r[0], r[r.length - 1]) < 1e-6 ? r.slice(0, -1) : r; return faces.area(open) < 0 ? open.slice().reverse() : open; });
      const sides = own.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]])).filter(([a, b]) => {
        const l = far(a, b); if (l < 1e-6) return false;
        // A ridge, a valley or a hip has the roof on both of its sides.
        const out = [(a[0] + b[0]) / 2 + (b[1] - a[1]) / l * 0.02, (a[1] + b[1]) / 2 - (b[0] - a[0]) / l * 0.02]; return !own.some((r) => holds(r, out));
      });
      if (sides.length < 3) return null; const ring = [sides[0][0]]; let at = sides[0][1]; const left = sides.slice(1);
      while (left.length) { const i = left.findIndex(([a]) => far(a, at) < 0.002); if (i < 0) return null; ring.push(left[i][0]); at = left[i][1]; left.splice(i, 1); }
      return far(at, ring[0]) < 0.002 ? faces.tidyRing(ring) : null;
    }
    /** A ring with every side moved d inward. @param {number[][]} r @param {number} d */
    function within(r, d) {
      const s = faces.sidesOf(r);
      return r.map((p, i) => { const a = s[(i + r.length - 1) % r.length].n; const b = s[i].n; const k = Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) / k * d, p[1] + (a[1] + b[1]) / k * d]; });
    }
    /** What data/roof-faces draws of a form. @param {any} form */
    const drawn = (form) => faces.roofFaces(form, null);

    /** @param {any} plan a storey of data/ifc-step's plan @param {any} roof one of its `roofs` @returns {any|null} heights over the storey, `outline` from its lowest corner as the core gives it */
    function read(plan, roof) {
      const slabs = (plan.outlines || []).filter((/** @type {any} */ x) => roof.parts.includes(x.id));
      if (!slabs.length || slabs.some((/** @type {any} */ x) => !Array.isArray(x.under) || (x.rings || []).length !== 1)) return null;
      const over = moves.overhangOf(roof, slabs); const rings = slabs.map((/** @type {any} */ x) => x.rings[0]); const edge = over === null ? null : edgeOf(rings); if (!edge) return null;
      const inner = over > 1e-6 ? within(edge, over) : edge;
      const first = inner.reduce((/** @type {number} */ m, /** @type {number[]} */ p, /** @type {number} */ i) => { const q = inner[m]; return p[1] < q[1] - 1e-4 || (Math.abs(p[1] - q[1]) <= 1e-4 && p[0] < q[0]) ? i : m; }, 0); const outline = inner.slice(first).concat(inner.slice(0, first));
      const all = slabs.map((/** @type {any} */ x) => ({ g: x.under, steep: Math.hypot(x.under[0], x.under[1]) })); const steeps = all.map((/** @type {any} */ x) => x.steep); const [low, high] = [Math.min(...steeps), Math.max(...steeps)]; const deg = (/** @type {number} */ tan) => Math.atan(tan) * DEG;
      const height = (/** @type {number[]} */ p, /** @type {any} */ x) => x.g[0] * p[0] + x.g[1] * p[1] + x.g[2]; const falls = (/** @type {any} */ x) => Math.atan2(-x.g[1], -x.g[0]) * DEG;
      // Each side of the outline with the slope and the height of the face that rises from it, null for a gable's.
      const sides = faces.sidesOf(outline).map((/** @type {any} */ s, /** @type {number} */ i) => {
        const q = outline[(i + 1) % outline.length]; const m = [(s.p[0] + q[0]) / 2 + s.n[0] * 0.01, (s.p[1] + q[1]) / 2 + s.n[1] * 0.01]; const k = rings.findIndex((/** @type {number[][]} */ r) => holds(r, m)); const x = all[k];
        return x && x.steep > 1e-6 && (x.g[0] * s.n[0] + x.g[1] * s.n[1]) / x.steep > 0.9999 ? { pitch: deg(x.steep), base: height(s.p, x) } : null;
      });
      const form = /** @type {any} */ ({ shape: roof.shape || 'hip', outline, overhang: over, base: 0, pitch: deg(low), lower_pitch: null, break: null, pitches: null, direction: null });
      if (high < 1e-6) Object.assign(form, { shape: 'flat', pitch: 0, base: all[0].g[2] });
      else if (TIERED.includes(form.shape)) {
        form.break = moves.breakOf(rings, slabs, edge, over); if (form.break === null) return null; form.lower_pitch = deg(high); form.direction = form.shape === 'gambrel' ? moves.ridge(rings, edge) : null;
      } else if (form.shape === 'shed' && all.length === 1) form.direction = falls(all[0]);
      else {
        if (form.shape === 'gable' && !(all.length === 2 && high - low < 1e-4 && Math.abs(all[0].g[0] + all[1].g[0]) + Math.abs(all[0].g[1] + all[1].g[1]) < 1e-3)) form.shape = 'hip';
        if (form.shape === 'gable') form.direction = moves.ridge(rings, edge);
        else {
          form.shape = 'hip'; form.pitches = sides.map((/** @type {any} */ x) => (x ? x.pitch : null)); if (!sides.some(Boolean)) return null;
        }
      }
      if (form.shape !== 'flat') form.base = Math.min(...(sides.some(Boolean) ? sides.filter(Boolean).map((/** @type {any} */ x) => x.base) : outline.map((/** @type {number[]} */ p) => height(p, all[0]))));
      // The file's own faces, or another form that is not to be guessed at.
      const got = drawn(form); if (!got) return null;
      const right = rings.every((/** @type {number[][]} */ r, /** @type {number} */ i) => { const p = middle(r); const f = got.faces.find((/** @type {any} */ y) => holds(y.ring, p)); return f && Math.abs(form.base + faces.zOf(f.plane)(p[0], p[1]) - height(p, all[i])) < 0.01; });
      return right ? form : null;
    }
    /** @param {any} form @param {any} op an edit_element of it @returns {any|null} */
    function edited(form, op) {
      const out = Object.assign({}, form); const flat = form.shape === 'flat'; const tiered = TIERED.includes(form.shape);
      for (const k of ['overhang', 'base']) if (given(op[k])) out[k] = Number(op[k]);
      if (Array.isArray(op.outline)) { out.outline = op.outline; }
      if (Array.isArray(op.pitches)) { if (tiered || given(op.pitch) || op.pitches.length !== out.outline.length) return null; return Object.assign(out, { shape: 'hip', pitches: op.pitches, direction: null }); }
      if (tiered) { for (const k of ['pitch', 'lower_pitch', 'break']) if (given(op[k])) out[k] = Number(op[k]); return out; }
      if (given(op.lower_pitch) || given(op.break) || (flat && given(op.pitch))) return null;
      if (form.pitches) {
        const kinds = Array.from(new Set(form.pitches.map((/** @type {any} */ v) => (v === null ? null : Math.round(v * 1000) / 1000))));
        if (Array.isArray(op.outline)) { if (kinds.includes(null) || (kinds.length > 1 && !given(op.pitch))) return null; const v = given(op.pitch) ? Number(op.pitch) : Math.max(...form.pitches); out.pitches = op.outline.map(() => v); } else if (given(op.pitch)) out.pitches = form.pitches.map((/** @type {any} */ v) => (v === null ? null : Number(op.pitch)));
      } else if (given(op.pitch)) out.pitch = Number(op.pitch);
      return out;
    }
    return { read, edited };
  });
})();
