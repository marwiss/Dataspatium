// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The installations on a model's plan (P-1616; viz/model-sheets, `services` of data/model-drawings): pipes and ducts as double lines, as
 * wide as they are, or as one line, each system in an ink and a dash of its own, with the way it flows, its symbols (viz/service-symbols),
 * a sign where it goes up or down through the storey, and what it is called and how large it is along it. A pipe too thin on the paper for
 * two lines is one line whatever is chosen. A length says its size once and again where it goes far; one too short for its text has it
 * beside with a leader, and those left without are counted and named in the column. Works on analysis/service-parts. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-services', ['ui/i18n', 'viz/theme', 'viz/sheet-room', 'viz/service-symbols', 'platform/turns'], (i18n, theme, room, symbols, turns) => {
    const t = (k, p) => i18n.t(k, p);
    /** On the paper, mm: the least width of two lines, a symbol, an arrow's head, a system's line, how far apart the same words and arrows stand along one line, how near the same words with a leader serve a line beside, and the reaches of a leader. */
    const LEAST = 1.2; const SYMBOL = 3.6; const HEAD = 1.9; const LINE = 0.35; const APART = 90; const NEAR = 45; const REACH = [5, 8, 12, 17, 23, 30];
    /** The dashes that tell the systems apart without their inks (mm). */
    const DASHES = [[], [4, 1.2], [6, 1, 1, 1], [2, 1], [6, 1, 1, 1, 1, 1], [8, 2]];
    /** Shorter than this in plan (m) a length goes up or down; how near its floors a length ends that goes on through them; and how near in line two lengths are one. */
    const PLUMB = 0.05; const ENDS = 0.35; const GAP = 0.6;
    const MOST_NAMES = 12;
    /** The kinds of systems the app has words for, as the pipe tool has them. */
    const NAMED = new Set(['DOMESTICCOLDWATER', 'DOMESTICHOTWATER', 'HEATING', 'CHILLEDWATER', 'SEWAGE', 'STORMWATER', 'FIREPROTECTION', 'GAS', 'COMPRESSEDAIR', 'VENTILATION', 'EXHAUST', 'AIRCONDITIONING', 'ELECTRICAL', 'LIGHTING', 'DATA', 'COMMUNICATION', 'CONTROL', 'SECURITY', 'EARTHING']);
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const r3 = (v) => Math.round(v * 1000) / 1000 || 0;

    /** Which parts a storey shows: its own, and what goes up or down through it. @param {any} p a part @param {{names: string[], floor: number, next: number}} o */
    function shows(p, o) {
      const pts = p.line.flat().concat(p.ports.map((x) => x.at).filter(Boolean)); if (!pts.length && p.at) pts.push(p.at);
      if (!pts.length) return !!p.storey && o.names.includes(p.storey.toLowerCase());
      const z = pts.map((q) => q[2]); const low = Math.min(...z); const high = Math.max(...z);
      const plumb = p.line.length > 0 && p.line.some(([a, b]) => far(a, b) < PLUMB && Math.abs(a[2] - b[2]) > ENDS);
      if (plumb && low < o.next - ENDS && high > o.floor + ENDS) return true;
      if (p.storey) return o.names.includes(p.storey.toLowerCase());
      const mid = (low + high) / 2; return mid >= o.floor - 0.01 && mid < o.next;
    }
    /** Each system's ink and dash, the same on all the model's drawings. @param {Array<{name: string}>} systems @returns {Map<string, {color: string, dash: number[]}>} */
    function looksOf(systems) {
      const inks = theme.tokens().drawing; let n = 0;
      return new Map(systems.map((s) => { if (!s.name) return [s.name, { color: inks.ink, dash: [] }]; const i = n++; return [s.name, { color: inks.systems[i % inks.systems.length], dash: DASHES[Math.floor(i / inks.systems.length + i) % DASHES.length] }]; }));
    }
    const boxOf = (segs) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i + 1 < segs.length; i += 2) { b[0] = Math.min(b[0], segs[i]); b[1] = Math.min(b[1], segs[i + 1]); b[2] = Math.max(b[2], segs[i]); b[3] = Math.max(b[3], segs[i + 1]); } return b; };

    /** The straight lines through a fitting or a valve: between its two ports furthest apart, and from each other port to that line. @param {number[][]} pts */
    function through(pts) {
      if (pts.length < 2) return [];
      let best = [0, 1]; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (far(pts[i], pts[j]) > far(pts[best[0]], pts[best[1]]) + 1e-6) best = [i, j];
      const [a, b] = best.map((i) => pts[i]); const l = far(a, b); if (l < 1e-6) return [];
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      return [[a, b]].concat(pts.filter((_p, i) => !best.includes(i)).map((p) => { const s = Math.max(0, Math.min(l, (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1])); return [p, [a[0] + u[0] * s, a[1] + u[1] * s]]; }));
    }
    /** Lengths in line with one another, end to end, as one. @param {any[]} list {a, b, …} of the same words */
    function joined(list) {
      const by = new Map();
      for (const x of list) {
        let u = [x.b[0] - x.a[0], x.b[1] - x.a[1]]; const l = Math.hypot(u[0], u[1]); u = [u[0] / l, u[1] / l]; if (u[0] < -1e-3 || (Math.abs(u[0]) <= 1e-3 && u[1] < 0)) u = [-u[0], -u[1]];
        const key = [Math.round(Math.atan2(u[1], u[0]) * 100), Math.round((x.a[0] * -u[1] + x.a[1] * u[0]) * 20)].join(); if (!by.has(key)) by.set(key, []);
        const s = [x.a, x.b].map((p) => p[0] * u[0] + p[1] * u[1]); by.get(key).push(s[0] <= s[1] ? { x, s, a: x.a, b: x.b } : { x, s: [s[1], s[0]], a: x.b, b: x.a });
      }
      const out = [];
      for (const row of by.values()) {
        row.sort((p, q) => p.s[0] - q.s[0]); let now = null;
        for (const y of row) if (now && y.s[0] - now.s[1] <= GAP) { if (y.s[1] > now.s[1]) { now.s[1] = y.s[1]; now.b = y.b; } now.of.push(y.x); } else { now = { a: y.a, b: y.b, s: y.s.slice(), of: [y.x] }; out.push(now); }
      }
      return out;
    }
    /** The parts of the same words that hang together through their fittings and valves. @param {Map<number, any>} parts @param {(p: any) => string} words @returns {(id: number) => number} */
    function groupsOf(parts, words) {
      const up = new Map(); const top = (x) => { let r = x; while (up.has(r)) r = up.get(r); while (up.has(x)) { const n = up.get(x); up.set(x, r); x = n; } return r; };
      const join = (a, b) => { const p = top(a); const q = top(b); if (p !== q) up.set(p, q); };
      for (const p of parts.values()) {
        const next = p.ports.flatMap((x) => x.to).filter((id) => parts.has(id));
        if (p.role === 'run') { for (const id of next) if (parts.get(id).role === 'run' && words(parts.get(id)) === words(p)) join(p.id, id); continue; }
        const first = new Map(); for (const id of next) { const q = parts.get(id); if (q.role !== 'run') continue; const w = words(q); if (first.has(w)) join(first.get(w), id); else first.set(w, id); }
      }
      return top;
    }

    /**
     * What of the installations the rooms' names are to stand clear of: the lines (metres on the plan) with the middles of the lengths, and the
     * symbols' boxes (mm on the paper). @param {any} read @param {any} say @param {any} o layout's
     * @returns {{lines: number[][], boxes: number[][]}}
     */
    function clutter(read, say, o) {
      const f = 1000 / o.scale; const k = Math.max(1, o.k); const seen = new Map(o.seen.map((e) => [e.id, e])); const lines = []; const boxes = [];
      for (const p of read.parts.values()) {
        if (!((say.show === 'all' || p.trade === say.show) && (!o.take || o.take(p.id)) && shows(p, o))) continue; const e = seen.get(p.id); if (e && e.edges.length) lines.push(e.edges);
        for (const [a, b] of p.line) lines.push([...o.flat(a), ...o.flat(b)]);
        if (p.at && p.role !== 'run' && p.role !== 'fitting') { const q = o.flat(p.at); boxes.push(room.around([q[0] * f, -q[1] * f], [(SYMBOL + 1) * k, (SYMBOL + 1) * k])); }
      }
      return { lines, boxes };
    }
    /**
     * What a plan shows of the installations and where it is written, in the plan's own metres and in mm on the paper.
     * @param {any} read analysis/service-parts' @param {any} say `services` of the drawing
     * @param {{names: string[], floor: number, next: number, flat: (p: number[]) => number[], box: number[]|null, edge?: number[]|null, scale: number, k: number, take?: (id: number) => boolean, walls?: number[], taken: number[][], signs?: Array<{id: number, at: number[]}>, seen: Array<{id: number, edges: number[]}>}} o
     *   names the storey's in lower case, next the floor above it, flat the model's x and y on the plan, signs the devices drawn already (viz/model-sheets) with their places, box what is shown, edge the frame's inside, which the words keep within, walls what the plan cuts as lines on the paper, which the words keep clear of when they can, taken what is written already (mm), seen each part from above
     */
    const layout = (read, say, o) => turns.whole(laying(read, say, o));
    /** The work of layout, resting between the parts and between the words (P-1917). @param {any} read @param {any} say @param {any} o @returns {Generator<any, any, any>} */
    function* laying(read, say, o) {
      const f = 1000 / o.scale; const k = Math.max(1, o.k); const looks = looksOf(read.systems); const mm = (p) => [p[0] * f, -p[1] * f];
      const inside = (p) => !o.box || (p[0] >= o.box[0] && p[0] <= o.box[2] && p[1] >= o.box[1] && p[1] <= o.box[3]);
      const own = new Map(); const seen = new Map(o.seen.map((e) => [e.id, e]));
      for (const p of read.parts.values()) if ((say.show === 'all' || p.trade === say.show) && (!o.take || o.take(p.id)) && shows(p, o)) own.set(p.id, p);
      const words = (p) => [say.say.includes('system') ? p.system : '', say.say.includes('size') ? p.size : ''].filter(Boolean).join(' ');
      /** How wide a length is in plan (m): from above when its body is there, else its profile. */
      const widthOf = (p, a, b) => { const e = seen.get(p.id); const l = far(a, b) || 1; const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; if (!e || !e.edges.length || p.line.length > 1) return p.width; let lo = Infinity; let hi = -Infinity; for (let i = 0; i + 1 < e.edges.length; i += 2) { const v = e.edges[i] * n[0] + e.edges[i + 1] * n[1]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
      const lines = []; const runs = []; const risers = []; const marks = []; const named = []; const signs = new Map((o.signs || []).map((x) => [x.id, x.at])); const wide = new Set(); const bare = [];
      for (const p of own.values()) if (p.role === 'run') {
        yield;
        const flats = p.line.map(([a, b]) => [o.flat(a), o.flat(b), a, b]); const level = flats.filter(([a, b]) => far(a, b) >= PLUMB);
        if (!flats.length) { if (seen.has(p.id)) wide.add(p.id); else bare.push(p); continue; }
        const width = level.length ? widthOf(p, level[0][0], level[0][1]) : p.width;
        if (say.lines === 'double' && width * f >= LEAST && seen.has(p.id)) wide.add(p.id);
        // Along the flow when both its ports say so.
        const into = p.ports.find((x) => x.at && x.flow === 'SINK'); const out = p.ports.find((x) => x.at && x.flow === 'SOURCE');
        for (const [a, b, a3, b3] of level) {
          let way = 0; if (into && out) { const u = [b[0] - a[0], b[1] - a[1]]; const q = [o.flat(out.at)[0] - o.flat(into.at)[0], o.flat(out.at)[1] - o.flat(into.at)[1]]; way = Math.sign(Math.round((u[0] * q[0] + u[1] * q[1]) * 1e4)); }
          if (!wide.has(p.id)) lines.push({ system: p.system, a, b }); runs.push({ p, a, b, z: (a3[2] + b3[2]) / 2, width, way });
        }
        for (const [a, , a3, b3] of flats.filter(([a, b]) => far(a, b) < PLUMB)) {
          const low = Math.min(a3[2], b3[2]); const high = Math.max(a3[2], b3[2]); const up = high >= o.next - ENDS; const down = low <= o.floor + ENDS && low < o.floor + 0.02;
          risers.push({ p, at: a, kind: up && down ? 'through' : up ? 'up' : down ? 'down' : 'drop', width: p.width });
        }
      }
      for (const p of own.values()) if (p.role !== 'run') {
        yield;
        // A device whose sign the plan has already (P-984) is that sign with its circuit, and what is connected to it without a cable drawn has a line of its own.
        if (p.trade === 'power' && p.role === 'part') {
          const at = signs.get(p.id) || (p.at && o.flat(p.at)); const board = symbols.symbolOf(p.cls) === 'board'; if (at) named.push({ p, at, text: board ? p.name : say.say.includes('system') ? p.system : '' });
          if (at) for (const q of p.ports.flatMap((x) => x.to).map((id) => own.get(id))) if (q && q.id > p.id && q.role === 'part' && q.at) { const b = signs.get(q.id) || o.flat(q.at); if (far(at, b) > 0.3) lines.push({ system: q.system || p.system, a: at, b }); }
          if (signs.has(p.id)) continue;
        }
        const next = p.ports.flatMap((x) => x.to).map((id) => own.get(id)).filter((q) => q && q.role === 'run'); const pts = p.ports.filter((x) => x.at).map((x) => o.flat(x.at));
        const e = seen.get(p.id); const flow = (p.ports.find((x) => x.flow) || {}).flow; const name = symbols.symbolOf(p.cls, p.form, flow === 'SOURCEANDSINK' ? '' : flow); const thick = e && (next.length ? next.every((q) => wide.has(q.id)) : true);
        const inline = through(pts); const main = inline[0];
        if (p.role === 'fitting' ? say.lines === 'double' && thick : e && !(name && main && !thick)) wide.add(p.id); else for (const [a, b] of inline) lines.push({ system: p.system, a, b });
        if (!name || !p.at) continue;
        const into = p.ports.find((x) => x.at && x.flow === 'SINK'); const at = main ? [(main[0][0] + main[1][0]) / 2, (main[0][1] + main[1][1]) / 2] : o.flat(p.at);
        const a = main ? mm(main[0]) : [0, 0]; const b = main ? mm(main[1]) : [1, 0]; const turned = main && into && far(o.flat(into.at), main[1]) < far(o.flat(into.at), main[0]);
        const body = /^(supply|extract|terminal)$/.test(name) && e && e.edges.length ? boxOf(e.edges) : null; const big = body ? Math.min(body[2] - body[0], body[3] - body[1]) * f : symbols.ACROSS.has(name) && next.length ? Math.max(0, ...next.map((q) => { const r = runs.find((x) => x.p === q); return (r ? r.width : q.width) * f; })) : 0;
        marks.push({ name, system: p.system, at, size: Math.max(SYMBOL * k * 0.8, big), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) + (turned ? Math.PI : 0), id: p.id });
      }
      yield;
      // ---- the words and the arrows, clear of one another and of what is written already.
      const taken = o.taken.slice(); const walls = room.nearOf(o.walls || []); const paper = room.linesOf(lines.map((l) => [...l.a, ...l.b]).concat(runs.filter((r) => wide.has(r.p.id)).map((r) => (seen.get(r.p.id) || { edges: [] }).edges)), o.scale); const near = room.nearOf(paper);
      for (const x of named) if (inside(x.at)) taken.push(room.around(mm(x.at), [4 * k, 4 * k]));
      for (const m of marks) if (inside(m.at)) taken.push(room.around(mm(m.at), [m.size, m.size]));
      const ring = (x) => Math.max(2.4 * k, x.width * f); for (const x of risers) if (inside(x.at)) taken.push(room.around(mm(x.at), [ring(x), ring(x)]));
      const top = groupsOf(own, words); const labels = []; const arrows = []; const left = new Map(); const leads = []; const alike = new Set(); const edge = o.box || o.edge || null;
      const turnedBox = (c, size, angle) => { const cos = Math.abs(Math.cos(angle)); const sin = Math.abs(Math.sin(angle)); return room.around(c, [size[0] * cos + size[1] * sin, size[0] * sin + size[1] * cos]); };
      const free = (c, size, angle = 0) => { const b = turnedBox(c, size, angle); return !taken.some((x) => meets(x, b)) && (!edge || (b[0] >= edge[0] * f && b[2] <= edge[2] * f && b[1] >= -edge[3] * f && b[3] <= -edge[1] * f)) && !room.crosses(leads, c, size, angle); };
      const textOf = (p, z) => [words(p), say.say.includes('height') && z !== null ? t('drawing.services.height', { h: signed(z - o.floor) }) : ''].filter(Boolean).join(' ');
      const put = (x) => { labels.push(x); if (x.to) leads.push(...leadOf(x.c, x.size, x.to)); taken.push(turnedBox(x.c, x.size, x.angle)); };
      /** Whether words stand clear of what the plan cuts: looked for first, and given up where there is no such place (P-2693). */
      const clear = (c, size, angle = 0) => !room.crosses(walls(c, size[0] + size[1]), c, size, angle); const passes = o.walls && o.walls.length ? [true, false] : [false];
      /** Beside a place, with a leader to it. */
      const beside = (p, text, at, group, close = 0) => {
        const size = room.sizeOf(text, k); const q = mm(at);
        for (const strict of passes) for (const reach of close ? [close, ...REACH] : REACH) for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]]) {
          const l = Math.hypot(dx, dy); const c = [q[0] + (dx / l) * reach * k + (dx * size[0]) / 2, q[1] + (dy / l) * reach * k + (dy * size[1]) / 2];
          if (free(c, size) && (!strict || clear(c, size)) && !room.crosses(near(c, size[0] + size[1]), c, size) && !(reach !== close && labels.some((x) => room.crosses(leadOf(c, size, q), x.c, x.size, x.angle)))) { put({ p, text, c, size, angle: 0, to: reach === close ? null : q, group }); return true; }
        }
        return false;
      };
      const chains = [];
      { const by = new Map(); for (const r of runs) { const key = JSON.stringify([textOf(r.p, r.z), top(r.p.id)]); if (!by.has(key)) by.set(key, []); by.get(key).push(r); } for (const [key, list] of by) { const [text, group] = JSON.parse(key); for (const c of joined(list)) chains.push(Object.assign(c, { text, group, l: far(c.a, c.b) * f })); } }
      chains.sort((a, b) => b.l - a.l);
      // What is cut by the drawing's edge is written on what is left of it.
      const cut = (c) => { if (!o.box) return c; const m = [0, 1]; const d = [c.b[0] - c.a[0], c.b[1] - c.a[1]]; for (const [i, lo, hi] of [[0, o.box[0], o.box[2]], [1, o.box[1], o.box[3]]]) { if (Math.abs(d[i]) < 1e-9) { if (c.a[i] < lo || c.a[i] > hi) return null; continue; } const s = [(lo - c.a[i]) / d[i], (hi - c.a[i]) / d[i]].sort((x, y) => x - y); m[0] = Math.max(m[0], s[0]); m[1] = Math.min(m[1], s[1]); } if (m[1] <= m[0]) return null; const at = (s) => [c.a[0] + d[0] * s, c.a[1] + d[1] * s]; return Object.assign({}, c, { a: at(m[0]), b: at(m[1]), l: far(at(m[0]), at(m[1])) * f }); };
      const arrowed = [];
      for (const whole of chains) {
        yield;
        const c = cut(whole); if (!c) continue; const a = mm(c.a); const b = mm(c.b); const r = c.of[0]; const w = Math.max(...c.of.map((x) => (wide.has(x.p.id) ? x.width * f : 0)));
        const way = c.of.map((x) => x.way * Math.sign((x.b[0] - x.a[0]) * (c.b[0] - c.a[0]) + (x.b[1] - x.a[1]) * (c.b[1] - c.a[1]))); const flows = way.every((v) => v === way[0]) ? way[0] : 0;
        const at = (s, off = 0, over = [0, 0]) => [a[0] + (b[0] - a[0]) * s + over[0] * off, a[1] + (b[1] - a[1]) * s + over[1] * off]; const angle = room.readable(Math.atan2(b[1] - a[1], b[0] - a[0])); const over = [Math.sin(angle), -Math.cos(angle)];
        if (say.flow && flows && c.l >= 8) {
          const s = flows > 0 ? 0.88 : 0.12; const q = at(s); const size = Math.min(HEAD * k, w ? Math.max(1.2, w * 0.7) : HEAD * k);
          if (!arrowed.some((x) => x.system === r.p.system && x.group === c.group && Math.hypot(x.c[0] - q[0], x.c[1] - q[1]) < APART / 2)) { const x = { c: q, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) + (flows < 0 ? Math.PI : 0), size, system: r.p.system, group: c.group, of: r.p }; arrows.push(x); arrowed.push(x); taken.push(room.around(q, [size, size])); }
        }
        if (!c.text) continue; const size = room.sizeOf(c.text, k); const same = labels.filter((x) => x.group === c.group && x.text === c.text);
        const marksAt = c.l > APART * 1.6 ? Array.from({ length: Math.round(c.l / APART) }, (_v, i, all) => (i + 0.5) / all.length) : [0.5]; let any = false;
        if (c.l >= size[0] + 1) for (const base of marksAt) {
          if (same.some((x) => Math.hypot(x.c[0] - at(base)[0], x.c[1] - at(base)[1]) < APART)) { any = true; continue; }
          const inner = w >= size[1] + 0.8; const half = Math.min(0.5, (size[0] / 2 + 0.5) / c.l); let done = false;
          for (const [strict, side] of passes.flatMap((x) => (inner ? [0] : [1, -1]).map((y) => /** @type {[boolean, number]} */ ([x, y])))) { for (const step of [0, -0.12, 0.12, -0.25, 0.25, -0.38, 0.38]) {
            const s = base + step; if (s < half || s > 1 - half) continue; const q = at(s, side * (w / 2 + 0.5 + size[1] / 2), over);
            if (free(q, size, angle) && (!strict || clear(q, size, angle)) && (inner || !room.crosses(near(q, size[0]), q, size, angle))) { put({ p: r.p, text: c.text, c: q, size, angle, to: null, group: c.group }); done = true; any = true; break; }
          } if (done) break; }
        }
        if (any || labels.some((x) => x.group === c.group && x.text === c.text && Math.hypot(x.c[0] - at(0.5)[0], x.c[1] - at(0.5)[1]) < APART)) continue;
        // Equal lengths beside one another, as a row of branches, have their words once.
        const mid = at(0.5); if (labels.some((x) => x.text === c.text && Math.hypot(x.c[0] - mid[0], x.c[1] - mid[1]) < NEAR * k)) { alike.add(c.text); continue; }
        if (!beside(r.p, c.text, [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], c.group)) left.set(c.group + c.text, c.text);
      }
      for (const x of labels) left.delete(x.group + x.text);
      const said = []; for (const x of risers) {
        yield;
        if (!inside(x.at)) continue; const text = textOf(x.p, null); if (!text || x.kind === 'drop' || said.some((y) => y.text === text && far(y.at, x.at) * f < Math.max(300 / o.scale, NEAR * k / 3))) continue; said.push({ text, at: x.at });
        if (!beside(x.p, text, x.at, top(x.p.id))) left.set('r' + x.p.id, text);
      }
      for (const x of named) if (x.text && inside(x.at) && !beside(x.p, x.text, x.at, 'd' + x.p.id, (3 + (signs.has(x.p.id) ? 1 : 0)) * k)) left.set('d' + x.p.id, x.text);
      const systems = read.systems.filter((s) => Array.from(own.values()).some((p) => p.system === s.name && (s.name || p.trade !== 'power' || p.role === 'run'))).map((s) => Object.assign({ single: lines.some((l) => l.system === s.name) }, s, looks.get(s.name)));
      return { own, wide, lines, risers: risers.filter((x) => inside(x.at)).map((x) => Object.assign(x, { size: ring(x) })), marks: marks.filter((m) => inside(m.at)), arrows, labels, systems, looks, bare,
        left: Array.from(left.values()), crossed: labels.filter((x) => !clear(x.c, x.size, x.angle)).map((x) => x.text), alike: alike.size, noTrade: say.show === 'all' ? 0 : Array.from(read.parts.values()).filter((p) => !p.trade && (!o.take || o.take(p.id)) && shows(p, o)).length, noSize: say.say.includes('size') ? new Set(runs.concat(risers).filter((r) => !r.p.size).map((r) => r.p.id)).size : 0, heights: say.say.includes('height') && labels.some((x) => !x.to || chains.some((c) => c.text === x.text)) };
    }
    const signed = (v) => (v < 0 ? '−' : '+') + i18n.formatNumber(Math.abs(Math.round(v * 100) / 100), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    /** A leader from a text's box to what it is about. @param {number[]} c @param {number[]} size @param {number[]} q @returns {number[]} */
    const leadOf = (c, size, q) => [Math.min(c[0] + size[0] / 2, Math.max(c[0] - size[0] / 2, q[0])), Math.min(c[1] + size[1] / 2, Math.max(c[1] - size[1] / 2, q[1])), q[0], q[1]];
    /** A system's layer in a CAD file. */
    const layerOf = (name) => 'SYSTEM-' + (name || '0').replace(/[^\p{L}\p{N}_-]+/gu, '_').toUpperCase();
    /** How viz/model-sheets draws a part as seen from above. @param {any} S layout's */
    const styleOf = (S) => (id) => { const p = S.own.get(id); const look = S.looks.get(p.system); return { cls: layerOf(p.system), cut: LINE, seen: p.role === 'part' ? 0.25 : LINE, mark: '', color: look.color, dash: [], material: '', hatch: null }; };
    /** An arrow's three corners on the paper, its middle at c. @param {any} a @param {number[]} c */
    const headOf = (a, c) => [[0.5, 0], [-0.5, 0.32], [-0.5, -0.32]].map(([x, y]) => [c[0] + (x * Math.cos(a.angle) - y * Math.sin(a.angle)) * a.size, c[1] + (x * Math.sin(a.angle) + y * Math.cos(a.angle)) * a.size]);
    /** What is drawn within the plan's edges: the lines, the signs up and down, the symbols and the arrows. @param {any} ctx @param {(p: number[]) => number[]} toMm @param {any} S layout's @param {number} scale */
    function draw(ctx, toMm, S, scale) {
      const o = toMm([0, 0]); const on = (c) => [o[0] + c[0], o[1] + c[1]]; const f = 1000 / scale;
      for (const s of S.systems) {
        const list = S.lines.filter((l) => l.system === s.name); if (!list.length) continue; ctx.layer = layerOf(s.name);
        ctx.setLineDash(s.dash); ctx.lineWidth = LINE; ctx.strokeStyle = s.color; ctx.lineCap = s.dash.length ? 'butt' : 'round'; ctx.beginPath();
        for (const l of list) { const a = toMm(l.a); const b = toMm(l.b); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke(); ctx.lineCap = 'butt'; ctx.setLineDash([]);
      }
      const ink = (name) => (S.looks.get(name) || {}).color || '#000000';
      for (const x of S.risers) { ctx.layer = layerOf(x.p.system); symbols.draw(ctx, x.kind, toMm(x.at), x.size, 0, { color: ink(x.p.system) }); }
      for (const m of S.marks) { ctx.layer = layerOf(m.system); symbols.draw(ctx, m.name, on([m.at[0] * f, -m.at[1] * f]), m.size, m.angle, { color: ink(m.system) }); }
      for (const a of S.arrows) {
        ctx.layer = layerOf(a.system); ctx.fillStyle = ink(a.system); ctx.beginPath(); headOf(a, on(a.c)).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill();
      }
    }
    /** The words over all else. @param {any} ctx @param {(p: number[]) => number[]} toMm @param {any} S @param {any} h viz/plan-sheet's helpers */
    function write(ctx, toMm, S, h) {
      const o = toMm([0, 0]);
      for (const x of S.labels) {
        ctx.layer = 'SYSTEM-TEXT'; const c = [o[0] + x.c[0], o[1] + x.c[1]]; const color = (S.looks.get(x.p.system) || {}).color || '#000000';
        if (x.to) {
          const q = [o[0] + x.to[0], o[1] + x.to[1]]; const from = leadOf(c, x.size, q);
          ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        }
        room.clear(ctx, c, [x.size[0], x.size[1] * 0.92], x.angle);
        ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(x.angle); ctx.fillStyle = color; ctx.font = h.font(h.SIZE.small, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(x.text, 0, 0); ctx.restore();
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /** The words as boxes on the paper, which the drawing's other texts keep clear of: [u, v, left, up, right, down]. @param {any} S @param {number} scale */
    const boxesOf = (S, scale) => S.labels.map((x) => { const cos = Math.abs(Math.cos(x.angle)); const sin = Math.abs(Math.sin(x.angle)); const w = (x.size[0] * cos + x.size[1] * sin) / 2; const h = (x.size[0] * sin + x.size[1] * cos) / 2; return [(x.c[0] * scale) / 1000, (-x.c[1] * scale) / 1000, w, h, w, h]; });
    /** The words as IFC's labels on what they are about. @param {any} S @param {number} scale */
    const labelsOf = (S, scale) => S.labels.map((x) => ({ element: x.p.guid || x.p.id, text: x.text, at: [r3((x.c[0] * scale) / 1000), r3((-x.c[1] * scale) / 1000)] }));

    /**
     * The symbols as the standard's annotations on what they stand for (P-1683): the parts', the ways up and down, the outlets' (`signs`, lines in the model already) and last the flow's
     * arrows, each {element, lines} in the drawing's plane (metres). The pipes themselves are the model's elements and are not drawn again. @param {any} S @param {number} scale @param {Array<{id: any, lines: number[][][]}>} [signs]
     */
    function symbolsOf(S, scale, signs = []) {
      const f = 1000 / scale; const who = (p) => p.guid || p.id; const up = (lines) => lines.map((l) => l.map((q) => [q[0] / f, -q[1] / f])); const mm = (p) => [p[0] * f, -p[1] * f];
      return S.marks.map((m) => ({ element: who(S.own.get(m.id)), lines: up(symbols.linesOf(m.name, mm(m.at), m.size, m.angle)) }))
        .concat(S.risers.map((x) => ({ element: who(x.p), lines: up(symbols.linesOf(x.kind, mm(x.at), x.size, 0)) })), signs.filter((m) => S.own.has(m.id)).map((m) => ({ element: who(S.own.get(m.id)), lines: m.lines })),
          S.arrows.map((a) => { const head = headOf(a, a.c); const ring = head.concat([head[0]]); return { element: who(a.of), lines: up([ring, symbols.hatched(ring, symbols.GAP)]) }; }));
    }

    /** The column's section: each system's line with its name and kind, the symbols on the drawing, and what could not be shown. @param {any} S @param {string[]} [signs] the outlets', switches' and luminaires' signs on the drawing, when its own legend does not name them */
    function sectionsOf(S, signs = []) {
      const line = (s) => ({ key: 'system|' + s.name, alt: t('plan.sheet.mark.line'), text: s.kind ? `${s.name || t('drawing.services.nosystem')} (${kindWord(s.kind)})` : s.name || t('drawing.services.nosystem'),
        draw: (ctx, w, h) => { ctx.setLineDash(s.single ? s.dash : []); ctx.lineWidth = LINE; ctx.strokeStyle = s.color; ctx.beginPath(); for (const y of s.single ? [h / 2] : [h * 0.28, h * 0.72]) { ctx.moveTo(0, y); ctx.lineTo(w, y); } ctx.stroke(); ctx.setLineDash([]); } });
      const used = symbols.NAMES.filter((n) => S.marks.some((m) => m.name === n) || S.risers.some((x) => x.kind === n) || signs.includes(n));
      const some = (list) => { const all = [...new Set(list.filter(Boolean))]; return all.slice(0, MOST_NAMES).join(', ') + (all.length > MOST_NAMES ? ` + ${all.length - MOST_NAMES}` : ''); };
      const lines = [S.left.length ? t('drawing.services.left', { n: S.left.length, names: some(S.left) }) : null, S.alike ? t('drawing.services.alike') : null, S.noSize ? t('drawing.services.nosize', { n: S.noSize }) : null, S.noTrade ? t('drawing.services.notrade', { n: S.noTrade }) : null, S.bare.length ? t('drawing.services.bare', { n: S.bare.length, names: some(S.bare.map((p) => p.name)) }) : null].filter(Boolean);
      return [{ heading: t('drawing.services'), lines: S.own.size ? lines : [t('drawing.services.none')].concat(S.noTrade ? t('drawing.services.notrade', { n: S.noTrade }) : []), items: S.systems.map(line).concat(used.map((n) => ({ key: 'service.' + n, alt: t('plan.sheet.mark.symbol'), text: t(symbols.wordOf(n)), draw: (ctx, w, h) => symbols.draw(ctx, n, [w / 2, h / 2], Math.min(w, h) * 0.95, 0, { color: '#000000' }) }))),
        note: S.heights ? t('drawing.services.height.note') : undefined }];
    }
    /** What a system's kind (IfcDistributionSystemEnum) is called, else as IFC has it. */
    const kindWord = (kind) => (NAMED.has(kind) ? t('model.edit.pipe.system.' + kind) : kind.toLowerCase());
    /** What the drawing has, for the tests. @param {any} S */
    const factsOf = (S) => ({ parts: S.own.size, wide: S.wide.size, lines: S.lines.length, crossed: S.crossed, systems: S.systems.map((s) => s.name), labels: S.labels.map((x) => ({ text: x.text, at: x.c.map(r3), size: x.size.map(r3), angle: r3(x.angle), beside: !!x.to })), arrows: S.arrows.length, symbols: S.marks.map((m) => m.name), risers: S.risers.map((x) => x.kind), left: S.left, noSize: S.noSize, noTrade: S.noTrade });
    return { shows, looksOf, through, joined, clutter, layout, laying, styleOf, draw, write, boxesOf, labelsOf, symbolsOf, sectionsOf, factsOf, kindWord, layerOf };
  });
})();
