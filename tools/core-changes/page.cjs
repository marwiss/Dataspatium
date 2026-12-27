// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page's part of tools/core-changes/suite.py, run by node with the app's own scripts: a case for each line on stdin.
 *   {path}: how many rows the file has when each is plainly well written, as Python's worker is told (engines/python/row-check); answered at once.
 *   {name, tools, before, after, shape}: what the 3D view draws of the change, the meshes before with those of the small file that the wheel gives laid on
 *     them (viz/model-joined, engines/ifc), against the meshes of the whole file after: every element's triangles, colours, box, area and volume (P-3178).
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
/** The engine's worker, asked as the page asks it, and viz/model-draw's index of what it answers; made when first asked. */
let engine = null;
async function drawn(bytes, more = {}) {
  if (!engine) {
    for (const p of ['src/platform/turns.js', 'src/platform/worker-parts.js', 'src/analysis/clash-core.js', 'src/analysis/clash-remedy-core.js', 'src/analysis/shape-compare.js', ...fs.readdirSync(at('src/engines/ifc')).map((x) => 'src/engines/ifc/' + x), 'src/viz/model-joined.js', 'src/viz/model-draw.js']) if (p.endsWith('.js')) load(p);
    D.define('platform/storage/idb', [], () => ({ getSetting: async (_k, v) => v })); globalThis.window = globalThis;
    const other = { subscribe() {}, onGone() {} }; for (const need of defs['viz/model-draw'].needs) if (!defs[need] || need === 'data/datasets') D.define(need, [], () => other);
    const lite = vendor('vendor/ifc-lite/ifc-lite.js.js').toString(); const wasm = vendor('vendor/ifc-lite/ifc-lite_bg.wasm.js'); const was = D.workers.create;
    D.assets = { load: async () => own(wasm), loadText: async () => lite };
    D.workers.create = (o) => { if (o.namespace !== 'ifc-lite') return was(o); const { source } = o; const w = { onmessage: null, terminate() {}, postMessage: (m) => setImmediate(() => me.onmessage({ data: m })) }; const me = { postMessage: (m) => setImmediate(() => w.onmessage({ data: m })) }; me.self = me; new Function('self', 'postMessage', 'console', source)(me, me.postMessage, Object.assign({}, console, { log() {}, warn() {}, error() {} })); return w; };
    engine = { ifc: get('engines/ifc'), draw: get('viz/model-draw'), join: get('viz/model-joined') };
  }
  return engine.draw.indexed(await engine.ifc.meshes(new Uint8Array(bytes), Object.assign({ engine: 'ifclite', workers: 1 }, more)));
}
/** Each element of some meshes by its own triangles: how many in each colour, its box in the model's coordinates, its area and volume. */
function solids(m) {
  const out = new Map(); const c = m.coordination;
  for (const [id, list] of m.byElement) {
    const s = { looks: {}, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], area: 0, volume: 0 }; let first = null;
    for (let i = 0; i < list.length; i += 3) {
      const b = m.batches[list[i]]; const look = b.color.map((v) => Math.round(v * 255)).join(); if (list[i + 2]) s.looks[look] = (s.looks[look] || 0) + list[i + 2] / 3;
      for (let t = list[i + 1]; t < list[i + 1] + list[i + 2]; t += 3) {
        const p = [0, 1, 2].map((k) => { const v = b.index[t + k] * 3; if ((b.ids[v] << 16 | b.ids[v + 1] << 8 | b.ids[v + 2]) !== id) s.other = true; return [0, 1, 2].map((a) => b.positions[v + a] - c[12 + a]); }); first = first || p[0];
        for (const q of p) for (let k = 0; k < 3; k++) { s.box[k] = Math.min(s.box[k], q[k]); s.box[k + 3] = Math.max(s.box[k + 3], q[k]); }
        const [u, v, w] = p.map((q) => q.map((x, k) => x - first[k])); const a = v.map((x, k) => x - u[k]); const d = w.map((x, k) => x - u[k]);
        s.area += Math.hypot(a[1] * d[2] - a[2] * d[1], a[2] * d[0] - a[0] * d[2], a[0] * d[1] - a[1] * d[0]) / 2; s.volume += (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6;
      }
    }
    if (Object.keys(s.looks).length) out.set(id, s);
  }
  return out;
}
async function shaped(c) {
  const base = await drawn(fs.readFileSync(c.before)); if (!base.stats.size) return 'WHOLE nothing drawn before'; if (!engine.join.takes(base)) return 'WHOLE the meshes before';
  const few = c.shape.file ? await drawn(Buffer.from(c.shape.file), { only: c.shape.ids, at: base.coordination }) : null; const got = await engine.join.joined(base, c.shape.ids, few);
  const whole = await drawn(fs.readFileSync(c.after)); const a = solids(got); const b = solids(whole); const wrong = [];
  const near = Math.max(0.002, 1e-6 * Math.max(...[...b.values()].flatMap((s) => s.box.map(Math.abs)), 0));
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id); const y = b.get(id); if (!x || !y) { wrong.push(`#${id} only in ${x ? 'the parts' : 'the whole'}`); continue; }
    if (J(Object.entries(x.looks).sort()) !== J(Object.entries(y.looks).sort())) wrong.push(`#${id} looks ${J(x.looks)} / ${J(y.looks)}`);
    else if (x.other) wrong.push(`#${id} has another's corners`);
    else if (x.box.some((v, k) => Math.abs(v - y.box[k]) > near)) wrong.push(`#${id} box ${x.box.map((v) => v.toFixed(3))} / ${y.box.map((v) => v.toFixed(3))}`);
    else if (Math.abs(x.area - y.area) > near + 1e-3 * y.area || Math.abs(Math.abs(x.volume) - Math.abs(y.volume)) > near + 1e-3 * y.area) wrong.push(`#${id} area ${x.area} / ${y.area}, volume ${x.volume} / ${y.volume}`);
  }
  if (J([...got.failed].sort()) !== J([...whole.failed].sort())) wrong.push(`failed ${J(got.failed)} / ${J(whole.failed)}`);
  if (got.triangles !== whole.triangles) wrong.push(`triangles ${got.triangles} / ${whole.triangles}`);
  return wrong.slice(0, 4).join(' | ').slice(0, 900);
}
/** Windows does not let go of a file that IfcOpenShell read lazily and still holds. */
const gone = (p) => { try { fs.rmSync(p, { force: true }); } catch (_err) { /* it stays in the folder */ } };
(async () => {
  let ok = 0; let bad = 0; let whole = 0; const drew = { alike: 0, bad: 0, whole: 0 };
  for await (const line of require('readline').createInterface({ input: process.stdin })) {
    const c = JSON.parse(line);
    if (c.path) { const r = get('engines/python/row-check').rowsOf(new Uint8Array(fs.readFileSync(c.path))); process.stdout.write(`${r.plain ? r.rows : -r.rows}\n`); continue; }
    if (c.shape) {
      let r; try { r = await shaped(c); } catch (err) { r = String(err.stack).slice(0, 500); }
      if (!r) drew.alike++; else if (r.startsWith('WHOLE')) { drew.whole++; console.error('whole', c.name, r); } else { drew.bad++; console.error('BAD drawn', c.name, c.tools.join(), r); }
      if (!c.part) { for (const p of [c.before, c.after]) gone(p); continue; }
    }
    let r; try { r = await mended(c); } catch (err) { r = String(err.stack).slice(0, 500); }
    if (!r) ok++; else if (r.startsWith('WHOLE')) { whole++; console.error('whole', c.name, c.tools.join(), r); } else { bad++; console.error('BAD rows', c.name, c.tools.join(), r); }
    for (const p of [c.before, c.after]) gone(p);
  }
  if (drew.alike + drew.bad + drew.whole) console.error(`drawn: alike ${drew.alike} bad ${drew.bad} whole ${drew.whole}`);
  if (ok + bad + whole) console.error(`by rows: alike ${ok} bad ${bad} whole ${whole}`);
  process.exit(0); // the engine's and the turns' channels would hold it
})();
