// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What stands in the openings of a model's walls and what is said of it (P-2546): the status of every element that has one (its own, its
 * type's, its whole's or its wall's, data/element-standing), which opening a door or a window fills and in which wall, its size, and the
 * pieces of wall in the same opening: what a hole is bricked up with, or what was taken out for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/opening-fills', ['data/datasets', 'data/element-standing', 'analysis/schedule'], (datasets, standing, schedule) => {
    /** @typedef {{opening: number, wall: number, width: number|null, height: number|null}} Fill */
    /** @typedef {{words: Map<number, string>, fills: Map<number, Fill>, pieces: Map<number, Array<{id: number, status: string}>>}} Facts words: STEP id → status; fills: a door's or a window's; pieces: opening → the walls in it */
    /** What openings say of themselves in Pset_OpeningElementCommon, which the property table leaves out. @param {(sql: string) => Promise<any[][]>} ask @param {Set<number>} openings @returns {Promise<Map<number, string>>} */
    async function holesSay(ask, openings) {
      const out = new Map(); if (!openings.size) return out;
      const refs = (/** @type {any} */ v) => (Array.isArray(v) ? v : [v]).filter((x) => x && x.r !== undefined).map((x) => Number(x.r));
      const sets = new Map((await ask("select id, attribut from _entities where upper(typ) = 'IFCPROPERTYSET' and attribut like '%Pset\\_OpeningElementCommon%' escape '\\'")).map(([id, text]) => [Number(id), refs(schedule.argsOf(String(text || ''))[4])]));
      if (!sets.size) return out;
      const props = Array.from(new Set(Array.from(sets.values()).flat())); const says = new Map();
      for (let i = 0; i < props.length; i += 500) for (const [id, text] of await ask(`select id, attribut from _entities where id in (${props.slice(i, i + 500).join(',')})`)) {
        const m = /^\(?\s*'Status'\s*,(.*)$/s.exec(String(text || '')); const word = m ? standing.wordOf(m[1].replace(/IFC\w+\(/gi, '(')) : ''; if (word) says.set(Number(id), word);
      }
      for (const [text] of await ask("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYPROPERTIES'")) {
        const m = /#(\d+)[\s)]*$/.exec(String(text || '')); const own = m && sets.get(Number(m[1])); if (!own) continue;
        const word = own.map((x) => says.get(x)).find(Boolean); if (word) for (const o of refs(schedule.argsOf(String(text))[4])) if (openings.has(o)) out.set(o, word);
      }
      return out;
    }
    /** @param {string} id the model's dataset @returns {Promise<Facts>} */
    async function read(id) {
      const { engine, meta } = await datasets.ensureOpen(id); const ask = standing.askOf(engine);
      const words = await standing.placedIn(ask); const fills = new Map(); const pieces = new Map(); const wallOf = new Map(); const pairs = [];
      const ref = (/** @type {any} */ v) => (v && v.r !== undefined ? Number(v.r) : 0);
      for (const [typ, text] of await ask("select upper(typ), attribut from _entities where upper(typ) in ('IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT')")) {
        const a = schedule.argsOf(String(text || '')); const [x, y] = [ref(a[4]), ref(a[5])]; if (!x || !y) continue;
        if (typ === 'IFCRELVOIDSELEMENT') wallOf.set(y, x); else pairs.push([x, y]);
      }
      const units = ((meta.model || {}).units) || {}; const factor = schedule.LABELS[String(units.LENGTHUNIT || 'm')] || 1; const in_ = pairs.filter(([o]) => wallOf.has(o)); const kinds = new Map();
      const ids = Array.from(new Set(in_.flatMap(([o, e]) => [e, wallOf.get(o)]))); const size = (/** @type {any} */ v) => (typeof v === 'number' && v > 0 ? v * factor : null);
      for (let i = 0; i < ids.length; i += 500) for (const [k, typ, text] of await ask(`select id, upper(typ), case when upper(typ) like 'IFCWALL%' then '' else attribut end from _entities where id in (${ids.slice(i, i + 500).join(',')})`)) kinds.set(Number(k), [String(typ), String(text || '')]);
      for (const [opening, el] of in_) {
        const [typ, text] = kinds.get(el) || ['', '']; const wall = wallOf.get(opening); if (!/^IFCWALL/.test((kinds.get(wall) || [''])[0])) continue;
        if (/^IFCWALL/.test(typ)) { if (!pieces.has(opening)) pieces.set(opening, []); pieces.get(opening).push({ id: el, status: words.get(el) || '' }); continue; }
        if (!/^IFC(DOOR|WINDOW)/.test(typ)) continue;
        const a = schedule.argsOf(text); fills.set(el, { opening, wall, width: size(a[9]), height: size(a[8]) });
      }
      for (const [opening, word] of await holesSay(ask, new Set(in_.map(([o]) => o)))) words.set(opening, word);
      return { words, fills, pieces };
    }
    return { read };
  });
})();
