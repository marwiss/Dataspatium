// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Finland's national emission database for construction (CO2data, the Finnish Environment Institute) as a source beside Boverket's
 * climate database (P-1767): the values that decree 1027/2024 on the climate declaration rests on. The app holds none of them: the file
 * says no terms for passing it on (read 2026-12-25), and co2data.fi answers no page but its own, so the person fetches the file
 * (co2data_construction.json) and takes it in here. What is kept in the browser is the part of it the app counts with, with the file's
 * name, version and day. The file's Talo 2000 classes are a licensed system and are left out.
 *
 * The decree counts biogenic and fossil emissions together (6 §), and the release of the biogenic carbon at the end of life (9 §), so
 * the file's "Total" values are used: GWP-total, never added to Boverket's GWP-GHG. The waste on site (A5) is the file's own waste
 * factor less one, times the making and the end of life of the same material; what the site itself emits comes from the file's values
 * per heated net area, as do the transports (A4, C2), the demolition (C1) and the building services with their replacements (A1–A3, B4)
 * of a typical building of the kind. The carbon handprint is not part of the footprint and may not be taken off it (13 §): it is not read.
 * The energy in use has the mean of the 50 years from the year of completion, with straight lines between the file's years, as the file says.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-co2data', ['platform/storage/idb', 'analysis/climate-traits'], (idb, traits) => {
    const BASIS = 'co2data';
    const INDICATOR = 'GWP-total';
    const KEY = 'klimat:co2data';
    const LIBRARY = 'CO2data.fi';
    const YEARS = 50;
    /** A file larger than this is not the database's. */
    const MOST_BYTES = 40 * 1024 * 1024;
    const PAGES = { file: 'https://co2data.fi/rakentaminen/' };
    const finite = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v);
    const text = (/** @type {any} */ v, most = 300) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, most);
    const listOf = (/** @type {any} */ v) => (Array.isArray(v) ? v : v ? [v] : []);
    const day = (/** @type {any} */ v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : '');

    // ---- reading the file --------------------------------------------------------------------------------------------------------
    /** The values of a resource by module, in the file's own words; the climate's property only. @param {any} r @returns {any[]} */
    const valuesOf = (r) => listOf(r.DataItems).filter((x) => /global warming/i.test(text(x.PropertyName))).flatMap((x) => listOf(x.DataValueItems)).filter((v) => v && finite(v.Value));
    /** The part of a file that the app counts with, null when it is another file. @param {any} data */
    function read(data) {
      if (!data || !/^FI$/i.test(text(data.Location)) || !Array.isArray(data.Resources)) return null;
      const materials = []; const areas = []; const energy = []; let left = 0;
      for (const r of data.Resources.slice(0, 20000)) {
        if (!r || typeof r !== 'object') continue;
        const id = text(r.ResourceId, 40); const names = r.Names || {}; const base = { id, name: text(names.SV) || text(r.Name) || text(names.FI), nameEn: text(r.Name), nameFi: text(names.FI) };
        const list = valuesOf(r); const of = (/** @type {string} */ code) => { const hit = list.find((v) => text(v.DataModuleCode).toLowerCase() === code.toLowerCase()); return hit ? hit.Value : null; }; const unit = text(r.InventoryUnit, 20);
        if (!id || !list.length) continue;
        if (r.ResourceType === 'Material') {
          const a1a3 = of('A1-A3 Total'); if (a1a3 === null || !['kg', 'unit'].includes(unit)) { left++; continue; }
          const per = (/** @type {string} */ field) => { const c = listOf(r.Conversions).find((x) => text(x.Field).toLowerCase() === field); return c && finite(c.Value) && c.Value > 0 ? c.Value : null; };
          materials.push(Object.assign(base, { unit, a1a3, c3: of('C3 Total'), c4: of('C4'), waste: finite(r.WasteFactor) && r.WasteFactor >= 1 && r.WasteFactor < 2 ? r.WasteFactor : null, density: per('volume'), areal: per('area'), length: per('length'), each: per('unit'),
            category: text((listOf(r.Categories).find((c) => c.CategorySystem === 'Base') || {}).Title, 80) }));
        } else if (unit === 'm2') areas.push(Object.assign(base, { values: Object.fromEntries([['a1a3', 'A1-A3 Total'], ['a4', 'A4'], ['a5', 'A5'], ['b4', 'B4'], ['c1', 'C1'], ['c2', 'C2']].map(([k, code]) => [k, of(code)]).filter(([, v]) => v !== null)) }));
        else if (unit === 'kWh') {
          const ways = new Map();
          for (const v of list) {
            const net = text(v.NetworkName, 120); const key = net ? 'n' + text(v.NetworkId, 30) + '|' + net : 's' + text(v.ScenarioId, 30); if (!net && !finite(v.ScenarioValue)) continue;
            const g = ways.get(key) || { net, way: text(v.ScenarioName, 80), years: [] }; g.years.push([net ? 0 : v.ScenarioValue, v.Value]); ways.set(key, g);
          }
          for (const [key, g] of ways) energy.push(Object.assign({}, base, { id: `${id}:${key.split('|')[0]}`, net: g.net, way: ways.size > 1 && !g.net ? g.way : '', years: g.years.sort((a, b) => a[0] - b[0]) }));
        } else if (unit === 'l' && of('A5') !== null) energy.push(Object.assign(base, { unit: 'liter', value: of('A5') }));
      }
      return materials.length ? { version: text(data.Version, 40), published: day(data.PublishDate), left, materials, areas, energy } : null;
    }
    /** Take in the file. @param {File[]} files @returns {Promise<{taken: Array<{file: string, n: number}>, unknown: string[]}>} */
    async function take(files) {
      const taken = []; const unknown = []; let got = /** @type {any} */ (null);
      for (const file of files) {
        let one = null;
        try { if (file.size <= MOST_BYTES && /\.json$/i.test(file.name)) one = read(JSON.parse(await file.text())); } catch (err) { D.log('climate-co2data', err); }
        if (!one) { unknown.push(file.name); continue; }
        if (!got || one.published >= got.published) got = Object.assign(one, { file: file.name, taken: new Date().toISOString() });
        taken.push({ file: file.name, n: one.materials.length });
      }
      if (got) await idb.changeSetting(KEY, {}, (was) => Object.assign({}, was, { data: got, use: BASIS }));
      return { taken, unknown };
    }

    // ---- what is kept --------------------------------------------------------------------------------------------------------------
    /** @returns {Promise<{data?: any, use?: string, years?: Record<string, number>}>} */
    async function kept() { return (await idb.getSetting(KEY, null)) || {}; }
    /** The source chosen under Finnish rules: the file once it is taken in, unless the person has said otherwise. @returns {Promise<string>} */
    async function source() { const k = await kept(); return k.use || (k.data ? BASIS : 'boverket'); }
    /** @param {string} use */
    const setSource = (use) => idb.changeSetting(KEY, {}, (was) => Object.assign({}, was, { use: use === BASIS ? BASIS : 'boverket' }));
    /** The year a model's building is taken into use, from which the 50 years of energy run. @param {string} id @param {number|null} year null for this year */
    const setYear = (id, year) => idb.changeSetting(KEY, {}, (was) => { const years = Object.assign({}, (was || {}).years); if (year !== null && Number.isInteger(year) && year >= 2000 && year <= 2100) years[id] = year; else delete years[id]; return Object.assign({}, was, { years }); });
    const forget = () => idb.deleteSetting(KEY);
    /** What a figure read earlier rests on. @param {any} k kept's @param {string} id */
    const mark = (k, id) => [(k.data || {}).taken, (k.years || {})[id]];

    // ---- the database --------------------------------------------------------------------------------------------------------------
    /** What a product is made for, by its Swedish or English name (analysis/climate-traits' words): it is proposed only where the material or its element says so. */
    const MADE = /** @type {Array<[RegExp, string]>} */ ([[/prefabricerade|precast|sandwich|chimney/i, 'element'], [/block/i, 'block'], [/roofing|roof tile|taktegel/i, 'roof'], [/flooring|golv|parquet|carpet|vinyl|linoleum/i, 'floor'], [/pipe|duct|\bwell\b|rör(?!e)|brunn/i, 'pipe'], [/\bdoor\b/i, 'door'], [/\bwindow\b/i, 'window'],
      [/stair/i, 'stair'], [/paint|primer|lacquer|varnish/i, 'coating'], [/crushed|gravel|\bsand\b|loose|blowing|granul|\bash\b|stabilizer/i, 'loose'], [/acoustic/i, 'ceiling'], [/partition wall|facade, balcony/i, 'curtain'], [/exterior|outdoor|facade|wind shield|cladding/i, 'facade'], [/cabinet/i, 'machine'], [/reinforcement|strand|rebar/i, 'rebar'], [/asphalt|paving|curb|geotextile|grass|seedling/i, 'ground'], [/cross[- ]laminated/i, 'clt'], [/glued laminated|glulam/i, 'glulam'], [/\bLVL\b/, 'lvl']]);
    /** Words that the file's own names lack and that models use for the same thing. */
    const ALSO = /** @type {Array<[RegExp, string]>} */ ([[/^ready[- ]mix/i, 'betong concrete betoni'], [/^sawn timber/i, 'träregel träreglar regel reglar virke konstruktionsvirke timber wood trä puu'], [/^CLT/, 'kl-trä clt massivträ'], [/^GLT/, 'glulam limträ'], [/stone wool, low|glass wool insulation, density 20/i, 'mineralull isolering mineral wool insulation'], [/^structural steel/i, 'stål steel teräs'],
      [/roofing tile/i, 'takpannor takpanna betongpannor'], [/^brick/i, 'tegelsten brick tiili'], [/^gypsum plasterboard, interiors/i, 'gips gipsskiva gypsum'], [/^chipboard$/i, 'spånskiva particleboard'], [/plastering/i, 'puts plaster render'], [/^concrete block|aerated concrete block/i, 'lättklinkerblock block'], [/vapor barrier, PE/i, 'ångspärr plastfolie'], [/roofing system|roofing shingle/i, 'takpapp papptak']]);
    const madeOf = (/** @type {any} */ m) => MADE.filter(([re]) => re.test(m.nameEn) || re.test(m.name)).map((x) => x[1]).concat(/HVAC|electrical/i.test(m.category) ? ['machine'] : []);
    /** A value of a year, on the straight line between the years the file has. @param {Array<[number, number]>} years @param {number} y */
    function valueOf(years, y) {
      const i = years.findIndex((x) => x[0] >= y); if (i <= 0) return (years[i] || years[years.length - 1])[1];
      const [a, b] = [years[i - 1], years[i]]; return a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]);
    }
    const thisYear = () => new Date().getFullYear();
    /** The kept part as a database of the form of api/klimatdatabas. Pure. @param {any} k kept's @param {string} [id] the model, for its year @returns {any|null} */
    function make(k, id = '') {
      const data = k && k.data; if (!data) return null; const start = (k.years || {})[id] || thisYear();
      const one = (/** @type {any} */ m) => {
        // All values are per kilogram. A pile is counted by its length and a door by the piece, by the weights the file gives; a tile or a paving stone is not the element, and counts by its mass only.
        const made = madeOf(m); const itself = made.some((x) => ['door', 'window', 'stair', 'machine'].includes(x));
        const per = m.unit === 'unit' ? { unit: 'st', of: 1, each: null } : m.density || m.areal || !(m.length || (m.each && itself)) ? { unit: 'kg', of: 1, each: null } : m.length ? { unit: 'm', of: m.length, each: m.length } : { unit: 'st', of: m.each, each: m.each };
        const v = (/** @type {any} */ x) => (finite(x) ? x * per.of : null); const ready = /ready[- ]mix/i.test(m.nameEn); const spill = m.waste === null ? null : (m.waste - 1) * ((m.a1a3 || 0) + (m.c3 || 0) + (m.c4 || 0));
        return { id: m.id, code: m.id, name: m.name, nameEn: m.nameEn, synonyms: [m.nameFi].concat(ALSO.filter(([re]) => re.test(m.nameEn)).map((x) => x[1])).join(' '), unit: per.unit, density: m.density, areal: m.areal, each: per.each, waste: m.waste, category: m.category, group: '',
          a1a3: { typical: v(m.a1a3), conservative: v(m.a1a3) }, a4: null, a5: v(spill), later: { c3: v(m.c3), c4: v(m.c4), d1: null }, transport: [], lambda: null, ask: false, traits: made, asks: '', grade: ready ? traits.gradeOf(m.nameEn) : '' };
      };
      // Of concretes of one strength class the ordinary one is proposed before those with less climate impact.
      const low = (/** @type {any} */ m) => (/GWP\.\d/.test(m.nameEn) ? 1 : 0); const resources = data.materials.map((/** @type {any} */ m, /** @type {number} */ i) => ({ m, i })).sort((/** @type {any} */ a, /** @type {any} */ b) => low(a.m) - low(b.m) || a.i - b.i).map((/** @type {any} */ x) => one(x.m));
      const standards = data.areas.map((/** @type {any} */ x) => { const v = x.values; const kind = finite(v.b4) || finite(v.a1a3) ? 'services' : finite(v.c1) ? 'c1' : finite(v.a4) ? 'a4' : 'a5'; const ground = /site|earthwork/i.test(x.nameEn);
        return Object.assign({ id: x.id, name: x.name, once: true, ground, kind, one: kind === 'services' ? 'services' : kind === 'a5' && !ground ? 'site' : '' }, v); });
      const rank = (/** @type {any} */ e) => (e.unit ? 2 : e.net ? 1 : 0); const energy = data.energy.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => rank(a) - rank(b)).map((/** @type {any} */ e) => (e.unit ? { id: e.id, name: e.name, nameEn: e.nameEn, unit: e.unit, per: null, value: e.value }
        : { id: e.id, name: [e.net || e.name, e.way ? D.t(/benefit/i.test(e.way) ? 'climate.co2data.way.benefit' : /energy/i.test(e.way) ? 'climate.co2data.way.energy' : 'climate.co2data.way') : ''].filter(Boolean).join(', '), nameEn: e.nameEn, unit: 'kWh', per: null, now: valueOf(e.years, start), value: Array.from({ length: YEARS }, (_x, i) => valueOf(e.years, start + i)).reduce((a, v) => a + v, 0) / YEARS }));
      return { basis: BASIS, indicator: INDICATOR, version: data.version, published: data.published, fetchedAt: data.taken, year: start, left: data.left, resources, energy, standards, files: [{ file: data.file, modified: data.published, taken: data.taken }] };
    }
    /** @param {string} [id] */
    const db = async (id) => make(await kept(), id);
    /** Whose values a figure is counted with, in a few words. @param {any} v */
    const shortText = (v) => D.t('climate.co2data.short', { version: v.version });
    /** @param {any} v db's */
    function sourceText(v) { const i18n = D.require('ui/i18n'); const date = (/** @type {any} */ x) => (x ? i18n.formatDate(x) : D.t('climate.br18.nodate')); return D.t('climate.co2data.source', { version: v.version, date: date(v.published), file: v.files[0].file, taken: date(v.fetchedAt) }); }
    return { BASIS, INDICATOR, KEY, LIBRARY, PAGES, ACCEPT: '.json', read, take, kept, source, setSource, setYear, make, db, mark, shortText, sourceText, forget };
  });
})();
