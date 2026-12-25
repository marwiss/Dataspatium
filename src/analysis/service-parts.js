// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's installations as their drawings need them (P-1616): each part with its trade, its system, its size in words, the line a pipe,
 * a duct or a cable follows, its ports with what they are connected to, and which way it flows. It joins what the app reads already: the
 * network and the bodies (analysis/network-checks), the sizes (analysis/run-measures) and the flow's way (`waysOf`). A part of several
 * systems counts as in the one with the fewest parts, as data/system-names has it. Nothing is written to the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/service-parts', ['data/datasets', 'data/run-line', 'analysis/schedule', 'analysis/network-checks', 'analysis/run-measures', 'platform/turns'], (datasets, runLine, schedule, network, measures, turns) => {
    const TRADES = ['air', 'pipe', 'power'];
    const set = (words) => new Set(words.split(' ').map((x) => 'IFC' + x));
    const AIR = set('DUCTSEGMENT DUCTFITTING DUCTSILENCER DAMPER AIRTERMINAL AIRTERMINALBOX FAN AIRTOAIRHEATRECOVERY HUMIDIFIER COOLEDBEAM EVAPORATIVECOOLER UNITARYEQUIPMENT');
    const PIPE = set('PIPESEGMENT PIPEFITTING VALVE PUMP TANK SANITARYTERMINAL WASTETERMINAL STACKTERMINAL SPACEHEATER BOILER BURNER CHILLER COOLINGTOWER CONDENSER EVAPORATOR HEATEXCHANGER INTERCEPTOR FIRESUPPRESSIONTERMINAL LIQUIDTERMINAL TUBEBUNDLE');
    const POWER = set('CABLESEGMENT CABLEFITTING CABLECARRIERSEGMENT CABLECARRIERFITTING JUNCTIONBOX OUTLET LAMP LIGHTFIXTURE ELECTRICAPPLIANCE ELECTRICDISTRIBUTIONBOARD DISTRIBUTIONBOARD ELECTRICDISTRIBUTIONPOINT ELECTRICFLOWSTORAGEDEVICE ELECTRICFLOWTREATMENTDEVICE ELECTRICGENERATOR ELECTRICMOTOR ELECTRICTIMECONTROL PROTECTIVEDEVICE SWITCHINGDEVICE TRANSFORMER MOTORCONNECTION SOLARDEVICE COMMUNICATIONSAPPLIANCE AUDIOVISUALAPPLIANCE MOBILETELECOMMUNICATIONSAPPLIANCE');
    /** What a port or a system says of the trade when the class does not (IFC2X3 has one class for all that flows). */
    const OF_PORT = { DUCT: 'air', PIPE: 'pipe', CABLE: 'power', CABLECARRIER: 'power' };
    const OF_SYSTEM = { VENTILATION: 'air', AIRCONDITIONING: 'air', EXHAUST: 'air', ELECTRICAL: 'power', LIGHTING: 'power', DATA: 'power', COMMUNICATION: 'power', TELEPHONE: 'power', SIGNAL: 'power', SECURITY: 'power', TV: 'power', POWERGENERATION: 'power', LIGHTNINGPROTECTION: 'power', EARTHING: 'power' };
    /** The classes whose kind (PredefinedType) says which symbol they have. */
    const KINDS = ['VALVE', 'DAMPER', 'AIRTERMINAL', 'OUTLET', 'SWITCHINGDEVICE', 'SENSOR'];

    /** IFC2X3's classes for all that flows, whose type says what the part is. */
    const GENERAL = /^IFC(DISTRIBUTION(FLOW)?ELEMENT|FLOW(TERMINAL|SEGMENT|FITTING|CONTROLLER|MOVINGDEVICE|STORAGEDEVICE|TREATMENTDEVICE)|ENERGYCONVERSIONDEVICE)$/i;
    /** @param {any} n a node of the network @param {string} kind its system's @param {string} [is] its class, or its type's when its own is a general one @returns {string} one of TRADES, '' when nothing says it */
    function tradeOf(n, kind, is = n.typ) {
      const cls = is.toUpperCase(); if (AIR.has(cls)) return 'air'; if (PIPE.has(cls)) return 'pipe'; if (POWER.has(cls)) return 'power';
      return n.ports.map((p) => OF_PORT[p.kind]).find(Boolean) || OF_SYSTEM[kind] || (kind ? 'pipe' : '');
    }

    /**
     * The parts of a network as read. @param {{net: any, places: Record<string, number[]>|null, runs: Map<number, any>|null, sizes: Map<number, any>|null}} got network-checks' read
     * @param {Map<number, string>} [kinds] each part's PredefinedType @param {Map<number, string>} [storeys] the storey each is in @param {Map<number, string>} [types] the class the type of a part of a general class stands for
     * @returns {{parts: Map<number, any>, systems: Array<{name: string, kind: string, n: number}>}} a part {id, guid, cls, name, trade, role: 'run'|'fitting'|'part',
     *   system, size, line: [[a, b], …] in metres, ports: [{at, to: the ids it is connected to, flow}], at, width, form, storey}
     */
    const partsOf = (got, kinds = new Map(), storeys = new Map(), types = new Map()) => turns.whole(partsIn(got, kinds, storeys, types));
    /** partsOf's work, with its rests (P-1847). @param {any} got @param {Map<number, string>} kinds @param {Map<number, string>} storeys @param {Map<number, string>} types */
    function* partsIn({ net, places, runs, sizes }, kinds, storeys, types) {
      const parts = new Map(); const sized = yield* measures.measured(net, sizes || new Map(), runs || new Map()); const ways = yield* network.waysIn(net);
      const at = (guid) => { const x = places && places[guid]; return x ? x.slice(0, 3) : null; };
      const of = new Map(); for (const s of Array.from(net.systems.values()).sort((a, b) => a.members.size - b.members.size || a.id - b.id)) for (const n of s.members) if (!of.has(n)) of.set(n, s);
      const systems = new Map();
      for (const n of net.nodes.values()) {
        if (parts.size % 100 === 0) yield;
        const s = of.get(n); const name = s ? s.name.trim() : ''; const run = runs && runs.get(n.id);
        const ports = n.ports.map((p) => ({ at: at(p.guid), to: p.to.map((o) => o.owner && o.owner.id).filter(Boolean), flow: ways.get(p) || '' }));
        const placed = ports.filter((p) => p.at); const role = network.RUN.test(n.typ) ? 'run' : /FITTING$/i.test(n.typ) ? 'fitting' : 'part';
        const line = role === 'run' ? runLine.lineOf(run) : null; const ends = !line && role === 'run' && placed.length === 2;
        const middle = placed.length ? [0, 1, 2].map((k) => placed.reduce((v, p) => v + p.at[k], 0) / placed.length) : at(n.guid);
        const cls = types.get(n.id) || n.typ;
        parts.set(n.id, { id: n.id, guid: n.guid, cls, name: n.namn, trade: tradeOf(n, s ? s.kind : '', cls), role, system: name, size: (sized.get(n.id) || {}).size || '',
          line: line ? line.stretches.map((x) => [x.a, x.b]) : ends ? [[placed[0].at, placed[1].at]] : [], ports, at: middle, width: run && run.size ? (run.size.round ? run.size.w : Math.max(run.size.w, run.size.h)) : 0, form: kinds.get(n.id) || '', storey: storeys.get(n.id) || '' });
        const key = name; const had = systems.get(key); if (had) had.n++; else systems.set(key, { name, kind: s ? s.kind : '', n: 1 });
      }
      // What says nothing of its trade has that of what it is connected to.
      yield; for (const p of parts.values()) if (!p.trade) p.trade = p.ports.flatMap((x) => x.to).map((id) => (parts.get(id) || {}).trade).find(Boolean) || '';
      return { parts, systems: Array.from(systems.values()).sort((a, b) => a.name.localeCompare(b.name, 'sv', { numeric: true })) };
    }

    /** The same of a model dataset; null when it has no installations. @param {string} datasetId */
    async function read(datasetId) {
      const got = await network.read(datasetId, true); if (!got.net.nodes.size) return null;
      const { engine } = await datasets.ensureOpen(datasetId); const rows = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const turn = turns.pace(); const kinds = new Map(); const typed = new Map(); const words = KINDS.flatMap((x) => [`'IFC${x}'`, `'IFC${x}TYPE'`]).join(', '); const enumOf = (v) => (v && v.e !== undefined && String(v.e).toUpperCase() !== 'NOTDEFINED' ? String(v.e).toUpperCase() : '');
      for (const [id, typ, args] of await rows(`select id, upper(typ), attribut from _entities where upper(typ) in (${words})`)) { if (turn.due()) await turn.rest(); const a = schedule.argsOf(String(args || '')); const own = /TYPE$/.test(String(typ)); const kind = enumOf(a[own ? 9 : 8]); if (kind) (own ? typed : kinds).set(Number(id), kind); }
      const general = new Set(Array.from(got.net.nodes.values()).filter((n) => GENERAL.test(n.typ)).map((n) => n.id)); const types = new Map();
      const classes = general.size ? new Map((await rows("select id, typ from _entities where upper(typ) like 'IFC%TYPE'")).map((r) => [Number(r[0]), String(r[1]).replace(/type$/i, '')])) : new Map();
      if (typed.size || general.size) for (const [args] of await rows("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'")) {
        if (turn.due()) await turn.rest();
        const a = schedule.argsOf(String(args || '')); const of = a[5] ? Number(a[5].r) : 0; const kind = typed.get(of); const cls = classes.get(of); if (!kind && !cls) continue;
        for (const x of Array.isArray(a[4]) ? a[4] : []) if (x) { const id = Number(x.r); if (kind && !kinds.has(id)) kinds.set(id, kind); if (cls && general.has(id)) types.set(id, cls); }
      }
      const storeys = new Map((await rows('select id, vaning from data where vaning is not null')).map((r) => [Number(r[0]), String(r[1])]));
      return turns.through(partsIn(got, kinds, storeys, types));
    }
    return { TRADES, tradeOf, partsOf, read };
  });
})();
