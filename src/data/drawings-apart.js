// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The drawings that lie beside each other in one file (plans, sections and elevations in natural size), so that Bygg delar reads one of
 * them. The app's own files say in their first comments where each drawing lies and how far it is moved from the model
 * (`comment`, written by viz/model-dxf); in another file they are what lies apart, some three metres from the rest, named by the text at each
 * that says plan, section or elevation. A framed sheet, on a page, in a DXF file or scanned, has its views told apart within the frame; a scanned
 * one's are only proposed (`guess`), since its lines and letters are read out of a picture: nothing takes one of them before a person has.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /** data/feet-inches' kernel, by the name it has in the worker too. */ let dataspatiumFeet = /** @type {any} */ (null);

  /**
   * The views of a sheet as an office prints it: what stands within the frame, apart from the title block, each with the title under it and
   * the scale written there. A standalone function without outer references, as dataspatiumDrawingsApart, which calls it.
   * @param {any[]} items the lines and texts @param {number} mm the drawing's units per millimetre of paper @param {{OTHER: RegExp, PLAN: RegExp, LEVEL: RegExp}} words
   * @param {''|'dxf'|'scan'} [how] dxf: a sheet in a drawing file, whose titles need not say a scale; scan: lines found in a picture, a little askew and in pieces, whose words may be unread
   * @returns {Array<{name: string, kind: ''|'plan'|'other', box: number[], offset: null, scale: number|null, zone: number[]|null, edge?: number, guess?: {sure: 'high'|'medium'|'low', why: string[], turn: number}}>} zone: where the title itself stands; none when it is no such sheet
   *   scan: guess: how sure the split is and what makes it less so (untitled, noscale, close, unsteady, askew), the sheet's turn in degrees; edge: how far outside its box a view may reach
   */
  function dataspatiumSheetViews(items, mm, words, how = '') {
    const feet = dataspatiumFeet(); const scan = how === 'scan'; const { cos, sin } = Math;
    /** The gaps between two views that are tried, the widest first, the least side of a view and of anything at all (mm of paper), the most squares looked at. */
    const GAPS = [30, 20, 12, 7, 4]; const LEAST = 25; const MOST = 200000;
    /** What a title block asks for, and the scale under a view's title. */
    const BLOCK = /^\s*(?:project|sheet|drawn|checked|approved|scale|date|revision|client|owner|issued|projekt|uppdrag|ritad|ritn|konstr|granskad|godkänd|handl|skala|datum|bet\b|ändring|blad|format|beställare|gezeichnet|geprüft|ma(?:ß|ss)stab|blatt|bauherr|plannummer|no\.?\s+desc)/i;
    const SCALE = /^\s*(?:scale|skala|ma(?:ß|ss)stab|målestok+)?\s*[:=]?\s*1\s?:\s?(\d{1,3}(?:[ .]000)|\d{1,5})\s*(?:\(?A\d\)?)?\s*$/i;
    /** The scale a whole text is, 0 for none; `tail`: the one a title ends with. */
    const scaleIn = (text) => { const m = SCALE.exec(text); if (m) return Number(m[1].replace(/[ .]/, '')); const got = feet.scales(text)[0]; if (!got) return 0; const s = feet.plain(text); return /[\p{L}\d]/u.test(s.slice(0, got.at).replace(/scale|skala|ma(?:ß|ss)stab/i, '') + s.slice(got.end)) ? 0 : got.n; };
    const tail = (text) => { const m = /(?:^|[\s(])1\s?:\s?(\d{1,3}[ .]000|\d{1,5})\s*\)?\s*$/.exec(text); if (m) return Number(m[1].replace(/[ .]/, '')); const got = feet.scales(text).pop(); return got ? got.n : 0; };
    // A sheet askew in the scanner is looked at straight: its lines turned by the direction most of their length has.
    let turn = 0; const spun = (p, a) => [p[0] * cos(a) - p[1] * sin(a), p[0] * sin(a) + p[1] * cos(a)];
    if (scan) {
      const bins = new Map(); const segs = []; for (const x of items) if (x.pts && x.kind !== 'arc' && x.kind !== 'circle') for (let i = 0; i + 1 < x.pts.length; i++) { const [a, b] = [x.pts[i], x.pts[i + 1]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 10 * mm) continue; let t = Math.atan2(b[1] - a[1], b[0] - a[0]) % (Math.PI / 2); if (t > Math.PI / 4) t -= Math.PI / 2; if (t < -Math.PI / 4) t += Math.PI / 2; if (Math.abs(t) > 0.2) continue; segs.push([t, l]); const k = Math.round(t / 0.004); bins.set(k, (bins.get(k) || 0) + l); }
      const top = Array.from(bins.entries()).sort((a, b) => b[1] - a[1])[0]; if (top) { const near = segs.filter(([t]) => Math.abs(t - top[0] * 0.004) < 0.008); const sum = near.reduce((n, [, l]) => n + l, 0); turn = near.reduce((n, [t, l]) => n + t * l, 0) / sum; }
      if (Math.abs(turn) < 0.0003) turn = 0; else items = items.map((x) => Object.assign({}, x, x.pts ? { pts: x.pts.map((p) => spun(p, -turn)) } : {}, x.c ? { c: spun(x.c, -turn) } : {}));
    }
    const grow = (a, b) => { a[0] = Math.min(a[0], b[0]); a[1] = Math.min(a[1], b[1]); a[2] = Math.max(a[2], b[2]); a[3] = Math.max(a[3], b[3]); return a; };
    const boxOf = (pts) => pts.reduce((b, p) => grow(b, [p[0], p[1], p[0], p[1]]), [Infinity, Infinity, -Infinity, -Infinity]);
    const drawn = items.filter((x) => x.pts && x.pts.length && x.pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).map((x) => ({ x, b: boxOf(x.pts) })); if (!drawn.length) return [];
    const reach = (b) => Math.max(b[2] - b[0], b[3] - b[1]); const large = scan ? drawn.filter(({ b }) => reach(b) >= 5 * mm) : drawn; if (!large.length) return [];
    const whole = large.reduce((b, y) => grow(b, y.b), [Infinity, Infinity, -Infinity, -Infinity]); const [w, h] = [whole[2] - whole[0], whole[3] - whole[1]];
    // The frame, and the line that parts the title block from the rest: as long as the sheet, and along it.
    const square = (pts) => pts.every((p, i) => !i || Math.abs(p[0] - pts[i - 1][0]) < 0.2 * mm || Math.abs(p[1] - pts[i - 1][1]) < 0.2 * mm);
    const frame = drawn.filter(({ x, b }) => { const [a, c] = [b[2] - b[0], b[3] - b[1]]; return square(x.pts) && ((a > 0.9 * w && c > 0.9 * h) || (a > 0.9 * w && c < mm) || (c > 0.9 * h && a < mm)); });
    // In a picture a line of the frame is in pieces, broken where another meets it.
    if (scan) for (const k of [0, 1]) {
      const flat = large.filter(({ x, b }) => x.pts.length === 2 && b[3 - k] - b[1 - k] < Math.max(0.8 * mm, 0.006 * (b[2 + k] - b[k]))).map((y) => ({ y, at: (y.b[1 - k] + y.b[3 - k]) / 2 })).sort((a, b) => a.at - b.at);
      for (let i = 0; i < flat.length;) {
        let j = i + 1; while (j < flat.length && flat[j].at - flat[j - 1].at < 0.5 * mm && flat[j].at - flat[i].at < 1.5 * mm) j++; const row = flat.slice(i, j).map((q) => q.y).sort((a, b) => a.b[k] - b.b[k]); let long = 0; let end = -Infinity;
        for (const { b } of row) { long += Math.max(0, b[2 + k] - Math.max(b[k], end)); end = Math.max(end, b[2 + k]); } if (long > 0.8 * (k ? h : w)) { const box = row.reduce((b, q) => grow(b, q.b), [Infinity, Infinity, -Infinity, -Infinity]); for (const q of row) frame.push({ x: q.x, b: box }); } i = j;
      }
    }
    const texts = items.filter((x) => x.kind === 'text' && x.text && x.text.length <= 80); const asks = texts.filter((x) => BLOCK.test(x.text));
    let block = /** @type {number[]|null} */ (null);
    for (const { b } of frame) {
      const up = b[2] - b[0] < mm; if (!up && b[3] - b[1] >= (scan ? 2 : 1) * mm) continue; const k = up ? 0 : 1; const at = b[k];
      for (const side of [1, -1]) { const deep = side > 0 ? whole[k + 2] - at : at - whole[k]; if (deep < 15 * mm || deep > 0.4 * (up ? w : h) || asks.filter((x) => (x.c[k] - at) * side > 0).length < 3) continue; const one = whole.slice(); one[side > 0 ? k : k + 2] = at; if (!block || (one[2] - one[0]) * (one[3] - one[1]) < (block[2] - block[0]) * (block[3] - block[1])) block = one; }
    }
    const within = (b, p, pad = 0) => p[0] >= b[0] - pad && p[0] <= b[2] + pad && p[1] >= b[1] - pad && p[1] <= b[3] + pad; const off = new Set(frame.map((y) => y.x));
    // A title says what the view is, and its scale stands by it.
    const scales = texts.filter((x) => scaleIn(x.text)); const inBlock = (x) => !!block && within(block, x.c);
    const saying = texts.filter((x) => !inBlock(x) && !words.LEVEL.test(x.text) && !feet.mark(x.text) && (words.OTHER.test(x.text) || words.PLAN.test(x.text))); const first = (x) => x.text.split('\n')[0].trim(); const bare = (s) => s.replace(/[\s,:(–-]*(?:scale|skala|ma(?:ß|ss)stab)?[\s:]*(?:1\s?:\s?[\d .]+|\d[\d\s/-]*["″”]\s?=.*)\)?\s*$/i, '').trim() || s;
    let titles = saying.map((x) => {
      const left = (y) => y.c[0] - y.text.length * 0.3 * y.h; const by = scales.filter((y) => y !== x && !inBlock(y) && x.c[1] - y.c[1] > 0 && x.c[1] - y.c[1] < 4 * Math.max(x.h, y.h) && Math.abs(left(y) - left(x)) < 12 * x.h).sort((p, q) => q.c[1] - p.c[1])[0];
      const own = !by && how ? tail(first(x)) : 0; const zone = (y) => [left(x) - 6 * x.h, y - 2 * x.h, x.c[0] + x.text.length * 0.4 * x.h, x.c[1] + 2 * x.h];
      return by ? { text: first(x), at: [left(x), x.c[1]], h: x.h, scale: scaleIn(by.text), zone: zone(by.c[1]) } : own ? { text: bare(first(x)), at: [left(x), x.c[1]], h: x.h, scale: own, zone: zone(x.c[1]) } : null;
    }).filter((x) => x !== null);
    // Titles that say no scale: the largest of what says what a view is. A room or a note that says as much is written smaller.
    if (how) { const tall = Math.max(0, ...titles.map((x) => x.h)) || Math.max(0, ...saying.map((x) => x.h)); titles = titles.concat(/** @type {any[]} */ (saying.filter((x) => x.h >= (scan ? 0.75 : 0.9) * tall && !titles.some((y) => x.c[0] >= y.zone[0] && x.c[0] <= y.zone[2] && x.c[1] >= y.zone[1] && x.c[1] <= y.zone[3])).map((x) => ({ text: first(x), at: [x.c[0] - x.text.length * 0.3 * x.h, x.c[1]], h: x.h, scale: null, zone: [x.c[0] - x.text.length * 0.4 * x.h, x.c[1] - 2 * x.h, x.c[0] + x.text.length * 0.4 * x.h, x.c[1] + 2 * x.h] })))); }
    /** The ring with the view's number and the line under its title are none of the view. */
    const marks = (b) => titles.some(({ zone: z }) => b[0] >= z[0] && b[0] <= z[2] && b[1] >= z[1] && b[3] <= z[3]);
    const rest = drawn.filter(({ x, b }) => !off.has(x) && !(scan && reach(b) < 1.2 * mm) && !marks(b) && !(block && within(block, [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])));

    /** What lies nearer each other than a gap, as boxes; one within another's belongs to it. @param {number} gap @returns {number[][]|null} */
    function apart(gap) {
      const cell = gap * mm / 2; const cells = new Map();
      for (const { x } of rest) for (let i = 0, n = x.pts.length; i < n; i++) {
        const a = x.pts[i]; const b = i + 1 < n ? x.pts[i + 1] : x.closed ? x.pts[0] : a; const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell); if (steps > MOST) return null;
        for (let s = 0; s <= steps; s++) { const f = steps ? s / steps : 0; const p = [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]; const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); const c = cells.get(k); if (c) grow(c, [p[0], p[1], p[0], p[1]]); else cells.set(k, [p[0], p[1], p[0], p[1]]); }
        if (cells.size > MOST) return null;
      }
      const out = []; const seen = new Set();
      for (const first of cells.keys()) {
        if (seen.has(first)) continue; seen.add(first); const queue = [first]; const box = cells.get(first).slice();
        while (queue.length) { const k = queue.pop(); const [cx, cy] = k.split(',').map(Number); grow(box, cells.get(k)); for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) { const near = x + ',' + y; if (cells.has(near) && !seen.has(near)) { seen.add(near); queue.push(near); } } }
        out.push(box);
      }
      for (let i = 0; i < out.length; i++) for (let j = 0; j < out.length; j++) if (i !== j && out[i][0] <= out[j][2] && out[j][0] <= out[i][2] && out[i][1] <= out[j][3] && out[j][1] <= out[i][3]) { grow(out[i], out[j]); out.splice(j, 1); i = -1; break; }
      return out;
    }
    /** A title block that no line parts from the rest: a figure of its own with its words in it. */
    const isBlock = (b) => asks.filter((x) => within(b, x.c, 2 * mm)).length >= 3 || (scan && inCorner(b));
    /** The same in a picture whose words are not read: what stands in a corner of the frame, on two of its lines. No drawing does. */
    const edges = frame.reduce((e, { b }) => { if (b[2] - b[0] > 0.7 * w) { e[1] = Math.min(e[1], b[1]); e[3] = Math.max(e[3], b[3]); } if (b[3] - b[1] > 0.7 * h) { e[0] = Math.min(e[0], b[0]); e[2] = Math.max(e[2], b[2]); } return e; }, [Infinity, Infinity, -Infinity, -Infinity]);
    const inCorner = (b) => edges.every(Number.isFinite) && (Math.abs(b[0] - edges[0]) < 3 * mm || Math.abs(b[2] - edges[2]) < 3 * mm) && (Math.abs(b[1] - edges[1]) < 3 * mm || Math.abs(b[3] - edges[3]) < 3 * mm);
    // A view's title stands under it, or over it.
    // Where a title may stand between two views, the sheet's own habit tells which it is of: all under theirs, or all over.
    let side = 0; const edge = (b, t, k) => Math.hypot(Math.max(b[0] - t.at[0], 0, t.at[0] - b[2]), (k > 0 ? b[1] - t.at[1] : t.at[1] - b[3]) < -0.1 * (b[3] - b[1]) ? 4 * Math.max(w, h) : k > 0 ? b[1] - t.at[1] : t.at[1] - b[3]);
    const far = (b, t) => { if (side) return edge(b, t, side); const dx = Math.max(b[0] - t.at[0], 0, t.at[0] - b[2]); const dy = Math.max(b[1] - t.at[1], 0, (t.at[1] - b[3]) * 2); return Math.hypot(dx, dy); };
    let views = /** @type {Array<{box: number[], t: any}>} */ ([]); let boxes = /** @type {number[][]} */ ([]);
    const large2 = (b) => b[2] - b[0] >= LEAST * mm && b[3] - b[1] >= LEAST * mm; const sized = (b) => large2(b) && (!scan || (Math.min(b[2] - b[0], b[3] - b[1]) >= 0.08 * Math.max(w, h) && (b[2] - b[0]) * (b[3] - b[1]) >= 0.02 * w * h));
    let best = -1; let tried = /** @type {number[]} */ ([]); let gapUsed = 0;
    for (const gap of GAPS) {
      if (scan && !titles.length && gap < 12) break; const got = apart(gap); if (!got || got.length > 1000) return []; const now = got.filter((b) => !isBlock(b) && Math.max(b[2] - b[0], b[3] - b[1]) >= 8 * mm && Math.min(b[2] - b[0], b[3] - b[1]) >= 4 * mm);
      if (how && titles.length) { const big = now.filter(large2); const sum = (k) => titles.reduce((n, t) => n + Math.min(4 * Math.max(w, h), ...big.map((b) => edge(b, t, k))), 0); side = sum(1) <= sum(-1) ? 1 : -1; }
      const own = titles.map((t) => (how && now.some(large2) ? now.filter(large2) : now.slice()).sort((a, b) => far(a, t) - far(b, t))[0]); const n = titles.length ? new Set(own).size : how ? now.filter(sized).length : 0; tried.push(now.filter((b) => sized(b) || own.includes(b)).length);
      // A page's own lines go down to the least gap; a picture's fall to pieces there, so that the widest that parts the most is kept.
      if (how && n <= best) continue; best = n; boxes = now; gapUsed = gap;
      views = boxes.map((box) => ({ box, t: how ? titles.filter((_t, i) => own[i] === box).sort((a, b) => far(box, a) - far(box, b))[0] : titles.slice().sort((a, b) => far(box, a) - far(box, b))[0] }));
      if (n === titles.length && !(scan && !titles.length)) break;
    }
    // Pieces of one view, which its title has in common, are one, when no other view lies between them.
    for (let i = 0; i < views.length; i++) for (let j = i + 1; j < views.length; j++) if (views[i].t && views[i].t === views[j].t) { const both = grow(views[i].box.slice(), views[j].box); if (!views.some((v, k) => k !== i && k !== j && v.t !== views[i].t && v.box[0] < both[2] && v.box[2] > both[0] && v.box[1] < both[3] && v.box[3] > both[1])) { views[i].box = both; views.splice(j, 1); i = -1; break; } }
    views = views.filter(({ box: b, t }) => (t ? large2(b) : sized(b)));
    /** Without a scale at it: the tallest text at the view that says what it is. */
    const named = (b) => { if (how) return ''; const list = saying.filter((x) => x.c[0] > b[0] - 25 * mm && x.c[0] < b[2] + 25 * mm && x.c[1] > b[1] - 50 * mm && x.c[1] < b[3] + 25 * mm).sort((p, q) => q.h - p.h)[0]; return list ? list.text.split('\n')[0].trim() : ''; };
    const out = views.map(({ box, t }) => { const name = t ? t.text : named(box); return { name, kind: /** @type {any} */ (!name ? '' : words.OTHER.test(name) ? 'other' : words.PLAN.test(name) ? 'plan' : ''), box, offset: null, scale: t ? t.scale : null, zone: t ? t.zone : null }; }).sort((a, b) => (scan ? Math.round((a.box[0] - b.box[0]) / (10 * mm)) : a.box[0] - b.box[0]) || a.box[1] - b.box[1]);
    const told = out.filter((x) => x.kind);
    if (scan) {
      if (out.length < 2) return [];
      // How sure it is: a title at each view, the same views whether a wider or a narrower gap parts them, and air between them.
      const i = GAPS.indexOf(gapUsed); const steady = [tried[i - 1], tried[i + 1]].filter((n) => n !== undefined).some((n) => n === tried[i]) || (gapUsed === GAPS[0] && tried.length === 1); const parts = out.map((x) => x.box);
      const air = Math.min(...parts.flatMap((a, k) => parts.slice(k + 1).map((b) => Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3])))); const degrees = Math.round(turn * 1800 / Math.PI) / 10;
      const why = [].concat(told.length < out.length ? ['untitled'] : out.some((x) => !x.scale) ? ['noscale'] : [], air < 10 * mm ? ['close'] : [], steady ? [] : ['unsteady'], Math.abs(degrees) >= 0.5 ? ['askew'] : []);
      const sure = !told.length || air < 10 * mm || (told.length < out.length && !steady) ? 'low' : why.some((x) => x === 'untitled' || x === 'unsteady') ? 'medium' : 'high'; const back = (b) => boxOf([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map((p) => spun(p, turn)));
      return out.map((x) => { const box = back(x.box); return Object.assign(x, { box, zone: x.zone ? back(x.zone) : null, edge: Math.max(0, air / 2 - ((box[2] - box[0]) - (x.box[2] - x.box[0])) / 2), guess: { sure, why, turn: degrees } }); });
    }
    return told.length > 1 || (told.length === 1 && (!!block || /** @type {number[][]} */ (apart(GAPS[0]) || []).some(isBlock))) ? out : [];
  }

  /**
   * A standalone function without outer references but the one above, since it runs in data/drawing-parts' worker.
   * @param {any} drawing data/dxf's `partsOf` @param {number} factor metres per drawing unit
   * @returns {Array<{name: string, kind: ''|'plan'|'other', box: number[], offset: number[]|null, scale?: number|null, guess?: any}>} none when there is only one: the box and
   *   the offset from the model in the drawing's units, the offset null where the file does not say it; scale: the one written at a sheet's view, for a
   *   drawing file against the one its sheet is drawn in, so that 1 is natural size
   */
  function dataspatiumDrawingsApart(drawing, factor) {
    /** At least how far apart (m) two drawings lie (up to half as much more), and the least side of one; the most squares looked at. */
    const APART = 2.5; const LEAST = 3; const MOST = 200000;
    const OTHER = /situationsplan|site ?plan|sektion|section|schnitt|snitt|leikkaus|snið|fasad|facade|façade|elevation|ansicht|julkisivu|útlit|oppriss|opriss|detalj|detail|förteckning|schedule|key ?plan|orienteringsplan|lageplan|übersichtsplan/i;
    const PLAN = /plan|våning|vån\b|etage|etasje|grunnmynd|pohjapiirr|kerros|floor|store?y|grundri(ss|ß)|geschoss|hæð/i;
    /** A storey's name at a level's mark in a section. */
    const LEVEL = /[+±−-]\s?\d+[.,]\d/;
    const unit = factor || 1; const own = { mm: 0.001, m: 1 }[drawing.units] || unit;
    const texts = drawing.items.filter((it) => it.kind === 'text' && it.text.length <= 80);
    /** The name: the tallest text at the drawing that says what it is, one of the layer of names before the others. */
    const named = (box, sure) => {
      const pad = APART / unit; let best = null;
      for (const it of texts) {
        const [x, y] = it.c; const title = it.layer === 'TITLES';
        if (x < box[0] - pad || x > box[2] + pad || y < box[1] - 2 * pad || y > box[3] + pad || !(title || (!sure && !LEVEL.test(it.text) && (OTHER.test(it.text) || PLAN.test(it.text))))) continue;
        if (!best || (title && best.layer !== 'TITLES') || (it.h > best.h && title === (best.layer === 'TITLES'))) best = it;
      }
      const name = best ? best.text.split('\n')[0].trim() : '';
      return { name, kind: /** @type {any} */ (!name ? '' : OTHER.test(name) ? 'other' : PLAN.test(name) ? 'plan' : '') };
    };
    // A page of a PDF: its views, or it is one drawing.
    if (drawing.units === 'pt') return dataspatiumSheetViews(drawing.items, 72 / 25.4, { OTHER, PLAN, LEVEL }, drawing.scanned ? 'scan' : '');
    // A picture has no size of its own: it is taken for an A1, as wide or as high, which only the gaps are measured by.
    if (drawing.scanned) return dataspatiumSheetViews(drawing.items, drawing.per || 1, { OTHER, PLAN, LEVEL }, 'scan');
    if (drawing.said && drawing.said.length > 1) return drawing.said.map((d) => { const box = d.box.map((v) => v / own); return Object.assign(named(box, true), { box, offset: d.offset.map((v) => v / own) }); });

    // The squares lines go through, joined with those within two squares of them.
    const cell = APART / 2 / unit; const cells = new Map(); const key = (x, y) => x + ',' + y;
    for (const it of drawing.items) {
      const n = it.pts.length;
      for (let i = 0; i < n; i++) {
        const a = it.pts[i]; const b = i + 1 < n ? it.pts[i + 1] : it.closed ? it.pts[0] : a;
        if (![a[0], a[1], b[0], b[1]].every(Number.isFinite)) continue;
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cell);
        if (steps > MOST) return [];
        for (let s = 0; s <= steps; s++) {
          const f = steps ? s / steps : 0; const x = a[0] + f * (b[0] - a[0]); const y = a[1] + f * (b[1] - a[1]);
          const k = key(Math.floor(x / cell), Math.floor(y / cell)); const c = cells.get(k);
          if (!c) cells.set(k, [x, y, x, y]); else { c[0] = Math.min(c[0], x); c[1] = Math.min(c[1], y); c[2] = Math.max(c[2], x); c[3] = Math.max(c[3], y); }
        }
        if (cells.size > MOST) return [];
      }
    }
    let boxes = []; const seen = new Set();
    const grow = (a, b) => { a[0] = Math.min(a[0], b[0]); a[1] = Math.min(a[1], b[1]); a[2] = Math.max(a[2], b[2]); a[3] = Math.max(a[3], b[3]); };
    for (const first of cells.keys()) {
      if (seen.has(first)) continue;
      seen.add(first); const queue = [first]; const box = cells.get(first).slice();
      while (queue.length) {
        const k = queue.pop(); const [cx, cy] = k.split(',').map(Number); grow(box, cells.get(k));
        for (let x = cx - 2; x <= cx + 2; x++) for (let y = cy - 2; y <= cy + 2; y++) { const near = key(x, y); if (cells.has(near) && !seen.has(near)) { seen.add(near); queue.push(near); } }
      }
      boxes.push(box);
    }
    if (boxes.length > 1000) return [];
    // What lies within another's box (a drawing in its frame) belongs to it.
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < boxes.length && !again; i++) for (let j = i + 1; j < boxes.length && !again; j++) {
        const a = boxes[i]; const b = boxes[j];
        if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) { grow(a, b); boxes.splice(j, 1); again = true; }
      }
    }
    /**
     * The views of a drawing in its frame: a rectangle round all of it with the sides of a sheet. The sheet is drawn in the scale that makes the
     * frame a sheet's, 1:1 for one drawn on its paper, among those the texts say; when none does it is taken for an A1.
     */
    const viewsIn = (box) => {
      const [w, h] = [box[2] - box[0], box[3] - box[1]]; const [long, less] = [Math.max(w, h), Math.min(w, h)]; if (!(less > 0) || long / less < 1.24 || long / less > 1.65) return [];
      const items = drawing.items.filter((x) => { const p = x.c || x.pts[0]; return !!p && p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3]; }); const side = { u: 0, v: 0 };
      if (!items.some((x) => { if (!x.pts || x.pts.length < 2) return false; const xs = x.pts.map((p) => p[0]); const ys = x.pts.map((p) => p[1]); const [a, b] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; if (a > 0.95 * w && b < 0.002 * h) side.u++; if (b > 0.95 * h && a < 0.002 * w) side.v++; return (a > 0.95 * w && b > 0.95 * h && x.pts.length < 7) || (side.u > 1 && side.v > 1); })) return [];
      const paper = (n) => [1219, 1189, 1118, 914, 864, 841, 610, 594, 559, 457, 432, 420, 297].some((p) => { const d = p - long * unit * 1000 / n; return d >= -2 && d <= Math.max(12, 0.05 * p); }); const feet = dataspatiumFeet();
      const said = texts.filter((x) => x.c[0] >= box[0] && x.c[0] <= box[2] && x.c[1] >= box[1] && x.c[1] <= box[3]).flatMap((x) => Array.from(x.text.matchAll(/(?<![\d:.,])1\s?:\s?(\d{1,4})(?!\d)/g)).map((m) => Number(m[1])).concat(feet.scales(x.text).map((y) => y.n)));
      const n = [1].concat(Array.from(new Set(said)).sort((a, b) => said.filter((x) => x === b).length - said.filter((x) => x === a).length)).find((x) => x >= 1 && paper(x)); const mm = n ? n / 1000 / unit : long / 841;
      return dataspatiumSheetViews(items, mm, { OTHER, PLAN, LEVEL }, 'dxf').map((x) => { const scale = n && x.scale ? x.scale / n : null; return Object.assign(x, { scale, edge: 1.2 / unit / (scale || 1) }); });
    };
    // A sheet drawn on its paper is smaller than any house.
    const all = boxes.reduce((b, x) => { grow(b, x); return b; }, [Infinity, Infinity, -Infinity, -Infinity]); if (Math.max(all[2] - all[0], all[3] - all[1]) * unit < 1.4) return viewsIn(all);
    const framed = boxes.slice(0, 100).map((b) => ({ b, views: viewsIn(b) })); if (framed.some((x) => x.views.length)) return framed.flatMap((x) => (x.views.length ? x.views : x.b[2] - x.b[0] >= LEAST / unit && x.b[3] - x.b[1] >= LEAST / unit ? [Object.assign(named(x.b, false), { box: x.b, offset: null })] : [])).sort((a, b) => a.box[0] - b.box[0] || a.box[1] - b.box[1]);
    boxes = boxes.filter((b) => b[2] - b[0] >= LEAST / unit && b[3] - b[1] >= LEAST / unit).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return boxes.length > 1 && boxes.length <= 100 ? boxes.map((box) => Object.assign(named(box, false), { box, offset: null })) : [];
  }

  D.define('data/drawings-apart', ['data/feet-inches'], (inches) => {
    dataspatiumFeet = inches.kernel;
    const metres = (v) => String(Math.round(v * 1000) / 1000);
    /** The comment that says where a drawing lies in the file, and how far from the model (metres). @param {number[]} box @param {number[]} offset */
    const comment = (box, offset) => `Drawing at ${box.map(metres).join(' ')} m, moved ${offset.map(metres).join(' ')} m`;
    /** How far outside its lines (m) a drawing's names and measures may lie, and still be its. */
    const EDGE = 1.2;
    /** The part of the file to read for a drawing, in the file's units: its box, and after it that of the title within it, which is none of the drawing. @param {any} d @param {number} factor metres per unit */
    const areaOf = (d, factor) => { const e = Math.min(EDGE / (factor || 1), d.edge === undefined ? Infinity : d.edge); return [d.box[0] - e, d.box[1] - e, d.box[2] + e, d.box[3] + e].concat(d.zone || []); };
    /** The lines and texts of one of the drawings. @param {any[]} items @param {any} d @param {number} factor metres per unit */
    const within = (items, d, factor) => { const b = areaOf(d, factor); return items.filter((x) => { let p = x.c; if (!p) { const q = [Infinity, Infinity, -Infinity, -Infinity]; for (const y of x.pts) { q[0] = Math.min(q[0], y[0]); q[1] = Math.min(q[1], y[1]); q[2] = Math.max(q[2], y[0]); q[3] = Math.max(q[3], y[1]); } p = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]; } return !!p && !(b.length > 4 && p[0] >= b[4] && p[0] <= b[6] && p[1] >= b[5] && p[1] <= b[7]) && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]; }); };
    /** What tells a storey when its name is said in another language: its number, or that it is the roof. */
    const numbered = (name) => { const s = String(name || ''); if (/(?<!\p{L})(?:tak|roof|dach|tag|katto)/iu.test(s)) return 'roof'; const m = /(?:plan|våning|vån\.?|etage|etasje|floor|level|store?y|geschoss|kerros|hæð|og)\s*[-–.]?\s*(\d{1,2})(?!\d)/i.exec(s) || /(?<!\d)(\d{1,2})(?:\.|:a|:e|st|nd|rd|th)?\s*(?:våning|etage|etasje|floor|og|geschoss|kerros|hæð)/i.exec(s); return m ? String(Number(m[1])) : ''; };
    /** Whether a page's texts are those of a sheet with a title block or with several drawings, each with its scale: its lines are worth reading for them. @param {Array<{text: string}>} texts */
    const isSheet = (texts) => texts.filter((x) => inches.scales(x.text).length > 0 || /^\s*(?:scale|skala|ma(?:ß|ss)stab)?\s*1\s?:\s?\d{1,5}\s*$/i.test(x.text)).length > 1 || texts.filter((x) => /^\s*(?:project|sheet|drawn|checked|approved|scale|date|client|issued|projekt|uppdrag|ritad|granskad|handl|skala|datum|gezeichnet|geprüft|ma(?:ß|ss)stab|blatt|bauherr)/i.test(x.text)).length > 2;
    const plain = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    /** Whether a drawing's name says a storey's: "Plan 1" is not named by "Plan 10". @param {string} name @param {string} storey */
    const says = (name, storey) => { const s = plain(name); const want = plain(storey); for (let i = s.indexOf(want); want && i >= 0; i = s.indexOf(want, i + 1)) if (!/[\p{L}\p{N}]/u.test(s[i - 1] || '') && !/[\p{L}\p{N}]/u.test(s[i + want.length] || '')) return true; return false; };
    /** Whether a drawing is a storey's, by its name or its number. @param {string} name @param {string} storey */
    const isOf = (name, storey) => says(name, storey) || (!!numbered(storey) && numbered(name) === numbered(storey));
    /** Whether the drawings are only proposed: those of a scanned sheet. @param {any[]} drawings */
    const isGuess = (drawings) => (drawings || []).some((d) => d.guess);
    /** The proposed drawing that seems to be a storey's, by its title; -1 for none. For a person to be shown, never to be taken. @param {any[]} drawings @param {string} storey */
    const likely = (drawings, storey) => forStorey((drawings || []).map((d) => Object.assign({}, d, { guess: undefined })), storey);
    /** A proposed split in words, for the person who takes one of them: how many, their names, how sure it is and what makes it less so. @param {any[]} drawings @param {string} storey */
    function told(drawings, storey) {
      const say = (key, params) => D.t('drawing.sheet.' + key, params); const { sure, why, turn } = drawings[0].guess; const at = likely(drawings, storey);
      return say(drawings.some((x) => x.name) ? 'proposed' : 'proposed.bare', { n: drawings.length, list: drawings.map((x, i) => (i + 1) + ' ' + (x.name || say('unnamed'))).join('; '), sure: say('sure.' + sure), why: why.length ? ' (' + why.map((w) => say('why.' + w, { n: D.require('ui/i18n').formatNumber(Math.abs(turn)) })).join(', ') + ')' : '' }) + (at < 0 ? '' : ' ' + say('likely', { n: at + 1, name: storey }));
    }
    /**
     * The drawing to begin with for a storey: the plan that has its name, else the first plan where the file has drawings of other kinds
     * too, says where they belong or is a sheet. -1 for the whole file: nothing says that what lies apart is not one drawing, or the drawings are
     * those proposed for a scanned sheet, which a person takes (`which`).
     * @param {any[]} drawings @param {string} storey
     */
    function forStorey(drawings, storey) {
      if (isGuess(drawings)) return -1;
      const plans = drawings.filter((d) => d.kind === 'plan'); const hit = plans.find((d) => says(d.name, storey));
      if (hit) return drawings.indexOf(hit);
      const own = numbered(storey); const alike = own ? plans.filter((d) => numbered(d.name) === own) : []; if (alike.length === 1 && drawings.some((d) => d.scale !== undefined)) return drawings.indexOf(alike[0]);
      return plans.length && drawings.some((d) => d.kind === 'other' || d.offset || d.scale !== undefined) ? drawings.indexOf(plans[0]) : -1;
    }
    /** Which of the drawings an underlay shows: the one chosen for it, else its storey's. @param {any[]} drawings @param {any} item @param {string} storey */
    const which = (drawings, item, storey) => ((item.kind === 'pdf' || isGuess(drawings)) && drawings[item.drawing] ? item.drawing : forStorey(drawings, storey));
    return { find: dataspatiumDrawingsApart, source: 'const dataspatiumFeet = ' + inches.kernel.toString() + ';\n' + dataspatiumSheetViews.toString() + '\n' + dataspatiumDrawingsApart.toString(), comment, areaOf, within, which, forStorey, isGuess, likely, told, isOf, isSheet };
  });
})();
