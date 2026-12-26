// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *En våning per sida* (P-1834), chosen in the line Underlag for a PDF with several pages: a dialog with a row per page (the storey it
 * becomes and its level, read from the page's own title where it has one) and one scale for them all, read from the pages or typed once.
 * One press makes the storeys the model has not, as a step of the change set, and lays each page under its storey (data/page-storeys).
 * Pages whose drawings name the same grid lines are laid with those on each other (P-1887), and on the model's own (IfcGrid) when it has
 * lines of those names (P-1985); the lines are looked for while the dialog shows, in a scanned page's pixels once its words are known.
 * A section or an elevation among the pages gives the levels (P-2971, data/drawing-set), each with the page it is read from; a level no drawing says is assumed and told so.
 * A sheet with several drawings has a row for each of them, in its own scale, and a storey divided on two sheets a row for each part (P-3018).
 * Scanned pages have no words: a button reads them with the app's own text reading, only when it is pressed (P-1844).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/page-storeys', ['ui/base', 'ui/basic', 'data/page-storeys', 'data/underlays', 'data/pdf-lines', 'data/underlay-drawing', 'data/drawing-set', 'data/drawings-apart', 'data/drawing-halves'], (base, basic, pages, underlays, pdfLines, underlayDrawing, set, apart, halves) => {
    const { h, t, i18n, replace } = base;
    const say = (key, params) => t('pagestoreys.' + key, params);
    const number = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace('−', '-'); return /^[-+]?\d*\.?\d+$/.test(x) ? Number(x) : NaN; };
    const metres = (v) => i18n.formatNumber(v, { maximumFractionDigits: 3 });

    /** The drawings on a sheet, each as a page of its own with its grid lines; none for a page with one alone. A page whose lines cannot be read is taken by its words. */
    async function viewsOf(engine, page, size, known, k, alive) {
      const lib = await engine.load(); const none = () => ''; const got = await pdfLines.read(page, null, { ops: lib.OPS, pen: none, fill: none, arcs: none, text: '', known: none, alive }).catch((err) => { D.log('page-storeys', err); return null; }); if (!got || got.scanned) return [];
      return apart.find(got, underlays.UNITS.pt * 100).map((v, i) => Object.assign(pages.pageOf([{ text: v.name, h: 1 }], size, known), v.kind === 'plan' ? {} : { other: true }, { scale: v.scale || null, size, unread: false, at: { page: k, part: i + 1 }, title: v.name, half: halves.PART.test(v.name), box: v.box, grid: v.kind === 'plan' ? pages.gridOf({ items: apart.within(got.items, v, underlays.UNITS.pt * (v.scale || 100)) }) : [] }));
    }
    /** The pages' own words, one page at a time. @param {{dataset: string, file: string}} doc @param {string[]} known the model's storeys' names @param {() => boolean} alive */
    async function read(doc, known, alive) {
      const got = await underlays.bytesOf({ dataset: doc.dataset, kind: 'pdf', file: doc.file }, 'original');
      const engine = D.require('engines/pdf'); const pdf = await engine.open(got.bytes); const out = [];
      try {
        const n = Math.min(pdf.numPages, pages.MOST);
        for (let k = 1; k <= n && alive(); k++) { const page = await pdf.getPage(k); const view = page.getViewport({ scale: 1 }); const size = [view.width, view.height]; const texts = await pdfLines.texts(page); const views = apart.isSheet(texts) ? await viewsOf(engine, page, size, known, k, alive) : []; if (views.length) out.push(...views); else out.push(Object.assign(pages.pageOf(texts, size, known), { size, unread: !texts.length, at: { page: k } })); }
        return { pages: out, sheets: n, total: pdf.numPages };
      } finally { await pdf.destroy(); }
    }

    /** A page that is a picture: the lines in its pixels, with the words already known of it. @param {any} item the page as an underlay @param {any[]} words @param {AbortSignal} signal */
    async function scannedGrid(item, words, signal) {
      if (!pages.named(words)) return [];
      const got = await underlayDrawing.read(item, { signal }); return pages.gridOf({ items: got.source.items.filter((x) => x.kind !== 'text').concat(words) });
    }
    /** The grid lines the pages name, page by page; a scanned page whose words are not read has none yet. @param {{dataset: string, file: string}} doc @param {any[]} list the pages read @param {AbortSignal} signal */
    async function grids(doc, list, signal) {
      const alive = () => !signal.aborted;
      const engine = D.require('engines/pdf'); const pdf = await engine.open((await underlays.bytesOf({ dataset: doc.dataset, kind: 'pdf', file: doc.file }, 'original')).bytes);
      try {
        const lib = await engine.load(); const none = () => '';
        for (const [i, x] of list.entries()) {
          if (!alive()) return;
          if (x.grid) continue;
          if (x.other || x.unread) { x.grid = []; continue; }
          try {
            const got = await pdfLines.read(await pdf.getPage(x.at.page), null, { ops: lib.OPS, pen: none, fill: none, arcs: none, text: '', known: none, alive }); x.scanned = !!(got && got.scanned);
            x.grid = !got ? [] : got.scanned ? await scannedGrid({ dataset: doc.dataset, kind: 'pdf', file: doc.file, page: x.at.page }, got.items.filter((y) => y.kind === 'text'), signal) : pages.gridOf(got);
          } catch (err) { if (alive()) D.log('page-storeys', err); x.grid = []; }
        }
      } finally { await pdf.destroy(); }
    }

    /**
     * Asks, makes and lays. @param {any} ctx the shell's context (ui)
     * @param {{dataset: string, file: string, name: string, storey: string, host: any, origin: (item: any, size: number[]) => number[], lay: (items: any[]) => Promise<any>}} o the PDF, the storey shown, what the
     *   model view gives (`storeyList`, `load`, `add`, `planOf`), where the first page's corner goes, and what keeps and draws the underlays
     * @returns {Promise<{made: number, laid: number}|null>} null when it was left
     */
    async function open(ctx, o) {
      const s = { rows: /** @type {any[]} */ ([]), scale: NaN, typed: false, error: '', reading: true, total: 0, sheets: 0, pages: /** @type {any[]} */ ([]), read: 0, place: '', searching: false, axes: /** @type {any[]} */ ([]), levelling: false, levels: /** @type {any[]} */ ([]), titles: /** @type {Map<number, string>} */ (new Map()), told: /** @type {string[]} */ ([]), source: '', others: /** @type {Array<{id: string, name: string}>} */ ([]) };
      let alive = true; const looking = new AbortController(); const body = h('div', { class: 'dm-stack-sm', 'data-page-storeys': '' });
      const here = o.host.storeyList(); const shown = here.find((x) => x.key === o.storey); const building = (shown && shown.building) || '';
      // A storey of another building may have the same name; those of this one are the ones a page can be.
      const mine = here.filter((x) => String(x.building || '') === building); const has = (name) => mine.find((x) => pages.plain(x.name) === pages.plain(name));
      const keyOf = (name) => (building && here.some((x) => !mine.includes(x) && pages.plain(x.name) === pages.plain(name)) ? `${building}/${name}` : name);
      /** A storey as the model's file has it, with its plane and grid lines; and the one the pages are first laid in. */
      const planned = (x) => (x && o.host.planOf ? o.host.planOf(x.key) : null); const home = () => planned(shown) || mine.map(planned).find(Boolean) || null;
      /** The model's own grid lines, in the plane of the storey shown. */
      const ownLines = async () => { if (!o.host.planOf) return; await o.host.load(); s.axes = pages.axesOf(mine.map(planned).filter(Boolean), home()); };
      const alert = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-page-storeys-error': '' });
      /** A row's page in words, with the drawing's own title where the page has several. */
      const nameOf = (r) => { const x = s.pages[r.page - 1]; return [say('page', { n: x.at.page }), x.title || ''].filter(Boolean).join(', '); };
      function rowOf(r) {
        const known = has(r.name);
        const on = h('input', { type: 'checkbox', checked: r.on || null, 'aria-label': say('row.on', { n: [s.pages[r.page - 1].at.page, s.pages[r.page - 1].title || ''].filter(Boolean).join(', ') }), 'data-page-storeys-on': String(r.page), onchange: (ev) => { r.on = !!ev.target.checked; r.touched = true; render(); } });
        const name = /** @type {any} */ (h('dm-input', { label: say('name'), value: r.name, inline: '', disabled: r.on ? null : '', 'data-page-storeys-name': String(r.page) }));
        name.addEventListener('change', () => { r.touched = true; r.name = String(name.value || ''); const k = has(r.name); if (k && Number.isFinite(Number(k.elevation))) r.elevation = Number(k.elevation); render(); });
        const level = known ? h('span', { class: 'dm-help dm-small', 'data-page-storeys-known': String(r.page), text: say('known', { z: metres(Number(known.elevation) || 0) }) })
          : /** @type {any} */ (h('dm-input', { label: say('level'), value: Number.isFinite(r.elevation) ? metres(r.elevation) : '', inline: '', inputmode: 'decimal', disabled: r.on ? null : '', title: say('level.tip'), 'data-page-storeys-level': String(r.page) }));
        if (!known) level.addEventListener('change', () => { r.touched = true; r.elevation = number(level.value); r.typedLevel = true; render(); });
        // A section or an elevation is no storey: its own title, until it is chosen all the same.
        if (!r.on && s.pages[r.page - 1].other) return h('li', { class: 'dm-row-wrap', 'data-page-storeys-row': String(r.page) }, h('label', { class: 'dm-check' }, on, h('span', { text: nameOf(r) })), h('span', { class: 'dm-help dm-small', 'data-page-storeys-other': String(r.page), text: s.titles.has(s.pages[r.page - 1].at.page) ? say('other.read', { title: String(s.pages[r.page - 1].title || s.titles.get(s.pages[r.page - 1].at.page)) }) : say('other') }));
        return h('li', { class: 'dm-row-wrap', 'data-page-storeys-row': String(r.page) }, h('label', { class: 'dm-check' }, on, h('span', { text: nameOf(r) })), name, level,
          r.scale && !s.typed && r.scale !== s.scale ? h('span', { class: 'dm-help dm-small', text: say('own.scale', { n: i18n.formatNumber(r.scale) }) }) : null,
          s.pages[r.page - 1].unread ? h('span', { class: 'dm-help dm-small', 'data-page-storeys-unread': String(r.page), text: say(s.pages[r.page - 1].tried ? 'unread.none' : 'unread') }) : null,
          r.on && !s.levelling ? levelFrom(r, known) : null);
      }
      const drawn = (name) => s.levels.find((x) => pages.plain(x.name) === pages.plain(name));
      /** Where a row's level is from: the section or elevation that says it, or that it is assumed. */
      function levelFrom(r, known) {
        const x = drawn(r.name); const same = x && Number.isFinite(r.elevation) && Math.abs((known ? Number(known.elevation) || 0 : r.elevation) - x.level) < 0.0005; if (known ? !x || same : !x && r.typedLevel) return null;
        return h('span', { class: same && x.sure ? 'dm-help dm-small' : 'dm-warn dm-small', 'data-page-storeys-from': String(r.page), text: !x ? say('level.assumed') : (same ? [say('level.from', { from: set.words(x.from) })].concat(set.reasons(x)) : [say('level.other', { z: metres(x.level), from: set.words(x.from) })]).join(' ') });
      }
      /** The levels a section or an elevation of the same document says. */
      async function levelled() {
        const own = !s.source || s.source === o.dataset; const ds = await D.require('data/datasets').get(own ? o.dataset : s.source); if (o.host.planOf) await o.host.load(); s.levels = []; s.told = []; if (own) s.titles = new Map();
        const { seen } = await set.gather(ds, { file: own ? o.file : null, known: mine.map((x) => String(x.name)), signal: looking.signal }); if (!seen.length) return; if (own) s.titles = new Map(seen.map((x) => [x.from.page, x.from.title || say('page', { n: x.from.page })]));
        const got = set.against(seen, { storeys: mine.map((x) => ({ key: x.key, plan: { name: x.name, elevation: x.elevation } })), hasRoof: true }); s.told = got.notes;
        // Counted from the sea, with no storey of the model to tell by how much: said, and nothing is taken.
        s.levels = !got.storeys.some((x) => x.inModel !== null) && got.storeys.length && Math.abs(got.storeys[0].level) > 10 ? [] : got.storeys;
      }
      /** The file whose sections and elevations say the levels, when there are others than this. */
      function sourcePick() {
        if (!s.others.length || s.levelling) return null; const pick = /** @type {any} */ (h('dm-select', { label: say('level.of'), inline: '', title: say('level.of.tip'), 'data-page-storeys-levels-of': '' })); pick.options = [{ value: o.dataset, label: say('level.own') }].concat(s.others.map((x) => ({ value: x.id, label: x.name }))); pick.value = s.source || o.dataset;
        pick.addEventListener('change', () => { s.source = pick.value; s.levelling = true; render(); levelled().catch((err) => { if (alive) D.log('page-storeys', err); }).then(() => { s.levelling = false; if (alive) { propose(); render(); } }); }); return pick;
      }
      /** The rows out of what the pages say; one the person has changed stays as it is. */
      function propose() {
        const had = s.rows; s.rows = pages.propose(s.pages, mine, (n) => say('name.plan', { n })).map((r, i) => Object.assign(r, { size: s.pages[i].size, grid: s.pages[i].grid, scanned: s.pages[i].scanned }, had[i] && had[i].touched ? { on: had[i].on, name: had[i].name, elevation: had[i].elevation, touched: true, typedLevel: had[i].typedLevel } : {}));
        for (const r of s.rows) { const x = !r.touched && drawn(r.name); if (x) r.elevation = x.level; }
        // The scale most pages say; a page with another keeps its own.
        const said = s.rows.filter((r) => r.on && r.scale).map((r) => r.scale); if (!s.typed) s.scale = said.length ? said.slice().sort((a, b) => said.filter((x) => x === b).length - said.filter((x) => x === a).length)[0] : 100;
      }
      /** The scanned pages' words, read by the app's text reading after its own questions (the language, and the component's consent). */
      async function readScanned() {
        const list = s.pages.map((x, i) => (x.unread ? i : -1)).filter((i) => i >= 0); const ocr = D.require('engines/ocr'); const known = mine.map((x) => String(x.name));
        const got = await D.require('ui/kinds/ocr-dialog').open({ ui: { dialog: ctx.ui.dialog, button: basic.button, toast: ctx.ui.toast } }, { title: say('ocr'), lead: say('ocr.lead', { n: list.length }), progress: (done, total) => say('ocr.progress', { done, total }),
          run: async (how) => {
            let n = 0;
            for (const i of list) {
              if (how.signal.stop || !alive) break;
              how.onProgress(n, list.length);
              const item = { dataset: o.dataset, kind: 'pdf', file: o.file, page: s.pages[i].at.page }; const x = await underlayDrawing.texts(item, (picture) => ocr.read(picture, { language: how.language, words: true, sparse: true }));
              const size = s.pages[i].size; const said = pages.pageOf(x.items, size, known);
              const grid = said.other || (s.pages.length < 2 && !s.axes.length) ? [] : await scannedGrid(item, x.items, looking.signal).catch((err) => { if (alive) D.log('page-storeys', err); return []; });
              s.pages[i] = Object.assign(said, { size, at: s.pages[i].at, grid, scanned: true, unread: !x.items.length, tried: true, scale: x.scale.own || said.scale }); n++;
            }
            return { n };
          } });
        if (!got || !alive) return;
        s.read += got.n; propose(); render();
      }
      /** Where the pages go when nothing else is chosen: their grid lines on each other where they share some, else by the sheets. */
      const fallback = () => (pages.uneven(s.rows) ? 'middle' : 'corner'); const lined = (axes) => pages.byGrid(s.rows, { scale: s.scale, typed: s.typed, axes }, () => [0, 0]);
      /** The ways the pages can be laid, the best first, with the pages that go by lines in each. */
      function ways() {
        const own = s.axes.length ? lined(s.axes) : new Map(); const met = lined(); const lines = Object.assign({}, own.size ? { model: own } : {}, met.size ? { grid: met } : {});
        const choices = Object.keys(lines).concat(pages.uneven(s.rows) || own.size || met.size ? ['middle', 'corner'] : []); return { lines, choices, now: choices.includes(s.place) ? s.place : choices[0] || 'corner' };
      }
      const placing = h('div', { class: 'dm-stack-xs' });
      function drawPlace() {
        const { lines, choices, now } = ways(); const met = lines[now];
        const place = /** @type {any} */ (h('dm-select', { label: say('place'), inline: '', title: say(lines.model ? 'place.tip.model' : lines.grid ? 'place.tip.grid' : 'place.tip'), 'data-page-storeys-place': '' }));
        place.options = choices.map((v) => ({ value: v, label: say('place.' + v) })); place.value = now; place.addEventListener('change', () => { s.place = place.value; drawPlace(); });
        const rest = met ? s.rows.filter((r) => r.on && !met.has(r.page)).map((r) => i18n.formatNumber(s.pages[r.page - 1].at.page)) : [];
        replace(placing, choices.length ? place : null, s.searching ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-page-storeys-searching': '', text: say('grid.searching') }) : null,
          rest.length ? h('p', { class: 'dm-help dm-small', 'data-page-storeys-gridless': rest.join(' '), text: say(now === 'model' ? 'model.less' : 'grid.less', { pages: i18n.listOf(rest, 10), how: say('place.' + fallback()).toLowerCase() }) }) : null);
      }
      function render() {
        if (s.reading) { replace(body, h('p', { class: 'dm-help dm-small', role: 'status', text: say('reading') })); return; }
        const scale = /** @type {any} */ (h('dm-input', { label: say('scale'), value: s.scale > 0 ? i18n.formatNumber(s.scale) : '', inline: '', inputmode: 'numeric', title: say('scale.tip'), 'data-page-storeys-scale': '' }));
        scale.addEventListener('change', () => { s.scale = number(String(scale.value || '').replace(/^\s*1\s*:/, '')); s.typed = true; render(); });
        const said = s.rows.some((r) => r.scale); const scanned = s.pages.filter((x) => x.unread).length; drawPlace();
        replace(body, h('p', { class: 'dm-help dm-small', text: say('help') }),
          h('div', { class: 'dm-row-wrap' }, scale, h('span', { class: 'dm-help dm-small', text: s.typed ? say('scale.typed') : said ? say('scale.read') : say('scale.unsaid') })),
          placing, scanned ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: say('ocr.run', { n: scanned }), icon: 'scan-line', size: 'sm', title: say('ocr.tip'), 'data-page-storeys-ocr': String(scanned), onClick: () => { readScanned().catch((err) => { D.log('page-storeys', err); alert.textContent = String((err && err.message) || err); }); } })) : null,
          s.read ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-page-storeys-read': String(s.read), text: say('ocr.done', { n: s.read }) }) : null,
          s.levelling ? h('p', { class: 'dm-help dm-small', role: 'status', 'data-page-storeys-levelling': '', text: say('level.reading') }) : null, sourcePick(), s.told.map((text) => h('p', { class: 'dm-warn dm-small', text })),
          h('ul', { class: 'dm-list' }, s.rows.map(rowOf)),
          s.total > s.sheets ? h('p', { class: 'dm-warn dm-small', text: say('cut', { n: s.sheets, total: s.total }) }) : null, alert);
      }
      const checked = () => { const w = pages.wrong(s.rows, s.scale); alert.textContent = s.reading ? say('reading') : s.levelling ? say('level.reading') : w ? say('wrong.' + w.key, { n: w.page ? s.pages[w.page - 1].at.page : 0, name: w.name || '' }) : ''; return !s.reading && !s.levelling && !w; };
      render();
      let searching = Promise.resolve();
      const reading = read(o, mine.map((x) => String(x.name)), () => alive).then(async (got) => {
        s.others = await D.require('data/datasets').list().then((list) => set.sources(list, o.dataset)).catch(() => []);
        s.pages = got.pages; s.total = got.total; s.sheets = got.sheets; propose(); s.reading = false; s.levelling = got.pages.some((x) => x.other); s.searching = got.pages.length > 1 || !!o.host.planOf; if (alive) render();
        if (s.levelling) levelled().catch((err) => { if (alive) D.log('page-storeys', err); }).then(() => { s.levelling = false; if (alive) { propose(); render(); } });
        if (s.searching && alive) searching = ownLines().catch((err) => D.log('page-storeys', err)).then(() => (alive && (s.pages.length > 1 || s.axes.length) ? grids(o, s.pages, looking.signal) : undefined)).catch((err) => D.log('page-storeys', err)).then(() => { s.searching = false; s.rows.forEach((r) => { const x = s.pages[r.page - 1]; r.grid = x.grid; r.scanned = x.scanned; }); if (alive) drawPlace(); });
      }).catch((err) => { D.log('page-storeys', err); s.reading = false; if (alive) { replace(body, alert); alert.textContent = String((err && err.message) || err); } });
      const ok = await ctx.ui.dialog.open({ title: say('title', { name: o.name }), size: 'lg', body, actions: [{ label: t('common.cancel'), value: false }, { label: say('run'), variant: 'primary', value: true, primary: true, check: checked, attrs: { 'data-page-storeys-run': '' } }] });
      const { now, lines } = s.searching || s.reading ? { now: s.place, lines: /** @type {any} */ ({}) } : ways(); alive = false; looking.abort(); await reading; await searching;
      if (!ok) return null;
      await o.host.load();
      const scale = s.scale; const first = (s.rows.find((r) => r.on) || {}).size || [595, 842];
      const plan = pages.planOf(s.rows, { dataset: o.dataset, file: o.file, scale, typed: s.typed, origin: o.origin({ units: 'pt', scale }, first), size: first, grid: !!lines[now], place: now === 'middle' || now === 'corner' ? now : fallback(),
        axes: now === 'model' && lines.model ? s.axes : undefined, planeOf: (name) => { const x = planned(has(name)); return x ? pages.between(home(), x) : null; }, storeys: mine, building, keyOf });
      if (plan.step) { const out = o.host.add(pages.stepsFor(plan.step, o.host.homeless && o.host.homeless() ? t('newmodel.building') : ''), 'drawing'); if (out && out.refused) throw new Error(say('refused', { error: out.refused.error })); }
      await o.lay(plan.items);
      const made = plan.step ? plan.step.args.storeys.length : 0;
      ctx.ui.toast.show(say(made ? 'done' : 'done.known', { n: made, pages: plan.items.length }), { kind: 'ok' });
      return { made, laid: plan.items.length };
    }
    return { open };
  });
})();
