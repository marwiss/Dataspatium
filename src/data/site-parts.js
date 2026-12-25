// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of a site model (P-27, in the form P-28 gives them): what stands and lies on the area besides its terrain, from datasets
 * the person has in the workspace (Lantmäteriet's buildings, property division and land cover, NVDB's roads, OpenStreetMap, a
 * municipality's layers, a file). Nothing is fetched here. A layer is one of KINDS and a dataset:
 * - buildings: each footprint in the area an existing building (create_existing_building: an IfcBuilding of its own with status
 *   EXISTING) from the lowest ground at its corners, as high as the source says, else as laser data gives its roof when a point
 *   cloud is chosen (data/site-heights; the volume's Description says that it is estimated and from what), else as its storeys of 3 m
 *   or the height given;
 * - boundaries: each property boundary that reaches the area a line on the plot (create_property_line, IfcAnnotation);
 * - plan: a detailed plan's boundaries (data/site-plan-lines) as lines of the same sort with an ObjectType of their own, prickmark as a
 *   setback line, and the plan named with its designation and whether it applies;
 * - roads, water and landcover: surfaces laid on the terrain (data/site-drape), a line as a band as wide as the source says or as
 *   given; land cover one surface per class. trees: from points, or from the tops of a raster of
 *   tree heights or of a point cloud outside the buildings (data/site-trees), the highest first and at most as many as asked
 *   for, each an element of its own. Each is an IfcGeographicElement (create_geographic_element) with ObjectType ROAD, WATER,
 *   LANDCOVER or VEGETATION, and in IFC 4.3 IFC's own VEGETATION for trees and an IfcRoad in the site for each road by its name,
 *   which holds its surface.
 * - every layer's elements refer to where they come from (set_document): the dataset, its publisher, licence and the day it was
 *   fetched. A source's address is never written, since it may hold a key.
 * A dataset of several layers (a GeoPackage) or OpenStreetMap gives each kind the rows that are it. A change set holds a limited
 * number of steps: the buildings and boundaries nearest the area's middle come first, and what is left out is counted. A step
 * (create_elements) holds many of them, and the most of a kind is MOST.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-parts', ['data/datasets', 'data/geo', 'viz/leaflet', 'data/site-model', 'data/site-drape', 'ai/write-tools', 'ai/model-ops', 'data/step-attr', 'data/site-heights', 'data/site-trees', 'data/site-plan-lines'], (datasets, geo, leaflet, siteModel, drape, writeTools, modelOps, stepAttr, siteHeights, siteTrees, sitePlan) => {
    /** The layers beside the terrain, in the order they are offered. */
    const KINDS = ['buildings', 'boundaries', 'plan', 'roads', 'water', 'landcover', 'trees'];
    /** What a layer is by its name (a dataset's, or a layer's in a file of several). */
    const NAMES = {
      buildings: /byggnad|building|bygning|rakennus/i,
      boundaries: /fastighet|registerenhet|\bteig|property|parcel|cadastral|matrikel|kiinteist/i,
      plan: /detaljplan|\bplan\b/i,
      roads: /v[äa]g(?!g)|nvdb|road|highway|\bgat[ua]|k[öo]rf[äa]lt/i,
      water: /vatten|hydro|\bsj[öo]|water|\bvann/i,
      landcover: /markt[äa]cke|marktyp|land_?cover|land_?use|arealdekke|markanv/i,
      trees: /tr[äa]d|\btree/i,
    };
    const WATER_CLASS = /vatten|\bsj[öo]|\bhav|vattendrag|\b[åa]\b|water|river|lake|\bsea\b/i;
    /** The columns read for a value, by what it is. */
    const COLUMNS = {
      class: /^(objekttyp|marktyp|markslag|klass|typ|type|class|landuse|natural|leisure)$/i,
      label: /^(fastighetsbeteckning|beteckning|name|namn|husnummer|byggnadsnamn\d*|gatunamn)$/i,
      height: /^(height|h[oö]jd|byggnadsh[oö]jd|tr[aä]dh[oö]jd|building:height)$/i,
      storeys: /^(building:levels|antal_?v[aå]ningar|v[aå]ningar)$/i,
      width: /^(width|bredd|v[aä]gbredd|k[oö]rbanebredd)$/i,
      crown: /^(diameter_crown|krondiameter|kronbredd)$/i,
    };
    const OSM = ['building', 'highway', 'natural', 'waterway', 'landuse', 'leisure', 'water'];
    const DEFAULTS = { height: 6, width: 6, tree: 10, most: 500 };
    const STOREY = 3; const STREAM = 2; const MAX_TREES = 2000; const MAX_CLASSES = 8; const MAX_ROWS = 20000; const BATCH = 2000;
    /** The most of a kind taken when create_elements holds many in a step, and the steps that must be left for it to be used. */
    const MOST = { buildings: 2000, boundaries: 1000, plan: 1000 }; const BATCH_ROOM = 40;
    const MAX_ROADS = 20;
    /** How far above the ground each surface lies, in metres, so that it is seen over the terrain and over the one below. */
    const LIFT = { landcover: 0.02, water: 0.04, roads: 0.06 };
    const OBJECT = { landcover: 'LANDCOVER', water: 'WATER', roads: 'ROAD', trees: 'VEGETATION' };
    const mm = (v) => Math.round(v * 1000) / 1000;
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** A measure as a source writes it ("7,5 m"), within bounds; null otherwise. */
    function measure(v, from, to) {
      const m = /^\s*(\d+(?:[.,]\d+)?)\s*m?\s*$/i.exec(String(v === null || v === undefined ? '' : v));
      const n = m ? Number(m[1].replace(',', '.')) : NaN;
      return n >= from && n <= to ? n : null;
    }

    /**
     * Which layers a dataset seems to be, by its name: offered first for them. @param {string} name @returns {string[]}
     */
    const kindsOf = (name) => (/osm|openstreetmap/i.test(name) ? KINDS.slice() : KINDS.filter((k) => NAMES[k].test(name)));

    /**
     * A dataset's features at the area, in the project's coordinates.
     * @param {string} id @param {(e: number, n: number) => number[]} fromTM @param {number[][]} area the area's ring in SWEREF 99 TM
     * @returns {Promise<{name: string, meta: any, rows: Array<{type: string, parts: any[], values: Record<string, any>}>, truncated: boolean}>}
     */
    async function read(id, fromTM, area) {
      const handle = await datasets.ensureOpen(id);
      const name = String((handle.meta && handle.meta.name) || id);
      const geometry = leaflet.geometryColumn(handle.columns);
      const lonLat = geometry ? null : leaflet.coordinateColumns(handle.columns);
      const out = { name, meta: handle.meta || {}, rows: /** @type {any[]} */ ([]), truncated: false };
      if (!geometry && !lonLat) return out;
      const crs = geo.crsOfMeta(handle.meta) || undefined;
      const xs = area.map((p) => p[0]); const ys = area.map((p) => p[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      const others = handle.columns.map((c) => c.name).filter((c) => c !== geometry).slice(0, 80);
      const picked = (geometry ? [geometry] : [lonLat.lon, lonLat.lat]).concat(others).map(q).join(', ');
      const first = geometry ? 1 : 2;
      for (let last = 0; !out.truncated;) {
        const r = await handle.engine.exec(`select rowid, ${picked} from data where rowid > ? order by rowid limit ${BATCH}`, [last]);
        const batch = r[0] ? r[0].values : [];
        if (!batch.length) break;
        for (const row of batch) {
          last = Number(row[0]);
          const shape = geometry ? geo.parseGeometry(row[1]) : row[1] === null || row[2] === null ? null : { type: 'Point', coordinates: [Number(row[1]), Number(row[2])] };
          if (!shape || !shape.coordinates) continue;
          const projected = geo.isProjected([shape]);
          const toTM = (p) => {
            if (!projected) return geo.wgs84ToSweref(p[0], p[1]);
            const ll = geo.toWgs84({ type: 'Point', coordinates: [p[0], p[1]] }, crs);
            return ll && !geo.isProjected([ll]) ? geo.wgs84ToSweref(ll.coordinates[0], ll.coordinates[1]) : null;
          };
          const map = (c, f) => (typeof c[0] === 'number' ? f(c) : c.map((x) => map(x, f)));
          const own = [Infinity, Infinity, -Infinity, -Infinity];
          map(shape.coordinates, (p) => { own[0] = Math.min(own[0], p[0]); own[1] = Math.min(own[1], p[1]); own[2] = Math.max(own[2], p[0]); own[3] = Math.max(own[3], p[1]); return null; });
          const c = [[own[0], own[1]], [own[2], own[1]], [own[2], own[3]], [own[0], own[3]]].map(toTM);
          if (c.some((p) => !p || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) continue;
          const at = /** @type {number[][]} */ (c);
          // A metre to spare: a box in degrees is not quite one in metres.
          if (Math.max(...at.map((p) => p[0])) < box[0] - 1 || Math.min(...at.map((p) => p[0])) > box[2] + 1 || Math.max(...at.map((p) => p[1])) < box[1] - 1 || Math.min(...at.map((p) => p[1])) > box[3] + 1) continue;
          const here = map(shape.coordinates, (p) => { const tm = /** @type {number[]} */ (toTM(p)); return fromTM(tm[0], tm[1]); });
          const type = String(shape.type).replace('Multi', '');
          if (type !== 'Polygon' && type !== 'LineString' && type !== 'Point') continue;
          const values = {};
          others.forEach((n, i) => { values[n] = row[i + 1 + first]; });
          out.rows.push({ type, parts: String(shape.type).startsWith('Multi') ? here : [here], values });
          if (out.rows.length >= MAX_ROWS) { out.truncated = true; break; }
        }
        await breathe();
      }
      return out;
    }

    /** A row's value of a column that says it, or of OpenStreetMap's tags. */
    function valueOf(row, re) {
      for (const [k, v] of Object.entries(row.values)) if (re.test(k.replace(/^tags\./, '')) && v !== null && v !== '') return v;
      for (const [k, v] of Object.entries(row.tags || {})) if (re.test(k) && v !== '') return v;
      return null;
    }
    /**
     * The rows of a dataset that are of a kind. @param {{name: string, rows: any[]}} data @param {string} kind
     * @param {boolean} [apart] whether the layer Water is chosen too, so that land cover leaves its water to it
     */
    function rowsOf(data, kind, apart = false) {
      const osm = data.rows.some((r) => 'osm_id' in r.values);
      const layered = !osm && data.rows.some((r) => r.values.lager && NAMES[kind].test(String(r.values.lager)));
      return data.rows.filter((r) => {
        if (osm) {
          if (!r.tags) { r.tags = {}; try { r.tags = Object.assign({}, JSON.parse(r.values.tags || '{}')); } catch (_err) { /* no tags */ } for (const k of OSM) if (r.values[k]) r.tags[k] = r.values[k]; }
          const g = r.tags;
          if (kind === 'buildings') return !!g.building && g.building !== 'no';
          if (kind === 'roads') return !!g.highway && r.type !== 'Point';
          if (kind === 'trees') return g.natural === 'tree';
          const wet = g.natural === 'water' || !!g.waterway || !!g.water;
          if (kind === 'water') return wet;
          return kind === 'landcover' && !(wet && apart) && r.type === 'Polygon' && !!(g.landuse || g.natural || g.leisure || wet);
        }
        const lager = r.values.lager ? String(r.values.lager) : '';
        const cover = NAMES.landcover.test(lager || data.name);
        // A layer named as another kind is not this one, but land cover holds water too.
        if (lager && (layered ? !NAMES[kind].test(lager) : !(kind === 'water' && cover) && KINDS.some((k) => k !== kind && NAMES[k].test(lager)))) return false;
        // Land cover tells its water by its class: it is the layer Water's when that is chosen.
        const of = valueOf(r, COLUMNS.class);
        if (kind === 'landcover') return !apart || of === null || !WATER_CLASS.test(String(of));
        if (kind === 'water' && !NAMES.water.test(lager || data.name) && of !== null) return WATER_CLASS.test(String(of));
        return true;
      });
    }

    /** Whether a ring reaches an area: a corner of one inside the other. */
    const reaches = (ring, area) => ring.some((p) => siteModel.inRing(p[0], p[1], area)) || (ring.length > 2 && area.some((p) => siteModel.inRing(p[0], p[1], ring)));
    const middle = (ring) => { const n = ring.length; return ring.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]); };
    const text = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, 120));

    /**
     * The steps of the layers chosen, to stand after those that place the site and make its terrain.
     * @param {{layers: Array<{kind: string, id: string, heights?: string, most?: number}>, terrain: any, area: number[][], fromTM: (e: number, n: number) => number[],
     *   schema?: string, site?: string|null, names?: string[], roads?: string[], before?: number, refs?: number, terrainSource?: {name: string, description: string}|null,
     *   height?: number, width?: number, z0?: number|null}} input
     *   layers: each its kind and dataset, and for the buildings `heights`, a point cloud their heights are estimated from,
     *   and for trees from a raster or a point cloud `most`, how many are taken at most;
     *   terrain: create_terrain's arguments, the ground the layers lie on; area: its ring in SWEREF 99 TM; names and
     *   roads: the buildings and the IfcRoads the model has; site: its IfcSite's GlobalId, for IFC 4.3's IfcRoad; before: the steps
     *   and refs: the refs that come first; terrainSource: what the terrain (new-1) refers to; height and width: a building's and a
     *   road's where the source has none; z0: the height above the sea of the project's zero
     * @returns {Promise<{steps: Array<{tool: string, args: any}>, layers: Array<{kind: string, name: string, count: number, left: number, truncated: boolean, estimated?: number, without?: number, tops?: boolean, unmasked?: boolean}>}>}
     */
    async function stepsOf(input) {
      const { terrain, area, fromTM } = input;
      const limits = modelOps.LIMITS;
      const most = { points: Number(limits.max_terrain_points) || 100000, triangles: Number(limits.max_terrain_triangles) || 200000 };
      const ground = drape.surfaceOf(terrain);
      const ring = area.map((p) => fromTM(p[0], p[1]));
      const centre = middle(ring);
      const height = Number(input.height) > 0 ? Number(input.height) : DEFAULTS.height;
      const width = Number(input.width) > 0 ? Number(input.width) : DEFAULTS.width;
      const read1 = new Map();
      const chosen = [];
      for (const l of KINDS.map((k) => input.layers.find((x) => x.kind === k)).filter(Boolean)) {
        const layer = /** @type {{kind: string, id: string}} */ (l);
        const record = await datasets.get(layer.id);
        const own = layer.kind === 'trees' && siteTrees.usable(record) ? record : null;
        if (!read1.has(layer.id)) read1.set(layer.id, own ? { name: own.name, meta: own, rows: [], truncated: false } : await read(layer.id, fromTM, area));
        const data = read1.get(layer.id);
        chosen.push({ kind: layer.kind, id: layer.id, heights: layer.heights || '', most: layer.most || DEFAULTS.most, raster: own, data, rows: own ? [] : layer.kind === 'plan' ? data.rows : rowsOf(data, layer.kind, input.layers.some((x) => x.kind === 'water')) });
      }
      const steps = []; const told = []; const refsBy = new Map(); let refs = input.refs || 0;
      const refsOf = (id) => { if (!refsBy.has(id)) refsBy.set(id, []); return refsBy.get(id); };
      const add = (tool, args, id) => { steps.push({ tool, args }); refs++; const ref = 'new-' + refs; refsOf(id).push(ref); return ref; };
      /** A list in parts no longer than a step may hold. */
      const chunks = (list) => { const size = Number(limits.max_ids) || 500; return Array.from({ length: Math.ceil(list.length / size) }, (_c, i) => list.slice(i * size, (i + 1) * size)); };
      const tell = (c, count, left, more) => told.push(Object.assign({ kind: c.kind, name: c.data.name, count, left: Math.max(0, left), truncated: c.data.truncated }, more));

      /** What create_geographic_element is told of a layer: IFC's own type for trees in IFC 4.3, else its name. */
      const kindOf = (c) => (c.kind === 'trees' && input.schema === 'IFC4X3' ? { predefined_type: 'VEGETATION' } : { object_type: OBJECT[c.kind] });
      /** An IfcGeographicElement of a surface, given what it is. */
      const element = (c, name, geometry) => add('create_geographic_element', Object.assign({ name, points: geometry.points, triangles: geometry.triangles }, kindOf(c)), c.id);
      /** Whether a layer's roads become an IfcRoad each, by name: in IFC 4.3, where the model has a site for them. */
      const facility = (c) => c.kind === 'roads' && input.schema === 'IFC4X3' && !!input.site;
      const roads = new Set((input.roads || []).map((x) => x.trim().toLowerCase()));
      for (const c of ['landcover', 'water', 'roads'].map((k) => chosen.find((x) => x.kind === k)).filter(Boolean)) {
        const groups = new Map(); let count = 0;
        for (const r of c.rows) {
          const w = c.kind === 'roads' ? measure(valueOf(r, COLUMNS.width), 1, 60) || width : c.kind === 'water' ? measure(valueOf(r, COLUMNS.width), 0.5, 500) || STREAM : 0;
          const polygons = r.type === 'Polygon' ? r.parts : r.type === 'LineString' && w ? r.parts.flatMap((line) => drape.strip(line, w)) : [];
          if (!polygons.length || !polygons.some((p) => p[0] && reaches(p[0], ring)) && r.type === 'Polygon') continue;
          const cls = c.kind === 'landcover' ? text(valueOf(r, COLUMNS.class)) || c.data.name : facility(c) ? text(valueOf(r, COLUMNS.label)).replace(/\//g, '-') : '';
          if (!groups.has(cls)) groups.set(cls, { polygons: [], n: 0 });
          const g = groups.get(cls); g.polygons.push(...polygons); g.n++;
        }
        const list = Array.from(groups.entries()).sort((a, b) => b[1].n - a[1].n);
        // The classes beyond the most common ones as one.
        const kept = facility(c) ? MAX_ROADS : MAX_CLASSES;
        const rest = list.splice(kept - 1 < list.length - 1 ? kept - 1 : list.length);
        if (rest.length) list.push([D.t(facility(c) ? 'sitemodel.layer.roads.rest' : 'sitemodel.layer.rest'), { polygons: rest.flatMap((x) => x[1].polygons), n: rest.reduce((s, x) => s + x[1].n, 0) }]);
        for (const [cls, g] of list) {
          await breathe();
          let laid = null;
          try { laid = drape.drape(ground, g.polygons, LIFT[c.kind], most); } catch (err) {
            if (err && err.over) throw Object.assign(new Error(D.t('sitemodel.err.layer', { layer: D.t('sitemodel.layer.' + c.kind) })), { key: 'sitemodel.err.layer' });
            throw err;
          }
          if (!laid) continue;
          const name = cls || D.t('sitemodel.layer.' + c.kind);
          const ref = element(c, name, laid); count += g.n;
          if (!facility(c)) continue;
          let own = name;
          for (let i = 2; roads.has(own.toLowerCase()); i++) own = `${name} ${i}`;
          roads.add(own.toLowerCase());
          const road = 'new-' + (++refs);  // the surface refers to the source, not the road
          steps.push({ tool: 'create_spatial', args: { ifc_class: 'IfcRoad', parent: input.site, name: own, long_name: null, description: null, predefined_type: null, object_type: null, usage_type: null, at: null, elevation: null, rotation: null } });
          steps.push({ tool: 'assign', args: { ids: [ref], storey: null, material: null, category: null, container: road } });
        }
        tell(c, count, 0);
      }
      const wood = chosen.find((c) => c.kind === 'trees');
      const feet = chosen.find((c) => c.kind === 'buildings');
      if (wood) {
        const tops = wood.raster ? await siteTrees.treesOf(wood.raster, { area, fromTM, z0: Number(input.z0) || 0, groundAt: ground.heightAt, footprints: feet ? feet.rows.filter((r) => r.type === 'Polygon').flatMap((r) => r.parts.map((p) => p[0])) : [] }) : null;
        const all = tops ? tops.map((p) => ({ x: p.x, y: p.y, height: p.height, radius: p.crown / 2 })) : wood.rows.filter((r) => r.type === 'Point').flatMap((r) => r.parts.map((p) => {
          const h = measure(valueOf(r, COLUMNS.height), 0.5, 80) || DEFAULTS.tree;
          return { x: p[0], y: p[1], height: h, radius: (measure(valueOf(r, COLUMNS.crown), 0.5, 40) || Math.min(8, Math.max(1.6, h * 0.4))) / 2 };
        })).filter((p) => siteModel.inRing(p.x, p.y, ring));
        const mostTrees = Math.min(MAX_TREES, wood.raster ? wood.most : MAX_TREES);
        const description = wood.raster ? D.t(siteHeights.usable(wood.raster) ? 'sitemodel.trees.laser' : 'sitemodel.trees.is', { source: wood.data.name.slice(0, 80) }).slice(0, 255) : null;
        // Each tree an element of its own, as many in a step as it holds.
        const items = all.slice(0, mostTrees).map((p) => ({ p, z: ground.heightAt(p.x, p.y) })).filter((x) => x.z !== null)
          .map(({ p, z }) => ({ tree: { at: [mm(p.x), mm(p.y), mm(z)], height: mm(p.height), crown: mm(p.radius * 2), trunk: null } }));
        for (const part of chunks(items)) {
          steps.push({ tool: 'create_elements', args: { operation: 'create_geographic_element', common: Object.assign({ name: D.t('sitemodel.tree') }, kindOf(wood), description ? { description } : {}), items: part } });
          for (const _item of part) refsOf(wood.id).push('new-' + (++refs));
        }
        tell(wood, items.length, all.length - mostTrees, wood.raster ? { tops: true, unmasked: !feet } : {});
      }

      // The buildings and the boundaries, nearest the middle first: up to MOST of a kind, as many in a
      // create_elements as it takes, or each a step of its own where the change set has little room left.
      const lines = chosen.find((c) => c.kind === 'boundaries'); const houses = chosen.find((c) => c.kind === 'buildings'); const plan = chosen.find((c) => c.kind === 'plan');
      const documents = Array.from(new Set(chosen.map((c) => c.id)), (id) => Math.max(1, chunks(refsBy.get(id) || []).length)).reduce((a, b) => a + b, 0) + (input.terrainSource ? 1 : 0);
      let room = Math.max(0, (Number(limits.max_steps) || 200) - (input.before || 0) - steps.length - documents);
      const batch = room >= BATCH_ROOM;
      /** Adds elements of one operation: a step each, or together in create_elements, the fields they share told once. */
      const maker = (tool, id, common) => {
        let items = [];
        const end = () => { if (items.length) steps.push({ tool: 'create_elements', args: { operation: tool, common, items } }); items = []; };
        const push = (own) => {
          if (!batch) return add(tool, Object.assign({}, own, common), id);
          if (items.length >= (Number(limits.max_ids) || 500)) end();
          const ref = 'new-' + (++refs); refsOf(id).push(ref); items.push(own);
          return ref;
        };
        return { push, end };
      };
      let trial = writeTools.create('site-parts'); let tried = 0;
      /** Whether the write tools take a step: an outline that crosses itself is left out rather than stopping the rest. */
      const taken = (tool, args) => { if (++tried % 100 === 0) trial = writeTools.create('site-parts'); const got = writeTools.call(trial, tool, args); return !!(got && got.ok); };
      const nearest = (list) => list.map((x) => { const m = middle(x.ring); return Object.assign(x, { d: Math.hypot(m[0] - centre[0], m[1] - centre[1]) }); }).sort((a, b) => a.d - b.d);
      const round = (r) => drape.open(r.map((p) => [mm(p[0]), mm(p[1])]));
      if (lines) {
        const all = nearest(lines.rows.filter((r) => r.type !== 'Point').flatMap((r) => r.parts.map((p) => ({ r, closed: r.type === 'Polygon', ring: round(r.type === 'Polygon' ? p[0] : p) }))).filter((x) => x.ring.length > 1 && reaches(x.ring, ring)));
        const quota = batch ? MOST.boundaries : houses ? Math.min(room, 50) : plan ? Math.min(room, 90) : room; let n = 0;
        const common = { kind: 'boundary', land_id: null }; const make = maker('create_property_line', lines.id, common);
        for (const x of all) {
          if (n >= quota) break;
          const own = { outline: x.closed ? x.ring : null, points: x.closed ? null : x.ring, name: text(valueOf(x.r, COLUMNS.label)) || null };
          if (taken('create_property_line', Object.assign({}, own, common))) { make.push(own); n++; }
          if (n % 100 === 99) await breathe();
        }
        make.end(); if (!batch) room -= n;
        tell(lines, n, all.length - n);
      }
      if (plan) {
        const doc = sitePlan.documentOf(plan.data.meta);
        read1.set(plan.id, Object.assign({}, plan.data, { doc }));
        const all = (await sitePlan.linesOf(plan.rows, round)).filter((x) => reaches(x.ring, ring));
        if (room) room--;  // what the lines are called
        const quota = batch ? MOST.plan : houses ? Math.min(room, 50) : room; let n = 0; const items = [];
        const common = { points: null, land_id: null }; const make = maker('create_property_line', plan.id, common);
        for (const x of all) {
          if (n >= quota) break;
          const own = { outline: x.ring, kind: x.object ? 'boundary' : 'setback', name: x.name };
          if (!taken('create_property_line', Object.assign({}, own, common))) continue;
          const ref = make.push(own); n++;
          if (x.object) items.push({ id: ref, object_type: x.object });
        }
        make.end();
        for (const part of chunks(items)) steps.push({ tool: 'set_attributes', args: { items: part } });
        if (!batch) room -= n; tell(plan, n, all.length - n);
      }
      if (houses) {
        const all = nearest(houses.rows.filter((r) => r.type === 'Polygon').flatMap((r) => r.parts.map((p) => ({ r, rings: p, ring: round(p[0]) }))).filter((x) => { const m = middle(x.ring); return x.ring.length > 2 && siteModel.inRing(m[0], m[1], ring); }));
        const names = new Set((input.names || []).map((x) => x.trim().toLowerCase())); let n = 0; let number = 0;
        const cloud = houses.heights ? await datasets.get(houses.heights) : null;
        // The estimates and what they are called take two steps more: the volumes' descriptions and the point cloud's document.
        if (cloud) room = Math.max(0, room - 2);
        const roofs = cloud ? await siteHeights.heightsOf(cloud, all.map((x) => x.rings), { fromTM, area, z0: Number(input.z0) || 0, groundAt: ground.heightAt }) : [];
        const notes = []; let without = 0;
        const quota = batch ? MOST.buildings : room;
        const common = { top: null, status: 'EXISTING', building: true }; const make = maker('create_existing_building', houses.id, common);
        for (const [k, x] of all.entries()) {
          if (n >= quota) break;
          if (k % 100 === 99) await breathe();
          const zs = x.ring.map((p) => ground.heightAt(p[0], p[1])).filter((z) => z !== null);
          if (!zs.length) continue;
          const said = text(valueOf(x.r, COLUMNS.label)).replace(/\//g, '-');
          let name = said;
          while (!name || names.has(name.toLowerCase())) name = `${said || D.t('sitemodel.building')} ${++number}`;
          const storeys = measure(valueOf(x.r, COLUMNS.storeys), 1, 100); const own = measure(valueOf(x.r, COLUMNS.height), 1, 400);
          const base = mm(Math.min(...zs));
          const roof = !own && roofs[k] && roofs[k].top !== null && roofs[k].top - base >= siteHeights.CLEAR ? mm(roofs[k].top - base) : null;
          const fields = { name, outline: x.ring, base, height: own || roof || (storeys ? storeys * STOREY : height) };
          if (!taken('create_existing_building', Object.assign({}, fields, common))) continue;
          names.add(name.toLowerCase()); const ref = make.push(fields); n++;
          if (!cloud || own) continue;
          if (roof) refsOf(cloud.id).push(ref); else without++;
          notes.push({ id: ref, description: D.t(roof ? 'sitemodel.laser.is' : storeys ? 'sitemodel.laser.storeys' : 'sitemodel.laser.not', { source: cloud.name.slice(0, 60), n: roofs[k].points, day: cloud.model.made || '–' }).slice(0, 255) });
        }
        make.end();
        for (const items of chunks(notes)) steps.push({ tool: 'set_attributes', args: { items } });
        if (cloud) read1.set(cloud.id, { name: cloud.name, meta: cloud });
        tell(houses, n, all.length - n, cloud ? { estimated: notes.length - without, without } : {});
      }
      if (input.terrainSource) steps.push({ tool: 'set_document', args: Object.assign({ ids: ['new-1'], identification: null, location: null, remove: null }, input.terrainSource) });
      for (const [id, all] of refsBy) for (const ids of chunks(all)) steps.push({ tool: 'set_document', args: Object.assign({ ids, identification: null, location: null, remove: null }, sourceOf(read1.get(id))) });
      return { steps, layers: KINDS.map((k) => told.find((x) => x.kind === k)).filter(Boolean) };
    }

    /** What a dataset says of where it comes from, as set_document's name and description. @param {{name: string, meta: any, doc?: {identification: string|null, said: string}}} data */
    function sourceOf(data) {
      const s = data.meta.source || {};
      const by = [s.publisher || s.connectorName, s.publisher && s.connectorName !== s.publisher ? s.connectorName : null, s.endpointName, s.fileName].filter(Boolean).join(', ');
      const day = String(s.fetchedAt || data.meta.createdAt || '').slice(0, 10);
      const licence = s.license && typeof s.license === 'object' ? s.license.name : s.license;
      const parts = [data.doc ? data.doc.said : '', by ? D.t('sitemodel.source.by', { by }) : '', licence ? D.t('sitemodel.source.licence', { licence }) : '', data.meta.model && data.meta.model.made ? D.t('sitemodel.source.made', { day: data.meta.model.made }) : '', day ? D.t('sitemodel.source.day', { day }) : ''].filter(Boolean);
      return Object.assign({ name: data.name.slice(0, 200), description: parts.join(' ').slice(0, 250) || null }, data.doc ? { identification: data.doc.identification } : {});
    }
    /** The names of an IFC file's buildings, from its text. @param {string} file @returns {string[]} */
    const buildingNames = (file) => namesIn(file, 'IFCBUILDING');
    const namesIn = (file, cls) => Array.from(String(file).matchAll(new RegExp(`=\\s*${cls}\\s*\\(\\s*'[^']*'\\s*,[^,]*,\\s*'((?:[^']|'')*)'`, 'gi')), (m) => stepAttr.decodeString(m[1]));
    /** An IFC file's site and its roads, for IFC 4.3's IfcRoad. @param {string} file @returns {{site: string|null, roads: string[]}} */
    const roadsIn = (file) => ({ site: (/=\s*IFCSITE\s*\(\s*'([^']*)'/i.exec(String(file)) || [null, null])[1], roads: namesIn(file, 'IFCROAD') });

    return { KINDS, DEFAULTS, kindsOf, read, rowsOf, stepsOf, sourceOf, buildingNames, roadsIn };
  });
})();
