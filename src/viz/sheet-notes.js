// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lists of a model's drawing in its sheet's column (P-842; viz/model-sheets): keynotes, a legend and a table of revisions.
 * - Keynotes: numbered marks with a leader, and what each number says in the column. They are the drawing's own texts, or each
 *   element's classification, type or material as the model has it, so that the list says nothing the model does not.
 * - The legend: how the drawing's own lines and hatchings look, only those that are on it.
 * - The revisions: those the model holds for the sheet's document (IfcDocumentInformation) with those written for the sheet.
 * Where the marks stand is worked out here in millimetres on the paper, without the drawing's context, so that the sheet, the CAD file
 * and the drawing in IFC have them at the same place. Nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-notes', ['viz/model-hatch', 'ui/i18n', 'data/devices'], (hatch, i18n, devices) => {
    const t = (k, p) => i18n.t(k, p);
    const INK = '#000000'; const PAPER = '#ffffff';
    /** A mark's circle (mm), how far from its element it is tried, how far apart two with the same number stand, and the most of them. */
    const RADIUS = 2.3; const REACH = [7, 10, 14, 19]; const APART = 60; const MOST = 200;
    /** The most entries of a list in the column, and the most characters of one. */
    const MOST_KEYS = 150; const LENGTH = 200;
    /** The least a line of an element may be on the paper (mm) to carry a mark. */
    const LEAST = 1.5;
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, LENGTH);

    // ---- keynotes ---------------------------------------------------------------------------------------------------------------
    const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    /** The middle of an element's longest line within `box`, in the drawing's metres, with the line's direction; null when it has none there. */
    function anchorOf(segs, box) {
      let best = null;
      for (let i = 0; i + 3 < segs.length; i += 4) {
        const dx = segs[i + 2] - segs[i]; const dy = segs[i + 3] - segs[i + 1]; const length = Math.hypot(dx, dy);
        if (best && length <= best.length + 1e-6) continue;
        const at = [0.5, 0.25, 0.75].map((s) => [segs[i] + s * dx, segs[i + 1] + s * dy]).find((p) => !box || (p[0] > box[0] && p[0] < box[2] && p[1] > box[1] && p[1] < box[3]));
        if (at && length > 1e-6) best = { at, length, u: [dx / length, dy / length] };
      }
      return best;
    }
    /**
     * The marks of the elements' own words, a number per word in the words' order, and the list of them.
     * @param {Array<{id: number|string, segs: number[], cut?: boolean}>} elements what the drawing shows, each with its lines (metres); of one
     *   word what is cut has its marks before what is seen beyond, and what is both has them where it is cut (P-1146)
     * @param {(id: any) => {text: string, element: any}|null} keyOf an element's word, and how IFC names it
     * @param {{scale: number, k?: number, box?: number[]|null, taken?: number[][]}} o the texts' size, the part shown, and the boxes on
     *   the paper [x0, y0, x1, y1] (mm, y down, from the drawing's origin) where something else is written
     * @returns {{marks: Array<{n: number, text: string, element: any, at: number[], to: number[]}>, list: Array<{n: number, text: string}>}}
     */
    function marksOf(elements, keyOf, o) {
      const f = 1000 / o.scale; const k = Math.max(1, o.k || 1); const r = RADIUS * k;
      const words = new Map(); const cuts = new Set(elements.filter((e) => e.cut).map((e) => e.id));
      for (const e of elements) {
        if (!e.cut && cuts.has(e.id)) continue;
        const key = keyOf(e.id); const text = key ? clean(key.text) : '';
        const a = text ? anchorOf(e.segs, o.box) : null;
        if (!a) continue;
        if (!words.has(text)) words.set(text, []);
        words.get(text).push(Object.assign(a, { element: key.element, cut: !!e.cut }));
      }
      const list = Array.from(words.keys()).sort((a, b) => a.localeCompare(b, i18n.locale(), { numeric: true })).slice(0, MOST_KEYS).map((text, i) => ({ n: i + 1, text }));
      const taken = (o.taken || []).slice(); const marks = [];
      const mm = (p) => [p[0] * f, -p[1] * f];
      const boxOf = (c) => [c[0] - r - 0.4, c[1] - r - 0.4, c[0] + r + 0.4, c[1] + r + 0.4];
      /** Puts a mark for an element: square to its line first, then slanting; `anyway` where nothing is free. */
      const put = (key, e, anyway) => {
        const p = mm(e.at); const u = [e.u[0], -e.u[1]]; const n = [-u[1], u[0]]; const s = Math.SQRT1_2;
        const ways = [[n, 1], [n, -1]].map(([v, d]) => [v[0] * d, v[1] * d]).concat([[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [(n[0] * a + u[0] * b) * s, (n[1] * a + u[1] * b) * s]));
        const places = REACH.flatMap((reach) => ways.map((w) => [p[0] + w[0] * reach * k, p[1] + w[1] * reach * k]));
        // The first place that is free, or the nearest when none is.
        const c = places.find((q) => !taken.some((b) => meets(b, boxOf(q)))) || (anyway ? places[0] : null);
        if (!c) return false;
        taken.push(boxOf(c));
        marks.push({ n: key.n, text: key.text, element: e.element, at: [r3(c[0] / f), r3(-c[1] / f)], to: e.at.map(r3), paper: p });
        return true;
      };
      for (const key of list) words.get(key.text).sort((a, b) => Number(b.cut) - Number(a.cut) || b.length - a.length);
      // One of each first, so that every line of the list is on the drawing; then more of them, well apart.
      for (const key of list) { const all = words.get(key.text); if (!all.some((e) => put(key, e, false))) put(key, all[0], true); }
      for (const key of list) {
        for (const e of words.get(key.text)) {
          if (marks.length >= MOST) break;
          const p = mm(e.at);
          if (e.length * f < LEAST || marks.some((m) => m.n === key.n && Math.hypot(m.paper[0] - p[0], m.paper[1] - p[1]) < APART)) continue;
          put(key, e, false);
        }
      }
      return { marks: marks.map(({ paper: _paper, ...m }) => m), list };
    }
    /** The drawing's own texts as marks: the same text the same number, in the order they were written. @param {any[]} notes @param {{scale: number, k?: number}} o */
    function marksOfNotes(notes, o) {
      const numbers = new Map(); const r = (RADIUS * Math.max(1, o.k || 1) * o.scale) / 1000;
      const marks = (notes || []).map((x) => { const text = clean(x.text); if (!numbers.has(text)) numbers.set(text, numbers.size + 1); return { n: numbers.get(text), text, element: null, at: [r3(x.at[0] + r), x.at[1]], to: x.to || null }; });
      return { marks, list: Array.from(numbers, ([text, n]) => ({ n, text })) };
    }
    /** A circle as a path, which every context has: the sheet's and the CAD file's. */
    function circle(ctx, x, y, r) {
      ctx.beginPath();
      for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; const p = [x + r * Math.cos(a), y + r * Math.sin(a)]; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
      ctx.closePath();
    }
    function drawNumber(ctx, x, y, r, n, h) {
      ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = INK;
      circle(ctx, x, y, r); ctx.fillStyle = PAPER; ctx.fill(); circle(ctx, x, y, r); ctx.stroke();
      ctx.fillStyle = INK; ctx.font = h.font(h.SIZE.small, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /**
     * The marks on the drawing, each with its leader to a dot on what it is about. The column is not in a CAD drawing in natural
     * size: there each mark has its words beside it.
     */
    function drawMarks(ctx, toMm, marks, h) {
      const r = RADIUS * Math.max(1, h.k || 1);
      ctx.layer = 'KEYNOTES';
      for (const m of marks) {
        const c = toMm(m.at); const q = m.to ? toMm(m.to) : null;
        if (q) {
          const len = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
          ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = INK; ctx.fillStyle = INK;
          if (len > r) { ctx.beginPath(); ctx.moveTo(c[0] + ((q[0] - c[0]) * r) / len, c[1] + ((q[1] - c[1]) * r) / len); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
          circle(ctx, q[0], q[1], 0.45); ctx.fill();
        }
        drawNumber(ctx, c[0], c[1], r, m.n, h);
        if (ctx.layered) { ctx.font = h.font(h.SIZE.small); ctx.textBaseline = 'middle'; ctx.fillText(m.text, c[0] + r + 0.8, c[1]); ctx.textBaseline = 'alphabetic'; }
      }
    }
    /** The marks as the labels of a drawing in IFC (create_drawing), with the words in full, since the column is not there. @param {any[]} marks @param {number} scale @param {number} k @param {(text: string, scale: number, k: number) => number[]} extentOf @param {(p: number[]) => number[]} at3 */
    function labelsOf(marks, scale, k, extentOf, at3) {
      const r = (RADIUS * Math.max(1, k) * scale) / 1000;
      return marks.map((m) => {
        const text = `${m.n}: ${m.text}`.slice(0, LENGTH); const len = Math.hypot(m.to[0] - m.at[0], m.to[1] - m.at[1]);
        const out = /** @type {any} */ ({ element: m.element, text, position: at3(m.at), extent: extentOf(text, scale, k) });
        if (len > r + 0.001) out.leader = [[m.at[0] + ((m.to[0] - m.at[0]) * r) / len, m.at[1] + ((m.to[1] - m.at[1]) * r) / len], m.to].map(at3);
        return out;
      });
    }
    /** The numbers and what they say, as a section of the column. @param {Array<{n: number, text: string}>} list */
    const keynoteSection = (list) => ({ heading: t('drawing.keynotes'), lines: list.length ? [] : [t('drawing.keynotes.none')],
      items: list.map((x) => ({ key: 'n' + x.n, alt: String(x.n), text: x.text, draw: (ctx, _w, h, help) => drawNumber(ctx, RADIUS + 0.2, h / 2, RADIUS, x.n, help) })) });

    // ---- the legend -------------------------------------------------------------------------------------------------------------
    const sorted = (names) => Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, i18n.locale()));
    /** A line across a swatch. */
    const lineItem = (key, width, color = INK, dash = []) => ({ key, alt: t('plan.sheet.mark.line'), text: t('drawing.legend.' + key), draw: (ctx, w, h) => {
      ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke(); ctx.setLineDash([]);
    } });
    /** A material's hatching in a framed swatch; its names together when several look the same. */
    const hatchItem = (paint, names) => ({ key: 'hatch|' + JSON.stringify([paint.fill, paint.lines]), paint, names, alt: t('plan.sheet.mark.pattern'), text: t('drawing.legend.material', { names: names.join(', ') }), draw: (ctx, w, h) => {
      const ring = [[0, 0], [w, 0], [w, h], [0, h]];
      const path = () => { ctx.beginPath(); ring.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
      ctx.setLineDash([]);
      if (paint.fill) { path(); ctx.fillStyle = paint.fill; ctx.fill(); }
      for (const set of paint.lines) {
        const segs = hatch.linesOver([ring.slice().reverse()], set); ctx.lineWidth = set.width; ctx.strokeStyle = set.color; ctx.beginPath();
        for (let i = 0; i + 3 < segs.length; i += 4) { ctx.moveTo(segs[i], segs[i + 1]); ctx.lineTo(segs[i + 2], segs[i + 3]); }
        ctx.stroke();
      }
      path(); ctx.lineWidth = 0.18; ctx.strokeStyle = INK; ctx.stroke();
    } });
    /**
     * What the drawing's lines and hatchings mean, only what is on it.
     * @param {{cuts?: any[], cut?: boolean, seen?: any[], above?: any[], style: (id: any) => any, paint?: ((material: string) => any)|null, doors?: boolean, sections?: boolean,
     *   details?: boolean, crop?: boolean, grid?: boolean, levels?: boolean, ground?: string[], hidden?: any, keynotes?: boolean, look?: any}} o
     *   what the drawing cuts, sees and has over its cut; hidden the hidden lines' look when it has them; ground the kinds of its lines
     */
    function legendSection(o) {
      const items = []; const looks = new Map();
      for (const c of o.cuts || []) {
        if (c.told) continue;
        const own = o.style(c.id);
        if (own.paint !== undefined) { if (own.paint && own.material) { const key = JSON.stringify([own.paint.fill, own.paint.lines]); if (!looks.has(key)) looks.set(key, { paint: own.paint, names: new Set() }); looks.get(key).names.add(clean(own.material)); } continue; }
        const names = c.stack ? c.stack.layers.map((l) => l.material) : [own.material];
        for (const name of names) {
          const paint = name && o.paint ? o.paint(name) : null;
          if (!paint || !(paint.fill || paint.lines.length)) continue;
          const key = JSON.stringify([paint.fill, paint.lines]);
          if (!looks.has(key)) looks.set(key, { paint, names: new Set() });
          looks.get(key).names.add(clean(name));
        }
      }
      for (const x of looks.values()) items.push(hatchItem(x.paint, sorted(Array.from(x.names))));
      if (o.cut || (o.cuts || []).length) items.push(lineItem('cut', o.look && o.look.cut ? o.look.cut : 0.5, o.look && o.look.ink ? o.look.ink : INK));
      if ((o.seen || []).some((e) => e.edges.length)) items.push(lineItem('seen', o.look && o.look.seen ? o.look.seen : 0.25, o.look && o.look.ink ? o.look.ink : INK));
      if ((o.above || []).some((e) => e.edges.length)) items.push(lineItem('above', 0.18, INK, [2, 1]));
      if (o.hidden && (o.seen || []).some((e) => e.dark && e.dark.length)) items.push(lineItem('hidden', o.hidden.width, INK, o.hidden.dash));
      const marks = new Map();
      for (const e of [...(o.cuts || []), ...(o.seen || []), ...(o.above || [])]) { const s = o.style(e.id); if (s.mark && !marks.has(s.mark)) marks.set(s.mark, s); }
      for (const mark of ['new', 'demolish']) if (marks.has(mark)) items.push(lineItem(mark, 0.5, marks.get(mark).color, marks.get(mark).dash));
      if (o.doors) items.push({ key: 'door', alt: t('plan.sheet.mark.symbol'), text: t('drawing.legend.door'), draw: (ctx, w, h) => {
        const x = w / 2 - h / 2; ctx.setLineDash([]); ctx.lineWidth = 0.18; ctx.strokeStyle = INK; ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x, 0);
        for (let i = 0; i <= 12; i++) { const a = (i * Math.PI) / 24; const p = [x + h * Math.sin(a), h - h * Math.cos(a)]; if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
      } });
      for (const name of ['outlet', 'data', 'switch', 'light', 'smoke']) if ((o.signs || []).includes(name)) items.push({ key: 'sign.' + name, alt: t('plan.sheet.mark.symbol'), text: t('devices.symbol.' + name), draw: (ctx, w, h) => {
        ctx.setLineDash([]); ctx.lineWidth = 0.25; ctx.strokeStyle = INK; ctx.beginPath();
        for (const line of devices.linesOf(name, [w / 2, 0], [0, 1], h)) line.forEach(([x, y], i) => { if (i) ctx.lineTo(x, h - y); else ctx.moveTo(x, h - y); });
        ctx.stroke();
      } });
      if (o.sections) items.push(lineItem('section', 0.18, INK, [6, 1.2, 0.8, 1.2]));
      if (o.grid) items.push(lineItem('grid', 0.13, INK, [4, 1, 0.5, 1]));
      for (const kind of o.ground || []) items.push(lineItem('ground.' + kind, kind === 'old' ? 0.35 : 0.7, INK, kind === 'old' ? [4, 1.2] : []));
      if (o.levels) items.push(lineItem('level', 0.18, INK, [3, 1.5]));
      if (o.details) items.push(lineItem('detail', 0.35, INK, [3, 1.2]));
      if (o.crop) items.push(lineItem('crop', 0.13, INK, [4, 1, 0.5, 1]));
      if (o.keynotes) items.push({ key: 'keynote', alt: t('plan.sheet.mark.symbol'), text: t('drawing.legend.keynote'), draw: (ctx, w, h, help) => drawNumber(ctx, w / 2, h / 2, RADIUS, 1, help) });
      return { heading: t('drawing.legend'), legend: true, lines: [], items };
    }
    /** Several drawings' legends as one: each look once, the materials that share one together. @param {any[]} list legendSection's */
    function joinedLegend(list) {
      const items = new Map();
      for (const s of list) for (const it of s.items) {
        const was = items.get(it.key);
        if (!was) items.set(it.key, it);
        else if (was.names) items.set(it.key, hatchItem(was.paint, sorted(was.names.concat(it.names))));
      }
      return Object.assign({}, list[0], { items: Array.from(items.values()) });
    }

    // ---- the revisions ----------------------------------------------------------------------------------------------------------
    /** @param {Array<{revision: string, date: string, text: string}>} rows data/model-drawings revisionRows' */
    const revisionSection = (rows) => ({ heading: t('drawing.revisions'), lines: rows.length ? [] : [t('drawing.revisions.none')],
      table: rows.length ? { head: [t('drawing.revisions.revision'), t('drawing.revisions.date'), t('drawing.revisions.text')], widths: [0.16, 0.26, 0.58], rows: rows.map((r) => [r.revision, r.date, r.text]) } : undefined });

    return { RADIUS, MOST, anchorOf, circle, marksOf, marksOfNotes, drawMarks, labelsOf, keynoteSection, legendSection, joinedLegend, revisionSection };
  });
})();
