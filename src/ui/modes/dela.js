// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Dela": data to other people and devices. Tabs: Paket (sharing bundles), GitHub (workspace sync, and a chosen IFC model
 * proposed as a pull request),
 * Delningsmeny (the system share sheet), Publicera (standalone HTML) and Ta emot (bundles from a file or a
 * web address). Enheter (direct transfer between devices) is added in 2.1.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/dela', ['ui/base', 'ui/share/bundle', 'ui/share/github', 'ui/share/devices', 'ui/pane-sections'], (base, share, github, devices, paneSections) => {
    const { h, t, i18n, replace, keepText, forgetText } = base;
    const TABS = ['paket', 'github', 'devices', 'share', 'publish', 'cde', 'issues', 'receive'];
    const TAB_ICONS = { paket: 'package', github: 'git-branch', devices: 'smartphone', share: 'share-2', publish: 'globe', cde: 'building-2', issues: 'message-square', receive: 'download' };
    /** Whom it is for, in words, and the tab that sends it there (P-2399). */
    const WHO = [['without', 'publish', 'globe'], ['with', 'paket', 'package'], ['own', 'devices', 'smartphone'], ['server', 'cde', 'building-2']];
    /** Formats offered in the share sheet (the ones other apps open directly). */
    const SHARE_FORMATS = ['csv', 'xlsx', 'ods', 'json'];

    /** @param {any} ctx */
    function createMode(ctx) {
      const { store, ui, services, shell } = ctx;
      let slots = null;
      let unsubscribe = null;
      let tab = 'paket';
      let githubCard = null;
      /** How many times the tabs were drawn, so that a GitHub card made for an earlier drawing is let go. */
      let drawn = 0;
      let devicesPanel = null;
      /** The button of the share sheet as it stands, and whether it works: the tab may be drawn anew while a file is made. */
      let shareBtn = /** @type {any} */ (null); let sharing = false;
      /** What the share sheet is asked for, kept while the tab is drawn anew. */
      const wanted = { what: 'dataset', format: 'csv' };
      let cdePanel = null;
      /** What a sending came to stays in sight when the dataset has changed and the page is drawn again. */
      const place = D.require('ui/keep-place').create(['[data-cde-answer]', '[data-cde-done]', '[data-github-propose-done]']); let fills = 0;
      /** Ärenden (G8, B-143): the issues of the model chosen, from its CDE (ui/bearbeta/model-issues), and the elements of the one chosen. */
      let issuesPanel = null;
      let issuesFor = '';
      let issueIds = /** @type {number[]} */ ([]);
      let issuesShow = /** @type {any} */ (null);
      let paketBody = /** @type {any} */ (null);
      const dropIssues = () => { if (issuesPanel) { issuesPanel.destroy(); issuesPanel = null; } issuesFor = ''; issueIds = []; };
      const dropGithub = () => { if (githubCard) { githubCard.destroy(); githubCard = null; } };
      const dropDevices = () => { if (devicesPanel) { devicesPanel.destroy(); devicesPanel = null; } };
      const selected = () => { const s = store.get(); return s.datasets.find((d) => d.id === s.selectedId) || null; };
      /** The message about what the latest page lacks: the next page's takes its place, so that they do not lie over the buttons. @type {any} */ let toldLost = null;
      const published = (what) => { const said = t('dela.publish.done', what); shell.log(said, 'ok'); ui.toast.show(said, { kind: 'ok' }); };
      const fail = (err) => { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); };

      function activate(s) {
        slots = s;
        unsubscribe = store.subscribe((_state, changed) => { if (changed.includes('datasets') || changed.includes('selectedId')) render();
          // Enheter says how many are checked in the list, and those are what it sends.
          else if (changed.includes('selectedIds') && devicesPanel) devicesPanel.render();
          // Paket begins with them.
          else if (changed.includes('selectedIds') && tab === 'paket' && paketBody) renderPaket(paketBody); });
        render();
      }
      const dropCde = () => { if (cdePanel) { cdePanel.destroy(); cdePanel = null; } };
      function deactivate() { place.stop(); slots = null; drawn++; if (unsubscribe) { unsubscribe(); unsubscribe = null; } dropGithub(); dropDevices(); dropCde(); dropIssues(); }

      function render() {
        if (!slots) return;
        const state = store.get();
        // Another part of the app can open a tab here, as Insamling i fält does with Enheter.
        if (state.delaTab) { tab = state.delaTab; store.set({ delaTab: null }); }
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }) });
        const tabsEl = /** @type {any} */ (h('dm-tabs'));
        tabsEl.tabs = TABS.map((id) => ({ id, label: t('dela.tabs.' + id), icon: TAB_ICONS[id] }));
        tabsEl.active = tab;
        tabsEl.addEventListener('dm-change', (e) => { tab = /** @type {CustomEvent} */ (e).detail.id; render(); });
        const body = h('div', { class: 'dm-stack' }); place.hold(slots.center, `${tab} ${state.selectedId || ''}`);
        // The tabs that send a model's file say so when a step can put its georeference right (B-201).
        const sent = ['paket', 'github', 'devices', 'cde'].includes(tab) ? selected() : null;
        // And whatever goes from here goes without the steps in Rita that are not approved (P-3182); Till CDE says it beside each model.
        const waits = ['paket', 'github', 'devices', 'share', 'publish'].includes(tab);
        replace(slots.center, h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('share-2', 20), t('dela.title'))), whoCard(), tabsEl, sent ? D.require('ui/share/georef-note').create(ctx, sent) : null, waits ? D.require('ui/share/unapproved-note').all(ctx, state.datasets) : null, body);
        drawn++;
        dropGithub();
        if (tab !== 'devices') dropDevices();
        if (tab !== 'cde') dropCde();
        if (tab !== 'issues') dropIssues();
        const fill = { paket: renderPaket, github: renderGithub, devices: renderDevices, share: renderShare, publish: renderPublish, cde: renderCde, issues: renderIssues, receive: renderReceive }[tab];
        const now = ++fills; place.put(slots.center);
        Promise.resolve(fill(body)).then(() => { if (slots && now === fills) place.put(slots.center); }).catch(fail);
        renderInspector().catch(fail);
      }

      /** Vem ska få det?: the question a person has, over the tabs, which keep their order. The one whose tab is shown is pressed in. */
      function whoCard() {
        return h('div', { class: 'dm-card dm-stack-sm', role: 'group', 'aria-label': t('dela.who'), 'data-share-who': '' }, h('h2', { class: 'dm-who-title', text: t('dela.who') }),
          h('div', { class: 'dm-row-wrap' }, WHO.map(([id, to, icon]) => ui.button({ label: t('dela.who.' + id), icon, title: t('dela.who.' + id + '.tip'), pressed: String(tab === to), 'data-share-to': to, onClick: () => { tab = to; render(); const again = slots && slots.center.querySelector(`[data-share-to="${to}"] button`); if (again) /** @type {HTMLElement} */ (again).focus(); } }))));
      }
      /** A building model, which a logbook can be made of (ui/share/logbook). */
      const isModel = (ds) => { const kinds = D.require('data/kinds'); return !!ds && kinds.of(ds) === kinds.PROFILES.model && !kinds.isDxf(ds); };
      /** What a package begins with: the datasets checked in the list, or the one chosen there. */
      const packed = () => { const s = store.get(); const ids = new Set(s.selectedIds || []); const checked = s.datasets.filter((d) => ids.has(d.id)); const ds = selected(); return checked.length ? checked : ds ? [ds] : []; };
      function renderPaket(body) {
        paketBody = body; const ds = selected(); const mine = packed();
        replace(body, h('div', { class: 'dm-card dm-stack' },
          h('h3', { text: t('bundle.title') }),
          h('p', { class: 'dm-help', text: t('bundle.card.hint') }),
          h('div', { class: 'dm-row-wrap' },
            mine.length ? ui.button({ title: t('tip.bundle.one'), label: mine.length === 1 ? t('dela.paket.selected', { name: mine[0].name }) : t('dela.paket.checked', { n: mine.length }), icon: 'package', variant: 'primary', 'data-bundle-chosen': '', onClick: () => share.shareBundle(ctx, { datasetIds: mine.map((d) => d.id) }) }) : null,
            ui.button({ title: t('tip.bundle.all'), label: t('bundle.whole'), icon: 'package', variant: mine.length ? 'default' : 'primary', 'data-bundle-whole': '', onClick: () => share.shareBundle(ctx) }),
            ui.button({ label: t('icdd.open'), icon: 'package', title: t('icdd.open.tip'), 'data-icdd-open': '', onClick: () => { D.ensure(['share'], () => D.require('ui/share/icdd')).then((icdd) => icdd.create(ctx, { datasetIds: ds ? [ds.id] : [] })).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })); } }),
            isModel(ds) ? ui.button({ label: t('logbook.open'), icon: 'book-open', title: t('logbook.open.tip'), 'data-logbook-open': '', onClick: () => { D.ensure(['share'], () => D.require('ui/share/logbook')).then((logbook) => logbook.create(ctx, ds)).catch(fail); } }) : null)));
      }

      async function renderGithub(body) {
        const drawing = drawn;
        const card = await github.create(ctx, { onChanged: () => render(), onConfig: () => { renderInspector().catch(fail); }, dataset: selected });
        // Dela was drawn again while the card was made: this one is not shown, and lets go of what it listens to.
        if (drawing !== drawn) { card.destroy(); return; }
        githubCard = card;
        replace(body, card.el);
      }

      /** Direct transfer between devices; the panel keeps its session while the tab is open. */
      async function renderDevices(body) {
        const drawing = drawn;
        if (!devicesPanel) {
          const made = await devices.create(ctx, { onChanged: () => renderInspector().catch(fail) });
          if (drawing !== drawn) { made.destroy(); return; }
          devicesPanel = made;
        }
        else devicesPanel.render();
        replace(body, devicesPanel.el);
      }

      /** The chosen German plan's own file or archive (io/export originalFormat), which goes as it came; null for everything else. */
      const planFile = () => { const d = selected(); const f = d && d.kind === 'plan' ? services.exporter.originalFormat(d) : null; return f && f.id === 'plan-original' ? f : null; };
      /** The same plan as it is now, when it has been changed in the app (data/xplan-ops). */
      const changedPlan = () => { const d = selected(); return (d && services.exporter.formatsFor(d).find((f) => f.id === 'plan-xplan' && !f.unavailable)) || null; };
      /** The share sheet of the operating system (Web Share API); browsers without it save the file instead. */
      function renderShare(body) {
        const canFiles = typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
          && navigator.canShare({ files: [new File(['a;b\n'], 'probe.csv', { type: 'text/csv' })] });
        const what = /** @type {any} */ (h('dm-select', { label: t('dela.share.what') }));
        what.options = [{ value: 'dataset', label: selected() ? t('dela.share.what.named', { name: selected().name }) : t('dela.share.what.dataset') }, { value: 'bundle', label: t('dela.share.what.bundle') }];
        what.value = wanted.what;
        const format = /** @type {any} */ (h('dm-select', { label: t('dela.share.format') }));
        format.options = services.exporter.FORMATS.filter((f) => SHARE_FORMATS.includes(f.id)).map((f) => ({ value: f.id, label: t(f.key) })).concat(planFile() ? [{ value: 'plan-original', label: t(planFile().key) }] : [], changedPlan() ? [{ value: 'plan-xplan', label: t(changedPlan().key) }] : []);
        if ((wanted.format === 'plan-original' && !planFile()) || (wanted.format === 'plan-xplan' && !changedPlan())) wanted.format = 'csv';
        format.value = wanted.format;
        format.disabled = wanted.what === 'bundle';
        what.addEventListener('change', () => { wanted.what = what.value; format.disabled = what.value === 'bundle'; });
        format.addEventListener('change', () => { wanted.format = format.value; });
        const btn = ui.button({ title: t('tip.share.now'), label: canFiles ? t('dela.share.button') : t('dela.share.save'), icon: canFiles ? 'share-2' : 'download', variant: 'primary', loading: sharing, onClick: () => shareNow(what.value, format.value) });
        shareBtn = btn;
        replace(body, h('div', { class: 'dm-card dm-stack' },
          h('h3', { text: t('dela.share.title') }),
          h('p', { class: 'dm-help', text: t('dela.share.hint') }),
          canFiles ? null : h('p', { class: 'dm-muted dm-small', text: t('dela.share.unsupported') }),
          h('div', { class: 'dm-form-grid' }, what, format),
          h('div', null, btn)));
      }

      /** One dataset in a file format, from the reviewed copy when the review changed anything. */
      async function exportReviewed(ds, formatId, transform) {
        const shareScan = D.require('data/share-scan');
        return shareScan.changes(transform) ? shareScan.exportCopy(ds, formatId, transform) : services.exporter.exportDataset(ds.id, formatId);
      }
      async function shareNow(what, formatId) {
        const ds = selected();
        if (what === 'dataset' ? !ds : !store.get().datasets.length) { shell.needDataset(); return; }
        const busy = (on) => { sharing = on; shareBtn.loading = on; };
        busy(true);
        try {
          let file;
          const reviewModule = D.require('ui/share/review');
          const ids = what === 'dataset' ? [ds.id] : store.get().datasets.map((d) => d.id);
          // A whole workspace carries more than its datasets, and the person's name as its sender.
          const include = { charts: true, dashboards: true, documents: true, notebooks: true, scripts: true };
          const reviewed = await reviewModule.review(ctx, ids, what === 'dataset' ? { to: { kind: 'menu' } } : { to: { kind: 'menu' }, include, author: await D.require('data/comments').author() });
          if (!reviewed) return;
          const note = reviewModule.summary(reviewed.transform);
          if (what === 'dataset') {
            const res = await exportReviewed(ds, formatId, reviewed.transform[ds.id]);
            file = new File([res.blob], res.filename, { type: res.blob.type || 'application/octet-stream' });
          } else {
            const state = store.get();
            const name = t('bundle.default.name');
            const res = await services.workspace.bundle({ transform: reviewed.transform, name, datasetIds: state.datasets.map((d) => d.id), include, author: reviewed.author, extras: reviewed.extras || {}, message: '' });
            file = new File([res.blob], services.files.safeName(name, 'dataspatium.zip'), { type: 'application/zip' });
          }
          if (note) shell.log(note, 'info');
          if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            const send = async () => { try { await navigator.share({ files: [file], title: file.name }); shell.log(t('dela.share.done', { name: file.name }), 'ok'); } catch (err) { if (!err || err.name !== 'AbortError') throw err; } };
            try { await send(); } catch (err) {
              // The browser opens its share sheet only just after a press, and a large file takes longer to make: it is ready, and one press sends it.
              if (!err || err.name !== 'NotAllowedError') throw err;
              await ui.dialog.open({ careful: 'share.ready', title: t('dela.share.ready'), body: h('p', { text: t('dela.share.ready.text', { name: file.name }) }), actions: [{ label: t('common.cancel'), value: false }, { label: t('dela.share.button'), variant: 'primary', value: true, primary: true, check: () => send().then(() => true) }] });
            }
          } else {
            services.files.download(file, file.name);
            shell.log(t('dela.share.saved', { name: file.name }), 'ok');
          }
        } catch (err) { fail(err); } finally {
          busy(false);
          // Drawn anew meanwhile: the new button has not had the focus to give back.
          if (base.nowhere() && shareBtn.isConnected) shareBtn.focus();
        }
      }

      /** The datasets that the diagrams of a dashboard draw. @param {any} dash @returns {Promise<string[]>} */
      async function drawnFrom(dash) {
        const ids = new Set();
        for (const item of dash.items || []) { const chart = item.chartId ? await D.require('viz/charts').get(item.chartId) : null; if (chart && chart.datasetId) ids.add(chart.datasetId); }
        return Array.from(ids);
      }
      /** Standalone HTML files of dashboards and documents (documents are filled with the selected dataset). */
      async function renderPublish(body) {
        const dashboards = D.require('viz/dashboards');
        const documents = D.require('docgen/documents');
        const [dashes, docs] = await Promise.all([dashboards.list(), documents.list()]);
        const ds = selected();
        const row = (label, onClick) => h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow', text: label }), ui.button({ label: t('dela.publish.html'), icon: 'globe', size: 'sm', title: t('dela.publish.html.tip', { name: label }), onClick: (/** @type {any} */ e) => busy(e, onClick) }));
        /** The button waits while its page is made: a second press would make the page again. */
        const busy = async (/** @type {any} */ e, /** @type {() => Promise<any>} */ make) => { const b = e && e.target && e.target.closest('dm-button'); if (b && b.loading) return; if (b) b.loading = true; try { await make(); } finally { if (b) b.loading = false; } };
        const dashRows = dashes.map((d) => row(d.name, async () => {
          try { if (!(await D.require('ui/share/review').warn(ctx, await drawnFrom(d)))) return; services.files.download(await dashboards.toHtml(d), services.files.safeName(d.name, 'html')); published({ name: d.name }); } catch (err) { fail(err); }
        }));
        // A dataset as a page of its own. It leaves the app, so it goes through the review, on a copy.
        // The chosen one stands first, so that it is found among many.
        const every = store.get().datasets;
        const datasetRows = (ds ? [ds].concat(every.filter((d) => d.id !== ds.id)) : every).map((d) => row(D.require('data/kinds').nameAmong(d, every), async () => {
          try {
            const reviewed = await D.require('ui/share/review').review(ctx, [d.id], { to: { kind: 'page' } });
            if (!reviewed) return;
            const name = await D.require('data/share-scan').nameOf(d, reviewed.transform[d.id]);
            const copy = await services.datasets.importBytes(await D.require('data/share-scan').copy(d.id, reviewed.transform[d.id] || {}), { name }, { quiet: true });
            try { services.files.download(await D.require('docgen/viewers').pageFor(copy.id), services.files.safeName(name, 'html')); } finally { await services.datasets.remove(copy.id, { quiet: true }); }
            published({ name: d.name });
          } catch (err) { fail(err); }
        }));
        // A comprehensive or a Swedish detailed plan as a folder of pages with its map and text (ui/share/plan-web), which reviews its own copy.
        const siteRows = store.get().datasets.filter((d) => d.plan && (d.plan.slag === 'oversiktsplan' || (d.plan.slag === 'detaljplan' && (!d.plan.land || d.plan.land === 'SE')))).map((d) => h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-truncate', text: D.require('data/kinds').nameAmong(d, every) }),
          ui.button({ label: t('planweb.make'), icon: 'globe', size: 'sm', title: t('planweb.make.tip', { name: D.require('data/kinds').nameAmong(d, every) }), 'data-planweb-open': d.id, onClick: () => D.ensure(['planweb'], () => D.require('ui/share/plan-web')).then((web) => web.create(ctx, d)).catch(fail) })));
        // All the detailed plans in one map (ui/share/plan-web-many), when there is more than one.
        const manyPlans = store.get().datasets.filter((d) => d.plan && d.plan.slag === 'detaljplan' && (!d.plan.land || d.plan.land === 'SE')).length > 1 ? h('div', {}, ui.button({ label: t('planweb.many.make'), icon: 'globe', size: 'sm', title: t('planweb.many.make.tip'), 'data-planweb-many': '', onClick: () => D.ensure(['planweb'], () => D.require('ui/share/plan-web-many')).then((web) => web.create(ctx)).catch(fail) })) : null;
        // A model as a folder of pages with the building in 3D and its drawings (ui/share/building-web), which reviews its own copy.
        const houseRows = store.get().datasets.filter((d) => d.kind === 'model' && !(d.model && d.model.format === 'dxf')).map((d) => h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-truncate', text: D.require('data/kinds').nameAmong(d, every) }),
          ui.button({ label: t('planweb.make'), icon: 'globe', size: 'sm', title: t('planweb.make.tip', { name: D.require('data/kinds').nameAmong(d, every) }), 'data-byggweb-open': d.id, onClick: () => D.ensure(['byggwebb'], () => D.require('ui/share/building-web')).then((web) => web.create(ctx, d)).catch(fail) })));
        // A Swedish plan to the national geodata platform's test environment (ui/share/ngp-dialog).
        const sendRows = store.get().datasets.filter((d) => d.plan && (d.plan.slag === 'oversiktsplan' || d.plan.slag === 'detaljplan') && (!d.plan.land || d.plan.land === 'SE')).map((d) => h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-truncate', text: D.require('data/kinds').nameAmong(d, every) }),
          ui.button({ label: t('ngpsend.make'), icon: 'upload', size: 'sm', title: t('ngpsend.make.tip', { name: D.require('data/kinds').nameAmong(d, every) }), 'data-ngpsend-open': d.id, onClick: () => D.ensure(['ngp'], () => D.require('ui/share/ngp-dialog')).then((m) => m.open(ctx, d)).catch(fail) })));
        // A dataset of BCF topics as an issues report, on a reviewed copy as the dataset pages are.
        const bcfIds = (await Promise.all(store.get().datasets.map((d) => D.require('data/facets').has(d.id, 'bcf').catch(() => false)))).map((b, i) => (b ? store.get().datasets[i] : null)).filter(Boolean);
        const issueRows = bcfIds.map((d) => row(d.name, async () => {
          try {
            const reviewed = await D.require('ui/share/review').review(ctx, [d.id], { to: { kind: 'page' } });
            if (!reviewed) return;
            const name = await D.require('data/share-scan').nameOf(d, reviewed.transform[d.id]);
            const copy = await services.datasets.importBytes(await D.require('data/share-scan').copy(d.id, reviewed.transform[d.id] || {}), { name }, { quiet: true });
            try { services.files.download(await D.require('docgen/issues-report').pageFor(copy.id), services.files.safeName(t('issues.report.file', { name }), 'html')); } finally { await services.datasets.remove(copy.id, { quiet: true }); }
            published({ name: d.name });
          } catch (err) { fail(err); }
        }));
        const docRows = docs.map((doc) => row(doc.name, async () => {
          if (!ds) { ui.toast.show(t('dela.publish.needs.dataset'), { kind: 'warn' }); return; }
          try { const review = D.require('ui/share/review'); const ok = doc.context ? await review.handover(ctx, doc, ds.id) : (await review.warn(ctx, [ds.id])) && {}; if (!ok) return; const res = await D.require('docgen/generate').generate(doc, ds.id, 'html', ok); services.files.download(res.blob, res.filename); published({ name: doc.name });
            // What the document could not show is told, as in Exportera: its place in the page is empty.
            if (toldLost) { toldLost.remove(); toldLost = null; }
            if (res.problems.length) { const lost = res.problems.join(' '); shell.log(lost, 'warn'); toldLost = ui.toast.show(lost, { kind: 'warn', timeout: 15000 }); } } catch (err) { fail(err); }
        }));
        // The material passport counts with the climate's categories: the earlier choices of the browser are offered here too (P-2570).
        const told = h('div', { hidden: '' });
        if (ds && ds.kind === 'model' && docs.some((d) => d.context === 'material-passport')) D.ensure(['analysera'], () => { replace(told, D.require('ui/analysis/climate-sources').told(ui, ds.id, { about: t('climate.earlier.passport', { name: ds.name }) }, () => {})); told.hidden = false; }).catch((err) => D.log('dela', err));
        replace(body, h('div', { class: 'dm-card dm-stack' },
          h('h3', { text: t('dela.publish.title') }),
          h('p', { class: 'dm-help', text: t('dela.publish.hint') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('site.action'), icon: 'globe', title: t('site.action.hint'), onClick: () => publishSite(dashes, docs).catch(fail) })),
          h('h4', { text: t('shell.datasets') }),
          h('p', { class: 'dm-help dm-small', text: t('dela.publish.datasets.help') }),
          datasetRows.length ? h('div', { class: 'dm-stack-sm' }, datasetRows) : h('p', { class: 'dm-help', text: t('dela.publish.none') }),
          ...(siteRows.length ? [h('h4', { text: t('planweb.open') }), h('p', { class: 'dm-help dm-small', text: t('planweb.open.help') }), h('div', { class: 'dm-stack-sm' }, siteRows), manyPlans] : []),
          ...(houseRows.length ? [h('h4', { text: t('byggweb.open') }), h('p', { class: 'dm-help dm-small', text: t('byggweb.open.help') }), h('div', { class: 'dm-stack-sm' }, houseRows)] : []),
          ...(sendRows.length ? [h('h4', { text: t('ngpsend.open') }), h('p', { class: 'dm-help dm-small', text: t('ngpsend.open.help') }), h('div', { class: 'dm-stack-sm' }, sendRows)] : []),
          ...(issueRows.length ? [h('h4', { text: t('dela.publish.issues') }), h('p', { class: 'dm-help dm-small', text: t('dela.publish.issues.help') }), h('div', { class: 'dm-stack-sm' }, issueRows)] : []),
          h('h4', { text: t('dela.publish.dashboards') }),
          dashRows.length ? h('div', { class: 'dm-stack-sm' }, dashRows) : h('p', { class: 'dm-help', text: t('dela.publish.none') }),
          h('h4', { text: t('dela.publish.documents') }), told,
          docRows.length ? h('div', { class: 'dm-stack-sm' }, docRows) : h('p', { class: 'dm-help', text: t('dela.publish.none') })));
      }

      /** The workspace or a selection as a site. Datasets go through the review on copies; what dashboards draw is warned about. */
      async function publishSite(dashes, docs) {
        const state = store.get();
        const { nameAmong } = D.require('data/kinds');
        const pick = (items, kind) => {
          const on = new Set(items.map((x) => x.id));
          const switches = items.map((item) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: nameAmong(item, items), checked: '', 'data-site-item': kind }));
            sw.addEventListener('change', () => { if (sw.checked) on.add(item.id); else on.delete(item.id); });
            return sw;
          });
          const all = (to) => { for (const [i, item] of items.entries()) { switches[i].checked = to; if (to) on.add(item.id); else on.delete(item.id); } };
          const allRow = items.length > 3 ? h('div', { class: 'dm-row-wrap', 'data-site-all': kind },
            ui.button({ title: t('tip.site.all'), label: t('api.picker.all'), size: 'sm', variant: 'ghost', onClick: () => all(true) }), ui.button({ title: t('tip.site.none'), label: t('api.picker.none'), size: 'sm', variant: 'ghost', onClick: () => all(false) })) : null;
          return { on, el: switches.length ? h('div', { class: 'dm-stack-sm' }, allRow, switches) : h('p', { class: 'dm-help', text: t('dela.publish.none') }) };
        };
        const own = docs.filter((d) => !d.builtin);
        const sets = pick(state.datasets, 'dataset'); const dashSet = pick(dashes, 'dashboard'); const docSet = pick(own, 'document');
        // What was written stays when the review after it is stopped, and is let go when the site is made or this dialog is closed.
        const titleIn = /** @type {any} */ (keepText('dela.site.title', h('dm-input', { label: t('site.title') }), t('site.default.title')));
        const descIn = /** @type {any} */ (keepText('dela.site.description', h('dm-input', { label: t('common.description') })));
        const forget = () => forgetText('dela.site.title', 'dela.site.description');
        const docData = /** @type {any} */ (h('dm-select', { label: t('site.document.dataset') }));
        docData.options = state.datasets.map((d) => ({ value: d.id, label: nameAmong(d, state.datasets) }));
        if (state.datasets.length) docData.value = (state.datasets.find((d) => d.id === state.selectedId) || state.datasets[0]).id;
        const ok = await ui.dialog.open({
          title: t('site.action'), size: 'lg', help: 'dela',
          body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('site.help') }), titleIn, descIn,
            h('h4', { text: t('shell.datasets') }), sets.el, h('h4', { text: t('dela.publish.dashboards') }), dashSet.el, h('h4', { text: t('dela.publish.documents') }), docSet.el, own.length && state.datasets.length ? docData : null),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('site.create'), variant: 'primary', value: true, primary: true, check: () => { if (sets.on.size || dashSet.on.size || docSet.on.size) return true; ui.toast.show(t('site.none'), { kind: 'warn' }); return false; } }],
        });
        if (ok !== true) { forget(); return; }
        const ids = Array.from(sets.on);
        const chosenDashes = dashes.filter((d) => dashSet.on.has(d.id));
        const chosenDocs = own.filter((d) => docSet.on.has(d.id));
        if (!ids.length && !chosenDashes.length && !chosenDocs.length) { ui.toast.show(t('site.none'), { kind: 'warn' }); return; }
        const review = D.require('ui/share/review');
        const reviewed = await review.review(ctx, ids, { open: true, to: { kind: 'site' } });
        if (!reviewed) return;
        // Dashboards and documents draw from the datasets as they are, so those are decided on with the facts.
        const behind = new Set(chosenDocs.length && docData.value ? [docData.value] : []);
        for (const dash of chosenDashes) for (const id of await drawnFrom(dash)) behind.add(id);
        if (behind.size && !(await review.warn(ctx, Array.from(behind)))) return;
        // The documents made for a handover have their own review, of their texts and names.
        const reviews = /** @type {Record<string, any>} */ ({});
        for (const doc of chosenDocs) if (doc.context && docData.value) { const ok = await review.handover(ctx, doc, docData.value); if (!ok) return; reviews[doc.id] = ok; }
        const copies = [];
        try {
          for (const id of ids) {
            const d = state.datasets.find((x) => x.id === id);
            copies.push(await services.datasets.importBytes(await D.require('data/share-scan').copy(id, reviewed.transform[id] || {}), { name: await D.require('data/share-scan').nameOf(d, reviewed.transform[id]) }, { quiet: true }));
          }
          const blob = await D.require('docgen/site').build({ title: titleIn.value.trim(), description: descIn.value.trim(), datasets: copies.map((c) => ({ id: c.id, name: c.name })), dashboards: chosenDashes, documents: chosenDocs, documentDataset: docData.value || null, reviews });
          services.files.download(blob, services.files.safeName(titleIn.value.trim() || t('site.default.title'), 'zip')); forget();
          shell.log(t('site.done', { name: titleIn.value.trim() }), 'ok');
          ui.toast.show(t('site.done', { name: titleIn.value.trim() }), { kind: 'ok', timeout: 8000 });
        } finally {
          for (const copy of copies) await services.datasets.remove(copy.id, { quiet: true });
        }
      }

      /** A dataset or its original to a project on an OpenCDE server; the panel keeps its sign-in while the tab is open. */
      async function renderCde(body) {
        const drawing = drawn;
        if (cdePanel) cdePanel.render();
        else {
          const cdeSend = D.require('ui/share/cde-send');
          await cdeSend.load();
          // Drawn again meanwhile: that drawing has the card, and taking it here would leave the page without it.
          if (drawing !== drawn) return;
          cdePanel = cdeSend.create(ctx, { dataset: selected });
          cdePanel.start().catch(fail);
        }
        replace(body, cdePanel.el);
      }
      /**
       * Ärenden: the BCF topics of the model chosen, as Bearbeta's issue panel lists them (its server, project, comments, status and
       * Spara som BCF), without the 3D view; Visa i modellen marks the elements of the topic chosen and opens Bearbeta.
       */
      async function renderIssues(body) {
        const drawing = drawn;
        const ds = selected();
        const kinds = D.require('data/kinds');
        if (!ds || kinds.of(ds) !== kinds.PROFILES.model || kinds.isDxf(ds)) {
          dropIssues();
          replace(body, h('p', { class: 'dm-help', 'data-dela-issues-none': '', text: t('dela.issues.nomodel') }));
          return;
        }
        if (issuesFor !== ds.id) {
          dropIssues();
          const mod = await D.ensure(['cde'], () => D.require('ui/bearbeta/model-issues'));
          if (drawing !== drawn || !slots) return;
          issuesFor = ds.id;
          issuesPanel = mod.create(ctx, ds, { select: (ids) => { issueIds = Array.isArray(ids) ? ids.slice() : []; if (issuesShow) issuesShow.toggleAttribute('disabled', !issueIds.length); } });
          issuesPanel.start().catch(fail);
        }
        const showButton = issuesShow = ui.button({ label: t('dela.issues.show'), icon: 'box', size: 'sm', title: t('dela.issues.show.hint'), disabled: issueIds.length ? null : '', 'data-dela-issues-show': '', onClick: () => showInModel(ds).catch(fail) });
        replace(body, h('div', { class: 'dm-row-wrap' }, showButton), issuesPanel.el);
      }
      /** The elements of the issue chosen as the model's selection, and Bearbeta opened on the model. @param {any} ds */
      async function showInModel(ds) {
        if (!issueIds.length) return;
        const made = await D.require('data/selection').setFromWhere(ds.id, `id in (${issueIds.map(() => '?').join(', ')})`, issueIds, t('dela.tabs.issues'));
        if (!made || !made.rowids.length) { ui.toast.show(t('dela.issues.missing'), { kind: 'info' }); return; }
        D.require('data/open-in').open({ store, shell }, ds.id);
      }
      function renderReceive(body) {
        const zone = h('dm-dropzone', { text: t('dela.receive.drop'), hint: t('dela.receive.drop.hint'), accept: '.zip', multiple: '', icon: 'package' });
        // Several packages are taken in one after the other, each with its own question.
        zone.addEventListener('dm-files', async (e) => { for (const f of /** @type {any} */ (e).detail.files) await share.receiveFile(ctx, f); });
        const urlIn = keepText('dela.receive.url', h('dm-input', { class: 'dm-grow', label: t('dela.receive.url'), placeholder: 'https://' }));
        const fetchBtn = ui.button({ title: t('tip.receive.fetch'), label: t('dela.receive.fetch'), icon: 'download', onClick: async () => {
          fetchBtn.loading = true;
          try { if (await share.receiveFile(ctx, await D.require('io/url-import').fetchFile(urlIn.value))) forgetText('dela.receive.url'); } catch (err) { fail(err); }
          fetchBtn.loading = false;
        } });
        urlIn.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter' && !fetchBtn.loading) fetchBtn.querySelector('button').click(); });
        replace(body, h('div', { class: 'dm-card dm-stack' },
          h('h3', { text: t('dela.receive.title') }),
          h('p', { class: 'dm-help', text: t('dela.receive.hint') }),
          zone,
          h('div', { class: 'dm-row-end' }, urlIn, fetchBtn)));
      }

      /**
       * The inspector describes the active tab: what a bundle holds, the GitHub settings, share support. Each is one part alone
       * (F589), without a heading, and what explains it is its tip (B-151).
       */
      async function renderInspector() {
        if (!slots) return;
        const lone = (id, content) => paneSections.render(slots.right, 'pane.right.dela', [{ id, content }]);
        if (tab === 'paket') {
          const [charts, dashes, docs, notebooks, scripts] = await Promise.all([
            D.require('viz/charts').list(), D.require('viz/dashboards').list(), D.require('docgen/documents').list(), D.require('analysis/notebooks').list(), services.idb.listScripts(),
          ]);
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('shell.datasets'), value: String(store.get().datasets.length) },
            { label: t('bundle.include.charts'), value: String(charts.length) },
            { label: t('bundle.include.dashboards'), value: String(dashes.length) },
            { label: t('bundle.include.documents'), value: String(docs.filter((d) => !d.builtin).length) },
            { label: t('bundle.include.notebooks'), value: String(notebooks.length) },
            { label: t('bundle.include.scripts'), value: String(scripts.length) },
          ];
          if (!slots || tab !== 'paket') return;
          kv.setAttribute('title', t('dela.inspector.paket'));
          lone('facts', kv);
        } else if (tab === 'github') {
          const cfg = await services.workspace.githubConfig();
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('github.repo'), value: cfg.repo || null },
            { label: t('github.branch'), value: cfg.branch || null },
            { label: t('github.path'), value: cfg.path || null },
            { label: t('github.last.push.label'), value: cfg.lastPush ? i18n.formatDateTime(cfg.lastPush) : null },
            { label: t('github.last.pull.label'), value: cfg.lastPull ? i18n.formatDateTime(cfg.lastPull) : null },
          ];
          if (!slots || tab !== 'github') return;
          kv.setAttribute('title', t('dela.inspector.github'));
          lone('facts', kv);
        } else if (tab === 'devices') {
          const peers = await D.require('platform/p2p').peers();
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [{ label: t('devices.peers.title'), value: String(peers.length) }];
          if (!slots || tab !== 'devices') return;
          kv.setAttribute('title', t('dela.inspector.devices'));
          lone('facts', kv);
        } else if (tab === 'share') {
          const ok = typeof navigator.share === 'function';
          lone('hint', paneSections.hint(ok ? t('dela.inspector.share.ok') : t('dela.inspector.share.no')));
        } else {
          const key = tab === 'publish' ? 'dela.inspector.publish' : tab === 'cde' ? 'dela.inspector.cde' : tab === 'issues' ? 'dela.inspector.issues' : 'dela.inspector.receive';
          lone('hint', paneSections.hint(t(key + '.short'), t(key)));
        }
      }

      // Command palette: every tab, and to create a bundle from anywhere.
      if (ctx.palette) {
        ctx.palette.register(() => TABS.map((id) => ({ id: 'share:' + id, label: t('dela.palette', { tab: t('dela.tabs.' + id) }), lead: t('dela.palette', { tab: '' }), group: t('mode.dela'), icon: TAB_ICONS[id], keywords: [t('mode.dela')], run: () => { store.set({ delaTab: id }); return shell.activate('dela'); } })));
        ctx.palette.register(() => [{ id: 'bundle', label: t('bundle.title'), hint: t('bundle.create'), group: t('palette.group.actions'), icon: 'package', run: () => { const mine = packed(); return share.shareBundle(ctx, mine.length ? { datasetIds: mine.map((d) => d.id) } : {}); } }]);
      }

      return { id: 'dela', activate, deactivate, get devicesPanel() { return devicesPanel; }, get issuesPanel() { return issuesPanel; }, get cdePanel() { return cdePanel; } };
    }
    return { createMode, TABS };
  });
})();
