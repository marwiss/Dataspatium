// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Credentials panel for a connector: enter a key for this session, save it encrypted with a
 * passphrase, unlock saved keys, forget. Shown only for connectors whose auth type needs credentials.
 * A connector whose file hosts also take a user name and password (`files.basic`, api/auth fileLogin) gets those two
 * optional fields under their own heading; they are kept and saved with the key.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/auth-panel', ['ui/base', 'ui/basic', 'ui/overlays', 'api/auth', 'api/secrets'], (base, basic, overlays, auth, secrets) => {
    const { h, t, replace } = base;

    /**
     * @param {any} connector
     * @param {{onChange?: Function, quiet?: boolean, login?: boolean}} [hooks] quiet: plain buttons, for views that already have
     *   their primary button; login: open with the file hosts' login fields shown (the file host refused the key)
     */
    function create(connector, hooks = {}) {
      const main = hooks.quiet ? 'default' : 'primary';
      const el = h('div', { class: 'dm-card dm-stack-sm dm-auth-panel' });
      let editing = !!hooks.login && auth.hasCredentials(connector);
      let persisted = false;
      const fields = auth.requiredFields(connector.auth);
      const loginFields = auth.fileLoginFields(connector);
      const loginHosts = auth.fileLoginHosts(connector).join(', ');
      const unsubscribe = secrets.subscribe(() => render());
      secrets.isPersisted(connector.id).then((p) => { persisted = p; render(); });

      function render() {
        const has = auth.hasCredentials(connector);
        const status = has ? (persisted ? t('api.key.status.saved') : t('api.key.status.session')) : (persisted ? t('api.key.status.locked') : t('api.key.status.missing'));
        const nodes = [h('div', { class: 'dm-row' }, h('strong', { text: t('api.auth') }), h('dm-badge', { kind: has ? 'ok' : 'warn', text: status }))];
        if (connector.auth && connector.auth.help) nodes.push(h('p', { class: 'dm-help', text: connector.auth.help }));
        if (!has && persisted && !editing) nodes.push(h('div', { class: 'dm-row' }, basic.button({ label: t('api.key.unlock'), title: t('tip.key.unlock'), icon: 'lock', variant: main, onClick: unlock }), basic.button({ label: t('api.key.use'), title: t('tip.key.session'), onClick: () => { editing = true; render(); } })));
        if ((!has && !persisted) || editing) {
          const current = secrets.get(connector.id) || {};
          const inputs = fields.map((f) => { const inp = /** @type {any} */ (h('dm-input', { label: f.label, type: f.secret ? 'password' : 'text', autocomplete: 'off' })); if (current[f.key]) inp.value = current[f.key]; return [f, inp]; });
          const logins = loginFields.map((f) => { const inp = /** @type {any} */ (h('dm-input', { label: f.label, type: f.secret ? 'password' : 'text', autocomplete: 'off', 'data-file-login': f.key })); if (current[f.key]) inp.value = current[f.key]; return [f, inp]; });
          const values = () => {
            const out = {};
            for (const [f, inp] of inputs) { out[f.key] = inp.value.trim(); if (!out[f.key]) throw new Error(t('op.missing', { fields: f.label })); }
            // The file hosts' login: both or neither; the password as typed.
            const missing = logins.filter(([, inp]) => !inp.value.trim());
            if (missing.length && missing.length < logins.length) throw new Error(t('op.missing', { fields: missing.map(([f]) => f.label).join(', ') }));
            if (!missing.length) for (const [f, inp] of logins) out[f.key] = f.secret ? inp.value : inp.value.trim();
            return out;
          };
          nodes.push(h('div', { class: 'dm-form-grid' }, inputs.map(([, inp]) => inp)));
          if (logins.length) {
            nodes.push(h('details', { class: 'dm-more', open: !!(hooks.login || current.fileUser), 'data-file-login-section': '' },
              h('summary', { text: t('api.files.login', { hosts: loginHosts }) }),
              h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help', text: t('api.files.login.help', { hosts: loginHosts }) }), h('div', { class: 'dm-form-grid' }, logins.map(([, inp]) => inp)))));
          }
          nodes.push(h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('api.key.use'), title: t('tip.key.session'), icon: 'check', variant: main, onClick: () => { try { secrets.set(connector.id, values()); auth.clearToken(connector.id); editing = false; render(); if (hooks.onChange) hooks.onChange(); } catch (err) { overlays.toast.show(String(err.message || err), { kind: 'warn' }); } } }),
            basic.button({ label: t('api.key.save'), title: t('tip.key.save'), icon: 'save', onClick: async () => { try { const v = values(); const pass = await overlays.dialog.passphrase(t('api.key.save'), { fresh: await secrets.isNew() }); if (pass === null) return; await secrets.persist(connector.id, v, pass); auth.clearToken(connector.id); persisted = true; editing = false; render(); overlays.toast.show(t('api.key.saved.toast'), { kind: 'ok' }); if (hooks.onChange) hooks.onChange(); } catch (err) { overlays.toast.show(String(err.message || err), { kind: 'warn' }); } } }),
            editing ? basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), variant: 'ghost', onClick: () => { editing = false; render(); } }) : null,
            connector.auth && connector.auth.signupUrl ? basic.button({ title: t('tip.open.page'), label: t('api.key.signup'), icon: 'external-link', variant: 'ghost', onClick: () => window.open(connector.auth.signupUrl, '_blank', 'noopener') }) : null));
          nodes.push(h('p', { class: 'dm-help', text: t('api.key.help') }));
        } else if (has) {
          nodes.push(h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.key.change'), label: t('api.key.change'), size: 'sm', onClick: () => { editing = true; render(); } }),
            basic.button({ label: t('api.key.forget'), title: t('tip.key.forget'), size: 'sm', variant: 'ghost', icon: 'trash-2', onClick: async () => { await secrets.forget(connector.id); persisted = false; auth.clearToken(connector.id); render(); if (hooks.onChange) hooks.onChange(); } })));
        }
        replace(el, nodes);
      }
      async function unlock() {
        const pass = await overlays.dialog.passphrase(t('api.key.unlock'));
        if (pass === null) return;
        try { const n = await secrets.unlock(pass); overlays.toast.show(t('api.key.unlocked', { n }), { kind: 'ok' }); render(); if (hooks.onChange) hooks.onChange(); } catch (err) { overlays.toast.show(String(err.message || err), { kind: 'error' }); }
      }
      render();
      return { el, destroy: unsubscribe, render };
    }
    /**
     * The panel with the file hosts' login (`files.basic`) in a dialog, when such a host refused the key's token. Resolves true when
     * the login is entered. @param {any} connector
     * @param {{product?: string, why?: string, attrs?: Record<string, string>}} [opts] product: what the account must have ordered; why: the text above the
     *   panel in place of the general one
     * @returns {Promise<boolean>}
     */
    async function askFileLogin(connector, opts = {}) {
      let panel = null;
      const host = auth.fileLoginHosts(connector).join(', ');
      const done = await overlays.dialog.open({
        title: t('ortho.se.login.title'),
        help: 'kartor#ortofoton-och-andra-bilder',
        body: (finish) => {
          panel = create(connector, { login: true, onChange: () => { if (auth.hasFileLogin(connector)) finish(true); } });
          return h('div', Object.assign({ class: 'dm-stack-sm', 'data-file-login-ask': '' }, opts.attrs || {}), h('p', { class: 'dm-help', text: opts.why || t('api.files.login.why', { host, product: opts.product || t('api.files.product') }) }), panel.el);
        },
        actions: [{ label: t('common.cancel'), value: false }],
      });
      if (panel) panel.destroy();
      return done === true && auth.hasFileLogin(connector);
    }
    return { create, askFileLogin };
  });
})();
