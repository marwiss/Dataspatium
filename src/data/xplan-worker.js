// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A large German plan read, changed, compared and checked in a worker (P-2828), so that the page answers meanwhile. The worker runs the
 * app's own modules, sent as their text, on a small tree of elements in place of the browser's, which a worker has not got: one reader,
 * two places. The worker lives for one question, so that its memory is given back, has no network and is given the plan alone.
 *
 * What the modules say to the person is worded here, in the language of the page. Turf goes along to what needs it: areas divided,
 * joined or cut, and the check of the areas that cover the plan. Where the worker cannot, the answer is null and the page does it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-worker', [], () => {
    /** A file of at most this many bytes is read on the page: starting a worker would take longer than reading it. */
    const AT_ONCE = 4 * 1024 * 1024;
    /** The modules the worker runs; those they stand on go with them. */
    const READ = ['data/encoding', 'data/xplan-read']; const EDIT = READ.concat(['data/xplan-check', 'data/xplan-whole']);
    /** Modules with all they depend on. @param {string[]} names @returns {string[]} */
    const withAll = (names) => { const all = new Set(names); for (const n of all) for (const d of D.moduleDeps(n)) all.add(d); return Array.from(all); };
    const large = (/** @type {number} */ size) => size > AT_ONCE && typeof Worker !== 'undefined';

    /** The worker: `dmModules` is put in front of it, a function that takes the registry and gives [name, deps, factory] of each. */
    function dataspatiumXplanWorker() {
      const g = /** @type {any} */ (globalThis); let worded = false; const made = new Map(); /** @type {any[]} */ let modules = [];
      const D2 = { log: () => {}, has: (/** @type {string} */ n) => modules.some((/** @type {any} */ m) => m[0] === n), t: (/** @type {string} */ key, /** @type {any} */ p) => { worded = true; return '\u0001' + JSON.stringify([key, p || {}]) + '\u0002'; },
        require: (/** @type {string} */ name) => { if (made.has(name)) return made.get(name); const m = modules.find((/** @type {any} */ x) => x[0] === name); if (!m) throw Object.assign(new Error(name), { page: true }); const out = m[2](...m[1].map(D2.require)) || {}; made.set(name, out); return out; } };
      Object.defineProperty(D2, 'assets', { get: () => { throw Object.assign(new Error('assets'), { page: true }); } }); g.Dataspatium = D2; modules = g.dmModules(D2);
      class El {
        constructor(/** @type {string|null} */ ns, /** @type {string} */ name) { this.nodeType = 1; this.namespaceURI = ns; this.nodeName = name; this.localName = name.slice(name.indexOf(':') + 1); this.attributes = /** @type {any[]} */ ([]); this.children = /** @type {any[]} */ ([]); this.kids = /** @type {any[]} */ ([]); this.parentNode = /** @type {any} */ (null); }
        get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
        get textContent() { let s = ''; for (const k of this.kids) s += typeof k === 'string' ? k : k.textContent; return s; }
        appendChild(/** @type {any} */ n) { this.kids.push(n); if (typeof n !== 'string') { this.children.push(n); n.parentNode = this; } }
        setAttributeNS(/** @type {string|null} */ ns, /** @type {string} */ name, /** @type {string} */ value) { this.attributes.push({ name, localName: name.slice(name.indexOf(':') + 1), namespaceURI: ns, value }); }
        setAttribute(/** @type {string} */ name, /** @type {string} */ value) { this.setAttributeNS(null, name, value); }
        getAttribute(/** @type {string} */ name) { for (const a of this.attributes) if (a.name === name) return a.value; return null; }
        getAttributeNS(/** @type {string} */ ns, /** @type {string} */ local) { for (const a of this.attributes) if (a.localName === local && a.namespaceURI === ns) return a.value; return null; }
        hasAttribute(/** @type {string} */ name) { return this.getAttribute(name) !== null; }
        getElementsByTagName() { const out = /** @type {any[]} */ ([]); const walk = (/** @type {any} */ e) => { for (const c of e.children) { out.push(c); walk(c); } }; walk(this); return out; }
      }
      g.document = { implementation: { createDocument: () => ({ nodeType: 9, documentElement: null, parentNode: null, createElementNS: (/** @type {any} */ ns, /** @type {string} */ name) => new El(ns, name), createTextNode: (/** @type {string} */ s) => s, appendChild(/** @type {any} */ n) { if (typeof n !== 'string') { if (this.documentElement) throw new Error('two roots'); this.documentElement = n; n.parentNode = this; } } }) } };
      const JOBS = {
        decode: (/** @type {any} */ m) => D2.require('data/xplan-doc').decode(m.bytes),
        read: async (/** @type {any} */ m) => reader().read(m.text !== undefined ? m.text : D2.require('data/encoding').decode(m.bytes, m.encoding || D2.require('data/encoding').detect(m.bytes).encoding)),
        compare: (/** @type {any} */ m) => D2.require('data/xplan-edit').compare(m.before, m.after),
        check: (/** @type {any} */ m) => D2.require('data/xplan-check').check(m.text),
        trial: async (/** @type {any} */ m) => { const edit = D2.require('data/xplan-edit'); await edit.ready(m.changes); const got = edit.change(m.text, m.changes, m.crs); return { text: got.text, ids: got.ids, list: edit.compare(m.text, got.text) }; },
        change: async (/** @type {any} */ m) => {
          const docs = D2.require('data/xplan-doc'); const edit = D2.require('data/xplan-edit'); const was = docs.decode(m.original); const text = m.now ? docs.decode(m.now).text : was.text;
          if (!m.back) await edit.ready(m.changes); const got = m.back ? Object.assign({ ids: [] }, edit.patch(text, m.back)) : edit.change(text, m.changes, m.crs); if (got.text === text) return { same: true };
          return { made: { back: got.back, ids: got.ids }, bytes: docs.encode(got.text, was.encoding), was: await reader().read(text), now: await reader().read(got.text), diff: edit.compare(was.text, got.text).length };
        },
      };
      /** The reader, its document always built of the elements above. */
      function reader() { const xml = D2.require('io/xml-scan'); if (!xml.apart) { const own = xml.documentOf; xml.apart = true; xml.documentOf = (/** @type {string} */ s) => own(s, -1); } return D2.require('data/xplan-read'); }
      self.onmessage = async (/** @type {MessageEvent} */ ev) => {
        try { const result = await JOBS[/** @type {'read'} */ (ev.data.job)](ev.data); const more = result && result.bytes ? [result.bytes.buffer] : []; /** @type {any} */ (self).postMessage({ ok: true, worded, result }, more); }
        catch (err) { const e = /** @type {any} */ (err); self.postMessage({ ok: false, page: !!(e && e.page), error: String((e && e.message) || e) }); }
      };
    }

    /** What the worker left to be worded, worded. @param {any} v @returns {any} */
    function word(v) {
      if (typeof v === 'string') return v.includes('\u0001') ? v.replace(/\u0001([^\u0002]*)\u0002/g, (_m, s) => { const [key, p] = JSON.parse(s); return D.t(key, word(p)); }) : v;
      if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = word(v[i]); return v; }
      if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) for (const k of Object.keys(v)) v[k] = word(v[k]);
      return v;
    }

    /**
     * One question to a worker of its own. @param {'decode'|'read'|'compare'|'check'|'trial'|'change'} job @param {any} args @param {Transferable[]} [give] what goes over to the worker instead of being copied @returns {Promise<any>} null when the page has to do it itself
     */
    async function ask(job, args, give = []) {
      await D.ensure(job === 'read' ? ['import'] : ['import', 'xplan'], () => null); const names = withAll(job === 'read' ? READ : EDIT); const cuts = job === 'check' || (args.changes || []).some((/** @type {any} */ c) => /^(split|join|cut)$/.test(String((c && c.do) || '')));
      const turf = cuts ? await D.assets.vendorFactory('vendor/turf/turf.min.js').catch((/** @type {any} */ err) => { D.log('xplan-worker', err); return ''; }) : ''; if (cuts && !turf) return null;
      const source = `${turf ? `(${turf})(globalThis.turf = {});\n` : ''}globalThis.dmModules = (D) => [${names.map((n) => `[${JSON.stringify(n)}, ${JSON.stringify(D.moduleDeps(n))}, ${D.moduleSource(n)}]`).join(',\n')}];\n${D.workers.functionSource(dataspatiumXplanWorker)}`;
      const worker = D.workers.create({ namespace: 'xplan', source, name: 'xplan', net: 'none' });
      try {
        const got = await new Promise((resolve, reject) => { worker.onmessage = (/** @type {any} */ ev) => resolve(ev.data || {}); worker.onerror = (/** @type {any} */ ev) => reject(new Error(String((ev && ev.message) || 'worker'))); worker.postMessage(Object.assign({ job }, args), give); });
        if (got.ok) return got.worded ? word(got.result) : got.result; if (got.page) return null; throw new Error(word(got.error));
      } finally { worker.terminate(); }
    }
    return { AT_ONCE, large, ask };
  });
})();
