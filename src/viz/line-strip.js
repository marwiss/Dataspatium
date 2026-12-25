// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A road's carriageway in the 3D view coloured by what a check found along its line (P-1945): a strip just over the profile, in one colour
 * where the check is passed, one where it is not and grey where it could not be told. The strip is kept for the model until the app is
 * closed or it is taken away; only the view changes. The colours are drawn as the ground's are (viz/terrain-color).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/line-strip', [], () => {
    /** Passed, too short, not told (sRGB): apart also for those who do not tell red from green. */
    const COLORS = { ok: [70, 140, 200], short: [200, 80, 30], none: [150, 150, 150] };
    /** How far over the road the strip lies (m). */ const OVER = 0.03;
    /** @type {Map<string, {paint: any, words: any}>} */ const kept = new Map(); /** @type {Set<(id: string) => void>} */ const waiting = new Set();
    /**
     * The strip as viz/terrain-color draws it. @param {any} line data/alignment lineOf @param {Array<{d: number, state: string}>} seen in order along the line
     * @param {{left: number, right: number}} o the carriageway's edges @returns {any}
     */
    function paintOf(line, seen, o) {
      const pts = line.points(2).filter((p) => p.z !== null); const m = Math.max(0, pts.length - 1); const origin = pts.length ? [pts[0].x, pts[0].y, pts[0].z] : [0, 0, 0]; const position = new Float32Array(m * 18); const uv = new Float32Array(m * 12); let k = 0;
      const across = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; const nx = -(b.y - a.y) / l; const ny = (b.x - a.x) / l; return [[o.left, 1], [-o.right, 1]].map(([w]) => [p.x + nx * w - origin[0], p.y + ny * w - origin[1], p.z + OVER - origin[2]]); });
      for (let i = 0; i < m; i++) {
        const mid = (pts[i].distance + pts[i + 1].distance) / 2; while (k + 1 < seen.length && Math.abs(seen[k + 1].d - mid) <= Math.abs(seen[k].d - mid)) k++;
        const state = seen.length ? seen[k].state : 'end'; const [L0, R0] = across[i]; const [L1, R1] = across[i + 1]; const u = state === 'ok' ? 0.5 / 256 : 255.5 / 256; const v = state === 'ok' || state === 'short' ? 0.25 : 0.75;
        [L0, R0, R1, L0, R1, L1].forEach((q, j) => { position.set(q, i * 18 + j * 3); uv[i * 12 + j * 2] = u; uv[i * 12 + j * 2 + 1] = v; });
      }
      const colors = new Uint8Array(256 * 2 * 4); for (let i = 0; i < 256; i++) { colors.set((i < 128 ? COLORS.ok : COLORS.short).concat(255), i * 4); colors.set(COLORS.none.concat(255), (256 + i) * 4); }
      return { parts: m ? [{ id: 0, origin, position, uv }] : [], colors };
    }
    const told = (/** @type {string} */ id) => { for (const f of waiting) f(id); };
    /** Keeps a strip for a model, in place of the one it had; null takes it away. @param {string} id @param {any} paint @param {{title: string, ok: string, short: string, none: string}} [words] what the strip shows and what its colours mean */
    function keep(id, paint, words) { if (paint) kept.set(id, { paint, words }); else kept.delete(id); told(id); }
    /** @param {string} id @returns {{paint: any, words: any}|null} */
    const of = (id) => kept.get(id) || null;
    /** Told when a model's strip changes. @param {(id: string) => void} f @returns {() => void} */
    const onChange = (f) => { waiting.add(f); return () => { waiting.delete(f); }; };
    return { COLORS, paintOf, keep, of, onChange };
  });
})();
