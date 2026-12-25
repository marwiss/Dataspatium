// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Federation (B-199, PLAN 17 h): a model and the models linked to it (data/model-links) as one, so that the linked models' elements
 * are drawn, picked, listed and marked as the model's own. Each file has a slot: the model 0, its links 1 and up in the order its
 * file keeps them. An element's federated id is slot × SLOT + its STEP id, so that the model's own keep their ids and every view that
 * knows only numbers works unchanged; the views ask `split` which file and which STEP id an id is. `mergeStructures` joins the
 * files' structures (data/ifc-step `structures`) with a root per file, `touchesLinked` tells a step of the change set that names a
 * linked file's element, and `localize` makes its ids the file's own, so that the step goes to that file's change set (changes per
 * file, step 2). `compareGeoref` (B-201) sets the models' georeferences against each other from their diagnoses (data/georef
 * diagnose) and gives the values that put a linked model without one on the map with the host, and `mergePlan` says from the same
 * diagnoses where the core's merge_models lays each linked file in the merged one, or why the map cannot tell (P-469). Pure: no
 * worker, no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/federation', ['data/geo'], (geo) => {
    const DEG = Math.PI / 180;
    /** The ids of one file: a STEP id is below it (viz/model-draw FEDERATION_SLOT is the same). */
    const SLOT = 100000000;
    /** The federated id of a file's element. @param {number} slot @param {number} id */
    const idOf = (slot, id) => (slot ? slot * SLOT + Number(id) : Number(id));
    /** The file and the STEP id of a federated id. @param {number} id @returns {{slot: number, id: number}} */
    function split(id) {
      const n = Number(id);
      if (!Number.isFinite(n) || n < SLOT) return { slot: 0, id: n };
      return { slot: Math.floor(n / SLOT), id: n % SLOT };
    }
    /** Whether an id is a linked file's element. @param {any} id */
    const isLinked = (id) => typeof id === 'number' && id >= SLOT;
    /** The slot of a file's root node in the structures. @param {number} slot */
    const fileKey = (slot) => 'file:' + slot;

    /**
     * The ids in a step's arguments that are linked files' elements: every whole number at or above SLOT (coordinates in metres and
     * counts never reach it). @param {any} args @returns {number[]}
     */
    function linkedIn(args) {
      const out = [];
      const walk = (v) => {
        if (typeof v === 'number') { if (Number.isInteger(v) && v >= SLOT) out.push(v); } else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.values(v).forEach(walk);
      };
      walk(args);
      return out;
    }
    /**
     * A step's arguments with every linked file's id made the STEP id in its own file (the step then goes to that file's change
     * set). @param {any} args @returns {any}
     */
    function localize(args) {
      const walk = (v) => (typeof v === 'number' ? (Number.isInteger(v) && v >= SLOT ? v % SLOT : v) : Array.isArray(v) ? v.map(walk)
        : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
      return walk(args);
    }
    /** The one file a step's linked ids are in, null when none, -1 when several. @param {any} args @returns {number|null} */
    function fileOfStep(args) {
      const slots = new Set(linkedIn(args).map((id) => split(id).slot));
      return slots.size === 0 ? null : slots.size === 1 ? slots.values().next().value : -1;
    }
    /**
     * The steps that change each of their elements by itself, so that one over several files is one in each (P-12): never a step that
     * joins elements, places them or names something of the file. Their elements are `ids`, or `items` with an id each.
     */
    const PER_ELEMENT = new Set(['set_properties', 'remove_psets', 'set_status', 'set_attributes', 'set_classification', 'remove_classification', 'compute_quantities', 'delete_elements', 'assign']);
    /**
     * The files a step's elements (`ids` or `items`) are in: the model's own among them, which `fileOfStep` does not see.
     * @param {any} args @returns {number[]}
     */
    function filesOfIds(args) {
      const a = args || {};
      const ids = (Array.isArray(a.ids) ? a.ids : []).concat(Array.isArray(a.items) ? a.items.map((x) => x && x.id) : []);
      return Array.from(new Set(ids.map((id) => (typeof id === 'number' ? split(id).slot : 0)))).sort((x, y) => x - y);
    }
    /** The steps that name no element and say something of the model itself: a classification system, a template for a property set. */
    const IN_EACH = new Set(['add_classification', 'define_pset_template']);
    /** Such a step for each of the files the marked lie in (P-1012); null for any other. @param {string} name @param {any} args @param {Iterable<number>} slots @returns {Array<{slot: number, args: any}>|null} */
    const inEach = (name, args, slots) => (IN_EACH.has(name) ? Array.from(slots, (slot) => ({ slot, args: Object.assign({}, args) })) : null);
    /** A step over several files as one step in each, with the files' own ids; null when it cannot be. @param {string} name @param {any} args @returns {Array<{slot: number, args: any}>|null} */
    function partsOfStep(name, args) {
      const { ids, items, ...rest } = args || {};
      if (!PER_ELEMENT.has(name) || touchesLinked(rest) || (rest.storey ?? rest.container ?? null) !== null) return null;
      const at = (id) => (typeof id === 'number' ? split(id).slot : 0);
      return filesOfIds(args).map((slot) => ({ slot, args: localize(Object.assign({}, rest, Array.isArray(ids) ? { ids: ids.filter((id) => at(id) === slot) } : {}, Array.isArray(items) ? { items: items.filter((x) => at(x && x.id) === slot) } : {})) }));
    }
    /** Whether a step names a linked file's element. @param {any} args */
    const touchesLinked = (args) => linkedIn(args).length > 0;

    /**
     * The files' structures as one (data/ifc-step `structures` of each): the nodes and edges with federated ids (a virtual node's
     * string key gets the slot in front, `2:…`, except the model's own), and in each structure that is a tree a root node per file
     * over that file's roots, named by the file, so that Struktur lists the model first and then each linked model. The network's
     * structures (one level per element) get no file roots. The schema is the model's.
     * @param {Array<{slot: number, name: string, read: any}>} parts the model's first
     * @param {Set<string>} [flat] the structures without roots per file (data/model-structure's network)
     * @returns {{schema: string|null, nodes: Object<string, any>, structures: Object<string, any[][]>, present: Array<{id: string, nodes: number, elements: number}>, files: Array<{slot: number, name: string}>}}
     */
    function mergeStructures(parts, flat) {
      const nodes = {}; const structures = {}; const counts = new Map();
      const files = [];
      const FLAT = flat || new Set(['connections', 'ports', 'boundaries']);
      for (const part of parts || []) {
        const read = part && part.read;
        if (!read || read.error || read.loading) continue;
        const slot = part.slot;
        const key = (id) => (typeof id === 'number' ? idOf(slot, id) : slot ? slot + ':' + id : id);
        files.push({ slot, name: part.name });
        for (const [id, rec] of Object.entries(read.nodes || {})) {
          const num = /^\d+$/.test(id) ? Number(id) : id;
          nodes[String(key(num))] = slot ? Object.assign({}, rec, { f: slot }) : rec;
        }
        const root = fileKey(slot);
        nodes[root] = { c: read.schema || 'IFC', n: part.name, s: 1, z: slot, file: slot };
        for (const [sid, edges] of Object.entries(read.structures || {})) {
          const list = structures[sid] || (structures[sid] = []);
          const held = new Set(); const parents = [];
          for (const e of edges) {
            const p = key(e[0]); const c = key(e[1]);
            list.push(e.length > 2 ? [p, c, e[2]] : [p, c]);
            held.add(String(c));
            if (!parents.includes(p)) parents.push(p);
          }
          if (!FLAT.has(sid)) for (const p of parents) if (!held.has(String(p))) list.push([root, p]);
          for (const id of (read.alone && read.alone[sid]) || []) list.push([root, key(id)]);
          const was = counts.get(sid) || { id: sid, nodes: 0, elements: 0 };
          const own = (read.present || []).find((x) => x.id === sid);
          counts.set(sid, { id: sid, nodes: was.nodes + (own ? own.nodes : 0) + (FLAT.has(sid) ? 0 : 1), elements: was.elements + (own ? own.elements : 0) });
        }
      }
      const first = (parts || []).find((p) => p && p.read && !p.read.error);
      return { schema: first ? first.read.schema || null : null, nodes, structures, present: Array.from(counts.values()), files };
    }

    const letters = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    /** A coordinate system's name made comparable: its EPSG code when the app knows it (data/geo crsIdentity), else its letters. @param {any} crs */
    const crsKey = (crs) => String(geo.crsIdentity(crs).code || letters(crs));
    /**
     * How two systems of one kind, given as names and as the codes the app reads them as, stand to each other: 'same' and 'differ'
     * when both are known; 'unnamed' when one says nothing; and for a name the app does not know, 'alike' when both write the same
     * one and 'unsure' when they do not, as the two may still be the same. @returns {'same'|'differ'|'unnamed'|'alike'|'unsure'}
     */
    function standOf(a, b, codeA, codeB) {
      if (codeA && codeB) return codeA === codeB ? 'same' : 'differ';
      const x = letters(a); const y = letters(b);
      if (!codeA && !x || !codeB && !y) return 'unnamed';
      return x === y ? 'alike' : 'unsure';
    }
    /** Two placements' plan systems (standOf). @param {any} a @param {any} b */
    function plansOf(a, b) {
      const p = geo.crsIdentity(a.crs); const q = geo.crsIdentity(b.crs);
      return !p.named || !q.named ? 'unnamed' : standOf(a.crs, b.crs, p.plan, q.plan);
    }
    /**
     * The matrix that carries a linked model's own metres into the host's by both models' map placements (data/georef placementOf):
     * the link's point to the map, then from the map into the host, inverse(host) · link. It is column-major for the 3D view's
     * frame, Y up, where an IFC point (x, y, z) is (x, z, -y) (viz/model-draw toIfc and fromIfc); the coordination matrices are
     * applied around it there. Only differences of the eastings and northings enter it, so the large map numbers stay out of the
     * meshes. @param {any} host @param {any} link @returns {number[]}
     */
    function mapMatrix(host, link) {
      const kh = Number(host.scale) || 1; const kz = Number(host.scaleZ) || kh;
      const s = (Number(link.scale) || 1) / kh; const sz = (Number(link.scaleZ) || Number(link.scale) || 1) / kz;
      const phi = ((Number(link.rotation) || 0) - (Number(host.rotation) || 0)) * DEG;
      const c = Math.cos(phi); const si = Math.sin(phi);
      const rh = (Number(host.rotation) || 0) * DEG;
      const de = (Number(link.eastings) || 0) - (Number(host.eastings) || 0); const dn = (Number(link.northings) || 0) - (Number(host.northings) || 0);
      // The link's origin in the host's own coordinates (IFC, Z up).
      const dx = (Math.cos(rh) * de + Math.sin(rh) * dn) / kh; const dy = (-Math.sin(rh) * de + Math.cos(rh) * dn) / kh;
      const dz = ((Number(link.height) || 0) - (Number(host.height) || 0)) / kz;
      return [s * c, 0, -s * si, 0, 0, sz, 0, 0, s * si, 0, s * c, 0, dx, dz, -dy, 1];
    }
    /**
     * How a linked model is placed in the host (BIMcollab Zoom's and Bonsai's rule): by the map when both models have a map
     * placement (data/georef placementOf) in the same coordinate system, however it is written, or when one of them does not name its
     * system or both give it the same name unknown to the app (`why` 'crs-unknown'); origin to origin when neither has one, when only
     * one has (`why` 'mixed', the georeference is then ignored), when they name different systems (`why` 'crs'), or when a name
     * unknown to the app leaves open whether they do ('crs-name'). `matrix` (mapMatrix) only by the map.
     * @param {any} host the host's placement or null @param {any} link the link's placement or null
     * @returns {{how: 'map'|'origin', why: ''|'mixed'|'crs'|'crs-name'|'crs-unknown', crs: string, matrix: number[]|null}}
     */
    function placeLink(host, link) {
      if (!host && !link) return { how: 'origin', why: '', crs: '', matrix: null };
      if (!host || !link) return { how: 'origin', why: 'mixed', crs: (host || link).crs || '', matrix: null };
      const stand = plansOf(host, link);
      if (stand === 'differ' || stand === 'unsure') return { how: 'origin', why: stand === 'differ' ? 'crs' : 'crs-name', crs: host.crs + ' / ' + link.crs, matrix: null };
      return { how: 'map', why: stand === 'same' ? '' : 'crs-unknown', crs: host.crs || link.crs || '', matrix: mapMatrix(host, link) };
    }

    /**
     * How a file of the federation is placed, as the end of its text's key (`model.federation.placed.<key>`), the same in the 3D
     * view's Filer and in the clash check. @param {{slot: number, placed: any}} file @returns {string}
     */
    function placedKey(file) {
      const p = file.placed;
      return !file.slot ? (p.how === 'map' ? 'host' : 'host.none') : p.how === 'map' ? (p.why === 'crs-unknown' ? 'map.nocrs' : 'map') : p.why || 'origin';
    }

    /** Metres and degrees within which two placements are the same, and metres past which two parts of one site are unlikely to lie apart. */
    const SAME_DISTANCE = 1;
    const SAME_ANGLE = 0.01;
    const UNLIKELY_DISTANCE = 1000;
    /** An angle in (-180, 180]. */
    const wrap = (a) => { const x = ((((a + 180) % 360) + 360) % 360) - 180; return x === -180 ? 180 : x; };
    /** The EPSG code a system's name stands for, written EPSG:nnnn ('EPSG 3879' → 'EPSG:3879', 'SWEREF 99 TM' → 'EPSG:3006'); '' for one the app does not know. @param {any} crs */
    function epsgOf(crs) { const { code } = geo.crsIdentity(crs); return code ? 'EPSG:' + code : ''; }

    /**
     * The map conversion that puts a linked model without one on the map with the host, for normalize_georeference: the host's own,
     * since the two lie origin to origin in the project's coordinates (after the IfcSite's placement), which is what a conversion
     * places. A host whose building is square to the project and whose link still has the host's turn in its IfcSite is the exception:
     * there the link's site is reckoned out, so that its building lands on the host's. Null when it cannot be known: no readable EPSG
     * code, a scaled conversion, a link whose site cannot be moved, or a host whose site was moved into its conversion here (`moved`)
     * with a link that does not carry the turn, as the host's project coordinates are no longer those the link shares; nor when it
     * would lay the two more than OTHER_PLACE apart.
     * @param {any} host @param {any} link the diagnoses @param {boolean} moved
     * @returns {{crs: string, eastings: number, northings: number, height: number, rotation: number}|null}
     */
    function giveOf(host, link, moved) {
      const got = conversionOf(host, link, moved);
      if (!got) return null;
      // Where the two lie on the map by it: a file that has the map's coordinates in itself already would get them twice, and one that
      // lies round its own origin would end in the sea (G342, G344). Neither shares the other's project coordinates.
      const [a, b] = [mapPoint(host.placement, lies(host)), mapPoint(got, lies(link))];
      return Math.hypot(a[0] - b[0], a[1] - b[1]) > OTHER_PLACE ? null : got;
    }
    /** Metres between two files that no longer can be of one project. */
    const OTHER_PLACE = 100000;
    /** Where a file lies in its project's coordinates, in metres: its elements when they are far away, else its site. @param {any} d the diagnosis @returns {number[]} */
    function lies(d) {
      const has = (code) => (d.findings || []).find((f) => f.code === code);
      const inShapes = has('map_in_geometry'); const far = has('far_from_origin');
      return inShapes ? [inShapes.eastings, inShapes.northings] : far && far.point ? far.point : d.site ? d.site.offset : [0, 0];
    }
    /** A point of a project on the map by a conversion. @param {any} p @param {number[]} at */
    function mapPoint(p, at) { const c = Math.cos(p.rotation * DEG); const s = Math.sin(p.rotation * DEG); return [p.eastings + c * at[0] - s * at[1], p.northings + s * at[0] + c * at[1]]; }
    /** The conversion of `giveOf` before it is tried against where the files lie. @param {any} host @param {any} link @param {boolean} moved */
    function conversionOf(host, link, moved) {
      const p = host.placement; const crs = epsgOf(p.crs);
      if (!crs || !link.movable || Math.abs(p.scale - 1) > 1e-6 || Math.abs(p.scaleZ - 1) > 1e-6) return null;
      const out = { crs, eastings: p.eastings, northings: p.northings, height: p.height, rotation: p.rotation };
      const turns = (d) => !!d.site && (Math.abs(d.site.rotation) > SAME_ANGLE || Math.hypot(...d.site.offset) > 0.001);
      if (turns(host)) return out;
      if (link.site && Math.abs(link.site.rotation) > SAME_ANGLE && Math.abs(wrap(link.site.rotation - p.rotation)) <= SAME_ANGLE) {
        const r = wrap(p.rotation - link.site.rotation); const c = Math.cos(r * DEG); const s = Math.sin(r * DEG); const [x, y, z] = link.site.offset;
        return { crs, eastings: p.eastings - (c * x - s * y), northings: p.northings - (s * x + c * y), height: p.height - z, rotation: r };
      }
      return moved ? null : out;
    }
    /**
     * The linked models' georeferences against the host's (B-201), from the diagnoses (data/georef diagnose; null for a file that
     * could not be read). Each link's `state`:
     * - 'same': the same place origin to origin and by the map; 'none': neither is georeferenced, origin to origin;
     * - 'mixed' (warn): one is and the other is not (`missing` says which), so the georeference is set aside; `give` is then the
     *   conversion that puts the link right (giveOf) when the host has one, `take` the same for the host when the link has it, and
     *   `moved` that it cannot be known since the site of the one that has it went into its conversion here;
     * - 'conflict': both are, and the map puts the link `distance` metres and `rotation` degrees from where origin to origin would. An
     *   app that ignores one of them shows the models elsewhere. The map is IFC's answer, so it is only said ('info'), until the
     *   distance is more than parts of one site are likely to have (warn);
     * - 'crs' (warn): different coordinate systems, so the map cannot place the link; `unsure` when a name unknown to the app leaves
     *   open whether they are.
     * @param {any} host @param {any[]} links @param {{moved?: boolean, movedLinks?: boolean[]}} [o] moved: the host's site went into its
     *   conversion in this app; movedLinks: the same for each link
     * @returns {{state: string, links: Array<{state: string, level: 'ok'|'info'|'warn', missing: ''|'host'|'link', crs: string, distance: number, rotation: number, give: any, take: any, moved: boolean, unsure: boolean}>}} state: the worst of the links'
     */
    function compareGeoref(host, links, o = {}) {
      const a = (host && host.placement) || null;
      const list = (links || []).map((link, i) => {
        const b = (link && link.placement) || null;
        const placed = placeLink(a, b);
        /** @type {{state: string, level: 'ok'|'info'|'warn', missing: ''|'host'|'link', crs: string, distance: number, rotation: number, give: any, take: any, moved: boolean, unsure: boolean}} */
        const out = { state: 'none', level: 'ok', missing: '', crs: placed.crs, distance: 0, rotation: 0, give: null, take: null, moved: false, unsure: false };
        if (!a && !b) return out;
        if (!a || !b) {
          const give = a && link ? giveOf(host, link, !!o.moved) : null;
          const take = b && host ? giveOf(link, host, !!(o.movedLinks || [])[i]) : null;
          return Object.assign(out, { state: 'mixed', level: 'warn', missing: a ? 'link' : 'host', give, take, moved: !!o.moved && !give && !!a && !!link && !!giveOf(host, link, false) });
        }
        if (!placed.matrix) return Object.assign(out, { state: 'crs', level: 'warn', unsure: placed.why === 'crs-name' });
        const m = placed.matrix;
        out.distance = Math.hypot(m[12], m[13], m[14]);
        out.rotation = wrap(b.rotation - a.rotation);
        if (out.distance <= SAME_DISTANCE && Math.abs(out.rotation) <= SAME_ANGLE) return Object.assign(out, { state: 'same' });
        return Object.assign(out, { state: 'conflict', level: out.distance > UNLIKELY_DISTANCE ? 'warn' : 'info' });
      });
      const order = ['crs', 'mixed', 'conflict', 'same', 'none'];
      return { state: order.find((x) => list.some((l) => l.state === x)) || 'none', links: list };
    }

    /** The relative difference of two scales the merge can make up for, and the metres and degrees below which nothing is moved (the core's). */
    const SAME_SCALE = 1e-9;
    /**
     * Where Slå ihop till en fil lays each linked file in the model's coordinates, or why it cannot: the rules of the core's
     * merge_models (ifc-model-ops 1.55.0, placement 'map'), said before Python starts, but that the systems are compared by what
     * their names stand for (the core compares the names, so it may refuse what this lays by the map: code georef_crs). From
     * the diagnoses (data/georef diagnose) by compareGeoref. Each link's `how`: 'map' (moved `distance` metres and `rotation` degrees), 'same' (there already), 'origin'
     * (neither file is georeferenced) or 'refuse' with `why`: 'missing.host' or 'missing.link' (only one is), 'crs', 'vertical',
     * 'crs-name' or 'vertical-name' (a name unknown to the app, which may or may not be the other's system),
     * 'scale' (they differ, or do not fit the length unit), 'operation' (IfcRigidOperation) or 'wcs'. `own` and `other` are the
     * host's and the link's systems for these; `unknown` when one does not name its system, or both by a name unknown to the app;
     * `far` when the distance is more than parts of one site are likely to have. @param {any} host @param {any[]} links
     * @returns {{refused: boolean, moved: boolean, keeps: boolean, links: Array<{how: 'map'|'same'|'origin'|'refuse', why: string, distance: number, rotation: number, own: string, other: string, unknown: boolean, far: boolean}>}} keeps: the merged file has the host's georeference
     */
    function mergePlan(host, links) {
      const rigid = (d) => !!d && (d.findings || []).some((f) => f.code === 'other_operation' && f.name === 'IfcRigidOperation');
      const a = (host && host.placement) || null;
      const compared = compareGeoref(host, links).links;
      const list = (links || []).map((link, i) => {
        const b = (link && link.placement) || null; const c = compared[i];
        /** @type {{how: 'map'|'same'|'origin'|'refuse', why: string, distance: number, rotation: number, own: string, other: string, unknown: boolean, far: boolean}} */
        const out = { how: 'origin', why: '', distance: c.distance, rotation: c.rotation, own: '', other: '', unknown: false, far: false };
        const refuse = (why, own = '', other = '') => Object.assign(out, { how: 'refuse', why, own, other });
        if (rigid(host) || rigid(link)) return refuse('operation');
        if (!a && !b) return out;
        if (!a || !b) return refuse('missing.' + (a ? 'link' : 'host'));
        if (c.state === 'crs') return refuse(c.unsure ? 'crs-name' : 'crs', a.crs, b.crs);
        const heights = geo.compareHeights(a, b);
        if (heights.state === 'differ' || heights.state === 'unsure') return refuse(heights.state === 'differ' ? 'vertical' : 'vertical-name', heights.own, heights.other);
        const zOf = (p) => Number(p.scaleZ) || Number(p.scale) || 1;
        if (Math.abs((Number(b.scale) || 1) / (Number(a.scale) || 1) - 1) > SAME_SCALE || Math.abs(zOf(b) / zOf(a) - 1) > SAME_SCALE) return refuse('scale');
        const wa = host.wcs; const wb = link.wcs;
        if (wa && wb && wa.some((v, k) => v.some((x, n) => Math.abs(x - wb[k][n]) > 1e-6))) return refuse('wcs');
        out.unknown = plansOf(a, b) !== 'same';
        if (c.distance <= 1e-6 && Math.abs(c.rotation) <= 1e-7) { out.how = 'same'; return out; }
        if (Math.abs((Number(a.scale) || 1) - 1) > 0.01) return refuse('scale');
        out.how = 'map';
        out.far = c.distance > UNLIKELY_DISTANCE;
        return out;
      });
      return { refused: list.some((l) => l.how === 'refuse'), moved: list.some((l) => l.how === 'map'), keeps: !!a || rigid(host), links: list };
    }

    return { SLOT, idOf, split, isLinked, fileKey, linkedIn, touchesLinked, localize, fileOfStep, filesOfIds, partsOfStep, inEach, mergeStructures, crsKey, epsgOf, mapMatrix, placeLink, placedKey, compareGeoref, mergePlan };
  });
})();
