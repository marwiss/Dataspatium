// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The circuits of a model's electrical installation (P-1612): what is connected to each from the board to the outlets, its load and
 * current, held against its protective device and its cables, and the voltage drop to the farthest outlet. Counted from the model each time.
 *
 * What IFC has for each value, and what is used of it:
 * - Circuit: IfcDistributionCircuit (IFC4, IFC 4.3) and IfcElectricalCircuit (IFC2X3), with the port it comes from by IfcRelAssignsToProduct,
 *   which is what IFC says of a circuit's host. A circuit is followed by the ports, so one without any of these is found too.
 * - Load: the set point of Power in Pset_DistributionPortTypeCable on the consumer's own port, else Pset_LightFixtureTypeCommon.TotalWattage,
 *   NominalPowerConsumption or Power in Pset_ElectricalDeviceCommon (IFC 4.3), RatedPowerInput of IfcElectricalBaseProperties (IFC2X3), or
 *   rated current times rated voltage times PowerFactor, which is what IFC defines the factor as. Not an outlet's rated current, which is
 *   what it stands, nor ElectricalDeviceNominalPower and MaximumPowerOutput, which are what a machine gives.
 * - Phases: NumberOfPhases (IFC2X3) or NumberOfLiveConductors, where two are a phase and neutral and more are three phases, else what the ports and
 *   the devices say in ConductorFunction and NumberOfPoles. Voltage: the set point of Voltage on the circuit's port,
 *   between the phases when the circuit has three.
 * - Cable: CrossSectionalArea and the material of Pset_CableSegmentTypeConductorSegment, on the cable or on the conductors it is made of. Not
 *   Pset_CableSegmentTypeCableSegment.CrossSectionalArea of IFC2X3, which is the whole cable's, nor DCResistance and ACResistance, which do
 *   not say for what length. Length: Qto_CableSegmentBaseQuantities, else along the body.
 * - Limits: MaximumAllowedVoltageDrop of the circuit, the breaker's set or rated current, and the cable's CurrentCarryingCapacity. No other is known here.
 * A calculated voltage drop has no place in IFC and is written nowhere; the current and the power have one on the cables' ports.
 *
 * Nothing is assumed: what the model and the person leave out makes a value "at least", with the reason. All that is connected counts as
 * on at once within a circuit; a load on one phase of three is counted as evenly spread, which is the least it can be; the reactance is left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/electrical-load', ['data/model', 'data/ifc-step', 'analysis/network-checks', 'analysis/run-measures', 'platform/storage/idb'], (model, ifcStep, network, measures, idb) => {
    const cls = (/** @type {string} */ words) => new Set(words.split(' ').map((x) => 'IFC' + x));
    const SUPPLY = cls('ELECTRICDISTRIBUTIONBOARD DISTRIBUTIONBOARD ELECTRICDISTRIBUTIONPOINT TRANSFORMER ELECTRICGENERATOR ELECTRICFLOWSTORAGEDEVICE SOLARDEVICE');
    const CARRIES = cls('CABLESEGMENT CABLEFITTING JUNCTIONBOX PROTECTIVEDEVICE SWITCHINGDEVICE ELECTRICTIMECONTROL MOTORCONNECTION FLOWMETER ELECTRICFLOWTREATMENTDEVICE FLOWSEGMENT FLOWFITTING FLOWCONTROLLER');
    const USES = cls('OUTLET LIGHTFIXTURE LAMP ELECTRICAPPLIANCE ELECTRICMOTOR');
    /** Systems whose cables carry no power to a load. */
    const OTHER = new Set('DATA COMMUNICATION TELEPHONE SIGNAL TV SECURITY EARTHING LIGHTNINGPROTECTION CONTROL AUDIOVISUAL ELECTROACOUSTIC FIXEDTRANSMISSIONNETWORK MOBILENETWORK MONITORINGSYSTEM'.split(' '));
    const NOT_POWER = /^(DATA|TELEPHONE|AUDIOVISUAL|COMMUNICATIONS)OUTLET$/;
    /** Why a value is not whole, in the order they are said. */
    const WHY = ['loose', 'direction', 'ring', 'beyond', 'open', 'load', 'spread', 'factor', 'phases', 'voltage', 'nocable', 'length', 'area', 'metal', 'feeder'];
    /** What of it leaves the load at least so much, and what the voltage drop. */
    const LOAD = ['loose', 'direction', 'ring', 'beyond', 'open', 'load'];
    const DROP = [...LOAD, 'spread', 'phases', 'voltage', 'nocable', 'length', 'area', 'metal'];
    /**
     * Resistivity at 20 °C in Ωm and its rise by degree: annealed copper of the international standard of 1913 (100 % IACS), and
     * aluminium of 61 % of its conductivity, as conductors are drawn from. Physical figures.
     */
    const METAL = { copper: { rho: 1.7241e-8, rise: 0.00393 }, aluminium: { rho: 1.7241e-8 / 0.61, rise: 0.00403 } };
    const ROOT3 = Math.sqrt(3); const close = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 1e-9 + 1e-5 * Math.max(Math.abs(a), Math.abs(b));
    /** What the person says of cables, by the type's name or the cable's own. */
    const keyOf = (/** @type {any} */ n, /** @type {any} */ x) => String((x && x.typeName) || n.namn || '').trim();

    /** @typedef {{voltage: number|null, phases: number|null, outlet: number|null, temperature: number|null, limit: number|null, source: string, cables: Record<string, {area: number|null, metal: string}>}} Choice
     *   phase voltage in V, 1 or 3 for circuits that do not say, W for an outlet, the conductors' °C, the highest drop from the supply in %, mm² */
    /** @returns {Choice} */
    const empty = () => ({ voltage: null, phases: null, outlet: null, temperature: null, limit: null, source: '', cables: {} });

    /**
     * @param {any} net network-checks' networkOf @param {{ports: Map<number, any>, parts: Map<number, any>, systems: Map<number, any>, unit: any, schema: string}} said data/ifc-step electricValues
     * @param {Choice} c @param {Map<number, number|null>} [lengths] the cables' along their bodies, in metres
     */
    function count(net, said, c, lengths = new Map()) {
      const own = (n) => said.parts.get(n.id) || {}; const what = (n) => own(n).what || n.typ.toUpperCase(); const at = (p) => said.ports.get(p.id) || {}; const way = network.waysOf(net);
      const electric = (n) => SUPPLY.has(what(n)) || CARRIES.has(what(n)) || USES.has(what(n));
      const power = (p) => !!p.owner && !/^IFCCABLECARRIER/.test(what(p.owner)) && (p.kind ? p.kind === 'CABLE' : electric(p.owner)) && !OTHER.has(p.system);
      const portsOf = (n) => n.ports.filter(power); const facts = (n) => ({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn });
      const supplies = Array.from(net.nodes.values()).filter((n) => SUPPLY.has(what(n)));
      const uses = (n) => !SUPPLY.has(what(n)) && !CARRIES.has(what(n)) && !(what(n) === 'IFCOUTLET' && NOT_POWER.test(own(n).kind || ''));
      /** What a consumer draws, in W, with its share that is reactive when its factor is known. */
      const loadOf = (n, by) => {
        const x = own(n); const port = by && at(by).power; const three = x.poles === 3 || (x.lines || []).length === 3; const f = x.factor > 0 && x.factor <= 1 ? x.factor : null;
        const plug = what(n) === 'IFCOUTLET'; const p = typeof port === 'number' ? port : typeof x.power === 'number' ? x.power : !plug && !three && f && x.current > 0 && x.voltage > 0 ? f * x.current * x.voltage : plug && c.outlet ? c.outlet : null;
        return { p, q: p && f ? p * Math.tan(Math.acos(f)) : 0, factor: !p || !!f, lines: x.lines || [], three };
      };

      // The circuits as they are connected: from each way out of a board, through cables, boxes, switches and what stands along it.
      const circuits = []; const inside = new Map(); const between = new Set();
      for (const n of net.nodes.values()) { const s = net.nodes.get(own(n).whole); if (s && SUPPLY.has(what(s)) && !SUPPLY.has(what(n))) { const l = inside.get(s); if (l) l.push(n); else inside.set(s, [n]); } }
      for (const s of supplies) {
        const parts = inside.get(s) || []; const starts = portsOf(s).filter((p) => p.to.length && way.get(p) !== 'SINK').map((p) => ({ port: p, by: null }));
        // A breaker that is a part of the board has the board's way out on its own port.
        for (const d of parts) for (const p of portsOf(d)) if (p.to.length && way.get(p) !== 'SINK' && !p.to.some((o) => o.owner === s || parts.includes(o.owner))) starts.push({ port: p, by: d });
        for (const start of starts) {
          if (start.port.to.some((o) => inside.get(s) && parts.includes(o.owner))) continue;  // its breaker is the start
          const items = []; const why = new Set(); const seen = new Set([s]); const boards = [];
          const add = (n, by, up) => { const item = { n, by, up, kids: /** @type {any[]} */ ([]), board: SUPPLY.has(what(n)) }; items.push(item); seen.add(n); if (up) up.kids.push(item); if (item.board) boards.push(n); return item; };
          const follow = (p, up) => { for (const o of p.to) { if (!o.owner) why.add('beyond'); else if (seen.has(o.owner)) why.add('ring'); else add(o.owner, o, up); } };
          if (start.by) { const root = add(start.by, null, null); follow(start.port, root); } else follow(start.port, null);
          for (let i = 0; i < items.length; i++) {
            const it = items[i]; if (it.board || it.n === start.by) continue; const ports = portsOf(it.n);
            for (const q of ports) if (q !== it.by) { if (q.to.length) follow(q, it); else if (/^IFCCABLE(SEGMENT|FITTING)$/.test(what(it.n))) why.add('open'); }
            if (what(it.n) === 'IFCCABLESEGMENT' && ports.length < 2) why.add('open');
          }
          // Two boards joined by a cable that does not say its way: neither is known to feed the other.
          if (way.get(start.port) !== 'SOURCE' && boards.length) { const pair = boards.concat(s).map((n) => n.id).sort((a, b) => a - b).join(); why.add('direction'); if (between.has(pair)) continue; between.add(pair); }
          circuits.push({ key: String(start.port.id), from: s, port: start.port, device: start.by, items, why, boards });
        }
      }

      // The circuits the model names, each with the one it is: by the port it comes from, else by what it holds.
      const groups = Array.from(net.systems.values()).filter((s) => /CIRCUIT$/.test(s.typ) && !OTHER.has(s.kind)).map((s) => ({ s, x: said.systems.get(s.id) || {}, of: /** @type {any} */ (null) }));
      for (const g of groups) if (g.x.origin) g.of = circuits.find((k) => !k.group && (k.port.id === g.x.origin || (k.device && k.device.ports.some((p) => p.id === g.x.origin)))) || null, g.of && (g.of.group = g);
      for (const g of groups) if (!g.of) {
        const best = circuits.filter((k) => !k.group).map((k) => ({ k, n: k.items.filter((i) => g.s.members.has(i.n)).length })).sort((a, b) => b.n - a.n)[0];
        if (best && best.n) { g.of = best.k; best.k.group = g; }
      }
      for (const g of groups) if (!g.of) {
        const items = Array.from(g.s.members).filter((n) => !SUPPLY.has(what(n)) && !/^IFCCABLECARRIER/.test(what(n))).map((n) => ({ n, by: portsOf(n).find((p) => way.get(p) !== 'SOURCE') || null, up: null, kids: [], board: false }));
        const origin = net.ports.get(g.x.origin); const from = origin && origin.owner && SUPPLY.has(what(origin.owner)) ? origin.owner : null;
        circuits.push(g.of = { key: 'g' + g.s.id, from, port: from ? origin : null, device: null, items, why: new Set(['loose']), boards: [], group: g });
      }

      const feeds = new Map(); for (const k of circuits) if (!k.why.has('direction')) for (const b of k.boards) if (!feeds.has(b)) feeds.set(b, k);
      const demands = new Map(); const busy = new Set(); const asked = new Map();
      /** What a board draws: the demands of its circuits, or else what its own port says. */
      function demandOf(s) {
        const had = demands.get(s); if (had) return had; if (busy.has(s)) return { p: 0, q: 0, factor: true, least: true, three: false, ring: true };
        busy.add(s); const list = circuits.filter((k) => k.from === s); list.forEach(solve); const port = portsOf(s).map((p) => at(p).power).find((v) => typeof v === 'number'); let out;
        if (!list.length && typeof port === 'number') out = { p: port, q: 0, factor: false, least: false, three: false };
        else out = { p: list.reduce((a, k) => a + (k.demand || 0), 0), q: list.reduce((a, k) => a + (k.q || 0), 0), ring: list.some((k) => k.demand === undefined), factor: list.every((k) => k.factor), least: !list.length || list.some((k) => k.least), three: list.length > 0 && list.every((k) => k.phases === 3 && !k.why.has('spread')) };
        busy.delete(s); demands.set(s, out); return out;
      }
      /** One circuit: the load, the current and the drop. @param {any} k */
      function solve(k) {
        if (k.done) return; k.done = true; const g = k.group ? k.group.x : {}; const why = k.why; const loads = [];
        for (const it of k.items) {
          it.p = 0; it.q = 0; it.count = 0; it.lines = []; it.three = true; it.factor = true;
          if (it.board) { const d = demandOf(it.n); if (d.ring) why.add('ring'); if (d.least) why.add('load'); Object.assign(it, { p: d.p, q: d.q, count: 1, three: d.three, factor: d.factor }); loads.push(it); } else if (uses(it.n)) {
            const x = loadOf(it.n, it.by); if (x.p === null) { why.add('load'); it.unknown = true; } Object.assign(it, { p: x.p || 0, q: x.q, count: 1, lines: x.lines, three: x.three, factor: x.factor }); loads.push(it);
          }
          it.own = it.p;
        }
        // What stands farther out is carried by all before it; the list has each after the one it comes from.
        for (let i = k.items.length - 1; i >= 0; i--) { const it = k.items[i]; if (it.up) { it.up.p += it.p; it.up.q += it.q; it.up.count += it.count; } }
        const roots = k.items.filter((i) => !i.up); const sum = (key) => roots.reduce((a, i) => a + i[key], 0); const diversity = g.diversity > 0 && g.diversity <= 1 ? g.diversity : null;
        k.connected = sum('p'); k.demand = k.connected * (diversity || 1); k.q = sum('q') * (diversity || 1); k.factor = loads.every((i) => i.factor); k.count = loads.length; k.diversity = diversity; if (!k.factor) why.add('factor');
        const poles = k.items.filter((i) => what(i.n) === 'IFCPROTECTIVEDEVICE').map((i) => own(i.n).poles).find((v) => v > 0);
        const start = k.port ? at(k.port) : {}; const onPort = start.lines || []; const union = Array.from(new Set(loads.flatMap((i) => i.lines))).sort();
        k.phases = g.phases === 1 || g.phases === 3 ? g.phases : g.live === 2 ? 1 : g.live === 3 || g.live === 4 ? 3 : onPort.length === 1 || onPort.length === 3 ? onPort.length : poles === 1 ? 1 : poles === 3 || poles === 4 ? 3
          : loads.some((i) => i.three) ? 3 : loads.length && loads.every((i) => i.lines.length) && (union.length === 1 || union.length === 3) ? union.length : c.phases;
        k.lines = onPort.length ? onPort : k.phases === 3 ? ['L1', 'L2', 'L3'] : union.length === 1 ? union : []; if (!k.phases) why.add('phases'); if (k.phases === 3 && loads.some((i) => i.p && !i.three)) why.add('spread');
        k.voltage = start.voltage > 0 ? start.voltage : c.voltage && k.phases ? c.voltage * (k.phases === 3 ? ROOT3 : 1) : null; if (!k.voltage && k.phases) why.add('voltage');
        const amps = (p, q) => (k.voltage && k.phases ? Math.hypot(p, q) / (k.voltage * (k.phases === 3 ? ROOT3 : 1)) : null);
        k.current = amps(k.demand, k.q);
        // The first breaker, the cable after it, and each cable against its own current. One load alone may draw all it is for.
        const breaker = k.items.find((i) => own(i.n).breaks > 0); k.breaks = breaker ? own(breaker.n).breaks : null; const cables = k.items.filter((i) => what(i.n) === 'IFCCABLESEGMENT'); const over = new Set();
        const first = cables[0]; k.cable = first ? { name: keyOf(first.n, own(first.n)), area: null, holds: own(first.n).holds || null } : null;
        for (const it of cables) { const f = it.count > 1 ? diversity || 1 : 1; it.flow = it.p * f; it.current = amps(it.flow, it.q * f); if (own(it.n).holds && it.current !== null && it.current > own(it.n).holds * (1 + 1e-6)) over.add('cable'); }
        if (k.breaks && k.current !== null && k.current > k.breaks * (1 + 1e-6)) over.add('breaker');
        k.unprotected = !!(k.breaks && k.cable && k.cable.holds && k.breaks > k.cable.holds * (1 + 1e-6));
        // The drop as a part of the circuit's voltage: there and back on one phase, once on three.
        const heat = c.temperature === null ? 20 : c.temperature; let length = 0; k.drop = null; k.worst = null;
        for (const it of k.items) {
          const x = own(it.n); it.long = it.up ? it.up.long : 0; it.fall = it.up ? it.up.fall : 0; it.cables = it.up ? it.up.cables : 0;
          if (what(it.n) === 'IFCCABLESEGMENT') {
            const key = keyOf(it.n, x); const given = c.cables[key] || { area: null, metal: '' }; const area = x.area || (given.area ? given.area * 1e-6 : null); const metal = x.metal || given.metal; const l = x.long || lengths.get(it.n.id) || null;
            if (!area || !metal || given.area || given.metal) if (!x.area || !x.metal) { const a = asked.get(key) || { key, ids: [], area: !x.area, metal: !x.metal }; a.ids.push(it.n.id); a.area = a.area || !x.area; a.metal = a.metal || !x.metal; asked.set(key, a); }
            if (!why.has('loose')) { if (!l) why.add('length'); if (!area) why.add('area'); if (!metal) why.add('metal'); } it.cables++; it.long += l || 0; it.area = area; if (it === first) k.cable.area = area;
            if (l && area && metal && k.voltage && k.phases) it.fall += (k.phases === 3 ? 1 : 2) * METAL[metal].rho * (1 + METAL[metal].rise * (heat - 20)) * l / area * it.p / (k.voltage * k.voltage);
          }
          if (it.count && loads.includes(it)) { length = Math.max(length, it.long); if (!it.cables && !why.has('loose')) why.add('nocable'); if (k.voltage && k.phases && !why.has('loose') && (!k.worst || it.fall > k.worst.fall)) k.worst = it; }
        }
        k.length = length || null; if (k.worst) k.drop = k.worst.fall;
        k.least = LOAD.some((w) => why.has(w)); k.dropLeast = c.temperature === null || DROP.some((w) => why.has(w)); if (k.dropLeast && !k.drop) k.drop = null; k.over = over; k.most = g.drop > 0 ? g.drop : null;
        if (k.most && k.drop !== null && k.voltage && k.drop * k.voltage > k.most * (1 + 1e-6)) over.add('drop');
      }
      circuits.forEach(solve); supplies.forEach(demandOf);
      /** The drop from the supply to a board: what its feeders take, one after the other. */
      const before = (s, depth = 0) => { const k = feeds.get(s); if (!k || depth > 32) return { drop: 0, least: depth > 32 || (!k && circuits.some((x) => x.why.has('direction') && (x.from === s || x.boards.includes(s)))) }; const it = k.items.find((i) => i.n === s); const up = before(k.from, depth + 1); return { drop: up.drop + (k.drop === null ? 0 : it.fall), least: up.least || k.dropLeast }; };
      for (const k of circuits) {
        const up = k.from ? before(k.from) : { drop: 0, least: true }; k.total = k.drop === null ? null : up.drop + k.drop; if (up.least && k.from && feeds.has(k.from)) k.why.add('feeder'); k.totalLeast = k.dropLeast || up.least;
        if (c.limit && k.total !== null && k.total * 100 > c.limit * (1 + 1e-6)) k.over.add('limit');
      }

      const reached = new Set(circuits.flatMap((k) => k.items.map((i) => i.n))); const strays = [];
      for (const k of circuits) if (k.group && k.from && !k.why.has('loose')) for (const n of k.group.s.members) if (electric(n) && !SUPPLY.has(what(n)) && !k.items.some((i) => i.n === n)) strays.push(Object.assign(facts(n), { circuit: k.group.s.name }));
      const fixtures = (n) => what(n) === 'IFCLAMP' && net.nodes.has(own(n).whole);
      const loose = Array.from(net.nodes.values()).filter((n) => USES.has(what(n)) && uses(n) && !reached.has(n) && !fixtures(n)).map((n) => Object.assign(facts(n), { why: portsOf(n).some((p) => p.to.length) ? 'unfed' : 'loose' }));
      // The cables' ports, for the model: what a consumer or a board says of its own stays.
      const writes = []; let stale = 0;
      for (const k of circuits) if (k.from && !k.least && k.factor && k.current !== null && !k.why.has('spread')) for (const it of k.items) if (it.current !== undefined && it.current !== null) for (const p of portsOf(it.n)) {
        if (p.kind !== 'CABLE' || !p.to.length) continue; if (p !== it.by && portsOf(it.n).length > 2) continue; const was = at(p);
        const wrong = [[was.power, it.flow], [was.current, it.current]].some(([a, b]) => typeof a === 'number' && !close(a, /** @type {number} */ (b))); if (wrong) stale++;
        if (wrong || typeof was.power !== 'number' || typeof was.current !== 'number') writes.push({ id: p.id, power: it.flow, current: it.current });
      }
      const nameOf = (k) => (k.group && k.group.s.name) || (k.device && k.device.namn) || (k.items[0] && what(k.items[0].n) === 'IFCPROTECTIVEDEVICE' && k.items[0].n.namn) || (k.port && k.port.name) || '';
      const natural = (a, b) => a.localeCompare(b, 'sv', { numeric: true });
      const list = circuits.map((k) => ({ key: k.key, name: nameOf(k), from: k.from && facts(k.from), port: k.port ? k.port.id : null, group: k.group ? { id: k.group.s.id, name: k.group.s.name } : null, phases: k.phases, lines: k.lines, count: k.count, connected: k.connected, demand: k.demand, diversity: k.diversity,
        current: k.current, breaks: k.breaks, cable: k.cable, length: k.length, volts: k.drop === null ? null : k.drop * k.voltage, drop: k.drop, total: k.total, most: k.most, to: k.worst ? facts(k.worst.n) : null, boards: k.boards.map(facts), least: k.least, dropLeast: k.dropLeast, totalLeast: k.totalLeast, unprotected: k.unprotected,
        why: WHY.filter((w) => k.why.has(w)), over: ['breaker', 'cable', 'drop', 'limit'].filter((w) => k.over.has(w)), unknown: k.items.filter((i) => i.unknown).map((i) => facts(i.n)), members: k.items.filter((i) => !i.board).map((i) => i.n.id) }))
        .sort((a, b) => (a.from ? 0 : 1) - (b.from ? 0 : 1) || natural(a.from ? a.from.namn : '', b.from ? b.from.namn : '') || (a.from ? a.from.id : 0) - (b.from ? b.from.id : 0) || natural(a.name, b.name));
      const boards = supplies.filter((s) => circuits.some((k) => k.from === s)).map((s) => {
        const mine = circuits.filter((k) => k.from === s); const d = demandOf(s); const f = feeds.get(s); const by = { L1: 0, L2: 0, L3: 0 }; let known = true;
        for (const k of mine) if (k.demand && (k.phases === 3 && !k.why.has('spread'))) for (const l of ['L1', 'L2', 'L3']) by[l] += k.demand / 3; else if (k.demand && k.phases === 1 && k.lines.length === 1) by[k.lines[0]] += k.demand; else if (k.demand) known = false;
        return Object.assign(facts(s), { circuits: mine.length, demand: d.p, least: d.least, lines: known && d.p ? by : null, fed: f ? facts(f.from) : null });
      });
      return { circuits: list, boards, loose, strays, asked: Array.from(asked.values()).sort((a, b) => natural(a.key, b.key)), writes, stale, unit: said.unit, schema: said.schema, systems: Array.from(net.systems.values()).map((s) => ({ id: s.id, kind: s.kind, name: s.name, circuit: /CIRCUIT$/.test(s.typ), members: new Set(Array.from(s.members, (n) => n.id)) })) };
    }

    /** @param {string} id @returns {Promise<Choice>} */
    async function choice(id) { return Object.assign(empty(), await idb.getSetting('electric.' + id, null) || {}); }
    /** @param {string} id @param {Choice} c */
    const keep = (id, c) => idb.setSetting('electric.' + id, c);

    /** What count needs of a model dataset, read once; null without an electrical installation or its file. @param {string} id */
    async function load(id) {
      const { ds, net, runs } = await network.read(id, true); const file = net.nodes.size ? await model.original(id) : null; if (!file) return null;
      const got = await ifcStep.electricValues(id + ':' + ((ds && ds.updatedAt) || '') + D.require('data/datasets').waits(id), async () => file.bytes, { ports: Array.from(net.ports.keys()), parts: Array.from(net.nodes.keys()), systems: Array.from(net.systems.keys()) });
      const said = { ports: new Map(got.ports), parts: new Map(got.parts), systems: new Map(got.systems), unit: got.unit, schema: got.schema };
      if (!Array.from(net.nodes.values()).some((n) => { const w = (said.parts.get(n.id) || {}).what || ''; return SUPPLY.has(w) || USES.has(w) || w === 'IFCCABLESEGMENT'; })) return null;
      const cables = new Map(Array.from(net.nodes.values()).filter((n) => (said.parts.get(n.id) || {}).what === 'IFCCABLESEGMENT').map((n) => [n.id, n]));
      const lengths = new Map(Array.from(measures.measure({ nodes: cables }, new Map(), runs || new Map())).map(([k, v]) => [k, v.length]));
      return { net, said, lengths, other: !!(ds && ds.source && ds.source.owner === 'other') };
    }

    /**
     * The steps that name the circuits the model has not named: an IfcDistributionCircuit of what is connected, coming from the board's
     * port. An element is in one distribution system of a kind at most, so it leaves the system of the same kind, which the circuit becomes a part of.
     * @param {any} r count's @param {(from: string, n: number) => string} nameFor @returns {Array<{tool: string, args: any}>} none for IFC2X3, whose circuits the core cannot make
     */
    function groupSteps(r, nameFor) {
      if (/^IFC2/i.test(r.schema)) return []; const steps = []; const taken = new Set(r.systems.map((/** @type {any} */ s) => s.name)); const numbers = new Map(); const held = new Set(r.systems.filter((/** @type {any} */ s) => s.circuit).flatMap((/** @type {any} */ s) => Array.from(s.members)));
      for (const k of r.circuits) {
        if (!k.from) continue; const no = (numbers.get(k.from.id) || 0) + 1; numbers.set(k.from.id, no); if (k.group || k.why.includes('direction')) continue;
        const ids = k.members.filter((/** @type {number} */ x) => !held.has(x)); if (!ids.length) continue;
        const inside = r.systems.filter((/** @type {any} */ s) => !s.circuit && ids.some((/** @type {number} */ x) => s.members.has(x))); const holds = (/** @type {any} */ s) => ids.filter((/** @type {number} */ x) => s.members.has(x)).length; const whole = inside.filter((/** @type {any} */ s) => s.kind && !OTHER.has(s.kind)).sort((/** @type {any} */ a, /** @type {any} */ b) => holds(b) - holds(a))[0];
        const kind = whole ? whole.kind : 'ELECTRICAL'; let name = nameFor(k.from.namn, no); for (let i = 2; taken.has(name); i++) name = `${nameFor(k.from.namn, no)} (${i})`; taken.add(name);
        for (const s of inside) if (s.kind === kind) steps.push({ tool: 'set_group', args: { kind: null, name: null, ids: ids.filter((/** @type {number} */ x) => s.members.has(x)), predefined_type: null, long_name: null, remove: true, id: s.id } });
        for (const x of ids) held.add(x);
        steps.push({ tool: 'create_group', args: { ifc_class: 'IfcDistributionCircuit', name, description: null, object_type: null, long_name: null, predefined_type: kind, ids, parent: whole ? whole.id : null, spatial: null, origin_port: k.port } });
      }
      return steps;
    }
    /** The steps that write the current and the power on the cables' ports, in the file's units, as analysis/air-flow does. @param {any} r @returns {Array<{tool: string, args: any}>} */
    function writeSteps(r) {
      if (/^IFC2/i.test(r.schema)) return []; const by = new Map(); const D6 = (/** @type {number} */ v) => Number(v.toPrecision(6));
      for (const w of r.writes) { const list = [['Current', D6(w.current / r.unit.current)], ['Power', D6(w.power / r.unit.power)]]; const key = JSON.stringify(list); const g = by.get(key); if (g) g.ids.push(w.id); else by.set(key, { list, ids: [w.id] }); }
      return Array.from(by.values()).flatMap(({ list, ids }) => { const out = []; for (let i = 0; i < ids.length; i += 500) out.push({ tool: 'set_properties', args: { ids: ids.slice(i, i + 500), pset: 'Pset_DistributionPortTypeCable', properties: list.map((/** @type {any[]} */ [name, v]) => ({ name, value: { upper: v, set_point: v } })) } }); return out; });
    }
    return { WHY, METAL, empty, count, load, choice, keep, groupSteps, writeSteps };
  });
})();
