// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The map of a plan as a chart definition: a detailed plan's uses in Boverket's colours and the rest as outlines; a comprehensive
 * plan as one layer in the plan view's own symbols (colorBy mode 'op', viz/op-symbols through viz/leaflet: fills, hatches, dashes
 * and the legend in the order of BFS 2024:2, PLAN 23 b). The plan view saves it as a map view (Visualisera, dashboards,
 * presentations, published pages) and the export and the documents draw it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-map', ['viz/leaflet', 'data/plan-catalog'], (leaflet, catalog) => {
    /**
     * @param {any} ds a plan dataset @param {any[]} cols its columns
     * @returns {any} what a map chart holds
     */
    function defOf(ds, cols) {
      const slag = ds.plan && ds.plan.slag === 'oversiktsplan' ? 'oversiktsplan' : 'detaljplan';
      const def = leaflet.defaultMap(cols, ds);
      const colorValues = {};
      for (const [k, v] of Object.entries(catalog.COLORS)) colorValues[k.charAt(0).toUpperCase() + k.slice(1)] = v;
      if (slag === 'detaljplan') {
        const uses = leaflet.layerFor(cols, ds, 0); uses.name = D.t('plan.type.anvandning'); uses.filters = [{ field: 'objekttyp', op: '=', value: 'anvandning' }]; uses.colorBy = { column: 'farg', mode: 'category', values: colorValues }; uses.label = 'beteckning'; uses.popup = ['beteckning', 'formulering', 'kategori']; uses.style = Object.assign(uses.style, { weight: 1, fillOpacity: 0.6 });
        const outlines = leaflet.layerFor(cols, ds, 1); outlines.name = D.t('plan.layer.outlines'); outlines.filters = [{ field: 'objekttyp', op: '!=', value: 'anvandning' }]; outlines.colorBy = { column: 'objekttyp', mode: 'category', values: { planomrade: '#111111', egenskap: '#1f6fb2', administrativ: '#8a3ffc', overgang: '#777c84' } }; outlines.label = 'beteckning'; outlines.popup = ['beteckning', 'formulering', 'kategori']; outlines.style = Object.assign(outlines.style, { weight: 1.5, fillOpacity: 0.05 });
        def.layers = [uses, outlines];
        // Drawn in the plan view's symbols (viz/plan-chart), not as these layers' fills and outlines (PLAN 26 g).
        def.plan = 'detaljplan';
      } else {
        // One layer: the symbols are per row, land use drawn first and the boundary last (viz/leaflet sorts them).
        const all = leaflet.layerFor(cols, ds, 0); all.name = ds.name || D.t('plan.slag.oversiktsplan'); all.colorBy = { column: 'tema', mode: 'op' }; all.label = 'innehallstyp'; all.popup = ['tema', 'innehallstyp', 'namn', 'precisering', 'anvandningsstatus']; all.style = Object.assign(all.style, { weight: 1, fillOpacity: 1 });
        def.layers = [all];
      }
      return def;
    }
    return { defOf };
  });
})();
