// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A detailed plan's building rights as a volume model in IFC (PLAN 28.7, P4, B-106 A5 item 26, E12): every area of the plan whose
 * provision sets a highest height above the ground (viz/plan-3d.heightOf, as the plan's 3D view raises it) becomes an
 * IfcSpatialZone of type RESERVATION, its outline in SWEREF 99 TM extruded from the ground to that height, referenced in the
 * IfcSite with IfcRelReferencedInSpatialStructure. The zone's Name is the provision's designation, its Description the
 * provision's text and its LongName the plan's name. The file is IFC 4.3 (IFC4X3_ADD2) in metres, georeferenced with
 * IfcProjectedCRS EPSG:3006 and IfcMapConversion from an origin at the plan's middle rounded to whole metres; the ground is the
 * model's height 0, since the plan does not say where the ground lies, so a height over the zero plane (RH 2000) is left out and
 * counted. The model is its own file and dataset, never part of a building's model: the plan stays the plan (B8). Asks nothing,
 * fetches nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-volumes', ['data/plan-meter', 'data/plan-check', 'viz/plan-3d', 'data/model'], (planMeter, planCheck, plan3d, model) => {
    /** IFC's alphabet for a GlobalId: 128 bits in 22 characters, the first carrying two of them. */
    const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    /** A new GlobalId from 128 random bits. */
    function newGlobalId() {
      const b = new Uint8Array(16);
      crypto.getRandomValues(b);
      let n = 0n;
      for (const x of b) n = (n << 8n) | BigInt(x);
      let s = '';
      for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)] + s; n >>= 6n; }
      return s;
    }
    /** A STEP real: always with its decimal point, never in exponent form. @param {number} v */
    const real = (v) => { const t = (Math.round(v * 1e4) / 1e4).toFixed(4).replace(/0+$/, ''); return t === '-0.' ? '0.' : t; };
    /**
     * A STEP string: quotes doubled, a backslash doubled, and every character beyond printable ASCII written as \X2\…\X0\ (UTF-16).
     * @param {any} v
     */
    function str(v) {
      let out = '';
      for (const ch of String(v === null || v === undefined ? '' : v).slice(0, 2000)) {
        const c = ch.codePointAt(0) || 0;
        if (c === 39) out += "''";
        else if (c === 92) out += '\\\\';
        else if (c >= 32 && c <= 126) out += ch;
        else if (c < 32) out += ' ';
        else {
          let hex = '';
          for (let i = 0; i < ch.length; i++) hex += ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
          out += '\\X2\\' + hex + '\\X0\\';
        }
      }
      return `'${out}'`;
    }

    /**
     * The plan's volumes: per area with a highest height above the ground, its polygons in SWEREF 99 TM and the height; the
     * areas whose height is over the zero plane are counted.
     * @param {string} planId
     * @returns {Promise<{name: string, volumes: Array<{name: string, text: string, polys: number[][][][], height: number}>, absolute: number}>}
     */
    async function volumesOf(planId) {
      const { rows } = await planMeter.planOf(planId);
      const ds = await D.require('data/datasets').get(planId);
      const volumes = []; let absolute = 0;
      for (const row of rows) {
        const h = plan3d.heightOf(row);
        if (h.height === null && h.absolute !== null) { absolute++; continue; }
        if (!(h.height > 0)) continue;
        const a = planCheck.areaOf(row);
        if (!a || !a.polys.length) continue;
        volumes.push({ name: String(row.beteckning || ''), text: String(row.formulering || ''), polys: a.polys, height: h.height });
      }
      return { name: (ds && ds.name) || '', volumes, absolute };
    }

    /**
     * The volumes as an IFC 4.3 file. @param {{name: string, volumes: any[]}} plan @param {{date?: Date}} [o] @returns {string}
     */
    function ifcText(plan, o = {}) {
      const lines = []; let next = 1;
      const add = (t) => { const id = next++; lines.push(`#${id}=${t};`); return id; };
      const pts = plan.volumes.flatMap((v) => v.polys.flatMap((rings) => rings[0]));
      const box = pts.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
      const mid = pts.length ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : [0, 0];
      const e0 = Math.round(mid[0]); const n0 = Math.round(mid[1]);
      const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
      const up = add('IFCDIRECTION((0.,0.,1.))');
      const east = add('IFCDIRECTION((1.,0.,0.))');
      const axes = add(`IFCAXIS2PLACEMENT3D(#${origin},#${up},#${east})`);
      const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${axes},$)`);
      const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${context},$,.MODEL_VIEW.,$)`);
      const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},#${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},#${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},#${add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
      const project = add(`IFCPROJECT('${newGlobalId()}',$,${str(plan.name)},${str(D.t('planvolumes.description'))},$,$,$,(#${context}),#${units})`);
      const crs = add(`IFCPROJECTEDCRS('EPSG:3006',${str('SWEREF 99 TM')},$,$,$,$,$)`);
      add(`IFCMAPCONVERSION(#${context},#${crs},${real(e0)},${real(n0)},0.,1.,0.,$)`);
      const sitePlace = add(`IFCLOCALPLACEMENT($,#${axes})`);
      const site = add(`IFCSITE('${newGlobalId()}',$,${str(plan.name)},$,$,#${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
      add(`IFCRELAGGREGATES('${newGlobalId()}',$,$,$,#${project},(#${site}))`);
      const zones = [];
      for (const v of plan.volumes) {
        const solids = [];
        for (const rings of v.polys) {
          const curves = rings.map((ring) => {
            const open = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
            const ids = open.map((p) => add(`IFCCARTESIANPOINT((${real(p[0] - e0)},${real(p[1] - n0)}))`));
            return open.length >= 3 ? add(`IFCPOLYLINE((${ids.concat(ids[0]).map((i) => '#' + i).join(',')}))`) : null;
          });
          if (!curves[0]) continue;
          const holes = curves.slice(1).filter(Boolean);
          const profile = holes.length ? add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#${curves[0]},(${holes.map((i) => '#' + i).join(',')}))`) : add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${curves[0]})`);
          solids.push(add(`IFCEXTRUDEDAREASOLID(#${profile},#${axes},#${up},${real(v.height)})`));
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
     * highest height above the ground. @param {string} planId @returns {Promise<{meta: any, zones: number, absolute: number}>}
     */
    async function create(planId) {
      const plan = await volumesOf(planId);
      if (!plan.volumes.length) throw new Error(D.t('planvolumes.err.none'));
      const name = D.t('planvolumes.name', { plan: plan.name });
      const bytes = new TextEncoder().encode(ifcText(plan));
      const meta = await model.createIfcDataset({ name, fileName: name + '.ifc', bytes, source: { kind: 'derived', connectorName: plan.name, planId } });
      return { meta, zones: plan.volumes.length, absolute: plan.absolute };
    }

    return { newGlobalId, str, volumesOf, ifcText, create };
  });
})();
