// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Reading view in Bearbeta for document collections (kind "document"): one document at a time, either page by
 * page, as the whole document for continuous reading (with page markers), or, for PDF files, as the rendered page
 * from pdf.js. The head has the name and the views (F586 a); the ways of reading, the pages and the text recognition are in the
 * view bar, the choice of document and the search in the inspector. A search lists hits across the whole collection; the
 * inspector shows the document's metadata and lets the user download the original. The paragraph table is a tab. Hantera can ask for a document
 * to be opened through the store key `openDocument` ({datasetId, document, page}; from a hit in Söka also its `rowid` and the words looked for, `find`, which are
 * marked in the text and on the drawn page until another document or search is chosen, P-1207 and P-1337).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/document-view', ['ui/base', 'data/datasets', 'data/dataset-files', 'platform/files', 'analysis/text', 'ui/view-bar', 'ui/bearbeta/inspector-sections'], (base, datasets, dsFiles, files, textAnalysis, viewBar, inspector) => {
    const { h, t, i18n, replace } = base;
    const SEARCH_LIMIT = 200;
    const MODES = ['page', 'all', 'image'];
    const MODE_ICONS = { page: 'file-text', all: 'book-open', image: 'image' };
    /** Paragraphs appended per frame when the whole document is shown. */
    const CHUNK = 300;
    const ALL_LIMIT = 50000;

    /** Where each dataset was left, for the way back from another mode: its document, page and way of showing. @type {Map<string, {doc: string, page: number, mode: string}>} */
    const LEFT_AT = new Map();
    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {{onTable: () => void, tabs?: Function, onLoose?: () => void}} options
     */
    function create(ctx, options) {
      const { ui, store, shell } = ctx;
      /** Per-dataset state: the open document, page, mode (page, all or image) and the selected paragraph. */
      const s = { id: null, doc: '', page: 1, mode: 'page', search: '', find: /** @type {string[]} */ ([]), selected: null, scrollTo: null };
      let full = null; let columns = []; let idx = null; let documents = [];
      let bodyEl = null; let slots = null; let ds = null;
      /** The view bar, the line over it (text read by machine, pages without text), and the choice of document and the search. */
      let barEl = null; let hintLine = null; let docSel = null; let searchInput = null;
      /** Open pdf.js documents by file name, destroyed when the dataset changes. */
      const pdfDocs = new Map();
      let seq = 0; let searchTimer = 0; let chunkTimer = 0;

      function docInfo(name) { return documents.find((d) => d.name === name) || null; }
      function pagesOf(name) { const d = docInfo(name); return d && d.pages ? d.pages : 1; }
      const isPdf = (name) => /\.pdf$/i.test(name || '') || (docInfo(name) && docInfo(name).type === 'pdf');
      const q = (i) => datasets.quoteIdent(columns[i].name);

      async function load(dataset) {
        ds = dataset;
        if (s.id !== dataset.id) {
          await closePdfs();
          Object.assign(s, { id: dataset.id, doc: '', page: 1, mode: 'page', search: '', find: [], selected: null, scrollTo: null }, LEFT_AT.get(dataset.id));
        }
        full = await datasets.get(dataset.id);
        columns = await datasets.columns(dataset.id);
        idx = textAnalysis.indexes(columns);
        documents = (full && Array.isArray(full.documents) ? full.documents : []).slice();
        if (!documents.length) {
          // Older or hand-made datasets: the document names come from the rows.
          const names = await datasets.query(dataset.id, { limit: 5000 });
          const seen = new Map();
          for (const r of names) { const n = r[idx.docIndex]; if (!seen.has(n)) seen.set(n, { name: n, pages: 0 }); seen.get(n).pages = Math.max(seen.get(n).pages, Number(r[idx.pageIndex]) || 1); }
          documents = Array.from(seen.values());
        }
        // A document asked for from Hantera (or a deep link) opens first.
        const pending = store.get().openDocument;
        if (pending && pending.datasetId === dataset.id) {
          store.set({ openDocument: null });
          if (documents.some((d) => d.name === pending.document)) { s.doc = pending.document; s.page = Number(pending.page) || 1; s.selected = null; s.search = ''; s.find = pending.find || [];
            if (pending.rowid !== undefined) { readable(); s.scrollTo = { rowid: pending.rowid, page: s.page }; } }
        }
        if (!documents.some((d) => d.name === s.doc)) { s.doc = documents.length ? documents[0].name : ''; s.page = 1; }
        if (s.mode === 'image' && !isPdf(s.doc)) s.mode = 'page';
        await reselect();
      }
      /** The paragraph chosen as it stands now: a step or one taken back may have written it anew, or taken it away. */
      async function reselect() {
        const chosen = s.selected; if (!chosen) return;
        const [r] = await datasets.query(ds.id, { where: { sql: 'rowid = ?', params: [chosen.rowid] }, limit: 1, withRowId: true });
        if (s.selected === chosen) s.selected = r ? { rowid: r[0], row: r.slice(1) } : null;
      }
      async function closePdfs() {
        for (const p of pdfDocs.values()) { try { await p.destroy(); } catch (_err) { /* ignore */ } }
        pdfDocs.clear();
      }

      /**
       * Draw the view into the slots.
       * @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target
       */
      async function render(dataset, target) {
        slots = target;
        const my = ++seq;
        await load(dataset);
        // Whether pages lack text is known before the bar is drawn, so that its tools come all at once (P-2017).
        unread = { name: s.doc, n: (await D.require('data/ocr').pagesWithoutText(dataset.id, docInfo(s.doc)).catch(() => [])).length };
        if (my !== seq || !slots) return;
        docSel = /** @type {any} */ (h('dm-select', { label: t('document.select'), 'data-document-select': '' }));
        docSel.options = documents.map((d) => ({ value: d.name, label: d.pages > 1 ? `${d.name} (${t('document.pages.n', { n: d.pages })})` : d.name }));
        docSel.value = s.doc;
        docSel.addEventListener('change', () => { s.doc = docSel.value; s.page = 1; s.find = []; s.selected = null; if (s.mode === 'image' && !isPdf(s.doc)) s.mode = 'page'; renderNav(); renderBody(); renderInspector(); });
        searchInput = /** @type {any} */ (h('dm-input', { type: 'search', label: t('common.search'), placeholder: t('document.search.placeholder'), 'data-document-search': '' }));
        searchInput.value = s.search;
        searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { s.search = searchInput.value.trim(); renderBody(); }, 300); });
        hintLine = viewBar.hintLine({ 'data-document-hint': '' });
        bodyEl = h('div', { class: 'dm-view-body dm-document', tabindex: '0', 'aria-label': t('document.view') });
        const showMenu = viewBar.menuOf({ id: 'view', buttons: [viewBar.looseButton(options),
          options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('bearbeta.view.table.hint'), onClick: options.onTable })] });
        barEl = viewBar.create({ label: t('document.tools'), trail: showMenu.nodes });
        replace(slots.center, viewBar.frame({ attrs: { 'data-document-frame': '' }, body: bodyEl, foot: [hintLine.el], bar: barEl,
          head: viewBar.head({ icon: 'book-open', title: dataset.name, badges: [t('document.files.n', { n: documents.length })], fit: true, tabs: options.tabs ? options.tabs({ loose: false }) : null }) }));
        history(); renderNav(); renderBody(); renderInspector();
      }
      /** *Ångra* and *Gör om* in the bar, with what they take back in their tips. */
      function history() {
        if (!barEl || !ds) return;
        const recipes = D.require('data/recipes'); const id = ds.id;
        // Asked anew at each press: a step may have been done since the bar was drawn.
        const can = { get undo() { return recipes.canUndo(id); }, get redo() { return recipes.canRedo(id); } };
        const go = (/** @type {'undo'|'redo'} */ way, /** @type {string} */ key) => async () => {
          if (!can[way]) return;
          try { const label = await recipes[way](id); shell.log(t(key, { label }), 'ok'); if (options.onChanged) options.onChanged(); } catch (err) { showError(err); }
        };
        barEl.toolAttrs = { undo: { 'data-document-undo': '', title: can.undo ? t('bearbeta.undo.title', { label: recipes.undoLabel(id) }) : t('bearbeta.undo.none') },
          redo: { 'data-document-redo': '', title: can.redo ? t('plan.edit.redo.title', { label: recipes.redoLabel(id) }) : t('plan.edit.redo.none') } };
        barEl.actions = { undo: go('undo', 'bearbeta.undone'), redo: go('redo', 'plan.edit.redone') };
        barEl.state = () => ({ off: [can.undo ? '' : 'undo', can.redo ? '' : 'redo'].filter(Boolean) });
      }

      /** The bar: the ways of reading with Sök and the text recognition at the start, the pages in the middle. */
      function renderNav() {
        if (!barEl) return;
        const pages = pagesOf(s.doc);
        const pdf = isPdf(s.doc);
        const modes = MODES.filter((m) => m !== 'image' || pdf);
        const held = focusedTool();
        modeTools = modes.map((m) => viewBar.tool({ label: t('document.mode.' + m), icon: MODE_ICONS[m], title: t('document.mode.' + m + '.hint'), pressed: String(s.mode === m), 'data-document-mode': m, onClick: () => setMode(m) }))
          .concat(viewBar.tool({ label: t('common.search'), icon: 'text-search', title: t('document.search.tool.hint'), 'data-document-find': '', onClick: showSearch }));
        barEl.lead = barTools();
        const paged = s.mode !== 'all' && pages > 1;
        const go = (p) => { s.page = Math.min(pages, Math.max(1, p)); s.selected = null; renderNav(); renderBody(); renderInspector(); };
        const pageInput = /** @type {any} */ (h('dm-input', { type: 'number', min: '1', max: String(pages), 'aria-label': t('document.page'), inline: true, class: 'dm-document-page-input' }));
        pageInput.value = String(s.page);
        pageInput.addEventListener('change', () => go(Number(pageInput.value) || 1));
        barEl.nav = paged ? [
          viewBar.tool({ label: t('document.prev'), icon: 'chevron-left', disabled: s.page <= 1, 'data-document-page': 'prev', onClick: () => go(s.page - 1) }),
          pageInput, h('span', { class: 'dm-help', text: t('document.page.of', { page: s.page, pages }) }),
          viewBar.tool({ label: t('document.next'), icon: 'chevron-right', disabled: s.page >= pages, 'data-document-page': 'next', onClick: () => go(s.page + 1) }),
        ] : null;
        // The bar is drawn anew: the tool pressed keeps the focus, so that the pages can be turned with the keyboard.
        if (held) { const el = barEl.querySelector(held); const b = el && el.querySelector('button:not([disabled]), input'); if (b) b.focus({ preventScroll: true }); }
        renderReading();
      }
      /** The bar's own tools, to which the text recognition is added when it has something to do. @type {any[]} */
      let modeTools = [];
      /** How many pages of a document lack text, as last read. */ let unread = { name: '', n: 0 };
      const barTools = () => (unread.n && unread.name === s.doc ? modeTools.concat(viewBar.tool({ label: t('ocr.action'), icon: 'scan-line', title: t('ocr.action.hint'), 'data-document-ocr': '', onClick: () => readPages(docInfo(s.doc), unread.n) })) : modeTools);
      /** A hit is shown on the drawn page when that is how the reader reads; a page read by machine has no words there, and is shown as text. */
      function readable() { if (s.mode === 'image' && (!isPdf(s.doc) || D.require('data/ocr').readingOf(docInfo(s.doc), s.page))) s.mode = 'page'; }
      function setMode(m) { s.mode = m; s.selected = null; renderNav(); renderBody(); renderInspector(); }
      /** The search field, in the inspector (opened as a sheet where the window is narrow). */
      function showSearch() {
        if (shell && shell.showInspector) shell.showInspector();
        const section = searchInput && searchInput.closest('dm-collapsible');
        if (section) section.reveal();
        if (searchInput) searchInput.focus();
      }
      /** The selector of the tool in the bar that has the focus, or ''. */
      function focusedTool() {
        const el = barEl && barEl.contains(document.activeElement) ? /** @type {Element} */ (document.activeElement).closest('[data-document-mode], [data-document-page], .dm-document-page-input, [data-document-ocr]') : null;
        if (!el) return '';
        for (const a of ['data-document-mode', 'data-document-page']) if (el.hasAttribute(a)) return `[${a}="${el.getAttribute(a)}"]`;
        return el.classList.contains('dm-document-page-input') ? '.dm-document-page-input' : '';
      }
      /** Pages without text can be read from here. A page read by machine says so, with its picture one click away. */
      async function renderReading() {
        if (!hintLine || !ds) return;
        const ocr = D.require('data/ocr');
        const d = docInfo(s.doc); const el = hintLine; const page = s.page; const name = s.doc;
        const missing = await ocr.pagesWithoutText(ds.id, d).catch(() => []);
        if (el !== hintLine || page !== s.page || name !== s.doc) return;
        const reading = s.mode === 'all' ? null : ocr.readingOf(d, s.page);
        el.show('', '', [
          reading ? h('span', { class: 'dm-view-hint-step', 'data-ocr-note': '', text: t('ocr.machine', { confidence: i18n.formatNumber(reading.confidence) }) }) : null,
          missing.length ? h('span', { class: 'dm-view-hint-step', 'data-ocr-missing': '', text: t('ocr.missing', { n: i18n.formatNumber(missing.length) }) }) : null,
        ]);
        const was = unread; unread = { name, n: missing.length };
        if (barEl && (was.name !== name || was.n !== unread.n)) barEl.lead = barTools();
      }
      async function readPages(d, n) {
        const result = await D.require('ui/kinds/ocr-dialog').open(ctx, {
          title: t('ocr.action'), lead: t('ocr.lead.document', { name: d.name, n: i18n.formatNumber(n) }),
          progress: (done, total) => t('ocr.progress.pages', { done: i18n.formatNumber(done), total: i18n.formatNumber(total) }),
          run: (o) => D.require('data/ocr').readDocument(ds.id, d, o),
        });
        if (!result || !result.pages) return;
        ui.toast.show(t('ocr.done.pages', { n: i18n.formatNumber(result.pages), words: i18n.formatNumber(result.words), confidence: i18n.formatNumber(result.confidence) }), { kind: 'ok', timeout: 8000 });
        if (ds && slots) await render(ds, slots);
      }

      async function renderBody() {
        if (!bodyEl || !ds) return;
        const my = ++seq;
        clearTimeout(chunkTimer);
        if (s.doc) LEFT_AT.set(ds.id, { doc: s.doc, page: s.page, mode: s.mode });
        if (s.search) { await renderSearch(my); return; }
        if (!s.doc) { replace(bodyEl, h('dm-empty-state', { icon: 'file-text', heading: t('document.empty'), text: t('document.empty.hint') })); return; }
        if (s.mode === 'image' && isPdf(s.doc)) { await renderPage(my); return; }
        if (s.mode === 'all') { await renderWhole(my); return; }
        let rows;
        try {
          rows = await datasets.query(ds.id, { where: { sql: `${q(idx.docIndex)} = ? and ${q(idx.pageIndex)} = ?`, params: [s.doc, s.page] }, limit: 5000, withRowId: true });
        } catch (err) { replace(bodyEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); return; }
        if (my !== seq) return;
        const nodes = rows.map((r) => paragraphNode(r.slice(1), r[0]));
        replace(bodyEl, nodes.length ? h('article', { class: 'dm-document-text' }, nodes) : h('p', { class: 'dm-help', text: t('document.page.empty') }));
        scrollToSelected();
      }
      /** The whole document with page markers, appended in chunks so a long report does not freeze the page. */
      async function renderWhole(my) {
        let rows;
        try {
          rows = await datasets.query(ds.id, { where: { sql: `${q(idx.docIndex)} = ?`, params: [s.doc] }, orderBy: columns[idx.pageIndex].name, limit: ALL_LIMIT, withRowId: true });
        } catch (err) { replace(bodyEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); return; }
        if (my !== seq || !bodyEl) return;
        const article = h('article', { class: 'dm-document-text dm-document-whole' });
        replace(bodyEl, rows.length ? article : h('p', { class: 'dm-help', text: t('document.page.empty') }));
        let i = 0; let lastPage = null;
        const pages = pagesOf(s.doc);
        const step = () => {
          if (my !== seq || !bodyEl) return;
          const end = Math.min(rows.length, i + CHUNK);
          const frag = document.createDocumentFragment();
          for (; i < end; i++) {
            const r = rows[i]; const row = r.slice(1);
            const page = Number(row[idx.pageIndex]) || 1;
            if (pages > 1 && page !== lastPage) { frag.appendChild(h('div', { class: 'dm-document-page-marker', role: 'separator', 'aria-label': t('document.page.marker', { n: page }), 'data-page': String(page) }, h('span', { text: t('document.page.marker', { n: page }) }))); lastPage = page; }
            frag.appendChild(paragraphNode(row, r[0]));
          }
          article.appendChild(frag);
          if (i < rows.length) chunkTimer = setTimeout(step, 0);
          else scrollToSelected();
        };
        step();
      }
      /** A text with the words looked for marked. @param {string} text @returns {any[]} */
      function marked(text) {
        const words = s.find.filter(Boolean).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!words.length) return [text];
        // Split at a group: what was found stands at the odd places.
        return text.split(new RegExp(`(${words.join('|')})`, 'giu')).map((part, i) => (i % 2 ? h('mark', { text: part }) : part)).filter((x) => x !== '');
      }
      /** A paragraph as text: headings as h3, table rows in a monospace line, everything else as a paragraph. */
      function paragraphNode(row, rowid) {
        const type = row[idx.typeIndex]; const text = String(row[idx.textIndex] || '');
        const tag = type === 'rubrik' ? 'h3' : 'p';
        const el = h(tag, { class: type === 'tabell' ? 'dm-document-table' : null, tabindex: '0', 'data-rowid': String(rowid), 'aria-current': s.selected && s.selected.rowid === rowid ? 'true' : null }, marked(text));
        const select = () => { s.selected = { rowid, row }; for (const other of bodyEl.querySelectorAll('[aria-current]')) other.removeAttribute('aria-current'); el.setAttribute('aria-current', 'true'); renderInspector(); };
        el.addEventListener('click', select);
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } });
        return el;
      }
      /** After a search hit: scroll the paragraph (or its page marker) into view once. */
      function scrollToSelected() {
        if (!bodyEl || !s.scrollTo) return;
        const target = bodyEl.querySelector(`[data-rowid="${s.scrollTo.rowid}"]`) || (s.scrollTo.page ? bodyEl.querySelector(`[data-page="${s.scrollTo.page}"]`) : null);
        s.scrollTo = null;
        if (target) { try { target.scrollIntoView({ block: 'center' }); } catch (_e) { /* ignore */ } }
      }
      async function renderSearch(my) {
        const rows = await datasets.query(ds.id, { search: s.search, limit: 20000, withRowId: true });
        const result = textAnalysis.kwic(rows.map((r) => r.slice(1)), s.search, { textIndex: idx.textIndex, docIndex: idx.docIndex, pageIndex: idx.pageIndex, width: 80, limit: SEARCH_LIMIT });
        if (my !== seq || !bodyEl) return;
        const items = result.hits.map((hit) => {
          const rowid = rows[hit.row - 1] ? rows[hit.row - 1][0] : null;
          return h('button', { type: 'button', class: 'dm-list-item dm-document-hit', onclick: () => {
            s.find = [s.search]; s.search = ''; s.doc = hit.document; s.page = Number(hit.page) || 1; readable();
            s.selected = rowid !== null ? { rowid, row: rows[hit.row - 1].slice(1) } : null; s.scrollTo = { rowid, page: s.page };
            searchInput.value = ''; docSel.value = s.doc;
            renderNav(); renderBody(); renderInspector();
          } },
          ui.icon('file-text', 14), h('span', { class: 'dm-list-main' },
            h('span', { class: 'dm-document-kwic' }, h('span', { class: 'dm-muted', text: hit.left }), h('mark', { text: hit.match }), h('span', { class: 'dm-muted', text: hit.right })),
            h('span', { class: 'dm-list-sub', text: `${hit.document}${pagesOf(hit.document) > 1 ? ' · ' + t('document.page.n', { n: hit.page }) : ''}` })));
        });
        replace(bodyEl,
          h('p', { class: 'dm-help', text: result.total > result.hits.length ? t('document.search.hits.limited', { shown: i18n.formatNumber(result.hits.length), total: i18n.formatNumber(result.total) }) : t('document.search.hits', { n: i18n.formatNumber(result.total) }) }),
          items.length ? h('div', { class: 'dm-list' }, items) : null);
      }
      async function renderPage(my) {
        const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'dm-document-canvas', role: 'img', 'aria-label': t('document.page.of', { page: s.page, pages: pagesOf(s.doc) }) }));
        replace(bodyEl, h('p', { class: 'dm-help', text: t('common.loading') }), canvas);
        try {
          let doc = pdfDocs.get(s.doc);
          if (!doc) {
            const file = await dsFiles.read(ds.id, s.doc, 'original');
            if (!file) throw new Error(t('document.original.missing'));
            doc = await D.require('engines/pdf').open(file.bytes);
            pdfDocs.set(s.doc, doc);
          }
          if (my !== seq || !bodyEl) return;
          const width = Math.max(320, Math.min(1200, bodyEl.clientWidth - 48));
          await D.require('engines/pdf').render(doc, s.page, canvas, { width });
          if (my !== seq || !bodyEl) return;
          // The words looked for, marked over the picture (P-1337): what is drawn does not wait for them, and is there without them.
          const sheet = h('div', { class: 'dm-document-sheet' }, canvas); replace(bodyEl, sheet); s.scrollTo = null;
          if (!s.find.length) return;
          const found = await D.require('engines/pdf').find(doc, s.page, s.find).catch((err) => { D.log('document-view', 'the words are not marked', err); return []; });
          if (my !== seq || !bodyEl) return;
          const marks = found.map((x) => h('mark', { class: 'dm-document-found', 'aria-hidden': 'true', 'data-hit': String(x.hit), style: `left:${(x.x * 100).toFixed(3)}%;top:${(x.y * 100).toFixed(3)}%;width:${(x.w * 100).toFixed(3)}%;height:${(x.h * 100).toFixed(3)}%` }));
          sheet.append(...marks); if (marks.length) marks[0].scrollIntoView({ block: 'center', inline: 'nearest' });
        } catch (err) {
          if (my !== seq || !bodyEl) return;
          replace(bodyEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
        }
      }

      const sight = inspector.sight();
      /** The inspector as sections (ui/pane-sections, B-154): the paragraph marked, then the search, the document and the comments on its page (P-3257). */
      function renderInspector() {
        if (!slots) return;
        const d = docInfo(s.doc);
        const items = [searchInput ? { id: 'search', title: t(documents.length > 1 ? 'document.find' : 'common.search'), content: [documents.length > 1 ? docSel : null, searchInput] } : null];
        if (d) {
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('common.name'), value: d.name },
            d.title ? { label: t('document.title'), value: d.title } : null,
            d.author ? { label: t('document.author'), value: d.author } : null,
            { label: t('common.type'), value: d.type || '' },
            d.size ? { label: t('common.size'), value: i18n.formatBytes(d.size) } : null,
            { label: t('document.pages'), value: i18n.formatNumber(d.pages || 1) },
            d.paragraphs !== undefined ? { label: t('document.paragraphs'), value: i18n.formatNumber(d.paragraphs) } : null,
            d.words !== undefined ? { label: t('document.words'), value: i18n.formatNumber(d.words) } : null,
            d.created ? { label: t('common.created'), value: formatDate(d.created) } : null,
            d.modified ? { label: t('common.updated'), value: formatDate(d.modified) } : null,
          ].filter(Boolean);
          const labels = /** @type {any} */ (h('dm-input', { label: t('gallery.labels'), help: t('document.labels.help') }));
          labels.value = (d.labels || []).join(', ');
          labels.addEventListener('change', () => saveLabels(d, labels.value).catch(showError));
          items.push({ id: 'document', title: t('document.inspector'), content: [kv, labels,
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('document.download'), icon: 'download', size: 'sm', title: t('document.download.hint'), onClick: () => downloadOriginal(d.name) }),
              ui.button({ label: t('document.mask'), icon: 'eye-off', size: 'sm', title: t('document.mask.hint'), onClick: () => maskDocument(d).catch(showError) }))] });
        }
        if (s.selected) {
          const row = s.selected.row;
          const kv2 = /** @type {any} */ (h('dm-kv'));
          kv2.items = [
            { label: t('document.page'), value: String(row[idx.pageIndex]) },
            { label: t('document.paragraph'), value: String(row[idx.paragraphIndex]) },
            { label: t('common.type'), value: i18n.has('document.type.' + row[idx.typeIndex]) ? t('document.type.' + row[idx.typeIndex]) : String(row[idx.typeIndex]) },
            { label: t('document.characters'), value: i18n.formatNumber(String(row[idx.textIndex] || '').length) },
          ];
          const text = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '6', label: t('document.text') }));
          text.value = String(row[idx.textIndex] || '');
          // What a correction changes is the tip of the section's heading (B-151).
          items.unshift({ id: 'paragraph', title: t('document.selected'), tip: t('document.text.note'), content: [kv2, text,
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('common.save'), icon: 'save', size: 'sm', title: t('document.text.hint'), onClick: () => saveText(s.selected, text.value).catch(showError) }),
              ui.button({ title: t('tip.copy.text'), label: t('common.copy'), icon: 'copy', size: 'sm', onClick: () => D.require('platform/files').copyText(String(row[idx.textIndex] || '')).then(() => ui.toast.show(t('document.copied'), { kind: 'ok' }), () => ui.toast.show(t('devices.copy.failed'), { kind: 'warn' })) }))] });
        }
        if (d) {
          const block = D.require('ui/kinds/comment-block');
          const page = String(s.page || 1);
          items.push({ id: 'comments', title: t('comments.title'), content: block.create(ctx, ds, block.targetOf(ds, `page:${d.name}#${page}`, t('document.comment.target', { name: d.name, page }), (c) => (c === 'dokument' ? d.name : page)), { heading: false }) });
        }
        const sections = D.require('ui/pane-sections');
        if (!d) items.push({ id: 'hint', title: t('document.inspector'), content: sections.hint(t('document.help.short'), t('document.help')) });
        sight(slots.right, s.selected ? [ds.id, s.doc, s.selected.rowid] : [], () => sections.render(slots.right, 'pane.right.bearbeta', items));
      }
      const showError = (err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' });
      /** A document's labels live in the list of documents, which follows the dataset. */
      async function saveLabels(d, text) {
        d.labels = text.split(',').map((x) => x.trim()).filter(Boolean);
        const handle = await datasets.ensureOpen(ds.id);
        handle.meta.documents = documents;
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['documents', JSON.stringify(documents)]);
        await datasets.save(ds.id);
        datasets.notify('changed', { id: ds.id });
      }
      /** The text is corrected in the dataset. The original file is not touched, and the note says so. */
      async function saveText(selected, value) {
        const result = await D.require('data/recipes').apply(ds.id, 'edit_cell', { rowid: selected.rowid, column: 'text', value });
        selected.row[idx.textIndex] = result.value;
        shell.log(t('bearbeta.cell.saved', { column: 'text' }), 'ok');
        history(); renderBody();
      }
      async function maskDocument(d) {
        if (!(await ui.dialog.confirm(t('document.mask.confirm', { name: d.name }), { okLabel: t('document.mask') }))) return;
        const where = `${'"dokument"'} = '${String(d.name).replace(/'/g, "''")}'`;
        const result = await D.require('data/recipes').apply(ds.id, 'mask_personal', { column: 'text', where });
        ui.toast.show(t('document.masked', { n: i18n.formatNumber(result.rows || 0) }), { kind: 'ok', timeout: 8000 });
        shell.log(t('document.masked', { n: i18n.formatNumber(result.rows || 0) }), 'ok');
        // The text chosen is the one masked: what the field held before must not be saved back.
        await reselect(); history(); renderBody(); renderInspector();
      }
      function formatDate(v) { try { const d = new Date(v); return isNaN(d.getTime()) ? String(v) : i18n.formatDateTime(d); } catch (_e) { return String(v); } }
      async function downloadOriginal(name) {
        try {
          const file = await dsFiles.read(ds.id, name, 'original');
          if (!file) throw new Error(t('document.original.missing'));
          files.download(await D.require('platform/turns').blob(file.bytes, file.type), name);
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      function destroy() { seq++; clearTimeout(searchTimer); clearTimeout(chunkTimer); bodyEl = null; barEl = null; hintLine = null; slots = null; closePdfs(); }
      return { render, destroy, state: s };
    }
    return { create, MODES };
  });
})();
