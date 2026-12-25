// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's installations as diagrams need them (P-1616), out of the network analysis/service-parts reads: the pieces that hang together,
 * each as a tree from what drives it, for a flow diagram, and as stacks through the storeys, for a riser diagram; and what does not hang
 * together. Lengths in a row are one line with their sizes, and the same parts beside one another are one with their number. Where the
 * network closes on itself the tree cuts it, and says how many times. Parts without a system are divided by what hangs together (P-1848). Pure;
 * nothing is written to the model. What takes long for a large model is also there in turns (`slow`, P-1847).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/service-diagram', ['platform/turns'], (turns) => {
    /** What drives a system, before all else its beginning on a diagram: the higher the surer. */
    const DRIVES = { UNITARYEQUIPMENT: 6, AIRTOAIRHEATRECOVERY: 6, BOILER: 6, CHILLER: 6, ELECTRICDISTRIBUTIONBOARD: 6, DISTRIBUTIONBOARD: 6, ELECTRICDISTRIBUTIONPOINT: 6, TRANSFORMER: 5, HEATEXCHANGER: 5, ELECTRICGENERATOR: 5, FAN: 4, PUMP: 3, TANK: 2 };
    /** How far past a floor (m) a length must reach on both sides to go through it. */
    const PAST = 0.1;
    /** What lies this near a floor (m) is in the slab or straight under or over it, and belongs to the storey of what it is connected to. */
    const SLAB = 0.4;
    /** A part's name without the number a program puts last in it ("Radiator:348812"). */
    const nameOf = (p) => String(p.name || '').replace(/[:_ ]\d{4,}$/, '').trim() || p.cls;
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const lengthOf = (p) => p.line.reduce((s, [a, b]) => s + far(a, b), 0);

    /** The parts a diagram has. @param {any} read analysis/service-parts' @param {{show: string, system?: string}} o @returns {Map<number, any>} */
    const chosen = (read, o) => new Map(Array.from(read.parts).filter(([, p]) => (o.show === 'all' || p.trade === o.show) && (!o.system || p.system === o.system)));
    const nextOf = (parts, p) => [...new Set(p.ports.flatMap((x) => x.to))].filter((id) => id !== p.id && parts.has(id)).map((id) => parts.get(id));

    /** Whether so many parts have been gone through that the page may have its turn. */
    const EACH = 100;
    /** The parts that hang together, the largest piece first. @param {Map<number, any>} parts @returns {Generator<any, any[][], any>} */
    function* pieces(parts) {
      const seen = new Set(); const out = [];
      for (const p of parts.values()) {
        if (seen.has(p.id)) continue; seen.add(p.id); const list = [p];
        for (let i = 0; i < list.length; i++) { if (i % EACH === 0) yield; for (const q of nextOf(parts, list[i])) if (!seen.has(q.id)) { seen.add(q.id); list.push(q); } }
        out.push(list);
      }
      return out.sort((a, b) => b.length - a.length);
    }
    /** Where a piece begins: what drives it, else the open end it flows in through, else its widest length with an open end. @param {any[]} piece */
    function rootOf(piece) {
      const score = (p) => (DRIVES[p.cls.toUpperCase().replace(/^IFC/, '')] || 0) * 1000 + (p.role === 'part' ? 0 : p.ports.some((x) => !x.to.length && x.flow === 'SINK') ? 500 : 0) + (p.role === 'run' && p.ports.some((x) => !x.to.length) ? 100 : 0) + Math.min(99, p.width * 50);
      return piece.reduce((best, p) => (score(p) > score(best) ? p : best), piece[0]);
    }

    /** What does not hang together or is not said, for the diagram's text: systems in several pieces, open ends, parts without ports, without a system and lengths without a size. @param {Map<number, any>} parts @param {any[][]} [known] piecesOf's */
    function* gaps(parts, known) {
      const all = Array.from(parts.values()); const names = new Map(); for (const p of all) { const l = names.get(p.system); if (l) l.push(p); else names.set(p.system, [p]); }
      const apart = []; const whole = new Map(); (known || (yield* pieces(parts))).forEach((list, i) => list.forEach((p) => whole.set(p.id, i))); yield;
      for (const [name, list] of names) { if (!name) continue; const n = new Set(list.filter((p) => p.ports.length).map((p) => whole.get(p.id))).size; if (n > 1) apart.push({ name, n }); }
      return { apart, open: all.filter((p) => p.ports.some((x) => !x.to.length)), portless: all.filter((p) => !p.ports.length), nosystem: all.filter((p) => !p.system).length, nosize: all.filter((p) => p.role === 'run' && !p.size).length };
    }

    /** The sizes along a line, each once in its order. @param {any[]} list */
    const sizesOf = (list) => { const out = []; for (const p of list) if (p.role === 'run' && p.size && out[out.length - 1] !== p.size) out.push(p.size); return out; };
    /** Which way it flows in a part as passed from one that is before it: 1 on, -1 back, 0 unknown. */
    const wayOf = (p, before) => { const x = p.ports.find((y) => y.to.includes(before)); return x && x.flow === 'SINK' ? 1 : x && x.flow === 'SOURCE' ? -1 : 0; };

    /**
     * A piece as a tree from its root. A node is {kind: 'part'|'branch'|'open'|'end', part, n, line: how it is reached, or null, kids}; a line {parts, sizes,
     * length, system, way}. Each step takes the shortest way from the root.
     * @param {Map<number, any>} parts @param {any[]} piece @returns {Generator<any, {root: any, loops: number}, any>}
     */
    function* tree(parts, piece) {
      const first = rootOf(piece); const kids = new Map(piece.map((p) => [p.id, []])); const from = new Map([[first.id, null]]); const order = [first]; let links = 0;
      for (let i = 0; i < order.length; i++) { if (i % EACH === 0) yield; for (const q of nextOf(parts, order[i])) { links++; if (!from.has(q.id)) { from.set(q.id, order[i]); kids.get(order[i].id).push(q); order.push(q); } } }
      const isOpen = (p) => p.ports.some((x) => !x.to.length);
      const node = (p, line) => {
        const own = kids.get(p.id); const kind = p.role === 'part' ? 'part' : own.length ? 'branch' : isOpen(p) ? 'open' : 'end';
        return { kind, part: p, n: 1, line, kids: [] };
      };
      const plain = (p) => p.role !== 'part' && kids.get(p.id).length === 1;
      // A length first of all is a line in from its open end, not a part.
      const bare = first.role !== 'part'; const ends = first.ports.find((x) => !x.to.length); const root = bare ? { kind: ends ? 'open' : 'end', part: first, n: 1, line: null, kids: [] } : node(first, null);
      const work = [[root, bare ? null : first]]; let n = 0;
      while (work.length) {
        if (++n % EACH === 0) yield;
        const [at, p] = /** @type {any} */ (work.pop());
        for (const k of p ? kids.get(p.id) : [first]) {
          const list = []; let before = p; let q = k; let way = p || !ends ? 0 : ends.flow === 'SINK' ? 1 : ends.flow === 'SOURCE' ? -1 : 0;
          for (;;) { if (q.role !== 'part') { list.push(q); if (before && (q.role === 'run' || !way)) way = wayOf(q, before.id) || way; } if (!plain(q)) break; before = q; q = kids.get(q.id)[0]; }
          if (!way && q.role === 'part') way = wayOf(q, before.id);
          const sys = (list.find((x) => x.role === 'run') || list[0] || q).system;
          const next = node(q, { parts: list, sizes: sizesOf(list), length: list.reduce((s, x) => s + lengthOf(x), 0), system: sys, way }); at.kids.push(next); work.push([next, q]);
        }
      }
      yield; merge(root); return { root, loops: Math.max(0, (links - 2 * (order.length - 1)) / 2) };
    }
    /** The same leaves beside one another as one with their number; the heaviest branch first, which goes straight on. @param {any} root */
    function merge(root) {
      const all = [root]; for (let i = 0; i < all.length; i++) all.push(...all[i].kids);
      for (const at of all.reverse()) {
        const by = new Map(); const out = [];
        for (const k of at.kids) {
          const key = k.kids.length ? null : JSON.stringify([k.kind, k.kind === 'part' ? [k.part.cls, nameOf(k.part), k.part.form] : 0, k.line.sizes, k.line.system, k.line.way]);
          const had = key && by.get(key); if (had) { had.n += k.n; had.line.length += k.line.length; continue; } if (key) by.set(key, k); out.push(k);
        }
        at.kids = out; at.weight = 1 + out.reduce((s, k) => s + k.weight, 0); out.sort((a, b) => b.weight - a.weight);
      }
    }

    /** What two names begin alike with, without the number or the sign the words end in. @param {string} a @param {string} b */
    const alike = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i).replace(/[\s\d:._-]+$/, ''); };
    /** One more of the same into what is counted together: its number, and what their names have in common when they are not one. @param {any} had @param {any} x */
    function count(had, x) { const [a, b] = [had, x].map((y) => (y.common === undefined ? nameOf(y.part) : y.common)); if (a !== b || had.common !== undefined || x.common !== undefined) had.common = alike(a, b); had.n += x.n; if (had.line && x.line) had.line.length += x.line.length; }
    /** Items {part, n} of the same kind and size as one, whatever they are named. @param {any[]} items */
    function kindred(items) { const by = new Map(); for (const x of items) { const key = JSON.stringify([x.part.cls, x.part.form, x.part.size]); const had = by.get(key); if (had) count(had, x); else by.set(key, Object.assign({}, x)); } return Array.from(by.values()); }
    /**
     * A tree too large for a sheet or two, shorter: leaves of the same kind and size beside one another are one with their number whatever they are
     * named, and branches of the same leaves one after another along a line are one branch. The line's sizes stay in their order. @param {any} root treeOf's, changed
     */
    function fold(root) {
      const all = [root]; for (let i = 0; i < all.length; i++) all.push(...all[i].kids); const key = (k) => JSON.stringify([k.kind, k.kind === 'part' ? [k.part.cls, k.part.form] : 0, k.line.sizes, k.line.system, k.line.way]);
      const one = (a, b) => a.concat(b).filter((v, i, l) => v !== l[i - 1]);
      for (const at of all.reverse()) {
        const by = new Map(); at.kids = at.kids.filter((k) => { if (k.kids.length) return true; const had = by.get(key(k)); if (had) { count(had, k); return false; } by.set(key(k), k); return true; });
        const on = at.kids.filter((k) => k.kids.length); const next = on[0];
        if (at.kind === 'branch' && at.line && on.length === 1 && next.kind === 'branch' && next.line.system === at.line.system && next.line.way === at.line.way) {
          const theirs = new Map(next.kids.filter((k) => !k.kids.length).map((k) => [key(k), k]));
          if (by.size && by.size === theirs.size && Array.from(by.keys()).every((k) => theirs.has(k))) {
            for (const [k, x] of by) count(x, theirs.get(k)); const far = next.kids.filter((k) => k.kids.length); if (!far.length) at.line.sizes = one(at.line.sizes, next.line.sizes);
            for (const k of far) k.line.sizes = one(next.line.sizes, k.line.sizes); at.kids = far.concat(Array.from(by.values()));
          }
        }
        at.weight = 1 + at.kids.reduce((s, k) => s + k.weight, 0); at.kids.sort((a, b) => b.weight - a.weight);
      }
      return root;
    }

    /**
     * A piece as stacks: what lies on a storey and hangs together there is a stop, and a length through a floor a link between two.
     * @param {Map<number, any>} parts @param {any[]} piece @param {Array<{name: string, floor: number}>} storeys from the lowest up
     * @returns {Generator<any, {stops: any[], loops: number}, any>} stops from the first; a stop {band, system, items: [{part, n}], open: number, up: the link to where it is reached from, or null, kids: number[]}, a link {from, sizes, system, way, parts}
     */
    function* stacks(parts, piece, storeys) {
      const lower = (s) => s.toLowerCase(); const bandAt = (z) => { let b = 0; storeys.forEach((s, i) => { if (s.floor <= z + 1e-6) b = i; }); return b; };
      const zOf = (p) => { const pts = p.line.flat().concat(p.ports.map((x) => x.at).filter(Boolean)); if (!pts.length && p.at) pts.push(p.at); return pts.map((q) => q[2]); };
      const up = new Map(); const top = (k) => { let r = k; while (up.get(r) !== r) r = up.get(r); return r; }; const add = (k) => { if (!up.has(k)) up.set(k, k); };
      const band = new Map(); const risers = new Map(); const of = new Set(piece.map((p) => p.id)); let n = 0;
      for (const p of piece) {
        if (++n % EACH === 0) yield; const z = zOf(p); const low = Math.min(...z); const high = Math.max(...z);
        if (p.role === 'run' && z.length && storeys.some((s, i) => i > 0 && low < s.floor - PAST && high > s.floor + PAST)) { risers.set(p.id, { low, high }); for (const [e, v] of [['low', low], ['high', high]]) { const k = p.id + e; add(k); band.set(k, bandAt(v)); } continue; }
        // A pipe or a fitting lies where it is: the storey it is said to be in may be the one it serves, and then a stack would go up and down along one line (P-1848).
        const own = storeys.findIndex((s) => p.storey && lower(s.name) === lower(p.storey)); add(String(p.id)); band.set(String(p.id), own >= 0 && (p.role === 'part' || !z.length) ? own : z.length ? bandAt((low + high) / 2) : 0);
      }
      // Along a line in a slab the storey does not change at each part that lies a little higher or lower.
      const near = new Map(); for (const p of piece) if (p.role !== 'part' && !risers.has(p.id)) { const z = zOf(p); if (!z.length) continue; const mid = (Math.min(...z) + Math.max(...z)) / 2; const f = storeys.findIndex((s, i) => i > 0 && Math.abs(s.floor - mid) < SLAB); if (f > 0) near.set(p.id, { p, f, mid }); }
      yield; const been = new Set();
      for (const x of near.values()) {
        if (been.has(x)) continue; if (++n % EACH === 0) yield; been.add(x); const list = [x]; let over = 0; let under = 0; let z = 0;
        for (let i = 0; i < list.length; i++) { z += list[i].mid; for (const q of nextOf(parts, list[i].p)) { const o = near.get(q.id); if (o && o.f === x.f) { if (!been.has(o)) { been.add(o); list.push(o); } } else if (of.has(q.id) && !risers.has(q.id)) { const b = band.get(String(q.id)); if (b >= x.f) over++; else under++; } } }
        const b = over === under ? bandAt(z / list.length) : over > under ? x.f : x.f - 1; for (const o of list) band.set(String(o.p.id), b);
      }
      const endOf = (p, port) => { const r = risers.get(p.id); if (!r) return String(p.id); const z = port && port.at ? port.at[2] : r.low; return p.id + (Math.abs(z - r.low) <= Math.abs(z - r.high) ? 'low' : 'high'); };
      const system = new Map(); for (const p of piece) for (const k of risers.has(p.id) ? [p.id + 'low', p.id + 'high'] : [String(p.id)]) system.set(k, p.system);
      const pairs = []; yield;
      for (const p of piece) { if (++n % EACH === 0) yield; for (const port of p.ports) for (const id of port.to) if (of.has(id) && id > p.id) { const q = parts.get(id); pairs.push([endOf(p, port), endOf(q, q.ports.find((x) => x.to.includes(p.id)))]); } }
      // The end of a riser lies where what it is connected to does, whichever side of the floor the joint is on.
      for (const [a, b] of pairs) for (const [r, o] of [[a, b], [b, a]]) if (/[a-z]$/.test(r) && !/[a-z]$/.test(o)) band.set(r, band.get(o));
      yield; const joins = []; for (const [a, b] of pairs) if (band.get(a) === band.get(b) && system.get(a) === system.get(b)) up.set(top(a), top(b)); else joins.push([a, b, null]);
      for (const id of risers.keys()) { const [a, b] = [id + 'low', id + 'high']; if (band.get(a) === band.get(b)) up.set(top(a), top(b)); else joins.push([a, b, parts.get(id)]); }
      yield;
      // The stops from the one the root is in.
      const stops = new Map(); const stopOf = (k) => { const r = top(k); if (!stops.has(r)) stops.set(r, { band: band.get(r), system: system.get(r), parts: [], open: 0, links: [], up: null, kids: [] }); return stops.get(r); };
      for (const p of piece) if (!risers.has(p.id)) { const s = stopOf(String(p.id)); s.parts.push(p); }
      for (const p of piece) for (const port of p.ports) if (!port.to.length && p.role !== 'part') stopOf(endOf(p, port)).open++;
      yield; for (const [a, b, run] of joins) { const s = stopOf(a); const o = stopOf(b); if (s !== o) { s.links.push([o, run]); o.links.push([s, run]); } }
      const first = rootOf(piece); const start = stopOf(risers.has(first.id) ? first.id + 'low' : String(first.id)); const order = [start]; const seen = new Set(order); let links = 0;
      for (let i = 0; i < order.length; i++) for (const [o, run] of order[i].links) {
        links++; if (seen.has(o)) continue; seen.add(o); order.push(o); let way = 0;
        if (run) { const r = risers.get(run.id); const z = (x) => (x.at ? Math.abs(x.at[2] - r.low) <= Math.abs(x.at[2] - r.high) : true); const low = run.ports.find((x) => x.at && z(x) && x.flow); const high = run.ports.find((x) => x.at && !z(x) && x.flow); const rises = o.band > order[i].band; const on = low ? (low.flow === 'SINK' ? 1 : low.flow === 'SOURCE' ? -1 : 0) : high ? (high.flow === 'SOURCE' ? 1 : high.flow === 'SINK' ? -1 : 0) : 0; way = rises ? on : -on; }
        o.up = { from: order[i], sizes: run && run.size ? [run.size] : [], system: run ? run.system : o.system, way, parts: run ? [run] : [] };
      }
      // A stop with nothing on it that only passes the stack on is no stop.
      for (const s of order) if (s.up) s.up.from.kids.push(s);
      const idle = (s) => s.up && s.kids.length === 1 && !s.open && !s.parts.some((p) => p.role === 'part') && s.kids[0].up.system === s.up.system && String(s.kids[0].up.sizes) === String(s.up.sizes) && Math.sign(s.band - s.up.from.band) === Math.sign(s.kids[0].band - s.band) && s.band !== s.up.from.band;
      const left = order.filter((s) => { if (!idle(s)) return true; const k = s.kids[0]; k.up = Object.assign({}, k.up, { from: s.up.from, way: k.up.way || s.up.way, parts: s.up.parts.concat(k.up.parts) }); s.up.from.kids[s.up.from.kids.indexOf(s)] = k; return false; });
      const at = new Map(left.map((s, i) => [s, i])); yield;
      return { loops: Math.max(0, (links - 2 * (order.length - 1)) / 2), stops: left.map((s) => {
        const by = new Map(); for (const p of s.parts) if (p.role === 'part') { const key = JSON.stringify([p.cls, nameOf(p), p.size, p.form]); const had = by.get(key); if (had) had.n++; else by.set(key, { part: p, n: 1 }); }
        return { band: s.band, system: s.system, items: Array.from(by.values()).sort((a, b) => (DRIVES[b.part.cls.slice(3).toUpperCase()] || 0) - (DRIVES[a.part.cls.slice(3).toUpperCase()] || 0) || b.n - a.n), open: s.open, up: s.up ? Object.assign({}, s.up, { from: at.get(s.up.from) }) : null, kids: s.kids.map((k) => at.get(k)) };
      }) };
    }
    /** Whether a part drives its system. @param {any} p */
    const drives = (p) => !!DRIVES[p.cls.toUpperCase().replace(/^IFC/, '')];

    /** What a system goes on through; at all else that is no pipe, duct, cable or fitting it ends. */
    const PASSES = /^IFC(VALVE|DAMPER|PUMP|FAN|COMPRESSOR|FLOWMETER|FILTER|DUCTSILENCER|AIRTERMINALBOX|JUNCTIONBOX|INTERCEPTOR|FLOWCONTROLLER|FLOWMOVINGDEVICE|FLOWTREATMENTDEVICE)$/i;
    /**
     * The parts with those without a system divided by what hangs together without going through an apparatus (P-1848), so that what goes to a boiler and what comes back from it are two: each
     * such group has a name in place of a system, an apparatus that of the largest group it is on. What hangs on a system that has a name stays without. The parts given are not changed.
     * @param {Map<number, any>} parts @param {(trade: string, n: number, of: number) => string} called a group's name: its trade, its number, the largest first, and how many there are
     * @returns {Generator<any, {parts: Map<number, any>, groups: Array<{name: string, kind: string, n: number}>}, any>}
     */
    function* divided(parts, called) {
      const out = new Map(parts); const of = new Map(); const groups = []; const lacks = (p) => !p.system; const passes = (p) => p.role !== 'part' || PASSES.test(p.cls); let n = 0;
      const gather = (start, may) => { const list = [start]; of.set(start.id, list); for (let i = 0; i < list.length; i++) for (const q of nextOf(parts, list[i])) if (lacks(q) && may(q) && !of.has(q.id)) { of.set(q.id, list); list.push(q); } return list; };
      for (const p of parts.values()) { if (++n % EACH === 0) yield; if (lacks(p) && passes(p) && !of.has(p.id) && nextOf(parts, p).length) groups.push(gather(p, passes)); }
      const ends = []; for (const p of parts.values()) { if (++n % EACH === 0) yield; if (!lacks(p) || of.has(p.id)) continue; const best = nextOf(parts, p).map((q) => of.get(q.id)).filter(Boolean).reduce((a, b) => (!a || b.length > a.length ? b : a), /** @type {any} */ (null)); if (best) ends.push([p, best]); }
      for (const [p, list] of ends) { of.set(p.id, list); list.push(p); }
      // Two apparatuses straight on each other, with nothing between.
      for (const p of parts.values()) if (lacks(p) && !of.has(p.id) && nextOf(parts, p).length) groups.push(gather(p, () => true));
      yield; const own = groups.filter((list) => !list.some((p) => nextOf(parts, p).some((q) => q.system))).sort((a, b) => b.length - a.length); const by = new Map();
      for (const list of own) { const count = new Map(); for (const p of list) count.set(p.trade, (count.get(p.trade) || 0) + 1); const trade = Array.from(count).sort((a, b) => b[1] - a[1])[0][0]; if (!by.has(trade)) by.set(trade, []); by.get(trade).push(list); }
      const named = []; for (const [trade, lists] of by) lists.forEach((list, i) => { const name = called(trade, i + 1, lists.length); named.push({ name, kind: '', n: list.length }); for (const p of list) out.set(p.id, Object.assign({}, p, { system: name })); });
      return { parts: out, groups: named };
    }
    const at = (/** @type {(...a: any[]) => Generator<any, any, any>} */ work) => (/** @type {any[]} */ ...a) => turns.whole(work(...a));
    return { nameOf, drives, chosen, piecesOf: at(pieces), rootOf, gapsOf: at(gaps), treeOf: at(tree), fold, kindred, stacksOf: at(stacks), dividedOf: at(divided), slow: { piecesOf: pieces, gapsOf: gaps, treeOf: tree, stacksOf: stacks, dividedOf: divided } };
  });
})();
