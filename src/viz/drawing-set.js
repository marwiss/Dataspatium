// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A print set of a model's drawings as one file (P-433): one PDF with a page per sheet, or a ZIP with a PDF per drawing, named by its first
 * sheet's number and its name. The sheets are those of viz/model-sheets, each with the number it has among all the model's drawings,
 * so that a sheet is called the same in every set.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/drawing-set', ['viz/model-sheets', 'viz/plan-sheet', 'viz/sheet-numbers', 'data/datasets', 'platform/storage/zip', 'platform/files'], (sheetsMod, planSheet, numbers, datasets, zip, files) => {
    const { t } = D;
    const pdf = (built, title) => planSheet.toPdf({ pages: built.flatMap((b) => b.pages), sizes: built.flatMap((b) => b.pages.map(() => ({ width: b.width, height: b.height }))), width: built[0].width, height: built[0].height }, { title });
    /**
     * @param {string} id the model dataset @param {any} definition @param {string} name the set's
     * @param {{format?: 'pdf'|'zip', nameOf: (d: any) => string, onProgress?: (done: number, of: number) => void}} options
     * @returns {Promise<{blob: Blob, sheets: number, name: string}>} name: the file's
     */
    async function make(id, definition, name, options) {
      const ds = await datasets.get(id);
      const got = await sheetsMod.sheetsOf(ds, definition, (d) => (d.sets || []).includes(name));
      if (!got.sheets.length) throw new Error(t('drawing.sets.none'));
      const title = `${got.name || (ds && ds.name) || ''} ${name}`.trim();
      if (options.format !== 'zip') return { blob: await pdf(await numbers.build(got), title), sheets: got.sheets.length, name: files.safeName(title, 'pdf') };
      const out = {};
      const built = await numbers.build(got, { apart: true }); const by = new Map();
      got.sheets.forEach((o, i) => by.set(o.index, (by.get(o.index) || []).concat([{ o, built: built[i] }])));
      let done = 0;
      for (const [index, sheets] of by) {
        const what = options.nameOf(got.drawings[index]);
        out[files.safeName(`${String(sheets[0].o.sheet[0]).padStart(2, '0')} ${what}`, 'pdf')] = new Uint8Array(await (await pdf(sheets.map((s) => s.built), what)).arrayBuffer());
        if (options.onProgress) options.onProgress(++done, by.size);
      }
      return { blob: await zip.createZip(out, { level: 0 }), sheets: got.sheets.length, name: files.safeName(title, 'zip') };
    }
    return { make };
  });
})();
