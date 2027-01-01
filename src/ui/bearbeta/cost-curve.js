// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kostnad över tid in Tidplan and Kostnader (P-694): what the work costs each week and added up (data/model-cashflow), as two charts
 * over the same weeks in the app's Vega style, with a table, a CSV file and a dataset, and what could not be placed in time said with
 * its sum. It takes the strip's place under its head while it is open, and writes nothing in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/cost-curve', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-schedule', 'data/model-costs', 'data/model-cashflow', 'data/datasets', 'platform/files', 'data/log-events'], (base, basic, overlays, schedule, costs, cashflow, datasets, files, logEvents) => {
    const { h, t, i18n, replace } = base;
    /** The most names given of the tasks and items told. */
    const NAMES = 12;
    /** One of the two charts: bars per week, or a line of the sum. The weeks are drawn in UTC, as they are counted. @param {any[]} weeks @param {'cost'|'sum'} what @param {string} currency */
    function specOf(weeks, what, currency) {
      const money = (v) => (i18n.formatNumber(Math.round(v)) + ' ' + currency).trim();
      const values = weeks.map((w) => ({ from: schedule.textOf(w.monday), to: schedule.textOf(w.monday + 7), value: w[what], week: w.week, cost: money(w.cost), sum: money(w.sum) }));
      const x = { field: what === 'cost' ? 'from' : 'to', type: 'temporal', scale: { type: 'utc', domain: [schedule.textOf(weeks[0].monday), schedule.textOf(weeks[weeks.length - 1].monday + 7)] }, axis: schedule.weekAxis(weeks) };
      return {
        $schema: 'https://vega.github.io/schema/vega-lite/v6.json', width: 'container', height: 130, data: { values }, title: { text: t('cashflow.chart.' + what), fontSize: 13, offset: 6 },
        mark: what === 'cost' ? { type: 'bar', binSpacing: 1 } : { type: 'line', interpolate: 'linear', point: weeks.length <= 60 },
        encoding: Object.assign({ x, y: { field: 'value', type: 'quantitative', axis: { title: currency || null, format: '~s', tickCount: 4, minExtent: 56 } },
          tooltip: [['week', 'cashflow.col.vecka'], ['cost', 'cashflow.col.kostnad'], ['sum', 'cashflow.col.ackumulerat']].map(([field, key]) => ({ field, type: 'nominal', title: t(key) })) }, what === 'cost' ? { x2: { field: 'to' }, y2: { datum: 0 } } : {}),
      };
    }

    /**
     * @param {{bytes: () => Promise<Uint8Array|null>, schedule?: number, cost?: number, name: () => string, folder?: () => string, leadTo?: (made: any) => {label: string, onClick: () => void}, mark?: (ids: number[]) => void}} o
     *   bytes: the file shown; schedule, cost: the schedule and the cost schedule shown in the strip, when it is theirs; mark: elements marked in the view
     */
    function create(o) {
      const s = { gone: false, weeks: false, loading: true, error: '', plan: /** @type {any} */ (null), money: /** @type {any} */ (null), cals: /** @type {any[]} */ ([]), schedule: 0, cost: 0, got: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-cost-curve': '' });
      let turn = 0; let drawing = 0; let drawn = /** @type {any[]} */ ([]);
      const finalize = () => { for (const x of drawn) x.finalize(); drawn = []; };
      const number = (v) => i18n.formatNumber(Math.round(v));
      const money = (v) => (number(v) + ' ' + ((s.money && s.money.currency) || '')).trim();
      const namesOf = (list) => list.slice(0, NAMES).map(schedule.labelOf).join(', ') + (list.length > NAMES ? ' …' : '');

      async function load() {
        const my = ++turn; s.loading = true; s.error = ''; render();
        try {
          const file = await o.bytes();
          if (!file) throw new Error(t('model.structure.nofile'));
          const plan = await schedule.load(file); const got = await costs.load(file); const cals = (await D.require('data/work-calendars').load(file)).calendars;
          if (my !== turn || s.gone) return;
          s.plan = plan; s.money = got; s.cals = cals;
          const pick = (list, want) => (list.some((x) => x.id === want) ? want : (list.find((x) => !logEvents.isDiary(x)) || list[0] || { id: 0 }).id);
          s.schedule = pick(plan.schedules, s.schedule || o.schedule); s.cost = pick(got.schedules, s.cost || o.cost);
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); }
        s.loading = false; count();
      }
      function count() { s.got = s.plan && s.money && s.plan.schedules.length && s.money.schedules.length ? cashflow.curve(s.plan, s.schedule, s.money, s.cost, s.cals) : null; render(); }
      const tableNow = () => cashflow.tableOf(s.got, s.money.currency, t);
      const title = () => t('cashflow.name', { name: o.name() });
      async function csv() {
        const { columns, rows } = tableNow(); const blob = await D.require('io/export').tableBlob(columns.map((c) => ({ name: c.label, type: c.type })), rows, 'csv', { bom: true, decimal: i18n.language() === 'en' ? 'point' : 'comma' });
        files.download(blob, files.safeName(title(), 'csv'));
        return blob;
      }
      async function table() {
        const { columns, rows } = tableNow();
        const meta = await datasets.create({ name: title(), columns, rows, source: { kind: 'derived', tool: 'model:cashflow', read: o.origin ? o.origin() : [] }, folder: o.folder ? o.folder() : '' });
        overlays.toast.show(t('schedule4d.table.made', { name: meta.name }), { kind: 'ok', action: o.leadTo ? o.leadTo(meta) : undefined });
        return meta;
      }
      async function draw(places) {
        const my = drawing;
        try {
          const render4 = await D.ensure(['draw'], () => D.require('viz/vega-render'));
          for (const [what, place] of places) {
            if (my !== drawing || s.gone || !place.isConnected) return;
            const one = await render4.embed(place, specOf(s.got.weeks, what, s.money.currency), { transparent: true });
            if (my !== drawing || s.gone || !place.isConnected) { one.finalize(); return; }
            drawn.push(one); place.setAttribute('data-drawn', '');
          }
        } catch (err) { D.log('cost-curve', err); for (const [, place] of places) place.textContent = t('cashflow.nochart'); }
      }
      /** What the curve leaves out, each with its sum or its number, and a way to it. */
      function told() {
        const g = s.got; const out = [];
        const mark = (ids, key) => (o.mark && ids.length ? basic.button({ label: t('cashflow.mark'), icon: 'mouse-pointer-2', size: 'sm', variant: 'ghost', title: t('cashflow.mark.tip'), 'data-cashflow-mark': key, onClick: () => /** @type {any} */ (o.mark)(ids) }) : null);
        const line = (key, text, ids) => out.push(h('li', { 'data-cashflow-left': key }, h('span', { text }), mark(ids || [], key)));
        if (g.untimed.elements.length) line('untimed', t('cashflow.left.untimed', { n: g.untimed.elements.length, cost: money(g.untimed.cost) }), g.untimed.elements);
        if (g.loose.items.length) line('loose', t('cashflow.left.loose', { n: g.loose.items.length, cost: money(g.loose.cost), names: namesOf(g.loose.items) }));
        if (g.unknown.length) line('unknown', t('cashflow.left.unknown', { n: g.unknown.length, names: namesOf(g.unknown) }));
        if (g.uncosted.elements.length) line('uncosted', t('cashflow.left.uncosted', { n: g.uncosted.elements.length }), g.uncosted.elements);
        if (g.uncosted.tasks.length) line('tasks', t('cashflow.left.tasks', { n: g.uncosted.tasks.length, names: namesOf(g.uncosted.tasks) }));
        return out.length ? h('ul', { class: 'dm-help dm-small', 'data-cashflow-told': String(out.length) }, out) : null;
      }
      function render() {
        if (s.gone) return;
        drawing++; finalize();
        if (s.loading) { replace(el, h('dm-progress', { indeterminate: true, label: t('cashflow.loading') })); return; }
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error })); return; }
        if (!s.got) { replace(el, h('dm-empty-state', { icon: 'chart-line', heading: t('cashflow.none'), text: t(s.plan.schedules.length ? 'cashflow.none.cost' : s.money.schedules.length ? 'cashflow.none.schedule' : 'cashflow.none.both'), 'data-cashflow-none': '' })); return; }
        const g = s.got; const has = g.weeks.length > 0 && !g.long;
        const choose = (key, list, value, set) => (list.length > 1 ? basic.select(t('cashflow.' + key), list.map((x) => ({ value: String(x.id), label: x.name || t('schedule4d.unnamed') })), String(value), (v) => { set(Number(v)); count(); }, { inline: '', title: t('cashflow.' + key + '.tip'), 'data-cashflow-choose': key }) : null);
        const places = /** @type {Array<['cost'|'sum', HTMLElement]>} */ (has ? [['cost', h('div', { class: 'dm-cost-chart', role: 'img', 'aria-label': t('cashflow.chart.cost'), 'data-cashflow-chart': 'cost' })], ['sum', h('div', { class: 'dm-cost-chart', role: 'img', 'aria-label': t('cashflow.chart.sum'), 'data-cashflow-chart': 'sum' })]] : []);
        const num = { class: 'dm-num' };
        replace(el, h('div', { class: 'dm-row-wrap' }, choose('schedule', s.plan.schedules, s.schedule, (v) => { s.schedule = v; }), choose('cost', s.money.schedules, s.cost, (v) => { s.cost = v; }),
          h('span', { class: 'dm-small', role: 'status', 'data-cashflow-timed': String(Math.round(g.timed)), text: t('cashflow.timed', { timed: money(g.timed), total: money(g.total) }) }),
          has ? [basic.button({ label: t('cashflow.csv'), icon: 'download', size: 'sm', variant: 'ghost', title: t('cashflow.csv.tip'), 'data-cashflow-csv': '', onClick: () => { void csv(); } }),
            basic.button({ label: t('schedule4d.table'), icon: 'table', size: 'sm', variant: 'ghost', title: t('cashflow.table.tip'), 'data-cashflow-table': '', onClick: () => { table().catch((err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' })); } })] : null),
        told(), has ? null : h('p', { class: 'dm-help dm-small', 'data-cashflow-empty': '', text: t(g.long ? 'cashflow.long' : 'cashflow.empty') }), places.map((x) => x[1]),
        has ? h('details', { class: 'dm-more', open: s.weeks ? true : null, ontoggle: (/** @type {any} */ ev) => { s.weeks = ev.target.open; } }, h('summary', { class: 'dm-small', text: t('cashflow.weeks', { n: g.weeks.length }) }),
          h('table', { class: 'dm-columns-table dm-costs', 'data-cashflow-weeks': String(g.weeks.length) }, h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('cashflow.col.vecka') }), h('th', Object.assign({ scope: 'col', text: t('cashflow.col.kostnad') }, num)), h('th', Object.assign({ scope: 'col', text: t('cashflow.col.ackumulerat') }, num)))),
            h('tbody', null, g.weeks.map((w) => h('tr', null, h('td', { text: w.week }), h('td', Object.assign({ text: number(w.cost) }, num)), h('td', Object.assign({ text: number(w.sum) }, num))))))) : null,
        h('p', { class: 'dm-help dm-small', text: t('cashflow.how') }));
        if (places.length) void draw(places);
      }
      const offTheme = D.require('ui/theme').onChange(() => { if (!s.loading && s.got) render(); });
      const ready = load();
      return { el, state: s, ready, csv, table, refresh: load, destroy: () => { s.gone = true; turn++; offTheme(); finalize(); el.remove(); } };
    }
    return { create, specOf };
  });
})();
