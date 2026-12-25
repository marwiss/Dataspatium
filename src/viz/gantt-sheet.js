// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A work schedule on drawing sheets (P-962): the tasks with their days to the left and their bars in time to the right, in the frame
 * and with the title block of the drawings (viz/plan-sheet). What one sheet does not hold goes on to the next, with the same axis. The
 * bars are told apart by shade and outline too, so that a print in black and white can be read. Units are millimetres on the paper.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/gantt-sheet', ['data/model-schedule', 'viz/plan-sheet', 'viz/plan-font', 'ui/i18n'], (schedule, planSheet, planFont, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    const EDGE = 4; const ROW = 5.5; const HEAD = 7; const SIZE = 8; const DATE = 19; const BAR = 2.8; const INDENT = 3;
    const PAPERS = ['A3', 'A2', 'A1'];
    const INK = '#000000'; const THIN = '#9a9a9a'; const GRID = '#dcdcdc';
    /** The bars' colours by what the task does with its elements (data/model-schedule workOf). */
    const FILL = { make: '#8fb996', take: '#e0a899', work: '#b9c4d6' };
    /** The most sheets; the last then says how many tasks are left out. */
    const MOST = 60;

    /** A text on one line no wider than `width`. */
    function cut(text, width, bold) {
      let s = String(text);
      if (planFont.widthOf(s, SIZE, bold) <= width) return s;
      while (s.length > 1 && planFont.widthOf(s + '…', SIZE, bold) > width) s = s.slice(0, -1);
      return s.trimEnd() + '…';
    }
    /** How a task is drawn, in a box of the height `h` about the line `y`. */
    function bar(ctx, x0, x1, y, k, o) {
      ctx.setLineDash([]); ctx.strokeStyle = INK;
      if (k.milestone && !k.children.length) {
        const r = BAR * 0.6; ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(x0, y - r); ctx.lineTo(x0 + r, y); ctx.lineTo(x0, y + r); ctx.lineTo(x0 - r, y); ctx.closePath(); ctx.fill(); return;
      }
      const w = Math.max(0.4, x1 - x0);
      if (k.children.length) { ctx.fillStyle = INK; ctx.fillRect(x0, y - 0.6, w, 1.2); return; }
      ctx.fillStyle = FILL[schedule.workOf(k.type)]; ctx.fillRect(x0, y - BAR / 2, w, BAR);
      if (k.completion) { ctx.fillStyle = INK; ctx.fillRect(x0, y - 0.35, w * Math.max(0, Math.min(1, k.completion)), 0.7); }
      ctx.lineWidth = o.critical ? 0.5 : 0.13; ctx.strokeRect(x0, y - BAR / 2, w, BAR);
    }

    /**
     * The sheets laid out: the rows of each and the days across. @param {any} model data/model-schedule's read @param {number} id the schedule
     * @param {{w: number, h: number}} frame @param {{folded?: Set<number>, base?: Map<number, any>|null}} [o]
     * @returns {{pages: Array<Array<{task: any, depth: number}>>, span: [number, number], count: number, left: number}|null} null without a day
     */
    function layout(model, id, frame, o = {}) {
      const rows = schedule.rowsOf(model, id, o.folded || new Set()); const span = schedule.spanOf(rows.map((r) => r.task).concat(o.base ? [...o.base.values()] : []));
      if (!span) return null;
      const each = Math.max(1, Math.floor((frame.h - 2 * EDGE - HEAD) / ROW)); const pages = [];
      for (let i = 0; i < rows.length && pages.length < MOST; i += each) pages.push(rows.slice(i, i + each));
      return { pages, span, count: rows.length, left: Math.max(0, rows.length - each * MOST) };
    }

    function draw(ctx, h, rows, span, o) {
      const f = h.frame; const x0 = f.x + EDGE; const y0 = f.y + EDGE; const right = f.x + f.w - EDGE; const names = Math.min(110, (f.w - 2 * EDGE) * 0.3); const from = x0 + names + 2 * DATE; const bottom = y0 + HEAD + rows.length * ROW;
      const at = (day) => from + 2 + ((day - span[0]) / (span[1] - span[0] + 1)) * (right - from - 4);
      const tagged = h.tagged || ((_c, _t, go) => go()); const line = (ax, ay, bx, by) => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); };
      ctx.layer = 'SCHEDULES'; ctx.setLineDash([]); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      // The axis, then the bars, then the words over them.
      ctx.strokeStyle = GRID; ctx.lineWidth = 0.13; ctx.fillStyle = INK; ctx.font = h.font(6.5);
      const marks = schedule.ticks(span[0], span[1], Math.max(4, Math.floor((right - from) / 16)));
      for (const m of marks) { const x = at(m.day); line(x, y0 + HEAD, x, bottom); if (x + planFont.widthOf(m.label, 6.5) < right) ctx.fillText(m.label, x + 0.6, y0 + HEAD - 1.8); }
      const y = (i) => y0 + HEAD + (i + 0.5) * ROW; const place = new Map(rows.map((r, i) => [r.task.id, i])); const days = (k) => [k.start !== null ? k.start : k.finish, k.finish !== null ? k.finish : k.start];
      ctx.strokeStyle = THIN; ctx.lineWidth = 0.18;
      rows.forEach(({ task: k }, i) => {
        for (const a of k.after) {
          const j = place.get(a.id); if (j === undefined) continue;
          const [ps, pf] = days(rows[j].task); const [ks, kf] = days(k); if (ps === null || ks === null) continue;
          const p = rows[j].task; const ax = p.milestone && !p.children.length ? at(ps + 0.5) : /^START_/.test(a.type) ? at(ps) : at(pf + 1); const bx = k.milestone && !k.children.length ? at(ks + 0.5) : /_FINISH$/.test(a.type) ? at(kf + 1) : at(ks);
          const turn = y(j) + (i > j ? 1 : -1) * ROW * 0.45;
          ctx.beginPath(); ctx.moveTo(ax, y(j)); ctx.lineTo(ax, turn); ctx.lineTo(bx, turn); ctx.lineTo(bx, y(i)); ctx.stroke();
        }
      });
      rows.forEach(({ task: k }, i) => {
        const [s, e] = days(k); const was = o.base ? o.base.get(k.id) : null; const slack = o.path ? o.path.get(k.id) : null;
        if (was && was.start !== null && was.finish !== null) { ctx.fillStyle = THIN; ctx.fillRect(at(was.start), y(i) + BAR / 2 + 0.2, at(was.finish + 1) - at(was.start), 0.7); }
        if (s === null) return;
        const point = k.milestone && !k.children.length;
        if (slack && slack.total > 0) { ctx.strokeStyle = THIN; ctx.lineWidth = 0.35; const to = at(Math.min(slack.finish, span[1]) + (point ? 0.5 : 1)); line(point ? at(s + 0.5) : at(e + 1), y(i), to, y(i)); }
        bar(ctx, point ? at(s + 0.5) : at(s), at(e + 1), y(i), k, { critical: o.critical(k) });
      });
      ctx.fillStyle = INK; ctx.strokeStyle = INK;
      const words = (cells, i, bold, tag) => { ctx.font = h.font(SIZE, bold); const base = (i ? y(i - 1) : y0 + HEAD - ROW / 2) + SIZE * h.PT * 0.35; cells.forEach(([text, x]) => tagged(ctx, tag, () => { if (text) ctx.fillText(text, x, base); }, { row: i })); };
      ctx.lineWidth = 0.35; line(x0, y0, right, y0); line(x0, y0 + HEAD, right, y0 + HEAD);
      words([[t('schedule4d.col.namn'), x0 + 1], [t('schedule4d.start'), x0 + names], [t('schedule4d.finish'), x0 + names + DATE]], 0, true, 'TH');
      ctx.strokeStyle = GRID; ctx.lineWidth = 0.13; rows.forEach((_r, i) => line(x0, y0 + HEAD + (i + 1) * ROW, right, y0 + HEAD + (i + 1) * ROW)); line(from, y0, from, bottom);
      ctx.strokeStyle = INK;
      rows.forEach(({ task: k, depth }, i) => {
        const bold = k.children.length > 0; const x = x0 + 1 + Math.min(depth, 10) * INDENT; const [s, e] = days(k); const label = [k.identification, k.name || (k.identification ? '' : '#' + k.id)].filter(Boolean).join(' ');
        words([[cut(label, x0 + names - x - 2, bold), x], [s === null ? '' : schedule.textOf(s), x0 + names], [e === null ? '' : schedule.textOf(e), x0 + names + DATE]], i + 1, bold, 'TD');
      });
      ctx.textAlign = 'left';
    }

    /**
     * The schedule's sheets as the options of viz/plan-sheet.build, one a sheet. @param {any} model @param {number} id the schedule
     * @param {{name: string, paper?: string, folded?: Set<number>, path?: Map<number, any>|null, base?: Map<number, any>|null, critical?: (k: any) => boolean, titleOf?: (what: string) => any[]}} o name: the model's; titleOf: the title block of the model's drawings (viz/model-sheets) in place of its own;
     *   folded, path, base, critical: what Tidplan shows: tasks folded, the floats counted, the plan compared with and which tasks are critical
     * @returns {Promise<{sheets: any[], title: string, tasks: number, left: number}|null>} null for a schedule without days
     */
    async function optionsOf(model, id, o) {
      await planFont.load();
      const paper = PAPERS.includes(String(o.paper)) ? String(o.paper) : 'A3'; const frame = planSheet.frameOf(paper); const got = layout(model, id, frame, o);
      if (!got) return null;
      const own = model.schedules.find((x) => x.id === id); const name = (own && own.name) || t('schedule4d.unnamed'); const critical = o.critical || ((k) => k.critical); const all = got.pages.flat().map((r) => r.task);
      const sign = (task, more) => (/** @type {any} */ ctx, w, h) => { if (more) more(ctx, w, h); else bar(ctx, task.milestone ? w / 2 : 0.5, w - 1, h / 2, Object.assign({ milestone: false, children: [], completion: null, type: 'CONSTRUCTION' }, task), { critical: !!task.critical }); };
      const flat = (y, d) => (ctx, w, h) => { ctx.fillStyle = THIN; ctx.fillRect(0.5, h / 2 + y, w - 1.5, d); };
      const has = (f) => all.some((k) => !k.children.length && f(k)); const type = (kind) => (k) => !k.milestone && k.start !== null && schedule.workOf(k.type) === kind;
      const items = [[has(type('make')), 'make', sign({})], [has(type('take')), 'take', sign({ type: 'DEMOLITION' })], [has(type('work')), 'work', sign({ type: 'MAINTENANCE' })], [has(critical), 'critical', sign({ critical: true })],
        [has((k) => k.completion > 0), 'done', sign({ completion: 0.6 })], [all.some((k) => k.children.length), 'summary', sign({ children: [1] })], [has((k) => k.milestone), 'milestone', sign({ milestone: true })],
        [!!o.path, 'float', sign({}, flat(-0.2, 0.4))], [!!o.base, 'base', sign({}, flat(0, 0.7))]].filter(([on]) => on).map(([, key, go]) => ({ alt: t('ganttsheet.key.' + key), text: t('ganttsheet.key.' + key), draw: go }));
      const n = (v) => i18n.formatNumber(v);
      const sheets = got.pages.map((rows, i) => ({ rows: [], info: {}, title: name, paper, scale: 1000, grid: false, ground: [],
        site: { focus: [0, 0, frame.w, frame.h], structured: true, scale: false, north: false, declaration: [], page: t('drawing.page', { n: i + 1, of: got.pages.length }),
          title: o.titleOf ? o.titleOf(name) : [{ text: t('schedule4d.title').toLocaleUpperCase(i18n.locale()), size: 'status', bold: true, gap: 1, tag: 'H1' }, { text: o.name, size: 'name', bold: true, gap: 1, tag: 'P' }, { text: name, gap: 1 }, { text: t('plan.sheet.printed', { date: i18n.formatDate() }), gap: 1.5 }],
          sections: [{ heading: name, lines: [t('ganttsheet.span', { from: schedule.textOf(got.span[0]), to: schedule.textOf(got.span[1]) }), t('ganttsheet.tasks', { n: n(all.length) })].concat(got.left ? [t('ganttsheet.left', { n: n(got.left) })] : []) }, { heading: t('ganttsheet.keys'), items }],
          draw: (ctx, _toMm, h) => draw(ctx, h, rows, got.span, { path: o.path, base: o.base, critical }) },
        label: got.pages.length > 1 ? `${name} (${i + 1}/${got.pages.length})` : name, facts: { rows: all.length, pages: got.pages.length } }));
      return { sheets, title: `${t('schedule4d.title')} ${name}`, tasks: all.length, left: got.left };
    }
    /**
     * The schedule's sheets, built. @param {any} model @param {number} id the schedule @param {any} o as optionsOf's
     * @returns {Promise<{pages: string[], sizes: Array<{width: number, height: number}>, width: number, height: number, title: string, tasks: number, left: number}|null>} null for a schedule without days
     */
    async function sheetsOf(model, id, o) {
      const got = await optionsOf(model, id, o); if (!got) return null;
      const built = got.sheets.map((x) => planSheet.build(x));
      return { pages: built.flatMap((b) => b.pages), sizes: built.flatMap((b) => b.pages.map(() => ({ width: b.width, height: b.height }))), width: built[0].width, height: built[0].height, title: got.title, tasks: got.tasks, left: got.left };
    }
    return { PAPERS, layout, optionsOf, sheetsOf, toPdf: (/** @type {any} */ sheet) => planSheet.toPdf(sheet, { title: sheet.title }) };
  });
})();
