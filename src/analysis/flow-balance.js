// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The flow of every port of a network (analysis/network-checks) out of what its ends say, for air and for water under pressure alike
 * (P-1610, P-1611). What goes into a part comes out of it, so a port's flow follows when the part's others are known. Nothing is
 * assumed: an end without a flow, an open end, a way nobody says and a ring leave what they reach unknown, with that reason. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/flow-balance', ['analysis/network-checks'], (network) => {
    /** Why a flow is unknown, in the order they are said. */
    const WHY = ['uneven', 'noflow', 'direction', 'several', 'open', 'beyond', 'ring', 'ways', 'none'];
    /**
     * What flows. `port` and `kinds`: the ports' kind and the systems' where it is said; `self`: the classes whose ports are its own when nothing
     * says it; `terminal`: where the flow is used, `both` when it goes in and out there; `treats`: what it passes through beside pipes, ducts,
     * fittings and valves; `moves`: what drives or feeds it, passed through when it is connected on two sides.
     * @typedef {{key: string, port: string, kinds: Set<string>|null, self: RegExp, terminal: RegExp, both: boolean, treats: RegExp, moves: RegExp, drives: RegExp, segment: RegExp, set: string}} Medium
     */
    /** @type {Medium} */
    const AIR = { key: 'air', port: 'DUCT', kinds: null, self: /^IFC(DUCT|AIR(?!TOAIR)|FAN$|DAMPER$)/i, terminal: /^IFCAIRTERMINAL$/i, both: false, treats: /^IFC(DUCTSILENCER|FILTER|COIL|HUMIDIFIER|FLOWTREATMENTDEVICE|AIRTERMINALBOX)$/i,
      moves: /^IFC(FAN|FLOWMOVINGDEVICE)$/i, drives: /^IFC(FAN|FLOWMOVINGDEVICE)$/i, segment: /^IFC(DUCT|FLOW)SEGMENT$/i, set: 'Pset_DistributionPortTypeDuct' };
    /** Water under pressure: drains fall by themselves, and gas, oil and refrigerants are other fluids. @type {Medium} */
    const WATER = { key: 'water', port: 'PIPE', kinds: new Set(['DOMESTICCOLDWATER', 'DOMESTICHOTWATER', 'WATERSUPPLY', 'HEATING', 'CHILLEDWATER', 'CONDENSERWATER', 'FIREPROTECTION']), self: /^IFC(PIPE|VALVE$|PUMP$)/i,
      terminal: /^IFC(SPACEHEATER|SANITARYTERMINAL|LIQUIDTERMINAL|FIRESUPPRESSIONTERMINAL|COOLEDBEAM|COIL|FLOWTERMINAL)$/i, both: true, treats: /^IFC(FILTER|FLOWTREATMENTDEVICE)$/i,
      moves: /^IFC(PUMP|FLOWMOVINGDEVICE|BOILER|CHILLER|HEATEXCHANGER|ENERGYCONVERSIONDEVICE|TANK)$/i, drives: /^IFC(PUMP|FLOWMOVINGDEVICE)$/i, segment: /^IFC(PIPE|FLOW)SEGMENT$/i, set: 'Pset_DistributionPortTypePipe' };
    const close = (a, b) => Math.abs(a - b) <= 1e-9 + 1e-5 * Math.max(Math.abs(a), Math.abs(b));

    /**
     * The room inside a duct or a pipe: its area in m² and its hydraulic diameter, four times the area through the edge. Inside the wall
     * when the file gives one, else of the size it says. @param {any} run @param {any[]} said its ports' sizes
     * @returns {{area: number, d: number, inner: boolean}|null}
     */
    function sectionOf(run, said) {
      const of = (z, wall) => { const [w, d] = [z.w - 2 * wall, (z.h || z.w) - 2 * wall]; return w > 0 && d > 0 ? { area: z.round ? Math.PI * w * w / 4 : w * d, d: z.round ? w : 2 * w * d / (w + d), inner: wall > 0 } : null; };
      if (run && run.size && run.wall) return of(run.size, run.wall);
      const inner = said.find((p) => p && p.inner); if (inner) return Object.assign({}, of({ w: inner.inner, round: true }, 0), { inner: true });
      const port = said.find((p) => p && p.width); if (port) return of({ w: port.width, h: port.height || port.width, round: !port.height }, 0);
      const profile = said.map((p) => p && p.profile).find(Boolean); if (run && run.size) return of(run.size, 0);
      if (profile) return of(profile, profile.wall || 0);
      const outer = said.map((p) => p && (p.nominal || p.outer)).find(Boolean); return outer ? of({ w: outer, round: true }, 0) : null;
    }

    /**
     * The flow of every port that can be known, and why the others cannot. @param {any} net network-checks' networkOf
     * @param {{ports: Map<number, any>, parts: Map<number, any>}} said data/ifc-step flowValues, in m³/s @param {Medium} medium
     */
    function solve(net, said, medium) {
      const way = network.waysOf(net);
      const kindOf = (p) => (p.system ? [p.system] : p.owner ? Array.from(p.owner.kinds) : []);
      const own = (p) => (p.kind ? p.kind === medium.port : !!p.owner && medium.self.test(p.owner.typ)) && (!medium.kinds || !kindOf(p).length || kindOf(p).some((k) => /** @type {Set<string>} */ (medium.kinds).has(k)));
      const holds = (p) => own(p) || p.to.some(own);
      const parts = Array.from(net.nodes.values()).map((n) => ({ n, ports: n.ports.filter(holds) })).filter((x) => x.ports.length);
      const at = new Map(parts.map((x) => [x.n, x]));
      const passes = ({ n, ports }) => !medium.terminal.test(n.typ) && (n.through || medium.treats.test(n.typ) || (medium.moves.test(n.typ) && ports.length === 2 && ports.every((p) => p.to.length)));
      const through = new Set(parts.filter(passes).map((x) => x.n));
      /** Flow out of the port's own part, in m³/s; into it is below nought. */
      const flow = new Map(); const queue = []; const stopped = new Map();
      const set = (p, v) => {
        if (flow.has(p)) return; flow.set(p, v); if (p.owner) queue.push(p.owner);
        if (p.to.length === 1 && p.to[0].to.length === 1) set(p.to[0], v === 0 ? 0 : -v);
      };
      const terminals = [];
      for (const { n, ports } of parts) {
        if (!medium.terminal.test(n.typ)) { if (through.has(n)) queue.push(n); continue; }
        const joined = ports.filter((p) => p.to.length); const design = (said.parts.get(n.id) || {}).design; const portFlow = (p) => (said.ports.get(p.id) || {}).flow; const one = joined.length === 1; const port = one ? portFlow(joined[0]) : null;
        // What goes in at one port of two comes out at the other.
        const values = joined.map((p) => [one ? design : null, portFlow(p), medium.both && joined.length === 2 ? portFlow(joined.find((o) => o !== p)) : null].find((v) => typeof v === 'number' && v >= 0));
        const signs = joined.map((p) => ({ SOURCE: 1, SINK: -1 }[way.get(p)] || 0)); const value = values[0];
        const why = !joined.length ? 'loose' : joined.length > 1 && !medium.both ? 'several' : values.includes(undefined) ? 'noflow' : values.some((v, i) => v && !signs[i]) ? 'direction' : '';
        const other = typeof design === 'number' && typeof port === 'number' && !close(design, port) ? port : null;
        terminals.push({ n, ports: joined, value: value === undefined ? null : value, from: one && typeof design === 'number' && design >= 0 ? 'terminal' : value === undefined ? '' : 'port', other, why });
        if (why) stopped.set(n, why); else joined.forEach((p, i) => set(p, values[i] ? signs[i] * Number(values[i]) : 0));
      }
      if (!medium.both) for (const n of net.nodes.values()) if (medium.terminal.test(n.typ) && !at.has(n)) { const { design } = said.parts.get(n.id) || {}; terminals.push({ n, ports: [], value: typeof design === 'number' ? design : null, from: typeof design === 'number' ? 'terminal' : '', other: null, why: 'loose' }); }
      const uneven = [];
      while (queue.length) {
        const n = queue.pop(); if (!through.has(n)) continue;
        const { ports } = at.get(n); const left = ports.filter((p) => !flow.has(p)); const sum = ports.reduce((s, p) => s + (flow.get(p) || 0), 0);
        if (left.length === 1 && left[0].to.length && ports.length > 1) set(left[0], Math.abs(sum) < 1e-12 ? 0 : -sum);
        else if (left.length === 1 && ports.length === 1 && (said.parts.get(n.id) || {}).stops) set(left[0], 0);
        else if (!left.length && ports.length > 1 && Math.abs(sum) > 1e-9 + 1e-5 * Math.max(...ports.map((p) => Math.abs(flow.get(p)))) && !uneven.some((x) => x.n === n)) uneven.push({ n, by: Math.abs(sum) });
      }
      // What is left, in the pieces that hang together, with everything in a piece that hinders the count.
      const why = new Map();
      for (const { n } of parts) {
        if (!through.has(n) || why.has(n) || !at.get(n).ports.some((p) => !flow.has(p))) continue;
        const piece = [n]; const seen = new Set(piece); const found = new Set(); let edges = 0; let known = false;
        for (const x of piece) {
          const ports = at.get(x).ports;
          for (const p of ports) {
            if (flow.has(p)) { if (flow.get(p)) known = true; continue; }
            if (!p.to.length) { found.add('open'); continue; }
            if (p.to.length > 1 || p.to[0].to.length > 1) found.add('several');
            for (const o of p.to) {
              if (!o.owner) { found.add('beyond'); continue; }
              if (through.has(o.owner)) { edges++; if (!seen.has(o.owner)) { seen.add(o.owner); piece.push(o.owner); } } else if (stopped.has(o.owner)) found.add(stopped.get(o.owner));
            }
          }
          // A part with one port only: the file has nothing of its other end.
          if (ports.length === 1) found.add('open');
        }
        if (edges / 2 >= piece.length) found.add('ring');
        if (!found.size) found.add(known ? 'ways' : 'none');
        const list = WHY.filter((w) => found.has(w)); for (const x of piece) why.set(x, list);
      }
      // Where the two sides do not agree neither is the part's flow.
      for (const { n } of uneven) why.set(n, ['uneven']);
      const against = Array.from(flow).filter(([p, v]) => v && through.has(p.owner) && p.flow === (v > 0 ? 'SINK' : 'SOURCE')).map(([p]) => p.owner);
      return { parts, at, through, flow, terminals, uneven, why, against: Array.from(new Set(against)) };
    }
    return { WHY, AIR, WATER, close, sectionOf, solve };
  });
})();
