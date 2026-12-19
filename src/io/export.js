// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Exporters: CSV (Swedish Excel profile or standard), Excel (xlsx via SheetJS), JSON and the raw
 * SQLite file. Every format can be re-imported; SQLite keeps types and metadata exactly.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/export', ['data/datasets', 'platform/files', 'data/geo', 'data/kinds'], (datasets, files, geo, kinds) => {
    const FORMATS = [
      { id: 'csv', key: 'export.format.csv', ext: 'csv' },
      { id: 'xlsx', key: 'export.format.xlsx', ext: 'xlsx' },
      { id: 'ods', key: 'export.format.ods', ext: 'ods' },
      { id: 'json', key: 'export.format.json', ext: 'json' },
      { id: 'geojson', key: 'export.format.geojson', ext: 'geojson', places: true },
      { id: 'kml', key: 'export.format.kml', ext: 'kml', places: true },
      { id: 'gpx', key: 'export.format.gpx', ext: 'gpx', places: true },
      { id: 'gpkg', key: 'export.format.gpkg', ext: 'gpkg', places: true },
      { id: 'xml', key: 'export.format.xml', ext: 'xml' },
      { id: 'sqlite', key: 'export.format.sqlite', ext: 'sqlite' },
      { id: 'datapackage', key: 'export.format.datapackage', ext: 'zip' },
      { id: 'dcat', key: 'export.format.dcat', ext: 'rdf' },
      { id: 'quality', key: 'export.format.quality', ext: 'docx' },
      { id: 'parquet', key: 'export.format.parquet', ext: 'parquet', viaR: true },
      { id: 'sav', key: 'export.format.sav', ext: 'sav', viaR: true },
      { id: 'dta', key: 'export.format.dta', ext: 'dta', viaR: true },
      { id: 'rds', key: 'export.format.rds', ext: 'rds', viaR: true },
      // Graph datasets: the whole graph (nodes and edges) in the exchange formats of data/graph.
      { id: 'graphml', key: 'export.format.graphml', ext: 'graphml', kind: 'graph' },
      { id: 'gexf', key: 'export.format.gexf', ext: 'gexf', kind: 'graph' },
      { id: 'graph-json', key: 'export.format.graph-json', ext: 'json', kind: 'graph' },
      { id: 'cypher', key: 'export.format.cypher', ext: 'cypher', kind: 'graph' },
      { id: 'graph-csv', key: 'export.format.graph-csv', ext: 'zip', kind: 'graph' },
      // Documents and pictures: the files themselves rather than the table about them.
      { id: 'document-originals', key: 'export.format.document-originals', ext: 'zip', kind: 'document' },
      { id: 'document-text', key: 'export.format.document-text', ext: 'txt', kind: 'document' },
      { id: 'images-zip', key: 'export.format.images-zip', ext: 'zip', kind: 'images' },
      { id: 'images-sheet', key: 'export.format.images-sheet', ext: 'pdf', kind: 'images' },
      { id: 'plan-sheet', key: 'export.format.plan-sheet', ext: 'pdf', kind: 'plan' },
      { id: 'plan-sheet-svg', key: 'export.format.plan-sheet-svg', ext: 'svg', kind: 'plan', planSlag: 'detaljplan' },
      { id: 'plan-provisions', key: 'export.format.plan-provisions', ext: 'docx', kind: 'plan' },
      { id: 'plan-original', key: 'export.format.plan-original', ext: 'zip', kind: 'plan' },
      // A comprehensive plan as a delivery: its GeoPackage in Boverket's ÖP model, its plan description with bookmarks and its other files.
      { id: 'plan-delivery', key: 'export.format.plan-delivery', ext: 'zip', kind: 'plan', planSlag: 'oversiktsplan' },
      // A Swedish detailed plan in the national specification's GeoJSON (io/exporters/detaljplan), which the app reads back the same.
      { id: 'plan-detaljplan', key: 'export.format.plan-detaljplan', ext: 'geojson', kind: 'plan', planSlag: 'detaljplan', planLand: 'SE' },
      // A Swedish comprehensive plan in the national specification Översiktsplan 2.0 (GeoJSON), which the app reads back the same.
      { id: 'plan-oversiktsplan', key: 'export.format.plan-oversiktsplan', ext: 'geojson', kind: 'plan', planSlag: 'oversiktsplan', planLand: 'SE' },
      // Model datasets: the original file, the long tables of an IFC model, the drawing of a DXF file. `original` marks the format
      // that carries the file as it came, which is offered also where the tier shows the kind as a table.
      { id: 'model-original', key: 'export.format.model-original', ext: 'ifc', kind: 'model', original: true },
      { id: 'model-properties', key: 'export.format.model-properties', ext: 'csv', kind: 'model', modelFormat: 'ifc' },
      { id: 'model-quantities', key: 'export.format.model-quantities', ext: 'csv', kind: 'model', modelFormat: 'ifc' },
      { id: 'model-svg', key: 'export.format.model-svg', ext: 'svg', kind: 'model', modelFormat: 'dxf' },
      { id: 'model-pdf', key: 'export.format.model-pdf', ext: 'pdf', kind: 'model', modelFormat: 'dxf' },
      { id: 'model-quantities-xlsx', key: 'export.format.model-quantities-xlsx', ext: 'xlsx', kind: 'model', modelFormat: 'ifc' },
      { id: 'model-glb', key: 'export.format.model-glb', ext: 'glb', kind: 'model', modelFormat: 'ifc' },
      // Written by IfcOpenShell's own serializers, which starts Python (IB-03): glTF with a node per element, and OBJ with its .mtl.
      { id: 'model-glb-elements', key: 'export.format.model-glb-elements', ext: 'glb', kind: 'model', modelFormat: 'ifc', ifcFile: true },
      { id: 'model-obj', key: 'export.format.model-obj', ext: 'zip', kind: 'model', modelFormat: 'ifc', ifcFile: true },
      // The model's own drawings after its definition (data/model-drawings), A3 sheets in one PDF (viz/model-sheets, PLAN 28.6, K7).
      { id: 'model-drawings', key: 'export.format.model-drawings', ext: 'pdf', kind: 'model', modelFormat: 'ifc' },
      // The same drawings as one SVG, the sheets one under the other (K7).
      { id: 'model-drawings-svg', key: 'export.format.model-drawings-svg', ext: 'svg', kind: 'model', modelFormat: 'ifc' },
      // The model's control plan written into a copy of its IFC file as IfcWorkPlan, IfcTask and IfcApproval (io/exporters/control-plan-ifc, T5).
      { id: 'model-control-plan', key: 'export.format.model-control-plan', ext: 'ifc', kind: 'model', modelFormat: 'ifc' },
      // Rasters: the original GeoTIFF files, and the image on the map as a GeoTIFF in Web Mercator with its attribution beside it.
      { id: 'raster-original', key: 'export.format.raster-original', ext: 'tif', kind: 'raster', original: true },
      { id: 'raster-image', key: 'export.format.raster-image', ext: 'zip', kind: 'raster' },
      // IDS files (kind ids): the file itself, as it came.
      { id: 'ids-original', key: 'export.format.ids-original', ext: 'ids', kind: 'ids', original: true },
      // A schedule of a model (analysis/schedule, K6) as a table on A4, marked with the model's version; CSV and Excel are the table's.
      { id: 'schedule-pdf', key: 'export.format.schedule-pdf', ext: 'pdf', tool: 'model:schedule' },
    ];
    /** A raster's formats as its files allow: the originals in a ZIP when there are several, and what each needs when it cannot work. */
    function rasterFormat(f, meta) {
      if (f.kind !== 'raster') return f;
      const list = meta && meta.raster && Array.isArray(meta.raster.files) ? meta.raster.files : [];
      if (f.id === 'raster-original') {
        const kept = list.filter((x) => x && x.kept === 'original').length;
        if (!kept) return Object.assign({}, f, { unavailable: 'export.needs.original' });
        return kept > 1 ? Object.assign({}, f, { ext: 'zip' }) : f;
      }
      return list.some((x) => x && x.preview && Array.isArray(x.preview.bounds)) ? f : Object.assign({}, f, { unavailable: 'export.needs.geometry' });
    }
    /**
     * The formats offered for a dataset: graph, model and raster formats only for those kinds, a tool's (`tool`) only for what the tool
     * made (a schedule's PDF); tables for every dataset. A kind
     * whose own views the tier hides (platform/tier: a model or a raster in Dokument) keeps only its original file beside the table's
     * formats.
     */
    function formatsFor(meta, facts = {}) {
      const dxf = !!(meta && meta.model && meta.model.format === 'dxf');
      const own = kinds.shown(meta);
      return FORMATS.filter((f) => !f.tool || (meta && meta.source && meta.source.tool === f.tool))
        .filter((f) => !f.kind || (meta && meta.kind === f.kind && (!f.modelFormat || f.modelFormat === (dxf ? 'dxf' : 'ifc')) && (!f.planSlag || (meta.plan && meta.plan.slag === f.planSlag)) && (!f.planLand || !meta.plan || !meta.plan.land || meta.plan.land === f.planLand) && (own || f.original)))
        .map((f) => (f.id === 'model-original' && dxf ? Object.assign({}, f, { ext: 'dxf' }) : f))
        // A mesh model (data/mesh-model: OBJ, STL, CityJSON, LandXML) keeps the file it was read from, under its own extension.
        .map((f) => (f.id === 'model-original' && meta.model && meta.model.geometry === 'mesh' ? Object.assign({}, f, { ext: (/\.([^.]+)$/.exec(String(meta.model.file || '')) || ['', 'bin'])[1].toLowerCase() }) : f))
        .map((f) => rasterFormat(f, meta))
        // A format that cannot work stays visible and says what it needs.
        .map((f) => (f.places && facts.geometry === false ? Object.assign({}, f, { unavailable: 'export.needs.geometry' }) : f))
        // IfcOpenShell needs the IFC file: a large model from the server and a mesh model have none.
        .map((f) => (f.ifcFile && meta.model && (meta.model.geometry === 'server' || meta.model.geometry === 'mesh') ? Object.assign({}, f, { unavailable: 'export.needs.ifcfile' }) : f));
    }
    /**
     * A raster: the originals of the files its table still lists, one as it is under its own name (or the name asked for, as a .tif),
     * several in a ZIP (the name asked for as a .zip), or the map image as GeoTIFF files in Web Mercator with `kreditering.txt`
     * (data/raster geoTiffZip). The name asked for follows the formats of the whole dataset, so a selection that holds one original,
     * or several, still gets the extension of what is written.
     */
    async function toRaster(id, fmt, meta, options) {
      if (fmt.id === 'raster-image') {
        const raster = await D.ensure(['raster'], () => D.require('data/raster'));
        return { blob: await raster.geoTiffZip(id, meta), filename: options.filename || files.safeName(meta ? meta.name : 'raster', 'zip') };
      }
      const dsFiles = D.require('data/dataset-files');
      const names = await dsFiles.listed(id);
      const originals = (await dsFiles.list(id, 'original')).filter((f) => !names || names.has(f.name));
      if (!originals.length) throw new Error(D.t('export.err.nofiles'));
      if (originals.length > 1) {
        const filename = options.filename ? String(options.filename).replace(/\.tiff?$/i, '.zip') : files.safeName(meta ? meta.name : 'raster', 'zip');
        return { blob: await toFilesZip(id, 'original', originals), filename };
      }
      const got = await dsFiles.read(id, originals[0].name, 'original');
      if (!got) throw new Error(D.t('export.err.nofiles'));
      return { blob: new Blob([got.bytes], { type: 'image/tiff' }), filename: options.filename ? String(options.filename).replace(/\.zip$/i, '.tif') : originals[0].name };
    }
    /** A dataset's files of one sort in a ZIP, as they are stored; only those in `list` when it is given. */
    async function toFilesZip(id, sort, list) {
      const dsFiles = D.require('data/dataset-files');
      const out = {};
      for (const f of list || await dsFiles.list(id, sort)) {
        const got = await dsFiles.read(id, f.name, sort);
        if (got) out[f.name] = got.bytes;
      }
      if (!Object.keys(out).length) throw new Error(D.t('export.err.nofiles'));
      return D.require('platform/storage/zip').createZip(out, { level: 0 });
    }
    /** A plan's own files, whatever their role (a delivery keeps the plan map, the text document … as their kind), in one ZIP. */
    async function toPlanFiles(id) {
      const dsFiles = D.require('data/dataset-files');
      const out = {};
      for (const f of (await dsFiles.list(id)).filter((x) => dsFiles.ORIGINAL_KINDS.includes(x.kind))) {
        const got = await dsFiles.read(id, f.name, f.kind);
        if (got) out[f.name] = got.bytes;
      }
      if (!Object.keys(out).length) throw new Error(D.t('export.err.nofiles'));
      return D.require('platform/storage/zip').createZip(out, { level: 0 });
    }
    /** The text of a document collection, one heading per document. */
    async function toDocumentText(id) {
      const cols = await datasets.columns(id);
      const at = (name) => cols.findIndex((c) => c.name === name);
      const parts = [];
      let current = null;
      for (const row of await datasets.allRows(id)) {
        const doc = row[at('dokument')];
        if (doc !== current) { parts.push(`${current === null ? '' : '\n'}# ${doc}\n`); current = doc; }
        if (row[at('text')]) parts.push(String(row[at('text')]));
      }
      return new Blob([parts.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    }
    /** A graph as two tables: nodes and edges, for tools that read node and edge lists. */
    async function toGraphCsv(id, options = {}) {
      const handle = await datasets.ensureOpen(id);
      const delimiter = options.delimiter || ',';
      const table = async (from) => {
        const r = await handle.engine.exec(`select * from ${from}`);
        const head = r[0] ? r[0].columns : [];
        const rows = r[0] ? r[0].values : [];
        return [head.map((v) => csvEscape(v, delimiter)).join(delimiter)].concat(rows.map((row) => row.map((v) => csvEscape(v === null || v === undefined ? '' : String(v), delimiter)).join(delimiter))).join('\r\n') + '\r\n';
      };
      return D.require('platform/storage/zip').createZip({ 'noder.csv': await table('data'), 'kanter.csv': await table('_edges') }, { level: 6 });
    }
    /** The column GeoJSON can be written from: a geometry, found by name or by its first value, or else coordinates. */
    async function geometrySource(id) {
      const cols = await datasets.columns(id);
      const text = cols.filter((c) => c.type === 'text');
      const named = text.find((c) => /^(geometry|geom|wkt|shape|the_geom|geometri)$/i.test(c.name));
      if (named) return { column: named.name };
      const handle = await datasets.ensureOpen(id);
      for (const c of text) {
        const name = '"' + c.name.replace(/"/g, '""') + '"';
        const r = await handle.engine.exec(`select ${name} from data where ${name} is not null and ${name} != '' limit 1`);
        const value = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
        const parsed = value === null ? null : geo.parseGeometry(value);
        if (parsed && parsed.type) return { column: c.name };
      }
      // The map's helpers are the group 'maps' (src/boot.js).
      const leaflet = await D.ensure(['maps'], () => D.require('viz/leaflet'));
      const coords = leaflet.coordinateColumns(cols);
      return coords && await leaflet.drawable(id) ? { lon: coords.lon, lat: coords.lat } : null;
    }
    /** A model dataset: the original file, its long tables as CSV, or a DXF drawing as SVG. */
    async function toModel(id, format, options = {}) {
      // A model's files are read by data/model, the group 'model' (src/boot.js).
      const model = await D.ensure(['model'], () => D.require('data/model'));
      if (format === 'model-original') {
        const file = (await model.original(id)) || (await D.require('data/mesh-model').source(id));
        if (!file) throw new Error(D.t('model.err.nofile'));
        return { blob: new Blob([file.bytes], { type: 'application/octet-stream' }), filename: file.name };
      }
      if (format === 'model-svg') {
        const meta = await datasets.get(id);
        const blob = await D.ensure(['draw'], () => D.require('viz/model-draw').toBlob({ kind: 'model', datasetId: id, name: meta ? meta.name : '' }, 'svg', { width: 1600, height: 1200 }));
        return { blob };
      }
      const properties = format === 'model-properties';
      const sql = properties
        ? 'select d.id, d.guid, d.typ, d.namn as element, d.vaning, p.uppsattning, p.namn, p.varde, p.enhet, p.kalla from _properties p join data d on d.id = p.id order by d.id, p.uppsattning, p.namn'
        : 'select d.id, d.guid, d.typ, d.namn as element, d.vaning, q.uppsattning, q.namn, q.varde, q.enhet, q.slag from _quantities q join data d on d.id = q.id order by d.id, q.uppsattning, q.namn';
      const res = await (await datasets.ensureOpen(id)).engine.exec(sql);
      const delimiter = options.delimiter || ';';
      const decimal = options.decimal || 'comma';
      const cols = res[0] ? res[0].columns : [];
      const lines = [cols.map((c) => csvEscape(c, delimiter)).join(delimiter)];
      for (const row of res[0] ? res[0].values : []) lines.push(row.map((v) => (v === null || v === undefined ? '' : csvEscape(typeof v === 'number' ? (decimal === 'comma' ? String(v).replace('.', ',') : String(v)) : csvSafe(String(v)), delimiter))).join(delimiter));
      return { blob: new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }) };
    }
    /** A graph dataset in GraphML, GEXF, node-link JSON or a Cypher script. */
    async function toGraph(id, format) {
      // A graph's exchange formats are data/graph, the group 'graph' (src/boot.js).
      const graph = await D.ensure(['graph'], () => D.require('data/graph'));
      const g = await graph.whole(id);
      const text = graph.write(format === 'graph-json' ? 'nodelink' : format, g);
      const type = format === 'graph-json' ? 'application/json' : format === 'cypher' ? 'text/plain' : 'application/xml';
      return new Blob([text], { type });
    }
    const R_WRITERS = {
      parquet: (out) => `nanoparquet::write_parquet(df, ${out})`,
      // SPSS and Stata have no logical type; haven expects numbers. Value labels are written as such: columns
      // that hold the labels as text get their codes back first (see .dm_labels_for_export in r/dataspatium.R).
      sav: (out) => `df <- .dm_labels_for_export(df); df[] <- lapply(df, function(x) if (is.logical(x)) as.integer(x) else x); haven::write_sav(df, ${out})`,
      dta: (out) => `df <- .dm_labels_for_export(df); df[] <- lapply(df, function(x) if (is.logical(x)) as.integer(x) else x); names(df) <- make.unique(substr(gsub("[^A-Za-z0-9_]", "_", iconv(names(df), to = "ASCII//TRANSLIT", sub = "_")), 1, 32)); haven::write_dta(df, ${out})`,
      rds: (out) => `saveRDS(df, ${out})`,
    };
    const R_PACKAGES = { parquet: 'nanoparquet', sav: 'haven', dta: 'haven' };
    const xmlName = (s) => { const n = String(s).replace(/[^A-Za-z0-9_.-]/g, '_'); return /^[A-Za-z_]/.test(n) ? n : '_' + n; };
    const escXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    /**
     * Text that a spreadsheet would run as a formula (=, +, -, @, a tab or a carriage return first) gets an apostrophe in front,
     * so that opening the CSV in Excel or Calc shows the text instead of running it (CSV injection). A number written as text
     * (-5, +1,5) and a lone dash stay as they are. Only text goes through here; numbers and booleans never do.
     * @param {string} s @returns {string}
     */
    function csvSafe(s) {
      if (!/^[=+\-@\t\r]/.test(s) || s.length < 2) return s;
      return /^[+-]?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s.trim()) ? s : "'" + s;
    }
    function csvEscape(value, delimiter) {
      const s = String(value);
      return (s.includes(delimiter) || /["\r\n]/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    function csvValue(v, col, options) {
      if (v === null || v === undefined) return '';
      // A column of mixed values (tableBlob's) writes each value as what it is.
      if (col.type === 'boolean' || (col.type === 'text' && typeof v === 'boolean')) return v ? 'true' : 'false';
      if (col.type === 'number' || col.type === 'integer' || typeof v === 'number') return options.decimal === 'comma' ? String(v).replace('.', ',') : String(v);
      return csvSafe(String(v));
    }

    /**
     * @param {string} id
     * @param {{delimiter?: string, decimal?: 'comma'|'point', bom?: boolean, newline?: string}} [options]
     */
    async function toCsv(id, options = {}) { return csvOf(await datasets.columns(id), await datasets.allRows(id), options); }
    /**
     * CSV of columns and rows. @param {Array<{name: string, type?: string}>} cols @param {any[][]} rows
     * @param {{delimiter?: string, decimal?: 'comma'|'point', bom?: boolean, newline?: string}} [options]
     */
    function csvOf(cols, rows, options = {}) {
      const delimiter = options.delimiter || ';';
      const newline = options.newline || '\r\n';
      const lines = [cols.map((c) => csvEscape(csvSafe(String(c.name)), delimiter)).join(delimiter)];
      for (const r of rows) lines.push(r.map((v, i) => csvEscape(csvValue(v, cols[i], options), delimiter)).join(delimiter));
      const text = lines.join(newline) + newline;
      return new Blob(options.bom ? ['﻿', text] : [text], { type: 'text/csv;charset=utf-8' });
    }

    async function toJson(id) {
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      const records = rows.map((r) => { const o = {}; cols.forEach((c, i) => { o[c.name] = c.type === 'boolean' && r[i] !== null ? !!r[i] : r[i]; }); return o; });
      return new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
    }

    function excelValue(v, col) {
      if (v === null || v === undefined) return null;
      if (col.type === 'date') { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v)); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : v; }
      if (col.type === 'datetime') { const d = new Date(String(v).replace(' ', 'T')); return Number.isNaN(d.getTime()) ? v : d; }
      if (col.type === 'boolean') return !!v;
      return v;
    }

    async function toXlsx(id, options = {}) { return xlsxOf(await datasets.columns(id), await datasets.allRows(id), options); }
    /**
     * An Excel or OpenDocument workbook of columns and rows, one sheet. @param {Array<{name: string, type?: string}>} cols
     * @param {any[][]} rows @param {{sheetName?: string, bookType?: string}} [options]
     */
    async function xlsxOf(cols, rows, options = {}) {
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
      const XLSX = /** @type {any} */ (globalThis).XLSX;
      const aoa = [cols.map((c) => c.name)];
      for (const r of rows) aoa.push(r.map((v, i) => excelValue(v, cols[i])));
      const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, String(options.sheetName || 'Data').slice(0, 31));
      const ods = options.bookType === 'ods';
      const out = XLSX.write(wb, { bookType: ods ? 'ods' : 'xlsx', type: 'array', cellDates: true });
      return new Blob([out], { type: ods ? 'application/vnd.oasis.opendocument.spreadsheet' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    async function toOds(id, options = {}) { return toXlsx(id, Object.assign({}, options, { bookType: 'ods' })); }

    /** XML with one <rad> per row; element names are sanitised and the original kept in `namn`. */
    async function toXml(id) {
      const meta = await datasets.get(id);
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      const names = cols.map((c) => xmlName(c.name));
      const parts = [`<?xml version="1.0" encoding="UTF-8"?>\n<dataspatium datamangd="${escXml(meta ? meta.name : '')}" skapad="${new Date().toISOString()}">\n`];
      parts.push('  <kolumner>' + cols.map((c, i) => `<kolumn namn="${escXml(c.name)}" element="${names[i]}" typ="${c.type}"${c.label && c.label !== c.name ? ` etikett="${escXml(c.label)}"` : ''}${c.description ? ` beskrivning="${escXml(c.description)}"` : ''}${c.unit ? ` enhet="${escXml(c.unit)}"` : ''}${c.valueLabels ? ` vardeetiketter="${escXml(datasets.valueLabelsText(c.valueLabels))}"` : ''}/>`).join('') + '</kolumner>\n  <rader>\n');
      for (const r of rows) {
        parts.push('    <rad>' + r.map((v, i) => (v === null || v === undefined ? `<${names[i]}/>` : `<${names[i]}>${escXml(cols[i].type === 'boolean' ? (v ? 'true' : 'false') : v)}</${names[i]}>`)).join('') + '</rad>\n');
      }
      parts.push('  </rader>\n</dataspatium>\n');
      return new Blob(parts, { type: 'application/xml;charset=utf-8' });
    }

    /** Formats written by R packages (haven, nanoparquet, base): the dataset is mirrored into R first. */
    async function toViaR(id, format) {
      const writer = R_WRITERS[format];
      if (!writer) throw new Error(D.t('export.err.rformat', { format }));
      const meta = await datasets.get(id);
      // The R engine is the group 'engines' (src/boot.js).
      const bridge = await D.ensure(['engines'], () => D.require('data/r-bridge').bridge);
      const dir = '/tmp/dataspatium-export';
      const out = `${dir}/${Date.now().toString(36)}.${format}`;
      await bridge.mkdir(dir);
      // library() goes through webR's shim, which installs a bundled package on first use; `pkg::` alone does not.
      const pkg = R_PACKAGES[format];
      const libs = pkg ? `suppressPackageStartupMessages(library(${pkg}))\n` : '';
      const code = `${libs}df <- dm_read(${JSON.stringify(meta.id)})\n${writer(JSON.stringify(out))}\ncat("ok\\n")`;
      const res = await bridge.run(code);
      const error = res.entries.find((e) => e.kind === 'error');
      if (error) throw new Error(error.text);
      const bytes = await bridge.readFile(out);
      await bridge.removeFile(out);
      const type = format === 'parquet' ? 'application/vnd.apache.parquet' : 'application/octet-stream';
      return new Blob([bytes], { type });
    }

    async function toSqlite(id) {
      const bytes = await datasets.exportBytes(id);
      return new Blob([bytes], { type: 'application/vnd.sqlite3' });
    }

    /**
     * @param {string} id
     * @param {string} format one of FORMATS ids
     * @param {Record<string, any>} [options]
     * @returns {Promise<{blob: Blob, filename: string}>}
     */
    async function exportDataset(id, format, options = {}) {
      const meta = await datasets.get(id);
      const fmt = FORMATS.find((f) => f.id === format) || FORMATS[0];
      const filename = options.filename || files.safeName(meta ? meta.name : 'dataspatium', fmt.ext);
      let blob;
      // The exports that follow what a dataset is are the group 'export' (src/boot.js), loaded with the first export.
      const own = await D.ensure(['export'], () => D.require('io/export-kinds'));
      if (own.handles(fmt.id)) return { blob: await own.make(id, fmt.id, options), filename };
      if (fmt.kind === 'model') {
        const out = await toModel(id, fmt.id, options);
        return { blob: out.blob, filename: options.filename || out.filename || filename };
      }
      if (fmt.kind === 'raster') return toRaster(id, fmt, meta, options);
      if (fmt.id === 'ids-original') {
        const dsFiles = D.require('data/dataset-files');
        const first = (await dsFiles.list(id, 'original'))[0];
        const got = first ? await dsFiles.read(id, first.name) : null;
        if (!got) throw new Error(D.t('ids.err.nofile'));
        return { blob: new Blob([got.bytes], { type: 'application/xml' }), filename: options.filename || first.name };
      }
      if (fmt.id === 'graph-csv') blob = await toGraphCsv(id, options);
      else if (fmt.id === 'document-originals') blob = await toFilesZip(id, 'original');
      else if (fmt.id === 'plan-original') blob = await toPlanFiles(id);
      else if (fmt.id === 'images-zip') blob = await toFilesZip(id, 'preview');
      else if (fmt.id === 'document-text') blob = await toDocumentText(id);
      else if (fmt.kind === 'graph') blob = await toGraph(id, fmt.id);
      else if (fmt.id === 'csv') blob = await toCsv(id, options);
      else if (fmt.id === 'xlsx') blob = await toXlsx(id, options);
      else if (fmt.id === 'ods') blob = await toOds(id, options);
      else if (fmt.id === 'json') blob = await toJson(id);
      else if (fmt.id === 'geojson') blob = await toGeoJson(id);
      else if (fmt.id === 'xml') blob = await toXml(id);
      else if (fmt.viaR) blob = await toViaR(id, fmt.id);
      else blob = await toSqlite(id);
      return { blob, filename };
    }

    /**
     * A table that is no dataset (a model's elements as a spreadsheet, data/model-sheet) in a format of the table exports: CSV with
     * the options of toCsv, XLSX or ODS. A column's type may be left out; each value is then written as what it is.
     * @param {Array<{name: string, type?: string}>} cols @param {any[][]} rows @param {'csv'|'xlsx'|'ods'} format
     * @param {Record<string, any>} [options] @returns {Promise<Blob>}
     */
    async function tableBlob(cols, rows, format, options = {}) {
      const typed = cols.map((c) => ({ name: c.name, type: c.type || 'text' }));
      if (format === 'csv') return csvOf(typed, rows, options);
      if (format === 'xlsx' || format === 'ods') return xlsxOf(typed, rows, Object.assign({}, options, { bookType: format }));
      throw new Error(D.t('export.err.format', { format }));
    }

    /**
     * GeoJSON FeatureCollection from a dataset with a geometry column (GeoJSON or WKT text, found by
     * name or by parsing the first non-empty value); the other columns become feature properties.
     */
    async function toGeoJson(id) {
      const cols = await datasets.columns(id);
      const rows = await datasets.allRows(id);
      const source = await geometrySource(id);
      if (!source) throw new Error(D.t('export.err.nogeometry'));
      const at = (name) => cols.findIndex((c) => c.name === name);
      const skip = new Set(source.column ? [at(source.column), at('geometry_type')] : [at('geometry_type')]);
      // GeoJSON is in WGS 84 (RFC 7946): metres are converted from the dataset's own system (SWEREF 99 TM when the file named
      // none); a system the app cannot convert gives a feature without geometry rather than one in the wrong place.
      const crs = geo.crsOfMeta(await datasets.get(id)) || undefined;
      const degrees = (g) => (g && g.type ? (geo.isProjected([g]) ? geo.toWgs84(g, crs) : g) : null);
      const features = rows.map((r) => {
        const properties = {};
        cols.forEach((c, i) => { if (!skip.has(i)) properties[c.name] = r[i] === undefined ? null : (c.type === 'boolean' && r[i] !== null ? !!r[i] : r[i]); });
        let geometry = null;
        if (source.column) geometry = degrees(geo.parseGeometry(r[at(source.column)]));
        else if (typeof r[at(source.lon)] === 'number' && typeof r[at(source.lat)] === 'number') geometry = degrees({ type: 'Point', coordinates: [r[at(source.lon)], r[at(source.lat)]] });
        return { type: 'Feature', properties, geometry };
      });
      return new Blob([JSON.stringify({ type: 'FeatureCollection', features })], { type: 'application/geo+json' });
    }

    /** The export of the importer's format (`source.format` in the dataset's meta) where the two ids differ. */
    const OWN_FORMAT = { tsv: 'csv', excel: 'xlsx', geopackage: 'gpkg', spss: 'sav', stata: 'dta', rdata: 'rds', nodelink: 'graph-json', ndjson: 'json' };
    /**
     * The formats a dataset can leave in as a file sent elsewhere (a server, a share): every format that can work for it, except the
     * one that carries its original file, which is a choice of its own. @param {any} meta @param {{geometry?: boolean}} [facts]
     */
    function sendFormats(meta, facts = {}) { return formatsFor(meta, facts).filter((f) => !f.unavailable && !CARRIES.has(f.id)); }
    /** The whole formats that carry a dataset's own files as they came, rather than something written from its tables. */
    const CARRIES = new Set(['model-original', 'raster-original', 'ids-original', 'document-originals', 'images-zip']);
    /**
     * The format that carries the dataset's own file (or files) as it came, when its kind keeps them and they are there: the model's
     * IFC or DXF, the raster's GeoTIFF, the IDS file, the documents, the pictures. Null otherwise.
     * @param {any} meta @param {{geometry?: boolean}} [facts]
     */
    function originalFormat(meta, facts = {}) {
      const profile = kinds.of(meta);
      if (!profile.files || !CARRIES.has(profile.wholeFormat)) return null;
      const whole = formatsFor(meta, facts).find((f) => f.id === profile.wholeFormat);
      return whole && !whole.unavailable ? whole : null;
    }
    /**
     * What a dataset leaves as by default, in its own format (decided 2026-12-04): the file itself for a kind that keeps it as it
     * came (an IFC or DXF model, a raster, an IDS file, documents, pictures); otherwise an export in the format it was read from, when the app writes that
     * format (by the importer's format, then by the file's extension); then its kind's whole format; then GeoJSON for one with
     * geometry; then CSV.
     * @param {any} meta @param {{geometry?: boolean}} [facts] @returns {{what: 'original'|'dataset', format: string}}
     */
    function ownChoice(meta, facts = {}) {
      const profile = kinds.of(meta);
      const whole = originalFormat(meta, facts);
      if (whole) return { what: 'original', format: whole.id };
      const list = sendFormats(meta, facts);
      const has = (id) => !!id && list.some((f) => f.id === id);
      const source = (meta && meta.source) || {};
      const byFormat = source.format ? (OWN_FORMAT[source.format] || source.format) : '';
      const ext = (String(source.fileName || '').split('/').pop().split('.').slice(1).pop() || '').toLowerCase();
      // A kind's own format before a table's with the same extension (a graph's JSON before the table's); a ZIP says nothing.
      const byExt = ext && ext !== 'zip' ? (list.filter((f) => f.ext === ext).sort((a, b) => (b.kind ? 1 : 0) - (a.kind ? 1 : 0))[0] || {}).id : '';
      const format = [byFormat, byExt, profile.wholeFormat, facts.geometry ? 'geojson' : '', 'csv'].find(has) || (list[0] ? list[0].id : '');
      return { what: 'dataset', format };
    }
    return { FORMATS, formatsFor, sendFormats, originalFormat, ownChoice, geometrySource, toModel, toGraph, toCsv, toJson, toGeoJson, toXlsx, toOds, toXml, toSqlite, toViaR, exportDataset, tableBlob, csvSafe };
  });
})();
