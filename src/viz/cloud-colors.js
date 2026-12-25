// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The colours of a point cloud's points: the colours of the standard classes, the ramp from low to high that io/importers/las gives a
 * cloud without colours of its own, and other colours for points that are drawn already (P-1097), worked out from what the view holds
 * so that the file is not read again: the height of each point, its intensity (`_INTENSITY` of the glTF, engines/gltf), its class or
 * scan (the element it belongs to), or one colour for all. A colour is three linear bytes a point, as glTF's COLOR_0.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/cloud-colors', [], () => {
    /** The colours of the standard classes (sRGB), as point cloud programs usually show them; other classes are grey. */
    const CLASS_COLORS = [
      [170, 170, 170], [190, 190, 190], [166, 120, 74], [150, 200, 110], [80, 160, 70], [30, 110, 40], [214, 90, 60], [255, 0, 255],
      [255, 215, 0], [70, 130, 220], [120, 90, 160], [110, 110, 120], [200, 200, 120], [250, 160, 40], [240, 200, 0], [190, 60, 60],
      [230, 120, 160], [160, 140, 120], [255, 60, 180],
    ];
    /** The classes whose colours tell scans apart, in turn. */
    const SCANS = [9, 6, 4, 13, 10, 16, 2, 14, 15, 3];
    /** The height ramp (sRGB), low to high. */
    const RAMP = [[44, 75, 160], [40, 160, 180], [120, 190, 90], [235, 205, 70], [205, 80, 50]];
    /** The darkest and the lightest grey of an intensity, so that the points show on a dark ground and on a light one. */
    const DARK = 40; const LIGHT = 200;
    const SLICE_MS = 25; const SAMPLE = 10000;
    const WAYS = ['own', 'height', 'intensity', 'class', 'one'];
    /** sRGB bytes to linear bytes, as glTF's COLOR_0 takes them. */
    const LINEAR = new Uint8Array(256).map((_v, i) => { const c = i / 255; return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });

    /** A place on the ramp, 0 to 1, as sRGB. @param {number} f @returns {number[]} */
    function ramp(f) {
      const x = Math.max(0, Math.min(1, f)) * (RAMP.length - 1); const k = Math.min(RAMP.length - 2, Math.floor(x)); const u = x - k;
      return RAMP[k].map((a, i) => Math.round(a + (RAMP[k + 1][i] - a) * u));
    }
    /** The colour of a class, or of a scan by its number. @param {number} code @param {boolean} [scan] */
    const ofClass = (code, scan) => (scan ? CLASS_COLORS[SCANS[code % SCANS.length]] : CLASS_COLORS[code] || CLASS_COLORS[1]);
    /**
     * Between the 2nd and 98th percentile of a sample of `n` values, so that a few stray points do not take the whole ramp.
     * @param {number} n @param {(i: number) => number} at @returns {[number, number]}
     */
    function range(n, at) {
      const sample = []; const every = Math.max(1, Math.floor(n / SAMPLE));
      for (let i = 0; i < n; i += every) sample.push(at(i));
      sample.sort((a, b) => a - b);
      return [sample[Math.floor(sample.length * 0.02)] || 0, sample[Math.max(0, Math.ceil(sample.length * 0.98) - 1)] || 0];
    }
    /** The drawn batches that are clouds: points, and not Gaussian splats, whose colours are their own. @param {any} meshes @returns {number[]} */
    const clouds = (meshes) => meshes.batches.map((b, no) => (b.points && !b.splats ? no : -1)).filter((no) => no >= 0);
    /** The elements (classes, scans) of a cloud's batch. @param {any} meshes @param {number} no @returns {number[]} */
    function elementsOf(meshes, no) {
      const out = [];
      for (const [id, list] of meshes.byElement) for (let i = 0; i < list.length; i += 3) if (list[i] === no) { out.push(Number(id)); break; }
      return out;
    }
    /** The ways the drawn clouds can be coloured: intensity only where the points have one, class only where there is more than one. @param {any} meshes */
    function ways(meshes) {
      const list = clouds(meshes);
      return WAYS.filter((w) => (w === 'intensity' ? list.some((no) => meshes.batches[no].intensity) : w === 'class' ? list.some((no) => elementsOf(meshes, no).length > 1) : list.length > 0));
    }
    /** The ends of the ramp of a way over every cloud drawn together, or of one of them (`only`, a batch), null for a way without one. @param {any} meshes @param {string} way @param {number} [only] @returns {[number, number]|null} */
    function endsOf(meshes, way, only) {
      if (way !== 'height' && way !== 'intensity') return null;
      const list = clouds(meshes).filter((no) => only === undefined || no === only).map((no) => meshes.batches[no]).filter((b) => way === 'height' || b.intensity);
      const starts = []; let n = 0; for (const b of list) { starts.push(n); n += b.positions.length / 3; }
      let k = 0; // The sample asks in order.
      return range(n, (i) => { while (k + 1 < list.length && i >= starts[k + 1]) k++; const j = i - starts[k]; return way === 'height' ? list[k].positions[j * 3 + 1] : list[k].intensity[j]; });
    }
    /**
     * The colours of one batch, worked out in turns that let the main thread breathe; null for its own colours (or an intensity it lacks).
     * @param {any} meshes @param {number} no the batch @param {string} way one of WAYS
     * @param {{ends?: [number, number]|null, color?: number[], colorOf?: (id: number) => number[], stop?: () => boolean}} [o] color: sRGB for
     *   'one'; colorOf: an element's for 'class', by its id in the view; stop: whether something else has been asked for since
     * @returns {Promise<Uint8Array|null>}
     */
    async function colorsOf(meshes, no, way, o = {}) {
      const batch = meshes.batches[no];
      if (way === 'own' || (way === 'intensity' && !batch.intensity)) return null;
      const n = batch.positions.length / 3; const out = new Uint8Array(n * 3); let since = performance.now(); let stopped = false;
      const put = (i, c) => { out[i * 3] = LINEAR[c[0]]; out[i * 3 + 1] = LINEAR[c[1]]; out[i * 3 + 2] = LINEAR[c[2]]; };
      const rest = async (i) => { if ((i & 32767) !== 32767 || performance.now() - since <= SLICE_MS) return; await new Promise((resolve) => setTimeout(resolve, 0)); stopped = !!(o.stop && o.stop()); since = performance.now(); };
      if (way === 'class') {
        for (const [id, list] of meshes.byElement) {
          const c = o.colorOf ? o.colorOf(Number(id)) : ofClass(Number(id) - 1);
          for (let r = 0; r < list.length; r += 3) if (list[r] === no) for (let k = list[r + 1]; k < list[r + 1] + list[r + 2]; k++) { put(batch.index[k], c); if ((k & 32767) === 32767) await rest(k); if (stopped) return null; }
        }
        return out;
      }
      const [low, high] = o.ends || [0, 1]; const span = high - low || 1;
      const steps = Array.from({ length: 256 }, (_x, k) => { if (way === 'height') return ramp(k / 255); const g = Math.round(DARK + (LIGHT - DARK) * k / 255); return [g, g, g]; });
      const at = (v) => steps[Math.max(0, Math.min(255, Math.round((v - low) / span * 255)))];
      const one = o.color || CLASS_COLORS[9];
      for (let i = 0; i < n; i++) {
        put(i, way === 'height' ? at(batch.positions[i * 3 + 1]) : way === 'intensity' ? at(batch.intensity[i]) : one);
        if ((i & 32767) === 32767) await rest(i);
        if (stopped) return null;
      }
      return out;
    }
    return { CLASS_COLORS, RAMP, LINEAR, WAYS, ramp, range, ofClass, clouds, elementsOf, ways, endsOf, colorsOf };
  });
})();
