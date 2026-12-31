// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC5 files (IFCX, an alpha format) written from a model (P-257, P-88), in two ways:
 * - `changes`: a model read from IFCX, as one layer with what has been changed in it since. The kept IFCX files are read again, which
 *   gives the same GlobalIds, both models are read alike (`read`), and only what differs is written, on the nodes' own paths: names,
 *   classes, properties, quantities, material, classification, types, a move as the node's matrix, a changed shape as triangles, new
 *   elements under the storey they are in, and a removed one as null on the nodes that had it. Laid on the files it came from, it
 *   gives the model as it is now.
 * - `layers`: any IFC model, as a base with the project, the spatial structure and the rooms, and one layer per party that answers
 *   for elements (data/model-parties), or per discipline when the model says no party (analysis/clash-triage); the layers name the
 *   base among their imports. The grids go in the base, an axis as a USD curve with its tag as its name (P-252); `changes` leaves them as
 *   they are in the files.
 *
 * The keys are IFCX's own (`bsi::ifc::class`, `bsi::ifc::prop::…` for the class's Pset_…Common and Qto_…BaseQuantities,
 * `usd::xformop`, `usd::usdgeom::mesh`, `bsi::ifc::material`, `<system>::class`), a property of another set has the set in its key,
 * `bsi::ifc::v5a::<Set>::<Name>`, which IFClite's reader reads back; the file's `schemas` say what each key holds. Lengths are
 * metres. Long names, PredefinedType, tags, a material's parts, a class's further attributes, the rooms' boundaries and the groups with their members are written as engines/ifcx-more says.
 * Shapes are triangles, the holes cut; what else is left out is counted by data/ifcx-from-model. The header names no person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/ifcx', ['data/ifc-step', 'engines/ifc-said', 'engines/ifcx', 'engines/ifcx-more', 'data/model', 'data/datasets', 'data/dataset-files', 'platform/storage/zip', 'platform/turns'], (step, ifc, ifcx, more, model, datasets, dsFiles, zip, turns) => {
    const CLASS = 'bsi::ifc::class'; const PROP = 'bsi::ifc::prop::'; const SET = 'bsi::ifc::v5a::'; const MATERIAL = 'bsi::ifc::material';
    const MESH = 'usd::usdgeom::mesh'; const CURVES = 'usd::usdgeom::basiscurves'; const MATRIX = 'usd::xformop'; const COLOUR = 'bsi::ifc::presentation::diffuseColor'; const OPACITY = 'bsi::ifc::presentation::opacity';
    const GEOREF = 'ifclite::georeference::v1';
    const CLASS_URI = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/';
    const IMPORTS = ['https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx', 'https://ifcx.dev/@standards.buildingsmart.org/ifc/ifc-mat/ifc-mat@v1.0.0.ifcx', 'https://ifcx.dev/@openusd.org/usd@v1.ifcx'];
    /** Not elements of their own in IFCX: a hole is cut in the shape of what it is in, and a port is a node under its element (engines/ifcx-more). */
    const LEFT = /^Ifc(Opening|Voiding|Grid|Annotation|VirtualElement|DistributionPort|Port)/;
    /** A shape that differs less than this, in metres, is the same (the engines give single precision). */
    const SAME = 0.001;
    /** A room's colour, see-through. IFC gives it none, and it is hidden until a view shows the rooms. */
    const ROOM = [0.55, 0.7, 0.85, 0.3];
    const SEEN = 'usd::usdgeom::visibility';
    /** What the reader takes for a quantity by its name (IFClite isQuantityProperty). */
    const QUANTITY = /(^Width|^Height|^Depth|^Thickness|Volume|Area|Length|Weight|Mass|Count|Perimeter)$/;
    /** Names IFCX keeps for the node itself. */
    const RESERVED = /^(Name|Description|TypeName|ObjectType)$/;
    const TO_METRES = { mm: 1e-3, cm: 1e-2, dm: 1e-1, km: 1e3, 'mm²': 1e-6, 'cm²': 1e-4, 'dm²': 1e-2, 'mm³': 1e-9, 'cm³': 1e-6, 'dm³': 1e-3 };

    // ---- matrices as USD writes them: a row times the matrix -----------------------------------------------------------
    const ONE = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    const times = (a, b) => a.map((r) => [0, 1, 2, 3].map((c) => r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c] + r[3] * b[3][c]));
    const at = (p, m) => [0, 1, 2].map((c) => p[0] * m[0][c] + p[1] * m[1][c] + p[2] * m[2][c] + m[3][c]);
    /** The inverse of a matrix without perspective; null when it is flat. */
    function inverse(m) {
      const [a, b, c] = m; const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const x = cross(b, c); const y = cross(c, a); const z = cross(a, b); const det = a[0] * x[0] + a[1] * x[1] + a[2] * x[2];
      if (!Number.isFinite(det) || Math.abs(det) < 1e-15) return null;
      const r = [0, 1, 2].map((i) => [x[i] / det, y[i] / det, z[i] / det, 0]);
      const t = m[3];
      return [...r, [0, 1, 2].map((i) => -(t[0] * r[0][i] + t[1] * r[1][i] + t[2] * r[2][i])).concat(1)];
    }
    /** A placement of data/ifc-step (origin, X axis, Z axis) as a matrix. */
    function placed(p) {
      if (!p) return ONE;
      const x = p.slice(3, 6); const z = p.slice(6, 9); const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return [[...x, 0], [...y, 0], [...z, 0], [p[0], p[1], p[2], 1]];
    }
    const alike = (a, b) => a.every((r, i) => r.every((v, j) => Math.abs(v - b[i][j]) <= (i === 3 ? 1e-5 : 2e-6)));
    const round = (v, n = 1e6) => { const r = Math.round(v * n) / n; return Object.is(r, -0) ? 0 : r; };

    // ---- an IFC file as nodes ------------------------------------------------------------------------------------------
    /** The triangles of each element in the model's own coordinates, a piece per colour, the corners shared: STEP id → pieces. */
    async function piecesOf(meshes) {
      const c = meshes.coordination && meshes.coordination.length === 16 ? meshes.coordination : null;
      // The engine's picture has Y up and may be moved near the origin: undone here in double precision.
      const back = c && inverse([[c[0], c[1], c[2], 0], [c[4], c[5], c[6], 0], [c[8], c[9], c[10], 0], [c[12], c[13], c[14], 1]]);
      const out = new Map(); const r = meshes.ranges; const turn = turns.pace();
      for (let i = 0; i + 3 < r.length; i += 4) {
        if (turn.due()) await turn.rest();
        const batch = meshes.batches[r[i + 1]]; const id = r[i];
        let list = out.get(id); if (!list) { list = new Map(); out.set(id, list); }
        let piece = list.get(r[i + 1]);
        if (!piece) { piece = { color: Array.from(batch.color), points: [], index: [], seen: new Map() }; list.set(r[i + 1], piece); }
        for (let k = r[i + 2]; k < r[i + 2] + r[i + 3]; k++) {
          const v = batch.index[k] * 3; let p = [batch.positions[v], batch.positions[v + 1], batch.positions[v + 2]];
          if (back) p = at(p, back);
          const key = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`;
          let n = piece.seen.get(key);
          if (n === undefined) { n = piece.points.length; piece.seen.set(key, n); piece.points.push([round(p[0], 1e5), round(-p[2], 1e5), round(p[1], 1e5)]); }
          piece.index.push(n);
        }
      }
      const all = new Map();
      for (const [id, list] of out) { if (turn.due()) await turn.rest(); all.set(id, Array.from(list.values(), (p) => ({ color: p.color, points: p.points, index: p.index }))); }
      return all;
    }
    /** The rooms' own shapes, which the engine draws only when it is asked, a piece each: STEP id → pieces. @param {Array<{id: number, pos?: number[], ix?: number[]}>} list */
    async function roomPieces(list) {
      const out = new Map(); const turn = turns.pace();
      for (const r of list) {
        if (turn.due()) await turn.rest();
        const { pos = [], ix = [] } = r; const piece = { color: ROOM, points: /** @type {number[][]} */ ([]), index: /** @type {number[]} */ ([]) }; const seen = new Map();
        for (const v of ix) {
          const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]].map((x) => round(x, 1e5)); const key = p.join(); let n = seen.get(key);
          if (n === undefined) { n = piece.points.length; seen.set(key, n); piece.points.push(p); }
          piece.index.push(n);
        }
        if (piece.index.length) out.set(Number(r.id), [piece]);
      }
      return out;
    }
    /** A property's value with its type, a length in the file's unit in metres. */
    function valueOf(text, number, unit) {
      if (number !== null && number !== undefined) return round(number * (TO_METRES[unit] || 1), 1e9);
      return text === 'true' ? true : text === 'false' ? false : text;
    }
    const put = (sets, set, name, value) => { let s = sets.get(set); if (!s) { s = new Map(); sets.set(set, s); } if (!s.has(name)) s.set(name, value); };
    /**
     * An IFC file as nodes: by GlobalId its class, name, node above, properties, quantities, material, classes, type and shape.
     * @param {Uint8Array} bytes @param {{grids?: boolean}} [o] with `grids`, its grids too
     * @returns {Promise<{nodes: Map<string, any>, types: Map<string, any>, project: string|null, map: any, groups: Map<string, any>, bounds: Map<string, any>, ports: Map<string, any>, grids?: any[]}>}
     */
    async function read(bytes, o = {}) {
      const rows = { elements: [], properties: [], quantities: [], entities: [], grouped: { properties: [], quantities: [] } };
      await step.tables(bytes, { onGroups: (g) => { rows.grouped = g; }, onRows: async (table, list) => { for (const r of list) if (table !== 'entities' || more.wanted(r[1])) rows[table].push(r); } });
      const said = await more.gather(rows.entities); rows.entities = [];
      const tree = await step.structures(bytes);
      const classes = await step.classes(bytes);
      const places = await step.placements(bytes);
      const setup = await step.setup(bytes);
      const plans = o.grids ? (await step.plan(bytes)).storeys : [];
      const drawn = await ifc.meshes(bytes);
      const rooms = rows.elements.some((r) => r.includes('IfcSpace')) ? await ifc.spaces(bytes, { solid: true }) : [];
      ifc.release();
      await turns.next();
      const pieces = await piecesOf(drawn); for (const [id, list] of await roomPieces(rooms)) pieces.set(id, list);
      const out = await nodesOf({ rows, tree, classes, places, map: setup.map, pieces, said });
      return o.grids ? Object.assign(out, { grids: gridsOf(plans, out.nodes) }) : out;
    }
    /**
     * The grids with their axes in the model's own coordinates, each in its storey, or above it when it is on every storey.
     * @param {any[]} storeys data/ifc-step plan's @param {Map<string, any>} nodes
     * @returns {Array<{guid: string, name: string, parent: string, axes: Array<{tag: string, points: number[][]}>}>}
     */
    function gridsOf(storeys, nodes) {
      const byId = new Map(Array.from(nodes.values(), (n) => [n.id, n])); const out = new Map();
      for (const st of storeys) {
        const home = byId.get(st.id); const m = home && placed(home.place); const here = new Set();
        if (!home) continue;
        for (const g of st.grids || []) {
          // Shown on this storey, but the file has it on another (data/ifc-step's home): there it is written.
          if (g.home) continue;
          const had = out.get(g.guid);
          if (had && !here.has(g.guid)) { if (home.parent) had.parent = home.parent; continue; }
          here.add(g.guid);
          if (!had) out.set(g.guid, { guid: g.guid, name: g.name, parent: home.guid, axes: [] });
          out.get(g.guid).axes.push({ tag: g.tag, points: g.pts.map((p) => at([p[0], p[1], 0], m).map((v) => round(v))) });
        }
      }
      return Array.from(out.values());
    }
    /** A grid as a node, an axis a child with its curve. @param {any} w @param {any} g gridsOf's */
    function writeGrid(w, g) {
      const path = pathFor(g.guid);
      w.child(pathFor(g.parent), childName({ cls: 'IfcGrid', guid: g.guid }), path);
      w.set(path, CLASS, { code: 'IfcGrid', uri: CLASS_URI + 'IfcGrid' });
      if (g.name) w.set(path, PROP + 'Name', g.name);
      // Not by the tag alone: JSON puts the names that are numbers first, and the first axis says which way U runs.
      g.axes.forEach((a, i) => {
        const name = `Axis${i + 1}`; const to = uuid(`${path}/${name}`);
        w.child(path, name, to);
        if (a.tag) w.set(to, PROP + 'Name', a.tag);
        w.set(to, CURVES, { points: a.points });
      });
    }
    /** The nodes of what the readers gave. @param {any} got @returns {Promise<{nodes: Map<string, any>, types: Map<string, any>, project: string|null, map: any, groups: Map<string, any>, bounds: Map<string, any>, ports: Map<string, any>}>} */
    async function nodesOf({ rows, tree, classes, places, map, pieces, said = { of: new Map(), in: new Map(), groups: new Map(), bounds: [], ports: [] } }) {
      const nodes = new Map(); const types = new Map(); const byId = new Map(); let project = null; const turn = turns.pace();
      const add = (id, n) => { if (nodes.has(n.guid)) return; nodes.set(n.guid, n); byId.set(id, n); };
      const groupsOf = (id) => (said.in.get(id) || []).map((g) => said.groups.get(g).guid).filter(Boolean);
      const blank = { description: null, objectType: null, parent: null, material: null, type: null, place: null };
      for (const [id, n] of Object.entries(tree.nodes)) {
        if (n.c !== 'IfcProject' || !n.g || project) continue;
        project = n.g;
        add(Number(id), Object.assign({}, blank, { id: Number(id), guid: n.g, cls: 'IfcProject', category: 'struktur', name: n.n || null, more: said.of.get(Number(id)) || {}, groups: [], classes: [], props: new Map(), quantities: new Map(), pieces: [] }));
      }
      for (const [id, guid, typ, category, name, description, objectType, , , , material] of rows.elements) {
        if (turn.due()) await turn.rest();
        if (!guid || LEFT.test(typ)) continue;
        // A class the IFC 4.3 writer did not know came in as a proxy, or as another spatial class, with the class as its ObjectType.
        const other = /^Ifc[A-Z][A-Za-z]+$/.test(objectType || '');
        add(id, Object.assign({}, blank, { id, guid, cls: other ? objectType : typ, category, name, description, objectType: other ? null : objectType, other, more: Object.assign({}, said.of.get(id)), groups: groupsOf(id), material, classes: [], props: new Map(), quantities: new Map(), pieces: pieces.get(id) || [], place: places[guid] || null }));
      }
      for (const [parent, child, note] of tree.structures.spatial || []) {
        if (turn.due()) await turn.rest();
        const n = byId.get(child); const up = byId.get(parent);
        if (n && up && !n.parent && note !== 'referenced') n.parent = up.guid;
      }
      for (const n of nodes.values()) if (!n.parent && n.guid !== project) n.parent = project;
      const typeIds = new Map();
      for (const [type, element] of tree.structures.types || []) {
        if (turn.due()) await turn.rest();
        const n = byId.get(element); const t = tree.nodes[type];
        if (!n || !t || !t.g) continue;
        n.type = t.g; typeIds.set(t.g, type);
        if (!types.has(t.g)) types.set(t.g, { guid: t.g, cls: n.cls, name: t.n || null, more: said.of.get(Number(type)) || {}, props: new Map() });
      }
      for (const [id, set, name, text, number, unit, source] of rows.properties) {
        if (turn.due()) await turn.rest();
        const n = byId.get(id);
        if (!n || !name || (text === null && number === null)) continue;
        const into = source === 'typ' ? n.type && types.get(n.type) : n;
        // A model read before the reader left them out has the node's own name and description among its common properties.
        if (into && !(RESERVED.test(name) && !(into.other && name === 'ObjectType') && set === `Pset_${into.cls.replace(/^Ifc/, '')}Common`)) put(into.props, set || '', name, valueOf(text, number, unit));
      }
      // A class the IFC 4.3 writer did not know kept its PredefinedType, and its ObjectType, as properties.
      for (const n of nodes.values()) {
        if (!n.other) continue;
        delete n.more.PredefinedType;
        const common = n.props.get(`Pset_${n.cls.replace(/^Ifc/, '')}Common`);
        if (!common) continue;
        if (common.has('PredefinedType')) n.more.PredefinedType = common.get('PredefinedType');
        n.objectType = common.get('ObjectType') || null;
        common.delete('PredefinedType'); common.delete('ObjectType');
      }
      for (const [id, set, name, value] of rows.quantities) { if (turn.due()) await turn.rest(); const n = byId.get(id); if (n && name) put(n.quantities, set || '', name, round(value, 1e9)); }
      const refs = new Map(classes.classes.map((c) => [c.id, c])); const systems = new Map(classes.systems.map((s) => [s.id, s.name]));
      const given = new Map();
      for (const [ref, element] of tree.structures.classification || []) {
        const c = refs.get(ref); const system = c && systems.get(c.system);
        if (!system) continue;
        const list = given.get(element) || []; given.set(element, list);
        list.push({ system, code: c.code || c.name, uri: c.uri || '' });
      }
      for (const n of nodes.values()) n.classes = given.get(n.id) || (n.type && given.get(typeIds.get(n.type))) || [];
      const groups = new Map();
      for (const [id, g] of said.groups) if (g.guid && !nodes.has(g.guid)) groups.set(g.guid, Object.assign({}, g, { groups: groupsOf(id).filter((x) => x !== g.guid), classes: given.get(id) || [], props: new Map(), quantities: new Map() }));
      const own = rows.grouped || { properties: [], quantities: [] }; const groupOf = (id) => { const g = said.groups.get(id); return g && groups.get(g.guid); };
      for (const [id, set, name, text, number, unit] of own.properties) { const g = groupOf(id); if (g && name && !(text === null && number === null)) put(g.props, set || '', name, valueOf(text, number, unit)); }
      for (const [id, set, name, value] of own.quantities) { const g = groupOf(id); if (g && name) put(g.quantities, set || '', name, round(value, 1e9)); }
      const bounds = new Map();
      for (const b of said.bounds || []) {
        const room = byId.get(b.room); const part = byId.get(b.element);
        if (b.guid && !nodes.has(b.guid) && room && room.cls === 'IfcSpace' && part && part.category === 'byggdel') bounds.set(b.guid, Object.assign({}, b, { room: room.guid, element: part.guid }));
      }
      // The ports of the elements, by GlobalId, with those each is connected to.
      const ports = new Map(); const portAt = new Map();
      for (const p of said.ports || []) {
        const owner = byId.get(p.owner);
        if (!p.guid || nodes.has(p.guid) || ports.has(p.guid) || !owner || owner.category !== 'byggdel') continue;
        const made = Object.assign({}, p, { cls: 'IfcDistributionPort', owner: owner.guid, place: places[p.guid] || null, groups: groupsOf(p.id), classes: given.get(p.id) || [], props: new Map(), quantities: new Map() });
        ports.set(p.guid, made); portAt.set(p.id, made);
      }
      for (const p of ports.values()) p.to = p.to.map((id) => portAt.get(id)).filter(Boolean).map((x) => x.guid);
      for (const [id, set, name, text, number, unit] of own.properties) {
        if (turn.due()) await turn.rest();
        const p = portAt.get(id); if (p && name && !(text === null && number === null) && !(RESERVED.test(name) && set === 'Pset_DistributionPortCommon')) put(p.props, set || '', name, valueOf(text, number, unit));
      }
      for (const [id, set, name, value] of own.quantities) { const p = portAt.get(id); if (p && name) put(p.quantities, set || '', name, round(value, 1e9)); }
      return { nodes, types, project, map, groups, bounds, ports };
    }

    // ---- what a file holds: nodes by path and the schemas of the keys ----------------------------------------------------
    function writer() {
      const nodes = new Map(); const used = new Map(); const known = new Map();
      const node = (path) => { let n = nodes.get(path); if (!n) { n = { path }; nodes.set(path, n); } return n; };
      const set = (path, key, value) => {
        const n = node(path); if (!n.attributes) n.attributes = {};
        n.attributes[key] = value;
        if (value === null) return;
        const type = typeof value === 'boolean' ? 'Boolean' : typeof value === 'number' ? 'Real' : typeof value === 'string' ? 'String' : 'Object';
        used.set(key, used.has(key) && used.get(key) !== type ? 'String' : type);
      };
      const child = (path, name, to) => { const n = node(path); if (!n.children) n.children = {}; n.children[name] = to; };
      const inherit = (path, edge, to) => { const n = node(path); if (!n.inherits) n.inherits = {}; n.inherits[edge] = to; };
      const dataOf = (n) => {
        // A key holds one kind of value in a file: one that has both numbers and words is written as words.
        for (const k of Object.keys(n.attributes || {})) if (used.get(k) === 'String' && n.attributes[k] !== null && typeof n.attributes[k] !== 'string') n.attributes[k] = String(n.attributes[k]);
        return Object.assign({ path: n.path }, n.children ? { children: n.children } : {}, n.inherits ? { inherits: n.inherits } : {}, n.attributes ? { attributes: n.attributes } : {});
      };
      const objectOf = (values) => ({ dataType: 'Object', objectRestrictions: { values } });
      const schemas = () => {
        const out = {};
        for (const [key, type] of used) {
          if (known.has(key)) out[key] = known.get(key);
          else if (more.SCHEMAS[key]) out[key] = more.SCHEMAS[key];
          else if (key.startsWith(PROP) || key.startsWith(SET)) out[key] = { value: { dataType: type } };
          else if (/::class$/.test(key) && key !== CLASS) out[key] = { value: objectOf({ code: { dataType: 'String' }, uri: { dataType: 'String' } }) };
          else if (key === GEOREF) out[key] = { value: objectOf({ IfcProjectedCRS: objectOf({ Name: { dataType: 'String' }, MapUnit: { dataType: 'String' } }), IfcMapConversion: objectOf(Object.fromEntries(['Eastings', 'Northings', 'OrthogonalHeight', 'XAxisAbscissa', 'XAxisOrdinate', 'Scale'].map((k) => [k, { dataType: 'Real' }]))) }) };
        }
        return out;
      };
      /**
       * The file as JSON, a node at a time and in turns. @param {string} id @param {string[]} on the ids of the files it goes on
       * top of @param {string} created @returns {Promise<Blob>}
       */
      const file = async (id, on, created) => {
        const parts = await turns.texts(Array.from(nodes.values()), (n, i) => (i ? ',' : '') + JSON.stringify(dataOf(n)));
        const head = JSON.stringify({ header: { id, ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: '', timestamp: created }, imports: on.concat(IMPORTS).map((uri) => ({ uri })), schemas: schemas() });
        return new Blob([head.slice(0, -1) + ',"data":[', ...parts, ']}'], { type: 'application/json' });
      };
      return { nodes, node, set, child, inherit, file, /** A key that is not this file's own, with its schema. */ know: (key, schema) => { known.set(key, schema); } };
    }

    const uuid = (key) => /** @type {string} */ (step.uuidOf(step.globalIdOf(key)));
    /** The path of a GlobalId that no file has given one: the UUID it compresses. */
    const pathFor = (guid) => step.uuidOf(guid) || uuid(guid);
    const childName = (n) => `${n.cls}_${pathFor(n.guid).replace(/-/g, '')}`;
    /** The attribute keys of a property or a quantity: where the node has it already, else IFCX's own for the class's common sets. */
    function keysOf(cls, set, name, value, quantity, has) {
      const own = SET + set + '::' + name; const flat = PROP + name; const short = cls.replace(/^Ifc/, '');
      const common = quantity ? set === `Qto_${short}BaseQuantities` : set === `Pset_${short}Common`;
      if (has && has.has(own)) return has.has(flat) && common ? [own, flat] : [own];
      const asIs = typeof value === 'number' ? QUANTITY.test(name) === quantity : !quantity;
      if (more.NAMES.test(name) && !(has && has.has(flat))) return [own];
      return common && !RESERVED.test(name) && !/::/.test(name) && asIs ? [flat] : [own];
    }
    const systemKey = (system, has) => {
      const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const found = Array.from(has || []).find((k) => /::class$/.test(k) && k !== CLASS && plain(k.slice(0, -7)) === plain(system));
      return found || `${system.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'classification'}::class`;
    };
    /** A node's classes by key, a second class of the same system under a key of its own. */
    function classKeys(n, has) {
      const out = new Map();
      for (const c of n.classes) { const key = systemKey(c.system, has); let k = key; for (let i = 2; out.has(k); i++) k = key.replace(/::class$/, `-${i}::class`); out.set(k, { code: c.code, uri: c.uri }); }
      return out;
    }
    /** The attributes of a node's sets. @param {any} w @param {string} path @param {string} cls @param {Map<string, Map<string, any>>} sets @param {boolean} quantity */
    function writeSets(w, path, cls, sets, quantity) {
      for (const [set, props] of sets) for (const [name, value] of props) for (const key of keysOf(cls, set, name, value, quantity, null)) w.set(path, key, value);
    }
    /**
     * The shape of a node as children with a mesh each. @param {any} w @param {string} path @param {any[]} pieces
     * @param {number[][]|null} into the world as the node has it @param {string[]} [names] children to use first, the rest taken away
     * @param {boolean} [hidden] a room's: not seen until a view shows the rooms
     */
    function writeShape(w, path, pieces, into, names = [], hidden = false) {
      pieces.forEach((p, i) => {
        const name = names[i] || (i ? `Body${i + 1}` : 'Body'); const to = uuid(`${path}/${name}`);
        w.child(path, name, to);
        w.set(to, MESH, { points: into ? p.points.map((q) => at(q, into).map((v) => round(v))) : p.points, faceVertexIndices: p.index });
        w.set(to, COLOUR, p.color.slice(0, 3).map((v) => round(v)));
        w.set(to, OPACITY, round(p.color.length > 3 ? p.color[3] : 1));
        if (hidden && !names[i]) w.set(to, SEEN, { visibility: 'invisible' });
      });
      names.slice(pieces.length).forEach((name) => w.child(path, name, null));
    }
    /** A type, as the node its occurrences inherit. */
    function writeType(w, path, t) {
      w.set(path, PROP + 'TypeName', t.name || t.cls);
      more.write(w, path, t, pathFor);
      writeSets(w, path, t.cls, t.props, false);
    }
    /** A group, a node of its own that its members name. @param {any} w @param {any} g @param {string} path @param {(guid: string) => string} pathOf @param {any} [was] @param {Set<string>} [has] the keys it has */
    function writeGroup(w, g, path, pathOf, was, has = new Set()) {
      if (!was || was.cls !== g.cls) w.set(path, CLASS, { code: g.cls, uri: CLASS_URI + g.cls });
      for (const [field, key] of [['name', 'Name'], ['description', 'Description'], ['objectType', 'ObjectType']]) if ((g[field] || '') !== ((was && was[field]) || '')) w.set(path, PROP + key, g[field] || null);
      more.write(w, path, g, pathOf, was);
      const old = was || { classes: [], props: new Map(), quantities: new Map() }; const oldKeys = classKeys(old, has); const newKeys = classKeys(g, has);
      for (const key of oldKeys.keys()) if (!newKeys.has(key)) w.set(path, key, null);
      for (const [key, value] of newKeys) if (JSON.stringify(oldKeys.get(key)) !== JSON.stringify(value)) w.set(path, key, value);
      differing(w, path, g.cls, old.props, g.props, false, has);
      differing(w, path, g.cls, old.quantities, g.quantities, true, has);
    }
    /**
     * A port under its element. @param {any} w @param {any} p @param {string} path @param {number[][]} local its place as the element has it
     * @param {(guid: string) => string} pathOf @param {any} [was] @param {Set<string>} [has] @param {number[][]} [old] where it was
     */
    function writePortNode(w, p, path, local, pathOf, was, has, old = ONE) {
      writeGroup(w, p, path, pathOf, was, has);
      more.writePort(w, p, path, pathOf, was);
      if (!alike(local, old)) w.set(path, MATRIX, { transform: local.map((r) => r.map((v) => round(v, 1e9))) });
    }
    /** A whole node. @param {any} w @param {any} n @param {string} path @param {number[][]|null} into the world as the node has it @param {(guid: string) => string} [pathOf] */
    function writeNode(w, n, path, into, pathOf = pathFor) {
      w.set(path, CLASS, { code: n.cls, uri: CLASS_URI + n.cls });
      // Without a name of its own a reader takes the long one, unless the name is said to be empty.
      if (n.name || n.more.LongName) w.set(path, PROP + 'Name', n.name || '');
      more.write(w, path, n, pathOf);
      if (n.description) w.set(path, PROP + 'Description', n.description);
      if (n.objectType) w.set(path, PROP + 'ObjectType', n.objectType);
      if (n.material) w.set(path, MATERIAL, { code: n.material, uri: '' });
      for (const [key, value] of classKeys(n, null)) w.set(path, key, value);
      writeSets(w, path, n.cls, n.props, false);
      writeSets(w, path, n.cls, n.quantities, true);
      writeShape(w, path, n.pieces, into, [], n.cls === 'IfcSpace');
    }

    // ---- P-257: what has changed, as a layer -----------------------------------------------------------------------------
    /** Whether two shapes are the same when the first is moved by a matrix. */
    function sameShape(a, b, m) {
      return a.length === b.length && a.every((p, i) => {
        const o = b[i];
        if (p.points.length !== o.points.length || p.index.length !== o.index.length || p.color.some((v, k) => Math.abs(v - o.color[k]) > 0.003)) return false;
        for (let k = 0; k < p.index.length; k++) if (p.index[k] !== o.index[k]) return false;
        return p.points.every((q, k) => { const r = at(q, m); const s = o.points[k]; return Math.abs(r[0] - s[0]) < SAME && Math.abs(r[1] - s[1]) < SAME && Math.abs(r[2] - s[2]) < SAME; });
      });
    }
    /** The properties that differ, a removed one as null; `tell` hears each key written. */
    function differing(w, path, cls, was, now, quantity, has, tell = (_key) => {}) {
      for (const [set, props] of now) for (const [name, value] of props) {
        const old = was.get(set) && was.get(set).get(name);
        if (old === value || (typeof old === 'number' && typeof value === 'number' && Math.abs(old - value) <= 1e-6 * Math.max(1, Math.abs(old)))) continue;
        for (const key of keysOf(cls, set, name, value, quantity, has)) { w.set(path, key, value); tell(key); }
      }
      for (const [set, props] of was) for (const [name, value] of props) {
        if (now.get(set) && now.get(set).has(name)) continue;
        for (const key of keysOf(cls, set, name, value, quantity, has)) if (has.has(key)) { w.set(path, key, null); tell(key); }
      }
    }
    /**
     * The layer that makes the files a model came from into the model as it is now.
     * @param {any} base read() of the files as they came @param {any} now read() of the model
     * @param {{paths: Record<string, string>, frames: Record<string, any>}} from engines/ifcx toIfc with `frames`
     * @returns {Promise<{writer: any, counts: {added: number, removed: number, changed: number}}>}
     */
    async function difference(base, now, from) {
      const w = writer(); const turn = turns.pace(); const { frames } = from;
      const pathOf = (guid) => ((base.nodes.has(guid) || base.types.has(guid) || base.groups.has(guid) || base.bounds.has(guid) || base.ports.has(guid)) && from.paths[guid]) || pathFor(guid);
      const stays = new Set(); const gone = new Set();
      for (const guid of base.nodes.keys()) { const path = from.paths[guid]; if (!path || !frames[path]) continue; if (now.nodes.has(guid)) stays.add(path); else if (guid !== base.project) gone.add(path); }
      const lost = (path) => { for (let p = frames[path].parent, i = 0; p && i < 100; p = frames[p] && frames[p].parent, i++) if (gone.has(p)) return true; return false; };

      // Where each node hangs now when that is new, and how each was moved.
      const above = new Map(); const moves = new Map(); const reshaped = new Set(); const retyped = new Set();
      for (const [guid, n] of now.nodes) {
        if (turn.due()) await turn.rest();
        const was = base.nodes.get(guid); const path = pathOf(guid);
        const up = n.parent ? pathOf(n.parent) : null;
        if (!was || !stays.has(path)) { above.set(path, up); continue; }
        if (up && (was.parent !== n.parent || lost(path))) above.set(path, up);
        if (n.type && was.type !== n.type) retyped.add(path);
        const inv = inverse(placed(was.place)); const m = inv ? times(inv, placed(n.place)) : ONE; const still = alike(m, ONE);
        if (sameShape(was.pieces, n.pieces, m)) { if (!still) moves.set(path, m); } else if (still || !sameShape(was.pieces, n.pieces, ONE)) reshaped.add(path);
        // A new type may bring a shape of its own: the element's is written out.
        if (retyped.has(path) && n.pieces.length) reshaped.add(path);
      }
      const chain = (which) => {
        const known = new Map();
        const of = (path, depth = 0) => {
          if (known.has(path)) return known.get(path);
          const f = frames[path]; let m = ONE;
          if (depth > 200) return ONE;
          if (which === 'now' && f && stays.has(path)) m = times(before(path), moves.get(path) || ONE);
          else if (f) m = times(f.local || ONE, f.parent ? of(f.parent, depth + 1) : ONE);
          else if (above.get(path)) m = of(above.get(path), depth + 1);
          known.set(path, m);
          return m;
        };
        return of;
      };
      const before = chain('before'); const after = chain('now');

      // A node may inherit a whole storey (a second one like the first): what is hung in the first is not to turn up there too.
      const heirs = new Map();
      for (const [path, f] of Object.entries(frames)) for (const b of f.bases) { if (!heirs.has(b)) heirs.set(b, []); heirs.get(b).push(path); }
      const hang = (up, name, path) => {
        w.child(up, name, path);
        const seen = new Set([up]); const list = [up];
        while (list.length) for (const h of heirs.get(list.pop()) || []) if (!seen.has(h)) { seen.add(h); list.push(h); w.child(h, name, null); }
      };
      const counts = { added: 0, removed: gone.size, changed: 0 };
      for (const path of gone) for (const [p, name] of frames[path].parents) if (!gone.has(p)) w.child(p, name, null);
      // The types: a new one goes with the first element that has it, a changed one gives what differs, which its occurrences then have.
      const typeChanged = new Map();
      for (const [guid, t] of now.types) {
        const was = base.types.get(guid); const path = pathOf(guid); const frame = frames[path];
        if (!was || !frame) continue;
        const keys = new Set();
        if (t.name && t.name !== was.name) w.set(path, PROP + 'TypeName', t.name);
        more.write(w, path, t, pathOf, was);
        differing(w, path, t.cls, was.props, t.props, false, new Set(frame.keys), (key) => keys.add(key));
        if (keys.size) typeChanged.set(guid, keys);
      }
      const typed = new Set();
      const typeInto = (n, path, frame) => {
        if (!n.type) return;
        const to = pathOf(n.type); const old = frame && frame.type;
        if (old && old[0] !== 'Type') w.inherit(path, old[0], null);
        w.inherit(path, 'Type', to);
        if (!frames[to] && !typed.has(n.type)) { typed.add(n.type); writeType(w, to, now.types.get(n.type)); }
      };
      for (const [guid, n] of now.nodes) {
        if (turn.due()) await turn.rest();
        const was = base.nodes.get(guid); const path = pathOf(guid); const frame = frames[path];
        if (!was || !stays.has(path)) {
          counts.added++;
          if (above.get(path)) hang(above.get(path), childName(n), path);
          writeNode(w, n, path, inverse(after(path)), pathOf);
          typeInto(n, path, null);
          continue;
        }
        const has = new Set(frame.keys); const mark = JSON.stringify(w.nodes.get(path) || '').length;
        if (above.has(path)) {
          for (const [p, name] of frame.parents) if (!gone.has(p)) w.child(p, name, null);
          w.child(above.get(path), childName(n), path);
          // Its name may have been the child's name where it hung.
          if (n.name && !has.has(PROP + 'Name')) w.set(path, PROP + 'Name', n.name);
        }
        if (n.cls !== was.cls) w.set(path, CLASS, { code: n.cls, uri: CLASS_URI + n.cls });
        for (const [field, key] of [['name', 'Name'], ['description', 'Description'], ['objectType', 'ObjectType']]) if ((n[field] || '') !== (was[field] || '')) w.set(path, PROP + key, n[field] || null);
        if ((n.material || '') !== (was.material || '')) w.set(path, MATERIAL, n.material ? { code: n.material, uri: '' } : null);
        more.write(w, path, n, pathOf, was);
        const oldKeys = classKeys(was, has); const newKeys = classKeys(n, has);
        for (const key of oldKeys.keys()) if (!newKeys.has(key)) w.set(path, key, null);
        for (const [key, value] of newKeys) { const o = oldKeys.get(key); if (!o || o.code !== value.code || o.uri !== value.uri) w.set(path, key, value); }
        differing(w, path, n.cls, was.props, n.props, false, has);
        differing(w, path, n.cls, was.quantities, n.quantities, true, has);
        // A value the type no longer gives, but the element still has.
        const other = n.type && typeChanged.get(n.type);
        if (other) for (const [set, props] of n.props) for (const [name, value] of props) for (const key of keysOf(n.cls, set, name, value, false, has)) if (other.has(key)) w.set(path, key, value);
        if (retyped.has(path)) { typeInto(n, path, frame); writeSets(w, path, n.cls, n.props, false); }
        const world = after(path); const up = above.has(path) ? after(above.get(path)) : frame.parent ? after(frame.parent) : ONE; const inv = inverse(up);
        const local = inv ? times(world, inv) : ONE;
        if (!alike(local, frame.local || ONE)) w.set(path, MATRIX, { transform: local.map((r) => r.map((v) => round(v, 1e9))) });
        if (reshaped.has(path)) {
          if (frame.mesh) for (const key of frame.keys) if (/^usd::usdgeom::(mesh|basiscurves|points)$/.test(key)) w.set(path, key, null);
          writeShape(w, path, n.pieces, inverse(world), frame.shape, n.cls === 'IfcSpace');
        }
        if (above.has(path) || JSON.stringify(w.nodes.get(path) || '').length !== mark) counts.changed++;
      }
      for (const [guid, g] of now.groups) {
        const was = base.groups.get(guid); const path = pathOf(guid); const mark = JSON.stringify(w.nodes.get(path) || '').length;
        writeGroup(w, g, path, pathOf, was, new Set(frames[path] ? frames[path].keys : []));
        if (!was) counts.added++; else if (JSON.stringify(w.nodes.get(path) || '').length !== mark) counts.changed++;
      }
      // The rooms' boundaries: one that is gone, or stands in another room, is taken from where it hung.
      for (const [guid, b] of now.bounds) {
        const was = base.bounds.get(guid); const path = pathOf(guid); const frame = frames[path]; const mark = JSON.stringify(w.nodes.get(path) || '').length;
        const moved = !!was && was.room !== b.room;
        if (moved && frame) for (const [p, name] of frame.parents) if (!gone.has(p)) w.child(p, name, null);
        if (!was || moved) hang(pathOf(b.room), childName(b), path);
        more.writeBound(w, b, path, pathOf, was);
        if (!was) counts.added++; else if (moved || JSON.stringify(w.nodes.get(path) || '').length !== mark) counts.changed++;
      }
      for (const guid of base.bounds.keys()) if (!now.bounds.has(guid)) {
        const path = pathOf(guid); counts.removed++;
        for (const [p, name] of (frames[path] || { parents: [] }).parents) if (!gone.has(p)) w.child(p, name, null);
        w.set(path, CLASS, null);
      }
      // The ports, each where its element has it: one that goes with its element says nothing.
      for (const [guid, p] of now.ports) {
        const was = base.ports.get(guid); const path = pathOf(guid); const frame = frames[path]; const mark = JSON.stringify(w.nodes.get(path) || '').length;
        const moved = !!was && was.owner !== p.owner; const under = (world, up) => { const inv = inverse(up); return inv ? times(world, inv) : world; };
        if (moved && frame) for (const [up, name] of frame.parents) if (!gone.has(up)) w.child(up, name, null);
        if (!was || moved) hang(pathOf(p.owner), childName(p), path);
        writePortNode(w, p, path, under(placed(p.place), after(pathOf(p.owner))), pathOf, was, new Set(frame ? frame.keys : []), was ? under(placed(was.place), before(pathOf(was.owner))) : ONE);
        if (!was) counts.added++; else if (moved || JSON.stringify(w.nodes.get(path) || '').length !== mark) counts.changed++;
      }
      for (const guid of base.ports.keys()) if (!now.ports.has(guid)) {
        const path = pathOf(guid); counts.removed++;
        for (const [up, name] of (frames[path] || { parents: [] }).parents) if (!gone.has(up)) w.child(up, name, null);
        w.set(path, CLASS, null);
      }
      // A group hangs nowhere, so it is taken away by its class.
      for (const guid of base.groups.keys()) if (!now.groups.has(guid)) { counts.removed++; w.set(pathOf(guid), CLASS, null); }
      return { writer: w, counts };
    }

    // ---- P-88: a base and a layer per party or discipline ------------------------------------------------------------------
    /**
     * @param {any} m read() @param {(n: any) => string} groupOf the layer an element goes in
     * @returns {Promise<{base: any, layers: Map<string, any>}>} writers
     */
    async function divided(m, groupOf) {
      const base = writer(); const layers = new Map(); const turn = turns.pace();
      for (const n of m.nodes.values()) {
        if (turn.due()) await turn.rest();
        const path = pathFor(n.guid); const inBase = n.category === 'struktur' || n.category === 'rum';
        const key = inBase ? '' : groupOf(n);
        if (!inBase && !layers.has(key)) layers.set(key, writer());
        const w = inBase ? base : layers.get(key);
        if (n.parent) w.child(pathFor(n.parent), childName(n), path);
        writeNode(w, n, path, null);
        if (n.guid === m.project && m.map && /^EPSG:\d+$/.test(m.map.crs) && m.map.eastings !== null && m.map.northings !== null) {
          const a = m.map.rotation * Math.PI / 180;
          w.set(path, GEOREF, { IfcProjectedCRS: { Name: m.map.crs, MapUnit: 'METRE' }, IfcMapConversion: { Eastings: m.map.eastings, Northings: m.map.northings, OrthogonalHeight: m.map.height || 0, XAxisAbscissa: round(Math.cos(a), 1e12), XAxisOrdinate: round(Math.sin(a), 1e12), Scale: m.map.scale || 1 } });
        }
        if (n.type) { const to = pathFor(n.type); w.inherit(path, 'Type', to); if (!w.nodes.has(to)) writeType(w, to, m.types.get(n.type)); }
      }
      // A port stands with its element, in the layer that one is in.
      for (const p of m.ports.values()) {
        const path = pathFor(p.guid); const w = layers.get(groupOf(m.nodes.get(p.owner)));
        w.child(pathFor(p.owner), childName(p), path); writePortNode(w, p, path, placed(p.place), pathFor);
      }
      for (const g of m.groups.values()) writeGroup(base, g, pathFor(g.guid), pathFor);
      for (const b of m.bounds.values()) { const path = pathFor(b.guid); base.child(pathFor(b.room), childName(b), path); more.writeBound(base, b, path, pathFor); }
      for (const g of m.grids || []) writeGrid(base, g);
      return { base, layers };
    }

    // ---- the exports -------------------------------------------------------------------------------------------------------
    const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    /** The IFCX files a model came from, weakest first, as they were kept with it; null when they are not all there. */
    async function sources(id, meta) {
      const names = (meta.model && meta.model.converted && meta.model.converted.from === 'ifcx' && meta.model.converted.files) || [];
      const used = new Set(); const out = [];
      for (const given of names) {
        let name = given; for (let n = 2; used.has(name.toLowerCase()); n++) name = given.replace(/(\.[^.]*)?$/, (ext) => `-${n}${ext}`);
        used.add(name.toLowerCase());
        const f = await dsFiles.read(id, name, 'bilaga');
        if (!f) return null;
        out.push({ name: given, bytes: f.bytes });
      }
      return out.length ? out : null;
    }
    /** @param {string} id a model dataset read from IFCX @returns {Promise<Blob>} the changes as an IFCX layer */
    async function changes(id) {
      const meta = await datasets.get(id); const files = meta && await sources(id, meta); const file = files && await model.original(id);
      if (!files || !file) throw new Error(D.t('ifcx.out.nosource'));
      const from = await ifcx.toIfc(files, { name: String(meta.model.converted.file).replace(/\.[^.]+$/, '') + '.ifc', frames: true });
      const base = await read(from.bytes); const now = await read(file.bytes);
      const made = await difference(base, now, /** @type {any} */ (from));
      if (!made.writer.nodes.size) throw new Error(D.t('ifcx.out.same'));
      const ids = files.map((f) => { try { return String(JSON.parse(new TextDecoder().decode(f.bytes)).header.id || ''); } catch (_e) { return ''; } }).filter(Boolean);
      const created = new Date().toISOString();
      return made.writer.file(`${safe(meta.name)} ${created}`, ids, created);
    }
    /**
     * @param {string} id a model dataset
     * @param {{beside?: (bytes: Uint8Array, into: {writers: any[], writer: any, pathFor: (guid: string) => string}) => Promise<{name: string}>}} [o] `beside` fills a layer of its own next to the base
     * @returns {Promise<Array<{name: string, blob: Blob}>>} the base and the layers, the base first
     */
    async function files(id, o = {}) {
      const meta = await datasets.get(id); const file = meta && await model.original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const m = await read(file.bytes, { grids: true });
      const parties = D.require('data/model-parties');
      let groupOf;
      if (parties.any([meta])) { const party = parties.namer([meta]); groupOf = (n) => party(meta.id, n.id) || D.t('clash.party.none'); } else {
        const triage = D.require('analysis/clash-triage'); const covers = await D.require('analysis/clash-coverings').read(id);
        groupOf = (n) => D.t('clash.discipline.' + triage.disciplineOf({ typ: n.cls, namn: n.name, covers: covers.get(n.id) }, `${meta.name} ${file.name}`));
      }
      const made = await divided(m, groupOf); const name = safe(meta.name) || 'modell'; const created = new Date().toISOString();
      const baseId = `${name} ${created}`;
      const out = { [`${name} - ${D.t('ifcx.out.base')}.ifcx`]: await made.base.file(baseId, [], created) };
      if (o.beside) {
        const w = writer(); const beside = await o.beside(file.bytes, { writers: [made.base, ...made.layers.values()], writer: w, pathFor });
        if (w.nodes.size) out[`${name} - ${safe(beside.name)}.ifcx`] = await w.file(`${baseId} ${beside.name}`, [baseId], created);
      }
      for (const [group, w] of made.layers) {
        const stem = `${name} - ${safe(group)}`; let as = `${stem}.ifcx`;
        for (let i = 2; out[as]; i++) as = `${stem} ${i}.ifcx`;
        out[as] = await w.file(`${baseId} ${group}`, [baseId], created);
      }
      return Object.entries(out).map(([name, blob]) => ({ name, blob }));
    }
    /** @param {string} id a model dataset @returns {Promise<Blob>} a ZIP with the base and the layers */
    const layers = async (id) => zip.createZip(Object.fromEntries((await files(id)).map((f) => [f.name, f.blob])));
    return { read, nodesOf, piecesOf, difference, divided, changes, files, layers, pathFor, matrices: { ONE, times, at, inverse, alike } };
  });
})();
