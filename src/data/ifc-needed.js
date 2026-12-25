// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC file with only what an information need asks for (P-435; the export filter of LOIN, ISO 7817-1): the property sets and the
 * quantity sets keep the properties that the IDS file names, in what it applies to or in what it requires, and the rest are taken
 * out with the relations that then join nothing. Everything else is the file's own bytes: elements, ids, geometry, attributes,
 * types, materials and classifications. Done on the STEP text in a worker of its own; the model of the workspace does not change.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcNeededWorker() {
    'use strict';
    var bytes; var text; var ids = []; var from = []; var bodyAt = []; var to = []; var cls = []; var indexOf = new Map();
    /** The records: their id, class, the span of the statement with its semicolon and where the arguments' bracket opens. */
    function scan() {
      var n = text.length; var i = 0;
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c <= 32) { i++; continue; }
        if (c === 47 && text.charCodeAt(i + 1) === 42) { var e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
        var s = i; var inStr = false;
        while (i < n) { c = text.charCodeAt(i); if (c === 39) inStr = !inStr; else if (c === 59 && !inStr) break; i++; }
        i++;
        if (text.charCodeAt(s) !== 35) continue;
        var open = text.indexOf('(', s);
        var m = open > 0 && open < i ? /^#(\d+)\s*=\s*([A-Za-z0-9_]*)\s*$/.exec(text.slice(s, open)) : null;
        if (!m) continue;
        indexOf.set(Number(m[1]), ids.length);
        ids.push(Number(m[1])); cls.push(m[2].toUpperCase()); from.push(s); bodyAt.push(open); to.push(i);
      }
    }
    /** A string's text, read from the file's bytes as UTF-8 with STEP's own escapes. */
    function stringAt(s, e) {
      var raw = new TextDecoder('utf-8').decode(bytes.subarray(s + 1, e - 1)).replace(/''/g, "'");
      return raw.replace(/\\X2\\([0-9A-Fa-f]*)\\X0\\|\\X4\\([0-9A-Fa-f]*)\\X0\\|\\X\\([0-9A-Fa-f]{2})|\\S\\([\s\S])|\\\\/g, function (all, x2, x4, x1, s1) {
        if (x2 !== undefined) { var out = ''; for (var k = 0; k + 3 < x2.length; k += 4) out += String.fromCharCode(parseInt(x2.slice(k, k + 4), 16)); return out; }
        if (x4 !== undefined) { var wide = ''; for (var j = 0; j + 7 < x4.length; j += 8) { var p = parseInt(x4.slice(j, j + 8), 16); wide += p <= 0x10FFFF ? String.fromCodePoint(p) : '\uFFFD'; } return wide; }
        if (x1 !== undefined) return String.fromCharCode(parseInt(x1, 16));
        return s1 !== undefined ? String.fromCharCode(s1.charCodeAt(0) + 128) : '\\';
      });
    }
    /** The lists of a record: each with the span of its brackets, its depth and its items' spans; the arguments are the one at depth 1. */
    function listsOf(at) {
      var out = []; var stack = []; var i = bodyAt[at]; var end = to[at]; var frame = null; var start = i + 1;
      var item = function (until) {
        var a = start; var b = until;
        while (a < b && text.charCodeAt(a) <= 32) a++;
        while (b > a && text.charCodeAt(b - 1) <= 32) b--;
        if (b > a) frame.items.push([a, b]);
      };
      for (; i < end; i++) {
        var c = text.charCodeAt(i);
        if (c === 39) { i++; while (i < end) { if (text.charCodeAt(i) === 39) { if (text.charCodeAt(i + 1) !== 39) break; i++; } i++; } } else if (c === 40) {
          if (frame) { frame.resume = start; stack.push(frame); }
          frame = { open: i, close: -1, depth: stack.length + 1, items: [], resume: 0 }; start = i + 1;
        } else if (c === 44) { item(i); start = i + 1; } else if (c === 41) {
          item(i); frame.close = i + 1; out.push(frame);
          frame = stack.pop() || null;
          if (!frame) break;
          start = frame.resume;
        }
      }
      return out;
    }
    function refOf(span) { var m = /^#(\d+)$/.exec(text.slice(span[0], span[1])); return m ? Number(m[1]) : 0; }
    function argsOf(at) { return listsOf(at).filter(function (l) { return l.depth === 1; })[0] || { items: [] }; }
    function nameArg(at, k) { var x = argsOf(at).items[k]; return x && text.charCodeAt(x[0]) === 39 ? stringAt(x[0], x[1]) : ''; }
    function refsIn(at, seen) {
      var re = /#(\d+)/g; var body = text.slice(bodyAt[at], to[at]); var m;
      while ((m = re.exec(body))) if (seen(Number(m[1]))) return true;
      return false;
    }
    /**
     * A record without references to what is gone: null when it falls with them (a relation or a direct reference), else the edits,
     * each a span and what stands there instead: other spans of the file, or '$' for a list with nothing left.
     */
    function without(at, gone) {
      var relation = /^IFCREL|RELATIONSHIP$|^IFCRESOURCE/.test(cls[at]); var edits = [];
      var lists = listsOf(at);
      for (var k = 0; k < lists.length; k++) {
        var l = lists[k];
        var left = l.items.filter(function (x) { var r = refOf(x); return !(r && gone.has(r)); });
        if (left.length === l.items.length) continue;
        if (l.depth === 1) return null;
        if (!left.length) { if (relation) return null; edits.push({ from: l.open, to: l.close, spans: null }); } else edits.push({ from: l.open + 1, to: l.close - 1, spans: left });
      }
      return edits.sort(function (a, b) { return a.from - b.from; });
    }

    /** @param {ArrayBuffer} buffer @param {Array<{sets: string[]|null, names: string[]|null}>} need null means any */
    function run(buffer, need) {
      // One character for each byte, so that a place in the text is a place in the file.
      bytes = new Uint8Array(buffer); text = new TextDecoder('latin1').decode(bytes); scan();
      var wants = function (set, name) { return need.some(function (x) { return (!x.sets || x.sets.indexOf(set) >= 0) && (!x.names || x.names.indexOf(name) >= 0); }); };
      var goneSets = new Set(); var maybe = new Set(); var edited = new Map(); var count = { sets: 0, setsGone: 0, properties: 0, propertiesGone: 0 };
      var isSet = function (at) { return cls[at] === 'IFCPROPERTYSET' || cls[at] === 'IFCELEMENTQUANTITY'; };
      var at;
      for (at = 0; at < ids.length; at++) {
        if (!isSet(at)) continue;
        var setName = nameArg(at, 2); var inner = listsOf(at).filter(function (l) { return l.depth === 2; })[0];
        var items = inner ? inner.items : []; var left = [];
        for (var k = 0; k < items.length; k++) {
          var r = refOf(items[k]); var p = indexOf.get(r);
          if (p !== undefined && !wants(setName, nameArg(p, 0))) maybe.add(r); else left.push(items[k]);
        }
        count.sets++; count.properties += items.length; count.propertiesGone += items.length - left.length;
        if (!left.length) { goneSets.add(ids[at]); count.setsGone++; } else if (left.length < items.length) edited.set(at, [{ from: inner.open + 1, to: inner.close - 1, spans: left }]);
      }
      // What refers to a set that is gone: a relation falls with it when nothing else is left, a type's list grows shorter.
      var gone = new Set(goneSets);
      for (var size = -1; size !== gone.size;) {
        size = gone.size;
        for (at = 0; at < ids.length; at++) {
          if (gone.has(ids[at]) || isSet(at) || !refsIn(at, function (id) { return gone.has(id); })) continue;
          var e = without(at, gone);
          if (!e) { gone.add(ids[at]); edited.delete(at); } else if (e.length) edited.set(at, e);
        }
      }
      // The properties no set holds any longer go too, and then those that only they held (a complex property's).
      while (maybe.size) {
        var held = new Set();
        for (at = 0; at < ids.length; at++) {
          if (gone.has(ids[at]) || maybe.has(ids[at])) continue;
          if (isSet(at) && edited.has(at)) edited.get(at)[0].spans.forEach(function (x) { held.add(refOf(x)); });
          else refsIn(at, function (id) { if (maybe.has(id)) held.add(id); return false; });
        }
        var next = new Set();
        maybe.forEach(function (id) { if (!held.has(id)) gone.add(id); });
        maybe.forEach(function (id) {
          if (held.has(id)) return;
          refsIn(indexOf.get(id), function (x) { var i2 = indexOf.get(x); if (i2 !== undefined && !gone.has(x) && /^IFC(PROPERTY|QUANTITY|PHYSICAL|COMPLEX)/.test(cls[i2]) && !isSet(i2)) next.add(x); return false; });
        });
        maybe = next;
      }
      // The file again: the same bytes but for what is gone and what is edited.
      var parts = []; var pos = 0;
      var keep = function (until) { if (until > pos) parts.push(bytes.subarray(pos, until)); };
      var ascii = function (s) { parts.push(Uint8Array.from(s, function (c) { return c.charCodeAt(0); })); };
      for (at = 0; at < ids.length; at++) {
        if (gone.has(ids[at])) {
          keep(from[at]); pos = to[at];
          while (pos < text.length && (text.charCodeAt(pos) === 13 || text.charCodeAt(pos) === 10)) { pos++; if (text.charCodeAt(pos - 1) === 10) break; }
        } else if (edited.has(at)) {
          edited.get(at).forEach(function (x) {
            keep(x.from);
            if (!x.spans) ascii('$'); else x.spans.forEach(function (sp, i3) { if (i3) ascii(','); parts.push(bytes.subarray(sp[0], sp[1])); });
            pos = x.to;
          });
        }
      }
      keep(text.length);
      var length = parts.reduce(function (n, p2) { return n + p2.length; }, 0); var out = new Uint8Array(length); var w = 0;
      parts.forEach(function (p3) { out.set(p3, w); w += p3.length; });
      return { bytes: out, count: count, records: ids.length, gone: gone.size };
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      if (msg.type !== 'needed') return;
      try { var r = run(msg.bytes, msg.need); self.postMessage({ ok: true, result: r }, [r.bytes.buffer]); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('data/ifc-needed', ['platform/turns'], (turns) => {
    /**
     * @param {Uint8Array} bytes the IFC file (copied; the caller keeps its own)
     * @param {Array<{sets: string[]|null, names: string[]|null}>} need io/importers/ids needed()
     * @returns {Promise<{bytes: Uint8Array, count: {sets: number, setsGone: number, properties: number, propertiesGone: number}, records: number, gone: number}>}
     */
    async function filter(bytes, need) {
      const copy = (await turns.copy(bytes)).buffer;
      const worker = D.workers.create({ namespace: 'ifc-needed', source: D.workers.functionSource(dataspatiumIfcNeededWorker), name: 'ifc-needed' });
      try {
        return await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { worker.postMessage({ type: 'needed', bytes: copy, need }, [copy]); return; }
            if (msg.ok) resolve(msg.result); else if (msg.ok === false) reject(new Error(msg.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'IFC filter')));
        });
      } finally { worker.terminate(); }
    }
    /** The model's file with only what an IDS file of the workspace asks for. @param {string} modelId @param {string} idsId */
    async function forIds(modelId, idsId) {
      const files = D.require('data/dataset-files');
      const read = async (id) => { const f = (await files.list(id, 'original'))[0]; return f ? files.read(id, f.name, 'original') : null; };
      const [model, ids] = [await read(modelId), await read(idsId)];
      if (!model || !ids) throw new Error(D.t('model.err.nofile'));
      const bytes = /** @type {Uint8Array} */ (model.bytes);
      if (!/^\s*ISO-10303-21/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 64)))) throw new Error(D.t('needed.step'));
      const need = await (await D.ensure(['import'], () => D.require('io/importers/ids'))).needed(new TextDecoder().decode(ids.bytes));
      return filter(bytes, need);
    }
    return { filter, forIds, worker: dataspatiumIfcNeededWorker };
  });
})();
