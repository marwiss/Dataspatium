// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ids of a change set's steps, found in one place for every operation: a field takes ids where the catalogue's schema (ai/model-ops)
 * lets it be a number or a text, and a GlobalId or a ref (new-1) is one wherever else it stands, save in what the person has written.
 * ai/write-tools' describeParts lays a mark in the place of each while the step is put in words, and the name in the mark's place after.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/step-names', ['ai/model-ops', 'ai/many-steps'], (catalogue, many) => {
    const GUID = /^[0-3][0-9A-Za-z_$]{21}$/; const REF = /^new-[1-9]\d*$/;
    /** Where a mark stands: one character of Unicode's private use, so that a text cut short never cuts a mark. */
    const FIRST = 0xE000; const MOST = 6000; const MARKS = /[\uE000-\uF8FF]/;
    /** What a step keeps of itself, and what is the person's words. */
    const OWN = new Set(['tool', 'operation', 'ref', 'refs', 'app']); const WORDS = new Set(['name', 'description', 'long_name', 'text', 'purpose', 'title', 'identification']);
    /** @type {Map<string, any>} */ const schemas = new Map(catalogue.TOOLS.map((x) => [x.name, x.parameters]));
    const kinds = (s) => (s ? [s].concat(s.anyOf || []) : []);
    /** Whether a field takes ids: a number or a text. @param {any} s */
    const takesId = (s) => { const types = kinds(s).flatMap((x) => x.type || []); return types.includes('integer') && types.includes('string'); };
    const field = (s, key) => { for (const x of kinds(s)) if (x.properties && x.properties[key]) return x.properties[key]; return null; };
    const items = (s) => { for (const x of kinds(s)) if (x.items) return x.items; return null; };

    /**
     * A step with every id in it through f: a STEP id as a number, a GlobalId or a ref as a text; the rest is as it was.
     * @param {any} op @param {(id: number|string) => any} f @returns {any}
     */
    function map(op, f) {
      const walk = (v, s) => {
        if (typeof v === 'number') return Number.isInteger(v) && v > 0 && takesId(s) ? f(v) : v;
        if (typeof v === 'string') return REF.test(v) || GUID.test(v) ? f(v) : takesId(s) && /^[1-9]\d*$/.test(v) ? f(Number(v)) : v;
        if (Array.isArray(v)) return v.map((x) => walk(x, items(s)));
        if (!v || typeof v !== 'object') return v;
        // A value of set_entity_attributes that points at a record: {ref}.
        if ('ref' in v && Object.keys(v).length === 1) return { ref: typeof v.ref === 'number' ? f(v.ref) : walk(v.ref, null) };
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, WORDS.has(k) && typeof x === 'string' ? x : walk(x, field(s, k))]));
      };
      const step = (o, s) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, OWN.has(k) || (WORDS.has(k) && typeof x === 'string') ? x : walk(x, field(s, k))]));
      if (op.tool !== many.TOOL) return step(op, schemas.get(op.tool));
      const s = schemas.get(op.operation);
      return Object.assign({}, op, op.common ? { common: step(op.common, s) } : {}, { items: (op.items || []).map((x) => step(x, s)) });
    }
    /** The ids a step names, each once. @param {any} op @returns {Array<number|string>} */
    function keysOf(op) { const out = new Set(); map(op, (id) => { out.add(id); return id; }); return Array.from(out); }
    /** The places of the catalogue that take ids, as [operation, path], [] for a list's items; for the tests. */
    function places() {
      const out = [];
      const walk = (tool, s, path) => {
        if (takesId(s)) out.push([tool, path]);
        for (const x of kinds(s)) { for (const [k, v] of Object.entries(x.properties || {})) walk(tool, v, path ? path + '.' + k : k); if (x.items) walk(tool, x.items, path + '[]'); }
      };
      for (const [tool, s] of schemas) walk(tool, s, '');
      return out;
    }

    /**
     * A text with marks as its parts: what is said as it is, and each named thing apart with its tip.
     * @param {string} text @param {Array<{text: string, tip?: string, name?: string, word?: string}>} named by the marks' order; `name` without the
     *   class is used where the word before says the class already ("väggen V1") @returns {Array<string|{text: string, tip: string}>}
     */
    function parts(text, named) {
      const out = []; let said = '';
      for (const piece of text.split(/([\uE000-\uF8FF])/)) {
        const x = MARKS.test(piece) ? named[piece.charCodeAt(0) - FIRST] : null;
        // A list's # before a record's number goes with the number.
        if (!x) { if (piece) out.push(piece); continue; }
        const before = out[out.length - 1];
        if (typeof before === 'string') out[out.length - 1] = before.replace(/#$/, '');
        const last = typeof before === 'string' && /([\p{L}]+) $/u.exec(before);
        // In a list the word before the first says the class of them all.
        const listed = typeof before === 'string' && before === ', ' && said === x.word;
        said = x.name && x.word && (listed || (last && last[1].toLowerCase().startsWith(x.word.toLowerCase()))) ? x.word : '';
        out.push(Object.assign({ text: said ? x.name : x.text, tip: x.tip || '' }, x.many && !said ? { many: x.many } : {}));
      }
      return out.filter((x) => x !== '');
    }
    return { map, keysOf, places, parts, mark: (/** @type {number} */ i) => String.fromCharCode(FIRST + i), MOST, MARKS, REF, GUID };
  });
})();
