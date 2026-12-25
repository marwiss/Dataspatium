// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Binary builders for the document model: Word (docx library) and PDF (jsPDF with jspdf-autotable, as PDF/A-2b through viz/pdfa).
 * Both libraries load on demand from vendor/.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/builders-office', ['docgen/markdown'], (markdown) => {
    const TEXT = '1F252E'; const MUTED = '545C69'; const BORDER = 'E1E4E9'; const SHADE = 'EEF0F3';
    const PAGE_WIDTH_PX = 600; // A4 minus 25 mm margins at 96 px per inch, rounded down

    async function ensureDocx() {
      if (!globalThis.docx) await D.assets.loadVendorScript('vendor/docx/docx.iife.js');
      return globalThis.docx;
    }
    async function ensurePdf() {
      if (!globalThis.jspdf) await D.assets.loadVendorScript('vendor/jspdf/jspdf.umd.min.js');
      if (!(globalThis.jspdf.jsPDF.API && globalThis.jspdf.jsPDF.API.autoTable) && !globalThis.autoTable) await D.assets.loadVendorScript('vendor/jspdf-autotable/jspdf.plugin.autotable.min.js');
      return globalThis.jspdf.jsPDF;
    }

    // ---- DOCX ----
    /** A made Word file with one custom XML part of its own, tied to the document as Word does it. @param {Blob} blob @param {string} xml */
    async function withCustomXml(blob, xml) {
      const zip = D.require('platform/storage/zip');
      const files = await zip.readZip(blob);
      const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
      const into = (name, before, add) => { files[name] = new TextEncoder().encode(zip.text(files[name]).replace(before, add + before)); };
      into('word/_rels/document.xml.rels', '</Relationships>', `<Relationship Id="rIdCustomXml1" Type="${REL}/customXml" Target="../customXml/item1.xml"/>`);
      into('[Content_Types].xml', '</Types>', '<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>');
      const made = await zip.createZip(Object.assign(files, {
        'customXml/item1.xml': xml,
        'customXml/itemProps1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="no"?><ds:datastoreItem ds:itemID="{${crypto.randomUUID().toUpperCase()}}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs/></ds:datastoreItem>`,
        'customXml/_rels/item1.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/customXmlProps" Target="itemProps1.xml"/></Relationships>`,
      }));
      return new Blob([made], { type: blob.type });
    }
    /**
     * The document model as Word. A block `{type: 'bookmark', name, end?}` begins or ends a bookmark around the blocks between, and a
     * table's `bookmarks` names one around the last cell of each row; `options.customXml` is kept in the file as a part of its own.
     * @param {any} ast @param {{title?: string, description?: string, customXml?: string}} [options] @returns {Promise<Blob>}
     */
    async function toDocx(ast, options = {}) {
      const lib = await ensureDocx();
      const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ImageRun, PageBreak, AlignmentType, BorderStyle, ShadingType, ExternalHyperlink, BookmarkStart, BookmarkEnd, bookmarkUniqueNumericId } = lib;
      const title = options.title || markdown.title(ast) || 'Dokument';
      const border = { style: BorderStyle.SINGLE, size: 4, color: BORDER };
      const borders = { top: border, bottom: border, left: border, right: border };
      const runs = (list, extra = {}) => list.map((r) => {
        const run = new TextRun(Object.assign({ text: r.text, bold: !!r.bold, italics: !!r.italic, font: r.code ? 'Consolas' : undefined }, extra));
        return r.link && /^(https?:|mailto:)/i.test(r.link) ? new ExternalHyperlink({ link: r.link, children: [new TextRun(Object.assign({ text: r.text, style: 'Hyperlink' }, extra))] }) : run;
      });
      const numbering = { config: [] }; let pictures = 0;
      const children = [];
      let listNo = 0;
      const caption = (text, spacing) => new Paragraph({ style: 'Caption', children: [new TextRun({ text, italics: true, color: MUTED, size: 20 })], spacing });
      const marks = new Map();
      for (const b of markdown.outline(ast.blocks)) {
        if (b.type === 'bookmark') {
          if (!b.end) { marks.set(b.name, bookmarkUniqueNumericId()); children.push(new BookmarkStart(b.name, marks.get(b.name))); } else children.push(new BookmarkEnd(marks.get(b.name)));
        } else if (b.type === 'heading') children.push(new Paragraph({ heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4][Math.min(3, b.level - 1)], children: runs(b.runs) }));
        else if (b.type === 'paragraph') children.push(new Paragraph({ children: runs(b.runs), spacing: { after: 140 } }));
        else if (b.type === 'list') {
          if (b.ordered) { listNo++; numbering.config.push({ reference: 'num' + listNo, levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }); }
          for (const it of b.items) children.push(new Paragraph(Object.assign({ children: runs(it), spacing: { after: 60 } }, b.ordered ? { numbering: { reference: 'num' + listNo, level: 0 } } : { bullet: { level: 0 } })));
        } else if (b.type === 'table') {
          if (b.caption) children.push(caption(b.caption, { before: 120, after: 60 }));
          const cell = (text, i, head, linked, inside = (list) => list) => new TableCell({ borders, shading: head ? { type: ShadingType.CLEAR, fill: SHADE, color: 'auto' } : undefined, margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ alignment: b.numeric && b.numeric[i] ? AlignmentType.RIGHT : AlignmentType.LEFT, children: inside(linked ? runs(linked, { size: 20 }) : [new TextRun({ text: String(text), bold: head, size: 20 })]) })] });
          const marked = (no) => (list) => { const link = bookmarkUniqueNumericId(); return [new BookmarkStart(b.bookmarks[no], link), ...list, new BookmarkEnd(link)]; };
          children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, tableLook: { firstRow: true }, rows: [new TableRow({ tableHeader: true, children: b.columns.map((c, i) => cell(c, i, true)) })].concat(b.rows.map((r, n) => new TableRow({ children: r.map((c, i) => cell(c, i, false, b.linked && b.linked[n][i], b.bookmarks && b.bookmarks[n] && i === r.length - 1 ? marked(n) : undefined)) }))) }));
          children.push(new Paragraph({ spacing: { after: 120 } }));
        } else if (b.type === 'image') {
          const width = Math.min(PAGE_WIDTH_PX, b.width || PAGE_WIDTH_PX); const height = Math.round(width * (b.height || Math.round(width * 0.56)) / (b.width || width));
          children.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'png', data: new Uint8Array(b.png), transformation: { width, height }, altText: { name: 'Bild ' + (++pictures), description: b.alt || b.caption || D.t('doc.picture.undescribed') } })], spacing: { before: 120, after: 60 } }));
          if (b.caption) children.push(caption(b.caption, { after: 160 }));
        } else if (b.type === 'code') {
          // One monospace paragraph per line keeps line breaks intact in Word.
          const lines = String(b.text).split('\n');
          lines.forEach((line, i) => children.push(new Paragraph({ children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 18, color: b.language === 'error' ? '8A1C1C' : undefined })], spacing: { after: i === lines.length - 1 ? 160 : 0 }, shading: { type: ShadingType.CLEAR, fill: b.language === 'error' ? 'FDECEC' : 'EEF0F3' } })));
        } else if (b.type === 'rule') children.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER, space: 4 } }, spacing: { after: 160 } }));
        else if (b.type === 'pagebreak') children.push(new Paragraph({ children: [new PageBreak()] }));
      }
      const doc = new Document({
        creator: 'Dataspatium', title, description: options.description || '',
        styles: {
          default: { document: { run: { font: 'Arial', size: 22, color: TEXT, language: { value: D.require('ui/i18n').locale() } } } },
          paragraphStyles: [
            { id: 'Caption', name: 'caption', basedOn: 'Normal', next: 'Normal', quickFormat: true },
            { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 36, bold: true, color: TEXT, font: 'Arial' }, paragraph: { spacing: { before: 240, after: 160 } } },
            { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 28, bold: true, color: TEXT, font: 'Arial' }, paragraph: { spacing: { before: 280, after: 100 } } },
            { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 24, bold: true, color: TEXT, font: 'Arial' }, paragraph: { spacing: { before: 200, after: 80 } } },
            { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 22, bold: true, italics: true, color: TEXT, font: 'Arial' }, paragraph: { spacing: { before: 160, after: 60 } } },
          ],
        },
        numbering,
        sections: [{ properties: { page: { margin: { top: 1418, bottom: 1418, left: 1418, right: 1418 } } }, children }],
      });
      const blob = await Packer.toBlob(doc);
      return options.customXml ? withCustomXml(blob, options.customXml) : blob;
    }

    // ---- PDF ----
    /** The address of a run's link when a PDF may hold it (the web and mail, in ASCII), else ''. @param {any} link @returns {string} */
    function webAddress(link) {
      if (!/^(https?:|mailto:)/i.test(String(link || ''))) return '';
      try { return new URL(String(link)).href.replace(/[^\x21-\x7e]/g, (c) => encodeURIComponent(c)); } catch (_e) { return ''; }
    }
    function runAutoTable(doc, opts) {
      if (typeof doc.autoTable === 'function') return doc.autoTable(opts);
      if (typeof globalThis.autoTable === 'function') return globalThis.autoTable(doc, opts);
      if (globalThis.jspdf && typeof globalThis.jspdf.autoTable === 'function') return globalThis.jspdf.autoTable(doc, opts);
      throw new Error(D.t('doc.err.autotable'));
    }
    async function toPdf(ast, options = {}) {
      await Promise.all([ensurePdf(), D.loadGroup('pdf')]);
      const pdfa = D.require('viz/pdfa');
      const title = options.title || markdown.title(ast) || 'Dokument';
      const doc = await pdfa.create(Object.assign({ unit: 'pt', format: 'a4' }, options.landscape ? { orientation: 'landscape' } : {}), { mono: ast.blocks.some((b) => b.type === 'code') });
      const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight(); const margin = 56; const maxW = W - 2 * margin;
      let y = margin;
      const ensure = (h) => { if (y + h > H - margin) { doc.addPage(); y = margin; } };
      const tags = D.require('viz/pdf-tags').create(doc);
      const plain = (runs) => runs.map((r) => r.text).join('');
      const INK = [31, 37, 46]; const QUIET = [107, 117, 131]; const LINK = [0, 82, 155];
      /**
       * Runs as lines of one style in the open element, each link a Link element with its area. @param {any[]} runs
       * @param {{x?: number, width?: number, size: number, style?: string, color?: number[], base?: number, first?: () => void}} o
       *   `base` from the line's top to its baseline, `first` draws what stands before the first line, once that has its page
       */
      const flow = (runs, o) => {
        const lh = o.size * 1.35; const base = o.base || o.size * 0.85; const write = writer(runs, o.color || INK);
        doc.setFont('helvetica', o.style || 'normal'); doc.setFontSize(o.size); doc.setTextColor(...(o.color || INK));
        doc.splitTextToSize(plain(runs), o.width || maxW).forEach((line, i) => {
          ensure(lh);
          if (!i && o.first) o.first();
          write(line, o.x || margin, y, base, lh);
          y += lh;
        });
      };
      /** What draws the runs' text line by line: write(line, x, the line's top, from there to its baseline, its height). */
      const writer = (runs, color) => {
        const whole = plain(runs); const links = []; let at = 0; let seen = 0;
        for (const r of runs) { const from = at; at += String(r.text).length; const url = webAddress(r.link); if (url && at > from) links.push({ from, to: at, url }); }
        return (line, x, top, base, lh) => {
          const start = whole.indexOf(line, seen); const here = start < 0 ? [] : links.filter((l) => l.from < start + line.length && l.to > start);
          if (start >= 0) seen = start + line.length;
          const left = (n) => x + doc.getTextWidth(line.slice(0, n));
          let done = 0;
          const upTo = (end) => { if (end > done) { const from = done; tags.content(() => doc.text(line.slice(from, end), left(from), top + base)); done = end; } };
          for (const l of here) {
            const from = Math.max(0, l.from - start); const to = Math.min(line.length, l.to - start);
            upTo(from);
            const box = { x: left(from), y: top, w: left(to) - left(from), h: lh };
            tags.open('Link');
            doc.setTextColor(...LINK); doc.setDrawColor(...LINK); doc.setLineWidth(0.5);
            tags.content(() => { doc.text(line.slice(from, to), box.x, top + base); doc.line(box.x, top + base + 1.5, box.x + box.w, top + base + 1.5); });
            tags.link(box, l.url, whole.slice(l.from, l.to));
            doc.setTextColor(...color);
            tags.close(); done = to;
          }
          upTo(line.length);
        };
      };
      const block = (tag, runs, o) => { tags.open(tag); flow(runs, o); tags.close(); };
      /** The headings, for the file's bookmarks. */ const headings = [];
      /** The height the block after a heading needs to begin on the same page: a heading never ends a page alone. @param {any} b */
      const startOf = (b) => (!b ? 0 : b.type === 'table' ? (b.caption ? 53 : 40) : b.type === 'image' ? Math.min(H / 2, Math.min(maxW, b.width || maxW) * ((b.height || Math.round(maxW * 0.56)) / (b.width || maxW)) + 24) : 30);
      let at = -1;
      for (const b of ast.blocks) {
        at++;
        if (b.type === 'heading') { const size = [20, 15, 12.5, 11][Math.min(3, b.level - 1)]; y += b.level === 1 ? 0 : 8; ensure(size * 1.35 + 6 + startOf(ast.blocks[at + 1])); headings.push({ text: plain(b.runs), level: b.level, page: doc.getNumberOfPages(), top: H - y }); block(tags.headingOf(b.level), b.runs, { size, style: 'bold' }); y += 6; }
        else if (b.type === 'paragraph') { const allBold = b.runs.length && b.runs.every((r) => r.bold); const allItalic = b.runs.length && b.runs.every((r) => r.italic); block('P', b.runs, { size: 10.5, style: allBold ? 'bold' : (allItalic ? 'italic' : 'normal') }); y += 6; }
        else if (b.type === 'list') {
          tags.open('L', { attributes: `/O /List /ListNumbering /${b.ordered ? 'Decimal' : 'Disc'}` });
          b.items.forEach((it, i) => {
            tags.open('LI');
            const label = () => { tags.open('Lbl'); tags.content(() => doc.text(b.ordered ? `${i + 1}.` : '•', margin, y + 9)); tags.close(); tags.open('LBody'); };
            flow(it, { x: margin + 16, width: maxW - 16, size: 10.5, base: 9, first: label });
            tags.close(); tags.close();
          });
          tags.close(); y += 6;
        } else if (b.type === 'table') {
          const table = tags.open('Table');
          if (b.caption) block('Caption', [{ text: b.caption }], { size: 9, style: 'italic', color: QUIET });
          ensure(40);
          const columnStyles = {}; (b.numeric || []).forEach((n, i) => { if (n) columnStyles[i] = { halign: 'right' }; });
          /** The rows by what they were made from: a row over a page break goes on in the same cells. */ const rows = new Map();
          /** @type {any} */ let section = null;
          /** The rows that have cells with links, and the text of one while the table draws the cell without it. */
          const linked = new Map((b.linked || []).map((r, i) => [b.rows[i], r]).filter(([, r]) => r.some(Boolean))); let lines = [];
          // A table may have headings among its rows, each a cell over all its columns, and rows of sums (analysis/schedule).
          const spans = new Set(b.headings || []); const strong = new Set((b.strong || []).concat(b.headings || []));
          runAutoTable(doc, { startY: y, head: [b.columns], body: spans.size ? b.rows.map((r, i) => (spans.has(i) ? [{ content: r[0], colSpan: b.columns.length, styles: { halign: 'left' } }] : r)) : b.rows, margin: { left: margin, right: margin }, theme: 'grid', styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 4, lineColor: [225, 228, 233], lineWidth: 0.5, textColor: INK, overflow: 'linebreak' }, headStyles: { fillColor: [238, 240, 243], textColor: INK, fontStyle: 'bold' }, columnStyles,
            didParseCell: (d) => { if (d.section === 'body' && strong.has(d.row.index)) d.cell.styles.fontStyle = 'bold'; },
            willDrawCell: (d) => {
              const head = d.section === 'head'; const column = d.column.index;
              let row = rows.get(d.row.raw);
              // A table without rows has its head row alone: a THead asks for a TBody beside it (ISO 14289-1, 7.2).
              // The heads that each new page repeats are no part of the text.
              if (head && row && row.cells.has(column)) { doc.internal.write('/Artifact BMC'); return; }
              if (!row) {
                if (!section || section.of !== d.section) { tags.resume(table); section = { of: d.section, element: b.rows.length ? tags.open(head ? 'THead' : 'TBody') : table }; }
                tags.resume(section.element); row = { element: tags.open('TR'), cells: new Map() }; rows.set(d.row.raw, row);
              }
              if (row.cells.has(column)) tags.resume(row.cells.get(column));
              else { tags.resume(row.element); row.cells.set(column, tags.open(head ? 'TH' : 'TD', head ? { attributes: '/O /Table /Scope /Column' } : d.cell.colSpan > 1 ? { attributes: `/O /Table /ColSpan ${d.cell.colSpan}` } : {})); }
              tags.begin();
              const runs = head ? null : (linked.get(d.row.raw) || [])[column];
              if (runs) { row.writers = row.writers || new Map(); if (!row.writers.has(column)) row.writers.set(column, writer(runs, INK)); lines = d.cell.text; d.cell.text = ['']; }
            },
            didDrawCell: (d) => {
              tags.end();
              const size = 8.5; const lh = size * 1.15; const p = d.cell.getTextPos();
              lines.forEach((line, i) => rows.get(d.row.raw).writers.get(d.column.index)(line, d.cell.styles.halign === 'right' ? p.x - doc.getTextWidth(line) : p.x, p.y + i * lh, size * 0.85, lh));
              lines = [];
            } });
          tags.resume(table); tags.close();
          y = (doc.lastAutoTable ? doc.lastAutoTable.finalY : y) + 14;
        } else if (b.type === 'image') {
          const w = Math.min(maxW, b.width || maxW); const h = w * ((b.height || Math.round(w * 0.56)) / (b.width || w));
          const put = await D.require('viz/pdf-picture').drawer(doc, b.png);
          ensure(h + 24);
          tags.open('Figure', { alt: b.alt || b.caption || '', attributes: `/O /Layout /Placement /Block /BBox [${[margin, H - y - h, margin + w, H - y].map((v) => v.toFixed(2)).join(' ')}]` });
          tags.content(() => put(margin, y, w, h));
          tags.close();
          y += h + 4;
          if (b.caption) block('P', [{ text: b.caption }], { size: 9, style: 'italic', color: QUIET });
          y += 8;
        } else if (b.type === 'code') {
          doc.setFont('courier', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...(b.language === 'error' ? [138, 28, 28] : INK));
          const lh = 8.5 * 1.4;
          tags.open('P'); tags.open('Code');
          for (const raw of String(b.text).split('\n')) {
            const lines = doc.splitTextToSize(raw || ' ', maxW - 12);
            for (const line of lines) { ensure(lh); doc.setFillColor(...(b.language === 'error' ? [253, 236, 236] : [238, 240, 243])); tags.artifact(() => doc.rect(margin, y, maxW, lh, 'F')); tags.content(() => doc.text(line, margin + 6, y + 8.5 * 0.85 + 1)); y += lh; }
          }
          tags.close(); tags.close();
          y += 8;
        } else if (b.type === 'rule') { ensure(12); doc.setDrawColor(225, 228, 233); tags.artifact(() => doc.line(margin, y + 4, W - margin, y + 4)); y += 14; }
        else if (b.type === 'pagebreak') { doc.addPage(); y = margin; }
      }
      const pages = doc.getNumberOfPages();
      for (let p = 1; p <= pages; p++) {
        doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...QUIET);
        tags.artifact(() => { doc.text(title, margin, H - 28); doc.text(D.t('doc.page', { p, pages }), W - margin, H - 28, { align: 'right' }); }, true);
      }
      return pdfa.finish(doc, { title, headings, tags });
    }

    return { toDocx, toPdf, ensureDocx, ensurePdf };
  });
})();
