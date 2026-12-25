// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up house whose file holds a whole logbook, as the app's own steps and ifc-model-ops wrote it: a waste plan with its loads and its goal, upkeep of which one is late,
 * papers that have ended or soon will, ventilation with a system in it and what was done to them, a stock and consumption by the year and the month. Packed with gzip.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/logbook-record-fixture', [], () => {
    const PACKED = [
      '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',
    ].join('');
    /** @returns {Promise<string>} */
    const text = () => new Response(new Blob([Uint8Array.from(atob(PACKED), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    return { text };
  });
})();
