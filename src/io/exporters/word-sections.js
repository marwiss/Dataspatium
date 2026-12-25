// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan's Word file with its sections as they are now (io/exporters/plan-delivery), changed only where the person changed them: its
 * pictures, tables, styles, headers and everything between the sections stay. `patch` compares the sections with the file's
 * bookmarks as data/plan-delivery reads them, line by line, and changes word/document.xml in place:
 *
 * - a line that is changed gets its new words in the runs it has, so that what is bold before the change stays bold; a line taken
 *   away takes its paragraph with it (a picture or a table's cell stays, empty of words); a new line is a paragraph like the one before it;
 * - a new section is a heading like the one before it and its paragraphs, with their bookmark, after the section before it; a section
 *   that is gone takes its paragraphs, tables and pictures with it, and its heading when nothing else is under it.
 *
 * Nothing changed gives the file's own bytes. The new file is read again and compared; one that does not say what it should is not
 * used, and the answer is null (the caller makes a plain file instead and says so).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/word-sections', ['data/plan-delivery', 'platform/storage/zip', 'platform/text'], (delivery, zip, text) => {
    const PART = 'word/document.xml';
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const clean = (s) => str(s).replace(/\s+/g, ' ').trim();
    const SKIP = new Set(['del', 'moveFrom', 'instrText', 'delText', 'delInstrText']);
    /** What a paragraph can hold besides words that must not go with them. */
    const HELD = new Set(['drawing', 'pict', 'object', 'sectPr', 'footnoteReference', 'endnoteReference', 'commentReference', 'fldChar']);
    const localOf = (q) => q.slice(q.indexOf(':') + 1);

    /**
     * A document's paragraphs, blocks and bookmarks with their places in the text. `flow` is its words and paragraph ends in order; a
     * bookmark is a part of it. @param {string} xml @param {Set<string>} styles the ids of the heading styles
     */
    function read(xml, styles) {
      const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
      const attr = (s, name) => { const m = new RegExp(`(?:^|\\s)(?:[^\\s=:]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s || ''); return m ? unescape(m[1] !== undefined ? m[1] : m[2]) : ''; };
      const out = { xml, prefix: 'w:', paragraphs: [], blocks: [], flow: [], marks: [], bodyEnd: xml.length, maxId: 0 };
      const names = []; const ps = []; let skip = 0; let inText = null; let pPr = null; let rPr = null; let block = null; let m;
      const top = () => ps[ps.length - 1] || null;
      const open = (name, a, from, to, empty) => {
        if (name === 'document') out.prefix = (/^<([^\s:>]+:)/.exec(xml.slice(from, to)) || ['', ''])[1];
        if (names.length === 2 && names[1] === 'body') { block = { from, to, name, p: null, marks: [] }; out.blocks.push(block); }
        const p = top();
        if (name === 'p') { const q = { index: out.paragraphs.length, from, to, inner: to, pPr: '', rPr: null, held: false, direct: names.length === 2, block, segs: [], marks: [], style: '', outline: -1, heading: false }; out.paragraphs.push(q); ps.push(q); if (q.direct) block.p = q; }
        else if (name === 'pPr' && p && !pPr) pPr = { p, from };
        else if (name === 'rPr' && p && !pPr && p.rPr === null) rPr = { p, from };
        else if (name === 'pStyle' && pPr) pPr.p.style = attr(a, 'val');
        else if (name === 'outlineLvl' && pPr) pPr.p.outline = Number(attr(a, 'val'));
        else if (name === 't') inText = empty ? null : { tag: from, from: to, p };
        else if ((name === 'tab' || name === 'br' || name === 'cr') && !skip && !pPr) { if (p) out.flow.push({ gap: true, p }); }
        else if (name === 'bookmarkStart') {
          const mark = { id: attr(a, 'id'), name: attr(a, 'name'), start: { from, to, p }, end: null, first: out.flow.length, last: -1, para: p ? p.index : out.paragraphs.length };
          out.maxId = Math.max(out.maxId, Number(mark.id) || 0);
          if (mark.name) { out.marks.push(mark); for (const q of ps) q.marks.push({ from, to }); if (block) block.marks.push({ from, to }); }
        } else if (name === 'bookmarkEnd') {
          const id = attr(a, 'id'); const mark = out.marks.find((x) => x.id === id && !x.end);
          if (mark) { mark.end = { from, to, p }; mark.last = out.flow.length; for (const q of ps) q.marks.push({ from, to }); if (block) block.marks.push({ from, to }); }
        }
        if (HELD.has(name)) for (const q of ps) q.held = true;
        if (SKIP.has(name)) skip++;
        names.push(name);
        if (empty) close(name, from, to);
      };
      const close = (name, from, to) => {
        names.pop();
        if (name === 'p') {
          const p = ps.pop();
          if (p) { p.to = to; p.heading = (p.outline >= 0 && p.outline < 9) || (!!p.style && (styles.has(p.style) || /heading|rubrik|overskrift|otsikko|fyrirs|^title$|^titel$/i.test(p.style))); out.flow.push({ end: true, p }); }
        } else if (name === 'pPr' && pPr) { pPr.p.pPr = xml.slice(pPr.from, to); pPr.p.inner = to; pPr = null; }
        else if (name === 'rPr' && rPr) { rPr.p.rPr = xml.slice(rPr.from, to); rPr = null; }
        else if (name === 't' && inText) inText = null;
        else if (name === 'body') out.bodyEnd = from;
        if (SKIP.has(name)) skip = Math.max(0, skip - 1);
        if (block && names.length === 2) { block.to = to; block = null; }
      };
      while ((m = re.exec(xml))) {
        const from = m.index; const to = re.lastIndex;
        if (m[1]) close(localOf(m[1]), from, to);
        else if (m[2]) open(localOf(m[2]), m[3], from, to, !!m[4]);
        else if (m[5] !== undefined && inText && !skip && inText.p) { const seg = { tag: inText.tag, from, to, text: unescape(m[5]), p: inText.p }; inText.p.segs.push(seg); out.flow.push({ seg, p: inText.p }); }
      }
      let last = -1;
      for (const p of out.paragraphs) { p.words = clean(out.flow.filter((f) => f.p === p && !f.end).map((f) => (f.seg ? f.seg.text : ' ')).join('')); }
      out.heading = out.paragraphs.map((p) => { if (p.heading) last = p.index; return last; });
      return out;
    }
    const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
    function unescape(s) { return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e] !== undefined ? ENTITIES[e] : m)); }

    /** The lines of a part of the flow, as data/plan-delivery reads a bookmark's text: [{text, flow, p}]. */
    function linesOf(flow) {
      const out = []; let cur = [];
      const done = (p) => { const words = clean(cur.map((f) => (f.seg ? f.seg.text : ' ')).join('')); if (words) out.push({ text: words, flow: cur, p: cur.filter((f) => f.seg).pop().p || p }); cur = []; };
      for (const f of flow) if (f.end) done(f.p); else cur.push(f);
      if (cur.length) done(cur[cur.length - 1].p);
      return out;
    }
    /** What to do with the old lines to get the new: hunks {from, to, lines} of old lines [from, to) that become `lines`. */
    function hunks(a, b) {
      let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
      let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
      const x = a.slice(s, a.length - e); const y = b.slice(s, b.length - e);
      if (!x.length && !y.length) return [];
      if (!x.length || !y.length || x.length * y.length > 4e6) return [{ from: s, to: s + x.length, lines: y }];
      const w = y.length + 1; const len = new Uint32Array((x.length + 1) * w);
      for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
      const out = []; let i = 0; let j = 0; let cur = null;
      while (i < x.length || j < y.length) {
        if (i < x.length && j < y.length && x[i] === y[j]) { cur = null; i++; j++; continue; }
        if (!cur) { cur = { from: s + i, to: s + i, lines: [] }; out.push(cur); }
        if (j >= y.length || (i < x.length && len[(i + 1) * w + j] >= len[i * w + j + 1])) { i++; cur.to++; } else cur.lines.push(y[j++]);
      }
      return out;
    }

    /**
     * The Word file with the sections as they are now, or null when it cannot be changed in place.
     * @param {Uint8Array} bytes the file @param {Array<{avsnitt: string, rubrik: string, text: string}>} sections those in it, in order
     * @returns {Promise<{bytes: Uint8Array, changed: number, headings: string[]}|null>} `headings`: sections whose new heading the file does
     *   not have, since it is shared with a section that keeps the old one
     */
    async function patch(bytes, sections) {
      const was = await delivery.readDocx(bytes);
      const byName = new Map(); for (const b of was) if (!byName.has(b.name)) byName.set(b.name, b);
      const now = new Map(sections.map((s) => [s.avsnitt, s]));
      const differs = (b, s) => b.text !== str(s.text) || (!!b.rubrik && b.rubrik !== str(s.rubrik));
      const edited = sections.filter((s) => byName.has(s.avsnitt) && differs(byName.get(s.avsnitt), s)); const added = sections.filter((s) => !byName.has(s.avsnitt));
      const gone = Array.from(byName.values()).filter((b) => !b.hidden && !now.has(b.name));
      if (!edited.length && !added.length && !gone.length) return { bytes, changed: 0, headings: [] };
      const parts = await zip.readZip(bytes);
      const decode = (b) => new TextDecoder('utf-8').decode(b);
      const doc = read(decode(parts[PART]), delivery.headingStylesOf(parts['word/styles.xml'] ? decode(parts['word/styles.xml']) : ''));
      const { xml, prefix: w } = doc;
      /** @type {Array<{from: number, to: number, text: string}>} */ const edits = [];
      const inserts = new Map(); const insert = (at, words) => inserts.set(at, (inserts.get(at) || '') + words);
      const replace = (from, to, words) => { if (!edits.some((e) => e.from === from && e.to === to)) edits.push({ from, to, text: words }); };
      const tag = (x) => xml.slice(x.from, x.to);
      const run = (words, rPr = '') => `<${w}r>${rPr || ''}<${w}t xml:space="preserve">${text.escapeHtml(words)}</${w}t></${w}r>`;
      const paragraph = (words, like) => `<${w}p>${like ? like.pPr.replace(/<(?:[^\s:>]+:)?sectPr[\s\S]*?<\/(?:[^\s:>]+:)?sectPr>/g, '') : ''}${words ? run(words, like ? like.rPr : '') : ''}</${w}p>`;
      const markOf = (name) => doc.marks.find((x) => x.name === name);
      const flowOf = (mark) => { const part = doc.flow.slice(mark.first, mark.last < 0 ? doc.flow.length : mark.last); return linesOf(part).length ? part : doc.flow.filter((f) => f.p === doc.paragraphs[mark.para]); };
      const emptyRange = (mark) => mark.last >= 0 && !linesOf(doc.flow.slice(mark.first, mark.last)).length;

      /** New words for a line, in the runs it has: only what differs is changed. */
      const setLine = (line, words) => {
        const segs = line.flow.filter((f) => f.seg).map((f) => f.seg); const old = segs.map((s) => s.text).join('');
        const plain = line.flow.every((f) => f.seg);
        let p = 0; let q = 0;
        if (plain && clean(old) === old.trim()) { while (p < old.length && p < words.length && old[p] === words[p]) p++; while (q < old.length - p && q < words.length - p && old[old.length - 1 - q] === words[words.length - 1 - q]) q++; }
        const end = old.length - q; const put = words.slice(p, words.length - q); let at = 0; let given = false;
        for (const s of segs) {
          const from = at; const to = at + s.text.length; at = to;
          const last = s === segs[segs.length - 1];
          const here = !given && (p < to || last) && p >= from;
          if (to <= p && !here) continue;
          if (from >= end && !here) continue;
          const next = s.text.slice(0, Math.max(0, Math.min(p, to) - from)) + (here ? put : '') + s.text.slice(Math.max(0, Math.min(s.text.length, end - from)));
          if (here) given = true;
          if (next !== s.text) replace(s.tag, s.to, `<${w}t xml:space="preserve">${text.escapeHtml(next)}`);
        }
      };
      const dropped = new Set();
      /** A line taken away: its paragraph when it holds nothing else, else only its words. */
      const dropLine = (line) => {
        const p = line.p; const own = p.segs.every((s) => !clean(s.text) || line.flow.some((f) => f.seg === s));
        if (p.direct && own && !p.held) { dropped.add(p); replace(p.from, p.to, p.marks.map(tag).join('')); } else for (const f of line.flow) if (f.seg) replace(f.seg.tag, f.seg.to, `<${w}t>`);
      };
      const moved = new Set();
      /** New lines after a line of a section (or first in it), inside its bookmark. */
      const addLines = (mark, lines, at, words) => {
        const before = at > 0 ? lines[at - 1] : null;
        if (!lines.length) {
          const like = mark.start.p;
          if (like) { insert(mark.start.to, run(words[0], like.rPr)); words = words.slice(1); }
          if (words.length) { const place = like ? like.to : mark.start.to; insert(place, words.map((x) => paragraph(x, like && !like.heading ? like : null)).join('')); if (like && mark.end && mark.end.p === like) moveEnd(mark, place); }
          return;
        }
        const next = lines[at] || null; const like = [before, next].map((l) => l && l.p).find((p) => p && !p.heading && !p.held) || null;
        const added = words.map((x) => paragraph(x, like)).join('');
        if (emptyRange(mark)) { replace(mark.start.from, mark.start.to, ''); insert(lines[0].p.from, tag(mark.start)); }
        if (before) { insert(before.p.to, added); if (mark.end && mark.end.p === before.p) moveEnd(mark, before.p.to); }
        else { const p = next.p; if (mark.start.p === p && !emptyRange(mark)) { replace(mark.start.from, mark.start.to, ''); insert(p.from, tag(mark.start)); } insert(p.from, added); }
      };
      const moveEnd = (mark, place) => { if (moved.has(mark)) return; moved.add(mark); replace(mark.end.from, mark.end.to, ''); insert(place, tag(mark.end)); };

      // The sections that are changed: their headings, then their lines.
      const headings = [];
      const headingOf = (mark) => { const i = doc.heading[Math.min(mark.para, doc.paragraphs.length - 1)]; return i >= 0 ? doc.paragraphs[i] : null; };
      for (const s of edited) {
        const mark = markOf(s.avsnitt); const b = byName.get(s.avsnitt); if (!mark) return null;
        const lines = linesOf(flowOf(mark)); if (lines.map((l) => l.text).join('\n') !== b.text) return null;
        const head = headingOf(mark);
        if (head && b.rubrik && b.rubrik !== s.rubrik && s.rubrik && !lines.some((l) => l.p === head)) {
          const shared = sections.some((o) => o !== s && byName.has(o.avsnitt) && markOf(o.avsnitt) && headingOf(markOf(o.avsnitt)) === head && o.rubrik !== s.rubrik);
          const flow = doc.flow.filter((f) => f.p === head && !f.end);
          if (shared || !flow.some((f) => f.seg)) headings.push(s.avsnitt); else setLine({ flow, p: head }, s.rubrik);
        }
        if (b.text === s.text) continue;
        for (const k of hunks(lines.map((l) => l.text), str(s.text).split('\n').filter(Boolean))) {
          const same = Math.min(k.to - k.from, k.lines.length);
          for (let i = 0; i < same; i++) setLine(lines[k.from + i], k.lines[i]);
          for (let i = k.from + same; i < k.to; i++) dropLine(lines[i]);
          if (k.lines.length > same) addLines(mark, lines, k.from + same, k.lines.slice(same));
        }
      }
      // The sections that are gone: the blocks that are only theirs, and their heading when it has nothing left under it.
      const kept = sections.map((s) => markOf(s.avsnitt)).filter(Boolean).map((mark) => ({ mark, flow: new Set(flowOf(mark).filter((f) => f.seg)) }));
      const out = new Set();
      for (const b of gone) {
        const mark = markOf(b.name); if (!mark) return null;
        const flow = flowOf(mark).filter((f) => f.seg);
        const own = new Set(flow); const shared = kept.some((k) => flow.some((f) => k.flow.has(f)));
        replace(mark.start.from, mark.start.to, ''); if (mark.end) replace(mark.end.from, mark.end.to, '');
        if (shared) continue;
        const to = mark.end ? mark.end.to : doc.bodyEnd;
        for (const block of doc.blocks) {
          if (block.name === 'sectPr' || out.has(block)) continue;
          const words = doc.flow.filter((f) => f.seg && clean(f.seg.text) && f.seg.from >= block.from && f.seg.to <= block.to);
          const mine = words.length ? words.every((f) => own.has(f)) : block.from >= mark.start.from && block.to <= to;
          if (mine && !(block.p && /sectPr/.test(block.p.pPr))) out.add(block);
          else for (const f of words) if (own.has(f)) replace(f.seg.tag, f.seg.to, `<${w}t>`);
        }
        const head = headingOf(mark);
        if (head && head.direct && !out.has(head.block) && !kept.some((k) => headingOf(k.mark) === head)) {
          const at = doc.blocks.indexOf(head.block); let i = at + 1;
          while (i < doc.blocks.length && !(doc.blocks[i].p && doc.blocks[i].p.heading) && doc.blocks[i].name !== 'sectPr' && out.has(doc.blocks[i])) i++;
          if (i === doc.blocks.length || (doc.blocks[i].p && doc.blocks[i].p.heading) || doc.blocks[i].name === 'sectPr') out.add(head.block);
        }
      }
      if (out.size) {
        const cut = new Set(gone.map((b) => markOf(b.name)).flatMap((x) => [x.start.from, x.end ? x.end.from : -1]));
        for (const block of out) {
          for (let i = edits.length - 1; i >= 0; i--) if (edits[i].from >= block.from && edits[i].to <= block.to) edits.splice(i, 1);
          replace(block.from, block.to, block.marks.filter((x) => !cut.has(x.from)).map(tag).join(''));
        }
      }
      // The new sections, each after the one before it: at the next heading, so that no other section comes under the new one's.
      let id = doc.maxId;
      for (const s of added) {
        const i = sections.indexOf(s); const prev = sections.slice(0, i).reverse().map((o) => markOf(o.avsnitt)).find(Boolean) || null; const next = sections.slice(i + 1).map((o) => markOf(o.avsnitt)).find(Boolean) || null;
        const endOf = (mark) => (mark.end || mark.start).from;
        let at = doc.blocks.findIndex((b) => prev && b.from <= endOf(prev) && b.to >= endOf(prev)); let place = -1;
        if (prev) { if (at < 0) at = doc.blocks.findIndex((b) => b.from > endOf(prev)) - 1; for (let k = at + 1; k < doc.blocks.length && place < 0; k++) if ((doc.blocks[k].p && doc.blocks[k].p.heading) || (doc.blocks[k].name === 'sectPr')) place = doc.blocks[k].from; }
        else if (next) { const head = headingOf(next); place = head && head.direct ? head.from : (doc.blocks.find((b) => b.to > next.start.from) || { from: doc.bodyEnd }).from; }
        if (place < 0) { const tail = doc.blocks[doc.blocks.length - 1]; place = tail && tail.name === 'sectPr' ? tail.from : doc.bodyEnd; }
        const like = headingOf(prev || next || { para: doc.paragraphs.length - 1 });
        const head = !s.rubrik ? '' : like ? paragraph(s.rubrik, like) : `<${w}p><${w}pPr><${w}outlineLvl ${w}val="1"/></${w}pPr>${run(s.rubrik, `<${w}rPr><${w}b/></${w}rPr>`)}</${w}p>`;
        const body = doc.paragraphs.find((p) => p.direct && !p.heading && !p.held && p.words && prev && p.from >= prev.start.from) || null;
        const lines = str(s.text).split('\n').filter(Boolean); const spans = !!s.rubrik && lines[0] === s.rubrik;
        const from = `<${w}bookmarkStart ${w}id="${++id}" ${w}name="${text.escapeHtml(s.avsnitt)}"/>`; const to = `<${w}bookmarkEnd ${w}id="${id}"/>`;
        const words = (spans ? lines.slice(1) : lines).map((x) => paragraph(x, body)).join('');
        insert(place, spans ? from + head + words + to : head + from + (words || paragraph('', body)) + to);
      }

      // One text out of the changes, from the end; what is put in stands before what is replaced at the same place.
      const all = edits.concat(Array.from(inserts, ([at, words]) => ({ from: at, to: at, text: words }))).sort((a, b) => a.from - b.from || a.to - b.to);
      let made = ''; let at = 0;
      for (const e of all) { if (e.from < at) return null; made += xml.slice(at, e.from) + e.text; at = e.to; }
      made += xml.slice(at);
      parts[PART] = new TextEncoder().encode(made);
      const file = new Uint8Array(await (await zip.createZip(parts)).arrayBuffer());

      // Read again: every section says what it should, and no other is changed but by a section it holds.
      const got = new Map((await delivery.readDocx(file)).map((b) => [b.name, b]));
      const touched = edited.concat(added);
      for (const s of touched) { const b = got.get(s.avsnitt); if (!b || b.noEnd || b.text !== (str(s.text) || b.text) || (s.rubrik && (byName.get(s.avsnitt) || { rubrik: 'x' }).rubrik && b.rubrik !== s.rubrik && !headings.includes(s.avsnitt))) return null; }
      const flows = touched.map((s) => markOf(s.avsnitt)).concat(gone.map((b) => markOf(b.name))).filter(Boolean).map((mark) => new Set(flowOf(mark)));
      for (const s of sections) {
        if (touched.includes(s)) continue;
        const b = got.get(s.avsnitt); const mark = markOf(s.avsnitt);
        if (!b || (b.text !== s.text && !(mark && flows.some((f) => flowOf(mark).some((x) => f.has(x)))))) return null;
      }
      return gone.some((b) => got.has(b.name)) ? null : { bytes: file, changed: touched.length + gone.length, headings };
    }
    return { patch, read, hunks };
  });
})();
