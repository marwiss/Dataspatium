// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How long the core is expected to take on a change set (P-1845), told before the steps are previewed and approved. Most of the time goes to
 * the file's size, whatever the steps do: it is read, checked, written and read again. The rest goes to the elements the steps name. The
 * figures are measured with real models in the browser (tests/perf-services.js, the core 1.100.0: 18 MB 16-28 s, 96 MB 70-154 s), and what
 * the core's own clock said the last times on this computer scales them. Only that scale is kept, in the browser, under a name of its own
 * for each set of figures.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/change-time', ['data/dataset-files', 'platform/storage/idb', 'ui/i18n'], (files, idb, i18n) => {
    const KEY = 'changetime.pace';
    /** Seconds a megabyte of the file, and an element that is made, changed or named. */
    const PER_MB = 0.8; const PER_ITEM = 0.005;
    /** Shorter than this is not worth a word (s). */ const LEAST = 20;
    const within = (v) => Math.min(10, Math.max(0.05, v));
    /** How many elements the steps are about. @param {any[]} ops */
    const itemsOf = (ops) => (ops || []).reduce((n, op) => n + Math.max(1, Array.isArray(op.items) ? op.items.length : 0, Array.isArray(op.ids) ? op.ids.length : 0), 0);
    /** Seconds before this computer is weighed in. @param {number} bytes the IFC file @param {number} items */
    const plain = (bytes, items) => (bytes / 1e6) * PER_MB + items * PER_ITEM;
    /** How this computer compares with the figures, 1 until something is measured. */
    const speed = async () => { const v = Number(await idb.getSetting(KEY).catch(() => null)); return v > 0 ? within(v) : 1; };
    /** The seconds expected for steps on a model. @param {string} datasetId @param {any[]} ops @returns {Promise<number>} */
    async function expect(datasetId, ops) {
      const [file] = await files.list(datasetId, 'original'); return file ? plain(file.size, itemsOf(ops)) * (await speed()) : 0;
    }
    /** What the core's clock said (its report's `times`): the scale moves half the way there. @param {number} bytes @param {any[]} ops @param {Record<string, number>|undefined} times */
    async function learn(bytes, ops, times) {
      const took = Object.values(times || {}).reduce((s, v) => s + (Number(v) || 0), 0); const said = plain(bytes, itemsOf(ops)); if (!(took > 0) || said < 5) return;
      const now = within(took / said); await idb.changeSetting(KEY, null, (was) => { const had = Number(was); return had > 0 ? Math.sqrt(within(had) * now) : now; }).catch(() => null);
    }
    /** An expected time in words, '' for a short one. @param {number} seconds */
    const words = (seconds) => (!(seconds >= LEAST) ? '' : seconds < 90 ? i18n.t('changes.time.seconds', { n: i18n.formatNumber(Math.ceil(seconds / 10) * 10) }) : i18n.t('changes.time.minutes', { n: i18n.formatNumber(Math.ceil(seconds / 60)) }));
    return { LEAST, itemsOf, plain, expect, learn, words };
  });
})();
