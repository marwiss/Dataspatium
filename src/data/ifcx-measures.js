// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Measures beside the triangles of an IFC5 model, and level 2's modelling tools by way of them (P-2266, B-338, tier Experimentell).
 *
 * IFC5's draft has triangles but no place for a length or a profile. A model saved from IFC 4.3 therefore gets a layer of its own, which
 * other programs can leave out, where each part says under KEY what IFC 4.3 says of its shape, in IFC 4.3's own words
 * (engines/ifc-measures-worker), and `sum`, the SHA-256 of the triangles it goes with (sumOf). Measures and triangles stand in the
 * node's own coordinates, so a part that is moved keeps them.
 *
 * To change a part's shape: the part, what stands in it and the walls and rooms of its storey are written as a small IFC 4.3 file in
 * memory, the core's operation is run on it (python-bridge), and what became different is said as one change in the layer chosen: new
 * triangles, new measures, new quantities. Nothing is guessed. It is refused, with the reason and before anything is written, when the
 * measures are missing, when the sum says that the triangles have been changed without them, when the small file is not drawn as the graph
 * has it, when a wall that stands against the change has no measures that hold, when a stronger layer would hide a part of the change, or
 * when a type would change that parts not looked at have.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifcx-measures', ['data/ifcx-store', 'data/ifcx-edit', 'platform/digest', 'platform/turns'], (store, edit, digest, turns) => {
    const KEY = 'dataspatium::ifc4x3::v1::measures';
    const SCHEMA = { value: { dataType: 'Object', objectRestrictions: { values: { sum: { dataType: 'String' }, measures: { dataType: 'Object', objectRestrictions: { values: { type: { dataType: 'String' }, GlobalId: { dataType: 'String' } } } } } } } };
    const MESH = 'usd::usdgeom::mesh'; const MATRIX = 'usd::xformop'; const COLOUR = 'bsi::ifc::presentation::diffuseColor'; const OPACITY = 'bsi::ifc::presentation::opacity';
    /** Metres: as near as the drawn small file is to be to what the graph has, and as near as something stands against something else. */
    const SAME = 0.002; const NEAR = 0.05;
    /** The most walls and rooms of a storey that are taken along. */
    const MOST = 600;
    const wrong = (key, params, code = 'measures') => Object.assign(new Error(D.t('ifcxgraph.measures.err.' + key, params)), { code, why: key });
    const isWall = (m) => m.type === 'IfcWall'; const isSpace = (m) => m.type === 'IfcSpace';
    /** @returns {Promise<any>} what writes and draws IFC, loaded with the first use */
    const parts = async () => {
      await D.ensure(['model', 'step', 'forms', 'export']);
      return { exporter: D.require('io/exporters/ifcx'), forms: D.require('engines/ifc-forms'), worker: D.require('engines/ifc-measures-worker'), step: D.require('data/ifc-step') };
    };

    /** The sum over a part's triangles: each mesh's corners in hundredths of a millimetre and its triangles, whatever the order of the meshes. @param {Array<{points: number[][], faceVertexIndices: number[]}>} meshes */
    async function sumOf(meshes) {
      const text = meshes.map((m) => JSON.stringify([m.points.map((p) => p.map((v) => Math.round(v * 1e5) + 0)), m.faceVertexIndices])).sort().join('\n');
      return 'sha256:' + await digest.sha256Hex(new TextEncoder().encode(text));
    }
    /** What an IFC file says of its parts' shapes. @param {Uint8Array} bytes @returns {Promise<{items: Array<{guid: string, measures: any}>, without: Record<string, number>, tried: number}>} */
    async function measuresOf(bytes) {
      const { forms, worker } = await parts();
      return forms.run('measures-read', await turns.blob(bytes), {}, undefined, worker);
    }
    /**
     * The layer of measures for a model being written (io/exporters/ifcx files' `beside`).
     * @param {Uint8Array} bytes the IFC file @param {{writers: any[], writer: any, pathFor: (guid: string) => string}} into the layers with the triangles, and an empty one
     * @returns {Promise<{name: string, counts: {parts: number, without: number}}>}
     */
    async function write(bytes, into) {
      const got = await measuresOf(bytes); const { writer: w } = into; const turn = turns.pace();
      const at = new Map(); for (const x of into.writers) for (const [path, n] of x.nodes) at.set(path, (at.get(path) || []).concat(n));
      const meshes = (path) => (at.get(path) || []).flatMap((n) => Object.values(n.children || {})).flatMap((to) => at.get(to) || []).map((n) => n.attributes && n.attributes[MESH]).filter(Boolean);
      w.know(KEY, SCHEMA);
      let count = 0;
      for (const x of got.items) {
        if (turn.due()) await turn.rest();
        const path = into.pathFor(x.guid); const drawn = x.measures.Representation ? meshes(path) : [];
        // One that is not drawn has nothing the sum could be over.
        if (x.measures.Representation && !drawn.length) continue;
        if (drawn.length) count++;
        w.set(path, KEY, { sum: drawn.length ? await sumOf(drawn) : null, measures: x.measures });
      }
      return { name: D.t('ifcxgraph.measures.layer'), counts: { parts: count, without: got.tried - count } };
    }

    // ---- what the graph holds ----------------------------------------------------------------------------------------------
    /** The other objects that a part's measures name. @param {any} m @returns {string[]} */
    function namesIn(m) {
      const out = new Set(); const own = new Set();
      const go = (v, key) => {
        if (Array.isArray(v)) { for (const x of v) go(x, key); return; }
        if (typeof v === 'string') { if (/^(PlacesObject|Maps|IsTypedBy|ContainedInStructure|Decomposes|RelatedElement|ConnectedFrom|HasFillings|RelatingBuildingElement)$/.test(key)) out.add(v); return; }
        if (v && typeof v === 'object') { if (key === 'HasOpenings') own.add(v.GlobalId); for (const k of Object.keys(v)) go(v[k], k); }
      };
      go(m, ''); if (m.FillsVoids) own.add(m.FillsVoids.RelatingOpeningElement);
      return Array.from(out).filter((g) => !own.has(g));
    }
    const boxOf = (meshes) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const m of meshes) for (const p of m.points) for (let i = 0; i < 3; i++) { if (p[i] < b[i]) b[i] = p[i]; if (p[i] > b[i + 3]) b[i + 3] = p[i]; } return b; };
    const meet = (a, b) => [0, 1, 2].every((i) => a[i] <= b[i + 3] + NEAR && b[i] <= a[i + 3] + NEAR);

    /**
     * The part, what goes with it and the walls and rooms of its storey, tried against their sums.
     * @param {string} id @param {string} path
     */
    async function gather(id, path) {
      const p = await parts(); const pathFor = p.exporter.pathFor; const { ONE, times, at, inverse, alike } = p.exporter.matrices;
      const items = new Map();
      const take = (rows) => { const got = []; for (const r of rows) { if (r.kind !== 'value') continue; const v = JSON.parse(r.value); const m = v && v.measures; if (!m || !m.GlobalId || pathFor(m.GlobalId) !== r.path || items.has(m.GlobalId)) continue; const x = { guid: m.GlobalId, path: r.path, sum: v.sum, measures: m }; items.set(x.guid, x); got.push(x); } return got; };
      const load = async (guids) => take(await store.held(id, { paths: guids.map(pathFor), names: [KEY] }));
      const [target] = take(await store.held(id, { paths: [path], names: [KEY] }));
      const nameOf = async (at) => (await store.names(id, [at])).get(at) || at;
      if (!target) throw wrong('none', { name: await nameOf(path) });
      const homeOf = (m) => m.ContainedInStructure || m.Decomposes;
      const close = async (list) => { let next = list; while (next.length) { const ask = new Set(next.flatMap((x) => namesIn(x.measures)).filter((g) => !items.has(g))); if (!ask.size) return; const got = await load(Array.from(ask)); for (const g of ask) if (!items.has(g)) missing.add(g); next = got; } };
      const missing = new Set();
      const host = target.measures.FillsVoids ? target.measures.FillsVoids.RelatingBuildingElement : target.guid;
      if (host !== target.guid) await load([host]);
      if (!items.has(host)) throw wrong('none', { name: await nameOf(pathFor(host)) });
      const home = homeOf(items.get(host).measures) || '';
      // The core joins a wall with those it meets and lets the rooms follow, so they are all there.
      if (home) for (const word of ['ContainedInStructure', 'Decomposes']) take((await store.held(id, { names: [KEY], text: `"${word}":"${home}"` })).filter((r) => /^\{"sum":[^{]*"measures":\{"type":"Ifc(Wall|Space)"/.test(r.value || '')));
      if (items.size > MOST) throw wrong('many', { n: MOST });
      await close(Array.from(items.values()));

      // The triangles that hold, by part, and every wall and room of the storey whether it has measures or not.
      const rest = home ? await store.under(id, pathFor(home), ['IfcWall', 'IfcWallStandardCase', 'IfcSpace']) : [];
      const drawn = new Map(rest.map((x) => [x.path, { path: x.path, cls: x.cls, meshes: [], loose: false }]));
      for (const x of items.values()) if (x.sum) drawn.set(x.path, { path: x.path, cls: x.measures.type, meshes: [], loose: false });
      const bodies = new Map(); const children = new Map();
      for (const r of await store.held(id, { paths: Array.from(drawn.keys()), part: 'children' })) if (r.kind === 'value') { const to = JSON.parse(r.value); bodies.set(to, r.path); if (!children.has(r.path)) children.set(r.path, []); children.get(r.path).push([r.name, to]); }
      const shaped = new Set();
      for (const r of await store.held(id, { paths: Array.from(bodies.keys()), names: [MESH, MATRIX] })) {
        if (r.kind !== 'value') continue; const x = drawn.get(bodies.get(r.path));
        if (r.name === MESH) { x.meshes.push(JSON.parse(r.value)); shaped.add(r.path); }
      }
      // Where each stands by the transforms over it: the parts are drawn together in the target's coordinates.
      const up = await store.above(id, Array.from(drawn.keys())); const moved = new Map();
      for (const r of await store.held(id, { paths: Array.from(new Set([...drawn.keys(), ...up.keys(), ...up.values(), ...shaped])), names: [MATRIX] })) if (r.kind === 'value') { const v = JSON.parse(r.value); if (v && Array.isArray(v.transform)) moved.set(r.path, v.transform); }
      for (const to of shaped) if (moved.has(to)) drawn.get(bodies.get(to)).loose = true;
      const world = (at) => { let m = ONE; for (let p = at, i = 0; p && i < 100; p = up.get(p), i++) if (moved.has(p)) m = times(m, moved.get(p)); return m; };
      const back = inverse(world(target.path)) || ONE; const outside = []; let bare = 0;
      for (const x of drawn.values()) {
        const m = times(world(x.path), back);
        if (!alike(m, ONE)) { x.loose = true; x.moved = true; x.box = boxOf(x.meshes.map((q) => ({ points: q.points.map((v) => at(v, m)) }))); } else x.box = boxOf(x.meshes);
      }
      const why = new Map();
      for (const x of items.values()) {
        if (!x.sum) continue;
        const d = drawn.get(x.path); x.meshes = d.meshes; x.box = d.box; x.shapes = (children.get(x.path) || []).filter((c) => shaped.has(c[1]));
        if (d.moved) why.set(x.guid, 'moved'); else if (d.loose || await sumOf(d.meshes) !== x.sum) why.set(x.guid, 'sum');
      }
      // What must be right: the part, its wall, what stands in it, and the walls it is joined to with those they are joined to.
      const must = new Set([target.guid, host]); const joined = (g) => { const m = items.get(g) && items.get(g).measures; return m ? [...(m.ConnectedTo || []).map((r) => r.RelatedElement), ...(m.ConnectedFrom || [])] : []; };
      let ring = [host]; for (let i = 0; i < 2; i++) { ring = ring.flatMap(joined); ring.forEach((g) => must.add(g)); }
      for (const g of [host, ...ring]) for (const o of (items.get(g) || { measures: {} }).measures.HasOpenings || []) for (const f of o.HasFillings || []) must.add(f);
      for (const g of must) if (!items.has(g)) throw wrong('none', { name: await nameOf(pathFor(g)) }); else if (why.has(g)) throw wrong(/** @type {string} */ (why.get(g)), { name: await nameOf(items.get(g).path) });
      for (const g of why.keys()) items.delete(g);
      // What names one that is not there goes too, but not what must be right.
      for (let gone = true; gone;) { gone = false; for (const x of Array.from(items.values())) { const lost = namesIn(x.measures).filter((g) => !items.has(g)); const joins = new Set(joined(x.guid)); if (!lost.some((g) => !joins.has(g))) continue; if (must.has(x.guid)) throw wrong('none', { name: await nameOf(pathFor(lost.find((g) => !joins.has(g)) || '')) }); items.delete(x.guid); gone = true; } }
      const known = new Set(Array.from(items.values(), (x) => x.path)); for (const x of drawn.values()) if (!known.has(x.path)) { if (x.meshes.length) outside.push(x); else if (/Space/.test(x.cls)) bare++; }
      const names = await store.names(id, Array.from(known));
      return { p, target, host: items.get(host), items, outside, bare, names, nameOf, pathFor };
    }
    /** The parts as a small IFC 4.3 file. @param {any} g gather()'s @returns {Promise<Uint8Array>} */
    async function fileOf(g) {
      const { forms, worker } = g.p;
      const items = Array.from(g.items.values(), (x) => { const m = x.measures; const name = g.names.get(x.path); const kept = (l) => l && l.filter((r) => g.items.has(typeof r === 'string' ? r : r.RelatedElement)); return { guid: x.guid, name: name && name !== x.path ? name : '', measures: Object.assign({}, m, { ConnectedTo: kept(m.ConnectedTo), ConnectedFrom: kept(m.ConnectedFrom) }) }; });
      try { return (await forms.run('measures-write', null, Object.assign(forms.info('measures.ifc'), { items }), undefined, worker)).bytes; } catch (err) { D.log('ifcx-measures', err); throw wrong('write', { name: await g.nameOf(g.target.path) }); }
    }

    /** Whether two drawings are of the same shape, however the corners are shared: each corner of one near one of the other's, and the same area. */
    function sameShape(a, b) {
      const area = (list) => { let s = 0; for (const m of list) for (let i = 0; i + 2 < m.faceVertexIndices.length; i += 3) { const [p, q, r] = [0, 1, 2].map((k) => m.points[m.faceVertexIndices[i + k]]); const u = q.map((v, k) => v - p[k]); const w = r.map((v, k) => v - p[k]); s += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return s; };
      const near = (from, to) => {
        const cells = new Map(); const cell = (v) => Math.floor(v / SAME);
        for (const m of to) for (const p of m.points) { const k = p.map(cell).join(); const l = cells.get(k); if (l) l.push(p); else cells.set(k, [p]); }
        const has = (p) => { const c = p.map(cell); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of cells.get([c[0] + x, c[1] + y, c[2] + z].join()) || []) if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= SAME) return true; return false; };
        return from.every((m) => m.points.every(has));
      };
      const [s, t] = [area(a), area(b)];
      return a.length > 0 && b.length > 0 && Math.abs(s - t) <= 0.002 + 0.002 * Math.max(s, t) && near(a, b) && near(b, a);
    }
    const asMeshes = (pieces) => pieces.map((x) => ({ points: x.points, faceVertexIndices: x.index }));
    /** What the small file draws, each part as the graph has it, else refused. */
    async function proved(g, bytes) {
      const was = await g.p.exporter.read(bytes);
      for (const x of g.items.values()) if (x.sum) { const n = was.nodes.get(x.guid); if (!n || !sameShape(asMeshes(n.pieces), x.meshes)) throw wrong('drawn', { name: await g.nameOf(x.path) }); }
      return was;
    }
    const bridge = () => D.ensure(['engines'], () => D.require('data/python-bridge').bridge);

    /**
     * What a part's measures are now, as the core reads them (get_parameters), or refused with the reason.
     * @param {string} id @param {string} path @returns {Promise<any>} its `kind` (wall, opening …) with its measures in metres
     */
    async function read(id, path) {
      const g = await gather(id, path); const bytes = await fileOf(g);
      const [got] = await (await bridge()).runIfcParameters(bytes, [g.target.guid]);
      return Object.assign({ guid: g.target.guid }, got);
    }
    /**
     * The step for what is asked of a part: a wall's length (from its start) and height, a window's or a door's measures, or a new window in a wall.
     * @param {any} now read()'s @param {{length?: number, height?: number, width?: number, sill?: number, offset?: number, window?: {offset: number, width: number, height: number, sill: number}}} to
     */
    function stepOf(now, to) {
      if (to.window) return Object.assign({ tool: 'create_opening', wall_id: now.guid, fill: 'window' }, to.window);
      const step = /** @type {any} */ ({ tool: 'edit_element', id: now.guid });
      for (const k of ['height', 'width', 'sill', 'offset']) if (typeof to[k] === 'number' && (now[k] === undefined || now[k] === null || Math.abs(to[k] - now[k]) > 1e-6)) step[k] = to[k];
      if (typeof to.length === 'number') {
        if (!Array.isArray(now.start) || !Array.isArray(now.end) || now.through) throw wrong('straight', {});
        const d = [now.end[0] - now.start[0], now.end[1] - now.start[1]]; const l = Math.hypot(d[0], d[1]);
        if (Math.abs(l - to.length) > 1e-6) { step.start = now.start; step.end = now.start.map((v, i) => Math.round((v + d[i] * to.length / l) * 1e9) / 1e9); }
      }
      if (Object.keys(step).length < 3) throw wrong('same', {});
      return step;
    }

    /**
     * The steps for all that is asked of a part: what stepOf says, and a straight wall moved across its line with the walls that meet it.
     * @param {any} now read()'s @param {any} to stepOf's, and `side` in metres, to the left seen from the wall's start
     */
    function stepsOf(now, to) {
      if (!to.side) return [stepOf(now, to)];
      if (!Array.isArray(now.start) || !Array.isArray(now.end) || now.through) throw wrong('straight', {});
      const d = [now.end[0] - now.start[0], now.end[1] - now.start[1]]; const l = Math.hypot(d[0], d[1]); const by = (v) => Math.round(v * to.side / l * 1e9) / 1e9;
      const move = { tool: 'transform_elements', ids: [now.guid], dx: by(-d[1]), dy: by(d[0]), dz: 0, follow: true };
      // What else is asked comes first, where the wall stands as it was read.
      try { return [stepOf(now, Object.assign({}, to, { side: undefined })), move]; } catch (err) { if (err.why === 'same') return [move]; throw err; }
    }

    /**
     * Run the core's steps on a part and say what became different as one change in a layer.
     * @param {string} id @param {string} layer the layer's id @param {string} path @param {any[]} steps the core's, which name the part by its GlobalId
     * @param {{message?: string}} [more] @returns {Promise<any>} the receipt, with the `names` of the parts that changed, the paths that are new (`added`) the rooms that could not follow (`left`) and how many rooms of the storey have no shape at all (`bare`)
     */
    async function change(id, layer, path, steps, more = {}) {
      const g = await gather(id, path); const { exporter } = g.p; const given = await fileOf(g);
      const was = await proved(g, given.slice());
      let run;
      try { run = await (await bridge()).runIfcChangeset(steps, given.slice(), { name: 'measures.ifc' }); } catch (err) {
        const text = String((err && err.message) || err);
        throw Object.assign(new Error(await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(text)).catch(() => text.trim().split('\n').pop() || text)), { code: 'refused' });
      }
      const now = await exporter.read(run.bytes.slice()); const [before, after] = [await measuresOf(given), await measuresOf(run.bytes)];
      for (const guid of was.nodes.keys()) if (!now.nodes.has(guid)) throw wrong('gone', { name: await g.nameOf(g.pathFor(guid)) });

      // Only what a part's shape is made of is taken from the small file: what it has not got (properties, rooms' boundaries) is no news.
      for (const [guid, n] of now.nodes) { const old = was.nodes.get(guid); n.place = null; if (old) { old.place = null; n.props = old.props; n.parent = old.parent; } }
      for (const [guid, x] of now.types) if (was.types.has(guid)) x.props = was.types.get(guid).props;
      now.bounds = was.bounds; now.groups = was.groups; now.ports = was.ports;
      const paths = /** @type {Record<string, string>} */ ({}); const frames = /** @type {Record<string, any>} */ ({}); const shapes = new Map(Array.from(g.items.values(), (x) => [x.guid, x.shapes || []]));
      const all = [...was.nodes.keys(), ...was.types.keys()]; const keys = new Map(); const held = new Map();
      const note = (rows) => { for (const r of rows) { held.set(JSON.stringify([r.path, r.part, r.name]), r); if (r.kind === 'value' && r.part === 'attributes') { if (!keys.has(r.path)) keys.set(r.path, []); keys.get(r.path).push(r.name); } } };
      note(await store.held(id, { paths: all.map(g.pathFor) }));
      for (const guid of all) { const p = g.pathFor(guid); paths[guid] = p; frames[p] = { parent: null, parents: [], bases: [], local: exporter.matrices.ONE, keys: keys.get(p) || [], shape: (shapes.get(guid) || []).map((c) => c[0]), type: null, mesh: false }; }
      const made = (await exporter.difference(was, now, { paths, frames })).writer;
      const unknown = Array.from(made.nodes.keys()).filter((p) => !frames[p]); note(await store.held(id, { paths: unknown }));

      const words = []; const news = new Set(); const says = (p, part, name, value) => {
        const h = held.get(JSON.stringify([p, part, name]));
        if (value === null ? !h || h.kind !== 'value' : h && h.kind === 'value' && h.value === JSON.stringify(value)) return;
        words.push([p, part, name, value === null ? 'delete' : 'value', value]);
      };
      const bodies = new Set(Array.from(shapes.values()).flat().map((c) => c[1])); const partOf = new Map(); const meshOf = new Map();
      for (const [p, n] of made.nodes) {
        for (const [name, to] of Object.entries(n.children || {})) { says(p, 'children', name, to); if (to) partOf.set(to, p); }
        for (const [name, to] of Object.entries(n.inherits || {})) says(p, 'inherits', name, to);
        for (const [name, value] of Object.entries(n.attributes || {})) {
          // A body that was there keeps its colour: it may have been given one here.
          if (bodies.has(p) && (name === COLOUR || name === OPACITY)) continue;
          says(p, 'attributes', name, value);
          if (name === MESH && value) meshOf.set(p, value);
        }
      }
      const redrawn = new Map(); for (const [p, mesh] of meshOf) { const of = partOf.get(p); if (of) redrawn.set(of, (redrawn.get(of) || []).concat(mesh)); }
      const old = new Map(before.items.map((x) => [x.guid, JSON.stringify(x.measures)])); const got = new Map(after.items.map((x) => [x.guid, x.measures])); const changed = []; const added = [];
      for (const [guid, m] of got) {
        const p = g.pathFor(guid); const item = g.items.get(guid); const mesh = redrawn.get(p);
        if (item && !mesh && old.get(guid) === JSON.stringify(m)) continue;
        if (!item && !mesh && m.Representation) throw wrong('drawn', { name: guid });
        // A type that changes is shared by parts that were not looked at.
        if (item && !item.sum && old.get(guid) !== JSON.stringify(m)) for (const r of await store.held(id, { names: [KEY], text: `"IsTypedBy":"${guid}"` })) if (!Array.from(g.items.values()).some((x) => x.path === r.path)) throw wrong('type', { name: await g.nameOf(p) });
        says(p, 'attributes', KEY, { sum: m.Representation ? await sumOf(mesh || item.meshes) : null, measures: m }); news.add(p);
      }
      for (const [p, mesh] of redrawn) {
        const item = Array.from(g.items.values()).find((x) => x.path === p); (item ? changed : added).push(p);
        if (!news.has(p)) says(p, 'attributes', KEY, null);
        // What stands against the change and was not taken along would have been joined to it.
        const [a, b] = [boxOf(mesh), item ? item.box : null];
        for (const x of g.outside) if ((meet(a, x.box) || b && meet(b, x.box)) && !/Space/.test(x.cls)) throw wrong('near', { name: await g.nameOf(x.path) });
      }
      if (!words.length) throw wrong('same', {});
      const left = []; for (const x of g.outside) if (/Space/.test(x.cls) && Array.from(redrawn.values()).some((mesh) => meet(boxOf(mesh), x.box))) left.push(await g.nameOf(x.path));
      // All of it shows, or none of it is said.
      const layers = await store.layers(id); const place = layers.findIndex((l) => l.id === layer);
      for (const w of words) { const h = held.get(JSON.stringify([w[0], w[1], w[2]])); const over = h ? layers.findIndex((l) => l.nr === h.layer) : -1; if (over > place) throw wrong('stronger', { layer: layers[over].name }); }
      const receipt = await edit.say(id, layer, words, more);
      return Object.assign(receipt, { names: await Promise.all(changed.concat(added).map(g.nameOf)), added, left, bare: g.bare, notes: (run.info && run.info.notes) || [] });
    }
    /** Whether a part has measures at all, without looking further. @param {string} id @param {string} path */
    const has = async (id, path) => (await store.held(id, { paths: [path], names: [KEY] })).some((r) => r.kind === 'value');
    return { KEY, sumOf, measuresOf, write, namesIn, sameShape, gather, fileOf, read, stepOf, stepsOf, change, has, isWall, isSpace };
  });
})();
