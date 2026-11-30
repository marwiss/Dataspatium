// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * OpenStreetMap XML (`.osm`, or XML with the root `osm`; PLAN 12 c) as a map layer in WGS 84 (CRS84, longitude first). A node
 * with tags is a point; a way with tags is a line, or a polygon when it is closed and its tags make it an area (`area=yes`, or
 * keys such as building, landuse, natural, leisure and amenity; `area=no` keeps it a line); a relation of the type multipolygon
 * or boundary is a polygon, its outer and inner ways joined end to end into rings and each inner ring placed in the outer ring
 * around it. Tags that many of the features have (at least one in twenty, at most 40 of them, `name` first) become columns, the
 * others go into `tags` as JSON. Nodes without tags of their own are corners, not rows; other relations (routes, turn
 * restrictions) are not read. The editors' names and ids (`user`, `uid`, `changeset`) are personal data and not read. Ways and
 * rings that miss nodes (an extract cut at its edge) keep the nodes they have, or are left out of a polygon. The file is read in
 * slices (io/xml-scan), and an extract larger than 100 MB is refused with a message, since its nodes are kept in memory.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/osm', ['data/encoding', 'io/xml-scan'], (encoding, xml) => {
    /** The largest extract read (`maxBytes`; the tests lower it). */
    const limits = { maxBytes: 100 * 1024 * 1024 };
    const HEAD = ['osm_type', 'osm_id'];
    const TAIL = ['tags', 'geometry_type', 'geometry'];
    const OWN = new Set(HEAD.concat(TAIL));
    /** Tags that say nothing of the feature itself: a node with only these is a corner. */
    const QUIET = new Set(['created_by', 'source', 'odbl', 'converted_by', 'attribution', 'fixme', 'FIXME', 'note']);
    /** Keys that make a closed way an area, and the values of them that are lines all the same. */
    const AREA_KEYS = ['building', 'building:part', 'landuse', 'leisure', 'amenity', 'shop', 'tourism', 'historic', 'military', 'office', 'craft', 'place', 'boundary',
      'natural', 'waterway', 'man_made', 'aeroway', 'power', 'water', 'wetland', 'area:highway', 'golf', 'parking', 'landcover', 'healthcare', 'emergency', 'public_transport', 'railway', 'highway'];
    const LINES = { natural: ['coastline', 'cliff', 'ridge', 'arete', 'tree_row', 'valley'], man_made: ['embankment', 'cutline', 'pipeline', 'dyke', 'breakwater', 'groyne', 'pier'],
      aeroway: ['taxiway', 'runway', 'parking_position'], power: ['line', 'minor_line', 'cable'], emergency: ['designated', 'destination', 'no', 'official', 'yes'] };
    /** Keys that are areas only with some values: waterway, railway, highway and public_transport. */
    const ONLY = { waterway: ['riverbank', 'dock', 'boatyard', 'dam'], railway: ['platform', 'station'], highway: ['rest_area', 'services', 'platform'], public_transport: ['platform', 'station'] };
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** @type {WeakMap<File, Promise<any>>} */
    const cache = new WeakMap();

    /** @param {File} file */
    function detect(file) { return /\.osm$/i.test(String((file && file.name) || '')); }
    /** Whether the start of an XML text is an OpenStreetMap file: its root `osm`. @param {string} head */
    const sniff = (head) => /^(\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)*<osm[\s>]/.test(String(head || '').replace(/^﻿/, '').slice(0, 4096));

    /** Whether a closed way with these tags is an area. @param {Record<string, string>} tags */
    function isArea(tags) {
      if (tags.area === 'yes') return true;
      if (tags.area === 'no') return false;
      for (const k of AREA_KEYS) {
        const v = tags[k];
        if (v === undefined || v === 'no') continue;
        if (ONLY[k]) { if (ONLY[k].includes(v)) return true; continue; }
        if (LINES[k] && LINES[k].includes(v)) continue;
        return true;
      }
      return false;
    }
    /** Twice the signed area of a ring. */
    const signed = (ring) => { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a; };
    /** A closed ring turned anticlockwise for an outer ring and clockwise for a hole (RFC 7946). */
    const turned = (ring, outer) => ((signed(ring) > 0) === outer ? ring : ring.slice().reverse());
    function inside(p, ring) {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    }
    /**
     * Ways (lists of node ids) joined end to end into closed rings; what does not close is left out.
     * @param {string[][]} ways @returns {string[][]}
     */
    function rings(ways) {
      const left = ways.filter((w) => w.length >= 2).map((w) => w.slice());
      const out = [];
      while (left.length) {
        let ring = left.shift();
        while (ring[0] !== ring[ring.length - 1]) {
          const end = ring[ring.length - 1];
          const k = left.findIndex((w) => w[0] === end || w[w.length - 1] === end);
          if (k < 0) break;
          const w = left.splice(k, 1)[0];
          ring = ring.concat((w[0] === end ? w : w.slice().reverse()).slice(1));
        }
        if (ring.length >= 4 && ring[0] === ring[ring.length - 1]) out.push(ring);
      }
      return out;
    }

    /**
     * An OpenStreetMap text read into rows: the columns, the rows, and the counts of what was read.
     * @param {string} text
     */
    async function read(text) {
      if (!sniff(text)) throw new Error(D.t('import.err.osm'));
      /** @type {Map<string, number[]>} */ const nodes = new Map();
      const tagged = []; const ways = []; const relations = [];
      let cur = null;
      const skip = (a) => a.visible === 'false' || a.action === 'delete';
      try {
        await xml.scan(text, {
          open(name, a) {
            if (name === 'node') {
              const lon = Number(a.lon); const lat = Number(a.lat);
              if (!skip(a) && Number.isFinite(lon) && Number.isFinite(lat)) nodes.set(a.id, [lon, lat]);
              cur = skip(a) ? null : { kind: 'node', id: a.id, tags: {}, at: [lon, lat] };
            } else if (name === 'way') cur = skip(a) ? null : { kind: 'way', id: a.id, tags: {}, refs: [] };
            else if (name === 'relation') cur = skip(a) ? null : { kind: 'relation', id: a.id, tags: {}, members: [] };
            else if (!cur) return;
            else if (name === 'tag' && a.k !== undefined) cur.tags[a.k] = a.v === undefined ? '' : a.v;
            else if (name === 'nd' && cur.refs) cur.refs.push(a.ref);
            else if (name === 'member' && cur.members) cur.members.push({ type: a.type, ref: a.ref, role: a.role || '' });
          },
          close(name) {
            if (!cur || (name !== 'node' && name !== 'way' && name !== 'relation')) return;
            if (cur.kind === 'node') { if (Object.keys(cur.tags).some((k) => !QUIET.has(k)) && Number.isFinite(cur.at[0])) tagged.push(cur); } else (cur.kind === 'way' ? ways : relations).push(cur);
            cur = null;
          },
        });
      } catch (err) { D.log('import', err); throw new Error(D.t('import.err.osm')); }

      const byId = new Map(ways.map((w) => [w.id, w]));
      const coords = (refs) => refs.map((r) => nodes.get(r)).filter(Boolean);
      const features = [];
      let since = performance.now();
      const pause = async () => { if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); } };
      for (const n of tagged) features.push({ type: 'node', id: n.id, tags: n.tags, geometry: { type: 'Point', coordinates: n.at } });
      for (const w of ways) {
        await pause();
        if (!Object.keys(w.tags).some((k) => !QUIET.has(k))) continue;
        const pts = coords(w.refs);
        const closed = w.refs.length >= 4 && w.refs[0] === w.refs[w.refs.length - 1];
        let geometry = null;
        if (closed && pts.length === w.refs.length && isArea(w.tags)) geometry = { type: 'Polygon', coordinates: [turned(pts, true)] };
        else if (pts.length >= 2) geometry = { type: 'LineString', coordinates: pts };
        features.push({ type: 'way', id: w.id, tags: w.tags, geometry });
      }
      for (const r of relations) {
        await pause();
        if (r.tags.type !== 'multipolygon' && r.tags.type !== 'boundary') continue;
        const part = (role) => r.members.filter((m) => m.type === 'way' && (role === 'inner' ? m.role === 'inner' : m.role !== 'inner')).map((m) => byId.get(m.ref)).filter(Boolean).map((w) => w.refs.filter((x) => nodes.has(x)));
        const toRing = (ids) => ids.map((x) => nodes.get(x));
        const outers = rings(part('outer')).map(toRing).map((ring) => ({ ring: turned(ring, true), holes: [] }));
        for (const hole of rings(part('inner')).map(toRing)) {
          const owner = outers.find((o) => inside(hole[0], o.ring));
          if (owner) owner.holes.push(turned(hole, false));
        }
        const polys = outers.map((o) => [o.ring].concat(o.holes));
        const geometry = polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : polys.length ? { type: 'MultiPolygon', coordinates: polys } : null;
        features.push({ type: 'relation', id: r.id, tags: r.tags, geometry });
      }
      if (!features.length) throw new Error(D.t('import.err.osm.empty'));

      // The common tags as columns: on one feature in twenty or more, at most 40, name first, then the most used.
      const counts = new Map();
      for (const f of features) for (const k of Object.keys(f.tags)) counts.set(k, (counts.get(k) || 0) + 1);
      const least = Math.max(1, Math.ceil(features.length / 20));
      const common = Array.from(counts.entries()).filter(([, n]) => n >= least).sort((a, b) => (a[0] === 'name' ? -1 : b[0] === 'name' ? 1 : b[1] - a[1] || a[0].localeCompare(b[0]))).slice(0, 40).map(([k]) => k);
      const shared = new Set(common);
      const columns = HEAD.concat(common.map((k) => (OWN.has(k) ? 'tags.' + k : k)), TAIL);
      const rows = [];
      for (const f of features) {
        const rest = {}; let more = false;
        for (const [k, v] of Object.entries(f.tags)) if (!shared.has(k)) { rest[k] = v; more = true; }
        const id = Number(f.id);
        rows.push([f.type, Number.isSafeInteger(id) ? id : f.id].concat(common.map((k) => (f.tags[k] === undefined ? null : f.tags[k])), [more ? JSON.stringify(rest) : null, f.geometry ? f.geometry.type : null, f.geometry ? JSON.stringify(f.geometry) : null]));
        await pause();
      }
      return { columns, rows, crs: 'EPSG:4326', counts: { nodes: tagged.length, ways: features.filter((f) => f.type === 'way').length, relations: features.filter((f) => f.type === 'relation').length } };
    }

    /** The file read once, for its preview and its import; an extract above `limits.maxBytes` is refused before it is read. @param {File} file */
    function readFile(file) {
      let p = cache.get(file);
      if (!p) {
        p = (async () => {
          const mb = (n) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.ceil(n / 1024) + ' kB');
          if (file.size > limits.maxBytes) throw new Error(D.t('import.err.osm.large', { size: mb(file.size), max: mb(limits.maxBytes) }));
          const { text } = await encoding.readText(file);
          return read(text);
        })();
        cache.set(file, p);
      }
      return p;
    }
    /** @param {File} file @param {{previewRows?: number}} [options] */
    async function preview(file, options = {}) {
      const got = await readFile(file);
      return { kind: 'osm', header: true, columns: got.columns, dataRows: got.rows.slice(0, options.previewRows || 100), totalRows: got.rows.length, crs: got.crs, counts: got.counts };
    }
    /** @param {File} file */
    async function parse(file) {
      const got = await readFile(file);
      return { columns: got.columns, rows: got.rows, meta: { format: 'osm', crs: got.crs } };
    }

    return { id: 'osm', detect, sniff, preview, parse, read, isArea, limits };
  });
})();
