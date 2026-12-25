// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The installations' flow over a model in 3D (P-722, analysis/network-flow): a line through each part with an arrowhead at its middle
 * the way it flows, one at each end where it flows both ways, and a mark at each open end. They show through the model, since pipes
 * lie in walls and above ceilings.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-flow', [], () => {
    /** A part shorter than this, in metres, is a line without a head (a bend, whose neighbours have theirs). */
    const LEAST = 0.15;
    /** The head's length: a share of its line, and at most, in metres. */
    const SHARE = 0.25; const MOST = 0.25;

    /**
     * The lines of an arrow as pairs of points, in the coordinates it is given in. @param {number[]} a @param {number[]} b @param {boolean} both
     * @returns {number[][]}
     */
    function linesOf(a, b, both) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(d[0], d[1], d[2]);
      const out = [a, b];
      if (l < LEAST) return out;
      const u = d.map((v) => v / l); const flat = Math.hypot(u[0], u[1]);
      // Two ways across the line, so that the head is seen from the side as well as from above.
      const v = flat > 1e-6 ? [-u[1] / flat, u[0] / flat, 0] : [1, 0, 0];
      const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const size = Math.min(MOST, l * SHARE);
      const head = (at, way) => {
        const tip = u.map((x, i) => a[i] + x * (at + way * size / 2));
        for (const [n, side] of [[v, 1], [v, -1], [w, 1], [w, -1]]) out.push(tip, tip.map((x, i) => x - u[i] * way * size + /** @type {number[]} */ (n)[i] * /** @type {number} */ (side) * size * 0.4));
      };
      if (both) { head(l * 0.75, 1); head(l * 0.25, -1); } else head(l / 2, 1);
      return out;
    }

    /**
     * @param {{THREE: any, place: (p: number[]) => number[], tokens: any, changed: () => void}} view `place`: a point of the model in the view's coordinates
     * @returns {{group: any, set: (flow: {arrows: any[], open: any[]}|null, mode?: string) => number[], dispose: () => void}}
     */
    function create(view) {
      const { THREE } = view;
      const group = new THREE.Group();
      group.renderOrder = 10;
      const look = { depthTest: false, transparent: true };
      const line = new THREE.LineBasicMaterial(Object.assign({ color: new THREE.Color(view.tokens.accent) }, look));
      const point = new THREE.PointsMaterial(Object.assign({ color: new THREE.Color(view.tokens.warn), size: 9, sizeAttenuation: false }, look));
      const geometry = (pts) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => view.place(p)), 3));
      const clear = () => { while (group.children.length) group.children.pop().geometry.dispose(); };
      /** Draws the flow, replacing what was drawn; `open` alone shows only the open ends. The numbers of arrows and of open ends drawn. */
      function set(flow, mode = 'flow') {
        clear();
        const arrows = flow && mode === 'flow' ? flow.arrows : []; const open = flow ? flow.open : [];
        if (arrows.length) group.add(new THREE.LineSegments(geometry(arrows.flatMap((x) => linesOf(x.from, x.to, x.both))), line));
        if (open.length) group.add(new THREE.Points(geometry(open.map((x) => x.at)), point));
        for (const x of group.children) x.renderOrder = 10;
        view.changed();
        return [arrows.length, open.length];
      }
      return { group, set, dispose: () => { clear(); line.dispose(); point.dispose(); } };
    }
    return { create, linesOf };
  });
})();
