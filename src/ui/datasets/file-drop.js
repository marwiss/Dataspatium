// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Files from the computer dropped on a folder or a storage place in Hantera's tree (P-327): read as Inhämta reads a mixed choice
 * (io/import sortFiles and runSorted: documents and pictures become collections, every other file a dataset of its own), and put
 * where they were dropped. A folder dropped keeps its subfolders. What needs a choice of its own (a QGIS project, a file no
 * importer knows) is named, for Inhämta. Into a place on the computer it goes through the review, as every dataset does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/file-drop', ['ui/i18n', 'io/import', 'data/datasets', 'ui/datasets/place-send', 'ui/share/bundle'], (i18n, importer, datasets, placeSend, bundle) => {
    const { t } = i18n;
    const pathOf = (f) => String((f && (f.webkitRelativePath || f.dmPath)) || '');
    /**
     * @param {any} ctx @param {File[]} files @param {{folder?: string, place?: string|null}} to
     * @returns {Promise<{ids: string[], own: string[], left: string[], failed: string[]}|null>} null when it was a package, which has its own dialog
     */
    async function bring(ctx, files, to) {
      if (!files.length) return null;
      if (files.length === 1 && /\.zip$/i.test(files[0].name) && (/\.(insamling|formular)\.zip$/i.test(files[0].name) || await importer.zipKind(files[0]) === 'bundle')) { await bundle.receiveFile(ctx, files[0]); return null; }
      const sorted = await importer.sortFiles(files);
      // A digital översiktsplan in several files is one plan, as Inhämta proposes.
      const groups = sorted.delivery && sorted.delivery.op ? [sorted.delivery] : sorted.groups;
      // One file can become several datasets (the layers of a GeoPackage), so what is made is heard of rather than returned.
      const made = [];
      const failed = []; const own = []; const pictures = /** @type {string[]} */ ([]); const notes = /** @type {string[]} */ ([]);
      const few = datasets.fewOpen();
      for (const group of groups) {
        const here = [];
        const stop = datasets.subscribe((type, meta) => { if (type === 'created' && meta && meta.id) here.push(meta.id); });
        let result;
        try { [result] = await importer.runSorted([group]); } finally { stop(); }
        if (result.error) { failed.push(`${group.files[0].name}: ${result.error}`); continue; }
        // One of the app's own files (a notebook, a chart) is no dataset and has no folder.
        if (result.own) { const r = result.own.record || {}; own.push(t('import.url.config.done', { kind: t('import.url.kind.' + result.own.kind), name: r.name || group.files[0].name }) + (r.left ? ' ' + r.left : '')); continue; }
        if (result.meta && result.meta.alsoPictures) pictures.push(...result.meta.alsoPictures);
        if (result.meta && result.meta.importNotes) notes.push(...result.meta.importNotes.map((n) => n.text));
        if (result.meta && result.meta.id && !here.includes(result.meta.id)) here.push(result.meta.id);
        const below = group.collection || groups[0] === sorted.delivery ? '' : pathOf(group.files[0]).split('/').slice(0, -1).join('/');
        const folder = datasets.normalizeFolder([to.folder || '', below].filter(Boolean).join('/'));
        for (const id of here) if (folder && (await datasets.get(id))) await datasets.updateMeta(id, { folder });
        made.push(...here);
        await few.trim();
      }
      few.stop();
      let ids = made;
      if (to.place && ids.length) { const sent = await placeSend.send(ids, to.place); if (sent) ids = sent.ids; }
      return { ids, own, left: groups[0] === sorted.delivery ? [] : sorted.skipped.map((f) => f.name), failed, pictures, notes };
    }
    /** What a drop became, as a line; '' when nothing was read. @param {any} result @param {string} where */
    const said = (result, where) => (result.ids.length ? t('datasets.drop.done', { n: i18n.formatNumber(result.ids.length), folder: where }) + ((result.pictures || []).length ? ' ' + t('import.pictures.with', { names: i18n.listOf(result.pictures, 5) }) : '') + (result.notes || []).slice(0, 5).map((x) => ' ' + x).join('') : '');
    return { bring, said };
  });
})();
