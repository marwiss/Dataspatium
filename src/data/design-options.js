// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Design alternatives of a model (P-329): questions left open in the design ("the stair's place"), each with alternatives that are
 * named sets of the model's elements, of which one is shown at a time. IFC has no entity and no standard property for that, and a
 * group or a property set with a name of our own would be read by nobody else (B-108, B-133), so the alternatives are the app's own
 * state beside the file: `_meta.alternatives`, by the elements' GlobalId, kept quietly and over an undo as the saved views are. The
 * IFC file has all of the alternatives' elements, whichever is shown.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/design-options', ['data/datasets', 'data/model', 'data/counted-once', 'analysis/element-quantities'], (datasets, model, once, elementQuantities) => {
    const FORM = 'dataspatium-alternatives/1';
    /** The elements asked for in one query. */
    const PORTION = 500;
    /**
     * What is measured of an element, by the names of IFC's base quantities: the first one it has counts. Net and gross, before the
     * openings, are measures apart, so that one never stands for the other (P-1516).
     * @type {Record<string, string[]>}
     */
    const MEASURES = { volume: ['NetVolume', 'Volume'], grossVolume: ['GrossVolume'], area: ['NetSideArea', 'NetArea', 'Area'], grossArea: ['GrossSideArea', 'GrossArea'], length: ['Length'] };

    /** The questions in their form, whatever was kept. @param {any} kept @returns {Array<{name: string, shown: string|null, alternatives: Array<{name: string, guids: string[]}>}>} */
    function clean(kept) {
      if (!kept || kept.form !== FORM || !Array.isArray(kept.questions)) return [];
      return kept.questions.filter((q) => q && q.name).map((q) => {
        const alternatives = (Array.isArray(q.alternatives) ? q.alternatives : []).filter((a) => a && a.name).map((a) => ({ name: String(a.name), guids: [...new Set((Array.isArray(a.guids) ? a.guids : []).map(String))] }));
        return { name: String(q.name), shown: alternatives.some((a) => a.name === q.shown) ? String(q.shown) : null, alternatives };
      });
    }
    /** The questions kept with a model. @param {string} id */
    const read = async (id) => clean((await datasets.ensureOpen(id)).meta.alternatives);
    /** @param {string} id @param {any[]} questions @param {boolean} [later] written with what else waits (a view shown) */
    async function write(id, questions, later = false) {
      const kept = { form: FORM, questions };
      await datasets.updateMeta(id, { alternatives: kept }, { quiet: true, later });
      return clean(kept);
    }
    /** The GlobalIds hidden: those of the alternatives not shown, unless what is shown has them too. A question with none shown hides nothing. @param {any[]} questions @returns {string[]} */
    function hiddenOf(questions) {
      const gone = new Set(); const kept = new Set();
      for (const q of questions) if (q.shown !== null) for (const a of q.alternatives) for (const g of a.guids) (a.name === q.shown ? kept : gone).add(g);
      return [...gone].filter((g) => !kept.has(g));
    }
    /**
     * The questions with the alternatives a saved view was kept with (P-2550). A question the view does not name stays as it is.
     * @param {any[]} questions @param {Array<{question: string, shown: string|null}>} wanted @returns {{questions: any[], missing: string[], changed: boolean}} missing: the alternatives that are gone, by name
     */
    function chosen(questions, wanted) {
      const missing = []; let changed = false; const next = questions.slice();
      for (const w of Array.isArray(wanted) ? wanted : []) {
        const at = next.findIndex((q) => q.name === w.question); const q = next[at]; const shown = w.shown || null;
        if (shown !== null && !(q && q.alternatives.some((/** @type {any} */ a) => a.name === shown))) { missing.push(`${w.question}: ${shown}`); continue; }
        if (q && q.shown !== shown) { next[at] = Object.assign({}, q, { shown }); changed = true; }
      }
      return { questions: next, missing, changed };
    }
    /** The elements of the model now by their GlobalId; one that is gone from the file is left out. @param {string} id @param {string[]} guids @returns {Promise<Map<string, {id: number, type: string}>>} */
    async function elementsOf(id, guids) {
      const engine = (await datasets.ensureOpen(id)).engine; const out = new Map();
      for (let i = 0; i < guids.length; i += PORTION) {
        const res = await engine.exec(`select guid, id, typ from data where guid in (${guids.slice(i, i + PORTION).map((g) => `'${g.replace(/'/g, "''")}'`).join(', ')})`);
        for (const [guid, eid, typ] of res[0] ? res[0].values : []) out.set(String(guid), { id: Number(eid), type: String(typ || '') });
      }
      return out;
    }
    /** The GlobalIds of elements by their ids. @param {string} id @param {number[]} ids @returns {Promise<string[]>} */
    async function guidsOf(id, ids) {
      const engine = (await datasets.ensureOpen(id)).engine; const out = []; const own = ids.map(Number).filter(Number.isInteger);
      for (let i = 0; i < own.length; i += PORTION) {
        const res = await engine.exec(`select guid from data where id in (${own.slice(i, i + PORTION).join(', ')}) and coalesce(guid, '') <> ''`);
        for (const [guid] of res[0] ? res[0].values : []) out.push(String(guid));
      }
      return out;
    }

    /**
     * The alternatives of a question beside each other: per IFC class the number of elements and their volume, area and length as the
     * file's own quantities say, a sum with how many of the elements have it. A whole and the parts that fill it are measured once, by
     * the rule of data/counted-once; `told` is how many of the elements are measured in the others (P-2655).
     * @param {Array<{name: string, guids: string[]}>} alternatives @param {Map<string, {id: number, type: string}>} elements
     * @param {Array<{id: number, namn: string, varde: number}>} quantities data/model quantitiesOf
     * @param {Map<number, number[]>} [covers] the parts each whole is counted in, by their ids
     * @returns {Array<{type: string, measure: string, values: Array<{value: number, of: number, count: number, told: number}>}>}
     */
    function compare(alternatives, elements, quantities, covers = new Map()) {
      const by = new Map();
      for (const x of quantities) { if (!by.has(Number(x.id))) by.set(Number(x.id), new Map()); by.get(Number(x.id)).set(String(x.namn), Number(x.varde)); }
      /** @type {Map<string, Array<{value: number, of: number, count: number, told: number}>>} */ const rows = new Map();
      const valueOf = (/** @type {number} */ eid, /** @type {string} */ measure) => { const own = by.get(eid); const name = own && MEASURES[measure].find((n) => Number.isFinite(own.get(n))); return name ? own.get(name) : null; };
      alternatives.forEach((a, no) => {
        const ids = a.guids.flatMap((g) => { const el = elements.get(g); return el ? [el.id] : []; });
        const out = new Map(Object.keys(MEASURES).map((m) => [m, once.leftOut(ids.filter((x) => valueOf(x, m) !== null), covers)]));
        for (const g of a.guids) {
          const el = elements.get(g);
          if (!el) continue;
          for (const measure of ['count', ...Object.keys(MEASURES)]) {
            const key = el.type + '|' + measure;
            if (!rows.has(key)) rows.set(key, alternatives.map(() => ({ value: 0, of: 0, count: 0, told: 0 })));
            const cell = /** @type {any} */ (rows.get(key))[no];
            cell.count++;
            if (measure === 'count') { cell.value++; cell.of++; continue; }
            const v = valueOf(el.id, measure); if (v === null) continue;
            if (/** @type {any} */ (out.get(measure)).has(el.id)) cell.told++; else { cell.value += v; cell.of++; }
          }
        }
      });
      const order = ['count', ...Object.keys(MEASURES)];
      return [...rows].map(([key, values]) => { const [type, measure] = key.split('|'); return { type, measure, values }; })
        .filter((r) => r.values.some((v) => v.of || v.told)).sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : order.indexOf(a.measure) - order.indexOf(b.measure)));
    }
    /** The comparison read from the model. @param {string} id @param {Array<{name: string, guids: string[]}>} alternatives */
    async function comparison(id, alternatives) {
      const elements = await elementsOf(id, [...new Set(alternatives.flatMap((a) => a.guids))]); const ids = [...elements.values()].map((x) => x.id); const quantities = [];
      for (let i = 0; i < ids.length; i += PORTION) quantities.push(...await model.quantitiesOf(id, ids.slice(i, i + PORTION)).catch(() => []));  // a model read from a server has no _quantities
      return compare(alternatives, elements, quantities, ids.length ? await elementQuantities.wholesOf(id, { measure: true, among: ids }) : new Map());
    }
    return { FORM, clean, read, write, hiddenOf, chosen, elementsOf, guidsOf, compare, comparison };
  });
})();
