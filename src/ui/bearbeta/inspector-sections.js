// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sections of a view's inspector (B-151, B-153, B-154): the inspector holds only sections that fold (dm-collapsible), and
 * nothing between them. The model view and the plan map build theirs here, so that the two cannot drift:
 *
 * - `ai`: Fråga AI, at the top of a plan or a map and after the dataset's sections of a model (P-3164). Unfolding it
 *   opens the view's AI panel inside it, folding it closes the panel; the fold is remembered per view in the browser, so that the
 *   panel opens again with the view (`remembered`).
 * - `tool`: the options of the tool at work, headed by the tool (Ny vägg · Erdgeschoss, Rita användningsområde), unfolded while the
 *   tool works; gone when none does.
 * - `fold`: any other section. Its fold is remembered while no tool works; while one works it starts folded, so that the tool's
 *   options have the room, and a fold made by hand then lasts until the tool is let go. Fråga AI folds too while a tool works,
 *   unless the AI is busy or has changes waiting (`held`).
 * - `fromCard`: a card that heads itself as a section; `working` another module's section folding with the rest.
 * Explanations go into the heading's tip (`tip`); a section that is empty has at most one short line. `place` puts them in the
 * inspector, and a section that stands alone there is shown without its heading (F589).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/inspector-sections', ['ui/base', 'ui/collapsible', 'ui/tree'], (base, collapsible, tree) => {
    const { h, t } = base;
    /** The folds of Fråga AI per view, kept in the browser as the other sections' (ui/tree's memory), folded at first. */
    const AI_MEMORY = 'ai.section';
    const aiMemory = () => tree.memory(AI_MEMORY, false);
    /** The folds made by hand while a tool works, per view and section, until the tool is let go. */
    const toolFolds = new Map();
    const foldsOf = (view) => { if (!toolFolds.has(view)) toolFolds.set(view, {}); return toolFolds.get(view); };

    /** The control with the focus as its part of the inspector was put in a new section, which takes the focus from it: `place` gives it back. @type {any} */
    let held = null;
    const hold = (parts) => { const at = document.activeElement; if (at && at !== document.body && parts.some((p) => p instanceof Element && p.contains(at))) held = at; return parts; };

    /**
     * Whether the view's Fråga AI was left unfolded (the memory read from the browser first).
     * @param {string} view the view's id (model, plan) @returns {Promise<boolean>}
     */
    async function remembered(view) {
      const m = aiMemory();
      await m.ready;
      return m.isOpen(view);
    }

    /**
     * A section of the inspector whose fold is remembered under `memory` while no tool works, and that starts folded while one does,
     * unless it is `held` (a panel opened by hand, Ändringar with steps).
     * @param {{view: string, id: string, heading: string, memory: string, closed?: boolean, working?: boolean, held?: boolean, tip?: string, count?: string|number, headAttrs?: Record<string, any>, attrs?: Record<string, any>}} o
     * @param {...any} children
     * @returns {HTMLElement}
     */
    function fold(o, ...children) {
      // The folds made while a tool worked are forgotten when none does.
      if (!o.working) toolFolds.delete(o.view);
      const working = !!o.working && !o.held;
      const folds = foldsOf(o.view);
      const el = collapsible.create({ heading: o.heading, memory: working ? undefined : o.memory, fold: working ? undefined : o.id, closed: working ? !folds[o.id] : !!o.closed, tip: o.tip, count: o.count, headAttrs: o.headAttrs, attrs: o.attrs }, ...hold(children.flat().filter(Boolean)));
      if (working) el.addEventListener('dm-toggle', (e) => { folds[o.id] = !!(/** @type {CustomEvent} */ (e).detail || {}).open; });
      return el;
    }

    /**
     * The options of the tool at work, unfolded, headed by the tool; folded by hand it stays so as long as the element.
     * @param {{heading: string, tip?: string, headAttrs?: Record<string, any>, attrs?: Record<string, any>}} o @param {...any} children
     * @returns {HTMLElement}
     */
    function tool(o, ...children) {
      return collapsible.create({ heading: o.heading, tip: o.tip, headAttrs: o.headAttrs, attrs: Object.assign({ class: 'dm-inspector-tool' }, o.attrs || {}) }, ...hold(children.flat().filter(Boolean)));
    }

    /**
     * Fråga AI.
     * @param {{view: string, shown: boolean, panel?: HTMLElement|null, working?: boolean, held?: boolean, toggleAttr: string,
     *   heading?: string, tip?: string, onOpen: () => void, onClose: () => void, attrs?: Record<string, any>}} o `shown` whether the
     *   view's AI panel is open, `panel` its element, `working` a tool at work, `held` the AI busy or with changes waiting,
     *   `toggleAttr` the view's hook on the heading
     * @returns {HTMLElement}
     */
    function ai(o) {
      const folding = !!o.working && !o.held;
      const folds = foldsOf(o.view);
      const open = o.shown && (!folding || !!folds.ai);
      if (o.panel) hold([o.panel]);
      const heading = o.heading || t('ai.button');
      const el = collapsible.create({ heading, tip: o.tip || t('ai.button.hint'), closed: !open,
        headAttrs: { [o.toggleAttr]: '' },
        attrs: Object.assign({ class: 'dm-ai-section', 'data-ai-section': o.view }, o.attrs || {}) },
      open && o.panel ? o.panel : null);
      el.addEventListener('dm-toggle', (e) => {
        const now = !!(/** @type {CustomEvent} */ (e).detail || {}).open;
        if (now === open) return;
        // While a tool works a fold by hand only shows or hides the panel, until the tool is let go.
        if (folding) folds.ai = now;
        const body = /** @type {any} */ (el).bodyEl;
        if (folding && o.shown) { if (now && o.panel && body && !body.contains(o.panel)) body.appendChild(o.panel); return; }
        aiMemory().setOpen(o.view, now);
        if (now && !o.shown) o.onOpen();
        else if (!now && o.shown) o.onClose();
      });
      return el;
    }
    /**
     * A section made of a card that heads itself (a panel opened from the bar's menus, a block of the plan's sections): the card's
     * first heading becomes the section's, and leaves the card; else `heading` is used.
     * @param {{view: string, id: string, heading: string, memory: string, working?: boolean, held?: boolean, closed?: boolean, attrs?: Record<string, any>}} o @param {HTMLElement} el
     * @returns {HTMLElement}
     */
    function fromCard(o, el) {
      const first = el.firstElementChild;
      const heading = first && /^H[34]$/.test(first.tagName) ? first.textContent || o.heading : o.heading;
      // The card's own heading, drawn again as the card redraws itself, is hidden in the section (components.css).
      el.classList.remove('dm-card');
      el.setAttribute('data-headed', '');
      return fold(Object.assign({}, o, { heading, attrs: Object.assign({ 'data-inspector-card': o.id }, o.attrs || {}) }), el);
    }

    /**
     * A section another module builds (the plan's provisions, a legend), made to fold while a tool works as the others do: its
     * memory is set aside then, before it is attached. @param {HTMLElement} el a dm-collapsible not yet attached
     * @param {{view: string, id: string, working?: boolean}} o @returns {HTMLElement}
     */
    function working(el, o) {
      if (!o.working) return el;
      const folds = foldsOf(o.view);
      el.removeAttribute('memory'); el.removeAttribute('fold');
      el.toggleAttribute('closed', !folds[o.id]);
      el.addEventListener('dm-toggle', (e) => { folds[o.id] = !!(/** @type {CustomEvent} */ (e).detail || {}).open; });
      return el;
    }

    /**
     * Put the sections in the inspector (F589): one that stands alone is shown as it is, without its heading (its hooks kept on
     * the plain block); Fråga AI keeps its heading, which opens it. @param {Element} target @param {Array<HTMLElement|null>} items
     * @param {string} [item] the one thing the inspector shows (ui/typing)
     */
    function place(target, items, item) {
      target.removeAttribute('data-held'); // the view before's (ui/shell holdView)
      if (item) target.setAttribute('data-item', item); else target.removeAttribute('data-item');
      const list = items.flat().filter(Boolean);
      const only = list.length === 1 ? /** @type {any} */ (list[0]) : null;
      if (only && only.tagName === 'DM-COLLAPSIBLE' && !only.details && !only.hasAttribute('data-ai-section')) {
        const box = h('div', { class: 'dm-stack-sm dm-inspector-alone' });
        for (const a of Array.from(only.attributes)) if (a.name.startsWith('data-')) box.setAttribute(a.name, a.value);
        box.append(...Array.from(only.childNodes));
        base.replace(target, box); giveBack(target);
        return;
      }
      base.replace(target, list);
      giveBack(target);
    }
    /** @param {Element} target */
    function giveBack(target) {
      const at = held; held = null;
      if (at && at.isConnected && target.contains(at) && base.nowhere()) at.focus({ preventScroll: true });
    }
    return { ai, tool, fold, fromCard, working, place, remembered, AI_MEMORY };
  });
})();
