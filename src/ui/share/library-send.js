// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägg på servern in the panel Typer (P-532): a type library of the workspace put on the server the open model came from. The person
 * says whose it becomes (their own, the asset's, the organisation's) and whether it is a new library or the next version of one that
 * is there; a library that is itself a file of the same project can become the project's without being sent again. A file that is sent
 * goes through the review before sharing (ui/share/review), and it is the reviewed copy that goes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/library-send', ['ui/base', 'ui/basic', 'data/datasets', 'data/type-library', 'data/kinds'], (base, basic, datasets, typeLibrary, kinds) => {
    const { h, t, replace } = base;

    /** The library's file as it leaves: the review's choices applied in a copy, or the file as it is. */
    async function bytesOf(ctx, meta, transform) {
      const shareScan = D.require('data/share-scan'); const format = kinds.of(meta).wholeFormat;
      const out = shareScan.changes(transform) ? await shareScan.exportCopy(meta, format, transform, { filename: null }) : await ctx.services.exporter.exportDataset(meta.id, format);
      return new Uint8Array(await out.blob.arrayBuffer());
    }

    /** The choice in a dialog. @returns {Promise<{home: any, library: string|null, name: string}|null>} */
    async function choose(ctx, meta, homes, server) {
      const s = { home: 0, library: '', name: String(meta.name || '') };
      const body = h('div', { class: 'dm-stack-sm', 'data-library-send': '' });
      const label = (x) => t('library.send.to.' + x.level, { name: x.name });
      function draw() {
        const home = homes[s.home];
        const name = /** @type {any} */ (h('dm-input', { label: t('library.send.name'), 'data-library-send-name': '' }));
        name.value = s.name; name.addEventListener('input', () => { s.name = String(name.value || ''); });
        replace(body, h('p', { class: 'dm-help', text: t('library.send.hint', { library: meta.name, server }) }),
          basic.select(t('library.send.to'), homes.map((x, i) => ({ value: String(i), label: label(x) })), String(s.home), (v) => { s.home = Number(v) || 0; s.library = ''; draw(); }, { 'data-library-send-to': '' }),
          home.level === 'project' ? h('p', { class: 'dm-help dm-small', text: t('library.send.project.hint') })
            : basic.select(t('library.send.as'), [{ value: '', label: t('library.send.new') }].concat(home.kept.map((x) => ({ value: x.id, label: t('library.send.version', { name: x.name, n: String((x.version || 0) + 1) }) }))), s.library, (v) => { s.library = v; draw(); }, { 'data-library-send-as': '' }),
          home.level !== 'project' && !s.library ? name : null);
      }
      draw();
      const ok = await ctx.ui.dialog.open({ title: t('library.send.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('library.send.go'), variant: 'primary', value: true, primary: true }] });
      return ok === true ? { home: homes[s.home], library: s.library || null, name: s.name.trim() || String(meta.name) } : null;
    }

    /**
     * Puts a library of the workspace on the server of the open model. @param {any} ctx @param {string} libraryId the library's dataset
     * @param {string} modelId the open model @returns {Promise<string|null>} what was done, in words, or null when the person cancels
     */
    async function send(ctx, libraryId, modelId) {
      const where = await typeLibrary.serverOf(modelId);
      if (!where) throw new Error(t('model.types.server.none'));
      const opencde = D.require('api/families/opencde'); const libraries = D.require('api/families/opencde-libraries');
      if (!opencde.signedIn(where.connector)) throw new Error(t('model.types.server.signin'));
      const meta = await datasets.get(libraryId);
      const homes = await Promise.all((await libraries.homes(where.connector, where.project)).map(async (home) => Object.assign(home, { kept: await libraries.kept(where.connector, home).catch(() => []) })));
      // The library is a file of the project already: it becomes the project's library where it lies.
      const cde = meta && meta.source && meta.source.cde;
      const container = cde && cde.connectorId === where.connector.id && String(cde.projectId) === where.project && cde.documentId ? String(cde.documentId) : '';
      if (container) homes.unshift(/** @type {any} */ ({ level: 'project', name: String(cde.projectName || ''), url: '', kept: [] }));
      if (!homes.length) throw new Error(t('library.send.nowhere'));
      const choice = await choose(ctx, meta, homes, where.connector.name);
      if (!choice) return null;
      if (choice.home.level === 'project') { await libraries.publish(where.connector, where.project, container); return t('library.send.done.project', { name: meta.name }); }
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const reviewed = await review.review(ctx, [libraryId], { to: { kind: `library:${where.connector.id}` }, server: where.connector.id });
      if (!reviewed) return null;
      const tr = reviewed.transform[libraryId] || {}; const shareScan = D.require('data/share-scan');
      const bytes = await bytesOf(ctx, meta, tr); choice.name = await shareScan.inWords(meta, tr, choice.name);
      const fileName = String((meta.model && meta.model.file) || await shareScan.nameOf(meta, tr)).replace(/\.[^.]*$/, '').slice(0, 150) + '.ifc';
      await libraries.upload(where.connector, choice.home, { name: choice.name, fileName, bytes, library: choice.library });
      const kept = choice.library ? choice.home.kept.find((x) => x.id === choice.library) : null;
      return t('library.send.done', { name: kept ? kept.name : choice.name, to: t('library.send.to.' + choice.home.level, { name: choice.home.name }) });
    }
    return { send };
  });
})();
