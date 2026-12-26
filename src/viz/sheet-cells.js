// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Several drawings of a model on one sheet (P-496), with a 3D view of it and an overview map when wanted: the drawings in rows in the
 * sheet's frame, all in the largest scale that holds them (but for one with a scale of its own, and a part of a drawing, which is
 * larger), each with its name and scale under it. The sheet's column has one title block, how each is drawn and their lists. The
 * drawings themselves are viz/model-sheets', drawn as on a sheet of their own; nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-cells', ['viz/plan-sheet', 'viz/model-sheet-parts', 'viz/model-axo', 'viz/sheet-notes', 'data/model-drawings', 'ui/i18n'], (planSheet, parts, axo, sheetNotes, drawingsMod, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** Millimetres round a drawing for its measures, at its right for the storeys' names, under it for its name, and between two. */
    const AROUND = 16; const LEVELS = 28; const NAME = 9; const GAP = 6;
    /** The overview map's size on the paper (mm), the same whatever else is on the sheet since its picture is made for it. */
    const MAP = { w: 90, h: 70 }; const CREDIT = 4;
    /** How much of the frame's height a 3D view takes, the most that leaves the drawings their scale; its width by its height. */
    const VIEW_SHARES = [0.45, 0.36, 0.28]; const VIEW_ASPECT = 4 / 3;
    /** The pixels of a millimetre of a 3D view (some 200 per inch). */
    const DOTS = 8;
    /** The most of the frame a part of a drawing takes when its scale is not chosen. */
    const PART = 0.45;
    const INK = '#000000'; const LINE = 0.18;
    const n3 = (v) => Math.round(v * 1000) / 1000;

    /** A drawing's size on the paper at a scale, and its edges (mm). @param {any} o a sheet of viz/model-sheets */
    function sizeOf(o, scale) {
      const k = Math.max(1, parts.textScale(o.drawing.text)); const m = (parts.marginOf(scale, !!o.drawing.crop) * 1000) / scale;
      const side = Math.max(m, AROUND * k); const right = o.drawing.kind === 'section' || o.drawing.kind === 'elevation' ? Math.max(m, LEVELS * k) : side;
      const e = o.ext; const need = o.room ? o.room(scale) : [0, 0, 0, 0];  // what the grid's tags take (viz/sheet-grid)
      const [left, under, far, top] = [Math.max(side, need[0]), Math.max(side, need[1]), Math.max(right, need[2]), Math.max(side, need[3])];
      return { w: ((e[2] - e[0]) * 1000) / scale + left + far, h: ((e[3] - e[1]) * 1000) / scale + top + under + NAME, left, right: far, top, under };
    }
    /** Boxes in rows, left to right in their order; null when they do not fit the frame. @param {Array<{w: number, h: number}>} list @param {{w: number, h: number}} f */
    function rowsOf(list, f, anyway = false) {
      const rows = [];
      for (const b of list) {
        const last = rows[rows.length - 1];
        if (b.w > f.w + 1e-6 && !anyway) return null;
        if (last && last.w + GAP + b.w <= f.w + 1e-6) { last.w += GAP + b.w; last.h = Math.max(last.h, b.h); last.list.push(b); } else rows.push({ w: b.w, h: b.h, list: [b] });
      }
      const h = rows.reduce((s, r) => s + r.h, 0) + GAP * (rows.length - 1);
      return h <= f.h + 1e-6 || anyway ? { rows, h } : null;
    }
    /**
     * Where each lies: `cells` with x, y (the upper left corner in the frame), w, h and, for a drawing, its scale.
     * @param {any[]} items {o} a drawing's sheet, {view3d: from} or {map} @param {{w: number, h: number}} f the frame (mm)
     * @returns {{cells: any[], fits: boolean}}
     */
    function arrange(items, f) {
      const drawings = items.filter((x) => x.o);
      const part = (o) => parts.DETAIL_SCALES.concat(parts.SCALES).find((s) => { const b = sizeOf(o, s); return b.w <= PART * f.w && b.h <= PART * f.h; }) || parts.SCALES[parts.SCALES.length - 1];
      const own = new Map(drawings.map((x) => [x, Number(x.o.drawing.scale) || (x.o.drawing.crop ? part(x.o) : 0)]));
      const boxes = (scale, share) => items.map((x) => {
        if (x.o) { const s = own.get(x) || scale; return Object.assign({ item: x, scale: s }, sizeOf(x.o, s)); }
        if (x.map) return { item: x, w: MAP.w, h: MAP.h + NAME + CREDIT };
        const h = share * f.h; return { item: x, w: h * VIEW_ASPECT, h: h + NAME };
      });
      let got = null; const shares = items.some((x) => x.view3d) ? VIEW_SHARES : [0];
      const scales = drawings.some((x) => !own.get(x)) ? parts.SCALES : [parts.SCALES[0]];
      for (const s of scales) { for (const share of shares) { got = rowsOf(boxes(s, share), f); if (got) break; } if (got) break; }
      const fits = !!got;
      if (!got) got = rowsOf(boxes(scales[scales.length - 1], shares[shares.length - 1]), f, true);
      const cells = []; const down = Math.max(0, (f.h - got.h) / got.rows.length); let y = down / 2;
      for (const r of got.rows) {
        const across = Math.max(0, (f.w - r.w) / r.list.length); let x = across / 2;
        // Level at their lower edge, so that the names stand in a line.
        for (const b of r.list) { cells.push(Object.assign(b, { x, y: y + r.h - b.h })); x += b.w + GAP + across; }
        y += r.h + GAP + down;
      }
      return { cells, fits };
    }

    /** A small north arrow turned `turn` degrees, its middle at x, y. */
    function north(ctx, x, y, turn, h) {
      ctx.save(); ctx.translate(x, y); ctx.rotate((turn * Math.PI) / 180); ctx.setLineDash([]); ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = LINE;
      ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(1.2, 3); ctx.lineTo(0, 2); ctx.lineTo(-1.2, 3); ctx.closePath(); ctx.fill();
      ctx.font = h.font(h.SIZE.small, true); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('N', 0, -3.2);
      ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /** What `fn` draws, cut at a box of the paper. */
    function cut(ctx, x, y, w, h, fn) {
      const id = ctx.uid('cell');
      ctx.raw(`<defs><clipPath id="${id}"><rect x="${n3(x)}" y="${n3(y)}" width="${n3(w)}" height="${n3(h)}"/></clipPath></defs><g clip-path="url(#${id})">`);
      ctx.save(); fn(); ctx.restore();
      ctx.raw('</g>');
    }
    const picture = (ctx, href, x, y, w, h) => ctx.raw(`<image x="${n3(x)}" y="${n3(y)}" width="${n3(w)}" height="${n3(h)}" preserveAspectRatio="none" href="${href}"/>`);
    /** The overview map: its picture when it was made for this place and scale, the building on it and the grid's north. */
    function drawMap(ctx, map, x, y, h) {
      const at = (p) => [x + MAP.w / 2 + ((p[0] - map.place.at[0]) * 1000) / map.scale, y + MAP.h / 2 - ((p[1] - map.place.at[1]) * 1000) / map.scale];
      cut(ctx, x, y, MAP.w, MAP.h, () => {
        if (map.picture) picture(ctx, map.picture.href, x, y, MAP.w, MAP.h);
        else {
          ctx.fillStyle = INK; ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(t(map.place ? 'drawing.also.map.missing' : 'drawing.also.map.noplace'), x + MAP.w / 2, y + MAP.h - 6);
          ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        }
        if (!map.place) return;
        ctx.setLineDash([]); ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 0.5;
        ctx.beginPath(); map.place.ring.map(at).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill();
        const c = at(map.place.at); const far = Math.max(...map.place.ring.map(at).map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
        ctx.beginPath(); ctx.arc(c[0], c[1], far + 3, 0, Math.PI * 2); ctx.stroke();
      });
      if (map.place) north(ctx, x + MAP.w - 5, y + 9, 0, h);
      ctx.setLineDash([]); ctx.strokeStyle = INK; ctx.lineWidth = LINE; ctx.strokeRect(x, y, MAP.w, MAP.h);
      if (map.picture && map.picture.about) { ctx.fillStyle = INK; ctx.font = h.font(h.SIZE.frame); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(map.picture.about, x, y + MAP.h + 0.8); ctx.textBaseline = 'alphabetic'; }
    }

    /** The column's lists of all the drawings: each once, with the drawing's name where two have a list of the same name; first how each is drawn, last one legend for them all. */
    function columnOf(list) {
      const out = [];
      const declared = list.map((o) => o.site.declaration).filter((d) => d && d.length); const shared = declared.length ? declared[0].slice(1).filter((l) => declared.every((d) => d.includes(l))) : [];
      if (declared.length) {
        const lines = shared.slice();
        for (const o of list) for (const l of (o.site.declaration || []).slice(1)) if (!shared.includes(l)) lines.push(`${o.label}: ${l}`);
        out.push({ heading: declared[0][0], lines });
      }
      const seen = new Map(); const said = (s) => JSON.stringify([s.lines, s.groups, s.items, s.table]);
      for (const o of list) for (const s of o.site.sections || []) {
        if (s.legend) continue;
        const key = JSON.stringify([s.heading, said(s)]);
        if (seen.has(key)) continue;
        seen.set(key, true);
        const twins = list.some((p) => p !== o && (p.site.sections || []).some((q) => q.heading === s.heading && said(q) !== said(s)));
        out.push(Object.assign({}, s, twins ? { heading: `${s.heading}, ${o.label}` } : {}));
      }
      // A note that several lists have stands after the last of them.
      out.forEach((s, i) => { if (s.note && out.slice(i + 1).some((q) => q.note === s.note)) out[i] = Object.assign({}, s, { note: undefined }); });
      const legends = list.flatMap((o) => (o.site.sections || []).filter((s) => s.legend));
      if (legends.length) out.push(sheetNotes.joinedLegend(legends));
      return out;
    }

    /**
     * One sheet of several drawings, as the options of viz/plan-sheet.build.
     * @param {any[]} items in their order: {o} a sheet of viz/model-sheets (with `remake`, `ext`, `drawing`), {view3d, picture: (w, h) =>
     *   Promise<string|null>} a 3D view with what makes its picture of w by h pixels, or {map: {scale, place, picture}} the overview map
     * @param {any} main the sheet of the drawing the others were put beside: its paper, model and page
     * @param {(kind: string, what: string) => any[]} titleOf the title block's rows
     */
    async function compose(items, main, titleOf) {
      const P = planSheet.PAPERS[main.paper] || planSheet.PAPERS.A3; const f = parts.frameOf(main.paper, main.orientation);
      const { cells, fits } = arrange(items, f);
      for (const c of cells) {
        if (c.item.o) c.o = c.item.o.remake(c.scale);
        else if (c.item.view3d) c.href = await c.item.picture(Math.round(c.w * DOTS), Math.round((c.h - NAME) * DOTS));
      }
      const drawn = cells.filter((c) => c.o); const list = drawn.map((c) => c.o);
      const scales = [...new Set(drawn.map((c) => c.scale))];
      const nameOf = (c) => (c.o ? (c.item.o.of && drawingsMod.givenName(c.item.o.of)) || c.o.label : t(c.item.map ? 'drawing.also.map' : 'drawing.also.view3d'));
      const names = cells.map(nameOf); const plan = list.find((o) => o.site.north !== false);
      const kinds = [...new Set(list.map((o) => o.label))];
      const one = scales.length === 1;
      // Where a click in the preview is read: the main drawing's own place on the paper.
      const mine = drawn.find((c) => c.item.o === main) || drawn[0]; const e = mine.o.ext;
      const view = { grid: 0, only: true, scale: mine.scale, cx: (e[0] + e[2]) / 2, cy: (e[1] + e[3]) / 2,
        frame: { x: P.left + mine.x + mine.left, y: P.top + mine.y + mine.top, w: mine.w - mine.left - mine.right, h: mine.h - NAME - mine.top - mine.under }, cell: [P.left + mine.x, P.top + mine.y, mine.w, mine.h - NAME] };
      return {
        rows: [], info: {}, title: main.title, paper: main.paper, orientation: main.orientation, scale: mine.scale, grid: false, ground: [], view, cells: list, scales, snaps: mine.o.snaps,
        site: {
          focus: [0, 0, 1, 1], scale: one, sections: columnOf(list), title: titleOf(kinds.length > 2 ? t('drawing.also.kind') : kinds.join(' + '), names.join(', ')), north: plan ? plan.site.north : false,
          declaration: [], page: main.site.page,
          alt: t('drawing.alt.cells', { names: cells.map((c, i) => names[i] + (c.o || c.item.map ? ` (1:${i18n.formatNumber(c.o ? c.scale : c.item.map.scale)})` : '')).join(', ') }),
          draw: (ctx, _toMm, h) => {
            for (const c of cells) {
              const x = h.frame.x + c.x; const y = h.frame.y + c.y; const tall = c.h - NAME;
              if (c.o) {
                const b = c.o.ext; const toMm = (p) => [x + c.left + ((p[0] - b[0]) * 1000) / c.scale, y + c.top + ((b[3] - p[1]) * 1000) / c.scale];
                cut(ctx, x, y, c.w, tall, () => c.o.site.draw(ctx, toMm, h));
                if (!one && c.o.site.north !== false) north(ctx, x + c.w - 4, y + 9, Number(c.o.site.north) || 0, h);
              } else if (c.item.map) drawMap(ctx, c.item.map, x, y, h);
              else if (c.href) picture(ctx, c.href, x, y, c.w, tall);
              const scale = c.o ? c.scale : c.item.map ? c.item.map.scale : 0;
              ctx.layer = 'TITLES'; ctx.setLineDash([]); ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = h.font(h.SIZE.head, true);
              ctx.fillText(nameOf(c) + (scale ? `  1:${i18n.formatNumber(scale)}` : ''), x + c.w / 2, y + c.h - 2.5);
              ctx.textAlign = 'left';
            }
          },
        },
        label: list.map((o) => o.label).join(' + '),
        facts: Object.assign({}, mine.o.facts, { fits, scales, cells: cells.map((c, i) => ({ name: names[i], scale: c.scale || (c.item.map ? c.item.map.scale : null), box: [c.x, c.y, c.w, c.h].map(n3), picture: c.item.map ? !!c.item.map.picture : !!c.href })) }),
      };
    }
    return { MAP, sizeOf, arrange, compose };
  });
})();
