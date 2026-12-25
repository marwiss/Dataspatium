// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A STEP patch between two versions of an IFC file (B-167, F602 a; Dataregium's F282 a): only the instances that were replaced,
 * added or deleted, keyed by STEP id, so that a new version goes to the server as what changed, as `git push` sends only what is new.
 * The file is read as STEP's own text, 7-bit: an instance runs from `#id=` to the `;` that ends it outside quoted strings, and the
 * HEADER section from `HEADER;` to its `ENDSEC;`. The patch is `{header, lines}`: `header` the whole new HEADER section or null when
 * unchanged, and `lines` an ordered list of `[id, text]` where text replaces the instance in place or, for an id the base lacks, is
 * added before the DATA section's ENDSEC followed by the base's line ending; `[id, null]` deletes the instance, with the line ending
 * after it when the instance stands on a line of its own. Untouched bytes stay as they are.
 *
 * `diff` makes the patch only when applying it to the base gives the new file byte for byte (so a moved instance, a changed line
 * ending or a byte above 0x7F gives null, and the caller sends the whole file instead), with both files' SHA-256 for the server to
 * check. Files above `INLINE_MAX` are compared in a classic Blob worker of their own, so the main thread is never held.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * The patch's rules, without outer references, for the main thread and the worker alike.
   * @returns {{split: (text: string) => any, diff: (base: string, next: string) => any, apply: (base: string, patch: any) => string}}
   */
  function dataspatiumIfcPatchKernel() {
    /** The first line ending of the text: CRLF or LF. */
    function eolOf(text) { const i = text.indexOf('\n'); return i > 0 && text.charCodeAt(i - 1) === 13 ? '\r\n' : '\n'; }
    /** Whether a byte above 0x7F is in the text (read one character per byte). */
    function wide(text) { for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 127) return true; return false; }
    /** Whether a text may stand in a patch (Dataregium's form): only 0x09 and 0x20–0x7E, at most 1 MiB. */
    function allowed(text) {
      if (text.length > 1048576) return false;
      for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c !== 9 && (c < 32 || c > 126)) return false; }
      return true;
    }
    /**
     * The position after the statement ending at the next `;` outside quoted strings ('' inside them) and outside /* *\/ comments,
     * from `from`; -1 when there is none.
     */
    function endOf(text, from) {
      let quoted = false;
      for (let i = from; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c === 39) quoted = !quoted;
        else if (!quoted && c === 47 && text.charCodeAt(i + 1) === 42) { const close = text.indexOf('*/', i + 2); if (close < 0) return -1; i = close + 1; }
        else if (c === 59 && !quoted) return i + 1;
      }
      return -1;
    }
    /** The next keyword `word;` outside instances from `from` (STEP's sections), as its start; -1 when there is none. */
    function keyword(text, word, from) {
      const re = new RegExp('(^|[\\s;])' + word + '\\s*;', 'g');
      re.lastIndex = from;
      const m = re.exec(text);
      return m ? m.index + m[1].length : -1;
    }
    /**
     * The file's parts: the HEADER section's span, the DATA section's end (where ENDSEC starts), each instance's span by id and the
     * ids in the file's order, and the line ending. Throws for what is not a STEP file of one DATA section.
     */
    function split(text) {
      const hs = keyword(text, 'HEADER', 0);
      if (hs < 0) throw new Error('no HEADER section');
      const he0 = keyword(text, 'ENDSEC', hs);
      if (he0 < 0) throw new Error('no end of the HEADER section');
      const he = endOf(text, he0);
      const ds = keyword(text, 'DATA', he);
      if (ds < 0) throw new Error('no DATA section');
      let at = endOf(text, ds);
      const spans = new Map(); const order = [];
      let dataEnd = -1;
      const num = /#(\d+)\s*=/y;
      while (at < text.length) {
        const c = text.charCodeAt(at);
        if (c === 35) {
          num.lastIndex = at;
          const m = num.exec(text);
          if (!m) throw new Error('an instance without an id at ' + at);
          const end = endOf(text, num.lastIndex);
          if (end < 0) throw new Error('an instance without its end at ' + at);
          const id = Number(m[1]);
          if (spans.has(id)) throw new Error('the id #' + id + ' twice');
          spans.set(id, [at, end]); order.push(id);
          at = end;
        } else if (c === 47 && text.charCodeAt(at + 1) === 42) {
          const close = text.indexOf('*/', at + 2);
          if (close < 0) throw new Error('an open comment at ' + at);
          at = close + 2;
        } else if (c === 69 && text.startsWith('ENDSEC', at)) {
          dataEnd = at; break;
        } else at++;
      }
      if (dataEnd < 0) throw new Error('no end of the DATA section');
      return { header: [hs, he], dataEnd, spans, order, eol: eolOf(text) };
    }
    /** The base with the patch applied; throws `invalid_patch` for an entry that does not fit the base. */
    function apply(base, patch) {
      const s = split(base);
      const cuts = [];
      if (patch.header !== null && patch.header !== undefined) {
        if (!/^HEADER\s*;[\s\S]*ENDSEC\s*;$/.test(patch.header)) throw new Error('invalid_patch: the header is not one HEADER section');
        cuts.push([s.header[0], s.header[1], patch.header]);
      }
      const added = []; const seen = new Set();
      for (const entry of patch.lines || []) {
        const id = Number(entry[0]); const text = entry[1];
        if (!(Number.isInteger(id) && id > 0) || seen.has(id)) throw new Error('invalid_patch: the id ' + entry[0]);
        seen.add(id);
        if (text !== null && (typeof text !== 'string' || !new RegExp('^#' + id + '\\s*=').test(text) || endOf(text, 0) !== text.length || !allowed(text))) throw new Error('invalid_patch: the text of #' + id);
        const span = s.spans.get(id);
        if (!span) {
          if (text === null) throw new Error('invalid_patch: #' + id + ' is not in the base');
          added.push(text);
        } else if (text === null) {
          let end = span[1];
          const own = span[0] === 0 || base.charCodeAt(span[0] - 1) === 10;
          if (own && base.startsWith(s.eol, end)) end += s.eol.length;
          cuts.push([span[0], end, '']);
        } else cuts.push([span[0], span[1], text]);
      }
      if (added.length) cuts.push([s.dataEnd, s.dataEnd, added.map((x) => x + s.eol).join('')]);
      cuts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const out = []; let at = 0;
      for (const [from, to, text] of cuts) { out.push(base.slice(at, from), text); at = to; }
      out.push(base.slice(at));
      return out.join('');
    }
    /** The patch from base to next, or {why} when it cannot give next byte for byte. */
    function diff(base, next) {
      if (wide(base) || wide(next)) return { why: 'wide' };
      let a; let b;
      try { a = split(base); b = split(next); } catch (err) { return { why: 'split: ' + (err && err.message) }; }
      const headA = base.slice(a.header[0], a.header[1]); const headB = next.slice(b.header[0], b.header[1]);
      const lines = []; let replaced = 0; let deleted = 0; let added = 0;
      for (const id of a.order) {
        const sb = b.spans.get(id);
        if (!sb) { lines.push([id, null]); deleted++; continue; }
        const sa = a.spans.get(id);
        const ta = base.slice(sa[0], sa[1]); const tb = next.slice(sb[0], sb[1]);
        if (ta !== tb) { lines.push([id, tb]); replaced++; }
      }
      for (const id of b.order) if (!a.spans.has(id)) { const sb = b.spans.get(id); lines.push([id, next.slice(sb[0], sb[1])]); added++; }
      const patch = { header: headA === headB ? null : headB, lines };
      let got;
      try { got = apply(base, patch); } catch (err) { return { why: 'apply: ' + (err && err.message) }; }
      if (got !== next) return { why: 'mismatch' };
      return { patch, stats: { replaced, added, deleted, header: patch.header !== null, instances: b.order.length } };
    }
    /** A server's patch as it came (JSON as text) applied to the base: what it says of itself, and the new file. */
    function applyText(base, json, maxLines) {
      const patch = JSON.parse(json);
      if (!patch || typeof patch !== 'object' || !Array.isArray(patch.lines) || patch.lines.length > maxLines) throw new Error('invalid_patch: the lines');
      return { form: patch.form, base: patch.base, result_sha256: patch.result_sha256, lines: patch.lines.length, text: apply(base, patch) };
    }
    return { split, diff, apply, applyText };
  }

  /** Above this many bytes the files are compared in a worker. */
  const INLINE_MAX = 2 * 1024 * 1024;
  let kernel = null;
  const K = () => (kernel || (kernel = dataspatiumIfcPatchKernel()));
  const latin1 = (bytes) => new TextDecoder('latin1').decode(bytes);
  const asBytes = (b) => (b instanceof Uint8Array ? b : new Uint8Array(b));
  /** STEP text as bytes, one byte per character (the text is 7-bit). @param {string} text */
  function bytesOf(text) { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255; return out; }
  /** @param {Uint8Array} bytes @returns {Promise<string>} */
  async function sha256(bytes) {
    return D.require('platform/digest').sha256Hex(bytes);
  }
  /** The kernel's diff, or with `maxLines` a server's patch applied, in a worker of its own, ended after it. */
  async function inWorker(base, next, maxLines = 0) {
    const { copy } = D.require('platform/turns'); const a = await copy(base); const b = await copy(next);
    const source = D.workers.functionSource(dataspatiumIfcPatchKernel).replace(/\n;dataspatiumIfcPatchKernel\(\);\n$/, '\n') +
      ';(function () { var K = dataspatiumIfcPatchKernel(); var dec = new TextDecoder("latin1");' +
      ' self.onmessage = function (ev) { try { var base = dec.decode(new Uint8Array(ev.data.base));' +
      ' if (!ev.data.maxLines) { self.postMessage({ ok: true, result: K.diff(base, dec.decode(new Uint8Array(ev.data.next))) }); return; }' +
      ' var got = K.applyText(base, new TextDecoder().decode(new Uint8Array(ev.data.next)), ev.data.maxLines); var text = got.text; got.text = ""; var out = new Uint8Array(text.length);' +
      ' for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255; got.bytes = out; self.postMessage({ ok: true, result: got }, [out.buffer]); }' +
      ' catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } }; })();\n';
    D.workers.provider('ifc-patch', { initial: async () => [] });
    const worker = D.workers.create({ namespace: 'ifc-patch', source, name: 'ifc-patch', net: 'none' });
    return new Promise((resolve, reject) => {
      worker.onmessage = (ev) => {
        const m = ev.data || {};
        if (m.ready) return;
        worker.terminate();
        if (m.ok) resolve(m.result); else reject(new Error(m.error || 'ifc-patch'));
      };
      worker.onerror = (ev) => { worker.terminate(); reject(new Error(String((ev && ev.message) || 'ifc-patch'))); };
      worker.postMessage({ base: a.buffer, next: b.buffer, maxLines }, [a.buffer, b.buffer]);
    });
  }

  /**
   * The patch from `base` to `next`, both a version's bytes: `{patch, stats, base_sha256, result_sha256, bytes}` where `bytes` is the
   * patch's size as JSON, or `{why}` when the new file cannot be given as a patch (send it whole).
   * @param {Uint8Array|ArrayBuffer} base @param {Uint8Array|ArrayBuffer} next
   * @returns {Promise<{patch?: {header: string|null, lines: Array<[number, string|null]>}, stats?: any, base_sha256?: string, result_sha256?: string, bytes?: number, why?: string}>}
   */
  async function diff(base, next) {
    const a = asBytes(base); const b = asBytes(next);
    const got = a.byteLength + b.byteLength > INLINE_MAX ? await inWorker(a, b) : K().diff(latin1(a), latin1(b));
    if (!got || !got.patch) return { why: (got && got.why) || 'unknown' };
    const [baseSha, resultSha] = await Promise.all([sha256(a), sha256(b)]);
    return { patch: got.patch, stats: got.stats, base_sha256: baseSha, result_sha256: resultSha, bytes: JSON.stringify(got.patch).length };
  }
  /**
   * The base with the patch applied, as bytes (the rules the server follows); throws for a patch that does not fit.
   * @param {Uint8Array|ArrayBuffer} base @param {{header: string|null, lines: Array<[number, string|null]>}} patch
   * @returns {Uint8Array}
   */
  function apply(base, patch) { return bytesOf(K().apply(latin1(asBytes(base)), patch)); }

  /**
   * A server's patch (`ifc-patch?from=`, P-2165), as the bytes of its JSON, applied to the version kept here. The caller holds the sums
   * against each other: what comes back is not yet known to be the server's file.
   * @param {Uint8Array|ArrayBuffer} base @param {Uint8Array|ArrayBuffer} answer @param {number} maxLines
   * @returns {Promise<{form: string, base: any, result_sha256: string, lines: number, bytes: Uint8Array}>}
   */
  async function applyAnswer(base, answer, maxLines) {
    const a = asBytes(base); const b = asBytes(answer);
    if (a.byteLength + b.byteLength > INLINE_MAX) return inWorker(a, b, maxLines);
    const { text, ...rest } = K().applyText(latin1(a), new TextDecoder().decode(b), maxLines);
    return Object.assign(rest, { bytes: bytesOf(text) });
  }

  D.define('data/ifc-patch', [], () => ({ diff, apply, applyAnswer, INLINE_MAX, kernel: dataspatiumIfcPatchKernel }));
})();
