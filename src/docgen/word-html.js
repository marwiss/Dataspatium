// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Word file's text as HTML that looks as it does in Word (P-1259, P-1117): headings, bold and italics, lists, tables, footnotes, links
 * and pictures with their alternative text, with the bookmarks kept so that a map can point at the text (docgen/plan-web). The file is
 * read as data in a detached document: nothing in it runs or is fetched, every text is escaped, a link is followed only to http, https or
 * mail, a picture is taken only from the file itself (PNG, JPEG, GIF and WebP told by their first bytes, without what the camera wrote,
 * and SVG cleaned), and hidden and deleted text, comments and the file's own facts (who wrote it) stay behind.
 *
 * `read(bytes)` gives the document's parts in order, a heading and what is under it or a bookmark's text: {level, title, names, blocks}.
 * `html(part, to)` writes one. What could not be shown (a drawing in EMF, a chart, SmartArt) is counted in `skipped`, and pictures
 * without alternative text in `pictures`, so that the person can mend them in Word.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/word-html', ['platform/storage/zip', 'platform/text', 'data/exif', 'viz/svg-clean'], (zip, text, exif, svgClean) => {
    const esc = text.escapeHtml;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const clean = (s) => str(s).replace(/\s+/g, ' ').trim();
    const MAX_XML = 64 * 1024 * 1024; const MAX_PICTURE = 32 * 1024 * 1024; const MAX_DEPTH = 60; const MAX_SPAN = 200;
    /** Pictures by their first bytes; the name's ending is never believed. */
    const PICTURES = [['png', 'image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], ['jpg', 'image/jpeg', [0xff, 0xd8, 0xff]], ['gif', 'image/gif', [0x47, 0x49, 0x46, 0x38]], ['webp', 'image/webp', [0x52, 0x49, 0x46, 0x46]]];
    /** What never shows: deleted and moved text, field codes, comments. */
    const GONE = new Set(['del', 'moveFrom', 'delText', 'delInstrText', 'commentRangeStart', 'commentRangeEnd', 'commentReference', 'annotationRef', 'proofErr', 'lastRenderedPageBreak', 'rPr', 'pPr', 'sectPr', 'tblPr', 'tblGrid', 'trPr', 'tcPr', 'sdtPr', 'sdtEndPr']);

    // ---- XML ------------------------------------------------------------------------------------------------------
    const kids = (/** @type {any} */ el, name) => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
    const kid = (/** @type {any} */ el, name) => kids(el, name)[0] || null;
    /** An attribute by its local name, whatever the prefix. */
    const attr = (/** @type {any} */ el, name) => { if (!el) return ''; for (const a of Array.from(el.attributes)) if (/** @type {any} */ (a).localName === name) return /** @type {any} */ (a).value; return ''; };
    const val = (el, name) => attr(kid(el, name), 'val');
    /** A Word on/off property: there and not switched off. */
    const on = (el, name) => { const k = kid(el, name); return !!k && !/^(0|false|off|none)$/i.test(attr(k, 'val')); };
    const find = (/** @type {any} */ el, name) => Array.from(el.getElementsByTagName('*')).filter((c) => /** @type {any} */ (c).localName === name);
    function parse(bytes) {
      if (!bytes) return null;
      if (bytes.byteLength > MAX_XML) throw new Error(D.t('import.err.docx'));
      const s = new TextDecoder('utf-8').decode(bytes);
      // A Word file has no document type, and entities could expand without end.
      if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error(D.t('plan.delivery.err.doctype'));
      const doc = new DOMParser().parseFromString(s, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error(D.t('plan.delivery.err.xml'));
      return doc.documentElement;
    }

    // ---- the file's styles, lists and relations ----------------------------------------------------------------------
    /** Heading level (1–6), list and whether it is the table of contents, per paragraph style. */
    function stylesOf(root) {
      const own = new Map();
      for (const s of kids(root, 'style')) {
        const type = attr(s, 'type'); if (type && type !== 'paragraph') continue;
        const name = val(s, 'name').toLowerCase(); const pPr = kid(s, 'pPr'); const outline = val(pPr, 'outlineLvl'); const num = kid(pPr, 'numPr');
        const m = /^(?:heading|rubrik|overskrift|otsikko|fyrirsögn)\s*(\d)/.exec(name);
        own.set(attr(s, 'styleId'), { based: val(s, 'basedOn'), level: outline !== '' && Number(outline) < 9 ? Number(outline) + 1 : m ? Number(m[1]) : /^(title|titel|rubrik)$/.test(name) ? 1 : 0,
          body: outline !== '' && Number(outline) >= 9, num: num ? { id: val(num, 'numId'), level: val(num, 'ilvl') } : null, toc: /^(toc |innehåll|table of)/.test(name) });
      }
      const of = (id, depth = 0) => {
        const s = own.get(id);
        if (!s) { const m = /^(?:heading|rubrik|overskrift|otsikko)\s*(\d)?$/i.exec(id || ''); return { level: m ? Number(m[1]) || 1 : 0, num: null, toc: /^(toc|innehll|innehåll)\d/i.test(id || '') }; }
        const up = s.based && depth < 20 ? of(s.based, depth + 1) : { level: 0, num: null, toc: false };
        return { level: s.body ? 0 : s.level || up.level, num: s.num ? { id: s.num.id || (up.num && up.num.id) || '', level: s.num.level || (up.num && up.num.level) || '' } : up.num, toc: s.toc || up.toc };
      };
      return of;
    }
    /** Whether a style hides its text, by the styles it stands on: true, false or null when none says (P-1704). */
    function hidesOf(root) {
      const own = new Map(kids(root, 'style').map((s) => [attr(s, 'styleId'), { hides: kid(kid(s, 'rPr'), 'vanish') ? on(kid(s, 'rPr'), 'vanish') : null, based: val(s, 'basedOn') }]));
      return (id) => { for (let at = id, n = 0; own.has(at) && n < 20; at = /** @type {any} */ (own.get(at)).based, n++) { const x = /** @type {any} */ (own.get(at)); if (x.hides !== null) return x.hides; } return null; };
    }
    /** The levels of each list: {ordered, format, text, start} by the list's id. */
    function listsOf(root) {
      const kinds = new Map(); const out = new Map();
      // Word counts no further than this, and a number without end would never be written.
      const first = (v) => Math.max(0, Math.min(32767, Math.floor(Number(v)) || 0));
      const levelOf = (l) => ({ format: val(l, 'numFmt') || 'decimal', text: val(l, 'lvlText'), start: first(val(l, 'start') || 1) });
      for (const a of kids(root, 'abstractNum')) kinds.set(attr(a, 'abstractNumId'), kids(a, 'lvl').reduce((all, l) => { all[Number(attr(l, 'ilvl')) || 0] = levelOf(l); return all; }, []));
      for (const n of kids(root, 'num')) {
        const levels = (kinds.get(val(n, 'abstractNumId')) || []).slice();
        for (const o of kids(n, 'lvlOverride')) { const i = Number(attr(o, 'ilvl')) || 0; const l = kid(o, 'lvl'); const start = val(o, 'startOverride'); levels[i] = Object.assign({}, levels[i], l ? levelOf(l) : {}, start !== '' ? { start: first(start) } : {}); }
        out.set(attr(n, 'numId'), { levels, shared: val(n, 'abstractNumId') });
      }
      return out;
    }
    const letters = (n) => { let s = ''; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(97 + ((x - 1) % 26)) + s; return s; };
    const roman = (n) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, c]) => { while (n >= Number(v)) { s += c; n -= Number(v); } return s; }, '');
    const numeral = (n, format) => (/letter/i.test(format) ? (/^upper/i.test(format) ? letters(n).toUpperCase() : letters(n)) : /roman/i.test(format) ? (/^upper/i.test(format) ? roman(n).toUpperCase() : roman(n)) : format === 'none' ? '' : String(n));
    const TYPES = { lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' };
    /** An address that may stand in the page: http(s) or mail, else ''. @param {string} v */
    function address(v) {
      const s = str(v).trim();
      if (/^mailto:[^\s<>"]+$/i.test(s)) return s;
      if (!/^https?:\/\//i.test(s)) return '';
      try { return new URL(s).href; } catch (_e) { return ''; }
    }

    // ---- reading --------------------------------------------------------------------------------------------------------
    /**
     * @typedef {{t: string, text?: string, tag?: string, href?: string, to?: string, target?: string, alt?: string|null, decorative?: boolean, id?: string, kids?: any[]}} Inline
     * @typedef {{kind: 'p'|'heading'|'item'|'table'|'box', nodes?: Inline[], level?: number, list?: any, rows?: any[], blocks?: any[], label?: string, names?: string[], ends?: string[]}} Block
     * @typedef {{level: number, title: string, names: string[], marks: string[], blocks: Block[]}} Part
     */
    /**
     * The text of the copy that may be published. A picture that lies on the web is cleaned away, and `skipped` still counts it, so that the
     * person is told that the page lacks it. @param {Uint8Array} bytes @param {any} cleaner docgen/word-clean @returns {ReturnType<typeof read>}
     */
    async function readClean(bytes, cleaner) {
      const got = await cleaner.clean(bytes); const doc = await read(got.bytes || bytes);
      if (got.removed.linked) doc.skipped = Math.max(doc.skipped, (await read(bytes)).skipped);
      return doc;
    }
    /**
     * A Word file's text. @param {Uint8Array} bytes
     * @returns {Promise<{parts: Part[], notes: Map<string, Block[]>, pictures: Map<string, {bytes: Uint8Array, type: string, ending: string, used: number, bare: number}>, skipped: number}>}
     */
    async function read(bytes) {
      const wanted = /^word\/(document|styles|numbering|footnotes|endnotes)\.xml$|^word\/_rels\/(document|footnotes|endnotes)\.xml\.rels$|^word\/media\/[^/]+$/;
      const files = await zip.readZip(bytes, { filter: (e) => wanted.test(e.name) && e.originalSize <= (/\/media\//.test(e.name) ? MAX_PICTURE : MAX_XML) });
      const doc = parse(files['word/document.xml']); const body = kid(doc, 'body');
      if (!body) throw new Error(D.t('import.err.docx'));
      const styles = parse(files['word/styles.xml']); const style = stylesOf(styles); const hides = hidesOf(styles); const lists = listsOf(parse(files['word/numbering.xml']));
      const relations = (name) => new Map(kids(parse(files[`word/_rels/${name}.xml.rels`]), 'Relationship').map((r) => [attr(r, 'Id'), { target: attr(r, 'Target'), outside: /^external$/i.test(attr(r, 'TargetMode')) }]));
      const out = { parts: /** @type {Part[]} */ ([]), notes: new Map(), pictures: new Map(), skipped: 0 };
      const counters = new Map();

      /** A picture of the file by its relation: its place among `pictures`, or '' when it cannot be shown. */
      function pictureOf(rels, id) {
        const r = rels.get(id);
        if (!r || r.outside) return '';
        const path = ('word/' + r.target).replace(/^word\/\//, '').replace(/[^/]+\/\.\.\//g, '');
        if (out.pictures.has(path)) return path;
        const data = files[path];
        if (!data) return '';
        const hit = PICTURES.find(([, , magic]) => /** @type {number[]} */ (magic).every((b, i) => data[i] === b));
        let made = hit && !(hit[0] === 'webp' && data[8] !== 0x57) ? { bytes: exif.strip(data), type: String(hit[1]), ending: String(hit[0]), used: 0, bare: 0 } : null;
        if (!made && /\.svg$/i.test(path)) { const svg = svgClean.inline(new TextDecoder().decode(data)); if (svg) made = { bytes: new TextEncoder().encode(svg), type: 'image/svg+xml', ending: 'svg', used: 0, bare: 0 }; }
        if (!made) return '';
        out.pictures.set(path, made);
        return path;
      }
      /** The next number of a list's level, and its words ("2.1"). @param {{id: string, level: string}} num */
      function count(num) {
        const list = lists.get(num.id); const level = Math.max(0, Math.min(8, Number(num.level) || 0));
        const def = list && list.levels[level];
        if (!list || !def || num.id === '0') return null;
        // Lists that share a definition go on counting together, unless one starts anew.
        const at = counters.get(list.shared) || []; counters.set(list.shared, at);
        at[level] = at[level] === undefined ? def.start : at[level] + 1; at.length = level + 1;
        for (let i = 0; i < level; i++) if (at[i] === undefined) at[i] = (list.levels[i] || { start: 1 }).start;
        const label = def.format === 'bullet' ? '' : def.text.replace(/%(\d)/g, (_m, d) => numeral(at[Number(d) - 1] || 1, (list.levels[Number(d) - 1] || def).format));
        return { id: num.id, level, ordered: def.format !== 'bullet' && def.format !== 'none', type: TYPES[def.format] || '', n: at[level], label: label.trim() };
      }

      /** The blocks of a body, a cell, a text box or a note. @param {any} parent @param {any} rels @param {number} depth @returns {Block[]} */
      function blocksOf(parent, rels, depth = 0) {
        const blocks = /** @type {Block[]} */ ([]); let names = []; let ends = [];
        const put = (/** @type {Block} */ b) => { if (names.length) b.names = names.concat(b.names || []); if (ends.length && blocks.length) { const last = blocks[blocks.length - 1]; last.ends = (last.ends || []).concat(ends); } names = []; ends = []; blocks.push(b); };
        const visit = (el, level) => {
          if (level > MAX_DEPTH) return;
          for (const c of Array.from(el.children)) {
            const name = c.localName;
            if (GONE.has(name)) continue;
            if (name === 'p') for (const b of paragraph(c, rels, depth)) put(b);
            else if (name === 'tbl') { const t = table(c, rels, depth); if (t) put(t); }
            else if (name === 'bookmarkStart') { if (attr(c, 'name')) names.push([attr(c, 'name'), attr(c, 'id')]); }
            else if (name === 'bookmarkEnd') ends.push(attr(c, 'id'));
            else if (name === 'sdt') {
              // Word's own table of contents has page numbers; the page has one of its own.
              const kind = find(kid(c, 'sdtPr') || c, 'docPartGallery')[0];
              if (kid(c, 'sdtPr') && kind && /contents|innehåll/i.test(attr(kind, 'val'))) continue;
              visit(kid(c, 'sdtContent') || c, level + 1);
            } else if (['ins', 'moveTo', 'customXml', 'smartTag', 'sdtContent'].includes(name)) visit(c, level + 1);
          }
        };
        visit(parent, 0);
        if (ends.length && blocks.length) { const last = blocks[blocks.length - 1]; last.ends = (last.ends || []).concat(ends); }
        if (names.length) blocks.push({ kind: 'p', nodes: [], names });
        return blocks;
      }
      /** A paragraph as a heading, a list's item or words, and what lies in its text boxes after it. @returns {Block[]} */
      function paragraph(p, rels, depth) {
        const pPr = kid(p, 'pPr'); const st = style(val(pPr, 'pStyle')); const outline = val(pPr, 'outlineLvl');
        const names = []; const ends = []; const boxes = /** @type {Block[]} */ ([]);
        const nodes = inlines(p, rels, { names, ends, boxes, depth });
        const level = outline !== '' ? (Number(outline) < 9 ? Number(outline) + 1 : 0) : st.level;
        const own = kid(pPr, 'numPr'); const num = own ? { id: val(own, 'numId') || (st.num && st.num.id) || '', level: val(own, 'ilvl') || (st.num && st.num.level) || '0' } : st.num;
        const words = clean(wordsOf(nodes));
        const list = num && num.id && (words || !level) ? count(num) : null;
        const b = /** @type {Block} */ ({ kind: 'p', nodes });
        if (names.length) b.names = names; if (ends.length) b.ends = ends;
        if (st.toc) b.nodes = [];
        else if (level && words) { b.kind = 'heading'; b.level = Math.min(6, level); if (list && list.label) b.label = list.label; }
        else if (list) { b.kind = 'item'; b.list = list; }
        return [b].concat(boxes);
      }
      /** The words, links and pictures of a paragraph. */
      function inlines(el, rels, o) {
        const root = { kids: /** @type {Inline[]} */ ([]) }; const stack = [root]; const fields = [];
        const add = (/** @type {Inline} */ n) => stack[stack.length - 1].kids.push(n);
        /** A field's result that says a page's number, which the web has not. */
        const mute = () => fields.some((f) => f.shown && /^\s*(PAGE|PAGEREF|NUMPAGES|SECTIONPAGES|TOC)\b/i.test(f.code));
        const linkOf = (code) => { const m = /^\s*HYPERLINK\s+(?:"([^"]*)")?(?:.*?\\l\s+"([^"]*)")?/i.exec(code); return m ? { t: 'link', href: address(m[1]), to: m[1] ? '' : str(m[2]), kids: [] } : null; };
        const enter = (n, fn) => { add(n); stack.push(n); fn(); stack.pop(); };
        const run = (r) => {
          const pr = kid(r, 'rPr');
          const hidden = kid(pr, 'vanish') ? on(pr, 'vanish') : hides(val(pr, 'rStyle')) ?? hides(val(kid(el, 'pPr'), 'pStyle')); if (hidden || on(pr, 'webHidden')) return;
          const tags = []; const up = val(pr, 'vertAlign');
          if (on(pr, 'b')) tags.push('strong'); if (on(pr, 'i')) tags.push('em'); if (on(pr, 'strike') || on(pr, 'dstrike')) tags.push('s');
          if (up === 'superscript') tags.push('sup'); else if (up === 'subscript') tags.push('sub');
          const open = tags.map((tag) => ({ t: 'tag', tag, kids: [] }));
          for (const n of open) { add(n); stack.push(n); }
          for (const c of Array.from(r.children)) piece(c);
          for (const _n of open) stack.pop();
        };
        const piece = (c) => {
          const name = c.localName;
          if (GONE.has(name)) return;
          if (name === 'fldChar') {
            const type = attr(c, 'fldCharType');
            if (type === 'begin') fields.push({ code: '', shown: false, link: null });
            else if (type === 'separate' && fields.length) { fields[fields.length - 1].shown = true; }
            else if (type === 'end') fields.pop();
          } else if (name === 'instrText') { if (fields.length) fields[fields.length - 1].code += c.textContent; }
          else if (fields.some((f) => !f.shown) || mute()) return;
          else if (name === 't') { const f = fields.slice().reverse().find((x) => /^\s*HYPERLINK\b/i.test(x.code)); const link = f && linkOf(f.code); const n = { t: 'text', text: c.textContent }; if (link && (link.href || link.to)) add(Object.assign(link, { kids: [n] })); else add(n); }
          else if (name === 'tab') add({ t: 'text', text: ' ' });
          else if (name === 'br' || name === 'cr') { if (!/page|column/.test(attr(c, 'type'))) add({ t: 'br' }); }
          else if (name === 'noBreakHyphen') add({ t: 'text', text: '\u2011' });
          else if (name === 'softHyphen') add({ t: 'text', text: '\u00ad' });
          else if (name === 'footnoteReference' || name === 'endnoteReference') add({ t: 'note', id: (name === 'endnoteReference' ? 's' : 'f') + attr(c, 'id') });
          else if (name === 'drawing' || name === 'pict' || name === 'object') picture(c);
          else if (name === 'AlternateContent') { const choice = kid(c, 'Choice'); const other = kid(c, 'Fallback'); const usable = (x) => x && (find(x, 'blip').length || find(x, 'txbxContent').length || find(x, 'imagedata').length); const x = usable(choice) ? choice : usable(other) ? other : choice || other; if (x) for (const k of Array.from(x.children)) piece(k); }
        };
        const picture = (c) => {
          for (const box of find(c, 'txbxContent')) if (o.depth < 4) { const inner = blocksOf(box, rels, o.depth + 1); if (inner.some((b) => b.kind !== 'p' || clean(wordsOf(b.nodes)))) o.boxes.push({ kind: 'box', blocks: inner }); }
          const pr = find(c, 'docPr')[0] || find(c, 'shape')[0]; const alt = pr ? clean(attr(pr, 'descr') || attr(pr, 'alt')) : '';
          const decorative = find(c, 'decorative').some((x) => !/^(0|false)$/.test(attr(x, 'val')));
          // The pictures of a text box come with its text.
          const own = (name) => find(c, name).filter((x) => { for (let up = /** @type {any} */ (x).parentElement; up && up !== c; up = up.parentElement) if (up.localName === 'txbxContent') return false; return true; });
          const ids = own('blip').map((b) => attr(b, 'embed')).concat(own('imagedata').map((b) => attr(b, 'id')));
          // An SVG lies beside the PNG drawn from it: the PNG is the one every reader shows.
          let shown = 0;
          for (const id of ids) { const target = pictureOf(rels, id); if (!target) continue; shown++; const p = out.pictures.get(target); p.used++; if (!alt && !decorative) p.bare++; add({ t: 'img', target, alt: decorative ? '' : alt || null, decorative }); }
          if (!shown && (ids.length || find(c, 'chart').length || find(c, 'relIds').length || c.localName === 'object')) { out.skipped++; add({ t: 'lost', alt }); }
        };
        const visit = (node, level) => {
          if (level > MAX_DEPTH) return;
          for (const c of Array.from(node.children)) {
            const name = c.localName;
            if (name === 'r') run(c);
            else if (name === 'bookmarkStart') { if (attr(c, 'name')) o.names.push([attr(c, 'name'), attr(c, 'id')]); }
            else if (name === 'bookmarkEnd') o.ends.push(attr(c, 'id'));
            else if (GONE.has(name)) continue;
            else if (name === 'hyperlink') {
              const r = rels.get(attr(c, 'id')); const href = r && r.outside ? address(r.target) : ''; const to = href ? '' : attr(c, 'anchor');
              if (href || to) enter({ t: 'link', href, to, kids: [] }, () => visit(c, level + 1)); else visit(c, level + 1);
            } else if (name === 'fldSimple') { const link = linkOf(attr(c, 'instr')); if (/^\s*(PAGE|PAGEREF|NUMPAGES|TOC)\b/i.test(attr(c, 'instr'))) continue; if (link && (link.href || link.to)) enter(link, () => visit(c, level + 1)); else visit(c, level + 1); }
            else if (name === 'oMath' || name === 'oMathPara') add({ t: 'text', text: find(c, 't').map((x) => /** @type {any} */ (x).textContent).join('') });
            else if (['ins', 'moveTo', 'smartTag', 'customXml', 'sdt', 'sdtContent', 'dir', 'bdo'].includes(name)) visit(c, level + 1);
          }
        };
        visit(el, 0);
        return joined(root.kids);
      }
      /** A table with its cells' spans; one of a single cell is a box around its text. @returns {Block|null} */
      function table(tbl, rels, depth) {
        if (depth > 8) return null;
        const names = []; const ends = []; const rows = []; const open = new Map();
        for (const el of find(tbl, 'bookmarkStart')) if (attr(el, 'name')) names.push([attr(el, 'name'), attr(el, 'id')]);
        for (const el of find(tbl, 'bookmarkEnd')) ends.push(attr(el, 'id'));
        const rowsOf = (el) => Array.from(el.children).flatMap((c) => (/** @type {any} */ (c).localName === 'tr' ? [c] : ['sdt', 'sdtContent', 'customXml', 'ins'].includes(/** @type {any} */ (c).localName) ? rowsOf(c) : []));
        const cellsOf = (el) => Array.from(el.children).flatMap((c) => (/** @type {any} */ (c).localName === 'tc' ? [c] : ['sdt', 'sdtContent', 'customXml'].includes(/** @type {any} */ (c).localName) ? cellsOf(c) : []));
        const look = kid(kid(tbl, 'tblPr'), 'tblLook'); const first = attr(look, 'firstRow') === '1' || (!attr(look, 'firstRow') && (parseInt(attr(look, 'val'), 16) & 0x20) > 0);
        const firstColumn = attr(look, 'firstColumn') === '1' || (!attr(look, 'firstColumn') && (parseInt(attr(look, 'val'), 16) & 0x80) > 0);
        rowsOf(tbl).forEach((tr) => {
          if (kid(kid(tr, 'trPr'), 'del') || on(kid(tr, 'trPr'), 'hidden')) return;
          const cells = []; let col = Number(val(kid(tr, 'trPr'), 'gridBefore')) || 0;
          for (const tc of cellsOf(tr)) {
            const pr = kid(tc, 'tcPr'); const span = Math.max(1, Math.min(MAX_SPAN, Number(val(pr, 'gridSpan')) || 1)); const merge = kid(pr, 'vMerge');
            if (merge && attr(merge, 'val') !== 'restart') { const above = open.get(col); if (above) { above.down++; col += span; continue; } }
            const cell = { blocks: blocksOf(tc, rels, depth + 1).map((b) => Object.assign(b, { names: undefined, ends: undefined })), span, down: 1 };
            if (merge) open.set(col, cell); else open.delete(col);
            cells.push(cell); col += span;
          }
          rows.push({ head: on(kid(tr, 'trPr'), 'tblHeader'), cells });
        });
        if (!rows.length) return null;
        if (first && rows.length > 1 && !rows.some((r) => r.head)) rows[0].head = true;
        const b = /** @type {any} */ (rows.length === 1 && rows[0].cells.length === 1 ? { kind: 'box', blocks: rows[0].cells[0].blocks } : { kind: 'table', rows, firstColumn, label: clean(val(kid(tbl, 'tblPr'), 'tblCaption') || val(kid(tbl, 'tblPr'), 'tblDescription')) });
        return Object.assign(b, names.length ? { names } : {}, ends.length ? { ends } : {});
      }

      for (const [kind, name] of [['f', 'footnotes'], ['s', 'endnotes']]) {
        const rels = relations(name); const root = parse(files[`word/${name}.xml`]);
        for (const n of kids(root, name.slice(0, -1))) if (!attr(n, 'type') || attr(n, 'type') === 'normal') out.notes.set(kind + attr(n, 'id'), blocksOf(n, rels, 1));
      }
      out.parts = partsOf(blocksOf(body, relations('document')));
      return out;
    }

    /** Neighbouring words with the same dress as one node, so that the page is no longer than it has to be. @param {Inline[]} list @returns {Inline[]} */
    function joined(list) {
      const out = /** @type {Inline[]} */ ([]);
      for (const n of list) {
        const last = out[out.length - 1];
        if (n.t === 'tag' && !(n.kids || []).length) continue;
        if (last && n.t === 'text' && last.t === 'text') last.text = str(last.text) + n.text;
        else if (last && last.kids && n.kids && last.t === n.t && last.tag === n.tag && last.href === n.href && last.to === n.to) last.kids = last.kids.concat(n.kids);
        else out.push(n.t === 'text' ? Object.assign({}, n) : n);
      }
      for (const n of out) if (n.kids) n.kids = joined(n.kids);
      return out;
    }
    /** The words of nodes. @param {Inline[]|undefined} nodes @returns {string} */
    const wordsOf = (nodes) => (nodes || []).map((n) => (n.t === 'text' ? n.text : n.t === 'br' ? ' ' : n.kids ? wordsOf(n.kids) : '')).join('');
    /** Whether a bookmark is Word's own (_Toc, _GoBack …). */
    const hidden = (name) => name.startsWith('_');
    /**
     * The document in parts: a new one at each heading, where a bookmark starts and where the last open one ends. A bookmark that starts
     * right after a heading belongs with it. @param {Block[]} blocks @returns {Part[]}
     */
    function partsOf(blocks) {
      const parts = /** @type {Part[]} */ ([]); const open = new Set(); let cur = /** @type {Part|null} */ (null); let closed = false;
      for (const b of blocks) {
        const marks = /** @type {any[]} */ (b.names || []); const names = marks.filter(([n]) => !hidden(n)).map(([n]) => n);
        const bare = !!cur && cur.blocks.length === 1 && cur.blocks[0].kind === 'heading' && !cur.names.length;
        const filled = b.kind !== 'p' || (b.nodes || []).length > 0;
        if (!cur || b.kind === 'heading' || (names.length && !bare) || (closed && !open.size && filled && !bare)) { cur = { level: b.kind === 'heading' ? /** @type {number} */ (b.level) : 0, title: b.kind === 'heading' ? clean([b.label, wordsOf(b.nodes)].filter(Boolean).join(' ')) : '', names: [], marks: [], blocks: [] }; parts.push(cur); closed = false; }
        for (const [n, id] of marks) { if (hidden(n)) cur.marks.push(n); else { if (!cur.names.includes(n)) cur.names.push(n); open.add(id); } }
        for (const id of /** @type {any[]} */ (b.ends || [])) if (open.delete(id) && !open.size) closed = true;
        if (filled) cur.blocks.push(b);
        // A bookmark around the heading alone names the text under it too.
        if (cur.blocks.length === 1 && b.kind === 'heading') closed = false;
      }
      return parts.filter((p) => p.blocks.length || p.names.length);
    }

    // ---- personal data ---------------------------------------------------------------------------------------------------
    /** Every list of nodes and every cell in a document, for reading and changing its words. @param {any} doc @param {(nodes: Inline[], b: Block) => void} fn */
    function each(doc, fn) {
      const walk = (/** @type {Block[]} */ list) => { for (const b of list) { if (b.nodes) fn(b.nodes, b); if (b.blocks) walk(b.blocks); for (const r of b.rows || []) for (const c of r.cells) walk(c.blocks); } };
      for (const p of doc.parts) walk(p.blocks);
      for (const n of doc.notes.values()) walk(n);
    }
    const flat = (/** @type {Inline[]} */ nodes) => nodes.flatMap((n) => [n].concat(flat(n.kids || [])));
    /** The document's texts as they would leave: each paragraph's words, its links' addresses and its pictures' words. @param {any} doc @returns {string[]} */
    function textsOf(doc) {
      const out = new Set();
      each(doc, (nodes) => { const w = clean(wordsOf(nodes)); if (w) out.add(w); for (const n of flat(nodes)) for (const v of [n.href, n.alt]) if (v) out.add(v); });
      return Array.from(out);
    }
    /**
     * The document with words changed: a paragraph whose words are in `instead` loses its dress and gets the new ones, a link whose address
     * is there is let go of, and a picture gets its new words. @param {any} doc changed in place @param {Map<string, string>} instead
     */
    function change(doc, instead) {
      each(doc, (nodes) => {
        const w = clean(wordsOf(nodes));
        const kept = flat(nodes).filter((n) => n.t === 'img' || n.t === 'note' || n.t === 'lost');
        if (instead.has(w)) nodes.splice(0, nodes.length, { t: 'text', text: instead.get(w) }, ...kept);
        for (const n of flat(nodes)) { if (n.href && instead.has(n.href)) n.href = ''; if (n.alt && instead.has(n.alt)) n.alt = instead.get(n.alt); }
      });
      for (const p of doc.parts) { const h = p.blocks[0]; if (p.title && h && h.kind === 'heading') p.title = clean([h.label, wordsOf(h.nodes)].filter(Boolean).join(' ')); }
    }

    // ---- writing ----------------------------------------------------------------------------------------------------------
    /**
     * Where things are in the page: `picture` a picture's address, `link` the address of a bookmark in the page ('' when it is not there),
     * `note` a note's number and address, `missing` the words where something cannot be shown, `bare` those of a picture without its own.
     * @typedef {{picture: (target: string) => string, link: (name: string) => string, note: (id: string) => {n: number, href: string, id: string}|null, missing: string, bare: string, table?: string, top?: number}} Places
     */
    /** @param {Inline[]|undefined} nodes @param {Places} to @returns {string} */
    function inlineHtml(nodes, to) {
      return (nodes || []).map((n) => {
        if (n.t === 'text') return esc(n.text);
        if (n.t === 'br') return '<br>';
        if (n.t === 'tag') return `<${n.tag}>${inlineHtml(n.kids, to)}</${n.tag}>`;
        if (n.t === 'link') { const href = n.href || (n.to ? to.link(n.to) : ''); const inner = inlineHtml(n.kids, to); return href ? `<a href="${esc(href)}"${n.href ? ' rel="noopener noreferrer"' : ''}>${inner}</a>` : inner; }
        if (n.t === 'note') { const x = to.note(str(n.id)); return x ? `<sup><a href="${esc(x.href)}" id="${esc(x.id)}">${x.n}</a></sup>` : ''; }
        if (n.t === 'img') return `<img src="${esc(to.picture(str(n.target)))}" alt="${esc(n.decorative ? '' : n.alt || to.bare)}" loading="lazy">`;
        if (n.t === 'lost') return `<span class="saknas">[${esc(n.alt ? String(to.missing).replace(/\.$/, '') + ': ' + n.alt : to.missing)}]</span>`;
        return '';
      }).join('');
    }
    /** Blocks as HTML, with the items of a list together. @param {Block[]} blocks @param {Places} to @returns {string} */
    function blocksHtml(blocks, to) {
      let out = '';
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.kind === 'item') { let j = i; while (j < blocks.length && blocks[j].kind === 'item') j++; out += listHtml(blocks.slice(i, j), to); i = j - 1; continue; }
        if (b.kind === 'heading') { const n = Math.min(6, /** @type {number} */ (b.level) + (to.top || 0)); out += `<h${n}>${b.label ? esc(b.label) + ' ' : ''}${inlineHtml(b.nodes, to)}</h${n}>`; }
        else if (b.kind === 'box') out += `<div class="ruta">${blocksHtml(b.blocks || [], to)}</div>`;
        else if (b.kind === 'table') out += tableHtml(b, to);
        else { const inner = inlineHtml(b.nodes, to); if (inner.trim()) out += /^\s*(<img [^>]*>\s*)+$/.test(inner) ? `<figure>${inner}</figure>` : `<p>${inner}</p>`; }
      }
      return out;
    }
    /** @param {Block[]} items @param {Places} to */
    function listHtml(items, to) {
      let out = ''; const open = /** @type {any[]} */ ([]);
      const close = () => { const l = open.pop(); out += `</li></${l.tag}>`; };
      for (const b of items) {
        const l = b.list; const tag = l.ordered ? 'ol' : 'ul';
        while (open.length && open[open.length - 1].level > l.level) close();
        const last = open[open.length - 1];
        if (last && last.level === l.level && (last.id !== l.id || last.tag !== tag)) close();
        if (open.length && open[open.length - 1].level === l.level) out += '</li><li>';
        else { out += `<${tag}${l.ordered && l.type ? ` type="${l.type}"` : ''}${l.ordered && l.n !== 1 ? ` start="${Number(l.n) || 1}"` : ''}><li>`; open.push({ level: l.level, id: l.id, tag }); }
        out += inlineHtml(b.nodes, to);
      }
      while (open.length) close();
      return out;
    }
    /** @param {any} b @param {Places} to */
    function tableHtml(b, to) {
      // A cell of one paragraph is its words alone.
      const inner = (c) => (c.blocks.length === 1 && c.blocks[0].kind === 'p' ? inlineHtml(c.blocks[0].nodes, to) : blocksHtml(c.blocks, to));
      const cell = (c, tag, scope) => `<${tag}${scope ? ` scope="${scope}"` : ''}${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.down > 1 ? ` rowspan="${c.down}"` : ''}>${inner(c)}</${tag}>`;
      let heads = 0; while (heads < b.rows.length - 1 && b.rows[heads].head) heads++;
      const row = (r, head) => `<tr>${r.cells.map((c, i) => (head ? cell(c, 'th', 'col') : cell(c, b.firstColumn && i === 0 ? 'th' : 'td', b.firstColumn && i === 0 ? 'row' : ''))).join('')}</tr>`;
      return `<div class="tabell" tabindex="0" role="group"${b.label || to.table ? ` aria-label="${esc(b.label || to.table)}"` : ''}><table>${heads ? `<thead>${b.rows.slice(0, heads).map((r) => row(r, true)).join('')}</thead>` : ''}<tbody>${b.rows.slice(heads).map((r) => row(r, false)).join('')}</tbody></table></div>`;
    }
    /** The notes a part's text points at, in order. @param {Part} part @returns {string[]} */
    function notesIn(part) {
      const out = []; each({ parts: [part], notes: new Map() }, (nodes) => { for (const n of flat(nodes)) if (n.t === 'note' && !out.includes(n.id)) out.push(n.id); });
      return out;
    }
    /** Plain paragraphs as a part, for a section without a Word file. @param {{avsnitt: string, rubrik: string, text: string}} s @returns {Part} */
    function plain(s) {
      const lines = str(s.text).split('\n').map(clean).filter(Boolean); const title = clean(s.rubrik) || s.avsnitt;
      if (lines[0] === title) lines.shift();
      return { level: 2, title, names: [s.avsnitt], marks: [], blocks: [/** @type {Block} */ ({ kind: 'heading', level: 2, nodes: [{ t: 'text', text: title }] })].concat(lines.map((x) => ({ kind: 'p', nodes: [{ t: 'text', text: x }] }))) };
    }

    return { read, readClean, plain, blocksHtml, notesIn, textsOf, change, wordsOf, address };
  });
})();
