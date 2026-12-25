// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where an IFC5 model (dataset kind "ifcx") is kept: its layers, what each of them says and the files as they came (P-799). Every read
 * and write of them goes through here, so that another engine can take the place of the tables (P-825); nothing else names
 * `_layers`, `_changes`, `_opinions` or `_large`. What the layers say together is the graph, nodes and edges, which data/graph reads as any graph's.
 *
 * A layer, a change and a version are three things. Layers lie beside each other, the architect's and the fire engineer's, and their
 * order says whose word holds. Changes follow each other in time inside a layer: a change is known by the SHA-256 of its file's bytes,
 * points at the change before it (its parent) and carries the time and author its file gives; their numbers are the model's one
 * series, its versions, and a version's chain is the sum of the version before it and the change. An imported file is one layer with one
 * change. What is changed after that comes as a small JSON text (addChange, P-854): tried against what the same layer has got since the
 * version it was made from, kept as it was sent, and then the graph is worked out again. An older version is worked out from the words
 * up to it (version). A layer can be turned off and has its place in the order, which say how the layers are read, not what they say.
 * What a change says of one name of one path is an opinion: a value, or
 * `delete`, which takes away what is under it, or `none`, which takes back the layer's own word. Long values (meshes) lie in a table of
 * their own. The files are the dataset's originals (data/dataset-files), byte for byte. The whole-file versions that other datasets
 * have are not this history (data/kinds `ownHistory`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifcx-store', ['data/datasets', 'data/graph', 'data/dataset-files', 'data/ifcx-graph', 'platform/turns', 'data/whole-tables'], (datasets, graph, dsFiles, reader, turns, wholeTables) => {
    const LAYERS = ['nr', 'id', 'place', 'off'];
    const CHANGES = ['nr', 'id', 'layer', 'parent', 'time', 'author', 'file', 'header', 'imports', 'schemas', 'entries', 'chain', 'base', 'message', 'received'];
    const OPINIONS = ['layer', 'path', 'part', 'name', 'kind', 'value', 'large', 'change'];
    const TABLES = ['_layers', '_changes', '_opinions', '_large'];
    /** The tables a change is worked out in, gone when it is done. */
    const HELD = '_held'; const TREES = ['_tree_base', '_tree_own', '_tree_mine', '_tree_all'];
    const LARGE = 4096;

    async function makeTables(engine) {
      await engine.run('create table _layers (nr integer primary key, id text unique, place integer, off integer default 0)');
      await engine.run('create table _changes (nr integer primary key, id text, layer integer, parent text, time text, author text, file text, header text, imports text, schemas text, entries integer, chain text, base integer, message text, received text, unique (layer, id))');
      await engine.run('create table _opinions (change integer, layer integer, path text, part text, name text, kind text, value text, large integer)');
      await engine.run('create index _opinions_about on _opinions (path, part, name)');
      await engine.run('create table _large (id integer primary key, value text)');
    }
    /** The names with a number after those that come again. @param {string[]} list */
    function distinct(list) {
      const seen = new Set();
      return list.map((given) => {
        let name = given;
        for (let n = 2; seen.has(name); n++) name = given.replace(/(\.[^./]*)?$/, (ext) => ` (${n})${ext}`);
        seen.add(name);
        return name;
      });
    }
    const values = (r) => (r[0] ? r[0].values : []);
    const has = async (engine) => values(await engine.exec("select 1 from sqlite_master where type = 'table' and name = '_layers'")).length > 0;

    /**
     * A dataset of a model that data/ifcx-graph has read.
     * @param {{name: string, read: {info: any, rows: Function, chain: Function}, files: Array<{name: string, type?: string, blob: Blob, sha256: string}>, source?: any}} input `files` in the order they were read
     */
    async function create(input) {
      const { info, rows } = input.read;
      const handle = await datasets.createEmpty({ name: input.name, columns: graph.NODE_COLUMNS, kind: 'ifcx', source: input.source || null });
      try {
        const engine = handle.engine;
        await graph.ensureTables(engine);
        await makeTables(engine);
        await rows('nodes', (part) => datasets.appendImportRows(handle, part));
        await rows('edges', (part) => engine.insertRows('_edges', graph.EDGE_COLUMNS, part));
        // Two files from different folders may have the same name, and two layers the same id; each is kept under one of its own.
        const kept = distinct(input.files.map((f) => f.name));
        /** @type {any[][]} */
        const list = [];
        await rows('layers', (part) => { list.push(...part); });
        const ids = distinct(list.map((x) => x[1]));
        await engine.insertRows('_layers', LAYERS, ids.map((id, nr) => [nr, id, nr, 0]));
        const sums = list.map(([at]) => input.files[at].sha256); const chain = await input.read.chain(sums); const now = new Date().toISOString();
        await engine.insertRows('_changes', CHANGES, list.map(([at, , time, author, header, imports, schemas, entries], nr) => [nr + 1, sums[nr], nr, null, time, author, kept[at], header, imports, schemas, entries, chain[nr], null, null, now]));
        await rows('opinions', (part) => engine.insertRows('_opinions', OPINIONS, part.map((row) => row.concat(row[0] + 1))));
        await rows('large', (part) => engine.insertRows('_large', ['id', 'value'], part));
        await dsFiles.put(handle, input.files.map((f, i) => ({ name: kept[i], type: f.type || 'application/json', bytes: /** @type {any} */ (f.blob) })));
        const facts = { graph: info.graph, ifcx: Object.assign(factsOf(info), { conflicts: await disagreeing(engine) }) };
        Object.assign(handle.meta, facts);
        for (const [key, value] of Object.entries(facts)) await engine.run('insert or replace into _meta (key, value) values (?, ?)', [key, JSON.stringify(value)]);
        return await datasets.finishImport(handle, {});
      } catch (err) { datasets.abortImport(handle); throw err; }
    }
    /** What a dataset (or a preview) says of the model it holds. */
    const factsOf = (info) => ({ version: info.version, layers: info.layers.length, changes: info.layers.length, opinions: info.opinions, conflicts: info.conflicts, stubs: info.stubs, shapes: info.shapes, missing: info.warnings.filter((w) => w.kind === 'import_unavailable').length, unknown: info.warnings.some((w) => w.kind === 'version') });

    const row = (names, r) => Object.fromEntries(names.map((k, i) => [k, ['header', 'imports', 'schemas'].includes(k) ? JSON.parse(r[i]) : r[i]]));
    /** @param {string} id @returns {Promise<Array<Record<string, any>>>} the changes in the order they were made, each with its layer's number */
    async function changes(id) {
      const { engine } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return [];
      return values(await engine.exec(`select ${CHANGES.join(', ')} from _changes order by nr`)).map((r) => row(CHANGES, r));
    }
    /** What a layer is called: its id, but on a server the id is a container's and the name goes beside it. @param {any} meta @param {string} layerId */
    const layerName = (meta, layerId) => { const names = ((meta.ifcx || {}).remote || {}).names || {}; return Object.prototype.hasOwnProperty.call(names, layerId) ? String(names[layerId]) : layerId; };
    /** @param {string} id @returns {Promise<Array<{nr: number, id: string, name: string, off: boolean, entries: number, change: Record<string, any>}>>} the layers, weakest first, each with its latest change; none in a copy that left them behind */
    async function layers(id) {
      const { engine, meta } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return [];
      const all = await changes(id);
      return values(await engine.exec('select nr, id, off from _layers order by place')).map(([nr, layerId, off]) => ({ nr, id: layerId, name: layerName(meta, layerId), off: !!off, entries: all.reduce((n, c) => n + (c.layer === nr ? c.entries : 0), 0), change: all.filter((c) => c.layer === nr).pop() }));
    }
    /** The names of nodes, by id. @param {any} engine @param {string[]} ids @returns {Promise<Map<string, string>>} */
    const namesOf = async (engine, ids) => new Map(ids.length ? values(await engine.exec('select id, namn from data where id in (select value from json_each(?))', [JSON.stringify(Array.from(new Set(ids)))])) : []);
    /** A word on a child or an inheritance points at a node: with what that node is called, when it has a name. */
    const POINTS = new Set(['children', 'inherits']);
    const called = (names, part, word) => { const name = POINTS.has(part) ? names.get(word.value) : null; return name && name !== word.value ? Object.assign(word, { called: name }) : word; };
    /**
     * What the layers say of a path, weakest first; the last one on a name holds, of those that are on. A long value is given by its size.
     * @param {string} id @param {string} path @returns {Promise<Array<{layer: number, change: number, part: string, name: string, kind: string, value: any, off: boolean, size?: number, called?: string}>>}
     */
    async function opinions(id, path) {
      const { engine } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return [];
      const r = await engine.exec("select o.layer, o.change, o.part, o.name, o.kind, o.value, length(l.value), a.off from _opinions o join _layers a on a.nr = o.layer left join _large l on l.id = o.large where o.path = ? and o.part <> '' order by a.place, o.change, o.rowid", [path]);
      const said = values(r).map(([layer, change, part, name, kind, value, size, off]) => Object.assign({ layer, change, part, name, kind, off: !!off, value: value === null ? undefined : JSON.parse(value) }, size ? { size } : {}));
      const names = await namesOf(engine, said.filter((o) => POINTS.has(o.part) && o.value).map((o) => o.value));
      return said.map((o) => called(names, o.part, o));
    }
    /**
     * What a node has from others than itself (data/ifcx-graph resolve), by where it comes from, in the order of the graph.
     * @param {string} id @param {string} path
     * @returns {Promise<Array<{from: string, name: string, label: string, attributes: Array<{name: string, value: any, size?: number}>, children: Array<{name: string, target: string}>}>>}
     */
    async function inherited(id, path) {
      const all = await reader.resolve(path, async (at) => (await opinions(id, at)).filter((o) => !o.off));
      const groups = new Map();
      const group = (from) => { if (!groups.has(from)) groups.set(from, { from, name: from, label: '', attributes: [], children: [] }); return groups.get(from); };
      for (const [name, x] of all.attributes) if (x.from !== path) group(x.from).attributes.push(Object.assign({ name, value: x.value }, x.size ? { size: x.size } : {}));
      for (const [name, x] of all.children) if (x.from !== path) group(x.from).children.push({ name, target: x.target });
      const { engine } = await datasets.ensureOpen(id);
      for (const g of groups.values()) for (const [name, label] of values(await engine.exec('select namn, etikett from data where id = ?', [g.from]))) {
        // A type is hung nowhere, so its node has no name but its path: what it says that it is called goes before that.
        const said = (/** @type {string} */ k) => (g.attributes.find((a) => a.name === 'bsi::ifc::prop::' + k && typeof a.value === 'string') || {}).value;
        g.name = name && name !== g.from ? name : said('TypeName') || said('Name') || label || g.from; g.label = label || '';
      }
      return Array.from(groups.values());
    }
    // ---- versions (P-854) ----------------------------------------------------------------------------------------------------
    /**
     * The layers in another order, or on and off: the graph is worked out anew, and no layer says anything else than it did.
     * @param {string} id @param {Array<{nr: number, off: boolean}>} next every layer, weakest first
     */
    function arrange(id, next) {
      return alone(id, async () => {
        const handle = await datasets.ensureOpen(id); const { engine } = handle;
        const there = (await has(engine)) ? values(await engine.exec('select nr from _layers order by nr')).map((r) => Number(r[0])) : [];
        if (!there.length || String(next.map((x) => x.nr).sort((a, b) => a - b)) !== String(there)) throw new Error('arrange: every layer once');
        if (next.every((x) => x.off)) throw new Error(D.t('ifcxgraph.layers.none'));
        const work = reader.session();
        try {
          const facts = await inOne(engine, async () => {
            for (const [place, x] of next.entries()) await engine.run('update _layers set place = ?, off = ? where nr = ?', [place, x.off ? 1 : 0, x.nr]);
            return rebuild(handle, work, {});
          });
          await told(id, handle, facts);
        } finally { work.close(); }
      });
    }
    /** The words that hold, of the opinions `o` that a condition lets through: in each layer the last one, and of the layers `a` that are on the strongest. */
    const ON = 'a.off = 0';
    const holding = (which, parts) => `with own as (select o.rowid as at, o.path, o.part, o.name, o.kind, o.value, o.large, o.layer, a.place, row_number() over (partition by o.layer, o.path, o.part, o.name order by o.change desc, o.rowid desc) as last
      from _opinions o join _layers a on a.nr = o.layer where o.part ${parts} and (${which})), held as (select own.*, row_number() over (partition by path, part, name order by place desc) as top from own where last = 1 and kind <> 'none')`;
    /** The objects something is still said of in a version; one whose every word is taken back is not there. */
    const NAMED = (n, more = '1') => `select path from (select o.path, o.kind, row_number() over (partition by o.layer, o.path, o.part, o.name order by o.change desc, o.rowid desc) as last from _opinions o join _layers a on a.nr = o.layer where o.part <> '' and ${ON} and o.change <= ${n} and ${more}) where last = 1 and kind <> 'none'`;
    /**
     * The graph of a version, worked out in a reader's worker from the words that hold in it (data/ifcx-graph session).
     * @param {any} engine @param {any} work @param {number} n @returns {Promise<{graph: any, stubs: number}>}
     */
    async function compose(engine, work, n) {
      await scratch(engine, `drop table if exists ${HELD}`);
      // First every object in the order the layers name them, then their words. A long value stays where it is, but for what refers to an object.
      await scratch(engine, `create table ${HELD} as select o.path, '' as part, '' as name, null as value, null as size from _opinions o join _layers a on a.nr = o.layer where ${ON} and o.change <= ${n} and coalesce(o.kind, '') <> 'none' and (exists (select 1 from _opinions x join _layers y on y.nr = x.layer where y.off = 0 and x.path = o.path and x.part = '' and x.change <= ${n}) or o.path in (${NAMED(n)})) group by o.path order by min(o.rowid)`);
      await scratch(engine, `insert into ${HELD} ${holding(`${ON} and o.change <= ${n}`, "<> ''")} select h.path, h.part, h.name, case when h.large is null then h.value when h.part <> 'attributes' or instr(l.value, '"ref"') > 0 then l.value end, length(l.value) from held h left join _large l on l.id = h.large where h.top = 1 and h.kind = 'value' order by h.at`);
      await hand(engine, work);
      return work.build();
    }
    /** The words looked up, handed over in parts of a few megabytes at most, so that the page is never held up. */
    async function hand(engine, work) {
      await pages(engine, 'path, part, name, value, size', 'coalesce(length(value), 0)', (rows) => work.hold(rows));
    }
    /** The rows of the table being worked in, a few megabytes at a time, and then the table is gone. @param {any} engine @param {string} columns @param {string} size @param {(rows: any[][]) => any} each */
    async function pages(engine, columns, size, each) {
      const parts = values(await engine.exec(`select min(at), max(at) from (select rowid as at, (sum(${size} + 64) over (order by rowid)) / 4000000 as part from ${HELD}) group by part, at / 5000 order by 1`));
      for (const [from, to] of parts) await each(values(await engine.exec(`select ${columns} from ${HELD} where rowid between ${from} and ${to} order by rowid`)));
      await scratch(engine, `drop table ${HELD}`);
    }
    /**
     * The model's shapes as they stand in the graph now (P-803): a binary glTF whose nodes are the elements with a mesh, numbered as in
     * `elements`, `[number, path, class, the number of the one above]`, which also has those without; no glTF when nothing has a mesh.
     * @param {string} id @returns {Promise<{elements: Array<[number, string, string, number]>, triangles: number, rooms: Array<{id: number, pos: number[], ix: number[]}>, glb: ArrayBuffer|null}>} rooms the rooms' own shapes, which are not in the glTF
     */
    function shapes(id) {
      return alone(id, async () => {
        const { engine } = await datasets.ensureOpen(id);
        if (!(await has(engine))) return { elements: [], triangles: 0, rooms: [], glb: null };
        const work = reader.session();
        try {
          await scratch(engine, `drop table if exists ${HELD}`);
          await scratch(engine, `create table ${HELD} as ${holding(ON, `<> '' and (o.part <> 'attributes' or o.name in (${reader.SHAPE.map(quote).join(', ')}))`)} select h.path, h.part, h.name, coalesce(h.value, l.value) as value, case when h.kind = 'delete' then -1 end as size from held h left join _large l on l.id = h.large where h.top = 1 order by h.at`);
          await hand(engine, work);
          return await work.shape();
        } finally { work.close(); }
      });
    }
    /** Where a layer says other than what holds in the layers under it. @returns {Promise<any[][]>} */
    const against = async (engine, which = `${ON} and (o.path, o.part, o.name) in (select path, part, name from _opinions group by path, part, name having count(*) > 1)`) => values(await engine.exec(`${holding(which, "<> ''")}, beside as (select own.*, lag(kind) over w as under, lag(coalesce(value, large)) over w as was, lag(layer) over w as below from own where last = 1 and kind <> 'none' window w as (partition by path, part, name order by place))
      select path, part, name, layer, below, kind, value, was from beside where under = 'value' and (kind <> 'value' or coalesce(value, large) is not was) order by at`)).filter((r) => r[5] !== 'value' || typeof r[6] !== 'string' || typeof r[7] !== 'string' || !same(JSON.parse(r[6]), JSON.parse(r[7])));
    const disagreeing = async (engine) => (await against(engine)).length;
    /** The same JSON value whatever the order of the members; 1 and 1.0 are the same number. */
    function same(a, b) {
      if (a === b) return true;
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
      const keys = Object.keys(a);
      return keys.length === Object.keys(b).length && keys.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
    }
    /**
     * What the layers that are on disagree on, where the order between them decides: the layer `layer` says other than `below`, the nearest
     * one under it, with what each of them says and the name of the node.
     * @param {string} id @returns {Promise<Array<{path: string, node: string, part: string, name: string, layer: number, below: number, says: any, said: any}>>}
     */
    async function disagreements(id) {
      const { engine } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return [];
      const list = await against(engine);
      const names = await namesOf(engine, list.flatMap((r) => (POINTS.has(r[1]) ? [r[0], ...[r[6], r[7]].filter((v) => typeof v === 'string').map((v) => JSON.parse(v))] : [r[0]])));
      const sizes = new Map(values(await engine.exec('select id, length(value) from _large')));
      const word = (kind, v) => (kind !== 'value' ? { kind } : typeof v === 'number' ? { kind, size: sizes.get(v) } : { kind, value: JSON.parse(v) });
      return list.map(([path, part, name, layer, below, kind, value, was]) => ({ path, node: names.get(path) || path, part, name, layer, below, says: called(names, part, word(kind, value)), said: called(names, part, word('value', was)) }));
    }

    /** One at a time for each dataset: what works in tables of its own. @type {Map<string, Promise<any>>} */
    const queue = new Map();
    function alone(id, fn) {
      const next = (queue.get(id) || Promise.resolve()).catch(() => {}).then(fn);
      queue.set(id, next);
      return next.finally(() => { if (queue.get(id) === next) queue.delete(id); });
    }
    /** A statement in a table being worked in, which is gone when the work is done: nothing to save. @param {any} engine @param {string} sql */
    const scratch = (engine, sql) => engine.run(sql, undefined, true);
    /** Worked out in one go, or not at all. */
    async function inOne(engine, fn) {
      await engine.run('savepoint dm_ifcx');
      try { const r = await fn(); await engine.run('release dm_ifcx'); return r; } catch (err) {
        engine.epoch++;
        try { await engine.run('rollback to dm_ifcx'); await engine.run('release dm_ifcx'); } catch (_e) { /* ignore */ }
        throw err;
      }
    }
    /** The graph worked out anew from the words that hold, in the place of the one that is there. */
    async function rebuild(handle, work, patch) {
      const { engine, meta } = handle;
      const n = Number(values(await engine.exec('select max(nr) from _changes'))[0][0]);
      const made = await compose(engine, work, n);
      const next = await wholeTables.staged(engine, { data: handle.columns.map((/** @type {any} */ c) => c.name), _edges: graph.EDGE_COLUMNS });
      await work.rows('nodes', (part) => next.insert('data', part)); await work.rows('edges', (part) => next.insert('_edges', part));
      const [opinionsNow] = values(await engine.exec("select count(*) from _opinions where part <> ''"))[0];
      const facts = { graph: made.graph, ifcx: Object.assign({}, meta.ifcx, patch, { opinions: Number(opinionsNow), changes: n, stubs: made.stubs, shapes: made.shapes, conflicts: await disagreeing(engine) }) };
      await next.swap(Object.entries(facts).map(([key, value]) => ({ sql: 'insert or replace into _meta (key, value) values (?, ?)', params: [key, JSON.stringify(value)] })));
      return facts;
    }
    /** Of more paths than this the whole graph is worked out. */
    const MANY = 2000;
    /** Paths as a list to look in. @param {Iterable<string>} paths */
    const among = (paths) => `(select value from json_each(${quote(JSON.stringify(Array.from(paths)))}))`;
    /** Names that could be read as the edges' own ids, and those that no SQL text can hold: worked out whole. */
    const ODD = /(^| )(CHILD|INHERITS|REF)( |$)|\u0000/;
    const NAME = 'bsi::ifc::prop::Name'; const MESH = 'usd::usdgeom::mesh'; const STUB = '{"#stub":true}';
    /** Which of the paths are objects in a version. @returns {Promise<Set<string>>} */
    const objectsAmong = async (engine, paths, n) => new Set(values(await engine.exec(`select o.path from _opinions o join _layers a on a.nr = o.layer where ${ON} and o.part = '' and o.change <= ${n} and o.path in ${among(paths)} union ${NAMED(n, `o.path in ${among(paths)}`)}`)).map((r) => r[0]));
    /** The long values that refer to an object, looked for once. @returns {Promise<number[]>} */
    async function longRefs(handle) {
      const last = Number(values(await handle.engine.exec('select coalesce(max(id), 0) from _large'))[0][0]); const had = handle.longRefs || { last: 0, ids: [] };
      if (last > had.last) handle.longRefs = { last, ids: had.ids.concat(values(await handle.engine.exec(`select id from _large where id > ${had.last} and instr(value, '"ref"') > 0`)).map((r) => Number(r[0]))) };
      return (handle.longRefs || had).ids;
    }
    /** How many rows have each value of a column, as data/ifcx-graph counts them. */
    const counted = async (engine, table, column) => values(await engine.exec(`select coalesce(${column}, '') as name, count(*) from ${table} group by 1`)).map(([name, count]) => ({ name: String(name), count: Number(count) })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    /** What the graph is to be followed from: the last word and the last change there are. */
    const markOf = async (engine) => { const [row, n] = values(await engine.exec('select (select coalesce(max(rowid), 0) from _opinions), (select max(nr) from _changes)'))[0]; return { row: Number(row), n: Number(n) }; };
    /**
     * The graph brought up to the words that have come since a mark (P-900): only the objects they speak of are worked out, those that
     * refer to one that came or went, and what the objects hung in them are called. The same graph and facts as rebuild() gives, but for
     * the order of the rows; when so much has changed that it would not be quicker, it is rebuild().
     * @param {any} handle @param {any} work @param {{row: number, n: number}} since
     */
    async function follow(handle, work, since) {
      const { engine, meta } = handle; const { n } = await markOf(engine); const facts = Object.assign({}, meta.graph, meta.ifcx);
      const rows = async (sql) => values(await engine.exec(sql));
      const touched = await rows(`select distinct path, part, name from _opinions where rowid > ${since.row}`);
      const said = new Set(touched.map((r) => r[0]));
      if (!['nodes', 'edges', 'opinions', 'stubs', 'shapes', 'conflicts'].every((k) => Number.isInteger(facts[k])) || said.size > MANY || touched.some((r) => ODD.test(r[0]) || ODD.test(r[2]))) return rebuild(handle, work, {});
      const was = await objectsAmong(engine, said, since.n); const is = await objectsAmong(engine, said, n);
      const redo = new Set(said);
      // One that comes or goes is an end of the references to it.
      const turned = Array.from(said).filter((p) => was.has(p) !== is.has(p)).map((p) => JSON.stringify(p));
      if (turned.length) {
        const speaks = (value) => `instr(${value}, '"ref"') > 0 and exists (select 1 from json_each(${quote(JSON.stringify(turned))}) j where instr(${value}, j.value) > 0)`;
        const long = await longRefs(handle);
        for (const [p] of await rows(`select distinct o.path from _opinions o where o.part = 'attributes' and ((o.value is not null and ${speaks('o.value')})${long.length ? ` or o.large in (select l.id from _large l where l.id in (${long.join(', ')}) and ${speaks('l.value')})` : ''})`)) redo.add(p);
        if (redo.size > MANY) return rebuild(handle, work, {});
      }
      const there = await objectsAmong(engine, redo, n);
      await work.hold(Array.from(there, (p) => [p, '', '', null, null]));
      const words = await rows(`${holding(`${ON} and o.path in ${among(redo)}`, "<> ''")} select h.path, h.part, h.name, case when h.large is null then h.value when h.part <> 'attributes' or instr(l.value, '"ref"') > 0 then l.value end, length(l.value) from held h left join _large l on l.id = h.large where h.top = 1 and h.kind = 'value' order by h.at`);
      await work.hold(words);
      const made = await work.some((paths) => objectsAmong(engine, paths, n));
      // The edges out of them, those that are other than they were.
      const old = new Map((await rows(`select id, kalla, mal, typ, egenskaper from _edges where kalla in ${among(redo)}`)).map((r) => [r[0], r])); const now = new Map(made.edges.map((r) => [r[0], r]));
      const alike = (a, b) => !!a && !!b && a.every((v, i) => v === b[i]);
      const away = Array.from(old.values()).filter((r) => !alike(r, now.get(r[0]))); const fresh = made.edges.filter((r) => !alike(r, old.get(r[0])));
      // All of it goes to the engine in one message, last, so that nobody meets new edges with old nodes (P-2624): until then the edges as they will be are read beside the table.
      const put = (/** @type {string} */ table, /** @type {string[]} */ names, /** @type {any[][]} */ list) => list.map((row) => ({ sql: `insert into ${table} (${names.map((x) => `"${x}"`).join(', ')}) values (${names.map(() => '?').join(', ')})`, params: row }));
      const gives = graph.EDGE_COLUMNS.map((x) => `"${x}"`).join(', '); await engine.execMany(['drop table if exists temp._coming', `create temp table _coming as select ${gives} from main._edges limit 0`]);
      if (fresh.length) await engine.insertRows('_coming', graph.EDGE_COLUMNS, fresh);
      const left = away.length ? `where id not in ${among(away.map((r) => r[0]))}` : ''; const EDGES = `(select ${gives} from main._edges ${left} union all select ${gives} from temp._coming)`;
      // The nodes that are looked at: these, and what they are or were joined with. What is said again changes which name comes first.
      const again = new Set(touched.filter((r) => r[1] === 'children').map((r) => JSON.stringify([r[0], r[2]])));
      const look = new Set(redo); for (const r of away.concat(fresh, made.edges.filter((e) => e[3] === 'CHILD' && again.has(JSON.stringify([e[1], JSON.parse(e[4]).name]))))) if (r[3] !== 'REF') look.add(r[2]);
      const beside = await objectsAmong(engine, Array.from(look).filter((p) => !redo.has(p)), n);
      const nodes = new Map(made.nodes.filter((r) => redo.has(r[0])).map((r) => [r[0], r])); const had = new Map((await rows(`select id, etikett, namn, egenskaper, rowid from data where id in ${among(look)}`)).map((r) => [r[0], r]));
      const called = await callings(engine, look, EDGES); const hung = new Set((await rows(`select distinct mal from ${EDGES} where typ in ('CHILD', 'INHERITS') and mal in ${among(look)}`)).map((r) => r[0]));
      const gone = []; const come = []; const other = /** @type {any[]} */ ([]); const meshes = (r) => (r && r[3] && Object.prototype.hasOwnProperty.call(JSON.parse(r[3]), MESH) ? 1 : 0); let shapes = facts.shapes;
      for (const p of look) {
        const before = had.get(p); let row = null; const name = called.get(p) || p;
        if (there.has(p)) { const r = nodes.get(p); row = [p, r[1], r[2] === null ? name : r[2], r[3]]; } else if (beside.has(p) && before) {
          const own = before[3] ? JSON.parse(before[3])[NAME] : null; row = [p, before[1], typeof own === 'string' && own ? own : name, before[3]];
        } else if (hung.has(p)) row = [p, null, name, STUB];
        if (redo.has(p)) shapes += (there.has(p) ? meshes(row) : 0) - (was.has(p) || (!said.has(p) && there.has(p)) ? meshes(before) : 0);
        if (!row) { if (before) gone.push(before[4]); } else if (!before) come.push(row); else if (!alike(row, before)) other.push({ sql: 'update data set etikett = ?, namn = ?, egenskaper = ? where rowid = ?', params: [row[1], row[2], row[3], before[4]] });
      }
      if (gone.length) other.push(`delete from data where rowid in (${gone.join(', ')})`);
      engine.epoch++;
      await engine.execMany((away.length ? [`delete from _edges where id in ${among(away.map((r) => r[0]))}`] : []).concat(/** @type {any[]} */ (put('_edges', graph.EDGE_COLUMNS, fresh)), other, put('data', handle.columns.map((/** @type {any} */ c) => c.name), come), ['drop table temp._coming']));
      const [[nodeCount, edgeCount, more]] = await rows(`select (select count(*) from data), (select count(*) from _edges), (select count(*) from _opinions where rowid > ${since.row} and part <> '')`);
      const apart = async (when) => (await against(engine, `${ON} and o.change <= ${when} and o.path in ${among(said)}`)).length;
      const next = {
        graph: { directed: true, nodes: Number(nodeCount), edges: Number(edgeCount), labels: await counted(engine, 'data', 'etikett'), types: await counted(engine, '_edges', 'typ') },
        ifcx: Object.assign({}, meta.ifcx, { opinions: facts.opinions + Number(more), changes: n, stubs: Number(nodeCount) - (facts.nodes - facts.stubs + is.size - was.size), shapes, conflicts: facts.conflicts - await apart(since.n) + await apart(n) }),
      };
      for (const [key, value] of Object.entries(next)) await engine.run('insert or replace into _meta (key, value) values (?, ?)', [key, JSON.stringify(value)]);
      return next;
    }
    /** What objects are called where they hang: by the first that has them, in the order the layers name them. @param {any} engine @param {Iterable<string>} paths @param {string} [edges] where the edges are read @returns {Promise<Map<string, string>>} */
    async function callings(engine, paths, edges = '_edges') {
      const out = new Map(); const many = new Map();
      for (const [at, from, props] of values(await engine.exec(`select mal, kalla, egenskaper from ${edges} where typ = 'CHILD' and mal in ${among(paths)}`))) { if (!many.has(at)) many.set(at, []); many.get(at).push([from, JSON.parse(props).name]); }
      const twice = new Set();
      for (const [at, list] of many) if (list.length === 1) out.set(at, list[0][1]); else for (const [from] of list) twice.add(from);
      if (!twice.size) return out;
      const first = new Map(values(await engine.exec(`select o.path, min(o.rowid) from _opinions o join _layers a on a.nr = o.layer where ${ON} and coalesce(o.kind, '') <> 'none' and o.path in ${among(twice)} group by o.path`)));
      const said = new Map(values(await engine.exec(`${holding(`${ON} and o.path in ${among(twice)}`, "= 'children'")} select path, name, at from held where top = 1 and kind = 'value'`)).map((r) => [JSON.stringify([r[0], r[1]]), r[2]]));
      for (const [at, list] of many) if (list.length > 1) out.set(at, list.map((x) => [first.get(x[0]), said.get(JSON.stringify(x)), x[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2]);
      return out;
    }
    /** Facts beside those worked out, such as where the model is on a server: kept through every change. @param {string} id @param {Record<string, any>} patch */
    async function setFacts(id, patch) {
      const handle = await datasets.ensureOpen(id);
      const ifcx = Object.assign({}, handle.meta.ifcx, patch);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['ifcx', JSON.stringify(ifcx)]);
      Object.assign(handle.meta, { ifcx });
      await datasets.save(id);
    }
    async function told(id, handle, facts) {
      Object.assign(handle.meta, facts);
      await datasets.refreshCounts(handle);
      await datasets.save(id);
    }
    /** The file is written when nothing has been changed for a while; until then the changes lie beside it. Only reading it out of the engine has a turn in the queue (P-1240). @type {Map<string, any>} */
    const waiting = new Map(); const REST = 5000;
    function later(id) {
      clearTimeout(waiting.get(id));
      waiting.set(id, setTimeout(() => { waiting.delete(id); datasets.settle(id, (fn) => alone(id, fn)).catch((err) => D.log('ifcx', 'the file was not written', err)); }, REST));
    }
    /**
     * The changes that came after the dataset's file was written, taken in once more when it is opened (data/datasets saveSteps): they get
     * the numbers, chain and time they had. One that does not fit any more, since another tab wrote the file, is left with those after it.
     * @param {any} handle @param {Array<{bytes: Uint8Array, message: string|null, received: string}>} steps
     */
    async function replay(handle, steps) {
      const { engine } = handle; const work = reader.session();
      // The list tells of the model with the steps, the file of the one they are to be done to.
      for (const [key, value] of values(await engine.exec("select key, value from _meta where key in ('graph', 'ifcx')"))) handle.meta[key] = JSON.parse(value);
      try {
        const facts = await inOne(engine, async () => {
          const since = await markOf(engine);
          for (const s of steps) {
            try { await inOne(engine, () => takeIn(handle, work, s.bytes, { message: s.message || '', received: s.received })); } catch (err) { D.log('ifcx', 'a change beside the file does not fit it', err); break; }
          }
          return (await markOf(engine)).row > since.row ? follow(handle, work, since) : null;
        });
        if (facts) { Object.assign(handle.meta, facts); await datasets.refreshCounts(handle); }
        later(handle.meta.id);
      } finally { work.close(); }
    }

    /** The layer of a version whose change is not here: one the person may not see, or a layer that is taken in with its file (regroup). */
    const HIDDEN = -1;
    const linkOf = (c, before) => ({ version: c.nr, change: c.id, chain: c.chain, previous_chain: before && before.nr === c.nr - 1 ? before.chain : null });
    const receiptOf = (c, before) => (c.layerId === null ? Object.assign(linkOf(c, before), { hidden: true, layer: null, base: null, message: '', author: null, received_at: null, state: 'accepted' }) : { version: c.nr, change: c.id, chain: c.chain, previous_chain: before && before.nr === c.nr - 1 ? before.chain : null, layer: c.layerId, base: c.base, message: c.message || '', author: c.author, received_at: c.received, state: 'accepted' });
    const hiddenRow = (nr, change, chain) => [nr, change, HIDDEN, null, null, null, '', '{}', '[]', '{}', 0, chain, null, null, null];
    async function allReceipts(engine) {
      const rows = values(await engine.exec('select c.nr, c.id, c.chain, a.id, c.base, c.message, c.author, c.received from _changes c left join _layers a on a.nr = c.layer order by c.nr')).map(([nr, change, chain, layerId, base, message, author, received]) => ({ nr, id: change, chain, layerId, base, message, author, received }));
      return rows.map((c, i) => receiptOf(c, rows[i - 1]));
    }
    /** The versions after a given one, each with its change and chain. @param {string} id @param {number} [after] */
    async function receipts(id, after = 0) {
      const { engine, meta } = await datasets.ensureOpen(id);
      return (await has(engine)) ? (await allReceipts(engine)).filter((r) => r.version > after).map((r) => Object.assign(r, { layer_name: layerName(meta, r.layer) })) : [];
    }
    /** The first version that can still be worked out; those before it have been joined (squash). @param {string} id */
    const firstIn = (meta) => (meta.ifcx || {}).from || 1;
    const firstOf = async (id) => firstIn((await datasets.ensureOpen(id)).meta);
    /** Whether a version is there to be worked out, else why not. */
    async function there(id, engine, n) {
      const last = (await has(engine)) ? Number(values(await engine.exec('select max(nr) from _changes'))[0][0]) : 0; const from = await firstOf(id);
      if (!Number.isInteger(n) || n < 1 || n > last) throw new Error(D.t('ifcxgraph.err.version', { n, last }));
      if (n < from) throw new Error(D.t('ifcxgraph.err.joined', { n, from }));
    }
    /**
     * The graph as it was in a version, with the layers in the order they have now and those that are on. Close it when its rows are taken.
     * @param {string} id @param {number} n
     * @returns {Promise<{graph: any, stubs: number, rows: (table: 'nodes'|'edges', each: (rows: any[][]) => any) => Promise<void>, close: () => void}>}
     */
    function version(id, n) {
      return alone(id, async () => {
        const { engine } = await datasets.ensureOpen(id);
        await there(id, engine, n);
        const work = reader.session();
        try { return Object.assign(await compose(engine, work, n), { rows: work.rows, close: work.close }); } catch (err) { work.close(); throw err; }
      });
    }

    /** Refused, with the codes a server answers with. */
    const refuse = (code, key, params, more) => Object.assign(new Error(D.t('ifcxgraph.change.err.' + key, params)), { code }, more);
    /**
     * Take in a change of a layer, as it is sent: the text (or its bytes) of a JSON of the form `dataregium-ifcx-change/1`. It is refused
     * with a `code` (`invalid_change`, `base_changed`, `version_conflict` with every conflict in `conflicts`, `dangling_reference`, `tree`,
     * `too_large`), and then nothing is changed. The same change once more gives the receipt it had.
     * What the person writes about it is no part of the text nor of its sum: it goes to the receipt and can be taken away (setMessage), since
     * it may name somebody. `field` in the error of an invalid change tells where in the JSON it is.
     * @param {string} id @param {string|Uint8Array} text @param {{message?: string}} [more]
     * @returns {Promise<{version: number, change: string, chain: string, previous_chain: string|null, layer: string, received_at: string, state: string, merged: boolean, repeated: boolean}>}
     */
    async function addChange(id, text, more = {}) {
      const [got] = await takeAll(id, (take) => take(text, more));
      return got;
    }
    /**
     * One or more changes taken in together, or none of them, and then the graph worked out once.
     * @param {string} id @param {(take: (text: string|Uint8Array, more?: {message?: string, received?: string}) => Promise<any>, engine: any, latest: () => Promise<any>, attempt: (text: string) => Promise<null>, handle: any, work: any) => Promise<any>} run
     *   `attempt` tries a change and takes it back again; what `run` answers with goes to the facts
     * @param {boolean} [whole] when more is done than taking changes in: the graph is worked out anew and the file written
     * @returns {Promise<any[]>} their receipts
     */
    function takeAll(id, run, whole) {
      return alone(id, async () => {
        for (let tries = 1; ; tries++) {
          const made = await takeNow(id, run, whole);
          if (made) return made;
          // Another tab has saved meanwhile: taken in once more, on top of that.
          datasets.close(id);
          if (tries === 3) throw new Error(D.t('ifcxgraph.err.tabs'));
        }
      });
    }
    /** @returns {Promise<any[]|null>} null when it could not be kept, since the dataset is another by now */
    async function takeNow(id, run, whole) {
      const handle = await datasets.ensureOpen(id); const engine = handle.engine;
      if (!(await has(engine))) throw refuse('invalid_change', 'left', {});
      const work = reader.session(); const made = []; const steps = [];
      try {
        const facts = await inOne(engine, async () => {
          const since = await markOf(engine);
          const patch = await run(async (text, more = {}) => {
            const got = await takeIn(handle, work, text, more); made.push(got);
            if (!got.repeated) steps.push({ bytes: typeof text === 'string' ? new TextEncoder().encode(text) : text, message: inShort(more.message), received: got.received_at });
            return got;
          }, engine, async () => (await allReceipts(engine)).pop(), async (text) => {
            const done = {};
            try { return await inOne(engine, async () => { await takeIn(handle, work, text, {}); throw done; }); } catch (err) { if (err === done) return null; throw err; }
          }, handle, work);
          return whole ? rebuild(handle, work, patch || {}) : steps.length ? follow(handle, work, since) : null;
        });
        if (facts && whole) await told(id, handle, facts);
        else if (facts) {
          Object.assign(handle.meta, facts);
          await datasets.refreshCounts(handle);
          if (!(await datasets.saveSteps(id, steps))) return null;
          later(id);
        }
        return made;
      } finally { work.close(); }
    }
    async function takeIn(handle, work, text, more) {
      const { engine } = handle;
      const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
      const c = await work.change(bytes).catch((err) => { throw Object.assign(err, { code: err.code === 'size' ? 'too_large' : 'invalid_change' }); });
      const all = await allReceipts(engine); const latest = all[all.length - 1];
      const had = all.find((x) => x.change === c.sum);
      if (had) return Object.assign(had, { merged: false, repeated: true });
      const base = all.find((x) => x.version === c.base.version);
      if (!base || base.chain !== c.base.chain || base.version < firstIn(handle.meta)) throw refuse('base_changed', 'base', { n: c.base.version }, { latest: { version: latest.version, chain: latest.chain } });
      const layer = values(await engine.exec('select nr from _layers where id = ?', [c.layer]))[0];
      if (!layer) throw refuse('invalid_change', 'layer', { layer: c.layer }, { field: 'layer' });
      const at = { layer: Number(layer[0]), base: base.version, latest: latest.version, nr: latest.version + 1, row: (await markOf(engine)).row };
      const [chain] = await work.chain([c.sum], latest.chain);
      const names = new Set(values(await engine.exec('select name from _files')).map((r) => r[0])); let file = `change-${at.nr}.json`;
      for (let i = 2; names.has(file); i++) file = `change-${at.nr} (${i}).json`;
      const before = values(await engine.exec('select id from _changes where layer = ? order by nr desc limit 1', [at.layer]))[0];
      await engine.insertRows('_changes', CHANGES, [[at.nr, c.sum, at.layer, before ? before[0] : null, c.time, c.author, file, JSON.stringify(c.header), '[]', JSON.stringify(c.schemas), c.entries, chain, at.base, inShort(more.message), more.received || new Date().toISOString()]]);
      let large = Number(values(await engine.exec('select coalesce(max(id), 0) from _large'))[0][0]); const long = [];
      const rows = c.words.map(([path, part, name, kind, value, big]) => {
        if (!big) return [at.layer, path, part, name, kind, value, null, at.nr];
        long.push([++large, big]);
        return [at.layer, path, part, name, kind, value, large, at.nr];
      });
      // A shape sent again as it was is kept once.
      for (const x of long) { const kept = values(await engine.exec('select id from _large where value = ?', [x[1]]))[0]; if (kept) { const word = rows.find((o) => o[6] === x[0]); if (word) word[6] = Number(kept[0]); x[0] = 0; } }
      await engine.insertRows('_large', ['id', 'value'], long.filter((x) => x[0]));
      await engine.insertRows('_opinions', OPINIONS, rows);
      await judge(engine, work, at, all);
      await dsFiles.put(handle, [{ name: file, type: 'application/json', bytes }]);
      return Object.assign((await allReceipts(engine)).pop(), { merged: at.base < at.latest, repeated: false });
    }
    // ---- changes made here (P-805) -----------------------------------------------------------------------------------------------
    /**
     * A change as the text that is sent (P-811). `words` are `[path, part, name, kind, value]`, where kind `none` takes the layer's word back.
     * @param {{layer: string, base: {version: number, chain: string}, author: string, tool?: string, words: any[][], schemas?: any}} o @returns {string}
     */
    function write(o) {
      const entries = new Map(); const withdraw = [];
      for (const [path, part, name, kind, value] of o.words) {
        if (kind === 'none') { withdraw.push({ path, part, name }); continue; }
        if (!entries.has(path)) entries.set(path, { path });
        const entry = entries.get(path);
        // A name may be any text, `__proto__` too.
        if (!entry[part]) entry[part] = {};
        Object.defineProperty(entry[part], name, { value: kind === 'delete' ? null : value, enumerable: true, configurable: true, writable: true });
      }
      return JSON.stringify(Object.assign({ form: 'dataregium-ifcx-change/1', layer: o.layer, base: { version: o.base.version, chain: o.base.chain },
        ifcx: { header: { id: newId(), ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: o.author, timestamp: new Date().toISOString() }, imports: [], schemas: o.schemas || {}, data: Array.from(entries.values()) } },
      withdraw.length ? { withdraw } : {}, { provenance: { tool: o.tool || 'Dataspatium', ai_model: null } }));
    }
    /** A random UUID (version 4), also where the page is not counted as secure. */
    const newId = () => {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      const x = Array.from(crypto.getRandomValues(new Uint8Array(16)), (v, i) => (i === 6 ? (v & 15) | 64 : i === 8 ? (v & 63) | 128 : v).toString(16).padStart(2, '0')).join('');
      return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join('-');
    };
    /** Words said in one layer, last of each name, among the changes a condition lets through. */
    const lastSaid = (layer, which) => `select at, path, part, name, kind, value, large from (select o.rowid as at, o.*, row_number() over (partition by o.path, o.part, o.name order by o.change desc, o.rowid desc) as last from _opinions o where o.layer = ${Number(layer)} and o.part <> '' and ${which}) where last = 1`;
    /** The words that turn what a layer says now, of what `now` picks out, into what `was` says. */
    async function wayBack(engine, now, was) {
      const got = values(await engine.exec(`with now as (${now}), was as (${was}) select n.path, n.part, n.name, coalesce(w.kind, 'none'), coalesce(w.value, l.value) from now n left join was w using (path, part, name) left join _large l on l.id = w.large
        where n.kind is not coalesce(w.kind, 'none') or n.value is not w.value or n.large is not w.large`));
      return got.map(([path, part, name, kind, value]) => [path, part, name, kind, kind === 'value' ? JSON.parse(value) : null]);
    }
    /**
     * Take a change back with a new one that says what the layer said before it. What has been changed again since is told as conflicts.
     * @param {string} id @param {number} n the version @param {{author: string, message?: string}} by @returns {Promise<any>} the receipt
     */
    async function undo(id, n, by) {
      const [got] = await takeAll(id, async (take, engine) => {
        const found = (await allReceipts(engine)).find((x) => x.version === n);
        if (!found || found.base === null) throw refuse('invalid_change', 'undo', { n });
        const [[layer]] = values(await engine.exec(`select layer from _changes where nr = ${Number(n)}`));
        const words = await wayBack(engine, lastSaid(layer, `o.change = ${Number(n)}`), lastSaid(layer, `o.change < ${Number(n)} and (o.path, o.part, o.name) in (select path, part, name from _opinions where change = ${Number(n)})`));
        if (!words.length) throw refuse('invalid_change', 'undo.nothing', { n });
        await take(write({ layer: found.layer, base: found, author: by.author, words }), by);
      });
      return got;
    }
    /**
     * Back to what the layers said in a version, as new versions after the latest: one for each layer that has got something since. The
     * order of the layers, and which are on, stay as they are.
     * @param {string} id @param {number} n @param {{author: string, message?: string}} by @returns {Promise<any[]>} the receipts
     */
    async function goBack(id, n, by) {
      return takeAll(id, async (take, engine, latest) => {
        await there(id, engine, n);
        const layers = [];
        for (const [nr, layer] of values(await engine.exec('select nr, id from _layers order by place'))) {
          const words = await wayBack(engine, lastSaid(nr, 'o.change > 0'), lastSaid(nr, `o.change <= ${Number(n)}`));
          if (words.length) layers.push({ layer, words });
        }
        if (!layers.length) throw refuse('invalid_change', 'back.nothing', { n });
        for (const x of layers) await take(write({ layer: x.layer, base: await latest(), author: by.author, words: x.words }), by);
      });
    }
    /**
     * A change that was refused with conflicts, made again from the latest version with a choice for each of them (P-808): `model` keeps
     * what the model has, `change` what the change says. Keeping an object that the change takes away drops the taking away; keeping a
     * change of an object that is gone hangs it in where it was. Null when nothing of the change is left to say.
     * @param {string} id @param {string} text the change as it was sent @param {any[]} conflicts those it was refused with, `picks` one for each
     * @param {Array<'model'|'change'>} picks @param {{author: string, message?: string}} by @returns {Promise<any>} the receipt
     */
    async function settle(id, text, conflicts, picks, by) {
      let left = true;
      const got = await takeAll(id, async (take, engine, latest) => {
        const now = await latest(); const words = await settled(engine, JSON.parse(text), conflicts, picks, now.version);
        if (!words.length) { left = false; return; }
        await take(write({ layer: JSON.parse(text).layer, base: now, author: by.author, words }), by);
      });
      return left ? got[0] : null;
    }
    /** What is left to say of a change when each conflict has been chosen. @param {any} engine @param {any} doc the change @param {any[]} conflicts @param {string[]} picks @param {number} now the version it is said on */
    async function settled(engine, doc, conflicts, picks, now) {
      if (conflicts.length !== picks.length || !picks.every((x, i) => x === 'model' || (x === 'change' && conflicts[i].reason !== 'tree'))) throw new Error('settle: a choice for each conflict');
      const words = new Map(); const key = (/** @type {any[]} */ r) => JSON.stringify(r.slice(0, 3));
      for (const entry of doc.ifcx.data) for (const part of ['children', 'inherits', 'attributes']) for (const [name, value] of Object.entries(entry[part] || {})) { const w = [entry.path, part, name, value === null ? 'delete' : 'value', value]; words.set(key(w), w); }
      for (const x of doc.withdraw || []) { const w = [x.path, x.part, x.name, 'none']; words.set(key(w), w); }
      /** Whose child each object is in a version. @returns {Promise<Map<string, {path: string, name: string}>>} */
      const linksAt = async (n) => new Map(values(await engine.exec(`${holding(`o.change <= ${Number(n)}`, "= 'children'")} select path, name, value from held where top = 1 and kind = 'value'`)).map(([path, name, value]) => [JSON.parse(value), { path, name }]));
      const [was, is] = [await linksAt(doc.base.version), await linksAt(now)];
      /** What the change says of where an object hangs, left out. */
      const stay = (object) => {
        const old = was.get(object);
        if (old) { const w = words.get(key([old.path, 'children', old.name])); if (w && w[3] !== 'value') words.delete(key(w)); }
        for (const [k, w] of words) if (w[1] === 'children' && w[3] === 'value' && w[4] === object) words.delete(k);
        // A new object that hangs nowhere is not made, nor what is new in it.
        if (!old && !is.has(object)) for (const [k, w] of Array.from(words)) if (w[0] === object && words.delete(k) && w[1] === 'children' && w[3] === 'value') stay(w[4]);
      };
      /** The object and those above it as they were, nearest first. */
      const up = (object) => { const all = [object]; for (let at = was.get(object); at && !all.includes(at.path); at = was.get(at.path)) all.push(at.path); return all; };
      conflicts.forEach((c, i) => {
        const mine = words.get(key([c.path, c.part, c.name]));
        if (c.reason === 'parent' || c.reason === 'tree') {
          if (picks[i] === 'model') { stay(c.path); return; }
          const at = is.get(c.path);
          // Theirs is cut, unless the change says something of that name itself.
          if (at && !words.has(key([at.path, 'children', at.name]))) words.set(key([at.path, 'children', at.name]), [at.path, 'children', at.name, 'delete', null]);
        } else if (!mine) {
          // The change takes the object away, or one above it.
          if (picks[i] === 'model') for (const object of up(c.path)) { const at = was.get(object); const w = at && words.get(key([at.path, 'children', at.name])); if (w && w[3] !== 'value') words.delete(key(w)); }
        } else if (picks[i] === 'model') {
          if (mine[1] === 'children' && mine[3] === 'value') stay(mine[4]); else words.delete(key(mine));
        } else if (c.theirs.deleted) {
          // A name taken away is said again; an object taken away is hung in where it was.
          for (const object of up(c.path)) { const at = was.get(object); if (at && !is.has(object) && !words.has(key([at.path, 'children', at.name]))) words.set(key([at.path, 'children', at.name]), [at.path, 'children', at.name, 'value', object]); }
        }
      });
      return Array.from(words.values());
    }
    // ---- with a server (P-840) -----------------------------------------------------------------------------------------------------
    /**
     * Give a model that has just been read from a server the numbers and chain it has there: each layer's file is what the layer said in
     * the version it was last changed in, and only from the latest of them can the model be worked out.
     * @param {string} id @param {{version: number, chain: string, hidden?: boolean}} at the model's version, and whether there are layers that the person may not see
     * @param {Array<{id: string, version: number, chain: string, sha256: string, on: boolean}>} layers weakest first, as the files were read
     * @param {any} remote where it is (api/families/opencde-ifcx)
     */
    function anchor(id, at, layers, remote) {
      return alone(id, async () => {
        const handle = await datasets.ensureOpen(id); const { engine } = handle; const all = await allReceipts(engine);
        const right = layers.length === all.length && layers.every((l, i) => l.sha256 === all[i].change && l.version >= 1 && l.version <= at.version) && new Set(layers.map((l) => l.version)).size === layers.length && new Set(layers.map((l) => l.id)).size === layers.length
          && (layers.some((l) => l.version === at.version && l.chain === at.chain) || (!!at.hidden && layers.every((l) => l.version < at.version)));
        if (!right) throw refuse('invalid_change', 'anchor', {});
        const work = reader.session();
        try {
          const facts = await inOne(engine, async () => {
            // Past the numbers that are taken first, so that none is met twice.
            for (const [i, l] of layers.entries()) {
              await engine.run('update _changes set nr = ?, chain = ? where nr = ?', [-l.version, l.chain, i + 1]); await engine.run('update _opinions set change = ? where change = ?', [-l.version, i + 1]);
              await engine.run('update _layers set id = ?, off = ? where nr = ?', [`\u0000${i}`, l.on ? 0 : 1, i]);
            }
            await engine.run('update _changes set nr = -nr'); await engine.run('update _opinions set change = -change');
            for (const [i, l] of layers.entries()) await engine.run('update _layers set id = ? where nr = ?', [l.id, i]);
            // The latest change is of a layer that is not seen: its number and chain are what the next one goes on from.
            if (!layers.some((l) => l.version === at.version)) await engine.insertRows('_changes', CHANGES, [hiddenRow(at.version, '', at.chain)]);
            return rebuild(handle, work, { from: at.version, remote });
          });
          await told(id, handle, facts);
        } finally { work.close(); }
      });
    }
    /** The latest version is known on the server under the same number and chain, at the time it was received there. What was written about it is the server's from then on, unless it is `kept`. @param {string} id @param {any} receipt @param {any} remote @param {boolean} [kept] */
    async function known(id, receipt, remote, kept) {
      const { engine } = await datasets.ensureOpen(id);
      await engine.run(`update _changes set received = ?${kept ? '' : ', message = null'} where nr = ? and chain = ?`, [String(receipt.received_at || new Date().toISOString()), receipt.version, receipt.chain]);
      await setFacts(id, { remote });
    }
    /**
     * What others have made since a version is put before one's own changes: these are taken away, the others' are taken in with the
     * numbers and chain they have on the server, and one's own are said again on top. All of it or nothing.
     *
     * One's own are first tried together, layer by layer, against what the others have made: where both changed the same thing it is
     * refused with `version_conflict`, `meetings`, one for each such layer (`layer`, `conflicts`), and `at`, the version they are against.
     * With a choice for each of them each layer's changes become one; when yet another has come since `at` the choices are asked for anew. What the server already has of one's own (`change` the same, or an approved proposal) is not said again.
     * @param {string} id @param {number} n the latest version that both have
     * @param {Array<{receipt: any, bytes: Uint8Array|null}>} incoming in the server's order; without bytes the change is of a layer that is not here
     * @param {{picks?: {at: number, layers: Record<string, Array<'model'|'change'>>}, proposed?: Array<{change: string, now: string}>, remote: any}} o `proposed`: those that
     *   wait for an answer, by the sum they were sent with and the one they have now, said last so that the others can go before them
     * @returns {Promise<Map<string, string>>} the sum of each of one's own before, and after
     */
    async function rebase(id, n, incoming, o) {
      const moved = new Map(); const proposed = o.proposed || [];
      await takeAll(id, async (take, engine, latest, attempt, handle, work) => {
        const before = await allReceipts(engine); const base = before.find((x) => x.version === n);
        const arrived = new Set(incoming.map((x) => x.receipt.change)); for (const p of proposed) if (arrived.has(p.change)) arrived.add(p.now);
        const waits = new Set(proposed.map((p) => p.now));
        const own = before.filter((x) => x.version > n); const left = own.filter((x) => !arrived.has(x.change)).sort((a, b) => Number(waits.has(a.change)) - Number(waits.has(b.change)) || a.version - b.version);
        const said = new Map();
        for (const x of left) {
          const [[layer, schemas]] = values(await engine.exec(`select layer, schemas from _changes where nr = ${x.version}`));
          said.set(x.change, { x, schemas: JSON.parse(schemas || '{}'), words: await wordsOf(engine, layer, `o.change = ${x.version}`) });
        }
        const layersOf = Array.from(new Set(left.map((x) => x.layer)));
        const together = new Map(); const net = new Map();
        for (const layer of layersOf) {
          const words = new Map(); for (const x of left) if (x.layer === layer) for (const w of said.get(x.change).words) words.set(JSON.stringify(w.slice(0, 3)), w);
          together.set(layer, Array.from(words.values()));
          // Of these, those that are not what the layer said before them.
          const [[nr]] = values(await engine.exec('select nr from _layers where id = ?', [layer]));
          const same = new Set(values(await engine.exec(`select m.path, m.part, m.name from (${lastSaid(nr, `o.change > ${Number(n)}`)}) m left join (${lastSaid(nr, `o.change <= ${Number(n)}`)}) w using (path, part, name) where m.kind is coalesce(w.kind, 'none') and m.value is w.value and m.large is w.large`)).map((r) => JSON.stringify(r)));
          net.set(layer, Array.from(words).filter(([key]) => !same.has(key)).map(([, w]) => w));
        }
        await engine.run(`delete from _files where name in (select file from _changes where nr > ${Number(n)})`);
        await engine.run(`delete from _opinions where change > ${Number(n)}`); await engine.run(`delete from _changes where nr > ${Number(n)}`);
        await engine.run('delete from _large where id not in (select large from _opinions where large is not null)');
        const mine = new Set();
        for (const { receipt, bytes } of incoming) {
          if (!bytes) {
            const before = await latest(); const [chain] = await work.chain([receipt.change], before.chain);
            if (receipt.version !== before.version + 1 || receipt.chain !== chain) throw refuse('base_changed', 'chain', { n: receipt.version });
            await engine.insertRows('_changes', CHANGES, [hiddenRow(receipt.version, receipt.change, chain)]);
            if (own.some((x) => x.change === receipt.change)) mine.add(receipt.version);
            continue;
          }
          const got = await take(bytes, { message: receipt.message, received: receipt.received_at });
          if (got.version !== receipt.version || got.chain !== receipt.chain) throw refuse('base_changed', 'chain', { n: receipt.version });
          if (arrived.has(receipt.change) && (own.some((x) => x.change === receipt.change) || proposed.some((p) => p.change === receipt.change))) mine.add(got.version);
        }
        const meetings = []; const joined = new Map(); const at = incoming.length ? incoming[incoming.length - 1].receipt.version : n;
        if (incoming.length) for (const layer of layersOf) {
          const as = (words) => write({ layer, base, author: 'u-0', words }); const text = as(together.get(layer));
          try {
            // What hangs together with a change of another layer cannot be tried by itself; the values can, and the rest is tried when it is said again.
            await attempt(text).catch((err) => { if (!['dangling_reference', 'tree'].includes(err.code)) throw err; const values = together.get(layer).filter((w) => w[1] === 'attributes'); return values.length ? attempt(as(values)) : null; });
          } catch (err) {
            if (err.code !== 'version_conflict') throw err;
            // Said by oneself, in a change the server has already: no conflict.
            const conflicts = err.conflicts.filter((c) => c.reason === 'tree' || !mine.has(c.version));
            if (!conflicts.length) continue;
            const picks = o.picks && o.picks.at === at ? o.picks.layers[layer] : null;
            if (!picks || picks.length !== conflicts.length) meetings.push({ layer, conflicts });
            else joined.set(layer, await settled(engine, JSON.parse(text), conflicts, picks, (await latest()).version));
          }
        }
        if (meetings.length) throw refuse('version_conflict', meetings.length === 1 && meetings[0].conflicts.length === 1 ? 'conflict.one' : 'conflict', { n: meetings.reduce((k, m) => k + m.conflicts.length, 0) }, { meetings, at });
        /** Said again on top: each by itself, but a layer in `whole` with all of its changes as one, at the first of them. */
        const again = async (whole) => {
          const map = new Map(); const done = new Set();
          for (const x of left) {
            if (done.has(x.layer)) continue;
            const one = whole.get(x.layer); const its = one ? left.filter((y) => y.layer === x.layer) : [x];
            if (one) done.add(x.layer);
            const words = one || said.get(x.change).words;
            if (!words.length) continue;
            const got = await take(write({ layer: x.layer, base: await latest(), author: x.author, words, schemas: Object.assign({}, ...its.map((y) => said.get(y.change).schemas)) }), { message: its.map((y) => y.message).filter(Boolean).join('; ') });
            for (const y of its) map.set(y.change, got.change);
          }
          return map;
        };
        /** @type {Map<string, string>} */ let map;
        try { map = await inOne(engine, () => again(joined)); } catch (err) {
          // One of them does not go on top of the others', but what they come to together may: one that has been undone since says nothing.
          if (!['tree', 'dangling_reference'].includes(err.code)) throw err;
          map = await again(new Map(layersOf.map((layer) => [layer, joined.get(layer) || net.get(layer)])));
        }
        for (const [k, v] of map) moved.set(k, v);
        const last = incoming.length ? incoming[incoming.length - 1].receipt : base; delete handle.longRefs;
        return { remote: Object.assign({}, o.remote, { synced: { version: last.version, chain: last.chain }, proposed: proposed.filter((p) => !arrived.has(p.change)).map((p) => Object.assign({}, p, { now: moved.get(p.now) || '' })).filter((p) => p.now) }) };
      }, true);
      return moved;
    }
    /**
     * The layers as they are on the server in the latest version both have: their order and which are on, and those that have come, each
     * with its file. The steps of a layer that has come are not known, so versions before that one can no longer be worked out. A layer
     * that the server no longer shows stays where it is, turned off.
     * @param {string} id @param {{version: number, chain: string}} at
     * @param {Array<{id: string, on: boolean}>} order the server's, weakest first
     * @param {Array<{id: string, version: number, chain: string, sha256: string, name: string, bytes: Uint8Array}>} come @param {any} remote
     */
    function regroup(id, at, order, come, remote) {
      return alone(id, async () => {
        const handle = await datasets.ensureOpen(id); const { engine } = handle; const receipts = await allReceipts(engine);
        const wrong = (n) => refuse('base_changed', 'chain', { n });
        if (!receipts.some((r) => r.version === at.version && r.chain === at.chain)) throw wrong(at.version);
        const work = reader.session();
        try {
          const facts = await inOne(engine, async () => {
            for (const l of come) {
              const read = await reader.open([{ name: l.name, bytes: (await turns.copy(l.bytes)).buffer }]);
              try {
                const there = values(await engine.exec('select nr from _layers where id = ?', [l.id]))[0];
                const nr = there ? Number(there[0]) : Number(values(await engine.exec('select max(nr) + 1 from _layers'))[0][0]);
                // One that was here before and is seen again: what it said then is not all it has said.
                if (there) {
                  await engine.run(`delete from _files where name in (select file from _changes where layer = ${nr} and nr <= ${at.version})`);
                  await engine.run(`delete from _opinions where layer = ${nr} and change <= ${at.version}`); await engine.run(`update _changes set layer = ${HIDDEN}, file = '', author = null, message = null, header = '{}', schemas = '{}', base = null where layer = ${nr} and nr <= ${at.version}`);
                } else await engine.insertRows('_layers', LAYERS, [[nr, l.id, nr, 0]]);
                const taken = values(await engine.exec('select layer, chain from _changes where nr = ?', [l.version]))[0];
                if (l.version > at.version || (taken && (Number(taken[0]) !== HIDDEN || taken[1] !== l.chain))) throw wrong(l.version);
                await engine.run('delete from _changes where nr = ?', [l.version]);
                const names = new Set(values(await engine.exec('select name from _files')).map((r) => r[0])); let file = l.name; for (let i = 2; names.has(file); i++) file = l.name.replace(/(\.[^.]*)?$/, (ext) => ` (${i})${ext}`);
                /** @type {any[]} */ let head = []; await read.rows('layers', (part) => { head = part[0]; });
                const [, , time, author, header, imports, schemas, entries] = head;
                await engine.insertRows('_changes', CHANGES, [[l.version, l.sha256, nr, null, time, author, file, header, imports, schemas, entries, l.chain, null, null, new Date().toISOString()]]);
                const large = Number(values(await engine.exec('select coalesce(max(id), 0) from _large'))[0][0]);
                await read.rows('opinions', (part) => engine.insertRows('_opinions', OPINIONS, part.map(([, path, part2, name, kind, value, long]) => [nr, path, part2, name, kind, value, long ? long + large : null, l.version])));
                await read.rows('large', (part) => engine.insertRows('_large', ['id', 'value'], part.map(([n, value]) => [n + large, value])));
                await dsFiles.put(handle, [{ name: file, type: 'application/json', bytes: l.bytes }]);
              } finally { read.close(); }
            }
            const all = values(await engine.exec('select id from _layers order by place')).map((r) => r[0]); const seen = new Map(order.map((x) => [x.id, x.on]));
            const next = all.filter((x) => !seen.has(x)).concat(order.map((x) => x.id));
            for (const [place, layer] of next.entries()) await engine.run('update _layers set place = ?, off = ? where id = ?', [place, seen.get(layer) ? 0 : 1, layer]);
            await engine.run('delete from _large where id not in (select large from _opinions where large is not null)'); delete handle.longRefs;
            return rebuild(handle, work, Object.assign({ remote, layers: all.length }, come.length ? { from: at.version } : {}));
          });
          await told(id, handle, facts);
        } finally { work.close(); }
      });
    }
    /** What a layer says last of each name among the changes let through, as words to say again. */
    async function wordsOf(engine, layer, which) {
      const got = values(await engine.exec(`select w.path, w.part, w.name, w.kind, coalesce(w.value, l.value) from (${lastSaid(layer, which)}) w left join _large l on l.id = w.large order by w.at`));
      return got.map(([path, part, name, kind, value]) => [path, part, name, kind, kind === 'value' ? JSON.parse(value) : null]);
    }
    // ---- the history (P-806) -------------------------------------------------------------------------------------------------------
    /**
     * What holds in version `b` other than in version `a`, by object and name, with the layers in the order they have now. Only what the
     * changes between them speak of is looked at. A word that is not there is null.
     * @param {string} id @param {number} a @param {number} b
     * @returns {Promise<Array<{path: string, node: string, part: string, name: string, was: any, is: any}>>}
     */
    function compare(id, a, b) {
      return alone(id, async () => {
        const { engine } = await datasets.ensureOpen(id);
        await there(id, engine, a); await there(id, engine, b);
        const between = `exists (select 1 from _opinions k where k.change > ${Math.min(a, b)} and k.change <= ${Math.max(a, b)} and k.path = o.path and k.part = o.part and k.name = o.name)`;
        const at = async (n) => values(await engine.exec(`${holding(`${ON} and o.change <= ${n} and ${between}`, "<> ''")} select h.path, h.part, h.name, h.value, h.large, length(l.value) from held h left join _large l on l.id = h.large where h.top = 1 and h.kind = 'value' order by h.at`));
        const key = (r) => JSON.stringify(r.slice(0, 3)); const was = new Map((await at(a)).map((r) => [key(r), r])); const is = new Map((await at(b)).map((r) => [key(r), r]));
        const word = (r) => (!r ? null : r[4] !== null ? { size: r[5] } : { value: JSON.parse(r[3]) });
        const out = [];
        for (const k of new Set([...was.keys(), ...is.keys()])) {
          const [x, y] = [was.get(k), is.get(k)];
          if (x && y && x[4] === y[4] && (x[4] !== null || same(JSON.parse(x[3]), JSON.parse(y[3])))) continue;
          const [path, part, name] = JSON.parse(k); out.push({ path, part, name, was: word(x), is: word(y) });
        }
        const names = await namesOf(engine, out.flatMap((x) => [x.path].concat(POINTS.has(x.part) ? [x.was, x.is].filter(Boolean).map((w) => w.value) : [])));
        const order = new Map(); for (const x of out) if (!order.has(x.path)) order.set(x.path, order.size);
        return out.map((x) => ({ path: x.path, node: names.get(x.path) || x.path, part: x.part, name: x.name, was: x.was && called(names, x.part, x.was), is: x.is && called(names, x.part, x.is) })).sort((x, y) => order.get(x.path) - order.get(y.path));
      });
    }
    /** What an IFCX file starts with: an id of its own, no person, and the schemas the changes brought. */
    async function head(engine, n, which) {
      const schemas = {};
      for (const [text] of values(await engine.exec(`select c.schemas from _changes c join _layers a on a.nr = c.layer where c.nr <= ${n} and ${which} order by c.nr`))) Object.assign(schemas, JSON.parse(text || '{}'));
      return { header: { id: newId(), ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: '', timestamp: new Date().toISOString() }, schemas };
    }
    /** The words of the table being worked in as the entries of an IFCX file, an object at a time. @returns {Promise<{text: string[], entries: number}>} */
    async function entriesOf(engine) {
      const text = []; let entries = 0; let now = null; let part = null; let out = [];
      const close = () => { if (now === null) return; if (part) out.push('}'); out.push('}'); text.push((entries++ ? ',\n' : '') + out.join('')); out = []; };
      await pages(engine, 'path, part, name, value', 'coalesce(length(value), 0)', (rows) => {
        for (const [path, kind, name, value] of rows) {
          if (path !== now) { close(); now = path; part = null; out = [`{"path":${JSON.stringify(path)}`]; }
          if (!kind) continue;
          if (kind !== part) { out.push(`${part ? '}' : ''},${JSON.stringify(kind)}:{`); part = kind; } else out.push(',');
          out.push(`${JSON.stringify(name)}:${value === null ? 'null' : value}`);
        }
      });
      close();
      return { text, entries };
    }
    const fileOf = (top, text) => new Blob([`{"header":${JSON.stringify(top.header)},"imports":[],"schemas":${JSON.stringify(top.schemas)},"data":[\n`, ...text, '\n]}\n'], { type: 'application/json' });
    /** Fills the table being worked in with objects and their words, each object's together: `words` gives path, part, name, value (null: taken away). */
    async function layOut(engine, objects, words) {
      await scratch(engine, `drop table if exists ${HELD}`);
      await scratch(engine, `create table ${HELD} as with w as (${words}), p as (select path, min(rowid) as first from _opinions o where ${objects} group by path)
        select p.path, coalesce(w.part, '') as part, w.name, w.value from p left join w on w.path = p.path order by p.first, w.part desc, w.at`);
    }
    /**
     * A version as one IFCX file: what the layers that are on say together. What is taken away is left out, but where the object inherits
     * it, since the file would else say that it is there.
     * @param {string} id @param {number} n @returns {Promise<Blob>}
     */
    function asFile(id, n) {
      return alone(id, async () => {
        const { engine } = await datasets.ensureOpen(id); await there(id, engine, n);
        await layOut(engine, `o.path in (${NAMED(n)}) or (o.part = '' and o.change <= ${n} and o.layer in (select nr from _layers a where ${ON}))`,
          `${holding(`${ON} and o.change <= ${n}`, "<> ''")} select h.at, h.path, h.part, h.name, case when h.kind = 'value' then coalesce(h.value, l.value) end as value from held h left join _large l on l.id = h.large
            where h.top = 1 and (h.kind = 'value' or (h.part <> 'inherits' and exists (select 1 from held i where i.path = h.path and i.part = 'inherits' and i.top = 1 and i.kind = 'value')))`);
        const top = await head(engine, n, ON); const { text } = await entriesOf(engine);
        return fileOf(top, text);
      });
    }
    /**
     * Join the versions up to one: each layer is then what it said in it, as one file, and the steps before can be neither shown nor taken
     * back. The model and the version's number and chain stay as they are, so that changes made from it, or later, still fit.
     * @param {string} id @param {number} n
     */
    function squash(id, n) {
      return alone(id, async () => {
        const handle = await datasets.ensureOpen(id); const { engine } = handle; await there(id, engine, n);
        // One's own that have not been sent stay as they are, or they could not be sent.
        const { remote } = handle.meta.ifcx || {}; if (remote && n > remote.synced.version) throw refuse('invalid_change', 'unsent', { n: remote.synced.version });
        const work = reader.session();
        try {
          const facts = await inOne(engine, async () => {
            const names = new Set((await dsFiles.list(id)).map((f) => f.name));
            for (const [layer, layerId, keep, count] of values(await engine.exec(`select a.nr, a.id, max(c.nr), count(*) from _layers a join _changes c on c.layer = a.nr where c.nr <= ${n} group by a.nr`))) {
              const mine = `o.layer = ${layer} and o.change <= ${n}`;
              if (Number(count) > 1) {
                await layOut(engine, `${mine} and o.path in (select path from (${lastSaid(layer, `o.change <= ${n}`)}) where kind <> 'none' union select o.path from _opinions o where ${mine} and o.part = '')`,
                  `select w.at, w.path, w.part, w.name, case when w.kind = 'value' then coalesce(w.value, l.value) end as value from (${lastSaid(layer, `o.change <= ${n}`)}) w left join _large l on l.id = w.large where w.kind <> 'none'`);
                const top = await head(engine, n, `a.nr = ${layer}`); const { text, entries } = await entriesOf(engine);
                const blob = fileOf(top, text); const bytes = new Uint8Array(await blob.arrayBuffer());
                const base = `${String(layerId).replace(/[\\/:*?"<>|]+/g, '_').replace(/\.ifcx$/i, '')}-version-${n}`; let file = base + '.ifcx';
                for (let i = 2; names.has(file); i++) file = `${base} (${i}).ifcx`;
                names.add(file);
                const [sum] = await work.sumsOf([bytes]);
                await engine.run(`delete from _files where kind = 'original' and name in (select file from _changes where layer = ${layer} and nr <= ${n})`);
                await dsFiles.put(handle, [{ name: file, type: 'application/json', bytes }]);
                await engine.run(`update _changes set parent = ? where nr = (select min(nr) from _changes where layer = ${layer} and nr > ${n})`, [sum]);
                await engine.run(`delete from _changes where layer = ${layer} and nr < ${keep}`);
                await engine.run(`update _changes set id = ?, parent = null, time = null, author = null, file = ?, header = ?, imports = '[]', schemas = ?, entries = ?, base = null, message = null where nr = ${keep}`, [sum, file, JSON.stringify(top.header), JSON.stringify(top.schemas), entries]);
              }
              // Of each name the layer's last word, and none that is taken back.
              await engine.run(`delete from _opinions where rowid in (select at from (select o.rowid as at, o.part, o.kind, row_number() over (partition by o.path, o.part, o.name order by o.change desc, o.rowid desc) as last from _opinions o where ${mine}) where last > 1 or (part <> '' and kind = 'none'))`);
              await engine.run(`update _opinions as o set change = ${keep} where ${mine}`);
            }
            await engine.run('delete from _large where id not in (select large from _opinions where large is not null)'); delete handle.longRefs;
            return rebuild(handle, work, { from: n });
          });
          await engine.run('vacuum');
          await told(id, handle, facts);
        } finally { work.close(); }
      });
    }

    /**
     * The words that hold as the layers stand, long values too: of some objects, of some names, or whose text has something in it.
     * @param {string} id @param {{paths?: string[], names?: string[], part?: string, text?: string}} which
     * @returns {Promise<Array<{path: string, part: string, name: string, kind: 'value'|'delete', value: string|null, layer: number}>>} `value` as JSON
     */
    async function held(id, which) {
      const { engine } = await datasets.ensureOpen(id);
      if (!(await has(engine)) || which.paths && !which.paths.length) return [];
      const where = [ON]; const part = which.part || (which.names ? 'attributes' : '');
      if (which.paths) where.push(`o.path in ${among(which.paths)}`);
      if (which.names) where.push(`o.name in (${which.names.map(quote).join(', ')})`);
      const got = values(await engine.exec(`${holding(where.join(' and '), part ? `= ${quote(part)}` : "<> ''")} select h.path, h.part, h.name, h.kind, coalesce(h.value, l.value) as value, h.layer from held h left join _large l on l.id = h.large where h.top = 1${which.text ? ` and instr(coalesce(h.value, l.value, ''), ${quote(which.text)}) > 0` : ''} order by h.at`));
      return got.map(([path, p, name, kind, value, layer]) => ({ path, part: p, name, kind, value: kind === 'value' ? value : null, layer }));
    }
    /** What hangs right under an object and is of one of some classes. @param {string} id @param {string} path @param {string[]} classes @returns {Promise<Array<{path: string, cls: string}>>} */
    async function under(id, path, classes) {
      const { engine } = await datasets.ensureOpen(id);
      return values(await engine.exec(`select d.id, d.etikett from _edges e join data d on d.id = e.mal where e.typ = 'CHILD' and e.kalla = ? and d.etikett in (${classes.map(quote).join(', ')})`, [path])).map(([p, cls]) => ({ path: p, cls }));
    }
    /** Each object's parent, for some objects and all that is over them. @param {string} id @param {string[]} paths @returns {Promise<Map<string, string>>} */
    async function above(id, paths) {
      const { engine } = await datasets.ensureOpen(id);
      return new Map(values(await engine.exec(`with recursive up(at) as (select value from json_each(?) union select e.kalla from _edges e join up on e.mal = up.at where e.typ = 'CHILD') select mal, kalla from _edges where typ = 'CHILD' and mal in (select at from up)`, [JSON.stringify(paths)])).map(([at, over]) => [at, over]));
    }
    /** Whose child an object is as the graph stands, with the layer whose word it is. @param {string} id @param {string} path @returns {Promise<Array<{path: string, name: string, layer: number}>>} */
    async function parents(id, path) {
      const { engine } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return [];
      const got = values(await engine.exec(`${holding(`${ON} and o.path in (select kalla from _edges where typ = 'CHILD' and mal = ${quote(path)})`, "= 'children'")} select path, name, layer from held where top = 1 and kind = 'value' and value = ?`, [JSON.stringify(path)]));
      return got.map(([from, name, layer]) => ({ path: from, name, layer }));
    }
    /** Of a change's words, those that do not show since a layer over it says something of the same: the ids of those layers. @param {string} id @param {number} n the version @returns {Promise<string[]>} */
    async function overruled(id, n) {
      const { engine } = await datasets.ensureOpen(id);
      return values(await engine.exec(`${holding(`${ON} and o.path in (select path from _opinions where change = ${Number(n)})`, "<> ''")} select distinct b.id from _opinions o join held h on h.path = o.path and h.part = o.part and h.name = o.name and h.top = 1 join _layers a on a.nr = o.layer join _layers b on b.nr = h.layer
        where o.change = ${Number(n)} and b.place > a.place`)).map((r) => r[0]);
    }

    /**
     * Whether a change that lies last among the opinions can be there. First what the same layer has got since the change's base: another
     * value for the same name, or an object that one of them took away and the other changed. Then the objects it hangs or lets inherit:
     * they are there, none has two parents, and nothing goes in a ring. All conflicts are told at once.
     * @param {any} engine @param {any} work @param {{layer: number, base: number, latest: number, nr: number}} at @param {any[]} receiptsBefore
     */
    async function judge(engine, work, at, receiptsBefore) {
      const rows = async (sql) => values(await engine.exec(sql));
      const conflicts = []; const taken = new Set(); const key = (r) => JSON.stringify([r[0], r[1], r[2]]);
      const asSaid = async (word) => {
        if (!word || !word[0]) return { missing: true };
        if (word[0] !== 'value') return word[0] === 'none' ? { withdrawn: true } : { deleted: true };
        return word[1].length > LARGE ? { sha256: (await work.sums([word[1]]))[0], size: word[1].length } : { value: JSON.parse(word[1]) };
      };
      const add = async (reason, r, base, theirs, ours, change) => {
        const by = change ? receiptsBefore.find((x) => x.version === change) : null;
        conflicts.push({ reason, path: r[0], part: r[1], name: r[2], base, theirs, ours, version: by ? by.version : null, author: by ? by.author : null });
      };
      const mine = `o.rowid > ${at.row}`; const theirs = `o.layer = ${at.layer} and o.change > ${at.base} and o.change <= ${at.latest}`;
      if (at.base < at.latest) {
        const say = (when) => `select path, part, name, kind, text, change from (select o.path, o.part, o.name, o.kind, coalesce(o.value, l.value) as text, o.change, row_number() over (partition by o.path, o.part, o.name order by o.change desc, o.rowid desc) as last from _opinions o left join _large l on l.id = o.large where ${when}) where last = 1 and part <> ''`;
        const both = await rows(`with t as (${say(theirs)}), b as (${say(`o.layer = ${at.layer} and o.change <= ${at.base}`)}), m as (${say(mine)})
          select m.path, m.part, m.name, m.kind, m.text, t.kind, t.text, t.change, b.kind, b.text from m join t using (path, part, name) left join b using (path, part, name)`);
        for (const r of both) {
          const agree = (k, a, k2, b) => k === k2 && (k !== 'value' || a === b || same(JSON.parse(a), JSON.parse(b)));
          // The same new word, or a word of theirs that is what the base had.
          if (agree(r[3], r[4], r[5], r[6]) || agree(r[5], r[6], r[8], r[9])) continue;
          taken.add(key(r));
          await add((r[3] === 'delete') !== (r[5] === 'delete') ? 'deleted' : 'value', r, await asSaid([r[8], r[9]]), await asSaid([r[5], r[6]]), await asSaid([r[3], r[4]]), r[7]);
        }
      }
      const hangs = Number((await rows(`select count(*) from _opinions o where ${mine} and o.part in ('children', 'inherits')`))[0][0]);
      const moved = at.base < at.latest ? Number((await rows(`select count(*) from _opinions o where ${theirs} and o.part = 'children'`))[0][0]) : 0;
      if (hangs || moved) {
        const [base, own, all, mineOnly] = [`o.change <= ${at.base}`, `o.change <= ${at.base} or (${theirs})`, `o.change <= ${at.nr}`, `o.change <= ${at.base} or (${mine})`];
        // Made from the latest there is nothing to meet: what the change makes of the tree is all of it.
        for (const [name, which] of at.base < at.latest ? [['_tree_base', base], ['_tree_own', own], ['_tree_mine', mineOnly], ['_tree_all', all]] : [['_tree_mine', all]]) {
          await scratch(engine, `drop table if exists ${name}`);
          await scratch(engine, `create table ${name} as ${holding(which, "in ('children', 'inherits')")} select path, part, name, json_extract('[' || value || ']', '$[0]') as target from held where top = 1 and kind = 'value' and value is not null`);
          await engine.run(`create index ${name}_target on ${name} (part, target)`);
        }
        // Hung or inherited by a name nobody has said anything of.
        const loose = (await rows(`select o.path, o.part, o.name, json_extract('[' || o.value || ']', '$[0]') as target from _opinions o where ${mine} and o.part in ('children', 'inherits') and o.kind = 'value' and not exists (select 1 from _opinions x where x.path = target and coalesce(x.kind, '') <> 'none')`))[0];
        if (loose) throw refuse('dangling_reference', 'dangling', { path: loose[3], from: loose[0], name: loose[2] }, { path: loose[3] });
        if (at.base < at.latest) {
          // An object is gone when the way up from it ends in one that had a parent and has none; what is said of it, or hung in it, was said in vain.
          const gone = (tree, words) => `with recursive word as (select path, part, name, kind, value from (select o.path, o.part, o.name, o.kind, o.value, row_number() over (partition by o.path, o.part, o.name order by o.change desc, o.rowid desc) as last from _opinions o where ${words}) where last = 1 and kind = 'value'),
            said(path, part, name, about) as (select path, part, name, path from word union select path, part, name, json_extract('[' || value || ']', '$[0]') from word where part = 'children'),
            up(start, at) as (select distinct about, about from said union select up.start, t.path from up join ${tree} t on t.part = 'children' and t.target = up.at)
            select distinct s.path, s.part, s.name, (select coalesce(o.value, l.value) from _opinions o left join _large l on l.id = o.large where ${words} and o.path = s.path and o.part = s.part and o.name = s.name order by o.change desc limit 1), (select max(o.change) from _opinions o where ${words} and o.path = s.path and o.part = s.part and o.name = s.name),
              (select max(o.change) from _opinions o join _tree_base b on b.part = 'children' and b.target = up.at and b.path = o.path and b.name = o.name where o.part = 'children' and o.layer = ${at.layer} and o.change > ${at.base} and o.change <= ${at.latest})
            from up join said s on s.about = up.start where not exists (select 1 from ${tree} t where t.part = 'children' and t.target = up.at) and exists (select 1 from _tree_base b where b.part = 'children' and b.target = up.at)`;
          const wordAt = async (r) => asSaid((await rows(`select kind, coalesce(o.value, l.value) from _opinions o left join _large l on l.id = o.large where o.layer = ${at.layer} and o.change <= ${at.base} and o.path = ${quote(r[0])} and o.part = ${quote(r[1])} and o.name = ${quote(r[2])} order by o.change desc, o.rowid desc limit 1`))[0]);
          for (const [tree, words, ours] of [['_tree_own', mine, true], ['_tree_mine', theirs, false]]) {
            for (const r of await rows(gone(tree, words))) {
              if (taken.has(key(r))) continue;
              const said = await asSaid(['value', r[3]]); const was = await wordAt(r);
              // Changed there and back again is no change of theirs.
              if (!ours && same(was, said)) continue;
              taken.add(key(r));
              await add('deleted', r, was, ours ? { deleted: true } : said, ours ? said : { deleted: true }, ours ? r[5] : r[4]);
            }
          }
        }
        // What the change hangs or lets show: one parent each, and no way up that comes back.
        const names = `select path, part, name from _opinions o where ${mine} and o.part in ('children', 'inherits')`;
        const hung = (tree) => `select t.path, t.part, t.name, t.target from ${tree} t join (${names}) m using (path, part, name)`;
        const twice = (tree) => rows(`select h.path, h.part, h.name, h.target from (${hung(tree)}) h where h.part = 'children' and (select count(distinct t.path) from ${tree} t where t.part = 'children' and t.target = h.target) > 1`);
        const ring = (tree) => rows(`with recursive up(part, start, at) as (select part, target, path from (${hung(tree)}) union select up.part, up.start, t.path from up join ${tree} t on t.part = up.part and t.target = up.at) select h.path, h.part, h.name, h.target from (${hung(tree)}) h where exists (select 1 from up where up.part = h.part and up.start = h.target and up.at = h.target)`);
        for (const [what, reason] of [[twice, 'parent'], [ring, 'tree']]) {
          const alreadyMine = (await what('_tree_mine'))[0];
          if (alreadyMine) throw refuse('tree', reason, { path: alreadyMine[3] }, { path: alreadyMine[3] });
          for (const r of at.base < at.latest ? await what('_tree_all') : []) {
            if (taken.has(key(r))) continue;
            taken.add(key(r));
            const parent = async (tree, not) => { const x = (await rows(`select path from ${tree} t where t.part = ${quote(r[1])} and t.target = ${quote(r[3])} and t.path <> ${quote(not)}`))[0]; return x ? { value: x[0] } : { missing: true }; };
            const other = reason === 'parent' ? await parent('_tree_all', r[0]) : { missing: true };
            const by = (await rows(`select max(o.change) from _opinions o where o.change > ${at.base} and o.change <= ${at.latest} and o.part = ${quote(r[1])} and ${reason === 'parent' ? `o.path = ${quote(other.value)} and o.kind = 'value' and o.value = ${quote(JSON.stringify(r[3]))}` : "o.kind = 'value'"}`))[0][0];
            // Told of the object itself: whose child it was, and whose each of them makes it.
            await add(reason, [r[3], r[1], ''], await parent('_tree_base', ''), other, { value: r[0] }, by);
          }
        }
        for (const name of TREES) await scratch(engine, `drop table if exists ${name}`);
      }
      if (conflicts.length) { const latest = receiptsBefore[receiptsBefore.length - 1]; throw refuse('version_conflict', conflicts.length === 1 ? 'conflict.one' : 'conflict', { n: conflicts.length }, { conflicts, latest: { version: latest.version, chain: latest.chain } }); }
    }
    const quote = (v) => `'${String(v).replace(/'/g, "''")}'`;

    const MESSAGE = 500;
    const inShort = (message) => String(message || '').trim().slice(0, MESSAGE) || null;
    /** What is written about a version, or nothing any more: outside the sums, so that a name can go and the chain still holds. @param {string} id @param {number} n @param {string} message */
    async function setMessage(id, n, message) {
      const { engine } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return;
      await engine.run('update _changes set message = ? where nr = ?', [inShort(message), n]);
      await datasets.save(id);
    }

    /**
     * The graph with its layers and history as nodes and edges beside the objects (P-807), as two tables to ask: a `Layer` with its place
     * (1 is the weakest), a `Change` (a version) IN_LAYER of it and AFTER the one before, a `Value` for each word that a change SAYS and
     * that is ABOUT an object, and HOLDS from an object to the words that hold. A long value is given by its size. The tables are
     * temporary: the connection's own, never saved, and made anew when the layers have changed.
     * @param {string} id @returns {Promise<{nodes: string, edges: string}|null>} null in a copy that left the layers behind
     */
    async function asTables(id) {
      const { engine, meta } = await datasets.ensureOpen(id);
      if (!(await has(engine))) return null;
      const names = Object.entries(((meta.ifcx || {}).remote || {}).names || {}); const layer = names.length ? `case a.id ${names.map(([k, v]) => `when ${quote(k)} then ${quote(v)}`).join(' ')} else a.id end` : 'a.id';
      const made = { nodes: '_ifcx_nodes', edges: '_ifcx_edges' };
      const key = String((await engine.exec(`select (select count(*) || ' ' || coalesce(max(rowid), 0) from _opinions) || ' ' || (select max(nr) || ' ' || coalesce(sum(length(message)), 0) from _changes) || ' ' || (select group_concat(id || ' ' || place || ' ' || off) from _layers) || ' ' || (select count(*) from data)`))[0].values[0][0]);
      await engine.run('create temp table if not exists _ifcx_made(said text)');
      const was = await engine.exec('select said from _ifcx_made');
      if (was[0] && was[0].values.length && was[0].values[0][0] === key) return made;
      for (const sql of ['drop table if exists temp._ifcx_nodes', 'drop table if exists temp._ifcx_edges', 'delete from _ifcx_made']) await engine.run(sql);
      await engine.run(`create temp table _ifcx_nodes as select id, etikett, namn, egenskaper from data
        union all select 'layer:' || id, 'Layer', ${layer}, json_object('place', place + 1, 'on', json(case off when 0 then 'true' else 'false' end)) from _layers a
        union all select 'change:' || c.nr, 'Change', coalesce(c.message, nullif(c.file, ''), ''), json_object('version', c.nr, 'layer', ${layer}, 'author', c.author, 'claimed', c.time, 'received', c.received, 'message', c.message, 'base', c.base, 'chain', c.chain) from _changes c left join _layers a on a.nr = c.layer
        union all select 'value:' || w.at, 'Value', w.name, json_object('name', w.name, 'part', w.part, 'kind', w.kind, 'value', json(coalesce(w.value, 'null')), 'said', coalesce(w.value, 'large:' || w.large, w.kind), 'size', w.size, 'layer', w.layer, 'version', w.change, 'last', json(case w.last when 1 then 'true' else 'false' end))
          from (select o.rowid as at, o.name, o.part, o.kind, o.value, o.large, o.change, ${layer} as layer, length(l.value) as size, row_number() over (partition by o.layer, o.path, o.part, o.name order by o.change desc, o.rowid desc) as last from _opinions o join _layers a on a.nr = o.layer left join _large l on l.id = o.large where o.part <> '') w`);
      await engine.run(`create temp table _ifcx_edges as select id, kalla, mal, typ, egenskaper from _edges
        union all select 'in:' || c.nr, 'change:' || c.nr, 'layer:' || a.id, 'IN_LAYER', '{}' from _changes c join _layers a on a.nr = c.layer
        union all select 'after:' || c.nr, 'change:' || c.nr, 'change:' || (select max(b.nr) from _changes b where b.nr < c.nr), 'AFTER', '{}' from _changes c where c.nr > (select min(nr) from _changes)
        union all select 'says:' || rowid, 'change:' || change, 'value:' || rowid, 'SAYS', '{}' from _opinions where part <> ''
        union all select 'about:' || rowid, 'value:' || rowid, path, 'ABOUT', '{}' from _opinions where part <> ''
        union all select 'holds:' || at, path, 'value:' || at, 'HOLDS', '{}' from (${holding(ON, "<> ''")} select at, path from held where top = 1 and kind = 'value')`);
      for (const [name, on] of [['_ifcx_n', '_ifcx_nodes(id)'], ['_ifcx_l', '_ifcx_nodes(etikett)'], ['_ifcx_k', '_ifcx_edges(kalla, typ)'], ['_ifcx_m', '_ifcx_edges(mal, typ)']]) await engine.run(`create index temp.${name} on ${on}`);
      await engine.run('insert into _ifcx_made values (?)', [key]);
      return made;
    }

    /** The file of a change as it came. @param {string} id @param {string} changeId @returns {Promise<{name: string, bytes: Uint8Array}|null>} */
    async function changeFile(id, changeId) {
      const { engine } = await datasets.ensureOpen(id);
      const found = (await has(engine)) ? values(await engine.exec('select file from _changes where id = ?', [changeId]))[0] : null;
      const got = found ? await dsFiles.read(id, String(found[0])) : null;
      return got ? { name: String(found[0]), bytes: got.bytes } : null;
    }
    /** Whether the layers hold anything that looks like personal data (an author's address), for the review before sharing. */
    async function personal(engine) {
      if (!(await has(engine))) return false;
      const n = async (table, where) => Number(values(await engine.exec(`select count(*) from ${table} where ${where}`))[0][0]);
      return (await n('_changes', 'dm_has_personal(header) = 1 or dm_has_personal(file) = 1 or dm_has_personal(message) = 1') + await n('_opinions', 'dm_has_personal(value) = 1')) > 0;
    }
    /** The files of a copy under other names. @param {any} engine @param {Map<string, string>} names */
    async function rename(engine, names) {
      if (!(await has(engine))) return;
      for (const [old, name] of names) for (const [table, column] of [['_changes', 'file'], ['_layers', 'id']]) await engine.run(`update ${table} set ${column} = ? where ${column} = ?`, [name, old]);
    }
    /** The layers taken out of a copy that is to be shared without its originals: the graph stays, and the copy says so. */
    async function forget(engine) {
      if (!(await has(engine))) return;
      for (const table of TABLES) await engine.run(`drop table if exists ${table}`);
      const facts = values(await engine.exec("select value from _meta where key = 'ifcx'"))[0];
      if (facts) await engine.run("update _meta set value = ? where key = 'ifcx'", [JSON.stringify(Object.assign(JSON.parse(facts[0]), { left: true }))]);
    }
    return { TABLES, replay, create, factsOf, layers, changes, opinions, inherited, changeFile, receipts, addChange, undo, goBack, settle, anchor, known, rebase, regroup, names: async (id, ids) => namesOf((await datasets.ensureOpen(id)).engine, ids), compare, asFile, squash, firstOf, asTables, setFacts, write, newId, held, under, above, parents, overruled, setMessage, version, shapes, arrange, disagreements, personal, rename, forget };
  });
})();
