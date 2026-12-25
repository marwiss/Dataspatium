// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Materialets fakta in Ändra (P-563): the category, the density, the description and the name of one of the element's materials, as a
 * set_material step: IfcMaterial.Category, Pset_MaterialCommon.MassDensity, IfcMaterial.Description and IfcMaterial.Name. For every
 * material the element has, a layer's too, whose category the material's own field above does not reach. The material is the
 * model's, so what is changed holds for everything made of it, which the row says.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/material-facts', ['ui/base', 'ui/basic', 'ai/write-tools'], (base, basic, writeTools) => {
    const { h, t, i18n } = base;
    /** The density the material has now, in kg/m³, from its Pset_MaterialCommon; null without one. @param {any} m */
    function densityOf(m) {
      const set = ((m && m.sets) || []).find((x) => x.name === 'Pset_MaterialCommon');
      const p = set ? (set.properties || []).find((x) => x.name === 'MassDensity') : null;
      const v = p ? Number(p.raw !== undefined ? p.raw : p.value) : NaN;
      return Number.isFinite(v) && v > 0 ? v : null;
    }
    /** @param {{materials: () => Array<{name: string, sets?: any[]}>, render: () => void}} options */
    function create(options) {
      const s = { at: '', category: '', density: '', description: '', rename: '', open: false };
      const named = () => options.materials().filter((m) => m && String(m.name || '').trim());
      const chosen = () => { const list = named(); return list.length === 1 ? list[0] : list[Number(s.at)] && s.at !== '' ? list[Number(s.at)] : null; };
      const field = (key, attrs = {}) => {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t('material.facts.' + key), value: s[key], inline: '', title: t('material.facts.' + key + '.tip'), 'data-material-facts': key }, attrs)));
        input.addEventListener('input', () => { s[key] = String(input.value || ''); });
        return input;
      };
      /** The folded row, or null for an element without a named material. */
      function row() {
        const list = named();
        if (!list.length) return null;
        const m = chosen(); const now = densityOf(m);
        const cats = [{ value: '', label: t('element.edit.unchanged') }].concat(writeTools.MATERIAL_CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) })));
        const el = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-material-facts-part': '', open: s.open ? true : null },
          h('summary', { text: t('material.facts'), 'data-tip': t('material.facts.tip') }),
          h('div', { class: 'dm-model-tool-fields' },
            list.length > 1 ? basic.select(t('element.edit.material'), [{ value: '', label: '–' }].concat(list.map((x, i) => ({ value: String(i), label: x.name }))), s.at, (v) => { Object.assign(s, { at: v, category: '', density: '', description: '', rename: '' }); options.render(); }, { inline: '', 'data-material-facts': 'material' }) : h('strong', { class: 'dm-small', text: list[0].name }),
            ...(m ? [basic.select(t('element.edit.category'), cats, s.category, (v) => { s.category = v; }, { inline: '', title: t('material.facts.category.tip'), 'data-material-facts': 'category' }),
              field('density', { inputmode: 'decimal', placeholder: now === null ? '' : i18n.formatNumber(now) }), field('description'), field('rename')] : []))));
        el.addEventListener('toggle', () => { s.open = el.open; });
        return el;
      }
      /** The step, none when nothing is given, or what is wrong. @returns {{steps: any[], error?: string}} */
      function steps() {
        const m = chosen(); const args = {};
        if (!m) return { steps: [] };
        if (s.category) args.category = s.category;
        const raw = s.density.trim();
        if (raw) {
          const v = Number(raw.replace(/[\s\u00a0]/g, '').replace(',', '.'));
          if (!Number.isFinite(v) || v <= 0 || v > 30000) return { steps: [], error: t('material.facts.err.density') };
          if (v !== densityOf(m)) args.density = v;
        }
        if (s.description.trim()) args.description = s.description.trim();
        const name = s.rename.trim();
        if (name && name !== m.name) args.rename = name;
        return { steps: Object.keys(args).length ? [{ tool: 'set_material', args: Object.assign({ material: m.name }, args) }] : [] };
      }
      return { state: s, row, steps };
    }
    return { create, densityOf };
  });
})();
