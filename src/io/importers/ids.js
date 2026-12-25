// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * buildingSMART IDS (Information Delivery Specification 1.0, `.ids`, or XML with the root `ids` in the IDS namespace; PLAN 12 c)
 * as a dataset of the kind `ids`: a row per specification with its number, name, identifier, IFC versions, cardinality
 * (`required`, `optional` or `prohibited`, the standard's own words, from the applicability's minOccurs and maxOccurs), what it
 * applies to and what it requires (a facet per line, in the language shown at the import), how many requirements it has, its
 * description and instructions. The file itself is kept as the dataset's original: Kontrollera checks a model against it through
 * the IDS check of Analysera (ifctester in Python), exactly as a picked IDS file. The file's info (title, version, author, date,
 * purpose, milestone) is `_meta.ids`. Older IDS (0.9) with minOccurs and maxOccurs on the facets are read too. The XML is read
 * in slices (io/xml-scan); a file larger than 20 MB is refused with a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/ids', ['data/encoding', 'io/xml-scan'], (encoding, xml) => {
    const limits = { maxBytes: 20 * 1024 * 1024 };
    const NS = /buildingsmart\.org\/ids/i;
    /** The rows' columns and their types. */
    const COLUMNS = [
      { name: 'nr', type: 'integer' }, { name: 'namn', type: 'text' }, { name: 'identifierare', type: 'text' }, { name: 'ifc_version', type: 'text' },
      { name: 'kardinalitet', type: 'text' }, { name: 'tillampning', type: 'text' }, { name: 'krav', type: 'text' }, { name: 'antal_krav', type: 'integer' },
      { name: 'beskrivning', type: 'text' }, { name: 'instruktioner', type: 'text' },
      // LOIN's geometry and documentation (ISO 7817-1, data/loin), which IDS 1.0 has no place for: empty until a person writes them.
      { name: 'geometri', type: 'text' }, { name: 'dokumentation', type: 'text' },
    ];
    const INFO = ['title', 'copyright', 'version', 'description', 'author', 'date', 'purpose', 'milestone'];
    const FACETS = ['entity', 'partOf', 'classification', 'attribute', 'property', 'material'];
    const t = (key, params) => D.t(key, params);

    /** @param {File} file */
    const detect = (file) => /\.ids$/i.test(String((file && file.name) || ''));
    /** Whether the start of an XML text is an IDS file: the root `ids` in the IDS namespace. @param {string} head */
    function sniff(head) {
      const m = /^(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->)*<(?:[\w.-]+:)?ids(\s[^>]*)?>/.exec(String(head || '').replace(/^﻿/, '').slice(0, 8192));
      return !!m && NS.test(m[1] || '');
    }

    const kids = (el, local) => (el ? el.kids.filter((k) => k.local === local) : []);
    const kid = (el, local) => kids(el, local)[0] || null;
    const textOf = (el) => (el ? el.text.replace(/\s+/g, ' ').trim() : '');
    /**
     * A value of a facet in words: a simple value as it is, a restriction as its choices (a | b), its pattern, its bounds and its
     * lengths. @param {any} el the facet's part (name, value, baseName …) @returns {string}
     */
    function valueOf(el) {
      if (!el) return '';
      const simple = kid(el, 'simpleValue');
      if (simple) return textOf(simple);
      const r = kid(el, 'restriction');
      if (!r) return textOf(el);
      const v = (local) => kids(r, local).map((k) => String(xml.attr(k, 'value') || '').trim());
      const parts = [];
      const choices = v('enumeration');
      if (choices.length) parts.push(choices.join(' | '));
      for (const p of v('pattern')) parts.push(t('ids.value.pattern', { p }));
      const bounds = [['minInclusive', '≥'], ['minExclusive', '>'], ['maxInclusive', '≤'], ['maxExclusive', '<']];
      for (const [local, sign] of bounds) for (const x of v(local)) parts.push(`${sign} ${x}`);
      for (const x of v('length')) parts.push(t('ids.value.length', { n: x }));
      for (const x of v('minLength')) parts.push(t('ids.value.length', { n: '≥ ' + x }));
      for (const x of v('maxLength')) parts.push(t('ids.value.length', { n: '≤ ' + x }));
      return parts.join(', ');
    }
    /** A facet's cardinality: its own attribute (IDS 1.0), else its minOccurs and maxOccurs (0.9), else required. */
    function cardinalityOf(el) {
      const c = String(xml.attr(el, 'cardinality') || '').trim();
      if (c === 'optional' || c === 'prohibited' || c === 'required') return c;
      if (String(xml.attr(el, 'maxOccurs')) === '0') return 'prohibited';
      if (String(xml.attr(el, 'minOccurs')) === '0') return 'optional';
      return 'required';
    }
    /** A specification's cardinality from its applicability (IDS 1.0) or its own attributes (0.9). XSD's own default is 1 for both, so one without them is required. */
    function specCardinality(spec, app) {
      for (const el of [app, spec]) {
        if (!el) continue;
        const min = xml.attr(el, 'minOccurs'); const max = xml.attr(el, 'maxOccurs');
        if (String(max) === '0') return 'prohibited';
        if (min !== null) return Number(min) >= 1 ? 'required' : 'optional';
        if (max !== null) return 'required';
      }
      return 'required';
    }
    /** One facet in words, in the language shown. @param {any} f @returns {string} */
    function facetText(f) {
      const withValue = (base, value) => (value ? t('ids.facet.value', { what: base, value }) : base);
      switch (f.local) {
        case 'entity': {
          const name = valueOf(kid(f, 'name')); const type = valueOf(kid(f, 'predefinedType'));
          return type ? t('ids.facet.entity.type', { name, type }) : t('ids.facet.entity', { name });
        }
        case 'partOf': {
          const ent = kid(f, 'entity');
          const name = ent ? valueOf(kid(ent, 'name')) : ''; const type = ent ? valueOf(kid(ent, 'predefinedType')) : '';
          const rel = String(xml.attr(f, 'relation') || '').trim();
          const base = t('ids.facet.partof', { name: type ? `${name} (${type})` : name });
          return rel ? t('ids.facet.relation', { what: base, relation: rel }) : base;
        }
        case 'classification': {
          const system = valueOf(kid(f, 'system')); const value = valueOf(kid(f, 'value'));
          return system ? withValue(t('ids.facet.classification.system', { system }), value) : withValue(t('ids.facet.classification'), value);
        }
        case 'attribute': return withValue(t('ids.facet.attribute', { name: valueOf(kid(f, 'name')) }), valueOf(kid(f, 'value')));
        case 'property': {
          const set = valueOf(kid(f, 'propertySet')); const name = valueOf(kid(f, 'baseName') || kid(f, 'name'));
          const type = String(xml.attr(f, 'dataType') || '').trim();
          const base = withValue(t('ids.facet.property', { name: set ? `${set}.${name}` : name }), valueOf(kid(f, 'value')));
          return type ? `${base} (${type})` : base;
        }
        case 'material': return withValue(t('ids.facet.material'), valueOf(kid(f, 'value')));
        default: return f.local;
      }
    }
    /** A requirement in words: the facet, with what its cardinality says when it is not required. */
    function requirementText(f) {
      const c = cardinalityOf(f);
      const text = facetText(f);
      return c === 'required' ? text : t('ids.facet.' + c, { what: text });
    }

    /** What the matrix of the information need takes (data/loin-matrix): the classes, the classifications and the required properties as Pset.Name. */
    function factsOf(app, req) {
      const of = (list, local) => list.filter((f) => f.local === local);
      const both = (f, a, b) => [valueOf(kid(f, a)), valueOf(kid(f, b))].filter(Boolean).join(': ');
      return {
        entities: of(app, 'entity').map((f) => valueOf(kid(f, 'name'))).flatMap((x) => x.split(' | ')).filter(Boolean),
        classifications: of(app, 'classification').concat(of(req, 'classification')).map((f) => both(f, 'system', 'value')).filter(Boolean),
        properties: of(req, 'property').filter((f) => cardinalityOf(f) !== 'prohibited').map((f) => [valueOf(kid(f, 'propertySet')), valueOf(kid(f, 'baseName') || kid(f, 'name'))].join('.')),
      };
    }

    /**
     * An IDS text read: its info and its specifications.
     * @param {string} text
     * @returns {Promise<{info: Record<string, any>, specifications: Array<{nr: number, name: string, identifier: string, ifcVersion: string, cardinality: string, applicability: string[], requirements: string[], description: string, instructions: string}>}>}
     */
    async function read(text) {
      let root;
      try { root = await xml.tree(text); } catch (err) { D.log('ids', err); throw new Error(t('import.err.ids')); }
      if (root.local !== 'ids' || !NS.test(root.ns)) throw new Error(t('import.err.ids'));
      const infoEl = kid(root, 'info');
      /** @type {Record<string, any>} */ const info = {};
      for (const key of INFO) { const v = textOf(kid(infoEl, key)); if (v) info[key] = v; }
      const specs = kids(kid(root, 'specifications'), 'specification').map((spec, i) => {
        const app = kid(spec, 'applicability'); const req = kid(spec, 'requirements');
        const facets = (el) => (el ? el.kids.filter((k) => FACETS.includes(k.local)) : []);
        return {
          nr: i + 1,
          name: String(xml.attr(spec, 'name') || '').trim(),
          identifier: String(xml.attr(spec, 'identifier') || '').trim(),
          ifcVersion: String(xml.attr(spec, 'ifcVersion') || '').trim().split(/\s+/).filter(Boolean).join(', '),
          cardinality: specCardinality(spec, app),
          applicability: facets(app).map(facetText),
          requirements: facets(req).map(requirementText),
          facts: factsOf(facets(app), facets(req)),
          description: String(xml.attr(spec, 'description') || (req && xml.attr(req, 'description')) || '').trim(),
          instructions: String(xml.attr(spec, 'instructions') || '').trim(),
        };
      });
      if (!specs.length) throw new Error(t('import.err.ids.empty'));
      info.specifications = specs.length;
      info.ifcVersions = Array.from(new Set(specs.flatMap((s) => s.ifcVersion.split(', ').filter(Boolean))));
      return { info, specifications: specs };
    }
    /**
     * The properties an IDS text names, in what it applies to and in what it requires, for a file with only those (data/ifc-needed):
     * the sets and the names of each, null where a pattern leaves them open. A prohibited property is none that is needed.
     * @param {string} text @returns {Promise<Array<{sets: string[]|null, names: string[]|null}>>}
     */
    async function needed(text) {
      await read(text);
      const root = await xml.tree(text);
      const listed = (el) => {
        const simple = kid(el, 'simpleValue'); if (simple) return [textOf(simple)];
        const r = kid(el, 'restriction'); const choices = r ? kids(r, 'enumeration').map((k) => String(xml.attr(k, 'value') || '').trim()) : [];
        return choices.length ? choices : null;
      };
      return kids(kid(root, 'specifications'), 'specification').flatMap((spec) => ['applicability', 'requirements'].flatMap((part) => kids(kid(spec, part), 'property')
        .filter((f) => part === 'applicability' || cardinalityOf(f) !== 'prohibited').map((f) => ({ sets: listed(kid(f, 'propertySet')), names: listed(kid(f, 'baseName') || kid(f, 'name')) }))));
    }
    const rowOf = (s) => [s.nr, s.name || null, s.identifier || null, s.ifcVersion || null, s.cardinality, s.applicability.join('\n') || null, s.requirements.join('\n') || null, s.requirements.length, s.description || null, s.instructions || null, null, null];
    const baseName = (file) => String((file && file.name) || 'IDS').replace(/\.[^.]+$/, '');

    /** The file's text, refused above the limit. @param {File} file @param {any} options */
    async function textFrom(file, options = {}) {
      const mb = (n) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.ceil(n / 1024) + ' kB');
      if (file.size > limits.maxBytes) throw new Error(t('import.err.ids.large', { size: mb(file.size), max: mb(limits.maxBytes) }));
      return (await encoding.readText(file, { encoding: options.encoding })).text;
    }
    /** Preview for Inhämta: the file's info and the specifications as rows. */
    async function preview(file, options = {}) {
      const r = await read(await textFrom(file, options));
      const rows = r.specifications.map(rowOf);
      return { kind: 'ids', format: 'ids', ids: r.info, header: true, columns: COLUMNS.map((c) => c.name), declaredTypes: COLUMNS.map((c) => c.type), dataRows: rows.slice(0, options.previewRows || 100), totalRows: rows.length, datasetName: r.info.title || baseName(file) };
    }
    /** The specifications as a plain table. */
    async function parse(file, options = {}) {
      const r = await read(await textFrom(file, options));
      return { columns: COLUMNS.map((c) => c.name), rows: r.specifications.map(rowOf), meta: { format: 'ids', declaredTypes: COLUMNS.map((c) => c.type) } };
    }
    /** One IDS file → one dataset of the kind ids, with the file kept as its original. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const r = await read(await textFrom(file, options));
      const original = { name: file.name, kind: 'original', type: 'application/xml', bytes: new Uint8Array(await file.arrayBuffer()) };
      return D.require('data/dataset-files').createDataset({
        name: name || r.info.title || baseName(file), kind: 'ids', columns: COLUMNS, rows: r.specifications.map(rowOf), files: [original],
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'ids', ...(options.beside ? { beside: true } : {}) },
        meta: { ids: Object.assign({ file: file.name }, r.info) },
      });
    }
    return { id: 'ids', kind: 'ids', limits, COLUMNS, detect, sniff, read, needed, preview, parse, importFile };
  });
})();
