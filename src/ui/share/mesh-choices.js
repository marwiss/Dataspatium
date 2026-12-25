// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The unit and the upward axis of a model's shapes in Exportera (P-431), the same choices for OBJ, STL and USDZ. 3MF always has Z
 * up, and glTF has both fixed by its standard, which is said in their place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /* loaded only: ui/basic */
  D.define('ui/share/mesh-choices', ['ui/base', 'ui/basic'], (base) => {
    const { h, t } = base;
    const FREE = ['model-obj', 'model-stl', 'model-usdz', 'model-3mf'];
    const FIXED = ['model-glb', 'model-glb-elements'];
    /** Whether an export format has these choices. @param {string} format */
    const has = (format) => FREE.includes(format) || FIXED.includes(format);
    /**
     * The fields. @param {string} format @param {{unit?: string, up?: string}} state kept by the form, which the export takes
     * @returns {HTMLElement}
     */
    function fields(format, state) {
      if (FIXED.includes(format)) return h('p', { class: 'dm-help dm-small', 'data-mesh-choices': 'fixed', text: t('export.mesh.gltf') });
      const select = (key, label, values) => {
        const el = /** @type {any} */ (h('dm-select', { label: t(label), ['data-mesh-' + key]: '' }));
        el.options = values.map((v) => ({ value: v, label: t(`export.mesh.${key}.${v}`) }));
        el.value = state[key] = state[key] || values[0];
        el.addEventListener('change', () => { state[key] = el.value; });
        return el;
      };
      if (format === 'model-3mf') return h('div', { class: 'dm-stack-xs', 'data-mesh-choices': '3mf' }, h('div', { class: 'dm-form-grid' }, select('unit', 'export.mesh.unit', ['mm', 'cm', 'm'])), h('p', { class: 'dm-help dm-small', text: t('export.mesh.3mf') }));
      return h('div', { class: 'dm-stack-xs', 'data-mesh-choices': '' },
        h('div', { class: 'dm-form-grid' }, select('unit', 'export.mesh.unit', ['m', 'cm', 'mm']), select('up', 'export.mesh.up', ['y', 'z'])),
        format === 'model-usdz' ? null : h('p', { class: 'dm-help dm-small', text: t('export.mesh.unitless') }));
    }
    return { has, fields };
  });
})();
