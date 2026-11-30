// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * CityGML 1.0, 2.0 and 3.0 (`.gml` or `.xml` with a CityModel in a CityGML namespace, which io/import-pipeline finds in the head;
 * PLAN 12 c), read the way io/importers/cityjson reads CityJSON: the file becomes the same city model in memory (vertices and
 * CityObjects with MultiSurface geometries per level of detail and their semantic surfaces), and the CityJSON reader makes of
 * it a map layer of footprints or, with `options.model` (Inhämta's switch Som 3D-modell), a model dataset in 3D at the level of
 * detail chosen (data/mesh-model). Each member of the city model is an object, and its parts (BuildingPart, BridgePart,
 * TunnelPart) objects of their own with their parent. An object's surfaces are its polygons by level of detail: under the
 * properties lod0FootPrint (as ground), lod0RoofEdge (as roof), lod1Solid, lod2MultiSurface and the others, and under its
 * boundary surfaces (GroundSurface, RoofSurface, WallSurface, openings), which give the polygons their semantics; a polygon
 * met twice (an XLink from a solid to a boundary surface's polygon) counts once. XLinks are followed within the file only.
 * Attributes: gml:name, the simple properties (measuredHeight, function, yearOfConstruction …) and the generic attributes of
 * 2.0 and 3.0. Rooms, furniture, implicit geometries (templates), appearances and curves are not read. Positions come from
 * gml:posList and gml:pos (srsDimension, else three), in the system of the first srsName, in the order gml.srsInfo and
 * gml.plausible give; a compound system (horizontal and height) keeps its horizontal part. The XML is read in slices
 * (io/xml-scan), and a file larger than 100 MB is refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/citygml', ['data/encoding', 'io/xml-scan', 'io/importers/gml', 'io/importers/cityjson', 'data/model', 'data/mesh-model'], (encoding, xml, gml, cityjson, model, mesh) => {
    /** The largest file read (`maxBytes`; the tests lower it). */
    const limits = { maxBytes: 100 * 1024 * 1024 };
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const GML = /^https?:\/\/www\.opengis\.net\/gml(\/3\.2)?$/;
    const CITYGML = /opengis\.net\/citygml\//;
    /** Properties that hold parts: objects of their own. */
    const PARTS = new Set(['consistsOfBuildingPart', 'buildingPart', 'consistsOfBridgePart', 'bridgePart', 'consistsOfTunnelPart', 'tunnelPart']);
    /** Properties not read: rooms, furniture, appearances, addresses and the envelope. */
    const SKIP = new Set(['interiorRoom', 'interiorFurniture', 'roomInstallation', 'buildingRoom', 'buildingFurniture', 'bridgeRoom', 'bridgeFurniture', 'hollowSpace', 'tunnelFurniture',
      'appearance', 'appearanceMember', 'address', 'externalReference', 'relativeToTerrain', 'relativeToWater']);
    const POLYGONS = new Set(['Polygon', 'Triangle', 'Rectangle']);
    /** @type {WeakMap<File, Promise<any>>} */
    const cache = new WeakMap();

    /** CityGML has no extension of its own; `.gml` and `.xml` are recognised by their contents. */
    function detect() { return false; }
    /** Whether the start of an XML text is a CityGML city model. @param {string} head */
    const sniff = (head) => { const t = String(head || '').slice(0, 8192); return /<([\w.-]+:)?CityModel[\s>]/.test(t) && CITYGML.test(t); };

    const isGml = (el) => GML.test(el.ns);
    const kid = (el, local) => el.kids.find((c) => c.local === local) || null;
    const idOf = (el) => { for (const k in el.attrs) if (k === 'gml:id' || (k.endsWith(':id') && !k.startsWith('xlink:') && !k.startsWith('xml:'))) return el.attrs[k]; return null; };
    const hrefOf = (el) => { const v = xml.attr(el, 'href'); return v && v[0] === '#' ? v.slice(1) : null; };
    const numbers = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).map(Number);

    /** The horizontal system of an srsName: a compound one's first EPSG code, the AdV names of UTM, else the name as it is. */
    function horizontal(srs) {
      const s = String(srs || '').trim();
      if (/^urn:ogc:def:crs,/i.test(s)) { const m = /EPSG:[\d.]*:(\d+)/i.exec(s); if (m) return 'urn:ogc:def:crs:EPSG::' + m[1]; }
      const adv = /ETRS89_UTM(3[1-5])/i.exec(s);
      if (adv) return 'EPSG:258' + adv[1];
      return s;
    }

    /** A pass over the elements: the ones with a gml:id, and the first srsName. @param {any} root */
    async function index(root) {
      const ids = new Map(); let srs = '';
      const stack = [root]; let since = performance.now(); let n = 0;
      while (stack.length) {
        const el = stack.pop();
        const id = idOf(el);
        if (id && !ids.has(id)) ids.set(id, el);
        if (!srs && el.attrs.srsName) srs = el.attrs.srsName;
        for (let i = el.kids.length - 1; i >= 0; i--) stack.push(el.kids[i]);
        if (++n % 2048 === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
      return { ids, srs };
    }

    /**
     * The city model in memory: CityJSON's form (see the head of the file).
     * @param {any} root the CityModel element (io/xml-scan tree) @returns {Promise<any>}
     */
    async function cityOf(root) {
      const version = (Object.values(root.attrs).map((v) => /opengis\.net\/citygml\/(\d\.\d)$/.exec(String(v))).find(Boolean) || [])[1] || '';
      const { ids, srs } = await index(root);
      const info = gml.srsInfo(horizontal(srs));
      const crs = info.code ? 'EPSG:' + info.code : info.name;
      let swap = null;
      const V = [];
      const dimOf = (el) => { for (let e = el; e; e = e.parent) { const d = Number(e.attrs.srsDimension); if (d >= 2) return d; } return 0; };
      /** The positions of a ring (posList, pos, GML 2's coordinates) as vertex indices, without the repeated last one. */
      function ringOf(ring) {
        let nums = []; let dim = 0;
        const list = kid(ring, 'posList');
        if (list) { nums = numbers(list.text); dim = dimOf(list) || (nums.length % 3 === 0 ? 3 : 2); } else {
          const coords = kid(ring, 'coordinates');
          if (coords) { const tuples = String(coords.text).trim().split(/\s+/).map((tp) => tp.split(',').map(Number)); dim = Math.max(2, Math.min(3, tuples[0] ? tuples[0].length : 2)); nums = tuples.flatMap((tp) => tp.slice(0, dim).concat(new Array(Math.max(0, dim - tp.length)).fill(0))); } else {
            const pos = ring.kids.filter((c) => c.local === 'pos');
            for (const p of pos) { const v = numbers(p.text); dim = dim || dimOf(p) || v.length; nums.push(...v.slice(0, dim)); }
          }
        }
        if (!(dim >= 2)) return [];
        const pts = [];
        for (let i = 0; i + dim <= nums.length; i += dim) pts.push([nums[i], nums[i + 1], dim >= 3 ? nums[i + 2] : 0]);
        if (pts.length && swap === null) {
          const [a, b] = pts[0];
          const asIs = info.yx ? gml.plausible(b, a, info.code) : gml.plausible(a, b, info.code);
          const other = info.yx ? gml.plausible(a, b, info.code) : gml.plausible(b, a, info.code);
          swap = !asIs && other ? !info.yx : info.yx;
        }
        if (pts.length > 1) { const f = pts[0]; const l = pts[pts.length - 1]; if (f[0] === l[0] && f[1] === l[1] && f[2] === l[2]) pts.pop(); }
        return pts.filter((p) => p.every(Number.isFinite)).map((p) => V.push(swap ? [p[1], p[0], p[2]] : p) - 1);
      }
      /** A polygon's rings: exterior first, then interiors (GML 2's outer and inner boundaries too). */
      function polygonOf(el, flip) {
        const rings = [];
        for (const c of el.kids) {
          if (c.local !== 'exterior' && c.local !== 'interior' && c.local !== 'outerBoundaryIs' && c.local !== 'innerBoundaryIs') continue;
          const ring = c.kids.find((r) => r.local === 'LinearRing');
          const idx = ring ? ringOf(ring) : [];
          if (idx.length >= 3) { if (c.local === 'exterior' || c.local === 'outerBoundaryIs') rings.unshift(flip ? idx.reverse() : idx); else rings.push(flip ? idx.reverse() : idx); }
        }
        return rings;
      }

      /** An object's polygons by level of detail, each with its semantic type, and its parts. */
      async function surfaces(obj) {
        /** @type {Map<string, Map<any, {rings: number[][], sem: string}>>} */ const byLod = new Map();
        const parts = [];
        const lodOf = (el) => { const l = kid(el, 'lod'); return l && /^\d/.test(l.text.trim()) ? l.text.trim().slice(0, 1) : null; };
        const stack = [{ el: obj, lod: lodOf(obj) || '', sem: '', flip: false, seen: null }];
        let since = performance.now(); let n = 0;
        while (stack.length) {
          const { el, lod, sem, flip, seen } = stack.pop();
          if (++n % 1024 === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
          for (const c of el.kids) {
            if (isGml(c)) {
              if (c.local === 'boundedBy' || c.local === 'name' || c.local === 'description') continue;
              const ref = hrefOf(c);
              const target = ref ? ids.get(ref) : null;
              if (target) {
                const visited = seen || new Set();
                if (!visited.has(target)) { visited.add(target); stack.push({ el: { kids: [target] }, lod, sem, flip, seen: visited }); }
                continue;
              }
              if (POLYGONS.has(c.local)) {
                if (!byLod.has(lod)) byLod.set(lod, new Map());
                const bucket = byLod.get(lod);
                const had = bucket.get(c);
                if (had) { if (!had.sem && sem) had.sem = sem; continue; }
                const rings = polygonOf(c, flip);
                if (rings.length) bucket.set(c, { rings, sem });
                continue;
              }
              stack.push({ el: c, lod, sem, flip: c.local === 'OrientableSurface' && c.attrs.orientation === '-' ? !flip : flip, seen });
              continue;
            }
            if (PARTS.has(c.local)) { for (const p of c.kids) parts.push(p); continue; }
            if (SKIP.has(c.local) || /Implicit/.test(c.local)) continue;
            const m = /^lod(\d)/.exec(c.local);
            const own = lodOf(c);
            let semantic = sem;
            if (c.local === 'lod0FootPrint') semantic = 'GroundSurface';
            else if (c.local === 'lod0RoofEdge') semantic = 'RoofSurface';
            else if (/^[A-Z]/.test(c.local) && (/Surface$/.test(c.local) || /^(Window|Door)$/.test(c.local))) semantic = c.local;
            stack.push({ el: c, lod: m ? m[1] : own || lod, sem: semantic, flip, seen });
          }
        }
        return { byLod, parts };
      }

      /** An object's attributes: gml:name, simple properties and generic attributes, repeated values joined with "; ". */
      function attributesOf(obj) {
        const out = {};
        const set = (k, v) => { if (v === null || v === '') return; out[k] = out[k] === undefined ? v : out[k] + '; ' + v; };
        const num = (s) => (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s) ? Number(s) : s);
        const generic = (g) => {
          // 2.0: <gen:stringAttribute name="x"><gen:value>…; 3.0: <gen:genericAttribute><gen:StringAttribute><gen:name>x</gen:name><gen:value>…
          const inner = g.local === 'genericAttribute' ? g.kids[0] : g;
          if (!inner) return;
          if (/AttributeSet$/.test(inner.local)) { inner.kids.forEach(generic); return; }
          const name = inner.attrs.name || (kid(inner, 'name') ? kid(inner, 'name').text.trim() : '');
          const v = kid(inner, 'value');
          if (!name || !v) return;
          const text = v.text.trim();
          set(name, /^(int|double|measure)Attribute$/i.test(inner.local) ? num(text) : text);
        };
        for (const c of obj.kids) {
          if (isGml(c)) { if ((c.local === 'name' || c.local === 'description') && c.text.trim()) set(c.local, c.text.trim()); continue; }
          if (/^(string|int|double|date|uri|measure)Attribute$|^genericAttribute(Set)?$/.test(c.local)) { generic(c); continue; }
          if (c.kids.length || PARTS.has(c.local) || /^lod(\d|$)/.test(c.local)) continue;
          const text = c.text.trim();
          if (text) set(c.local, num(text)); else if (xml.attr(c, 'href')) set(c.local, xml.attr(c, 'href'));
        }
        return out;
      }

      const objects = {};
      let count = 0;
      async function add(el, parent) {
        count += 1;
        let id = idOf(el) || el.local + '-' + count;
        while (objects[id]) id += '_';
        const o = { type: el.local, attributes: attributesOf(el) };
        objects[id] = o;
        if (parent) o.parents = [parent];
        const { byLod, parts } = await surfaces(el);
        const geometry = [];
        for (const [lod, bucket] of byLod) {
          const list = Array.from(bucket.values());
          if (!list.length) continue;
          const types = Array.from(new Set(list.map((s) => s.sem).filter(Boolean)));
          const g = { type: 'MultiSurface', lod: lod || '1', boundaries: list.map((s) => s.rings) };
          if (types.length) g.semantics = { surfaces: types.map((type) => ({ type })), values: list.map((s) => (s.sem ? types.indexOf(s.sem) : null)) };
          geometry.push(g);
        }
        if (geometry.length) o.geometry = geometry;
        const children = [];
        for (const p of parts) children.push(await add(p, id));
        if (children.length) o.children = children;
        return id;
      }
      const members = root.kids.filter((c) => !isGml(c) || c.local === 'featureMember').filter((c) => /^(cityObjectMember|featureMember|member)$/.test(c.local)).flatMap((m) => m.kids);
      for (const el of members) await add(el, null);
      return { type: 'CityJSON', version: version || '', metadata: crs ? { referenceSystem: crs } : {}, CityObjects: objects, vertices: V };
    }

    const sourceOf = (props) => { for (const p of props) p[6] = 'CityGML'; return props; };
    const schemaOf = (t) => 'CityGML' + (t.version ? ' ' + t.version : '');

    /** A CityGML text read: the city model in CityJSON's form and its table. @param {string} text */
    async function read(text) {
      if (!sniff(text)) throw new Error(D.t('import.err.citygml'));
      let root;
      try { root = await xml.tree(text); } catch (err) { D.log('import', err); throw new Error(D.t('import.err.citygml')); }
      if (root.local !== 'CityModel') throw new Error(D.t('import.err.citygml'));
      const cj = await cityOf(root);
      if (!Object.keys(cj.CityObjects).length) throw new Error(D.t('import.err.citygml.empty'));
      return Object.assign(cityjson.tableOf(cj), { cj });
    }
    /** The file read once for its preview and its import; a file above `limits.maxBytes` is refused before it is read. @param {File} file */
    function readFile(file) {
      let p = cache.get(file);
      if (!p) {
        p = (async () => {
          const mb = (n) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.ceil(n / 1024) + ' kB');
          if (file.size > limits.maxBytes) throw new Error(D.t('import.err.citygml.large', { size: mb(file.size), max: mb(limits.maxBytes) }));
          const { text } = await encoding.readText(file);
          return read(text);
        })();
        cache.set(file, p);
      }
      return p;
    }

    /** @param {File} file @param {{previewRows?: number, model?: boolean, lod?: string}} [options] */
    async function preview(file, options = {}) {
      const t = await readFile(file);
      const modelAble = cityjson.modelAbleOf(t.cj);
      if (options.model && modelAble) {
        const m = cityjson.modelOf(t.cj, options.lod);
        const triangles = m.parts.reduce((n, p) => n + p.pieces.reduce((k, x) => k + x.index.length / 3, 0), 0);
        const at = (name) => model.IFC_COLUMNS.findIndex((c) => c.name === name);
        return { kind: 'model', format: 'citygml', modelAble, model: { schema: schemaOf(t), format: 'citygml', geometry: 'mesh', elements: m.rows.length, triangles, lod: m.lod, crs: t.crs },
          header: true, columns: ['typ', 'guid', 'namn', 'lod'], declaredTypes: ['text', 'text', 'text', 'text'], totalRows: m.rows.length, crs: t.crs,
          dataRows: m.rows.slice(0, options.previewRows || 100).map((r) => [r[at('typ')], r[at('guid')], r[at('namn')], r[at('objekttyp')]]) };
      }
      return { kind: 'citygml', header: true, columns: t.columns, dataRows: t.rows.slice(0, options.previewRows || 100), totalRows: t.rows.length, crs: t.crs, version: t.version, modelAble };
    }
    /** @param {File} file */
    async function parse(file) {
      const t = await readFile(file);
      return { columns: t.columns, rows: t.rows, meta: Object.assign({ format: 'citygml', version: t.version }, t.crs ? { crs: t.crs } : {}) };
    }
    /** The city model in 3D (`options.model` in Inhämta, with `options.lod`): a model dataset with the file kept. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const t = await readFile(file);
      const m = cityjson.modelOf(t.cj, options.lod);
      return mesh.create({
        name: name || String(file.name || 'CityGML').replace(/\.(gml|xml)$/i, ''), format: 'citygml', schema: schemaOf(t), fileName: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()), type: 'application/gml+xml', parts: m.parts, rows: m.rows, properties: sourceOf(m.properties), up: 'z',
        facts: Object.assign({ lod: m.lod, lods: m.lods, units: { LENGTHUNIT: 'metre' } }, t.crs ? { crs: t.crs } : {}),
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'citygml' },
      });
    }

    return { id: 'citygml', detect, sniff, preview, parse, importFile, read, limits };
  });
})();
