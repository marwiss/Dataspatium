// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's wholes and their parts (IfcRelAggregates between elements, in any number of levels; P-944 to P-947), read from its
 * structures (data/ifc-step `structures`, a federation's too): what lies in what, which assemblies share a type (IfcElementAssemblyType)
 * and so are alike, and what can be done with the elements chosen. Nothing here changes the model or draws.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-wholes', [], () => {
    const ASSEMBLY = /^IfcElementAssembly$/i;
    /**
     * @typedef {{read: any, nodes: Record<string, any>, up: Map<number, number>, down: Map<number, number[]>, along: Map<number, number[]>, typeOf: Map<number, number>, ofType: Map<number, number[]>}} Wholes
     * up: an element's whole; down: a whole's parts; along: what goes with an element (its openings with their doors, what is nested in
     * it); typeOf and ofType: an assembly's type and a type's assemblies.
     */
    /** @param {any} read @returns {Wholes} */
    function indexOf(read) {
      const st = (read && read.structures) || {}; const nodes = (read && read.nodes) || {};
      const up = new Map(); const down = new Map(); const along = new Map(); const typeOf = new Map(); const ofType = new Map();
      const push = (map, key, value) => { const l = map.get(key); if (l) l.push(value); else map.set(key, [value]); };
      for (const [p, c] of st.assemblies || []) if (typeof p === 'number' && typeof c === 'number' && !up.has(c)) { up.set(c, p); push(down, p, c); }
      for (const list of [st.openings, st.nesting]) for (const [p, c] of list || []) if (typeof p === 'number' && typeof c === 'number') push(along, p, c);
      for (const [ty, o] of st.types || []) if (typeof ty === 'number' && nodes[o] && ASSEMBLY.test(nodes[o].c)) { typeOf.set(o, ty); push(ofType, ty, o); }
      return { read, nodes, up, down, along, typeOf, ofType };
    }
    /** The wholes an element lies in, the nearest first. @param {Wholes} ix @param {number} id @returns {number[]} */
    function chain(ix, id) {
      const out = [];
      for (let x = ix.up.get(id); x !== undefined && x !== id && !out.includes(x); x = ix.up.get(x)) out.push(x);
      return out;
    }
    /** Everything in a whole, itself too, down through its parts and what goes with them. @param {Wholes} ix @param {number} id @returns {number[]} */
    function within(ix, id) {
      const out = new Set([id]); const stack = [id];
      while (stack.length) { const x = /** @type {number} */ (stack.pop()); for (const list of [ix.down.get(x), ix.along.get(x)]) for (const c of list || []) if (!out.has(c)) { out.add(c); stack.push(c); } }
      return Array.from(out);
    }
    /** The ids with each whole's parts beside it, so that a whole without a shape of its own is seen in them. @param {Wholes} ix @param {number[]} ids */
    const expand = (ix, ids) => Array.from(new Set(ids.flatMap((id) => (ix.down.has(id) ? within(ix, id) : [id]))));
    /**
     * The whole that going in from an element leads to: itself when it has parts; else the outermost whole it lies in, or inside
     * another the next one down towards it; null when there is none. @param {Wholes} ix @param {number} id @param {number|null} inside
     */
    function inward(ix, id, inside) {
      if (ix.down.has(id) && id !== inside) return id;
      const over = chain(ix, id);
      if (!over.length) return null;
      const at = inside === null ? -1 : over.indexOf(inside);
      return at === 0 ? null : at > 0 ? over[at - 1] : over[over.length - 1];
    }
    /** The part of `inside` that an element lies in or is, or null. @param {Wholes} ix @param {number} id @param {number} inside */
    function partTowards(ix, id, inside) { const path = [id].concat(chain(ix, id)); const at = path.indexOf(inside); return at > 0 ? path[at - 1] : null; }
    /** The other assemblies of an assembly's type. @param {Wholes} ix @param {number} id @returns {number[]} */
    const alike = (ix, id) => { const ty = ix.typeOf.get(id); return ty === undefined ? [] : (ix.ofType.get(ty) || []).filter((x) => x !== id); };

    /** The operation behind each action that changes the model. */
    const TOOLS = { here: 'add_to_assembly', move: 'add_to_assembly', out: 'remove_from_assembly', above: 'remove_from_assembly', group: 'create_assembly', dissolve: 'remove_assembly', alike: 'update_alike_assemblies', release: 'release_assemblies' };
    /**
     * What can be done with the elements chosen, in the order it is offered: enter (go in), whole (choose the whole they are parts of),
     * parts (choose its parts), here (into the whole gone into), out (to the storey), above (one level up), move (to another whole),
     * group (a whole of their own in the whole they share), dissolve, alike (the others of its type made like it), release (from its type).
     * @param {Wholes} ix @param {number[]} ids @param {number|null} inside
     * @returns {string[]}
     */
    function actionsFor(ix, ids, inside) {
      if (!ids.length) return [];
      const one = ids.length === 1 ? ids[0] : null;
      const parts = ids.every((x) => ix.up.has(x)); const shared = parts && ids.every((x) => ix.up.get(x) === ix.up.get(ids[0]));
      const assemblies = ids.every((x) => ix.nodes[x] && ASSEMBLY.test(ix.nodes[x].c));
      const over = inside === null ? [] : [inside].concat(chain(ix, inside));
      const outside = inside !== null && ids.every((x) => !over.includes(x) && !chain(ix, x).includes(inside));
      return [
        one !== null && inward(ix, one, inside) !== null ? 'enter' : '', shared && ix.up.get(ids[0]) !== inside ? 'whole' : '', one !== null && ix.down.has(one) ? 'parts' : '', outside ? 'here' : '',
        parts ? 'out' : '', parts && ids.every((x) => ix.up.has(/** @type {number} */ (ix.up.get(x)))) ? 'above' : '', parts ? 'move' : '', shared && ids.length > 1 ? 'group' : '',
        assemblies && ids.every((x) => ix.down.has(x)) ? 'dissolve' : '', one !== null && assemblies && alike(ix, one).length ? 'alike' : '', assemblies && ids.every((x) => ix.typeOf.has(x)) ? 'release' : '',
      ].filter(Boolean);
    }
    /** The whole that would be left without a part and has nothing else to be, when all of these leave it (the core refuses that); null otherwise. @param {any} ix @param {number[]} ids @returns {number|null} */
    function emptied(ix, ids) {
      for (const id of ids) { const whole = ix.up.get(id); if (whole !== undefined && (ix.nodes[whole] || {}).bare && !ASSEMBLY.test(ix.nodes[whole].c) && (ix.down.get(whole) || []).every((/** @type {number} */ x) => ids.includes(x))) return whole; }
      return null;
    }
    /**
     * The step of an action that changes the model, or null. @param {string} action @param {Array<number|string>} ids as a step names them @param {number|string|null} inside
     * @returns {{tool: string, args: any}|null}
     */
    function stepOf(action, ids, inside) {
      const tool = /** @type {any} */ (TOOLS)[action];
      if (!tool || action === 'move') return null;
      const args = action === 'here' ? { whole: inside, ids, move: true } : action === 'out' ? { ids, to: null } : action === 'above' ? { ids, to: 'whole' }
        : action === 'group' ? { ids, name: null, predefined_type: null, object_type: null, type_name: null } : action === 'alike' ? { id: ids[0], ids: null, confirm: true } : { ids };
      return { tool, args };
    }
    return { TOOLS, indexOf, chain, within, expand, inward, partTowards, alike, actionsFor, emptied, stepOf };
  });
})();
