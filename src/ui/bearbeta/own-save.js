// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Spara på den egna servern* in the model view's menu Data (P-2301): the model goes as the next version of its own copy on the
 * Dataregium of the person's own computer, with a few words if wanted, without going to Dela. The first time the project is chosen.
 * Without such a server among the sources the press leads to where it is added. Nothing is asked of a server before the press.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/own-save', ['ui/base', 'ui/basic', 'api/connectors', 'ui/sign-in', 'data/datasets'], (base, basic, connectors, signIn, datasets) => {
    const { t } = base;
    const LOOP = /^(https?:\/\/)?(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?(\/|$)/i;
    /** The model's home on its own server, in use or beside. @param {any} d */
    const homeOf = (d) => [d && d.source && d.source.cde, d && d.source && d.source.other].find((x) => x && x.documentId && x.connectorId && (x.own === true || LOOP.test(String(x.host || '')))) || null;
    /** The source of the server on this computer, when there is one. */
    const localSource = async () => (await connectors.list()).find((c) => c.family && c.family.type === 'opencde' && LOOP.test(String(c.baseUrl || ''))) || null;

    /** The menu's button. @param {any} ctx @param {any} ds the dataset as the view has it */
    function button(ctx, ds) {
      let id = String((homeOf(ds) || {}).connectorId || '');
      if (!id) localSource().then((c) => { if (c && !id) { id = c.id; signIn.prepare(id); } }, (err) => D.log('own-save', err));
      return basic.button({ label: t('ownsave.title'), icon: 'save', title: t('ownsave.tip'), 'data-model-own-save': '', 'data-menu-id': 'own-save',
        onClick: signIn.onPress(() => id, () => save(ctx, ds.id).catch((err) => { D.log('own-save', err); ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error' }); })) });
    }
    /** @param {any} ctx @param {string} datasetId @returns {Promise<boolean>} whether a version was made */
    async function save(ctx, datasetId) {
      const home = homeOf(await datasets.get(datasetId));
      const source = home ? await connectors.get(home.connectorId) : await localSource();
      if (!source) {
        if (await ctx.ui.dialog.confirm(t('ownsave.none'), { okLabel: t('cde.server.add') })) { ctx.store.set({ pendingImportSource: 'opencde' }); ctx.shell.activate('inhamta'); }
        return false;
      }
      await signIn.ensure(source.id, { connector: source });
      await D.ensure(['cde', 'dela']);
      return D.require('ui/datasets/server-send').create(ctx).saveOwn(await datasets.get(datasetId), source);
    }
    /** The shared document of a model that also has its own copy, or null. @param {any} d */
    const sharedOf = (d) => { const own = homeOf(d); return own && d.source.cde && d.source.other ? [d.source.cde, d.source.other].find((x) => x && x !== own && x.documentId && x.connectorId) || null : null; };
    /** The menu's button that joins the shared document's latest version into the model without changing home (P-2302); null without one. @param {any} ctx @param {any} ds */
    function latestButton(ctx, ds) {
      const shared = sharedOf(ds);
      if (!shared) return null;
      return basic.button({ label: t('cde.homes.latest'), icon: 'combine', title: t('cde.homes.latest.tip', { name: shared.connectorName || shared.host || '' }), 'data-model-shared-latest': '', 'data-menu-id': 'shared-latest',
        onClick: signIn.onPress(shared.connectorId, async () => {
          try {
            await D.ensure(['cde']); const view = D.require('ui/datasets/work-copies');
            await view.signIn(shared.connectorId, shared.host);
            await view.joinHere(ctx, ds.id, ds.name, shared.documentId);
          } catch (err) { D.log('own-save', err); ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        }) });
    }
    return { button, latestButton, save, homeOf, sharedOf };
  });
})();
