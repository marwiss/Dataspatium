// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's classes and values tried against bSDD (P-499), on the person's press only: every classification reference of the model's
 * file (data/class-library) is looked up in bSDD by its address (api/bsdd.classOf, after the consent for the host), and what carries
 * the class is tried by the app's own IDS check (data/ids-check) against specifications made from the class (data/bsdd-ids): the IFC
 * class is one bSDD relates the class to, and a property the class has is within its allowed values, its pattern and its bounds; a
 * property the class asks for (isRequired) must have a value. Nothing of the model leaves the computer but the addresses of its
 * classes.
 *
 * A class's address is its own Location, else its system's address with the code. A system without an address in bSDD is listed, and
 * the person can say which dictionary it is (`dictionaries`); nothing is guessed from its name. An IFC class that is a general one
 * (without a PredefinedType, as IfcFlowTerminal and IfcBuiltElement) is not tried, since IDS does not take a class's subclasses.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/bsdd-check', ['api/bsdd', 'data/bsdd-ids'], (bsdd, maker) => {
    /** The most classes looked up in one press. */
    const MAX = 200;
    const ADDRESS = /^https?:\/\/identifier\.buildingsmart\.org\/uri\//i;
    /** What bSDD said of a class, kept while the page is open. */
    const cache = new Map();
    const same = (a, b) => String(a || '').trim().toLocaleLowerCase() === String(b || '').trim().toLocaleLowerCase();

    /**
     * The model's classes, each once, with the address bSDD would have it at ('' when its system has none).
     * @param {any} tree data/class-library.classesOf @param {Record<string, string>} [dictionaries] a dictionary's address per system's name
     */
    function addressed(tree, dictionaries = {}) {
      const seen = new Map();
      for (const c of tree.classes) {
        const sys = tree.systems[c.system];
        const dict = dictionaries[sys.name] || (ADDRESS.test(sys.uri || '') ? sys.uri : '');
        const uri = ADDRESS.test(c.uri || '') && /\/class\//.test(c.uri) ? c.uri : dict && c.code ? `${dict.replace(/\/+$/, '')}/class/${encodeURIComponent(c.code)}` : '';
        const key = [sys.name, c.code, uri].join('\u0000');
        if (!seen.has(key)) seen.set(key, { system: sys.name, code: c.code || '', name: c.name || '', uri });
      }
      return Array.from(seen.values());
    }
    /** A class in bSDD, or null when bSDD has none at the address. */
    async function lookUp(uri, signal) {
      if (cache.has(uri)) return cache.get(uri);
      let cls = null;
      try { cls = await bsdd.classOf(uri, { signal }); } catch (err) { if (!(err && (err.status === 404 || err.status === 400))) throw err; }  // the service answers 400 for an address it has not
      if (cls && !cls.name && !cls.code) cls = null;
      cache.set(uri, cls);
      return cls;
    }

    /** The specifications one class is tried with, each with what it asks. @param {any} own the model's class @param {any} cls bSDD's @param {any} tables */
    function trials(own, cls, tables) {
      const out = [];
      const applies = maker.classFacet({ code: own.code }, own.system);
      const all = Object.keys(D.require('data/ids-lint').VERSIONS);
      const entities = cls.ifc.map((n) => maker.ifcClassOf(n, tables));
      if (entities.length && entities.every((e) => e && Object.values(tables).some((r) => r.entities[e.entity] && r.entities[e.entity].p))) {
        const names = new Set();
        for (const e of entities) for (const tail of ['', 'STANDARDCASE', 'TYPE', 'STYLE']) if (Object.values(tables).some((r) => r.entities[e.entity + tail])) names.add(e.entity + tail);
        out.push({ kind: 'entity', asks: cls.ifc.map((n) => n.split('/').pop()).join(', '), facet: `<entity><name><xs:restriction base="xs:string">${Array.from(names, (n) => `<xs:enumeration value="${n}"/>`).join('')}</xs:restriction></name></entity>` });
      }
      for (const p of cls.properties) {
        const name = maker.nameOf(p);
        if (!name) continue;
        const has = maker.valueOf(p);
        const asks = [p.propertySet, name].filter(Boolean).join('.');
        if (p.required) out.push({ kind: 'missing', asks, facet: maker.propertyFacet({ name, propertySet: p.propertySet, dataType: '' }) });
        if (has) out.push({ kind: 'value', asks, facet: maker.propertyFacet(Object.assign({}, p, { uri: '' }), 'optional') });
      }
      return out.map((x) => Object.assign(x, { applies, versions: all }));
    }

    /**
     * @param {string} id the model @param {{dictionaries?: Record<string, string>, onProgress?: (done: number, all: number) => void, signal?: AbortSignal}} [options]
     * @returns {Promise<{classes: any[], findings: any[], unread: string[], more: number, elements: number, tried: number, untried: number}>} classes:
     *   {system, code, name, uri, state: 'ok'|'name'|'inactive'|'missing'|'noaddress', bsdd, elements}; findings: {kind:
     *   'entity'|'value'|'missing', system, code, asks, guid, typ, namn, why}; unread: the systems without an address in bSDD; untried: how
     *   many trials need Python
     */
    async function run(id, options = {}) {
      const file = await D.require('data/model').original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const tree = await D.ensure(['ai'], () => D.require('data/class-library').classesOf(id));
      const all = addressed(tree, options.dictionaries);
      const wanted = all.filter((c) => c.uri).slice(0, MAX);
      const tables = await D.require('data/ids-lint').tables();
      const classes = []; const tests = [];
      for (const c of all.filter((x) => !x.uri)) classes.push(Object.assign({}, c, { state: 'noaddress', bsdd: '', elements: null }));
      for (let i = 0; i < wanted.length; i++) {
        if (options.signal && options.signal.aborted) throw new DOMException('', 'AbortError');
        if (options.onProgress) options.onProgress(i, wanted.length);
        const c = wanted[i];
        const cls = await lookUp(c.uri, options.signal);
        const state = !cls ? 'missing' : /inactive/i.test(cls.status) ? 'inactive' : c.name && cls.name && !same(c.name, cls.name) ? 'name' : 'ok';
        const entry = Object.assign({}, c, { state, bsdd: cls ? [cls.code, cls.name].filter((x, k, l) => x && l.indexOf(x) === k).join(' ') : '', elements: /** @type {number|null} */ (null) });
        classes.push(entry);
        if (cls && c.code) for (const x of trials(c, cls, tables)) tests.push(Object.assign(x, { of: entry }));
      }
      const findings = []; const touched = new Set(); let untried = 0;
      if (tests.length) {
        const xml = maker.file({ title: 'bSDD', specs: tests.map((x, i) => maker.specification({ name: String(i), versions: x.versions, applies: x.applies, requires: [x.facet] })) });
        const checker = D.require('data/ids-check');
        const got = await checker.run(file.bytes, xml);
        for (const [spec, , status, guid, typ, namn, why] of got.rows) {
          const x = tests[Number(spec)];
          if (status === checker.NEEDS_PYTHON) { untried++; continue; }
          if (guid) touched.add(guid);
          if (status === 'underkänd') findings.push({ kind: x.kind, system: x.of.system, code: x.of.code, asks: x.asks, guid, typ, namn, why });
        }
        got.summary.specs.forEach((s, i) => { if (!s.python) tests[i].of.elements = s.applicable; });
      }
      return { classes, findings, unread: Array.from(new Set(all.filter((c) => !c.uri).map((c) => c.system))), more: Math.max(0, all.filter((c) => c.uri).length - MAX), elements: touched.size, tried: tests.length - untried, untried };
    }
    /** The findings as a table's columns and rows. @param {any} result */
    function tableOf(result) {
      const t = D.t;
      return {
        columns: ['kontroll', 'system', 'kod', 'krav', 'guid', 'typ', 'namn', 'orsak'].map((name) => ({ name, label: t('bsddcheck.col.' + name), type: 'text' })),
        rows: result.classes.filter((c) => c.state !== 'ok').map((c) => [t('bsddcheck.state.' + c.state), c.system, c.code, null, null, null, c.name || null, c.bsdd || null])
          .concat(result.findings.map((f) => [t('bsddcheck.kind.' + f.kind), f.system, f.code, f.asks, f.guid, f.typ, f.namn, f.why])),
      };
    }
    return { MAX, addressed, trials, run, tableOf, forget: () => cache.clear() };
  });
})();
