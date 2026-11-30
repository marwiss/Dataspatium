// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * LandXML 1.x (`.xml` with the root LandXML, which io/import-pipeline finds in the head; PLAN 12 c): surveys, alignments and
 * terrain models from road and civil design. By default a map layer: a row per CgPoint (a point with its height), per alignment
 * (its CoordGeom as a line: Line as it is, Curve as an arc in steps of at most two degrees, Spiral as its chord) and per TIN
 * surface (its outline: the edges that only one triangle has, chained into rings, with holes inside outer rings; the convex
 * hull when they do not close), in the system of `CoordinateSystem` (`epsgCode`). LandXML writes points north first
 * ("N E Z"); the rows have east first, as GeoJSON. With `options.model` the TIN surfaces instead become a model dataset in 3D
 * (data/mesh-model), one element per surface, since a terrain of many thousand triangles is a surface to look at, not rows of a
 * table. Profiles (vertical alignments), cross sections, parcels and pipe networks are not read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/landxml', ['data/encoding', 'data/mesh-model'], (encoding, mesh) => {
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const COLUMNS = ['id', 'type', 'name', 'desc', 'code', 'z', 'z_min', 'z_max', 'length', 'sta_start', 'triangles', 'geometry_type', 'geometry'];
    /** @type {WeakMap<File, Promise<any>>} */
    const cache = new WeakMap();

    /** LandXML has no extension of its own; `.landxml` is read by name, `.xml` by its root. @param {File} file */
    function detect(file) { return /\.landxml$/i.test(String((file && file.name) || '')); }
    /** Whether the start of an XML text is a LandXML file. @param {string} head */
    const sniff = (head) => /<(\w+:)?LandXML[\s>]/.test(String(head || '').slice(0, 4096));

    const kids = (el, name) => Array.from(el.children).filter((c) => c.localName === name);
    const kid = (el, name) => kids(el, name)[0] || null;
    const all = (el, name) => Array.from(el.getElementsByTagNameNS('*', name));
    const nums = (s) => String(s || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const r6 = (v) => Math.round(v * 1e6) / 1e6;
    /** A point as LandXML writes it ("N E [Z]") turned to [E, N, Z]; a `pntRef` names a CgPoint. */
    function pointOf(el, named) {
      if (!el) return null;
      const ref = el.getAttribute('pntRef');
      if (ref && named.has(ref)) return named.get(ref);
      const v = nums(el.textContent);
      if (v.length < 2 || !v.slice(0, 2).every(Number.isFinite)) return null;
      return [v[1], v[0], Number.isFinite(v[2]) ? v[2] : null];
    }
    const text = (v) => (v === null || v === undefined || v === '' ? null : String(v));
    const num = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

    /** The system as "EPSG:<code>" from `epsgCode`, else its name, or ''. */
    function crsOf(root) {
      const cs = kid(root, 'CoordinateSystem');
      if (!cs) return '';
      const code = String(cs.getAttribute('epsgCode') || '').trim();
      if (/^\d+$/.test(code)) return 'EPSG:' + code;
      return String(cs.getAttribute('horizontalCoordinateSystemName') || cs.getAttribute('name') || '').trim();
    }
    /** The linear unit of the file (`Units/Metric` or `Units/Imperial`), or ''. */
    function unitOf(root) {
      const units = kid(root, 'Units');
      const u = units ? units.children[0] : null;
      return u ? String(u.getAttribute('linearUnit') || '') : '';
    }

    /** An arc from a to b around c, clockwise or not, as points in steps of at most two degrees (a and b included). */
    function arc(a, b, c, cw) {
      const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
      const t0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
      let sweep = Math.atan2(b[1] - c[1], b[0] - c[0]) - t0;
      if (cw) { while (sweep >= 0) sweep -= 2 * Math.PI; } else { while (sweep <= 0) sweep += 2 * Math.PI; }
      if (Math.abs(sweep) >= 2 * Math.PI - 1e-12 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-9) sweep = 0;
      const n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 90)));
      const out = [];
      for (let i = 1; i < n; i++) { const t = t0 + (sweep * i) / n; out.push([r6(c[0] + r * Math.cos(t)), r6(c[1] + r * Math.sin(t))]); }
      return out;
    }
    /** An alignment's horizontal geometry as a line of [E, N]: its CoordGeom in order. */
    function alignmentLine(al, named) {
      const geom = kid(al, 'CoordGeom');
      const line = [];
      const push = (p) => { if (!p) return; const q = [r6(p[0]), r6(p[1])]; const last = line[line.length - 1]; if (!last || last[0] !== q[0] || last[1] !== q[1]) line.push(q); };
      for (const el of geom ? Array.from(geom.children) : []) {
        const start = pointOf(kid(el, 'Start'), named); const end = pointOf(kid(el, 'End'), named);
        if (el.localName === 'Curve') {
          const centre = pointOf(kid(el, 'Center'), named);
          push(start);
          if (start && end && centre) for (const p of arc(start, end, centre, String(el.getAttribute('rot') || '').toLowerCase() === 'cw')) push(p);
          push(end);
        } else if (el.localName === 'Line' || el.localName === 'Spiral' || el.localName === 'IrregularLine') {
          if (el.localName === 'IrregularLine') { const pts = nums((kid(el, 'PntList2D') || kid(el, 'PntList3D') || el).textContent); push(start); for (let i = 0; i + 1 < pts.length; i += kid(el, 'PntList3D') ? 3 : 2) push([pts[i + 1], pts[i]]); push(end); } else { push(start); push(end); }
        }
      }
      return line;
    }

    /** Twice the signed area of a ring of [E, N]. */
    const signed = (ring) => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i]; const q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
    const closed = (ring, outer) => { const r = (signed(ring) > 0) === outer ? ring.slice() : ring.slice().reverse(); r.push(r[0]); return r; };
    function inside(p, ring) {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    }
    function hull(points) {
      const p = Array.from(new Map(points.map((x) => [x[0] + ',' + x[1], x])).values()).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (p.length < 3) return p;
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = []; const upper = [];
      for (const x of p) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], x) <= 0) lower.pop(); lower.push(x); }
      for (const x of p.slice().reverse()) { while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], x) <= 0) upper.pop(); upper.push(x); }
      return lower.slice(0, -1).concat(upper.slice(0, -1));
    }
    /**
     * A TIN's outline as GeoJSON: the edges that only one triangle has, chained into rings; rings inside an odd number of others
     * are holes. The convex hull when the edges do not chain (triangles that turn different ways).
     * @param {number[][]} faces as indices into pts @param {number[][]} pts [E, N, Z]
     */
    function outline(faces, pts) {
      const count = new Map();
      const key = (a, b) => (a < b ? a + ' ' + b : b + ' ' + a);
      for (const f of faces) for (let k = 0; k < 3; k++) { const kk = key(f[k], f[(k + 1) % 3]); count.set(kk, (count.get(kk) || 0) + 1); }
      const next = new Map();
      for (const f of faces) for (let k = 0; k < 3; k++) { const a = f[k]; const b = f[(k + 1) % 3]; if (count.get(key(a, b)) === 1) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); } }
      const rings = []; let broken = false;
      for (const startAt of Array.from(next.keys())) {
        while ((next.get(startAt) || []).length) {
          const ring = [startAt]; let at = next.get(startAt).pop(); let guard = faces.length * 3 + 3;
          while (at !== startAt && guard-- > 0) { ring.push(at); const list = next.get(at); if (!list || !list.length) { broken = true; break; } at = list.pop(); }
          if (at !== startAt) { broken = true; break; }
          if (ring.length >= 3) rings.push(ring.map((i) => [pts[i][0], pts[i][1]]));
        }
        if (broken) break;
      }
      const xy = Array.from(new Set(faces.flat())).map((i) => [pts[i][0], pts[i][1]]);
      if (broken || !rings.length) { const h = hull(xy); return h.length >= 3 ? { type: 'Polygon', coordinates: [closed(h, true)] } : null; }
      rings.sort((a, b) => Math.abs(signed(b)) - Math.abs(signed(a)));
      /** @type {Array<{outer: number[][], holes: number[][][]}>} */ const polys = [];
      const placed = [];
      for (const ring of rings) {
        const around = placed.filter((x) => inside(ring[0], x.ring));
        if (around.length % 2 === 0) { const poly = { outer: ring, holes: [] }; polys.push(poly); placed.push({ ring, poly }); } else {
          const owner = around[around.length - 1];
          owner.poly.holes.push(ring); placed.push({ ring, poly: owner.poly });
        }
      }
      const coords = polys.map((p) => [closed(p.outer, true)].concat(p.holes.map((h) => closed(h, false))));
      return coords.length === 1 ? { type: 'Polygon', coordinates: coords[0] } : { type: 'MultiPolygon', coordinates: coords };
    }

    /** The TIN surfaces: their points ([E, N, Z]) and visible faces (index triples), name and description. */
    async function surfacesOf(root) {
      const out = [];
      let since = performance.now();
      for (const s of all(root, 'Surface')) {
        const def = kid(s, 'Definition');
        if (!def || (def.getAttribute('surfType') && String(def.getAttribute('surfType')).toUpperCase() !== 'TIN')) continue;
        const pts = []; const at = new Map();
        for (const p of kids(kid(def, 'Pnts') || def, 'P')) {
          const v = nums(p.textContent);
          if (v.length < 2) continue;
          at.set(String(p.getAttribute('id')), pts.length);
          pts.push([v[1], v[0], Number.isFinite(v[2]) ? v[2] : 0]);
          if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        }
        const faces = [];
        for (const f of kids(kid(def, 'Faces') || def, 'F')) {
          if (String(f.getAttribute('i') || '') === '1') continue;
          const ids = String(f.textContent || '').trim().split(/\s+/).map((x) => at.get(x));
          if (ids.length >= 3 && ids.slice(0, 3).every((x) => x !== undefined)) faces.push(ids.slice(0, 3));
          if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        }
        if (faces.length) out.push({ name: text(s.getAttribute('name')), desc: text(s.getAttribute('desc')), pts, faces });
      }
      return out;
    }

    /**
     * A LandXML text read: the map layer's rows, the TIN surfaces, the system, the unit and the version.
     * @param {string} xmlText
     */
    async function read(xmlText) {
      const doc = new DOMParser().parseFromString(String(xmlText || '').replace(/^﻿/, ''), 'application/xml');
      const root = doc.documentElement;
      if (doc.getElementsByTagName('parsererror').length || !root || root.localName !== 'LandXML') throw new Error(D.t('import.err.landxml'));
      const rows = [];
      const named = new Map();
      for (const p of all(root, 'CgPoint')) {
        const pt = pointOf(p, named);
        if (!pt) continue;
        const name = text(p.getAttribute('name'));
        if (name) named.set(name, pt);
        rows.push({ id: name || text(p.getAttribute('oID')), type: 'CgPoint', name, desc: text(p.getAttribute('desc')), code: text(p.getAttribute('code')), z: pt[2],
          geometry: { type: 'Point', coordinates: [r6(pt[0]), r6(pt[1])] } });
      }
      for (const al of all(root, 'Alignment')) {
        const line = alignmentLine(al, named);
        const name = text(al.getAttribute('name'));
        rows.push({ id: name || text(al.getAttribute('oID')), type: 'Alignment', name, desc: text(al.getAttribute('desc')), length: num(al.getAttribute('length')), sta_start: num(al.getAttribute('staStart')),
          geometry: line.length >= 2 ? { type: 'LineString', coordinates: line } : null });
      }
      const surfaces = await surfacesOf(root);
      for (const s of surfaces) {
        const zs = s.pts.map((p) => p[2]);
        rows.push({ id: s.name, type: 'Surface', name: s.name, desc: s.desc, z_min: zs.reduce((a, b) => Math.min(a, b)), z_max: zs.reduce((a, b) => Math.max(a, b)), triangles: s.faces.length, geometry: outline(s.faces, s.pts) });
      }
      if (!rows.length) throw new Error(D.t('import.err.landxml.empty'));
      const table = rows.map((r) => COLUMNS.map((c) => (c === 'geometry_type' ? (r.geometry ? r.geometry.type : null) : c === 'geometry' ? (r.geometry ? JSON.stringify(r.geometry) : null) : r[c] === undefined ? null : r[c])));
      return { columns: COLUMNS, rows: table, surfaces, crs: crsOf(root), unit: unitOf(root), version: text(root.getAttribute('version')) || '' };
    }

    /** The file read once for its preview and its import. @param {File} file */
    function readFile(file) {
      let p = cache.get(file);
      if (!p) { p = encoding.readText(file).then(({ text: content }) => read(content)); cache.set(file, p); }
      return p;
    }

    /** The surfaces as mesh parts and their rows in the IFC columns, with their facts as properties. */
    function modelOf(got) {
      const parts = []; const rows = []; const properties = [];
      got.surfaces.forEach((s, i) => {
        const id = i + 1;
        const positions = new Float64Array(s.pts.length * 3);
        s.pts.forEach((p, k) => { positions[k * 3] = p[0]; positions[k * 3 + 1] = p[1]; positions[k * 3 + 2] = p[2]; });
        parts.push({ id, guid: s.name || String(id), cls: 'Surface', pieces: [{ color: mesh.COLORS.terrain, positions, index: s.faces.flat() }] });
        rows.push(mesh.row({ id, guid: s.name || String(id), typ: 'Surface', namn: s.name, beskrivning: s.desc, objekttyp: 'TIN' }));
        const zs = s.pts.map((p) => p[2]);
        for (const [name, value] of [['punkter', s.pts.length], ['trianglar', s.faces.length], ['z_min', zs.reduce((a, b) => Math.min(a, b))], ['z_max', zs.reduce((a, b) => Math.max(a, b))]]) properties.push([id, 'LandXML', name, String(value), value, name.startsWith('z') ? got.unit || null : null, 'LandXML']);
      });
      return { parts, rows, properties };
    }
    const schemaOf = (got) => 'LandXML' + (got.version ? ' ' + got.version : '');

    /** @param {File} file @param {{previewRows?: number, model?: boolean}} [options] */
    async function preview(file, options = {}) {
      const got = await readFile(file);
      const modelAble = got.surfaces.length ? { count: got.surfaces.length } : null;
      if (options.model && modelAble) {
        const m = modelOf(got);
        const triangles = got.surfaces.reduce((n, s) => n + s.faces.length, 0);
        return { kind: 'model', format: 'landxml', modelAble, model: { schema: schemaOf(got), format: 'landxml', geometry: 'mesh', elements: m.rows.length, triangles, crs: got.crs, unit: got.unit },
          header: true, columns: ['typ', 'namn', 'trianglar'], declaredTypes: ['text', 'text', 'integer'], dataRows: got.surfaces.map((s) => ['Surface', s.name, s.faces.length]), totalRows: got.surfaces.length, crs: got.crs, datasetName: '' };
      }
      return { kind: 'landxml', header: true, columns: got.columns, dataRows: got.rows.slice(0, options.previewRows || 100), totalRows: got.rows.length, crs: got.crs, version: got.version, modelAble };
    }
    /** @param {File} file */
    async function parse(file) {
      const got = await readFile(file);
      return { columns: got.columns, rows: got.rows, meta: Object.assign({ format: 'landxml', version: got.version }, got.crs ? { crs: got.crs } : {}, got.unit ? { unit: got.unit } : {}) };
    }
    /** The TIN surfaces as a model dataset in 3D (`options.model` in Inhämta). */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const got = await readFile(file);
      if (!got.surfaces.length) throw new Error(D.t('import.err.landxml.nosurface'));
      const m = modelOf(got);
      const bytes = new Uint8Array(await file.arrayBuffer());
      return mesh.create({
        name: name || String(file.name || 'LandXML').replace(/\.[^.]+$/, ''), format: 'landxml', schema: schemaOf(got), fileName: file.name, bytes, type: 'application/xml',
        parts: m.parts, rows: m.rows, properties: m.properties, up: 'z', facts: Object.assign({ units: got.unit ? { LENGTHUNIT: got.unit } : {} }, got.crs ? { crs: got.crs } : {}),
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'landxml' },
      });
    }

    return { id: 'landxml', detect, sniff, preview, parse, importFile, read, outline, arc };
  });
})();
