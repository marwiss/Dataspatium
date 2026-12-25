// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pipes, a duct and fittings drawn as surfaces alone and without ports, as other programs export them (P-1756, P-1757): a pipe, a bend and a pipe
 * in a row, a pipe that ends inside a box of a tank, one that ends 2 cm from the bend's far neighbour, and a rectangular duct. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/skin-pipes', ['tests/fixtures/small-ifc'], (small) => {
    const minus = (a, b) => a.map((v, k) => v - b[k]); const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    /** The corners round a point across a way: 24 of a circle, or 4 of a rectangle of a width and a height. */
    function ring(at, way, size) {
      const z = unit(way); const side = unit(cross(Math.abs(z[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], z)); const up = cross(z, side);
      const flat = size.length > 1 ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * size[0] / 2, y * size[1] / 2]) : Array.from({ length: 24 }, (_, i) => [Math.cos(i * Math.PI / 12) * size[0] / 2, Math.sin(i * Math.PI / 12) * size[0] / 2]);
      return flat.map(([x, y]) => at.map((v, k) => v + side[k] * x + up[k] * y));
    }
    /** @param {{name?: string}} [options] */
    function make(options = {}) {
      const m = small.start({ name: options.name || 'ytor.ifc' }); const ids = /** @type {Record<string, number>} */ ({}); const place = m.place();
      const ctx = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},$)`);
      const point = (p) => m.add(`IFCCARTESIANPOINT((${p.map((v) => v.toFixed(6)).join(',')}))`);
      /** A body of flat faces between two rings, closed by a lid at each end. */
      const skin = (a, b) => {
        const A = a.map(point); const B = b.map(point); const n = a.length; const faces = [A.slice().reverse(), B.slice()]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]); }
        const face = (f) => m.add(`IFCFACE((#${m.add(`IFCFACEOUTERBOUND(#${m.add(`IFCPOLYLOOP(${m.list(f)})`)},.T.)`)}))`);
        const body = m.add(`IFCFACETEDBREP(#${m.add(`IFCCLOSEDSHELL(${m.list(faces.map(face))})`)})`); return m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','Brep',(#${body}))`)}))`);
      };
      const part = (key, cls, type, shape) => { ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${place},#${shape},$,.${type}.)`); };
      const run = (key, a, b, size, cls = 'IFCPIPESEGMENT') => part(key, cls, 'RIGIDSEGMENT', skin(ring(a, minus(b, a), size), ring(b, minus(b, a), size)));
      run('A', [0, 0, 0], [2, 0, 0], [0.05]); run('B', [2.1, 0, 0.1], [2.1, 0, 3], [0.05]);
      // The rings of a bend start at the same side, so that the faces between them do not cross.
      const end = ring([2, 0, 0], [1, 0, 0], [0.05]); const turned = end.map(([, y, z]) => [2.1 - z, y, 0.1]); part('Bojd', 'IFCPIPEFITTING', 'BEND', skin(end, turned));
      run('C', [0, 5, 1], [3, 5, 1], [0.05]); part('Tank', 'IFCTANK', 'STORAGE', skin(ring([3.4, 5, 0], [0, 0, 1], [1, 1]), ring([3.4, 5, 2], [0, 0, 1], [1, 1])));
      run('D', [5, 0, 0], [8, 0, 0], [0.4, 0.2], 'IFCDUCTSEGMENT');
      m.contain(m.storeys[0], Object.values(ids)); return { m, ids, file: () => m.file() };
    }
    return { make };
  });
})();
