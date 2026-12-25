// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Labels with a QR code for elements (P-435): sheets of A4 with a grid of labels, as SVG in millimetres that viz/plan-sheet makes a PDF
 * of. The code holds the mark's text as it is, with no address, so that it is read without this app or a server. Beside it stand the mark
 * in clear text, the element's name, class and storey. Nothing is sent: the codes are drawn here (ui/qr). For screen readers each
 * code is a figure named by its text, followed by the label's text (`data-tag`, viz/plan-sheet).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/element-labels', ['viz/plan-sheet', 'viz/plan-font', 'platform/text'], (planSheet, planFont, text) => {
    const PAGE = { width: 210, height: 297 };
    /** The sheets: columns and rows on A4. */
    const SHEETS = { '3x8': [3, 8], '2x7': [2, 7], '4x10': [4, 10] };
    /** The light margin a code needs round it, in modules. */
    const QUIET = 4;
    const r2 = (v) => Math.round(v * 100) / 100;
    /** A text cut to a width by a guessed 0.52 em a letter. */
    const fit = (s, size, width) => { const n = Math.max(3, Math.floor(width / (size * 0.52))); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

    /** @param {string} code @param {number} x @param {number} y @param {number} side mm */
    async function codeAt(code, x, y, side) {
      const qr = await D.ensure(['dela'], () => D.require('ui/qr'));
      const m = await qr.matrix(code, { level: 'M' }); const k = side / (m.length + 2 * QUIET);
      let d = '';
      m.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c]) { let n = 1; while (row[c + n]) n++; d += `M${r2(x + (c + QUIET) * k)} ${r2(y + (r + QUIET) * k)}h${r2(n * k)}v${r2(k)}h${r2(-n * k)}z`; c += n; } });
      return `<g data-tag="Figure" data-alt="${text.escapeHtml(D.t('labels.pdf.code', { text: code }))}" data-box="${[x, y, side, side].map(r2).join(' ')}"><path d="${d}" fill="#000000"/></g>`;
    }
    /**
     * @param {Array<{code: string, title: string, lines: string[], typed?: string}>} labels typed: what a person can type
     *   instead of reading the code, never cut: on two lines when it is wider than the label @param {string} [sheet] of SHEETS
     * @returns {Promise<{pages: string[], width: number, height: number}>}
     */
    async function build(labels, sheet = '3x8') {
      const [cols, rows] = SHEETS[sheet] || SHEETS['3x8']; const w = PAGE.width / cols; const h = PAGE.height / rows;
      const side = Math.min(h - 6, w * 0.45); const pages = [];
      const family = planFont.family().replace(/"/g, "'");
      for (let i = 0; i < labels.length; i += cols * rows) {
        let body = '';
        for (const [n, label] of labels.slice(i, i + cols * rows).entries()) {
          const x = (n % cols) * w; const y = Math.floor(n / cols) * h; const left = x + 4 + side + 1; const wide = w - side - 9;
          const big = Math.min(4.2, h / 8); const small = big * 0.72;
          body += await codeAt(label.code, x + 4, y + (h - side) / 2, side);
          const line = (s, at, size, bold) => `<text x="${r2(left)}" y="${r2(at)}" font-size="${r2(size)}"${bold ? ' font-weight="bold"' : ''} fill="#000000">${text.escapeHtml(fit(s, size, wide))}</text>`;
          body += '<g data-tag="P">' + line(label.title, y + h / 2 - big * 0.9, big, true);
          const under = (k) => y + h / 2 + big * 0.35 + k * small * 1.35; const lines = label.lines.filter(Boolean).slice(0, label.typed ? 2 : 3);
          lines.forEach((s, k) => { body += line(s, under(k), small, false); });
          if (label.typed) {
            const s = label.typed; const half = s.length * small * 0.6 > wide ? Math.ceil(s.length / 2) : s.length; const size = Math.min(small, wide / (half * 0.6));
            [s.slice(0, half), s.slice(half)].filter(Boolean).forEach((part, k) => { body += `<text x="${r2(left)}" y="${r2(under(lines.length + k))}" font-size="${r2(size)}" fill="#000000">${text.escapeHtml(part)}</text>`; });
          }
          body += '</g>';
        }
        pages.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE.width}mm" height="${PAGE.height}mm" viewBox="0 0 ${PAGE.width} ${PAGE.height}" data-tagged="title" font-family="${family}"><rect x="0" y="0" width="${PAGE.width}" height="${PAGE.height}" fill="#ffffff"/>${body}</svg>`);
      }
      return Object.assign({ pages }, PAGE);
    }
    /** @param {any[]} labels @param {string} sheet @param {string} title @returns {Promise<Blob>} */
    const pdf = async (labels, sheet, title) => planSheet.toPdf(await build(labels, sheet), { title });
    return { SHEETS, build, pdf };
  });
})();
