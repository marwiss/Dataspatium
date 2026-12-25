// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Before a file goes up as the next version of its document without having been joined with the server's latest (P-166): the merge
 * failed, the latest could not be read, or the file is of a kind that is not merged here. The app always says which version the file
 * builds on, but only a Dataregium server is known to look at it: there the person may send all the same, and the server merges or
 * refuses. Any other server would take the file over someone else's version without a word, so there nothing goes, and the person is
 * told why and what to do.
 *
 *   ask(ui, connector, why)    -> { go, text }   something is known to be wrong
 *   clear(ui, connector, copy) -> boolean        nothing was merged: may it go?
 *   joined(ctx, connector, d, refused) -> dataset or null   what can be merged here, a model or a table, joined before it goes
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/version-guard', ['ui/base'], (base) => {
    const { h, t } = base;
    const family = () => D.ensure(['cde'], () => D.require('api/families/opencde'));
    /** Whether the server looks at the version a file builds on; a server that cannot be asked is taken not to. @param {any} connector */
    async function checksBase(connector) {
      const opencde = await family();
      return opencde.capabilities(connector).then((caps) => !!(caps && caps.present), (err) => { D.log('version-guard', err); return false; });
    }
    /**
     * Tell what is wrong and let the person send as a new version all the same, where the server guards the others' work, or stop.
     * @param {any} ui the shell's ui @param {any} connector
     * @param {{kind: 'merge'|'unread'|'newer', name: string, base: number, latest?: number, detail?: string}} why merge: the merge
     *   failed; unread: the latest version could not be read; newer: the server has a later version, and the file is not merged here
     * @returns {Promise<{go: boolean, text: string}>} text: what happened, in words, for the place it was sent from
     */
    async function ask(ui, connector, why) {
      const reason = t('cde.guard.' + why.kind, { latest: String(why.latest || '?'), base: String(why.base), detail: why.detail || '' });
      const guarded = await checksBase(connector);
      const got = await ui.dialog.open({ title: t(guarded ? 'cde.guard.title' : 'cde.guard.title.stop', { name: why.name }), size: 'sm', help: 'server#skicka-tillbaka',
        body: h('div', { class: 'dm-stack-sm', 'data-version-guard': guarded ? 'choice' : 'stop' }, h('p', { text: reason }),
          h('p', { text: t(guarded ? 'cde.guard.anyway.hint' : 'cde.guard.stop.hint', { base: String(why.base) }) })),
        actions: guarded ? [{ label: t('cde.guard.anyway'), value: 'send' }, { label: t('cde.guard.stop'), variant: 'primary', value: false, primary: true }]
          : [{ label: t('common.close'), variant: 'primary', value: false, primary: true }] });
      const go = guarded && got === 'send';
      return { go, text: reason + ' ' + t(go ? 'cde.guard.sent' : 'cde.guard.stopped', { base: String(why.base) }) };
    }
    /**
     * Whether a file that is not merged here may go up: always to a server that looks at the version it builds on, else only when that
     * version still is the latest. @param {any} ui @param {any} connector @param {{documentId: string, versionIndex: number, name: string}} copy
     * @returns {Promise<boolean>}
     */
    async function clear(ui, connector, copy) {
      if (await checksBase(connector)) return true;
      const opencde = await family();
      const base = Number(copy.versionIndex) || 0;
      let why = null;
      try {
        const got = await opencde.newerVersion(connector, { source: { cde: { documentId: copy.documentId, versionIndex: base } } });
        // No version in the answer says as little as no answer.
        if (!got.version) why = { kind: 'unread', detail: '–' };
        else if (got.newer) why = { kind: 'newer', latest: Number(got.version.version_index) };
      } catch (err) { why = { kind: 'unread', detail: String((err && err.message) || err) }; }
      return !why || (await ask(ui, connector, /** @type {any} */ (Object.assign({ name: copy.name, base }, why)))).go;
    }
    /**
     * A copy of a document is joined here with what came on the server since (data/work-copies) before it goes as its next version, so
     * that nobody's changes are written over: with conflicts left nothing goes. `refused`: the server found the conflicts when the
     * version came; otherwise a server that merges uploaded models itself is left to it. What cannot be joined goes only when the
     * person says so, and only where the server looks at the version it builds on.
     * @param {any} ctx @param {any} connector @param {any} d @param {boolean} refused @returns {Promise<any>} the dataset to send, or null when nothing is to go now
     */
    async function joined(ctx, connector, d, refused) {
      const opencde = await family();
      const work = D.require('data/work-copies'); const view = D.require('ui/datasets/work-copies'); const cde = d.source.cde;
      if (!work.mergeable(d) || !work.documentOf(d) || !opencde.signedIn(connector)) return refused ? null : d;
      const anyway = async (kind, latest, detail) => ((await ask(ctx.ui, connector, { kind, name: d.name, base: Number(cde.versionIndex), latest, detail })).go ? D.require('data/datasets').get(d.id) : null);
      const words = (err) => { D.log('version-guard', err); return String((err && err.message) || err); };
      let r = /** @type {any} */ (null);
      if (refused) r = await view.joinHere(ctx, d.id, d.name);
      else {
        if (!work.isTable(d) && await opencde.mergesUploads(connector)) return d;
        let newer = /** @type {any} */ (null);
        try { newer = await opencde.newerVersion(connector, d); } catch (err) {
          // A table's server that looks at the base says itself when the version collides.
          if (work.isTable(d) && await checksBase(connector)) return d;
          return anyway('unread', 0, words(err));
        }
        if (!newer.newer) return d;
        const latest = Number(newer.version.version_index);
        try { r = await view.joinHere(ctx, d.id, d.name); } catch (err) { return anyway('merge', latest, words(err)); }
        // No column tells the rows of the table apart: it cannot be joined here.
        if (r.state === 'key' && !r.keys.length) return anyway('merge', latest, t('tablejoin.nokey'));
      }
      return r.state === 'joined' || (r.state === 'same' && !refused) ? D.require('data/datasets').get(d.id) : null;
    }
    return { ask, clear, joined, checksBase };
  });
})();
