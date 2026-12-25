// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The 3D view as a linked file's own form sees it (federation): the points, rays and faces of the view in the linked model's own
 * metres, by the matrix the file is placed with, and its elements by their own numbers instead of the federated ones.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/linked-view', ['viz/model-draw', 'data/federation'], (draw, fed) => {
    const toViewAxes = (p) => [p[0], p[2], -p[1]];
    /** @param {number[]|null} m the file's placement (data/federation mapMatrix); null: origin to origin @param {number[]} p in the shown model's metres @returns {number[]} in the linked one's */
    const inward = (m, p) => (m ? draw.toIfc(m, toViewAxes(p)) : p.slice(0, 3));
    /** The other way: a point of the linked model in the shown one's metres. @param {number[]|null} m @param {number[]} p @returns {number[]} */
    const outward = (m, p) => (m ? draw.toIfc(null, draw.fromIfc(m, p)) : p.slice(0, 3));
    /**
     * What ui/bearbeta/face-colours asks of a view, for one linked file; null without a view.
     * @param {any} handle the 3D view shown @param {number} slot the file's place among the links @param {number[]|null} matrix its placement
     */
    function of(handle, slot, matrix) {
      if (!handle) return null;
      const m = matrix && matrix.length === 16 ? matrix : null;
      return {
        tool: () => (handle.tool ? handle.tool() : null), setTool: handle.setTool ? (x) => handle.setTool(x) : undefined,
        snapIn3d: handle.snapIn3d ? (x, y, opts) => {
          const hit = handle.snapIn3d(x, y, opts); if (!hit) return null;
          const at = fed.split(Number(hit.id));
          return Object.assign({}, hit, { id: at.slot === slot ? at.id : 0, at: inward(m, hit.at) });
        } : undefined,
        rayIfc: (x, y) => {
          const ray = handle.rayIfc(x, y); const a = inward(m, ray.origin); const b = inward(m, ray.origin.map((v, k) => v + ray.direction[k]));
          const d = b.map((v, k) => v - a[k]); const n = Math.hypot(d[0], d[1], d[2]) || 1;
          return { origin: a, direction: d.map((v) => v / n) };
        },
        setFaces: handle.setFaces ? (faces) => handle.setFaces(faces && faces.map((loops) => loops.map((loop) => loop.map((p) => outward(m, p))))) : undefined,
      };
    }
    return { of, inward, outward };
  });
})();
