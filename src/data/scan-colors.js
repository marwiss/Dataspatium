// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The coloured pens of a photographed or scanned drawing (P-2999, data/scan-lines): evacuation plans and many printouts draw the walls in
 * grey, the doors in one colour, the fittings in another and the texts in a third. Read by their darkness alone the light ones are lost and
 * the rest are one tangle. Here each pixel's colour is measured against the paper's own around it, so that a warm lamp or a shadow is no
 * colour, and the ink is shared between the grey and the few hues the picture has.
 *
 * `dataspatiumScanColors` is a standalone function without outer references: it runs in data/scan-lines' worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumScanColors() {
    'use strict';
    const TILE = 64;
    /** How far from grey a pixel is to be coloured, at least, and how many times the paper's own unevenness; or, for a thin light line, how far above the mean of the REACH pixels each way. */
    const CLEAR = 20; const TIMES = 3; const FAINT = 9; const OVER = 6; const REACH = 10;
    /** The least part of what is missing from the paper's light that is colour, in coloured ink: a grey line in a photo is never quite grey. */
    const PART = 0.3;
    /** A hue in words, by the degree where it ends. */
    const NAMES = [[18, 'red'], [48, 'orange'], [75, 'yellow'], [160, 'green'], [200, 'cyan'], [255, 'blue'], [290, 'violet'], [335, 'magenta'], [361, 'red']];

    /** The paper's own colour in each tile, the lightest around it: three values a tile. */
    function paperOf(rgba, w, h) {
      const tw = Math.ceil(w / TILE); const th = Math.ceil(h / TILE); const one = new Float32Array(tw * th * 3); const out = new Float32Array(tw * th * 3); const hist = [0, 1, 2].map(() => new Uint32Array(256));
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        let m = 0; for (const x of hist) x.fill(0);
        for (let y = ty * TILE; y < Math.min(h, (ty + 1) * TILE); y += 2) for (let x = tx * TILE; x < Math.min(w, (tx + 1) * TILE); x += 2) { const p = (y * w + x) * 4; hist[0][rgba[p]]++; hist[1][rgba[p + 1]]++; hist[2][rgba[p + 2]]++; m++; }
        for (let c = 0; c < 3; c++) { let left = m * 0.35; let v = 255; while (v > 0 && (left -= hist[c][v]) > 0) v--; one[(ty * tw + tx) * 3 + c] = v; }
      }
      for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
        // The whole of the lightest tile around, so that its three values are of one paper.
        let best = -1; let from = 0; for (let y = Math.max(0, ty - 1); y <= Math.min(th - 1, ty + 1); y++) for (let x = Math.max(0, tx - 1); x <= Math.min(tw - 1, tx + 1); x++) { const k = (y * tw + x) * 3; const v = one[k] + one[k + 1] + one[k + 2]; if (v > best) { best = v; from = k; } }
        for (let c = 0; c < 3; c++) out[(ty * tw + tx) * 3 + c] = Math.max(1, one[from + c]);
      }
      return { tw, out };
    }

    /** How far each pixel's colour is from the paper's around it, its hue (1 to 72, five degrees each; 0 for none), what of the paper's light it lacks, and what most of the paper stays under. */
    function measured(rgba, w, h) {
      const n = w * h; const { tw, out: paper } = paperOf(rgba, w, h); const far = new Uint8Array(n); const hue = new Uint8Array(n); const low = new Uint8Array(n); const hist = new Uint32Array(256);
      for (let y = 0, i = 0; y < h; y++) { const row = (y / TILE | 0) * tw; for (let x = 0; x < w; x++, i++) {
        const k = (row + (x / TILE | 0)) * 3; const p = i * 4; const r = Math.min(255, 255 * rgba[p] / paper[k]); const g = Math.min(255, 255 * rgba[p + 1] / paper[k + 1]); const b = Math.min(255, 255 * rgba[p + 2] / paper[k + 2]);
        const hi = r > g ? (r > b ? r : b) : g > b ? g : b; const lo = r < g ? (r < b ? r : b) : g < b ? g : b; const c = hi - lo; hist[c | 0]++; low[i] = 255 - lo; far[i] = c < PART * (255 - lo) ? 0 : c;
        if (far[i] >= FAINT) { const deg = hi === r ? (g - b) / c * 60 : hi === g ? 120 + (b - r) / c * 60 : 240 + (r - g) / c * 60; hue[i] = 1 + ((deg + 360) % 360) / 5; }
      } }
      let left = 0.75 * n; let usual = 0; while (usual < 255 && (left -= hist[usual]) > 0) usual++;
      return { far, hue, low, usual };
    }

    /**
     * The ink shared by its colours: the grey first, then each hue there is enough of. Null for a drawing in one colour, or on a coloured ground.
     * @param {Uint8ClampedArray|Uint8Array} rgba @param {number} w @param {number} h @param {Uint8Array} ink data/scan-lines' ink, which is left as it is
     * @returns {{list: Array<{color: string, ink: Uint8Array}>, low: Uint8Array}|null} low: how much of the paper's light each pixel lacks, in the colour it lacks most of
     */
    function planes(rgba, w, h, ink) {
      const n = w * h; const { far, hue, low, usual } = measured(rgba, w, h);
      const least = Math.max(CLEAR, TIMES * usual); const round = new Float64Array(73); let all = 0; let grey = 0;
      // The mean around, by sums that slide over the picture.
      const sums = new Float64Array(w); const add = (y, sign) => { for (let x = 0, i = y * w; x < w; x++, i++) sums[x] += sign * far[i]; }; let rows = 0; for (let y = 0; y < Math.min(h, REACH); y++) { add(y, 1); rows++; }
      for (let y = 0, i = 0; y < h; y++) {
        if (y + REACH < h) { add(y + REACH, 1); rows++; } if (y - REACH - 1 >= 0) { add(y - REACH - 1, -1); rows--; }
        let sum = 0; let cols = 0; for (let x = 0; x < Math.min(w, REACH); x++) { sum += sums[x]; cols++; }
        for (let x = 0; x < w; x++, i++) {
          if (x + REACH < w) { sum += sums[x + REACH]; cols++; } if (x - REACH - 1 >= 0) { sum -= sums[x - REACH - 1]; cols--; }
          if (!hue[i]) { if (ink[i]) grey++; continue; }
          if (far[i] >= least) { round[hue[i]]++; all++; } else if (far[i] < sum / (rows * cols) + OVER) { hue[i] = 0; if (ink[i]) grey++; }
        }
      }
      if (all < 0.0002 * n || all > 0.25 * n || grey < 0.05 * all) return null;
      // The hues that stand out, each some way from the next, and every coloured pixel to the nearest.
      const at = (k) => round[1 + (k + 72) % 72]; const soft = Array.from({ length: 72 }, (_x, k) => at(k - 2) + 2 * at(k - 1) + 3 * at(k) + 2 * at(k + 1) + at(k + 2)); const peaks = [];
      const apart = (a, b) => Math.min(Math.abs(a - b), 72 - Math.abs(a - b));
      for (const k of soft.map((_x, i) => i).sort((a, b) => soft[b] - soft[a])) {
        if (peaks.length === 5 || soft[k] < 0.02 * 9 * all / 4) break;
        if (soft[k] >= soft[(k + 1) % 72] && soft[k] >= soft[(k + 71) % 72] && peaks.every((p) => apart(p, k) >= 7)) peaks.push(k);
      }
      if (!peaks.length) return null;
      const near = new Uint8Array(73); for (let k = 0; k < 72; k++) { let best = 0; for (let i = 1; i < peaks.length; i++) if (apart(peaks[i], k) < apart(peaks[best], k)) best = i; near[k + 1] = apart(peaks[best], k) <= 9 ? best + 1 : 0; }
      for (let i = 0; i < n; i++) hue[i] = hue[i] ? near[hue[i]] : 0;
      const names = new Map(); const nameOf = (k) => { const deg = (k + 0.5) * 5; return (NAMES.find((x) => deg < x[0]) || NAMES[0])[1]; };
      const out = [{ color: '', ink: new Uint8Array(n) }]; const to = peaks.map((k) => { const name = nameOf(k); if (!names.has(name)) { names.set(name, out.length); out.push({ color: name, ink: new Uint8Array(n) }); } return names.get(name); });
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        if (!hue[i]) { if (ink[i]) out[0].ink[i] = 1; continue; }
        // The colour most of the pixels around have: a line's edge is often of another.
        let c = hue[i]; if (x && y && x < w - 1 && y < h - 1) { let same = 0; for (let b = -w; b <= w; b += w) for (let a = -1; a <= 1; a++) if (hue[i + b + a] === c) same++; if (same < 4) { const o = [0, 0, 0, 0, 0, 0]; for (let b = -w; b <= w; b += w) for (let a = -1; a <= 1; a++) o[hue[i + b + a]]++; let best = c; for (let k = 0; k < 6; k++) if (o[k] > o[best] && (k || ink[i])) best = k; c = best; } }
        if (!c) out[0].ink[i] = 1; else out[to[c - 1]].ink[i] = 1;
      }
      return { list: out, low };
    }
    return { planes, measured };
  }

  D.define('data/scan-colors', [], () => ({ kernel: dataspatiumScanColors, NAMES: ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'magenta'] }));
})();
