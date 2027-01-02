// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The action *Nästa OVK* (P-3354): the day the next ventilation control is due by, for a table of buildings without models, such as a municipality's register or an owner's list. The rule is
 * the card's (data/ventilation-control `judge`), so a control made too late is counted from the day it was due when the table has the one before it. A building with several rows has its
 * answer on the last one. The table is all that is known: when the day has passed the answer is that the table has no later control, never that the building has none.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ventilation-ops', ['data/operations', 'data/types', 'data/datasets'], (ops, types, datasets) => {
    const { q, lit } = ops; const OP = 'ovk_next'; const clean = (v) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim(); const low = (v) => clean(v).toLowerCase();
    const rule = () => D.ensure(['draw'], () => D.require('data/ventilation-control'));
    /** What the cell of a building's kind may say, beside the card's own words: the whole cell, never a word in an address. @type {Record<string, string[]>} */
    const KINDS = {
      small: ['småhus', 'villa', 'radhus', 'enbostadshus', 'tvåbostadshus', 'en- och tvåbostadshus', 'detached house', 'einfamilienhaus'], care: ['skola', 'förskola', 'vårdlokal', 'vård', 'sjukhus', 'fritidshem', 'school', 'preschool', 'hospital', 'schule', 'krankenhaus'],
      other: ['flerbostadshus', 'kontor', 'bostäder', 'hotell', 'butik', 'handel', 'samlingslokal', 'idrottshall', 'garage', 'apartment building', 'office', 'mehrfamilienhaus', 'büro'], farm: ['ekonomibyggnad', 'lantbruk', 'farm building'], industry: ['industri', 'industribyggnad', 'industry', 'industrie'], defence: ['totalförsvar'],
    };
    /** @param {any} v @returns {string} one of the card's buildings, '' when it is none of them */
    function kindOf(v) { const x = low(v); return x ? Object.keys(KINDS).find((k) => k === x || low(D.t('ovk.building.' + k)) === x || KINDS[k].includes(x)) || '' : ''; }
    /** A day there is, '' for the thirtieth of February. @param {any} v */
    const dayOf = (v) => { const x = clean(v).slice(0, 10); const at = new Date(x + 'T00:00:00Z'); return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === x ? x : ''; };
    /** How the building is ventilated, by the letters or the words for them. @param {any} v @returns {string} S, F, FX, FT or FTX, '' when it says none of them or several */
    function systemOf(v) {
      const x = clean(v); const letters = new Set(Array.from(x.matchAll(/(?<![\p{L}\p{N}])(FTX|FT|FX|F|S)(?![\p{L}\p{N}])/gu)).map((m) => m[1])); if (letters.size) return letters.size === 1 ? Array.from(letters)[0] : '';
      if (/^(ftx|ft|fx|f|s)$/i.test(x)) return x.toUpperCase(); const own = ['S', 'F', 'FX', 'FT', 'FTX'].find((k) => low(D.t('ovk.system.' + k)) === low(x)); if (own) return own;
      const back = /återvinn|värmeväx|värmepump|heat recovery|wärmerückgewinnung/i.test(x); if (/självdrag|natural ventilation|natürliche lüftung/i.test(x)) return 'S';
      if (/(?:till- ?och|från- ?och till|supply and) ?(?:frånluft|luft|exhaust)|zu- und abluft/i.test(x)) return back ? 'FTX' : 'FT'; return /frånluft|exhaust|abluft/i.test(x) ? (back ? 'FX' : 'F') : '';
    }
    /**
     * The answer for each row. Pure. @param {Array<{id: any, name: string, system: any, kind: string, day: string}>} rows kind: '' when it is not known; day: YYYY-MM-DD or '' @param {(facts: any, today: string) => any} judge @param {string} today
     * @returns {Array<{id: any, next: string, years: number|null, state: 'past'|'ahead'|'older'|'noday'|'future'|'first'|'exempt'|'kind'|'system'}>}
     */
    function answers(rows, judge, today) {
      const sets = new Map(); rows.forEach((r, i) => { const key = JSON.stringify([low(r.name) || i, low(r.system)]); sets.set(key, (sets.get(key) || []).concat(r)); }); const out = new Map();
      for (const set of sets.values()) {
        const done = set.filter((r) => r.day && r.day <= today).sort((a, b) => a.day.localeCompare(b.day)); const last = done.length ? done[done.length - 1].day : '';
        for (const r of set) {
          const system = systemOf(r.system); const facts = { building: r.kind, system, made: done.map((x) => ({ day: x.day, until: '' })) }; const got = judge(facts, today); const say = (/** @type {any} */ state, more = {}) => out.set(r, Object.assign({ id: r.id, next: '', years: got ? got.years : null, state }, more));
          if (!r.kind) say('kind'); else if (!got) say('system'); else if (got.needed === 'no') say('exempt'); else if (got.needed === 'first') say('first'); else if (r.day > today) say('future'); else if (!r.day) say(last ? 'older' : 'noday'); else if (r.day < last) say('older'); else say(got.overdue ? 'past' : 'ahead', { next: got.next });
        }
      }
      return rows.map((r) => out.get(r));
    }
    /** A column that names the building, one that names what it stands on, and the words that make it something else. */
    const HOUSE = /byggnad|hus|building|house|gebäude|haus/i; const GROUND = /fastighet|property|adress|address|grundstück|anschrift/i; const OTHER = /slag|typ|kind|art(?![a-zåäö])|kategori|category|storlek|area|yta|år(?![a-zåäö])|year|jahr|antal/i;
    /**
     * The column that names the building, when the table has more than one row for some of them: the building's own before the property's or the address. None when the same name stands on
     * several properties, as *Hus A* does, since they are different buildings. @param {string} id @param {Array<{name: string, label?: string, type: string}>} columns @returns {Promise<string>}
     */
    async function buildingOf(id, columns) {
      const named = (/** @type {RegExp} */ re) => columns.filter((c) => c.type !== 'date' && c.type !== 'datetime' && [c.name, c.label || ''].some((x) => re.test(x)) && ![c.name, c.label || ''].some((x) => OTHER.test(x))); const houses = named(HOUSE); const ground = named(GROUND).filter((c) => !houses.includes(c)); const c = houses[0] || ground[0]; if (!c) return '';
      const handle = await datasets.ensureOpen(id); const any = async (/** @type {string} */ having) => { const got = await handle.engine.exec(`select 1 from data where trim(coalesce(${q(c.name)}, '')) <> '' group by lower(trim(${q(c.name)})) having ${having} limit 1`); return !!(got[0] && got[0].values.length); };
      if (!(await any('count(*) > 1'))) return ''; for (const g of houses[0] ? ground : []) if (await any(`count(distinct lower(trim(${q(g.name)}))) > 1`)) return ''; return c.name;
    }
    const DAY = /datum|dag|senast|besikt|ovk|date|last|letzte/i;
    ops.define({
      id: OP, group: 'calc', manualPreview: true,
      params: [{ name: 'last', type: 'column', required: true, kinds: ['date', 'datetime', 'text'], prefer: DAY }, { name: 'system', type: 'column', required: true, kinds: ['text'], prefer: /system|ventilation|typ|lüftung/i }, { name: 'building', type: 'column', optional: true, suggest: buildingOf, hint: 'op.ovk_next.building.hint' },
        { name: 'kind', type: 'select', options: ['other', 'care', 'small'], default: 'other' }, { name: 'kinds', type: 'column', optional: true, kinds: ['text'] }, { name: 'name', type: 'text', required: true, default: D.t('op.ovk_next.column') }],
      async apply(ctx, p) {
        const name = clean(p.name); if (!name) throw new Error(D.t('op.err.name.empty')); for (const c of [p.last, p.system, p.building, p.kinds]) if (c && !ctx.column(c)) throw new Error(D.t('op.err.unknown.column', { name: c }));
        const names = { next: name, years: `${name}_${D.t('op.ovk_next.years')}`, state: `${name}_${D.t('op.ovk_next.state')}` }; for (const n of Object.values(names)) if (ctx.taken(n)) throw new Error(D.t('op.err.column.exists', { name: n }));
        const { judge } = await rule(); const today = D.require('data/control-due').today(); const got = await ctx.engine.exec(`select rowid, ${p.building ? q(p.building) : "''"}, ${q(p.system)}, ${p.kinds ? q(p.kinds) : 'null'}, dm_parse_date(${q(p.last)}, NULL) from data`);
        const rows = (got[0] ? got[0].values : []).map((r) => ({ id: Number(r[0]), name: clean(r[1]), system: r[2], kind: p.kinds ? kindOf(r[3]) : p.kind || 'other', day: dayOf(r[4]) })); const made = answers(rows, judge, today);
        await ctx.engine.execMany(['drop table if exists temp.__dm_ovk', 'create temp table __dm_ovk (rid integer primary key, next, years, state)']);
        for (let i = 0; i < made.length; i += 400) await ctx.engine.run('insert into temp.__dm_ovk values ' + made.slice(i, i + 400).map((x) => `(${x.id}, ${lit(x.next || null)}, ${lit(x.years)}, ${lit(D.t('op.ovk_next.is.' + x.state))})`).join(', '));
        for (const [key, type] of [['next', 'date'], ['years', 'integer'], ['state', 'text']]) await ctx.engine.execMany([`alter table data add column ${q(names[key])} ${types.sqlType(type)}`, `update data set ${q(names[key])} = (select ${key} from temp.__dm_ovk c where c.rid = data.rowid)`]);
        await ctx.engine.execMany(['drop table temp.__dm_ovk']); for (const [key, type] of [['next', 'date'], ['years', 'integer'], ['state', 'text']]) ctx.addColumn({ name: names[key], type, label: names[key] });
        return { rows: made.filter((x) => x.next).length };
      },
      toSQL: (p) => [ops.remark('-- ', D.t('op.ovk_next.code', { column: p.last }))],
      toR: (p) => ops.remark('# ', D.t('op.ovk_next.code', { column: p.last })),
    });
    return { OP, buildingOf, kindOf, systemOf, answers };
  });
})();
