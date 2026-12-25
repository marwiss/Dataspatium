// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An ordinary Word file's headings, and a copy of the file with bookmarks set (P-1266, P-1267). `read(bytes)` gives the parts of the
 * document: each heading with its level, its text and what stands under it until the next heading, with the paragraphs and table rows
 * there. `tag(bytes, marks, options)` gives a new file where each mark is a bookmark round its part, and nothing else is changed: the
 * marks are set into the document's own XML at the places read, and every other part of the file is taken over byte for byte. With
 * `customXml` the copy has that as a part of its own too (Lantmäteriet's Planbeskrivning 2.0).
 *
 * A heading is a paragraph whose style is a heading or has an outline level. A file without any is read by its looks: short lines
 * all in bold, which are told as `guessed`, since that is no more than a guess. Deleted text, field codes and text boxes are left out.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/word-tags', ['platform/storage/zip', 'platform/turns', 'platform/text'], (zip, turns, text) => {
    const DOC = 'word/document.xml'; const STYLES = 'word/styles.xml'; const RELS = 'word/_rels/document.xml.rels'; const TYPES = '[Content_Types].xml';
    const MAX_XML = 64 * 1024 * 1024; const MOST = 5000;
    const clean = (s) => String(s || '').replace(/[\s\u00a0]+/g, ' ').trim();
    const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w.-]+:)?([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
    /** What is no text of the document: deleted text, field codes, text boxes, and the older drawing of what is drawn already. */
    const GONE = new Set(['del', 'moveFrom', 'instrText', 'delText', 'delInstrText', 'Fallback', 'txbxContent', 'pict', 'object']);
    const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    const plain = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e] || all));
    const attr = (s, name) => { const m = new RegExp(`(?:^|[\\s:])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? plain(m[1] !== undefined ? m[1] : m[2]) : ''; };
    const off = (a) => /^(0|false|off|none)$/i.test(attr(a, 'val'));

    /** Each heading style's level, and which styles are bold all through and which are the table of contents. @param {string} xml */
    function stylesOf(xml) {
      const own = new Map(); let s = /** @type {any} */ (null);
      for (const m of xml.matchAll(TOKEN)) {
        const [name, a] = [m[3], m[4] || '']; if (!name) continue;
        if (name === 'style') { if (m[1]) s = null; else if (!attr(a, 'type') || attr(a, 'type') === 'paragraph') { s = { level: null, name: '', based: '', bold: null }; own.set(attr(a, 'styleId'), s); } continue; }
        if (!s || m[1]) continue;
        if (name === 'name') s.name = attr(a, 'val').toLowerCase(); else if (name === 'basedOn') s.based = attr(a, 'val'); else if (name === 'outlineLvl') s.level = Number(attr(a, 'val')) < 9 ? Number(attr(a, 'val')) + 1 : 0; else if (name === 'b') s.bold = !off(a);
      }
      const NAME = /^(?:heading|rubrik|overskrift|otsikko|fyrirsögn)\s*(\d)/;
      return (id) => {
        const out = { level: 0, bold: false, toc: false }; let level = /** @type {number|null} */ (null); let bold = /** @type {boolean|null} */ (null);
        if (!own.has(id)) { const m = /^(?:heading|rubrik|overskrift|otsikko)\s*(\d)$/i.exec(id || ''); if (m) out.level = Number(m[1]); return out; }
        for (let at = id, n = 0; own.has(at) && n < 12; at = own.get(at).based, n++) {
          const x = own.get(at); const m = NAME.exec(x.name); if (/^(toc |innehåll|table of|title$|titel$)/.test(x.name) && !n) { out.toc = true; return out; }
          if (level === null) level = x.level !== null ? x.level : m ? Number(m[1]) : null; if (bold === null) bold = x.bold;
        }
        out.level = level || 0; out.bold = !!bold; return out;
      };
    }

    /**
     * The document's own paragraphs and tables in order, with where each stands in the XML. Paragraphs within content controls count,
     * except those of a table of contents. @param {string} xml @param {(id: string) => {level: number, bold: boolean, toc: boolean}} styleOf
     */
    async function blocksOf(xml, styleOf) {
      if (/<!DOCTYPE|<!ENTITY/i.test(xml.slice(0, 4096))) throw new Error(D.t('plan.delivery.err.doctype'));
      const turn = turns.pace(); const blocks = /** @type {any[]} */ ([]); const names = /** @type {string[]} */ ([]); const stack = /** @type {string[]} */ ([]); let most = 0; let prefix = 'w'; let count = 0;
      let gone = 0; let toc = 0; let inBody = false; let p = /** @type {any} */ (null); let table = /** @type {any} */ (null); let depth = 0; let row = /** @type {any} */ (null); let cell = /** @type {any} */ (null); let run = /** @type {any} */ (null); let inText = false; let last = 0; let runs = 0; let tocs = /** @type {boolean[]} */ ([]);
      const say = (s) => { if (gone || !p) return; p.text += s; if (cell) cell.text += s; if (run && s.trim()) { if (run.bold === null ? !p.style.bold : !run.bold) p.bold = false; p.any = true; } };
      const token = new RegExp(TOKEN);
      for (let m = token.exec(xml); m; m = token.exec(xml)) {
        if (++count % 2000 === 0 && turn.due()) await turn.rest();
        if (inText && m.index > last) say(plain(xml.slice(last, m.index))); last = token.lastIndex;
        const name = m[3]; if (!name) continue; const [close, a, self] = [!!m[1], m[4] || '', !!m[5]]; const end = last;
        if (!close) {
          if (name === 'bookmarkStart') { names.push(attr(a, 'name')); most = Math.max(most, Number(attr(a, 'id')) || 0); }
          if (name === 'bookmarkEnd') most = Math.max(most, Number(attr(a, 'id')) || 0);
          if (name === 'document') prefix = (m[2] || '').replace(':', '');
          if (name === 'body') { inBody = true; if (!self) stack.push(name); continue; }
          if (GONE.has(name)) { if (!self) gone++; }
          else if (inBody && !gone) {
            if (name === 'sdt' && !self) tocs.push(false);
            else if (name === 'docPartGallery' && /table of contents/i.test(attr(a, 'val')) && tocs.length) { if (!tocs[tocs.length - 1]) { tocs[tocs.length - 1] = true; toc++; } }
            else if (name === 'tbl' && !self) { if (!depth++) table = { kind: 'tbl', from: m.index, to: 0, rows: [] }; }
            else if (name === 'tr' && depth === 1) { row = { from: m.index, to: 0, cells: [], header: false }; if (!self) table.rows.push(row); }
            else if (name === 'tblHeader' && depth === 1 && row) row.header = !off(a);
            else if (name === 'tc' && depth === 1 && !self) { cell = { text: '', from: 0, to: 0 }; row.cells.push(cell); }
            else if (name === 'p') {
              p = { kind: 'p', from: m.index, to: end, in: end, text: '', style: styleOf(''), level: null, bold: true, any: false, toc: toc > 0 }; if (cell && !cell.from) cell.from = self ? m.index : end;
              if (self) { if (cell) cell.to = m.index; if (!depth) blocks.push(p); p = null; }
            } else if (p && name === 'pStyle') p.style = styleOf(attr(a, 'val')); else if (p && name === 'outlineLvl' && stack[stack.length - 1] === 'pPr') p.level = Number(attr(a, 'val')) < 9 ? Number(attr(a, 'val')) + 1 : 0;
            else if (name === 'r' && !self) { run = { bold: null }; runs++; } else if (name === 'b' && run && stack[stack.length - 1] === 'rPr') run.bold = !off(a);
            else if (name === 't') inText = !self; else if (/^(tab|br|cr)$/.test(name) && p && run) say(' ');
          }
          if (!self) stack.push(name); continue;
        }
        stack.pop();
        if (GONE.has(name)) { gone = Math.max(0, gone - 1); continue; } if (gone) continue;
        if (name === 'body') { inBody = false; continue; }
        if (name === 'sdt') { if (tocs.pop()) toc--; } else if (name === 't') inText = false; else if (name === 'r') run = null;
        else if (name === 'pPr' && p) { p.in = end; if (cell && cell.from && cell.from < end && cell.from >= p.from) cell.from = end; }
        else if (name === 'p' && p) { p.to = end; if (cell) { cell.to = m.index; cell.text += '\n'; } if (!depth) blocks.push(p); p = null; }
        else if (name === 'tc' && depth === 1) cell = null; else if (name === 'tr' && depth === 1 && row) { row.to = end; row = null; }
        else if (name === 'tbl' && depth && !--depth) { table.to = end; blocks.push(table); table = null; }
      }
      if (!blocks.length || !runs) throw new Error(D.t('import.err.docx'));
      for (const b of blocks) if (b.kind === 'p') { b.text = clean(b.text); b.bold = b.bold && b.any; } else for (const r of b.rows) for (const c of r.cells) c.text = clean(c.text);
      return { blocks, names: names.filter(Boolean), most, prefix };
    }

    /**
     * The parts of a Word file. @param {Uint8Array} bytes
     * @returns {Promise<{parts: Array<{title: string, level: number, path: string[], from: number, to: number, text: string, body: boolean, blocks: any[], names: string[]}>, guessed: boolean, names: string[], signed: boolean, tagged: boolean}>}
     *   from and to are places in the document's XML, for `tag`; path the headings above; body whether anything but headings stands under it; names the
     *   bookmarks that begin at the heading; signed the file has a digital signature, which a copy does not keep; tagged it is a planbeskrivning already
     */
    async function read(bytes) {
      const files = await unpack(bytes); const decode = (n) => (files[n] ? new TextDecoder().decode(files[n]) : '');
      const xml = decode(DOC); const { blocks, names } = await blocksOf(xml, stylesOf(decode(STYLES))); const heads = [];
      const level = (b) => (b.kind !== 'p' || b.toc || b.style.toc || !b.text ? 0 : b.level !== null ? b.level : b.style.level);
      blocks.forEach((b, i) => { const l = level(b); if (l) heads.push({ i, l }); });
      const guessed = !heads.length; if (guessed) blocks.forEach((b, i) => { if (b.kind === 'p' && !b.toc && !b.style.toc && b.bold && b.text.length > 1 && b.text.length <= 90 && !/[.,;:!]$/.test(b.text)) heads.push({ i, l: 2 }); });
      if (heads.length > MOST) heads.length = MOST; const above = /** @type {Array<{l: number, title: string}>} */ ([]);
      const parts = heads.map(({ i, l }, k) => {
        const next = k + 1 < heads.length ? heads[k + 1].i : blocks.length; const own = blocks.slice(i + 1, next); const title = blocks[i].text; while (above.length && above[above.length - 1].l >= l) above.pop(); const path = above.map((x) => x.title); above.push({ l, title });
        const last = own.length ? own[own.length - 1] : blocks[i]; const before = i ? blocks[i - 1].to : 0; const head = xml.slice(before, blocks[i].to);
        const words = own.flatMap((b) => (b.kind === 'p' ? [b.text] : b.rows.map((r) => r.cells.map((c) => c.text).join(' ')))).filter(Boolean);
        return { title, level: l, path, from: blocks[i].from, to: last.to, text: [title].concat(words).join('\n'), body: words.length > 0, blocks: own, names: Array.from(head.matchAll(/<(?:[\w.-]+:)?bookmarkStart\b([^>]*)>/g)).map((m) => attr(m[1], 'name')).filter((n) => n && !n.startsWith('_')) };
      });
      const custom = Object.keys(files).filter((n) => /^customXml\/item\d+\.xml$/i.test(n)); const tagged = custom.some((n) => /geodatakatalog\/planbeskrivning\/v\d/.test(decode(n).slice(0, 4096)));
      return { parts, guessed, names, signed: Object.keys(files).some((n) => /^_xmlsignatures\//i.test(n)), tagged };
    }
    /** @param {Uint8Array} bytes @returns {Promise<Record<string, Uint8Array>>} */
    async function unpack(bytes) {
      const files = await zip.readZip(bytes, { filter: (e) => { if (e.originalSize > 512 * 1024 * 1024) throw new Error(D.t('import.err.docx')); return !e.name.endsWith('/'); } });
      if (!files[DOC] || files[DOC].byteLength > MAX_XML) throw new Error(D.t('import.err.docx')); return files;
    }

    const CUSTOM = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXml'; const RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    /** A custom XML part with what the package needs to know of it. @param {Record<string, any>} files changed in place @param {string} xml */
    function withPart(files, xml) {
      const text8 = (n) => (files[n] ? new TextDecoder().decode(files[n]) : ''); let n = 1; while (files[`customXml/item${n}.xml`] || files[`customXml/itemProps${n}.xml`]) n++;
      const id = '{' + crypto.randomUUID().toUpperCase() + '}'; const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
      files[`customXml/item${n}.xml`] = xml;
      files[`customXml/itemProps${n}.xml`] = `${head}<ds:datastoreItem ds:itemID="${id}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs/></ds:datastoreItem>`;
      files[`customXml/_rels/item${n}.xml.rels`] = `${head}<Relationships xmlns="${RELATIONS}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/customXmlProps" Target="itemProps${n}.xml"/></Relationships>`;
      const rels = text8(RELS) || `${head}<Relationships xmlns="${RELATIONS}"></Relationships>`; const used = new Set(Array.from(rels.matchAll(/\bId\s*=\s*["']([^"']+)["']/g)).map((m) => m[1])); let r = 1; while (used.has('rId' + r)) r++;
      const relation = `<Relationship Id="rId${r}" Type="${CUSTOM}" Target="../customXml/item${n}.xml"/>`;
      files[RELS] = /<\/Relationships>\s*$/.test(rels) ? rels.replace(/<\/Relationships>\s*$/, relation + '</Relationships>') : rels.replace(/<Relationships\b([^>]*)\/>\s*$/, `<Relationships$1>${relation}</Relationships>`);
      let types = text8(TYPES); if (!/<Default\b[^>]*\bExtension\s*=\s*["']xml["']/i.test(types)) types = types.replace(/<\/Types>/, `<Override PartName="/customXml/item${n}.xml" ContentType="application/xml"/></Types>`);
      files[TYPES] = types.replace(/<\/Types>/, `<Override PartName="/customXml/itemProps${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/></Types>`);
    }
    /**
     * A copy of the file with the marks as bookmarks; the file given is not changed.
     * @param {Uint8Array} bytes @param {Array<{name: string, from: number, to: number}>} marks places from `read` of the same bytes @param {{customXml?: string}} [o]
     * @returns {Promise<Uint8Array>}
     */
    async function tag(bytes, marks, o = {}) {
      const files = /** @type {Record<string, any>} */ (await unpack(bytes)); const xml = new TextDecoder().decode(files[DOC]); const { names, most, prefix } = await blocksOf(xml, () => ({ level: 0, bold: false, toc: false }));
      const had = new Set(names.map((n) => n.toLowerCase())); const puts = /** @type {Array<{at: number, order: number, text: string}>} */ ([]); const w = prefix ? prefix + ':' : '';
      marks.forEach((m, i) => {
        if (!m.name || m.name.length > 40 || had.has(m.name.toLowerCase()) || !(m.from >= 0 && m.to >= m.from && m.to <= xml.length)) throw new Error(D.t('wordtags.err.mark', { name: m.name })); had.add(m.name.toLowerCase());
        const id = most + 1 + i; const a = (n) => (prefix ? prefix + ':' + n : n);
        puts.push({ at: m.from, order: 1, text: `<${w}bookmarkStart ${a('id')}="${id}" ${a('name')}="${text.escapeHtml(m.name)}"/>` }, { at: m.to, order: m.to === m.from ? 2 : 0, text: `<${w}bookmarkEnd ${a('id')}="${id}"/>` });
      });
      puts.sort((p, q) => p.at - q.at || p.order - q.order); const out = []; let at = 0; for (const p of puts) { out.push(xml.slice(at, p.at), p.text); at = p.at; } out.push(xml.slice(at));
      files[DOC] = out.join(''); if (o.customXml) withPart(files, o.customXml);
      // A signature was of the file as it was: the copy does without it.
      if (Object.keys(files).some((n) => /^_xmlsignatures\//i.test(n))) {
        for (const n of Object.keys(files)) if (/^_xmlsignatures\//i.test(n)) delete files[n]; const root = '_rels/.rels';
        if (files[root]) files[root] = new TextDecoder().decode(files[root]).replace(/<Relationship\b[^>]*digital-signature\/origin[^>]*\/>/g, ''); files[TYPES] = (typeof files[TYPES] === 'string' ? files[TYPES] : new TextDecoder().decode(files[TYPES])).replace(/<Override\b[^>]*_xmlsignatures[^>]*\/>/g, '');
      }
      const made = await zip.createZip(files); return new Uint8Array(made instanceof Blob ? await made.arrayBuffer() : made);
    }
    return { read, tag };
  });
})();
