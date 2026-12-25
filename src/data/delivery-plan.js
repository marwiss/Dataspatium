// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A delivery plan as a table of the workspace (P-1095): a row per delivery with what it holds, its stage, its date, its formats, who
 * delivers and who receives, the IDS files that try it and how else it is checked. Any table with the columns is one. `ofIds` begins one from
 * an IDS file and `ofMatrix` from a matrix of the information need (data/loin-matrix); neither says a date nor a supplier, which no
 * such file has, and the person writes them. `read` gives the deliveries of any of the three, `gapsOf` what they do not say. Pure but for reading the dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/delivery-plan', ['data/datasets', 'data/loin', 'data/loin-matrix'], (datasets, loin, matrix) => {
    const COLUMNS = ['leverans', 'innehall', 'skede', 'datum', 'format', 'leverantor', 'mottagare', 'ids_fil', 'kontroll'];
    /** The columns a table must have to be read as a delivery plan. */
    const NEEDED = ['leverans', 'datum', 'format'];
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** A cell's parts, by a semicolon or a line. @param {any} v */
    const listOf = (v) => str(v).split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
    const unique = (list) => Array.from(new Set(list.filter(Boolean)));

    /** @param {string[]} names the columns of a table */
    const isPlan = (names) => NEEDED.every((c) => names.includes(c));
    /** @param {Record<string, any>} [by] @returns {Record<string, string>} */
    const delivery = (by = {}) => Object.fromEntries(COLUMNS.map((c) => [c, str(by[c])]));

    /** The deliveries of a table with the columns, empty rows left out. @param {string[]} names @param {any[][]} rows */
    const ofRows = (names, rows) => rows.filter((r) => r.some((v) => str(v))).map((r) => delivery(Object.fromEntries(names.map((c, i) => [c, r[i]]))));
    /** The IFC versions of an IDS file's specifications, as its rows have them. @param {string} idsId @returns {Promise<string[]>} */
    async function versionsOf(idsId) {
      const names = (await datasets.columns(idsId)).map((c) => c.name); const at = names.indexOf('ifc_version');
      return at < 0 ? [] : unique((await datasets.allRows(idsId)).flatMap((r) => str(r[at]).split(/[\s,;]+/)));
    }
    /** The delivery an IDS file asks for. @param {string} idsId */
    async function ofIds(idsId) {
      const needs = await loin.needsOf(idsId); const versions = await versionsOf(idsId);
      return [delivery({ leverans: needs.name, innehall: unique(needs.specs.map((s) => s.name)).join('; '), skede: needs.milestone, format: versions.length ? versions.join('; ') : 'IFC', mottagare: needs.actor, ids_fil: needs.files[0] || '' })];
    }
    /** The deliveries a matrix of the information need asks for: one per stage, supplier and receiver. @param {string[]} names @param {any[][]} rows */
    function ofMatrix(names, rows) {
      const get = (row, c) => (names.includes(c) ? str(row[names.indexOf(c)]) : ''); const by = new Map();
      for (const row of rows) {
        if (!row.some((v) => str(v))) continue;
        const key = JSON.stringify(['skede', 'leverantor', 'mottagare'].map((c) => get(row, c)));
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(row);
      }
      return Array.from(by.values()).map((list) => {
        const all = (c) => unique(list.flatMap((r) => listOf(get(r, c)))).join('; '); const one = (c) => get(list[0], c);
        return delivery({ leverans: one('skede') || all('syfte'), innehall: all('element'), skede: one('skede'), leverantor: one('leverantor'), mottagare: one('mottagare'), ids_fil: all('ids_fil') });
      });
    }

    /** What a dataset is to the document: a delivery plan, a matrix or an IDS file, '' for anything else. @param {any} meta @returns {Promise<'plan'|'matrix'|'ids'|''>} */
    async function kindOf(meta) {
      if (!meta) return '';
      if (meta.kind === 'ids') return 'ids';
      if (meta.kind && meta.kind !== 'table') return '';
      const names = (await datasets.columns(meta.id)).map((c) => c.name);
      return isPlan(names) ? 'plan' : matrix.isMatrix(names) ? 'matrix' : '';
    }
    /**
     * The deliveries of a dataset. @param {string} id
     * @returns {Promise<{kind: 'plan'|'matrix'|'ids'|'', deliveries: Array<Record<string, string>>, names: string[], rows: any[][]}>} names and rows: a matrix's own
     */
    async function read(id) {
      const kind = await kindOf(await datasets.get(id));
      if (kind === 'ids') return { kind, deliveries: await ofIds(id), names: [], rows: [] };
      if (!kind) return { kind, deliveries: [], names: [], rows: [] };
      const names = (await datasets.columns(id)).map((c) => c.name); const rows = await datasets.allRows(id);
      return kind === 'plan' ? { kind, deliveries: ofRows(names, rows), names: [], rows: [] } : { kind, deliveries: ofMatrix(names, rows), names, rows: rows.filter((r) => r.some((v) => str(v))) };
    }
    /**
     * The IDS files of the workspace that the deliveries name, by the name each is named with. @param {Array<Record<string, string>>} deliveries @param {any} [own] the IDS dataset the plan is of
     * @returns {Promise<{found: Map<string, any>, missing: string[]}>} found: the dataset by the name in lower case
     */
    async function idsOf(deliveries, own) {
      const wanted = unique(deliveries.flatMap((d) => listOf(d.ids_fil))); const found = new Map();
      if (wanted.length) {
        const all = (await datasets.list()).filter((m) => m.kind === 'ids').sort((a, b) => Number(!!own && b.id === own.id) - Number(!!own && a.id === own.id));
        for (const m of all) for (const name of (await loin.needsOf(m.id)).files) if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), m);
      }
      return { found, missing: wanted.filter((x) => !found.has(x.toLowerCase())) };
    }
    /**
     * What the deliveries do not say, with the deliveries' numbers from 1. @param {Array<Record<string, string>>} deliveries @param {string[]} [missing] idsOf's
     * @returns {Array<{code: 'datum'|'format'|'leverantor'|'mottagare'|'kontroll'|'fil', rows: number[], files?: string}>}
     */
    function gapsOf(deliveries, missing = []) {
      const lacks = (test) => deliveries.map((d, i) => (test(d) ? i + 1 : 0)).filter(Boolean);
      const out = /** @type {any[]} */ (['datum', 'format', 'leverantor', 'mottagare'].map((code) => ({ code, rows: lacks((d) => !d[code]) })));
      out.push({ code: 'kontroll', rows: lacks((d) => !d.ids_fil && !d.kontroll) });
      if (missing.length) out.push({ code: 'fil', rows: lacks((d) => listOf(d.ids_fil).some((x) => missing.includes(x))), files: missing.join(', ') });
      return out.filter((x) => x.rows.length);
    }
    /** The deliveries as a table to complete. @param {Array<Record<string, string>>} deliveries @returns {{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}} */
    const tableOf = (deliveries) => ({ columns: COLUMNS.map((name) => ({ name, type: name === 'datum' ? 'date' : 'text', label: D.t('deliveryplan.col.' + name) })), rows: deliveries.map((d) => COLUMNS.map((c) => d[c] || null)) });
    return { COLUMNS, NEEDED, isPlan, listOf, ofRows, ofIds, ofMatrix, versionsOf, kindOf, read, idsOf, gapsOf, tableOf };
  });
})();
