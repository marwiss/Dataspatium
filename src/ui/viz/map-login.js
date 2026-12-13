// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Inloggning for a map service (PLAN 27 b): a dialog where the person gives a host's login, Basic (user name and password) or
 * Bearer (a token), for this session or saved encrypted with the passphrase of the other keys (api/map-logins, api/secrets), or
 * forgets it. `button(getUrl)` is the button beside a WMS's or a tile template's address. A host that refuses its login for a
 * picture of the map is told in a toast with a button that opens the dialog (listening starts when the module is loaded).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/map-login', ['ui/base', 'ui/basic', 'ui/overlays', 'api/map-logins', 'api/secrets'], (base, basic, overlays, logins, secrets) => {
    const { h, t } = base;

    async function askPassphrase(title) {
      const input = /** @type {any} */ (h('dm-input', { type: 'password', label: t('api.key.passphrase'), help: t('api.key.passphrase.help') }));
      setTimeout(() => input.focus(), 0);
      const ok = await overlays.dialog.open({ title, body: input, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.ok'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? String(input.value || '') : null;
    }
    /**
     * The dialog for the host of an address. Resolves with what was done: 'use', 'save', 'forget', or null.
     * @param {string} url a service address or template @returns {Promise<string|null>}
     */
    async function open(url) {
      const host = logins.hostOf(url);
      if (!host) { overlays.toast.show(t('map.login.err.host'), { kind: 'warn' }); return null; }
      const had = logins.get(host);
      const saved = await logins.isPersisted(host);
      if (!had && saved && !secrets.isUnlocked()) {
        const pass = await askPassphrase(t('api.key.unlock'));
        if (pass !== null) { try { await secrets.unlock(pass); } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); } }
      }
      const now = logins.get(host) || { scheme: 'basic' };
      const state = { scheme: now.scheme };
      const user = /** @type {any} */ (h('dm-input', { label: t('map.login.username'), autocomplete: 'off', value: now.username || '', 'data-map-login': 'username' }));
      const password = /** @type {any} */ (h('dm-input', { label: t('map.login.password'), type: 'password', autocomplete: 'off', value: now.password || '', 'data-map-login': 'password' }));
      const token = /** @type {any} */ (h('dm-input', { label: t('map.login.token'), type: 'password', autocomplete: 'off', value: now.token || '', 'data-map-login': 'token' }));
      const fields = h('div', { class: 'dm-form-grid' });
      const show = () => base.replace(fields, state.scheme === 'basic' ? [user, password] : [token]);
      const scheme = basic.select(t('map.login.scheme'), logins.SCHEMES.map((s) => ({ value: s, label: t('map.login.scheme.' + s) })), state.scheme, (v) => { state.scheme = v; show(); }, { 'data-map-login': 'scheme' });
      show();
      const notes = [h('p', { class: 'dm-help', text: t('map.login.help', { host }) })];
      if (!logins.safe(url)) notes.push(h('p', { class: 'dm-error dm-small', 'data-map-login-unsafe': '', text: t('map.login.unsafe', { host }) }));
      const body = h('div', { class: 'dm-stack-sm', 'data-map-login-host': host }, ...notes, scheme, fields, h('p', { class: 'dm-help dm-xs', text: t('api.key.help') }));
      const actions = [{ label: t('common.cancel'), value: null }];
      if (had || saved) actions.push({ label: t('map.login.forget'), value: 'forget', variant: 'ghost' });
      actions.push({ label: t('api.key.save'), value: 'save' }, { label: t('api.key.use'), value: 'use', variant: 'primary', primary: true });
      const chosen = await overlays.dialog.open({ title: t('map.login.title', { host }), body, actions, help: 'kartor#inloggning-till-karttjänster' });
      if (!chosen) return null;
      const values = { scheme: state.scheme, username: String(user.value || ''), password: String(password.value || ''), token: String(token.value || '') };
      try {
        if (chosen === 'forget') await logins.forget(host);
        else if (chosen === 'use') logins.set(host, values);
        else {
          logins.set(host, values);
          const pass = await askPassphrase(t('api.key.save'));
          if (pass === null) return 'use';
          await logins.persist(host, values, pass);
        }
      } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); return null; }
      overlays.toast.show(t('map.login.done.' + chosen, { host }), { kind: 'ok' });
      return chosen;
    }
    /**
     * The button *Inloggning* beside an address; it opens the dialog for the address's host, and `onDone` follows a change.
     * @param {() => string} getUrl @param {() => void} [onDone]
     */
    function button(getUrl, onDone) {
      return basic.button({ label: t('map.login'), icon: 'key-round', size: 'sm', variant: 'ghost', title: t('map.login.tip'), 'data-map-login-open': '', onClick: async () => {
        const done = await open(getUrl());
        if (done && onDone) onDone();
      } });
    }
    // A picture refused by its host: said once per host and map, with a button for the login.
    // Tiles that sign in through an OpenCDE source are the source's: sign in there again (PLAN 0 d).
    logins.onRefused((host, _status, via) => {
      if (via) { overlays.toast.show(t('map.tiles.cde.refused', { host }), { kind: 'warn', timeout: 12000 }); return; }
      overlays.toast.show(t(logins.get(host) ? 'map.login.refused' : 'map.login.needed', { host }), { kind: 'warn', timeout: 12000, action: { label: t('map.login'), onClick: () => { open('https://' + host + '/'); } } });
    });
    return { open, button };
  });
})();
