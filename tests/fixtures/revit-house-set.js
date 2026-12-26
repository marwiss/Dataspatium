// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data (P-3018): the made-up house of tests/fixtures/high-house-set on sheets as an office prints them from Revit in English: a
 * frame with a title block, several drawings on a sheet in different scales with their titles under them, hatched walls and floors, hidden
 * lines, dimension chains, furniture, tags on doors and windows, rooms with number, name and area, and one storey divided on two sheets by a
 * match line. `sheets` is the PDF, `dxf` two sections and an elevation of it beside each other in one file with English layers, the level heads and the
 * windows as blocks and curved lines among the straight ones. Nothing here comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/revit-house-set', ['tests/fixtures/high-house-set'], (base) => {
    const { HOUSE, COLS, ROWS, K, sheet, draw, bound } = base; const [W, L] = HOUSE.size; const T = 0.35; const A1 = [841, 594];
    const AREAS = { 101: '158 m²', 102: '42 m²', 201: '118 m²', 202: '40 m²', 203: '92 m²', 301: '118 m²', 302: '40 m²', 401: '118 m²', 402: '40 m²', 501: '118 m²', 502: '40 m²', 601: '20 m²', 602: '19 m²', 603: '262 m²' };
    for (let n = 1; n <= 5; n++) Object.assign(AREAS, { [n + '50']: '12 m²', [n + '51']: '11 m²' });
    const view = (more) => Object.assign({ view: true, en: true, areas: AREAS, scale: 100, paper: A1 }, more); const plan = (n, at, more) => view(Object.assign({ kind: 'plan', n, at, title: `LEVEL ${n} - FLOOR PLAN` }, more));
    /** Where the fourth storey is divided: a grid line, which both halves have. */ const CUT = COLS[2][0];
    /** The sheets, each with its drawings. */
    const SHEETS = [
      { no: 'A-101', title: 'FLOOR PLANS', views: [plan(1, [70, 330]), plan(2, [390, 330])] },
      { no: 'A-102', title: 'FLOOR PLAN', views: [plan(3, [90, 330]), view({ kind: 'detail', title: 'DETAIL AT SLAB EDGE', scale: 20, at: [480, 360] }), view({ kind: 'key', title: 'KEY PLAN', scale: 500, at: [480, 120] })] },
      { no: 'A-103', title: 'FLOOR PLAN', views: [plan(4, [130, 180], { scale: 50, part: 'A', other: 'A-104', title: 'LEVEL 4 - FLOOR PLAN - PART A' })] },
      { no: 'A-104', title: 'FLOOR PLAN', views: [plan(4, [-120, 200], { scale: 50, part: 'B', other: 'A-103', title: 'LEVEL 4 - FLOOR PLAN - PART B' })] },
      { no: 'A-105', title: 'FLOOR AND ROOF PLAN', views: [plan(5, [70, 330]), view({ kind: 'roof', n: 6, title: 'ROOF PLAN', at: [390, 330] })] },
      { no: 'A-201', title: 'BUILDING SECTIONS', views: [view({ kind: 'section', cut: 'y', title: 'SECTION A-A', at: [60, 200] }), view({ kind: 'section', cut: 'x', title: 'SECTION B-B', at: [430, 200] })] },
      { no: 'A-202', title: 'BUILDING SECTIONS', views: [view({ kind: 'section', cut: 'shaft', title: 'SECTION C-C', at: [100, 200] })] },
      { no: 'A-301', title: 'EXTERIOR ELEVATIONS', views: [view({ kind: 'south', title: 'SOUTH ELEVATION', at: [60, 200] }), view({ kind: 'west', title: 'WEST ELEVATION', at: [430, 200] })] },
    ];
    /** Slanted lines within a rectangle, as a pattern exported line by line. */
    const hatch = (s, [x0, y0, x1, y1], by) => { const out = []; for (let k = by; k < x1 - x0 + y1 - y0; k += by) { const a = [Math.max(x0, x0 + k - (y1 - y0)), Math.min(y1, y0 + k)]; const b = [Math.min(x1, x0 + k), Math.max(y0, y0 + k - (x1 - x0))]; out.push(s.line(a, b)); } return out; };
    const dashed = (s, pen, ...list) => { s.on(pen, `[${(3 * K).toFixed(2)} ${(1.5 * K).toFixed(2)}] 0 d`, list, '[] 0 d'); };
    /** A dimension chain along x or y: the line, its ticks and the measures. */
    const chain = (s, at, list, up) => { const p = (k, off = 0) => (up ? [at + off, k] : [k, at + off]); s.on(0.13, s.line(p(list[0]), p(list[list.length - 1])), list.map((k) => [s.line(p(k, -0.25), p(k, 0.25)), s.line(...(up ? [[at - 0.12, k - 0.12], [at + 0.12, k + 0.12]] : [[k - 0.12, at - 0.12], [k + 0.12, at + 0.12]]))]), list.slice(1).map((k, i) => { const m = p((k + list[i]) / 2, 0.1); return s.text(m[0] - (up ? 0 : 0.4), m[1], 2, String(Math.round((k - list[i]) * 1000))); })); };
    const box = (s, x, y, w, h) => s.rect(x, y, x + w, y + h);

    /** What stands on a plan besides the building's parts. */
    function dressed(v) {
      const s = sheet(v); const roof = v.kind === 'roof';
      if (!roof) {
        const south = [[0, HOUSE.south[0][0]]].concat(HOUSE.south.map((w, i, all) => [w[1], i + 1 < all.length ? all[i + 1][0] : W])).filter(([a, b]) => v.n !== 1 || a > 11 || b < 10);
        s.on(0.09, south.map(([a, b]) => hatch(s, [a, 0, b, T], 0.12)), hatch(s, [0, L - T, W, L], 0.12), hatch(s, [0, T, T, L - T], 0.12), hatch(s, [W - T, T, W, L - T], 0.12));
        // A tiled floor, a beam over the plan, furniture and the tags of the windows.
        s.on(0.09, Array.from({ length: 7 }, (_x, i) => s.line([21.6 + i * 0.3, 10.1], [21.6 + i * 0.3, 11.9])), Array.from({ length: 7 }, (_x, i) => s.line([21.5, 10.1 + i * 0.3], [23.6, 10.1 + i * 0.3])));
        dashed(s, 0.18, s.line([T, 3.0], [8.5, 3.0]), s.line([T, 3.3], [8.5, 3.3]));
        s.on(0.18, box(s, 13.4, 1.4, 1.8, 0.8), [0, 1].flatMap((k) => [box(s, 13.6 + k * 0.8, 0.9, 0.45, 0.45), box(s, 13.6 + k * 0.8, 2.25, 0.45, 0.45)]), s.ring(16.4, 1.8, 0.35));
        s.on(0.13, HOUSE.south.map(([a, b], i) => [s.ring((a + b) / 2, -0.7, 0.28), s.text((a + b) / 2 - 0.12, -0.78, 2, String(10 + i))]));
      } else { s.on(0.09, hatch(s, [0, 0, W, 0.25], 0.12), hatch(s, [0, 0.25, 0.25, L - 0.25], 0.12)); dashed(s, 0.18, s.line([1, 1], [23, 1]), s.line([1, 1.3], [23, 1.3])); }
      chain(s, L + 1.6, COLS.map((x) => Number(x[0])), false); chain(s, W + 1.4, ROWS.map((x) => Number(x[0])), true); if (!roof) chain(s, 4, [T, 6, 9], false); return s.out;
    }
    /** What stands in a section besides what it cuts: hatches, the floor's finish and a ceiling hung under it. */
    function cut(v) {
      const s = sheet(v); const wide = v.cut === 'x' ? L : W; const all = HOUSE.levels.concat([HOUSE.roof]);
      s.on(0.09, all.map((z) => hatch(s, [0, z - HOUSE.slab, 5, z], 0.15))); s.on(0.13, all.slice(1).map((z) => s.line([1, z - HOUSE.slab - 0.42], [4.5, z - HOUSE.slab - 0.42])), all.map((z) => s.line([0.4, z - 0.05], [8.4, z - 0.05])));
      chain(s, -0.9 - 0.4, [0, wide], false); return s.out;
    }
    /** A detail and a key plan, which are of no storey. */
    function small(v) {
      const s = sheet(v); if (v.kind === 'key') { s.on(0.35, s.rect(0, 0, W, L), s.line([W / 2, 0], [W / 2, L])); s.on(0.13, s.text(3, 6, 2.5, 'A'), s.text(15, 6, 2.5, 'B')); return s.out; }
      s.on(0.5, s.rect(0, 0, 2.4, 0.35), s.rect(2.4, -1, 2.75, 1.6)); s.on(0.09, hatch(s, [0, 0, 2.4, 0.35], 0.05)); s.on(0.13, s.line([0.4, 1.1], [0.9, 0.3]), s.text(0.1, 1.2, 2.5, 'SLAB 350 MM')); return s.out;
    }
    /** The drawing cut off at the match line, with the grid's rows named at the side that is left. */
    function part(v, body) {
      const s = sheet(v); const [x0, y0, x1, y1] = v.part === 'A' ? [-3.4, -3.4, CUT + 0.4, L + 2.4] : [CUT - 0.4, -3.4, W + 4, L + 2.4]; const p = (x, y) => [(v.at[0] + x * s.m) * K, (v.at[1] + y * s.m) * K]; const [a, b] = [p(x0, y0), p(x1, y1)];
      if (v.part === 'B') s.on(0.13, ROWS.map(([y, tag]) => [s.line([CUT - 0.4, y], [W + 2.4, y]), s.bubble(W + 2.4 + 4 / s.m, y, tag)]));
      s.on(0.7, `[${8 * K} ${2 * K} ${2 * K} ${2 * K}] 0 d`, s.line([CUT, -1.2], [CUT, L + 1.2]), '[] 0 d', s.text(CUT + (v.part === 'A' ? -5.4 : 0.3), L + 1.3, 3, `MATCH LINE - SEE SHEET ${v.other}`));
      return `q ${[a[0], a[1], b[0] - a[0], b[1] - a[1]].map((n) => n.toFixed(2)).join(' ')} re W n\n${body}\nQ\n${s.out.join('\n')}`;
    }
    const drawn = (v) => { const own = v.kind === 'key' || v.kind === 'detail' ? small(v) : [draw(v)].concat(v.kind === 'plan' || v.kind === 'roof' ? dressed(v) : v.kind === 'section' ? cut(v) : []); const body = own.filter(Boolean).join('\n'); return v.part ? part(v, body) : body; };
    /** The frame, the title block at the right and the titles under the drawings. */
    function framed(x) {
      const n = (/** @type {number} */ q) => (q * K).toFixed(2); const out = []; const rect = (a, b, w, h) => out.push(`${n(a)} ${n(b)} ${n(w)} ${n(h)} re S`); const line = (a, b, c, d) => out.push(`${n(a)} ${n(b)} m ${n(c)} ${n(d)} l S`);
      const text = (a, b, size, s) => out.push(`BT /F1 ${n(size)} Tf ${n(a)} ${n(b)} Td (${s.replace(/([()\\])/g, '\\$1')}) Tj ET`);
      out.push(`${n(0.7)} w`); rect(10, 10, 821, 574); line(721, 10, 721, 584); out.push(`${n(0.25)} w`); for (const y of [40, 62, 84, 106, 150, 420, 520]) line(721, y, 831, y);
      text(725, 560, 4, 'MADE-UP OFFICE'); text(725, 505, 2, 'No.  Description  Date'); text(725, 400, 2.5, 'Project'); text(725, 390, 4, 'INVENTED HOUSE'); text(725, 142, 2, 'Sheet name'); text(725, 128, 5, x.title); text(725, 98, 2, 'Project number  0000'); text(725, 76, 2, 'Drawn by  AB   Checked by  CD'); text(725, 54, 2, `Scale  ${new Set(x.views.map((v) => v.scale)).size > 1 ? 'As indicated' : '1 : ' + x.views[0].scale}`); text(725, 18, 8, x.no);
      x.views.forEach((v, i) => { const at = [v.kind === 'key' || v.kind === 'detail' ? v.at[0] : v.part === 'B' ? 90 : v.at[0] - 20, v.kind === 'key' ? v.at[1] - 18 : v.kind === 'detail' ? v.at[1] - 70 : v.at[1] - (v.scale === 50 ? 75 : 40)]; out.push(`${n(0.25)} w`); line(at[0] + 14, at[1], at[0] + 100, at[1]); const s = sheet(Object.assign({}, v, { at: [0, 0], scale: 1000 })); s.on(0.25, s.ring(at[0] + 7, at[1], 6)); out.push(...s.out); text(at[0] + 5.6, at[1] - 1.6, 4, String(i + 1)); text(at[0] + 16, at[1] + 2, 4.5, v.title); text(at[0] + 16, at[1] - 5, 2.5, `1 : ${v.scale}`); });
      return out.join('\n');
    }
    /** The sheets as one PDF. @param {string[]} [only] their numbers @returns {Uint8Array} */
    const sheets = (only) => { const list = SHEETS.filter((x) => !only || only.includes(x.no)); return bound(list.map(() => ({ paper: A1 })), list.map((x) => framed(x) + '\n' + x.views.map(drawn).join('\n'))); };
    /**
     * Section A-A, section C-C and the south elevation in natural size beside each other, in millimetres, as a DXF file out of Revit: floors with a
     * rounded edge or as curves drawn straight, windows with an arched head and the heads of the levels and the grid as blocks.
     */
    function dxf() {
      const out = []; const mm = (v) => Math.round(v * 1000); const put = (...x) => { out.push(...x); }; const poly = (layer, pts, closed, more = []) => put(0, 'LWPOLYLINE', 8, layer, 90, pts.length, 70, closed ? 1 : 0, ...more, ...pts.flatMap(([x, y, bulge]) => [10, x, 20, y].concat(bulge ? [42, bulge] : [])));
      const line = (layer, a, b) => put(0, 'LINE', 8, layer, 10, a[0], 20, a[1], 11, b[0], 21, b[1]); const text = (layer, x, y, h, s) => put(0, 'TEXT', 8, layer, 10, x, 20, y, 40, h, 1, s);
      const insert = (layer, name, x, y, attribs = []) => { put(0, 'INSERT', 8, layer, 2, name, 66, attribs.length ? 1 : 0, 10, x, 20, y); for (const [tag, dx, dy, h, s] of attribs) put(0, 'ATTRIB', 8, layer, 10, x + dx, 20, y + dy, 40, h, 1, s, 2, tag, 70, 0); if (attribs.length) put(0, 'SEQEND', 8, layer); };
      const spline = (layer, a, b) => put(0, 'SPLINE', 8, layer, 70, 8, 71, 3, 72, 8, 73, 4, 74, 0, ...[0, 0, 0, 0, 1, 1, 1, 1].flatMap((k) => [40, k]), ...[0, 1, 2, 3].flatMap((k) => [10, a[0] + (b[0] - a[0]) * k / 3, 20, a[1] + (b[1] - a[1]) * k / 3]));
      const levels = (at, wide) => { for (const [z, name] of /** @type {Array<[number, string]>} */ (HOUSE.levels.map((v, i) => [v, `LEVEL ${i + 1}`])).concat([[HOUSE.roof, 'ROOF'], [HOUSE.parapet, 'T.O. PARAPET'], [HOUSE.top, 'T.O. PENTHOUSE']])) { line('A-ANNO-LEVL', [at + mm(wide) + 600, mm(z)], [at + mm(wide) + 3600, mm(z)]); insert('A-ANNO-LEVL', 'Level Head - Target', at + mm(wide) + 3600, mm(z), [['NAME', -2600, 120, 250, name], ['ELEVATION', -2600, -380, 250, String(mm(z))]]); } };
      const grids = (at) => { for (const [x, tag] of COLS) { line('S-GRID', [at + mm(Number(x)), -1600], [at + mm(Number(x)), 500]); insert('S-GRID', 'Grid Head - Circle', at + mm(Number(x)), -2000, [['TAG', -80, -120, 250, String(tag)]]); } };
      const section = (at, title, gap) => {
        for (const [i, z] of HOUSE.levels.concat([HOUSE.roof]).entries()) {
          const cutOpen = gap[0] === HOUSE.shaft[0] ? i > 0 && i < 5 : i > 1; const parts = cutOpen ? [[0, gap[0]], [gap[1], W]] : [[0, W]];
          for (const [a, b] of parts) {
            const [x0, x1, y1, y0] = [at + mm(a), at + mm(b), mm(z), mm(z) - mm(HOUSE.slab)];
            if (i === 1) { for (const y of [y0, y1]) spline('A-FLOR', [x0, y], [x1, y]); for (const x of [x0, x1]) line('A-FLOR', [x, y0], [x, y1]); } else poly('A-FLOR', a === 0 ? [[x0 + 60, y0], [x1, y0], [x1, y1], [x0 + 60, y1, 0.4142], [x0, y1 - 60], [x0, y0 + 60, 0.4142]] : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true);
            for (let x = x0 + 400; x < x1; x += 900) line('A-FLOR-PATT', [x - 350, y0], [x, y1]);
          }
        }
        if (gap[0] === HOUSE.shaft[0]) { const [x0, , x1] = HOUSE.house; poly('A-ROOF', [[at + mm(x0), mm(HOUSE.top)], [at + mm(x1), mm(HOUSE.top)], [at + mm(x1), mm(HOUSE.top - HOUSE.cover)], [at + mm(x0), mm(HOUSE.top - HOUSE.cover)]], true); }
        for (const x of [0, W - T]) line('A-WALL', [at + mm(x), 0], [at + mm(x), mm(HOUSE.roof)]); levels(at, W); grids(at); text('A-ANNO-TTLB', at, -4200, 450, title);
      };
      section(0, 'SECTION A-A', [HOUSE.atrium[0], HOUSE.atrium[2]]); section(45000, 'SECTION C-C', [HOUSE.shaft[0], HOUSE.shaft[2]]);
      const at = 90000; poly('A-ELEV', [[at, 0], [at + mm(W), 0], [at + mm(W), mm(HOUSE.parapet)], [at, mm(HOUSE.parapet)]], true);
      HOUSE.levels.forEach((z, i) => { for (const [a] of HOUSE.south) insert(i % 2 ? 'A-ELEV' : 'A-GLAZ', 'M_Fixed - 1800 x 1400mm', at + mm(a), mm(z + HOUSE.sill)); }); levels(at, W); grids(at); text('A-ANNO-TTLB', at, -4200, 450, 'SOUTH ELEVATION'); const drawnIn = out.splice(0);
      const block = (name, fill) => { put(0, 'BLOCK', 8, '0', 2, name, 70, 0, 10, 0, 20, 0); fill(); put(0, 'ENDBLK', 8, '0'); };
      block('M_Fixed - 1800 x 1400mm', () => { poly('0', [[0, 0], [1800, 0], [1800, 1100, 1 / 3], [0, 1100]], true); line('0', [900, 0], [900, 1400]); }); block('Level Head - Target', () => { put(0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 40, 200); line('0', [-300, 0], [300, 0]); }); block('Grid Head - Circle', () => { put(0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 40, 400); }); const blocks = out.splice(0);
      return [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', ...blocks, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...drawnIn, 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
    }
    return { HOUSE, SHEETS, CUT, sheets, dxf, view, drawn };
  });
})();
