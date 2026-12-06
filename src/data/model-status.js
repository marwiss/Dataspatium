// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements' status as colours in the model (PLAN 28.9, T5 and fas 7; B-106 C4): IFC keeps an element's status in `Status` of its
 * common property set (Pset_WallCommon, Pset_DoorCommon …): NEW, EXISTING, DEMOLISH or TEMPORARY, or another value the project uses
 * (production status such as mounted, when a project writes it there). `of` reads the values from the model's property table and
 * gives one colour group per value, with the theme's colours by what the value means (new is the ok colour, demolish the error
 * colour, temporary the warning colour, existing the first of the palette, other values the palette in turn), and a legend with
 * the count per value. Elements without a status keep their own colour. Nothing in the model changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-status', ['data/datasets', 'viz/theme'], (datasets, theme) => {
    /** IFC's enumeration of the common Status, in the order the legend shows it. */
    const KNOWN = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'];
    /**
     * Colour groups and a legend from (element id, status) pairs.
     * @param {Array<[number, string]>} pairs @returns {{groups: Array<{status: string, color: string, ids: number[]}>, legend: Array<{status: string, color: string, n: number}>}}
     */
    function groupsOf(pairs) {
      const tk = theme.tokens();
      const byStatus = new Map();
      for (const [id, raw] of pairs) {
        const status = String(raw || '').trim().replace(/^\.|\.$/g, '').toUpperCase();
        if (!status || !Number.isFinite(Number(id))) continue;
        if (!byStatus.has(status)) byStatus.set(status, new Set());
        byStatus.get(status).add(Number(id));
      }
      const order = Array.from(byStatus.keys()).sort((a, b) => (KNOWN.indexOf(a) + 1 || 99) - (KNOWN.indexOf(b) + 1 || 99) || a.localeCompare(b));
      const fixed = { NEW: tk.ok, EXISTING: tk.palette[0], DEMOLISH: tk.error, TEMPORARY: tk.warn };
      let next = 1;
      const groups = order.map((status) => ({ status, color: fixed[status] || tk.palette[next++ % tk.palette.length], ids: Array.from(byStatus.get(status)) }));
      return { groups, legend: groups.map((g) => ({ status: g.status, color: g.color, n: g.ids.length })) };
    }
    /**
     * The status of a model's elements as colour groups: `Status` in a common property set (Pset_…Common); an element with several
     * takes the first. @param {string} id the model dataset
     */
    async function of(id) {
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec("select id, min(varde) from _properties where namn = 'Status' and uppsattning like 'Pset\\_%Common' escape '\\' and varde is not null and varde <> '' group by id");
      return groupsOf(r[0] ? r[0].values : []);
    }
    return { KNOWN, groupsOf, of };
  });
})();
