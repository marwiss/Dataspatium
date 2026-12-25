// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A dataset with two homes (P-2109, B-331): its own copy on the Dataregium of the person's own computer, saved as often as wanted and
 * approved by nobody, and the shared document on another server, which takes changes as proposals that someone else approves. `source.cde`
 * is the home in use, as before: versions, proposals, merges and comparisons go there. `source.other` is the other one, with the version
 * last taken from it. Changing home moves the two and nothing else; the model is the same, and no server is asked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/two-homes', ['data/datasets', 'api/families/opencde-local'], (datasets, local) => {
    const isDocument = (/** @type {any} */ cde) => !!(cde && cde.kind === 'document' && cde.connectorId && cde.documentId);
    /** Whether a home is on this computer; its host is kept with it. One read back from a server in the own network says so (data/home-link). @param {any} cde */
    const isOwn = (cde) => !!(cde && cde.own === true) || local.isLocal('http://' + String((cde && cde.host) || ''));
    /**
     * A dataset's source when it has become `cde`: the home it had on the other side (this computer or not) stays beside it.
     * @param {any} source @param {any} cde
     */
    function keep(source, cde) {
      const before = [source && source.cde, source && source.other].find((x) => isDocument(x) && x.own === true && x.connectorId === cde.connectorId && x.documentId === cde.documentId);
      if (before) cde = Object.assign({}, cde, { own: true });
      const next = Object.assign({}, source, { cde }); delete next.other;
      const beside = isDocument(cde) && [source && source.cde, source && source.other].find((x) => isDocument(x) && x.connectorId !== cde.connectorId && isOwn(x) !== isOwn(cde));
      if (beside) next.other = beside;
      return next;
    }
    /** The home not in use, or null. @param {any} d */
    const otherOf = (d) => (d && d.source && isDocument(d.source.cde) && isDocument(d.source.other) ? d.source.other : null);
    /** The other home comes into use. @param {string} id @returns {Promise<any>} the dataset, or null when it has one home only */
    async function change(id) {
      const meta = await datasets.get(id); const other = otherOf(meta);
      if (!other) return null;
      await datasets.updateMeta(id, { source: Object.assign({}, meta.source, { cde: other, other: meta.source.cde }) });
      return datasets.get(id);
    }
    return { keep, otherOf, change, isOwn };
  });
})();
