// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Dubbletter mellan modeller in Kontrollera: the chosen IFC model tried against other IFC models of the same building in
 * the workspace (analysis/federated), on the button, as the clash check is: the same GlobalId in more than one model, the same
 * element in two models and storeys of one name at different elevations. The findings show as a table with the model of each
 * element; a chosen finding goes to the inspector, with a button that opens each element in Bearbeta's model view. The findings
 * mark the elements of one model in the model view, and become BCF topics in a file or, for a model from a CDE, on the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/federated-card', ['ui/base', 'data/kinds', 'data/datasets', 'data/selection', 'analysis/federated', 'analysis/clash', 'platform/tier', 'ui/kinds/check-memory', 'ui/sign-in', 'ui/kinds/check-list'], (base, kinds, datasets, selection, federated, clash, tier, memory, signIn, checkList) => {
    const { h, t, i18n, replace } = base;
    const PREVIEW_ROWS = 2000;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);

    /**
     * @param {any} ctx shell context @param {any} ds the chosen model dataset
     * @param {{inspect?: (el: HTMLElement|null) => void}} [options] shows a chosen finding in the inspector (null: none chosen)
     * @returns {{el: HTMLElement, state: any, run: () => Promise<void>, refresh: () => void}}
     */
    function create(ctx, ds, options = {}) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'federated' });
      const s = { with: new Set(), threshold: Math.round(federated.THRESHOLD * 100), busy: false, progress: '', error: '', result: /** @type {any} */ (null) };
      let shown = ''; let touched = false;
      /** What the answer is of, when that is not what is chosen now. */
      const other = checkList.otherChoice({ 'data-federated-other': '' }, t('kontrollera.federated.run'), () => {
        const r = s.result; if (!r) return '';
        const of = withOf(r); const pct = Math.round(r.spec.threshold * 100);
        return of.length === s.with.size && of.every((m) => s.with.has(m.datasetId)) && pct === s.threshold ? '' : of.map((m) => m.name).concat(`${t('kontrollera.federated.threshold')}: ${fmt(pct)}`).join(' · ');
      });
      /** The models an answer tried this one against. @param {any} r */
      const withOf = (r) => r.models.filter((m) => m.datasetId !== ds.id);
      const others = () => store.get().datasets.filter((d) => d.id !== ds.id && kinds.of(d) === kinds.PROFILES.model && !kinds.isDxf(d));
      // The only other model is the one meant.
      if (others().length === 1) s.with.add(others()[0].id);
      const inspect = (x) => { if (options.inspect) options.inspect(x); };

      const run = () => memo.start();
      function draw() {
        const list = others();
        shown = list.map((d) => d.id).join('|');
        for (const id of Array.from(s.with)) if (!list.some((d) => d.id === id)) s.with.delete(id);
        const switches = list.map((d) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: d.name, 'data-federated-with': d.id }));
          sw.checked = s.with.has(d.id);
          sw.addEventListener('change', () => { if (sw.checked) s.with.add(d.id); else s.with.delete(d.id); touched = true; other.look(); });
          return sw;
        });
        const amount = /** @type {any} */ (h('dm-input', { type: 'number', min: '50', max: '100', step: '1', label: t('kontrollera.federated.threshold'), help: t('kontrollera.federated.threshold.help'), 'data-federated-threshold': '' }));
        amount.value = String(s.threshold);
        amount.addEventListener('change', () => { const v = Number(amount.value); if (Number.isFinite(v) && amount.value !== '') s.threshold = Math.min(100, Math.max(50, Math.round(v))); amount.value = String(s.threshold); touched = true; other.look(); });
        replace(el,
          h('h3', { text: t('kontrollera.federated') }),
          h('p', { class: 'dm-help', text: t('kontrollera.federated.help') }),
          list.length ? h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('kontrollera.federated.with') }), switches)
            : h('p', { class: 'dm-help dm-small', 'data-federated-none': '', text: t('kontrollera.federated.none') }),
          list.length ? h('div', { class: 'dm-row-wrap' }, amount, ui.button({ label: t('kontrollera.federated.run'), icon: 'copy', size: 'sm', loading: s.busy, title: t('kontrollera.federated.run.hint'), 'data-federated-run': '', onClick: run })) : null,
          s.busy ? h('dm-progress', { indeterminate: true, label: s.progress || t('kontrollera.federated.progress.start'), 'data-federated-progress': '' }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-federated-error': '', text: s.error }) : null,
          s.result && !s.busy ? [other.el, resultView(s.result)] : null);
        other.look();
      }
      /** The models in the workspace changed: the list of models to try against follows, unless a check is running. */
      function refresh() { if (!s.busy && others().map((d) => d.id).join('|') !== shown) draw(); }

      /** Two models with a shape at least are something to try; elements without one are left (G499). @param {any} r */
      const triedOf = (r) => { const drawn = r.models.filter((m) => m.elements); return { tried: drawn.length > 1 ? drawn.reduce((n, m) => n + m.elements, 0) : 0, left: r.missing || 0 }; };
      /** The counts per check, the buttons and the table of findings. */
      function resultView(r) {
        const bare = !triedOf(r).tried;
        const check = (key) => {
          const n = r.counts[key] || 0;
          return h('div', { class: 'dm-stack-xs', 'data-federated-check': key, 'data-federated-count': String(n) },
            h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('kontrollera.federated.check.' + key) }), h('dm-badge', bare && !n ? { text: t('modelquality.state.empty') } : { text: n ? fmt(n) : t('kontrollera.findings.none'), kind: n ? 'warn' : 'ok' })),
            h('p', { class: 'dm-help dm-xs', text: t('kontrollera.federated.check.' + key + '.help', { pct: fmt(Math.round(r.spec.threshold * 100)) }) }));
        };
        const none = !r.findings.length;
        const cde = ds.source && ds.source.cde;
        const elements = r.models.reduce((sum, m) => sum + (m.elements || 0), 0);
        const marks = r.models.filter((m) => federated.whereOf(r, m.datasetId)).map((m) => ui.button({ label: t('kontrollera.federated.mark', { name: m.name }), icon: 'scan-line', size: 'sm', title: t('kontrollera.federated.mark.hint'), 'data-federated-mark': m.datasetId, onClick: () => mark(r, m.datasetId) }));
        return h('div', { class: 'dm-stack-sm', 'data-federated-summary': '', 'data-federated-guids': String(r.counts.guid), 'data-federated-elements': String(r.counts.element), 'data-federated-storeys': String(r.counts.storey), 'data-federated-shared': String(r.shared) },
          h('p', { class: 'dm-help dm-small', text: t('kontrollera.federated.note', { n: fmt(elements), models: fmt(r.models.length), pairs: fmt(r.pairs), s: fmt(r.seconds) }) + (r.missing ? ' ' + t('kontrollera.federated.missing', { n: fmt(r.missing) }) : '') }),
          federated.KINDS.map(check),
          r.shared ? h('p', { class: 'dm-help dm-xs', 'data-federated-shared-note': '', text: t('kontrollera.federated.shared', { n: fmt(r.shared) }) }) : null,
          none ? null : h('div', { class: 'dm-row-wrap', 'data-federated-result': '' }, marks,
            ui.button({ label: t('clash.bcf'), icon: 'download', size: 'sm', title: t('kontrollera.federated.bcf.hint'), 'data-federated-bcf': '', onClick: () => saveBcf(r) }),
            cde && cde.connectorId && cde.projectId && tier.shows('cde.bcf', { server: cde.connectorId }) ? ui.button({ label: t('clash.send'), icon: 'upload', size: 'sm', title: t('kontrollera.federated.send.hint'), 'data-federated-send': '', onClick: signIn.onPress(cde.connectorId, () => sendTopics(r)) }) : null,
            ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('text.create.dataset.hint'), 'data-federated-dataset': '', onClick: () => createDataset(r) })),
          none ? null : tableView(r));
      }
      function rowsOf(r) {
        const out = federated.tableOf(r);
        return { columns: out.columns.map((c) => Object.assign(c, { label: t('federated.col.' + c.name) })), rows: out.rows.map((row) => { const copy = row.slice(); copy[0] = t('federated.kind.' + row[0]); return copy; }) };
      }
      function tableView(r) {
        const out = rowsOf(r);
        const table = /** @type {any} */ (h('dm-table', { 'data-federated-table': '', 'aria-label': t('kontrollera.federated.table') }));
        table.setData({ columns: out.columns.map((c) => ({ key: c.name, label: c.label, type: c.type })), rowCount: Math.min(out.rows.length, PREVIEW_ROWS), rowProvider: async (start, count) => out.rows.slice(start, start + count) });
        table.addEventListener('dm-row', (e) => { const f = r.findings[/** @type {any} */ (e).detail.index]; inspect(f ? findingView(f, r) : null); });
        return h('div', { class: 'dm-table-wrap' }, table);
      }
      /** One finding in the inspector: every value it has, the rule, and a button per side that opens the element in Bearbeta. */
      function findingView(f, r) {
        const row = federated.tableOf({ findings: [f] }).rows[0];
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = federated.COLUMNS.map((c, i) => [c, row[i]]).filter(([, v]) => v !== null && v !== undefined && v !== '')
          .map(([c, v]) => ({ label: t('federated.col.' + c.name), value: c.name === 'slag' ? t('federated.kind.' + v) : c.type === 'number' ? i18n.formatNumber(v) : String(v) }));
        const open = (key) => {
          const sd = f[key];
          if (sd.id === null || !store.get().datasets.some((d) => d.id === sd.datasetId)) return null;
          return ui.button({ label: t('kontrollera.federated.show', { name: sd.model }), icon: 'box', size: 'sm', title: t('kontrollera.federated.show.hint'), 'data-federated-show': key, onClick: () => {
            D.require('data/open-in').open({ store, shell }, sd.datasetId, { openElement: { datasetId: sd.datasetId, id: sd.id } });
          } });
        };
        // One part alone in the inspector (F589): no heading, and what the check means is the tip of the facts (B-151).
        kv.setAttribute('title', t('kontrollera.federated.check.' + f.kind + '.help', { pct: fmt(Math.round(r.spec.threshold * 100)) }));
        return h('div', { class: 'dm-stack-sm', 'data-federated-finding': f.kind },
          h('div', null, h('dm-badge', { text: t('kontrollera.federated.check.' + f.kind), kind: 'warn' })),
          kv,
          h('div', { class: 'dm-row-wrap' }, open('a'), open('b')));
      }
      async function mark(r, datasetId) {
        const where = federated.whereOf(r, datasetId);
        const made = where ? await selection.setFromWhere(datasetId, where, [], t('kontrollera.federated')) : null;
        if (!made) { ui.toast.show(t('selection.none'), { kind: 'info' }); return; }
        ui.toast.show(t('selection.made', { n: fmt(made.rowids.length) }), { kind: 'ok' });
        D.require('data/open-in').open({ store, shell }, datasetId);
      }
      function colors() {
        const tk = D.require('viz/theme').tokens();
        const hex = (v) => String(v || '').replace(/^#/, '').toUpperCase();
        return { a: hex(tk.error), b: hex(tk.warn) };
      }
      async function saveBcf(r) {
        try {
          const saved = await (await D.ensure(['share'], () => D.require('ui/share/review'))).saveBcf(ctx, { project: ds.name, file: `${ds.name} ${D.inline(t('kontrollera.federated'))}`, cde: ds.source && ds.source.cde,
            build: (author) => federated.bcfFile(r, { t, projectName: ds.name, scope: clash.scopeOf(ds), colors: colors(), author }) });
          if (!saved) return;
          const done = t('kontrollera.federated.bcf.saved', { n: fmt(r.findings.length), name: saved.name }); shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** One topic per finding in the model's project on the server, with a viewpoint where the finding has a place. */
      async function sendTopics(r) {
        const cde = ds.source.cde;
        try {
          const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
          const connector = await signIn.ensure(cde.connectorId, { host: cde.host, opencde });
          const ok = await ui.dialog.confirm(...D.require('ui/careful').of('clash.send', { n: fmt(r.findings.length), project: cde.projectName || cde.projectId, host: cde.host }));
          if (!ok) return;
          const ext = (await opencde.extensions(connector, cde.projectId).catch(() => null)) || {};
          const pick = (list, ...wanted) => { const l = Array.isArray(list) ? list : []; for (const w of wanted) { const x = l.find((v) => w.test(String(v))); if (x) return x; } return l[0] || null; };
          const type = pick(ext.topic_type, /dubblett|duplicate/i, /clash|kollision|krock/i); const status = pick(ext.topic_status, /open|öppen/i);
          const paint = colors();
          // Each topic tied to the model's file when the server allows it (BCF 3.3.3).
          const file = await opencde.modelFile(connector, cde.projectId, cde, D.require('data/bcf-xml').headerOf(ds)[0]).catch(() => null);
          // What was sent before, by this check, as a clash or in a group of clashes, is there already and is not made again (P-1213, P-1335).
          const scope = clash.scopeOf(ds); const before = await federated.sentBefore(opencde, connector, cde.projectId, r.findings, scope); const fresh = r.findings.filter((f) => !before.has(f));
          const issueOf = async (f) => Object.assign(federated.topicText(f, t), { guids: await federated.guidsOf(f, scope), viewpoint: federated.viewpointOf(f, paint) });
          const { sent, known } = await clash.sendIssues(opencde, connector, cde.projectId, fresh, issueOf, { type, status, file, ext,
            onLinkFailed: (err) => shell.log(t('issues.files.failed', { message: String((err && err.message) || err) }), 'warn'),
            onProgress: (n) => { if (n % 5 === 0) shell.log(t('clash.send.progress', { done: fmt(n), total: fmt(fresh.length) }), 'info'); } });
          const already = before.size + known; const done = t('clash.send.done', { n: fmt(sent), project: cde.projectName || cde.projectId });
          shell.log(done, 'ok'); ui.toast.show(done, { kind: 'ok' });
          if (already) shell.log(t('federated.send.known', { n: already, project: cde.projectName || cde.projectId }), 'info');
        } catch (err) {
          const msg = String((err && err.message) || err);
          shell.log(msg, 'error'); ui.toast.show(msg, { kind: 'error' });
        }
      }
      const createDataset = (r) => checkList.saveTable(ctx, ds, { title: t('kontrollera.federated'), ...rowsOf(r), description: t('kontrollera.federated.help'), source: { kind: 'derived', beside: true } });

      draw();
      const memo = memory.of(el, ds, 'federated', { state: s, draw, shell, found: (r) => memory.counted(r.findings.length, triedOf(r)),
        read: async ({ tell }) => {
          const chosen = others().filter((d) => s.with.has(d.id)).map((d) => d.id); if (!chosen.length) throw new Error(t('kontrollera.federated.pick'));
          return federated.run({ datasetIds: [ds.id].concat(chosen), threshold: s.threshold / 100 }, { onProgress: (p) => tell(p.phase === 'geometry' ? t('clash.progress.geometry', { n: fmt(p.done) })
            : p.total ? t('kontrollera.federated.progress.pairs', { done: fmt(p.done), total: fmt(p.total) }) : t('kontrollera.federated.progress.start')) });
        },
        told: (x) => { s.progress = x; const bar = el.querySelector('[data-federated-progress]'); if (bar) bar.setAttribute('label', x); },
        // An answer from before comes with the models it is of, unless others have been chosen since.
        kept: (r) => { if (!touched) { s.with = new Set(withOf(r).map((m) => m.datasetId)); s.threshold = Math.round(r.spec.threshold * 100); } return r; },
        show: (r) => { s.result = r; s.progress = ''; if (!r && el.isConnected) inspect(null); },
        done: (r) => shell.log(t('kontrollera.federated.done', { n: fmt(r.findings.length), models: fmt(r.models.length), s: fmt(r.seconds) }), 'ok') });
      return { el, state: s, run, refresh };
    }
    return { create };
  });
})();
