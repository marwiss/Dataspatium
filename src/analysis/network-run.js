// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The run a part of an installation belongs to (P-1603): what follows on it through bends, valves and other parts with two connected
 * sides, until a branch, a change of size or an appliance. The core's extent "run" (resize_run) counts it the same way. And which parts
 * hang together directly: two that meet in a port, or where the connection is realised by an element between them (P-1604).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/network-run', [], () => {
    /** Kinds (PredefinedType) of fittings that a run ends at though two sides are connected. */
    const STOPS = new Set(['TRANSITION', 'JUNCTION', 'ENTRY', 'EXIT', 'OBSTRUCTION']);
    /** What a part is connected to through its ports. @param {any} node @returns {any[]} */
    const besides = (node) => [...new Set(node.ports.flatMap((/** @type {any} */ p) => p.to.map((/** @type {any} */ o) => o.owner)))].filter((o) => o && o !== node);
    /**
     * @param {{nodes: Map<number, any>}} net analysis/network-checks' networkOf @param {number} id @param {Map<number, string>} [kinds] each part's PredefinedType, by its type when it has none
     * @returns {number[]} the ids in order from one end to the other, `id` alone for a branch or an appliance, none when it is no part of the network
     */
    function runOf(net, id, kinds = new Map()) {
      const start = net.nodes.get(id); if (!start) return [];
      const passes = (/** @type {any} */ n) => n.through && n.ports.length <= 2 && !STOPS.has(String(kinds.get(n.id) || '').toUpperCase());
      if (!passes(start)) return [id];
      const seen = new Set([start]);
      const walk = (/** @type {any} */ first) => { const out = []; for (let at = first; at && !seen.has(at) && passes(at); at = besides(at).find((o) => !seen.has(o))) { seen.add(at); out.push(at.id); } return out; };
      const [a, b] = besides(start);
      const one = a ? walk(a) : []; const other = b ? walk(b) : [];
      return one.reverse().concat(id, other);
    }
    /** The pairs that hang together directly, as `least|most` of their ids. @param {{links: any[][]}} net networkOf's @returns {Set<string>} */
    const joined = (net) => new Set(net.links.map(([a, b]) => keyOf(a.id, b.id)));
    const keyOf = (/** @type {number} */ a, /** @type {number} */ b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    return { STOPS, runOf, joined, keyOf };
  });
})();
