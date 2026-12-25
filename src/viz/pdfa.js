// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every PDF the app makes itself, as PDF/A-2b for archiving (ISO 19005-2; P-435, P-437): documents, reports, drawings, plan
 * sheets, labels, contact sheets and charts all make their jsPDF document with create() and their file with finish().
 *
 * create() embeds Liberation Sans (metrically Helvetica) and, when code is set, Liberation Mono (Courier) in place of the PDF
 * standard fonts, which PDF/A does not allow: only the faces and the characters that are used, with their Unicode values.
 * finish() writes jsPDF's file again with what PDF/A asks for and jsPDF leaves out: XMP metadata, an sRGB output intent, file
 * ids, the print flag of links and the resources of form objects. The finished file is then inspected, and only a file without a
 * fault says that it is PDF/A; another is still saved, without that claim, and the person is told. No file is attached to a PDF
 * here, so part 3 of the standard is not needed.
 *
 * The file also names its language, asks for its title in the window's bar and has bookmarks from the headings it is given.
 * Documents and reports also have a structure for screen readers (viz/pdf-tags). Such a file says that it is
 * PDF/UA-1 as well, but only when the inspection finds nothing against it: every picture has an alternative text, no character
 * was missing, all is marked. veraPDF judges the same files in .github/workflows/tests.yml ([pdfa]).
 *
 * A plan sheet's page can be tens of megabytes of operators, so the page is let run between small pieces of the work: jsPDF is asked
 * for a file without its pages' operators, which are inspected, compressed by the browser and written here piece by piece, and the
 * file is a list of byte pieces, never one string.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/pdfa', ['platform/text', 'viz/pdf-tags'], (textTools, structure) => {
    /** What a file may say besides PDF/A. */
    const claims = { ua: true };
    /** The faces: the key that faceOf gives, the font's name in the file (a subset's tag first) and the asset. */
    const FACES = {
      normal: ['DSPAAA+LiberationSans', 'pdfjs/standard_fonts/LiberationSans-Regular.ttf'],
      bold: ['DSPAAB+LiberationSans-Bold', 'pdfjs/standard_fonts/LiberationSans-Bold.ttf'],
      italic: ['DSPAAC+LiberationSans-Italic', 'pdfjs/standard_fonts/LiberationSans-Italic.ttf'],
      bolditalic: ['DSPAAD+LiberationSans-BoldItalic', 'pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf'],
      mono: ['DSPAAE+LiberationMono', 'liberation-mono/LiberationMono-Regular.ttf'],
    };
    const PROFILE = 'icc-srgb/sRGB-v2-magic.icc';
    /** PDF/A-2's limits (6.1.13): nested graphics states and the side of a page in points. */
    const MAX_NESTING = 28; const MIN_SIDE = 3; const MAX_SIDE = 14400;
    /** The characters each document could not set: document -> their number. @type {WeakMap<any, number>} */
    const missing = new WeakMap();
    /** The faces' and the profile's bytes as binary strings, kept after the first PDF. @type {Map<string, Promise<string>>} */
    const kept = new Map();

    /** The characters worked on at a time, and the milliseconds of work before the page is let run. */
    const PIECE = 65536; const SLICE_MS = 16;
    /** A turn for the page, through a message: a timer would wait longer, and a second at a time in a tab in the background. */
    const breathe = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); resolve(undefined); }; c.port2.postMessage(0); });
    /** @typedef {() => Promise<void>|void} Pause @returns {Pause} */
    function pacer() { let since = performance.now(); return () => (performance.now() - since < SLICE_MS ? undefined : breathe().then(() => { since = performance.now(); })); }

    /** Bytes as a string with one character per byte. @param {Uint8Array} bytes @returns {string} */
    function binary(bytes) {
      const parts = [];
      for (let i = 0; i < bytes.length; i += 32768) parts.push(String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(i, i + 32768))));
      return parts.join('');
    }
    /** @param {string} text @returns {Uint8Array<ArrayBuffer>} */
    function bytesOf(text) {
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
      return out;
    }
    /** @param {string} name @returns {Promise<string>} */
    function asset(name) {
      let got = kept.get(name);
      if (!got) { got = D.assets.load(name).then((b) => binary(new Uint8Array(b))); kept.set(name, got); got.catch(() => kept.delete(name)); }
      return got;
    }
    async function library() {
      if (!globalThis.jspdf) await D.assets.loadVendorScript('vendor/jspdf/jspdf.umd.min.js');
      return globalThis.jspdf.jsPDF;
    }

    // ---- type -------------------------------------------------------------------------------------------------------------
    const isMono = (family) => /mono|courier|consolas|terminal|fixed/i.test(String(family));
    /** The face for a family, a style and a weight as jsPDF and svg2pdf give them (`600normal`, `bolditalic`). */
    function faceOf(family, style, weight, mono) {
      if (mono && isMono(family)) return 'mono';
      const s = `${style || ''} ${weight || ''}`.toLowerCase();
      const bold = /bold/.test(s) || Number((/\d{3}/.exec(s) || [0])[0]) >= 600; const italic = /italic|oblique/.test(s);
      return bold ? (italic ? 'bolditalic' : 'bold') : (italic ? 'italic' : 'normal');
    }
    /** Characters that a typeface may lack and that another one stands for without loss. */
    const STAND_INS = { '\t': '    ', '\u2010': '-', '\u2011': '-', '\u2212': '\u2013', '\u25a1': '?' };
    const has = (map, ch) => ch.length === 1 && !!map[ch.charCodeAt(0)];
    /**
     * A text in the characters of a face: jsPDF drops one the face lacks, or all that follows it. Spaces and hyphens of other kinds
     * become plain ones, marks that take no room go, and what is left is a square (counted, so that finish can tell).
     * @param {string} text @param {Record<number, number>} map the face's characters @param {() => void} [lost] @returns {string}
     */
    function settable(text, map, lost) {
      let out = '';
      for (const ch of String(text).normalize('NFC')) {
        if (has(map, ch)) out += ch;
        else if (STAND_INS[ch] && ch !== '\u25a1' && Array.from(STAND_INS[ch]).every((c) => has(map, c))) out += STAND_INS[ch];
        else if (/\s/.test(ch)) out += ' ';
        else if (/[\p{Cc}\p{Cf}\p{Mn}\ufe00-\ufe0f]/u.test(ch)) continue;
        else { out += has(map, '\u25a1') ? '\u25a1' : STAND_INS['\u25a1']; if (lost) lost(); }
      }
      return out;
    }

    /**
     * A jsPDF document whose text is set in embedded typefaces, whatever family the drawing code names.
     * @param {any} options jsPDF's own @param {{mono?: boolean}} [extra] `mono` when the text has code or another monospaced part
     * @returns {Promise<any>}
     */
    async function create(options, extra = {}) {
      const JsPDF = await library();
      const mono = !!extra.mono;
      const names = Object.keys(FACES).filter((k) => mono || k !== 'mono');
      const data = await Promise.all(names.map((k) => asset(FACES[k][1])));
      const doc = new JsPDF(Object.assign({ compress: true }, options, { putOnlyUsedFonts: true }));
      names.forEach((k, i) => { doc.addFileToVFS(k + '.ttf', data[i]); doc.addFont(k + '.ttf', FACES[k][0], 'normal'); });
      const setFont = doc.setFont;
      doc.setFont = function (family, style, weight) { return setFont.call(doc, FACES[faceOf(family, style, weight, mono)][0], 'normal'); };
      const getFont = doc.internal.getFont;
      doc.internal.getFont = function (family, style, weight) { return family || style ? getFont.call(doc, FACES[faceOf(family, style, weight, mono)][0], 'normal') : getFont.call(doc); };
      doc.setFont('helvetica', 'normal');
      doc.internal.events.subscribe('preProcessText', (payload) => {
        const font = payload.mutex.fonts[payload.mutex.activeFontKey];
        const map = font.metadata.cmap.unicode.codeMap;
        const lost = () => missing.set(doc, (missing.get(doc) || 0) + 1);
        const one = (v) => (Array.isArray(v) ? [settable(v[0], map, lost)].concat(v.slice(1)) : settable(v, map, lost));
        payload.text = Array.isArray(payload.text) ? payload.text.map(one) : one(payload.text);
      });
      return doc;
    }

    // ---- the file ---------------------------------------------------------------------------------------------------------
    /**
     * An object of the file: `head` its dictionary, `data` its stream as it is stored (one character per byte, or pieces of bytes), null
     * without one, and `raw` a stream's text before it was compressed, when that is known: whole, or a page's operators line by line.
     * @typedef {{head: string, data: string|Uint8Array[]|null, raw?: string|string[]}} Item
     */
    /**
     * The objects of a PDF with one plain cross-reference table, by their number.
     * @param {string} pdf one character per byte @returns {{objects: Map<number, Item>, trailer: string}}
     */
    function read(pdf) {
      const end = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(pdf.slice(-64));
      const table = end && /^xref\n0 (\d+)\n/.exec(pdf.slice(Number(end[1]), Number(end[1]) + 32));
      if (!end || !table) throw new Error('PDF: no cross-reference table');
      const first = Number(end[1]) + table[0].length; const count = Number(table[1]);
      const starts = [];
      for (let n = 1; n < count; n++) starts.push([Number(pdf.slice(first + n * 20, first + n * 20 + 10)), n]);
      starts.sort((a, b) => a[0] - b[0]);
      const objects = new Map();
      starts.forEach(([at, n], i) => {
        const body = pdf.slice(at, i + 1 < starts.length ? starts[i + 1][0] : Number(end[1]));
        const open = `${n} 0 obj\n`; const close = body.lastIndexOf('\nendobj');
        if (!body.startsWith(open) || close < 0) throw new Error('PDF: object ' + n + ' is not where the table says');
        const cut = body.indexOf('\nstream\n'); const last = body.lastIndexOf('\nendstream');
        const stream = cut >= 0 && last > cut;
        objects.set(n, { head: body.slice(open.length, stream ? cut : close), data: stream ? body.slice(cut + 8, last) : null });
      });
      return { objects, trailer: pdf.slice(first + count * 20, pdf.lastIndexOf('startxref')) };
    }
    /** A text, or lines, in pieces that are not much longer than PIECE. @param {string|string[]} text @returns {Generator<string>} */
    function* pieces(text) {
      if (typeof text === 'string') { for (let i = 0; i < text.length; i += PIECE) yield text.slice(i, i + PIECE); return; }
      let held = []; let size = 0; let lead = '';
      for (const line of text) {
        held.push(line); size += String(line).length + 1;
        if (size >= PIECE) { yield* pieces(lead + held.join('\n')); held = []; size = 0; lead = '\n'; }
      }
      if (held.length) yield* pieces(lead + held.join('\n'));
    }
    /**
     * Bytes through one of the browser's streams, which work beside the page. @param {Iterable<string>} text @param {any} through
     * @param {Pause} pause @param {(bytes: Uint8Array) => any} take is given what comes out, in order
     */
    async function pipe(text, through, pause, take) {
      const out = through.readable.getReader(); const into = through.writable.getWriter();
      const feed = async () => { for (const piece of text) { await into.write(bytesOf(piece)); await pause(); } await into.close(); };
      const drain = async () => { for (;;) { const { done, value } = await out.read(); if (done) return; await take(value); } };
      await Promise.all([feed(), drain()]);
    }
    /** Compress the streams that jsPDF left as they are; a picture stays as it came. @param {Map<number, Item>} objects @param {Pause} pause */
    async function deflate(objects, pause) {
      for (const o of objects.values()) {
        if (o.data === null || /\/Filter\b|\/Subtype \/Image\b/.test(o.head)) continue;
        /** @type {Uint8Array[]} */ const bytes = [];
        if (o.raw === undefined) o.raw = /** @type {string} */ (o.data);
        await pipe(pieces(o.raw), new CompressionStream('deflate'), pause, (b) => { bytes.push(b); });
        o.data = bytes;
        o.head = o.head.replace(/\/Length \d+/, '/Length ' + bytes.reduce((n, b) => n + b.length, 0)).replace(/>>$/, '/Filter /FlateDecode\n>>');
      }
    }
    /**
     * The file in pieces of bytes. @param {Map<number, Item>} objects @param {string} trailer the dictionary @param {Pause} pause
     * @returns {Promise<Uint8Array<ArrayBuffer>[]>}
     */
    async function write(objects, trailer, pause) {
      /** @type {any[]} */ const out = []; let at = 0; let held = '';
      const put = (text) => { held += text; at += text.length; };
      const flush = async () => { for (const piece of pieces(held)) { out.push(bytesOf(piece)); await pause(); } held = ''; };
      put('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
      const count = objects.size + 1; const rows = ['0000000000 65535 f \n'];
      for (let n = 1; n < count; n++) {
        const o = objects.get(n);
        if (!o) throw new Error('PDF: object ' + n + ' is missing');
        rows.push(String(at).padStart(10, '0') + ' 00000 n \n');
        put(`${n} 0 obj\n${o.head}`);
        if (o.data !== null) {
          put('\nstream\n');
          await flush();
          if (typeof o.data === 'string') { put(o.data); await flush(); } else for (const b of o.data) { out.push(b); at += b.length; }
          put('\nendstream');
        }
        put('\nendobj\n');
        if (held.length > PIECE) await flush();
      }
      const start = at;
      put(`xref\n0 ${count}\n${rows.join('')}trailer\n${trailer}\nstartxref\n${start}\n%%EOF\n`);
      await flush();
      return out;
    }
    /** A text string of a PDF dictionary, in UTF-16 whatever it holds. */
    const pdfText = (s) => '<FEFF' + Array.from({ length: s.length }, (_v, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase() + '>';
    /** A title in one line, without the characters that XML does not allow. */
    const clean = (s) => String(s || '').replace(/[\ud800-\udfff]/gu, '\ufffd').replace(/[\x00-\x1f\x7f\ufffe\uffff]+/g, ' ').trim();
    /** The XMP packet, in UTF-8 as a binary string. */
    function xmp(info, claim, ua) {
      const property = (name, type, about) => `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${name}</pdfaProperty:name><pdfaProperty:valueType>${type}</pdfaProperty:valueType><pdfaProperty:category>internal</pdfaProperty:category><pdfaProperty:description>${about}</pdfaProperty:description></rdf:li>`;
      // PDF/A knows the names of PDF/UA only when the file describes them.
      const uaWords = ua ? `<rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/"><pdfuaid:part>1</pdfuaid:part></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#"><pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>PDF/UA identification schema</pdfaSchema:schema><pdfaSchema:namespaceURI>http://www.aiim.org/pdfua/ns/id/</pdfaSchema:namespaceURI><pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>${property('part', 'Integer', 'Part of ISO 14289')}</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>
` : '';
      const esc = textTools.escapeHtml;
      return binary(new TextEncoder().encode(`<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format>${info.title ? `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(info.title)}</rdf:li></rdf:Alt></dc:title>` : ''}</rdf:Description>
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>${esc(info.creator)}</xmp:CreatorTool><xmp:CreateDate>${info.date}</xmp:CreateDate><xmp:ModifyDate>${info.date}</xmp:ModifyDate></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>${esc(info.producer)}</pdf:Producer></rdf:Description>
${claim ? '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>\n' : ''}${uaWords}</rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>`));
    }
    /** @typedef {{text: string, level: number, page: number, top: number}} Heading `page` from 1, `top` in points from the page's foot */
    /**
     * Bookmarks as objects from `first` on, nested by the headings' levels; the root is `first` itself.
     * @param {Map<number, Item>} objects @param {number} first @param {Array<Heading>} headings
     * @param {number[]} pages the page objects in order
     */
    function bookmarks(objects, first, headings, pages) {
      /** @type {any} */ const root = { n: first, level: 0, heading: null, parent: null, kids: [] };
      /** @type {any[]} */ const nodes = headings.map((heading, i) => ({ n: first + 1 + i, level: heading.level, heading, parent: root, kids: [] }));
      let last = root;
      for (const node of nodes) {
        while (last !== root && last.level >= node.level) last = last.parent;
        node.parent = last; last.kids.push(node); last = node;
      }
      const under = (node) => node.kids.reduce((sum, k) => sum + 1 + under(k), 0);
      const kids = (node) => (node.kids.length ? `/First ${node.kids[0].n} 0 R\n/Last ${node.kids[node.kids.length - 1].n} 0 R\n/Count ${under(node)}\n` : '');
      objects.set(first, { head: `<<\n/Type /Outlines\n${kids(root)}>>`, data: null });
      for (const node of nodes) {
        const beside = node.parent.kids; const at = beside.indexOf(node);
        const near = (at ? `/Prev ${beside[at - 1].n} 0 R\n` : '') + (at + 1 < beside.length ? `/Next ${beside[at + 1].n} 0 R\n` : '');
        objects.set(node.n, { head: `<<\n/Title ${pdfText(clean(node.heading.text))}\n/Parent ${node.parent.n} 0 R\n${near}${kids(node)}/Dest [${pages[node.heading.page - 1]} 0 R /XYZ null ${node.heading.top.toFixed(2)} null]\n>>`, data: null });
      }
    }
    /**
     * jsPDF's objects with what PDF/A-2b asks for, and what the file's own metadata says: `say(claim, ua)` sets whether that names PDF/A
     * and PDF/UA-1. @param {{objects: Map<number, Item>, trailer: string}} file jsPDF's
     * @param {{title?: string, icc: string, now?: Date, id?: string, language?: string, headings?: Array<Heading>, tags?: any}} options
     *   `icc` the sRGB profile, `headings` become bookmarks, `tags` the structure @param {Pause} pause
     * @returns {Promise<{objects: Map<number, Item>, trailer: string, say: (claim: boolean, ua: boolean) => void}>}
     */
    async function archive({ objects, trailer }, options, pause) {
      const ref = (key) => Number((new RegExp(`/${key} (\\d+) 0 R`).exec(trailer) || [])[1]);
      const root = objects.get(ref('Root')); const infoObject = objects.get(ref('Info'));
      if (!root || !infoObject) throw new Error('PDF: no catalog');
      const date = (options.now || new Date()).toISOString().slice(0, 19) + 'Z';
      const info = { title: clean(options.title), creator: 'Dataspatium ' + D.version, producer: 'jsPDF ' + (globalThis.jspdf ? globalThis.jspdf.jsPDF.version : ''), date };
      let resources = 0;
      for (const o of objects.values()) {
        if (!/^<<\/Type \/Page\n/.test(o.head)) continue;
        resources = resources || Number((/\/Resources (\d+) 0 R/.exec(o.head) || [])[1]);
        o.head = o.head.replace(/<<\/Type \/Annot \/Subtype \/Link \/Rect/g, '<</Type /Annot /Subtype /Link /F 4 /Rect');
      }
      // A form object must name its own resources; jsPDF lets it rely on the page's, which are the whole document's.
      for (const o of objects.values()) if (o.data !== null && /\/Subtype \/Form\n/.test(o.head) && !/\/Resources /.test(o.head)) o.head = o.head.replace(/>>$/, `/Resources ${resources} 0 R\n>>`);
      const day = 'D:' + date.replace(/[-:T]/g, '');
      infoObject.head = `<<\n${info.title ? `/Title ${pdfText(info.title)}\n` : ''}/Creator ${pdfText(info.creator)}\n/Producer ${pdfText(info.producer)}\n/CreationDate (${day})\n/ModDate (${day})\n>>`;
      const next = objects.size + 1;
      const say = (claim, ua) => { const packet = xmp(info, claim, ua); objects.set(next, { head: `<<\n/Type /Metadata\n/Subtype /XML\n/Length ${packet.length}\n>>`, data: packet }); };
      say(false, false);
      objects.set(next + 1, { head: `<<\n/N 3\n/Length ${options.icc.length}\n>>`, data: options.icc });
      root.head = root.head.replace(/>>$/, `/Metadata ${next} 0 R\n/OutputIntents [<</Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB) /Info (sRGB IEC61966-2.1) /DestOutputProfile ${next + 1} 0 R>>]\n>>`);
      const extras = [];
      if (/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(options.language || '')) extras.push(`/Lang (${options.language})`);
      if (info.title) extras.push('/ViewerPreferences <</DisplayDocTitle true>>');
      const tree = objects.get(Number((/\/Pages (\d+) 0 R/.exec(root.head) || [])[1]));
      const pages = Array.from((/\/Kids \[([^\]]*)\]/.exec(tree ? tree.head : '') || ['', ''])[1].matchAll(/(\d+) 0 R/g), (m) => Number(m[1]));
      const headings = (options.headings || []).filter((h) => clean(h.text) && pages[h.page - 1]);
      if (headings.length) { bookmarks(objects, next + 2, headings, pages); extras.push(`/Outlines ${next + 2} 0 R`); }
      if (options.tags) { const words = await structure.write(objects, options.tags, pages, objects.size + 1, (s) => pdfText(clean(s)), pause); if (words) extras.push(words); }
      if (extras.length) root.head = root.head.replace(/>>$/, extras.join('\n') + '\n>>');
      const id = options.id || Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      return { objects, trailer: `<<\n/Size ${objects.size + 1}\n/Root ${ref('Root')} 0 R\n/Info ${ref('Info')} 0 R\n/ID [<${id}> <${id}>]\n>>`, say };
    }

    // ---- the inspection ---------------------------------------------------------------------------------------------------
    /** A stream's text, piece by piece. @param {Item} o @param {Pause} pause @param {(text: string) => any} take */
    async function textOf(o, pause, take) {
      if (o.raw === undefined && /\/Filter \[?\/FlateDecode/.test(o.head)) { await pipe(pieces(/** @type {string} */ (o.data)), new DecompressionStream('deflate'), pause, async (b) => { take(binary(b)); await pause(); }); return; }
      for (const piece of pieces(/** @type {any} */ (o.raw === undefined ? o.data : o.raw))) { take(piece); await pause(); }
    }
    /** Read operators given in pieces: `take` gets them cut between two words. @param {(text: string) => void} take */
    function words(take) {
      let held = '';
      return {
        add(text) { held += text; const cut = Math.max(held.lastIndexOf('\n'), held.lastIndexOf(' ')) + 1; if (cut) { take(held.slice(0, cut)); held = held.slice(cut); } },
        end() { take(held); held = ''; },
      };
    }
    /** What a dictionary must not have: other colour spaces than the output intent's, scripts, forms, attachments, encryption. */
    const FORBIDDEN = /\/(DeviceCMYK|Separation|DeviceN|LZWDecode|JPXDecode|JavaScript|JS|AA|Launch|EmbeddedFiles?|AcroForm|Encrypt|PS|Alternates|OPI)\b|(?<!\/S )\/TR\b|\/Interpolate true/;
    /**
     * The faults that keep a file made by finish() from being PDF/A-2b, none when it is. It knows what jsPDF and svg2pdf write and
     * is no general validator: that is veraPDF, which the project runs beside its tests.
     * @param {string} pdf one character per byte @param {{ua?: boolean}} [options] `ua` true asks for PDF/UA-1 too, whose faults
     *   begin with `ua ` @returns {Promise<string[]>}
     */
    async function inspect(pdf, options = {}) {
      let file;
      try { file = read(pdf); } catch (_e) { return ['structure']; }
      return (/^%PDF-1\.[4-7]\n%[\x80-\xff]{4}/.test(pdf) ? [] : ['header']).concat(await check(file, options, pacer()));
    }
    /** The faults of a file's objects, for inspect(). @param {{objects: Map<number, Item>, trailer: string}} file @param {{ua?: boolean}} options @param {Pause} pause */
    async function check({ objects, trailer }, options, pause) {
      const faults = new Set();
      /** @type {Map<number, string>} */ const heads = new Map();
      for (const [n, o] of objects) { heads.set(n, o.head.replace(/\((?:\\[^]|[^\\)])*\)/g, '()')); if (n % 64 === 0) await pause(); }
      const target = (head, key) => Number((new RegExp(`/${key} \\[?\\s*(\\d+) 0 R`).exec(head || '') || [])[1]);
      if (!/\/ID \[<([0-9A-F]{32})> <[0-9A-F]{32}>\]/.test(trailer) || /\/Encrypt/.test(trailer)) faults.add('trailer');
      const root = heads.get(target(trailer, 'Root')) || '';
      const meta = objects.get(target(root, 'Metadata'));
      if (!meta || typeof meta.data !== 'string' || !/<\?xpacket begin/.test(meta.data) || /\/Filter/.test(meta.head)) faults.add('metadata');
      const intent = /\/OutputIntents \[<<[^>]*\/S \/GTS_PDFA1[^>]*\/DestOutputProfile (\d+) 0 R>>\]/.exec(root);
      const profile = intent && objects.get(Number(intent[1]));
      if (!profile || typeof profile.data !== 'string' || profile.data.slice(36, 40) !== 'acsp' || profile.data.slice(16, 20) !== 'RGB ' || !/\/N 3\b/.test(profile.head)) faults.add('intent');
      /** @type {Set<number>} the streams of drawing operators */ const contents = new Set();
      /** @type {Map<number, string>} the page that each page's operators belong to */ const owners = new Map(); const marked = [];
      for (const [n, head] of heads) {
        if (n % 64 === 0) await pause();
        if (FORBIDDEN.test(head)) faults.add('forbidden');
        const annotations = (head.match(/\/Type \/Annot\b/g) || []).length;
        if (annotations !== (head.match(/\/Type \/Annot \/Subtype \/Link \/F 4 /g) || []).length) faults.add('annotation');
        if (/^<<\/Type \/Page\n/.test(head)) {
          contents.add(target(head, 'Contents')); owners.set(target(head, 'Contents'), head);
          const box = (/\/MediaBox \[([^\]]*)\]/.exec(head) || ['', ''])[1].trim().split(/\s+/).map(Number);
          if (box.length !== 4 || ![box[2] - box[0], box[3] - box[1]].every((v) => v >= MIN_SIDE && v <= MAX_SIDE)) faults.add('page');
        }
        if (/\/Subtype \/Form\b|\/PatternType 1\b/.test(head)) { if (objects.get(n).data !== null) contents.add(n); if (!/\/Resources \d+ 0 R/.test(head)) faults.add('resources'); }
        if (/\/Type \/Font\n/.test(head) && !/\/Subtype \/CIDFontType2/.test(head)) {
          const descendant = heads.get(target(head, 'DescendantFonts')); const file = objects.get(target(heads.get(target(descendant, 'FontDescriptor')), 'FontFile2'));
          if (!/\/Subtype \/Type0/.test(head) || !/\/CIDToGIDMap/.test(descendant || '') || !target(head, 'ToUnicode') || !file || !file.data) faults.add('font');
        }
      }
      for (const n of contents) {
        const o = objects.get(n);
        if (!o || o.data === null) continue;
        const marks = options.ua && owners.has(n) ? structure.marks() : null; let depth = 0;
        const reader = words((raw) => {
          // Embedded typefaces are set with hexadecimal strings, so what is left without names is numbers and operators.
          const text = raw.replace(/<[0-9a-f]*>/gi, '').replace(/\/\S+/g, '');
          if (/NaN|undefined|Infinity|null|\d[eE][-+]?\d|\(/.test(text)) faults.add('content');
          for (const m of text.matchAll(/(?:^|\s)([qQ])(?=\s|$)/g)) { depth += m[1] === 'q' ? 1 : -1; if (depth > MAX_NESTING || depth < 0) faults.add('nesting'); }
          if (marks) marks.add(raw);
        });
        await textOf(o, pause, reader.add);
        reader.end();
        if (marks) marked.push({ head: owners.get(n), faults: marks.end() });
      }
      if (options.ua) for (const fault of await structure.inspect(heads, root, marked, pause)) faults.add('ua ' + fault);
      return Array.from(faults);
    }

    /** Tell the person, where the page can. */
    function tell(key, params) { if (D.has('ui/overlays')) D.require('ui/overlays').toast.show(D.t(key, params), { kind: 'warn' }); }
    /**
     * jsPDF's objects, each page's operators taken from the document line by line instead of through its file, and the streams left for
     * deflate(): jsPDF would compress them in one go. Its pictures it prepared for compression when they were added.
     * @param {any} doc @returns {{objects: Map<number, Item>, trailer: string}}
     */
    function objectsOf(doc) {
      const { pages } = doc.internal; const kept = pages.slice(); const filters = doc.internal.getFilters(); const using = filters.splice(0);
      kept.forEach((lines, n) => { if (Array.isArray(lines)) pages[n] = ['%page ' + n]; });
      let file;
      try { file = read(doc.output()); } finally { kept.forEach((lines, n) => { pages[n] = lines; }); filters.push(...using); }
      for (const o of file.objects.values()) {
        const m = /^%page (\d+)(\nQ)?$/.exec(o.data === null || o.data.length > 32 ? '' : String(o.data));
        if (m) o.raw = m[2] ? kept[Number(m[1])].concat('Q') : kept[Number(m[1])];
      }
      return file;
    }
    /**
     * The finished file of a document from create(): PDF/A-2b, or a file without that claim when the inspection finds a fault.
     * @param {any} doc @param {{title?: string, language?: string, headings?: Array<Heading>, tags?: any}} [options]
     *   the language is the app's when none is given @returns {Promise<Blob>}
     */
    async function finish(doc, options = {}) {
      const icc = await asset(PROFILE); const pause = pacer();
      const language = options.language || (D.has('ui/i18n') ? D.require('ui/i18n').language() : '');
      const lost = missing.get(doc) || 0;
      const drawn = objectsOf(doc);
      await breathe();
      await deflate(drawn.objects, pause);
      const file = await archive(drawn, { title: options.title, icc, language, headings: options.headings, tags: options.tags }, pause);
      let ua = claims.ua && !!options.tags && !lost;
      file.say(true, ua);
      let faults = await check(file, { ua }, pause);
      if (ua && faults.some((f) => f.startsWith('ua '))) { D.log('pdfa', 'not PDF/UA', faults.join(', ')); ua = false; faults = faults.filter((f) => !f.startsWith('ua ')); }
      if (faults.length) { D.log('pdfa', 'not PDF/A', faults.join(', ')); tell('pdf.archive.not'); }
      file.say(!faults.length, ua && !faults.length);
      if (lost) tell('pdf.archive.missing', { n: lost });
      return new Blob(await write(file.objects, file.trailer, pause), { type: 'application/pdf' });
    }

    return { claims, create, finish, inspect, settable, faceOf, isMono };
  });
})();
