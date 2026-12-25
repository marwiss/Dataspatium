// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two graphs a model's file does not have but gives (P-234), for Graf in the model view (ui/bearbeta/model-graph):
 *
 * - Rum: the rooms (IfcSpace) with an edge per door, opening or open boundary between two of them, and the outside as a node of its
 *   own. The ways come from the space boundaries (IfcRelSpaceBoundary to a door, to the opening it fills, or to the same
 *   IfcVirtualElement); for the doors these say too little of, from the geometry (analysis/design-checks `ways`: the rooms on a
 *   door's two sides, rooms that meet without a wall, stairs and lifts). Each room is told how many doors lie between it and the
 *   outside on the way with the fewest, and a room without a way out is marked.
 * - Flöde: the installations' elements with an edge per pair of connected ports, along the flow: out of a SOURCE port into a SINK
 *   port, and without an arrow where the ports do not say. In a large network the runs of pipes, ducts, cables, bends and valves with
 *   just two connections are drawn as one edge with their number.
 *
 * The reading happens in data/ifc-step's worker beside its other graph questions; what the rooms become is a pure function here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The worker's part. Standalone: it runs after data/ifc-step's worker and uses its reading of the file (self.IfcStepGraph). */
  function dataspatiumDerivedGraphWorker() {
    var G = null; var FOLD_FROM = 300;
    var enumOf = function (v) { return v && v.e !== undefined ? String(v.e).toUpperCase() : ''; };
    var refOf = function (v) { return v && v.r !== undefined ? v.r : null; };
    var textOf = function (v) { return typeof v === 'string' ? v : ''; };
    /** The records of the classes that match, as [index, class, arguments]. */
    function each(f, re, fn) {
      var want = f.typeNames.map(function (n) { return re.test(n); });
      for (var k = 0; k < f.count; k++) if (want[f.types[k]]) fn(k, f.typeNames[f.types[k]], G.argsOf(f, k));
    }
    var refsOf = function (v) { return (Array.isArray(v) ? v : []).map(refOf).filter(function (r) { return r !== null; }); };

    /** The rooms, the doors with the rooms their space boundaries give, and the rooms that are open to each other. */
    function rooms(f) {
      var out = { rooms: [], doors: [], open: [], boundaries: 0 }; var isRoom = {}; var doors = {}; var filled = {}; var holes = {}; var unit = G.projectUnits(f, G.rootedIndex(f).of).factors.LENGTHUNIT;
      each(f, /^IFCSPACE$/, function (k, _n, a) {
        var kind = enumOf(a[9]);
        if (kind === 'GFA') return;
        var node = G.node(f, k);
        node.n = [textOf(a[2]), textOf(a[7])].filter(function (x, i, l) { return x && l.indexOf(x) === i; }).join(' ').slice(0, 80);
        node.outside = kind === 'EXTERNAL' ? 1 : 0;
        isRoom[f.ids[k]] = 1; out.rooms.push(node);
      });
      each(f, /^IFCDOOR(STANDARDCASE)?$/, function (k, n, a) {
        var w = Number(a[9]);
        doors[f.ids[k]] = { id: f.ids[k], g: textOf(a[0]), n: textOf(a[2]).slice(0, 80), c: n === 'IFCDOOR' ? 'IfcDoor' : 'IfcDoorStandardCase', w: unit && w > 0 ? Math.round(w * unit * 1000) / 1000 : null, rooms: [], ext: null };
        out.doors.push(doors[f.ids[k]]);
      });
      each(f, /^IFCRELFILLSELEMENT$/, function (_k, _n, a) { var o = refOf(a[4]); var e = refOf(a[5]); if (filled[o] === undefined || doors[e]) filled[o] = e; });
      each(f, /^IFCRELVOIDSELEMENT$/, function (_k, _n, a) { holes[refOf(a[5])] = 1; });
      var shared = {};
      each(f, /^IFCRELSPACEBOUNDARY/, function (_k, _n, a) {
        var room = refOf(a[4]); var thing = refOf(a[5]); var side = enumOf(a[8]);
        out.boundaries++;
        if (thing === null) return;
        if (filled[thing] !== undefined) thing = filled[thing];
        var d = doors[thing];
        if (d) { if (isRoom[room] && d.rooms.indexOf(room) < 0) d.rooms.push(room); if (/^EXTERNAL/.test(side) || !isRoom[room]) d.ext = true; else if (side === 'INTERNAL' && d.ext === null) d.ext = false; return; }
        if (!isRoom[room]) return;
        var at = G.indexOfId(f, thing); if (at < 0) return;
        var name = f.typeNames[f.types[at]];
        // An opening nothing fills, or a boundary that is only thought.
        if (name === 'IFCVIRTUALELEMENT' || (holes[thing] && /^IFCOPENING/.test(name))) { var l = shared[thing] || (shared[thing] = { type: name === 'IFCVIRTUALELEMENT' ? 'open' : 'opening', rooms: [] }); if (l.rooms.indexOf(room) < 0) l.rooms.push(room); }
      });
      for (var id in shared) if (shared[id].rooms.length > 1) out.open.push({ id: Number(id), type: shared[id].type, rooms: shared[id].rooms });
      return out;
    }

    var RUN = /^IFC(FLOWSEGMENT|FLOWFITTING|FLOWCONTROLLER|(CABLECARRIER|CABLE|DUCT|PIPE|CONVEYOR)(SEGMENT|FITTING)|JUNCTIONBOX|VALVE|DAMPER|FLOWMETER)$/;
    /** The network: what hangs together through ports, the parts the chosen elements are in, or all of them, the largest first. */
    function flow(f, msg) {
      var owner = {}; var way = {}; var links = []; var degree = {}; var isPort = {};
      each(f, /^IFCDISTRIBUTIONPORT$/, function (k, _n, a) { isPort[f.ids[k]] = 1; way[f.ids[k]] = enumOf(a[7]); });
      each(f, /^IFCRELNESTS$/, function (_k, _n, a) { var up = refOf(a[4]); refsOf(a[5]).forEach(function (r) { if (isPort[r] && up !== null) owner[r] = up; }); });
      each(f, /^IFCRELCONNECTSPORTTOELEMENT$/, function (_k, _n, a) { var p = refOf(a[4]); var up = refOf(a[5]); if (p !== null && up !== null && owner[p] === undefined) owner[p] = up; });
      var seen = {}; var loose = 0;
      each(f, /^IFCRELCONNECTSPORTS$/, function (k, _n, a) {
        var p = refOf(a[4]); var q = refOf(a[5]); var s = owner[p]; var t = owner[q];
        if (s === undefined || t === undefined || s === t) { loose++; return; }
        // The first port's word, else the second's turned round; two that say the same say nothing.
        var one = way[p]; var two = way[q]; var dir = one === 'SOURCE' && two !== 'SOURCE' ? 1 : one === 'SINK' && two !== 'SINK' ? -1 : two === 'SINK' && one !== 'SINK' ? 1 : two === 'SOURCE' && one !== 'SOURCE' ? -1 : 0;
        if (dir < 0) { var x = s; s = t; t = x; }
        var key = Math.min(s, t) + ' ' + Math.max(s, t); if (seen[key]) return; seen[key] = 1;
        links.push({ s: s, t: t, u: dir ? 0 : 1, n: 0, by: f.ids[k] }); degree[s] = (degree[s] || 0) + 1; degree[t] = (degree[t] || 0) + 1;
      });
      var at = {}; var put = function (id, l) { (at[id] || (at[id] = [])).push(l); };
      links.forEach(function (l) { put(l.s, l); put(l.t, l); });
      // The parts that hang together.
      var part = {}; var parts = [];
      Object.keys(at).forEach(function (id) {
        if (part[id] !== undefined) return;
        var list = []; var queue = [Number(id)]; part[id] = parts.length;
        while (queue.length) { var me = queue.pop(); list.push(me); at[me].forEach(function (l) { var to = l.s === me ? l.t : l.s; if (part[to] === undefined) { part[to] = parts.length; queue.push(to); } }); }
        parts.push(list);
      });
      var chosen = {}; (msg.ids || []).forEach(function (id) { if (part[id] !== undefined) chosen[part[id]] = 1; });
      var some = Object.keys(chosen).length > 0; var keep = {}; (msg.ids || []).forEach(function (id) { keep[id] = 1; });
      var shown = parts.map(function (l, i) { return { i: i, l: l }; }).filter(function (p) { return !some || chosen[p.i]; }).sort(function (a, b) { return b.l.length - a.l.length; });
      var count = shown.reduce(function (n, p) { return n + p.l.length; }, 0);
      var folded = 0;
      if (count > FOLD_FROM) shown.forEach(function (p) {
        p.l = p.l.filter(function (id) {
          var l = at[id]; var k = G.indexOfId(f, id);
          if (l.length !== 2 || keep[id] || k < 0 || !RUN.test(f.typeNames[f.types[k]])) return true;
          var a = l[0].s === id ? l[0].t : l[0].s; var b = l[1].s === id ? l[1].t : l[1].s;
          if (a === b) return true;
          // Along the run the flow goes in at one end and out at the other; anything else has no direction.
          var into = l[0].t === id; var out = l[1].s === id; var u = l[0].u || l[1].u || into !== out ? 1 : 0;
          var one = { s: into ? a : b, t: into ? b : a, u: u, n: l[0].n + l[1].n + 1, by: l[0].by };
          at[a] = at[a].map(function (x) { return x === l[0] ? one : x; }); at[b] = at[b].map(function (x) { return x === l[1] ? one : x; });
          delete at[id]; folded++;
          return false;
        });
      });
      var g = G.builder(msg.limit);
      shown.forEach(function (p) { p.l.forEach(function (id) { var k = G.indexOfId(f, id); if (k >= 0) g.put(G.node(f, k)); }); });
      var drawn = {};
      shown.forEach(function (p) { p.l.forEach(function (id) { (at[id] || []).forEach(function (l) {
        var key = l.s + '>' + l.t + '>' + l.by; if (drawn[key]) return; drawn[key] = 1;
        if (g.nodes[l.s] && g.nodes[l.t]) g.link(String(l.s), String(l.t), String(l.by), { u: l.u, n: l.n });
      }); }); });
      return g.result({ ports: Object.keys(isPort).length, parts: parts.length, elements: count, folded: folded, chosen: some ? 1 : 0, undirected: g.edges.filter(function (e) { return e.u; }).length });
    }
    self.IfcDerivedGraph = { answer: function (f, msg) { G = self.IfcStepGraph; return msg.type === 'grooms' ? rooms(f) : flow(f, msg); } };
  }

  D.define('data/derived-graph', [], () => {
    /** The outside as a node. */
    const OUT = 'out';
    /** The doors whose space boundaries do not give both sides: what the geometry is asked about. @param {any} facts */
    const unclear = (facts) => facts.doors.filter((d) => d.rooms.length < 2 && !(d.rooms.length === 1 && d.ext === true));
    /**
     * The rooms' graph.
     * @param {{rooms: any[], doors: any[], open: any[]}} facts the worker's answer to `rooms`
     * @param {Array<{type: 'door'|'opening'|'open'|'stair'|'lift', id: number|null, rooms: number[], ext?: boolean|null}>|null} [ways] what the
     *   geometry says (analysis/design-checks)
     * @param {number} [limit] the most nodes
     * @returns {{nodes: any[], edges: any[], capped: boolean, doors: number, loose: number, stuck: number, outside: boolean}} each room with
     *   `doors`, the least number of doors to the outside (null without a way); an edge with its `door` {id, n, g, c, w}
     */
    function roomGraph(facts, ways = null, limit = 2000) {
      const rooms = facts.rooms.slice(0, limit); const known = new Set(rooms.map((r) => String(r.id)));
      const edges = []; const at = new Map(); let loose = 0; let outside = false;
      const link = (a, b, type, cost, door) => {
        const s = String(a); const e = String(b);
        if (s === e || (s !== OUT && !known.has(s)) || (e !== OUT && !known.has(e))) return;
        if (e === OUT || s === OUT) outside = true;
        if (type !== 'door' && edges.some((x) => ((x.s === s && x.t === e) || (x.s === e && x.t === s)) && x.type === type)) return;
        const edge = { s, t: e, type, cost, door: door || null };
        edges.push(edge);
        for (const x of [s, e]) { if (!at.has(x)) at.set(x, []); at.get(x).push(edge); }
      };
      const pairs = (list, type, cost, door) => { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) link(list[i], list[j], type, cost, door); };
      const seen = new Map((ways || []).filter((w) => w.type === 'door').map((w) => [Number(w.id), w]));
      const lacking = new Set(unclear(facts).map((d) => d.id));
      for (const d of facts.doors) {
        const way = lacking.has(d.id) ? seen.get(d.id) : null;
        const list = Array.from(new Set(d.rooms.concat(way ? way.rooms : [])));
        const ext = d.ext === null && way ? way.ext : d.ext;
        const door = { id: d.id, n: d.n, g: d.g, c: d.c, w: d.w };
        if (!list.length) loose++;
        else if (list.length > 1) pairs(list, 'door', 1, door);
        else if (ext === false) loose++;
        else link(list[0], OUT, 'door', 1, door);
      }
      for (const o of facts.open) pairs(o.rooms, o.type, 0, null);
      for (const w of ways || []) if (w.type !== 'door') pairs(w.rooms, w.type, 0, null);
      // The fewest doors to the outside, or to a room that is outside: steps of nought and one.
      const dist = new Map(); let ring = rooms.filter((r) => r.outside).map((r) => String(r.id)); if (outside) ring.push(OUT);
      const anyOut = ring.length > 0;
      for (let n = 0; ring.length; n++) {
        const next = [];
        while (ring.length) {
          const me = /** @type {string} */ (ring.pop());
          if (dist.has(me)) continue;
          dist.set(me, n);
          for (const e of at.get(me) || []) { const to = e.s === me ? e.t : e.s; if (!dist.has(to)) (e.cost ? next : ring).push(to); }
        }
        ring = next;
      }
      const nodes = rooms.map((r) => Object.assign({}, r, { doors: dist.has(String(r.id)) ? dist.get(String(r.id)) : null }));
      const stuck = anyOut ? nodes.filter((r) => r.doors === null).length : 0;
      if (anyOut) for (const r of nodes) if (r.doors === null) /** @type {any} */ (r).stuck = 1;
      if (outside) nodes.push({ id: OUT, step: null, c: '', n: '', out: 1, doors: 0 });
      return { nodes, edges: edges.map((e) => ({ s: e.s, t: e.t, type: e.type, door: e.door, u: 1 })), capped: facts.rooms.length > limit, doors: facts.doors.length, loose, stuck, outside: anyOut };
    }
    return { OUT, unclear, roomGraph, workerSource: () => '\n' + D.workers.functionSource(dataspatiumDerivedGraphWorker) };
  });
})();
