// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The physics of the pressure drop in ducts and pipes, and the ways through a network that is balanced (analysis/flow-balance), in SI
 * (P-1611). The formulas are openly known and named where they stand:
 * - Darcy-Weisbach: Δp = f · L/D · ρv²/2, with the hydraulic diameter for a rectangular duct;
 * - f = 64/Re below Re 2300 (Hagen-Poiseuille), above it Colebrook-White, solved by repetition from Haaland's explicit formula;
 * - Reynolds: Re = vD/ν; a part's loss factor ζ: Δp = ζ · ρv²/2;
 * - air: the ideal gas law at 101 325 Pa and Sutherland's viscosity; water: Kell's density in the short form of McCutcheon and Vogel's viscosity.
 * Between Re 2300 and 4000 the flow may be either; Colebrook-White, the greater, is used. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/pressure-core', ['analysis/flow-balance'], (balance) => {
    /** @typedef {{density: number, viscosity: number}} Fluid kg/m³ and m²/s (kinematic) */
    /** A fluid at a temperature in °C, or null outside what the formulas hold for. @param {string} key 'air' or 'water' @param {number} c @returns {Fluid|null} */
    function fluidOf(key, c) {
      if (typeof c !== 'number' || !(key === 'air' ? c >= -50 && c <= 200 : c >= 0 && c <= 100)) return null;
      const k = c + 273.15;
      if (key === 'air') { const density = 101325 / (287.05 * k); return { density, viscosity: 1.716e-5 * (k / 273.15) ** 1.5 * (273.15 + 110.4) / (k + 110.4) / density }; }
      const density = 1000 * (1 - (c + 288.9414) / (508929.2 * (c + 68.12963)) * (c - 3.9863) ** 2);
      return { density, viscosity: 2.414e-5 * 10 ** (247.8 / (k - 140)) / density };
    }
    /** Darcy's friction factor. @param {number} re Reynolds' number @param {number} rel roughness by diameter */
    function frictionOf(re, rel) {
      if (re < 2300) return 64 / re;
      let x = -1.8 * Math.log10((rel / 3.7) ** 1.11 + 6.9 / re);
      for (let i = 0; i < 30; i++) { const next = -2 * Math.log10(rel / 3.7 + 2.51 * x / re); if (Math.abs(next - x) < 1e-12) break; x = next; }
      return 1 / (x * x);
    }
    /** The loss per metre in Pa/m. @param {number} flow m³/s @param {{area: number, d: number}} section @param {number} rough metres @param {Fluid} fluid */
    function perMetre(flow, section, rough, fluid) {
      const v = flow / section.area; if (!(v > 0)) return 0;
      return frictionOf(v * section.d / fluid.viscosity, rough / section.d) / section.d * fluid.density * v * v / 2;
    }
    /** The pressure at a flow in a table of the two, straight between its points; null outside it. @param {number[][]} curve @param {number} flow */
    function curveAt(curve, flow) {
      for (let i = 1; i < curve.length; i++) { const [a, b] = [curve[i - 1], curve[i]]; if (flow >= a[0] && flow <= b[0] && b[0] > a[0]) return a[1] + (b[1] - a[1]) * (flow - a[0]) / (b[0] - a[0]); }
      return null;
    }

    /**
     * The way from a terminal's port to what drives the flow, against it or with it: the parts it passes, each with the port toward the
     * terminal and the one away. Without a pump or a fan it ends at what heats or feeds, or where the flows come together.
     * @param {any} got flow-balance's solve @param {any} medium @param {any} port
     * @returns {{parts: Array<{n: any, near: any, far: any}>, root: any, at: any, why: string[]}} `at`: the root's port; why: empty when the way is whole
     */
    function wayFrom(got, medium, port) {
      const parts = []; const up = got.flow.get(port) < 0; let p = port.to[0]; const seen = new Set();
      const end = (root, at, why) => ({ parts, root, at, why });
      for (;;) {
        const n = p && p.owner; if (!n) return end(null, null, ['beyond']);
        if (!got.through.has(n) || medium.drives.test(n.typ)) return end(n, p, []);
        if (seen.has(n)) return end(null, null, ['ring']); seen.add(n);
        const ports = got.at.get(n).ports; if (got.why.has(n) || ports.some((x) => !got.flow.has(x))) return end(null, null, got.why.get(n) || ['open']);
        const far = ports.filter((x) => (up ? got.flow.get(x) < 0 : got.flow.get(x) > 0));
        if (far.length !== 1) {
          const k = parts.findIndex((x) => medium.moves.test(x.n.typ)); if (k < 0) return end(null, null, ['ways']);
          // The loss of a boiler without a pump in the file is counted once, on the way against the flow.
          const root = parts[k]; parts.length = up ? k + 1 : k; return end(root.n, root.near, []);
        }
        parts.push({ n, near: p, far: far[0] }); p = far[0].to[0];
      }
    }

    /**
     * Every terminal's way with its loss, the worst for each fan, pump or unit, and what is left to throttle on each branch.
     * @param {any} got flow-balance's solve @param {any} medium @param {(part: {n: any, near: any, far: any}) => {loss: number|null, why: string}} lossOf
     * @param {(n: any) => string} systemOf
     */
    function waysOf(got, medium, lossOf, systemOf) {
      const paths = []; const apart = []; const blocked = new Set(); const found = new Map();
      const tell = (part) => { const key = part.near.id + ':' + (part.far ? part.far.id : ''); if (!found.has(key)) found.set(key, Object.assign({}, part, lossOf(part))); return found.get(key); };
      for (const x of got.terminals) {
        if (!x.why && !x.value) continue;
        const ways = x.why ? [] : x.ports.map((p) => wayFrom(got, medium, p)); const why = x.why ? [x.why] : Array.from(new Set(ways.flatMap((w) => w.why)));
        if (why.length || !ways.length) { apart.push({ n: x.n, why }); blocked.add(systemOf(x.n)); continue; }
        const parts = [{ n: x.n, near: x.ports[0], far: null }].concat(ways.flatMap((w) => w.parts)).map(tell);
        const missing = parts.filter((p) => p.loss === null);
        paths.push({ n: x.n, flow: x.value, root: ways[0].root, at: ways[0].at, first: ways[0].parts, parts, missing, total: parts.reduce((s, p) => s + (p.loss || 0), 0) });
      }
      const groups = Array.from(new Set(paths.map((p) => p.root)), (root) => {
        const own = paths.filter((p) => p.root === root).sort((a, b) => b.total - a.total || a.n.id - b.n.id); const worst = own[0];
        const sure = !own.some((p) => p.missing.length) && !own.some((p) => blocked.has(systemOf(p.n)));
        for (const p of own) p.left = worst.total - p.total;
        // The branches: each side of a part that divides, and each duct of the root's own. A side throttles what all beyond it have left, less what is throttled before.
        const least = new Map(); const chains = own.map((p) => [{ key: p.at, n: root }].concat(p.first.slice().reverse().filter((x) => got.at.get(x.n).ports.length > 2).map((x) => ({ key: x.near, n: x.n }))));
        own.forEach((p, i) => chains[i].forEach(({ key }) => { const was = least.get(key); if (was) { was.left = Math.min(was.left, p.left); was.ends++; } else least.set(key, { left: p.left, ends: 1 }); }));
        const branches = new Map();
        chains.forEach((chain) => chain.forEach(({ key, n }, k) => {
          if (branches.has(key)) return; const x = least.get(key); const before = k ? least.get(chain[k - 1].key).left : 0; const next = key.to[0] && key.to[0].owner;
          branches.set(key, { n, next, ends: x.ends, throttle: Math.max(0, x.left - before) });
        }));
        return { root, worst, paths: own, sure, branches: Array.from(branches.values()).filter((b) => b.throttle > 0.05).sort((a, b) => b.throttle - a.throttle) };
      });
      return { groups, apart };
    }
    return { fluidOf, frictionOf, perMetre, curveAt, wayFrom, waysOf, sectionOf: balance.sectionOf };
  });
})();
