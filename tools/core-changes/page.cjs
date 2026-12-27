// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page's part of tools/core-changes/suite.py, run by node with the app's own scripts: a case for each line on stdin.
 *   {path}: how many rows the file has when each is plainly well written, as Python's worker is told (engines/python/row-check); answered at once.
 *   {name, tools, before, after, part}: the tables of the file before, mended by what the wheel tells of the change (data/model-part) in the app's
 *     SQLite engine, against the tables of the file after, both read by the app's IFC reader; then taken back and made again by the rows. What differs is told.
 */
'use strict';
const fs = require('fs'); const zlib = require('zlib'); const path = require('path'); const ROOT = path.join(__dirname, '..', '..'); const at = (p) => path.join(ROOT, p);
const defs = {}; const D = { define: (name, needs, make) => { defs[name] = { needs, make }; }, workers: { functionSource: (f) => `(${f})();` }, t: (k) => k, log: (_a, _b, why) => { told = why; } }; let told = '';
globalThis.Dataspatium = D; const load = (p) => (0, eval)(fs.readFileSync(at(p), 'utf8'));
const get = (name) => { const x = defs[name]; if (!x) throw new Error('no ' + name); if (!x.made) x.made = x.make(...x.needs.map(get)); return x.made; };
/** A file of vendor/, out of the script it is wrapped in (tools/wrap_assets.py). */
const vendor = (p) => { let got; D.assets = { register: (_name, how, text) => { got = how === 'text' ? text : zlib.gunzipSync(Buffer.from(text, 'base64')); } }; load(p); return got; };
const J = JSON.stringify; const TABLES = { data: 'elements', _properties: 'properties', _quantities: 'quantities', _entities: 'entities' };
const FIELDS = { data: ['id', 'guid', 'typ', 'kategori', 'namn', 'beskrivning', 'objekttyp', 'tagg', 'vaning', 'typnamn', 'material', 'klassificering', 'egenskaper', 'mangder'], _properties: ['id', 'uppsattning', 'namn', 'varde', 'tal', 'enhet', 'kalla'], _quantities: ['id', 'uppsattning', 'namn', 'varde', 'slag', 'enhet'], _entities: ['id', 'typ', 'attribut'] };

for (const p of ['src/data/row-sums.js', 'src/data/ifc-names.js', 'src/data/ifc-places.js', 'src/data/ifc-step.js', 'src/engines/sqlite/sqlite-worker.js', 'src/engines/sqlite/sqlite-engine.js', 'src/data/model-whole.js', 'src/data/model-part.js']) load(p);
if (fs.existsSync(at('src/engines/python/row-check.js'))) load('src/engines/python/row-check.js');
/** The IFC reader's worker, asked as the page asks it. */
const out = []; const self = { postMessage: (m) => out.push(m) }; new Function('self', 'postMessage', get('data/row-sums').workerSource() + get('data/ifc-step-worker').source())(self, self.postMessage);
const ask = (m) => { out.length = 0; self.onmessage({ data: m }); const r = out.filter((x) => x.progress === undefined).pop(); if (r.error) throw new Error(r.error); return r; };
const own = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
function tables(bytes) {
  const head = ask({ id: 1, type: 'tables', bytes: own(bytes) }); const t = { elements: [], properties: [], quantities: [], entities: [] };
  for (;;) { const r = ask({ id: 2, type: 'next' }).result; if (r.done) return Object.assign(t, { summary: head.summary }); t[r.table].push(...r.rows); }
}
const WASM = vendor('vendor/sqljs/sql-wasm.wasm.js'); const SQL = { exports: {} }; new Function('module', 'exports', 'require', '__dirname', vendor('vendor/sqljs/sql-wasm.js.js'))(SQL, SQL.exports, require, __dirname);
Object.assign(D.workers, { provider() {}, create({ source }) {
  const w = { onmessage: null, postMessage: (m) => me.onmessage({ data: m }), terminate() {} };
  const me = { postMessage: (m) => w.onmessage({ data: m }), __dataspatium: { ready: Promise.resolve(), get: () => ({ data: WASM }) } }; me.initSqlJs = (o) => SQL.exports(o);
  new Function('self', 'importScripts', source)(me, () => {}); return w;
} });
D.define('data/ifc-step', [], () => ({ changedPart: async (p) => ask(Object.assign({ id: 3, type: 'changedpart' }, p)).result }));
for (const name of ['data/datasets', 'data/dataset-files', 'data/model-size']) D.define(name, [], () => ({})); D.require = () => ({ formatNumber: String });

