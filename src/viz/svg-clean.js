// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An SVG picture made safe to put in the page while a PDF is drawn from it (P-1086): a chart's texts come from data, and a stored or
 * received drawing may hold anything. What could run (scripts, event attributes, animations that set attributes, foreignObject and
 * everything that is not SVG) and what could fetch (addresses outside the picture, in attributes, styles and pictures within it) is
 * left out; shapes, texts, styles, references within the picture and pictures held as data stay as they are. A picture that is written
 * into an HTML page (P-1132) also gives up what an HTML reader would take for something else than XML does (`inline`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/svg-clean', ['platform/text'], (text) => {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const GONE = new Set(['script', 'foreignobject', 'handler', 'listener', 'set', 'discard', 'mpath', 'audio', 'video', 'canvas', 'iframe', 'object', 'embed']);
    const PICTURE = /^data:image\/(?:png|jpe?g|gif|webp|bmp)[;,]/i;
    const SVG_PICTURE = /^data:image\/svg\+xml((?:;[^,;]*)*),([\s\S]*)$/i;
    /** Attributes of nothing but numbers and letters, never read as CSS; the longest ones of a drawing. */
    const PLAIN = new Set(['d', 'points', 'transform', 'x', 'y', 'width', 'height']);
    const MAX_DEPTH = 3;

    /** CSS with its escapes read, so that an address cannot hide behind them; a CR LF after one is a single space, as CSS has it. @param {string} css */
    const readCss = (css) => css
      .replace(/\\(?:([0-9a-f]{1,6})(?:\r\n|\s)?|([\s\S]))/gi, (_m, hex, ch) => (hex ? (parseInt(hex, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(hex, 16)) : '') : ch));
    /**
     * Whether CSS (a sheet, a style or one value) names anything outside the picture. It is read both with its comments and without
     * them: what looks like a comment may stand in a string and have an address after it. @param {string} css
     */
    function reachesOut(css) {
      return names(css) || (css.includes('/*') && names(css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '')));
    }
    /** @param {string} css */
    function names(css) {
      if (!/url|image|src|@|\\/i.test(css)) return false;
      const s = readCss(css);
      if (/@import|image-set\s*\(|(?:^|[^\w-])(?:src|image)\s*\(/i.test(s)) return true;
      const here = String(location.href).split('#')[0] + '#';
      return Array.from(s.matchAll(/url\(\s*["']?\s*([^"')]*)/gi)).some(([, to]) => !(to.startsWith('#') || to.startsWith(here) || /^data:(?:image|font|application\/(?:x-)?font)/i.test(to)));
    }
    /** An SVG picture held as data within the picture, cleaned the same way, or null. @param {string} address @param {number} depth */
    function innerPicture(address, depth) {
      const m = SVG_PICTURE.exec(address);
      if (!m || depth >= MAX_DEPTH) return null;
      try {
        const raw = /;base64/i.test(m[1]) ? new TextDecoder().decode(Uint8Array.from(atob(m[2].replace(/\s/g, '')), (c) => c.charCodeAt(0))) : decodeURIComponent(m[2]);
        const el = clean(raw, depth + 1);
        return el && 'data:image/svg+xml;base64,' + text.base64Of(new TextEncoder().encode(new XMLSerializer().serializeToString(el)));
      } catch (_e) { return null; }
    }
    /**
     * The picture as an element of a document of its own, where nothing has run or been fetched; null when the text is no SVG.
     * @param {string} svgText @param {number} [depth] @returns {Element|null}
     */
    function clean(svgText, depth = 0) {
      const root = rootOf(svgText);
      if (root) for (const el of [root].concat(Array.from(root.querySelectorAll('*')))) tend(el, depth);
      return root;
    }
    /** clean, in turns. @param {string} svgText @param {{due: () => boolean, rest: () => Promise<void>}} pace platform/turns.pace() @returns {Promise<Element|null>} */
    async function cleanIn(svgText, pace) {
      const root = rootOf(svgText);
      if (root) { let n = 0; for (const el of [root].concat(Array.from(root.querySelectorAll('*')))) { if (n++ % 100 === 0 && pace.due()) await pace.rest(); tend(el, 0); } if (pace.due()) await pace.rest(); }
      return root;
    }
    /** The text's picture as it came, or null. @param {string} svgText @returns {Element|null} */
    function rootOf(svgText) {
      const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml'); const root = doc.documentElement;
      if (!root || root.namespaceURI !== SVG_NS || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
      return root;
    }
    /** One element made safe, or taken away. @param {Element} el @param {number} depth */
    function tend(el, depth) {
      const name = el.localName.toLowerCase();
      if (el.namespaceURI !== SVG_NS || GONE.has(name) || name.startsWith('animate') || (name === 'style' && reachesOut(el.textContent || ''))) { el.remove(); return; }
      for (const a of Array.from(el.attributes)) {
        const local = a.localName.toLowerCase(); const value = a.value.trim();
        if (PLAIN.has(local)) continue;
        if (local.startsWith('on') || a.name.toLowerCase() === 'xml:base') el.removeAttributeNode(a);
        else if (local === 'href' || local === 'src') {
          const picture = name === 'image' || name === 'feimage';
          // A link's address fetches nothing until it is followed, which the PDF's reader does.
          if (value.startsWith('#') || (picture && PICTURE.test(value)) || (name === 'a' && /^(?:https?|mailto):/i.test(value))) continue;
          const inner = picture ? innerPicture(value, depth) : null;
          if (inner) a.value = inner; else el.removeAttributeNode(a);
        } else if (!/^(?:id|class|data-|aria-)/.test(local) && a.namespaceURI !== 'http://www.w3.org/2000/xmlns/' && reachesOut(value)) el.removeAttributeNode(a);
      }
    }
    /** What a picture is made of. In a page every other name goes: HTML ends the picture at a <p> or a <meta>, whatever XML calls them. */
    const SHAPES = new Set(['svg', 'g', 'defs', 'symbol', 'use', 'a', 'switch', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath', 'image', 'marker', 'pattern', 'clipPath', 'mask',
      'linearGradient', 'radialGradient', 'stop', 'filter', 'style', 'title', 'desc']);
    /**
     * The picture as text to write into an HTML page, which reads it otherwise than XML does: comments and processing instructions, that
     * HTML ends elsewhere, go, a title and a description hold words only, and only SVG's own elements stay. '' when the text is no SVG.
     * @param {string} svgText @returns {string}
     */
    function inline(svgText) {
      const root = clean(svgText);
      if (!root || root.prefix) return '';
      const walk = (/** @type {Element} */ el) => {
        if (el.localName === 'title' || el.localName === 'desc' || el.localName === 'style') { el.textContent = el.textContent; return; }
        for (const n of Array.from(el.childNodes)) {
          if (n.nodeType === 4) el.replaceChild(el.ownerDocument.createTextNode(n.nodeValue || ''), n);
          else if (n.nodeType === 1) { const c = /** @type {Element} */ (n); if (c.prefix || !(SHAPES.has(c.localName) || /^fe[A-Z][A-Za-z]+$/.test(c.localName))) c.remove(); else walk(c); }
          else if (n.nodeType !== 3) n.remove();
        }
      };
      walk(root);
      return new XMLSerializer().serializeToString(root);
    }
    /** The picture as an element of this page, or null. @param {string} svgText @returns {any} */
    function element(svgText) {
      const root = clean(svgText);
      return root && document.importNode(root, true);
    }
    return { clean, cleanIn, inline, element, reachesOut };
  });
})();
