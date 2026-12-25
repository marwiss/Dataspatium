// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a building, or a meter in it, uses each year or month (P-2011, P-2178), in pure IFC: an IfcPerformanceHistory with the standard's Pset_UtilityConsumptionPHistory, whose
 * Electricity, Heat, Water, Fuel and Steam each refer to an IfcIrregularTimeSeries with a value a year or a month. Both are written and
 * read, and read of an IfcRegularTimeSeries too; what is finer belongs with the meter, whose address stands as the source. A month is that of the value's time stamp. Months are
 * never added up to years, as the values may be readings, and a series whose stamps are neither a year nor a month apart is said to be finer; a year or a month without a value stays empty. `readFrom`, `parse` and `steps` are pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/consumption', ['data/step-pick', 'data/datasets', 'analysis/schedule', 'data/model', 'data/ifc-step'], (stepPick, datasets, schedule, model, ifcStep) => {
    const { refsOf, enumOf, plain } = stepPick; const PSET = 'Pset_UtilityConsumptionPHistory'; const HISTORY = 'IFCPERFORMANCEHISTORY'; const clean = (v) => String(v === null || v === undefined ? '' : v).trim(); const say = (key, p) => D.require('ui/i18n').t(key, p);
    /** What is used, and the units the core writes it in. @type {Record<string, string[]>} */ const KINDS = { Electricity: ['kWh', 'GJ'], Heat: ['kWh', 'GJ'], Water: ['m3'], Fuel: ['m3'], Steam: ['kg'] };
    /** As many values as one step takes (model-ops, max_history_years). */ const MOST = 200;
    const PREFIXES = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 100, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3 };
    /**
     * @typedef {{kind: string, unit: string, origin: string, finer: boolean, values: Array<{year: number, value: number}>, months: Array<{month: string, value: number}>}} Series months: as 2025-03; finer: it is neither by the year nor by the month, and none is shown
     * @typedef {{id: number, guid: string, name: string, on: Array<{id: number, guid: string, cls: string, name: string}>, series: Series[], sources: Array<{name: string, identification: string, location: string}>}} History
     */
    const monthOf = (/** @type {string} */ stamp) => { const m = /^(\d{4})-(0[1-9]|1[0-2])(?:-|$)/.exec(stamp); return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : NaN; };
    const monthText = (/** @type {number} */ n) => `${String(Math.floor(n / 12)).padStart(4, '0')}-${String(n % 12 + 1).padStart(2, '0')}`;
    /** The months of a regular series' values: those of its start, a year or a month on for each, when its step is one and its end agrees; else none are known. @param {string} start @param {string} end @param {any} step seconds @param {number} n @returns {number[]} */
    function regular(start, end, step, n) {
      const from = monthOf(start); const to = monthOf(end); const days = Number(step) / 86400; const by = days >= 365 && days <= 366 ? 12 : days >= 28 && days <= 31 ? 1 : 0; const last = from + (n - 1) * by;
      return by && n && to >= last - 1 && to <= last + by ? Array.from({ length: n }, (_x, i) => from + i * by) : [];
    }
    /**
     * The values by the year or the month, as their stamps lie. Months follow each other but for some that are missing, and the first is no further from the series' start than one:
     * else it may stand for the months before it. Two values in a December and the January after it are two months, and so is one value of a series no longer than that.
     * @param {Array<{at: number, value: number}>} list at: the month from year 0 @param {number} start the series' first month @param {number} end its last @param {number} step months between the values, 0 when the stamps alone say it @returns {{finer: boolean, values: Array<{year: number, value: number}>, months: Array<{month: string, value: number}>}}
     */
    function spread(list, start, end, step) {
      const own = list.slice().sort((x, y) => x.at - y.at); const years = own.map((x) => Math.floor(x.at / 12)); const gaps = own.slice(1).map((x, i) => x.at - own[i].at);
      if (step ? step === 12 : new Set(years).size === own.length && gaps.every((n) => n >= 10) && !(own.length === 1 && end - start <= 1)) return { finer: false, values: own.map((x, i) => ({ year: years[i], value: x.value })), months: [] };
      const monthly = gaps.every((n) => n >= 1 && n <= 6) && gaps.filter((n) => n === 1).length * 2 >= gaps.length && own.length > 0 && !(own[0].at - start > 1);
      return { finer: !monthly, values: [], months: monthly ? own.map((x) => ({ month: monthText(x.at), value: x.value })) : [] };
    }
    /** The histories among records [id, class, arguments]. @param {Array<[number, string, any[]]>} records @returns {History[]} */
    function readFrom(records) {
      const byId = new Map(records.map((r) => [r[0], r])); const of = (cls) => records.filter((r) => r[1] === cls); const text = (v) => { const x = plain(v); return x === null ? '' : String(x); }; const one = (v, cls) => { const r = v && v.r ? byId.get(v.r) : null; return r && (!cls || r[1] === cls) ? r : null; };
      const out = new Map(of(HISTORY).map(([id, , a]) => [id, /** @type {History} */ ({ id, guid: text(a[0]), name: text(a[2]), on: [], series: [], sources: [] })]));
      for (const [, , a] of of('IFCRELASSIGNSTOCONTROL')) { const h = out.get(refsOf(a[6])[0]); if (h) for (const id of refsOf(a[4])) { const r = byId.get(id); h.on.push({ id, guid: r ? text(r[2][0]) : '', cls: r ? r[1] : '', name: r ? text(r[2][2]) : '' }); } }
      for (const [, , a] of of('IFCRELASSOCIATESDOCUMENT')) for (const id of refsOf(a[4])) {
        const h = out.get(id); const d = h ? one(a[5]) : null; if (!h || !d) continue; const x = d[2];
        h.sources.push(d[1] === 'IFCDOCUMENTREFERENCE' ? { name: text(x[2]), identification: text(x[1]), location: text(x[0]) } : { name: text(x[1]), identification: text(x[0]), location: text(x[3]) });
      }
      /** What one of a unit is in joules, cubic metres or kilograms, by its size and not by its name, which is another in each program. @returns {{of: string, size: number}|null} */
      const sizeOf = (r, deep = 0) => {
        if (r && r[1] === 'IFCCONVERSIONBASEDUNIT' && deep < 5) { const m = one(r[2][3], 'IFCMEASUREWITHUNIT'); const by = m ? plain(m[2][0]) : null; const own = m ? sizeOf(one(m[2][1]), deep + 1) : null; return own && typeof by === 'number' && by > 0 ? { of: own.of, size: own.size * by } : null; }
        const prefix = r && r[1] === 'IFCSIUNIT' ? enumOf(r[2][2]) : null; const by = prefix ? PREFIXES[prefix] : 1; const name = r && r[1] === 'IFCSIUNIT' ? enumOf(r[2][3]) : null;
        return !by ? null : name === 'JOULE' ? { of: 'J', size: by } : name === 'CUBIC_METRE' && !prefix ? { of: 'm3', size: 1 } : name === 'GRAM' ? { of: 'kg', size: by / 1000 } : null;
      };
      /** A unit's name here and what one of it is in it: energy in kWh, but for GJ. */
      const unitOf = (r) => { const x = sizeOf(r); return !x ? [r && r[1] === 'IFCCONVERSIONBASEDUNIT' ? text(r[2][2]) : '', 1] : x.of !== 'J' ? [x.of, x.size] : Math.abs(x.size / 1e9 - 1) < 1e-6 ? ['GJ', 1] : ['kWh', Math.abs(x.size / 3.6e6 - 1) < 1e-6 ? 1 : x.size / 3.6e6]; };
      for (const [, , a] of of('IFCRELDEFINESBYPROPERTIES')) for (const id of refsOf(a[4])) {
        const h = out.get(id); const set = h ? one(a[5], 'IFCPROPERTYSET') : null; if (!h || !set || text(set[2][2]) !== PSET) continue;
        for (const pid of refsOf(set[2][4])) {
          const p = byId.get(pid); const kind = p ? text(p[2][0]) : ''; const r = p && p[1] === 'IFCPROPERTYREFERENCEVALUE' ? one(p[2][3]) : null; const even = !!r && r[1] === 'IFCREGULARTIMESERIES'; if (!r || (!even && r[1] !== 'IFCIRREGULARTIMESERIES') || !KINDS[kind]) continue;
          const [unit, by] = unitOf(one(r[2][7])); const own = refsOf(r[2][even ? 9 : 8]).map((x) => byId.get(x)); const at = even ? regular(text(r[2][2]), text(r[2][3]), plain(r[2][8]), own.length) : own.map((v) => (v ? monthOf(text(v[2][0])) : NaN)); const list = [];
          own.forEach((v, i) => { const given = v ? v[2][even ? 0 : 1] : null; const value = Array.isArray(given) ? plain(given[0]) : null; if (Number.isFinite(at[i]) && typeof value === 'number') list.push({ at: at[i], value: Number((value * Number(by)).toPrecision(12)) }); });
          h.series.push(Object.assign({ kind, unit: String(unit), origin: enumOf(r[2][5]) || '' }, spread(list, monthOf(text(r[2][2])), monthOf(text(r[2][3])), even && at.length > 1 ? at[1] - at[0] : 0), even && own.length && !at.length ? { finer: true } : {}));
        }
      }
      return Array.from(out.values());
    }
    /** The histories of a model, from its entities: only what a history refers to is read. @param {string} id the model's dataset @returns {Promise<History[]>} */
    async function load(id) {
      const { engine } = await datasets.ensureOpen(id); const exec = async (/** @type {string} */ where) => { const r = await engine.exec(`select id, upper(typ), attribut from _entities where ${where}`); return (r[0] ? r[0].values : []).map((x) => /** @type {[number, string, any[]]} */ ([Number(x[0]), String(x[1]), schedule.argsOf(String(x[2] || ''))])); };
      const own = await exec(`upper(typ) = '${HISTORY}'`); if (!own.length) return [];
      const got = new Map(own.map((r) => [r[0], r])); const about = own.map((r) => `attribut like '%#${r[0]}%'`).join(' or ');
      for (const r of await exec(`upper(typ) in ('IFCRELASSIGNSTOCONTROL', 'IFCRELDEFINESBYPROPERTIES', 'IFCRELASSOCIATESDOCUMENT') and (${about})`)) if (refsOf(r[2]).some((x) => got.has(x))) got.set(r[0], r);
      let file = /** @type {{bytes: Uint8Array}|null} */ (null);
      for (let turn = 0, next = Array.from(got.values()); next.length && turn < 6; turn++) {
        // Not on from the building, the meters or the owner: they are named here, and are not the history's own.
        const ask = Array.from(new Set(next.filter((r) => /^IFC(PERFORMANCEHISTORY|REL|PROPERTY|IRREGULAR|REGULAR|DOCUMENT|CONVERSION|MEASURE)/.test(r[1])).flatMap((r) => refsOf(r[2])))).filter((x) => !got.has(x)); next = [];
        for (let i = 0; i < ask.length; i += 500) next.push(...await exec(`id in (${ask.slice(i, i + 500).join(', ')})`));
        // The table of entities has neither the references of a property nor the series and their values: those are read from the file.
        const there = new Set(next.map((r) => r[0])); const rest = ask.filter((x) => !there.has(x)); if (rest.length && !file) file = await model.original(id);
        if (rest.length && file) for (const [x, cls, args] of await ifcStep.entities(file.bytes, rest)) next.push([Number(x), String(cls).toUpperCase(), schedule.argsOf(String(args || ''))]);
        for (const r of next) got.set(r[0], r);
      }
      return readFrom(Array.from(got.values()));
    }

    /** Lines of a year or a month and a value, as typed or pasted from a sheet; one with nothing after it is taken off. All are years or all are months. @param {string} text @returns {Array<{year?: number, month?: string, value: number|null}>} */
    function parse(text) {
      const out = []; const seen = new Set();
      for (const line of clean(text).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
        const m = /^(\d{4}(?:-(?:0[1-9]|1[0-2]))?)(?:\s*[;:\t]\s*|\s+|$)(.*)$/.exec(line); const raw = m ? m[2].replace(/[\s\u00a0\u202f]/g, '') : ''; const value = raw === '' ? null : /^\d+(?:[.,]\d+)?$/.test(raw) ? Number(raw.replace(',', '.')) : NaN;
        if (!m || Number.isNaN(value) || seen.has(m[1])) throw new Error(say('logbook.consumption.err.line', { line: line.slice(0, 60) })); seen.add(m[1]); out.push(m[1].length > 4 ? { month: m[1], value } : { year: Number(m[1]), value });
      }
      if (!out.length) throw new Error(say('logbook.consumption.err.empty')); if (out.some((x) => x.month) && out.some((x) => x.year)) throw new Error(say('logbook.consumption.err.mixed')); return out;
    }
    /**
     * The steps that write the years or the months, so many values in each. A kind that is there by the year stays so: its months go into a history of their own beside it, and the other way round.
     * What was measured and what was predicted or simulated are series of their own too, so that the one never takes the other's place (P-2421). @param {any} read data/log-events' @param {History[]} histories the model's @param {{id: string|number, guid: string, name: string}} on the building or the meter
     * @param {{kind: string, unit: string, origin?: string, rows: string, source?: string, link?: string}} v
     */
    function steps(read, histories, on, v) {
      if (read.old) throw new Error(say('logbook.event.err.old')); const values = parse(v.rows); const link = clean(v.link); if (link && !/^https?:\/\/\S+$/i.test(link)) throw new Error(say('logbook.form.err.link'));
      const monthly = !!values[0].month; const mine = histories.filter((h) => h.on.some((x) => x.guid === on.guid)); const of = (/** @type {History} */ h) => h.series.find((x) => x.kind === v.kind); const paceOf = (/** @type {Series|undefined} */ x) => (!x ? '' : x.finer ? 'finer' : (x.months || []).length ? 'month' : 'year');
      const origins = ['MEASURED', 'PREDICTED', 'SIMULATED']; const apart = (/** @type {History} */ h) => { const x = of(h); return !!x && origins.includes(v.origin || '') && origins.includes(x.origin) && x.origin !== v.origin; }; const other = mine.some(apart); const fit = mine.filter((h) => !apart(h));
      const had = fit.find((h) => paceOf(of(h)) === (monthly ? 'month' : 'year')) || fit.find((h) => paceOf(of(h)) === 'finer') || fit.find((h) => !of(h) && (!other || h.series.some((x) => x.origin === v.origin))) || null; const series = had ? of(had) : null;
      if (series && series.unit !== v.unit) throw new Error(say('logbook.consumption.err.unit', { unit: series.unit || '?' })); if (series && series.finer) throw new Error(say('logbook.consumption.err.finer')); if (!series && values.every((x) => x.value === null)) throw new Error(say('logbook.consumption.err.empty'));
      if (!clean(v.source) && !link && !(had && had.sources.length)) throw new Error(say('logbook.consumption.err.source'));
      const own = clean(`${say('logbook.consumption.history' + (monthly && mine.length ? '.months' : ''))}${other || v.origin === 'PREDICTED' || v.origin === 'SIMULATED' ? ` (${say('logbook.consumption.origin.' + v.origin).toLowerCase()})` : ''} ${on.name}`).slice(0, 180); let name = had ? had.name : own; for (let n = 2; !had && histories.some((h) => h.name.toLowerCase() === name.toLowerCase()); n++) name = `${own} ${n}`;
      const step = (/** @type {any[]} */ some) => ({ tool: 'set_performance_history', args: { name, consumption: [{ kind: v.kind, unit: v.unit, origin: v.origin || null, values: some }] } }); const [first, ...rest] = Array.from({ length: Math.ceil(values.length / MOST) }, (_x, i) => step(values.slice(i * MOST, (i + 1) * MOST)));
      return [{ tool: first.tool, args: Object.assign(first.args, had ? {} : { ids: [on.guid], life_cycle_phase: 'OPERATION' }, clean(v.source) || link ? { source: { name: clean(v.source) || null, location: link || null } } : {}) }, ...rest];
    }
    return { KINDS, HISTORY, readFrom, load, parse, steps };
  });
})();
