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
   * A standalone function without outer references, since it runs in data/drawing-parts' worker.
   * @param {any} drawing data/dxf's `partsOf` @param {number} factor metres per drawing unit
   * @returns {Array<{name: string, kind: ''|'plan'|'other', box: number[], offset: number[]|null}>} none when there is only one: the box and
   *   the offset from the model in the drawing's units, the offset null where the file does not say it
   */
  function dataspatiumDrawingsApart(drawing, factor) {
    /** At least how far apart (m) two drawings lie (up to half as much more), and the least side of one; the most squares looked at. */
    const APART = 2.5; const LEAST = 3; const MOST = 200000;
    const OTHER = /situationsplan|site ?plan|sektion|section|schnitt|snitt|leikkaus|snið|fasad|facade|façade|elevation|ansicht|julkisivu|útlit|oppriss|opriss|detalj|detail|förteckning|schedule/i;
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
    /** The part of the file to read for a drawing, in the file's units. @param {any} d @param {number} factor metres per unit */
    const areaOf = (d, factor) => { const e = EDGE / (factor || 1); return [d.box[0] - e, d.box[1] - e, d.box[2] + e, d.box[3] + e]; };
    /**
     * The drawing to begin with for a storey: the plan that has its name, else the first plan where the file has drawings of other kinds
     * too or says where they belong. -1 for the whole file: nothing says that what lies apart is not one drawing.
     * @param {any[]} drawings @param {string} storey
     */
    function forStorey(drawings, storey) {
      const plain = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); const want = plain(storey);
      // "Plan 1" is not named by "Plan 10".
      const says = (name) => { const s = plain(name); for (let i = s.indexOf(want); want && i >= 0; i = s.indexOf(want, i + 1)) if (!/[\p{L}\p{N}]/u.test(s[i - 1] || '') && !/[\p{L}\p{N}]/u.test(s[i + want.length] || '')) return true; return false; };
      const plans = drawings.filter((d) => d.kind === 'plan'); const hit = plans.find((d) => says(d.name));
      if (hit) return drawings.indexOf(hit);
      return plans.length && drawings.some((d) => d.kind === 'other' || d.offset) ? drawings.indexOf(plans[0]) : -1;
    }
    return { find: dataspatiumDrawingsApart, source: dataspatiumDrawingsApart.toString(), comment, areaOf, forStorey };
  });
})();
