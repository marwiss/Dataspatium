// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for building models and drawings (dataset kind "model"): IFC (.ifc, .ifcxml, .ifcjson, or one of them in an .ifczip; the
 * last two are written as a STEP file by engines/ifc-forms and kept beside it as an attachment), IFC5 (.ifcx) and DXF (.dxf). The preview shows the file's facts and counts per type; the import keeps the original file in the dataset. An IFCX file
 * is read with IFClite's IFCX reader, a component fetched after consent (engines/ifcx, F562 b), and becomes an IFC 4.3 file; the
 * IFCX file is kept beside it as an attachment. Several IFCX files of one model (io/importers/ifcx-layers, P-253) are read as its
 * layers and all kept. A file's point clouds become a dataset of their own, read as a LAS file (P-256): `also` on the answer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/model', ['data/model', 'data/ifc-step', 'data/dxf', 'platform/storage/zip', 'engines/ifcx', 'data/dxf-place', 'data/model-intake', 'io/importers/ifcx-layers', 'data/model-surfaces', 'data/model-size', 'io/archive'], (model, step, dxf, zip, ifcx, dxfPlace, intake, layers, surfaces, sizes, archive) => {
    const EXT = /\.(ifc|ifczip|ifcxml|ifcjson|ifcx|dxf)$/i;
    /** @type {WeakMap<object, Promise<any>>} an IFCX, ifcXML or ifcJSON file read once for its preview and its import */
    const converted = new WeakMap();
    function detect(file) { return EXT.test(String((file && file.name) || '')); }
    const baseName = (name) => String(name || D.t('model.name.default')).replace(/\.[^.]+$/, '');

    /** An ifcXML or ifcJSON file as an IFC file (engines/ifc-forms, of the group 'forms'), with the file it came from. */
    async function openForm(file, blob, name, progress) {
      const form = /json$/i.test(name) ? 'json' : 'xml'; const fileName = baseName(name) + '.ifc';
      const forms = await D.ensure(['forms'], () => D.require('engines/ifc-forms'));
      if (!converted.has(file)) converted.set(file, forms.toIfc(blob, form, { name: fileName, onProgress: progress }));
      const done = await converted.get(file).catch((err) => { converted.delete(file); throw err; });
      return { format: 'ifc', fileName, bytes: done.bytes, form: { file: blob, name, facts: { from: 'ifc' + form, file: name, version: done.version, report: forms.report(done.facts) } } };
    }
    /** The other files of an .ifczip, among them the pictures of the model's surfaces. @param {Record<string, Uint8Array>} entries */
    const besideOf = (entries) => Object.keys(entries).map((n) => ({ name: n, bytes: entries[n] }));
    /** A model too large for the browser is refused by its size before a byte of it is read; an .ifczip by the size its directory gives the model unpacked. */
    async function fits(file, name) {
      if (/\.ifc$/i.test(name)) sizes.read(file.size);
      if (!/\.ifczip$/i.test(name)) return;
      const list = await archive.entries(file).catch(() => []); const inner = list.find((x) => /\.ifc$/i.test(x.path)); if (inner) sizes.read(inner.size);
    }
    /** The file's bytes and format; an .ifczip gives its first .ifc, or its first .ifcxml or .ifcjson when it has none. */
    async function open(file, progress) {
      const name = String(file.name || '');
      if (/\.(ifc)?(xml|json)$/i.test(name)) return openForm(file, file, name, progress);
      await fits(file, name);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.dxf$/i.test(name)) return { format: 'dxf', fileName: name, bytes };
      if (/\.ifcx$/i.test(name)) {
        const files = await Promise.all(layers.layersOf(file).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
        if (!converted.has(file)) converted.set(file, ifcx.toIfc(files, { name: baseName(name) + '.ifc' }));
        const done = await converted.get(file).catch((err) => { converted.delete(file); throw err; });
        return { format: 'ifc', fileName: baseName(name) + '.ifc', bytes: done.bytes, ifcx: { name, files, facts: done.facts, cloud: done.cloud ? new File([/** @type {any} */ (done.cloud)], baseName(name) + '.las') : null } };
      }
      if (/\.ifczip$/i.test(name)) {
        const entries = await zip.readZip(bytes);
        const inner = Object.keys(entries).find((n) => /\.ifc$/i.test(n)) || Object.keys(entries).find((n) => /\.ifc(xml|json)$/i.test(n));
        if (inner && !/\.ifc$/i.test(inner)) return Object.assign({}, await openForm(file, await D.require('platform/turns').blob(entries[inner]), inner.split('/').pop(), progress), { beside: besideOf(entries) });
        if (!inner) throw new Error(D.t('model.err.notifc'));
        return { format: 'ifc', fileName: inner.split('/').pop(), bytes: entries[inner], beside: besideOf(entries) };
      }
      return { format: 'ifc', fileName: name, bytes };
    }
    const typeRows = (list) => (list || []).map((x) => [x.name, x.count]);
    /** What the facts keep of an IFCX reading: where it came from and what was not written. */
    const convertedFacts = (x) => ({ from: 'ifcx', file: x.name, version: x.facts.version || '', layers: x.facts.layers || 1, files: x.files.map((f) => f.name), types: x.facts.types || 0, openings: x.facts.openings || 0, grids: x.facts.grids || 0, points: x.facts.points || 0, proxies: x.facts.proxies || 0, skipped: x.facts.skipped || {}, pointClouds: x.facts.pointClouds || 0 });

    /** An IFCX file of point clouds alone is a point cloud, no model without elements. */
    const cloudOnly = (f) => !!(f.ifcx && f.ifcx.cloud && !f.ifcx.facts.elements && !f.ifcx.facts.spatial);
    /** What came with the IFCX model, each file under a name of its own. */
    function attached(files) {
      const used = new Set();
      return files.map((x) => { let name = x.name; for (let n = 2; used.has(name.toLowerCase()); n++) name = x.name.replace(/(\.[^.]*)?$/, (ext) => `-${n}${ext}`); used.add(name.toLowerCase()); return { name, type: 'application/json', bytes: x.bytes }; });
    }

    /** Preview for Inhämta: the facts, with the counts per type as the table, and a drawing's unit and place to confirm (`options.place`). */
    async function preview(file) {
      const f = await open(file);
      if (cloudOnly(f)) return D.require('io/importers/las').preview(f.ifcx.cloud);
      let summary; let drawing = null; let place = null;
      if (f.format === 'dxf') { const read = await dxf.read(f.bytes); summary = read.summary; drawing = model.nearZero(model.cleanDrawing(read.svg) || read.svg); place = dxfPlace.propose(summary); } else summary = await step.summary(f.bytes);
      const rows = typeRows(f.format === 'dxf' ? summary.types : summary.elementTypes);
      const named = f.format === 'ifc' ? (summary.project && !/^(default|project|projekt)$/i.test(summary.project) ? summary.project : baseName(f.fileName)) : baseName(f.fileName);
      // A project's name another dataset has already says nothing (many programs write the same in every new file): the file's own then.
      const datasetName = named !== baseName(f.fileName) && (await D.require('data/datasets').list()).some((d) => d.name === named) ? baseName(f.fileName) : named;
      if (f.ifcx) summary.converted = convertedFacts(f.ifcx); else if (f.form) summary.converted = f.form.facts;
      if (f.format === 'ifc') { summary.heavy = sizes.warning(f.bytes.byteLength); summary.bytes = f.bytes.byteLength; }
      return { kind: 'model', format: 'model', model: summary, drawing, place, header: true, columns: ['typ', 'antal'], declaredTypes: ['text', 'integer'], dataRows: rows.slice(0, 100), totalRows: rows.length, datasetName };
    }
    /** The counts per type as a plain table (when someone insists on a table). */
    async function parse(file) {
      const p = await preview(file);
      return { columns: p.columns, rows: p.dataRows, meta: { format: 'model', declaredTypes: p.declaredTypes } };
    }
    /** One file → one model dataset with the original kept. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const f = await open(file, (share) => { if (progress) progress({ step: 'read', file: file.name, share: share / 2 }); });
      const source = { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null };
      const title = name || baseName(f.fileName);
      if (cloudOnly(f)) return D.require('io/importers/las').importFile(f.ifcx.cloud, {}, title, progress);
      if (f.format === 'dxf') return model.createDxfDataset({ name: title, fileName: f.fileName, bytes: f.bytes, source: options.beside ? Object.assign(source, { beside: true }) : source, place: options.place });
      // The pictures the file names that lie in its ZIP, or in the folder it was chosen with (io/import-pipeline), are kept with the model.
      const pictures = await surfaces.named(f.bytes, f.beside || /** @type {any} */ (file).dmPictures || []).then(surfaces.kept).catch((err) => { D.log('import', err); return []; });
      const create = async (bytes, more) => {
        const meta = await model.createIfcDataset({ ...more, pictures, name: title, fileName: f.fileName, bytes, source, onProgress: (share) => { if (progress) progress({ step: 'read', file: file.name, share }); } });
        return pictures.length ? Object.assign({}, meta, { alsoPictures: pictures.map((p) => p.name) }) : meta;
      };
      if (f.form) {
        const meta = await create(f.bytes, { converted: f.form.facts, attachments: [{ name: f.form.name, type: /json$/i.test(f.form.name) ? 'application/json' : 'application/xml', bytes: new Uint8Array(await f.form.file.arrayBuffer()) }] });
        // What could not be read is said with the import, and stays among the model's facts.
        return f.form.facts.report ? Object.assign({}, meta, { alsoFailed: D.t('forms.left', { file: f.form.name, list: f.form.facts.report }) }) : meta;
      }
      // The choices of Inhämta (data/model-intake): a file taken in by a flow, a command or a test without them is as it is.
      if (options.intake && !f.ifcx) return intake.take({ bytes: f.bytes, fileName: f.fileName, schema: intake.schemaOf(f.bytes), choice: options.intake, progress, create });
      if (!f.ifcx) return create(f.bytes, {});
      const meta = await create(f.bytes, { converted: convertedFacts(f.ifcx), attachments: attached(f.ifcx.files) });
      if (!f.ifcx.cloud) return meta;
      try {
        const cloud = await D.require('io/importers/las').importFile(f.ifcx.cloud, {}, D.t('ifcx.cloud.name', { name: title }), progress);
        return Object.assign({}, meta, { also: [cloud] });
      } catch (err) {
        D.log('ifcx', err);
        return Object.assign({}, meta, { also: [], alsoFailed: D.t('ifcx.cloud.failed', { message: String((err && err.message) || err) }) });
      }
    }
    return { id: 'model', kind: 'model', detect, preview, parse, importFile };
  });
})();
