// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall 6 m long along x with a hole from 1 to 2 m of its length, and a door or a window that stands in it as programs place them (P-2561): with its
 * placement at a corner, in the middle, turned half round, or at its far corner with its form drawn backwards. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/placed-fills', ['tests/fixtures/small-ifc'], (small) => {
    /** How the filling is placed: `x` where along the wall, `turn` its x axis the other way, `mid` the middle of its form along its own x (null: a form without an outline). */
    const WAYS = { corner: { x: 1, turn: false, mid: 0.5 }, middle: { x: 1.5, turn: false, mid: 0 }, turned: { x: 2, turn: true, mid: 0.5 }, 'turned middle': { x: 1.5, turn: true, mid: 0 }, backwards: { x: 2, turn: false, mid: -0.5 },
      'middle without an outline': { x: 1.5, turn: false, mid: null }, 'corner without an outline': { x: 1, turn: false, mid: null } };
    /** @param {string} way one of WAYS, or '' for a hole with nothing in it @param {{door?: boolean, unread?: boolean, piece?: boolean}} [o] unread: the hole's form is one the plan does not read, piece: a wall stands in the hole */
    function make(way, o = {}) {
      const s = small.start({ name: 'plats.ifc' }); const host = s.add(`IFCWALL('${s.G()}',$,'Vagg',$,$,#${s.place(3, 0, 0)},#${s.box(6, 0.3, 3, true)},$,.SOLIDWALL.)`);
      // A form the plan has no outline of.
      const ball = () => s.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${s.add(`IFCSHAPEREPRESENTATION($,'Body','AdvancedSweptSolid',(#${s.add(`IFCSPHERE($,0.5)`)}))`)}))`); const shape = o.unread ? ball() : s.box(1, 0.5, 2);
      const hole = s.add(`IFCOPENINGELEMENT('${s.G()}',$,'Hal',$,$,#${s.place(1.5, 0, 0)},#${shape},$,.OPENING.)`); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${host},#${hole})`);
      const all = [host]; let fill = null; let piece = null;
      const fills = (/** @type {number} */ id) => { s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${hole},#${id})`); all.push(id); return id; };
      const w = /** @type {any} */ (WAYS)[way];
      if (w) {
        const at = s.add(`IFCLOCALPLACEMENT($,#${s.add(`IFCAXIS2PLACEMENT3D(#${s.add(`IFCCARTESIANPOINT((${w.x.toFixed(3)},0.,0.))`)},#${s.add('IFCDIRECTION((0.,0.,1.))')},#${s.add(`IFCDIRECTION((${w.turn ? '-1.' : '1.'},0.,0.))`)})`)})`);
        fill = fills(s.add(`IFC${o.door ? 'DOOR' : 'WINDOW'}('${s.G()}',$,'Fyllning',$,$,#${at},#${w.mid === null ? ball() : s.box(1, 0.1, 2, false, [w.mid, 0])},$,2.,1.,${o.door ? '.DOOR.,.SINGLE_SWING_LEFT.' : '.WINDOW.,$'},$)`));
      }
      if (o.piece) piece = fills(s.add(`IFCWALL('${s.G()}',$,'Bit',$,$,#${s.place(1.5, 0, 0)},#${s.box(1, 0.3, 2, true)},$,.SOLIDWALL.)`));
      s.contain(s.storeys[0], all);
      return { file: s.file(), text: s.text(), host, hole, fill, piece };
    }
    return { WAYS, make };
  });
})();
