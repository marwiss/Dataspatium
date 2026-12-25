// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The part of a storey's plan that Foto i modellen shows (ui/kinds/photo-place, J165): the plan is a picture of the building with a
 * small margin, and a photo of its front is taken from outside it. The window is a centre and a height in metres in the model's axes,
 * null for the whole picture; it has the picture's proportions, and may lie well outside it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/photo-window', [], () => {
    /** One step of zoom, the least part of the plan shown, and the most metres shown and moved away from the plan. */
    const ZOOM = 1.5; const LEAST = 1 / 8; const MOST = 600;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const most = (plan) => Math.max(plan.metresHigh * 4, MOST);
    /**
     * @typedef {{centre: number[], metresHigh: number}|null} Window null: the whole picture
     * @typedef {{centre: number[], metresHigh: number, width: number, height: number}} Plan as data/photo-camera's toModel takes it
     */
    /** The window as a plan, for data/photo-camera's toModel and toPlan. @param {Plan} plan @param {Window} win @returns {Plan} */
    const of = (plan, win) => ({ centre: win ? win.centre : plan.centre, metresHigh: win ? win.metresHigh : plan.metresHigh, width: plan.width, height: plan.height });
    /** How many times more metres than the picture the window shows. @param {Plan} plan @param {Window} win */
    const scaleOf = (plan, win) => of(plan, win).metresHigh / plan.metresHigh;
    /** A window within its limits. @param {Plan} plan @param {number[]} centre @param {number} metresHigh @returns {Window} */
    const kept = (plan, centre, metresHigh) => ({ centre: centre.map((v, i) => clamp(v, plan.centre[i] - most(plan), plan.centre[i] + most(plan))), metresHigh: clamp(metresHigh, plan.metresHigh * LEAST, most(plan)) });
    /** Closer (`by` over 1) or further, with the point `at` staying where it is on the screen. @param {Plan} plan @param {Window} win @param {number} by @param {number[]} [at] */
    function zoomed(plan, win, by, at) {
      const w = of(plan, win); const next = /** @type {any} */ (kept(plan, w.centre, w.metresHigh / by)); const k = next.metresHigh / w.metresHigh;
      return at ? kept(plan, w.centre.map((c, i) => at[i] + (c - at[i]) * k), next.metresHigh) : next;
    }
    /** Moved by metres east and north. @param {Plan} plan @param {Window} win @param {number} dx @param {number} dy */
    const moved = (plan, win, dx, dy) => { const w = of(plan, win); return kept(plan, [w.centre[0] + dx, w.centre[1] + dy], w.metresHigh); };
    /** The window as it is when it holds a point, else one that holds both the plan and the point. @param {Plan} plan @param {Window} win @param {number} x @param {number} y */
    function reaching(plan, win, x, y) {
      const w = of(plan, win); const aspect = plan.width / plan.height;
      if (Math.abs(x - w.centre[0]) <= w.metresHigh * aspect * 0.48 && Math.abs(y - w.centre[1]) <= w.metresHigh * 0.48) return win;
      const half = [plan.metresHigh * aspect / 2, plan.metresHigh / 2];
      const lo = [x, y].map((v, i) => Math.min(v, plan.centre[i] - half[i])); const hi = [x, y].map((v, i) => Math.max(v, plan.centre[i] + half[i]));
      return kept(plan, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], Math.max(hi[1] - lo[1], (hi[0] - lo[0]) / aspect) * 1.15);
    }
    /** Lay a picture of the plan (the whole of it, or a part drawn anew) where it belongs in the window. @param {Plan} plan @param {Window} win @param {{centre: number[], metresHigh: number}} picture @param {HTMLElement} img */
    function lay(plan, win, picture, img) {
      const w = of(plan, win); const aspect = plan.width / plan.height; const k = picture.metresHigh / w.metresHigh; const pct = (n) => (n * 100).toFixed(3) + '%';
      const left = 0.5 - k / 2 + (picture.centre[0] - w.centre[0]) / (w.metresHigh * aspect); const top = 0.5 - k / 2 - (picture.centre[1] - w.centre[1]) / w.metresHigh;
      Object.assign(img.style, { left: pct(left), top: pct(top), width: pct(k), height: pct(k) });
    }
    /** Whether a picture fills the window. @param {Plan} plan @param {Window} win @param {{centre: number[], metresHigh: number}} picture */
    function fills(plan, win, picture) {
      const w = of(plan, win); const aspect = plan.width / plan.height; const room = (picture.metresHigh - w.metresHigh) / 2 + picture.metresHigh * 1e-3;
      return Math.abs(picture.centre[0] - w.centre[0]) <= room * aspect && Math.abs(picture.centre[1] - w.centre[1]) <= room;
    }
    /** Whether the window shows so little of a picture that it should be drawn anew. @param {Plan} plan @param {Window} win @param {{metresHigh: number}} picture */
    const coarse = (plan, win, picture) => of(plan, win).metresHigh < picture.metresHigh * 0.8;
    /** Show the window: the picture and the drawing over it, whose units stay the picture's pixels. @param {Plan} plan @param {Window} win @param {HTMLElement} img @param {Element} layer */
    function dress(plan, win, img, layer) {
      const w = of(plan, win); const k = scaleOf(plan, win); const aspect = plan.width / plan.height;
      // The window's upper left corner, as parts of the picture.
      const u = (w.centre[0] - plan.centre[0]) / (plan.metresHigh * aspect) + 0.5 - k / 2; const v = 0.5 - (w.centre[1] - plan.centre[1]) / plan.metresHigh - k / 2;
      lay(plan, win, plan, img);
      layer.setAttribute('viewBox', [u * plan.width, v * plan.height, k * plan.width, k * plan.height].map((n) => n.toFixed(2)).join(' '));
    }
    return { ZOOM, of, scaleOf, zoomed, moved, reaching, lay, fills, coarse, dress };
  });
})();
