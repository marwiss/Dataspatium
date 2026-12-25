// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's buildings as geodata (P-416, F520 d): each IfcBuilding's outer shell (data/building-shell) in SWEREF 99 TM with heights
 * in RH 2000, by the model's georeference (data/plan-meter partsOf), written in two ways:
 *
 * - `cityjsonOf`: CityJSON 2.0, a Building with a Solid at LoD 2.2 (ground, walls and roof with their semantics), or a BuildingPart
 *   for each body that stands apart. The eaves are no part of a solid and are left out.
 * - `byggnadOf`: the exchange form in GeoJSON (`application/vnd.lm.byggnad.v1+json`) of Lantmäteriet's national specification
 *   Byggnad, after the schema byggnad-1.0.json at namespace.lantmateriet.se and the document Nationell informationsspecifikation
 *   Byggnad 1.0 (2024-01-08) with its guide 1.1 (2026-02-20), all read 2026-12-23. One `byggnad`, a `byggnadsdel` and a
 *   `solid byggnadsdel` for each body, and a `begränsningsyta` for each surface, in the variant NS LOD 2.3: a horizontal bottenyta,
 *   vertical väggytor, takytor without overhang that close the solid, and the overhangs as takytor of their own. The position's
 *   origin is told as the schema has it: konvertering, from BIM data. The accuracy is not known from a model and is not made up, so
 *   the attributes that need it (absolutHojdBotten, absolutHojdTak) are left out; the heights are in the coordinates.
 *
 * The purpose (`andamalskatalogreferens`, required) is the IfcBuilding's class in Boverket's catalogue of purposes (api/purposes
 * SYSTEM); without one the export says which building lacks it. The identities are the GlobalId's own UUID and, for the parts, ones
 * made from it, so that the same building keeps its identities from one export to the next.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/building', ['data/datasets', 'data/plan-meter', 'data/building-shell', 'data/ifc-step', 'analysis/schedule', 'ui/i18n'], (datasets, planMeter, shell, step, schedule, i18n) => {
    const MEDIA_TYPE = 'application/vnd.lm.byggnad.v1+json';
    /** SWEREF 99 TM with RH 2000, as CityJSON names a system. */
    const SYSTEM = 'https://www.opengis.net/def/crs/EPSG/0/5845';
    const TURF = 'vendor/turf/turf.min.js';
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    const str = (v) => (v === null || v === undefined || typeof v === 'object' ? '' : String(v));
    const refs = (v) => (Array.isArray(v) ? v : [v]).filter((x) => x && x.r).map((x) => x.r);

    /**
     * The buildings of a model as its table of entities tells them: their name, GlobalId and class in the catalogue of purposes, and
     * which building each element belongs to. @param {Array<{id: number, typ: string, text: string}>} entities
     */
    function buildingsOf(entities) {
      const args = new Map(entities.map((e) => [e.id, { typ: e.typ.toUpperCase(), a: schedule.argsOf(e.text) }]));
      const up = new Map(); const classes = new Map(); const buildings = [];
      for (const [id, e] of args) {
        if (e.typ === 'IFCBUILDING') buildings.push({ id, guid: str(e.a[0]), name: str(e.a[2]) || str(e.a[7]), purpose: '' });
        else if (e.typ === 'IFCRELAGGREGATES') for (const c of refs(e.a[5])) up.set(c, refs(e.a[4])[0]);
        else if (e.typ === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') for (const c of refs(e.a[4])) up.set(c, refs(e.a[5])[0]);
        else if (e.typ === 'IFCRELASSOCIATESCLASSIFICATION') for (const c of refs(e.a[4])) classes.set(c, (classes.get(c) || []).concat(refs(e.a[5])));
      }
      const systemOf = (id, depth = 0) => {
        const e = args.get(id);
        if (!e || depth > 16) return '';
        return e.typ === 'IFCCLASSIFICATION' ? str(e.a[3]) : e.typ === 'IFCCLASSIFICATIONREFERENCE' ? refs(e.a[3]).map((r) => systemOf(r, depth + 1))[0] || '' : '';
      };
      for (const b of buildings) for (const r of classes.get(b.id) || []) {
        const e = args.get(r);
        if (!b.purpose && e && e.typ === 'IFCCLASSIFICATIONREFERENCE' && /ndam[aå]lskatalog/i.test(systemOf(r))) b.purpose = str(e.a[1]);
      }
      const known = new Set(buildings.map((b) => b.id));
      const of = (id) => { let x = id; for (let i = 0; i < 64 && x !== undefined; i++) { if (known.has(x)) return x; x = up.get(x); } return buildings.length === 1 ? buildings[0].id : null; };
      return { buildings, of };
    }

    /**
     * A model's buildings with their shells in SWEREF 99 TM and RH 2000, to the millimetre. Throws with words a person can act on
     * when the model has no file, no place, no height above the sea or nothing to make a shell of.
     * @param {string} id the dataset
     */
    async function read(id) {
      const { parts, place } = await planMeter.partsOf(id);
      if (!Number.isFinite(place.z0)) throw Object.assign(new Error(D.t('shell.err.height')), { told: true });
      if (!(/** @type {any} */ (globalThis).turf)) await D.assets.loadVendorScript(TURF);
      const turf = /** @type {any} */ (globalThis).turf;
      const { engine } = await datasets.ensureOpen(id);
      const r = await engine.exec("select id, typ, attribut from _entities where upper(typ) in ('IFCBUILDING', 'IFCRELAGGREGATES', 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELASSOCIATESCLASSIFICATION', 'IFCCLASSIFICATIONREFERENCE', 'IFCCLASSIFICATION')");
      const { buildings, of } = buildingsOf(((r[0] && r[0].values) || []).map((x) => ({ id: Number(x[0]), typ: String(x[1]), text: String(x[2] || '') })));
      const out = []; const without = [];
      const mm = (v) => Math.round(v * 1000) / 1000;
      const placed = (p) => { const tm = place.toTM(p[0], p[1]); return [mm(tm[0]), mm(tm[1]), mm(p[2] + place.z0)]; };
      let last = null;
      for (const b of buildings) {
        const own = parts.filter((p) => of(p.id) === b.id);
        if (!own.length) continue;
        let made;
        try { made = await shell.shellOf(turf, own, { turn }); } catch (err) { last = err; without.push(b.name || b.guid); continue; }
        out.push(Object.assign({}, b, { uuid: step.uuidOf(b.guid) || uuidFor('building ' + b.guid + b.id), flat: made.flat, roofless: made.roofless,
          bodies: made.bodies.map((x) => ({ low: mm(x.low + place.z0), high: mm(x.high + place.z0), area: x.area, volume: x.volume, surfaces: x.surfaces.map((s) => ({ type: s.type, rings: s.rings.map((ring) => ring.map(placed)) })) })) }));
      }
      if (!out.length) throw last || new Error(D.t('shell.err.empty'));
      return { buildings: out, from: place.from, without };
    }
    /** The same UUID for the same key. @param {string} key @returns {string} */
    const uuidFor = (key) => /** @type {string} */ (step.uuidOf(step.globalIdOf(key)));

    // ---- CityJSON -------------------------------------------------------------------------------------------------------------
    const SEMANTICS = { ground: 'GroundSurface', wall: 'WallSurface', roof: 'RoofSurface' };
    const KINDS = ['GroundSurface', 'WallSurface', 'RoofSurface'];
    /** @param {any[]} buildings read's @param {{title?: string, date?: string}} [facts] */
    function cityjsonOf(buildings, facts = {}) {
      const all = buildings.flatMap((b) => b.bodies.flatMap((x) => x.surfaces.filter((s) => SEMANTICS[s.type]).flatMap((s) => s.rings.flat())));
      const min = [0, 1, 2].map((i) => all.reduce((m, p) => Math.min(m, p[i]), Infinity)); const max = [0, 1, 2].map((i) => all.reduce((m, p) => Math.max(m, p[i]), -Infinity));
      const translate = min.map((v) => Math.floor(v));
      const vertices = []; const index = new Map();
      const at = (p) => { const v = p.map((x, i) => Math.round((x - translate[i]) * 1000)); const key = v.join(' '); if (!index.has(key)) { index.set(key, vertices.length); vertices.push(v); } return index.get(key); };
      const solid = (body) => {
        const list = body.surfaces.filter((s) => SEMANTICS[s.type]);
        return [{ type: 'Solid', lod: '2.2', boundaries: [list.map((s) => s.rings.map((r) => r.map(at)))], semantics: { surfaces: KINDS.map((type) => ({ type })), values: [list.map((s) => KINDS.indexOf(SEMANTICS[s.type]))] } }];
      };
      /** @type {Record<string, any>} */ const objects = {};
      const height = (body) => Math.round((body.high - body.low) * 1000) / 1000;
      for (const b of buildings) {
        const attributes = Object.assign({}, b.name ? { name: b.name } : {}, b.purpose ? { function: b.purpose } : {}, { GlobalId: b.guid, measuredHeight: Math.max(...b.bodies.map(height)) });
        const o = { type: 'Building', attributes };
        objects[b.uuid] = o;
        if (b.bodies.length === 1) { Object.assign(o, { geometry: solid(b.bodies[0]) }); continue; }
        const children = b.bodies.map((_x, i) => uuidFor(`${b.uuid} part ${i}`));
        Object.assign(o, { children });
        b.bodies.forEach((x, i) => { objects[children[i]] = { type: 'BuildingPart', parents: [b.uuid], attributes: { measuredHeight: height(x) }, geometry: solid(x) }; });
      }
      return { type: 'CityJSON', version: '2.0', metadata: Object.assign({ referenceSystem: SYSTEM, geographicalExtent: min.concat(max) }, facts.title ? { title: facts.title } : {}, facts.date ? { referenceDate: facts.date } : {}),
        transform: { scale: [0.001, 0.001, 0.001], translate }, CityObjects: objects, vertices };
    }

    // ---- Nationell specifikation Byggnad ---------------------------------------------------------------------------------------
    /** @param {any[]} buildings read's @param {{from: string, now: string}} facts how the model is placed ('map' or 'site'), and the time */
    function byggnadOf(buildings, facts) {
      const lacking = buildings.filter((b) => !b.purpose);
      if (lacking.length) throw Object.assign(new Error(D.t('shell.err.purpose', { names: lacking.map((b) => b.name || b.guid).join(', ') })), { told: true });
      const method = { typ: 'konvertering', variant: facts.from === 'map' ? 'BIM-data till geodata, geodetiskt referenssystem' : 'BIM-data till geodata, kartesiskt koordinatsystem' };
      const about = () => ({
        geometri: { typ: 'yta', koordinatsystemPlan: 'EPSG:3006', hojdsystem: 'EPSG:5613', dimension: 3 },
        geometrimetadata: Object.assign({ lagesbestamningsmetodIPlan: method, lagesbestamningsmetodIHojd: method }, facts.from === 'map' ? {} : { osakertLage: 'lägesplacering i ungefärligt läge' }),
      });
      const closed = (r) => r.concat([r[0]]);
      const features = [];
      const add = (properties, geometry = null) => features.push({ type: 'Feature', id: properties.objektidentitet, geometry, properties });
      for (const b of buildings) {
        add({ 'feature:typ': 'byggnad', objektidentitet: b.uuid, versionGiltigFran: facts.now, andamalskatalogreferens: { kod: b.purpose }, indelningsgrund: 'ingen', BALByggnad: false });
        b.bodies.forEach((x, i) => {
          const part = uuidFor(`${b.uuid} part ${i}`); const solid = uuidFor(`${b.uuid} solid ${i}`);
          add({ 'feature:typ': 'byggnadsdel', objektidentitet: part, byggnad: b.uuid, variantNSLOD: '2.3' });
          add({ 'feature:typ': 'solid byggnadsdel', objektidentitet: solid, byggnadsdel: part });
          x.surfaces.forEach((s, j) => {
            const eave = s.type === 'overhang';
            const own = s.type === 'ground' ? { 'feature:typ': 'bottenyta', planlage: 'fasad', hojdlageBotten: 'byggnadsdelens lägsta höjd' }
              : s.type === 'wall' ? { 'feature:typ': 'väggyta', planlage: 'fasad', lutandeVaggyta: false } : { 'feature:typ': 'takyta', takdel: eave ? 'överhäng' : 'takyta utan överhäng' };
            add(Object.assign(own, { objektidentitet: uuidFor(`${b.uuid} surface ${i} ${j}`), byggnadsdel: part }, eave ? {} : { solidByggnadsdel: solid }, { geometribeskrivning: about() }),
              { type: 'Polygon', coordinates: s.rings.map(closed) });
          });
        });
      }
      return { type: 'FeatureCollection', 'feature:mediatyp': MEDIA_TYPE, crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3006' } }, features };
    }

    /** What the person is told beside the file: what was closed flat, and the buildings left out. */
    function noteOf(got) {
      const area = got.buildings.reduce((s, b) => s + b.flat, 0);
      return [got.buildings.some((b) => b.roofless) ? D.t('shell.note.roofless') : area >= 1 ? D.t('shell.note.flat', { area: i18n.formatNumber(area, { maximumFractionDigits: 0 }) }) : '',
        got.from === 'map' ? '' : D.t('shell.note.site'), got.without.length ? D.t('shell.note.without', { names: got.without.join(', ') }) : ''].filter(Boolean).join(' ');
    }
    /** @param {string} id @param {'cityjson'|'byggnad'} format @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id, format) {
      const got = await read(id);
      const meta = await datasets.get(id);
      const now = new Date().toISOString();
      const out = format === 'cityjson' ? cityjsonOf(got.buildings, { title: meta ? meta.name : '', date: now.slice(0, 10) }) : byggnadOf(got.buildings, { from: got.from, now });
      return { blob: new Blob([JSON.stringify(out)], { type: format === 'cityjson' ? 'application/city+json' : 'application/geo+json' }), note: noteOf(got) };
    }

    return { MEDIA_TYPE, buildingsOf, read, cityjsonOf, byggnadOf, make };
  });
})();
