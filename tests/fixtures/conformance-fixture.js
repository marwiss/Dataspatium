// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * ifc-model-ops's conformance cases for the tests (python/ifc-model-ops/conformance, its README in the repository): the case read
 * from its asset, and the comparison of facts as the repository's tools/conformance.py makes it, numbers within 0.0015 the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/conformance', [], () => {
    const TOLERANCE = 0.0015;

    /** Provhuset, the reference house: {calls, steps, facts, base, made_with …}. @returns {Promise<any>} */
    async function provhuset() {
      return JSON.parse(await D.assets.loadText(D.require('data/python-bridge').CORE.conformance));
    }

    /** Planering, the case of a schedule, costs, units, contexts and who answers for what (core 1.58.0), of the same form. @returns {Promise<any>} */
    async function planering() {
      return JSON.parse(await D.assets.loadText(D.require('data/python-bridge').CORE.planning));
    }

    /** A value with its objects' keys sorted, so that two values compare whatever order their keys were written in. */
    function canon(v) {
      if (Array.isArray(v)) return v.map(canon);
      if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
      return v;
    }

    /**
     * The differences between two facts, as 'where: expected, got' texts.
     * @param {any} expected @param {any} got @param {string} [where] @returns {string[]}
     */
    function differences(expected, got, where = 'facts') {
      const show = (v) => JSON.stringify(v === undefined ? null : v).slice(0, 200);
      if (typeof expected === 'number' && typeof got === 'number') return Math.abs(expected - got) <= TOLERANCE ? [] : [`${where}: ${expected}, got ${got}`];
      if (Array.isArray(expected) && Array.isArray(got)) {
        if (expected.length !== got.length) return [`${where}: ${expected.length} items, got ${got.length}`];
        return expected.flatMap((e, i) => differences(e, got[i], `${where}[${i}]`));
      }
      const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
      if (plain(expected) && plain(got)) {
        const keys = Array.from(new Set(Object.keys(expected).concat(Object.keys(got)))).sort();
        return keys.flatMap((k) => (!(k in got) ? [`${where}.${k}: missing`] : !(k in expected) ? [`${where}.${k}: not expected (${show(got[k])})`] : differences(expected[k], got[k], `${where}.${k}`)));
      }
      return JSON.stringify(expected) === JSON.stringify(got) ? [] : [`${where}: ${show(expected)}, got ${show(got)}`];
    }

    return { provhuset, planering, canon, differences, TOLERANCE };
  });
})();
