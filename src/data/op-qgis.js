// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Boverket's QGIS project for a comprehensive plan's database, model 1.0 (P-2350; presets/plan/op-qgis-projekt.json, built by
 * tools/op_qgis_project.py): its layers, groups and relations. A GeoPackage carries it in the table `qgis_projects`, and QGIS opens it
 * from there. The project names the file its layers lie in, so it is written for the name the file gets, as Boverket's own script does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-qgis', ['platform/storage/zip', 'platform/turns'], (zip, turns) => {
    const ASSET = 'presets/plan/op-qgis-projekt.json';
    /** Where the project names its file: the layers and the relations between them. */
    const PLACE = /(<datasource>|\bsource="|\bdataSource=")([^"<|]*?\.gpkg)/g;
    /** Boverket's file: its source, version and dates, the project's name and metadata, and the project as QGIS packs it (base64). @returns {Promise<any>} */
    const load = async () => JSON.parse(await D.assets.loadText(ASSET));
    /**
     * The project for a GeoPackage of the name, as the row of `qgis_projects`: the content is the packed project in hexadecimal, as QGIS writes it.
     * @param {string} fileName @returns {Promise<{name: string, metadata: string, content: string}>}
     */
    async function projectFor(fileName) {
      const given = await load(); const turn = turns.pace();
      const files = await zip.readZip(Uint8Array.from(atob(given.qgz), (c) => c.charCodeAt(0)));
      const to = './' + D.require('platform/text').escapeHtml(fileName);
      for (const path of Object.keys(files)) {
        if (!path.endsWith('.qgs')) continue;
        if (turn.due()) await turn.rest();
        const text = zip.text(files[path]); if (turn.due()) await turn.rest();
        const own = text.replace(PLACE, (_all, before) => before + to); if (turn.due()) await turn.rest();
        files[path] = new TextEncoder().encode(own);
      }
      const bytes = new Uint8Array(await (await zip.createZip(files)).arrayBuffer()); const parts = [];
      for (let i = 0; i < bytes.length; i += 8192) { parts.push(Array.from(bytes.subarray(i, i + 8192), (b) => b.toString(16).padStart(2, '0')).join('')); if (turn.due()) await turn.rest(); }
      return { name: given.name, metadata: given.metadata, content: parts.join('') };
    }
    return { load, projectFor };
  });
})();
