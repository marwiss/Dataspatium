// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dialog *Egna mallar* (P-435, data/issue-templates): the person's own issue templates, each changed or removed, and a new one from
 * its name, type, priority, the fields it needs and the headings of its description.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/issue-templates', ['ui/base', 'ui/basic', 'ui/overlays', 'data/issue-templates'], (base, basic, overlays, templates) => {
    const { h, t, replace } = base;
    /** The body on its own, so that it can be tried without the dialog. @returns {{el: HTMLElement, ready: Promise<void>, edit: (x: any) => void, save: () => Promise<boolean>, form: () => any}} */
    function body() {
      const el = h('div', { class: 'dm-stack', 'data-own-templates': '' });
      let list = /** @type {any[]} */ ([]); let editing = /** @type {any} */ (null); let form = /** @type {any} */ (null); let error = '';
      const input = (label, value, attrs) => { const x = /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs))); x.value = value; return x; };
      function edit(x) {
        editing = x; error = '';
        const needs = Object.fromEntries(templates.NEEDS.map((n) => { const sw = /** @type {any} */ (h('dm-switch', { label: t('issues.field.' + (n === 'assigned_to' ? 'assignee' : n)), title: t('issues.own.need.tip'), 'data-own-need': n })); sw.checked = (x.needs || []).includes(n); return [n, sw]; }));
        const elements = /** @type {any} */ (h('dm-switch', { label: t('issues.own.elements'), title: t('issues.own.elements.tip'), 'data-own-elements': '' })); elements.checked = !!x.elements;
        form = { name: input(t('common.name'), x.name || '', { 'data-own-name': '' }), type: input(t('issues.field.topic_type'), (x.types || [])[0] || '', { help: t('issues.own.type.help') }), priority: input(t('issues.field.priority'), (x.priorities || [])[0] || '', {}),
          headings: input(t('issues.own.headings'), (x.parts || []).join('\n'), { type: 'textarea', rows: '4', help: t('issues.own.headings.help'), 'data-own-headings': '' }), needs, elements };
        // The word of what is lacking goes when the name it asks for is written (G416).
        form.name.addEventListener('input', () => { const said = error && String(form.name.value || '').trim() ? el.querySelector('[data-own-error]') : null; if (said) { error = ''; said.remove(); } });
        draw();
      }
      async function save() {
        try {
          await templates.save({ id: editing.id, name: form.name.value, type: form.type.value, priority: form.priority.value, headings: form.headings.value, elements: !!form.elements.checked, needs: templates.NEEDS.filter((n) => form.needs[n].checked) });
          editing = null; form = null; error = ''; list = await templates.list(); draw();
          return true;
        } catch (err) { error = String((err && err.message) || err); draw(); return false; }
      }
      function draw() {
        replace(el, list.length ? h('ul', { class: 'dm-stack-xs' }, list.map((x) => h('li', { class: 'dm-row-wrap', 'data-own-template': x.id }, h('span', { class: 'dm-grow', text: x.name }),
          basic.button({ label: t('common.edit'), icon: 'pencil', size: 'sm', title: t('issues.own.edit.tip'), onClick: () => edit(x) }),
          basic.button({ label: t('common.delete'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('common.delete'), 'data-own-remove': '', onClick: async () => { await templates.remove(x.id); if (editing && editing.id === x.id) { editing = null; form = null; } list = await templates.list(); draw(); } })))) : h('p', { class: 'dm-help', text: t('issues.own.none') }),
        form ? h('div', { class: 'dm-card dm-stack-sm', 'data-own-form': '' }, form.name, form.type, form.priority, form.headings, h('div', { class: 'dm-row-wrap', role: 'group', 'aria-label': t('issues.own.needs') }, h('span', { class: 'dm-small', text: t('issues.own.needs') }), Object.values(form.needs)), form.elements,
          error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-own-error': '', text: error }) : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.save'), icon: 'check', size: 'sm', title: t('issues.own.save.tip'), 'data-own-save': '', onClick: () => save() }), basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('common.cancel'), onClick: () => { editing = null; form = null; error = ''; draw(); } })))
          : basic.button({ label: t('issues.own.new'), icon: 'plus', size: 'sm', title: t('issues.own.new.tip'), 'data-own-new': '', onClick: () => edit({}) }));
      }
      const ready = templates.list().then((got) => { list = got; draw(); });
      return { el, ready, edit, save, form: () => form };
    }
    async function open() { await overlays.dialog.open({ title: t('issues.own'), body: body().el, actions: [{ label: t('common.close'), value: true, variant: 'primary', primary: true }] }); }
    return { open, body };
  });
})();
