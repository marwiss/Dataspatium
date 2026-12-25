// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Signing in on an OpenCDE server at the press that needs it (P-1215, P-1388), for every button whose work may begin with a sign-in.
 * Firefox blocks a window that opens after something has been awaited, and nearly all such work first reads the source and loads a group
 * of scripts. So `onPress` makes the button's handler: the source is read when the button is drawn, the window opens in the press
 * itself, and `ensure`, called first in the work, signs in with it. A window the work did not need is closed when the work is over.
 *
 * The window is for one source, so that none opens over the question about another host its sign-in uses (P-996), and none opens when
 * the person is signed in already or is signing in now. Work that asks the person something calls `ensure` before it asks: an empty
 * window would cover the question. tools/check_signin.py finds a button that signs in on its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/sign-in', ['api/connectors', 'platform/consent'], (connectors, consent) => {
    const t = (key, params) => D.t(key, params);
    /** The sources read beforehand, with the answers kept for their hosts. @type {Map<string, any>} */
    const known = new Map();
    /** @type {Map<string, Promise<void>>} */
    const reading = new Map();
    /** The window of a press whose work has not signed in yet, by source. @type {Map<string, Window>} */
    const windows = new Map();
    // A source changed: what was read of it is old.
    connectors.subscribe(() => { const ids = Array.from(known.keys()); known.clear(); reading.clear(); for (const id of ids) prepare(id); });

    const family = () => D.ensure(['cde'], () => D.require('api/families/opencde'));
    const close = (win) => { if (win && !win.closed) { try { win.close(); } catch (_e) { /* already gone */ } } };

    /** Read a source, so that its window can open in the press; asks nothing and calls no server. @param {string} id @param {boolean} [again] also when it is read already @returns {Promise<void>} */
    function prepare(id, again) {
      if (!id) return Promise.resolve();
      if (again || !reading.has(id)) {
        reading.set(id, (async () => {
          const c = await connectors.get(id);
          if (!c) { reading.delete(id); return; }
          await family();
          await D.require('api/families/opencde-answers').recall(c);
          known.set(id, c);
        })().catch((err) => { reading.delete(id); D.log('sign-in', err); }));
      }
      return /** @type {Promise<void>} */ (reading.get(id));
    }
    /** The empty window for a source, in the press; null when it is not read, needs none or has one. @param {string} id */
    function open(id) {
      const c = known.get(id);
      if (!c || windows.has(id)) return null;
      const opencde = D.require('api/families/opencde');
      return opencde.signedIn({ id }) || opencde.popupPending() ? null : opencde.openLoginWindow(c);
    }
    /**
     * Do a press's work with the source's window open when a sign-in is needed. Call it in the click, before anything is awaited.
     * @template T @param {string} id the source, '' for work that asks no server @param {() => T|Promise<T>} work @returns {Promise<T>}
     */
    async function press(id, work) {
      const win = id ? open(id) : null;
      if (win) windows.set(id, win);
      try { return await (id ? consent.during(work) : work()); } finally {
        if (win && windows.get(id) === win) { windows.delete(id); close(win); }
      }
    }
    /**
     * A button's handler whose work may sign in on the source. @param {string|(() => string)} source its id; a function when it is known at the press
     * @param {(...args: any[]) => any} work @returns {(...args: any[]) => Promise<any>}
     */
    function onPress(source, work) {
      const id = () => String((typeof source === 'function' ? source() : source) || '');
      prepare(id());
      return (...args) => press(id(), () => work(...args));
    }
    /**
     * The source, signed in: with the window of the press when it has one. The first thing the work does.
     * @param {string} id @param {{host?: string, opencde?: any, connector?: any}} [options] host: the server's name, for the message when its source is
     *   gone; opencde and connector: when the work has them already @returns {Promise<any>} the connector
     */
    async function ensure(id, options = {}) {
      const opencde = options.opencde || await family();
      const connector = options.connector || await connectors.get(id);
      if (!connector) throw new Error(t('cde.err.noconnector', { host: options.host || '' }));
      if (opencde.signedIn(connector)) return connector;
      if (!opencde.redirectUri()) throw new Error(t('issues.err.file'));
      let win = windows.get(connector.id) || null;
      windows.delete(connector.id);
      // Changed since it was read, and now with a host to ask about: no empty window over that question either.
      if (win) { await family(); if (D.require('api/families/opencde-answers').unasked(connector)) { close(win); win = null; } }
      try { await opencde.login(connector, win ? { window: win } : {}); } catch (err) { close(win); throw err; }
      return connector;
    }
    return { prepare, press, onPress, ensure };
  });
})();
