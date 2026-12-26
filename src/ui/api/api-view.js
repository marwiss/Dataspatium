// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The workspace view for one API connector in Inhämta: header, credentials, the family browser or
 * the generic endpoint form, progress, result preview and saving (new dataset or into an existing
 * one). `renderRight` fills the inspector with facts about the service and the latest requests, below the browser's own part
 * (`browser.inspector()`). A geodata source's browser fills the work area and places the progress and the answer itself
 * (`api.output`), in its list's place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/api-view', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/icons', 'ui/api/auth-panel', 'ui/api/endpoint-form', 'ui/api/pxweb-view', 'ui/api/sos-view', 'ui/api/geodata-view', 'ui/api/geoportal-view', 'ui/api/neo4j-view', 'ui/api/opencde-view', 'api/runner', 'api/connectors', 'api/auth', 'platform/files', 'data/datasets', 'viz/leaflet', 'data/plan', 'io/importers/detaljplan'],
    (base, basic, overlays, icons, authPanel, endpointForm, pxwebView, sosView, geodataView, geoportalView, neo4jView, opencdeView, runner, connectors, auth, files, datasets, leaflet, plan, detaljplanImp) => {
      const { h, t, i18n, replace } = base;
    /** A badge when the source does not work where the app runs (api/reach), with the reason as its tip. */
    const reachBadge = (c) => { const reach = D.require('api/reach'); const why = reach.blocked(c); return why ? h('dm-badge', { kind: 'warn', text: reach.label(why), 'data-tip': reach.hint(why), 'data-reach': why }) : null; };
      const PREVIEW_ROWS = 2000;

      /** The latest calls to a CDE server out of its log, kept up to date by themselves. @param {string} id the connector @returns {{el: HTMLElement, destroy: () => void}} */
      function serverCalls(id) {
        const cdeLog = D.require('api/cde-log'); const el = h('div', { class: 'dm-stack-sm', 'data-server-calls': '0' });
        let asked = 0;
        const draw = () => {
          asked = 0; const sum = cdeLog.summary(id); el.setAttribute('data-server-calls', String(sum.total));
          replace(el, h('p', { class: 'dm-help dm-small', text: sum.total ? t('cdelog.summary', { n: i18n.formatNumber(sum.total), failed: i18n.formatNumber(sum.failed), ms: i18n.formatNumber(Math.round(sum.ms / sum.total)) }) : t('cdelog.empty') }),
            sum.total ? h('ul', { class: 'dm-api-requests' }, cdeLog.list(id).slice(-8).map((/** @type {any} */ e) => h('li', null, h('span', { class: 'dm-row' }, h('dm-badge', { kind: e.status === null && !e.error ? null : e.ok === false || e.error ? 'error' : 'ok', text: e.status ? String(e.status) : e.error ? t('api.requests.noanswer') : '…' }), h('span', { class: 'dm-muted', text: `${e.method} · ${e.ms || 0} ms` })), h('code', { class: 'dm-break dm-xs', title: e.url, text: e.path })))) : null);
        };
        const stop = cdeLog.subscribe(() => { if (!asked) asked = setTimeout(draw, 200); });
        draw();
        return { el, destroy: () => { stop(); clearTimeout(asked); } };
      }

      /** A column of ids or codes by its name: its numbers name something and are written as they are (G651). @param {string} name */
    const isCode = (name) => /(id|nr|nummer|kod|kode|code|type|typ)$/i.test(String(name));
    /**
       * @param {any} ctx shell context @param {any} connector
       * @param {{onDataset?: Function, onRemoved?: Function, onConnector?: Function, geoportal?: any}} [hooks] onConnector: a source
       *   created from this view that Inhämta should open; geoportal: what Inhämta does with a catalogue post (ui/api/geoportal-view
       *   actions: the form of a geodata source, the import wizard, the bridge)
       */
      function create(ctx, connector, hooks = {}) {
        const { shell, store } = ctx;
        const state = { busy: false, progress: null, result: null, error: '', requests: D.require('api/families/databases').takeAdded(connector.id), saving: false, saved: null };
        let abort = null;
        let rightEl = null;
        const el = h('div', { class: 'dm-stack dm-api-view' });
        const resultEl = h('div', { class: 'dm-stack' });
        const progressEl = h('div');
        // output: the progress and the answer, which a browser that lays out the work area itself (geodata) places where it wants.
        const api = { ctx, connector, runFetch, refreshRight: () => renderRight(), onRequests: (list) => { state.requests = list; renderRight(); }, log: (m, k) => shell.log(m, k), onConnector: (c) => { if (hooks.onConnector) hooks.onConnector(c); }, actions: hooks.geoportal || null, onDataset: (m) => { if (hooks.onDataset) hooks.onDataset(m); }, output: { progress: progressEl, result: resultEl } };
        const authUi = auth.needsCredentials(connector) ? authPanel.create(connector) : null;
        const family = connector.family && connector.family.type;
        const isGeodata = family === 'geodata';
        // A geodata source fills the work area: its list, or the answer in the list's place, takes the height the head leaves (F137 c).
        if (isGeodata) el.classList.add('dm-fill-column');
        const isNeo4j = family === 'neo4j';
        const isOpenCde = family === 'opencde';
        // Statistics Denmark (statbank) and FHI browse like PxWeb v1: folders, tables, a variable picker.
        const browser = family === 'pxweb' ? pxwebView.create(api)
          : family === 'statbank' ? pxwebView.create(api, D.require('api/families/statbank'))
            : family === 'fhi' ? pxwebView.create(api, D.require('api/families/fhi'))
              : family === 'socialstyrelsen' ? sosView.create(api)
                : isGeodata ? geodataView.create(api)
                  : family === 'geoportal' ? geoportalView.create(api)
                    : family === 'neo4j' ? neo4jView.create(api)
                      : isOpenCde ? opencdeView.create(api) : null;
        // Geodata sources: the layer browser is the form (it holds the layers' endpoints); no second tab.
        const form = !isGeodata && !isNeo4j && !isOpenCde && connector.endpoints && connector.endpoints.length ? endpointForm.create(api) : null;
        let tab = browser ? 'browse' : 'endpoints';

        // Signed in, or with its key given: the source no longer asks for one (K44).
        const secrets = D.require('api/secrets');
        const keyBadge = connector.level === 2 ? h('dm-badge', { kind: 'warn', text: t(isOpenCde ? 'api.level2.signin' : 'api.level2'), 'data-api-key': '' }) : null;
        const markKey = () => { if (keyBadge) keyBadge.hidden = secrets.ready(connector); };
        markKey(); const unsubSecrets = secrets.subscribe(markKey);
        function render() {
          const tabs = browser && form ? /** @type {any} */ (h('dm-tabs')) : null;
          if (tabs) {
            tabs.tabs = [{ id: 'browse', label: t('api.tab.browse'), icon: 'folder-open' }, { id: 'endpoints', label: t('api.tab.endpoints'), icon: 'braces' }];
            tabs.active = tab;
            tabs.addEventListener('dm-change', (e) => { tab = /** @type {any} */ (e).detail.id; render(); });
          }
          replace(el,
            h('div', { class: 'dm-page-head' },
              h('h1', null, icons.icon(isGeodata || family === 'geoportal' ? 'map' : isNeo4j ? 'database' : isOpenCde ? 'building-2' : 'globe', 20), connector.name),
              // beside the name, not in it: a long name then breaks between its words, not inside them
              h('div', { class: 'dm-row-wrap dm-page-badges' }, keyBadge, reachBadge(connector), isGeodata ? h('dm-badge', { text: t('geodata.badge.' + connector.family.kind) }) : null),
              h('div', { class: 'dm-row' },
                connector.docs ? basic.button({ title: t('tip.open.page'), label: t('api.docs'), icon: 'external-link', onClick: () => window.open(connector.docs, '_blank', 'noopener') }) : null,
                basic.button({ label: t('api.export'), title: t('tip.api.export'), icon: 'download', variant: 'ghost', onClick: () => files.download(new Blob([connectors.exportJson(connector)], { type: 'application/json' }), files.safeName(connector.id, 'api.json')) }))),
            connector.description ? h('p', { class: 'dm-help', text: connector.description }) : null,
            authUi ? authUi.el : null,
            tabs,
            isGeodata ? browser.el : h('div', { class: 'dm-card dm-stack' }, tab === 'browse' && browser ? browser.el : (form ? form.el : null)),
            isGeodata ? null : progressEl,
            isGeodata ? null : resultEl);
          renderProgress();
          renderResult();
        }

        function renderProgress() {
          if (!state.busy) { replace(progressEl); return; }
          const p = state.progress || { pages: 0, rows: 0 };
          replace(progressEl, h('div', { class: 'dm-card dm-stack-sm' },
            h('div', { class: 'dm-row' }, h('dm-progress', { indeterminate: true, label: t('api.fetch') }), basic.button({ title: t('tip.stop'), label: t('api.cancel'), icon: 'x', size: 'sm', onClick: () => { if (abort) abort.abort(); } })),
            h('p', { class: 'dm-help', text: p.total ? t('api.progress.of', { pages: p.pages, total: p.total, rows: i18n.formatNumber(p.rows || 0) }) : t('api.progress', { pages: p.pages || 0, rows: i18n.formatNumber(p.rows || 0) }) })));
        }

        /** One press on Hämta, one errand: a yes holds for every page of the answer (J171). @param {any} job */
        function runFetch(job) { return D.require('platform/consent').during(() => runFetchNow(job)); }
        async function runFetchNow(job) {
          if (state.busy) return;
          state.busy = true; state.error = ''; state.progress = { pages: 0, rows: 0 }; state.saved = null; abort = new AbortController(); renderProgress(); replace(resultEl);
          try {
            const out = await job.run((p) => { state.progress = p; renderProgress(); }, abort.signal);
            const one = plan.tablePlan(out.table.columns, out.table.rows);
            if (one && one.plans === 1) out.planName = await detaljplanImp.tableName(out.table.columns, out.table.rows).catch(() => '');
            state.result = out;
            state.requests = (out.table.meta && out.table.meta.requests) || [];
            shell.log(t('api.fetched', { name: connector.name, rows: i18n.formatNumber(out.table.rows.length) }), 'ok');
          } catch (err) {
            state.error = err && err.kind === 'aborted' ? t('api.aborted') : ((err && err.message) || String(err));
            if (!(err && err.kind === 'aborted')) shell.log(`${connector.name}: ${state.error}`, 'error');
          }
          state.busy = false; abort = null; renderProgress(); renderResult(); renderRight();
        }

        function renderResult() {
          if (state.error) { replace(resultEl, h('div', { class: 'dm-card' }, h('p', { class: 'dm-error', text: state.error }))); return; }
          const r = state.result;
          if (!r) { replace(resultEl); return; }
          const table = /** @type {any} */ (h('dm-table', { class: 'dm-table-tall' }));
          const rows = r.table.rows.slice(0, PREVIEW_ROWS);
          const nameInput = /** @type {any} */ (h('dm-input', { label: t('api.name') }));
          nameInput.value = r.planName || r.name || connector.name;
          const existing = store.get().datasets;
          const target = /** @type {any} */ (h('dm-select', { label: t('api.into') }));
          target.options = [{ value: '', label: '–' }].concat(existing.map((d) => ({ value: d.id, label: d.name })));
          const mode = /** @type {any} */ (h('dm-select', { label: t('api.into.mode') }));
          mode.options = [{ value: 'append', label: t('api.into.mode.append') }, { value: 'replace', label: t('api.into.mode.replace') }];
          // One plan the app reads (NGP reference objects from Lantmäteriet, a Danish or Icelandic plan layer) is kept as a plan by
          // the primary button, which names the kind of plan (its tip the format), and the table is the other choice (F132 a). The
          // areas of many plans (a municipality's NGP_Detaljplan_yta) are a map of plans, not one plan: no plan button, a note why.
          const found = plan.tablePlan(r.table.columns, r.table.rows);
          const asPlan = !!found && found.plans === 1;
          const saveBtn = basic.button({ label: t(asPlan ? 'api.save.table' : 'api.save'), icon: 'save', variant: asPlan ? undefined : 'primary', loading: state.saving, title: asPlan ? t('api.save.table.hint') : undefined, onClick: () => save(nameInput.value.trim()) });
          const planBtn = asPlan ? basic.button({ label: t('plan.save.' + found.slag), icon: 'layers', variant: 'primary', loading: state.saving, title: t('plan.save.' + found.slag + '.hint', { format: t('plan.format.' + found.format) }), onClick: () => saveAsPlan(nameInput.value.trim(), found.slag) }) : null;
          const manyNote = found && found.plans > 1 ? h('p', { class: 'dm-help', 'data-plan-many': String(found.plans), text: t('plan.many.' + found.slag, { n: i18n.formatNumber(found.plans) }) }) : null;
          const intoBtn = basic.button({ title: t('tip.api.into'), label: t('api.into.run'), icon: 'rows-3', loading: state.saving, onClick: () => { if (target.value) into(target.value, mode.value); else overlays.toast.show(t('api.into.pick'), { kind: 'warn' }); } });
          // Geodata answers are shown as a small map above the table (the saved dataset opens as a map).
          const mapSvg = leaflet.tableSvg(r.table, { width: 640, height: 300, limit: 5000 });
          const mapEl = mapSvg ? h('div', { class: 'dm-api-map' }, D.require('viz/svg-clean').element(mapSvg)) : null;
          replace(resultEl, h('div', { class: 'dm-card dm-stack' },
            h('div', { class: 'dm-row-wrap' },
              h('strong', { text: t('api.result', { rows: i18n.formatNumber(r.table.rows.length), cols: r.table.columns.length }) }),
              r.table.meta && r.table.meta.pages ? h('dm-badge', { text: t('api.result.pages', { n: r.table.meta.pages }) }) : null,
              r.preview ? h('dm-badge', { kind: 'accent', text: t('api.result.preview') }) : null,
              mapEl ? h('dm-badge', { kind: 'accent', text: t('api.result.map') }) : null,
              !r.preview && r.table.meta && r.table.meta.truncated ? h('span', { class: 'dm-warn dm-small', text: t('api.result.truncated', { n: r.table.meta.pages }) }) : null,
              r.table.meta && r.table.meta.label ? h('span', { class: 'dm-help', text: r.table.meta.label }) : null),
            mapEl,
            h('div', { class: 'dm-table-wrap' }, table),
            state.saved ? h('div', { class: 'dm-success' }, h('span', { text: state.saved.text }), h('div', { class: 'dm-row' }, basic.button({ title: t('tip.api.open'), label: t(mapEl ? 'geodata.open.map' : 'import.open.bearbeta'), icon: mapEl ? 'map' : 'pencil', variant: 'primary', onClick: () => { D.require('data/open-in').open({ store, shell }, state.saved.id); } })))
              : h('div', { class: 'dm-stack-sm' },
                manyNote,
                h('div', { class: 'dm-row-wrap dm-api-save' }, nameInput, planBtn, saveBtn),
                existing.length ? h('details', { class: 'dm-more' }, h('summary', { text: t('api.into') }), h('div', { class: 'dm-row-wrap dm-api-save' }, target, mode, intoBtn)) : null)));
          // What was saved, and the way on, is in view without scrolling (J137); the table above it has its height first.
          if (state.saved) requestAnimationFrame(() => requestAnimationFrame(() => { const done = resultEl.querySelector('.dm-success'); if (done) done.scrollIntoView({ block: 'nearest' }); }));
          requestAnimationFrame(() => table.setData({
            columns: r.table.columns.map((c) => ({ key: c, label: c, type: (r.table.types && r.table.types[c]) || guessType(rows, r.table.columns.indexOf(c)) })),
            rowCount: rows.length, rowProvider: async (start, count) => rows.slice(start, start + count),
          }));
        }
        function guessType(rows, i) { if (state.result && isCode(state.result.table.columns[i])) return 'text'; let n = 0; let num = 0; for (let r = 0; r < rows.length && r < 100; r++) { const v = rows[r][i]; if (v === null || v === undefined || v === '') continue; n++; if (typeof v === 'number') num++; } return n && num === n ? 'number' : 'text'; }

        async function save(name) {
          if (!state.result || state.saving) return;
          state.saving = true; renderResult();
          try {
            const meta = await runner.toDataset(state.result.table, { name: name || state.result.name || connector.name, description: descriptionFor(state.result), source: state.result.source });
            state.saved = { id: meta.id, text: t('api.saved', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) }) };
            shell.log(state.saved.text, 'ok');
            for (const n of meta.importNotes || []) { shell.log(n.text, n.kind); state.saved.text += ' ' + n.text; }
            if (hooks.onDataset) hooks.onDataset(meta);
          } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          state.saving = false; renderResult();
        }
        /** The answer as a plan dataset (kind plan) instead of a table. @param {string} name @param {string} slag */
        async function saveAsPlan(name, slag) {
          if (!state.result || state.saving) return;
          state.saving = true; renderResult();
          try {
            const meta = await detaljplanImp.importTable(state.result.table.columns, state.result.table.rows, name || state.result.name || connector.name, Object.assign({ description: descriptionFor(state.result) }, state.result.source || {}));
            state.saved = { id: meta.id, text: t('plan.saved.' + slag, { name: meta.name, n: i18n.formatNumber(meta.rowCount) }) };
            shell.log(state.saved.text, 'ok');
            if (hooks.onDataset) hooks.onDataset(meta);
          } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          state.saving = false; renderResult();
        }
        async function into(id, mode) {
          if (!state.result || state.saving) return;
          state.saving = true; renderResult();
          try {
            const ds = await datasets.get(id);
            const res = await runner.intoDataset(id, state.result.table, { mode, source: state.result.source });
            const text = mode === 'replace' ? t('api.into.replaced', { name: ds ? ds.name : id, rows: i18n.formatNumber(res.rows) }) : t('api.into.appended', { name: ds ? ds.name : id, rows: i18n.formatNumber(res.rows) });
            state.saved = { id, text };
            shell.log(text, 'ok');
          } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          state.saving = false; renderResult();
        }
        function descriptionFor(result) {
          const parts = [];
          if (connector.publisher) parts.push(connector.publisher);
          if (result.table.meta && result.table.meta.label) parts.push(result.table.meta.label);
          if (result.source && result.source.url) parts.push(result.source.url);
          const source = result.source || {}; const terms = connectors.termsText(connectors.termsOf(connector, (connector.endpoints || []).find((e) => e.id === source.endpointId), source.params)); if (terms) parts.push(terms);
          return parts.join('. ');
        }

        /** A CDE server's calls are those of its log (api/cde-log), the same as the card Logg counts: how many, and the latest of them (G733). */
        const calls = family === 'opencde' ? serverCalls(connector.id) : null;
        /** Inspector content. */
        function renderRight(container) {
          if (container) rightEl = container;
          if (!rightEl) return;
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            connector.publisher ? { label: t('api.publisher'), value: connector.publisher } : null,
            { label: t('api.auth'), value: connectors.describeAuth(connector) },
            connector.license && connector.license.name ? { label: t('api.license'), value: connector.license.url ? h('a', { href: connector.license.url, target: '_blank', rel: 'noopener', text: connector.license.name }) : connector.license.name } : null,
            connector.attribution ? { label: t('raster.field.attribution'), value: connector.attribution } : null,
            { label: t('api.baseurl'), value: h('code', { class: 'dm-break', text: family === 'pxweb' ? D.require('api/families/pxweb').base(connector) : connector.baseUrl }) },
            connector.rateLimit ? { label: t('api.ratelimit'), value: t('api.ratelimit.value', { n: connector.rateLimit.requests, s: connector.rateLimit.perSeconds }) } : null,
          ].filter(Boolean);
          const reqs = calls ? calls.el : state.requests.length ? h('ul', { class: 'dm-api-requests' }, state.requests.slice(-8).map((r) => h('li', null, h('span', { class: 'dm-row' }, h('dm-badge', { kind: !r.status || r.status >= 400 ? 'error' : 'ok', text: r.status ? String(r.status) : t('api.requests.noanswer') }), h('span', { class: 'dm-muted', text: `${t('common.rows', { n: i18n.formatNumber(r.rows || 0) })} · ${r.ms || 0} ms` })), h('code', { class: 'dm-break dm-xs', title: r.url, text: r.url })))) : h('p', { class: 'dm-help', text: t('api.requests.empty') });
          const top = browser && typeof browser.inspector === 'function' ? browser.inspector() : null;
          // The inspector's sections (ui/pane-sections, B-154). The browser's part stays the same element in its section (a form in
          // it keeps its focus); only the facts below are drawn anew. Fler alternativ is a section of its own, folded.
          D.require('ui/pane-sections').render(rightEl, 'pane.right.inhamta', [
            top ? { id: 'browser', title: typeof browser.inspectorTitle === 'function' ? browser.inspectorTitle() : t('api.fetch'), content: top } : null,
            { id: 'info', title: t('api.info'), content: [kv, connector.notes ? h('p', { class: 'dm-help dm-small', text: connector.notes }) : null] },
            { id: 'requests', title: t('api.requests'), count: state.requests.length || null, content: reqs },
            { id: 'more', title: t('common.more'), closed: true, content: h('div', { class: 'dm-stack-sm' }, geoportalView.proxyField(),
              !connector.preset ? basic.button({ title: t('tip.api.remove'), label: t('api.remove'), icon: 'trash-2', variant: 'danger', size: 'sm', onClick: async () => { if (await overlays.dialog.confirm(t('api.remove.confirm', { name: connector.name }), { danger: true, okLabel: t('common.delete') })) { await connectors.remove(connector.id); await D.require('api/secrets').forget(connector.id); if (hooks.onRemoved) hooks.onRemoved(connector); } } }) : null) },
          ]);
        }

        function start() { render(); if (browser) browser.start(); }
        function destroy() { unsubSecrets(); if (calls) calls.destroy(); if (abort) abort.abort(); if (authUi) authUi.destroy(); if (browser && typeof browser.destroy === 'function') browser.destroy(); }
        return { el, start, destroy, renderRight, state };
      }
      return { create, isCode };
    });
})();
