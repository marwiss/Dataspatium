// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The information need as a matrix (LOIN, ISO 7817-1; P-434): one row per element type and property, with its PredefinedType, the
 * standard the row is stated against and that source's own designation (P-2660), the breakdown into objects, the classification, the
 * stage, the purpose, who delivers and who receives, whose requirement it comes of (OIR, AIR, PIR, EIR; P-2662), the five aspects of the geometry, the documentation and the IDS file that tries
 * it. `ofIds` makes one from an IDS file of the workspace, `check` tries any table with the matrix's columns: a row without a purpose
 * or an actor, a property not written as Pset.Egenskap, properties no IDS file tries, and the same need twice. ISO 7817-3 will give
 * the need a file format of its own; until then the matrix is a table of the workspace and leaves as CSV.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-matrix', ['data/datasets', 'data/loin'], (datasets, loin) => {
    const COLUMNS = ['element', 'predefinedtype', 'klassifikation', 'standard', 'beteckning', 'skede', 'syfte', 'leverantor', 'mottagare', 'ursprung', 'uppbyggnad', 'detaljering', 'dimensionalitet', 'lage', 'utseende', 'parametrik', 'geometri', 'egenskap', 'dokument', 'ids_fil'];
    /** The columns a table must have to be read as a matrix. */
    const NEEDED = ['element', 'syfte', 'egenskap', 'ids_fil'];
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** Whose requirement a row comes of, by ISO 19650: the organisation's, the asset's, the project's, the exchange's. */
    const ORIGINS = ['OIR', 'AIR', 'PIR', 'EIR'];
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
      return { columns: columns(), rows };
    }
    /** The columns of a new matrix. */
    const columns = () => COLUMNS.map((name) => ({ name, type: 'text', label: D.t('loin.matrix.col.' + name) }));
    /** The rows of a matrix by their columns; an older one lacks some and may have `lod`. @param {string} id @returns {Promise<Array<Record<string, string>>>} */
    async function rowsOf(id) {
      const names = (await datasets.columns(id)).map((c) => c.name);
      return (await datasets.allRows(id)).map((r) => Object.fromEntries(names.map((n, i) => [n, str(r[i])]))).filter((r) => Object.values(r).some(Boolean));
    }
    /** A requirement as a new row, a step that is undone as any other; an older matrix gets the columns it lacks. @param {string} id @param {Record<string, any>} values */
    async function add(id, values) {
      await D.ensure(['recipes']); const recipes = D.require('data/recipes'); const names = (await datasets.columns(id)).map((c) => c.name); const own = Object.fromEntries(COLUMNS.filter((c) => str(values[c])).map((c) => [c, str(values[c])]));
      for (const name of Object.keys(own)) if (!names.includes(name)) await recipes.apply(id, 'add_column', { name, type: 'text', expression: 'null' });
      await recipes.apply(id, 'add_row', { values: JSON.stringify(own) });
    }

    /**
     * What is wrong in a matrix. @param {string[]} names @param {any[][]} rows
     * @returns {Array<{code: string, rows: number[]}>} code: element, purpose, actor, source, origin, property, ids or twice; the rows' numbers from 1
     */
    function check(names, rows) {
      const at = (name) => names.indexOf(name);
      const get = (row, name) => (at(name) < 0 ? '' : str(row[at(name)]));
      const found = { element: [], purpose: [], actor: [], source: [], origin: [], property: [], ids: [], twice: [] };
      const seen = new Set();
      rows.forEach((row, i) => {
        const nr = i + 1;
        if (!row.some((v) => str(v))) return;
        if (!get(row, 'element')) found.element.push(nr);
        if (!get(row, 'syfte')) found.purpose.push(nr);
        if (!get(row, 'leverantor') && !get(row, 'mottagare')) found.actor.push(nr);
        // A designation says nothing without the source it is from: 300 is another thing in LOD, LOG and MMI.
        if (get(row, 'beteckning') && !get(row, 'standard')) found.source.push(nr);
        if (get(row, 'ursprung') && !ORIGINS.includes(get(row, 'ursprung').toUpperCase())) found.origin.push(nr);
        // Several properties may share a cell, parted by a semicolon or a line.
        const properties = get(row, 'egenskap').split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
        if (properties.some((p) => !PROPERTY.test(p))) found.property.push(nr);
        if (properties.length && !get(row, 'ids_fil')) found.ids.push(nr);
        const key = JSON.stringify(['element', 'predefinedtype', 'klassifikation', 'standard', 'beteckning', 'skede', 'syfte', 'leverantor', 'mottagare', 'egenskap'].map((c) => get(row, c).toLowerCase()));
        if (seen.has(key)) found.twice.push(nr); else seen.add(key);
      });
      return Object.entries(found).filter(([, list]) => list.length).map(([code, list]) => ({ code, rows: list }));
    }
    /** The findings of a dataset that is a matrix. @param {string} id */
    async function checkDataset(id) { return check((await datasets.columns(id)).map((c) => c.name), await datasets.allRows(id)); }
    return { COLUMNS, ORIGINS, PROPERTY, isMatrix, ofIds, columns, rowsOf, add, check, checkDataset };
  });
})();
