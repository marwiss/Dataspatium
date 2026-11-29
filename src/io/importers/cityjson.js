// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * CityJSON 1.1 and 2.0 (3D city models: `.city.json`, or `.json` with `"type": "CityJSON"`, which io/import-pipeline finds in
 * the head) as a map layer (PLAN 12 c). Each CityObject becomes a row with its id, type, parents and attributes, the LoD of the
 * geometry read (the lowest LoD with surfaces), its lowest and highest height (`z_min`, `z_max`) and a footprint on the ground
 * as GeoJSON: the surfaces marked GroundSurface, else the lowest surface that is not vertical when it covers at least half of
 * the object's extent, else the convex hull of its vertices. The `transform` (scale and translate) is applied, and the system of
 * `metadata.referenceSystem` (an EPSG URL or URN) is kept as the dataset's, as the GeoJSON and GML importers keep theirs, so
 * that the map converts the coordinates. The 3D geometry itself, templates, textures and materials are not read.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/cityjson', ['data/encoding'], (encoding) => {
    const EXT = /\.city\.json$/i;
    /** The row's own columns, before and after the attributes; an attribute with one of these names is `attributes.<name>`. */
    const HEAD = ['id', 'type', 'parents', 'lod', 'z_min', 'z_max'];
    const TAIL = ['geometry_type', 'geometry'];
    const OWN = new Set(HEAD.concat(TAIL));
    /** @type {WeakMap<File, Promise<{columns: string[], rows: any[][], crs: string, version: string}>>} */
    const cache = new WeakMap();

    /** @param {File} file */
    function detect(file) { return EXT.test(file.name); }
    /** Whether the start of a JSON text is a CityJSON file (not a CityJSONFeature of a sequence). @param {string} head */
    const sniff = (head) => /"type"\s*:\s*"CityJSON"/.test(head);

    /** The system of `metadata.referenceSystem` as "EPSG:<code>" (an OGC URL, or CityJSON 1.0's URN), else the text, or ''. */
    function crsOf(cj) {
      const ref = cj.metadata && cj.metadata.referenceSystem;
      if (!ref) return '';
      const s = String(ref).trim();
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

    /** The file read once for its preview and its import. @param {File} file */
    function read(file) {
      let p = cache.get(file);
      if (!p) {
        p = (async () => {
          const { text } = await encoding.readText(file);
          let cj;
          try { cj = JSON.parse(text.replace(/^﻿/, '')); } catch (_e) { throw new Error(D.t('import.err.cityjson')); }
          return tableOf(cj);
        })();
        cache.set(file, p);
      }
      return p;
    }

    /** @param {File} file @param {{previewRows?: number}} [options] */
    async function preview(file, options = {}) {
      const t = await read(file);
      return { kind: 'cityjson', header: true, columns: t.columns, dataRows: t.rows.slice(0, options.previewRows || 100), totalRows: t.rows.length, crs: t.crs, version: t.version };
    }

    /** @param {File} file */
    async function parse(file) {
      const t = await read(file);
      return { columns: t.columns, rows: t.rows, meta: Object.assign({ format: 'cityjson', version: t.version }, t.crs ? { crs: t.crs } : {}) };
    }

    return { id: 'cityjson', detect, sniff, preview, parse, tableOf, footprint };
  });
})();
