// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The drawings that lie beside each other in one file (plans, sections and elevations in natural size), so that Bygg delar reads one of
 * them. The app's own files say in their first comments where each drawing lies and how far it is moved from the model
 * (`comment`, written by viz/model-dxf); in another file they are what lies apart, some three metres from the rest, named by the text at each
 * that says plan, section or elevation.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * The views of a sheet as an office prints it: what stands within the frame, apart from the title block, each with the title under it and
   * the scale written there. A standalone function without outer references, as dataspatiumDrawingsApart, which calls it.
   * @param {any[]} items the lines and texts @param {number} mm the drawing's units per millimetre of paper @param {{OTHER: RegExp, PLAN: RegExp, LEVEL: RegExp}} words
   * @returns {Array<{name: string, kind: ''|'plan'|'other', box: number[], offset: null, scale: number|null, zone: number[]|null}>} zone: where the title itself stands; none when it is no such sheet
   */
  function dataspatiumSheetViews(items, mm, words) {
    /** The gaps between two views that are tried, the widest first, the least side of a view and of anything at all (mm of paper), the most squares looked at. */
    const GAPS = [30, 20, 12, 7, 4]; const LEAST = 25; const MOST = 200000;
    /** What a title block asks for, and the scale under a view's title. */
    const BLOCK = /^\s*(?:project|sheet|drawn|checked|approved|scale|date|revision|client|owner|issued|projekt|uppdrag|ritad|ritn|konstr|granskad|godkänd|handl|skala|datum|bet\b|ändring|blad|format|beställare|gezeichnet|geprüft|ma(?:ß|ss)stab|blatt|bauherr|plannummer|no\.?\s+desc)/i;
    const SCALE = /^\s*(?:scale|skala|ma(?:ß|ss)stab|målestok+)?\s*[:=]?\s*1\s?:\s?(\d{1,3}(?:[ .]000)|\d{1,5})\s*(?:\(?A\d\)?)?\s*$/i;
    const grow = (a, b) => { a[0] = Math.min(a[0], b[0]); a[1] = Math.min(a[1], b[1]); a[2] = Math.max(a[2], b[2]); a[3] = Math.max(a[3], b[3]); return a; };
    const boxOf = (pts) => pts.reduce((b, p) => grow(b, [p[0], p[1], p[0], p[1]]), [Infinity, Infinity, -Infinity, -Infinity]);
    const drawn = items.filter((x) => x.pts && x.pts.length && x.pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).map((x) => ({ x, b: boxOf(x.pts) })); if (!drawn.length) return [];
    const whole = drawn.reduce((b, y) => grow(b, y.b), [Infinity, Infinity, -Infinity, -Infinity]); const [w, h] = [whole[2] - whole[0], whole[3] - whole[1]];
    // The frame, and the line that parts the title block from the rest: as long as the sheet, and along it.
    const square = (pts) => pts.every((p, i) => !i || Math.abs(p[0] - pts[i - 1][0]) < 0.2 * mm || Math.abs(p[1] - pts[i - 1][1]) < 0.2 * mm);
    const frame = drawn.filter(({ x, b }) => { const [a, c] = [b[2] - b[0], b[3] - b[1]]; return square(x.pts) && ((a > 0.9 * w && c > 0.9 * h) || (a > 0.9 * w && c < mm) || (c > 0.9 * h && a < mm)); });
    const texts = items.filter((x) => x.kind === 'text' && x.text && x.text.length <= 80); const asks = texts.filter((x) => BLOCK.test(x.text));
    let block = /** @type {number[]|null} */ (null);
    for (const { b } of frame) {
      const up = b[2] - b[0] < mm; if (!up && b[3] - b[1] >= mm) continue; const k = up ? 0 : 1; const at = b[k];
      for (const side of [1, -1]) { const deep = side > 0 ? whole[k + 2] - at : at - whole[k]; if (deep < 15 * mm || deep > 0.4 * (up ? w : h) || asks.filter((x) => (x.c[k] - at) * side > 0).length < 3) continue; const one = whole.slice(); one[side > 0 ? k : k + 2] = at; if (!block || (one[2] - one[0]) * (one[3] - one[1]) < (block[2] - block[0]) * (block[3] - block[1])) block = one; }
    }
    const within = (b, p, pad = 0) => p[0] >= b[0] - pad && p[0] <= b[2] + pad && p[1] >= b[1] - pad && p[1] <= b[3] + pad; const off = new Set(frame.map((y) => y.x));
    // A title says what the view is, and its scale stands by it.
    const scales = texts.filter((x) => SCALE.test(x.text)); const inBlock = (x) => !!block && within(block, x.c);
    const titles = texts.filter((x) => !inBlock(x) && !words.LEVEL.test(x.text) && (words.OTHER.test(x.text) || words.PLAN.test(x.text))).map((x) => {
      const left = (y) => y.c[0] - y.text.length * 0.3 * y.h; const by = scales.filter((y) => y !== x && !inBlock(y) && x.c[1] - y.c[1] > 0 && x.c[1] - y.c[1] < 4 * Math.max(x.h, y.h) && Math.abs(left(y) - left(x)) < 12 * x.h).sort((p, q) => q.c[1] - p.c[1])[0];
      return by ? { text: x.text.split('\n')[0].trim(), at: [left(x), x.c[1]], h: x.h, scale: Number(/** @type {any} */ (SCALE.exec(by.text))[1].replace(/[ .]/, '')), zone: [left(x) - 6 * x.h, by.c[1] - 2 * x.h, x.c[0] + x.text.length * 0.4 * x.h, x.c[1] + 2 * x.h] } : null;
    }).filter((x) => x !== null);
    /** The ring with the view's number and the line under its title are none of the view. */
    const marks = (b) => titles.some(({ zone: z }) => b[0] >= z[0] && b[0] <= z[2] && b[1] >= z[1] && b[3] <= z[3]);
    const rest = drawn.filter(({ x, b }) => !off.has(x) && !marks(b) && !(block && within(block, [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])));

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
    const isBlock = (b) => asks.filter((x) => within(b, x.c, 2 * mm)).length >= 3;
    // A view's title stands under it, or over it.
    const far = (b, t) => { const dx = Math.max(b[0] - t.at[0], 0, t.at[0] - b[2]); const dy = Math.max(b[1] - t.at[1], 0, (t.at[1] - b[3]) * 2); return Math.hypot(dx, dy); };
    let views = /** @type {Array<{box: number[], t: any}>} */ ([]); let boxes = /** @type {number[][]} */ ([]);
    for (const gap of GAPS) {
      const got = apart(gap); if (!got || got.length > 1000) return []; boxes = got.filter((b) => !isBlock(b) && Math.max(b[2] - b[0], b[3] - b[1]) >= 8 * mm && Math.min(b[2] - b[0], b[3] - b[1]) >= 4 * mm);
      const own = titles.map((t) => boxes.slice().sort((a, b) => far(a, t) - far(b, t))[0]); views = boxes.map((box) => ({ box, t: titles.slice().sort((a, b) => far(box, a) - far(box, b))[0] }));
      if (new Set(own).size === titles.length) break;
    }
    // Pieces of one view, which its title has in common, are one, when no other view lies between them.
    for (let i = 0; i < views.length; i++) for (let j = i + 1; j < views.length; j++) if (views[i].t && views[i].t === views[j].t) { const both = grow(views[i].box.slice(), views[j].box); if (!views.some((v, k) => k !== i && k !== j && v.t !== views[i].t && v.box[0] < both[2] && v.box[2] > both[0] && v.box[1] < both[3] && v.box[3] > both[1])) { views[i].box = both; views.splice(j, 1); i = -1; break; } }
    views = views.filter(({ box: b }) => Math.min(b[2] - b[0], b[3] - b[1]) >= LEAST * mm);
    /** Without a scale at it: the tallest text at the view that says what it is. */
    const named = (b) => { const list = texts.filter((x) => !inBlock(x) && !words.LEVEL.test(x.text) && (words.OTHER.test(x.text) || words.PLAN.test(x.text)) && x.c[0] > b[0] - 25 * mm && x.c[0] < b[2] + 25 * mm && x.c[1] > b[1] - 50 * mm && x.c[1] < b[3] + 25 * mm).sort((p, q) => q.h - p.h)[0]; return list ? list.text.split('\n')[0].trim() : ''; };
    const out = views.map(({ box, t }) => { const name = t ? t.text : named(box); return { name, kind: /** @type {any} */ (!name ? '' : words.OTHER.test(name) ? 'other' : words.PLAN.test(name) ? 'plan' : ''), box, offset: null, scale: t ? t.scale : null, zone: t ? t.zone : null }; }).sort((a, b) => a.box[0] - b.box[0] || a.box[1] - b.box[1]);
    const told = out.filter((x) => x.kind); return told.length > 1 || (told.length === 1 && (!!block || /** @type {number[][]} */ (apart(GAPS[0]) || []).some(isBlock))) ? out : [];
  }

  /**
   * A standalone function without outer references but the one above, since it runs in data/drawing-parts' worker.
   * @param {any} drawing data/dxf's `partsOf` @param {number} factor metres per drawing unit
   * @returns {Array<{name: string, kind: ''|'plan'|'other', box: number[], offset: number[]|null, scale?: number|null}>} none when there is only one: the box and
   *   the offset from the model in the drawing's units, the offset null where the file does not say it; scale: the one written at a sheet's view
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
    if (drawing.units === 'pt') return drawing.scanned ? [] : dataspatiumSheetViews(drawing.items, 72 / 25.4, { OTHER, PLAN, LEVEL });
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
    boxes = boxes.filter((b) => b[2] - b[0] >= LEAST / unit && b[3] - b[1] >= LEAST / unit).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return boxes.length > 1 && boxes.length <= 100 ? boxes.map((box) => Object.assign(named(box, false), { box, offset: null })) : [];
  }

  D.define('data/drawings-apart', [], () => {
    const metres = (v) => String(Math.round(v * 1000) / 1000);
    /** The comment that says where a drawing lies in the file, and how far from the model (metres). @param {number[]} box @param {number[]} offset */
    const comment = (box, offset) => `Drawing at ${box.map(metres).join(' ')} m, moved ${offset.map(metres).join(' ')} m`;
    /** How far outside its lines (m) a drawing's names and measures may lie, and still be its. */
    const EDGE = 1.2;
    /** The part of the file to read for a drawing, in the file's units: its box, and after it that of the title within it, which is none of the drawing. @param {any} d @param {number} factor metres per unit */
    const areaOf = (d, factor) => { const e = EDGE / (factor || 1); return [d.box[0] - e, d.box[1] - e, d.box[2] + e, d.box[3] + e].concat(d.zone || []); };
    /** The lines and texts of one of the drawings. @param {any[]} items @param {any} d @param {number} factor metres per unit */
    const within = (items, d, factor) => { const b = areaOf(d, factor); return items.filter((x) => { let p = x.c; if (!p) { const q = [Infinity, Infinity, -Infinity, -Infinity]; for (const y of x.pts) { q[0] = Math.min(q[0], y[0]); q[1] = Math.min(q[1], y[1]); q[2] = Math.max(q[2], y[0]); q[3] = Math.max(q[3], y[1]); } p = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]; } return !!p && !(b.length > 4 && p[0] >= b[4] && p[0] <= b[6] && p[1] >= b[5] && p[1] <= b[7]) && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]; }); };
    /** What tells a storey when its name is said in another language: its number, or that it is the roof. */
    const numbered = (name) => { const s = String(name || ''); if (/(?<!\p{L})(?:tak|roof|dach|tag|katto)/iu.test(s)) return 'roof'; const m = /(?:plan|våning|vån\.?|etage|etasje|floor|level|store?y|geschoss|kerros|hæð|og)\s*[-–.]?\s*(\d{1,2})(?!\d)/i.exec(s) || /(?<!\d)(\d{1,2})(?:\.|:a|:e|st|nd|rd|th)?\s*(?:våning|etage|etasje|floor|og|geschoss|kerros|hæð)/i.exec(s); return m ? String(Number(m[1])) : ''; };
    /** Whether a page's texts are those of a sheet with a title block or with several drawings, each with its scale: its lines are worth reading for them. @param {Array<{text: string}>} texts */
    const isSheet = (texts) => texts.filter((x) => /^\s*(?:scale|skala|ma(?:ß|ss)stab)?\s*1\s?:\s?\d{1,5}\s*$/i.test(x.text)).length > 1 || texts.filter((x) => /^\s*(?:project|sheet|drawn|checked|approved|scale|date|client|issued|projekt|uppdrag|ritad|granskad|handl|skala|datum|gezeichnet|geprüft|ma(?:ß|ss)stab|blatt|bauherr)/i.test(x.text)).length > 2;
    const plain = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    /** Whether a drawing's name says a storey's: "Plan 1" is not named by "Plan 10". @param {string} name @param {string} storey */
    const says = (name, storey) => { const s = plain(name); const want = plain(storey); for (let i = s.indexOf(want); want && i >= 0; i = s.indexOf(want, i + 1)) if (!/[\p{L}\p{N}]/u.test(s[i - 1] || '') && !/[\p{L}\p{N}]/u.test(s[i + want.length] || '')) return true; return false; };
    /** Whether a drawing is a storey's, by its name or its number. @param {string} name @param {string} storey */
    const isOf = (name, storey) => says(name, storey) || (!!numbered(storey) && numbered(name) === numbered(storey));
    /**
     * The drawing to begin with for a storey: the plan that has its name, else the first plan where the file has drawings of other kinds
     * too, says where they belong or is a sheet. -1 for the whole file: nothing says that what lies apart is not one drawing.
     * @param {any[]} drawings @param {string} storey
     */
    function forStorey(drawings, storey) {
      const plans = drawings.filter((d) => d.kind === 'plan'); const hit = plans.find((d) => says(d.name, storey));
      if (hit) return drawings.indexOf(hit);
      const own = numbered(storey); const alike = own ? plans.filter((d) => numbered(d.name) === own) : []; if (alike.length === 1 && drawings.some((d) => d.scale !== undefined)) return drawings.indexOf(alike[0]);
      return plans.length && drawings.some((d) => d.kind === 'other' || d.offset || d.scale !== undefined) ? drawings.indexOf(plans[0]) : -1;
    }
    /** Which of the drawings an underlay shows: the one chosen for it, else its storey's. @param {any[]} drawings @param {any} item @param {string} storey */
    const which = (drawings, item, storey) => (item.kind === 'pdf' && drawings[item.drawing] ? item.drawing : forStorey(drawings, storey));
    return { find: dataspatiumDrawingsApart, source: dataspatiumSheetViews.toString() + '\n' + dataspatiumDrawingsApart.toString(), comment, areaOf, within, which, forStorey, isOf, isSheet };
  });
})();
