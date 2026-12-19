// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Exempelmodeller, a source of Inhämta (decision F580): free IFC4 and IFC4X3 models from presets/presets.js `sampleModels`. Those
 * with an asset ship with the app and are imported as Exempeldata's are; the others are fetched on request through
 * platform/components: consent for 'components' (the host named), the pinned address with its commit, the bytes checked against
 * their SHA-256 before use and kept in IndexedDB (listed under Hantera's Komponenter). Every model shows where it comes from, its
 * licence and the credit the licence asks for, both here and in the dataset's description once it is imported.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/sample-models', ['ui/base', 'ui/basic', 'ui/overlays', 'presets', 'platform/components', 'platform/consent', 'ui/import/source-forms'],
    (base, basic, overlays, presets, components, consent, sourceForms) => {
      const { h, t, i18n, replace } = base;
      /** @returns {any[]} the catalogue, the shipped models first as presets.js lists them */
      const list = () => presets.sampleModels || [];
      const nameOf = (p) => (p.nameKey ? t(p.nameKey) : p.name);
      const descriptionOf = (p) => (p.descriptionKey ? t(p.descriptionKey) : p.description || '');
      const attributionOf = (p) => { const s = p.source || {}; return s.attributionKey ? t(s.attributionKey) : s.attribution || ''; };

      /**
       * What platform/components fetches for a model on request: its pinned address, SHA-256 and size, under 'components'.
       * @param {any} p a post with `remote` @returns {{id: string, urls: string[], sha256: string, size: number, label: string, purpose: string}}
       */
      function specOf(p) {
        return { id: 'sample-model:' + p.id, urls: [p.remote.url], sha256: p.remote.sha256, size: p.size, label: nameOf(p), purpose: 'components' };
      }
      /**
       * The credit that goes with the dataset: source, licence with its text's address, the credit and changes, and the source's page.
       * @param {any} p @returns {string}
       */
      function creditOf(p) {
        const s = p.source || {};
        return [
          s.publisher ? `${t('examples.source')}: ${s.publisher}` : '',
          s.license ? `${t('api.license')}: ${s.license}${s.licenseUrl ? ` (${s.licenseUrl})` : ''}` : '',
          attributionOf(p) ? `${t('examples.attribution')}: ${attributionOf(p)}` : '',
          s.url ? `${t('examples.link')}: ${s.url}` : '',
        ].filter(Boolean).join('\n');
      }
      /**
       * Import a sample model as a model dataset: the shipped file, or the pinned file fetched after consent and checked against its
       * SHA-256 (a wrong sum is refused with `integrity: true` and nothing is kept). The description carries the credit.
       * @param {any} p a post of `sampleModels`
       * @param {{fetch?: Function, onProgress?: Function, ask?: boolean}} [options] passed to platform/components (tests give `fetch`)
       * @returns {Promise<any>} the dataset's metadata
       */
      async function importModel(p, options = {}) {
        const importer = D.require('io/import');
        const description = `${descriptionOf(p)}\n\n${creditOf(p)}`;
        if (!p.remote) return importer.runPreset(p, { description });
        const bytes = await components.ensure(specOf(p), options);
        return importer.runPreset(p, { bytes, description, source: { file: p.remote.url, sha256: p.remote.sha256 } });
      }

      /**
       * The view in Inhämta's workspace: the shipped models, then those fetched on request, each with what it is, its source,
       * licence and credit, and Importera or Hämta och importera.
       * @param {any} ctx the mode context
       */
      function view(ctx) {
        const busy = new Set();
        /** @type {HTMLElement|null} */ let target = null;
        async function run(p) {
          if (busy.size) return;
          busy.add(p.id); draw();
          try {
            const meta = await importModel(p);
            ctx.shell.log(t('presets.done', { name: meta.name }), 'ok');
            overlays.toast.show(t('presets.done', { name: meta.name }), { kind: 'ok' });
          } catch (err) {
            if (!(err && err.name === 'ConsentError')) {
              const m = String((err && err.message) || err);
              ctx.shell.log(t('import.error', { message: m }), 'error');
              overlays.toast.show(m, { kind: 'error', timeout: 12000 });
            }
          }
          busy.delete(p.id); draw();
        }
        function imported(p) {
          const hits = ctx.store.get().datasets.filter((d) => d.source && d.source.preset === p.id);
          return hits.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || null;
        }
        function card(p) {
          const have = imported(p);
          const s = p.source || {};
          const host = p.remote ? consent.hostOf(p.remote.url) : '';
          return h('div', { class: 'dm-card dm-stack-sm', 'data-sample-model': p.id },
            h('div', { class: 'dm-row' }, h('h3', { class: 'dm-grow', text: nameOf(p) }), have ? h('dm-badge', { kind: 'ok', text: t('examples.imported') }) : null),
            h('div', { class: 'dm-row-wrap' },
              h('dm-badge', { text: p.schema }),
              h('dm-badge', { text: i18n.formatBytes(p.size) }),
              h('dm-badge', { kind: p.remote ? 'accent' : 'ok', text: p.remote ? t('samples.from', { host }) : t('samples.bundled.badge') })),
            h('p', { text: descriptionOf(p) }),
            sourceForms.provenance(p),
            s.licenseUrl && /^https:\/\//.test(s.licenseUrl) ? h('p', { class: 'dm-help dm-small' }, h('a', { href: s.licenseUrl, target: '_blank', rel: 'noopener', 'data-sample-license': p.id, text: t('samples.license.link', { license: s.license }) })) : null,
            h('div', { class: 'dm-row-wrap' },
              basic.button(p.remote
                ? { label: t('samples.fetch'), icon: 'download', loading: busy.has(p.id), disabled: busy.size > 0 && !busy.has(p.id), title: t('samples.fetch.hint', { host, size: i18n.formatBytes(p.size) }), 'data-sample-fetch': p.id, onClick: () => run(p) }
                : { label: t('common.import'), icon: 'download', loading: busy.has(p.id), disabled: busy.size > 0 && !busy.has(p.id), title: t('examples.import.hint'), 'data-sample-import': p.id, onClick: () => run(p) }),
              have ? sourceForms.openButton(ctx, have, { 'data-sample-open': p.id }) : null));
        }
        function draw() {
          if (!target) return;
          const all = list();
          replace(target,
            h('div', { class: 'dm-page-head' }, h('h1', null, ctx.ui.icon('box', 20), t('samples.title'))),
            h('p', { class: 'dm-help', text: t('samples.lead') }),
            h('h2', { text: t('samples.bundled') }),
            h('div', { class: 'dm-stack', 'data-sample-models': 'bundled' }, all.filter((p) => !p.remote).map(card)),
            h('h2', { text: t('samples.remote') }),
            h('p', { class: 'dm-help', text: t('samples.remote.lead') }),
            h('div', { class: 'dm-stack', 'data-sample-models': 'remote' }, all.filter((p) => p.remote).map(card)));
        }
        return {
          /** @param {HTMLElement} el */
          render(el) { target = el; draw(); },
          /** @param {HTMLElement} right */
          renderRight(right) { replace(right, h('h4', { text: t('samples.title') }), h('p', { class: 'dm-help', text: t('samples.right') })); },
          destroy() { target = null; },
        };
      }

      return { list, specOf, creditOf, importModel, view };
    });
})();
