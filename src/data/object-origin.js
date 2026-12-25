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
    /** An origin this near the proposed place lies on it (m): the shape's points are read with less than a millimetre's error. */ const ON = 0.002;
    /** A direction turned less than this from the vertical is upright (its cosine). */ const UPRIGHT = 0.99999;
    /** Over this height a sign is taken to have its own post (m). */ const POST = 1.2;
    /** The kinds: what is fastened by its back, what stands with its back to a wall and what hangs in a ceiling. @type {Array<[RegExp, string]>} */
    const KINDS = [
      [/^Ifc(Door|Window)/, 'fill'], [/^IfcWall/, 'wall'], [/^Ifc(Column|Beam|Member|Pile)/, 'axis'], [/^Ifc(Slab|Roof|Covering)/, 'flat'], [/^Ifc(Stair|Ramp|Railing|CurtainWall)/, 'drawn'],
      [/^Ifc(Outlet|SwitchingDevice|SpaceHeater|Alarm|Controller|ElectricDistributionBoard|UnitaryControlElement)/, 'mount'],
      [/^IfcSanitaryTerminal/, 'back'], [/^Ifc(LightFixture|AirTerminal|FireSuppressionTerminal)$/, 'ceiling'],
    ];
    /** The kinds whose axes IFC states; their origin is not moved, nor that of what is drawn along a line (`drawn`). */ const STATED = new Set(['fill', 'wall', 'axis', 'flat']);
    /** @typedef {{min: number[], max: number[]}} Box in the object's own coordinates, metres */

    /** @param {string} cls an element's or a type's class @param {Box|null} [box] @returns {string} fill|wall|axis|flat|drawn|mount|back|ceiling|floor */
    function kindOf(cls, box) {
      const name = String(cls || '').replace(/(Type|Style)$/, '').replace(/StandardCase$/, '');
      if (name === 'IfcSign') return box && box.max[2] - box.min[2] > POST ? 'floor' : 'mount';
      const hit = KINDS.find(([re]) => re.test(name)); return hit ? hit[1] : 'floor';
    }
    /** The places in the box of what is drawn that the origin may be put at, as shares of its sides, with the front towards -Y. @type {Record<string, number[]>} */
    const SHARES = { floor: [0.5, 0.5, 0], middle: [0.5, 0.5, 0.5], ceiling: [0.5, 0.5, 1], back: [0.5, 1, 0], mount: [0.5, 1, 0.5], frontleft: [0, 0, 0], frontright: [1, 0, 0], backright: [1, 1, 0], backleft: [0, 1, 0] };
    /** Where the front is now, and the new X axis that turns it towards -Y; null: it is there. @type {Record<string, number[]|null>} */
    const FRONTS = { front: null, back: [-1, 0, 0], right: [0, 1, 0], left: [0, -1, 0] };
    /** A place's share of the box as it lies now, when the front is another side than -Y. @param {string} place @param {string} [front] @returns {number[]} */
    function shareOf(place, front = 'front') {
      const [u, v, w] = SHARES[place];
      return front === 'back' ? [1 - u, 1 - v, w] : front === 'right' ? [1 - v, u, w] : front === 'left' ? [v, 1 - u, w] : [u, v, w];
    }
    /** @param {Box} box @param {number[]} share @returns {number[]} */
    const pointOf = (box, share) => [0, 1, 2].map((k) => box.min[k] + (box.max[k] - box.min[k]) * share[k]);
    /** @typedef {{o: number[], x: number[], y: number[], z: number[]}} Frame an origin and its axes, in metres */
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (/** @type {number[]} */ v) => { const n = Math.hypot(...v); return n > 1e-9 ? v.map((c) => c / n) : null; };
    /** A frame said in another's coordinates, as the other says its own. @param {Frame} own @param {Frame} f @returns {Frame} */
    function within(own, f) {
      const way = (/** @type {number[]} */ v) => [0, 1, 2].map((k) => v[0] * own.x[k] + v[1] * own.y[k] + v[2] * own.z[k]); const at = way(f.o);
      return { o: at.map((c, k) => c + own.o[k]), x: way(f.x), y: way(f.y), z: way(f.z) };
    }
    /** A point of the old coordinates in a frame's own. @param {Frame} f @param {number[]} p @returns {number[]} */
    const pointIn = (f, p) => { const d = [0, 1, 2].map((k) => (p[k] || 0) - f.o[k]); return [dot(d, f.x), dot(d, f.y), dot(d, f.z)]; };
    /** The axes a step asks for, as the core reads them (new_frame): x is made square to z, and is another when z lies along it. @param {any} op @returns {Frame|null} */
    function frameOf(op) {
      const z = unit(op.z_axis || [0, 0, 1]); if (!z) return null;
      for (const way of op.x_axis ? [op.x_axis] : [[1, 0, 0], [0, -z[2] || -1, z[1]]]) {
        const v = unit(way); if (!v) return null; const along = dot(v, z); const flat = v.map((c, k) => c - along * z[k]); const x = Math.hypot(...flat) > 1e-6 ? unit(flat) : null;
        if (x) return { o: (op.point || [0, 0, 0]).map(Number), x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z };
      }
      return null;
    }
    /**
     * Where the steps that wait put the origin of what the names stand for, in the coordinates it has in the file drawn; null when none
     * moves it. Each move_origin counts from where the one before left it. @param {any[]} ops @param {string[]} names @returns {Frame|null}
     */
    function movedBy(ops, names) {
      let at = /** @type {Frame|null} */ (null);
      for (const op of ops) { if (op.tool !== 'move_origin' || !names.includes(String(op.id))) continue; const f = frameOf(op); if (f) at = at ? within(at, f) : f; }
      return at;
    }
    /** The kinds the app knows without a rule of their own; another class than these gets a proposal that is said to be uncertain. */
    const KNOWN = /^Ifc(Furniture|SystemFurnitureElement|FurnishingElement|ElementAssembly|Sign|TransportElement|Footing|Signal)$/;
    /** What the file says of an object that its box does not. @typedef {{overall?: number[]|null, axis?: number[]|null, hung?: boolean}} Known overall: a door's or window's width and height; axis: where a wall's axis begins; hung: a window, whose casing goes round it too */

    /**
     * The place the app gives the origin of its kind, in the object's own coordinates, and whether the origin (0, 0, 0) lies there. What a
     * door's casing, a mitred wall or a cut beam does to the box is allowed for. at is null when it cannot be told.
     * @param {string} kind @param {Box} box @param {Known} known @returns {{at: number[]|null, on: boolean}}
     */
    function placeOf(kind, box, known) {
      const mid = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2); const near = (/** @type {number[]} */ at) => ({ at, on: Math.hypot(...at) <= ON });
      if (kind === 'fill') { const [w, height] = known.overall || []; return w > 0 && height > 0 ? near([mid[0] - w / 2, 0, known.hung ? mid[2] - height / 2 : box.min[2]]) : { at: null, on: false }; }
      if (kind === 'wall') return known.axis ? near([known.axis[0], known.axis[1], box.min[2]]) : { at: null, on: false };
      if (kind === 'axis') {
        const at = [mid[0], mid[1], box.min[2]]; const wide = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]);
        return { at, on: [0, 1].every((k) => box.min[k] <= ON && box.max[k] >= -ON) && box.min[2] <= ON + wide && box.min[2] >= -ON - wide };
      }
      if (kind === 'flat') { const z = box.min[2] > ON ? box.min[2] : box.max[2] < -ON ? box.max[2] : 0; return { at: [0, 0, z], on: z === 0 }; }
      if (kind === 'drawn') return { at: null, on: false };
      return near(pointOf(box, SHARES[kind]));
    }
    /**
     * What is said of an object's origin. at: the place the app gives it, null when that cannot be told; on: whether it lies there; away: how far
     * from it; stated: IFC states the kind's axes, and its origin is not moved; sure: whether the class is one the app has a place for;
     * leans: degrees that its Z leans from the vertical, for a kind that stands upright.
     * @param {string} cls @param {Box|null} box null when the shape is not drawn @param {Known} [known] @param {number[]|null} [up] its Z axis in the model
     * @returns {{kind: string, stated: boolean, sure: boolean, at: number[]|null, on: boolean, away: number, leans: number}}
     */
    function told(cls, box, known = {}, up = null) {
      const kind = kindOf(cls, box); const stated = STATED.has(kind); const got = box ? placeOf(kind, box, /^IfcWindow/.test(String(cls)) ? { ...known, hung: true } : known) : { at: null, on: false };
      const name = String(cls || '').replace(/(Type|Style)$/, '');
      const leans = up && !['axis', 'flat', 'drawn'].includes(kind) && up[2] < UPRIGHT ? Math.acos(Math.max(-1, up[2])) * 180 / Math.PI : 0;
      return { kind, stated, sure: kind !== 'floor' || KNOWN.test(name), at: got.at, on: got.on, away: got.at && !got.on ? Math.hypot(...got.at) : 0, leans };
    }
    return { within, pointIn, movedBy, kindOf, placeOf, told, shareOf, pointOf, SHARES, FRONTS, ON };
  });
})();
