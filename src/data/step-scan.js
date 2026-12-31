// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * All of an IFC file read for a few of its statements, whatever its size (P-572, P-1444). A file larger than HERE is read in a worker:
 * it gets the bytes in pieces, keeps the text in parts cut between two statements, as one string cannot hold the largest files, or only
 * what each part has of what is asked for (P-3274), and sends back only that, so that the page never stands still for the size of a file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/step-scan', [], () => {
    /** A file larger than this is read in a worker: its text takes longer than the page may stand still. */
    const HERE = 1024 * 1024;
    /** The bytes handed to the worker at a time: a copy of so much takes the page a few milliseconds. */
    const PIECE = 4 * 1024 * 1024;
    /**
     * The worker's part: the bytes come in pieces, each answered with its room for the next, and `self.readParts` (set before it) reads the
     * parts when all have come: their text, or what `self.eachPart(text, first)` took of each.
     */
    function dataspatiumStepWorker() {
      const dec = new TextDecoder('latin1'); const parts = []; let rest = '';
      // @ts-ignore
      const keep = (s) => { parts.push(self.eachPart ? self.eachPart(s, !parts.length) : s); };
      /** Where the last whole statement of a text ends: a semicolon with the next statement's id after it; 0 without one. */
      const cutOf = (s) => {
        for (let i = s.lastIndexOf(';'); i > 0; i = s.lastIndexOf(';', i - 1)) if (/^\s*#\d+\s*=/.test(s.slice(i + 1, i + 200))) return i + 1;
        return 0;
      };
      self.onmessage = (ev) => {
        try {
          if (ev.data.piece) {
            const s = rest + dec.decode(ev.data.piece); const cut = cutOf(s);
            if (cut) keep(s.slice(0, cut));
            rest = s.slice(cut);
            self.postMessage({ ok: true, room: ev.data.piece.buffer }, [ev.data.piece.buffer]);
            return;
          }
          keep(rest);
          // @ts-ignore
          self.postMessage({ ok: true, got: self.readParts(parts) });
        } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
      };
    }
    const stopped = () => new DOMException('stopped', 'AbortError');
    /**
     * A file's parts read in a worker. @param {Uint8Array} bytes kept by the caller
     * @param {string} source an expression, the function that takes the parts and gives what is sent back
     * @param {{signal?: AbortSignal, onProgress?: (share: number) => void, each?: string}} [o] onProgress: 0 to 1; each: an expression, the
     *   function that says what is kept of a part instead of its text, when no part is needed to read another @returns {Promise<any>}
     */
    async function inWorker(bytes, source, o = {}) {
      if (o.signal && o.signal.aborted) throw stopped();
      const worker = D.workers.create({ namespace: 'step-scan', source: `self.readParts = ${source};\n${o.each ? `self.eachPart = ${o.each};\n` : ''}${D.workers.functionSource(dataspatiumStepWorker)}`, name: 'step-scan' });
      let stop = () => {};
      try {
        return await new Promise((resolve, reject) => {
          stop = () => reject(stopped());
          if (o.signal) o.signal.addEventListener('abort', stop);
          let sent = 0;
          const next = (/** @type {ArrayBuffer|null} */ room) => {
            if (sent >= bytes.length) { worker.postMessage({ end: true }); return; }
            // A copy, which is handed over: the caller keeps its own. The room comes back, so that a large file does not take its size again.
            const part = bytes.subarray(sent, sent + PIECE); const piece = room && room.byteLength >= part.length ? new Uint8Array(room, 0, part.length) : new Uint8Array(part.length);
            piece.set(part); sent += piece.length;
            worker.postMessage({ piece }, [piece.buffer]);
          };
          worker.onmessage = (ev) => {
            if (!ev.data.ok) { reject(new Error(ev.data.error)); return; }
            if ('got' in ev.data) { resolve(ev.data.got); return; }
            if (o.onProgress) o.onProgress(0.9 * sent / bytes.length);
            next(ev.data.room);
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'step-scan')));
          next(null);
        });
      } finally { if (o.signal) o.signal.removeEventListener('abort', stop); worker.terminate(); }
    }
    /**
     * The statements asked for out of a file's parts, one on each line, after the file's header. It stands alone: a worker gets it as text.
     * @param {string[]} parts @param {{keep?: string[], named?: string, rooted?: boolean}} what keep: classes in capitals; named: a
     *   regular expression, every statement that has it; rooted: every statement that begins with a GlobalId
     * @param {boolean} [on] the parts go on from others, and have no header @returns {string}
     */
    function dataspatiumStepPick(parts, what, on = false) {
      const keep = new Set(what.keep || []); const named = what.named ? new RegExp(what.named, 'i') : null; const out = [];
      const start = on ? '' : String(parts[0] || '').slice(0, 65536); const data = start.search(/\bDATA\s*;/i); if (data > 0) out.push(start.slice(0, data));
      for (const s of parts) {
        const look = !!named && named.test(s); const re = /#\d+\s*=\s*([A-Z0-9_]+)\s*\(/gi; let quote = -1;
        /** After the semicolon that ends a statement, one in a string not counted. The next quote is remembered: megabytes of points have none. */
        const endOf = (from) => {
          for (let i = from; ;) {
            const semi = s.indexOf(';', i); if (semi < 0) return s.length;
            if (quote < i) { quote = s.indexOf("'", i); if (quote < 0) quote = Infinity; }
            if (quote > semi) return semi + 1;
            const close = s.indexOf("'", quote + 1); if (close < 0) return s.length;
            i = close + 1;
          }
        };
        for (let m = re.exec(s); m; m = re.exec(s)) {
          const end = endOf(re.lastIndex);
          const take = keep.has(m[1].toUpperCase()) || (!!what.rooted && /^\s*'[^']{22}'/.test(s.slice(re.lastIndex, re.lastIndex + 60))) || (look && /** @type {RegExp} */ (named).test(s.slice(m.index, end)));
          if (take) out.push(s.slice(m.index, end));
          re.lastIndex = end;
        }
      }
      return out.join('\n');
    }
    /**
     * A file's statements of some kinds read by functions that take a text. The functions stand alone, as a worker gets them as text;
     * what they give is sent back, so they give little.
     * @param {Uint8Array} bytes @param {{keep?: string[], named?: string, rooted?: boolean}} what (dataspatiumStepPick)
     * @param {Record<string, [(text: string, ...args: any[]) => any, ...any[]]>} readers by name, each with what it takes after the text
     * @param {{signal?: AbortSignal, onProgress?: (share: number) => void, here?: number}} [o] here: read on the page up to this size
     * @returns {Promise<Record<string, any>>} what each reader gave, by name
     */
    async function read(bytes, what, readers, o = {}) {
      const names = Object.keys(readers);
      if (bytes.length <= (o.here === undefined ? HERE : o.here)) {
        const text = dataspatiumStepPick([new TextDecoder('latin1').decode(bytes)], what);
        return Object.fromEntries(names.map((k) => [k, readers[k][0](text, ...readers[k].slice(1))]));
      }
      const list = names.map((k) => `${JSON.stringify(k)}: (text) => (${readers[k][0]})(text, ...${JSON.stringify(readers[k].slice(1))})`);
      return inWorker(bytes, `((readers) => (parts) => { const text = parts.filter(Boolean).join('\\n'); return Object.fromEntries(Object.entries(readers).map(([k, f]) => [k, f(text)])); })({ ${list.join(', ')} })`, Object.assign({}, o, { each: `(text, first) => (${dataspatiumStepPick})([text], ${JSON.stringify(what)}, !first)` }));
    }
    return { HERE, PIECE, inWorker, read };
  });
})();
