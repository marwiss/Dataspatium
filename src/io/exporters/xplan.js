// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German plan as it is after changes in the app (P-2792): its XPlanGML with the changes made in the file's own text and everything
 * else as it came, or, for a plan that came in an XPlanArchiv, the archive with that one file written anew. What is said beside the
 * file: which objects were changed, whether the table says something the file does not carry, and what the app's own checks found.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/xplan', ['data/xplan-ops', 'data/xplan-check', 'data/dataset-files', 'platform/storage/zip', 'platform/turns', 'ui/bearbeta/xplan-form'], (ops, checks, files, zip, turns, form) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** @param {string} id the dataset @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id) {
      const file = await ops.fileOf(id); const list = await ops.changes(id); const [whole] = await files.list(id, files.ARCHIVE); let blob = await turns.blob(file.bytes, 'application/gml+xml');
      if (whole) { const got = await files.read(id, whole.name, files.ARCHIVE); if (!got) throw new Error(t('export.err.nofiles')); blob = await zip.replaceFile(await turns.blob(got.bytes, 'application/zip'), file.name, file.bytes); }
      const notes = [list.length ? t('xplan.export.changed', { n: list.length, list: list.slice(0, 8).map(form.lineOf).join('. ') + (list.length > 8 ? ' …' : '') }) : t('xplan.unchanged')];
      const apart = await ops.apart(id); if (apart) notes.push(t('xplan.export.apart', { n: apart })); const got = await checks.check(file.text); const wrong = got.findings.filter((/** @type {any} */ f) => f.level === 'wrong').length + got.more;
      notes.push(wrong ? t('xplan.export.wrong', { n: wrong }) : t('xplan.export.none')); return { blob, note: notes.join(' ') };
    }
    return { make };
  });
})();
