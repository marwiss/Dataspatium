// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for an information container for linked documents (ICDD, ISO 21597-1; P-1168): a ZIP whose index.rdf says which documents
 * it holds and whose linksets under Payload triples join them, or parts of them such as elements by GlobalId. It becomes one of two
 * tables, the documents or the links, and ui/import/icdd-view opens the documents, each by the reader of its own format.
 * RDF is read as RDF/XML in whatever order, with whatever prefixes and languages, nested or by reference; Turtle and the terms that
 * part 2 adds are not. Nothing the RDF names is fetched or run: an address is a text, a file name is only looked for among the files
 * of the ZIP, and an entity stands for a short text or the file is refused.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/icdd', ['data/datasets', 'data/encoding', 'io/archive', 'io/xml-scan', 'platform/digest'], (datasets, encoding, archive, xml, digest) => {
    const LIMITS = { rdf: 30 * 1048576, total: 100 * 1048576, depth: 60, elements: 2000000, linksets: 200, documents: 20000, rows: 200000, entities: 60, entity: 300, checked: 200 * 1048576 };
    const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
    /** The names of part 1, whichever edition the address says. */
    const TERMS = /^https?:\/\/standards\.iso\.org\/iso\/21597\/-1\/(?:[^#]*\/)?(?:Container|Linkset)(?:\.rdf)?#$/i;
    const TYPE = RDF + 'type';
    const INDEX = /^(?:[^/]+\/)?index\.rdf$/i;
    const TABLES = ['documents', 'links'];
    const COLUMNS = {
      documents: [['namn', 'text'], ['fil', 'text'], ['slag', 'text'], ['beskrivning', 'text'], ['version', 'text'], ['storlek', 'integer'], ['finns', 'text'], ['kontrollsumma', 'text'], ['adress', 'text']],
      links: [['lank', 'integer'], ['fran_dokument', 'text'], ['fran_falt', 'text'], ['fran_del', 'text'], ['till_dokument', 'text'], ['till_falt', 'text'], ['till_del', 'text']],
    };
    const columnsOf = (/** @type {string} */ table) => COLUMNS[table].map(([name, type]) => ({ name, type }));
    const say = (/** @type {string} */ key, /** @type {any} */ params) => new Error(D.t('icddfile.err.' + key, params));

    /**
     * The text without its document type, whose entities, which some RDF writers use for the namespaces, are put in. An entity that is
     * fetched, long or made of others is refused. @param {string} text @returns {string}
     */
    function plain(text) {
      const from = text.search(/<!DOCTYPE/i); if (from < 0) return text;
      const root = text.search(/<(?![?!])/); if (root >= 0 && root < from) throw say('entities');
      const open = text.indexOf('[', from); const gt = text.indexOf('>', from); if (gt < 0) throw say('entities');
      if (open < 0 || open > gt) { if (/\b(?:SYSTEM|PUBLIC)\b/.test(text.slice(from, gt))) throw say('entities'); return text.slice(0, from) + text.slice(gt + 1); }
      const shut = /\]\s*>/g; shut.lastIndex = open; const end = shut.exec(text); if (!end || /\b(?:SYSTEM|PUBLIC)\b/.test(text.slice(from, open))) throw say('entities');
      const inside = text.slice(open + 1, end.index); /** @type {Map<string, string>} */ const own = new Map();
      const rest = inside.replace(/<!--[\s\S]*?-->/g, '').replace(/<!ENTITY\s+([A-Za-z_][\w.-]*)\s+(?:"([^"]*)"|'([^']*)')\s*>/g, (_m, name, a, b) => { own.set(name, a === undefined ? b : a); return ''; });
      if (rest.trim() || own.size > LIMITS.entities || Array.from(own.values()).some((v) => v.length > LIMITS.entity || /[&%<]/.test(v))) throw say('entities');
      let grown = 0;
      return text.slice(0, from) + text.slice(shut.lastIndex).replace(/&([A-Za-z_][\w.-]*);/g, (m, name) => {
        if (!own.has(name)) return m;
        const v = /** @type {string} */ (own.get(name)).replace(/"/g, '&quot;').replace(/'/g, '&apos;'); grown += v.length; if (grown > LIMITS.rdf) throw say('entities'); return v;
      });
    }

    /**
     * @typedef {{types: Set<string>, refs: Map<string, string[]>, texts: Map<string, Array<{value: string, lang: string}>>}} Node
     *   what the RDF says of one thing: its classes, the things it points to and its texts, by the local names of part 1
     */
    /**
     * RDF/XML into `nodes`, which several files share. @param {string} text @param {string} home the address relative names are read against
     * @param {Map<string, Node>} nodes
     */
    async function readRdf(text, home, nodes) {
      const root = await xml.tree(plain(text), { depth: LIMITS.depth, elements: LIMITS.elements });
      if (root.ns !== RDF || root.local !== 'RDF') throw say('rdf');
      let blank = 0;
      const full = (/** @type {string} */ ref, /** @type {string} */ base) => { try { return new URL(ref, base).href; } catch (_err) { return ref; } };
      const nodeOf = (/** @type {string} */ id) => { let n = nodes.get(id); if (!n) nodes.set(id, n = { types: new Set(), refs: new Map(), texts: new Map() }); return n; };
      const put = (/** @type {Map<string, any[]>} */ map, /** @type {string} */ key, /** @type {any} */ value) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };
      /** An element's namespaced attributes: [namespace, local name, value]. */
      const attrsOf = (/** @type {any} */ el, /** @type {Record<string, string>} */ scope) => Object.entries(el.attrs).filter(([k]) => k.includes(':') && !k.startsWith('xmlns')).map(([k, v]) => { const [p, l] = k.split(':'); return [p === 'xml' ? 'xml' : scope[p] || '', l, String(v)]; });
      /** The prefixes in force, for the attributes; the elements have theirs from io/xml-scan. */
      const scopeOf = (/** @type {any} */ el, /** @type {Record<string, string>} */ outer) => { let s = outer; for (const k in el.attrs) if (k.startsWith('xmlns:')) { if (s === outer) s = Object.assign({}, outer); s[k.slice(6)] = el.attrs[k]; } return s; };
      const known = (/** @type {string} */ ns, /** @type {string} */ local) => (TERMS.test(ns) ? local : '');
      const kindOf = (/** @type {string} */ iri) => { const i = iri.lastIndexOf('#'); return known(iri.slice(0, i + 1), iri.slice(i + 1)); };

      /** A thing: an element of its class, or rdf:Description. @returns {string} its address */
      function thing(/** @type {any} */ el, /** @type {string} */ base, /** @type {string} */ lang, /** @type {Record<string, string>} */ outer) {
        const scope = scopeOf(el, outer); const attrs = attrsOf(el, scope); const get = (/** @type {string} */ ns, /** @type {string} */ l) => { const a = attrs.find((x) => x[0] === ns && x[1] === l); return a ? a[2] : null; };
        if (get('xml', 'base')) base = full(/** @type {string} */ (get('xml', 'base')), base); if (get('xml', 'lang') !== null) lang = /** @type {string} */ (get('xml', 'lang'));
        const about = get(RDF, 'about'); const id = get(RDF, 'ID'); const local = get(RDF, 'nodeID');
        const iri = about !== null ? full(about, base) : id !== null ? full('#' + id, base) : local !== null ? `_:${home}#${local}` : `_:${home}##${++blank}`;
        const n = nodeOf(iri); const own = known(el.ns, el.local); if (own) n.types.add(own);
        for (const [ns, l, v] of attrs) { if (ns === RDF && l === 'type') { const k = kindOf(v); if (k) n.types.add(k); } else if (known(ns, l)) put(n.texts, l, { value: v, lang }); }
        for (const p of el.kids) property(n, p, base, lang, scope);
        return iri;
      }
      /** What is said of a thing: a reference, a thing in place or a text. */
      function property(/** @type {Node} */ n, /** @type {any} */ el, /** @type {string} */ base, /** @type {string} */ lang, /** @type {Record<string, string>} */ outer) {
        const scope = scopeOf(el, outer); const attrs = attrsOf(el, scope); const get = (/** @type {string} */ ns, /** @type {string} */ l) => { const a = attrs.find((x) => x[0] === ns && x[1] === l); return a ? a[2] : null; };
        if (get('xml', 'base')) base = full(/** @type {string} */ (get('xml', 'base')), base); if (get('xml', 'lang') !== null) lang = /** @type {string} */ (get('xml', 'lang'));
        const type = el.ns + el.local === TYPE; const name = known(el.ns, el.local); const to = get(RDF, 'resource'); const local = get(RDF, 'nodeID');
        const point = (/** @type {string} */ iri) => { if (type) { const k = kindOf(iri); if (k) n.types.add(k); } else if (name) put(n.refs, name, iri); };
        if (to !== null) point(full(to, base));
        else if (local !== null) point(`_:${home}#${local}`);
        else if (get(RDF, 'parseType') === 'Resource') { const iri = `_:${home}##${++blank}`; const inner = nodeOf(iri); for (const k of el.kids) property(inner, k, base, lang, scope); point(iri); }
        else if (el.kids.length) for (const k of el.kids) point(thing(k, base, lang, scope));
        else if (name) put(n.texts, name, { value: el.text.trim(), lang });
      }
      const scope = scopeOf(root, {}); const own = attrsOf(root, scope); const base = own.find((x) => x[0] === 'xml' && x[1] === 'base'); const lang = own.find((x) => x[0] === 'xml' && x[1] === 'lang');
      for (const el of root.kids) thing(el, base ? full(base[2], home) : home, lang ? lang[2] : '', scope);
    }
    /** A text of a thing, in the app's language when it is said in several, else in English, without a language, or the first. */
    function textOf(/** @type {Node|undefined} */ n, /** @type {string[]} */ ...names) {
      for (const name of names) {
        const all = ((n && n.texts.get(name)) || []).filter((x) => x.value); if (!all.length) continue;
        const want = String(D.require('ui/i18n').language()).toLowerCase(); const is = (/** @type {string} */ l) => all.find((x) => x.lang.toLowerCase().split('-')[0] === l);
        return (is(want) || is('en') || is('') || all[0]).value;
      }
      return '';
    }
    const refsOf = (/** @type {Node|undefined} */ n, /** @type {string[]} */ ...names) => (n ? names.flatMap((name) => n.refs.get(name) || []) : []);

    /** The ZIP's index.rdf, or null. @param {Array<any>} list */
    const indexOf = (list) => list.filter((e) => INDEX.test(e.path)).sort((a, b) => a.path.length - b.path.length)[0] || null;
    /** Whether a ZIP is a container, by its index.rdf. @param {Blob} file @returns {Promise<boolean>} */
    async function sniffZip(file) { try { return !!indexOf(await archive.entries(file)); } catch (_err) { return false; } }

    /**
     * @typedef {{key: string, name: string, file: string, kind: 'internal'|'external'|'folder', description: string, version: string, address: string, entry: any|null, inside: any[],
     *   sum: string, algorithm: string, checked: ''|'ok'|'wrong'|'unknown'|'large'}} Doc
     *   `entry` its file in the ZIP, null when the ZIP lacks it; `inside` the files of a folder; `checked` '' when the index gives no checksum
     * @typedef {{doc: string, field: string, part: string}} End
     * @typedef {{name: string, description: string, documents: Doc[], links: Array<{from: End[], to: End[]}>, notes: Array<{key: string, params: any}>}} Container
     */
    /** @type {WeakMap<Blob, Promise<Container>>} */ const cache = new WeakMap();
    /** The container of a file, read once. @param {File} file @returns {Promise<Container>} */
    function read(file) { let p = cache.get(file); if (!p) { cache.set(file, p = readNow(file)); p.catch(() => cache.delete(file)); } return p; }
    /** @param {File} file @returns {Promise<Container>} */
    async function readNow(file) {
      const list = await archive.entries(file); const index = indexOf(list); if (!index) throw say('index');
      const top = index.path.slice(0, index.path.length - 'index.rdf'.length); const tidy = (/** @type {string} */ s) => s.replace(/\\/g, '/').normalize('NFC');
      const exact = new Map(list.map((e) => [tidy(e.path), e])); const loose = new Map(list.map((e) => [tidy(e.path).toLowerCase(), e]));
      /** A file of the ZIP by its folder and name; a name that points out of the folder is no file's name. */
      const find = (/** @type {string} */ folder, /** @type {string} */ name) => {
        const names = [name]; try { names.push(decodeURIComponent(name)); } catch (_err) { /* as it stands */ }
        for (const n of names) { const path = tidy(`${top}${folder}/${n.replace(/^\/+/, '')}`); if (/(^|\/)\.\.?(\/|$)/.test(path)) continue; const e = exact.get(path) || loose.get(path.toLowerCase()); if (e && !e.path.endsWith('/')) return e; }
        return null;
      };
      /** The files under a folder of the documents. */
      const inFolder = (/** @type {string} */ folder) => { const at = tidy(`${top}Payload documents/${folder.replace(/^\/+|\/+$/g, '')}/`).toLowerCase(); return list.filter((e) => { const p = tidy(e.path).toLowerCase(); return p.startsWith(at) && !p.endsWith('/'); }); };
      let total = 0; /** @type {Map<string, Node>} */ const nodes = new Map(); /** @type {Container['notes']} */ const notes = [];
      const rdf = async (/** @type {any} */ e) => {
        total += e.size; if (e.size > LIMITS.rdf || total > LIMITS.total) throw say('large', { max: LIMITS.rdf / 1048576 });
        await readRdf((await encoding.readText(await archive.entryFile(file, e))).text, 'icdd:///' + encodeURI(e.path), nodes);
      };
      await rdf(index);
      const container = Array.from(nodes.values()).find((n) => n.types.has('ContainerDescription')); if (!container) throw say('container');
      // The documents: those the container names, and any other the index describes.
      const isDoc = (/** @type {Node} */ n) => Array.from(n.types).some((x) => /Document$/.test(x)); const keys = new Set(refsOf(container, 'containsDocument')); for (const [k, n] of nodes) if (isDoc(n)) keys.add(k);
      if (keys.size > LIMITS.documents) throw say('many', { max: LIMITS.documents });
      /** @type {Doc[]} */ const documents = [];
      for (const key of keys) {
        const n = nodes.get(key); const address = textOf(n, 'url') || refsOf(n, 'url')[0] || ''; const fileName = textOf(n, 'filename'); const folder = textOf(n, 'foldername');
        const kind = n && n.types.has('ExternalDocument') || (address && !fileName && !folder) ? 'external' : folder && !fileName ? 'folder' : 'internal';
        const entry = kind === 'internal' && fileName ? find('Payload documents', folder ? `${folder}/${fileName}` : fileName) || find('Payload documents', fileName) : null;
        documents.push({ key, name: textOf(n, 'name') || fileName || folder || address || key, file: fileName || folder, kind, description: textOf(n, 'description'), version: textOf(n, 'versionID'), address, entry, inside: kind === 'folder' ? inFolder(folder) : [],
          sum: textOf(n, 'checksum'), algorithm: textOf(n, 'checksumAlgorithm'), checked: '' });
      }
      await check(file, documents);
      // The linksets: those the container names; a file that is not there or not RDF/XML is told of, and the rest is read.
      const sets = new Set(refsOf(container, 'containsLinkset')); for (const [k, n] of nodes) if (n.types.has('Linkset')) sets.add(k);
      const read = new Set();
      for (const key of Array.from(sets).slice(0, LIMITS.linksets)) {
        const name = textOf(nodes.get(key), 'filename'); if (!name) continue; const e = find('Payload triples', name);
        if (!e) { notes.push({ key: 'linkset.missing', params: { name } }); continue; } if (read.has(e)) continue; read.add(e);
        try { await rdf(e); } catch (err) { D.log('import', err); notes.push({ key: /\.(ttl|nt|nq|trig|jsonld)$/i.test(name) ? 'linkset.format' : 'linkset.unread', params: { name } }); }
      }
      const names = new Map(documents.map((d) => [d.key, d.name])); let unnamed = 0;
      const endOf = (/** @type {string} */ key) => {
        const n = nodes.get(key); const doc = refsOf(n, 'hasDocument')[0]; const mark = nodes.get(refsOf(n, 'hasIdentifier')[0] || ''); if (!doc || !names.has(doc)) unnamed++;
        return { doc: doc ? names.get(doc) || doc : '', field: textOf(mark, 'identifierField', 'queryLanguage'), part: textOf(mark, 'identifier', 'queryExpression', 'uri') || refsOf(mark, 'uri')[0] || '' };
      };
      /** @type {Container['links']} */ const links = [];
      for (const n of nodes.values()) {
        const from = refsOf(n, 'hasFromLinkElement').map(endOf); const to = refsOf(n, 'hasToLinkElement').map(endOf); const ends = refsOf(n, 'hasLinkElement').map(endOf);
        if (from.length || to.length) links.push({ from, to }); else if (ends.length) links.push({ from: ends.slice(0, 1), to: ends.slice(1) });
      }
      if (unnamed) notes.push({ key: 'ends', params: { n: unnamed } });
      const missing = documents.filter((d) => d.kind !== 'external' && !d.entry && !d.inside.length); if (missing.length) notes.unshift({ key: 'missing', params: { n: missing.length, list: D.require('ui/i18n').listOf(missing.map((d) => d.file || d.name), 5) } });
      const wrong = documents.filter((d) => d.checked === 'wrong'); if (wrong.length) notes.unshift({ key: 'wrong', params: { n: wrong.length, list: D.require('ui/i18n').listOf(wrong.map((d) => d.file), 5) } });
      const used = new Set(documents.flatMap((d) => [d.entry, ...d.inside]));
      const extra = list.filter((e) => { const p = tidy(e.path).toLowerCase(); return p.startsWith(tidy(top + 'Payload documents/').toLowerCase()) && !p.endsWith('/') && !used.has(e); });
      if (extra.length) notes.push({ key: 'extra', params: { n: extra.length, list: D.require('ui/i18n').listOf(extra.map((e) => e.path.split('/').pop()), 5) } });
      return { name: String(file.name || '').replace(/\.(icdd|zip)$/i, ''), description: textOf(container, 'description'), documents, links, notes };
    }
    /** Each document against the checksum the index gives it, up to LIMITS.checked in all. @param {File} file @param {Doc[]} documents */
    async function check(file, documents) {
      let read = 0;
      for (const d of documents) {
        if (!d.sum || !d.entry) continue;
        const algorithm = d.algorithm.toUpperCase().replace(/^.*[#/]/, '').replace(/[^A-Z0-9]/g, ''); const name = { SHA256: 'SHA-256', SHA1: 'SHA-1', SHA384: 'SHA-384', SHA512: 'SHA-512' }[algorithm]; const said = d.sum.replace(/\s/g, '').toLowerCase();
        if (!name || !/^[0-9a-f]+$/.test(said)) { d.checked = 'unknown'; continue; }
        read += d.entry.size; if (read > LIMITS.checked) { d.checked = 'large'; continue; }
        try {
          const bytes = new Uint8Array(await (await archive.entryFile(file, d.entry)).arrayBuffer());
          const own = name === 'SHA-256' ? await digest.sha256Hex(bytes) : Array.from(new Uint8Array(await crypto.subtle.digest(name, bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
          d.checked = own === said ? 'ok' : 'wrong';
        } catch (err) { D.log('import', err); d.checked = 'unknown'; }
      }
    }
    /** A document of the container as a file of its own. @param {File} file @param {Doc} doc @param {any} [entry] one of a folder's files @returns {Promise<File>} */
    async function documentFile(file, doc, entry = doc.entry) {
      if (!entry) throw say('gone', { name: doc.file || doc.name });
      if (entry.size > archive.limits.entry) throw say('large', { max: archive.limits.entry / 1048576 });
      return archive.entryFile(file, entry);
    }

    const word = (/** @type {string} */ key) => D.t('icddfile.' + key);
    /** The rows of one of the two tables. @param {Container} box @param {string} table @returns {any[][]} */
    function rowsOf(box, table) {
      if (table === 'documents') return box.documents.map((d) => [d.name, d.file || null, word('kind.' + d.kind), d.description || null, d.version || null, d.entry || d.inside.length ? [d.entry, ...d.inside].reduce((sum, e) => sum + (e ? e.size : 0), 0) : null, d.kind !== 'external' ? word(d.entry || d.inside.length ? 'there' : 'gone') : null, d.checked ? word('sum.' + d.checked) : null, d.address || null]);
      const rows = []; const none = { doc: '', field: '', part: '' };
      for (const [i, link] of box.links.entries()) for (const a of link.from.length ? link.from : [none]) for (const b of link.to.length ? link.to : [none]) {
        if (rows.length >= LIMITS.rows) return rows;
        rows.push([i + 1, a.doc || null, a.field || null, a.part || null, b.doc || null, b.field || null, b.part || null]);
      }
      return rows;
    }
    const tableOf = (/** @type {any} */ options) => (TABLES.includes(options.table) ? options.table : 'documents');
    const nameOf = (/** @type {Container} */ box, /** @type {string} */ table) => D.t('icddfile.name.' + table, { name: box.name });
    /** @param {File} file @param {any} [options] `table`: documents or links */
    async function preview(file, options = {}) {
      const box = await read(file); const table = tableOf(options); const rows = rowsOf(box, table); const columns = columnsOf(table);
      return { columns: columns.map((c) => c.name), dataRows: rows.slice(0, 50), header: true, totalRows: rows.length, declaredTypes: columns.map((c) => c.type), meta: { format: 'icdd', documents: box.documents.length, links: box.links.length }, icdd: box, table, datasetName: nameOf(box, table) };
    }
    /** @param {File} file @param {any} [options] @param {string} [name] */
    async function importFile(file, options = {}, name) {
      const box = await read(file); const table = tableOf(options);
      return datasets.create({ name: name || nameOf(box, table), columns: columnsOf(table), rows: rowsOf(box, table), source: { kind: 'file', fileName: file.name, size: file.size, format: 'icdd' }, description: [D.t('icddfile.description.' + table), box.description].filter(Boolean).join(' ') });
    }
    return { id: 'icdd', kind: 'table', detect: (/** @type {any} */ f) => /\.icdd$/i.test(f.name || ''), sniffZip, preview, importFile, read, rowsOf, documentFile, TABLES, LIMITS };
  });
})();
