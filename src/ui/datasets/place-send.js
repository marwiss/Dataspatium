// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Datasets on their way to a folder on the computer (platform/storage/places), moved or copied by the tree's menu, a drag,
 * Klistra in or Hämta from a server (P-641): a file there can be read by others, so it goes through the review before sharing
 * (ui/share/review), once for all of them. What the review leaves as it is moves whole. Where the person has values
 * pseudonymised or taken out, a cleaned copy goes to the folder and the dataset stays unchanged where it lay. Back into the
 * browser, and a copy beside the original in the same folder, need no review: nothing leaves. Saved versions are not looked
 * through, so the person says whether they go with a dataset that moves whole (P-391).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/place-send', ['ui/i18n', 'ui/overlays', 'data/datasets'], (i18n, overlays, datasets) => {
    /**
     * @param {string[]} ids @param {string|null} placeId the folder, or null for the browser @param {{copy?: boolean}} [options]
     * @returns {Promise<{ids: string[], cleaned: number, undo: () => Promise<void>}|null>} the datasets now in the place, how many of
     *   them are cleaned copies, and what puts a move back (the cleaned copies in the trash); null when the person cancelled, and nothing has then moved
     */
    async function send(ids, placeId, options = {}) {
      const records = new Map((await datasets.list()).map((d) => [d.id, d]));
      const leaving = placeId ? ids.filter((id) => records.has(id) && records.get(id).place !== placeId) : [];
      let transform = {}; let versions = true;
      if (leaving.length) {
        const review = await D.ensure(['share'], () => D.require('ui/share/review'));
        const state = { datasets: Array.from(records.values()), trash: [] };
        const reviewed = await review.review({ ui: { dialog: overlays.dialog }, store: { get: () => state } }, leaving,
          { to: { kind: 'place:' + placeId }, versions: options.copy ? 0 : leaving.reduce((n, id) => n + (records.get(id).versions || []).filter((v) => !v.file).length, 0) });
        if (!reviewed) return null;
        transform = reviewed.transform; versions = reviewed.versions !== 'stay';
      }
      const out = []; let cleaned = 0;
      for (const id of ids) {
        const tr = transform[id]; const d = records.get(id) || {};
        if (tr && await D.ensure(['share'], () => D.require('data/share-scan').changes(tr))) { out.push((await sendCleaned(d, String(placeId), tr)).id); cleaned++; }
        else if (options.copy) out.push((await datasets.copyToPlace(id, placeId, (d.place || null) === placeId ? { name: i18n.t('datasets.tree.copy.name', { name: d.name }) } : {})).id);
        else { await datasets.moveToPlace(id, placeId, { versions }); out.push(id); }
      }
      const undo = async () => {
        for (let i = 0; i < out.length; i++) {
          if (out[i] !== ids[i]) { await datasets.trash([out[i]]); continue; }
          const d = records.get(ids[i]); const now = await datasets.get(ids[i]);
          if (!d || !now || now.trashed || (now.place || null) !== (placeId || null)) continue;
          await datasets.moveToPlace(d.id, d.place || null, { versions: (d.versions || []).filter((v) => v.file).map((v) => v.n) });
        }
      };
      return { ids: out, cleaned, undo };
    }
    /** A copy with the review's choices, put in the place; one that could not be written there is not left behind. */
    async function sendCleaned(d, placeId, tr) {
      const now = new Date().toISOString();
      const shareScan = await D.ensure(['share'], () => D.require('data/share-scan'));
      const bytes = await shareScan.copy(d.id, tr); const name = await shareScan.nameOf(d, tr);
      const meta = await datasets.importBytes(bytes, { name, folder: d.folder || '', tags: d.tags || [], createdAt: now, updatedAt: now }, { write: true, log: { action: 'copy', details: { from: d.id, name } } });
      try { return await datasets.moveToPlace(meta.id, placeId); }
      catch (err) { await datasets.remove(meta.id).catch(() => {}); throw err; }
    }
    return { send };
  });
})();
