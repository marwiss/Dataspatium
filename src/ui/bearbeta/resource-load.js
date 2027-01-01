// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Resursernas belastning in Tidplan (P-823): how many of each trade, machine and crew the tasks need at the same time, against how many
 * there are (data/resource-load), as a list with those that are not enough first, a chart of the chosen one's weeks in the app's Vega
 * style, its weeks in a table, and all of it as a CSV file or a dataset. It takes the strip's place under its head while it is open, and
 * writes nothing in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/resource-load', ['ui/base', 'ui/basic', 'ui/overlays', 'data/model-schedule', 'data/resource-load', 'data/datasets', 'platform/files', 'viz/theme', 'data/log-events'], (base, basic, overlays, schedule, resload, datasets, files, theme, logEvents) => {
    const { h, t, i18n, replace } = base;
    /** The most names given of what is told, and the most tasks to go to. */
    const NAMES = 12;
    const say = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
    /** The chosen resource's weeks as bars, those over what there is in the colour of an error, and a line at what there is. @param {any} x a load */
    function specOf(x) {
      const values = x.weeks.map((w) => ({ from: schedule.textOf(w.monday), to: schedule.textOf(w.monday + 7), value: w.most, week: w.week, need: say(w.most), over: x.available !== null && w.most > x.available + 1e-9 }));
      const last = x.weeks[x.weeks.length - 1]; const color = theme.tokens().error;
      const bars = { mark: { type: 'bar', binSpacing: 1 }, encoding: Object.assign({
        x: { field: 'from', type: 'temporal', scale: { type: 'utc', domain: [schedule.textOf(x.weeks[0].monday), schedule.textOf(last.monday + 7)] }, axis: schedule.weekAxis(x.weeks) }, x2: { field: 'to' },
        y: { field: 'value', type: 'quantitative', axis: { title: null, tickCount: 4, tickMinStep: 1, minExtent: 40 } }, y2: { datum: 0 },
        tooltip: [['week', 'resload.col.vecka'], ['need', 'resload.col.behov']].map(([field, key]) => ({ field, type: 'nominal', title: t(key) })) }, color ? { color: { condition: { test: 'datum.over', value: color }, value: theme.tokens().palette[0] } } : {}) };
      const line = { data: { values: [{ available: x.available }] }, mark: { type: 'rule', strokeDash: [6, 4], strokeWidth: 2, color: theme.tokens().text }, encoding: { y: { field: 'available', type: 'quantitative' } } };
      return { $schema: 'https://vega.github.io/schema/vega-lite/v6.json', width: 'container', height: 130, data: { values }, title: { text: t('resload.chart', { name: x.name }), fontSize: 13, offset: 6 }, layer: x.available === null ? [bars] : [bars, line] };
    }

    /**
     * @param {{bytes: () => Promise<Uint8Array|null>, schedule?: number, name: () => string, folder?: () => string, leadTo?: (made: any) => {label: string, onClick: () => void}, pick?: (id: number) => void}} o
     *   bytes: the file shown; schedule: the schedule shown in the strip; pick: a task shown there
     */
    function create(o) {
      const s = { gone: false, weeks: false, loading: true, error: '', read: /** @type {any} */ (null), schedule: 0, chosen: '', got: /** @type {any} */ (null) };
      const el = h('div', { class: 'dm-stack-xs', 'data-resload': '' });
      let turn = 0; let drawing = 0; let drawn = /** @type {any} */ (null);
      const finalize = () => { if (drawn) drawn.finalize(); drawn = null; };
      const nameOf = schedule.labelOf;
      const namesOf = (list) => list.slice(0, NAMES).map(nameOf).join(', ') + (list.length > NAMES ? ' …' : '');
      async function load() {
        const my = ++turn; s.loading = true; s.error = ''; render();
        try {
          const file = await o.bytes();
          if (!file) throw new Error(t('model.structure.nofile'));
          const read = await resload.load(file);
          if (my !== turn || s.gone) return;
          const list = read.plan.schedules; const want = s.schedule || o.schedule || 0;
          s.read = read; s.schedule = list.some((x) => x.id === want) ? want : (list.find((x) => !logEvents.isDiary(x)) || list[0] || { id: 0 }).id;
        } catch (err) { if (my !== turn || s.gone) return; s.error = String((err && err.message) || err); }
        s.loading = false; count();
      }
      function count() {
        s.got = s.read && s.read.plan.schedules.length ? resload.loadsOf(s.read.plan, s.schedule, s.read.res, s.read.cals) : null;
        if (s.got && !s.got.loads.some((x) => x.id === s.chosen)) s.chosen = s.got.loads.length ? s.got.loads[0].id : '';
        render();
      }
      const title = () => t('resload.name', { name: o.name() });
      async function csv() {
        const { columns, rows } = resload.tableOf(s.got, t); const blob = await D.require('io/export').tableBlob(columns.map((c) => ({ name: c.label, type: c.type })), rows, 'csv', { bom: true, decimal: i18n.language() === 'en' ? 'point' : 'comma' });
        files.download(blob, files.safeName(title(), 'csv'));
        return blob;
      }
      async function table() {
        const { columns, rows } = resload.tableOf(s.got, t);
        const meta = await datasets.create({ name: title(), columns, rows, source: { kind: 'derived', tool: 'model:resourceload', read: o.origin ? o.origin() : [] }, folder: o.folder ? o.folder() : '' });
        overlays.toast.show(t('schedule4d.table.made', { name: meta.name }), { kind: 'ok', action: o.leadTo ? o.leadTo(meta) : undefined });
        return meta;
      }
      async function draw(place, x) {
        const my = drawing;
        try {
          const vega = await D.ensure(['draw'], () => D.require('viz/vega-render'));
          if (my !== drawing || s.gone || !place.isConnected) return;
          const one = await vega.embed(place, specOf(x), { transparent: true });
          if (my !== drawing || s.gone || !place.isConnected) { one.finalize(); return; }
          drawn = one; place.setAttribute('data-drawn', '');
        } catch (err) { D.log('resource-load', err); place.textContent = t('resload.nochart'); }
      }
      function choose(id) { s.chosen = id; render(); }
      /** What a resource lacks, with the tasks that ask for more than there is, each a way to it. @param {any} x */
      function lack(x) {
        const out = [];
        if (x.over.days) {
          const [before, after] = t('resload.over', { day: schedule.textOf(x.over.first), most: say(x.most), available: say(x.available), tasks: '\u0000' }).split('\u0000');
          const list = x.over.tasks.slice(0, NAMES).flatMap((k, i) => [i ? ', ' : '', o.pick ? h('button', { type: 'button', class: 'dm-link', 'data-resload-task': String(k.id), 'data-tip': t('resload.task.tip'), text: nameOf(k), onClick: () => /** @type {any} */ (o.pick)(k.id) }) : nameOf(k)]);
          out.push(h('p', { class: 'dm-warn dm-small', 'data-resload-over': String(x.over.days) }, before, list, x.over.tasks.length > NAMES ? ' …' : '', after));
        }
        if (resload.short(x)) out.push(h('p', { class: 'dm-warn dm-small', 'data-resload-short': '', text: t('resload.short', { work: say(x.work), room: say(x.room) }) }));
        if (x.available === null) out.push(h('p', { class: 'dm-help dm-small', text: t('resload.unsaid') }));
        if (x.pool) out.push(h('p', { class: 'dm-help dm-small', text: t('resload.pool') }));
        return out;
      }
      function told() {
        const g = s.got; const line = (key, list, more) => (list.length ? h('li', { 'data-resload-left': key, text: t('resload.left.' + key, Object.assign({ n: list.length }, more)) }) : null);
        const out = [line('untimed', g.untimed, { names: namesOf(g.untimed) }), line('idle', g.idle, { names: namesOf(g.idle) }), g.unclear.length ? h('li', { 'data-resload-left': 'unclear', text: t('resload.left.unclear', { names: g.unclear.join(', ') }) }) : null].filter(Boolean);
        return out.length ? h('ul', { class: 'dm-help dm-small' }, out) : null;
      }
      function render() {
        if (s.gone) return;
        drawing++; finalize();
        if (s.loading) { replace(el, h('dm-progress', { indeterminate: true, label: t('resload.loading') })); return; }
        if (s.error) { replace(el, h('p', { class: 'dm-error dm-small', role: 'alert', text: s.error })); return; }
        const list = s.read.plan.schedules; const g = s.got;
        const which = list.length > 1 ? basic.select(t('resload.schedule'), list.map((x) => ({ value: String(x.id), label: x.name || t('schedule4d.unnamed') })), String(s.schedule), (v) => { s.schedule = Number(v); count(); }, { inline: '', title: t('resload.schedule.tip'), 'data-resload-schedule': '' }) : null;
        if (!g || !g.loads.length) {
          const why = !g ? 'schedule' : g.long ? '' : s.read.res.resources.some((r) => resload.KINDS.includes(r.kind)) ? 'work' : 'resource';
          replace(el, which ? h('div', { class: 'dm-row-wrap' }, which) : null, h('dm-empty-state', { icon: 'chart-column', heading: t('resload.none'), text: t(why ? 'resload.none.' + why : 'resload.long'), 'data-resload-none': why || 'long' }), g ? told() : null); return;
        }
        const x = g.loads.find((y) => y.id === s.chosen); const over = g.loads.filter((y) => y.over.days || resload.short(y)).length; const num = { class: 'dm-num' };
        const place = h('div', { class: 'dm-cost-chart', role: 'img', 'aria-label': t('resload.chart', { name: x.name }), 'data-resload-chart': '' });
        const head = (key, more) => h('th', Object.assign({ scope: 'col', text: t('resload.col.' + key) }, more));
        replace(el, h('div', { class: 'dm-row-wrap' }, which,
          h('span', { class: over ? 'dm-warn dm-small' : 'dm-small', role: 'status', 'data-resload-status': String(over), text: over ? t('resload.status.over', { n: over }) : t(g.loads.some((y) => y.available !== null) ? 'resload.status.fine' : 'resload.status.unsaid') }),
          basic.button({ label: t('cashflow.csv'), icon: 'download', size: 'sm', variant: 'ghost', title: t('resload.csv.tip'), 'data-resload-csv': '', onClick: () => { void csv(); } }),
          basic.button({ label: t('schedule4d.table'), icon: 'table', size: 'sm', variant: 'ghost', title: t('resload.table.tip'), 'data-resload-table': '', onClick: () => { table().catch((err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' })); } })),
        told(),
        h('table', { class: 'dm-columns-table dm-costs', 'data-resload-list': String(g.loads.length) }, h('thead', null, h('tr', null, head('resurs'), head('slag'), head('behov', num), head('finns', num), head('over', num))),
          h('tbody', null, g.loads.map((y) => h('tr', { 'data-resload-row': y.id, 'aria-current': String(y === x) }, h('td', null, h('button', { type: 'button', class: 'dm-link', 'data-tip': t('resload.choose.tip'), 'aria-pressed': String(y === x), text: y.name || t('schedule4d.unnamed'), onClick: () => choose(y.id) })),
            h('td', { text: t('ai.change.resource.kind.' + y.kind) }), h('td', Object.assign({ text: say(y.most) }, num)), h('td', Object.assign({ text: y.available === null ? '–' : say(y.available) }, num)), h('td', Object.assign({ text: y.over.days ? t('resload.over.days', { n: y.over.days }) : '–' }, num)))))),
        lack(x), place,
        h('details', { class: 'dm-more', open: s.weeks ? true : null, ontoggle: (/** @type {any} */ ev) => { s.weeks = ev.target.open; } }, h('summary', { class: 'dm-small', text: t('resload.weeks', { n: x.weeks.length }) }),
          h('table', { class: 'dm-columns-table dm-costs', 'data-resload-weeks': String(x.weeks.length) }, h('thead', null, h('tr', null, head('vecka'), head('behov', num), x.weeks[0].hours === null ? null : head('timmar', num))),
            h('tbody', null, x.weeks.map((w) => h('tr', null, h('td', { text: w.week }), h('td', Object.assign({ text: say(w.most) }, num)), w.hours === null ? null : h('td', Object.assign({ text: say(w.hours) }, num))))))),
        h('p', { class: 'dm-help dm-small', text: t('resload.how') }));
        void draw(place, x);
      }
      const offTheme = D.require('ui/theme').onChange(() => { if (!s.loading && s.got) render(); });
      const ready = load();
      return { el, state: s, ready, csv, table, choose, refresh: load, destroy: () => { s.gone = true; turn++; offTheme(); finalize(); el.remove(); } };
    }
    return { create, specOf };
  });
})();
