// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the import of a DXF drawing asks and tells: the unit, the coordinate system and swapped axes as data/dxf-place proposes them
 * (P-604), each with what the proposal rests on, for the person to confirm by going on or to change; the layouts (P-603), and what the
 * file has that is not read (P-602).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/dxf-place-form', ['ui/base', 'ui/i18n', 'data/dxf-place', 'data/geo'], (base, i18n, dxfPlace, geo) => {
    const h = base.h; const t = i18n.t;
    /** The systems a drawing can be in; Web Mercator is none to draw in. */
    const SYSTEMS = geo.SYSTEMS.filter((s) => s.value !== '3857');
    /** Kinds of solids whose shape is ACIS's own data, which no open reader takes. */
    const ACIS = new Set(['3DSOLID', 'BODY', 'REGION', 'SURFACE', 'EXTRUDEDSURFACE', 'LOFTEDSURFACE', 'REVOLVEDSURFACE', 'SWEPTSURFACE', 'NURBSURFACE', 'PLANESURFACE']);
    const some = (names) => names.slice(0, 8).join(', ') + (names.length > 8 ? ' …' : '');

    /** What the file has that is not read, as a line, or ''. @param {any} summary */
    function unreadText(summary) {
      const list = Array.isArray(summary && summary.unread) ? summary.unread : [];
      if (!list.length) return '';
      return t('dxf.unread', { names: some(list.map((x) => `${x.name} (${i18n.formatNumber(Number(x.count) || 0)})`)) }) + (list.some((x) => ACIS.has(x.name)) ? ' ' + t('dxf.unread.acis') : '');
    }

    /**
     * @param {{proposal: any, summary: any, value: {units: string, crs: string, swapped: boolean}, onChange: (value: any) => void}} o
     * @returns {HTMLElement}
     */
    function create(o) {
      const p = o.proposal; const v = Object.assign({}, o.value);
      const el = h('div', { class: 'dm-stack-sm', 'data-dxf-place': '' });
      const unitName = (u) => (dxfPlace.UNITS.includes(u) ? t('model.plan.underlays.unit.' + u) : u);
      const changed = (attr) => { o.onChange(Object.assign({}, v)); render(); const f = /** @type {any} */ (el.querySelector(`[${attr}] :is(select, input, button)`)); if (f) f.focus(); };
      const pick = (label, options, value, help, attr, change) => {
        const sel = /** @type {any} */ (h('dm-select', Object.assign({ label, [attr]: '' }, help ? { help } : {})));
        sel.options = options; sel.value = value;
        sel.addEventListener('change', () => { change(sel.value); changed(attr); });
        return sel;
      };
      function render() {
        const unitHelp = v.units !== p.units ? '' : t('dxf.units.from.' + p.unitsFrom) + (p.unitsFrom !== 'file' && p.fileUnits ? ' ' + t('dxf.units.file.says', { unit: unitName(p.fileUnits) }) : '');
        const crsHelp = p.zones && !v.crs ? t('dxf.crs.zones') : p.crs && v.crs === p.crs ? t('dxf.crs.found') : v.crs ? '' : t('dxf.crs.none.help');
        const swap = /** @type {any} */ (h('dm-switch', { label: t('dxf.swapped'), 'data-dxf-swapped': '' }));
        swap.checked = v.swapped;
        swap.addEventListener('change', () => { v.swapped = !!swap.checked; changed('data-dxf-swapped'); });
        const unread = unreadText(o.summary); const sheets = (o.summary && o.summary.layouts) || [];
        base.replace(el,
          pick(t('model.field.units'), dxfPlace.UNITS.map((u) => ({ value: u, label: unitName(u) })), v.units, unitHelp, 'data-dxf-units', (x) => { v.units = x; }),
          pick(t('model.field.crs'), [{ value: '', label: t('dxf.crs.none') }].concat(SYSTEMS), v.crs, crsHelp, 'data-dxf-crs', (x) => { v.crs = x; }),
          p.swapped || v.crs || v.swapped ? h('div', { class: 'dm-stack-xs' }, swap, p.swapped ? h('p', { class: 'dm-help dm-xs', text: t('dxf.swapped.help') }) : null) : null,
          sheets.length ? h('p', { class: 'dm-help dm-small', 'data-dxf-layouts': '', text: t('dxf.layouts', { names: some(sheets.map((l) => l.name)) }) }) : null,
          unread ? h('p', { class: 'dm-warn dm-small', 'data-dxf-unread': '', text: unread }) : null);
      }
      render();
      return el;
    }
    return { create, unreadText };
  });
})();
