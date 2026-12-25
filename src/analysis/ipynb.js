// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Jupyter notebooks (.ipynb, nbformat 4, nbformat.readthedocs.io) read as notebooks and written from them. A code cell gets the
 * language of the kernel, of the cell (Visual Studio Code's languageId) or of its magic (%%R, %%sql); code in another language stays
 * as a code block in a text cell, and other magics and shell commands become comments, since they are no Python. The file is not
 * trusted: nothing in it runs when it is read, and its HTML is never shown. Of an HTML output only the text of the cells of one plain
 * table is kept, read in a document of its own that runs and loads nothing; pictures are kept as PNG and JPEG, SVG never.
 * What could not be kept is counted and told.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/ipynb', ['analysis/notebooks', 'platform/text'], (notebooks, text) => {
    const LIMITS = { file: 100e6, text: 200000, html: 5e6, side: 20000, pixels: 50e6 };
    const LANGUAGES = { python: 'python', python3: 'python', ipython: 'python', r: 'r', ir: 'r', sql: 'sql', postgresql: 'sql', sqlite: 'sql' };
    const KERNELS = {
      python: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python', file_extension: '.py', mimetype: 'text/x-python' } },
      r: { kernelspec: { display_name: 'R', language: 'R', name: 'ir' }, language_info: { name: 'R', file_extension: '.r', mimetype: 'text/x-r-source' } },
    };
    /** A text of the format: one string or a list of lines. */
    const joined = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').join('') : typeof v === 'string' ? v : '');
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
    const languageOf = (name) => own(LANGUAGES, String(name || '').toLowerCase()) || '';
    // eslint-disable-next-line no-control-regex
    const plain = (s) => { const v = String(s).replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\n$/, ''); return v.length > LIMITS.text ? v.slice(0, LIMITS.text) + '\n…' : v; };

    /** Whether a parsed JSON file is a Jupyter notebook, of any version. @param {any} o */
    const is = (o) => !!o && typeof o.nbformat === 'number' && (Array.isArray(o.cells) || Array.isArray(o.worksheets));

    /** The columns whose every value is a number, as numbers; NaN in them is empty. @param {any[][]} rows @param {number} width */
    function typed(rows, width) {
      const empty = (v) => v === null || v === '' || v === 'NaN';
      for (let c = 0; c < width; c++) {
        const filled = rows.map((r) => r[c]).filter((v) => !empty(v));
        if (filled.length && filled.every((v) => typeof v === 'string' && /^-?(0|[1-9]\d{0,14})(\.\d+)?(e[+-]?\d+)?$/i.test(v))) for (const r of rows) r[c] = empty(r[c]) ? null : Number(r[c]);
      }
      return rows;
    }
    /** The one plain table of an HTML output as columns and rows, or null when it is anything else. @param {string} html */
    function tableOf(html) {
      if (html.length > LIMITS.html || !/<table[\s>]/i.test(html)) return null;
      const tables = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('table');
      if (tables.length !== 1 || Array.from(tables[0].querySelectorAll('[colspan], [rowspan]')).some((c) => /** @type {any} */ (c).colSpan > 1 || /** @type {any} */ (c).rowSpan > 1)) return null;
      const [head, ...body] = Array.from(tables[0].rows);
      if (!head || (tables[0].tHead && tables[0].tHead.rows.length > 1) || Array.from(head.cells).some((c) => c.tagName !== 'TH')) return null;
      const columns = Array.from(head.cells).map((c) => String(c.textContent).trim());
      if (!columns.length || body.some((r) => r.cells.length !== columns.length)) return null;
      const rows = body.slice(0, notebooks.SQL_LIMIT).map((r) => Array.from(r.cells).map((c) => String(c.textContent).trim()));
      return { kind: 'table', columns, rows: typed(rows, columns.length), truncated: body.length > rows.length };
    }
    /** The size a JPEG says it has, from its frame header (SOFn), or null; a picture's size is told before it is decoded. @param {Uint8Array} b @returns {number[]|null} */
    function jpegSize(b) {
      if (b[0] !== 0xff || b[1] !== 0xd8) return null;
      let i = 2;
      while (i + 9 < b.length && b[i] === 0xff) {
        const m = b[i + 1];
        if (m === 0xff) { i++; continue; }
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        if (m === 0xd9 || m === 0xda) return null;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b[i + 7] * 256 + b[i + 8], b[i + 5] * 256 + b[i + 6]];
        i += 2 + Math.max(2, b[i + 2] * 256 + b[i + 3]);
      }
      return null;
    }
    /** A picture's base64 as a cell output (a JPEG drawn as PNG, which the documents take), or null when it is none. */
    async function pictureOf(b64, type) {
      const clean = b64.replace(/\s+/g, '');
      if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
      try {
        const bytes = Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
        let size = null;
        if (type !== 'image/png') size = jpegSize(bytes);
        else if (bytes.length >= 33 && bytes[0] === 0x89 && bytes[1] === 0x50) { const dv = new DataView(bytes.buffer); size = [dv.getUint32(16), dv.getUint32(20)]; }
        if (!size || !size[0] || !size[1] || size[0] > LIMITS.side || size[1] > LIMITS.side || size[0] * size[1] > LIMITS.pixels) return null;
        const bitmap = await createImageBitmap(new Blob([bytes], { type }));
        const { width, height } = bitmap;
        try {
          if (type === 'image/png') return { kind: 'image', dataUrl: 'data:image/png;base64,' + clean, width, height };
          const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
          /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(bitmap, 0, 0);
          return { kind: 'image', dataUrl: canvas.toDataURL('image/png'), width, height };
        } finally { bitmap.close(); }
      } catch (_err) { return null; }
    }

    /** The outputs of a code cell. @param {any[]} list @param {Record<string, number>} left what was left out, counted */
    async function outputsOf(list, left) {
      const out = [];
      const say = (kind, s) => { const last = out[out.length - 1]; if (kind === 'text' && last && last.kind === 'text' && last.stream) last.text += '\n' + s; else out.push({ kind, text: s, stream: kind === 'text' }); };
      for (const o of list.map(obj)) {
        if (o.output_type === 'stream') { const s = plain(joined(o.text)); if (s) say('text', s); continue; }
        if (o.output_type === 'error') {
          const trace = Array.isArray(o.traceback) ? plain(o.traceback.filter((x) => typeof x === 'string').join('\n')) : '';
          out.push({ kind: 'error', text: trace || plain(`${o.ename || ''}: ${o.evalue || ''}`) });
          continue;
        }
        if (o.output_type !== 'display_data' && o.output_type !== 'execute_result') continue;
        const data = obj(o.data);
        const type = ['image/png', 'image/jpeg'].find((x) => joined(data[x]));
        const picture = type ? await pictureOf(joined(data[type]), type) : null;
        if (picture) { out.push(picture); continue; }
        if (type || data['image/svg+xml']) left.picture++;
        const html = joined(data['text/html']);
        const table = html ? tableOf(html) : null;
        if (table) { out.push(table); continue; }
        const said = plain(joined(data['text/plain']) || joined(data['text/markdown']) || joined(data['text/latex']));
        if (html || Object.keys(data).some((k) => /^application\//.test(k)) || (!said && !type && !data['image/svg+xml'] && Object.keys(data).length)) left.output++;
        if (said) out.push({ kind: 'text', text: said });
      }
      return out.map((o) => { if ('stream' in o) delete o.stream; return o; });
    }

    /**
     * Python with IPython's magics and shell commands made comments. Only a line that begins a statement is one: in a text over several
     * lines, within brackets and after a backslash % and ! are the code's own. @param {string} code @returns {{code: string, count: number}}
     */
    function withoutMagic(code) {
      const command = /([ \t]*)(%{1,2}|!)(?=[A-Za-z])/y;
      let out = ''; let i = 0; let depth = 0; let begins = true; let count = 0;
      const to = (end) => { out += code.slice(i, end); i = end; };
      const lineEnd = () => { const n = code.indexOf('\n', i); return n < 0 ? code.length : n; };
      while (i < code.length) {
        if (begins) {
          begins = false; command.lastIndex = i;
          const m = command.exec(code);
          if (m) { count++; out += `${m[1]}pass  # ${m[2]}`; i = command.lastIndex; to(lineEnd()); continue; }
        }
        const c = code[i];
        if (c === '\n') { to(i + 1); begins = depth === 0; } else if (c === '#') to(lineEnd());
        else if (c === '\\') to(i + (code[i + 1] === '\r' ? 3 : 2));
        else if (c === '"' || c === "'") {
          const quote = code.startsWith(c.repeat(3), i) ? c.repeat(3) : c; let j = i + quote.length;
          while (j < code.length && !code.startsWith(quote, j) && (quote.length === 3 || code[j] !== '\n')) j += code[j] !== '\\' ? 1 : code[j + 1] === '\r' ? 3 : 2;
          to(j < code.length && code[j] !== '\n' ? j + quote.length : Math.min(j, code.length));
        } else { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth = Math.max(0, depth - 1); to(i + 1); }
      }
      return { code: out, count };
    }

    /** A code as a block of a text cell, fenced longer than any fence in it. */
    function fenced(code, lang) {
      const marks = '`'.repeat(Math.max(3, ...(code.match(/`+/g) || []).map((m) => m.length + 1)));
      return `${marks}${String(lang).replace(/[^\w+#-]/g, '')}\n${code.replace(/\n$/, '')}\n${marks}`;
    }

    /**
     * A Jupyter notebook as a notebook, not saved, and what was left out of it.
     * @param {string} source the file's text @param {string} [name] the file's name
     * @returns {Promise<{notebook: any, left: string}>}
     */
    async function read(source, name = '') {
      if (source.length > LIMITS.file) throw new Error(D.t('nb.ipynb.err.size', { mb: LIMITS.file / 1e6 }));
      let file;
      try { file = JSON.parse(source.replace(/^\ufeff/, '')); } catch (_err) { throw new Error(D.t('err.invalid.json')); }
      if (!is(file)) throw new Error(D.t('nb.ipynb.err.format'));
      if (file.nbformat !== 4 || !Array.isArray(file.cells)) throw new Error(D.t('nb.ipynb.err.version', { version: file.nbformat }));
      const meta = obj(file.metadata);
      const named = obj(meta.kernelspec).language || obj(meta.language_info).name || obj(meta.kernelspec).name || 'python';
      const left = { code: 0, magic: 0, output: 0, picture: 0 };
      const cells = [];
      for (const c of file.cells.map(obj)) {
        let code = joined(c.source);
        if (c.cell_type === 'markdown') { left.picture += Object.keys(obj(c.attachments)).length; cells.push(notebooks.cell('markdown', code)); continue; }
        if (c.cell_type !== 'code') { if (code.trim()) cells.push(notebooks.cell('markdown', fenced(code, ''))); continue; }
        let said = String(obj(obj(c.metadata).vscode).languageId || named);
        const magic = code.match(/^\s*%%(\w+)[^\n]*(\n|$)/);
        if (magic && !/^(time|timeit|capture|prun)$/.test(magic[1])) {
          said = magic[1];
          if (languageOf(said)) code = code.slice(magic[0].length);
        }
        const language = languageOf(said);
        const outputs = await outputsOf(Array.isArray(c.outputs) ? c.outputs : [], left);
        if (!language) {
          // Its outputs go with it as text; a text cell has none of its own.
          left.code++;
          cells.push(notebooks.cell('markdown', [fenced(code, said)].concat(outputs.filter((o) => o.text).map((o) => fenced(o.text, ''))).join('\n\n')));
          left.output += outputs.filter((o) => !o.text).length;
          continue;
        }
        if (language === 'python') { const bare = withoutMagic(code); code = bare.code; left.magic += bare.count; }
        cells.push(Object.assign(notebooks.cell(language, code), { outputs }));
      }
      const title = String(name).replace(/\.json$/i, '').replace(/\.ipynb$/i, '').trim() || (typeof meta.title === 'string' ? meta.title.trim() : '') || D.t('nb.imported.name');
      const list = Object.keys(left).filter((k) => left[k]).map((k) => D.t('nb.ipynb.left.' + k, { n: left[k] }));
      return { notebook: { id: null, name: title, datasetId: null, datasetName: '', datasetShort: '', cells }, left: list.length ? D.t('nb.ipynb.left', { list: list.join(', ') }) : '' };
    }

    /** Read a Jupyter notebook and add it: the saved notebook, with what was left out as `left`. @param {string} source @param {string} [name] */
    async function importJson(source, name) {
      const { notebook, left } = await read(source, name);
      return Object.assign({}, await notebooks.save(notebook), { left });
    }

    /** One output of a cell as Jupyter keeps it, or null. @param {any} o */
    function outputFor(o) {
      const shown = (data) => ({ output_type: 'display_data', data, metadata: {} });
      if (o.kind === 'text') return { output_type: 'stream', name: 'stdout', text: o.text + '\n' };
      if (o.kind === 'error') return { output_type: 'error', ename: 'Error', evalue: o.text, traceback: [o.text] };
      if (o.kind === 'dataset') return { output_type: 'stream', name: 'stdout', text: D.t('nb.new.dataset', { name: o.name, rows: o.rows }) + '\n' };
      if (o.kind === 'image') { const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(String(o.dataUrl)); return m ? shown({ [m[1]]: m[2] }) : null; }
      if (o.kind !== 'table') return null;
      const cell = (tag, v) => `<${tag}>${text.escapeHtml(v === null || v === undefined ? '' : String(v))}</${tag}>`;
      const row = (tag, list) => `<tr>${list.map((v) => cell(tag, v)).join('')}</tr>`;
      return shown({
        'text/html': `<table><thead>${row('th', o.columns)}</thead><tbody>${o.rows.map((r) => row('td', r)).join('')}</tbody></table>`,
        'text/plain': [o.columns].concat(o.rows).map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v))).join('\t')).join('\n'),
      });
    }

    /**
     * A notebook as a Jupyter notebook. Its kernel is R when all the code is R, else Python, where a cell in another language runs by its
     * magic (%%R of rpy2, %%sql of JupySQL; R's kernel has none); such a cell also says its language in its metadata.
     * @param {any} nb @param {{includeCode?: boolean}} [options] @returns {string}
     */
    function write(nb, options = {}) {
      const cells = nb.cells || [];
      const count = (type) => cells.filter((c) => c.type === type).length;
      const kernel = count('r') && !count('python') && !count('sql') ? 'r' : 'python';
      const used = new Set();
      const idOf = (c, i) => { let id = /^[\w-]{1,64}$/.test(String(c.id || '')) ? c.id : 'cell-' + (i + 1); while (used.has(id)) id = `cell-${i + 1}-${used.size}`; used.add(id); return id; };
      return JSON.stringify({
        cells: cells.map((c, i) => {
          const source = String(c.source || '');
          if (c.type === 'markdown') return { cell_type: 'markdown', id: idOf(c, i), metadata: {}, source };
          const magic = kernel === 'python' && c.type !== 'python' ? (c.type === 'r' ? '%%R\n' : '%%sql\n') : '';
          return {
            cell_type: 'code', id: idOf(c, i), execution_count: null, metadata: c.type === kernel ? {} : { vscode: { languageId: c.type } },
            source: options.includeCode === false ? '' : magic + source, outputs: (c.outputs || []).map(outputFor).filter(Boolean),
          };
        }),
        metadata: Object.assign({ title: nb.name || '' }, KERNELS[kernel]), nbformat: 4, nbformat_minor: 5,
      }, null, 1) + '\n';
    }

    return { is, read, write, importJson, LIMITS };
  });
})();
