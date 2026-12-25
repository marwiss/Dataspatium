// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the 3D view shows, seen from other sides at the same time (P-431; after CadCraft's split view): small pictures without
 * perspective, framed about the elements shown, with the same colours, choice and section as the view. They are drawn by the view's own
 * renderer in a corner of its canvas, copied to canvases of their own, and the view's picture is drawn over before the page shows it.
 * They are drawn when something in the picture has changed and it has come to rest, one in a frame, not as the camera moves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-sides', [], () => {
    /** How long the picture has been at rest before the sides are drawn, in ms. */
    const REST = 250;
    /** Room about what is shown, as a share. */
    const ROOM = 1.08;

    /**
     * The height an orthographic picture needs to hold a box, in the box's units.
     * @param {{min: number[], max: number[]}} box @param {number[]} right @param {number[]} up the picture's axes @param {number} aspect width / height
     */
    function heightOf(box, right, up, aspect) {
      const size = [0, 1, 2].map((k) => box.max[k] - box.min[k]); const along = (a) => size.reduce((s, v, k) => s + v * Math.abs(a[k]), 0);
      return Math.max(along(up), along(right) / aspect, 0.01) * ROOM;
    }

    /**
     * @param {{THREE: any, renderer: any, scene: any, cull: any, size: () => number[], box: () => {min: number[], max: number[]}, direction: (name: string) => number[], redraw: () => void, busy: () => boolean}} view
     *   cull: the culling's uniforms or null; size: the canvas in CSS pixels; box: what is shown; direction: from it towards the camera of a
     *   standard view, both in the view's axes; redraw: the view's own picture, at once; busy: whether VR glasses show the view
     */
    function create(view) {
      const { THREE, renderer } = view;
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
      /** @type {Array<{name: string, canvas: HTMLCanvasElement}>} */ let list = [];
      let timer = 0; let frame = 0; let turn = 0; let gone = false;

      function draw({ name, canvas }) {
        const [wide, high] = view.size(); const w = Math.min(canvas.clientWidth, wide); const hgt = Math.min(canvas.clientHeight, high);
        if (!w || !hgt) return;
        const box = view.box(); const centre = new THREE.Vector3(...[0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2)); const reach = Math.hypot(...[0, 1, 2].map((k) => box.max[k] - box.min[k])) || 1;
        camera.position.copy(centre).addScaledVector(new THREE.Vector3().fromArray(view.direction(name)).normalize(), reach * 2); camera.lookAt(centre); camera.updateMatrixWorld();
        const e = camera.matrixWorld.elements; const tall = heightOf(box, [e[0], e[1], e[2]], [e[4], e[5], e[6]], w / hgt);
        camera.top = tall / 2; camera.bottom = -tall / 2; camera.right = tall / 2 * w / hgt; camera.left = -camera.right; camera.far = reach * 4; camera.updateProjectionMatrix();
        if (view.cull) { view.cull.cullScale.value = hgt / tall; view.cull.cullPersp.value = 0; }
        const ratio = renderer.getPixelRatio(); const gl = renderer.domElement;
        renderer.setScissorTest(true); renderer.setScissor(0, 0, w, hgt); renderer.setViewport(0, 0, w, hgt);
        try {
          renderer.render(view.scene, camera);
          const [pw, ph] = [w, hgt].map((v) => Math.max(1, Math.floor(v * ratio))); canvas.width = pw; canvas.height = ph;
          const g = canvas.getContext('2d'); if (g) g.drawImage(gl, 0, gl.height - ph, pw, ph, 0, 0, pw, ph);
        } finally { renderer.setScissorTest(false); renderer.setViewport(0, 0, wide, high); view.redraw(); }
        canvas.setAttribute('data-model-side-drawn', String(++turn));
      }
      function run(left) {
        cancelAnimationFrame(frame); if (!left.length || gone) return;
        frame = requestAnimationFrame(() => { if (gone || view.busy()) return; draw(left[0]); run(left.slice(1)); });
      }
      /** Something in the picture has changed. */
      function changed() { if (!list.length || gone) return; clearTimeout(timer); cancelAnimationFrame(frame); timer = setTimeout(() => run(list), REST); }
      return {
        changed,
        /** The canvases to draw, each by the name of a standard view; null for none. @param {Array<{name: string, canvas: HTMLCanvasElement}>|null} next */
        set(next) { list = next || []; clearTimeout(timer); cancelAnimationFrame(frame); changed(); },
        dispose() { gone = true; clearTimeout(timer); cancelAnimationFrame(frame); },
      };
    }
    return { create, heightOf };
  });
})();
