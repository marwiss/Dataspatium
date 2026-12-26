// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The part of Koppla en AI-chatt for a chat on a tablet or a phone (P-2963): by a Dataregium source whose server says that it has the
 * relay on for the person signed in (api/relay). Turning it on asks first, then signs in for this alone. Here is also the question
 * before a new connection may run anything, also reading.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/relay', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/whole', 'api/remote', 'api/relay', 'api/connectors', 'api/families/opencde', 'platform/consent'], (base, basic, overlays, whole, remote, relay, connectors, opencde, consent) => {
    const { h, t } = base;
    /** The sources that offer it, once looked for; null before. @type {any[]|null} */
    let found = null; let looking = false;
    const sources = async () => (await connectors.list()).filter((/** @type {any} */ c) => opencde.isOpenCde(c) && opencde.signedIn(c));
    /** Asks each server the person is signed in to. */
    async function look() { const list = []; for (const c of await sources()) if (await relay.offered(c)) list.push(c); found = list; }

    /**
     * Whether a connection may use the app: the name is what the program says of itself, the server the one it comes by. @param {{name: string, server: string, signal?: AbortSignal}} what @returns {Promise<boolean>}
     */
    async function askClient(what) {
      const text = t('relay.client', { name: whole.seen(what.name), server: whole.seen(what.server) });
      const body = h('div', { class: 'dm-stack-sm', 'data-relay-client': '' }, text.split('\n').map((/** @type {string} */ line) => h('p', { class: 'dm-wrap-anywhere', text: line })));
      const yes = await overlays.dialog.open({ title: t('relay.client.title'), careful: 'relay.client', size: 'sm', body: (/** @type {(v: any) => void} */ done) => { if (what.signal) what.signal.addEventListener('abort', () => done(false), { once: true }); return body; }, actions: [{ label: t('common.cancel'), value: false }, { label: t('relay.client.yes'), variant: 'primary', value: true, primary: true }] });
      return yes === true;
    }
    /**
     * Turns the control on by a source's server, after the question; signs in for it when that is not done. @param {any} ctx @param {any} connector @param {{takeOver?: boolean, signIn?: any}} [options]
     * @returns {Promise<boolean>}
     */
    async function turnOn(ctx, connector, options = {}) {
      const server = connector.name || opencde.hostOf(connector.baseUrl);
      const [text, how] = options.takeOver ? D.require('ui/careful').of('relay.move', { server }) : D.require('ui/careful').of('relay.on', { server, host: opencde.hostOf(connector.baseUrl) });
      // The sign-in window opens in the press of the yes itself: Firefox blocks one that opens after something was awaited.
      let early = /** @type {Window|null} */ (null);
      const inPress = () => { if (!relay.signedIn(connector) && !(options.signIn && options.signIn.popup)) early = opencde.openLoginWindow(connector); return true; };
      if (!(await overlays.dialog.confirm(text, Object.assign({ check: inPress }, how)))) return false;
      let root = ''; const view = {}; // one yes to the internet question is enough, also when it is not kept
      await consent.during(async () => {
        try { await consent.require('opencde', { host: opencde.hostOf(connector.baseUrl), openView: view }); } catch (err) { if (early) early.close(); throw err; }
        root = await relay.endpoint(connector); if (!root) { if (early) early.close(); throw new Error(t('relay.err.refused')); }
        if (!relay.signedIn(connector)) await relay.signIn(connector, Object.assign({ window: early }, options.signIn));
      });
      await remote.setOn(false);
      await remote.setOn(true, { asked: true, openView: view, via: relay.transport(connector, { root, takeOver: options.takeOver }) });
      ctx.shell.log(t('relay.on', { server }), 'ok');
      return true;
    }
    const stateText = remote.relayText;

    /** The part of the dialog, or null when no server has it. @param {any} ctx @param {() => void} render draws the dialog again @param {(err: any) => void} fail @param {boolean} [second] another way stands above it, with the dialog's main button */
    function part(ctx, render, fail, second = false) {
      const s = remote.status(); const mine = s.way === 'relay';
      const head = h('h3', { text: t('relay.title') });
      if (s.on && mine) {
        return h('section', { class: 'dm-stack', 'data-relay': 'on' }, head,
          h('p', { role: 'status', 'data-relay-state': !s.connected ? 'waiting' : s.away ? 'away' : 'connected', text: stateText(s) }),
          h('p', { text: t('relay.ask', { server: s.name }) }),
          h('p', { text: s.clients.length ? t('chat.clients', { names: s.clients.join(', ') }) : t('chat.clients.none') }),
          h('div', null, basic.button({ label: t('relay.turnoff'), title: t('relay.turnoff.tip'), icon: 'x', 'data-relay-off': '', onClick: async () => { await remote.setOn(false); render(); } })),
          h('p', { class: 'dm-help dm-small', text: t('relay.sent', { server: s.name }) }));
      }
      // Opened from a folder the app cannot sign in to a server.
      if (!found && !/^https?:$/.test(location.protocol)) return null;
      if (!found) {
        if (!looking) { looking = true; void (async () => { try { if ((await sources()).length && (await consent.state('opencde')) === 'granted') await look(); else found = []; } catch (err) { D.log('relay', err); found = []; } finally { looking = false; if (found && found.length) render(); } })(); }
        return null;
      }
      if (!found.length) return null;
      const said = mine ? stateText(s) : '';
      return h('section', { class: 'dm-stack', 'data-relay': 'off' }, head, h('p', { text: t('relay.what') }),
        said ? h('p', { class: 'dm-warn dm-small', role: 'status', 'data-relay-state': s.reason, text: said }) : null,
        found.map((/** @type {any} */ c) => { const server = c.name || opencde.hostOf(c.baseUrl); const move = mine && s.reason === 'other' && s.name === server;
          return h('div', null, basic.button({ label: t(move ? 'relay.move.yes' : 'relay.turnon', { server }), title: t('relay.turnon.tip'), icon: 'smartphone', variant: second ? 'default' : 'primary', 'data-relay-on': c.id, onClick: async () => { try { if (await turnOn(ctx, c, { takeOver: move })) render(); } catch (err) { fail(err); } } })); }));
    }
    /** Looks again when the dialog opens: a server may have turned it on, and the person may have signed in. */
    function again() { found = null; }
    return { askClient, turnOn, part, look, again };
  });
})();
