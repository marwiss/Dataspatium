// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A measure as a person writes it (P-539): a number with a decimal comma or point, a sum of several with + - * / and parentheses, and a
 * length with its unit: `2400 mm`, `2,4 + 0,6`, `5400 mm / 3` or `(2400 + 600) mm`. A length without a unit is in metres; in a sum either
 * every part has its unit or none has, so that 2400 + 600 mm is not read as kilometres. A small parser, never run as code. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/measure-text', [], () => {
    const UNITS = { mm: 0.001, cm: 0.01, dm: 0.1, m: 1 };
    const MOST = 100;
    /** @param {any} text @param {boolean} units whether a length's units may stand in it @returns {number} NaN for what cannot be read */
    function read(text, units) {
      const s = String(text === null || text === undefined ? '' : text).replace(/[\s\u00a0\u202f]/g, '').replace(/\u2212/g, '-').replace(/\u00d7/g, '*').replace(/,/g, '.').toLowerCase();
      if (!s || s.length > MOST) return NaN;
      // A value with whether it carries a unit: two lengths are never multiplied, nor is anything divided by one.
      let p = 0; const none = { v: NaN, unit: false };
      const unitAt = (x) => {
        const m = units ? /^(mm|cm|dm|m)/.exec(s.slice(p)) : null;
        if (!m) return x;
        p += m[0].length;
        return x.unit ? none : { v: x.v * UNITS[m[0]], unit: true };
      };
      function one() {
        if (s[p] === '-' || s[p] === '+') { const minus = s[p++] === '-'; const x = one(); return minus ? { v: -x.v, unit: x.unit } : x; }
        if (s[p] === '(') { p++; const x = sum(); if (s[p] !== ')') return none; p++; return unitAt(x); }
        const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(p));
        if (!m) return none;
        p += m[0].length;
        return unitAt({ v: Number(m[0]), unit: false });
      }
      function product() {
        let a = one();
        while (s[p] === '*' || s[p] === '/') {
          const by = s[p++] === '/'; const b = one();
          if (b.unit && (by || a.unit)) return none;
          a = { v: by ? a.v / b.v : a.v * b.v, unit: a.unit || b.unit };
        }
        return a;
      }
      function sum() {
        let a = product();
        while (s[p] === '+' || s[p] === '-') { const minus = s[p++] === '-'; const b = product(); if (a.unit !== b.unit) return none; a = { v: minus ? a.v - b.v : a.v + b.v, unit: a.unit || b.unit }; }
        return a;
      }
      const out = sum();
      return p === s.length && Number.isFinite(out.v) ? Math.round(out.v * 1e9) / 1e9 : NaN;
    }
    /** A length in metres. @param {any} text */
    const metres = (text) => read(text, true);
    /** A number without a unit, such as an angle. @param {any} text */
    const number = (text) => read(text, false);
    /** A length that is written as more than a number, as its number in metres with a decimal comma; anything else as it stands. @param {any} text */
    function settled(text) {
      const s = String(text === null || text === undefined ? '' : text).trim();
      if (!s || /^[-+\u2212]?[\d\s\u00a0\u202f]*[.,]?\d*$/.test(s)) return s;
      const v = metres(s);
      return Number.isFinite(v) ? String(v).replace('.', D.require('ui/i18n').formatNumber(0.5).charAt(1)) : s;
    }
    /**
     * The number of a field's text or of a value that is a number already; NaN when it is empty or cannot be read.
     * @param {any} x @param {boolean} [length] false for an angle or a share, which has no unit
     */
    function valueOf(x, length = true) {
      if (typeof x === 'number') return x;
      const text = String(x === null || x === undefined ? '' : x).trim(); const plain = text ? Number(text.replace(',', '.')) : NaN;
      return Number.isFinite(plain) ? plain : read(text, length);
    }
    return { metres, number, settled, valueOf };
  });
})();
