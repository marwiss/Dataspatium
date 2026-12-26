// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A drawing as the start of a building model (P-605), also one on a PDF page or in a picture, laid at the scale it says, else at 1:100 until it is measured: a new IFC model with a storey (data/ifc-new), the drawing as its underlay
 * (data/underlays), and, when the drawing's coordinate system is known, the model's place on the map (set_site). The model is drawn
 * near its own origin, as IFC wants it: positions far from it, a map's above all, are moved by whole tens of metres, and the map
 * conversion holds the same ones, so that the drawing lies where it did. The drawing itself is never changed, and nothing of it goes
 * into the IFC file (B-134).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/dxf-model', ['data/datasets', 'data/model', 'data/underlays', 'data/dxf-place', 'data/geo'], (datasets, model, underlays, dxfPlace, geo) => {
    /** Metres from its origin past which a drawing is moved to it, and the step it is moved by. */
    const FAR = 1000;
    const STEP = 10;

    /**
     * How a drawing lies in its new model: its unit and axes, the origin of its underlay in metres, and where on the map that is.
     * @param {any} facts the dataset's `model` @param {{units: string, swapped: boolean, bounds: number[]}} src data/underlays sourceOf
     * @returns {{units: string, swapped: boolean, origin: number[], crs: string, eastings: number, northings: number}}
     */
    function placeOf(facts, src) {
      const units = src.units || dxfPlace.propose(Object.assign({}, facts, { bounds: src.bounds })).units;
      const core = Array.isArray(facts.core) && (facts.core[2] > facts.core[0] || facts.core[3] > facts.core[1]) ? facts.core : src.bounds;
      const to = underlays.transformOf({ units, swapped: src.swapped, scale: 1, rotation: 0, origin: [0, 0] }).to;
      const a = to([core[0], core[1]]); const b = to([core[2], core[3]]);
      const low = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
      const crs = (facts.place && facts.place.crs) || '';
      const base = crs || Math.hypot(low[0], low[1]) > FAR ? low.map((v) => Math.floor(v / STEP) * STEP) : [0, 0];
      return { units, swapped: !!src.swapped, origin: base.map((v) => -v || 0), crs, eastings: base[0], northings: base[1] };
    }

    /** The model's place on the map as one change set of its own. @param {string} id @param {{crs: string, eastings: number, northings: number}} at */
    async function georeference(id, at) {
      const lonLat = geo.toWgs84({ type: 'Point', coordinates: [at.eastings, at.northings] }, at.crs).coordinates;
      const degrees = (v) => Math.round(v * 1e8) / 1e8;
      await D.ensure(['model-new', 'recipes'], () => null);
      const tools = D.require('ai/write-tools');
      const cs = tools.create(id);
      const got = tools.call(cs, 'set_site', { latitude: degrees(lonLat[1]), longitude: degrees(lonLat[0]), elevation: null, crs: at.crs, eastings: at.eastings, northings: at.northings, rotation: 0, site_name: null, vertical_datum: null });
      if (got && got.error) throw new Error(String(got.error));
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)), provenance: JSON.stringify({ card: 'dxf-model', at: new Date().toISOString() }), changeset_id: cs.id });
    }

    /**
     * @param {string} id the drawing's dataset
     * @returns {Promise<{dataset: any, storey: string, crs: string, placeError: string}>} `placeError` why the place was not written,
     *   when the model was made all the same
     */
    async function create(id) {
      const ds = await datasets.get(id);
      const page = ds && !model.isDxf(ds) ? underlays.candidates([ds])[0] : null; if (!ds || !(page || model.isDxf(ds))) throw new Error(D.t('dxf.model.err.notdrawing'));
      const file = page ? (await underlays.filesOf(ds, page.kind))[0] : null;
      const at = page ? { units: undefined, swapped: undefined, origin: [0, 0], crs: '', eastings: 0, northings: 0 } : placeOf(ds.model || {}, /** @type {any} */ (await underlays.sourceOf({ dataset: id, kind: 'dxf' })));
      const ifcNew = await D.ensure(['model-new'], () => D.require('data/ifc-new'));
      const made = (await ifcNew.create({ name: D.t('dxf.model.name', { name: ds.name }), project: ds.name })).dataset;
      const storeys = (made.model && made.model.storeys) || [];
      const storey = String((storeys[0] && storeys[0].name) || '');
      let placeError = '';
      if (at.crs) await georeference(made.id, at).catch((err) => { placeError = String((err && err.message) || err); });
      const said = page ? await D.require('data/underlay-drawing').scaleOn({ dataset: id, kind: page.kind, file: file && file.name }).catch((/** @type {any} */ err) => { D.log('dxf-model', err); return null; }) : null;
      await underlays.write(made.id, [Object.assign({ dataset: id, kind: page ? page.kind : 'dxf', storey, origin: at.origin, scale: page ? said || 100 : 1, rotation: 0, opacity: 0.6, visible: true }, page ? { file: file && file.name } : { units: at.units, swapped: at.swapped })]);
      return { dataset: await datasets.get(made.id), storey, crs: placeError ? '' : at.crs, placeError };
    }
    return { placeOf, create };
  });
})();
