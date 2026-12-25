// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The information need as a matrix (LOIN, ISO 7817-1; P-434): one row per element type and property, with the classification, the
 * stage, the purpose, who delivers and who receives, the five aspects of the geometry, the documentation and the IDS file that tries
 * it. `ofIds` makes one from an IDS file of the workspace, `check` tries any table with the matrix's columns: a row without a purpose
 * or an actor, a property not written as Pset.Egenskap, properties no IDS file tries, and the same need twice. ISO 7817-3 will give
 * the need a file format of its own; until then the matrix is a table of the workspace and leaves as CSV.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-matrix', ['data/datasets', 'data/loin'], (datasets, loin) => {
    const COLUMNS = ['element', 'klassifikation', 'skede', 'syfte', 'leverantor', 'mottagare', 'lod', 'detaljering', 'dimensionalitet', 'lage', 'utseende', 'parametrik', 'geometri', 'egenskap', 'dokument', 'ids_fil'];
    /** The columns a table must have to be read as a matrix. */
    const NEEDED = ['element', 'syfte', 'egenskap', 'ids_fil'];
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** Set and name with one point between them, neither empty. */
    const PROPERTY = /^[^\s.;|][^.;|]*\.[^\s.;|][^;|]*$/;

    /** @param {string[]} names the columns of a table */
    const isMatrix = (names) => NEEDED.every((c) => names.includes(c)) && (names.includes('leverantor') || names.includes('mottagare'));

    /**
     * The matrix of an IDS file: a row per class and property it requires, and one for a class whose need has no property.
     * @param {string} idsId @returns {Promise<{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}>}
     */
    async function ofIds(idsId) {
      const needs = await loin.needsOf(idsId);
      const files = D.require('data/dataset-files');
      const file = (await files.list(idsId, 'original'))[0];
      const original = file ? await files.read(idsId, file.name, 'original') : null;
      if (!original) throw new Error(D.t('model.err.nofile'));
      const read = await (await D.ensure(['import'], () => D.require('io/importers/ids'))).read(new TextDecoder().decode(original.bytes));
      const rows = [];
      for (const spec of read.specifications) {
        const need = needs.specs.find((s) => s.nr === spec.nr) || { geometry: '', documentation: '' };
        const f = spec.facts;
        for (const element of f.entities.length ? f.entities : [spec.name]) for (const property of f.properties.length ? f.properties : ['']) {
          const by = { element, klassifikation: f.classifications.join('; '), skede: needs.milestone, syfte: needs.purpose, mottagare: needs.actor, geometri: need.geometry, egenskap: property, dokument: need.documentation, ids_fil: file.name };
          rows.push(COLUMNS.map((c) => by[c] || null));
        }
      }
      return { columns: COLUMNS.map((name) => ({ name, type: 'text', label: D.t('loin.matrix.col.' + name) })), rows };
    }

    /**
     * What is wrong in a matrix. @param {string[]} names @param {any[][]} rows
     * @returns {Array<{code: string, rows: number[]}>} code: element, purpose, actor, property, ids or twice; the rows' numbers from 1
     */
    function check(names, rows) {
      const at = (name) => names.indexOf(name);
      const get = (row, name) => (at(name) < 0 ? '' : str(row[at(name)]));
      const found = { element: [], purpose: [], actor: [], property: [], ids: [], twice: [] };
      const seen = new Set();
      rows.forEach((row, i) => {
        const nr = i + 1;
        if (!row.some((v) => str(v))) return;
        if (!get(row, 'element')) found.element.push(nr);
        if (!get(row, 'syfte')) found.purpose.push(nr);
        if (!get(row, 'leverantor') && !get(row, 'mottagare')) found.actor.push(nr);
        // Several properties may share a cell, parted by a semicolon or a line.
        const properties = get(row, 'egenskap').split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
        if (properties.some((p) => !PROPERTY.test(p))) found.property.push(nr);
        if (properties.length && !get(row, 'ids_fil')) found.ids.push(nr);
        const key = JSON.stringify(['element', 'klassifikation', 'skede', 'syfte', 'leverantor', 'mottagare', 'egenskap'].map((c) => get(row, c).toLowerCase()));
        if (seen.has(key)) found.twice.push(nr); else seen.add(key);
      });
      return Object.entries(found).filter(([, list]) => list.length).map(([code, list]) => ({ code, rows: list }));
    }
    /** The findings of a dataset that is a matrix. @param {string} id */
    async function checkDataset(id) { return check((await datasets.columns(id)).map((c) => c.name), await datasets.allRows(id)); }
    return { COLUMNS, isMatrix, ofIds, check, checkDataset };
  });
})();
