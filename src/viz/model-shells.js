// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The insulation that pipes and ducts only have in their material, over a model in 3D (P-1809, analysis/profile-insulation `shells`):
 * see-through round each part, with its edges. It is no element: it is not picked and not counted, it is shown and hidden with its
 * part, and the section cuts it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-shells', [], () => {
    /** @param {{THREE: any, place: (p: number[]) => number[], tokens: any, changed: () => void}} view `place`: a point of the model in the view's coordinates */
    function create(view) {
      const { THREE } = view; const group = new THREE.Group(); const color = new THREE.Color(view.tokens.muted);
      const fill = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
      const line = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 });
      const clear = () => { while (group.children.length) group.children.pop().geometry.dispose(); };
      let visible = /** @type {Set<number>|null} */ (null);
      const seen = (/** @type {any} */ x) => { x.visible = !visible || visible.has(x.userData.of); };
      /** Draws the insulation, replacing what was drawn. @param {Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>|null} list in the model's coordinates @returns {number} */
      function set(list) {
        clear();
        for (const s of list || []) {
          const pos = new Float32Array(s.pos.length); for (let k = 0; k < s.pos.length; k += 3) pos.set(view.place([s.pos[k], s.pos[k + 1], s.pos[k + 2]]), k);
          const body = new THREE.BufferGeometry(); body.setAttribute('position', new THREE.BufferAttribute(pos, 3)); body.setIndex(Array.from(s.ix)); body.computeVertexNormals();
          for (const [x, order] of /** @type {Array<[any, number]>} */ ([[new THREE.Mesh(body, fill), 6], [new THREE.LineSegments(new THREE.EdgesGeometry(body, 25), line), 7]])) { x.renderOrder = order; x.userData.of = Number(s.id); seen(x); group.add(x); }
        }
        view.changed();
        return group.children.length / 2;
      }
      /** Only the insulation of these parts; null for all. @param {number[]|null} ids */
      function show(ids) { visible = ids ? new Set(ids.map(Number)) : null; group.children.forEach(seen); }
      /** @param {any[]|null} planes */
      function clip(planes) { fill.clippingPlanes = planes; line.clippingPlanes = planes; }
      return { group, set, show, clip, dispose: () => { clear(); fill.dispose(); line.dispose(); } };
    }
    return { create };
  });
})();
