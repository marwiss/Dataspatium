// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One object of a model by itself (P-2638), read from the model's structures as data/model-wholes reads them: its parts in several
 * levels (IfcRelAggregates) with those alike as one row, what it is a part of, and where its type is used. Nothing here changes the
 * model or draws.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/object-parts', ['data/model-wholes'], (wholes) => {
    /** The classes whose material may be layers, shown as layers under what has no parts of its own. */
    const LAYERED = /^Ifc(Wall|WallStandardCase|WallElementedCase|Slab|SlabStandardCase|SlabElementedCase|Roof|Covering|Plate|PlateStandardCase)$/i;
    /** Types of places are not opened by themselves: a room is no object made of parts. */
    const PLACE_TYPE = /^Ifc(Space|SpatialZone)(Type|Style)$/i;
    /**
     * What data/model-wholes reads, with every element's type (`typeBy`, and `usedBy` a type's occurrences), not only the assemblies',
     * and what is nested in an element (`nest`); a type without occurrences has an empty list. @param {any} read @returns {any}
     */
    function indexOf(read) {
      const st = (read && read.structures) || {}; const base = wholes.indexOf(read);
      const nest = new Map(); const typeBy = new Map(); const usedBy = new Map();
      const push = (map, key, value) => { const l = map.get(key); if (l) l.push(value); else map.set(key, [value]); };
      for (const [p, c] of st.nesting || []) if (typeof p === 'number' && typeof c === 'number') push(nest, p, c);
      for (const [ty, o] of st.types || []) if (typeof ty === 'number' && typeof o === 'number' && base.nodes[ty] && base.nodes[o] && !typeBy.has(o)) { typeBy.set(o, ty); push(usedBy, ty, o); }
      // The types that nothing is of, which the reading tells apart; a type of the file has a GlobalId there.
      for (const ty of (read && read.alone && read.alone.types) || []) if (typeof ty === 'number' && base.nodes[ty] && !usedBy.has(ty)) usedBy.set(ty, []);
      return Object.assign(base, { nest, typeBy, usedBy, typeParts: (read && read.typeParts) || {} });
    }
    /** The types of what a type is made of, in every level (P-2635). @param {Record<string, any[]>} typeParts @param {number} type @returns {number[]} */
    function typesWithin(typeParts, type) {
      const out = new Set(); const stack = [type];
      while (stack.length) for (const p of (typeParts || {})[String(stack.pop())] || []) if (p.t !== null && p.t !== type && !out.has(p.t)) { out.add(p.t); stack.push(p.t); }
      return Array.from(out);
    }
    /** The parts of a type right under it, those of one type as one: what each occurrence of it has. @param {any} ix @param {number} type @returns {Array<{type: number|null, name: string, cls: string, n: number}>} */
    function madeOf(ix, type) {
      const by = new Map();
      for (const p of ix.typeParts[String(type)] || []) { const key = p.t === null ? 'p:' + p.id : 't:' + p.t; const g = by.get(key); if (g) g.n++; else by.set(key, { type: p.t, name: p.n || p.c, cls: p.c, n: 1 }); }
      return Array.from(by.values()).map((g) => (g.n > 1 && g.type !== null && ix.nodes[g.type] ? Object.assign(g, { name: nameOf(ix, g.type) }) : g));
    }
    /** The types that a type is a part of. @param {any} ix @param {number} type @returns {number[]} */
    const typesOver = (ix, type) => Object.keys(ix.typeParts).filter((id) => ix.typeParts[id].some((/** @type {any} */ p) => p.t === type)).map(Number).filter((id) => ix.nodes[id]);
    const nameOf = (ix, id) => { const n = ix.nodes[id]; return (n && (n.n || n.c)) || String(id); };
    /** An object, its parts in every level and what is nested in them: what is drawn when it is shown by itself. A wall's doors are not in it. @param {any} ix @param {number} id @returns {number[]} */
    function within(ix, id) {
      const out = new Set([id]); const stack = [id];
      while (stack.length) { const x = /** @type {number} */ (stack.pop()); for (const list of [ix.down.get(x), ix.nest.get(x)]) for (const c of list || []) if (!out.has(c)) { out.add(c); stack.push(c); } }
      return Array.from(out);
    }
    /** What makes two parts alike: the class, the type (or the name without one) and the same parts under them. @param {any} ix @param {number} id @param {number[]} over */
    function signOf(ix, id, over = []) {
      if (over.includes(id)) return '';
      const n = ix.nodes[id] || {}; const ty = ix.typeBy.get(id);
      const parts = (ix.down.get(id) || []).map((x) => signOf(ix, x, over.concat(id))).sort();
      return JSON.stringify([n.c || '', ty === undefined ? 'n:' + (n.n || '') : 't:' + ty, parts]);
    }
    /**
     * Elements with those alike as one row, in the file's order. @param {any} ix @param {number[]} ids
     * @returns {Array<{ids: number[], id: number, name: string, cls: string, parts: number}>} parts: how many the first has right under it
     */
    function groupsOf(ix, ids) {
      const by = new Map();
      for (const id of ids) { const key = signOf(ix, id); const g = by.get(key); if (g) g.push(id); else by.set(key, [id]); }
      return Array.from(by.values()).map((list) => {
        const names = new Set(list.map((x) => nameOf(ix, x))); const ty = ix.typeBy.get(list[0]);
        return { ids: list, id: list[0], name: names.size > 1 && ty !== undefined ? nameOf(ix, ty) : nameOf(ix, list[0]), cls: String((ix.nodes[list[0]] || {}).c || ''), parts: (ix.down.get(list[0]) || []).length };
      });
    }
    /** An object's parts right under it, alike as one. @param {any} ix @param {number} id */
    const partsOf = (ix, id) => groupsOf(ix, ix.down.get(id) || []);
    /** Whether an element's material layers are shown under it: it can have them, and has no parts instead. @param {any} ix @param {number} id */
    const mayHaveLayers = (ix, id) => !ix.down.has(id) && LAYERED.test(String((ix.nodes[id] || {}).c || ''));
    /**
     * The levels from the object opened (`top`; null: from the outermost whole) down to the one shown, itself last.
     * @param {any} ix @param {number} id @param {number|null} [top] @returns {number[]}
     */
    function levels(ix, id, top = null) {
      const path = [id].concat(wholes.chain(ix, id)); const at = top === null ? -1 : path.indexOf(top);
      return (at < 0 ? path : path.slice(0, at + 1)).reverse();
    }
    /**
     * Where an object is used: its type with how many occurrences it has, and the wholes that it, or another of its type, is a part
     * right under, alike as one. @param {any} ix @param {number} id
     * @returns {{type: {id: number, name: string, count: number}|null, wholes: Array<{ids: number[], id: number, name: string, cls: string, parts: number}>, count: number, types: number}} count: how many wholes in all; types: how many types those are of
     */
    function usedIn(ix, id) {
      const ty = ix.typeBy.get(id); const same = ty === undefined ? [id] : ix.usedBy.get(ty) || [id];
      const over = Array.from(new Set(same.map((x) => ix.up.get(x)).filter((x) => x !== undefined)));
      return { type: ty === undefined ? null : { id: ty, name: nameOf(ix, ty), count: same.length }, wholes: groupsOf(ix, /** @type {number[]} */ (over)), count: over.length, types: new Set(over.map((x) => ix.typeBy.get(/** @type {number} */ (x))).filter((x) => x !== undefined)).size };
    }
    /** The types, by class and name, with how many occurrences each has. @param {any} ix @returns {Array<{cls: string, types: Array<{id: number, name: string, count: number}>}>} */
    function typesOf(ix) {
      const by = new Map();
      for (const [ty, list] of ix.usedBy) { const cls = String(ix.nodes[ty].c || ''); if (PLACE_TYPE.test(cls)) continue; if (!by.has(cls)) by.set(cls, []); by.get(cls).push({ id: ty, name: nameOf(ix, ty), count: list.length }); }
      return Array.from(by, ([cls, types]) => ({ cls, types: types.sort((a, b) => a.name.localeCompare(b.name, 'sv', { numeric: true })) })).sort((a, b) => a.cls.localeCompare(b.cls));
    }
    /** The occurrence that a type is shown through: the first that is drawn, else the first. @param {any} ix @param {number} type @param {(id: number) => boolean} [drawn] @returns {number|null} */
    function occurrenceOf(ix, type, drawn) { const list = ix.usedBy.get(type) || []; const seen = drawn ? list.find((x) => within(ix, x).some(drawn)) : undefined; return seen !== undefined ? seen : list.length ? list[0] : null; }
    return { indexOf, typesWithin, madeOf, typesOver, nameOf, within, groupsOf, partsOf, mayHaveLayers, levels, usedIn, typesOf, occurrenceOf, PLACE_TYPE };
  });
})();
