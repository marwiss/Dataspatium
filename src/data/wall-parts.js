// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall or a slab (core 1.138.0) whose shape is its parts (IfcRelAggregates: one built up in studs and sheets, P-2643, or an IfcWallElementedCase) as the one body it
 * is, for the checks that ask for walls: the ways through a building, the daylight, the rooms, the furniture. Its parts' triangles together
 * come under the wall's id and class, and the parts are not in the answer besides. A wall with a body of its own comes as it is, and so do
 * its parts. What shows, measures or clashes with part by part asks engines/ifc itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/wall-parts', ['data/step-pick'], (stepPick) => {
    const WALL = /^IFC(WALL|SLAB)/; /** What stands in a wall and is not of it. */ const APART = /^IFC(DOOR|WINDOW|OPENING|SPACE|VIRTUAL)/;
    /** The parts at any depth of each wall that has parts, and every named element's class. @param {any} picked step-pick's answer for IfcRelAggregates */
    function wallsOf(picked) {
      const down = new Map(); const cls = (/** @type {number} */ id) => String((picked.names[id] || [])[0] || '');
      for (const [, , a] of picked.records) { const whole = a[4] && a[4].r; if (!whole) continue; down.set(whole, (down.get(whole) || []).concat(stepPick.refsOf(a[5]))); }
      const walls = new Map();
      for (const id of down.keys()) {
        if (!WALL.test(cls(id))) continue;
        const parts = []; const seen = new Set([id]); const queue = down.get(id).slice();
        while (queue.length) { const p = queue.shift(); if (seen.has(p) || APART.test(cls(p))) continue; seen.add(p); parts.push(p); queue.push(...(down.get(p) || [])); }
        walls.set(id, parts);
      }
      return { walls, cls };
    }
    /** Several bodies as one. @param {number} id @param {string} type @param {any[]} list */
    function together(id, type, list) {
      const pos = new Float64Array(list.reduce((n, b) => n + b.pos.length, 0)); const ix = new Uint32Array(list.reduce((n, b) => n + b.ix.length, 0)); let p = 0; let i = 0;
      for (const b of list) { pos.set(b.pos, p); for (let k = 0; k < b.ix.length; k++) ix[i + k] = b.ix[k] + p / 3; p += b.pos.length; i += b.ix.length; }
      return { id, type, pos, ix };
    }
    /**
     * As engines/ifc's `bodies`, with each wall that has no body of its own drawn by its parts.
     * @param {any} ifc engines/ifc @param {Uint8Array} bytes @param {string[]} types @param {{engine?: string, ids?: number[]}} [options]
     * @returns {Promise<Array<{id: number, type: string, pos: Float64Array, ix: Uint32Array}>>}
     */
    async function bodies(ifc, bytes, types, options = {}) {
      if (!types.some((x) => WALL.test(x))) return ifc.bodies(bytes, types, options);
      const { walls, cls } = wallsOf(await stepPick.pick(bytes, { classes: ['IFCRELAGGREGATES'], names: ['IFCRELAGGREGATES'] }));
      const asked = new Set(types); const only = options.ids ? new Set(options.ids) : null; const owner = new Map();
      for (const [id, parts] of walls) if (asked.has(cls(id)) && (!only || only.has(id))) for (const p of parts) owner.set(p, id);
      if (!owner.size) return ifc.bodies(bytes, types, options);
      const more = Array.from(new Set(types.concat(Array.from(owner.keys(), cls).filter(Boolean))));
      const got = await ifc.bodies(bytes, more, only ? Object.assign({}, options, { ids: Array.from(new Set([...only, ...owner.keys()])) }) : options);
      const own = new Set(got.filter((/** @type {any} */ b) => walls.has(b.id) && b.ix.length > 2).map((/** @type {any} */ b) => b.id)); const out = []; const by = new Map();
      for (const b of got) {
        const w = owner.get(b.id);
        if (w !== undefined && !own.has(w)) { if (b.ix.length > 2) { const l = by.get(w); if (l) l.push(b); else by.set(w, [b]); } continue; }
        if (asked.has(b.type) && (!only || only.has(b.id)) && !by.has(b.id)) out.push(b);
      }
      return out.filter((b) => !by.has(b.id)).concat(Array.from(by, ([id, list]) => together(id, cls(id), list)));
    }
    return { bodies, wallsOf };
  });
})();
