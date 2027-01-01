// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Controls for the Vega-Lite builder (P-3150 V1). In front stand the four that a chart is made of, and the filter: the type, what it goes
 * along, what it shows (a calculation of a column) and the colour. Under "Utseende" is how it looks: titles, legend, height, labels, format,
 * colour scale, axis limits, scale, gridlines, reference and trend lines. Under "Fler alternativ" is how the columns are read and sorted,
 * size, small multiples, the saved list, the row limit and a raw specification. Both are folded, and open by themselves where something in
 * them is not as the type has it. Calls `onChange(state)` after every change.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/vega-controls', ['ui/base', 'ui/basic', 'viz/vega-builder', 'viz/data', 'viz/locale', 'viz/theme'], (base, basic, builder, vizData, locale, theme) => {
    const { h, t, replace } = base;
    const FIELD_TYPES = ['quantitative', 'nominal', 'ordinal', 'temporal'];
    const CHANNELS = ['x', 'y', 'color', 'size', 'facet'];
    /** What the fields under Utseende have when nobody has set them, beside the type's own defaults. */
    const LOOK = { title: '', subtitle: '', yFormat: '', height: '', legend: 'right', labels: false, points: false, stack: 'zero', colorScheme: 'auto', basemap: 'none', yMin: '', yMax: '', xMin: '', xMax: '', yScale: 'linear', labelAngle: '', refValue: '', refLabel: '', trend: 'none', opacity: '', yZero: true, grid: true };
    const same = (/** @type {any} */ a, /** @type {any} */ b) => String(a ?? '') === String(b ?? '');
    /** Which of the two folds hold something else than the type's own. @param {any} state @param {any[]} columns @returns {{look: boolean, more: boolean}} */
    function changed(state, columns) {
      const own = builder.defaultState(state.type, columns); const type = builder.typeOf(state.type);
      const look = Object.entries(LOOK).some(([k, none]) => !same(state[k] ?? none, own[k] ?? none)) || CHANNELS.some((k) => state[k] && state[k].title);
      const more = !same(state.maxRows || 50000, own.maxRows) || !same(state.facetColumns || 3, own.facetColumns) || !!state.listId || CHANNELS.some((k) => {
        const ch = state[k]; if (k !== 'y' && !type.channels.includes(k)) return false;
        const was = own[k]; if (['size', 'facet'].includes(k) && !(k === 'facet' && type.id === 'smallmultiples') && !same(ch && ch.field, was && was.field)) return true;
        if (!ch || !ch.field) return false;
        const read = was && was.field === ch.field ? was : builder.channel(columns.find((c) => c.name === ch.field) || { name: ch.field, type: ch.type === 'quantitative' ? 'number' : 'text' });
        // By value is the app's own order for a bar a row, and shows in the drawing (viz/suggest).
        return !(same(ch.type, read.type) || same(ch.type, builder.fieldType(columns.find((c) => c.name === ch.field)))) || !!ch.timeUnit || !!(ch.sort && ch.sort !== '-y') || (k === 'x' && type.id !== 'histogram' && !!ch.bin) || (k === 'x' && type.id === 'histogram' && !ch.bin) || (k !== 'y' && !same(ch.aggregate || 'none', builder.aggregateFor(state.type, k, columns.find((c) => c.name === ch.field))));
      });
      return { look, more };
    }

    /**
     * @param {{columns: any[], state: any, customSpec: string|null, onChange: (state: any, customSpec: string|null) => void, datasetId?: string, types?: (state: any, own: boolean) => Array<{value: string, label: string}>, onType?: (type: string) => void}} options types: those to choose among (viz/chart-types), onType: one that is not the builder's was chosen
     */
    function create(options) {
      let { state, customSpec } = options;
      const columns = options.columns;
      const el = h('div', { class: 'dm-stack dm-viz-controls' });
      let timer = 0; const open = changed(state, columns);
      const tell = () => { timer = 0; options.onChange(state, customSpec); };
      const emit = (immediate) => { clearTimeout(timer); timer = setTimeout(tell, immediate ? 0 : 250); };
      /** A change not told yet is told now, before the chart is left. */ const flush = () => { if (timer) { clearTimeout(timer); tell(); } };

      function columnSelect(label, value, onPick, { optional = true, kinds = null, bare = false } = {}) {
        const sel = /** @type {any} */ (h('dm-select', { label, inline: '' }));
        const list = kinds ? columns.filter((c) => kinds.includes(c.type)) : columns;
        sel.options = (optional ? [{ value: '', label: t('viz.channel.none') }] : []).concat(list.map((c) => ({ value: c.name, label: bare ? c.name : `${c.name} (${t('type.' + c.type)})` })));
        sel.value = value || '';
        sel.addEventListener('change', () => onPick(sel.value ? columns.find((c) => c.name === sel.value) : null));
        return sel;
      }
      function smallSelect(label, options2, value, onPick, pictured = false) {
        const sel = /** @type {any} */ (h('dm-select', { label, inline: '', pictured: pictured ? '' : null }));
        sel.options = options2; sel.value = value;
        sel.addEventListener('change', () => onPick(sel.value));
        return sel;
      }

      const channelLabel = (/** @type {string} */ key, /** @type {any} */ type) => t('viz.channel.' + (type.points ? { x: 'longitude', y: 'latitude', facet: 'label' }[key] || key : type.geo ? { x: 'geometry', y: 'label', color: 'value' }[key] || key : key));
      /** Maps: geometry, coordinate and label channels need no interpretation, aggregate or sort options. */
      const plain = (/** @type {string} */ key, /** @type {any} */ type) => !!type.geo && ['x', 'y', 'facet'].includes(key);
      const columnOf = (/** @type {any} */ ch) => columns.find((c) => c.name === ch.field);
      const calculation = (/** @type {any} */ ch, /** @type {string} */ label) => smallSelect(label, builder.AGGREGATES.map((a) => ({ value: a, label: t('viz.agg.' + a) })), ch.aggregate || 'none', (v) => { ch.aggregate = v; emit(); });

      /** The column of a channel; for what the chart shows with its calculation before it: Visar [Summa] av [Area]. @param {string} key */
      function channelRow(key) {
        const type = builder.typeOf(state.type);
        if (!type.channels.includes(key) && !(key === 'y' && type.y === 'count')) return null;
        const label = channelLabel(key, type); const ch = state[key];
        if (key === 'y' && type.y === 'count') return h('div', { class: 'dm-viz-measure', 'data-viz-field': key }, h('span', { class: 'dm-label', text: label }), h('span', { text: t('viz.agg.count') }));
        // Maps: the geometry column is text; point maps take numeric longitude/latitude columns.
        const kinds = type.geo ? (type.points ? ((key === 'x' || key === 'y') ? ['integer', 'number'] : null) : (key === 'x' ? ['text'] : null)) : null;
        const optional = !(key === 'x' || (key === 'y' && (!type.geo || type.points)) || (key === 'color' && type.geo && !type.points));
        // Beside its calculation a column has half a row: its name alone.
        const measured = key === 'y' && !type.geo && !!ch && !!ch.field && ch.type === 'quantitative';
        const pick = columnSelect(label, ch && ch.field, (col) => { state[key] = col ? builder.channel(col, { aggregate: builder.aggregateFor(state.type, key, col, ch), bin: key === 'x' && type.id === 'histogram' && builder.fieldType(col) === 'quantitative' }) : null; render(); emit(true); }, { optional, kinds, bare: measured });
        pick.setAttribute('data-viz-field', key); if (type.geo || key === 'facet') pick.setAttribute('data-above', '');
        if (!measured) return pick;
        const sum = calculation(ch, ''); sum.setAttribute('aria-label', t('viz.aggregate')); sum.setAttribute('data-viz-field', 'aggregate');
        pick.removeAttribute('label'); pick.setAttribute('aria-label', label);
        return h('div', { class: 'dm-viz-measure' }, h('span', { class: 'dm-label', text: label }), h('div', { class: 'dm-row' }, sum, h('span', { text: t('viz.of') }), pick));
      }

      /** How a channel's column is read, sorted and grouped, under its name. @param {string} key */
      function channelOptions(key) {
        const type = builder.typeOf(state.type); const ch = state[key]; const seldom = key === 'size' || (key === 'facet' && type.id !== 'smallmultiples');
        if (!type.channels.includes(key)) return null;
        const row = /** @type {any[]} */ ([]);
        if (ch && ch.field && !plain(key, type)) {
          row.push(smallSelect(t('viz.channel.type'), FIELD_TYPES.map((ft) => ({ value: ft, label: t('viz.type.' + ft) })), ch.type, (v) => { const was = Object.assign({}, ch); ch.type = v; const col = columnOf(ch); const sums = key !== 'facet' && !type.geo || key === 'color'; ch.aggregate = v !== 'quantitative' ? 'none' : sums && col ? builder.aggregateFor(state.type, key, col, was) : ch.aggregate; render(); emit(); }));
          if (key !== 'y' && key !== 'facet' && !(key === 'size' && type.geo) && ch.type === 'quantitative') row.push(calculation(ch, t('viz.aggregate')));
          if (ch.type === 'temporal') row.push(smallSelect(t('viz.timeunit'), builder.TIME_UNITS.map((u) => ({ value: u, label: u ? t('viz.timeunit.' + u) : t('viz.sort.auto') })), ch.timeUnit || '', (v) => { ch.timeUnit = v; emit(); }));
          if ((key === 'x' || key === 'color') && ch.type !== 'quantitative') row.push(smallSelect(t('viz.sort'), [{ value: '', label: t('viz.sort.auto') }, { value: 'ascending', label: t('viz.sort.asc') }, { value: 'descending', label: t('viz.sort.desc') }, { value: '-y', label: t('viz.sort.byvalue') }], ch.sort || '', (v) => { ch.sort = v; emit(); }));
          if (key === 'x' && ch.type === 'quantitative') { const sw = /** @type {any} */ (h('dm-switch', { label: t('viz.bin') })); sw.checked = !!ch.bin; sw.addEventListener('change', () => { ch.bin = sw.checked; emit(); }); row.push(sw); }
        }
        if (seldom) return h('div', { class: 'dm-model-tool-fields', 'data-viz-options': key }, channelRow(key), row, key === 'facet' && ch && !type.geo ? facetColumns() : null);
        if (type.id === 'smallmultiples' && key === 'facet' && ch) row.push(facetColumns());
        if (type.id === 'smallmultiples' && key === 'color') row.unshift(channelRow('color'));
        return row.length ? h('div', { class: 'dm-model-tool-fields', 'data-viz-options': key }, h('strong', { class: 'dm-small', text: `${channelLabel(key, type)}${ch && ch.field ? ': ' + ch.field : ''}` }), row) : null;
      }
      function facetColumns() { const el = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.facet.columns'), min: '1', max: '8', inline: true })); el.value = String(state.facetColumns || 3); el.addEventListener('change', () => { state.facetColumns = Number(el.value) || 3; emit(); }); return el; }

      function filtersEditor() {
        const list = h('div', { class: 'dm-stack-sm' });
        const draw = () => replace(list, (state.filters || []).map((f, i) => {
          const col = columnSelect('', f.field, (c) => { f.field = c ? c.name : ''; emit(); }, { optional: false });
          col.setAttribute('aria-label', t('param.column'));
          const op = smallSelect('', vizData.OPERATORS.map((o) => ({ value: o.id, label: o.label })), f.op || '=', (v) => { f.op = v; emit(); });
          op.setAttribute('aria-label', 'Operator');
          const val = /** @type {any} */ (h('dm-input', { placeholder: t('viz.filters.value'), 'aria-label': t('viz.filters.value'), inline: true }));
          val.value = f.value === undefined || f.value === null ? '' : String(f.value);
          val.addEventListener('input', () => { f.value = val.value; emit(); });
          return h('div', { class: 'dm-row dm-viz-filter' }, col, op, val, basic.button({ label: t('common.delete'), icon: 'x', 'icon-only': true, variant: 'ghost', size: 'sm', onClick: () => { state.filters.splice(i, 1); draw(); emit(true); } }));
        }));
        draw();
        return h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-row' }, h('strong', { text: t('viz.filters') }), basic.button({ title: t('tip.chart.filter'), label: t('viz.filters.add'), icon: 'plus', size: 'sm', onClick: () => { state.filters = state.filters || []; state.filters.push({ field: columns[0] ? columns[0].name : '', op: '=', value: '' }); draw(); } })), list);
      }

      /** A saved list (Söka) as the row source: shown when the dataset has search lists or the chart already uses one. */
      function listEditor() {
        const none = [{ value: '', label: t('viz.list.none') }];
        const sel = smallSelect(t('viz.list'), none, state.listId || '', (v) => { state.listId = v || undefined; emit(true); });
        const row = h('div', { class: 'dm-model-tool-fields' }, sel, h('span', { class: 'dm-help', text: t('viz.list.help') }));
        row.hidden = true;
        D.require('data/lists').list().then((all) => {
          const mine = all.filter((l) => l.datasetId === options.datasetId && (l.kind || 'search') === 'search');
          sel.options = none.concat(mine.map((l) => ({ value: l.id, label: l.name })));
          sel.value = state.listId || '';
          row.hidden = !mine.length && !state.listId;
        }).catch(() => {});
        return row;
      }

      /** How the chart looks: titles, legend, height and format, then axis limits, scale, gridlines, a reference line, a trend line and opacity. */
      function lookFields(type) {
        const auto = t('viz.auto'); const axes = !type.geo && type.id !== 'pie';
        const num = (key, label) => {
          const el = /** @type {any} */ (h('dm-input', { type: 'number', label, placeholder: auto, inline: true }));
          el.value = state[key] === undefined || state[key] === null || state[key] === '' ? '' : String(state[key]);
          el.addEventListener('change', () => { state[key] = el.value === '' ? '' : Number(el.value); emit(); });
          return el;
        };
        const text = (key, label) => { const el = /** @type {any} */ (h('dm-input', { label, inline: true })); el.value = state[key] || ''; el.addEventListener('input', () => { state[key] = el.value; emit(); }); return el; };
        const sw = (key, label, fallback) => { const el = /** @type {any} */ (h('dm-switch', { label })); el.checked = state[key] === undefined ? fallback : !!state[key]; el.addEventListener('change', () => { state[key] = el.checked; emit(); }); return el; };
        const choice = (key, label, values, none, words) => smallSelect(label, values.map((v) => ({ value: v, label: t(words + v) })), state[key] || none, (v) => { state[key] = v; emit(); });
        const height = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.height'), min: '120', max: '2000', inline: true })); height.value = String(state.height || 360); height.addEventListener('change', () => { state.height = Number(height.value) || 360; emit(); });
        const titles = CHANNELS.map((key) => {
          const ch = state[key]; if (!type.channels.includes(key) || !ch || !ch.field || plain(key, type)) return null;
          const el = /** @type {any} */ (h('dm-input', { label: t('viz.title.for', { name: ch.field }), placeholder: ch.field, inline: true, 'data-viz-title': key })); el.value = ch.title || '';
          el.addEventListener('change', () => { ch.title = el.value.trim(); emit(); }); return el;
        });
        const xQuantitative = !!state.x && state.x.type === 'quantitative' && !state.x.bin;
        const traced = type.mark === 'point' || type.mark === 'line';
        const opaque = ['point', 'circle', 'area', 'bar'].includes(type.mark);
        return h('div', { class: 'dm-stack-sm' },
          h('div', { class: 'dm-model-tool-fields' }, text('title', t('viz.title')), text('subtitle', t('viz.subtitle')), titles,
            choice('legend', t('viz.legend'), ['right', 'bottom', 'top', 'none'], 'right', 'viz.legend.'), height,
            smallSelect(t('viz.yformat'), locale.NUMBER_FORMATS.map((f) => ({ value: f.pattern, label: f.label })), state.yFormat || '', (v) => { state.yFormat = v; emit(); }),
            choice('colorScheme', t('viz.colorscheme'), ['auto', 'sequential', 'diverging'], 'auto', 'viz.scheme.'),
            // Point maps: which bundled boundaries to draw underneath.
            type.points ? smallSelect(t('viz.basemap'), [{ value: 'none', label: t('viz.basemap.none') }].concat(D.require('data/boundaries').BASEMAPS.map((b) => ({ value: b.id, label: t(b.key) }))), state.basemap || 'none', (v) => { state.basemap = v; emit(); }) : null,
            (type.mark === 'bar' || type.mark === 'area') && state.color ? choice('stack', t('viz.stack'), ['zero', 'normalize', 'none'], 'zero', 'viz.stack.') : null),
          type.mark === 'bar' ? sw('labels', t('viz.labels'), false) : null, type.mark === 'line' ? sw('points', t('viz.points'), false) : null,
          axes ? h('div', { class: 'dm-model-tool-fields', 'data-viz-axes': '' }, h('strong', { class: 'dm-small', text: t('viz.axes') }),
            h('p', { class: 'dm-help', text: t('viz.axes.help') }),
            num('yMin', t('viz.ymin')), num('yMax', t('viz.ymax')), choice('yScale', t('viz.scale'), ['linear', 'log', 'sqrt'], 'linear', 'viz.scale.'),
            xQuantitative ? num('xMin', t('viz.xmin')) : null, xQuantitative ? num('xMax', t('viz.xmax')) : null,
            smallSelect(t('viz.labelangle'), [{ value: '', label: auto }, { value: '0', label: '0°' }, { value: '-45', label: '45°' }, { value: '-90', label: '90°' }], state.labelAngle === undefined || state.labelAngle === '' ? '' : String(state.labelAngle), (v) => { state.labelAngle = v === '' ? '' : Number(v); emit(); }),
            num('refValue', t('viz.refline')), text('refLabel', t('viz.refline.label')),
            traced && xQuantitative ? choice('trend', t('viz.trend'), ['none', 'linear', 'loess'], 'none', 'viz.trend.') : null,
            opaque ? num('opacity', t('viz.opacity')) : null, sw('yZero', t('viz.zero'), true), sw('grid', t('viz.grid'), true)) : null);
      }
      /** A fold that stays as the person left it when the form is drawn anew. @param {'look'|'more'} key @param {string} label @param {any} content */
      function fold(key, label, content, always = false) {
        const el = /** @type {any} */ (h('details', { class: 'dm-more', 'data-viz-fold': key, open: always || open[key] ? true : null, ontoggle: () => { if (el.isConnected && !always) open[key] = el.hasAttribute('open'); } }, h('summary', { text: label }), content)); return el;
      }

      function chooseType(id) {
        const was = state.color; state = builder.switchType(state, id, columns); render(); emit(true);
        // Lines the type coloured by itself: more of them than there are colours tell nothing apart, and become one.
        const mine = state; const own = id === 'timeseries' && mine.color && !(was && was.field === mine.color.field) ? mine.color : null; const most = theme.tokens().palette.length;
        if (own && options.datasetId) vizData.distinctValues(options.datasetId, own.field, most + 1).then((all) => { if (all.length > most && state === mine && mine.color === own) { mine.color = null; render(); emit(true); } }).catch((err) => D.log('viz', err));
      }

      function render() {
        const type = builder.typeOf(state.type); const at = document.activeElement && el.contains(document.activeElement) ? /** @type {Element} */ (document.activeElement).closest('[data-viz-field]') : null;
        const kind = smallSelect(t('viz.type'), options.types ? options.types(state, customSpec !== null) : builder.CHART_TYPES.map((ct) => ({ value: ct.id, label: ct.label, icon: ct.icon })), type.id, (v) => { if (options.onType && !builder.CHART_TYPES.some((ct) => ct.id === v)) options.onType(v); else chooseType(v); }, true); kind.setAttribute('data-viz-field', 'type');
        const maxRows = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.maxrows'), min: '100', max: '1000000' })); maxRows.value = String(state.maxRows || 50000); maxRows.addEventListener('change', () => { state.maxRows = Number(maxRows.value) || 50000; emit(); });
        const customSwitch = /** @type {any} */ (h('dm-switch', { label: t('viz.custom') })); customSwitch.checked = customSpec !== null;
        const customEditor = /** @type {any} */ (h('dm-code', { language: 'json' }));
        customEditor.value = customSpec || '';
        customEditor.addEventListener('dm-change', () => { if (customSpec !== null) { customSpec = customEditor.value; emit(); } });
        customSwitch.addEventListener('change', () => { if (customSwitch.checked) { customSpec = customEditor.value || JSON.stringify(builder.toSpec(state, columns, { name: 'table' }), null, 2); customEditor.value = customSpec; } else customSpec = null; render(); emit(true); });
        const own = customSpec !== null; const small = type.id === 'smallmultiples';
        replace(el,
          h('div', { class: 'dm-viz-pick' }, kind, own ? null : [channelRow('x'), channelRow('y'), channelRow(small ? 'facet' : 'color')]),
          own ? h('p', { class: 'dm-help', text: t('viz.custom.help') }) : [filtersEditor(), fold('look', t('viz.look'), lookFields(type))],
          fold('more', t('common.more'), h('div', { class: 'dm-stack-sm' }, own ? null : [CHANNELS.map(channelOptions), listEditor()], maxRows, customSwitch, own ? h('div', { class: 'dm-editor-wrap' }, customEditor) : null), own));
        const again = at && /** @type {any} */ (el.querySelector(`[data-viz-field="${at.getAttribute('data-viz-field')}"]`)); if (again && again.focus) again.focus({ preventScroll: true });
      }

      render();
      return { el, get state() { return state; }, get customSpec() { return customSpec; }, render, flush };
    }
    return { create };
  });
})();
