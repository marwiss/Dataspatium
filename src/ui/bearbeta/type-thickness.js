// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The thickness of a wall or a slab whose type's layers give it (P-2398): in IFC the measure is the type's, so the person says whom the
 * new one is for. Ändra alla av typen changes the type's layers (edit_type, which the core carries out on every element of the type);
 * Ge den här en egen typ makes a type like it with the new thickness, its property sets of buildingSMART's with it, and gives it to
 * this element alone (define_type, set_properties, edit_element). The layer that bears takes the difference, else the thickest.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-thickness', ['ui/base', 'ui/basic', 'ui/bearbeta/type-maker', 'ui/bearbeta/type-copy'], (base, basic, maker, copy) => {
    const { h, t, i18n } = base;
    /** Stands for the ref of the define_type step before it, which is known when that step is added. */
    const MADE = '*made';
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6;
    /** The layer that takes the difference: the first that bears, else the thickest. @param {any[]} layers */
    function takerOf(layers) {
      const bears = layers.findIndex((l) => l.role === 'load_bearing');
      return bears >= 0 ? bears : layers.reduce((best, l, i) => (l.thickness > layers[best].thickness ? i : best), 0);
    }
    /**
     * The type as it stands in the model with the change set's steps on it. @param {string} datasetId @param {string} guid @param {any[]} ops
     * @returns {Promise<{type: any, taken: string[]}>} type null where it has no layers the core takes; taken: the names of the types there are
     */
    async function read(datasetId, guid, ops) {
      const all = await D.require('data/type-library').typesOf(datasetId); const type = maker.editableOf(all.find((/** @type {any} */ x) => x.guid === guid)); if (type) type.schema = D.require('data/type-library').schemaOf(datasetId);
      for (const op of ops) if (type && op.tool === 'edit_type' && String(op.id) === type.id && Array.isArray(op.layers)) type.layers = op.layers.map((/** @type {any} */ l) => ({ material: l.material || '', thickness: Number(l.thickness), category: l.category || '', role: l.role || '' }));
      return { type, taken: all.map((/** @type {any} */ x) => String(x.name || '')).concat(ops.filter((op) => op.tool === 'define_type').map((op) => String(op.name || ''))) };
    }
    /** A name like the type's with its new thickness, that no type has. @param {string} name @param {number} thickness @param {string[]} taken */
    function nameOf(name, thickness, taken) {
      const mm = i18n.formatNumber(Math.round(thickness * 10000) / 10, { useGrouping: false }); const used = new Set(taken.map((x) => x.trim().toLowerCase()));
      const plain = t('element.edit.thickness.own.name', { name: name || t('element.edit.type'), mm }).trim();
      for (let n = 1; ; n++) { const out = n > 1 ? `${plain} (${n})` : plain; if (!used.has(out.toLowerCase())) return out; }
    }
    /**
     * The steps that give the thickness. @param {{type: any, taken: string[]}} got as read @param {number} thickness @param {'type'|'own'} how @param {number} id the element
     * @returns {{steps?: Array<{tool: string, args: any}>, error?: string}}
     */
    function stepsOf(got, thickness, how, id) {
      const x = got.type; if (!x) return { error: t('element.edit.thickness.unread') };
      if (x.thin) return { error: t('model.typemaker.edit.thin') };
      const at = takerOf(x.layers); const sum = x.layers.reduce((/** @type {number} */ m, /** @type {any} */ l) => m + l.thickness, 0); const next = tidy(x.layers[at].thickness + thickness - sum);
      if (!(next > 0)) return { error: t('element.edit.thickness.least', { layer: x.layers[at].material || '–', value: i18n.formatNumber(tidy(sum - x.layers[at].thickness), { maximumFractionDigits: 3 }) }) };
      const layers = x.layers.map((/** @type {any} */ l, /** @type {number} */ i) => (i === at ? Object.assign({}, l, { thickness: next }) : l));
      const step = layers.map((/** @type {any} */ l) => ({ material: l.material.trim(), thickness: l.thickness, category: l.category || null, role: l.role === 'own' ? null : l.role || null }));
      if (how === 'type') { const roles = maker.roleSteps(x, layers); return { steps: [{ tool: 'edit_type', args: { id: x.id, name: null, predefined_type: null, layers: step } }, ...roles.steps] }; }
      const made = copy.start(x, { name: x.name, predefined: x.predefined, layers, profile: null }, got.taken, x.schema);
      return { steps: [{ tool: 'define_type', args: { kind: x.kind, name: nameOf(x.name, thickness, got.taken), layers: step, predefined_type: made.form.predefined || null, material: null, material_category: null, profile: null } },
        ...made.copied.sets.map((set) => ({ tool: 'set_properties', args: { ids: [MADE], pset: set.pset, properties: set.properties } })), { tool: 'edit_element', args: { id, type: MADE } }] };
    }
    /** A step's arguments with the ref of the type made before it. @param {any} args @param {string} ref */
    const withRef = (args, ref) => Object.assign({}, args, args.type === MADE ? { type: ref } : {}, Array.isArray(args.ids) && args.ids[0] === MADE ? { ids: [ref] } : {});
    /**
     * The question at the field. @param {{how: string, name: string, n: number|null, slab: boolean, onChoose: (how: 'type'|'own') => void}} o n: how many have the type
     * @returns {HTMLElement}
     */
    function question(o) {
      const line = (/** @type {'type'|'own'} */ how, /** @type {string} */ text, /** @type {string} */ help) => basic.button({ label: text, size: 'sm', icon: how === 'type' ? 'layers' : 'square', pressed: String(o.how === how), title: help, 'data-element-edit-thickness-for': how, onClick: () => o.onChoose(how) });
      return h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t('element.edit.thickness.for'), 'data-element-edit-thickness-ask': o.how },
        h('p', { class: 'dm-help dm-xs', text: t('element.edit.thickness.for') }),
        h('div', { class: 'dm-row-wrap' }, line('type', o.n ? t(o.slab ? 'element.edit.thickness.all.slab' : 'element.edit.thickness.all.wall', { n: o.n, name: o.name }) : t('element.edit.thickness.all', { name: o.name }), t('element.edit.thickness.all.tip')),
          line('own', t('element.edit.thickness.own'), t('element.edit.thickness.own.tip'))));
    }
    return { MADE, read, stepsOf, withRef, question, takerOf };
  });
})();
