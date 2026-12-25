// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Single faces of an element laid in the choice's colour over a model in 3D, with their edges drawn, for the form that colours them
 * (ui/bearbeta/face-colours). A face is its loops of corners, the outer first and then its holes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-faces', [], () => {
    /**
     * @param {{THREE: any, place: (p: number[]) => number[], tokens: any, changed: () => void}} view `place`: a point of the model in the view's coordinates
     * @returns {{group: any, set: (faces: number[][][][]|null) => number, dispose: () => void}}
     */
    function create(view) {
      const { THREE } = view;
      const group = new THREE.Group();
      const colour = new THREE.Color(view.tokens.accent);
      const fill = new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const line = new THREE.LineBasicMaterial({ color: colour, depthTest: false, transparent: true });
      const clear = () => { while (group.children.length) group.children.pop().geometry.dispose(); };
      const geometry = (values) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
      /** Draws faces, replacing those before; null clears them. @returns {number} how many were drawn */
      function set(faces) {
        clear();
        const tris = []; const edges = [];
        for (const loops of faces || []) {
          const P = loops.map((l) => l.map((p) => view.place(p))); const outer = P[0]; const n = [0, 0, 0];
          for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) for (let k = 0; k < 3; k++) { const a = (k + 1) % 3; const b = (k + 2) % 3; n[k] += (outer[j][a] - outer[0][a]) * (outer[i][b] - outer[0][b]) - (outer[j][b] - outer[0][b]) * (outer[i][a] - outer[0][a]); }
          // Divided as seen along the axis the face is steepest to.
          const size = n.map(Math.abs); const drop = size.indexOf(Math.max(...size)); const u = (drop + 1) % 3; const v = (drop + 2) % 3;
          const flat = P.map((l) => l.map((p) => new THREE.Vector2(p[u] - outer[0][u], p[v] - outer[0][v]))); const all = P.flat();
          for (const t of THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1))) for (const i of t) tris.push(...all[i]);
          for (const l of P) for (let i = 0, j = l.length - 1; i < l.length; j = i++) edges.push(...l[j], ...l[i]);
        }
        if (tris.length) {
          const body = new THREE.Mesh(geometry(tris), fill); const rim = new THREE.LineSegments(geometry(edges), line); body.renderOrder = 6; rim.renderOrder = 10;
          group.add(body, rim);
        }
        view.changed();
        return (faces || []).length;
      }
      return { group, set, dispose: () => { clear(); fill.dispose(); line.dispose(); } };
    }
    return { create };
  });
})();
