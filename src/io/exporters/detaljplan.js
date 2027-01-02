// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Swedish detailed plan exported as the national specification's exchange model in GeoJSON (Detaljplan 4.1,
 * `application/vnd.lm.detaljplan.v4+json`), the format data/plan's fromDetaljplan reads, so that a plan made or edited in the app
 * comes back the same (PLAN 12 e):
 *
 * - one feature `detaljplan` with the plan's facts (objektidentitet, kommun by its name, which the platform tries, beteckning, namn, syfte, status, typ), its
 *   plan area (`plangeometri`, the rows of the object type planomrade) and its decision (`beslutsinformation`, the dates and the
 *   provisions it decides); a document without a name or a reference has no place in the schema and is named in `make`'s note;
 * - one feature per provision (`användningsbestämmelse`, `egenskapsbestämmelse`, `administrativ bestämmelse`; an
 *   övergångsbestämmelse of an older plan as the interpretation provision the catalogue names today, see `overgangRow`) with the catalogue's reference, the formulation (the template with its variables when the row keeps
 *   one, and the values in `bestammelsevarde`), code, category, use form, colour, the motive (`planbestammelsebeskrivning`), the
 *   facts the import kept in `egenskaper`, and the geometry (`bestammelsegeometri`).
 *
 * Geometry is written in the plan's own system (SWEREF 99 TM or a local SWEREF 99 zone, else SWEREF 99 TM) to the millimetre,
 * as Lantmäteriet's geometry descriptions ({typ, position, koordinatsystemPlan, dimension}) with their metadata, each part of a
 * multi-geometry by itself; what the schema asks beside the provisions is in data/plan-exchange. A provision limited in height gets
 * its heights in 3D (a body between two heights, else a surface at one) in the plan's height system. The dataset is not changed.
 *
 * `toGeoPackage` writes the same plan as a GeoPackage in Rita Detaljplan's model, with the national specification's field names
 * (the form data/plan's fromDpTables reads, PLAN 22 a: the plan opened in QGIS): `detaljplan` (the plan area), the areas, lines
 * and points in `anvandning_yta`, `egenskap_yta`, `egenskap_linje` and `egenskap_punkt` (provisions on the same geometry share one; every layer is written, empty too, so that QGIS can draw in it),
 * `bestammelse` (a row per provision and area: `tabell` + `yta`; `reglerarAnvandningsbestammelse` beside Rita's columns keeps a
 * property provision's link to its uses as a JSON list, BFS 2020:5 2 kap. 7 §; `kvalitetsbeskrivning`, `ursprungligGeometri` and
 * `geometrimetadata` keep each object's quality and metadata, as JSON), `beslutsinformation` and `dokument`, in SWEREF 99 TM. What
 * that model has no place for (an administrative or transitional provision, a use that is no area, a row without geometry) is
 * left out and named in `left`.
 *
 * A comprehensive plan has an exporter of its own (io/exporters/oversiktsplan).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/detaljplan', ['data/datasets', 'data/plan', 'data/geo', 'data/plan-geometry', 'data/plan-exchange'], (datasets, plan, geo, pg, exchange) => {
    const MEDIA_TYPE = 'application/vnd.lm.detaljplan.v4+json';
    /** The feature type of each object type, as the national specification writes it. */
    const FEATURE_TYPES = { anvandning: 'användningsbestämmelse', egenskap: 'egenskapsbestämmelse', administrativ: 'administrativ bestämmelse', overgang: 'egenskapsbestämmelse' };
    /** What an övergångsbestämmelse is today, by its use form: "Bestämmelsen är angiven som … har inte tolkats …" (the catalogue's "Idag används denna bestämmelse istället"). */
    const OVERGANG = { 'Allmän plats': 'd0b4986e-cc02-4980-84f5-663c869e05d0', Kvartersmark: '0638abd4-b7e0-484d-8290-6fe7a5b1cd9b', 'Vattenområde': 'f32585fe-0ac6-4ef5-aa52-337b133ed7a1', '': '868bbd3c-ff4c-4e48-8077-78c52a5460f4' };
    const OVERGANG_REASON = 'eftersom bestämmelsetypen övergångsbestämmelse inte längre används';
    /** Lantmäteriet's names of the kinds of geometry. */
    const GEOMETRY_TYPES = { Point: 'punkt', MultiPoint: 'multipunkt', LineString: 'linje', MultiLineString: 'multilinje', Polygon: 'yta', MultiPolygon: 'multiyta' };
    /** The facts of `egenskaper` written as the provision's own fields (the rest the import reads from other fields). */
    const EXTRA_KEYS = ['giltighetstid', 'borjarGallaEfter', 'sekundarEgenskapsgrans', 'vertikalAvgransning', 'reglerarAnvandningsbestammelse', 'reglerarDetaljplan', 'ursprungligBestammelseformulering', 'anvandbarhet', 'beskrivningAnvandbarhet', 'kvalitetsbeskrivning', 'ursprungligGeometri', 'objektversion', 'versionGiltigFran'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    const factsOf = (r) => { try { const e = r.egenskaper ? JSON.parse(r.egenskaper) : {}; return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_e) { return {}; } };
    /** True for a detailed plan this exporter writes: a Swedish one (a Nordic plan has its own model). @param {any} meta */
    const handles = (meta) => !!(meta && meta.kind === 'plan' && meta.plan && meta.plan.slag === 'detaljplan' && (!meta.plan.land || meta.plan.land === 'SE'));

    /** The municipality by its name in plain text (the guidance 2.1.1: a wrong one stops the delivery), also for a plan that keeps only its code. @param {any} info */
    async function municipalityOf(info) {
      const said = str(info.kommun).trim(); if (said && !/^\d{4}$/.test(said)) return said;
      try { const hit = await D.require('data/boundaries').municipality(str(info.kommunkod) || said); if (hit) return hit.name; } catch (err) { D.log('detaljplan', 'municipality name', err); }
      return said || str(info.kommunkod);
    }

    /** The plan's own system when it is SWEREF 99 TM or a zone, else SWEREF 99 TM. */
    function systemOf(info) {
      const code = geo.crsCode(info && info.crs);
      return code && geo.SWEREF_ZONES[code] ? code : 3006;
    }
    /** A WGS 84 geometry in SWEREF 99 (`code`) to the millimetre, with a third value `z` on every position when given. */
    function projected(g, code, z) {
      const round = (v) => Math.round(v * 1000) / 1000;
      return geo.mapCoordinates(g, (c) => { const p = geo.wgs84ToSweref(c[0], c[1], code); return z === undefined ? [round(p[0]), round(p[1])] : [round(p[0]), round(p[1]), z]; });
    }
    /** A geometry's single parts: a delivery has no multi-geometries (DP-0018), but several descriptions of one object. @returns {any[]} */
    const partsOf = (g) => (g.type === 'GeometryCollection' ? (g.geometries || []).flatMap(partsOf) : /^Multi/.test(g.type) ? g.coordinates.map((c) => ({ type: g.type.slice(5), coordinates: c })) : [g]);
    /**
     * A row's geometries as Lantmäteriet's geometry descriptions with how their positions were determined (data/plan-exchange);
     * none without a geometry. @param {any} row @param {number} code @param {any} info @param {string} when
     */
    function described(row, code, info, when) {
      const g = geo.parseGeometry(row.geometri);
      const parts = g ? partsOf(g).map((x) => partOf(x, row, code, info)).filter(Boolean) : [];
      return exchange.writeGeometry(parts, factsOf(row).geometrimetadata, row.geometri, info, when);
    }
    /**
     * One geometry as Lantmäteriet's geometry description, in the plan's system; a provision limited in height in 3D: an area
     * between two heights as a body (its floor, its roof and its walls), one height as a surface at that height.
     */
    function partOf(g, row, code, info) {
      if (!GEOMETRY_TYPES[g.type]) return null;
      const crs = 'EPSG:' + code;
      const lo = known(row.underkant) ? Number(row.underkant) : null;
      const hi = known(row.overkant) ? Number(row.overkant) : null;
      const heights = { dimension: 3, hojdsystem: str(info.hojdsystem) || 'EPSG:5613' };
      if (lo !== null && hi !== null && g.type === 'Polygon') {
        // Its floor, its roof and a wall under every edge: all the faces together close the body, as the platform asks.
        const floor = projected(g, code, lo).coordinates; const roof = projected(g, code, hi).coordinates;
        const walls = floor.flatMap((ring, r) => ring.slice(0, -1).map((a, i) => [[a, ring[i + 1], roof[r][i + 1], roof[r][i], a]]));
        const body = { type: 'MultiPolygon', coordinates: [floor, roof].concat(walls) };
        return Object.assign({ typ: 'kropp', position: body, koordinatsystemPlan: crs }, heights);
      }
      const z = lo !== null ? lo : hi !== null ? hi : undefined;
      const position = projected(g, code, z);
      return z === undefined ? { typ: GEOMETRY_TYPES[g.type], position, koordinatsystemPlan: crs, dimension: 2 } : Object.assign({ typ: GEOMETRY_TYPES[g.type], position, koordinatsystemPlan: crs }, heights);
    }
    /**
     * The values of a provision's variables (`bestammelsevarde`): read back from its formulation by its template when the row keeps
     * one (data/plan-edit valuesIn), else its value as it is, with the row's kind of value and unit; `read` the values as the file
     * had them (`egenskaper.bestammelsevarde`), whose names, kinds and units are kept. Each has its kind of data and its name, as
     * the schema requires.
     */
    function valuesOf(row, template, read) {
      const vardetyp = str(row.vardetyp); const enhet = str(row.enhet);
      const edit = D.require('data/plan-edit');
      const own = (Array.isArray(read) ? read : []).filter((x) => x && typeof x === 'object');
      // A number has its kind and unit (DP-0009); a value without them is given as text.
      const kind = (type, v, o) => (/^(decimaltal|heltal)$/.test(type) || (!type && /^-?\d+([.,]\d+)?$/.test(v)) ? (o.vardetyp && o.enhet ? 'decimaltal' : 'text') : 'text');
      const one = (name, v, type) => {
        const was = own.find((x) => str(x.beskrivning).toLowerCase() === name.toLowerCase());
        const o = was ? Object.assign({}, was, { variabelvarde: v }) : Object.assign({ variabelvarde: v, beskrivning: name }, vardetyp ? { vardetyp } : {}, enhet ? { enhet } : {});
        return Object.assign({ datatyp: '' }, o, { datatyp: str(o.datatyp) || kind(type, v, o) });
      };
      if (template) {
        const types = new Map(edit.variablesOf(template).map((v) => [v.name, v.type]));
        return Object.entries(edit.valuesIn(template, row.formulering)).map(([name, v]) => one(name, v, types.get(name) || 'text'));
      }
      const values = str(row.varde).split('; ').filter(Boolean);
      if (own.length === values.length && own.every((x, i) => str(x.variabelvarde) === values[i])) return own.map((x) => one(str(x.beskrivning) || 'värde', str(x.variabelvarde), ''));
      return values.map((v) => one('värde', v, ''));
    }

    /**
     * An övergångsbestämmelse as the schema 4.1, which has no such type, can hold it: Boverket's interpretation provision with the
     * old wording in it, uninterpreted, under its own designation. One that already refers to a property provision in force keeps it.
     * @param {any} row @returns {Promise<any>}
     */
    async function overgangRow(row) {
      await D.ensure(['plan']); const catalog = D.require('data/plan-catalog'); const was = row.katalogreferens ? await catalog.get(row.katalogreferens) : null;
      if (was && was.typ === 'egenskap' && catalog.isCurrent(was)) return row;
      const entry = await catalog.get(OVERGANG[str(row.anvandningsform)] || OVERGANG['']); const old = str(row.formulering).trim();
      if (!entry || !old) return row;
      const { bestammelsevarde, formuleringsmall, ...facts } = factsOf(row);
      return Object.assign({}, row, D.require('data/plan-edit').provisionFields(entry, { 'äldre bestämmelse': old.replace(/\.$/, ''), orsak: OVERGANG_REASON }, Object.assign({ ursprungligBestammelseformulering: old }, facts)), str(row.beteckning) ? { beteckning: str(row.beteckning) } : {});
    }
    /**
     * The plan as a GeoJSON FeatureCollection in the national specification's exchange model, and what the model has no place for:
     * the names of the documents `left` out, how many provisions were of the type övergångsbestämmelse, and the objects of a type the
     * specification has not (`other`, P-1085), which are left out: nothing says whether one is a use, a property or neither.
     * @param {string} id @returns {Promise<{file: any, left: string[], overgang: number, other: any[]}>}
     */
    async function assemble(id) {
      const meta = await datasets.get(id);
      if (!handles(meta)) throw new Error(D.t('plan.dp.export.err.kind'));
      const info = meta.plan || {};
      const columns = await datasets.columns(id);
      const names = columns.map((c) => c.name);
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ${plan.orderOf(names)}`);
      const rows = plan.fromRows(names, r[0] ? r[0].values : []);
      const areas = rows.filter((x) => x.objekttyp === 'planomrade');
      if (!areas.length) throw new Error(D.t('plan.dp.export.err.boundary'));
      const code = systemOf(info);
      const now = new Date().toISOString();
      const when = str(meta.updatedAt || meta.createdAt) || now;
      const planId = plan.normId(info.objektid) || plan.normId(areas[0].objektid) || D.require('data/plan-edit').newId();
      const own = (row, facts) => ({ objektidentitet: plan.normId(row.objektid), objektversion: facts.objektversion || 1, versionGiltigFran: facts.versionGiltigFran || now });
      const provisions = rows.filter((x) => x.objekttyp !== 'planomrade' && FEATURE_TYPES[x.objekttyp]);
      // The plan: its facts, its plan area and its decision.
      const pf = factsOf(areas[0]);
      const props = Object.assign({ 'feature:typ': 'detaljplan' }, own({ objektid: planId }, pf), {
        kommun: await municipalityOf(info), beteckning: str(info.beteckning), namn: str(info.namn), syfte: str(info.syfte), status: exchange.writtenStatus(info), typ: str(info.typ) || 'detaljplan',
      });
      if (!props.beteckning) delete props.beteckning;
      for (const k of ['vertikalAvgransning', 'ursprungligGeometri', 'planeringsunderlag']) if (pf[k] !== undefined) props[k] = pf[k];
      // The plan's own facts, as they are now, before what the plan area's row came with.
      const about = { anvandbarhet: info.anvandbarhet === undefined ? pf.anvandbarhet : info.anvandbarhet, beskrivningAnvandbarhet: info.beskrivningAnvandbarhet === undefined ? pf.beskrivningAnvandbarhet : info.beskrivningAnvandbarhet, kvalitetsbeskrivning: exchange.quality(info.kvalitet === undefined ? pf.kvalitetsbeskrivning : info.kvalitet) };
      for (const [k, v] of Object.entries(about)) if (v) props[k] = v;
      if (info.datumStatusforandring) props.datumStatusforandring = str(info.datumStatusforandring);
      const boundary = areas.flatMap((a) => described(a, code, info, when));
      if (boundary.length) props.plangeometri = boundary;
      const decisions = exchange.writeDecisions(info, provisions.map((x) => plan.normId(x.objektid)));
      if (decisions.length) props.beslutsinformation = decisions;
      const description = exchange.writeDescription(info);
      if (description) props.planbeskrivning = description;
      // A plan in force has the quality on every provision too (DP-0005): the plan's, where a provision has none of its own.
      const inForce = props.kvalitetsbeskrivning && exchange.inForce(info);
      const features = [{ type: 'Feature', id: planId, geometry: null, properties: props }];
      // The provisions.
      for (const raw of provisions) {
        const row = raw.objekttyp === 'overgang' ? await overgangRow(raw) : raw;
        const facts = factsOf(row);
        const template = str(facts.formuleringsmall);
        const p = Object.assign({ 'feature:typ': FEATURE_TYPES[row.objekttyp], detaljplan: planId }, own(row, facts));
        if (row.katalogreferens) p.planbestammelsekatalogreferens = str(row.katalogreferens);
        p.bestammelseformulering = template || str(row.formulering);
        for (const [key, col] of [['bestammelsekod', 'kod'], ['beteckning', 'beteckning'], ['kategori', 'kategori'], ['underkategori', 'underkategori'], ['anvandningsform', 'anvandningsform'], ['farg', 'farg']]) if (str(row[col])) p[key] = str(row[col]);
        const values = valuesOf(row, template, facts.bestammelsevarde);
        if (values.length) p.bestammelsevarde = values;
        for (const k of EXTRA_KEYS) if (facts[k] !== undefined && p[k] === undefined) p[k] = facts[k];
        if (inForce && p.kvalitetsbeskrivning === undefined) p.kvalitetsbeskrivning = props.kvalitetsbeskrivning;
        // One height alone limits upwards only when the provision says so (the import reads a surface as a lower limit otherwise).
        if (!known(row.underkant) && known(row.overkant) && p.vertikalAvgransning === undefined) p.vertikalAvgransning = 'uppåt';
        const g = described(row, code, info, when);
        if (g.length) p.bestammelsegeometri = g;
        if (str(row.etikett)) p.planbestammelsebeskrivning = { motiv: str(row.etikett) };
        features.push({ type: 'Feature', id: plan.normId(row.objektid), geometry: null, properties: p });
      }
      return { file: { type: 'FeatureCollection', 'feature:mediatyp': MEDIA_TYPE, features }, left: exchange.leftOut(info), overgang: provisions.filter((x) => x.objekttyp === 'overgang').length, other: rows.filter((x) => x.objekttyp !== 'planomrade' && !FEATURE_TYPES[x.objekttyp]) };
    }
    /** The file alone. @param {string} id @returns {Promise<any>} */
    async function build(id) { return (await assemble(id)).file; }
    const blobOf = (file) => new Blob([JSON.stringify(file, null, 1)], { type: 'application/geo+json' });
    /** The file with what is said of it: the documents and the objects left out, and the older provisions written as another type. @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id) {
      const { file, left, overgang, other } = await assemble(id); const names = other.map((x) => str(x.beteckning) || str(x.formulering).slice(0, 40)).filter(Boolean);
      const others = !other.length ? '' : D.t(names.length ? 'plan.dp.export.other' : 'plan.dp.export.other.unnamed', { n: other.length, names: names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : '') });
      return { blob: blobOf(file), note: [left.length ? D.t('plan.dp.export.left', { n: left.length, names: D.require('ui/i18n').listOf(left) }) : '', overgang ? D.t('plan.dp.export.overgang', { n: overgang }) : '', others].filter(Boolean).join(' ') };
    }
    /** The plan as a .geojson file's contents. @param {string} id @returns {Promise<Blob>} */
    async function toBlob(id) {
      return blobOf(await build(id));
    }

    // ---- the GeoPackage in Rita Detaljplan's model -------------------------------------------------------------
    /** The area table of a row in Rita Detaljplan's model by its kind and geometry, or '' when the model has none for it. */
    function areaTable(row, g) {
      const shape = g && g.type ? g.type.replace(/^Multi/, '') : '';
      if (row.objekttyp === 'anvandning') return shape === 'Polygon' ? 'anvandning_yta' : '';
      if (row.objekttyp !== 'egenskap') return '';
      return shape === 'Polygon' ? 'egenskap_yta' : shape === 'LineString' ? 'egenskap_linje' : shape === 'Point' ? 'egenskap_punkt' : '';
    }
    /** A geometry as its multi form (Rita's layers are MULTIPOLYGON, MULTILINESTRING and MULTIPOINT). */
    const multi = (g) => (/^Multi/.test(g.type) ? g : { type: 'Multi' + g.type, coordinates: [g.coordinates] });
    /** Columns given as names, or [name, type] for a number. */
    const cols = (list) => list.map((c) => (Array.isArray(c) ? { name: c[0], type: c[1] } : { name: c, type: 'text' }));
    /** Beside Rita's columns, as JSON: each object's quality, original geometry and how its position was determined (data/plan-exchange). */
    const OWN_COLUMNS = ['kvalitetsbeskrivning', 'ursprungligGeometri', 'geometrimetadata'];
    const json = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : null);
    const ownValues = (f, row, g, quality) => [json(quality || f.kvalitetsbeskrivning), json(f.ursprungligGeometri), exchange.packMetadata(f.geometrimetadata, row.geometri, geo.mapCoordinates(g, (c) => geo.wgs84ToSweref(c[0], c[1])))];
    const PLAN_COLUMNS = cols(['objektidentitet', ['objektversion', 'integer'], 'versionGiltigFran', 'kommun', 'beteckning', 'namn', 'syfte', 'status', 'datumStatusforandring', 'typ', 'anvandbarhet', 'vertikalAvgransning', 'beskrivningAnvandbarhet', 'lagesbestamning', 'planeringsunderlag', ...OWN_COLUMNS]);
    const AREA_COLUMNS = cols(['objektidentitet', 'detaljplan', 'beteckning', 'farg', 'symbol', 'anvandningsform', ['bestammelser', 'integer']]);
    const PROVISION_COLUMNS = cols(['objektidentitet', ['objektversion', 'integer'], 'versionGiltigFran', 'detaljplan', 'tabell', 'yta', 'beteckning', ['ordning', 'integer'], 'planbestammelsekatalogreferens', 'bestammelsekod',
      'anvandningsform', 'farg', 'symbol', 'bestammelseformulering', ['avviker', 'integer'], 'ursprungligBestammelseformulering', 'bestammelsevarde', 'motiv', 'vertikalAvgransning', ['hojdUnderkant', 'number'],
      ['hojdOverkant', 'number'], ['giltighetstid', 'number'], ['borjarGallaEfter', 'number'], ['sekundarEgenskapsgrans', 'integer'], 'reglerarDetaljplan', 'anvandbarhet', 'beskrivningAnvandbarhet', 'reglerarAnvandningsbestammelse', ...OWN_COLUMNS]);
    /** The uses' designations of an area together, as written in a file (BD, B1D): each once, in their order. @param {any[]} rows */
    const combined = (rows) => Array.from(new Set(rows.map((r) => str(r.beteckning).replace(/#/g, '').trim()).filter(Boolean))).join('');
    /** Every decision a row: `vald` the one the plan's own facts come of, `uppgifter` what has no column of Rita's, as JSON. */
    const DECISION_COLUMNS = cols(['detaljplan', 'instansInomKommunen', 'diarienummerKommun', 'beslutstyp', 'datumPaborjat', 'datumAntagande', 'datumLagakraft', ['genomforandetid', 'number'], 'genomforandetidStartar', ['vald', 'integer'], 'uppgifter']);
    const AREA_TYPES = { anvandning_yta: 'MULTIPOLYGON', egenskap_yta: 'MULTIPOLYGON', egenskap_linje: 'MULTILINESTRING', egenskap_punkt: 'MULTIPOINT' };
    const blank = (v) => (v === undefined || v === null || v === '' ? null : v);
    const number = (v) => (known(v) ? Number(v) : null);
    const truthy = (v) => (v === undefined || v === null || v === '' ? null : v === true || /^(1|true|ja)$/i.test(String(v)) ? 1 : 0);
    /**
     * The plan as a GeoPackage in Rita Detaljplan's model (see the head). @param {string} id
     * @returns {Promise<{bytes: Uint8Array, sent: string[], left: string[]}>} `sent` the rows written by objektid, `left` those left out
     */
    async function toGeoPackage(id) {
      const meta = await datasets.get(id);
      if (!handles(meta)) throw new Error(D.t('plan.dp.export.err.kind'));
      const info = meta.plan || {};
      const names = (await datasets.columns(id)).map((c) => c.name);
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ${plan.orderOf(names)}`);
      const rows = plan.fromRows(names, r[0] ? r[0].values : []);
      const newId = () => D.require('data/plan-edit').newId();
      const planId = plan.normId(info.objektid) || newId();
      const sent = []; const left = [];
      // A plan drawn here goes on being one drawn on a digital map when it comes back as a file of another program.
      const said = exchange.position(info.lagesbestamning) || (info.format === 'detaljplan-ny' ? { metod: 'digital', dag: str(meta.updatedAt || meta.createdAt).slice(0, 10) } : null);
      const plans = [];
      // The areas: the provisions on the same geometry in the same table share one; a drawn area without a provision keeps its id.
      const areas = new Map();
      const provisions = [];
      for (const row of rows) {
        const g = geo.parseGeometry(row.geometri);
        const f = factsOf(row);
        if (row.objekttyp === 'planomrade') {
          if (!g || !/Polygon$/.test(g.type)) { left.push(String(row.objektid)); continue; }
          plans.push({ geometry: multi(g), values: [plan.normId(row.objektid) || planId, blank(f.objektversion), blank(f.versionGiltigFran), blank(str(info.kommunkod) || str(info.kommun)), blank(info.beteckning), blank(info.namn), blank(info.syfte), blank(info.status), blank(info.datumStatusforandring), str(info.typ) || 'detaljplan', blank(f.anvandbarhet || info.anvandbarhet), blank(f.vertikalAvgransning), blank(f.beskrivningAnvandbarhet), json(said), json(f.planeringsunderlag), ...ownValues(f, row, g, exchange.quality(info.kvalitet))] });
          sent.push(String(row.objektid));
          continue;
        }
        const table = areaTable(row, g);
        if (!table) { left.push(String(row.objektid)); continue; }
        // The same geometry however its text is written (a use area with several uses, BD, is one area).
        const key = table + '\u0000' + (pg.geometryKey(row) || row.geometri);
        if (!areas.has(key)) areas.set(key, { table, geometry: multi(g), id: '', row, rows: [], count: 0 });
        const area = areas.get(key);
        sent.push(String(row.objektid));
        if (f.utanBestammelse) { area.id = plan.normId(row.objektid); continue; }
        area.count++;
        area.rows.push(row);
        provisions.push({ row, f, area });
      }
      const byTable = new Map();
      for (const a of areas.values()) {
        if (!a.id) a.id = newId();
        if (!byTable.has(a.table)) byTable.set(a.table, []);
        // A use area's designation is its uses' together (BD), as the plan map writes it.
        byTable.get(a.table).push({ geometry: a.geometry, values: [a.id, planId, blank(a.table === 'anvandning_yta' && a.rows.length > 1 ? combined(a.rows) : a.row.beteckning), a.table === 'anvandning_yta' ? blank(a.row.farg) : null, blank(factsOf(a.row).symbol), blank(a.row.anvandningsform), a.count] });
      }
      const features = [{ table: 'detaljplan', identifier: str(info.namn) || meta.name, geometryType: 'MULTIPOLYGON', columns: PLAN_COLUMNS, rows: plans }]
        .concat(Object.keys(AREA_TYPES).map((t) => ({ table: t, identifier: t, geometryType: AREA_TYPES[t], columns: AREA_COLUMNS, rows: byTable.get(t) || [] })));
      // The provisions in the plan's order (`ordning` counts through the plan, which also orders them within an area).
      const provisionRows = provisions.map(({ row, f, area }, i) => {
        const template = str(f.formuleringsmall);
        const values = valuesOf(row, template, f.bestammelsevarde);
        return [plan.normId(row.objektid), blank(f.objektversion), blank(f.versionGiltigFran), planId, area.table, area.id, blank(row.beteckning), i + 1, blank(row.katalogreferens), blank(row.kod),
          blank(row.anvandningsform), blank(row.farg), blank(f.symbol), template || str(row.formulering), f.ursprungligBestammelseformulering ? 1 : null, blank(f.ursprungligBestammelseformulering), values.length ? JSON.stringify(values) : null, blank(row.etikett), blank(f.vertikalAvgransning), number(row.underkant),
          number(row.overkant), number(f.giltighetstid), number(f.borjarGallaEfter), truthy(f.sekundarEgenskapsgrans), blank(f.reglerarDetaljplan), blank(f.anvandbarhet), blank(f.beskrivningAnvandbarhet),
          // The link to the uses a property provision applies to (BFS 2020:5 2 kap. 7 §): a column beside Rita's, JSON as the values.
          Array.isArray(f.reglerarAnvandningsbestammelse) && f.reglerarAnvandningsbestammelse.length ? JSON.stringify(f.reglerarAnvandningsbestammelse.map(plan.normId)) : null, ...ownValues(f, row, area.geometry, null)];
      });
      const decisions = exchange.packDecisions(info).map((d) => [planId, ...DECISION_COLUMNS.slice(1, -2).map((c) => (c.name === 'genomforandetid' ? number(d.facts[c.name]) : blank(d.facts[c.name]))), d.chosen ? 1 : 0, d.rest]);
      const documents = (Array.isArray(info.handlingar) ? info.handlingar : []).filter((d) => d && d.namn).map((d) => [planId, blank(d.roll), str(d.namn), blank(d.datum), blank(d.lank), json(d.innehall), json(d.dokument)]);
      if (info.planbeskrivning && !documents.some((d) => d[1] === 'planbeskrivning')) documents.push([planId, 'planbeskrivning', str(info.planbeskrivning), null, null, null, null]);
      const attributes = [
        { table: 'bestammelse', columns: PROVISION_COLUMNS, rows: provisionRows },
        { table: 'beslutsinformation', columns: DECISION_COLUMNS, rows: decisions },
        { table: 'dokument', columns: cols(['detaljplan', 'roll', 'namn', 'datum', 'lank', 'innehall', 'dokument']), rows: documents },
      ];
      const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, flat: true, userVersion: 10400, features, attributes });
      return { bytes, sent, left };
    }

    return { MEDIA_TYPE, FEATURE_TYPES, GEOMETRY_TYPES, handles, build, make, toBlob, toGeoPackage, systemOf, projected };
  });
})();
