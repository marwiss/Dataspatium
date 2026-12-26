// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data: the drawings of a made-up house of two storeys as a PDF of four pages (A3 lying, 1:100), with named layers: the plan of
 * each storey, a section and the elevation to the south. The house is 12 × 8 m outside with 300 mm outer walls, and each page has it at
 * another place on the sheet, so only the grid 1 to 3 and A to B brings the pages together. The heights are only in the section and
 * the elevation; the windows to the north are in the plans alone, so nothing says how high they sit. Nothing here comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/house-set', [], () => {
    const PAPER = [420, 297]; const K = 72 / 25.4; const LAYERS = ['A-WALL', 'A-DOOR', 'A-WINDOW', 'A-GRID', 'A-ROOM-TEXT', 'A-SLAB', 'A-ROOF', 'A-LEVEL', 'A-FRAME'];
    /** What the drawings say (metres): the storeys' levels, the eaves and the ridge, the pitch, the floor's thickness, and the openings to the south with sill and head above their floor. */
    const HOUSE = { size: [12, 8], levels: [0, 2.8], eaves: 5.2, ridge: 7.509, pitch: 30, slab: 0.3, door: [2, 3, 0, 2.1], south: [[[3.6, 5.1, 0.6, 2.1], [7.8, 9.6, 0.6, 2.1]], [[1.2, 2.7, 0.8, 2.1], [4.2, 5.7, 0.8, 2.1], [7.8, 9.6, 0.8, 2.1]]], north: [[[1.2, 2.7], [7.5, 9]], [[2, 3.5], [8, 9.5]]] };
    /** The house's corner on each page, mm from the paper's. */
    const AT = [[110, 95], [140, 80], [150, 90], [100, 110]];

    /** A page's drawing: `on` puts what is drawn in metres from `at` on a layer. @param {number[]} at @param {string} title */
    function sheet(at, title) {
      const out = /** @type {string[]} */ ([]); const n = (v) => v.toFixed(3); const p = (x, y) => `${n((at[0] + x * 10) * K)} ${n((at[1] + y * 10) * K)}`; const Q = 0.5522847498;
      const on = (layer, pen, ...list) => { out.push(`/OC /L${LAYERS.indexOf(layer)} BDC`, `${n(pen * K)} w`, ...list.flat(), 'EMC'); };
      const line = (...q) => q.map(([x, y], i) => `${p(x, y)} ${i ? 'l' : 'm'}`).join(' ') + ' S'; const shape = (...q) => line(...q).replace(/S$/, 'h S'); const rect = (x0, y0, x1, y1) => shape([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
      const text = (x, y, size, s) => `BT /F1 ${n(size * K)} Tf ${p(x, y)} Td (${s.replace(/([()\\])/g, '\\$1')}) Tj ET`;
      const quarter = (c, r, u, v, how = 'm') => `${how ? p(c[0] + r * u[0], c[1] + r * u[1]) + ' ' + how : ''} ${p(c[0] + r * (u[0] + Q * v[0]), c[1] + r * (u[1] + Q * v[1]))} ${p(c[0] + r * (v[0] + Q * u[0]), c[1] + r * (v[1] + Q * u[1]))} ${p(c[0] + r * v[0], c[1] + r * v[1])} c`;
      const ring = (x, y, r) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map((u, i, all) => quarter([x, y], r, u, all[(i + 1) % 4], i ? '' : 'm')).join(' ') + ' S';
      /** A door in a wall: its hinge, its width, the way it lies shut and the way it opens. */
      const door = (c, w, shut, open) => [line(c, [c[0] + w * open[0], c[1] + w * open[1]]), quarter(c, w, open, shut) + ' S'];
      out.push(''); on('A-FRAME', 0.35, `${n(10 * K)} ${n(10 * K)} ${n(400 * K)} ${n(277 * K)} re S`);
      const paper = (x, y, size, s) => `BT /F1 ${n(size * K)} Tf ${n(x * K)} ${n(y * K)} Td (${s}) Tj ET`; on('A-FRAME', 0.35, paper(320, 24, 5, title), paper(320, 16, 3.5, 'SKALA 1:100 (A3)'));
      return { out, on, line, shape, rect, text, ring, door };
    }
    /** The grid's lines on a plan. */
    function grid(s) {
      s.on('A-GRID', 0.13, [[0.15, '1'], [6.05, '2'], [11.85, '3']].flatMap(([x, tag]) => [s.line([x, -0.9], [x, 8.9]), s.ring(x, -1.3, 0.4), s.text(Number(x) - 0.1, -1.42, 3.5, String(tag))]),
        [[0.15, 'A'], [7.85, 'B']].flatMap(([y, tag]) => [s.line([-0.9, y], [12.9, y]), s.ring(-1.3, y, 0.4), s.text(-1.42, Number(y) - 0.12, 3.5, String(tag))]));
    }
    /** The plan of a storey. @param {number} f 0 or 1 */
    function plan(f) {
      const s = sheet(AT[f], 'PLAN ' + (f + 1)); const south = HOUSE.south[f].map((w) => w.slice(0, 2)); const north = HOUSE.north[f]; const holes = (f ? south : [HOUSE.door.slice(0, 2)].concat(south)).slice().sort((a, b) => a[0] - b[0]);
      const pieces = (list, from, to) => list.concat([[to, to]]).map(([a, b]) => { const got = [from, a]; from = b; return got; });
      s.on('A-WALL', 0.5, pieces(holes, 0, 12).map(([a, b]) => s.rect(a, 0, b, 0.3)), pieces(north, 0, 12).map(([a, b]) => s.rect(a, 7.7, b, 8)), s.rect(0, 0.3, 0.3, 7.7), s.rect(11.7, 0.3, 12, 7.7), s.rect(6, 0.3, 6.1, 3), s.rect(6, 3.9, 6.1, 7.7), f ? [s.rect(0.3, 4, 2, 4.1), s.rect(2.9, 4, 6, 4.1)] : []);
      s.on('A-WINDOW', 0.18, [[south, 0], [north, 7.7]].flatMap(([list, y]) => /** @type {number[][]} */ (list).flatMap(([a, b]) => [0, 0.12, 0.18, 0.3].map((d) => s.line([a, Number(y) + d], [b, Number(y) + d])))));
      s.on('A-DOOR', 0.25, s.door([6.1, 3], 0.9, [0, 1], [1, 0]), f ? s.door([2, 4.1], 0.9, [1, 0], [0, 1]) : s.door([2, 0.3], 1, [1, 0], [0, 1]));
      s.on('A-ROOM-TEXT', 0.18, (f ? [[2, 6, '201', 'SOVRUM'], [2, 2, '202', 'ALLRUM'], [8.6, 5.5, '203', 'BAD']] : [[2, 5.5, '101', 'KÖK'], [8.6, 5.5, '102', 'VARDAGSRUM']]).flatMap(([x, y, no, name]) => [s.text(Number(x), Number(y), 2.5, String(no)), s.text(Number(x), Number(y) - 0.4, 2.5, String(name))]));
      grid(s); return s.out;
    }
    /** The levels beside a section or an elevation: a line out, a triangle and the height with its name. */
    function levels(s, x, names) {
      s.on('A-LEVEL', 0.13, names.flatMap(([z, name]) => [s.line([x - 0.6, z], [x + 2.6, z]), s.shape([x, z], [x - 0.12, z + 0.2], [x + 0.12, z + 0.2]), s.text(x + 0.3, z + 0.08, 2.5, `${name} ${z < 0 ? '-' : '+'}${Math.abs(z).toFixed(3).replace('.', ',')}`)]));
    }
    const NAMES = [[0, 'PLAN 1'], [2.8, 'PLAN 2'], [HOUSE.eaves, 'TAKFOT'], [HOUSE.ridge, 'NOCK']];
    /** The section at x = 4.6, seen to the east: south to the left. */
    function section() {
      const s = sheet(AT[2], 'SEKTION A-A'); const t = Math.tan(HOUSE.pitch * Math.PI / 180); const roof = (y) => HOUSE.eaves + (4 - Math.abs(4 - y)) * t; const cut = HOUSE.south.map((list) => list.find((w) => w[0] < 4.6 && w[1] > 4.6) || []);
      s.on('A-SLAB', 0.5, s.rect(0, -0.3, 8, 0), s.rect(0.3, 2.5, 7.7, 2.8));
      s.on('A-WALL', 0.5, s.rect(0, 0, 0.3, cut[0][2]), s.rect(0, cut[0][3], 0.3, 2.8 + cut[1][2]), s.rect(0, 2.8 + cut[1][3], 0.3, 5.2), s.rect(7.7, 0, 8, 5.2));
      s.on('A-WINDOW', 0.18, cut.flatMap((w, f) => [0, 0.12, 0.18, 0.3].map((y) => s.line([y, HOUSE.levels[f] + w[2]], [y, HOUSE.levels[f] + w[3]]))));
      s.on('A-ROOF', 0.5, s.line([-0.5, roof(-0.5)], [4, HOUSE.ridge], [8.5, roof(8.5)]), s.line([-0.5, roof(-0.5) - 0.35], [4, HOUSE.ridge - 0.35], [8.5, roof(8.5) - 0.35]), s.text(5.6, 7.3, 2.5, 'TAKVINKEL 30°'));
      s.on('A-GRID', 0.13, [[0.15, 'A'], [7.85, 'B']].flatMap(([x, tag]) => [s.line([x, -0.9], [x, 5]), s.ring(x, -1.3, 0.4), s.text(Number(x) - 0.12, -1.42, 3.5, String(tag))]));
      levels(s, 10, NAMES); return s.out;
    }
    /** The elevation to the south: west to the left. */
    function elevation() {
      const s = sheet(AT[3], 'FASAD MOT SÖDER'); const eaves = HOUSE.eaves - 0.5 * Math.tan(HOUSE.pitch * Math.PI / 180);
      s.on('A-WALL', 0.35, s.line([-2, 0], [14, 0]), s.line([0, 0], [0, eaves]), s.line([12, 0], [12, eaves])); s.on('A-ROOF', 0.35, s.rect(-0.4, eaves, 12.4, HOUSE.ridge));
      s.on('A-WINDOW', 0.25, HOUSE.south.flatMap((list, f) => list.flatMap(([a, b, lo, hi]) => { const z = HOUSE.levels[f]; return [s.rect(a, z + lo, b, z + hi), s.rect(a + 0.08, z + lo + 0.08, b - 0.08, z + hi - 0.08)]; }))); s.on('A-DOOR', 0.25, s.rect(HOUSE.door[0], 0, HOUSE.door[1], HOUSE.door[3]));
      s.on('A-GRID', 0.13, [[0.15, '1'], [6.05, '2'], [11.85, '3']].flatMap(([x, tag]) => [s.line([x, -0.9], [x, 0]), s.ring(x, -1.3, 0.4), s.text(Number(x) - 0.1, -1.42, 3.5, String(tag))]));
      levels(s, 15, NAMES); return s.out;
    }
    /** The set as one PDF. @returns {Uint8Array} */
    function pdf() {
      const pages = [plan(0), plan(1), section(), elevation()].map((x) => x.filter(Boolean).join('\n')); const size = PAPER.map((v) => (v * K).toFixed(2)).join(' '); const first = 4 + 2 * pages.length; const own = LAYERS.map((_n, i) => `${first + i} 0 R`);
      const objs = [`<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [${own.join(' ')}] /D << /Order [${own.join(' ')}] /ON [${own.join(' ')}] >> >> >>`, `<< /Type /Pages /Kids [${pages.map((_x, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        ...pages.flatMap((body, i) => [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size}] /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> /Properties << ${own.map((r, j) => `/L${j} ${r}`).join(' ')} >> >> >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`]), ...LAYERS.map((n) => `<< /Type /OCG /Name (${n}) >>`)];
      let file = '%PDF-1.5\n'; const at = objs.map((x, i) => { const from = file.length; file += `${i + 1} 0 obj\n${x}\nendobj\n`; return from; }); const xref = file.length;
      file += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Uint8Array.from(file, (c) => c.charCodeAt(0));
    }
    return { HOUSE, AT, pdf };
  });
})();
