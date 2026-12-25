// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * CityJSON 1.1 and 2.0 (3D city models: `.city.json`, or `.json` with `"type": "CityJSON"`, which io/import-pipeline finds in
 * the head), and CityJSONSeq (`.city.jsonl`, or `.jsonl` whose first line is a CityJSON object: that line's metadata and
 * transform, then one CityJSONFeature per line with its own vertices, joined here into one city model), as a map layer (PLAN 12 c). Each CityObject becomes a row with its id, type, parents and attributes, the LoD of the
 * geometry read (the lowest LoD with surfaces), its lowest and highest height (`z_min`, `z_max`) and a footprint on the ground
 * as GeoJSON: the surfaces marked GroundSurface, else the lowest surface that is not vertical when it covers at least half of
 * the object's extent, else the convex hull of its vertices. The `transform` (scale and translate) is applied, and the system of
 * `metadata.referenceSystem` (an EPSG URL or URN, or OGC's crs-compound URL) is kept as the dataset's, as the GeoJSON and GML
 * importers keep theirs, so that the map converts the coordinates; a compound system with heights (EPSG:5845 SWEREF 99 TM +
 * RH 2000, or the URL's two parts) keeps its code, the map converts by its plan system (data/geo.crsCode) and the heights stay. With `options.model` (Inhämta's switch) the file becomes a model dataset in 3D instead
 * (data/mesh-model): an element per CityObject with its surfaces at the level of detail chosen (`options.lod`, the highest by
 * default; an object without it gets the nearest below, else above), triangulated with their holes and coloured by their
 * semantic surfaces, templates placed, and the attributes as properties. Textures and materials are not read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/cityjson', ['data/encoding', 'data/model', 'data/mesh-model', 'data/geo'], (encoding, model, mesh, geo) => {
    const EXT = /\.city\.json$/i;
    /** A CityJSONSeq file: one JSON object per line. */
    const SEQ = /\.city\.jsonl$/i;
    /** The row's own columns, before and after the attributes; an attribute with one of these names is `attributes.<name>`. */
    const HEAD = ['id', 'type', 'parents', 'lod', 'z_min', 'z_max'];
    const TAIL = ['geometry_type', 'geometry'];
    const OWN = new Set(HEAD.concat(TAIL));
    /** @type {WeakMap<File, Promise<{columns: string[], rows: any[][], crs: string, version: string}>>} */
    const cache = new WeakMap();

    /** @param {File} file */
    function detect(file) { return EXT.test(file.name) || SEQ.test(file.name); }
    /** Whether the start of a JSON text is a CityJSON file or the first line of a CityJSONSeq. @param {string} head */
    const sniff = (head) => /"type"\s*:\s*"CityJSON"/.test(head);

    /**
     * A CityJSONSeq text as one CityJSON object: the first line's metadata, transform and templates, and each CityJSONFeature's
     * objects with its vertices appended and its boundaries moved by as many (the vertices of a feature are its own, numbered from
     * 0, and share the first line's transform). Null when the text is not a sequence. @param {string} text
     */
    function joinSeq(text) {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) return null;
      let head;
      try { head = JSON.parse(lines[0]); } catch (_e) { return null; }
      if (!head || head.type !== 'CityJSON') return null;
      let second;
      try { second = JSON.parse(lines[1]); } catch (_e) { return null; }
      if (!second || second.type !== 'CityJSONFeature') return null;
      const out = Object.assign({}, head, { CityObjects: Object.assign({}, head.CityObjects || {}), vertices: (head.vertices || []).slice() });
      const shift = (b, n) => (Array.isArray(b) ? b.map((x) => shift(x, n)) : Number.isInteger(b) ? b + n : b);
      for (let i = 1; i < lines.length; i++) {
        let f;
        try { f = i === 1 ? second : JSON.parse(lines[i]); } catch (_e) { throw new Error(D.t('import.err.cityjson')); }
        if (!f || f.type !== 'CityJSONFeature' || !f.CityObjects) continue;
        const n = out.vertices.length;
        for (const v of f.vertices || []) out.vertices.push(v);
        for (const [id, o] of Object.entries(f.CityObjects)) {
          if (!o || typeof o !== 'object') continue;
          out.CityObjects[id] = Array.isArray(o.geometry) ? Object.assign({}, o, { geometry: o.geometry.map((g) => (g && g.boundaries ? Object.assign({}, g, { boundaries: shift(g.boundaries, n) }) : g)) }) : o;
        }
      }
      return out;
    }

    /** The system of `metadata.referenceSystem` as "EPSG:<code>" (an OGC URL, or CityJSON 1.0's URN), else the text, or ''. */
    function crsOf(cj) {
      const ref = cj.metadata && cj.metadata.referenceSystem;
      if (!ref) return '';
      const s = String(ref).trim();
      // OGC's compound URL: a Nordic compound code when the two parts make one (SWEREF 99 TM + RH 2000 is EPSG:5845), else the URL.
      if (/crs-compound/i.test(s)) {
        const plan = geo.crsCode(s); const height = geo.compoundHeight(s);
        const code = Object.keys(geo.COMPOUND).find((k) => geo.COMPOUND[k][0] === plan && geo.HEIGHT_SYSTEMS[geo.COMPOUND[k][1]] === height);
        return code ? 'EPSG:' + code : s;
      }
      const m = /\/EPSG\/[\d.]+\/(\d+)$/i.exec(s) || /EPSG:[\d.]*:(\d+)$/i.exec(s);
      return m ? 'EPSG:' + m[1] : s;
    }
    /** The vertices in the file's system: scaled and translated when the file has a `transform`, to the micrometre. */
    function verticesOf(cj) {
      const list = Array.isArray(cj.vertices) ? cj.vertices : [];
      const tf = cj.transform;
      if (!tf || !Array.isArray(tf.scale) || !Array.isArray(tf.translate)) return list;
      const s = tf.scale.map(Number); const t = tf.translate.map(Number);
      const r = (v) => Math.round(v * 1e6) / 1e6;
      return list.map((p) => [r(p[0] * s[0] + t[0]), r(p[1] * s[1] + t[1]), r((p[2] || 0) * s[2] + t[2])]);
    }

    /** Every vertex index in nested boundaries. */
    const flat = (b, out) => { if (Array.isArray(b)) for (const x of b) { if (Array.isArray(x)) flat(x, out); else if (Number.isInteger(x)) out.push(x); } return out; };
    const at = (a, ix) => ix.reduce((x, i) => (Array.isArray(x) ? x[i] : null), a);
    /** The surfaces of a geometry (rings of vertex indices) with their semantic type, '' where none. */
    function surfacesOf(g) {
      const b = Array.isArray(g.boundaries) ? g.boundaries : [];
      const sem = g.semantics && Array.isArray(g.semantics.surfaces) ? g.semantics : null;
      const typeAt = (ix) => { const v = sem ? at(sem.values, ix) : null; return Number.isInteger(v) && sem.surfaces[v] ? String(sem.surfaces[v].type || '') : ''; };
      const out = [];
      if (g.type === 'MultiSurface' || g.type === 'CompositeSurface') b.forEach((s, i) => out.push({ rings: s, type: typeAt([i]) }));
      else if (g.type === 'Solid') b.forEach((shell, j) => (shell || []).forEach((s, i) => out.push({ rings: s, type: typeAt([j, i]) })));
      else if (g.type === 'MultiSolid' || g.type === 'CompositeSolid') b.forEach((solid, k) => (solid || []).forEach((shell, j) => (shell || []).forEach((s, i) => out.push({ rings: s, type: typeAt([k, j, i]) }))));
      return out.filter((s) => Array.isArray(s.rings) && Array.isArray(s.rings[0]) && s.rings[0].length >= 3);
    }

    /** Twice the signed area of a ring in the plane (positive anticlockwise). */
    const signed = (ring) => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i]; const q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
    /** A closed GeoJSON ring, anticlockwise for the outer ring and clockwise for the holes (RFC 7946). */
    const ringOf = (ring, outer) => { const r = (signed(ring) > 0) === outer ? ring.slice() : ring.slice().reverse(); r.push(r[0]); return r; };
    /** The convex hull of points in the plane, anticlockwise (Andrew's monotone chain). */
    function hull(points) {
      const p = Array.from(new Map(points.map((x) => [x[0] + ',' + x[1], x])).values()).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (p.length < 3) return p;
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = []; const upper = [];
      for (const x of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], x) <= 0) lower.pop(); lower.push(x); }
      for (const x of p.slice().reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], x) <= 0) upper.pop(); upper.push(x); }
      return lower.slice(0, -1).concat(upper.slice(0, -1));
    }

    /**
     * The footprint of a geometry on the ground, as GeoJSON in the file's system (see the head of the file), or null.
     * @param {any} g a CityJSON geometry @param {number[][]} V the vertices
     */
    function footprint(g, V) {
      const ok = (i) => Array.isArray(V[i]);
      const xy = (i) => [V[i][0], V[i][1]];
      const polygon = (s) => s.rings.filter((r) => Array.isArray(r) && r.length >= 3 && r.every(ok)).map((r, k) => ringOf(r.map(xy), k === 0));
      const surfaces = surfacesOf(g).filter((s) => s.rings[0].every(ok));
      const ground = surfaces.filter((s) => s.type === 'GroundSurface');
      if (ground.length) return ground.length === 1 ? { type: 'Polygon', coordinates: polygon(ground[0]) } : { type: 'MultiPolygon', coordinates: ground.map(polygon) };
      const shell = hull(flat(g.boundaries, []).filter(ok).map(xy));
      const extent = shell.length >= 3 ? Math.abs(signed(shell)) : 0;
      let best = null; let low = Infinity;
      for (const s of surfaces) {
        if (!(extent > 0) || Math.abs(signed(s.rings[0].map(xy))) < extent * 0.5) continue;
        const z = s.rings[0].reduce((m, i) => m + (V[i][2] || 0), 0) / s.rings[0].length;
        if (z < low) { best = s; low = z; }
      }
      if (best) return { type: 'Polygon', coordinates: polygon(best) };
      if (shell.length >= 3) return { type: 'Polygon', coordinates: [ringOf(shell, true)] };
      if (shell.length === 2) return { type: 'LineString', coordinates: shell };
      return shell.length ? { type: 'Point', coordinates: shell[0] } : null;
    }
    /** The geometry a row is read from: the lowest LoD with surfaces, else the first. */
    function geometryOf(o) {
      const list = (Array.isArray(o.geometry) ? o.geometry : []).filter((g) => g && typeof g === 'object');
      const lod = (g) => { const n = Number(g.lod); return Number.isFinite(n) ? n : Infinity; };
      const withSurfaces = list.filter((g) => surfacesOf(g).length).sort((a, b) => lod(a) - lod(b));
      return withSurfaces[0] || list[0] || null;
    }
    const value = (v) => (v === undefined ? null : v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

    /**
     * A CityJSON object as a table: one row per CityObject, with the union of their attributes as columns.
     * @param {any} cj the parsed file @returns {{columns: string[], rows: any[][], crs: string, version: string}}
     */
    function tableOf(cj) {
      if (!cj || typeof cj !== 'object' || cj.type !== 'CityJSON' || !cj.CityObjects || typeof cj.CityObjects !== 'object') throw new Error(D.t('import.err.cityjson'));
      const V = verticesOf(cj);
      const objects = [];
      for (const [id, o] of Object.entries(cj.CityObjects)) {
        if (!o || typeof o !== 'object') continue;
        const row = { id, type: o.type === undefined ? null : String(o.type), parents: Array.isArray(o.parents) && o.parents.length ? o.parents.join(', ') : null };
        if (o.attributes && typeof o.attributes === 'object') for (const [k, v] of Object.entries(o.attributes)) row[OWN.has(k) ? 'attributes.' + k : k] = value(v);
        const g = geometryOf(o);
        const zs = g ? flat(g.boundaries, []).filter((i) => Array.isArray(V[i])).map((i) => Number(V[i][2])).filter(Number.isFinite) : [];
        const shape = g ? footprint(g, V) : null;
        Object.assign(row, { lod: g && g.lod !== undefined ? String(g.lod) : null, z_min: zs.length ? zs.reduce((a, b) => Math.min(a, b)) : null, z_max: zs.length ? zs.reduce((a, b) => Math.max(a, b)) : null,
          geometry_type: shape ? shape.type : null, geometry: shape ? JSON.stringify(shape) : null });
        objects.push(row);
      }
      if (!objects.length) throw new Error(D.t('import.err.cityjson.empty'));
      // The row's own columns first, the attributes in the order they appear, and the geometry last, as in the GeoJSON importer.
      const seen = new Set(HEAD.concat(TAIL));
      const attributes = [];
      for (const o of objects) for (const k of Object.keys(o)) if (!seen.has(k)) { seen.add(k); attributes.push(k); }
      const columns = HEAD.concat(attributes, TAIL);
      return { columns, rows: objects.map((o) => columns.map((c) => (o[c] === undefined ? null : o[c]))), crs: crsOf(cj), version: cj.version === undefined ? '' : String(cj.version) };
    }

    // ---- 3D (PLAN 12 c): the CityObjects as a model dataset (data/mesh-model) ----------------------------------------------
    /** A level of detail as text ("2.2"), or '' when the geometry has none. */
    const lodText = (g) => (g && g.lod !== undefined && g.lod !== null ? String(g.lod) : '');
    /**
     * A template placed: its geometry with the template's vertices moved by the instance's matrix (row-major 4 × 4) to the
     * reference point, as an ordinary geometry over vertices of its own (`own`).
     */
    function instanceOf(g, cj, V) {
      const tpl = cj['geometry-templates'];
      const geometry = tpl && Array.isArray(tpl.templates) ? tpl.templates[g.template] : null;
      const ref = Array.isArray(g.boundaries) ? V[g.boundaries[0]] : null;
      if (!geometry || !Array.isArray(ref) || !Array.isArray(tpl['vertices-templates'])) return null;
      const m = Array.isArray(g.transformationMatrix) && g.transformationMatrix.length === 16 ? g.transformationMatrix.map(Number) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const own = tpl['vertices-templates'].map((p) => [0, 1, 2].map((r) => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * (p[2] || 0) + m[r * 4 + 3] + (ref[r] || 0)));
      return Object.assign({}, geometry, { lod: geometry.lod !== undefined ? geometry.lod : g.lod, own });
    }
    /** The geometries of an object that have surfaces, a template instance as the geometry it places. */
    function solidsOf(o, cj, V) {
      const list = (Array.isArray(o.geometry) ? o.geometry : []).filter((g) => g && typeof g === 'object');
      return list.map((g) => (g.type === 'GeometryInstance' ? instanceOf(g, cj, V) : g)).filter((g) => g && surfacesOf(g).length);
    }
    /** Every level of detail with surfaces in the file, lowest first. */
    function lodsOf(cj, V = verticesOf(cj)) {
      const seen = new Set();
      for (const o of Object.values(cj.CityObjects || {})) if (o && typeof o === 'object') for (const g of solidsOf(o, cj, V)) seen.add(lodText(g));
      return Array.from(seen).sort((a, b) => (Number(a) || 0) - (Number(b) || 0) || a.localeCompare(b));
    }
    /** The geometry drawn of an object at a level of detail: that one, else the highest below it, else the lowest above it. */
    function geometryAt(o, cj, V, lod) {
      const list = solidsOf(o, cj, V);
      if (!list.length) return null;
      const n = (g) => { const v = Number(lodText(g)); return Number.isFinite(v) ? v : 0; };
      const want = Number(lod);
      return list.find((g) => lodText(g) === lod) || list.filter((g) => n(g) <= want).sort((a, b) => n(b) - n(a))[0] || list.slice().sort((a, b) => n(a) - n(b))[0];
    }
    /** The colour of a surface: its semantic type, else the object's type. */
    function colorOf(surfaceType, objectType, colors) {
      const s = String(surfaceType || ''); const o = String(objectType || '');
      if (/Roof/.test(s)) return colors.roof;
      if (/Wall|Closure|Door|Window/.test(s)) return colors.wall;
      if (/Ground|Floor/.test(s)) return colors.ground;
      if (/Water/.test(s) || /Water/.test(o)) return colors.water;
      if (/TINRelief|LandUse|PlantCover|Vegetation|Road|Railway|TransportSquare/.test(o)) return colors.terrain;
      return /Building|Bridge|Tunnel/.test(o) ? colors.wall : colors.default;
    }
    /**
     * The file as a model: an element per CityObject (also those without a geometry of their own, as rows), its surfaces at the
     * level of detail asked for, triangulated with their holes, coloured by their semantics, and its attributes as properties.
     * @param {any} cj @param {string} [lod] the level asked for; the highest in the file by default
     */
    function modelOf(cj, lod) {
      const V = verticesOf(cj);
      const lods = lodsOf(cj, V);
      const chosen = lod && lods.includes(String(lod)) ? String(lod) : lods[lods.length - 1] || '';
      const parts = []; const rows = []; const properties = [];
      let id = 0;
      for (const [key, o] of Object.entries(cj.CityObjects || {})) {
        if (!o || typeof o !== 'object') continue;
        id += 1;
        const g = geometryAt(o, cj, V, chosen);
        const attrs = o.attributes && typeof o.attributes === 'object' ? o.attributes : {};
        rows.push(mesh.row({ id, guid: key, typ: o.type === undefined ? null : String(o.type), namn: attrs.name === undefined ? null : String(attrs.name), objekttyp: g ? 'LoD ' + lodText(g) : null,
          tagg: Array.isArray(o.parents) && o.parents.length ? o.parents.join(', ') : null, egenskaper: Object.keys(attrs).length ? JSON.stringify({ attributes: attrs }) : null }));
        for (const [name, v] of Object.entries(attrs)) {
          const text = v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : String(v);
          properties.push([id, 'attributes', name, text, typeof v === 'number' && Number.isFinite(v) ? v : null, null, 'CityJSON']);
        }
        if (!g) continue;
        const own = Array.isArray(g.own) ? g.own : V;
        /** @type {Map<number[], {color: number[], positions: number[], index: number[]}>} */ const byColor = new Map();
        for (const s of surfacesOf(g)) {
          if (!s.rings[0].every((i) => Array.isArray(own[i]))) continue;
          const rings = s.rings.filter((r) => Array.isArray(r) && r.length >= 3 && r.every((i) => Array.isArray(own[i]))).map((r) => r.map((i) => own[i]));
          const tri = mesh.triangulate(rings);
          if (!tri.length) continue;
          const color = colorOf(s.type, o.type, mesh.COLORS);
          let piece = byColor.get(color);
          if (!piece) { piece = { color, positions: [], index: [] }; byColor.set(color, piece); }
          const base = piece.positions.length / 3;
          for (const r of rings) for (const p of r) piece.positions.push(p[0], p[1], p[2] || 0);
          for (const k of tri) piece.index.push(base + k);
        }
        if (byColor.size) parts.push({ id, guid: key, cls: String(o.type || ''), pieces: Array.from(byColor.values()) });
      }
      return { parts, rows, properties, lod: chosen, lods };
    }
    /** What Inhämta offers in 3D: the objects with surfaces, the levels of detail and the one shown by default (the highest). */
    function modelAbleOf(cj) {
      const V = verticesOf(cj);
      const lods = lodsOf(cj, V);
      const count = Object.values(cj.CityObjects || {}).filter((o) => o && typeof o === 'object' && solidsOf(o, cj, V).length).length;
      return count ? { count, lods, lod: lods[lods.length - 1] || '' } : null;
    }
    const schemaOf = (t) => 'CityJSON' + (t.version ? ' ' + t.version : '');

    /** The file read once for its preview and its import. @param {File} file */
    function read(file) {
      let p = cache.get(file);
      if (!p) {
        p = (async () => {
          const { text } = await encoding.readText(file);
          const clean = text.replace(/^﻿/, '');
          let cj = SEQ.test(file.name) || /\.jsonl$/i.test(file.name) ? joinSeq(clean) : null;
          if (!cj) try { cj = JSON.parse(clean); } catch (_e) { cj = joinSeq(clean); if (!cj) throw new Error(D.t('import.err.cityjson')); }
          return Object.assign(tableOf(cj), { cj });
        })();
        cache.set(file, p);
      }
      return p;
    }

    /** @param {File} file @param {{previewRows?: number, model?: boolean, lod?: string}} [options] */
    async function preview(file, options = {}) {
      const t = await read(file);
      const modelAble = modelAbleOf(t.cj);
      if (options.model && modelAble) {
        const m = modelOf(t.cj, options.lod);
        const triangles = m.parts.reduce((n, p) => n + p.pieces.reduce((k, x) => k + x.index.length / 3, 0), 0);
        const at = (name) => model.IFC_COLUMNS.findIndex((c) => c.name === name);
        return { kind: 'model', format: 'cityjson', modelAble, model: { schema: schemaOf(t), format: 'cityjson', geometry: 'mesh', elements: m.rows.length, triangles, lod: m.lod, crs: t.crs },
          header: true, columns: ['typ', 'guid', 'namn', 'lod'], declaredTypes: ['text', 'text', 'text', 'text'], totalRows: m.rows.length, crs: t.crs,
          dataRows: m.rows.slice(0, options.previewRows || 100).map((r) => [r[at('typ')], r[at('guid')], r[at('namn')], r[at('objekttyp')]]) };
      }
      return { kind: 'cityjson', header: true, columns: t.columns, dataRows: t.rows.slice(0, options.previewRows || 100), totalRows: t.rows.length, crs: t.crs, version: t.version, modelAble };
    }

    /** @param {File} file */
    async function parse(file) {
      const t = await read(file);
      return { columns: t.columns, rows: t.rows, meta: Object.assign({ format: 'cityjson', version: t.version }, t.crs ? { crs: t.crs } : {}) };
    }

    /** The city model in 3D (`options.model` in Inhämta, with `options.lod`): a model dataset with the file kept. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const t = await read(file);
      const m = modelOf(t.cj, options.lod);
      return mesh.create({
        name: name || String(file.name || 'CityJSON').replace(/(\.city)?\.jsonl?$/i, ''), format: 'cityjson', schema: schemaOf(t), fileName: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()), type: 'application/city+json', parts: m.parts, rows: m.rows, properties: m.properties, up: 'z',
        facts: Object.assign({ lod: m.lod, lods: m.lods, units: { LENGTHUNIT: 'metre' } }, t.crs ? { crs: t.crs } : {}),
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'cityjson' },
      });
    }

    return { id: 'cityjson', detect, sniff, preview, parse, importFile, tableOf, joinSeq, footprint, modelOf, lodsOf, modelAbleOf };
  });
})();
