// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Building parts out of a drawing's lines (P-448): parallel lines as walls with their thickness, closed outlines as slabs, spaces
 * and columns, axes with their labels as a grid, and blocks (or loose symbols) of doors and windows as openings in the walls.
 *
 * `dataspatiumDrawingParts` is the recognition: a standalone function without outer references that gives pure functions, so that
 * the same code runs in the DXF worker (data/dxf `createWorker`), which holds the drawing, and on the main thread in the tests. It
 * reads the drawing data/dxf's worker makes (`partsOf`: items with their layer, block and points in the drawing's units after the
 * block transforms), puts it in the storey's plane in metres by the underlay's placement, and answers finds. Every find says whether
 * it is sure (`sure`) and why not (`why`, codes the panel puts in words); what it could not use is counted in `left`, never guessed.
 * Windows drawn as lines in a gap and curved walls are data/drawing-shapes' part of it, handed in as `shapesOf`,
 * and what shows of walls below the cut is data/drawing-low-walls', handed in as `lowOf`;
 * stairs are data/drawing-stairs', handed in as `stairsOf`.
 * Near things are found through a spatial index (`grid`), never by comparing all pairs.
 *
 * A page of a PDF document (data/pdf-lines) or a scanned drawing (data/scan-lines) comes as the same drawing, with `mixed` (its layers
 * are pens and say little, so what lies in a doorway is told from the walls by the swing) and `grain`, how exact its points are, which
 * is added to the tolerances (P-429). For a DXF drawing both are left out, and nothing is changed.
 *
 * `open(source)` gives a session on a drawing in a worker of its own: its layers and blocks with a proposal of what each is, the finds
 * for a choice, and the lines at a point or in a box. `steps(finds, options)` turns the finds a person kept into steps of the change
 * set, in the operations the core has; nothing here writes to the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumDrawingParts(/** @type {any} */ shapesOf, /** @type {any} */ lowOf, /** @type {any} */ stairsOf) {
    'use strict';
    const low = lowOf();
    const RAD = Math.PI / 180;
    /** What a layer or the lines chosen can become, and what a block can. */
    const ROLES = ['wall', 'slab', 'space', 'column', 'grid', 'door', 'window', 'stair', 'label'];
    const BLOCK_ROLES = ['door', 'window', 'column', 'stair'];
    /** The measures, in metres: how thin and thick a wall is, how large a gap a door or a window leaves, and how exact lines are. */
    const DEFAULTS = {
      minThickness: 0.04, maxThickness: 0.5, minWall: 0.15,
      /** Two lines are one when they lie this near each other across, and this near along (a broken line, a line drawn in pieces). */
      off: 0.005, join: 0.05,
      /** The longest gap in a wall that can be an opening, and the shortest. */
      maxGap: 3, minGap: 0.3,
      /** The largest gap an outline is closed over, and what of it needs no question. */
      outlineGap: 0.1, exact: 0.005,
      minArea: 1, maxColumn: 1.5, minColumn: 0.05,
    };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const mm = (v) => Math.round(v * 1000) / 1000;
    const pt = (p) => [mm(p[0]), mm(p[1])];
    const cross = (ax, ay, bx, by) => ax * by - ay * bx;

    /** At most this many neighbours are looked at for one answer, crossings kept, and lines that end in one point; past the first two the drawing is refused ('crowded'). */
    const MOST_LOOKS = 4e7; const MOST_CROSSINGS = 1e6; const MOST_ENDS = 64;
    let looks = 0;
    /** A spatial index of squares: boxes and segments put in, and the ids near a box or a segment read out, each once. */
    function grid(cell) {
      const cells = new Map(); let stamp = 0; const seen = [];
      const walk = (x0, y0, x1, y1, fn) => {
        const i1 = Math.floor(x1 / cell); const j1 = Math.floor(y1 / cell);
        for (let i = Math.floor(x0 / cell); i <= i1; i++) for (let j = Math.floor(y0 / cell); j <= j1; j++) fn(i * 67108864 + j);
      };
      /** A long slanted segment goes piece by piece, so that it does not fill its whole box. */
      const along = (a, b, reach, fn) => {
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / cell));
        const straight = Math.abs(b[0] - a[0]) < cell || Math.abs(b[1] - a[1]) < cell;
        const m = straight ? 1 : n;
        for (let k = 0; k < m; k++) {
          const p = [a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]; const q = [a[0] + (b[0] - a[0]) * (k + 1) / m, a[1] + (b[1] - a[1]) * (k + 1) / m];
          walk(Math.min(p[0], q[0]) - reach, Math.min(p[1], q[1]) - reach, Math.max(p[0], q[0]) + reach, Math.max(p[1], q[1]) + reach, fn);
        }
      };
      const put = (id) => (key) => { const c = cells.get(key); if (!c) cells.set(key, [id]); else if (c[c.length - 1] !== id) c.push(id); };
      const read = (out) => (key) => { const c = cells.get(key); if (!c) return; looks += c.length; if (looks > MOST_LOOKS) throw new Error('crowded'); for (const id of c) if (seen[id] !== stamp) { seen[id] = stamp; out.push(id); } };
      return {
        add: (id, a, b) => along(a, b, 0, put(id)),
        near: (a, b, reach) => { stamp++; const out = []; along(a, b, reach, read(out)); return out; },
      };
    }
    /** A cell for things spread over a box: a metre, or more on a drawing so wide that a metre would make too many. */
    function cellFor(points) {
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (const p of points) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      return Math.max(1, Math.max(x1 - x0, y1 - y0) / 4000 || 1);
    }
    function groups(n) {
      const parent = Array.from({ length: n }, (_, i) => i);
      const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
      return { find, join: (a, b) => { const x = find(a); const y = find(b); if (x !== y) parent[y] = x; },
        lists: () => { const out = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!out.has(r)) out.set(r, []); out.get(r).push(i); } return Array.from(out.values()); } };
    }

    const shapes = shapesOf({ grid, cellFor, runsOf }); const stairs = stairsOf({ runsOf });

    // ---- outlines
    const areaOf = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    function centreOf(r) {
      let a = 0; let x = 0; let y = 0; const o = r[0];
      for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; const c = cross(p[0] - o[0], p[1] - o[1], q[0] - o[0], q[1] - o[1]); a += c; x += (p[0] + q[0] - 2 * o[0]) * c; y += (p[1] + q[1] - 2 * o[1]) * c; }
      return Math.abs(a) < 1e-12 ? o.slice() : [o[0] + x / (3 * a), o[1] + y / (3 * a)];
    }
    function inside(r, p) {
      let is = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) is = !is;
      }
      return is;
    }
    /** A point well inside an outline: its centre of area when that lies inside, else the middle of its widest run at some heights. */
    function pointIn(r) {
      const c = centreOf(r);
      const ys = r.map((p) => p[1]); const lo = Math.min(...ys); const hi = Math.max(...ys);
      let best = null; let wide = 0;
      for (let k = 1; k < 12; k++) {
        const y = lo + (hi - lo) * (k / 12 + 0.0007); const xs = [];
        for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1])); }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > wide) { wide = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, y]; }
      }
      return inside(r, c) ? c : best || c;
    }
    /** An outline without doubled corners and corners on a straight side (within `tol`). */
    function tidyRing(pts, tol) {
      let r = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1e-6);
      if (r.length > 1 && dist(r[0], r[r.length - 1]) <= Math.max(1e-6, tol)) r = r.slice(0, -1);
      for (let changed = true; changed && r.length > 3;) {
        changed = false;
        for (let i = 0; i < r.length && r.length > 3; i++) {
          const a = r[(i + r.length - 1) % r.length]; const b = r[i]; const c = r[(i + 1) % r.length]; const l = dist(a, c);
          const off = l < 1e-9 ? dist(a, b) : Math.abs(cross(c[0] - a[0], c[1] - a[1], b[0] - a[0], b[1] - a[1])) / l;
          if (off <= tol) { r.splice(i, 1); changed = true; }
        }
      }
      return r;
    }
    /** Whether an outline's sides cross each other. */
    function crossed(r) {
      const n = r.length;
      if (n > 400) return false;
      const side = (a, b, c) => cross(b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]);
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const a = r[i]; const b = r[i + 1]; const c = r[j]; const d = r[(j + 1) % n];
        if (side(a, b, c) * side(a, b, d) < -1e-12 && side(c, d, a) * side(c, d, b) < -1e-12) return true;
      }
      return false;
    }
    /**
     * The outlines loose lines make: the lines cut where they cross or meet, their ends put together over a gap up to `tol`, dead ends
     * taken off, and the areas between them walked round. `inner` are the smallest areas, `outer` each figure's outside; `gap` is the
     * widest gap closed on the way.
     * @param {Array<number[][]>} segs @param {number} tol @returns {{inner: Array<{ring: number[][], gap: number}>, outer: Array<{ring: number[][], gap: number}>}}
     */
    function areas(segs, tol) {
      const out = { inner: [], outer: [] };
      if (segs.length < 3) return out;
      const cell = cellFor(segs.flat());
      const index = grid(cell);
      segs.forEach((s, i) => index.add(i, s[0], s[1]));
      const cuts = segs.map((s) => [{ k: 0, p: s[0] }, { k: 1, p: s[1] }]); let crossings = 0;
      for (let i = 0; i < segs.length; i++) {
        const [a, b] = segs[i]; const la = dist(a, b);
        for (const j of index.near(a, b, tol)) {
          if (j <= i) continue;
          const [c, d] = segs[j]; const lc = dist(c, d);
          const den = cross(b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]);
          if (Math.abs(den) < 1e-3 * la * lc) continue;
          const k = cross(c[0] - a[0], c[1] - a[1], d[0] - c[0], d[1] - c[1]) / den; const m = cross(c[0] - a[0], c[1] - a[1], b[0] - a[0], b[1] - a[1]) / den;
          const ea = tol / la; const ec = tol / lc;
          if (k < -ea || k > 1 + ea || m < -ec || m > 1 + ec) continue;
          const p = [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
          const gap = Math.max(k < 0 ? -k * la : k > 1 ? (k - 1) * la : 0, m < 0 ? -m * lc : m > 1 ? (m - 1) * lc : 0);
          if (++crossings > MOST_CROSSINGS) throw new Error('crowded');
          cuts[i].push({ k, p, gap }); cuts[j].push({ k: m, p, gap });
        }
      }
      // The nodes: points within a millimetre are one; the ends still loose then find each other over the gap.
      const nodes = []; const nodeGap = []; const at = grid(cell);
      const nodeOf = (p, gap, reach) => {
        let best = -1; let d = reach;
        for (const n of at.near(p, p, reach)) { const e = dist(nodes[n], p); if (e <= d) { d = e; best = n; } }
        if (best < 0) { best = nodes.length; nodes.push(p); nodeGap.push(0); at.add(best, p, p); }
        nodeGap[best] = Math.max(nodeGap[best], gap || 0);
        return best;
      };
      let edges = new Map(); const link = (n, m) => { if (n !== m) edges.set(Math.min(n, m) * 67108864 + Math.max(n, m), [n, m]); };
      cuts.forEach((list) => {
        list.sort((x, y) => x.k - y.k);
        // An end that reaches a crossing just before or past it is that crossing.
        const kept = list.filter((x) => !(x.gap === undefined && list.some((y) => y !== x && y.gap !== undefined && dist(x.p, y.p) <= tol)));
        for (let i = 0; i + 1 < kept.length; i++) link(nodeOf(kept[i].p, kept[i].gap, 0.001), nodeOf(kept[i + 1].p, kept[i + 1].gap, 0.001));
      });
      const degree = () => { const n = nodes.map(() => 0); for (const [a, b] of edges.values()) { n[a]++; n[b]++; } return n; };
      const deg = degree(); const loose = []; deg.forEach((n, i) => { if (n === 1) loose.push(i); });
      const ends = grid(cell); loose.forEach((n) => ends.add(n, nodes[n], nodes[n]));
      const pairs = [];
      for (const n of loose) for (const m of ends.near(nodes[n], nodes[n], tol)) if (m > n && dist(nodes[n], nodes[m]) <= tol) pairs.push([dist(nodes[n], nodes[m]), n, m]);
      pairs.sort((x, y) => x[0] - y[0]);
      const taken = new Set();
      for (const [d, n, m] of pairs) { if (taken.has(n) || taken.has(m)) continue; taken.add(n); taken.add(m); link(n, m); nodeGap[n] = Math.max(nodeGap[n], d); }
      // Dead ends off, until only what closes is left.
      for (let again = true; again;) { again = false; const dg = degree(); for (const [key, [a, b]] of edges) if (dg[a] === 1 || dg[b] === 1) { edges.delete(key); dg[a]--; dg[b]--; again = true; } }
      const star = nodes.map(() => /** @type {number[]} */ ([]));
      for (const [a, b] of edges.values()) { star[a].push(b); star[b].push(a); }
      star.forEach((list, n) => list.sort((x, y) => Math.atan2(nodes[x][1] - nodes[n][1], nodes[x][0] - nodes[n][0]) - Math.atan2(nodes[y][1] - nodes[n][1], nodes[y][0] - nodes[n][0])));
      const walked = new Set();
      for (const [a0, b0] of edges.values()) for (const [a, b] of [[a0, b0], [b0, a0]]) {
        if (walked.has(a * 67108864 + b)) continue;
        const ring = []; let u = a; let v = b; let gap = 0;
        while (!walked.has(u * 67108864 + v) && ring.length < 100000) {
          walked.add(u * 67108864 + v); ring.push(nodes[u]); gap = Math.max(gap, nodeGap[u]);
          const s = star[v]; const w = s[(s.indexOf(u) + s.length - 1) % s.length]; u = v; v = w;
        }
        const area = areaOf(ring);
        if (area > 1e-6) out.inner.push({ ring, gap }); else if (area < -1e-6) out.outer.push({ ring: ring.reverse(), gap });
      }
      return out;
    }

    // ---- what the drawing holds, and what each layer and block seems to be
    /** Words in a layer's or a block's name, in the languages of the app and in English and German, as the CAD manuals write them. */
    const WORDS = [
      ['label', /rumstext|rumsn(r|umm|amn)|room.?(name|no|num|tag|text)|r[aå]umtext|rumnavn|romnavn|huonenro/],
      ['grid', /stomlin|modullin|raster(?!bild)|\bmodul|(^|[^a-z])(grid|axis|axes|akse|akselin|achse|achsen|s-grid|a-grid)/],
      ['door', /d[öo]rr|\bdoor|(^|[^a-z]|ifc)door|d[øo]r(er|e)?([^a-z]|$)|(^|[^a-zåäö])ovi|t[uü]er|tür|(^|[^a-z])dr([^a-z]|$)/],
      ['window', /f[öo]nster|window|glaz|vindu|vindue|ikkuna|fenster|gluggi|(^|[^a-z])(wdw|win)([^a-z]|$)/],
      ['stair', /trapp|stair|(^|[^a-z])strs([^a-z]|$)|treppe|porras|portaat|stig[ia]|þrep/],
      ['wall', /v[äa]gg|(^|[^a-z]|ifc)wall|vegg|v[æa]eg|v[æ]g|sein[äa]|(^|[^a-z])wand|w[äa]nde/],
      ['column', /pelare|column|(^|[^a-z])(cols?|columns)([^a-z]|$)|s[øo]yle|s[öo]jle|pilari|st[üu]tze/],
      ['space', /(^|[^a-z])rum(syta|sgr|skont|s?area)?([^a-z]|$)|rumsyta|room|space|(^|[^a-z])area([^a-z]|$)|(^|[^a-z])rom([^a-z]|$)|huone|raumfl/],
      ['slab', /bj[äa]lklag|slab|(^|[^a-z])(flor|floor)([^a-z]|$)|platta|d[æa]kke|(^|[^a-z])dekke|laatta|(^|[^a-z])decke/],
    ];
    /** What a name says a layer or a block is, or ''. A dimension, a text or a furniture layer of the same thing is not it. */
    function guess(name, block) {
      const n = String(name || '').toLowerCase();
      // What the app's own DXF draws of a class beside its cut: seen below it, hidden, above it, the lines between its layers, and its cut in a section.
      if (!block && /-(seen|hidden|above|layers|section)$/.test(n)) return '';
      if (!block && /(^|[^a-z])(dim|dims|m[åa]tt|iden|hatch|patt|skraff)/.test(n)) return '';
      if (/r[äa]cke|rekk|rail|hral|gel[äa]nder|handlist/.test(n)) return '';
      // Revit's own families, whose names say the kind of door or window and not that it is one.
      if (block && /(single|double)[- ]?(flush|panel|glass)/.test(n)) return 'door'; if (block && /(^|[^a-z])(fixed|casement|awning|hopper)([^a-z]|$)/.test(n)) return 'window';
      for (const [role, re] of WORDS) if (/** @type {RegExp} */ (re).test(n)) return !block || BLOCK_ROLES.includes(String(role)) ? String(role) : '';
      // A layer of nothing but text by its name has the rooms' names; what is written elsewhere than in a room names none.
      if (!block && /(^|[^a-zåäö])(texte?r?|texts|txt)([^a-zåäö]|$)/.test(n)) return 'label';
      return '';
    }
    /** A block's geometry in its own size (metres, after its scale): the box of its lines and whether it has a door's swing. */
    function insertFacts(drawing, ins, factor) {
      const m = ins.m; const lx = Math.hypot(m[0], m[1]) || 1; const ux = [m[0] / lx, m[1] / lx];
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let swing = false;
      for (const i of ins.items) {
        const it = drawing.items[i];
        if (it.kind === 'arc' && isSwing(it, factor)) swing = true;
        if (it.kind === 'text') continue;
        for (const p of it.pts || []) { const u = p[0] * ux[0] + p[1] * ux[1]; const v = p[1] * ux[0] - p[0] * ux[1]; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
      }
      return { size: x1 >= x0 ? [(x1 - x0) * factor, (y1 - y0) * factor] : null, swing };
    }
    /** A door's swing: an arc of a quarter turn or so with a leaf's radius. */
    const isSwing = (it, factor) => { const r = it.r * factor; return r >= 0.35 && r <= 2.5 && it.sweep >= 25 * RAD && it.sweep <= 185 * RAD; };
    /**
     * The drawing's layers and blocks with what they hold and what their names (and a block's swing) say they are. The box of a block
     * is the first insert's. @param {any} drawing @param {number} [factor] metres per drawing unit
     */
    function summarise(drawing, factor = 1) {
      const layers = new Map(); const blocks = new Map();
      const layer = (name) => { if (!layers.has(name)) layers.set(name, { name, lines: 0, closed: 0, texts: 0, blocks: 0, guess: guess(name, false) }); return layers.get(name); };
      for (const it of drawing.items) {
        if (it.ins >= 0 && it.kind !== 'text') { const top = drawing.inserts[it.ins]; if (top.layer !== it.layer) { layer(it.layer).lines++; continue; } }
        const l = layer(it.layer);
        if (it.kind === 'text') l.texts++; else if (it.closed) l.closed++; else l.lines++;
      }
      for (const ins of drawing.inserts) {
        layer(ins.layer).blocks++;
        if (!blocks.has(ins.name)) { const f = insertFacts(drawing, ins, factor); blocks.set(ins.name, { name: ins.name, count: 0, layer: ins.layer, size: f.size, swing: f.swing, guess: guess(ins.name, true) || (f.swing ? 'door' : '') }); }
        blocks.get(ins.name).count++;
      }
      // The app's own plan draws floors as seen, below the cut: a slab that it cuts is a roof.
      if (drawing.said && drawing.said.length) for (const l of layers.values()) if (l.name === 'IfcSlab') l.guess = '';
      if (drawing.mixed) proposed(drawing, layers, factor);
      return { layers: Array.from(layers.values()).sort((a, b) => a.name.localeCompare(b.name)), blocks: Array.from(blocks.values()).sort((a, b) => b.count - a.count), units: drawing.units };
    }

    /**
     * What the pens of a page seem to draw, where no layer's name says it: the arcs of a door's size are doors, the texts name the
     * rooms, and the pens whose lines pair up to the most wall are the walls. A proposal, which the person sees and changes.
     */
    function proposed(drawing, layers, factor) {
      const swings = new Map(); const segs = new Map();
      // Swings the picture's reading has found by their leaves (data/scan-swings) say which pen draws the doors; the bows of the others are fittings and signs.
      const sure = drawing.items.some((it) => it.swing);
      for (const it of drawing.items) {
        const l = layers.get(it.layer); if (!l || l.guess) continue;
        if (it.kind === 'text') continue;
        if (it.kind === 'arc') { if (isSwing(it, factor) && (!sure || it.swing)) swings.set(it.layer, (swings.get(it.layer) || 0) + 1); continue; }
        if (it.kind !== 'path') continue;
        if (!segs.has(it.layer)) segs.set(it.layer, []);
        const list = segs.get(it.layer); const n = it.pts.length; const p = it.pts.map((x) => [x[0] * factor, x[1] * factor]);
        for (let i = 0; i + 1 < n; i++) list.push([p[i], p[i + 1]]);
        if (it.closed && n > 2) list.push([p[n - 1], p[0]]);
      }
      for (const l of layers.values()) if (!l.guess && l.texts && !l.lines && !l.closed) l.guess = 'label';
      const known = Array.from(layers.values()).map((l) => l.guess);
      if (!known.includes('door')) for (const [name, n] of swings) if (n >= 0.3 * layers.get(name).lines) layers.get(name).guess = 'door';
      if (known.includes('wall')) return;
      const grain = Math.min(0.015, (Number(drawing.grain) || 0) * factor); const o = Object.assign({}, DEFAULTS, { grain, off: DEFAULTS.off + grain, photo: !!drawing.photo });
      const scores = [];
      for (const [name, list] of segs) {
        if (list.length > 200000 || layers.get(name).guess) continue;
        looks = 0;
        // A pen that draws a pattern pairs with itself all over: what lies in many pairs beside each other is no wall.
        try { const got = wallsOf(list, o); const long = got.pieces.filter((p) => dist(p.a, p.b) >= 0.8 && dist(p.a, p.b) >= 2 * p.t); const sum = long.reduce((m, p) => m + dist(p.a, p.b), 0); const drawn = got.runs.reduce((m, r) => m + r.l, 0); scores.push({ name, sum: sum * Math.min(1, 2 * sum / (drawn || 1)) }); } catch (_err) { /* too crowded to be walls */ }
      }
      looks = 0;
      const most = scores.reduce((m, x) => Math.max(m, x.sum), 0);
      if (most >= 2) for (const x of scores) if (x.sum >= 0.5 * most) layers.get(x.name).guess = 'wall';
    }

    // ---- walls
    /** Straight pieces put together: lines on one line, drawn double, in pieces or broken, become one run with what of it is drawn. */
    function runsOf(segs, o, join) {
      const list = segs.filter((s) => dist(s[0], s[1]) > 1e-4);
      if (!list.length) return [];
      const index = grid(cellFor(list.flat()));
      const u = list.map((s) => { const l = dist(s[0], s[1]); return { l, x: (s[1][0] - s[0][0]) / l, y: (s[1][1] - s[0][1]) / l }; });
      list.forEach((s, i) => index.add(i, s[0], s[1]));
      const same = groups(list.length);
      for (let i = 0; i < list.length; i++) {
        for (const j of index.near(list[i][0], list[i][1], join + o.off)) {
          if (j <= i || same.find(i) === same.find(j)) continue;
          const [p, q] = u[i].l >= u[j].l ? [i, j] : [j, i];
          if (Math.abs(cross(u[p].x, u[p].y, u[q].x, u[q].y)) > Math.max(0.005, Math.min(0.06, o.off / u[q].l))) continue;
          const a = list[p][0]; const w = list[q].map((e) => [(e[0] - a[0]) * u[p].x + (e[1] - a[1]) * u[p].y, cross(u[p].x, u[p].y, e[0] - a[0], e[1] - a[1])]);
          if (Math.abs(w[0][1]) > o.off || Math.abs(w[1][1]) > o.off) continue;
          if (Math.min(w[0][0], w[1][0]) > u[p].l + join || Math.max(w[0][0], w[1][0]) < -join) continue;
          same.join(p, q);
        }
      }
      return same.lists().map((ids) => {
        const long = ids.reduce((m, i) => (u[i].l > u[m].l ? i : m), ids[0]);
        let ax = list[long][0]; let ux = [u[long].x, u[long].y];
        const ends = ids.flatMap((i) => list[i]);
        const t = ends.map((e) => (e[0] - ax[0]) * ux[0] + (e[1] - ax[1]) * ux[1]);
        // Many short dashes: the direction is that between the ends furthest apart.
        const lo = t.indexOf(Math.min(...t)); const hi = t.indexOf(Math.max(...t));
        const span = dist(ends[lo], ends[hi]);
        if (span > 1.5 * u[long].l) { ax = ends[lo]; ux = [(ends[hi][0] - ax[0]) / span, (ends[hi][1] - ax[1]) / span]; }
        const along = (e) => (e[0] - ax[0]) * ux[0] + (e[1] - ax[1]) * ux[1];
        const parts = ids.map((i) => { const x = along(list[i][0]); const y = along(list[i][1]); return x < y ? [x, y] : [y, x]; }).sort((x, y) => x[0] - y[0]);
        let drawn = 0; let end = -Infinity; for (const [x, y] of parts) { drawn += Math.max(0, y - Math.max(x, end)); end = Math.max(end, y); }
        const from = parts[0][0]; const a = [ax[0] + ux[0] * from, ax[1] + ux[1] * from]; const l = end - from;
        return { a, b: [a[0] + ux[0] * l, a[1] + ux[1] * l], u: ux, l, drawn: l > 0 ? Math.min(1, drawn / l) : 1, n: ids.length };
      });
    }
    /** What is left of an interval when others are taken out of it. */
    function without(interval, taken) {
      let list = [interval];
      for (const [a, b] of taken) list = list.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q - p > 1e-6)));
      return list;
    }
    /**
     * The walls between parallel lines: each pair of faces gives the axis and the thickness. The commonest distances in the drawing
     * win where a line could pair with two others; several lines within a wall that begin and end together are its layers, and its
     * outer lines the faces. Pieces on one line become one wall where only one face is broken (a wall that meets it) or where both
     * are and something fills the gap; the gaps are kept, for the openings.
     */
    function wallsOf(segs, o) {
      const runs = runsOf(segs, o, o.join);
      const index = grid(cellFor(segs.length ? segs.flat() : [[0, 0]]));
      runs.forEach((r, i) => index.add(i, r.a, r.b));
      const on = (r, p) => [(p[0] - r.a[0]) * r.u[0] + (p[1] - r.a[1]) * r.u[1], cross(r.u[0], r.u[1], p[0] - r.a[0], p[1] - r.a[1])];
      const pairs = []; const near = runs.map(() => /** @type {any[]} */ ([]));
      runs.forEach((r, i) => {
        if (r.l < o.minWall) return;
        for (const j of index.near(r.a, r.b, o.maxThickness)) {
          const q = runs[j];
          if (j <= i || q.l < o.minWall || Math.abs(cross(r.u[0], r.u[1], q.u[0], q.u[1])) > Math.max(0.0125, Math.min(0.06, (o.photo ? 3.5 : 2) * o.grain / Math.min(r.l, q.l)))) continue;
          const [p0, p1] = [on(r, q.a), on(r, q.b)];
          const lo = Math.max(0, Math.min(p0[0], p1[0])); const hi = Math.min(r.l, Math.max(p0[0], p1[0]));
          if (hi - lo < o.minWall) continue;
          const at = (s) => p0[1] + (p1[1] - p0[1]) * (s - p0[0]) / ((p1[0] - p0[0]) || 1);
          const d = at((lo + hi) / 2);
          const t = Math.abs(d);
          if (t > o.maxThickness + 1e-6 || t <= o.off) continue;
          const pair = { i, j, lo, hi, d, t, skew: Math.abs(at(hi) - at(lo)) };
          near[i].push(pair); near[j].push(pair);
          // On a photo the strokes of a letter and the ends of a fitting are as broad as they are long.
          if (t >= o.minThickness - 1e-6 && hi - lo >= (o.photo ? Math.min(0.45, 1.3 * t) : Math.min(0.3, 0.9 * t))) pairs.push(pair);
        }
      });
      // On a photo a flight's steps are in the walls' pen: four lines or more of one length, as far from each other as a step is deep.
      if (o.photo) {
        const alike = near.map((list, k) => list.map((p) => { const n = p.i === k ? p.j : p.i; const m = runs[n]; return { n, y: on(runs[k], [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2])[1], same: p.hi - p.lo >= 0.8 * Math.max(runs[k].l, m.l) }; }).filter((x) => x.same && Math.abs(x.y) > 0.18 && Math.abs(x.y) < 0.42));
        const between = alike.map((list) => list.some((x) => x.y > 0 && list.some((z) => z.y < 0 && Math.abs(x.y + z.y) < 0.2 * x.y)));
        const steps = new Set(); alike.forEach((list, k) => { if (between[k] && list.some((x) => between[x.n])) for (const n of [k, ...list.map((x) => x.n)]) steps.add(n); });
        if (steps.size) for (let n = pairs.length - 1; n >= 0; n--) if (steps.has(pairs[n].i) && steps.has(pairs[n].j)) pairs.splice(n, 1);
      }
      // How common each thickness is, by the length of the pairs that have it.
      const common = new Map(); let most = 0;
      for (const p of pairs) { const k = Math.round(p.t / 0.01); common.set(k, (common.get(k) || 0) + (p.hi - p.lo)); }
      const weight = (t) => { const k = Math.round(t / 0.01); return (common.get(k - 1) || 0) / 2 + (common.get(k) || 0) + (common.get(k + 1) || 0) / 2; };
      for (const p of pairs) most = Math.max(most, weight(p.t));
      // Layers: a pair with lines between its faces that begin and end where they do, none of them far from the next. The outermost
      // two are the wall's faces, so a pair inside them waits until they are taken.
      const together = (p) => { const a = runs[p.i].l; const b = runs[p.j].l; const reach = 2.2 * p.t + o.off; return Math.abs(a - b) <= reach && p.hi - p.lo >= Math.max(a, b) - reach && p.hi - p.lo >= 1.5 * p.t; };
      const LAYER = 0.3;
      for (const p of pairs) {
        p.layers = 0;
        if (!together(p)) continue;
        // The other lines beside the first face, as distances from it toward the second.
        const beside = near[p.i].filter((q) => q !== p && together(q)).map((q) => on(runs[p.i], runs[q.i === p.i ? q.j : q.i].a)[1] * Math.sign(p.d)).sort((x, y) => x - y);
        const within = beside.filter((m) => m > o.off && m < p.t - o.off);
        const chain = (list) => list.every((m, i) => !i || m - list[i - 1] <= LAYER);
        if (within.length && chain([0, ...within, p.t])) p.layers = within.length;
        const out = beside.filter((m) => m < -o.off || m > p.t + o.off);
        p.held = out.some((m) => { const lo = Math.min(0, m); const hi = Math.max(p.t, m); return hi - lo <= o.maxThickness && chain([0, ...beside, p.t].filter((x) => x >= lo && x <= hi).sort((x, y) => x - y)); });
      }
      // On a photo, what stands beside a wall is drawn in its pen: a stair's side or a lift's is no second face of a wall that has one nearer, in a thickness more of the walls have.
      if (o.photo) for (const p of pairs) p.beside = p.t > 0.25 && [p.i, p.j].some((k) => near[k].some((q) => q !== p && q.t >= o.minThickness && q.t < 0.65 * p.t && weight(q.t) > weight(p.t) && q.hi - q.lo >= 0.4 * (p.hi - p.lo)));
      const score = (p) => (p.hi - p.lo) * (0.3 + weight(p.t) / (most || 1)) * (p.held || p.beside ? 0.01 : p.layers ? 4 : 1);
      pairs.sort((p, q) => score(q) - score(p) || p.t - q.t);
      const used = runs.map(() => /** @type {number[][]} */ ([]));
      const pieces = [];
      const mark = (k, r, lo, hi) => { const x = on(runs[k], [r.a[0] + r.u[0] * lo, r.a[1] + r.u[1] * lo])[0]; const y = on(runs[k], [r.a[0] + r.u[0] * hi, r.a[1] + r.u[1] * hi])[0]; used[k].push(x < y ? [x, y] : [y, x]); };
      const back = (k, r) => used[k].map(([x, y]) => { const q = runs[k]; const p = on(r, [q.a[0] + q.u[0] * x, q.a[1] + q.u[1] * x])[0]; const s = on(r, [q.a[0] + q.u[0] * y, q.a[1] + q.u[1] * y])[0]; return p < s ? [p, s] : [s, p]; });
      for (const p of pairs) {
        const r = runs[p.i]; const n = [-r.u[1], r.u[0]]; if (p.beside && (used[p.i].length || used[p.j].length)) continue;
        for (const [lo, hi] of without([p.lo, p.hi], used[p.i].concat(back(p.j, r)))) {
          if (hi - lo < Math.max(o.minWall, Math.min(0.3, 0.9 * p.t))) continue;
          const q = runs[p.j];
          const mid = (s) => { const e = on(q, [r.a[0] + r.u[0] * s, r.a[1] + r.u[1] * s]); const f = [q.a[0] + q.u[0] * e[0], q.a[1] + q.u[1] * e[0]]; const g = [r.a[0] + r.u[0] * s, r.a[1] + r.u[1] * s]; return [(f[0] + g[0]) / 2, (f[1] + g[1]) / 2]; };
          pieces.push({ a: mid(lo), b: mid(hi), t: p.t, faces: [p.i, p.j], layers: p.layers, skew: p.skew, drawn: Math.min(r.drawn, q.drawn), n });
          mark(p.i, r, lo, hi); mark(p.j, r, lo, hi);
          if (p.layers) for (const m of near[p.i]) { const k = m.i === p.i ? m.j : m.i; if (k !== p.j && Math.abs(on(r, runs[k].a)[1]) < p.t && on(r, runs[k].a)[1] * p.d > 0) mark(k, r, lo, hi); }
        }
      }
      return { runs, index, pieces, single: runs.filter((r, i) => r.l >= 0.5 && !used[i].length).length };
    }
    /**
     * A wall that ends with an opening goes on to the wall beyond it, where both its faces are drawn all the way there: the bit between
     * a door and the corner is too short to be a wall of its own, but it is this wall's. What reaches no wall is left.
     * @param {any[]} hosts @param {any} found @param {any} index the hosts by where they lie @param {any} o
     */
    function reached(hosts, found, index, o) {
      const atEnd = (h, way) => h.openings.some((x) => Math.abs(way > 0 ? x.to - h.to : x.from - h.from) < 0.03);
      const most = (t) => Math.max(o.minWall, Math.min(0.3, 0.9 * t)) + 0.02;
      /** A line across a wall's line, between its faces, at a place along it. */
      const acrossAt = (h, x) => { const { a, u, t } = h.s; const m = [a[0] + u[0] * x, a[1] + u[1] * x]; return found.index.near([m[0] + u[1] * t / 2, m[1] - u[0] * t / 2], [m[0] - u[1] * t / 2, m[1] + u[0] * t / 2], 0.02 + 2 * o.grain).some((k) => { const r = found.runs[k]; const [p, q] = [r.a, r.b].map((v) => [(v[0] - m[0]) * u[0] + (v[1] - m[1]) * u[1], cross(u[0], u[1], v[0] - m[0], v[1] - m[1])]); return Math.max(Math.abs(p[0]), Math.abs(q[0])) < 0.02 + 2 * o.grain && Math.min(p[1], q[1]) < -0.4 * t && Math.max(p[1], q[1]) > 0.4 * t; }); };
      const capped = (h, way) => acrossAt(h, way > 0 ? h.to : h.from);
      for (const h of hosts) {
        if (h.model || h.glass || h.s.at) continue;
        const { a, u, t } = h.s;
        for (const way of [-1, 1]) {
          const known = atEnd(h, way); if (!known && !capped(h, way)) continue;
          const end = way > 0 ? h.to : h.from; const e = [a[0] + u[0] * end, a[1] + u[1] * end]; let best = null; let hole = 0; const bits = [];
          for (const i of new Set(index.near(e, known ? e : [e[0] + u[0] * o.maxGap * way, e[1] + u[1] * o.maxGap * way], most(t) + o.maxThickness))) {
            const q = hosts[i]; if (q === h || q.s.at) continue;
            const sin = Math.abs(cross(u[0], u[1], q.s.u[0], q.s.u[1])); if (sin < 0.17) continue;
            const lean = Math.sqrt(Math.max(0, 1 - sin * sin)) / sin; const s = cross(q.s.a[0] - e[0], q.s.a[1] - e[1], q.s.u[0], q.s.u[1]) / cross(u[0], u[1], q.s.u[0], q.s.u[1]) * way;
            const d = s - q.s.t / 2 / sin;
            // The bit's own end and the far wall's outer face look like a wall too, thicker than it is long.
            if (!q.model && !q.openings.length && q.to - q.from < q.s.t) { if (Math.abs(d) < 0.03) bits.push(q); continue; }
            if (d <= 0.03 || d > (known ? most(t) : o.maxGap + most(t)) || (best && d >= best)) continue;
            const x = [e[0] + u[0] * s * way, e[1] + u[1] * s * way]; const m = (x[0] - q.s.a[0]) * q.s.u[0] + (x[1] - q.s.a[1]) * q.s.u[1]; const room = t / 2 / sin + q.s.t / 2 * lean + 0.06;
            if (m < q.from - room - (atEnd(q, -1) ? most(q.s.t) : 0) || m > q.to + room + (atEnd(q, 1) ? most(q.s.t) : 0)) continue;
            // Both faces are drawn over most of the bit.
            const far = [e[0] + u[0] * d * way, e[1] + u[1] * d * way]; const side = [0, 0]; const starts = [d, d];
            for (const k of found.index.near(e, far, t / 2 + 0.05)) {
              const r = found.runs[k]; if (Math.abs(cross(u[0], u[1], r.u[0], r.u[1])) > 0.05) continue;
              const v = [r.a, r.b].map((p) => [((p[0] - e[0]) * u[0] + (p[1] - e[1]) * u[1]) * way, cross(u[0], u[1], p[0] - e[0], p[1] - e[1])]); const off = (v[0][1] + v[1][1]) / 2;
              if (Math.abs(Math.abs(off) - t / 2) > 0.02 + o.off) continue;
              const n = off > 0 ? 1 : 0; if (Math.max(v[0][0], v[1][0]) > d - 0.03 && Math.min(v[0][0], v[1][0]) > 0.03) starts[n] = Math.min(starts[n], v[0][0], v[1][0]);
              side[n] = Math.max(side[n], Math.min(d, Math.max(v[0][0], v[1][0])) - Math.max(0, Math.min(v[0][0], v[1][0])));
            }
            if (known) { if (Math.min(...side) >= 0.6 * d) { best = d; hole = 0; } continue; }
            // No door, no window: an opening all the same where the wall's end is closed by a line and both faces begin again at one place, with a line across, just before the wall beyond.
            const stub = d - starts[0]; if (Math.abs(starts[0] - starts[1]) > 0.02 + 2 * o.grain || stub < 0.03 || stub > most(t) || starts[0] < o.minGap || starts[0] > o.maxGap || !acrossAt(h, end + starts[0] * way)) continue;
            best = d; hole = starts[0];
          }
          if (best && hole) h.openings.push({ from: way > 0 ? end : end - hole, to: way > 0 ? end + hole : end, fill: null, side: 'left', operation: null, block: '', why: ['gap'], splits: true });
          if (best) { for (const q of bits) q.bit = true; if (way > 0) h.to += best; else h.from -= best; }
        }
      }
    }
    /** The pieces on one line and of one thickness, in order along it, with the gaps between them. */
    function seriesOf(found, o) {
      const { pieces, runs, index } = found;
      const where = grid(cellFor(pieces.length ? pieces.flatMap((p) => [p.a, p.b]) : [[0, 0]]));
      pieces.forEach((p, i) => { p.l = dist(p.a, p.b); p.u = [(p.b[0] - p.a[0]) / p.l, (p.b[1] - p.a[1]) / p.l]; where.add(i, p.a, p.b); });
      const on = (p, e) => [(e[0] - p.a[0]) * p.u[0] + (e[1] - p.a[1]) * p.u[1], cross(p.u[0], p.u[1], e[0] - p.a[0], e[1] - p.a[1])];
      const same = groups(pieces.length);
      pieces.forEach((p, i) => {
        for (const j of where.near(p.a, p.b, o.maxGap)) {
          const q = pieces[j];
          if (j <= i || Math.abs(p.t - q.t) > 0.011 + o.grain) continue;
          const [r, s] = p.l >= q.l ? [p, q] : [q, p];
          if (Math.abs(cross(r.u[0], r.u[1], s.u[0], s.u[1])) > Math.max(0.0125, Math.min(0.05, (o.photo ? 2.5 : 1) * o.off / s.l))) continue;
          const e0 = on(r, s.a); const e1 = on(r, s.b);
          // The camera bends a long front a little: the further off a pier stands, the less exactly it lies on this one's line.
          const slack = 0.012 + o.grain + (o.photo ? 0.02 + 0.015 * Math.max(0, Math.min(e0[0], e1[0]) - r.l, -Math.max(e0[0], e1[0])) : 0);
          if (Math.abs(e0[1]) > slack || Math.abs(e1[1]) > slack) continue;
          if (Math.min(e0[0], e1[0]) > r.l + o.maxGap || Math.max(e0[0], e1[0]) < -o.maxGap) continue;
          same.join(i, j);
        }
      });
      return same.lists().map((ids) => {
        const long = pieces[ids.reduce((m, i) => (pieces[i].l > pieces[m].l ? i : m), ids[0])];
        const parts = ids.map((i) => { const p = pieces[i]; const x = on(long, p.a)[0]; const y = on(long, p.b)[0]; return { from: Math.min(x, y), to: Math.max(x, y), p }; }).sort((x, y) => x.from - y.from);
        const s = { a: long.a, u: long.u, shut: false, t: ids.reduce((sum, i) => sum + pieces[i].t * pieces[i].l, 0) / ids.reduce((sum, i) => sum + pieces[i].l, 0), parts, gaps: /** @type {any[]} */ ([]) };
        const world = (x, y) => [s.a[0] + s.u[0] * x - s.u[1] * y, s.a[1] + s.u[1] * x + s.u[0] * y];
        /** A line across the wall's end, between its faces. */
        const cap = (x, much = 0.8) => index.near(world(x, -s.t / 2), world(x, s.t / 2), 0.02 + 2 * o.grain).some((k) => {
          const r = runs[k]; const e = [r.a, r.b].map((p) => on({ a: s.a, u: s.u }, p));
          return Math.abs(e[0][0] - x) < 0.02 + 2 * o.grain && Math.abs(e[1][0] - x) < 0.02 + 2 * o.grain && Math.abs(e[0][1] - e[1][1]) >= much * s.t;
        });
        for (let i = 0; i + 1 < parts.length; i++) {
          const from = Math.max(...parts.slice(0, i + 1).map((x) => x.to)); const to = parts[i + 1].from;
          if (to - from <= 1e-6) continue;
          // A face that goes on over the gap: only the other side is broken, where another wall meets this one.
          const over = (side) => index.near(world(from, side), world(to, side), 0.02 + o.grain).some((k) => {
            const r = runs[k]; const e = [r.a, r.b].map((p) => on({ a: s.a, u: s.u }, p));
            return Math.abs(cross(s.u[0], s.u[1], r.u[0], r.u[1])) < 0.02 && Math.abs(e[0][1] - side) < 0.015 + o.grain && Math.min(e[0][0], e[1][0]) <= from + 0.01 + o.grain && Math.max(e[0][0], e[1][0]) >= to - 0.01 - o.grain;
          });
          const faces = [over(s.t / 2), over(-s.t / 2)];
          s.gaps.push({ from, to, one: faces[0] || faces[1], capped: cap(from) && cap(to) });
        }
        s.shut = !!o.photo && cap(parts[0].from, 0.5) && cap(Math.max(...parts.map((x) => x.to)), 0.5);
        return s;
      });
    }

    /** Thicknesses measured on inexact lines: those nearly alike are one, the mean of them, in whole millimetres (whole five on a scan). */
    function evened(pieces, grain) {
      const list = pieces.slice().sort((p, q) => p.t - q.t); const step = grain > 0.004 ? 0.005 : 0.001;
      for (let i = 0; i < list.length;) {
        let j = i; let sum = 0; let long = 0;
        while (j < list.length && list[j].t - list[i].t <= 2 * grain && (j === i || list[j].t - list[j - 1].t <= grain)) { const l = dist(list[j].a, list[j].b); sum += list[j].t * l; long += l; j++; }
        const t = Math.round(sum / (long || 1) / step) * step;
        for (; i < j; i++) list[i].t = t;
      }
    }
    /** The walls of a photo that stand together, as a building's do: a legend, a title or a frame has a few strokes by itself far from them. @param {any[]} walls @param {any} left */
    function plansOf(walls, left) {
      if (walls.length < 2) return walls; const FAR = 2; const index = grid(cellFor(walls.flatMap((w) => [w.a, w.b]))); walls.forEach((w, i) => index.add(i, w.a, w.b)); const same = groups(walls.length);
      walls.forEach((w, i) => { for (const j of index.near(w.a, w.b, FAR)) { if (j <= i || same.find(i) === same.find(j)) continue; const q = walls[j]; if (Math.min(toSeg(w.a, [q.a, q.b]), toSeg(w.b, [q.a, q.b]), toSeg(q.a, [w.a, w.b]), toSeg(q.b, [w.a, w.b])) <= FAR) same.join(i, j); } });
      const long = (ids) => ids.reduce((sum, i) => sum + dist(walls[i].a, walls[i].b), 0); const lists = same.lists(); const most = Math.max(...lists.map(long)); const stay = new Set(lists.filter((ids) => long(ids) >= 0.15 * most).flat());
      left.small += walls.length - stay.size; return walls.filter((_w, i) => stay.has(i));
    }
    /** The lines of a drawing whose layers do not tell walls from doors, without the leaf and what else is drawn in a doorway: along a swing's radius and no longer. */
    function outOfDoorways(segs, swings) {
      if (!swings.length) return segs;
      const NEAR = 0.08; const legs = [];
      for (const w of swings) for (const [e, other] of [[w.pts[0], w.pts[w.pts.length - 1]], [w.pts[w.pts.length - 1], w.pts[0]]]) {
        const l = dist(w.c, e) || 1; const u = [(e[0] - w.c[0]) / l, (e[1] - w.c[1]) / l]; const side = Math.sign(cross(u[0], u[1], other[0] - w.c[0], other[1] - w.c[1])) || 1;
        legs.push({ c: w.c, e, u, r: w.r, side });
      }
      const index = grid(cellFor(legs.flatMap((x) => [x.c, x.e]))); legs.forEach((x, i) => index.add(i, x.c, x.e));
      return segs.filter((s) => {
        const l = dist(s[0], s[1]);
        return !index.near(s[0], s[1], 0.45).some((i) => {
          const g = legs[i]; if (l < 0.8 * g.r || l > g.r + 2 * NEAR) return false;
          return s.every((p) => { const x = (p[0] - g.c[0]) * g.u[0] + (p[1] - g.c[1]) * g.u[1]; const y = cross(g.u[0], g.u[1], p[0] - g.c[0], p[1] - g.c[1]) * g.side; return x >= -NEAR && x <= g.r + NEAR && y >= -0.45 && y <= NEAR; });
        });
      });
    }

    // ---- symbols of doors and windows
    /** The symbols: the inserts of the blocks chosen (with the blocks in them), and loose lines on a layer of doors or windows. */
    function symbolsOf(items, inserts, roleOf) {
      const out = []; const byInsert = new Map(); const loose = { door: [], window: [] };
      items.forEach((it) => {
        const at = roleOf(it);
        if (!at || (at.role !== 'door' && at.role !== 'window') || it.kind === 'text') return;
        if (at.ins >= 0) { if (!byInsert.has(at.ins)) byInsert.set(at.ins, { role: at.role, ins: at.ins, name: inserts[at.ins].name, items: [] }); byInsert.get(at.ins).items.push(it); } else loose[at.role].push(it);
      });
      out.push(...byInsert.values());
      for (const role of ['door', 'window']) {
        const list = loose[role];
        if (!list.length) continue;
        // Lines that touch are one symbol.
        const index = grid(1); const same = groups(list.length);
        const segs = list.map((it) => it.pts.slice(1).map((p, i) => [it.pts[i], p]));
        segs.forEach((ss, i) => ss.forEach((s) => index.add(i, s[0], s[1])));
        const apart = (s, r) => Math.min(toSeg(s[0], r), toSeg(s[1], r), toSeg(r[0], s), toSeg(r[1], s));
        segs.forEach((ss, i) => { for (const s of ss) for (const j of index.near(s[0], s[1], 0.06)) if (j !== i && same.find(i) !== same.find(j) && segs[j].some((r) => apart(s, r) <= 0.06)) same.join(i, j); });
        for (const ids of same.lists()) out.push({ role, ins: -1, name: '', items: ids.map((i) => list[i]) });
      }
      for (const sym of out) if (sym.role === 'door') { const arcs = sym.items.filter((it) => it.kind === 'arc' && isSwing(it, 1)); sym.swings = arcs.length ? arcs : chordSwings(sym.items); }
      return out;
    }
    /**
     * The swings drawn as short straight pieces, as many programs (and this app's own DXF) write an arc: pieces of much the same length
     * that go on from one another and bend alike, whose points lie on one circle. @param {any[]} items @returns {any[]} as the arcs of the drawing
     */
    function chordSwings(items) {
      const STEP = 0.002; const segs = []; const solid = []; const ends = new Map();
      const key = (x, y) => x + ',' + y; const cell = (v) => Math.round(v / STEP);
      for (const it of items) if (it.kind === 'path' || it.kind === 'curve') for (let i = 1; i < it.pts.length; i++) if (dist(it.pts[i - 1], it.pts[i]) > STEP) { segs.push([it.pts[i - 1], it.pts[i]]); solid.push(!it.dashed); }
      if (segs.length < 5) return [];
      segs.forEach((s, n) => s.forEach((p) => { const k = key(cell(p[0]), cell(p[1])); if (ends.has(k)) ends.get(k).push(n); else ends.set(k, [n]); }));
      const used = new Uint8Array(segs.length); const out = []; let whole = false;
      // Where more than a few lines meet no arc goes on (and a star of lines is not tried line by line).
      const few = (list) => (list && list.length <= 8 ? list : []);
      const turn = (a, b, c) => Math.atan2(cross(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]));
      /** Goes on from the run's last point as long as a piece bends on the same way; the bend's sign, 0 before the first. */
      const extend = (run, sign) => {
        for (;;) {
          const a = run[run.length - 2]; const b = run[run.length - 1]; const l = dist(a, b); let next = -1; let to = null;
          for (let dx = -1; dx <= 1 && next < 0; dx++) for (let dy = -1; dy <= 1 && next < 0; dy++) for (const n of few(ends.get(key(cell(b[0]) + dx, cell(b[1]) + dy)))) {
            if (used[n]) continue;
            const s = segs[n]; const c = dist(s[0], b) <= dist(s[1], b) ? s[1] : s[0]; const bend = turn(a, b, c); const r = dist(b, c) / l;
            if (Math.abs(bend) < RAD || Math.abs(bend) > 40 * RAD || (sign && Math.sign(bend) !== sign) || r < 0.5 || r > 2) continue;
            next = n; to = c; sign = Math.sign(bend); break;
          }
          if (next < 0) return sign;
          used[next] = 1; if (solid[next]) whole = true; run.push(to);
        }
      };
      segs.forEach((s, n) => {
        if (used[n]) return;
        used[n] = 1; whole = solid[n];
        const run = [s[0], s[1]]; const sign = extend(run, 0);
        run.reverse(); extend(run, -sign);
        if (run.length < 6) return;
        const [p, q, r] = [run[0], run[run.length >> 1], run[run.length - 1]]; const d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
        if (Math.abs(d) < 1e-9) return;
        const sq = (v) => v[0] * v[0] + v[1] * v[1];
        const c = [(sq(p) * (q[1] - r[1]) + sq(q) * (r[1] - p[1]) + sq(r) * (p[1] - q[1])) / d, (sq(p) * (r[0] - q[0]) + sq(q) * (p[0] - r[0]) + sq(r) * (q[0] - p[0])) / d];
        const radius = dist(c, p); let sweep = 0;
        for (let i = 1; i < run.length; i++) { const [u, v] = [run[i - 1], run[i]].map((x) => [x[0] - c[0], x[1] - c[1]]); sweep += Math.abs(Math.atan2(cross(u[0], u[1], v[0], v[1]), u[0] * v[0] + u[1] * v[1])); }
        const it = Object.assign({ kind: 'arc', c, r: radius, sweep, pts: run }, whole ? {} : { dashed: true });
        if (isSwing(it, 1) && run.every((x) => Math.abs(dist(c, x) - radius) <= 0.02 * radius)) out.push(it);
      });
      return out;
    }
    /**
     * Whether a door's swings are drawn as a guess: dashed, without a whole line for a leaf (a program that dashes the swing alone draws the
     * leaf whole). So the app's own drawings show a door whose model does not say how it opens (viz/plan-marks). @param {any[]} swings @param {any[]} lines
     */
    function isGuess(swings, lines) {
      if (!swings.length || !swings.every((w) => w.dashed)) return false;
      const reach = (r) => Math.max(0.06, 0.1 * r);
      return !swings.some((w) => lines.some((it) => {
        if (it.dashed || (it.kind !== 'path' && it.kind !== 'curve')) return false;
        const n = it.pts.length; const tips = [w.pts[0], w.pts[w.pts.length - 1]]; const near = (p, q) => dist(p, q) <= reach(w.r);
        for (let i = 0; i + (it.closed ? 0 : 1) < n; i++) { const [a, b] = [it.pts[i], it.pts[(i + 1) % n]]; if (tips.some((q) => (near(a, w.c) && near(b, q)) || (near(b, w.c) && near(a, q)))) return true; }
        return false;
      }));
    }
    function toSeg(p, s) {
      const [a, b] = s; const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = dx * dx + dy * dy;
      const k = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
      return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy);
    }
    /** Which end of a door's swing its leaf is drawn to, from the hinge: 0 or 1, or -1 when it is drawn to neither or both. @param {any} w @param {any[]} lines */
    function leafOf(w, lines) {
      const reach = Math.max(0.06, 0.1 * w.r); const near = (p, q) => dist(p, q) <= reach;
      const has = [w.pts[0], w.pts[w.pts.length - 1]].map((tip) => lines.some((it) => {
        if (it.kind !== 'path' && it.kind !== 'curve') return false;
        const n = it.pts.length;
        for (let i = 0; i + (it.closed ? 0 : 1) < n; i++) { const [a, b] = [it.pts[i], it.pts[(i + 1) % n]]; if ((near(a, w.c) && near(b, tip)) || (near(b, w.c) && near(a, tip))) return true; }
        return false;
      }));
      return has[0] === has[1] ? -1 : has[0] ? 0 : 1;
    }
    /**
     * Where a symbol lies along a wall's line: from and to, how far off the axis, the side it opens to and its operation when it has a
     * swing. Null when it does not lie along the wall.
     */
    function fit(sym, s) {
      const on = s.on || ((p) => [(p[0] - s.a[0]) * s.u[0] + (p[1] - s.a[1]) * s.u[1], cross(s.u[0], s.u[1], p[0] - s.a[0], p[1] - s.a[1])]);
      const swings = sym.swings || [];
      if (swings.length) {
        const leaves = [];
        for (const w of swings) {
          const c = on(w.c); const ends = [on(w.pts[0]), on(w.pts[w.pts.length - 1])];
          // The leaf shut lies along the wall: the end of the swing nearest the hinge's own distance from the axis.
          const shut = Math.abs(ends[0][1] - c[1]) <= Math.abs(ends[1][1] - c[1]) ? 0 : 1;
          if (Math.abs(ends[shut][1] - c[1]) > 0.12 * w.r || Math.abs(c[1]) > s.t / 2 + 0.15) continue;
          leaves.push({ hinge: c[0], end: ends[shut][0], open: (w.leaf === undefined ? (w.leaf = leafOf(w, sym.items)) : w.leaf) === shut, side: ends[1 - shut][1] - c[1] >= 0 ? 'left' : 'right', off: Math.max(0, Math.abs(c[1]) - s.t / 2) });
        }
        if (!leaves.length) return null;
        const from = Math.min(...leaves.flatMap((x) => [x.hinge, x.end])); const to = Math.max(...leaves.flatMap((x) => [x.hinge, x.end]));
        const x = leaves[0];
        // Seen the way it opens: the hinge on the left or the right. Opening to the wall's left the start is on the left.
        const operation = leaves.length > 1 ? 'DOUBLE_DOOR_SINGLE_SWING' : (x.hinge < x.end) === (x.side === 'left') ? 'SINGLE_SWING_LEFT' : 'SINGLE_SWING_RIGHT';
        return { from, to, off: Math.max(...leaves.map((y) => y.off)), side: x.side, operation, swing: true, open: leaves.every((y) => y.open) };
      }
      const pts = sym.items.flatMap((it) => it.pts).map(on);
      const band = pts.filter((p) => Math.abs(p[1]) <= s.t / 2 + 0.12);
      if (band.length < 2) return null;
      const from = Math.min(...band.map((p) => p[0])); const to = Math.max(...band.map((p) => p[0]));
      const lo = Math.min(...pts.map((p) => p[1])); const hi = Math.max(...pts.map((p) => p[1]));
      // Along the wall, not across it: longer along than what of it stands in the wall is wide.
      if (to - from < 0.3 || (to - from < s.t * 1.05 && hi - lo > to - from)) return null;
      // A line along the opening alone: what a sliding door has outside its leaves (viz/model-sheets).
      const line = sym.items.length === 1 && sym.items[0].kind === 'path' && pts.length === 2 && hi - lo < 0.01;
      return { from, to, line, lo, hi, off: Math.max(0, Math.abs((lo + hi) / 2) - s.t / 2) + (hi - lo > to - from + 0.05 ? 0.1 : 0), side: 'left', operation: null, swing: false };
    }

    /**
     * The finds: what the drawing's lines, by the roles chosen, are in the storey's plane.
     * @param {any} drawing data/dxf's `partsOf`
     * @param {{place: {origin: number[], factor: number, angle: number, swapped?: boolean}, layers?: Record<string, string>, blocks?: Record<string, string>, picked?: {ids: number[], role: string}|null, area?: number[]|null, tolerances?: any, rise?: number,
     *   existing?: {walls?: Array<{id: any, pts: number[][], t: number}>, columns?: number[][][], slabs?: number[][][], roofs?: number[][][], spaces?: number[][][], stairs?: number[][][], tags?: string[], lines?: Array<{tag: string, u: number[], c: number[]}>, openings?: Array<{at: number[]}>}}} options
     */
    function recognise(drawing, options) {
      const o = Object.assign({}, DEFAULTS, options.tolerances || {});
      const pl = options.place; const c = Math.cos(pl.angle); const sn = Math.sin(pl.angle); const f = pl.factor;
      // A drawing with x to the north (data/underlays): its x and y change places first.
      const to = (q) => { const p = pl.swapped ? [q[1], q[0]] : q; return [pl.origin[0] + f * (c * p[0] - sn * p[1]), pl.origin[1] + f * (sn * p[0] + c * p[1])]; };
      // How exact the points are, in metres: at most what still tells one thin wall's faces apart.
      o.grain = Math.min(0.015, Math.max(0, Number(drawing.grain) || 0) * f); o.off += o.grain; o.photo = !!drawing.photo;
      const layers = options.layers || {}; const blocks = options.blocks || {};
      const picked = options.picked ? new Set(options.picked.ids) : null;
      const found = options.existing || {};
      const left = { curved: 0, single: 0, nowall: 0, small: 0, big: 0, crossed: 0, direction: 0, nolabel: 0, alone: 0, crowded: 0, treads: 0 };
      looks = 0;

      /** What an item is part of: the outermost block with a role of its own, else its layer's role (or the lines chosen). */
      const roleOf = (it) => {
        if (picked && !picked.has(it.id)) return null;
        let own = null;
        for (let i = it.ins; i >= 0; i = drawing.inserts[i].parent) if (blocks[drawing.inserts[i].name]) own = { role: blocks[drawing.inserts[i].name], ins: i };
        if (own) return own;
        const layerRole = picked ? options.picked && options.picked.role : layers[it.layer];
        let top = -1; for (let i = it.ins; i >= 0; i = drawing.inserts[i].parent) top = i;
        if (top >= 0 && !picked && BLOCK_ROLES.includes(layers[drawing.inserts[top].layer])) return { role: layers[drawing.inserts[top].layer], ins: top };
        if (!layerRole) return null;
        return { role: layerRole, ins: BLOCK_ROLES.includes(layerRole) ? top : -1 };
      };
      const items = []; const by = {}; for (const r of ROLES) by[r] = [];
      const labels = []; const spare = [];
      // A figure whose numbers a broken file has made endless is no part of anything, and the index could not hold it.
      const real = (v) => Math.abs(v) < 1e12; const sound = (it) => (!it.c || (real(it.c[0]) && real(it.c[1]))) && (it.r === undefined || real(it.r)) && (it.pts || []).every((p) => real(p[0]) && real(p[1]));
      // One drawing of several in the file: what has its middle there, but for the drawing's own title (data/drawings-apart `areaOf`).
      const area = options.area || null;
      const inArea = (it) => { let p = it.c; if (it.kind !== 'text') { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of it.pts) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } p = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; } return !(area.length > 4 && p[0] >= area[4] && p[0] <= area[6] && p[1] >= area[5] && p[1] <= area[7]) && p[0] >= area[0] && p[0] <= area[2] && p[1] >= area[1] && p[1] <= area[3]; };
      for (const it of drawing.items) {
        if (!sound(it) || (area && !inArea(it))) continue;
        const at = roleOf(it);
        const isText = it.kind === 'text';
        // With lines chosen, the texts of the drawing still name the rooms and the axes.
        // Lines nobody has given a role may still be a window's panes.
        if (!at && !(isText && picked)) { if (!picked && (it.kind === 'path' || it.kind === 'arc' || it.kind === 'circle')) spare.push(Object.assign({}, it, { pts: it.pts.map(to), at: { role: '', ins: -1 } }, it.c ? { c: to(it.c), r: it.r * f } : {})); continue; }
        const x = Object.assign({}, it, { pts: it.pts ? it.pts.map(to) : [], at });
        if (it.c) { x.c = to(it.c); x.r = it.r * f; }
        if (isText) { x.c = to(it.c); x.h = it.h * f; labels.push(x); }
        if (!at) continue;
        items.push(x); by[at.role].push(x);
      }
      // Lines of which more than MOST_ENDS end in one point (to the millimetre) are a star or a mark, not a part's outline.
      const ends = new Map(); const spot = (p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000);
      const isLoose = (it) => it.kind === 'path' && it.at.ins < 0;
      for (const it of items) if (isLoose(it)) for (const k of new Set([spot(it.pts[0]), spot(it.pts[it.pts.length - 1])])) ends.set(k, (ends.get(k) || 0) + 1);
      if (Array.from(ends.values()).some((n) => n > MOST_ENDS)) {
        const stays = (it) => !isLoose(it) || ![it.pts[0], it.pts[it.pts.length - 1]].some((p) => (ends.get(spot(p)) || 0) > MOST_ENDS);
        for (const list of [items, ...Object.values(by)]) { const kept = list.filter(stays); if (list === items) left.crowded = list.length - kept.length; list.length = 0; for (const it of kept) list.push(it); }
      }
      /** The straight pieces of items; what is curved is counted, since the core makes straight walls (a grid's bubbles are no axes). */
      const straight = (list, count) => {
        const out = [];
        for (const it of list) {
          if (it.kind === 'text' || it.kind === 'hatch') continue;
          if (it.kind === 'arc' || it.kind === 'circle' || it.kind === 'curve') { if (count && (count !== 'grid' || it.kind !== 'circle')) left.curved++; continue; }
          const bent = it.curves || [];
          if (count && bent.length) left.curved++;
          const n = it.pts.length;
          for (let i = 0; i + 1 < n; i++) if (!bent.some(([x, y]) => i >= x && i < y)) out.push([it.pts[i], it.pts[i + 1]]);
          if (it.closed && n > 2 && dist(it.pts[0], it.pts[n - 1]) > 1e-9 && !bent.some(([x, y]) => n - 1 >= x && n - 1 < y)) out.push([it.pts[n - 1], it.pts[0]]);
        }
        return out;
      };

      // ---- walls and their openings
      // The curved walls first: on a page whose pens say little an arc of one may look like a door's swing.
      const isRound = (x) => x.kind === 'arc' || x.kind === 'circle'; const wallLines = straight(by.wall, true);
      // An arc drawn as many short pieces is an arc, once another goes along with it.
      const bends = by.wall.filter((x) => x.kind === 'curve'); const pieces = bends.flatMap((it) => it.pts.slice(1).map((p, i) => ({ s: [it.pts[i], p], it })));
      const strung = shapes.chained(wallLines.concat(pieces.map((x) => x.s)), o);
      const bows = shapes.curved(by.wall.concat(drawing.mixed ? by.door.concat(spare).filter(isRound) : [], strung), o, wallLines.concat(straight(spare)).flat().concat(by.door.concat(by.window).flatMap((x) => x.pts)));
      if (drawing.mixed) for (const x of shapes.within(bows.hosts, by.door.filter(isRound), o)) bows.used.add(x);
      const inArc = new Set(); for (const x of strung) if (bows.used.has(x)) for (const n of x.segs) { if (n < wallLines.length) inArc.add(n); else bows.used.add(pieces[n - wallLines.length].it); }
      const symbols = symbolsOf(bows.used.size ? items.filter((x) => !bows.used.has(x)) : items, drawing.inserts, (it) => it.at);
      const faces = inArc.size ? wallLines.filter((_x, n) => !inArc.has(n)) : wallLines;
      const wallsFound = wallsOf(drawing.mixed ? outOfDoorways(faces, symbols.flatMap((x) => x.swings || [])) : faces, o);
      if (o.grain) evened(wallsFound.pieces, o.grain);
      left.single = wallsFound.single; for (const x of bows.used) if (x.at && x.at.role === 'wall') left.curved = Math.max(0, left.curved - 1);
      const series = seriesOf(wallsFound, o);
      const isBent = (w) => w.pts.length > 2 && w.pts.some((p) => toSeg(p, [w.pts[0], w.pts[w.pts.length - 1]]) > 0.02);
      const rounded = (found.walls || []).filter(isBent);
      const model = (found.walls || []).filter((w) => !isBent(w)).map((w) => { const a = w.pts[0]; const b = w.pts[w.pts.length - 1]; const l = dist(a, b); return { id: w.id, a, b, t: w.t || 0.2, l, u: [(b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1)] }; }).filter((w) => w.l > 0.01);
      // Every line a symbol can stand on: the walls found, and the model's own.
      const hosts = series.map((s) => ({ s, from: s.parts[0].from, to: Math.max(...s.parts.map((p) => p.to)), openings: /** @type {any[]} */ ([]), model: null }))
        .concat(model.map((w) => ({ s: { a: w.a, u: w.u, t: w.t, parts: [{ from: 0, to: w.l, p: null }], gaps: [] }, from: 0, to: w.l, openings: [], model: w })))
        .concat(bows.hosts, rounded.map(shapes.hostOf).filter(Boolean));
      const along = (h, x) => h.s.at ? h.s.at(x) : [h.s.a[0] + h.s.u[0] * x, h.s.a[1] + h.s.u[1] * x];
      const hostIndex = grid(cellFor(hosts.length ? hosts.flatMap((h) => [along(h, h.from), along(h, h.to)]) : [[0, 0]]));
      hosts.forEach((h, i) => { if (!h.s.at) { hostIndex.add(i, along(h, h.from), along(h, h.to)); return; } const p = shapes.roundOf(h); for (let k = 1; k < p.length; k++) hostIndex.add(i, p[k - 1], p[k]); });
      for (const sym of symbols) {
        const pts = sym.items.flatMap((it) => it.pts); if (!pts.length) continue;
        // So much in one figure is no door or window.
        if (pts.length > 20000) { left.crowded += sym.items.length; continue; }
        const lo = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))]; const hi = [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
        if (sym.ins < 0 && Math.max(hi[0] - lo[0], hi[1] - lo[1]) < 0.3) continue;
        let best = null;
        const near = new Set(); for (const s of [[lo, [hi[0], lo[1]]], [[lo[0], hi[1]], hi], [lo, [lo[0], hi[1]]], [[hi[0], lo[1]], hi], [lo, hi]]) for (const i of hostIndex.near(s[0], s[1], 1)) near.add(i);
        for (const i of near) {
          const h = hosts[i]; const at = fit(sym, h.s);
          if (!at) continue;
          const beyond = Math.max(0, h.from - at.from, at.to - h.to);
          if (beyond > Math.min(o.maxGap, at.to - at.from + 0.3)) continue;
          // A wall of the drawing before the model's on the same line, and the one the symbol lies truest on before all.
          // A door drawn open close to a corner has its leaf along the other wall: it stands in the one the leaf is not drawn along.
          const cost = at.off + beyond * 0.2 + (h.model ? 0.05 : 0) + (at.open ? 0.4 : 0);
          if (!best || cost < best.cost) best = { h, at, cost, beyond };
        }
        if (!best || best.at.off > 0.15) { left.nowall++; continue; }
        const { h } = best; const why = []; const guessed = sym.role === 'door' && best.at.swing && isGuess(sym.swings, items.concat(spare));
        const at = guessed ? Object.assign({}, best.at, { swing: false, operation: null }) : best.at;
        let { from, to: end } = at;
        const gap = h.s.gaps.find((g) => Math.min(g.to, end) - Math.max(g.from, from) >= 0.5 * Math.min(end - from, g.to - g.from));
        if (gap) {
          const drawn = gap.to - gap.from;
          if (Math.abs(drawn - (end - from)) <= 0.35) { from = gap.from; end = gap.to; } else why.push('width');
          gap.filled = true;
        }
        if (sym.role === 'door' && !at.swing) why.push(guessed ? 'guessed' : 'noswing');
        if (at.off > 0.05) why.push('off');
        const double = h.openings.find((x) => Math.min(x.to, end) - Math.max(x.from, from) > 0.5 * Math.min(end - from, x.to - x.from));
        if (double) {
          const n = double.why.indexOf('noswing');
          if (n >= 0 && !at.swing && at.line !== double.at.line && (at.lo > double.at.hi + 0.03 || at.hi < double.at.lo - 0.03)) { double.why[n] = 'sliding'; double.operation = double.to - double.from > 1.3 ? 'DOUBLE_DOOR_SLIDING' : 'SLIDING_TO_LEFT'; }
          if (at.swing && !double.operation) Object.assign(double, { fill: 'door', side: at.side, operation: at.operation, known: true }); continue;
        }
        if (best.beyond > 0.02) { if (from < h.from) h.from = from; if (end > h.to) h.to = end; }
        h.openings.push({ from, to: end, fill: sym.role, side: at.side, operation: at.operation, block: sym.name, why, at, known: !!at.swing });
      }
      const panes = straight(by.wall.concat(spare)).filter((s) => dist(s[0], s[1]) > 0.04);
      looks = 0;
      if (panes.length <= 300000) try { shapes.windows(hosts, panes, o); shapes.windowsRound(bows.hosts, panes, by.wall.concat(by.door, spare), o); } catch (err) { if (/** @type {any} */ (err).message !== 'crowded') throw err; }
      if (drawing.mixed) shapes.bands(hosts, spare.filter((x) => x.kind === 'path' && x.closed && x.pts.length > 3).map((x) => x.pts), o);
      looks = 0;
      reached(hosts, wallsFound, hostIndex, o);
      // The walls: a series is cut at the gaps nothing says are openings.
      let walls = [];
      hosts.forEach((h) => {
        if (h.model || h.glass || h.bit || h.s.at) return;
        const s = h.s; let from = h.from; const cuts = [];
        for (const g of s.gaps) {
          const l = g.to - g.from;
          if (g.filled || g.one) continue;
          // Where another wall goes through, the pieces meet on its axis (below): one wall here.
          const mid = along(h, (g.from + g.to) / 2);
          const through = l <= o.maxThickness * 1.5 && [...new Set(hostIndex.near(mid, mid, 0.5))].some((i) => { const q = hosts[i]; if (q === h || q.s.at || Math.abs(cross(s.u[0], s.u[1], q.s.u[0], q.s.u[1])) < 0.17) return false; const e = [(mid[0] - q.s.a[0]) * q.s.u[0] + (mid[1] - q.s.a[1]) * q.s.u[1], cross(q.s.u[0], q.s.u[1], mid[0] - q.s.a[0], mid[1] - q.s.a[1])]; return Math.abs(e[1]) <= q.s.t / 2 + 0.02 && e[0] >= q.from - s.t - 0.05 && e[0] <= q.to + s.t + 0.05; });
          if (through || l < o.minGap) { if (!through && l > o.join) h.broken = true; continue; }
          if (g.capped && l <= o.maxGap) { h.openings.push({ from: g.from, to: g.to, fill: null, side: 'left', operation: null, block: '', why: ['gap'], splits: true }); continue; }
          cuts.push(g);
        }
        for (const g of cuts.concat([{ from: h.to, to: h.to }])) {
          const parts = s.parts.filter((p) => p.from >= from - 1e-6 && p.to <= g.from + 1e-6);
          const why = [];
          if (parts.some((p) => p.p.layers)) why.push('layers');
          if (parts.length && Math.min(...parts.map((p) => p.p.drawn)) < 0.93) why.push('dashed');
          if (g.from - from < Math.max(0.5, 1.5 * s.t)) why.push('short');
          if (parts.some((p) => p.p.skew > 0.01 + 2 * o.grain)) why.push('skew');
          if (h.broken) why.push('broken');
          if (g.from - from > o.minWall) walls.push({ a: along(h, from), b: along(h, g.from), u: s.u, t: s.t, shut: s.shut, why, openings: h.openings.filter((x) => (x.from + x.to) / 2 > from && (x.from + x.to) / 2 < g.from).map((x) => Object.assign({}, x, { p: along(h, x.from), q: along(h, x.to) })) });
          from = g.to;
        }
      });

      // ---- the ends meet: a wall is drawn to the axis of the wall it ends at
      const others = walls.concat(model.map((w) => Object.assign({ model: true, why: [], openings: [] }, w)));
      const wallIndex = grid(cellFor(others.length ? others.flatMap((w) => [w.a, w.b]) : [[0, 0]]));
      others.forEach((w, i) => wallIndex.add(i, w.a, w.b));
      const moved = walls.map((w, i) => {
        const l = dist(w.a, w.b);
        return [[w.a, -1], [w.b, 1]].map(([e, way]) => {
          let best = null;
          for (const j of wallIndex.near(e, e, o.maxThickness * 1.6 + 0.1)) {
            if (j === i) continue;
            const q = others[j]; const sin = cross(w.u[0], w.u[1], q.u[0], q.u[1]);
            if (Math.abs(sin) < 0.17) continue;
            // Where the two axes cross, the same sum whichever of the two asks.
            const [p, r] = i < j ? [w, q] : [q, w]; const den = cross(p.u[0], p.u[1], r.u[0], r.u[1]);
            const k = cross(r.a[0] - p.a[0], r.a[1] - p.a[1], r.u[0], r.u[1]) / den;
            const x = [p.a[0] + p.u[0] * k, p.a[1] + p.u[1] * k];
            const s = ((x[0] - e[0]) * w.u[0] + (x[1] - e[1]) * w.u[1]) * way;
            const reach = q.t / 2 / Math.abs(sin) + w.t / 2 * Math.abs(Math.sqrt(1 - sin * sin) / sin) + 0.06;
            const m = (x[0] - q.a[0]) * q.u[0] + (x[1] - q.a[1]) * q.u[1]; const room = w.t / 2 / Math.abs(sin) + q.t / 2 * Math.abs(Math.sqrt(1 - sin * sin) / sin) + 0.06;
            if (Math.abs(s) > reach || s < -0.5 * l || m < -room || m > dist(q.a, q.b) + room) continue;
            if (!best || Math.abs(s) < best.s) best = { s: Math.abs(s), x };
          }
          return best ? best.x : e;
        });
      });
      walls.forEach((w, i) => { w.met = moved[i][0] !== w.a || moved[i][1] !== w.b; w.a = moved[i][0]; w.b = moved[i][1]; });
      // Two walls that cross: the shorter ends on the longer from both sides, as the core joins them.
      const cutAt = walls.map(() => /** @type {number[]} */ ([]));
      const crossIndex = grid(cellFor(walls.length ? walls.flatMap((w) => [w.a, w.b]) : [[0, 0]]));
      walls.forEach((w, i) => crossIndex.add(i, w.a, w.b));
      walls.forEach((w, i) => {
        const lw = dist(w.a, w.b);
        for (const j of crossIndex.near(w.a, w.b, 0)) {
          if (j <= i) continue;
          const q = walls[j]; const den = cross(w.u[0], w.u[1], q.u[0], q.u[1]);
          if (Math.abs(den) < 0.17) continue;
          const k = cross(q.a[0] - w.a[0], q.a[1] - w.a[1], q.u[0], q.u[1]) / den; const m = cross(q.a[0] - w.a[0], q.a[1] - w.a[1], w.u[0], w.u[1]) / den; const lq = dist(q.a, q.b);
          if (k < q.t || k > lw - q.t || m < w.t || m > lq - w.t) continue;
          if (lw >= lq) cutAt[j].push(m); else cutAt[i].push(k);
        }
      });
      walls = walls.flatMap((w, i) => {
        if (!cutAt[i].length) return [w];
        const l = dist(w.a, w.b); const stops = [0].concat(cutAt[i].sort((x, y) => x - y), [l]);
        return stops.slice(1).map((to2, k) => {
          const [x, y] = [stops[k], to2]; const at = (s) => [w.a[0] + w.u[0] * s, w.a[1] + w.u[1] * s];
          return Object.assign({}, w, { a: at(x), b: at(y), openings: w.openings.filter((q) => { const m = ((q.p[0] + q.q[0]) / 2 - w.a[0]) * w.u[0] + ((q.p[1] + q.q[1]) / 2 - w.a[1]) * w.u[1]; return m >= x && m < y; }) });
        // A bit between two crossing walls that is all gap is the way between them, no wall.
        }).filter((v) => !v.openings.length || v.openings.some((q) => q.fill) || dist(v.a, v.b) - v.openings.reduce((sum, q) => sum + dist(q.p, q.q), 0) > 0.3);
      });
      // On a photo two short strokes beside each other that reach no wall are a mark or a fitting.
      if (drawing.mixed) walls = walls.filter((w) => w.openings.length || dist(w.a, w.b) >= 0.5 || w.met || !(left.small += 1));
      if (o.photo) walls = walls.filter((w) => w.openings.length || w.t <= 0.25 || dist(w.a, w.b) >= 1.5 || w.met || w.shut || !(left.small += 1));
      if (o.photo) walls = plansOf(walls, left);
      // What the plan shows of the walls below its cut, under a sloping roof.
      const below = spare.filter((it) => it.kind === 'path' && /-seen$/i.test(it.layer) && layers[it.layer.slice(0, -5)] === 'wall');
      if (below.length && below.length <= 20000) walls.push(...low.complete(walls, straight(below), by.space.filter((it) => it.kind === 'path' && it.closed).map((it) => tidyRing(it.pts, 0.002)), o));
      const arcs = shapes.arcsFrom(bows.hosts, o);
      shapes.meet(walls, arcs);
      const out = { walls: [], openings: [], slabs: [], holes: [], spaces: [], columns: [], stairs: [], decks: [], canopies: [], grid: null, left };
      const modelIndex = grid(cellFor(model.length ? model.flatMap((w) => [w.a, w.b]) : [[0, 0]]));
      model.forEach((w, i) => modelIndex.add(i, w.a, w.b));
      const here = (list, p, reach) => (list || []).some((x) => dist(x, p) <= reach);
      const openingsOf = (w, wall, list) => {
        const l = dist(w.a, w.b);
        for (const x of list) {
          let from = (x.p[0] - w.a[0]) * w.u[0] + (x.p[1] - w.a[1]) * w.u[1]; let end = (x.q[0] - w.a[0]) * w.u[0] + (x.q[1] - w.a[1]) * w.u[1];
          let { side, operation } = x;
          // A model's wall drawn the other way: its left is the right here. The hand is the door's own and stays.
          if (from > end) { [from, end] = [end, from]; side = side === 'left' ? 'right' : 'left'; }
          from = Math.max(0, from); end = Math.min(l, end);
          if (end - from < o.minGap) { left.small++; continue; }
          const at = [w.a[0] + w.u[0] * (from + end) / 2, w.a[1] + w.u[1] * (from + end) / 2];
          out.openings.push({ id: 'o' + (out.openings.length + 1), kind: x.fill || 'opening', wall, offset: mm(from), width: mm(end - from), side, operation, block: x.block, at: pt(at), pts: [pt([w.a[0] + w.u[0] * from, w.a[1] + w.u[1] * from]), pt([w.a[0] + w.u[0] * end, w.a[1] + w.u[1] * end])],
            t: mm(w.t), known: !!x.known, splits: !!x.splits, why: x.why, sure: !x.why.length, exists: here((found.openings || []).map((y) => y.at), at, 0.3) });
        }
      };
      /** The openings of a curved wall, their places reckoned along it from its start. */
      const openingsRound = (h, wall, list) => {
        for (const x of list) {
          let [from, end] = [h.s.on(x.p)[0], h.s.on(x.q)[0]]; if (from > end) [from, end] = [end, from];
          from = Math.max(0, from); end = Math.min(h.to, end); const width = end - from;
          if (width < o.minGap || width / 2 >= h.s.r - h.s.t / 2) { left.small++; continue; }
          const [p, at, q] = [from, from + width / 2, end].map((y) => pt(h.s.at(y)));
          out.openings.push({ id: 'o' + (out.openings.length + 1), kind: x.fill || 'opening', wall, offset: mm(h.back ? h.to - end : from), width: mm(width), side: h.back ? (x.side === 'left' ? 'right' : 'left') : x.side, operation: x.operation, block: x.block, at, pts: [p, q], through: at,
            t: mm(h.s.t), known: !!x.known, back: !!h.back, splits: !!x.splits, why: x.why, sure: !x.why.length, exists: here((found.openings || []).map((y) => y.at), at, 0.3) });
        }
      };
      for (const w of walls) {
        const a = pt(w.a); const b = pt(w.b); const l = dist(a, b);
        if (l < o.minWall) { left.small++; continue; }
        const id = 'w' + (out.walls.length + 1);
        // The model has it already: a wall on the same line over most of its length.
        const twin = modelIndex.near(w.a, w.b, 0.1).map((i) => model[i]).find((q) => {
          if (Math.abs(cross(w.u[0], w.u[1], q.u[0], q.u[1])) > 0.03) return false;
          const e = [w.a, w.b].map((p) => [(p[0] - q.a[0]) * q.u[0] + (p[1] - q.a[1]) * q.u[1], cross(q.u[0], q.u[1], p[0] - q.a[0], p[1] - q.a[1])]);
          return e.every((x) => Math.abs(x[1]) < 0.1) && Math.min(q.l, Math.max(e[0][0], e[1][0])) - Math.max(0, Math.min(e[0][0], e[1][0])) >= 0.7 * l;
        });
        out.walls.push({ id, kind: 'wall', start: a, end: b, t: mm(w.t), length: mm(l), why: w.why, sure: !w.why.length, exists: !!twin, ...(w.low ? { off: true } : {}) });
        if (twin) openingsOf(twin, { model: twin.id }, w.openings.filter((x) => x.fill)); else openingsOf({ a, b, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], t: w.t }, { find: id }, w.openings);
      }
      const step = o.grain > 0.004 ? 0.005 : 0.001;
      for (const w of arcs) {
        const [a, m, b] = [0, 0.5, 1].map((k) => pt(shapes.onArc(w, w.from + w.sweep * k)));
        const twin = rounded.find((q) => [a, m, b].every((p) => q.pts.some((x, i) => i > 0 && toSeg(p, [q.pts[i - 1], x]) <= 0.1)));
        const id = 'w' + (out.walls.length + 1); const had = twin && shapes.hostOf(twin);
        out.walls.push({ id, kind: 'wall', start: a, through: m, end: b, t: mm(o.grain ? Math.round(w.t / step) * step : w.t), length: mm(w.r * w.sweep), why: ['bent'], sure: false, exists: !!twin });
        if (had) openingsRound(had, { model: twin.id }, w.openings.filter((x) => x.fill)); else openingsRound(shapes.host(w.c, w.r, w.t, w.from, w.sweep), { find: id }, w.openings);
      }
      for (const h of hosts) if (h.model && h.s.at) openingsRound(h, { model: h.model.id }, h.openings.map((x) => Object.assign({}, x, { p: along(h, x.from), q: along(h, x.to) }))); else if (h.model) openingsOf(h.model, { model: h.model.id }, h.openings.map((x) => Object.assign({}, x, { p: along(h, x.from), q: along(h, x.to) })));

      // ---- closed outlines
      /** The outlines of a role: closed as drawn, closed over a small gap, a hatch's edge, circles, and loose lines that close. */
      const outlinesOf = (list, inner) => {
        const rings = []; const loose = [];
        const push = (ring, extra) => { if (ring.length >= 3) rings.push(Object.assign({ ring: areaOf(ring) < 0 ? ring.slice().reverse() : ring, gap: 0 }, extra)); };
        for (const it of list) {
          if (it.kind === 'text') continue;
          if (it.kind === 'circle') { push(it.pts, { circle: { c: it.c, r: it.r }, curved: true }); continue; }
          if (it.kind === 'hatch' || it.closed) { push(tidyRing(it.pts, 0.002), { curved: !!(it.curves || []).length || it.kind === 'curve' }); continue; }
          const gap = it.pts.length > 3 ? dist(it.pts[0], it.pts[it.pts.length - 1]) : Infinity;
          if (gap <= o.outlineGap) { push(tidyRing(it.pts, Math.max(0.002, Math.min(gap, 0.002))), { gap, curved: !!(it.curves || []).length }); continue; }
          for (let i = 0; i + 1 < it.pts.length; i++) loose.push([it.pts[i], it.pts[i + 1]]);
        }
        const got = areas(loose.filter((s) => dist(s[0], s[1]) > 1e-4), o.outlineGap);
        for (const x of inner ? got.inner : got.outer) push(tidyRing(x.ring, 0.002), { gap: x.gap });
        // Drawn twice (an outline and its hatch): once is enough.
        const kept = []; const index = grid(1);
        for (const r of rings.sort((x, y) => x.gap - y.gap)) {
          r.area = Math.abs(areaOf(r.ring)); r.centre = centreOf(r.ring);
          if (index.near(r.centre, r.centre, 0.05).some((i) => dist(kept[i].centre, r.centre) <= 0.05 && Math.abs(kept[i].area - r.area) <= 0.05 * r.area)) continue;
          index.add(kept.length, r.centre, r.centre); kept.push(r);
        }
        return kept;
      };
      const reasons = (r) => (r.gap > o.exact ? ['closed'] : []).concat(r.curved && !r.circle ? ['curved'] : []);
      const twinRing = (list, r) => (list || []).some((x) => Math.abs(Math.abs(areaOf(x)) - r.area) <= 0.1 * r.area && dist(centreOf(x), r.centre) <= 0.15);

      const slabs = outlinesOf(by.slab, false).filter((r) => { if (r.area < o.minArea) { left.small++; return false; } if (crossed(r.ring)) { left.crossed++; return false; } return true; }).sort((x, y) => y.area - x.area);
      for (const r of slabs) {
        // Inside another outline it is a hole in it; inside a hole, a slab again.
        const around = slabs.filter((q) => q !== r && q.area > r.area && r.ring.every((p) => inside(q.ring, [p[0] + (r.centre[0] - p[0]) * 1e-6, p[1] + (r.centre[1] - p[1]) * 1e-6])));
        const ring = r.ring.length > 500 ? tidyRing(r.ring, 0.01) : r.ring;
        const why = reasons(r);
        if (around.length % 2) { const host = around.sort((x, y) => x.area - y.area)[0]; r.hole = true; out.holes.push({ id: 'h' + (out.holes.length + 1), kind: 'hole', slab: host.id, ring: ring.map(pt), area: r.area, gap: r.gap, why, sure: !why.length, exists: false }); continue; }
        r.id = 's' + (out.slabs.length + 1);
        out.slabs.push({ id: r.id, kind: 'slab', ring: ring.map(pt), area: r.area, gap: r.gap, why, sure: !why.length, exists: twinRing(found.slabs, r) });
      }

      for (const r of outlinesOf(by.column, false)) {
        const long = Math.max(...r.ring.map((p) => dist(p, r.centre))) * 2;
        if (long < o.minColumn) { left.small++; continue; }
        if (long > o.maxColumn * 1.5) { left.big++; continue; }
        if (crossed(r.ring)) { left.crossed++; continue; }
        const why = reasons(r).filter((x) => x !== 'curved'); const shape = columnShape(r);
        if (shape.profile === 'polygon') why.push('shape');
        out.columns.push(Object.assign({ id: 'c' + (out.columns.length + 1), kind: 'column', ring: r.ring.map(pt), gap: r.gap, why, sure: !why.length, exists: (found.columns || []).some((x) => inside(x, r.centre) || dist(centreOf(x), r.centre) < 0.1) }, shape));
      }

      // A page whose pens say nothing of what they draw: a stair is told by its risers, its walking line and its words, and only one that has some of them is.
      if (drawing.mixed && !by.stair.length && !picked && spare.length) {
        const thin = spare.filter((x) => x.kind !== 'arc'); const segs = straight(thin).filter((s) => { const l = dist(s[0], s[1]); return l > 0.05 && l < 12; });
        if (segs.length <= 20000) { const got = stairs.find(segs, thin, labels, { grain: o.grain, rise: options.rise, existing: found.stairs }); out.stairs = got.stairs.filter((x) => !x.unmade && !x.why.includes('noway') && x.width >= 0.6 && x.width <= 4 && x.going >= 0.2 && x.going <= 0.4).map((x, i) => Object.assign(x, { id: 't' + (i + 1) })); }
      }
      // ---- stairs
      if (by.stair.length) {
        const got = stairs.find(straight(by.stair).filter((s) => dist(s[0], s[1]) > 1e-3), by.stair.filter((x) => x.kind !== 'text'), labels, { grain: o.grain, rise: options.rise, existing: found.stairs });
        out.stairs = got.stairs; left.treads = got.left;
      }

      // ---- rooms: named by the texts in them, and made where walls enclose them
      const enclosed = rooms(out.walls.filter((w) => !w.exists && !w.off).map(axisOf).concat(model.map((w) => [w.a, w.b]), rounded.map((w) => w.pts)));
      // A PDF's texts lie together, but each may say its own layer: where the rooms' has their names, what stands on the others is no name.
      const said = by.label.filter((x) => x.kind === 'text'); const own = said.filter((x) => x.own && guess(x.own, false) === 'label'); const tags = own.some((x) => roomName([String(x.text)]).name) ? own : said;
      const names = by.label.length ? tags : by.space.some((x) => x.kind === 'text') ? by.space.filter((x) => x.kind === 'text') : picked ? labels : [];
      const inFace = new Map(); const numbers = new Set(); const thick = out.walls.filter((w) => !w.exists && !w.off).map((w) => ({ pts: axisOf(w), t: w.t })).concat(model.map((w) => ({ pts: [w.a, w.b], t: w.t })), rounded.map((w) => ({ pts: w.pts, t: w.t || 0.2 })));
      for (const r of outlinesOf(by.space, true).sort((x, y) => x.centre[1] - y.centre[1] || x.centre[0] - y.centre[0])) {
        if (r.area < 0.5) { left.small++; continue; }
        if (crossed(r.ring)) { left.crossed++; continue; }
        const at = pointIn(r.ring); const why = reasons(r).filter((x) => x !== 'curved');
        const text = linesOf(namesOf(names.filter((x) => inside(r.ring, x.c))));
        const named = roomName(text);
        if (!named.name && !named.number) why.push('noname');
        if (named.number && numbers.has(named.number)) { why.push('twin'); named.number = ''; }
        if (named.number) numbers.add(named.number);
        const face = enclosed(at);
        if (face < 0) why.push('open'); else inFace.set(face, (inFace.get(face) || 0) + 1);
        out.spaces.push({ id: 'r' + (out.spaces.length + 1), kind: 'space', ring: r.ring.map(pt), at: pt(at), area: r.area, gap: r.gap, name: named.name, number: named.number, why, face, sure: false, off: false, own: false, exists: (found.spaces || []).some((x) => inside(x, at)) });
      }
      // A room nobody has drawn the outline of (a printed plan) is what the walls enclose round its text; without a name there is none.
      // A number on a dimension line is a measure: no room's, where the room has another.
      const measured = (x) => { const v = Number(x.text) / 1000; return /^\d{4,5}$/.test(x.text) && spare.concat(items).some((y) => y.kind === 'path' && !y.closed && y.pts.some((p, i) => { const q = y.pts[i + 1]; if (!q || dist(p, q) < 0.95 * v) return false; const k = Math.abs(q[0] - p[0]) < 0.01 ? 0 : Math.abs(q[1] - p[1]) < 0.01 ? 1 : -1; return k >= 0 && Math.abs(p[k] - x.c[k]) < 1.6 * x.h && Math.min(p[1 - k], q[1 - k]) < x.c[1 - k] - 0.3 * v && Math.max(p[1 - k], q[1 - k]) > x.c[1 - k] + 0.3 * v; })); };
      const loose = new Map(); const beside = new Set(tags.filter(measured)); for (const x of tags) { const i = enclosed(x.c); if (i >= 0 && !inFace.has(i)) loose.set(i, (loose.get(i) || []).concat(x)); }
      for (const [i, texts] of Array.from(loose, ([k, list]) => /** @type {[number, any[]]} */ ([k, namesOf(list.some((x) => !beside.has(x) && /^\S*\d/.test(x.text)) ? list.filter((x) => !beside.has(x)) : list)])).sort((x, y) => x[1][0].c[1] - y[1][0].c[1] || x[1][0].c[0] - y[1][0].c[0])) {
        const lines = linesOf(texts); const named = roomName(lines);
        if (!named.name) continue;
        const why = named.lines > 3 || named.name.length > 40 ? ['texts'] : []; if (named.number && numbers.has(named.number)) { why.push('twin'); named.number = ''; } if (named.number) numbers.add(named.number);
        const at = texts[0].c; const ring = toFaces(enclosed.faces[i], thick); inFace.set(i, 1);
        out.spaces.push({ id: 'r' + (out.spaces.length + 1), kind: 'space', ring: ring.map(pt), at: pt(at), area: Math.abs(areaOf(ring)), gap: 0, name: named.name, number: named.number, why, face: i, sure: false, off: false, own: false, exists: (found.spaces || []).some((x) => inside(x, at)) });
      }
      // What the drawing does not show the side of faces outwards, where one side of it is a room or walls all round and the other is not.
      const insides = out.spaces.map((x) => x.ring); const within = (p) => enclosed(p) >= 0 || insides.some((r) => inside(r, p));
      for (const x of out.openings) {
        if (!x.known && x.kind !== 'opening') {
          const [p, q] = x.pts; const l = dist(p, q) || 1; const n = [-(q[1] - p[1]) / l * (x.t / 2 + 0.15), (q[0] - p[0]) / l * (x.t / 2 + 0.15)];
          const [onLeft, onRight] = [1, -1].map((s) => within([x.at[0] + s * n[0], x.at[1] + s * n[1]]));
          if (onLeft !== onRight) x.side = onLeft === !!x.back ? 'left' : 'right';
        }
        delete x.known; delete x.back;
      }
      // A room without walls of its own all round (a kitchen open to the living room) is as large as it is drawn, unless it lies in another.
      const drawn = out.spaces.filter((x) => !x.exists);
      const over = (a, b) => [a.at].concat(a.ring.map((p) => { const l = dist(p, a.at) || 1; const k = Math.min(0.5, 0.02 / l); return [p[0] + k * (a.at[0] - p[0]), p[1] + k * (a.at[1] - p[1])]; })).some((p) => inside(b.ring, p));
      for (const x of out.spaces) if (inFace.get(x.face) > 1) x.why.push('shared');
      for (const x of out.spaces) {
        if (x.why.includes('open') || x.why.includes('shared')) { x.own = !drawn.some((y) => y !== x && (over(x, y) || over(y, x))); x.off = !x.own || (x.why.includes('open') && !x.name && !x.number); }
        x.sure = !x.why.length; delete x.face;
      }
      porches(out, model, said.concat(picked ? labels : []), found);
      // A page's texts lie on a layer of their own, the axes' too.
      const tagged = by.grid.some((x) => x.kind === 'text') ? [] : by.label.filter((x) => x.kind === 'text');
      // The grid of a page whose pens say nothing: the lines that go straight out from a ring with a name in it.
      if (drawing.mixed && !by.grid.length && !picked) {
        const rings = spare.filter((x) => x.kind === 'circle' && x.r >= 0.15 && x.r <= 2 && labels.some((y) => dist(y.c, x.c) < 0.6 * x.r && /^[A-ZÅÄÖ0-9][A-ZÅÄÖ0-9.']{0,3}$/i.test(String(y.text).trim())));
        const lines = rings.length < 2 ? [] : spare.filter((x) => x.kind === 'path' && !x.closed && x.pts.length === 2 && dist(x.pts[0], x.pts[1]) > 1 && rings.some((r) => [x.pts, [x.pts[1], x.pts[0]]].some(([a, b]) => { const l = dist(a, b); const d = dist(a, r.c); return d > 0.8 * r.r && d < 1.6 * r.r && Math.abs(cross((b[0] - a[0]) / l, (b[1] - a[1]) / l, r.c[0] - a[0], r.c[1] - a[1])) < 0.15 * r.r; })));
        by.grid.push(...rings, ...lines);
      }
      out.grid = gridOf(by.grid.concat(tagged, picked && options.picked && options.picked.role === 'grid' ? labels.filter((x) => !x.at) : []), straight(by.grid, 'grid'), o, left, found.tags || [], found.lines || []);
      return out;
    }
    /**
     * A room's outline along the middle of its walls, moved in to their faces: what the room is measured by.
     * @param {number[][]} ring @param {Array<{pts: number[][], t: number}>} walls @returns {number[][]}
     */
    function toFaces(ring, walls) {
      const turn = areaOf(ring) < 0 ? -1 : 1; const near = (p, a, b) => { const l = dist(a, b); if (l < 1e-6) return dist(p, a); const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l))); return dist(p, [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]); };
      const lines = ring.map((p, i) => [p, ring[(i + 1) % ring.length]]).filter(([p, q]) => dist(p, q) > 1e-3).map(([p, q]) => {
        const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let t = 0; let best = 0.06;
        for (const w of walls) for (let i = 1; i < w.pts.length; i++) { const d = near(m, w.pts[i - 1], w.pts[i]); if (d < best) { best = d; t = w.t; } }
        const l = dist(p, q); const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const n = [-u[1] * turn * t / 2, u[0] * turn * t / 2]; return { p: [p[0] + n[0], p[1] + n[1]], q: [q[0] + n[0], q[1] + n[1]], u };
      });
      const out = lines.flatMap((b, i) => {
        const a = lines[(i + lines.length - 1) % lines.length]; const c = cross(a.u[0], a.u[1], b.u[0], b.u[1]); if (Math.abs(c) < 0.05) return dist(a.q, b.p) < 1e-3 ? [b.p] : [a.q, b.p];
        const k = cross(b.p[0] - a.p[0], b.p[1] - a.p[1], b.u[0], b.u[1]) / c; return [[a.p[0] + k * a.u[0], a.p[1] + k * a.u[1]]];
      });
      // Walls thicker than the room is wide leave nothing to measure: then the outline stays.
      return out.length >= 3 && areaOf(out) * turn > 0 && !crossed(out) ? out : ring;
    }
    /** A wall's line as points: its ends, and for a curved one points along it. */
    const axisOf = (w) => (w.through ? shapes.bent(w.start, w.through, w.end) : [w.start, w.end]);
    /** Which of the areas the walls' axes enclose a point lies in, or -1. @param {Array<number[][]>} axes */
    function rooms(axes) {
      const faces = areas(axes.flatMap((l) => l.slice(1).map((p, i) => [l[i], p])), 0.05).inner.map((x) => x.ring);
      return Object.assign((p) => faces.findIndex((r) => inside(r, p)), { faces });
    }
    /** What words on a terrace say: that it has a deck, and that something covers it. */
    const DECK = /altan|trall|uteplats|uteplass|terr?ass|terrace|verand|porch|decking|(?<!\p{L})deck(?!\p{L})|holzdeck|dielen|terassi/iu;
    const COVER = /(?<!\p{L})(?:under )?tak(?!\p{L})|sk[äæ]rmtak|överbygg|overbygg|canopy|covered|(?<!\p{L})roof|überdach|vordach|(?<!\p{L})dach|katos|katettu/iu;
    const BOARD = /(?:trall|deck\p{L}*|dielen?|terrassen\p{L}*)\D{0,12}(\d{2})\s*[x×]\s*\d{2,3}(?!\d)/iu;
    /**
     * The columns outside the outer walls (P-2972): each says so, with the words that stand there. Two or more in a row along a wall, with words that tell of a deck
     * or a cover, give those too, from the wall to the columns' outer side: how far they reach and how high the cover lies is assumed, so neither is ever sure.
     * @param {any} out @param {any[]} model the walls the model has @param {any[]} texts @param {any} found what the model has
     */
    function porches(out, model, texts, found) {
      const walls = out.walls.filter((w) => !w.exists && !w.off && !w.through).map((w) => ({ a: w.start, b: w.end, t: w.t })).concat(model).filter((w) => dist(w.a, w.b) > 0.5);
      const rings = areas(walls.map((w) => [w.a, w.b]), 0.05).outer.map((x) => x.ring); if (!rings.length || !out.columns.length) return;
      /** Where a point lies along a wall and how far out from its face; the side away from the house. */
      const by = (w, p) => { const l = dist(w.a, w.b); const u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l]; const d = [p[0] - w.a[0], p[1] - w.a[1]]; return { u, l, x: d[0] * u[0] + d[1] * u[1], y: d[1] * u[0] - d[0] * u[1] }; };
      const outside = (p) => !rings.some((r) => inside(r, p)); const free = (p) => outside(p) && walls.every((w) => { const q = by(w, p); return q.x < -w.t || q.x > q.l + w.t || Math.abs(q.y) > w.t / 2 + 0.02; });
      const rows = [];
      for (const c of out.columns) {
        if (!free(c.at)) continue;
        c.outside = true; let best = null;
        for (const w of walls) {
          const q = by(w, c.at); const side = Math.sign(q.y); const y = Math.abs(q.y) - w.t / 2; if (q.x < -0.5 || q.x > q.l + 0.5 || y < 0.3 || y > 6 || (best && y >= best.y)) continue;
          // The wall stands between the house and the column.
          const m = [w.a[0] + q.u[0] * Math.min(q.l - 0.1, Math.max(0.1, q.x)), w.a[1] + q.u[1] * Math.min(q.l - 0.1, Math.max(0.1, q.x))]; if (!outside([m[0] - q.u[1] * side * 0.1, m[1] + q.u[0] * side * 0.1])) continue;
          best = { w, side, y };
        }
        if (!best) continue;
        const row = rows.find((r) => r.side === best.side && Math.abs(r.y - best.y) < 0.15 && [best.w.a, best.w.b].every((p) => Math.abs(by(r.w, p).y) < 0.05)); if (row) row.list.push(c); else rows.push({ ...best, list: [c] });
      }
      for (const r of rows) {
        const pts = r.list.flatMap((c) => c.ring).map((p) => by(r.w, p)); const { u } = pts[0]; const [x0, x1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))]; const [y0, y1] = [r.w.t / 2, Math.max(...pts.map((p) => p.y * r.side))];
        const place = (x, y) => pt([r.w.a[0] + u[0] * x - u[1] * y * r.side, r.w.a[1] + u[1] * x + u[0] * y * r.side]);
        const near = texts.filter((x) => { const q = by(r.w, x.c); return outside(x.c) && q.x > x0 - 1 && q.x < x1 + 1 && q.y * r.side > y0 - 0.2 && q.y * r.side < y1 + 1; }); const words = near.map((x) => String(x.text)).filter((x) => DECK.test(x) || COVER.test(x));
        const said = words.join(' ').replace(/\s+/g, ' ').trim().slice(0, 120); if (!said) continue;
        for (const c of r.list) c.said = said;
        if (r.list.length < 2) continue;
        let ring = [place(x0, y0), place(x1, y0), place(x1, y1), place(x0, y1)]; if (areaOf(ring) < 0) ring = ring.reverse();
        const mid = place((x0 + x1) / 2, (y0 + y1) / 2); const area = Math.abs(areaOf(ring)); const has = (list) => (list || []).some((x) => inside(x, mid)); const one = { ring, area, gap: 0, said, sure: false };
        if (DECK.test(said) && !out.slabs.some((x) => inside(x.ring, mid))) {
          const board = BOARD.exec(said); const t = board ? Number(board[1]) / 1000 : 0; const thick = t >= 0.015 && t <= 0.06;
          out.decks.push({ id: 'd' + (out.decks.length + 1), kind: 'deck', ...one, thickness: thick ? t : 0.045, why: ['reach'].concat(thick ? [] : ['deckthick']), exists: has(found.slabs) });
        }
        if (COVER.test(said)) out.canopies.push({ id: 'k' + (out.canopies.length + 1), kind: 'canopy', ...one, why: ['reach', 'cover'], exists: has(found.roofs) });
      }
    }
    /** A column's profile: a circle, a rectangle in its own direction, or its outline. */
    function columnShape(r) {
      if (r.circle) return { profile: 'circle', at: pt(r.circle.c), radius: mm(r.circle.r), rotation: 0 };
      const ring = r.ring; const d = ring.map((p) => dist(p, r.centre)); const mean = d.reduce((a, b) => a + b, 0) / d.length;
      if (ring.length >= 12 && d.every((x) => Math.abs(x - mean) < 0.02 * mean)) return { profile: 'circle', at: pt(r.centre), radius: mm(mean), rotation: 0 };
      if (ring.length === 4) {
        const e = ring.map((p, i) => { const q = ring[(i + 1) % 4]; return [q[0] - p[0], q[1] - p[1]]; }); const l = e.map((v) => Math.hypot(v[0], v[1]));
        if (e.every((v, i) => { const w = e[(i + 1) % 4]; return Math.abs(v[0] * w[0] + v[1] * w[1]) < 0.02 * l[i] * l[(i + 1) % 4]; })) {
          let a = Math.atan2(e[0][1], e[0][0]) / RAD; let [x, y] = [(l[0] + l[2]) / 2, (l[1] + l[3]) / 2];
          while (a > 45.0001) { a -= 90; [x, y] = [y, x]; } while (a <= -45.0001) { a += 90; [x, y] = [y, x]; }
          return { profile: 'rectangle', at: pt(r.centre), x: mm(x), y: mm(y), rotation: Math.round(a * 1000) / 1000 || 0 };
        }
      }
      return { profile: 'polygon', at: pt(r.centre), rotation: 0 };
    }
    /** The texts as lines, from the top. */
    const linesOf = (texts) => texts.flatMap((x) => String(x.text).split('\n')).map((x) => x.trim()).filter(Boolean);
    /**
     * The texts in a room that name it, from the top: those that stand together with a room's number, line by line, when one of them is
     * its name; a mark on the fittings elsewhere in the room is none. Without such a number they all are.
     */
    function namesOf(texts) {
      const list = texts.slice().sort((x, y) => y.c[1] - x.c[1] || x.c[0] - y.c[0]); if (list.length < 2) return list;
      const wide = (x) => Math.max(...String(x.text).split('\n').map((l) => l.length)) * 0.3 * x.h; const tall = (x) => String(x.text).split('\n').length;
      const same = groups(list.length);
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const [p, q] = [list[i], list[j]]; const h = Math.max(p.h, q.h) || 0.2;
        if (Math.abs(p.c[1] - q.c[1]) <= h * (1.4 + (tall(p) + tall(q)) / 2) && Math.abs(p.c[0] - q.c[0]) <= wide(p) + wide(q) + h) same.join(i, j);
      }
      const whole = same.lists().filter((ids) => { const n = roomName(linesOf(ids.map((i) => list[i]))); return n.number && n.name; });
      return whole.length ? whole.flat().sort((x, y) => x - y).map((i) => list[i]) : list;
    }
    /** A room's number and name among the lines of text in it; an area, a height or a scale is neither. */
    function roomName(lines) {
      let number = ''; const name = []; let n = 0;
      for (const line of lines) {
        if (/^[a-zåäö.:= ]*\d+([.,]\d+)?\s*(m2|m²|kvm|m\^2|mm|cm|m)\s*$/i.test(line) || /^[+±-]\s?\d/.test(line) || /^(upp|ned|up|down|dn|auf|ab)?\s*\d{1,2}\s*(st|stg|steg|trappsteg|trin|trinn|stufen|r|risers?)\.?$/i.test(line)) continue; n++;
        const both = /^([A-ZÅÄÖ]{0,3}[-.]?\d{1,5}[A-Z]?)\s+([^\d].*)$/i.exec(line);
        if (!number && both) { number = both[1]; name.push(both[2]); } else if (!number && /^[A-ZÅÄÖ]{0,3}[-. ]?\d{1,5}([-.]\d{1,4})*[A-Z]?$/i.test(line)) number = line; else if (/[a-zåäöæø]/i.test(line)) name.push(line);
      }
      return { number: number.slice(0, 60), name: name.join(' ').replace(/\s+/g, ' ').slice(0, 200), lines: n };
    }

    // ---- axes and their labels
    /**
     * A grid of straight axes in two directions with the labels at their ends. An axis without a label gets the next free one and says
     * so; axes in a third direction are left out, since IFC's rows of axes do not cross themselves.
     */
    function gridOf(items, segs, o, left, tags, elsewhere) {
      // A line of the same name in the same place, in a grid of another storey, is the building's own: no second one is made.
      const drawnAlready = (tag, a, b) => elsewhere.some((y) => { const l = dist(a, b) || 1; return y.tag === String(tag).trim().toUpperCase() && Math.abs((b[0] - a[0]) * y.u[1] - (b[1] - a[1]) * y.u[0]) / l < 0.01 && Math.abs((a[0] - y.c[0]) * y.u[1] - (a[1] - y.c[1]) * y.u[0]) < 0.05; });
      const bubbles = items.filter((x) => x.kind === 'circle');
      const inBubble = (p) => bubbles.some((b) => dist(p, b.c) <= b.r * 1.02);
      const lines = runsOf(segs.filter((s) => !(inBubble(s[0]) && inBubble(s[1]))), Object.assign({}, o, { off: 0.01 }), 0.7).filter((r) => r.l >= 1);
      if (!lines.length) return null;
      const texts = items.filter((x) => x.kind === 'text' && /^[A-ZÅÄÖÆØ0-9][A-ZÅÄÖÆØ0-9.'’:/-]{0,5}$/i.test(String(x.text).trim()))
        .map((x) => { const b = bubbles.find((q) => dist(q.c, x.c) <= q.r); return { text: String(x.text).trim(), c: b ? b.c : x.c, r: b ? b.r : 0, h: x.h || 0.2 }; });
      const pairs = [];
      lines.forEach((l, i) => { for (const [e, way] of [[l.a, -1], [l.b, 1]]) for (const [k, x] of texts.entries()) {
        const s = ((x.c[0] - e[0]) * l.u[0] + (x.c[1] - e[1]) * l.u[1]) * way; const p = Math.abs(cross(l.u[0], l.u[1], x.c[0] - e[0], x.c[1] - e[1]));
        const reach = x.r ? x.r * 2.5 + 0.1 : 5 * x.h; const wide = x.r ? x.r * 0.6 : 1.2 * x.h;
        if (s >= -Math.max(x.r, x.h) * 1.1 && s <= reach && p <= wide) pairs.push({ d: Math.abs(s) + p * 3, i, k, way });
      } });
      pairs.sort((x, y) => x.d - y.d);
      const usedText = new Set(); const ends = lines.map(() => ({}));
      for (const p of pairs) { if (usedText.has(p.k) || ends[p.i][p.way]) continue; usedText.add(p.k); ends[p.i][p.way] = texts[p.k].text; }
      const axes = lines.map((l, i) => { const list = [ends[i][-1], ends[i][1]].filter(Boolean); return { l, tag: list[0] || '', why: /** @type {string[]} */ (list.length === 2 && list[0] !== list[1] ? ['labels'] : []) }; });
      // The two directions with the most axes.
      const dirs = [];
      for (const x of axes) { const d = dirs.find((y) => Math.abs(cross(y.u[0], y.u[1], x.l.u[0], x.l.u[1])) < 0.02); if (d) d.list.push(x); else dirs.push({ u: x.l.u, list: [x] }); }
      dirs.sort((x, y) => y.list.length - x.list.length || y.list[0].l.l - x.list[0].l.l);
      for (const d of dirs.slice(2)) left.direction += d.list.length;
      if (dirs.length < 2) { left.alone = axes.length; return null; }
      const letters = (d) => d.list.filter((x) => /^[A-ZÅÄÖ]/i.test(x.tag)).length - d.list.filter((x) => /^\d/.test(x.tag)).length;
      const two = dirs.slice(0, 2).sort((x, y) => letters(y) - letters(x) || Math.abs(x.u[1]) - Math.abs(y.u[1]));
      const seen = new Set(); const all = [];
      two.forEach((d, i) => {
        // The axes in their order across, the way the first one is drawn turned to the right or up.
        const u = d.u[0] < -1e-6 || (Math.abs(d.u[0]) <= 1e-6 && d.u[1] < 0) ? [-d.u[0], -d.u[1]] : d.u;
        const place = (x) => cross(u[0], u[1], x.l.a[0], x.l.a[1]) * (Math.abs(u[0]) > 0.7 ? 1 : -1);
        for (const x of d.list.sort((a, b) => place(a) - place(b))) {
          if (x.tag && seen.has(x.tag)) { x.why.push('twin'); x.tag = ''; }
          if (x.tag) seen.add(x.tag); else if (!x.why.length) x.why.push('nolabel');
          const flip = x.l.u[0] * u[0] + x.l.u[1] * u[1] < 0;
          all.push({ id: 'g' + (all.length + 1), kind: 'axis', dir: i ? 'v' : 'u', tag: x.tag, start: pt(flip ? x.l.b : x.l.a), end: pt(flip ? x.l.a : x.l.b), why: x.why, sure: !x.why.length, exists: !!x.tag && (tags.includes(x.tag) || drawnAlready(x.tag, x.l.a, x.l.b)) });
        }
      });
      for (const x of all) {
        if (x.tag) continue;
        left.nolabel++;
        for (let n = 0; !x.tag; n++) { const tag = x.dir === 'v' ? String(n + 1) : (n >= 26 ? String.fromCharCode(64 + Math.floor(n / 26)) : '') + String.fromCharCode(65 + n % 26); if (!seen.has(tag)) { x.tag = tag; seen.add(tag); } }
      }
      return { axes: all };
    }

    /**
     * The drawing's entities near a point or in a box (in the drawing's units): their ids and lines, for a person who points them out.
     * @param {any} drawing @param {{at?: number[], reach?: number, box?: number[]}} q
     */
    function pick(drawing, q) {
      const hit = new Map();
      const add = (it) => { if (!hit.has(it.id)) hit.set(it.id, []); };
      let best = null; let near = q.reach || 0;
      for (const it of drawing.items) {
        const pts = it.kind === 'text' ? [it.c] : it.pts;
        if (!pts || !pts.length) continue;
        if (q.box) { if (pts.every((p) => p[0] >= q.box[0] && p[0] <= q.box[2] && p[1] >= q.box[1] && p[1] <= q.box[3])) add(it); continue; }
        for (let i = 0; i < Math.max(1, pts.length - 1); i++) { const d = toSeg(q.at, [pts[i], pts[Math.min(i + 1, pts.length - 1)]]); if (d <= near) { near = d; best = it; } }
      }
      if (best) add(best);
      for (const it of drawing.items) if (hit.has(it.id) && it.pts && it.pts.length) hit.get(it.id).push(it.pts);
      return Array.from(hit.entries()).map(([id, lines]) => ({ id, lines }));
    }
    return { ROLES, BLOCK_ROLES, DEFAULTS, guess, summarise, recognise, rooms, axisOf, along: shapes.along, areas, pick, inside, areaOf: (r) => Math.abs(areaOf(r)) };
  }

  D.define('data/drawing-parts', ['data/dxf', 'data/drawing-shapes', 'data/drawings-apart', 'data/drawing-low-walls', 'data/drawing-stairs'], (dxf, shapes, apart, low, stairs) => {
    /** Steps laid together, which only who makes elements of a drawing needs, and loads (the group model-new). */
    const many = () => { if (!D.has('ai/many-steps')) throw new Error('drawing-parts: the group model-new is not loaded'); return D.require('ai/many-steps'); };
    const kernel = dataspatiumDrawingParts(shapes.make, low.make, stairs.make);
    const mm = (v) => Math.round(v * 1000) / 1000;
    /** A door's or a window's width to 5 mm: finer than that is how the lines were drawn, and coarser loses a door of 885. */
    const to5 = (v) => Math.round(v * 200) / 200;
    /** The openings that are filled. */
    const FILLS = ['door', 'window'];
    /** How near a type's width or thickness must be to be the drawing's (Chief Architect takes 25 mm for a wall). */
    const TYPE_NEAR = 0.01;
    /** The lines handed to the worker at a time. */
    const LOT = 5000;
    /** The most parts one step relates to an approval (the core's limit max_ids). */
    const MARKED = 500;

    /**
     * A session on a drawing, in a worker of its own that holds it: `summary` (the layers and blocks with what they seem to be,
     * and `drawings`, those that lie apart in the file),
     * `recognise(options)` (the finds, kernel `recognise`), `pick(q)` and `close()`.
     * @param {string|any} source the DXF file, or a drawing already read (data/pdf-lines, data/scan-lines) @param {number} [factor] metres per drawing unit
     */
    async function open(source, factor = 1) {
      const worker = dxf.createWorker(shapes.source + '\n' + apart.source + '\n' + low.source + '\n' + stairs.source + '\n' + dataspatiumDrawingParts.toString());
      try {
        // A page can have a million lines: handed over in lots, so that the page is never held up.
        const items = typeof source === 'string' ? [] : source.items;
        for (let i = 0; i < items.length; i += LOT) await worker.call({ type: 'hold', first: i === 0, drawing: Object.assign({}, source, { items: [] }), items: items.slice(i, i + LOT) });
        const summary = await worker.call(Object.assign({ type: 'parts', factor }, typeof source === 'string' ? { text: source } : {}));
        return { summary, recognise: (options) => worker.call({ type: 'recognise', options }), pick: (query) => worker.call({ type: 'pick', query }), /** The drawing's lines and texts, as data/drawing-storey reads them; with all, its curves and blocks too, as data/drawing-heights does. */ lines: async (all = false) => (typeof source === 'string' ? worker.call({ type: 'lines', all }) : source), close: () => worker.stop() };
      } catch (err) { worker.stop(); throw err; }
    }

    /** The groups the finds of walls, doors and windows go in, by their measure to 5 mm (a wall's to 1), with what they have in common. */
    function sizesOf(finds) {
      const walls = new Map(); const fills = new Map();
      const put = (map, key, x, make) => { if (!map.has(key)) map.set(key, Object.assign({ key, n: 0 }, make())); map.get(key).n++; return x; };
      for (const w of finds.walls) put(walls, 'wall:' + Math.round(w.t * 1000), w, () => ({ kind: 'wall', width: w.t }));
      for (const o of finds.openings) if (FILLS.includes(o.kind)) put(fills, fillKey(o), o, () => Object.assign({ kind: o.kind, width: to5(o.width), operation: o.operation }, o.height ? { height: o.height } : {}));
      return { walls: Array.from(walls.values()).sort((a, b) => b.n - a.n), fills: Array.from(fills.values()).sort((a, b) => a.kind.localeCompare(b.kind) || a.width - b.width) };
    }
    const wallKey = (w) => 'wall:' + Math.round(w.t * 1000);
    const fillKey = (o) => o.kind + ':' + Math.round(to5(o.width) * 1000) / 10 + (o.operation ? ':' + o.operation : '') + (o.height ? ':h' + Math.round(o.height * 1000) : '');
    /**
     * The type of the model a size fits: a wall type of the same thickness; for a door or a window one whose name says the width in
     * millimetres, centimetres or decimetres as Swedish modules do (900, 90, 9x21), when just one does.
     * @param {{kind: string, width: number}} size @param {Array<{ref: string, kind: string, name: string|null, width?: number|null}>} types
     */
    function typeFor(size, types) {
      const list = (types || []).filter((x) => x.kind === size.kind);
      const near = list.filter((x) => Number(x.width) > 0 && Math.abs(Number(x.width) - size.width) <= TYPE_NEAR && (!size.height || !(Number(x.height) > 0) || Math.abs(Number(x.height) - size.height) <= TYPE_NEAR));
      if (near.length || size.kind === 'wall') return near.length === 1 ? near[0].ref : '';
      const w = Math.round(size.width * 100);
      const says = (name) => Array.from(String(name || '').matchAll(/\d+(?:[.,]\d+)?(\s*[xX×])?/g)).some((m) => { const n = parseFloat(m[0].replace(',', '.')); return n === w * 10 || n === w || n === w / 100 || (!!m[1] && n === w / 10); });
      const named = list.filter((x) => !x.width && says(x.name));
      return named.length === 1 ? named[0].ref : '';
    }

    /**
     * The finds kept as steps of the change set, each {tool, args} with refs counted from the first (ai-panel `addSteps`), kind by
     * kind: the grid, the walls, new types, openings, doors, windows, columns, slabs, holes, and the rooms in one step. A find that needs one left out
     * goes with it (an opening its wall, a hole its slab), a gap left out as an opening splits its wall, a room whose walls are
     * open or shared with another has its own outline, and another that no kept wall encloses is left out. At most `room` steps, one for up to 500 walls, openings, columns, slabs or holes (create_elements): the rest
     * are counted in `rest`, whole finds always.
     * @param {any} finds kernel `recognise` @param {{keep: (find: any) => boolean, storey: string, map?: (p: number[]) => number[], turn?: number, room: number, types?: Record<string, string>, newTypes?: any[], existingWalls?: number[][][],
     *   gridName: string, slabUnder?: (ring: number[][]) => number|string|null, parapetName?: string, spaceName: string, deckName?: string, canopyName?: string, typeName: (x: any) => string, wallHeight: number, doorHeight: number, windowHeight: number, sill: number, slabThickness: number, spaceHeight: number|null, stairRise?: number, mark?: {name: string, status: string, description: string, date: string}|null}} o
     *   map and turn: the storey's plane the steps go to, when it is not the one shown; mark: the approval ({name, status, description,
     *   date}) every part made is related to, IFC's own way to say that nobody has verified it yet (IfcApproval, P-429)
     */
    function steps(finds, o) {
      const out = []; const taken = new Set(); let refs = 0; let rest = 0; const leftOut = { open: 0 };
      /** The refs of the parts made, which `o.mark` relates to an approval in as many steps as they need. @type {string[]} */
      const parts = []; const part = () => { const ref = `new-${++refs}`; parts.push(ref); return ref; };
      const at = o.map ? (p) => { const q = o.map(p); return [mm(q[0]), mm(q[1])]; } : (p) => p;
      const turn = o.turn || 0; const step = (tool, args) => { out.push({ tool, args }); };
      const kept = (x) => !x.exists && o.keep(x);
      /** How many of each operation there will be, those that wait too, and whether the change set holds the steps of more. */
      const planned = /** @type {Record<string, number>} */ ({}); let roomsPlanned = 0;
      const fits = (more) => {
        const all = Object.assign({}, planned); for (const [tool, n] of Object.entries(more)) all[tool] = (all[tool] || 0) + n;
        const marks = o.mark ? Math.ceil((Object.entries(all).reduce((sum, [tool, n]) => sum + (tool === 'define_type' || tool === 'create_grid' ? 0 : n), 0) + roomsPlanned) / MARKED) : 0;
        if (Object.entries(all).reduce((sum, [tool, n]) => sum + many().cost(tool, n), 0) + marks > o.room) return false;
        Object.assign(planned, all);
        return true;
      };
      const typeOf = (key) => (o.types || {})[key] || '';
      const made = new Map();

      if (finds.grid) {
        const axes = finds.grid.axes.filter(kept);
        const row = (dir) => axes.filter((x) => x.dir === dir).slice(0, 101).map((x) => ({ tag: x.tag, start: at(x.start), end: at(x.end) }));
        const [u, v] = [row('u'), row('v')];
        if (u.length && v.length) {
          if (fits({ create_grid: 1 })) { step('create_grid', { name: o.gridName, container: o.storey, storeys: null, rectangular: null, radial: null, u_axes: u, v_axes: v, origin: null, rotation: null }); refs++; axes.forEach((x) => taken.add(x.id)); } else rest += axes.length;
        }
      }
      // The openings of each wall: one that is a gap nothing fills, left out, leaves two walls.
      const byWall = new Map();
      for (const x of finds.openings) if (x.wall.find) { if (!byWall.has(x.wall.find)) byWall.set(x.wall.find, []); byWall.get(x.wall.find).push(x); }
      const opening = (x, ref, offset) => {
        const fill = FILLS.includes(x.kind) ? x.kind : null; const key = fill ? fillKey(x) : ''; const type = fill ? typeOf(key) : '';
        const height = x.height || (x.kind === 'window' ? o.windowHeight : o.doorHeight); const sill = x.sill !== undefined ? x.sill : mm((x.kind === 'window' ? o.sill : 0) + (x.level || 0));
        const width = to5(x.width);
        const typed = type === 'new' ? made.get(key) : type || null;
        // A type's own width, and the new type's of whole centimetres, is centred where the drawing has the opening.
        const known = typed && type !== 'new' ? (o.newTypes || []).find((y) => y.ref === type) : null; const own = typed ? (type === 'new' ? width : Number((known || {}).width) || x.width) : x.width;
        // A type in the file that nothing is of yet says no size of its own: the step gives it.
        const unsized = !!known && !(Number(known.width) > 0);
        step('create_opening', Object.assign({ wall_id: ref, offset: mm(Math.max(0, offset + (x.width - own) / 2)), sill, fill, name: null, type: typed, side: typed ? x.side : null },
          typed ? (unsized ? { width, height } : { width: null, height: null }) : { width: x.width, height }));
        part(); taken.add(x.id);
      };
      /** The openings of a list, with the types they are the first to need. */
      const isNew = (x) => FILLS.includes(x.kind) && typeOf(fillKey(x)) === 'new';
      const costOf = (list) => ({ create_opening: list.length, define_type: new Set(list.filter((x) => isNew(x) && !made.has(fillKey(x))).map(fillKey)).size });
      /** The openings wait until the walls are there. */
      const waiting = [];
      const later = (list, ref, from) => { for (const x of list) { if (isNew(x) && !made.has(fillKey(x))) made.set(fillKey(x), x); waiting.push([x, ref, x.offset - from]); } };
      const axes = (o.existingWalls || []).slice();
      for (const w of finds.walls) {
        if (!kept(w)) continue;
        const list = (byWall.get(w.id) || []).sort((x, y) => x.offset - y.offset);
        const own = list.filter(kept); const splits = list.filter((x) => x.splits && !kept(x));
        if (!fits(Object.assign({ create_wall: 1 + splits.length }, costOf(own)))) { rest += 1 + own.length; continue; }
        const l = w.through ? w.length : Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
        const type = typeOf(wallKey(w)) || null; let from = 0; const parts = [];
        for (const g of splits.concat([{ offset: l, width: 0 }])) { if (g.offset - from > 0.05) parts.push([from, g.offset]); from = g.offset + g.width; }
        for (const [x, y] of parts) {
          const p = (s) => (s === 0 ? w.start : s === l ? w.end : kernel.along(w, s).map(mm));
          step('create_wall', { storey: o.storey, start: at(p(x)), end: at(p(y)), ...(w.through ? { through: at(x === 0 && y === l ? w.through : p((x + y) / 2)) } : {}), thickness: type ? null : w.t, height: w.height || mm(o.wallHeight - (w.base || 0)), name: w.parapet ? o.parapetName || null : null, type, ...(w.base ? { base: w.base } : {}) });
          const ref = part(); axes.push(kernel.axisOf(w));
          later(own.filter((q) => q.offset + q.width / 2 >= x && q.offset + q.width / 2 < y), ref, x);
        }
        taken.add(w.id);
      }
      for (const x of finds.openings) if (x.wall.model !== undefined && kept(x)) { if (fits(costOf([x]))) later([x], x.wall.model, 0); else rest++; }
      for (const [key, x] of made) {
        const width = to5(x.width); const height = x.height || (x.kind === 'window' ? o.windowHeight : o.doorHeight);
        step('define_type', Object.assign({ kind: x.kind, name: o.typeName({ kind: x.kind, width, height, operation: x.operation }), layers: null, predefined_type: null, width, height }, x.kind === 'door' ? { operation: x.operation || 'NOTDEFINED' } : {}));
        made.set(key, `new-${++refs}`);
      }
      const turnOf = (x) => ['opening', 'door', 'window'].indexOf(x.kind);
      for (const x of waiting.sort((a, b) => turnOf(a[0]) - turnOf(b[0]))) opening(x[0], x[1], x[2]);
      for (const x of finds.columns) {
        if (!kept(x)) continue;
        if (!fits({ create_element: 1 })) { rest++; continue; }
        const shape = Object.assign({ profile: x.profile, depth: mm(o.wallHeight - (x.base || 0)), along: 'z' }, x.profile === 'rectangle' ? { x: x.x, y: x.y } : x.profile === 'circle' ? { radius: x.radius } : { outline: x.ring.map(at) });
        step('create_element', { storey: o.storey, ifc_class: 'IfcColumn', predefined_type: 'COLUMN', type: null, name: null, at: x.profile === 'polygon' ? null : at(x.at), z: x.base || 0, rotation: x.profile === 'polygon' ? null : mm(x.rotation + turn), shape });
        part(); taken.add(x.id);
      }
      const holed = [];
      for (const x of finds.slabs) {
        if (!kept(x)) continue;
        const holes = finds.holes.filter((h) => h.slab === x.id && kept(h));
        if (!fits({ create_slab: 1, create_slab_opening: holes.length })) { rest += 1 + holes.length; continue; }
        step('create_slab', { storey: o.storey, outline: x.ring.map(at), thickness: o.slabThickness, name: null, type: null });
        const ref = part(); taken.add(x.id);
        for (const h of holes) holed.push([h, ref]);
      }
      // An opening the plan tells of goes in the floor the model has there; without one it waits for the floor (data/drawing-set).
      for (const h of finds.holes) if (h.slab === undefined && kept(h)) { const host = o.slabUnder ? o.slabUnder(h.ring) : null; if (host !== null && fits({ create_slab_opening: 1 })) holed.push([h, host]); }
      for (const [h, ref] of holed) { step('create_slab_opening', { slab_id: ref, outline: h.ring.map(at), at: null, width: null, length: null, depth: null, side: null, name: null }); part(); taken.add(h.id); }
      /** Where the stairs' steps lie: each one by itself, since its parts name the stair made in the step before. */
      const alone = new Set();
      for (const x of finds.stairs || []) {
        if (!kept(x)) continue;
        const list = stairs.steps(x, { storey: o.storey, rise: x.rise || o.stairRise, at: (p) => at([mm(p[0]), mm(p[1])]), turn }); if (!list.length) continue;
        const lifted = (args) => { if (x.z) { if ('top' in args) args.top = mm(args.top + x.z); else if (typeof args.z === 'number') args.z = mm(args.z + x.z); } return args; };
        if (!fits({ stair: list.length })) { rest++; continue; }
        let whole = ''; for (const s of list) { alone.add(out.length); step(s.tool, lifted(s.args(whole))); const ref = part(); whole = whole || ref; }
        taken.add(x.id);
      }
      for (const x of (finds.ramps || []).filter(kept)) {
        if (!fits({ create_element: 1 })) { rest++; continue; } const [a, b] = x.line; const way = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + turn;
        step('create_element', { storey: o.storey, ifc_class: 'IfcRamp', predefined_type: 'STRAIGHT_RUN_RAMP', type: null, name: null, at: at([mm(a[0]), mm(a[1])]), z: x.z || 0, rotation: mm(((way % 360) + 360) % 360), shape: null, ramp: { length: x.length, rise: x.rise, width: x.width, thickness: null, landing: null } }); part(); taken.add(x.id);
      }
      for (const x of (finds.rails || []).filter(kept)) {
        if (!fits({ create_element: 1 })) { rest++; continue; }
        step('create_element', { storey: o.storey, ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', type: null, name: null, at: null, z: 0, rotation: null, shape: null, railing: { path: x.line.map(at), height: x.height, rail: null, spacing: null, panel: null } }); part(); taken.add(x.id);
      }
      const rooms = finds.spaces.filter(kept);
      if (rooms.length) {
        const face = kernel.rooms(axes); const used = new Set();
        const list = rooms.filter((x) => { if (x.own) return true; const i = face(x.at); if (i < 0 || used.has(i)) { leftOut.open++; return false; } used.add(i); return true; });
        for (let i = 0; i < list.length; i += 200) {
          const some = list.slice(i, i + 200);
          roomsPlanned += some.length - 1;
          if (!fits({ create_spaces: 1 })) { roomsPlanned -= some.length - 1; rest += some.length; continue; }
          step('create_spaces', { storey: o.storey, rooms: some.map((x) => ({ at: x.own ? null : at(x.at), index: null, ...(x.own ? { outline: x.ring.map(at) } : {}), name: x.name || o.spaceName, long_name: null, number: x.number || null, room_type: null, ...(x.outdoor ? { external: true } : {}) })), height: o.spaceHeight || null });
          const lifts = new Map(); some.forEach((x) => { const ref = part(); taken.add(x.id); if (x.level) lifts.set(x.level, (lifts.get(x.level) || []).concat(ref)); });
          // A space stands on its own floor.
          for (const [dz, ids] of lifts) if (fits({ transform_elements: 1 })) step('transform_elements', { ids, dx: 0, dy: 0, dz }); else rest++;
        }
      }
      for (const x of (finds.decks || []).filter(kept)) { if (!fits({ create_slab: 1 })) { rest++; continue; } step('create_slab', { storey: o.storey, outline: x.ring.map(at), thickness: x.thickness, name: o.deckName || null, type: null }); part(); taken.add(x.id); }
      for (const x of (finds.canopies || []).filter(kept)) { if (!fits({ create_roof: 1 })) { rest++; continue; } step('create_roof', { storey: o.storey, shape: 'flat', outline: x.ring.map(at), pitch: null, overhang: 0, thickness: null, ridge: null, base: o.wallHeight, name: o.canopyName || null }); part(); taken.add(x.id); }
      if (o.mark) for (let i = 0; i < parts.length; i += MARKED) step('set_approval', Object.assign({ identifier: null, level: null }, o.mark, { ids: parts.slice(i, i + MARKED) }));
      const lots = [[]]; out.forEach((x, i) => { if (alone.has(i)) lots.push([x], []); else lots[lots.length - 1].push(x); });
      return { steps: lots.flatMap((x) => (x.length ? many().gather(x) : [])), taken, rest, leftOut };
    }
    return Object.assign({ open, sizesOf, wallKey, fillKey, typeFor, steps, stairAs: stairs.chosen }, kernel);
  });
})();
