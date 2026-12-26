// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vad vill du rita? (P-2391): what Rita shows when there is nothing to draw in. One press makes what is drawn in (a building model, a
 * map layer or a detailed plan) with a name and settings of its own, and opens it with the tool in hand. The makers are those of the
 * forms in Ny datamängd (ui/datasets/new-dataset), which are one press away under Fler alternativ and decide what the tier and country show.
 *
 *   const start = drawStart.create(ctx, { alive, onMade });
 *   start.view(ds)   the page; `ds` a dataset chosen that cannot be drawn in, or null
 *   start.begin(id)  the way itself, for the first page of Inhämta (P-2396), which has Rita ett hus too
 *   start.error()    why the last one could not begin, or ''
 *   start.busy()     something is being made: the shell's choice of it is not drawn before it is opened for drawing
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/draw-start', ['ui/base', 'data/kinds', 'data/open-in', 'ui/datasets/new-dataset'], (base, kinds, openIn, newDataset) => {
    const { h, t } = base;
    const model = (/** @type {any} */ v) => D.require('data/ifc-new').create({ name: v.name, schema: v.schema }).then((/** @type {any} */ res) => res.dataset);
    /** The ways: the mark, the form whose maker it is, the maker, and what the dataset is opened with. */
    const WAYS = [
      { id: 'house', icon: 'house-size', form: 'newmodel', make: model, open: (/** @type {string} */ id) => ({ openModelBuild: { datasetId: id, tool: 'house' } }) },
      { id: 'paper', icon: 'pencil', form: 'newmodel', make: model, open: (/** @type {string} */ id) => ({ openModelPlan: { datasetId: id } }) },
      { id: 'map', icon: 'map', form: 'newlayer', make: (/** @type {any} */ v) => D.require('data/layer-new').create({ name: v.name, geometry: v.geometry, crs: 'EPSG:3006' }), open: (/** @type {string} */ id) => ({ openDrawing: { datasetId: id } }) },
      { id: 'plan', icon: 'grid-2x2', form: 'newdetailplan', make: (/** @type {any} */ v) => D.require('data/plan-new').createDetailed({ name: v.name, crs: 'EPSG:3006' }), open: (/** @type {string} */ id) => ({ openDrawing: { datasetId: id } }) },
      // A German plan names its municipality in its file, so the whole form comes first.
      { id: 'germanplan', icon: 'grid-2x2', form: 'newgermanplan', whole: true },
    ];
    /** How many of the workspace's own datasets the link lists. */
    const RECENT = 8;

    /** @param {any} ctx shell context @param {{alive: () => boolean, onMade: () => void, redraw: () => void}} options alive: Rita is still shown */
    function create(ctx, options) {
      const { ui, store, shell } = ctx;
      const s = { name: '', schema: '', geometry: 'polygon', more: false, making: '', error: '' };
      const datasets = () => /** @type {any[]} */ (store.get().datasets || []);
      /** The name written, else the way's own, with a number when it is taken. @param {string} way */
      function nameFor(way) {
        const own = s.name.trim(); if (own) return own;
        const plain = t(`rita.start.${way}.name`); const taken = new Set(datasets().map((d) => d.name));
        for (let i = 1; ; i++) { const name = i === 1 ? plain : `${plain} ${i}`; if (!taken.has(name)) return name; }
      }
      /** The shell reads its list a moment after a dataset is made. @param {string} id */
      async function listed(id) { for (const end = Date.now() + 10000; Date.now() < end && !datasets().some((d) => d.id === id);) await new Promise((r) => setTimeout(r, 20)); }
      /** @param {typeof WAYS[number]} way */
      async function begin(way) {
        if (s.making) return;
        if (way.whole) { store.set({ selectedId: newDataset.pageOf(way.form) }); shell.activate('hantera'); return; }
        s.making = way.id; s.error = ''; options.redraw();
        try {
          const made = await way.make({ name: nameFor(way.id), schema: s.schema || undefined, geometry: s.geometry });
          await listed(made.id);
          s.making = ''; s.name = '';
          shell.log(t(way.form + '.done', { name: made.name, schema: (made.source && made.source.schema) || '' }), 'ok');
          if (!options.alive()) return;
          await openIn.open({ store, shell }, made.id, way.open(made.id), 'draw');
          options.onMade();
        } catch (err) {
          s.making = ''; s.error = t('rita.start.error', { message: (err && /** @type {any} */ (err).message) || String(err) });
          shell.log(s.error, 'error'); if (options.alive()) options.redraw();
        }
      }
      /** Öppna något jag har: what can be drawn in here, latest first, and a file; the file at once when there is nothing here. */
      function openOwn() {
        const mine = datasets().filter((d) => openIn.drawable(d)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, RECENT);
        const label = t('rita.start.open'); const file = () => shell.activate('inhamta');
        if (!mine.length) return ui.button({ label, icon: 'folder-open', variant: 'ghost', title: t('tip.goto.import'), 'data-draw-start-open': '', onClick: file });
        const btn = /** @type {any} */ (h('dm-menu-button', { label, icon: 'folder-open', variant: 'ghost', title: t('rita.start.open.tip'), 'data-draw-start-open': '' }));
        btn.items = () => [...mine.map((d) => ({ id: d.id, label: d.name, icon: kinds.lookOf(d).icon, onSelect: () => store.set({ selectedId: d.id }) })), { id: 'sep', separator: true }, { id: 'file', label: t('rita.start.file'), icon: 'download', onSelect: file }];
        return btn;
      }
      /** The name and the settings that have a choice made for them, and the whole forms. @param {typeof WAYS} ways */
      function more(ways) {
        const forms = new Set(ways.map((w) => w.form));
        const field = (/** @type {string} */ tag, /** @type {'name'|'schema'|'geometry'} */ key, /** @type {any} */ attrs, /** @type {any[]} */ list) => {
          const el = /** @type {any} */ (h(tag, Object.assign({ 'data-draw-start-field': key }, attrs)));
          if (list) el.options = list;
          el.value = s[key] || (list ? list[0].value : '');
          el.addEventListener(list ? 'change' : 'input', () => { s[key] = el.value; });
          return el;
        };
        const el = h('details', { class: 'dm-more dm-draw-start-more', open: s.more ? '' : null, 'data-draw-start-more': '' }, h('summary', { text: t('common.more') }),
          h('div', { class: 'dm-stack' },
            field('dm-input', 'name', { label: t('common.name'), help: t('rita.start.name.help') }, /** @type {any} */ (null)),
            forms.has('newmodel') ? field('dm-select', 'schema', { label: t('newmodel.schema'), help: t('newmodel.schema.hint') }, D.require('data/ifc-new').SCHEMAS.map((/** @type {string} */ x) => ({ value: x, label: t('newmodel.schema.' + x.toLowerCase()) }))) : null,
            forms.has('newlayer') ? field('dm-select', 'geometry', { label: t('rita.start.geometry') }, D.require('data/layer-new').KINDS.map((/** @type {string} */ k) => ({ value: k, label: t('newlayer.geometry.' + k) }))) : null,
            h('p', { class: 'dm-help', text: t('rita.start.forms') }),
            h('div', { class: 'dm-row-wrap' }, newDataset.shownItems().filter((x) => forms.has(x.id)).map((x) => ui.button({ label: t(x.label), icon: x.icon, size: 'sm', title: t(x.sub), 'data-draw-start-form': x.id,
              onClick: () => { store.set({ selectedId: newDataset.pageOf(x.id) }); shell.activate('hantera'); } })))));
        el.addEventListener('toggle', () => { s.more = /** @type {HTMLDetailsElement} */ (el).open; });
        return el;
      }
      /** @param {any} ds the dataset chosen that cannot be drawn in, or null */
      function view(ds) {
        const shown = new Set(newDataset.shownItems().map((x) => x.id)); const ways = WAYS.filter((w) => shown.has(w.form));
        const tile = (/** @type {typeof WAYS[number]} */ w) => h('button', { type: 'button', class: 'dm-op-tile', 'data-draw-start-way': w.id, disabled: s.making ? '' : null, 'aria-busy': s.making === w.id ? 'true' : null, onclick: () => { void begin(w); } },
          ui.icon(w.icon, 24), h('strong', { text: t(`rita.start.${w.id}`) }), h('span', { class: 'dm-help', text: t(s.making === w.id ? 'rita.start.making' : `rita.start.${w.id}.what`) }));
        // A drawing on a PDF page or in a picture is not drawn in, but a model is made with it underneath.
        const drawing = ds && shown.has('newmodel') && D.require('data/underlays').candidates([ds]).length > 0;
        const own = drawing ? h('button', { type: 'button', class: 'dm-op-tile', 'data-draw-start-way': 'drawing', disabled: s.making ? '' : null, onclick: () => { void D.require('ui/bearbeta/drawing-model').make({ ui, shell, store }, ds.id); } },
          ui.icon('image', 24), h('strong', { text: t('dxf.model.make') }), h('span', { class: 'dm-help', text: t('rita.start.drawing.what') })) : null;
        return h('section', { class: 'dm-draw-start', 'aria-label': t('rita.start'), 'data-draw-start': '', 'data-rita-none': ds ? '' : null },
          ds ? h('div', { class: 'dm-row-wrap dm-draw-start-none' }, h('p', { class: 'dm-help', 'data-rita-none-text': '', title: t('rita.none.text'), text: t('rita.none', { name: ds.name }) }),
            ui.button({ title: t('tip.open.bearbeta'), label: t('import.open.bearbeta'), icon: 'wand-sparkles', size: 'sm', 'data-rita-to-bearbeta': '', onClick: () => shell.activate('bearbeta') })) : null,
          h('h2', { text: t('rita.start') }),
          h('div', { class: 'dm-draw-start-ways' }, own, ways.map(tile)),
          s.error ? h('p', { class: 'dm-error', role: 'alert', text: s.error }) : null,
          openOwn(), more(ways));
      }
      return { view, begin: (/** @type {string} */ id) => begin(/** @type {any} */ (WAYS.find((w) => w.id === id))), error: () => s.error, busy: () => !!s.making };
    }
    return { WAYS, create };
  });
})();
