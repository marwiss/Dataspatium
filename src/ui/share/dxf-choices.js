// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The choices of DXF in two places (P-455): what a DXF file is written in (Exportera's form: the unit, and for places the columns of
 * the layers and of the texts), and a drawing made into a map layer (Bearbeta: the coordinate system and the drawing's unit).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/dxf-choices', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets'], (base, basic, overlays, datasets) => {
    const { h, t } = base;
    /** A select whose choice is kept in `state`. */
    function select(state, key, label, options, attrs = {}) {
      const el = /** @type {any} */ (h('dm-select', Object.assign({ label: t(label) }, attrs)));
      el.options = options; el.value = state[key];
      el.addEventListener('change', () => { state[key] = el.value; });
      return el;
    }
    /** Whether an export format has these choices. @param {string} format */
    const has = (format) => format === 'dxf' || format === 'model-drawings-dxf';
    /** What the fields were made for: made again when the dataset has changed. */
    const keyOf = (ds, format) => [ds.id, format, datasets.changedAt(ds)].join('|');
    /**
     * The fields of a DXF export. The columns come a moment later, when the dataset is read.
     * @param {any} ds @param {string} format @param {any} state kept by the form: units, layer, text and objects, which the export takes
     * @returns {{key: string, state: any, el: HTMLElement}}
     */
    function exportFields(ds, format, state = {}) {
      const el = h('div', { class: 'dm-form-grid', 'data-dxf-choices': '' });
      const drawings = format === 'model-drawings-dxf';
      if (!state.units) state.units = drawings ? 'mm' : 'm';
      const units = select(state, 'units', 'export.dxf.units', (drawings ? ['mm', 'm', 'sheet'] : ['m', 'mm']).map((v) => ({ value: v, label: t('export.dxf.units.' + v) })), { 'data-dxf-units': '' });
      el.append(units);
      // A CAD drawing holds lines and texts: what a sheet has as a picture (P-496) is left out, and that is said.
      if (drawings) datasets.get(ds.id).then((meta) => {
        const list = (meta && meta.drawings && meta.drawings.drawings) || [];
        if (list.some((d) => (d.also || []).some((x) => x.kind === 'view3d' || x.kind === 'map'))) el.append(h('p', { class: 'dm-help', 'data-dxf-pictures': '', text: t('export.dxf.pictures') }));
      }).catch((err) => D.log('export', 'dxf', err));
      if (!drawings) {
        (async () => {
          const places = await D.ensure(['export'], () => D.require('io/dxf-places'));
          const source = await D.require('io/export').geometrySource(ds.id);
          const list = places.choices(await datasets.columns(ds.id), source ? source.column : undefined);
          const own = places.defaults(ds, list);
          for (const key of ['layer', 'text']) if (state[key] === undefined) state[key] = own[key];
          const none = (key) => [{ value: '', label: t(key) }].concat(list);
          el.append(select(state, 'layer', 'export.dxf.layer', none('export.dxf.layer.none'), { 'data-dxf-layer': '' }), select(state, 'text', 'export.dxf.text', none('export.dxf.text.none'), { 'data-dxf-text-column': '' }));
          // Of a plan, only its boundary (P-437): one layer without texts, so those choices go.
          if (!(await places.hasBoundary(ds.id))) return;
          if (!state.objects) state.objects = 'all';
          const what = select(state, 'objects', 'export.dxf.objects', ['all', 'boundary'].map((v) => ({ value: v, label: t('export.dxf.objects.' + v) })), { 'data-dxf-objects': '' });
          const follow = () => { for (const x of el.querySelectorAll('[data-dxf-layer], [data-dxf-text-column]')) /** @type {HTMLElement} */ (x).hidden = state.objects === 'boundary'; };
          what.addEventListener('change', follow); units.after(what); follow();
        })().catch((err) => D.log('export', 'dxf', err));
      }
      return { key: keyOf(ds, format), state, el };
    }

    /**
     * The dialog that makes a drawing a map layer. @param {any} ctx the app's context @param {any} ds the drawing's dataset
     * @param {Set<string>} hidden the layers not shown in the drawing
     */
    async function toPlaces(ctx, ds, hidden) {
      const [maker, geo] = await D.ensure(['model'], () => [D.require('data/dxf-geo'), D.require('data/geo')]);
      const meta = await datasets.get(ds.id);
      const state = maker.guess(meta.model); if (!state.unit) state.unit = 'm';
      const system = select(state, 'crs', 'dxf.geo.crs', [{ value: '', label: t('dxf.geo.crs.pick') }].concat(geo.SYSTEMS.filter((x) => x.value !== '3857').map((x) => ({ value: x.value, label: x.label, group: x.group }))), { 'data-dxf-geo-crs': '' });
      const unit = select(state, 'unit', 'dxf.geo.unit', Object.keys(maker.METRES).map((v) => ({ value: v, label: v })), { 'data-dxf-geo-unit': '' });
      for (const el of [system, unit]) el.addEventListener('change', () => { system.error = ''; });
      /** What stands in the way is said at the system, and the dialog stays open with the choices made (G459). */
      const fine = () => { system.error = state.crs ? maker.misfit(meta.model, state) : t('dxf.geo.err.crs'); if (system.error) system.focus(); return !system.error; };
      const only = /** @type {any} */ (h('dm-switch', { label: t('dxf.geo.visible') })); only.checked = true;
      const go = await overlays.dialog.open({
        title: t('dxf.geo.title'),
        body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('dxf.geo.help') }), h('div', { class: 'dm-form-grid' }, system, unit), hidden.size ? only : null),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('dxf.geo.make'), variant: 'primary', value: true, primary: true, check: fine }],
      });
      if (!go) return;
      try {
        const made = await maker.toPlaces(ds.id, { crs: state.crs, unit: state.unit, without: hidden.size && only.checked ? new Set(hidden) : undefined });
        ctx.shell.log(t('dxf.geo.done', { name: made.name, n: made.rowCount }), 'ok');
        overlays.toast.show(t('dxf.geo.done', { name: made.name, n: made.rowCount }), { kind: 'ok' });
        // Its lines, areas and texts are of several kinds, which Rita does not draw in: it is shown on the map in Bearbeta (G460).
        await D.require('data/open-in').open({ store: ctx.store, shell: ctx.shell }, made.id);
      } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); }
    }
    return { has, keyOf, exportFields, toPlaces };
  });
})();
