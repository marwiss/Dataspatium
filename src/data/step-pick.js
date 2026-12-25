// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Records of some classes picked out of a STEP file (IFC) with their values decoded, for what the model view shows beside the
 * elements: the work schedules (data/model-schedule), the costs (data/model-costs) and the project's units and contexts
 * (data/model-basis). A worker of its own finds the statements, reads only those asked for, and ends with its answer. The number of
 * records per class is always in it.
 *
 *   const got = await stepPick.pick(bytes, { classes: ['IFCTASK', 'IFCTASKTIME'], names: ['IFCRELASSIGNSTOPROCESS'] });
 *   got.records   // [[id, 'IFCTASK', [values]], …] in the file's order
 *   got.names     // {id: ['IFCWALL', GlobalId, Name]} of what the classes in `names` refer to and was not picked
 *   got.counts    // {IFCWALL: 12, …}
 *
 * A value is a text, a number, null for $ and *, {r: id} for a reference, {e: 'ENUM'} for an enumeration (T and F too), {t: 'IFCLABEL',
 * v: value} for a typed value, and an array for a list. `follow` names classes picked only when a picked record refers to them, at any
 * depth (the placements of a context, never every placement of the file).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumStepPickWorker() {
    'use strict';
    /** The statements that begin with an id: [ids, starts, ends], and the header's schema. @param {string} text */
    function scan(text) {
      var ids = []; var from = []; var to = []; var schema = ''; var n = text.length; var i = 0;
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c <= 32) { i++; continue; }
        if (c === 47 && text.charCodeAt(i + 1) === 42) { var e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
        var s = i; var inStr = false;
        while (i < n) { c = text.charCodeAt(i); if (c === 39) inStr = !inStr; else if (c === 59 && !inStr) break; i++; }
        if (text.charCodeAt(s) === 35) {
          var id = 0; var j = s + 1; var d;
          while ((d = text.charCodeAt(j)) >= 48 && d <= 57) { id = id * 10 + d - 48; j++; }
          while (text.charCodeAt(j) <= 32) j++;
          if (text.charCodeAt(j) === 61) { ids.push(id); from.push(j + 1); to.push(i); }
        } else if (!schema) {
          var m = /^FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(text.slice(s, Math.min(i, s + 200)));
          if (m) schema = m[1].toUpperCase();
        }
        i++;
      }
      return { ids: ids, from: from, to: to, schema: schema };
    }
    /** A STEP text's characters: '' for ', \\ for \, \X\hh, \X2\…\X0\, \X4\…\X0\ and \S\c. @param {string} raw */
    function decode(raw) {
      if (raw.indexOf('\\') < 0) return raw.indexOf("''") < 0 ? raw : raw.replace(/''/g, "'");
      return raw.replace(/''/g, "'").replace(/\\X2\\([0-9A-Fa-f]*)\\X0\\|\\X4\\([0-9A-Fa-f]*)\\X0\\|\\X\\([0-9A-Fa-f]{2})|\\S\\([\s\S])|\\P[A-I]\\|\\\\/g, function (all, x2, x4, x1, s1) {
        var out = ''; var k;
        if (x2 !== undefined) { for (k = 0; k + 3 < x2.length; k += 4) out += String.fromCharCode(parseInt(x2.slice(k, k + 4), 16)); return out; }
        if (x4 !== undefined) { for (k = 0; k + 7 < x4.length; k += 8) { var p = parseInt(x4.slice(k, k + 8), 16); out += p <= 0x10FFFF ? String.fromCodePoint(p) : '�'; } return out; }
        if (x1 !== undefined) return String.fromCharCode(parseInt(x1, 16));
        if (s1 !== undefined) return String.fromCharCode(s1.charCodeAt(0) + 128);
        return all === '\\\\' ? '\\' : '';
      });
    }
    /** The values in the brackets that open at `at`. @param {string} text @param {number} at @param {number} most how many are read */
    function values(text, at, most) {
      var i = at;
      var list = function (cap) {
        var out = []; i++;
        for (;;) {
          while (i < text.length && (text.charCodeAt(i) <= 32 || text[i] === ',')) i++;
          if (i >= text.length || text[i] === ')') { i++; return out; }
          if (cap && out.length >= cap) return out;
          out.push(value());
        }
      };
      var value = function () {
        var c = text[i]; var s;
        if (c === '$' || c === '*') { i++; return null; }
        if (c === '(') return list(0);
        if (c === "'") { s = ++i; while (i < text.length && (text[i] !== "'" || text[i + 1] === "'")) i += text[i] === "'" ? 2 : 1; i++; return decode(text.slice(s, i - 1)); }
        if (c === '#') { s = ++i; while (text.charCodeAt(i) >= 48 && text.charCodeAt(i) <= 57) i++; return { r: Number(text.slice(s, i)) }; }
        if (c === '"') { s = ++i; while (i < text.length && text[i] !== '"') i++; i++; return text.slice(s, i - 1); }
        if (c === '.' && !/\d/.test(text[i + 1] || '')) { s = ++i; while (i < text.length && text[i] !== '.') i++; i++; return { e: text.slice(s, i - 1).toUpperCase() }; }
        s = i;
        while (i < text.length && !/[\s,()]/.test(text[i])) i++;
        var word = text.slice(s, i);
        while (text.charCodeAt(i) <= 32) i++;
        if (/^[A-Za-z]/.test(word)) { var inner = text[i] === '(' ? list(0) : []; return { t: word.toUpperCase(), v: inner.length ? inner[0] : null }; }
        // Something that is no STEP value: passed over, so that the reading goes on.
        if (i === s) i++;
        var num = Number(word);
        return isFinite(num) ? num : null;
      };
      return list(most);
    }
    function pick(text, msg) {
      var f = scan(text); var counts = {}; var records = []; var at = new Map(); var taken = new Set(); var queue = [];
      var classes = new Set(msg.classes || []); var follow = new Set(msg.follow || []); var names = new Set(msg.names || []);
      var cls = new Array(f.ids.length); var open = new Array(f.ids.length);
      for (var k = 0; k < f.ids.length; k++) {
        at.set(f.ids[k], k);
        var m = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*\(/.exec(text.slice(f.from[k], Math.min(f.to[k], f.from[k] + 120)));
        cls[k] = m ? m[1].toUpperCase() : ''; open[k] = m ? f.from[k] + m[0].length - 1 : -1;
        if (!m) continue;
        counts[cls[k]] = (counts[cls[k]] || 0) + 1;
        if (classes.has(cls[k]) || names.has(cls[k])) { taken.add(k); queue.push(k); }
      }
      var refs = function (v, out) { if (Array.isArray(v)) v.forEach(function (x) { refs(x, out); }); else if (v && v.r) out.push(v.r); else if (v && v.t) refs(v.v, out); return out; };
      var asked = [];
      for (var q = 0; q < queue.length; q++) {
        var r = queue[q]; var args = values(text.slice(open[r], f.to[r]), 0, 0);
        records.push([f.ids[r], cls[r], args]);
        var ids = refs(args, []);
        if (names.has(cls[r])) ids.forEach(function (id) { asked.push(id); });
        if (follow.size) ids.forEach(function (id) { var x = at.get(id); if (x !== undefined && !taken.has(x) && follow.has(cls[x])) { taken.add(x); queue.push(x); } });
      }
      var named = {};
      asked.forEach(function (id) {
        var x = at.get(id);
        if (named[id] || x === undefined || taken.has(x) || open[x] < 0) return;
        var a = values(text.slice(open[x], f.to[x]), 0, 3);
        named[id] = [cls[x], typeof a[0] === 'string' ? a[0] : null, typeof a[2] === 'string' ? a[2] : null];
      });
      return { schema: f.schema, records: records, names: named, counts: counts };
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      if (msg.type !== 'pick') return;
      try { self.postMessage({ ok: true, result: pick(new TextDecoder('utf-8').decode(new Uint8Array(msg.bytes)), msg) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('data/step-pick', ['platform/turns'], (turns) => {
    /** @typedef {{schema: string, records: Array<[number, string, any[]]>, names: Record<number, [string, string|null, string|null]>, counts: Record<string, number>}} Picked */
    /**
     * @param {Uint8Array} bytes the file (copied; the caller keeps its own)
     * @param {{classes?: string[], follow?: string[], names?: string[]}} what classes in upper case: every record of `classes` and `names`,
     *   those of `follow` that a picked record refers to; what `names` refer to is named in `names` of the answer
     * @returns {Promise<Picked>}
     */
    async function pick(bytes, what) {
      const copy = (await turns.copy(bytes)).buffer;
      const worker = D.workers.create({ namespace: 'step-pick', source: D.workers.functionSource(dataspatiumStepPickWorker), name: 'step-pick' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { worker.postMessage(Object.assign({ type: 'pick', bytes: copy }, what), [copy]); return; }
            if (msg.ok) resolve(msg.result); else if (msg.ok === false) reject(new Error(msg.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'STEP reader')));
        });
      } finally { worker.terminate(); }
    }
    /** The ids a value refers to. @param {any} v @returns {number[]} */
    const refsOf = (v) => (Array.isArray(v) ? v.flatMap(refsOf) : v && v.r ? [v.r] : []);
    /** An enumeration's value, null without one. @param {any} v @returns {string|null} */
    const enumOf = (v) => (v && typeof v === 'object' && v.e ? v.e : null);
    /** A text or a number without its type (IFCLABEL('x')), null for anything else. @param {any} v @returns {any} */
    const plain = (v) => (v && v.t ? plain(v.v) : typeof v === 'string' || typeof v === 'number' ? v : null);
    /** An IfcRecurrencePattern's values: how a task comes back. @param {any[]} a @returns {{type: string, interval: number, months: number[], days: number[], occurrences: number|null, weekdays?: number[], position?: number}} weekdays: 1 for Monday, position: which of them in the month, -1 the last; both only when the pattern has them */
    const repeatOf = (a) => { const list = (v) => (Array.isArray(v) ? v.map(plain).filter((n) => typeof n === 'number').map(Number) : []); const n = (v) => { const x = plain(v); return typeof x === 'number' && x > 0 ? x : null; };
      const weekdays = list(a[2]); const position = plain(a[4]);
      return Object.assign({ type: enumOf(a[0]) || '', interval: n(a[5]) || 1, months: list(a[3]), days: list(a[1]), occurrences: n(a[6]) }, weekdays.length ? { weekdays } : {}, typeof position === 'number' ? { position } : {}); };
    return { pick, refsOf, enumOf, plain, repeatOf };
  });
})();
