// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The one list of types a table's chart can have (V4): the builder's, the ready-made ones drawn with D3, and the map where the dataset has a
 * place. A chart that goes from one way of drawing to another takes its columns, title and filters along.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/chart-types', ['viz/vega-builder', 'viz/d3-templates'], (builder, d3t) => {
    const MAPS = ['map', 'pointmap'];

    /**
     * The types to choose among. A map the builder drew before keeps its own types, so that it opens and changes as it did.
     * @param {{value: string, located?: boolean, others?: boolean}} o value: the type shown; located: the dataset has a place; others: may be drawn in another way than with the builder
     * @returns {Array<{value: string, label: string, icon: string}>}
     */
    function list(o) {
      const old = builder.typeOf(o.value).geo;
      const own = builder.CHART_TYPES.filter((/** @type {any} */ c) => old || !c.geo).map((/** @type {any} */ c) => ({ value: c.id, label: c.label, icon: c.icon })); if (o.others === false) return own;
      return own.concat(d3t.templates.map((/** @type {any} */ x) => ({ value: 'd3:' + x.id, label: x.name, icon: x.icon })), o.located && !old ? MAPS.map((id) => ({ value: 'map:' + id, label: builder.typeOf(id).label, icon: builder.typeOf(id).icon })) : []);
    }

    /** Values for a template: the columns given first, then the first that fit, and the template's own. @param {any} tpl @param {any[]} columns @param {Array<string|undefined>} [first] */
    function paramsFor(tpl, columns, first = []) {
      const out = /** @type {Record<string, any>} */ ({}); const wanted = first.map((n) => columns.find((c) => c.name === n)).filter(Boolean);
      for (const param of tpl.params) {
        if (param.type === 'column') {
          const fits = (/** @type {any} */ c) => !param.kinds || param.kinds.includes(c.type); const used = Object.values(out); const free = (/** @type {any} */ c) => fits(c) && !used.includes(c.name);
          const col = wanted.find(free) || columns.find(free) || columns.find(fits); if (col) out[param.name] = col.name;
        } else if (param.default !== undefined) out[param.name] = param.default;
      }
      return out;
    }

    /** The chart drawn as another type than its own way of drawing has. The chart itself is not touched. @param {any} chart @param {string} value one of list() @param {any[]} columns @returns {any} */
    function to(chart, value, columns) {
      const out = JSON.parse(JSON.stringify(chart)); delete out[chart.kind];
      const was = chart.kind === 'd3' ? chart.d3.params || {} : (chart.vega && chart.vega.state) || {}; const filters = chart.kind === 'd3' ? (chart.options || {}).filters || [] : was.filters || [];
      if (value.startsWith('map:')) return Object.assign(out, { kind: 'map', map: null });
      if (value.startsWith('d3:')) {
        const tpl = d3t.get(value.slice(3)); const fields = ['x', 'y', 'color'].map((k) => was[k] && was[k].field);
        return Object.assign(out, { kind: 'd3', d3: { template: tpl.id, params: Object.assign(paramsFor(tpl, columns, fields), was.title ? { title: was.title } : {}, was.subtitle ? { subtitle: was.subtitle } : {}) }, options: Object.assign({}, out.options, { filters }) });
      }
      const state = builder.defaultState('bar', columns); const tpl = d3t.get(chart.d3.template); const names = tpl.params.filter((/** @type {any} */ p) => p.type === 'column').map((/** @type {any} */ p) => columns.find((c) => c.name === was[p.name])).filter(Boolean);
      const number = (/** @type {any} */ c) => builder.fieldType(c) === 'quantitative'; const x = names.find((/** @type {any} */ c) => !number(c)); const y = names.find(number);
      if (x) state.x = builder.channel(x); if (y) state.y = builder.channel(y, { aggregate: 'sum' });
      const options = Object.assign({}, out.options); delete options.filters;
      return Object.assign(out, { kind: 'vega', vega: { type: value, state: builder.switchType(Object.assign(state, { title: was.title || '', subtitle: was.subtitle || '', filters }), value, columns), customSpec: null }, options });
    }
    return { list, to, paramsFor };
  });
})();
