// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a section or an elevation says of a building's heights (P-2971): the levels marked beside it, the floors' thickness, how high the
 * doors and windows sit, and the roof's pitch and ridge. Pure: a page's lines and texts go in (data/pdf-lines, data/dxf-file), and every
 * value comes out with what it was read from, whether it was said in words, measured or both, and why it is not sure. Nothing is filled in:
 * a height the drawings do not have is not among the answers. Metres; a page's own y goes up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-heights', ['data/drawing-parts', 'data/page-storeys', 'data/feet-inches'], (parts, pages, feet) => {
    const SECTION = /sektion|section|schnitt|(?<!\p{L})snitt|leikkaus|snið/iu; const ELEVATION = /fasad|facade|façade|elevation|ansicht|julkisivu|útlit|oppriss|opriss/iu;
    /** A level as drawings write it: +2,800, -0.150 or ±0; a sign is needed, for a bare number is a measure. */
    const LEVEL = /(?:^|[\s(:])([+±]|[-−–](?=\s?\d))\s?(\d{1,3}(?:[.,]\d{1,3})?)(?=$|[\s)m])/;
    /** The same with no sign, as Revit writes it at a level's head: metres with three decimals or whole millimetres, and feet and inches (data/feet-inches). Only where a level's name stands by it, and the page's other levels agree. */
    const BARE = /^\s*(\d{1,3}[.,]\d{3}|\d{3,6}|0)\s*$/;
    const PITCH = /(?:^|[^\d.,])(\d{1,2}(?:[.,]\d{1,2})?)\s?(?:°|º|grader\b|degrees\b|grad\b)/i;
    /** What a level's name says it is of; a storey's own is told by data/page-storeys. */
    const NAMES = [
      ['ridge', /(?<!\p{L})(?:tak)?(?:nock|ridge|first|m[øo]ne|rygning|harja|mænir)/iu], ['eaves', /takfot|eaves|traufe|gesims|tagfod|räystäs|þakskegg/iu],
      // The roof as a floor of its own, and what stands round it.
      ['parapet', /krön|sarg|bröstning|parapet|attika|brystning/iu], ['roof', /^\s*(?:ök\s+)?(?:tak(?:plan|nivå|terrass|bjälklag)?|roof(?:\s?(?:plan|level|deck|terrace))?|dach(?:aufsicht|terrasse)?|tag(?:plan|terrasse)?|takterrasse|katto)\s*$/iu],
      ['under', /(?<!\p{L})(?:uk|u\.k\.|underkant|soffit)(?!\p{L})/iu], ['plate', /hammarband|remstycke|wall ?plate/iu], ['ground', /(?<!\p{L})(?:mark|ground|gelände|terr[äæ]n|maanpinta)(?:nivå|level)?(?!\p{L})/iu],
    ];
    /** How far apart two readings of one height may be (m), the tilt of a level line, and the least of what is a door or a window. */
    const SAME = 0.03; const LEVELLED = 0.01; const LEAST = 0.3; const RAD = Math.PI / 180;
    const mm = (v) => Math.round(v * 1000) / 1000 + 0;
    const numberOf = (text) => Number(String(text).replace(',', '.'));
    const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    /** What a plan of the roof is called, and a name as a storey has it. */
    const ROOF_PLAN = /tak(?:plan|terrass)|roof ?(?:plan|terrace|deck|level)|dach(?:aufsicht|draufsicht|terrasse|plan)|tagplan|tagterrasse|takterrasse|kattopiirustus|^\s*(?:tak|roof|dach)\s*$/iu;
    const nice = (/** @type {string} */ v) => { const x = v.trim(); return x === x.toUpperCase() ? x.charAt(0) + x.slice(1).toLowerCase() : x; };
    const median = (list) => { const s = list.slice().sort((a, b) => a - b); return s[s.length >> 1]; };

    /** What a page is by its texts: `section`, `elevation` or ''. The tallest such text decides. @param {Array<{text: string, h: number}>} texts */
    function kindOf(texts) {
      for (const x of (texts || []).slice().sort((a, b) => b.h - a.h)) { if (x.text.length > 200) continue; if (SECTION.test(x.text)) return 'section'; if (ELEVATION.test(x.text)) return 'elevation'; }
      return '';
    }

    /** Whether a text names a level. @param {string} text @param {string[]} known */
    const isLevel = (text, known) => text.length <= 40 && (NAMES.some(([, re]) => /** @type {RegExp} */ (re).test(text)) || !!pages.pageOf([{ text, h: 1 }], [1190, 842], known).name || /(?<!\p{L})(?:level|nivå|niveau|t\.?o\.?|b\.?o\.?|ök|ok)(?!\p{L})/iu.test(text));
    /**
     * The levels a page marks: each with its height, its name and where its line lies. The height of a line on the page is told by what most
     * marks agree on; one that lies elsewhere than it says is told of, not mended.
     * @param {any[]} texts @param {number[][][]} level the page's level lines @param {number} f metres per unit @param {string[]} known the model's storeys' names
     */
    function levelsOf(texts, level, f, known) {
      const found = [];
      /** How far apart two texts stand: straight over each other only the height counts, however long they are. */
      const far = (a, b) => { const w = (y) => y.text.length * 0.3 * (y.h || 1); return Math.hypot(Math.max(0, Math.abs(a.c[0] - b.c[0]) - Math.abs(w(a) - w(b)) - (b.h || 1)), a.c[1] - b.c[1]); };
      for (const x of texts) {
        const inches = feet.mark(x.text); const said = inches ? null : LEVEL.exec(x.text); const bare = said || (inches && (inches.signed || isLevel(inches.rest, known))) ? null : inches ? /** @type {any} */ (inches) : BARE.exec(x.text); const hit = said || inches || bare; if (!hit) continue;
        // One in feet and inches without a sign, 10'-0", is a length unless a level's name stands with it or by it, as a bare number is.
        const z = inches ? inches.z : bare ? (/[.,]/.test(bare[1]) ? numberOf(bare[1]) : Number(bare[1]) / 1000) : (/[-−–]/.test(hit[1]) ? -1 : 1) * numberOf(hit[2]); const h = x.h || 1; const wide = x.text.length * 0.35 * h;
        let name = (bare ? '' : inches ? inches.rest : x.text.slice(0, hit.index) + ' ' + x.text.slice(hit.index + hit[0].length)).replace(/^[\s:()]+|[\s:()]+$/g, '').replace(/(^|\s)m(?=\s|$)/g, '').trim();
        // A name that stands apart, on the same line or the one above.
        if (!name) { const near = texts.filter((y) => y !== x && !LEVEL.test(y.text) && !feet.mark(y.text) && (!bare || isLevel(y.text, known)) && /\p{L}{2}/u.test(y.text) && Math.abs(y.c[1] - x.c[1]) < (bare ? 3 : 1.8) * h && Math.abs(y.c[0] - x.c[0]) < 12 * h).sort((a, b) => (bare ? far(a, x) - far(b, x) : dist(a.c, x.c) - dist(b.c, x.c)))[0]; name = near ? near.text : ''; } if (bare && !name) continue;
        const lines = level.filter((s) => Math.abs(s[0][1] - x.c[1]) < 2.2 * h && Math.min(s[0][0], s[1][0]) < x.c[0] + wide + 4 * h && Math.max(s[0][0], s[1][0]) > x.c[0] - wide - 4 * h).sort((a, b) => dist(b[0], b[1]) - dist(a[0], a[1])).map((s) => s[0][1]);
        const storey = pages.pageOf([{ text: name, h: 1 }], [1190, 842], known); const role = (NAMES.find(([, re]) => /** @type {RegExp} */ (re).test(name)) || [])[0] || (storey.name ? 'storey' : 'other'); if (role === 'roof') storey.name = known.find((k) => ROOF_PLAN.test(k)) || nice(name);
        found.push({ z, name, role: String(role), storey: role === 'storey' || role === 'roof' ? storey.name : '', text: x.text, at: lines.length ? lines : [x.c[1]], drawn: lines.length > 0, ...(bare || (inches && !inches.signed) ? { bare: true } : {}) });
      }
      // The zero most of them agree on: the page's y where the level is 0.
      const votes = found.flatMap((x, i) => x.at.map((y, k) => ({ i, k, zero: y * f - x.z }))); let zero = NaN; let most = 0; let off = Infinity;
      for (const v of votes) {
        // The level's own line is the longest at a mark: the side of its triangle lies as evenly, a little above.
        const near = found.map((_x, i) => Math.min(...votes.filter((w) => w.i === i && Math.abs(w.zero - v.zero) <= SAME).map((w) => Math.abs(w.zero - v.zero) + w.k))).filter(Number.isFinite); const sum = near.reduce((a, b) => a + b, 0);
        if (near.length > most || (near.length === most && sum < off)) { most = near.length; off = sum; zero = v.zero; }
      }
      // One that agrees with none is said by its longest line: a mark's little triangle has a level side too.
      for (const x of found) { const all = x.at.map((y) => y * f - zero - x.z); const d = all.slice().sort((a, b) => Math.abs(a) - Math.abs(b)).find((v) => Math.abs(v) <= SAME) ?? all[0]; Object.assign(x, { off: mm(d), agrees: Math.abs(d) <= SAME }); delete x.at; }
      for (let i = found.length; i--;) if (found[i].bare) { if (!found[i].agrees || most < 2) found.splice(i, 1); else delete found[i].bare; }
      const heights = new Set(found.filter((x) => x.agrees).map((x) => x.z));
      return { levels: found.sort((a, b) => a.z - b.z), zero, sure: heights.size >= 2 };
    }

    /** Lines that touch or cross each other's boxes, as one figure each. @param {any[]} items @param {number} f @param {number} gap metres */
    function figures(items, f, gap) {
      const boxes = items.filter((x) => x.pts && x.pts.length > 1).map((x) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of x.pts) { b[0] = Math.min(b[0], p[0] * f); b[1] = Math.min(b[1], p[1] * f); b[2] = Math.max(b[2], p[0] * f); b[3] = Math.max(b[3], p[1] * f); } return b; });
      const out = /** @type {number[][]} */ ([]);
      for (const b of boxes) {
        let one = b; for (let i = 0; i < out.length;) { const q = out[i]; if (q[0] <= one[2] + gap && q[2] >= one[0] - gap && q[1] <= one[3] + gap && q[3] >= one[1] - gap) { one = [Math.min(q[0], one[0]), Math.min(q[1], one[1]), Math.max(q[2], one[2]), Math.max(q[3], one[3])]; out.splice(i, 1); i = 0; } else i++; }
        out.push(one);
      }
      return out;
    }

    /**
     * One page read. @param {{items: any[]}} source @param {{factor: number, kind: 'section'|'elevation', known?: string[], layers?: Record<string, string>, paper?: number}} o
     *   factor: metres per unit of the page; layers: what the layers are, over what their names say; paper: units per point of paper, for a drawing in natural size
     */
    function read(source, o) {
      const f = o.factor; const roleOf = (name) => (o.layers && name in o.layers ? o.layers[name] : /(^|[^a-zåäö])(tak|roof|dach|katto)/i.test(name) ? 'roof' : parts.guess(name, false));
      // What lies in a block is what its layer says, else what the block's name or its own layer does.
      const roleIn = (x) => { const own = roleOf(x.layer); if (own || !source.inserts) return own; for (let i = x.ins; i >= 0 && source.inserts[i]; i = source.inserts[i].parent) { const by = parts.guess(source.inserts[i].name, true) || roleOf(source.inserts[i].layer); if (by) return by; } return ''; };
      const roles = new Map(); const role = (x) => { const k = x.layer + '\u0000' + (x.ins === undefined ? -1 : x.ins); if (!roles.has(k)) roles.set(k, roleIn(x)); return roles.get(k); };
      const texts = source.items.filter((x) => x.kind === 'text' && x.text && x.text.length <= 200); const segs = [];
      for (const x of source.items) if (x.kind === 'path' || x.kind === 'arc' || x.kind === 'curve') {
        const bent = x.kind !== 'path' || !!(x.curves && x.curves.length); const n = x.pts.length; let run = /** @type {number[][]|null} */ (null);
        const put = () => { if (run) { const [a, b] = run; const l = dist(a, b); if (l * f > 0.05) segs.push({ a, b, l: l * f, bent, role: role(x), dir: Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) }); } run = null; };
        // Pieces that go straight on are one line: a curve drawn straight has many.
        for (let i = 0; i + (x.closed ? 0 : 1) < n; i++) { const a = x.pts[i]; const b = x.pts[(i + 1) % n]; const l = dist(a, b); if (!(l > 0)) continue; if (run) { const k = dist(run[0], run[1]); if (((run[1][0] - run[0][0]) * (b[0] - a[0]) + (run[1][1] - run[0][1]) * (b[1] - a[1])) / (k * l) > 0.999999) { run[1] = b; continue; } put(); } run = [a, b]; } put();
      }
      const flat = segs.filter((s) => s.dir < LEVELLED || Math.PI - s.dir < LEVELLED);
      const marks = levelsOf(texts, flat.map((s) => [s.a, s.b]), f, o.known || []); const up = (y) => y * f - marks.zero; const known = Number.isFinite(marks.zero);
      const storeys = marks.levels.filter((x) => x.role === 'storey' && x.agrees); const decks = storeys.concat(marks.levels.filter((x) => x.role === 'roof' && x.agrees)); const out = { kind: o.kind, levels: marks.levels, sure: marks.sure, floors: /** @type {any[]} */ ([]), covers: /** @type {any[]} */ ([]), openings: /** @type {any[]} */ ([]), roof: /** @type {any} */ (null), grid: pages.gridOf(source, o.paper).filter((x) => Math.abs(x.u[1]) > 0.99).map((x) => ({ tag: x.tag, x: x.c[0] * f })) };

      if (o.kind === 'section' && known) {
        const named = flat.some((s) => s.role === 'slab'); const all = flat.filter((s) => (named ? s.role === 'slab' || s.role === 'roof' : !['grid', 'label', 'roof', 'door', 'window'].includes(s.role)) && s.l >= 0.4).map((s) => ({ roof: s.role === 'roof', z: up(s.a[1]), from: Math.min(s.a[0], s.b[0]) * f, to: Math.max(s.a[0], s.b[0]) * f }));
        // What stands on a flat roof has a roof of its own, at a level above.
        const deck = marks.levels.find((x) => x.role === 'roof' && x.agrees); const covers = deck ? marks.levels.filter((x) => x.role === 'other' && x.agrees && x.z > deck.z + 1.8) : [];
        for (const x of decks.concat(covers)) {
          // A roof has layers of its own, which are no floor of a storey.
          const lines = x.role === 'storey' ? all.filter((s) => !s.roof) : all;
          const top = lines.filter((s) => Math.abs(s.z - x.z) <= SAME && s.to - s.from >= 1.5).sort((a, b) => b.to - b.from - a.to + a.from)[0]; if (!top) continue;
          const under = lines.filter((s) => s.z < x.z - 0.05 && s.z > x.z - 0.8 && Math.min(s.to, top.to) - Math.max(s.from, top.from) >= 0.6 * (top.to - top.from)).map((s) => mm(x.z - s.z)).sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > 0.005); if (!under.length) continue;
          // Several lines under each other are its layers, as long as none is far from the next: the lowest is its underside.
          let i = 0; while (i + 1 < under.length && under[i + 1] - under[i] <= 0.35) i++;
          // The floor drawn in pieces: what lies between two of them is an opening, when there is as thick a floor on both its sides.
          const thick = lines.filter((s) => Math.abs(x.z - s.z - under[i]) <= 0.02); const bits = lines.filter((s) => Math.abs(s.z - x.z) <= SAME && thick.some((y) => Math.min(y.to, s.to) - Math.max(y.from, s.from) >= 0.6 * (s.to - s.from))).sort((a, b) => a.from - b.from); const runs = /** @type {number[][]} */ ([]);
          for (const s of bits) { const last = runs[runs.length - 1]; if (last && s.from <= last[1] + 0.05) last[1] = Math.max(last[1], s.to); else runs.push([s.from, s.to]); }
          const span = runs.length ? [runs[0][0], runs[runs.length - 1][1]] : [top.from, top.to]; const gaps = runs.slice(1).map((r, k) => [mm(runs[k][1]), mm(r[0])]).filter(([a, b]) => b - a >= 0.4);
          const why = [].concat(named ? [] : ['nolayer'], i ? ['layers'] : []); if (covers.includes(x)) out.covers.push({ name: x.name, level: x.z, thickness: under[i], why }); else out.floors.push({ storey: x.storey, level: x.z, thickness: under[i], span: span.map(mm), gaps, lines: i + 1, why });
        }
      }
      if (known && storeys.length) for (const kind of ['window', 'door']) for (const b of figures(source.items.filter((x) => x.kind !== 'text' && role(x) === kind), f, o.kind === 'section' ? 0.35 : 0.01)) {
        const [lo, hi] = [b[1] - marks.zero, b[3] - marks.zero]; const w = b[2] - b[0]; if (hi - lo < LEAST || (o.kind === 'elevation' && w < LEAST) || (o.kind === 'section' && w > 0.7)) continue;
        const own = storeys.filter((x) => x.z <= lo + 0.1).pop(); if (!own) continue;
        const next = storeys.find((x) => x.z > own.z + 0.5); const sill = Math.abs(lo - own.z) < SAME ? 0 : mm(lo - own.z);
        out.openings.push({ kind, storey: own.storey, sill, height: mm(hi - lo), width: o.kind === 'elevation' ? mm(w) : null, x: mm((b[0] + b[2]) / 2), why: [].concat(next && hi > next.z ? ['through'] : [], kind === 'door' && sill ? ['raised'] : []) });
      }
      // An elevation whose pens say nothing of what they draw: its rectangles of a door's or a window's size. A plan's own opening there says which are (match).
      if (o.kind === 'elevation' && known && storeys.length && !source.items.some((x) => ['window', 'door'].includes(role(x)))) {
        const lines = segs.filter((s) => s.role === '' && s.l >= LEAST && s.l <= 6 && Math.min(s.dir, Math.PI - s.dir, Math.abs(s.dir - Math.PI / 2)) < LEVELLED).map((s) => [s.a, s.b].map((p) => [p[0] * f, p[1] * f])); let faces = /** @type {number[][][]} */ ([]);
        try { faces = lines.length > 20000 ? [] : parts.areas(lines, 0.01).inner.map((x) => x.ring); } catch (_err) { /* too crowded to tell */ }
        const boxes = faces.concat(parts.areas ? source.items.filter((x) => x.kind === 'path' && x.closed && x.pts.length === 4 && role(x) === '').map((x) => x.pts.map((p) => [p[0] * f, p[1] * f])) : []).map((r) => { const xs = r.map((p) => p[0]); const ys = r.map((p) => p[1]); const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; return { b, a: (b[2] - b[0]) * (b[3] - b[1]), full: parts.areaOf(r) }; })
          .filter((x) => x.full > 0.98 * x.a && x.b[2] - x.b[0] >= 0.4 && x.b[2] - x.b[0] <= 5 && x.b[3] - x.b[1] >= LEAST && x.b[3] - x.b[1] <= 4).sort((p, q) => q.a - p.a);
        const kept = /** @type {typeof boxes} */ ([]); for (const x of boxes) if (!kept.some((y) => x.b[0] >= y.b[0] - 0.01 && x.b[1] >= y.b[1] - 0.01 && x.b[2] <= y.b[2] + 0.01 && x.b[3] <= y.b[3] + 0.01)) kept.push(x);
        for (const { b } of kept) { const [lo, hi] = [b[1] - marks.zero, b[3] - marks.zero]; const own = storeys.filter((x) => x.z <= lo + 0.1).pop(); if (!own) continue; const sill = Math.abs(lo - own.z) < SAME ? 0 : mm(lo - own.z); const next = storeys.find((x) => x.z > own.z + 0.5); out.openings.push({ kind: sill < 0.1 && hi - lo > 1.8 ? 'door' : 'window', shape: true, storey: own.storey, sill, height: mm(hi - lo), width: mm(b[2] - b[0]), x: mm((b[0] + b[2]) / 2), why: next && hi > next.z ? ['through'] : [] }); }
      }
      // The roof's faces: slanted lines, longest first, and the pitch said in words.
      const slants = segs.filter((s) => ['roof', '', 'wall'].includes(s.role) && !s.bent && s.l >= 1.5).map((s) => ({ s, pitch: Math.min(s.dir, Math.PI - s.dir) / RAD, right: (s.b[0] - s.a[0]) * (s.b[1] - s.a[1]) < 0 })).filter((x) => x.pitch >= 3 && x.pitch <= 75);
      const best = slants.some((x) => x.s.role === 'roof') ? slants.filter((x) => x.s.role === 'roof') : slants; const said = texts.map((x) => ({ x, m: PITCH.exec(x.text) })).filter((y) => y.m && (/tak|roof|dach|katto|lut/i.test(y.x.text) || best.length)).map((y) => ({ pitch: numberOf(/** @type {any} */ (y.m)[1]), text: y.x.text })).filter((y) => y.pitch > 0 && y.pitch < 80);
      if (best.length || said.length) {
        const side = (right) => { const list = best.filter((x) => x.right === right); return list.length ? mm(list.reduce((m, x) => m + x.pitch * x.s.l, 0) / list.reduce((m, x) => m + x.s.l, 0)) : null; };
        const faces = [side(false), side(true)]; const drawn = faces.filter((x) => x !== null); const why = []; const pitch = said.length ? said[0].pitch : drawn.length ? Math.round(/** @type {number} */ (drawn[0]) * 10) / 10 : null;
        if (drawn.some((x) => Math.abs(/** @type {number} */ (x) - /** @type {number} */ (pitch)) > 1) || new Set(said.map((x) => x.pitch)).size > 1) why.push('pitches');
        if (!drawn.length) why.push('saidonly'); if (!said.length) why.push('measured');
        const top = best.length ? Math.max(...best.flatMap((x) => [x.s.a[1], x.s.b[1]])) : NaN; const peak = drawn.length === 2 && known ? mm(up(top)) : null; const ridge = marks.levels.find((x) => x.role === 'ridge'); const eaves = marks.levels.find((x) => x.role === 'eaves');
        if (ridge && peak !== null && Math.abs(ridge.z - peak) > 0.05) why.push('ridges');
        const xs = best.filter((x) => Math.abs(Math.max(x.s.a[1], x.s.b[1]) - top) * f < 0.02).flatMap((x) => [x.s.a[0] * f, x.s.b[0] * f]);
        // How thick the roof is drawn: the least distance between two faces one under the other, the same on both sides.
        const deep = [false, true].map((right) => { const list = best.filter((x) => x.right === right && x.s.role === 'roof').map((x) => { const [a, b] = [x.s.a, x.s.b]; const l = dist(a, b); return { x, d: ((b[0] - a[0]) * a[1] - (b[1] - a[1]) * a[0]) / l * Math.sign(b[0] - a[0]) * f }; }).sort((p, q) => p.d - q.d); return list.length > 1 ? list[list.length - 1].d - list[0].d : 0; });
        const thickness = deep[0] > 0.05 && deep[0] < 1 && Math.abs(deep[0] - deep[1]) < 0.02 ? mm(Math.round(deep[0] * 200) / 200) : null;
        out.roof = { thickness, shape: drawn.length === 2 ? 'gable' : drawn.length ? 'shed' : null, pitch, faces, said: said.map((x) => x.text), ridge: ridge ? ridge.z : peak, ridgeSaid: !!ridge, ridgeDrawn: peak, eaves: eaves ? eaves.z : null, span: xs.length ? [mm(Math.min(...xs)), mm(Math.max(...xs))] : null, why };
      } else { const ridge = marks.levels.find((x) => x.role === 'ridge'); const eaves = marks.levels.find((x) => x.role === 'eaves'); if (ridge || eaves) out.roof = { thickness: null, shape: null, pitch: null, faces: [null, null], said: [], ridge: ridge ? ridge.z : null, ridgeSaid: !!ridge, ridgeDrawn: null, eaves: eaves ? eaves.z : null, span: null, why: ['nopitch'] }; }
      return out;
    }

    /**
     * Which way an elevation or a section looks, by the grid lines it shares with the plan: the way its x goes in the plan and where its
     * x = 0 lies on it. Null when it shares fewer than two, or they do not agree.
     * @param {Array<{tag: string, x: number}>} grid the page's upright lines @param {Array<{tag: string, u: number[], c: number[]}>} axes the plan's (data/page-storeys `axesOf`)
     * @returns {{r: number[], at: number, out: number[]}|null} r: the plan's direction to the right on the page; a point p lies at r · p - at; out: toward the one who looks
     */
    function facing(grid, axes) {
      const met = grid.flatMap((x) => { const a = axes.find((y) => y.tag === x.tag); return a ? [{ x: x.x, u: a.u, c: a.c }] : []; }); if (met.length < 2) return null;
      const u = met[0].u; if (met.some((y) => Math.abs(y.u[0] * u[1] - y.u[1] * u[0]) > 0.01)) return null;
      for (const r of [[u[1], -u[0]], [-u[1], u[0]]]) {
        const at = met.map((y) => r[0] * y.c[0] + r[1] * y.c[1] - y.x); if (Math.max(...at) - Math.min(...at) > 0.1 || Math.max(...met.map((y) => y.x)) - Math.min(...met.map((y) => y.x)) < 0.5) continue;
        return { r, at: median(at), out: [r[1] + 0, -r[0] + 0] };
      }
      return null;
    }

    /**
     * The heights the finds of a plan get from the pages read: each door and window by its place along the elevation of its own side and its
     * width. What no elevation shows gets none, and is told of. @param {any} finds data/drawing-parts `recognise` @param {Array<{read: any, look: any, from: any}>} seen @param {string} storey
     * @returns {{by: Map<string, {sill: number, height: number, from: any, why: string[]}>, missing: string[]}}
     */
    function match(finds, seen, storey) {
      const by = new Map(); const missing = []; const pts = finds.walls.filter((w) => !w.off).flatMap((w) => [w.start, w.end]);
      for (const x of finds.openings) {
        if (x.exists || (x.kind !== 'door' && x.kind !== 'window')) continue;
        const w = finds.walls.find((y) => y.id === (x.wall && x.wall.find)); if (!w) { missing.push(x.id); continue; }
        const l = dist(w.start, w.end) || 1; const n = [-(w.end[1] - w.start[1]) / l, (w.end[0] - w.start[0]) / l]; const hits = [];
        for (const { read: page, look, from } of seen) {
          if (page.kind !== 'elevation' || !look || Math.abs(n[0] * look.out[0] + n[1] * look.out[1]) < 0.99) continue;
          // Only the wall that no other stands outside of is what one sees.
          const deep = look.out[0] * w.start[0] + look.out[1] * w.start[1]; if (pts.some((p) => look.out[0] * p[0] + look.out[1] * p[1] > deep + 0.1)) continue;
          const mid = (x.pts[0][0] + x.pts[1][0]) / 2 * look.r[0] + (x.pts[0][1] + x.pts[1][1]) / 2 * look.r[1] - look.at;
          for (const y of page.openings) if ((y.kind === x.kind || y.shape) && y.storey.toLowerCase() === String(storey).toLowerCase() && Math.abs(y.x - mid) <= 0.15 && Math.abs(/** @type {number} */ (y.width) - x.width) <= 0.2) hits.push({ y, from, off: Math.abs(y.x - mid), why: [].concat(y.why, page.sure ? [] : ['levels']) });
        }
        const best = hits.sort((a, b) => a.off - b.off)[0]; if (!best) { missing.push(x.id); continue; }
        by.set(x.id, { sill: best.y.sill, height: best.y.height, from: best.from, why: best.why });
      }
      return { by, missing };
    }

    /**
     * What several pages say together: the storeys with their levels, the floors, and the roof, each once with every page it was read from. Where
     * two pages say different things both are kept in `differs` and the value is not sure. @param {Array<{read: any, from: any}>} seen
     */
    function together(seen) {
      let deck = /** @type {any} */ (null); let crown = /** @type {any} */ (null); const over = []; const covers = new Map();
      const storeys = new Map(); const floors = new Map(); let roof = /** @type {any} */ (null);
      const put = (map, key, value, field, more, from, why) => {
        const own = map.get(key); if (!own) { map.set(key, Object.assign({}, more, { [field]: value, from: [from], why: why.slice(), differs: [] })); return; }
        own.from.push(from); if (Math.abs(own[field] - value) > SAME) { own.differs.push(value); if (!own.why.includes('differs')) own.why.push('differs'); } else if (own.why.length > why.length) own.why = why.slice();
      };
      for (const { read: page, from } of seen) {
        for (const x of page.levels) if (x.role === 'storey') put(storeys, x.storey.toLowerCase(), x.z, 'level', { name: x.storey }, from, [].concat(x.agrees ? [] : ['misdrawn'], page.sure ? [] : ['levels']));
        for (const x of page.levels) if (x.role === 'roof' && x.agrees) { if (!deck) deck = { name: x.storey, level: x.z, from: [from], why: page.sure ? [] : ['levels'], differs: [] }; else { deck.from.push(from); if (Math.abs(deck.level - x.z) > SAME) { deck.differs.push(x.z); if (!deck.why.includes('differs')) deck.why.push('differs'); } } } else if (x.role === 'parapet' && x.agrees && !crown) crown = { level: x.z, from }; else if (x.role === 'other' && x.agrees && !over.some((y) => Math.abs(y.level - x.z) <= SAME)) over.push({ name: x.name, level: x.z, from });
        for (const x of page.floors) put(floors, x.storey.toLowerCase(), x.thickness, 'thickness', { storey: x.storey, level: x.level }, from, x.why.concat(page.sure ? [] : ['levels']));
        for (const x of page.covers || []) put(covers, String(Math.round(x.level * 20)), x.thickness, 'thickness', { name: x.name, level: x.level }, from, x.why.concat(page.sure ? [] : ['levels']));
        if (page.roof) { const better = !roof || (page.roof.pitch !== null && roof.pitch === null) || (page.kind === 'section' && roof.kind !== 'section' && page.roof.pitch !== null); const was = roof; if (better) roof = Object.assign({}, page.roof, { kind: page.kind, from: [from] }); for (const k of ['ridge', 'eaves']) if (was && roof[k] === null) roof[k] = was[k]; if (was) { roof.from = was.from.concat(better ? [from] : [from]); for (const k of ['pitch', 'ridge', 'eaves']) { const [a, b] = [better ? was[k] : roof[k], page.roof[k]]; if (a !== null && b !== null && Math.abs(a - b) > (k === 'pitch' ? 1 : 0.05) && !roof.why.includes('differs')) roof.why = roof.why.concat('differs'); } } }
      }
      // Two pages with one floor as thick have it right, whatever its lines are called.
      for (const x of Array.from(floors.values()).concat(Array.from(covers.values()))) if (x.from.length > 1 && !x.differs.length) x.why = x.why.filter((/** @type {string} */ w) => w !== 'nolayer');
      const list = Array.from(storeys.values()).sort((a, b) => a.level - b.level);
      return { storeys: list, floors: Array.from(floors.values()).sort((a, b) => a.level - b.level), roof, deck, crown, covers: Array.from(covers.values()), others: over.sort((a, b) => a.level - b.level) };
    }
    return { ROOF_PLAN, kindOf, read, facing, match, together, SAME };
  });
})();
