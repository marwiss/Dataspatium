// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Trafikverkets brolista (P-1109): the 19 facts that TRVINFRA-00226 version 7.0, annex 3, asks of every object of a bridge's design
 * model, in one group and in the annex's order. Only the facts' names stand here, none of the document's text. In the model the facts stand in
 * IFC's own places (data/bridge-places, P-1582), and the group is written only in the copy that goes to Trafikverket (`make`). The annex does
 * not name the group: the app's name for it is a stand-in that says where the list comes from, and the person can change it. A model that
 * has such a group already is read with it, and `movesOf` are the facts that can go from it to the places.
 *
 * `read` gives one row an object with its facts, `changesOf` what is filled in as data/bridge-places writes it, `idsOf` the IDS that tries
 * the copy in any program (data/bridge-ids has the one for the places). The names of persons are facts like the others; a list may accept that they are empty (`names`).
 *
 * `problems` says what is filled in and cannot be right (P-1134). The annex gives the facts no form but one: Konstruktionsdel and
 * Konstruktionselement are a code and its plain text. That a date is written year-month-day, that a revision not yet made is a dash with
 * a dash for its date, and that a case number looks like the example in the advice to K129206 are the app's readings.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bridge-list', ['data/datasets', 'data/model', 'data/bridge-places', 'platform/storage/idb'], (datasets, model, places, idb) => {
    const SOURCE = 'TRVINFRA-00226 7.0';
    const GROUP = 'SE-TRVINFRA00226_Bilaga3';
    /** The facts in the annex's order: a date is given as one, and `person` is somebody's name. @type {Array<{name: string, date?: boolean, person?: boolean, code?: boolean}>} */
    const FACTS = [{ name: 'Projektnummer' }, { name: 'Konstruktionsnummer' }, { name: 'Ärendenummer' }, { name: 'Ärendedatum', date: true }, { name: 'Status' }, { name: 'Datum', date: true },
      { name: 'Rev' }, { name: 'Rev-datum', date: true }, { name: 'Brons huvuddel' }, { name: 'Konstruktionsdel', code: true }, { name: 'Konstruktionselement', code: true }, { name: 'BMUK' }, { name: 'MB' }, { name: 'SB' },
      { name: 'Databas' }, { name: 'Leverantör' }, { name: 'Skapad av', person: true }, { name: 'Granskad av', person: true }, { name: 'Godkänd av', person: true }];
    const NAMES = FACTS.map((f) => f.name);
    /** Where the person's name for the group and the choice to accept empty names are kept. */
    const SETTING = 'bridgelist';
    /** What a fact is said of: one value for the whole model, or one for a bridge. The others are each object's. @type {Record<string, 'project'|'bridge'>} */
    const SHARED = { Projektnummer: 'project', Konstruktionsnummer: 'bridge' };
    /** An element that is no object of its own: what cuts another, and what is only thought. */
    const NOT = /^IFC(FEATUREELEMENT\w*|OPENING\w*|VOIDINGFEATURE|VIRTUALELEMENT)$/;
    /** A date as the IDS tries it; what no calendar has, such as 30 February, only `problems` sees. */
    const DATE = '[12][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])';
    const CODE = '[^ ]+ +[^ ].*';
    /** Something written only to have something there. */
    const FILLER = /^([\s\-–—?._*]+|x+|tbd|n\/?a|saknas)$/i;
    const text = (v) => String(v === null || v === undefined ? '' : v).trim();
    const asked = (options) => FACTS.filter((f) => !(options && options.names && f.person)).map((f) => f.name);

    /** The release of data/ids-lint's tables that a file's schema is read with, and IDS's word for it. @param {string} schema */
    const versionOf = (schema) => { const s = text(schema).toUpperCase(); return /^IFC2X/.test(s) ? 'IFC2X3' : /^IFC4X/.test(s) ? 'IFC4X3_ADD2' : 'IFC4'; };
    /**
     * The classes whose elements are objects, in upper case: IfcElement's, which alone have both a place and a tag.
     * @param {Record<string, any>} tables data/ids-lint's @param {string} schema @returns {string[]}
     */
    function classesOf(tables, schema) {
      const release = D.require('data/ids-lint').VERSIONS[versionOf(schema)]; const all = tables[release].entities;
      return Object.keys(all).filter((k) => all[k].a.includes('ObjectPlacement') && all[k].a.includes('Tag') && !NOT.test(k)).sort();
    }

    /**
     * The group of the model's own that has the facts: the property set with the most of their names, five or more; '' without one.
     * The one its facts were moved from, or that bears the annex's name, is it with a single one left: what found no place stands there still (G813).
     * @param {string} id @param {string} [known] the group moved from
     */
    async function groupOf(id, known = '') {
      const e = (await datasets.ensureOpen(id)).engine;
      const r = await e.exec(`select uppsattning, count(distinct namn) as n from _properties where namn in (${NAMES.map((n) => `'${n}'`).join(', ')}) and varde <> '' group by uppsattning having n >= 5 or uppsattning in (?, ?) order by n >= 5 desc, uppsattning = ? desc, n desc, uppsattning limit 1`, [known || GROUP, GROUP, known]);
      return r[0] && r[0].values[0] ? String(r[0].values[0][0]) : '';
    }
    /** The model's file, or the error the person can act on. @param {string} id @returns {Promise<Uint8Array>} */
    async function bytesOf(id) { const own = await model.original(id); if (!own) throw new Error(D.t('model.err.nofile')); return own.bytes; }

    /**
     * The model's objects with their facts, by their STEP id: what IFC's places say, and what only the group says.
     * @param {string} id @param {string} group groupOf's @param {string[]} classes classesOf's
     * @returns {Promise<{writes: boolean, rows: Array<{id: number, name: string, cls: string, storey: string, home: number, facts: Record<string, string>, grouped: string[], own: string[]}>}>} `writes`:
     *   the schema has the places; `home`: the bridge the object stands in; `grouped`: the facts that only the group says; `own`: those that stand in the object's own group
     */
    async function read(id, group, classes) {
      const e = (await datasets.ensureOpen(id)).engine; const all = async (sql, params) => { const r = await e.exec(sql, params); return r[0] ? r[0].values : []; };
      const said = await places.read(await bytesOf(id), classes); const take = new Set(classes); const rows = new Map();
      for (const [k, guid, typ, namn, vaning] of await all("select id, guid, typ, namn, vaning from data where kategori = 'byggdel' order by id")) {
        if (guid && take.has(text(typ).toUpperCase())) rows.set(Number(k), { id: Number(k), name: text(namn), cls: text(typ), storey: text(vaning), home: Number(said.homes[k]) || 0, facts: {}, grouped: [], own: [] });
      }
      // The type's facts first, so that the object's own stand over them.
      if (group) for (const [k, name, value, from] of await all("select id, namn, varde, kalla from _properties where uppsattning = ? order by kalla = 'typ' desc, rowid", [group])) {
        const row = rows.get(Number(k)); const at = NAMES.indexOf(String(name)); if (!row || at < 0 || !text(value)) continue;
        row.facts[NAMES[at]] = text(value); if (from !== 'typ') row.own.push(NAMES[at]);
      }
      for (const row of rows.values()) { const there = said.kinds[said.of[row.id]] || {}; row.grouped = NAMES.filter((n) => row.facts[n] && !there[n]); Object.assign(row.facts, there); }
      return { writes: said.writes, rows: Array.from(rows.values()) };
    }
    /** The facts an object lacks. @param {Record<string, string>} facts @param {{names?: boolean}} [options] names: an empty person's name is accepted */
    const missing = (facts, options) => asked(options).filter((n) => !text(facts[n]));

    const day = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
    /** Whether a text is a day of the calendar, year-month-day. @param {string} v */
    const isDate = (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
    /**
     * What is filled in and cannot be right: `filler` only a sign, `date` no date, `future` a day that has not come, `code` not both a
     * code and its text, `case` not like the example of a case number.
     * @param {Record<string, string>} facts @param {string} [today] @returns {Array<{name: string, code: string}>}
     */
    function problems(facts, today = day()) {
      const out = []; const dash = (v) => /^[-–—]$/.test(v);
      for (const f of FACTS) {
        const v = text(facts[f.name]); if (!v || (f.name === 'Rev' && dash(v)) || (f.name === 'Rev-datum' && dash(v) && dash(text(facts.Rev)))) continue;
        if (f.date) { if (!isDate(v)) out.push({ name: f.name, code: 'date' }); else if (v > today) out.push({ name: f.name, code: 'future' }); } else if (FILLER.test(v)) out.push({ name: f.name, code: 'filler' });
        else if (f.code && !new RegExp(`^(${CODE})$`).test(v)) out.push({ name: f.name, code: 'code' });
        else if (f.name === 'Ärendenummer' && !/^TRVAT \d{4}\/\d+$/.test(v)) out.push({ name: f.name, code: 'case' });
      }
      return out;
    }

    /**
     * What is to be written, equal facts of many objects once. @param {Array<{id: number, facts: Record<string, string>}>} rows @returns {Array<{ids: number[], facts: Record<string, string>}>}
     */
    function changesOf(rows) {
      const by = new Map();
      for (const { id, facts } of rows) { const own = NAMES.filter((n) => n in facts).map((n) => [n, text(facts[n])]); if (!own.length) continue; const key = JSON.stringify(own); const same = by.get(key); if (same) same.ids.push(id); else by.set(key, { ids: [id], facts: Object.fromEntries(own) }); }
      return Array.from(by.values());
    }
    /** What only the group says, as rows for changesOf. @param {Array<{id: number, facts: Record<string, string>, grouped: string[]}>} rows */
    const movesOf = (rows) => rows.filter((r) => r.grouped.length).map((r) => ({ id: r.id, facts: Object.fromEntries(r.grouped.map((n) => [n, r.facts[n]])) }));

    /**
     * The model's file as it goes to Trafikverket: a copy with the facts in the annex's group. The dataset is untouched.
     * @param {string} id @param {{group?: string, bytes?: Uint8Array, classes?: string[]}} [options] bytes: the file to copy, such as one with what is filled in
     */
    async function copyOf(id, options = {}) {
      const said = await idb.getSetting(SETTING, null); const meta = await datasets.get(id);
      const classes = options.classes || classesOf(await D.ensure(['issues'], () => D.require('data/ids-lint')).then((m) => m.tables()), String((meta && meta.model && meta.model.schema) || ''));
      return places.copy(options.bytes || await bytesOf(id), { group: options.group || (said && said.group) || GROUP, names: NAMES, classes });
    }
    /** The file for Exportera and Dela (io/export-kinds). @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function make(id) {
      const got = await copyOf(id); if (!got.objects) throw Object.assign(new Error(D.t('bridgelist.export.none')), { told: true });
      return { blob: await D.require('platform/turns').blob(got.bytes, 'application/x-step'), note: got.whole < got.all ? D.t('bridgelist.export.short', { n: got.all - got.whole, all: got.all }) : '' };
    }

    const patternOf = (name) => { const f = FACTS.find((x) => x.name === name); return f && f.date ? (name === 'Rev-datum' ? `${DATE}|-` : DATE) : f && f.code ? CODE : undefined; };
    /**
     * The IDS file: one specification a fact, on every class of an object in the schema, with the form of the dates and of the codes.
     * @param {any} ids data/bsdd-ids, which writes IDS files
     * @param {{group: string, schema: string, classes: string[], names?: boolean, date?: string}} o @returns {string}
     */
    function idsOf(ids, o) {
      const version = versionOf(o.schema);
      const applies = `<entity><name><xs:restriction base="xs:string">${o.classes.map((c) => `<xs:enumeration value="${c}"/>`).join('')}</xs:restriction></name></entity>`;
      const specs = asked(o).map((name) => ids.specification({ name, identifier: 'B' + String(NAMES.indexOf(name) + 1).padStart(2, '0'), versions: [version], applies, requires: [ids.propertyFacet({ propertySet: o.group, name, pattern: patternOf(name) }, 'required')] }));
      return ids.file({ title: D.t('bridgelist.ids.title'), description: `${SOURCE}, ${D.t('bridgelist.annex')}`, date: o.date, specs });
    }
    return { SOURCE, DATE, GROUP, SETTING, SHARED, FACTS, NAMES, versionOf, classesOf, groupOf, bytesOf, read, missing, problems, changesOf, movesOf, copyOf, make, idsOf };
  });
})();
