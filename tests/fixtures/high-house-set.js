// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data (P-2997): the drawings of a made-up house of five storeys as a PDF without layers, as Revit prints one: thick pens for what
 * is cut, thin ones for the rest. Five plans, a roof plan, two sections and the elevations to the south and the west, on papers of
 * different sizes and in different scales. An atrium is open from storey 2 to the roof, a shaft goes through every floor above the lowest,
 * storey 1 has a room 450 mm lower with a ramp down to it, storey 3 one 450 mm higher with three steps, and on the flat roof lie a
 * terrace with a parapet and a railing and a house of two rooms. `HOUSE` says what the drawings say. Nothing here comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/high-house-set', [], () => {
    const K = 72 / 25.4; const W = 24; const L = 15; const T = 0.35; const I = 0.15;
    const HOUSE = {
      size: [W, L], levels: [0, 3.6, 7, 10.4, 13.8], roof: 17.2, parapet: 18.3, top: 20.2, slab: 0.35,
      /** The openings of the floors, by storey (3 to 5 and the roof, 6): the atrium; and the shaft, from storey 2. */
      atrium: [9, 5, 15, 10], shaft: [16, 12, 17.2, 13], low: { storey: 1, dz: -0.45, at: [21, 3.5], area: [18, 0, 24, 7.5] }, high: { storey: 3, dz: 0.45, at: [3, 11], area: [0, 7.5, 6, 15] },
      /** The windows to the south, along the wall, with sill and head above their floor. */
      south: [[2, 3.8], [7, 8.8], [13, 14.8], [19.6, 21.4]], sill: 0.8, head: 2.2, house: [16, 9, 24, 15], /** The roof over the house on the roof, as the section through the shaft cuts it. */ cover: 0.28,
    };
    const PLAN = { paper: [420, 297], scale: 100, at: [90, 90] };
    /** The pages: what each is, its paper (mm), its scale and where the house's corner lies on it (mm). */
    const PAGES = [1, 2, 3, 4, 5].map((n) => Object.assign({ kind: 'plan', n, title: 'PLAN ' + n }, PLAN)).concat(/** @type {any} */ ([
      { kind: 'roof', n: 6, title: 'TAKPLAN', paper: [594, 420], scale: 50, at: [70, 70] }, { kind: 'section', cut: 'y', title: 'SEKTION A-A', paper: [841, 594], scale: 50, at: [120, 90] },
      { kind: 'section', cut: 'x', title: 'SEKTION B-B', paper: [420, 297], scale: 100, at: [80, 50] }, { kind: 'south', title: 'FASAD MOT SÖDER', paper: [420, 297], scale: 100, at: [70, 50] }, { kind: 'west', title: 'FASAD MOT VÄSTER', paper: [420, 297], scale: 100, at: [90, 50] }]));

    /** What the set says in English, for the sheets of tests/fixtures/revit-house-set. */
    const EN = /** @type {Record<string, string>} */ ({ 'RAMP 1:12 NED': 'RAMP 1:12 DOWN', SCHAKT: 'SHAFT', 'ÖPPET NED': 'OPEN TO BELOW', 'HÅL I BJÄLKLAG': 'FLOOR OPENING', 'ÖPPNING I BJÄLKLAG': 'OPENING IN SLAB', 'RÄCKE H=1100': 'GUARDRAIL H=1100', 'UPP 3 st': 'UP 3R', '20 st': 'UP 20R', 'SARG KRÖN +18,300': 'T.O. PARAPET +18.300',
      ENTRÉHALL: 'LOBBY', CYKELRUM: 'BIKE STORE', TRAPPHUS: 'STAIR', TEKNIK: 'PLANT ROOM', KONTOR: 'OFFICE', 'HÖRSAL': 'AUDITORIUM', LOUNGE: 'LOUNGE', 'LJUSGÅRD': 'ATRIUM', GEMENSAMHETSLOKAL: 'COMMON ROOM', TAKTERRASS: 'ROOF TERRACE', TAKPLAN: 'ROOF', 'KRÖN SARG': 'T.O. PARAPET', 'ÖK TAKHUS': 'T.O. PENTHOUSE', 'GOLV CYKELRUM': 'BIKE STORE FLOOR' });
    const inEnglish = (/** @type {string} */ v) => EN[v] || v.replace(/^PLAN (\d)$/, 'LEVEL $1').replace(/^([-+]\d+),(\d{3})$/, '$1.$2');
    /** A page's pen: `on` draws in metres from the house's corner, thick in millimetres. @param {any} page */
    function sheet(page) {
      const out = /** @type {string[]} */ ([]); const n = (v) => v.toFixed(3); const m = 1000 / page.scale; const p = (x, y) => `${n((page.at[0] + x * m) * K)} ${n((page.at[1] + y * m) * K)}`; const Q = 0.5522847498;
      const on = (pen, ...list) => { out.push(`${n(pen * K)} w`, ...list.flat(Infinity).filter(Boolean)); };
      const line = (...q) => q.map(([x, y], i) => `${p(x, y)} ${i ? 'l' : 'm'}`).join(' ') + ' S'; const shape = (...q) => line(...q).replace(/S$/, 'h S'); const rect = (x0, y0, x1, y1) => shape([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
      const text = (x, y, size, raw) => `BT /F1 ${n(size * K)} Tf ${p(x, y)} Td (${(page.en ? inEnglish(raw) : raw).replace(/([()\\])/g, '\\$1')}) Tj ET`;
      const quarter = (c, r, u, v, how = 'm') => `${how ? p(c[0] + r * u[0], c[1] + r * u[1]) + ' ' + how : ''} ${p(c[0] + r * (u[0] + Q * v[0]), c[1] + r * (u[1] + Q * v[1]))} ${p(c[0] + r * (v[0] + Q * u[0]), c[1] + r * (v[1] + Q * u[1]))} ${p(c[0] + r * v[0], c[1] + r * v[1])} c`;
      const ring = (x, y, r) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map((u, i, all) => quarter([x, y], r, u, all[(i + 1) % 4], i ? '' : 'm')).join(' ') + ' S';
      const door = (c, w, shut, open) => [line(c, [c[0] + w * open[0], c[1] + w * open[1]]), quarter(c, w, open, shut) + ' S'];
      /** A crossed rectangle, its cross only when `box` is false. */ const crossed = (x0, y0, x1, y1, box = true) => [box ? rect(x0, y0, x1, y1) : '', line([x0, y0], [x1, y1]), line([x0, y1], [x1, y0])];
      const paper = (x, y, size, s) => `BT /F1 ${n(size * K)} Tf ${n(x * K)} ${n(y * K)} Td (${s}) Tj ET`; const [w, h] = page.paper;
      if (!page.view) on(0.7, `${n(10 * K)} ${n(10 * K)} ${n((w - 20) * K)} ${n((h - 20) * K)} re S`, paper(w - 100, 24, 5, page.title), paper(w - 100, 16, 3.5, `SKALA 1:${page.scale}`));
      const bubble = (x, y, tag) => [ring(x, y, 4 / m), text(x - 1.1 / m, y - 1.2 / m, 3.5, tag)];
      return { areas: page.areas || null, en: !!page.en, out, on, line, shape, rect, text, ring, door, crossed, bubble, m };
    }
    const COLS = [[0.175, '1'], [6, '2'], [12, '3'], [18, '4'], [23.825, '5']]; const ROWS = [[0.175, 'A'], [7.5, 'B'], [14.825, 'C']];
    /** A wall along x or y with gaps, as the outlines of its pieces. */
    const pieces = (list, from, to) => { let at = from; return list.slice().sort((a, b) => a[0] - b[0]).concat([[to, to]]).map(([a, b]) => { const got = [at, a]; at = b; return got; }).filter(([a, b]) => b > a); };
    function grid(s) {
      s.on(0.13, COLS.map(([x, tag]) => [s.line([x, -1.6], [x, L + 0.8]), s.bubble(x, -1.6 - 4 / s.m, tag)]), ROWS.map(([y, tag]) => [s.line([-1.6, y], [W + 0.8, y]), s.bubble(-1.6 - 4 / s.m, y, tag)]));
    }
    /** A storey's level written in a room: a mark and the height. */
    const level = (s, x, y, z) => [s.shape([x - 0.35, y + 0.1], [x - 0.47, y + 0.3], [x - 0.23, y + 0.3]), s.text(x, y, 2.5, `${z < 0 ? '-' : '+'}${Math.abs(z).toFixed(3).replace('.', ',')}`)];
    /** A room's tag; on a sheet of its own kind with the area under it. */ const name = (s, x, y, no, what) => [s.text(x, y, 2.5, no), s.text(x, y - 4 / s.m, 2.5, what), s.areas && s.areas[no] ? s.text(x, y - 8 / s.m, 2, s.areas[no]) : ''];
    /** The outer walls with their windows to the south. */
    function shell(s, door) {
      const south = HOUSE.south.concat(door ? [door] : []);
      s.on(0.5, pieces(south, 0, W).map(([a, b]) => s.rect(a, 0, b, T)), s.rect(0, L - T, W, L), s.rect(0, T, T, L - T), s.rect(W - T, T, W, L - T));
      s.on(0.18, HOUSE.south.map(([a, b]) => [0, 0.14, 0.2, T].map((d) => s.line([a, d], [b, d]))));
    }
    /** The stair with a landing in the core, twenty risers. */
    function stair(s) {
      const [x0, y0, w] = [18.4, 10.4, 1.2]; const g = 0.28; const xs = [x0, x0 + w + 0.1];
      s.on(0.18, xs.map((x) => Array.from({ length: 10 }, (_v, i) => s.line([x, y0 + i * g], [x + w, y0 + i * g]))), s.rect(x0, y0 + 9 * g, x0 + 2 * w + 0.1, y0 + 9 * g + w), s.line([x0, y0], [x0, y0 + 9 * g]), s.line([x0 + w, y0], [x0 + w, y0 + 9 * g]), s.line([x0 + w + 0.1, y0], [x0 + w + 0.1, y0 + 9 * g]), s.line([x0 + 2 * w + 0.1, y0], [x0 + 2 * w + 0.1, y0 + 9 * g]));
      const [a, b] = [x0 + w / 2, x0 + 1.5 * w + 0.1]; s.on(0.13, s.line([a, y0], [a, y0 + 9 * g + w / 2], [b, y0 + 9 * g + w / 2], [b, y0]), s.line([b - 0.1, y0 + 0.25], [b, y0]), s.line([b + 0.1, y0 + 0.25], [b, y0]), s.text(x0 + 0.1, y0 - 0.35, 2, '20 st'));
    }
    /** Three steps from a point along x. @param {number} way 1 up to the right, -1 to the left */
    function steps(s, x, y, w, way) { s.on(0.18, [0, 1, 2].map((i) => s.line([x + way * i * 0.3, y], [x + way * i * 0.3, y + w])), s.line([x, y], [x + way * 0.6, y]), s.line([x, y + w], [x + way * 0.6, y + w])); s.on(0.13, s.line([x, y + w / 2], [x + way * 0.6, y + w / 2]), s.line([x + way * 0.45, y + w / 2 - 0.1], [x + way * 0.6, y + w / 2]), s.line([x + way * 0.45, y + w / 2 + 0.1], [x + way * 0.6, y + w / 2]), s.text(x - 0.1, y - 0.3, 2, 'UPP 3 st')); }

    /** The plan of storey n. @param {any} page */
    function plan(page) {
      const n = page.n; const s = sheet(page); const z = HOUSE.levels[n - 1]; const [ax, ay, bx, by] = HOUSE.atrium; const shaft = HOUSE.shaft;
      shell(s, n === 1 ? [10.5, 11.7] : null); if (n === 1) s.on(0.25, s.door([10.5, T], 1.2, [1, 0], [0, 1]));
      // The core with its stair and its lift, on every storey.
      s.on(0.5, s.rect(18, 9.85, 19, 10), s.rect(19.9, 9.85, W - T, 10), s.rect(17.85, 9.85, 18, L - T), s.rect(21.3, 10, 21.45, L - T)); s.on(0.25, s.door([19, 9.85], 0.9, [1, 0], [0, -1])); stair(s);
      const rooms = /** @type {any[]} */ ([[19, 14.1, '50', 'TRAPPHUS', z], [22, 12.5, '51', 'TEKNIK', z]]);
      if (n === 1) {
        s.on(0.5, pieces([[4, 5.2]], T, 7.5 - I / 2).map(([a, b]) => s.rect(18, a, 18 + I, b)), s.rect(18, 7.5 - I / 2, W - T, 7.5 + I / 2)); const e = 18 + I;
        // The ramp down from the hall to the low room lies west of the wall, and ends at its opening.
        s.on(0.18, s.rect(12.6, 4, 18, 5.2)); s.on(0.13, s.line([12.6, 4.6], [18, 4.6]), s.line([17.7, 4.5], [18, 4.6]), s.line([17.7, 4.7], [18, 4.6]), s.text(14, 4.75, 2, 'RAMP 1:12 NED'));
        rooms.push([4, 5, '01', 'ENTRÉHALL', z], [21, 4.5, '02', 'CYKELRUM', z + HOUSE.low.dz]); s.on(0.13, s.line([e, 0.6], [e + 0.01, 0.6]));
      } else {
        s.on(0.5, n === 3 ? [pieces([[8.2, 9.4]], 7.5, L - T).map(([a, b]) => s.rect(6, a, 6 + I, b)), s.rect(T, 7.5 - I / 2, 6 + I, 7.5 + I / 2)] : [pieces([[2, 2.9]], T, 6).map(([a, b]) => s.rect(a, 7.5 - I / 2, b, 7.5 + I / 2)), s.rect(6, 7.5 - I / 2, 6 + I, L - T)]);
        if (n === 3) steps(s, 6.75 + I, 8.2, 1.2, -1); else s.on(0.25, s.door([2, 7.5 - I / 2], 0.9, [1, 0], [0, -1]));
        rooms.push([3, 11, '02', n === 3 ? 'HÖRSAL' : 'KONTOR', n === 3 ? z + HOUSE.high.dz : z], [3, 4, '01', 'LOUNGE', z]);
        s.on(0.25, s.crossed(shaft[0], shaft[1], shaft[2], shaft[3])); s.on(0.13, s.text(15.2, 13.3, 2, 'SCHAKT'));
        if (n === 2) s.on(0.13, name(s, 12, 7.8, s.en ? '203' : '03', 'LJUSGÅRD')); else s.on(0.25, n === 5 ? s.rect(ax, ay, bx, by) : s.crossed(ax, ay, bx, by));
        if (n === 3) s.on(0.13, s.text(11, 8.4, 2.5, 'ÖPPET NED')); if (n === 5) s.on(0.13, s.text(10.2, 7.2, 2.5, 'HÅL I BJÄLKLAG'));
        if (n > 2) { s.on(0.18, s.rect(ax - 0.1, ay - 0.1, bx + 0.1, by + 0.1)); s.on(0.13, s.text(9.5, 4.4, 2, 'RÄCKE H=1100')); }
      }
      s.on(0.13, rooms.map(([x, y, no, what, h]) => [name(s, x, y, n + no, what), level(s, x, y - 1.3, h)])); grid(s); return s.out;
    }
    /** The roof plan: the parapet, the terrace, the openings and the house on it. */
    function roof(page) {
      const s = sheet(page); const z = HOUSE.roof; const [hx, hy] = HOUSE.house; const [ax, ay, bx, by] = HOUSE.atrium;
      s.on(0.5, s.rect(0, 0, W, 0.25), s.rect(0, L - 0.25, hx, L), s.rect(0, 0.25, 0.25, L - 0.25), s.rect(W - 0.25, 0.25, W, hy)); s.on(0.13, s.text(4, 0.6, 2.5, 'SARG KRÖN +18,300'));
      s.on(0.5, pieces([[17, 18]], hx, W).map(([a, b]) => s.rect(a, hy, b, hy + 0.3)), s.rect(hx, hy + 0.3, hx + 0.3, L), s.rect(hx + 0.3, L - 0.3, W, L), s.rect(W - 0.3, hy + 0.3, W, L - 0.3), pieces([[10.6, 11.5]], hy + 0.3, L - 0.3).map(([a, b]) => s.rect(20, a, 20.15, b)));
      s.on(0.25, s.door([17, hy], 1, [1, 0], [0, -1]), s.door([20.15, 10.6], 0.9, [0, 1], [1, 0]));
      s.on(0.25, s.crossed(ax, ay, bx, by)); s.on(0.13, s.text(10, 8.6, 2.5, 'ÖPPNING I BJÄLKLAG'), s.text(9.4, 4.4, 2.5, 'RÄCKE H=1100')); s.on(0.18, s.rect(ax - 0.1, ay - 0.1, bx + 0.1, by + 0.1));
      s.on(0.13, name(s, 17, 12.5, '601', 'GEMENSAMHETSLOKAL'), level(s, 17, 11.2, z), name(s, 21, 13, '602', 'WC'), level(s, 21, 11.8, z), name(s, 3, 8, '603', 'TAKTERRASS'), level(s, 3, 6.6, z));
      grid(s); return s.out;
    }
    function levels(s, x, all, bare = false) {
      const names = HOUSE.levels.map((z, i) => [z, 'PLAN ' + (i + 1)]).concat([[HOUSE.roof, 'TAKPLAN'], [HOUSE.parapet, 'KRÖN SARG'], [HOUSE.top, 'ÖK TAKHUS']]).concat(all || []);
      // Revit's level heads: the name on the line and the height under it, a bare number of millimetres in the elevations.
      if (s.en) { s.on(0.13, names.map(([z, what]) => [s.line([x - 0.6, Number(z)], [x + 3.4, Number(z)]), s.text(x + 0.3, Number(z) + 0.08, 2.5, String(what)), s.text(x + 0.3, Number(z) - 0.08 - 2.5 / s.m, 2.5, bare ? String(Math.round(Number(z) * 1000)) : `${Number(z) < 0 ? '-' : '+'}${Math.abs(Number(z)).toFixed(3)}`)])); return; }
      s.on(0.13, names.map(([z, what]) => [s.line([x - 0.6, z], [x + 3.4, z]), s.shape([x, Number(z)], [x - 0.12, Number(z) + 0.2], [x + 0.12, Number(z) + 0.2]), s.text(x + 0.3, Number(z) + 0.08, 2.5, `${what} ${Number(z) < 0 ? '-' : '+'}${Math.abs(Number(z)).toFixed(3).replace('.', ',')}`)]));
    }
    /** The sections: A-A at y = 6.5, seen to the north with x to the right; B-B at x = 12, seen to the west, so that y goes to the right. */
    function section(page) {
      const s = sheet(page); const deep = page.cut === 'shaft'; const along = page.cut === 'y' || deep; const wide = along ? W : L; const t = HOUSE.slab; const [a, b] = deep ? [HOUSE.shaft[0], HOUSE.shaft[2]] : along ? [HOUSE.atrium[0], HOUSE.atrium[2]] : [HOUSE.atrium[1], HOUSE.atrium[3]];
      const floors = HOUSE.levels.map((z, i) => ({ z, parts: i >= (deep ? 1 : 2) ? [[0, a], [b, wide]] : [[0, wide]] })).concat([{ z: HOUSE.roof, parts: deep ? [[0, wide]] : [[0, a], [b, wide]] }]);
      if (deep) { const [x0, , x1] = HOUSE.house; s.on(0.5, s.rect(x0, HOUSE.top - HOUSE.cover, x1, HOUSE.top), s.rect(x0, HOUSE.roof, x0 + 0.3, HOUSE.top - HOUSE.cover), s.rect(x1 - 0.3, HOUSE.roof, x1, HOUSE.top - HOUSE.cover)); }
      if (along && !deep) { floors[0].parts = [[0, 18]]; floors.push({ z: HOUSE.low.dz, parts: [[18, wide]] }); }
      s.on(0.5, floors.map((x) => x.parts.map(([p, q]) => s.rect(p, x.z - t, q, x.z))));
      // The walls between the floors, and in the sections the cut windows of none.
      const tops = HOUSE.levels.slice(1).concat([HOUSE.roof]); s.on(0.5, HOUSE.levels.map((z, i) => [s.rect(0, z, T, tops[i] - t), s.rect(wide - T, i || !along || deep ? z : HOUSE.low.dz, wide, tops[i] - t)]), s.rect(0, HOUSE.roof, 0.25, HOUSE.parapet), s.rect(wide - 0.25, HOUSE.roof, wide, HOUSE.parapet));
      s.on(0.13, (along ? COLS : ROWS).map(([x, tag]) => [s.line([x, -1.6], [x, HOUSE.roof - 1]), s.bubble(x, -1.6 - 4 / s.m, tag)])); levels(s, wide + 1.5, along && !deep ? [[HOUSE.low.dz, 'GOLV CYKELRUM']] : []); return s.out;
    }
    /** An elevation: the windows to the south, and to the west none. */
    function facade(page) {
      const s = sheet(page); const south = page.kind === 'south'; const wide = south ? W : L; s.on(0.35, s.line([-2, 0], [wide + 2, 0]), s.line([0, 0], [0, HOUSE.parapet], [wide, HOUSE.parapet], [wide, 0]));
      if (south) { s.on(0.18, HOUSE.levels.map((z) => HOUSE.south.map(([a, b]) => [s.rect(a, z + HOUSE.sill, b, z + HOUSE.head), s.rect(a + 0.08, z + HOUSE.sill + 0.08, b - 0.08, z + HOUSE.head - 0.08)])), s.rect(10.5, 0, 11.7, 2.1)); s.on(0.25, s.rect(HOUSE.house[0], HOUSE.parapet, W, HOUSE.top)); }
      // From the west north lies to the left.
      s.on(0.13, (south ? COLS : ROWS.map(([y, tag]) => [L - Number(y), tag])).map(([x, tag]) => [s.line([x, -1.6], [x, 0]), s.bubble(x, -1.6 - 4 / s.m, tag)])); levels(s, wide + 2, [], true); return s.out;
    }
    /** What one drawing puts on its page. @param {any} x */
    const draw = (x) => (x.kind === 'plan' ? plan(x) : x.kind === 'roof' ? roof(x) : x.kind === 'section' ? section(x) : facade(x)).filter(Boolean).join('\n');
    /** The set as one PDF, or the pages chosen. @param {number[]} [only] page numbers @returns {Uint8Array} */
    function pdf(only) { const list = PAGES.filter((_x, i) => !only || only.includes(i + 1)); return bound(list, list.map(draw)); }
    /** Pages bound to a PDF. @param {Array<{paper: number[]}>} list @param {string[]} bodies */
    function bound(list, bodies) {
      const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${list.map((_x, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${list.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        ...bodies.flatMap((body, i) => [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${list[i].paper.map((v) => (v * K).toFixed(2)).join(' ')}] /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`])];
      let file = '%PDF-1.5\n'; const at = objs.map((x, i) => { const from = file.length; file += `${i + 1} 0 obj\n${x}\nendobj\n`; return from; }); const xref = file.length;
      file += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Uint8Array.from(file, (c) => c.charCodeAt(0));
    }
    return { HOUSE, PAGES, COLS, ROWS, K, pdf, sheet, draw, bound, pieces };
  });
})();
