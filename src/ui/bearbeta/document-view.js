// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Reading view in Bearbeta for document collections (kind "document"): one document at a time, either page by
 * page, as the whole document for continuous reading (with page markers), or, for PDF files, as the rendered page
 * from pdf.js. A search lists hits across the whole collection; the inspector shows the document's metadata and
 * lets the user download the original. The paragraph table stays one click away. Hantera can ask for a document
 * to be opened through the store key `openDocument` ({datasetId, document, page}).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/document-view', ['ui/base', 'data/datasets', 'data/dataset-files', 'platform/files', 'analysis/text'], (base, datasets, dsFiles, files, textAnalysis) => {
    const { h, t, i18n, replace } = base;
    const SEARCH_LIMIT = 200;
    const MODES = ['page', 'all', 'image'];
    /** Paragraphs appended per frame when the whole document is shown. */
    const CHUNK = 300;
    const ALL_LIMIT = 50000;

    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {{onTable: () => void}} options
     */
    function create(ctx, options) {
      const { ui, store } = ctx;
      /** Per-dataset state: the open document, page, mode (page, all or image) and the selected paragraph. */
      const s = { id: null, doc: '', page: 1, mode: 'page', search: '', selected: null, scrollTo: null };
      let full = null; let columns = []; let idx = null; let documents = [];
      let bodyEl = null; let navEl = null; let readingEl = null; let slots = null; let ds = null;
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
          Object.assign(s, { id: dataset.id, doc: '', page: 1, mode: 'page', search: '', selected: null, scrollTo: null });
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
          if (documents.some((d) => d.name === pending.document)) { s.doc = pending.document; s.page = Number(pending.page) || 1; s.selected = null; }
        }
        if (!documents.some((d) => d.name === s.doc)) { s.doc = documents.length ? documents[0].name : ''; s.page = 1; }
        if (s.mode === 'image' && !isPdf(s.doc)) s.mode = 'page';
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
        if (my !== seq || !slots) return;
        const docSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('document.select'), inline: true }));
        docSel.options = documents.map((d) => ({ value: d.name, label: d.pages > 1 ? `${d.name} (${t('document.pages.n', { n: d.pages })})` : d.name }));
        docSel.value = s.doc;
        docSel.addEventListener('change', () => { s.doc = docSel.value; s.page = 1; s.selected = null; if (s.mode === 'image' && !isPdf(s.doc)) s.mode = 'page'; renderNav(); renderBody(); renderInspector(); });
        const searchInput = /** @type {any} */ (h('dm-input', { type: 'search', placeholder: t('document.search.placeholder'), 'aria-label': t('common.search'), inline: true }));
        searchInput.value = s.search;
        searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { s.search = searchInput.value.trim(); renderBody(); }, 300); });
        navEl = h('div', { class: 'dm-row dm-document-nav' });
        readingEl = h('div', { class: 'dm-row dm-document-reading' });
        bodyEl = h('div', { class: 'dm-document dm-center-fill', tabindex: '0', 'aria-label': t('document.view') });
        replace(slots.center,
          h('div', { class: 'dm-page-head' },
            h('h1', null, ui.icon('book-open', 20), dataset.name, ' ', h('dm-badge', { text: t('document.files.n', { n: documents.length }) })),
            options.tabs ? options.tabs() : null,
            h('div', { class: 'dm-toolbar' },
              documents.length > 1 ? docSel : null, searchInput,
              options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', title: t('bearbeta.view.table.hint'), onClick: options.onTable }))),
          navEl, readingEl, bodyEl);
        renderNav(); renderBody(); renderInspector();
      }

      function renderNav() {
        if (!navEl) return;
        const pages = pagesOf(s.doc);
        const pdf = isPdf(s.doc);
        const modes = MODES.filter((m) => m !== 'image' || pdf);
        const modeSel = /** @type {any} */ (h('dm-select', { 'aria-label': t('document.mode'), inline: true }));
        modeSel.options = modes.map((m) => ({ value: m, label: t('document.mode.' + m) }));
        modeSel.value = s.mode;
        modeSel.addEventListener('change', () => { s.mode = modeSel.value; s.selected = null; renderNav(); renderBody(); });
        const paged = s.mode !== 'all' && pages > 1;
        const go = (p) => { s.page = Math.min(pages, Math.max(1, p)); s.selected = null; renderNav(); renderBody(); };
        const pageInput = /** @type {any} */ (h('dm-input', { type: 'number', min: '1', max: String(pages), 'aria-label': t('document.page'), inline: true, class: 'dm-document-page-input' }));
        pageInput.value = String(s.page);
        pageInput.addEventListener('change', () => go(Number(pageInput.value) || 1));
        replace(navEl,
          modeSel,
          paged ? ui.button({ label: t('document.prev'), icon: 'chevron-left', 'icon-only': true, size: 'sm', disabled: s.page <= 1, onClick: () => go(s.page - 1) }) : null,
          paged ? pageInput : null,
          h('span', { class: 'dm-help', text: paged ? t('document.page.of', { page: s.page, pages }) : (s.mode === 'all' && pages > 1 ? t('document.pages.n', { n: pages }) : '') }),
          paged ? ui.button({ label: t('document.next'), icon: 'chevron-right', 'icon-only': true, size: 'sm', disabled: s.page >= pages, onClick: () => go(s.page + 1) }) : null);
        renderReading();
      }
      /** Pages without text can be read from here. A page read by machine says so, with its picture one click away. */
      async function renderReading() {
        if (!readingEl || !ds) return;
        const ocr = D.require('data/ocr');
        const d = docInfo(s.doc); const el = readingEl; const page = s.page; const name = s.doc;
        const missing = await ocr.pagesWithoutText(ds.id, d).catch(() => []);
        if (el !== readingEl || page !== s.page || name !== s.doc) return;
        const reading = s.mode === 'all' ? null : ocr.readingOf(d, s.page);
        replace(readingEl,
          reading ? h('span', { class: 'dm-help', 'data-ocr-note': '', text: t('ocr.machine', { confidence: i18n.formatNumber(reading.confidence) }) }) : null,
          reading && s.mode === 'page' && isPdf(s.doc) ? ui.button({ label: t('ocr.show.page'), icon: 'image', size: 'sm', title: t('ocr.show.page.hint'), onClick: () => { s.mode = 'image'; renderNav(); renderBody(); } }) : null,
          missing.length ? h('span', { class: 'dm-help', 'data-ocr-missing': '', text: t('ocr.missing', { n: i18n.formatNumber(missing.length) }) }) : null,
          missing.length ? ui.button({ label: t('ocr.action'), icon: 'scan-line', size: 'sm', title: t('ocr.action.hint'), onClick: () => readPages(d, missing.length) }) : null);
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
      /** A paragraph as text: headings as h3, table rows in a monospace line, everything else as a paragraph. */
      function paragraphNode(row, rowid) {
        const type = row[idx.typeIndex]; const text = String(row[idx.textIndex] || '');
        const tag = type === 'rubrik' ? 'h3' : 'p';
        const el = h(tag, { class: type === 'tabell' ? 'dm-document-table' : null, tabindex: '0', 'data-rowid': String(rowid), 'aria-current': s.selected && s.selected.rowid === rowid ? 'true' : null, text });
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
            s.search = ''; s.doc = hit.document; s.page = Number(hit.page) || 1; if (s.mode === 'image') s.mode = 'page';
            s.selected = rowid !== null ? { rowid, row: rows[hit.row - 1].slice(1) } : null; s.scrollTo = { rowid, page: s.page };
            const input = slots && slots.center.querySelector('dm-input[type="search"]'); if (input) /** @type {any} */ (input).value = '';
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
          const width = Math.max(320, Math.min(1200, bodyEl.clientWidth - 32));
          await D.require('engines/pdf').render(doc, s.page, canvas, { width });
          if (my !== seq || !bodyEl) return;
          replace(bodyEl, canvas);
        } catch (err) {
          if (my !== seq || !bodyEl) return;
          replace(bodyEl, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
        }
      }

      function renderInspector() {
        if (!slots) return;
        const d = docInfo(s.doc);
        const items = [];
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
          items.push(h('h4', { text: t('document.inspector') }), kv, labels,
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('document.download'), icon: 'download', size: 'sm', title: t('document.download.hint'), onClick: () => downloadOriginal(d.name) })));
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
          items.push(h('h4', { text: t('document.selected') }), kv2, text,
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('common.save'), icon: 'save', size: 'sm', title: t('document.text.hint'), onClick: () => saveText(s.selected, text.value).catch(showError) })),
            h('p', { class: 'dm-help dm-small', text: t('document.text.note') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('common.copy'), icon: 'copy', size: 'sm', onClick: () => navigator.clipboard.writeText(String(row[idx.textIndex] || '')).then(() => ui.toast.show(t('document.copied'), { kind: 'ok' })).catch(() => {}) })));
        }
        if (d) {
          items.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('document.mask'), icon: 'eye-off', size: 'sm', title: t('document.mask.hint'), onClick: () => maskDocument(d).catch(showError) })));
          const block = D.require('ui/kinds/comment-block');
          const page = String(s.page || 1);
          items.push(block.create(ctx, ds, block.targetOf(ds, `page:${d.name}#${page}`, t('document.comment.target', { name: d.name, page }), (c) => (c === 'dokument' ? d.name : page))));
        }
        if (!items.length) items.push(h('p', { class: 'dm-help', text: t('document.help') }));
        replace(slots.right, items);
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
        renderBody();
      }
      async function maskDocument(d) {
        if (!(await ui.dialog.confirm(t('document.mask.confirm', { name: d.name }), { okLabel: t('document.mask') }))) return;
        const where = `${'"dokument"'} = '${String(d.name).replace(/'/g, "''")}'`;
        const result = await D.require('data/recipes').apply(ds.id, 'mask_personal', { column: 'text', where });
        ui.toast.show(t('document.masked', { n: i18n.formatNumber(result.rows || 0) }), { kind: 'ok', timeout: 8000 });
        shell.log(t('document.masked', { n: i18n.formatNumber(result.rows || 0) }), 'ok');
        renderBody();
      }
      function formatDate(v) { try { const d = new Date(v); return isNaN(d.getTime()) ? String(v) : i18n.formatDateTime(d); } catch (_e) { return String(v); } }
      async function downloadOriginal(name) {
        try {
          const file = await dsFiles.read(ds.id, name, 'original');
          if (!file) throw new Error(t('document.original.missing'));
          files.download(new Blob([file.bytes], { type: file.type }), name);
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      function destroy() { seq++; clearTimeout(searchTimer); clearTimeout(chunkTimer); bodyEl = null; navEl = null; slots = null; closePdfs(); }
      return { render, destroy, state: s };
    }
    return { create, MODES };
  });
})();
