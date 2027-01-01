// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Air flow and velocity from the terminals to the unit (P-1610): what each air terminal is designed for, added up through the ducts of
 * the network (analysis/network-checks), and in each duct divided by its area. Counted from the model each time, so a change is seen.
 *
 * Where the flow is read, by what IFC says of its places:
 * - Pset_AirTerminalOccurrence.AirFlowRate, "the actual airflow rate as designed", on the terminal itself; else the set point of
 *   Pset_DistributionPortTypeDuct.VolumetricFlowRate on the terminal's own port. Neither exists in IFC2X3.
 * - Not the type's AirFlowRateRange, which is what the product can deliver, nor a fan's NominalAirFlowRate, which is only held against
 *   the result; nor Pset_AirTerminalPHistory (IfcPerformanceHistory), which is measured or simulated over time and no design.
 * The ports' flows inside the network are never read as given: they are the answer, and compared with it.
 *
 * Nothing is assumed: the flows are balanced part by part (analysis/flow-balance), and what cannot be known has its reason. No leakage is counted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/air-flow', ['data/model', 'data/ifc-step', 'analysis/network-checks', 'analysis/flow-balance', 'analysis/run-measures', 'platform/storage/idb'], (model, ifcStep, network, balance, measures, idb) => {
    const PSET = 'Pset_DistributionPortTypeDuct';
    const TERMINAL = balance.AIR.terminal; const MOVES = balance.AIR.moves; const SEGMENT = balance.AIR.segment; const { WHY, close } = balance;
    const solve = (net, said) => balance.solve(net, said, balance.AIR);

    /**
     * The answer of a model: its ducts with flow and velocity, its units and fans, and what could not be counted. Flows in m³/s.
     * @param {any} net @param {{ports: Map<number, any>, parts: Map<number, any>, systems: Map<number, number>, unit: {flow: number, velocity: number}, schema: string}} said
     * @param {{runs?: Map<number, any>|null, sizes?: Map<number, any>|null, velocity?: number|null}} [more] velocity: the highest the person has given, in m/s, before the systems' own
     */
    function count(net, said, more = {}) {
      const got = solve(net, said); const { flow, why } = got; const sizes = more.sizes || new Map(); const runs = more.runs || new Map();
      const systemsOf = (n) => Array.from(net.systems.values()).filter((s) => s.members.has(n));
      const nameOf = (n) => systemsOf(n).map((s) => s.name).filter(Boolean).join(', ');
      const ducts = []; const units = [];
      const words = measures.measure({ nodes: new Map(got.parts.filter((x) => SEGMENT.test(x.n.typ)).map((x) => [x.n.id, x.n])) }, sizes, runs);
      const facts = (n) => ({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn, system: nameOf(n) });
      for (const { n, ports } of got.parts) {
        const nominal = (said.parts.get(n.id) || {}).nominal; const unknown = ports.some((p) => p.to.length && !flow.has(p));
        if (SEGMENT.test(n.typ)) {
          const all = !why.has(n) && !unknown; const most = all ? Math.max(0, ...ports.filter((p) => flow.has(p)).map((p) => Math.abs(flow.get(p)))) : null;
          const area = balance.sectionOf(runs.get(n.id), n.ports.map((p) => sizes.get(p.id))); const own = systemsOf(n).map((s) => said.systems.get(s.id)).filter((v) => v > 0);
          const limit = more.velocity || (own.length ? Math.min(...own) : null); const velocity = most !== null && area ? most / area.area : null;
          ducts.push(Object.assign(facts(n), { flow: most, why: all ? [] : why.get(n) || ['open'], size: (words.get(n.id) || {}).size || null, area: area ? area.area : null, inner: !!area && area.inner, velocity, limit, over: velocity !== null && !!limit && velocity > limit * (1 + 1e-6) }));
        } else if (!TERMINAL.test(n.typ) && (!got.through.has(n) || MOVES.test(n.typ) || (typeof nominal === 'number')) && ports.some((p) => p.to.length)) {
          const sum = (sign) => ports.reduce((s, p) => s + Math.max(0, sign * (flow.get(p) || 0)), 0); const reasons = new Set(why.get(n) || []);
          // What meets the unit and is unknown: the reason stands on the duct at its port.
          if (unknown) for (const p of ports) for (const o of p.to) if (!flow.has(p)) for (const w of why.get(o.owner) || (o.owner ? [] : ['beyond'])) reasons.add(w);
          const moved = Math.max(sum(1), sum(-1));
          units.push(Object.assign(facts(n), { out: unknown ? null : sum(1), into: unknown ? null : sum(-1), nominal: typeof nominal === 'number' ? nominal : null, why: WHY.filter((w) => reasons.has(w)), over: !unknown && typeof nominal === 'number' && moved > nominal * (1 + 1e-6) }));
        }
      }
      // The ducts' and their parts' ports, for the model; a terminal's port keeps what the terminal's designer said.
      const speed = new Map(ducts.map((x) => [x.id, x.area])); const writes = []; let stale = 0; let unfit = 0;
      for (const { n, ports } of got.parts) {
        if (TERMINAL.test(n.typ) || why.has(n)) continue;
        for (const p of ports) {
          if (!flow.has(p) || !p.to.length) continue;
          if (p.kind !== 'DUCT') { unfit++; continue; }
          const v = Math.abs(flow.get(p)); const area = speed.get(n.id); const was = said.ports.get(p.id) || {}; const velocity = area ? v / area : null;
          const wrong = [[was.flow, v], [was.velocity, velocity]].some(([a, b]) => typeof a === 'number' && typeof b === 'number' && !close(a, b)); if (wrong) stale++;
          if (wrong || typeof was.flow !== 'number' || (velocity !== null && typeof was.velocity !== 'number')) writes.push({ id: p.id, flow: v, velocity });
        }
      }
      const limits = Array.from(net.systems.values()).filter((s) => said.systems.get(s.id) > 0).map((s) => ({ name: s.name, velocity: said.systems.get(s.id) }));
      ducts.sort((a, b) => Number(b.over) - Number(a.over) || (b.velocity === null ? -1 : b.velocity) - (a.velocity === null ? -1 : a.velocity) || a.id - b.id);
      return { ducts, units, terminals: got.terminals.map((x) => Object.assign(facts(x.n), { flow: x.value, from: x.from, other: x.other, why: x.why })), uneven: got.uneven.map((x) => Object.assign(facts(x.n), { by: x.by })),
        bare: Array.from(net.nodes.values()).filter((n) => /^IFCDUCTSEGMENT$/i.test(n.typ) && !n.ports.length).map(facts), against: got.against.map(facts), writes, stale, unfit, limits, unit: said.unit, schema: said.schema };
    }

    /** The highest velocity the person has given for a model, in m/s, and where it is from. @param {string} id @returns {Promise<{velocity: number|null, source: string}>} */
    async function choice(id) { return Object.assign({ velocity: null, source: '' }, await idb.getSetting('air-flow.' + id, null) || {}); }
    /** @param {string} id @param {{velocity: number|null, source: string}} c */
    const keep = (id, c) => idb.setSetting('air-flow.' + id, c);

    /** A model dataset counted. @param {string} id @param {number|null} [velocity] @returns {Promise<any>} null without ducts or air terminals, or without its file */
    async function read(id, velocity = null) {
      const { ds, net, runs, sizes } = await network.read(id, false);
      if (!Array.from(net.nodes.values()).some((n) => balance.AIR.self.test(n.typ)) && !Array.from(net.ports.values()).some((p) => p.kind === 'DUCT')) return null;
      const file = await model.original(id); if (!file) return null;
      const got = await ifcStep.flowValues(id + ':' + ((ds && ds.updatedAt) || '') + D.require('data/datasets').waits(id), async () => file.bytes, { ports: Array.from(net.ports.keys()), parts: Array.from(net.nodes.keys()), systems: Array.from(net.systems.keys()) });
      const said = { ports: new Map(got.ports), parts: new Map(got.parts), systems: new Map(got.systems), unit: got.unit, schema: got.schema };
      return Object.assign(count(net, said, { runs, sizes, velocity }), { other: !!(ds && ds.source && ds.source.owner === 'other') });
    }

    /**
     * The steps that write the count to the ducts' ports, in the file's units. The core takes a set point only beside a bound, and the
     * design flow is the most that goes there: it is the upper bound and the set point. @param {any} r count's
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsOf(r) {
      if (/^IFC2/i.test(r.schema)) return [];
      const D6 = (v) => Number(v.toPrecision(6)); const by = new Map();
      for (const w of r.writes) {
        const list = [['VolumetricFlowRate', D6(w.flow / r.unit.flow)]].concat(w.velocity === null ? [] : [['Velocity', D6(w.velocity / r.unit.velocity)]]);
        const key = JSON.stringify(list); const g = by.get(key); if (g) g.ids.push(w.id); else by.set(key, { list, ids: [w.id] });
      }
      return Array.from(by.values()).flatMap(({ list, ids }) => { const out = [];
        for (let i = 0; i < ids.length; i += 500) out.push({ tool: 'set_properties', args: { ids: ids.slice(i, i + 500), pset: PSET, properties: list.map(([name, v]) => ({ name, value: { set_point: v } })) } });  // the value reckoned, and no highest one that nobody has set
        return out; });
    }
    return { WHY, count, read, choice, keep, stepsOf };
  });
})();
