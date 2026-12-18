// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ny typ under Modellera (K1, PLAN.md item 15 b, F574 a): a type of the change set made by hand, the same step as the AI's
 * (define_type in ai/write-tools). A wall, slab, roof or covering type gets its material layers, each a material, a thickness and
 * a category (IFC's IfcMaterialLayerSet on the type); a footing, column or beam type gets a material and a rectangle, its width and
 * depth (IfcMaterialProfileSet with an IfcRectangleProfileDef), which create_footings sweeps along the walls. The type then shows
 * under Typ for its tool. Doors, windows and curtain walls keep their types from a library or the AI for now.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-maker', ['ui/base', 'ui/basic', 'ai/model-ops'], (base, basic, modelOps) => {
    const { h, t, i18n, replace } = base;
    /** The kinds made here: with layers, and with a rectangle. */
    const LAYERED = ['wall', 'slab', 'roof', 'covering'];
    const PROFILED = ['footing', 'column', 'beam'];
    const CATEGORIES = (modelOps.ENUMS && modelOps.ENUMS.material_categories) || ['concrete', 'steel', 'wood', 'brick', 'block', 'gypsum', 'glass'];

    /**
     * The form. `add(tool, args)` puts a step in the change set and returns its result ({ref} or {error}); `onMade(kind, ref)` is
     * told the type made, so that Typ can choose it; `kind()` is the kind the tool in use makes, which the form starts with.
     * @param {{add: (tool: string, args: any) => any, onMade?: (kind: string, ref: string) => void, kind?: () => string}} options
     */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-type-maker': '' });
      const start = options.kind && [...LAYERED, ...PROFILED].includes(options.kind()) ? options.kind() : 'wall';
      const s = { kind: start, name: '', layers: [{ material: '', thickness: 0.2, category: '' }], material: '', category: '', x: 0.6, y: 0.4, error: '' };
      const field = (label, value, attr, onSet, number = false) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: String(value), inline: '' }, number ? { type: 'number', step: '0.01', min: '0.001' } : {}, attr)));
        input.addEventListener('change', () => {
          if (!number) { onSet(String(input.value || '')); return; }
          const v = Number(input.value);
          if (Number.isFinite(v) && v > 0) onSet(v);
        });
        return input;
      };
      const category = (value, attr, onSet) => basic.select(t('model.typemaker.category'), [{ value: '', label: t('model.edit.props.unset') }].concat(CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) }))), value, onSet, Object.assign({ inline: '' }, attr));
      /** The step's arguments, or an error to show. */
      function args() {
        const name = s.name.trim();
        if (!name) return { error: t('model.typemaker.noname') };
        const out = { kind: s.kind, name, layers: null, predefined_type: null, material: null, material_category: null, profile: null };
        if (LAYERED.includes(s.kind)) {
          if (s.layers.some((l) => !l.material.trim())) return { error: t('model.typemaker.nomaterial') };
          out.layers = s.layers.map((l) => ({ material: l.material.trim(), thickness: l.thickness, category: l.category || null, role: null }));
        } else {
          out.material = s.material.trim() || null;
          out.material_category = out.material && s.category ? s.category : null;
          out.profile = { profile: 'rectangle', x: s.x, y: s.y };
        }
        return { args: out };
      }
      function make() {
        const got = args();
        if (got.error) { s.error = got.error; render(); return; }
        const out = options.add('define_type', got.args) || {};
        if (out.error) { s.error = String(out.error); render(); return; }
        s.error = ''; s.name = '';
        if (out.ref && options.onMade) options.onMade(s.kind, String(out.ref));
        render();
      }
      function render() {
        const layered = LAYERED.includes(s.kind);
        const total = s.layers.reduce((sum, l) => sum + l.thickness, 0);
        replace(el,
          h('h4', { text: t('model.typemaker.open') }),
          h('div', { class: 'dm-row-wrap' },
            basic.select(t('model.typemaker.kind'), [...LAYERED, ...PROFILED].map((k) => ({ value: k, label: t('ai.change.type.' + k) })), s.kind, (v) => { s.kind = v; s.error = ''; render(); }, { inline: '', 'data-type-maker-kind': '' }),
            field(t('model.typemaker.name'), s.name, { 'data-type-maker-name': '' }, (v) => { s.name = v; })),
          ...(layered ? s.layers.map((l, i) => h('div', { class: 'dm-row-wrap', 'data-type-maker-layer': String(i) },
            field(t('model.typemaker.material'), l.material, { 'data-type-maker-layer-material': String(i) }, (v) => { l.material = v; }),
            field(t('model.typemaker.thickness'), l.thickness, { 'data-type-maker-layer-thickness': String(i) }, (v) => { l.thickness = v; render(); }, true),
            category(l.category, { 'data-type-maker-layer-category': String(i) }, (v) => { l.category = v; }),
            s.layers.length > 1 ? basic.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('model.typemaker.layer.remove'), 'aria-label': t('model.typemaker.layer.remove'), 'data-type-maker-layer-remove': String(i), onClick: () => { s.layers.splice(i, 1); render(); } }) : null)) : [
            h('div', { class: 'dm-row-wrap' },
              field(t('model.typemaker.material'), s.material, { 'data-type-maker-material': '' }, (v) => { s.material = v; }),
              category(s.category, { 'data-type-maker-category': '' }, (v) => { s.category = v; }),
              field(t('model.typemaker.x.' + (s.kind === 'footing' ? 'footing' : 'member')), s.x, { 'data-type-maker-x': '' }, (v) => { s.x = v; }, true),
              field(t('model.typemaker.y.' + (s.kind === 'footing' ? 'footing' : 'member')), s.y, { 'data-type-maker-y': '' }, (v) => { s.y = v; }, true))]),
          h('div', { class: 'dm-row-wrap' },
            layered ? basic.button({ label: t('model.typemaker.layer.add'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.typemaker.layer.add.tip'), 'data-type-maker-layer-add': '', onClick: () => { s.layers.push({ material: '', thickness: 0.1, category: '' }); render(); } }) : null,
            basic.button({ label: t('model.typemaker.make'), icon: 'check', size: 'sm', title: t('model.typemaker.make.tip'), 'data-type-maker-make': '', onClick: make }),
            layered ? h('span', { class: 'dm-help dm-xs', 'data-type-maker-total': '', text: t('model.typemaker.total', { thickness: i18n.formatNumber(Math.round(total * 10000) / 10000) }) }) : null),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-type-maker-error': '', text: s.error }) : null);
      }
      render();
      return { el, state: s, render };
    }
    return { create, LAYERED, PROFILED };
  });
})();
