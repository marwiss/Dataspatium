// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Förbrukning (P-2011), a section of Loggbok in Bearbeta: what the building or a meter used each year or month (data/consumption), a bar for each, with where the values come
 * from, and the measured energy against the simulated where both are there (P-3339). *För in förbrukning* takes years or months and values as typed or pasted from a sheet; a source is asked for, and hours stay with the meter.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/log-consumption', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/bearbeta/op-form', 'data/datasets', 'analysis/logbook-place'], (base, basic, overlays, opForm, datasets, place) => {
    const { h, t, i18n, replace } = base;
    /** @param {{datasetId?: () => string, addAll?: (steps: any[]) => Promise<any>, ops?: () => any[], picked?: () => number[]}} options */
    function create(options) {
      const s = { gone: false, read: /** @type {any} */ (null), list: /** @type {any[]|null} */ (null), building: /** @type {any} */ (null), error: '', open: false }; const el = h('div', { class: 'dm-stack-sm', 'data-log-consumption': '' }); let form = /** @type {any} */ (null); let turn = 0; let drawing = 0; let drawn = /** @type {any[]} */ ([]); let placed = /** @type {Array<[any, HTMLElement]>} */ ([]);
      const own = () => D.require('data/consumption'); const words = () => D.require('analysis/logbook-consumption'); const id = () => (options.datasetId ? options.datasetId() : ''); const can = () => !!options.addAll && !!s.read && !s.read.old && !!s.list;
      async function show(/** @type {any} */ read) {
        const my = ++turn; s.read = read; s.list = null; s.error = ''; render(); const model = id(); if (!model) return;
        try { const [list, buildings] = await Promise.all([D.ensure(['analysera'], () => own().load(model)), place.read(model).then((x) => x.buildings).catch(() => [])]); if (my !== turn || s.gone) return; s.list = list; s.building = buildings[0] || null; } catch (err) { if (my !== turn) return; s.error = String((err && err.message) || err); }
        render();
      }
      /** What the values are of: a chosen meter (IfcFlowMeter), else the building. */
      async function target() {
        const ids = Array.from(new Set((options.picked ? options.picked() : []).map(Number))).filter(Number.isInteger); if (!ids.length) return s.building ? { id: s.building.guid, guid: s.building.guid, name: s.building.name || '' } : null;
        const r = await (await datasets.ensureOpen(id())).engine.exec(`select id, guid, namn from data where upper(typ) = 'IFCFLOWMETER' and id in (${ids.slice(0, 500).join(', ')})`); const rows = r[0] ? r[0].values : []; if (rows.length !== 1 || ids.length !== 1) throw new Error(t('logbook.consumption.err.meter'));
        return { id: Number(rows[0][0]), guid: String(rows[0][1]), name: String(rows[0][2] || '') };
      }
      const field = (key, more = {}) => Object.assign({ key, label: t('logbook.consumption.' + key), tip: t(`logbook.consumption.${key}.tip`) }, more);
      function addForm() {
        const { KINDS, steps } = own(); const { kindText, unitText, originText } = words();
        const values = { kind: 'Electricity', unit: 'kWh', origin: 'MEASURED', rows: '', source: '', link: '' };
        return opForm.create({ name: 'log-consumption', grid: true, label: t('logbook.consumption.add.set'), tip: t('logbook.consumption.add.set.tip'), icon: 'plus', values,
          fields: [field('kind', { type: 'select', redraw: true, options: () => Object.keys(KINDS).map((k) => ({ value: k, label: kindText(k) })) }), field('unit', { type: 'select', options: () => { if (!KINDS[values.kind].includes(values.unit)) values.unit = KINDS[values.kind][0]; return KINDS[values.kind].map((u) => ({ value: u, label: unitText(u) })); } }), field('origin', { type: 'select', options: () => opForm.choices(['MEASURED', 'PREDICTED', 'SIMULATED'], originText, t('logbook.consumption.origin.none')) }),
            field('rows', { type: /** @type {any} */ ('textarea') }), field('source'), field('link')],
          go: async (v) => {
            const unit = KINDS[v.kind].includes(v.unit) ? v.unit : KINDS[v.kind][0]; const on = await target(); if (!on) return t('logbook.form.err.building'); const out = options.addAll ? await options.addAll(steps(s.read, s.list || [], on, Object.assign({}, v, { unit }))) : null;
            if (!out || out.refused) return out ? opForm.said(out.refused.error) : t('logbook.waste.err.steps'); s.open = false; render(); overlays.toast.show(t('logbook.consumption.added'), { kind: 'ok' }); return '';
          } });
      }
      /** A bar a month, the last five years of them. @param {any} x a series with months */
      function monthsOf(x) {
        const at = (/** @type {string} */ m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1; const by = new Map(x.months.map((v) => [at(v.month), v.value])); const last = at(x.months[x.months.length - 1].month); const first = Math.max(at(x.months[0].month), last - 59);
        return Array.from({ length: last - first + 1 }, (_x, i) => { const n = first + i; return { year: `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`, value: by.has(n) ? by.get(n) : null }; });
      }
      /** A bar a year or a month; one without a value has none. @param {any} x a series */
      function specOf(x) {
        const { kindText, kindOrigin, unitText } = words(); const monthly = x.months.length > 0; const by = new Map(x.values.map((v) => [v.year, v.value])); const first = monthly ? 0 : x.values[0].year; const last = monthly ? 0 : x.values[x.values.length - 1].year;
        const list = monthly ? monthsOf(x) : Array.from({ length: Math.min(200, last - first + 1) }, (_x, i) => { const year = last - i; const v = by.get(year); return { year: String(year), value: v === undefined ? null : v }; }).reverse(); const values = list.map((v) => Object.assign(v, { said: v.value === null ? t('logbook.consumption.novalue') : `${i18n.formatNumber(v.value)} ${unitText(x.unit)}` }));
        return { $schema: 'https://vega.github.io/schema/vega-lite/v6.json', width: 'container', height: 130, data: { values }, title: { text: kindOrigin(x.kind, x.origin), fontSize: 13, offset: 6 }, mark: { type: 'bar' },
          encoding: { x: { field: 'year', type: 'ordinal', /* A year without a value keeps its place. */ scale: { domain: values.map((v) => v.year) }, axis: { title: null, labelAngle: 0, labelOverlap: true } }, y: { field: 'value', type: 'quantitative', axis: { title: unitText(x.unit), format: ',~r', tickCount: 4, minExtent: 56 } }, tooltip: [{ field: 'year', type: 'nominal', title: t('logbook.consumption.col.' + (monthly ? 'month' : 'year')) }, { field: 'said', type: 'nominal', title: kindText(x.kind) }] } };
      }
      async function draw(/** @type {Array<[any, HTMLElement]>} */ places) {
        const my = ++drawing; placed = places; for (const x of drawn) x.finalize(); drawn = [];
        // Vega writes the chart's description over the place's own words, and takes them away without one.
        try { const vega = await D.ensure(['draw'], () => D.require('viz/vega-render')); for (const [x, at] of places) { if (my !== drawing || s.gone || !at.isConnected) return; const one = await vega.embed(at, Object.assign({ description: at.getAttribute('aria-label') || undefined }, specOf(x)), { transparent: true }); if (my !== drawing || s.gone) { one.finalize(); return; } drawn.push(one); at.setAttribute('data-drawn', ''); } }
        catch (err) { D.log('log-consumption', err); for (const [, at] of places) at.textContent = t('cashflow.nochart'); }
      }
      /** Measured against simulated where the model has both (P-3339, analysis/energy-difference): a year a row, and the months under them. */
      function differences() {
        const { kindText, leftText, aloneText } = words(); const signed = (/** @type {number|null} */ v) => (v === null ? '–' : (v > 0 ? '+' : '') + i18n.formatNumber(v));
        const table = (/** @type {'year'|'month'} */ by, /** @type {any[]} */ rows) => h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', ['data-log-difference-' + by]: String(rows.length) }, h('thead', null, h('tr', null, ['logbook.consumption.col.' + by, 'logbook.difference.measured', 'logbook.difference.simulated', 'logbook.difference.kwh', 'logbook.difference.percent'].map((k) => h('th', { scope: 'col', text: t(k) })))),
          h('tbody', null, rows.map((r) => h('tr', null, h('th', { scope: 'row', text: String(r[by]) }), [i18n.formatNumber(r.measured), i18n.formatNumber(r.simulated), signed(r.difference), signed(r.percent)].map((text) => h('td', { text })))))));
        return D.require('analysis/energy-difference').compare(s.list || []).map((/** @type {any} */ x) => h('div', { class: 'dm-stack-xs', 'data-log-difference': x.kind }, h('strong', { class: 'dm-small', text: t('logbook.difference.title', { kind: kindText(x.kind), name: x.name }) }),
          x.years.length ? [table('year', x.years), x.years.map(leftText).filter(Boolean).map((/** @type {string} */ text) => h('p', { class: 'dm-help dm-small', 'data-log-difference-left': '', text })), h('p', { class: 'dm-help dm-small', text: t('logbook.difference.help') })] : null,
          x.months.length ? h('details', { class: 'dm-more' }, h('summary', { text: t('logbook.difference.months') }), table('month', x.months)) : null,
          x.alone.length ? h('p', { class: 'dm-help dm-small', 'data-log-difference-alone': '', text: aloneText(x.alone) }) : null));
      }
      function render() {
        if (s.gone) return; if (form) form.destroy(); form = null; if (!s.read) { replace(el); return; }
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', 'data-log-consumption-error': '', text: s.error })); return; } if (!s.list) { replace(el, h('dm-progress', { indeterminate: true, label: t('logbook.consumption.loading') })); return; }
        const { rowsOf, kindText, kindOrigin, unitText, inKwh } = words(); const places = /** @type {Array<[any, HTMLElement]>} */ ([]); if (s.open && can()) form = addForm(); const waits = (options.ops ? options.ops() : []).some((op) => op.tool === 'set_performance_history');
        /** What the values are of, said once for those that follow on each other. */ const ofWhat = (/** @type {any} */ x) => x.on.map((/** @type {any} */ o) => o.name).filter(Boolean).join(', ') || x.name;
        const historyEl = (/** @type {any} */ x, /** @type {number} */ i) => h('div', { class: 'dm-stack-xs', 'data-log-consumption-history': x.guid }, i && s.list && ofWhat(s.list[i - 1]) === ofWhat(x) ? null : h('strong', { class: 'dm-small', text: ofWhat(x) }),
          x.series.map(inKwh).map((one) => { if (!one.values.length && !one.months.length) return h('p', { class: 'dm-help dm-small', 'data-log-consumption-finer': '', text: t('logbook.consumption.finer', { kind: kindText(one.kind) }) }); const at = h('div', { role: 'img', 'aria-label': `${kindOrigin(one.kind, one.origin)}: ${rowsOf([Object.assign({}, x, { series: [one] })], one.months.length ? 'months' : 'values').map((r) => `${r.year} ${i18n.formatNumber(r.value)} ${unitText(r.unit)}`).join(', ')}`, 'data-log-consumption-chart': one.kind }); places.push([one, at]); return at; }),
          x.sources.length ? h('p', { class: 'dm-small' }, t('logbook.consumption.from') + ' ', x.sources.flatMap((d, i) => [i ? ', ' : '', /^https?:\/\//i.test(d.location) ? h('a', { href: d.location, target: '_blank', rel: 'noopener noreferrer', text: d.name || d.location }) : h('span', { text: d.name || d.identification || d.location })])) : null);
        replace(el, s.list.length ? s.list.map(historyEl) : h('p', { class: 'dm-help dm-small', 'data-log-consumption-none': '', text: t('logbook.consumption.none') }), differences(), waits ? h('p', { class: 'dm-help dm-small', 'data-log-consumption-waiting': '', text: t('logbook.consumption.waiting') }) : null,
          form ? h('p', { class: 'dm-help dm-small', text: t('logbook.consumption.on') }) : null, form ? form.el : null,
          can() ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(s.open ? 'common.cancel' : 'logbook.consumption.add'), icon: s.open ? 'x' : 'plus', size: 'sm', title: t(s.open ? 'logbook.upkeep.cancel.tip' : 'logbook.consumption.add.tip'), 'data-log-consumption-add': '', onClick: () => { s.open = !s.open; render(); } })) : null);
        void draw(places);
      }
      // Only the charts are drawn anew, so that what is being written stays.
      const offTheme = D.require('ui/theme').onChange(() => { if (!s.gone && placed.length) void draw(placed); });
      return { el, state: s, show, render, form: () => form, destroy: () => { s.gone = true; offTheme(); turn++; drawing++; for (const x of drawn) x.finalize(); if (form) form.destroy(); } };
    }
    return { id: 'consumption', title: 'logbook.consumption.title', create };
  });
})();
