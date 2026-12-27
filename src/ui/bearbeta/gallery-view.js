// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Gallery view in Bearbeta for datasets of kind "images": the thumbnails in a grid with file name and date under a head with the
 * name and the views (F586 a: the gallery, the map where the pictures have places, the table), the tools in the view bar. The
 * inspector has the filter and the sort order, and on click the picture's details (size, camera, position, description) with a
 * larger preview; the description can be edited there as a logged recipe step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/gallery-view', ['ui/base', 'data/datasets', 'data/dataset-files', 'data/recipes', 'analysis/images', 'platform/files', 'ui/view-bar', 'ui/bearbeta/inspector-sections'], (base, datasets, dsFiles, recipes, imageAnalysis, files, viewBar, inspector) => {
    /** The column for a picture's labels; it comes when the first label is set. */
    const LABELS = 'etiketter';
    const { h, t, i18n, replace } = base;
    const PAGE = 120;
    const SORTS = [{ value: 'name', label: 'gallery.sort.name' }, { value: 'date', label: 'gallery.sort.date' }, { value: 'size', label: 'gallery.sort.size' }];

    /**
     * @param {any} ctx shell context (ui, services, store, shell)
     * @param {{onTable: () => void, onChanged?: () => void, onMap?: (() => void)|null, tabs?: Function, onLoose?: () => void}} options
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      const s = { id: null, search: '', sort: 'name', shown: PAGE, selected: null, scrollTo: null };
      let ds = null; let columns = []; let idx = null; let rows = [];
      let gridEl = null; let slots = null; let countEl = null;
      /** The filter and the sort order, fields of the inspector kept over its redraws. */
      let searchInput = null; let sortSel = null;
      let seq = 0; let searchTimer = 0;

      async function load(dataset) {
        ds = dataset;
        if (s.id !== dataset.id) { Object.assign(s, { id: dataset.id, search: '', sort: 'name', shown: PAGE, selected: null }); }
        columns = await datasets.columns(dataset.id);
        idx = imageAnalysis.indexes(columns);
        const sortCol = s.sort === 'date' ? columns[idx.dateIndex] : s.sort === 'size' ? columns[idx.sizeIndex] : columns[idx.fileIndex];
        rows = await datasets.query(dataset.id, { search: s.search || undefined, orderBy: sortCol ? sortCol.name : undefined, dir: s.sort === 'name' ? 'asc' : 'desc', withRowId: true, limit: 20000 });
        // A picture asked for from Hantera (store key openImage) is selected and scrolled into view.
        const pending = store.get().openImage;
        if (pending && pending.datasetId === dataset.id) {
          store.set({ openImage: null });
          const r = rows.find((x) => String(x[1 + idx.fileIndex]) === String(pending.name));
          if (r) { s.selected = { rowid: r[0], row: r.slice(1) }; s.scrollTo = r[0]; const at = rows.indexOf(r); if (at >= s.shown) s.shown = at + PAGE; }
        }
      }

      /**
       * @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target
       */
      async function render(dataset, target) {
        slots = target;
        const my = ++seq;
        await load(dataset);
        if (my !== seq || !slots) return;
        const hasPlaces = await D.require('data/facets').has(dataset.id, 'spatial').catch(() => false);
        if (my !== seq || !slots) return;
        searchInput = /** @type {any} */ (h('dm-input', { type: 'search', label: t('common.filter'), placeholder: t('gallery.search.placeholder'), 'data-gallery-search': '' }));
        searchInput.value = s.search;
        searchInput.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { s.search = searchInput.value.trim(); s.shown = PAGE; refresh(); }, 300); });
        sortSel = /** @type {any} */ (h('dm-select', { label: t('gallery.sort'), 'data-gallery-sort': '' }));
        sortSel.options = SORTS.map((o) => ({ value: o.value, label: t(o.label) }));
        sortSel.value = s.sort;
        sortSel.addEventListener('change', () => { s.sort = sortSel.value; refresh(); });
        countEl = h('dm-badge', { text: '' });
        gridEl = h('div', { class: 'dm-photos dm-center-fill', 'aria-label': t('gallery.view') });
        const map = !!(options.onMap && hasPlaces);
        const showMenu = viewBar.menuOf({ id: 'view', buttons: [viewBar.looseButton(options),
          map && !options.tabs ? ui.button({ label: t('gallery.view.map'), icon: 'map', size: 'sm', title: t('gallery.view.map.hint'), onClick: options.onMap }) : null,
          options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', size: 'sm', title: t('bearbeta.view.table.hint'), onClick: options.onTable })] });
        const tools = [
          viewBar.tool({ label: t('common.filter'), icon: 'filter', title: t('gallery.filter.hint'), 'data-gallery-find': '', onClick: () => viewBar.reveal(shell, searchInput) }),
          viewBar.tool({ label: t('selection.use'), icon: 'list-checks', title: t('selection.use.hint'), 'data-gallery-use': '', onClick: () => {
            const made = D.require('data/selection').set({ datasetId: dataset.id, rowids: rows.map((r) => r[0]) });
            ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
          } }),
          viewBar.tool({ label: t('ocr.action'), icon: 'scan-line', title: t('ocr.gallery.hint'), 'data-gallery-ocr': '', onClick: readAll }),
        ];
        replace(slots.center, viewBar.frame({ attrs: { 'data-gallery-frame': '' }, body: h('div', { class: 'dm-view-body' }, gridEl), bar: viewBar.create({ label: t('gallery.tools'), lead: tools, trail: showMenu.nodes }),
          head: viewBar.head({ icon: 'images', title: dataset.name, badges: [countEl], fit: true, tabs: options.tabs ? options.tabs({ loose: false, map }) : null }) }));
        renderGrid(); renderInspector();
      }
      /** The pictures on show become a document collection of their own. */
      async function readAll() {
        const names = rows.map((r) => String(r[1 + idx.fileIndex]));
        if (!names.length) return;
        const made = await D.require('ui/kinds/ocr-dialog').open(ctx, {
          title: t('ocr.action'), lead: t('ocr.lead.pictures', { n: i18n.formatNumber(names.length) }),
          progress: (done, total) => t('ocr.progress.pictures', { done: i18n.formatNumber(done), total: i18n.formatNumber(total) }),
          run: (o) => D.require('data/ocr').picturesToDocuments(ds.id, names, Object.assign(o, { name: t('ocr.collection.name', { name: ds.name }) })),
        });
        if (!made) return;
        ui.toast.show(t('ocr.done.pictures', { name: made.name }), { kind: 'ok', timeout: 8000 });
        store.set({ selectedId: made.id });
      }
      async function refresh() {
        if (!ds) return;
        const my = ++seq;
        await load(ds);
        if (my !== seq) return;
        renderGrid();
      }

      async function renderGrid() {
        if (!gridEl || !ds) return;
        const my = seq;
        countEl.textContent = s.search ? t('gallery.count.of', { shown: i18n.formatNumber(rows.length), total: i18n.formatNumber(ds.rowCount || rows.length) }) : t('gallery.count', { n: i18n.formatNumber(rows.length) });
        if (!rows.length) { replace(gridEl, h('dm-empty-state', { icon: 'image', heading: t('gallery.empty'), text: s.search ? t('gallery.empty.search') : t('gallery.empty.hint') })); return; }
        const items = [];
        for (const r of rows.slice(0, s.shown)) items.push(await itemNode(r));
        if (my !== seq || !gridEl) return;
        replace(gridEl, items, rows.length > s.shown ? h('div', { class: 'dm-photos-more' }, ui.button({ title: t('tip.more'), label: t('gallery.more', { n: i18n.formatNumber(rows.length - s.shown) }), icon: 'chevron-down', onClick: () => { s.shown += PAGE; renderGrid(); } })) : null);
        if (s.scrollTo !== null && s.scrollTo !== undefined) {
          const el = gridEl.querySelector(`[data-rowid="${s.scrollTo}"]`);
          s.scrollTo = null;
          if (el) { try { el.scrollIntoView({ block: 'center' }); } catch (_e) { /* ignore */ } }
        }
      }
      async function itemNode(r) {
        const rowid = r[0]; const row = r.slice(1);
        const name = String(row[idx.fileIndex] || '');
        const url = await dsFiles.url(ds.id, name, 'thumb').catch(() => null);
        const img = url ? h('img', { src: url, alt: name, loading: 'lazy', decoding: 'async' }) : h('div', { class: 'dm-photos-missing' }, ui.icon('image', 24));
        const date = row[idx.dateIndex] ? String(row[idx.dateIndex]).slice(0, 10) : '';
        const el = h('button', { type: 'button', class: 'dm-photos-item', 'data-rowid': String(rowid), 'aria-current': s.selected && s.selected.rowid === rowid ? 'true' : null, 'data-tip': [name, date, row[idx.cameraIndex] || ''].filter(Boolean).join(' · ') },
          h('span', { class: 'dm-photos-thumb' }, img),
          h('span', { class: 'dm-photos-caption' }, h('span', { class: 'dm-truncate', text: name }), h('span', { class: 'dm-list-sub', text: date || `${row[idx.widthIndex] || '?'} × ${row[idx.heightIndex] || '?'}` })));
        // On a narrow screen the picture's details lie in a sheet, which nothing else would show.
        el.addEventListener('click', () => { select(rowid, row, el); if (shell && shell.showInspector) shell.showInspector(true); });
        el.addEventListener('dblclick', () => openPreview(row));
        return el;
      }
      function select(rowid, row, el) {
        s.selected = { rowid, row };
        if (gridEl) for (const other of gridEl.querySelectorAll('[aria-current]')) other.removeAttribute('aria-current');
        if (el) el.setAttribute('aria-current', 'true');
        renderInspector();
      }
      async function openPreview(row) {
        const name = String(row[idx.fileIndex] || '');
        const url = await dsFiles.url(ds.id, name, 'preview').catch(() => null);
        if (!url) { ui.toast.show(t('gallery.preview.missing'), { kind: 'warn' }); return; }
        await ui.dialog.open({ title: name, size: 'lg', body: h('div', { class: 'dm-photos-preview' }, h('img', { src: url, alt: row[idx.descIndex] || name })), actions: [{ label: t('common.close'), value: true, primary: true }] });
      }

      const sight = inspector.sight();
      /** The inspector as sections (ui/pane-sections, B-154): the picture chosen, its description and place, and its comments, then the filter and the order (P-3257). */
      async function renderInspector() {
        if (!slots) return;
        const sections = D.require('ui/pane-sections');
        const find = searchInput ? { id: 'find', title: t('gallery.find'), content: [searchInput, sortSel] } : null;
        const inspect = (/** @type {any[]} */ list) => sight(slots.right, s.selected ? [ds.id, s.selected.rowid] : [], () => sections.render(slots.right, 'pane.right.bearbeta', s.selected ? [...list, find] : [find, ...list], s.selected ? `${ds.id}|${s.selected.rowid}` : ds.id));
        if (!s.selected) { inspect([{ id: 'picture', title: t('gallery.picture'), content: sections.hint(t('gallery.help')) }]); return; }
        const row = s.selected.row; const rowid = s.selected.rowid;
        const name = String(row[idx.fileIndex] || '');
        const url = await dsFiles.url(ds.id, name, 'preview').catch(() => null);
        if (!slots || !s.selected || s.selected.rowid !== rowid) return;
        const kv = /** @type {any} */ (h('dm-kv'));
        const lon = row[idx.lonIndex]; const lat = row[idx.latIndex];
        kv.items = [
          { label: t('common.type'), value: String(row[idx.typeIndex] || '') },
          { label: t('common.size'), value: i18n.formatBytes(Number(row[idx.sizeIndex]) || 0) },
          { label: t('gallery.dimensions'), value: `${row[idx.widthIndex] || '?'} × ${row[idx.heightIndex] || '?'}` },
          row[idx.dateIndex] ? { label: t('gallery.date'), value: String(row[idx.dateIndex]) } : null,
          row[idx.cameraIndex] ? { label: t('gallery.camera'), value: String(row[idx.cameraIndex]) } : null,
          typeof lon === 'number' && typeof lat === 'number' ? { label: t('gallery.position'), value: `${i18n.formatNumber(lat, { maximumFractionDigits: 5 })}, ${i18n.formatNumber(lon, { maximumFractionDigits: 5 })}` } : null,
          typeof row[idx.altIndex] === 'number' ? { label: t('gallery.altitude'), value: i18n.formatNumber(row[idx.altIndex], { maximumFractionDigits: 1 }) + ' m' } : null,
        ].filter(Boolean);
        const desc = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('gallery.description') }));
        desc.value = row[idx.descIndex] ? String(row[idx.descIndex]) : '';
        const labelsAt = columns.findIndex((c) => c.name === LABELS);
        const labels = /** @type {any} */ (h('dm-input', { label: t('gallery.labels'), help: t('gallery.labels.help') }));
        labels.value = labelsAt >= 0 && row[labelsAt] ? String(row[labelsAt]) : '';
        const latIn = /** @type {any} */ (h('dm-input', { label: t('soka.place.lat'), inputmode: 'decimal' }));
        const lonIn = /** @type {any} */ (h('dm-input', { label: t('soka.place.lon'), inputmode: 'decimal' }));
        latIn.value = typeof lat === 'number' ? String(lat) : '';
        lonIn.value = typeof lon === 'number' ? String(lon) : '';
        const readOne = ui.button({ label: t('ocr.picture'), icon: 'scan-line', size: 'sm', title: t('ocr.picture.hint'), onClick: async () => {
          const res = await D.require('ui/kinds/ocr-dialog').open(ctx, { title: t('ocr.picture'), lead: t('ocr.lead.picture', { name }), progress: () => t('ocr.running'), run: (o) => D.require('data/ocr').readPicture(ds.id, name, o) });
          if (!res) return;
          const text = D.require('data/ocr').paragraphsOf(res.text).join('\n\n');
          desc.value = desc.value ? `${desc.value}\n\n${text}` : text; saveable();
          ui.toast.show(t('ocr.picture.done', { confidence: i18n.formatNumber(res.confidence) }), { kind: 'ok', timeout: 8000 });
        } });
        const save = ui.button({ title: t('tip.photo.save'), label: t('common.save'), icon: 'save', size: 'sm', onClick: async () => {
          try {
            await savePicture(rowid, row, { description: desc.value, labels: labels.value, lat: latIn.value, lon: lonIn.value });
            if (options.onChanged) options.onChanged();
          } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        } });
        // Spara is off, with why, until something differs from what the picture has.
        const fields = [desc, labels, latIn, lonIn]; const had = fields.map((f) => String(f.value));
        const saveable = () => { const same = fields.every((f, i) => String(f.value).trim() === had[i].trim()); save.disabled = same; save.setAttribute('title', same ? t('element.edit.err.none') : ''); };
        for (const f of fields) for (const type of ['input', 'change']) f.addEventListener(type, saveable);
        saveable();
        const block = D.require('ui/kinds/comment-block');
        inspect([
          { id: 'picture', title: name, content: [
            url ? h('button', { type: 'button', class: 'dm-photos-inspector-preview', 'aria-label': t('gallery.open.large'), onclick: () => openPreview(row) }, h('img', { src: url, alt: '' })) : null,
            kv,
            h('div', { class: 'dm-row-wrap' },
              ui.button({ title: t('tip.photo.large'), label: t('gallery.open.large'), icon: 'eye', size: 'sm', onClick: () => openPreview(row) }),
              ui.button({ label: t('gallery.download'), icon: 'download', size: 'sm', title: t('gallery.download.hint'), onClick: () => downloadPreview(name) }))] },
          // What the place does is the tip of the section's heading (B-151).
          { id: 'picture-edit', title: t('gallery.edit.title'), tip: t('gallery.place.help'), content: h('div', { class: 'dm-stack' }, desc, labels, h('div', { class: 'dm-form-grid' }, latIn, lonIn), h('div', { class: 'dm-row-wrap' }, save, readOne)) },
          { id: 'comments', title: t('comments.title'), content: block.create(ctx, ds, block.targetOf(ds, `image:${name}`, name, () => name), { heading: false }) },
        ]);
      }
      /** A number typed with a comma or a point, or null when the field is empty. */
      function coordinate(text, limit) {
        const raw = String(text || '').trim().replace(',', '.');
        if (!raw) return null;
        const v = Number(raw);
        if (!Number.isFinite(v) || Math.abs(v) > limit) throw new Error(t('gallery.place.err'));
        return v;
      }
      /** Saves what changed: the description, the labels (their column comes when first needed) and the place. */
      async function savePicture(rowid, row, input) {
        const lat = coordinate(input.lat, 90); const lon = coordinate(input.lon, 180);
        if ((lat === null) !== (lon === null)) throw new Error(t('gallery.place.err'));
        const set = async (index, name, value) => {
          const before = index >= 0 && row[index] !== undefined ? row[index] : null;
          const empty = value === null || value === '';
          if (empty ? before === null || before === '' : String(before) === String(value)) return;
          const result = await recipes.apply(ds.id, 'edit_cell', { rowid, column: name, value: empty ? null : String(value), decimal: 'point' });
          if (index >= 0) row[index] = result.value;
          shell.log(t('bearbeta.cell.saved', { column: name }), 'ok');
        };
        await set(idx.descIndex, columns[idx.descIndex].name, input.description.trim());
        const labels = input.labels.split(',').map((x) => x.trim()).filter(Boolean).join(', ');
        if (labels && !columns.some((c) => c.name === LABELS)) {
          await recipes.apply(ds.id, 'add_column', { name: LABELS, type: 'text', expression: 'null' });
          columns = await datasets.columns(ds.id);
          idx = imageAnalysis.indexes(columns);
        }
        if (columns.some((c) => c.name === LABELS)) await set(columns.findIndex((c) => c.name === LABELS), LABELS, labels);
        await set(idx.latIndex, columns[idx.latIndex].name, lat);
        await set(idx.lonIndex, columns[idx.lonIndex].name, lon);
      }
      async function downloadPreview(name) {
        try {
          const file = await dsFiles.read(ds.id, name, 'preview');
          if (!file) throw new Error(t('gallery.preview.missing'));
          files.download(await D.require('platform/turns').blob(file.bytes, file.type), name.replace(/\.[^.]+$/, '') + (file.type === 'image/png' ? '.png' : '.jpg'));
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      function destroy() { seq++; clearTimeout(searchTimer); gridEl = null; slots = null; countEl = null; }
      return { render, destroy, state: s };
    }
    return { create, SORTS };
  });
})();
