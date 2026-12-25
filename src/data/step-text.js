// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A STEP file (IFC) as text to read, one statement per line, for the view STEP-kod (B-183, F611 a, UL-130). A worker of its own
 * decodes the file, splits it into statements (a record that the file breaks over several lines becomes one line, a comment a line
 * of its own) and keeps, per line, the record's id and the ids it refers to. The page asks for the lines in chunks, so that it
 * never holds the whole text in one message and can add each chunk to the editor in a slice of its own; it asks the worker to
 * search the lines and to give a record's neighbours (the records it refers to and those that refer to it, one step).
 *
 *   const r = await stepText.open(bytes);      // r.count lines, r.ids[line] the record's id (0 for none), r.lineOf(id)
 *   for (let text; (text = await r.next(5000)) !== null;) addLines(text);   // the next 5 000 lines, null at the end
 *   const hits = await r.search('IfcWall');     // {lines: Int32Array, total}
 *   const near = await r.neighbours([123]);     // {lines: Int32Array, text}
 *   const cls = await r.classes([12, 13]);       // {12: 'IFCCARTESIANPOINT', 13: null}
 *   const file = await r.ruleFile(123, [45], 3000); // the lines the editor tries the schema's rules on
 *   r.close();
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumStepTextWorker() {
    'use strict';
    /** The longest line shown; a longer record (a list of thousands of points) ends in " … [+n]". */
    var CAP = 20000;
    var CHUNK = 10000;
    var SEARCH_MAX = 100000;
    var lines = []; var ids = new Int32Array(0); var refStart = new Int32Array(1); var refTo = new Int32Array(0);
    var lineOf = new Int32Array(0); var inStart = null; var inFrom = null; var at = 0; var fileSchema = '';

    /** The statements of the text, each a line, with their ids and references. @param {string} text */
    function split(text) {
      var out = []; var idList = []; var refs = []; var starts = [0];
      var n = text.length; var i = 0; var maxId = 0;
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c <= 32) { i++; continue; }
        var s = i;
        if (c === 47 && text.charCodeAt(i + 1) === 42) {
          var e0 = text.indexOf('*/', i + 2);
          i = e0 < 0 ? n : e0 + 2;
          out.push(text.slice(s, i).replace(/\s*[\r\n]+\s*/g, ' ')); idList.push(0); starts.push(refs.length);
          continue;
        }
        var id = 0;
        if (c === 35) {
          var j = i + 1; var d;
          while (j < n && (d = text.charCodeAt(j)) >= 48 && d <= 57) { id = id * 10 + d - 48; j++; }
          while (j < n && text.charCodeAt(j) <= 32) j++;
          if (text.charCodeAt(j) !== 61) id = 0;
          else i = j + 1;
        }
        var inStr = false; var broken = false;
        while (i < n) {
          c = text.charCodeAt(i);
          if (c === 39) inStr = !inStr;
          else if (!inStr) {
            if (c === 59) break;
            if (c === 35 && id) {
              var k = i + 1; var r = 0; var digits = false;
              while (k < n && (d = text.charCodeAt(k)) >= 48 && d <= 57) { r = r * 10 + d - 48; k++; digits = true; }
              if (digits) { refs.push(r); i = k; continue; }
            }
          }
          if (c === 10 || c === 13) broken = true;
          i++;
        }
        var line = text.slice(s, Math.min(n, i + 1));
        i++;
        // A statement broken over lines becomes one: the line breaks go, and the space around them outside strings becomes one.
        if (broken) line = joinLines(line);
        if (line.length > CAP) line = line.slice(0, CAP) + ' … [+' + (line.length - CAP) + ']';
        out.push(line); idList.push(id); starts.push(refs.length);
        if (id > maxId) maxId = id;
      }
      lines = out;
      fileSchema = '';
      for (var h = 0; h < out.length && h < 200 && !idList[h]; h++) {
        var fs = /^FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(out[h]);
        if (fs) { fileSchema = fs[1].toUpperCase(); break; }
      }
      ids = Int32Array.from(idList);
      refStart = Int32Array.from(starts);
      refTo = Int32Array.from(refs);
      lineOf = new Int32Array(maxId + 1).fill(-1);
      for (var m = 0; m < ids.length; m++) if (ids[m] > 0 && lineOf[ids[m]] < 0) lineOf[ids[m]] = m;
      inStart = null; inFrom = null; at = 0;
    }
    /** @param {string} line */
    function joinLines(line) {
      var b = ''; var inStr = false; var space = false;
      for (var i = 0; i < line.length; i++) {
        var ch = line.charAt(i);
        if (ch === '\r' || ch === '\n') { if (!inStr) space = true; continue; }
        if (!inStr && (ch === ' ' || ch === '\t')) { space = true; continue; }
        if (space) { if (b && !inStr) b += ' '; space = false; }
        if (ch === "'") inStr = !inStr;
        b += ch;
      }
      return b;
    }
    /** The records that refer to each record (the inverse of refTo), made the first time they are asked for. */
    function inverse() {
      if (inStart) return;
      var count = new Int32Array(ids.length + 1);
      for (var k = 0; k < ids.length; k++) {
        for (var p = refStart[k]; p < refStart[k + 1]; p++) { var to = refTo[p]; var l = to < lineOf.length ? lineOf[to] : -1; if (l >= 0) count[l + 1]++; }
      }
      for (var q = 1; q <= ids.length; q++) count[q] += count[q - 1];
      inStart = count;
      inFrom = new Int32Array(count[ids.length]);
      var fill = count.slice(0, ids.length);
      for (var k2 = 0; k2 < ids.length; k2++) {
        for (var p2 = refStart[k2]; p2 < refStart[k2 + 1]; p2++) { var to2 = refTo[p2]; var l2 = to2 < lineOf.length ? lineOf[to2] : -1; if (l2 >= 0) inFrom[fill[l2]++] = k2; }
      }
    }
    /** The lines of these records and of their neighbours one step away, in the file's order. @param {number[]} want */
    function neighbours(want) {
      inverse();
      var seen = new Uint8Array(ids.length);
      for (var w = 0; w < want.length; w++) {
        var id = Number(want[w]);
        var k = id > 0 && id < lineOf.length ? lineOf[id] : -1;
        if (k < 0) continue;
        seen[k] = 1;
        for (var p = refStart[k]; p < refStart[k + 1]; p++) { var to = refTo[p]; var l = to < lineOf.length ? lineOf[to] : -1; if (l >= 0) seen[l] = 1; }
        for (var p2 = inStart[k]; p2 < inStart[k + 1]; p2++) seen[inFrom[p2]] = 1;
      }
      var out = [];
      for (var m = 0; m < seen.length; m++) if (seen[m]) out.push(m);
      var list = Int32Array.from(out);
      return { lines: list, text: out.map(function (x) { return lines[x]; }).join('\n') };
    }
    /** Each record's class in upper case, by its id; null for an id the file lacks. @param {number[]} want */
    function classes(want) {
      var out = {};
      for (var w = 0; w < want.length; w++) {
        var id = Number(want[w]);
        var k = id > 0 && id < lineOf.length ? lineOf[id] : -1;
        var m = k >= 0 ? /^#\d+\s*=\s*([A-Za-z][A-Za-z0-9_]*)/.exec(lines[k]) : null;
        out[id] = m ? m[1].toUpperCase() : null;
      }
      return out;
    }
    /**
     * The small file STEP-kod's editor tries the schema's rules on (F612 a), at most `max` lines (lines cut at CAP are left out): the
     * record and the records it refers to at any depth (first the record's own line), each record that refers to it with the records
     * that one refers to (their WHERE rules may read the record), and each of `targets` (what the record refers to before or after)
     * with what it refers to and every record that refers to it (its INVERSE counts). `referrers` are the records that refer to the
     * record, `complete` the targets whose referrers are all in. @param {number} id @param {number[]} targets @param {number} max
     */
    function ruleFile(id, targets, max) {
      var start = id > 0 && id < lineOf.length ? lineOf[id] : -1;
      if (start < 0) return { lines: [], referrers: [], complete: [] };
      inverse();
      var seen = new Uint8Array(ids.length); var out = []; var full = false;
      var cut = function (k) { return / … \[\+\d+\]$/.test(lines[k]); };
      var add = function (k) {
        if (seen[k]) return true;
        if (out.length >= max || cut(k)) { full = true; return false; }
        seen[k] = 1; out.push(lines[k]);
        return true;
      };
      var deep = function (k) {
        var queue = [k];
        if (!add(k)) return false;
        for (var q = 0; q < queue.length; q++) {
          var c = queue[q];
          for (var p = refStart[c]; p < refStart[c + 1]; p++) {
            var to = refTo[p]; var l = to < lineOf.length ? lineOf[to] : -1;
            if (l >= 0 && !seen[l]) { if (!add(l)) return false; queue.push(l); }
          }
        }
        return true;
      };
      deep(start);
      var referrers = [];
      for (var r = inStart[start]; r < inStart[start + 1] && !full; r++) { if (deep(inFrom[r])) referrers.push(ids[inFrom[r]]); }
      var complete = [];
      for (var t = 0; t < (targets || []).length && !full; t++) {
        var tid = Number(targets[t]);
        var tk = tid > 0 && tid < lineOf.length ? lineOf[tid] : -1;
        if (tk < 0 || !deep(tk)) continue;
        var all = true;
        for (var r2 = inStart[tk]; r2 < inStart[tk + 1]; r2++) if (!add(inFrom[r2])) { all = false; break; }
        if (all) complete.push(tid);
      }
      return { lines: out, referrers: referrers, complete: complete };
    }
    /** The lines that hold the text, without regard to case. @param {string} query */
    function search(query) {
      var re = new RegExp(String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      var out = []; var total = 0;
      for (var k = 0; k < lines.length; k++) if (re.test(lines[k])) { total++; if (out.length < SEARCH_MAX) out.push(k); }
      return { lines: Int32Array.from(out), total: total };
    }

    self.onmessage = function (ev) {
      var msg = ev.data || {};
      try {
        if (msg.type === 'open') {
          split(new TextDecoder('utf-8').decode(new Uint8Array(msg.bytes)));
          var copy = ids.slice();
          self.postMessage({ id: msg.id, ok: true, result: { count: lines.length, ids: copy, schema: fileSchema } }, [copy.buffer]);
        } else if (msg.type === 'next') {
          if (at >= lines.length) { self.postMessage({ id: msg.id, ok: true, result: null }); return; }
          var size = Math.max(1, Math.floor(Number(msg.size) || CHUNK));
          var part = lines.slice(at, at + size).join('\n');
          at += size;
          self.postMessage({ id: msg.id, ok: true, result: part });
        } else if (msg.type === 'search') {
          var found = search(msg.query);
          self.postMessage({ id: msg.id, ok: true, result: found }, [found.lines.buffer]);
        } else if (msg.type === 'classes') {
          self.postMessage({ id: msg.id, ok: true, result: classes(msg.ids || []) });
        } else if (msg.type === 'rulefile') {
          self.postMessage({ id: msg.id, ok: true, result: ruleFile(Number(msg.recordId), msg.targets || [], Math.max(1, Number(msg.max) || 1)) });
        } else if (msg.type === 'neighbours') {
          var near = neighbours(msg.ids || []);
          self.postMessage({ id: msg.id, ok: true, result: near }, [near.lines.buffer]);
        }
      } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('data/step-text', ['platform/turns'], (turns) => {
    /**
     * Opens a STEP file for reading as text, in a worker of its own that lives until `close`.
     * @param {Uint8Array} bytes the file (copied; the caller keeps its own)
     * `schema` is the file's FILE_SCHEMA in upper case ('' when it has none); `classes` gives records' classes in upper case by id, and
     * `ruleFile` the lines STEP-kod's editor tries the schema's rules on (F612 a): the record with what it refers to, the records that
     * refer to it and the targets of its references with their referrers, at most `max`.
     * @returns {Promise<{count: number, ids: Int32Array, schema: string, lineOf: (id: number) => number, next: (size?: number) => Promise<string|null>,
     *   search: (query: string) => Promise<{lines: Int32Array, total: number}>, neighbours: (ids: number[]) => Promise<{lines: Int32Array, text: string}>,
     *   classes: (ids: number[]) => Promise<Record<number, string|null>>, close: () => void,
     *   ruleFile: (id: number, targets: number[], max: number) => Promise<{lines: string[], referrers: number[], complete: number[]}>}>}
     */
    async function open(bytes) {
      const worker = D.workers.create({ namespace: 'step-text', source: D.workers.functionSource(dataspatiumStepTextWorker), name: 'step-text' });
      const pending = new Map();
      let seq = 0; let closed = false;
      const ready = new Promise((resolve, reject) => {
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { resolve(true); return; }
          const p = pending.get(msg.id);
          if (!p) return;
          pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error));
        };
        worker.onerror = (ev) => {
          const err = new Error(String((ev && ev.message) || 'STEP reader'));
          for (const p of pending.values()) p.reject(err);
          pending.clear();
          reject(err);
        };
      });
      const call = (msg, transfer) => (closed ? Promise.reject(new Error('closed')) : ready.then(() => new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage(Object.assign({ id }, msg), transfer || []);
      })));
      const close = () => { if (closed) return; closed = true; worker.terminate(); for (const p of pending.values()) p.reject(new Error('closed')); pending.clear(); };
      try {
        const copy = (await turns.copy(bytes)).buffer;
        const head = await call({ type: 'open', bytes: copy }, [copy]);
        const ids = /** @type {Int32Array} */ (head.ids);
        let max = 0;
        for (let k = 0; k < ids.length; k++) if (ids[k] > max) max = ids[k];
        // Ids far apart (a file numbered from a million) go into a map rather than an array as long as the highest id.
        /** @type {Int32Array|Map<number, number>} */ let index;
        if (max <= ids.length * 8 + 1000000) { index = new Int32Array(max + 1).fill(-1); for (let k = 0; k < ids.length; k++) if (ids[k] > 0 && index[ids[k]] < 0) index[ids[k]] = k; }
        else { index = new Map(); for (let k = 0; k < ids.length; k++) if (ids[k] > 0 && !index.has(ids[k])) index.set(ids[k], k); }
        const lineOf = (id) => {
          const n = Number(id);
          if (!(n > 0)) return -1;
          if (index instanceof Map) return index.has(n) ? /** @type {number} */ (index.get(n)) : -1;
          return n < index.length ? index[n] : -1;
        };
        return { count: head.count, ids, schema: String(head.schema || ''), lineOf, close,
          classes: (list) => call({ type: 'classes', ids: (list || []).map(Number) }),
          ruleFile: (id, targets, max) => call({ type: 'rulefile', recordId: Number(id), targets: (targets || []).map(Number), max: Number(max) }),
          next: (size) => call({ type: 'next', size }),
          search: (query) => call({ type: 'search', query: String(query) }),
          neighbours: (list) => call({ type: 'neighbours', ids: (list || []).map(Number) }) };
      } catch (err) { close(); throw err; }
    }
    return { open };
  });
})();
