// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements' status as colours in the model (PLAN 28.9, T5 and fas 7; B-106 C4): IFC keeps an element's status in `Status` of its
 * common property set (Pset_WallCommon, Pset_DoorCommon …): NEW, EXISTING, DEMOLISH or TEMPORARY, or another value the project uses
 * (production status such as mounted, when a project writes it there). `of` reads the values from the model's property table and
 * gives one colour group per value, with the theme's colours by what the value means (new is the ok colour, demolish the error
 * colour, temporary the warning colour, existing the first of the palette, other values the palette in turn), and a legend with
 * the count per value. Elements without a status keep their own colour. Nothing in the model changes.
 *
 * *Färg efter* in the model view's head (G8, That Open's lenses) colours by the status, or by a column of the element table
 * (`byColumn`: class, storey, material or classification), the most common values in the palette in turn and the rest together in
 * its last colour, with the same kind of legend.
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
    /** The columns of the element table that *Färg efter* colours by, by the choice's name. */
    const COLUMNS = { class: 'typ', storey: 'vaning', material: 'material', classification: 'klassificering' };
    /**
     * Colour groups by a column's values from (element id, value) pairs: the most common values (as many as the palette has colours
     * but one) each a colour of the palette in turn, the rest together in the palette's last colour as `other: true`; elements
     * without a value keep their own colour. @param {Array<[number, any]>} pairs
     * @returns {{groups: Array<{value: string, color: string, ids: number[], other?: boolean}>, legend: Array<{value: string, color: string, n: number, other?: boolean}>}}
     */
    function groupsByValue(pairs) {
      const tk = theme.tokens();
      const byValue = new Map();
      for (const [id, raw] of pairs) {
        const value = String(raw === null || raw === undefined ? '' : raw).trim();
        if (!value || !Number.isFinite(Number(id))) continue;
        if (!byValue.has(value)) byValue.set(value, new Set());
        byValue.get(value).add(Number(id));
      }
      const order = Array.from(byValue.keys()).sort((a, b) => byValue.get(b).size - byValue.get(a).size || a.localeCompare(b, 'sv'));
      const room = Math.max(1, tk.palette.length - 1);
      const kept = order.length > tk.palette.length ? order.slice(0, room) : order;
      /** @type {Array<{value: string, color: string, ids: number[], other?: boolean}>} */
      const groups = kept.map((value, i) => ({ value, color: tk.palette[i % tk.palette.length], ids: Array.from(byValue.get(value)) }));
      const rest = order.slice(kept.length);
      if (rest.length) groups.push({ value: String(rest.length), color: tk.palette[tk.palette.length - 1], ids: rest.flatMap((v) => Array.from(byValue.get(v))), other: true });
      return { groups, legend: groups.map((g) => Object.assign({ value: g.value, color: g.color, n: g.ids.length }, g.other ? { other: true } : {})) };
    }
    /**
     * A model's elements as colour groups by a column of its element table (COLUMNS). @param {string} id the model dataset
     * @param {'class'|'storey'|'material'|'classification'} by
     */
    async function byColumn(id, by) {
      const column = COLUMNS[by];
      if (!column) throw new Error('unknown colour mode ' + by);
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec(`select id, ${column} from data where ${column} is not null and ${column} <> ''`);
      return groupsByValue(r[0] ? r[0].values : []);
    }
    return { KNOWN, COLUMNS, groupsOf, of, groupsByValue, byColumn };
  });
})();
