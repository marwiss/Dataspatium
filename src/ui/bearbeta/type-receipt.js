// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The receipt after a change of type (P-987): one quiet line under the preview's counts in Ändringar, and in the word at the approval.
 * The two plans are read (data/ifc-step, in its worker) only when a step changes a type; without them the line stays away.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-receipt', ['ui/base', 'data/type-receipt'], (base, receipt) => {
    const { t, i18n } = base;
    /** The most rooms named; the rest are counted. */
    const MOST = 3;
    const size = (v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    /** The receipt as a line. @param {any} got data/type-receipt's @returns {string} */
    function words(got) {
      if (!got) return '';
      const fills = got.fills ? [t('typereceipt.fills', { n: got.fills }), got.resized ? t('typereceipt.resized', { n: got.resized }) : t('typereceipt.resized.none')] : [];
      if (!got.elements) return fills.join(' ');
      const named = got.rooms.slice(0, MOST).map((r) => t('typereceipt.room', { name: r.name || t('typereceipt.noname'), from: size(r.from), to: size(r.to) }));
      if (got.rooms.length > MOST) named.push(t('near.more', { n: got.rooms.length - MOST }));
      return [t('typereceipt.elements', { n: got.elements }), got.openings ? t('typereceipt.openings', { n: got.openings }) : '', got.lost ? t('typereceipt.lost', { n: got.lost }) : '',
        named.length ? t('typereceipt.rooms', { n: got.rooms.length, list: named.join(', ') }) : t('typereceipt.rooms.none'), ...fills].filter(Boolean).join(' ');
    }
    /**
     * The line for a preview, or '' when no step changes a type or the plans cannot be read.
     * @param {string} datasetId @param {any[]} ops @param {{report: any, bytes: Uint8Array}} preview @returns {Promise<string>}
     */
    async function read(datasetId, ops, preview) {
      if (!receipt.has(ops) || !preview.bytes) return '';
      try {
        const file = await D.require('data/model').original(datasetId); if (!file) return '';
        const step = D.require('data/ifc-step'); const before = await step.plan(file.bytes); const after = await step.plan(preview.bytes);
        return words(receipt.of(ops, preview.report, before, after));
      } catch (err) { D.log('type-receipt', err); return ''; }
    }
    return { words, read };
  });
})();
