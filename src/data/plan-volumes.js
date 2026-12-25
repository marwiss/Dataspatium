// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan's building rights as a volume model in IFC (PLAN 28.7, P4, B-106 A5 item 26, E12): every area of the plan whose
 * provision sets a highest height above the ground (viz/plan-3d.heightOf, as the plan's 3D view raises it) becomes an
 * IfcSpatialZone of type RESERVATION, its outline in SWEREF 99 TM extruded from the ground to that height, referenced in the
 * IfcSite with IfcRelReferencedInSpatialStructure. The zone's Name is the provision's designation, its Description the
 * provision's text and its LongName the plan's name. The file is IFC 4.3 (IFC4X3_ADD2) in metres, georeferenced with
 * IfcProjectedCRS EPSG:3006 and IfcMapConversion from an origin at the plan's middle rounded to whole metres.
 *
 * The plan does not say where the ground lies. When the terrain is read for it (viz/plan-3d.groundOf: Mark ur höjdmodellen in the
 * plan's 3D view, or the ground around a building), every volume has its height in RH 2000: a height over the ground stands on the
 * ground at the area's middle, a height over the zero plane (+45,0) reaches from there to it, and a provision with a lower and an
 * upper edge (BFS 2020:5 3 kap. 1 §) lies between them. So it is too when the plan has only such edges. Else the ground is the model's
 * height 0, and the heights over the zero plane are left out and counted.
 *
 * When a height over the zero plane needs a ground and none is read, a terrain of the workspace is used where it covers the plan's
 * areas (data/plan-ground), and named. A Norwegian plan's use areas stand to the regulated heights drawn in them
 * (data/no-plan-heights, P-748), and its file is in the plan's own UTM zone and NN2000. A German plan's file is in its own UTM zone too,
 * with the height system the plan names, or none when it only says NHN (data/plan-xplan).
 *
 * The model is its own file and dataset, never part of a building's model: the plan stays the plan (B8). Asks nothing,
 * fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-volumes', ['data/plan-meter', 'data/plan-check', 'viz/plan-3d', 'data/model', 'data/ifc-step', 'data/geo', 'data/georef', 'data/plan-geometry', 'data/no-plan-heights', 'data/plan-ground', 'data/datasets'], (planMeter, planCheck, plan3d, model, ifcStep, geo, georef, pg, noHeights, planGround, datasets) => {
    /** A new GlobalId, and a STEP string (data/ifc-step, shared with the other writers). */
    const newGlobalId = ifcStep.newGlobalId;
    const str = (v) => ifcStep.stepString(v);
    /** A STEP real: always with its decimal point, never in exponent form. @param {number} v */
    const real = (v) => { const t = (Math.round(v * 1e4) / 1e4).toFixed(4).replace(/0+$/, ''); return t === '-0.' ? '0.' : t; };

    /** The UTM zones of Norway's municipalities and of Germany's states, by EPSG code; the first is the usual one. */
    const ZONES = { NO: [25833, 25832, 25835], DE: [25832, 25833] };
    const zoneOf = (land, crs) => (ZONES[land] ? (ZONES[land].includes(Number(geo.crsCode(crs))) ? Number(geo.crsCode(crs)) : ZONES[land][0]) : 3006);
    /** The height system of a plan's levels: the country's one, or what a German plan says; '' when it does not say which. */
    const systemOf = (land, facts) => (land === 'NO' ? 'NN2000' : land === 'DE' ? (facts.hojdsystem ? geo.heightLabel(facts.hojdsystem) : '') : 'RH 2000');

    /**
     * The plan's volumes: per area with a highest height, its polygons in SWEREF 99 TM, its underside and its height; `levelled`
     * whether the undersides are heights in RH 2000 (else they are over the ground), and `absolute` the areas left out because their
     * height is over the zero plane and the ground there is not read.
     * @param {string} planId @param {{groundAt?: ((lon: number, lat: number) => number|null)|null}} [o] the ground, else what is read for the plan
     * @returns {Promise<{name: string, volumes: Array<{name: string, text: string, polys: number[][][][], bottom: number, height: number, row: any}>, absolute: number, left: any[], groundAt: ((lon: number, lat: number) => number|null)|null, levelled: boolean, ground: string, land: string, zone: number, system: string}>}
     *   `left` the rows of the areas left out, `groundAt` the ground that was used, `ground` the workspace's terrain that was used, `zone` the UTM zone's EPSG code the file is to have (3006 but in Norway and Germany), `system` the height system's name, '' when the plan does not say it
     */
    async function volumesOf(planId, o = {}) {
      const { rows, facts } = await planMeter.planOf(planId);
      const land = String(facts.land || 'SE');
      const regulated = new Map(noHeights.areasOf(rows).flatMap((a) => [[a.rows[0], a.heights]]));
      const ds = await D.require('data/datasets').get(planId);
      const edge = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
      const items = [];
      for (const row of rows) {
        if (row.objekttyp !== 'anvandning' && row.objekttyp !== 'egenskap') continue;
        const own = regulated.get(row);
        const h = own ? noHeights.top(own) : plan3d.heightOf(row); const lower = edge(row.underkant);
        const upper = h.height !== null ? null : h.absolute !== null ? h.absolute : lower !== null ? edge(row.overkant) : null;
        if (upper === null && !(h.height > 0)) continue;
        const a = planCheck.areaOf(row);
        if (a && a.polys.length) items.push({ row, a, height: h.height, lower, upper, text: [row.formulering].concat(own ? own.map((x) => x.row.formulering) : []).map((x) => String(x || '').trim()).filter(Boolean).join('. ') });
      }
      let groundAt = o.groundAt !== undefined ? o.groundAt : plan3d.groundOf(planId); let ground = '';
      const needs = items.filter((i) => i.upper !== null && i.lower === null);
      if (o.groundAt === undefined && !groundAt && needs.length) {
        const middle = (i) => { const p = pg.pole(i.a.polys[0], 1); return geo.swerefToWgs84(p[0], p[1]); };
        const standing = items.filter((i) => i.height !== null).map(middle);
        const got = await planGround.ofWorkspace(await datasets.list(), standing.concat(needs.map(middle)));
        // An area whose height is over the ground must not be lost for a terrain that ends before it.
        if (got && standing.every((p) => got.at(p[0], p[1]) !== null)) { groundAt = got.at; ground = got.name; }
      }
      const levelled = !!groundAt || (items.length > 0 && items.every((i) => i.upper !== null && i.lower !== null));
      const volumes = []; let absolute = 0; const left = [];
      for (const { row, a, height, lower, upper, text } of items) {
        const p = groundAt ? pg.pole(a.polys[0], 1) : null;
        const middle = p ? geo.swerefToWgs84(p[0], p[1]) : null;
        const read = groundAt && middle ? groundAt(middle[0], middle[1]) : null;
        const under = !levelled ? 0 : Number.isFinite(read) ? Number(read) : null;
        const bottom = upper !== null && lower !== null ? lower : under;
        // Without the ground at the place a height over the zero plane has no underside, and one over the ground no level.
        if (bottom === null || (upper !== null && !levelled)) { absolute++; left.push(row); continue; }
        const depth = upper !== null ? upper - bottom : Number(height);
        if (depth > 0.05) volumes.push({ name: String(row.beteckning || ''), text, polys: a.polys, bottom, height: depth, row });
        else { absolute++; left.push(row); }
      }
      return { name: (ds && ds.name) || '', volumes, absolute, left, groundAt: groundAt || null, levelled, ground, land, zone: zoneOf(land, facts.crs), system: systemOf(land, facts) };
    }

    /**
     * The volumes as an IFC 4.3 file. @param {{name: string, volumes: any[], levelled?: boolean, land?: string, zone?: number, system?: string}} plan @param {{date?: Date}} [o] @returns {string}
     */
    function ifcText(plan, o = {}) {
      const lines = []; let next = 1;
      const add = (t) => { const id = next++; lines.push(`#${id}=${t};`); return id; };
      const utm = !!ZONES[plan.land]; const zone = utm ? Number(plan.zone) : 3006;
      const placed = zone === 3006 ? plan.volumes : plan.volumes.map((v) => Object.assign({}, v, { polys: v.polys.map((rings) => rings.map((ring) => ring.map((p) => { const ll = geo.swerefToWgs84(p[0], p[1]); return geo.fromWgs84(ll[0], ll[1], zone); }))) }));
      const system = plan.system === undefined ? systemOf(plan.land, {}) : plan.system; const heights = system.replace(/\s/g, '');
      const pts = placed.flatMap((v) => v.polys.flatMap((rings) => rings[0]));
      const box = pts.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
      const mid = pts.length ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : [0, 0];
      const e0 = Math.round(mid[0]); const n0 = Math.round(mid[1]);
      // Heights in RH 2000 are counted from the lowest underside's whole metre, which the map conversion says.
      const h0 = plan.levelled && plan.volumes.length ? Math.floor(Math.min(...plan.volumes.map((v) => v.bottom))) : 0;
      const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
      const up = add('IFCDIRECTION((0.,0.,1.))');
      const east = add('IFCDIRECTION((1.,0.,0.))');
      const axes = add(`IFCAXIS2PLACEMENT3D(#${origin},#${up},#${east})`);
      // TrueNorth is true north (F662 a), which lies the meridian convergence from the map's, along which the volumes lie.
      const north = (georef.trueNorthOf({ crs: 'EPSG:' + zone, eastings: e0, northings: n0, rotation: 0 }) || 0) * Math.PI / 180;
      const trueNorth = add(`IFCDIRECTION((${Math.sin(north).toFixed(9)},${Math.cos(north).toFixed(9)}))`);
      const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${axes},#${trueNorth})`);
      const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${context},$,.MODEL_VIEW.,$)`);
      const metre = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'); const second = add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)');
      const speed = add(`IFCDERIVEDUNIT((#${add(`IFCDERIVEDUNITELEMENT(#${metre},1)`)},#${add(`IFCDERIVEDUNITELEMENT(#${second},-1)`)}),.LINEARVELOCITYUNIT.,$,$)`);
      const units = add(`IFCUNITASSIGNMENT((#${metre},#${second},#${speed},#${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},#${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},#${add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
      const project = add(`IFCPROJECT('${newGlobalId()}',$,${str(plan.name)},${str(plan.levelled ? D.t('planvolumes.description.levelled', { system: system || D.t('planvolumes.system.plan') }) : D.t('planvolumes.description'))},$,$,$,(#${context}),#${units})`);
      const crs = add(`IFCPROJECTEDCRS('EPSG:${zone}',${str(utm ? 'ETRS89 / UTM ' + String(zone).slice(3) + 'N' : 'SWEREF 99 TM')},$,${plan.levelled && heights ? `'${heights}'` : '$'},$,$,$)`);
      add(`IFCMAPCONVERSION(#${context},#${crs},${real(e0)},${real(n0)},${real(h0)},1.,0.,$)`);
      const sitePlace = add(`IFCLOCALPLACEMENT($,#${axes})`);
      const site = add(`IFCSITE('${newGlobalId()}',$,${str(plan.name)},$,$,#${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
      add(`IFCRELAGGREGATES('${newGlobalId()}',$,$,$,#${project},(#${site}))`);
      const zones = [];
      for (const v of placed) {
        const solids = [];
        const under = (v.bottom || 0) - h0;
        const base = Math.abs(under) < 1e-4 ? axes : add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((0.,0.,${real(under)}))`)},#${up},#${east})`);
        for (const rings of v.polys) {
          const curves = rings.map((ring) => {
            const open = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
            const ids = open.map((p) => add(`IFCCARTESIANPOINT((${real(p[0] - e0)},${real(p[1] - n0)}))`));
            return open.length >= 3 ? add(`IFCPOLYLINE((${ids.concat(ids[0]).map((i) => '#' + i).join(',')}))`) : null;
          });
          if (!curves[0]) continue;
          const holes = curves.slice(1).filter(Boolean);
          const profile = holes.length ? add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#${curves[0]},(${holes.map((i) => '#' + i).join(',')}))`) : add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${curves[0]})`);
          solids.push(add(`IFCEXTRUDEDAREASOLID(#${profile},#${base},#${up},${real(v.height)})`));
        }
        if (!solids.length) continue;
        const rep = add(`IFCSHAPEREPRESENTATION(#${body},'Body','SweptSolid',(${solids.map((i) => '#' + i).join(',')}))`);
        const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
        const place = add(`IFCLOCALPLACEMENT(#${sitePlace},#${axes})`);
        zones.push(add(`IFCSPATIALZONE('${newGlobalId()}',$,${str(v.name || D.t('planvolumes.zone'))},${str(v.text)},$,#${place},#${shape},${str(plan.name)},.RESERVATION.)`));
      }
      if (zones.length) add(`IFCRELREFERENCEDINSPATIALSTRUCTURE('${newGlobalId()}',$,$,$,(${zones.map((i) => '#' + i).join(',')}),#${site})`);
      const stamp = (o.date || new Date()).toISOString().slice(0, 19);
      const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
        `FILE_NAME(${str(plan.name + '.ifc')},'${stamp}',(''),(''),'Dataspatium','Dataspatium','');`, "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;'];
      return head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n';
    }

    /**
     * Make a plan's volume model a model dataset of its own. Throws with words a person can act on when the plan has no area with a
     * highest height that can be raised. @param {string} planId @returns {Promise<{meta: any, zones: number, absolute: number, levelled: boolean, ground: string, land: string, system: string}>}
     */
    async function create(planId) {
      const plan = await volumesOf(planId);
      if (!plan.volumes.length) throw new Error(D.t(!plan.absolute ? 'planvolumes.err.none' : ZONES[plan.land] ? 'planvolumes.err.ground.no' : 'planvolumes.err.ground'));
      const name = D.t('planvolumes.name', { plan: plan.name });
      const bytes = new TextEncoder().encode(ifcText(plan));
      const meta = await model.createIfcDataset({ name, fileName: name + '.ifc', bytes, source: { kind: 'derived', connectorName: plan.name, planId } });
      return { meta, zones: plan.volumes.length, absolute: plan.absolute, levelled: plan.levelled, ground: plan.ground, land: plan.land, system: plan.system };
    }

    return { newGlobalId, str, volumesOf, ifcText, create };
  });
})();
