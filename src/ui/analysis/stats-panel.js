// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Statistik tab in Analysera: forms for descriptive statistics, crosstabs, correlation, hypothesis tests, regression
 * and clustering. The form writes the code while it is filled in; running it gives tables, key figures, plots and a
 * sentence on what the result says. The code can be taken to the console. Regressions can be kept as models that the
 * recipe step Prediktion applies. The logic lives in analysis/stats and data/models.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/stats-panel', ['ui/base', 'data/datasets', 'analysis/stats', 'data/models', 'ui/analysis/tool-list', 'ui/find-field', 'ui/last-used', 'data/column-names'], (base, datasets, stats, models, toolList, findField, lastUsed, colNames) => {
    const { h, t, i18n, replace } = base;
    const NUMERIC = ['integer', 'number'];
    const TOOLS = stats.TOOLS.concat(['models']);
    const PREVIEW_ROWS = 2000;
    /** How many columns the sentence over a description speaks of; the table has them all. */
    const SAID_COLUMNS = 3;
    /** With more columns than this to choose among, the choice is told in one line and its list opens by Ändra (A5). */
    const FEW_COLUMNS = 6;
    /** Beskrivande is reckoned as soon as it is shown, in the dataset's own engine (A3); with more values than this, only when asked. */
    const AT_ONCE = 3000000;

    /**
     * A plot from a run: R's canvas as it is, Python's SVG (or PNG) as an image from a data: address, as the console shows
     * it. The SVG is never imported into the page, so nothing in it (images, styles, links) loads or runs.
     * @param {{canvas?: HTMLCanvasElement, svg?: string, png?: string, width?: number, height?: number, label?: string}} e a plot entry
     */
    function plotNode(e) {
      if (e.canvas) { e.canvas.classList.add('dm-console-plot'); return e.canvas; }
      if (!e.svg && !e.png) return h('p', { class: 'dm-help', text: t('stats.plot.none') });
      const img = h('img', { class: 'dm-console-plot', alt: e.label || '', width: String(e.width || 672), height: String(e.height || 480) });
      img.src = e.svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(e.svg) : 'data:image/png;base64,' + e.png;
      return img;
    }

    /** @param {any} ctx shell context @param {{rerenderRight?: () => void}} [options] */
    function create(ctx, options = {}) {
      const { ui, store, shell } = ctx;
      const s = { /** The same first tool for every table, and then the one chosen last (A2). */ tool: TOOLS.includes(lastUsed.tools.get('table')) ? lastUsed.tools.get('table') : 'describe', lang: lastUsed.code.get('stats') === 'python' ? 'python' : 'r', params: {}, codeOpen: false, columnsFor: null, /** The lists of columns that stand open, by tool and field. @type {Record<string, boolean>} */ open: {}, content: '', columns: [], result: null, running: false, error: '', /** The latest result of each tool, for the dataset chosen (G66). @type {Record<string, any>} */ kept: {} };
      /** The columns described already, and the description being reckoned. */ let cells = new Map(); let turn = 0; let busy = false; let askRow = /** @type {any} */ (null);
      let fieldsEl = null; let codeEl = null; let resultEl = null; let seq = 0;

      const selected = () => { const st = store.get(); return st.datasets.find((d) => d.id === st.selectedId) || null; };
      /** Whether the dataset holds something else than when its columns were read. A dataset that is closed has not been changed. */
      const changed = (/** @type {any} */ ds) => { const now = datasets.contentMarker(ds.id); return !!now && now !== s.content; };
      const paramsOf = () => { if (!s.params[s.tool]) s.params[s.tool] = {}; return s.params[s.tool]; };

      function center() {
        const ds = selected(); const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('chart-column', 20), t('stats.title'), ' ', ds ? h('dm-badge', { kind: 'accent', text: ds.name }) : null));
        const tabs = toolList.pick('stats');
        tabs.tabs = TOOLS.map((id) => ({ id, label: t('stats.tool.' + id) }));
        tabs.active = s.tool;
        tabs.addEventListener('dm-change', (e) => { s.tool = /** @type {any} */ (e).detail.id; lastUsed.tools.set('table', s.tool); s.result = s.kept[s.tool] || null; s.error = ''; draw(); if (options.rerenderRight) options.rerenderRight(); });
        fieldsEl = h('div', { class: 'dm-stack-sm' });
        codeEl = h('div', { class: 'dm-stack-sm' });
        resultEl = h('div', { class: 'dm-tool-result dm-stats-result dm-stack' });
        draw();
        return { head, body: [tabs, fieldsEl, resultEl, codeEl] };
      }
      async function draw() {
        if (!fieldsEl) return;
        const my = ++seq;
        const ds = selected();
        if (s.tool === 'models') { replace(fieldsEl); replace(codeEl); await drawModels(); return; }
        if (!ds) { replace(fieldsEl, h('p', { class: 'dm-help', text: t('stats.needs') })); replace(codeEl); replace(resultEl); return; }
        if (s.columnsFor !== ds.id || changed(ds)) {
          const columns = await datasets.columns(ds.id); const content = datasets.contentMarker(ds.id);
          const series = (await D.require('data/facets').detect(ds.id).catch(() => [])).find((f) => f.id === 'timeseries' && f.on);
          if (my !== seq || !fieldsEl) return;
          s.two = await twoValued(ds, columns);
          if (my !== seq || !fieldsEl) return;
          // Changed in another mode: its columns are read again and an answer about what was there is let go, while the form stays when the columns are the same.
          const same = s.columnsFor === ds.id && s.columns.map((c) => c.name).join('\n') === columns.map((c) => c.name).join('\n');
          s.columns = columns; s.columnsFor = ds.id; s.content = content; if (!same) { s.params = {}; s.open = {}; } s.kept = {}; s.result = null; cells = new Map(); turn++; busy = false;
          s.series = series ? series.columns[0] : '';
        }
        if (my !== seq || !fieldsEl) return;
        renderFields();
        renderCode();
        renderResult();
      }

      /** The first column with exactly two values, which is what a test of two groups needs. */
      async function twoValued(ds, columns) {
        try {
          const { engine } = await datasets.ensureOpen(ds.id);
          for (const c of columns.filter((x) => !/^(number|date|datetime)$/.test(x.type)).slice(0, 40)) {
            const col = '"' + c.name.replace(/"/g, '""') + '"';
            const res = await engine.exec(`select count(*) from (select distinct ${col} from data where ${col} is not null and ${col} != '' limit 3)`);
            if (res[0] && res[0].values[0][0] === 2) return c.name;
          }
        } catch (_err) { /* the first column that is no number is proposed instead */ }
        return '';
      }

      // ---- the form -------------------------------------------------------------------------------------------
      const numeric = () => s.columns.filter((c) => NUMERIC.includes(c.type));
      /** A column as the table heads it; the code has its own name (A4). @param {string} name @returns {string} */
      const read = (name) => colNames.readerOf(s.columns, selected())(name);
      const optionsOf = (list) => list.map((c) => ({ value: c.name, label: read(c.name) }));
      function select(key, label, opts, fallback) {
        const p = paramsOf();
        const el = /** @type {any} */ (h('dm-select', { label }));
        el.options = opts;
        if (p[key] === undefined) p[key] = fallback !== undefined ? fallback : (opts[0] ? opts[0].value : '');
        el.value = p[key];
        el.addEventListener('change', () => { p[key] = el.value; afterChange(key); });
        return el;
      }
      /** Several columns: one switch each; when there are many, in a list that is opened, with a field to find one and all or none of them. */
      function pick(key, label, list, startAll) {
        const p = paramsOf();
        if (!p[key]) p[key] = startAll ? list.slice(0, 6).map((c) => c.name) : [];
        // Some are left out from the start when there are many: said while not all are chosen (P-3221).
        const count = h('span', { class: 'dm-help dm-small', role: 'status', 'data-stats-picked': '' });
        const many = list.length > FEW_COLUMNS; const names = h('span', { class: 'dm-small', 'data-stats-columns': '' });
        const told = () => {
          count.textContent = many || p[key].length < list.length ? t('stats.picked', { n: p[key].length, all: list.length }) : '';
          names.textContent = p[key].slice(0, 2).map(read).join(', ') + (p[key].length > 2 ? ` +${p[key].length - 2}` : '');
        };
        const boxes = list.map((c) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: read(c.name), 'data-column': c.name }));
          sw.checked = p[key].includes(c.name);
          sw.addEventListener('change', () => { p[key] = list.map((x) => x.name).filter((n) => (n === c.name ? sw.checked : p[key].includes(n))); told(); renderCode(); });
          return sw;
        });
        told();
        const head = h('span', { class: 'dm-label', text: label }); const grid = h('div', { class: 'dm-columns-pick', role: 'group', 'aria-label': label }, boxes);
        if (!many) return h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-row-wrap' }, head, count), grid);
        // Nothing chosen yet is something to choose: the list is open from the start.
        const id = `${s.tool}.${key}`; if (s.open[id] === undefined) s.open[id] = !p[key].length;
        const seen = () => boxes.filter((sw) => !sw.hidden);
        const find = findField.create({ label: t('stats.columns.find'), onFind: (q) => { const w = q.toLocaleLowerCase(); for (const sw of boxes) sw.hidden = !!w && !String(sw.getAttribute('label')).toLocaleLowerCase().includes(w); return seen().length; } });
        /** All those in sight, or none of them. @param {boolean} on */
        const every = (on) => { const which = new Set(seen().map((sw) => { sw.checked = on; return sw.getAttribute('data-column'); })); p[key] = list.map((c) => c.name).filter((n) => (which.has(n) ? on : p[key].includes(n))); told(); renderCode(); };
        const body = h('div', { class: 'dm-stack-sm', 'data-stats-pick': key }, find.el, h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('api.picker.all'), size: 'sm', title: t('stats.columns.all.tip'), 'data-stats-every': 'all', onClick: () => every(true) }), ui.button({ label: t('api.picker.none'), size: 'sm', title: t('stats.columns.none.tip'), 'data-stats-every': 'none', onClick: () => every(false) })), grid);
        const change = ui.button({ label: t('common.edit'), icon: 'pencil', size: 'sm', title: t('stats.columns.edit.tip'), 'data-stats-change': key, onClick: () => { s.open[id] = !s.open[id]; show(); } });
        const show = () => { body.hidden = !s.open[id]; change.setAttribute('aria-expanded', String(s.open[id])); };
        show();
        return h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-row-wrap' }, head, names, count, change), body);
      }
      function input(key, label, type, fallback) {
        const p = paramsOf();
        const el = /** @type {any} */ (h('dm-input', { label, type }));
        if (p[key] === undefined) p[key] = fallback;
        el.value = String(p[key] === undefined ? '' : p[key]);
        el.addEventListener('input', () => { p[key] = type === 'number' ? Number(el.value) : el.value; renderCode(); });
        return el;
      }
      function toggle(key, label, fallback) {
        const p = paramsOf();
        const el = /** @type {any} */ (h('dm-switch', { label }));
        if (p[key] === undefined) p[key] = fallback;
        el.checked = !!p[key];
        el.addEventListener('change', () => { p[key] = el.checked; afterChange(key); });
        return el;
      }
      const afterChange = (key) => { if (key === 'test' || key === 'save' || key === 'tool' || key === 'target') renderFields(); renderCode(); };
      /** The columns that can explain the target: not the target itself, which would explain all of it. */
      const explaining = () => { const p = paramsOf(); if (p.predictors) p.predictors = p.predictors.filter((x) => x !== p.target); return s.columns.filter((c) => c.name !== p.target); };
      /** Two columns that make a table of few cells: text before dates and numbers. */
      const categories = () => { const rank = (c) => (c.type === 'boolean' ? 0 : c.type === 'text' ? 1 : /^date/.test(c.type) ? 2 : 3); return s.columns.slice().sort((a, b) => rank(a) - rank(b)).slice(0, 2).sort((a, b) => s.columns.indexOf(a) - s.columns.indexOf(b)).map((c) => c.name); };
      function renderFields() {
        if (!fieldsEl) return;
        const num = optionsOf(numeric()); const all = optionsOf(s.columns);
        const none = [{ value: '', label: t('op.column.none') }];
        const p = paramsOf();
        const parts = [];
        switch (s.tool) {
          case 'describe':
            parts.push(pick('columns', t('stats.field.columns'), numeric(), true), select('group', t('stats.field.group'), none.concat(all), ''));
            break;
          case 'trend': {
            const periods = all;
            const guess = s.series || (periods[0] && periods[0].value);
            parts.push(h('div', { class: 'dm-row-wrap' }, select('period', t('stats.field.period'), periods, guess), select('value', t('stats.field.value'), num),
              select('fn', t('stats.field.fn'), ['mean', 'sum'].map((x) => ({ value: x, label: t('stats.fn.' + x) })), 'mean')));
            break;
          }
          case 'crosstab':
            parts.push(h('div', { class: 'dm-row-wrap' }, select('row', t('stats.field.row'), all, categories()[0]), select('column', t('stats.field.column'), all, categories()[1] || categories()[0]),
              select('percent', t('stats.field.percent'), ['none', 'row', 'column'].map((x) => ({ value: x, label: t('stats.percent.' + x) })), 'none')));
            break;
          case 'correlation':
            parts.push(pick('columns', t('stats.field.columns'), numeric(), true), select('method', t('stats.field.method'), ['pearson', 'spearman'].map((x) => ({ value: x, label: t('stats.method.' + x) })), 'pearson'));
            break;
          case 'test': {
            const row = [select('test', t('stats.field.test'), stats.TESTS.map((x) => ({ value: x, label: t('stats.test.' + x) })), 't_two'), select('value', t('stats.field.value'), num)];
            if (p.test === 't_one') row.push(input('mu', t('stats.field.mu'), 'number', 0));
            else if (p.test === 't_paired') row.push(select('value2', t('stats.field.value2'), num, num[1] ? num[1].value : (num[0] && num[0].value)));
            else row.push(select('group', t('stats.field.group.required'), all, s.two || (s.columns.find((c) => !NUMERIC.includes(c.type)) || s.columns[0] || {}).name));
            parts.push(h('div', { class: 'dm-row-wrap' }, row));
            parts.push(h('p', { class: 'dm-help dm-small', text: t('stats.test.' + (p.test || 't_two') + '.help') }));
            break;
          }
          case 'regression':
            parts.push(h('div', { class: 'dm-row-wrap' }, select('kind', t('stats.field.kind'), stats.KINDS.map((x) => ({ value: x, label: t('stats.kind.' + x) })), 'linear'), select('target', t('stats.field.target'), all, (numeric()[0] || s.columns[0] || {}).name)),
              pick('predictors', t('stats.field.predictors'), explaining(), false));
            break;
          case 'tree':
            parts.push(h('div', { class: 'dm-row-wrap' }, select('target', t('stats.field.target'), all, (s.columns.find((c) => !NUMERIC.includes(c.type)) || s.columns[0] || {}).name),
              select('kind', t('stats.field.tree.kind'), ['auto', 'class', 'number'].map((x) => ({ value: x, label: t('stats.tree.' + x) })), 'auto'), input('depth', t('stats.field.depth'), 'number', 4)),
              pick('predictors', t('stats.field.predictors'), explaining(), false));
            break;
          case 'cluster':
            parts.push(pick('columns', t('stats.field.columns'), numeric(), true), h('div', { class: 'dm-row-wrap' }, input('k', t('stats.field.k'), 'number', 3), toggle('scale', t('stats.field.scale'), true), toggle('save', t('stats.field.save'), false)));
            if (p.save) parts.push(input('saveName', t('stats.field.savename'), 'text', t('stats.savename.default', { name: selected() ? selected().name : '' })));
            break;
          default: break;
        }
        if (!here()) parts.push(h('div', { class: 'dm-row-end' }, ui.button({ label: t('stats.run'), icon: 'play', variant: 'primary', loading: s.running, title: t('stats.run.hint'), onClick: run })));
        askRow = here() ? h('div', { class: 'dm-row-end' }, ui.button({ label: t('stats.run'), icon: 'play', variant: 'primary', title: t('stats.describe.run.hint'), onClick: run })) : null; if (askRow) parts.push(askRow);
        replace(fieldsEl, ...parts); askState();
      }
      /** The tool that needs neither R nor Python: its answer comes by itself. */
      const here = () => s.tool === 'describe';
      /** So large a table that its description waits for Kör. */
      const tooMany = () => { const ds = selected(); return !!ds && (ds.rowCount || 0) * Math.max(1, (paramsOf().columns || []).length) > AT_ONCE; };
      /** Kör for a description, there only when it does not come by itself. */
      function askState() { if (!askRow) return; askRow.hidden = !tooMany(); askRow.firstElementChild.toggleAttribute('loading', busy); }
      /** R or Python, one choice for all tools, kept to the next time: with the code, since the answers are the same (A6). */
      function langSelect() {
        const el = /** @type {any} */ (h('dm-select', { label: t('stats.field.lang'), 'data-stats-lang': '' })); el.options = [{ value: 'r', label: 'R' }, { value: 'python', label: 'Python' }]; el.value = s.lang;
        el.addEventListener('change', () => { s.lang = el.value; lastUsed.code.set('stats', s.lang); renderCode(); });
        return el;
      }
      function renderCode() {
        if (!codeEl) return;
        staleNote(); askState();
        const ds = selected();
        if (here() && !tooMany()) void describe();
        const onLang = !!document.activeElement && !!document.activeElement.closest('[data-stats-lang]') && codeEl.contains(document.activeElement);
        let text = '';
        try { text = stats.code(s.tool, paramsOf(), ds, s.lang); } catch (_err) { replace(codeEl, h('p', { class: 'dm-help dm-small', text: t('stats.code.waiting') })); return; }
        const editor = /** @type {any} */ (h('dm-code', { language: s.lang === 'python' ? 'python' : 'r', readonly: '', class: 'dm-stats-code' }));
        // The answer comes first (P-2394): the code stands folded under it, and one who has opened it keeps it open.
        replace(codeEl, h('details', { class: 'dm-more', 'data-stats-code': '', open: s.codeOpen, ontoggle: (e) => { s.codeOpen = e.target.open; if (s.codeOpen) editor.refresh(); } },
          h('summary', { text: t('stats.code', { lang: s.lang === 'python' ? 'Python' : 'R' }) }), here() ? h('p', { class: 'dm-help dm-small', text: t('stats.describe.code') }) : null, h('div', { class: 'dm-row' }, langSelect()), editor,
          h('div', { class: 'dm-row' }, ui.button({ label: t('stats.code.open'), icon: 'terminal', size: 'sm', title: t('stats.code.open.hint'), onClick: () => { store.set({ pendingCode: { lang: s.lang, code: text } }); } }))));
        if (onLang) { const el = /** @type {any} */ (codeEl.querySelector('[data-stats-lang] select')); if (el) el.focus(); }
        requestAnimationFrame(() => { if (editor.isConnected) editor.value = text; else editor.value = text; });
      }

      // ---- running --------------------------------------------------------------------------------------------
      async function run() {
        const ds = selected();
        if (!ds || s.running) return;
        if (here()) { await describe(true); return; }
        s.running = true; s.error = ''; s.result = null;
        const tool = s.tool; const content = s.content; const all = numeric().length;
        renderFields();
        replace(resultEl, h('dm-progress', { indeterminate: true, label: t('stats.running', { lang: s.lang === 'python' ? 'Python' : 'R' }) }));
        try {
          const params = JSON.parse(JSON.stringify(paramsOf()));
          const out = await stats.run(tool, params, ds, s.lang);
          const got = Object.assign(out, { tool, params, all, datasetName: ds.name, datasetId: ds.id });
          // Another tool may be open by now: each result belongs to the tool that made it.
          if (s.columnsFor === ds.id && s.content === content && !changed(ds)) s.kept[tool] = got;
          s.result = s.kept[s.tool] || null;
          for (const meta of out.datasets) announce(meta);
        } catch (err) {
          const said = String((err && err.message) || err); if (s.tool === tool && s.columnsFor === ds.id) s.error = said;
          shell.log(said, 'error');
        }
        s.running = false;
        // Another tool opened meanwhile: its button and its own latest result are drawn too.
        if (!fieldsEl || s.tool === 'models') return;
        renderFields();
        renderResult();
      }
      /** Beskrivande, reckoned in the dataset's own engine and shown at once: the last choice is the one answered. @param {boolean} [anew] asked for with Kör */
      async function describe(anew = false) {
        const ds = selected(); if (!ds) return; const params = JSON.parse(JSON.stringify(paramsOf())); const content = s.content; const all = numeric().length;
        const has = s.kept.describe; if (!anew && has && JSON.stringify(has.params) === JSON.stringify(params)) { if (!busy) { has.code = codeNow(params, ds) || has.code; has.lang = s.lang; return; } }
        const my = ++turn; const still = () => my === turn && s.columnsFor === ds.id && s.content === content; const show = () => { if (here() && fieldsEl) { s.result = s.kept.describe || null; renderResult(); } };
        if (!(params.columns || []).length) { busy = false; delete s.kept.describe; s.error = ''; show(); return; }
        busy = true; askState(); if (here() && !has) renderResult();
        try {
          const out = await stats.describeHere(params, ds, s.lang, { keep: cells, still }); if (!out || !still()) return;
          busy = false; if (changed(ds)) return; const got = Object.assign(out, { tool: 'describe', params, all, datasetName: ds.name, datasetId: ds.id });
          s.kept.describe = got; if (here()) s.error = ''; askState(); show();
          if (params.columns.length === 1) { const plot = await histogram(ds, params).catch((err) => { D.log('stats', err); return null; }); if (plot && still() && s.kept.describe === got) { got.plots = [plot]; show(); } }
        } catch (err) { if (!still()) return; busy = false; const said = String((err && err.message) || err); shell.log(said, 'error'); if (here() && fieldsEl) { s.error = said; renderResult(); } askState(); }
      }
      const codeNow = (/** @type {any} */ params, /** @type {any} */ ds) => { try { return stats.code('describe', params, ds, s.lang); } catch (_err) { return ''; } };
      /** How the values of one column are spread, drawn as Visualisera draws it. @param {any} ds @param {any} p */
      async function histogram(ds, p) {
        const v = await D.ensure(['visualisera'], () => ({ charts: D.require('viz/charts'), builder: D.require('viz/vega-builder'), render: D.require('viz/render') })); const column = (/** @type {string} */ name) => s.columns.find((c) => c.name === name);
        const chart = v.charts.create('vega', ds, p.columns[0]); const state = v.builder.defaultState('histogram', s.columns); state.x = v.builder.channel(column(p.columns[0]), { bin: true }); state.color = p.group ? v.builder.channel(column(p.group)) : null; chart.vega.type = 'histogram'; chart.vega.state = state;
        const svg = await (await v.render.toBlob(chart, 'svg', { width: 672, look: 'screen', credit: false })).text(); const size = (/** @type {string} */ side, /** @type {number} */ or) => Math.round(Number((new RegExp(`<svg[^>]*\\s${side}="([\\d.]+)`).exec(svg) || [])[1]) || or);
        return { kind: 'plot', svg, width: size('width', 672), height: size('height', 400), label: t('stats.describe.plot', { column: read(p.columns[0]) }) };
      }
      /** A result that belongs to other choices than those in the form now says so. */
      function staleNote() {
        const note = resultEl && resultEl.querySelector('[data-stats-stale]');
        if (note && s.result) note.hidden = (here() && !tooMany()) || !(s.result.tool === s.tool && ((!here() && s.result.lang !== s.lang) || JSON.stringify(s.result.params) !== JSON.stringify(paramsOf())));
      }
      const pText = (p) => (p < 0.001 ? t('stats.p.small') : t('stats.p.value', { p: i18n.formatNumber(Math.round(p * 1000) / 1000) }));
      /** The same beside a label or under a heading that already says p. */
      const pAlone = (p) => pText(p).replace(/^p\s*(=\s*)?/, '');
      const round = (v) => (typeof v !== 'number' || Number.isInteger(v) ? v : Math.abs(v) < 0.01 ? Number(v.toPrecision(3)) : Math.round(v * 1e4) / 1e4);
      /** Yes or no where R and Python write TRUE or 1. */
      const yesNo = (name, value) => { const c = s.columns.find((x) => x.name === name); return c && c.type === 'boolean' && /^(true|false|0|1)$/i.test(String(value)) ? t(/^(true|1)$/i.test(String(value)) ? 'common.yes' : 'common.no') : value; };
      /** A number in a sentence, as the table and the figures under it write it (P-3221). */
      const short = (v) => i18n.formatNumber(round(v));
      const groupName = (r, value) => yesNo(r.params.group, value);
      /** The heading of a result's column: the group or the value it stands for where that is known. */
      const headOf = (r, name) => {
        const v = r.values || {};
        if (Array.isArray(v.grupper) && v.grupper.length === 2 && /^skattning2?$/.test(name)) return t('stats.col.mean.of', { group: groupName(r, v.grupper[name === 'skattning' ? 0 : 1]) });
        if (r.tool === 'trend' && name === 'varde') return read(r.params.value);
        if (r.tool === 'crosstab') return name === r.params.row ? read(name) : yesNo(r.params.column, name);
        return i18n.has('stats.col.' + name) ? t('stats.col.' + name) : read(name);
      };
      /** A cell as it is read: a small p-value is not nought, and the constant has a name in the language. */
      const cellOf = (r, c, v) => (r.tool === 'crosstab' && c.name === r.params.row ? yesNo(c.name, v) : r.tool === 'describe' && c.name === 'grupp' ? groupName(r, v) : c.name === 'p' && typeof v === 'number' && v < 0.001 ? pAlone(v) : c.name === 'term' && (v === '(Intercept)' || v === 'const') ? t('stats.term.constant') : /^(kolumn|variabel|term)$/.test(c.name) ? read(v) : round(v));
      /** The rows of a result as objects by the columns' names. */
      const rowsOf = (r) => r.table.rows.map((row) => Object.fromEntries(r.table.columns.map((c, i) => [c.name, row[i]])));
      const isNumber = (x) => typeof x === 'number' && Number.isFinite(x);
      /** What a column usually is, for the first columns described; between groups, where it is highest and lowest. */
      function describeSaid(r) {
        const unitOf = (name) => { const c = s.columns.find((x) => x.name === name); return c && c.unit ? '\u00a0' + c.unit : ''; };
        const rows = rowsOf(r).filter((x) => isNumber(x.medel));
        const names = Array.from(new Set(rows.map((x) => String(x.kolumn))));
        const parts = names.slice(0, SAID_COLUMNS).map((name) => {
          const own = rows.filter((x) => String(x.kolumn) === name); const say = (x) => short(x) + unitOf(name);
          if (own.length > 1) {
            const byMean = own.slice().sort((a, b) => b.medel - a.medel); const top = byMean[0]; const low = byMean[byMean.length - 1];
            return top.medel === low.medel ? t('stats.say.groups.same', { column: read(name), mean: say(top.medel) }) : t('stats.say.groups', { column: read(name), a: say(top.medel), ga: groupName(r, top.grupp), b: say(low.medel), gb: groupName(r, low.grupp) });
          }
          const x = own[0];
          if (!isNumber(x.q1) || !isNumber(x.q3) || x.n < 4) return t('stats.say.mean', { column: read(name), mean: say(x.medel) });
          const usual = t('stats.say.describe', { column: read(name), mean: say(x.medel), q1: short(x.q1), q3: say(x.q3) });
          return x.medel > x.q3 || x.medel < x.q1 ? usual + ' ' + t('stats.say.describe.skew', { median: say(x.median) }) : usual;
        });
        return parts.concat(names.length > SAID_COLUMNS ? [t('stats.say.rest')] : []).join(' ');
      }
      /** The two columns that go together most, up to down. */
      function strongest(r) {
        let best = null;
        const rows = rowsOf(r); const names = rows.map((x) => String(x.kolumn));
        rows.forEach((row, i) => names.slice(i + 1).forEach((other) => { if (isNumber(row[other]) && (!best || Math.abs(row[other]) > Math.abs(best.r))) best = { a: names[i], b: other, r: row[other] }; }));
        if (!best) return '';
        const key = Math.abs(best.r) < 0.3 ? 'stats.say.pair.weak' : best.r > 0 ? 'stats.say.pair.up' : 'stats.say.pair.down';
        return t(key, { a: read(best.a), b: read(best.b), r: short(best.r) }) + ' ' + t('stats.say.caution');
      }
      /** One sentence on what the result says, in plain language. */
      function sentence(r) {
        const v = r.values || {};
        const pct = (x) => i18n.formatNumber(Math.round(x * 1000) / 10);
        if (r.tool === 'describe') return describeSaid(r);
        if (r.tool === 'correlation') return strongest(r);
        if (r.tool === 'trend' && typeof v.lutning === 'number') return t(v.lutning < 0 ? 'stats.say.trend.down' : 'stats.say.trend.up', { column: read(r.params.value), slope: short(Math.abs(v.lutning)), n: i18n.formatNumber(v.n || 0), r2: pct(v.r2) });
        if (r.tool === 'tree' && typeof v.traffsakerhet === 'number') return t('stats.say.tree.class', { share: pct(v.traffsakerhet), leaves: i18n.formatNumber(v.lov || 0), n: i18n.formatNumber(v.n || 0) });
        if (r.tool === 'tree' && typeof v.r2 === 'number') return t('stats.say.tree.number', { r2: pct(v.r2), leaves: i18n.formatNumber(v.lov || 0), n: i18n.formatNumber(v.n || 0) });
        if (r.tool === 'regression' && r.params.kind === 'multinomial') return t('stats.say.multinomial', { share: pct(v.traffsakerhet || 0), n: i18n.formatNumber(v.n || 0), classes: Array.isArray(v.nivaer) ? v.nivaer.length : 0, level: Array.isArray(v.nivaer) ? String(v.nivaer[0]) : '' });
        if (r.tool === 'regression' && typeof v.r2 === 'number') return t('stats.say.r2', { r2: pct(v.r2), n: i18n.formatNumber(v.n || 0) });
        if (r.tool === 'regression') return t('stats.say.logistic', { n: i18n.formatNumber(v.n || 0), level: Array.isArray(v.nivaer) ? String(yesNo(r.params.target, v.nivaer[v.nivaer.length - 1])) : '' });
        if (r.tool === 'cluster' && typeof v.forklarad === 'number') return t('stats.say.cluster', { share: pct(v.forklarad), n: i18n.formatNumber(v.n || 0) });
        const means = Array.isArray(v.grupper) && v.grupper.length === 2 && r.table.rows[0] ? ['skattning', 'skattning2'].map((c) => r.table.rows[0][r.table.columns.findIndex((x) => x.name === c)]) : [];
        const said = means.length === 2 && means.every((x) => typeof x === 'number') ? t('stats.say.means', { column: read(r.params.value), a: short(means[0]), ga: groupName(r, v.grupper[0]), b: short(means[1]), gb: groupName(r, v.grupper[1]) }) + ' ' : '';
        if (typeof v.p === 'number') return `${said}${t(v.p < 0.05 ? 'stats.say.sig' : 'stats.say.nonsig', { p: pText(v.p) })} ${t('stats.say.caution')}${v.sma > 0.2 ? ' ' + t('stats.say.small') : ''}`;
        return '';
      }
      function renderResult() {
        if (!resultEl) return;
        if (s.error) { replace(resultEl, h('p', { class: 'dm-error', text: s.error })); return; }
        const r = s.result;
        if (!r && here() && busy) { replace(resultEl, h('dm-progress', { indeterminate: true, label: t('common.loading') })); return; }
        if (!r) { replace(resultEl, h('p', { class: 'dm-help', text: t('stats.tool.about.' + s.tool) })); return; }
        const table = /** @type {any} */ (h('dm-table'));
        const say = sentence(r);
        const figures = Object.entries(r.values || {}).filter(([k, v]) => typeof v === 'number' && i18n.has('stats.value.' + k));
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = figures.map(([k, v]) => ({ label: t(k === 'n' && r.tool === 'trend' ? 'stats.value.periods' : 'stats.value.' + k), value: k === 'p' ? pAlone(v) : i18n.formatNumber(round(v)) }));
        replace(resultEl,
          h('p', { class: 'dm-help', 'data-stats-stale': '', hidden: true, text: t('stats.stale') }),
          say ? h('p', { class: 'dm-stats-say', text: say }) : null,
          Array.isArray(r.params.columns) && r.params.columns.length < r.all ? h('p', { class: 'dm-help', 'data-stats-covers': '', text: t('stats.covers', { n: r.params.columns.length, all: r.all }) }) : null,
          figures.length ? kv : null,
          h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-grow' }),
            r.tool === 'regression' && r.params.kind !== 'multinomial' ? ui.button({ label: t('stats.model.save'), icon: 'save', title: t('stats.model.save.hint'), onClick: () => saveModel(r) }) : null,
            ui.button({ label: t('text.create.dataset'), title: t('tip.dataset'), icon: 'table', size: 'sm', disabled: !r.table.rows.length, onClick: () => createDataset(r) })),
          h('div', { class: 'dm-table-wrap dm-stats-table' }, table),
          r.plots.length ? h('div', { class: 'dm-stack-sm' }, r.plots.map(plotNode)) : null,
          r.output ? h('details', { class: 'dm-more' }, h('summary', { text: t('stats.output') }), h('pre', { class: 'dm-console-stdout', text: r.output })) : null);
        staleNote();
        requestAnimationFrame(() => {
          if (!table.isConnected) return;
          table.setData({ columns: r.table.columns.map((c) => ({ key: c.name, label: headOf(r, c.name), type: c.type })), rowCount: Math.min(r.table.rows.length, PREVIEW_ROWS), rowProvider: async (start, count) => r.table.rows.slice(start, start + count).map((row) => row.map((v, i) => cellOf(r, r.table.columns[i], v))) });
        });
      }
      /** A dataset made beside the one analysed, with the way to it. */
      function announce(meta) {
        const msg = t('text.dataset.created', { name: meta.name, rows: i18n.formatNumber(meta.rowCount || 0) });
        shell.log(msg, 'ok');
        ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
      }
      async function createDataset(r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${r.datasetName}: ${t('stats.tool.' + r.tool)}` });
        if (!name) return;
        try {
          const meta = await datasets.create({ name, columns: r.table.columns.map((c) => ({ name: c.name, type: c.type })), rows: r.table.rows, description: r.code, source: { kind: 'derived', read: [r.datasetId] } });
          announce(meta);
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      async function saveModel(r) {
        const name = await ui.dialog.prompt(t('stats.model.name'), { title: t('stats.model.save'), value: t('stats.model.default', { target: r.params.target }) });
        if (!name) return;
        try {
          const model = models.fromResult({ name, kind: r.params.kind === 'logistic' ? 'logistic' : 'linear', target: r.params.target, predictors: r.params.predictors, table: r.table, values: r.values, lang: r.lang });
          await models.save(r.datasetId, model);
          const msg = t('stats.model.saved', { name: model.name });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok' });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      async function drawModels() {
        const all = await models.list();
        if (!resultEl) return;
        if (!all.length) { replace(resultEl, h('dm-empty-state', { icon: 'chart-column', heading: t('stats.models.empty'), text: t('stats.models.empty.hint') })); return; }
        replace(resultEl, h('p', { class: 'dm-help', text: t('stats.models.about') }), all.map((m) => h('div', { class: 'dm-card dm-stack-sm', 'data-model': m.id },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: m.name }), h('dm-badge', { text: t('stats.kind.' + m.kind) }),
            ui.button({ label: t('stats.model.remove'), icon: 'trash-2', 'icon-only': true, variant: 'ghost', size: 'sm', title: t('stats.model.remove'), onClick: async () => { await models.remove(m.datasetId, m.id); drawModels(); const { datasetId, datasetName, ...kept } = m; ui.toast.show(t('stats.model.removed', { name: m.name }), { kind: 'ok', action: { label: t('common.undo'), onClick: async () => { await models.save(datasetId, kept); if (s.tool === 'models') drawModels(); } } }); } })),
          h('p', { class: 'dm-small', text: models.describe(m) }),
          h('p', { class: 'dm-help dm-small', text: t('stats.model.from', { name: m.datasetName, when: i18n.formatDateTime(m.createdAt) }) }))));
      }

      /**
       * The inspector's sections (ui/pane-sections, B-154): the tool with its explanation inside, and what the form leaves to
       * the person to judge in the tool's tip.
       * @returns {Array<{id: string, title: string, content: any, tip?: string}>}
       */
      function inspector() {
        const ds = selected();
        return [
          { id: 'tool', title: t('stats.tool.' + s.tool), tip: s.tool !== 'models' ? t('stats.about') : undefined, content: h('p', { class: 'dm-help dm-small', text: t('stats.tool.about.' + s.tool) }) },
          { id: 'dataset', title: t('text.dataset'), content: h('p', { class: 'dm-help dm-small', 'data-pane-hint': ds ? null : '', text: ds ? ds.name : t('shell.select.dataset') }) },
        ];
      }
      function datasetChanged() { const ds = selected(); if (ds && ds.id !== s.columnsFor) { s.result = null; s.error = ''; } if (fieldsEl && !s.running) draw(); }
      function destroy() { seq++; turn++; busy = false; fieldsEl = null; codeEl = null; resultEl = null; }
      return { center, inspector, datasetChanged, destroy, state: s, run };
    }
    return { create, plotNode, TOOLS };
  });
})();
