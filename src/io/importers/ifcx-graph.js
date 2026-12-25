// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for IFC5 files as a graph of their own form (dataset kind "ifcx", tier Experimentell, P-799): one file, or a base with its
 * layers joined by io/importers/ifcx-layers, becomes one dataset. Read as a building model instead (the default), a file is converted
 * by io/importers/model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/ifcx-graph', ['data/ifcx-graph', 'data/ifcx-store', 'data/graph'], (reader, store, graph) => {
    const baseName = (file) => String(file && file.name || '').replace(/\.[^.]+$/, '');
    /** @param {File} file @param {boolean} sums whether the files' SHA-256 are wanted */
    async function read(file, sums) {
      const list = (await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'))).layersOf(file); const sha = []; const files = [];
      for (const f of list) {
        const bytes = await f.arrayBuffer();
        // A page over plain http has no crypto.subtle; the reader's worker then works the sum out.
        sha.push(sums && crypto.subtle ? await D.require('platform/digest').sha256Hex(bytes) : null);
        files.push({ name: f.name, bytes });
      }
      const model = await reader.open(files, { sums: sums && !crypto.subtle });
      return { model, files: list.map((f, i) => ({ name: f.name, type: f.type, blob: f, sha256: sha[i] || (model.info.sums || [])[i] })) };
    }
    const detect = (file) => /\.ifcx$/i.test(String((file && file.name) || ''));
    async function preview(file, options = {}) {
      const { model } = await read(file, false);
      try {
        const rows = [];
        await model.rows('nodes', (part) => { rows.push(...part); }, options.previewRows || 100);
        return { kind: 'graph', format: 'ifcx', graphFormat: 'ifcx', graph: model.info.graph, ifcx: store.factsOf(model.info), sample: model.info.sample, header: true, columns: graph.NODE_COLUMNS.map((c) => c.name), declaredTypes: graph.NODE_COLUMNS.map((c) => c.type), dataRows: rows, totalRows: model.info.graph.nodes, datasetName: baseName(file) };
      } finally { model.close(); }
    }
    /** The nodes as a plain table. */
    async function parse(file) {
      const { model } = await read(file, false);
      try {
        const rows = [];
        await model.rows('nodes', (part) => { for (const row of part) rows.push(row); });
        return { columns: graph.NODE_COLUMNS.map((c) => c.name), rows, meta: { format: 'ifcx', declaredTypes: graph.NODE_COLUMNS.map((c) => c.type) } };
      } finally { model.close(); }
    }
    /** `beside`: made out of a model in the app, which stays chosen beside it. @param {any} file @param {{beside?: boolean}} [options] @param {string} [name] @param {Function} [progress] */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const { model, files } = await read(file, true);
      try {
        return await store.create({ name: name || baseName(file), read: model, files, source: { kind: 'file', beside: options.beside || undefined, fileName: file.name, size: files.reduce((n, f) => n + f.blob.size, 0), lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: 'ifcx' } });
      } finally { model.close(); }
    }
    return { id: 'ifcx', kind: 'ifcx', detect, preview, parse, importFile };
  });
})();
