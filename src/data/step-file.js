// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An IFC file's STEP text as records that are read, changed, added and dropped, with all that is not changed character for character as it was: the kit
 * of the modules that keep a national list's facts in IFC's own places (data/bridge-places, data/bip-places). Each has its kernel, a function
 * `(kit) => ({read, write, copy})` over the text, run by `ask` in a worker of its own; `adopt` takes the changed file in as the undoable step `ifc_facts`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** The kit; runs in the worker too, without outer references. */
  function dataspatiumStepFile() {
    'use strict';
    /** What goes with the last thing that named it. */
    const LOOSE = /^IFC(APPROVAL|DOCUMENTINFORMATION|DOCUMENTREFERENCE|LIBRARYINFORMATION|LIBRARYREFERENCE|CLASSIFICATIONREFERENCE|CLASSIFICATION|ACTOR|ACTORROLE|PERSON|ORGANIZATION|PROPERTYSINGLEVALUE|PROPERTYSET)$/;

    /** A list's parts as they stand, split at its own commas. @param {string} s */
    function split(s) {
      const out = []; let depth = 0; let inStr = false; let start = 0;
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === "'") inStr = !inStr; else if (inStr) continue; else if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { out.push(s.slice(start, i).trim()); start = i + 1; }
      }
      const rest = s.slice(start).trim(); if (rest || out.length) out.push(rest);
      return out;
    }
    const list = (s) => (s && s[0] === '(' ? split(s.slice(1, -1)) : []);
    /** @param {string|undefined} s @returns {number} the id a reference has, 0 for anything else */
    const ref = (s) => { const m = /^#(\d+)$/.exec(s || ''); return m ? Number(m[1]) : 0; };
    /** A STEP string's text, also of a typed value. @param {string|undefined} raw */
    function plain(raw) {
      const s = String(raw || '').replace(/^IFC\w+\s*\(\s*([\s\S]*?)\s*\)$/i, '$1'); if (s[0] !== "'") return /^(\$|\*)?$/.test(s) ? '' : s;
      return s.slice(1, -1).replace(/''/g, "'").replace(/\\X2\\([0-9A-Fa-f]*)\\X0\\|\\X4\\([0-9A-Fa-f]*)\\X0\\|\\X\\([0-9A-Fa-f]{2})|\\S\\([\s\S])|\\\\/g, (_all, x2, x4, x1, s1) => {
        let out = '';
        if (x2 !== undefined) { for (let k = 0; k + 3 < x2.length; k += 4) out += String.fromCharCode(parseInt(x2.slice(k, k + 4), 16)); return out; }
        if (x4 !== undefined) { for (let k = 0; k + 7 < x4.length; k += 8) out += String.fromCodePoint(Math.min(0x10FFFF, parseInt(x4.slice(k, k + 8), 16))); return out; }
        return x1 !== undefined ? String.fromCharCode(parseInt(x1, 16)) : s1 !== undefined ? String.fromCharCode(s1.charCodeAt(0) + 128) : '\\';
      }).trim();
    }
    /** A text as a STEP string, or $ for an empty one. @param {string} s */
    function quoted(s) {
      if (!s) return '$';
      return "'" + Array.from(s).map((c) => { const p = c.codePointAt(0) || 0; return p > 0xFFFF ? '\\X4\\' + p.toString(16).toUpperCase().padStart(8, '0') + '\\X0\\' : p < 32 || p > 126 ? '\\X2\\' + p.toString(16).toUpperCase().padStart(4, '0') + '\\X0\\' : c === "'" ? "''" : c === '\\' ? '\\\\' : c; }).join('') + "'";
    }
    function guid() {
      const abc = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
      return "'" + Array.from(crypto.getRandomValues(new Uint8Array(22)), (x, i) => abc[x & (i ? 63 : 3)]).join('') + "'";
    }
    const clean = (v) => String(v === null || v === undefined ? '' : v).trim();

    /** The file as records that can be changed, added and dropped. @param {string} text @param {number} floor the highest id the model has had */
    function open(text, floor) {
      const at = new Map(); const by = new Map(); let most = floor; let last = 0; const n = text.length;
      for (let i = 0; i < n;) {
        let c = text.charCodeAt(i);
        if (c <= 32) { i++; continue; }
        if (c === 47 && text.charCodeAt(i + 1) === 42) { const e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
        const s = i; let inStr = false;
        while (i < n) { c = text.charCodeAt(i); if (c === 39) inStr = !inStr; else if (c === 59 && !inStr) break; i++; }
        if (text.charCodeAt(s) === 35) {
          const m = /^#(\d+)\s*=\s*([A-Za-z][A-Za-z0-9_]*)\s*\(/.exec(text.slice(s, Math.min(i, s + 120)));
          if (m) { const r = { id: Number(m[1]), cls: m[2].toUpperCase(), from: s, open: s + m[0].length, to: i }; at.set(r.id, r); most = Math.max(most, r.id); const same = by.get(r.cls); if (same) same.push(r); else by.set(r.cls, [r]); last = i + 1; }
        }
        i++;
      }
      const changed = new Map(); const added = []; const gone = new Set();
      const f = {
        schema: ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(text.slice(0, 20000)) || [])[1] || '').toUpperCase(),
        get: (id) => (gone.has(id) ? null : at.get(id) || null),
        all: (cls) => (by.get(cls) || []).filter((r) => !gone.has(r.id)),
        /** A record's attributes as they stand; the array is the record's own once `set`. */
        args: (r) => changed.get(r.id) || split(text.slice(r.open, text.lastIndexOf(')', r.to))),
        set: (r, a) => { changed.set(r.id, a); },
        put: (cls, a) => { const r = { id: ++most, cls }; at.set(r.id, r); const same = by.get(cls); if (same) same.push(r); else by.set(cls, [r]); changed.set(r.id, a); added.push(r); return '#' + r.id; },
        drop: (r) => { gone.add(r.id); },
        /** Drops the records given that nothing names any more, and what only they named. @param {number[]} ids */
        sweep(ids) {
          const maybe = new Set(ids); for (const id of maybe) { const r = f.get(id); if (r && LOOSE.test(r.cls)) for (const m of f.args(r).join(',').matchAll(/#(\d+)/g)) maybe.add(Number(m[1])); }
          const uses = new Map(); for (const id of maybe) uses.set(id, 0); if (!maybe.size) return;
          const count = (r, by1) => { for (const m of (changed.has(r.id) ? changed.get(r.id).join(',') : text.slice(r.open, r.to)).matchAll(/#(\d+)/g)) { const id = Number(m[1]); if (uses.has(id)) uses.set(id, uses.get(id) + by1); } };
          for (const r of at.values()) if (!gone.has(r.id)) count(r, 1);
          for (let more = true; more;) { more = false; for (const [id, k] of uses) { const r = f.get(id); if (!k && r && LOOSE.test(r.cls)) { count(r, -1); gone.add(id); more = true; } } }
        },
        text() {
          const out = []; let from = 0; const edits = Array.from(new Set([...changed.keys(), ...gone]), (id) => at.get(id)).filter((r) => r.from !== undefined).sort((x, y) => x.from - y.from);
          for (const r of edits) { out.push(text.slice(from, r.from)); if (gone.has(r.id)) from = r.to + 1; else { out.push(`#${r.id}=${r.cls}(${changed.get(r.id).join(',')})`); from = r.to; } }
          const lines = added.filter((r) => !gone.has(r.id)).map((r) => `#${r.id}=${r.cls}(${changed.get(r.id).join(',')});`);
          out.push(text.slice(from, last)); if (lines.length) out.push('\n' + lines.join('\n')); out.push(text.slice(last)); return out.join('');
        },
      };
      return f;
    }
    return { open, split, list, ref, plain, quoted, guid, clean };
  }

  /** Answers one message with a kernel's function; runs in the worker. @param {any} kernel */
  function dataspatiumStepAnswer(kernel) {
    self.onmessage = (ev) => {
      const msg = ev.data || {}; if (!msg.type) return;
      try { const got = kernel[msg.type](new TextDecoder('utf-8').decode(new Uint8Array(msg.bytes)), msg.options); const bytes = got.text === undefined ? null : new TextEncoder().encode(got.text).buffer; delete got.text; self.postMessage({ ok: true, result: got, bytes }, /** @type {any} */ (bytes ? [bytes] : [])); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('data/step-file', ['platform/turns'], (turns) => {
    /**
     * Asks a kernel about a file. @param {string} name the module's @param {(kit: any) => any} kernel a function without outer references @param {'read'|'write'|'copy'} type
     * @param {Uint8Array} bytes the file, copied @param {any} options @returns {Promise<any>} the answer, with `bytes` for a changed file
     */
    async function ask(name, kernel, type, bytes, options) {
      const source = `${dataspatiumStepFile}\n${dataspatiumStepAnswer}\n${kernel}\ndataspatiumStepAnswer(${kernel.name}(dataspatiumStepFile()));\n`;
      const copy = (await turns.copy(bytes)).buffer;
      const worker = D.workers.create({ namespace: name, source, name });
      try {
        return await new Promise((resolve, reject) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { worker.postMessage({ type, bytes: copy, options }, [copy]); return; }
            if (msg.ok) resolve(Object.assign(msg.result, msg.bytes ? { bytes: new Uint8Array(msg.bytes) } : {})); else if (msg.ok === false) reject(new Error(msg.error));
          };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || name)));
        });
      } finally { worker.terminate(); }
    }
    /** The changed file becomes the model's: a step that can be undone, in the history by its description but in no recipe. @param {string} id @param {Uint8Array} bytes @param {string} fileName @param {string} description */
    async function adopt(id, bytes, fileName, description) {
      await D.ensure(['recipes']); D.require('data/ifc-ops').hold(id, bytes, fileName);
      await D.require('data/recipes').apply(id, 'ifc_facts', {}, { logAction: 'refresh', description, undoLabel: description }); await D.require('data/datasets').save(id);
    }
    return { kit: dataspatiumStepFile, ask, adopt };
  });
})();
