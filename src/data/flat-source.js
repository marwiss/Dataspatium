// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lägenhet från annan fil (P-3340, core 1.179.0's append_flat): the flats another IFC file holds, and whether the file of a flat fetched
 * before has changed since. `prepare` reads a file's zones and rooms with their outlines (data/ifc-step's worker, no Python), once for
 * each version of it; `resolve` then names them for a step without waiting, so that the step's refs are counted as the core counts them:
 * the flat, then its rooms. `marksOf` finds what of a model was fetched, from the references the core wrote (an IfcLibraryReference whose
 * Location is a print of what the file said), and `stateOf` what has changed, which the core's read_flat_sources tells (Python). Neither
 * is asked before the person chooses something of such a flat.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/flat-source', ['data/datasets', 'data/model', 'data/ifc-step', 'data/type-library', 'data/step-attr'], (datasets, model, step, libraries, attr) => {
    const PRINT = 'ni:///sha-256;';
    /** @typedef {{guid: string, name: string, called: string, storey: string, frame: {origin: number[], angle: number}|null, ring: number[][]|null}} Room */
    /** @typedef {{stamp: string, rooms: Map<string, Room>, zones: Array<{guid: string, name: string, rooms: string[]}>}} Source */
    /** What was read of each file, and what is being read. @type {Map<string, Source>} */ const held = new Map(); /** @type {Map<string, Promise<Source>>} */ const reading = new Map();
    /** @param {string} id */
    const stampOf = async (id) => (libraries.isRemote(id) ? 'remote|' + libraries.remoteVersion(id) : String(await datasets.version(id)));

    /** The flats of a file as it is now. @param {string} id a model of the workspace, or a library of the server @returns {Promise<Source>} */
    async function prepare(id) {
      const stamp = await stampOf(id); const had = held.get(id); if (had && had.stamp === stamp) return had;
      const key = id + '|' + stamp; let job = reading.get(key);
      if (!job) { job = read(id, stamp).finally(() => { reading.delete(key); }); reading.set(key, job); }
      const got = await job; held.set(id, got); return got;
    }
    /** @param {string} id @param {string} stamp @returns {Promise<Source>} */
    async function read(id, stamp) {
      const bytes = await libraries.fileOf(id); if (!bytes) throw new Error(D.t('flatin.err.file'));
      const [said, plan] = [await step.structures(bytes), await step.plan(bytes)]; const rooms = /** @type {Map<string, Room>} */ (new Map()); const guidOf = new Map();
      const is = (/** @type {any} */ x, /** @type {RegExp} */ re) => !!said.nodes[x] && re.test(said.nodes[x].c);
      for (const [x, n] of Object.entries(said.nodes)) if (/^IfcSpace$/i.test(n.c) && n.g) { guidOf.set(Number(x), n.g); rooms.set(n.g, { guid: n.g, name: n.n || '', called: '', storey: '', frame: null, ring: null }); }
      for (const s of plan.storeys) for (const o of s.outlines || []) {
        const r = rooms.get(o.guid || guidOf.get(Number(o.id))); if (!r || !/^IfcSpace$/i.test(o.type) || !o.rings || !o.rings.length) continue;
        Object.assign(r, { called: o.called || '', storey: s.name || '', frame: s.frame || null, ring: o.rings[0] });
      }
      const zones = new Map();
      for (const [z, r] of said.structures.zones || []) if (is(z, /^IfcZone$/i) && is(r, /^IfcSpace$/i) && said.nodes[z].g) { if (!zones.has(z)) zones.set(z, { guid: said.nodes[z].g, name: said.nodes[z].n || '', rooms: [] }); zones.get(z).rooms.push(guidOf.get(Number(r))); }
      const by = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
      return { stamp, rooms: new Map([...rooms].sort((a, b) => by.compare(a[1].name, b[1].name))), zones: [...zones.values()].sort((a, b) => by.compare(a.name, b.name)) };
    }
    /** What of a file is read already, or null. @param {string} id */
    const get = (id) => held.get(String(id)) || null;

    /**
     * The rooms and zones a step names, by GlobalId or by a name that only one has, as the core finds them; an error in the core's words when
     * there is none, and the names there are, since an AI has to choose. @param {string} id @param {string[]} given
     * @returns {{named: string[], rooms: Room[]}} named: the GlobalIds for the step; rooms: every room it fetches
     */
    function resolve(id, given) {
      const src = held.get(String(id)); if (!src) throw new Error('the rooms of the library are not read yet: try the step again');
      const rooms = /** @type {Map<string, Room>} */ (new Map()); const named = [];
      for (const raw of given) {
        const x = String(raw).trim(); let hits = /** @type {any[]} */ (src.zones.filter((z) => z.guid === x)); if (!hits.length && src.rooms.has(x)) hits = [src.rooms.get(x)];
        if (!hits.length) hits = src.zones.filter((z) => z.name === x); if (!hits.length) hits = [...src.rooms.values()].filter((r) => r.name === x || r.called === x);
        if (hits.length !== 1) {
          const list = (src.zones.length ? src.zones : [...src.rooms.values()]).slice(0, 20).map((r) => `${r.name || '-'} (${r.guid})`).join(', ');
          throw new Error(hits.length ? `the library has ${hits.length} rooms or zones named '${x}'; give the one's GlobalId: ${hits.slice(0, 10).map((h) => h.guid).join(', ')}` : `the library has no room or zone named '${x}'${list ? '; it has ' + list : ''}`);
        }
        const hit = hits[0]; named.push(hit.guid); const all = hit.rooms ? hit.rooms.map((/** @type {string} */ g) => src.rooms.get(g)) : [hit];
        if (!all.length) throw new Error(`the zone '${hit.name}' in the library has no rooms`);
        for (const r of all) rooms.set(r.guid, r);
      }
      const on = new Set([...rooms.values()].map((r) => r.storey).filter(Boolean)); if (on.size > 1) throw new Error(`the rooms lie in ${on.size} storeys in the library; a flat is fetched a storey at a time`);
      return { named: Array.from(new Set(named)), rooms: [...rooms.values()] };
    }
    /** How many refs a step gives: the flat and each of its rooms. @param {any} op */
    const refsOf = (op) => { try { return 1 + resolve(op.library, op.rooms).rooms.length; } catch (_err) { return 1 + (op.rooms || []).length; } };
    /** The box round rooms in their storey's plane: least x and y, most x and y. @param {Room[]} rooms @returns {number[]} */
    const boxOf = (rooms) => { const pts = rooms.flatMap((r) => r.ring || []); return [0, 1].map((k) => Math.min(...pts.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...pts.map((p) => p[k])))); };
    const turned = (/** @type {number[]} */ p, /** @type {number} */ a) => [Math.cos(a) * p[0] - Math.sin(a) * p[1], Math.sin(a) * p[0] + Math.cos(a) * p[1]];
    /**
     * The rooms' outlines where the core lays them, in the plane of the storey they are laid in. @param {Room[]} rooms with their outlines
     * @param {{at?: number[]|null, anchor?: number[]|null, rotation?: number|null}} op @param {((p: number[]) => number[])|null} [toPlan] a point of the project in that plane, for a flat laid where it lies in its file; without it nothing then
     * @returns {number[][][]}
     */
    function laid(rooms, op, toPlan) {
      if (!rooms.length || rooms.some((r) => !r.ring || !r.frame) || (!op.at && !toPlan)) return []; const a = op.anchor || boxOf(rooms).slice(0, 2); const turn = (Number(op.rotation) || 0) * Math.PI / 180; const at = op.at;
      return rooms.map((r) => /** @type {number[][]} */ (r.ring).map((p) => {
        const d = turned([p[0] - a[0], p[1] - a[1]], turn); if (at) return [at[0] + d[0], at[1] + d[1]];
        const f = /** @type {{origin: number[], angle: number}} */ (r.frame); const w = turned([a[0] + d[0], a[1] + d[1]], f.angle); return /** @type {(p: number[]) => number[]} */ (toPlan)([f.origin[0] + w[0], f.origin[1] + w[1], 0]).slice(0, 2);
      }));
    }
    /** A step's rooms as the drawing of what waits has them (viz/ol-storey draftOf); none before its file is read. @param {any} op @param {((p: number[]) => number[])|null} [toPlan] @returns {Array<{outline: number[][], label: string, ref: string|null}>} */
    function drawn(op, toPlan) {
      if (!held.has(String(op.library))) return [];
      try { const rooms = resolve(op.library, op.rooms).rooms.filter((r) => r.ring && r.frame); return laid(rooms, op, toPlan).map((outline, i) => ({ outline, label: rooms[i].name, ref: (op.refs || [])[i + 1] || null })); } catch (_err) { return []; }
    }
    /** What a step fetches, by name. @param {any} op @returns {string} */
    function nameOf(op) {
      const src = held.get(String(op.library)); if (!src) return (op.rooms || []).join(', ');
      return (op.rooms || []).map((/** @type {string} */ g) => { const x = src.zones.find((z) => z.guid === g) || src.rooms.get(g); return (x && x.name) || g; }).join(', ');
    }
    /** Reads the files that steps fetch flats from, before the steps are made. @param {Array<{tool?: string, library?: any}>} steps */
    async function ready(steps) {
      for (const id of new Set((steps || []).filter((x) => x && /^(model\.)?append_flat$/.test(String(x.tool)) && x.library).map((x) => String(x.library)))) {
        if (libraries.isRemote(id) || await datasets.get(id).catch(() => null)) await prepare(id).catch((err) => { D.log('flat-source', err); });
      }
    }

    // ---- a flat fetched before ----
    /** The marks of each model, by its version. @type {Map<string, {stamp: string, marks: Promise<Marks>}>} */ const marked = new Map();
    /** An entity's arguments, its texts as they are read. @param {string} cls @param {string} text */
    const argsOf = (cls, text) => { const rec = attr.parseRecord(`#1=${cls}(${text});`); return rec ? rec.args.map((/** @type {any} */ a) => { try { return attr.parseValue(a.text); } catch (_err) { return null; } }) : []; };
    /**
     * What of a model was fetched as flats: `of`, the STEP id of each thing with the flats (assemblies, or zones) it is of, a flat of itself, and
     * `from`, the name of each flat's file and the version of it that was written. Read from the rows of the dataset, once for each version of it.
     * @typedef {{of: Map<number, number[]>, from: Map<number, {library: string, version: string}>}} Marks
     * @param {string} id @returns {Promise<Marks>}
     */
    async function marksOf(id) {
      const stamp = String(await datasets.version(id)); const had = marked.get(id); if (had && had.stamp === stamp) return had.marks;
      const mine = { stamp, marks: find(id) }; marked.set(id, mine); return mine.marks;
    }
    /** @param {string} id @returns {Promise<Marks>} */
    async function find(id) {
      const out = /** @type {Map<number, number[]>} */ (new Map()); const from = new Map(); const bare = (/** @type {any} */ text) => String(text).replace(/'(?:[^']|'')*'/g, '');
      const refs = new Map((await model.rowsOf(id, `select id, attribut from _entities where upper(typ) = 'IFCLIBRARYREFERENCE' and attribut like '%${PRINT}%'`)).map((r) => [Number(r.id), Number((/#(\d+)\s*$/.exec(bare(r.attribut)) || [])[1]) || 0])); if (!refs.size) return { of: out, from };
      // IFC2X3 has the references in the library, and later schemas the library in the reference.
      const files = new Map(); const text = (/** @type {any} */ v) => (v && v.k === 'typed' ? text(v.v) : v && v.k === 'str' ? String(v.v) : '');
      for (const r of await model.rowsOf(id, "select id, attribut from _entities where upper(typ) = 'IFCLIBRARYINFORMATION'")) { const a = argsOf('IFCLIBRARYINFORMATION', String(r.attribut)); files.set(Number(r.id), { library: text(a[0]), version: text(a[1]) }); for (const m of bare(r.attribut).matchAll(/#(\d+)/g)) if (refs.get(Number(m[1])) === 0) refs.set(Number(m[1]), Number(r.id)); }
      const whole = new Map((await model.rowsOf(id, "select id, upper(typ) as typ from _entities where upper(typ) in ('IFCELEMENTASSEMBLY', 'IFCZONE')")).map((r) => [Number(r.id), String(r.typ)]));
      for (const r of await model.rowsOf(id, "select attribut from _entities where upper(typ) = 'IFCRELASSOCIATESLIBRARY'")) {
        const all = [...String(r.attribut).replace(/'(?:[^']|'')*'/g, '').matchAll(/#(\d+)/g)].map((m) => Number(m[1])); if (!refs.has(all[all.length - 1])) continue;
        const things = all.slice(0, -1).filter((x) => x); const made = things.filter((x) => whole.get(x) === 'IFCELEMENTASSEMBLY'); const flats = made.length ? made : things.filter((x) => whole.has(x)); if (!flats.length) continue;
        const file = files.get(refs.get(all[all.length - 1])); if (file) for (const x of flats) from.set(x, file);
        for (const x of things) out.set(x, Array.from(new Set((out.get(x) || []).concat(made.includes(x) ? [x] : flats))));
      }
      return { of: out, from };
    }
    /** The models a flat's file can be: those of its name, other than the model itself. @param {string} id @param {string} name */
    const filesNamed = async (id, name) => (await libraries.models(id)).filter((/** @type {any} */ x) => x.name === name);
    /** The answer for a model as it and its files are now. @type {Map<string, {key: string, got: Promise<any>}>} */ const answers = new Map();
    /**
     * Whether the files of a model's flats have changed since: the core's read_flat_sources, with the files of the workspace that have the names it
     * wrote; of several with one name the one that holds the flat. Python starts, when it does not run. @param {string} id @returns {Promise<{count: number, changed: number, flats: any[]}>}
     */
    async function stateOf(id) {
      const bare = await ask(id, []); const names = Array.from(new Set(bare.flats.map((/** @type {any} */ f) => String(f.library)))); const files = [];
      for (const name of names) { const same = await filesNamed(id, name); if (same.length) files.push({ id: (await holding(id, same)) || same[0].id, name }); }
      return files.length ? ask(id, files) : bare;
    }
    /** @param {string} id @param {Array<{id: string, name: string}>} files */
    async function ask(id, files) {
      const key = (await Promise.all([id, ...files.map((f) => f.id)].map(async (x) => `${x}:${await datasets.version(x)}`))).join('|'); const at = id + (files.length ? '' : '|bare'); const had = answers.get(at); if (had && had.key === key) return had.got;
      const got = D.ensure(['recipes'], () => D.require('data/ifc-ops').coreRead('read_flat_sources', [id, ...files.map((f) => f.id)], { names: files.map((f) => f.name) })); answers.set(at, { key, got }); got.catch(() => { if ((answers.get(at) || {}).got === got) answers.delete(at); }); return got;
    }
    /** Which of several files holds something that the model's flats were made of. @param {string} id @param {Array<{id: string}>} files */
    async function holding(id, files) {
      if (files.length < 2) return files[0].id; const guids = new Set((await model.rowsOf(id, `select attribut from _entities where upper(typ) = 'IFCLIBRARYREFERENCE' and attribut like '%${PRINT}%'`)).flatMap((r) => String(r.attribut).match(/'[0-3][0-9A-Za-z_$]{21}'/g) || []).map((x) => x.slice(1, -1)));
      for (const f of files) { const some = [...guids].slice(0, 400).map((g) => `'${g}'`).join(','); if (some && (await model.rowsOf(f.id, `select 1 as n from data where guid in (${some}) limit 1`)).length) return f.id; } return null;
    }
    /**
     * What can be said of a flat's file without Python: `not_open` when no model of the workspace has its name, `same` when the one there is has not
     * been changed since the flat was fetched (the version the core wrote is when it was last changed), else null. @param {string} id @param {{library: string, version: string}} file
     */
    async function quickly(id, file) {
      const same = await filesNamed(id, file.library); if (!same.length) return 'not_open'; if (same.length > 1) return null;
      const meta = await datasets.get(same[0].id).catch(() => null); const at = meta && meta.updatedAt ? new Date(meta.updatedAt) : null;
      return at && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 16).replace('T', ' ') === file.version ? 'same' : null;
    }
    return { prepare, get, resolve, refsOf, boxOf, laid, drawn, nameOf, ready, marksOf, quickly, stateOf };
  });
})();
