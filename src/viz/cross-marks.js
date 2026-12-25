// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a cross section along a line says beside the cut (P-1939): where the line passes, how wide the surface over the uppermost layers
 * is on each side of it and how it falls. The surface is followed from the line outwards over the cut of the courses and pavements
 * until it breaks off or turns steeper than a slope anybody drives on. Pure; metres on the drawing, height upwards.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/cross-marks', [], () => {
    /** The steepest a surface may be, and how near two pieces of it lie (m). */
    const STEEP = 0.2; const NEAR = 0.01;
    const SURFACE = /^Ifc(Course|Pavement)$/i;
    /**
     * The surface through u = at. @param {Array<{segments: number[]}>} cuts flat [u1, v1, u2, v2, …] @param {number} at
     * @returns {{height: number, left: {width: number, fall: number}, right: {width: number, fall: number}}|null} fall: down outwards is less than 0, as a share
     */
    function surfaceOf(cuts, at) {
      const segs = []; for (const c of cuts) for (let i = 0; i + 3 < c.segments.length; i += 4) { const [a, b, x, y] = c.segments.slice(i, i + 4); if (Math.abs(x - a) > 1e-6 && Math.abs(y - b) <= STEEP * Math.abs(x - a)) segs.push(a < x ? [a, b, x, y] : [x, y, a, b]); }
      const over = (/** @type {number} */ u, /** @type {number} */ side) => segs.filter((s) => (side > 0 ? s[0] <= u + NEAR && s[2] > u + NEAR : s[2] >= u - NEAR && s[0] < u - NEAR)).map((s) => ({ s, v: s[1] + (s[3] - s[1]) * (Math.max(s[0], Math.min(s[2], u)) - s[0]) / (s[2] - s[0]) }));
      const top = [1, -1].map((side) => over(at, side).reduce((m, x) => Math.max(m, x.v), -Infinity)); const height = Math.max(...top); if (!Number.isFinite(height)) return null;
      const go = (/** @type {number} */ side) => {
        let u = at; let v = height;
        for (let n = 0; n < 1000; n++) {
          const on = over(u, side).filter((x) => Math.abs(x.v - v) <= NEAR * 2); if (!on.length) break;
          const far = on.reduce((m, x) => (side * (side > 0 ? x.s[2] : x.s[0]) > side * (side > 0 ? m.s[2] : m.s[0]) ? x : m)).s; [u, v] = side > 0 ? [far[2], far[3]] : [far[0], far[1]];
        }
        const width = Math.abs(u - at); return { width, fall: width > NEAR ? (v - height) / width : 0 };
      };
      return { height, left: go(-1), right: go(1) };
    }
    /**
     * What a drawing with `across` shows. @param {any} d @param {any} view data/drawing-view's @param {any[]} cuts @param {(id: number) => string} cls
     * @returns {{u: number, z: number|null, surface: any, chain: {side: string, at: number[]}|null}}
     */
    function of(d, view, cuts, cls) {
      const [x, y, z] = d.across.point; const [u] = view.project([x, y, 0]); const surface = surfaceOf(cuts.filter((c) => SURFACE.test(cls(c.id))), u);
      const at = surface ? [u - surface.left.width, u, u + surface.right.width].filter((v, i, l) => !i || v - l[i - 1] > NEAR) : [];
      return { u, z, surface, chain: at.length > 1 ? { side: '-y', at } : null };
    }
    /** The same in words, for the sheet's side. @param {ReturnType<typeof of>} x @returns {string[]} */
    function linesOf(x) {
      const { formatNumber } = D.require('ui/i18n'); const n = (/** @type {number} */ v) => formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); const p = (/** @type {number} */ v) => formatNumber(Math.round(v * 1000) / 10 + 0, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      return [x.z === null ? null : D.t('across.height', { z: n(x.z) }), x.surface ? D.t('across.width', { left: n(x.surface.left.width), right: n(x.surface.right.width) }) : null, x.surface ? D.t('across.fall', { left: p(x.surface.left.fall), right: p(x.surface.right.fall) }) : null].filter((v) => v !== null);
    }
    /** The line's place as a chain line up through the drawing. @param {any} ctx @param {(p: number[]) => number[]} toMm @param {ReturnType<typeof of>} x @param {number[]} ext @param {any} h */
    function draw(ctx, toMm, x, ext, h) {
      ctx.layer = 'LEVELS'; ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.setLineDash([6, 1.5, 1, 1.5]);
      const a = toMm([x.u, ext[1]]); const b = toMm([x.u, ext[3]]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
    }
    return { surfaceOf, of, linesOf, draw };
  });
})();
