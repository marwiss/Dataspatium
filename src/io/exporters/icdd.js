// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An information container for linked documents (ICDD, ISO 21597-1; P-435): a ZIP named .icdd with index.rdf, which describes the
 * container and its documents, the documents under Payload documents and a linkset under Payload triples, which joins a table's rows
 * to the model's elements by their GlobalId and a dataset to what it was made from. Written by the app's own hand in the standard's
 * terms. The standard also wants its two ontologies (Container.rdf and Linkset.rdf) in the folder Ontology resources; ISO's copyright
 * keeps them out of the app, so the person can choose the files got from ISO, which are put in unchanged (P-1793); without them the
 * folder holds a note with their addresses. index.rdf imports them by name either way.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/icdd', ['platform/storage/zip', 'platform/digest', 'platform/text'], (zip, digest, text) => {
    const ONTOLOGY = 'https://standards.iso.org/iso/21597/-1/ed-1/en/';
    const FOLDERS = { ontology: 'Ontology resources', documents: 'Payload documents', triples: 'Payload triples' };
    const LINKSET = 'Links.rdf';
    /** ISO's two ontology files, by the names the standard gives them; each is about 30 kB. */
    const ONTOLOGIES = ['Container.rdf', 'Linkset.rdf']; const MAX_ONTOLOGY = 2e6;
    /** More links than this make a file few programs open; the caller is told how many were left out. */
    const MAX_LINKS = 20000;
    // Characters XML 1.0 has no place for are dropped before the rest is escaped.
    const esc = (v) => text.escapeHtml(String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''));
    const uuid = () => 'urn:uuid:' + crypto.randomUUID();
    // Without a datatype a literal is a string (RDF 1.1). Said out loud it stops IIB.ICDD, which then reads "hus.ifc^^…#string" as the name (P-1794).
    const literal = (name, value) => `    <${name}>${esc(value)}</${name}>\n`;
    const ref = (name, id) => `    <${name} rdf:resource="${esc(id)}"/>\n`;
    const node = (cls, id, inner) => `  <${cls} rdf:about="${esc(id)}">\n${inner}  </${cls}>\n`;
    const rdf = (about, imports, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#" xmlns:ct="${ONTOLOGY}Container#" xmlns:ls="${ONTOLOGY}Linkset#">\n`
      + `  <owl:Ontology rdf:about="${esc(about)}">\n${imports.map((x) => ref('owl:imports', ONTOLOGY + x)).join('')}  </owl:Ontology>\n${body}</rdf:RDF>\n`;

    /**
     * Which of ISO's two ontology files this is, by the name the ontology gives itself; '' when it is neither. Nothing in it is run or
     * followed. @param {Uint8Array} bytes @returns {string}
     */
    function ontologyOf(bytes) {
      if (!bytes.length || bytes.length > MAX_ONTOLOGY) return '';
      const s = new TextDecoder().decode(bytes);
      if (!/<rdf:RDF[\s>]/.test(s) || !/<owl:Ontology[\s>]/.test(s)) return '';
      const own = (/** @type {RegExp} */ re) => (re.exec(s) || [])[1];
      const name = own(/<owl:Ontology\s[^>]*?rdf:about\s*=\s*["']([^"']+)["']/) || own(/<rdf:RDF\s[^>]*?xml:base\s*=\s*["']([^"']+)["']/) || '';
      const m = /^https?:\/\/standards\.iso\.org\/iso\/21597\/-1\/ed-1\/en\/(Container|Linkset)(?:\.rdf)?#?$/.exec(name);
      return m ? m[1] + '.rdf' : '';
    }

    /** File names in one folder: safe in a ZIP and none twice. @param {string[]} names */
    function unique(names) {
      const used = new Set();
      return names.map((raw) => {
        const clean = String(raw || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+/, '').trim().slice(0, 150) || 'dokument';
        const dot = clean.lastIndexOf('.'); const stem = dot > 0 ? clean.slice(0, dot) : clean; const ext = dot > 0 ? clean.slice(dot) : '';
        let name = clean;
        for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem} (${i})${ext}`;
        used.add(name.toLowerCase());
        return name;
      });
    }

    /**
     * @param {{name: string, description?: string, creator?: string, documents: Array<{key: string, name: string, file: string, bytes: Uint8Array, description?: string}>,
     *   links?: Array<Array<{key: string, id?: string, field?: string}>>, note?: string, ontologies?: Record<string, Uint8Array>}} o `ontologies`: ISO's files as the person chose them, by name; `links`: pairs of ends, each a document and,
     *   when it is a part of it, the part's identifier and the field that holds it (GlobalId in an IFC file, a column in a table)
     * @returns {Promise<{blob: Blob, links: number, left: number, files: string[]}>}
     */
    async function build(o) {
      const container = uuid(); const person = uuid(); const linkset = uuid();
      const names = unique(o.documents.map((d) => d.file));
      const ids = new Map(o.documents.map((d) => [d.key, uuid()]));
      const all = (o.links || []).filter((pair) => pair.length === 2 && pair.every((e) => ids.has(e.key)));
      const links = all.slice(0, MAX_LINKS);
      const party = ref('ct:createdBy', person) + ref('ct:publishedBy', person);
      let body = '';
      body += node('ct:ContainerDescription', container, literal('ct:conformanceIndicator', 'ICDD-Part1-Container') + literal('ct:description', [o.name, o.description].filter(Boolean).join('. ')) + party
        + o.documents.map((d) => ref('ct:containsDocument', ids.get(d.key))).join('') + (links.length ? ref('ct:containsLinkset', linkset) : ''));
      body += node('ct:Person', person, literal('ct:name', o.creator || 'Dataspatium'));
      for (const [i, d] of o.documents.entries()) {
        const ext = (/\.([a-z0-9]{1,12})$/i.exec(names[i]) || [])[1] || 'bin';
        const secured = literal('ct:checksum', await digest.sha256Hex(d.bytes)) + literal('ct:checksumAlgorithm', 'SHA-256');
        // An internal document that also carries its checksum is a secured one too.
        body += node('ct:InternalDocument', ids.get(d.key), `    <rdf:type rdf:resource="${ONTOLOGY}Container#SecuredDocument"/>\n` + ref('ct:belongsToContainer', container) + literal('ct:name', d.name) + literal('ct:filename', names[i]) + literal('ct:filetype', ext.toLowerCase())
          + (d.description ? literal('ct:description', d.description) : '') + secured);
      }
      if (links.length) body += node('ct:Linkset', linkset, ref('ct:belongsToContainer', container) + literal('ct:filename', LINKSET));
      const files = { 'index.rdf': rdf(container, links.length ? ['Container', 'Linkset'] : ['Container'], body) };
      o.documents.forEach((d, i) => { files[`${FOLDERS.documents}/${names[i]}`] = d.bytes; });
      if (links.length) {
        const parts = [];
        for (const pair of links) {
          const ends = pair.map((e) => {
            const id = uuid(); const mark = e.id ? uuid() : '';
            parts.push(node('ls:LinkElement', id, ref('ls:hasDocument', ids.get(e.key)) + (mark ? ref('ls:hasIdentifier', mark) : '')));
            if (mark) parts.push(node('ls:StringBasedIdentifier', mark, literal('ls:identifier', e.id) + (e.field ? literal('ls:identifierField', e.field) : '')));
            return id;
          });
          parts.push(node('ls:BinaryLink', uuid(), ends.map((id) => ref('ls:hasLinkElement', id)).join('')));
        }
        files[`${FOLDERS.triples}/${LINKSET}`] = rdf(linkset, ['Linkset'], parts.join(''));
      } else files[`${FOLDERS.triples}/`] = new Uint8Array(0);
      const own = o.ontologies || {}; for (const name of ONTOLOGIES) if (own[name]) files[`${FOLDERS.ontology}/${name}`] = own[name];
      if (!ONTOLOGIES.every((name) => own[name])) files[`${FOLDERS.ontology}/readme.txt`] = `${o.note || ''}\r\n${ONTOLOGY}Container.rdf\r\n${ONTOLOGY}Linkset.rdf\r\n`;
      return { blob: new Blob([await zip.createZip(files)], { type: 'application/zip' }), links: links.length, left: all.length - links.length, files: names };
    }
    return { build, ontologyOf, ONTOLOGIES, MAX_ONTOLOGY, FOLDERS, ONTOLOGY, MAX_LINKS };
  });
})();
