// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The files that En IFC-fil per våning writes, seen before they are written (P-961): each file's name and how many elements it has, with a box to leave it out (P-1104). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/storey-list', ['ui/base'], (base) => {
    const { h, t, i18n, replace } = base;
    /** Read once per version of a model: the form is drawn again at every choice. @type {{key: string, plan: Promise<any>}|null} */ let kept = null;
    /** The storeys left out, per version of the model. @type {{key: string, leave: Set<number>}} */ let left = { key: '', leave: new Set() };
    const keyOf = (ds) => ds.id + ':' + ds.updatedAt;
    /** What the export leaves out. @param {any} ds @returns {number[]} */
    const leaving = (ds) => (left.key === keyOf(ds) ? Array.from(left.leave) : []);
    /** @param {any} ds the model's record */
    function create(ds) {
      if (left.key !== keyOf(ds)) left = { key: keyOf(ds), leave: new Set() };
      const el = h('div', { class: 'dm-stack-xs', 'data-storey-files': '' }, h('dm-progress', { indeterminate: true, label: t('export.storeys.reading') }));
      const key = keyOf(ds); const { leave } = left; const files = () => D.ensure(['model', 'export'], () => D.require('io/exporters/storey-files'));
      if (!kept || kept.key !== key) { const mine = { key, plan: files().then((x) => x.plan(ds.id)).then((p) => ({ parts: p.parts, empty: p.empty })) }; kept = mine; mine.plan.catch(() => { if (kept === mine) kept = null; }); }
      Promise.all([files(), kept.plan]).then(([kit, plan]) => {
        const names = kit.fileNames(plan.parts); const num = { class: 'dm-num' };
        replace(el, plan.parts.length ? h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('export.storeys.file') }), h('th', Object.assign({ scope: 'col', text: t('export.storeys.count') }, num)))),
          h('tbody', null, plan.parts.map((p, i) => h('tr', { 'data-storey-file': String(p.ids.length) }, h('td', null, h('label', { class: 'dm-check' }, h('input', { type: 'checkbox', checked: leave.has(p.id) ? null : true, 'data-storey-pick': String(p.id), onchange: (ev) => { if (ev.target.checked) leave.delete(p.id); else leave.add(p.id); } }), h('span', { text: names[i] }))), h('td', Object.assign({ text: i18n.formatNumber(p.ids.length) }, num)))))) : h('p', { class: 'dm-warn dm-small', text: t('export.storeys.empty') }),
        plan.empty.length ? h('p', { class: 'dm-help dm-small', 'data-storey-empty': String(plan.empty.length), text: t('export.storeys.left', { names: plan.empty.map(kit.nameOf).join(', ') }) }) : null);
      }).catch((err) => replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: String((err && err.message) || err) })));
      return el;
    }
    return { create, leaving };
  });
})();
