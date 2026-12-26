// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Who answers for each element (P-86), as IFC says it: the IfcActor that an IfcRelAssignsToActor gives the element, by its
 * organisation's name, else the one the element's file is assigned to by its IfcProject (its building or site), which answers for
 * the elements that have none of their own. So one model with parts per party, and linked models with a party each, are read alike.
 * Read from the facts of the models (data/ifc-step groupsOf and partiesOf); nothing is read from a file here, and a person is never
 * named. An element assigned to several parties is the first's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-parties', [], () => {
    const groupsIn = (ds) => (ds && ds.model && Array.isArray(ds.model.groups) ? ds.model.groups : []);
    /** The party a model's file is assigned to as a whole, '' without one. @param {any} ds */
    const ownOf = (ds) => { const p = ds && ds.model && Array.isArray(ds.model.parties) ? ds.model.parties.find((x) => x && x.organization) : null; return p ? String(p.organization) : ''; };
    /**
     * A model's groups for the filters (systems and parties), the file's own party with `rest`: the elements assigned to parties of
     * their own, which it does not answer for. @param {any} ds @returns {Array<{kind: string, name: string, ids: number[], count: number, rest?: number[]}>}
     */
    function groupsOf(ds) {
      const own = ownOf(ds);
      const out = groupsIn(ds).map((g) => ({ kind: g.kind, name: g.name, ids: g.ids, count: g.ids.length }));
      if (!own) return out;
      const assigned = Array.from(new Set(out.filter((g) => g.kind === 'party').flatMap((g) => g.ids.map(Number))));
      const mine = /** @type {any} */ (out.find((g) => g.kind === 'party' && g.name === own)) || { kind: 'party', name: own, ids: [], count: 0 };
      if (!out.includes(mine)) out.push(mine);
      mine.rest = assigned; mine.count += Math.max(0, (Number(ds.rowCount) || 0) - assigned.length);
      return out;
    }
    /** Whether any of the models says who answers for something in it. @param {any[]} list */
    const any = (list) => list.some((ds) => !!ownOf(ds) || groupsIn(ds).some((g) => g.kind === 'party'));
    /** The parties of several models with their number of elements, by name. @param {any[]} list @returns {Array<{name: string, count: number}>} */
    function listOf(list) {
      const out = new Map();
      for (const ds of list) for (const g of groupsOf(ds)) if (g.kind === 'party') out.set(g.name, (out.get(g.name) || 0) + g.count);
      return Array.from(out, ([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
    }
    /** The party that answers for an element, '' when none is said: its own, else the one that all the parts given of it have, else the model's. @param {any[]} list the models @returns {(datasetId: string, id: number, parts?: number[]) => string} */
    function namer(list) {
      const files = new Map();
      for (const ds of list) {
        const byId = new Map();
        for (const g of groupsIn(ds)) if (g.kind === 'party') for (const id of g.ids) if (!byId.has(Number(id))) byId.set(Number(id), String(g.name));
        files.set(ds.id, { byId, own: ownOf(ds) });
      }
      return (datasetId, id, parts = []) => {
        const f = files.get(datasetId); if (!f) return ''; const own = f.byId.get(Number(id)); if (own) return own;
        const said = new Set(parts.map((x) => f.byId.get(Number(x)) || '')); return (said.size === 1 && Array.from(said)[0]) || f.own;
      };
    }
    return { ownOf, groupsOf, any, listOf, namer };
  });
})();
