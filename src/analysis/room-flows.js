// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the air terminals of a model are designed for, each with the room it serves and the way its air goes (P-3352, P-3353): the flow as analysis/air-flow reads it, the room the
 * terminal is contained in, else the one it stands in or hangs above (analysis/duct-sound), and the way by its port, else by a system for exhaust alone. What the model does not say
 * is left out and told of, never assumed. Nothing is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/room-flows', ['data/datasets', 'data/model', 'data/ifc-step', 'engines/ifc-said', 'analysis/areas', 'analysis/air-flow', 'analysis/service-parts', 'analysis/duct-sound'], (datasets, model, ifcStep, ifc, areas, airFlow, serviceParts, sound) => {
    /**
     * @typedef {{id: number, guid: string, name: string, system: string, storey: string, room: number|null, roomName: string, way: 'in'|'out'|'', flow: number|null}} TerminalFlow way: in to the room or out of it, '' when nothing says it; flow in m³/s, null when nothing says it
     */
    /** Whether the model has an air terminal whose flow IFC can tell (IFC4 and on). @param {string} id */
    async function has(id) { const r = await (await datasets.ensureOpen(id)).engine.exec("select 1 from _entities where upper(typ) = 'IFCAIRTERMINAL' limit 1").catch(() => []); return !!(r[0] && r[0].values.length); }

    /**
     * The model's air terminals, and its units and fans as air-flow has them; null without any. @param {string} id
     * @returns {Promise<{terminals: TerminalFlow[], units: any[], parts: Map<number, any>}|null>}
     */
    async function read(id) {
      if (!(await has(id))) return null; const flows = await airFlow.read(id); if (!flows) return null; const got = await serviceParts.read(id); const parts = got ? got.parts : new Map();
      const file = await model.original(id); const ds = await datasets.get(id); if (!file) return null;
      const said = new Map(await ifcStep.soundValues(id + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(id), async () => file.bytes, Array.from(parts.keys())));
      // The whole storey's own space is no room.
      const rooms = new Map((await areas.areasOf(id)).rooms.filter((r) => r.kind !== 'GFA' && !r.external).map((r) => [r.id, r])); const within = (/** @type {number} */ n) => { const r = Number((said.get(n) || {}).space); return rooms.has(r) ? r : null; };
      const loose = flows.terminals.filter((/** @type {any} */ x) => within(x.id) === null && (parts.get(x.id) || {}).at); const bodies = loose.length && rooms.size ? (await ifc.bodies(file.bytes, ['IFCSPACE'])).filter((/** @type {any} */ b) => rooms.has(b.id) && b.ix.length > 2) : [];
      const out = new Set((got ? got.systems : []).filter((/** @type {any} */ s) => s.kind === 'EXHAUST').map((/** @type {any} */ s) => s.name));
      const terminals = flows.terminals.map((/** @type {any} */ x) => {
        const p = parts.get(x.id) || { ports: [], at: null, system: '', storey: '' }; const inside = within(x.id); const room = inside === null && p.at ? sound.roomAt(p.at, bodies) : inside; const r = /** @type {any} */ (room === null ? null : rooms.get(room));
        // Air into the terminal is air into the room; one the air goes through stands in no room's end.
        const ways = new Set(p.ports.map((/** @type {any} */ o) => o.flow).filter(Boolean)); const way = ways.size === 1 && ways.has('SINK') ? 'in' : ways.size === 1 && ways.has('SOURCE') ? 'out' : !ways.size && out.has(p.system) ? 'out' : '';
        return { id: x.id, guid: x.guid, name: x.namn || '', system: x.system || p.system, storey: r ? r.storey : p.storey, room: r ? r.id : null, roomName: r ? [r.name, r.longName].filter((v, i, a) => v && a.indexOf(v) === i).join(' ') : '', way, flow: typeof x.flow === 'number' ? x.flow : null };
      });
      return { terminals, units: flows.units, parts };
    }
    /**
     * The air of each room by its terminals, in l/s. Pure. @param {TerminalFlow[]} terminals
     * @returns {{rooms: Map<number, {supply: number|null, exhaust: number|null, transfer: number|null}>, silent: number, roomless: number}} supply and exhaust: null when a terminal of the room
     *   says no flow or no way; transfer: what is drawn out beyond what is let in, which comes from elsewhere; silent: the terminals without a flow or a way, roomless: those in no room
     */
    function sums(terminals) {
      const rooms = new Map(); let silent = 0; let roomless = 0;
      for (const x of terminals) {
        const whole = x.flow !== null && !!x.way; if (!whole) silent++; if (x.room === null) { roomless++; continue; }
        const r = rooms.get(x.room) || { supply: 0, exhaust: 0, transfer: null }; rooms.set(x.room, r); const add = (/** @type {'supply'|'exhaust'} */ key) => { r[key] = x.flow === null || r[key] === null ? null : r[key] + x.flow * 1000; };
        if (x.way === 'in') add('supply'); else if (x.way === 'out') add('exhaust'); else { r.supply = null; r.exhaust = null; }
      }
      for (const r of rooms.values()) r.transfer = r.supply === null || r.exhaust === null ? null : Math.max(0, r.exhaust - r.supply);
      return { rooms, silent, roomless };
    }
    return { has, read, sums };
  });
})();
