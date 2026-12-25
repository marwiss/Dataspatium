// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a clash was called before its parts were made one (P-2720). A wall made of parts has one clash with the duct (analysis/clash-wholes);
 * before that rule each stud and board had its own, by its own GlobalId, and so had what was approved.
 * - An approval of the parts stands for the whole when it was given for every part that is hit and the clash measures the same.
 * - An approval of some of them, or of another measure, does not stand, and is told with the clash.
 * - What a person says of the whole itself always goes first, and taking the approval back takes the parts' back too.
 * Pure: the parts hit are the sides' `hits`, their GlobalIds (analysis/clash).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-earlier', ['analysis/clash', 'data/approvals'], (clash, approvals) => {
    /** @typedef {{key: string, a: string, b: string}} Earlier an earlier key and the two GlobalIds it was between */
    /** The keys a clash's parts had, none for one that nothing was made one in. @param {any} c @returns {Earlier[]} */
    function keysOf(c) {
      const [a, b] = [c.a, c.b].map((x) => [x.guid].concat((x.hits || []).filter(Boolean)));
      if (a.length + b.length === 2) return [];
      return a.flatMap((/** @type {string} */ x, /** @type {number} */ i) => b.flatMap((/** @type {string} */ y, /** @type {number} */ k) => (i || k ? [{ key: clash.keyOf(Object.assign({}, c, { a: Object.assign({}, c.a, { guid: x }), b: Object.assign({}, c.b, { guid: y }) })), a: x, b: y }] : [])));
    }
    /**
     * What was approved of a clash's parts. @param {any} c @param {Map<string, any>} given the approvals by key @param {string} value what the clash measures now, as an approval's value
     * @returns {{by: any, keys: string[], stands: boolean}|null} by: the latest of them; null without one
     */
    function of(c, given, value) {
      if (!given.size) return null;
      const had = keysOf(c).filter((x) => given.has(x.key)); if (!had.length) return null;
      const words = had.map((x) => given.get(x.key)); const by = words.slice().sort((x, y) => (x.at < y.at ? 1 : -1))[0];
      const all = (/** @type {'a'|'b'} */ k) => (c[k].hits || []).every((/** @type {string} */ guid) => had.some((x) => x[k] === guid));
      return { by, keys: had.map((x) => x.key), stands: all('a') && all('b') && words.some((x) => approvals.holds(x.value, value)) };
    }
    return { keysOf, of };
  });
})();
