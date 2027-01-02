// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's site plan (situationsplan) as a PDF, for the card *Pröva mot detaljplanen* and the application's package (P-480): the
 * building's outline, the property and the map layers around it from the workspace, and the detailed plan's area and prickmark
 * (data/site-plan, viz/plan-sheet), marked with the model file's SHA-256. Nothing is fetched and nothing in the workspace changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/site-plan-sheet', ['ui/i18n', 'data/model', 'data/plan-meter', 'data/plan-geometry', 'data/site-facts', 'data/site-layers', 'data/site-plan', 'viz/plan-sheet', 'data/title-block'], (i18n, model, planMeter, pg, siteFacts, siteLayers, sitePlan, planSheet, titleBlock) => {
    const t = (k, p) => i18n.t(k, p);
    /**
     * @param {{id: string, name: string}} ds the model @param {any} building ui/kinds/plan-check-card.buildingOf
     * @param {{list: any[], planId?: string}} o the workspace's datasets, and the plan whose area and prickmark are drawn
     * @returns {Promise<{blob: Blob, scale: number, dimensions: number}>}
     */
    async function make(ds, building, o) {
      const parcels = await planMeter.parcelsOf(building.place, o.list).catch((err) => { D.log('site-plan', err); return null; });
      const layerIds = (await siteLayers.candidatesIn(o.list)).filter((c) => !siteLayers.themeOf(c.name)).map((c) => c.id);
      const ground = await D.require('ui/viz/map-overlays').groundOfIds(layerIds);
      const file = await model.original(ds.id);
      const sha = file ? await D.require('platform/digest').sha256Hex(file.bytes) : '';
      const facts = await siteFacts.forModel(ds.id, o.list).catch(() => null);
      const open = await planMeter.openAreaOf(ds.id).catch((err) => { D.log('site-plan', err); return null; });
      let planRows = []; let entryOf = null; let planName = ''; let planStatus = ''; let planState = ''; let planIn = 1;
      if (o.planId) {
        const got = await planMeter.planOf(o.planId);
        entryOf = got.entryOf;
        planRows = got.rows.filter((row) => row.objekttyp === 'planomrade' || (row.objekttyp === 'egenskap' && pg.patternOf(row, got.entryOf(row)) === 'prick'));
        planIn = sitePlan.shareIn(building, got.rows);
        const chosen = o.list.find((p) => p.id === o.planId) || {}; const said = chosen.plan || {};
        planName = chosen.name || ''; planStatus = String(said.status || ''); planState = D.require('data/plan-basis').notInForce(planStatus, said.datumLagakraft);
      }
      const options = sitePlan.sheetOf({ building, parcels, ground, planRows, plan: planName, planStatus, planState, planIn, open,
        facts: { model: ds.name, file: file ? file.name : '', sha256: sha, property: facts && facts.land ? facts.land.label : await titleBlock.propertyOf(ds.id), date: i18n.formatDate() } });
      options.site.title = titleBlock.into(options.site.title, ((await D.require('data/model-drawings').read(ds.id)) || {}).block);
      const sheet = planSheet.build(Object.assign(options, entryOf ? { entryOf } : {}));
      return { blob: await planSheet.toPdf(sheet, { title: `${t('siteplan.title')} ${ds.name}` }), scale: sheet.scale, dimensions: options.facts.dimensions.length };
    }
    /**
     * The site plan of a model with the detailed plan that holds its place, if one does (data/site-facts). Throws with words a person
     * can act on when the model has no place or no elements. @param {{id: string, name: string}} ds @param {any[]} list
     */
    async function forModel(ds, list) {
      const { building, planId } = await siteOf(ds, list);
      return make(ds, building, { list, planId });
    }
    /** The building with the detailed plan that holds its place. @param {{id: string}} ds @param {any[]} list @param {{own?: boolean}} [o] own: a model without a place is measured too, in its own coordinates */
    async function siteOf(ds, list, o = {}) {
      const site = await siteFacts.forModel(ds.id, list).catch((err) => { D.log('site-plan', err); return null; });
      const planCard = D.require('ui/kinds/plan-check-card');
      const planId = site && site.plan && planCard.plansIn(list).some((p) => p.id === site.plan.id) ? site.plan.id : '';
      return { building: await planCard.buildingOf(ds.id, planId, o), planId };
    }
    /** The sheet's area summary as a table, for Areor in Analysera: the same building and the same count (P-225). @param {{id: string}} ds @param {any[]} list */
    async function areasFor(ds, list) {
      const { building } = await siteOf(ds, list, { own: true }); const open = await planMeter.openAreaOf(ds.id);
      return sitePlan.tableOf(sitePlan.areasOf(building, open), building.ground.from);
    }
    return { make, forModel, areasFor };
  });
})();
