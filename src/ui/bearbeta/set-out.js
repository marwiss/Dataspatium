// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Utsättningspunkter (P-430), a dialog from the model view's menu Data: which elements' corners (the marked, or every element of a
 * class) and whether the grid's crossings, on which storeys and with what before the number, and what comes of them: a table in the
 * workspace, a CSV file or a DXF file (data/set-out). Where the workspace has a list of points measured in, the same choices can be
 * compared with it instead (data/set-out-measured). How many points it gives and which coordinates they get is said as the choices change.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/set-out', ['ui/base', 'ui/basic', 'ui/overlays', 'data/set-out', 'platform/files', 'data/set-out-measured', 'data/datasets'], (base, basic, overlays, setOut, files, measured, datasets) => {
    const { h, t, i18n, replace } = base;
    const FORMS = ['table', 'csv', 'dxf'];
    /** How far a point measured in may lie from its own, in millimetres, to begin with: the app's own value. */
    const TOLERANCE = 10;

    /**
     * @param {any} ctx @param {{id: string, name: string}} ds the model @param {Array<number|string>} marked its marked elements
     * @returns {Promise<any|null>} what was made: the dataset's record, or {name} of the file; null when nothing was
     */
    async function open(ctx, ds, marked) {
      const model = await setOut.read(ds.id);
      const o = { from: marked.length ? 'marked' : model.classes[0] || '', grid: model.grid, storey: '', prefix: '', form: 'table', list: '', tolerance: TOLERANCE };
      let got = /** @type {any} */ (null);
      const says = h('p', { class: 'dm-help', 'data-set-out-count': '' });
      const count = () => {
        got = setOut.pointsOf(model.plan, { ids: o.from === 'marked' ? marked : [], cls: o.from === 'marked' ? '' : o.from, grid: o.grid, storey: o.storey, prefix: o.prefix });
        says.setAttribute('data-set-out-count', String(got.points.length));
        says.textContent = [got.points.length ? t('setout.count', { n: got.points.length }) : t('setout.none'), got.without ? t('setout.without', { n: got.without }) : '',
          model.place ? t('setout.map', { crs: model.place.crs || '?' }) : t('setout.local')].filter(Boolean).join(' ');
      };
      const choose = (key, label, options) => basic.select(label, options, o[key], (v) => { o[key] = v; count(); }, { 'data-set-out': key });
      const grid = /** @type {any} */ (h('dm-switch', { label: t('setout.grid'), disabled: model.grid ? null : '', title: t(model.grid ? 'setout.grid.tip' : 'setout.grid.none'), 'data-set-out': 'grid' }));
      grid.checked = o.grid;
      grid.addEventListener('change', () => { o.grid = !!grid.checked; count(); });
      const prefix = /** @type {any} */ (h('dm-input', { label: t('setout.prefix'), help: t('setout.prefix.help'), maxlength: '20', 'data-set-out': 'prefix' }));
      prefix.addEventListener('input', () => { o.prefix = String(prefix.value || '').trim(); });
      // What only a comparison asks: the list and the tolerance.
      const tolerance = /** @type {any} */ (h('dm-input', { label: t('setout.back.tolerance'), help: t('setout.back.tolerance.help'), type: 'number', min: '1', max: '1000', step: '1', value: String(TOLERANCE), 'data-set-out': 'tolerance' }));
      tolerance.addEventListener('change', () => { const v = Number(tolerance.value); if (v >= 1 && v <= 1000) o.tolerance = v; else tolerance.value = String(o.tolerance); });
      const back = h('div', { class: 'dm-stack', 'data-set-out-back': '', hidden: '' });
      /** The lists are looked for when a comparison is asked for, since each table is opened for it. */
      async function lists() {
        back.hidden = false;
        if (back.childElementCount) return;
        replace(back, h('dm-progress', { indeterminate: true, label: t('common.loading') }));
        const found = await measured.candidates(await datasets.list(), ds.id);
        o.list = found.length ? found[0].id : '';
        replace(back, found.length ? choose('list', t('setout.back.list'), found.map((d) => ({ value: d.id, label: d.name }))) : h('p', { class: 'dm-warn dm-small', text: t('setout.back.none') }), found.length ? tolerance : null);
      }
      const form = basic.select(t('setout.form'), FORMS.concat('back').map((f) => ({ value: f, label: t('setout.form.' + f) })), o.form, (v) => { o.form = v; if (v === 'back') lists().catch((err) => { D.log('set-out', err); replace(back, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); }); else back.hidden = true; }, { 'data-set-out': 'form' });
      count();
      const ok = await overlays.dialog.open({ title: t('setout.title'), size: 'sm',
        body: h('div', { class: 'dm-stack' },
          choose('from', t('setout.from'), [...(marked.length ? [{ value: 'marked', label: t('setout.from.marked', { n: i18n.formatNumber(marked.length) }) }] : []), ...model.classes.map((c) => ({ value: c, label: t('setout.from.class', { cls: c }) })), { value: '', label: t('setout.from.none') }]),
          grid,
          model.storeys.length > 1 ? choose('storey', t('setout.storey'), [{ value: '', label: t('setout.storey.all') }, ...model.storeys.map((s) => ({ value: s, label: s }))]) : null,
          prefix, form, back, says),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('setout.make'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      count();
      if (!got.points.length) { overlays.toast.show(t('setout.none'), { kind: 'warn' }); return null; }
      const table = setOut.tableOf(got.points, model.place, t);
      const name = t('setout.name', { name: ds.name });
      if (o.form === 'back') return compare(ctx, ds, o, got.points, table);
      if (o.form === 'table') {
        const meta = await setOut.save(table, name, ds.id);
        overlays.toast.show(t('text.dataset.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) }), { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open(ctx, meta.id); } } });
        return meta;
      }
      const file = `${name.replace(/[\\/:*?"<>|]+/g, '-')}.${o.form}`;
      // The geometry column is for the app's own map; a spreadsheet has northing, easting and height.
      const keep = table.columns.map((c, i) => i).filter((i) => table.columns[i].name !== 'geometry');
      const blob = o.form === 'csv' ? await D.require('io/export').tableBlob(keep.map((i) => ({ name: table.columns[i].label, type: table.columns[i].type })), table.rows.map((r) => keep.map((i) => r[i])), 'csv')
        : await D.require('platform/turns').blob(setOut.dxfOf(got.points, table, ds.name).bytes, 'image/vnd.dxf');
      files.download(blob, file);
      return { name: file };
    }
    /** The points beside a list measured in: a table dataset, and what came of it. */
    async function compare(ctx, ds, o, points, table) {
      if (!o.list) { overlays.toast.show(t('setout.back.none'), { kind: 'warn' }); return null; }
      const out = measured.compare(points, table.mapped, await measured.read(o.list), o.tolerance);
      if (!out.rows.length) { overlays.toast.show(t('setout.back.nomatch'), { kind: 'warn' }); return null; }
      const made = measured.tableOf(out, table, t);
      const about = [t('setout.back.said', { n: out.rows.length, outside: out.outside, mm: i18n.formatNumber(o.tolerance) }), out.without ? t('setout.back.without', { n: out.without }) : '', out.unknown ? t('setout.back.unknown', { n: out.unknown }) : '', out.swapped ? t('setout.back.swapped') : ''].filter(Boolean).join(' ');
      const meta = await datasets.create({ name: t('setout.back.name', { name: ds.name }), columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id, beside: true }, description: about });
      overlays.toast.show(about, { kind: out.outside ? 'warn' : 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open(ctx, meta.id); } } });
      return meta;
    }
    return { open };
  });
})();
