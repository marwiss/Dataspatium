// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The row or the grid an assembly holds, as fields of the inspector's Ändra (P-721, core 1.60.0's edit_array): how many elements there
 * are and how far apart, in each direction, as the core reads them from where the elements stand. Those that stay keep their identity,
 * those added are parts of the assembly as the others. An element of a group (IfcGroup) whose elements stand in a row has the same
 * fields, under the group's name, and the step changes the group. Elements without either are read by ui/bearbeta/pattern-edit.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/array-fields', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return /^\d*\.?\d+$/.test(x) ? Number(x) : NaN; };
    const said = (v) => i18n.formatNumber(Math.round(v * 1e4) / 1e4, { useGrouping: false, maximumFractionDigits: 4 });
    const tidy = (v) => Math.round(v * 1e6) / 1e6 || 0;
    const long = (v) => Math.hypot(...v);
    /** The way a new direction runs: level, at right angles to the one there is; along x where that one is upright or there is none. */
    const across = (v) => { const l = v ? Math.hypot(v[0], v[1]) : 0; return v && l > 1e-6 ? [-v[1] / l, v[0] / l, 0] : [1, 0, 0]; };

    /**
     * @param {{id: number|string, array: {count: number, step: number[]|null, rows: {count: number, step: number[]|null}, holder?: {id: number, name: string|null}}|null}} o array: the core's array_facts,
     *   with the group that holds the row when it is not the element itself
     * @returns {{rows: () => any[], step: () => {args?: any, removed?: number, error?: string}}} step: the edit_array step, empty when nothing is changed
     */
    function create(o) {
      const a = o.array && o.array.count ? o.array : null;
      const was = a ? { count: a, rows: a.rows || { count: 1, step: null } } : null;
      const text = /** @type {any} */ ({});
      if (was) for (const key of ['count', 'rows']) { text[key] = String(was[key].count); text[key + 'step'] = was[key].step ? said(long(was[key].step)) : ''; }
      function field(key) {
        const el = /** @type {any} */ (h('dm-input', { label: t('element.edit.array.' + key), value: text[key], inline: '', inputmode: 'decimal', title: t(`element.edit.array.${key}.tip`), 'data-element-edit-array': key }));
        el.addEventListener('change', () => { text[key] = String(el.value).trim(); });
        return el;
      }
      /** One direction as the step has it: {} when it is as it was. @param {'count'|'rows'} key @param {number[]} way */
      function direction(key, way) {
        const { count, step } = /** @type {any} */ (was)[key]; const n = numberOf(text[key]); const typed = text[key + 'step']; const d = typed === '' ? NaN : numberOf(typed);
        if (!Number.isInteger(n) || n < 1) return { error: t('element.edit.err.number', { field: t('element.edit.array.' + key) }) };
        if ((typed !== '' || n > 1) && !(d > 0)) return { error: t('element.edit.err.number', { field: t(`element.edit.array.${key}step`) }) };
        const out = /** @type {any} */ ({ n });
        if (n !== count) out.count = n;
        if (n > 1 && typed !== '' && (!step || typed !== said(long(step)))) { const u = step ? step.map((v) => v / long(step)) : way; out.step = u.map((v) => tidy(v * d)); }
        return out;
      }
      function step() {
        if (!was) return {};
        const c = direction('count', across(null)); if (c.error) return { error: c.error };
        const r = direction('rows', across(was.count.step || c.step || null)); if (r.error) return { error: r.error };
        const args = /** @type {any} */ ({ id: a.holder ? a.holder.id : o.id });
        for (const key of ['count', 'step']) if (c[key] !== undefined) args[key] = c[key];
        const rows = {}; for (const key of ['count', 'step']) if (r[key] !== undefined) rows[key] = r[key];
        if (Object.keys(rows).length) args.rows = rows;
        if (Object.keys(args).length === 1) return {};
        // What falls outside is deleted, which the approval then asks about as any deletion.
        const removed = was.count.count * was.rows.count - Math.min(c.n, was.count.count) * Math.min(r.n, was.rows.count);
        if (removed > 0) args.confirm = true;
        return { args, removed };
      }
      const head = () => (a.holder ? [h('p', { class: 'dm-help dm-small', 'data-element-edit-array-group': String(a.holder.id), text: t('element.edit.array.group', { name: a.holder.name || 'IfcGroup' }) })] : []);
      return { rows: () => (was ? head().concat(['count', 'countstep', 'rows', 'rowsstep'].map(field)) : []), step };
    }
    return { create };
  });
})();
