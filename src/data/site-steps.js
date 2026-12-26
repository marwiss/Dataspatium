// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The steps of a site model from an area on the map, whole: the terrain model's heights (api/heights, which asks for its consent and
 * its key on the person's press), set_site and create_terrain (data/site-model) and the layers chosen after them (data/site-parts).
 * For the form Platsmodell ur kartan (ui/datasets/site-from-map) and the command generate_site_steps. Nothing is changed here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-steps', ['data/site-model', 'data/site-parts', 'data/plan-underlay'], (siteModel, siteParts, planUnderlay) => {
    /** Whether a model is placed on the map: its `from` is 'map', 'site' (only IfcSite's latitude and longitude); null when not at all. @param {string} id */
    const placeOf = async (id) => (await D.ensure(['kontrollera'], () => D.require('data/plan-check'))).placeOf(id);
    /** The schema a file's header says. @param {string} file */
    const schemaOf = (file) => (/FILE_SCHEMA\s*\(\s*\(\s*'(IFC\w*?)(?:_ADD\d|_TC\d)*'/i.exec(file) || ['', 'IFC4'])[1].toUpperCase();

    /**
     * @param {{plan: any, into?: {id: string, place: any}|null, terrain: boolean, layers: any[], height?: number, width?: number, onLayers?: () => void}} o
     *   plan: data/site-model planOf's; into: the model placed on the map that the steps are for, null for a new one without a place;
     *   terrain: whether the ground becomes an element (it is read all the same, for the layers to lie on); layers, height and width: data/site-parts stepsOf's;
     *   onLayers: the heights are read and the layers begin
     * @returns {Promise<{steps: Array<{tool: string, args: any}>, elevation: number|null, layers: any[]}>} elevation: the zero set_site gives a new model; layers: what came of each
     */
    async function build(o) {
      const { plan, into } = o; const t = D.t;
      const heights = await D.ensure(['api'], () => D.require('api/heights'));
      const grid = await D.require('ui/viz/basemap-choice').withHeightKey(() => heights.grid(plan.box, { cell: plan.used, ask: true }));
      const built = into ? { steps: siteModel.terrainInto(grid, plan, into.place, t('sitemodel.terrain')), elevation: null } : siteModel.stepsOf(grid, plan, { terrain: t('sitemodel.terrain') });
      // The terrain's step is the last, and is left out when the terrain is off.
      const head = o.terrain ? built.steps : built.steps.slice(0, -1);
      if (!o.layers.length) return { steps: head, elevation: built.elevation, layers: [] };
      if (o.onLayers) o.onLayers();
      const file = into ? await D.require('data/model-links').spatialOf(into.id) : ''; const day = D.require('ui/i18n').formatDate();
      const fromTM = into ? /** @type {any} */ (planUnderlay.fromTMOf(into.place)) : siteModel.fromTMOf(plan);
      const got = await siteParts.stepsOf({ layers: o.layers, terrain: built.steps[built.steps.length - 1].args, area: plan.ring, fromTM, schema: schemaOf(file),
        names: siteParts.buildingNames(file), ...siteParts.roadsIn(file), before: head.length, refs: o.terrain ? 1 : 0, height: o.height, width: o.width, z0: into ? into.place.z0 : built.elevation,
        terrainSource: o.terrain ? { name: t('sitemodel.source.terrain'), description: [t('sitemodel.source.by', { by: 'Lantmäteriet' }), t('sitemodel.source.licence', { licence: 'CC BY 4.0' }), t('sitemodel.source.day', { day })].join(' ') } : null });
      if (!head.length && !got.steps.length) throw new Error(t('sitemodel.err.nolayers'));
      return { steps: head.concat(got.steps), elevation: built.elevation, layers: got.layers };
    }
    /** The place's own name, else the origin's latitude and longitude. @param {any} plan @param {string} [municipality] */
    const nameOf = (plan, municipality) => { const at = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 4 }); return municipality ? D.t('sitemodel.name.place', { place: municipality }) : plan ? D.t('sitemodel.name.at', { lat: at(plan.latitude), lon: at(plan.longitude) }) : D.t('sitemodel.name.none'); };
    /** What data/ifc-new makes the site's new model of: a project and a site, no building. @param {string} name @param {string} [municipality] */
    const newModel = (name, municipality) => ({ name, schema: 'IFC4', project: name, site: municipality || name, siteOnly: true });
    return { placeOf, build, nameOf, newModel };
  });
})();
