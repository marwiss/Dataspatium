// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The network of a model's installations tried (P-299): open ends, the direction of the flow and whether each system hangs together,
 * from the ports (IfcDistributionPort) and how they are connected (IfcRelConnectsPorts), without Python and without geometry. The
 * answer has the form of model health (analysis/model-health), so the same list shows both.
 *
 * A port belongs to its element through IfcRelNests or, in IFC2X3 and allowed in IFC4, IfcRelConnectsPortToElement. A pipe, a duct, a
 * fitting or a valve has every port connected; a terminal or a piece of equipment may rightly have an open port (the air into the
 * room, a drain), so there only one without any connection is a finding, and its open ports are counted apart. SOURCE is flow out
 * of the element and SINK flow into it (IfcFlowDirectionEnum), so two connected ports have one of each. Two elements hang together
 * through connected ports, through the element that realises the connection, or through IfcRelConnectsElements.
 *
 * With the ports' places in the file (P-722) two more are tried: open ports that meet without being connected, and connected ports
 * that lie apart, unless an element between them realises the connection. With the bodies too (P-1576), a pipe, a duct or a cable
 * whose body ends where it has no port, while a port of it lies elsewhere on its line: one whose length was changed without its port.
 *
 * And with what the ports say of their size (P-1601): connected ports of other sizes, and a port of another size than its own pipe's
 * profile, like against like, since a nominal diameter is neither the outer nor the inner one. A waste pipe may not run uphill or lie
 * flat; how little it may fall is only tried against a figure the person gives with its source. Waste and air run in trees, so parts
 * in a ring there are found; water, heating and electricity may rightly run in rings and are left alone. A system's source is a
 * machine or a board (SOURCES) that hangs together with it, and what the flow does not lead to or from is not reached. What the file
 * does not say enough for is said in `unread`, never passed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/network-checks', ['data/datasets', 'data/model', 'data/ifc-step', 'analysis/schedule', 'analysis/model-health', 'data/run-line', 'data/ifc-validation', 'platform/turns', 'ui/i18n'], (datasets, model, ifcStep, schedule, health, runLine, validation, turns, i18n) => {
    const CHECKS = [
      { id: 'N01', severity: 'major' }, { id: 'N02', severity: 'major' }, { id: 'N03', severity: 'major' }, { id: 'N04', severity: 'major' },
      { id: 'N05', severity: 'major' }, { id: 'N06', severity: 'minor' }, { id: 'N07', severity: 'minor' },
      { id: 'N08', severity: 'major' }, { id: 'N09', severity: 'minor' }, { id: 'N10', severity: 'major' },
      { id: 'N11', severity: 'major' }, { id: 'N12', severity: 'minor' }, { id: 'N13', severity: 'major' }, { id: 'N14', severity: 'minor' }, { id: 'N15', severity: 'minor' }, { id: 'N16', severity: 'major' },
    ];
    /** Ports within this of each other meet, in metres. */
    const NEAR = 0.01;
    /** Sizes that differ less than this are the same, in metres. */
    const SAME = 0.001;
    /** A pipe whose ends differ less in height than this, in metres, lies flat: the precision of a file. */
    const FLAT = 0.0001;
    /** The checks that need the ports' places. */
    const PLACED = ['N08', 'N09', 'N10', 'N13'];
    /** What has a line with an end to each side. */
    const RUN = /SEGMENT$/i;
    const EXAMPLES = 20;
    /** After so many the page may have its turn. */
    const EACH = 200;
    /** IFC's classes by what they are in the network: those the flow passes through, and those it begins, ends or is changed in. */
    const THROUGH = new Set(['FLOWSEGMENT', 'CABLECARRIERSEGMENT', 'CABLESEGMENT', 'DUCTSEGMENT', 'PIPESEGMENT', 'CONVEYORSEGMENT', 'FLOWFITTING', 'CABLECARRIERFITTING', 'CABLEFITTING', 'DUCTFITTING', 'JUNCTIONBOX', 'PIPEFITTING',
      'FLOWCONTROLLER', 'AIRTERMINALBOX', 'DAMPER', 'FLOWMETER', 'VALVE'].map((x) => 'IFC' + x));
    const ENDS = new Set(['DISTRIBUTIONFLOWELEMENT', 'FLOWTERMINAL', 'AIRTERMINAL', 'AUDIOVISUALAPPLIANCE', 'COMMUNICATIONSAPPLIANCE', 'ELECTRICAPPLIANCE', 'FIRESUPPRESSIONTERMINAL', 'LAMP', 'LIGHTFIXTURE', 'MEDICALDEVICE', 'OUTLET',
      'SANITARYTERMINAL', 'SPACEHEATER', 'STACKTERMINAL', 'WASTETERMINAL', 'LIQUIDTERMINAL', 'MOBILETELECOMMUNICATIONSAPPLIANCE', 'SIGNAL', 'ENERGYCONVERSIONDEVICE', 'AIRTOAIRHEATRECOVERY', 'BOILER', 'BURNER', 'CHILLER', 'COIL', 'CONDENSER',
      'COOLEDBEAM', 'COOLINGTOWER', 'ELECTRICGENERATOR', 'ELECTRICMOTOR', 'ENGINE', 'EVAPORATIVECOOLER', 'EVAPORATOR', 'HEATEXCHANGER', 'HUMIDIFIER', 'MOTORCONNECTION', 'SOLARDEVICE', 'TRANSFORMER', 'TUBEBUNDLE', 'UNITARYEQUIPMENT',
      'FLOWMOVINGDEVICE', 'COMPRESSOR', 'FAN', 'PUMP', 'FLOWSTORAGEDEVICE', 'ELECTRICFLOWSTORAGEDEVICE', 'TANK', 'FLOWTREATMENTDEVICE', 'DUCTSILENCER', 'ELECTRICFLOWTREATMENTDEVICE', 'FILTER', 'INTERCEPTOR',
      'DISTRIBUTIONCHAMBERELEMENT', 'ELECTRICDISTRIBUTIONBOARD', 'DISTRIBUTIONBOARD', 'ELECTRICDISTRIBUTIONPOINT', 'ELECTRICTIMECONTROL', 'PROTECTIVEDEVICE', 'SWITCHINGDEVICE'].map((x) => 'IFC' + x));
    /** The kinds of system where what flows runs down by itself (IfcDistributionSystemEnum). */
    const DOWN = new Set(['DRAINAGE', 'RAINWATER', 'SEWAGE', 'STORMWATER', 'WASTEWATER']);
    /** Those that branch as a tree. */
    const TREE = new Set([...DOWN, 'VENTILATION', 'EXHAUST', 'VENT']);
    /** Those that have no source to flow from: waste has many, and the others carry no flow. */
    const NO_SOURCE = new Set([...DOWN, 'VENT', 'COMMUNICATION', 'CONTROL', 'CONVEYING', 'DATA', 'DISPOSAL', 'EARTHING', 'ELECTROACOUSTIC', 'LIGHTNINGPROTECTION', 'MUNICIPALSOLIDWASTE', 'OPERATIONAL', 'SECURITY', 'SIGNAL', 'TV',
      'FIXEDTRANSMISSIONNETWORK', 'MOBILENETWORK', 'MONITORINGSYSTEM']);
    /** What a system can be fed or driven by. */
    const SOURCES = new Set(['FLOWMOVINGDEVICE', 'COMPRESSOR', 'FAN', 'PUMP', 'UNITARYEQUIPMENT', 'AIRTOAIRHEATRECOVERY', 'ENERGYCONVERSIONDEVICE', 'BOILER', 'BURNER', 'CHILLER', 'COOLINGTOWER', 'HEATEXCHANGER', 'SOLARDEVICE',
      'ELECTRICGENERATOR', 'TRANSFORMER', 'FLOWSTORAGEDEVICE', 'ELECTRICFLOWSTORAGEDEVICE', 'TANK', 'ELECTRICDISTRIBUTIONBOARD', 'DISTRIBUTIONBOARD', 'ELECTRICDISTRIBUTIONPOINT'].map((x) => 'IFC' + x));
    const OTHER = { SOURCE: 'SINK', SINK: 'SOURCE', SOURCEANDSINK: 'SOURCEANDSINK' };
    const RELATIONS = ['IFCDISTRIBUTIONPORT', 'IFCRELNESTS', 'IFCRELCONNECTSPORTTOELEMENT', 'IFCRELCONNECTSPORTS', 'IFCRELCONNECTSELEMENTS', 'IFCRELASSIGNSTOGROUP', 'IFCSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCELECTRICALCIRCUIT'];
    const refOf = (v) => (v && v.r !== undefined ? Number(v.r) : null);
    const refs = (v) => (Array.isArray(v) ? v : []).map(refOf).filter((x) => x !== null);
    const enumOf = (v) => (v && v.e !== undefined && !['NOTDEFINED', 'USERDEFINED'].includes(String(v.e).toUpperCase()) ? String(v.e).toUpperCase() : '');

    /**
     * The network as read. @param {Array<{id: number, guid: string, typ: string, namn: string}>} elements the installations' elements
     * @param {Array<{id: number, typ: string, args: any[]}>} entities the ports, their relationships and the systems
     */
    const networkOf = (elements, entities) => turns.whole(joinUp(elements, entities));
    /** networkOf's work, with its rests (P-1847). @param {any[]} elements @param {any[]} entities */
    function* joinUp(elements, entities) {
      let n0 = 0; const rests = () => ++n0 % EACH === 0;
      const nodes = new Map(elements.map((e) => [e.id, Object.assign({ ports: /** @type {any[]} */ ([]), through: THROUGH.has(e.typ.toUpperCase()), systems: 0, kinds: new Set() }, e)]));
      const ports = new Map(); const systems = new Map(); const links = []; const joins = [];
      for (const e of entities) {
        if (rests()) yield;
        if (e.typ === 'IFCDISTRIBUTIONPORT') ports.set(e.id, { id: e.id, guid: String(e.args[0] || ''), kind: enumOf(e.args[8]), name: String(e.args[2] || ''), flow: enumOf(e.args[7]), system: enumOf(e.args[9]), owner: null, to: /** @type {any[]} */ ([]) });
        else if (/SYSTEM$|CIRCUIT$/.test(e.typ)) systems.set(e.id, { id: e.id, guid: String(e.args[0] || ''), typ: e.typ, kind: /^IFC(SYSTEM|ELECTRICALCIRCUIT)$/.test(e.typ) ? '' : enumOf(e.args[6]), own: e.typ !== 'IFCSYSTEM' && !!e.args[6] && String(e.args[6].e).toUpperCase() === 'USERDEFINED', name: String(e.args[2] || e.args[5] || ''), members: new Set() });
      }
      const own = (portId, elementId) => { const p = ports.get(portId); const n = nodes.get(elementId); if (p && n && !p.owner) { p.owner = n; n.ports.push(p); } };
      for (const { typ, args } of entities) {
        if (rests()) yield;
        if (typ === 'IFCRELNESTS') for (const x of refs(args[5])) own(x, refOf(args[4]));
        else if (typ === 'IFCRELCONNECTSPORTTOELEMENT') own(refOf(args[4]), refOf(args[5]));
      }
      for (const { typ, args } of entities) {
        if (rests()) yield;
        if (typ === 'IFCRELCONNECTSPORTS') {
          const a = ports.get(refOf(args[4])); const b = ports.get(refOf(args[5]));
          if (a && b && a !== b) { a.to.push(b); b.to.push(a); links.push([a.owner, b.owner]); const by = nodes.get(refOf(args[6])); if (refOf(args[6]) !== null) (a.over = a.over || new Set()).add(b); if (by) { links.push([by, a.owner], [by, b.owner]); joins.push([by, a.owner], [by, b.owner]); } }
        } else if (typ === 'IFCRELCONNECTSELEMENTS') { const pair = [nodes.get(refOf(args[5])), nodes.get(refOf(args[6]))]; links.push(pair); joins.push(pair); }
        else if (typ === 'IFCRELASSIGNSTOGROUP') {
          const s = systems.get(refOf(args[6]));
          if (s) for (const x of refs(args[4])) { const n = nodes.get(x) || (ports.get(x) || {}).owner; if (n && !s.members.has(n)) { s.members.add(n); n.systems++; if (s.kind) n.kinds.add(s.kind); } }
        }
      }
      const whole = (list) => list.filter(([a, b]) => a && b && a !== b);
      return { nodes, ports, systems, links: whole(links), joins: whole(joins) };
    }

    /**
     * The way of the flow at each port, SOURCE out of the element: the port's own word, or else that of what it is connected to, and
     * through a part of two ports. @param {{ports: Map<number, any>}} net @returns {Map<any, string>} without those nothing says it of
     */
    const waysOf = (net) => turns.whole(waysIn(net));
    /** waysOf's work, with its rests. @param {any} net */
    function* waysIn(net) {
      let n = 0; const way = new Map(); const queue = [];
      const say = (p, flow) => { if (flow && !way.has(p)) { way.set(p, flow); queue.push(p); } };
      for (const p of net.ports.values()) say(p, p.flow);
      while (queue.length) {
        if (++n % EACH === 0) yield;
        const p = queue.pop(); const other = OTHER[way.get(p)];
        for (const o of p.to) say(o, other);
        if (p.owner && p.owner.through && p.owner.ports.length === 2) say(p.owner.ports.find((o) => o !== p), other);
      }
      return way;
    }

    /** The sizes a port says and those of a pipe's own profile, each by what it measures. `slack`: how much a duct's sheet may make. */
    function measuresOf(port, run) {
      const out = /** @type {any} */ ({});
      const add = (z, wall) => {
        if (z.round) { out.outer = out.outer || z.w; if (wall) out.inner = out.inner || z.w - 2 * wall; }
        out.box = out.box || (z.round ? { w: z.w, round: true, slack: 2 * wall } : { w: z.w, h: z.h, slack: 2 * wall });
      };
      if (port) {
        for (const key of ['nominal', 'outer', 'inner']) if (port[key]) out[key] = port[key];
        if (port.width) out.box = { w: port.width, h: port.height || undefined, slack: 0 };
        if (port.profile) add(port.profile, port.profile.wall);
      }
      if (run && run.size) add(run.size, run.wall || 0);
      return out;
    }
    /**
     * Two sizes against each other by the first measure both have. @param {any} a @param {any} b measuresOf's
     * @returns {null|{same: boolean, a: any, b: any}} null when they have none in common
     */
    function compared(a, b) {
      for (const key of ['nominal', 'outer', 'inner']) if (a[key] && b[key]) return { same: Math.abs(a[key] - b[key]) <= SAME, a: { w: a[key] }, b: { w: b[key] } };
      const x = a.box; const y = b.box;
      if (!x || !y) return null;
      const near = SAME + Math.max(x.slack, y.slack);
      if (x.h && y.h) {
        // Which side is the width is each profile's own to say.
        const [p, q] = [[x.w, x.h], [y.w, y.h]].map((l) => l.sort((m, n) => m - n));
        return { same: Math.abs(p[0] - q[0]) <= near && Math.abs(p[1] - q[1]) <= near, a: x, b: y };
      }
      if (x.h || y.h) return (x.h ? y : x).round ? { same: false, a: x, b: y } : null;
      return { same: Math.abs(x.w - y.w) <= near, a: x, b: y };
    }

    /**
     * The rings of a graph: the parts left together when every connection that alone holds two sides together is taken away.
     * @param {any[]} nodes @param {Array<[any, any]>} edges @returns {any[][]}
     */
    function ringsOf(nodes, edges) {
      const next = new Map(nodes.map((n) => [n, /** @type {Array<[any, number]>} */ ([])]));
      edges.forEach(([a, b], i) => { next.get(a).push([b, i]); next.get(b).push([a, i]); });
      const order = new Map(); const low = new Map(); const bridge = new Set();
      for (const start of nodes) {
        if (order.has(start)) continue;
        order.set(start, order.size); low.set(start, order.get(start)); const stack = [{ n: start, by: -1, i: 0 }];
        while (stack.length) {
          const top = stack[stack.length - 1]; const list = next.get(top.n);
          if (top.i < list.length) {
            const [o, e] = list[top.i++];
            if (e === top.by) continue;
            if (order.has(o)) low.set(top.n, Math.min(low.get(top.n), order.get(o))); else { order.set(o, order.size); low.set(o, order.get(o)); stack.push({ n: o, by: e, i: 0 }); }
          } else {
            stack.pop(); const up = stack[stack.length - 1];
            if (up) { low.set(up.n, Math.min(low.get(up.n), low.get(top.n))); if (low.get(top.n) > order.get(up.n)) bridge.add(top.by); }
          }
        }
      }
      const seen = new Set(); const rings = [];
      for (const start of nodes) {
        if (seen.has(start)) continue;
        const ring = [start]; seen.add(start);
        for (const n of ring) for (const [o, e] of next.get(n)) if (!bridge.has(e) && !seen.has(o)) { seen.add(o); ring.push(o); }
        if (ring.length > 1) rings.push(ring);
      }
      return rings;
    }

    /**
     * How far a port on a body's line lies from the end it is missing at, in metres; 0 when every end has its port or no port lies
     * elsewhere on the line (one on the side of a duct is a branch), null when the body is made in a way this does not follow.
     * @param {any} run data/ifc-shape's of the element @param {number[][]} ports their places @returns {number|null}
     */
    function strayOf(run, ports) {
      const met = endsOf(run, ports);
      if (!met) return null;
      const gaps = met.bare.flatMap((e) => met.astray.map((p) => fromEnd(e, p)).filter((x) => x.out <= NEAR).map((x) => x.along));
      return gaps.length ? Math.min(...gaps) : 0;
    }
    /** A place seen from an end: along the line and out from it. */
    function fromEnd(e, p) {
      const d = [0, 1, 2].map((k) => p[k] - e.at[k]); const far = Math.hypot(d[0], d[1], d[2]);
      if (!e.way) return { along: far, out: 0 };
      const along = Math.abs(d[0] * e.way[0] + d[1] * e.way[1] + d[2] * e.way[2]); return { along, out: Math.sqrt(Math.max(0, far * far - along * along)) };
    }
    /**
     * The ends of a body, those of them without a port, and the ports at neither end; null when the body is made in a way this does not
     * follow. @param {any} run @param {number[][]} ports @returns {{ends: any[], bare: any[], astray: number[][]}|null}
     */
    function endsOf(run, ports) {
      const line = run && runLine.lineOf(run); const last = line && line.stretches[line.stretches.length - 1];
      const way = (s) => [0, 1, 2].map((k) => (s.b[k] - s.a[k]) / (s.to - s.from));
      const ends = line ? [{ at: line.stretches[0].a, way: way(line.stretches[0]) }, { at: last.b, way: way(last) }] : run && run.ends ? run.ends.map((at) => ({ at, way: null })) : null;
      if (!ends) return null;
      const meets = (e, p) => { const x = fromEnd(e, p); return x.along <= NEAR && x.out <= (run.reach || 0) + NEAR; };
      return { ends, bare: ends.filter((e) => !ports.some((p) => meets(e, p))), astray: ports.filter((p) => !ends.some((e) => meets(e, p))) };
    }

    /**
     * The checks of a network. @param {ReturnType<typeof networkOf>} net @param {Record<string, number[]>|null} [places] the ports' by GlobalId, the place first
     * @param {Map<number, any>|null} [runs] the bodies of the pipes, ducts and cables (data/ifc-shape)
     * @param {{sizes?: Map<number, any>|null, fits?: Map<number, any>|null, least?: {fall: number, source: string}|null}} [more] fits: the fittings' bodies as `runs`; sizes: what the ports say of their size (data/ifc-step portSizes); the least
     *   fall of a waste pipe, metre per metre, with where the person has it from
     * @returns {{parts: number, checks: Record<string, any>, ports: number, connections: number, openAtEnds: number, placed: number, bodies: number, unread: Array<{why: string, checks: string[], n?: number, part?: boolean}>}} as the
     *   worker of model health answers, with the ports, the connections and the open ports on terminals and equipment; `unread`: what could not be tried and
     *   why, `part` when the check was made of the others
     */
    function check(net, places = null, runs = null, more = {}) {
      const checks = Object.fromEntries(CHECKS.map((c) => [c.id, { count: 0, examples: [], ids: [], found: [] }]));
      const put = (id, n, more) => {
        const c = checks[id]; c.count++; c.ids.push(n.id);
        c.found.push(Object.assign({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn }, more));
        if (c.examples.length < EXAMPLES) c.examples.push(c.found[c.found.length - 1]);
      };
      /** A finding of several elements, told as one. */
      const gather = (id, x) => { const c = checks[id]; c.count++; for (const one of x.ids) c.ids.push(one); c.found.push(x); if (c.examples.length < EXAMPLES) c.examples.push(x); };
      const linked = new Set(net.links.flat()); let openAtEnds = 0;
      // What hangs together, by joining the two sides of each connection.
      const root = new Map(); const find = (n) => { let r = n; while (root.has(r)) r = root.get(r); if (r !== n) root.set(n, r); return r; };
      for (const [a, b] of net.links) { const x = find(a); const y = find(b); if (x !== y) root.set(x, y); }
      for (const n of net.nodes.values()) {
        if (!n.systems) put('N07', n);
        if (!n.ports.length) { if (!linked.has(n)) put('N01', n); continue; }
        const open = n.ports.filter((p) => !p.to.length);
        if (n.through) { if (open.length) put('N02', n, { open: open.length, of: n.ports.length }); } else {
          openAtEnds += open.length;
          if (open.length === n.ports.length && !linked.has(n)) put('N03', n);
        }
        // Flow into every port of a pipe, or out of every one.
        const ways = new Set(n.ports.map((p) => p.flow));
        if (n.through && n.ports.length > 1 && ways.size === 1 && (ways.has('SOURCE') || ways.has('SINK'))) put('N04', n, { detail: ways.has('SOURCE') ? 'out' : 'in' });
      }
      let connections = 0;
      const at = (p) => (places && p.owner && places[p.guid]) || null;
      const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const nameOf = (n) => [n.typ, n.namn].filter(Boolean).join(' ');
      const placed = Array.from(net.ports.values()).filter(at);
      // Open ends that meet: in the order of x, each is tried against those after it within reach.
      const loose = placed.filter((p) => !p.to.length).sort((p, q) => at(p)[0] - at(q)[0]);
      loose.forEach((p, i) => {
        for (let k = i + 1; k < loose.length && at(loose[k])[0] - at(p)[0] <= NEAR; k++) {
          const q = loose[k];
          if (q.owner !== p.owner && apart(at(p), at(q)) <= NEAR) put('N08', p.owner, { to: nameOf(q.owner) });
        }
      });
      for (const p of net.ports.values()) {
        for (const o of p.to) {
          if (p.id > o.id) continue;
          connections++;
          const n = p.owner || o.owner; const other = p.owner ? o.owner : null;
          if (!n) continue;
          const to = other ? nameOf(other) : '';
          if (at(p) && at(o) && !(p.over && p.over.has(o)) && !(o.over && o.over.has(p)) && apart(at(p), at(o)) > NEAR) put('N09', n, { far: apart(at(p), at(o)), to });
          if (p.flow === o.flow && (p.flow === 'SOURCE' || p.flow === 'SINK')) put('N04', n, { detail: p.flow === 'SOURCE' ? 'source' : 'sink', to });
          if (p.system && o.system && p.system !== o.system) put('N05', n, { a: p.system, b: o.system, to });
        }
      }
      let bodies = 0;
      for (const [id, run] of runs || []) {
        const n = net.nodes.get(id);
        if (!n || !n.ports.length || !n.ports.every(at)) continue;
        const far = strayOf(run, n.ports.map((p) => /** @type {number[]} */ (at(p)).slice(0, 3)));
        if (far === null) continue;
        bodies++;
        if (far) put('N10', n, { far });
      }
      const unread = /** @type {Array<{why: string, checks: string[], n?: number, part?: boolean}>} */ ([]);
      /** Said of a check that could not be tried in `left` cases, and could in `tried`. */
      const untried = (why, id, left, tried) => { if (!tried) unread.push({ why, checks: [id] }); else if (left) unread.push({ why: why + '.part', checks: [id], n: left, part: true }); };
      const kindsOf = (n) => { const k = new Set(n.kinds); for (const p of n.ports) if (p.system) k.add(p.system); return k; };
      if (net.ports.size) {
        if (!placed.length) unread.push({ why: 'places', checks: PLACED }); else if (!bodies) unread.push({ why: 'bodies', checks: ['N10'] });
        if (!connections) unread.push({ why: 'connections', checks: ['N05', 'N09'].filter((id) => placed.length || id !== 'N09') });
        const way = waysOf(net);
        sized(net, runs, more.sizes || new Map(), more.fits || null, put, untried, nameOf);
        if (placed.length) falls(net, way, at, more.least || null, put, unread, untried, kindsOf);
        // Rings, by the ports alone: an element that realises a connection is no way round.
        const treed = Array.from(net.nodes.values()).filter((n) => { const k = kindsOf(n); return n.through && n.ports.length && (k.size ? Array.from(k).every((x) => TREE.has(x)) : /DUCT/i.test(n.typ)); }); const inTree = new Set(treed);
        untried('tree', 'N14', 0, treed.length);
        const edges = /** @type {Array<[any, any]>} */ ([]); for (const p of net.ports.values()) for (const o of new Set(p.to)) if (p.id < o.id && p.owner !== o.owner && inTree.has(p.owner) && inTree.has(o.owner)) edges.push([p.owner, o.owner]);
        for (const ring of ringsOf(treed, edges)) {
          const ids = ring.map((n) => n.id).sort((a, b) => a - b); const n = net.nodes.get(ids[0]);
          gather('N14', { ids, id: n.id, guid: n.guid, typ: n.typ, namn: n.namn, ring: ring.length });
        }
        fed(net, way, linked, find, gather, untried, nameOf);
      }
      if (net.nodes.size && !net.systems.size) unread.push({ why: 'systems', checks: ['N06', 'N07'] });
      for (const s of net.systems.values()) {
        const pieces = new Map();
        for (const n of s.members) { if (!n.ports.length && !linked.has(n)) continue; const r = find(n); const l = pieces.get(r); if (l) l.push(n); else pieces.set(r, [n]); }
        const sorted = Array.from(pieces.values()).sort((a, b) => b.length - a.length);
        if (sorted.length < 2) continue;
        const outside = sorted.slice(1).flat().map((n) => n.id);
        gather('N06', systemOf(s, outside, { pieces: sorted.length, outside: outside.length }));
      }
      // A model without a single system says nothing about which elements lack one.
      if (!net.systems.size) checks.N07 = { count: 0, examples: [], ids: [], found: [] };
      return { parts: net.nodes.size, checks, ports: net.ports.size, connections, openAtEnds, placed: placed.length, bodies, unread };
    }
    /** A finding about a system. @param {any} s @param {number[]} ids its elements found @param {any} more */
    const systemOf = (s, ids, more) => Object.assign({ ids, id: s.id, guid: s.guid, typ: s.typ === 'IFCSYSTEM' ? 'IfcSystem' : s.typ === 'IFCDISTRIBUTIONCIRCUIT' ? 'IfcDistributionCircuit' : s.typ === 'IFCELECTRICALCIRCUIT' ? 'IfcElectricalCircuit' : 'IfcDistributionSystem', namn: s.name }, more);

    /** N11 and N12: connected ports of the same size, and each port of its pipe's own. */
    function sized(net, runs, sizes, fits, put, untried, nameOf) {
      const fluid = (p) => (p.kind ? /^(PIPE|DUCT)$/.test(p.kind) : !!p.owner && !/CABLE|CONVEYOR|ELECTRIC|LIGHT|LAMP|OUTLET/i.test(p.owner.typ));
      const runOf = (p) => (p.owner && runs && runs.get(p.owner.id)) || null;
      // A fitting's body may be wider than its pipe (a socket), so another size of it says nothing; one section all the way and the pipe's own is the same size.
      const fitOf = (p) => { const x = p.owner && fits ? fits.get(p.owner.id) : null; return x && x.even ? x : null; };
      const fitted = (p, o) => { if (!fitOf(p) && !fitOf(o)) return null; const got = compared(measuresOf(sizes.get(p.id), runOf(p) || fitOf(p)), measuresOf(sizes.get(o.id), runOf(o) || fitOf(o))); return got && got.same ? got : null; };
      const n11 = { left: 0, tried: 0 }; const n12 = { left: 0, tried: 0 };
      for (const p of net.ports.values()) {
        if (!fluid(p)) continue;
        for (const o of new Set(p.to)) {
          // What realises the connection may itself be the transition between two sizes.
          if (p.id > o.id || !(p.owner || o.owner) || (p.over && p.over.has(o)) || (o.over && o.over.has(p))) continue;
          const got = compared(measuresOf(sizes.get(p.id), runOf(p)), measuresOf(sizes.get(o.id), runOf(o))) || fitted(p, o);
          if (!got) { n11.left++; continue; }
          n11.tried++;
          if (!got.same) { const [n, other, a, b] = p.owner ? [p.owner, o.owner, got.a, got.b] : [o.owner, null, got.b, got.a]; put('N11', n, { sizes: [a, b], to: other ? nameOf(other) : '' }); }
        }
        if (!p.owner || !RUN.test(p.owner.typ)) continue;
        const got = runOf(p) && sizes.get(p.id) ? compared(measuresOf(sizes.get(p.id), null), measuresOf(null, runOf(p))) : null;
        if (!got) { n12.left++; continue; }
        n12.tried++;
        if (!got.same) put('N12', p.owner, { sizes: [got.a, got.b], port: p.name });
      }
      untried('sizes', 'N11', n11.left, n11.tried); untried('portsize', 'N12', n12.left, n12.tried);
    }

    /** N13: a waste pipe falls the way the flow goes. */
    function falls(net, way, at, least, put, unread, untried, kindsOf) {
      let pipes = 0; let left = 0;
      for (const n of net.nodes.values()) {
        const kinds = Array.from(kindsOf(n));
        if (!/^IFC(PIPE|FLOW)SEGMENT$/i.test(n.typ) || !kinds.length || !kinds.every((k) => DOWN.has(k))) continue;
        pipes++;
        // Of a pipe with branches, the two ports farthest apart; the way of the flow when both say it.
        let ends = /** @type {any} */ (null); const list = n.ports.filter(at);
        for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) { const [a, b] = [at(list[i]), at(list[k])]; const far = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (!ends || far > ends.far) ends = { far, p: list[i], q: list[k] }; }
        if (!ends || !(ends.far > SAME)) { left++; continue; }
        const [f, g] = [way.get(ends.p), way.get(ends.q)]; const known = (f === 'SINK' && g === 'SOURCE') || (f === 'SOURCE' && g === 'SINK');
        const [a, b] = f === 'SOURCE' ? [at(ends.q), at(ends.p)] : [at(ends.p), at(ends.q)];
        const flat = Math.hypot(a[0] - b[0], a[1] - b[1]); const down = a[2] - b[2]; const lies = flat > SAME;
        if (lies && Math.abs(down) <= FLAT) put('N13', n, { fall: 0 });
        else if (known && down < 0) put('N13', n, lies ? { fall: down / flat } : { up: -down });
        else if (lies && least && Math.abs(down) / flat < least.fall - 1e-6) put('N13', n, { fall: Math.abs(down) / flat, least: least.fall, source: least.source });
        else if (!known) left++;
      }
      if (!pipes) unread.push({ why: 'waste', checks: ['N13'] }); else {
        untried('fall', 'N13', left, pipes - left);
        if (!least) unread.push({ why: 'least', checks: ['N13'], part: true });
      }
    }

    /** N15 and N16: each system has a source, and the flow leads between it and every part. */
    function fed(net, way, linked, find, gather, untried, nameOf) {
      const sources = new Map(); const beyond = new Set(); const beside = new Map();
      const into = (map, key, value) => { const l = map.get(key); if (l) l.push(value); else map.set(key, [value]); };
      for (const n of net.nodes.values()) if (SOURCES.has(n.typ.toUpperCase()) && linked.has(n)) into(sources, find(n), n);
      // A connection to what is no part of the installations here, and an open end with a flow, may lead to a source outside the file.
      for (const p of net.ports.values()) if (p.owner && (p.to.some((o) => !o.owner) || (p.owner.through && !p.to.length && way.has(p)))) beyond.add(find(p.owner));
      for (const [a, b] of net.joins) { into(beside, a, b); into(beside, b, a); }
      /** What the flow leads to from some parts, or with `up` what it comes from. */
      const led = (from, up) => {
        const [out, back] = up ? ['SINK', 'SOURCE'] : ['SOURCE', 'SINK']; const seen = new Set(from); const list = Array.from(from);
        const go = (n) => { if (n && !seen.has(n)) { seen.add(n); list.push(n); } };
        for (const n of list) {
          for (const p of n.ports) if (way.get(p) !== back) for (const o of p.to) if (way.get(o) !== out) go(o.owner);
          for (const o of beside.get(n) || []) go(o);
        }
        return seen;
      };
      const n15 = { left: 0, tried: 0 }; const n16 = { left: 0, tried: 0 };
      for (const s of net.systems.values()) {
        const kinds = s.kind ? [s.kind] : Array.from(new Set(Array.from(s.members).flatMap((n) => n.ports.map((p) => p.system)).filter(Boolean)));
        if (kinds.length && kinds.every((k) => NO_SOURCE.has(k))) continue;
        const parts = Array.from(s.members).filter((n) => n.ports.length || linked.has(n)); const roots = Array.from(new Set(parts.map(find)));
        if (!parts.some((n) => linked.has(n))) { n15.left++; n16.left++; continue; }
        const from = roots.flatMap((r) => sources.get(r) || []);
        if (!from.length) {
          n16.left++;
          // A system that does not say its kind may be one that has no source.
          if (!kinds.length || roots.some((r) => beyond.has(r))) n15.left++; else { n15.tried++; gather('N15', systemOf(s, parts.map((n) => n.id), { parts: parts.length })); }
          continue;
        }
        n15.tried++;
        const reached = new Set([...led(from, false), ...led(from, true)]); const lost = parts.filter((n) => !reached.has(n));
        // A piece by itself that leads out of the file may have its source there.
        const fair = lost.filter((n) => sources.has(find(n)) || !beyond.has(find(n)));
        if (fair.length < lost.length && !fair.length) n16.left++; else n16.tried++;
        if (fair.length) gather('N16', systemOf(s, fair.map((n) => n.id), { lost: fair.length, first: nameOf(fair[0]), from: nameOf(from[0]), against: fair.some((n) => sources.has(find(n))) }));
      }
      untried('source', 'N15', n15.left, n15.tried); untried('reach', 'N16', n16.left, n16.tried);
    }

    /**
     * A model dataset's installations and their network. @param {string} datasetId
     * @returns {Promise<{elements: any[], net: ReturnType<typeof networkOf>}>}
     */
    async function load(datasetId) {
      const { engine } = await datasets.ensureOpen(datasetId);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const words = (list) => list.map((x) => `'${x}'`).join(', ');
      const elements = (await all(`select id, guid, typ, namn from data where upper(typ) in (${words([...THROUGH, ...ENDS])}) order by id`)).map((r) => ({ id: Number(r[0]), guid: String(r[1] || ''), typ: String(r[2]), namn: String(r[3] || '') }));
      const rows = elements.length ? await all(`select id, upper(typ), attribut from _entities where upper(typ) in (${words(RELATIONS)}) order by id`) : [];
      const work = function* () { const entities = []; for (const r of rows) { entities.push({ id: Number(r[0]), typ: String(r[1]), args: schedule.argsOf(String(r[2] || '')) }); if (entities.length % EACH === 0) yield; } return yield* joinUp(elements, entities); };
      return { elements, net: await turns.through(work()) };
    }
    /** Whether a class is one of the installations' parts. @param {string} typ */
    const isPart = (typ) => { const x = String(typ).toUpperCase(); return THROUGH.has(x) || ENDS.has(x); };

    /**
     * The least fall the person has given for the model, kept with the latest answer. @param {string} datasetId
     * @returns {Promise<{fall: number, source: string}|null>}
     */
    async function leastOf(datasetId) {
      const r = validation.latestOf(await validation.results(datasetId), 'network'); const was = r && await validation.answerOf(datasetId, 'network', r.at);
      return (was && was.least) || null;
    }

    /**
     * The network with what the file says of its ports and bodies. @param {string} datasetId @param {boolean} bare the bodies of pipes, ducts and cables without ports too
     * @param {boolean} [mouths] where the parts without ports may meet others too (data/body-mouths), which takes seconds for a large model
     * @returns {Promise<{ds: any, net: ReturnType<typeof networkOf>, places: Record<string, number[]>|null, runs: Map<number, any>|null, sizes: Map<number, any>|null, fittings: (bare?: boolean) => Promise<Map<number, any>|null>, mouths: Map<number, any>|null}>}
     */
    async function read(datasetId, bare, mouths = false) {
      const ds = await datasets.get(datasetId); const { net } = await load(datasetId);
      // Without the file, or where it is not STEP, the ports have no places, and what needs them is unread.
      const file = net.ports.size || (bare && net.nodes.size) ? await model.original(datasetId).catch((err) => { D.log('network', err); return null; }) : null;
      const places = file ? await ifcStep.placements(file.bytes).catch((err) => { D.log('network', err); return null; }) : null;
      const ran = places ? Array.from(net.nodes.values()).filter((n) => RUN.test(n.typ) && (bare || n.ports.length)).map((n) => n.id) : [];
      const key = datasetId + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(datasetId); const bytes = async () => new Uint8Array(/** @type {any} */ (file).bytes);
      const mapped = (work) => work.then((x) => new Map(x)).catch((err) => { D.log('network', err); return null; });
      const runs = ran.length ? await mapped(ifcStep.runShapes(key, bytes, ran)) : null; const sizes = places && net.ports.size ? await mapped(ifcStep.portSizes(key, bytes, Array.from(net.ports.keys()))) : null;
      const lone = mouths && places ? Array.from(net.nodes.values()).filter((n) => !RUN.test(n.typ) && !n.ports.length).map((n) => n.id) : [];
      /** The bodies of bends and other fittings with ports, as runs has the segments': read only where asked for; `bare`: those without ports too. */
      const fittings = async (/** @type {boolean} */ bare = false) => { const ids = places ? Array.from(net.nodes.values()).filter((n) => /FITTING$/i.test(n.typ) && (bare || n.ports.length)).map((n) => n.id) : []; return ids.length ? mapped(ifcStep.runShapes(key, bytes, ids)) : null; };
      return { ds, net, places, runs, sizes, fittings, mouths: lone.length ? await mapped(ifcStep.mouths(key, bytes, lone)) : null };
    }

    /**
     * Try a model dataset's installations. @param {string} datasetId
     * @param {{least: {fall: number, source: string}|null}} [options] the least fall of a waste pipe, metre per metre, and where the
     *   person has it from; without options that of the latest answer
     * @returns {Promise<any>} as model health's `run`, with `ports`, `connections`, `openAtEnds`, `least` and `unread` (check's); without installations, or
     *   without a port to follow, the checks that need them are unread
     */
    async function run(datasetId, options) {
      const least = options ? options.least : await leastOf(datasetId).catch(() => null);
      const t0 = performance.now();
      const { ds, net, places, runs, sizes, fittings } = await read(datasetId, false);
      const raw = check(net, places, runs, { least, sizes, fits: await fittings() });
      const out = health.resultOf(raw, { datasetId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
      // A check that could only be tried in part has not passed (G493); the least fall is the person's own to add, and no part of the check without it.
      const skipped = new Set(raw.unread.flatMap((u) => (u.why === 'least' ? [] : u.checks)));
      for (const c of out.checks) if (c.status === 'pass' && (!raw.parts || (!raw.ports && c.id !== 'N01') || skipped.has(c.id))) c.status = 'unread';
      return Object.assign(out, { least, unread: raw.unread, ports: raw.ports, connections: raw.connections, openAtEnds: raw.openAtEnds });
    }

    /** What a check found, in words. @param {{id: string}} c @param {any} x @returns {string} */
    function detailOf(c, x) {
      const t = i18n.t;
      if (c.id === 'N02' && x.open) return t('netcheck.N02.found', { n: x.open, of: x.of });
      if (c.id === 'N04' && x.detail) return t('netcheck.N04.' + x.detail, { to: x.to || '?' });
      if (c.id === 'N05' && x.a) return t('netcheck.N05.found', { a: x.a, b: x.b, to: x.to || '?' });
      if (c.id === 'N08' && x.to) return t('netcheck.N08.found', { to: x.to });
      if (c.id === 'N09' && x.far) return t('netcheck.N09.found', { d: i18n.formatNumber(x.far, { maximumFractionDigits: 2 }), to: x.to || '?' });
      if (c.id === 'N10' && x.far) return t('netcheck.N10.found', { d: i18n.formatNumber(x.far, { maximumFractionDigits: 2 }) });
      const mm = (z) => [z.w, z.h].filter(Boolean).map((v) => i18n.formatNumber(v * 1000, { maximumFractionDigits: 1 })).join(' × ');
      const share = (v) => i18n.formatNumber(v * 1000, { maximumFractionDigits: 1 });
      if (c.id === 'N11' && x.sizes) return t('netcheck.N11.found', { a: mm(x.sizes[0]), b: mm(x.sizes[1]), to: x.to || '?' });
      if (c.id === 'N12' && x.sizes) return t('netcheck.N12.found', { a: mm(x.sizes[0]), b: mm(x.sizes[1]), port: x.port || '?' });
      if (c.id === 'N13' && x.up) return t('netcheck.N13.rise', { d: i18n.formatNumber(x.up, { maximumFractionDigits: 2 }) });
      if (c.id === 'N13' && x.fall === 0) return t('netcheck.N13.flat');
      if (c.id === 'N13' && x.fall < 0) return t('netcheck.N13.uphill', { d: share(-x.fall) });
      if (c.id === 'N13' && x.least) return t('netcheck.N13.little', { d: share(x.fall), least: share(x.least), source: x.source });
      if (c.id === 'N14' && x.ring) return t('netcheck.N14.found', { n: x.ring });
      if (c.id === 'N15' && x.parts) return t('netcheck.N15.found', { n: x.parts });
      if (c.id === 'N16' && x.lost) return t(x.against ? 'netcheck.N16.against' : 'netcheck.N16.apart', { n: x.lost, first: x.first, from: x.from });
      if (c.id === 'N06' && x.pieces) return t('netcheck.N06.found', { n: x.pieces, m: x.outside });
      return '';
    }
    return { CHECKS, NEAR, RUN, isPart, networkOf, waysOf, waysIn, measuresOf, compared, endsOf, strayOf, load, read, check, run, detailOf };
  });
})();
