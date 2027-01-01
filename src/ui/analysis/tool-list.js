// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Analysera's tools as one list with a search field in the object panel (A1): the tools for the dataset chosen, in groups, the ones
 * used last on top. The group of the tool that is open stands open; the others stand as the person left them.
 *
 * `pick` is what a panel (ui/analysis/stats-panel and the others) puts in the workspace in place of a row of tabs: the same
 * `tabs`, `active` and `dm-change` as dm-tabs, drawn as a select that is seen only while the object panel is not (shell.css).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/tool-list', ['ui/base', 'ui/basic', 'ui/tree', 'ui/find-field', 'ui/find-words', 'platform/storage/idb'], (base, basic, tree, findField, words, idb) => {
    const { h, t } = base;
    const RECENT = 'analysera.tools.recent';
    /** How many of the tools used last stand on top, and how many are remembered for datasets of every kind. */
    const SHOWN = 3; const KEPT = 20;
    /** A list shorter than this is seen whole: nothing is repeated on top of it. */
    const SHORT = 6;

    /**
     * @param {string} at the tab the panel is @param {Record<string, any>} [attrs]
     * @returns {any} an element with `tabs` ({id, label, group?}[]), `active` and the event `dm-change`; `beside(name, tools)` adds the dataset's other tools, and one of them chosen is `dm-tool` with its `at` and `tool`
     */
    function pick(at, attrs = {}) {
      let tabs = /** @type {any[]} */ ([]); let active = ''; let own = ''; let others = /** @type {any[]} */ ([]);
      const el = basic.select(t('model.tool.pick'), [], '', (/** @type {string} */ v) => {
        const other = others.find((x) => x.id === v); if (other) { el.value = active; el.dispatchEvent(new CustomEvent('dm-tool', { detail: other, bubbles: true })); return; }
        active = v; el.dispatchEvent(new CustomEvent('dm-change', { detail: { id: v }, bubbles: true }));
      }, Object.assign({ class: 'dm-tool-pick', inline: '', 'data-tool-pick': at }, attrs));
      const fill = () => { el.options = tabs.map((x) => ({ value: x.id, label: x.label, group: x.group || (others.length ? own : undefined) })).concat(others.map((x) => ({ value: x.id, label: x.label, group: x.group }))); if (active) el.value = active; };
      el.beside = (/** @type {string} */ name, /** @type {any[]} */ tools) => { if (own === name && others.map((x) => x.id).join() === tools.map((x) => x.id).join()) return; own = name; others = tools; fill(); };
      Object.defineProperties(el, {
        tabs: { get: () => tabs, set: (v) => { tabs = v; fill(); } },
        active: { get: () => active, set: (v) => { active = v; el.value = v; } },
      });
      return el;
    }

    /**
     * @typedef {{id: string, label: string, at: string, tool: string}} Tool `at` is the tab's id and `id` is `at:tool`
     * @param {{groups: () => Array<{id: string, label: string, tools: Tool[]}>, active: () => string, open: (at: string, tool: string) => void}} o
     */
    function create(o) {
      let recent = /** @type {string[]} */ ([]);
      let found = /** @type {Map<string, {score: number, by: string[]}>|null} */ (null);
      let now = ''; let folded = false; /** What the list showed when it was drawn last. */ let drawn = '';
      const kept = tree.memory('analysera.tools', (id) => id === 'g:recent');
      const all = () => o.groups().flatMap((g) => g.tools.map((x) => Object.assign({ group: g }, x)));
      const groupNow = () => { const x = all().find((y) => y.id === o.active()); return x ? 'g:' + x.group.id : ''; };
      const expansion = {
        views: kept.views,
        isOpen: (/** @type {string} */ id) => !!found || (id === groupNow() ? !folded : kept.isOpen(id)),
        setOpen: (/** @type {string} */ id, /** @type {boolean} */ open) => { if (found) return; if (id === groupNow()) folded = !open; else kept.setOpen(id, open); },
      };
      const node = (/** @type {any} */ x, lead = '') => {
        const why = found && found.has(x.id) ? words.why(/** @type {any} */ (found.get(x.id)).by) : '';
        return { id: lead + x.id, icon: false, label: x.label, sub: why || undefined, mainAttrs: { 'data-tool': lead ? null : x.id, 'data-tool-recent': lead ? x.id : null }, data: x };
      };
      function nodes() {
        const groups = o.groups(); const list = all(); const last = found || list.length <= SHORT ? [] : recent.map((id) => list.find((x) => x.id === id)).filter(Boolean).slice(0, SHOWN);
        const rows = groups.length > 1 ? groups.map((g) => ({ id: 'g:' + g.id, label: g.label, icon: false, mainClass: 'dm-tree-heading', rowAttrs: { 'data-tool-group': g.id }, children: g.tools.map((x) => node(x)) })) : list.map((x) => node(x));
        return (last.length ? [{ id: 'g:recent', label: t('analysera.tools.recent'), icon: false, mainClass: 'dm-tree-heading', rowAttrs: { 'data-tool-group': 'recent' }, children: last.map((x) => node(x, 'r:')) }] : []).concat(rows);
      }
      function seek(/** @type {string} */ query) {
        const list = all(); const got = findField.hits(query, list.map((x) => ({ name: x.label, words: words.of('cmd', 'analysis.' + x.at + '.' + x.tool), more: x.group.label })));
        found = query ? new Map(list.map((x, i) => /** @type {[string, any]} */ ([x.id, got[i]])).filter((x) => x[1].score)) : null;
      }
      const go = (/** @type {Tool} */ x) => { o.open(x.at, x.tool); el.dispatchEvent(new CustomEvent('dm-choose', { bubbles: true })); };
      /** The rows, and whether they are others than those that stand. @returns {{rows: any[], other: boolean}} */
      function rowsNow() { const rows = nodes(); const as = JSON.stringify([o.active(), folded, find ? find.query() : '', rows]); const other = as !== drawn; drawn = as; return { rows, other }; }
      /** @type {any} */ let find = null;
      const view = tree.create({ label: t('analysera.tools'), simple: true, nodes: rowsNow().rows, expansion, match: (/** @type {any} */ n) => !!found && found.has(n.id), activeId: o.active(),
        onActivate: (/** @type {any} */ n) => { if (!n.data) return false; go(n.data); return true; } });
      find = findField.create({ label: t('analysera.tools.find'),
        onFind: (query) => { seek(query); view.update({ nodes: rowsNow().rows, filter: query }); return found ? found.size : 0; },
        onEnter: () => { const best = found && Array.from(found).sort((a, b) => b[1].score - a[1].score)[0]; const x = best && all().find((y) => y.id === best[0]); if (x) go(x); } });
      const el = h('div', { class: 'dm-stack-sm', 'data-tool-list': '' }, find.el, view.el);
      /** The dataset, or the tool that is open, is another. The mode asks at every drawing of its own, and a list that stands as it is keeps its rows: one on its way to be pressed is not taken away. */
      function refresh() {
        if (now !== o.active()) { now = o.active(); folded = false; }
        if (find.query()) { seek(find.query()); find.tell(/** @type {any} */ (found).size); }
        const next = rowsNow(); if (next.other) view.update({ nodes: next.rows, activeId: now });
      }
      /** A tool the person has chosen, from here or anywhere else. @param {string} id */
      function used(id) { recent = [id].concat(recent.filter((x) => x !== id)).slice(0, KEPT); idb.setSetting(RECENT, recent).catch(() => {}); }
      idb.getSetting(RECENT, []).then((/** @type {any} */ v) => { if (Array.isArray(v)) recent = recent.concat(v.map(String).filter((x) => !recent.includes(x))); refresh(); }).catch(() => {});
      return { el, refresh, used, tree: view, find };
    }
    return { pick, create, RECENT };
  });
})();
