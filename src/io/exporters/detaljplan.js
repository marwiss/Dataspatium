// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Swedish detailed plan exported as the national specification's exchange model in GeoJSON (Detaljplan 4.1,
 * `application/vnd.lm.detaljplan.v4+json`), the format data/plan's fromDetaljplan reads, so that a plan made or edited in the app
 * comes back the same (PLAN 12 e):
 *
 * - one feature `detaljplan` with the plan's facts (objektidentitet, kommun as its code, beteckning, namn, syfte, status, typ), its
 *   plan area (`plangeometri`, the rows of the object type planomrade) and its decision (`beslutsinformation`, the dates and the
 *   provisions it decides);
 * - one feature per provision (`användningsbestämmelse`, `egenskapsbestämmelse`, `administrativ bestämmelse`,
 *   `övergångsbestämmelse`) with the catalogue's reference, the formulation (the template with its variables when the row keeps
 *   one, and the values in `bestammelsevarde`), code, category, use form, colour, the motive (`planbestammelsebeskrivning`), the
 *   facts the import kept in `egenskaper`, and the geometry (`bestammelsegeometri`).
 *
 * Geometry is written in the plan's own system (SWEREF 99 TM or a local SWEREF 99 zone, else SWEREF 99 TM) to the millimetre,
 * as Lantmäteriet's geometry descriptions ({typ, position, koordinatsystemPlan, dimension}); a provision limited in height gets
 * its heights in 3D (a body between two heights, else a surface at one) in the plan's height system. The dataset is not changed.
 *
 * `toGeoPackage` writes the same plan as a GeoPackage in Rita Detaljplan's model, with the national specification's field names
 * (the form data/plan's fromDpTables reads, PLAN 22 a: the plan opened in QGIS): `detaljplan` (the plan area), the areas, lines
 * and points in `anvandning_yta`, `egenskap_yta`, `egenskap_linje` and `egenskap_punkt` (provisions on the same geometry share one; every layer is written, empty too, so that QGIS can draw in it),
 * `bestammelse` (a row per provision and area: `tabell` + `yta`), `beslutsinformation` and `dokument`, in SWEREF 99 TM. What
 * that model has no place for (an administrative or transitional provision, a use that is no area, a row without geometry) is
 * left out and named in `left`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/detaljplan', ['data/datasets', 'data/plan', 'data/geo'], (datasets, plan, geo) => {
    const MEDIA_TYPE = 'application/vnd.lm.detaljplan.v4+json';
    /** The feature type of each object type, as the national specification writes it. */
    const FEATURE_TYPES = { anvandning: 'användningsbestämmelse', egenskap: 'egenskapsbestämmelse', administrativ: 'administrativ bestämmelse', overgang: 'övergångsbestämmelse' };
    /** Lantmäteriet's names of the kinds of geometry. */
    const GEOMETRY_TYPES = { Point: 'punkt', MultiPoint: 'multipunkt', LineString: 'linje', MultiLineString: 'multilinje', Polygon: 'yta', MultiPolygon: 'multiyta' };
    /** The facts of `egenskaper` written as the provision's own fields (the rest the import reads from other fields). */
    const EXTRA_KEYS = ['giltighetstid', 'borjarGallaEfter', 'sekundarEgenskapsgrans', 'vertikalAvgransning', 'reglerarAnvandningsbestammelse', 'reglerarDetaljplan', 'ursprungligBestammelseformulering', 'anvandbarhet', 'beskrivningAnvandbarhet', 'kvalitetsbeskrivning', 'objektversion', 'versionGiltigFran'];
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    const factsOf = (r) => { try { const e = r.egenskaper ? JSON.parse(r.egenskaper) : {}; return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_e) { return {}; } };
    /** True for a detailed plan this exporter writes: a Swedish one (a Nordic plan has its own model). @param {any} meta */
    const handles = (meta) => !!(meta && meta.kind === 'plan' && meta.plan && meta.plan.slag === 'detaljplan' && (!meta.plan.land || meta.plan.land === 'SE'));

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
    /**
     * A row's geometry as Lantmäteriet's geometry description, in the plan's system; a provision limited in height in 3D: an area
     * between two heights as a body (its floor and its roof), one height as a surface at that height. Null without a geometry.
     */
    function described(row, code, info) {
      const g = geo.parseGeometry(row.geometri);
      if (!g || !GEOMETRY_TYPES[g.type]) return null;
      const crs = 'EPSG:' + code;
      const lo = known(row.underkant) ? Number(row.underkant) : null;
      const hi = known(row.overkant) ? Number(row.overkant) : null;
      const heights = { dimension: 3, hojdsystem: str(info.hojdsystem) || 'EPSG:5613' };
      if (lo !== null && hi !== null && g.type === 'Polygon') {
        const body = { type: 'MultiPolygon', coordinates: [projected(g, code, lo).coordinates, projected(g, code, hi).coordinates] };
        return Object.assign({ typ: 'kropp', position: body, koordinatsystemPlan: crs }, heights);
      }
      const z = lo !== null ? lo : hi !== null ? hi : undefined;
      const position = projected(g, code, z);
      return z === undefined ? { typ: GEOMETRY_TYPES[g.type], position, koordinatsystemPlan: crs, dimension: 2 } : Object.assign({ typ: GEOMETRY_TYPES[g.type], position, koordinatsystemPlan: crs }, heights);
    }
    /**
     * The values of a provision's variables (`bestammelsevarde`): read back from its formulation by its template when the row keeps
     * one (data/plan-edit valuesIn), else its value as it is, with the row's kind of value and unit.
     */
    function valuesOf(row, template) {
      const vardetyp = str(row.vardetyp); const enhet = str(row.enhet);
      const edit = D.require('data/plan-edit');
      if (template) {
        const types = new Map(edit.variablesOf(template).map((v) => [v.name, v.type]));
        return Object.entries(edit.valuesIn(template, row.formulering)).map(([name, v]) => Object.assign({ datatyp: types.get(name) || 'text', variabelvarde: v, beskrivning: name }, vardetyp ? { vardetyp } : {}, enhet ? { enhet } : {}));
      }
      return str(row.varde).split('; ').filter(Boolean).map((v) => Object.assign({ variabelvarde: v }, vardetyp ? { vardetyp } : {}, enhet ? { enhet } : {}));
    }

    /**
     * The plan as a GeoJSON FeatureCollection in the national specification's exchange model.
     * @param {string} id @returns {Promise<any>}
     */
    async function build(id) {
      const meta = await datasets.get(id);
      if (!handles(meta)) throw new Error(D.t('plan.dp.export.err.kind'));
      const info = meta.plan || {};
      const columns = await datasets.columns(id);
      const names = columns.map((c) => c.name);
      const handle = await datasets.ensureOpen(id);
      const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ordning, rowid`);
      const rows = plan.fromRows(names, r[0] ? r[0].values : []);
      const areas = rows.filter((x) => x.objekttyp === 'planomrade');
      if (!areas.length) throw new Error(D.t('plan.dp.export.err.boundary'));
      const code = systemOf(info);
      const now = new Date().toISOString();
      const planId = plan.normId(info.objektid) || plan.normId(areas[0].objektid) || D.require('data/plan-edit').newId();
      const own = (row, facts) => ({ objektidentitet: plan.normId(row.objektid), objektversion: facts.objektversion || 1, versionGiltigFran: facts.versionGiltigFran || now });
      const provisions = rows.filter((x) => x.objekttyp !== 'planomrade' && FEATURE_TYPES[x.objekttyp]);
      // The plan: its facts, its plan area and its decision.
      const pf = factsOf(areas[0]);
      const props = Object.assign({ 'feature:typ': 'detaljplan' }, own({ objektid: planId }, pf), {
        kommun: str(info.kommunkod) || str(info.kommun), beteckning: str(info.beteckning), namn: str(info.namn), syfte: str(info.syfte), status: str(info.status), typ: str(info.typ) || 'detaljplan',
      });
      for (const k of ['vertikalAvgransning', 'anvandbarhet', 'beskrivningAnvandbarhet', 'kvalitetsbeskrivning']) if (pf[k] !== undefined) props[k] = pf[k];
      if (info.datumStatusforandring) props.datumStatusforandring = str(info.datumStatusforandring);
      if (info.anvandbarhet && props.anvandbarhet === undefined) props.anvandbarhet = str(info.anvandbarhet);
      const boundary = areas.map((a) => described(a, code, info)).filter(Boolean).map((g) => ({ geometri: g }));
      if (boundary.length) props.plangeometri = boundary;
      const decision = { instansInomKommunen: str(info.instans), diarienummerKommun: str(info.diarienummer), beslutstyp: str(info.beslutstyp), datumPaborjat: str(info.datumPaborjat), datumAntagande: str(info.datumAntagande) };
      for (const k of Object.keys(decision)) if (!decision[k]) delete decision[k];
      if (info.datumLagakraft) decision.datumLagakraft = [str(info.datumLagakraft)];
      if (known(info.genomforandetid)) decision.genomforandetid = Number(info.genomforandetid);
      if (info.genomforandetidStartar) decision.genomforandetidStartar = str(info.genomforandetidStartar);
      if (Object.keys(decision).length) props.beslutsinformation = [Object.assign(decision, { planbestammelse: provisions.map((x) => plan.normId(x.objektid)) })];
      if (info.planbeskrivning) props.planbeskrivning = { planbeskrivning: { namn: str(info.planbeskrivning) } };
      const features = [{ type: 'Feature', id: planId, geometry: null, properties: props }];
      // The provisions.
      for (const row of provisions) {
        const facts = factsOf(row);
        const template = str(facts.formuleringsmall);
        const p = Object.assign({ 'feature:typ': FEATURE_TYPES[row.objekttyp], detaljplan: planId }, own(row, facts));
        if (row.katalogreferens) p.planbestammelsekatalogreferens = str(row.katalogreferens);
        p.bestammelseformulering = template || str(row.formulering);
        for (const [key, col] of [['bestammelsekod', 'kod'], ['beteckning', 'beteckning'], ['kategori', 'kategori'], ['underkategori', 'underkategori'], ['anvandningsform', 'anvandningsform'], ['farg', 'farg']]) if (str(row[col])) p[key] = str(row[col]);
        const values = valuesOf(row, template);
        if (values.length) p.bestammelsevarde = values;
        for (const k of EXTRA_KEYS) if (facts[k] !== undefined && p[k] === undefined) p[k] = facts[k];
        // One height alone limits upwards only when the provision says so (the import reads a surface as a lower limit otherwise).
        if (!known(row.underkant) && known(row.overkant) && p.vertikalAvgransning === undefined) p.vertikalAvgransning = 'uppåt';
        const g = described(row, code, info);
        if (g) p.bestammelsegeometri = [{ geometri: g }];
        if (str(row.etikett)) p.planbestammelsebeskrivning = { motiv: str(row.etikett) };
        features.push({ type: 'Feature', id: plan.normId(row.objektid), geometry: null, properties: p });
      }
      return { type: 'FeatureCollection', 'feature:mediatyp': MEDIA_TYPE, features };
    }
    /** The plan as a .geojson file's contents. @param {string} id @returns {Promise<Blob>} */
    async function toBlob(id) {
      return new Blob([JSON.stringify(await build(id), null, 1)], { type: 'application/geo+json' });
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
    const PLAN_COLUMNS = cols(['objektidentitet', ['objektversion', 'integer'], 'versionGiltigFran', 'kommun', 'beteckning', 'namn', 'syfte', 'status', 'datumStatusforandring', 'typ', 'anvandbarhet', 'vertikalAvgransning', 'beskrivningAnvandbarhet']);
    const AREA_COLUMNS = cols(['objektidentitet', 'detaljplan', 'beteckning', 'farg', 'symbol', 'anvandningsform', ['bestammelser', 'integer']]);
    const PROVISION_COLUMNS = cols(['objektidentitet', ['objektversion', 'integer'], 'versionGiltigFran', 'detaljplan', 'tabell', 'yta', 'beteckning', ['ordning', 'integer'], 'planbestammelsekatalogreferens', 'bestammelsekod',
      'anvandningsform', 'farg', 'symbol', 'bestammelseformulering', ['avviker', 'integer'], 'ursprungligBestammelseformulering', 'bestammelsevarde', 'motiv', 'vertikalAvgransning', ['hojdUnderkant', 'number'],
      ['hojdOverkant', 'number'], ['giltighetstid', 'number'], ['borjarGallaEfter', 'number'], ['sekundarEgenskapsgrans', 'integer'], 'reglerarDetaljplan', 'anvandbarhet', 'beskrivningAnvandbarhet']);
    const DECISION_COLUMNS = cols(['detaljplan', 'instansInomKommunen', 'diarienummerKommun', 'beslutstyp', 'datumPaborjat', 'datumAntagande', 'datumLagakraft', ['genomforandetid', 'number'], 'genomforandetidStartar']);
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
      const r = await handle.engine.exec(`select ${names.map((n) => '"' + n.replace(/"/g, '""') + '"').join(', ')} from data order by ordning, rowid`);
      const rows = plan.fromRows(names, r[0] ? r[0].values : []);
      const newId = () => D.require('data/plan-edit').newId();
      const planId = plan.normId(info.objektid) || newId();
      const sent = []; const left = [];
      const plans = [];
      // The areas: the provisions on the same geometry in the same table share one; a drawn area without a provision keeps its id.
      const areas = new Map();
      const provisions = [];
      for (const row of rows) {
        const g = geo.parseGeometry(row.geometri);
        const f = factsOf(row);
        if (row.objekttyp === 'planomrade') {
          if (!g || !/Polygon$/.test(g.type)) { left.push(String(row.objektid)); continue; }
          plans.push({ geometry: multi(g), values: [plan.normId(row.objektid) || planId, blank(f.objektversion), blank(f.versionGiltigFran), blank(str(info.kommunkod) || str(info.kommun)), blank(info.beteckning), blank(info.namn), blank(info.syfte), blank(info.status), blank(info.datumStatusforandring), str(info.typ) || 'detaljplan', blank(f.anvandbarhet || info.anvandbarhet), blank(f.vertikalAvgransning), blank(f.beskrivningAnvandbarhet)] });
          sent.push(String(row.objektid));
          continue;
        }
        const table = areaTable(row, g);
        if (!table) { left.push(String(row.objektid)); continue; }
        const key = table + '\u0000' + row.geometri;
        if (!areas.has(key)) areas.set(key, { table, geometry: multi(g), id: '', row, count: 0 });
        const area = areas.get(key);
        sent.push(String(row.objektid));
        if (f.utanBestammelse) { area.id = plan.normId(row.objektid); continue; }
        area.count++;
        provisions.push({ row, f, area });
      }
      const byTable = new Map();
      for (const a of areas.values()) {
        if (!a.id) a.id = newId();
        if (!byTable.has(a.table)) byTable.set(a.table, []);
        byTable.get(a.table).push({ geometry: a.geometry, values: [a.id, planId, blank(a.row.beteckning), a.table === 'anvandning_yta' ? blank(a.row.farg) : null, blank(factsOf(a.row).symbol), blank(a.row.anvandningsform), a.count] });
      }
      const features = [{ table: 'detaljplan', identifier: str(info.namn) || meta.name, geometryType: 'MULTIPOLYGON', columns: PLAN_COLUMNS, rows: plans }]
        .concat(Object.keys(AREA_TYPES).map((t) => ({ table: t, identifier: t, geometryType: AREA_TYPES[t], columns: AREA_COLUMNS, rows: byTable.get(t) || [] })));
      // The provisions in the plan's order (`ordning` counts through the plan, which also orders them within an area).
      const provisionRows = provisions.map(({ row, f, area }, i) => {
        const template = str(f.formuleringsmall);
        const values = valuesOf(row, template);
        return [plan.normId(row.objektid), blank(f.objektversion), blank(f.versionGiltigFran), planId, area.table, area.id, blank(row.beteckning), i + 1, blank(row.katalogreferens), blank(row.kod),
          blank(row.anvandningsform), blank(row.farg), blank(f.symbol), template || str(row.formulering), f.ursprungligBestammelseformulering ? 1 : null, blank(f.ursprungligBestammelseformulering), values.length ? JSON.stringify(values) : null, blank(row.etikett), blank(f.vertikalAvgransning), number(row.underkant),
          number(row.overkant), number(f.giltighetstid), number(f.borjarGallaEfter), truthy(f.sekundarEgenskapsgrans), blank(f.reglerarDetaljplan), blank(f.anvandbarhet), blank(f.beskrivningAnvandbarhet)];
      });
      const decision = [planId, blank(info.instans), blank(info.diarienummer), blank(info.beslutstyp), blank(info.datumPaborjat), blank(info.datumAntagande), blank(info.datumLagakraft), number(info.genomforandetid), blank(info.genomforandetidStartar)];
      const documents = (Array.isArray(info.handlingar) ? info.handlingar : []).filter((d) => d && d.namn).map((d) => [planId, blank(d.roll), str(d.namn), blank(d.datum)]);
      if (info.planbeskrivning && !documents.some((d) => d[1] === 'planbeskrivning')) documents.push([planId, 'planbeskrivning', str(info.planbeskrivning), null]);
      const attributes = [
        { table: 'bestammelse', columns: PROVISION_COLUMNS, rows: provisionRows },
        { table: 'beslutsinformation', columns: DECISION_COLUMNS, rows: decision.slice(1).some((v) => v !== null) ? [decision] : [] },
        { table: 'dokument', columns: cols(['detaljplan', 'roll', 'namn', 'datum']), rows: documents },
      ];
      const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, userVersion: 10400, features, attributes });
      return { bytes, sent, left };
    }

    return { MEDIA_TYPE, FEATURE_TYPES, handles, build, toBlob, toGeoPackage };
  });
})();
