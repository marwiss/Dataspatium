// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Made-up meshes for the 3D view (viz/model-draw), as the IFC engine gives them: boxes in the view's coordinates (Y up, Z to the
 * south), each an element of its own, their faces turned outwards. A test draws them with `withBoxes`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/boxes', [], () => {
    /** The corners of each face, counter-clockwise from outside, and its direction: under, over, north, south, east, west. */
    const FACES = [[[0, 1, 2, 3], [0, -1, 0]], [[4, 7, 6, 5], [0, 1, 0]], [[0, 4, 5, 1], [0, 0, -1]], [[3, 2, 6, 7], [0, 0, 1]], [[1, 5, 6, 2], [1, 0, 0]], [[0, 3, 7, 4], [-1, 0, 0]]];
    /**
     * The meshes of some boxes. @param {Array<{id: number, min: number[], max: number[], color?: number[], leave?: number[]}>} boxes
     *   color: red, green, blue and opacity, 0 to 1; leave: faces left out (by their place in FACES), so that the surface is open
     */
    function meshes(boxes) {
      const batches = []; const ranges = []; const stats = [];
      boxes.forEach((b, e) => {
        const [x0, y0, z0] = b.min; const [x1, y1, z1] = b.max; const faces = FACES.filter((_f, k) => !(b.leave || []).includes(k));
        const at = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
        const n = faces.length * 4; const ids = new Uint8Array(n * 3); const index = [];
        for (let v = 0; v < n; v++) { ids[v * 3] = b.id >> 16; ids[v * 3 + 1] = (b.id >> 8) & 255; ids[v * 3 + 2] = b.id & 255; }
        faces.forEach((_f, k) => index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3));
        batches.push({ color: b.color || [0.8, 0.2, 0.2, 1], positions: new Float32Array(faces.flatMap(([c]) => c.flatMap((i) => at[i]))), normals: new Float32Array(faces.flatMap(([, d]) => [...d, ...d, ...d, ...d])), ids, elems: new Float32Array(n).fill(e), index: new Uint32Array(index) });
        ranges.push(b.id, e, 0, index.length);
        stats.push([b.id, 1, 1, b.min.slice(), b.max.slice(), undefined, e]);
      });
      return { batches, ranges, stats, elements: boxes.length, coordination: null };
    }
    /**
     * Boxes drawn in a view on the page; the callback gets the view's handle and its box.
     * @param {any[]} boxes @param {(hd: any, host: HTMLElement) => any} fn @param {any} [options] @param {any} [def]
     */
    async function withBoxes(boxes, fn, options = {}, def = {}) {
      const draw = D.require('viz/model-draw');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:600px; height:400px; z-index:9000;';
      document.body.appendChild(host);
      let hd = null;
      try {
        hd = await draw.render(host, Object.assign({ datasetId: 'boxes', meshes: draw.indexed(meshes(boxes)) }, def), Object.assign({ navigation: true, label: 'test' }, options));
        return await fn(hd, host);
      } finally { if (hd) hd.destroy(); host.remove(); }
    }
    /** The picture's pixels as they are drawn now: `at(x, y)` in shares of the width and the height gives [r, g, b]. @param {any} hd */
    function pixels(hd) {
      const c = hd.still(); const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      return { data, at: (x, y) => { const i = (Math.floor(y * c.height) * c.width + Math.floor(x * c.width)) * 4; return [data[i], data[i + 1], data[i + 2]]; } };
    }
    return { meshes, withBoxes, pixels };
  });
})();
