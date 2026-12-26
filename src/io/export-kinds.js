// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Exports that follow what a dataset is: places as KML, GPX and GeoPackage, pictures as a contact sheet, a plan as a sheet
 * and its provisions as a document, a comprehensive plan as a delivery (a GeoPackage of several tables, writeGeoPackage), a model's quantities in Excel, its geometry as glTF, a drawing as PDF, a schedule (analysis/schedule) as a PDF table. Everything is
 * made here in the browser. Geometries are written in WGS 84.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/export-kinds', ['data/datasets', 'data/geo', 'data/dataset-files', 'engines/sqlite', 'platform/turns', 'io/spreadsheet-writer', 'data/credit'], (datasets, geo, dsFiles, sqlite, turns, spreadsheet, credit) => {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const xml = (s) => String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const COLUMNS_PER_SHEET = 4;
    const ROWS_PER_SHEET = 3;

    /**
     * A dataset's rows with their shapes in degrees. Rows without a shape are counted, and left out unless `all` asks for them.
     * @param {string} id @param {{all?: boolean}} [options] @returns {Promise<{name: string, columns: any[], features: any[], without: number, terms: {attribution: string, license: string, url: string}|null}>}
     */
    async function placesOf(id, options = {}) {
      const exporter = D.require('io/export');
      const source = await exporter.geometrySource(id);
      if (!source) throw new Error(D.t('export.err.nogeometry'));
      const meta = await datasets.get(id);
      const all = await datasets.columns(id);
      const at = (name) => all.findIndex((c) => c.name === name);
      const skip = new Set(source.column ? [source.column, 'geometry_type'] : ['geometry_type']);
      const columns = all.filter((c) => !skip.has(c.name));
      const features = []; let without = 0;
      for (const row of await datasets.allRows(id)) {
        let shape = null;
        if (source.column) shape = geo.parseGeometry(row[at(source.column)]);
        else if (typeof row[at(source.lon)] === 'number' && typeof row[at(source.lat)] === 'number') shape = { type: 'Point', coordinates: [row[at(source.lon)], row[at(source.lat)]] };
        const valuesOf = () => columns.map((c) => row[at(c.name)]);
        const none = () => { without++; if (options.all) features.push({ geometry: null, values: valuesOf() }); };
        if (!shape || !shape.type) { none(); continue; }
        // Degrees for the export, from the dataset's own system; a system the app cannot convert counts as without a place.
        const place = geo.isProjected([shape]) ? geo.toWgs84(shape, geo.crsOfMeta(meta) || undefined) : shape;
        if (!place) { none(); continue; }
        features.push({ geometry: place, values: valuesOf() });
      }
      if (features.length <= (options.all ? without : 0)) throw new Error(D.t('export.err.nogeometry'));
      return { terms: credit.of(meta), name: meta ? meta.name : 'dataspatium', columns, features, without };
    }
    /** The file, with what to say about the rows it lacks. @param {Blob} blob @param {number} without */
    const withNote = (blob, without) => (without ? { blob, note: D.t('export.note.places', { n: without }) } : blob);
    /** The column that best names a place: the first text that is not long. */
    function labelIndex(columns, features) {
      return columns.findIndex((c, i) => c.type === 'text' && features.every((f) => f.values[i] === null || String(f.values[i]).length < 120));
    }

    // ---- KML ------------------------------------------------------------------------------------------------------------
    const coordinates = (list) => list.map((c) => `${c[0]},${c[1]}${c.length > 2 ? ',' + c[2] : ''}`).join(' ');
    function kmlGeometry(g) {
      switch (g.type) {
        case 'Point': return `<Point><coordinates>${coordinates([g.coordinates])}</coordinates></Point>`;
        case 'LineString': return `<LineString><coordinates>${coordinates(g.coordinates)}</coordinates></LineString>`;
        case 'Polygon': return `<Polygon>${g.coordinates.map((ring, i) => `<${i ? 'innerBoundaryIs' : 'outerBoundaryIs'}><LinearRing><coordinates>${coordinates(ring)}</coordinates></LinearRing></${i ? 'innerBoundaryIs' : 'outerBoundaryIs'}>`).join('')}</Polygon>`;
        case 'MultiPoint': return `<MultiGeometry>${g.coordinates.map((c) => kmlGeometry({ type: 'Point', coordinates: c })).join('')}</MultiGeometry>`;
        case 'MultiLineString': return `<MultiGeometry>${g.coordinates.map((c) => kmlGeometry({ type: 'LineString', coordinates: c })).join('')}</MultiGeometry>`;
        case 'MultiPolygon': return `<MultiGeometry>${g.coordinates.map((c) => kmlGeometry({ type: 'Polygon', coordinates: c })).join('')}</MultiGeometry>`;
        case 'GeometryCollection': return `<MultiGeometry>${(g.geometries || []).map(kmlGeometry).join('')}</MultiGeometry>`;
        default: return '';
      }
    }
    /** @param {string} id @returns {Promise<Blob|{blob: Blob, note: string}>} */
    async function toKml(id) {
      const { name, columns, features, without, terms } = await placesOf(id);
      const label = labelIndex(columns, features);
      const marks = features.map((f, n) => {
        const data = columns.map((c, i) => (f.values[i] === null || f.values[i] === undefined ? '' : `<Data name="${xml(c.name)}"><value>${xml(c.type === 'boolean' ? !!f.values[i] : f.values[i])}</value></Data>`)).join('');
        return `<Placemark><name>${xml(label >= 0 && f.values[label] !== null ? f.values[label] : String(n + 1))}</name><ExtendedData>${data}</ExtendedData>${kmlGeometry(f.geometry)}</Placemark>`;
      });
      const text = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(name)}</name>${terms ? `<description>${xml(credit.words(terms))}</description>` : ''}\n${marks.join('\n')}\n</Document></kml>\n`;
      return withNote(new Blob([text], { type: 'application/vnd.google-earth.kml+xml' }), without);
    }

    // ---- GPX ------------------------------------------------------------------------------------------------------------
    /** Points become waypoints; lines and the outlines of areas become tracks. @param {string} id @returns {Promise<Blob|{blob: Blob, note: string}>} */
    async function toGpx(id) {
      const { name, columns, features, without, terms } = await placesOf(id);
      const label = labelIndex(columns, features);
      const wpt = []; const trk = [];
      const nameOf = (f, n) => xml(label >= 0 && f.values[label] !== null ? f.values[label] : String(n + 1));
      const ele = (c) => (Number.isFinite(c[2]) ? `<ele>${c[2]}</ele>` : '');
      const segment = (line) => `<trkseg>${line.map((c) => `<trkpt lat="${c[1]}" lon="${c[0]}">${ele(c)}</trkpt>`).join('')}</trkseg>`;
      const write = (g, f, n) => {
        switch (g.type) {
          case 'Point': wpt.push(`<wpt lat="${g.coordinates[1]}" lon="${g.coordinates[0]}">${ele(g.coordinates)}<name>${nameOf(f, n)}</name></wpt>`); break;
          case 'MultiPoint': for (const c of g.coordinates) write({ type: 'Point', coordinates: c }, f, n); break;
          case 'LineString': trk.push(`<trk><name>${nameOf(f, n)}</name>${segment(g.coordinates)}</trk>`); break;
          case 'MultiLineString': case 'Polygon': trk.push(`<trk><name>${nameOf(f, n)}</name>${g.coordinates.map(segment).join('')}</trk>`); break;
          case 'MultiPolygon': trk.push(`<trk><name>${nameOf(f, n)}</name>${g.coordinates.flat().map(segment).join('')}</trk>`); break;
          case 'GeometryCollection': for (const part of g.geometries || []) write(part, f, n); break;
          default: break;
        }
      };
      features.forEach((f, n) => write(f.geometry, f, n));
      const text = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Dataspatium" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${xml(name)}</name>${terms ? `<copyright author="${xml(terms.attribution)}">${terms.url ? `<license>${xml(terms.url)}</license>` : ''}</copyright>` : ''}</metadata>\n${wpt.concat(trk).join('\n')}\n</gpx>\n`;
      return withNote(new Blob([text], { type: 'application/gpx+xml' }), without);
    }

    // ---- GeoPackage -------------------------------------------------------------------------------------------------------
    /** Whether some position of a geometry has a height. @param {any} g */
    const hasHeight = (g) => { const some = (c) => Array.isArray(c) && (typeof c[0] === 'number' ? Number.isFinite(c[2]) : c.some(some)); return !!g && (g.type === 'GeometryCollection' ? (g.geometries || []).some(hasHeight) : some(g.coordinates)); };
    /** A geometry as little-endian WKB, with heights when it has them (ISO: the type + 1000; NaN for a position that lacks one). */
    function wkb(g) {
      const z = hasHeight(g);
      const parts = [];
      const byte = (v) => parts.push(Uint8Array.of(v));
      const int = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); parts.push(b); };
      const point = (c) => { const b = new Uint8Array(z ? 24 : 16); const v = new DataView(b.buffer); v.setFloat64(0, c[0], true); v.setFloat64(8, c[1], true); if (z) v.setFloat64(16, Number.isFinite(c[2]) ? c[2] : NaN, true); parts.push(b); };
      const points = (list) => { int(list.length); list.forEach(point); };
      const CODE = { Point: 1, LineString: 2, Polygon: 3, MultiPoint: 4, MultiLineString: 5, MultiPolygon: 6, GeometryCollection: 7 };
      const write = (x) => {
        byte(1); int(CODE[x.type] + (z ? 1000 : 0));
        switch (x.type) {
          case 'Point': point(x.coordinates); break;
          case 'LineString': points(x.coordinates); break;
          case 'Polygon': int(x.coordinates.length); x.coordinates.forEach(points); break;
          case 'MultiPoint': int(x.coordinates.length); x.coordinates.forEach((c) => write({ type: 'Point', coordinates: c })); break;
          case 'MultiLineString': int(x.coordinates.length); x.coordinates.forEach((c) => write({ type: 'LineString', coordinates: c })); break;
          case 'MultiPolygon': int(x.coordinates.length); x.coordinates.forEach((c) => write({ type: 'Polygon', coordinates: c })); break;
          case 'GeometryCollection': int(x.geometries.length); x.geometries.forEach(write); break;
          default: throw new Error(D.t('export.err.nogeometry'));
        }
      };
      write(g);
      const size = parts.reduce((n, p) => n + p.length, 0);
      const out = new Uint8Array(size);
      let at = 0;
      for (const p of parts) { out.set(p, at); at += p.length; }
      return out;
    }
    /**
     * GeoPackage's own header in front of the WKB: magic, version, little-endian without an envelope, and the coordinate system
     * (WGS 84 unless another is given). @param {any} g @param {number} [srs]
     */
    function geoPackageBlob(g, srs = 4326) {
      const body = wkb(g);
      const out = new Uint8Array(8 + body.length);
      out.set([0x47, 0x50, 0, 1]);
      new DataView(out.buffer).setInt32(4, srs, true);
      out.set(body, 8);
      return out;
    }
    const SQL_TYPE = (type) => (type === 'integer' || type === 'boolean' ? 'INTEGER' : type === 'number' ? 'REAL' : 'TEXT');
    /** The coordinate systems a GeoPackage written here can name: GeoPackage's two undefined ones, WGS 84 and SWEREF 99 TM. */
    const SRS = {
      4326: ['WGS 84', 4326, 'EPSG', 4326, 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]', null],
      3006: ['SWEREF99 TM', 3006, 'EPSG', 3006, 'PROJCS["SWEREF99 TM",GEOGCS["SWEREF99",DATUM["SWEREF99",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",15],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1],AUTHORITY["EPSG","3006"]]', null],
    };
    /**
     * A GeoPackage of several tables, written in the browser: feature tables (a `fid` key, the geometry `geom` and their columns,
     * each geometry given in degrees and written in the system `srs`: WGS 84 or SWEREF 99 TM) and attribute tables (their own key,
     * or none), each listed in gpkg_contents. A geometry type per feature table ('GEOMETRY' takes any); a geometry may be null. A
     * feature table whose rows all have a whole `fid` keeps those (a layer written back with its features' own ids).
     * Heights are written where the geometries have them, unless `flat` (the plan specifications are in the plane).
     * @param {{srs?: number, userVersion?: number, flat?: boolean, projects?: Array<{name: string, metadata: string, content: string}>, features?: Array<{table: string, identifier?: string, description?: string, geometryType?: string, columns: Array<{name: string, type?: string, sql?: string}>, rows: Array<{geometry: any, values: any[], fid?: number}>}>, attributes?: Array<{table: string, identifier?: string, key?: string|null, columns: Array<{name: string, type?: string}>, rows: any[][]}>}} spec
     * @returns {Promise<Uint8Array>}
     */
    async function writeGeoPackage(spec) {
      const srs = spec.srs === 3006 ? 3006 : 4326;
      const place = srs === 3006 ? (g) => geo.mapCoordinates(g, (c) => { const p = geo.wgs84ToSweref(c[0], c[1]); return c.length > 2 ? [p[0], p[1], c[2]] : p; }) : (g) => g;
      const level = spec.flat ? (g) => geo.mapCoordinates(g, (c) => c.slice(0, 2)) : (g) => g;
      const engine = new sqlite.SqliteEngine();
      await engine.start();
      try {
        await engine.open();
        await engine.run('pragma application_id = 1196444487');
        await engine.run(`pragma user_version = ${Number(spec.userVersion) || 10300}`);
        await engine.run('create table gpkg_spatial_ref_sys (srs_name text not null, srs_id integer primary key, organization text not null, organization_coordsys_id integer not null, definition text not null, description text)');
        await engine.run("insert into gpkg_spatial_ref_sys values ('Undefined Cartesian', -1, 'NONE', -1, 'undefined', null), ('Undefined geographic', 0, 'NONE', 0, 'undefined', null)");
        for (const code of srs === 4326 ? [4326] : [4326, srs]) await engine.run('insert into gpkg_spatial_ref_sys values (?, ?, ?, ?, ?, ?)', SRS[code]);
        await engine.run("create table gpkg_contents (table_name text primary key, data_type text not null, identifier text unique, description text default '', last_change datetime not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')), min_x double, min_y double, max_x double, max_y double, srs_id integer)");
        await engine.run('create table gpkg_geometry_columns (table_name text not null, column_name text not null, geometry_type_name text not null, srs_id integer not null, z tinyint not null, m tinyint not null, primary key (table_name, column_name))');
        for (const table of spec.features || []) {
          const shapes = table.rows.map((r) => (r.geometry && r.geometry.type ? level(place(r.geometry)) : null));
          const bounds = geo.bounds(shapes.filter(Boolean)) || { minX: null, minY: null, maxX: null, maxY: null };
          await engine.run('insert into gpkg_contents (table_name, data_type, identifier, description, min_x, min_y, max_x, max_y, srs_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', [table.table, 'features', table.identifier || table.table, table.description || '', bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, srs]);
          await engine.run("insert into gpkg_geometry_columns values (?, 'geom', ?, ?, ?, 0)", [table.table, table.geometryType || 'GEOMETRY', srs, !shapes.some(hasHeight) ? 0 : shapes.every((g) => !g || hasHeight(g)) ? 1 : 2]);
          await engine.run(`create table ${q(table.table)} (fid integer primary key autoincrement not null, geom ${/^[A-Z]+$/.test(table.geometryType || '') ? table.geometryType : 'GEOMETRY'}${table.columns.map((c) => `, ${q(c.name)} ${c.sql || SQL_TYPE(c.type)}`).join('')})`);
          const ids = table.rows.length > 0 && table.rows.every((r) => Number.isInteger(r.fid)) && new Set(table.rows.map((r) => r.fid)).size === table.rows.length;
          const names = (ids ? ['fid'] : []).concat(['geom'], table.columns.map((c) => c.name));
          for (let i = 0; i < table.rows.length; i += 500) {
            await engine.insertRows(table.table, names, table.rows.slice(i, i + 500).map((r, k) => (ids ? [r.fid] : []).concat([shapes[i + k] ? geoPackageBlob(shapes[i + k], srs) : null], r.values)));
            await breathe();
          }
        }
        for (const table of spec.attributes || []) {
          await engine.run('insert into gpkg_contents (table_name, data_type, identifier) values (?, ?, ?)', [table.table, 'attributes', table.identifier || table.table]);
          const key = table.key === undefined ? 'fid' : table.key;
          const cols = table.columns.map((c) => `${q(c.name)} ${c.sql || SQL_TYPE(c.type)}`);
          await engine.run(`create table ${q(table.table)} (${(key ? [`${q(key)} integer primary key autoincrement not null`] : []).concat(cols).join(', ')})`);
          if (table.rows.length) await engine.insertRows(table.table, table.columns.map((c) => c.name), table.rows);
        }
        // GDAL's own table of how many rows each table has, kept by its triggers: without it QGIS shows a wrong number of features as soon as a layer is filtered.
        await engine.run('create table gpkg_ogr_contents (table_name text not null primary key, feature_count integer default null)');
        for (const { table } of (spec.features || []).concat(/** @type {any[]} */ (spec.attributes || []))) {
          const text = `'${table.replace(/'/g, "''")}'`; await engine.run(`insert into gpkg_ogr_contents select ${text}, count(*) from ${q(table)}`);
          for (const [event, by] of [['insert', '+ 1'], ['delete', '- 1']]) await engine.run(`create trigger ${q(`trigger_${event}_feature_count_${table}`)} after ${event} on ${q(table)} begin update gpkg_ogr_contents set feature_count = feature_count ${by} where lower(table_name) = lower(${text}); end`);
        }
        // QGIS's own table of the projects a GeoPackage carries; it is no layer, so gpkg_contents does not name it.
        if ((spec.projects || []).length) await engine.run('create table qgis_projects (name text primary key, metadata blob, content blob)');
        for (const x of spec.projects || []) await engine.run('insert into qgis_projects values (?, ?, ?)', [x.name, x.metadata, x.content]);
        return new Uint8Array(await engine.export());
      } finally { engine.terminate(); }
    }
    /**
     * Every row, also those without a place. The table has a key `fid` and a geometry `geom` of its own: a column of the dataset
     * called `fid` with a whole number of its own on every row (as a layer read from a GeoPackage has) is the key, and any other
     * column of those names gets a number after it. Truth values and days say what they are.
     * @param {string} id @returns {Promise<Blob>}
     */
    async function toGeoPackage(id) {
      const { name, columns, features, terms } = await placesOf(id, { all: true });
      const own = columns.findIndex((c) => c.name.toLowerCase() === 'fid');
      const keys = own < 0 ? [] : features.map((f) => f.values[own]);
      const key = own >= 0 && keys.every((v) => Number.isSafeInteger(v)) && new Set(keys).size === keys.length ? own : -1;
      const taken = new Set(['fid', 'geom'].concat(columns.map((c) => c.name.toLowerCase())));
      const nameOf = (c) => { if (!/^(fid|geom)$/i.test(c.name)) return c.name; let n = 2; while (taken.has(`${c.name.toLowerCase()}_${n}`)) n++; return `${c.name}_${n}`; };
      const SQL = { boolean: 'BOOLEAN', date: 'DATE' };
      const bytes = await writeGeoPackage({ features: [{ table: 'objekt', identifier: name, description: credit.words(terms), columns: columns.map((c) => ({ name: nameOf(c), type: c.type, sql: SQL[c.type] })).filter((_c, i) => i !== key),
        rows: features.map((f) => Object.assign({ geometry: f.geometry, values: f.values.filter((_v, i) => i !== key) }, key >= 0 ? { fid: f.values[key] } : {})) }] });
      return turns.blob(bytes, 'application/geopackage+sqlite3');
    }

    // ---- pictures ---------------------------------------------------------------------------------------------------------
    /** A picture as a JPEG data URL, whatever it was stored as. */
    async function jpegOf(bytes, type) {
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      return { url: canvas.toDataURL('image/jpeg', 0.85), width: canvas.width, height: canvas.height };
    }
    /**
     * The pictures on sheets, with their names, for looking through or printing. A screen reader hears each picture's description
     * (`beskrivning`), or its name where it has none. @param {string} id @returns {Promise<Blob>}
     */
    async function toContactSheet(id) {
      await D.loadGroup('pdf');
      const pdfa = D.require('viz/pdfa');
      const pictures = await dsFiles.list(id, 'thumb');
      if (!pictures.length) throw new Error(D.t('export.err.nofiles'));
      const names = (await datasets.columns(id)).map((c) => c.name); const file = names.indexOf('fil'); const words = names.indexOf('beskrivning');
      const said = new Map(file < 0 || words < 0 ? [] : (await datasets.allRows(id)).map((r) => [String(r[file]), String(r[words] || '').trim()]));
      const doc = await pdfa.create({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const tags = D.require('viz/pdf-tags').create(doc); const k = doc.internal.scaleFactor;
      const margin = 10; const gap = 4; const caption = 6;
      const pageW = doc.internal.pageSize.getWidth(); const pageH = doc.internal.pageSize.getHeight();
      const cellW = (pageW - 2 * margin - (COLUMNS_PER_SHEET - 1) * gap) / COLUMNS_PER_SHEET;
      const cellH = (pageH - 2 * margin - (ROWS_PER_SHEET - 1) * gap) / ROWS_PER_SHEET;
      doc.setFontSize(8);
      for (let n = 0; n < pictures.length; n++) {
        const place = n % (COLUMNS_PER_SHEET * ROWS_PER_SHEET);
        if (n && place === 0) doc.addPage();
        const { name } = pictures[n];
        const stored = await dsFiles.read(id, name, 'thumb');
        if (!stored) continue;
        const image = await jpegOf(stored.bytes, stored.type);
        const x = margin + (place % COLUMNS_PER_SHEET) * (cellW + gap);
        const y = margin + Math.floor(place / COLUMNS_PER_SHEET) * (cellH + gap);
        const scale = Math.min(cellW / image.width, (cellH - caption) / image.height);
        const w = image.width * scale; const h = image.height * scale; const left = x + (cellW - w) / 2;
        tags.open('Figure', { alt: said.get(name) || D.t('viz.pdf.alt', { name }), attributes: `/O /Layout /Placement /Block /BBox [${[left, pageH - y - h, left + w, pageH - y].map((v) => (v * k).toFixed(2)).join(' ')}]` });
        tags.content(() => doc.addImage(image.url, 'JPEG', left, y, w, h));
        tags.close();
        tags.open('P');
        tags.content(() => doc.text(name.length > 40 ? name.slice(0, 39) + '…' : name, x + cellW / 2, y + cellH - 1, { align: 'center' }));
        tags.close();
        if (n % 12 === 11) await breathe();
      }
      return pdfa.finish(doc, { title: (await datasets.get(id)).name, tags });
    }

    // ---- plans ------------------------------------------------------------------------------------------------------------
    /** The plan's rows as objects. */
    async function planRows(id) {
      const cols = await datasets.columns(id);
      return (await datasets.allRows(id)).map((r) => Object.fromEntries(cols.map((c, i) => [c.name, r[i]])));
    }
    /** The provisions of a plan as a Word document, the list on a plan map. @param {string} id @returns {Promise<Blob>} */
    async function toProvisions(id) {
      const plan = D.require('data/plan');
      const meta = await datasets.get(id);
      const labels = { plan: D.t('plan.slag.detaljplan'), beteckning: D.t('plan.field.beteckning'), kommun: D.t('plan.field.kommun'), status: D.t('plan.field.status'), lagakraft: D.t('plan.field.lagakraft'), tid: D.t('plan.field.genomforandetid'), syfte: D.t('plan.field.syfte'), motiv: D.t('plan.field.motiv') };
      for (const typ of plan.OBJECT_TYPES) labels[typ] = D.t('plan.type.' + typ);
      const text = plan.provisionsMarkdown(meta.plan || {}, await planRows(id), labels);
      const ast = D.require('docgen/markdown').parse(text);
      return D.require('docgen/builders-office').toDocx(ast, { title: meta.name });
    }
    /** An older plan's interpretation as an annex in Word (docgen/plan-interpretation). @param {string} id @returns {Promise<Blob>} */
    async function toInterpretation(id) { return D.require('docgen/plan-interpretation').toDocx(id, await datasets.get(id), await planRows(id)); }
    /** A detailed plan's description begun in Word, with how much is left to write. @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function toPlanDescription(id) {
      const meta = await datasets.get(id);
      const made = await D.require('docgen/plan-description').toDocx(meta.plan || {}, await planRows(id), meta.name, D.require('data/plan-exchange').isDigitised(meta));
      return { blob: made.blob, note: D.t('export.plan-description.left', { n: made.left }) };
    }
    /**
     * A detailed plan as its plan sheet to scale (viz/plan-sheet, B-123): the plan view's symbols, the list of provisions and the
     * title block, in PDF or SVG. A comprehensive plan keeps the map with its legend and a title, drawn by viz/leaflet without
     * service tiles (the plan's own map is Dokument's, platform/tier; viz/render refuses a map chart below BIM och GIS).
     * @param {string} id @param {'pdf'|'svg'} [format] @param {{paper?: string, scale?: number, status?: string, date?: string}} [options]
     *   the sheet's paper, scale, document status and date (viz/plan-sheet build), chosen when it is exported
     * @returns {Promise<Blob>}
     */
    async function toPlanSheet(id, format = 'pdf', options = {}) {
      const meta = await datasets.get(id);
      if ((meta.plan || {}).slag !== 'oversiktsplan') {
        const sheets = D.require('viz/plan-sheet');
        const sheet = await planSheet(id, options, meta);
        if (format === 'svg') return D.require('viz/export').svgBlob(sheets.toSvg(sheet));
        return sheets.toPdf(sheet, { title: meta.name });
      }
      const charts = D.require('viz/charts');
      const chart = charts.create('map', meta, meta.name);
      chart.map = D.require('viz/plan-map').defOf(meta, await datasets.columns(id));
      chart.map.legend = true;
      return D.require('viz/leaflet').toBlob(chart, 'pdf', { width: 1200, height: 800, title: chart.name });
    }

    /**
     * A detailed plan's sheet (viz/plan-sheet ofDataset), with the datasets shown over the plan in Bearbeta as its base map
     * (ui/viz/map-overlays, which the mobile page lacks); for the export and its preview. The choices under *Fler alternativ*
     * (F518 a, F519 a): `text` the designations' size, `orientation` 'portrait', `grid` false without the frame's crosses and
     * values, `view` 'map' for the part of the plan map in view in Bearbeta (this session; else the whole plan), `ground` 'none'
     * without the datasets over the plan, and `basemap` 'shown' for the background map shown in Bearbeta drawn toned down under the
     * plan and named as no base map (after the consent for background maps, as on the map; nothing when it cannot be read back).
     * @param {string} id @param {{paper?: string, scale?: number, status?: string, date?: string, text?: string, orientation?: string,
     *   grid?: boolean, view?: string, ground?: string, basemap?: string, extra?: string[], stubs?: any}} [options] `extra` the sheets after it
     *   (viz/plan-extra KINDS); `stubs` for tests, viz/plan-3d groundPicture's @param {any} [meta]
     * @returns {Promise<any>} the sheet: {pages, width, height, paper, scale, labels}, with `skipped` for the sheets that could not be made
     */
    async function planSheet(id, options = {}, meta = null) {
      meta = meta || (await datasets.get(id));
      const sheet = await planMap(id, options, meta);
      const kinds = Array.isArray(options.extra) ? options.extra : [];
      if (!kinds.length) return sheet;
      // The sheets after the plan map (P-437); what cannot be made is told of in `skipped`.
      await D.ensure(['bearbeta', 'kontrollera']);
      const overlays = D.require('ui/viz/map-overlays'); const memory = D.require('ui/viz/basemap-memory');
      const input = Object.assign(await D.require('viz/plan-sheet').inputOf(meta, await planRows(id)), { crs: sheet.view.grid });
      const more = await D.require('viz/plan-extra').make(input, sheet, { kinds, status: options.status, date: options.date,
        ground: kinds.includes('base') ? await overlays.groundOf(id).catch((err) => { D.log('export', err); return []; }) : [],
        // The background map last shown over the plan, else the street map; asked for here, since the person chose the sheet.
        mapFor: async (view) => {
          const kept = await memory.recall('plan', id).catch(() => null); const given = kept && kept.basemap && kept.basemap !== 'none' ? kept : { basemap: 'osm' };
          return basemapPicture(id, view, memory, Object.assign({}, given, options.stubs ? { stubs: options.stubs } : {})).catch((err) => { D.log('export', err); return null; });
        },
        volumes: () => D.require('data/plan-volumes').volumesOf(id) });
      return Object.assign({}, sheet, { pages: sheet.pages.concat(more.pages), skipped: more.skipped });
    }
    /** The plan map alone, the first sheet of planSheet and its continuation. */
    async function planMap(id, options, meta) {
      // A flow's or Dela's export can come before Bearbeta: the overlays, rasters and grid are in its group (not on the mobile page).
      if (!D.has('ui/viz/map-overlays') && D.groups.has('bearbeta')) await D.ensure(['bearbeta']);
      const overlays = D.has('ui/viz/map-overlays') ? D.require('ui/viz/map-overlays') : null;
      const ground = overlays && options.ground !== 'none' ? await overlays.groundOf(id).catch((err) => { D.log('export', err); return []; }) : [];
      const pick = {};
      for (const k of ['paper', 'scale', 'status', 'date', 'text', 'orientation']) if (options[k]) pick[k] = options[k];
      if (options.grid === false) pick.grid = false;
      // A plan that names no grid is drawn in the one chosen for it in Bearbeta (F513 a), else the one viz/plan-sheet assumes.
      const memory = D.has('ui/viz/basemap-memory') ? D.require('ui/viz/basemap-memory') : null;
      if (options.view === 'map' && memory) { const box = memory.recallView(id); if (box) pick.viewBox = box; }
      const kept = memory && !D.require('data/geo').crsCode((meta.plan || {}).crs) ? await memory.recall('plan', id).catch(() => null) : null;
      if (kept && Number(kept.grid) > 0) pick.crs = Number(kept.grid);
      const sheets = D.require('viz/plan-sheet');
      const rows = await planRows(id);
      const sheet = await sheets.ofDataset(meta, rows, Object.assign({}, pick, { ground }));
      // The rasters shown over the plan become the background picture: made for the frame the sheet got, then drawn on the same
      // paper and scale (PLAN 26 e).
      const back = overlays && overlays.backgroundOf && options.ground !== 'none' ? await overlays.backgroundOf(id).catch((err) => { D.log('export', err); return []; }) : [];
      // The background map shown in Bearbeta, under the rasters, when chosen (F519 a).
      const map = options.basemap === 'shown' && memory ? await basemapPicture(id, sheet.view, memory).catch((err) => { D.log('export', err); return null; }) : null;
      if (map) back.unshift(map);
      if (!back.length) return sheet;
      const maker = D.require('viz/plan-backdrop');
      const owner = back.flatMap((b, i) => b.files.map(() => i));
      const picture = await maker.make(sheet.view, back.flatMap((b) => b.files)).catch((err) => { D.log('export', err); return null; });
      if (!picture) return sheet;
      // Only the sources whose pictures reach the frame are named.
      const named = back.filter((b, i) => picture.used.some((u) => owner[u] === i));
      return sheets.ofDataset(meta, rows, Object.assign({}, pick, { ground, paper: sheet.paper, scale: sheet.scale, backdrop: { href: picture.href, about: maker.aboutOf(named) } }));
    }

    /** A background map's name: the map's own words for OpenStreetMap and services, else the orthophoto's or the raster's name. */
    async function basemapName(id, choice) {
      const t = D.require('ui/i18n').t;
      if (['osm', 'wms', 'tiles', 'custom'].includes(id)) return t('map.basemap.' + id);
      if (choice && id.startsWith(choice.RASTER)) { const ds = await datasets.get(id.slice(choice.RASTER.length)).catch(() => null); if (ds && ds.name) return ds.name; }
      if (D.has('viz/orthophotos')) { const preset = await D.require('viz/orthophotos').get(id).catch(() => null); if (preset && preset.name) return preset.name; }
      return id;
    }
    /** The last background map pictures made for sheets, by their key, so that the preview does not fetch them again: the plan map's and the overview's. @type {Map<string, any>} */
    const lastMaps = new Map();
    /**
     * The plan map's background map in Bearbeta as one picture over a sheet's frame in Web Mercator (viz/plan-3d groundPicture: the
     * map's consent, keys and addresses), as a source for viz/plan-backdrop {files: [{blob, bounds}], name, attribution}; null when
     * the plan map shows none or the picture cannot be read back. @param {string} id @param {any} view the sheet's view
     * @param {any} memory ui/viz/basemap-memory @param {any} [given] a background map chosen another way (viz/overview-map)
     * @returns {Promise<any|null>}
     */
    async function basemapPicture(id, view, memory, given) {
      const kept = given || await memory.recall('plan', id);
      if (!kept || !kept.basemap || kept.basemap === 'none') return null;
      const { frame, scale, cx, cy, grid } = view;
      const hw = (frame.w * scale) / 2000; const hh = (frame.h * scale) / 2000;
      const corners = [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]]
        .map((p) => geo.toWgs84({ type: 'Point', coordinates: p }, 'EPSG:' + grid)).map((g) => (g && g.coordinates ? g.coordinates : null));
      if (corners.some((c) => !c)) return null;
      const lon = corners.map((c) => c[0]); const lat = corners.map((c) => c[1]);
      const box = [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
      const def = { basemap: kept.basemap, wms: kept.wms || undefined, tiles: kept.tiles || undefined, custom: { url: '', attribution: '' } };
      const key = JSON.stringify([id, def, box]);
      if (lastMaps.has(key)) return lastMaps.get(key);
      if (!D.has('viz/plan-3d')) return null;
      const plan3d = D.require('viz/plan-3d');
      const choice = D.has('ui/viz/basemap-choice') ? D.require('ui/viz/basemap-choice') : null;
      const info = { basemapDenied: false, basemapProjection: false, basemapKey: '', basemapView: '', attribution: '' };
      const sw = geo.fromWgs84(box[0], box[1], 3857); const ne = geo.fromWgs84(box[2], box[3], 3857);
      if (!sw || !ne) return null;
      const canvas = await plan3d.groundPicture({ ...(kept.stubs || {}), basemap: def, image: choice ? (ground) => choice.drawView(ground, { load: true }) : undefined }, info, sw, ne);
      // Refused: no picture of what else lay on the ground, and none kept for the next time.
      if (!canvas || info.basemapDenied) return null;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return null;
      const t = D.require('ui/i18n').t;
      const made = { files: [{ blob, bounds: [[box[3], box[0]], [box[1], box[2]]] }], name: t('plan.sheet.basemap', { name: await basemapName(kept.basemap, choice) }), attribution: info.attribution || '' };
      lastMaps.set(key, made); if (lastMaps.size > 2) lastMaps.delete(lastMaps.keys().next().value);
      return made;
    }

    // ---- models -----------------------------------------------------------------------------------------------------------
    /** A model's quantities in Excel: the sums per type and name, and every value. @param {string} id @returns {Promise<Blob>} */
    async function toQuantities(id) {
      const engine = (await datasets.ensureOpen(id)).engine;
      const sheet = async (sql) => { const r = await engine.exec(sql); return r[0] ? [r[0].columns].concat(r[0].values) : [[]]; };
      return spreadsheet.write([{ name: D.t('export.quantities.sums'), rows: await sheet('select d.typ, q.namn, q.enhet, sum(q.varde) as summa, count(distinct d.id) as element from _quantities q join data d on d.id = q.id group by d.typ, q.namn, q.enhet order by d.typ, q.namn') },
        { name: D.t('export.quantities.all'), rows: await sheet('select d.id, d.guid, d.typ, d.namn as element, d.vaning, q.uppsattning, q.namn, q.varde, q.enhet from _quantities q join data d on d.id = q.id order by d.id, q.namn') }]);
    }
    /** The geometry as binary glTF: one mesh per colour, as it is drawn, with what was taken from the coordinates as its note. @param {string} id @returns {Promise<{blob: Blob, note: string}>} */
    async function toGlb(id) {
      const meshes = await D.require('viz/model-draw').meshesOf(id);
      const json = { asset: { version: '2.0', generator: 'Dataspatium' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], buffers: [{ byteLength: 0 }], bufferViews: [], accessors: [] };
      const chunks = []; let offset = 0;
      const add = (array, target) => {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
        chunks.push(bytes);
        const padding = (4 - (bytes.length % 4)) % 4;
        if (padding) chunks.push(new Uint8Array(padding));
        offset += bytes.length + padding;
        return json.bufferViews.length - 1;
      };
      const ARRAY_BUFFER = 34962; const ELEMENT_ARRAY_BUFFER = 34963; const FLOAT = 5126; const UNSIGNED_INT = 5125;
      // The meshes' own arrays go into the file as they are, without a copy.
      const as = (Type, list) => (list instanceof Type ? list : Type.from(list));
      const turn = turns.pace();
      for (const batch of meshes.batches) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        // What stands far away is written from its own origin, and its node put there (P-1892).
        const positions = batch.origin ? D.require('viz/model-explode').near(batch.positions, batch.origin) : as(Float32Array, batch.positions);
        for (let i = 0; i < positions.length; i += 3) {
          if (i % 98304 === 0 && turn.due()) await turn.rest();
          for (let k = 0; k < 3; k++) { if (positions[i + k] < min[k]) min[k] = positions[i + k]; if (positions[i + k] > max[k]) max[k] = positions[i + k]; }
        }
        const count = positions.length / 3;
        if (!count || !batch.index.length) continue;
        json.accessors.push({ bufferView: add(positions, ARRAY_BUFFER), componentType: FLOAT, count, type: 'VEC3', min, max });
        const position = json.accessors.length - 1;
        if (batch.points) {
          // A point cloud: points (mode 0) with a colour each, as RGBA bytes (glTF's COLOR_0 has no three-byte form that keeps alignment).
          const rgba = new Uint8Array(count * 4);
          for (let i = 0; i < count; i++) { rgba[i * 4] = batch.colors[i * 3]; rgba[i * 4 + 1] = batch.colors[i * 3 + 1]; rgba[i * 4 + 2] = batch.colors[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
          json.accessors.push({ bufferView: add(rgba, ARRAY_BUFFER), componentType: 5121, normalized: true, count, type: 'VEC4' });
          json.meshes.push({ primitives: [{ attributes: { POSITION: position, COLOR_0: json.accessors.length - 1 }, mode: 0 }] });
          json.nodes.push({ mesh: json.meshes.length - 1 });
          json.scenes[0].nodes.push(json.nodes.length - 1);
          await breathe();
          continue;
        }
        json.accessors.push({ bufferView: add(as(Float32Array, batch.normals), ARRAY_BUFFER), componentType: FLOAT, count, type: 'VEC3' });
        const normal = json.accessors.length - 1;
        json.accessors.push({ bufferView: add(as(Uint32Array, batch.index), ELEMENT_ARRAY_BUFFER), componentType: UNSIGNED_INT, count: batch.index.length, type: 'SCALAR' });
        const indices = json.accessors.length - 1;
        const c = batch.color || [0.8, 0.8, 0.8, 1];
        json.materials.push({ pbrMetallicRoughness: { baseColorFactor: [c[0], c[1], c[2], c.length > 3 ? c[3] : 1], metallicFactor: 0, roughnessFactor: 1 }, alphaMode: c.length > 3 && c[3] < 1 ? 'BLEND' : 'OPAQUE', doubleSided: true });
        json.meshes.push({ primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices, material: json.materials.length - 1 }] });
        json.nodes.push(Object.assign({ mesh: json.meshes.length - 1 }, batch.origin ? { translation: batch.origin } : {}));
        json.scenes[0].nodes.push(json.nodes.length - 1);
        await breathe();
      }
      if (!json.meshes.length) throw new Error(D.t('model.err.nofile'));
      json.buffers[0].byteLength = offset;
      let head = new TextEncoder().encode(JSON.stringify(json));
      const pad = (4 - (head.length % 4)) % 4;
      if (pad) { const padded = new Uint8Array(head.length + pad).fill(0x20); padded.set(head); head = padded; }
      const header = new ArrayBuffer(20);
      const view = new DataView(header);
      const total = 12 + 8 + head.length + 8 + offset;
      view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true);
      view.setUint32(12, head.length, true); view.setUint32(16, 0x4e4f534a, true);
      const binHeader = new ArrayBuffer(8);
      const binView = new DataView(binHeader);
      binView.setUint32(0, offset, true); binView.setUint32(4, 0x004e4942, true);
      const shapes = D.require('io/exporters/model-shapes');
      return { blob: new Blob([header, head, binHeader, ...chunks], { type: 'model/gltf-binary' }), note: shapes.movedNote(shapes.movedBy(meshes)) };
    }
    /**
     * The model written by IfcOpenShell's own serializers (IB-03), which starts Python: binary glTF with a node per element, or OBJ
     * with its materials in a ZIP, each element named by its GlobalId. Python's bridge is the group 'engines' (src/boot.js).
     * @param {string} id @param {'glb'|'obj'} kind @param {any} [options] an OBJ file's unit and axis (io/exporters/model-shapes) @returns {Promise<{blob: Blob, note: string}>}
     */
    async function viaIfcOpenShell(id, kind, options = {}) {
      const model = await D.ensure(['model'], () => D.require('data/model'));
      const file = await model.original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const made = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcExport(file.bytes, kind));
      if (!made.info || !made.info.elements) throw new Error(D.t('export.ifcopenshell.empty'));
      const by = made.info.offset; const note = D.require('io/exporters/model-shapes').movedNote(by && by.some((x) => x) ? by : null);
      if (kind === 'glb') return { blob: await turns.blob(made.files[0].bytes, 'model/gltf-binary'), note };
      const meta = await datasets.get(id);
      const base = D.require('platform/files').safeName(meta ? meta.name : 'model', '');
      const entries = {};
      for (const f of made.files) {
        // The OBJ names its material file; both get the dataset's name.
        const name = base + f.name.slice(f.name.lastIndexOf('.'));
        entries[name] = f.name.endsWith('.obj') ? new TextEncoder().encode((await D.require('io/exporters/model-shapes').placeObj(new TextDecoder().decode(f.bytes), options)).replace(/^mtllib .*$/m, 'mtllib ' + base + '.mtl')) : f.bytes;
      }
      return { blob: await D.require('platform/storage/zip').createZip(entries, { level: 6 }), note };
    }
    /** A drawing as PDF, in vectors. @param {string} id @returns {Promise<Blob>} */
    async function toDrawingPdf(id) {
      const meta = await datasets.get(id);
      const svg = await D.require('viz/model-draw').toBlob({ kind: 'model', datasetId: id, name: meta ? meta.name : '' }, 'svg', { width: 1600, height: 1200 });
      return D.require('viz/export').svgToPdf(await svg.text(), { title: meta ? meta.name : '' });
    }

    /** A model's drawings as PDF or SVG (viz/model-sheets, which loads with the group 'kontrollera' in src/boot.js). */
    const toDrawings = (id, format = 'pdf', options = {}) => D.ensure(['kontrollera'], () => D.require('viz/model-sheets')).then(async (sheets) => {
      let note = ''; const o = Object.assign({}, options, { tell: (text) => { note = text; } }); const some = options.sheets; if (some) o.only = (_d, i) => some.includes(i);
      const blob = await (format === 'svg' ? sheets.svgOf(id, o) : format === 'dxf' ? sheets.dxfOf(id, o) : sheets.pdfOf(id, o));
      return note ? { blob, note } : blob;
    });
    /** A data package (io/datapackage, which loads with the group 'import' in src/boot.js). */
    const toPackage = (id) => D.ensure(['import'], () => D.require('io/datapackage').toZip(id));
    const toDescription = async (id) => new Blob([D.require('data/dcat').toRdf(await datasets.get(id))], { type: 'application/rdf+xml' });
    const toQuality = (id) => D.require('docgen/quality').toDocx(id);
    /** A comprehensive plan as a delivery (io/exporters/plan-delivery): its GeoPackage in Boverket's ÖP model, its plan description and its other files. */
    const toPlanDelivery = (id) => withSections(id, D.require('io/exporters/plan-delivery').toFile(id));
    /** A Swedish detailed plan as the national specification's GeoJSON (io/exporters/detaljplan). */
    const toDetailedPlan = (id) => D.require('io/exporters/detaljplan').make(id);
    /** A Swedish comprehensive plan as the national specification Översiktsplan 2.0 in GeoJSON (io/exporters/oversiktsplan). */
    const toComprehensivePlan = (id) => withSections(id, D.require('io/exporters/oversiktsplan').toFile(id));
    /** A comprehensive plan's file with what the exporter and the check of its links to the text (data/op-sections-check) say. @param {string} id @param {Promise<any>} made a Blob, or {blob, note} */
    async function withSections(id, made) {
      const got = await made; const own = got instanceof Blob ? { blob: got, note: '' } : got;
      const links = await D.require('data/op-sections-check').note(id).catch((err) => { D.log('op-sections', err); return ''; });
      return { blob: own.blob, note: [own.note, links].filter(Boolean).join(' ') };
    }
    /** A model's buildings as geodata (io/exporters/building, of the group 'kontrollera'): {blob, note}. */
    const toBuildings = (id, format) => D.ensure(['kontrollera'], () => D.require('io/exporters/building').make(id, format));
    /** IFC's other forms (io/exporters/ifc-forms, of the group 'forms'). */
    const toForm = (id, form) => D.ensure(['forms'], () => D.require('io/exporters/ifc-forms')).then((x) => x.make(id, form));
    /** The model's drawings as a copy for Bonsai (io/exporters/bonsai-drawings, of the group 'kontrollera'): {blob, note}. */
    const toBonsai = (id) => D.ensure(['kontrollera'], () => D.require('io/exporters/bonsai-drawings')).then((x) => x.make(id));
    /** The copy with Trafikverket's facts in the annex's group (data/bridge-list). */
    const toTrafikverket = (id) => D.ensure(['kontrollera'], () => D.require('data/bridge-list')).then((x) => x.make(id));
    /** The copy with the property set BIP (data/bip-places). */
    const toBip = (id, options) => D.ensure(['kontrollera'], () => D.require('data/bip-places')).then((x) => x.make(id, options));
    /** A copy after one of buildingSMART's model views (io/exporters/model-view). */
    const toView = (id, format) => D.ensure(['kontrollera'], () => D.require('io/exporters/model-view')).then((x) => x.make(id, format));
    /** A table to read or print (docgen/table-pdf): {blob, note}. */
    const toTablePdf = (id) => D.require('docgen/table-pdf').make(id);
    /** A German plan after changes in the app (io/exporters/xplan, of the group 'xplan'): {blob, note}. */
    const toXplan = (id) => D.ensure(['xplan'], () => D.require('io/exporters/xplan')).then((x) => x.make(id));
    const MAKERS = { pdf: toTablePdf, bcf: (id) => D.require('io/exporters/bcf-file').make(id), 'plan-xplan': toXplan, 'model-view-reference': (id) => toView(id, 'model-view-reference'), 'model-view-transfer': (id) => toView(id, 'model-view-transfer'), 'model-bip': toBip, 'model-drawings-bonsai': toBonsai, 'model-trafikverket': toTrafikverket, 'model-ifczip': (id) => toForm(id, 'zip'), 'model-ifcxml': (id) => toForm(id, 'xml'), 'model-ifcjson': (id) => toForm(id, 'json'), 'model-cityjson': (id) => toBuildings(id, 'cityjson'), 'model-byggnad': (id) => toBuildings(id, 'byggnad'), datapackage: toPackage, dcat: toDescription, quality: toQuality, kml: toKml, gpx: toGpx, gpkg: toGeoPackage, dxf: (id, o) => D.require('io/dxf-places').toBlob(id, o), 'images-sheet': toContactSheet, 'plan-provisions': toProvisions, 'plan-description': toPlanDescription, 'plan-interpretation': toInterpretation, 'plan-sheet': (id, o) => toPlanSheet(id, 'pdf', o), 'plan-sheet-svg': (id, o) => toPlanSheet(id, 'svg', o), 'plan-delivery': toPlanDelivery, 'plan-detaljplan': toDetailedPlan, 'plan-oversiktsplan': toComprehensivePlan, 'model-quantities-xlsx': toQuantities, 'model-glb': toGlb, 'model-glb-elements': (id) => viaIfcOpenShell(id, 'glb'), 'model-obj': (id, o) => viaIfcOpenShell(id, 'obj', o), 'model-stl': (id, o) => D.require('io/exporters/model-shapes').toStl(id, o), 'model-usdz': (id, o) => D.require('io/exporters/model-shapes').toUsdz(id, o), 'model-3mf': (id, o) => D.require('io/exporters/model-shapes').to3mf(id, o), 'model-storeys': (id, o) => D.ensure(['model'], () => D.require('io/exporters/storey-files')).then((x) => x.make(id, { leave: o && o.leaveStoreys })), 'model-landxml': (id, o) => D.ensure(['lines'], () => D.require('io/exporters/landxml')).then((x) => x.toBlob(id, o)), 'model-pdf': toDrawingPdf, 'model-drawings': (id, o) => toDrawings(id, 'pdf', o), 'model-drawings-svg': (id, o) => toDrawings(id, 'svg', o), 'model-drawings-dxf': (id, o) => toDrawings(id, 'dxf', o), 'model-control-plan': (id) => D.require('io/exporters/control-plan-ifc').toIfc(id), 'model-ifcx-changes': (id) => D.require('io/exporters/ifcx').changes(id), 'model-ifcx-layers': (id) => D.require('io/exporters/ifcx').layers(id), 'schedule-pdf': (id) => D.require('analysis/schedule').pdfOf(id) };
    /** @param {string} format @returns {boolean} */
    const handles = (format) => Object.prototype.hasOwnProperty.call(MAKERS, format);
    /** @param {string} id @param {string} format @param {any} [options] what the format takes (the plan sheet's paper and scale) @returns {Promise<any>} a Blob, or {blob, note} */
    const make = (id, format, options = {}) => MAKERS[format](id, options);

    return { handles, make, planSheet, basemapPicture, wkb, geoPackageBlob, writeGeoPackage };
  });
})();
