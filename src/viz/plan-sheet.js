// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan as a plan sheet (B-123, B-123.1, UL-101): the plan map drawn to scale on an A3, A2 or A1 sheet, as Swedish plan maps
 * look. The map is drawn by the plan view's own functions (viz/plan-symbols, data/plan-geometry, viz/plan-labels) on a context that
 * writes SVG (viz/svg-context), so the sheet has the plan view's colours, boundaries, patterns and designations as vectors, in the
 * plan map's typeface (viz/plan-font), black on white whatever the theme. Around it: a frame with coordinates and crosses, the scale
 * per format with a scale bar, a north arrow, the coordinate and height systems, PLANBESTÄMMELSER (data/plan-legend, the
 * inspector's list) and the title block bottom right; a list that does not fit goes on to further sheets, each with the title block.
 * The base map is the datasets shown over the plan (ui/viz/map-overlays.groundOf), toned down in grey under the plan's lines as
 * HMK – Kartografi has it: buildings, property division and the rest, with their designations, named with their source and date
 * in the map's declaration and drawn in *Grundkartans beteckningar*.
 * Units are millimetres on the paper; the symbols' measures are points (1 pt = 25.4/72 mm). Nothing here reads the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-sheet', ['viz/svg-context', 'viz/plan-symbols', 'viz/plan-labels', 'viz/plan-font', 'data/plan-geometry', 'data/plan-legend', 'data/plan', 'data/geo', 'ui/i18n', 'viz/pdf-turns'], (svgContext, symbols, placer, planFont, pg, legend, plan, geo, i18n, turns) => {
    const t = (k, p) => i18n.t(k, p);
    /** Millimetres per point. */
    const PT = 25.4 / 72;
    /** The papers, landscape, with HMK-Ka's margins (left wider, for binding) and the column for the list and the title block. */
    const PAPERS = {
      A3: { w: 420, h: 297, left: 20, top: 10, right: 10, bottom: 10, column: 115, gap: 5 },
      A2: { w: 594, h: 420, left: 30, top: 15, right: 15, bottom: 15, column: 140, gap: 6 },
      A1: { w: 841, h: 594, left: 40, top: 20, right: 20, bottom: 20, column: 170, gap: 8 },
    };
    /**
     * The scales a sheet is drawn in when none is chosen: the usual scales of plan maps (NS Detaljplan 4.1) and 1:1500, which
     * municipalities draw large plans in, then larger ones for plans that would not fit. 1:400 only when chosen: the
     * municipalities draw small plans in 1:500.
     */
    const SCALES = [500, 1000, 1500, 2000, 4000, 5000, 10000];
    /** The room around the plan on the map: the plan's width and height and 30 % more, as on the municipalities' plan maps. */
    const ROOM = 1.3;
    /** The scales a person may choose for the sheet, also 1:1500 that some municipalities draw in. */
    const CHOICES = [400, 500, 1000, 1500, 2000, 4000, 5000, 10000];
    /**
     * The size of the designations on the map per paper (a step of viz/plan-symbols TEXT_STEPS; 1 = their size in points), at
     * 1:1000 and larger scales; at a smaller scale they shrink as the areas do, down to 1 (F518 a).
     */
    const TEXT_ON = { A3: 1.25, A2: 1.5, A1: 2 };
    /** The side of a QR code in the title block, in millimetres. */
    const QR_SIDE = 24;
    /**
     * The designations' size on a sheet (F518 a): the paper's at 1:1000 or larger, shrinking with the areas at a smaller scale down
     * to 1, then a step smaller or larger when chosen. Returns the step of viz/plan-symbols TEXT_STEPS.
     * @param {string} paperName @param {number} scale @param {string} [choice] 'smaller', 'larger' or the size after the sheet
     */
    function textSize(paperName, scale, choice) {
      const base = TEXT_ON[paperName] || 1;
      const k = scale > 1000 ? Math.max(1, (base * 1000) / scale) : base;
      // Down to the nearest step, so that a size between two steps never grows.
      const steps = symbols.TEXT_STEPS;
      let i = steps.reduce((best, v, j) => (v <= k + 1e-9 ? j : best), 0);
      if (choice === 'smaller') i -= 1; else if (choice === 'larger') i += 1;
      return steps[Math.max(0, Math.min(steps.length - 1, i))];
    }
    /** A paper turned on its side for `portrait` (F519 a): the list's column stays on the right and the binding margin on the left. */
    const paperOf = (name, orientation) => { const P = PAPERS[name]; return orientation === 'portrait' ? Object.assign({}, P, { w: P.h, h: P.w }) : P; };
    /** The frame of a paper (mm): the map's or the drawing's room beside the column. */
    const roomOf = (P) => ({ x: P.left, y: P.top, w: P.w - P.left - P.right - P.gap - P.column, h: P.h - P.top - P.bottom });
    /** Font sizes in points. */
    const SIZE = { status: 14, name: 12, head: 9, body: 8, small: 6.5, frame: 6 };
    /** The swatches of the list, smaller than in the inspector. */
    const SWATCH = 0.85;
    const LINE_THIN = 0.18; const LINE_FRAME = 0.35;
    /** The base map's symbols, toned down in grey under the plan (mm): buildings strongest, then property division, the rest faintest. */
    const GROUND = {
      building: { ink: '#4d4d4d', width: 0.25 },
      property: { ink: '#4d4d4d', width: 0.18 },
      other: { ink: '#8c8c8c', width: 0.13 },
      text: { ink: '#4d4d4d', size: 7 },
    };
    /** The same on a sheet of its own (P-437), where nothing lies over it: in black. */
    const GROUND_OWN = {
      building: { ink: '#000000', width: 0.35 },
      property: { ink: '#000000', width: 0.25 },
      other: { ink: '#4d4d4d', width: 0.18 },
      text: { ink: '#000000', size: 8 },
    };
    /** Symbols in *Grundkartans beteckningar* at most. */
    const GROUND_KEYS = 12;
    /** Millimetres per CSS pixel (96 per inch), for a picture sized in pixels. */
    const PX = 25.4 / 96;
    /** The width in CSS pixels from which a picture has room for the list of provisions beside the map. */
    const LIST_FROM = 640;
    const round = (v) => Math.round(v * 100) / 100;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** A plan of another country: none of the Swedish steps, papers or law. @param {any} info */
    const abroad = (info) => !!(info && info.land && info.land !== 'SE');
    /** A number with spaces between thousands (6 580 400). */
    const grouped = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const upper = (s) => String(s).toLocaleUpperCase('sv');

    /**
     * The plan's areas and lines in its grid (metres), and its extent.
     * @param {{rows: any[], crs?: any, entryOf?: (row: any) => any}} o
     */
    function geometryOf(o) {
      const code = geo.crsCode(o.crs) || 3006;
      const grid = geo.fromWgs84(18, 60, code) ? code : 3006;
      const project = (p) => geo.fromWgs84(p[0], p[1], grid) || [0, 0];
      const { areas, lines } = pg.featuresOf(o.rows || [], project, o.entryOf);
      const planArea = areas.filter((a) => a.kind === 'plan');
      const ext = pg.extentOf(planArea.length ? planArea : areas.length ? areas : [{ rings: [lines.flatMap((l) => l.coords)] }]);
      return { grid, areas, lines, ext };
    }
    /**
     * The scale of a plan in a frame: the largest (smallest denominator) at which the plan and some of its surroundings fit
     * (ROOM), so that the map shows the plan in its surroundings as plan maps do; else the largest at which the plan alone fits.
     * Matched against ten of Sundsvall's plan maps (2026-12-05), nine of which it gives the same sheet and scale.
     */
    function scaleFor(ext, w, h, room = ROOM) {
      const fit = (k) => { const ew = Math.max(1, ext[2] - ext[0]) * k; const eh = Math.max(1, ext[3] - ext[1]) * k; return SCALES.find((s) => (ew * 1000) / s <= w && (eh * 1000) / s <= h); };
      return fit(room) || fit(1.02) || SCALES[SCALES.length - 1];
    }
    /** A box in degrees [west, south, east, north] as an extent in a grid (metres), through its corners and edge midpoints. */
    function viewExtent(b, grid) {
      const pts = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [(b[0] + b[2]) / 2, b[1]], [(b[0] + b[2]) / 2, b[3]], [b[0], (b[1] + b[3]) / 2], [b[2], (b[1] + b[3]) / 2]]
        .map((p) => geo.fromWgs84(p[0], p[1], grid)).filter(Boolean);
      if (!pts.length) return null;
      return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    }
    /** A round interval near `v` (1, 2, 2.5, 5 × 10ⁿ). */
    function nice(v) {
      const e = Math.pow(10, Math.floor(Math.log10(v)));
      return [1, 2, 2.5, 5, 10].map((k) => k * e).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    }

    /**
     * The sheet(s) of a plan.
     * @param {{rows: any[], info?: any, crs?: any, entryOf?: (row: any) => any, title?: string, paper?: string, scale?: number|null, status?: string, date?: string, ground?: any[],
     *   backdrop?: {href: string, about: string[]}|null, text?: string, orientation?: string, viewBox?: number[]|null, grid?: boolean, view?: any}} o
     *   text the designations' size ('smaller', 'larger', else after the sheet and scale, F518 a); orientation 'portrait' or landscape;
     *   viewBox the part of the map to show instead of the plan with its surroundings, [west, south, east, north] in degrees (the
     *   plan view's map); grid false leaves out the frame's crosses and coordinates (F519 a);
     *   paper 'A3', 'A2' or 'A1' (else the smallest that holds the plan at 1:1000 or larger and its list on one sheet, else A1); scale a denominator, or the largest that fits; status the document's status (else the plan's when it is one, such as Granskningshandling);
     *   date the day it was drawn up (else the sheet says the day it was printed); ground the base map (ui/viz/map-overlays.groundOf), none when left out;
     *   groundOwn the base map in black, on a sheet of its own (viz/plan-extra);
     *   view the sheet's own instead of the one worked out here, for a sheet of several drawings (viz/sheet-cells);
     *   backdrop a background picture made for this sheet's frame (viz/plan-backdrop, from `view`), toned down under the plan and
     *   declared as no base map: its PNG as a data URL and a line per source
     *   site a site plan instead of a plan map (data/site-plan, L2): `focus` the extent in the grid to show (its scale the largest
     *   that holds it), `draw(ctx, toMm, help)` what it draws over the map, `sections` its column of {heading, lines, note} instead
     *   of the list of provisions, and `title` the rows of its title block ({text, size, bold, gap}, or a logotype {image, w, h in mm, text}); a drawing of a model (viz/model-sheets)
     *   also gives `declaration`, the lines that stand bottom left instead of the base map's, and `north`, the north arrow's turn in
     *   degrees clockwise on the sheet (the model's north is seldom straight up; false for none, as on a section), and `page` the
     *   sheet's number in its set instead of the plan map's (or what gives it for each page, from 0), and `goesOn` where its texts go on
     * @param {boolean} [count] only how many pages it takes, each as an empty text (viz/sheet-numbers)
     * @returns {{pages: string[], width: number, height: number, paper: string, scale: number, labels: string,
     *   view: {grid: number, cx: number, cy: number, scale: number, frame: {x: number, y: number, w: number, h: number}}}} pages as SVG text,
     *   width and height in mm; labels 'placed', 'crowded' (moved apart with leaders) or 'anchored' (all at their areas); view the map's
     *   frame on the paper (mm) and the grid point at its centre, for a backdrop
     */
    const build = (o, count = false) => symbols.onPaper(() => D.require('platform/turns').whole(building(o, count)));
    /**
     * The same sheet as build's, made in turns so that the page can answer meanwhile (P-1966). Between them the text's size and the paper's black
     * ink, which the symbols keep for every drawing, are as the plan view has them. @param {any} o build's @returns {Promise<any>}
     */
    async function buildAsync(o) {
      const work = building(o, false); const pace = D.require('platform/turns').pace(); let mine = symbols.getTextScale();
      for (;;) {
        const theirs = symbols.getTextScale(); let x; symbols.setTextScale(mine);
        try { x = symbols.onPaper(() => work.next()); } finally { mine = symbols.getTextScale(); symbols.setTextScale(theirs); }
        if (x.done) return x.value;
        if (pace.due()) await pace.rest();
      }
    }
    /** The work of build, resting between the parts of the drawing. @param {any} o @param {boolean} count @returns {Generator<any, any, any>} */
    function* building(o, count) {
      if (!warm) yield* warmed();
      let sheet = yield* drawSheet(o, count);
      // A list of provisions too long for the sheet chosen by the plan's size takes a larger sheet (with its own scale), as the
      // municipalities do, before it goes on to a second sheet.
      if (!PAPERS[o.paper]) {
        for (const name of ['A2', 'A1']) {
          if (sheet.pages.length === 1 || PAPERS[name].w <= PAPERS[sheet.paper].w) continue;
          sheet = yield* drawSheet(Object.assign({}, o, { paper: name }), count);
        }
      }
      return sheet;
    }
    /** One sheet's pages, its paper chosen by the plan's size unless `o.paper` names it. @param {any} o @param {boolean} count build's */
    function* drawSheet(o, count) {
      const info = o.info || {};
      const g = geometryOf(o);
      // The part of the map the plan view showed, when that is chosen, in the plan's grid; it is shown as it is, without room around.
      const box = Array.isArray(o.viewBox) && o.viewBox.length === 4 && o.viewBox.every(Number.isFinite) ? viewExtent(o.viewBox, g.grid) : null;
      const site = o.site || null;
      const ext = box || (site ? site.focus : g.ext); const room = box || site ? 1.02 : ROOM;
      const frameOf = roomOf;
      // The smallest paper that holds the plan with its surroundings at 1:1000 or larger, as the municipalities draw their plan
      // maps (a larger sheet before a smaller scale); a plan too large for that goes on A1 (the largest sheet; NS Detaljplan 4.1).
      const paperName = PAPERS[o.paper] ? String(o.paper) : site ? 'A3' : (['A3', 'A2', 'A1'].find((name) => { const f = frameOf(paperOf(name, o.orientation)); return scaleFor(ext, f.w, f.h, room) <= 1000; }) || 'A1');
      const P = paperOf(paperName, o.orientation);
      const frame = frameOf(P);
      const scale = Number(o.scale) > 0 ? Number(o.scale) : scaleFor(ext, frame.w, frame.h, room);
      const cx = (ext[0] + ext[2]) / 2; const cy = (ext[1] + ext[3]) / 2;
      /** A point of the grid on the paper (mm). */
      const toMm = (c) => [frame.x + frame.w / 2 + ((c[0] - cx) * 1000) / scale, frame.y + frame.h / 2 - ((c[1] - cy) * 1000) / scale];
      const keptText = symbols.getTextScale();
      // The designations larger on a larger sheet, as on the municipalities' plan maps, but no larger than the areas allow at a
      // smaller scale, and a step smaller or larger when chosen (F518 a).
      const text = symbols.setTextScale(textSize(paperName, scale, o.text));
      try {
        const page1 = svgContext.create({ idPrefix: 'ps1', lettering: o.drawing && o.drawing.look });
        const ground = shownOf(groundOf(o.ground, g.grid), frame, toMm);
        // What the map shows, for the PDF's structure (toPdf); a sheet whose caller gives no words for its drawing has none.
        const alt = site ? str(site.alt) : t('plan.sheet.alt', { scale: grouped(scale), n: g.areas.filter((a) => a.kind === 'use').length });
        // A sheet whose drawing is text (viz/schedule-sheet) names its parts itself, with the helper it is given.
        const own = Boolean(site && site.structured);
        page1.tags = Boolean(alt) || own; const tags = !page1.tags ? '' : site ? 'title' : '1';
        // Only a PNG made by viz/plan-backdrop is taken as the background picture; anything else is neither drawn nor named.
        const backdrop = o.backdrop && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(String(o.backdrop.href)) ? o.backdrop : null;
        const inks = o.groundOwn ? GROUND_OWN : GROUND;
        const map = function* () {
          const labels = drawMap(page1, g, frame, toMm, ground, backdrop, inks);
          yield;
          if (own) site.draw(page1, toMm, { PT, SIZE, LINE_THIN, font, frame, tagged });
          else if (site && typeof site.draw === 'function') {
            const clipId = page1.uid('clip');
            page1.raw(`<defs><clipPath id="${clipId}"><rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}"/></clipPath></defs><g clip-path="url(#${clipId})">`);
            // A drawing that takes time has its work beside it (`draw.work`), which rests.
            const h = { PT, SIZE, LINE_THIN, font, frame }; if (site.draw.work) yield* site.draw.work(page1, toMm, h); else site.draw(page1, toMm, h);
            page1.raw('</g>');
          }
          drawFrame(page1, frame, scale, toMm, cx, cy, o.grid !== false);
          return labels;
        };
        const declaration = () => drawDeclaration(page1, frame, info, g.grid, ground, backdrop, site && Array.isArray(site.declaration) ? site.declaration : null, inks, (site && site.shows) || '');
        const col = { x: P.w - P.right - P.column, y: P.top, w: P.column, h: P.h - P.top - P.bottom };
        const titleH = drawTitle(null, col, o, info, paperName, scale, 1, 1);
        yield; const items = site ? siteFlow(site.sections || [], col.w) : flowOf(legend.sections({ rows: o.rows || [], info, entryOf: o.entryOf }), col.w);
        const room1 = col.h - titleH - 6;
        const [first, rest] = split(items, room1 - 12);
        // The rest of the list in columns across further sheets, each with the title block bottom right.
        const more = [];
        let left = rest;
        while (left.length) {
          const columns = [];
          for (let x = P.left; left.length && x + col.w <= P.w - P.right + 0.1; x += col.w + P.gap) {
            const room = x + col.w > col.x - P.gap ? col.h - titleH - 6 : col.h;
            const [here, after] = split(left, room);
            // A piece taller than a column goes alone, so the list always moves on.
            columns.push({ x, items: here.length ? here : left.slice(0, 1) });
            left = here.length ? after : left.slice(1);
          }
          more.push(columns);
        }
        const pages = 1 + more.length;
        if (count) return /** @type {any} */ ({ pages: Array(pages).fill(''), paper: paperName });
        // In the order it is read: what the sheet is, the map, how to read it, and the provisions.
        yield; page1.save(); drawTitle(page1, col, o, info, paperName, scale, 1, pages); page1.restore();
        let labels = '';
        if (own) labels = yield* map(); else yield* taggedWork(page1, 'Figure', function* () { labels = yield* map(); }, { alt, box: [frame.x, frame.y, frame.w, frame.h].join(' ') });
        yield; declaration();
        drawList(page1, col.x, col.y, first, rest.length ? (site && str(site.goesOn)) || t(site ? 'plan.sheet.continued.site' : 'plan.sheet.continued') : '');
        yield; const out = [wrapSvg(page1, P, tags)];
        for (const [k, columns] of more.entries()) {
          yield; const page = svgContext.create({ idPrefix: 'ps' + (k + 2), lettering: o.drawing && o.drawing.look });
          page.tags = page1.tags;
          for (const c of columns) drawList(page, c.x, P.top, c.items, '');
          // The title block is said once.
          page.tags = false;
          drawTitle(page, col, o, info, paperName, scale, k + 2, pages);
          out.push(wrapSvg(page, P, tags));
        }
        return { pages: out, width: P.w, height: P.h, paper: paperName, scale, labels, text, orientation: o.orientation === 'portrait' ? 'portrait' : 'landscape', view: o.view || { grid: g.grid, cx, cy, scale, frame } };
      } finally { symbols.setTextScale(keptText); }
    }
    /**
     * A plan's map as a picture of a given size, drawn as on the sheet: the uses' colours, the patterns, the boundaries, the symbols
     * and the designations, with a scale bar and a north arrow (PLAN 26 g). For a map view of a detailed plan in Visualisera's
     * export, the documents and published pages. With `list` the list of provisions stands to the right of the map (from
     * LIST_FROM pixels wide), and the picture grows taller when the list needs it.
     * @param {{rows: any[], info?: any, crs?: any, entryOf?: (row: any) => any}} o
     * @param {{width: number, height: number, list?: boolean, idPrefix?: string, extent?: number[]}} size in CSS pixels; `extent` the part to draw, in the plan's grid
     * @returns {{svg: string, width: number, height: number, scale: number, mm: {width: number, height: number}}} the SVG and its
     *   size in CSS pixels and in millimetres
     */
    function picture(o, size) {
      const g = geometryOf(o);
      const info = o.info || {};
      const W = Math.max(50, Number(size.width) || 800) * PX; const H0 = Math.max(40, Number(size.height) || 480) * PX;
      const listW = size.list && W / PX >= LIST_FROM ? Math.min(95, W * 0.36) : 0;
      const items = listW ? flowOf(legend.sections({ rows: o.rows || [], info, entryOf: o.entryOf }), listW - 4) : [];
      const H = Math.max(H0, items.reduce((s, it) => s + it.h, 0) + 8);
      const frame = { x: 0, y: 0, w: W - listW, h: H0 };
      const ext = size.extent || g.ext; const room = size.extent ? 1 : 1.08; const least = size.extent ? 1e-6 : 1;
      const ew = Math.max(least, ext[2] - ext[0]) * room; const eh = Math.max(least, ext[3] - ext[1]) * room;
      const scale = Math.max((ew * 1000) / frame.w, (eh * 1000) / frame.h);
      const cx = (ext[0] + ext[2]) / 2; const cy = (ext[1] + ext[3]) / 2;
      const toMm = (c) => [frame.x + frame.w / 2 + ((c[0] - cx) * 1000) / scale, frame.y + frame.h / 2 - ((c[1] - cy) * 1000) / scale];
      const keptText = symbols.getTextScale();
      symbols.setTextScale(1);
      try {
        return symbols.onPaper(() => {
          const ctx = svgContext.create({ idPrefix: String(size.idPrefix || 'pv').replace(/[^\w-]/g, '') });
          drawMap(ctx, g, frame, toMm, [], null);
          // What Mät had drawn when the map was saved (viz/map-measures), from degrees.
          if (size.over) ctx.raw(size.over((ll) => toMm(geo.fromWgs84(ll[0], ll[1], g.grid) || [0, 0])));
          // The scale bar and the north arrow where they fit (not on a thumbnail).
          const bar = Math.min(50, frame.w * 0.4);
          if (bar >= 20) {
            ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(frame.x + 2, frame.y + frame.h - 11, bar + 12, 9);
            scaleBar(ctx, frame.x + 4, frame.y + frame.h - 9, scale, bar);
            northArrow(ctx, frame.x + frame.w - 8, frame.y + 3);
          }
          ctx.lineWidth = LINE_THIN; ctx.strokeStyle = '#000000'; ctx.setLineDash([]); ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);
          if (listW) drawList(ctx, frame.w + 4, 4, items, '');
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${round(W / PX)}" height="${round(H / PX)}" viewBox="0 0 ${round(W)} ${round(H)}" font-family="${planFont.family().replace(/"/g, "'")}"><rect x="0" y="0" width="${round(W)}" height="${round(H)}" fill="#ffffff"/>${ctx.toSvg()}</svg>`;
          return { svg, width: round(W / PX), height: round(H / PX), scale, mm: { width: round(W), height: round(H) } };
        });
      } finally { symbols.setTextScale(keptText); }
    }
    /**
     * Draw what is one element of the PDF's structure as one group, which names it (toPdf reads the groups, viz/pdf-tags has the
     * elements); on a page without `tags` it is only drawn.
     * @param {any} ctx @param {string} tag @param {() => void} draw @param {Record<string, string|number|undefined>} [more] `alt` its text for who
     *   does not see it, `box` its place, `row` a cell's row in its table, `name` a heading's text as a bookmark
     */
    const tagged = (ctx, tag, draw, more = {}) => D.require('platform/turns').whole(taggedWork(ctx, tag, function* () { draw(); }, more));
    /** The same with what is drawn as work that rests. */
    function* taggedWork(ctx, tag, work, more) {
      if (!ctx.tags) { yield* work(); return; }
      const esc = D.require('platform/text').escapeHtml;
      ctx.raw(`<g data-tag="${tag}"${Object.entries(more).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => ` data-${k}="${esc(String(v))}"`).join('')}>`);
      yield* work();
      ctx.raw('</g>');
    }
    /** Lines ({first, last, tag}) drawn as the elements they belong to: one per text, however many lines it was broken into. */
    function taggedLines(ctx, rows, draw) {
      for (let i = 0; i < rows.length; i++) {
        const from = i; if (rows[i].tag) while (!rows[i].last) i++;
        const all = rows.slice(from, i + 1);
        if (rows[from].tag) tagged(ctx, rows[from].tag, () => all.forEach(draw), { name: rows[from].name }); else all.forEach(draw);
      }
    }
    /** A page as an SVG document in millimetres; `tags` when its groups name the PDF's structure: '1', or 'title' with only its title a bookmark. */
    function wrapSvg(ctx, P, tags = '') {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${P.w}mm" height="${P.h}mm" viewBox="0 0 ${P.w} ${P.h}"${tags ? ` data-tagged="${tags}"` : ''} font-family="${planFont.family().replace(/"/g, "'")}"><rect x="0" y="0" width="${P.w}" height="${P.h}" fill="#ffffff"/>${ctx.toSvg()}</svg>`;
    }

    // ---- the map ----------------------------------------------------------------------------------------------------------
    /**
     * The plan in its frame: the background picture, the uses' colours, the base map, the patterns, the boundaries, the symbols
     * and the designations.
     */
    function drawMap(ctx, g, frame, toMm, ground, backdrop, inks = GROUND) {
      const clipId = ctx.uid('clip');
      ctx.raw(`<defs><clipPath id="${clipId}"><rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}"/></clipPath></defs>`);
      ctx.raw(`<g clip-path="url(#${clipId})">`);
      // A background picture lies under everything, already toned down.
      if (backdrop) {
        ctx.raw(`<image x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}" preserveAspectRatio="none" href="${backdrop.href}"/>`);
      }
      const ring = (r) => { const a = r.map(toMm); ctx.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) ctx.lineTo(a[i][0], a[i][1]); ctx.closePath(); };
      const fillArea = (a, paint) => { ctx.beginPath(); for (const r of a.rings) ring(r); ctx.fillStyle = paint; ctx.fill(); };
      for (const a of g.areas) if (a.kind === 'use') fillArea(a, plan.fillOf(a.row));
      drawGround(ctx, ground, frame, toMm, inks);
      for (const a of g.areas) if ((a.kind === 'prop' || a.kind === 'sec') && a.symbol) { const pat = symbols.pattern(ctx, a.symbol, PT); if (pat) fillArea(a, pat); }
      const bounds = pg.boundaries(g.areas);
      for (const type of pg.LINE_ORDER.slice().reverse()) for (const c of bounds.chains) if (c.type === type) symbols.LINE[type].draw(ctx, c.coords.map(toMm), PT);
      for (const l of g.lines) {
        const coords = l.coords.map(toMm);
        if (l.kind === 'point') {
          if (symbols.SYMBOLS[l.symbol]) symbols.SYMBOLS[l.symbol].draw(ctx, coords, PT, l.height || '');
          else { ctx.beginPath(); ctx.arc(coords[0][0], coords[0][1], 3 * PT, 0, Math.PI * 2); ctx.fillStyle = symbols.ink(); ctx.fill(); }
        } else (symbols.SYMBOLS[l.symbol] || symbols.PLAIN_LINE).draw(ctx, coords, PT);
      }
      // The designations, placed as in the plan view, in points on the sheet; a sheet always shows them all.
      const view = { w: frame.w / PT, h: frame.h / PT };
      const toPt = (c) => { const m = toMm(c); return [(m[0] - frame.x) / PT, (m[1] - frame.y) / PT]; };
      const cands = placer.candidates(pg.labelBlocks(g.areas), toPt, view);
      // On paper no block may cover another (the view tolerates a little, sized with A− and A+); only when they cannot all be
      // placed apart do they overlap a little, with leaders.
      let res = placer.place(cands, view, { tol: 0 });
      let how = 'placed';
      if (!res.ok) res = placer.place(cands, view, { maxFill: 10, maxLeaderShare: 1, minArea: 0, maxDist: 400, tol: 0 });
      if (!res.ok) { res = placer.place(cands, view, { maxFill: 10, maxLeaderShare: 1, minArea: 0, maxDist: 400, tol: 0.5 }); how = 'crowded'; }
      /** A point of the placement (pt in the frame) on the paper (mm). */
      const at = (x, y) => [frame.x + x * PT, frame.y + y * PT];
      if (res.ok) {
        for (const p of res.placed) if (p.leader) symbols.drawLeader(ctx, p.leader.map((q) => at(q[0], q[1])), PT);
        for (const p of res.placed) { const c = at((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2); symbols.drawBlock(ctx, c[0], c[1], PT, p.c.block, 0, Boolean(p.leader)); }
      } else {
        how = 'anchored';
        for (const c of cands) { const q = at(c.anchor[0], c.anchor[1]); symbols.drawBlock(ctx, q[0], q[1], PT, c.block); }
      }
      ctx.raw('</g>');
      return how;
    }
    /** The frame with the grid's values along it and crosses inside (HMK – Kartografi 3.4.2); only the frame without `marks` (F519 a). */
    function drawFrame(ctx, frame, scale, toMm, cx, cy, marks = true) {
      const step = nice(scale / 10);
      const halfW = (frame.w / 2) * scale / 1000; const halfH = (frame.h / 2) * scale / 1000;
      const e0 = cx - halfW; const e1 = cx + halfW; const n0 = cy - halfH; const n1 = cy + halfH;
      ctx.setLineDash([]); ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.lineWidth = LINE_FRAME; ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);
      if (!marks) return;
      ctx.font = `${SIZE.frame * PT}px ${planFont.family()}`;
      ctx.lineWidth = LINE_THIN;
      const arm = 2.5;
      for (let e = Math.ceil(e0 / step) * step; e <= e1; e += step) {
        const x = toMm([e, cy])[0];
        if (x - frame.x < 8 || frame.x + frame.w - x < 8) continue;
        tick(ctx, x, frame.y, x, frame.y + arm); tick(ctx, x, frame.y + frame.h, x, frame.y + frame.h - arm);
        ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('E ' + grouped(e), x, frame.y + arm + 0.5);
        ctx.textBaseline = 'bottom'; ctx.fillText('E ' + grouped(e), x, frame.y + frame.h - arm - 0.5);
        for (let n = Math.ceil(n0 / step) * step; n <= n1; n += step) {
          const y = toMm([cx, n])[1];
          if (y - frame.y < 8 || frame.y + frame.h - y < 8) continue;
          tick(ctx, x - arm, y, x + arm, y); tick(ctx, x, y - arm, x, y + arm);
        }
      }
      for (let n = Math.ceil(n0 / step) * step; n <= n1; n += step) {
        const y = toMm([cx, n])[1];
        if (y - frame.y < 8 || frame.y + frame.h - y < 8) continue;
        tick(ctx, frame.x, y, frame.x + arm, y); tick(ctx, frame.x + frame.w, y, frame.x + frame.w - arm, y);
        ctx.save(); ctx.translate(frame.x + arm + 0.5, y); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('N ' + grouped(n), 0, 0); ctx.restore();
        ctx.save(); ctx.translate(frame.x + frame.w - arm - 0.5, y); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('N ' + grouped(n), 0, 0); ctx.restore();
      }
    }
    function tick(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    /**
     * The map's declaration bottom left in the frame: the base map with its sources and dates, the coordinate and height systems,
     * and *Grundkartans beteckningar* when there is a base map.
     */
    function drawDeclaration(ctx, frame, info, grid, ground, backdrop, own = null, inks = GROUND, without = '') {
      if (own && !own.length) return;
      const w = 72; const lh = SIZE.body * PT * 1.35; const indent = 10;
      const rows = [];
      const add = (text, bold = false, left = 0, swatch = null) => wrap(text, SIZE.body, w - 4 - left, bold).forEach((l, i, all) => rows.push({ text: l, bold, left, swatch: i ? null : swatch, h: lh, tag: i ? '' : 'P', last: i === all.length - 1 }));
      // A drawing of a model has no base map: its own lines (the coordinates, the north and the cut) stand here instead.
      if (own) own.forEach((line, i) => add(String(line), i === 0));
      else {
        add(t('plan.sheet.base'), true);
        if (!ground.length) add(without || t('plan.sheet.base.none'));
        for (const d of ground) { const about = [d.source, d.date].filter(Boolean).join(', '); add(d.name + (about ? ` (${about})` : '')); }
        add(t('plan.sheet.crs', { crs: geo.crsLabel(grid) || 'EPSG:' + grid }));
        if (info.hojdsystem || !abroad(info)) add(t('plan.sheet.heights', { h: geo.heightLabel(info.hojdsystem) || 'RH 2000' }));
        // A background picture is no base map (HMK): it is named as such, with its sources.
        if (backdrop && backdrop.about && backdrop.about.length) {
          rows.push({ h: 1.5 });
          add(t('plan.sheet.backdrop'), true);
          for (const line of backdrop.about) add(String(line));
        }
        const keys = groundKeys(ground);
        if (keys.length) {
          rows.push({ h: 1.5 });
          add(t('plan.sheet.base.legend'), true);
          for (const k of keys) add(k.label, false, indent, k);
        }
      }
      const h = rows.reduce((sum, r) => sum + r.h, 0) + 3;
      const x = frame.x + 3; const y = frame.y + frame.h - 3 - h;
      ctx.setLineDash([]); ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h);
      ctx.lineWidth = LINE_THIN; ctx.strokeStyle = '#000000'; ctx.strokeRect(x, y, w, h);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      let yy = y + 1.5; let at = yy;
      for (const r of rows) { if (r.swatch) groundSwatch(ctx, r.swatch, x + 2, at + r.h / 2, indent - 2.5, inks); at += r.h; }
      taggedLines(ctx, rows, (r) => {
        if (r.text) { ctx.fillStyle = '#000000'; ctx.font = font(SIZE.body, r.bold); ctx.fillText(r.text, x + 2 + r.left, yy + 0.78 * r.h); }
        yy += r.h;
      });
    }

    // ---- the base map -----------------------------------------------------------------------------------------------------
    /**
     * The base map in the plan's grid: its datasets with their layers and their shapes in metres ({type: 'area'|'line'|'point',
     * parts, label}); a feature the grid cannot hold is left out. @param {any[]|undefined} given @param {number} grid
     */
    function groundOf(given, grid) {
      const project = (p) => geo.fromWgs84(p[0], p[1], grid);
      const line = (cs) => { const out = (cs || []).map(project); return out.every(Boolean) && out.length > 1 ? out : null; };
      const shapes = (g, label, out) => {
        if (!g || !g.type) return;
        const c = g.coordinates;
        if (g.type === 'GeometryCollection') { for (const x of g.geometries || []) shapes(x, label, out); return; }
        if (g.type === 'Point') { const p = project(c); if (p) out.push({ type: 'point', parts: [[p]], label }); return; }
        if (g.type === 'MultiPoint') { for (const q of c || []) { const p = project(q); if (p) out.push({ type: 'point', parts: [[p]], label }); } return; }
        if (g.type === 'LineString') { const l = line(c); if (l) out.push({ type: 'line', parts: [l], label: '' }); return; }
        if (g.type === 'MultiLineString') { const parts = (c || []).map(line).filter(Boolean); if (parts.length) out.push({ type: 'line', parts, label: '' }); return; }
        if (g.type === 'Polygon') { const parts = (c || []).map(line).filter(Boolean); if (parts.length) out.push({ type: 'area', parts, label }); return; }
        if (g.type === 'MultiPolygon') for (const poly of c || []) { const parts = (poly || []).map(line).filter(Boolean); if (parts.length) out.push({ type: 'area', parts, label }); }
      };
      return (Array.isArray(given) ? given : []).map((d) => ({
        name: str(d.name), source: str(d.source), date: str(d.date),
        layers: (d.layers || []).map((l) => {
          const out = [];
          for (const f of l.features || []) shapes(f.g, str(f.label).trim(), out);
          return { label: str(l.label), kind: GROUND[l.kind] && l.kind !== 'text' ? l.kind : 'other', mark: str(l.mark), shapes: out };
        }).filter((l) => l.shapes.length),
      })).filter((d) => d.layers.length);
    }
    /** Whether points in mm reach the frame. */
    function reaches(pts, frame) {
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      return x1 >= frame.x && x0 <= frame.x + frame.w && y1 >= frame.y && y0 <= frame.y + frame.h;
    }
    /** Whether a shape of the base map, its parts in mm, is seen in the frame. */
    function seen(sh, parts, frame) {
      if (!reaches(parts.flat(), frame)) return false;
      const x0 = frame.x; const y0 = frame.y; const x1 = x0 + frame.w; const y1 = y0 + frame.h;
      if (sh.type === 'point') return true;
      // Liang–Barsky: some part of a segment lies in the frame. Only an area's edges and its designation are drawn, so one with neither here is not seen.
      const crosses = (a, b) => { let lo = 0; let hi = 1; for (const [p, q] of [[a[0] - b[0], a[0] - x0], [b[0] - a[0], x1 - a[0]], [a[1] - b[1], a[1] - y0], [b[1] - a[1], y1 - a[1]]]) { if (!p) { if (q < 0) return false; } else if (p < 0) lo = Math.max(lo, q / p); else hi = Math.min(hi, q / p); } return lo <= hi; };
      return parts.some((p) => p.some((c, i) => (i + 1 < p.length || sh.type === 'area') && crosses(c, p[(i + 1) % p.length]))) || (sh.type === 'area' && !!sh.label && reaches([pg.pole(parts, 0.5)], frame));
    }
    /** The base map's parts that are seen on the sheet, so that the legend and the sources name nothing that is not on it (J160). */
    const shownOf = (ground, frame, toMm) => ground.map((d) => Object.assign({}, d, { layers: d.layers.map((l) => Object.assign({}, l, { shapes: l.shapes.filter((sh) => seen(sh, sh.parts.map((p) => p.map(toMm)), frame)) })).filter((l) => l.shapes.length) })).filter((d) => d.layers.length);
    /** The base map in grey under the plan's lines, the faintest first, and the designations of its areas and points. */
    function drawGround(ctx, ground, frame, toMm, inks) {
      if (!ground.length) return;
      const texts = [];
      ctx.setLineDash([]);
      for (const kind of ['other', 'property', 'building']) {
        const st = inks[kind];
        ctx.strokeStyle = st.ink; ctx.fillStyle = st.ink; ctx.lineWidth = st.width; ctx.lineJoin = 'round';
        for (const d of ground) for (const l of d.layers) {
          if (l.kind !== kind) continue;
          for (const sh of l.shapes) {
            const parts = sh.parts.map((p) => p.map(toMm));
            if (!reaches(parts.flat(), frame)) continue;
            if (sh.type === 'point') { const q = parts[0][0]; ctx.beginPath(); ctx.arc(q[0], q[1], 0.35, 0, Math.PI * 2); ctx.fill(); if (sh.label) texts.push({ text: sh.label, x: q[0] + 0.8, y: q[1], align: 'left' }); continue; }
            ctx.beginPath();
            for (const p of parts) { ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); if (sh.type === 'area') ctx.closePath(); }
            ctx.stroke();
            if (sh.type === 'area' && sh.label) { const c = pg.pole(parts, 0.5); texts.push({ text: sh.label, x: c[0], y: c[1], align: 'center' }); }
          }
        }
      }
      ctx.fillStyle = inks.text.ink; ctx.font = font(inks.text.size); ctx.textBaseline = 'middle';
      for (const x of texts) { ctx.textAlign = x.align; ctx.fillText(x.text, x.x, x.y); }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'miter';
    }
    /** The base map's symbols for its legend: one per kind, shape and name, at most GROUND_KEYS. */
    function groundKeys(ground) {
      const seen = new Map();
      for (const d of ground) for (const l of d.layers) {
        const type = l.shapes[0].type;
        const key = [l.kind, type, l.label].join('|');
        if (!seen.has(key)) seen.set(key, { kind: l.kind, type, label: l.label });
      }
      return Array.from(seen.values()).slice(0, GROUND_KEYS);
    }
    /** A base map symbol `w` mm wide from x, centred on y. */
    function groundSwatch(ctx, k, x, y, w, inks) {
      const st = inks[k.kind];
      ctx.setLineDash([]); ctx.strokeStyle = st.ink; ctx.fillStyle = st.ink; ctx.lineWidth = st.width;
      ctx.beginPath();
      if (k.type === 'point') { ctx.arc(x + w / 2, y, 0.35, 0, Math.PI * 2); ctx.fill(); return; }
      if (k.type === 'area' && k.kind !== 'property') { ctx.strokeRect(x + 1, y - 1.3, w - 2, 2.6); return; }
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke();
    }

    // ---- the list of provisions -----------------------------------------------------------------------------------------
    /**
     * The list as a flow of pieces with their heights in mm: headings, categories, the lead and the provisions with their swatches.
     * @param {ReturnType<typeof legend.sections>} model @param {number} width
     */
    function flowOf(model, width) {
      const out = [];
      const lh = (size) => size * PT * 1.3;
      const text = (s, size, opts = {}) => { const lines = wrap(s, size, width - (opts.indent || 0), opts.bold, opts.italic); out.push({ kind: 'text', tag: opts.tag || 'P', name: opts.name, lines, size, bold: !!opts.bold, italic: !!opts.italic, indent: opts.indent || 0, h: lines.length * lh(size) + (opts.after || 0), keep: !!opts.keep }); };
      const title = model.title || t('plan.provisions');
      text(upper(title), SIZE.name, { bold: true, after: 1.5, keep: true, tag: 'H2', name: title });
      if (!model.title) text(t('plan.provisions.lead') + (model.unmarked ? ' ' + t('plan.provisions.lead.all') : ''), SIZE.body, { after: 2 });
      const item = (it) => {
        const sw = it.swatch ? symbols.swatchOf(it.swatch) : null;
        const swW = sw ? sw.w * SWATCH * PT : 0; const swH = sw ? sw.h * SWATCH * PT : 0;
        const indent = 22;
        let s = it.text;
        if (it.note) s += ' ' + it.note;
        if (it.value) s += ' ' + it.value;
        if (it.part) s += ` (${t('plan.dp.applies.part', { uses: it.part })})`;
        const lines = wrap(s, SIZE.body, width - indent);
        out.push({ kind: 'item', alt: markOf(it.swatch), sw, swW, swH, lines, indent, h: Math.max(swH, lines.length * lh(SIZE.body)) + 1.6 });
      };
      let heading = '';
      for (const part of model.parts) {
        // The uses' forms share one heading (Användning av mark och vatten), each form below it in italics.
        const own = part.heading || t(part.headingKey); const below = part.subKey ? t(part.subKey) : part.sub || '';
        if (own !== heading) text(upper(own), SIZE.head, { bold: true, after: 1, keep: true, tag: 'H3', name: own });
        heading = own;
        if (below) text(below, SIZE.body, { italic: true, after: 0.6, keep: true, tag: 'H4' });
        for (const it of part.items || []) item(it);
        for (const grp of part.groups || []) { text(grp.category, SIZE.body, { italic: true, after: 0.6, keep: true, tag: 'H4' }); for (const it of grp.items) item(it); }
        if (part.text) text(part.text, SIZE.body);
        out.push({ kind: 'gap', h: 2.5 });
      }
      return out;
    }
    /** A swatch in words: the designation (with its height) that it shows, else what kind of mark it is. @param {any} s */
    function markOf(s) {
      if (!s) return '';
      const b = s.block || {};
      return [s.code, b.big, ...(b.rows || []), b.height || s.height].filter(Boolean).map(String).join(' ') || (['line', 'pattern', 'use'].includes(s.kind) ? t('plan.sheet.mark.' + s.kind) : t('plan.sheet.mark.symbol'));
    }
    /** The place of a sign in a site plan's column (mm), and how far in its words stand. */
    const SIGN = { w: 14, h: 5, indent: 17 };
    /**
     * A site plan's column as a flow of pieces: per section its heading, its lines, its signs with what they mean (`items`: {draw(ctx, w, h, help), alt, text}),
     * its table (`table`: {head, rows, widths as shares}) and its note in italics. @param {any[]} sections @param {number} width
     */
    function siteFlow(sections, width) {
      const out = [];
      const lh = (size) => size * PT * 1.3;
      const text = (s, size, opts = {}) => { const lines = wrap(s, size, width, opts.bold, opts.italic); out.push({ kind: 'text', tag: opts.tag || 'P', lines, size, bold: !!opts.bold, italic: !!opts.italic, indent: 0, h: lines.length * lh(size) + (opts.after || 0), keep: !!opts.keep }); };
      for (const s of sections) {
        text(upper(str(s.heading)), SIZE.head, { bold: true, after: 1, keep: true, tag: 'H2' });
        // A legend: each line with its colour before it (viz/room-colours).
        (s.lines || []).forEach((line, i) => {
          const swatch = s.swatches && s.swatches[i] ? { kind: 'use', fill: s.swatches[i] } : null;
          if (!swatch) { text(str(line), SIZE.body, { after: 0.4 }); return; }
          const sw = symbols.swatchOf(swatch); const swW = sw.w * SWATCH * PT; const swH = sw.h * SWATCH * PT; const indent = swW + 2;
          const lines = wrap(str(line), SIZE.body, width - indent);
          out.push({ kind: 'item', alt: markOf(swatch), sw, swW, swH, lines, indent, h: Math.max(swH, lines.length * lh(SIZE.body)) + 1 });
        });
        for (const it of s.items || []) { const lines = wrap(str(it.text), SIZE.body, width - SIGN.indent); out.push({ kind: 'item', alt: str(it.alt), draw: it.draw, swH: SIGN.h, lines, indent: SIGN.indent, h: Math.max(SIGN.h, lines.length * lh(SIZE.body)) + 0.8 }); }
        if (s.table) [s.table.head, ...s.table.rows].forEach((row, i) => {
          const widths = s.table.widths.map((share) => share * width);
          const cells = row.map((cell, k) => ({ lines: wrap(str(cell), SIZE.body, widths[k] - 1.5, !i), x: widths.slice(0, k).reduce((a, b) => a + b, 0) }));
          out.push({ kind: 'row', row: i, cells, width, keep: !i, h: Math.max(...cells.map((c) => c.lines.length)) * lh(SIZE.body) + 0.8 });
        });
        if (s.note) text(str(s.note), SIZE.small, { italic: true });
        out.push({ kind: 'gap', h: 2.5 });
      }
      return out;
    }
    /** The pieces that fit in `room` mm, and the rest; a heading is never left alone at the bottom. */
    function split(items, room) {
      let used = 0; let i = 0;
      for (; i < items.length; i++) { if (used + items[i].h > room) break; used += items[i].h; }
      while (i > 0 && i < items.length && items[i - 1].keep) i--;
      return [items.slice(0, i), items.slice(i)];
    }
    /** Write the pieces from x, y down, and `note` after them. */
    function drawList(ctx, x, y, items, note) {
      let yy = y;
      ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.setLineDash([]);
      for (const it of items) {
        if (it.kind === 'text') {
          ctx.font = font(it.size, it.bold, it.italic);
          const top = yy; tagged(ctx, it.tag, () => it.lines.forEach((l, i) => ctx.fillText(l, x + it.indent, top + (i + 0.8) * it.size * PT * 1.3)), { name: it.name });
        } else if (it.kind === 'item') {
          if (it.sw || it.draw) {
            ctx.save(); ctx.translate(x, yy);
            tagged(ctx, 'Lbl', () => (it.draw ? it.draw(ctx, SIGN.w, SIGN.h, { SIZE, LINE_THIN, font }) : symbols.paintSwatch(it.sw, ctx, SWATCH * PT)), { alt: it.alt });
            ctx.restore();
          }
          ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = font(SIZE.body);
          const top = yy + Math.max(0, (it.swH - it.lines.length * SIZE.body * PT * 1.3) / 2);
          tagged(ctx, 'LBody', () => it.lines.forEach((l, i) => ctx.fillText(l, x + it.indent, top + (i + 0.8) * SIZE.body * PT * 1.3)));
        } else if (it.kind === 'row') {
          const top = yy; ctx.font = font(SIZE.body, !it.row);
          if (it.row) { ctx.setLineDash([]); ctx.lineWidth = LINE_THIN; ctx.strokeStyle = '#000000'; tick(ctx, x, top, x + it.width, top); }
          for (const c of it.cells) tagged(ctx, it.row ? 'TD' : 'TH', () => c.lines.forEach((l, i) => ctx.fillText(l, x + c.x, top + (i + 0.8) * SIZE.body * PT * 1.3 + 0.2)), { row: it.row });
        }
        yy += it.h;
      }
      if (note) { ctx.font = font(SIZE.body, false, true); ctx.fillText(note, x, yy + 3); }
    }

    // ---- the title block, the scale and the north arrow -------------------------------------------------------------------
    /**
     * The title block at the column's foot, with the scale bar and the north arrow above it; returns its height (mm). Measures
     * only when `ctx` is null.
     */
    function drawTitle(ctx, col, o, info, paperName, scale, page, pages) {
      const rows = [];
      const lh = (size) => size * PT * 1.35;
      const add = (text, size = SIZE.body, bold = false, gapAfter = 0, tag = size === SIZE.name ? 'H1' : 'P') => { wrap(text, size, col.w - 4, bold).forEach((l, i, all) => rows.push({ text: l, size, bold, h: lh(size), tag: i ? '' : tag, name: tag === 'H1' ? (o.site && str(o.label)) || text : undefined, last: i === all.length - 1 })); if (gapAfter) rows.push({ gap: gapAfter, h: gapAfter }); };
      // The document's status (Samrådshandling, Granskningshandling, Antagandehandling) heads the block; a plan's legal status
      // (laga kraft, antagen) is no document status and stands only in the table of decisions, as on the municipalities' maps.
      // A site plan's own rows (data/site-plan); a plan map's below.
      if (o.site) for (const r of o.site.title || []) if (r.qr) rows.push({ qr: r.qr, text: str(r.text), h: QR_SIDE + 2 }); else if (r.image) { if (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(str(r.image))) rows.push({ image: r.image, w: Math.min(Number(r.w) || 0, col.w - 4), text: str(r.text), at: Number(r.h) || 0, h: (Number(r.h) || 0) + 1 + (Number(r.gap) || 0) }); } else add(str(r.text), SIZE[r.size] || SIZE.body, Boolean(r.bold), Number(r.gap) || 0, r.tag);
      const status = o.site ? '' : str(o.status || (/handling$/i.test(str(info.status).trim()) ? info.status : '')).trim();
      if (status) add(upper(status), SIZE.status, true, 1);
      if (!o.site) {
        // A name that already says "Detaljplan för" (as some municipalities' data do) is not given it twice.
        add(t('plan.sheet.plan', { name: str(o.title || info.namn || info.beteckning).replace(/^\s*detaljplan\s+för\s+/i, '') }), SIZE.name, true, 1);
        if (info.kommun || info.kommunkod) add(`${t('plan.field.kommun')}: ${Array.from(new Set([info.kommun, info.kommunkod].filter(Boolean).map(String))).join(' ')}`);
        add(`${t('plan.field.diarienummer')}: ${str(info.diarienummer) || '…'}`);
        // The day the map was drawn up when it is given; a plan fetched or opened is not drawn up today, only printed.
        add(o.date ? t('plan.sheet.made', { date: o.date }) : t('plan.sheet.printed', { date: i18n.formatDate() }), SIZE.body, false, 1.5);
        // The steps, the papers and the law of a Swedish plan are not another country's: such a plan has its two days and the papers it names.
        const steps = abroad(info) ? [['antagande', info.datumAntagande], ['force', info.datumLagakraft]].filter(([, v]) => v) : [['samrad', ''], ['granskning', ''], ['godkannande', ''], ['antagande', info.datumAntagande], ['lagakraft', info.datumLagakraft]];
        if (steps.length) rows.push({ table: steps.map(([k, v]) => [t('plan.sheet.step.' + k), str(v)]), h: (steps.length + 1) * lh(SIZE.body) + 1.5 });
        const docs = Array.isArray(info.handlingar) && info.handlingar.length ? info.handlingar.map((d) => str(d.namn)).filter(Boolean) : abroad(info) ? [] : [t('plan.sheet.doc.plankarta'), t('plan.sheet.doc.planbeskrivning')];
        if (docs.length) add(`${t('plan.sheet.belongs')}: ${docs.join(', ')}`, SIZE.body, false, 1);
        if (!abroad(info)) add(t('plan.sheet.law'), SIZE.small);
        if (o.digitised) add(D.require('data/plan-exchange').DIGITISED, SIZE.small);
        if (!abroad(info)) add(`${t('plan.sheet.archive')}: …`, SIZE.small, false, 1);
      }
      add(o.site && o.site.page ? str(typeof o.site.page === 'function' ? o.site.page(page - 1, pages) : o.site.page) : t('plan.sheet.page', { n: page, of: pages }), SIZE.head, true);
      const boxH = rows.reduce((s, r) => s + r.h, 0) + 4;
      // A table on a sheet (viz/schedule-sheet) has no scale and no north (`scale` false).
      const scaled = !(o.site && o.site.scale === false);
      const scaleH = scaled ? 22 : 0;
      const total = boxH + scaleH;
      if (!ctx) return total;
      const y0 = col.y + col.h - boxH;
      ctx.setLineDash([]); ctx.lineWidth = LINE_FRAME; ctx.strokeStyle = '#000000'; ctx.strokeRect(col.x, y0, col.w, boxH);
      ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      let y = y0 + 2;
      taggedLines(ctx, rows, (r) => {
        if (r.table) {
          ctx.font = font(SIZE.body, true);
          const c2 = col.x + col.w * 0.45;
          tagged(ctx, 'TH', () => ctx.fillText(t('plan.sheet.decisions.step'), col.x + 2, y + 0.8 * lh(SIZE.body)), { row: 0 });
          tagged(ctx, 'TH', () => ctx.fillText(t('plan.sheet.decisions.date'), c2, y + 0.8 * lh(SIZE.body)), { row: 0 });
          ctx.font = font(SIZE.body);
          r.table.forEach(([k, v], i) => {
            const yy = y + (i + 1) * lh(SIZE.body);
            ctx.lineWidth = LINE_THIN; tick(ctx, col.x + 2, yy, col.x + col.w - 2, yy);
            tagged(ctx, 'TD', () => ctx.fillText(k, col.x + 2, yy + 0.8 * lh(SIZE.body)), { row: i + 1 });
            tagged(ctx, 'TD', () => { if (v) ctx.fillText(v, c2, yy + 0.8 * lh(SIZE.body)); }, { row: i + 1 });
          });
        } else if (r.qr) drawQr(ctx, r.qr, col.x + 2, y + 1, QR_SIDE, r.text, col.w - QR_SIDE - 7);
        else if (r.image) tagged(ctx, 'Figure', () => ctx.raw(`<image x="${round(col.x + 2)}" y="${round(y + 1)}" width="${round(r.w)}" height="${round(r.at)}" href="${r.image}"/>`), { alt: r.text, box: [col.x + 2, y + 1, r.w, r.at].map(round).join(' ') });
        else if (r.text) { ctx.font = font(r.size, r.bold); ctx.fillText(r.text, col.x + 2, y + 0.8 * r.h); }
        y += r.h;
      });
      if (!scaled) return total;
      // The scale per format, the scale bar and the north arrow above the title block.
      const sy = y0 - scaleH;
      ctx.font = font(SIZE.head, true);
      // An A1 sheet printed on A3 halves the scale; A2 has no such even step.
      const a3 = paperName === 'A1' ? `, 1:${grouped(scale * 2)} (A3)` : '';
      tagged(ctx, 'P', () => ctx.fillText(t('plan.sheet.scale', { scale: grouped(scale), paper: paperName }) + a3, col.x, sy + 5));
      scaleBar(ctx, col.x, sy + 9, scale);
      // A section has no north (`north` false).
      if (!(o.site && o.site.north === false)) northArrow(ctx, col.x + col.w - 8, sy + 3, o.site && Number.isFinite(Number(o.site.north)) ? Number(o.site.north) : 0);
      return total;
    }
    /** A QR code in the title block (P-222): its modules as black squares, with the words beside it. @param {boolean[][]} modules */
    function drawQr(ctx, modules, x, y, side, text, room) {
      const n = modules.length; const m = side / n;
      ctx.beginPath();
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (!modules[r][c]) continue;
        let w = 1; while (c + w < n && modules[r][c + w]) w++;
        ctx.rect(x + c * m, y + r * m, w * m, m); c += w - 1;
      }
      tagged(ctx, 'Figure', () => ctx.fill(), { alt: t('plan.sheet.qr'), box: [x, y, side, side].join(' ') });
      ctx.font = font(SIZE.small);
      tagged(ctx, 'P', () => wrap(text, SIZE.small, room).forEach((l, i) => ctx.fillText(l, x + side + 3, y + 3 + i * SIZE.small * PT * 1.35)));
    }
    /** A scale bar's length in metres, about `mm` on the paper, and its parts, which stand at numbers of as few digits as can be: 2,5 in five, 2 in four. */
    function barOf(scale, mm = 50) { const total = nice((mm * scale) / 1000); return { total, parts: /^[0.]*2[0.]*$/.test(String(total)) ? 4 : 5 }; }
    /** A scale bar in metres, black and white, about `mm` (50) mm long (HMK: a scale bar in metres first), with its decimals when a part is less than a metre. */
    function scaleBar(ctx, x, y, scale, mm = 50) {
      const { total, parts } = barOf(scale, mm);
      const len = (total * 1000) / scale; const seg = len / parts; const hh = 1.6;
      ctx.lineWidth = LINE_THIN; ctx.strokeStyle = '#000000'; ctx.setLineDash([]);
      for (let i = 0; i < parts; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#000000'; ctx.fillRect(x + i * seg, y, seg, hh); }
      ctx.strokeRect(x, y, len, hh);
      ctx.fillStyle = '#000000'; ctx.font = font(SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let i = 0; i <= parts; i++) ctx.fillText(total >= 100 ? grouped((total / parts) * i) : i18n.formatNumber((total / parts) * i, { maximumFractionDigits: 3 }), x + i * seg, y + hh + 0.8);
      ctx.textAlign = 'left'; ctx.fillText('m', x + len + 2.5, y - 0.2);
      ctx.textBaseline = 'alphabetic';
    }
    /** A north arrow: the grid's north up, or turned `turn` degrees clockwise about its middle (a model's north). */
    function northArrow(ctx, x, y, turn = 0) {
      ctx.setLineDash([]); ctx.fillStyle = '#000000'; ctx.strokeStyle = '#000000'; ctx.lineWidth = LINE_THIN;
      const turned = Math.abs(turn) > 0.05;
      if (turned) { ctx.save(); ctx.translate(x, y + 9.5); ctx.rotate((turn * Math.PI) / 180); ctx.translate(-x, -(y + 9.5)); }
      ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x + 2.6, y + 15); ctx.lineTo(x, y + 12.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x - 2.6, y + 15); ctx.lineTo(x, y + 12.5); ctx.closePath(); ctx.stroke();
      ctx.font = font(SIZE.head, true); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('N', x, y + 3);
      if (turned) ctx.restore();
      ctx.textAlign = 'left';
    }

    // ---- text -------------------------------------------------------------------------------------------------------------
    /** The CSS font of a size in points, on the paper (mm). */
    const font = (size, bold = false, italic = false) => `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size * PT}px ${planFont.family()}`;
    let measurer = null; let warm = false;
    /** The browser's first canvas, and its first text in each of the sheet's typefaces, take tens of ms together: one at a time, before the sheet (P-1997). */
    function* warmed() {
      planFont.family(); yield; wrap('', SIZE.body, 1); yield; const ctx = svgContext.create({ idPrefix: 'w' }); ctx.textBaseline = 'top';
      for (const [bold, italic] of [[false, false], [true, false], [false, true]]) { wrap('A 1', SIZE.body, 100, bold, italic); yield; ctx.font = font(SIZE.body, bold, italic); ctx.fillText('A', 0, 0); yield; }
      warm = true;
    }
    /** Break a text into lines no wider than `width` mm at `size` points. */
    function wrap(text, size, width, bold = false, italic = false) {
      measurer = measurer || (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
      const f = font(size, bold, italic);
      const w = (s) => { if (!measurer) return s.length * size * PT * 0.5; measurer.font = f; return measurer.measureText(s).width; };
      const out = [];
      for (const para of String(text).split('\n')) {
        let line = '';
        for (const word of para.split(/\s+/).filter(Boolean)) {
          const next = line ? line + ' ' + word : word;
          if (!line || w(next) <= width) line = next; else { out.push(line); line = word; }
        }
        out.push(line);
      }
      return out;
    }

    // ---- PDF --------------------------------------------------------------------------------------------------------------
    /** Above this number of elements a file is left without structure: each is a drawing of its own (about 2 ms). */
    const MAX_GROUPS = 8000;
    /**
     * Draw a page whose groups name its structure (wrapSvg's `tags`), group by group: each is marked as its element's content, and
     * what stands outside the groups (the paper, frames, rules, swatches of the declaration, the scale bar and the north arrow) as
     * artifacts. A list goes on from one page to the next. @param {any} tags viz/pdf-tags create()'s @param {Element} svg
     * @param {number} height the page's in points @param {() => Promise<any>} put draws what the SVG holds just then
     * @param {any} open the list, its item, the table and its row that are open, kept between the pages
     * @param {{page: number, headings: any[]}} into the page's number and the file's bookmarks: the titles, and a plan map's provisions
     * @param {any} pace platform/turns.pace()
     */
    async function drawTagged(tags, svg, height, put, open, into, pace) {
      /** @type {Array<{of: any, nodes: any[]}>} */ const chunks = [];
      for (const node of Array.from(svg.children)) {
        if (node.nodeName === 'defs') continue;
        const last = chunks[chunks.length - 1]; const own = node.hasAttribute('data-tag');
        if (own || !last || last.of) chunks.push({ of: own ? node : null, nodes: [node] }); else last.nodes.push(node);
        node.remove();
      }
      const enter = (tag, d) => {
        const more = d.alt ? { alt: d.alt } : {};
        if (tag === 'Lbl' || tag === 'LBody') {
          if (!open.list) { open.table = null; tags.resume(tags.root); open.list = tags.open('L', { attributes: '/O /List /ListNumbering /None' }); }
          if (tag === 'Lbl' || !open.item) { tags.resume(open.list); open.item = tags.open('LI'); } else tags.resume(open.item);
          tags.open(tag, more);
          if (tag === 'LBody') open.item = null;
          return;
        }
        open.list = null; open.item = null;
        if (tag === 'TH' || tag === 'TD') {
          if (!open.table) { tags.resume(tags.root); open.table = tags.open('Table'); open.row = null; }
          if (!open.row || open.at !== d.row) { tags.resume(open.table); open.row = tags.open('TR'); open.at = d.row; } else tags.resume(open.row);
          tags.open(tag, tag === 'TH' ? { attributes: '/O /Table /Scope /Column' } : {});
          return;
        }
        open.table = null; tags.resume(tags.root);
        if (d.box) { const [x, y, w, h] = d.box.split(' ').map((v) => Number(v) / PT); Object.assign(more, { attributes: `/O /Layout /Placement /Block /BBox [${[x, height - y - h, x + w, height - y].map((v) => v.toFixed(2)).join(' ')}]` }); }
        if (!/^H\d$/.test(tag)) { tags.open(tag, more); return; }
        const s = tags.headingOf(Number(tag[1])); tags.open(s);
        const line = into.headings.length < 1000 && d.name && (tag === 'H1' || svg.dataset.tagged === '1') ? d.first : '';
        if (line) into.headings.push({ text: d.name, level: Number(s[1]), page: into.page, top: height - Number(line) / PT });
      };
      for (const c of chunks) {
        if (c.of) {
          // The first line's top, for a bookmark.
          const line = c.of.dataset.name && c.of.querySelector('text');
          enter(c.of.dataset.tag, Object.assign({}, c.of.dataset, line ? { first: Number(line.getAttribute('y')) - Number(line.getAttribute('font-size')) * 1.2 } : {}));
        }
        // An empty cell is an element without content.
        if (c.of && !c.of.children.length) continue;
        if (c.of) tags.begin(); else tags.skip();
        try { await turns.draw(svg, c.nodes, put, pace); } finally { tags.end(); }
      }
    }
    /**
     * The sheet(s) as one PDF in points, true to scale, with the plan map's typeface embedded, as PDF/A-2b (viz/pdfa); a plan map's
     * sheets and a model's drawings also with a structure for screen readers: the title block, the lists and tables as text, the map or
     * the drawing as a figure. Pages without a structure of their own are figures when the caller says what they show (`alt`).
     * @param {{pages: string[], width: number, height: number, sizes?: Array<{width: number, height: number}>}} sheet `sizes` each page's own
     *   when they differ (a model's drawings on several papers) @param {{title?: string, alt?: string}} [options] @returns {Promise<Blob>}
     */
    async function toPdf(sheet, options = {}) {
      const exp = D.require('viz/export'); const pace = D.require('platform/turns').pace();
      await Promise.all([exp.ensurePdfLibs(), D.loadGroup('pdf')]);
      const pdfa = D.require('viz/pdfa');
      await planFont.load();
      const sizeOf = (i) => { const s = (sheet.sizes && sheet.sizes[i]) || sheet; return [s.width / PT, s.height / PT]; };
      let [w, h] = sizeOf(0);
      const doc = await pdfa.create({ orientation: w >= h ? 'landscape' : 'portrait', unit: 'pt', format: [w, h] });
      const named = sheet.pages.every((p) => /^<svg [^>]*data-tagged="/.test(p)) && sheet.pages.reduce((n, p) => n + p.split(' data-tag="').length - 1, 0) <= MAX_GROUPS;
      const tags = named || options.alt ? D.require('viz/pdf-tags').create(doc) : null;
      const open = {}; const headings = [];
      for (let i = 0; i < sheet.pages.length; i++) {
        if (i) { [w, h] = sizeOf(i); doc.addPage([w, h], w >= h ? 'landscape' : 'portrait'); }
        const holder = document.createElement('div');
        holder.style.cssText = 'position:absolute; left:-20000px; top:0;';
        const svg = /** @type {Element} */ (await exp.drawableIn(sheet.pages[i], pace)); holder.appendChild(svg);
        document.body.appendChild(holder); turns.gather(svg);
        const put = () => doc.svg(svg, { x: 0, y: 0, width: w, height: h });
        const all = () => { const nodes = Array.from(svg.children).filter((n) => n.nodeName !== 'defs'); nodes.forEach((n) => n.remove()); return turns.draw(svg, nodes, put, pace); };
        try {
          if (named) await drawTagged(tags, svg, h, put, open, { page: i + 1, headings }, pace);
          else if (tags) await tags.figure(options.alt, w, h, all); else await all();
        } finally { holder.remove(); }
      }
      return pdfa.finish(doc, { title: options.title, tags, headings });
    }
    /**
     * The sheet(s) as one SVG file, the sheets one under the other, in millimetres (the plan map's typeface named, with Arial and
     * Helvetica, which have the same widths, after it). @param {{pages: string[], width: number, height: number, sizes?: Array<{width: number, height: number}>}} sheet @returns {string}
     */
    function toSvg(sheet) {
      if (sheet.pages.length === 1) return sheet.pages[0];
      const gap = 10; const sizes = sheet.pages.map((_p, i) => (sheet.sizes && sheet.sizes[i]) || sheet);
      const w = Math.max(...sizes.map((s) => s.width)); const h = sizes.reduce((sum, s) => sum + s.height, gap * (sizes.length - 1));
      let y = 0;
      const inner = sheet.pages.map((p, i) => { const at = y; y += sizes[i].height + gap; return p.replace(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="[\d.]+mm" height="[\d.]+mm"/, `<svg x="0" y="${at}" width="${sizes[i].width}" height="${sizes[i].height}"`); });
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${inner.join('')}</svg>`;
    }
    /**
     * A detailed plan dataset's sheet: its rows, facts and the catalogue's symbols (data/plan-catalog), loaded and measured in the
     * plan map's typeface. @param {any} meta the dataset @param {any[]} rows its rows as objects @param {any} [options] build's
     */
    async function ofDataset(meta, rows, options = {}) {
      return build(Object.assign(await inputOf(meta, rows), options));
    }
    /**
     * What build and picture take for a detailed plan dataset: its rows, facts and the catalogue's symbols, with the symbols and
     * the typeface ready. @param {any} meta the dataset @param {any[]} rows its rows as objects
     */
    async function inputOf(meta, rows) {
      await symbols.ready();
      const info = meta.plan || {};
      const cat = await D.require('data/plan-catalog').load().catch(() => null);
      const entryOf = (r) => (r && r.katalogreferens && cat ? cat.byId.get(String(r.katalogreferens).toLowerCase()) || null : null);
      return { rows: rows.map((r, i) => Object.assign({ _i: i }, r)), info, crs: info.crs, entryOf, title: info.namn || meta.name, digitised: D.require('data/plan-exchange').isDigitised(meta) };
    }
    return { build, buildAsync, barOf, geometryOf, picture, frameOf: (name) => roomOf(PAPERS[name]), inputOf, toPdf, toSvg, ofDataset, ROOM, PAPERS, SCALES, CHOICES, PT, TEXT_ON, scaleFor, textSize, viewExtent };
  });
})();
