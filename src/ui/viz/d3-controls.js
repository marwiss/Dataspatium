// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Controls for D3 templates: the type of chart with its description, parameters generated from the
 * template's schema (columns filtered by kind, texts, numbers, selects), titles and filters.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/d3-controls', ['ui/base', 'ui/basic', 'viz/d3-templates', 'viz/data', 'viz/chart-types'], (base, basic, d3t, vizData, chartTypes) => {
    const { h, t, replace } = base;

    /**
     * @param {{columns: any[], template: string, params: Record<string, any>, filters: any[], onChange: (template: string, params: any, filters: any[]) => void, types?: () => Array<{value: string, label: string}>, onType?: (type: string) => void}} options types: those to choose among (viz/chart-types), onType: one that is no template was chosen
     */
    function create(options) {
      const columns = options.columns;
      let template = options.template || 'lollipop';
      let params = Object.assign({}, options.params || {});
      let filters = (options.filters || []).slice();
      const el = h('div', { class: 'dm-stack dm-viz-controls' });
      let timer = 0;
      const tell = () => { timer = 0; options.onChange(template, params, filters); };
      const emit = (immediate) => { clearTimeout(timer); timer = setTimeout(tell, immediate ? 0 : 250); };
      /** A change not told yet is told now, before the chart is left. */ const flush = () => { if (timer) { clearTimeout(timer); tell(); } };

      const defaults = (tpl) => chartTypes.paramsFor(tpl, columns);

      function field(param) {
        const label = param.label + (param.required ? ' *' : '');
        if (param.type === 'column') {
          const sel = /** @type {any} */ (h('dm-select', { label }));
          const list = columns.filter((c) => !param.kinds || param.kinds.includes(c.type));
          sel.options = (param.required ? [] : [{ value: '', label: t('viz.channel.none') }]).concat(list.map((c) => ({ value: c.name, label: `${c.name} (${t('type.' + c.type)})` })));
          sel.value = params[param.name] || '';
          sel.addEventListener('change', () => { params[param.name] = sel.value; emit(true); });
          return sel;
        }
        if (param.type === 'select') {
          const sel = /** @type {any} */ (h('dm-select', { label }));
          sel.options = param.options; sel.value = params[param.name] !== undefined ? String(params[param.name]) : String(param.default || '');
          sel.addEventListener('change', () => { params[param.name] = sel.value; emit(); });
          return sel;
        }
        const input = /** @type {any} */ (h('dm-input', { type: param.type === 'number' ? 'number' : 'text', label, help: param.help || '' }));
        input.value = params[param.name] !== undefined ? params[param.name] : (param.default !== undefined ? param.default : '');
        input.addEventListener('input', () => { params[param.name] = param.type === 'number' ? Number(input.value) : input.value; emit(); });
        return input;
      }

      function filtersEditor() {
        const list = h('div', { class: 'dm-stack-sm' });
        const draw = () => replace(list, filters.map((f, i) => {
          const col = /** @type {any} */ (h('dm-select', { 'aria-label': t('param.column') }));
          col.options = columns.map((c) => ({ value: c.name, label: c.name })); col.value = f.field || '';
          col.addEventListener('change', () => { f.field = col.value; emit(); });
          const op = /** @type {any} */ (h('dm-select', { 'aria-label': 'Operator' }));
          op.options = vizData.OPERATORS.map((o) => ({ value: o.id, label: o.label })); op.value = f.op || '=';
          op.addEventListener('change', () => { f.op = op.value; emit(); });
          const val = /** @type {any} */ (h('dm-input', { placeholder: t('viz.filters.value'), 'aria-label': t('viz.filters.value'), inline: true }));
          val.value = f.value === undefined ? '' : String(f.value);
          val.addEventListener('input', () => { f.value = val.value; emit(); });
          return h('div', { class: 'dm-row dm-viz-filter' }, col, op, val, basic.button({ label: t('common.delete'), icon: 'x', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => { filters.splice(i, 1); draw(); emit(true); } }));
        }));
        draw();
        return h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-row' }, h('strong', { text: t('viz.filters') }), basic.button({ title: t('tip.chart.filter'), label: t('viz.filters.add'), icon: 'plus', size: 'sm', onClick: () => { filters.push({ field: columns[0] ? columns[0].name : '', op: '=', value: '' }); draw(); } })), list);
      }

      function render() {
        const tpl = d3t.get(template) || d3t.templates[0];
        // The same list of types as the builder has, in the same place (V4).
        const kind = /** @type {any} */ (h('dm-select', { label: t('viz.type'), inline: '', pictured: '', 'data-viz-field': 'type' })); kind.options = options.types ? options.types() : d3t.templates.map((x) => ({ value: 'd3:' + x.id, label: x.name, icon: x.icon })); kind.value = 'd3:' + tpl.id;
        kind.addEventListener('change', () => {
          const next = kind.value.startsWith('d3:') ? d3t.get(kind.value.slice(3)) : null; if (!next) { if (options.onType) options.onType(kind.value); return; }
          template = next.id; params = Object.assign(defaults(next), { title: params.title, subtitle: params.subtitle }); render(); emit(true); const again = /** @type {any} */ (el.querySelector('[data-viz-field="type"]')); if (again && again.focus) again.focus({ preventScroll: true });
        });
        if (!Object.keys(params).some((k) => tpl.params.some((p) => p.name === k))) params = Object.assign(defaults(tpl), params);
        const title = /** @type {any} */ (h('dm-input', { label: t('viz.title') })); title.value = params.title || ''; title.addEventListener('input', () => { params.title = title.value; emit(); });
        const subtitle = /** @type {any} */ (h('dm-input', { label: t('viz.subtitle') })); subtitle.value = params.subtitle || ''; subtitle.addEventListener('input', () => { params.subtitle = subtitle.value; emit(); });
        replace(el,
          h('div', { class: 'dm-stack-sm' }, kind, h('p', { class: 'dm-help', text: tpl.description })),
          h('div', { class: 'dm-form-grid' }, tpl.params.map(field)),
          h('div', { class: 'dm-form-grid' }, title, subtitle),
          filtersEditor());
      }
      render();
      return { el, get template() { return template; }, get params() { return params; }, get filters() { return filters; }, render, flush };
    }
    return { create };
  });
})();
