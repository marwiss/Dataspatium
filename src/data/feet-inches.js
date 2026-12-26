// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Feet and inches as drawings write them (P-3062): a level or a length such as 10'-0", +9'-6 1/2" or −6", and a scale such as 1/4" = 1'-0".
 * Everything is told in metres. The kernel is standalone, since data/drawings-apart's runs in a worker with it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** A standalone function without outer references. */
  function dataspatiumFeet() {
    const FOOT = 0.3048; const INCH = 0.0254;
    /** The signs for feet and inches, typographic or not, as the plain ones, and a fraction written as one letter as two figures. @param {string} text */
    const plain = (text) => String(text || '').replace(/[′’‘´`ʹ]/g, "'").replace(/[″”“ʺ]|''/g, '"').replace(/[¼½¾⅛⅜⅝⅞]/g, (c) => ' ' + { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }[c]);
    /** A part of an inch: a half, a quarter … a sixty-fourth; else none. */
    const part = (a, b) => (a === undefined ? 0 : [2, 4, 8, 16, 32, 64].includes(Number(b)) && Number(a) < Number(b) ? Number(a) / Number(b) : NaN);
    const MARK = /(^|[\s(:=])([+±]|[-−–](?=\s?\d))?\s?(?:(\d{1,4})\s?'(?:\s?[-–]?\s?(?:(\d{1,2})(?:[\s-]+(\d{1,2})\/(\d{1,2}))?|(\d{1,2})\/(\d{1,2}))\s?(?:"|(?=[\s),;]|$)))?|(\d{1,3})(?:[\s-]+(\d{1,2})\/(\d{1,2}))?\s?")(?=$|[\s),;])/;
    /**
     * The first height or length in feet and inches in a text. @param {string} text
     * @returns {{z: number, signed: boolean, rest: string}|null} z: metres; rest: the text without it. Feet alone (12') or inches alone (6") only with a sign, since they are else minutes, sizes and repeats
     */
    function mark(text) {
      const s = plain(text); const m = MARK.exec(s); if (!m || /=/.test(s)) return null; const signed = !!m[2]; const whole = m[3] !== undefined && (m[4] !== undefined || m[7] !== undefined); if (!whole && !signed) return null;
      const inches = m[3] === undefined ? Number(m[9]) + part(m[10], m[11]) : Number(m[4] || 0) + (m[7] !== undefined ? part(m[7], m[8]) : part(m[5], m[6])); if (!Number.isFinite(inches) || (m[3] !== undefined && inches >= 12)) return null;
      const z = (/[-−–]/.test(m[2] || '') ? -1 : 1) * (Number(m[3] || 0) * FOOT + inches * INCH); return { z: Math.round(z * 1e5) / 1e5 + 0, signed, rest: s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length) };
    }
    /** The scales in a text, each with where it stands in it: 1/4" = 1'-0" is 48, 1" = 20' is 240. @param {string} text as `plain` gives it @returns {Array<{n: number, at: number, end: number}>} */
    function scales(text) {
      return Array.from(plain(text).matchAll(/(?<![\d/.])(?:(\d{1,2})(?:[\s-]+(\d{1,2})\/(\d{1,2}))?|(\d{1,2})\/(\d{1,2}))\s?"\s?=\s?(\d{1,4})\s?'(?:\s?[-–]?\s?0\s?"?)?(?!\d)/g)).map((m) => { const inches = m[1] !== undefined ? Number(m[1]) + part(m[2], m[3]) : part(m[4], m[5]); return { n: Math.round(12 * Number(m[6]) / inches * 1000) / 1000, at: m.index || 0, end: (m.index || 0) + m[0].length }; }).filter((x) => x.n >= 1 && Number.isFinite(x.n));
    }
    return { plain, mark, scales };
  }

  D.define('data/feet-inches', [], () => Object.assign(dataspatiumFeet(), { kernel: dataspatiumFeet }));
})();
