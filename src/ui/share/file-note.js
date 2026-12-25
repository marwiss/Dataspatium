// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One line in Exportera where files are saved as they came (a collection's originals, a plan's files and its delivery): how many comments
 * and tracked changes the Word and PDF files hold and whose names stand there, since the next one to send them on may not know (P-1708).
 * Hidden when there is nothing to tell. Nothing is changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/file-note', ['ui/base', 'data/file-marks', 'data/dataset-files', 'ui/share/review'], (base, fileMarks, datasetFiles, review) => {
    const { h, t } = base;
    /** The formats that carry the files as they are. */
    const FORMATS = ['document-originals', 'plan-original', 'plan-xplan', 'plan-delivery'];
    /** @param {any} ds @returns {HTMLElement} the line, shown once the files have been read */
    function create(ds) {
      const el = h('p', { class: 'dm-warn dm-small', 'data-file-note': '', hidden: true });
      datasetFiles.list(ds.id).then(async (list) => {
        const got = await fileMarks.lookAll(list.filter((f) => datasetFiles.ORIGINAL_KINDS.includes(f.kind)).map((f) => ({ name: f.name, size: f.size, read: async () => { const x = await datasetFiles.read(ds.id, f.name, f.kind); return x && x.bytes; } })));
        if (!got.comments && !got.changes && !got.names.length && !got.unread) return; el.textContent = review.marksWords(got) + ' ' + t('export.files.asis'); el.setAttribute('data-file-note', `${got.comments} ${got.changes}`); el.hidden = false;
      }).catch((err) => D.log('file-note', err));
      return el;
    }
    return { FORMATS, create };
  });
})();
