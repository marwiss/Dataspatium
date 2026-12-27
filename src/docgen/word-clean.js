// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A copy of a Word file that may be published (P-1704): what a reader does not see in the text stays behind. The copy has no comments, no
 * tracked changes (the text reads as with every change accepted), no names or days of who wrote and changed it, no hidden text, no embedded
 * files, no data parts beside the text, no paths to someone's computer and no picture that is fetched from the web when it is opened (P-3227).
 * The file itself is never changed.
 *
 * The parts of the copy are chosen, not the parts left out: from the package's first relations and on, a part goes along only when its
 * relation is of a kind in `KEPT`, and one that is pointed at from the text only when something still points at it. So a header, a picture or
 * a note that stood in deleted text alone goes too, and so does a sort of part that this code has never heard of.
 *
 * A text document in OpenDocument is cleaned by docgen/odt-clean, and RTF and other kinds are told of ('kind', P-1727).
 *
 * `clean(bytes)` gives {bytes, stop, removed, cropped, unseen, beside}: `stop` is why the file cannot be cleaned safely ('macros', 'locked', 'old',
 * 'signed', 'parts', 'broken'), and then there are no bytes; `removed` how many of each kind were taken out; `cropped` how many pictures are
 * cropped in Word and still have the rest in the file (what can be cut is cut), `unseen` how many are of a sort that is not looked through; `beside` the texts of headers, footers, text boxes, charts and diagrams, which go
 * along and which a page made of the text does not show.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/word-clean', ['platform/storage/zip', 'platform/turns', 'platform/text', 'data/exif', 'docgen/odt-clean'], (zip, turns, text, exif, odt) => {
    const esc = text.escapeHtml;
    const MAX_XML = 64 * 1024 * 1024; const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
    const W = new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main']);
    const R = new Set(['http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'http://purl.oclc.org/ooxml/officeDocument/relationships']);
    const PACK = 'http://schemas.openxmlformats.org/package/2006/'; const CORE = 'docProps/core.xml';
    /** The kinds of relation whose part goes along: `asked` only when the part that has the relation points at it, `own` always. */
    const KEPT = {
      asked: new Set(['image', 'hyperlink', 'header', 'footer', 'chart', 'chartEx', 'chartUserShapes', 'diagramData', 'diagramLayout', 'diagramQuickStyle', 'diagramColors', 'font']),
      own: new Set(['styles', 'stylesWithEffects', 'settings', 'webSettings', 'fontTable', 'theme', 'themeOverride', 'numbering', 'footnotes', 'endnotes', 'chartStyle', 'chartColorStyle', 'diagramDrawing']),
    };
    /** Kinds of relation that make the file one that is not cleaned: it runs something, or takes its text from another document. */
    const STOPS = { vbaProject: 'macros', wordVbaData: 'macros', control: 'macros', activeXControlBinary: 'macros', aFChunk: 'parts', subDocument: 'parts' };
    /** What a dropped relation is told as. */
    const TOLD = { oleObject: 'embedded', package: 'embedded', customXml: 'custom', attachedTemplate: 'paths' };
    const SILENT = new Set(['comments', 'commentsExtended', 'commentsIds', 'commentsExtensible', 'people', 'mailMergeSource', 'mailMergeHeaderSource', 'core-properties', 'extended-properties', 'custom-properties', 'customXmlProps']);
    const CHANGES = new Set(['rPrChange', 'pPrChange', 'sectPrChange', 'tblPrChange', 'tblGridChange', 'trPrChange', 'tcPrChange', 'tblPrExChange', 'numberingChange']);
    /** Marks beside the text that are taken away with no trace: the ranges of moves and changes, comments' places, who may edit, data bindings, sessions. */
    const MARKS = new Set(['moveFromRangeStart', 'moveFromRangeEnd', 'moveToRangeStart', 'moveToRangeEnd', 'customXmlInsRangeStart', 'customXmlInsRangeEnd', 'customXmlDelRangeStart', 'customXmlDelRangeEnd', 'customXmlMoveFromRangeStart', 'customXmlMoveFromRangeEnd', 'customXmlMoveToRangeStart', 'customXmlMoveToRangeEnd',
      'commentRangeStart', 'commentRangeEnd', 'commentReference', 'annotationRef', 'permStart', 'permEnd', 'dataBinding', 'customXmlPr', 'smartTagPr', 'rsids', 'rsid', 'attachedTemplate', 'mailMerge', 'docVars', 'trackRevisions', 'revisionView', 'documentProtection', 'writeProtection', 'saveThroughXslt', 'printerSettings']);
    const NEVER = new Set(['ins', 'del', 'moveFrom', 'moveTo', 'delText', 'delInstrText', 'cellIns', 'cellDel', 'cellMerge', ...CHANGES, ...MARKS]);
    /** A path on a computer or in a network up to its last part, which alone is kept: `C:\Users\someone\map.png` → `map.png`. */
    const PATH = /(?:file:\/{2,}|(?<![a-z])[a-z]:[\\/]|\\\\[^\\\s"]+\\)(?:[^"<>|]*[\\/])?/gi;

    /** @param {string} code @returns {any} */
    const stopped = (code) => Object.assign(new Error('word-clean: ' + code), { stop: code });
    const kids = (/** @type {any} */ el, name) => (el ? Array.from(el.children).filter((c) => /** @type {any} */ (c).localName === name) : []);
    const kid = (el, name) => /** @type {any} */ (kids(el, name)[0] || null);
    const attr = (/** @type {any} */ el, name) => { for (const a of el ? Array.from(el.attributes) : []) if (/** @type {any} */ (a).localName === name) return String(/** @type {any} */ (a).value); return ''; };
    const on = (el, name) => { const k = kid(el, name); return k ? !/^(0|false|off|none)$/i.test(attr(k, 'val')) : null; };
    const every = (/** @type {any} */ root) => /** @type {any[]} */ (Array.from(root.getElementsByTagName('*')));
    const isW = (/** @type {any} */ e, name) => W.has(e.namespaceURI) && (name === undefined || e.localName === name);
    const ofW = (root, names) => every(root).filter((e) => W.has(e.namespaceURI) && names.has(e.localName));
    const above = (/** @type {any} */ e, name) => { for (let p = e.parentElement; p; p = p.parentElement) if (p.localName === name) return p; return null; };
    const parentIs = (/** @type {any} */ e, name) => !!e.parentElement && e.parentElement.localName === name;
    const unwrap = (/** @type {any} */ e) => { while (e.firstChild) e.parentNode.insertBefore(e.firstChild, e); e.remove(); };

    function parse(/** @type {Uint8Array|undefined} */ bytes) {
      if (!bytes || bytes.byteLength > MAX_XML) throw stopped('broken');
      const s = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8').decode(bytes);
      if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw stopped('broken');
      const doc = new DOMParser().parseFromString(s, 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw stopped('broken');
      return doc;
    }
    /** An address in the package, from the part that has it. @param {string} from @param {string} target */
    function resolve(from, target) {
      let s = target.split('#')[0]; try { s = decodeURIComponent(s); } catch (_err) { /* as it stands */ }
      const out = s.startsWith('/') ? [] : from.split('/').slice(0, -1);
      for (const x of s.split('/')) if (x === '..') out.pop(); else if (x && x !== '.') out.push(x);
      return out.join('/');
    }
    const relsName = (part) => { const at = part.lastIndexOf('/') + 1; return `${part.slice(0, at)}_rels/${part.slice(at)}.rels`; };
    /** The relations of a part. @param {Record<string, Uint8Array>} parts @param {string} part */
    function relsOf(parts, part) {
      const own = parts[relsName(part)]; if (!own) return [];
      return every(parse(own).documentElement).filter((e) => e.localName === 'Relationship').map((e) => { const outside = /^external$/i.test(attr(e, 'TargetMode')); const target = attr(e, 'Target'); return { id: attr(e, 'Id'), uri: attr(e, 'Type'), kind: attr(e, 'Type').split('/').pop() || '', target, outside, part: outside ? '' : resolve(part, target) }; });
    }

    // ---- the tracked changes, accepted ------------------------------------------------------------------------------------------------
    const FALLBACK = (e) => !!above(e, 'Fallback');
    /** The paragraph's content goes to the front of the next one, whose own settings hold, as when its mark is deleted in Word. */
    function join(/** @type {any} */ p) {
      const pPr = kid(p, 'pPr'); if (pPr && kid(pPr, 'sectPr')) return;
      let next = p.nextElementSibling; while (next && /(Start|End)$/.test(next.localName)) next = next.nextElementSibling;
      const inside = Array.from(p.childNodes).filter((n) => n !== pPr);
      if (next && isW(next, 'p')) { const at = kid(next, 'pPr'); const before = at ? at.nextSibling : next.firstChild; for (const n of inside) next.insertBefore(n, before); p.remove(); return; }
      const bare = !inside.some((n) => n.nodeType === 1 && !/^bookmark/.test(/** @type {any} */ (n).localName));
      if (bare && next && kids(p.parentElement, 'p').length > 1) p.remove();
    }
    function accept(/** @type {any} */ root, count) {
      const there = (e) => root.contains(e); const joined = new Set(); let n = 0; const one = (e) => { if (!FALLBACK(e)) n++; };
      const marked = (e) => parentIs(e, 'rPr') || parentIs(e, 'trPr') || parentIs(e, 'numPr') || parentIs(e, 'ctrlPr');
      const gone = ofW(root, new Set(['del', 'moveFrom'])); const come = ofW(root, new Set(['ins', 'moveTo']));
      const said = new Set(gone.concat(come).filter((e) => !marked(e)).map((e) => above(e, 'p')).filter(Boolean));
      for (const e of gone.filter((x) => !marked(x))) if (there(e)) { one(e); e.remove(); }
      for (const e of gone.filter(marked)) {
        if (!there(e)) continue; const up = e.parentElement;
        if (up.localName === 'trPr') { one(e); const tr = above(e, 'tr'); if (tr) tr.remove(); continue; }
        if (up.localName === 'ctrlPr') { one(e); const own = up.parentElement && up.parentElement.parentElement; if (own && own !== root) own.remove(); continue; }
        if (up.localName === 'rPr' && parentIs(up, 'pPr')) { const p = above(up, 'p'); if (p) { joined.add(p); if (!said.has(p)) one(e); } }
        e.remove();
      }
      for (const e of come) { if (!there(e)) continue; if (!marked(e)) { one(e); unwrap(e); continue; } const p = above(e, 'p'); if (e.parentElement.localName === 'trPr' || (p && !said.has(p))) one(e); if (parentIs(e, 'ctrlPr')) unwrap(e); else e.remove(); }
      for (const e of ofW(root, new Set(['cellDel']))) { one(e); const tc = above(e, 'tc'); const tr = tc && tc.parentElement; if (tc) tc.remove(); if (tr && isW(tr, 'tr') && !kids(tr, 'tc').length) tr.remove(); }
      for (const e of ofW(root, new Set(['cellMerge']))) {
        one(e); const tcPr = e.parentElement; const how = attr(e, 'vMerge'); const was = kid(tcPr, 'vMerge'); if (was) was.remove(); e.remove(); if (!how) continue;
        const made = root.ownerDocument.createElementNS(e.namespaceURI, (e.prefix ? e.prefix + ':' : '') + 'vMerge'); if (how === 'rest') made.setAttributeNS(e.namespaceURI, (e.prefix || 'w') + ':val', 'restart');
        tcPr.insertBefore(made, Array.from(tcPr.children).find((c) => /^(tcBorders|shd|noWrap|tcMar|textDirection|tcFitText|vAlign|hideMark|headers)$/.test(/** @type {any} */ (c).localName)) || null);
      }
      for (const e of ofW(root, new Set(['cellIns', 'delText', 'delInstrText']))) { if (e.localName === 'cellIns') one(e); e.remove(); }
      for (const e of ofW(root, CHANGES)) { one(e); e.remove(); }
      for (const p of every(root).filter((e) => joined.has(e))) join(p);
      count('changes', n);
    }

    // ---- the text no reader sees --------------------------------------------------------------------------------------------------------
    /** Whether a style hides its text, by the styles it stands on. @param {any} root the styles' part */
    function hiddenStyles(root) {
      const own = new Map(kids(root, 'style').map((s) => [attr(s, 'styleId'), { hides: on(kid(s, 'rPr'), 'vanish'), based: attr(kid(s, 'basedOn'), 'val') }]));
      return (id) => { for (let at = id, n = 0; own.has(at) && n < 20; at = /** @type {any} */ (own.get(at)).based, n++) { const x = /** @type {any} */ (own.get(at)); if (x.hides !== null) return x.hides; } return null; };
    }
    const SHOWN = new Set(['t', 'tab', 'br', 'cr', 'sym', 'ptab', 'noBreakHyphen', 'softHyphen', 'drawing', 'pict', 'object', 'AlternateContent', 'footnoteReference', 'endnoteReference']);
    function unhide(/** @type {any} */ root, styleHides, count) {
      let n = 0;
      const hides = (rPr) => { const own = on(rPr, 'vanish'); if (own !== null) return own; const by = styleHides(attr(kid(rPr, 'rStyle'), 'val')); return by; };
      for (const e of every(root).filter((x) => x.localName === 'docPr' && /^(1|true)$/i.test(attr(x, 'hidden')))) { const d = above(e, 'drawing'); if (d && root.contains(d)) { n++; d.remove(); } }
      for (const r of every(root).filter((x) => x.localName === 'r' && kid(x, 'rPr'))) {
        let h = hides(kids(r, 'rPr').find((x) => W.has(x.namespaceURI)) || null);
        if (h === null) { const p = above(r, 'p'); h = p ? styleHides(attr(kid(kid(p, 'pPr'), 'pStyle'), 'val')) : null; }
        if (h && root.contains(r)) drop(r);
      }
      // A run without settings of its own is hidden by its paragraph's style.
      for (const p of every(root).filter((x) => isW(x, 'p'))) if (styleHides(attr(kid(kid(p, 'pPr'), 'pStyle'), 'val'))) for (const r of every(p).filter((x) => isW(x, 'r') && !kid(x, 'rPr') && above(x, 'p') === p)) drop(r);
      for (const e of ofW(root, new Set(['hidden']))) if (parentIs(e, 'trPr') && on(e.parentElement, 'hidden')) { const tr = above(e, 'tr'); if (tr && root.contains(tr)) { n++; tr.remove(); } }
      // The mark of a paragraph hidden through and through would leave an empty line.
      for (const p of every(root).filter((x) => isW(x, 'p') && on(kid(kid(x, 'pPr'), 'rPr'), 'vanish'))) if (root.contains(p) && !every(p).some((x) => SHOWN.has(x.localName) || x.localName === 'fldChar')) join(p);
      count('hidden', n);
      function drop(r) {
        const twice = FALLBACK(r); const seen = Array.from(r.children).filter((c) => SHOWN.has(/** @type {any} */ (c).localName)); const any = seen.some((c) => /** @type {any} */ (c).localName !== 't' || String(c.textContent).trim());
        for (const c of seen) c.remove(); if (!Array.from(r.children).some((c) => /** @type {any} */ (c).localName !== 'rPr')) r.remove(); if (any && !twice) n++;
      }
    }

    // ---- the fields' code -------------------------------------------------------------------------------------------------------------------
    /** Fields that only hold words for an index or a list, and those that a program beside Word keeps its own data in. */
    const WORDS_ONLY = /^\s*(XE|TC|TA|RD|PRIVATE)\b/i; const PROGRAMS = /^\s*ADDIN\b/i;
    /** A field that fetches its picture from the web; what it shows stays. */
    const FETCHES = /^\s*INCLUDEPICTURE\b[^"]*"?\s*(https?:[^"\s]*)/i;
    /** An index entry is text no reader sees: it goes whole. A program's field keeps what it shows. */
    function fields(/** @type {any} */ root, count, linked) {
      const fetches = (code) => { const m = FETCHES.exec(code); if (m) linked.add(m[1]); return !!m; };
      let words = 0; let own = 0; const open = /** @type {any[]} */ ([]); const gone = /** @type {any[]} */ ([]);
      for (const e of every(root)) {
        if (!isW(e) || !isW(e.parentElement, 'r') || e.localName === 'rPr') continue; const kind = e.localName === 'fldChar' ? attr(e, 'fldCharType') : '';
        if (kind === 'begin') open.push({ all: [], code: [], text: '', shown: false });
        const top = open[open.length - 1]; if (!top) continue; for (const f of open) f.all.push(e);
        if (kind || !top.shown) top.code.push(e); if (isW(e, 'instrText') && !top.shown) top.text += e.textContent; if (kind === 'separate') top.shown = true;
        if (kind === 'end') { open.pop(); if (WORDS_ONLY.test(top.text)) { gone.push(...top.all); if (!FALLBACK(e)) words++; } else if (PROGRAMS.test(top.text)) { gone.push(...top.code); if (!FALLBACK(e)) own++; } else if (fetches(top.text)) gone.push(...top.code); }
      }
      const runs = new Set(gone.map((e) => e.parentElement)); for (const e of gone) e.remove(); for (const r of runs) if (r && !Array.from(r.children).some((c) => c.localName !== 'rPr')) r.remove();
      for (const e of ofW(root, new Set(['fldSimple']))) { const code = attr(e, 'instr'); if (WORDS_ONLY.test(code)) { words++; e.remove(); } else if (PROGRAMS.test(code)) { own++; unwrap(e); } else if (fetches(code)) unwrap(e); }
      for (const e of ofW(root, new Set(['fldData']))) e.remove();
      count('hidden', words); count('other', own);
    }

    // ---- the pictures ------------------------------------------------------------------------------------------------------------------------
    const SORTS = [['png', [0x89, 0x50, 0x4e, 0x47]], ['jpeg', [0xff, 0xd8, 0xff]], ['gif', [0x47, 0x49, 0x46, 0x38]], ['bmp', [0x42, 0x4d]], ['webp', [0x52, 0x49, 0x46, 0x46]], ['wmf', [0xd7, 0xcd, 0xc6, 0x9a]], ['wmf', [0x01, 0x00, 0x09, 0x00]], ['wmf', [0x02, 0x00, 0x09, 0x00]]];
    const isEmf = (b) => b.length >= 88 && b[0] === 1 && b[1] === 0 && b[40] === 0x20 && b[41] === 0x45 && b[42] === 0x4d && b[43] === 0x46;
    const sortOf = (b) => (isEmf(b) ? 'emf' : String((SORTS.find(([, magic]) => /** @type {number[]} */ (magic).every((x, i) => b[i] === x)) || [''])[0]));
    /** A picture without what the camera or the program wrote in it: a drawing in EMF names its program and its own file. @param {Uint8Array} bytes */
    function plain(bytes) {
      if (!isEmf(bytes)) return exif.strip(bytes);
      const out = bytes.slice(); const v = new DataView(out.buffer); const n = v.getUint32(60, true); const at = v.getUint32(64, true); if (n && at >= 88 && at + n * 2 <= Math.min(out.length, v.getUint32(4, true))) out.fill(0, at, at + n * 2); v.setUint32(60, 0, true); v.setUint32(64, 0, true); return out;
    }
    const MOST_PIXELS = 60e6;
    /** The part of a picture that is shown. @param {Uint8Array} bytes @param {{l: number, t: number, r: number, b: number}} c shares cut away at each side @returns {Promise<{bytes: Uint8Array, ending: string}|null>} null when it cannot be done here */
    async function cut(bytes, c) {
      const sort = sortOf(bytes); if (!['png', 'jpeg', 'gif', 'bmp', 'webp'].includes(sort)) return null; if (sort === 'jpeg' && Number((exif.parse(bytes) || {}).orientation || 1) !== 1) return null;
      try {
        const image = await createImageBitmap(new Blob([/** @type {any} */ (bytes)], { type: 'image/' + sort }));
        try {
          const x = Math.ceil(c.l * image.width - 0.001); const y = Math.ceil(c.t * image.height - 0.001); const w = Math.floor((1 - c.r) * image.width + 0.001) - x; const h = Math.floor((1 - c.b) * image.height + 0.001) - y; if (w < 1 || h < 1 || w * h > MOST_PIXELS) return null;
          const canvas = /** @type {any} */ (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })); const g = canvas.getContext('2d'); if (!g) return null; g.drawImage(image, x, y, w, h, 0, 0, w, h);
          const type = sort === 'jpeg' ? 'image/jpeg' : 'image/png'; const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type, quality: 0.92 }) : await new Promise((ok) => { canvas.toBlob(ok, type, 0.92); });
          return blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), ending: sort === 'jpeg' ? 'jpeg' : 'png' } : null;
        } finally { image.close(); }
      } catch (err) { D.log('word-clean', 'a picture could not be cut', err); return null; }
    }
    /** What is cut away of a picture in Word is still in the file: the picture is cut for good, under a relation of its own. */
    async function crop(/** @type {any} */ root, parts, rels, made, count) {
      for (const e of every(root).filter((x) => x.localName === 'srcRect')) {
        const c = /** @type {any} */ ({}); for (const k of ['l', 't', 'r', 'b']) { const s = attr(e, k); c[k] = (s.endsWith('%') ? Number(s.slice(0, -1)) / 100 : Number(s || 0) / 100000) || 0; }
        const off = /** @type {any} */ (Object.fromEntries(Object.entries(c).map(([k, x]) => [k, Math.max(0, x)]))); if (!Object.values(off).some(Boolean)) continue;
        const blip = kid(e.parentElement, 'blip'); const hit = /** @type {any} */ (blip && Array.from(blip.attributes).find((a) => /** @type {any} */ (a).localName === 'embed')); const rel = hit && rels.find((r) => r.id === hit.value && !r.outside); if (!rel || !parts[rel.part]) continue;
        const key = rel.part + '|' + [off.l, off.t, off.r, off.b].join('|'); if (!made.has(key)) { const got = await cut(parts[rel.part], off); const part = got ? `word/media/beskuren${made.size + 1}.${got.ending}` : ''; if (got) parts[part] = got.bytes; made.set(key, part); await turns.next(); }
        const part = made.get(key); if (!part) continue; const id = 'rIdBeskuren' + (Array.from(made.keys()).indexOf(key) + 1); if (!rels.some((r) => r.id === id)) rels.push({ id, uri: rel.uri, kind: 'image', target: '/' + part, outside: false, part });
        hit.value = id; if (!FALLBACK(e)) count('cut', 1);
        // A side drawn out past the picture is a share of the picture as it now is.
        const wide = 1 - off.l - off.r; const high = 1 - off.t - off.b; for (const a of /** @type {any[]} */ (Array.from(e.attributes))) if (c[a.localName] !== undefined) { if (c[a.localName] < 0) a.value = String(Math.round((c[a.localName] / (/[lr]/.test(a.localName) ? wide : high)) * 100000)); else e.removeAttributeNode(a); } if (!e.attributes.length) e.remove();
      }
    }

    // ---- what points at a part left behind, and at someone's computer ----------------------------------------------------------------------
    /** An older drawing may have the address of its picture written out, with no relation. */
    function webless(/** @type {any} */ root, linked) {
      for (const e of every(root)) if (/^(?:imagedata|image|fill|stroke)$/.test(e.localName)) for (const a of /** @type {any[]} */ (Array.from(e.attributes))) if (/^(?:src|href|althref)$/.test(a.localName) && /^\s*(?:https?:)?\/\//i.test(a.value)) { linked.add(a.value.trim()); e.removeAttributeNode(a); }
    }
    function loosen(/** @type {any} */ root, lost) {
      if (!lost.size) return;
      for (const e of every(root)) {
        if (!root.contains(e)) continue; const hit = Array.from(e.attributes).filter((a) => (R.has(String(/** @type {any} */ (a).namespaceURI)) || /** @type {any} */ (a).localName === 'relid') && lost.has(/** @type {any} */ (a).value)); if (!hit.length) continue;
        // A link keeps its words, and a linked picture the one that is in the file.
        if (e.localName === 'hyperlink' || (e.localName === 'blip' && (attr(e, 'embed') && !lost.has(attr(e, 'embed')))) || (e.localName === 'imagedata' && Array.from(e.attributes).some((a) => !hit.includes(a) && (R.has(String(/** @type {any} */ (a).namespaceURI)) || /** @type {any} */ (a).localName === 'relid')))) { for (const a of hit) e.removeAttributeNode(a); continue; }
        // Another way to draw the same thing stands beside a newer one; a feature of its own has a frame that goes with it.
        const choice = above(e, 'Choice'); const other = choice && kid(choice.parentElement, 'Fallback'); if (other && other.children.length) { const both = choice.parentElement; while (other.firstChild) both.parentNode.insertBefore(other.firstChild, both); both.remove(); continue; }
        const ext = above(e, 'ext'); if (ext && attr(ext, 'uri')) { ext.remove(); continue; }
        e.remove();
      }
    }
    function pathless(/** @type {any} */ root, count) {
      let n = 0; const short = (s) => s.replace(PATH, () => { n++; return ''; });
      for (const e of every(root)) for (const a of /** @type {any[]} */ (Array.from(e.attributes))) if (a.value.length > 3 && a.namespaceURI !== 'http://www.w3.org/2000/xmlns/' && /[\\/]/.test(a.value)) { const s = short(a.value); if (s !== a.value) a.value = s; }
      // A field's code may be written in pieces: it is read from its beginning to its result, and written in the first of them.
      let code = /** @type {any[]} */ ([]); const end = () => { const s = code.map((x) => x.textContent).join(''); const now = short(s); if (now !== s) code.forEach((x, i) => { x.textContent = i ? '' : now; }); code = []; };
      for (const e of every(root)) { if (isW(e, 'instrText')) code.push(e); else if (isW(e, 'fldChar') && code.length) end(); } end();
      count('paths', n);
    }
    /** What a Word file must have for Word to open it, after what has been taken out. */
    function mend(/** @type {any} */ root) {
      for (const t of ofW(root, new Set(['tbl']))) if (!kids(t, 'tr').length && !kids(t, 'sdt').length && !kids(t, 'customXml').length) t.remove();
      for (const e of ofW(root, new Set(['sdt']))) { const c = kid(e, 'sdtContent'); if (root.contains(e) && c && !c.children.length) e.remove(); }
      for (const e of ofW(root, new Set(['tc', 'hdr', 'ftr', 'footnote', 'endnote', 'txbxContent'])).concat(['hdr', 'ftr'].includes(root.localName) ? [root] : [])) { const last = e.lastElementChild; if (!last || !(isW(last, 'p') || (e.localName !== 'tc' && isW(last, 'sdt')) || /^bookmark/.test(last.localName))) e.appendChild(root.ownerDocument.createElementNS(e.namespaceURI, (e.prefix ? e.prefix + ':' : '') + 'p')); }
      const starts = ofW(root, new Set(['bookmarkStart'])); const ends = ofW(root, new Set(['bookmarkEnd'])); const a = new Set(starts.map((e) => attr(e, 'id'))); const b = new Set(ends.map((e) => attr(e, 'id')));
      for (const e of starts) if (!b.has(attr(e, 'id'))) e.remove(); for (const e of ends) if (!a.has(attr(e, 'id'))) e.remove();
    }

    // ---- the whole ---------------------------------------------------------------------------------------------------------------------------
    /** @param {Record<string, Uint8Array>} parts */
    async function cleaned(parts) {
      const removed = /** @type {Record<string, number>} */ ({}); const count = (kind, n) => { if (n) removed[kind] = (removed[kind] || 0) + n; };
      const all = Object.keys(parts); const types = parse(parts['[Content_Types].xml']).documentElement; const names = new Set(); const name = (s) => { if (String(s || '').trim()) names.add(String(s).trim()); };
      if (all.some((n) => /vbaProject|vbaData|\/activeX\//i.test(n)) || every(types).some((e) => /macroEnabled|vbaProject|activeX/i.test(attr(e, 'ContentType')))) throw stopped('macros');
      if (all.some((n) => /^_xmlsignatures\//i.test(n))) throw stopped('signed');
      const first = relsOf(parts, ''); const main = (first.find((r) => r.kind === 'officeDocument') || { part: 'word/document.xml' }).part; if (!parts[main]) throw stopped('broken');

      // The file's own facts: only its title and language stay.
      const facts = { title: '', language: '' };
      for (const r of first) {
        if (r.kind === 'officeDocument') continue; const own = parts[r.part]; if (!own) continue;
        if (r.kind === 'core-properties') for (const e of every(parse(own).documentElement)) { const v = String(e.textContent).trim(); if (!v) continue; if (['title', 'language'].includes(e.localName)) facts[e.localName] = v; else if (['creator', 'lastModifiedBy'].includes(e.localName)) name(v); else if (['subject', 'description', 'keywords', 'category', 'contentStatus', 'identifier'].includes(e.localName)) count('facts', 1); }
        else if (r.kind === 'extended-properties') for (const e of every(parse(own).documentElement)) { const v = String(e.textContent).trim(); if (v && ['Manager', 'Company', 'HyperlinkBase'].includes(e.localName)) { if (e.localName === 'Manager') name(v); else count('facts', 1); } }
        else if (r.kind === 'custom-properties') count('facts', every(parse(own).documentElement).filter((e) => e.localName === 'property').length);
        else count(TOLD[r.kind] || 'other', 1);
      }

      const out = /** @type {Record<string, any>} */ ({}); const done = new Set([main]); const queue = [{ part: main, kind: 'officeDocument' }]; const notes = { footnote: new Set(), endnote: new Set() }; const beside = new Set(); const told = new Set(); let cropped = 0; let unseen = 0; const pieces = new Map(); let diagrams = ''; const late = []; const linked = new Set();
      const mainRels = relsOf(parts, main); const styles = mainRels.find((r) => r.kind === 'styles' && !r.outside); const styleHides = styles && parts[styles.part] ? hiddenStyles(parse(parts[styles.part]).documentElement) : () => null;
      const settings = mainRels.find((r) => r.kind === 'settings' && !r.outside);
      if (settings && parts[settings.part]) { const s = parse(parts[settings.part]).documentElement; const p = kid(s, 'documentProtection'); const w = kid(s, 'writeProtection'); if ((p && /^(1|true|on)$/i.test(attr(p, 'enforcement'))) || (w && (attr(w, 'hash') || attr(w, 'hashValue')))) throw stopped('locked'); }
      const people = mainRels.filter((r) => ['comments', 'people'].includes(r.kind) && parts[r.part]);
      for (const r of people) { const root = parse(parts[r.part]).documentElement; for (const e of every(root)) name(attr(e, 'author')); if (r.kind === 'comments') count('comments', kids(root, 'comment').length); }

      const rows = [];
      while (queue.length) {
        const { part, kind } = /** @type {any} */ (queue.shift()); const bytes = parts[part]; if (!bytes) throw stopped('broken');
        if (kind === 'image' || kind === 'font') { if (kind === 'image' && !sortOf(bytes)) unseen++; out[part] = kind === 'image' ? plain(bytes) : bytes; continue; }
        await turns.next(); const doc = parse(bytes); const root = /** @type {any} */ (doc.documentElement); const rels = relsOf(parts, part); const lost = new Set();
        for (const r of rels) {
          if (STOPS[r.kind]) throw stopped(STOPS[r.kind]);
          const known = KEPT.asked.has(r.kind) || KEPT.own.has(r.kind); let ok = known && (r.outside ? /^(https?:|mailto:|tel:|#)/i.test(r.target) && r.kind === 'hyperlink' : !!parts[r.part] || r.kind === 'hyperlink');
          // A drawing in SVG may say who made it: the same picture as PNG stands beside it.
          if (ok && r.kind === 'image' && /\.svgz?$/i.test(r.part)) ok = false; else if (!ok && known && r.outside) { if (r.kind === 'image' && /^\s*(?:https?:)?\/\//i.test(r.target)) linked.add(r.target.trim()); else count('paths', 1); }
          if (ok) continue; lost.add(r.id); if (!known && !SILENT.has(r.kind) && !told.has(r.part || part + r.id)) { told.add(r.part || part + r.id); count(TOLD[r.kind] || 'other', 1); }
        }
        // Names first, while they are there.
        for (const e of every(root)) { for (const a of /** @type {any[]} */ (Array.from(e.attributes))) if (a.localName === 'author' && (W.has(a.namespaceURI) || W.has(e.namespaceURI))) name(a.value); if (isW(e, 'permStart')) name(attr(e, 'ed')); }
        accept(root, count); fields(root, count, linked); await turns.next();
        for (const e of ofW(root, MARKS)) { const run = e.localName === 'commentReference' && isW(e.parentElement, 'r') ? e.parentElement : null; e.remove(); if (run && !Array.from(run.children).some((c) => c.localName !== 'rPr')) run.remove(); }
        unhide(root, styleHides, count); loosen(root, lost); webless(root, linked); pathless(root, count); await crop(root, parts, rels, pieces, count);
        if (kind === 'footnotes' || kind === 'endnotes') { const one = kind.slice(0, -1); for (const e of kids(root, one)) if (!attr(e, 'type') && !notes[one].has(attr(e, 'id'))) e.remove(); }
        mend(root);
        const walk = doc.createTreeWalker(root, 128 | 64); const odd = []; while (walk.nextNode()) odd.push(walk.currentNode); for (const n of odd) /** @type {any} */ (n).remove();
        const used = new Set();
        for (const e of every(root).concat(root)) {
          for (const a of /** @type {any[]} */ (Array.from(e.attributes))) { if (/^rsid/i.test(a.localName) || ['author', 'initials', 'dateUtc'].includes(a.localName) || (a.localName === 'date' && a.namespaceURI)) { e.removeAttributeNode(a); continue; } if (R.has(a.namespaceURI) || a.localName === 'relid') used.add(a.value); }
          if (isW(e, 'footnoteReference')) notes.footnote.add(attr(e, 'id')); else if (isW(e, 'endnoteReference')) notes.endnote.add(attr(e, 'id'));
          else if (e.localName === 'srcRect' && Array.from(e.attributes).some((a) => parseFloat(/** @type {any} */ (a).value) > 0) && !FALLBACK(e)) cropped++;
          else if (e.localName === 'imagedata' && ['croptop', 'cropbottom', 'cropleft', 'cropright'].some((k) => parseFloat(attr(e, k)) > 0) && !FALLBACK(e)) cropped++;
          if (isW(e) && NEVER.has(e.localName)) throw stopped('broken');
        }
        // What goes along beside the text: a page that shows the text does not show it.
        const wordsIn = (el) => { const s = every(el).filter((x) => x.localName === 't').map((x) => x.textContent).join('').replace(/\s+/g, ' ').trim(); if (s) beside.add(s); };
        if (kind === 'header' || kind === 'footer') for (const p of every(root).filter((x) => isW(x, 'p'))) wordsIn(p);
        else if (kind === 'officeDocument') { for (const b of every(root).filter((x) => isW(x, 'txbxContent'))) for (const p of every(b).filter((x) => isW(x, 'p'))) wordsIn(p); }
        else if (/^(chart|diagram)/.test(kind)) for (const e of every(root)) if ((e.localName === 't' || (e.localName === 'v' && above(e, 'strCache'))) && String(e.textContent).trim()) beside.add(String(e.textContent).trim());
        const xml = new XMLSerializer().serializeToString(root); out[part] = HEAD + xml; if (kind === 'diagramData') diagrams += xml;
        const go = rels.filter((r) => !lost.has(r.id) && (KEPT.own.has(r.kind) || used.has(r.id)));
        if (go.some((r) => r.kind === 'diagramDrawing')) late.push({ part, go }); rows.push({ part, go });
        for (const r of go) if (!r.outside && r.part && r.kind !== 'diagramDrawing' && !done.has(r.part) && parts[r.part]) { done.add(r.part); queue.push({ part: r.part, kind: r.kind }); }
        // The drawn picture of a diagram is pointed at from the diagram's data: it goes along only while that does.
        if (!queue.length) for (const x of late.splice(0)) for (const r of x.go.filter((y) => y.kind === 'diagramDrawing')) { if (!diagrams.includes(`relId="${r.id}"`)) { x.go.splice(x.go.indexOf(r), 1); continue; } if (!done.has(r.part) && parts[r.part]) { done.add(r.part); queue.push({ part: r.part, kind: r.kind }); } }
      }
      const relsXml = (list) => `${HEAD}<Relationships xmlns="${PACK}relationships">${list.map((r) => `<Relationship Id="${esc(r.id)}" Type="${esc(r.uri)}" Target="${esc(r.target)}"${r.outside ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
      for (const { part, go } of rows) if (go.length) out[relsName(part)] = relsXml(go);
      const top = [{ id: 'rId1', uri: (first.find((r) => r.kind === 'officeDocument') || {}).uri || 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', target: main, outside: false }];
      if (facts.title || facts.language) {
        top.push({ id: 'rId2', uri: PACK + 'relationships/metadata/core-properties', target: CORE, outside: false }); if (facts.title) beside.add(facts.title);
        out[CORE] = `${HEAD}<cp:coreProperties xmlns:cp="${PACK}metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">${Object.entries(facts).filter(([, v]) => v).map(([k, v]) => `<dc:${k}>${esc(v)}</dc:${k}>`).join('')}</cp:coreProperties>`;
      }
      out['_rels/.rels'] = relsXml(top);
      const kinds = every(types).filter((e) => (e.localName === 'Default' && !/^(bin|vml)$/i.test(attr(e, 'Extension'))) || (e.localName === 'Override' && attr(e, 'PartName').slice(1) !== CORE && out[resolve('', attr(e, 'PartName'))])).map((e) => (e.localName === 'Default' ? `<Default Extension="${esc(attr(e, 'Extension'))}" ContentType="${esc(attr(e, 'ContentType'))}"/>` : `<Override PartName="${esc(attr(e, 'PartName'))}" ContentType="${esc(attr(e, 'ContentType'))}"/>`));
      for (const x of ['png', 'jpeg']) if (Object.keys(out).some((n) => n.startsWith('word/media/beskuren') && n.endsWith('.' + x)) && !kinds.some((k) => k.toLowerCase().startsWith(`<default extension="${x}"`))) kinds.unshift(`<Default Extension="${x}" ContentType="image/${x}"/>`);
      const entries = Object.assign({ '[Content_Types].xml': `${HEAD}<Types xmlns="${PACK}content-types">${kinds.join('')}${out[CORE] ? `<Override PartName="/${CORE}" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` : ''}</Types>` }, out);
      count('names', names.size); count('linked', linked.size);
      return { bytes: new Uint8Array(await (await zip.createZip(entries)).arrayBuffer()), stop: '', removed, cropped, unseen, beside: Array.from(beside) };
    }

    /** What was made of each file, by its bytes, so that the dialog and the making do the work once. @type {WeakMap<Uint8Array, Promise<any>>} */
    const made = new WeakMap();
    /**
     * @param {Uint8Array} bytes @returns {Promise<{bytes: Uint8Array|null, stop: string, removed: Record<string, number>, cropped: number, unseen: number, beside: string[]}>}
     */
    function clean(bytes) {
      const was = made.get(bytes); if (was) return was;
      const run = (async () => {
        const no = (stop) => ({ bytes: null, stop, removed: {}, cropped: 0, unseen: 0, beside: [] });
        // The older .doc and a file locked by a password are both of the older container; the second says so in it.
        if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return no(new TextDecoder('latin1').decode(bytes.subarray(0, 4 * 1024 * 1024)).includes('E\0n\0c\0r\0y\0p\0t\0e\0d\0P\0a\0c\0k\0a\0g\0e') ? 'locked' : 'old');
        const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048)); if (/^\s*\{\\rtf/.test(head) || (/^[^<]{0,3}</.test(head) && /opendocument/.test(head))) return no('kind');
        try { const parts = await zip.readZip(bytes); return parts.mimetype && !parts['[Content_Types].xml'] ? await odt.cleaned(parts, { parse, stopped, PATH, HEAD, plain, sortOf, cut, zip }) : await cleaned(parts); } catch (err) { const stop = /** @type {any} */ (err).stop; if (!stop) D.log('word-clean', err); return no(stop || 'broken'); }
      })();
      made.set(bytes, run); return run;
    }
    /** The file as a page may read it: the cleaned copy, or the file itself when it cannot be cleaned. @param {Uint8Array} bytes @returns {Promise<Uint8Array>} */
    const readable = async (bytes) => (await clean(bytes)).bytes || bytes;
    const KINDS = ['comments', 'changes', 'hidden', 'cut', 'names', 'facts', 'embedded', 'custom', 'paths', 'linked', 'other'];
    /** What a file holds beside its text, as a list in words. @param {{removed: Record<string, number>}} got @returns {string} */
    const listWords = (got) => KINDS.filter((k) => got.removed[k]).map((k) => D.t('wordclean.' + k, { n: got.removed[k] })).join(', ');
    /** What was taken out, in words; '' when nothing was. @param {{removed: Record<string, number>}} got @returns {string} */
    const removedWords = (got) => { const what = listWords(got); return what ? D.t('wordclean.removed', { what }) : ''; };
    /** What is still in the copy that a reader does not see, in words. @param {any} got @returns {string} */
    const still = (got) => [got.cropped ? D.t('wordclean.cropped', { n: got.cropped }) : '', got.unseen ? D.t('wordclean.unseen', { n: got.unseen }) : ''].filter(Boolean).join(' ');
    /** What a person is to know of a cleaned copy: what was taken out, and what goes along that a page of the text does not show. @param {any} got @returns {string} */
    const told = (got) => [removedWords(got) || D.t('wordclean.nothing'), got.beside.length ? D.t('wordclean.beside', { n: got.beside.length }) : '', still(got)].filter(Boolean).join(' ');
    /** Why a file does not go along. @param {string} stop @param {string} name */
    const stopWords = (stop, name) => D.t('wordclean.stop.' + stop, { name });
    return { clean, readable, listWords, still, removedWords, told, stopWords, KINDS };
  });
})();
