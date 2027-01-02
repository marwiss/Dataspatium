// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the one who makes the ventilation control (OVK) needs (P-3352): the papers the general advice OVKAR names (BFS 2012:7), each there or not among the documents the model refers to, and
 * a PDF on drawing sheets with that list, the systems, the units, the terminals with their designed flows, the flow diagram and a plan of each storey with ventilation. All is read from the
 * model and nothing is written to it. A paper that is not there may still be in the building; the app never says that what it draws is an as-built drawing, nor that anything is approved.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/ventilation-basis', ['data/datasets', 'data/model', 'data/ventilation-control', 'data/log-events', 'data/control-due', 'viz/model-sheets', 'viz/schedule-sheet', 'viz/plan-sheet', 'viz/plan-font', 'viz/sheet-numbers', 'platform/files', 'ui/i18n'], (datasets, model, ovk, logEvents, controlDue, sheetsMod, scheduleSheet, planSheet, planFont, numbers, files, i18n) => {
    const t = i18n.t; const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/_/g, ' ').trim();
    /** The papers by what they are called, in Swedish, English or German; `all`: wanted also for S and F, where the operating card is enough. @type {Array<{id: string, re: RegExp, kind?: string, all?: boolean}>} */
    const PAPERS = [
      { id: 'orientation', re: /orienteringsplan|orienteringsritning|key plan|location plan|übersichtsplan/iu }, { id: 'overview', re: /översiktsschema|overview diagram|system overview|übersichtsschema/iu }, { id: 'card', re: /drift(?:s)?kort|operating card|betriebskarte/iu, all: true },
      { id: 'flow', re: /flödesschema|flödesdiagram|flow (?:diagram|chart)|(?:durch)?flussschema|strömungsschema/iu }, { id: 'function', re: /funktionsanvisning|funktionsbeskrivning|driftinstruktion|functional (?:description|instruction)|funktionsbeschreibung/iu },
      { id: 'care', re: /skötselanvisning|skötselinstruktion|maintenance (?:instruction|manual)|wartungsanleitung/iu, kind: 'operation' }, { id: 'protocol', re: /protokoll|protocol|inspection (?:record|report)/iu, kind: 'ovk', all: true },
    ];
    const fileOf = (link) => { const last = clean(link).split(/[?#]/)[0].split('/').pop() || ''; try { return decodeURIComponent(last); } catch (_e) { return last; } };
    /** The papers of the list, each with the documents that are it. Pure. @param {any[]} papers analysis/logbook-documents' @param {boolean} [few] S or F alone @returns {Array<{id: string, name: string, found: string[]}>} */
    function listOf(papers, few = false) {
      const has = (p, x) => { const named = [x.name, x.number, fileOf(x.location)].some((v) => p.re.test(clean(v))); const kind = !!p.kind && (x.kinds || []).includes(p.kind); return p.id === 'protocol' ? named && kind : named || kind; };
      return PAPERS.filter((p) => p.all || !few).map((p) => ({ id: p.id, name: t('ovk.basis.paper.' + p.id), found: papers.filter((x) => has(p, x)).map((x) => clean(x.name) || clean(x.number)) }));
    }
    const litres = (v) => (typeof v === 'number' ? i18n.formatNumber(v * 1000, { maximumFractionDigits: 1 }) : '–');

    /**
     * What a model has for the control. @param {string} id @param {boolean} [whole] also the units and the terminals, which take longer
     * @returns {Promise<{name: string, papers: Array<{id: string, name: string, found: string[]}>, few: boolean, systems: any[], flows: any}>}
     */
    async function gather(id, whole = false) {
      const ds = await datasets.get(id); const file = await model.original(id); const log = file ? await logEvents.load(file.bytes) : null; const x = await ovk.whole(id, log || undefined); const today = controlDue.today();
      const systems = (x.systems.length ? x.systems : [{ guid: '', name: '' }]).map((s) => { const facts = ovk.factsOf(x.kept, s.guid, x.made); const r = ovk.judge(facts, today); return { name: s.name, system: facts.system, last: r ? r.last : facts.last, next: r ? r.next : '', needed: r ? r.needed : '', parts: s.parts || [] }; });
      const asked = systems.filter((s) => s.needed !== 'no'); const few = asked.length > 0 && asked.every((s) => s.system === 'S' || s.system === 'F');
      const documents = await D.ensure(['analysera'], () => D.require('analysis/logbook-documents')); const got = await documents.gather(id, log);
      const flows = whole ? await D.ensure(['draw'], () => D.require('analysis/room-flows')).then((m) => m.read(id)) : null;
      return { name: ds ? ds.name : '', papers: listOf(got.papers, few), few, systems, flows };
    }

    /** The tables of the sheets. Pure. @param {any} got gather's @returns {Array<{title: string, heads: string[], rows: string[][], numeric: boolean[], note: string}>} */
    function tablesOf(got) {
      const col = (...keys) => keys.map((k) => t('ovk.basis.col.' + k)); const table = (key, heads, rows, from = heads.length) => ({ title: t('ovk.basis.table.' + key), heads, rows, numeric: heads.map((_h, i) => i >= from), note: '' }); const out = [];
      out.push(table('papers', col('paper', 'there', 'name'), got.papers.map((p) => [p.name, t(p.found.length ? 'ovk.basis.there' : 'ovk.basis.not'), p.found.join(', ') || '–'])));
      out.push(table('systems', col('system', 'kind', 'last', 'next'), got.systems.map((s) => [s.name || t('ovk.basis.building'), s.system ? t('ovk.system.' + s.system) : '–', s.last || '–', s.next || '–'])));
      if (got.flows && got.flows.units.length) out.push(table('units', col('unit', 'system', 'flow', 'nominal'), got.flows.units.map((u) => [u.namn || '–', u.system || '–', u.out === null && u.into === null ? '–' : litres(Math.max(u.out || 0, u.into || 0)), litres(u.nominal)]), 2));
      if (got.flows && got.flows.terminals.length) out.push(table('terminals', col('storey', 'room', 'terminal', 'system', 'way', 'flow'), got.flows.terminals.slice().sort((a, b) => a.storey.localeCompare(b.storey, undefined, { numeric: true }) || a.roomName.localeCompare(b.roomName, undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map((x) => [x.storey || '–', x.roomName || '–', x.name || '–', x.system || '–', x.way ? t('ovk.basis.way.' + x.way) : '–', litres(x.flow)]), 5));
      return out;
    }
    const HEAD = 7; const GAP = 6; const EDGE = 4;
    /** The tables on sheets, one after another where there is room, as viz/plan-sheet's options. @param {any} got gather's */
    async function tableSheets(got) {
      await planFont.load(); const frame = planSheet.frameOf('A3'); const pages = /** @type {any[][]} */ ([]); let used = Infinity; const room = frame.h - 2 * EDGE;
      for (const table of tablesOf(got)) {
        const laid = scheduleSheet.layout(Object.assign({ total: false }, table), { w: frame.w, h: frame.h - HEAD });
        laid.pages.forEach((page, i) => {
          const height = HEAD + laid.head.h + page.rows.reduce((s, r) => s + r.h, 0); if (used + height > room) { pages.push([]); used = 0; }
          pages[pages.length - 1].push({ table, laid, page, y: used, more: i > 0 }); used += height + GAP;
        });
      }
      const title = (what) => [{ text: t('ovk.basis.title').toLocaleUpperCase(i18n.locale()), size: 'status', bold: true, gap: 1, tag: 'H1' }, { text: got.name, size: 'name', bold: true, gap: 1, tag: 'P' }, { text: what, gap: 1 }, { text: t('plan.sheet.printed', { date: controlDue.today() }), gap: 1 }];
      return pages.map((items) => {
        const names = Array.from(new Set(items.map((x) => x.table.title))).join(', ');
        return { rows: [], info: {}, title: got.name, paper: 'A3', scale: 1000, grid: false, ground: [], label: names, facts: { tables: items.map((x) => [x.table.title, x.page.rows.length]) },
          site: { focus: [0, 0, frame.w, frame.h], structured: true, scale: false, north: false, declaration: [], title: title(names),
            sections: [{ heading: t('ovk.basis.title'), lines: [t('ovk.basis.about'), got.few ? t('ovk.basis.few') : '', t('ovk.basis.missing'), t('ovk.basis.flows')].filter(Boolean) }],
            draw: (ctx, _toMm, h) => { for (const x of items) {
              const top = h.frame.y + EDGE + x.y; const say = h.tagged || ((_c, _t, draw) => draw()); ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = h.font(10, true); ctx.layer = 'SCHEDULES';
              say(ctx, 'H2', () => ctx.fillText(x.table.title + (x.more ? ' ' + t('ovk.basis.more') : ''), h.frame.x + EDGE, top + 4), { name: x.table.title });
              scheduleSheet.drawTable(ctx, Object.assign({}, h, { frame: Object.assign({}, h.frame, { y: top + HEAD - EDGE }) }), x.laid, x.page, x.table.numeric);
            } } } };
      });
    }
    /** The drawings of the PDF: the flow diagram, and a plan of each storey with ventilation, the lowest first. Pure. @param {Map<number, any>} parts analysis/service-parts' */
    function drawingsOf(parts) {
      const low = new Map(); for (const p of parts.values()) if (p.trade === 'air' && p.storey) { const z = p.at ? p.at[2] : Infinity; low.set(p.storey, Math.min(low.has(p.storey) ? low.get(p.storey) : Infinity, z)); }
      if (!Array.from(parts.values()).some((p) => p.trade === 'air')) return [];
      return [{ kind: 'schedule', diagram: { form: 'flow', show: 'air' } }].concat(/** @type {any[]} */ (Array.from(low).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([storey]) => ({ kind: 'plan', storey, measures: 'none', services: { show: 'air', lines: 'double', say: ['system', 'size'], flow: true } }))));
    }

    /** All the sheets, the tables first, numbered together. @param {string} id @param {any} got gather's, whole @param {any} [o] @returns {Promise<{all: any[], drawn: any[]}>} */
    async function sheetsOf(id, got, o = {}) {
      const sheets = await tableSheets(got); const ds = await datasets.get(id); const drawings = got.flows ? drawingsOf(got.flows.parts) : [];
      const drawn = drawings.length ? (await sheetsMod.sheetsOf(ds, { drawings }, undefined, { onProgress: o.onProgress })).sheets : []; for (const x of drawn) x.site.sections = [{ heading: t('ovk.basis.title'), lines: [t('ovk.basis.drawn')] }].concat(x.site.sections || []);
      const all = sheets.concat(drawn); all.forEach((x, i) => { x.sheet = [i + 1, all.length]; x.site.page = t('drawing.page', { n: i + 1, of: all.length }); });
      return { all, drawn };
    }
    /**
     * The PDF, the names in its tables reviewed (ui/share/review), null when the person stops it there. @param {any} ctx the review's @param {string} id @param {{onProgress?: (share: number) => void}} [o]
     * @returns {Promise<{name: string, blob: Blob, sheets: number, drawings: number, papers: Array<{id: string, name: string, found: string[]}>}|null>}
     */
    async function make(ctx, id, o = {}) {
      const got = await gather(id, true); const own = got.papers.flatMap((p) => p.found.map((name) => ({ p, name })));
      const review = await D.ensure(['share'], () => D.require('ui/share/review')); const out = await review.entries(ctx, own.map((x, i) => ({ kind: 'ovkbasis', name: x.name, description: '', content: i })), { name: got.name, help: t('ovk.basis.review') }); if (!out) return null;
      const kept = new Map(out.items.map((x) => [x.content, x.name])); const papers = got.papers.map((p) => Object.assign({}, p, { found: p.found.length ? own.map((x, i) => (x.p === p ? (kept.has(i) ? kept.get(i) : t('ovk.basis.unnamed')) : '')).filter(Boolean) : [] }));
      const { all, drawn } = await sheetsOf(id, Object.assign({}, got, { papers }), o);
      const built = await numbers.build({ sheets: all, whole: true }); const title = t('ovk.basis.file', { name: got.name });
      const blob = await planSheet.toPdf({ pages: built.flatMap((b) => b.pages), sizes: built.flatMap((b) => b.pages.map(() => ({ width: b.width, height: b.height }))), width: built[0].width, height: built[0].height }, { title });
      return { name: files.safeName(title, 'pdf'), blob, sheets: built.reduce((n, b) => n + b.pages.length, 0), drawings: drawn.length, papers };
    }
    return { PAPERS, listOf, gather, tablesOf, tableSheets, drawingsOf, sheetsOf, make };
  });
})();
