// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The line on a plan sheet of a run (P-1956): its middle line, the stations along it and the match lines with the sheet that goes on. Millimetres on the paper, metres in the drawing. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/run-marks', ['viz/long-profile', 'viz/plan-font', 'data/alignment', 'ui/i18n'], (long, font, alignment, i18n) => {
    /** @param {any} ctx @param {(p: number[]) => number[]} toMm @param {any} run data/sheet-run marksOf's @param {number[]} ext @param {any} h plan-sheet's help */
    function draw(ctx, toMm, run, ext, h) {
      const say = (/** @type {number} */ v) => alignment.stationText(Math.round(v * 100) / 100, (x) => i18n.formatNumber(x)); const within = (/** @type {number[]} */ p) => p[0] >= ext[0] && p[0] <= ext[2] && p[1] >= ext[1] && p[1] <= ext[3];
      const line = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
      /** A word along a direction on the paper, readable from below or from the right. */
      const word = (/** @type {string} */ s, /** @type {number[]} */ at, /** @type {number} */ angle, bold = false, off = 0.8) => { let a = angle; if (a > Math.PI / 2 + 1e-6) a -= Math.PI; else if (a <= -Math.PI / 2 + 1e-6) a += Math.PI; ctx.save(); ctx.translate(at[0], at[1]); ctx.rotate(a); ctx.font = h.font(h.SIZE.small, bold); ctx.fillStyle = '#000000'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, 0, -off); ctx.restore(); };
      ctx.layer = 'ALIGNMENT'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 0.35; ctx.setLineDash([8, 1.5, 1.5, 1.5]); ctx.beginPath(); let last = /** @type {number[]|null} */ (null);
      for (let i = 1; i < run.pts.length; i++) { const c = long.clip(run.pts[i - 1], run.pts[i], ext); if (!c) { last = null; continue; } const [a, b] = c.map(toMm); if (!last || Math.hypot(a[0] - last[0], a[1] - last[1]) > 0.01) ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); last = b; } ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN;
      /** Whether a word along the line, its middle there, is whole on the drawing. */
      const [low, high] = [toMm([ext[0], ext[1]]), toMm([ext[2], ext[3]])]; const whole = (/** @type {string} */ s, /** @type {number[]} */ p, /** @type {number[]} */ way) => { const w = font.widthOf(s, h.SIZE.small, false) / 2 + 0.5; return p[0] - Math.abs(way[0]) * w >= Math.min(low[0], high[0]) && p[0] + Math.abs(way[0]) * w <= Math.max(low[0], high[0]) && p[1] - Math.abs(way[1]) * w >= Math.min(low[1], high[1]) && p[1] + Math.abs(way[1]) * w <= Math.max(low[1], high[1]); };
      /** Whether a match line goes through or close by a word along the line, its middle there: the match line says its own station. */
      const joined = (/** @type {string} */ s, /** @type {any} */ x) => { const p = toMm(x.at); const w = font.widthOf(s, h.SIZE.small, false) / 2 + 2; return run.joints.some((/** @type {any} */ j) => { const q = toMm(j.at); return Math.hypot(q[0] - p[0], q[1] - p[1]) < w; }); };
      // y grows downwards on the paper: a turn is the other way round there.
      for (const x of run.ticks) if (within(x.at)) { const p = toMm(x.at); const n = [-x.way[1], -x.way[0]]; line([p[0] - n[0] * 1.5, p[1] - n[1] * 1.5], [p[0] + n[0] * 1.5, p[1] + n[1] * 1.5]); if (whole(say(x.station), p, x.way) && !joined(say(x.station), x)) word(say(x.station), [p[0] + n[0] * 2.2, p[1] + n[1] * 2.2], Math.atan2(-x.way[1], x.way[0])); }
      for (const x of run.joints) { const n = [-x.way[1], x.way[0]]; const c = long.clip([x.at[0] - n[0] * 1e5, x.at[1] - n[1] * 1e5], [x.at[0] + n[0] * 1e5, x.at[1] + n[1] * 1e5], ext); if (!c) continue; const [a, b] = c.map(toMm); ctx.layer = 'MATCH-LINES'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 0.5; ctx.setLineDash([10, 2, 2, 2, 2, 2]); line(a, b); ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; const at = [b[0] + (a[0] - b[0]) * 0.2, b[1] + (a[1] - b[1]) * 0.2]; word(D.t('sheetrun.match', { station: say(x.station), n: x.to }), at, Math.atan2(b[1] - a[1], b[0] - a[0]), true, 1.8); }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    return { draw };
  });
})();
