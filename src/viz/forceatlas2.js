// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * ForceAtlas2 (Jacomy, Venturini, Heymann and Bastian, 2014), written for the app: nodes repel each other in proportion to
 * their degree plus one, edges attract their ends, gravity pulls towards the middle, and each node's speed adapts to how much
 * it swings, so that the layout settles. Repulsion goes through a Barnes–Hut quadtree (θ 1.2), so an iteration costs
 * n log n; the layout runs a fixed number of iterations from a deterministic start (the given positions, else a spiral), so the
 * same graph gives the same picture. `register` makes it Cytoscape's layout `forceatlas2`. Pure and without the DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/forceatlas2', [], () => {
    const DEFAULTS = { iterations: 150, gravity: 1, scaling: 10, strongGravity: false, linLog: false, theta: 1.2, jitterTolerance: 1 };

    /** A Barnes–Hut quadtree over the nodes' positions: each cell's mass (sum of degree + 1) and centre of mass. */
    function quadtree(x, y, mass, n) {
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (let i = 0; i < n; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
      const size = Math.max(x1 - x0, y1 - y0, 1e-6);
      // Cells in flat arrays: centre, half size, mass, centre of mass, first child (-1 for a leaf) and the leaf's node (-1 for none).
      const cx = []; const cy = []; const half = []; const m = []; const mx = []; const my = []; const child = []; const node = [];
      const cell = (x, y, h) => { cx.push(x); cy.push(y); half.push(h); m.push(0); mx.push(0); my.push(0); child.push(-1); node.push(-1); return cx.length - 1; };
      cell(x0 + size / 2, y0 + size / 2, size / 2);
      const quadrant = (c, px, py) => (px >= cx[c] ? 1 : 0) + (py >= cy[c] ? 2 : 0);
      const split = (c) => {
        const h = half[c] / 2; const first = cx.length;
        for (let q = 0; q < 4; q++) cell(cx[c] + (q & 1 ? h : -h), cy[c] + (q & 2 ? h : -h), h);
        child[c] = first;
      };
      for (let i = 0; i < n; i++) {
        let c = 0; let depth = 0;
        for (;;) {
          // The cell takes the node's mass on the way down.
          mx[c] = (mx[c] * m[c] + x[i] * mass[i]) / (m[c] + mass[i]); my[c] = (my[c] * m[c] + y[i] * mass[i]) / (m[c] + mass[i]); m[c] += mass[i];
          if (child[c] < 0) {
            if (node[c] < 0) { node[c] = i; break; }
            // Two nodes at (nearly) the same place share a leaf rather than splitting forever.
            if (depth > 40) break;
            const other = node[c]; node[c] = -1; split(c);
            const oc = child[c] + quadrant(c, x[other], y[other]);
            m[oc] = mass[other]; mx[oc] = x[other]; my[oc] = y[other]; node[oc] = other;
          }
          c = child[c] + quadrant(c, x[i], y[i]); depth++;
        }
      }
      return { cx, cy, half, m, mx, my, child, node };
    }

    /**
     * Positions for a graph: [[x, y], …] in the order of `count` nodes, with edges as [i, j] (indices), optionally a weight.
     * @param {number} count @param {Array<number[]>} edges @param {{iterations?: number, gravity?: number, scaling?: number, strongGravity?: boolean, linLog?: boolean, theta?: number, start?: Array<number[]|null>}} [options]
     * @returns {number[][]}
     */
    function layout(count, edges, options = {}) {
      const o = Object.assign({}, DEFAULTS, options);
      const n = count;
      const x = new Float64Array(n); const y = new Float64Array(n);
      const dx = new Float64Array(n); const dy = new Float64Array(n); const odx = new Float64Array(n); const ody = new Float64Array(n);
      const mass = new Float64Array(n).fill(1);
      for (const [a, b] of edges) { if (a >= 0 && a < n && b >= 0 && b < n && a !== b) { mass[a]++; mass[b]++; } }
      for (let i = 0; i < n; i++) {
        const s = o.start && o.start[i];
        if (s && Number.isFinite(s[0]) && Number.isFinite(s[1])) { x[i] = s[0]; y[i] = s[1]; } else { const r = 10 * Math.sqrt(i + 1); x[i] = r * Math.cos(i * 2.399963); y[i] = r * Math.sin(i * 2.399963); }
      }
      if (n < 2) return Array.from({ length: n }, (_, i) => [x[i], y[i]]);
      let speed = 1; let speedEfficiency = 1;
      for (let it = 0; it < o.iterations; it++) {
        odx.set(dx); ody.set(dy); dx.fill(0); dy.fill(0);
        // Repulsion: k (degree + 1)(degree + 1) / distance, through the quadtree.
        const tree = quadtree(x, y, mass, n);
        const k = o.scaling;
        for (let i = 0; i < n; i++) {
          const stack = [0];
          while (stack.length) {
            const c = /** @type {number} */ (stack.pop());
            if (tree.m[c] === 0 || tree.node[c] === i) continue;
            const ddx = x[i] - tree.mx[c]; const ddy = y[i] - tree.my[c];
            const d2 = ddx * ddx + ddy * ddy;
            const d = Math.sqrt(d2);
            if (tree.child[c] < 0 || (2 * tree.half[c]) / Math.max(d, 1e-9) < o.theta) {
              if (d > 1e-9) { const f = (k * mass[i] * tree.m[c]) / d2; dx[i] += ddx * f; dy[i] += ddy * f; }
              else { dx[i] += 0.01 * (i % 7 - 3); dy[i] += 0.01 * (i % 5 - 2); }
            } else for (let q = 0; q < 4; q++) stack.push(tree.child[c] + q);
          }
          // Gravity towards the middle: proportional to the mass, or to the distance too (strong gravity).
          const d = Math.sqrt(x[i] * x[i] + y[i] * y[i]);
          if (d > 0) { const f = o.strongGravity ? o.gravity * mass[i] : (o.gravity * mass[i]) / d; dx[i] -= x[i] * f; dy[i] -= y[i] * f; }
        }
        // Attraction along the edges: distance, or log(1 + distance) in LinLog mode.
        for (const [a, b] of edges) {
          if (a === b || a < 0 || b < 0 || a >= n || b >= n) continue;
          const ddx = x[a] - x[b]; const ddy = y[a] - y[b];
          const d = Math.sqrt(ddx * ddx + ddy * ddy);
          if (d === 0) continue;
          const f = o.linLog ? Math.log(1 + d) / d : 1;
          dx[a] -= ddx * f; dy[a] -= ddy * f; dx[b] += ddx * f; dy[b] += ddy * f;
        }
        // Adaptive speed: the swinging (a node changing direction) against the traction (a node moving on), per the paper.
        let swinging = 0; let traction = 0;
        for (let i = 0; i < n; i++) {
          const sw = Math.hypot(dx[i] - odx[i], dy[i] - ody[i]); const tr = Math.hypot(dx[i] + odx[i], dy[i] + ody[i]) / 2;
          swinging += mass[i] * sw; traction += mass[i] * tr;
        }
        const est = 0.05 * Math.sqrt(n);
        let jt = o.jitterTolerance * Math.max(Math.sqrt(est), Math.min(10, (est * traction) / (n * n)));
        const minSE = 0.05;
        if (traction > 0 && swinging / traction > 2) { if (speedEfficiency > minSE) speedEfficiency *= 0.5; jt = Math.max(jt, o.jitterTolerance); }
        const target = swinging > 0 ? (jt * speedEfficiency * traction) / swinging : speed;
        if (swinging > jt * traction) { if (speedEfficiency > minSE) speedEfficiency *= 0.7; } else if (speed < 1000) speedEfficiency *= 1.3;
        speed += Math.min(target - speed, 0.5 * speed);
        for (let i = 0; i < n; i++) {
          const sw = mass[i] * Math.hypot(dx[i] - odx[i], dy[i] - ody[i]);
          let factor = speed / (1 + Math.sqrt(speed * sw));
          const f = Math.hypot(dx[i], dy[i]);
          // A node never jumps more than 1 000 units an iteration (a guard against a first step that would scatter the graph).
          if (f * factor > 1000) factor = 1000 / f;
          x[i] += dx[i] * factor; y[i] += dy[i] * factor;
        }
      }
      return Array.from({ length: n }, (_, i) => [x[i], y[i]]);
    }

    /** Register ForceAtlas2 as Cytoscape's layout `forceatlas2` (compound parents are left where Cytoscape puts them). @param {any} cytoscape */
    function register(cytoscape) {
      function Fa2Layout(options) { this.options = Object.assign({ fit: true, padding: 30, animate: false }, options); }
      Fa2Layout.prototype.run = function run() {
        const opts = this.options;
        const nodes = opts.eles.nodes().filter((nd) => !nd.isParent());
        const index = new Map(); nodes.forEach((nd, i) => { index.set(nd.id(), i); });
        const edges = [];
        opts.eles.edges().forEach((e) => { const a = index.get(e.source().id()); const b = index.get(e.target().id()); if (a !== undefined && b !== undefined) edges.push([a, b]); });
        const start = opts.randomize === false ? nodes.map((nd) => { const p = nd.position(); return [p.x, p.y]; }) : null;
        const pos = layout(nodes.length, edges, Object.assign({}, opts.fa2 || {}, start ? { start } : {}));
        nodes.layoutPositions(this, opts, (nd) => { const p = pos[index.get(nd.id())]; return { x: p[0], y: p[1] }; });
        return this;
      };
      Fa2Layout.prototype.stop = function stop() { return this; };
      cytoscape('layout', 'forceatlas2', Fa2Layout);
    }
    return { DEFAULTS, layout, register };
  });
})();
