// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data: a made-up floor plan as a PDF of one page (A3 lying, 1:100), written by hand as a CAD program writes one, with named
 * layers. A house of 10 × 7 m outside with 300 mm outer walls and one inner wall of 100 mm at x = 6.0, an entrance and an inner door
 * with their swings, two windows, a column of 300 × 300, a stair, two rooms with labels and a grid 1 to 3 and A to B. The house's
 * lower left corner lies `AT` mm from the page's. With `corners` another house of the same size, whose doors and a window stand close to
 * the corners and whose rooms have marks on their fittings beside their names. Nothing here comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/plan-pdf', [], () => {
    const AT = [100, 90]; const PAPER = [420, 297];
    const NAMES = ['A-WALL', 'A-DOOR', 'A-WINDOW', 'A-COLUMN', 'A-GRID', 'A-ROOM-TEXT', 'A-STAIR', 'A-FRAME'];
    /** @param {{scale?: string, walls?: 'grey'|'lines', font?: string, wide?: number, corners?: 'layer'|'number', bare?: boolean, porch?: string}} [o] bare: the other house's inner door 100 mm from the outer wall has no symbol; porch: three columns in a row outside the south wall, with these words among them; scale: what the title says, '' for nothing; walls: filled grey or with lines of 45° 1.5 mm apart; font: the PDF's own typeface, set `wide` percent wide; corners: the other house, its rooms' names on a layer of their own or on the fittings' @returns {Uint8Array} */
    function pdf(o = {}) {
      const says = o.scale === undefined ? 'SKALA 1:100 (A3)' : o.scale; const k = 72 / 25.4;
      const p = (x, y) => `${((AT[0] + x / 100) * k).toFixed(3)} ${((AT[1] + y / 100) * k).toFixed(3)}`; const out = /** @type {string[]} */ ([]); const LAYERS = o.corners || o.porch !== undefined ? NAMES.concat('A-FITTINGS') : NAMES;
      const on = (layer, pen, ...list) => { out.push(`/OC /L${LAYERS.indexOf(layer)} BDC`, `${(pen * k).toFixed(3)} w`, ...list.flat(), 'EMC'); };
      const line = (x1, y1, x2, y2) => `${p(x1, y1)} m ${p(x2, y2)} l S`;
      const rect = (x, y, w, h, op = 'S') => `${p(x, y)} m ${p(x + w, y)} l ${p(x + w, y + h)} l ${p(x, y + h)} l h ${op}`;
      const text = (x, y, size, s) => `BT ${o.wide ? o.wide + ' Tz ' : ''}/F1 ${(size * k).toFixed(2)} Tf ${p(x, y)} Td (${s.replace(/([()\\])/g, '\\$1')}) Tj ET`;
      const K = 0.5522847498;
      /** A quarter of a circle about c from the direction (ux, uy) to (vx, vy). */
      const quarter = (cx, cy, r, ux, uy, vx, vy, how = 'm') => `${how ? p(cx + r * ux, cy + r * uy) + ' ' + how : ''} ${p(cx + r * (ux + K * vx), cy + r * (uy + K * vy))} ${p(cx + r * (vx + K * ux), cy + r * (vy + K * uy))} ${p(cx + r * vx, cy + r * vy)} c`;
      const ring = (x, y, r) => `${quarter(x, y, r, 1, 0, 0, 1)} ${quarter(x, y, r, 0, 1, -1, 0, '')} ${quarter(x, y, r, -1, 0, 0, -1, '')} ${quarter(x, y, r, 0, -1, 1, 0, '')} S`;
      if (o.corners) {
        const shape = (...q) => q.map(([x, y], i) => `${p(x, y)} ${i ? 'l' : 'm'}`).join(' ') + ' h S';
        // The walls as their outline: 300 outside, 200 at x = 6.0 up to the one of 120 at y = 4.0, and one of 120 at x = 3.0 with a free end.
        on('A-WALL', 0.5, shape([0, 0], [8050, 0], [8050, 300], [6200, 300], [6200, 2950], [6000, 2950], [6000, 300], [3120, 300], [3120, 1800], [3000, 1800], [3000, 300], [0, 300]),
          shape([9550, 0], [10000, 0], [10000, 7000], [0, 7000], [0, 1200], [300, 1200], [300, 4000], [350, 4000], [350, 4120], [300, 4120], [300, 6700], [9700, 6700], [9700, 4120], [9600, 4120], [9600, 4000], [9700, 4000], [9700, 300], [9550, 300]),
          shape([1250, 4000], [6000, 4000], [6000, 3850], [6200, 3850], [6200, 4000], [8700, 4000], [8700, 4120], [1250, 4120]), rect(3000, 2700, 120, 100), rect(1500, 2500, 120, 100));
        // Doors 150, 50, 100 and 0 mm from the wall beyond them, one in the wall with the free end, and a window 150 mm from the corner.
        on('A-DOOR', 0.25, line(6200, 2950, 7100, 2950), quarter(6200, 2950, 900, 1, 0, 0, 1) + ' S', line(350, 4120, 350, 5020), quarter(350, 4120, 900, 0, 1, 1, 0) + ' S', o.bare ? '' : line(8700, 4120, 8700, 5020), o.bare ? '' : quarter(8700, 4120, 900, 0, 1, 1, 0) + ' S',
          line(300, 1200, 1200, 1200), quarter(300, 1200, 900, 1, 0, 0, -1) + ' S', line(3120, 1800, 4020, 1800), quarter(3120, 1800, 900, 1, 0, 0, 1) + ' S');
        on('A-WINDOW', 0.18, [0, 120, 180, 300].map((y) => line(8050, y, 9550, y)));
        const rooms = [[3900, 3300, '201', 'HALL', '20,1 m²'], [7000, 2000, '202', 'VARDAGSRUM / KÖK', '13,0 m²'], [4500, 5600, '203', 'KONTOR', '24,3 m²']].flatMap(([x, y, ...list]) => list.map((s, i) => text(Number(x), Number(y) - 400 * i, 2.5, String(s))));
        on(o.corners === 'layer' ? 'A-ROOM-TEXT' : 'A-FITTINGS', 0.18, rooms); on('A-FITTINGS', 0.13, text(9200, 3400, 1.8, 'K/F'), text(9200, 700, 1.8, 'DM'), o.corners === 'layer' ? text(7000, 2350, 1.8, 'TV') : '');
      } else {
      // The outer walls' faces, broken at the entrance (x 2000 to 3000, south) and the windows (north 3000 to 4500, 7200 to 8700).
      const gaps = { south: [[2000, 3000]], north: [[3000, 4500], [7200, 8700]] };
      const pieces = (from, to, holes) => { const r = []; let at = from; for (const [a, b] of holes) { r.push([at, a]); at = b; } r.push([at, to]); return r; };
      const band = [[0, 0, 2000, 300], [3000, 0, 7000, 300], [0, 6700, 3000, 300], [4500, 6700, 2700, 300], [0, 300, 300, 6400], [9700, 300, 300, 6400]];
      if (o.walls === 'grey') on('A-WALL', 0.5, '0.5 g', band.map(([x, y, w, h2]) => rect(x, y, w, h2, 'f')), '0 g');
      if (o.walls === 'lines') on('A-WALL', 0.1, band.flatMap(([x, y, w, h2]) => { const list = []; const step = 150 * Math.SQRT2; for (let c = Math.ceil((y - x - w) / step) * step; c < y + h2 - x; c += step) { const [a, b] = [Math.max(x, y - c), Math.min(x + w, y + h2 - c)]; if (b - a > 1) list.push(line(a, a + c, b, b + c)); } return list; }));
      on('A-WALL', 0.5,
        pieces(0, 10000, gaps.south).map(([a, b]) => line(a, 0, b, 0)), [[300, 2000], [3000, 6000], [6100, 9700]].map(([a, b]) => line(a, 300, b, 300)),
        pieces(0, 10000, gaps.north).map(([a, b]) => line(a, 7000, b, 7000)), [[300, 3000], [4500, 6000], [6100, 7200], [8700, 9700]].map(([a, b]) => line(a, 6700, b, 6700)),
        line(0, 0, 0, 7000), line(300, 300, 300, 6700), line(10000, 0, 10000, 7000), line(9700, 300, 9700, 6700),
        [2000, 3000].map((x) => line(x, 0, x, 300)), [3000, 4500, 7200, 8700].map((x) => line(x, 6700, x, 7000)),
        [6000, 6100].flatMap((x) => [line(x, 300, x, 3000), line(x, 3900, x, 6700)]), [3000, 3900].map((y) => line(6000, y, 6100, y)));
      on('A-DOOR', 0.25, line(2000, 300, 2000, 1300), quarter(2000, 300, 1000, 0, 1, 1, 0) + ' S', line(6100, 3000, 7000, 3000), quarter(6100, 3000, 900, 1, 0, 0, 1) + ' S');
      on('A-WINDOW', 0.18, [[3000, 4500], [7200, 8700]].flatMap(([a, b]) => [6700, 6820, 6880, 7000].map((y) => line(a, y, b, y))));
      on('A-COLUMN', 0.5, rect(3500, 3500, 300, 300));
      if (o.porch !== undefined) { on('A-COLUMN', 0.35, [5300, 7000, 8700].map((x) => rect(x - 70, -2070, 140, 140))); on('A-FITTINGS', 0.18, o.porch ? text(6600, -900, 2, o.porch) : ''); }
      on('A-STAIR', 0.18, Array.from({ length: 11 }, (_x, i) => line(8600, 700 + 250 * i, 9700, 700 + 250 * i)), line(8600, 700, 8600, 3200), line(9150, 700, 9150, 3000));
      on('A-GRID', 0.13, [[150, '1'], [6050, '2'], [9850, '3']].flatMap(([x, tag]) => [line(Number(x), -900, Number(x), 7900), ring(Number(x), -1300, 400), text(Number(x) - 100, -1420, 3.5, String(tag))]),
        [[150, 'A'], [6850, 'B']].flatMap(([y, tag]) => [line(-900, Number(y), 10900, Number(y)), ring(-1300, Number(y), 400), text(-1420, Number(y) - 120, 3.5, String(tag))]));
      on('A-ROOM-TEXT', 0.18, text(1200, 4800, 2.5, '101 Kontor'), text(7000, 4800, 2.5, '102 Arkiv'));
      on('A-FRAME', 0.35, rect(-9000, -8000, 40000, 27700), text(23000, -6500, 5, 'PLAN 1'), says ? text(23000, -7300, 3.5, says) : '');
      }
      const body = out.filter(Boolean).join('\n'); const size = PAPER.map((v) => (v * k).toFixed(2)).join(' ');
      const own = LAYERS.map((_n, i) => `${6 + i} 0 R`).join(' ');
      const objs = [`<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [${own}] /D << /Order [${own}] /ON [${own}] >> >> >>`, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /Properties << ${LAYERS.map((_n, i) => `/L${i} ${6 + i} 0 R`).join(' ')} >> >> >>`,
        `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, `<< /Type /Font /Subtype /Type1 /BaseFont /${o.font || 'Helvetica'} /Encoding /WinAnsiEncoding >>`, ...LAYERS.map((n) => `<< /Type /OCG /Name (${n}) >>`)];
      let file = '%PDF-1.5\n'; const at = objs.map((x, i) => { const from = file.length; file += `${i + 1} 0 obj\n${x}\nendobj\n`; return from; }); const xref = file.length;
      file += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Uint8Array.from(file, (c) => c.charCodeAt(0));
    }
    return { AT, PAPER, LAYERS: NAMES, pdf };
  });
})();
