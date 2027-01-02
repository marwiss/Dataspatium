// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Column type inference and value parsing with Swedish conventions.
 *
 * Types: text, integer, number, date (YYYY-MM-DD), datetime (YYYY-MM-DD HH:MM:SS), boolean (0/1).
 * Rules of thumb: a column is numeric only if every non-empty value parses; values with leading zeros
 * (postal codes, municipality codes, personal identity numbers) stay text; decimal comma wins over
 * decimal point when both are plausible unless the user chooses otherwise.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/types', [], () => {
    const TYPES = ['text', 'integer', 'number', 'date', 'datetime', 'boolean'];
    const RE = {
      int: /^[+-]?\d{1,15}$/,
      long: /^[+-]?\d{16,}$/,
      numComma: /^[+-]?(\d{1,3}([   .]\d{3})+|\d+)(,\d+)?$/,
      numPoint: /^[+-]?(\d{1,3}([   ,]\d{3})+|\d+)(\.\d+)?$/,
      sci: /^[+-]?\d+([.,]\d+)?[eE][+-]?\d+$/,
      isoDate: /^\d{4}-\d{2}-\d{2}$/,
      isoDateTime: /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/,
      dmy: /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/,
      leadingZero: /^[+-]?0\d/,
    };
    /** @type {Record<string, number>} */
    const BOOL = { true: 1, false: 0, ja: 1, nej: 0, nein: 0, yes: 1, no: 0, sant: 1, falskt: 0, j: 1, n: 0 };

    /** Whether a text with the day first is a day that exists: 12/25/2024, with the month first, is none. @param {string} s */
    function isDmy(s) { const m = RE.dmy.exec(s); return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= new Date(Number(m[3]), Number(m[2]), 0).getDate(); }

    function isBlank(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }

    /**
     * Infer a type from sample values (strings from CSV, or typed values from Excel/JSON).
     * @param {any[]} values
     * @param {{decimal?: 'auto'|'comma'|'point'}} [options]
     * @returns {{type: string, decimal?: string, reason?: string}}
     */
    function detectType(values, options = {}) {
      let n = 0; let ints = 0; let nums = 0; let dates = 0; let datetimes = 0; let bools = 0; let leadingZero = 0; let big = 0;
      let commaDecimals = 0; let pointDecimals = 0;
      for (const raw of values) {
        if (isBlank(raw)) continue;
        n++;
        if (typeof raw === 'number') { if (Number.isInteger(raw)) ints++; else { nums++; pointDecimals++; } continue; }
        if (typeof raw === 'boolean') { bools++; continue; }
        if (raw instanceof Date) { if (raw.getHours() || raw.getMinutes() || raw.getSeconds()) datetimes++; else dates++; continue; }
        const s = String(raw).trim();
        if (RE.int.test(s) || RE.long.test(s)) { if (!Number.isSafeInteger(Number(s))) big++; if (RE.leadingZero.test(s) && s.replace(/^[+-]/, '').length > 1) leadingZero++; ints++; continue; }
        if (RE.sci.test(s)) { nums++; pointDecimals++; continue; }
        const comma = RE.numComma.test(s); const point = RE.numPoint.test(s);
        if (comma || point) {
          nums++;
          if (comma && /,\d+$/.test(s)) commaDecimals++;
          if (point && /\.\d+$/.test(s)) pointDecimals++;
          continue;
        }
        if (RE.isoDate.test(s) || isDmy(s)) { dates++; continue; }
        if (RE.isoDateTime.test(s)) { datetimes++; continue; }
        if (Object.prototype.hasOwnProperty.call(BOOL, s.toLowerCase())) { bools++; continue; }
        return { type: 'text' };
      }
      if (n === 0) return { type: 'text' };
      if (leadingZero > 0 && ints === n) return { type: 'text', reason: 'leading-zero' };
      // A whole number past 2^53 (a 64-bit id) is rounded as a number: the column stays text, every digit kept.
      if (big > 0 && ints === n) return { type: 'text', reason: 'big-integer' };
      if (ints === n) return { type: 'integer' };
      if (ints + nums === n) {
        const decimal = options.decimal && options.decimal !== 'auto' ? options.decimal : (commaDecimals >= pointDecimals ? 'comma' : 'point');
        return { type: 'number', decimal };
      }
      if (dates === n) return { type: 'date' };
      if (dates + datetimes === n) return { type: 'datetime' };
      if (bools === n) return { type: 'boolean' };
      return { type: 'text' };
    }

    const KEY_LIKE = /(^|[_\s-])(id|kod|code|nr|no|år|ar|year|rowid)$/i;
    /** The column to count or draw first: a number that is not a code, an id or a year by its name, else the first number. @template {{name: string, type: string}} T @param {T[]} columns @returns {T|null} */
    function valueColumn(columns) {
      const numbers = columns.filter((c) => c.type === 'number' || c.type === 'integer');
      return numbers.find((c) => !KEY_LIKE.test(c.name)) || numbers[0] || null;
    }
    /** @param {any} raw @param {'comma'|'point'} decimal @returns {number|null} */
    function parseNumber(raw, decimal = 'comma') {
      if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
      let s = String(raw).trim();
      if (!s) return null;
      // A number that only reads with the other decimal sign has it: 2.5 in a column of decimal commas is no 25.
      if (decimal === 'comma' ? !RE.numComma.test(s) && RE.numPoint.test(s) : !RE.numPoint.test(s) && RE.numComma.test(s)) decimal = decimal === 'comma' ? 'point' : 'comma';
      if (RE.sci.test(s)) s = s.replace(',', '.');
      else if (decimal === 'comma') s = s.replace(/[   .]/g, '').replace(',', '.');
      else s = s.replace(/[   ,]/g, '');
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }

    const pad = (x) => String(x).padStart(2, '0');
    function isoDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
    function isoDateTime(d) { return `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }

    /** @returns {string|null} ISO date */
    function parseDate(raw) {
      if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : isoDate(raw);
      const s = String(raw).trim();
      if (RE.isoDate.test(s)) return s;
      const m = isDmy(s) ? RE.dmy.exec(s) : null;
      if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
      if (RE.isoDateTime.test(s)) return s.slice(0, 10);
      return null;
    }
    /** The zone a point in time is written with: 'UTC' (Z or +00:00), an offset (+02:00), or '' without one. @param {any} raw */
    function zoneOf(raw) {
      if (typeof raw !== 'string') return '';
      const s = raw.trim(); if (!RE.isoDateTime.test(s)) return '';
      const m = /(?:Z|([+-]\d{2}):?(\d{2}))$/.exec(s.slice(11));
      return !m ? '' : !m[1] || (Number(m[1]) === 0 && m[2] === '00') ? 'UTC' : `${m[1]}:${m[2]}`;
    }
    /** The one zone a column's points in time stand in: UTC when every zone is, else the first offset; '' when none is written. @param {any[]} values */
    function zoneFor(values) {
      let zone = '';
      for (const v of values) { const z = zoneOf(v); if (z && z !== 'UTC') return z; if (z) zone = z; }
      return zone;
    }
    /** Minutes from UTC of a zone from zoneOf. @param {string} zone */
    const offset = (zone) => { const m = /^([+-])(\d{2}):(\d{2})$/.exec(zone); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0; };
    /** The same instant with the clock of another zone, as YYYY-MM-DD HH:MM:SS; null when the text is no such instant. @param {string} raw @param {string} zone */
    function inZone(raw, zone) {
      const own = zoneOf(raw); const m = own ? /^(\d{4})-(\d{2})-(\d{2}).(\d{2}):(\d{2})(?::(\d{2}))?/.exec(raw.trim()) : null;
      if (!m || Number(m[2]) > 12 || Number(m[3]) > 31) return null;
      if (own === zone) return null;
      return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]) + offset(zone) - offset(own), Number(m[6] || 0))).toISOString().slice(0, 19).replace('T', ' ');
    }
    /** @param {any} raw @param {string} [zone] the column's zone: a value written with another keeps its instant @returns {string|null} ISO date time */
    function parseDateTime(raw, zone) {
      if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : isoDateTime(raw);
      const s = String(raw).trim();
      const moved = zone ? inZone(s, zone) : null;
      if (moved) return moved;
      if (RE.isoDateTime.test(s)) { const core = s.replace('T', ' ').replace(/(Z|[+-]\d{2}:?\d{2})$/, ''); return core.length === 16 ? core + ':00' : core.slice(0, 19); }
      const d = parseDate(s);
      return d ? d + ' 00:00:00' : null;
    }

    /**
     * Convert a raw value to the storage representation for a type (null when blank or unparsable).
     * @param {any} raw @param {string} type @param {{decimal?: string, zone?: string}} [options] `zone`: the zone of a column's points in time (zoneFor)
     */
    function parseValue(raw, type, options = {}) {
      if (isBlank(raw)) return null;
      const decimal = /** @type {'comma'|'point'} */ (options.decimal === 'point' ? 'point' : 'comma');
      switch (type) {
        case 'integer': { const n = parseNumber(raw, decimal); return n === null ? null : Math.trunc(n); }
        case 'number': return parseNumber(raw, decimal);
        case 'date': return parseDate(raw);
        case 'datetime': return parseDateTime(raw, options.zone);
        case 'boolean': {
          if (typeof raw === 'boolean') return raw ? 1 : 0;
          if (typeof raw === 'number') return raw ? 1 : 0;
          const k = String(raw).trim().toLowerCase();
          return k === '1' ? 1 : k === '0' ? 0 : Object.prototype.hasOwnProperty.call(BOOL, k) ? BOOL[k] : null;
        }
        default:
          if (raw instanceof Date) return isoDateTime(raw);
          return typeof raw === 'string' ? raw : String(raw);
      }
    }

    /** Whether a value is kept as it is in a column of a type: a leading zero, a decimal or a word is not in a column of whole numbers. @param {any} raw @param {string} type */
    function fits(raw, type) {
      if (type === 'text' || isBlank(raw)) return true;
      const s = typeof raw === 'string' ? raw.trim() : '';
      switch (type) {
        case 'integer': return typeof raw === 'number' ? Number.isInteger(raw) : RE.int.test(s) ? !RE.leadingZero.test(s) : RE.long.test(s) && Number.isSafeInteger(Number(s));
        case 'number': return typeof raw === 'number' || RE.int.test(s) || RE.long.test(s) || RE.sci.test(s) || RE.numComma.test(s) || RE.numPoint.test(s);
        case 'date': return raw instanceof Date ? detectType([raw]).type === 'date' : RE.isoDate.test(s) || isDmy(s);
        case 'datetime': return raw instanceof Date || RE.isoDateTime.test(s) || RE.isoDate.test(s) || isDmy(s);
        case 'boolean': return typeof raw === 'boolean' || raw === 0 || raw === 1 || s === '0' || s === '1' || Object.prototype.hasOwnProperty.call(BOOL, s.toLowerCase());
        default: return true;
      }
    }
    /**
     * The type that keeps every value when some do not fit the one a column got from a sample: numbers for whole numbers with a
     * decimal among them, a point in time for days with one, else text.
     * @param {string} type @param {any[]} values @param {{decimal?: any}} [options] @returns {{type: string, decimal?: string}}
     */
    function widen(type, values, options = {}) {
      const found = detectType(values, options);
      const number = ['integer', 'number']; const time = ['date', 'datetime'];
      if (number.includes(type) && found.type === 'number') return found;
      if (type === 'number' && found.type === 'integer') return { type: 'number' };
      if (time.includes(type) && found.type === 'datetime') return found;
      return { type: 'text' };
    }

    function sqlType(type) {
      if (type === 'integer' || type === 'boolean') return 'INTEGER';
      if (type === 'number') return 'REAL';
      return 'TEXT';
    }

    /**
     * Infer a type for every column from a sample of rows.
     * @param {string[]} names
     * @param {any[][]} rows
     * @param {{decimal?: string, sample?: number}} [options]
     * @returns {Array<{name: string, type: string, decimal?: string, reason?: string}>}
     */
    function inferColumns(names, rows, options = {}) {
      const sampleSize = options.sample || 2000;
      const step = Math.max(1, Math.floor(rows.length / sampleSize));
      return names.map((name, c) => {
        const values = [];
        for (let r = 0; r < rows.length && values.length < sampleSize; r += step) values.push(rows[r][c]);
        const det = detectType(values, { decimal: /** @type {any} */ (options.decimal || 'auto') });
        return Object.assign({ name }, det);
      });
    }

    /** Whether a text is a whole number that a number cannot hold exactly (past 2^53): stored as a number it would be rounded. @param {any} raw */
    function tooBig(raw) { return typeof raw === 'string' && raw.length > 15 && RE.long.test(raw.trim()) && !Number.isSafeInteger(Number(raw)); }

    /** Make column names unique, non-empty and free of control characters. */
    function cleanColumnNames(names) {
      const seen = new Map();
      return names.map((raw, i) => {
        let name = String(raw === null || raw === undefined ? '' : raw).replace(/[\u0000-\u001f]/g, ' ').trim();
        if (!name) name = `kolumn_${i + 1}`;
        const key = name.toLowerCase();
        const count = seen.get(key) || 0;
        seen.set(key, count + 1);
        return count ? `${name}_${count + 1}` : name;
      });
    }

    return { TYPES, detectType, fits, widen, parseValue, valueColumn, parseNumber, parseDate, parseDateTime, zoneOf, zoneFor, sqlType, tooBig, inferColumns, cleanColumnNames, isBlank };
  });
})();
