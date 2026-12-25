// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Installations named in pure IFC (P-1607): a system's designation is the Name of its IfcDistributionSystem (LB01, with the plain words
 * in LongName and its kind in PredefinedType), a type's is the Name of the type, and the single object's is its Tag. Classes such as
 * BSAB, CoClass or Aff are IfcClassificationReferences on the system or the type. No property set of our own is read or written.
 *
 * `of` reads that from data/ifc-step `structures` and the element table: the systems with their parts, the parts' types, what has no
 * name and the Tags that several parts share. `suggest` proposes Tags of the form system-type-number (LB01-K1-001). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/system-names', ['data/run-line', 'data/model-structure'], (runLine, structure) => {
    /** The running number's digits, and the steps' and a Tag's most. */
    const DIGITS = 3; const STEP = 500; const LENGTH = 255;
    const collator = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' });
    const byName = (/** @type {any} */ a, /** @type {any} */ b) => collator.compare(a.name, b.name) || a.id - b.id;

    /**
     * @param {any} read data/ifc-step `structures` of the file @param {Array<{id: number, guid: string, typ: string, namn: string, tagg: string}>} rows its elements
     * @returns {{systems: any[], types: any[], parts: any[], duplicates: any[], several: number, outside: number, untyped: number, findings: number}}
     *   systems and types {id, name, long, kind, cls, n, classes}, parts {element, system, type} by names; several: parts in more than one system, which count as in the one with the fewest parts; outside: parts in no system
     */
    function of(read, rows) {
      const nodes = (read && read.nodes) || {}; const S = (read && read.structures) || {};
      const up = new Map(); const classes = new Map();
      for (const [p, c] of S.classification || []) if ((nodes[c] || {}).c === 'IfcClassificationReference') { if (!up.has(c)) up.set(c, p); } else classes.set(c, (classes.get(c) || []).concat([p]));
      const classOf = (/** @type {any} */ id) => { let top = id; const seen = new Set(); while (up.has(top) && !seen.has(top)) { seen.add(top); top = up.get(top); } const own = (nodes[id] || {}).n || ''; const system = top !== id && (nodes[top] || {}).c === 'IfcClassification' ? nodes[top].n : ''; return [system, own].filter(Boolean).join(': '); };
      const facts = (/** @type {number} */ id, /** @type {number} */ n) => { const x = nodes[id] || {}; return { id, name: String(x.n || '').trim(), long: x.l || '', kind: x.p || '', cls: x.c || '', n, classes: (classes.get(id) || []).map(classOf).filter(Boolean) }; };
      const flows = (rows || []).filter((r) => runLine.isFlow(r.typ)); const at = new Map(flows.map((r) => [Number(r.id), r]));
      const within = structure.systemsIn(read); const come = (/** @type {number} */ id) => { let n = 0; const todo = (within.parts.get(id) || []).slice(); while (todo.length) { n++; todo.push(...(within.parts.get(todo.pop()) || [])); } return n; };
      const systems = Array.from(within.members, ([id, list]) => facts(id, list.reduce((n, x) => n + 1 + come(x), 0))).sort(byName); const systemAt = new Map(systems.map((s) => [s.id, s]));
      const often = new Map(); for (const list of within.members.values()) for (const x of new Set(list)) often.set(x, (often.get(x) || 0) + 1);
      const typeOf = new Map(); const held = new Map();
      for (const [p, c] of S.types || []) if (at.has(c) && !typeOf.has(c)) { typeOf.set(c, p); held.set(p, (held.get(p) || 0) + 1); }
      const types = Array.from(held, ([id, n]) => facts(id, n)).sort(byName); const typeAt = new Map(types.map((x) => [x.id, x]));
      const parts = flows.map((element) => { const id = Number(element.id); return { element, system: within.of.has(id) ? systemAt.get(within.of.get(id)).name : null, type: typeOf.has(id) ? typeAt.get(typeOf.get(id)).name : null }; });
      const tags = new Map(); for (const r of flows) { const tag = String(r.tagg || '').trim(); if (tag) tags.set(tag, (tags.get(tag) || []).concat([r])); }
      const duplicates = Array.from(tags, ([tag, elements]) => ({ tag, elements })).filter((x) => x.elements.length > 1).sort((a, b) => collator.compare(a.tag, b.tag));
      return { systems, types, parts, duplicates, several: flows.filter((r) => (often.get(Number(r.id)) || 0) > 1).length, outside: parts.filter((x) => x.system === null).length, untyped: parts.filter((x) => x.type === null).length,
        findings: duplicates.length + systems.filter((s) => !s.name).length + types.filter((x) => !x.name).length };
    }

    /**
     * Tags for the parts that have a named system and a named type: system-type-number, past the numbers the model has. A part that has
     * such a Tag already keeps it, and one with another Tag too unless `replace`. @param {any} found of()'s @param {{replace?: boolean}} [o]
     * @returns {{items: Array<{element: any, tag: string}>, kept: number, unnamed: number}} kept: with another Tag, unnamed: without a system or type to name it after
     */
    function suggest(found, o = {}) {
      const used = new Set(found.parts.map((/** @type {any} */ x) => String(x.element.tagg || '').trim())); const next = new Map(); const items = []; let kept = 0; let unnamed = 0;
      const wanted = found.parts.filter((/** @type {any} */ x) => { if (x.system && x.type) return true; unnamed++; return false; }).map((/** @type {any} */ x) => ({ element: x.element, prefix: `${x.system}-${x.type}-` }))
        .sort((/** @type {any} */ a, /** @type {any} */ b) => collator.compare(a.prefix, b.prefix) || Number(a.element.id) - Number(b.element.id));
      const twice = new Set(found.duplicates.flatMap((/** @type {any} */ x) => x.elements.slice(1).map((/** @type {any} */ e) => Number(e.id))));
      for (const { element, prefix } of wanted) {
        const tag = String(element.tagg || '').trim(); const own = tag.startsWith(prefix) && /^\d+$/.test(tag.slice(prefix.length));
        if (own && !twice.has(Number(element.id))) continue;
        if (tag && !own && !o.replace) { kept++; continue; }
        let n = next.get(prefix) || 1; const at = () => prefix + String(n).padStart(DIGITS, '0');
        while (used.has(at())) n++;
        if (at().length <= LENGTH) { used.add(at()); items.push({ element, tag: at() }); }
        next.set(prefix, n + 1);
      }
      return { items, kept, unnamed };
    }
    /** The proposals as steps that write them in Tag. @param {Array<{element: any, tag: string}>} items @returns {Array<{tool: string, args: any}>} */
    function stepsOf(items) {
      const out = []; for (let i = 0; i < items.length; i += STEP) out.push({ tool: 'set_attributes', args: { items: items.slice(i, i + STEP).map((x) => ({ id: Number(x.element.id), tag: x.tag })) } });
      return out;
    }
    return { of, suggest, stepsOf };
  });
})();
