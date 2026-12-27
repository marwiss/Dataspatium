// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The section *Planbestämmelser* of a detailed plan in the inspector (PLAN 19, UL-85), as the list of provisions on a paper plan
 * map after BFS 2020:6: the standard sentences; Gränslinjer with only the boundaries the plan has, drawn by the map's own functions
 * (viz/plan-symbols); Användning av allmän plats, av kvartersmark and av vattenområde as coloured squares with the designation;
 * Egenskapsbestämmelser för allmän plats, kvartersmark and vattenområde under their categories in italics, with the designations'
 * indices below the line, prickmark, korsmark and ringmark as patterns and the symbols of height and exit; Administrativa
 * bestämmelser and Genomförandetid last. Every heading and every category folds in and out (dm-collapsible), remembered in the
 * browser. A provision shown once stands for all its areas; choosing it chooses them on the map. A provision without a
 * designation has none here either (never a dash). What is chosen on the map (`chosen` rows, `chosenLine` a boundary) is marked
 * in the list, and `reveal` opens its headings and brings it into view. A property provision linked to only some of a use area's uses says which
 * (BFS 2020:6 2.5: "gäller B"). The list itself is data/plan-legend's, which the plan sheet writes too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-provisions', ['ui/base', 'ui/collapsible', 'data/plan-geometry', 'data/plan-legend', 'viz/plan-symbols'], (base, collapsible, pg, legend, symbols) => {
    const { h, t } = base;
    /** The browser setting the folds are kept under. */
    const MEMORY = 'plan.provisions';
    const str = (v) => (v === null || v === undefined ? '' : String(v));

    /** The use form of a row (BFS 2020:6: allmän plats, kvartersmark, vattenområde): data/plan-geometry's, shared with the check of a building. */
    const formOf = pg.formOf;
    /** The boundaries a plan has (data/plan-legend). */
    const lineTypesOf = legend.lineTypesOf;

    /**
     * The section for a plan.
     * @param {{rows: any[], info?: any, lineTypes?: string[]|null, entryOf?: (row: any) => any, pick?: (rows: any[]) => void, chosen?: any[], chosenLine?: string|null}} o
     *   lineTypes the boundaries the map drew (else computed here), entryOf the catalogue's entry of a row (its symbol), pick
     *   chooses the areas of a provision on the map
     * @returns {HTMLElement}
     */
    function create(o) {
      const rows = (o.rows || []).filter((r) => r.objekttyp && r.objekttyp !== 'planomrade');
      const model = legend.sections(o);
      const chosen = new Set(o.chosen || []);
      const isChosen = (it) => (it.line ? it.line === o.chosenLine : it.rows.some((r) => chosen.has(r)));
      const fold = (id, heading, level, children) => collapsible.create({ heading, level, memory: MEMORY, fold: id, count: null, attrs: { 'data-plan-provisions-part': id } }, children);
      /** A provision's line: its swatch, its wording, and the way to its areas on the map. */
      const line = (it) => {
        const extra = [];
        if (it.note) extra.push(h('span', { class: 'dm-faint', text: ' ' + it.note }));
        if (it.value) extra.push(h('span', { class: 'dm-faint', text: ' ' + it.value }));
        if (it.part) extra.push(h('span', { class: 'dm-faint', 'data-plan-provision-part': it.part, text: ` (${t('plan.dp.applies.part', { uses: it.part })})` }));
        const entry = it.rows.length ? it : null;
        const on = isChosen(it);
        return h('button', { type: 'button', class: 'dm-plan-provision' + (on ? ' is-chosen' : ''), 'aria-current': on ? 'true' : null, 'data-plan-provision-chosen': on ? '' : null, title: entry && entry.rows.length > 1 ? t('plan.provisions.areas', { n: entry.rows.length }) : t('plan.provisions.show'), 'data-plan-provision': entry ? str(entry.rows[0].objektid) : null,
          onclick: entry && o.pick ? () => o.pick(entry.rows) : null },
        h('span', { class: 'dm-plan-provision-swatch' }, it.swatch ? symbols.swatchCanvas(it.swatch) : null), h('span', { class: 'dm-plan-provision-text' }, h('span', { text: it.text }), ...extra));
      };
      // The lead is the sentence of a Swedish plan map (BFS 2020:6).
      const parts = model.title ? [] : [h('p', { class: 'dm-help dm-small', 'data-plan-provisions-lead': '' }, t('plan.provisions.lead'), model.unmarked ? ' ' + t('plan.provisions.lead.all') : '')];
      for (const part of model.parts) {
        const children = part.groups ? part.groups.map((g) => fold(g.id, g.category, 2, g.items.map(line))) : part.items.map(line);
        if (part.text) children.push(h('p', { class: 'dm-small', text: part.text }));
        parts.push(fold(part.id, [part.heading || t(part.headingKey), part.subKey ? t(part.subKey) : part.sub].filter(Boolean).join(': '), 1, children));
      }
      return collapsible.create({ heading: t('plan.provisions'), memory: MEMORY, fold: 'section', attrs: { 'data-plan-provisions': String(rows.length) } }, parts);
    }
    /**
     * Show what is chosen in the list under `root`: every heading above its first marked line opened (not remembered) and the line
     * brought into view. Returns the line, or null.
     * @param {HTMLElement} root @param {boolean} [seen] false: the headings are opened, and the panel stays where it is
     */
    function reveal(root, seen = true) {
      const el = /** @type {HTMLElement|null} */ (root.querySelector('[data-plan-provision-chosen]'));
      if (!el) return null;
      for (let p = el.parentElement; p && p !== root; p = p.parentElement) if (p.tagName === 'DM-COLLAPSIBLE' && typeof (/** @type {any} */ (p)).reveal === 'function') /** @type {any} */ (p).reveal();
      if (seen) try { el.scrollIntoView({ block: 'center' }); } catch (_e) { /* not laid out */ }
      return el;
    }
    return { create, reveal, formOf, lineTypesOf, MEMORY };
  });
})();
