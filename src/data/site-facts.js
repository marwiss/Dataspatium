// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The place in IFC (PLAN 25 step 8 P2, B-106, the plan's E12): what applies where a model stands, read from the workspace, and
 * the steps that write it on IFC's own places. The plan stays a plan in its own standard; the model only points at it and carries
 * the limits IFC has a place for:
 * - the binding plan (a detailed plan or area regulations, data/plan-basis) as a document reference on the IfcSite (set_document,
 *   ifc-model-ops 1.9.0): its designation as the identification, its name, and its kind as the description;
 * - the limits its provisions give where the model stands, in Pset_SiteCommon (set_properties): BuildingHeightLimit, the least
 *   highest height above the ground (viz/plan-3d.heightOf; a height over the zero plane stays in the plan), BuildableArea, the
 *   least Största byggnadsarea in m², and SiteCoverageRatio, the least as a share (data/plan-check.buildingAreaLimit). IFC has no
 *   place for a lowest height, the number of storeys, a distance to the boundary or how a height is measured; those stay in the
 *   plan and the card Pröva mot detaljplanen tries them;
 * - the property (fastighet) from a property layer of the workspace whose area holds the place (data/site-layers), as
 *   Pset_LandRegistration.LandID. The property register's map is not the boundary on the ground, so the source is told.
 * Where the site's own outline goes in IFC is not decided (the plan's D3): it is not written.
 * The same facts reach the AI (ai/model-tools get_site_rules) as facts, never as a decision: the board decides.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-facts', ['data/plan-basis', 'data/plan-check', 'data/plan-meter', 'data/plan-geometry', 'data/site-layers', 'viz/plan-3d', 'data/plan-maps'], (planBasis, planCheck, planMeter, pg, siteLayers, plan3d, planMaps) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const r3 = (v) => Math.round(v * 1000) / 1000;
    /** At most this many provisions at the place are told. */
    const MAX_PROVISIONS = 20;
    /** A GlobalId of the model's IfcSite in its STEP text. */
    const SITE = /#\d+\s*=\s*IFCSITE\s*\(\s*'([0-9A-Za-z_$]{22})'/i;

    /** The GlobalId of the model's IfcSite, or null. @param {string} text the STEP text (its start) */
    const siteIdOf = (text) => { const m = SITE.exec(str(text)); return m ? m[1] : null; };
    const inArea = (a, x, y) => x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3]
      && a.polys.some((rings) => pg.inRing(x, y, rings[0]) && !rings.slice(1).some((ring) => pg.inRing(x, y, ring)));

    /**
     * The limits a plan's provisions give at a point: the rows whose area holds it, the least highest height above the ground, and
     * the least Största byggnadsarea in m² and as a share. Pure: the plan's rows (data/plan.fromRows) in, numbers out.
     * @param {any[]} rows @param {{e: number, n: number}} at SWEREF 99 TM
     * @returns {{height: number|null, absolute: number|null, area: number|null, coverage: number|null, provisions: string[]}}
     */
    function limitsAt(rows, at) {
      let height = null; let absolute = null; let area = null; let coverage = null;
      const provisions = [];
      for (const row of rows || []) {
        const a = planCheck.areaOf(row);
        if (!a || !inArea(a, at.e, at.n)) continue;
        const text = str(row.formulering).trim();
        if (text && provisions.length < MAX_PROVISIONS && !provisions.includes(text)) provisions.push(text);
        const hgt = plan3d.heightOf(row);
        if (hgt.height !== null) height = height === null ? hgt.height : Math.min(height, hgt.height);
        if (hgt.absolute !== null) absolute = absolute === null ? hgt.absolute : Math.min(absolute, hgt.absolute);
        const b = planCheck.buildingAreaLimit(row);
        if (b && b.m2) area = area === null ? b.m2 : Math.min(area, b.m2);
        if (b && b.percent) coverage = coverage === null ? b.percent / 100 : Math.min(coverage, b.percent / 100);
      }
      return { height, absolute, area, coverage: coverage === null ? null : r3(coverage), provisions };
    }

    /**
     * The property whose area holds a point of the model, from the workspace's layers that are not buildings: its designation and
     * the layer, or null. @param {any[]} list the workspace's datasets @param {{toTM: (x: number, y: number) => number[]}} place
     * @param {number[]} middle [x, y] in the model's own metres
     */
    async function landAt(list, place, middle) {
      for (const c of await siteLayers.candidatesIn(list)) {
        if (siteLayers.isBuildings(c.name, []) || siteLayers.themeOf(c.name) || await planMaps.isPlanMap(c.id).catch(() => false)) continue;
        let layer = null;
        try { layer = await siteLayers.layerOf(c.id, place); } catch (err) { D.log('site-facts', err); }
        if (!layer) continue;
        for (const item of layer.items) {
          const ring = item.rings[0];
          if (item.kind !== 'parcel' || !item.label || !ring || ring.length < 4 || !pg.inRing(middle[0], middle[1], ring)) continue;
          if (item.area && item.rings.slice(1).some((hole) => pg.inRing(middle[0], middle[1], hole))) continue;
          return { label: item.label, layer: layer.name, accuracy: layer.accuracy };
        }
      }
      return null;
    }

    /**
     * What applies where a model stands: the basis, the binding plan with its limits there, the comprehensive plan's guidance and
     * the property. @param {string} modelId @param {{toTM: (x: number, y: number) => number[]}} place
     * @param {number[]} middle the model's middle [x, y] in its own metres @param {any[]} list the workspace's datasets
     */
    async function factsAt(modelId, place, middle, list) {
      const tm = place.toTM(middle[0], middle[1]);
      const at = { e: tm[0], n: tm[1] };
      const r = await planBasis.basisOf(modelId, at, list);
      const p = r.plans[0] || null;
      let limits = { height: null, absolute: null, area: null, coverage: null, provisions: [] };
      if (p) limits = limitsAt((await planMeter.planOf(p.id)).rows, at);
      const land = await landAt(list, place, middle);
      return { at: { e: Math.round(at.e * 10) / 10, n: Math.round(at.n * 10) / 10 }, basis: r.basis, mapped: (r.mapped || []).slice(0, 8),
        plan: p ? { id: p.id, name: p.name, namn: p.namn, beteckning: p.beteckning, slag: p.slag, status: p.status, datum: p.datum, kommun: p.kommun, from: p.from } : null,
        limits, overview: r.overview, land };
    }

    /**
     * The steps that write the facts on IFC's places, as [tool, arguments] for the write tools; none for what is not known.
     * @param {any} facts factsAt @param {string} siteId the IfcSite's GlobalId @returns {Array<[string, any]>}
     */
    function stepsOf(facts, siteId) {
      const out = [];
      if (!siteId) return out;
      const p = facts.plan;
      if (p && (p.beteckning || p.namn || p.name)) {
        // A proposal is written as one, so that the file never reads as if it were the plan in force (F517 a).
        const proposal = facts.basis === 'forslag' || planBasis.notInForce(p.status, p.lagakraft) === 'forslag';
        out.push(['set_document', { ids: [siteId], name: p.namn || p.name || null, identification: p.beteckning || null, location: null, description: D.t(proposal ? 'planbasis.forslag.doc' : 'planbasis.' + p.slag) + (proposal && p.status ? ` (${p.status})` : '') }]);
      }
      const l = facts.limits || {};
      const props = [];
      if (l.height !== null && l.height !== undefined) props.push({ name: 'BuildingHeightLimit', value: l.height });
      if (l.area !== null && l.area !== undefined) props.push({ name: 'BuildableArea', value: l.area });
      if (l.coverage !== null && l.coverage !== undefined) props.push({ name: 'SiteCoverageRatio', value: l.coverage });
      if (props.length) out.push(['set_properties', { ids: [siteId], pset: 'Pset_SiteCommon', properties: props }]);
      if (facts.land && facts.land.label) out.push(['set_properties', { ids: [siteId], pset: 'Pset_LandRegistration', properties: [{ name: 'LandID', value: facts.land.label }] }]);
      return out;
    }

    /**
     * What applies where a model dataset stands, from its georeference, at its origin: factsAt with the
     * placement, or `{place: null}` when the model has none (ai/model-tools get_site_rules, data/permit-ready).
     * @param {string} modelId @param {any[]} list the workspace's datasets
     */
    async function forModel(modelId, list) {
      const place = await planCheck.placeOf(modelId);
      if (!place) return { place: null, basis: null, plan: null, limits: null, overview: null, land: null };
      return Object.assign({ place }, await factsAt(modelId, place, [0, 0], list));
    }

    /**
     * How a building's outline lies to a shape of a layer: whether any part of it is in the area, how near the shape is, and whether
     * the building stands in a hole of the area. A hole is no part of the area: it is often meant, such as land taken out of the shore
     * protection. An outline over a hole's edge is in the area, partly. @param {number[][]} ring the outline, closed
     * @param {number[][][]} rings the shape in the same coordinates: an area's outer ring and its holes, or lines
     * @param {boolean} area whether it is an area @returns {{inside: boolean, distance: number|null, hole: boolean}}
     */
    function lieOf(ring, rings, area) {
      const parts = rings.filter((r) => r.length >= 2);
      let distance = null;
      for (const r of parts) { const d = planCheck.edgeDistance(ring, r); if (d !== null && (distance === null || d < distance)) distance = d; }
      if (distance === 0) return { inside: true, distance: 0, hole: false };
      const outer = parts[0];
      if (!area || !outer || outer.length < 4) return { inside: false, distance, hole: false };
      const [x, y] = ring[0];
      if (pg.inRing(x, y, outer)) {
        const hole = parts.slice(1).some((r) => pg.inRing(x, y, r));
        return { inside: !hole, distance: hole ? distance : 0, hole };
      }
      return pg.inRing(outer[0][0], outer[0][1], ring) ? { inside: true, distance: 0, hole: false } : { inside: false, distance, hole: false };
    }

    /** Within this many metres an area the building does not stand in is told as near. */
    const NEAR = 100;
    /** The columns a condition's label is read from: the soil, the kind of remain or protection, its name. */
    const CONDITION_LABELS = /^(jordart|jordart_?tx|jg2_tx|berggrund|lamningstyp|l[äa]mningstyp|skyddstyp|typ|namn|name|beteckning|benamning|ben[äa]mning)$/i;
    const r1 = (v) => Math.round(v * 10) / 10;
    /**
     * The site's conditions at a building (P3, B-106 E12): for each map layer of the workspace that tells of one
     * (data/site-layers.themeOf), whether the building's outline lies in one of its areas, else how near the nearest is within NEAR
     * metres, with the labels of the areas it lies in, the layer and the day it was fetched. Facts with their source, never a decision;
     * where there is no detailed plan they are what the board tries the location against. A building in a hole of an area is not in
     * the area, and `hole` says that it stands in one.
     * @param {{toTM: (x: number, y: number) => number[]}} place the model's placement @param {number[][]} ring the building's outline in
     *   SWEREF 99 TM, closed @param {any[]} list the workspace's datasets
     * @returns {Promise<Array<{theme: string, layer: string, id: string, date: string|null, inside: boolean, hole: boolean, distance: number|null, labels: string[], truncated: boolean}>>}
     */
    async function conditionsOf(place, ring, list) {
      const out = [];
      if (!place || !ring || ring.length < 4) return out;
      for (const c of await siteLayers.candidatesIn(list)) {
        const theme = siteLayers.themeOf(c.name);
        if (!theme) continue;
        let layer = null;
        try { layer = await siteLayers.layerOf(c.id, place, { labels: CONDITION_LABELS }); } catch (err) { D.log('site-facts', err); }
        if (!layer) continue;
        const meta = (list || []).find((d) => d && d.id === c.id) || {};
        let inside = false; let hole = false; let distance = null; const labels = new Set();
        for (const item of layer.items) {
          const lie = lieOf(ring, item.rings.map((r) => r.map((p) => place.toTM(p[0], p[1]))), !!item.area);
          hole = hole || lie.hole;
          if (lie.inside) { inside = true; if (item.label) labels.add(item.label); } else if (lie.distance !== null && (distance === null || lie.distance < distance)) distance = lie.distance;
        }
        out.push({ theme, layer: layer.name, id: c.id, date: str(meta.updatedAt || meta.createdAt).slice(0, 10) || null, inside, hole: hole && !inside,
          distance: inside ? 0 : distance !== null && distance <= NEAR ? r1(distance) : null, labels: Array.from(labels).slice(0, 5), truncated: layer.truncated });
      }
      return out;
    }

    /** The distances the neighbouring buildings are counted within, in metres: next to the building, and around it. */
    const NEIGHBOURS = { near: 50, around: 150 };
    /**
     * The existing buildings around a building, from the workspace's building layers (data/site-layers): how many lie within
     * NEIGHBOURS.near and NEIGHBOURS.around metres of its outline, how near the nearest is, and how many overlap it (a building that
     * stands there now, which the new one may replace). The basis for the question whether a building outside a detailed plan forms
     * a new coherent settlement (sammanhållen bebyggelse, 1 kap. 4 § and 4 kap. 2 § PBL), which the board decides: facts with their
     * layers, never a decision. Null without a building layer in the workspace.
     * @param {{toTM: (x: number, y: number) => number[]}} place @param {number[][]} ring the building's outline in SWEREF 99 TM, closed
     * @param {any[]} list the workspace's datasets
     * @returns {Promise<{near: number, around: number, overlapping: number, nearest: number|null, layers: Array<{layer: string, date: string|null}>, truncated: boolean}|null>}
     */
    async function neighboursOf(place, ring, list) {
      if (!place || !ring || ring.length < 4) return null;
      const out = { near: 0, around: 0, overlapping: 0, nearest: /** @type {number|null} */ (null), layers: /** @type {any[]} */ ([]), truncated: false };
      for (const c of await siteLayers.candidatesIn(list)) {
        if (siteLayers.themeOf(c.name)) continue;
        let layer = null;
        try { layer = await siteLayers.layerOf(c.id, place); } catch (err) { D.log('site-facts', err); }
        if (!layer || !layer.items.some((x) => x.kind === 'building')) continue;
        const meta = (list || []).find((d) => d && d.id === c.id) || {};
        out.layers.push({ layer: layer.name, date: str(meta.updatedAt || meta.createdAt).slice(0, 10) || null });
        out.truncated = out.truncated || layer.truncated;
        for (const item of layer.items) {
          if (item.kind !== 'building') continue;
          if (!item.area || (item.rings[0] || []).length < 4) continue;
          const lie = lieOf(ring, item.rings.map((r) => r.map((p) => place.toTM(p[0], p[1]))), true);  // a house in another's courtyard does not overlap it
          const d = lie.distance;
          if (d === null) continue;
          if (lie.inside) { out.overlapping++; continue; }
          if (d <= NEIGHBOURS.near) out.near++;
          if (d <= NEIGHBOURS.around) out.around++;
          if (out.nearest === null || d < out.nearest) out.nearest = d;
        }
      }
      if (!out.layers.length) return null;
      out.nearest = out.nearest === null ? null : Math.round(out.nearest * 10) / 10;
      return out;
    }

    return { MAX_PROVISIONS, NEAR, NEIGHBOURS, siteIdOf, limitsAt, landAt, factsAt, forModel, stepsOf, conditionsOf, neighboursOf, lieOf };
  });
})();