async function said(e) {
  const o = {}; for (const t of Object.keys(TABLES)) { const [r] = await e.exec(`select ${FIELDS[t].join(', ')} from ${t} order by id, _rowid_`); o[t] = r ? r.values : []; }
  const [f] = await e.exec('select bytes, size from _files'); return Object.assign(o, { file: Buffer.from(f.values[0][0]).toString('latin1'), size: f.values[0][1] });
}
/** The facts without what is nobody's: the order within a count and the time in the header. */
function facts(s) { const o = Object.assign({}, s); const by = (a, b) => b.count - a.count || (a.name < b.name ? -1 : 1); o.types = [...o.types].sort(by); o.elementTypes = [...o.elementTypes].sort(by); delete o.maxId; delete o.timestamp; return o; }
async function mended(c) {
  const was = fs.readFileSync(c.before); const now = fs.readFileSync(c.after); const { SqliteEngine } = get('engines/sqlite'); const e = new SqliteEngine(); await e.start(); await e.open();
  try {
    await e.execMany(['create table data (id integer, ' + FIELDS.data.slice(1).map((x) => x + ' text').join(', ') + ')', 'create table _properties (id integer, uppsattning text, namn text, varde text, tal real, enhet text, kalla text)', 'create table _quantities (id integer, uppsattning text, namn text, varde real, slag text, enhet text)', 'create table _entities (id integer primary key, typ text, attribut text, del_av_typ integer)', 'create table _files (name text, kind text, type text, size integer, bytes blob)', 'create table _meta (key text primary key, value text)']);
    const old = tables(was); for (const [t, k] of Object.entries(TABLES)) if (old[k].length) await e.insertRows(t, FIELDS[t], old[k]);
    await e.insertRows('_files', ['name', 'kind', 'type', 'size', 'bytes'], [['m.ifc', 'original', 'x', was.length, new Uint8Array(was)]]);
    const before = await said(e); await e.watch(); await e.run('savepoint dm_op'); told = ''; const want = tables(now);
    const got = await get('data/model-part').mend(e, JSON.parse(J(old.summary)), Object.assign({}, c.part, { entities: want.summary.entities }), new Uint8Array(now), FIELDS); if (!got) return 'WHOLE ' + told;
    await e.run('release dm_op'); const rows = await e.changes(0); const after = await said(e); const wrong = [];
    for (const [t, k] of Object.entries(TABLES)) {
      const right = want[k].map((x, i) => [x, i]).sort((p, q) => p[0][0] - q[0][0] || p[1] - q[1]).map((x) => J(x[0])); const is = after[t].map(J);
      if (J(is) !== J(right)) wrong.push(`${t} ${is.filter((x) => !right.includes(x))[0]} / ${right.filter((x) => !is.includes(x))[0]}`);
    }
    if (after.file !== now.toString('latin1') || after.size !== now.length) wrong.push('the file');
    const a = facts(got); const b = facts(want.summary); for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (J(a[k]) !== J(b[k])) wrong.push(`facts ${k} ${(J(a[k]) || '').slice(0, 200)} / ${(J(b[k]) || '').slice(0, 200)}`);
    if (got.maxId < want.summary.maxId) wrong.push('maxId');
    await e.patch(rows.back); if (J(await said(e)) !== J(before)) wrong.push('taken back'); await e.patch(rows.forth); if (J(await said(e)) !== J(after)) wrong.push('made again');
    return wrong.join(' | ').slice(0, 900);
  } finally { e.terminate(); }
}
(async () => {
  let ok = 0; let bad = 0; let whole = 0;
  for await (const line of require('readline').createInterface({ input: process.stdin })) {
    const c = JSON.parse(line);
    if (c.path) { const r = get('engines/python/row-check').rowsOf(new Uint8Array(fs.readFileSync(c.path))); process.stdout.write(`${r.plain ? r.rows : -r.rows}\n`); continue; }
    let r; try { r = await mended(c); } catch (err) { r = String(err.stack).slice(0, 500); }
    if (!r) ok++; else if (r.startsWith('WHOLE')) { whole++; console.error('whole', c.name, c.tools.join(), r); } else { bad++; console.error('BAD rows', c.name, c.tools.join(), r); }
    for (const p of [c.before, c.after]) fs.rmSync(p, { force: true });
  }
  if (ok + bad + whole) console.error(`by rows: alike ${ok} bad ${bad} whole ${whole}`);
})();
