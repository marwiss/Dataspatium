// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page's side of the app's IFC reader (data/ifc-step): what is asked of the worker whose source is src/data/ifc-step.js, with the
 * answers' forms. The source is a group of its own, loaded with the first worker, so that a page without an IFC file never has it (P-440).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-step', ['data/ifc-structures', 'data/derived-graph', 'data/import-scan', 'data/names-worker', 'data/shape-marks', 'data/changed-parts', 'platform/worker-parts', 'platform/turns', 'data/step-worker', 'data/model-whole', 'data/row-sums'], (ifcStructures, derived, importScan, names, shapeMarks, changedParts, workerParts, turns, stepWorker, modelWhole, rowSums) => {
    /** The worker's source, the group 'step' (320 kB that the page itself never runs), loaded with the first file that is read. */
    const workerSource = () => D.ensure(['step'], () => D.require('data/ifc-step-worker').source());
    /** A worker of the reader (data/step-worker). @param {() => void} [onStop] */
    const reader = (onStop) => stepWorker.open(async () => workerParts.source + rowSums.workerSource() + await workerSource() + D.require('data/ifc-shape').workerSource() + D.require('data/ifc-details').workerSource() + D.require('data/health-mends').workerSource() + derived.workerSource() + importScan.workerSource() + shapeMarks.workerSource() + changedParts.workerSource() + names.workerSource(), onStop);
    /** The one that stays, for all but the tables. */
    const shared = reader(() => { heldKeys = []; });
    const { call, stop } = shared;

    /**
     * The facts of an IFC file, for the import step.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     */
    async function summary(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'summary', bytes: copy }, options.onProgress, [copy]);
    }
    /** The sums of a file's tables by class and column (data/tables-later), made in a worker of its own that is then let go of. @param {Uint8Array} bytes @returns {Promise<{tables: any, typeParts: number, summary: any}>} */
    async function tableSums(bytes) {
      const copy = (await turns.copy(bytes)).buffer; const own = reader();
      try { return await own.call({ type: 'tablesums', bytes: copy }, undefined, [copy]); } finally { own.stop(); }
    }
    /** What a change does to the rows of the elements it reached and to the facts (the worker's changedPartOf; data/model-part). @param {any} part @returns {Promise<any>} */
    const changedPart = (part) => call(Object.assign({ type: 'changedpart' }, part));
    /**
     * The tables of an IFC file, delivered chunk by chunk so that a large model never sits in the page twice.
     * @param {Uint8Array} bytes
     * @param {{onRows: (table: 'elements'|'properties'|'quantities'|'entities', rows: any[][]) => Promise<void>, onProgress?: (share: number) => void,
     *   onGroups?: (rows: {properties: any[][], quantities: any[][]}) => void, onTypeParts?: (list: Array<[number, number]>) => void}} options onGroups the groups' and the ports' own properties and quantities;
     *   onTypeParts the parts of types that stand nowhere, each with its type
     * @returns {Promise<any>} the summary
     */
    async function tables(bytes, options) {
      const copy = (await turns.copy(bytes)).buffer;
      // A worker of its own: the shared one may be answering others, or giving another file's tables, and keeps one place in one file.
      const own = reader(); const got = /** @type {Record<string, number>} */ ({ elements: 0, properties: 0, quantities: 0, entities: 0 });
      try {
        const head = await own.call({ type: 'tables', bytes: copy }, options.onProgress, [copy]);
        if (options.onGroups) options.onGroups(head.grouped);
        if (options.onTypeParts && head.typeParts.length) options.onTypeParts(head.typeParts);
        for (;;) {
          const part = await own.call({ type: 'next' });
          if (part.done) break;
          got[part.table] += part.rows.length;
          await options.onRows(part.table, part.rows);
        }
        // Nothing is made of a file that did not come whole.
        modelWhole.check(got, head.summary);
        return head.summary;
      } finally {
        own.stop();
        // What the shared one read before an import (the facts) is let go of, when nobody asks it and it holds no file.
        if (shared.idle() && !heldKeys.length) stop();
      }
    }
    /**
     * The facts the climate declaration reads from the file, one row per element: [id, predefined, typePredefined, materials
     * ({kind, items: [name, thickness m, fraction, item category, material category, material id][]}), overall [height, width] m,
     * extruded volume m³, clipped, geometry ('none'|'extrusion'|'other'), parent element id, has parts, openings, host element id
     * (the element a door or window fills an opening in)]; and the materials' properties, [material id, set, name, value] (the
     * mass density in the file's values, taken as kg/m³). The worker stays for the next call.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{elements: any[][], materialProps: any[][]}>}
     */
    async function climate(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'climate', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * Every storey's plan, for the plan view (viz/ol-storey): {storeys: [{id, name, elevation, frame: {origin, angle}, axes: [{id,
     * guid, type, name, pts, whole?, fixed?}] (fixed: a wall whose body the core's tools cannot change in place), outlines: [{id, guid, type, name, from: 'footprint'|'body', rings, top?, seat?}] (a wall's: its body's top above the storey, and its own placement, {origin: [x, y, z], angle}, which its openings are counted from), grids: [{id, guid, name, tag, dir, pts, at, angle, arc?, home?, away?}] (dir u, v or w; home: {id, name, elevation}, the storey the file has the grid on, when that one has no elements and lies clear of the building, whose storeys then have the grid too; away: on that storey itself; at and angle: the grid's plane in the storey's; arc: a circular axis's {center, own, radius, start_angle, end_angle}, its pts sampled along it), fills:
     * [{id, guid, type, name, tag, width, operation, origin, angle}] (the doors and windows with their frames, for the drawings), voids: [{id, wall, low, high, ring}] (the
     * openings through walls, filled or not, with how high above the storey they reach), unread:
     * {type: count}}]}, the points in metres in the storey's plane, the storeys from the lowest; a grid's axes (IfcGridAxis) are on
     * its storey, or on every storey when it stands on the building or the site. A model with roads, railways, bridges or harbours has
     * `facilities` too: each of them and of their parts in the same form, with guid and type, for what lies in it and on no storey. The worker stays for the next call.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{storeys: any[], facilities?: any[]}>}
     */
    async function plan(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'plan', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * What the drawings read beside the geometry (P-137, P-138): the layers of the elements that have them, with where they lie, and
     * the model's own styles of its materials where they are cut, and its drawings' cameras (drawingOf and viewsOf in the worker). @param {Uint8Array} bytes
     * @returns {Promise<{layers: Record<string, {n: number[], o: number[], offset: number, sense: number, layers: Array<{material: string, thickness: number}>}>,
     *   styles: Array<{material: string, view: string|null, scale: number|null, curve: any, hatching: any[], fill: string|null, model: boolean}>, views: any[]}>}
     */
    async function drawing(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'drawing', bytes: copy }, undefined, [copy]);
    }
    /**
     * The model's terrains (IfcGeographicElement TERRAIN), for Modellera's Terräng from another model (K5): {terrains: [{id, name,
     * points: [x, y, z, …], triangles: [i, j, k, …]}], unread}, the points in metres in the model's world (its placements, before
     * any map conversion), the triangles from its face sets (polygons fanned, `poly` of them), `gone` those the file takes away with a negative flag, `unread` the items of a 'Body' it could not read.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{terrains: Array<{id: number, name: string|null, points: number[], triangles: number[], gone?: number[], poly?: number}>, unread: number}>}
     */
    async function terrains(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'terrain', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The model's ground for what only looks at it (analysis/tin-checks, analysis/runoff, ui/bearbeta/terrain-color): the terrains and the
     * shapes the sites hold themselves, in one list. @param {Uint8Array} bytes @returns {Promise<{terrains: Array<{id: number, name: string|null, points: number[], triangles: number[], gone?: number[], poly?: number}>, unread: number}>}
     */
    async function grounds(bytes) { const got = /** @type {any} */ (await terrains(bytes)); return { terrains: got.terrains.concat(got.sites || []), unread: got.unread + (got.sitesUnread || 0) }; }
    /**
     * What in an IFC file can be personal data (the review before sharing, data/share-scan): `persons` and `organizations` (with
     * addresses) as {id, label}, `owner` {count, users, applications} for the owner histories whose user is a person, `header` the
     * FILE_NAME author, organisation and authorisation, `actors` (IfcOccupant, and IfcActor that names a person) as {id, type, label}, and `texts`, the
     * strings in Name, Description and properties that may hold an e-mail address or an identity number. What the review has coded
     * already names nobody: `coded` lists such people as {id, code}, and `nobody` the ids of the neutral ones. A person's `key` and
     * `values` are what the codes are made of. With `prints` also each finding whole, as `prints` per part, and the texts that cannot be codes, as `fixed`. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void, prints?: boolean}} [options]
     * @returns {Promise<{persons: any[], coded: Array<{id: number, code: string}>, nobody: number[], values: string[], organizations: any[], owner: {count: number, users: string[], applications: string[]}, header: string[], actors: any[], texts: string[], fixed?: string[], prints?: Record<string, string[]>}>}
     */
    async function personal(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'personal', bytes: copy, prints: !!options.prints }, options.onProgress, [copy]);
    }
    /**
     * A server's file with the own file's names where the review wrote codes (data/names-worker; data/review-memory `own` says which).
     * @param {Uint8Array} bytes @param {Uint8Array} own @param {{people: Record<string, number>, ids: number[], strings: Record<string, string>, leave: number[]}} which
     * @returns {Promise<{bytes: ArrayBuffer|null, people: number, places: number, pieces: number, ids: number[]}>}
     */
    async function ownNames(bytes, own, which) {
      const [a, b] = [(await turns.copy(bytes)).buffer, (await turns.copy(own)).buffer];
      return call(Object.assign({}, which, { type: 'ownnames', bytes: a, own: b }), undefined, [a, b]);
    }
    /**
     * Text in an IFC file that looks like instructions to an AI (injectionOf in the worker; data/ifc-injection keeps the result per
     * dataset version): every string of the entities, the header and the STEP comments against the rules PI01 (override), PI02 (fake
     * role or system markers), PI06 (hidden characters), PI09 (an instruction in a code field) and PI10 (text addressed to an AI).
     * `findings` lists at most `max` (500), each with an excerpt of at most 200 characters, `count` counts all and `truncated` says
     * that the list is cut; `strings` is how many strings were read. The worker stays.
     * @param {Uint8Array} bytes @param {{max?: number, onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{findings: Array<{id: number|null, type: string, field: string, rule: string, text: string}>, count: number, truncated: boolean, strings: number}>}
     */
    async function injection(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'injection', bytes: copy, max: Number(options.max) || 0 }, options.onProgress, [copy]);
    }
    /**
     * The file with the STEP id guard of `floor` written in when its own highest id and its guards' are below it (decision F70 d),
     * or null when it needs none; with `always` (decision F193 a) a guard of the highest id unless the file already ends on one. The
     * worker stays. @param {Uint8Array} bytes @param {number} floor @param {{always?: boolean}} [options]
     * @returns {Promise<Uint8Array|null>}
     */
    async function withGuard(bytes, floor, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      const r = await call({ type: 'guard', bytes: copy, floor: Math.floor(Number(floor) || 0), always: !!options.always }, null, [copy]);
      return r && r.bytes ? new Uint8Array(r.bytes) : null;
    }
    /**
     * Some of the elements of an IFC file as a file of their own (partOf in the worker): `bytes` null when none of them is in the file,
     * `found` how many are, `records` how many records the part has. The worker stays.
     * @param {Uint8Array} bytes @param {number[]} ids the elements' STEP ids @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{bytes: Uint8Array|null, found: number, records: number}>}
     */
    async function part(bytes, ids, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'part', bytes: copy, ids: ids.map(Number) }, options.onProgress, [copy]);
    }
    /**
     * What a changed file does to a model's STEP ids, compared with its file before and the highest id it has had (idCheckOf in the
     * worker): {floor, topAfter, guardLost, added, removed, reused: [{id, type}], reusedCount, regid: [{id, type, before, after}],
     * regidCount}. The worker stays. @param {Uint8Array} before @param {Uint8Array} after @param {number} known @returns {Promise<any>}
     */
    async function idCheck(before, after, known) {
      const a = (await turns.copy(before)).buffer; const b = (await turns.copy(after)).buffer;
      return call({ type: 'idcheck', before: a, after: b, floor: Number(known) || 0 }, null, [a, b]);
    }
    /**
     * The classification systems and classes of an IFC file (classesOf in the worker), for a library of classes: {systems: [{id,
     * name, edition, source, uri}], classes: [{id, code, name, uri, parent, system}]}. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{systems: any[], classes: any[]}>}
     */
    async function classes(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'classes', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The types of an IFC file (typesOf in the worker), for a library of types: {types: [{guid, name, ifcClass, predefinedType,
     * description, origin}]}, origin the library a type was taken from ({library, version}) or null, and `libraries`: what the file says of itself as a library, as the core's read_library_information says it. The worker stays. @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{types: any[], libraries?: any[]}>}
     */
    async function types(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'types', bytes: copy }, options.onProgress, [copy]);
    }
    /** What an element, or a whole with its parts, is drawn by (wholePiecesOf in the worker): {cls, parts, seat: how high over its storey, pieces}. @param {Uint8Array} bytes @param {number} element its STEP id @returns {Promise<{cls: string, parts: number, seat: number|null, pieces: any[]}>} */
    async function pieces(bytes, element) { const copy = (await turns.copy(bytes)).buffer; return call({ type: 'pieces', bytes: copy, element }, undefined, [copy]); }
    /** The elements made of others and their parts, each with the RepresentationIdentifiers of its shape, null without one (wholesOf in the worker). @param {Uint8Array} bytes @returns {Promise<Array<{id: number, cls: string, parent: number|null, views: string[]|null}>>} */
    async function wholes(bytes) { const copy = (await turns.copy(bytes)).buffer; return call({ type: 'wholes', bytes: copy }, undefined, [copy]); }
    /** The names of some elements' types, as [STEP id, name]; those without a type, or with one that has no name, are left out. @param {Uint8Array} bytes @param {number[]} ids @returns {Promise<Array<[number, string]>>} */
    async function typeNames(bytes, ids) { const copy = (await turns.copy(bytes)).buffer; return call({ type: 'typeNames', bytes: copy, ids }, undefined, [copy]); }
    /** Some entities by their STEP ids, as [id, the class in capitals, its arguments' text], also the geometry's that _entities leaves out. @param {Uint8Array} bytes @param {number[]} ids @returns {Promise<Array<[number, string, string]>>} */
    async function entities(bytes, ids) { const copy = (await turns.copy(bytes)).buffer; return call({ type: 'entities', bytes: copy, ids }, undefined, [copy]); }
    /** The STEP ids of the elements and types whose material is a set of layers, profiles, constituents or a list (materialSetsOf in the worker). @param {Uint8Array} bytes @returns {Promise<number[]>} */
    async function materialSets(bytes) { const copy = (await turns.copy(bytes)).buffer; return call({ type: 'materialSets', bytes: copy }, undefined, [copy]); }
    /**
     * The property set templates of an IFC file's own (templatesOf in the worker): {templates: [{guid, name, description,
     * templateType, applicable, properties: [{name, description, measure, values}]}]}. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{templates: any[]}>}
     */
    async function templates(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'templates', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The model's structures for the Struktur view (structuresOf in the worker; data/model-structure makes the trees): {schema, nodes:
     * {key: {c, n, g?, p?, z?, x?, s?, ref?}}, structures: {id: [[parent, child, note?]]}, present: [{id, nodes, elements}]}, a key a
     * STEP id or a string for a node IFC has no entity for. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{schema: string, nodes: Object<string, any>, structures: Object<string, any[][]>, present: {id: string, nodes: number, elements: number}[]}>}
     */
    async function structures(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'structures', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The model's approvals and the areas one can release (approvalsOf in the worker; data/model-approvals). The worker stays.
     * @param {Uint8Array} bytes
     * @returns {Promise<{schema: string, areas: Array<{id: number, guid: string, c: string, n: string, holds: number}>, approvals: Array<{id: number, name: string, identifier: string, description: string, status: string, level: string, date: string, ids: number[], elements: number[]}>}>}
     */
    async function approvals(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'approvals', bytes: copy }, null, [copy]);
    }
    /**
     * What a writer needs to add entities to an IFC file (anchorsOf in the worker): {schema, maxId, project, found: {GlobalId: STEP
     * id}} for the given GlobalIds. The worker stays. @param {Uint8Array} bytes @param {string[]} guids
     * @returns {Promise<{schema: string, maxId: number, project: number|null, found: Object<string, number>}>}
     */
    async function anchors(bytes, guids) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'anchors', bytes: copy, guids: (guids || []).map(String) }, null, [copy]);
    }
    /**
     * Where each product lies (placementsOf in the worker): by GlobalId its origin in metres and its X and Z axes, as
     * [ox, oy, oz, xx, xy, xz, zx, zy, zz]. The worker stays. @param {Uint8Array} bytes @returns {Promise<Object<string, number[]>>}
     */
    async function placements(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'placements', bytes: copy }, null, [copy]);
    }
    /**
     * Where each product lies, as `placements`, and a mark of what the file says of its shape (data/shape-marks): two products with
     * one mark have one shape. @param {Uint8Array} bytes @returns {Promise<{places: Object<string, number[]>, marks: Object<string, string>}>}
     */
    async function shapes(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'shapes', bytes: copy }, null, [copy]);
    }
    /**
     * The same of two versions of a file, for a comparison: of the products that a changed record leads to alone (data/changed-parts), as the
     * others have the same place and shape in both; `whole` says that all were reckoned, as when one file is a new export.
     * @param {Uint8Array} here @param {Uint8Array} there @param {boolean} [whole] every product, whatever has changed
     * @returns {Promise<{here: {places: Object<string, number[]>, marks: Object<string, string>}, there: {places: Object<string, number[]>, marks: Object<string, string>}, whole: boolean}>}
     */
    async function shapesOfTwo(here, there, whole) {
      const [a, b] = [(await turns.copy(here)).buffer, (await turns.copy(there)).buffer];
      return call({ type: 'shapepair', here: a, there: b, whole: !!whole }, null, [a, b]);
    }
    /**
     * How a model is set up (setupOf in the worker): `map` its map conversion {crs, vertical, eastings, northings, height, rotation,
     * scale} in metres and degrees, or null, `extent` {min, max} of its products' placements in metres, or null, and `grid` the
     * crossings of its grid lines by 'U tag/V tag' in metres, or null. The worker stays.
     * @param {Uint8Array} bytes @returns {Promise<{map: any, extent: {min: number[], max: number[]}|null, grid: Record<string, number[]>|null}>}
     */
    async function setup(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'setup', bytes: copy }, null, [copy]);
    }
    /**
     * The model's health (healthOf in the worker, UL-124): {schema, unit, parts, checks: {H01: {count, examples, level?}, …}}, the
     * examples {id, guid, typ, namn, detail?} by STEP id; H11 is the schema check's. The worker stays.
     * @param {Uint8Array} bytes @returns {Promise<any>}
     */
    async function health(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'health', bytes: copy }, null, [copy]);
    }
    /** What the file says about the elements without a storey or a type (data/health-mends). @param {Uint8Array} bytes @param {{outside: number[], untyped: number[]}} ids STEP ids @returns {Promise<any>} */
    async function healthMends(bytes, ids) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'health-mends', bytes: copy, outside: ids.outside, untyped: ids.untyped }, null, [copy]);
    }
    /** What other programs' exports leave wrong, with proposals (data/import-scan). @param {Uint8Array} bytes @returns {Promise<any>} */
    async function imported(bytes) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'imported', bytes: copy }, null, [copy]);
    }
    /**
     * The control plan in an IFC file (controlPlanOf in the worker), in IFC's terms, or null: the IfcWorkPlan with the given
     * GlobalId, else the first whose ObjectType is ControlPlan; with `owned`, also what of the file is the plan's ({ranges: [[from, to,
     * GlobalId|null]], ids: {GlobalId: STEP id}, referenced: [GlobalId]}). The worker stays. @param {Uint8Array} bytes @param {string} [guid]
     * @param {{owned?: boolean}} [options] @returns {Promise<any>}
     */
    async function controlPlan(bytes, guid, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return call({ type: 'controlplan', bytes: copy, guid: guid ? String(guid) : '', owned: !!options.owned }, null, [copy]);
    }
    /** The release of IFClite's tables (vendor ifc-lite-validate) for the graph, by the start of a file's schema name; IFC 4.3's also for IFC4X1 and IFC4X2, as web-ifc did. */
    const GRAPH_SCHEMAS = [['IFC2X3', 'IFC2X3'], ['IFC4X', 'IFC4X3'], ['IFC4', 'IFC4']];
    /** A file's FILE_SCHEMA name in upper case, and whether it is a STEP file at all. @param {Uint8Array} bytes */
    function fileSchemaOf(bytes) {
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
      return { name: ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(head) || [])[1] || '').toUpperCase(), step: /ISO-10303-21/.test(head.slice(0, 2048)) };
    }
    /**
     * One job in a worker of its own whose source begins with IFClite's validation (its classic script, 3.6 MB, with the tables
     * and rules of the three schemas), so that the reader's worker stays small; the worker ends with the job.
     * @param {string} type @param {Uint8Array} bytes @param {object} fields @param {((p: any) => void)|undefined} onProgress @param {string} name
     */
    async function withValidation(type, bytes, fields, onProgress, name) {
      const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + (await workerSource());
      const own = D.workers.create({ namespace: 'ifc-step', source, name });
      try {
        const copy = (await turns.copy(bytes)).buffer;
        return await new Promise((resolve, reject) => {
          own.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { own.postMessage(Object.assign({ id: 1, type, bytes: copy }, fields), [copy]); return; }
            if (msg.progress !== undefined) { if (onProgress) onProgress(msg.progress); return; }
            if (msg.ok) resolve(msg.result);
            else reject(msg.error === 'notifc' ? new Error(D.t('model.err.notifc')) : new Error(msg.error));
          };
          own.onerror = (ev) => reject(new Error(String((ev && ev.message) || name)));
        });
      } finally { own.terminate(); }
    }
    /**
     * The IFC graph of a file as IFC-DB keeps it in a server's database (IB-07), from IFClite's schema tables for the file's schema
     * (IFC2X3, IFC4 or IFC 4.3): nodes with all their labels and properties, and relationships both ways.
     * @param {Uint8Array} bytes
     * @param {{modelId?: string, geometry?: string[], onProgress?: (p: {phase: string, done: number, total: number}) => void}} [options]
     *   `geometry`: the classes left out with their subclasses (data/ifc-graph GEOMETRY_LABELS)
     * @returns {Promise<{schema: string, fileSchema: string, nodes: any[], edges: any[], lines: number, skipped: number, unknown: number}>}
     */
    async function graph(bytes, options = {}) {
      const file = fileSchemaOf(bytes);
      const release = GRAPH_SCHEMAS.find((x) => file.name.startsWith(x[0]));
      if (!release) throw new Error(D.t(file.step ? 'model.graph.err.schema' : 'model.err.notifc', { schema: file.name || '?' }));
      return withValidation('graph', bytes, { release: release[1], options: { modelId: options.modelId || '', geometry: options.geometry || [] } }, options.onProgress, 'ifc-graph');
    }
    /**
     * A model's file tried against its EXPRESS schema with IFClite's validation, without Python: every WHERE, UNIQUE, INVERSE and
     * global rule of IFC2X3, IFC4 or IFC 4.3 (IFC4X3_ADD1 and ADD2 too) and the schema itself (types, counts, mandatory attributes,
     * GlobalIds). Another schema gives `schema: 'unsupported'` with one finding. At most 20 000 findings are returned; `total` counts all.
     * @param {Uint8Array} bytes @param {{rules?: boolean}} [options] `rules: false` keeps to the schema itself and the header
     * @returns {Promise<{schema: string, schemaNote: string|null, identifiers: string[], valid: boolean, total: number, instances: number,
     *   findings: {category: string, rule: string|null, id: number|null, entity: string|null, guid: string|null, attribute: string|null, message: string}[]}>}
     */
    async function validate(bytes, options = {}) {
      if (!fileSchemaOf(bytes).step) throw new Error(D.t('model.err.notifc'));
      return withValidation('validate', bytes, { options: { rules: options.rules !== false } }, undefined, 'ifc-validate');
    }

    // ---- the model view's Graf (B-185): questions about a file a worker holds ------------------------------------------------------
    /** The keys of the files the reader's worker holds for the graph, newest first, as the worker keeps them (two at most). */
    let heldKeys = [];
    /** Poster's worker, whose source begins with IFClite's tables (made when Poster first asks, kept until graphStop), and its files. */
    let records = null; let recordKeys = [];
    /** The release of IFClite's tables for each file key Poster has asked about. */
    const schemaOfKey = new Map();
    /**
     * A question about a held file: without the bytes when the worker holds the key, with them otherwise, and again with them when
     * the worker has let the file go meanwhile ('nofile').
     * @param {(msg: any, transfer: Transferable[]) => Promise<any>} send @param {string[]} keys @param {any} msg @param {() => Promise<Uint8Array|null>} bytes
     */
    async function heldCall(send, keys, msg, bytes) {
      const known = keys.includes(msg.key);
      const go = async (withBytes) => {
        const m = Object.assign({}, msg);
        let transfer = [];
        if (withBytes) {
          const b = await bytes();
          if (!b) throw new Error(D.t('model.err.nofile'));
          const copy = (await turns.copy(b)).buffer;
          m.bytes = copy; transfer = [copy];
        }
        return send(m, transfer);
      };
      let result;
      try { result = await go(!known); } catch (err) {
        if (!known || String((err && err.message) || err) !== 'nofile') throw err;
        result = await go(true);
      }
      const at = keys.indexOf(msg.key);
      if (at >= 0) keys.splice(at, 1);
      keys.unshift(msg.key);
      if (keys.length > 2) keys.length = 2;
      return result;
    }
    /** Poster's worker: IFClite's validation script (3.6 MB) first, then the reader, loaded when Poster is first shown. */
    async function recordsWorker() {
      if (records) return records;
      const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + (await workerSource()) + ifcStructures.workerSource();
      if (records) return records;
      const own = D.workers.create({ namespace: 'ifc-step', source, name: 'ifc-records' });
      const waiting = new Map(); let n = 0;
      const up = new Promise((resolve) => {
        own.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { resolve(true); return; }
          const p = waiting.get(msg.id);
          if (!p || msg.progress !== undefined) return;
          waiting.delete(msg.id);
          if (msg.ok) p.resolve(msg.result); else p.reject(msg.error === 'notifc' ? new Error(D.t('model.err.notifc')) : new Error(msg.error));
        };
        own.onerror = (ev) => { for (const p of waiting.values()) p.reject(new Error(String((ev && ev.message) || 'ifc-records'))); waiting.clear(); };
      });
      records = {
        send: (msg, transfer) => up.then(() => new Promise((resolve, reject) => { const id = ++n; waiting.set(id, { resolve, reject }); own.postMessage(Object.assign({ id }, msg), transfer || []); })),
        stop: () => { own.terminate(); for (const p of waiting.values()) p.reject(new Error('stopped')); waiting.clear(); },
      };
      recordKeys = [];
      return records;
    }
    /**
     * A question of the model view's Graf about a model's file, answered in a worker that keeps the file by `key` (the dataset's
     * version or a preview's candidate), so that the bytes are sent only the first time. The answers are graphs {nodes: [{id, step?,
     * c, n, g?, x?, s?, count?, group?, more?, fold?, can?, open?, counts?, attrs?}], edges: [{s, t, type, pos?, inv?, count?}], capped}:
     * - overview: Översikt {level 1–4, open, shut, reveal: [STEP ids]}
     * - structure: Struktur {structure: id of data/model-structure, open, reveal}
     * - near: Grannskap {ids, depth, more, relNodes, open}, with `missing` the ids the file lacks
     * - classes: Klasser, a node per class and an edge per relationship class and direct reference, counted
     * - rooms: what the rooms' graph is made of, and flow: the network's graph {ids: the chosen, to keep to their part} (data/derived-graph)
     * - records: Poster {ids, depth, more, inverse, open} in IFC-DB's form (graphOf), with IFClite's tables in a worker of its own
     * - ifcStructure: one of IFC's 50 structures {spec: data/ifc-structures, ids, reveal, open}, its relationships as nodes; and
     *   ifcStructures {specs}: which of them the file has, {present: [{id, count}]}; records takes a `spec` too
     * @param {'overview'|'structure'|'near'|'classes'|'rooms'|'flow'|'records'|'ifcStructure'|'ifcStructures'} kind @param {string} key
     * @param {() => Promise<Uint8Array|null>} bytes @param {object} [fields] @returns {Promise<any>}
     */
    async function graphAsk(kind, key, bytes, fields = {}) {
      const type = ({ overview: 'gover', structure: 'gstruct', near: 'gnear', classes: 'gclasses', records: 'grecords', rooms: 'grooms', flow: 'gflow', ifcStructure: 'gifc', ifcStructures: 'gifcs' })[kind];
      if (!type) throw new Error('graph: unknown question ' + kind);
      if (type !== 'grecords' && type !== 'gifc' && type !== 'gifcs') return heldCall((m, transfer) => call(m, null, transfer), heldKeys, Object.assign({}, fields, { type, key: String(key) }), bytes);
      let release = schemaOfKey.get(String(key));
      let got = null;
      if (!release) {
        got = await bytes();
        if (!got) throw new Error(D.t('model.err.nofile'));
        const file = fileSchemaOf(got);
        const found = GRAPH_SCHEMAS.find((x) => file.name.startsWith(x[0]));
        if (!found) throw new Error(D.t(file.step ? 'model.graph.err.schema' : 'model.err.notifc', { schema: file.name || '?' }));
        release = found[1];
        schemaOfKey.set(String(key), release);
      }
      const w = await recordsWorker();
      const known = got;
      return heldCall(w.send, recordKeys, Object.assign({}, fields, { type, key: String(key), release }), known ? async () => known : bytes);
    }
    /**
     * How an element's body is made (P-75, data/ifc-shape), from the file held by `key` as the graph holds it: its items, profiles and
     * measures in metres with their STEP ids, its type, layers and plane, and a curtain wall's parts.
     * @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {number} element @returns {Promise<any>}
     */
    async function shape(key, bytes, element) {
      try { return await heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), element }, bytes); } catch (err) {
        // The sections show what they are told: in the app's words, the number in the log.
        if (!/^no element #/.test(String((err && err.message) || err))) throw err;
        D.log('ifc-step', String(key), err); throw new Error(D.t('suspects.unread', { n: 1 }));
      }
    }
    /**
     * How many bars the body of each IfcReinforcingBar holds (P-244): one element may stand for a whole row of them.
     * @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {number[]} ids @returns {Promise<Array<[number, number]>>} 0 without a body
     */
    async function barCounts(key, bytes, ids) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), bars: ids }, bytes); }
    /**
     * The cross-section and the line of pipes, ducts and cables (P-1578, P-1576), from the file held by `key`: the material profile's
     * size before the body's, in metres, and the body's pieces as data/run-line reads them.
     * @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {number[]} ids
     * @returns {Promise<Array<[number, {size: {w: number, h: number, round: boolean}|null, wall: number, reach: number, placement: any, items: any[], ends: number[][]|null}|null]>>}
     */
    async function runShapes(key, bytes, ids) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), runs: ids }, bytes); }
    /**
     * Where parts drawn as surfaces may meet others (P-1756, data/body-mouths), in metres in the model's coordinates, and the box of each in its own frame.
     * @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {number[]} ids
     * @returns {Promise<Array<[number, {placement: any, min: number[], max: number[], mouths: Array<{at: number[], way: number[], w: number, h: number, round: boolean, inner: number}>}|null]>>}
     */
    async function mouths(key, bytes, ids) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), mouths: ids }, bytes); }
    /**
     * What ports say of their size (P-1601): Pset_DistributionPortTypePipe and …Duct and the profile of their material, in metres.
     * @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {number[]} ids
     * @returns {Promise<Array<[number, {nominal: number|null, inner: number|null, outer: number|null, width: number|null, height: number|null, profile: {w: number, h: number, round: boolean, wall: number}|null}|null]>>}
     */
    async function portSizes(key, bytes, ids) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), ports: ids }, bytes); }
    /**
     * What flows, and what hinders it, at IFC's own places (P-1610, P-1611), in SI: `ports` with the set points of Pset_DistributionPortTypeDuct and
     * …Pipe, `parts` with what their sets and their types' say and `systems` with the highest velocity; those that say nothing are left out.
     * `types`: the types of ducts and pipes with a profile. `unit`: what one in the file's own unit is in SI.
     * @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {{ports: number[], parts: number[], systems: number[]}} flows
     * @returns {Promise<{unit: {flow: number, velocity: number}, schema: string, ports: Array<[number, {flow: number|null, velocity: number|null, temperature: number|null}]>, systems: Array<[number, number]>,
     *   parts: Array<[number, {design?: number, nominal?: number, stops?: boolean, rough?: number, factor?: number, coefficient?: number, drop?: number, curve?: number[][], pressure?: number, kind?: string, type?: number, typeName?: string, drawn?: boolean}]>,
     *   types: Array<{id: number, name: string, cls: string, size: {w: number, h: number, round: boolean}, wall: number}>}>}
     */
    async function flowValues(key, bytes, flows) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), flows }, bytes); }
    /**
     * What an electrical installation uses, carries and stands (P-1612), in SI, for analysis/electrical-load. @param {string} key @param {() => Promise<Uint8Array|null>} bytes
     * @param {{ports: number[], parts: number[], systems: number[]}} electric @returns {Promise<{unit: {power: number, current: number}, schema: string, ports: Array<[number, any]>, parts: Array<[number, any]>, systems: Array<[number, any]>}>}
     */
    async function electricValues(key, bytes, electric) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), electric }, bytes); }
    /**
     * The sound the parts of a ventilation system make and take in octave bands, and the room each is contained in, for analysis/duct-sound (P-1613). @param {string} key @param {() => Promise<Uint8Array|null>} bytes
     * @param {number[]} sounds @returns {Promise<Array<[number, {what: string, kind?: string, typeName?: string, sound?: number[], heavy?: boolean, damp?: number[], odd?: boolean, has?: boolean, space?: number}]>>}
     */
    async function soundValues(key, bytes, sounds) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gshape', key: String(key), sounds }, bytes); }
    /**
     * What the tables do not hold (data/ifc-details), from the file held by `key`: every alignment's parameters, the presentation
     * layers with their elements, the space boundaries of a room or an `element`, the parts of the roads, or where the elements given stand.
     * @param {'alignments'|'layers'|'bounds'|'boundaries'|'along'|'drawn'|'roadparts'|'followers'|'sweeps'|'sweptall'|'wallfacts'|'likeness'} what @param {string} key @param {() => Promise<Uint8Array|null>} bytes @param {number|number[]} [element] @returns {Promise<any>}
     */
    async function details(what, key, bytes, element) { return heldCall((m, transfer) => call(m, null, transfer), heldKeys, { type: 'gdetails', key: String(key), what, element }, bytes); }
    /** Lets go of the files the graph's questions held, and ends Poster's worker. */
    function graphStop() {
      if (shared.alive() && heldKeys.length) call({ type: 'gdrop' }).catch(() => {});
      heldKeys = [];
      if (records) { records.stop(); records = null; }
      recordKeys = [];
    }
    /** IFC's alphabet for a GlobalId: 128 bits in 22 characters, the first carrying two of them. */
    const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    /** A new GlobalId from 128 random bits. @returns {string} */
    function newGlobalId() {
      const b = new Uint8Array(16);
      crypto.getRandomValues(b);
      let n = 0n;
      for (const x of b) n = (n << 8n) | BigInt(x);
      let s = '';
      for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)] + s; n >>= 6n; }
      return s;
    }
    /**
     * A GlobalId as the UUID it compresses (lower case, with dashes), or null when it is not 22 of IFC's characters.
     * @param {string} g @returns {string|null}
     */
    function uuidOf(g) {
      const s = String(g || '');
      if (!/^[0-3][0-9A-Za-z_$]{21}$/.test(s)) return null;
      let n = 0n;
      for (const ch of s) n = (n << 6n) | BigInt(B64.indexOf(ch));
      const hex = n.toString(16).padStart(32, '0');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    /** 128 bits as IFC's 22 characters. @param {bigint} n */
    function compress(n) {
      let s = '';
      for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)] + s; n >>= 6n; }
      return s;
    }
    /**
     * The same GlobalId for the same key wherever and whenever it is made (F526 a): a UUID's own 128 bits, as IFC compresses a UUID,
     * else 128 bits mixed from the key's characters (four FNV-1a lanes with different starts, each finished with MurmurHash3's fmix32).
     * Not a secret: only so that two exports of the same thing name it the same. @param {string} key @returns {string}
     */
    function globalIdOf(key) {
      const k = String(key);
      const hex = k.replace(/-/g, '');
      if (/^[0-9a-f]{32}$/i.test(hex) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return compress(BigInt('0x' + hex));
      const lanes = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
      for (let i = 0; i < k.length; i++) {
        const c = k.charCodeAt(i);
        for (let j = 0; j < 4; j++) lanes[j] = Math.imul(lanes[j] ^ c ^ (j * 0x5bd1), 0x01000193) >>> 0;
      }
      const fmix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
      let n = 0n;
      for (let j = 0; j < 4; j++) n = (n << 32n) | BigInt(fmix((lanes[j] + Math.imul(lanes[(j + 1) % 4], j + 1)) >>> 0));
      return compress(n);
    }
    /**
     * A STEP string: quotes doubled, a backslash doubled, and every character beyond printable ASCII written as \X2\…\X0\ (UTF-16), or
     * \X4\…\X0\ with eight digits in a text with one outside the first plane (an emoji), whose surrogate pair in \X2\ IfcOpenShell reads as nothing.
     * @param {any} v @param {number} [max] the most characters kept @returns {string}
     */
    function stepString(v, max = 2000) {
      let out = '';
      const chars = Array.from(String(v === null || v === undefined ? '' : v)).slice(0, max); const four = chars.some((ch) => ch.length > 1);
      for (const ch of chars) {
        const c = ch.codePointAt(0) || 0;
        if (c === 39) out += "''";
        else if (c === 92) out += '\\\\';
        else if (c >= 32 && c <= 126) out += ch;
        else if (c < 32) out += ' ';
        else out += (four ? '\\X4\\' : '\\X2\\') + c.toString(16).toUpperCase().padStart(four ? 8 : 4, '0') + '\\X0\\';
      }
      return `'${out}'`;
    }
    return { summary, tables, tableSums, changedPart, climate, plan, terrains, grounds, personal, ownNames, injection, classes, types, pieces, wholes, entities, templates, structures, approvals, anchors, placements, shapes, shapesOfTwo, setup, health, healthMends, imported, controlPlan, graph, validate, graphAsk, shape, barCounts, runShapes, mouths, portSizes, flowValues, electricValues, soundValues, graphStop, withGuard, details, part, idCheck, stop, newGlobalId, globalIdOf, uuidOf, stepString, drawing, materialSets, typeNames };
  });
})();
