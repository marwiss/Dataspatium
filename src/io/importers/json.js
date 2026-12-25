// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * JSON importer: arrays of objects (nested objects flattened to dotted keys), arrays of arrays,
 * objects wrapping an array (optionally addressed with a dotted path), and NDJSON (one object per
 * line). GeoJSON FeatureCollections become one row per feature with properties flattened, and so do features one per line
 * (GeoJSON Lines, and GeoJSON text sequences with their record separators, RFC 8142).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/json', ['data/encoding'], (encoding) => {
    const EXT = /\.(json|ndjson|jsonl|geojson|geojsonl|geojsons|geojsonseq)$/i;

    /** @param {File} file */
    function detect(file) { return EXT.test(file.name) || /json/.test(file.type || ''); }

    /** The line a JSON.parse error speaks of (Firefox says the line, Chromium the position), or 0. */
    function lineOf(err, text) {
      const said = String((err && err.message) || '');
      const line = /line (\d+)/.exec(said); const pos = /position (\d+)/.exec(said);
      return line ? Number(line[1]) : pos ? text.slice(0, Number(pos[1])).split('\n').length : 0;
    }

    /**
     * JSON whose whole numbers past 2^53 (64-bit ids of a database) come as text, every digit kept: JavaScript's numbers round
     * them. The text is valid JSON when it gets there, so strings are closed.
     */
    function parseExact(text) {
      const data = JSON.parse(text);
      if (!/\d{16}/.test(text)) return data;
      let big = false;
      const kept = text.replace(/"(?:[^"\\]+|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m) => {
        if (m[0] === '"' || m.length < 16 || !/^-?\d+$/.test(m) || Number.isSafeInteger(Number(m))) return m;
        big = true;
        return `"${m}"`;
      });
      return big ? JSON.parse(kept) : data;
    }

    function parseJsonText(text) {
      // A GeoJSON text sequence starts each record with a record separator (U+001E).
      const trimmed = text.replace(/^﻿/, '').replace(/\u001e/g, '').trim();
      if (!trimmed) throw new Error(D.t('import.err.empty'));
      try { return parseExact(trimmed); } catch (err) {
        // NDJSON: one JSON value per line
        const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
        let at = lineOf(err, trimmed);
        if (lines.length > 1 && lines.every((l) => /^[\[{]/.test(l.trim()))) {
          let n = 0;
          try { return lines.map((l) => { n++; return parseExact(l); }); } catch (_e) { at = n; }
        }
        // The browser's own words are English and speak of positions.
        throw new Error(at ? D.t('import.err.json.line', { line: at }) : D.t('import.err.json'));
      }
    }

    function resolvePath(data, path) {
      let node = data;
      for (const part of String(path || '').split('.').filter(Boolean)) node = node === null || node === undefined ? undefined : node[part];
      return node;
    }

    /** @param {any} data @param {string} [path] @param {boolean} [ids] the features' own `id` as a column, as a file's import keeps it */
    function toRecords(data, path, ids) {
      let node = path ? resolvePath(data, path) : data;
      // Features one per line (GeoJSON Lines) are a FeatureCollection too.
      if (Array.isArray(node) && node.length && node.every((f) => f && f.type === 'Feature')) node = { type: 'FeatureCollection', features: node };
      if (node && typeof node === 'object' && !Array.isArray(node) && node.type === 'FeatureCollection' && Array.isArray(node.features)) {
        const own = ids ? node.features.filter((f) => f && f.id !== undefined && f.id !== null) : [];
        const has = (f) => f.properties && f.properties.id !== undefined;
        // A property `id` that says the same needs no column more; one that says something else keeps its name.
        const idName = !own.length || own.every((f) => has(f) && String(f.properties.id) === String(f.id)) ? '' : own.some(has) ? 'feature_id' : 'id';
        return node.features.map((f) => Object.assign(idName ? { [idName]: f.id === undefined ? null : f.id } : {}, f.properties || {}, { geometry_type: f.geometry ? f.geometry.type : null, geometry: f.geometry ? JSON.stringify(f.geometry) : null }));
      }
      if (Array.isArray(node)) return node;
      if (node && typeof node === 'object') {
        for (const value of Object.values(node)) if (Array.isArray(value)) return value;
        return [node];
      }
      return [];
    }

    /**
     * The coordinate system a GeoJSON file names in its `crs` member (the 2008 form: {type: 'name', properties: {name:
     * 'urn:ogc:def:crs:EPSG::3006'}} or {type: 'EPSG', properties: {code: 3006}}), or ''. RFC 7946 GeoJSON has no member and is WGS 84.
     */
    function crsOf(data, path) {
      const node = path ? resolvePath(data, path) : data;
      const c = node && typeof node === 'object' && node.type === 'FeatureCollection' ? node.crs : null;
      const p = c && typeof c === 'object' ? c.properties || {} : {};
      if (p.name) return String(p.name);
      if (p.code !== undefined && p.code !== null && p.code !== '') return 'EPSG:' + String(p.code);
      return '';
    }

    function flatten(obj, prefix, out) {
      for (const [k, v] of Object.entries(obj)) {
        const key = prefix ? prefix + '.' + k : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
        else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
      }
      return out;
    }

    /** JSON-stat datasets (SCB, Eurostat downloads) become one row per cell via api/jsonstat. */
    function isJsonStat(data) {
      return !!data && typeof data === 'object' && !Array.isArray(data) && ((data.class === 'dataset' && data.dimension) || (data.class === 'collection' && data.link) || (data.version === '2.0' && data.dimension));
    }
    /** SDMX-JSON data messages (ECB, OECD) become one row per observation via api/sdmx. */
    const isSdmx = (data) => D.has('api/sdmx') && D.require('api/sdmx').isSdmxJson(data);
    /** 'json-stat', 'sdmx-json' or 'json'. */
    const kindOf = (data, path) => (path ? 'json' : isJsonStat(data) ? 'json-stat' : isSdmx(data) ? 'sdmx-json' : 'json');
    function jsonStatTable(data, kind = 'json-stat') {
      const t = kind === 'sdmx-json' ? D.require('api/sdmx').toTable(data) : D.require('api/jsonstat').toTable(data);
      return { columns: t.columns, rows: t.rows };
    }

    /** A name that JavaScript puts first among an object's keys, whatever the file's order: a year, a number. */
    const NUMBERED = /^(0|[1-9]\d{0,9})$/;
    /** Stands before such a name while the file's own order is read. */
    const MARK = '\u2060';
    /**
     * A table with its columns in the file's order: names such as 2023 come first in every object, so when there are any the text is
     * read once more with them marked. @param {{columns: string[], rows: any[][]}} table @param {string} text @param {string} path
     */
    function inOrder(table, text, path) {
      if (!table.columns.some((c) => c.split('.').some((p) => NUMBERED.test(p)))) return table;
      const marked = text.replace(/"(?:[^"\\]+|\\.)*"(\s*:)?/g, (m, colon) => (colon && /^"(0|[1-9]\d{0,9})"/.test(m) ? '"' + MARK + m.slice(1) : m));
      const steps = String(path || '').split('.').filter(Boolean).map((p) => (NUMBERED.test(p) ? MARK + p : p)).join('.');
      let order;
      try { order = tabulate(toRecords(parseJsonText(marked), steps, true)).columns.map((c) => c.split(MARK).join('')); } catch (_err) { return table; }
      if (order.length !== table.columns.length || new Set(order).size !== order.length || !order.every((c) => table.columns.includes(c))) return table;
      const at = order.map((c) => table.columns.indexOf(c));
      return { columns: order, rows: table.rows.map((r) => at.map((i) => r[i])) };
    }
    function tabulate(records) {
      if (!records.length) return { columns: [], rows: [] };
      if (records.every((r) => Array.isArray(r))) {
        const width = records.reduce((m, r) => Math.max(m, r.length), 0);
        const columns = Array.from({ length: width }, (_, i) => `kolumn_${i + 1}`);
        return { columns, rows: records.map((r) => columns.map((_, i) => (r[i] === undefined ? null : r[i]))) };
      }
      const flat = records.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? flatten(r, '', {}) : { value: Array.isArray(r) ? JSON.stringify(r) : r }));
      const columns = [];
      const seen = new Set();
      for (const r of flat) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); columns.push(k); }
      const rows = flat.map((r) => columns.map((c) => (r[c] === undefined ? null : r[c])));
      return { columns, rows };
    }

    /** @param {File} file @param {{encoding?: string, path?: string, previewRows?: number}} [options] */
    async function preview(file, options = {}) {
      const read = await encoding.readText(file, { encoding: options.encoding });
      const data = parseJsonText(read.text);
      const kind = kindOf(data, options.path);
      const stat = kind !== 'json';
      const { columns, rows } = stat ? jsonStatTable(data, kind) : inOrder(tabulate(toRecords(data, options.path, true)), read.text, options.path);
      const suggestions = !Array.isArray(data) && data && typeof data === 'object' && !stat ? Object.entries(data).filter(([, v]) => Array.isArray(v)).map(([k]) => k) : [];
      return { kind: 'json', columns, dataRows: rows.slice(0, options.previewRows || 100), totalRows: rows.length, header: true, encoding: read.encoding, pathSuggestions: suggestions, jsonStat: stat, statFormat: stat ? kind : null, crs: stat ? '' : crsOf(data, options.path) };
    }

    /** @param {File} file @param {{encoding?: string, path?: string}} options */
    async function parse(file, options) {
      const read = await encoding.readText(file, { encoding: options.encoding });
      const data = parseJsonText(read.text);
      const kind = kindOf(data, options.path);
      const { columns, rows } = kind !== 'json' ? jsonStatTable(data, kind) : inOrder(tabulate(toRecords(data, options.path, true)), read.text, options.path);
      const crs = kind === 'json' ? crsOf(data, options.path) : '';
      // Features as rows: a map layer that can be drawn in (data/layer-kind).
      const features = kind === 'json' && columns.includes('geometry') && columns.includes('geometry_type');
      return { columns, rows, meta: Object.assign({ format: kind, path: options.path || '', encoding: read.encoding }, features ? { features } : {}, crs ? { crs } : {}) };
    }

    return { id: 'json', detect, preview, parse, tabulate, toRecords, parseJsonText, isJsonStat, crsOf };
  });
})();
