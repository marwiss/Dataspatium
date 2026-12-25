// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The storeys an element or a room belongs to beside the one it stands in (P-971; IfcRelReferencedInSpatialStructure), such as a
 * column, a shaft or a staircase through several: a switch for each in Ändra of one element (ui/bearbeta/element-edit), the steps of
 * what was changed (reference_elements). Nothing moves by it. Their names in the inspector are data/model-structure's furtherNames.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/further-storeys', ['ui/base', 'ai/write-tools'], (base, writeTools) => {
    const { h, t } = base;
    const refOf = (x) => String(x.guid || x.id);
    const nameOf = (x) => x.name || x.ifc_class || '';
    /** What a form holds. @param {any} read the core's references_of: {container, structures, offered}, or null for what takes none */
    function start(read) {
      if (!read) return null;
      const now = (read.structures || []).map((x) => Object.assign({ on: true }, x));
      const all = now.concat((read.offered || []).map((x) => Object.assign({ on: false }, x)));
      // Two of one name are told apart by their buildings.
      const twice = (x) => all.filter((y) => nameOf(y) === nameOf(x)).length > 1 && x.building;
      return { all: all.map((x) => Object.assign(x, { label: twice(x) ? `${x.building}/${nameOf(x)}` : nameOf(x) })), was: new Set(now.map(refOf)) };
    }

    /**
     * The steps of what was changed. @param {Array<number|string>} ids @param {any} s of start
     * @param {string|null} home the storey the same form puts the elements in, by its name: the core takes away a reference to it
     * @returns {Array<{tool: string, args: any}>}
     */
    function stepsFor(ids, s, home) {
      if (!s) return [];
      const of = (on) => s.all.filter((x) => x.on === on && s.was.has(refOf(x)) !== on && !(home && x.name === home)).map(refOf);
      const add = of(true); const out = of(false);
      return [out.length ? { tool: 'reference_elements', args: { ids, structures: out, remove: true } } : null,
        add.length ? { tool: 'reference_elements', args: { ids, structures: add, remove: null } } : null].filter(Boolean);
    }

    /** The fold with a switch for each storey, open while the element has any. @param {any} s @returns {HTMLElement[]} */
    function fields(s) {
      if (!s || !s.all.length || !writeTools.has('reference_elements')) return [];
      return [h('details', { class: 'dm-more', open: s.all.some((x) => x.on) ? true : null, 'data-element-edit-further': String(s.was.size) },
        h('summary', { text: t('element.edit.further'), title: t('element.edit.further.tip') }),
        h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-xs', text: t('element.edit.further.help') }), ...s.all.map((x) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: x.label, title: t('element.edit.further.storey.tip', { name: x.label }), 'data-element-edit-further-storey': refOf(x) }));
          sw.checked = x.on;
          sw.addEventListener('change', () => { x.on = !!sw.checked; });
          return sw;
        })))];
    }
    return { start, stepsFor, fields };
  });
})();
