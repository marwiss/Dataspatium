// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a reinforcing bar and a set of stirrups share in Bygg (P-753): the diameter, the bar mark, the shape code of the standard the
 * person follows with its measures, the diameter it is bent round, the surface and the material, as fields and as the core's
 * arguments. The app draws a bar from its points and never from a code, and holds none of the standards' codes or tables.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/bar-fields', ['ui/base', 'ui/basic'], (base, basic) => {
    const { t } = base;
    const SURFACES = ['', 'textured', 'plain'];
    /** The values a tool starts with. @param {number} diameter in millimetres */
    const start = (diameter) => ({ diameter, mandrel: '', mark: '', code: '', measures: '', surface: '', material: '', name: '' });
    const text = (v) => String(v || '').trim() || null;
    /** A millimetre number typed, null when empty, NaN when none. */
    const mm = (v) => { const x = String(v || '').replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x) / 1000; };
    /** The core's arguments for a bar, or what is missing. @param {any} o @returns {{args?: any, error?: string}} */
    function argsOf(o) {
      const mark = text(o.mark); const code = text(o.code);
      // Measures apart by a space or a semicolon, each with a decimal comma or point.
      const legs = String(o.measures || '').split(/[\s;]+/).filter(Boolean).map((v) => Number(v.replace(/^[a-zA-Z]=/, '').replace(',', '.')) / 1000);
      if (legs.some((v) => !(v > 0))) return { error: t('model.edit.bar.measures.wrong') };
      if ((code || legs.length) && !mark) return { error: t('core.err.bar.code') };
      if (legs.length && !code) return { error: t('core.err.bar.measures') };
      return { args: { diameter: o.diameter / 1000, mandrel: mm(o.mandrel), mark, shape_code: code, parameters: legs.length ? legs : null, surface: o.surface || null, predefined_type: null, material: text(o.material), name: text(o.name) } };
    }
    /**
     * @param {any} kit model-tools' num, optionalNumber, textField and render @param {any} o @param {string} data the fields' attribute @param {string} tool
     * @returns {{diameter: any, rest: any[]}}
     */
    function fields(kit, o, data, tool) {
      const attr = (key, more) => Object.assign({ title: t(`model.edit.bar.${key}.tip`), [data]: `${tool}.${key}` }, more || {});
      const line = (key) => kit.textField(t('model.edit.bar.' + key), o, key, attr(key));
      return { diameter: kit.num(t('model.edit.bar.diameter'), o.diameter, attr('diameter', { step: '1', min: '2', max: '100' }), (v) => { o.diameter = v; kit.render(); }),
        rest: [line('mark'), line('code'), line('measures'), kit.optionalNumber(t('model.edit.bar.mandrel'), o, 'mandrel', attr('mandrel')),
          basic.select(t('model.edit.bar.surface'), SURFACES.map((v) => ({ value: v, label: t('model.edit.bar.surface.' + (v || 'none')) })), o.surface, (v) => { o.surface = v; }, Object.assign({ inline: '' }, attr('surface'))),
          line('material'), kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), [data]: `${tool}.name` })] };
    }
    return { start, argsOf, fields, SURFACES };
  });
})();
