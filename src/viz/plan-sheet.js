// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan as a plan sheet (B-123, B-123.1, UL-101): the plan map drawn to scale on an A3 or A1 sheet, as Swedish plan maps
 * look. The map is drawn by the plan view's own functions (viz/plan-symbols, data/plan-geometry, viz/plan-labels) on a context that
 * writes SVG (viz/svg-context), so the sheet has the plan view's colours, boundaries, patterns and designations as vectors, in the
 * plan map's typeface (viz/plan-font), black on white whatever the theme. Around it: a frame with coordinates and crosses, the scale
 * per format with a scale bar, a north arrow, the coordinate and height systems, PLANBESTÄMMELSER (data/plan-legend, the
 * inspector's list) and the title block bottom right; a list that does not fit goes on to further sheets, each with the title block.
 * Units are millimetres on the paper; the symbols' measures are points (1 pt = 25.4/72 mm). Nothing here reads the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-sheet', ['viz/svg-context', 'viz/plan-symbols', 'viz/plan-labels', 'viz/plan-font', 'data/plan-geometry', 'data/plan-legend', 'data/plan', 'data/geo', 'ui/i18n'], (svgContext, symbols, placer, planFont, pg, legend, plan, geo, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** Millimetres per point. */
    const PT = 25.4 / 72;
    /** The papers, landscape, with HMK-Ka's margins (left wider, for binding) and the column for the list and the title block. */
    const PAPERS = {
      A3: { w: 420, h: 297, left: 20, top: 10, right: 10, bottom: 10, column: 115, gap: 5 },
      A1: { w: 841, h: 594, left: 40, top: 20, right: 20, bottom: 20, column: 170, gap: 8 },
    };
    /** The scales of plan maps (NS Detaljplan 4.1), and larger ones for plans that would not fit. */
    const SCALES = [400, 500, 1000, 2000, 4000, 5000, 10000];
    /** Font sizes in points. */
    const SIZE = { status: 14, name: 12, head: 9, body: 8, small: 6.5, frame: 6 };
    /** The swatches of the list, smaller than in the inspector. */
    const SWATCH = 0.85;
    const LINE_THIN = 0.18; const LINE_FRAME = 0.35;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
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
    /** The largest scale (smallest denominator) at which the extent and a margin around it fit the frame. */
    function scaleFor(ext, w, h) {
      const ew = Math.max(1, ext[2] - ext[0]) * 1.05; const eh = Math.max(1, ext[3] - ext[1]) * 1.05;
      return SCALES.find((s) => (ew * 1000) / s <= w && (eh * 1000) / s <= h) || SCALES[SCALES.length - 1];
    }
    /** A round interval near `v` (1, 2, 2.5, 5 × 10ⁿ). */
    function nice(v) {
      const e = Math.pow(10, Math.floor(Math.log10(v)));
      return [1, 2, 2.5, 5, 10].map((k) => k * e).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    }

    /**
     * The sheet(s) of a plan.
     * @param {{rows: any[], info?: any, crs?: any, entryOf?: (row: any) => any, title?: string, paper?: string, scale?: number|null, status?: string, date?: string}} o
     *   paper 'A3' or 'A1' (else A3 when the plan fits it at 1:2000, else A1); scale a denominator, or the largest that fits; status the document's status (else the plan's);
     *   date the day it was made (else today)
     * @returns {{pages: string[], width: number, height: number, paper: string, scale: number, labels: string}} pages as SVG text, width and height in mm;
     *   labels 'placed', 'crowded' (moved apart with leaders) or 'anchored' (all at their areas)
     */
    function build(o) {
      const info = o.info || {};
      const g = geometryOf(o);
      const frameOf = (P) => ({ x: P.left, y: P.top, w: P.w - P.left - P.right - P.gap - P.column, h: P.h - P.top - P.bottom });
      // A3 when the plan fits it at 1:2000 or larger, else A1 (the largest sheet; NS Detaljplan 4.1).
      const paperName = PAPERS[o.paper] ? String(o.paper) : (() => { const f = frameOf(PAPERS.A3); return scaleFor(g.ext, f.w, f.h) <= 2000 ? 'A3' : 'A1'; })();
      const P = PAPERS[paperName];
      const frame = frameOf(P);
      const scale = Number(o.scale) > 0 ? Number(o.scale) : scaleFor(g.ext, frame.w, frame.h);
      const cx = (g.ext[0] + g.ext[2]) / 2; const cy = (g.ext[1] + g.ext[3]) / 2;
      /** A point of the grid on the paper (mm). */
      const toMm = (c) => [frame.x + frame.w / 2 + ((c[0] - cx) * 1000) / scale, frame.y + frame.h / 2 - ((c[1] - cy) * 1000) / scale];
      const keptText = symbols.getTextScale();
      symbols.setTextScale(1);
      try {
        return symbols.onPaper(() => {
          const page1 = svgContext.create({ idPrefix: 'ps1' });
          const labels = drawMap(page1, g, frame, toMm);
          drawFrame(page1, frame, scale, toMm, cx, cy);
          drawDeclaration(page1, frame, o, info, g.grid);
          const col = { x: P.w - P.right - P.column, y: P.top, w: P.column, h: P.h - P.top - P.bottom };
          const titleH = drawTitle(null, col, o, info, paperName, scale, 1, 1);
          const items = flowOf(legend.sections({ rows: o.rows || [], info, entryOf: o.entryOf }), col.w);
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
          drawList(page1, col.x, col.y, first, rest.length ? t('plan.sheet.continued') : '');
          drawTitle(page1, col, o, info, paperName, scale, 1, pages);
          const out = [wrapSvg(page1, P)];
          more.forEach((columns, k) => {
            const page = svgContext.create({ idPrefix: 'ps' + (k + 2) });
            for (const c of columns) drawList(page, c.x, P.top, c.items, '');
            drawTitle(page, col, o, info, paperName, scale, k + 2, pages);
            out.push(wrapSvg(page, P));
          });
          return { pages: out, width: P.w, height: P.h, paper: paperName, scale, labels };
        });
      } finally { symbols.setTextScale(keptText); }
    }
    /** A page as an SVG document in millimetres. */
    function wrapSvg(ctx, P) {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${P.w}mm" height="${P.h}mm" viewBox="0 0 ${P.w} ${P.h}" font-family="${planFont.family().replace(/"/g, "'")}"><rect x="0" y="0" width="${P.w}" height="${P.h}" fill="#ffffff"/>${ctx.toSvg()}</svg>`;
    }

    // ---- the map ----------------------------------------------------------------------------------------------------------
    /** The plan in its frame: the uses' colours, the patterns, the boundaries, the symbols and the designations. */
    function drawMap(ctx, g, frame, toMm) {
      const clipId = ctx.uid('clip');
      ctx.raw(`<defs><clipPath id="${clipId}"><rect x="${frame.x}" y="${frame.y}" width="${frame.w}" height="${frame.h}"/></clipPath></defs>`);
      ctx.raw(`<g clip-path="url(#${clipId})">`);
      const ring = (r) => { const a = r.map(toMm); ctx.moveTo(a[0][0], a[0][1]); for (let i = 1; i < a.length; i++) ctx.lineTo(a[i][0], a[i][1]); ctx.closePath(); };
      const fillArea = (a, paint) => { ctx.beginPath(); for (const r of a.rings) ring(r); ctx.fillStyle = paint; ctx.fill(); };
      for (const a of g.areas) if (a.kind === 'use') fillArea(a, plan.fillOf(a.row));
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
      let res = placer.place(cands, view);
      let how = 'placed';
      if (!res.ok) { res = placer.place(cands, view, { maxFill: 10, maxLeaderShare: 1, minArea: 0, maxDist: 400, tol: 0.5 }); how = 'crowded'; }
      /** A point of the placement (pt in the frame) on the paper (mm). */
      const at = (x, y) => [frame.x + x * PT, frame.y + y * PT];
      if (res.ok) {
        for (const p of res.placed) if (p.leader) symbols.drawLeader(ctx, p.leader.map((q) => at(q[0], q[1])), PT);
        for (const p of res.placed) { const c = at((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2); symbols.drawBlock(ctx, c[0], c[1], PT, p.c.block); }
      } else {
        how = 'anchored';
        for (const c of cands) { const q = at(c.anchor[0], c.anchor[1]); symbols.drawBlock(ctx, q[0], q[1], PT, c.block); }
      }
      ctx.raw('</g>');
      return how;
    }
    /** The frame with the grid's values along it and crosses inside (HMK – Kartografi 3.4.2). */
    function drawFrame(ctx, frame, scale, toMm, cx, cy) {
      const step = nice(scale / 10);
      const halfW = (frame.w / 2) * scale / 1000; const halfH = (frame.h / 2) * scale / 1000;
      const e0 = cx - halfW; const e1 = cx + halfW; const n0 = cy - halfH; const n1 = cy + halfH;
      ctx.setLineDash([]); ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.lineWidth = LINE_FRAME; ctx.strokeRect(frame.x, frame.y, frame.w, frame.h);
      ctx.font = `${SIZE.frame * PT}px ${planFont.family()}`;
      ctx.lineWidth = LINE_THIN;
      const arm = 2.5;
      for (let e = Math.ceil(e0 / step) * step; e <= e1; e += step) {
        const x = toMm([e, cy])[0];
        if (x - frame.x < 8 || frame.x + frame.w - x < 8) continue;
        tick(ctx, x, frame.y, x, frame.y + arm); tick(ctx, x, frame.y + frame.h, x, frame.y + frame.h - arm);
        ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(grouped(e), x, frame.y + arm + 0.5);
        ctx.textBaseline = 'bottom'; ctx.fillText(grouped(e), x, frame.y + frame.h - arm - 0.5);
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
        ctx.save(); ctx.translate(frame.x + arm + 0.5, y); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(grouped(n), 0, 0); ctx.restore();
        ctx.save(); ctx.translate(frame.x + frame.w - arm - 0.5, y); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(grouped(n), 0, 0); ctx.restore();
      }
    }
    function tick(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    /** The map's declaration bottom left in the frame: the systems and the base map (none yet: step d of PLAN 26). */
    function drawDeclaration(ctx, frame, o, info, grid) {
      const lines = [
        { text: t('plan.sheet.base'), bold: true },
        { text: o.base || t('plan.sheet.base.none') },
        { text: t('plan.sheet.crs', { crs: geo.crsLabel(grid) || 'EPSG:' + grid }) },
        { text: t('plan.sheet.heights', { h: geo.heightLabel(info.hojdsystem) || 'RH 2000' }) },
      ];
      const w = 70; const lh = SIZE.body * PT * 1.35;
      const wrapped = lines.flatMap((l) => wrap(l.text, SIZE.body, w - 4, l.bold).map((s) => ({ text: s, bold: l.bold })));
      const h = wrapped.length * lh + 3;
      const x = frame.x + 3; const y = frame.y + frame.h - 3 - h;
      ctx.setLineDash([]); ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h);
      ctx.lineWidth = LINE_THIN; ctx.strokeStyle = '#000000'; ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      wrapped.forEach((l, i) => { ctx.font = font(SIZE.body, l.bold); ctx.fillText(l.text, x + 2, y + 1.5 + (i + 0.78) * lh); });
    }

    // ---- the list of provisions -----------------------------------------------------------------------------------------
    /**
     * The list as a flow of pieces with their heights in mm: headings, categories, the lead and the provisions with their swatches.
     * @param {ReturnType<typeof legend.sections>} model @param {number} width
     */
    function flowOf(model, width) {
      const out = [];
      const lh = (size) => size * PT * 1.3;
      const text = (s, size, opts = {}) => { const lines = wrap(s, size, width - (opts.indent || 0), opts.bold, opts.italic); out.push({ kind: 'text', lines, size, bold: !!opts.bold, italic: !!opts.italic, indent: opts.indent || 0, h: lines.length * lh(size) + (opts.after || 0), keep: !!opts.keep }); };
      text(upper(t('plan.provisions')), SIZE.name, { bold: true, after: 1.5, keep: true });
      text(t('plan.provisions.lead') + (model.unmarked ? ' ' + t('plan.provisions.lead.all') : ''), SIZE.body, { after: 2 });
      const item = (it) => {
        const sw = it.swatch ? symbols.swatchOf(it.swatch) : null;
        const swW = sw ? sw.w * SWATCH * PT : 0; const swH = sw ? sw.h * SWATCH * PT : 0;
        const indent = 22;
        let s = it.text;
        if (it.note) s += ' ' + it.note;
        if (it.value) s += ' ' + it.value;
        if (it.part) s += ` (${t('plan.dp.applies.part', { uses: it.part })})`;
        const lines = wrap(s, SIZE.body, width - indent);
        out.push({ kind: 'item', sw, swW, swH, lines, indent, h: Math.max(swH, lines.length * lh(SIZE.body)) + 1.6 });
      };
      for (const part of model.parts) {
        text(upper(t(part.headingKey)), SIZE.head, { bold: true, after: 1, keep: true });
        for (const it of part.items || []) item(it);
        for (const grp of part.groups || []) { text(grp.category, SIZE.body, { italic: true, after: 0.6, keep: true }); for (const it of grp.items) item(it); }
        if (part.text) text(part.text, SIZE.body);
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
          it.lines.forEach((l, i) => ctx.fillText(l, x + it.indent, yy + (i + 0.8) * it.size * PT * 1.3));
        } else if (it.kind === 'item') {
          if (it.sw) {
            ctx.save(); ctx.translate(x, yy);
            symbols.paintSwatch(it.sw, ctx, SWATCH * PT);
            ctx.restore();
          }
          ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = font(SIZE.body);
          const top = yy + Math.max(0, (it.swH - it.lines.length * SIZE.body * PT * 1.3) / 2);
          it.lines.forEach((l, i) => ctx.fillText(l, x + it.indent, top + (i + 0.8) * SIZE.body * PT * 1.3));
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
      const add = (text, size = SIZE.body, bold = false, gapAfter = 0) => { for (const l of wrap(text, size, col.w - 4, bold)) rows.push({ text: l, size, bold, h: lh(size) }); if (gapAfter) rows.push({ gap: gapAfter, h: gapAfter }); };
      const status = str(o.status || info.status).trim();
      if (status) add(upper(status), SIZE.status, true, 1);
      add(t('plan.sheet.plan', { name: str(o.title || info.namn || info.beteckning) }), SIZE.name, true, 1);
      if (info.kommun || info.kommunkod) add(`${t('plan.field.kommun')}: ${Array.from(new Set([info.kommun, info.kommunkod].filter(Boolean).map(String))).join(' ')}`);
      add(`${t('plan.field.diarienummer')}: ${str(info.diarienummer) || '…'}`);
      add(t('plan.sheet.made', { date: o.date || new Date().toISOString().slice(0, 10) }), SIZE.body, false, 1.5);
      const steps = [['samrad', ''], ['granskning', ''], ['godkannande', ''], ['antagande', info.datumAntagande], ['lagakraft', info.datumLagakraft]];
      rows.push({ table: steps.map(([k, v]) => [t('plan.sheet.step.' + k), str(v)]), h: (steps.length + 1) * lh(SIZE.body) + 1.5 });
      const docs = Array.isArray(info.handlingar) && info.handlingar.length ? info.handlingar.map((d) => str(d.namn)).filter(Boolean) : [t('plan.sheet.doc.plankarta'), t('plan.sheet.doc.planbeskrivning')];
      add(`${t('plan.sheet.belongs')}: ${docs.join(', ')}`, SIZE.body, false, 1);
      add(t('plan.sheet.law'), SIZE.small);
      add(`${t('plan.sheet.archive')}: …`, SIZE.small, false, 1);
      add(t('plan.sheet.page', { n: page, of: pages }), SIZE.head, true);
      const boxH = rows.reduce((s, r) => s + r.h, 0) + 4;
      const scaleH = 22;
      const total = boxH + scaleH;
      if (!ctx) return total;
      const y0 = col.y + col.h - boxH;
      ctx.setLineDash([]); ctx.lineWidth = LINE_FRAME; ctx.strokeStyle = '#000000'; ctx.strokeRect(col.x, y0, col.w, boxH);
      ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      let y = y0 + 2;
      for (const r of rows) {
        if (r.table) {
          ctx.font = font(SIZE.body, true);
          const c2 = col.x + col.w * 0.45;
          ctx.fillText(t('plan.sheet.decisions.date'), c2, y + 0.8 * lh(SIZE.body)); ctx.fillText(t('plan.sheet.decisions.step'), col.x + 2, y + 0.8 * lh(SIZE.body));
          ctx.font = font(SIZE.body);
          r.table.forEach(([k, v], i) => {
            const yy = y + (i + 1) * lh(SIZE.body);
            ctx.lineWidth = LINE_THIN; tick(ctx, col.x + 2, yy, col.x + col.w - 2, yy);
            ctx.fillText(k, col.x + 2, yy + 0.8 * lh(SIZE.body)); if (v) ctx.fillText(v, c2, yy + 0.8 * lh(SIZE.body));
          });
        } else if (r.text) { ctx.font = font(r.size, r.bold); ctx.fillText(r.text, col.x + 2, y + 0.8 * r.h); }
        y += r.h;
      }
      // The scale per format, the scale bar and the north arrow above the title block.
      const sy = y0 - scaleH;
      ctx.font = font(SIZE.head, true);
      const a3 = paperName === 'A3' ? '' : `, 1:${grouped(scale * 2)} (A3)`;
      ctx.fillText(t('plan.sheet.scale', { scale: grouped(scale), paper: paperName }) + a3, col.x, sy + 5);
      scaleBar(ctx, col.x, sy + 9, scale);
      northArrow(ctx, col.x + col.w - 8, sy + 3);
      return total;
    }
    /** A scale bar in metres, black and white, about 50 mm long (HMK: a scale bar in metres first). */
    function scaleBar(ctx, x, y, scale) {
      const total = nice((50 * scale) / 1000);
      const parts = total % 5 === 0 || String(total).startsWith('5') ? 5 : 4;
      const len = (total * 1000) / scale; const seg = len / parts; const hh = 1.6;
      ctx.lineWidth = LINE_THIN; ctx.strokeStyle = '#000000'; ctx.setLineDash([]);
      for (let i = 0; i < parts; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#000000'; ctx.fillRect(x + i * seg, y, seg, hh); }
      ctx.strokeRect(x, y, len, hh);
      ctx.fillStyle = '#000000'; ctx.font = font(SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let i = 0; i <= parts; i++) ctx.fillText(grouped((total / parts) * i).replace(/\.\d+$/, ''), x + i * seg, y + hh + 0.8);
      ctx.textAlign = 'left'; ctx.fillText('m', x + len + 2.5, y - 0.2);
      ctx.textBaseline = 'alphabetic';
    }
    /** A north arrow (the grid's north is up). */
    function northArrow(ctx, x, y) {
      ctx.setLineDash([]); ctx.fillStyle = '#000000'; ctx.strokeStyle = '#000000'; ctx.lineWidth = LINE_THIN;
      ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x + 2.6, y + 15); ctx.lineTo(x, y + 12.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x - 2.6, y + 15); ctx.lineTo(x, y + 12.5); ctx.closePath(); ctx.stroke();
      ctx.font = font(SIZE.head, true); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('N', x, y + 3);
      ctx.textAlign = 'left';
    }

    // ---- text -------------------------------------------------------------------------------------------------------------
    /** The CSS font of a size in points, on the paper (mm). */
    const font = (size, bold = false, italic = false) => `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size * PT}px ${planFont.family()}`;
    let measurer = null;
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
    /**
     * The sheet(s) as one PDF in points, true to scale, with the plan map's typeface embedded.
     * @param {{pages: string[], width: number, height: number}} sheet @param {{title?: string}} [options] @returns {Promise<Blob>}
     */
    async function toPdf(sheet, options = {}) {
      const exp = D.require('viz/export');
      const JsPDF = await exp.ensurePdfLibs();
      await planFont.load();
      const w = sheet.width / PT; const h = sheet.height / PT;
      const doc = new JsPDF({ orientation: w >= h ? 'landscape' : 'portrait', unit: 'pt', format: [w, h], compress: true });
      for (const f of await planFont.faces()) {
        const file = `LiberationSans-${f.weight === 'bold' ? 'Bold' : ''}${f.style === 'italic' ? 'Italic' : ''}${f.weight !== 'bold' && f.style !== 'italic' ? 'Regular' : ''}.ttf`;
        doc.addFileToVFS(file, base64(f.bytes));
        doc.addFont(file, planFont.NAME, (f.weight === 'bold' ? 'bold' : '') + (f.style === 'italic' ? 'italic' : '') || 'normal');
      }
      for (let i = 0; i < sheet.pages.length; i++) {
        if (i) doc.addPage([w, h], w >= h ? 'landscape' : 'portrait');
        const el = new DOMParser().parseFromString(sheet.pages[i], 'image/svg+xml').documentElement;
        if (el.querySelector('parsererror')) throw new Error(t('viz.err.svg.pdf'));
        const holder = document.createElement('div');
        holder.style.cssText = 'position:absolute; left:-20000px; top:0;';
        holder.appendChild(document.importNode(el, true));
        document.body.appendChild(holder);
        try { await doc.svg(holder.firstElementChild, { x: 0, y: 0, width: w, height: h }); } finally { holder.remove(); }
      }
      doc.setProperties({ title: options.title || '', creator: 'Dataspatium' });
      return doc.output('blob');
    }
    function base64(buf) {
      const bytes = new Uint8Array(buf); let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
      return btoa(s);
    }
    /**
     * The sheet(s) as one SVG file, the sheets one under the other, in millimetres (the plan map's typeface named, with Arial and
     * Helvetica, which have the same widths, after it). @param {{pages: string[], width: number, height: number}} sheet @returns {string}
     */
    function toSvg(sheet) {
      if (sheet.pages.length === 1) return sheet.pages[0];
      const gap = 10; const w = sheet.width; const h = sheet.height * sheet.pages.length + gap * (sheet.pages.length - 1);
      const inner = sheet.pages.map((p, i) => p.replace(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="[\d.]+mm" height="[\d.]+mm"/, `<svg x="0" y="${i * (sheet.height + gap)}" width="${w}" height="${sheet.height}"`));
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${inner.join('')}</svg>`;
    }
    /**
     * A detailed plan dataset's sheet: its rows, facts and the catalogue's symbols (data/plan-catalog), loaded and measured in the
     * plan map's typeface. @param {any} meta the dataset @param {any[]} rows its rows as objects @param {any} [options] build's
     */
    async function ofDataset(meta, rows, options = {}) {
      await symbols.ready();
      const info = meta.plan || {};
      const cat = await D.require('data/plan-catalog').load().catch(() => null);
      const entryOf = (r) => (r && r.katalogreferens && cat ? cat.byId.get(String(r.katalogreferens).toLowerCase()) || null : null);
      return build(Object.assign({ rows: rows.map((r, i) => Object.assign({ _i: i }, r)), info, crs: info.crs, entryOf, title: info.namn || meta.name }, options));
    }
    return { build, toPdf, toSvg, ofDataset, PAPERS, SCALES, PT, scaleFor };
  });
})();
