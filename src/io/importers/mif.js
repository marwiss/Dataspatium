// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * MapInfo Interchange Format (PLAN 12 c): a `.mif` with its `.mid` beside it (in a folder, or the two picked or dropped together)
 * as a map layer, a row per object with the MID's columns in the types the MIF names and the geometry as GeoJSON: points, lines,
 * polylines (several sections a MultiLineString), regions (each polygon an outer ring or a hole by how the rings lie inside one
 * another, several outer rings a MultiPolygon), multipoints, rectangles, rounded rectangles, ellipses and arcs (as polygons and lines),
 * texts (a point in the middle of the text's box, the text in `mif_text`) and collections. Style lines (Pen, Brush, Symbol …) are
 * passed over. The coordinate system comes from `CoordSys`: longitude and latitude (and a file without CoordSys) as WGS 84,
 * Transverse Mercator as SWEREF 99 TM, a local SWEREF 99 zone, RT 90 2,5 gon V or a UTM zone (ETRS89, or WGS 84 for datum 104),
 * and Mercator on datum 157 as Web Mercator; any other system (NonEarth among them) is asked in Inhämta (`crsAsk`, the choice in
 * `options.crs`). `Charset` chooses the text encoding of both files. MapInfo's own binary table (a .tab of type NATIVE with its
 * .map, .dat and .id beside it; io/import-pipeline sends a .tab that starts with `!table` here) is read by io/mitab into the same
 * shapes, values and coordinate system and becomes the same rows; other kinds of table (raster, seamless, view, DBF) are refused
 * with a message. The file is read in slices; files larger than 100 MB together are refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/mif', ['data/encoding', 'io/mitab'], (encoding, mitab) => {
    const limits = { maxBytes: 100 * 1024 * 1024 };
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** The MID beside a MIF, by the MIF file (bundle). @type {WeakMap<File, File>} */
    const companions = new WeakMap();
    /** The .map, .dat and .id beside a TAB, by the TAB file (bundle). @type {WeakMap<File, Record<string, File>>} */
    const tabParts = new WeakMap();
    const TAB_PARTS = ['map', 'dat', 'id'];
    /** MapInfo's charsets as TextDecoder names. */
    const CHARSETS = { windowslatin1: 'windows-1252', windowslatin2: 'windows-1250', windowscyrillic: 'windows-1251', windowsgreek: 'windows-1253', windowsturkish: 'windows-1254',
      windowsbaltic: 'windows-1257', iso8859_1: 'iso-8859-1', iso8859_2: 'iso-8859-2', 'utf-8': 'utf-8', utf8: 'utf-8', neutral: 'windows-1252', codepage850: 'windows-1252', codepage437: 'windows-1252' };
    /** The lines after an object that only style it. */
    const STYLE = new Set(['pen', 'brush', 'symbol', 'center', 'smooth', 'font', 'spacing', 'justify', 'angle', 'label', 'radius', 'linespacing']);
    const OBJECTS = new Set(['none', 'point', 'line', 'pline', 'region', 'multipoint', 'rect', 'roundrect', 'ellipse', 'arc', 'text', 'collection']);
    const ARC_STEPS = 32;

    /** @param {File} file */
    const detect = (file) => /\.mif$/i.test(String((file && file.name) || ''));
    /**
     * A choice of files with each MIF's MID taken out and kept with the MIF, and each TAB's .map, .dat and .id with the TAB (the same
     * name beside it), as shapefile.bundle does. @param {File[]} files @returns {File[]}
     */
    function bundle(files) {
      const pathOf = (f) => String(/** @type {any} */ (f).dmPath || /** @type {any} */ (f).webkitRelativePath || f.name).toLowerCase();
      const mifs = new Map(); const tabs = new Map();
      for (const f of files) {
        if (detect(f)) mifs.set(pathOf(f).replace(/\.mif$/, ''), f);
        else if (/\.tab$/i.test(f.name)) tabs.set(pathOf(f).replace(/\.tab$/, ''), f);
      }
      if (!mifs.size && !tabs.size) return files;
      return files.filter((f) => {
        const m = /\.(mid|map|dat|id)$/i.exec(f.name);
        if (!m) return true;
        const ext = m[1].toLowerCase(); const stem = pathOf(f).slice(0, -ext.length - 1);
        if (ext === 'mid') {
          const mif = mifs.get(stem);
          if (!mif) return true;
          companions.set(mif, f);
          return false;
        }
        const tab = tabs.get(stem);
        if (!tab) return true;
        tabParts.set(tab, Object.assign(tabParts.get(tab) || {}, { [ext]: f }));
        return false;
      });
    }

    /** A line split into words, a quoted string one word without its quotes. @param {string} line */
    function words(line) {
      const out = [];
      const re = /"((?:[^"]|"")*)"|([^\s,()]+)/g;
      for (let m = re.exec(line); m; m = re.exec(line)) out.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]);
      return out;
    }

    /**
     * The coordinate system of a CoordSys clause: an EPSG code, '' when it is longitude and latitude in WGS 84 terms, or null when
     * the app does not know it. @param {string} text the clause after `CoordSys` @returns {{crs: string|null, text: string}}
     */
    function coordSys(text) {
      const clause = String(text || '').replace(/\s+(bounds|affine)\b[\s\S]*$/i, '').trim();
      const m = /^earth\s+projection\s+([\s\S]*)$/i.exec(clause);
      if (!m) return { crs: null, text: clause };
      const parts = m[1].split(',').map((x) => x.trim());
      const type = Number(parts[0]); const datum = Number(parts[1]);
      const unitAt = parts.findIndex((x) => /^".*"$/.test(x));
      const nums = (unitAt < 0 ? [] : parts.slice(unitAt + 1)).map(Number);
      const unit = unitAt < 0 ? '' : parts[unitAt].replace(/"/g, '').toLowerCase();
      const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
      let crs = null;
      if (type === 1) crs = 'EPSG:4326';
      else if (type === 10 && datum === 157 && unit === 'm') crs = 'EPSG:3857';
      else if (type === 8 && unit === 'm' && nums.length >= 5 && near(nums[1], 0)) {
        const [lon0, , k, fe, fn] = nums;
        if (near(k, 0.9996) && near(fe, 500000, 1e-3) && near(fn, 0, 1e-3)) {
          const zone = Math.round((lon0 + 183) / 6);
          if (near(lon0, zone * 6 - 183)) crs = datum === 104 ? 'EPSG:' + (32600 + zone) : zone === 33 ? 'EPSG:3006' : 'EPSG:' + (25800 + zone);
        } else if (near(k, 1) && near(fe, 150000, 1e-3) && near(fn, 0, 1e-3)) {
          const zones = { 12: 3007, 13.5: 3008, 15: 3009, 16.5: 3010, 18: 3011, 14.25: 3012, 15.75: 3013, 17.25: 3014, 18.75: 3015, 20.25: 3016, 21.75: 3017, 23.25: 3018 };
          const hit = Object.keys(zones).find((z) => near(Number(z), lon0, 1e-4));
          if (hit) crs = 'EPSG:' + zones[hit];
        } else if (near(lon0, 15.8082778, 0.01) && near(k, 1, 1e-5) && Math.abs(fe - 1500000) < 1000 && Math.abs(fn) < 1000) crs = 'EPSG:3021';
      }
      return { crs, text: clause };
    }

    /** Twice the signed area of a ring. */
    const signed = (ring) => { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a; };
    const turned = (ring, outer) => ((signed(ring) > 0) === outer ? ring : ring.slice().reverse());
    function inside(p, ring) {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    }
    const closed = (ring) => (ring.length && (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ? ring.concat([ring[0]]) : ring);
    /**
     * A region's rings as polygons: a ring inside an even number of the others is an outer ring, one inside an odd number a hole
     * of the smallest ring around it. @param {number[][][]} raw @returns {any}
     */
    function region(raw) {
      const rings = raw.map(closed).filter((r) => r.length >= 4);
      if (!rings.length) return null;
      const area = rings.map((r) => Math.abs(signed(r)));
      const box = rings.map((r) => r.reduce((b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])], [Infinity, Infinity, -Infinity, -Infinity]));
      const around = rings.map((r, i) => rings.map((_o, j) => j).filter((j) => j !== i && area[j] > area[i] && box[j][0] <= box[i][0] && box[j][1] <= box[i][1] && box[j][2] >= box[i][2] && box[j][3] >= box[i][3] && inside(r[0], rings[j])));
      const polygons = new Map();
      rings.forEach((r, i) => { if (around[i].length % 2 === 0) polygons.set(i, [turned(r, true)]); });
      rings.forEach((r, i) => {
        if (around[i].length % 2 === 0) return;
        const host = around[i].filter((j) => polygons.has(j)).sort((a, b) => area[a] - area[b])[0];
        if (host !== undefined) polygons.get(host).push(turned(r, false));
      });
      const list = Array.from(polygons.values());
      return list.length === 1 ? { type: 'Polygon', coordinates: list[0] } : { type: 'MultiPolygon', coordinates: list };
    }
    /** An ellipse (or a part of one, from and to in degrees) inside a box, as points. */
    function ellipse(x1, y1, x2, y2, from = 0, to = 360) {
      const cx = (x1 + x2) / 2; const cy = (y1 + y2) / 2; const rx = Math.abs(x2 - x1) / 2; const ry = Math.abs(y2 - y1) / 2;
      const span = ((to - from) % 360 + 360) % 360 || 360;
      const steps = Math.max(2, Math.ceil((ARC_STEPS * span) / 360));
      return Array.from({ length: steps + 1 }, (_x, i) => { const a = ((from + (span * i) / steps) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
    }

    /**
     * The MIF's header and objects.
     * @param {string} text
     * @returns {Promise<{columns: Array<{name: string, type: string}>, delimiter: string, charset: string, coordsys: {crs: string|null, text: string}|null, geometries: any[], texts: Array<string|null>}>}
     */
    async function readMif(text) {
      const lines = text.split(/\r\n|\n|\r/);
      let li = 0; let delimiter = '\t'; let charset = ''; let coordsys = null; let transform = null;
      /** @type {Array<{name: string, type: string}>} */ const columns = [];
      const fail = (key, params = {}) => new Error(D.t(key, Object.assign({ line: li }, params)));
      // The header, up to Data.
      for (; li < lines.length; li++) {
        const line = lines[li].trim();
        if (!line) continue;
        const kw = line.split(/\s+/)[0].toLowerCase();
        if (kw === 'data') { li++; break; }
        if (kw === 'delimiter') delimiter = (/"(.)"/.exec(line) || ['', '\t'])[1];
        else if (kw === 'charset') charset = (/"([^"]*)"/.exec(line) || ['', ''])[1];
        else if (kw === 'coordsys') coordsys = coordSys(line.slice(8));
        else if (kw === 'transform') { const n = line.slice(9).split(',').map(Number); if (n.length === 4 && n.every(Number.isFinite)) transform = n; }
        else if (kw === 'columns') {
          const n = Number(line.split(/\s+/)[1]) || 0;
          for (let k = 0; k < n; k++) {
            li++;
            const m = /^\s*("?)([^"\s]+|[^"]+)\1\s+(\w+)/.exec(lines[li] || '');
            if (!m) throw fail('import.err.mif.columns');
            columns.push({ name: m[2], type: m[3].toLowerCase() });
          }
        } else if (li === 0 && kw !== 'version') throw fail('import.err.mif');
      }
      if (li >= lines.length && !columns.length && !coordsys) throw fail('import.err.mif');
      const geometries = []; /** @type {Array<string|null>} */ const texts = [];
      const queue = [];
      const next = () => { while (li < lines.length) { const l = lines[li++].trim(); if (l) return l; } return null; };
      const num = () => {
        while (!queue.length) { const l = next(); if (l === null) throw fail('import.err.mif.short'); queue.push(...l.split(/[\s,]+/).filter(Boolean).map(Number)); }
        const v = queue.shift();
        if (!Number.isFinite(v)) throw fail('import.err.mif.number');
        return v;
      };
      const point = () => { const x = num(); const y = num(); return transform ? [x * transform[0] + transform[2], y * transform[1] + transform[3]] : [x, y]; };
      const points = (n) => Array.from({ length: n }, point);
      const count = (w, at) => (w[at] !== undefined && Number.isFinite(Number(w[at])) ? Number(w[at]) : num());
      /** One object from its line's words, or undefined for a style line. */
      function object(w) {
        const kw = String(w[0] || '').toLowerCase();
        if (!OBJECTS.has(kw)) {
          if (STYLE.has(kw)) return undefined;
          throw fail('import.err.mif.object', { object: w[0] });
        }
        queue.length = 0;
        const rest = w.slice(1);
        const feed = (from) => queue.push(...rest.slice(from).map(Number));
        switch (kw) {
          case 'none': return null;
          case 'point': feed(0); return { type: 'Point', coordinates: point() };
          case 'line': feed(0); return { type: 'LineString', coordinates: points(2) };
          case 'pline': {
            if (String(rest[0] || '').toLowerCase() === 'multiple') {
              const k = count(rest, 1);
              const sections = Array.from({ length: k }, () => points(num()));
              return k === 1 ? { type: 'LineString', coordinates: sections[0] } : { type: 'MultiLineString', coordinates: sections };
            }
            const n = count(rest, 0); feed(1);
            return { type: 'LineString', coordinates: points(n) };
          }
          case 'region': { const k = count(rest, 0); return region(Array.from({ length: k }, () => points(num()))); }
          case 'multipoint': { const n = count(rest, 0); feed(1); return { type: 'MultiPoint', coordinates: points(n) }; }
          case 'rect': case 'roundrect': { feed(0); const [a, b] = points(2); return { type: 'Polygon', coordinates: [turned([[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]], [a[0], a[1]]], true)] }; }
          case 'ellipse': { feed(0); const [a, b] = points(2); return { type: 'Polygon', coordinates: [turned(closed(ellipse(a[0], a[1], b[0], b[1]).slice(0, -1)), true)] }; }
          case 'arc': { feed(0); const [a, b] = points(2); const from = num(); const to = num(); return { type: 'LineString', coordinates: ellipse(a[0], a[1], b[0], b[1], from, to) }; }
          case 'text': {
            const words_ = w.length > 1 ? w : words(next() || '');
            const label = w.length > 1 ? String(w[1]) : String(words_[0] || '');
            queue.push(...(w.length > 1 ? w.slice(2) : words_.slice(1)).map(Number));
            const [a, b] = points(2);
            pendingText = label;
            return { type: 'Point', coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
          }
          case 'collection': {
            const n = count(rest, 0);
            const parts = [];
            while (parts.length < n) {
              const l = next();
              if (l === null) throw fail('import.err.mif.short');
              const g = object(words(l));
              if (g !== undefined && g !== null) parts.push(g);
              else if (g === null) parts.push(null);
            }
            return { type: 'GeometryCollection', geometries: parts.filter(Boolean) };
          }
          default: return null;
        }
      }
      let pendingText = null;
      let since = performance.now();
      for (let n = 0; ; n++) {
        if (n % 256 === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        const l = next();
        if (l === null) break;
        pendingText = null;
        const g = object(words(l));
        if (g === undefined) continue;
        geometries.push(g);
        texts.push(pendingText);
      }
      return { columns, delimiter, charset, coordsys, geometries, texts };
    }

    /** A MID text's rows, split by the delimiter with quotes. @param {string} text @param {string} delimiter */
    async function readMid(text, delimiter) {
      const rows = []; let row = []; let field = ''; let quoted = false; let at = 0; let start = 0; let since = performance.now();
      const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
      for (let i = 0; i < s.length; i++) {
        if (i - at > 65536) { at = i; if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); } }
        const c = s[i];
        if (quoted) {
          if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c;
        } else if (c === '"' && field === '') quoted = true;
        else if (c === delimiter) { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && s[i + 1] === '\n') i++;
          row.push(field); field = '';
          // An empty line is no row; a line with one empty value is.
          if (i > start || row.length > 1) rows.push(row);
          row = []; start = i + 1;
        } else field += c;
      }
      if (field !== '' || row.length) { row.push(field); rows.push(row); }
      return rows;
    }
    /** A MIF column type as the app's type. */
    function typeOf(t) {
      if (/^(integer|smallint|largeint)$/.test(t)) return 'integer';
      if (/^(float|decimal)$/.test(t)) return 'number';
      if (t === 'logical') return 'boolean';
      if (t === 'date') return 'date';
      return 'text';
    }
    /** A MID value in its column's type. */
    function valueOf(raw, type) {
      const v = String(raw === undefined ? '' : raw).trim();
      if (v === '') return null;
      if (type === 'integer' || type === 'number') { const x = Number(v); return Number.isFinite(x) ? x : v; }
      if (type === 'boolean') return /^(t|true|1)$/i.test(v) ? 1 : /^(f|false|0)$/i.test(v) ? 0 : v;
      if (type === 'date') { const m = /^(\d{4})(\d{2})(\d{2})$/.exec(v); return m ? `${m[1]}-${m[2]}-${m[3]}` : v; }
      return String(raw);
    }

    /** @type {WeakMap<File, Promise<any>>} */
    const cache = new WeakMap();
    /** The MIF and its MID read, once per file and options. */
    function read(file, options = {}) {
      const key = JSON.stringify([options.encoding || '', options.crs || '']);
      let byKey = cache.get(file);
      if (!byKey) { byKey = /** @type {any} */ (new Map()); cache.set(file, byKey); }
      if (!byKey.has(key)) byKey.set(key, readNow(file, options));
      return byKey.get(key);
    }
    const mb = (n) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.ceil(n / 1024) + ' kB');
    /** A plain shape from io/mitab as GeoJSON, as readMif makes the same object. */
    function fromShape(s) {
      if (!s || s.kind === 'unknown') return null;
      switch (s.kind) {
        case 'point': return { type: 'Point', coordinates: s.point };
        case 'line': return { type: 'LineString', coordinates: s.points };
        case 'pline': return s.sections.length === 1 ? { type: 'LineString', coordinates: s.sections[0] } : { type: 'MultiLineString', coordinates: s.sections };
        case 'region': return region(s.rings);
        case 'multipoint': return { type: 'MultiPoint', coordinates: s.points };
        case 'rect': case 'roundrect': { const { a, b } = s; return { type: 'Polygon', coordinates: [turned([[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]], [a[0], a[1]]], true)] }; }
        case 'ellipse': return { type: 'Polygon', coordinates: [turned(closed(ellipse(s.a[0], s.a[1], s.b[0], s.b[1]).slice(0, -1)), true)] };
        case 'arc': return { type: 'LineString', coordinates: ellipse(s.a[0], s.a[1], s.b[0], s.b[1], s.from, s.to) };
        case 'text': return { type: 'Point', coordinates: [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2] };
        case 'collection': return { type: 'GeometryCollection', geometries: s.parts.map(fromShape).filter(Boolean) };
        default: return null;
      }
    }
    /** A TAB with its .map, .dat and .id, read by io/mitab into the rows a MIF gives. */
    async function readTabNow(file, options) {
      const parts = tabParts.get(file) || {};
      const head = encoding.decode(new Uint8Array(await file.slice(0, 65536).arrayBuffer()), 'windows-1252');
      const declared = ((/^\s*!charset\s+(\S+)/im.exec(head) || /charset\s+"([^"]*)"/i.exec(head) || ['', ''])[1]).toLowerCase();
      const enc = options.encoding || CHARSETS[declared] || 'windows-1252';
      const def = mitab.readTab(encoding.decode(new Uint8Array(await file.arrayBuffer()), enc));
      if (def.type !== 'NATIVE' && def.type !== 'LINKED') throw new Error(D.t('import.err.mapinfo.tab.type', { type: def.type || '?' }));
      const missing = TAB_PARTS.filter((ext) => !parts[ext] && (ext !== 'dat' || def.fields.length));
      if (missing.length) throw new Error(D.t('import.err.mapinfo.tab.parts', { names: missing.map((ext) => file.name.replace(/\.tab$/i, '.' + ext)).join(', ') }));
      const size = file.size + TAB_PARTS.reduce((s, ext) => s + (parts[ext] ? parts[ext].size : 0), 0);
      if (size > limits.maxBytes) throw new Error(D.t('import.err.mapinfo.tab.large', { size: mb(size), max: mb(limits.maxBytes) }));
      const bytesOf = async (f) => new Uint8Array(await f.arrayBuffer());
      const decode = (b) => encoding.decode(b, enc);
      const records = parts.dat ? await mitab.readDat(await bytesOf(parts.dat), def.fields, decode) : [];
      const map = await mitab.readObjects(await bytesOf(parts.map), await bytesOf(parts.id), decode);
      const types = def.fields.map((f) => typeOf(f.type));
      const shapes = []; const values = [];
      const n = Math.max(records.length, map.objects.length);
      for (let i = 0; i < n; i++) {
        // A deleted record is passed over, as MapInfo does.
        if (parts.dat && records[i] === null) continue;
        shapes.push(map.objects[i] || null);
        values.push(records[i] || def.fields.map(() => null));
      }
      if (!shapes.length) throw new Error(D.t('import.err.mif.empty'));
      const unknown = shapes.filter((s) => s && s.kind === 'unknown').length;
      if (unknown) D.log('mif', 'TAB objects of unknown types read without geometry: ' + unknown);
      const cs = coordSys(map.coordsys);
      const chosen = options.crs ? (/^\d+$/.test(String(options.crs)) ? 'EPSG:' + options.crs : String(options.crs)) : '';
      const hasText = shapes.some((s) => s && s.kind === 'text');
      const columns = def.fields.map((f) => f.name).concat(hasText ? ['mif_text'] : [], ['geometry_type', 'geometry']);
      const declaredTypes = types.concat(hasText ? ['text'] : [], ['text', 'text']);
      const rows = shapes.map((s, i) => {
        const g = fromShape(s);
        return values[i].concat(hasText ? [s && s.kind === 'text' ? s.text : null] : [], [g ? g.type : null, g ? JSON.stringify(g) : null]);
      });
      return { columns, rows, declaredTypes, crs: cs.crs || chosen, crsAsk: cs.crs ? null : { text: cs.text }, encoding: enc, format: 'mapinfotab' };
    }
    async function readNow(file, options) {
      if (/\.tab$/i.test(file.name || '')) return readTabNow(file, options);
      const mid = companions.get(file) || null;
      const size = file.size + (mid ? mid.size : 0);
      if (size > limits.maxBytes) throw new Error(D.t('import.err.mif.large', { size: mb(size), max: mb(limits.maxBytes) }));
      const bytes = new Uint8Array(await file.arrayBuffer());
      const head = encoding.decode(bytes.subarray(0, 4096), 'windows-1252');
      const declared = (/^\s*charset\s+"([^"]*)"/im.exec(head) || ['', ''])[1].toLowerCase();
      const enc = options.encoding || CHARSETS[declared] || encoding.detect(bytes).encoding;
      const mif = await readMif(encoding.decode(bytes, enc));
      const names = mif.columns.map((c) => c.name);
      const types = mif.columns.map((c) => typeOf(c.type));
      let rows = [];
      if (mif.columns.length) {
        if (!mid) throw new Error(D.t('import.err.mif.nomid', { name: file.name.replace(/\.mif$/i, '.mid') }));
        rows = await readMid(encoding.decode(new Uint8Array(await mid.arrayBuffer()), enc), mif.delimiter);
        if (rows.length !== mif.geometries.length) throw new Error(D.t('import.err.mif.count', { objects: mif.geometries.length, rows: rows.length }));
      }
      const hasText = mif.texts.some((x) => x !== null);
      const known = mif.coordsys ? mif.coordsys.crs : 'EPSG:4326';
      const chosen = options.crs ? (/^\d+$/.test(String(options.crs)) ? 'EPSG:' + options.crs : String(options.crs)) : '';
      const columns = names.concat(hasText ? ['mif_text'] : [], ['geometry_type', 'geometry']);
      const declaredTypes = types.concat(hasText ? ['text'] : [], ['text', 'text']);
      const out = mif.geometries.map((g, i) => (mif.columns.length ? types.map((type, k) => valueOf(rows[i][k], type)) : [])
        .concat(hasText ? [mif.texts[i]] : [], [g ? g.type : null, g ? JSON.stringify(g) : null]));
      if (!out.length) throw new Error(D.t('import.err.mif.empty'));
      return { columns, rows: out, declaredTypes, crs: known || chosen, crsAsk: known ? null : { text: mif.coordsys ? mif.coordsys.text : '' }, encoding: enc, format: 'mif' };
    }

    /** @param {File} file @param {any} [options] */
    async function parse(file, options = {}) {
      const r = await read(file, options);
      return { columns: r.columns, rows: r.rows, meta: { format: r.format, crs: r.crs, declaredTypes: r.declaredTypes, encoding: r.encoding } };
    }
    /** @param {File} file @param {any} [options] */
    async function preview(file, options = {}) {
      const r = await read(file, options);
      return { kind: 'mif', columns: r.columns, dataRows: r.rows.slice(0, options.previewRows || 100), totalRows: r.rows.length, header: true, crs: r.crs, crsAsk: r.crsAsk, declaredTypes: r.declaredTypes, encoding: r.encoding };
    }

    /** Whether a file is a MapInfo table: a .tab whose text starts with `!table`. @param {File} file */
    const isTab = async (file) => /\.tab$/i.test(String((file && file.name) || '')) && /^\s*!table/i.test(await file.slice(0, 256).text());

    return { id: 'mif', limits, detect, isTab, bundle, coordSys, region, parse, preview };
  });
})();
