// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where the building stands, when it was built and what it is known by (P-2002), as the model has them: the site's latitude and longitude or the
 * place its map conversion gives, the coordinate system, and per building Pset_BuildingCommon's identity, years, use and storeys and its
 * address (IfcPostalAddress, or IFC 4.3's Pset_Address). Telephone numbers and mail addresses there are never read. `stepsFor` writes what a person
 * fills in, in the same standard sets. A part of the logbook (analysis/logbook-parts).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/logbook-place', ['data/datasets', 'analysis/schedule', 'data/georef', 'data/model-links', 'data/postal-address', 'ui/i18n'], (datasets, schedule, georef, links, postal, i18n) => {
    const t = i18n.t; const COMMON = 'Pset_BuildingCommon';
    /** The building's own fields and the properties they are in. */
    const FIELDS = { ident: 'BuildingID', built: 'YearOfConstruction', refurbished: 'YearOfLastRefurbishment', use: 'OccupancyType', storeys: 'NumberOfStoreys' };
    const text = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''; };
    const number = (v) => { const x = v && typeof v === 'object' && v.t !== undefined ? v.v : v; return typeof x === 'number' && Number.isFinite(x) ? x : null; };
    const refOf = (v) => (v && typeof v === 'object' && typeof v.r === 'number' ? v.r : null);
    /** IFC's degrees, minutes, seconds and millionths of a second as degrees, null without them. @param {any} v */
    function angle(v) {
      const n = Array.isArray(v) ? v.map(number) : []; if (n.length < 3 || n.some((x) => x === null)) return null;
      const [d, m, s, u] = /** @type {number[]} */ (n); return d + m / 60 + s / 3600 + (u || 0) / 3.6e9;
    }
    /**
     * @typedef {{guid: string, name: string, address: string, ident: string, permanent: boolean, built: string, refurbished: string, use: string, storeys: string}} PlaceBuilding
     * @typedef {{old: boolean, site: string, property: string, position: {lat: number, lon: number, by: 'site'|'map'}|null, crs: {name: string, east: number|null, north: number|null}|null, buildings: PlaceBuilding[]}} Place
     */
    /** @param {string} id the model's dataset @returns {Promise<Place>} */
    async function read(id) {
      const { engine } = await datasets.ensureOpen(id); const exec = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const rows = (await exec("select id, upper(typ), attribut from _entities where upper(typ) in ('IFCSITE', 'IFCBUILDING') order by id")).map((r) => ({ id: Number(r[0]), typ: String(r[1]), args: schedule.argsOf(String(r[2] || '')) }));
      const of = (typ) => rows.filter((r) => r.typ === typ); const at = (r) => refOf(r.args[r.typ === 'IFCSITE' ? 13 : 11]);
      // The addresses and the map conversion are not among the rows: they are read from the file.
      const said = await postal.read(id, rows.map(at)); const map = georef.placementOf((await links.headOf(id).catch((err) => { D.log('logbook-place', err); return ''; })) || '');
      const props = new Map();
      for (const [eid, set, name, value] of await exec(`select id, uppsattning, namn, varde from _properties where uppsattning in ('${COMMON}', 'Pset_Address', 'Pset_LandRegistration') and varde is not null and varde <> ''`)) {
        const own = props.get(Number(eid)) || {}; const key = `${set}.${name}`; if (own[key] === undefined) own[key] = String(value).trim(); props.set(Number(eid), own);
      }
      const addressOf = (r) => {
        const p = props.get(r.id) || {}; const get = (k) => p['Pset_Address.' + k] || '';
        return said.get(/** @type {any} */ (at(r))) || [get('AddressLines'), [get('PostalCode'), get('Town')].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      };
      const site = of('IFCSITE')[0] || null; const lat = site ? angle(site.args[9]) : null; const lon = site ? angle(site.args[10]) : null;
      const out = /** @type {Place} */ ({ old: /^IFC2X/i.test(String(((await datasets.get(id)) || {}).model?.schema || '')), site: site ? text(site.args[0]) : '', property: site ? (props.get(site.id) || {})['Pset_LandRegistration.LandID'] || text(site.args[12]) : '',
        position: lat !== null && lon !== null && (lat || lon) ? { lat, lon, by: 'site' } : null, crs: map && map.crs ? { name: map.crs, east: map.eastings, north: map.northings } : null, buildings: [] });
      if (!out.position && out.crs && out.crs.east !== null && out.crs.north !== null && (out.crs.east || out.crs.north)) {
        let spot = null; try { spot = georef.lonLatOf(out.crs.name, out.crs.east, out.crs.north); } catch (_err) { /* a system the app cannot convert */ }
        if (spot && spot.every(Number.isFinite)) out.position = { lat: spot[1], lon: spot[0], by: 'map' };
      }
      const alone = of('IFCBUILDING');
      for (const r of alone) {
        const p = props.get(r.id) || {}; const get = (k) => p[`${COMMON}.${k}`] || '';
        out.buildings.push({ guid: text(r.args[0]), name: [text(r.args[2]), text(r.args[7])].filter((x, i, l) => x && l.indexOf(x) === i).join(', '), address: addressOf(r) || (alone.length === 1 && site ? addressOf(site) : ''), ident: get('BuildingID'), permanent: /^(true|ja|yes|1|t)$/i.test(get('IsPermanentID')),
          built: get('YearOfConstruction'), refurbished: get('YearOfLastRefurbishment'), use: get('OccupancyType'), storeys: get('NumberOfStoreys') });
      }
      return out;
    }
    /** The position in words. @param {Place} x */
    const positionText = (x) => (x.position ? t('logbook.place.at', { lat: i18n.formatNumber(x.position.lat, { maximumFractionDigits: 5 }), lon: i18n.formatNumber(x.position.lon, { maximumFractionDigits: 5 }) }) + (x.position.by === 'map' ? ` (${t('logbook.place.bymap')})` : '') : '');
    const n = (v) => i18n.formatNumber(v, { maximumFractionDigits: 3, useGrouping: false });
    const crsText = (x) => (x.crs ? [x.crs.name, x.crs.east !== null && x.crs.north !== null ? `N ${n(x.crs.north)}, E ${n(x.crs.east)}` : ''].filter(Boolean).join(': ') : '');
    const identText = (b) => (b.ident ? b.ident + (b.permanent ? ` (${t('logbook.place.permanent')})` : '') : '');
    /** One building's facts, in words. @param {PlaceBuilding} b */
    const factsOf = (b) => [['ident', identText(b)], ['built', b.built], ['refurbished', b.refurbished], ['use', b.use], ['storeys', b.storeys], ['address', b.address]].map(([k, v]) => ({ key: k, label: t('logbook.place.' + k), value: v }));
    const col = (key, type = 'text') => ({ name: t(key), type });
    const tables = (/** @type {Place} */ x) => [{ id: 'place', columns: [{ name: 'guid', type: 'text' }, col('logbook.fact.building'), ...Object.keys(FIELDS).concat('address').map((k) => col('logbook.place.' + k)), col('logbook.place.lat', 'number'), col('logbook.place.lon', 'number'), col('logbook.place.crs')],
      rows: x.buildings.map((b) => [b.guid, b.name || null, ...factsOf(b).map((f) => f.value || null), x.position ? Number(x.position.lat.toFixed(6)) : null, x.position ? Number(x.position.lon.toFixed(6)) : null, crsText(x) || null]) }].filter((y) => y.rows.length);
    const text0 = (/** @type {Place} */ x) => {
      const none = t('logbook.none'); const many = x.buildings.length > 1;
      return [{ title: t('logbook.place.title'), lead: '', head: [t('logbook.col.fact'), t('logbook.col.value')], rows: [[t('logbook.place.position'), positionText(x) || none], [t('logbook.place.crs'), crsText(x) || none]]
        .concat(x.buildings.flatMap((b, i) => factsOf(b).filter((f) => many || f.key !== 'address').map((f) => [many ? `${b.name || t('logbook.fact.building') + ' ' + (i + 1)}: ${f.label}` : f.label, f.value || none]))) }];
    };
    function missing(/** @type {Place} */ x) {
      const out = x.position ? [] : [{ code: 'position', n: 1 }];
      for (const [code, key] of [['built', 'built'], ['ident', 'ident']]) { const list = x.buildings.filter((b) => !b[key]); if (list.length) out.push(/** @type {any} */ ({ code, n: list.length, examples: x.buildings.length > 1 ? list.map((b) => b.name).filter(Boolean).slice(0, 5) : [] })); }
      return out;
    }
    /**
     * What a person filled in as steps for Ändringar: only what differs. A year is four digits. @param {Place} x @param {string} guid the building's
     * @param {{property?: string, ident?: string, built?: string, refurbished?: string, use?: string}} v @returns {Array<{tool: string, args: any}>}
     */
    function stepsFor(x, guid, v) {
      const b = x.buildings.find((y) => y.guid === guid); if (!b) return []; const steps = []; const said = (k) => String(v[k] === undefined || v[k] === null ? '' : v[k]).trim();
      for (const k of ['built', 'refurbished']) if (said(k) && !/^\d{4}$/.test(said(k))) throw new Error(t('logbook.place.err.year', { field: t('logbook.place.' + k) }));
      if (said('built') && said('refurbished') && said('refurbished') < said('built')) throw new Error(t('logbook.place.err.order'));
      const properties = ['ident', 'built', 'refurbished', 'use'].filter((k) => said(k) && said(k) !== b[k]).map((k) => ({ name: FIELDS[k], value: said(k) }));
      if (properties.length) steps.push({ tool: 'set_properties', args: { ids: [guid], pset: COMMON, properties } });
      if (x.site && said('property') && said('property') !== x.property) steps.push({ tool: 'set_properties', args: { ids: [x.site], pset: 'Pset_LandRegistration', properties: [{ name: 'LandID', value: said('property') }] } });
      return steps;
    }
    return { id: 'place', FIELDS, angle, read, gather: read, tables, text: text0, missing, positionText, crsText, factsOf, stepsFor };
  });
})();
