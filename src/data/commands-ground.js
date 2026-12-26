// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands between drawings, models and the ground: a DXF drawing as a map layer (P-2874, data/dxf-geo). Each does what its button
 * does and says what it took for given: a system or a unit that was not in the call is named with where it came from, so that a guess
 * is never taken for a fact. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-ground', ['data/datasets', 'data/model'], (datasets, model) => {
    const t = (k, p) => D.t(k, p);
    const nameOf = (v) => String(v || '').trim();

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      /** Those asked for that are not among those there are, said with them. */
      const known = (wanted, there, d) => { const none = wanted.find((x) => !there.includes(x)); if (none !== undefined) throw new Error(t('commands.err.among', { what: none, name: d.name, list: there.slice(0, 40).join(', ') || '–' })); };

      define({
        name: 'create_layer_from_drawing',
        async run(a) {
          const [maker, geo] = await D.ensure(['model'], () => [D.require('data/dxf-geo'), D.require('data/geo')]);
          const d = await dataset(a.dataset); if (!model.isDxf(d)) throw new Error(t('commands.err.drawing', { name: d.name }));
          const facts = d.model || {}; const guess = maker.guess(facts); const named = !!((facts.place && facts.place.crs) || facts.crs);
          const crs = a.crs ? String(geo.crsCode(a.crs)) : guess.crs; const unit = a.unit || guess.unit; if (!crs) throw new Error(t('dxf.geo.err.crs')); if (!unit) throw new Error(t('dxf.geo.err.choice'));
          known(a.without_layers || [], (facts.layers || []).map((l) => l.name), d);
          const made = await maker.toPlaces(d.id, { crs, unit, name: nameOf(a.name) || undefined, without: a.without_layers ? new Set(a.without_layers) : undefined });
          return { id: made.id, name: made.name, rows: made.rowCount || 0, crs: 'EPSG:' + crs, crs_from: a.crs ? 'given' : named && crs === guess.crs ? 'file' : 'coordinates', unit, unit_from: a.unit ? 'given' : unit === facts.units ? 'file' : 'coordinates' };
        },
      });
      // --- next
    }
    return { add };
  });
})();
