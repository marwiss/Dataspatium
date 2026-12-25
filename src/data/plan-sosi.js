// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One Norwegian reguleringsplan fetched whole from a municipality's own ArcGIS service (P-441), which keeps the plans of the SOSI
 * plan model in layers per level: over, on and under the ground. Every object says its SOSI type itself (`OBJTYPE`), so the answers
 * are sorted by it, whatever the layers are called, and read as the GeoPackage's tables are (data/plan-nordic). The service's own
 * lists of codes give the names. Asked for by plan number, or by a part of the plan's name when that is one plan's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-sosi', ['data/plan-nordic'], (nordic) => {
    /** Queries at the same time, objects per answer and answers per layer. */
    const AT_ONCE = 4; const PAGE = 2000; const PAGES = 5;
    /** Layers with plan numbers that are no adopted plan. */
    const OTHER = /under ?arbeid|dispensasjon|forslag/i;
    /** The fields of the zones and lines whose code says what they are. */
    const WHAT = ['RPFARE', 'RPSIKRING', 'RPINFRASTRUKTUR', 'RPGJENNOMFORING', 'RPDETALJERING', 'RPBANDLEGGING', 'RPSTOY', 'RPANGITTHENSYN', 'RPBESTEMMELSEHJEMMEL', 'RPJURLINJE', 'RPJURPUNKT', 'REGFORM'];
    const COLUMNS = ['lokalid', 'arealformal', 'feltbetegnelse', 'beskrivelse', 'planid', 'plannavn', 'plantype', 'planstatus', 'ikrafttredelsesdato', 'kommunenummer', 'eierform', 'hensynskategori', 'utnyttingstall', 'utnyttingstype', 'regulerthoyde', 'hoydereferansesystem', 'geometry'];
    const text = (v) => (v === null || v === undefined ? '' : String(v).trim());

    /** An answer, or the service's own error. @param {any} data */
    function checked(data) {
      if (data && data.error) throw new Error(text(data.error.message) || text(data.error.code) || 'ArcGIS');
      return data || {};
    }
    /** The layers of a service's description (`/layers`) that hold plan objects, with whether they are the plans' own areas. @param {any} described */
    function layersOf(described) {
      return (described.layers || []).filter((l) => l.type === 'Feature Layer' && !OTHER.test(l.name)).map((l) => ({ id: l.id, fields: new Set((l.fields || []).map((f) => f.name.toUpperCase())) }))
        .filter((l) => l.fields.has('PLANID') && l.fields.has('OBJTYPE')).map((l) => ({ id: l.id, plans: l.fields.has('PLANNAVN') }));
    }
    /** The names of the codes, per field: the layers' own lists and their subtypes' ("1211 - Byggegrense" is Byggegrense). @param {any} described @returns {Map<string, Map<string, string>>} */
    function namesOf(described) {
      const out = new Map();
      const add = (field, domain) => {
        if (!domain || !Array.isArray(domain.codedValues)) return;
        const key = field.toUpperCase(); if (!out.has(key)) out.set(key, new Map());
        for (const c of domain.codedValues) { const code = text(c.code); if (!out.get(key).has(code)) out.get(key).set(code, text(c.name).replace(new RegExp('^' + code.replace(/[^\w]/g, '\\$&') + '\\s*-\\s*'), '')); }
      };
      for (const l of described.layers || []) {
        for (const f of l.fields || []) add(f.name, f.domain);
        for (const s of l.types || l.subtypes || []) for (const [f, d] of Object.entries(s.domains || {})) add(f, d);
      }
      return out;
    }
    /** What finds a plan by its number, and by a part of its name; a letter outside a–z matches any, so that no server's text encoding decides. @param {string} id */
    function whereOf(id) {
      const q = String(id).trim().replace(/'/g, "''");
      return { number: `PLANID='${q}'`, name: `UPPER(PLANNAVN) LIKE '%${q.toUpperCase().replace(/[^A-Z0-9 .,'()/-]/g, '_')}%'` };
    }
    /** The objects as the tables of the SOSI plan model, the plan's area first. @param {any[]} features GeoJSON @param {Map<string, Map<string, string>>} names @param {string} crs */
    function tablesOf(features, names, crs) {
      const tables = new Map(); const seen = new Set();
      for (const f of features) {
        const p = /** @type {Record<string, any>} */ ({}); for (const [k, v] of Object.entries(f.properties || {})) p[k.toUpperCase()] = v;
        const type = text(p.OBJTYPE); const id = text(p.GLOBALID).replace(/[{}]/g, '');
        // A service may show the same objects in two layers, one per law.
        if (!type || (id && seen.has(id))) continue;
        if (id) seen.add(id);
        const name = (field) => { const v = text(p[field]); return v ? (names.get(field) && names.get(field).get(v)) || v : ''; };
        const what = WHAT.find((k) => text(p[k]) && !(k === 'REGFORM' && /form/i.test(type))) || '';
        // 2 is on the ground; the others are said, for a use under or over another.
        const level = text(p.VERTNIV) && text(p.VERTNIV) !== '2' ? name('VERTNIV') : '';
        const day = (v) => (typeof v === 'number' ? !(Math.abs(v) <= 8.64e15) ? '' : new Date(v).toISOString().slice(0, 10) : text(v));
        const until = /^pblmidlbygganlegg/i.test(type) ? (text(p.BESKRIVELSE) || nordic.NO_TEMPORARY) + (day(p.GYLDIGTILDATO) ? ', gyldig til ' + day(p.GYLDIGTILDATO) : '') : '';
        // A lone # stands for an area without a number.
        const own = [p.FELTNAVN, p.HENSYNSONENAVN, p.BESTEMMELSEOMRNAVN, p.BESTEMMELSESOMRNAVN].map(text).find((v) => v && v !== '#') || '';
        const system = text(p.HOYDE_REF);
        if (!tables.has(type)) tables.set(type, { name: type, columns: COLUMNS, rows: [], crs });
        tables.get(type).rows.push([id, text(p.RPAREALFORMAL) || (what === 'REGFORM' ? '' : text(p.REGFORM)), own, [until || text(p.BESKRIVELSE) || (what ? name(what) : ''), level].filter(Boolean).join(', '),
          text(p.PLANID), text(p.PLANNAVN), name('PLANTYPE'), name('PLANSTAT'), day(p.IKRAFT), text(p.KOMM), name('EIERFORM'), what ? text(p[what]) : '', text(p.UTNTALL), name('UTNTYP'), text(p.REGULERTHOYDE), /^NN/i.test(system) ? system : name('HOYDE_REF'),
          f.geometry ? JSON.stringify(f.geometry) : null]);
      }
      return Array.from(tables.values()).sort((a, b) => Number(nordic.plain(b.name) === 'rpomrade') - Number(nordic.plain(a.name) === 'rpomrade'));
    }
    /**
     * Fetch one plan through `getJson(url)` (the caller's HTTP with consent) and read it.
     * @param {string} baseUrl the service (…/MapServer) @param {string} id the plan's number or a part of its name @param {(url: string) => Promise<any>} getJson
     */
    async function fetchPlan(baseUrl, id, getJson) {
      const root = String(baseUrl || '').replace(/\?.*$/, '').replace(/\/+$/, '');
      if (!text(id)) throw new Error(D.t('plan.fetch.none'));
      const described = checked(await getJson(`${root}/layers?f=json`));
      const layers = layersOf(described);
      const query = async (layer, where, more = '') => {
        const out = [];
        for (let page = 0; page < PAGES; page++) {
          const data = checked(await getJson(`${root}/${layer.id}/query?where=${encodeURIComponent(where)}&outFields=*&outSR=4326&geometryPrecision=7&f=geojson&resultOffset=${page * PAGE}&resultRecordCount=${PAGE}${more}`));
          const got = Array.isArray(data.features) ? data.features : [];
          out.push(...got);
          if (!got.length || !(data.exceededTransferLimit || (data.properties && data.properties.exceededTransferLimit))) return out;
        }
        throw new Error(D.t('plan.fetch.sosi.large'));
      };
      const pool = async (list, where, more) => {
        const out = []; let next = 0;
        const work = async () => { while (next < list.length) { const i = next++; out[i] = await query(list[i], where, more); } };
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, work));
        return out.flat();
      };
      const areas = layers.filter((l) => l.plans); const find = whereOf(id);
      let where = find.number;
      let features = await pool(areas, where);
      if (!features.length) {
        const plans = new Map((await pool(areas, find.name, '&returnGeometry=false')).map((f) => [text(f.properties.PLANID), text(f.properties.PLANNAVN)]));
        // One plan has just that name, others have it in theirs.
        const same = Array.from(plans).filter(([, v]) => v.toLowerCase() === text(id).toLowerCase());
        if (same.length === 1) { plans.clear(); plans.set(same[0][0], same[0][1]); }
        if (plans.size > 1) throw new Error(D.t('plan.fetch.sosi.many', { n: plans.size, plans: Array.from(plans).slice(0, 8).map(([k, v]) => `${k} ${v}`).join('; ') + (plans.size > 8 ? ' …' : '') }));
        if (!plans.size) throw new Error(D.t('plan.fetch.none'));
        where = whereOf(Array.from(plans.keys())[0]).number;
        features = await pool(areas, where);
      }
      features = features.concat(await pool(layers.filter((l) => !l.plans), where));
      const names = namesOf(described);
      const wkid = (described.layers || []).map((l) => l.extent && l.extent.spatialReference).filter(Boolean).map((s) => s.latestWkid || s.wkid)[0];
      const codes = new Map([...(names.get('REGFORM') || []), ...await nordic.loadArealformal()]);
      const read = await nordic.readTables('reguleringsplan', tablesOf(features, names, wkid ? 'EPSG:' + wkid : ''), { codes });
      read.plan.format = 'reguleringsplan-arcgis';
      return Object.assign({ format: 'reguleringsplan-arcgis' }, read);
    }
    return { layersOf, namesOf, whereOf, tablesOf, fetchPlan };
  });
})();
