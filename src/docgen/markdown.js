// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Markdown subset -> document model. Blocks: heading (1-4), paragraph, list (ordered or not), table,
 * image, code (fenced with ```), rule, pagebreak. Inline runs: bold (**x**), italic (*x* or _x_), code (`x`), links [t](url), and a backslash before
 * one of \ ` * _ [ ] | # + - . > for the character itself (also in table cells, where \| is a pipe that does not split).
 * Block tokens (\u0000TABLE:n\u0000 etc.) come from docgen/template.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/markdown', [], () => {
    const TOKEN = '\u0000';
    const RE_TOKEN = /^\u0000(TABLE|IMAGE):(\d+)\u0000$|^\u0000PAGEBREAK\u0000$/;
    /** The characters a backslash makes literal. */
    const RE_ESCAPED = /\\([\\`*_[\]()|#+\-.>])/g;

    /**
     * A value as literal text on one line of a template: NUL (the block tokens' mark) dropped, white space and line breaks as one
     * space, the inline markers escaped, and a heading, list or quote marker at the start escaped too, so that data never becomes
     * markup. @param {any} v @returns {string}
     */
    function literal(v) {
      if (v === null || v === undefined) return '';
      const s = String(v).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]|]/g, '\\$&');
      return s.replace(/^([#>+-])/, '\\$1').replace(/^(\d+)([.)])(?=\s)/, '$1\\$2');
    }

    /** Inline markup to runs. An underscore inside a word (a file's or a column's name) is one, as CommonMark says. */
    function inline(text) {
      const runs = [];
      const re = /(\\([\\`*_[\]()|#+\-.>])|\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*([^*\s][^*]*?)\*|(?<![\p{L}\p{N}])_([^_\s][^_]*?)_(?![\p{L}\p{N}]))/gu;
      let last = 0; let m;
      const push = (run) => { const prev = runs[runs.length - 1]; if (Object.keys(run).length === 1 && prev && Object.keys(prev).length === 1) prev.text += run.text; else runs.push(run); };
      while ((m = re.exec(text))) {
        if (m.index > last) push({ text: text.slice(last, m.index) });
        if (m[2] !== undefined) push({ text: m[2] });
        else if (m[3] !== undefined) runs.push({ text: unescaped(m[3]), bold: true });
        else if (m[4] !== undefined) runs.push({ text: m[4], code: true });
        else if (m[5] !== undefined) { const text = unescaped(m[5].replace(/`([^`]+)`/g, '$1')); runs.push({ text: text.trim() ? text : m[6], link: m[6] }); } // a link's text may be code
        else if (m[7] !== undefined) runs.push({ text: unescaped(m[7]), italic: true });
        else if (m[8] !== undefined) runs.push({ text: unescaped(m[8]), italic: true });
        last = m.index + m[0].length;
      }
      if (last < text.length) push({ text: text.slice(last) });
      return runs.length ? runs : [{ text: '' }];
    }
    const plain = (runs) => runs.map((r) => r.text).join('');
    const unescaped = (s) => String(s).replace(RE_ESCAPED, '$1');

    /** The cells of a table row: split at the pipes that are not escaped, each cell's escapes undone. */
    function parsePipeRow(line) {
      let s = line.trim();
      if (s.startsWith('|')) s = s.slice(1);
      if (s.endsWith('|') && !/(^|[^\\])(\\\\)*\\\|$/.test(s)) s = s.slice(0, -1);
      const cells = []; let cell = '';
      for (let i = 0; i < s.length; i++) {
        if (s[i] === '\\' && i + 1 < s.length) { cell += s[i] + s[i + 1]; i++; } else if (s[i] === '|') { cells.push(cell); cell = ''; } else cell += s[i];
      }
      cells.push(cell);
      return cells.map((c) => c.trim());
    }
    /** A cell's links to the web and to mail; the rest of a cell's markup is left as it stands, since cells often hold bare data. */
    const RE_CELL_LINK = /(?<!\\)\[((?:\\.|[^\]\\])+)\]\(((?:https?:|mailto:)[^)\s]+)\)/gi;
    /** A cell as runs, or null without a link. @param {string} raw @returns {any[]|null} */
    function cellRuns(raw) {
      const runs = []; let last = 0;
      for (const m of raw.matchAll(RE_CELL_LINK)) {
        if (m.index > last) runs.push({ text: unescaped(raw.slice(last, m.index)) });
        runs.push({ text: unescaped(m[1]).trim() ? unescaped(m[1]) : m[2], link: m[2] });
        last = m.index + m[0].length;
      }
      if (!runs.length) return null;
      if (last < raw.length) runs.push({ text: unescaped(raw.slice(last)) });
      return runs;
    }
    const isSeparator = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

    /**
     * @param {string} text rendered template text
     * @param {{tables?: any[], images?: any[]}} [resolved]
     * @returns {{blocks: any[]}}
     */
    function parse(text, resolved = {}) {
      const blocks = [];
      const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
      let para = []; let list = null;
      const flushPara = () => { if (para.length) { blocks.push({ type: 'paragraph', runs: inline(para.join(' ').trim()) }); para = []; } };
      const flushList = () => { if (list) { list.items = list.items.map(inline); blocks.push(list); list = null; } };
      const flush = () => { flushPara(); flushList(); };
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const tok = line.trim().match(RE_TOKEN);
        if (tok) {
          flush();
          if (line.trim() === TOKEN + 'PAGEBREAK' + TOKEN) blocks.push({ type: 'pagebreak' });
          else if (tok[1] === 'TABLE') { const tb = (resolved.tables || [])[Number(tok[2])]; if (tb && !tb.error) blocks.push(Object.assign({ type: 'table' }, tb)); else blocks.push({ type: 'paragraph', runs: [{ text: (tb && tb.error) || D.t('doc.table.missing'), italic: true }] }); }
          else { const im = (resolved.images || [])[Number(tok[2])]; if (im && im.png) blocks.push(Object.assign({ type: 'image' }, im)); else blocks.push({ type: 'paragraph', runs: [{ text: (im && im.error) || D.t('doc.chart.missing'), italic: true }] }); }
          continue;
        }
        const fence = line.match(/^\s{0,3}(`{3,})\s*([\w+#-]*)[^`]*$/);
        if (fence) {
          // Code to the fence that closes it, or to the end; nothing in it is markup.
          flush();
          const code = [];
          for (i++; i < lines.length && !(lines[i].trim().startsWith(fence[1]) && /^`+$/.test(lines[i].trim())); i++) code.push(lines[i].split(TOKEN).join(''));
          blocks.push({ type: 'code', text: code.join('\n'), language: fence[2] });
          continue;
        }
        const heading = line.match(/^(#{1,4})\s+(.*\S)\s*#*\s*$/);
        if (heading) { flush(); blocks.push({ type: 'heading', level: heading[1].length, runs: inline(heading[2]) }); continue; }
        if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); blocks.push({ type: 'rule' }); continue; }
        const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
        const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
        if (bullet || numbered) {
          flushPara();
          const ordered = !!numbered;
          if (!list || list.ordered !== ordered) { flushList(); list = { type: 'list', ordered, items: [] }; }
          list.items.push((bullet || numbered)[1].trim());
          continue;
        }
        if (line.trim().startsWith('|') && i + 1 < lines.length && isSeparator(lines[i + 1])) {
          flush();
          const columns = parsePipeRow(line).map(unescaped);
          const align = parsePipeRow(lines[i + 1]).map((c) => (/^:?-+:$/.test(c) && !c.startsWith(':') ? 'right' : (/^:-+:$/.test(c) ? 'center' : 'left')));
          const rows = [];
          i += 2;
          while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(parsePipeRow(lines[i])); i++; }
          i--;
          const linked = rows.map((r) => columns.map((_, c) => cellRuns(r[c] || '')));
          const texts = rows.map((r, i) => columns.map((_, c) => (linked[i][c] ? plain(linked[i][c]) : unescaped(r[c] || ''))));
          // `linked` the runs of the cells that have links, beside the rows' plain texts.
          blocks.push(Object.assign({ type: 'table', columns, rows: texts, numeric: align.map((a) => a === 'right'), caption: '' }, linked.some((r) => r.some(Boolean)) ? { linked } : {}));
          continue;
        }
        if (!line.trim()) { flush(); continue; }
        // A line set in under a list goes on with its last item, as a long item is written in a document.
        if (list && /^\s{2,}/.test(line)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
        flushList();
        para.push(line.trim());
      }
      flush();
      return { blocks };
    }

    /** First heading text, for titles and file names. */
    function title(ast) { const hd = ast.blocks.find((b) => b.type === 'heading'); return hd ? plain(hd.runs) : ''; }

    /** The blocks with heading levels that begin at 1 and never skip one, for a reader who moves by headings. @param {any[]} blocks @returns {any[]} */
    function outline(blocks) {
      let level = 0;
      return blocks.map((b) => { if (b.type !== 'heading') return b; level = Math.max(1, Math.min(b.level, level + 1)); return level === b.level ? b : Object.assign({}, b, { level }); });
    }

    return { parse, outline, inline, plain, title, literal, TOKEN };
  });
})();
