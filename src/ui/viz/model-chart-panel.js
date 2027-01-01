// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Editor for the chart kind "model" in Visualisera: a saved picture of an IFC model or a DXF drawing with its filter
 * and camera. The chart keeps which elements show and from where the camera looks; export and dashboards draw it
 * again through viz/model-draw. *Visning* shows instead one of the model's drawings (K7, B-143: ui/viz/drawing-form), whose
 * settings are kept with the model; the chart then exports that sheet as SVG or PDF.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/model-chart-panel', ['ui/base', 'ui/basic', 'viz/model-draw', 'data/model', 'data/datasets', 'ui/view-bar', 'ui/viz/drawing-form', 'data/model-structure'], (base, basic, draw, model, datasets, viewBar, drawingForm, structure) => {
    const { h, t, i18n, replace } = base;
    const select = basic.select;
    /** Whether a drawing's sheet has the whole width, over its settings (*Större*); kept while the app is open. */
    let wide = false;

    /**
     * `ctx` (the shell's store and shell) lets a drawing's form hand its drawings to the model's change set in Bearbeta (B-147).
     * @param {{chart: any, onChange: (def: any) => void, log: Function, onInspect?: () => void, onShown?: (drawing: boolean) => void, ctx?: any}} options onShown: whether a drawing is shown now, and no 3D view
     */
    function create(options) {
      const { chart } = options;
      if (!chart.model) chart.model = { datasetId: chart.datasetId, visible: null, filter: { typ: '', vaning: '', lager: '', search: '' }, view: null };
      const def = chart.model;
      /** The bar's tools of what is on its way: a sheet does not turn, and a DXF drawing's picture has none. */
      const comingTools = () => {
        const known = options.ctx && options.ctx.store ? options.ctx.store.get().datasets.find((/** @type {any} */ d) => d.id === def.datasetId) : null;
        return !def.datasetId || (known && model.isDxf(known)) ? [] : typeof def.drawing === 'number' && def.drawing >= 0 ? viewBar.MOVES : viewBar.TURNS;
      };
      if (!def.datasetId) def.datasetId = chart.datasetId;
      if (!def.filter) def.filter = { typ: '', vaning: '', lager: '', search: '' };
      const el = h('div', { class: 'dm-viz-layout' });
      const side = h('div', { class: 'dm-viz-side dm-stack' });
      const preview = h('div', { class: 'dm-chart-preview dm-model-host dm-model-preview', role: 'region', 'aria-label': chart.name || t('model.view.ifc') });
      const info = h('p', { class: 'dm-help' });
      // The view bar under the model (dm-view-bar, PLAN 19), wired to viz/model-draw's adapter.
      preview.tabIndex = 0;
      preview.addEventListener('pointerdown', () => { if (document.activeElement !== preview) preview.focus({ preventScroll: true }); });
      const bar = viewBar.create({ coming: comingTools(), target: preview, label: t('viewbar.label'), state: () => ({ mode: '', chosen: 0 }) });
      replace(el, side, h('div', { class: 'dm-viz-main' }, preview, bar, info));
      let handle = null; let seq = 0; let meta = null; let models = []; let sheet = null;
      const changed = () => options.onChange(def);
      /** Whether a drawing is shown instead of the 3D view: `def.drawing` its index in the model's drawings. */
      const drawingShown = () => typeof def.drawing === 'number' && def.drawing >= 0 && !!meta && !model.isDxf(meta);

      /** The sheet with its size button under it; the box follows the sheet's height and, when wide, the whole width. */
      function showSheet() {
        el.classList.toggle('dm-viz-wide', !!sheet && wide);
        preview.classList.toggle('dm-sheet-host', !!sheet);
        if (!sheet) return;
        const size = basic.button({ label: t(wide ? 'drawing.form.smaller' : 'drawing.form.larger'), icon: wide ? 'panel-left' : 'unfold-horizontal', size: 'sm', title: t(wide ? 'drawing.form.smaller.hint' : 'drawing.form.larger.hint'),
          'data-drawing-size': wide ? 'wide' : 'beside', onClick: () => { wide = !wide; showSheet(); const again = preview.querySelector('[data-drawing-size] button'); if (again) /** @type {HTMLElement} */ (again).focus(); } });
        // The size is a choice only where the settings stand beside the sheet (not in Visualisera, which has them in the inspector).
        replace(preview, h('div', { class: 'dm-stack-sm' }, sheet.preview, side.parentElement === el ? h('div', { class: 'dm-row-wrap' }, size) : null));
      }

      async function drawNow() {
        const my = ++seq;
        if (handle) { handle.destroy(); handle = null; }
        if (sheet) { sheet.dispose(); sheet = null; }
        showSheet();
        if (def.datasetId) bar.wait(comingTools()); else bar.actions = {};
        if (!def.datasetId) { replace(preview, h('p', { class: 'dm-help', text: t('model.chart.pick') })); return; }
        meta = await datasets.get(def.datasetId);
        if (my !== seq) return;
        if (options.onShown) options.onShown(drawingShown());
        if (drawingShown()) {
          const state = { index: Number(def.drawing) };
          sheet = drawingForm.create(def.datasetId, state, { log: options.log, ctx: options.ctx, onPick: (i) => { def.drawing = i; changed(); } });
          showSheet();
          bar.actions = sheet.adapter;
          info.textContent = '';
          renderSide();
          return;
        }
        renderSide();
        if (model.isDxf(meta)) {
          bar.actions = {};
          const blob = await draw.toBlob(chart, 'svg', {});
          if (my !== seq) return;
          // The drawing as a picture, not as SVG in the page: nothing in a picture can run or load.
          const url = URL.createObjectURL(blob);
          const img = h('img', { src: url, alt: chart.name || '', class: 'dm-model-picture', 'data-model-drawing': '' });
          const free = () => URL.revokeObjectURL(url);
          img.addEventListener('load', free, { once: true });
          img.addEventListener('error', free, { once: true });
          replace(preview, img);
          info.textContent = t('model.entities.n', { n: i18n.formatNumber((meta && meta.rowCount) || 0) });
          return;
        }
        replace(preview, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
        try {
          const hd = await draw.render(preview, { datasetId: def.datasetId, visible: def.visible || null, view: def.view || null, colors: def.colors || null }, {});
          if (my !== seq) { hd.destroy(); return; }
          preview.querySelector('dm-progress')?.remove();
          handle = hd;
          // The camera is part of the chart: a step of the bar keeps the view as a drag does, Anpassa till allt forgets it.
          const keep = (id, fn) => () => { const r = fn(); requestAnimationFrame(() => { if (handle !== hd) return; def.view = id === 'fit' ? null : hd.view(); changed(); }); return r; };
          bar.actions = Object.fromEntries(Object.entries(hd.adapter || {}).map(([id, fn]) => [id, keep(id, fn)]));
          info.textContent = `${t('model.field.triangles')}: ${i18n.formatNumber(hd.info.triangles)}`;
          // The camera is part of the chart: it is kept when the user looks around.
          hd.renderer.domElement.addEventListener('pointerup', () => { def.view = hd.view(); changed(); });
          hd.renderer.domElement.addEventListener('wheel', () => { def.view = hd.view(); changed(); }, { passive: true });
        } catch (err) { replace(preview, h('p', { class: 'dm-error', text: String((err && err.message) || err) })); options.log(String((err && err.message) || err), 'error'); }
      }
      /** What belongs to each storey and stands on another (P-1308), read once for the model. @type {{key: string, by: Promise<Map<string, number[]>>}|null} */ let beyond = null;
      function furtherNow() {
        const has = !model.isDxf(meta) && meta && meta.model && meta.model.geometry !== 'server' && (meta.model.types || []).some((x) => /^IfcRelReferencedInSpatialStructure$/i.test(String(x.name))); if (!has) return Promise.resolve(new Map());
        const key = `${meta.id}:${meta.updatedAt || ''}${D.require('data/datasets').waits(meta.id)}`;
        if (!beyond || beyond.key !== key) beyond = { key, by: model.original(meta.id).then((f) => (f ? structure.readFurther(f.bytes) : new Map())).catch((err) => { options.log(String((err && err.message) || err), 'error'); return new Map(); }) };
        return beyond.by;
      }
      let asked = 0;
      async function refilter() {
        const mine = ++asked; const further = def.filter.vaning ? (await furtherNow()).get(def.filter.vaning) || [] : []; if (mine !== asked) return;
        const where = model.whereOf(Object.assign({}, def.filter, { further }), model.isDxf(meta));
        if (!where) { def.visible = null; if (handle) handle.setVisible(null); changed(); return; }
        const res = await (await datasets.ensureOpen(def.datasetId)).engine.exec(`select id from data${where}`); if (mine !== asked) return;
        def.visible = res[0] ? res[0].values.map((r) => Number(r[0])) : [];
        if (handle) handle.setVisible(def.visible);
        changed();
      }
      function renderSide() {
        const facts = (meta && meta.model) || {};
        const nodes = [select(t('model.chart.dataset'), [{ value: '', label: '–' }].concat(models.map((m) => ({ value: m.id, label: m.name }))), def.datasetId || '', (v) => { def.datasetId = v; def.visible = null; def.view = null; def.drawing = undefined; def.filter = { typ: '', vaning: '', lager: '', search: '' }; chart.datasetId = v; const ds = models.find((m) => m.id === v); chart.datasetName = ds ? ds.name : ''; changed(); drawNow(); })];
        // The 3D view or one of the model's drawings (K7).
        if (meta && !model.isDxf(meta)) nodes.push(select(t('drawing.form.view'), [{ value: '', label: t('drawing.form.view.model') }, { value: 'drawings', label: t('drawing.title') }], drawingShown() ? 'drawings' : '',
          (v) => { def.drawing = v === '' ? undefined : 0; changed(); drawNow(); }, { 'data-model-view': '' }));
        if (sheet) { nodes.push(sheet.side); replace(side, nodes); return; }
        if (!model.isDxf(meta)) {
          if ((facts.elementTypes || []).length) nodes.push(select(t('common.type'), [{ value: '', label: t('model.filter.type') }].concat(facts.elementTypes.map((x) => ({ value: x.name, label: `${x.name} (${i18n.formatNumber(x.count)})` }))), def.filter.typ, (v) => { def.filter.typ = v; refilter(); }));
          if ((facts.storeys || []).length) nodes.push(select(t('modeldash.axis.storey'), [{ value: '', label: t('model.filter.storey') }].concat(facts.storeys.slice().reverse().map((x) => ({ value: x.name, label: x.name }))), def.filter.vaning, (v) => { def.filter.vaning = v; refilter(); }));
          nodes.push(basic.button({ label: t('map.fit'), icon: 'scan-line', size: 'sm', title: t('model.fit.hint'), onClick: () => { if (handle) { handle.fit(); def.view = null; changed(); } } }));
        }
        nodes.push(h('p', { class: 'dm-help dm-xs', text: t('model.chart.hint') }));
        replace(side, nodes);
      }
      datasets.list().then((list) => { models = list.filter((d) => d.kind === 'model'); renderSide(); }).catch(() => {});
      async function exportBlob(format, opts = {}) { return sheet && (format === 'svg' || format === 'pdf') ? sheet.blob(format) : draw.toBlob(chart, format, opts); }
      async function thumbnail() {
        if (sheet) return chart.thumbnail || null;
        try {
          const blob = await draw.toBlob(chart, 'png', { width: 480, height: 300 });
          return await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(blob); });
        } catch (_e) { return chart.thumbnail || null; }
      }
      /** The panel has no sections of its own in the inspector (B-154); what the picture is, is the chart's tip (`about`, B-151). */
      function inspector() { return []; }
      const about = () => t('model.chart.about');
      function destroy() { seq++; if (handle) { handle.destroy(); handle = null; } if (sheet) { sheet.dispose(); sheet = null; } }
      drawNow();
      /** Drawn again for another theme: only a picture is. A sheet is the same in every theme, and its form is not begun again (P-3310); the 3D view changes its own colours. */
      const redraw = () => { if (!sheet && !handle) drawNow(); };
      return { el, side, bar, exportBlob, thumbnail, inspector, about, destroy, redraw };
    }
    return { create };
  });
})();
