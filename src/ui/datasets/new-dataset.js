// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny datamängd: the forms that make a new, empty dataset (a building model, a comprehensive plan, a detailed plan, a map layer and
 * a table). A source holds datasets; these forms hold none, so they live in Hantera beside Ny mapp, not among Inhämta's sources.
 * The dataset lands in the folder that was chosen in the tree.
 *
 *   newDataset.shownItems()                 the forms the tier shows, in order
 *   newDataset.menuItems(onPick)            the same as items of ui/menu: onPick(id)
 *   newDataset.pageOf(id) / idOfPage(page)  Hantera's page of a form ('__new:<id>'), and back
 *   const ui = newDataset.create(ctx);  ui.render(id, {center, right}, {folder});  ui.destroy();
 *
 * The deep links #/inhamta/<id> of the forms open them here (ui/modes/inhamta hands them on).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/new-dataset', ['ui/base', 'platform/tier', 'data/datasets'], (base, tier, datasets) => {
    const { h, t, replace } = base;
    /** The forms in order: id, mark, name, line under it, the tier's feature that shows it and the group of scripts it needs. */
    const ITEMS = [
      { id: 'newmodel', icon: 'box', label: 'import.sources.newmodel', sub: 'import.sources.newmodel.hint', feature: 'source:newmodel', group: 'model-new' },
      { id: 'newplan', icon: 'layers', label: 'import.sources.newplan', sub: 'import.sources.newplan.hint', group: 'recipes' },
      { id: 'newdetailplan', icon: 'grid-2x2', label: 'import.sources.newdetailplan', sub: 'import.sources.newdetailplan.hint', group: 'recipes' },
      { id: 'newlayer', icon: 'map', label: 'import.sources.newlayer', sub: 'import.sources.newlayer.hint', feature: 'source:newlayer', group: 'field' },
      { id: 'newtable', icon: 'table', label: 'import.sources.newtable', sub: 'import.sources.newtable.hint', group: 'field' },
    ];
    const PAGE = '__new:';
    /** @param {string} id */
    const itemOf = (id) => ITEMS.find((x) => x.id === id) || null;
    /** @param {any} item */
    const shown = (item) => !item.feature || tier.shows(item.feature);
    /** The forms the tier shows. */
    const shownItems = () => ITEMS.filter(shown);
    /** Hantera's page of a form. @param {string} id */
    const pageOf = (id) => PAGE + id;
    /** The form of one of Hantera's pages, or ''. @param {string|null|undefined} page */
    const idOfPage = (page) => (typeof page === 'string' && page.startsWith(PAGE) && itemOf(page.slice(PAGE.length)) ? page.slice(PAGE.length) : '');
    /** The forms as items of a menu (ui/menu). @param {(id: string) => void} onPick */
    const menuItems = (onPick) => shownItems().map((it) => ({ id: it.id, label: t(it.label), icon: it.icon, onSelect: () => onPick(it.id) }));
    /** Loads ahead the scripts a form needs (asks nothing and sends nothing). @param {string} id */
    function loadAhead(id) {
      const it = itemOf(id);
      if (it && it.group && !D.groups.loaded(it.group)) D.ensure([it.group]).catch((err) => D.log('new-dataset', 'load ahead', id, err));
    }

    /**
     * The forms, drawn in the slots given; what was typed into a form stays while the object lives.
     * @param {any} ctx the mode's context
     */
    function create(ctx) {
      const { ui, store, shell } = ctx;
      /** @type {{center: HTMLElement, right: HTMLElement}|null} */ let slots = null;
      let current = '';
      /** The folder the next dataset goes into ('' = the top of Arbetsyta). */
      let folder = '';

      /** True when the group is loaded; otherwise the form says so and is drawn again once it has, unless another was chosen. */
      function ready(name) {
        if (D.groups.loaded(name)) return true;
        const wanted = current;
        replace(slots.center, h('p', { class: 'dm-help', text: t('common.loading') }));
        D.ensure([name]).then(() => { if (slots && current === wanted) draw(); }, (err) => shell.partFailed(err));
        return false;
      }
      /**
       * The shell chooses every dataset made ('created'), which would draw its page over the form and its buttons for what comes
       * next. `claims(id)` says when such a choice is the form's own: while a form makes its dataset, or once for the dataset just
       * made, within a few seconds; Hantera then keeps the form.
       */
      const fresh = new Map();
      const claimed = new Set();
      const busy = () => [newModel, newPlan, newDetailPlan, newLayer, newTable].some((st) => st.busy);
      /** @param {string} id */
      function claims(id) {
        if (!id) return false;
        if (busy()) { claimed.add(id); return true; }
        const at = fresh.get(id);
        fresh.delete(id);
        return at !== undefined && Date.now() - at < 3000;
      }
      /** The new dataset into the folder chosen. @param {any} meta @returns {Promise<any>} */
      async function place(meta) {
        if (meta && meta.id) { if (claimed.has(meta.id)) claimed.delete(meta.id); else fresh.set(meta.id, Date.now()); }
        if (folder && meta && meta.id) {
          try { await datasets.updateMeta(meta.id, { folder }); meta = Object.assign({}, meta, { folder }); } catch (err) { D.log('new-dataset', 'folder', err); }
        }
        return meta;
      }
      /** Where the dataset will land, as a line under the lead. */
      const whereLine = () => h('p', { class: 'dm-help dm-xs', 'data-new-folder': folder, text: folder ? t('newdataset.folder', { folder }) : t('newdataset.root') });
      const open = (id, extra) => { fresh.delete(id); store.set(Object.assign({ selectedId: id }, extra || {})); shell.activate('bearbeta'); };
      /** A message for the log and a toast. */
      const said = (text) => { shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' }); };

      // ---- a new, empty building model (OB-06 Schemaval för nya modeller) ----
      const newModel = { schema: '', values: {}, party: {}, busy: false, error: '', result: null };
      /** The optional designations of a new model (data/ifc-new IDENTITY_FIELDS), folded under their own heading. */
      function newModelIdentity(field) {
        const keys = D.require('data/ifc-new').IDENTITY_FIELDS;
        const filled = keys.some((key) => String(newModel.values[key] || '').trim());
        return h('details', { class: 'dm-more', open: filled ? '' : null, 'data-newmodel-identity': '' },
          h('summary', { text: t('newmodel.identity') }),
          h('div', { class: 'dm-stack' },
            h('p', { class: 'dm-help dm-xs', text: t('newmodel.identity.lead') }),
            keys.map((key) => field(key, { placeholder: t('newmodel.' + key + '.placeholder'), help: t('newmodel.' + key + '.help') }))));
      }
      /** The new model's responsible party (ui/bearbeta/party), written by the wheel's set_responsible_party with the model. */
      function newModelParty() {
        const f = D.require('ui/bearbeta/party').form(newModel.party);
        const keep = () => { newModel.party = f.values(); };
        for (const input of Object.values(f.inputs)) { input.addEventListener('input', keep); input.addEventListener('change', keep); }
        const filled = Object.keys(newModel.party).length > 0;
        const el = h('details', { class: 'dm-more', open: filled ? '' : null, 'data-newmodel-party': '' },
          h('summary', { text: t('newmodel.party') }),
          h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help dm-xs', text: t('party.lead') }), ...f.nodes));
        return { el, check: () => (Object.keys(newModel.party).length ? f.check() : '') };
      }
      function drawNewModel() {
        // The model's first steps and its party's form are the group 'model-new' (src/boot.js).
        if (!ready('model-new')) return;
        const ifcNew = D.require('data/ifc-new');
        const field = (key, extra) => {
          const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('newmodel.' + key), 'data-newmodel': key, value: newModel.values[key] || '' }, extra || {})));
          el.addEventListener('input', () => { newModel.values[key] = el.value; });
          return el;
        };
        const schema = /** @type {any} */ (h('dm-select', { label: t('newmodel.schema'), help: t('newmodel.schema.hint'), 'data-newmodel': 'schema' }));
        schema.options = ifcNew.SCHEMAS.map((s) => ({ value: s, label: t('newmodel.schema.' + s.toLowerCase()) }));
        schema.value = newModel.schema || ifcNew.DEFAULT_SCHEMA;
        schema.addEventListener('change', () => { newModel.schema = schema.value; });
        const party = newModelParty();
        const make = async () => {
          if (newModel.busy) return;
          const missing = party.check();
          if (missing) { newModel.error = missing; draw(); return; }
          newModel.busy = true; newModel.error = ''; newModel.result = null; draw();
          try {
            const res = await ifcNew.create(Object.assign({}, newModel.values, { schema: newModel.schema || ifcNew.DEFAULT_SCHEMA, party: newModel.party }));
            newModel.result = await place(res.dataset);
            said(t('newmodel.done', { name: res.dataset.name, schema: (res.dataset.source && res.dataset.source.schema) || '' }));
          } catch (err) {
            newModel.error = (err && err.message) || String(err);
            shell.log(t('newmodel.error', { message: newModel.error }), 'error');
          }
          newModel.busy = false; draw();
        };
        const done = newModel.result;
        const brief = String(newModel.values.brief || '').trim();
        replace(slots.center,
          h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('box', 20), t('newmodel.title'))),
          h('div', { class: 'dm-stack', 'data-newmodel-form': '' },
            h('p', { class: 'dm-help', text: t('newmodel.lead') }), whereLine(),
            field('name', { placeholder: t('newmodel.default.project') }), schema,
            field('project', { placeholder: t('newmodel.default.project') }), field('site', { placeholder: t('newmodel.default.site') }),
            field('building', { placeholder: t('newmodel.default.building') }), field('storey', { placeholder: t('newmodel.default.storey') }),
            field('elevation', { type: 'number', placeholder: '0' }),
            newModelIdentity(field),
            party.el,
            field('brief', { type: 'textarea', rows: '5', placeholder: t('newmodel.brief.placeholder'), help: t('newmodel.brief.help') }),
            newModel.error ? h('p', { class: 'dm-error dm-small', 'data-newmodel-error': '', text: newModel.error }) : null,
            h('div', { class: 'dm-row' }, ui.button({ label: newModel.busy ? t('newmodel.creating') : t('newmodel.create'), icon: 'box', variant: 'primary', loading: newModel.busy, title: t('newmodel.create.hint'), 'data-newmodel-create': '', onClick: make })),
            h('p', { class: 'dm-help dm-xs', text: t('newmodel.python') }),
            done ? h('div', { class: 'dm-success dm-stack', 'data-newmodel-done': '' },
              h('p', { text: t('newmodel.done', { name: done.name, schema: (done.source && done.source.schema) || '' }) }),
              h('div', { class: 'dm-row' },
                brief ? ui.button({ label: t('newmodel.build'), icon: 'cpu', variant: 'primary', title: t('newmodel.build.hint'), 'data-newmodel-build': '', onClick: () => open(done.id, { openModelAi: { datasetId: done.id, mode: 'build', brief } }) }) : null,
                ui.button({ label: t('newmodel.open'), icon: 'pencil', title: t('newmodel.open.hint'), onClick: () => open(done.id) }))) : null));
      }

      // ---- a new, empty digital comprehensive plan (B-78) ----
      const newPlan = { values: { crs: 'EPSG:3006', boundary: true }, municipalities: /** @type {any[]|null} */ (null), busy: false, error: '', result: null };
      function drawNewPlan() {
        // data/plan-new loads with the plan's edits, the group 'recipes' (src/boot.js), which loads the group 'plan' first.
        if (!ready('recipes')) return;
        const planNew = D.require('data/plan-new');
        const geo = D.require('data/geo');
        // The municipalities ship with the app (data/boundaries); they are read once, then the form is drawn again.
        if (!newPlan.municipalities) {
          newPlan.municipalities = [];
          planNew.municipalities().then((list) => { newPlan.municipalities = list; if (current === 'newplan' && slots) draw(); }).catch((err) => D.log('new-dataset', 'municipalities', err));
        }
        const v = newPlan.values;
        const name = /** @type {any} */ (h('dm-input', { label: t('newplan.name'), placeholder: v.kommun ? t('newplan.default.name.kommun', { kommun: v.kommun }) : t('newplan.default.name'), 'data-newplan': 'name' }));
        name.value = v.name || '';
        name.addEventListener('input', () => { v.name = name.value; });
        const kommun = /** @type {any} */ (h('dm-select', { label: t('newplan.kommun'), help: t('newplan.kommun.help'), 'data-newplan': 'kommun' }));
        kommun.options = [{ value: '', label: t('newplan.kommun.none') }].concat(newPlan.municipalities.map((m) => ({ value: m.code, label: `${m.name} (${m.code})` })));
        kommun.value = v.kommunkod || '';
        kommun.addEventListener('change', () => { const m = newPlan.municipalities.find((x) => x.code === kommun.value); v.kommunkod = m ? m.code : ''; v.kommun = m ? m.name : ''; draw(); });
        const boundary = /** @type {any} */ (h('dm-switch', { label: t('newplan.boundary'), title: t('newplan.boundary.hint'), 'data-newplan': 'boundary' }));
        boundary.checked = v.boundary !== false;
        boundary.addEventListener('change', () => { v.boundary = !!boundary.checked; });
        const crs = /** @type {any} */ (h('dm-select', { label: t('newplan.crs'), help: t('newplan.crs.help'), 'data-newplan': 'crs' }));
        crs.options = planNew.CRS.map((code) => ({ value: 'EPSG:' + code, label: geo.crsText(code) }));
        crs.value = v.crs || 'EPSG:3006';
        crs.addEventListener('change', () => { v.crs = crs.value; });
        const description = /** @type {any} */ (h('dm-input', { label: t('newplan.description.label'), rows: '5', placeholder: t('newplan.description.placeholder'), help: t('newplan.description.help'), 'data-newplan': 'description' }));
        description.value = v.description || '';
        description.addEventListener('input', () => { v.description = description.value; });
        const make = async () => {
          if (newPlan.busy) return;
          newPlan.busy = true; newPlan.error = ''; newPlan.result = null; draw();
          try {
            newPlan.result = await place(await planNew.create(Object.assign({}, v)));
            said(t('newplan.done', { name: newPlan.result.name }));
          } catch (err) {
            newPlan.error = (err && err.message) || String(err);
            shell.log(t('newplan.error', { message: newPlan.error }), 'error');
          }
          newPlan.busy = false; draw();
        };
        const done = newPlan.result;
        const brief = String(v.description || '').trim();
        replace(slots.center,
          h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('layers', 20), t('newplan.title'))),
          h('div', { class: 'dm-stack', 'data-newplan-form': '' },
            h('p', { class: 'dm-help', text: t('newplan.lead') }), whereLine(),
            name, kommun, v.kommunkod ? boundary : null, crs, description,
            newPlan.error ? h('p', { class: 'dm-error dm-small', 'data-newplan-error': '', text: newPlan.error }) : null,
            h('div', { class: 'dm-row' }, ui.button({ label: newPlan.busy ? t('newplan.creating') : t('newplan.create'), icon: 'layers', variant: 'primary', loading: newPlan.busy, title: t('newplan.create.hint'), 'data-newplan-create': '', onClick: make })),
            done ? h('div', { class: 'dm-success dm-stack', 'data-newplan-done': '' },
              h('p', { text: t('newplan.done', { name: done.name }) }),
              h('div', { class: 'dm-row' },
                tier.shows('ai.panel') ? ui.button({ label: t('newplan.build'), icon: 'cpu', title: t('newplan.build.hint'), 'data-newplan-build': '', onClick: () => open(done.id, { openPlanAi: { datasetId: done.id, mode: 'build', brief } }) }) : null,
                ui.button({ label: t('newplan.open'), icon: 'pencil', title: t('newplan.open.hint'), 'data-newplan-open': '', onClick: () => open(done.id) }))) : null));
      }

      // ---- a new detailed plan, map layer and table (PLAN 12 e) ----
      /**
       * A form with its fields (kept in its state's `values`), the button that makes the dataset and, once made, the buttons that
       * take it on (`after`: {key, label, icon, store} opens Bearbeta with `store` set).
       * @param {{id: string, icon: string, state: any, fields: any[], make: () => Promise<any>, after: (done: any) => any[]}} f
       */
      function createForm(f) {
        const st = f.state;
        const make = async () => {
          if (st.busy) return;
          st.busy = true; st.error = ''; st.result = null; draw();
          try {
            st.result = await place(await f.make());
            said(t(f.id + '.done', { name: st.result.name }));
          } catch (err) {
            st.error = (err && err.message) || String(err);
            shell.log(t(f.id + '.error', { message: st.error }), 'error');
          }
          st.busy = false; draw();
        };
        const done = st.result;
        const attr = (name) => ({ ['data-' + f.id + '-' + name]: '' });
        replace(slots.center,
          h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon(f.icon, 20), t(f.id + '.title'))),
          h('div', Object.assign({ class: 'dm-stack' }, attr('form')),
            h('p', { class: 'dm-help', text: t(f.id + '.lead') }), whereLine(),
            ...f.fields,
            st.error ? h('p', Object.assign({ class: 'dm-error dm-small', text: st.error }, attr('error'))) : null,
            h('div', { class: 'dm-row' }, ui.button(Object.assign({ label: st.busy ? t(f.id + '.creating') : t(f.id + '.create'), icon: f.icon, variant: 'primary', loading: st.busy, title: t(f.id + '.create.hint'), onClick: make }, attr('create')))),
            done ? h('div', Object.assign({ class: 'dm-success dm-stack' }, attr('done')),
              h('p', { text: t(f.id + '.done', { name: done.name }) }),
              h('div', { class: 'dm-row' }, ...f.after(done).map((b) => ui.button(Object.assign({ label: t(b.label), icon: b.icon, title: t(b.label + '.hint'), onClick: () => open(done.id, b.store) }, attr(b.key)))))) : null));
      }
      /** A field of a form: an input or a select (with `options`), kept in `values[key]` as it changes. */
      function createField(id, values, key, attrs, options) {
        const el = /** @type {any} */ (h(options ? 'dm-select' : 'dm-input', Object.assign({ ['data-' + id]: key }, attrs)));
        if (options) el.options = options;
        el.value = values[key] === undefined ? (options ? options[0].value : '') : values[key];
        el.addEventListener(options ? 'change' : 'input', () => { values[key] = el.value; });
        return el;
      }
      const types = () => ['text', 'integer', 'number', 'date', 'boolean'].map((x) => t('type.' + x).toLowerCase()).join(', ');
      const newDetailPlan = { values: { crs: 'EPSG:3006' }, municipalities: /** @type {any[]|null} */ (null), busy: false, error: '', result: null };
      function drawNewDetailPlan() {
        if (!ready('recipes')) return;
        const planNew = D.require('data/plan-new');
        const geo = D.require('data/geo');
        const st = newDetailPlan; const v = st.values;
        if (!st.municipalities) {
          st.municipalities = [];
          planNew.municipalities().then((list) => { st.municipalities = list; if (current === 'newdetailplan' && slots) draw(); }).catch((err) => D.log('new-dataset', 'municipalities', err));
        }
        const f = (key, attrs, options) => createField('newdetailplan', v, key, attrs, options);
        createForm({
          id: 'newdetailplan', icon: 'grid-2x2', state: st,
          fields: [
            f('name', { label: t('newdetailplan.name'), placeholder: t('newdetailplan.default.name') }),
            f('beteckning', { label: t('plan.field.beteckning'), help: t('newdetailplan.beteckning.help') }),
            f('kommunkod', { label: t('newplan.kommun'), help: t('newdetailplan.kommun.help') }, [{ value: '', label: t('newplan.kommun.none') }].concat(st.municipalities.map((m) => ({ value: m.code, label: `${m.name} (${m.code})` })))),
            f('crs', { label: t('newplan.crs'), help: t('newdetailplan.crs.help') }, planNew.CRS.map((code) => ({ value: 'EPSG:' + code, label: geo.crsText(code) }))),
            f('syfte', { label: t('newdetailplan.syfte'), type: 'textarea', rows: '3', placeholder: t('newdetailplan.syfte.placeholder') }),
          ],
          make: () => planNew.createDetailed(Object.assign({}, v, { kommun: ((st.municipalities || []).find((m) => m.code === v.kommunkod) || {}).name || '' })),
          after: (done) => [{ key: 'draw', label: 'newdetailplan.draw', icon: 'pencil', store: { openDrawing: { datasetId: done.id } } }, { key: 'open', label: 'newplan.open', icon: 'layers', store: null }],
        });
      }
      const newLayer = { values: { geometry: 'point', crs: 'EPSG:3006', columns: '' }, busy: false, error: '', result: null };
      function drawNewLayer() {
        // data/layer-new is the group 'field' (src/boot.js).
        if (!ready('field')) return;
        const layerNew = D.require('data/layer-new');
        const geo = D.require('data/geo');
        const st = newLayer; const v = st.values;
        const f = (key, attrs, options) => createField('newlayer', v, key, attrs, options);
        createForm({
          id: 'newlayer', icon: 'map', state: st,
          fields: [
            f('name', { label: t('common.name'), placeholder: t('newlayer.default.name.' + (v.geometry || 'point')) }),
            f('geometry', { label: t('newlayer.geometry'), help: t('newlayer.geometry.help') }, layerNew.KINDS.map((k) => ({ value: k, label: t('newlayer.geometry.' + k) }))),
            f('crs', { label: t('newplan.crs'), help: t('newlayer.crs.help') }, layerNew.CRS.map((code) => ({ value: 'EPSG:' + code, label: geo.crsText(code) }))),
            f('columns', { label: t('newlayer.columns'), type: 'textarea', rows: '6', mono: true, placeholder: t('newlayer.columns.placeholder'), help: t('field.new.columns.help', { types: types() }) }),
          ],
          make: () => layerNew.create(Object.assign({}, v)),
          after: (done) => [{ key: 'draw', label: 'newlayer.draw', icon: 'pencil', store: { openDrawing: { datasetId: done.id } } }, { key: 'open', label: 'newlayer.open', icon: 'map', store: null }],
        });
      }
      const newTable = { values: { columns: '' }, busy: false, error: '', result: null };
      function drawNewTable() {
        // data/field-collect is the group 'field' (src/boot.js).
        if (!ready('field')) return;
        const collect = D.require('data/field-collect');
        const st = newTable; const v = st.values;
        const f = (key, attrs) => createField('newtable', v, key, attrs);
        createForm({
          id: 'newtable', icon: 'table', state: st,
          fields: [
            f('name', { label: t('common.name'), placeholder: t('newtable.default.name') }),
            f('columns', { label: t('newtable.columns'), type: 'textarea', rows: '7', mono: true, placeholder: t('newtable.columns.placeholder'), help: t('field.new.columns.help', { types: types() }) }),
          ],
          make: () => collect.createEmpty(String(v.name || '').trim() || t('newtable.default.name'), v.columns, { source: { kind: 'new', format: 'tabell', createdAt: new Date().toISOString() } }),
          after: () => [{ key: 'open', label: 'newtable.open', icon: 'table', store: null }],
        });
      }

      const DRAW = { newmodel: drawNewModel, newplan: drawNewPlan, newdetailplan: drawNewDetailPlan, newlayer: drawNewLayer, newtable: drawNewTable };
      function draw() {
        if (!slots || !DRAW[current]) return;
        DRAW[current]();
        replace(slots.right, h('h4', { text: t(current + '.title') }), h('p', { class: 'dm-help', text: t(current + '.right') }), h('p', { class: 'dm-help dm-small', text: t('newdataset.right') }));
      }
      /**
       * Draw a form; a form the tier hides is not drawn (false).
       * @param {string} id @param {{center: HTMLElement, right: HTMLElement}} into @param {{folder?: string}} [options]
       */
      function render(id, into, options = {}) {
        const it = itemOf(id);
        if (!it || !shown(it)) return false;
        slots = into; current = id;
        if (options.folder !== undefined) folder = String(options.folder || '');
        draw();
        return true;
      }
      function destroy() { slots = null; current = ''; }
      return { render, destroy, claims, get folder() { return folder; } };
    }

    return { ITEMS, itemOf, shownItems, menuItems, pageOf, idOfPage, loadAhead, create };
  });
})();
