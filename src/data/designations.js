// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Reference designations and systems of an IFC model (PLAN IB-19, F550 a): the designations after IEC 81346 that the elements carry
 * in their Tag, where Praxi places them (written by the operation set_reference_designation of ifc-model-ops 1.25.0), read from the
 * model's element table (data/model, the column tagg), and the systems the file assigns elements to (the facts' groups,
 * data/ifc-step groupsOf). Three checks, as findings a person looks at, never changes:
 * - a Tag that begins as a designation does (= function, - product, + location, % type, # other) but has another form;
 * - a designation that more than one element has;
 * - a member of a system without a designation, once the model uses designations at all (a model without any is not faulted).
 * A Tag of another kind (a number from the authoring tool, say) is no designation and only counted. The form is checked, not the
 * classes, which follow the table the project uses (CoClass, IEC 81346-2).
 *
 * `suggest` (PLAN 9 c, F550 c) proposes designations for the elements without one: the location aspect (+) from the storey's name,
 * the function aspect (=) from the system's, and the product aspect (-) from the element's class in the file (the first
 * classification's code), else from the IFC class's capitals (with more letters where two classes share them), with a running number per prefix that no designation of the model
 * has. A name's code is its first word when that holds a digit (VS01 in "VS01 Värme"), else the whole name, in letters and digits.
 * The proposals are a start, not the project's table: the card writes them as one change set with set_reference_designation, which
 * the person approves and can undo. Tags of another kind are kept unless the person says otherwise.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/designations', ['data/datasets', 'data/system-names'], (datasets, systemNames) => {
    /** The core's form (ifc_model_ops REFERENCE_DESIGNATION), on the Tag without spaces. */
    const FORM = /^(?:[=+%#-][A-Za-z0-9.]+)+(?::[A-Za-z0-9.]+)?$/;
    /** How a designation begins. */
    const PREFIX = /^\s*[=+%#-]/;

    /** Classes without a Tag of their own, or no products: spaces, zones, storeys, systems, openings, ports, grids and the like. */
    const NO_TAG = /^Ifc(?:Space|Zone|SpatialZone|SpatialElement|ExternalSpatialElement|BuildingStorey|Building|Site|Project|ProjectLibrary|Facility|FacilityPart|Bridge|Road|Railway|MarineFacility|OpeningElement|VoidingFeature|Annotation|Grid|VirtualElement|DistributionPort|Port|Group|Inventory|Asset|[A-Za-z]*System)$/;
    /** The running number's digits. */
    const DIGITS = 3;

    /** @typedef {{id: number, guid: string, typ: string, namn: string, tagg: string, vaning?: string, klassificering?: string}} DesignationElement */

    /**
     * The checks on the elements and the systems, without the database.
     * @param {DesignationElement[]} rows the elements with their Tag
     * @param {any[]} groups the facts' groups; those of kind 'system' count
     */
    function check(rows, groups) {
      /** @type {Map<string, DesignationElement[]>} */
      const byDesignation = new Map();
      /** @type {{element: DesignationElement, tag: string}[]} */
      const invalid = [];
      /** @type {Map<number, string>} */
      const designationOf = new Map();
      let other = 0;
      for (const r of rows) {
        const tag = String(r.tagg || '');
        if (!tag.trim()) continue;
        if (!PREFIX.test(tag)) { if (!NO_TAG.test(String(r.typ || ''))) other++; continue; } // a space's or an opening's is not asked for
        const d = tag.replace(/\s+/g, '');
        if (!FORM.test(d)) { invalid.push({ element: r, tag }); continue; }
        designationOf.set(Number(r.id), d);
        const list = byDesignation.get(d);
        if (list) list.push(r); else byDesignation.set(d, [r]);
      }
      const designations = [...byDesignation.entries()].map(([designation, elements]) => ({ designation, elements }))
        .sort((a, b) => (a.designation < b.designation ? -1 : a.designation > b.designation ? 1 : 0));
      const duplicates = designations.filter((x) => x.elements.length > 1);
      const byId = new Map(rows.map((r) => [Number(r.id), r]));
      const used = designations.length > 0;
      const systems = (Array.isArray(groups) ? groups : []).filter((g) => g && g.kind === 'system').map((g) => {
        const ids = (Array.isArray(g.ids) ? g.ids : []).map(Number).filter((n) => byId.has(n));
        const missing = used ? ids.filter((n) => !designationOf.has(n)).map((n) => /** @type {DesignationElement} */ (byId.get(n))) : [];
        return { name: String(g.name), members: ids.length, designated: ids.filter((n) => designationOf.has(n)).length, missing };
      });
      const findings = invalid.length + duplicates.length + systems.reduce((n, s) => n + s.missing.length, 0);
      return { designations, invalid, duplicates, systems, other, used, findings };
    }

    /**
     * An aspect's code from a name: its first word when that holds a digit, else the whole name; letters (accents and Nordic letters
     * spelt out) and digits, points inside, in capitals, at most 12; a minus before a number is M (Plan -1: PLANM1). Empty when nothing is left. @param {any} name @returns {string}
     */
    function codeOf(name) {
      const plain = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[æÆ]/g, 'AE').replace(/[øØ]/g, 'O')
        .replace(/[ðÐ]/g, 'D').replace(/[þÞ]/g, 'TH').replace(/ß/g, 'SS').replace(/(^|\s)-(?=\d)/g, '$1M');
      const words = plain.split(/\s+/).map((w) => w.replace(/[^A-Za-z0-9.]/g, '')).filter(Boolean);
      const pick = words.length && /\d/.test(words[0]) ? words[0] : words.join('');
      return pick.replace(/^\.+|\.+$/g, '').replace(/\.{2,}/g, '.').toUpperCase().slice(0, 12).replace(/\.+$/, '');
    }
    /** An IFC class's name in words: IfcDuctSegment is Duct, Segment. @param {any} typ @returns {string[]} */
    const wordsOf = (typ) => String(typ || '').replace(/^Ifc/, '').replace(/StandardCase$/, '').match(/[A-Z][^A-Z]*/g) || [];
    /**
     * The code of each IFC class of a model: its capitals (IfcDuctSegment: DS), and with more letters of every word where two classes
     * have the same ones (IfcWall and IfcWindow: WA and WI), so that a letter says one kind of thing. @param {any[]} rows @returns {Map<string, string>}
     */
    function classCodes(rows) {
      const names = Array.from(new Set(rows.filter((r) => !NO_TAG.test(String(r.typ || ''))).map((r) => wordsOf(r.typ).join('')))).filter(Boolean);
      const code = (name, k) => wordsOf(name).map((w) => w.slice(0, k)).join('').toUpperCase();
      const out = new Map(names.map((x) => [x, code(x, 1)]));
      for (let k = 2; k <= 12; k++) {
        const many = new Map(); for (const c of out.values()) many.set(c, (many.get(c) || 0) + 1);
        const alike = names.filter((x) => many.get(/** @type {string} */ (out.get(x))) > 1); if (!alike.length) break;
        for (const x of alike) out.set(x, code(x, k));
      }
      return out;
    }
    /** The product aspect's code of an element: its first class's code in the file, else its IFC class's. @param {any} row @param {Map<string, string>} codes classCodes' */
    function productOf(row, codes) {
      const first = String(row.klassificering || '').split(',')[0].trim().split(/\s+/)[0];
      const own = codeOf(first);
      if (own && /^[A-Za-z0-9]/.test(own)) return own;
      return codes.get(wordsOf(row.typ).join('')) || 'E';
    }

    /**
     * Proposed designations for the elements without one (PLAN 9 c): those of the systems (`scope` 'systems', the default) or every
     * element with a Tag (`all`); with the storey (+) and the system (=) unless `storey` or `system` is false; an element in several
     * systems takes the one with the fewest parts, the first by name of those alike, as data/system-names. Elements whose Tag is of another kind are kept unless `replace`; a Tag of a designation's
     * beginning but another form is replaced.
     * @param {DesignationElement[]} rows @param {any[]} groups the facts' groups
     * @param {{scope?: 'systems'|'all', storey?: boolean, system?: boolean, replace?: boolean}} [o]
     * @returns {{items: Array<{element: DesignationElement, designation: string}>, kept: number, several: number}}
     */
    function suggest(rows, groups, o = {}) {
      const used = new Set();
      for (const r of rows) { const d = String(r.tagg || '').replace(/\s+/g, ''); if (PREFIX.test(String(r.tagg || '')) && FORM.test(d)) used.add(d); }
      const named = (/** @type {any} */ g) => (g.direct !== undefined ? g.direct : (g.ids || []).length);
      const systems = (Array.isArray(groups) ? groups : []).filter((g) => g && g.kind === 'system').slice()
        .sort((a, b) => (named(a) - named(b)) || String(a.name).localeCompare(String(b.name)));
      /** @type {Map<number, string>} */
      const systemOf = new Map();
      let several = 0;
      const counted = new Set();
      for (const g of systems) {
        for (const n of (Array.isArray(g.ids) ? g.ids : []).map(Number)) {
          if (systemOf.has(n)) { if (!counted.has(n)) { several++; counted.add(n); } continue; }
          systemOf.set(n, String(g.name));
        }
      }
      let kept = 0; const codes = classCodes(rows);
      const wanted = rows.filter((r) => {
        if (NO_TAG.test(String(r.typ || ''))) return false;
        if ((o.scope || 'systems') === 'systems' && !systemOf.has(Number(r.id))) return false;
        const tag = String(r.tagg || '');
        if (!tag.trim()) return true;
        if (!PREFIX.test(tag)) { if (o.replace) return true; kept++; return false; }
        return !FORM.test(tag.replace(/\s+/g, ''));
      }).map((r) => {
        const loc = o.storey === false ? '' : codeOf(r.vaning);
        const fun = o.system === false ? '' : codeOf(systemOf.get(Number(r.id)));
        return { element: r, prefix: (loc ? '+' + loc : '') + (fun ? '=' + fun : '') + '-' + productOf(r, codes) };
      }).sort((a, b) => (a.prefix < b.prefix ? -1 : a.prefix > b.prefix ? 1 : Number(a.element.id) - Number(b.element.id)));
      /** @type {Map<string, number>} */
      const next = new Map();
      const items = [];
      for (const w of wanted) {
        let n = next.get(w.prefix) || 1;
        let d = w.prefix + String(n).padStart(DIGITS, '0');
        while (used.has(d)) { n++; d = w.prefix + String(n).padStart(DIGITS, '0'); }
        next.set(w.prefix, n + 1);
        if (!FORM.test(d) || d.length > 200) continue;
        used.add(d);
        items.push({ element: w.element, designation: d });
      }
      return { items, kept, several };
    }

    /**
     * The checks on a model dataset: its elements' Tag from the element table and its systems from the facts.
     * @param {string} id the model dataset's id
     */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      const res = await handle.engine.exec('select id, guid, typ, namn, tagg, vaning, klassificering from data order by id');
      const rows = (res[0] ? res[0].values : []).map((v) => ({ id: Number(v[0]), guid: String(v[1] || ''), typ: String(v[2] || ''), namn: String(v[3] || ''),
        tagg: v[4] === null || v[4] === undefined ? '' : String(v[4]), vaning: String(v[5] || ''), klassificering: String(v[6] || '') }));
      const record = await D.require('data/model').whole(await datasets.get(id));
      const groups = record && record.model ? record.model.groups : [];
      return Object.assign(check(rows, groups), { rows, groups, names: await namesOf(id, rows) });
    }
    /** How the model's installations are named (data/system-names), null for a model without any or without its file. @param {string} id @param {any[]} rows */
    async function namesOf(id, rows) {
      if (!rows.some((r) => D.require('data/run-line').isFlow(r.typ))) return null;
      const file = await D.require('data/model').original(id).catch(() => null); if (!file || !file.bytes) return null;
      return systemNames.of(await D.require('data/ifc-step').structures(file.bytes), rows);
    }

    /**
     * The proposals as change set steps: set_reference_designation with at most 500 designations a step, by the elements' ids.
     * @param {Array<{element: DesignationElement, designation: string}>} items @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(items) {
      const out = [];
      for (let i = 0; i < items.length; i += 500) out.push({ tool: 'set_reference_designation', args: { designations: items.slice(i, i + 500).map((x) => ({ id: Number(x.element.id), designation: x.designation })) } });
      return out;
    }

    return { FORM, check, read, suggest, stepsOf, codeOf };
  });
})();
