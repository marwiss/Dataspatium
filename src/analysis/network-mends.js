// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How the network of a file from another program is mended (P-1608): out of analysis/network-checks' network, proposals with their
 * reasons that a person takes or leaves, written as steps of the model's change set, and what is not certain told with why instead of
 * proposed. Only IFC's own ports, connections and systems are written:
 * - a port (IfcDistributionPort) at the end of a pipe, a duct or a cable that has none there, and on a fitting, a valve, a terminal or a
 *   piece of equipment without ports where another part meets it (P-1756): where its body has a mouth against the other's end or mouth
 *   (data/body-mouths), or where a pipe ends inside it and inside no other;
 * - a connection (IfcRelConnectsPorts) between two open ports at the same place, when neither has another to choose and their kinds,
 *   systems, sizes and directions go together, from the port the flow leaves to the one it enters;
 * - the system of a part whose every neighbour is in one and the same, the kind of a system that its parts' ports agree on, and a new
 *   system for parts that hang together, are in none and whose ports say one kind.
 * The direction of a new port is what the network says of its place. That of a port in the file is told and not written: no operation
 * of the core changes a port that exists.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/network-mends', ['analysis/network-checks', 'ai/model-ops', 'ai/many-steps', 'ui/i18n', 'platform/turns'], (network, ops, many, i18n, turns) => {
    const { t } = i18n;
    /** The kinds of proposals, in the order their steps are made. */
    const KINDS = ['port', 'join', 'member', 'kind', 'system'];
    /** How far off (m) a second port must lie at the least for the nearest to be the one meant. */
    const CLEAR = 0.001;
    /** Why something is told and not proposed, in the order it is told. */
    const WHYS = ['noport', 'half', 'shape', 'moved', 'noplace', 'many', 'size', 'medium', 'against', 'systems', 'opposed', 'direction', 'later', 'between', 'strange', 'lone', 'untold', 'mixed', 'twice', 'classless'];
    /** How straight two mouths face each other: the cosine. */
    const FACING = 0.98;
    const MOST_IDS = 500; const MOST_STEPS = 200;
    const OPEN = ['SOURCE', 'SINK'];
    const nameOf = (n) => [n.typ, n.namn].filter(Boolean).join(' ') || '#' + n.id;
    /** Whether the flow can go from one port to the other: not out of both or into both, nor both ways into one way. */
    const fits = (a, b) => !a || !b || (a === b ? !OPEN.includes(a) : OPEN.includes(a) === OPEN.includes(b));
    const kindOf = (typ) => (/PIPE/i.test(typ) ? 'PIPE' : /DUCT/i.test(typ) ? 'DUCT' : /CABLECARRIER/i.test(typ) ? 'CABLECARRIER' : /CABLE/i.test(typ) ? 'CABLE' : '');

    /**
     * The ports that parts without any get where other parts meet them. @param {any[]} nodes those parts @param {Map<number, any>} bodies data/ifc-shape's mouths of each
     * @param {Array<{p: any, at: number[], way: number[]|null}>} ends the open ports, `way` out of the part where it is known
     * @param {(n: any, at: number[], more: any) => any} make a port @returns {Generator<void, {ports: any[], crowded: any[][]}, void>} `crowded`: parts that lay claim to the same end
     */
    function* metBy(nodes, bodies, ends, make) {
      const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); const against = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < -FACING;
      const CELL = 0.05; const cells = new Map(); const keyOf = (q) => q.join();
      const put = (x) => { const k = keyOf(x.at.map((v) => Math.floor(v / CELL))); if (cells.has(k)) cells.get(k).push(x); else cells.set(k, [x]); };
      const around = (at) => { const c = at.map((v) => Math.floor(v / CELL)); const out = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) out.push(...(cells.get(keyOf([c[0] + i, c[1] + j, c[2] + k])) || [])); return out; };
      for (const e of ends) put({ e, at: e.at }); const mouths = [];
      for (const n of nodes) { const b = bodies.get(n.id); if (b) for (const m of b.mouths) { const x = { m, n, at: m.at }; mouths.push(x); put(x); } yield; }
      const ports = []; const crowded = []; const taken = new Set();
      // A pipe's end at a mouth: the nearest, where no other part's is as near.
      for (const e of ends) {
        yield;
        const list = around(e.at).filter((x) => x.m && x.n !== e.p.owner && gap(x.at, e.at) <= network.NEAR && (!e.way || against(x.m.way, e.way))).sort((a, b) => gap(a.at, e.at) - gap(b.at, e.at)); if (!list.length) continue;
        const other = list.find((x) => x.n !== list[0].n); taken.add(e);
        if (other && gap(other.at, e.at) - gap(list[0].at, e.at) < 0.002) { crowded.push([e.p.owner, list[0].n, other.n]); continue; }
        ports.push(make(list[0].n, e.at, { via: 'mouth', by: e.p }));
      }
      // Two parts mouth against mouth, of about the same size, where no pipe ends.
      const pairs = new Map();
      for (const x of mouths) {
        yield; const list = around(x.at); if (list.some((y) => y.e && gap(y.at, x.at) <= network.NEAR)) continue;
        for (const y of list) {
          if (!y.m || y.n.id <= x.n.id || gap(x.at, y.at) > network.NEAR || !against(x.m.way, y.m.way) || x.m.round !== y.m.round || Math.max(x.m.w / y.m.w, y.m.w / x.m.w) > 2) continue;
          const key = x.n.id + '|' + y.n.id; const had = pairs.get(key) || []; const was = had.find((z) => gap(z.x.at, x.at) < Math.max(x.m.w, 4 * network.NEAR)); const far = gap(x.at, y.at);
          if (!was) had.push({ x, y, far }); else if (far < was.far) Object.assign(was, { x, y, far }); pairs.set(key, had);
        }
      }
      for (const list of pairs.values()) for (const { x, y } of list) { const a = make(x.n, x.at, { via: 'mouth' }); const b = make(y.n, y.at, { via: 'mouth' }); a.by = b; b.by = a; ports.push(a, b); }
      // A pipe that ends inside one part alone, and not at another pipe.
      const boxes = nodes.map((n) => ({ n, b: bodies.get(n.id) })).filter((x) => x.b).map(({ n, b }) => { const f = b.placement; const mid = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2); return { n, b, reach: Math.hypot(...mid.map((v, k) => b.max[k] - v)) + network.NEAR, mid: f.o.map((v, k) => v + f.x[k] * mid[0] + f.y[k] * mid[1] + f.z[k] * mid[2]) }; }).sort((a, b) => a.mid[0] - b.mid[0]);
      const wide = Math.max(0, ...boxes.map((x) => x.reach));
      for (const e of ends) {
        yield;
        if (taken.has(e) || !e.way || around(e.at).some((x) => x.e && x.e !== e && x.e.p.owner !== e.p.owner && gap(x.at, e.at) <= network.NEAR)) continue;
        let i = 0; for (let hi = boxes.length; i < hi;) { const k = (i + hi) >> 1; if (boxes[k].mid[0] < e.at[0] - wide) i = k + 1; else hi = k; }
        const inside = []; for (; i < boxes.length && boxes[i].mid[0] <= e.at[0] + wide; i++) { const { n, b, reach, mid } = boxes[i]; if (n === e.p.owner || gap(mid, e.at) > reach) continue; const f = b.placement; const d = e.at.map((v, k) => v - f.o[k]); if ([f.x, f.y, f.z].every((axis, k) => { const v = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]; return v >= b.min[k] - network.NEAR && v <= b.max[k] + network.NEAR; })) inside.push(n); }
        if (inside.length > 1) crowded.push([e.p.owner, ...inside]); else if (inside.length) ports.push(make(inside[0], e.at, { via: 'inside', by: e.p }));
      }
      return { ports, crowded };
    }

    /** The network's ways with the ports and the connections proposed in it, as if they were made. */
    function waysWith(net, ports, joins) {
      for (const p of ports) { net.ports.set(p, p); p.owner.ports.push(p); }
      for (const j of joins) { j.a.to.push(j.b); j.b.to.push(j.a); }
      const way = network.waysOf(net);
      for (const j of joins) { j.a.to.pop(); j.b.to.pop(); }
      for (const p of ports) { net.ports.delete(p); p.owner.ports.splice(p.owner.ports.indexOf(p), 1); }
      return way;
    }

    /**
     * What can be mended in a network. @param {any} net network-checks' networkOf @param {{places?: Record<string, number[]>|null, runs?: Map<number, any>|null, sizes?: Map<number, any>|null, mouths?: Map<number, any>|null, schema?: string}} [read]
     * @returns {{proposals: any[], unsure: Array<{why: string, n: number, ids: number[], names: string[]}>, net: any, schema: string}} each proposal {kind, …} with
     *   the ports as `networkOf` has them, those to be made `made`; `unsure` in WHYS's order
     */
    const propose = (net, read) => turns.whole(workOf(net, read));
    /**
     * The same with the page let in between its parts, so that no part of the work holds it (P-1756). @param {any} net @param {any} [read] @returns {Promise<ReturnType<typeof propose>>}
     */
    const proposed = (net, read) => turns.through(workOf(net, read));
    /** @param {any} net @param {any} [read] @returns {Generator<void, any, void>} */
    function* workOf(net, read = {}) {
      const places = read.places || {}; const runs = read.runs || new Map(); const sizes = read.sizes || new Map(); const old = /^IFC2X/i.test(read.schema || '');
      const found = /** @type {any[]} */ ([]); const unsure = new Map();
      const doubt = (why, ...nodes) => { const x = unsure.get(why) || { n: 0, ids: new Set(), names: [] }; x.n++; for (const n of nodes) x.ids.add(n.id); if (x.names.length < 3) x.names.push(nodes.map(nameOf).join(' – ')); unsure.set(why, x); };
      const at = (p) => (p.at ? p.at : p.owner && places[p.guid] ? places[p.guid].slice(0, 3) : null);
      const linked = new Set(net.links.flat()); const nodes = Array.from(net.nodes.values());
      const systemsOf = new Map(nodes.map((n) => [n, /** @type {any[]} */ ([])])); for (const s of net.systems.values()) for (const n of s.members) systemsOf.get(n).push(s);
      const toldBy = (list) => Array.from(new Set(list.flatMap((n) => n.ports.map((p) => p.system)).filter(Boolean)));

      // Ports: at the ends of what has a line, where no port is.
      const made = []; const portless = []; const ways = new Map();
      /** A place in an element's own frame. */
      const insideOf = (f, at) => { const d = at.map((v, k) => v - f.o[k]); return ['x', 'y', 'z'].map((axis) => Math.round(d.reduce((s, v, k) => s + v * f[axis][k], 0) * 1e6) / 1e6 + 0); };
      const reachable = (p) => !p.inside.some((v) => Math.abs(v) > ops.LIMITS.max_depth);
      for (const n of nodes) {
        yield;
        // What realises a connection between two others needs no ports of its own.
        if (!n.ports.length && linked.has(n)) continue;
        if (!network.RUN.test(n.typ)) { if (!n.ports.length) portless.push(n); continue; }
        if (!n.ports.every(at)) { doubt('noplace', n); continue; }
        const run = runs.get(n.id); const own = n.ports.map(at); const met = network.endsOf(run, own);
        if (!met || !run.placement) { if (!n.ports.length) doubt('shape', n); continue; }
        if (!met.bare.length) continue;
        if (network.strayOf(run, own)) { doubt('moved', n); continue; }
        // A line whose ends meet is a ring, with no end to tell from the other.
        if (Math.hypot(...met.ends[0].at.map((v, k) => v - met.ends[1].at[k])) <= network.NEAR) { doubt('shape', n); continue; }
        const f = run.placement; const told = toldBy([n]); const kinds = told.length ? told : Array.from(n.kinds);
        const list = met.bare.map((e) => {
          const inside = insideOf(f, e.at);
          const first = e === met.ends[0]; const name = first ? 'Start' : 'End';
          const p = { made: true, owner: n, name: n.ports.some((x) => x.name === name) ? (first ? 'In' : 'Out') : name, flow: '', kind: kindOf(n.typ), system: !old && kinds.length === 1 ? kinds[0] : '', to: [], at: e.at, inside };
          ways.set(p, e.way ? e.way.map((v) => (first ? -v : v)) : null); return p;
        });
        if (!list.every(reachable)) { doubt('shape', n); continue; }
        made.push(...list);
      }
      // What has no line gets its ports where another part meets it.
      const met = yield* metBy(portless, read.mouths || new Map(), [...net.ports.values(), ...made].filter((p) => !p.to.length && at(p)).map((p) => ({ p, at: at(p), way: ways.get(p) || null })),
        (n, where, more) => ({ made: true, owner: n, name: '', flow: '', kind: kindOf(n.typ) || (more.by ? more.by.kind : ''), system: !old && n.kinds.size === 1 ? Array.from(n.kinds)[0] : '', to: [], at: where, inside: insideOf((read.mouths || new Map()).get(n.id).placement, where), ...more }));
      for (const list of met.crowded) doubt('many', ...new Set(list));
      const got = new Map(); for (const p of met.ports) if (reachable(p)) { const l = got.get(p.owner) || []; l.push(p); got.set(p.owner, l); p.name = 'Port ' + l.length; made.push(p); }
      for (const n of portless) { const l = got.get(n); if (!l) doubt('noport', n); else if (n.through && l.length < 2) doubt('half', n); }

      // Connections: open ports that meet, each with the one that is nearest.
      const loose = [...net.ports.values(), ...made].filter((p) => !p.to.length && at(p)).map((p) => ({ p, at: at(p) })).sort((x, y) => x.at[0] - y.at[0]);
      const near = new Map(loose.map((x) => [x.p, /** @type {any[]} */ ([])]));
      const gap = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
      yield;
      for (const [i, x] of loose.entries()) { yield; for (let k = i + 1; k < loose.length && loose[k].at[0] - x.at[0] <= network.NEAR; k++) { const y = loose[k]; if (y.p.owner !== x.p.owner && gap(x.at, y.at) <= network.NEAR) { near.get(x.p).push(y.p); near.get(y.p).push(x.p); } } }
      let joins = []; yield; const bare = waysWith(net, made, []);
      // The two that are each other's nearest belong together also where more are within reach, as the four ends at a coupling 10 mm long; the
      // others must lie clearly farther off. Those that found each other leave the rest to be looked at once more.
      const far = (x, y) => gap(at(x), at(y)); const pairs = /** @type {any[][]} */ ([]); const joined = new Set();
      const nearest = (p) => { let o = null; let d = Infinity; let next = Infinity; for (const q of near.get(p)) if (!joined.has(q)) { const v = far(p, q); if (v < d) { next = d; d = v; o = q; } else if (v < next) next = v; } return next < Math.max(CLEAR, 5 * d) ? null : o; };
      for (let left = loose.map((x) => x.p).filter((p) => near.get(p).length); left.length;) {
        const was = joined.size; for (const p of left) { yield; if (joined.has(p)) continue; const o = nearest(p); if (o && nearest(o) === p) { joined.add(p); joined.add(o); pairs.push([p, o]); } }
        if (joined.size === was) break; left = left.filter((p) => !joined.has(p));
      }
      const told = new Set();
      for (const { p } of loose) {
        yield; if (joined.has(p) || told.has(p) || !near.get(p).length) continue;
        const all = [p]; for (const q of all) { told.add(q); for (const r of near.get(q)) if (!all.includes(r)) all.push(r); }
        doubt('many', ...new Set(all.map((q) => q.owner)));
      }
      for (const [p, o] of pairs) {
        yield;
        const [a, b] = bare.get(p) === 'SINK' || bare.get(o) === 'SOURCE' ? [o, p] : [p, o]; const pair = [a.owner, b.owner];
        const size = network.compared(network.measuresOf(sizes.get(a.id), runs.get(a.owner.id)), network.measuresOf(sizes.get(b.id), runs.get(b.owner.id)));
        const [sa, sb] = pair.map((n) => systemsOf.get(n)); const [ka, kb] = [a, b].map((x) => (x.system ? [x.system] : Array.from(x.owner.kinds)));
        if (a.kind && b.kind && a.kind !== b.kind) doubt('medium', ...pair);
        else if ((ka.length && kb.length && !ka.some((k) => kb.includes(k))) || (sa.length && sb.length && !sa.some((s) => sb.includes(s)))) doubt('systems', ...pair);
        else if (size && !size.same) doubt('size', ...pair);
        else if (!fits(bare.get(a), bare.get(b))) doubt('against', ...pair);
        else joins.push({ kind: 'join', a, b, far: gap(at(a), at(b)), same: { size: !!size, medium: !!(a.kind && b.kind), system: sa.some((s) => sb.includes(s)) || ka.some((k) => kb.includes(k)) } });
      }
      // Several connections in a row may bring two directions together that each of them alone does not.
      yield; let way = waysWith(net, made, joins);
      for (let bad = joins.filter((j) => !fits(way.get(j.a), way.get(j.b))); bad.length; bad = joins.filter((j) => !fits(way.get(j.a), way.get(j.b)))) {
        for (const j of bad) doubt('against', j.a.owner, j.b.owner);
        const out = new Set(bad); joins = joins.filter((j) => !out.has(j)); yield; way = waysWith(net, made, joins);
      }
      for (const j of joins) if (way.get(j.a) === 'SINK' || way.get(j.b) === 'SOURCE') [j.a, j.b] = [j.b, j.a];
      found.push(...made.map((p) => ({ kind: 'port', port: p, flow: way.get(p) || '' })), ...joins);

      // The direction of the ports in the file.
      yield; const says = network.waysOf(net);
      for (const n of nodes) {
        yield;
        if (n.ports.some((p) => !p.flow && says.has(p))) doubt('direction', n);
        const ways = new Set(n.ports.map((p) => p.flow));
        if (n.ports.some((p) => p.to.some((o) => o.owner && !fits(p.flow, o.flow))) || (n.through && n.ports.length > 1 && ways.size === 1 && OPEN.some((x) => ways.has(x)))) doubt('opposed', n);
      }

      // Systems: the parts in none, those together that hang together.
      const next = new Map(nodes.map((n) => [n, new Set()])); for (const [a, b] of net.links) { next.get(a).add(b); next.get(b).add(a); }
      const waiting = new Set(joins.flatMap((j) => [j.a.owner, j.b.owner])); const seen = new Set(); const taken = new Set(Array.from(net.systems.values(), (s) => s.name));
      for (const start of nodes) {
        yield;
        if (start.systems || seen.has(start)) continue;
        const parts = [start]; seen.add(start); const around = new Set();
        for (const n of parts) for (const o of next.get(n)) { if (o.systems) for (const s of systemsOf.get(o)) around.add(s); else if (!seen.has(o)) { seen.add(o); parts.push(o); } }
        const told = toldBy(parts); const s = around.values().next().value;
        const all = (why) => { for (const n of parts) doubt(why, n); };
        if (parts.some((n) => waiting.has(n))) all('later');
        else if (around.size > 1) all('between');
        else if (s) { if (told.length > 1 || (told.length && s.kind && told[0] !== s.kind)) all('strange'); else found.push(...parts.map((n) => ({ kind: 'member', node: n, system: s }))); }
        else if (parts.length < 2 || !told.length) all('lone');
        else if (told.length > 1) all('strange');
        else {
          // A name in the person's language, which the row lets the person change (G498).
          const first = systemNameOf(told[0]); let name = first; for (let i = 2; taken.has(name); i++) name = `${first} ${i}`;
          taken.add(name); found.push({ kind: 'system', name, type: told[0], parts });
        }
      }
      // Systems without a kind; IFC2X3 has none to give, and what a person has named is a kind.
      for (const s of old ? [] : net.systems.values()) {
        if (s.kind || s.own || !s.members.size) continue;
        const parts = Array.from(s.members); const told = toldBy(parts); const one = { id: s.id, typ: s.typ === 'IFCSYSTEM' ? 'IfcSystem' : s.typ === 'IFCDISTRIBUTIONCIRCUIT' ? 'IfcDistributionCircuit' : 'IfcDistributionSystem', namn: s.name };
        const why = !told.length ? 'untold' : told.length > 1 ? 'mixed' : s.typ === 'IFCSYSTEM' ? 'classless' : parts.some((n) => systemsOf.get(n).some((o) => o !== s && o.kind === told[0])) ? 'twice' : '';
        if (why) doubt(why, one); else found.push({ kind: 'kind', system: s, type: told[0], told: parts.reduce((n, x) => n + x.ports.filter((p) => p.system).length, 0) });
      }
      const order = (x) => KINDS.indexOf(x.kind);
      return { proposals: found.sort((x, y) => order(x) - order(y)), unsure: WHYS.filter((why) => unsure.has(why)).map((why) => { const x = unsure.get(why); return { why, n: x.n, ids: Array.from(x.ids), names: x.names }; }), net, schema: read.schema || '' };
    }

    /** What a system of a kind is called when nobody has named it: the kind in words, else IFC's own. @param {string} type */
    const systemNameOf = (type) => (i18n.has('model.edit.pipe.system.' + type) ? t('model.edit.pipe.system.' + type) : type);
    /** Whether another system has a name already, in the model or among the proposals: two of one name would become one. @param {any} found @param {any} p @param {string} name */
    const isTaken = (found, p, name) => Array.from(found.net.systems.values()).some((s) => /** @type {any} */ (s).name === name) || found.proposals.some((x) => x !== p && x.kind === 'system' && x.name === name);
    /** The new ports among the proposals taken. @param {Set<any>} chosen */
    const portsOf = (chosen) => new Set(Array.from(chosen).filter((x) => x.kind === 'port').map((x) => x.port));
    /** Whether a proposal can be made: a connection needs the ports it joins. @param {any} p @param {Set<any>} chosen the proposals taken @param {Set<any>} [ports] portsOf's, for whoever asks of many */
    function possible(p, chosen, ports = p.kind === 'join' ? portsOf(chosen) : undefined) {
      if (p.kind !== 'join' || !ports) return true;
      return [p.a, p.b].every((x) => !x.made || ports.has(x));
    }

    /**
     * The proposals taken as steps of a change set, the new ports named by the refs they get in it.
     * @param {ReturnType<typeof propose>} found @param {Set<any>} chosen @returns {{steps: Array<{tool: string, args: any}>, left: number}} `left`: steps for another round
     */
    function stepsOf(found, chosen) {
      const all = portsOf(chosen); const taken = found.proposals.filter((p) => chosen.has(p) && possible(p, chosen, all)); const of = (kind) => taken.filter((p) => p.kind === kind); const steps = /** @type {any[]} */ ([]);
      const every = of('port').map((x) => x.port); const linking = of('join'); const way = waysWith(found.net, every, linking); const { ports, joins } = together(every, linking); const old = /^IFC2X/i.test(found.schema);
      const refs = new Map(ports.map((p, i) => [p, 'new-' + (i + 1)])); const said = (v) => (old || !v ? null : v);
      for (const p of ports) steps.push({ tool: 'create_port', args: { element: p.owner.id, name: p.name, flow_direction: way.get(p) || null, predefined_type: said(p.kind), system_type: said(p.system), object_type: null, at: p.inside } });
      const id = (p) => refs.get(p) || p.id;
      for (const j of joins) { const [a, b] = way.get(j.a) === 'SINK' || way.get(j.b) === 'SOURCE' ? [j.b, j.a] : [j.a, j.b]; steps.push({ tool: 'connect_ports', args: { port: id(a), other: id(b), realizing_element: null, remove: null } }); }
      const group = (args, list) => { for (let i = 0; i < list.length; i += MOST_IDS) steps.push({ tool: 'set_group', args: Object.assign({ ids: list.slice(i, i + MOST_IDS) }, args) }); };
      const into = new Map(); for (const m of of('member')) into.set(m.system, (into.get(m.system) || []).concat(m.node.id));
      for (const [s, ids] of into) group({ id: s.id }, ids);
      // A system is named by a member it has: set_group takes no empty list.
      for (const k of of('kind')) group({ id: k.system.id, predefined_type: k.type }, [k.system.members.values().next().value.id]);
      for (const s of of('system')) group({ kind: 'system', name: s.name, predefined_type: s.type }, s.parts.map((n) => n.id));
      const rest = every.length - ports.length + linking.length - joins.length; const laid = many.gather(steps);
      return { steps: laid.slice(0, MOST_STEPS), left: rest + Math.max(0, laid.length - MOST_STEPS) };
    }
    /**
     * The ports and connections of a round: all of them when they fit in a change set, else those of parts that hang together, one part after
     * the next, so that what is made is whole and the rest is found again. @param {any[]} ports @param {any[]} joins
     */
    function together(ports, joins) {
      const room = (p, j) => many.cost('create_port', p) + many.cost('connect_ports', j) <= MOST_STEPS; if (room(ports.length, joins.length)) return { ports, joins };
      const by = new Map(); for (const j of joins) for (const p of [j.a, j.b]) { const l = by.get(p.owner); if (l) l.push(j); else by.set(p.owner, [j]); }
      const mine = new Set(ports); const P = new Set(); const J = new Set(); const seen = new Set(); let full = false;
      for (const start of by.keys()) {
        if (seen.has(start)) continue; const line = [start]; seen.add(start);
        for (const n of line) for (const j of by.get(n)) {
          if (J.has(j)) continue; const more = [j.a, j.b].filter((p) => mine.has(p) && !P.has(p)); if (!room(P.size + more.length, J.size + 1)) { full = true; break; }
          J.add(j); for (const p of more) P.add(p); for (const p of [j.a, j.b]) if (!seen.has(p.owner)) { seen.add(p.owner); line.push(p.owner); }
        }
        if (full) break;
      }
      for (const p of ports) if (!full && !P.has(p) && room(P.size + 1, J.size)) P.add(p);
      return { ports: ports.filter((p) => P.has(p)), joins: joins.filter((j) => J.has(j)) };
    }

    /** A part by its name alone, and the classes of the parts said once each: a narrow row reads the names first. */
    const partOf = (n) => n.namn || `${n.typ} #${n.id}`;
    const typesOf = (...nodes) => Array.from(new Set(nodes.filter((n) => n.namn).map((n) => n.typ)));
    /** A proposal in words: what is done, and why, the reason led by the parts' classes. @param {any} p @returns {{text: string, why: string}} */
    function wordsOf(p) {
      if (p.kind === 'port') return { text: t('netmend.port', { name: partOf(p.port.owner), port: p.port.name }), why: [...typesOf(p.port.owner), p.port.via ? [t('netmend.port.at.' + p.port.via, { name: partOf(p.port.by.owner) }), p.flow ? t('netmend.port.flow.' + p.flow) : ''].filter(Boolean).join('; ') : t('netmend.port.why' + (p.flow ? '.' + p.flow : ''))].join(': ') };
      if (p.kind === 'join') {
        const same = ['size', 'medium', 'system'].filter((k) => p.same[k]).map((k) => t('netmend.join.' + k));
        return { text: t('netmend.join', { a: partOf(p.a.owner), b: partOf(p.b.owner) }), why: [[typesOf(p.a.owner, p.b.owner).join(' – '), t('netmend.join.why', { d: i18n.formatNumber(p.far * 1000, { maximumFractionDigits: 1 }) })].filter(Boolean).join(': '), ...same].join(', ') };
      }
      if (p.kind === 'member') return { text: t('netmend.member', { name: partOf(p.node), system: p.system.name || '#' + p.system.id }), why: [...typesOf(p.node), t('netmend.member.why')].join(': ') };
      if (p.kind === 'kind') return { text: t('netmend.kind', { name: p.system.name || '#' + p.system.id, type: p.type }), why: t('netmend.kind.why', { n: p.told }) };
      return { text: t('netmend.system', { name: p.name, n: p.parts.length }), why: t('netmend.system.why', { type: p.type }) };
    }

    /**
     * What can be mended in a model dataset's network. @param {string} datasetId
     * @returns {Promise<ReturnType<typeof propose> & {other: boolean}>} `other`: someone else answers for the model, so nothing is proposed
     */
    async function run(datasetId) {
      const { ds, net, places, runs, sizes, mouths } = await network.read(datasetId, true, true);
      if (ds && ds.source && ds.source.owner === 'other') return { proposals: [], unsure: [], net, schema: '', other: true };
      return Object.assign(await proposed(net, { places, runs, sizes, mouths, schema: String((ds && ds.model && ds.model.schema) || '') }), { other: false });
    }
    return { KINDS, WHYS, MOST_STEPS, propose, proposed, portsOf, possible, stepsOf, isTaken, wordsOf, run };
  });
})();
