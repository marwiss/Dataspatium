// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Digital plans (dataset kind "plan"): Swedish detailed development plans (detaljplaner) per the national
 * specification (Lantmäteriet, Boverket's regulations BFS 2020:5) and comprehensive plans (översiktsplaner) per
 * Boverket's ÖP model. Pure logic: recognise and read the exchange formats, turn them into plan rows (one row per
 * plan area or provision, geometry as GeoJSON text in WGS 84), colour them with Boverket's colour names from
 * data/plan-catalog, and summarise (provisions per area, areas per use, catalogue checks, legend text).
 *
 * Read formats:
 * - NGP reference objects: Lantmäteriet's search API answers (STAC items) with `properties.feature.typ`,
 *   `properties.detaljplan`, `properties.planbestammelse`; also as a flattened API table (`feature.typ` columns).
 * - The national specification's exchange model in GeoJSON (feature:typ detaljplan, anvandningsbestammelse,
 *   egenskapsbestammelse, administrativBestammelse …; `feature:mediatyp application/vnd.lm.detaljplan.v4+json`).
 * - Översiktsplan per the national specification's GeoJSON exchange model (feature:typ oversiktsplan, innehallOP,
 *   beslutOP) and Boverket's GIS database model (GeoPackage with `innehall_op_<tema>_<geometri>` tables).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan', ['data/geo', 'data/plan-catalog', 'data/plan-nordic', 'data/plan-exchange', 'data/op-model', 'data/op-template', 'data/measure'], (geo, catalog, nordic, exchange, opModel, opTemplate, measure) => {
    /**
     * Columns of a detaljplan dataset. `etikett` holds a provision's motive; `underkant`/`overkant` a provision's height limits in
     * metres (RH2000) when it is limited in height; `egenskaper` the object's other facts as JSON, so that nothing read is lost.
     */
    const DP_COLUMNS = [
      { name: 'objektid', type: 'text' }, { name: 'objekttyp', type: 'text' }, { name: 'beteckning', type: 'text' }, { name: 'formulering', type: 'text' },
      { name: 'katalogreferens', type: 'text' }, { name: 'kod', type: 'text' }, { name: 'kategori', type: 'text' }, { name: 'underkategori', type: 'text' },
      { name: 'anvandningsform', type: 'text' }, { name: 'varde', type: 'text' }, { name: 'vardetyp', type: 'text' }, { name: 'enhet', type: 'text' },
      { name: 'underkant', type: 'number' }, { name: 'overkant', type: 'number' },
      { name: 'farg', type: 'text' }, { name: 'status', type: 'text' }, { name: 'etikett', type: 'text' }, { name: 'egenskaper', type: 'text' }, { name: 'ordning', type: 'integer' }, { name: 'geometri', type: 'text' },
    ];
    /**
     * Columns of an översiktsplan dataset (`egenskaper` as in DP_COLUMNS). `lager` is the table or layer a row was read from and
     * `fil` the file it came in (a delivery of several GeoPackages, data/plan-delivery); both are empty for a GeoJSON plan.
     */
    const OP_COLUMNS = [
      { name: 'objektid', type: 'text' }, { name: 'tema', type: 'text' }, { name: 'innehallstyp', type: 'text' }, { name: 'namn', type: 'text' }, { name: 'precisering', type: 'text' },
      { name: 'anvandningsstatus', type: 'text' }, { name: 'kompletterande', type: 'text' }, { name: 'utbyggnadsordning', type: 'text' }, { name: 'planhandelse', type: 'text' },
      { name: 'planhandelse_datum', type: 'text' }, { name: 'beslut', type: 'text' }, { name: 'geometrityp', type: 'text' }, { name: 'egenskaper', type: 'text' },
      { name: 'lager', type: 'text' }, { name: 'fil', type: 'text' }, { name: 'farg', type: 'text' }, { name: 'ordning', type: 'integer' }, { name: 'geometri', type: 'text' },
    ];
    /**
     * The categories of Boverket's ÖP catalogue by the table key of the GIS database model (innehall_op_<key>_…): the exchange
     * model names a value's category (`grupp`) in words, the GeoPackage by key, and the colours and themes go by key.
     */
    const OP_CATEGORIES = {
      plangeometri: 'Plangeometri', omrade: 'Område', utvecklingsinriktning: 'Utvecklingsinriktning', markochvattenanvandning: 'Mark- och vattenanvändning',
      riksintressenop: 'Riksintresse kommunens ställningstagande', riksintressen: 'Riksintressen enligt 3 och 4 kap. MB', miljokvalitetsnormer: 'Miljökvalitetsnormer enligt 5 kap. MB',
      ovrigaforhallandeavvasentligbetydelse: 'Övriga förhållanden av väsentlig betydelse', bostadsforsorjning: 'Bostadsförsörjning', malplanprogram: 'Mål, planer och program',
      lis: 'Landsbygdsutveckling i strandnära läge', sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden: 'Särskilt värdefulla byggnadsverk, allmänna platser och bebyggelseområden',
      klimatrelateradrisk: 'Klimatrelaterade risker', avvikelsefranregionplan: 'Avvikelse från regionplan', mellankommunalaochregionalaintressen: 'Mellankommunala och regionala intressen',
      lansstyrelsensinvandning: 'Invändningar i länsstyrelsens granskningsyttrande', konsekvenser: 'Konsekvenser',
    };
    /** Object types of detaljplan rows, in drawing order (the plan area first, uses, then outlines on top). */
    const OBJECT_TYPES = ['planomrade', 'anvandning', 'egenskap', 'administrativ', 'overgang', 'annan'];
    const USE_LETTERS = {
      B: 'gul', C: 'brun', D: 'röd', E: 'blågrå', F: 'grå', G: 'grå', H: 'brun', J: 'blågrå', K: 'brun', L: 'grön', M: 'lila', N: 'grön', O: 'orange',
      P: 'grå', R: 'orange', S: 'röd', T: 'grå', U: 'röd', V: 'grå', W: 'blå', Y: 'rosa', Z: 'beige',
      GATA: 'ljusgrå', VÄG: 'ljusgrå', TORG: 'ljusgrå', 'P-PLATS': 'ljusgrå', GCVÄG: 'ljusgrå', GÅNG: 'ljusgrå', CYKEL: 'ljusgrå', PARK: 'ljusgrön', NATUR: 'ljusgrön', SKYDD: 'ljusgrön',
    };
    /** The colours of an översiktsplan's other themes, drawn as overlays (viz/op-symbols takes them from here). The app's proposal: no standard gives any. */
    const OP_THEME_COLORS = {
      markochvattenanvandning: null, utvecklingsinriktning: '#c0562b', riksintressen: '#7b1fa2', riksintressenop: '#7b1fa2', lis: '#00838f', klimatrelateradrisk: '#c62828',
      miljokvalitetsnormer: '#6a1b9a', bostadsforsorjning: '#e65100', mellankommunalaochregionalaintressen: '#5e35b1', konsekvenser: '#616161', malplanprogram: '#455a64',
      lansstyrelsensinvandning: '#d32f2f', avvikelsefranregionplan: '#ad1457', ovrigaforhallandeavvasentligbetydelse: '#6d4c41', sarskiltvardefullabyggnadsverkallmannaplatserochbebyggelseomraden: '#8d4b2b',
      omrade: '#424242', plangeometri: '#000000', underlag: '#757575', annan: '#546e7a',
    };
    /**
     * Colours of the land and water uses of Boverket's ÖP model: the app's proposal and no standard (P-324; Boverket and Lantmäteriet
     * give none, and Boverket's own GIS project has the program's default colours). The hues are those the municipalities' map services
     * have in common: homes yellow to orange, mixed uses brown, businesses lilac, infrastructure grey, parks and nature green, farmland pale
     * yellow, water blue. Within them the shades were chosen so that every two differ by at least 8.5 (CIEDE2000) also in simulated
     * protanopia and deuteranopia, and a black designation has at least 5 : 1 on each. In greyscale 21 uses cannot all be told apart.
     */
    const OP_USE_COLORS = {
      'bostadsbebyggelse': '#ffe480', 'funktionsblandad bebyggelse': '#c6934c', 'service': '#eb858e', 'verksamheter': '#b094ca',
      'teknisk infrastruktur': '#9b99a6', 'energiproduktion': '#bd7001', 'vägtrafik': '#d6d8d6', 'järnväg': '#808080',
      'luftfart': '#a5b7ae', 'sjöfart': '#5f80c8', 'grönområde': '#a7cc40', 'friluftsliv och rekreation': '#04ac81',
      'natur- och kulturlandskap': '#c1d4b0', 'jordbruk': '#faffbc', 'skogsbruk': '#638c5d', 'renskötsel': '#d4b781',
      'landsbygd': '#fff6de', 'vatten': '#b9dafb', 'vattenbruk': '#8bc3cb',
      'fiske': '#66c2ff', 'yrkesfiske': '#66c2ff', 'annan mark- och vattenanvändning': '#f4efff',
    };
    /**
     * The same uses in the dark theme (P-1573): turned over one by one (viz/theme.darkFill) several came as close as 1 (CIEDE2000) to the
     * colour-blind, so they are chosen for themselves, by the same rule: every two at least 5.5 apart, in simulated protanopia and deuteranopia
     * too, and a white designation at 4.5 : 1 on each.
     */
    const OP_USE_DARK = {
      'bostadsbebyggelse': '#9f6b04', 'funktionsblandad bebyggelse': '#716841', 'service': '#6f0029', 'verksamheter': '#322842',
      'teknisk infrastruktur': '#616a7f', 'energiproduktion': '#a23c00', 'vägtrafik': '#221b03', 'järnväg': '#617a76',
      'luftfart': '#2e5049', 'sjöfart': '#2e4093', 'grönområde': '#4d8434', 'friluftsliv och rekreation': '#00705a',
      'natur- och kulturlandskap': '#3c3a00', 'jordbruk': '#46650f', 'skogsbruk': '#4f8160', 'renskötsel': '#634d32',
      'landsbygd': '#253327', 'vatten': '#002264', 'vattenbruk': '#324e5b',
      'fiske': '#106bad', 'yrkesfiske': '#106bad', 'annan mark- och vattenanvändning': '#56527e',
    };

    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const lower = (v) => str(v).trim().toLowerCase();
    const uuid = (v) => lower(v).replace(/[{}]/g, '');
    const asObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    const parseMaybe = (v) => { if (typeof v !== 'string') return v; const s = v.trim(); if (!/^[[{]/.test(s)) return v; try { return JSON.parse(s); } catch (_e) { return v; } };
    const isGeometry = (g) => !!(g && typeof g === 'object' && typeof g.type === 'string' && (Array.isArray(g.coordinates) || Array.isArray(g.geometries)));
    /**
     * A feature type folded for comparison: lower case, å/ä → a, ö → o, without spaces, underscores or hyphens. The national
     * specification writes `användningsbestämmelse` and `administrativ bestämmelse`; older files and the app's own write ASCII.
     */
    const fold = (v) => lower(v).replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[\s_-]/g, '');
    const typeOf = (feature) => fold(featureType(feature));

    // ---- recognition ------------------------------------------------------------------------------------------
    /** The feature type of an exchange-model or NGP feature: `feature:typ`, `feature.typ` or `feature.typ` nested. */
    function featureType(feature) {
      const p = (feature && feature.properties) || feature || {};
      const nested = asObject(p.feature);
      return lower(p['feature:typ'] || p['feature:type'] || (nested && nested.typ) || p['feature.typ'] || p.featureTyp || '');
    }
    /**
     * Which plan format a parsed JSON document is: 'ngp' (reference objects), 'detaljplan' (national specification
     * GeoJSON), 'oversiktsplan' (ÖP exchange model), or null.
     */
    function detect(data) {
      if (!data || typeof data !== 'object') return null;
      const features = Array.isArray(data.features) ? data.features : (data.type === 'Feature' ? [data] : null);
      // Finland's kaavatietomalli is a JSON document, not a FeatureCollection.
      if (!features || !features.length) return nordic.detect(data) === 'kaavatietomalli' ? 'kaavatietomalli' : null;
      const media = lower(data['feature:mediatyp'] || '');
      if (/detaljplan/.test(media)) return 'detaljplan';
      if (/oversiktsplan/.test(media)) return 'oversiktsplan';
      const types = new Set(features.map(typeOf).filter(Boolean));
      if (features.some((f) => f && f.properties && (asObject(f.properties.detaljplan) || asObject(f.properties.planbestammelse)) && f.properties.stac_version !== undefined) || features.some((f) => f && f.stac_version !== undefined && f.properties && asObject(f.properties.detaljplan))) return 'ngp';
      if (types.has('oversiktsplan') || types.has('innehallop')) return 'oversiktsplan';
      if (types.has('detaljplan') || types.has('anvandningsbestammelse') || types.has('egenskapsbestammelse') || types.has('administrativbestammelse') || types.has('planbestammelse')) return 'detaljplan';
      if (features.some((f) => f && f.properties && asObject(f.properties.detaljplan))) return 'ngp';
      return nordic.detect(data);
    }
    /** The format of an API table (columns of a flattened GeoJSON answer): 'ngp' for NGP reference objects, a Nordic format, or null. */
    function tableFormat(columns) {
      const names = new Set((columns || []).map((c) => normalizeKey(typeof c === 'string' ? c : c.name)));
      if ((names.has('feature.typ') || names.has('detaljplan.objektidentitet')) && (names.has('detaljplan.status') || names.has('planbestammelse.bestammelseformulering') || names.has('detaljplan.beteckning'))) return 'ngp';
      return nordic.detectTable(columns);
    }
    /** True when an API table holds a plan the app can keep as a plan dataset. */
    function detectTable(columns) { return !!tableFormat(columns); }
    /** The kind of plan each table format holds: a Danish kommuneplanramme and an Icelandic aðalskipulag are comprehensive plans. */
    const TABLE_SLAG = { ngp: 'detaljplan', plandata: 'detaljplan', 'plandata-kommuneplan': 'oversiktsplan', skipulag: 'detaljplan', 'skipulag-adal': 'oversiktsplan' };
    /** The columns that name the plan a row belongs to, per table format, the first one present counting (a delområde names its lokalplan). */
    const TABLE_PLAN_KEYS = { ngp: ['detaljplan.objektidentitet', 'detaljplan.beteckning'], plandata: ['lokplan_id', 'planid'], 'plandata-kommuneplan': ['komplan_id', 'planid'], skipulag: ['skipnr', 'audkenni'], 'skipulag-adal': ['skipnr', 'audkenni'] };
    /**
     * The plan an API table holds, for the button that keeps it as a plan: its format, whether it is a detaljplan or an översiktsplan,
     * and how many plans the rows belong to (1 when no column names the plan), or null when the columns are no plan the app reads.
     * A layer with the areas of many plans (a municipality's NGP_Detaljplan_yta) is a map of plans, not one plan: `plans` > 1.
     * @param {Array<string|{name: string}>} columns @param {any[][]} [rows]
     * @returns {{format: string, slag: 'detaljplan'|'oversiktsplan', plans: number}|null}
     */
    function tablePlan(columns, rows) {
      const format = tableFormat(columns);
      if (!format) return null;
      const out = { format, slag: TABLE_SLAG[format] || 'detaljplan', plans: 1 };
      const names = (columns || []).map((c) => (typeof c === 'string' ? c : c.name)).map(format === 'ngp' ? normalizeKey : lower);
      const at = (TABLE_PLAN_KEYS[format] || []).map((k) => names.indexOf(k)).find((i) => i >= 0);
      if (at !== undefined && rows && rows.length) out.plans = new Set(rows.map((r) => str(r[at]).trim()).filter(Boolean)).size || 1;
      return out;
    }
    const normalizeKey = (k) => lower(k).replace(/[_:]/g, '.');

    // ---- object types and colours -----------------------------------------------------------------------------
    /** Object type of a detaljplan row from a feature type or a catalogue type. */
    function objectType(typ) {
      const t = lower(typ).replace(/[\s_-]/g, '');
      if (/^detaljplan$|planomr|^plan$/.test(t)) return 'planomrade';
      if (/anvandning|användning/.test(t)) return 'anvandning';
      if (/egenskap/.test(t)) return 'egenskap';
      if (/administrativ/.test(t)) return 'administrativ';
      if (/overgang|övergång/.test(t)) return 'overgang';
      return 'annan';
    }
    /** Boverket's colour name for a use designation (B → gul, GATA → ljusgrå …), or ''. */
    function colorNameForDesignation(designation) {
      const key = str(designation).replace(/#/g, '').replace(/\d+$/, '').trim().toUpperCase();
      if (!key) return '';
      if (USE_LETTERS[key]) return USE_LETTERS[key];
      const word = key.split(/[\s:-]/)[0];
      return USE_LETTERS[word] || (/^[A-ZÅÄÖ]{2,}$/.test(key) ? 'ljusgrå' : '');
    }
    /** Fill colour of a detaljplan row (null for outlines only). */
    function fillOf(row) {
      if (row.objekttyp !== 'anvandning') return null;
      return catalog.colorFor(row.farg) || catalog.colorFor(colorNameForDesignation(row.beteckning)) || catalog.COLORS.ljusgrå;
    }
    /** Stroke colour of a detaljplan row. */
    function strokeOf(row) { return catalog.KIND_STROKES[row.objekttyp] || catalog.KIND_STROKES.annan || '#4a4f57'; }
    /** Fill colour of an översiktsplan row: land and water use by type, other themes by theme. */
    function opFillOf(row) {
      if (row.farg) { const named = catalog.colorFor(row.farg); if (named) return named; }
      const tema = lower(row.tema);
      if (tema === 'markochvattenanvandning') return OP_USE_COLORS[lower(row.innehallstyp)] || OP_USE_COLORS['annan mark- och vattenanvändning'];
      return OP_THEME_COLORS[tema] || '#7f8c8d';
    }
    /**
     * The colour Boverket gives a plan row, as the app's shade, or null when it gives none (F108): a detailed plan's use by its
     * colour name or designation (fillOf), an översiktsplan's land and water use by its colour name or type (opFillOf), and any
     * other row, of any theme or object type, by the colour name it carries (`farg`, the names of Planbestämmelsekatalogen).
     * @param {any} row @returns {string|null}
     */
    function boverketColor(row) {
      if (!row) return null;
      if (row.objekttyp === 'anvandning') return fillOf(row);
      if (lower(row.tema) === 'markochvattenanvandning') return opFillOf(row);
      return catalog.colorFor(row.farg);
    }

    // ---- geometry --------------------------------------------------------------------------------------------
    /** CRS named in exchange-model geometry metadata ("koordinatsystemPlan": "EPSG:3007"), or null. */
    function crsOf(obj) {
      if (!obj || typeof obj !== 'object') return null;
      const direct = obj.koordinatsystemPlan || obj.crs || obj.srid;
      if (direct) return typeof direct === 'object' ? (direct.properties && direct.properties.name) || null : direct;
      for (const v of Object.values(obj)) { if (v && typeof v === 'object') { const found = crsOf(v); if (found) return found; } }
      return null;
    }
    /** Twice the signed area of a ring in plan (x, y), by the shoelace formula. */
    function ringArea(ring) {
      let a = 0;
      for (let i = 0; i + 1 < ring.length; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      return a;
    }
    /** The footprint of a body given by its faces (a MultiPolygon in 3D, Lantmäteriet's `kropp`): the face that covers most in plan, in 2D. */
    function footprint(body) {
      const faces = body && body.type === 'MultiPolygon' ? body.coordinates : body && body.type === 'Polygon' ? [body.coordinates] : [];
      let best = null;
      let bestArea = 0;
      for (const face of faces) {
        const a = Math.abs(ringArea((face && face[0]) || []));
        if (a > bestArea) { bestArea = a; best = face; }
      }
      return best ? { type: 'Polygon', coordinates: best.map((ring) => ring.map((p) => [p[0], p[1]])) } : null;
    }
    /**
     * The geometry of one of Lantmäteriet's geometry descriptions ({typ, position, koordinatsystemPlan, dimension}, geometri 2.0):
     * the position, a body (kropp) as its footprint and several bodies as one multipolygon; null for anything else.
     */
    function described(value) {
      if (!value || typeof value !== 'object' || !isGeometry(value.position)) return null;
      const typ = lower(value.typ);
      if (typ === 'kropp') return footprint(value.position);
      if (typ === 'multikropp') {
        const parts = (value.position.geometries || []).map(footprint).filter(Boolean);
        return parts.length ? { type: 'MultiPolygon', coordinates: parts.map((p) => p.coordinates) } : null;
      }
      return value.position;
    }
    /** All GeoJSON geometries found in a value (the feature's geometry, or geometries nested in the properties). */
    function collectGeometries(value, out = [], depth = 0) {
      if (!value || typeof value !== 'object' || depth > 6) return out;
      if (isGeometry(value)) { out.push(value); return out; }
      const own = described(value);
      if (own) { out.push(own); return out; }
      if (Array.isArray(value)) { for (const v of value) collectGeometries(v, out, depth + 1); return out; }
      for (const [k, v] of Object.entries(value)) if (/geometri|geometry|plangeometri|bestammelsegeometri/i.test(k) && !/metadata|ursprunglig/i.test(k) && v && typeof v === 'object') collectGeometries(v, out, depth + 1);
      return out;
    }
    /** One geometry for a feature: its `geometry`, else the geometries in its properties merged (one multi-geometry per kind). */
    function geometryOf(feature) {
      if (isGeometry(feature && feature.geometry)) return feature.geometry;
      const found = collectGeometries((feature && feature.properties) || {});
      if (!found.length) return null;
      if (found.length === 1) return found[0];
      const merge = (single, multi) => {
        const parts = found.filter((g) => g.type === single || g.type === multi);
        return parts.length === found.length ? { type: multi, coordinates: parts.flatMap((g) => (g.type === single ? [g.coordinates] : g.coordinates)) } : null;
      };
      return merge('Polygon', 'MultiPolygon') || merge('LineString', 'MultiLineString') || merge('Point', 'MultiPoint') || { type: 'GeometryCollection', geometries: found };
    }
    /** Every coordinate's third value in a geometry. */
    function heightsIn(geometry, out = []) {
      if (!geometry || typeof geometry !== 'object') return out;
      if (Array.isArray(geometry.geometries)) { for (const g of geometry.geometries) heightsIn(g, out); return out; }
      const walk = (c) => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number') { if (typeof c[2] === 'number') out.push(c[2]); return; } for (const x of c) walk(x); };
      walk(geometry.coordinates);
      return out;
    }
    /**
     * The height limits of an object in metres (RH2000) from its geometry descriptions in 3D: a body has a lower and an upper
     * limit; a surface with one height limits downwards (`vertikalAvgransning` nedåt, the height is the lower limit) or upwards.
     * @returns {{lower: number|null, upper: number|null}}
     */
    function heightsOf(props) {
      const out = { lower: null, upper: null };
      const descriptions = [];
      for (const key of ['bestammelsegeometri', 'plangeometri', 'geometri']) {
        const v = props && props[key];
        for (const item of Array.isArray(v) ? v : (v ? [v] : [])) { const d = asObject(item) && asObject(item.geometri) ? item.geometri : asObject(item); if (d && d.position) descriptions.push(d); }
      }
      for (const d of descriptions) {
        const z = heightsIn(d.position);
        if (!z.length) continue;
        const lo = Math.min(...z);
        const hi = Math.max(...z);
        if (/kropp/.test(lower(d.typ)) || hi - lo > 1e-6) { out.lower = out.lower === null ? lo : Math.min(out.lower, lo); out.upper = out.upper === null ? hi : Math.max(out.upper, hi); }
        else if (/upp/.test(lower(props.vertikalAvgransning))) out.upper = out.upper === null ? hi : Math.max(out.upper, hi);
        else out.lower = out.lower === null ? lo : Math.min(out.lower, lo);
      }
      return out;
    }
    /** The facts of an object that have no column of their own, as JSON text ('' when there are none). */
    function extrasOf(props, keys) {
      const out = {};
      for (const k of keys) {
        const v = props ? props[k] : undefined;
        if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
        out[k] = v;
      }
      return Object.keys(out).length ? JSON.stringify(out) : '';
    }
    /** The extra facts kept for a provision and for a plan area (field names as in the national specification). */
    const DP_EXTRAS = ['giltighetstid', 'borjarGallaEfter', 'sekundarEgenskapsgrans', 'vertikalAvgransning', 'reglerarAnvandningsbestammelse', 'reglerarDetaljplan', 'ursprungligBestammelseformulering', 'formuleringsmall', 'anvandbarhet', 'beskrivningAnvandbarhet', 'kvalitetsbeskrivning', 'ursprungligGeometri', 'geometrimetadata', 'bestammelsevarde', 'objektversion', 'versionGiltigFran'];
    const VARIABLE = /\[([^\]:]+):([^\]]+)\]/g;
    /**
     * A provision's formulation with its variables filled in. The catalogue and the national specification write a variable as
     * `[name:type]` (for example `Största lutning är [lutning1:decimaltal]`) and the delivery gives each value in `bestammelsevarde`
     * by its name (`beskrivning`); a planning tool may keep the template that way. A variable without a value is left as it is.
     */
    function filledFormulation(text, values) {
      const s = str(text);
      if (!s.includes('[')) return s;
      const byName = new Map((Array.isArray(values) ? values : [values]).filter(asObject).map((v) => [lower(v.beskrivning), str(v.variabelvarde)]));
      return s.replace(VARIABLE, (whole, name) => { const v = byName.get(lower(name)); return v ? v : whole; });
    }
    /** A formulation as shown: `[höjd]` for the template's `[höjd:decimaltal]` where no value is given. @param {any} text */
    const shownTemplate = (text) => str(text).replace(VARIABLE, '[$1]');
    const VARIABLE_ONE = /\[[^\]:]+:[^\]]+\]/;
    /** A whole number 1–3999 in Roman numerals ('' for anything else). @param {number} n */
    function roman(n) {
      if (!Number.isInteger(n) || n < 1 || n > 3999) return '';
      let out = '';
      for (const [v, s] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) {
        while (n >= v) { out += s; n -= v; }
      }
      return out;
    }
    /**
     * A designation written as the catalogue's template, such as `[romerska siffror:text]` for an older plan's number of storeys,
     * the way a plan map shows it: the provision's number (its value, `varde`) in Roman numerals or as it is, and nothing for a
     * variable without a value (`[ursprunglig:text]#` when the delivery does not give the older plan's own designation), so that a
     * template is never drawn as a label.
     * @param {string} template @param {string} varde
     */
    function filledDesignation(template, varde) {
      const first = /-?\d+(?:[.,]\d+)?/.exec(String(varde || ''));
      const number = first ? first[0].replace(',', '.') : '';
      return String(template).replace(VARIABLE, (whole, name, type) => {
        if (/romersk/i.test(name)) return number ? roman(Math.round(Number(number))) : '';
        if (/decimaltal|heltal/i.test(type)) return number ? number.replace('.', ',') : '';
        return '';
      }).replace(/#/g, '').replace(/\s+/g, ' ').trim();
    }
    /** Several values of a provision (bestammelsevarde, a list in the specification) as one text, with the first's kind and unit. */
    function valuesOf(v) {
      const list = (Array.isArray(v) ? v : [v]).filter(asObject);
      return { varde: list.map((x) => str(x.variabelvarde)).filter(Boolean).join('; '), vardetyp: list.length ? str(list[0].vardetyp) : '', enhet: list.length ? str(list[0].enhet) : '' };
    }
    /**
     * GeoJSON text in WGS 84 of a geometry given in degrees or SWEREF 99 (zone from `crs`), or null; also null when `crs` names a
     * system the app cannot convert (the object is then without a place in the map rather than in the wrong place).
     */
    function geometryText(geometry, crs) {
      if (!isGeometry(geometry)) return null;
      const g = geo.toWgs84(geometry, crs || undefined);
      return g ? JSON.stringify(g) : null;
    }
    /** The height system named in Lantmäteriet's geometry descriptions ("hojdsystem": "EPSG:5613"), or null. */
    function heightSystemOf(obj, depth = 0) {
      if (!obj || typeof obj !== 'object' || depth > 8) return null;
      if (typeof obj.hojdsystem === 'string' && obj.hojdsystem.trim()) return obj.hojdsystem.trim();
      for (const [k, v] of Object.entries(obj)) {
        if (k === 'coordinates' || k === 'position' || !v || typeof v !== 'object') continue;
        const found = heightSystemOf(v, depth + 1);
        if (found) return found;
      }
      return null;
    }

    // ---- NGP reference objects ---------------------------------------------------------------------------------
    /** A plan row from one NGP reference feature (STAC item). */
    function rowFromNgp(feature, index, crs) {
      const p = feature.properties || {};
      const dp = asObject(p.detaljplan) || {};
      const pb = asObject(p.planbestammelse);
      const ft = featureType(feature);
      const typ = pb ? objectType(ft || (pb.kategori ? 'egenskap' : 'anvandning')) : 'planomrade';
      const value = pb && asObject(pb.bestammelsevarde) ? pb.bestammelsevarde : (pb && Array.isArray(pb.bestammelsevarde) ? pb.bestammelsevarde[0] : null);
      const designation = pb ? '' : (dp.beteckning || '');
      return {
        objektid: str(feature.id || dp.objektidentitet || ''), objekttyp: typ,
        beteckning: pb ? '' : str(designation), formulering: pb ? filledFormulation(pb.bestammelseformulering, pb.bestammelsevarde) : str(dp.namn || p.title || ''),
        katalogreferens: pb ? uuid(pb.planbestammelsekatalogreferens) : '', kod: '', kategori: pb ? str(pb.kategori) : '', underkategori: pb ? str(pb.underkategori) : '',
        anvandningsform: pb ? str(pb.anvandningsform) : '', varde: value ? str(value.variabelvarde) : '', vardetyp: value ? str(value.vardetyp) : '', enhet: value ? str(value.enhet) : '',
        farg: '', status: str(dp.status), etikett: str((asObject(p.feature) || {}).etikett || p.title || ''), ordning: index, geometri: geometryText(geometryOf(feature), crs),
        _plan: dp, _providers: Array.isArray(p.providers) ? p.providers : [],
      };
    }
    /** Plan info from NGP reference rows (the detaljplan block every item carries). */
    function planInfoFromNgp(rows) {
      const withPlan = rows.find((r) => r._plan && (r._plan.objektidentitet || r._plan.beteckning)) || rows[0] || {};
      const dp = withPlan._plan || {};
      const provider = (withPlan._providers || [])[0] || {};
      return {
        slag: 'detaljplan', objektid: str(dp.objektidentitet), beteckning: str(dp.beteckning), namn: str(dp.namn), kommun: str(provider.name), kommunkod: str(provider.kod),
        status: str(dp.status), typ: str(dp.typ), datumPaborjat: str(dp.datumPaborjat), datumLagakraft: str(dp.datumLagakraft), datumStatusforandring: str(dp.datumStatusforandring),
        anvandbarhet: str(dp.anvandbarhet), kvalitet: asObject(dp.kvalitet) || null, format: 'ngp',
      };
    }
    /** Rows and plan info from an NGP FeatureCollection (one plan per collection; several plans → the first plan's info). */
    function fromNgp(data, options = {}) {
      const features = Array.isArray(data.features) ? data.features : [data];
      const crs = options.crs || crsOf(data) || null;
      const rows = features.map((f, i) => rowFromNgp(f, i, crs));
      const plan = planInfoFromNgp(rows);
      plan.crs = crs || '';
      return finish(plan, rows);
    }
    /** A list GeoServer has flattened into one value ("(1:Ånge kommun)"): its values without the count. */
    function listValues(v) {
      const s = str(v).trim();
      const m = /^\((\d+):(.*)\)$/.exec(s);
      if (!m) return s ? [s] : [];
      return Number(m[1]) > 1 ? m[2].split(',').map((x) => x.trim()) : [m[2]];
    }
    /**
     * Rows and plan info from a flattened API table of NGP reference objects (columns `feature.typ`, `detaljplan.*`, `planbestammelse.*`).
     * A municipal WFS with the NGP layers (Sundsvall's RIGES) names the object by `ngp_id` (its own feature id is the layer's row) and
     * the municipality by `providers.name` and `providers.kod`.
     */
    function fromReferenceTable(columns, rows, options = {}) {
      const idx = new Map(columns.map((c, i) => [normalizeKey(c), i]));
      const get = (row, key) => { const i = idx.get(key); return i === undefined ? undefined : row[i]; };
      const providersOf = (row) => {
        const listed = parseMaybe(get(row, 'providers'));
        if (Array.isArray(listed)) return listed;
        const codes = listValues(get(row, 'providers.kod'));
        return listValues(get(row, 'providers.name')).map((name, i) => ({ name, kod: codes[i] || '' }));
      };
      const features = rows.map((row) => {
        const props = { feature: { typ: get(row, 'feature.typ'), etikett: get(row, 'feature.etikett') }, title: get(row, 'title'), detaljplan: {}, planbestammelse: null, providers: providersOf(row) };
        // The fields keep their own case (datumLagakraft, kvalitet.korrigeradeGranser), which the plan's facts are read by.
        for (const [key, i] of idx) {
          const path = String(columns[i]).replace(/[_:]/g, '.');
          if (key.startsWith('detaljplan.')) setPath(props.detaljplan, path.slice(11), row[i]);
          else if (key.startsWith('planbestammelse.')) { props.planbestammelse = props.planbestammelse || {}; setPath(props.planbestammelse, path.slice(16), parseMaybe(row[i])); }
        }
        // The plan's own row has every provision field empty, also the nested ones (planbestammelse.bestammelsevarde.*).
        const filled = (v) => v !== null && v !== undefined && v !== '' && (typeof v !== 'object' || Object.values(v).some(filled));
        if (props.planbestammelse && !filled(props.planbestammelse)) props.planbestammelse = null;
        const geomText = get(row, 'geometri') || get(row, 'geometry');
        return { id: get(row, 'ngp.id') || get(row, 'id'), geometry: geomText ? geo.parseGeometry(geomText) : null, properties: props };
      });
      return fromNgp({ type: 'FeatureCollection', features }, options);
    }
    /**
     * How many plans an NGP reference collection holds, by the plan's identity in each object (nested, or flattened as a WFS writes
     * it); a file of the areas of many plans is a map of plans, not one plan (as an API answer, FU-3230). At least 1.
     * @param {any} data
     */
    function planCount(data) {
      const features = data && Array.isArray(data.features) ? data.features : [];
      const ids = new Set();
      for (const f of features) {
        const p = (f && f.properties) || {};
        const dp = asObject(p.detaljplan);
        const id = dp ? dp.objektidentitet || dp.beteckning : p['detaljplan.objektidentitet'] || p['detaljplan.beteckning'];
        if (str(id).trim()) ids.add(str(id).trim().toLowerCase());
      }
      return ids.size || 1;
    }
    function setPath(obj, path, value) {
      const parts = path.split('.');
      let cur = obj;
      for (let i = 0; i < parts.length - 1; i++) { cur[parts[i]] = asObject(cur[parts[i]]) || {}; cur = cur[parts[i]]; }
      cur[parts[parts.length - 1]] = value;
    }

    // ---- national specification exchange model (GeoJSON) --------------------------------------------------------
    /** Rows and plan info from a detaljplan FeatureCollection in the exchange model. */
    function fromDetaljplan(data, options = {}) {
      const features = Array.isArray(data.features) ? data.features : [data];
      const plans = features.filter((f) => typeOf(f) === 'detaljplan');
      const planFeature = plans[0] || null;
      const pp = (planFeature && planFeature.properties) || {};
      const crs = options.crs || crsOf(pp) || crsOf(data) || null;
      // Detaljplan 4.1 keeps the decisions inside the plan and a provision's motive inside the provision; files written
      // before the app read 4.1 have them as objects of their own, which are still read.
      const decisions = (Array.isArray(pp.beslutsinformation) ? pp.beslutsinformation.filter(asObject) : [])
        .concat(features.filter((f) => typeOf(f) === 'beslutsinformation').map((f) => f.properties || {}));
      const descriptions = new Map(features.filter((f) => typeOf(f) === 'planbestammelsebeskrivning').map((f) => [uuid((f.properties || {}).planbestammelse), str((f.properties || {}).motiv)]));
      const rows = [];
      let order = 0;
      for (const f of plans) {
        const p = f.properties || {};
        const z = heightsOf(p);
        const drawn = geometryText(geometryOf(f), crsOf(p) || crs);
        rows.push({ objektid: str(f.id || p.objektidentitet), objekttyp: 'planomrade', beteckning: str(p.beteckning), formulering: str(p.namn), katalogreferens: '', kod: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: z.lower, overkant: z.upper, farg: '', status: str(p.status), etikett: str(p.namn || p.beteckning), egenskaper: extrasOf(Object.assign({}, p, { geometrimetadata: exchange.readGeometry(p.plangeometri, drawn) }), ['vertikalAvgransning', 'anvandbarhet', 'beskrivningAnvandbarhet', 'kvalitetsbeskrivning', 'ursprungligGeometri', 'planeringsunderlag', 'geometrimetadata', 'objektversion', 'versionGiltigFran']), ordning: order++, geometri: drawn });
      }
      for (const f of features) {
        const ft = typeOf(f);
        if (!/bestammelse/.test(ft) || ft === 'planbestammelsebeskrivning') continue;
        const p = f.properties || {};
        const values = valuesOf(p.bestammelsevarde);
        const own = asObject(p.planbestammelsebeskrivning);
        const motive = descriptions.get(uuid(f.id || p.objektidentitet)) || (own ? str(own.motiv) : '');
        const z = heightsOf(p);
        const template = str(p.bestammelseformulering || p.ursprungligBestammelseformulering || '');
        const text = filledFormulation(template, p.bestammelsevarde);
        const drawn = geometryText(geometryOf(f), crsOf(p) || crs);
        // The values as the file has them, when the row's own columns do not say all of it: several, or one that no template names.
        const all = Array.isArray(p.bestammelsevarde) ? p.bestammelsevarde : [];
        const facts = Object.assign({}, p, { geometrimetadata: exchange.readGeometry(p.bestammelsegeometri, drawn), bestammelsevarde: all.length > 1 || (all.length && text === template) ? all : undefined }, text !== template ? { formuleringsmall: template } : {});
        rows.push({
          objektid: str(f.id || p.objektidentitet), objekttyp: objectType(ft), beteckning: str(p.beteckning || p.textbeteckning || ''), formulering: text,
          katalogreferens: uuid(p.planbestammelsekatalogreferens), kod: str(p.bestammelsekod || ''), kategori: str(p.kategori || ''), underkategori: str(p.underkategori || ''), anvandningsform: str(p.anvandningsform || ''),
          varde: values.varde, vardetyp: values.vardetyp, enhet: values.enhet, underkant: z.lower, overkant: z.upper, farg: str(p.farg || ''), status: str(pp.status || ''),
          etikett: motive, egenskaper: extrasOf(facts, DP_EXTRAS.filter((k) => k !== 'ursprungligBestammelseformulering' || str(p[k]) !== str(p.bestammelseformulering))), ordning: order++, geometri: drawn,
        });
      }
      // The adoption decision when there is one, else the first.
      const decision = decisions.find((d) => d.datumAntagande || (Array.isArray(d.datumLagakraft) ? d.datumLagakraft.length : d.datumLagakraft)) || decisions[0] || {};
      const lagakraft = Array.isArray(decision.datumLagakraft) ? decision.datumLagakraft[0] : decision.datumLagakraft;
      const description = asObject(pp.planbeskrivning) && asObject(pp.planbeskrivning.planbeskrivning) ? pp.planbeskrivning.planbeskrivning : null;
      const papers = (Array.isArray(decision.beslutshandling) ? decision.beslutshandling : []).filter(asObject).map((d) => { const holds = (Array.isArray(d.innehall) ? d.innehall : []).map(str); return exchange.readDocument(d.dokument, holds.includes('plankarta') ? 'plankarta' : holds[0] || 'övrigt', holds); });
      const handlingar = (description ? [exchange.readDocument(description, exchange.DESCRIPTION)] : []).concat(papers);
      const plan = {
        slag: 'detaljplan', objektid: str(pp.objektidentitet || (planFeature && planFeature.id) || ''), beteckning: str(pp.beteckning), namn: str(pp.namn), syfte: str(pp.syfte), kommun: str(pp.kommun), kommunkod: /^\d{4}$/.test(str(pp.kommun)) ? str(pp.kommun) : '',
        status: str(pp.status), typ: str(pp.typ), datumPaborjat: str(decision.datumPaborjat || ''), datumAntagande: str(decision.datumAntagande || ''), datumLagakraft: str(lagakraft || ''),
        datumStatusforandring: str(pp.datumStatusforandring), genomforandetid: str(decision.genomforandetid || ''), genomforandetidStartar: str(decision.genomforandetidStartar || ''), diarienummer: str(decision.diarienummerKommun || ''),
        beslutstyp: str(decision.beslutstyp || ''), instans: str(decision.instansInomKommunen || ''), beslut: decisions.length, planbeskrivning: description ? str(description.namn) : '', anvandbarhet: str(pp.anvandbarhet), beskrivningAnvandbarhet: str(pp.beskrivningAnvandbarhet),
        kvalitet: asObject(pp.kvalitetsbeskrivning) || null, format: 'detaljplan', mediatyp: str(data['feature:mediatyp'] || ''), crs: crs || '',
        hojdsystem: heightSystemOf(data) || '',
      };
      if (handlingar.length) plan.handlingar = handlingar;
      const kept = exchange.readDecisions(decisions, decision);
      if (kept) plan.beslutsfakta = kept;
      return finish(plan, rows);
    }

    // ---- detaljplan in a GeoPackage (Rita Detaljplan) ---------------------------------------------------------
    /** The area layers of Rita Detaljplan's GeoPackage and the object type of the provisions on them. */
    const DP_AREA_TABLES = { anvandning_yta: 'anvandning', egenskap_yta: 'egenskap', egenskap_linje: 'egenskap', egenskap_punkt: 'egenskap' };
    /** True when a GeoPackage holds a detaljplan in Rita Detaljplan's model: the plan, area layers and a table of provisions. */
    function isDpGeoPackage(tableNames) {
      const names = new Set((tableNames || []).map((n) => lower(n)));
      return names.has('detaljplan') && names.has('bestammelse') && Object.keys(DP_AREA_TABLES).some((n) => names.has(n));
    }
    const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    /**
     * Rows and plan info from a detaljplan GeoPackage in Rita Detaljplan's model (column names as the national specification's
     * fields): `detaljplan` (the plan area), `anvandning_yta`, `egenskap_yta`, `egenskap_linje`, `egenskap_punkt` (the areas, lines
     * and points), `bestammelse` (one row per provision and area: `tabell` + `yta`), `beslutsinformation`, `dokument`. The rows are
     * those the delivery file gives, with the designations, colours and motives the plan map carries; areas without a provision
     * yet are kept, so that the map shows what is drawn. `tables` = [{name, columns, rows, crs}] with geometry as GeoJSON text.
     */
    /** A list of ids from a column: JSON (as the app writes it) or separated by commas or semicolons; undefined when empty. */
    function idList(v) {
      const s = str(v).trim();
      if (!s) return undefined;
      let list;
      try { list = JSON.parse(s); } catch (_e) { list = s.split(/[,;]+/); }
      list = (Array.isArray(list) ? list : [list]).map((x) => str(x).trim()).filter(Boolean);
      return list.length ? list : undefined;
    }
    function fromDpTables(tables, options = {}) {
      const byName = (n) => tables.find((t) => lower(t.name) === n);
      const geomOf = (table, i) => {
        const gi = table.columns.findIndex((c) => /^(geom|shape|geometri|geometry)$/i.test(c));
        const text = gi >= 0 ? table.rows[i][gi] : null;
        return text ? geo.parseGeometry(text) : null;
      };
      const crsFor = (table) => options.crs || table.crs || null;
      // The app's own columns beside Rita's: the quality, the original geometry and the metadata of each object, as JSON (data/plan-exchange).
      const ownFacts = (r, g, crs, drawn) => ({ kvalitetsbeskrivning: asObject(exchange.parsed(r.kvalitetsbeskrivning)) || undefined, ursprungligGeometri: exchange.parsed(r.ursprungliggeometri), geometrimetadata: r.geometrimetadata ? exchange.unpackMetadata(r.geometrimetadata, geo.crsCode(crs) === 3006 ? g : null, drawn) : undefined });
      const OWN = ['kvalitetsbeskrivning', 'ursprungligGeometri', 'geometrimetadata'];
      const rows = [];
      let order = 0;
      const planTable = byName('detaljplan');
      const planRecords = recordsOf(planTable);
      const p = planRecords[0] || {};
      const status = str(p.status);
      const blank = { katalogreferens: '', kod: '', kategori: '', underkategori: '', anvandningsform: '', varde: '', vardetyp: '', enhet: '', underkant: null, overkant: null };
      planRecords.forEach((r, i) => {
        const g = geomOf(planTable, i); const drawn = geometryText(g, crsFor(planTable));
        rows.push(Object.assign({}, blank, {
          objektid: str(r.objektidentitet), objekttyp: 'planomrade', beteckning: str(r.beteckning), formulering: str(r.namn), farg: '', status: str(r.status), etikett: str(r.namn || r.beteckning),
          egenskaper: extrasOf(Object.assign({ vertikalAvgransning: r.vertikalavgransning, anvandbarhet: r.anvandbarhet, beskrivningAnvandbarhet: r.beskrivninganvandbarhet, objektversion: r.objektversion, versionGiltigFran: r.versiongiltigfran, planeringsunderlag: exchange.parsed(r.planeringsunderlag) }, ownFacts(r, g, crsFor(planTable), drawn)), ['vertikalAvgransning', 'anvandbarhet', 'beskrivningAnvandbarhet', 'objektversion', 'versionGiltigFran', 'planeringsunderlag', ...OWN]),
          ordning: order++, geometri: drawn,
        }));
      });
      const areas = new Map();
      for (const [name, typ] of Object.entries(DP_AREA_TABLES)) {
        const t = byName(name);
        if (!t) continue;
        recordsOf(t).forEach((r, i) => areas.set(name + ':' + lower(r.objektidentitet), { table: t, typ, record: r, geometry: geomOf(t, i), used: false }));
      }
      const provisions = recordsOf(byName('bestammelse')).map((b, i) => ({ b, i })).sort((x, y) => (num(x.b.ordning) ?? x.i) - (num(y.b.ordning) ?? y.i) || x.i - y.i).map((x) => x.b);
      const extraKeys = ['symbol', 'giltighetstid', 'borjarGallaEfter', 'sekundarEgenskapsgrans', 'vertikalAvgransning', 'reglerarAnvandningsbestammelse', 'reglerarDetaljplan', 'ursprungligBestammelseformulering', 'formuleringsmall', 'anvandbarhet', 'beskrivningAnvandbarhet', 'objektversion', 'versionGiltigFran', 'bestammelsevarde', ...OWN];
      for (const b of provisions) {
        const area = areas.get(lower(b.tabell) + ':' + lower(b.yta));
        if (!area) continue; // a provision whose area is gone is not part of the plan, as in the delivery
        area.used = true;
        let list = [];
        try { list = JSON.parse(str(b.bestammelsevarde) || '[]'); } catch (_e) { list = []; /* not JSON: no values */ }
        const values = valuesOf(list);
        const template = str(b.bestammelseformulering);
        const text = filledFormulation(template, list);
        const drawn = geometryText(area.geometry, crsFor(area.table));
        rows.push({
          objektid: str(b.objektidentitet), objekttyp: area.typ, beteckning: str(b.beteckning), formulering: text, katalogreferens: uuid(b.planbestammelsekatalogreferens), kod: str(b.bestammelsekod),
          kategori: '', underkategori: '', anvandningsform: str(b.anvandningsform || area.record.anvandningsform), varde: values.varde, vardetyp: values.vardetyp, enhet: values.enhet,
          underkant: num(b.hojdunderkant), overkant: num(b.hojdoverkant), farg: str(b.farg || (area.typ === 'anvandning' ? area.record.farg : '')), status, etikett: str(b.motiv),
          egenskaper: extrasOf(Object.assign({
            symbol: b.symbol || area.record.symbol, giltighetstid: num(b.giltighetstid), borjarGallaEfter: num(b.borjargallaefter), sekundarEgenskapsgrans: truth(b.sekundaregenskapsgrans), vertikalAvgransning: b.vertikalavgransning,
            reglerarAnvandningsbestammelse: idList(b.regleraranvandningsbestammelse), reglerarDetaljplan: b.reglerardetaljplan, ursprungligBestammelseformulering: truth(b.avviker) ? b.ursprungligbestammelseformulering : undefined, anvandbarhet: b.anvandbarhet, beskrivningAnvandbarhet: b.beskrivninganvandbarhet,
            // Several values, or one no template names, as the file has them: each keeps its own kind and unit.
            bestammelsevarde: Array.isArray(list) && (list.length > 1 || (list.length && text === template)) ? list : undefined,
            formuleringsmall: text !== template ? template : undefined, objektversion: b.objektversion, versionGiltigFran: b.versiongiltigfran,
          }, ownFacts(b, area.geometry, crsFor(area.table), drawn)), extraKeys),
          ordning: order++, geometri: drawn,
        });
      }
      for (const area of areas.values()) {
        if (area.used) continue;
        const r = area.record;
        rows.push(Object.assign({}, blank, {
          objektid: str(r.objektidentitet), objekttyp: area.typ, beteckning: str(r.beteckning), formulering: '', anvandningsform: str(r.anvandningsform), farg: area.typ === 'anvandning' ? str(r.farg) : '', status, etikett: '',
          egenskaper: extrasOf({ symbol: r.symbol, utanBestammelse: true }, ['symbol', 'utanBestammelse']), ordning: order++, geometri: geometryText(area.geometry, crsFor(area.table)),
        }));
      }
      const decisions = recordsOf(byName('beslutsinformation'));
      const { chosen: decision, kept } = exchange.unpackDecisions(decisions);
      const documents = recordsOf(byName('dokument'));
      const description = documents.find((d) => lower(d.roll) === 'planbeskrivning');
      const kommun = str(p.kommun);
      const plan = {
        slag: 'detaljplan', objektid: str(p.objektidentitet), beteckning: str(p.beteckning), namn: str(p.namn), syfte: str(p.syfte), kommun, kommunkod: /^\d{4}$/.test(kommun) ? kommun : '',
        status, typ: str(p.typ), datumPaborjat: str(decision.datumpaborjat), datumAntagande: str(decision.datumantagande), datumLagakraft: str(decision.datumlagakraft).split(';')[0].trim(),
        datumStatusforandring: str(p.datumstatusforandring), genomforandetid: str(decision.genomforandetid), genomforandetidStartar: str(decision.genomforandetidstartar), diarienummer: str(decision.diarienummerkommun),
        beslutstyp: str(decision.beslutstyp), instans: str(decision.instansinomkommunen), beslut: decisions.length, planbeskrivning: description ? str(description.namn) : '',
        handlingar: documents.map((d) => ({ roll: str(d.roll), namn: str(d.namn), datum: str(d.datum), ...(d.lank ? { lank: str(d.lank) } : {}), ...(Array.isArray(exchange.parsed(d.innehall)) ? { innehall: exchange.parsed(d.innehall) } : {}), ...(asObject(exchange.parsed(d.dokument)) ? { dokument: exchange.parsed(d.dokument) } : {}) })).filter((d) => d.namn), anvandbarhet: str(p.anvandbarhet),
        kvalitet: asObject(exchange.parsed(p.kvalitetsbeskrivning)) || null, ...(exchange.position(exchange.parsed(p.lagesbestamning)) ? { lagesbestamning: exchange.position(exchange.parsed(p.lagesbestamning)) } : {}),
        format: 'detaljplan-gpkg', crs: (planTable && planTable.crs) || '', ...(kept ? { beslutsfakta: kept } : {}),
      };
      return finish(plan, rows);
    }

    // ---- översiktsplan ----------------------------------------------------------------------------------------
    const themeKey = (grupp) => lower(grupp).replace(/[^a-zåäö0-9]/g, '').replace(/å/g, 'a').replace(/ä/g, 'a').replace(/ö/g, 'o');
    /** Category names of the ÖP catalogue (folded) → the GIS database model's table keys. */
    const OP_KEY_OF = new Map(Object.entries(OP_CATEGORIES).map(([key, name]) => [themeKey(name), key]));
    /** The theme key of a category named in words (`grupp`) or already a key. */
    const opTheme = (grupp) => { const k = themeKey(grupp); return OP_KEY_OF.get(k) || k; };
    const catalogValue = (v) => { const o = asObject(v); return o ? str(o.varde) : str(v); };
    const catalogGroup = (v) => { const o = asObject(v); return o ? str(o.grupp) : ''; };
    /** The facts of an innehållsobjekt that have no column of their own (field names as in the specification, catalogue values as their words). */
    function opExtras(p) {
      const plainValue = (v) => (Array.isArray(v) ? v.map(plainValue) : asObject(v) && v.varde !== undefined ? catalogValue(v) : v);
      const keys = ['sambandsniva', 'underErsattning', 'illustrativaGranser', 'vertikalAvgransning', 'presentationsskala', 'datumPaborjat', 'berorAnnatInnehall', 'riksintresse', 'externReferens', 'dokument', 'versionGiltigFran', 'ursprungligRubrik', 'lagesosakerhet'];
      const picked = {};
      for (const k of keys) if (p[k] !== undefined) picked[k] = plainValue(p[k]);
      // A riksintresse's id at the responsible authority (externReferens with avser Riksintresse), as the GeoPackage's objektidentitet_ri.
      const extern = (Array.isArray(p.externReferens) ? p.externReferens : []).filter(asObject).map(opModel.externFrom);
      const ri = extern.find((e) => /riksintresse/i.test(str(e.avser)));
      if (ri) picked.riksintresse = str(ri.identitet);
      picked.externReferens = extern;
      if (Array.isArray(p.dokument)) picked.dokument = bookmarksOf(p.dokument);
      return extrasOf(picked, keys);
    }
    /** The bookmarks a list of dokumentavsnitt names. */
    const bookmarksOf = (list) => Array.from(new Set((Array.isArray(list) ? list : []).filter(asObject).flatMap((d) => (Array.isArray(d.avsnittsbokmarke) ? d.avsnittsbokmarke : [d.avsnittsbokmarke]).map((b) => str(b).trim()).filter(Boolean))));
    /** Rows and plan info from an översiktsplan FeatureCollection in the exchange model (Översiktsplan 2.0, geometry 2.0.1). */
    function fromOversiktsplanGeoJson(data, options = {}) {
      const features = Array.isArray(data.features) ? data.features : [data];
      const op = features.find((f) => typeOf(f) === 'oversiktsplan');
      const opp = (op && op.properties) || {};
      const crs = options.crs || crsOf(data) || null;
      const rows = [];
      let order = 0;
      // The sections of the text that the plan and its content name, as links (fromOpTables gives them the same way).
      const links = []; const references = new Map();
      const linked = (list, objektid) => {
        for (const d of Array.isArray(list) ? list.filter(asObject) : []) {
          const ref = opModel.referenceFrom(d.dokument); const name = opModel.labelOf(ref);
          if (name && !references.has(name)) references.set(name, ref);
          for (const bokmarke of bookmarksOf([d])) links.push({ bokmarke, rubrik: '', objektid, known: true, dokumentreferens: '', dokument: name, typ: sectionType(catalogValue(d.avsnittstyp)) });
        }
      };
      linked(opp.dokument, '');
      for (const f of features) {
        if (typeOf(f) !== 'innehallop') continue;
        const p = f.properties || {};
        const grupp = catalogGroup(p.innehallstyp);
        const geometry = geometryOf(f);
        linked(p.dokument, normId(f.id || p.objektidentitet));
        rows.push({
          objektid: str(f.id || p.objektidentitet), tema: opTheme(grupp) || 'omrade', innehallstyp: catalogValue(p.innehallstyp), namn: str(p.namn), precisering: str(p.precisering),
          anvandningsstatus: catalogValue(p.anvandningsstatus), kompletterande: catalogValue(p.kompletterandeInnehallstyp), utbyggnadsordning: str(p.utbyggnadsordning), planhandelse: catalogValue(p.planhandelse),
          planhandelse_datum: str(p.datumPlanhandelse), beslut: str(p.beslut), geometrityp: geometry ? geometry.type : '', egenskaper: opExtras(p), ordning: order++, geometri: geometryText(geometry, crsOf(p) || crs),
        });
      }
      const decisions = features.filter((f) => typeOf(f) === 'beslutop').map((f) => f.properties || {});
      const plan = Object.assign({ slag: 'oversiktsplan', objektid: str((op && op.id) || opp.objektidentitet || ''), namn: str(opp.planensTitel), kommun: str(opp.kommunnamn), kommunkod: str(opp.kommunkod), status: catalogValue(opp.planhandelse), datumPlanhandelse: str(opp.datumPlanhandelse), datumPaborjat: str(opp.datumPaborjat), digitaltUrsprung: opp.digitaltUrsprung === true || lower(opp.digitaltUrsprung) === 'ja', beslut: decisions.length, format: 'oversiktsplan-geojson', mediatyp: str(data['feature:mediatyp'] || ''), crs: crs || '' });
      const list = decisions.map(opModel.decisionFrom);
      if (list.length) Object.assign(plan, opModel.decisionFacts(list, str(opp.beslut), plan.objektid), { beslutslista: list });
      if (str(opp.digitaliseringsbeskrivning)) plan.digitaliseringsbeskrivning = str(opp.digitaliseringsbeskrivning);
      const underlag = (Array.isArray(opp.underlag) ? opp.underlag : []).filter(asObject).map((u) => ({ typ: catalogValue(u.underlagstyp), dokument: (Array.isArray(u.underlag) ? u.underlag : []).map(opModel.referenceFrom) }));
      if (underlag.length) plan.underlag = underlag;
      if (references.size) Object.assign(plan, { dokumentreferenser: Array.from(references.values()), dokument: Array.from(references.keys()) });
      return Object.assign(finish(plan, rows), { links, documents: [] });
    }
    /**
     * Rows and plan info from the tables of an ÖP-model GeoPackage: `tables` = [{name, columns, rows}] with the
     * geometry already as GeoJSON text (the SQLite importer decodes GeoPackage binaries); `oversiktsplan` table optional.
     */
    /** The rows of a table as objects keyed by lower-case column name. */
    function recordsOf(table) {
      if (!table) return [];
      const names = table.columns.map((c) => lower(c));
      return table.rows.map((r) => { const o = {}; names.forEach((n, i) => { o[n] = r[i]; }); return o; });
    }
    /** A GeoPackage truth value (0/1, 'true'/'false', 'ja'/'nej') as a boolean, or undefined when empty. */
    const truth = (v) => (v === null || v === undefined || v === '' ? undefined : v === true || v === 1 || /^(1|true|ja|yes)$/i.test(String(v)));
    const UUID = /^\{?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\}?$/i;
    /**
     * An object id as the plan's rows and links keep it: a UUID in lower case without braces (the GeoPackage writes 38 characters,
     * GeoJSON 36), any other id trimmed and otherwise as it is.
     * @param {any} v @returns {string}
     */
    function normId(v) { const s = str(v).trim(); const m = UUID.exec(s); return m ? m[1].toLowerCase() : s; }
    /** The columns that can hold a content object's identity, the model's first; `id` counts only when it is not a number. */
    const ID_COLUMNS = ['objektidentitet', 'objekt_id', 'objektid', 'uuid', 'globalid'];
    /**
     * A content object's identity from its record (keys in lower case): the first identity column with a value, else
     * `<table>:<fid>` by its feature id (fid or OBJECTID), so that a row without objektidentitet can still be chosen and linked.
     * data/plan-delivery reads the same records again for the links and gets the same ids this way.
     * @param {Record<string, any>} record @param {string} table @returns {string}
     */
    function contentId(record, table) {
      const r = record || {};
      for (const c of ID_COLUMNS) { const v = normId(r[c]); if (v) return v; }
      const own = normId(r.id);
      if (own && !/^\d+$/.test(own)) return own;
      const fid = [r.fid, r.objectid, r.id].find((v) => v !== null && v !== undefined && str(v).trim() !== '');
      return fid === undefined ? '' : `${table}:${str(fid).trim()}`;
    }
    /** The geometry suffixes of the GIS database model's layers: the template's English ones and the Swedish ones Boverket's page writes. */
    const OP_SUFFIX = '(polygon|line|point|linje|punkt)';
    /** Whether a table of the GIS database model holds content: a theme with its geometry suffix, or the plan geometry and areas. */
    const isContentTable = (name) => new RegExp(`^innehall_op_.+_${OP_SUFFIX}$`, 'i').test(name) || /^innehall_op_(plangeometri|omrade)$/i.test(name);
    /** The section types of the ÖP catalogue 2.3 (avsnittstyp), and the one whose id the catalogue gives (Ställningstagande). */
    const SECTION_TYPES = ['Beskrivning', 'Framtagandeprocess', 'Kommentar på länsstyrelsens invändning', 'Konsekvens', 'Länsstyrelsens invändning', 'Sammanfattning', 'Ställningstagande', 'Översiktsplanens syfte', 'Övrig information'];
    const SECTION_TYPE_IDS = { '56d85084-b9d9-43c4-8243-1fbd3b6d3205': 'Ställningstagande' };
    /** The ids of a value list (`avsnittstyp_varde_lookup`) → their words: a cell that holds a UUID and the first that holds words. */
    function lookupWords(table) {
      const out = new Map();
      for (const r of recordsOf(table)) {
        const cells = Object.values(r).map((v) => str(v).trim()).filter(Boolean);
        const words = cells.find((c) => !UUID.test(c) && !/^\d+$/.test(c));
        if (!words) continue;
        for (const c of cells) if (UUID.test(c)) out.set(normId(c), words);
        out.set(fold(words), words);
      }
      return out;
    }
    /**
     * A section's type in the catalogue's words: by its id first (the catalogue's, then the GeoPackage's value list), then by its
     * name in any case ("ställningstagande"); a value the app does not know is kept as it is.
     * @param {any} value @param {Map<string, string>} [lookup] @returns {string}
     */
    function sectionType(value, lookup) {
      const s = str(value).trim();
      if (!s) return '';
      const id = normId(s);
      if (SECTION_TYPE_IDS[id]) return SECTION_TYPE_IDS[id];
      const listed = lookup && (lookup.get(id) || lookup.get(fold(s)));
      const words = listed || s;
      return SECTION_TYPES.find((x) => fold(x) === fold(words)) || words;
    }
    /** A field with several values as QGIS writes it, `{"Regional","Lokal"}`, as a list; one value as it is. @param {any} v */
    /** The levels of an object: the app's own list as long as the template's column is still its first (another was chosen in QGIS), else the column. */
    const levelsOf = (r) => { let list = null; try { list = JSON.parse(str(r.sambandsnivaer)); } catch (_err) { /* none */ } return Array.isArray(list) && list.length && str(list[0]) === str(r.sambandsniva_varde) ? list : severalOf(r.sambandsniva_varde); };
    const severalOf = (v) => { const m = /^\{(".*")\}$/.exec(str(v).trim()); if (!m) return v; try { return JSON.parse(`[${m[1]}]`); } catch (_err) { return v; } };
    function fromOpTables(tables, options = {}) {
      const rows = [];
      // A DATETIME column (model 1.0) as the app keeps a day and a time.
      const dayOf = opTemplate.dayIn; const timeOf = opTemplate.timeIn;
      let order = 0;
      const byName = (n) => tables.find((t) => lower(t.name) === n);
      const planRecord = recordsOf(byName('oversiktsplan'))[0];
      const planId = planRecord ? normId(planRecord.objektidentitet) : '';
      // The documents the plan names (dokumentreferens_op has no key of its own; dokumentreferens_id is what the links use).
      const references = recordsOf(byName('dokumentreferens_op')).map(opModel.referenceFromRow);
      const documents = references.map((d) => ({ id: str(d.id), namn: str(d.namn), kortnamn: str(d.kortnamn), lank: str(d.lank), identitet: str(d.identitet) }));
      /** A document by the id a link has; the id itself as its name when no document has it. */
      const docRef = (id) => { const k = str(id).trim(); return k ? references.find((x) => x.id === k) || { id: k, namn: k } : null; };
      // Links (model 0.4): content that touches other content, a riksintresse's documents, and the plan document's sections.
      const touches = new Map();
      for (const r of recordsOf(byName('innehall_op_beror_annat_innehall'))) { const k = normId(r.objektidentitet); if (k) touches.set(k, (touches.get(k) || []).concat(normId(r.beror_objektidentitet))); }
      const extern = new Map();
      for (const r of recordsOf(byName('innehall_op_extern_referens_ri'))) { const k = normId(r.objektidentitet); const d = docRef(r.dokumentreferens_id); if (k && d) extern.set(k, (extern.get(k) || []).concat(d)); }
      const bookmarkRows = recordsOf(byName('avsnittsbokmärke') || byName('avsnittsbokmarke'));
      const bookmarks = new Map(bookmarkRows.map((r) => [str(r.avsnittsbokmarke_id), str(r.avsnittsbokmarke_text || r.avsnittsbokmarke_id)]));
      const headings = new Map(bookmarkRows.map((r) => [str(r.avsnittsbokmarke_id).trim(), str(r.avsnittsbokmarke_text).trim()]));
      const content = [];
      for (const table of tables) if (isContentTable(table.name)) content.push({ table, records: recordsOf(table) });
      const contentIds = new Set();
      // Model 0.3 linked a content object to its sections through dokument_id instead of objektidentitet.
      const byDocumentId = new Map();
      for (const { table, records } of content) {
        for (const r of records) {
          const id = contentId(r, table.name);
          if (id) contentIds.add(id);
          const d = normId(r.dokument_id);
          if (id && d) byDocumentId.set(d, (byDocumentId.get(d) || []).concat(id));
        }
      }
      // A link per bookmark and object; '' is the whole plan (the plan's own id, or no object at all).
      const types = lookupWords(byName('avsnittstyp_varde_lookup'));
      const links = [];
      for (const r of recordsOf(byName('dokumentavsnitt'))) {
        const bokmarke = str(r.avsnittsbokmarke_id).trim();
        if (!bokmarke) continue;
        let targets = [normId(r.objektidentitet)];
        if (!targets[0]) {
          const d = normId(r.dokument_id);
          targets = d && (contentIds.has(d) || d === planId) ? [d] : d && byDocumentId.has(d) ? byDocumentId.get(d) : [''];
        }
        for (const target of targets) {
          const whole = !target || target === planId;
          links.push({ bokmarke, rubrik: headings.get(bokmarke) || '', objektid: whole ? '' : target, known: whole || contentIds.has(target), dokumentreferens: str(r.dokumentreferens_id).trim(), typ: sectionType(r.avsnittstyp_varde, types) });
        }
      }
      const sections = new Map();
      for (const l of links) { const text = bookmarks.get(l.bokmarke) || l.bokmarke; if (l.objektid) sections.set(l.objektid, (sections.get(l.objektid) || []).concat(text)); }
      for (const { table, records } of content) {
        const m = new RegExp(`^innehall_op_(.+?)(?:_${OP_SUFFIX})?$`, 'i').exec(table.name);
        const tema = themeKey(m[1]);
        const gi = table.columns.findIndex((c) => /^(geom|shape|geometri|geometry)$/i.test(c));
        records.forEach((r, i) => {
          const geomText = gi >= 0 ? table.rows[i][gi] : null;
          const geometry = geomText ? opTemplate.single(geo.parseGeometry(geomText)) : null;
          const id = contentId(r, table.name);
          const extras = {
            sambandsniva: levelsOf(r), underErsattning: truth(r.under_ersattning), illustrativaGranser: truth(r.illustrativa_granser), vertikalAvgransning: r.vertikal_avgransning,
            presentationsskala: r.presentationsskala, datumPaborjat: dayOf(r.datum_paborjat), berorAnnatInnehall: touches.get(id), riksintresse: r.objektidentitet_ri, externReferens: extern.get(id) || (r.objektidentitet_ri && r.hamtatdatum ? [{ identitet: str(r.objektidentitet_ri), avser: 'Riksintresse', tidsstampel: timeOf(r.hamtatdatum) }] : undefined), dokument: sections.get(id), versionGiltigFran: timeOf(r.versiongiltigfran), ursprungligRubrik: r.ursprunglig_rubrik, lagesosakerhet: r.lagesosakerhet_m,
          };
          rows.push({
            objektid: id, tema, innehallstyp: str(r.innehallstyp_varde) || (tema === 'omrade' ? 'Område' : tema === 'plangeometri' ? 'Plangeometri' : ''), namn: str(r.namn), precisering: str(r.precisering),
            anvandningsstatus: str(r.anvandningsstatus), kompletterande: str(r.kompletterandeinnehallstyp), utbyggnadsordning: str(r.utbyggnadsordning), planhandelse: str(r.planhandelse_varde), planhandelse_datum: dayOf(r.planhandelse_datum), beslut: str(r.beslut),
            geometrityp: geometry ? geometry.type : '', egenskaper: extrasOf(extras, Object.keys(extras)), lager: table.name, fil: str(options.fileName), farg: catalog.colorOfRecord(r), ordning: order++, geometri: geometryText(geometry, options.crs || table.crs || null),
          });
        });
      }
      let plan = { slag: 'oversiktsplan', objektid: '', namn: '', kommun: '', kommunkod: '', status: '', format: 'oversiktsplan-gpkg', crs: String(options.crs || ((tables || []).find((t) => t && t.crs) || {}).crs || '') };
      const r = planRecord;
      if (r) {
        plan = Object.assign(plan, { objektid: planId, namn: str(r.planens_titel), kommun: str(r.kommunnamn), kommunkod: str(r.kommunkod), status: str(r.planhandelse_varde), datumPlanhandelse: dayOf(r.planhandelse_datum), datumPaborjat: dayOf(r.datum_paborjat) });
        const digital = truth(r.digitalt_ursprung);
        if (digital !== undefined) plan.digitaltUrsprung = digital;
        if (str(r.digitaliseringsbeskrivning)) plan.digitaliseringsbeskrivning = str(r.digitaliseringsbeskrivning);
      }
      // Decisions (model 0.4): beslut_op with its events in beslut_op_handelse; the plan's own decision first.
      const events = new Map();
      for (const e of recordsOf(byName('beslut_op_handelse'))) { const k = normId(e.beslut_op_id); events.set(k, (events.get(k) || []).concat({ handelsetyp: str(e.handelsetyp), datum: dayOf(e.datum) })); }
      const decisionDocs = new Map();
      for (const d of recordsOf(byName('beslut_op_dokumentreferens'))) { const k = normId(d.beslut_op_id || d.beslut_id || d.objektidentitet); const ref = docRef(d.dokumentreferens_id); if (k && ref) decisionDocs.set(k, (decisionDocs.get(k) || []).concat(ref)); }
      const decisions = recordsOf(byName('beslut_op')).map((d) => {
        const id = normId(d.objektidentitet);
        return opModel.compact({ id, organisation: str(d.beslutande_organisation_namn), orgnr: str(d.beslutande_organisation_nummer), instans: str(d.beslutande_instans), diarienummer: str(d.diarienummer), rubrik: str(d.rubrik), versionGiltigFran: timeOf(d.versiongiltigfran), handelse: events.get(id) || [], dokument: decisionDocs.get(id) });
      });
      if (decisions.length) Object.assign(plan, opModel.decisionFacts(decisions, r ? normId(r.beslut) : '', planId), { beslut: decisions.length, beslutslista: decisions });
      // The plan's underlag (planeringsunderlag with their documents).
      const underlagDocs = new Map();
      for (const u of recordsOf(byName('oversiktsplan_underlag_underlag'))) { const k = str(u.underlag_id).trim(); const d = docRef(u.dokumentreferens_id); if (k && d) underlagDocs.set(k, (underlagDocs.get(k) || []).concat(d)); }
      const underlag = recordsOf(byName('oversiktsplan_underlag')).map((u) => ({ typ: str(u.underlagstyp_varde), dokument: underlagDocs.get(str(u.underlag_id).trim()) || [] })).filter((u) => u.typ || u.dokument.length);
      if (underlag.length) plan.underlag = underlag;
      if (references.length) Object.assign(plan, { dokument: references.map(opModel.labelOf).filter(Boolean), dokumentreferenser: references });
      // Besides the plan and its rows: the links between the plan document's bookmarks and the objects, the bookmarks' headings, and the documents named.
      return Object.assign(finish(plan, rows), { links, headings: Object.fromEntries(headings), documents });
    }
    /** True when a GeoPackage's table names follow Boverket's ÖP model. */
    function isOpGeoPackage(tableNames) { return (tableNames || []).some((n) => /^innehall_op_/i.test(String(n))); }

    // ---- common ------------------------------------------------------------------------------------------------
    function finish(plan, rows) {
      for (const r of rows) { delete r._plan; delete r._providers; }
      plan.antal = countByType(rows);
      return { plan, rows };
    }
    function countByType(rows) {
      const out = {};
      for (const r of rows) { const k = r.objekttyp || r.tema || 'annan'; out[k] = (out[k] || 0) + 1; }
      return out;
    }
    /** Fill in catalogue facts (code, category, colour, designation) for detaljplan rows that lack them. */
    async function decorate(rows) {
      let cat = null;
      try { cat = await catalog.load(); } catch (_err) { cat = null; }
      for (const r of rows) {
        const entry = cat && r.katalogreferens ? cat.byId.get(r.katalogreferens) : null;
        if (entry) {
          if (!r.kod) r.kod = entry.kod;
          if (!r.kategori) r.kategori = entry.kategori;
          if (!r.underkategori) r.underkategori = entry.underkategori;
          if (!r.anvandningsform) r.anvandningsform = entry.form;
          if (!r.farg) r.farg = entry.farg;
          if (!r.beteckning) r.beteckning = entry.beteckning.replace(/#/g, '').trim();
          if (r.objekttyp === 'annan' && entry.typ) r.objekttyp = objectType(entry.typ);
        }
        if (VARIABLE_ONE.test(r.beteckning)) r.beteckning = filledDesignation(r.beteckning, r.varde);
        // A use without a known reference: the catalogue row with the same formulation gives designation and colour
        // (plan maps write public-space uses in capitals: GATA, PARK), else the formulation itself for public space.
        if (!entry && cat && r.objekttyp === 'anvandning' && !r.beteckning && r.formulering) {
          const want = lower(r.formulering);
          const byText = cat.rows.find((x) => x.typ === 'anvandning' && catalog.isCurrent(x) && lower(x.formulering) === want && (!r.anvandningsform || lower(x.form) === lower(r.anvandningsform)));
          if (byText) { r.beteckning = byText.beteckning.replace(/#/g, '').trim(); if (!r.farg) r.farg = byText.farg; if (!r.kod) r.kod = byText.kod; if (!r.kategori) r.kategori = byText.kategori; }
          else if (/allmän plats/i.test(r.anvandningsform)) r.beteckning = r.formulering.toUpperCase();
        }
        if (!r.farg && r.objekttyp === 'anvandning') r.farg = colorNameForDesignation(r.beteckning) || (r.formulering ? colorNameForFormulation(r.formulering) : '');
        if (r.farg) r.farg = r.farg.charAt(0).toUpperCase() + r.farg.slice(1);
      }
      return rows;
    }
    const FORMULATION_COLORS = [[/bostäder/i, 'Gul'], [/centrum|handel|kontor/i, 'Brun'], [/vård|skola|räddning/i, 'Röd'], [/tekniska|industri/i, 'Blågrå'], [/park|natur|skydd/i, 'Ljusgrön'], [/gata|väg|torg|parkering/i, 'Ljusgrå'], [/vatten/i, 'Blå'], [/besök|tillfällig/i, 'Orange'], [/odling|friluft/i, 'Grön'], [/verksamheter/i, 'Beige'], [/begravning/i, 'Lila']];
    function colorNameForFormulation(text) { const hit = FORMULATION_COLORS.find(([re]) => re.test(text)); return hit ? hit[1] : ''; }

    /** Rows as dataset row arrays in column order. */
    function toRows(rows, columns) { return rows.map((r) => columns.map((c) => (r[c.name] === undefined || r[c.name] === '' ? null : r[c.name]))); }
    /** What a plan's rows are ordered by in SQL: its drawing order, or the rows' own when the person has taken that column away. @param {string[]} columns the dataset's */
    const orderOf = (columns) => (columns.includes('ordning') ? 'ordning, rowid' : 'rowid');
    /** Row objects from a dataset's rows (arrays) and column names. */
    function fromRows(columns, rows) {
      const names = columns.map((c) => (typeof c === 'string' ? c : c.name));
      return rows.map((r) => {
        const o = {};
        names.forEach((n, i) => { o[n] = r[i] === null || r[i] === undefined ? '' : r[i]; });
        // A plan read before its designations were filled (decorate) shows them as the map does, not as the catalogue's template.
        if (typeof o.beteckning === 'string' && VARIABLE_ONE.test(o.beteckning)) o.beteckning = filledDesignation(o.beteckning, o.varde);
        return o;
      });
    }

    // ---- summaries -------------------------------------------------------------------------------------------
    /** Legend entries of a detaljplan: one per use designation with its colour and formulation. */
    function legend(rows) {
      const seen = new Map();
      for (const r of rows) {
        if (r.objekttyp !== 'anvandning') continue;
        const key = (r.beteckning || r.formulering || '?').trim();
        if (!seen.has(key)) seen.set(key, { beteckning: key, formulering: r.formulering, farg: r.farg, color: fillOf(r), count: 0 });
        seen.get(key).count++;
      }
      return Array.from(seen.values()).sort((a, b) => a.beteckning.localeCompare(b.beteckning, 'sv'));
    }
    /** Provisions grouped by object type, each group sorted by designation; the plan area excluded. */
    function grouped(rows) {
      const groups = [];
      for (const typ of OBJECT_TYPES) {
        if (typ === 'planomrade') continue;
        const list = rows.filter((r) => r.objekttyp === typ).sort((a, b) => (a.beteckning || '').localeCompare(b.beteckning || '', 'sv') || (a.formulering || '').localeCompare(b.formulering || '', 'sv'));
        if (list.length) groups.push({ typ, rows: list });
      }
      return groups;
    }
    /**
     * Planar area in square metres of a WGS 84 geometry, as Mät reckons it (data/measure): in the plan's own system when that is a local zone,
     * else in the local zone nearest the place, where SWEREF 99 TM is up to 1.7 per mille off (G566). @param {any} geometry @param {any} [planCrs]
     */
    function areaM2(geometry, planCrs) { const s = geometry ? measure.shape(geometry, planCrs) : null; return s ? s.area : 0; }
    /**
     * Area per use designation (detaljplan) or per content type (översiktsplan): [{key, label, color, count, area, share}], with
     * `total` on the list: the area the uses cover. A detailed plan's use area with several uses (BD, the same geometry) counts in
     * each of its uses, but once in the total, so that the shares of a plan with combinations may add up to more than 100 %.
     */
    function areasByUse(rows, slag, planCrs) {
      const out = new Map();
      const counted = new Set();
      let total = 0;
      for (const r of rows) {
        const isUse = slag === 'oversiktsplan' ? lower(r.tema) === 'markochvattenanvandning' || (!!r.farg && D.has('data/plan-xplan-fp') && D.require('data/plan-xplan-fp').isUse(r)) : r.objekttyp === 'anvandning';
        if (!isUse || !r.geometri) continue;
        const key = slag === 'oversiktsplan' ? r.innehallstyp || '?' : (r.beteckning || r.formulering || '?');
        const geometry = geo.parseGeometry(r.geometri);
        if (!out.has(key)) out.set(key, { key, label: slag === 'oversiktsplan' ? key : r.formulering || key, color: slag === 'oversiktsplan' ? opFillOf(r) : fillOf(r), count: 0, area: 0 });
        const a = areaM2(geometry, planCrs);
        const e = out.get(key); e.count++; e.area += a;
        const place = slag === 'oversiktsplan' || !geometry ? null : JSON.stringify({ type: geometry.type, coordinates: geometry.coordinates || null });
        if (place && counted.has(place)) continue;
        if (place) counted.add(place);
        total += a;
      }
      const list = Array.from(out.values()).sort((a, b) => b.area - a.area);
      for (const e of list) e.share = total ? e.area / total : 0;
      return Object.assign(list, { total });
    }
    /** Catalogue check of a detaljplan: every provision reference resolved, with its state (ok, ersatt, upphord, okand, saknas). */
    async function checkCatalog(rows) {
      const cat = await catalog.load();
      const out = [];
      for (const r of rows) {
        if (r.objekttyp === 'planomrade') continue;
        if (!r.katalogreferens) { out.push({ row: r, state: 'saknas', entry: null }); continue; }
        const entry = cat.byId.get(r.katalogreferens) || null;
        if (!entry) { out.push({ row: r, state: 'okand', entry: null }); continue; }
        const current = catalog.isCurrent(entry);
        const state = current ? 'ok' : (entry.ersattsAv ? 'ersatt' : 'upphord');
        const match = !entry.formulering || !r.formulering || templateMatches(entry.formulering, r.formulering);
        out.push({ row: r, state, entry, replacements: catalog.successors(cat, entry), formulationMatches: match });
      }
      return { items: out, counts: out.reduce((acc, i) => { acc[i.state] = (acc[i.state] || 0) + 1; return acc; }, {}), release: cat.release };
    }
    /** True when a plan's formulation fits the catalogue's template (placeholders in brackets match anything). */
    function templateMatches(template, text) {
      const re = new RegExp('^' + String(template).trim().split(/\[[^\]]*\]/).map((part) => part.trim().replace(/[.*+?^${}()|\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('.+?') + '$', 'i');
      return re.test(String(text).trim());
    }
    /** The plan's provisions as Markdown (the list on a plan map), grouped by object type. */
    function provisionsMarkdown(plan, rows, labels) {
      const lit = D.require('platform/text').markdownLine;
      const lines = [`# ${lit(plan.namn || plan.beteckning || labels.plan)}`, ''];
      const facts = [plan.beteckning && `${labels.beteckning}: ${lit(plan.beteckning)}`, plan.kommun && `${labels.kommun}: ${lit(plan.kommun)}`, plan.status && `${labels.status}: ${lit(plan.status)}`, plan.datumLagakraft && `${labels.lagakraft}: ${lit(plan.datumLagakraft)}`, labels.tid && plan.genomforandetid && `${labels.tid}: ${lit(plan.genomforandetid)}`].filter(Boolean);
      if (facts.length) lines.push(facts.join(' · '), '');
      if (labels.syfte && plan.syfte) lines.push(`## ${labels.syfte}`, '', lit(plan.syfte), '');
      for (const g of grouped(rows)) {
        lines.push(`## ${labels[g.typ] || lit(g.typ)}`, '');
        // The same provision on several areas is one line that says how many.
        const said = new Map();
        for (const r of g.rows) { const line = `**${lit(r.beteckning) || '–'}** ${lit(r.formulering)}${r.kategori ? ` *(${lit(r.kategori)}${r.underkategori ? ' / ' + lit(r.underkategori) : ''})*` : ''}${labels.motiv && r.etikett ? ` ${labels.motiv}: ${lit(r.etikett)}` : ''}`; said.set(line, (said.get(line) || 0) + 1); }
        for (const [line, n] of said) lines.push(`- ${line}${n > 1 ? ` ×${n}` : ''}`);
        lines.push('');
      }
      return lines.join('\n');
    }

    return { orderOf, shownTemplate, filledDesignation, DP_COLUMNS, OP_COLUMNS, OP_CATEGORIES, OBJECT_TYPES, USE_LETTERS, OP_THEME_COLORS, OP_USE_COLORS, OP_USE_DARK, nordic, detect, detectTable, tableFormat, tablePlan, featureType, objectType, colorNameForDesignation, fillOf, strokeOf, opFillOf, boverketColor, geometryOf, geometryText, crsOf, heightsOf, footprint, filledFormulation, fromNgp, fromReferenceTable, planCount, fromDetaljplan, fromDpTables, isDpGeoPackage, fromOversiktsplanGeoJson, fromOpTables, isOpGeoPackage, isContentTable, normId, contentId, sectionType, lookupWords, SECTION_TYPES, opTheme, decorate, toRows, fromRows, legend, grouped, areaM2, areasByUse, checkCatalog, templateMatches, provisionsMarkdown, themeKey };
  });
})();
