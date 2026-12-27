// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Small text helpers shared by builders and viewers, so that every module that writes markup escapes the same way, and
 * draws pictures from the same kind of address.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/text', [], () => {
    const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
    /**
     * Escapes &, <, > and " so that any value can sit in an HTML or XML text node or a double-quoted attribute.
     * null and undefined become ''.
     * @param {any} v @returns {string}
     */
    function escapeHtml(v) { return String(v === null || v === undefined ? '' : v).replace(/[&<>"]/g, (c) => MAP[c]); }

    /**
     * The address of a picture that comes from a file, a worker or storage (a notebook's output, a chart's thumbnail), for
     * an img src, an SVG image or a CSS url(): only a data:image/ address is kept, so that drawing it never fetches. Anything
     * else (a web address, a relative path, a blob: the app did not make) gives '' and a line in the console. Code that makes
     * a blob: address itself sets it directly and never passes it here.
     * @param {any} value @returns {string}
     */
    function imageSource(value) {
      if (typeof value === 'string' && /^data:image\//i.test(value)) return value;
      if (value) console.warn('[images] left out a picture whose address is not data:image/: ' + String(value).slice(0, 80));
      return '';
    }
    /**
     * Bytes as base64, in pieces so that a large picture does not overflow the call stack. @param {Uint8Array|ArrayBuffer} data
     * @returns {string}
     */
    function base64Of(data) {
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      if (typeof (/** @type {any} */ (bytes)).toBase64 === 'function') return /** @type {any} */ (bytes).toBase64();
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
      return btoa(s);
    }
    /** A text of at most `most` characters: whole, else cut between two words with … (in a word only when that word alone is too long). @param {any} v @param {number} most */
    function atWord(v, most) {
      const s = String(v === null || v === undefined ? '' : v).trim(); if (s.length <= most) return s;
      const cut = s.slice(0, most); const at = cut.lastIndexOf(' '); return (at > 0 ? cut.slice(0, at).replace(/[\s,;:(]+$/, '') : cut.slice(0, most - 1)) + '…';
    }
    /**
     * A text whose Markdown marks are the characters themselves, also a heading's, a list's or a quote's at its start. Its white space
     * is left as it is. @param {string} s @returns {string}
     */
    const markdownMarks = (s) => s.replace(/[\\`*_[\]|]/g, '\\$&').replace(/^(\s*)([#>+-])/, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s)/, '$1\\$2');
    /**
     * A value as literal text on one line of a Markdown text: NUL dropped, white space and line breaks as one space, and its marks escaped,
     * so that data never becomes markup. @param {any} v @returns {string}
     */
    const markdownLine = (v) => (v === null || v === undefined ? '' : markdownMarks(String(v).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim()));
    /** A value as literal text in a Markdown text whose paragraphs are kept; its other line breaks are spaces. @param {any} v @returns {string} */
    const markdownText = (v) => (v === null || v === undefined ? '' : String(v).replace(/\u0000/g, '').split(/\r?\n[^\S\n]*\r?\n/).map((p) => markdownMarks(p.replace(/[\r\n\v\f\u2028\u2029]+/g, ' '))).join('\n\n'));
    return { escapeHtml, imageSource, base64Of, atWord, markdownMarks, markdownLine, markdownText };
  });
})();
