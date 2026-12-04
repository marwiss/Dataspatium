// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Statistics formats read by R in the browser: SPSS (.sav, .zsav, .por), Stata (.dta) and SAS (.sas7bdat,
 * .xpt) via haven, PC-Axis (.px) via pxR, R objects (.rds, .rda, .RData) with base R and Parquet via
 * nanoparquet. The file is written to the R session's filesystem, read with the right package and handed
 * back through dm_write(), which keeps variable labels as column labels and value labels as column metadata
 * (the column holds the labels as text, or the codes when the import option valueLabels is "codes").
 * There is no data preview: the wizard shows how the file will be read and imports in one step.
 *
 * GeoParquet (PLAN 12 c): a Parquet file whose footer has the key `geo` (GeoParquet 1.0 and 1.1) is a map layer. The footer is
 * read here (Thrift's compact protocol, only as far as the key-value metadata), R reads the table and hands the WKB geometry
 * columns back as hex, and the geometry becomes GeoJSON text (io/importers/sqlite.wkbToGeoJson) in the system of the primary
 * column's `crs` (PROJJSON's id as "EPSG:<code>"; none given is OGC:CRS84, EPSG:4326). The table then goes the way of every other
 * table (import-pipeline: types inferred, the system kept as `importOptions.crs`). Only the encoding WKB is read; GeoArrow's
 * native encodings are refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/r-formats', ['io/importers/sqlite'], (sqliteImp) => {
    const READERS = [
      { ext: /\.(sav|zsav)$/i, format: 'spss', label: 'SPSS', pkg: 'haven', code: (p) => `haven::read_sav(${p})` },
      { ext: /\.por$/i, format: 'spss-por', label: 'SPSS portable', pkg: 'haven', code: (p) => `haven::read_por(${p})` },
      { ext: /\.dta$/i, format: 'stata', label: 'Stata', pkg: 'haven', code: (p) => `haven::read_dta(${p})` },
      { ext: /\.sas7bdat$/i, format: 'sas', label: 'SAS', pkg: 'haven', code: (p) => `haven::read_sas(${p})` },
      { ext: /\.xpt$/i, format: 'sas-xpt', label: 'SAS transport', pkg: 'haven', code: (p) => `haven::read_xpt(${p})` },
      // The file is re-encoded to UTF-8 by pxToUtf8() first; pxR itself only tells ANSI from UTF-8.
      { ext: /\.px$/i, format: 'px', label: 'PC-Axis (PX)', pkg: 'pxR', code: (p) => `as.data.frame(pxR::read.px(${p}, encoding = "UTF-8"))` },
      { ext: /\.rds$/i, format: 'rds', label: 'R (RDS)', pkg: 'base', code: (p) => `readRDS(${p})` },
      { ext: /\.(rda|rdata)$/i, format: 'rdata', label: 'R (RData)', pkg: 'base', code: (p) => `local({ e <- new.env(); load(${p}, envir = e); nms <- Filter(function(n) is.data.frame(get(n, envir = e)), ls(e)); if (!length(nms)) stop(${JSON.stringify(D.t('import.err.rdata.nodf'))}, call. = FALSE); get(nms[[1]], envir = e) })` },
      { ext: /\.parquet$/i, format: 'parquet', label: 'Parquet', pkg: 'nanoparquet', code: (p) => `nanoparquet::read_parquet(${p})` },
    ];
    /**
     * R code run after reading: factor and time-of-day columns become text and variable labels are kept. The
     * value labels of labelled columns are kept as column metadata (see .dm_labels_json in r/dataspatium.R);
     * the column holds the labels as text (`labels`, the default) or the codes (`codes`).
     * @param {'labels'|'codes'} mode
     */
    const normalise = (mode) => [
      'df <- as.data.frame(df, stringsAsFactors = FALSE)',
      'for (nm in names(df)) {',
      '  x <- df[[nm]]; lbl <- attr(x, "label", exact = TRUE); vl <- NULL',
      '  if (inherits(x, "haven_labelled")) {',
      '    labs <- attr(x, "labels", exact = TRUE)',
      mode === 'codes'
        ? '    vl <- .dm_labels_json(labs, "codes"); x <- as.vector(unclass(x))'
        : '    vl <- .dm_labels_json(labs, "labels"); x <- as.character(haven::as_factor(x, levels = "default"))',
      '  } else if (is.factor(x)) x <- as.character(x)',
      '  else if (inherits(x, "difftime")) x <- as.character(x)',
      '  else next',
      '  attr(x, "label") <- lbl',
      '  if (!is.null(vl) && !is.na(vl)) attr(x, "value_labels") <- vl',
      '  df[[nm]] <- x',
      '}',
    ].join('\n');

    function readerFor(name) { return READERS.find((r) => r.ext.test(name || '')) || null; }
    function detect(file) { return !!readerFor(file.name); }

    /**
     * PX files declare their code page (CODEPAGE, or CHARSET="ANSI" meaning Latin-1/Windows-1252). Decode
     * with it and return UTF-8 bytes with the header updated, so that R reads the file as UTF-8.
     * @param {Uint8Array} bytes
     */
    function pxToUtf8(bytes) {
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
      const m = /CODEPAGE="([^"]+)"/i.exec(head);
      let label = m ? m[1].trim().toLowerCase() : (/CHARSET="ANSI"/i.test(head) ? 'windows-1252' : 'utf-8');
      if (['ansi', 'latin1', 'iso-8859-1', 'iso8859-1', 'cp1252'].includes(label)) label = 'windows-1252';
      let text;
      try { text = new TextDecoder(label, { fatal: label === 'utf-8' }).decode(bytes); } catch (_err) { text = new TextDecoder('windows-1252').decode(bytes); }
      text = text.replace(/^﻿/, '');
      text = /CODEPAGE=/i.test(text) ? text.replace(/CODEPAGE="[^"]*";?/i, 'CODEPAGE="utf-8";') : 'CODEPAGE="utf-8";\n' + text;
      return new TextEncoder().encode(text);
    }

    // ---- GeoParquet ----
    /**
     * A reader of Thrift's compact protocol over the bytes of a Parquet footer, as far as the footer's key-value metadata needs:
     * fields are read or skipped by their type, structs end at a stop byte.
     * @param {Uint8Array} bytes
     */
    function compact(bytes) {
      let pos = 0;
      const byte = () => { if (pos >= bytes.length) throw new Error('parquet: the footer ends early'); return bytes[pos++]; };
      const varint = () => {
        let value = 0; let mul = 1;
        for (let i = 0; i < 10; i++) { const b = byte(); value += (b & 0x7f) * mul; if (!(b & 0x80)) return value; mul *= 128; }
        throw new Error('parquet: a number in the footer is too long');
      };
      const zigzag = () => { const v = varint(); return v % 2 ? -(v + 1) / 2 : v / 2; };
      const binary = () => { const n = varint(); if (pos + n > bytes.length) throw new Error('parquet: the footer ends early'); const out = bytes.subarray(pos, pos + n); pos += n; return out; };
      const listHeader = () => { const h = byte(); let n = h >> 4; if (n === 15) n = varint(); return { n, type: h & 15 }; };
      /** Skip a value of a type; in a list a boolean is a byte of its own. */
      function skip(type, inList) {
        switch (type) {
          case 1: case 2: if (inList) pos += 1; return;
          case 3: pos += 1; return;
          case 4: case 5: case 6: varint(); return;
          case 7: pos += 8; return;
          case 8: binary(); return;
          case 9: case 10: { const l = listHeader(); for (let i = 0; i < l.n; i++) skip(l.type, true); return; }
          case 11: { const n = varint(); if (!n) return; const kv = byte(); for (let i = 0; i < n; i++) { skip(kv >> 4, true); skip(kv & 15, true); } return; }
          case 12: struct(() => false); return;
          default: throw new Error('parquet: an unknown type in the footer');
        }
      }
      /** Read a struct: \`onField(id, type)\` reads the field and says true, or says false and the field is skipped. */
      function struct(onField) {
        let last = 0;
        for (;;) {
          const h = byte();
          if (h === 0) return;
          const type = h & 15; const delta = h >> 4;
          const id = delta ? last + delta : zigzag();
          last = id;
          if (!onField(id, type)) skip(type, false);
        }
      }
      return { struct, binary, listHeader };
    }

    /**
     * The key-value metadata of a Parquet footer (FileMetaData field 5, a list of KeyValue with key 1 and value 2).
     * @param {Uint8Array} footer @returns {Record<string, string|null>}
     */
    function footerMetadata(footer) {
      const r = compact(footer); const text = new TextDecoder();
      /** @type {Record<string, string|null>} */
      const out = {};
      r.struct((id, type) => {
        if (id !== 5 || type !== 9) return false;
        const l = r.listHeader();
        for (let i = 0; i < l.n; i++) {
          let key = ''; let value = null;
          r.struct((fid, ftype) => {
            if (ftype !== 8 || (fid !== 1 && fid !== 2)) return false;
            const s = text.decode(r.binary());
            if (fid === 1) key = s; else value = s;
            return true;
          });
          out[key] = value;
        }
        return true;
      });
      return out;
    }

    /**
     * The GeoParquet metadata of a Parquet file (the JSON under the footer's key \`geo\`), or null when it is plain Parquet.
     * @param {Blob} file @returns {Promise<{primary: string, columns: Record<string, any>, version: string}|null>}
     */
    async function geoOf(file) {
      if (!file || file.size < 12) return null;
      const tail = new Uint8Array(await file.slice(file.size - 8).arrayBuffer());
      if (String.fromCharCode(tail[4], tail[5], tail[6], tail[7]) !== 'PAR1') return null;
      const length = new DataView(tail.buffer).getUint32(0, true);
      if (length <= 0 || length > file.size - 12) return null;
      const footer = new Uint8Array(await file.slice(file.size - 8 - length, file.size - 8).arrayBuffer());
      let meta;
      try { meta = footerMetadata(footer); } catch (_err) { return null; }
      if (!meta.geo) return null;
      let geo;
      try { geo = JSON.parse(meta.geo); } catch (_err) { return null; }
      if (!geo || typeof geo.columns !== 'object' || !geo.columns || !Object.keys(geo.columns).length) return null;
      const primary = geo.primary_column && geo.columns[geo.primary_column] ? geo.primary_column : Object.keys(geo.columns)[0];
      return { primary, columns: geo.columns, version: String(geo.version || '') };
    }

    /**
     * The system of a GeoParquet column as "EPSG:<code>" (or another authority's code): its PROJJSON's id, a compound system's
     * first part's, or a code in a text; no \`crs\` at all is OGC:CRS84 (EPSG:4326), a \`crs\` of null is unknown ('').
     * @param {any} column
     */
    function crsOfColumn(column) {
      if (!column || !('crs' in column) || column.crs === undefined) return 'EPSG:4326';
      const c = column.crs;
      if (c === null) return '';
      if (typeof c === 'string') { const m = /EPSG\D{0,3}(\d{4,6})/i.exec(c); return m ? 'EPSG:' + m[1] : ''; }
      const id = c.id || (Array.isArray(c.ids) && c.ids[0]) || (Array.isArray(c.components) && c.components[0] && (c.components[0].id || null));
      if (!id || !id.authority || id.code === undefined || id.code === null) return '';
      if (/^OGC$/i.test(id.authority) && /^CRS84h?$/i.test(String(id.code))) return 'EPSG:4326';
      return String(id.authority).toUpperCase() + ':' + id.code;
    }

    /** Hex text to bytes, or null when it is not hex. @param {any} hex */
    function hexBytes(hex) {
      if (typeof hex !== 'string' || hex.length % 2 || !/^[0-9a-f]*$/i.test(hex)) return null;
      const out = new Uint8Array(hex.length / 2);
      for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
      return out;
    }

    /**
     * A GeoParquet file as a table with the geometry as GeoJSON text, or null when the file is plain Parquet (R then reads it
     * the usual way, importViaR).
     * @param {File} file @returns {Promise<{columns: string[], rows: any[][], meta: {format: string, crs?: string}}|null>}
     */
    async function geoTable(file) {
      const geo = await geoOf(file);
      if (!geo) return null;
      const names = Object.keys(geo.columns);
      const other = names.find((n) => String(geo.columns[n].encoding || 'WKB').toUpperCase() !== 'WKB');
      if (other) throw new Error(D.t('import.err.geoparquet.encoding', { column: other, encoding: String(geo.columns[other].encoding) }));
      const bridge = await D.ensure(['engines'], () => D.require('data/r-bridge').bridge);
      const stamp = Date.now().toString(36);
      const path = '/tmp/dataspatium-import/' + stamp + '.parquet';
      const out = '/tmp/dataspatium-import/' + stamp + '.json';
      await bridge.writeFile(path, new Uint8Array(await file.arrayBuffer()));
      // Every list column (WKB and other binary) becomes hex text; factors and durations text; then names and columns as JSON.
      const code = [
        'suppressPackageStartupMessages({ library(nanoparquet); library(jsonlite) })',
        'df <- as.data.frame(nanoparquet::read_parquet(' + JSON.stringify(path) + '), stringsAsFactors = FALSE)',
        'for (nm in names(df)) {',
        '  x <- df[[nm]]',
        '  if (is.list(x)) df[[nm]] <- vapply(x, function(r) if (is.null(r) || !length(r)) NA_character_ else paste(as.character(r), collapse = ""), "")',
        '  else if (is.factor(x) || inherits(x, "difftime")) df[[nm]] <- as.character(x)',
        '}',
        'jsonlite::write_json(list(n = names(df), d = unname(as.list(df))), ' + JSON.stringify(out) + ', na = "null", digits = NA, Date = "ISO8601", POSIXt = "ISO8601")',
      ].join('\n');
      let result; let bytes;
      try {
        result = await bridge.run(code);
        const error = result.entries.find((e) => e.kind === 'error');
        if (error) throw new Error(error.text);
        bytes = await bridge.readFile(out);
      } finally { await bridge.removeFile(path); await bridge.removeFile(out).catch(() => {}); }
      const data = JSON.parse(new TextDecoder().decode(bytes));
      const columns = (data.n || []).map(String);
      const cols = data.d || [];
      const count = cols.length ? cols[0].length : 0;
      const isGeo = columns.map((c) => names.includes(c));
      const rows = new Array(count);
      for (let i = 0; i < count; i++) {
        rows[i] = columns.map((_c, j) => {
          const v = cols[j][i];
          if (!isGeo[j]) return v === undefined ? null : v;
          return sqliteImp.wkbToGeoJson(hexBytes(v));
        });
      }
      // The map finds the geometry by its name; a primary column with another name is called geometry, when that name is free.
      const at = columns.indexOf(geo.primary);
      if (at >= 0 && !/^(geometry|geom|wkt|shape|the_geom|geometri)$/i.test(geo.primary) && !columns.some((c) => /^geometry$/i.test(c))) columns[at] = 'geometry';
      const crs = crsOfColumn(geo.columns[geo.primary]);
      return { columns, rows, meta: Object.assign({ format: 'geoparquet' }, crs ? { crs } : {}) };
    }

    /** No data preview without R; the wizard shows how the file will be read, and that a GeoParquet file is a map layer. */
    async function preview(file) {
      const reader = readerFor(file.name);
      const geo = reader && reader.format === 'parquet' ? await geoOf(file).catch(() => null) : null;
      const base = { kind: 'r', viaR: true, columns: [], dataRows: [], totalRows: undefined, header: true, reader: reader ? reader.label : '', pkg: reader ? reader.pkg : '', format: reader ? reader.format : '' };
      return geo ? Object.assign(base, { reader: 'GeoParquet', format: 'geoparquet', geo: true, crs: crsOfColumn(geo.columns[geo.primary]) }) : base;
    }
    async function parse() { throw new Error('r-formats: the format is read by R; use importViaR()'); }

    /**
     * Read the file in R and hand it to the app with dm_write(). Resolves with the new dataset's metadata.
     * @param {File} file @param {string} name @param {{description?: string, valueLabels?: "labels"|"codes"}} [options]
     */
    async function importViaR(file, name, options = {}) {
      const reader = readerFor(file.name);
      if (!reader) throw new Error(D.t('err.unknown.format', { format: file.name }));
      // The R engine is the group 'engines' (src/boot.js), loaded with the first file that R reads.
      const bridge = await D.ensure(['engines'], () => D.require('data/r-bridge').bridge);
      const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_');
      const path = `/tmp/dataspatium-import/${Date.now().toString(36)}-${safe}`;
      let bytes = new Uint8Array(await file.arrayBuffer());
      if (reader.format === 'px') bytes = pxToUtf8(bytes);
      await bridge.writeFile(path, bytes);
      const dsName = name || file.name.replace(/\.[^.]+$/, '');
      const description = options.description || D.t('import.r.description', { file: file.name, label: reader.label, pkg: reader.pkg });
      // library() goes through webR's shim, which installs a bundled package on first use; `pkg::` alone does not.
      const libs = reader.pkg === 'base' ? '' : `suppressPackageStartupMessages(library(${reader.pkg}))\n`;
      const code = [`${libs}df <- ${reader.code(JSON.stringify(path))}`, normalise(options.valueLabels === 'codes' ? 'codes' : 'labels'), `dm_write(df, ${JSON.stringify(dsName)}, description = ${JSON.stringify(description)})`].join('\n');
      let result;
      try { result = await bridge.run(code); } finally { await bridge.removeFile(path); }
      const error = result.entries.find((e) => e.kind === 'error');
      const dataset = result.entries.find((e) => e.kind === 'dataset');
      if (!dataset) throw new Error(error ? error.text : D.t('import.r.none'));
      return dataset.meta;
    }

    return { id: 'r', viaR: true, detect, preview, parse, importViaR, readerFor, READERS, pxToUtf8, geoOf, geoTable, crsOfColumn, footerMetadata };
  });
})();
