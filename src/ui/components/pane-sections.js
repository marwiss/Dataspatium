// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The side panels' sections (F589): everything in the object panel, and in the inspector, sits in sections that fold in and out
 * (dm-collapsible), except what stands alone in its panel, which is shown as it is, without a section or a heading.
 *
 *   const sections = D.require('ui/pane-sections');
 *   sections.render(slots.left, 'pane.left.analysera', [
 *     { id: 'datasets', title: t('shell.datasets'), content: sections.host(slots.left, 'datasets') },
 *     { id: 'scripts', title: t('analysera.scripts.r'), actions: [newButton], content: [list, importButton] },
 *   ]);
 *
 * A section is {id, title, content, actions?, count?, closed?, tip?}: `content` a node or a list of nodes, `actions` buttons at the
 * end of the heading's row (Ny, a filter), `count` shown after the heading, `closed` folded from the start, `tip` the heading's tip,
 * where what explains the section stands rather than as running text in the panel (B-151); a section alone has no heading, so its
 * tip goes on its first part. A section that is null,
 * or has no content, is left out. `memory` names the setting the folds are kept under per panel and mode (as the inspector's
 * sections, ui/collapsible), and the section's id is its place there. A node that is already a section (a dm-collapsible given
 * as the content of a section without a title) is placed as it is.
 *
 * The sections are kept between renders (by panel, memory and id), so that a fold, the focus and the scroll stay when the panel
 * is drawn again. `host(container, id)` is an element that stays the same for that panel and id across modes, for content that
 * redraws itself, such as the datasets' tree (ui/dataset-list's `host` option). `hint(text, tip)` is the one short line of a panel or
 * a section with nothing to show, with what explains it in its tip.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/pane-sections', ['ui/base', 'ui/collapsible'], (base, collapsible) => {
    const { h, replace } = base;
    /** @type {WeakMap<Element, {hosts: Map<string, HTMLElement>, byMemory: Map<string, Map<string, any>>}>} */
    const panels = new WeakMap();
    const panelOf = (container) => {
      let p = panels.get(container);
      if (!p) { p = { hosts: new Map(), byMemory: new Map() }; panels.set(container, p); }
      return p;
    };

    /**
     * An element that stays the same for this panel and id, wherever it is shown.
     * @param {Element} container the panel's slot @param {string} id
     * @returns {HTMLElement}
     */
    function host(container, id) {
      const p = panelOf(container);
      let el = p.hosts.get(id);
      if (!el) { el = h('div', { class: 'dm-pane-section-host', 'data-pane-host': id }); p.hosts.set(id, el); }
      return el;
    }

    /** @param {any} content @returns {Node[]} */
    const nodesOf = (content) => (Array.isArray(content) ? content.flat(Infinity) : [content]).filter((n) => n !== null && n !== undefined && n !== false);
    /** Put the nodes in the parent unless they are there already, in that order, so that the focus inside them stays. */
    function place(parent, nodes) {
      const same = nodes.length === parent.childNodes.length && nodes.every((n, i) => parent.childNodes[i] === n);
      if (!same) replace(parent, ...nodes);
    }
    /** A section given as it is: a dm-collapsible of its own without a title around it. */
    const ready = (s) => !s.title && nodesOf(s.content).length === 1 && /** @type {Element} */ (nodesOf(s.content)[0]).tagName === 'DM-COLLAPSIBLE';

    /**
     * Draw the sections in the panel: one alone as plain content, several as sections that fold.
     * @param {Element} container the panel's slot (slots.left, slots.right)
     * @param {string} memory the setting the folds are kept under, e.g. 'pane.left.analysera'
     * @param {Array<{id: string, title?: string, content: any, actions?: Array<Node|null>, count?: string|number, closed?: boolean, tip?: string}|null|undefined|false>} sections
     * @param {string} [item] the one thing the panel shows, so that a text half typed never goes over to another's form (ui/typing)
     * @returns {HTMLElement[]} the sections drawn (empty when one stands alone)
     */
    function render(container, memory, sections, item) {
      container.removeAttribute('data-held'); // the view before's (ui/shell holdView)
      if (item) container.setAttribute('data-item', item); else container.removeAttribute('data-item');
      const list = /** @type {Array<any>} */ (sections.filter(Boolean)).filter((s) => nodesOf(s.content).length);
      const p = panelOf(container);
      let kept = p.byMemory.get(memory);
      if (!kept) { kept = new Map(); p.byMemory.set(memory, kept); }
      if (list.length === 1 && !ready(list[0])) {
        const nodes = nodesOf(list[0].content);
        // Alone it has no heading, so its tip goes on its first part (B-151), unless that has a tip of its own.
        const first = /** @type {any} */ (nodes[0]);
        if (list[0].tip && first && first.nodeType === 1 && !first.hasAttribute('title') && !first.hasAttribute('data-tip')) first.setAttribute('title', list[0].tip);
        place(container, nodes);
        forget(container);
        return [];
      }
      const drawn = list.map((s) => {
        if (ready(s)) return nodesOf(s.content)[0];
        let el = kept.get(s.id);
        if (!el) {
          el = collapsible.create({ heading: s.title || '', memory, fold: s.id, closed: !!s.closed, tip: s.tip, attrs: { 'data-pane-section': s.id } });
          kept.set(s.id, el);
        } else {
          el.setAttribute('heading', s.title || '');
          if (s.tip) el.setAttribute('tip', s.tip); else el.removeAttribute('tip');
        }
        if (s.count === undefined || s.count === null || s.count === '') el.removeAttribute('count'); else el.setAttribute('count', String(s.count));
        el.actions = s.actions || [];
        // Before it is attached the children form the body; afterwards the body is replaced.
        if (el.bodyEl) place(el.bodyEl, nodesOf(s.content)); else replace(el, ...nodesOf(s.content));
        return el;
      });
      place(container, drawn);
      forget(container);
      return drawn;
    }
    /**
     * The sections that are out of the panel let go of what they held. They are kept for their folds and are given their content each time they
     * are drawn; until then the last content, and the closed view that it belongs to, would stay in memory (P-3177).
     * @param {Element} container the panel's slot @param {boolean} [all] also those in it: another mode is about to fill the panel
     */
    function forget(container, all = false) {
      const p = panels.get(container); if (!p) return;
      for (const kept of p.byMemory.values()) for (const el of kept.values()) if (all || !container.contains(el)) { el.actions = []; if (el.bodyEl) replace(el.bodyEl); }
    }

    /**
     * The one short line of a panel, or of a section, with nothing to show (B-151); what explains it more is its tip.
     * @param {string} text @param {string} [tip] @returns {HTMLElement}
     */
    function hint(text, tip) {
      return h('p', { class: 'dm-help', 'data-pane-hint': '', text, title: tip && tip !== text ? tip : null });
    }
    return { render, forget, host, hint };
  });
})();
