// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The views beside a server's tree (F184 b): a project's containers grouped by the latest revision's state or status, by
 * classification, container type or team in place of the folders of their paths. The view is a way to look at the same containers,
 * chosen per project and kept in this browser; nothing on the server changes, and what a search has narrowed stays narrowed.
 *
 *   serverViews.VIEWS     serverViews.viewOf(projectRow)     serverViews.setView(projectRow, view)
 *   serverViews.groups(view, entries, titles) -> [{ key, label, entries }]     serverViews.titles(template)     serverViews.typeName(kind)
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-views', ['ui/base'], (base) => {
    const { t, i18n } = base;
    const VIEWS = ['path', 'state', 'status', 'classification', 'type', 'team'];
    const STATES = ['wip', 'shared', 'published'];
    const KEY = 'dataspatium.cde.view';
    const KEPT = 200;
    const kept = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_e) { return {}; } };

    /** The view of a project's row: 'path' (the folders) unless another was chosen. @param {string} projectRow */
    const viewOf = (projectRow) => { const v = kept()[projectRow]; return VIEWS.includes(v) ? v : 'path'; };
    /** Choose a project's view. @param {string} projectRow @param {string} view */
    function setView(projectRow, view) {
      const all = kept();
      delete all[projectRow];
      if (VIEWS.includes(view) && view !== 'path') all[projectRow] = view;
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-KEPT)))); } catch (_e) { /* not kept: private mode */ }
    }

    /**
     * The entries (ui/datasets/server-place) under the view's values: the states in their order, the others by name, and those without
     * a value last. @param {string} view @param {any[]} entries
     * @param {(kind: string, value: string) => string} [titled] a code in words, as the project's template has it
     * @returns {Array<{key: string, label: string, entries: any[]}>}
     */
    function groups(view, entries, titled = (_k, v) => v) {
      const by = new Map();
      for (const e of entries) {
        const value = view === 'state' ? e.state : view === 'status' ? e.status : view === 'classification' ? e.classification : view === 'type' ? e.type : e.team ? String(e.team.team_id || '') : '';
        const key = String(value || '');
        if (!by.has(key)) by.set(key, { key, label: !key ? t('places.server.view.none.' + view) : view === 'state' ? (STATES.includes(key) ? t('places.server.view.state.' + key) : key) : view === 'team' ? String(e.team.name || key) : titled(view, key), entries: [] });
        by.get(key).entries.push(e);
      }
      const order = (g) => (!g.key ? 2 : 1);
      return Array.from(by.values()).sort((a, b) => order(a) - order(b) || (view === 'state' ? STATES.indexOf(a.key) - STATES.indexOf(b.key) : a.label.localeCompare(b.label, i18n.locale(), { numeric: true })));
    }

    /** A container type's name: the app's words for the server's own types, else the project's name for it. @param {string} kind */
    const typeName = (kind) => (i18n.has('cde.type.' + kind) ? t('cde.type.' + kind) : String(kind));
    /**
     * A status or a classification with its title in the project's template, a container type in words. @param {any} template or null
     * @returns {(view: string, value: string) => string}
     */
    function titles(template) {
      const tpl = template || {};
      const lists = { status: tpl.status_codes, classification: tpl.classification && tpl.classification.codes };
      return (view, value) => {
        if (view === 'type') return typeName(value);
        const hit = Array.isArray(lists[view]) ? lists[view].find((c) => c && String(c.code) === value) : null;
        return hit && hit.title ? `${value} – ${hit.title}` : value;
      };
    }

    return { VIEWS, viewOf, setView, groups, titles, typeName };
  });
})();
