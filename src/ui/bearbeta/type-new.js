// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny typ in Objekt (P-2706): a type begun with its name and class alone, before it has a form, or its class chosen later. What it is may be
 * left open: IFC then says IfcBuildingElementProxyType. The answer is a step in the change set, and the form comes from an object drawn afterwards.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-new', ['ui/base', 'ui/overlays'], (base, overlays) => {
    const { h, t, i18n, replace } = base;
    /**
     * @param {{schema: string, name?: string, cls?: string}} o cls: the class a type has, whose class is to be chosen anew; without it a new type is asked for
     * @returns {Promise<{name: string, cls: string|null}|null>} cls: an element's class, null for one not known yet
     */
    async function ask(o) {
      const anew = o.cls !== undefined; let all = /** @type {any[]} */ ([]); let cls = anew ? String(o.cls).replace(/(Type|Style)$/, '') : ''; let find = '';
      const input = (/** @type {Record<string, any>} */ attrs, /** @type {(v: string) => void} */ take) => { const el = /** @type {any} */ (h('dm-input', attrs)); for (const kind of ['input', 'change']) el.addEventListener(kind, () => take(String(el.value || ''))); return el; };
      let name = o.name || ''; const field = input({ label: t('object.new.name'), 'data-type-new-name': '' }, (v) => { name = v; if (v.trim()) field.removeAttribute('error'); }); field.value = name;
      const pick = h('div', { class: 'dm-stack-sm', 'data-type-new-pick': 'reading' }, h('p', { class: 'dm-help dm-small', text: t('object.new.reading') }));
      const words = () => D.require('ui/thing-words'); const label = (/** @type {string} */ n) => { const w = words().classWord(n); return w === n ? n : `${w} (${n})`; };
      /** The classes that the search leaves; the one chosen is always among them. */
      function draw() {
        const q = find.trim().toLowerCase(); const hits = all.filter((c) => !q || c.name === cls || label(c.name).toLowerCase().includes(q)).sort((a, b) => label(a.name).localeCompare(label(b.name), 'sv'));
        const select = /** @type {any} */ (h('dm-select', { label: t('object.new.class', { n: i18n.formatNumber(hits.length) }), 'data-type-new-class': '' }));
        select.options = [{ value: '', label: t('object.new.unknown') }].concat(hits.map((c) => ({ value: c.name, label: label(c.name) }))); select.value = cls; select.addEventListener('change', () => { cls = String(select.value || ''); });
        pick.setAttribute('data-type-new-pick', 'read'); replace(pick, select);
      }
      D.ensure(['ai', 'model-new']).then(() => D.require('ui/bearbeta/any-class').classesOf(D.require('data/step-attr').releaseOf(o.schema))).then((list) => { all = list; draw(); })
        .catch((err) => { D.log('type-new', err); replace(pick, h('p', { class: 'dm-help dm-small', role: 'status', text: t('object.new.noclasses') })); });
      const body = h('div', { class: 'dm-stack' }, anew ? null : field, input({ type: 'search', label: t('object.new.find'), 'data-type-new-find': '' }, (v) => { find = v; if (all.length) draw(); }), pick, h('p', { class: 'dm-help dm-small', text: t(anew ? 'object.class.help' : 'object.new.help') }));
      const done = await overlays.dialog.open({ title: anew ? t('object.class.title', { name: o.name || '' }) : t('object.new'), size: 'sm', body, actions: [{ label: t('common.cancel'), value: false },
        { label: t(anew ? 'object.class.go' : 'object.new.go'), variant: 'primary', value: true, primary: true, attrs: { 'data-type-new-go': '' }, check: () => { if (!anew && !name.trim()) { field.setAttribute('error', t('object.new.noname')); field.focus(); return false; } return true; } }] });
      return done === true ? { name: name.trim(), cls: cls || null } : null;
    }
    return { ask };
  });
})();
