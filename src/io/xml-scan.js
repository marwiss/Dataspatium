// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * XML read in slices (PLAN 12 c), for files too large for DOMParser to read at once without holding the page: OpenStreetMap
 * extracts and CityGML models. `scan` goes through the text tag by tag and calls `open(name, attrs, empty)`, `close(name)` and
 * `text(value)` (CDATA as text), with the entities decoded; comments, processing instructions and the doctype are passed over.
 * `tree` builds light elements of it ({name, prefix, local, ns, attrs, kids, text, parent}) with the namespaces resolved. Every
 * SLICE_MS the scan waits for a macrotask so that the page is never held long. Not a validating parser: it reads well-formed
 * XML, and throws an error with the place where a tag does not close.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/xml-scan', [], () => {
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    /** A text with its entities decoded. @param {string} s */
    function decode(s) {
      if (s.indexOf('&') < 0) return s;
      return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e]));
    }
    const TAG = /<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
    const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    /** The attributes of a tag's text, decoded. */
    function attrsOf(s) {
      /** @type {Record<string, string>} */ const out = {};
      if (!s) return out;
      ATTR.lastIndex = 0;
      for (let m = ATTR.exec(s); m; m = ATTR.exec(s)) out[m[1]] = decode(m[2] !== undefined ? m[2] : m[3]);
      return out;
    }
    /** An error at a place in the text: its line. */
    const failAt = (text, at, what) => { const line = text.slice(0, at).split('\n').length; const err = new Error(`XML: ${what} (line ${line})`); /** @type {any} */ (err).line = line; return err; };

    /**
     * Go through an XML text tag by tag.
     * @param {string} text
     * @param {{open?: (name: string, attrs: Record<string, string>, empty: boolean) => void, close?: (name: string) => void, text?: (value: string) => void}} on
     */
    async function scan(text, on) {
      const s = String(text || '');
      let i = s.charCodeAt(0) === 0xfeff ? 1 : 0;
      let since = performance.now(); let n = 0; let depth = 0;
      while (i < s.length) {
        if (++n % 1024 === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        const lt = s.indexOf('<', i);
        const end = lt < 0 ? s.length : lt;
        if (end > i && on.text && depth > 0) { const v = s.slice(i, end); if (v.trim()) on.text(decode(v)); }
        if (lt < 0) break;
        const c = s.charCodeAt(lt + 1);
        if (c === 33 /* ! */) {
          if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); if (e < 0) throw failAt(s, lt, 'comment'); i = e + 3; continue; }
          if (s.startsWith('<![CDATA[', lt)) { const e = s.indexOf(']]>', lt + 9); if (e < 0) throw failAt(s, lt, 'CDATA'); if (on.text) on.text(s.slice(lt + 9, e)); i = e + 3; continue; }
          const bracket = s.indexOf('[', lt); const gt = s.indexOf('>', lt);
          if (gt < 0) throw failAt(s, lt, 'doctype');
          if (bracket >= 0 && bracket < gt) {
            const close = /\]\s*>/g; close.lastIndex = bracket;
            const e = close.exec(s);
            i = e ? close.lastIndex : gt + 1;
          } else i = gt + 1;
          continue;
        }
        if (c === 63 /* ? */) { const e = s.indexOf('?>', lt + 2); if (e < 0) throw failAt(s, lt, 'instruction'); i = e + 2; continue; }
        if (c === 47 /* / */) {
          const gt = s.indexOf('>', lt + 2);
          if (gt < 0) throw failAt(s, lt, 'end tag');
          depth -= 1;
          if (on.close) on.close(s.slice(lt + 2, gt).trim());
          i = gt + 1;
          continue;
        }
        TAG.lastIndex = lt;
        const m = TAG.exec(s);
        if (!m) throw failAt(s, lt, 'tag');
        const empty = m[3] === '/';
        if (on.open) on.open(m[1], attrsOf(m[2]), empty);
        if (empty) { if (on.close) on.close(m[1]); } else depth += 1;
        i = TAG.lastIndex;
      }
      if (depth !== 0) throw failAt(s, s.length, 'unclosed elements');
    }

    /**
     * @typedef {{name: string, prefix: string, local: string, ns: string, attrs: Record<string, string>, kids: XEl[], text: string, parent: XEl|null}} XEl
     */
    /**
     * The text as light elements with their namespaces: the root element.
     * @param {string} text @returns {Promise<XEl>}
     */
    async function tree(text) {
      /** @type {XEl|null} */ let root = null;
      /** @type {XEl[]} */ const stack = [];
      /** @type {Array<Record<string, string>>} */ const scopes = [{ xml: 'http://www.w3.org/XML/1998/namespace' }];
      await scan(text, {
        open(name, attrs) {
          const outer = scopes[scopes.length - 1];
          let scope = outer;
          for (const k in attrs) {
            if (k === 'xmlns' || k.startsWith('xmlns:')) { if (scope === outer) scope = Object.assign({}, outer); scope[k === 'xmlns' ? '' : k.slice(6)] = attrs[k]; }
          }
          scopes.push(scope);
          const colon = name.indexOf(':');
          const prefix = colon < 0 ? '' : name.slice(0, colon);
          const parent = stack.length ? stack[stack.length - 1] : null;
          /** @type {XEl} */ const el = { name, prefix, local: colon < 0 ? name : name.slice(colon + 1), ns: scope[prefix] || '', attrs, kids: [], text: '', parent };
          if (parent) parent.kids.push(el); else if (!root) root = el;
          stack.push(el);
        },
        close() { stack.pop(); scopes.pop(); },
        text(v) { const el = stack[stack.length - 1]; if (el) el.text += v; },
      });
      if (!root) throw new Error('XML: no root element');
      return root;
    }
    /** The value of an attribute by its local name (any prefix), or null. @param {XEl} el @param {string} local */
    function attr(el, local) {
      if (el.attrs[local] !== undefined) return el.attrs[local];
      for (const k in el.attrs) if (k.endsWith(':' + local)) return el.attrs[k];
      return null;
    }

    return { scan, tree, attr, decode, SLICE_MS };
  });
})();
