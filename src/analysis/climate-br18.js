// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Danish values of BR18, annex 2, as a source beside Boverket's climate database (P-1421, B-327): table 7 (materials, GWP-total for
 * A1–A3, C3, C4 and D), table 8.1 (electricity, district heating and gas, kg CO₂e per kWh and year) and table 8.2 (fuels). The app holds
 * none of the values and shares none: the person fetches the authority's own Excel files and takes them in here. The authority's server
 * answers no page but its own (no Access-Control-Allow-Origin, tried 2026-12-24), so the app cannot fetch them. What is kept in the
 * browser are the rows as they stand in the files, with each file's name, the day it was last changed (its edition) and the day it was
 * taken in. `db` makes of them a database of the form of api/klimatdatabas, with `basis` 'br18': analysis/climate, climate-life and
 * climate-declaration keep it apart from Boverket's by that word, as GWP-total is never added to GWP-GHG.
 *
 * Every row of table 7 has a declared unit and a mass per something, and becomes a value per kilogram, square metre, piece or metre. Insulation is
 * declared per square metre with R = 1 m²K/W: its weight is λ·ρ, with λ from the product's class in its name ("kl. 34" is 0.034 W/mK) or
 * from the person; without either it is not counted. The standard values for installations (#S) are kg CO₂e per m² heated area and year,
 * with the replacements already in A1–A3, C3 and C4 (Teknologisk Institut and Sweco, "Oplæg til defaultværdier for installationer").
 * Table 8.1 falls year by year: the energy in use has the mean of the 50 years from the year of completion, the site the first year's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-br18', ['platform/storage/idb', 'analysis/climate-traits'], (idb, traits) => {
    const BASIS = 'br18';
    const INDICATOR = 'GWP-total';
    const KEY = 'klimat:br18';
    const LIBRARY = 'BR18, bilag 2, tabel 7';
    const YEARS = 50;
    /** A file larger than this is no table of the annex. */
    const MOST_BYTES = 20 * 1024 * 1024;
    const PLACE = 'https://www.bygningsreglementet.dk/bilag/b2/bilag_2/';
    const PAGES = { t7: PLACE + 'tabel_7/', t8: PLACE + 'tabel_8/' };
    const TABLES = ['t7', 't81', 't82'];
    const finite = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v);
    const text = (/** @type {any} */ v, most = 300) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, most);
    /** A cell as a number, null when it holds none. @param {any} v @returns {number|null} */
    function num(v) { if (finite(v)) return v; const s = text(v).replace(/\s/g, '').replace(',', '.'); return /^[-−]?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? Number(s.replace('−', '-')) : null; }

    // ---- reading the files -------------------------------------------------------------------------------------------------------
    /** The columns of table 7 by their headings. */
    const HEADS = { id: /^sorterings\s*id/i, type: /^data\s*type/i, en: /^navn\s*de/i, name: /^navn\s*dk/i, a1a3: /modul\s*a1/i, c3: /modul\s*c3/i, c4: /modul\s*c4/i, d1: /modul\s*d/i, fu: /^deklareret\s*faktor/i, unit: /^deklareret\s*enhed/i, mass: /^masse\s*faktor/i, massUnit: /^masse\s*enhed/i };
    /** Table 7's rows, or null when these are not table 7. @param {any[][]} rows */
    function table7(rows) {
      const at = rows.slice(0, 20).findIndex((r) => r.some((c) => HEADS.id.test(text(c)))); if (at < 0) return null;
      const col = Object.fromEntries(Object.entries(HEADS).map(([k, re]) => [k, rows[at].findIndex((c) => re.test(text(c)))]));
      if (Object.values(col).some((i) => i < 0)) return null;
      const out = [];
      for (const r of rows.slice(at + 1)) {
        const id = text(r[col.id], 20); if (!/^#?[A-ZÆØÅ]\d+/i.test(id)) continue;
        out.push({ id, type: text(r[col.type], 60), en: text(r[col.en]).replace(/^-$/, ''), name: text(r[col.name]), a1a3: num(r[col.a1a3]), c3: num(r[col.c3]), c4: num(r[col.c4]), d1: num(r[col.d1]), fu: num(r[col.fu]), unit: text(r[col.unit], 40), mass: num(r[col.mass]), massUnit: text(r[col.massUnit], 40) });
      }
      return out.length ? out : null;
    }
    /** Table 8.1: a list of energy sources with a value per year. @param {any[][]} rows */
    function table81(rows) {
      const at = rows.slice(0, 20).findIndex((r) => /^energiforsyning/i.test(text(r[0]))); if (at < 0) return null;
      const list = rows[at].map((c, i) => ({ i, name: text(c, 60), years: /** @type {Array<[number, number]>} */ ([]) })).filter((x) => x.i > 0 && x.name);
      const units = rows.slice(at + 1).find((r) => /^enhed/i.test(text(r[0]))) || [];
      for (const r of rows.slice(at + 1)) { const y = /^(20\d\d)\b/.exec(text(r[0])); if (y) for (const x of list) { const v = num(r[x.i]); if (v !== null) x.years.push([Number(y[1]), v]); } }
      const got = list.filter((x) => x.years.length && /\/\s*kWh$/i.test(text(units[x.i]))).map((x) => ({ name: x.name, years: x.years.sort((a, b) => a[0] - b[0]) }));
      return got.length ? got : null;
    }
    /** Table 8.2: a fuel's value per kilogram and per litre. @param {any[][]} rows */
    function table82(rows) {
      const at = rows.slice(0, 20).findIndex((r) => /^kilde/i.test(text(r[0])) && r.some((c) => /^gwp/i.test(text(c)))); if (at < 0) return null;
      const out = [];
      for (const r of rows.slice(at + 1)) {
        const name = text(r[0], 80); if (!name) continue;
        for (let i = 1; i < r.length - 1; i++) { const v = /^gwp/i.test(text(rows[at][i])) ? num(r[i]) : null; const u = /CO2e?\s*\/\s*(kg|lit(?:er|re)|l)$/i.exec(text(r[i + 1])); if (v !== null && u) out.push({ name, unit: /^kg$/i.test(u[1]) ? 'kg' : 'liter', value: v }); }
      }
      return out.length ? out : null;
    }
    /** The table a sheet holds. @param {any[][]} rows @returns {{table: string, rows: any[]}|null} */
    function recognise(rows) {
      for (const [table, read] of /** @type {Array<[string, (rows: any[][]) => any[]|null]>} */ ([['t7', table7], ['t81', table81], ['t82', table82]])) { const got = read(rows); if (got) return { table, rows: got }; }
      return null;
    }
    /**
     * Take in the authority's files: each table found replaces the one kept, with the file's name, its last change and today.
     * @param {File[]} files @returns {Promise<{taken: Array<{table: string, file: string, n: number}>, unknown: string[]}>}
     */
    async function take(files) {
      const excel = await D.ensure(['import'], () => D.require('io/importers/excel')); const now = new Date().toISOString();
      const taken = []; const unknown = []; const got = /** @type {Record<string, any>} */ ({});
      for (const file of files) {
        let some = false;
        try {
          if (file.size > MOST_BYTES || !/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) throw new Error('not a table of the annex');
          const modified = await excel.modified(file);
          for (const sheet of (await excel.preview(file, { header: false, previewRows: 1 })).sheets) {
            const found = recognise((await excel.parse(file, { sheet, header: false })).rows); if (!found) continue;
            got[found.table] = { file: file.name, modified, taken: now, rows: found.rows }; some = true;
            taken.push({ table: found.table, file: file.name, n: found.rows.length });
          }
        } catch (err) { D.log('climate-br18', err); }
        if (!some) unknown.push(file.name);
      }
      if (taken.length) await idb.changeSetting(KEY, {}, (was) => Object.assign({}, was, { files: Object.assign({}, (was || {}).files, got), use: BASIS }));
      return { taken, unknown };
    }

    // ---- what is kept, and which source counts --------------------------------------------------------------------------------------
    /** @returns {Promise<{files?: Record<string, any>, use?: string, years?: Record<string, number>, lambda?: Record<string, number>}>} */
    async function kept() { return (await idb.getSetting(KEY, null)) || {}; }
    /** The source chosen in a workspace under Danish rules: the files once they are taken in, unless the person has said otherwise. @returns {Promise<string>} 'br18' or 'boverket' */
    async function source() { const k = await kept(); return k.use || (k.files && k.files.t7 ? BASIS : 'boverket'); }
    /** The database that counts here: '' for Boverket's, 'br18' where Danish rules hold and the Danish values are chosen. @returns {Promise<string>} */
    async function basis() { return D.require('data/ruleset-choice').ruledBy('climate', 'DK') && (await source()) === BASIS ? BASIS : ''; }
    /**
     * The database that counts for a model, the same in every view that shows a climate figure (P-2213): one house never has two figures
     * without a word of why. @param {string} id @returns {Promise<{basis: string, db: any|null, missing: string}>} `missing` the board's word for none
     */
    async function current(id) { const b = await basis(); const v = b ? await db(id) : await D.require('api/klimatdatabas').cached(); return { basis: b, db: v || null, missing: v ? '' : b ? 'climatebr18' : 'climate' }; }
    /** What a figure read earlier rests on, small enough to compare: the database, its files, the year and the choices. @param {string} id */
    async function stamp(id) { const [b, k] = await Promise.all([basis(), kept()]); return JSON.stringify([b, b ? [Object.values(k.files || {}).map((x) => x.taken), k.lambda, (k.years || {})[id]] : 0, await D.require('analysis/climate-kept').of(id)]); }
    /** Whose values a figure is counted with, and in which indicator, in a few words. @param {any} v a database */
    const shortText = (v) => (is(v) ? D.t('climate.br18.short', { edition: v.version }) : D.t('climate.db.short', { version: v.version }));
    /** @param {string} use */
    const setSource = (use) => idb.changeSetting(KEY, {}, (was) => Object.assign({}, was, { use: use === BASIS ? BASIS : 'boverket' }));
    const thisYear = () => new Date().getFullYear();
    /** The year a model's building is completed: table 8.1's first. @param {string} id @param {number|null} year null for this year */
    const setYear = (id, year) => idb.changeSetting(KEY, {}, (was) => { const years = Object.assign({}, (was || {}).years); if (year !== null && Number.isInteger(year) && year >= 2000 && year <= 2100) years[id] = year; else delete years[id]; return Object.assign({}, was, { years }); });
    /** An insulation's λ in W/mK, for a row whose name has no class. @param {string} resource @param {number|null} value */
    const setLambda = (resource, value) => idb.changeSetting(KEY, {}, (was) => { const lambda = Object.assign({}, (was || {}).lambda); if (lambdaOk(value)) lambda[resource] = value; else delete lambda[resource]; return Object.assign({}, was, { lambda }); });
    const lambdaOk = (/** @type {any} */ v) => finite(v) && v >= 0.005 && v <= 1;
    const forget = () => idb.deleteSetting(KEY);

    // ---- the database --------------------------------------------------------------------------------------------------------------
    /** The words other languages have for what a Danish name says, so that a material's name can propose a row. */
    const WORDS = /** @type {Array<[RegExp, string]>} */ ([[/letbeton|porebeton/i, 'lättbetong lightweight concrete'], [/beton/i, 'betong concrete'], [/tegl|mursten/i, 'tegel brick'], [/krydslamineret|\bCLT\b/i, 'kl-trä korslimmat massivträ'], [/limtræ/i, 'limträ glulam'], [/træ/i, 'trä timber wood'], [/krydsfiner/i, 'plywood'], [/spånplade/i, 'spånskiva chipboard'],
      [/mineraluld|stenuld|glasuld/i, 'mineralull stenull isolering insulation mineral wool'], [/isolering/i, 'isolering insulation'], [/\b(EPS|XPS)\b/i, 'cellplast polystyrene'], [/gips/i, 'gips gipsskiva gypsum plasterboard'], [/stål/i, 'stål steel'], [/armering/i, 'armering reinforcement'], [/vindue/i, 'fönster window'], [/dør/i, 'dörr door'], [/rude|glas(?!uld)/i, 'glas glass'],
      [/maling/i, 'färg målning paint'], [/kobber/i, 'koppar copper'], [/zink/i, 'zink zinc'], [/tagpap|bitumen/i, 'takpapp bitumen felt'], [/puds/i, 'puts plaster render'], [/mørtel/i, 'bruk mortar'], [/keramikflise|(?<!let)klinke/i, 'klinker kakel tile'], [/grus/i, 'grus gravel'], [/skærver/i, 'makadam'], [/skifer/i, 'skiffer slate'], [/kork/i, 'kork cork'], [/hamp/i, 'hampa hemp'],
      [/tagsten/i, 'takpanna takpannor taktegel tile'], [/undertag/i, 'underlagstak underlagspapp'], [/dampspærre/i, 'ångspärr ångbroms vapour barrier'], [/vindspærre/i, 'vindskydd utegips'], [/huldæk/i, 'håldäck hålbjälklag hollow'], [/gulv(?!varme)/i, 'golv floor'], [/^trægulv/i, 'trägolv'], [/konstruktionstræ/i, 'träreglar träregel reglar regel virke studs'], [/tagsten, beton/i, 'betongpannor betongtakpannor'], [/tagsten, tegl/i, 'tegelpannor tegeltakpannor lertegel'], [/parket/i, 'parkett parquet'], [/trappe/i, 'trappa stair'],
      [/(?<!\p{L})rør|\p{L}rør(?!\p{L})/iu, 'rör pipe'], [/kanaler/i, 'ventilationskanal duct'], [/papiruld/i, 'cellulosa cellulose'], [/træfiber/i, 'träfiber fibre'], [/fa[cç]ade/i, 'fasad'], [/tagrende/i, 'hängränna gutter']]);
    /** λ from the class in a product's name: "kl. 34" is 0.034 W/mK; a span ("kl. 33-35") is none. @param {string} name @returns {number|null} */
    function lambdaIn(name) { const m = /\bkl(?:asse|\.)?\s*(\d{2})(?!\s*[-–\d])/i.exec(name); const v = m ? Number(m[1]) / 1000 : null; return lambdaOk(v) ? v : null; }
    /**
     * A row's values per kilogram, square metre, piece ('st') or metre ('m'), or null when its units say none of them; `each` is a piece's or a metre's weight. `unit` 'R1' is insulation without a λ: it can be
     * chosen, and is not counted until the person has given one.
     * @param {any} r table7's row @param {Record<string, number>} [lambda] the person's, by id
     */
    function normal(r, lambda = {}) {
      if (!finite(r.a1a3) || !(r.fu > 0) || !r.unit) return null;
      const u = r.unit.toLowerCase().replace(/\s+/g, ' '); const per = r.massUnit.toLowerCase().replace(/\s+/g, '').replace(/\.$/, ''); const m = r.mass > 0 ? r.mass : null;
      const density = m === null ? null : per === 'kg/m³' || per === 'kg/m3' ? m : /^(g\/cm|kg\/dm|ton\/m|t\/m)[³3]$/.test(per) ? m * 1000 : /^kg\/m[²2]\/mm$/.test(per) ? m * 1000 : null;
      const areal = m !== null && /^kg\/m[²2]$/.test(per) ? m : null;
      const out = (unit, share, more = {}) => { const v = (x) => (finite(x) ? x * share / r.fu : null); return Object.assign({ unit, density, areal, a1a3: v(r.a1a3), later: { c3: v(r.c3), c4: v(r.c4), d1: v(r.d1) } }, more); };
      if (/^m[²2] with r ?= ?1\b/.test(u)) {
        if (!density) return null; const own = lambda[r.id]; const named = lambdaIn(r.name); const l = named || (lambdaOk(own) ? own : null);
        return l === null ? out('R1', 1, { ask: true }) : out('kg', 1 / (l * density), { lambda: l, ask: named === null });
      }
      if (u === 'kg') return out('kg', 1);
      if (u === 'ton' || u === 't') return out('kg', 1 / 1000);
      if (u === 'm²' || u === 'm2') return out('m²', 1);
      if (u === 'm³' || u === 'm3') return density ? out('kg', 1 / density) : null;
      // A piece or a metre is counted as such (P-2214); its weight, where the row has it, is for the transport.
      if (/^stk/.test(u)) return out('st', 1, { each: per === 'kg/stk' ? m : null });
      if (/^m(?=$|\s*\()/.test(u)) return out('m', 1, { each: per === 'kg/m' ? m : null });
      return null;
    }
    /** Table 8.1's value of a year: the last one before it, or the first. @param {Array<[number, number]>} years @param {number} y */
    const valueOf = (years, y) => (years.filter((x) => x[0] <= y).pop() || years[0])[1];
    /** The files as a database. Pure. @param {any} k kept's @param {string} [id] the model, for its year @returns {any|null} null when nothing is taken in */
    function make(k, id = '') {
      const files = (k && k.files) || {}; const have = TABLES.filter((x) => files[x]); if (!have.length) return null;
      const start = ((k.years || {})[id]) || thisYear(); const resources = []; const standards = []; const seen = new Map(); let left = 0;
      for (const r of (files.t7 && files.t7.rows) || []) {
        if (/^#?S/i.test(r.id)) { if (finite(r.a1a3)) standards.push({ id: r.id, name: r.name, a1a3: r.a1a3, c3: r.c3, c4: r.c4, d1: r.d1 }); continue; }
        const v = normal(r, k.lambda); if (!v) { left++; continue; }
        // An id can stand on two rows; the second is kept apart by its number.
        const n = (seen.get(r.id) || 0) + 1; seen.set(r.id, n);
        resources.push({ id: n > 1 ? `${r.id}/${n}` : r.id, code: r.id, name: r.name || r.en, nameEn: r.en, synonyms: WORDS.filter(([re]) => re.test(r.name)).map((x) => x[1]).join(' '), unit: v.unit, density: v.density, areal: v.areal, waste: null, category: r.type, group: '',
          a1a3: { typical: v.a1a3, conservative: v.a1a3 }, a4: null, a5: null, later: v.later, transport: [], lambda: v.lambda || null, ask: !!v.ask, each: v.each || null, traits: traits.of(r.name || r.en), asks: v.unit === 'st' ? traits.perOf(r.name) : '', grade: /beton/i.test(r.name) ? traits.gradeOf(r.name) : '' });
      }
      const energy = ((files.t81 && files.t81.rows) || []).map((x) => ({ id: `br18:${x.name}`, name: x.name, nameEn: '', unit: 'kWh', per: null, now: valueOf(x.years, start), value: Array.from({ length: YEARS }, (_x, i) => valueOf(x.years, start + i)).reduce((a, v) => a + v, 0) / YEARS }))
        .concat(((files.t82 && files.t82.rows) || []).map((x) => ({ id: `br18:${x.name}:${x.unit}`, name: `${x.name} (${x.unit})`, nameEn: '', unit: x.unit, per: null, value: x.value })));
      const day = (/** @type {any} */ v) => String(v || '').slice(0, 10); const first = files.t7 || files[have[0]];
      return { basis: BASIS, indicator: INDICATOR, version: day(first.modified) || first.file, published: day(first.modified), fetchedAt: first.taken, year: start, left, resources, energy, standards,
        files: have.map((table) => ({ table, file: files[table].file, modified: day(files[table].modified), taken: files[table].taken })) };
    }
    /** The database of the files taken in, for a model. @param {string} [id] */
    const db = async (id) => make(await kept(), id);
    const is = (/** @type {any} */ v) => !!v && v.basis === BASIS;
    /** The files, their editions and the day they were taken in. @param {any} v db's */
    function sourceText(v) {
      const i18n = D.require('ui/i18n'); const date = (/** @type {any} */ x) => (x ? i18n.formatDate(x) : D.t('climate.br18.nodate'));
      return D.t('climate.br18.source', { list: v.files.map((/** @type {any} */ x) => D.t('climate.br18.file', { table: D.t('climate.br18.table.' + x.table), file: x.file, edition: date(x.modified), taken: date(x.taken) })).join('; ') });
    }
    return { BASIS, INDICATOR, KEY, LIBRARY, PAGES, TABLES, recognise, take, kept, source, setSource, setYear, setLambda, lambdaOk, lambdaIn, normal, make, db, basis, current, stamp, is, shortText, sourceText, forget };
  });
})();
