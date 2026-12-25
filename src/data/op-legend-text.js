// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The municipality's words beside a box of an old plan's legend (P-1127): from the place the person pointed out the box is followed to its
 * edge, the strip to the right of it cut out of the map's own pixels, made larger and read on this computer (engines/ocr), and the words
 * that belong together given as a proposal for the row's heading. Nothing is kept and nothing is sent: the person reads it, mends it and saves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-legend-text', ['data/colour-areas'], (colours) => {
    /** The most a box is followed, and how wide a strip is read beside it, in heights of the box; how sure a word has to be. */
    const FAR = 140; const WIDE = 24; const SURE = 50;
    const at = (/** @type {any} */ p, /** @type {number} */ x, /** @type {number} */ y) => { const q = (y * p.width + x) * 4; return [p.rgba[q], p.rgba[q + 1], p.rgba[q + 2]]; };
    /** The mean of the nine pixels round one: a scanned sheet's grain is in none of them. */
    const mean = (/** @type {any} */ p, /** @type {number} */ x, /** @type {number} */ y) => { const sum = [0, 0, 0]; let n = 0; for (let j = Math.max(0, y - 1); j <= Math.min(p.height - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(p.width - 1, x + 1); i++) { const c = at(p, i, j); n++; for (let k = 0; k < 3; k++) sum[k] += c[k]; } return sum.map((v) => v / n); };
    /** The paper round the place, which may have yellowed: the most common light colour there that is not the row's. @param {any} p @param {number} x @param {number} y @param {any} row */
    function paperBy(p, x, y, row) {
      const [l, t, r, b] = [Math.max(0, x - 80), Math.max(0, y - 80), Math.min(p.width, x + 240), Math.min(p.height, y + 80)]; const w = r - l; const out = new Uint8ClampedArray(w * (b - t) * 4); for (let j = t; j < b; j++) out.set(p.rgba.subarray((j * p.width + l) * 4, (j * p.width + r) * 4), (j - t) * w * 4);
      return colours.kernel().paperOf(out, w * (b - t), row.hatch ? undefined : [row.colour]);
    }

    /**
     * Where the box around a place is and where the words beside it can stand. Pure.
     * @param {{rgba: Uint8ClampedArray|Uint8Array, width: number, height: number}} p @param {number[]} px the pixel pointed out @param {{colour: number[], hatch?: any}} row what lies there
     * @returns {{box: number[], strip: number[]}|null} left, top, right, bottom; null when no words can stand there
     */
    function besideOf(p, px, row) {
      const [x0, y0] = px.map(Math.floor); const inside = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && y >= 0 && x < p.width && y < p.height; if (!inside(x0, y0)) return null;
      const sheet = paperBy(p, x0, y0, row); const paper = (/** @type {number[]} */ c) => colours.apart(c, sheet) < 14;
      const own = (/** @type {number} */ x, /** @type {number} */ y) => { if (!inside(x, y)) return false; if (row.hatch) { const c = at(p, x, y); return colours.apart(c, row.colour) < Math.min(60, colours.apart(c, sheet)); } return colours.apart(at(p, x, y), row.colour) < 14 || colours.apart(mean(p, x, y), row.colour) < 14; };
      // A hatching has paper between its lines, so its edge is where nothing of it follows for a while.
      const slack = row.hatch ? Math.max(4, Math.round(1.1 * (row.hatch.gap || 3))) : 3;
      const run = (/** @type {number} */ dx, /** @type {number} */ dy) => { let end = 0; for (let i = 1; i <= FAR && i - end <= slack; i++) for (const o of [-3, 0, 3]) if (own(x0 + dx * i + (dy ? o : 0), y0 + dy * i + (dx ? o : 0))) { end = i; break; } return end; };
      const box = [x0 - run(-1, 0), y0 - run(0, -1), x0 + run(1, 0) + 1, y0 + run(0, 1) + 1]; const high = box[3] - box[1]; if (high < 6) return null;
      // Past the frame that may be drawn around the box.
      let left = box[2]; while (left < box[2] + 8 && left < p.width - 1 && !Array.from({ length: high }, (_v, i) => mean(p, left, Math.min(p.height - 1, box[1] + i))).every(paper)) left++;
      const strip = [left, Math.max(0, Math.round(box[1] - 0.3 * high)), Math.min(p.width, Math.round(left + WIDE * high)), Math.min(p.height, Math.round(box[3] + 0.3 * high))]; return strip[2] - strip[0] > high ? { box, strip } : null;
    }
    /**
     * The words that stand together from the left, a wide gap ending them; a second line goes on where the first began. Pure.
     * @param {Array<{text: string, confidence: number, box: number[], line?: string}>} words engines/ocr's @param {number} high the box's height in the picture read @returns {string}
     */
    function headingOf(words, high) {
      const lines = new Map(); for (const w of words) { if (w.confidence < SURE || !/[\p{L}\p{N}]/u.test(w.text)) continue; const k = String(w.line || ''); const l = lines.get(k); if (l) l.push(w); else lines.set(k, [w]); }
      const out = [];
      for (const l of lines.values()) { l.sort((a, b) => a.box[0] - b.box[0]); let end = l[0].box[0]; if (end > 2.5 * high) continue; const some = []; for (const w of l) { if (w.box[0] - end > 1.3 * high) break; some.push(w.text); end = w.box[0] + w.box[2]; } out.push({ y: l[0].box[1], text: some.join(' ') }); }
      const said = out.sort((a, b) => a.y - b.y).map((x) => x.text).join(' ').replace(/(\p{Ll})- (?!(?:och|eller|samt)\s)(\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[\s|_~=.,;:]+$/gu, '').slice(0, 200);
      // A letter or two is a piece of the drawing.
      return (said.match(/\p{L}/gu) || []).length > 2 ? said : '';
    }
    /**
     * @param {any} p the map's pixels (data/op-digitise fine) @param {number[]} px @param {any} row @param {(picture: Blob, how: any) => Promise<any>} read engines/ocr's
     * @returns {Promise<string>} the words, '' when there are none
     */
    async function read(p, px, row, read) {
      const got = besideOf(p, px, row); if (!got) return ''; const [l, t, r, b] = got.strip; let [w, h] = [r - l, b - t]; const high = got.box[3] - got.box[1]; const k = Math.max(1, Math.min(4, 72 / high));
      const part = document.createElement('canvas'); part.width = w; part.height = h; const image = new ImageData(w, h); for (let y = 0; y < h; y++) { const q = ((t + y) * p.width + l) * 4; image.data.set(p.rgba.subarray(q, q + w * 4), y * w * 4); }
      // The paper made white: on a yellowed one the reader takes the strip for a picture and finds no words in it (P-2744).
      const sheet = paperBy(p, Math.floor(px[0]), Math.floor(px[1]), row).map((v) => Math.max(60, v - 14)); for (let q = 0; q < image.data.length; q += 4) for (let c = 0; c < 3; c++) image.data[q + c] = image.data[q + c] * 255 / sheet[c];
      // Cut after the words, where nothing is written for a box's height and a half: in a long empty strip a single short word is missed.
      let last = -1; for (let x = 0; x < w && !(last >= 0 && x - last > 1.5 * high); x++) for (let y = 2; y < h - 2; y++) if (image.data[(y * w + x) * 4 + 1] < 140) { last = x; break; }
      if (last < 0) return ''; w = Math.min(w, last + Math.round(0.5 * high));
      /** @type {any} */ (part.getContext('2d')).putImageData(image, 0, 0);
      const c = document.createElement('canvas'); const edge = 20; c.width = Math.round(w * k) + 2 * edge; c.height = Math.round(h * k) + 2 * edge; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(part, 0, 0, w, h, edge, edge, Math.round(w * k), Math.round(h * k));
      const blob = await new Promise((resolve, reject) => c.toBlob((x) => (x ? resolve(x) : reject(new Error('toBlob'))), 'image/png')); const said = await read(blob, { language: 'sv', words: true, table: true /* one block of text: a single short word is taken for no text when the layout is looked for */ }); return headingOf(said.words || [], high * k);
    }
    return { besideOf, headingOf, read };
  });
})();
