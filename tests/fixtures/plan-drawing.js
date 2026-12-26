// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An invented plan drawing of a small house, as a DXF in millimetres and as an A3 page at 1:50 with the same lines: four outer walls of
 * 300 mm round 10 × 8 metres, an inner wall of 150 mm, a front door, an inner door, four windows, a straight stair and two rooms by name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/plan-drawing', [], () => {
    const [WALL, DOOR, WINDOW, STAIR, TEXT] = ['A-VÄGG', 'A-DÖRR', 'A-FÖNSTER', 'A-TRAPPA', 'A-TEXT'];
    /** What the plan has: {line: [x0, y0, x1, y1]}, {arc: [x, y, r, from, to]} (degrees) or {text, at, high}, each on its layer. */
    function figures() {
      const out = /** @type {any[]} */ ([]); const line = (layer, ...v) => out.push({ layer, line: v }); const arc = (layer, ...v) => out.push({ layer, arc: v }); const text = (s, x, y, high = 200) => out.push({ layer: TEXT, text: s, at: [x, y], high });
      /** A wall's face with its openings left out, along x at y or along y at x. */
      const face = (a, b, at, gaps, up) => { let x = a; for (const [from, to] of gaps.concat([[b, b]])) { if (up) line(WALL, at, x, at, from); else line(WALL, x, at, from, at); x = to; } };
      const south = [[1000, 2000], [3500, 5000]]; const north = [[2000, 3500], [7500, 8700]]; const east = [[3000, 4500]]; const inner = [[1200, 2100]];
      face(0, 10000, 0, south); face(300, 6000, 300, south); face(6150, 9700, 300, []);
      face(0, 10000, 8000, north); face(300, 6000, 7700, [north[0]]); face(6150, 9700, 7700, [north[1]]);
      face(0, 8000, 0, [], true); face(300, 7700, 300, [], true); face(0, 8000, 10000, east, true); face(300, 7700, 9700, east, true); face(300, 7700, 6000, inner, true); face(300, 7700, 6150, inner, true);
      for (const [gaps, from, to, up] of /** @type {any[]} */ ([[south, 0, 300], [north, 7700, 8000], [east, 9700, 10000, true], [inner, 6000, 6150, true]])) for (const v of gaps.flat()) { if (up) line(WALL, from, v, to, v); else line(WALL, v, from, v, to); }
      for (const [[a, b], y] of /** @type {any[]} */ ([[south[1], 150], [north[0], 7850], [north[1], 7850]])) for (const d of [-30, 30]) line(WINDOW, a, y + d, b, y + d);
      for (const x of [9820, 9880]) line(WINDOW, x, 3000, x, 4500);
      line(DOOR, 1000, 300, 1000, 1300); arc(DOOR, 1000, 300, 1000, 0, 90); line(DOOR, 6150, 1200, 7050, 1200); arc(DOOR, 6150, 1200, 900, 0, 90);
      for (let i = 0; i <= 15; i++) line(STAIR, 4700, 3500 + i * 250, 5700, 3500 + i * 250);
      line(STAIR, 4700, 3500, 4700, 7250); line(STAIR, 5700, 3500, 5700, 7250); line(STAIR, 5200, 3500, 5200, 7250); line(STAIR, 5200, 7250, 5100, 7050); line(STAIR, 5200, 7250, 5300, 7050);
      text('101 Allrum', 2000, 5000); text('102 Sovrum', 7300, 5000);
      return out;
    }
    /** @returns {string} the drawing as DXF, in millimetres */
    function dxf() {
      const o = /** @type {any[]} */ (['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES']);
      for (const f of figures()) {
        if (f.line) o.push('0', 'LINE', '8', f.layer, '10', f.line[0], '20', f.line[1], '11', f.line[2], '21', f.line[3]);
        else if (f.arc) o.push('0', 'ARC', '8', f.layer, '10', f.arc[0], '20', f.arc[1], '40', f.arc[2], '50', f.arc[3], '51', f.arc[4]);
        else o.push('0', 'TEXT', '8', f.layer, '10', f.at[0], '20', f.at[1], '40', f.high, '1', f.text);
      }
      return o.concat('0', 'ENDSEC', '0', 'EOF').join('\n') + '\n';
    }
    /** @returns {string} the same as a PDF page, A3 at 1:50 with the scale written on it; the walls are drawn with a wider pen */
    function pdf() {
      const k = 72 / 25.4 / 50; const at = (x, y) => `${((x + 3000) * k).toFixed(3)} ${((y + 3500) * k).toFixed(3)}`; const S = ['0 G 0 g'];
      const pens = { [WALL]: 1.4, [DOOR]: 0.7, [WINDOW]: 0.5, [STAIR]: 0.35 };
      const written = (x, y, high, s) => S.push(`BT /F1 ${(high * k * 1.4).toFixed(2)} Tf ${at(x, y)} Td (${s.replace(/[()\\]/g, '\\$&')}) Tj ET`);
      for (const f of figures()) {
        if (f.text) { written(f.at[0], f.at[1], f.high, f.text); continue; } S.push(`${pens[f.layer]} w`);
        if (f.line) { S.push(`${at(f.line[0], f.line[1])} m ${at(f.line[2], f.line[3])} l S`); continue; }
        const [x, y, r, a, b] = f.arc; const [p, q] = [a, b].map((d) => (d * Math.PI) / 180); const c = (4 / 3) * Math.tan((q - p) / 4) * r;
        const [cp, sp, cq, sq] = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q)];
        S.push(`${at(x + r * cp, y + r * sp)} m ${at(x + r * cp - c * sp, y + r * sp + c * cp)} ${at(x + r * cq + c * sq, y + r * sq - c * cq)} ${at(x + r * cq, y + r * sq)} c S`);
      }
      written(0, -2000, 300, 'PLAN 1  SKALA 1:50 (A3)');
      const page = S.join('\n'); const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1190.55 841.89] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${page.length} >>\nstream\n${page}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
      let out = '%PDF-1.4\n'; const offsets = parts.map((x, i) => { const here = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return here; }); const xref = out.length;
      return out + `xref\n0 6\n0000000000 65535 f \n${offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    }
    return { dxf, pdf, figures };
  });
})();
