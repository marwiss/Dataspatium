// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The addresses of an OpenCDE server, typed by the person when the server's own answers cannot be used (P-925): why they cannot, in
 * plain words, the fields for the version of the BCF API, the sign-in and the client id, and what to ask the vendor for. Used by the
 * source's view (ui/api/opencde-view), and the vendor's list also by the form that adds a source (ui/api/family-dialog).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/cde-addresses', ['ui/base', 'ui/basic', 'ui/overlays', 'api/families/opencde', 'api/families/opencde-answers', 'platform/files'], (base, basic, overlays, opencde, answers, files) => {
    const { h, t, replace } = base;

    /** What to ask the server's vendor for, folded unless `open`, with a button that copies it. @param {{open?: boolean}} [options] */
    function vendorBox(options = {}) {
      const lines = answers.vendorRequest(opencde.redirectUri());
      const copy = async () => {
        const text = [t('opencde.vendor.intro')].concat(lines.map((x) => '- ' + x)).join('\n');
        try { await files.copyText(text); overlays.toast.show(t('opencde.vendor.copied'), { kind: 'ok' }); } catch (_e) { overlays.toast.show(text, { timeout: 20000 }); }
      };
      return h('details', { class: 'dm-more', open: options.open ? '' : null, 'data-cde-vendor': '' }, h('summary', { text: t('opencde.vendor.title') }),
        h('div', { class: 'dm-stack-sm' },
          h('p', { class: 'dm-help dm-small', text: t('opencde.vendor.intro') }),
          h('ul', { class: 'dm-stack-xs' }, lines.map((x) => h('li', { class: 'dm-small dm-break', text: x }))),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('common.copy'), icon: 'copy', size: 'sm', title: t('opencde.vendor.copy.hint'), 'data-cde-vendor-copy': '', onClick: copy }))));
    }

    /**
     * The card of a source's addresses. `onChange(message)` is called when the source has other addresses.
     * @param {{connector: any, onChange: (message: string) => void, onProblem?: () => void}} api
     */
    function create(api) {
      const { connector } = api;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-cde-addresses': '' });
      const s = { busy: '', error: '', values: /** @type {any} */ (null) };
      const family = () => connector.family || {};
      /** The versions are asked for only when the server did not tell them, or the person typed them before. */
      const versionsKnown = () => !!family().bcfVersions && family().typed !== 'versions';
      function start() {
        const auth = connector.auth || {}; const typed = family().typed === 'versions';
        s.values = { clientId: auth.clientId || '', authUrl: auth.authUrl || '', tokenUrl: auth.tokenUrl || '', scope: auth.scope || '', bcfVersion: typed ? family().bcfVersion : '', documents: typed && opencde.hasDocuments(connector) };
      }
      function field(name, label, help, placeholder) {
        const input = /** @type {any} */ (h('dm-input', { label, help: help || null, placeholder: placeholder || '', 'data-cde-address': name }));
        input.value = s.values[name];
        input.addEventListener('input', () => { s.values[name] = input.value; });
        return input;
      }
      async function run(what, job) {
        if (s.busy) return;
        s.busy = what; s.error = ''; render();
        try { const message = await job(); s.busy = ''; start(); render(); api.onChange(message); } catch (err) {
          s.busy = ''; s.error = (err && err.message) || String(err); render();
          if (api.onProblem) api.onProblem();
        }
      }
      const save = () => run('save', async () => { await opencde.setAddresses(connector, s.values); return t('opencde.addresses.saved', { name: connector.name }); });
      const again = () => run('again', async () => { await opencde.askAgain(connector); return t('opencde.addresses.read', { name: connector.name }); });
      function render() {
        if (!s.values) start();
        const problem = family().problem;
        const why = problem ? answers.textOf(problem) : '';
        const version = versionsKnown() ? null : basic.select(t('families.field.bcfVersion'), [{ value: '', label: t('opencde.addresses.version.choose') }].concat(opencde.BCF_VERSIONS.map((v) => ({ value: v, label: 'BCF API ' + v }))), s.values.bcfVersion, (v) => { s.values.bcfVersion = v; }, { 'data-cde-address': 'bcfVersion' });
        let documents = null;
        if (version) {
          documents = /** @type {any} */ (h('dm-switch', { label: t('opencde.addresses.documents'), 'data-cde-address': 'documents' }));
          documents.checked = s.values.documents;
          documents.addEventListener('change', () => { s.values.documents = !!documents.checked; });
        }
        replace(el,
          h('strong', { text: t('opencde.addresses.title') }),
          why ? h('p', { class: 'dm-help', 'data-cde-problem': problem.reason, text: why }) : null,
          problem && problem.reason === 'unreadable' ? h('p', { class: 'dm-help dm-small', 'data-cde-bridge': '', text: t('opencde.addresses.bridge', { host: problem.host }) }) : null,
          h('p', { class: 'dm-help dm-small', text: t('opencde.addresses.hint') }),
          h('div', { class: 'dm-form-grid' }, version,
            field('authUrl', t('opencde.addresses.auth'), '', 'https://'), field('tokenUrl', t('opencde.addresses.token'), '', 'https://'),
            field('clientId', t('families.field.clientId')), field('scope', t('opencde.addresses.scope'), t('opencde.addresses.scope.hint'))),
          documents,
          s.error && s.error !== why ? h('p', { class: 'dm-error', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('opencde.addresses.save'), icon: 'save', size: 'sm', loading: s.busy === 'save', title: t('opencde.addresses.save.hint'), 'data-cde-addresses-save': '', onClick: save }),
            basic.button({ label: t('opencde.addresses.again'), icon: 'refresh-cw', size: 'sm', variant: 'ghost', loading: s.busy === 'again', title: t('opencde.addresses.again.hint'), 'data-cde-addresses-again': '', onClick: again })),
          vendorBox({ open: !(connector.auth && connector.auth.clientId) }));
      }
      return { el, render, state: s, save, again };
    }
    return { create, vendorBox };
  });
})();
