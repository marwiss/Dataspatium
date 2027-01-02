// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Dokument tab in Exportera: pick or write a template, see a live preview for the selected
 * dataset, download the document in one of five formats, run a batch per group, and share templates. `open` brings a
 * dataset here with a template chosen, as the buttons Gör rapport and Gör underhållsplan do with a table of findings.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/docs/document-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'docgen/documents', 'docgen/generate', 'platform/files', 'data/datasets', 'ui/share/format-used'], (base, basic, overlays, documents, generate, files, datasets, formatUsed) => {
    const { h, t, i18n, replace } = base;
    /** A template that has been written in and not saved, while another mode is open. @type {any} */ let draft = null;
    /** The message about the latest document made, while it stands. @type {any} */ let told = null;
    /** Whether the template's text stands beside the document (E1): remembered from time to time. */ const OPEN = 'dataspatium.document.template';
    /** A document made from a template, among the kinds whose latest format is remembered. */ const MADE = 'from-template';
    const wasOpen = () => { try { return localStorage.getItem(OPEN) === 'open'; } catch { return false; } };
    const keepOpen = (/** @type {boolean} */ on) => { try { if (on) localStorage.setItem(OPEN, 'open'); else localStorage.removeItem(OPEN); } catch { /* not kept where nothing can be */ } };

    /**
     * The document over the whole width; the template's text, name, saving, files and help come with Ändra mallen.
     * @param {any} ctx shell context @param {{onEdit?: () => void}} [options] onEdit: the template was opened or shut, so that the inspector follows
     */
    function create(ctx, options = {}) {
      const { store, shell } = ctx;
      const el = h('div', { class: 'dm-stack' });
      const state = { templates: [], fits: /** @type {{key: string, ids: Set<string>}|null} */ (null), doc: null, dirty: false, format: formatUsed.get(MADE) || 'docx', busy: false, error: '', wanted: /** @type {string|null} */ (null), edit: wasOpen() || !!draft };
      let previewEl = null; let previewTimer = 0; let previewSeq = 0; let editor = null; let nameInput = null; let working = /** @type {{stop: AbortController, n: number}|null} */ (null);
      const unsubDocs = documents.subscribe(() => reload());
      function selectedDataset() { const st = store.get(); return st.datasets.find((d) => d.id === st.selectedId) || null; }

      async function reload() {
        state.templates = await documents.list();
        const wanted = state.wanted ? state.templates.find((x) => x.id === state.wanted) : null;
        if (wanted) { state.doc = Object.assign({}, wanted); state.dirty = false; }
        state.wanted = null;
        if (!state.doc && draft) { state.doc = draft; state.dirty = true; draft = null; }
        if (!state.doc) state.doc = Object.assign({}, state.templates[0]);
        render();
      }
      /** Choose a template by its id, now or as soon as the list is read. @param {string} id */
      function choose(id) {
        if (!state.templates.length) { state.wanted = id; return; }
        pick(id);
      }
      function pick(id) {
        const tpl = state.templates.find((x) => x.id === id);
        if (!tpl) return;
        state.doc = Object.assign({}, tpl); state.dirty = false; render();
      }

      /** Whether a template from somebody else reads other datasets, once the person has answered, with a way to be asked again. @param {any} doc */
      function answerOf(doc) {
        const kept = doc.id && state.templates.find((x) => x.id === doc.id); if (!kept || !kept.received || typeof kept.others !== 'boolean') return null;
        return h('div', { class: 'dm-row-wrap', 'data-doc-others': kept.others ? 'yes' : 'no' }, h('p', { class: 'dm-help', text: t(kept.others ? 'doc.others.on' : 'doc.others.off') }),
          basic.button({ label: t('doc.others.again'), title: t('tip.doc.others.again'), size: 'sm', variant: 'ghost', onClick: () => documents.others(doc.id, undefined) }));
      }
      /** Opens or shuts the template beside the document, which stays as it is drawn. */
      function toggleEdit() {
        state.edit = !state.edit; keepOpen(state.edit); render(true); if (options.onEdit) options.onEdit();
        const button = /** @type {HTMLElement|null} */ (el.querySelector('[data-doc-edit] button')); if (button) button.focus();
      }
      /** The templates as they are offered: those the dataset can fill first, and under them the others with what they need, which can be chosen all the same (E2). @param {any} ds */
      function offered(ds) {
        const named = (/** @type {any} */ x) => x.name + (x.builtin ? ' (' + t('doc.builtin') + ')' : ''); const ids = ds && state.fits && state.fits.key === keyOf(ds) ? state.fits.ids : null;
        if (!ids) return state.templates.map((x) => ({ value: x.id, label: named(x) }));
        const fits = (/** @type {any} */ x) => ids.has(x.id) || !generate.needOf(x);
        return [...state.templates.filter(fits).map((x) => ({ value: x.id, label: named(x), group: t('doc.group.fits', { name: ds.name }) })),
          ...state.templates.filter((x) => !fits(x)).map((x) => ({ value: x.id, label: `${x.name}: ${t(generate.needOf(x))}`, group: t('doc.group.other') }))];
      }
      const keyOf = (/** @type {any} */ ds) => `${ds.id}:${ds.updatedAt}:${state.templates.map((x) => x.id).join()}`;
      /** Finds out which templates the dataset can fill, which its columns tell. @param {any} ds @returns {Promise<boolean>} whether that is news */
      async function sort(ds) {
        if (!ds || (state.fits && state.fits.key === keyOf(ds))) return false;
        const key = keyOf(ds); const ids = await generate.fitting(state.templates, ds).then((list) => new Set(list.map((x) => x.id)), (err) => { D.log('document-panel', err); return null; });
        const now = selectedDataset(); if (!ids || !now || keyOf(now) !== key) return false;
        state.fits = { key, ids }; return true;
      }
      /** @param {boolean} [same] the same document: what is drawn of it stays */
      function render(same = false) {
        if (!state.doc) { replace(el, h('p', { class: 'dm-help', text: t('common.loading') })); return; }
        const doc = state.doc;
        const sel = /** @type {any} */ (h('dm-select', { label: t('doc.template') }));
        const list = () => { sel.options = offered(selectedDataset()); sel.value = doc.id || ''; }; list();
        sort(selectedDataset()).then((fresh) => { if (fresh && sel.isConnected) list(); });
        sel.addEventListener('change', async () => {
          // What has been written in the template is not saved until the person says so.
          if (!(await mayLeave())) { sel.value = doc.id || ''; return; }
          pick(sel.value);
        });
        nameInput = null; editor = null;
        if (state.edit) {
          nameInput = /** @type {any} */ (h('dm-input', { label: t('doc.name') }));
          nameInput.value = doc.name || '';
          nameInput.addEventListener('input', () => { doc.name = nameInput.value; state.dirty = true; });
          editor = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '18', label: t('doc.body'), mono: true }));
          editor.value = doc.body || '';
          editor.addEventListener('input', () => { doc.body = editor.value; state.dirty = true; schedulePreview(); });
        }
        const formatSel = /** @type {any} */ (h('dm-select', { label: t('doc.format') }));
        const formats = generate.formatsFor(doc); if (!formats.some((f) => f.id === state.format)) state.format = 'docx';
        formatSel.options = formats.map((f) => ({ value: f.id, label: f.label }));
        formatSel.value = state.format;
        formatSel.addEventListener('change', () => { state.format = formatSel.value; });
        const ds = selectedDataset(); const keep = same && !!previewEl; const shows = t('doc.preview') + (ds ? ': ' + ds.name : '');
        if (!keep) previewEl = h('div', { class: 'dm-doc-preview', role: 'region', tabindex: '0', 'aria-label': shows }, h('p', { class: 'dm-help', text: t('doc.preview.empty') }));
        // The passport is counted with the model's own categories: those the browser still has are told of here (P-2533).
        const toldEl = h('div', { 'data-doc-told': '' });
        if (doc.context === 'material-passport' && ds && ds.kind === 'model') D.ensure(['analysera'], () => { replace(toldEl, D.require('ui/analysis/climate-sources').told({ button: basic.button, dialog: overlays.dialog }, ds.id, {}, () => schedulePreview(0))); }).catch((err) => D.log('document-panel', err));
        el.className = state.edit ? 'dm-stack' : 'dm-center-fill dm-doc-show';
        replace(el,
          h('div', { class: 'dm-doc-head' }, sel, basic.button({ label: t('doc.edit'), title: t('doc.edit.tip'), icon: 'pencil', pressed: String(state.edit), 'data-doc-edit': '', onClick: toggleEdit })),
          doc.description ? h('p', { class: 'dm-help', text: doc.description }) : null,
          answerOf(doc),
          !state.edit ? null : h('div', { class: 'dm-form-grid' }, nameInput),
          !state.edit ? null : h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.doc.save'), label: doc.builtin ? t('doc.save.copy') : t('doc.save'), icon: 'save', onClick: () => saveTemplate(false) }),
            !doc.builtin ? basic.button({ title: t('tip.doc.copy'), label: t('doc.save.copy'), icon: 'copy', variant: 'ghost', onClick: () => saveTemplate(true) }) : null,
            !doc.builtin && doc.id ? basic.button({ label: t('common.delete'), icon: 'trash-2', variant: 'ghost', 'icon-only': true, onClick: removeTemplate }) : null,
            basic.button({ label: t('doc.export.template'), title: t('tip.doc.export'), icon: 'file-output', variant: 'ghost', onClick: () => files.download(new Blob([documents.exportJson(doc)], { type: 'application/json' }), files.safeName(doc.name || 'mall', 'doc.json')) }),
            basic.button({ title: t('tip.doc.import'), label: t('doc.import.template'), icon: 'upload', variant: 'ghost', onClick: importTemplate })),
          toldEl,
          !state.edit ? previewEl : h('div', { class: 'dm-doc-layout' },
            h('div', { class: 'dm-stack-sm dm-doc-editor' }, editor),
            h('div', { class: 'dm-stack-sm' }, h('span', { class: 'dm-label', text: shows }), previewEl)),
          h('div', { class: 'dm-row-wrap dm-row-stuck dm-doc-actions' },
            formatSel,
            basic.button({ title: t('tip.doc.create'), label: t('doc.create'), icon: 'download', variant: 'primary', disabled: !ds, onClick: createDocument }),
            // A document of a whole model or a whole list of requirements knows no groups: every file would be the same.
            doc.context ? null : basic.button({ label: t('doc.batch'), title: t('tip.doc.batch'), icon: 'layers', disabled: !ds, onClick: batchDocuments })),
          ds ? null : h('p', { class: 'dm-help', text: t('doc.no.dataset') }));
        if (!keep) schedulePreview(0);
      }

      /** The columns a document per group can be made by, and the one proposed first. @param {any[]} columns */
      function groupings(columns) {
        const list = columns.filter((c) => c.type !== 'number'); return { list, first: list.find((c) => /^(kommun|region|lan|län|ar|år|year|grupp)$/i.test(c.name)) || list[0] || null };
      }
      /** A template that names its group is shown with the first one as an example, by the column One file per group proposes (E5); null for the others. @param {any} ds */
      async function exampleOf(ds) {
        if (state.doc.context || !/\{\{[#^{&\s]*grupp(kolumn)?\s*\}/.test(state.doc.body || '')) return null;
        const column = groupings(await datasets.columns(ds.id)).first; if (!column) return null;
        const vizData = D.require('viz/data'); const [value] = await vizData.distinctValues(ds.id, column.name, 1);
        return value === undefined ? null : { column: column.name, value, said: t('doc.preview.group', { group: vizData.labelOf(value, column.type), column: column.label || column.name, many: t('doc.batch'), one: t('doc.create') }) };
      }
      function schedulePreview(delay = 500) { clearTimeout(previewTimer); previewTimer = setTimeout(renderPreview, delay); }
      async function renderPreview() {
        const ds = selectedDataset();
        if (!previewEl || !state.doc) return;
        if (!ds) { replace(previewEl, h('p', { class: 'dm-help', text: t('doc.preview.empty') })); return; }
        const seq = ++previewSeq;
        previewEl.classList.add('dm-rendering');
        // Past a second it shows how far it has come, with Avbryt. Those typed meanwhile wait for the same work and stop with it.
        const own = working || (working = { stop: new AbortController(), n: 0 }); own.n++; const { signal } = own.stop;
        const bar = /** @type {any} */ (h('dm-progress', { value: '0', label: t('doc.preview.making'), 'data-doc-progress': '' }));
        const timer = !state.doc.context ? 0 : setTimeout(() => { if (seq !== previewSeq) return; previewEl.classList.remove('dm-rendering'); replace(previewEl, h('div', { class: 'dm-stack-sm', role: 'status' }, h('p', { class: 'dm-help', text: t('doc.preview.making') }), bar, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.cancel'), size: 'sm', title: t('doc.preview.stop.tip'), 'data-doc-stop': '', onClick: () => own.stop.abort() })))); }, 1000);
        try {
          const example = await exampleOf(ds);
          const res = await generate.preview(state.doc, ds.id, { maxRows: 200, group: example ? { column: example.column, value: example.value } : undefined, signal, onProgress: (share) => bar.setAttribute('value', String(Math.round(share * 100))) });
          if (seq !== previewSeq) return;
          replace(previewEl, example ? h('p', { class: 'dm-help', 'data-doc-example': '', text: example.said }) : null, res.el);
        } catch (err) {
          if (seq !== previewSeq) return;
          if (signal.aborted) replace(previewEl, h('p', { class: 'dm-help', text: t('doc.preview.stopped') }), h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('doc.preview.again'), size: 'sm', title: t('doc.preview.again.tip'), 'data-doc-again': '', onClick: () => schedulePreview(0) })));
          else replace(previewEl, h('p', { class: 'dm-error dm-small', text: t('doc.error', { message: (err && err.message) || String(err) }) }));
        } finally { clearTimeout(timer); own.n--; if (working === own && (!own.n || signal.aborted)) working = null; if (seq === previewSeq) previewEl.classList.remove('dm-rendering'); }
      }

      async function saveTemplate(asCopy) {
        const doc = state.doc;
        const record = Object.assign({}, doc, { id: asCopy || doc.builtin ? null : doc.id, name: nameInput ? nameInput.value.trim() : doc.name, body: editor ? editor.value : doc.body, builtin: false });
        if (doc.builtin && record.name === doc.name) record.name = doc.name + t('doc.copy.suffix');
        const saved = await documents.save(record);
        state.doc = Object.assign({}, saved); state.dirty = false;
        shell.log(t('doc.saved', { name: saved.name }), 'ok'); overlays.toast.show(t('doc.saved', { name: saved.name }), { kind: 'ok' });
        await reload();
      }
      async function removeTemplate() {
        if (!(await overlays.dialog.confirm(t('doc.delete.confirm', { name: state.doc.name }), { danger: true, okLabel: t('common.delete') }))) return;
        await documents.remove(state.doc.id);
        state.doc = null;
        shell.log(t('doc.deleted'), 'ok');
        await reload();
      }
      /** Whether what has been written in the template may go: asked when it is not saved. */
      const mayLeave = async () => !state.dirty || await overlays.dialog.confirm(t('doc.discard', { name: (state.doc && state.doc.name) || '' }), { okLabel: t('doc.discard.ok') });
      /** What a document could not show is told when it is made: its place is empty, and the file has left. What was said of the one before it goes, as two such messages would lie over Skapa dokument. @param {string[]} problems */
      const tell = (problems) => { if (told) { told.remove(); told = null; } if (!problems.length) return; const text = problems.join(' '); shell.log(text, 'warn'); told = overlays.toast.show(text, { kind: 'warn', timeout: 15000 }); };
      async function importTemplate() {
        const [file] = await files.pick({ accept: '.json' });
        if (!file) return;
        try { const saved = await documents.importJson(await file.text()); shell.log(t('doc.imported', { name: saved.name }), 'ok'); await reload(); if (await mayLeave()) pick(saved.id); } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      /** A document made for a handover is reviewed before it leaves (P-1142); the options to make it with, or null when cancelled. */
      const review = async (doc, id) => (doc.context ? (await D.ensure(['share'], () => D.require('ui/share/review'))).handover(ctx, doc, id) : {});

      async function createDocument() {
        const ds = selectedDataset();
        if (!ds || state.busy) return;
        state.busy = true;
        try {
          const doc = Object.assign({}, state.doc, { body: editor ? editor.value : state.doc.body, name: nameInput ? nameInput.value.trim() || state.doc.name : state.doc.name });
          const reviewed = await review(doc, ds.id);
          if (!reviewed) { state.busy = false; return; }
          const result = await generate.generate(doc, ds.id, state.format, reviewed);
          files.download(result.blob, result.filename); formatUsed.set(MADE, state.format);
          shell.log(t('doc.created', { name: result.filename }) + ` (${i18n.formatBytes(result.blob.size)})`, 'ok');
          overlays.toast.show(t('doc.created', { name: result.filename }), { kind: 'ok' }); tell(result.problems);
        } catch (err) { shell.log(String((err && err.message) || err), 'error'); overlays.toast.show(t('doc.error', { message: (err && err.message) || String(err) }), { kind: 'error', timeout: 10000 }); }
        state.busy = false;
      }

      async function batchDocuments() {
        const ds = selectedDataset();
        if (!ds) return;
        const columns = await datasets.columns(ds.id);
        const column = /** @type {any} */ (h('dm-select', { label: t('viz.batch.column') }));
        const by = groupings(columns); column.options = by.list.map((c) => ({ value: c.name, label: `${c.name} (${t('type.' + c.type)})` }));
        column.value = by.first ? by.first.name : '';
        const formatSel = /** @type {any} */ (h('dm-select', { label: t('doc.format') }));
        formatSel.options = generate.formatsFor(state.doc).map((f) => ({ value: f.id, label: f.label })); formatSel.value = state.format;
        const pattern = /** @type {any} */ (h('dm-input', { label: t('viz.batch.pattern'), help: t('doc.batch.pattern.help') })); pattern.value = '{dokument}-{grupp}';
        const limit = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.batch.limit'), min: '1', max: '5000' })); limit.value = '200';
        const ok = await overlays.dialog.open({ title: t('doc.batch.title'), help: 'dokument#så-börjar-du-skriva-en-rapport', body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('doc.batch.help') }), h('div', { class: 'dm-form-grid' }, column, formatSel, pattern, limit)), size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('viz.batch.run'), variant: 'primary', value: true, primary: true, check: () => { if (column.value) return true; overlays.toast.show(t('op.missing', { fields: t('viz.batch.column') }), { kind: 'warn' }); return false; } }] });
        if (ok !== true) return;
        const reviewed = await review(state.doc, ds.id).catch((err) => { overlays.toast.show(t('doc.error', { message: (err && err.message) || String(err) }), { kind: 'error', timeout: 10000 }); return null; });
        if (!reviewed) return;
        const abort = new AbortController();
        const toast = overlays.toast.show(t('viz.batch.progress', { done: 0, total: '?', value: '' }), { kind: 'info', timeout: 0, action: { label: t('api.cancel'), onClick: () => abort.abort() } });
        try {
          const doc = Object.assign({}, state.doc, { body: editor ? editor.value : state.doc.body });
          const result = await generate.batch(doc, ds.id, { reviewed: /** @type {any} */ (reviewed).reviewed, groupColumn: column.value, format: formatSel.value, pattern: pattern.value, limit: Number(limit.value) || 200, signal: abort.signal, onProgress: (p) => { const el2 = toast.querySelector('.dm-toast-text'); if (el2) el2.textContent = t('viz.batch.progress', { done: p.done, total: p.total, value: p.value }); } });
          const name = files.safeName(`${doc.name} per ${column.value}`, 'zip');
          files.download(result.blob, name); state.format = formatSel.value; formatUsed.set(MADE, state.format); render(true);
          overlays.toast.show(t('doc.batch.done', { n: result.count, name }) + (result.errors.length ? ' ' + t('viz.batch.errors', { n: result.errors.length }) : '') + (result.left ? ' ' + result.left : ''), { kind: result.errors.length || result.left ? 'warn' : 'ok', timeout: 10000 });
          tell(result.problems.filter((p) => p !== result.left && !result.errors.some((e) => p === `${e.group}: ${e.message}`)));
        } catch (err) { if (!(err && err.kind === 'aborted')) overlays.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); }
        finally { toast.remove(); }
      }

      /** Help for the inspector. */
      /**
       * The templates' syntax as the inspector's sections (ui/pane-sections, B-154): each with its short explanation inside (B-151). None while the template is shut.
       * @returns {Array<{id: string, title: string, content: any}>}
       */
      function helpSections() {
        if (!state.edit) return [];
        const items = ['datamangd', 'beskrivning', 'antal_rader', 'antal_kolumner', 'kalla', 'kreditering', 'datum', 'tid', 'app', 'grupp', 'gruppkolumn', 'summor.kolumn', 'medel.kolumn', 'minsta.kolumn', 'storsta.kolumn'];
        const explain = (key) => h('p', { class: 'dm-help dm-small', text: t(key) });
        return [
          { id: 'doc-vars', title: t('doc.help.title'), content: [explain('doc.help.vars'), h('ul', { class: 'dm-stack-sm dm-doc-help' }, items.map((k) => h('li', null, h('code', { text: '{{' + k + '}}' }))))] },
          { id: 'doc-loops', title: t('doc.help.loops.title'), content: [explain('doc.help.loops'), h('pre', { class: 'dm-doc-help-pre', text: t('doc.help.example.loop') })] },
          { id: 'doc-table', title: t('doc.help.table.title'), content: [explain('doc.help.table'), h('pre', { class: 'dm-doc-help-pre', text: t('doc.help.example.table') })] },
          { id: 'doc-chart', title: t('doc.help.chart.title'), content: [explain('doc.help.chart'), h('pre', { class: 'dm-doc-help-pre', text: t('doc.help.example.chart') })] },
          { id: 'doc-markdown', title: t('doc.help.markdown.title'), content: explain('doc.help.markdown') },
        ];
      }

      function onDatasetChange() { if (state.doc) { render(); } }
      function destroy() { if (state.dirty && state.doc) draft = state.doc; unsubDocs(); clearTimeout(previewTimer); }
      reload();
      return { el, render, helpSections, onDatasetChange, destroy, state, choose };
    }

    /**
     * Open the generator in Exportera › Dokument with a dataset selected and a template chosen (Exportera takes `pendingDocument`).
     * @param {any} ctx shell context @param {string} datasetId @param {string} templateId @returns {boolean} whether it could
     */
    function open(ctx, datasetId, templateId) {
      if (!ctx || !ctx.store || !ctx.shell || typeof ctx.shell.activate !== 'function' || !datasetId) return false;
      ctx.store.set({ selectedId: datasetId, pendingDocument: { templateId, datasetId, at: Date.now() } });
      ctx.shell.activate('exportera');
      return true;
    }
    return { create, open };
  });
})();
