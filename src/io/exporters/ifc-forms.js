// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's IFC file in IFC's other forms (P-431): ifcXML and ifcJSON (engines/ifc-forms) and IFCZIP, the file
 * packed with the pictures it names that are kept with the model (data/model-surfaces).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/ifc-forms', ['data/datasets', 'platform/files', 'engines/ifc-forms'], (datasets, files, forms) => {
    /**
     * @param {string} id the model's dataset @param {'xml'|'json'|'zip'} form
     * @returns {Promise<{blob: Blob, note: string}>} the file, and what could not be written
     */
    async function make(id, form) {
      const model = await D.ensure(['model'], () => D.require('data/model'));
      const file = await model.original(id);
      if (!file) throw new Error(D.t('model.err.nofile'));
      const meta = await datasets.get(id);
      const name = files.safeName(meta ? meta.name : file.name, 'ifc');
      if (form === 'zip') {
        const surfaces = D.require('data/model-surfaces');
        return { blob: await surfaces.packed(name, file.bytes, await surfaces.besideOf(id)), note: '' };
      }
      const made = await forms.fromIfc(file.bytes, form, { name });
      const left = forms.report(made.facts);
      return { blob: made.blob, note: left ? D.t('forms.left.out', { list: left }) : '' };
    }
    return { make };
  });
})();
