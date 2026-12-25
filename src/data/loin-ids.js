// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The information a matrix asks for as an IDS 1.0 file (P-2662), and what IDS has no place for, told row by row. A need is one origin (OIR, AIR,
 * PIR, EIR), purpose, stage, provider and receiver, and a file is of one need or of all. A row gives what it applies to (the class, its
 * PredefinedType and its classification, written System: code) and the properties required; the need and the source stand in the specification's
 * description. Form, parts and documents are a person's to judge, so they are left. A row whose condition cannot be written is left whole:
 * written without it, it would ask more than the person did. A row that an IDS file tries already is left too, since that file has its values.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin-ids', ['data/loin-matrix', 'data/loin-model', 'data/bsdd-ids'], (matrix, inModel, maker) => {
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim();
    const NEED = ['ursprung', 'syfte', 'skede', 'leverantor', 'mottagare'];
    const SOURCE = ['standard', 'beteckning'];
    const needOf = (/** @type {any} */ row) => JSON.stringify(NEED.map((k) => str(row[k])));
    const parts = (/** @type {any} */ v) => str(v).split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
    const said = (/** @type {any} */ row, /** @type {string[]} */ keys) => keys.filter((k) => str(row[k])).map((k) => `${D.t('loin.matrix.col.' + k)}: ${str(row[k])}`).join('. ');

    /** The needs of a list, in its order. @param {any[]} rows @returns {Array<{key: string, label: string, rows: number}>} */
    function needs(rows) {
      const out = new Map(); for (const row of rows) { const key = needOf(row); const x = out.get(key) || { key, label: NEED.map((k) => str(row[k])).filter(Boolean).join(' · '), rows: 0 }; x.rows++; out.set(key, x); }
      return Array.from(out.values());
    }

    /**
     * The IDS file of a list's rows. @param {any[]} rows of data/loin-matrix rowsOf @param {Record<string, any>} tables data/ids-lint tables
     * @param {{title: string, need?: string, date?: string}} o need: one of needs', all without
     * @returns {{xml: string, specifications: number, properties: number, left: Array<{row: number, what: string, part: string, text: string, why: 'person'|'filed'|'property'|'class'|'condition'}>}}
     *   row counts from 1; xml is '' when nothing can be written
     */
    function make(rows, tables, o) {
      const left = /** @type {any[]} */ ([]); const specs = /** @type {Map<string, any>} */ (new Map()); const mine = /** @type {any[]} */ ([]);
      rows.forEach((row, i) => {
        if (o.need && needOf(row) !== o.need) return; mine.push(row);
        const what = str(row.element) + (str(row.predefinedtype) ? '.' + str(row.predefinedtype) : ''); const leave = (/** @type {string} */ part, /** @type {string} */ text, /** @type {string} */ why) => left.push({ row: i + 1, what, part, text, why });
        for (const [key] of inModel.ASPECTS) if (key !== 'egenskap' && str(row[key])) leave(key, str(row[key]), 'person');
        const asked = parts(row.egenskap); if (!asked.length) return;
        if (str(row.ids_fil)) { leave('egenskap', asked.join('; '), 'filed'); return; }
        const cls = str(row.element).toUpperCase(); const versions = Object.entries(D.require('data/ids-lint').VERSIONS).filter(([, table]) => tables[table] && tables[table].entities[cls]).map(([v]) => v);
        if (!versions.length) { leave('element', what, 'class'); return; }
        const classes = parts(row.klassifikation).map((x) => /^([^:]+):\s*(\S.*)$/.exec(x)); if (classes.some((m) => !m) || classes.length > 1) { leave('klassifikation', str(row.klassifikation), 'condition'); return; }
        const good = asked.filter((p) => matrix.PROPERTY.test(p)); const bad = asked.filter((p) => !good.includes(p)); if (bad.length) leave('egenskap', bad.join('; '), 'property'); if (!good.length) return;
        const key = JSON.stringify([cls, str(row.predefinedtype).toUpperCase(), str(row.klassifikation), needOf(row), SOURCE.map((k) => str(row[k]))]);
        const spec = specs.get(key) || { name: [what, str(row.klassifikation)].filter(Boolean).join(' · '), versions, description: [said(row, NEED), said(row, SOURCE)].filter(Boolean).join('. '), properties: new Set(),
          applies: maker.entityFacet({ entity: cls, predefined: str(row.predefinedtype) }) + classes.map((m) => maker.classFacet({ code: /** @type {any} */ (m)[2] }, /** @type {any} */ (m)[1].trim())).join('') };
        for (const p of good) spec.properties.add(p); specs.set(key, spec);
      });
      const list = Array.from(specs.values()); const same = (/** @type {string} */ k) => { const all = new Set(mine.map((r) => str(r[k]))); return all.size === 1 ? String([...all][0]) : ''; };
      const facet = (/** @type {string} */ p) => { const at = p.indexOf('.'); return maker.propertyFacet({ propertySet: p.slice(0, at).trim(), code: p.slice(at + 1).trim() }); };
      // Whoever gets the file is told that it is not the whole need.
      const judged = new Set(left.map((x) => x.row)).size; const about = [same('ursprung') ? said({ ursprung: same('ursprung') }, ['ursprung']) : '', judged ? D.t('loin.ids.about.left', { n: judged }) : ''].filter(Boolean).join('. ');
      return { left, specifications: list.length, properties: list.reduce((n, x) => n + x.properties.size, 0),
        xml: list.length ? maker.file({ title: o.title, description: about, date: o.date, purpose: same('syfte'), milestone: same('skede'), specs: list.map((x) => maker.specification({ name: x.name, versions: x.versions, description: x.description, applies: x.applies, requires: Array.from(x.properties).map((p) => facet(String(p))) })) }) : '' };
    }

    /** What was left as a table. @param {ReturnType<typeof make>['left']} left */
    const tableOf = (left) => ({ columns: ['rad', 'element', 'del', 'krav', 'skal'].map((name) => ({ name, type: name === 'rad' ? 'integer' : 'text', label: D.t('loin.ids.col.' + name) })),
      rows: left.map((x) => [x.row, x.what || null, D.t('loin.matrix.col.' + x.part), x.text, D.t('loin.ids.why.' + x.why)]) });
    return { NEED, needs, make, tableOf };
  });
})();
