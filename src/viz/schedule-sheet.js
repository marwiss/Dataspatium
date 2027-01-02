// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's schedule on drawing sheets (P-132): a drawing of the kind `schedule` (data/model-drawings) keeps the schedule's definition
 * (analysis/schedule), counted from the model when the sheets are drawn, so that the table and the drawings are of the same version.
 * The table stands in the A3 sheet's frame (viz/plan-sheet) with its columns as wide as their texts need, longer texts on more lines,
 * the header repeated and the total last; what one sheet does not hold goes on to the next. A heading among the rows (P-817) spans the
 * table and stays with the row it stands over. The sheet's column says which rows it has
 * and what the schedule covers (analysis/quantity-coverage). Units are millimetres on the paper.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/schedule-sheet', ['analysis/schedule', 'analysis/quantity-list', 'analysis/quantity-coverage', 'viz/plan-sheet', 'viz/plan-font', 'ui/i18n'], (schedule, lists, coverage, planSheet, planFont, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** The table's place in the sheet's frame, its cells' room and the widest a column is before the others have what they need (mm). */
    const EDGE = 4; const PAD = 1.2; const WIDEST = 80; const NARROWEST = 8;
    /** The text's size, and the smaller one of a table too wide for it (points). */
    const SIZE = 8; const SMALL = 6.5;
    /** The most lines in a cell; a longer text ends with an ellipsis. */
    const LINES = 12;
    /** The most sheets a schedule takes; the last one then says how many of the rows it reached. */
    const MOST = 100;
    const { widthOf } = planFont;
    /** What rounding may take from a column as wide as its own word (mm): without it Rum was broken into Ru and m. */
    const HAIR = 0.001;
    /** A text on lines no wider than `width`; a word too long for a line is broken. */
    function wrap(text, size, width, bold = false) {
      const out = []; let line = ''; width += HAIR;
      const put = (word) => {
        const next = line ? `${line} ${word}` : word;
        if (widthOf(next, size, bold) <= width) { line = next; return; }
        if (line) { out.push(line); line = ''; }
        let rest = word;
        while (rest.length > 1 && widthOf(rest, size, bold) > width) {
          let n = Math.max(1, Math.floor((rest.length * width) / widthOf(rest, size, bold)));
          while (n > 1 && widthOf(rest.slice(0, n), size, bold) > width) n--;
          out.push(rest.slice(0, n)); rest = rest.slice(n);
        }
        line = rest;
      };
      for (const word of String(text).split(/\s+/).filter(Boolean)) { put(word); if (out.length > LINES) break; }
      if (line) out.push(line);
      return out.length > LINES ? out.slice(0, LINES - 1).concat([out[LINES - 1].replace(/.$/u, '…')]) : out;
    }

    /**
     * The table laid out for the sheets' frame: its columns' widths and per sheet its rows as lines.
     * @param {{heads: string[], rows: string[][], numeric: boolean[], total: boolean, kinds?: string[], levels?: number[]}} table texts; `total` when the
     *   last row is the sum; `kinds` what each row is (analysis/schedule-outline) and `levels` how deep a heading stands
     * @param {{w: number, h: number}} frame the frame (mm)
     * @returns {{size: number, widths: number[], head: {cells: string[][], h: number}, pages: Array<{rows: Array<{cells: string[][], h: number, bold: boolean, indent?: number}>, from: number, to: number}>, count: number}}
     */
    function layout(table, frame) {
      const room = frame.w - 2 * EDGE;
      const kinds = table.kinds || table.rows.map((_r, k) => (table.total && k === table.rows.length - 1 ? 'total' : 'item'));
      const heading = (k) => kinds[k] === 'heading'; const strong = (k) => kinds[k] !== 'item';
      const fit = (size) => {
        const words = (s, bold) => String(s).split(/\s+/).reduce((m, w) => Math.max(m, widthOf(w, size, bold)), 0);
        const widest = table.heads.map((head, i) => {
          let whole = widthOf(head, size, true); let word = words(head, true);
          table.rows.forEach((r, k) => { if (heading(k)) return; whole = Math.max(whole, widthOf(r[i], size, strong(k))); word = Math.max(word, words(r[i], strong(k))); });
          return { whole: Math.max(NARROWEST, Math.min(WIDEST, whole + 2 * PAD)), word: Math.max(NARROWEST, Math.min(WIDEST, word + 2 * PAD)) };
        });
        const sum = (k) => widest.reduce((s, x) => s + x[k], 0);
        if (sum('whole') <= room) return { widths: widest.map((x) => x.whole), holds: true };
        // Between the longest word and the whole text, each as much as the room allows; without room for the words they are broken.
        if (sum('word') <= room) { const k = (room - sum('word')) / (sum('whole') - sum('word')); return { widths: widest.map((x) => x.word + (x.whole - x.word) * k), holds: true }; }
        return { widths: widest.map((x) => (x.word * room) / sum('word')), holds: false };
      };
      let size = SIZE; let got = fit(size);
      if (!got.holds) { size = SMALL; got = fit(size); }
      const lh = size * planSheet.PT * 1.3;
      const lined = (texts, bold) => { const cells = texts.map((s, i) => wrap(s, size, got.widths[i] - 2 * PAD, bold)); return { cells, h: Math.max(1, ...cells.map((c) => c.length)) * lh + 1, bold }; };
      const head = lined(table.heads, true);
      const space = frame.h - 2 * EDGE - head.h;
      const count = kinds.filter((k) => k === 'item').length; const across = got.widths.reduce((s, w) => s + w, 0);
      const laid = table.rows.map((r, k) => {
        if (!heading(k)) return lined(r, strong(k));
        const indent = ((table.levels || [])[k] || 0) * 3; const lines = wrap(r[0], size, across - 2 * PAD - indent, true);
        return { cells: r.map((_x, i) => (i ? [] : lines)), h: Math.max(1, lines.length) * lh + 1, bold: true, indent };
      });
      const pages = [{ rows: [], from: 1, to: 0 }];
      let used = 0; let done = 0;
      for (let k = 0; k < laid.length; k++) {
        // A heading needs room for the row it stands over as well.
        let need = laid[k].h;
        for (let n = k; heading(n) && n + 1 < laid.length; n++) need += laid[n + 1].h;
        if (used + need > space && used > 0 && !(k && heading(k) && heading(k - 1))) {
          if (pages.length === MOST) break;
          pages.push({ rows: [], from: Math.min(done + 1, count), to: done }); used = 0;
        }
        const page = pages[pages.length - 1];
        page.rows.push(laid[k]); used += laid[k].h;
        if (kinds[k] === 'item') page.to = ++done;
      }
      return { size, widths: got.widths, head, pages, count };
    }

    /** One sheet's part of the table, in the frame. */
    function drawTable(ctx, h, laid, page, numeric) {
      const lh = laid.size * h.PT * 1.3; const x0 = h.frame.x + EDGE; const right = x0 + laid.widths.reduce((s, w) => s + w, 0);
      let y = h.frame.y + EDGE;
      const rule = (at, width) => { ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x0, at); ctx.lineTo(right, at); ctx.stroke(); };
      ctx.layer = 'SCHEDULES';
      ctx.setLineDash([]); ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000'; ctx.textBaseline = 'alphabetic';
      // A cell is an element of the PDF's table (viz/plan-sheet); in a CAD file it is only drawn.
      const tagged = h.tagged || ((_ctx, _tag, draw) => draw()); let no = 0;
      const write = (row) => {
        ctx.font = h.font(laid.size, row.bold);
        let x = x0;
        row.cells.forEach((lines, i) => {
          const right = numeric[i] && row.indent === undefined;
          ctx.textAlign = right ? 'right' : 'left';
          tagged(ctx, no ? 'TD' : 'TH', () => lines.forEach((line, k) => ctx.fillText(line, right ? x + laid.widths[i] - PAD : x + PAD + (row.indent || 0), y + 0.5 + (k + 0.8) * lh)), { row: no });
          x += laid.widths[i];
        });
        y += row.h; no++;
      };
      rule(y, 0.35);
      write(Object.assign({ bold: true }, laid.head));
      rule(y, 0.35);
      for (const row of page.rows) { if (row.bold) rule(y, 0.25); write(row); rule(y, 0.09); }
      ctx.textAlign = 'left';
    }

    /**
     * The schedule's sheets as the options of viz/plan-sheet.build, without their numbers (viz/model-sheets sets `site.page`).
     * @param {string} modelId @param {any} definition analysis/schedule's
     * @param {(what: string) => any[]} titleOf the title block's rows for the schedule's name @param {string} model the model's name
     * @returns {Promise<any[]>}
     */
    async function sheetsOf(modelId, definition, titleOf, model) {
      const out = await lists.compute(modelId, definition, schedule.TOOL);
      const def = out.definition; const name = def.name || t('drawing.schedule');
      const paper = schedule.paperOf(def, out.columns, out.rows);
      const numeric = paper.columns.map((c) => c.type === 'number' || c.type === 'integer');
      const frame = planSheet.frameOf('A3');
      const laid = layout({ heads: paper.columns.map((c) => c.label || c.name), rows: paper.rows, numeric, total: def.grandTotal && paper.rows.length > 0, kinds: paper.kinds, levels: paper.levels }, frame);
      const n = (v) => i18n.formatNumber(v);
      const covers = coverage.lines(out.coverage);
      const reached = laid.pages[laid.pages.length - 1].to;
      return laid.pages.map((page, k) => {
        const lines = [laid.count ? t('drawing.schedule.rows', { from: n(page.from), to: n(page.to), n: n(laid.count) }) : t('drawing.schedule.none'), t('drawing.schedule.decl')];
        if (reached < laid.count && k === laid.pages.length - 1) lines.push(t('drawing.schedule.cut', { n: n(laid.count - reached) }));
        return {
          rows: [], info: {}, title: model, paper: 'A3', scale: 1000, grid: false, ground: [],
          site: { focus: [0, 0, frame.w, frame.h], structured: true, scale: false, north: false, declaration: [], title: titleOf(name),
            sections: [{ heading: name, lines }, ...(k === 0 ? [{ heading: t('coverage.title'), lines: covers }] : [])],
            draw: (ctx, _toMm, h) => drawTable(ctx, h, laid, page, numeric) },
          label: laid.pages.length > 1 ? `${name} (${k + 1}/${laid.pages.length})` : name,
          // What the sheet shows, for the form and the tests.
          facts: { rows: laid.count, from: page.from, to: page.to, pages: laid.pages.length, size: laid.size, widths: laid.widths },
        };
      });
    }
    return { layout, wrap, widthOf, drawTable, sheetsOf };
  });
})();
