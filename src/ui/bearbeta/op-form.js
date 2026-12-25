// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A small form for steps in Ändringar, used by Tidplan, Kostnader and Projektets grund: fields in a row with their tips, one button and
 * the refusal in the app's words. It holds the values typed and makes no step itself: `go` does, and says why not.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/op-form', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, replace } = base;
    /** An error of the core or the write tools in the app's words. @param {any} error */
    const said = (error) => (D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(error)) : String(error));
    /** A number typed with a comma or a point, NaN for anything else. @param {any} v */
    const number = (v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? NaN : Number(x); };

    /**
     * @typedef {{key: string, label: string, tip: string, type?: 'text'|'number'|'date'|'select'|'switch', options?: () => Array<{value: string, label: string}>, shown?: (values: any) => boolean, redraw?: boolean, step?: string, long?: boolean, named?: (values: any) => string}} Field `long` the row to itself, for a choice in long words; `named` the label by what the other fields say, such as a unit
     * @param {{name: string, title?: string, fields: Field[], values: Record<string, any>, label: string, tip: string, icon?: string, grid?: boolean, go: (values: any) => Promise<string|null|undefined|false>|string|null|undefined|false}} o
     *   name: the form's name in its data attributes; grid: many fields, in even columns with their labels in line instead of one after the other; go: makes the steps, and answers with the error's text, or nothing when they are made
     */
    function create(o) {
      const s = { gone: false, busy: false, error: '', values: o.values };
      const el = h('div', { class: 'dm-stack-xs', 'data-op-form': o.name });
      /** A refusal is of the values as they were: it goes when one of them is changed. */
      const change = (key, v) => { if (s.values[key] === v) return; s.values[key] = v; s.error = ''; const x = el.querySelector('[data-op-error]'); if (x) { x.textContent = ''; x.toggleAttribute('hidden', true); }
        for (const f of o.fields) if (f.named) { const at = el.querySelector(`[data-op-field="${f.key}"]`); if (at) at.setAttribute('label', f.named(s.values)); } };
      function fieldOf(given) {
        const f = given.named ? Object.assign({}, given, { label: given.named(s.values) }) : given;
        const set = (v) => { change(f.key, v); if (f.redraw) render(); };
        const attrs = { title: f.tip, 'data-op-field': f.key, 'data-long': f.long ? '' : null };
        if (f.type === 'select') return basic.select(f.label, f.options ? f.options() : [], String(s.values[f.key] || ''), set, Object.assign({ inline: '' }, attrs));
        if (f.type === 'switch') {
          const sw = /** @type {any} */ (h('dm-switch', Object.assign({ label: f.label }, attrs)));
          sw.checked = !!s.values[f.key];
          sw.addEventListener('change', () => set(!!sw.checked));
          return sw;
        }
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: f.label, inline: '', type: f.type === 'number' ? 'text' : f.type || 'text', inputmode: f.type === 'number' ? 'decimal' : null }, attrs)));
        input.value = String(s.values[f.key] === undefined || s.values[f.key] === null ? '' : s.values[f.key]);
        const keep = () => { change(f.key, String(input.value === undefined || input.value === null ? '' : input.value)); };
        input.addEventListener('input', keep); input.addEventListener('change', keep);
        return input;
      }
      async function go() {
        if (s.busy) return false;
        // A number field takes letters as text, and says so: the browser's own number field gives an empty value for them (G338).
        const bad = o.fields.find((f) => f.type === 'number' && (!f.shown || f.shown(s.values)) && String(s.values[f.key] === undefined || s.values[f.key] === null ? '' : s.values[f.key]).trim() !== '' && !Number.isFinite(number(s.values[f.key])));
        if (bad) { s.error = `${bad.label}: ${t('field.err.number')}`; if (!s.gone) render(); return false; }
        s.busy = true;
        let error = /** @type {any} */ ('');
        try { error = await o.go(s.values); } catch (err) { error = String((err && err.message) || err); }
        s.busy = false; s.error = error ? said(error) : '';
        if (!s.gone) render();
        return !s.error;
      }
      function render() {
        replace(el, o.title ? h('strong', { class: 'dm-small', text: o.title }) : null,
          h('div', { class: o.grid ? 'dm-field-grid' : 'dm-row-wrap' }, o.fields.filter((f) => !f.shown || f.shown(s.values)).map(fieldOf),
            basic.button({ label: typeof o.label === 'function' ? o.label(s.values) : o.label, icon: o.icon || 'plus', size: 'sm', title: typeof o.tip === 'function' ? o.tip(s.values) : o.tip, 'data-op-go': '', onClick: () => { void go(); } })),
          h('p', { class: 'dm-error dm-small', role: 'alert', 'data-op-error': '', hidden: s.error ? null : true, text: s.error }));
      }
      render();
      return { el, state: s, go, render, destroy: () => { s.gone = true; el.remove(); } };
    }
    /** The options of a list of values with their texts, an empty choice first. @param {string[]} values @param {(v: string) => string} label @param {string} [none] */
    const choices = (values, label, none) => (none === undefined ? [] : [{ value: '', label: none }]).concat(values.map((v) => ({ value: v, label: label(v) })));
    return { create, choices, number, said };
  });
})();
