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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/designations', ['data/datasets'], (datasets) => {
    /** The core's form (ifc_model_ops REFERENCE_DESIGNATION), on the Tag without spaces. */
    const FORM = /^(?:[=+%#-][A-Za-z0-9.]+)+(?::[A-Za-z0-9.]+)?$/;
    /** How a designation begins. */
    const PREFIX = /^\s*[=+%#-]/;

    /** @typedef {{id: number, guid: string, typ: string, namn: string, tagg: string}} DesignationElement */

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
        if (!PREFIX.test(tag)) { other++; continue; }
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
     * The checks on a model dataset: its elements' Tag from the element table and its systems from the facts.
     * @param {string} id the model dataset's id
     */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      const res = await handle.engine.exec('select id, guid, typ, namn, tagg from data order by id');
      const rows = (res[0] ? res[0].values : []).map((v) => ({ id: Number(v[0]), guid: String(v[1] || ''), typ: String(v[2] || ''), namn: String(v[3] || ''), tagg: v[4] === null || v[4] === undefined ? '' : String(v[4]) }));
      const record = await datasets.get(id);
      return check(rows, record && record.model ? record.model.groups : []);
    }

    return { FORM, check, read };
  });
})();
