// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The server's work in the command palette (P-2435): share or publish a document, the project's information requirements, the change
 * proposals against the model and the control plan, found by the words a person writes. A command that cannot be used now says why
 * (`off`, P-915). Nothing is asked of a server before the command is run.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-commands', ['ui/base', 'api/connectors', 'platform/tier'], (base, connectors, tier) => {
    const { t } = base;
    /** People's own words for a command, in the language files with commas between (`find.command.<id>`, as `find.tool.<name>`). @param {string} id @returns {string[]} */
    const wordsOf = (id) => t('find.command.' + id).split(',').map((x) => x.trim()).filter(Boolean);
    const isServer = (/** @type {any} */ c) => !!(c && c.family && c.family.type === 'opencde');

    /** @param {any} ctx the mode's @returns {Promise<any[]>} */
    async function list(ctx) {
      const servers = (await connectors.list().catch(() => [])).filter(isServer);
      const { datasets, selectedId } = ctx.store.get(); const now = datasets.find((/** @type {any} */ d) => d.id === selectedId) || null;
      const cde = now && now.source && now.source.cde && now.source.cde.kind === 'document' && now.source.cde.documentId && now.source.cde.projectId ? now.source.cde : null;
      const model = !!now && now.kind === 'model' && !D.require('data/kinds').isDxf(now);
      const actions = () => D.ensure(['cde'], () => D.require('ui/datasets/server-actions'));
      const make = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {any} */ more) => { const words = wordsOf(id); return Object.assign({ id, label: t('cmd.' + id.replace('-', '.')), hint: t('cmd.' + id.replace('-', '.') + '.hint'), group: t('palette.group.actions'), icon, words, keywords: words }, more); };
      const off = servers.length ? {} : { off: t('cmd.server.off') };
      const out = [
        make('server-container', 'share-2', Object.assign({ run: async () => (cde ? (await actions()).openFor(ctx, { connectorId: cde.connectorId, projectId: cde.projectId, documentId: cde.documentId }) : (await actions()).pick(ctx)) }, off)),
        make('server-requirements', 'list-checks', Object.assign({ run: async () => (await actions()).pick(ctx, { what: 'requirements' }) }, off)),
      ];
      if (tier.shows('cde.bcf')) out.push(make('server-proposals', 'git-branch', Object.assign({ run: () => showProposals(ctx, now.id) }, servers.length ? (model && cde ? {} : { off: t('cmd.server.proposals.off') }) : off)));
      out.push(make('control-plan', 'square-check', Object.assign({ run: () => { ctx.store.set({ selectedId: now.id, openCheck: { datasetId: now.id, check: 'control-plan' } }); return ctx.shell.activate('kontrollera'); } }, model ? {} : { off: t('palette.off.model') })));
      return out;
    }

    /** The model in Bearbeta with the card of its proposals in view. @param {any} ctx @param {string} id */
    async function showProposals(ctx, id) {
      ctx.store.set({ selectedId: id }); await ctx.shell.activate('bearbeta');
      const begun = performance.now();
      const look = () => {
        const el = document.querySelector('[data-proposals] [data-proposals-fetch]');
        if (el) { const part = el.closest('dm-collapsible'); if (part && part.hasAttribute('closed')) part.removeAttribute('closed'); el.scrollIntoView({ block: 'center' }); /** @type {any} */ (el).focus(); return; }
        if (performance.now() - begun < 15000) { setTimeout(look, 200); return; }
        ctx.ui.toast.show(t('cmd.server.proposals.signin'), { kind: 'info' });
      };
      look();
    }
    return { list, wordsOf };
  });
})();
