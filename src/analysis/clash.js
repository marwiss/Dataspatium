// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kollisionskontroll: set A against set B, within one IFC model or across two, or a model and its linked models against each other
 * (P-272), on the triangles the IFC engine makes of the files (the same as the 3D view's), in the IFC worker with
 * analysis/clash-core. Every file lies where the 3D view puts it (data/model-links placedFiles), in the host's coordinates. The
 * result is a list of pairs with both elements, the kind, the depth or the distance and a point in the host's coordinates (Z up,
 * metres). From it come a table, a mark in the model view, and BCF topics, one per pair or per group with a viewpoint, as a file or
 * on the server.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash', ['data/datasets', 'data/model', 'engines/ifc-said', 'data/bcf-xml', 'analysis/clash-triage', 'data/model-links', 'data/federation', 'analysis/clash-sides', 'analysis/clash-coverings', 'analysis/profile-insulation', 'data/element-standing', 'analysis/clash-wholes'], (datasets, model, ifc, bcfXml, triage, links, fed, conditions, coverings, inProfile, standing, wholes) => {
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const KINDS = ['intersection', 'contained', 'clearance', 'twin', 'space'];
    const MODES = ['intersection', 'clearance'];
    /** Elements without a body of their own, which never clash. */
    const LEFT_OUT = ['IfcOpeningElement', 'IfcOpeningStandardCase', 'IfcVirtualElement', 'IfcAnnotation'];
    const APART = new Set(LEFT_OUT.map((x) => x.toUpperCase()));
    // The severity first, and the sorting's other answers last (UL-124), so that the table is worked from the top.
    const COLUMNS = [
      { name: 'allvar', type: 'text' },
      { name: 'a_id', type: 'integer' }, { name: 'a_guid', type: 'text' }, { name: 'a_typ', type: 'text' }, { name: 'a_namn', type: 'text' },
      { name: 'b_id', type: 'integer' }, { name: 'b_guid', type: 'text' }, { name: 'b_typ', type: 'text' }, { name: 'b_namn', type: 'text' },
      { name: 'slag', type: 'text' }, { name: 'djup_mm', type: 'number' }, { name: 'avstand_mm', type: 'number' },
      { name: 'x', type: 'number' }, { name: 'y', type: 'number' }, { name: 'z', type: 'number' }, { name: 'nyckel', type: 'text' },
      { name: 'disciplin_a', type: 'text' }, { name: 'disciplin_b', type: 'text' }, { name: 'flyttas', type: 'text' }, { name: 'granskas', type: 'boolean' },
      { name: 'grupp', type: 'text' }, { name: 'prov', type: 'text' }, { name: 'fil_a', type: 'text' }, { name: 'fil_b', type: 'text' },
    ];
    /**
     * A clash's key, the same each time the check runs (UL-124): hard (intersection or contained, which a small move turns into each
     * other), clearance or space (`b` stands in the service space of `a`, P-1604), and the two elements' GlobalIds in sorted order (an element without one by its model and id). Across files
     * each has its file's mark too (fileKeys), since two files may hold the same GlobalId. Its BCF topic's guid comes from it, so a
     * new run gives the same topics, not new ones.
     * @param {any} c @returns {string}
     */
    function keyOf(c) {
      const across = c.a.file && c.b.file && c.a.datasetId !== c.b.datasetId;
      const side = (x) => (across ? `${x.guid || '#' + x.id}@${x.file}` : x.guid || `${x.datasetId || ''}#${x.id}`);
      const both = [side(c.a), side(c.b)];
      return ['clash', ...(c.kind === 'space' ? ['space', ...both] : [c.kind === 'clearance' ? 'clearance' : 'hard', ...both.sort()])].join('/');
    }
    /**
     * The guids of a clash's topic and its viewpoint, from the scope (the IfcProject's GlobalId, or the model's name) and the key.
     * @param {any} c @param {string} scope @returns {Promise<{topic: string, viewpoint: string}>}
     */
    async function guidsOf(c, scope) {
      const topic = await bcfXml.guidOf(scope || '', keyOf(c));
      return { topic, viewpoint: await bcfXml.guidOf(topic, 'viewpoint') };
    }
    /** The guid of a group's topic, from the element its clashes share. @param {{guid?: string, id: any, file?: string}} head @param {string} scope */
    const groupTopicOf = (head, scope) => bcfXml.guidOf(scope || '', ['clash-group', (head.guid || '#' + head.id) + (head.file ? '@' + head.file : '')].join('/'));
    /**
     * Where a topic's guid is drawn from (UL-124): the CDE project when the model came from one, and the IfcProject's GlobalId (or the
     * model's name), so that the same finding is the same topic in the file and on the server, run after run.
     * @param {any} ds @returns {string}
     */
    function scopeOf(ds) {
      const cde = ds.source && ds.source.cde; const head = bcfXml.headerOf(ds)[0];
      return [cde && cde.projectId ? cde.projectId : '', (head && head.ifc_project) || ds.name].join('/');
    }

    /**
     * The element ids of a set: a model's building parts, of some types (none with an empty list) or all. What is to be demolished is not there when the
     * new is built, so it takes no part (P-2484), unless the side's own condition asks for a status; `gone` collects it.
     * @param {string} datasetId @param {string[]|null} [types] @param {any} [only] the side's conditions (analysis/clash-sides) @param {Set<number>|null} [gone] @returns {Promise<number[]>}
     */
    async function idsOf(datasetId, types, only, gone = null) {
      const engine = (await datasets.ensureOpen(datasetId)).engine;
      if (types && !types.length) return [];
      const where = ["kategori = 'byggdel'", `typ not in (${LEFT_OUT.map(q).join(', ')})`];
      // A provision for void only asks for a hole (analysis/void-provisions); in IFC4 it is a proxy among the others.
      where.push("not (typ = 'IfcBuildingElementProxy' and (id in (select id from _properties where uppsattning = 'Pset_BuildingElementProxyProvisionForVoid') or id in (select id from _entities where upper(typ) = 'IFCBUILDINGELEMENTPROXY' and attribut like '%PROVISIONFORVOID%')))");
      if (types && types.length) where.push(`typ in (${types.map(q).join(', ')})`);
      const res = await engine.exec(`select id from data where ${where.join(' and ')}`);
      const ids = await conditions.keep(datasetId, res[0] ? res[0].values.map((r) => Number(r[0])) : [], only);
      const down = asksStatus(only) ? new Set() : await standing.among(standing.askOf(engine), ['DEMOLISH']);
      return down.size ? ids.filter((id) => { if (!down.has(id)) return true; if (gone) gone.add(id); return false; }) : ids;
    }
    /** The wholes a model's elements are parts of (IfcRelAggregates: a wall of layers, a stair of flights). @param {string} datasetId @returns {Promise<Map<number, number[]>>} the whole → its parts */
    async function wholesIn(datasetId) {
      const { engine } = await datasets.ensureOpen(datasetId); const out = new Map();
      const res = await engine.exec("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'");
      for (const [text] of res[0] ? res[0].values : []) {
        const m = /#(\d+)\s*,\s*\(([#\d,\s]+)\)\s*$/.exec(String(text || ''));
        if (m) out.set(Number(m[1]), (out.get(Number(m[1])) || []).concat((m[2].match(/\d+/g) || []).map(Number)));
      }
      return out;
    }
    /**
     * The elements of a model's two sets that nothing was drawn for, so that they took no part. One that is made of parts has its shape in
     * them: with all of them in the same set it is tried through them, and a part that is not drawn is counted itself.
     * @param {Array<number[]|undefined>} sets @param {(id: number) => boolean} isDrawn @param {() => Promise<Map<number, number[]>>} wholes read only when it is needed
     * @returns {Promise<{missing: number, parted: number}>} parted: those whose parts are not all in the set
     */
    async function untried(sets, isDrawn, wholes) {
      const without = new Set(); const parted = new Set(); let of = null;
      for (const list of sets) {
        const left = (list || []).filter((id) => !isDrawn(id));
        if (!left.length) continue;
        of = of || await wholes(); const inSet = new Set(list);
        for (const id of left) { const parts = of.get(id); if (!parts) without.add(id); else if (!parts.every((x) => inSet.has(x))) parted.add(id); }
      }
      return { missing: without.size, parted: parted.size };
    }
    /** How many parts of a whole without a body a BCF view names. */
    const PARTS_SHOWN = 200;
    /**
     * What a whole is made of, for the 3D view and the measures: its parts' ids (`made`), their federated ids and, for one without a body, their GlobalIds.
     * @param {any} tree analysis/clash-wholes's @param {number} id @param {number} slot @param {Map<number, any>} infos infoOf's
     */
    function madeOf(tree, id, slot, infos) {
      const parts = tree.up.size ? wholes.partsOf(tree, id) : []; if (!parts.length) return {};
      return { made: parts, fids: parts.map((x) => fed.idOf(slot, x)), guids: tree.body.has(id) ? [] : parts.slice(0, PARTS_SHOWN).map((x) => (infos.get(x) || {}).guid).filter(Boolean) };
    }
    /**
     * What a hole is made in and what stays, of one side of a clash: the one slab hit of a roof, a stair or a ramp that is made of slabs, else the side itself.
     * @param {any} el a clash's side @returns {Promise<any>}
     */
    async function solidOf(el) {
      const hits = (el.hits || el.guids || []).filter(Boolean); if (!hits.length || !/^Ifc(Roof|Stair|Ramp)$/.test(el.typ) || !el.datasetId) return el;
      const { engine } = await datasets.ensureOpen(el.datasetId); const res = await engine.exec(`select id from data where guid in (${hits.map((/** @type {string} */ x) => `'${String(x).replace(/'/g, "''")}'`).join(', ')})`);
      const slab = wholes.slabHit(await wholes.read(el.datasetId), Number(el.id), res[0] ? res[0].values.map((/** @type {any[]} */ r) => Number(r[0])) : []); if (slab === null) return el;
      const info = (await infoOf(el.datasetId, [slab])).get(slab); return info ? Object.assign({}, info, { datasetId: el.datasetId, file: el.file }) : el;
    }
    /**
     * The parts a whole was hit in, for one side of a clash: `hits`, their GlobalIds; `hitParts`, what each is, which says whose the clash is (analysis/clash-triage, data/model-parties);
     * and `slab`, true where all of them are in one slab of a roof, a stair or a ramp, which a hole can be made in (solidOf).
     * @param {any} tree @param {number} id @param {number[]} parts @param {(id: number) => any} info
     */
    function hitOf(tree, id, parts, info) {
      const of = parts.map((x) => info(x) || {});
      return Object.assign({ hits: of.map((x) => x.guid || ''), hitParts: parts.map((x, i) => ({ id: x, guid: of[i].guid || '', typ: of[i].typ || '', namn: of[i].namn || '' })) }, wholes.slabHit(tree, id, parts) === null ? {} : { slab: true });
    }
    /** GlobalId, type, name and storey of some elements. @returns {Promise<Map<number, any>>} */
    async function infoOf(datasetId, ids) {
      const out = new Map();
      if (!ids.length) return out;
      const engine = (await datasets.ensureOpen(datasetId)).engine;
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500).map(Number).filter(Number.isFinite);
        const res = await engine.exec(`select id, guid, typ, namn, vaning from data where id in (${chunk.join(', ')})`);
        for (const r of (res[0] ? res[0].values : [])) out.set(Number(r[0]), { id: Number(r[0]), guid: r[1] || '', typ: r[2] || '', namn: r[3] || '', vaning: r[4] || '' });
      }
      return out;
    }

    /**
     * Clashes kept from an earlier run with their elements looked up again in the files of this one, by GlobalId, since a new export
     * numbers them anew: `fid` is null for an element that is gone.
     * @param {any[]} clashes @param {any} result a run's, with its files @returns {Promise<any[]>}
     */
    async function locate(clashes, result) {
      const files = result.files || []; const wanted = new Map();
      for (const c of clashes) for (const x of [c.a, c.b]) if (x.guid && x.file) { if (!wanted.has(x.file)) wanted.set(x.file, new Set()); wanted.get(x.file).add(x.guid); }
      const found = new Map(); const parts = new Map();
      for (const c of clashes) for (const x of [c.a, c.b]) if (x.file) for (const p of x.hitParts || []) if (p.guid) { if (!parts.has(x.file)) parts.set(x.file, new Map()); parts.get(x.file).set(p.guid, undefined); }
      for (const f of files) {
        // The parts that were hit, for who answers for them.
        const hit = parts.get(f.key); const those = hit ? Array.from(hit.keys()) : [];
        for (let i = 0; i < those.length; i += 500) { const res = await (await datasets.ensureOpen(f.datasetId)).engine.exec(`select guid, id from data where guid in (${those.slice(i, i + 500).map(q).join(', ')})`); for (const r of res[0] ? res[0].values : []) hit.set(String(r[0]), Number(r[1])); }
        const guids = Array.from(wanted.get(f.key) || []); const covers = guids.length ? await coverings.read(f.datasetId) : new Map(); const tree = guids.length ? await wholes.read(f.datasetId, covers) : null;
        const engine = guids.length ? (await datasets.ensureOpen(f.datasetId)).engine : null;
        for (let i = 0; i < guids.length; i += 500) {
          const res = await engine.exec(`select id, guid from data where guid in (${guids.slice(i, i + 500).map(q).join(', ')})`);
          const rows = res[0] ? res[0].values : []; const infos = tree.up.size ? await infoOf(f.datasetId, rows.flatMap((r) => (tree.body.has(Number(r[0])) ? [] : wholes.partsOf(tree, Number(r[0])).slice(0, PARTS_SHOWN)))) : new Map();
          for (const r of rows) { const whole = /** @type {any} */ (madeOf(tree, Number(r[0]), f.slot, infos)); if (whole.fids && !tree.body.has(Number(r[0]))) whole.parts = whole.fids; found.set(f.key + '|' + r[1], Object.assign({ id: Number(r[0]), datasetId: f.datasetId, fid: fed.idOf(f.slot, Number(r[0])) }, covers.has(Number(r[0])) ? { covers: covers.get(Number(r[0])) } : {}, whole)); }
        }
      }
      const own = new Map(files.map((f) => [f.key, f.datasetId]));
      // What was hit is of the file as it was: a whole is marked by all it is made of.
      const bare = (x) => { const y = Object.assign({}, x); for (const k of ['parts', 'made', 'fids', 'guids']) delete y[k]; if (y.hitParts) y.hitParts = y.hitParts.map((/** @type {any} */ p) => ({ id: (parts.get(x.file) || new Map()).get(p.guid), guid: p.guid, typ: p.typ, namn: p.namn })); return y; };
      const side = (x) => (files.length && x.file ? Object.assign(bare(x), { datasetId: own.get(x.file) || x.datasetId, fid: null }, found.get(x.file + '|' + x.guid) || {}) : x);
      return triage.inSlices(clashes, (c) => Object.assign({}, c, { a: side(c.a), b: side(c.b) }));
    }
    /**
     * The files' marks in the keys of clashes across files: the IfcProject's GlobalId, which a new export keeps, or the model's name
     * without one. A file whose mark an earlier one of the federation has (parts of one project) also has its name in it.
     * @param {Array<{id: string, name: string, slot: number}>} files the federation's, in order @returns {Promise<Map<string, string>>}
     */
    async function fileKeys(files) {
      const out = new Map(); const taken = new Set();
      for (const f of files) {
        const meta = await datasets.get(f.id);
        let key = (meta && meta.model && meta.model.projectGuid) || f.name;
        if (taken.has(key)) key += '/' + f.name;
        if (taken.has(key)) key += '/' + f.slot;
        taken.add(key); out.set(f.id, key);
      }
      return out;
    }
    /**
     * The files a check runs over, each placed as the 3D view places it (data/model-links placedFiles) in the host's coordinates, with
     * its mark (fileKeys) and whether the placement is uncertain: only one of the two georeferenced ('mixed'), different systems
     * ('crs'), a system not named ('crs-unknown'), or by the map very far apart ('far', data/federation compareGeoref).
     * @param {string} host the dataset whose coordinates the check is in @param {string[]} ids the files checked
     * @returns {Promise<Array<{slot: number, id: string, name: string, placed: any, key: string, doubt: string, distance: number}>>}
     */
    async function filesOf(host, ids) {
      // One file against itself lies where it lies: its georeference is not read.
      if (ids.length === 1 && ids[0] === host) {
        const meta = await datasets.get(host);
        const f = { slot: 0, id: host, name: meta ? meta.name : host, placed: { how: 'origin', why: '', crs: '', matrix: null } };
        return [Object.assign(f, { key: /** @type {string} */ ((await fileKeys([f])).get(host)), doubt: '', distance: 0 })];
      }
      const linked = await links.read(host);
      const all = await links.placedFiles(host, { ids: linked.concat(ids.filter((id) => !linked.includes(id))) });
      const keys = await fileKeys(all);
      const others = all.slice(1).filter((f) => ids.includes(f.id));
      const far = new Map();
      if (others.some((f) => f.placed.how === 'map')) {
        const got = await links.georefOf(host, { ids: others.map((f) => f.id) }).catch((err) => { D.log('clash', err); return null; });
        if (got) got.links.forEach((l, i) => { const c = got.compare.links[i]; if (c.state === 'conflict' && c.level === 'warn') far.set(l.id, c.distance); });
      }
      return all.filter((f) => ids.includes(f.id)).map((f) => Object.assign({}, f, {
        key: keys.get(f.id) || f.name, doubt: f.slot ? f.placed.why || (far.has(f.id) ? 'far' : '') : '', distance: far.get(f.id) || 0,
      }));
    }
    /**
     * Run a clash check: set A against set B, or, with `files`, every one of these files against the others.
     * @param {{a?: {datasetId: string, types?: string[]|null}, b?: {datasetId: string, types?: string[]|null}, host?: string, files?: string[], types?: Record<string, string[]>|null, sets?: {a?: string[]|null, b?: string[]|null}|null, only?: {a?: any, b?: any}|null, within?: boolean, spaces?: boolean, mode?: string, tolerance?: number, clearance?: number, touches?: boolean}} spec
     *   tolerance and clearance in metres; host: the model whose coordinates and links the check is in (A's, or the first file's);
     *   types: the IFC classes of each file, by dataset id; sets: with files, the IFC classes of set A and of set B, taken from every
     *   file (P-577); only: the conditions of each side beside its classes (analysis/clash-sides, P-953); within: also clashes inside one file; touches: also the pairs that only touch, face against face, in `touches`
     *   and never among the clashes (P-845); spaces: false for a check without what stands in the elements' service spaces (P-1604)
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void}} [hooks]
     * @returns {Promise<any>} {spec, seconds, pairs, setA, setB, files, own (how many were a pipe and its own insulation, left out), joined (how many were two parts that hang together, left out), inWhole, inner and folded (left out beside a whole with a body, made to lie together within one whole, and made one with others on their whole: analysis/clash-wholes), widened (how many pipes were taken with the insulation in their material), layered (how many of them have it as a layer, which does not say on which side it lies: outside is assumed), clashes: [{a, b, kind, depth, distance, point, extent}]}; a side
     *   has its file's mark (`file`) and its federated id (`fid`, data/federation), the points are in the host's coordinates
     */
    async function run(spec, hooks = {}) {
      const mode = MODES.includes(spec.mode) ? spec.mode : 'intersection';
      const federated = Array.isArray(spec.files);
      const ids = Array.from(new Set(federated ? spec.files : [spec.a.datasetId, spec.b.datasetId]));
      const only = { a: conditions.clean(spec.only && spec.only.a), b: conditions.clean(spec.only && spec.only.b) };
      const placed = await filesOf(spec.host || ids[0], ids);
      const files = []; let demolished = 0; const covers = []; const trees = []; const asked = /** @type {Array<{a: Set<number>|null, b: Set<number>|null}>} */ ([]);
      for (const f of placed) {
        const original = await model.original(f.id);
        if (!original) throw new Error(D.t('clash.err.nofile', { name: f.name }));
        const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
        const sets = federated && (spec.sets || only.a || only.b) ? spec.sets || {} : null; const typed = spec.types ? spec.types[f.id] || [] : null;
        const gone = /** @type {Set<number>} */ (new Set());
        const own = federated && !sets ? await idsOf(f.id, typed, null, gone) : null;
        files.push({
          datasetId: f.id, bytes, place: f.placed.matrix, reach: Object.fromEntries(await inProfile.read(f.id, bytes)),
          a: sets ? await idsOf(f.id, sets.a || typed, only.a, gone) : federated ? own : f.id === spec.a.datasetId ? await idsOf(f.id, spec.a.types || null, only.a, gone) : undefined,
          b: sets ? await idsOf(f.id, sets.b || typed, only.b, gone) : federated ? own : f.id === spec.b.datasetId ? await idsOf(f.id, spec.b.types || null, only.b, gone) : undefined,
        });
        demolished += gone.size;
        // A whole is met by its parts too: they come with it when it is asked for, and stay away when it is to be demolished.
        const file = files[files.length - 1]; const around = await coverings.read(f.id); const tree = await wholes.read(f.id, around, { drawn: true }); covers.push(around); trees.push(tree); const same = file.a === file.b;
        asked.push({ a: file.a ? new Set(file.a) : null, b: file.b ? new Set(file.b) : null });
        const taken = (/** @type {number[]|undefined} */ list) => {
          if (!list || !tree.up.size) return list; const all = new Set(list);
          for (const id of list) if (tree.kids.has(id)) for (const x of wholes.partsOf(tree, id)) if (!APART.has(tree.cls.get(x) || '')) all.add(x);
          for (const id of gone) for (const x of wholes.partsOf(tree, id)) all.delete(x);
          return Array.from(all);
        };
        file.a = taken(file.a); file.b = same ? file.a : taken(file.b);
      }
      const options = { mode, tolerance: Math.max(0, Number(spec.tolerance === undefined ? 0.002 : spec.tolerance)), clearance: Math.max(0, Number(spec.clearance === undefined ? 0.05 : spec.clearance)) };
      const t0 = performance.now();
      let res;
      try { res = await ifc.clash(files.map((f) => ({ bytes: f.bytes, a: f.a, b: f.b, place: f.place, reach: f.reach })), Object.assign({ across: federated && !spec.within, touches: !!spec.touches, spaces: spec.spaces !== false }, options), { onProgress: hooks.onProgress }); } finally { ifc.release(); }
      // A pipe's insulation lies around it: the two are no clash (P-1580).
      const own = (c) => c.am === c.bm && coverings.isOwn(covers[c.am], c.a, c.b); const found = res.clashes.length;
      res.clashes = res.clashes.filter((c) => !own(c)); if (res.touches) res.touches = res.touches.filter((c) => !own(c));
      const apart = res.clashes.length;
      // Two parts that meet in a port lie in each other where a bend goes into its pipe, and so does their insulation (P-1604). The same part drawn twice is still told.
      const together = await joinedIn(files, covers, res.clashes.concat(res.touches || []));
      res.clashes = res.clashes.filter((c) => c.twin || !together(c)); if (res.touches) res.touches = res.touches.filter((c) => !together(c));
      const joined = apart - res.clashes.length;
      // A whole and its parts are told once (analysis/clash-wholes). What has a body is what was drawn: a wall in parts may keep its line and its box.
      const drawn = new Set(res.drawn || []); trees.forEach((tree, f) => { for (const k of /** @type {Array<'a'|'b'>} */ (['a', 'b'])) for (const id of files[f][k] || []) if (tree.cls.has(id)) { if (drawn.has(f + ':' + id)) tree.body.add(id); else tree.body.delete(id); } });
      // The elements asked for that were tried: with a shape of their own, in a part that came with them, or in what they are made of that was asked for too
      // (a roof of slabs). The parts that only came with a whole are not counted beside it.
      const tried = (/** @type {'a'|'b'} */ k) => asked.reduce((n, own, f) => {
        const set = own[k] || new Set(); const has = (/** @type {number} */ id) => drawn.has(f + ':' + id);
        const below = (/** @type {number} */ id, /** @type {Set<number>} */ seen) => (trees[f].kids.get(id) || []).some((x) => { if (seen.has(x)) return false; seen.add(x); return (set.has(x) && has(x)) || below(x, seen); });
        return n + Array.from(set).filter((id) => has(id) || wholes.partsOf(trees[f], id).some(has) || below(id, new Set())).length;
      }, 0);
      const within = (/** @type {number} */ f, /** @type {'a'|'b'} */ k, /** @type {number} */ id) => { const s = asked[f][k]; return !s || s.has(id); };
      const told = wholes.told(res.clashes, trees, within); if (res.touches) res.touches = wholes.told(res.touches, trees, within, told.list).list; res.clashes = told.list;
      const infos = [];
      for (let f = 0; f < files.length; f++) {
        const hit = new Set();
        for (const c of res.clashes.concat(res.touches || [])) { if (c.am === f) [c.a].concat(c.ap || []).forEach((x) => hit.add(x)); if (c.bm === f) [c.b].concat(c.bp || []).forEach((x) => hit.add(x)); }
        // The parts of a whole without a body are what a BCF view can show, so their GlobalIds are read too.
        for (const id of Array.from(hit)) if (!trees[f].body.has(id)) for (const x of wholes.partsOf(trees[f], id).slice(0, PARTS_SHOWN)) hit.add(x);
        infos.push(await infoOf(files[f].datasetId, Array.from(hit)));
      }
      const side = (f, id, parts) => Object.assign({ id, guid: '', typ: '', namn: '', vaning: '' }, infos[f].get(id) || {}, covers[f].has(id) ? { covers: covers[f].get(id) } : {}, madeOf(trees[f], id, placed[f].slot, infos[f]), { datasetId: files[f].datasetId, file: placed[f].key, fid: fed.idOf(placed[f].slot, id) }, parts && parts.length ? Object.assign({ parts: parts.map((/** @type {number} */ x) => fed.idOf(placed[f].slot, x)) }, hitOf(trees[f], id, parts, (x) => infos[f].get(x))) : {});
      const clashes = await triage.inSlices(res.clashes, (c) => twinOf({ a: side(c.am, c.a, c.ap), b: side(c.bm, c.b, c.bp), kind: c.kind, depth: c.depth === undefined ? null : c.depth, distance: c.distance === undefined ? null : c.distance, point: c.point, extent: c.extent || 0, leftOut: c.leftOut || 0 }, c.twin));
      const touches = spec.touches ? await triage.inSlices(res.touches || [], (c) => ({ a: side(c.am, c.a, c.ap), b: side(c.bm, c.b, c.bp), area: c.area, point: c.point, extent: c.extent || 0 })) : null;
      if (touches) touches.sort((x, y) => y.area - x.area);
      clashes.sort((x, y) => (y.depth || 0) - (x.depth || 0) || (x.distance || 0) - (y.distance || 0));
      // Elements the IFC engine draws no geometry for (the 3D view shows them neither) take no part; the result says how many.
      let missing = 0; let parted = 0;
      for (let f = 0; f < files.length; f++) { const got = await untried([files[f].a, files[f].b], (id) => drawn.has(f + ':' + id), () => wholesIn(files[f].datasetId)); missing += got.missing; parted += got.parted; }
      return { spec: Object.assign({}, spec, options), seconds: Math.round((performance.now() - t0) / 100) / 10, pairs: res.pairs, setA: tried('a'), setB: tried('b'), missing, parted, demolished, own: found - apart + told.own, joined, inWhole: told.inWhole, inner: told.inner, folded: told.folded, widened: res.widened || 0, layered: res.layered || 0, clashes, touches,
        files: placed.map((f) => ({ datasetId: f.id, slot: f.slot, name: f.name, key: f.key, placed: f.placed, doubt: f.doubt, distance: f.distance })) };
    }

    /**
     * Whether two elements found are parts of an installation that hang together, the insulation counted as what it covers.
     * @param {Array<{datasetId: string}>} files @param {Array<Map<number, any>>} covers each file's coverings @param {any[]} found the core's pairs @returns {Promise<(c: any) => boolean>}
     */
    async function joinedIn(files, covers, found) {
      const runs = D.require('analysis/network-run'); const whole = (f, id) => (covers[f].has(id) ? covers[f].get(id).id : id); const known = [];
      for (let f = 0; f < files.length; f++) {
        if (!found.some((c) => c.am === f && c.bm === f)) { known.push(new Set()); continue; }
        known.push(await D.require('analysis/network-checks').load(files[f].datasetId).then((got) => runs.joined(got.net)).catch((err) => { D.log('clash', err); return new Set(); }));
      }
      return (c) => c.am === c.bm && known[c.am].size > 0 && (whole(c.am, c.a) === whole(c.am, c.b) || known[c.am].has(runs.keyOf(whole(c.am, c.a), whole(c.am, c.b))));
    }

    const mm = (m) => (m === null || m === undefined ? null : Math.round(m * 10000) / 10);
    const metre = (v) => Math.round(v * 1000) / 1000;
    /**
     * The result as a table, worked from the top: one row per pair, critical first and deepest first (analysis/clash-triage), with
     * the severity, both elements, the kind, depth and distance in millimetres, the point, the key, both disciplines, which side
     * moves (a or b), whether the structural engineer reviews it, and its group. The values are codes; the view gives them words.
     * @param {any} result @param {{names?: Record<string, string>}} [options] the models' names by dataset id (a wall's discipline)
     * @returns {{columns: Array<{name: string, type: string}>, rows: any[][]}}
     */
    function tableOf(result, options = {}) {
      const clashes = result.clashes || [];
      const sorted = triage.triage(result, options);
      return { columns: COLUMNS.map((c) => Object.assign({}, c)), rows: triage.order(clashes, sorted).map((i) => rowOf(clashes[i], sorted[i], options.names)) };
    }
    /** A clash of two elements of one class in the same place is of the kind `twin`: probably one drawn twice, to take away and not to move (P-1073). @param {any} c @param {any} same the core's word on the place */
    const twinOf = (c, same) => (same && c.a.typ && c.a.typ === c.b.typ ? Object.assign(c, { kind: 'twin' }) : c);
    /** One clash's row of the table. @param {any} c @param {any} x its sorting (analysis/clash-triage) @param {Record<string, string>} [names] */
    function rowOf(c, x, names = {}) {
      return [x.severity, c.a.id, c.a.guid, c.a.typ, c.a.namn, c.b.id, c.b.guid, c.b.typ, c.b.namn, c.kind, mm(c.depth), mm(c.distance),
        metre(c.point[0]), metre(c.point[1]), metre(c.point[2]), keyOf(c), x.a, x.b, x.moves, x.review, x.groupLabel, c.check || '', names[c.a.datasetId] || '', names[c.b.datasetId] || ''];
    }
    /** The pairs that only touch as a table, the largest area first: the columns' names and types, and a row per pair. */
    const TOUCH_COLUMNS = ['a_typ', 'a_namn', 'fil_a', 'b_typ', 'b_namn', 'fil_b', 'yta_m2', 'x', 'y', 'z', 'a_id', 'a_guid', 'b_id', 'b_guid']
      .map((name) => COLUMNS.find((c) => c.name === name) || { name, type: 'number' });
    /** @param {any} c one of a run's `touches` @param {Record<string, string>} [names] the models' names by dataset id @returns {any[]} */
    function touchRow(c, names = {}) {
      return [c.a.typ, c.a.namn, names[c.a.datasetId] || '', c.b.typ, c.b.namn, names[c.b.datasetId] || '', Math.round(c.area * 10000) / 10000,
        metre(c.point[0]), metre(c.point[1]), metre(c.point[2]), c.a.id, c.a.guid, c.b.id, c.b.guid];
    }
    /** The ids of the elements of one model that clash, as a condition on its table. @returns {string|null} */
    function whereOf(result, datasetId) {
      const ids = new Set();
      for (const c of result.clashes || []) { if (c.a.datasetId === datasetId) ids.add(c.a.id); if (c.b.datasetId === datasetId) ids.add(c.b.id); }
      return ids.size ? `id in (${Array.from(ids).map(Number).join(', ')})` : null;
    }
    /**
     * A BCF viewpoint on one clash: the camera looks down at the point from the south-east, far enough to show where the two
     * meet, and both elements are selected and, when colours are given, coloured (the caller takes them from the theme). In the
     * model's coordinates, as BCF wants them, so that every client puts the camera in the same place.
     * @param {any} c a clash @param {{a?: string, b?: string}} [colors] hex without #
     */
    function viewpointOf(c, colors = {}) {
      const p = c.point;
      const dist = Math.min(40, Math.max(2.5, (c.extent || 0) * 1.5 + 2));
      const dir = [-1, 1, -1].map((v) => v / Math.sqrt(3));
      const eye = [p[0] - dir[0] * dist, p[1] - dir[1] * dist, p[2] - dir[2] * dist];
      const camera = bcfXml.cameraFromView({ position: eye, target: p, fov: 60, aspect: 1.6 }, { worldUp: [0, 0, 1] });
      // A whole without a body is shown by its parts.
      const comps = (/** @type {any} */ s) => [s.guid].concat(s.guids || []).filter(Boolean).map((guid) => ({ ifc_guid: guid, originating_system: 'Dataspatium' }));
      const coloring = [];
      if (colors.a && c.a.guid) coloring.push({ color: colors.a, components: comps(c.a) });
      if (colors.b && c.b.guid) coloring.push({ color: colors.b, components: comps(c.b) });
      return {
        perspective_camera: camera,
        components: { selection: comps(c.a).concat(comps(c.b)), coloring, visibility: { default_visibility: true } },
      };
    }
    /** The most clashes of a group an issue has the elements and the points of, and those it lists in words. */
    const GROUP_MOST = 500;
    const GROUP_LINES = 20;
    /** An element in words. @param {any} s */
    const whoOf = (s) => [s.typ, s.namn].filter(Boolean).join(' ') || `#${s.id}`;
    /** A clash's depth or distance in words. @param {any} c @param {Function} t */
    const measureOf = (c, t) => (c.kind === 'clearance' ? t('clash.topic.distance', { mm: String(mm(c.distance)) }) : t(c.kind === 'space' ? 'clash.topic.space' : 'clash.topic.depth', { mm: String(mm(c.depth)) }));
    /** The words of one clash: a title with both elements and a description with the kind and the measure. */
    function topicText(c, t) {
      return {
        title: t('clash.topic.title', { a: whoOf(c.a), b: whoOf(c.b) }).slice(0, 255),
        description: [t('clash.kind.' + c.kind), measureOf(c, t), `${c.a.guid || '#' + c.a.id} · ${c.b.guid || '#' + c.b.id}`, t('clash.topic.point', { x: String(metre(c.point[0])), y: String(metre(c.point[1])), z: String(metre(c.point[2])) })].join('\n'),
      };
    }
    /** One clash as an issue: its words, its guids and its viewpoint. @param {any} c @param {any} options {t, scope, colors, note?: (clashes) => string, what follows the words} */
    async function issueOf(c, options) {
      const guids = await guidsOf(c, options.scope || '');
      const words = topicText(c, options.t); const note = options.note ? options.note([c]) : '';
      return Object.assign(words, { description: [words.description, note].filter(Boolean).join('\n\n'), guids, viewpoint: viewpointOf(c, options.colors), sides: [c.a, c.b] });
    }
    /**
     * A group of clashes (analysis/clash-triage) as one issue: the element they share and the number in the title, the others with
     * their measures in the description, and a viewpoint that shows them all with every element of each file chosen. Its guid comes
     * from the shared element, so the group stays the same issue when a clash in it is new or resolved.
     * @param {any} group {label, head, clashes} @param {any} options {t, scope, colors} @returns {Promise<any>}
     */
    async function groupIssue(group, options) {
      const t = options.t; const head = group.head; const list = group.clashes;
      const topic = await groupTopicOf(head, options.scope || '');
      const same = (x) => x.datasetId === head.datasetId && x.id === head.id;
      const others = list.map((c) => (same(c.a) ? c.b : c.a));
      const low = [0, 1, 2].map((k) => Math.min(...list.slice(0, GROUP_MOST).map((c) => c.point[k]))); const high = [0, 1, 2].map((k) => Math.max(...list.slice(0, GROUP_MOST).map((c) => c.point[k])));
      const span = Math.hypot(...low.map((v, k) => high[k] - v));
      const viewpoint = viewpointOf({ a: head, b: others[0], point: low.map((v, k) => (v + high[k]) / 2), extent: Math.max(span, ...list.slice(0, GROUP_MOST).map((c) => c.extent || 0)) }, options.colors);
      const seen = new Set(); const comps = [];
      for (const x of others.slice(0, GROUP_MOST)) if (x.guid && !seen.has(x.guid)) { seen.add(x.guid); comps.push({ ifc_guid: x.guid, originating_system: 'Dataspatium' }); }
      viewpoint.components.selection = viewpoint.components.selection.slice(0, head.guid ? 1 : 0).concat(comps);
      const other = viewpoint.components.coloring.find((x) => options.colors && x.color === options.colors.b);
      if (other) other.components = comps;
      const lines = list.slice(0, GROUP_LINES).map((c, i) => `${whoOf(others[i])}: ${t('clash.kind.' + c.kind)}, ${measureOf(c, t)}`);
      if (list.length > GROUP_LINES) lines.push(t('clash.group.topic.more', { n: list.length - GROUP_LINES }));
      return {
        title: t('clash.group.topic.title', { n: list.length, element: whoOf(head) }).slice(0, 255), description: [lines.join('\n'), options.note ? options.note(list) : ''].filter(Boolean).join('\n\n'),
        guids: { topic, viewpoint: await bcfXml.guidOf(topic, 'viewpoint') }, viewpoint, sides: [head].concat(others),
      };
    }
    /**
     * Issues (issueOf, groupIssue) as a BCF-XML 3.0 file, one topic each with its viewpoint.
     * @param {any[]} issues @param {{t: Function, type?: string, label?: string, projectName?: string, author?: string, header?: any[]|((issue: any) => any[])}} options
     *   an issue may have its own `status` and `created`, when it was made before; header: the files a topic is about; type and label: the topics' (a clash's when left out) @returns {Promise<Blob>}
     */
    async function issuesFile(issues, options) {
      const at = new Date().toISOString();
      // The writer gives every topic its author: the one given (see bcfXml.authorOf), or the tool's name.
      return bcfXml.write(issues.map((x) => ({
        topic: { guid: x.guids.topic, title: x.title, description: x.description, topic_type: options.type || 'Clash', topic_status: x.status || 'Open', labels: [options.label || options.t('clash.label')],
          creation_date: x.created || at, modified_date: x.created && x.created !== at ? at : undefined },
        comments: [], viewpoints: x.viewpoint ? [{ viewpoint: Object.assign({ guid: x.guids.viewpoint }, x.viewpoint) }] : [], header: (typeof options.header === 'function' ? options.header(x) : options.header) || [],
      })), { projectName: options.projectName, author: options.author });
    }
    /**
     * The clashes as a BCF-XML 3.0 file, one topic per pair with its viewpoint, their guids from `scope` and the clash's key.
     * @param {any} result @param {{t: Function, projectName?: string, author?: string, colors?: {a?: string, b?: string}, header?: any[]|((issue: any) => any[]), scope?: string}} options
     * @returns {Promise<Blob>}
     */
    async function bcfFile(result, options) {
      const scope = options.scope || options.projectName || '';
      const issues = [];
      for (const c of result.clashes || []) issues.push(await issueOf(c, { t: options.t, scope, colors: options.colors }));
      return issuesFile(issues, options);
    }
    /**
     * Issues as topics on a CDE's BCF API, each with its viewpoint and, when given, tied to the model's file. An issue's guid comes
     * from its key (UL-124), so one sent before is already there: the server answers 409 and it is not made again.
     * @param {any} opencde api/families/opencde (or a stand-in in the tests) @param {any} connector @param {string} projectId
     * @param {any[]} list @param {(x: any) => Promise<any>} toIssue makes the issue of one of the list, just before it is sent
     * @param {{type?: string|null, status?: string|null, assignedTo?: string, file?: any, ext?: any, onLinkFailed?: (err: any) => void, onProgress?: (sent: number) => void}} options
     * @returns {Promise<{sent: number, known: number}>}
     */
    async function sendIssues(opencde, connector, projectId, list, toIssue, options) {
      let sent = 0; let known = 0;
      for (const x of list) {
        const issue = await toIssue(x);
        /** @type {any} */
        const body = { guid: issue.guids.topic, title: issue.title, description: issue.description };
        if (options.type) body.topic_type = options.type;
        if (options.status) body.topic_status = options.status;
        if (options.assignedTo) body.assigned_to = options.assignedTo;
        let topic; const view = () => opencde.createViewpoint(connector, projectId, issue.guids.topic, Object.assign({ guid: issue.guids.viewpoint }, issue.viewpoint));
        try { topic = await opencde.createTopic(connector, projectId, body); } catch (err) {
          if (!err || err.status !== 409) throw err;
          // There already, but the sending before may have been broken off between the topic and its viewpoint, which has a guid of its own too.
          if (issue.viewpoint) try { await view(); } catch (e) { if (!e || e.status !== 409) throw e; }
          known++; continue;
        }
        if (issue.viewpoint) await opencde.createViewpoint(connector, projectId, topic.guid, Object.assign({ guid: issue.guids.viewpoint }, issue.viewpoint));
        if (options.file) await opencde.linkTopic(connector, projectId, topic, options.ext, options.file).catch((err) => { if (options.onLinkFailed) options.onLinkFailed(err); });
        sent++;
        if (options.onProgress) options.onProgress(sent);
      }
      return { sent, known };
    }
    /**
     * The clashes as topics on a CDE's BCF API (sendIssues), one per pair.
     * @param {any} opencde @param {any} connector @param {string} projectId @param {any[]} clashes
     * @param {{t: Function, scope: string, type?: string|null, status?: string|null, colors?: any, file?: any, ext?: any,
     *   onLinkFailed?: (err: any) => void, onProgress?: (sent: number) => void}} options
     * @returns {Promise<{sent: number, known: number}>}
     */
    const sendTopics = (opencde, connector, projectId, clashes, options) => sendIssues(opencde, connector, projectId, clashes, (c) => issueOf(c, options), options);
    /**
     * A short account of a result for the card Validera modellen.
     * @param {any} result @returns {{mode: string, count: number, pairs: number, setA: number, setB: number, seconds: number, tolerance: number, clearance: number}}
     */
    function summaryOf(result) {
      return { mode: result.spec.mode, server: !!result.server, files: result.files ? result.files.length : null, count: (result.clashes || []).length, pairs: result.pairs, setA: result.setA, setB: result.setB, missing: result.missing || 0, parted: result.parted || 0, own: result.own || 0, joined: result.joined || 0, inWhole: result.inWhole || 0, inner: result.inner || 0, folded: result.folded || 0, widened: result.widened || 0, layered: result.layered || 0, seconds: result.seconds, tolerance: result.spec.tolerance, clearance: result.spec.clearance };
    }
    /**
     * The server's clash report (Dataregium's ifc_clash) in the form of a check run here, so that the same table, marking, BCF
     * file and topics work: each element goes to the dataset of its document version, and `index` keeps its place in the report.
     * `demolished` is how many it left out as they are to be demolished, null from a server that does not say (P-2515).
     * @param {any} report @param {Array<{datasetId: string, documentId: string, versionIndex: number}>} models
     */
    function fromServer(report, models) {
      const which = (e) => (models.find((m) => m.documentId === e.document_id && Number(m.versionIndex) === Number(e.version_index)) || models[0]).datasetId;
      // The parts a whole of theirs was hit in (a wall without a body of its own).
      const hit = (c, k) => (Array.isArray(c.parts) ? c.parts : []).filter((p) => p && p.side === k && p.global_id);
      const side = (e, parts) => { const guids = parts.map((/** @type {any} */ p) => String(p.global_id)); return Object.assign({ id: Number(e.id), guid: e.guid || '', typ: e.type || '', namn: e.name || '', vaning: e.storey || '', datasetId: which(e) }, guids.length ? Object.assign({ guids, hits: guids, hitParts: parts.map((/** @type {any} */ p) => ({ guid: String(p.global_id), typ: String(p.class || ''), namn: String(p.name || '') })) }, /^Ifc(Roof|Stair|Ramp)$/.test(e.type) && parts.length === 1 && /^IfcSlab/.test(parts[0].class) ? { slab: true } : {}) : {}); };
      const req = report.request || {};
      const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
      return {
        spec: { a: { datasetId: models[0].datasetId, types: (req.a && req.a.types) || null }, b: { datasetId: (models[1] || models[0]).datasetId, types: (req.b && req.b.types) || null }, mode: req.mode || 'intersection', tolerance: req.tolerance, clearance: req.clearance },
        seconds: n(report.seconds), pairs: null, setA: n(report.set_a), setB: n(report.set_b), missing: n(report.missing), demolished: Number.isInteger(report.demolished) ? report.demolished : null, truncated: !!report.truncated,
        server: { id: report.id },
        inWhole: n(report.parts_left_out),
        clashes: (report.clashes || []).map((c, index) => twinOf({ a: side(c.a, hit(c, 'a')), b: side(c.b, hit(c, 'b')), kind: c.kind, depth: c.depth === undefined ? null : c.depth, distance: c.distance === undefined ? null : c.distance, point: c.point, extent: c.extent === undefined ? null : c.extent, index, leftOut: n(c.parts_left_out) }, c.twin)),
      };
    }
    /** The most classes of a side the server's check takes. */
    const SERVER_TYPES = 50;
    /**
     * A side whose conditions the server does not know (P-1006), worked out from the same version here: how many elements it has, their
     * classes to ask the server for, whether one of the report is among them, and those left out as they are to be demolished. Null for a side
     * without conditions, unless `always`. @param {string} datasetId @param {string[]|null} types @param {any} only @param {boolean} [always]
     * @returns {Promise<{count: number, types: string[]|null, gone: Set<number>, has: (e: {id: number, guid: string}) => boolean}|null>}
     */
    async function narrowed(datasetId, types, only, always = false) {
      if (!always && !conditions.clean(only)) return null;
      const gone = /** @type {Set<number>} */ (new Set()); const ids = await idsOf(datasetId, types, only, gone); const info = Array.from((await infoOf(datasetId, ids)).values());
      const guids = new Set(info.map((x) => x.guid).filter(Boolean)); const known = new Set(ids); const classes = Array.from(new Set(info.map((x) => x.typ))).sort();
      return { count: ids.length, gone, types: conditions.clean(only) && classes.length <= SERVER_TYPES ? classes : types, has: (e) => (e.guid ? guids.has(e.guid) : known.has(e.id)) };
    }
    /** Whether a condition of a side asks for a status, so that what is to be demolished is wanted (P-2484). @param {any} only */
    const asksStatus = (only) => { const c = conditions.clean(only); return !!(c && c.property) && JSON.parse(/** @type {string} */ (c.property))[1] === 'Status'; };
    /**
     * A server's result with only the clashes between the narrowed sides, and the conditions in its spec, so that it is a check of its own.
     * One file checked against itself has each pair once, whichever side the server put first. @param {any} result fromServer's
     * @param {{a: any, b: any}} sides narrowed's @param {{a: any, b: any}} only @param {{a: string[]|null, b: string[]|null}} types the classes the person chose
     */
    function within(result, sides, only, types) {
      const among = (k, e) => (sides[k] ? sides[k].has(e) : !types[k] || types[k].includes(e.typ)); const same = result.spec.a.datasetId === result.spec.b.datasetId;
      result.clashes = result.clashes.filter((c) => (among('a', c.a) && among('b', c.b)) || (same && among('a', c.b) && among('b', c.a)));
      for (const k of ['a', 'b']) { result.spec[k].types = types[k]; if (sides[k]) result[k === 'a' ? 'setA' : 'setB'] = sides[k].count; }
      result.spec.only = only; result.missing = 0;
      // The server's own number is of whole classes: told here only when both sides are worked out here (P-2515).
      result.demolished = !sides.a || !sides.b ? null : same ? new Set([...sides.a.gone, ...sides.b.gone]).size : sides.a.gone.size + sides.b.gone.size;
      return result;
    }
    /** The most bytes of files read here to find the server's probable duplicates: the server is chosen for what is too heavy here. */
    const TWIN_BYTES = 100e6;
    /**
     * The probable duplicates of a server's check (P-1212): its report has no word on the place, so the clashes of two elements of one
     * class are measured here, and only their elements, when the files are at hand and not too heavy. The files lie as they lie, as
     * on the server. The clashes are marked in place, and the number of them is told.
     * @param {any} result fromServer's @param {{onProgress?: (p: any) => void}} [hooks] @returns {Promise<number>}
     */
    async function markTwins(result, hooks = {}) {
      const same = result.clashes.filter((c) => c.kind !== 'clearance' && c.a.typ && c.a.typ === c.b.typ);
      if (!same.length) return 0;
      const ids = Array.from(new Set(same.flatMap((c) => [c.a.datasetId, c.b.datasetId])));
      const files = [];
      let bytes = 0;
      for (const id of ids) {
        const original = await model.original(id);
        if (!original) return 0;
        const of = (side) => Array.from(new Set(same.filter((c) => c[side].datasetId === id).map((c) => c[side].id)));
        files.push({ bytes: original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes), a: of('a'), b: of('b') });
        bytes += files[files.length - 1].bytes.length;
        if (bytes > TWIN_BYTES) return 0;
      }
      const key = (f, a, g, b) => [f + ':' + a, g + ':' + b].sort().join('|');
      let res;
      try { res = await ifc.clash(files, { mode: 'intersection', tolerance: result.spec.tolerance }, { onProgress: hooks.onProgress }); } finally { ifc.release(); }
      const twins = new Set(res.clashes.filter((c) => c.twin).map((c) => key(c.am, c.a, c.bm, c.b)));
      let n = 0;
      for (const c of same) { twinOf(c, twins.has(key(ids.indexOf(c.a.datasetId), c.a.id, ids.indexOf(c.b.datasetId), c.b.id))); if (c.kind === 'twin') n++; }
      return n;
    }
    /**
     * What a check run here leaves out and the server's still tells (P-1773): a pipe and its own insulation, and two parts of an
     * installation that hang together. The same part drawn twice is still told, so the twins are marked first; `index` keeps each
     * clash's place in the report. @param {any} result fromServer's @returns {Promise<any>} the result, with `own`, `joined`, `inWhole`, `inner` and `folded` as run's
     */
    async function leaveOut(result) {
      const ids = Array.from(new Set(result.clashes.filter((c) => c.a.datasetId === c.b.datasetId).map((c) => c.a.datasetId)));
      const covers = []; for (const id of ids) covers.push(await coverings.read(id));
      const pair = (c) => ({ am: ids.indexOf(c.a.datasetId), bm: ids.indexOf(c.b.datasetId), a: c.a.id, b: c.b.id });
      const inOne = (c) => c.a.datasetId === c.b.datasetId; const found = result.clashes.length;
      const kept = result.clashes.filter((c) => !inOne(c) || !coverings.isOwn(covers[pair(c).am], c.a.id, c.b.id));
      const together = await joinedIn(ids.map((datasetId) => ({ datasetId })), covers, kept.filter(inOne).map(pair));
      result.clashes = kept.filter((c) => c.kind === 'twin' || !inOne(c) || !together(pair(c)));
      result.own = found - kept.length; result.joined = kept.length - result.clashes.length;
      // A whole and its parts (P-2637), in every file of the report.
      const all = Array.from(new Set(result.clashes.flatMap((c) => [c.a.datasetId, c.b.datasetId]).filter(Boolean))); const trees = [];
      // A file of the report that is not here has no wholes to tell.
      for (const id of all) trees.push(await datasets.get(id) ? await wholes.read(id, ids.includes(id) ? covers[ids.indexOf(id)] : await coverings.read(id)) : wholes.treeOf([]));
      const told = wholes.told(result.clashes.filter((c) => c.a.datasetId && c.b.datasetId).map((c) => ({ am: all.indexOf(c.a.datasetId), bm: all.indexOf(c.b.datasetId), a: c.a.id, b: c.b.id, kind: c.kind, twin: c.kind === 'twin', depth: c.depth, distance: c.distance, point: c.point, extent: c.extent, of: c })), trees);
      const sides = new Map(result.clashes.flatMap((c) => [c.a, c.b]).map((x) => [x.datasetId + ':' + x.id, x])); const news = all.map(() => /** @type {Set<number>} */ (new Set()));
      for (const x of told.list) { if (!sides.has(all[x.am] + ':' + x.a)) news[x.am].add(x.a); if (!sides.has(all[x.bm] + ':' + x.b)) news[x.bm].add(x.b); }
      for (let f = 0; f < all.length; f++) if (news[f].size) for (const [id, x] of await infoOf(all[f], Array.from(news[f]))) sides.set(all[f] + ':' + id, Object.assign(x, { datasetId: all[f] }));
      // A whole with no body of its own is shown by its parts.
      const sideOf = (/** @type {number} */ f, /** @type {number} */ id) => { const x = sides.get(all[f] + ':' + id); const parts = trees[f].body.has(id) && !(x.guids || []).length ? [] : wholes.partsOf(trees[f], id); return parts.length ? Object.assign({}, x, { made: parts, fids: parts }) : x; };
      result.clashes = result.clashes.filter((c) => !c.a.datasetId || !c.b.datasetId).concat(told.list.map((x) => { const c = Object.assign({}, x.of, { a: sideOf(x.am, x.a), b: sideOf(x.bm, x.b), leftOut: (x.of.leftOut || 0) + (x.leftOut || 0) }); const hits = (/** @type {number} */ f, /** @type {number} */ id, /** @type {number[]|undefined} */ l) => (l && l.length ? hitOf(trees[f], id, l, (y) => sides.get(all[f] + ':' + y)) : {}); return x.ap ? Object.assign(c, { a: Object.assign({}, c.a, hits(x.am, x.a, x.ap)), b: Object.assign({}, c.b, hits(x.bm, x.b, x.bp)), depth: x.depth, distance: x.distance, point: x.point, extent: x.extent, kind: x.twin ? 'twin' : x.kind === 'twin' ? 'intersection' : x.kind }) : c; }));
      result.own += told.own; result.inWhole = (result.inWhole || 0) + told.inWhole; result.inner = told.inner; result.folded = told.folded;
      return result;
    }

    return { KINDS, untried, wholesIn, asksStatus, narrowed, within, leaveOut, twinOf, MODES, LEFT_OUT, COLUMNS, TOUCH_COLUMNS, touchRow, keyOf, guidsOf, groupTopicOf, scopeOf, idsOf, infoOf, solidOf, locate, fileKeys, filesOf, run, tableOf, rowOf, whereOf, viewpointOf, topicText, issueOf, groupIssue, issuesFile, bcfFile, sendIssues, sendTopics, summaryOf, fromServer, markTwins };
  });
})();
