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
 *
 * The compressed forms are read too: OpenStreetMap PBF (`.osm.pbf`, `.pbf`; its blobs raw or zlib, the nodes plain or dense,
 * the coordinates by the block's granularity and offsets; LZMA, LZ4 and Zstandard blobs are refused with a message) up to 25 MB,
 * and XML in bzip2 (`.osm.bz2`, io/bzip2) up to 100 MB unpacked. Both give the same nodes, ways and relations as the XML, and
 * so the same rows.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/osm', ['data/encoding', 'io/xml-scan', 'io/bzip2'], (encoding, xml, bzip2) => {
    /** The largest extract read: XML, also unpacked from bzip2 (`maxBytes`), and PBF (`maxPbfBytes`; the tests lower them). */
    const limits = { maxBytes: 100 * 1024 * 1024, maxPbfBytes: 25 * 1024 * 1024 };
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
    function detect(file) { return /\.(osm|pbf|bz2)$/i.test(String((file && file.name) || '')); }
    /** Whether bytes begin as OpenStreetMap PBF: a header's length, then the type `OSMHeader`. @param {Uint8Array} b */
    const isPbf = (b) => !!b && b.length >= 15 && b[0] === 0 && b[1] === 0 && b[4] === 0x0a && b[5] === 9 && String.fromCharCode(...b.subarray(6, 15)) === 'OSMHeader';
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
      return build({ nodes, tagged, ways, relations });
    }

    // ---- OpenStreetMap PBF ----
    const pbfBroken = () => new Error(D.t('import.err.osm.pbf'));
    /**
     * Read the fields of a protocol buffer message in buf[start, end): `onField(field, wire, r)` reads the field and says true,
     * or says false and the field is skipped.
     * @param {Uint8Array} buf @param {number} start @param {number} end @param {(field: number, wire: number, r: any) => boolean} onField
     */
    function message(buf, start, end, onField) {
      let pos = start;
      const r = {
        varint() { let v = 0; let mul = 1; let b; do { if (pos >= end) throw pbfBroken(); b = buf[pos++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80); return v; },
        sint() { const v = r.varint(); return v % 2 ? -(v + 1) / 2 : v / 2; },
        /** A length-delimited field's place. @returns {[number, number]} */
        len() { const n = r.varint(); const s = pos; pos += n; if (pos > end) throw pbfBroken(); return [s, pos]; },
        skip(wire) { if (wire === 0) r.varint(); else if (wire === 1) pos += 8; else if (wire === 2) r.len(); else if (wire === 5) pos += 4; else throw pbfBroken(); },
      };
      while (pos < end) { const key = r.varint(); const wire = key & 7; if (!onField(Math.floor(key / 8), wire, r)) r.skip(wire); }
    }
    /** A repeated number field, packed or not, as numbers (zigzag ones decoded when `zig`). */
    function numbers(buf, wire, r, zig) {
      if (wire === 0) return [zig ? r.sint() : r.varint()];
      if (wire !== 2) throw pbfBroken();
      const [s, e] = r.len(); const out = []; let pos = s;
      while (pos < e) {
        let v = 0; let mul = 1; let b;
        do { if (pos >= e) throw pbfBroken(); b = buf[pos++]; v += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
        out.push(zig ? (v % 2 ? -(v + 1) / 2 : v / 2) : v);
      }
      return out;
    }
    /** Running sums of delta-coded values. */
    const undelta = (a) => { for (let i = 1; i < a.length; i++) a[i] += a[i - 1]; return a; };
    /** An int64 read as an unsigned varint, back to its sign. */
    const int64 = (v) => (v >= 2 ** 63 ? v - 2 ** 64 : v);
    /** The PBF features that the reader knows; a file that requires another is refused. */
    const KNOWN = new Set(['OsmSchema-V0.6', 'DenseNodes']);

    /**
     * An OpenStreetMap PBF file read into the same nodes, ways and relations as the XML (io/importers/osm.read), and so the same
     * rows.
     * @param {Uint8Array} bytes @param {(b: Uint8Array) => Uint8Array} unzlib
     */
    async function readPbf(bytes, unzlib) {
      if (!isPbf(bytes)) throw pbfBroken();
      /** @type {Map<string, number[]>} */ const nodes = new Map();
      const tagged = []; const ways = []; const relations = [];
      const text = new TextDecoder();
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const kinds = ['node', 'way', 'relation'];
      let pos = 0;
      while (pos + 4 <= bytes.length) {
        const headerLength = view.getUint32(pos, false); pos += 4;
        if (headerLength > 65536 || pos + headerLength > bytes.length) throw pbfBroken();
        let type = ''; let size = -1;
        message(bytes, pos, pos + headerLength, (f, w, r) => {
          if (f === 1 && w === 2) { const [s, e] = r.len(); type = text.decode(bytes.subarray(s, e)); return true; }
          if (f === 3 && w === 0) { size = r.varint(); return true; }
          return false;
        });
        pos += headerLength;
        if (size < 0 || pos + size > bytes.length) throw pbfBroken();
        let data = null; let packed = null; let method = '';
        message(bytes, pos, pos + size, (f, w, r) => {
          if (w === 2 && f === 1) { const [s, e] = r.len(); data = bytes.subarray(s, e); return true; }
          if (w === 2 && f === 3) { const [s, e] = r.len(); packed = bytes.subarray(s, e); return true; }
          if (f === 4 || f === 5 || f === 6 || f === 7) method = { 4: 'LZMA', 5: 'bzip2', 6: 'LZ4', 7: 'Zstandard' }[f];
          return false;
        });
        pos += size;
        if (!data && packed) { try { data = unzlib(packed); } catch (_err) { throw pbfBroken(); } }
        if (!data) throw new Error(D.t('import.err.osm.pbf.compression', { method: method || '?' }));
        const buf = /** @type {Uint8Array} */ (data);
        if (type === 'OSMHeader') {
          message(buf, 0, buf.length, (f, w, r) => {
            if (f !== 4 || w !== 2) return false;
            const [s, e] = r.len(); const feature = text.decode(buf.subarray(s, e));
            if (!KNOWN.has(feature)) throw new Error(D.t('import.err.osm.pbf.feature', { feature }));
            return true;
          });
        } else if (type === 'OSMData') {
          const strings = []; const groups = []; let gran = 100; let latOff = 0; let lonOff = 0;
          message(buf, 0, buf.length, (f, w, r) => {
            if (f === 1 && w === 2) {
              const [s, e] = r.len();
              message(buf, s, e, (f2, w2, r2) => { if (f2 !== 1 || w2 !== 2) return false; const [a, b] = r2.len(); strings.push(text.decode(buf.subarray(a, b))); return true; });
              return true;
            }
            if (f === 2 && w === 2) { groups.push(r.len()); return true; }
            if (f === 17 && w === 0) { gran = r.varint(); return true; }
            if (f === 19 && w === 0) { latOff = int64(r.varint()); return true; }
            if (f === 20 && w === 0) { lonOff = int64(r.varint()); return true; }
            return false;
          });
          // Degrees from nanodegrees, rounded to the block's own precision (seven decimals for the usual granularity 100).
          const scale = 1e9 / gran;
          const deg = Number.isInteger(scale) ? (off, v) => Math.round((off + gran * v) / gran) / scale : (off, v) => (off + gran * v) / 1e9;
          const tagsOf = (keys, vals) => { const t = {}; for (let i = 0; i < keys.length; i++) t[strings[keys[i]]] = strings[vals[i]] === undefined ? '' : strings[vals[i]]; return t; };
          const visibleIn = (r, s, e) => { let visible = true; message(buf, s, e, (f, w, r2) => { if (f === 6 && w === 0) { visible = !!r2.varint(); return true; } return false; }); return visible; };
          const keep = (n) => { if (Object.keys(n.tags).some((k) => !QUIET.has(k))) tagged.push(n); };
          for (const [gs, ge] of groups) {
            message(buf, gs, ge, (f, w, r) => {
              if (w !== 2 || f < 1 || f > 4) return false;
              const [s, e] = r.len();
              if (f === 2) {
                let ids = []; let lats = []; let lons = []; let kv = []; let visible = null;
                message(buf, s, e, (f2, w2, r2) => {
                  if (f2 === 1) { ids = numbers(buf, w2, r2, true); return true; }
                  if (f2 === 8) { lats = numbers(buf, w2, r2, true); return true; }
                  if (f2 === 9) { lons = numbers(buf, w2, r2, true); return true; }
                  if (f2 === 10) { kv = numbers(buf, w2, r2, false); return true; }
                  if (f2 === 5 && w2 === 2) { const [a, b] = r2.len(); message(buf, a, b, (f3, w3, r3) => { if (f3 !== 6) return false; visible = numbers(buf, w3, r3, false); return true; }); return true; }
                  return false;
                });
                undelta(ids); undelta(lats); undelta(lons);
                let k = 0;
                for (let i = 0; i < ids.length; i++) {
                  const tags = {};
                  while (k < kv.length && kv[k] !== 0) { tags[strings[kv[k]]] = strings[kv[k + 1]] === undefined ? '' : strings[kv[k + 1]]; k += 2; }
                  k++;
                  if (visible && visible[i] === 0) continue;
                  const id = String(ids[i]); const at = [deg(lonOff, lons[i]), deg(latOff, lats[i])];
                  nodes.set(id, at);
                  keep({ kind: 'node', id, tags, at });
                }
                return true;
              }
              let id = 0; let keys = []; let vals = []; let lat = 0; let lon = 0; let refs = []; let roles = []; let memids = []; let types = []; let visible = true;
              message(buf, s, e, (f2, w2, r2) => {
                if (f2 === 1 && w2 === 0) { id = f === 1 ? r2.sint() : r2.varint(); return true; }
                if (f2 === 2) { keys = numbers(buf, w2, r2, false); return true; }
                if (f2 === 3) { vals = numbers(buf, w2, r2, false); return true; }
                if (f2 === 4 && w2 === 2) { const [a, b] = r2.len(); visible = visibleIn(r2, a, b); return true; }
                if (f === 1 && f2 === 8 && w2 === 0) { lat = r2.sint(); return true; }
                if (f === 1 && f2 === 9 && w2 === 0) { lon = r2.sint(); return true; }
                if (f === 3 && f2 === 8) { refs = undelta(numbers(buf, w2, r2, true)); return true; }
                if (f === 4 && f2 === 8) { roles = numbers(buf, w2, r2, false); return true; }
                if (f === 4 && f2 === 9) { memids = undelta(numbers(buf, w2, r2, true)); return true; }
                if (f === 4 && f2 === 10) { types = numbers(buf, w2, r2, false); return true; }
                return false;
              });
              if (!visible) return true;
              const tags = tagsOf(keys, vals);
              if (f === 1) { const at = [deg(lonOff, lon), deg(latOff, lat)]; nodes.set(String(id), at); keep({ kind: 'node', id: String(id), tags, at }); }
              else if (f === 3) ways.push({ kind: 'way', id: String(id), tags, refs: refs.map(String) });
              else relations.push({ kind: 'relation', id: String(id), tags, members: memids.map((m, i) => ({ type: kinds[types[i] || 0] || 'node', ref: String(m), role: strings[roles[i]] || '' })) });
              return true;
            });
          }
        }
        await breathe();
      }
      return build({ nodes, tagged, ways, relations });
    }

    /**
     * The features of what was read (nodes with tags, ways and multipolygon relations), with the common tags as columns.
     * @param {{nodes: Map<string, number[]>, tagged: any[], ways: any[], relations: any[]}} parts
     */
    async function build({ nodes, tagged, ways, relations }) {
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
          const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
          if (isPbf(head) || /\.pbf$/i.test(file.name)) {
            if (file.size > limits.maxPbfBytes) throw new Error(D.t('import.err.osm.large', { size: mb(file.size), max: mb(limits.maxPbfBytes) }));
            await D.assets.loadVendorScript('vendor/fflate/fflate.min.js');
            const fflate = /** @type {any} */ (globalThis).fflate;
            return Object.assign(await readPbf(new Uint8Array(await file.arrayBuffer()), (b) => fflate.unzlibSync(b)), { format: 'osmpbf' });
          }
          if (bzip2.isBzip2(head) || /\.bz2$/i.test(file.name)) {
            if (!bzip2.isBzip2(head)) throw new Error(D.t('import.err.osm.bz2'));
            let bytes;
            try { bytes = await bzip2.decompress(new Uint8Array(await file.arrayBuffer()), { maxBytes: limits.maxBytes }); } catch (err) {
              D.log('import', err);
              if (err && err.tooLarge) throw new Error(D.t('import.err.osm.large', { size: '> ' + mb(limits.maxBytes), max: mb(limits.maxBytes) }));
              throw new Error(D.t('import.err.osm.bz2'));
            }
            const text = new TextDecoder().decode(bytes);
            if (!sniff(text)) throw new Error(D.t('import.err.osm.bz2.notosm'));
            return Object.assign(await read(text), { format: 'osmbz2' });
          }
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
      return { columns: got.columns, rows: got.rows, meta: { format: got.format || 'osm', crs: got.crs } };
    }

    return { id: 'osm', detect, sniff, isPbf, preview, parse, read, readPbf, isArea, limits };
  });
})();
