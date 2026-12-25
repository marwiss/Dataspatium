// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sheets of markers to print and put up before a building is photographed (P-154; data/photo-markers finds them again), as SVG in
 * millimetres that viz/plan-sheet makes a PDF of. Each marker has its number, what its side is to be and a light margin of at least
 * one cell; each page a line of 100 mm, so that a print made in another size is noticed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/photo-marker-sheet', ['viz/plan-sheet', 'viz/plan-font', 'platform/text', 'data/photo-markers'], (planSheet, planFont, text, markers) => {
    /** The sheets: the paper, how many columns and rows, and the marker's side, in millimetres. */
    const SHEETS = { a4: { width: 210, height: 297, cols: 1, rows: 1, side: 160 }, a4x6: { width: 210, height: 297, cols: 2, rows: 3, side: 72 }, a3: { width: 297, height: 420, cols: 1, rows: 1, side: 240 } };
    const r2 = (v) => Math.round(v * 100) / 100;

    /** A marker as one path: the black square with its light cells left out, so that no seams show. @param {number} id @param {number} x @param {number} y @param {number} side */
    function path(id, x, y, side) {
      const bits = markers.bitsOf(id); const n = markers.kernel.N; const k = side / markers.kernel.ALL; let light = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (bits[r * n + c]) { let m = 1; while (c + m < n && bits[r * n + c + m]) m++; light += `M${r2(x + (c + 1) * k)} ${r2(y + (r + 1) * k)}h${r2(m * k)}v${r2(k)}h${r2(-m * k)}z`; c += m; }
      return `<path d="M${r2(x)} ${r2(y)}h${r2(side)}v${r2(side)}h${r2(-side)}z" fill="#000000"/><path d="${light}" fill="#ffffff" stroke="#ffffff" stroke-width="0.02"/>`;
    }
    /**
     * @param {number} count how many markers, from number 1 @param {string} [sheet] of SHEETS
     * @returns {{pages: string[], width: number, height: number, side: number}}
     */
    function build(count, sheet = 'a4') {
      const s = SHEETS[sheet] || SHEETS.a4; const per = s.cols * s.rows; const pages = []; const [w, h] = [s.width / s.cols, (s.height - 24) / s.rows]; const family = planFont.family().replace(/"/g, "'"); const say = (key, params) => text.escapeHtml(D.t('photomodel.sheet.' + key, params));
      const line = (x, y, size, words, bold) => `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}"${bold ? ' font-weight="bold"' : ''} fill="#000000">${words}</text>`; const all = Math.min(count, markers.COUNT);
      for (let first = 1; first <= all; first += per) {
        let body = '';
        for (let i = 0; i < per && first + i <= all; i++) {
          const id = first + i; const x = (i % s.cols) * w + (w - s.side) / 2; const y = 4 + Math.floor(i / s.cols) * h + (h - s.side - 6) / 2; const small = s.side < 100;
          body += `<g data-tag="Figure" data-alt="${say('marker', { n: id })}" data-box="${[x, y, s.side, s.side].map(r2).join(' ')}">${path(id, x, y, s.side)}</g><g data-tag="P">${line(x, y + s.side + (small ? 12 : 30) , small ? 3.5 : 6, say('marker', { n: id }), true)}</g>`;
        }
        const foot = s.height - 16;
        body += `<g data-tag="P">${line(15, foot, 3.5, say('how', { mm: s.side }))}${line(15, foot + 5, 3.5, say('line'))}</g><path d="M15 ${foot + 7.5}v3M115 ${foot + 7.5}v3M15 ${foot + 9}h100" stroke="#000000" stroke-width="0.3" fill="none"/>`;
        pages.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${s.width}mm" height="${s.height}mm" viewBox="0 0 ${s.width} ${s.height}" data-tagged="title" font-family="${family}"><rect x="0" y="0" width="${s.width}" height="${s.height}" fill="#ffffff"/>${body}</svg>`);
      }
      return { pages, width: s.width, height: s.height, side: s.side };
    }
    /** @param {number} count @param {string} sheet @param {string} title @returns {Promise<Blob>} */
    const pdf = async (count, sheet, title) => planSheet.toPdf(build(count, sheet), { title });
    return { SHEETS, build, pdf };
  });
})();
