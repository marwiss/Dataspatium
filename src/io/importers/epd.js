// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Importer for an environmental product declaration in ILCD+EPD (P-2444, data/epd-file): the XML of the declaration, or the ZIP it is
 * published in with the flow that says its unit. The indicators become a table with a row each and a column per module, empty where the
 * declaration has no value, and what the declaration says of itself is kept with the table (`source.epd`), so that it can be laid on a
 * model later (ui/import/epd-dialog).
 * A ZIP's names are somebody else's: they say in what order the files are looked at and nothing more. What a file is, and which one a
 * reference means, is read in the file itself, and nothing is written under a name out of the ZIP.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/epd', ['data/datasets', 'data/encoding', 'data/epd-file', 'io/archive'], (datasets, encoding, epds, archive) => {
    const { LIMITS } = epds; const HEAD = 65536; const LOOKED = 60;
    const isZip = async (file) => { const b = new Uint8Array(await file.slice(0, 4).arrayBuffer()); return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4; };
    const tooLarge = () => new Error(D.t('epd.err.large', { max: String(LIMITS.bytes / 1048576) }));
    const textOf = async (file) => { if (file.size > LIMITS.bytes) throw tooLarge(); return (await encoding.readText(file)).text; };
    /** The XML files of a ZIP, those that look like declarations first, none too large. @param {Blob} file */
    async function xmlEntries(file) {
      const list = (await archive.entries(file)).filter((e) => /\.xml$/i.test(e.path) && !e.encrypted && e.size <= LIMITS.bytes);
      const first = (e) => (/process/i.test(e.path) ? 0 : 1); return list.sort((a, b) => first(a) - first(b));
    }
    /** Whether a ZIP holds a declaration. @param {File} file @returns {Promise<boolean>} */
    async function sniffZip(file) {
      try {
        for (const e of (await xmlEntries(file)).slice(0, LOOKED)) if (epds.sniff(await (await archive.entryFile(file, e)).slice(0, HEAD).text())) return true;
      } catch (_err) { /* no ZIP this reader reads */ }
      return false;
    }
    /**
     * The declarations of a file and the data sets they refer to. @param {File} file @param {string} [chosen] the identifier of the one to read
     * @returns {Promise<{epd: import('../../data/epd-file').Epd|any, processes: Array<{id: string, name: string}>}>}
     */
    async function read(file, chosen) {
      if (!await isZip(file)) { const epd = await epds.read(await textOf(file)); return { epd, processes: [{ id: epd.uuid, name: epd.name }] }; }
      const entries = await xmlEntries(file); if (entries.length > LIMITS.files) throw new Error(D.t('epd.err.many', { max: LIMITS.files }));
      const declared = /** @type {Array<{id: string, text: string, name: string}>} */ ([]); const others = /** @type {Array<{kind: string, text: string}>} */ ([]); let total = 0;
      for (const e of entries) {
        total += e.size; if (total > LIMITS.total) throw tooLarge();
        const text = await textOf(await archive.entryFile(file, e)); const kind = epds.kindOf(text.slice(0, HEAD));
        if (kind === 'process' && epds.sniff(text.slice(0, HEAD))) declared.push({ id: '', text, name: '' }); else if (kind && kind !== 'process') others.push({ kind, text });
      }
      if (!declared.length) throw new Error(D.t('epd.err.none'));
      // Every declaration is read for its name; the one chosen again with the data sets it refers to.
      const kept = /** @type {typeof declared} */ ([]); let failed = null;
      for (const x of declared) try { const one = await epds.read(x.text); if (!kept.some((k) => k.id === one.uuid)) kept.push({ id: one.uuid, text: x.text, name: one.name }); } catch (err) { failed = err; }
      if (!kept.length) throw failed;
      const data = /** @type {Record<string, Map<string, any>>} */ ({ flow: new Map(), property: new Map(), units: new Map(), source: new Map() });
      const INFO = { flow: 'flowInformation', property: 'flowPropertiesInformation', units: 'unitGroupInformation', source: 'sourceInformation' };
      for (const x of others) {
        let root; try { root = await epds.treeOf(x.text); } catch (err) { D.log('import', err); continue; }
        const id = root.ns === epds.NS[x.kind] ? epds.uuidOf(epds.at(root, INFO[x.kind], 'dataSetInformation')) : ''; if (id && !data[x.kind].has(id)) data[x.kind].set(id, root);
      }
      const it = kept.find((x) => x.id === chosen) || kept[0];
      return { epd: await epds.read(it.text, data), processes: kept.map(({ id, name }) => ({ id, name })) };
    }
    const nameOf = (epd) => D.t('epd.dataset.name', { name: epd.name });
    /** @param {File} file @param {any} [options] `process` the identifier of the declaration when the ZIP has several */
    async function preview(file, options = {}) {
      const { epd, processes } = await read(file, options.process); const rows = epds.rowsOf(epd);
      return { columns: epds.COLUMNS.map((c) => c.name), dataRows: rows.slice(0, 50), header: true, totalRows: rows.length, declaredTypes: epds.COLUMNS.map((c) => c.type), meta: { format: 'epd', items: rows.length }, epd, processes, datasetName: nameOf(epd) };
    }
    /** @param {File} file @param {any} [options] @param {string} [name] */
    async function importFile(file, options = {}, name) {
      const { epd } = await read(file, options.process);
      return datasets.create({ name: name || nameOf(epd), columns: epds.COLUMNS, rows: epds.rowsOf(epd), source: { kind: 'file', fileName: file.name, size: file.size, format: 'epd', epd }, description: D.t('epd.dataset.description') });
    }
    return { id: 'epd', kind: 'table', detect: () => false, sniff: epds.sniff, sniffZip, preview, importFile, read };
  });
})();
