// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where an object's own origin is best put (P-2707): the point its ObjectPlacement gives, from which its shape and its parts are measured
 * and which is not the model's. IFC states the axes of doors, windows, walls, columns, beams and slabs; where the origin of furniture, a
 * sign, a fixture or an assembly lies it leaves open, so that is the app's proposal and no fault. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/object-origin', [], () => {
    /** How far from the shape the origin may lie before it is told: a share of the object's greatest measure, and metres at least. */
    const FAR = { share: 0.5, least: 0.3 };
    /** An origin this near the proposed place lies on it (m). */ const ON = 0.01;
    /** Over this height a sign is taken to have its own post (m). */ const POST = 1.2;
    /** The kinds: what is fastened by its back, what stands with its back to a wall and what hangs in a ceiling. @type {Array<[RegExp, string]>} */
    const KINDS = [
      [/^Ifc(Door|Window)/, 'fill'], [/^IfcWall/, 'wall'], [/^Ifc(Column|Beam|Member|Pile)/, 'axis'], [/^Ifc(Slab|Roof|Covering)/, 'flat'],
      [/^Ifc(Outlet|SwitchingDevice|SpaceHeater|Alarm|Controller|ElectricDistributionBoard|UnitaryControlElement)/, 'mount'],
      [/^IfcSanitaryTerminal/, 'back'], [/^Ifc(LightFixture|AirTerminal|FireSuppressionTerminal)$/, 'ceiling'],
    ];
    /** The kinds whose axes IFC states; the app proposes no other place for them. */ const STATED = new Set(['fill', 'wall', 'axis', 'flat']);
    /** @typedef {{min: number[], max: number[]}} Box in the object's own coordinates, metres */

    /** @param {string} cls an element's or a type's class @param {Box|null} [box] @returns {string} fill|wall|axis|flat|mount|back|ceiling|floor */
    function kindOf(cls, box) {
      const name = String(cls || '').replace(/(Type|Style)$/, '').replace(/StandardCase$/, '');
      if (name === 'IfcSign') return box && box.max[2] - box.min[2] > POST ? 'floor' : 'mount';
      const hit = KINDS.find(([re]) => re.test(name)); return hit ? hit[1] : 'floor';
    }
    /** The proposed origin in the object's own coordinates; null for a kind that IFC states the axes of. The front is towards -Y. @param {string} kind @param {Box} box @returns {number[]|null} */
    function placeOf(kind, box) {
      if (STATED.has(kind)) return null;
      const mid = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
      if (kind === 'mount') return [mid[0], box.max[1], mid[2]];
      if (kind === 'back') return [mid[0], box.max[1], box.min[2]];
      return [mid[0], mid[1], kind === 'ceiling' ? box.max[2] : box.min[2]];
    }
    /**
     * What is said of an object's origin. at: the proposed place, null for none; on: whether the origin lies there; away: how far the origin lies
     * from the shape; far: whether that is so far that it is told. @param {string} cls @param {Box|null} box null when the shape is not drawn
     * @returns {{kind: string, stated: boolean, at: number[]|null, on: boolean, away: number, far: boolean}}
     */
    function told(cls, box) {
      const kind = kindOf(cls, box); const stated = STATED.has(kind); if (!box) return { kind, stated, at: null, on: false, away: 0, far: false };
      const at = placeOf(kind, box); const away = Math.hypot(...[0, 1, 2].map((k) => Math.max(box.min[k], -box.max[k], 0)));
      const size = Math.max(...[0, 1, 2].map((k) => box.max[k] - box.min[k]));
      return { kind, stated, at, on: !!at && Math.hypot(...at) <= ON, away, far: away > Math.max(FAR.least, FAR.share * size) };
    }
    return { kindOf, placeOf, told, FAR };
  });
})();
