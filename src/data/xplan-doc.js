// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan in XPlanGML as the text it is, with where every element stands (P-2792): an edit is a splice of that text, so what the app
 * does not touch or does not know stays byte for byte, with its order, its line ends, its comments and its prefixes. Nothing is parsed
 * into objects and written again. `scan` makes the tree, `objects` the plan's own objects, `splice` a new text with the splices that
 * take it back, and `decode`/`encode` go between the file's bytes and the text and refuse what they cannot give back unchanged.
 *
 * It reads well-formed XML without a document type. A file with one is refused, as the reader does (io/importers/gml). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-doc', [], () => {
    /**
     * @typedef {{name: string, local: string, attrs: Record<string, string>, start: number, open: number, close: number, end: number,
     *   children: XNode[], parent: XNode|null, bare: boolean}} XNode
     * start and end: the element whole; open and close: what is between its tags; bare: it is written <a/>
     * @typedef {{at: number, del: string, ins: string}} Splice
     */
    /** Elements in a file at most, so that no file made to do it can fill the memory. */
    const MOST = 2000000;
    const localOf = (/** @type {string} */ name) => name.slice(name.indexOf(':') + 1);
    const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
    /** Text as it is meant: the five named entities and numbers. @param {string} s */
    const unescape = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, cdata, e) => {
      if (cdata !== undefined) return cdata;
      if (!e) return '';
      if (e[0] !== '#') return NAMED[/** @type {'lt'} */ (e)] === undefined ? all : NAMED[/** @type {'lt'} */ (e)];
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
    });
    /** Text for the file; characters XML 1.0 has no place for are left out. @param {any} v */
    const escape = (v) => String(v).replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\ud800-\udfff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    /** A tree made ahead for the next `scan` of the same text. @type {{text: string, root: XNode}|null} */
    let ahead = null;
    /** The element tree of a text. @param {string} text @returns {XNode} */
    function scan(text) { const had = ahead; ahead = null; if (had && had.text === text) return had.root; const steps = scanning(text, Infinity); return /** @type {XNode} */ (steps.next().value); }
    /** Make the tree of a large text in turns, so that the page is not held; the next `scan` of the text takes it. @param {string} text */
    async function prepare(text) {
      const steps = scanning(text, 4000); let since = performance.now();
      for (let s = steps.next(); ; s = steps.next()) { if (s.done) { ahead = { text, root: /** @type {XNode} */ (s.value) }; return; } if (performance.now() - since > 25) { await new Promise((r) => { setTimeout(r, 0); }); since = performance.now(); } }
    }
    /** The tree, with a stop after every `turn` elements. @param {string} text @param {number} turn @returns {Generator<void, XNode>} */
    function* scanning(text, turn) {
      const fail = () => { throw new Error(D.t('xplan.err.xml')); };
      /** @type {XNode|null} */ let root = null; /** @type {XNode[]} */ const stack = []; let count = 0;
      const tag = /<(?:!--[\s\S]*?-->|!\[CDATA\[[\s\S]*?\]\]>|\?[\s\S]*?\?>|(!DOCTYPE)|(\/)?([^\s<>\/!?=]+)((?:\s+[^\s=<>\/]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/)?>)/g;
      let m; let last = 0;
      while ((m = tag.exec(text))) {
        // A sharp bracket that starts nothing is no well-formed file.
        const between = text.indexOf('<', last); if (between !== m.index) fail();
        last = tag.lastIndex;
        if (m[1]) throw new Error(D.t('xplan.err.doctype'));
        if (!m[3]) continue;
        const top = stack[stack.length - 1] || null;
        if (m[2]) { if (!top || top.name !== m[3] || m[4] || m[5]) fail(); const n = /** @type {XNode} */ (stack.pop()); n.close = m.index; n.end = last; continue; }
        if (++count > MOST) throw new Error(D.t('xplan.err.many')); if (count % turn === 0) yield;
        /** @type {Record<string, string>} */ const attrs = {};
        for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescape(a[2] === undefined ? a[3] : a[2]);
        const node = { name: m[3], local: localOf(m[3]), attrs, start: m.index, open: last, close: last, end: last, children: [], parent: top, bare: !!m[5] };
        if (top) top.children.push(node); else if (root) fail(); else root = node;
        if (!m[5]) stack.push(node);
      }
      if (!root || stack.length || text.indexOf('<', last) >= 0) fail();
      return /** @type {XNode} */ (root);
    }
    /** What an element says when it holds only text. @param {string} text @param {XNode} n */
    const textOf = (text, n) => unescape(text.slice(n.open, n.close)).trim();
    const child = (/** @type {XNode|null} */ n, /** @type {string} */ local) => (n ? n.children.find((c) => c.local === local) || null : null);
    const idOf = (/** @type {XNode} */ n) => n.attrs['gml:id'] || '';
    /** The objects of a file: what stands in a featureMember (or the members of WFS 2.0 and GML's lists). @param {XNode} root @returns {XNode[]} */
    function objects(root) {
      const out = []; for (const m of root.children) if (/^(featureMembers?|member|additionalObjects)$/.test(m.local)) for (const c of m.children) { if (/^(FeatureCollection|SimpleFeatureCollection)$/.test(c.local)) out.push(...objects(c)); else out.push(c); }
      return out;
    }
    /** The version of the standard a file is written in, by the namespace its root declares: '6.0', or ''. @param {XNode} root */
    function versionOf(root) { for (const [k, v] of Object.entries(root.attrs)) { const m = /^xmlns/.test(k) ? /^http:\/\/www\.xplanung\.de\/xplangml\/(\d+)\/(\d+)\/?$/.exec(v) : null; if (m) return m[1] + '.' + m[2]; } return ''; }
    /** The prefix, with its colon, that a namespace has in a file ('' for the default one), null when it is not declared at the root. @param {XNode} root @param {RegExp} ns */
    function prefixOf(root, ns) { for (const [k, v] of Object.entries(root.attrs)) if (/^xmlns(:|$)/.test(k) && ns.test(v)) return k === 'xmlns' ? '' : k.slice(6) + ':'; return null; }
    /** Every element of a tree, in the file's order. @param {XNode} n @returns {Generator<XNode>} */
    function* all(n) { yield n; for (const c of n.children) yield* all(c); }

    /**
     * A text with splices made: they may come in any order but not overlap. `back` are the splices that make the old text of the new one.
     * @param {string} text @param {Splice[]} splices @returns {{text: string, back: Splice[]}}
     */
    function splice(text, splices) {
      const list = splices.map((s, i) => ({ s, i })).sort((a, b) => a.s.at - b.s.at || a.i - b.i).map((x) => x.s); const out = []; const back = []; let at = 0; let shift = 0;
      for (const s of list) {
        if (s.at < at || text.slice(s.at, s.at + s.del.length) !== s.del) throw new Error(D.t('xplan.err.moved'));
        out.push(text.slice(at, s.at), s.ins); back.push({ at: s.at + shift, del: s.ins, ins: s.del }); shift += s.ins.length - s.del.length; at = s.at + s.del.length;
      }
      return { text: out.join('') + text.slice(at), back };
    }
    /** The white space an element stands after on its own line, with the line's end; '' when others stand on the line. @param {string} text @param {number} at */
    function indentAt(text, at) { const m = /(?:\r\n|\n|\r)[\t ]*$/.exec(text.slice(Math.max(0, at - 400), at)); return m ? m[0] : ''; }

    const LATIN = /^(iso-8859-1|latin1|us-ascii|ascii)$/i;
    /**
     * A file's bytes as text, with what is needed to write them again. Refused when the text does not give the same bytes back (an
     * encoding the app does not write, broken characters): such a plan can be shown and handed on as it is, but not edited.
     * @param {Uint8Array} bytes @returns {{text: string, encoding: string}}
     */
    function decode(bytes) {
      const head = Array.from(bytes.subarray(0, 200), (b) => String.fromCharCode(b)).join(''); const said = (/^(?:\u00ef\u00bb\u00bf)?<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/.exec(head) || ['', 'utf-8'])[1];
      const encoding = LATIN.test(said) ? 'latin1' : /^utf-?8$/i.test(said) ? 'utf-8' : ''; if (!encoding) throw new Error(D.t('xplan.err.encoding', { name: said }));
      let text = '';
      if (encoding === 'utf-8') text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
      else for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const again = encode(text, encoding); if (again.length !== bytes.length || again.some((b, i) => b !== bytes[i])) throw new Error(D.t('xplan.err.encoding', { name: said }));
      return { text, encoding };
    }
    /** @param {string} text @param {string} encoding @returns {Uint8Array} */
    function encode(text, encoding) {
      if (encoding !== 'latin1') return new TextEncoder().encode(text);
      const safe = /[^\u0000-\u00ff]/.test(text) ? Array.from(text, (c) => (/** @type {number} */ (c.codePointAt(0)) > 255 ? `&#${c.codePointAt(0)};` : c)).join('') : text;
      const out = new Uint8Array(safe.length); for (let i = 0; i < safe.length; i++) out[i] = safe.charCodeAt(i); return out;
    }
    return { scan, prepare, objects, all, child, textOf, idOf, versionOf, prefixOf, splice, indentAt, escape, unescape, decode, encode };
  });
})();
