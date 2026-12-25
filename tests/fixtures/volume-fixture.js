// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Two simple volumes for the sides that are dragged (P-2447): an L of 10 x 14 m, 9 m high, and a box of 10 x 6 x 12 m drawn as a rectangle; `holed`, the L with a
 * square and a round hole through it (P-2469), and a slab of the same outline and holes 0.3 m thick. Made-up data only. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/volume-fixture', ['tests/fixtures/small-ifc'], (small) => {
    /** @param {boolean} [holed] @returns {{text: string, L: number, box: number, slab: number}} */
    function make(holed = false) {
      const m = small.start({ name: 'volymer.ifc' }); const of = (/** @type {string} */ cls) => /** @type {RegExpExecArray} */ (new RegExp(`#(\\d+)=${cls}\\(`).exec(m.text()))[1];
      const ctx = of('IFCGEOMETRICREPRESENTATIONCONTEXT'); const world = of('IFCAXIS2PLACEMENT3D');
      const points = [[0, 0], [10, 0], [10, 8], [6, 8], [6, 14], [0, 14]].map(([x, y]) => m.add(`IFCCARTESIANPOINT((${x}.,${y}.))`));
      const line = (/** @type {number[]} */ list) => m.add(`IFCPOLYLINE(${m.list(list.concat([list[0]]))})`);
      const ringed = () => { const q = [[2, 2], [2, 4], [4, 4], [4, 2]].map(([x, y]) => m.add(`IFCCARTESIANPOINT((${x}.,${y}.))`)); return [line(q), m.add(`IFCCIRCLE(#${m.add(`IFCAXIS2PLACEMENT2D(#${m.add('IFCCARTESIANPOINT((8.,4.))')},$)`)},1.)`)]; };
      const profileOf = (/** @type {number[]} */ list) => m.add(holed ? `IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#${line(list)},${m.list(ringed())})` : `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${line(list)})`);
      const profile = profileOf(points);
      const solid = m.add(`IFCEXTRUDEDAREASOLID(#${profile},#${world},#${m.add('IFCDIRECTION((0.,0.,1.))')},9.)`);
      const shape = m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`);
      const proxy = (/** @type {string} */ name, /** @type {number} */ x, /** @type {number} */ body) => m.add(`IFCBUILDINGELEMENTPROXY('${m.G()}',$,'${name}',$,$,#${m.place(x, 0, 0)},#${body},$,$)`);
      const L = proxy('Volym L', 0, shape); const box = proxy('Volym rak', 25, m.box(10, 6, 12)); let slab = 0;
      if (holed) {
        const own = [[0, 0], [10, 0], [10, 8], [6, 8], [6, 14], [0, 14]].map(([x, y]) => m.add(`IFCCARTESIANPOINT((${x}.,${y}.))`)); const plate = m.add(`IFCEXTRUDEDAREASOLID(#${profileOf(own)},#${world},#${m.add('IFCDIRECTION((0.,0.,1.))')},0.3)`);
        slab = m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place(0, 20, 0)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${plate}))`)}))`)},$,.FLOOR.)`);
      }
      m.contain(m.storeys[0], slab ? [L, box, slab] : [L, box]);
      return { text: m.text(), L, box, slab };
    }
    return { make };
  });
})();
