// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which elements have no cost (P-957). An element has a cost when a cost item covers it (IfcRelAssignsToControl), itself, through its type
 * (IfcRelDefinesByType), through a task that works on it (IfcRelAssignsToProcess, IfcRelAssignsToProduct) or as a part of one that is
 * covered; a whole has one when all its parts have. An item gives a cost when it, or one it is nested in, has a price. All of the
 * model's cost schedules count. Pure but for `load`: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/cost-coverage', ['data/step-pick', 'data/model-schedule', 'data/model-costs'], (stepPick, schedule, costs) => {
    const WHAT = Object.assign({}, schedule.WHAT, { classes: schedule.WHAT.classes.concat('IFCRELDEFINESBYTYPE') });
    /** Classes among the building elements that cost nothing by themselves. */
    const LEFT_OUT = ['IfcOpeningElement', 'IfcOpeningStandardCase', 'IfcVirtualElement', 'IfcAnnotation', 'IfcGrid'];
    /** What a file says: its costs, and the tasks, parts and types that lead to elements. @param {Uint8Array} bytes */
    async function load(bytes) {
      const got = await stepPick.pick(bytes, WHAT); const types = new Map();
      for (const [, cls, a] of got.records) if (cls === 'IFCRELDEFINESBYTYPE') { const type = stepPick.refsOf(a[5])[0]; types.set(type, (types.get(type) || []).concat(stepPick.refsOf(a[4]))); }
      return { money: await costs.load(bytes), plan: schedule.read(got), types };
    }
    /** Whether an item, or one it is nested in, says what it costs; one with parts does when they do. @param {any} money @param {any} item */
    function priced(money, item) {
      const seen = new Set();
      for (let k = item; k && !seen.has(k.id); k = k.parent === null ? null : money.items.get(k.parent)) { seen.add(k.id); if (k.rate !== null || (k === item && k.children.length && k.total)) return true; }
      return false;
    }
    /**
     * @param {{money: any, plan: any, types: Map<number, number[]>}} read @param {Array<{id: number, typ: string, typnamn: string|null, status?: string}>} elements the model's building elements; one that stands already (data/element-standing) needs no cost (P-2484), one to be demolished does
     * @param {number[]} [coming] elements given to an item by steps that wait in Ändringar
     * @returns {{count: number, missing: any[], unpriced: any[], existing: number}} existing: how many stand already without a cost; missing: no item covers them; unpriced: one does that has no price
     */
    function of(read, elements, coming = []) {
      const { money, plan, types } = read; const own = elements.filter((e) => !LEFT_OUT.includes(e.typ)); const ours = new Set(own.map((e) => Number(e.id)));
      /** 1: covered, 2: covered with a price. */
      const state = new Map(); const give = (id, v) => { if ((state.get(id) || 0) < v) { state.set(id, v); return true; } return false; };
      const reach = (id, v, seen) => {
        if (seen.has(id)) return; seen.add(id);
        const task = plan.tasks.get(id);
        if (task) { for (const x of task.elements.concat(task.children)) reach(x, v, seen); return; }
        if (types.has(id)) { for (const x of /** @type {number[]} */ (types.get(id))) reach(x, v, seen); return; }
        // A site, a building or a storey covered says nothing of each element in it.
        if (!ours.has(id)) return;
        give(id, v); for (const x of plan.parts.get(id) || []) reach(x, v, seen);
      };
      for (const item of money.items.values()) { const v = priced(money, item) ? 2 : 1; const seen = new Set(); for (const id of item.elements) reach(id, v, seen); }
      { const seen = new Set(); for (const id of coming) reach(id, 2, seen); }
      const whole = (id, seen) => {
        const parts = (plan.parts.get(id) || []).filter((x) => ours.has(x)); if ((state.get(id) || 0) === 2 || !parts.length || seen.has(id)) return state.get(id) || 0;
        seen.add(id); give(id, Math.min(...parts.map((x) => whole(x, seen)))); return state.get(id) || 0;
      };
      const out = { count: own.length, missing: /** @type {any[]} */ ([]), unpriced: /** @type {any[]} */ ([]), existing: 0 };
      for (const e of own) { const v = whole(Number(e.id), new Set()); if (v === 0) { if (e.status === 'EXISTING') { out.existing++; out.count--; } else out.missing.push(e); } else if (v === 1) out.unpriced.push(e); }
      return out;
    }
    /** Elements by class and type, the largest group first. @param {any[]} list @returns {Array<{typ: string, typnamn: string, ids: number[]}>} */
    function groups(list) {
      const by = new Map();
      for (const e of list) { const key = JSON.stringify([e.typ, e.typnamn || '']); if (!by.has(key)) by.set(key, { typ: e.typ, typnamn: e.typnamn || '', ids: [] }); by.get(key).ids.push(Number(e.id)); }
      return [...by.values()].sort((a, b) => b.ids.length - a.ids.length || (a.typ + a.typnamn).localeCompare(b.typ + b.typnamn));
    }
    return { load, priced, of, groups };
  });
})();
