// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The legend of a comprehensive plan in the inspector (B-95), as on a printed plan map: the groups in the order of Boverket's
 * regulations (BFS 2024:2, 3 kap.: utvecklingsinriktning, mark- och vattenanvändning, riksintressen, miljökvalitetsnormer …,
 * länsstyrelsens invändningar, konsekvenser), each category with the swatch the map draws it in (viz/op-symbols paints both), its
 * count, and for land use its area; under each group the ställningstaganden that concern its areas. Only what shows on the map is
 * in it. Choosing a category chooses its areas on the map; choosing a ställningstagande marks its areas and opens its text beside
 * the map. Every group folds (dm-collapsible), remembered in the browser.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/op-legend', ['ui/base', 'ui/collapsible', 'ui/icons', 'viz/op-symbols', 'data/plan', 'data/geo'], (base, collapsible, icons, opSymbols, plan, geo) => {
    const { h, t, i18n, replace } = base;
    /** The browser setting the folds are kept under. */
    const MEMORY = 'plan.legend';
    /** Ställningstaganden named per group, at most. */
    const STATEMENTS = 12;

    /**
     * The legend.
     * @param {{rows: any[], hidden?: Set<string>, layerOf: (row: any) => string, pick?: (rows: any[]) => void,
     *   statementsFor?: (rows: any[]) => any[], showStatement?: (s: any) => void}} o `layerOf` the key of a row's layer (hidden layers
     *   are left out), `statementsFor` the ställningstaganden that concern rows (ui/bearbeta/plan-sections), `showStatement` marks a
     *   ställningstagande's areas and opens its text
     * @returns {{el: HTMLElement, update: (hidden: Set<string>) => void, groups: () => any[]}}
     */
    function create(o) {
      const body = h('div', { class: 'dm-stack-sm', 'data-op-legend-body': '' });
      const el = collapsible.create({ heading: t('map.legend'), memory: MEMORY, fold: 'section', attrs: { 'data-op-legend': '' } }, [body]);
      let groups = [];
      /** A category's line: its swatch, its words with count (and hectares for land use), choosing its areas. */
      const entryLine = (g, e) => {
        const ha = g.id === 'markochvattenanvandning' && e.sym.mark === 'polygon' ? e.rows.reduce((s, r) => s + plan.areaM2(geo.parseGeometry(r.geometri)), 0) / 10000 : 0;
        const extra = [i18n.formatNumber(e.rows.length), ha >= 0.05 ? `${i18n.formatNumber(Math.round(ha * 10) / 10)} ha` : ''].filter(Boolean).join(' · ');
        return h('button', { type: 'button', class: 'dm-plan-provision', title: t('op.legend.choose', { n: e.rows.length }), 'data-op-entry': e.key, 'data-op-group': g.id, onclick: o.pick ? () => o.pick(e.rows) : null },
          h('span', { class: 'dm-plan-provision-swatch' }, opSymbols.swatch(e.sym)),
          h('span', { class: 'dm-plan-provision-text' }, h('span', { text: e.label }), h('span', { class: 'dm-faint', text: ' ' + extra })));
      };
      /** The ställningstaganden of a group's areas, each marking its areas and opening its text. */
      const statementsOf = (g) => {
        if (!o.statementsFor) return null;
        const list = o.statementsFor(g.entries.flatMap((e) => e.rows));
        if (!list.length) return null;
        return h('div', { class: 'dm-stack-sm dm-op-statements', 'data-op-statements': g.id },
          h('p', { class: 'dm-small dm-faint', text: t('op.legend.statements', { n: list.length }) }),
          list.slice(0, STATEMENTS).map((s) => h('button', { type: 'button', class: 'dm-plan-provision', title: t('op.legend.statement.hint'), 'data-op-statement': s.avsnitt, onclick: o.showStatement ? () => o.showStatement(s) : null },
            h('span', { class: 'dm-plan-provision-swatch' }, icons.icon('book-open', 16)), h('span', { class: 'dm-plan-provision-text', text: s.rubrik || s.avsnitt }))),
          list.length > STATEMENTS ? h('p', { class: 'dm-small dm-faint', text: t('plan.select.more', { n: list.length - STATEMENTS }) }) : null);
      };
      function update(hidden) {
        const shown = (o.rows || []).filter((r) => r && r.geometri && !(hidden && hidden.has(o.layerOf(r))));
        groups = opSymbols.legend(shown);
        el.setAttribute('data-op-legend', String(groups.reduce((n, g) => n + g.entries.length, 0)));
        if (!groups.length) { replace(body, h('p', { class: 'dm-help dm-small', text: t('layers.legend.none') })); return; }
        replace(body,
          h('p', { class: 'dm-help dm-small', text: t('op.legend.lead') }),
          groups.map((g) => collapsible.create({ heading: g.label, level: 1, memory: MEMORY, fold: g.id, count: g.entries.length, attrs: { 'data-op-legend-group': g.id, title: g.law ? t('op.legend.law', { law: g.law }) : null } },
            g.entries.map((e) => entryLine(g, e)).concat([statementsOf(g)].filter(Boolean)))));
      }
      update(o.hidden || new Set());
      return { el, update, groups: () => groups };
    }
    return { create, MEMORY };
  });
})();
