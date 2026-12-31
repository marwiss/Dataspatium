// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An approved change of a model written into the dataset's tables row by row (P-3179), instead of all tables read anew from the whole file.
 * The wheel says which elements the change reached and gives what the tables read of them, before and after, as two small files
 * (python/dataspatium.py `_ifc_part`), and where in the IFC file something went or came. Those rows, and no others, change place.
 *
 * Nothing is taken on trust. The rows as they were have to be the ones that stand in the tables, the splices have to give the very file the
 * wheel wrote, and the counts have to add up; when anything does not, nothing is changed and the caller reads the whole file as before.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-part', ['data/ifc-step', 'data/model-whole', 'platform/turns'], (step, modelWhole, turns) => {
    const q = (/** @type {string} */ name) => '"' + String(name).replace(/"/g, '""') + '"';
    const latin = (/** @type {string} */ text) => { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out; };
    const values = async (/** @type {any} */ engine, /** @type {string} */ sql, /** @type {any[]} */ params) => { const [r] = await engine.exec(sql, params); return r ? r.values : []; };
    const line = (/** @type {any[]} */ row) => JSON.stringify(row);
    /** @param {any[][]} rows @returns {Map<number, string[]>} each element's rows, in their order */
    const byId = (rows) => { const out = new Map(); for (const r of rows) { const own = out.get(r[0]); if (own) own.push(line(r)); else out.set(r[0], [line(r)]); } return out; };
    const same = (/** @type {string[]|undefined} */ a, /** @type {string[]|undefined} */ b) => (a || []).join('\n') === (b || []).join('\n');

    /** A list of counts with what came and went; one that is left without any goes. @param {any[]} list @param {Array<[any, number]>} by */
    function counted(list, by) {
      const out = new Map((list || []).map((x) => [x.name, Object.assign({}, x)]));
      for (const [name, n] of by) { const x = out.get(name) || { name, count: 0 }; x.count += n; out.set(name, x); }
      return [...out.values()].filter((x) => x.count > 0);
    }
    /** The facts of the file as it is now. @param {any} was @param {any} facts the worker's word of what changed @param {any} n the counts that the tables give */
    function factsOf(was, facts, n) {
      const inStorey = new Map(facts.storeys); // a part of a road or a bridge is no storey, though elements stand in it
      const by = (/** @type {any} */ a, /** @type {any} */ b) => b.count - a.count; const byName = (/** @type {any} */ a, /** @type {any} */ b) => by(a, b) || a.name.localeCompare(b.name);
      const out = Object.assign({}, was, { timestamp: facts.timestamp, application: facts.application, headerName: facts.headerName, schema: facts.schema }, n, {
        elements: was.elements + facts.sums.elements, rooms: was.rooms + facts.sums.rooms,
        elementTypes: counted(was.elementTypes, facts.types).sort(byName),
        types: counted(was.types, facts.kinds).sort(by), storeys: was.storeys.map((/** @type {any} */ s) => Object.assign({}, s, { count: (Number(s.count) || 0) + (inStorey.get(s.id) || 0) })) });
      const provisions = (Number(was.provisions) || 0) + facts.sums.provisions; if (provisions) out.provisions = provisions; else delete out.provisions;
      return out;
    }

    /**
     * @param {any} engine the dataset's, in the savepoint of the step @param {any} was the facts as they stand @param {any} part the wheel's word (`report.part`), with `entities` the instances of the new file
     * @param {Uint8Array} bytes the new file @param {Record<string, string[]>} fields the columns of each table
     * @returns {Promise<any|null>} the new facts, not yet written, null when it has to be done with the whole file; then what is written here is to be taken back
     */
    async function mend(engine, was, part, bytes, fields) {
      const no = (/** @type {string} */ why) => { D.log('model', 'the tables are made anew from the whole file', why); return null; };
      if (!part || part.whole || !Array.isArray(part.splices) || !part.splices.length) return no((part && part.whole) || 'nothing told');
      if (!was || !Array.isArray(was.types) || !Array.isArray(was.elementTypes) || !Array.isArray(was.storeys) || !['elements', 'rooms', 'rows', 'properties', 'quantities', 'records', 'entities'].every((k) => Number.isInteger(was[k]))) return no('older facts');
      const tables = { elements: 'data', properties: '_properties', quantities: '_quantities' };
      for (const table of Object.values(tables)) if ((await values(engine, `pragma main.table_info(${q(table)})`, [])).map((/** @type {any[]} */ r) => r[1]).join('|') !== fields[table].join('|')) return no('other columns');
      const head = part.splices[0][2]; const told = await step.changedPart({ ids: part.ids, before: part.before, after: part.after, rows: part.rows, kinds: part.kinds, head: head.slice(0, head.lastIndexOf('DATA;')).trimEnd() });
      if (told.whole) return no('parts of a type');
      const ids = JSON.stringify(part.ids); const asked = 'in (select value from json_each(?))'; const statements = /** @type {any[]} */ ([]); const counts = /** @type {any} */ ({});
      /** @type {Record<string, any[][]>} */ const fresh = {};
      for (const [kind, table] of Object.entries(tables)) {
        const cols = fields[table].map(q).join(', '); const there = await values(engine, `select _rowid_, ${cols} from ${q(table)} where id ${asked} order by _rowid_`, [ids]);
        const had = byId(there.map((/** @type {any[]} */ r) => r.slice(1))); const before = byId(told.before[kind]); const after = byId(told.after[kind]);
        if (had.size !== before.size || [...had].some(([id, rows]) => !same(rows, before.get(id)))) return no('other rows in ' + table);
        const changed = part.ids.filter((/** @type {number} */ id) => !same(before.get(id), after.get(id))); const other = new Set(changed); const now = told.after[kind].filter((/** @type {any[]} */ r) => other.has(r[0]));
        counts[kind] = told.after[kind].length - told.before[kind].length; fresh[table] = [];
        if (table !== 'data') { if (changed.length) { statements.push({ sql: `delete from ${q(table)} where id ${asked}`, params: [JSON.stringify(changed)] }); fresh[table] = now; } continue; }
        // An element stands where it stood; a new one comes last, as it does in the order of the ids.
        const at = new Map(there.map((/** @type {any[]} */ r) => [r[1], r[0]])); const gone = changed.filter((/** @type {number} */ id) => at.has(id) && !after.has(id));
        if (at.size !== there.length) return no('an element twice');
        if (gone.length) statements.push({ sql: `delete from data where id ${asked}`, params: [JSON.stringify(gone)] });
        for (const r of now) if (at.has(r[0])) statements.push({ sql: `update data set ${fields.data.map((c) => q(c) + ' = ?').join(', ')} where _rowid_ = ?`, params: r.concat(at.get(r[0])) }); else fresh.data.push(r);
        fresh.data.sort((a, b) => a[0] - b[0]);
        if (fresh.data.length && Number(((await values(engine, 'select max(id) from data', []))[0] || [0])[0]) >= fresh.data[0][0]) return no('a new element among the old');
      }
      const touched = JSON.stringify(part.touched);
      const [[held, marked]] = await values(engine, `select count(*), count(del_av_typ) from _entities where id ${asked}`, [touched]); if (marked) return no('parts of a type');
      const [file] = await values(engine, "select _rowid_ from _files where kind = 'original'", []); if (!file) return no('no file');
      if (!(await engine.mendFile(file[0], part.splices.map((/** @type {[number, number, string]} */ x) => [x[0], x[1], latin(x[2])]), await turns.copy(bytes), true))) return no('the splices give another file');
      await engine.execMany([...statements, { sql: `delete from _entities where id ${asked}`, params: [touched] }]);
      for (const [table, rows] of Object.entries(fresh)) if (rows.length) await engine.insertRows(table, fields[table], rows);
      if (told.entities.length) await engine.insertRows('_entities', fields._entities, told.entities);
      const facts = factsOf(was, told.facts, { rows: was.rows + counts.elements, properties: was.properties + counts.properties, quantities: was.quantities + counts.quantities, records: was.records + told.entities.length - Number(held), entities: Number(part.entities),
        maxId: Array.from(String(part.rows).matchAll(/^#(\d+)/gm)).reduce((most, m) => Math.max(most, Number(m[1])), Number(was.maxId) || 0) });
      try { await modelWhole.checkTables(engine, facts); } catch (err) { return no(String((err && /** @type {any} */ (err).message) || err)); }
      return facts;
    }
    return { mend, factsOf };
  });
})();
