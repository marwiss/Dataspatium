// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ändra posten in Kostnader (P-696): a cost item's name, code, description, unit price and own quantity changed in place, and the item
 * removed, each one step in Ändringar (edit_cost_item, remove_cost_item), and moved into another item or out of it (core 1.77.0). A text, a price or a quantity emptied is taken off. A price
 * in several parts, or a quantity that is the elements', is left as it is and has no field here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/cost-item-form', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'ai/model-ops', 'data/model-costs'], (base, basic, overlays, opForm, catalogue, costs) => {
    const { h, t } = base;
    const UNITS = catalogue.ENUMS.cost_units;
    /** A unit's symbol as the operations write it, null for one they do not have. @param {string} symbol @param {string} none what no symbol means */
    const unitOf = (symbol, none) => { const u = String(symbol || '').replace('²', '2').replace('³', '3'); return !u ? none : UNITS.includes(u) && u !== 'pcs' ? u : null; };
    const text = (v) => String(v === undefined || v === null ? '' : v).trim();
    const shown = (n) => String(Number(Number(n).toPrecision(12)));

    /** What of an item the form can change. @param {any} item data/model-costs's @param {boolean} old IFC2X3 */
    function fits(item, old) {
      const v = item.values[0]; const q = item.quantities[0];
      return { price: item.values.length === 0 || (item.values.length === 1 && !v.error && !v.parts && (!v.basis || unitOf(v.basis.unit, '') !== null)),
        quantity: !old && !item.elements.length && !item.children.length && (item.quantities.length === 0 || (item.quantities.length === 1 && !q.shared && unitOf(q.unit, 'pcs') !== null)) };
    }
    /** The form's values for an item. @param {any} item */
    function valuesOf(item) {
      const v = item.values[0]; const q = item.quantities[0];
      return { name: item.name, identification: item.identification, description: item.description || '', amount: v && v.amount !== null ? shown(v.amount / (v.basis ? v.basis.value : 1)) : '', unit: v && v.basis ? unitOf(v.basis.unit, '') || '' : '', category: v ? v.category : '',
        quantity: q ? shown(q.value) : '', quantity_unit: q ? unitOf(q.unit, 'pcs') || '' : '', quantity_name: q ? q.name : '' };
    }
    /**
     * The items one can be moved into: the schedule's, but itself and what is in it. @param {any} model data/model-costs's @param {any} item
     * @returns {Array<{value: string, label: string}>}
     */
    function places(model, item) {
      const inside = new Set(); const walk = (id) => { if (inside.has(id)) return; inside.add(id); const k = model.items.get(id); for (const x of k ? k.children : []) walk(x); }; walk(item.id);
      const own = model.schedules.find((x) => costs.rowsOf(model, x.id).some((r) => r.item === item));
      return own ? costs.rowsOf(model, own.id).filter((r) => !inside.has(r.item.id)).map((r) => ({ value: String(r.item.id), label: '\u2003'.repeat(r.depth) + ([r.item.identification, r.item.name].filter(Boolean).join(' ') || '#' + r.item.id) })) : [];
    }
    /** The item another is in, '' for one that is the schedule's own. @param {any} model @param {any} item */
    const parentOf = (model, item) => { for (const k of model.items.values()) if (k.children.includes(item.id)) return String(k.id); return ''; };
    /** The step that gives the item what differs. @param {any} item @param {any} v the form's values @param {boolean} old @param {any} [model] with one, the item's place too (v.parent) @returns {{step?: {tool: string, args: any}, why?: string}} why: a text key */
    function stepOf(item, v, old, model = null) {
      const was = valuesOf(item); const can = fits(item, old); const args = /** @type {any} */ ({ item: item.id, name: null, identification: null, description: null, values: null, quantities: null });
      if (!text(v.name)) return { why: 'costs5d.add.none' };
      if (text(v.name) !== was.name) args.name = text(v.name);
      for (const key of old ? ['description'] : ['identification', 'description']) if (text(v[key]) !== text(was[key])) args[key] = text(v[key]);
      const differs = (keys) => keys.some((key) => text(v[key]) !== text(was[key]));
      if (can.price && differs(['amount', 'unit', 'category'])) {
        const amount = text(v.amount) ? opForm.number(v.amount) : null;
        if (amount !== null && !Number.isFinite(amount)) return { why: 'costs5d.err.rate' };
        if (amount === null && text(was.amount) === '' && item.values.length && text(v.category)) args.values = [{ amount: null, category: text(v.category) }];
        else args.values = amount === null ? [] : [Object.assign({ amount }, text(v.category) ? { category: text(v.category) } : {}, v.unit ? { unit_basis: { value: 1, unit: v.unit } } : {})];
      }
      if (can.quantity && differs(['quantity', 'quantity_unit', 'quantity_name'])) {
        const value = text(v.quantity) ? opForm.number(v.quantity) : null;
        if (value !== null && !(value >= 0)) return { why: 'costitem.err.quantity' };
        args.quantities = value === null ? [] : [{ name: text(v.quantity_name) || t('costs5d.col.mangd'), value, unit: v.quantity_unit || 'pcs' }];
      }
      if (model && v.parent !== undefined && String(v.parent) !== parentOf(model, item)) {
        const own = model.schedules.find((x) => costs.rowsOf(model, x.id).some((r) => r.item === item));
        if (v.parent) args.parent = Number(v.parent); else if (own) args.schedule = own.id;
      }
      return Object.keys(args).some((key) => key !== 'item' && args[key] !== null) ? { step: { tool: 'edit_cost_item', args } } : { why: 'costitem.err.same' };
    }

    /**
     * @param {{item: any, old: boolean, model?: any, add: (tool: string, args: any) => Promise<any>, moneyless?: () => boolean, confirm?: (text: string, options: any) => Promise<boolean>}} o
     *   model: data/model-costs's, for the item's place among the others; moneyless: whether the model has no currency yet, so that a price needs one first
     */
    function create(o) {
      const item = o.item; const can = fits(item, o.old); const name = item.name || '#' + item.id; const values = Object.assign(valuesOf(item), { currency: 'SEK', parent: o.model ? parentOf(o.model, item) : '' }); const into = o.model ? places(o.model, item) : []; const lacks = () => can.price && !!o.moneyless && o.moneyless();
      const confirm = o.confirm || ((words, options) => overlays.dialog.confirm(words, options));
      const unitText = (u) => (u === 'pcs' ? t('ai.change.cost.pcs') : u.replace(/2$/, '²').replace(/3$/, '³'));
      const form = opForm.create({ name: 'edit', title: t('costitem.title', { name }), label: t('costitem.change'), tip: t('costitem.change.tip'), icon: 'pencil', grid: true, values,
        fields: [{ key: 'name', label: t('costs5d.col.namn'), tip: t('costs5d.add.name.tip') }, { key: 'identification', label: t('costs5d.col.beteckning'), tip: t('costs5d.add.identification.tip'), shown: () => !o.old },
          { key: 'description', label: t('costitem.description'), tip: t('costitem.description.tip') },
          { key: 'parent', type: 'select', label: t('costitem.parent'), tip: t('costitem.parent.tip'), shown: () => into.length > 0, options: () => [{ value: '', label: t('costitem.parent.none') }].concat(into) },
          { key: 'amount', type: 'number', label: t('costs5d.rate'), tip: t('costitem.amount.tip'), shown: () => can.price },
          { key: 'currency', label: t('costs5d.col.valuta'), tip: t('costs5d.add.currency.tip'), shown: lacks },
          { key: 'unit', type: 'select', label: t('costs5d.add.unit'), tip: t('costs5d.add.unit.tip'), shown: () => can.price, options: () => opForm.choices(UNITS.filter((u) => u !== 'pcs'), unitText, t('ai.change.cost.pcs')) },
          { key: 'category', label: t('costs5d.add.category'), tip: t('costs5d.add.category.tip'), shown: () => can.price },
          { key: 'quantity', type: 'number', label: t('costs5d.col.mangd'), tip: t('costitem.quantity.tip'), shown: () => can.quantity },
          { key: 'quantity_unit', type: 'select', label: t('costs5d.col.enhet'), tip: t('costitem.unit.tip'), shown: () => can.quantity, options: () => opForm.choices(UNITS, unitText) }],
        go: async (v) => {
          const got = stepOf(item, v, o.old, o.model || null);
          if (!got.step) return t(String(got.why));
          const currency = text(v.currency).toUpperCase();
          if (lacks() && currency && (got.step.args.values || []).some((x) => x.amount !== null)) { const first = (await o.add('set_units', { currency })) || {}; if (first.error) return first.error; }
          const out = (await o.add(got.step.tool, got.step.args)) || {};
          if (!out.error) overlays.toast.show(t('costitem.changed', { name: text(v.name) }), { kind: 'ok' });
          return out.error || '';
        } });
      const s = { nested: 'move', error: '' };
      const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-costitem-error': '', hidden: true });
      async function remove() {
        const inside = item.children.length;
        if (!(await confirm(t(!inside ? 'costitem.remove.confirm' : s.nested === 'delete' ? 'costitem.remove.confirm.all' : 'costitem.remove.confirm.move', { name }), { okLabel: t('costitem.remove'), danger: true }))) return false;
        const out = (await o.add('remove_cost_item', { item: item.id, nested: inside ? s.nested : null, confirm: true })) || {};
        s.error = out.error ? opForm.said(out.error) : ''; errorEl.textContent = s.error; errorEl.hidden = !s.error;
        if (!out.error) overlays.toast.show(t('costitem.removed', { name }), { kind: 'ok' });
        return !out.error;
      }
      const el = h('div', { class: 'dm-stack-xs', 'data-cost-item-form': String(item.id) }, form.el,
        h('div', { class: 'dm-row-wrap' }, item.children.length ? basic.select(t('costitem.nested'), ['move', 'delete'].map((x) => ({ value: x, label: t('costitem.nested.' + x) })), s.nested, (v) => { s.nested = v; }, { inline: '', title: t('costitem.nested.tip'), 'data-costitem-nested': '' }) : null,
          basic.button({ label: t('costitem.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('costitem.remove.tip'), 'data-costitem-remove': '', onClick: () => { void remove(); } })), errorEl);
      return { el, state: s, values, go: form.go, remove, destroy: () => { form.destroy(); el.remove(); } };
    }
    return { create, fits, unitOf, valuesOf, stepOf };
  });
})();
