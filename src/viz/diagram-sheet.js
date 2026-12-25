// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's installations as diagrams on drawing sheets (P-1616; analysis/service-diagram): a flow diagram, each piece that hangs together
 * from what drives it to the right with its parts, sizes and flow, and a riser diagram, the stacks through the storeys with what each storey
 * has on them. A part of a flow diagram too large for the sheet goes on by itself under a letter; a riser diagram's pieces
 * stand where there is room on sheets with the same storeys, and one wider than a sheet goes on to the next (P-1816). The column says what does not hang together. Nothing is to scale. Units are millimetres on the paper.
 * Parts without a system are divided by what hangs together, each group with a name, a colour and a line of its own (P-1848). The sheets are laid out in turns (P-1847).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/diagram-sheet', ['analysis/service-diagram', 'viz/plan-sheet', 'viz/plan-font', 'viz/service-symbols', 'viz/sheet-services', 'viz/sheet-room', 'data/devices', 'viz/theme', 'platform/turns', 'ui/i18n'], (diagram, planSheet, planFont, symbols, services, room, devices, theme, turns, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    const EDGE = 5; const INK = '#000000'; const SIZE = 7; const LINE = 0.35;
    /** The flow diagram's: the least length of a line, the rows' height, a symbol, the longest name, over a piece. */
    const LEAST = 15; const ROW = 10.5; const MARK = 4.4; const LONG = 34; const HEAD = 8;
    /** The riser diagram's: the storeys' names, a storey's least height, a stack's least width, a row of its text, and the smallest it is drawn. */
    const NAMES = 27; const BAND = 27; const STACK = 13; const ITEM = 4.4; const LEAST_K = 0.5; const MOST_ITEMS = 8;
    const MOST_NAMES = 8; const MOST_SHEETS = 60;
    /** How much larger a diagram that leaves its one sheet empty is drawn (G509). */
    const MOST_K = 2;
    /** A flow diagram of more sheets than this has its equal branches drawn as one. */
    const MOST_WHOLE = 2;
    const widthOf = (s, k = 1) => planFont.widthOf(String(s), SIZE * k, false);
    const cut = (text, width) => { let s = String(text); if (widthOf(s) <= width) return s; while (s.length > 1 && widthOf(s + '…') > width) s = s.slice(0, -1); return s.trimEnd() + '…'; };
    const flowOf = (p) => (p.ports.find((x) => x.flow && x.flow !== 'SOURCEANDSINK') || {}).flow || '';
    const symbolOf = (p) => symbols.symbolOf(p.cls, p.form, flowOf(p)) || devices.symbolOf(p.cls, p.form) || 'unit';
    /** How many, what and how large: by name, or, for several of the same kind with names of their own, by what their symbol is called or else what the names begin with. */
    const wordsOf = (p, n, size, common) => { const symbol = symbolOf(p); const what = common === undefined ? diagram.nameOf(p) : symbol === 'unit' && common.length > 3 ? common : t(symbols.wordOf(symbol)); return (n > 1 ? `${i18n.formatNumber(n)} × ` : '') + [what, size ? p.size : ''].filter(Boolean).join(' '); };

    // ---- the flow diagram.
    /** Where everything of a tree stands, from its left end and its first row. @returns {{rows: number, width: number}} */
    function place(root) {
      let rows = 0; let width = 0; const work = [[root, 0]];
      root.x = root.kind === 'part' ? MARK / 2 : 1.5;
      while (work.length) {
        const [at, row] = /** @type {any} */ (work.pop()); if (row === null) { at.row = rows++; } else at.row = row; if (row === 0) rows = 1;
        const inline = at.kind === 'part' && (at.kids.length || at === root); at.name = at.kind === 'part' ? cut(wordsOf(at.part, at.n, false, at.common), LONG) : at.kind === 'open' ? (at.n > 1 ? `${at.n} × ` : '') + t('drawing.diagram.open') : at.kind === 'more' ? t('drawing.diagram.more', { name: at.letter }) : '';
        const half = at.kind === 'part' ? Math.max(MARK, inline ? widthOf(at.name) : 0) / 2 : 0; if (at === root) at.x = Math.max(at.x, half);
        at.drop = at.x + (at.kids.length > 1 ? half + 1.2 : 0); at.half = half; at.inline = inline;
        at.end = at.x + (inline ? half : MARK / 2 + 1.2 + (at.name ? widthOf(at.name) : 0)); width = Math.max(width, at.end);
        const own = [...new Set(at.kids.map((k) => k.line.system))];
        at.kids.forEach((k) => { k.label = k.line.sizes.join(' – '); k.from = at.drop + own.indexOf(k.line.system) * 1.1; k.half = k.kind === 'part' && k.kids.length ? Math.max(MARK, widthOf(cut(wordsOf(k.part, k.n, false, k.common), LONG))) / 2 : k.kind === 'part' ? MARK / 2 : 0; k.lead = at.kids.length === 1 && at.kind === 'part' ? MARK / 2 + 0.6 : 0; k.x = Math.max(at.drop + k.lead + Math.max(LEAST, widthOf(k.label) + 8), inline ? 0 : at.end + 1) + k.half; });
        // The first goes straight on; the others under all it has.
        for (let i = at.kids.length - 1; i > 0; i--) work.push([at.kids[i], null]); if (at.kids.length) work.push([at.kids[0], at.row]);
      }
      return { rows, width };
    }
    const rowsOf = (n) => (n.kids.length ? n.kids.reduce((s, k) => s + rowsOf(k), 0) : 1);
    const every = (root) => { const all = [root]; for (let i = 0; i < all.length; i++) all.push(...all[i].kids); return all; };
    /** A tree in parts that each has room in a width and some rows: what is cut off goes on under a letter. @returns {Generator<any, Array<{root: any, letter: string, rows: number}>, any>} */
    function* parts(tree, width, most, letterOf) {
      const out = []; const todo = [{ root: tree, letter: '' }];
      while (todo.length) {
        yield; const now = /** @type {any} */ (todo.shift()); let got = place(now.root);
        const off = (n, up) => { const letter = letterOf(); up.kids[up.kids.indexOf(n)] = { kind: 'more', letter, part: n.part, n: 1, line: n.line, kids: [] }; todo.push({ root: Object.assign({}, n, { line: null }), letter }); };
        for (let guard = 0; guard < 400 && (got.width > width || got.rows > most); guard++) {
          const all = every(now.root); const ups = new Map(all.flatMap((n) => n.kids.map((k) => [k, n])));
          if (got.width > width) {
            const reach = new Map(); for (const n of all.slice().reverse()) reach.set(n, Math.max(n.end, ...n.kids.map((k) => reach.get(k)))); const is = (n) => n.kids.length && n !== now.root && n.x > width * 0.5 && reach.get(n) > width;
            const late = all.filter((n) => is(n) && !is(ups.get(n))); if (!late.length) break; for (const n of late) off(n, ups.get(n));
          } else {
            const fit = all.filter((n) => n !== now.root && n.kids.length).map((n) => ({ n, rows: rowsOf(n) })).filter((x) => x.rows > 1 && x.rows <= most); const best = fit.reduce((a, b) => (!a || b.rows > a.rows ? b : a), /** @type {any} */ (null));
            if (best) off(best.n, ups.get(best.n)); else {
              // One part with more beside one another than the sheet has rows.
              const n = all.reduce((a, b) => (b.kids.length > a.kids.length ? b : a), all[0]); const keep = Math.max(1, most - (got.rows - n.kids.length) - 1); const rest = n.kids.splice(keep); if (!rest.length) break; const letter = letterOf();
              n.kids.push({ kind: 'more', letter, part: n.part, n: 1, line: Object.assign({}, rest[0].line, { sizes: [], way: 0 }), kids: [] }); todo.push({ root: { kind: 'branch', part: n.part, n: 1, line: null, kids: rest }, letter });
            }
          }
          yield; got = place(now.root);
        }
        out.push({ root: now.root, letter: now.letter, rows: got.rows, width: got.width });
      }
      return out;
    }
    /** The sheets of a flow diagram, each some trees under one another. @param {any[]} trees {root, title} @param {{w: number, h: number}} frame */
    function* flowPages(trees, frame) {
      const w = frame.w - 2 * EDGE; const h = frame.h - 2 * EDGE; const most = Math.max(2, Math.floor((h - HEAD) / ROW)); let n = 0; const letterOf = () => String(++n); const pages = [[]]; let y = 0;
      for (const { root, title } of trees) for (const p of yield* parts(root, w, most, letterOf)) {
        const tall = HEAD + p.rows * ROW + 3; if (y && y + tall - 3 > h) { pages.push([]); y = 0; }
        pages[pages.length - 1].push(Object.assign(p, { y, title: p.letter ? `${title}, ${t('drawing.diagram.more', { name: p.letter })}` : title })); y += tall;
      }
      // One that leaves the sheet empty is drawn larger, its words too.
      const wide = Math.max(1, ...pages[0].map((p) => Math.max(p.width, 1.2 * widthOf(p.title)))); const k = pages.length > 1 ? 1 : Math.max(1, Math.min(MOST_K, w / wide, h / Math.max(1, y - 3)));
      return Object.assign(pages, { k });
    }
    const strokeOf = (ctx, look) => { ctx.lineWidth = LINE; ctx.strokeStyle = look.color; ctx.setLineDash(look.dash); };
    const line = (ctx, ...pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); };
    const dot = (ctx, x, y, color, k = 1) => { ctx.setLineDash([]); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 0.55 * k, 0, Math.PI * 2); ctx.fill(); };
    const cross = (ctx, x, y, k = 1) => { ctx.setLineDash([]); ctx.lineWidth = 0.35; ctx.strokeStyle = INK; line(ctx, [x - k, y - k], [x + k, y + k]); line(ctx, [x - k, y + k], [x + k, y - k]); };
    const arrow = (ctx, x, y, ux, uy, color, k = 1) => { const [dx, dy] = [ux * k, uy * k]; ctx.setLineDash([]); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x + dx * 1.1, y + dy * 1.1); ctx.lineTo(x - dx * 1.1 - dy * 0.7, y - dy * 1.1 + dx * 0.7); ctx.lineTo(x - dx * 1.1 + dy * 0.7, y - dy * 1.1 - dx * 0.7); ctx.closePath(); ctx.fill(); };

    function drawFlow(ctx, h, page, looks, k = 1) {
      const x0 = h.frame.x + EDGE; const X = (v) => x0 + v * k; const y0 = h.frame.y + EDGE; const text = (s, x, y, bold) => { ctx.layer = 'SYSTEM-TEXT'; ctx.font = h.font(SIZE * k, bold); ctx.fillStyle = INK; ctx.fillText(s, x, y); };
      ctx.textBaseline = 'alphabetic';
      for (const p of page) {
        const Y = (n) => y0 + (p.y + HEAD + (n.row + 0.4) * ROW) * k; ctx.textAlign = 'left'; text(p.title, x0, y0 + (p.y + 3) * k, true); const all = every(p.root);
        for (const at of all) for (const kid of at.kids) {
          const look = looks.get(kid.line.system) || { color: INK, dash: [] }; ctx.layer = services.layerOf(kid.line.system); strokeOf(ctx, look); const from = X(kid.row === at.row ? at.x : kid.from); const y = Y(kid);
          if (kid.row === at.row) line(ctx, [from, y], [X(kid.x), y]); else line(ctx, [from, Y(at)], [from, y], [X(kid.x), y]);
          ctx.setLineDash([]); if (kid.line.way) arrow(ctx, X(kid.x - kid.half - 2.6), y, kid.line.way, 0, look.color, k);
          if (kid.label) { ctx.textAlign = 'center'; text(kid.label, X((at.drop + kid.lead + kid.x - kid.half - 4) / 2), y - 1.1 * k); }
        }
        for (const n of all) {
          const x = X(n.x); const y = Y(n); const look = looks.get((n.line || {}).system || n.part.system) || { color: INK }; ctx.layer = services.layerOf(n.part.system);
          if (n.kids.length > 1) dot(ctx, X(n.drop), y, look.color, k);
          if (n.kind === 'part') symbols.draw(ctx, symbolOf(n.part), [x, y], MARK * k, n.line && n.line.way < 0 ? Math.PI : 0, { color: (looks.get(n.part.system) || look).color });
          if (n.kind === 'open') cross(ctx, x, y, k);
          if (n.kind === 'end') { ctx.setLineDash([]); ctx.lineWidth = 0.5; ctx.strokeStyle = look.color; line(ctx, [x, y - k], [x, y + k]); }
          if (!n.name) continue; if (n.inline) { ctx.textAlign = 'center'; text(n.name, x, y + (MARK / 2 + 2.6) * k); } else { ctx.textAlign = 'left'; text(n.name, x + (n.kind === 'more' ? 1 : MARK / 2 + 1.2) * k, y + (n === p.root ? 3.6 : 0.9) * k); }
        }
      }
      ctx.textAlign = 'left';
    }

    // ---- the riser diagram.
    /** One piece by itself: the column each stop has, the columns' places and widths, how tall it is in each storey and what of a storey's width it takes. @param {any} piece stacksOf's @param {number} most how many rows a stop has at the most */
    function stacked(piece, most = MOST_ITEMS) {
      const used = []; const lanes = new Map(); const stops = piece.stops.map((s) => Object.assign({}, s)); const col = () => used.push(new Set()) - 1;
      // What drives the system stands first on its line, before the stacks.
      const lead = stops[0].items.filter((x) => diagram.drives(x.part)).slice(0, 3); if (lead.length) { stops[0].head = col(); stops[0].items = stops[0].items.filter((x) => !lead.includes(x)); stops[0].lead = lead.map((x) => ({ part: x.part, text: cut(wordsOf(x.part, x.n, true), 52) })); }
      stops[0].col = col(); used[stops[0].col].add(stops[0].band); const work = [0];
      while (work.length) {
        const s = stops[/** @type {number} */ (work.pop())]; s.last = s.col; const kids = s.kids.map((i) => ({ i, k: stops[i] })).sort((a, b) => Math.sign(b.k.band - s.band) - Math.sign(a.k.band - s.band) || b.k.kids.length - a.k.kids.length);
        for (const { k } of kids) {
          const over = between(s.band, k.band);
          if (k.band !== s.band && over.every((b) => !used[s.col].has(b))) k.col = s.col; else { k.col = col(); used[k.col].add(s.band); s.last = Math.max(s.last, k.col); }
          for (const b of over.concat(k.band)) used[k.col].add(b);
        }
        for (const { i } of kids.reverse()) work.push(i);
      }
      for (const s of stops) {
        if (!lanes.has(s.band)) lanes.set(s.band, []); const rows = lanes.get(s.band); let i = rows.findIndex((r) => r.every((x) => startOf(s) > x.last || s.last < startOf(x))); if (i < 0) i = rows.push([]) - 1; rows[i].push(s);
        const items = s.items.length > most ? diagram.kindred(s.items) : s.items; s.words = items.slice(0, most).map((x) => ({ part: x.part, text: cut(wordsOf(x.part, x.n, true, x.common), 52) })); const more = items.slice(most).reduce((n, x) => n + x.n, 0);
        if (more) s.words.push({ part: null, text: t('drawing.diagram.others', { n: more }) }); if (s.open) s.words.push({ part: null, open: true, text: (s.open > 1 ? `${s.open} × ` : '') + t('drawing.diagram.open') });
      }
      const widths = used.map(() => STACK); for (const s of stops) if (s.words.length) widths[s.last] = Math.max(widths[s.last], 14 + Math.max(...s.words.map((w) => widthOf(w.text))));
      if (stops[0].lead) widths[stops[0].head] = Math.max(1.2 * widthOf(stops[0].system || ''), ...stops[0].lead.map((w) => widthOf(w.text))) + 5;
      if (!stops[0].lead && stops[0].system) widths[stops[0].col] = Math.max(widths[stops[0].col], Math.min(42, 1.15 * widthOf(stops[0].system) + 4));
      const x = [4]; widths.forEach((w, i) => x.push(x[i] + w)); const tall = new Map(); const spans = new Map(); const span = (band, u, v, y0, y1) => { if (!spans.has(band)) spans.set(band, []); spans.get(band).push([u, v, y0, y1]); };
      for (const [band, rows] of lanes) { let y = 6; for (const r of rows) { const most1 = Math.max(...r.map((s) => Math.max(s.words.length, s.lead ? s.lead.length + 1 : 0))); for (const s of r) s.y = y; y += Math.max(6, most1 * ITEM + 2.5); for (const s of r) s.end = y; } tall.set(band, y + 1); }
      for (const s of stops) {
        span(s.band, x[startOf(s)] - 1, x[s.last + 1], s.y - 6, s.end); if (!s.up) continue;
        // The line up or down to it, from the one it comes from to the storey's edge, through those between and on to its own place.
        const from = stops[s.up.from]; const rises = s.band > from.band; const [u, v] = [x[s.col] - 4, x[s.col] + 2]; if (s.band === from.band) { span(s.band, u, v, Math.min(s.y, from.y), Math.max(s.y, from.y)); continue; }
        span(from.band, u, v, rises ? 0 : from.y, rises ? from.y : Infinity); for (const b of between(s.band, from.band)) span(b, u, v, 0, Infinity); span(s.band, u, v, rises ? s.y : 0, rises ? Infinity : s.y);
      }
      return { stops, x, widths, tall, spans };
    }
    /** The storeys between two. @param {number} a @param {number} b */
    const between = (a, b) => { const way = Math.sign(b - a); const out = []; for (let i = a + way; way && i !== b; i += way) out.push(i); return out; };
    const startOf = (/** @type {any} */ s) => (s.head === undefined ? s.col : s.head);
    /**
     * The pieces on sheets with the same storeys, each where there is room first: what goes through storeys stands as high as it can in each, what lies in one storey over and under the
     * others there, also under the lines of a large piece. One wider than a sheet goes on to the next between two columns. @param {any[]} pieces stacked's @param {number} width a sheet's @param {number[]} tall the storeys' heights
     * @returns {Generator<any, {pages: number, at: Array<{cols: Array<{page: number, x: number}>, y: number}>}, any>} by piece: each column's sheet and place, and how far down in its storey it stands
     */
    function* packed(pieces, width, tall) {
      const pages = /** @type {any[][][]} */ ([]); const at = /** @type {any[]} */ (pieces.map(() => null)); const failed = /** @type {Array<Array<[number, number]>>} */ ([]);
      const page = (n) => { while (pages.length <= n) { pages.push(tall.map(() => [])); failed.push([]); } return pages[n]; };
      const free = (rects, u, v, y0, y1) => rects.every((r) => u >= r[1] || v <= r[0] || y0 >= r[3] || y1 <= r[2]);
      const order = pieces.map((p, i) => ({ p, i, one: p.tall.size === 1 && p.spans.size === 1, w: p.x[p.x.length - 1] })); const wide = (o) => o.w > width;
      order.sort((a, b) => Number(wide(b)) - Number(wide(a)) || Number(a.one) - Number(b.one) || a.i - b.i);
      for (const { p, i, one, w } of order) {
        if (w > width) {
          // From column to column on to new sheets.
          const cols = []; let n = pages.length; let from = 0; const cuts = [];
          for (let c = 0; c < p.widths.length; c++) { if (c > from && p.x[c + 1] - p.x[from] > width - 4) { cuts.push([n, from, c]); n++; from = c; } cols.push({ page: n, x: p.x[c] - p.x[from] + (from ? 4 : p.x[0]) }); }
          cuts.push([n, from, p.widths.length]);
          for (const [m, u, v] of cuts) { const shift = (u ? 4 : p.x[0]) - p.x[u]; for (const [band, list] of p.spans) for (const [s0, s1, y0, y1] of list) if (s1 > p.x[u] && s0 < p.x[v]) page(m)[band].push([s0 + shift, s1 + shift, y0, y1]); }
          at[i] = { cols, y: 0 }; continue;
        }
        const put = (n, x, y) => { at[i] = { cols: p.widths.map((_w, c) => ({ page: n, x: x + p.x[c] })), y }; for (const [band, list] of p.spans) for (const [s0, s1, y0, y1] of list) page(n)[band].push(one ? [x + s0, x + s1, y, y + p.tall.get(band)] : [x + s0, x + s1, y0, y1]); };
        const bands = Array.from(p.spans.keys()); const high = one ? p.tall.get(bands[0]) : 0;
        for (let n = 0; !at[i]; n++) {
          yield;
          const rows = page(n); if (one && failed[n].some(([band, fw, fh]) => band === bands[0] && w >= fw && high >= fh)) continue;
          const xs = Array.from(new Set([0].concat(...bands.map((b) => rows[b].map((r) => r[1]))))).filter((x) => x + w <= width || !x).sort((a, b) => a - b);
          if (one) {
            const [band] = bands; const ys = Array.from(new Set([0].concat(rows[band].map((r) => r[3])))).filter((y) => y + high <= tall[band] + 1e-6).sort((a, b) => a - b); const list = p.spans.get(band); const u = Math.min(...list.map((s) => s[0])); const v = Math.max(...list.map((s) => s[1]));
            search: for (const y of ys) for (const x of xs) if (free(rows[band], x + u, x + v, y, y + high)) { put(n, x, y); break search; }
            if (!at[i]) { if (rows[band].length) failed[n].push(/** @type {any} */ ([band, w, high])); else put(n, 0, 0); }
          } else { const x = xs.find((x0) => bands.every((b) => p.spans.get(b).every(([s0, s1, y0, y1]) => free(rows[b], x0 + s0, x0 + s1, y0, y1)))); if (x !== undefined) put(n, x, 0); }
        }
      }
      return { pages: Math.max(1, pages.length), at };
    }
    /**
     * The sheets of a riser diagram: on one if it can be drawn at three quarters or more, else as few as they can be, the storeys then sharing the height that is left after what lies in each.
     * @param {any[]} pieces stacksOf's @param {number} bands @param {any} frame @param {number} [most]
     */
    function* riser(pieces, bands, frame, most) {
      const own = /** @type {any[]} */ ([]); for (const p of pieces) { yield; own.push(stacked(p, most)); } const h = frame.h - 2 * EDGE; const w = frame.w - 2 * EDGE - NAMES; const tall = Array.from({ length: bands }, (_x, b) => Math.max(BAND, ...own.map((p) => p.tall.get(b) || 0))); const total = tall.reduce((s, v) => s + v, 0);
      const top = Math.max(LEAST_K, Math.min(1, h / total)); let k = top; let got = yield* packed(own, w / k, tall); for (const less of [0.9, 0.8, 0.75]) if (got.pages > 1 && less < top) { k = less; got = yield* packed(own, w / k, tall); }
      if (got.pages > 1) {
        const spare = h / k - total; const need = tall.map(() => 0); for (const p of own) if (p.tall.size === 1 && p.spans.size === 1) for (const [b, v] of p.tall) need[b] += v * p.x[p.x.length - 1]; const all = need.reduce((s, v) => s + v, 0);
        if (spare > 0 && all > 0) { const more = tall.map((v, b) => v + (spare * need[b]) / all); const again = yield* packed(own, w / k, more); if (again.pages < got.pages) { got = again; tall.splice(0, bands, ...more); } }
      }
      // One that leaves the sheet empty is drawn larger, its words and the storeys' names too.
      if (got.pages === 1 && k === 1) { const wide = Math.max(0, ...own.map((p, i) => Math.max(...p.widths.map((v, c) => got.at[i].cols[c].x + v)))); k = Math.max(1, Math.min(MOST_K, h / total, (w + NAMES) / (wide + NAMES))); }
      const cols = /** @type {any[]} */ ([]); own.forEach((p, i) => { const base = cols.length; p.widths.forEach((width, c) => cols.push(Object.assign({ width }, got.at[i].cols[c]))); for (const s of p.stops) { s.col += base; s.last += base; if (s.head !== undefined) s.head += base; if (got.at[i].y) s.y += got.at[i].y; } });
      return { k, pieces: own.map((p) => p.stops), cols, tall, pages: got.pages, over: tall.reduce((s, v) => s + v, 0) * k > h + 1 };
    }
    function drawRiser(ctx, h, got, page, looks, storeys) {
      const k = got.k; const pageOf = (c) => got.cols[c].page; const on = (c) => pageOf(c) === page;
      /** Where a column stands on this sheet; on a sheet before it lies left of all, on one after it right of all. */
      const at = (c) => (on(c) ? X(got.cols[c].x) : pageOf(c) < page ? -1e6 : 1e6);
      const big = Math.max(1, k); const names = NAMES * big; const f = h.frame; const x0 = f.x + EDGE + names; const right = f.x + f.w - EDGE; const y0 = f.y + EDGE; const X = (v) => x0 + v * k; const inside = (v) => Math.min(right, Math.max(x0 - 3, v));
      const tops = []; { let y = 0; for (let b = got.tall.length - 1; b >= 0; b--) { tops[b] = y; y += got.tall[b]; } } const Y = (s) => y0 + (tops[s.band] + s.y) * k;
      const text = (s, x, y, bold) => { ctx.layer = 'SYSTEM-TEXT'; ctx.font = h.font(SIZE * k, bold); ctx.fillStyle = INK; ctx.fillText(s, x, y); }; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      storeys.forEach((s, b) => { const y = y0 + (tops[b] + got.tall[b]) * k; ctx.layer = 'LEVELS'; ctx.setLineDash([]); ctx.lineWidth = 0.18; ctx.strokeStyle = '#9a9a9a'; line(ctx, [f.x + EDGE, y], [right, y]); text(cut(s.name, names / k - 2), f.x + EDGE, y - 4.2 * k, true); text(signed(s.floor), f.x + EDGE, y - 1.2 * k); });
      const said = new Map(); const clear = (x, a, b) => (said.get(Math.round(x)) || []).every(([u, v]) => b < u || a > v);
      for (const stops of got.pieces) {
        for (const s of stops) if (s.up) {
          const p = stops[s.up.from]; const look = looks.get(s.up.system) || { color: INK, dash: [] }; const a = [inside(at(p.col)), Y(p)]; const x = at(s.col); const b = Y(s); ctx.layer = services.layerOf(s.up.system); strokeOf(ctx, look);
          if (s.col !== p.col && Math.max(pageOf(p.col), pageOf(s.col)) >= page && Math.min(pageOf(p.col), pageOf(s.col)) <= page) line(ctx, a, [inside(x), a[1]]);
          if (!on(s.col)) continue; line(ctx, [x, a[1]], [x, b]); const way = Math.sign(b - a[1]); if (s.up.way) arrow(ctx, x, b - way * 3 * k, 0, way * s.up.way, look.color, big); if (s.col !== p.col) dot(ctx, x, a[1], look.color, big);
          const long = Math.abs(b - a[1]) - 6 * k; const label = [[s.up.system, s.up.sizes.join(' – ')].filter(Boolean).join(' '), s.up.sizes.join(' – ')].find((v) => v && widthOf(v, k) <= long);
          // Several links along one line from the same stop: each says its own where there is room, nearest the middle first.
          const half = label ? widthOf(label, k) / 2 + 0.6 : 0; const from = Math.min(a[1], b) + 2 * k + half; const to = Math.max(a[1], b) - 2 * k - half; const mid = (a[1] + b) / 2; const c = label ? [mid, b > a[1] ? to : from, b > a[1] ? from : to].find((v) => clear(x, v - half, v + half)) : undefined;
          if (label && c !== undefined) { const l = said.get(Math.round(x)) || []; l.push([c - half, c + half]); said.set(Math.round(x), l); room.clear(ctx, [x - 2 * k, c], [widthOf(label, k), 2.4 * k], -Math.PI / 2); ctx.save(); ctx.translate(x - 1 * k, c); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; text(label, 0, 0); ctx.restore(); ctx.textAlign = 'left'; }
        }
        for (const s of stops) {
          const look = looks.get(s.system) || { color: INK, dash: [] }; const y = Y(s); if (on(s.col)) { if (s.kids.length || s.words.length) dot(ctx, at(s.col), y, look.color, big); if (!s.up && s.system && !s.lead) text(cut(s.system, got.cols[s.col].width - 2), at(s.col) + 1, y - (s.words.length ? 2.1 : 1.3) * k, true); }
          if (s.lead && on(s.head)) {
            const x = at(s.head) + 1.6 * k; ctx.layer = services.layerOf(s.system); strokeOf(ctx, look); line(ctx, [x, y], [inside(at(s.col)), y]); symbols.draw(ctx, symbolOf(s.lead[0].part), [x, y], 3.2 * k, 0, { color: look.color });
            if (s.system) text(cut(s.system, got.cols[s.head].width - 5), x + 2.4 * k, y - 1.3 * k, true); s.lead.forEach((w, i) => text(w.text, x - 1.6 * k, y + (i + 1) * ITEM * k));
          }
          if (!s.words.length) continue; const x = at(s.last); ctx.layer = services.layerOf(s.system); if (on(s.last) || on(s.col)) { strokeOf(ctx, look); line(ctx, [inside(at(s.col)), y], [inside(x + 5 * k), y]); }
          if (!on(s.last)) continue; const bottom = y + (s.words.length - 1) * ITEM * k; if (s.words.length > 1) line(ctx, [x + 5 * k, y], [x + 5 * k, bottom]);
          s.words.forEach((w, i) => { const q = y + i * ITEM * k; const c = [x + 7.6 * k, q]; ctx.layer = services.layerOf(s.system); if (w.part) symbols.draw(ctx, symbolOf(w.part), c, 3.2 * k, 0, { color: look.color }); else if (w.open) cross(ctx, c[0], q, big); text(w.text, x + 10 * k, q + 0.9 * k); });
        }
      }
    }
    const signed = (v) => (v < 0 ? '−' : '+') + i18n.formatNumber(Math.abs(Math.round(v * 100) / 100), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    /** What does not hang together or is not said, in the column. @param {any} gaps gapsOf's @param {number} loops */
    function gapLines(gaps, loops) {
      const some = (list) => { const all = [...new Set(list.map((p) => diagram.nameOf(p)))]; return all.slice(0, MOST_NAMES).join(', ') + (all.length > MOST_NAMES ? ` + ${i18n.formatNumber(all.length - MOST_NAMES)}` : ''); };
      const out = gaps.apart.slice(0, MOST_NAMES).map((x) => t('drawing.diagram.apart', { name: x.name, n: x.n }));
      if (gaps.open.length) out.push(t('drawing.diagram.opens', { n: gaps.open.length, names: some(gaps.open) })); if (gaps.portless.length) out.push(t('drawing.diagram.portless', { n: gaps.portless.length, names: some(gaps.portless) }));
      if (gaps.nosystem) out.push(t('drawing.diagram.nosystem', { n: gaps.nosystem })); if (gaps.nosize) out.push(t('drawing.services.nosize', { n: gaps.nosize })); if (loops) out.push(t('drawing.diagram.loops', { n: loops }));
      return out.length ? out : [t('drawing.diagram.whole')];
    }

    /**
     * A diagram's sheets as the options of viz/plan-sheet.build. @param {any} read analysis/service-parts' @param {any} d the drawing's `diagram` {form, show, system}
     * @param {{storeys: Array<{name: string, floor: number}>, paper?: string, titleOf: (what: string) => any[]}} o @returns {Promise<any[]>} at least one sheet, which says so when the model has nothing to show
     */
    async function sheetsOf(read, d, o) {
      await planFont.load(); return turns.through(laid(read, d, o));
    }
    const GROUPS = new Set(['air', 'pipe', 'power']);
    /** What the parts without a system that hang together are called. @param {string} trade @param {number} n @param {number} of */
    const groupName = (trade, n, of) => t('drawing.diagram.group.' + (GROUPS.has(trade) ? trade : 'other')) + (of > 1 ? ' ' + n : '');
    /** sheetsOf's work, with its rests. @param {any} read @param {any} d @param {any} o */
    function* laid(read, d, o) {
      const paper = o.paper || 'A3'; const frame = planSheet.frameOf(paper); const all = diagram.chosen(read, d); const rises = d.form === 'riser'; const slow = diagram.slow; const { parts, groups } = yield* slow.dividedOf(all, groupName);
      const systems = read.systems.concat(groups); const looks = services.looksOf(systems); const pieces = yield* slow.piecesOf(all); const wired = pieces.filter((list) => list.length > 1).map((list) => list.map((p) => parts.get(p.id))); const gaps = yield* slow.gapsOf(all, pieces); let loops = 0; let pages = []; let facts; let over = false; let folded = false; const shown = new Set(wired.flat().map((p) => p.system)); let marks;
      if (rises) {
        const floors = []; for (const s of o.storeys.slice().sort((a, b) => a.floor - b.floor)) if (!floors.length || s.floor - floors[floors.length - 1].floor > 0.3) floors.push(s); if (!floors.length) floors.push({ name: '', floor: 0 });
        const stacks = []; for (const list of wired) { const x = yield* slow.stacksOf(parts, list, floors); loops += x.loops; stacks.push(x); } let got;
        // Fewer rows a storey rather than words too small to read.
        for (const most of [MOST_ITEMS, 5, 3]) { got = yield* riser(stacks, floors.length, frame, most); if (got.k >= 0.75) break; } over = got.over;
        pages = Array.from({ length: got.pages }, (_x, n) => (ctx, h) => drawRiser(ctx, h, got, n, looks, floors)); marks = got.pieces.flat().flatMap((s) => (s.lead || []).concat(s.words).filter((w) => w.part).map((w) => symbolOf(w.part)));
        facts = { stops: got.pieces.map((l) => l.map((s) => [floors[s.band].name, s.col, s.up ? [s.up.from, s.up.system, s.up.sizes.join(' – '), s.up.way] : null, (s.lead || []).concat(s.words).map((w) => w.text)])), size: got.k };
      } else {
        const treesOf = function* (/** @type {boolean} */ short) { const out = []; for (const list of wired) { const x = yield* slow.treeOf(parts, list); if (!short) loops += x.loops; else diagram.fold(x.root); const names = [...new Set(list.map((p) => p.system).filter(Boolean))]; out.push({ root: x.root, title: names.slice(0, 4).join(', ') + (names.length > 4 ? ' …' : '') || t('drawing.services.nosystem') }); } return out; };
        let sheets = wired.length ? yield* flowPages(yield* treesOf(false), frame) : [[]]; if (sheets.length > MOST_WHOLE) { const short = yield* flowPages(yield* treesOf(true), frame); if (short.length < sheets.length) { sheets = short; folded = true; } } pages = sheets.map((page) => (ctx, h) => drawFlow(ctx, h, page, looks, sheets.k)); const nodes = sheets.flat().flatMap((p) => every(p.root)); yield; marks = nodes.filter((n) => n.kind === 'part').map((n) => symbolOf(n.part));
        facts = { trees: sheets.map((page) => page.map((p) => [p.title, p.rows])), nodes: nodes.map((n) => [n.kind, n.name || '', n.line ? [n.line.system, n.label || '', n.line.way] : null, n.row]), size: sheets.k || 1 };
      }
      yield; const drawn = systems.filter((s) => shown.has(s.name)).map((s) => Object.assign({ single: true }, s, looks.get(s.name)));
      const key = services.sectionsOf({ own: { size: wired.length }, left: [], noSize: 0, bare: [], systems: drawn, marks: marks.map((name) => ({ name })), risers: [], heights: false })[0]; const name = t('drawing.diagram.' + (rises ? 'riser' : 'flow')) + (d.system ? ' ' + d.system : ''); const said = parts.size ? wired.length ? gapLines(gaps, loops) : gapLines(gaps, loops).filter((x) => x !== t('drawing.diagram.whole')) : [];
      const own = groups.filter((g) => shown.has(g.name)); if (own.length) said.splice(1 + said.indexOf(t('drawing.diagram.nosystem', { n: gaps.nosystem })), 0, t('drawing.diagram.grouped', { n: own.length }));
      if (folded) said.unshift(t('drawing.diagram.folded')); const lines = wired.length ? key.lines.concat(t('drawing.diagram.noscale')) : [t(parts.size ? 'drawing.diagram.loose' : 'drawing.diagram.none')];
      if (over) said.push(t('drawing.diagram.over')); if (pages.length > MOST_SHEETS) { said.push(t('drawing.diagram.left', { n: pages.length - MOST_SHEETS })); pages = pages.slice(0, MOST_SHEETS); }
      return pages.map((draw, i) => ({ rows: [], info: {}, title: name, paper, scale: 1000, grid: false, ground: [],
        site: { focus: [0, 0, frame.w, frame.h], scale: false, north: false, alt: [name, drawn.map((s) => s.name || t('drawing.services.nosystem')).join(', ')].filter(Boolean).join(': '), declaration: [], page: '', title: o.titleOf(name), sections: [Object.assign({}, key, { heading: name, lines }), ...(said.length ? [{ heading: t('drawing.diagram.gaps'), lines: said }] : [])], draw: (ctx, _toMm, h) => draw(ctx, h) },
        label: pages.length > 1 ? `${name} (${i + 1}/${pages.length})` : name, facts: { diagram: Object.assign({ form: rises ? 'riser' : 'flow', parts: parts.size, pieces: wired.length, loops, groups: own.map((g) => [g.name, g.n]), said, pages: pages.length }, facts) } }));
    }
    const at = (/** @type {(...a: any[]) => Generator<any, any, any>} */ work) => (/** @type {any[]} */ ...a) => turns.whole(work(...a));
    return { sheetsOf, place, parted: at(parts), riserPages: at(riser) };
  });
})();
