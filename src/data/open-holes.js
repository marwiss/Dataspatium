// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The holes that steps leave in the walls when they delete a door or a window (P-3024): the opening is an object of its own, of the same
 * name as a rule, and stays when what filled it goes. The trial of the steps says so and has the step that takes it too. Read from the
 * file's own relations; one whose wall goes, or that a later step names, is left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/open-holes', ['data/datasets', 'analysis/schedule'], (datasets, schedule) => {
    const refOf = (/** @type {any} */ v) => (v && v.r !== undefined ? Number(v.r) : null);
    /**
     * @param {string} datasetId @param {any[]} ops the steps in order
     * @returns {Promise<Array<Array<{id: string, name: string, of: string, wall: string}>>>} per step the openings it leaves: `id` the GlobalId, `of` what was in it, `wall` the element it goes through
     */
    async function left(datasetId, ops) {
      const none = ops.map(() => /** @type {any[]} */ ([])); const goes = (/** @type {any} */ op) => op.tool === 'delete_elements';
      if (!ops.some(goes)) return none;
      const { engine } = await datasets.ensureOpen(datasetId); const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const lines = (await all("select id, upper(typ), attribut from _entities where upper(typ) in ('IFCRELFILLSELEMENT', 'IFCRELVOIDSELEMENT', 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE')")).map((/** @type {any[]} */ r) => ({ id: Number(r[0]), cls: String(r[1]), a: schedule.argsOf(String(r[2] || '')) }));
      const fills = lines.filter((/** @type {any} */ x) => x.cls === 'IFCRELFILLSELEMENT').map((/** @type {any} */ x) => ({ opening: refOf(x.a[4]), fill: refOf(x.a[5]) })); if (!fills.length) return none;
      const hosts = new Map(lines.filter((/** @type {any} */ x) => x.cls === 'IFCRELVOIDSELEMENT').map((/** @type {any} */ x) => [refOf(x.a[5]), refOf(x.a[4])]));
      const openings = new Map(lines.filter((/** @type {any} */ x) => /^IFCOPENING/.test(x.cls)).map((/** @type {any} */ x) => [x.id, { id: String(x.a[0] || ''), name: String(x.a[2] || '') }]));
      const rows = await all('select id, guid, namn from data'); const own = new Map(rows.map((/** @type {any[]} */ r) => [String(r[1] || ''), Number(r[0])])); const names = new Map(rows.map((/** @type {any[]} */ r) => [Number(r[0]), String(r[2] || '')]));
      for (const [id, x] of openings) own.set(x.id, id);
      const idOf = (/** @type {any} */ v) => { const s = String(v).replace(/^#/, ''); return /^\d+$/.test(s) ? Number(s) : own.get(s) || null; };
      const gone = new Set(ops.filter(goes).flatMap((op) => (op.ids || []).map(idOf)));
      // A step after it that names the opening does something with it: closes it, or puts another door in it.
      const named = (/** @type {any} */ v, /** @type {string} */ guid, /** @type {number} */ id) => { const seen = (/** @type {any} */ x) => (x && typeof x === 'object' ? Object.values(x).some(seen) : typeof x === 'string' && (x === guid || x === '#' + id)); return seen(v) || [v.id, v.opening, v.into, ...(Array.isArray(v.ids) ? v.ids : [])].some((x) => typeof x === 'number' && x === id); };
      return ops.map((op, i) => (!goes(op) ? [] : (op.ids || []).flatMap((/** @type {any} */ v) => {
        const id = idOf(v); const fill = id === null ? null : fills.find((/** @type {any} */ x) => x.fill === id); const o = fill ? openings.get(fill.opening) : null; if (!o || !o.id) return [];
        const host = hosts.get(fill.opening); if (gone.has(fill.opening) || gone.has(host) || ops.slice(i + 1).some((x) => named(x, o.id, fill.opening))) return [];
        // Another door or window in the same opening keeps it in use.
        if (fills.some((/** @type {any} */ x) => x.opening === fill.opening && !gone.has(x.fill))) return [];
        return [{ id: o.id, name: o.name, of: names.get(/** @type {number} */ (id)) || '', wall: names.get(host) || '' }];
      })));
    }
    /** What a step's answer says of the holes it leaves, with the step that takes them. @param {any[]} holes @returns {{note: string, next: any, holes: any[]}|null} */
    const told = (holes) => (holes.length ? { note: `the hole stays: ${holes.slice(0, 12).map((x) => `${x.name || 'the opening'} ${x.id}${x.wall ? ' in ' + x.wall : ''}`).join(', ')}${holes.length > 12 ? ' …' : ''}; to close the wall too, delete the opening as well: add it to ids, or take the step in next`, next: { tool: 'delete_elements', args: { ids: holes.map((x) => x.id), confirm: true } }, holes } : null);
    /** The same for the person who approves it. @param {any[]} holes @returns {string} */
    const words = (holes) => (holes.length ? D.t('holes.stay', { n: holes.length, names: D.require('ui/i18n').listOf(Array.from(new Set(holes.map((x) => x.wall || x.of || x.name || x.id))), 5) }) : '');
    return { left, told, words };
  });
})();
