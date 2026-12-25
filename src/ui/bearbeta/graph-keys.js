// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The keyboard between the nodes of a graph drawn with Cytoscape (P-96), for Graf in the model view: the drawing is one stop in the
 * tab order, and one node in it is the current. The arrows go to the nearest node that way, Home and End to the first and the last
 * as they are read, Enter chooses the node as a click does, Space unfolds or folds it, Shift with an arrow moves the view, plus,
 * minus and 0 zoom and fit, and Escape closes the node's card. Each node gone to is said in a live region: its name, its class, how
 * many it is joined to and whether it can be unfolded. The current node keeps its place when the graph is asked again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/graph-keys', ['ui/base'], (base) => {
    const { h, t } = base;
    const DIRECTIONS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

    /**
     * The nearest of some points from one, in a direction: within 45 degrees of it first, otherwise anything that way; a point off
     * to the side counts as further away. @param {{x: number, y: number}} from @param {number[]} dir @param {Array<{id: string, x: number, y: number}>} points
     * @returns {string|null}
     */
    function nearest(from, dir, points) {
      let best = null; let bestScore = Infinity;
      for (const p of points) {
        const dx = p.x - from.x; const dy = p.y - from.y;
        const along = dx * dir[0] + dy * dir[1]; const across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
        if (along <= 0.5) continue;
        const score = along + 2 * across + (across > along ? 1e6 : 0);
        if (score < bestScore) { bestScore = score; best = p.id; }
      }
      return best;
    }

    /**
     * Puts the keys on a drawing. `cy()` gives the drawing shown (or null), `choose(data)` and `toggle(data)` do what a click and an
     * unfolding do, `actions()` gives the view bar's navigation, `escape()` closes the card and says whether there was one.
     * @param {HTMLElement} canvas
     * @param {{cy: () => any, choose: (data: any) => any, toggle: (data: any) => any, actions: () => Record<string, () => void>, escape: () => boolean}} options
     */
    function attach(canvas, options) {
      const saidEl = h('p', { class: 'dm-visually-hidden', role: 'status', 'data-model-graph-said': '' });
      canvas.setAttribute('tabindex', '0');
      canvas.setAttribute('role', 'application');
      canvas.setAttribute('aria-label', t('model.graph.keys'));
      let current = /** @type {string|null} */ (null);
      const nodes = () => { const cy = options.cy(); return cy ? cy.nodes().filter((n) => !n.isParent()) : null; };
      const mark = () => {
        const cy = options.cy();
        if (!cy) return;
        const shown = document.activeElement === canvas;
        cy.batch(() => cy.nodes().forEach((n) => { n.toggleClass('dm-g-current', shown && n.id() === current); }));
      };
      /** What is said of a node. @param {any} n */
      function words(n) {
        const d = n.data();
        const near = n.neighborhood('node').length;
        const folds = d.group || d.more || d.fold || d.can || d.shut;
        return [String(d.label || '').replace(/\s*\n\s*/g, ', '), t('model.graph.keys.near', { n: near }), folds ? t(d.open || d.shut ? 'model.graph.keys.open' : 'model.graph.keys.folded') : ''].filter(Boolean).join(', ');
      }
      /** Goes to a node: its ring, its words, and the view moved when it lies outside. @param {string|null} id @param {{quiet?: boolean}} [opts] */
      function go(id, opts = {}) {
        const cy = options.cy();
        current = id;
        mark();
        if (!cy || id === null) return;
        const n = cy.getElementById(id);
        if (n.empty()) return;
        const p = n.renderedPosition(); const m = 40;
        if (p.x < m || p.y < m || p.x > canvas.clientWidth - m || p.y > canvas.clientHeight - m) cy.center(n);
        if (!opts.quiet) saidEl.textContent = words(n);
      }
      /** The nodes in reading order: from the top, those on a line from the left. */
      function ordered() {
        const list = nodes();
        return list ? list.map((n) => ({ id: n.id(), x: n.position('x'), y: n.position('y') })).sort((a, b) => (Math.abs(a.y - b.y) > 8 ? a.y - b.y : a.x - b.x)) : [];
      }
      /** Where the keys begin: the node gone to last, the chosen, or the first. */
      function start() {
        const cy = options.cy();
        if (!cy) return null;
        if (current !== null && cy.getElementById(current).nonempty()) return current;
        const chosen = cy.nodes('.dm-g-chosen');
        const list = chosen.nonempty() ? null : ordered();
        return list ? (list.length ? list[0].id : null) : chosen[0].id();
      }
      canvas.addEventListener('focus', () => { const id = start(); if (id !== null) go(id); });
      canvas.addEventListener('blur', mark);
      canvas.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => {
        const cy = options.cy();
        if (!cy || e.altKey || e.ctrlKey || e.metaKey) return;
        const dir = DIRECTIONS[e.key];
        const acts = options.actions();
        const at = start();
        const node = at !== null ? cy.getElementById(at) : null;
        if (dir && e.shiftKey) acts[{ ArrowLeft: 'panLeft', ArrowRight: 'panRight', ArrowUp: 'panUp', ArrowDown: 'panDown' }[e.key]]();
        else if (dir) { if (node) { const to = nearest(node.position(), dir, ordered().filter((p) => p.id !== at)); if (to !== null) go(to); } }
        else if (e.key === 'Home' || e.key === 'End') { const list = ordered(); if (list.length) go(list[e.key === 'Home' ? 0 : list.length - 1].id); }
        else if (e.key === 'Enter') { if (node) { const d = node.data(); void Promise.resolve(options.choose(d)).then(() => drawn(!!(d.group || d.more || d.fold))); } }
        else if (e.key === ' ') { if (node) void Promise.resolve(options.toggle(node.data())).then(() => drawn(true)); }
        else if (e.key === '+') acts.zoomIn();
        else if (e.key === '-') acts.zoomOut();
        else if (e.key === '0') acts.fit();
        else if (e.key === 'Escape') { if (!options.escape()) return; }
        else return;
        e.preventDefault();
        e.stopPropagation();
      });
      /**
       * The graph drawn anew: the current node found again, also as the record a folded node became or the node it was folded into.
       * @param {boolean} [say]
       */
      function drawn(say) {
        const cy = options.cy();
        if (!cy || current === null) return;
        if (cy.getElementById(current).empty()) {
          const was = current; const step = /^r:(\d+)$/.exec(was);
          const found = step ? cy.getElementById(step[1]) : cy.getElementById('r:' + was);
          current = found.nonempty() ? found.id() : null;
        }
        if (document.activeElement === canvas) go(start(), { quiet: !say });
      }
      return { saidEl, drawn, /** A click on a node makes it the current. @param {string} id */ at(id) { current = id; canvas.focus({ preventScroll: true }); mark(); }, get current() { return current; } };
    }

    return { attach, nearest };
  });
})();
