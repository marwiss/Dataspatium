// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for building models and drawings (dataset kind "model"): IFC (.ifc, or one .ifc in an .ifczip), IFC5 (.ifcx) and DXF
 * (.dxf). The preview shows the file's facts and counts per type; the import keeps the original file in the dataset. An IFCX file
 * is read with IFClite's IFCX reader, a component fetched after consent (engines/ifcx, F562 b), and becomes an IFC 4.3 file; the
 * IFCX file is kept beside it as an attachment.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/model', ['data/model', 'data/ifc-step', 'data/dxf', 'platform/storage/zip', 'engines/ifcx'], (model, step, dxf, zip, ifcx) => {
    const EXT = /\.(ifc|ifczip|ifcx|dxf)$/i;
    /** @type {WeakMap<object, Promise<any>>} an IFCX file read once for its preview and its import */
    const converted = new WeakMap();
    function detect(file) { return EXT.test(String((file && file.name) || '')); }
    const baseName = (name) => String(name || D.t('model.name.default')).replace(/\.[^.]+$/, '');

    /** The file's bytes and format; an .ifczip gives its first .ifc. */
    async function open(file) {
      const name = String(file.name || '');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.dxf$/i.test(name)) return { format: 'dxf', fileName: name, bytes };
      if (/\.ifcx$/i.test(name)) {
        if (!converted.has(file)) converted.set(file, ifcx.toIfc([{ name, bytes }], { name: baseName(name) + '.ifc' }));
        const done = await converted.get(file).catch((err) => { converted.delete(file); throw err; });
        return { format: 'ifc', fileName: baseName(name) + '.ifc', bytes: done.bytes, ifcx: { name, bytes, facts: done.facts } };
      }
      if (/\.ifczip$/i.test(name)) {
        const entries = await zip.readZip(bytes);
        const inner = Object.keys(entries).find((n) => /\.ifc$/i.test(n));
        if (!inner) throw new Error(D.t('model.err.notifc'));
        return { format: 'ifc', fileName: inner.split('/').pop(), bytes: entries[inner] };
      }
      return { format: 'ifc', fileName: name, bytes };
    }
    const typeRows = (list) => (list || []).map((x) => [x.name, x.count]);
    /** What the facts keep of an IFCX reading: where it came from and what was not written. */
    const convertedFacts = (x) => ({ from: 'ifcx', file: x.name, version: x.facts.version || '', layers: x.facts.layers || 1, proxies: x.facts.proxies || 0, skipped: x.facts.skipped || {}, pointClouds: x.facts.pointClouds || 0 });

    /** Preview for Inhämta: the facts, with the counts per type as the table. */
    async function preview(file) {
      const f = await open(file);
      let summary; let drawing = null;
      if (f.format === 'dxf') { const read = await dxf.read(new TextDecoder('utf-8').decode(f.bytes)); summary = read.summary; drawing = read.svg; } else summary = await step.summary(f.bytes);
      const rows = typeRows(f.format === 'dxf' ? summary.types : summary.elementTypes);
      const datasetName = f.format === 'ifc' ? (summary.project && !/^(default|project|projekt)$/i.test(summary.project) ? summary.project : baseName(f.fileName)) : baseName(f.fileName);
      if (f.ifcx) summary.converted = convertedFacts(f.ifcx);
      return { kind: 'model', format: 'model', model: summary, drawing, header: true, columns: ['typ', 'antal'], declaredTypes: ['text', 'integer'], dataRows: rows.slice(0, 100), totalRows: rows.length, datasetName };
    }
    /** The counts per type as a plain table (when someone insists on a table). */
    async function parse(file) {
      const p = await preview(file);
      return { columns: p.columns, rows: p.dataRows, meta: { format: 'model', declaredTypes: p.declaredTypes } };
    }
    /** One file → one model dataset with the original kept. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const f = await open(file);
      const source = { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null };
      const title = name || baseName(f.fileName);
      if (f.format === 'dxf') return model.createDxfDataset({ name: title, fileName: f.fileName, bytes: f.bytes, source });
      const extra = f.ifcx ? { converted: convertedFacts(f.ifcx), attachments: [{ name: f.ifcx.name, type: 'application/json', bytes: f.ifcx.bytes }] } : {};
      return model.createIfcDataset({ ...extra, name: title, fileName: f.fileName, bytes: f.bytes, source, onProgress: (share) => { if (progress) progress({ step: 'read', file: file.name, share }); } });
    }
    return { id: 'model', kind: 'model', detect, preview, parse, importFile };
  });
})();
