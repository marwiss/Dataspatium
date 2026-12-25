// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objects made of objects, counted once (P-2644, P-2650): the one rule for the climate, the material inventory and passport, the quantity
 * lists, the schedules, the cost items and the sum of what is marked. A whole without a body of its own (IfcRelAggregates) is its parts. One
 * with a body is counted itself and its parts too, a cladding on a wall or a bar in a beam, unless its building parts fill the body: then
 * they are that body told once more, and the whole is counted in them. The climate asks which elements are counted in others
 * (`countedElsewhere`); a list still shows every element it is asked for, and only its sums leave out what they would have twice
 * (`leftOut`). Pure but for `read`, which asks the model's tables.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/counted-once', [], () => {
    /** Windows and doors are whole products in the climate database. */
    const WHOLE_PRODUCTS = new Set(['IFCWINDOW', 'IFCDOOR']);
    /** The classes a whole's body can be made of; every other part, a cladding, a reinforcing bar or a fitting, is added to the body. */
    const BUILDS = new Set(['IFCBUILDINGELEMENTPART', 'IFCWALL', 'IFCSLAB', 'IFCROOF', 'IFCPLATE', 'IFCMEMBER', 'IFCBEAM', 'IFCCOLUMN', 'IFCFOOTING', 'IFCPILE', 'IFCCOURSE', 'IFCCURTAINWALL', 'IFCDOOR', 'IFCWINDOW',
      'IFCELEMENTASSEMBLY', 'IFCBUILDINGELEMENTPROXY', 'IFCSTAIRFLIGHT', 'IFCRAMPFLIGHT', 'IFCRAILING']);
    /** The share of a whole's volume its parts are to have for them to be the body told once more. */
    const FILLED = 0.8;
    /** A class without IFC2X3's and IFC4's StandardCase and ElementedCase. @param {any} cls */
    const classKey = (cls) => String(cls || '').toUpperCase().replace(/(STANDARDCASE|ELEMENTEDCASE)$/, '');

    /** @typedef {{id: number, cls: string, parent: number|null, hasParts: boolean, body: boolean, volume: number|null}} Element */
    /**
     * Which elements are counted in others, so that nothing is counted twice and nothing is lost. A volume that is missing leaves nothing to
     * tell an added part by, so the parts are then taken for the body. With `products` a door or a window is counted whole, without its parts.
     * @param {Element[]} list @param {{products?: boolean}} [options]
     * @returns {{inParts: Set<number>, inWhole: Set<number>, covers: Map<number, number[]>}} covers: the parts each whole in `inParts` is counted in
     */
    function countedElsewhere(list, options = {}) {
      const by = new Map(list.map((e) => [e.id, e])); const parts = new Map(); const inWhole = new Set(); const covers = new Map();
      for (const e of list) if (by.has(/** @type {any} */ (e.parent))) { const l = parts.get(e.parent); if (l) l.push(e); else parts.set(e.parent, [e]); }
      /** @param {Element} e @param {Set<number>} seen its own volume, else its parts' together; null when one is not known @returns {number|null} */
      const volumeOf = (e, seen) => {
        if (e.body || !parts.has(e.id) || seen.has(e.id)) return e.volume;
        seen.add(e.id); let sum = 0; for (const p of parts.get(e.id)) { const v = volumeOf(p, seen); if (v === null) return null; sum += v; } return sum;
      };
      for (const e of list) {
        if (!e.hasParts || (options.products && WHOLE_PRODUCTS.has(classKey(e.cls)))) continue;
        const own = /** @type {Element[]} */ (parts.get(e.id) || []); const ids = (/** @type {Element[]} */ x) => x.map((p) => p.id);
        if (!e.body) { covers.set(e.id, ids(own)); continue; }
        const builds = own.filter((p) => BUILDS.has(classKey(p.cls)) && (p.body || parts.has(p.id))); if (!builds.length) continue;
        /** @type {number|null} */ let sum = 0; for (const p of builds) { const v = volumeOf(p, new Set()); sum = v === null || sum === null ? null : sum + v; }
        if (sum === null || e.volume === null || sum >= FILLED * e.volume) covers.set(e.id, ids(builds));
      }
      if (options.products) for (const e of list) {
        const seen = new Set(); let up = by.get(/** @type {any} */ (e.parent));
        while (up && !seen.has(up.id)) { if (WHOLE_PRODUCTS.has(classKey(up.cls))) { inWhole.add(e.id); break; } seen.add(up.id); up = by.get(/** @type {any} */ (up.parent)); }
      }
      return { inParts: new Set(covers.keys()), inWhole, covers };
    }

    /**
     * What a sum leaves out, so that a whole and the parts it is counted in are not both in it: the whole where all of those parts are in the
     * sum, else the parts, since the whole then says more. A list of walls only, or of boards only, keeps all of them.
     * @param {Iterable<number>} ids the elements with a value in the sum @param {Map<number, number[]>} covers countedElsewhere's @returns {Set<number>}
     */
    function leftOut(ids, covers) {
      const out = /** @type {Set<number>} */ (new Set()); if (!covers.size) return out;
      const there = new Set(ids);
      /** @param {number} id @param {Set<number>} seen @returns {boolean} */
      const told = (id, seen) => { if (there.has(id)) return true; const l = covers.get(id); if (!l || !l.length || seen.has(id)) return false; seen.add(id); return l.every((p) => told(p, seen)); };
      /** @param {number} id @param {Set<number>} seen */
      const drop = (id, seen) => { for (const p of covers.get(id) || []) if (!seen.has(p)) { seen.add(p); if (there.has(p)) out.add(p); drop(p, seen); } };
      for (const [id, l] of covers) if (there.has(id) && l.length) { if (l.every((p) => told(p, new Set([id])))) out.add(id); else drop(id, new Set([id])); }
      return out;
    }

    /** One argument of a STEP record's text, unparsed. @param {string} text @param {number} at @returns {string} */
    function argument(text, at) {
      let depth = 0; let no = 0; let from = 0; const s = text.trim(); const own = s.startsWith('(') && s.endsWith(')') ? s.slice(1, -1) : s;
      for (let i = 0; i < own.length; i++) {
        const c = own[i];
        if (c === "'") { i = own.indexOf("'", i + 1); if (i < 0) break; } else if (c === '(') depth++; else if (c === ')') depth--;
        else if (c === ',' && !depth) { if (no === at) return own.slice(from, i).trim(); no++; from = i + 1; }
      }
      return no === at ? own.slice(from).trim() : '';
    }
    /**
     * The elements of a model that are wholes or parts, as `countedElsewhere` takes them. @param {(sql: string) => Promise<any[][]>} all rows of a question to the model's tables
     * @param {(ids: number[]) => Promise<Map<number, number>>} volumesOf the volumes known of some elements @returns {Promise<Element[]>}
     */
    async function read(all, volumesOf) {
      const parent = new Map();
      for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) {
        const m = /#(\d+)\s*,\s*\(([^()]*)\)\s*\)?\s*$/.exec(String(text));
        if (m) for (const x of m[2].match(/\d+/g) || []) if (!parent.has(Number(x))) parent.set(Number(x), Number(m[1]));
      }
      if (!parent.size) return [];
      const kinds = new Map((await all("select id, typ from data where kategori = 'byggdel'")).map((r) => [Number(r[0]), String(r[1])]));
      const wholes = new Set(); const ids = new Set();
      for (const [part, whole] of parent) if (kinds.has(part) && kinds.has(whole)) { wholes.add(whole); ids.add(whole); ids.add(part); }
      if (!ids.size) return [];
      const list = Array.from(ids); const bodies = new Set();
      // IfcProduct's Representation is the seventh argument.
      for (let i = 0; i < list.length; i += 500) for (const [id, text] of await all(`select id, attribut from _entities where id in (${list.slice(i, i + 500).join(',')})`)) if (argument(String(text), 6).startsWith('#')) bodies.add(Number(id));
      const volumes = await volumesOf(list);
      return list.map((id) => { const v = volumes.get(id); return { id, cls: String(kinds.get(id)), parent: parent.has(id) && ids.has(parent.get(id)) ? parent.get(id) : null, hasParts: wholes.has(id), body: bodies.has(id), volume: typeof v === 'number' ? v : null }; });
    }
    return { FILLED, countedElsewhere, leftOut, argument, read };
  });
})();
