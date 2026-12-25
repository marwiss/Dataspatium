// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The legend of a comprehensive plan in the inspector (B-95), as on a printed plan map: the groups in the order of Boverket's
 * regulations (BFS 2024:2, 3 kap.: utvecklingsinriktning, mark- och vattenanvändning, riksintressen, miljökvalitetsnormer …,
 * länsstyrelsens invändningar, konsekvenser), each category with the swatch the map draws it in (viz/op-symbols paints both), its
 * count, and for land use its area; under each group the ställningstaganden that concern its areas.
 *
 * Every category is linked to the map both ways: its eye shows or hides just that category (a hidden one stays in the legend,
 * dimmed, to be shown again; a hidden layer leaves it), and the category itself marks its areas, or unmarks them when they are all
 * marked (aria-pressed), adding to what is marked already; Avmarkera clears the marking. A ställningstagande marks its areas and
 * opens its text beside the map. Every group folds (dm-collapsible), remembered in the browser. All of it is buttons, reached
 * with Tab and pressed with Enter or Space.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/op-legend', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/icons', 'viz/op-symbols', 'data/plan', 'data/geo', 'viz/word-break'], (base, basic, collapsible, icons, opSymbols, plan, geo, wordBreak) => {
    const { h, t, i18n, replace } = base;
    /** The browser setting the folds are kept under. */
    const MEMORY = 'plan.legend';
    /** Ställningstaganden named per group, at most. */
    const STATEMENTS = 12;

    /**
     * The legend.
     * @param {{rows: any[], grid?: any, hidden?: Set<string>, layerOf: (row: any) => string, state?: () => {hiddenCats: Set<string>, picked: any[]},
     *   toggleCategory?: (key: string) => void, mark?: (rows: any[], on: boolean) => void, clear?: () => void,
     *   colour?: (use: string, rows: any[]) => void, statementsFor?: (rows: any[]) => any[], showStatement?: (s: any) => void}} o `grid` the plan's coordinate system, which its areas are measured in, `layerOf` the key of a row's layer (hidden layers
     *   are left out), `state` the categories hidden and the areas marked, `toggleCategory` shows or hides a category, `mark` marks or
     *   unmarks areas, `colour` lets the municipality choose the colour of a land use (P-1572), `clear` unmarks all, `statementsFor` the ställningstaganden that concern rows (ui/bearbeta/plan-sections),
     *   `showStatement` marks a ställningstagande's areas and opens its text
     * @returns {{el: HTMLElement, update: (hidden: Set<string>) => void, groups: () => any[]}}
     */
    function create(o) {
      const body = h('div', { class: 'dm-stack-sm', 'data-op-legend-body': '' });
      const el = collapsible.create({ heading: t('map.legend'), memory: MEMORY, fold: 'section', attrs: { 'data-op-legend': '' } }, [body]);
      let groups = [];
      /** Whether the plan is a German Flächennutzungsplan (data/plan-xplan-fp), whose order is not Boverket's. */
      const german = () => groups.some((g) => g.entries.some((e) => e.key.startsWith('de|')));
      let hiddenLayers = o.hidden || new Set();
      const st = () => (o.state ? o.state() : { hiddenCats: new Set(), picked: [] });
      /** A land use's name without what the entry says of its status. */
      const useName = (e) => { const s = String(e.rows[0].innehallstyp || e.sym.category); return s.charAt(0).toUpperCase() + s.slice(1); };
      /** A category's line: its eye, then its swatch and words with count (and hectares for land use), marking its areas. */
      const entryLine = (g, e, now) => {
        const off = now.hiddenCats.has(e.key);
        const marked = !off && e.rows.length > 0 && e.rows.every((r) => now.picked.has(r));
        const ha = (g.id === 'markochvattenanvandning' || (e.sym.own && e.key.startsWith('de|'))) && e.sym.mark === 'polygon' ? e.rows.reduce((s, r) => s + plan.areaM2(geo.parseGeometry(r.geometri), o.grid), 0) / 10000 : 0;
        const extra = [i18n.formatNumber(e.rows.length), ha >= 0.05 ? `${i18n.formatNumber(Math.round(ha * 10) / 10)} ha` : ''].filter(Boolean).join(' · ');
        const eyeLabel = t(off ? 'op.legend.show' : 'op.legend.hide', { name: e.label });
        const eye = basic.button({ label: eyeLabel, icon: off ? 'eye-off' : 'eye', 'icon-only': true, variant: 'ghost', size: 'sm', title: eyeLabel, pressed: String(!off), 'data-op-eye': e.key, onClick: () => { if (o.toggleCategory) o.toggleCategory(e.key); } });
        const entry = h('button', { type: 'button', class: 'dm-plan-provision', 'aria-pressed': String(marked), disabled: off ? '' : null, title: off ? t('op.legend.off') : t(marked ? 'op.legend.unmark' : 'op.legend.mark', { n: e.rows.length }), 'data-op-entry': e.key, 'data-op-group': g.id,
          onclick: o.mark ? () => o.mark(e.rows, !marked) : null },
          h('span', { class: 'dm-plan-provision-swatch' }, opSymbols.swatch(e.sym, undefined, undefined, true)),
          h('span', { class: 'dm-plan-provision-text' }, h('span', { text: wordBreak.soft(e.label) }), h('span', { class: 'dm-faint', text: ' ' + extra })));
        return h('div', { class: 'dm-op-entry' + (off ? ' dm-op-entry-off' : ''), 'data-op-entry-line': e.key, 'data-op-off': off ? '' : null }, eye, entry,
          o.colour && e.sym.code ? basic.button({ label: t('op.legend.colour', { name: useName(e) }), icon: 'paint-bucket', 'icon-only': true, variant: 'ghost', size: 'sm', title: t('op.legend.colour', { name: useName(e) }), 'data-op-colour': e.key,
            onClick: () => o.colour(useName(e), groups.flatMap((x) => x.entries).filter((x) => x.sym.code === e.sym.code).flatMap((x) => x.rows)) }) : null);
      };
      /** The ställningstaganden of a group's shown areas, each marking its areas and opening its text. */
      const statementsOf = (g, now) => {
        if (!o.statementsFor) return null;
        const list = o.statementsFor(g.entries.filter((e) => !now.hiddenCats.has(e.key)).flatMap((e) => e.rows));
        if (!list.length) return null;
        return h('div', { class: 'dm-stack-sm dm-op-statements', 'data-op-statements': g.id },
          h('p', { class: 'dm-small dm-faint', text: t('op.legend.statements', { n: list.length }) }),
          list.slice(0, STATEMENTS).map((s) => h('button', { type: 'button', class: 'dm-plan-provision', title: t('op.legend.statement.hint'), 'data-op-statement': s.avsnitt, onclick: o.showStatement ? () => o.showStatement(s) : null },
            h('span', { class: 'dm-plan-provision-swatch' }, icons.icon('book-open', 16)), h('span', { class: 'dm-plan-provision-text', text: s.rubrik || s.avsnitt }))),
          list.length > STATEMENTS ? h('p', { class: 'dm-small dm-faint', text: t('plan.select.more', { n: list.length - STATEMENTS }) }) : null);
      };
      /** The legend again for the layers shown (keeping the focus on the same eye or category). @param {Set<string>} [hidden] */
      function update(hidden) {
        if (hidden) hiddenLayers = hidden;
        const raw = st();
        const now = { hiddenCats: raw.hiddenCats || new Set(), picked: new Set(raw.picked || []) };
        const active = /** @type {any} */ (document.activeElement);
        const focused = active && el.contains(active) ? (active.closest('[data-op-colour]') ? ['data-op-colour', active.closest('[data-op-colour]').getAttribute('data-op-colour')] : active.closest('[data-op-eye]') ? ['data-op-eye', active.closest('[data-op-eye]').getAttribute('data-op-eye')] : active.closest('[data-op-entry]') ? ['data-op-entry', active.closest('[data-op-entry]').getAttribute('data-op-entry')] : null) : null;
        const shown = (o.rows || []).filter((r) => r && r.geometri && !hiddenLayers.has(o.layerOf(r)));
        groups = opSymbols.legend(shown, { shown: true });
        el.setAttribute('data-op-legend', String(groups.reduce((n, g) => n + g.entries.length, 0)));
        if (!groups.length) { replace(body, h('p', { class: 'dm-help dm-small', text: t('layers.legend.none') })); return; }
        const marked = now.picked.size;
        replace(body,
          h('p', { class: 'dm-help dm-small', text: t(german() ? 'op.legend.lead.de' : 'op.legend.lead') }),
          german() ? null : h('p', { class: 'dm-help dm-small', 'data-op-legend-manner': '', text: t('op.legend.manner') }),
          marked && o.clear ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('op.legend.clear', { n: marked }), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.select.clear.hint'), 'data-op-clear': '', onClick: () => o.clear() })) : null,
          groups.map((g) => collapsible.create({ heading: g.label, level: 1, memory: MEMORY, fold: g.id, count: g.entries.length, attrs: { 'data-op-legend-group': g.id, title: g.law ? t('op.legend.law', { law: g.law }) : null } },
            g.entries.map((e) => entryLine(g, e, now)).concat([statementsOf(g, now)].filter(Boolean)))));
        if (focused) {
          const again = /** @type {any} */ (body.querySelector(`[${focused[0]}="${CSS.escape(focused[1])}"]`));
          if (again) { const inner = again.tagName === 'DM-BUTTON' ? again.querySelector('button') || again : again; inner.focus(); }
        }
      }
      update();
      return { el, update, groups: () => groups };
    }
    return { create, MEMORY };
  });
})();
