// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A dataset of BCF issues as a BCF file again (P-2881): the issues as the tables have them, with what has been changed here, their
 * comments, and the viewpoints and pictures of the file last read (data/bcf-merge itemsOf). Every way to it goes through the review before
 * sharing (ui/share/review saveBcf), whose choices are for the people, the texts and the pictures; cancelled there, there is no file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/bcf-file', ['data/datasets'], (datasets) => {
    const t = (k, p) => D.t(k, p);
    /** @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id) {
      const [merge, bcfXml] = await D.ensure(['cde'], () => [D.require('data/bcf-merge'), D.require('data/bcf-xml')]); const meta = await datasets.get(id);
      const got = await merge.itemsOf(id); if (!got.items.length) throw Object.assign(new Error(t('bcf.err.empty')), { told: true });
      const review = await D.ensure(['share'], () => D.require('ui/share/review'));
      const made = await review.saveBcf(null, { project: got.project.name || meta.name, file: meta.name, items: got.items, pictures: true, hold: true,
        build: (/** @type {string} */ author, /** @type {any[]} */ given) => bcfXml.write(given, { projectName: got.project.name, projectId: got.project.id, author, extensions: got.extensions }) });
      if (!made) throw Object.assign(new Error(t('export.bcf.cancelled')), { name: 'AbortError', refused: true });
      return { blob: made.blob, note: got.left ? t('export.bcf.documents', { n: got.left }) : '' };
    }
    return { make };
  });
})();
